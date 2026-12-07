/* Minimal, defensive ZIP reader for KaiOS packages. */
(function (global) {
    'use strict';

    var SIGNATURE_MEMBERS = [
        'META-INF/zigbert.rsa',
        'META-INF/zigbert.sf',
        'META-INF/manifest.mf'
    ];
    var EOCD = 0x06054b50;
    var CENTRAL = 0x02014b50;
    var LOCAL = 0x04034b50;
    var MANIFEST_LIMIT = 1024 * 1024;
    var TOTAL_LIMIT = 32 * 1024 * 1024;
    var MAX_ENTRIES = 4000;
    var crcTable = null;

    function ZipError(code, message) {
        this.name = 'ZipError';
        this.code = code;
        this.message = message || code;
        if (Error.captureStackTrace) Error.captureStackTrace(this, ZipError);
    }
    ZipError.prototype = Object.create(Error.prototype);
    ZipError.prototype.constructor = ZipError;

    function fail(code, message) {
        throw new ZipError(code, message);
    }

    function u16(bytes, offset) {
        return bytes[offset] | (bytes[offset + 1] << 8);
    }

    function u32(bytes, offset) {
        return (bytes[offset] | (bytes[offset + 1] << 8) |
            (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
    }

    function readSlice(blob, start, end) {
        var part = blob.slice(start, end);
        if (typeof part.arrayBuffer === 'function') return part.arrayBuffer();
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () { resolve(reader.result); };
            reader.onerror = function () { reject(reader.error || new Error('Could not read file')); };
            reader.readAsArrayBuffer(part);
        });
    }

    function decodeName(bytes) {
        try {
            return new TextDecoder('utf-8').decode(bytes);
        } catch (_) {
            var text = '';
            for (var i = 0; i < bytes.length; i += 1) text += String.fromCharCode(bytes[i]);
            return text;
        }
    }

    function makeCrcTable() {
        var table = new Uint32Array(256);
        for (var n = 0; n < 256; n += 1) {
            var c = n;
            for (var k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            table[n] = c >>> 0;
        }
        return table;
    }

    function crc32(bytes) {
        if (!crcTable) crcTable = makeCrcTable();
        var crc = 0xffffffff;
        for (var i = 0; i < bytes.length; i += 1) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
        return (crc ^ 0xffffffff) >>> 0;
    }

    async function readCentralDirectory(file) {
        if (!file || typeof file.size !== 'number') fail('ERR_FILE', 'No ZIP file selected');
        if (file.size < 22) fail('ERR_ZIP_CORRUPT', 'File is too small to be a ZIP');
        var tailSize = Math.min(file.size, 22 + 65535);
        var tailStart = file.size - tailSize;
        var tail = new Uint8Array(await readSlice(file, tailStart, file.size));
        var eocdOffset = -1;
        for (var i = tail.length - 22; i >= 0; i -= 1) {
            if (u32(tail, i) !== EOCD) continue;
            var commentLength = u16(tail, i + 20);
            if (i + 22 + commentLength === tail.length) {
                eocdOffset = i;
                break;
            }
        }
        if (eocdOffset < 0) fail('ERR_ZIP_CORRUPT', 'ZIP end record not found');
        if (u16(tail, eocdOffset + 4) !== 0 || u16(tail, eocdOffset + 6) !== 0) {
            fail('ERR_ZIP_CORRUPT', 'Multi-disk ZIPs are not supported');
        }
        var count = u16(tail, eocdOffset + 10);
        var centralSize = u32(tail, eocdOffset + 12);
        var centralOffset = u32(tail, eocdOffset + 16);
        if (count === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
            fail('ERR_ZIP64', 'ZIP64 packages are not supported');
        }
        if (count > MAX_ENTRIES) fail('ERR_TOO_LARGE', 'ZIP has too many entries');
        var absoluteEocd = tailStart + eocdOffset;
        if (centralOffset + centralSize > absoluteEocd) fail('ERR_ZIP_CORRUPT', 'ZIP central directory is out of range');
        var central = new Uint8Array(await readSlice(file, centralOffset, centralOffset + centralSize));
        var entries = [];
        var seen = Object.create(null);
        var cursor = 0;
        while (cursor < central.length) {
            if (cursor + 46 > central.length || u32(central, cursor) !== CENTRAL) {
                fail('ERR_ZIP_CORRUPT', 'Invalid ZIP central-directory entry');
            }
            var flags = u16(central, cursor + 8);
            var method = u16(central, cursor + 10);
            var crc = u32(central, cursor + 16);
            var compressedSize = u32(central, cursor + 20);
            var uncompressedSize = u32(central, cursor + 24);
            var nameLength = u16(central, cursor + 28);
            var extraLength = u16(central, cursor + 30);
            var commentLength = u16(central, cursor + 32);
            var diskStart = u16(central, cursor + 34);
            var localOffset = u32(central, cursor + 42);
            var end = cursor + 46 + nameLength + extraLength + commentLength;
            if (end > central.length) fail('ERR_ZIP_CORRUPT', 'Truncated ZIP central-directory entry');
            if (flags & 1) fail('ERR_ENCRYPTED', 'Encrypted ZIPs are not supported');
            if (diskStart !== 0) fail('ERR_ZIP_CORRUPT', 'Multi-disk ZIPs are not supported');
            if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
                fail('ERR_ZIP64', 'ZIP64 packages are not supported');
            }
            var name = decodeName(central.slice(cursor + 46, cursor + 46 + nameLength));
            if (!name || name.charAt(0) === '/' || name.indexOf('\\') >= 0 ||
                name.split('/').indexOf('..') >= 0 || name.indexOf(':') >= 0) {
                fail('ERR_ZIP_CORRUPT', 'Unsafe ZIP member name');
            }
            if (seen[name]) fail('ERR_ZIP_CORRUPT', 'ZIP has duplicate member names');
            seen[name] = true;
            entries.push({
                name: name,
                flags: flags,
                method: method,
                crc32: crc,
                compressedSize: compressedSize,
                uncompressedSize: uncompressedSize,
                localOffset: localOffset,
                isDirectory: name.charAt(name.length - 1) === '/'
            });
            cursor = end;
        }
        if (entries.length !== count) fail('ERR_ZIP_CORRUPT', 'ZIP entry count is inconsistent');
        return { entries: entries, count: count, centralOffset: centralOffset };
    }

    async function readEntryBytes(file, entry) {
        if (entry.uncompressedSize > TOTAL_LIMIT) fail('ERR_TOO_LARGE', 'ZIP member is too large');
        if (!entry.isDirectory && entry.compressedSize > entry.uncompressedSize + 1024 * 1024) {
            fail('ERR_ZIP_CORRUPT', 'ZIP member has an implausible compressed size');
        }
        var header = new Uint8Array(await readSlice(file, entry.localOffset, entry.localOffset + 30));
        if (header.length !== 30 || u32(header, 0) !== LOCAL) {
            fail('ERR_ZIP_CORRUPT', 'Invalid ZIP local header');
        }
        var nameLength = u16(header, 26);
        var extraLength = u16(header, 28);
        var dataStart = entry.localOffset + 30 + nameLength + extraLength;
        var dataEnd = dataStart + entry.compressedSize;
        if (dataEnd > file.size) fail('ERR_ZIP_CORRUPT', 'ZIP member is truncated');
        var compressed = new Uint8Array(await readSlice(file, dataStart, dataEnd));
        var data;
        if (entry.method === 0) {
            data = compressed;
        } else if (entry.method === 8) {
            if (!global.fflate || typeof global.fflate.inflateSync !== 'function') {
                fail('ERR_UNSUPPORTED', 'ZIP inflater is unavailable');
            }
            try {
                data = global.fflate.inflateSync(compressed);
            } catch (error) {
                fail('ERR_ZIP_CORRUPT', 'ZIP member could not be inflated');
            }
        } else {
            fail('ERR_UNSUPPORTED', 'Unsupported ZIP compression method ' + entry.method);
        }
        if (data.length !== entry.uncompressedSize) fail('ERR_ZIP_CORRUPT', 'ZIP member size mismatch');
        if (crc32(data) !== entry.crc32) fail('ERR_ZIP_CORRUPT', 'ZIP member checksum failed');
        return data;
    }

    function decodeText(bytes) {
        var text = new TextDecoder('utf-8').decode(bytes);
        return text.replace(/^\uFEFF/, '');
    }

    async function readManifest(file) {
        var index = await readCentralDirectory(file);
        var byName = Object.create(null);
        index.entries.forEach(function (entry) { byName[entry.name] = entry; });
        var kind = byName['manifest.webmanifest'] ? 'modern'
            : byName['manifest.webapp'] ? 'legacy' : null;
        if (!kind) fail('ERR_MANIFEST_MISSING', 'Package has no manifest.webmanifest or manifest.webapp');
        var name = kind === 'modern' ? 'manifest.webmanifest' : 'manifest.webapp';
        var entry = byName[name];
        if (entry.uncompressedSize > MANIFEST_LIMIT) fail('ERR_MANIFEST_TOO_LARGE', 'Manifest is larger than 1 MiB');
        var bytes = await readEntryBytes(file, entry);
        var manifest;
        try {
            manifest = JSON.parse(decodeText(bytes));
        } catch (_) {
            fail('ERR_MANIFEST_INVALID', 'Manifest is not valid JSON');
        }
        if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
            fail('ERR_MANIFEST_INVALID', 'Manifest must be a JSON object');
        }
        if (typeof manifest.name !== 'string' || !manifest.name.trim()) {
            fail('ERR_MANIFEST_INVALID', 'Manifest has no name');
        }
        return {
            manifest: manifest,
            manifestBytes: bytes,
            manifestName: name,
            kind: kind,
            entries: index.entries
        };
    }

    function hasSignature(entries) {
        var names = Object.create(null);
        entries.forEach(function (entry) { names[entry.name] = true; });
        return SIGNATURE_MEMBERS.every(function (name) { return !!names[name]; });
    }

    async function readAllEntries(file) {
        var index = await readCentralDirectory(file);
        var result = [];
        var total = 0;
        for (var i = 0; i < index.entries.length; i += 1) {
            var entry = index.entries[i];
            if (entry.isDirectory) {
                result.push({ name: entry.name, data: new Uint8Array(0), directory: true });
                continue;
            }
            total += entry.uncompressedSize;
            if (total > TOTAL_LIMIT) fail('ERR_TOO_LARGE', 'Package contents exceed 32 MiB');
            var data = await readEntryBytes(file, entry);
            result.push({ name: entry.name, data: data, directory: false });
        }
        return { entries: result, hasSignature: hasSignature(index.entries) };
    }

    global.JeemZip = {
        ZipError: ZipError,
        SIGNATURE_MEMBERS: SIGNATURE_MEMBERS,
        MANIFEST_LIMIT: MANIFEST_LIMIT,
        TOTAL_LIMIT: TOTAL_LIMIT,
        readManifest: readManifest,
        readCentralDirectory: readCentralDirectory,
        readAllEntries: readAllEntries,
        readEntryBytes: readEntryBytes,
        hasSignature: hasSignature,
        crc32: crc32
    };
}(window));

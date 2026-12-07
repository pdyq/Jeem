/* In-app port of the KaiOS signature test fixture. Not real signing. */
(function (global) {
    'use strict';

    var MESSAGE_DIGEST_OID = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x09, 0x04];
    var SIGNED_DATA_OID = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02];
    var SHA1_OID = [0x2b, 0x0e, 0x03, 0x02, 0x1a];

    function SignError(code, message) {
        this.name = 'SignError';
        this.code = code;
        this.message = message || code;
        if (Error.captureStackTrace) Error.captureStackTrace(this, SignError);
    }
    SignError.prototype = Object.create(Error.prototype);
    SignError.prototype.constructor = SignError;

    function fail(code, message) {
        throw new SignError(code, message);
    }

    function equalBytes(bytes, offset, expected) {
        if (offset + expected.length > bytes.length) return false;
        for (var i = 0; i < expected.length; i += 1) {
            if (bytes[offset + i] !== expected[i]) return false;
        }
        return true;
    }

    function base64ToBytes(value) {
        var text = String(value || '');
        if (!text) fail('ERR_SIGNATURE', 'Embedded signature fixture is missing');
        var binary;
        try {
            binary = atob(text);
        } catch (_) {
            fail('ERR_SIGNATURE', 'Embedded signature fixture is not valid base64');
        }
        var bytes = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        return bytes;
    }

    function bytesToBase64(bytes) {
        var text = '';
        var chunk = 0x8000;
        for (var offset = 0; offset < bytes.length; offset += chunk) {
            text += String.fromCharCode.apply(null, bytes.subarray(offset, offset + chunk));
        }
        return btoa(text);
    }

    function sha1(bytes) {
        var h0 = 0x67452301;
        var h1 = 0xefcdab89;
        var h2 = 0x98badcfe;
        var h3 = 0x10325476;
        var h4 = 0xc3d2e1f0;
        var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        var words = new Uint32Array(80);

        function rol(value, bits) {
            return ((value << bits) | (value >>> (32 - bits))) >>> 0;
        }

        function block(source, offset) {
            for (var i = 0; i < 16; i += 1) words[i] = source.getUint32(offset + i * 4, false);
            for (var j = 16; j < 80; j += 1) {
                words[j] = rol(words[j - 3] ^ words[j - 8] ^ words[j - 14] ^ words[j - 16], 1);
            }
            var a = h0;
            var b = h1;
            var c = h2;
            var d = h3;
            var e = h4;
            for (var k = 0; k < 80; k += 1) {
                var f;
                var constant;
                if (k < 20) {
                    f = (b & c) | ((~b) & d);
                    constant = 0x5a827999;
                } else if (k < 40) {
                    f = b ^ c ^ d;
                    constant = 0x6ed9eba1;
                } else if (k < 60) {
                    f = (b & c) | (b & d) | (c & d);
                    constant = 0x8f1bbcdc;
                } else {
                    f = b ^ c ^ d;
                    constant = 0xca62c1d6;
                }
                var temp = (rol(a, 5) + f + e + constant + words[k]) >>> 0;
                e = d;
                d = c;
                c = rol(b, 30);
                b = a;
                a = temp;
            }
            h0 = (h0 + a) >>> 0;
            h1 = (h1 + b) >>> 0;
            h2 = (h2 + c) >>> 0;
            h3 = (h3 + d) >>> 0;
            h4 = (h4 + e) >>> 0;
        }

        var fullBlocks = bytes.length - (bytes.length % 64);
        for (var offset = 0; offset < fullBlocks; offset += 64) block(view, offset);
        var remainder = bytes.length - fullBlocks;
        var tailLength = remainder < 56 ? 64 : 128;
        var tail = new Uint8Array(tailLength);
        tail.set(bytes.subarray(fullBlocks));
        tail[remainder] = 0x80;
        var bitLength = bytes.length * 8;
        var tailView = new DataView(tail.buffer);
        tailView.setUint32(tailLength - 8, Math.floor(bitLength / 0x100000000), false);
        tailView.setUint32(tailLength - 4, bitLength >>> 0, false);
        block(tailView, 0);
        if (tailLength === 128) block(tailView, 64);

        var output = new Uint8Array(20);
        var outputView = new DataView(output.buffer);
        outputView.setUint32(0, h0, false);
        outputView.setUint32(4, h1, false);
        outputView.setUint32(8, h2, false);
        outputView.setUint32(12, h3, false);
        outputView.setUint32(16, h4, false);
        return output;
    }

    function derItem(bytes, offset, limit) {
        if (offset + 2 > limit) fail('ERR_SIGNATURE', 'Truncated CMS DER');
        var tag = bytes[offset];
        var first = bytes[offset + 1];
        if ((tag & 31) === 31) fail('ERR_SIGNATURE', 'High-tag CMS DER is unsupported');
        var cursor = offset + 2;
        var length;
        if (first < 128) {
            length = first;
        } else {
            var count = first & 127;
            if (!count || count > 4 || cursor + count > limit) fail('ERR_SIGNATURE', 'Invalid CMS DER length');
            length = 0;
            for (var i = 0; i < count; i += 1) length = length * 256 + bytes[cursor + i];
            if (length < 128 || bytes[cursor] === 0) fail('ERR_SIGNATURE', 'Non-minimal CMS DER length');
            cursor += count;
        }
        var end = cursor + length;
        if (end > limit) fail('ERR_SIGNATURE', 'CMS DER length exceeds container');
        return { tag: tag, start: cursor, end: end, next: end };
    }

    function derChildren(bytes, start, end) {
        var result = [];
        var cursor = start;
        while (cursor < end) {
            var item = derItem(bytes, cursor, end);
            result.push(item);
            cursor = item.next;
        }
        return result;
    }

    function requireTag(item, tag, label) {
        if (!item || item.tag !== tag) fail('ERR_SIGNATURE', 'Expected ' + label + ' in CMS DER');
    }

    function signerFields(rsa) {
        var root = derItem(rsa, 0, rsa.length);
        requireTag(root, 0x30, 'ContentInfo');
        if (root.next !== rsa.length) fail('ERR_SIGNATURE', 'Trailing bytes after CMS ContentInfo');
        var outer = derChildren(rsa, root.start, root.end);
        if (outer.length !== 2 || outer[0].tag !== 0x06 || !equalBytes(rsa, outer[0].start, SIGNED_DATA_OID)) {
            fail('ERR_SIGNATURE', 'CMS is not SignedData');
        }
        requireTag(outer[1], 0xa0, 'SignedData wrapper');
        var wrapper = derChildren(rsa, outer[1].start, outer[1].end);
        if (wrapper.length !== 1) fail('ERR_SIGNATURE', 'Invalid SignedData wrapper');
        requireTag(wrapper[0], 0x30, 'SignedData');
        var fields = derChildren(rsa, wrapper[0].start, wrapper[0].end);
        if (fields.length < 4) fail('ERR_SIGNATURE', 'Incomplete SignedData');
        requireTag(fields[fields.length - 1], 0x31, 'signerInfos');
        var signers = derChildren(rsa, fields[fields.length - 1].start, fields[fields.length - 1].end);
        if (signers.length !== 1) fail('ERR_SIGNATURE', 'CMS fixture must have one signer');
        requireTag(signers[0], 0x30, 'SignerInfo');
        var signer = derChildren(rsa, signers[0].start, signers[0].end);
        if (signer.length < 6) fail('ERR_SIGNATURE', 'Incomplete SignerInfo');
        requireTag(signer[2], 0x30, 'digestAlgorithm');
        var algorithmFields = derChildren(rsa, signer[2].start, signer[2].end);
        if (!algorithmFields.length || algorithmFields[0].tag !== 0x06) {
            fail('ERR_SIGNATURE', 'Missing CMS digest algorithm');
        }
        if (!equalBytes(rsa, algorithmFields[0].start, SHA1_OID)) {
            fail('ERR_UNSUPPORTED', 'Only the embedded SHA-1 fixture is supported');
        }
        requireTag(signer[3], 0xa0, 'signedAttrs');
        var attrs = derChildren(rsa, signer[3].start, signer[3].end);
        var digestValues = [];
        attrs.forEach(function (attr) {
            requireTag(attr, 0x30, 'signed attribute');
            var parts = derChildren(rsa, attr.start, attr.end);
            if (parts.length !== 2 || parts[0].tag !== 0x06) fail('ERR_SIGNATURE', 'Invalid signed attribute');
            if (!equalBytes(rsa, parts[0].start, MESSAGE_DIGEST_OID)) return;
            requireTag(parts[1], 0x31, 'messageDigest value set');
            var values = derChildren(rsa, parts[1].start, parts[1].end);
            if (values.length !== 1) fail('ERR_SIGNATURE', 'Expected one messageDigest value');
            requireTag(values[0], 0x04, 'messageDigest OCTET STRING');
            digestValues.push(values[0]);
        });
        if (digestValues.length !== 1) fail('ERR_SIGNATURE', 'Expected one CMS messageDigest');
        requireTag(signer[5], 0x04, 'CMS signature');
        return {
            digestStart: digestValues[0].start,
            digestEnd: digestValues[0].end,
            signature: rsa.slice(signer[5].start, signer[5].end)
        };
    }

    function patchCmsDigest(rsa, oldSf, newSf) {
        var fields = signerFields(rsa);
        if (fields.digestEnd - fields.digestStart !== 20) fail('ERR_SIGNATURE', 'Unexpected CMS digest length');
        var expected = sha1(oldSf);
        for (var i = 0; i < 20; i += 1) {
            if (rsa[fields.digestStart + i] !== expected[i]) {
                fail('ERR_SIGNATURE', 'Reference CMS digest does not match embedded SF');
            }
        }
        var digest = sha1(newSf);
        var changed = new Uint8Array(rsa);
        changed.set(digest, fields.digestStart);
        var check = signerFields(changed);
        if (check.digestStart !== fields.digestStart || check.digestEnd !== fields.digestEnd ||
            check.signature.length !== fields.signature.length) {
            fail('ERR_SIGNATURE', 'Unexpected CMS mutation');
        }
        return changed;
    }

    function validateName(name) {
        if (!name || name.indexOf(':') >= 0 || name.indexOf('\r') >= 0 || name.indexOf('\n') >= 0) {
            fail('ERR_ZIP_CORRUPT', 'Unsupported ZIP member name');
        }
        if (name.charAt(0) === '/' || name.indexOf('\\') >= 0 || name.split('/').indexOf('..') >= 0) {
            fail('ERR_ZIP_CORRUPT', 'Unsafe ZIP member path');
        }
    }

    function buildManifest(entries) {
        var encoder = new TextEncoder();
        var lines = ['Manifest-Version: 1.0\r\n', '\r\n'];
        entries.forEach(function (entry) {
            validateName(entry.name);
            lines.push('Name: ' + entry.name + '\r\n');
            lines.push('Digest-Algorithms: SHA1\r\n');
            lines.push('SHA1-Digest: ' + bytesToBase64(sha1(entry.data)) + '\r\n\r\n');
        });
        return encoder.encode(lines.join(''));
    }

    async function signIfNeeded(file) {
        if (!global.JeemZip) fail('ERR_DEPENDENCY', 'ZIP reader is unavailable');
        if (!global.fflate || typeof global.fflate.zipSync !== 'function') {
            fail('ERR_DEPENDENCY', 'ZIP writer is unavailable');
        }
        var index = await global.JeemZip.readCentralDirectory(file);
        if (global.JeemZip.hasSignature(index.entries)) return { blob: file, signed: false };
        var all = await global.JeemZip.readAllEntries(file);
        var partial = all.entries.some(function (entry) {
            return entry.name.indexOf('META-INF/') === 0 || entry.name.indexOf('META-VEN/') === 0;
        });
        if (partial) fail('ERR_SIGNATURE', 'Package has incomplete signing metadata');
        var manifestEntry = all.entries.some(function (entry) {
            return entry.name === 'manifest.webmanifest';
        });
        if (!manifestEntry) fail('ERR_MANIFEST_MISSING', 'Package has no manifest.webmanifest');
        var manifestMf = buildManifest(all.entries);
        var sf = new TextEncoder().encode(
            'Signature-Version: 1.0\r\nSHA1-Digest-Manifest: ' +
            bytesToBase64(sha1(manifestMf)) + '\r\n\r\n'
        );
        var rsa = base64ToBytes(global.JEEM_SIGNATURE_RSA_B64);
        var oldSf = base64ToBytes(global.JEEM_SIGNATURE_SF_B64);
        var signedRsa = patchCmsDigest(rsa, oldSf, sf);
        var output = Object.create(null);
        all.entries.forEach(function (entry) {
            output[entry.name] = [entry.data, { level: 6 }];
        });
        output['META-INF/zigbert.rsa'] = [signedRsa, { level: 6 }];
        output['META-INF/zigbert.sf'] = [sf, { level: 6 }];
        output['META-INF/manifest.mf'] = [manifestMf, { level: 6 }];
        var zipped;
        try {
            zipped = global.fflate.zipSync(output, { level: 6 });
        } catch (error) {
            fail('ERR_SIGNATURE', 'Could not rebuild signed ZIP');
        }
        if (zipped.length > global.JeemZip.TOTAL_LIMIT * 2) {
            fail('ERR_TOO_LARGE', 'Signed package is unexpectedly large');
        }
        return {
            blob: new Blob([zipped], { type: 'application/zip' }),
            signed: true
        };
    }

    global.JeemSign = {
        SignError: SignError,
        signIfNeeded: signIfNeeded,
        sha1: sha1,
        bytesToBase64: bytesToBase64
    };
}(window));

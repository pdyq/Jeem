/* In-app ZIP discovery through the KaiOS DeviceStorage API. */
(function (global) {
    'use strict';

    var ZIP_NAME = /\.zip$/i;
    var MAX_ENTRIES = 20000;
    var MAX_RESULTS = 100;

    function storageList() {
        var navigator = global.navigator || {};
        var b2g = navigator.b2g || null;
        var list = null;
        try {
            if (b2g && typeof b2g.getDeviceStorages === 'function') {
                list = b2g.getDeviceStorages('sdcard');
            } else if (typeof navigator.getDeviceStorages === 'function') {
                list = navigator.getDeviceStorages('sdcard');
            }
            if (!list && b2g && typeof b2g.getDeviceStorage === 'function') {
                var one = b2g.getDeviceStorage('sdcard');
                list = one ? [one] : [];
            }
            if (!list && typeof navigator.getDeviceStorage === 'function') {
                var legacyOne = navigator.getDeviceStorage('sdcard');
                list = legacyOne ? [legacyOne] : [];
            }
        } catch (_) {
            list = [];
        }
        if (!Array.isArray(list)) list = [];
        return list.filter(function (storage) { return !!storage; });
    }

    function isAvailable() {
        return storageList().length > 0;
    }

    function pathOf(file) {
        return String(file && (file.fullPath || file.mozFullPath || file.name) || '')
            .replace(/^\/+/, '');
    }

    function baseName(path) {
        var parts = path.split('/');
        return parts[parts.length - 1] || path;
    }

    function enumerate(storage, onEntry) {
        return new Promise(function (resolve, reject) {
            var cursor;
            try {
                cursor = storage.enumerate();
            } catch (_) {
                try {
                    cursor = storage.enumerate('');
                } catch (error) {
                    reject(error);
                    return;
                }
            }
            if (!cursor) {
                resolve();
                return;
            }
            var iterator = null;
            try {
                if (typeof cursor.next === 'function') {
                    iterator = cursor;
                } else if (typeof cursor.values === 'function') {
                    iterator = cursor.values();
                } else if (typeof Symbol !== 'undefined' && Symbol.asyncIterator &&
                    typeof cursor[Symbol.asyncIterator] === 'function') {
                    iterator = cursor[Symbol.asyncIterator]();
                }
            } catch (error) {
                reject(error);
                return;
            }
            if (iterator) {
                function step() {
                    var next;
                    try {
                        next = iterator.next();
                    } catch (error) {
                        reject(error);
                        return;
                    }
                    Promise.resolve(next).then(function (result) {
                        if (!result || result.done) {
                            resolve();
                            return;
                        }
                        try {
                            onEntry(result.value);
                        } catch (error) {
                            reject(error);
                            return;
                        }
                        step();
                    }, reject);
                }
                step();
                return;
            }
            if (typeof cursor.continue !== 'function') {
                resolve();
                return;
            }
            cursor.onsuccess = function () {
                if (cursor.done || !cursor.result) {
                    resolve();
                    return;
                }
                try {
                    onEntry(cursor.result);
                } catch (error) {
                    reject(error);
                    return;
                }
                try {
                    cursor.continue();
                } catch (error) {
                    reject(error);
                }
            };
            cursor.onerror = function () {
                reject(cursor.error || new Error('Could not read phone storage'));
            };
        });
    }

    async function listZips(onProgress) {
        var storages = storageList();
        if (!storages.length) {
            throw new Error('Phone storage is unavailable on this build.');
        }
        var seen = Object.create(null);
        var files = [];
        var scanned = 0;
        var truncated = false;
        for (var i = 0; i < storages.length; i += 1) {
            var storage = storages[i];
            var storageName = storage.storageName || 'sdcard';
            await enumerate(storage, function (file) {
                scanned += 1;
                if (scanned > MAX_ENTRIES) {
                    truncated = true;
                    return;
                }
                var path = pathOf(file);
                if (!path || !ZIP_NAME.test(path)) {
                    if (onProgress && scanned % 250 === 0) {
                        onProgress({ found: files.length, scanned: scanned });
                    }
                    return;
                }
                var key = storageName + ':' + path;
                if (seen[key]) return;
                seen[key] = true;
                files.push({
                    file: file,
                    name: baseName(path),
                    path: path,
                    size: file.size || 0,
                    storage: storageName
                });
                if (onProgress && (files.length % 4 === 0 || scanned % 250 === 0)) {
                    onProgress({ found: files.length, scanned: scanned });
                }
            });
        }
        files.sort(function (left, right) {
            return left.path.localeCompare(right.path);
        });
        if (files.length > MAX_RESULTS) {
            files = files.slice(0, MAX_RESULTS);
            truncated = true;
        }
        if (onProgress) onProgress({ found: files.length, scanned: scanned, done: true });
        return { files: files, scanned: scanned, truncated: truncated };
    }

    function describeError(error) {
        var text = String((error && error.message) || error || '').trim();
        if (/security|permission|denied|not allowed/i.test(text)) {
            return 'Jeem is not allowed to read phone storage. Check the app permission.';
        }
        return text || 'Could not read phone storage.';
    }

    global.JeemStorage = {
        isAvailable: isAvailable,
        listZips: listZips,
        describeError: describeError
    };
}(window));

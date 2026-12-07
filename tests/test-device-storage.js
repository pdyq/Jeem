#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadStorage(navigator) {
    const context = {
        console,
        Promise,
        setTimeout,
        clearTimeout,
        navigator
    };
    context.window = context;
    context.globalThis = context;
    vm.createContext(context);
    vm.runInContext(
        fs.readFileSync(path.join(__dirname, '..', 'js', 'device-storage.js'), 'utf8'),
        context,
        { filename: 'device-storage.js' }
    );
    return context.JeemStorage;
}

function file(name, fullPath, size) {
    return { name, fullPath, size };
}

function asyncStorage(items) {
    return {
        storageName: 'sdcard',
        enumerate() {
            let index = 0;
            return {
                values() {
                    return {
                        next() {
                            if (index >= items.length) return Promise.resolve({ done: true });
                            return Promise.resolve({ done: false, value: items[index++] });
                        }
                    };
                }
            };
        }
    };
}

function directAsyncStorage(items) {
    return {
        storageName: 'sdcard',
        enumerate() {
            let index = 0;
            return {
                next() {
                    if (index >= items.length) return Promise.resolve({ done: true });
                    return Promise.resolve({ done: false, value: items[index++] });
                }
            };
        }
    };
}

function legacyStorage(items) {
    return {
        storageName: 'sdcard',
        enumerate() {
            let index = 0;
            const cursor = {
                done: false,
                result: null,
                continue() {
                    setTimeout(() => {
                        if (index >= items.length) {
                            cursor.done = true;
                        } else {
                            cursor.result = items[index++];
                        }
                        cursor.onsuccess();
                    }, 0);
                }
            };
            setTimeout(() => cursor.continue(), 0);
            return cursor;
        }
    };
}

(async () => {
    const items = [
        file('zeta.zip', '/Download/zeta.zip', 2048),
        file('notes.txt', '/Download/notes.txt', 12),
        file('alpha.ZIP', '/sdcard/alpha.ZIP', 1024),
        file('alpha.ZIP', '/sdcard/alpha.ZIP', 1024)
    ];
    const asyncApi = loadStorage({
        b2g: {
            getDeviceStorages(type) {
                assert.equal(type, 'sdcard');
                return [asyncStorage(items)];
            }
        }
    });
    const progress = [];
    const asyncResult = await asyncApi.listZips(update => progress.push(update));
    assert.equal(asyncResult.files.length, 2);
    assert.deepEqual(Array.from(asyncResult.files, item => item.path), ['Download/zeta.zip', 'sdcard/alpha.ZIP']);
    assert.equal(asyncResult.files[0].name, 'zeta.zip');
    assert.equal(asyncResult.files[1].size, 1024);
    assert.equal(asyncResult.scanned, 4);
    assert.equal(asyncResult.truncated, false);
    assert.ok(progress.some(update => update.done === true));
    assert.equal(asyncApi.isAvailable(), true);

    const directApi = loadStorage({
        b2g: {
            getDeviceStorages() {
                return [directAsyncStorage(items)];
            }
        }
    });
    const directResult = await directApi.listZips();
    assert.equal(directResult.files.length, 2);
    assert.deepEqual(Array.from(directResult.files, item => item.path), ['Download/zeta.zip', 'sdcard/alpha.ZIP']);

    const legacyApi = loadStorage({
        getDeviceStorages(type) {
            assert.equal(type, 'sdcard');
            return [legacyStorage([items[0], items[1]])];
        }
    });
    const legacyResult = await legacyApi.listZips();
    assert.equal(legacyResult.files.length, 1);
    assert.equal(legacyResult.files[0].path, 'Download/zeta.zip');

    const absent = loadStorage({});
    assert.equal(absent.isAvailable(), false);
    await assert.rejects(() => absent.listZips(), /Phone storage is unavailable/);

    assert.match(absent.describeError(new Error('permission denied')), /not allowed/);
    assert.equal(absent.describeError(new Error('read failed')), 'read failed');

    console.log('Device storage tests passed');
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});

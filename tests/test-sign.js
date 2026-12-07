#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const fflate = require('../vendor/fflate.min.js');

async function loadBrowser() {
    const context = {
        console,
        Blob,
        File,
        Uint8Array,
        Uint32Array,
        DataView,
        ArrayBuffer,
        TextEncoder,
        TextDecoder,
        atob,
        btoa,
        crypto,
        setTimeout,
        clearTimeout,
        fetch,
        URL,
        fflate
    };
    context.window = context;
    context.globalThis = context;
    vm.createContext(context);
    for (const file of ['signature-fixture.js', 'zip-manifest.js', 'sign-zip.js', 'update-manifest.js']) {
        const source = fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8');
        vm.runInContext(source, context, { filename: file });
    }
    return context;
}

function makeZip(context, manifest, legacy) {
    const name = legacy ? 'manifest.webapp' : 'manifest.webmanifest';
    return context.fflate.zipSync({
        [name]: context.fflate.strToU8(JSON.stringify(manifest)),
        'js/app.js': context.fflate.strToU8('console.log("test");\n'),
        'css/app.css': context.fflate.strToU8('body { color: #000; }\n')
    }, { level: 6 });
}

(async () => {
    const context = await loadBrowser();
    const sha = context.JeemSign.sha1(new TextEncoder().encode('abc'));
    assert.equal(Buffer.from(sha).toString('hex'), 'a9993e364706816aba3e25717850c26c9cd0d89d');

    const manifest = {
        name: 'Test App',
        version: '1.2.3',
        b2g_features: { version: '1.2.3', origin: 'test-origin' }
    };
    const zip = makeZip(context, manifest, false);
    const file = new File([zip], 'test.zip', { type: 'application/zip' });
    const parsed = await context.JeemZip.readManifest(file);
    assert.equal(parsed.manifest.name, 'Test App');
    assert.equal(parsed.kind, 'modern');
    assert.equal(context.JeemZip.hasSignature(parsed.entries), false);

    const signed = await context.JeemSign.signIfNeeded(file);
    assert.equal(signed.signed, true);
    const output = new Uint8Array(await signed.blob.arrayBuffer());
    const members = context.fflate.unzipSync(output);
    for (const name of context.JeemZip.SIGNATURE_MEMBERS) {
        assert.ok(members[name], `missing ${name}`);
    }
    assert.equal(context.fflate.strFromU8(members['js/app.js']), 'console.log("test");\n');
    const signedFile = new File([output], 'signed.zip', { type: 'application/zip' });
    const signedInfo = await context.JeemZip.readManifest(signedFile);
    assert.equal(context.JeemZip.hasSignature(signedInfo.entries), true);
    const again = await context.JeemSign.signIfNeeded(signedFile);
    assert.equal(again.signed, false);

    const legacy = makeZip(context, { name: 'Legacy', version: '2.0.0' }, true);
    const legacyFile = new File([legacy], 'legacy.zip', { type: 'application/zip' });
    const legacyInfo = await context.JeemZip.readManifest(legacyFile);
    assert.equal(legacyInfo.kind, 'legacy');
    await assert.rejects(
        () => context.JeemSign.signIfNeeded(legacyFile),
        error => error.code === 'ERR_MANIFEST_MISSING'
    );

    const pathsA = context.JeemUpdate.paths(manifest);
    const pathsB = context.JeemUpdate.paths(manifest);
    assert.equal(pathsA.updatePath, pathsB.updatePath);
    assert.equal(pathsA.packagePath, pathsB.packagePath);
    const update = context.JeemUpdate.build(manifest, 'modern', 'http://127.0.0.1:8765', pathsA.packagePath, 1234);
    assert.equal(update.version, '1.2.3');
    assert.equal(update.packaged_size, 1234);
    assert.equal(update.b2g_features.origin, 'test-origin');
    const legacyUpdate = context.JeemUpdate.build(
        { name: 'Legacy', version: '2.0.0' }, 'legacy',
        'http://127.0.0.1:8765', pathsA.packagePath, 99
    );
    assert.equal(legacyUpdate.version, '2.0.0');
    assert.equal(legacyUpdate.type, 'web');
    assert.equal(legacyUpdate.b2g_features, undefined);

    console.log('JS tests passed');
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});

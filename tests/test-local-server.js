#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fakeSocket() {
    const listeners = new Map();
    const socket = {
        bufferedAmount: 0,
        chunks: [],
        closed: false,
        send(value) { this.chunks.push(value); return true; },
        close() { this.closed = true; },
        addEventListener(type, callback) {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(callback);
        },
        removeEventListener(type, callback) {
            const list = listeners.get(type) || [];
            const index = list.indexOf(callback);
            if (index >= 0) list.splice(index, 1);
        },
        emit(type, event) {
            (listeners.get(type) || []).forEach(callback => callback(event));
        }
    };
    return socket;
}

(async () => {
    let fakeServer;
    const context = {
        console,
        Blob,
        Uint8Array,
        TextEncoder,
        TextDecoder,
        ArrayBuffer,
        setTimeout,
        clearTimeout,
        navigator: {
            mozTCPSocket: {
                listen(port) {
                    fakeServer = {
                        localPort: port,
                        closed: false,
                        close() { this.closed = true; },
                        onconnect: null,
                        onerror: null
                    };
                    return fakeServer;
                }
            }
        }
    };
    context.window = context;
    context.globalThis = context;
    vm.createContext(context);
    vm.runInContext(
        fs.readFileSync(path.join(__dirname, '..', 'js', 'local-server.js'), 'utf8'),
        context,
        { filename: 'local-server.js' }
    );

    const server = new context.JeemLocalServer.LocalHttpServer();
    const started = await server.start(8765);
    assert.equal(started.port, 8765);
    assert.equal(started.baseUrl, 'http://127.0.0.1:8765');
    assert.equal(typeof fakeServer.onconnect, 'function');

    const socket = fakeSocket();
    fakeServer.onconnect({ socket });
    server.setRoute('/test', {
        kind: 'json',
        body: '{"ok":true}',
        contentType: 'application/x-web-app-manifest+json; charset=utf-8'
    });
    socket.emit('data', {
        data: new TextEncoder().encode(
            'GET /test HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n'
        ).buffer
    });
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(socket.closed, true);
    assert.ok(socket.chunks[0].includes('HTTP/1.1 200 OK'));
    assert.ok(socket.chunks[0].includes('Content-Length: 11'));
    assert.ok(socket.chunks[0].includes('application/x-web-app-manifest+json'));
    assert.equal(new TextDecoder().decode(socket.chunks[1]), '{"ok":true}');

    const binary = fakeSocket();
    server.setRoute('/package.zip', {
        kind: 'blob',
        blob: new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: 'application/zip' })
    });
    await server.sendRoute(binary, server.routes['/package.zip'], 'GET');
    assert.ok(binary.chunks[0].includes('Content-Length: 5'));
    assert.deepEqual(Array.from(new Uint8Array(binary.chunks[1])), [1, 2, 3, 4, 5]);
    assert.equal(binary.closed, true);

    const missing = fakeSocket();
    fakeServer.onconnect({ socket: missing });
    missing.emit('data', {
        data: new TextEncoder().encode('GET /missing HTTP/1.1\r\n\r\n').buffer
    });
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.ok(missing.chunks[0].includes('404 Not Found'));

    server.stop();
    assert.equal(fakeServer.closed, true);
    console.log('Local server tests passed');
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});

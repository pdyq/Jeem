/* Ephemeral loopback HTTP server for AppsManager installs. */
(function (global) {
    'use strict';

    var encoder = new TextEncoder();
    var DEFAULT_PORT = 8765;

    function toBytes(value) {
        if (value instanceof Uint8Array) return value;
        if (value instanceof ArrayBuffer) return new Uint8Array(value);
        if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
        if (typeof value === 'string') return encoder.encode(value);
        return new Uint8Array(0);
    }

    function concatBytes(left, right) {
        var result = new Uint8Array(left.length + right.length);
        result.set(left, 0);
        result.set(right, left.length);
        return result;
    }

    function indexOfHeader(bytes) {
        for (var i = 0; i + 3 < bytes.length; i += 1) {
            if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) {
                return i;
            }
        }
        return -1;
    }

    function LocalHttpServer() {
        this.server = null;
        this.port = 0;
        this.routes = Object.create(null);
        this.sockets = new Set();
        this.stopped = true;
        this.fallback = false;
    }

    LocalHttpServer.prototype.start = function (requestedPort) {
        var self = this;
        return new Promise(function (resolve, reject) {
            var api = navigator.mozTCPSocket;
            if (!api || typeof api.listen !== 'function') {
                reject(new Error('This build does not expose navigator.mozTCPSocket.listen'));
                return;
            }
            var base = requestedPort || DEFAULT_PORT;
            var attempts = [base, base + 1, base + 2, base + 3, base + 4, 0];
            var index = 0;
            function attempt() {
                if (index >= attempts.length) {
                    reject(new Error('No loopback port could be opened'));
                    return;
                }
                var port = attempts[index];
                index += 1;
                var server;
                try {
                    server = api.listen(port, { binaryType: 'arraybuffer' }, 4);
                } catch (error) {
                    if (index < attempts.length) attempt();
                    else reject(error);
                    return;
                }
                if (!server || typeof server.close !== 'function') {
                    reject(new Error('Loopback server could not be created'));
                    return;
                }
                self.server = server;
                self.stopped = false;
                self.fallback = port !== base;
                self.port = server.localPort || port;
                if (!self.port) {
                    try { server.close(); } catch (_) { /* Ignore close failure. */ }
                    if (index < attempts.length) attempt();
                    else reject(new Error('Loopback server did not report a port'));
                    return;
                }
                server.onconnect = function (event) {
                    var socket = event && event.socket ? event.socket : event;
                    if (socket && typeof socket.send === 'function') self.handleSocket(socket);
                };
                server.onerror = function (event) {
                    if (event && event.error) console.warn('[Jeem] loopback server error:', event.error);
                };
                resolve({
                    port: self.port,
                    baseUrl: 'http://127.0.0.1:' + self.port,
                    fallback: self.fallback
                });
            }
            attempt();
        });
    };

    LocalHttpServer.prototype.setRoute = function (path, route) {
        this.routes[path] = route;
    };

    LocalHttpServer.prototype.removeRoute = function (path) {
        delete this.routes[path];
    };

    LocalHttpServer.prototype.handleSocket = function (socket) {
        var self = this;
        var buffer = new Uint8Array(0);
        var handled = false;
        this.sockets.add(socket);

        function cleanup() {
            self.sockets.delete(socket);
            try {
                if (typeof socket.removeEventListener === 'function') {
                    socket.removeEventListener('data', onData);
                } else {
                    socket.ondata = null;
                }
            } catch (_) { /* Ignore. */ }
        }

        function onData(event) {
            if (handled) return;
            buffer = concatBytes(buffer, toBytes(event && event.data));
            if (buffer.length > 16384) {
                handled = true;
                self.sendStatus(socket, 431, 'Request headers too large');
                cleanup();
                return;
            }
            var headerEnd = indexOfHeader(buffer);
            if (headerEnd < 0) return;
            handled = true;
            var header;
            try {
                header = new TextDecoder('latin1').decode(buffer.slice(0, headerEnd));
            } catch (_) {
                header = String.fromCharCode.apply(null, buffer.slice(0, headerEnd));
            }
            var lines = header.split('\r\n');
            var parts = (lines[0] || '').split(' ');
            var method = parts[0] || '';
            var target = parts[1] || '/';
            var path = target.split('?')[0];
            var route = self.routes[path];
            if (!route) {
                self.sendStatus(socket, 404, 'Not found');
                cleanup();
                return;
            }
            self.sendRoute(socket, route, method).catch(function (error) {
                console.warn('[Jeem] loopback response failed:', error);
                try { socket.close(); } catch (_) { /* Ignore. */ }
            }).then(cleanup, cleanup);
        }

        try {
            if (typeof socket.addEventListener === 'function') socket.addEventListener('data', onData);
            else socket.ondata = onData;
        } catch (_) {
            socket.ondata = onData;
        }
        socket.onclose = cleanup;
        socket.onerror = cleanup;
    };

    LocalHttpServer.prototype.sendStatus = function (socket, status, message) {
        var text = message || '';
        var body = encoder.encode(text);
        var head = 'HTTP/1.1 ' + status + ' ' + (status === 404 ? 'Not Found' : 'Error') + '\r\n' +
            'Content-Type: text/plain; charset=utf-8\r\n' +
            'Content-Length: ' + body.length + '\r\n' +
            'Access-Control-Allow-Origin: *\r\n' +
            'Cache-Control: no-store\r\n' +
            'Connection: close\r\n\r\n';
        try { socket.send(head); } catch (_) { /* Ignore. */ }
        try { socket.send(body.buffer); } catch (_) { /* Ignore. */ }
        try { socket.close(); } catch (_) { /* Ignore. */ }
    };

    function waitForDrain(socket) {
        if (typeof socket.bufferedAmount !== 'number' || socket.bufferedAmount <= 0) {
            return Promise.resolve();
        }
        return new Promise(function (resolve) {
            var done = false;
            var timer = setTimeout(finish, 5000);
            function finish() {
                if (done) return;
                done = true;
                clearTimeout(timer);
                try {
                    if (typeof socket.removeEventListener === 'function') socket.removeEventListener('drain', finish);
                } catch (_) { /* Ignore. */ }
                resolve();
            }
            try {
                if (typeof socket.addEventListener === 'function') socket.addEventListener('drain', finish);
                else socket.ondrain = finish;
            } catch (_) {
                finish();
            }
        });
    }

    LocalHttpServer.prototype.sendRoute = async function (socket, route, method) {
        var body = route.kind === 'blob' ? route.blob : encoder.encode(String(route.body || ''));
        var bodyLength = route.kind === 'blob' ? body.size : body.length;
        var contentType = route.contentType || (route.kind === 'json'
            ? 'application/json; charset=utf-8'
            : route.kind === 'blob' ? 'application/zip' : 'text/plain; charset=utf-8');
        var head = 'HTTP/1.1 200 OK\r\n' +
            'Content-Type: ' + contentType + '\r\n' +
            'Content-Length: ' + bodyLength + '\r\n' +
            'Access-Control-Allow-Origin: *\r\n' +
            'Cache-Control: no-store\r\n' +
            'Connection: close\r\n\r\n';
        if (socket.send(head) === false) await waitForDrain(socket);
        if (method === 'HEAD') {
            socket.close();
            return;
        }
        if (route.kind !== 'blob') {
            if (socket.send(body.buffer) === false) await waitForDrain(socket);
            await waitForDrain(socket);
            socket.close();
            return;
        }
        var offset = 0;
        var chunkSize = 64 * 1024;
        while (offset < bodyLength) {
            if (socket.bufferedAmount > 256 * 1024) await waitForDrain(socket);
            var end = Math.min(offset + chunkSize, bodyLength);
            var chunk = await body.slice(offset, end).arrayBuffer();
            if (socket.send(chunk) === false) await waitForDrain(socket);
            offset = end;
        }
        await waitForDrain(socket);
        socket.close();
    };

    LocalHttpServer.prototype.stop = function () {
        this.stopped = true;
        this.sockets.forEach(function (socket) {
            try { socket.close(); } catch (_) { /* Ignore. */ }
        });
        this.sockets.clear();
        if (this.server) {
            try { this.server.close(); } catch (_) { /* Ignore. */ }
        }
        this.server = null;
        this.routes = Object.create(null);
    };

    global.JeemLocalServer = {
        LocalHttpServer: LocalHttpServer,
        DEFAULT_PORT: DEFAULT_PORT
    };
}(window));

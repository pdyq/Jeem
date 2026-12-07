/* Phone-local ZIP validation, fixture signing, loopback serving, install. */
(function (global) {
    'use strict';

    function LocalInstall() {
        this.server = null;
        this.info = null;
        this.stopped = true;
        this.timer = null;
    }

    LocalInstall.prototype.status = function (callback, title, detail, percent, indeterminate) {
        if (callback) callback({ title: title, detail: detail || '', percent: percent, indeterminate: !!indeterminate });
    };

    LocalInstall.prototype.prepare = async function (file, onStatus) {
        this.stop();
        this.status(onStatus, 'Reading ZIP', 'Checking the package manifest', 8, true);
        var parsed = await global.JeemZip.readManifest(file);
        this.status(onStatus, 'Signing package', 'Using the local test fixture', 24, true);
        var signed = await global.JeemSign.signIfNeeded(file);
        this.status(onStatus, 'Starting loopback server', 'AppsManager needs an HTTP URL', 48, true);
        var paths = global.JeemUpdate.paths(parsed.manifest);
        var server = new global.JeemLocalServer.LocalHttpServer();
        var started = await server.start(global.JeemLocalServer.DEFAULT_PORT);
        var baseUrl = started.baseUrl;
        var packageUrl = baseUrl + paths.packagePath;
        var update = global.JeemUpdate.build(parsed.manifest, parsed.kind, baseUrl, paths.packagePath, signed.blob.size);
        var updateUrl = baseUrl + paths.updatePath;
        server.setRoute(paths.prefix + '/probe', { kind: 'text', body: 'ok' });
        server.setRoute(paths.updatePath, {
            kind: 'json',
            contentType: 'application/x-web-app-manifest+json; charset=utf-8',
            body: JSON.stringify(update)
        });
        server.setRoute(paths.packagePath, { kind: 'blob', blob: signed.blob });
        this.server = server;
        this.info = {
            manifest: parsed.manifest,
            kind: parsed.kind,
            signed: signed.signed,
            packageSize: signed.blob.size,
            updateUrl: updateUrl,
            packageUrl: packageUrl,
            port: started.port,
            fallbackPort: started.fallback,
            update: update
        };
        this.stopped = false;
        return this.info;
    };

    LocalInstall.prototype.install = async function (file, onStatus) {
        var info;
        try {
            info = await this.prepare(file, onStatus);
        } catch (error) {
            this.stop();
            throw error;
        }
        this.status(onStatus, 'Installing', 'AppsManager is downloading from 127.0.0.1', 76, true);
        try {
            await global.JeemApps.installPackage(info.updateUrl);
            this.status(onStatus, 'Install requested', 'Keep Jeem open while the package finishes', 100, false);
            var self = this;
            clearTimeout(this.timer);
            this.timer = setTimeout(function () { self.stop(); }, 90000);
            return info;
        } catch (error) {
            this.stop();
            throw error;
        }
    };

    LocalInstall.prototype.probe = async function () {
        this.stop();
        var server = new global.JeemLocalServer.LocalHttpServer();
        var started = await server.start(global.JeemLocalServer.DEFAULT_PORT);
        this.server = server;
        this.stopped = false;
        server.setRoute('/jeem-probe', { kind: 'text', body: 'jeem-ok' });
        var controller = typeof AbortController === 'function' ? new AbortController() : null;
        var timer = controller ? setTimeout(function () { controller.abort(); }, 5000) : null;
        try {
            var response = await fetch(started.baseUrl + '/jeem-probe', {
                cache: 'no-store',
                signal: controller ? controller.signal : undefined
            });
            var text = await response.text();
            return {
                ok: response.ok && text === 'jeem-ok',
                port: started.port,
                body: text,
                error: response.ok ? '' : 'HTTP ' + response.status
            };
        } catch (error) {
            return { ok: false, port: started.port, body: '', error: String(error && error.message || error) };
        } finally {
            if (timer) clearTimeout(timer);
            this.stop();
        }
    };

    LocalInstall.prototype.stop = function () {
        clearTimeout(this.timer);
        this.timer = null;
        if (this.server) this.server.stop();
        this.server = null;
        this.stopped = true;
    };

    global.JeemLocalInstall = {
        LocalInstall: LocalInstall
    };
}(window));

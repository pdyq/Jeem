/* Computer staging-server discovery and AppsManager install. */
(function (global) {
    'use strict';

    var HOSTED_SERVER = 'https://jeem.pdyq.fyi';

    function normalizeBase(value) {
        var text = String(value || '').trim();
        if (!text) throw new Error('Enter the server address.');
        if (!/^https?:\/\//i.test(text)) text = 'http://' + text;
        var url;
        try {
            url = new URL(text);
        } catch (_) {
            throw new Error('The server address is not a valid URL.');
        }
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
            throw new Error('The server address must start with http:// or https://.');
        }
        url.hash = '';
        url.search = '';
        url.pathname = url.pathname.replace(/\/+$/, '');
        return url.href.replace(/\/+$/, '');
    }

    async function lookup(base, code) {
        var normalized = normalizeBase(base);
        var value = String(code || '').trim();
        if (!/^[0-9]{4}$/.test(value)) throw new Error('Enter the four-digit code from the desktop page.');
        var endpoint = new URL('/api/apps/' + value, normalized).href;
        var controller = typeof AbortController === 'function' ? new AbortController() : null;
        var timer = controller ? setTimeout(function () { controller.abort(); }, 12000) : null;
        var response;
        try {
            response = await fetch(endpoint, {
                cache: 'no-store',
                headers: { 'Accept': 'application/json' },
                signal: controller ? controller.signal : undefined
            });
        } catch (error) {
            throw new Error('Could not reach the Jeem server at ' + normalized + '.');
        } finally {
            if (timer) clearTimeout(timer);
        }
        if (response.status === 404) throw new Error('That code is unknown or expired.');
        if (!response.ok) throw new Error('The Jeem server returned HTTP ' + response.status + '.');
        var data;
        try {
            data = await response.json();
        } catch (_) {
            throw new Error('The Jeem server returned an invalid response.');
        }
        var rawUrl = data.update_url || data.manifest_url || data.url;
        if (!rawUrl) throw new Error('The Jeem server response has no update URL.');
        var updateUrl;
        try {
            updateUrl = new URL(rawUrl, normalized).href;
        } catch (_) {
            throw new Error('The Jeem server returned an invalid update URL.');
        }
        if (!/^https?:/i.test(updateUrl)) throw new Error('The update URL is not HTTP(S).');
        return {
            updateUrl: updateUrl,
            code: value,
            app: data.app || data.name || 'staged app',
            packageUrl: data.package_url || ''
        };
    }

    async function install(base, code, onStatus) {
        if (onStatus) onStatus({ title: 'Contacting server', detail: 'Looking up the four-digit code', percent: 20, indeterminate: true });
        var found = await lookup(base, code);
        if (onStatus) onStatus({ title: 'Installing ' + found.app, detail: 'Downloading from the server', percent: 65, indeterminate: true });
        await global.JeemApps.installPackage(found.updateUrl);
        if (onStatus) onStatus({ title: 'Install requested', detail: 'Keep Jeem open while the package finishes', percent: 100, indeterminate: false });
        return found;
    }

    function resolveServer(source, customUrl) {
        if (source !== 'custom') return HOSTED_SERVER;
        var text = String(customUrl || '').trim();
        if (!text) throw new Error('Set your server address in Settings.');
        return normalizeBase(text);
    }

    function displayHost(value) {
        var url = new URL(normalizeBase(value));
        return url.host || String(value);
    }

    global.JeemLanInstall = {
        HOSTED_SERVER: HOSTED_SERVER,
        normalizeBase: normalizeBase,
        resolveServer: resolveServer,
        displayHost: displayHost,
        lookup: lookup,
        install: install
    };
}(window));

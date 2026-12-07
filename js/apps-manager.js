/* AppsManager client, based on the public KaiOS 3 website helper. */
(function (global) {
    'use strict';

    var ROOT = 'http://127.0.0.1/api/v1/';
    var SCRIPT_PATHS = ['shared/core.js', 'shared/session.js', 'apps/service.js'];
    var REQUEST_FIELDS = {
        installPackage: ['InstallPackageRequest', 'updateUrl'],
        checkForUpdate: ['CheckForUpdateRequest', 'updateUrl'],
        update: ['UpdateRequest', 'manifestUrl'],
        installPwa: ['InstallPwaRequest', 'manifestUrl'],
        uninstall: ['UninstallRequest', 'manifestUrl']
    };
    var managerPromise = null;
    var scriptPromises = new Map();
    var lastDownloadFailure = null;

    function describeError(error) {
        var value = error && error.value;
        var candidates = [error, value, value && value.error, error && error.code, error && error.error];
        var code;
        for (var i = 0; i < candidates.length; i += 1) {
            if (typeof candidates[i] === 'number') { code = candidates[i]; break; }
        }
        var names = global.lib_apps && global.lib_apps.AppsServiceError;
        var name = '';
        if (code !== undefined && names) {
            var keys = Object.keys(names);
            for (var k = 0; k < keys.length; k += 1) {
                if (names[keys[k]] === code) { name = keys[k]; break; }
            }
        }
        var details = [name || (code === undefined ? '' : 'code ' + code), error && error.reason,
            error && error.message, typeof value === 'string' ? value : ''];
        var filtered = [];
        details.forEach(function (part) {
            if (part !== undefined && part !== null && part !== '' && filtered.indexOf(String(part)) < 0) {
                filtered.push(String(part));
            }
        });
        if (filtered.length) return filtered.join(': ');
        if (typeof error === 'string' && error) return error;
        if (error && typeof error === 'object') {
            try {
                var json = JSON.stringify(error);
                if (json && json !== '{}') return json;
            } catch (_) { /* Cyclic service object. */ }
        }
        return 'AppsManager returned no error details';
    }

    function errorText(error, includeDownloadFailure) {
        var detail = describeError(error);
        if (!includeDownloadFailure || lastDownloadFailure === null) return detail;
        var downloadDetail = describeError(lastDownloadFailure);
        return downloadDetail === detail ? detail : detail + '; download failed: ' + downloadDetail;
    }

    function watchDownloadFailures(manager) {
        if (!manager || typeof manager.addEventListener !== 'function' ||
            manager.APP_DOWNLOAD_FAILED_EVENT === undefined) return;
        try {
            manager.addEventListener(manager.APP_DOWNLOAD_FAILED_EVENT, function (event) {
                lastDownloadFailure = event && (event.reason || event.value || event);
                console.warn('[Jeem] AppsManager download failed:', event);
            });
        } catch (error) {
            console.warn('[Jeem] AppsManager download event unavailable:', error);
        }
    }

    function loadScript(path) {
        if (scriptPromises.has(path)) return scriptPromises.get(path);
        var promise = new Promise(function (resolve, reject) {
            var script = document.createElement('script');
            var timer = setTimeout(function () { reject(new Error('Timed out loading ' + path)); }, 12000);
            script.onload = function () { clearTimeout(timer); resolve(); };
            script.onerror = function () { clearTimeout(timer); reject(new Error('Could not load ' + path)); };
            script.src = ROOT + path;
            document.head.appendChild(script);
        }).catch(function (error) {
            scriptPromises.delete(path);
            throw error;
        });
        scriptPromises.set(path, promise);
        return promise;
    }

    async function connect() {
        if (managerPromise) return managerPromise;
        managerPromise = (async function () {
            for (var i = 0; i < SCRIPT_PATHS.length; i += 1) await loadScript(SCRIPT_PATHS[i]);
            if (!global.lib_session || !global.lib_session.Session ||
                !global.lib_apps || !global.lib_apps.AppsManager) {
                throw new Error('AppsManager client scripts are unavailable');
            }
            var token = 'secrettoken';
            if (navigator.b2g && navigator.b2g.externalapi &&
                typeof navigator.b2g.externalapi.getToken === 'function') {
                token = await navigator.b2g.externalapi.getToken();
            }
            return new Promise(function (resolve, reject) {
                var session = new global.lib_session.Session();
                var settled = false;
                var timer = setTimeout(function () {
                    finish(new Error('AppsManager connection timed out'));
                }, 12000);
                function finish(error, manager) {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    if (error) reject(error);
                    else {
                        watchDownloadFailures(manager);
                        resolve(manager);
                    }
                }
                try {
                    session.open('websocket', 'localhost', token, {
                        onsessionconnected: function () {
                            global.lib_apps.AppsManager.get(session).then(
                                function (manager) { finish(null, manager); },
                                function (error) { finish(error); }
                            );
                        },
                        onsessiondisconnected: function () {
                            managerPromise = null;
                            finish(new Error('AppsManager session disconnected'));
                        },
                        onsessionconnectionerror: function () {
                            finish(new Error('AppsManager session connection error'));
                        }
                    }, true);
                } catch (error) {
                    finish(error);
                }
            });
        })().catch(function (error) {
            managerPromise = null;
            throw error;
        });
        return managerPromise;
    }

    function callUrlMethod(manager, method, rawUrl, rest) {
        rest = rest || [];
        if (!manager || typeof manager[method] !== 'function') {
            return Promise.reject(new Error('AppsManager.' + method + ' is unavailable'));
        }
        var address;
        try {
            address = new URL(String(rawUrl)).href;
        } catch (_) {
            return Promise.reject(new Error('AppsManager needs a valid HTTP(S) URL'));
        }
        if (!/^https?:$/.test(new URL(address).protocol)) {
            return Promise.reject(new Error('AppsManager needs an HTTP(S) URL'));
        }
        var request = REQUEST_FIELDS[method];
        var codec = request && manager.wrapper_payload_message && manager.wrapper_payload_message[request[0]];
        var extra = method === 'checkForUpdate' ? { appsOption: rest[0] } : {};
        function accepts(value) {
            if (!codec || typeof codec.encode !== 'function') return false;
            try {
                var payload = {};
                payload[request[1]] = value;
                Object.keys(extra).forEach(function (key) { payload[key] = extra[key]; });
                codec.encode(payload);
                return true;
            } catch (_) {
                return false;
            }
        }
        var asObject = new URL(address);
        var first = !accepts(address) && accepts(asObject) ? asObject : address;
        function call(value) {
            return Promise.resolve().then(function () {
                return manager[method].apply(manager, [value].concat(rest));
            });
        }
        return call(first).catch(function (error) {
            var message = String((error && error.message) || error || '');
            if (typeof first === 'string' &&
                /Expected\s+URL\s*,\s*(?:bug\s+|but\s+)?got\s+string/i.test(message)) {
                return call(asObject);
            }
            if (typeof first !== 'string' &&
                /Expected\s+string\s*,\s*(?:bug\s+|but\s+)?got\s+(?:object|URL)/i.test(message)) {
                return call(address);
            }
            throw error;
        });
    }

    async function probe() {
        return connect();
    }

    async function getAll() {
        return (await connect()).getAll();
    }

    async function installPackage(updateUrl) {
        lastDownloadFailure = null;
        return callUrlMethod(await connect(), 'installPackage', updateUrl);
    }

    async function installPwa(manifestUrl) {
        return callUrlMethod(await connect(), 'installPwa', manifestUrl);
    }

    async function uninstall(manifestUrl) {
        return callUrlMethod(await connect(), 'uninstall', manifestUrl);
    }

    async function checkForUpdate(updateUrl) {
        return callUrlMethod(await connect(), 'checkForUpdate', updateUrl, [{ autoInstall: false }]);
    }

    async function update(manifestUrl) {
        return callUrlMethod(await connect(), 'update', manifestUrl);
    }

    async function updatePackage(updateUrl, manifestUrl) {
        lastDownloadFailure = null;
        var available = await checkForUpdate(updateUrl);
        if (!available) throw new Error('No update is available at this app\u2019s installed update URL');
        return callUrlMethod(await connect(), 'update', manifestUrl);
    }

    global.JeemApps = {
        connect: connect,
        probe: probe,
        getAll: getAll,
        installPackage: installPackage,
        installPwa: installPwa,
        uninstall: uninstall,
        checkForUpdate: checkForUpdate,
        update: update,
        updatePackage: updatePackage,
        describeError: describeError,
        errorText: errorText
    };
}(window));

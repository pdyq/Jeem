/* User-facing error translations for the sideload flows. */
(function (global) {
    'use strict';

    var MESSAGES = {
        ERR_FILE: 'No ZIP file was selected.',
        ERR_ZIP_CORRUPT: 'The ZIP is damaged, truncated, or not a valid package.',
        ERR_ZIP64: 'ZIP64 packages are not supported. Rebuild the app with a normal ZIP.',
        ERR_ENCRYPTED: 'Encrypted ZIP packages are not supported.',
        ERR_UNSUPPORTED: 'The ZIP uses an unsupported compression method.',
        ERR_MANIFEST_MISSING: 'The package has no manifest.webmanifest or manifest.webapp.',
        ERR_MANIFEST_TOO_LARGE: 'The package manifest is larger than 1 MiB.',
        ERR_MANIFEST_INVALID: 'The package manifest is not a valid app manifest.',
        ERR_TOO_LARGE: 'The package exceeds the 32 MiB in-app limit. Use the computer flow for larger apps.',
        ERR_SIGNATURE: 'The local signature test fixture could not be applied to this ZIP.',
        ERR_DEPENDENCY: 'A required local component is missing from this build.'
    };

    function describe(error) {
        if (!error) return 'Unknown error';
        if (typeof error === 'string') return error;
        return error.message || String(error);
    }

    function map(error, stage) {
        var code = error && error.code;
        if (code && MESSAGES[code]) {
            return {
                title: stage === 'lan' ? 'Computer install failed' : 'Phone install failed',
                message: MESSAGES[code],
                detail: describe(error)
            };
        }
        if (global.JeemApps && error) {
            var text = global.JeemApps.describeError(error);
            if (text && text !== 'AppsManager returned no error details') {
                return {
                    title: 'AppsManager could not install the app',
                    message: text,
                    detail: 'The package was served locally. Check the Diagnostics screen and firmware compatibility.'
                };
            }
        }
        var message = describe(error);
        if (/failed to fetch|networkerror|load failed|ns_error|connection refused/i.test(message)) {
            return {
                title: 'Network request failed',
                message: 'The phone could not reach the URL. Check that the computer address is correct and both devices are on the same Wi-Fi.',
                detail: message
            };
        }
        if (/tcp|loopback|moztcpsocket|port could not|socket/i.test(message)) {
            return {
                title: 'Local server unavailable',
                message: 'This firmware did not allow Jeem to open a loopback HTTP server. Use the computer flow.',
                detail: message
            };
        }
        return {
            title: stage === 'lan' ? 'Computer install failed' : 'Install failed',
            message: message,
            detail: ''
        };
    }

    global.JeemErrors = { map: map, describe: describe };
}(window));

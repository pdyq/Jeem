/* Stable local update URLs and update-manifest construction. */
(function (global) {
    'use strict';

    function fnv1a(text) {
        var hash = 0x811c9dc5;
        for (var i = 0; i < text.length; i += 1) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193) >>> 0;
        }
        return hash >>> 0;
    }

    function slugify(name) {
        var slug = String(name || 'app').toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 24);
        return slug || 'app';
    }

    function identity(manifest) {
        var features = manifest.b2g_features || {};
        var origin = features.origin || manifest.origin || '';
        var id = manifest.id || manifest.package_id || '';
        return [manifest.name || '', id, origin].join('|');
    }

    function randomHex(bytes) {
        var output = '';
        var values = new Uint8Array(bytes);
        if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
            global.crypto.getRandomValues(values);
        } else {
            for (var i = 0; i < values.length; i += 1) values[i] = Math.floor(Math.random() * 256);
        }
        for (var j = 0; j < values.length; j += 1) output += values[j].toString(16).padStart(2, '0');
        return output;
    }

    function paths(manifest, packageId) {
        var hash = fnv1a(identity(manifest)).toString(16).padStart(8, '0');
        var slug = slugify(manifest.name);
        var prefix = '/jeem-' + slug + '-' + hash;
        return {
            prefix: prefix,
            updatePath: prefix + '/update.webmanifest',
            packagePath: prefix + '/application.zip'
        };
    }

    function build(manifest, kind, baseUrl, path, size) {
        var source = JSON.parse(JSON.stringify(manifest));
        var features = source.b2g_features || null;
        var version = (features && features.version) || source.version || '1.0.0';
        var update;
        if (kind === 'modern' || features) {
            update = source;
            update.version = String(version);
            update.package_path = baseUrl + path;
            update.packaged_size = size;
            update.size = size;
            if (!update.type) update.type = 'web';
        } else {
            update = {
                name: source.name,
                version: String(version),
                package_path: baseUrl + path,
                packaged_size: size,
                size: size,
                type: 'web'
            };
        }
        return update;
    }

    global.JeemUpdate = {
        identity: identity,
        paths: paths,
        build: build,
        slugify: slugify,
        randomHex: randomHex
    };
}(window));

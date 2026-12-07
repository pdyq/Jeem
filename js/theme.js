/* Jeem theme + accent persistence. Mirrors Saad's theme.js. */
(function (global) {
    'use strict';

    var THEME_KEY = 'theme';
    var ACCENT_KEY = 'accent';
    var THEMES = Object.freeze(['light', 'dark']);
    var ACCENTS = Object.freeze([
        'red',
        'orange',
        'yellow',
        'green',
        'aqua',
        'blue',
        'purple',
        'pink',
        'monochrome'
    ]);

    function readAllowed(key, allowed, fallback) {
        try {
            var value = global.localStorage.getItem(key);
            return allowed.indexOf(value) >= 0 ? value : fallback;
        } catch (_err) {
            return fallback;
        }
    }

    function write(key, value) {
        try {
            global.localStorage.setItem(key, value);
        } catch (_err) {
            // Ignore storage quota errors on restricted devices.
        }
    }

    function apply(theme, accent) {
        if (document.documentElement) {
            document.documentElement.setAttribute('data-theme', theme);
            document.documentElement.setAttribute('data-accent', accent);
        }
        if (document.body) {
            document.body.setAttribute('data-theme', theme);
            document.body.setAttribute('data-accent', accent);
        }
    }

    var JeemTheme = {
        THEMES: THEMES,
        ACCENTS: ACCENTS,

        getTheme: function () {
            return readAllowed(THEME_KEY, THEMES, 'light');
        },

        getAccent: function () {
            return readAllowed(ACCENT_KEY, ACCENTS, 'purple');
        },

        preview: function (theme, accent) {
            apply(
                THEMES.indexOf(theme) >= 0 ? theme : 'light',
                ACCENTS.indexOf(accent) >= 0 ? accent : 'purple'
            );
        },

        setTheme: function (value) {
            var theme = THEMES.indexOf(value) >= 0 ? value : 'light';
            write(THEME_KEY, theme);
            apply(theme, this.getAccent());
            return theme;
        },

        setAccent: function (value) {
            var accent = ACCENTS.indexOf(value) >= 0 ? value : 'purple';
            write(ACCENT_KEY, accent);
            apply(this.getTheme(), accent);
            return accent;
        },

        apply: apply,

        loadAndApply: function () {
            var theme = this.getTheme();
            var accent = this.getAccent();
            apply(theme, accent);
            return { theme: theme, accent: accent };
        }
    };

    global.JeemTheme = JeemTheme;
    JeemTheme.loadAndApply();

    if (!document.body) {
        document.addEventListener('DOMContentLoaded', function () {
            JeemTheme.loadAndApply();
        });
    }
})(window);

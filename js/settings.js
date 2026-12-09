/* Jeem Settings screen: theme + accent color. Mirrors Saad's controller. */
(function (global) {
    'use strict';

    function JeemSettings(ctx) {
        this.ctx = ctx;
        this.navItems = [];
        this.currentIndex = 0;

        this.elGroupServer = document.getElementById('group-server');
        this.elGroupTheme = document.getElementById('group-theme');
        this.elGroupAccent = document.getElementById('group-accent');
        this.elServerInput = document.getElementById('custom-server');
        this.elThemeSelect = document.getElementById('theme-select');
        this.elAccentSelect = document.getElementById('accent-select');
        this.elAccentValue = document.getElementById('accent-value');
        this.elAccentSwatch = document.getElementById('accent-swatch');
        this.elAccentPicker = document.getElementById('accent-picker');
        this.elAccentOptions = Array.prototype.slice.call(
            document.querySelectorAll('#accent-picker-list .accent-option')
        );
        this.accentPickerOpen = false;
        this.accentPickerIndex = 0;

        this.bindEvents();
    }

    JeemSettings.prototype.bindEvents = function () {
        var self = this;
        if (this.elThemeSelect) {
            this.elThemeSelect.addEventListener('change', function () {
                self.applyPreview();
            });
        }
        if (this.elAccentSelect) {
            this.elAccentSelect.addEventListener('change', function () {
                self.updateAccentSwatch();
                self.applyPreview();
            });
        }
    };

    JeemSettings.prototype.hydrate = function () {
        if (this.elServerInput && this.ctx && this.ctx.getCustomServer) {
            this.elServerInput.value = this.ctx.getCustomServer() || '';
        }
        if (global.JeemTheme) {
            if (this.elThemeSelect) this.elThemeSelect.value = global.JeemTheme.getTheme();
            if (this.elAccentSelect) this.elAccentSelect.value = global.JeemTheme.getAccent();
        }
        this.updateAccentSwatch();
    };

    JeemSettings.prototype.updateAccentSwatch = function () {
        if (!this.elAccentSelect) return;
        var accent = this.elAccentSelect.value;
        if (this.elAccentSwatch) {
            this.elAccentSwatch.setAttribute('data-swatch', accent);
        }
        if (this.elAccentValue) {
            var option = this.elAccentSelect.options[this.elAccentSelect.selectedIndex];
            this.elAccentValue.textContent = option ? option.textContent : 'Purple';
        }
    };

    JeemSettings.prototype.applyPreview = function () {
        if (!global.JeemTheme) return;
        global.JeemTheme.preview(
            this.elThemeSelect ? this.elThemeSelect.value : 'light',
            this.elAccentSelect ? this.elAccentSelect.value : 'purple'
        );
    };

    JeemSettings.prototype.show = function () {
        this.closeAccentPicker();
        this.hydrate();
        this.setupNavigation();
        this.updateSoftkeys();
    };

    JeemSettings.prototype.setupNavigation = function () {
        this.navItems = [this.elGroupTheme, this.elGroupAccent, this.elGroupServer].filter(Boolean);
        this.currentIndex = 0;
        this.updateHighlight();
    };

    JeemSettings.prototype.updateHighlight = function () {
        var self = this;
        this.navItems.forEach(function (el) { el.classList.remove('is-focused'); });
        var active = this.navItems[this.currentIndex];
        if (active) {
            active.classList.add('is-focused');
            if (typeof active.scrollIntoView === 'function') {
                active.scrollIntoView({ block: 'nearest' });
            }
            this.updateSoftkeys();
        }
    };

    JeemSettings.prototype.updateSoftkeys = function () {
        if (this.ctx && this.ctx.softkeys) {
            this.ctx.softkeys.set({ left: 'Back', center: 'Select', right: 'Save' });
        }
    };

    JeemSettings.prototype.openAccentPicker = function () {
        if (!this.elAccentPicker || this.elAccentOptions.length === 0) return;
        this.accentPickerOpen = true;
        this.accentPickerIndex = Math.max(
            0,
            this.elAccentOptions.findIndex(function (el) {
                return el.dataset.accent === this.elAccentSelect.value;
            }.bind(this))
        );
        this.elAccentPicker.hidden = false;
        this.updateAccentPickerHighlight();
        if (this.ctx && this.ctx.softkeys) {
            this.ctx.softkeys.set({ left: 'Back', center: 'Select', right: '' });
        }
    };

    JeemSettings.prototype.closeAccentPicker = function () {
        if (this.elAccentPicker) this.elAccentPicker.hidden = true;
        this.accentPickerOpen = false;
    };

    JeemSettings.prototype.updateAccentPickerHighlight = function () {
        var self = this;
        var selected = this.elAccentSelect ? this.elAccentSelect.value : 'purple';
        this.elAccentOptions.forEach(function (el, index) {
            var checked = el.dataset.accent === selected;
            el.classList.toggle('is-focused', index === self.accentPickerIndex);
            el.classList.toggle('is-current', checked);
            el.setAttribute('aria-selected', checked ? 'true' : 'false');
            var radio = el.querySelector('.kai-radio-btn');
            if (radio) radio.classList.toggle('is-checked', checked);
        });
        var active = this.elAccentOptions[this.accentPickerIndex];
        if (active && typeof active.scrollIntoView === 'function') {
            active.scrollIntoView({ block: 'nearest' });
        }
    };

    JeemSettings.prototype.chooseAccent = function () {
        var option = this.elAccentOptions[this.accentPickerIndex];
        if (!option || !this.elAccentSelect) return;
        this.elAccentSelect.value = option.dataset.accent;
        this.updateAccentSwatch();
        this.applyPreview();
        this.closeAccentPicker();
        this.updateSoftkeys();
    };

    JeemSettings.prototype.handleAccentPickerKeyDown = function (event) {
        if (event.key === 'ArrowUp') {
            event.preventDefault();
            this.accentPickerIndex =
                (this.accentPickerIndex - 1 + this.elAccentOptions.length) %
                this.elAccentOptions.length;
            this.updateAccentPickerHighlight();
        } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            this.accentPickerIndex =
                (this.accentPickerIndex + 1) % this.elAccentOptions.length;
            this.updateAccentPickerHighlight();
        } else if (event.key === 'Enter' || event.key === 'SoftCenter') {
            event.preventDefault();
            this.chooseAccent();
        } else if (event.key === 'SoftLeft' || event.key === 'Backspace' || event.key === 'Escape') {
            event.preventDefault();
            this.closeAccentPicker();
            this.updateSoftkeys();
        } else if (event.key === 'SoftRight') {
            event.preventDefault();
        }
        return true;
    };

    JeemSettings.prototype.beginServerEdit = function () {
        this.navItems.forEach(function (el) { el.classList.remove('is-focused'); });
        if (this.ctx && this.ctx.enterEdit) this.ctx.enterEdit(this.elGroupServer);
    };

    JeemSettings.prototype.activate = function () {
        var activeGroup = this.navItems[this.currentIndex];
        if (activeGroup === this.elGroupAccent) {
            this.openAccentPicker();
            return;
        }
        if (activeGroup === this.elGroupServer) {
            this.beginServerEdit();
            return;
        }
        var control = activeGroup.querySelector('select');
        if (control) {
            control.focus();
            control.click();
        }
    };

    JeemSettings.prototype.save = function () {
        this.closeAccentPicker();
        var theme = this.elThemeSelect ? this.elThemeSelect.value : 'light';
        var accent = this.elAccentSelect ? this.elAccentSelect.value : 'purple';
        if (global.JeemTheme) {
            global.JeemTheme.setTheme(theme);
            global.JeemTheme.setAccent(accent);
        }
        if (this.ctx && this.ctx.exit) this.ctx.exit();
    };

    JeemSettings.prototype.cancel = function () {
        this.closeAccentPicker();
        if (global.JeemTheme) global.JeemTheme.loadAndApply();
        if (this.ctx && this.ctx.exit) this.ctx.exit();
    };

    JeemSettings.prototype.handleKeyDown = function (event) {
        if (this.ctx && this.ctx.isEditing && this.ctx.isEditing()) {
            return false;
        }
        if (this.accentPickerOpen) {
            return this.handleAccentPickerKeyDown(event);
        }

        if (document.activeElement && document.activeElement.tagName === 'SELECT') {
            if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(event.key) >= 0) {
                document.activeElement.blur();
            }
        }

        var activeGroup = this.navItems[this.currentIndex];

        if (event.key === 'ArrowUp') {
            event.preventDefault();
            this.currentIndex = (this.currentIndex - 1 + this.navItems.length) % this.navItems.length;
            this.updateHighlight();
        } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            this.currentIndex = (this.currentIndex + 1) % this.navItems.length;
            this.updateHighlight();
        } else if (event.key === 'Enter' || event.key === 'SoftCenter') {
            event.preventDefault();
            if (activeGroup === this.elGroupServer) {
                this.beginServerEdit();
            } else if (activeGroup === this.elGroupAccent) {
                this.openAccentPicker();
            } else {
                var control = activeGroup.querySelector('select');
                if (control) {
                    control.focus();
                    control.click();
                }
            }
        } else if (event.key === 'SoftRight') {
            event.preventDefault();
            this.save();
        } else if (event.key === 'SoftLeft' || event.key === 'Backspace' || event.key === 'Escape') {
            event.preventDefault();
            this.cancel();
        }

        return true;
    };

    global.JeemSettings = JeemSettings;
})(window);

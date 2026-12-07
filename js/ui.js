/* QVGA UI helpers: focus, softkeys, toasts, and modal dialogs. */
(function (global) {
    'use strict';

    function byId(id) {
        return document.getElementById(id);
    }

    function formatBytes(bytes) {
        if (!bytes && bytes !== 0) return '';
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function Toast() {
        this.element = byId('toast');
        this.timer = null;
    }

    Toast.prototype.show = function (message, duration) {
        var self = this;
        if (!this.element) return;
        this.element.textContent = message;
        this.element.hidden = false;
        this.element.classList.add('is-visible');
        clearTimeout(this.timer);
        this.timer = setTimeout(function () {
            self.element.classList.remove('is-visible');
            self.element.hidden = true;
        }, duration || 2600);
    };

    function Softkeys() {
        this.left = byId('soft-left');
        this.center = byId('soft-center');
        this.right = byId('soft-right');
    }

    Softkeys.prototype.set = function (values) {
        values = values || {};
        if (this.left) this.left.textContent = values.left || '';
        if (this.center) this.center.textContent = values.center || '';
        if (this.right) this.right.textContent = values.right || '';
    };

    Softkeys.prototype.get = function () {
        return {
            left: this.left ? this.left.textContent : '',
            center: this.center ? this.center.textContent : '',
            right: this.right ? this.right.textContent : ''
        };
    };

    function FocusManager() {
        this.container = null;
        this.items = [];
        this.index = -1;
        this.previousContainer = null;
        this.previousElement = null;
        this.defaultElement = null;
        this.onBack = null;
        this.onUp = null;
        this.onHorizontal = null;
        this.onEmptyActivate = null;
        this.onActivate = null;
        this.onCenter = null;
        this.externalKeyHandler = null;
        var self = this;
        document.addEventListener('keydown', function (event) { self.handleKey(event); }, true);
        document.addEventListener('focusin', function (event) {
            var index = self.items.indexOf(event.target);
            if (index >= 0) self.setIndex(index, false);
        });
    }

    FocusManager.prototype.isVisible = function (element) {
        if (!element || element.hidden || element.disabled) return false;
        if (element.closest && element.closest('[hidden]')) return false;
        return !!(element.offsetWidth || element.offsetHeight || element.getClientRects().length);
    };

    FocusManager.prototype.collect = function () {
        var self = this;
        if (!this.container) return [];
        return Array.prototype.slice.call(this.container.querySelectorAll('[data-focusable]'))
            .filter(function (element) { return self.isVisible(element); });
    };

    FocusManager.prototype.setContainer = function (container, remember) {
        if (remember !== false) {
            var active = document.activeElement;
            this.previousContainer = this.container;
            this.previousElement = this.items.indexOf(active) >= 0
                ? active
                : (this.items[this.index] || active);
        }
        this.container = container;
        this.items = this.collect();
        this.index = -1;
        this.focusFirst();
    };

    FocusManager.prototype.setDefault = function (element) {
        this.defaultElement = element || null;
    };

    FocusManager.prototype.focusElement = function (element) {
        this.items = this.collect();
        var index = this.items.indexOf(element);
        this.setIndex(index >= 0 ? index : 0, true);
    };

    FocusManager.prototype.restoreContainer = function () {
        if (this.previousContainer) {
            var previous = this.previousContainer;
            var previousElement = this.previousElement;
            this.previousContainer = null;
            this.previousElement = null;
            this.setContainer(previous, false);
            if (previousElement) this.focusElement(previousElement);
        }
    };

    FocusManager.prototype.refresh = function () {
        var active = document.activeElement;
        this.items = this.collect();
        var index = this.items.indexOf(active);
        if (index < 0 && this.defaultElement) index = this.items.indexOf(this.defaultElement);
        this.setIndex(index >= 0 ? index : 0, true);
    };

    FocusManager.prototype.clearClasses = function () {
        this.items.forEach(function (element) { element.classList.remove('is-focused'); });
    };

    FocusManager.prototype.setIndex = function (index, moveFocus) {
        if (!this.items.length) {
            this.index = -1;
            return;
        }
        if (index < 0) index = this.items.length - 1;
        if (index >= this.items.length) index = 0;
        this.clearClasses();
        this.index = index;
        var element = this.items[index];
        element.classList.add('is-focused');
        if (moveFocus !== false && typeof element.focus === 'function') {
            try { element.focus(); } catch (_) { /* Ignore focus errors. */ }
        }
    };

    FocusManager.prototype.focusFirst = function () {
        this.items = this.collect();
        this.setIndex(0, true);
    };

    FocusManager.prototype.move = function (dx, dy) {
        if (!this.items.length) return;
        if (this.index < 0) {
            this.setIndex(0, true);
            return;
        }
        var current = this.items[this.index].getBoundingClientRect();
        var cx = current.left + current.width / 2;
        var cy = current.top + current.height / 2;
        var best = -1;
        var bestScore = Infinity;
        for (var i = 0; i < this.items.length; i += 1) {
            if (i === this.index) continue;
            var rect = this.items[i].getBoundingClientRect();
            var x = rect.left + rect.width / 2;
            var y = rect.top + rect.height / 2;
            var forward = dx ? (x - cx) * dx : (y - cy) * dy;
            if (forward <= 2) continue;
            var lateral = dx ? Math.abs(y - cy) : Math.abs(x - cx);
            var score = forward + lateral * 2.4;
            if (score < bestScore) {
                bestScore = score;
                best = i;
            }
        }
        if (best < 0 && dy) {
            this.setIndex(dy > 0 ? 0 : this.items.length - 1, true);
        } else if (best >= 0) {
            this.setIndex(best, true);
        }
    };

    FocusManager.prototype.activate = function () {
        if (this.onActivate && this.onActivate()) return;
        var element = this.items[this.index];
        if (!element) {
            if (this.onEmptyActivate) this.onEmptyActivate();
            return;
        }
        if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') return;
        if (typeof element.click === 'function') element.click();
    };

    FocusManager.prototype.handleKey = function (event) {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (this.externalKeyHandler) {
            var handled = this.externalKeyHandler(event);
            if (handled) return;
        }
        var key = event.key;
        if (key === 'SoftCenter') {
            if (this.onCenter) {
                event.preventDefault();
                this.onCenter();
            }
            return;
        }
        var tag = document.activeElement && document.activeElement.tagName;
        var isText = tag === 'INPUT' || tag === 'TEXTAREA';
        if (isText) {
            if (key === 'SoftLeft' && byId('soft-left')) {
                event.preventDefault();
                byId('soft-left').click();
            } else if (key === 'SoftRight' && byId('soft-right')) {
                event.preventDefault();
                byId('soft-right').click();
            }
            return;
        }
        if (key === 'ArrowDown' || key === 'ArrowUp') {
            if (isText && document.activeElement.type === 'number') return;
            if (key === 'ArrowUp' && this.onUp && this.onUp()) {
                event.preventDefault();
                return;
            }
            event.preventDefault();
            this.move(0, key === 'ArrowDown' ? 1 : -1);
            return;
        }
        if (key === 'ArrowRight' || key === 'ArrowLeft') {
            if (isText) return;
            event.preventDefault();
            var dx = key === 'ArrowRight' ? 1 : -1;
            if (this.onHorizontal && this.onHorizontal(dx)) return;
            this.move(dx, 0);
            return;
        }
        if (key === 'Enter') {
            if (isText) return;
            event.preventDefault();
            this.activate();
            return;
        }
        if (key === 'Escape' || key === 'Backspace') {
            if (isText && key === 'Backspace') return;
            if (this.onBack) {
                event.preventDefault();
                this.onBack();
            }
            return;
        }
        if (key === 'SoftLeft' && byId('soft-left')) {
            event.preventDefault();
            byId('soft-left').click();
        }
        if (key === 'SoftRight' && byId('soft-right')) {
            event.preventDefault();
            byId('soft-right').click();
        }
    };

    function Dialog(focus, softkeys) {
        this.element = byId('dialog');
        this.title = byId('dialog-title');
        this.body = byId('dialog-body');
        this.focus = focus;
        this.softkeys = softkeys;
        this.savedSoftkeys = null;
        this.onConfirm = null;
        this.onCancel = null;
    }

    Dialog.prototype.show = function (options) {
        options = options || {};
        var visible = this.element && !this.element.hidden;
        if (!visible && this.softkeys && !this.savedSoftkeys) {
            this.savedSoftkeys = this.softkeys.get();
        }
        this.onConfirm = options.onConfirm || null;
        this.onCancel = options.onCancel || null;
        if (this.title) this.title.textContent = options.title || '';
        if (this.body) this.body.textContent = options.body || '';
        if (this.softkeys) {
            this.softkeys.set({
                left: options.cancelText || '',
                center: options.confirmText || 'OK',
                right: ''
            });
        }
        if (this.element) this.element.hidden = false;
        if (this.focus) this.focus.setContainer(this.element, true);
    };

    Dialog.prototype.finish = function (confirmed) {
        var callback = confirmed ? this.onConfirm : this.onCancel;
        this.hide();
        if (callback) callback();
    };

    Dialog.prototype.confirm = function () {
        this.finish(true);
    };

    Dialog.prototype.cancel = function () {
        this.finish(false);
    };

    Dialog.prototype.isOpen = function () {
        return !!(this.element && !this.element.hidden);
    };

    Dialog.prototype.hide = function () {
        if (this.element) this.element.hidden = true;
        if (this.focus) this.focus.restoreContainer();
        if (this.softkeys && this.savedSoftkeys) {
            this.softkeys.set(this.savedSoftkeys);
            this.savedSoftkeys = null;
        }
    };

    global.JeemUI = {
        byId: byId,
        formatBytes: formatBytes,
        Toast: Toast,
        Softkeys: Softkeys,
        FocusManager: FocusManager,
        Dialog: Dialog
    };
}(window));

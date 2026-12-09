/* Jeem app wiring and screen state. */
(function (global) {
    'use strict';

    var UI = global.JeemUI;
    var TABS = ['computer', 'phone', 'diagnostics'];
    var views = {};
    var state = {
        view: 'phone',
        returnView: 'phone',
        editing: null,
        file: null,
        fileInfo: null,
        packageError: '',
        busy: false,
        installPending: false,
        pendingTimer: null,
        source: 'hosted',
        customServerUrl: '',
        customReturn: false,
        storageBusy: false,
        storageScanned: false,
        storageFiles: [],
        storageSelected: null,
        storageTruncated: false,
        diagRunning: false,
        diagChecked: false
    };
    var focus = new UI.FocusManager();
    var toast = new UI.Toast();
    var softkeys = new UI.Softkeys();
    var dialog = new UI.Dialog(focus, softkeys);
    var local = new global.JeemLocalInstall.LocalInstall();
    var settings = null;

    function el(id) {
        return document.getElementById(id);
    }

    function setText(id, text) {
        var node = el(id);
        if (node) node.textContent = text;
    }

    function updateTabs() {
        var tabs = document.querySelectorAll('#main-tabs .kai-tab');
        Array.prototype.forEach.call(tabs, function (tab) {
            var active = tab.getAttribute('data-tab') === state.view;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-selected', active ? 'true' : 'false');
        });
    }

    function manifestVersion(manifest) {
        if (manifest.b2g_features && manifest.b2g_features.version) return manifest.b2g_features.version;
        return manifest.version || '1.0.0';
    }

    function hasTcpServer() {
        return !!(navigator.mozTCPSocket && typeof navigator.mozTCPSocket.listen === 'function');
    }

    function sourceLabel() {
        if (state.source !== 'custom') return 'jeem.pdyq.fyi';
        if (!state.customServerUrl) return 'Custom · not set';
        try {
            return global.JeemLanInstall.displayHost(state.customServerUrl);
        } catch (_) {
            return 'Custom · invalid';
        }
    }

    function renderSource() {
        setText('source-value', sourceLabel());
        var rows = document.querySelectorAll('#source-list [data-source]');
        Array.prototype.forEach.call(rows, function (row) {
            var active = row.getAttribute('data-source') === state.source;
            row.classList.toggle('is-selected', active);
            row.setAttribute('aria-checked', active ? 'true' : 'false');
            var radio = row.querySelector('.kai-radio-btn');
            if (radio) radio.classList.toggle('is-checked', active);
        });
        var input = el('custom-server');
        if (input && input !== document.activeElement) input.value = state.customServerUrl || '';
    }

    function loadTargets() {
        try {
            var legacy = localStorage.getItem('jeem.server') || '';
            var source = localStorage.getItem('jeem.source');
            var custom = localStorage.getItem('jeem.customServer') || '';
            if (!source && legacy) {
                if (/jeem\.pdyq\.fyi/i.test(legacy)) {
                    source = 'hosted';
                } else {
                    source = 'custom';
                    custom = legacy;
                }
            }
            state.source = source === 'custom' ? 'custom' : 'hosted';
            state.customServerUrl = custom;
        } catch (_) {
            state.source = 'hosted';
            state.customServerUrl = '';
        }
    }

    function saveTargets() {
        try {
            localStorage.setItem('jeem.source', state.source);
            localStorage.setItem('jeem.customServer', state.customServerUrl);
        } catch (_) { /* Storage may be unavailable. */ }
    }

    function chooseSource(name) {
        state.source = name === 'custom' ? 'custom' : 'hosted';
        saveTargets();
        renderSource();
        if (state.source === 'custom' && !state.customServerUrl) {
            state.customReturn = true;
            showView('settings');
            if (settings) settings.beginServerEdit();
            toast.show('Enter your server address');
            return;
        }
        showView('computer');
    }

    function initialFocus(name) {
        if (name === 'computer') return el('source-row');
        if (name === 'source') return document.querySelector('#source-list [data-focusable]');
        if (name === 'phone') return el('package-row');
        if (name === 'zipPicker') return document.querySelector('#picker-list [data-focusable]');
        return null;
    }

    function renderSoftkeys() {
        if (state.editing) {
            softkeys.set({ left: 'Back', center: 'Done', right: 'Clear' });
            return;
        }
        if (state.view === 'computer') {
            softkeys.set({ left: 'Clear', center: 'Select', right: 'Install' });
        } else if (state.view === 'source') {
            softkeys.set({ left: 'Back', center: 'Select', right: '' });
        } else if (state.view === 'phone') {
            softkeys.set({ left: '', center: 'Open', right: 'Install' });
        } else if (state.view === 'zipPicker') {
            softkeys.set({ left: 'Back', center: 'Select', right: 'Rescan' });
        } else if (state.view === 'diagnostics') {
            softkeys.set({ left: '', center: state.diagRunning ? 'Checking' : 'Check', right: 'Settings' });
        } else if (state.view === 'settings') {
            softkeys.set({ left: 'Back', center: 'Select', right: 'Save' });
        } else if (state.view === 'progress') {
            softkeys.set({ left: 'Back', center: '', right: '' });
        }
    }

    function showView(name, options) {
        options = options || {};
        if (state.editing) finishEditing();
        Object.keys(views).forEach(function (key) {
            if (views[key]) views[key].hidden = key !== name;
        });
        state.view = name;
        var isTab = TABS.indexOf(name) >= 0;
        var tabs = el('main-tabs');
        if (tabs) tabs.hidden = !isTab;
        updateTabs();
        var title = 'Jeem';
        if (name === 'progress') title = 'Installing';
        else if (name === 'zipPicker') title = 'Choose ZIP';
        else if (name === 'source') title = 'Remote';
        else if (name === 'settings') title = 'Settings';
        setText('header-title', title);
        renderSoftkeys();
        var initial = options.initial || initialFocus(name);
        focus.setContainer(views[name]);
        focus.setDefault(initial || null);
        if (initial) focus.focusElement(initial);
        focus.externalKeyHandler = name === 'settings'
            ? function (event) { return settings.handleKeyDown(event); }
            : null;
        if (name === 'settings') settings.show();
        if (name === 'phone') {
            renderPackageRow();
            if (!state.storageScanned && !state.storageBusy) scanStorage();
        } else if (name === 'diagnostics') {
            if (!state.diagRunning && !state.diagChecked) checkAll();
        }
    }

    function switchTab(dx) {
        var index = TABS.indexOf(state.view);
        if (index < 0) return;
        var next = TABS[(index + dx + TABS.length) % TABS.length];
        showView(next);
    }

    function leaveProgress(forceStop) {
        if (forceStop) {
            local.stop();
            state.installPending = false;
            state.busy = false;
            if (state.pendingTimer) clearTimeout(state.pendingTimer);
            state.pendingTimer = null;
        }
        showView(state.returnView || 'computer');
    }

    function goBack() {
        if (dialog.isOpen()) {
            dialog.cancel();
            return;
        }
        if (state.editing) {
            finishEditing();
            return;
        }
        if (state.view === 'progress') {
            if (state.busy) {
                dialog.show({
                    title: 'Stop waiting?',
                    body: 'AppsManager may still finish downloading. Leaving now can make the installation fail.',
                    confirmText: 'Stop',
                    cancelText: 'Keep waiting',
                    onConfirm: function () { leaveProgress(true); }
                });
                return;
            }
            if (!state.installPending) local.stop();
            showView(state.returnView || 'computer');
            return;
        }
        if (state.view === 'settings') {
            settings.cancel();
            return;
        }
        if (state.view === 'zipPicker') {
            showView('phone');
        }
        if (state.view === 'source') {
            showView('computer');
        }
    }

    function updateProgress(info) {
        if (!info) return;
        setText('progress-title', info.title || 'Working');
        setText('progress-detail', info.detail || 'Please keep Jeem open.');
        var fill = el('progress-fill');
        var track = fill && fill.parentNode;
        if (fill) fill.style.width = (info.percent || 0) + '%';
        if (track) {
            if (info.indeterminate) track.classList.add('is-indeterminate');
            else track.classList.remove('is-indeterminate');
        }
    }

    function progressDone(title, detail) {
        setText('progress-title', title);
        setText('progress-detail', detail);
        setText('progress-hint', 'You can press Back. Keep Jeem open while AppsManager finishes.');
        var fill = el('progress-fill');
        if (fill) fill.style.width = '100%';
        var track = fill && fill.parentNode;
        if (track) track.classList.remove('is-indeterminate');
        state.installPending = true;
        state.busy = false;
        renderSoftkeys();
        if (state.pendingTimer) clearTimeout(state.pendingTimer);
        state.pendingTimer = setTimeout(function () {
            state.installPending = false;
            renderSoftkeys();
        }, 90000);
    }

    function progressFailed(error, stage) {
        var mapped = global.JeemErrors.map(error, stage);
        setText('progress-title', mapped.title);
        setText('progress-detail', mapped.message);
        setText('progress-hint', 'Press OK to return and try again.');
        var fill = el('progress-fill');
        if (fill) fill.style.width = '0%';
        var track = fill && fill.parentNode;
        if (track) track.classList.remove('is-indeterminate');
        state.busy = false;
        state.installPending = false;
        renderSoftkeys();
        dialog.show({
            title: mapped.title,
            body: mapped.detail ? mapped.message + '\n\n' + mapped.detail : mapped.message,
            confirmText: 'OK',
            cancelText: '',
            onConfirm: function () { leaveProgress(true); }
        });
    }

    function startComputerInstall() {
        if (state.busy) return;
        if (state.editing) finishEditing();
        var code = el('install-code').value;
        var base;
        try {
            base = global.JeemLanInstall.resolveServer(state.source, state.customServerUrl);
            if (!/^[0-9]{4}$/.test(String(code).trim())) {
                throw new Error('Enter the four-digit code from the desktop page.');
            }
        } catch (error) {
            toast.show(error.message);
            return;
        }
        state.installPending = false;
        if (state.pendingTimer) clearTimeout(state.pendingTimer);
        state.pendingTimer = null;
        local.stop();
        state.returnView = 'computer';
        state.busy = true;
        showView('progress');
        setText('progress-hint', 'Keep Jeem open while AppsManager downloads the package.');
        updateProgress({ title: 'Contacting server', detail: 'Looking up the four-digit code', percent: 18, indeterminate: true });
        global.JeemLanInstall.install(base, code, updateProgress).then(function (found) {
            progressDone('Install requested', found.app + ' was staged. AppsManager is installing it.');
            toast.show('Install requested');
        }).catch(function (error) {
            progressFailed(error, 'lan');
        });
    }

    function setStorageStatus(text, bad) {
        ['storage-status', 'picker-status'].forEach(function (id) {
            var status = el(id);
            if (!status) return;
            status.className = 'kai-separator jeem-status-bar' + (bad ? ' is-bad' : '');
            status.textContent = text;
        });
    }

    function renderPackageRow() {
        var title = 'Choose ZIP';
        var detail = 'No package selected';
        var badge = '';
        var bad = false;
        if (state.fileInfo) {
            var version = manifestVersion(state.fileInfo.manifest);
            title = state.fileInfo.manifest.name;
            detail = 'v' + version + '  \u00b7  ' + global.JeemUI.formatBytes(state.file.size);
            badge = global.JeemZip.hasSignature(state.fileInfo.entries) ? 'Signed' : 'Test signed';
        } else if (state.file) {
            title = state.file.name;
            detail = state.packageError || 'Reading manifest...';
            badge = state.packageError ? 'Error' : '';
            bad = !!state.packageError;
        } else if (state.storageFiles.length) {
            var count = state.storageFiles.length;
            detail = count + ' ZIP' + (count === 1 ? '' : 's') + ' available';
        } else if (state.storageBusy) {
            detail = 'Scanning...';
        } else if (state.storageScanned) {
            detail = 'No ZIPs on this phone.';
        }
        setText('package-title', title);
        setText('package-detail', detail);
        setText('package-badge', badge);
        var badgeEl = el('package-badge');
        if (badgeEl) badgeEl.classList.toggle('is-bad', bad);
    }

    function renderStorageList() {
        var list = el('picker-list');
        if (!list) return;
        list.textContent = '';
        state.storageFiles.forEach(function (item, index) {
            var button = document.createElement('button');
            var text = document.createElement('span');
            var primary = document.createElement('span');
            var secondary = document.createElement('span');
            var radio = document.createElement('span');
            var dot = document.createElement('span');
            var selected = state.storageSelected &&
                state.storageSelected.path === item.path &&
                state.storageSelected.storage === item.storage;
            button.type = 'button';
            button.className = 'kai-list-row jeem-row jeem-storage-row' + (selected ? ' is-selected' : '');
            button.setAttribute('data-focusable', '');
            button.setAttribute('data-storage-index', String(index));
            button.setAttribute('aria-checked', selected ? 'true' : 'false');
            button.addEventListener('click', function () {
                selectStorageFile(item);
                showView('phone');
            });
            text.className = 'kai-list-row-text';
            primary.className = 'kai-list-row-primary';
            primary.textContent = item.name;
            secondary.className = 'kai-list-row-secondary';
            secondary.textContent = item.path + '  \u00b7  ' + global.JeemUI.formatBytes(item.size);
            text.appendChild(primary);
            text.appendChild(secondary);
            radio.className = 'kai-radio-btn' + (selected ? ' is-checked' : '');
            radio.setAttribute('aria-hidden', 'true');
            dot.className = 'kai-radio-dot';
            radio.appendChild(dot);
            button.appendChild(text);
            button.appendChild(radio);
            list.appendChild(button);
        });
        list.hidden = state.storageFiles.length === 0;
        if (state.view === 'zipPicker') {
            focus.setDefault(list.querySelector('[data-focusable]') || null);
        }
        renderPackageRow();
    }

    function markStorageSelection() {
        var list = el('picker-list');
        if (!list) return;
        var rows = list.querySelectorAll('.jeem-storage-row');
        Array.prototype.forEach.call(rows, function (row) {
            var item = state.storageFiles[Number(row.getAttribute('data-storage-index'))];
            var selected = !!(item && state.storageSelected &&
                item.path === state.storageSelected.path &&
                item.storage === state.storageSelected.storage);
            row.classList.toggle('is-selected', selected);
            row.setAttribute('aria-checked', selected ? 'true' : 'false');
            var radio = row.querySelector('.kai-radio-btn');
            if (radio) radio.classList.toggle('is-checked', selected);
        });
    }

    function storageScanFailed(error) {
        if (global.console && typeof global.console.warn === 'function') {
            global.console.warn('[Jeem] Phone storage scan failed:', error);
        }
        state.storageBusy = false;
        state.storageScanned = true;
        state.storageFiles = [];
        state.storageSelected = null;
        renderStorageList();
        var message = global.JeemStorage ? global.JeemStorage.describeError(error) : 'Phone storage is unavailable.';
        setStorageStatus(message, true);
        if (state.view === 'phone' || state.view === 'zipPicker') focus.refresh();
    }

    function scanStorage() {
        if (state.storageBusy) return;
        if (!global.JeemStorage) {
            storageScanFailed(new Error('Phone storage is unavailable.'));
            return;
        }
        var previousSelected = state.storageSelected;
        state.storageBusy = true;
        state.storageScanned = false;
        state.storageSelected = null;
        state.storageFiles = [];
        setStorageStatus('Scanning phone storage for .zip files...', false);
        renderStorageList();
        if (state.view === 'phone' || state.view === 'zipPicker') focus.refresh();
        try {
            global.JeemStorage.listZips(function (progress) {
                if (!state.storageBusy) return;
                var count = progress.found || 0;
                setStorageStatus('Scanning... ' + count + ' ZIP' + (count === 1 ? '' : 's') + ' found.', false);
            }).then(function (result) {
                state.storageBusy = false;
                state.storageScanned = true;
                state.storageFiles = result.files || [];
                state.storageTruncated = !!result.truncated;
                state.storageSelected = null;
                if (previousSelected) {
                    state.storageFiles.some(function (item) {
                        if (item.path === previousSelected.path && item.storage === previousSelected.storage) {
                            state.storageSelected = item;
                            return true;
                        }
                        return false;
                    });
                }
                renderStorageList();
                if (!state.storageFiles.length) {
                    setStorageStatus('No ZIPs found.', true);
                } else {
                    var count = state.storageFiles.length;
                    var suffix = state.storageTruncated ? ' Showing the first ' + count + '.' : '';
                    setStorageStatus(count + ' ZIP' + (count === 1 ? '' : 's') + ' found.' + suffix, false);
                }
                if (state.view === 'zipPicker') {
                    var first = document.querySelector('#picker-list [data-focusable]');
                    if (first && (!document.activeElement || document.activeElement === document.body)) {
                        focus.focusElement(first);
                    } else {
                        focus.refresh();
                    }
                } else if (state.view === 'phone') {
                    focus.refresh();
                }
            }).catch(storageScanFailed);
        } catch (error) {
            storageScanFailed(error);
        }
    }

    function selectStorageFile(item) {
        state.storageSelected = item;
        loadZipFile(item.file);
        markStorageSelection();
    }

    function loadZipFile(file) {
        state.file = file || null;
        state.fileInfo = null;
        state.packageError = '';
        renderPackageRow();
        if (!file) {
            focus.refresh();
            return;
        }
        global.JeemZip.readManifest(file).then(function (info) {
            if (state.file !== file) return;
            state.fileInfo = info;
            state.packageError = '';
            renderPackageRow();
            setStorageStatus('Ready to install ' + info.manifest.name + '.', false);
            focus.refresh();
        }).catch(function (error) {
            if (state.file !== file) return;
            var mapped = global.JeemErrors.map(error, 'local');
            state.fileInfo = null;
            state.packageError = mapped.message;
            renderPackageRow();
            setStorageStatus(mapped.message, true);
            toast.show(mapped.message);
            focus.refresh();
        });
    }

    function openZipPicker() {
        showView('zipPicker');
        if (!state.storageScanned && !state.storageBusy) scanStorage();
    }

    function startPhoneInstall() {
        if (state.busy) return;
        if (!state.file) {
            openZipPicker();
            return;
        }
        if (!state.fileInfo) {
            toast.show(state.packageError || 'Reading ZIP manifest...');
            return;
        }
        state.installPending = false;
        if (state.pendingTimer) clearTimeout(state.pendingTimer);
        state.pendingTimer = null;
        if (!hasTcpServer()) {
            dialog.show({
                title: 'Local server unavailable',
                body: 'This firmware does not expose navigator.mozTCPSocket.listen. Use the Remote tab instead.',
                confirmText: 'OK',
                cancelText: ''
            });
            return;
        }
        state.returnView = 'phone';
        state.busy = true;
        showView('progress');
        setText('progress-hint', 'AppsManager downloads the package from this app.');
        updateProgress({ title: 'Reading ZIP', detail: 'Checking the package manifest', percent: 8, indeterminate: true });
        local.install(state.file, updateProgress).then(function (info) {
            var note = info.fallbackPort ? ' (alternate port ' + info.port + ')' : '';
            progressDone('Install requested', info.manifest.name + ' was served locally' + note + '.');
            toast.show('Install requested');
        }).catch(function (error) {
            progressFailed(error, 'local');
        });
    }

    function clearComputer() {
        el('install-code').value = '';
        focus.refresh();
    }

    function enterEdit(row) {
        if (!row) return;
        if (state.editing) finishEditing();
        var input = row.querySelector('input');
        if (!input) return;
        state.editing = row;
        row.classList.add('is-editing');
        input.readOnly = false;
        try {
            input.focus();
            input.setSelectionRange(input.value.length, input.value.length);
        } catch (_) { /* Ignore focus errors. */ }
        renderSoftkeys();
    }

    function finishEditing() {
        if (!state.editing) return;
        var row = state.editing;
        var input = row.querySelector('input');
        state.editing = null;
        row.classList.remove('is-editing');
        if (input) {
            input.readOnly = true;
            if (input.id === 'custom-server') {
                state.customServerUrl = String(input.value || '').trim();
                saveTargets();
                renderSource();
            }
        }
        if (row.closest && row.closest('#view-settings')) {
            if (settings) settings.updateHighlight();
        } else {
            focus.focusElement(row);
        }
        if (state.customReturn) {
            state.customReturn = false;
            showView('computer');
            return;
        }
        renderSoftkeys();
    }

    function clearEditingField() {
        if (!state.editing) return;
        var input = state.editing.querySelector('input');
        if (!input) return;
        input.value = '';
        if (input.id === 'custom-server') {
            state.customServerUrl = '';
            saveTargets();
            renderSource();
        }
        try { input.focus(); } catch (_) { /* Ignore focus errors. */ }
    }

    function setDiag(id, text, good) {
        var node = el(id);
        if (!node) return;
        node.textContent = text;
        node.classList.toggle('is-good', good === true);
        node.classList.toggle('is-bad', good === false);
    }

    async function checkApps() {
        setDiag('diag-apps', 'Checking...', null);
        if (!global.JeemApps) {
            setDiag('diag-apps', 'Missing', false);
            return 'The AppsManager client is unavailable.';
        }
        try {
            await global.JeemApps.probe();
            setDiag('diag-apps', 'Connected', true);
            return '';
        } catch (error) {
            setDiag('diag-apps', 'Unavailable', false);
            return global.JeemApps.describeError ? global.JeemApps.describeError(error) : String(error);
        }
    }

    async function checkTools() {
        setDiag('diag-tools', 'Checking...', null);
        var ok = !!(global.JeemZip && global.JeemSign && global.fflate && global.fflate.zipSync);
        setDiag('diag-tools', ok ? 'Ready' : 'Missing', ok);
        return ok ? '' : 'The ZIP reader or signer is unavailable.';
    }

    async function checkTcp() {
        if (state.installPending || state.busy) {
            setDiag('diag-tcp', 'Busy', null);
            return 'Finish the current install before testing the local server.';
        }
        setDiag('diag-tcp', 'Checking...', null);
        if (!hasTcpServer()) {
            setDiag('diag-tcp', 'Unavailable', false);
            return 'This build does not expose navigator.mozTCPSocket.listen.';
        }
        try {
            var result = await local.probe();
            setDiag('diag-tcp', result.ok ? 'OK (port ' + result.port + ')' : 'Failed', result.ok);
            return result.ok ? '' : (result.error || 'Loopback request failed.');
        } catch (error) {
            setDiag('diag-tcp', 'Unavailable', false);
            return String(error && error.message || error);
        }
    }

    async function checkAll() {
        if (state.diagRunning) return;
        state.diagRunning = true;
        state.diagChecked = false;
        renderSoftkeys();
        try {
            await Promise.all([
                checkApps().catch(function (error) {
                    setDiag('diag-apps', 'Failed', false);
                    return String(error && error.message || error);
                }),
                checkTools().catch(function (error) {
                    setDiag('diag-tools', 'Failed', false);
                    return String(error && error.message || error);
                }),
                checkTcp().catch(function (error) {
                    setDiag('diag-tcp', 'Failed', false);
                    return String(error && error.message || error);
                })
            ]);
        } catch (_) { /* Checks update their own badges. */ }
        state.diagRunning = false;
        state.diagChecked = true;
        renderSoftkeys();
        focus.refresh();
    }

    function primaryAction() {
        if (dialog.isOpen()) {
            dialog.confirm();
            return;
        }
        if (state.editing) {
            finishEditing();
            return;
        }
        if (state.view === 'computer') {
            var activeRow = focus.items[focus.index];
            if (activeRow && activeRow.id === 'source-row') {
                showView('source');
                return;
            }
            enterEdit(activeRow || el('code-row'));
        } else if (state.view === 'source') {
            if (focus.items.length) focus.activate();
        } else if (state.view === 'phone') {
            openZipPicker();
        } else if (state.view === 'zipPicker') {
            if (focus.items.length) focus.activate();
            else scanStorage();
        } else if (state.view === 'diagnostics') {
            checkAll();
        } else if (state.view === 'settings') {
            settings.activate();
        }
    }

    function secondaryAction() {
        if (dialog.isOpen()) return;
        if (state.editing) {
            clearEditingField();
            return;
        }
        if (state.view === 'computer') {
            startComputerInstall();
        } else if (state.view === 'phone') {
            startPhoneInstall();
        } else if (state.view === 'zipPicker') {
            scanStorage();
        } else if (state.view === 'diagnostics') {
            showView('settings');
        } else if (state.view === 'settings') {
            settings.save();
        }
    }

    function leftAction() {
        if (dialog.isOpen()) {
            dialog.cancel();
            return;
        }
        if (state.editing) {
            finishEditing();
            return;
        }
        if (state.view === 'computer') {
            clearComputer();
        } else if (state.view === 'source') {
            showView('computer');
        } else if (state.view === 'zipPicker') {
            showView('phone');
        } else if (state.view === 'settings') {
            settings.cancel();
        } else if (state.view === 'progress') {
            goBack();
        }
    }

    function init() {
        views.computer = el('view-computer');
        views.source = el('view-source');
        views.phone = el('view-phone');
        views.zipPicker = el('view-zip-picker');
        views.progress = el('view-progress');
        views.diagnostics = el('view-diagnostics');
        views.settings = el('view-settings');

        settings = new global.JeemSettings({
            softkeys: softkeys,
            exit: function () { showView('diagnostics'); },
            enterEdit: enterEdit,
            isEditing: function () { return !!state.editing; },
            getCustomServer: function () { return state.customServerUrl; },
            setCustomServer: function (value) {
                state.customServerUrl = value;
                saveTargets();
                renderSource();
            }
        });

        focus.onBack = goBack;
        focus.onActivate = function () {
            if (dialog.isOpen()) {
                dialog.confirm();
                return true;
            }
            return false;
        };
        focus.onCenter = primaryAction;
        focus.onHorizontal = function (dx) {
            if (dialog.isOpen()) return false;
            if (TABS.indexOf(state.view) >= 0) {
                switchTab(dx);
                return true;
            }
            return false;
        };
        focus.onEmptyActivate = function () {
            if (state.view === 'diagnostics') checkAll();
            else if (state.view === 'zipPicker' && !state.storageFiles.length) scanStorage();
        };
        Array.prototype.forEach.call(document.querySelectorAll('#main-tabs .kai-tab'), function (tab) {
            tab.addEventListener('click', function () {
                var name = tab.getAttribute('data-tab');
                if (name) showView(name);
            });
        });
        el('source-row').addEventListener('click', function () { showView('source'); });
        Array.prototype.forEach.call(document.querySelectorAll('#source-list [data-source]'), function (row) {
            row.addEventListener('click', function () {
                chooseSource(row.getAttribute('data-source'));
            });
        });
        el('code-row').addEventListener('click', function () { enterEdit(el('code-row')); });
        el('package-row').addEventListener('click', openZipPicker);
        ['install-code', 'custom-server'].forEach(function (id) {
            var input = el(id);
            input.addEventListener('input', function () {
                if (id === 'custom-server') state.customServerUrl = input.value.trim();
            });
            input.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === 'Escape') {
                    event.preventDefault();
                    finishEditing();
                }
            });
        });
        el('soft-left').addEventListener('click', leftAction);
        el('soft-center').addEventListener('click', primaryAction);
        el('soft-right').addEventListener('click', secondaryAction);
        global.addEventListener('beforeunload', function () { local.stop(); });
        loadTargets();
        renderSource();
        showView('phone');
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
}(window));

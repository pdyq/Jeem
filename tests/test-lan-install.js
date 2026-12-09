#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = { window: {}, URL, Error, String };
vm.createContext(context);
const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'lan-install.js'), 'utf8');
vm.runInContext(source, context);

const lan = context.window.JeemLanInstall;

assert.equal(lan.HOSTED_SERVER, 'https://jeem.pdyq.fyi');

// Hosted is the default, whatever custom value is stored.
assert.equal(lan.resolveServer('hosted', ''), 'https://jeem.pdyq.fyi');
assert.equal(lan.resolveServer('hosted', 'http://192.168.1.5:8002'), 'https://jeem.pdyq.fyi');

// Custom accepts a bare host and normalises it.
assert.equal(lan.resolveServer('custom', 'example.org:8002'), 'http://example.org:8002');
assert.equal(lan.resolveServer('custom', 'https://example.org:8002/'), 'https://example.org:8002');

// Custom without an address is a user-facing error, not a crash.
assert.throws(function () { lan.resolveServer('custom', ''); }, /server address/i);
assert.throws(function () { lan.normalizeBase('http://'); }, /valid URL/i);
// A bare host is assumed to be plain HTTP, which is what LAN servers use.
assert.equal(lan.normalizeBase('192.168.1.5:8002'), 'http://192.168.1.5:8002');

assert.equal(lan.displayHost('https://example.org:8002/apps/x'), 'example.org:8002');
assert.throws(function () { lan.displayHost(''); }, /server address/i);

console.log('LAN install tests passed');

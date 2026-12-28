// Fail fast when userscript metadata, embedded runtime, and release notes drift.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const filename = 'aa-leaderboard-helper.user.js';
const source = fs.readFileSync(path.join(root, filename), 'utf8');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const metadata = source.match(/^\/\/ ==UserScript==\r?\n([\s\S]*?)^\/\/ ==\/UserScript==/m)?.[1];
assert.ok(metadata, 'Missing userscript metadata block');
const entries = (key) => [...metadata.matchAll(new RegExp('^//\\s+@' + key + '\\s+(.+)$', 'gm'))].map((match) => match[1].trim());
const version = entries('version');
assert.equal(version.length, 1, 'Exactly one @version is required');
assert.match(version[0], /^\d+\.\d+\.\d+$/);
const runtimeVersions = [...source.matchAll(/const SCRIPT_VERSION = '([^']+)'/g)].map((match) => match[1]);
assert.deepEqual(runtimeVersions, version, 'Runtime version must match metadata');
assert.equal(readme.split(/\r?\n/)[0], '# Artificial Analysis Leaderboard Helper — ' + version[0]);
assert.equal(entries('updateURL').length, 1);
assert.equal(entries('downloadURL').length, 1);
assert.equal(entries('updateURL')[0], entries('downloadURL')[0]);
assert.equal(new URL(entries('updateURL')[0]).protocol, 'https:');
assert.equal(source.split('        init();').length, 2, 'Regression instrumentation anchor must be unique');
new vm.Script(source, { filename });
console.log('Release check passed: v' + version[0]);

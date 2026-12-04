// The service worker must precache every file the site ships, so a page that was
// added (or a script a page loads) still works offline. Fix failures with
//   node scripts/build-sw-manifest.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { ROOT, precacheFiles, siteFiles, swPrecacheList } from '../../scripts/build-sw-manifest.mjs';

const sw = readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const listed = swPrecacheList(sw);

test('sw.js has a generated precache block', () => {
    assert.ok(Array.isArray(listed) && listed.length > 50, 'missing // <precache:generated> block');
    assert.match(sw, /const VERSION = '[^']+';/);
});

test('every root site file is precached', () => {
    const set = new Set(listed);
    const missing = precacheFiles().filter(f => !set.has(f));
    assert.deepEqual(missing, [], 'run node scripts/build-sw-manifest.mjs');
    for (const name of readdirSync(ROOT)) {
        if (!/\.(html|js|css|webmanifest)$/.test(name) || name === 'sw.js') continue;
        assert.ok(set.has(name), `${name} is not precached`);
    }
});

test('precache list has no stale entries', () => {
    for (const url of listed) {
        if (url === './') continue;
        assert.ok(existsSync(path.join(ROOT, url)), `${url} is precached but does not exist`);
    }
});

test('every script and stylesheet a page references ships with the site', () => {
    const files = new Set(siteFiles());
    for (const page of files) {
        if (!page.endsWith('.html')) continue;
        const html = readFileSync(path.join(ROOT, page), 'utf8');
        for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"#?:]+\.(?:js|css|webmanifest))"/g)) {
            const ref = path.posix.normalize(path.posix.join(path.posix.dirname(page), m[1]));
            assert.ok(files.has(ref), `${page} loads ${m[1]}, which is not deployed`);
        }
    }
});

test('tests, docs, scripts and node_modules are not deployed', () => {
    for (const f of siteFiles()) assert.doesNotMatch(f, /^(tests|docs|scripts|node_modules)\//);
});

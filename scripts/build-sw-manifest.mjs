#!/usr/bin/env node
// Lists every file the static site ships, and keeps sw.js's precache list in step.
//
//   node scripts/build-sw-manifest.mjs           rewrite the PRECACHE_URLS block in sw.js
//   node scripts/build-sw-manifest.mjs --check   exit 1 if sw.js is out of date (CI / unit test)
//   node scripts/build-sw-manifest.mjs --list    print the deployable files
//   node scripts/build-sw-manifest.mjs --stage _site   copy the deployable files into a folder
//
// Remember to bump VERSION in sw.js when shipped files change.
import { readdirSync, readFileSync, writeFileSync, statSync, mkdirSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Root file extensions that are part of the site. */
const ROOT_EXT = new Set(['.html', '.js', '.css', '.json', '.webmanifest']);
/** Root files that are tooling, not site. */
const ROOT_SKIP = new Set(['package.json', 'package-lock.json']);
/** Whole directories that ship. */
const SITE_DIRS = ['data', 'orbitals', 'investigations', 'icons', 'vendor', 'media'];

function walk(dir) {
    const out = [];
    for (const name of readdirSync(path.join(ROOT, dir)).sort()) {
        if (name.startsWith('.')) continue;
        const rel = dir ? dir + '/' + name : name;
        if (statSync(path.join(ROOT, rel)).isDirectory()) out.push(...walk(rel));
        else out.push(rel);
    }
    return out;
}

/** Every file the deployed site needs (relative paths, sorted). */
export function siteFiles() {
    const root = readdirSync(ROOT).filter(name => {
        if (name.startsWith('.') || ROOT_SKIP.has(name)) return false;
        if (!statSync(path.join(ROOT, name)).isFile()) return false;
        return ROOT_EXT.has(path.extname(name));
    }).sort();
    const dirs = SITE_DIRS.flatMap(d => { try { return walk(d); } catch { return []; } });
    return [...root, ...dirs];
}

/** Files the service worker precaches: the site minus video, licences/readmes and sw.js itself. */
export function precacheFiles() {
    return siteFiles().filter(f =>
        f !== 'sw.js' &&
        !/\.(mp4|webm|txt|md)$/i.test(f) &&
        !/(^|\/)LICENSE$/.test(f));
}

const BEGIN = '// <precache:generated>';
const END = '// </precache:generated>';

export function renderBlock(files) {
    const lines = ["    './',", ...files.map(f => `    '${f}',`)];
    return `${BEGIN} by scripts/build-sw-manifest.mjs — do not edit by hand\nconst PRECACHE_URLS = [\n${lines.join('\n')}\n];\n${END}`;
}

/** URLs currently listed in sw.js's generated block. */
export function swPrecacheList(swSource) {
    const a = swSource.indexOf(BEGIN), b = swSource.indexOf(END);
    if (a < 0 || b < 0) return null;
    return [...swSource.slice(a, b).matchAll(/^\s*'([^']+)',$/gm)].map(m => m[1]);
}

function rewrite(swSource) {
    const a = swSource.indexOf(BEGIN), b = swSource.indexOf(END);
    if (a < 0 || b < 0) throw new Error('sw.js has no generated precache block');
    return swSource.slice(0, a) + renderBlock(precacheFiles()) + swSource.slice(b + END.length);
}

function main(argv) {
    const swPath = path.join(ROOT, 'sw.js');
    const sw = readFileSync(swPath, 'utf8');
    if (argv.includes('--list')) { console.log(siteFiles().join('\n')); return 0; }
    const stageAt = argv.indexOf('--stage');
    if (stageAt >= 0) {
        const dest = path.resolve(argv[stageAt + 1] || '_site');
        for (const f of siteFiles()) {
            mkdirSync(path.dirname(path.join(dest, f)), { recursive: true });
            copyFileSync(path.join(ROOT, f), path.join(dest, f));
        }
        console.log(`Staged ${siteFiles().length} files in ${dest}`);
        return 0;
    }
    const next = rewrite(sw);
    if (argv.includes('--check')) {
        if (next !== sw) { console.error('sw.js precache list is stale: run node scripts/build-sw-manifest.mjs'); return 1; }
        return 0;
    }
    if (next !== sw) writeFileSync(swPath, next);
    console.log(`sw.js precaches ${precacheFiles().length + 1} URLs`);
    return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = main(process.argv.slice(2));
}

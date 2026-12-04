// Helpers to evaluate ChemVerse browser scripts in Node without a browser.
// Browser files are classic scripts that declare top-level consts, so we run
// them in a vm context and read the bindings back out by name.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function source(file) {
    return readFileSync(path.join(ROOT, file), 'utf8');
}

/** Run classic scripts in one fresh context; return the named top-level bindings. */
export function loadScripts(files, names, globals = {}) {
    const context = vm.createContext({ console, ...globals });
    for (const file of files) vm.runInContext(source(file), context, { filename: file });
    return vm.runInContext(`({ ${names.join(', ')} })`, context);
}

/**
 * Pull a single `function name(...) { ... }` declaration out of a script by
 * brace matching, so pure helpers inside an IIFE or ES module can be tested
 * without touching the tool file. Strings/comments containing braces are
 * not handled; keep it to small maths functions.
 */
export function extractFunction(file, name) {
    const text = source(file);
    const start = text.search(new RegExp(`function\\s+${name}\\s*\\(`));
    if (start < 0) throw new Error(`${name} not found in ${file}`);
    let depth = 0;
    for (let i = text.indexOf('{', start); i < text.length; i++) {
        if (text[i] === '{') depth++;
        else if (text[i] === '}' && --depth === 0) return text.slice(start, i + 1);
    }
    throw new Error(`unbalanced braces for ${name} in ${file}`);
}

/** Evaluate extracted function sources with the given globals; return them by name. */
export function compileFunctions(sources, names, globals = {}) {
    const context = vm.createContext({ ...globals });
    vm.runInContext(sources.join('\n'), context);
    return vm.runInContext(`({ ${names.join(', ')} })`, context);
}

/** assert |actual − expected| ≤ tol */
export function close(assert, actual, expected, tol, msg) {
    assert.ok(Math.abs(actual - expected) <= tol,
        `${msg ? msg + ': ' : ''}expected ${expected} ± ${tol}, got ${actual}`);
}

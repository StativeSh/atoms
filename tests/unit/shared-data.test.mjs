import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { loadScripts, source, ROOT } from './load.mjs';

const DATA = ['data/elements.js', 'data/bonding.js', 'data/reactions.js', 'data/electrochem.js', 'data/util.js'];
const S = loadScripts(DATA, [
    'ALL_ELEMENTS', 'ELEMENTS_BY_Z', 'ELEMENT_CATEGORIES', 'ELECTRONEGATIVITY', 'COVALENT_RADII',
    'ELEMENT_PROPERTIES', 'PRESET_REACTIONS', 'STANDARD_REDUCTION_POTENTIALS', 'LAB_ELEMENTS', 'escapeHTML',
]);

test('118 elements with unique, contiguous Z and unique symbols/names', () => {
    assert.equal(S.ALL_ELEMENTS.length, 118);
    const zs = [...S.ALL_ELEMENTS].map(e => e.z).sort((a, b) => a - b);
    assert.deepEqual(zs, Array.from({ length: 118 }, (_, i) => i + 1));
    assert.equal(new Set(S.ALL_ELEMENTS.map(e => e.symbol)).size, 118);
    assert.equal(new Set(S.ALL_ELEMENTS.map(e => e.name)).size, 118);
    for (const z of zs) assert.equal(S.ELEMENTS_BY_Z[z].z, z);
});

test('spot-check element identities and masses', () => {
    const expect = { 1: ['H', 1.008], 6: ['C', 12.011], 8: ['O', 15.999], 26: ['Fe', 55.845], 79: ['Au', 196.97], 92: ['U', 238.03], 118: ['Og', 294] };
    for (const [z, [symbol, mass]] of Object.entries(expect)) {
        const el = S.ELEMENTS_BY_Z[z];
        assert.equal(el.symbol, symbol);
        assert.ok(Math.abs(el.mass - mass) / mass < 0.002, `${symbol} mass ${el.mass}`);
    }
    // Masses never decrease with Z except the known inversions Ar/K, Co/Ni, Te/I, Th/Pa, U/Np, Pu/Am.
    const inversions = new Set([19, 28, 53, 91, 93, 95]);
    for (let z = 2; z <= 103; z++) {
        if (inversions.has(z)) continue;
        assert.ok(S.ELEMENTS_BY_Z[z].mass >= S.ELEMENTS_BY_Z[z - 1].mass, `mass(${z}) > mass(${z - 1})`);
    }
});

test('every element has a valid category and neutron count', () => {
    for (const el of S.ALL_ELEMENTS) {
        assert.ok(S.ELEMENT_CATEGORIES[el.category], `${el.symbol} category ${el.category}`);
        assert.ok(Number.isInteger(el.neutrons) && el.neutrons >= 0, `${el.symbol} neutrons`);
        // mass number = Z + N should be close to the standard atomic weight
        assert.ok(Math.abs(el.z + el.neutrons - el.mass) <= 1.5, `${el.symbol} A=${el.z + el.neutrons} vs ${el.mass}`);
    }
});

test('periodic table grid positions are unique and well-formed', () => {
    const seen = new Map();
    for (const el of S.ALL_ELEMENTS) {
        assert.ok(Number.isInteger(el.row) && el.row >= 1 && el.row <= 9, `${el.symbol} row`);
        assert.ok(Number.isInteger(el.col) && el.col >= 1 && el.col <= 18, `${el.symbol} col`);
        const key = `${el.row},${el.col}`;
        assert.ok(!seen.has(key), `${el.symbol} shares ${key} with ${seen.get(key)}`);
        seen.set(key, el.symbol);
    }
    const at = sym => S.ALL_ELEMENTS.find(e => e.symbol === sym);
    assert.deepEqual([at('H').row, at('H').col], [1, 1]);
    assert.deepEqual([at('He').row, at('He').col], [1, 18]);
    assert.deepEqual([at('Fe').row, at('Fe').col], [4, 8]);
    assert.deepEqual([at('Og').row, at('Og').col], [7, 18]);
    // Main-table rows equal the period.
    for (const el of S.ALL_ELEMENTS.filter(e => e.row <= 7)) {
        const period = el.z <= 2 ? 1 : el.z <= 10 ? 2 : el.z <= 18 ? 3 : el.z <= 36 ? 4 : el.z <= 54 ? 5 : el.z <= 86 ? 6 : 7;
        assert.equal(el.row, period, `${el.symbol} row`);
    }
    // 15 lanthanides and 15 actinides in the separate rows.
    const fRow = row => S.ALL_ELEMENTS.filter(e => e.row === row);
    assert.deepEqual(fRow(8).map(e => e.z).sort((a, b) => a - b).join(), Array.from({ length: 15 }, (_, i) => 57 + i).join());
    assert.deepEqual(fRow(9).map(e => e.z).sort((a, b) => a - b).join(), Array.from({ length: 15 }, (_, i) => 89 + i).join());
    for (const el of fRow(8)) assert.equal(el.category, 'lanthanide', el.symbol);
    for (const el of fRow(9)) assert.equal(el.category, 'actinide', el.symbol);
});

test('reference data tables refer to real elements with sane values', () => {
    for (const [z, en] of Object.entries(S.ELECTRONEGATIVITY)) {
        assert.ok(S.ELEMENTS_BY_Z[z], `EN for Z=${z}`);
        assert.ok(en > 0.6 && en <= 4.0, `EN ${z}=${en}`);
    }
    assert.equal(S.ELECTRONEGATIVITY[9], 3.98); // F, Pauling
    for (const [z, r] of Object.entries(S.COVALENT_RADII)) {
        assert.ok(S.ELEMENTS_BY_Z[z], `radius for Z=${z}`);
        assert.ok(r > 0.2 && r < 3.0, `radius (Å) ${z}=${r}`);
    }
    for (const z of Object.keys(S.ELEMENT_PROPERTIES)) assert.ok(S.ELEMENTS_BY_Z[z]);
    for (const z of S.LAB_ELEMENTS) assert.ok(S.ELEMENT_PROPERTIES[z], `lab element ${z} has properties`);
});

test('preset reactions conserve atoms and match their balance answers', () => {
    assert.ok(S.PRESET_REACTIONS.length > 0);
    const tally = side => {
        const t = {};
        for (const mol of side) for (const z of mol.atoms) t[z] = (t[z] || 0) + (mol.count ?? 1);
        return t;
    };
    for (const rx of S.PRESET_REACTIONS) {
        assert.ok(rx.reactantMolecules?.length && rx.products?.length, rx.name);
        assert.deepEqual(tally(rx.reactantMolecules), tally(rx.products), `${rx.name} atom balance`);
        const answer = rx.balanceQuestion?.answer;
        if (!answer) continue;
        for (const mol of [...rx.reactantMolecules, ...rx.products]) {
            if (mol.formula in answer) assert.equal(answer[mol.formula], mol.count ?? 1, `${rx.name} ${mol.formula}`);
        }
    }
});

test('standard reduction potentials are sorted and textbook values', () => {
    const srp = S.STANDARD_REDUCTION_POTENTIALS;
    for (let i = 1; i < srp.length; i++) assert.ok(srp[i].E0 >= srp[i - 1].E0);
    const E = metal => srp.find(s => s.metal === metal).E0;
    assert.equal(E('Zn'), -0.76);
    assert.equal(E('Cu'), 0.34);
    assert.equal(E('H₂'), 0);
    assert.equal(E('Ag'), 0.80);
});

test('escapeHTML escapes markup characters', () => {
    assert.equal(S.escapeHTML(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
    assert.equal(S.escapeHTML(null), '');
    assert.equal(S.escapeHTML(42), '42');
});

test('each data module runs on its own (no hidden dependencies between them)', () => {
    for (const file of DATA) assert.doesNotThrow(() => loadScripts([file], []), file);
});

test('every page loads, before its own scripts, the data modules whose globals they read', () => {
    // Which data module defines each global.
    const defines = {};
    for (const file of DATA) {
        for (const m of source(file).matchAll(/^(?:const|function)\s+([A-Za-z_]\w*)/gm)) defines[m[1]] = file;
    }
    const pages = readdirSync(ROOT).filter(f => f.endsWith('.html'));
    assert.ok(!pages.some(p => /src="shared\.js"/.test(source(p))), 'no page loads the removed shared.js');
    for (const page of pages) {
        const scripts = [...source(page).matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1])
            .filter(src => !/^(https?:)?\/\//.test(src) && existsSync(path.join(ROOT, src)));
        for (const [i, src] of scripts.entries()) {
            if (src.startsWith('data/') || src === 'chemverse.js') continue; // chemverse.js resolves lazily
            const text = source(src);
            for (const [name, file] of Object.entries(defines)) {
                if (!new RegExp(`\\b${name}\\b`).test(text)) continue;
                const at = scripts.indexOf(file);
                assert.ok(at >= 0 && at < i, `${page}: ${src} reads ${name} but ${file} is not loaded before it`);
            }
        }
    }
});

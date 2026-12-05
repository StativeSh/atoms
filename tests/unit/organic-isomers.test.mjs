// Isomer enumeration from a molecular formula (OrganicChem.enumerateIsomers).
// Reference counts: constitutional isomers of alkanes (OEIS A000602) and the
// standard textbook sets for small alkenes, alcohols, ethers and amines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScripts } from './load.mjs';

const { OrganicChem: O } = loadScripts(['organic.js'], ['OrganicChem']);
const count = (f, opts) => O.enumerateIsomers(f, opts).count;

test('alkane constitutional isomers', () => {
    assert.equal(count('CH4'), 1);
    assert.equal(count('C4H10'), 2);
    assert.equal(count('C5H12'), 3);
    assert.equal(count('C6H14'), 5);
    assert.equal(count('C7H16'), 9);
    assert.equal(count('C8H18'), 18);
});

test('heteroatom and unsaturated formulas', () => {
    assert.equal(count('C2H6O'), 2);
    assert.equal(count('C3H8O'), 3);
    assert.equal(count('C4H10O'), 7);
    assert.equal(count('C3H9N'), 4);
    assert.equal(count('C2H4Cl2'), 2);
    // but-1-ene, but-2-ene, 2-methylpropene, cyclobutane, methylcyclopropane
    assert.equal(count('C4H8'), 5);
    assert.equal(count('C3H4'), 3);
    assert.equal(count('C4H6'), 9);
    assert.equal(count('C6H12'), 25);
});

test('stereoisomer counts (R/S, E/Z, meso counted once)', () => {
    const st = f => O.enumerateIsomers(f, { stereo: true }).stereoCount;
    assert.equal(st('C4H8'), 6);   // + (E)/(Z)-but-2-ene
    assert.equal(st('C4H10O'), 8); // + (R)/(S)-butan-2-ol
    assert.equal(st('C7H16'), 11);
    assert.equal(st('C8H18'), 24);
    // cis (meso) and trans (R,R / S,S) 1,2-dimethylcyclopropane
    const r = O.enumerateIsomers('C5H10', { stereo: true });
    const dmcp = r.isomers.find(i => i.name === '1,2-dimethylcyclopropane');
    assert.equal(dmcp.stereoCount, 3);
    assert.equal(r.stereoCount, 13);
    const but2 = O.enumerateIsomers('C4H8', { stereo: true }).isomers.find(i => i.name === 'but-2-ene');
    assert.deepEqual(Array.from(but2.stereoisomers, s => s.name).sort(), ['(E)-but-2-ene', '(Z)-but-2-ene']);
});

test('names, classes and canonical SMILES', () => {
    const r = O.enumerateIsomers('C3H8O');
    assert.deepEqual(Array.from(r.isomers, i => i.name).sort(), ['methoxyethane', 'propan-1-ol', 'propan-2-ol']);
    assert.deepEqual(Array.from(r.isomers, i => i.cls).sort(), ['Alcohol', 'Alcohol', 'Ether']);
    for (const iso of r.isomers) assert.equal(O.canonicalSmiles(iso.smiles), iso.smiles);
    // Unnamed (heterocycle) structures are still listed
    const c3h6o = O.enumerateIsomers('C3H6O').isomers;
    assert.ok(c3h6o.some(i => i.name === null));
    assert.ok(c3h6o.some(i => i.name === 'propanal') && c3h6o.some(i => i.name === 'propan-2-one'));
});

test('stability filter and DoU', () => {
    const strict = O.enumerateIsomers('C2H4O2');
    assert.equal(strict.dou, 1);
    assert.equal(strict.count, 4); // acid, ester, hydroxyaldehyde, 1,3-dioxetane
    assert.ok(count('C2H4O2', { strict: false }) > strict.count); // + enols, peroxides, hemiacetal
});

test('bad input and limits', () => {
    assert.match(O.enumerateIsomers('').error, /formula/);
    assert.match(O.enumerateIsomers('C4H11').error, /hydrogen/);
    assert.match(O.enumerateIsomers('C2Xe').error, /not supported/);
    assert.match(O.enumerateIsomers('C9H20').error, /8 heavy/);
    const capped = O.enumerateIsomers('C7H16', { maxResults: 4 });
    assert.equal(capped.count, 4);
    assert.equal(capped.truncated, true);
});

test('async enumeration yields and matches the sync result', async () => {
    let progress = 0;
    const r = await O.enumerateIsomersAsync('C6H12', { stereo: true });
    assert.equal(r.count, 25);
    assert.equal(r.stereoCount, 38);
    const big = await O.enumerateIsomersAsync('C7H14', { sliceMs: 0, onProgress: () => { progress++; } });
    assert.equal(big.count, O.enumerateIsomers('C7H14').count);
    assert.ok(progress > 0);
    const aborted = await O.enumerateIsomersAsync('C7H16', { signal: { aborted: true } });
    assert.equal(aborted.aborted, true);
});

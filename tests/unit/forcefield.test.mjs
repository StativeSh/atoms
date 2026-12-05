// ChemForceField (forcefield.js): the small teaching force field behind mol3d's Relax button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadScripts, close } from './load.mjs';

const require = createRequire(import.meta.url);
const FF = require('../../forcefield.js');
const { MOLECULES_3D } = loadScripts(['molecules-3d.js'], ['window'], { window: {} }).window;
const mol = id => MOLECULES_3D.find(m => m.id === id);

function relax(id, seed = 7, amp = 0.25) {
    const m = mol(id);
    const model = FF.build(m);
    const start = FF.perturb(FF.toFlat(m.atoms), amp, seed);
    const res = FF.minimize(model, start);
    return { m, model, res };
}

test('loads in Node and in a browser-like global', () => {
    const { ChemForceField } = loadScripts(['forcefield.js'], ['ChemForceField']);
    assert.equal(typeof ChemForceField.minimize, 'function');
    assert.equal(typeof FF.build, 'function');
});

test('bond lengths from additive covalent radii and bond order', () => {
    close(assert, FF.bondLength(6, 1, 1), 1.07, 0.005, 'C–H');
    close(assert, FF.bondLength(6, 6, 2), 1.34, 0.005, 'C=C');
    close(assert, FF.bondLength(6, 6, 3), 1.20, 0.005, 'C≡C');
    close(assert, FF.bondLength(6, 6, 1.5), (1.50 + 1.34) / 2, 0.005, 'aromatic');
    assert.ok(FF.bondLength(5, 1, 0.5) > FF.bondLength(5, 1, 1), 'half bond is longer');
    assert.ok(FF.bondLength(14, 9, 1) < 1.16 + 0.64 - 0.1, 'very polar Si–F is shortened');
});

test('analytic gradient matches finite differences', () => {
    for (const id of ['water', 'ethane', 'benzene', 'sulfur-tetrafluoride', 'butadiene', 'carbon-dioxide']) {
        const m = mol(id), model = FF.build(m);
        const x = FF.perturb(FF.toFlat(m.atoms), 0.15, 3);
        const g = new Float64Array(x.length);
        FF.evaluate(model, x, g);
        const h = 1e-6;
        for (let i = 0; i < x.length; i++) {
            const xp = Float64Array.from(x), xm = Float64Array.from(x);
            xp[i] += h; xm[i] -= h;
            const num = (FF.energy(model, xp).total - FF.energy(model, xm).total) / (2 * h);
            assert.ok(Math.abs(num - g[i]) < 1e-3 * Math.max(1, Math.abs(num)), `${id} dE/dx[${i}] ${num} vs ${g[i]}`);
        }
    }
});

test('water relaxes to a bent 104–106° (two lone pairs)', () => {
    const { res } = relax('water');
    assert.ok(res.converged, 'converged');
    const a = FF.angleAt(res.x, 1, 0, 2);
    assert.ok(a > 104 && a < 106, `H–O–H ${a}`);
    close(assert, Math.hypot(res.x[3] - res.x[0], res.x[4] - res.x[1], res.x[5] - res.x[2]), 0.95, 0.01, 'O–H');
});

test('methane relaxes to tetrahedral 109.5° ± 1', () => {
    const { res } = relax('methane', 11, 0.3);
    assert.ok(res.converged);
    for (let i = 1; i <= 4; i++) for (let k = i + 1; k <= 4; k++) close(assert, FF.angleAt(res.x, i, 0, k), 109.47, 1, `H${i}–C–H${k}`);
});

test('CO2 relaxes back to linear 180°', () => {
    const { m, res } = relax('carbon-dioxide', 5, 0.3);
    const c = m.atoms.findIndex(a => a.z === 6);
    assert.ok(res.converged);
    assert.ok(FF.angleAt(res.x, 0, c, 2) > 179, `O–C–O ${FF.angleAt(res.x, 0, c, 2)}`);
});

test('ammonia, ethylene, benzene and hypervalent shapes', () => {
    let r = relax('ammonia');
    close(assert, FF.angleAt(r.res.x, 1, 0, 2), 106.97, 1, 'NH3');
    r = relax('ethylene', 9, 0.3);
    // planar: H–C–C–H torsion 0 or 180 → all atoms in one plane
    const x = r.res.x, pts = FF.fromFlat(x);
    const sub = (a, b) => a.map((v, i) => v - b[i]);
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const n = cr(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
    const ln = Math.hypot(...n);
    for (const p of pts) close(assert, Math.abs(n.reduce((s, v, i) => s + v * (p[i] - pts[0][i]), 0)) / ln, 0, 0.02, 'ethylene planar');
    r = relax('benzene', 4, 0.2);
    for (let k = 0; k < 6; k++) close(assert, FF.angleAt(r.res.x, (k + 5) % 6, k, (k + 1) % 6), 120, 1, 'benzene ring');
    r = relax('sulfur-hexafluoride', 2, 0.2);
    close(assert, FF.angleAt(r.res.x, 1, 0, 3), 90, 1.5, 'SF6 cis');
    close(assert, FF.angleAt(r.res.x, 1, 0, 2), 180, 1.5, 'SF6 trans');
    r = relax('xenon-tetrafluoride', 2, 0.2);
    close(assert, FF.angleAt(r.res.x, 1, 0, 2), 90, 1.5, 'XeF4 stays square planar');
});

test('steepest descent also lowers the energy and the relaxed energy is lower than the perturbed one', () => {
    const m = mol('water'), model = FF.build(m);
    const start = FF.perturb(FF.toFlat(m.atoms), 0.25, 1);
    const e0 = FF.energy(model, start).total;
    const sd = FF.minimize(model, start, { method: 'sd', maxSteps: 4000 });
    assert.ok(sd.energy < e0);
    const a = FF.angleAt(sd.x, 1, 0, 2);
    assert.ok(a > 103.5 && a < 106.5, `SD H–O–H ${a}`);
});

test('every molecule in the viewer relaxes without blowing up', () => {
    for (const m of MOLECULES_3D) {
        const model = FF.build(m);
        const res = FF.minimize(model, FF.toFlat(m.atoms), { maxSteps: 4000 });
        assert.ok(Number.isFinite(res.energy), m.id);
        const cmp = FF.compare(model, res.x, FF.toFlat(m.atoms));
        assert.ok(cmp.bondRMS < 0.2, `${m.id} bond RMS ${cmp.bondRMS}`);
        assert.ok(cmp.angleRMS < 20, `${m.id} angle RMS ${cmp.angleRMS}`);
    }
});

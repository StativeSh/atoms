// Kirchhoff (constant ΔCp) temperature dependence in the Reaction Lab.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadScripts, close } from './load.mjs';

const TH = createRequire(import.meta.url)('../../reaction-thermo.js');
const { PRESET_REACTIONS } = loadScripts(['data/reactions.js'], ['PRESET_REACTIONS']);
const preset = name => PRESET_REACTIONS.find(p => p.name === name);

test('every preset species has a Cp value, and ΔCp° matches hand sums', () => {
    for (const p of PRESET_REACTIONS) {
        const { dCp, missing } = TH.deltaCp(p.equation);
        assert.deepEqual(missing, [], p.name);
        assert.ok(Number.isFinite(dCp), p.name);
    }
    close(assert, TH.deltaCp(preset('Water Formation').equation).dCp, 2 * 33.58 - 2 * 28.82 - 29.36, 1e-9, 'water');
    close(assert, TH.deltaCp(preset('Ammonia Synthesis').equation).dCp, 2 * 35.06 - 29.13 - 3 * 28.82, 1e-9, 'NH3');
    close(assert, TH.deltaCp(preset('Carbon Dioxide').equation).dCp, 37.11 - 8.527 - 29.36, 1e-9, 'CO2 from graphite');
    assert.deepEqual(TH.deltaCp('X(g) → Y(g)').missing, ['X(g)', 'Y(g)']);
    assert.equal(TH.deltaCp('X(g) → Y(g)').dCp, null);
});

test('Kirchhoff formulas: ΔH(T) = ΔH° + ΔCp(T − 298.15), ΔS(T) = ΔS° + ΔCp ln(T/298.15)', () => {
    assert.equal(TH.T0, 298.15);
    close(assert, TH.enthalpyAt(-92.22, -45.47, 798.15), -92.22 - 45.47 * 500 / 1000, 1e-12, 'ΔH(T)');
    close(assert, TH.entropyAt(-198.75, -45.47, 596.3), -198.75 - 45.47 * Math.LN2, 1e-9, 'ΔS(T)');
    // At 298.15 K the correction vanishes; with ΔCp = 0 gibbsCp equals gibbs.
    close(assert, TH.gibbsCp(-483.64, -88.84, -19.84, 298.15), TH.gibbs(-483.64, -88.84, 298.15), 1e-12, 'T0');
    for (const T of [200, 500, 1500]) close(assert, TH.gibbsCp(-100, 50, 0, T), TH.gibbs(-100, 50, T), 1e-12, `ΔCp=0 at ${T}`);
    // dΔG/dT = −ΔS(T) (numerical derivative).
    const g = T => TH.gibbsCp(-92.22, -198.75, -45.47, T);
    close(assert, (g(1000.001) - g(999.999)) / 0.002 * 1000, -TH.entropyAt(-198.75, -45.47, 1000), 1e-3, 'Gibbs–Helmholtz');
});

test('ΔCp moves ammonia ΔG°(1000 K) toward the NIST-JANAF value', () => {
    const d = TH.DATA['Ammonia Synthesis'];
    const dCp = TH.deltaCp(preset('Ammonia Synthesis').equation).dCp;
    const constant = TH.gibbs(d.dH, d.dS, 1000);
    const withCp = TH.gibbsCp(d.dH, d.dS, dCp, 1000);
    const janaf = 2 * 61.91;   // 2 ΔfG°(NH₃, g, 1000 K), kJ/mol
    close(assert, withCp, 129.6, 0.2, 'ΔG° with ΔCp');
    assert.ok(Math.abs(withCp - janaf) < Math.abs(constant - janaf), `${withCp} closer to ${janaf} than ${constant}`);
    assert.ok(TH.lnK(withCp, 1000) < TH.lnK(constant, 1000), 'K(1000 K) smaller with ΔCp');
});

test('crossoversCp finds where ΔG° changes sign', () => {
    const d = TH.DATA['Ammonia Synthesis'];
    const dCp = TH.deltaCp(preset('Ammonia Synthesis').equation).dCp;
    close(assert, TH.crossoversCp(d.dH, d.dS, 0, 200, 2000)[0], TH.crossoverT(d.dH, d.dS), 1e-6, 'ΔCp = 0 matches ΔH°/ΔS°');
    const [root] = TH.crossoversCp(d.dH, d.dS, dCp, 200, 2000);
    close(assert, TH.gibbsCp(d.dH, d.dS, dCp, root), 0, 1e-6, 'ΔG(root) = 0');
    assert.deepEqual(TH.crossoversCp(-500, 100, 0, 200, 2000), [], 'no sign change');
});

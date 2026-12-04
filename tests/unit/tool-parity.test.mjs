// The tools still carry their own copies of the maths. These tests lift the
// pure functions straight out of the tool files (no DOM, no restructuring)
// and check them against ChemCore, so the two cannot drift apart silently.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScripts, extractFunction, compileFunctions, close } from './load.mjs';

const { ChemCore: C } = loadScripts(['chem-core.js'], ['ChemCore']);

test('titration.js calcPH agrees with ChemCore.titrationPH', () => {
    const SPECIES = {
        hcl: { type: 'strong-acid', Ka: 1e7 }, acetic: { type: 'weak-acid', Ka: 1.8e-5 },
        nh3: { type: 'weak-base', Kb: 1.8e-5 }, 'naoh-a': { type: 'strong-base', Kb: 1e7 },
        naoh: { type: 'strong-base', Kb: 1e7 }, 'hcl-t': { type: 'strong-acid', Ka: 1e7 },
    };
    const state = {};
    const { calcPH } = compileFunctions([extractFunction('titration.js', 'calcPH')], ['calcPH'], {
        getAnalyte: () => SPECIES[state.analyte], getTitrant: () => SPECIES[state.titrant],
        getCa: () => state.Ca, getVa: () => state.Va, getCt: () => state.Ct,
    });
    const cases = [['hcl', 'naoh'], ['acetic', 'naoh'], ['nh3', 'hcl-t'], ['naoh-a', 'hcl-t']];
    for (const [analyte, titrant] of cases) {
        for (const Ca of [0.01, 0.1, 1]) {
            Object.assign(state, { analyte, titrant, Ca, Va: 25, Ct: 0.1 });
            const sp = SPECIES[analyte];
            for (const Vt of [0, 1, 5, 12.5, 24.9, 25, 25.1, 40, 100]) {
                const expected = C.titrationPH({
                    analyte: sp.type.endsWith('acid') ? 'acid' : 'base', strong: sp.type.startsWith('strong'),
                    K: sp.Ka ?? sp.Kb, Ca, Va: 25, Ct: 0.1, Vt,
                });
                close(assert, calcPH(Vt), expected, 1e-6, `${analyte}+${titrant} Ca=${Ca} Vt=${Vt}`);
            }
        }
    }
    state.analyte = 'acetic'; state.titrant = 'hcl-t';
    assert.throws(() => calcPH(0), /acid and a base/);
});

test('orbitals/sampling.js laguerreL agrees with ChemCore.laguerre', () => {
    const { laguerreL } = compileFunctions([extractFunction('orbitals/sampling.js', 'laguerreL')], ['laguerreL']);
    for (let p = 0; p <= 6; p++) {
        for (let k = 1; k <= 11; k += 2) {
            for (const x of [0, 0.3, 1, 2.5, 7, 20]) {
                close(assert, laguerreL(p, k, x), C.laguerre(p, k, x), 1e-9 * Math.max(1, Math.abs(C.laguerre(p, k, x))), `L_${p}^${k}(${x})`);
            }
        }
    }
});

test('crystal.js quoted packing percentages match ChemCore', async () => {
    const { source } = await import('./load.mjs');
    const text = source('crystal.js');
    for (const [id, frac] of Object.entries(C.PACKING_FRACTION)) {
        const m = text.match(new RegExp(`id: '${id}'[\\s\\S]*?packing: '([\\d.]+)%'`));
        assert.ok(m, `${id} packing in crystal.js`);
        close(assert, Number(m[1]) / 100, frac, 0.006, `${id} packing`);
    }
});

// Reference values are textbook results (Harris, Quantitative Chemical
// Analysis; Atkins, Physical Chemistry; Griffiths, Intro to QM), computed
// at 25 °C with Kw = 1.0e-14.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScripts, close } from './load.mjs';

const { ChemCore: C } = loadScripts(['chem-core.js'], ['ChemCore']);
const KA_ACETIC = 1.8e-5, KB_NH3 = 1.8e-5;

test('weak acid and base pH', () => {
    close(assert, C.weakAcidPH(KA_ACETIC, 0.1), 2.875, 0.005, '0.1 M acetic acid');
    close(assert, C.weakAcidPH(KA_ACETIC, 0.01), 3.38, 0.01, '0.01 M acetic acid');
    close(assert, C.weakBasePH(KB_NH3, 0.1), 11.13, 0.01, '0.1 M ammonia');
});

test('strong acid/base, including the dilute limit', () => {
    close(assert, C.titrationPH({ analyte: 'acid', strong: true, Ca: 0.1, Va: 25 }), 1.00, 1e-6, '0.1 M HCl');
    close(assert, C.titrationPH({ analyte: 'base', strong: true, Ca: 0.01, Va: 25 }), 12.00, 1e-6, '0.01 M NaOH');
    // 1e-8 M HCl is slightly acidic (water autoionisation dominates), not pH 8.
    close(assert, C.titrationPH({ analyte: 'acid', strong: true, Ca: 1e-8, Va: 1 }), 6.98, 0.005, '1e-8 M HCl');
    close(assert, C.titrationPH({ analyte: 'acid', strong: true, Ca: 0, Va: 1 }), 7.00, 1e-6, 'pure water');
});

test('strong acid – strong base titration curve', () => {
    const p = { analyte: 'acid', strong: true, Ca: 0.1, Va: 25, Ct: 0.1 };
    close(assert, C.titrationPH({ ...p, Vt: 25 }), 7.00, 1e-6, 'equivalence');
    close(assert, C.titrationPH({ ...p, Vt: 30 }), 11.96, 0.005, '5 mL past equivalence');
    close(assert, C.titrationPH({ ...p, Vt: 10 }), 1.37, 0.005, '10 mL');
});

test('weak acid – strong base titration curve', () => {
    const p = { analyte: 'acid', K: KA_ACETIC, Ca: 0.1, Va: 25, Ct: 0.1 };
    close(assert, C.titrationPH({ ...p, Vt: 12.5 }), 4.745, 0.005, 'half-equivalence = pKa');
    close(assert, C.titrationPH({ ...p, Vt: 25 }), 8.72, 0.005, 'equivalence (acetate hydrolysis)');
    close(assert, C.titrationPH({ ...p, Vt: 5 }), C.hendersonHasselbalch(-Math.log10(KA_ACETIC), 1, 4), 0.01, 'buffer region');
});

test('weak base – strong acid titration curve', () => {
    const p = { analyte: 'base', K: KB_NH3, Ca: 0.1, Va: 25, Ct: 0.1 };
    close(assert, C.titrationPH({ ...p, Vt: 12.5 }), 9.255, 0.005, 'half-equivalence = 14 − pKb');
    close(assert, C.titrationPH({ ...p, Vt: 25 }), 5.28, 0.005, 'equivalence (ammonium hydrolysis)');
});

test('Nernst equation', () => {
    // Daniell cell Zn|Zn²⁺||Cu²⁺|Cu, E° = 1.10 V
    close(assert, C.nernst(1.10, 2, 1), 1.10, 1e-12, 'standard');
    close(assert, C.nernst(1.10, 2, 1 / 0.01), 1.0408, 1e-4, '[Cu²⁺] = 0.01 M');
    // Zn|Zn²⁺(1 M)||Ag⁺(0.01 M)|Ag, E° = 1.56 V, Q = 1/0.01² (matches the electrochem smoke test)
    close(assert, C.nernst(1.56, 2, 1 / 0.01 ** 2), 1.4417, 1e-4, 'Zn/Ag');
    // 59.16 mV per decade for n = 1 at 25 °C
    close(assert, C.nernst(0, 1, 10), -0.05916, 1e-5, 'slope');
});

test('ΔG, E and K', () => {
    close(assert, C.deltaGFromE(2, 1.10) / 1000, -212.3, 0.1, 'Daniell ΔG° (kJ/mol)');
    close(assert, C.eFromDeltaG(2, C.deltaGFromE(2, 1.10)), 1.10, 1e-12, 'round trip');
    close(assert, Math.log10(C.equilibriumConstant(C.deltaGFromE(2, 1.10))), 37.2, 0.05, 'Daniell log K ≈ 37.2');
    close(assert, C.deltaGFromK(1), 0, 1e-12, 'K = 1');
    // Kw: ΔG° = −RT ln(1e-14) = 79.9 kJ/mol
    close(assert, C.deltaGFromK(1e-14) / 1000, 79.9, 0.1, 'water autoionisation');
    // 2H₂ + O₂ → 2H₂O(g): ΔH = −483.6 kJ, ΔS = −88.9 J/K → ΔG ≈ −457.1 kJ
    close(assert, C.gibbs(-483.6e3, -88.9) / 1000, -457.1, 0.2, 'Gibbs');
});

test('Arrhenius', () => {
    // Ea = 50 kJ/mol roughly doubles the rate from 25 °C to 35 °C.
    close(assert, C.arrheniusRatio(50e3, 298.15, 308.15), 1.92, 0.01, 'rate ratio');
    close(assert, C.arrhenius(1e13, 0, 300), 1e13, 1e-3, 'Ea = 0');
    const k1 = C.arrhenius(1e10, 75e3, 300), k2 = C.arrhenius(1e10, 75e3, 320);
    close(assert, k2 / k1, C.arrheniusRatio(75e3, 300, 320), 1e-9, 'consistent');
});

test('hydrogen radial functions match closed forms', () => {
    const closed = {
        '1,0': r => 2 * Math.exp(-r),
        '2,0': r => (1 / Math.SQRT2) * (1 - r / 2) * Math.exp(-r / 2),
        '2,1': r => (1 / (2 * Math.sqrt(6))) * r * Math.exp(-r / 2),
        '3,0': r => (2 / (3 * Math.sqrt(3))) * (1 - 2 * r / 3 + 2 * r * r / 27) * Math.exp(-r / 3),
        '3,2': r => (4 / (81 * Math.sqrt(30))) * r * r * Math.exp(-r / 3),
    };
    for (const [key, f] of Object.entries(closed)) {
        const [n, l] = key.split(',').map(Number);
        for (const r of [0, 0.5, 1, 2.7, 6, 15]) close(assert, C.hydrogenRadial(n, l, r), f(r), 1e-12, `R${n}${l}(${r})`);
    }
});

test('hydrogen radial functions are normalised, with n−l−1 nodes', () => {
    for (let n = 1; n <= 5; n++) {
        for (let l = 0; l < n; l++) {
            let sum = 0, nodes = 0, prev = C.hydrogenRadial(n, l, 1e-6);
            const dr = 0.005, rMax = 12 * n * n + 20;
            for (let i = 0; (i + 0.5) * dr < rMax; i++) {
                const r = (i + 0.5) * dr; // midpoint rule; never lands exactly on a node
                const R = C.hydrogenRadial(n, l, r);
                sum += R * R * r * r * dr;
                if (R * prev < 0) nodes++;
                if (R !== 0) prev = R;
            }
            close(assert, sum, 1, 1e-3, `∫R${n}${l}² r² dr`);
            assert.equal(nodes, n - l - 1, `nodes of R${n}${l}`);
        }
    }
    // 2s radial node at r = 2a0.
    close(assert, C.hydrogenRadial(2, 0, 2), 0, 1e-15, '2s node');
});

test('packing fractions', () => {
    close(assert, C.PACKING_FRACTION.sc, 0.5236, 1e-4);
    close(assert, C.PACKING_FRACTION.bcc, 0.6802, 1e-4);
    close(assert, C.PACKING_FRACTION.fcc, 0.7405, 1e-4);
    close(assert, C.PACKING_FRACTION.hcp, C.PACKING_FRACTION.fcc, 1e-15);
    close(assert, C.PACKING_FRACTION.diamond, 0.3401, 1e-4);
});

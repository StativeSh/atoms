// ============================================
/* global module */
//  ChemVerse — reaction-thermo.js
//  Pure maths and data for the Reaction Lab: no DOM, no side effects.
//  Classic script (defines ReactionThermo); also loadable from Node
//  (module.exports) so tests/unit can check the numbers without a browser.
//
//  Units: energies in kJ/mol of reaction as written, entropies in
//  J/(mol·K), temperatures in K, pressures in bar, concentrations in M.
// ============================================

const ReactionThermo = (() => {
    'use strict';

    const R = 8.314462618;        // J/(mol·K)
    const KJ_PER_KCAL = 4.184;    // thermochemical calorie

    // Standard reaction data at 298.15 K, per mole of reaction as written.
    // ΔH° and ΔS° from ΔfH° and S° in the NBS tables as reprinted in Atkins'
    // Physical Chemistry (data section) / CRC Handbook. Ea for H₂O₂ (75 kJ/mol,
    // 56 kJ/mol with I⁻) is the textbook value (Atkins; Chang). The other Ea
    // values are the lab's earlier illustrative barriers converted to kJ, and
    // the catalysed Ea values for them are illustrative too (flagged `illustrative`).
    // A is a single illustrative pre-exponential factor (units M^(1−n) s⁻¹).
    const DATA = {
        'Water Formation': {
            dH: -483.64, dS: -88.84, Ea: 314, order: 2, A: 1e10, illustrative: true,
            catalyst: { name: 'Pt surface', Ea: 120 },
        },
        'Salt Formation': { dH: -822.30, dS: -181.23, Ea: 21, order: 2, A: 1e10, illustrative: true, catalyst: null },
        'Rust': {
            dH: -1648.4, dS: -549.74, Ea: 167, order: 2, A: 1e10, illustrative: true,
            catalyst: { name: 'Dissolved salt (electrolyte)', Ea: 100 },
        },
        'Methane Combustion': {
            dH: -890.36, dS: -242.98, Ea: 272, order: 2, A: 1e10, illustrative: true,
            catalyst: { name: 'Pd catalyst', Ea: 100 },
        },
        'Ammonia Synthesis': {
            dH: -92.22, dS: -198.75, Ea: 167, order: 2, A: 1e10, illustrative: true,
            catalyst: { name: 'Fe catalyst (Haber)', Ea: 100 },
        },
        'Hydrogen Chloride': { dH: -184.62, dS: 20.07, Ea: 243, order: 2, A: 1e10, illustrative: true, catalyst: null },
        'Carbon Dioxide': { dH: -393.51, dS: 2.86, Ea: 335, order: 2, A: 1e10, illustrative: true, catalyst: null },
        'Magnesium Combustion': { dH: -1203.40, dS: -216.62, Ea: 84, order: 2, A: 1e10, illustrative: true, catalyst: null },
        'Hydrogen Fluoride': { dH: -542.2, dS: 14.10, Ea: 146, order: 2, A: 1e10, illustrative: true, catalyst: null },
        'Hydrogen Peroxide Decomposition': {
            dH: -196.10, dS: 125.76, Ea: 75, order: 1, A: 1e7, illustrative: false,
            catalyst: { name: 'Iodide ion (I⁻)', Ea: 56 },
        },
    };

    // Standard molar heat capacities Cp,m° at 298.15 K, J/(mol·K), for every
    // species in the preset equations. Keyed "formula(phase)" as parseEquation
    // reads it ("C(s, graphite)" → "C(s)"). Values from the NBS tables as
    // reprinted in Atkins' Physical Chemistry (data section); they agree with
    // the NIST Chemistry WebBook (Chase, NIST-JANAF) to within 0.1 J/(mol·K).
    const CP = {
        'H₂(g)': 28.82, 'O₂(g)': 29.36, 'N₂(g)': 29.13, 'F₂(g)': 31.30, 'Cl₂(g)': 33.91,
        'H₂O(g)': 33.58, 'H₂O(l)': 75.29, 'H₂O₂(l)': 89.1,
        'HCl(g)': 29.12, 'HF(g)': 29.13, 'NH₃(g)': 35.06, 'CH₄(g)': 35.31, 'CO₂(g)': 37.11,
        'C(s)': 8.527, 'Na(s)': 28.24, 'Mg(s)': 24.89, 'Fe(s)': 25.10,
        'NaCl(s)': 50.50, 'MgO(s)': 37.15, 'Fe₂O₃(s)': 103.85,
    };
    const T0 = 298.15;   // K, reference temperature of the tables

    // ─── Units ──────────────────────────────────────────────────

    /** kJ → display unit ('kJ' | 'kcal'). */
    function energy(kJ, unit) { return unit === 'kcal' ? kJ / KJ_PER_KCAL : kJ; }
    /** J/K → display unit (J/K for kJ, cal/K for kcal). */
    function entropy(JK, unit) { return unit === 'kcal' ? JK / KJ_PER_KCAL : JK; }
    function energyLabel(unit) { return unit === 'kcal' ? 'kcal/mol' : 'kJ/mol'; }
    function entropyLabel(unit) { return unit === 'kcal' ? 'cal/(mol·K)' : 'J/(mol·K)'; }

    // ─── Equation parsing ───────────────────────────────────────

    const SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };

    function parseSide(side) {
        return side.split(/\s\+\s/).map(term => {
            const m = /^\s*(\d*)\s*([^(]+?)\s*(?:\(([^)]*)\))?\s*$/.exec(term);
            if (!m) return null;
            const phase = (m[3] || 'g').split(',')[0].trim();
            return { coef: m[1] ? parseInt(m[1], 10) : 1, formula: m[2], phase, plain: m[2].replace(/[₀-₉]/g, c => SUB[c]) };
        }).filter(Boolean);
    }

    /**
     * Parse "2H₂(g) + O₂(g) → 2H₂O(g)" into species with coefficients and phases.
     * @returns {{reactants: Array<{coef:number, formula:string, phase:string}>, products: Array}}
     */
    function parseEquation(eq) {
        const [lhs, rhs] = String(eq).split(/→|->|⇌/);
        return { reactants: parseSide(lhs || ''), products: parseSide(rhs || '') };
    }

    // ─── Thermodynamics ─────────────────────────────────────────

    /** ΔG(T) = ΔH° − TΔS° with ΔCp = 0 (kJ/mol). dS in J/(mol·K). */
    function gibbs(dH, dS, T) { return dH - T * dS / 1000; }

    /**
     * ΔCp° = Σν Cp,m°(products) − Σν Cp,m°(reactants), J/(mol·K), from the CP table.
     * @returns {{dCp:number|null, missing:string[]}}  dCp is null if any species lacks data.
     */
    function deltaCp(equation) {
        const eq = parseEquation(equation);
        const missing = [];
        let sum = 0;
        const add = (s, sign) => {
            const key = `${s.formula}(${s.phase})`;
            if (CP[key] === undefined) missing.push(key);
            else sum += sign * s.coef * CP[key];
        };
        eq.reactants.forEach(s => add(s, -1));
        eq.products.forEach(s => add(s, +1));
        return { dCp: missing.length ? null : sum, missing };
    }

    /** Kirchhoff, constant ΔCp: ΔH°(T) = ΔH° + ΔCp(T − 298.15). dH kJ/mol, dCp J/(mol·K) → kJ/mol. */
    function enthalpyAt(dH, dCp, T) { return dH + (dCp || 0) * (T - T0) / 1000; }

    /** ΔS°(T) = ΔS° + ΔCp ln(T/298.15), J/(mol·K). */
    function entropyAt(dS, dCp, T) { return dS + (dCp || 0) * Math.log(T / T0); }

    /** ΔG°(T) = ΔH°(T) − TΔS°(T) with constant ΔCp (kJ/mol). dCp = 0 gives gibbs(). */
    function gibbsCp(dH, dS, dCp, T) { return enthalpyAt(dH, dCp, T) - T * entropyAt(dS, dCp, T) / 1000; }

    /**
     * Temperatures in [lo, hi] where ΔG°(T) with constant ΔCp changes sign
     * (scan in 1 K steps, then bisect). With ΔCp ≠ 0 there can be 0, 1 or 2.
     * @returns {number[]}
     */
    function crossoversCp(dH, dS, dCp, lo, hi) {
        const g = T => gibbsCp(dH, dS, dCp, T);
        const out = [];
        let a = lo, ga = g(a);
        for (let b = lo + 1; b <= hi; b++) {
            const gb = g(b);
            if (ga === 0) out.push(a);
            else if (Math.sign(ga) !== Math.sign(gb) && gb !== 0) {
                let x = a, y = b;
                for (let i = 0; i < 50; i++) {
                    const m = (x + y) / 2;
                    if (Math.sign(g(m)) === Math.sign(ga)) x = m; else y = m;
                }
                out.push((x + y) / 2);
            }
            a = b; ga = gb;
        }
        if (ga === 0) out.push(a);
        return out;
    }

    /** ln K from ΔG (kJ/mol) at T. K itself can overflow a double, so work in logs. */
    function lnK(dG, T) { return -dG * 1000 / (R * T); }

    /** Temperature at which ΔG = 0 (ΔH and ΔS same sign), else null. */
    function crossoverT(dH, dS) {
        if (dS === 0 || Math.sign(dH) !== Math.sign(dS)) return null;
        return dH * 1000 / dS;
    }

    /**
     * Split ln(x) into mantissa and power of ten, for numbers beyond double range.
     * @returns {{mant:number, exp:number}}  x = mant × 10^exp, 1 ≤ mant < 10
     */
    function sciFromLn(lnx) {
        const log10 = lnx / Math.LN10;
        let exp = Math.floor(log10);
        let mant = Math.pow(10, log10 - exp);
        if (mant >= 9.9995) { mant /= 10; exp += 1; }
        return { mant, exp };
    }

    /**
     * Mean-bond-enthalpy estimate of ΔH: Σ(bonds broken) − Σ(bonds formed), kJ/mol.
     * @param {object} preset          a PRESET_REACTIONS entry
     * @param {(z1:number, z2:number, order:number) => number} bondKJ  bond enthalpy lookup in kJ/mol
     */
    function bondEnergyDH(preset, bondKJ) {
        let broken = 0, formed = 0;
        for (const mol of preset.reactantMolecules) {
            for (const [a, b, order] of mol.bonds || []) broken += mol.count * bondKJ(mol.atoms[a], mol.atoms[b], order);
        }
        for (const mol of preset.products) {
            for (const [a, b, order] of mol.bonds || []) formed += mol.count * bondKJ(mol.atoms[a], mol.atoms[b], order);
        }
        return { broken, formed, dH: broken - formed };
    }

    /**
     * Reasons a mean-bond-enthalpy estimate differs from the tabulated ΔH°.
     * @returns {string[]}
     */
    function gapReasons(preset) {
        const eq = parseEquation(preset.equation);
        const reasons = [];
        const condensed = [...eq.reactants, ...eq.products].filter(s => s.phase !== 'g' && s.phase !== 'aq');
        const ionic = preset.products.some(p => (p.bondTypes || []).includes('ionic'));
        const atomicSolids = preset.reactantMolecules.filter(m => m.atoms.length === 1 && (!m.bonds || !m.bonds.length));
        if (atomicSolids.length) {
            reasons.push('Breaking up ' + atomicSolids.map(m => m.formula).join(', ') +
                ' (metallic or covalent solid) into atoms costs its enthalpy of atomisation, which no bond in the list counts.');
        }
        if (ionic) {
            reasons.push('The product is an ionic solid. Its stability comes from the lattice energy of the whole crystal, not from one gas-phase ion-pair "bond".');
        }
        const condNonIonic = condensed.filter(s => !atomicSolids.some(m => m.formula === s.formula));
        if (condNonIonic.length && !ionic) {
            reasons.push('Bond enthalpies are for gases. ' + condNonIonic.map(s => s.formula + '(' + s.phase + ')').join(', ') +
                ' also releases (or needs) the enthalpy of condensation, about 44 kJ/mol for liquid water.');
        }
        reasons.push('Mean bond enthalpies are averages over many molecules, so each bond can be off by roughly ±10 kJ/mol.');
        return reasons;
    }

    // ─── Kinetics ──────────────────────────────────────────────

    /** Arrhenius k = A·exp(−Ea/RT); Ea in kJ/mol. */
    function rateConstant(A, Ea, T) { return A * Math.exp(-Ea * 1000 / (R * T)); }

    /** k_cat / k_uncat at the same A: exp(ΔEa/RT). */
    function catalystSpeedup(Ea, EaCat, T) { return Math.exp((Ea - EaCat) * 1000 / (R * T)); }

    /** Integrated rate law for rate = k[A]^n, n ∈ {0, 1, 2}. */
    function concentration(order, k, A0, t) {
        if (order === 0) return Math.max(0, A0 - k * t);
        if (order === 1) return A0 * Math.exp(-k * t);
        return A0 / (1 + k * A0 * t);
    }

    /** Half-life for order 0, 1, 2. */
    function halfLife(order, k, A0) {
        if (order === 0) return A0 / (2 * k);
        if (order === 1) return Math.LN2 / k;
        return 1 / (k * A0);
    }

    /** Time for [A] to reach 5 % of A0 (or 0 for zeroth order): a chart window. */
    function timeWindow(order, k, A0) {
        if (order === 0) return 1.1 * A0 / k;
        if (order === 1) return Math.log(20) / k;
        return 19 / (k * A0);
    }

    /** [[t, [A]], …] sampled on [0, tEnd]. */
    function concentrationSeries(order, k, A0, tEnd, n) {
        n = n || 120;
        const out = [];
        for (let i = 0; i <= n; i++) {
            const t = tEnd * i / n;
            out.push([t, concentration(order, k, A0, t)]);
        }
        return out;
    }

    // ─── Equilibrium (ICE in partial pressures) ─────────────────

    /**
     * ICE table for the gas-phase species of a reaction, solving Q(x) = K for the
     * extent x (bar). Initial state: a stoichiometric mixture of the gaseous
     * reactants at total pressure P0 and no products; constant volume and T, ideal
     * gases. Pure solids and liquids have activity 1 and are assumed present in excess.
     *
     * @param {string} equation
     * @param {number} lnKval  ln K (K in bar-based standard states)
     * @param {number} P0      initial total pressure of gaseous reactants, bar
     * @returns {{rows: Array<{formula:string, nu:number, p0:number, change:number, log10p:number}>,
     *            x:number, fraction:number|null, complete:boolean, unbounded:boolean, gasFree:boolean}}
     */
    function solveICE(equation, lnKval, P0) {
        const eq = parseEquation(equation);
        const gas = [
            ...eq.reactants.filter(s => s.phase === 'g').map(s => ({ formula: s.formula, nu: -s.coef })),
            ...eq.products.filter(s => s.phase === 'g').map(s => ({ formula: s.formula, nu: s.coef })),
        ];
        const reactants = gas.filter(s => s.nu < 0);
        const products = gas.filter(s => s.nu > 0);
        if (!gas.length) return { rows: [], x: 0, fraction: null, complete: false, unbounded: false, gasFree: true };

        const sumR = reactants.reduce((s, r) => s - r.nu, 0);
        reactants.forEach(r => { r.p0 = P0 * (-r.nu) / sumR; });
        products.forEach(p => { p.p0 = 0; });

        let lnx, lns = null, xMax = Infinity;
        if (!reactants.length) {
            // Only gaseous products: Π(ν x)^ν = K in closed form.
            const sumP = products.reduce((s, p) => s + p.nu, 0);
            lnx = (lnKval - products.reduce((s, p) => s + p.nu * Math.log(p.nu), 0)) / sumP;
        } else {
            xMax = Math.min(...reactants.map(r => r.p0 / -r.nu));
            reactants.forEach(r => {
                const rem = r.p0 + r.nu * xMax;
                r.rem = rem > 1e-12 * P0 ? rem : 0;   // limiting reactants: exactly 0
            });
            // ln p for each species from (ln x, ln s) where s = xMax − x, without cancellation.
            const f = (lx, ls) => {
                let sum = -lnKval;
                for (const r of reactants) {
                    const lp = r.rem === 0 ? Math.log(-r.nu) + ls : Math.log(r.rem + (-r.nu) * Math.exp(ls));
                    sum += r.nu * lp;
                }
                for (const p of products) sum += p.nu * (Math.log(p.nu) + lx);
                return sum;   // increasing in x
            };
            const half = Math.log(xMax / 2);
            if (f(half, half) <= 0) {
                // Root in [xMax/2, xMax): bisect on ln s (f decreases as s grows).
                let lo = -1e4, hi = half;
                for (let i = 0; i < 200; i++) {
                    const mid = (lo + hi) / 2;
                    const lxm = Math.log(xMax - Math.exp(mid));
                    if (f(lxm, mid) > 0) lo = mid; else hi = mid;
                }
                lns = (lo + hi) / 2;
                lnx = Math.log(xMax - Math.exp(lns));
            } else {
                // Root in (0, xMax/2): bisect on ln x.
                let lo = -1e4, hi = half;
                for (let i = 0; i < 200; i++) {
                    const mid = (lo + hi) / 2;
                    const ls = Math.log(xMax - Math.exp(mid));
                    if (f(mid, ls) > 0) hi = mid; else lo = mid;
                }
                lnx = (lo + hi) / 2;
                lns = Math.log(xMax - Math.exp(lnx));
            }
        }
        const x = Math.exp(lnx);
        const rows = gas.map(s => {
            let log10p;
            if (s.nu > 0) log10p = (Math.log(s.nu) + lnx) / Math.LN10;
            else if (s.rem === 0) log10p = (Math.log(-s.nu) + lns) / Math.LN10;
            else log10p = Math.log10(s.rem + (-s.nu) * Math.exp(lns));
            return { formula: s.formula, nu: s.nu, p0: s.p0, change: s.nu * x, log10p };
        });
        const fraction = isFinite(xMax) ? x / xMax : null;
        return {
            rows, x, fraction,
            complete: fraction !== null && 1 - fraction < 1e-6,
            unbounded: !isFinite(xMax),
            gasFree: false,
        };
    }

    /** Reaction quotient direction: compare ln Q with ln K. */
    function direction(lnQ, lnKval) {
        if (!isFinite(lnQ) && lnQ < 0) return 'forward';
        if (Math.abs(lnQ - lnKval) < 1e-6) return 'equilibrium';
        return lnQ < lnKval ? 'forward' : 'reverse';
    }

    return Object.freeze({
        R, KJ_PER_KCAL, DATA, CP, T0,
        energy, entropy, energyLabel, entropyLabel,
        parseEquation, gibbs, lnK, crossoverT, sciFromLn,
        deltaCp, enthalpyAt, entropyAt, gibbsCp, crossoversCp,
        bondEnergyDH, gapReasons,
        rateConstant, catalystSpeedup, concentration, halfLife, timeWindow, concentrationSeries,
        solveICE, direction,
    });
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ReactionThermo;

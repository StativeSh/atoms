// ============================================
//  ChemVerse — chem-core.js
//  Canonical pure chemistry maths: no DOM, no globals read, no side effects.
//
//  Tools currently carry their own copies of some of these equations
//  (titration.js calcPH, electrochem.js updateNernst, main.js laguerreL).
//  New code should call ChemCore instead, and tools may adopt it over time.
//  Every function here is covered by tests/unit/chem-core.test.mjs against
//  textbook reference values.
//
//  Units: SI unless stated. Concentrations in mol/L, volumes in any one
//  consistent unit, temperature in K, energies in J/mol, potentials in V,
//  radii in Bohr radii (a0).
// ============================================

const ChemCore = (() => {
    'use strict';

    const R = 8.314462618;   // J/(mol·K)
    const F = 96485.33212;   // C/mol
    const KW_25C = 1.0e-14;  // ion product of water at 298.15 K
    const T_STANDARD = 298.15;

    // ─── Acid–base ──────────────────────────────────────────────

    /**
     * pH during a monoprotic titration, from the exact charge balance.
     *
     * For an acid analyte HA titrated with strong base (counter-ion Na⁺):
     *   [H⁺] + [Na⁺] = [OH⁻] + [A⁻],  [A⁻] = C·K/(K + [H⁺])
     * A base analyte is solved by the same equation for [OH⁻] (K = Kb,
     * counter-ion = Cl⁻ from the strong acid titrant).
     * Strong species dissociate fully (pass strong: true, K is ignored).
     *
     * @param {object} p
     * @param {'acid'|'base'} p.analyte   what is in the flask
     * @param {boolean} [p.strong=false]  strong acid/base analyte
     * @param {number} [p.K]              Ka (acid) or Kb (base) for weak analytes
     * @param {number} p.Ca               analyte concentration (M)
     * @param {number} p.Va               analyte volume
     * @param {number} [p.Ct=0]           strong titrant concentration (M)
     * @param {number} [p.Vt=0]           titrant volume added (same unit as Va)
     * @param {number} [p.Kw=1e-14]
     * @returns {number} pH
     */
    function titrationPH({ analyte, strong = false, K = 0, Ca, Va, Ct = 0, Vt = 0, Kw = KW_25C }) {
        if (analyte !== 'acid' && analyte !== 'base') throw new Error('analyte must be "acid" or "base"');
        const volume = Va + Vt;
        const total = Ca * Va / volume;
        const counterion = Ct * Vt / volume;
        const pKw = -Math.log10(Kw);
        // Bisection on log10 of the free ion ([H⁺] for acids, [OH⁻] for bases).
        // The residual is monotonic in the free-ion concentration.
        let low = -pKw - 2, high = 1;
        for (let i = 0; i < 64; i++) {
            const mid = (low + high) / 2;
            const free = 10 ** mid;
            const dissociated = strong ? total : total * K / (K + free);
            if (free + counterion > Kw / free + dissociated) high = mid;
            else low = mid;
        }
        const pFree = -(low + high) / 2;
        return analyte === 'acid' ? pFree : pKw - pFree;
    }

    /** pH of a weak acid alone (convenience wrapper). */
    function weakAcidPH(Ka, C, Kw = KW_25C) {
        return titrationPH({ analyte: 'acid', K: Ka, Ca: C, Va: 1, Kw });
    }

    /** pH of a weak base alone (convenience wrapper). */
    function weakBasePH(Kb, C, Kw = KW_25C) {
        return titrationPH({ analyte: 'base', K: Kb, Ca: C, Va: 1, Kw });
    }

    /** Henderson–Hasselbalch: pH = pKa + log10([A⁻]/[HA]). */
    function hendersonHasselbalch(pKa, base, acid) {
        return pKa + Math.log10(base / acid);
    }

    // ─── Electrochemistry and thermodynamics ───────────────────

    /** Nernst equation: E = E° − (RT/nF)·ln Q. */
    function nernst(E0, n, Q, T = T_STANDARD) {
        return E0 - (R * T / (n * F)) * Math.log(Q);
    }

    /** ΔG = −nFE (J/mol). */
    function deltaGFromE(n, E) {
        return -n * F * E;
    }

    /** E = −ΔG/(nF) (V). */
    function eFromDeltaG(n, dG) {
        return -dG / (n * F);
    }

    /** K = exp(−ΔG°/RT). */
    function equilibriumConstant(dG0, T = T_STANDARD) {
        return Math.exp(-dG0 / (R * T));
    }

    /** ΔG° = −RT·ln K (J/mol). */
    function deltaGFromK(K, T = T_STANDARD) {
        return -R * T * Math.log(K);
    }

    /** ΔG = ΔH − TΔS (all in J/mol or J/(mol·K)). */
    function gibbs(dH, dS, T = T_STANDARD) {
        return dH - T * dS;
    }

    // ─── Kinetics ──────────────────────────────────────────────

    /** Arrhenius: k = A·exp(−Ea/RT). Ea in J/mol. */
    function arrhenius(A, Ea, T) {
        return A * Math.exp(-Ea / (R * T));
    }

    /** k2/k1 for the same reaction at T2 and T1. */
    function arrheniusRatio(Ea, T1, T2) {
        return Math.exp((Ea / R) * (1 / T1 - 1 / T2));
    }

    // ─── Hydrogen atom ─────────────────────────────────────────

    /** Generalized Laguerre polynomial L_p^k(x) (three-term recurrence). */
    function laguerre(p, k, x) {
        if (p === 0) return 1;
        let prev = 1, curr = 1 + k - x;
        for (let i = 2; i <= p; i++) {
            const next = ((2 * i - 1 + k - x) * curr - (i - 1 + k) * prev) / i;
            prev = curr;
            curr = next;
        }
        return curr;
    }

    function factorial(n) {
        let f = 1;
        for (let i = 2; i <= n; i++) f *= i;
        return f;
    }

    /**
     * Normalized hydrogen-like radial function R_nl(r), r in units of a0
     * (multiply by Z for hydrogen-like ions: pass Z).
     * ∫ R_nl(r)² r² dr = 1.
     */
    function hydrogenRadial(n, l, r, Z = 1) {
        if (!(n >= 1 && l >= 0 && l < n)) throw new Error('need n ≥ 1 and 0 ≤ l < n');
        const rho = 2 * Z * r / n;
        const norm = Math.sqrt((2 * Z / n) ** 3 * factorial(n - l - 1) / (2 * n * factorial(n + l)));
        return norm * Math.exp(-rho / 2) * rho ** l * laguerre(n - l - 1, 2 * l + 1, rho);
    }

    // ─── Solid state ───────────────────────────────────────────

    /** Atomic packing fraction of the common lattices (hard spheres). */
    const PACKING_FRACTION = Object.freeze({
        sc: Math.PI / 6,
        bcc: Math.PI * Math.sqrt(3) / 8,
        fcc: Math.PI / (3 * Math.sqrt(2)),
        hcp: Math.PI / (3 * Math.sqrt(2)),
        diamond: Math.PI * Math.sqrt(3) / 16,
    });

    return Object.freeze({
        R, F, KW_25C, T_STANDARD,
        titrationPH, weakAcidPH, weakBasePH, hendersonHasselbalch,
        nernst, deltaGFromE, eFromDeltaG, equilibriumConstant, deltaGFromK, gibbs,
        arrhenius, arrheniusRatio,
        laguerre, hydrogenRadial,
        PACKING_FRACTION,
    });
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ChemCore;

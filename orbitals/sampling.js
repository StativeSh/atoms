// ============================================
//  ChemVerse — orbitals/sampling.js
//  Pure maths for the atomic orbital viewer (no DOM, no Three.js):
//  Aufbau configurations, Slater's rules (Z_eff, n*, orbital energies,
//  ionisation-energy estimate), hydrogen-like radial functions with
//  Laguerre polynomials, real/complex angular parts, rejection sampling.
// ============================================

/** Bohr radius in pm (CODATA 2018: 52.917721 pm). */
export const BOHR_PM = 52.917721;
/** Rydberg energy in eV (CODATA 2018: 13.605693 eV). */
export const RYDBERG_EV = 13.605693;
/** Scene units per Bohr radius: one common scale for every element. */
export const SCENE_PER_A0 = 3;

export const SUBSHELL_LABELS = ['s', 'p', 'd', 'f'];

// Subshells in order of increasing energy (Madelung / Aufbau order).
export const AUFBAU_ORDER = [
    [1, 0], [2, 0], [2, 1], [3, 0], [3, 1], [4, 0], [3, 2], [4, 1], [5, 0], [4, 2],
    [5, 1], [6, 0], [4, 3], [5, 2], [6, 1], [7, 0], [5, 3], [6, 2], [7, 1],
].map(([n, l]) => ({ n, l, label: `${n}${SUBSHELL_LABELS[l]}`, maxElectrons: 2 * (2 * l + 1) }));

// Ground-state departures from the simple filling order, for neutral atoms.
export const CONFIGURATION_EXCEPTIONS = {
    24: { '4s': 1, '3d': 5 }, 29: { '4s': 1, '3d': 10 },
    41: { '5s': 1, '4d': 4 }, 42: { '5s': 1, '4d': 5 },
    44: { '5s': 1, '4d': 7 }, 45: { '5s': 1, '4d': 8 },
    46: { '5s': 0, '4d': 10 }, 47: { '5s': 1, '4d': 10 },
    57: { '4f': 0, '5d': 1 }, 58: { '4f': 1, '5d': 1 },
    64: { '4f': 7, '5d': 1 }, 78: { '6s': 1, '5d': 9 },
    79: { '6s': 1, '5d': 10 }, 89: { '5f': 0, '6d': 1 },
    90: { '5f': 0, '6d': 2 }, 91: { '5f': 2, '6d': 1 },
    92: { '5f': 3, '6d': 1 }, 93: { '5f': 4, '6d': 1 },
    96: { '5f': 7, '6d': 1 }, 103: { '6d': 0, '7p': 1 },
    // Ds and Rg follow Madelung order in the commonly cited relativistic predictions
    // (Ds 6d⁸ 7s², Rg 6d⁹ 7s²), so they are not listed; periodic-table.js agrees.
};

/** Ground-state configuration: [{ n, l, label, maxElectrons, electrons }] in Aufbau order. */
export function getElectronConfiguration(Z) {
    let remaining = Z;
    const config = [];
    for (const sub of AUFBAU_ORDER) {
        const e = CONFIGURATION_EXCEPTIONS[Z]?.[sub.label] ?? Math.min(remaining, sub.maxElectrons);
        if (e > 0) config.push({ ...sub, electrons: e });
        remaining -= e;
    }
    return config;
}

const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export function superscript(n) {
    return String(n).split('').map(d => SUPERSCRIPTS[+d]).join('');
}

/** "1s² 2s² 2p²" */
export function configToString(config) {
    return config.map(sub => `${sub.label}${superscript(sub.electrons)}`).join(' ');
}

// ─── Slater's rules ─────────────────────────────────────────────
// J. C. Slater, Phys. Rev. 36, 57 (1930). Groups, in order:
// (1s)(2s,2p)(3s,3p)(3d)(4s,4p)(4d)(4f)(5s,5p)(5d)(5f)(6s,6p)(6d)(7s,7p)

/** Slater group rank: s and p share a group; d and f each have their own. */
function slaterRank(n, l) {
    return n * 3 + (l <= 1 ? 0 : l - 1);
}

/**
 * Slater shielding constant S and Z_eff = Z − S for one electron in subshell (n, l).
 * @param {number} Z
 * @param {Array<{n:number,l:number,electrons:number}>} config  occupied subshells
 * @param {number} n
 * @param {number} l
 * @returns {{S:number, zeff:number}}
 */
export function slaterZeff(Z, config, n, l) {
    const rank = slaterRank(n, l);
    let S = 0;
    for (const sub of config) {
        const r = slaterRank(sub.n, sub.l);
        if (r > rank) continue;                       // outer groups do not shield
        if (r === rank) {
            // same group: every other electron there (one is the electron itself)
            const others = sub.n === n && sub.l === l ? sub.electrons - 1 : sub.electrons;
            S += others * (n === 1 ? 0.30 : 0.35);
        } else if (l >= 2) {
            S += sub.electrons;                       // d, f: everything inside shields fully
        } else if (sub.n === n - 1) {
            S += 0.85 * sub.electrons;                // s, p: shell n − 1
        } else {
            S += sub.electrons;                       // s, p: shells n − 2 and lower
        }
    }
    return { S, zeff: Z - S };
}

/** Slater's effective principal quantum number n* (n ≥ 6 → 4.2; Slater stopped at n = 6). */
export function effectiveN(n) {
    return [0, 1, 2, 3, 3.7, 4.0, 4.2, 4.2][Math.min(n, 7)];
}

/** One-electron Slater orbital energy, eV: ε = −Ry (Z_eff / n*)². */
export function slaterOrbitalEnergy(zeff, n) {
    const ns = effectiveN(n);
    return -RYDBERG_EV * (zeff / ns) ** 2;
}

/** Total Slater electronic energy (eV) of a configuration: Σ electrons × ε. */
export function slaterTotalEnergy(Z, config) {
    let E = 0;
    for (const sub of config) {
        if (sub.electrons <= 0) continue;
        const { zeff } = slaterZeff(Z, config, sub.n, sub.l);
        E += sub.electrons * slaterOrbitalEnergy(zeff, sub.n);
    }
    return E;
}

/**
 * Hydrogen-like mean radius with Z_eff, in Bohr radii:
 * ⟨r⟩ = a₀ [3n² − l(l+1)] / (2 Z_eff)   (∝ n²/Z_eff).
 */
export function meanRadius(n, l, zeff) {
    return (3 * n * n - l * (l + 1)) / (2 * zeff);
}

/**
 * Per-subshell Slater analysis for an element.
 * @returns {Array<{n,l,label,electrons,S,zeff,energy,meanRadius}>}
 */
export function analyseAtom(Z, config = getElectronConfiguration(Z)) {
    return config.map(sub => {
        const { S, zeff } = slaterZeff(Z, config, sub.n, sub.l);
        return {
            n: sub.n, l: sub.l, label: sub.label, electrons: sub.electrons,
            S, zeff, energy: slaterOrbitalEnergy(zeff, sub.n), meanRadius: meanRadius(sub.n, sub.l, zeff),
        };
    });
}

/** The highest-energy occupied subshell (the one an ionising electron leaves); ties (ns/np) go to the later one. */
export function outermostSubshell(analysis) {
    return analysis.reduce((best, s) => (!best || s.energy >= best.energy - 1e-9 ? s : best), null);
}

/**
 * First ionisation energy from Slater's rules: E(X⁺) − E(X), removing one
 * electron from the highest-energy subshell. eV.
 */
export function slaterIonisationEnergy(Z, config = getElectronConfiguration(Z)) {
    const out = outermostSubshell(analyseAtom(Z, config));
    if (!out) return NaN;
    const ion = config.map(s => (s.n === out.n && s.l === out.l ? { ...s, electrons: s.electrons - 1 } : s))
        .filter(s => s.electrons > 0);
    return slaterTotalEnergy(Z, ion) - slaterTotalEnergy(Z, config);
}

// ─── Radial part ────────────────────────────────────────────────

/**
 * Generalized Laguerre polynomial L_p^k(x) for radial nodes.
 * Number of radial nodes = n − l − 1.
 */
export function laguerreL(p, k, x) {
    if (p === 0) return 1;
    if (p === 1) return 1 + k - x;
    let lPrev2 = 1;
    let lPrev1 = 1 + k - x;
    for (let i = 2; i <= p; i++) {
        const lCurr = ((2 * i - 1 + k - x) * lPrev1 - (i - 1 + k) * lPrev2) / i;
        lPrev2 = lPrev1;
        lPrev1 = lCurr;
    }
    return lPrev1;
}

function factorial(n) {
    let f = 1;
    for (let i = 2; i <= n; i++) f *= i;
    return f;
}

/** Unnormalised |R_nl|² as a function of ρ = 2 Z r / (n a₀). */
export function radialDensity(n, l, rho) {
    const R = Math.pow(rho, l) * laguerreL(n - l - 1, 2 * l + 1, rho) * Math.exp(-rho / 2);
    return R * R;
}

/** Normalised hydrogen-like R_nl(r), r in a₀, nuclear charge Z (use Z_eff). ∫R²r²dr = 1. */
export function radialFunction(n, l, r, Z = 1) {
    const rho = 2 * Z * r / n;
    const norm = Math.sqrt((2 * Z / n) ** 3 * factorial(n - l - 1) / (2 * n * factorial(n + l)));
    return norm * Math.exp(-rho / 2) * rho ** l * laguerreL(n - l - 1, 2 * l + 1, rho);
}

/** Radial distribution function P(r) = r² R_nl(r)², per a₀. */
export function radialDistribution(n, l, r, Z = 1) {
    const R = radialFunction(n, l, r, Z);
    return r * r * R * R;
}

/** Radial node positions in a₀ (roots of L_{n−l−1}^{2l+1}), ascending. */
export function radialNodes(n, l, Z = 1) {
    const p = n - l - 1, k = 2 * l + 1;
    if (p <= 0) return [];
    const roots = [];
    const rhoMax = 4 * n + 40, steps = 4000;
    let x0 = 1e-9, f0 = laguerreL(p, k, x0);
    for (let i = 1; i <= steps && roots.length < p; i++) {
        const x1 = i * rhoMax / steps, f1 = laguerreL(p, k, x1);
        if (f0 === 0) roots.push(x0);
        else if (f0 * f1 < 0) {
            let a = x0, b = x1, fa = f0;
            for (let j = 0; j < 60; j++) {
                const m = (a + b) / 2, fm = laguerreL(p, k, m);
                if (fa * fm <= 0) b = m; else { a = m; fa = fm; }
            }
            roots.push((a + b) / 2);
        }
        x0 = x1; f0 = f1;
    }
    return roots.map(rho => rho * n / (2 * Z));
}

/** Most probable radius (peak of r²R²) in a₀, by scan. */
export function mostProbableRadius(n, l, Z = 1) {
    const rMax = (4 * n + 40) * n / (2 * Z);
    let best = 0, bestP = -1;
    for (let i = 1; i <= 4000; i++) {
        const r = i * rMax / 4000, P = radialDistribution(n, l, r, Z);
        if (P > bestP) { bestP = P; best = r; }
    }
    return best;
}

// ─── Angular part ───────────────────────────────────────────────
// θ is measured from the chemistry z axis, which is the scene's Y axis;
// φ runs in the scene's XZ plane (x = sinθ cosφ, scene z = sinθ sinφ).

/** Associated Legendre P_l^m(x) for m ≥ 0, up to a constant (no Condon–Shortley phase). */
function legendre(l, m, c, s) {
    switch (l * 10 + m) {
        case 0: return 1;
        case 10: return c;
        case 11: return s;
        case 20: return 3 * c * c - 1;
        case 21: return s * c;
        case 22: return s * s;
        case 30: return c * (5 * c * c - 3);
        case 31: return s * (5 * c * c - 1);
        case 32: return s * s * c;
        case 33: return s * s * s;
        default: return 1;
    }
}

/**
 * Unnormalised angular probability |Y|² for orbital (l, m).
 * Real orbitals: P_l^|m| × cos(|m|φ) for m > 0, × sin(|m|φ) for m < 0.
 * Complex orbitals: |Y_l^m|² ∝ P_l^|m|², independent of φ (rings about z).
 */
export function angularDensity(l, m, cosT, phi, complex = false) {
    const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
    const am = Math.abs(m);
    let v = legendre(l, am, cosT, sinT);
    if (!complex && m !== 0) v *= m > 0 ? Math.cos(am * phi) : Math.sin(am * phi);
    return v * v;
}

const angularMax = new Map();
function maxAngular(l, m, complex) {
    const key = `${l}:${m}:${complex ? 1 : 0}`;
    if (!angularMax.has(key)) {
        let max = 0;
        for (let i = 0; i <= 180; i++) {
            const c = Math.cos(i * Math.PI / 180);
            for (let j = 0; j < 72; j++) max = Math.max(max, angularDensity(l, m, c, j * Math.PI / 36, complex));
        }
        angularMax.set(key, max || 1);
    }
    return angularMax.get(key);
}

const REAL_NAMES = {
    0: { 0: 's' },
    1: { 0: 'pz', 1: 'px', [-1]: 'py' },
    2: { 0: 'dz²', 1: 'dxz', [-1]: 'dyz', 2: 'dx²−y²', [-2]: 'dxy' },
    3: { 0: 'fz³', 1: 'fxz²', [-1]: 'fyz²', 2: 'fz(x²−y²)', [-2]: 'fxyz', 3: 'fx(x²−3y²)', [-3]: 'fy(3x²−y²)' },
};

/** Display name: "2px" (real) or "2p, m = +1" (complex). */
export function orbitalName(n, l, m, complex = false) {
    if (complex || l === 0) {
        if (l === 0) return `${n}s`;
        return `${n}${SUBSHELL_LABELS[l]}, mₗ = ${m > 0 ? '+' : m < 0 ? '−' : ''}${Math.abs(m)}`;
    }
    return `${n}${REAL_NAMES[l][m]}`;
}

// ─── Rejection sampling ─────────────────────────────────────────

const radialEnvelopes = new Map();

/**
 * Sample a radius from r²R_nl² (hydrogen-like, charge Z_eff).
 * @returns {{r:number, radialDensity:number}}  r in a₀; radialDensity in 0..1 (relative |R|²)
 */
export function sampleRadius(n, l, zeff = 1, rand = Math.random) {
    const rhoMax = 4 * n + 40;
    const key = `${n}:${l}`;
    if (!radialEnvelopes.has(key)) {
        let peak = 0, densityPeak = 0;
        for (let i = 0; i <= 400; i++) {
            const rho = i * rhoMax / 400;
            const density = radialDensity(n, l, rho);
            peak = Math.max(peak, rho * rho * density);
            densityPeak = Math.max(densityPeak, density);
        }
        radialEnvelopes.set(key, { probability: peak * 1.05, density: densityPeak });
    }
    const envelope = radialEnvelopes.get(key);
    for (;;) {
        const rho = rand() * rhoMax;
        const density = radialDensity(n, l, rho);
        if (rand() * envelope.probability < rho * rho * density) {
            return { r: rho * n / (2 * zeff), radialDensity: Math.min(1, density / envelope.density) };
        }
    }
}

// Extra angular sharpening for "Enhance orbital contrast" (by l).
const STYLIZED_POWER = [1, 3.5, 2.5, 2.0];

/**
 * Sample `count` points of orbital (n, l, m).
 * @param {object} [opts]
 * @param {number} [opts.zeff=1]      effective nuclear charge (sets size)
 * @param {number} [opts.scale=SCENE_PER_A0]  scene units per a₀
 * @param {boolean} [opts.complex]    complex (mₗ eigenstate) instead of real orbital
 * @param {boolean} [opts.stylized]   sharpen angular contrast (not physical)
 * @returns {Array<{x:number,y:number,z:number,density:number}>}  density: relative |ψ|²
 */
export function sampleOrbitalPositions(n, l, m, count, opts = {}) {
    const zeff = opts.zeff || 1, scale = opts.scale ?? SCENE_PER_A0;
    const complex = !!opts.complex, stylized = !!opts.stylized;
    const rand = opts.rand || Math.random;
    const maxA = maxAngular(l, m, complex);
    const power = stylized ? STYLIZED_POWER[l] || 1 : 1;
    const out = new Array(count);
    for (let i = 0; i < count; i++) {
        const { r, radialDensity: rd } = sampleRadius(n, l, zeff, rand);
        let x, y, z, a;
        for (;;) {
            const phi = rand() * 2 * Math.PI;
            const cosT = 2 * rand() - 1;
            const sinT = Math.sqrt(1 - cosT * cosT);
            x = sinT * Math.cos(phi); y = cosT; z = sinT * Math.sin(phi);
            a = l === 0 ? 1 : angularDensity(l, m, cosT, phi, complex) / maxA;
            if (l === 0 || rand() < a ** power) break;
        }
        const rs = r * scale;
        out[i] = { x: x * rs, y: y * rs, z: z * rs, density: rd * a };
    }
    return out;
}

// ============================================
//  ChemVerse — ChemForceField: a small teaching force field ("MMFF-lite").
//  Pure maths, no DOM. Classic script: defines window.ChemForceField in the
//  browser and module.exports in Node (tests/unit/forcefield.test.mjs).
//
//  E = Σ ½k_b(r − r₀)²                    bond stretch, r₀ from covalent radii + bond order
//    + Σ k_θ-terms on cos θ               angle bend, θ₀ from VSEPR (lone pairs included)
//    + Σ V/2·(1 ± cos nφ)                 torsions (sp³–sp³ threefold, π bonds twofold)
//    + Σ ε[(r_m/r)¹² − 2(r_m/r)⁶ + 1]     purely repulsive van der Waals (r < r_m), 1-4 halved
//  Units: Å and kJ/mol. Minimised with FIRE (Bitzek et al., PRL 97, 170201, 2006)
//  or steepest descent with an adaptive step.
// ============================================
/* global module */
(function (root) {
    'use strict';

    // Additive covalent radii (Å) for single, double and triple bonds:
    // P. Pyykkö & M. Atsumi, Chem. Eur. J. 15, 186 (2009); 15, 12770 (2009).
    const R1 = { 1: 0.32, 2: 0.46, 3: 1.33, 4: 1.02, 5: 0.85, 6: 0.75, 7: 0.71, 8: 0.63, 9: 0.64, 10: 0.67,
        11: 1.55, 12: 1.39, 13: 1.26, 14: 1.16, 15: 1.11, 16: 1.03, 17: 0.99, 18: 0.96, 19: 1.96, 20: 1.71,
        24: 1.22, 26: 1.16, 28: 1.10, 29: 1.12, 30: 1.18, 31: 1.24, 32: 1.21, 33: 1.21, 34: 1.16, 35: 1.14,
        36: 1.17, 50: 1.40, 51: 1.40, 52: 1.36, 53: 1.33, 54: 1.31 };
    const R2 = { 4: 0.90, 5: 0.78, 6: 0.67, 7: 0.60, 8: 0.57, 9: 0.59, 14: 1.07, 15: 1.02, 16: 0.94, 17: 0.95,
        28: 1.01, 32: 1.11, 33: 1.14, 34: 1.07, 35: 1.09, 53: 1.29, 54: 1.35 };
    const R3 = { 5: 0.73, 6: 0.60, 7: 0.54, 8: 0.53, 14: 1.02, 15: 0.94, 16: 0.95 };
    // Bondi van der Waals radii (Å), J. Phys. Chem. 68, 441 (1964).
    const VDW = { 1: 1.20, 3: 1.82, 5: 1.92, 6: 1.70, 7: 1.55, 8: 1.52, 9: 1.47, 14: 2.10, 15: 1.80, 16: 1.80,
        17: 1.75, 28: 1.63, 33: 1.85, 34: 1.90, 35: 1.85, 53: 1.98, 54: 2.16 };
    // Pauling electronegativities, for the polar-bond shortening below.
    const CHI = { 1: 2.20, 3: 0.98, 4: 1.57, 5: 2.04, 6: 2.55, 7: 3.04, 8: 3.44, 9: 3.98, 11: 0.93, 12: 1.31, 13: 1.61,
        14: 1.90, 15: 2.19, 16: 2.58, 17: 3.16, 19: 0.82, 20: 1.00, 28: 1.91, 33: 2.18, 34: 2.55, 35: 2.96, 53: 2.66, 54: 2.60 };
    const VALENCE = { 1: 1, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5, 8: 6, 9: 7, 14: 4, 15: 5, 16: 6, 17: 7, 33: 5, 34: 6, 35: 7, 53: 7, 54: 8 };

    const K = {
        bond: 2800,        // kJ mol⁻¹ Å⁻² per unit bond order (C–H ≈ 4.7 mdyn/Å)
        angle: 400,        // kJ mol⁻¹ rad⁻²
        torsionPi: 50,     // kJ/mol barrier for twisting a double / aromatic bond
        torsionConj: 15,   // single bond between two sp² centres
        torsionSp3: 12,    // ethane-like threefold barrier
        vdw: 1.0,          // kJ/mol
        lonePairShrink: 2.5, // degrees per lone pair (CH₄ 109.5° → NH₃ 107° → H₂O 104.5°)
    };

    const DEG = Math.PI / 180;
    const radius1 = z => R1[z] ?? 1.2;

    /**
     * Equilibrium bond length r₀ (Å) from additive covalent radii for this bond order, shortened
     * for very polar bonds (Schomaker–Stevenson idea): Δr = 0.2·max(0, Δχ − 1.4) Å.
     */
    function bondLength(z1, z2, order) {
        const dChi = Math.abs((CHI[z1] ?? 2.2) - (CHI[z2] ?? 2.2));
        return covalentLength(z1, z2, order) - 0.2 * Math.max(0, dChi - 1.4);
    }
    function covalentLength(z1, z2, order) {
        const o = order || 1;
        const r = (z, n) => {
            if (n >= 3) return R3[z] ?? radius1(z) * 0.81;
            if (n >= 2) return R2[z] ?? radius1(z) * 0.9;
            return radius1(z);
        };
        if (o >= 1 && o <= 3 && o % 1 !== 0) {
            const lo = Math.floor(o), hi = Math.ceil(o), t = o - lo;
            return (1 - t) * (r(z1, lo) + r(z2, lo)) + t * (r(z1, hi) + r(z2, hi));
        }
        if (o < 1) {
            // Fractional (e.g. 3-centre 2-electron) bonds: Pauling/UFF r = r₁ − 0.1332·(r_i + r_j)·ln(n).
            const s = radius1(z1) + radius1(z2);
            return s - 0.1332 * s * Math.log(o);
        }
        return r(z1, o) + r(z2, o);
    }

    const period = z => (z <= 2 ? 1 : z <= 10 ? 2 : z <= 18 ? 3 : z <= 36 ? 4 : 5);
    const isMetal = z => (z >= 21 && z <= 30) || (z >= 39 && z <= 48) || (z >= 72 && z <= 80);

    // ─── small vector helpers on flat arrays ───
    function sub(x, i, j) { return [x[3 * i] - x[3 * j], x[3 * i + 1] - x[3 * j + 1], x[3 * i + 2] - x[3 * j + 2]]; }
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = a => Math.hypot(a[0], a[1], a[2]);

    function toFlat(atoms) {
        const x = new Float64Array(atoms.length * 3);
        atoms.forEach((a, i) => { const p = a.pos || a; x[3 * i] = p[0]; x[3 * i + 1] = p[1]; x[3 * i + 2] = p[2]; });
        return x;
    }
    function fromFlat(x) {
        const out = [];
        for (let i = 0; i < x.length; i += 3) out.push([x[i], x[i + 1], x[i + 2]]);
        return out;
    }
    function angleAt(x, i, j, k) {
        const u = sub(x, i, j), w = sub(x, k, j);
        return Math.acos(Math.max(-1, Math.min(1, dot(u, w) / (norm(u) * norm(w))))) / DEG;
    }

    /**
     * Ideal angle θ₀ (degrees) for every ligand pair around one centre, from VSEPR.
     * Steric number SN = X + E. SN ≤ 4: one θ₀ (180/120/109.5) less 2.5° per lone pair,
     * or 92° for heavier hydrides with lone pairs (Drago's rule, e.g. H₂S, PH₃).
     * SN 5–7: axial/equatorial (or cis/trans) sites from the reference geometry.
     */
    function centreAngles(j, ligands, E, z, zs, ref) {
        const X = ligands.length, SN = X + E;
        const pairs = [];
        for (let a = 0; a < X; a++) for (let b = a + 1; b < X; b++) pairs.push([ligands[a], ligands[b]]);
        const shrink = K.lonePairShrink * E;
        if (SN <= 4) {
            let t0 = SN <= 2 ? 180 : SN === 3 ? 120 - shrink : 109.47 - shrink;
            if (E > 0 && period(z) >= 3 && ligands.every(l => zs[l] === 1)) t0 = 92;
            return pairs.map(([a, b]) => [a, b, t0]);
        }
        const refAngle = ([a, b]) => angleAt(ref, a, j, b);
        const trans = pairs.filter(p => refAngle(p) > (SN === 6 ? 135 : 150));
        const axial = new Set(trans.flat());
        const symmetricLP = E === 0 || (SN === 5 && E === 3) || (SN === 6 && E === 2);
        const dLP = symmetricLP ? 0 : K.lonePairShrink;
        return pairs.map(p => {
            const r = refAngle(p);
            let t0;
            if (trans.includes(p)) t0 = 180;
            else if (SN === 6) t0 = 90 - dLP;
            else if (axial.has(p[0]) || axial.has(p[1])) t0 = 90 - dLP;
            else if (SN === 5) t0 = 120 - dLP;
            else t0 = r < 108 ? 72 : 144; // SN 7: pentagonal ring
            return [p[0], p[1], t0];
        });
    }

    /**
     * Build the force-field model for a molecule {atoms:[{z,pos}], bonds:[[i,j,order]], lonePairs:[[i,n]]}.
     * The molecule's own coordinates are the reference used to assign axial/equatorial sites.
     */
    function build(mol) {
        const n = mol.atoms.length;
        const zs = mol.atoms.map(a => a.z);
        const ref = toFlat(mol.atoms);
        const nb = zs.map(() => []);
        const order = new Map();
        const key = (a, b) => (a < b ? a + ',' + b : b + ',' + a);
        const bonds = mol.bonds.map(([i, j, o]) => {
            nb[i].push(j); nb[j].push(i);
            order.set(key(i, j), o || 1);
            const ord = o || 1;
            return { i, j, order: ord, r0: bondLength(zs[i], zs[j], ord), k: K.bond * ord };
        });
        const bondOrderSum = i => nb[i].reduce((s, j) => s + order.get(key(i, j)), 0);
        // Lone pairs: from the data when given, else (valence − Σ bond orders)/2.
        const E = zs.map(() => 0);
        if (Array.isArray(mol.lonePairs)) mol.lonePairs.forEach(([i, c]) => { E[i] += c; });
        else zs.forEach((z, i) => { if (VALENCE[z] && z !== 1) E[i] = Math.max(0, Math.floor((VALENCE[z] - bondOrderSum(i)) / 2 + 0.25)); });
        // Conjugated N (amides, anilines): the lone pair sits in a p orbital, so the centre is sp².
        const hasPi = i => nb[i].some(j => order.get(key(i, j)) >= 1.5);
        const effE = zs.map((z, i) => (z === 7 && E[i] === 1 && nb[i].length === 3 && !hasPi(i) && nb[i].some(hasPi) ? 0 : E[i]));
        const hybrid = zs.map((z, i) => nb[i].length + effE[i]); // steric number

        const angles = [];
        nb.forEach((ligs, j) => {
            if (ligs.length < 2) return;
            const z = zs[j];
            let list;
            if (z === 1 || (VALENCE[z] === undefined && !isMetal(z))) {
                // Bridging H and unknown centres: keep the reference angle.
                list = [];
                for (let a = 0; a < ligs.length; a++) for (let b = a + 1; b < ligs.length; b++) list.push([ligs[a], ligs[b], angleAt(ref, ligs[a], j, ligs[b])]);
            } else {
                list = centreAngles(j, ligs, isMetal(z) ? 0 : effE[j], z, zs, ref);
            }
            for (const [i, k, t0] of list) {
                if (nb[i].includes(k)) continue; // three-membered ring: the bonds already fix it
                const linear = t0 > 179.5;
                const s = Math.sin(t0 * DEG);
                angles.push({ i, j, k, theta0: t0, linear, c0: Math.cos(t0 * DEG),
                    K: linear ? K.angle : K.angle / (2 * s * s) });
            }
        });

        // Torsions about central bonds j–k.
        const torsions = [];
        bonds.forEach(({ i: j, j: k, order: o }) => {
            if (nb[j].length < 2 || nb[k].length < 2) return;
            if (hybrid[j] === 2 || hybrid[k] === 2) return; // linear centre: dihedral undefined
            let n, sign, V;
            const sp2j = hybrid[j] === 3, sp2k = hybrid[k] === 3;
            if (o >= 1.5 && sp2j && sp2k) { n = 2; sign = -1; V = K.torsionPi; }
            else if (sp2j && sp2k) { n = 2; sign = -1; V = K.torsionConj; }
            else if (hybrid[j] === 4 && hybrid[k] === 4 && !isMetal(zs[j]) && !isMetal(zs[k])) { n = 3; sign = 1; V = K.torsionSp3; }
            else return;
            const list = [];
            for (const i of nb[j]) if (i !== k) for (const l of nb[k]) if (l !== j && l !== i) list.push([i, j, k, l]);
            list.forEach(([a, b, c, d]) => torsions.push({ i: a, j: b, k: c, l: d, n, sign, V: V / list.length }));
        });

        // Non-bonded repulsion for atoms ≥ 3 bonds apart (1-4 pairs halved).
        const dist = zs.map((_, s) => {
            const d = new Array(n).fill(Infinity); d[s] = 0;
            const q = [s];
            while (q.length) { const a = q.shift(); if (d[a] >= 3) continue; for (const b of nb[a]) if (d[b] === Infinity) { d[b] = d[a] + 1; q.push(b); } }
            return d;
        });
        const pairs = [];
        for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
            if (dist[a][b] < 3) continue;
            pairs.push({ i: a, j: b, rm: 0.9 * ((VDW[zs[a]] ?? 1.8) + (VDW[zs[b]] ?? 1.8)), eps: K.vdw * (dist[a][b] === 3 ? 0.5 : 1) });
        }
        return { n, z: zs, bonds, angles, torsions, pairs, lonePairs: E, steric: hybrid };
    }

    function addG(g, i, s, v) { g[3 * i] += s * v[0]; g[3 * i + 1] += s * v[1]; g[3 * i + 2] += s * v[2]; }

    /** Energy terms (kJ/mol); fills gradient g (dE/dx) when given. */
    function evaluate(model, x, g) {
        if (g) g.fill(0);
        let eb = 0, ea = 0, et = 0, ev = 0;
        for (const b of model.bonds) {
            const d = sub(x, b.j, b.i), r = norm(d) || 1e-9, dr = r - b.r0;
            eb += 0.5 * b.k * dr * dr;
            if (g) { const f = b.k * dr / r; addG(g, b.j, f, d); addG(g, b.i, -f, d); }
        }
        for (const a of model.angles) {
            const u = sub(x, a.i, a.j), w = sub(x, a.k, a.j);
            const lu = norm(u) || 1e-9, lw = norm(w) || 1e-9;
            const c = Math.max(-1, Math.min(1, dot(u, w) / (lu * lw)));
            let dEdc;
            if (a.linear) { ea += a.K * (1 + c); dEdc = a.K; }
            else { const dc = c - a.c0; ea += a.K * dc * dc; dEdc = 2 * a.K * dc; }
            if (g) {
                const gi = [w[0] / (lu * lw) - c * u[0] / (lu * lu), w[1] / (lu * lw) - c * u[1] / (lu * lu), w[2] / (lu * lw) - c * u[2] / (lu * lu)];
                const gk = [u[0] / (lu * lw) - c * w[0] / (lw * lw), u[1] / (lu * lw) - c * w[1] / (lw * lw), u[2] / (lu * lw) - c * w[2] / (lw * lw)];
                addG(g, a.i, dEdc, gi); addG(g, a.k, dEdc, gk);
                addG(g, a.j, -dEdc, [gi[0] + gk[0], gi[1] + gk[1], gi[2] + gk[2]]);
            }
        }
        for (const t of model.torsions) {
            const b1 = sub(x, t.j, t.i), b2 = sub(x, t.k, t.j), b3 = sub(x, t.l, t.k);
            const m = cross(b1, b2), nn = cross(b2, b3);
            const mm = dot(m, m), nn2 = dot(nn, nn), lb2 = norm(b2);
            if (mm < 1e-8 || nn2 < 1e-8) continue;
            const phi = Math.atan2(lb2 * dot(b1, nn), dot(m, nn));
            et += 0.5 * t.V * (1 + t.sign * Math.cos(t.n * phi));
            if (g) {
                const dEdphi = -0.5 * t.V * t.sign * t.n * Math.sin(t.n * phi);
                const fi = m.map(v => -lb2 * v / mm), fl = nn.map(v => lb2 * v / nn2);
                const p = dot(b1, b2) / (lb2 * lb2), q = dot(b3, b2) / (lb2 * lb2);
                const fj = [0, 1, 2].map(c => q * fl[c] - (1 + p) * fi[c]);
                const fk = [0, 1, 2].map(c => p * fi[c] - (1 + q) * fl[c]);
                addG(g, t.i, dEdphi, fi); addG(g, t.j, dEdphi, fj); addG(g, t.k, dEdphi, fk); addG(g, t.l, dEdphi, fl);
            }
        }
        for (const p of model.pairs) {
            const d = sub(x, p.j, p.i), r = norm(d);
            if (r >= p.rm) continue;
            const s6 = Math.pow(p.rm / Math.max(r, 0.3), 6), s12 = s6 * s6;
            ev += p.eps * (s12 - 2 * s6 + 1);
            if (g) { const f = 12 * p.eps * (s6 - s12) / (r * r); addG(g, p.j, f, d); addG(g, p.i, -f, d); }
        }
        return { total: eb + ea + et + ev, bond: eb, angle: ea, torsion: et, vdw: ev };
    }

    const energy = (model, x) => evaluate(model, x, null);
    function maxForce(g) {
        let m = 0;
        for (let i = 0; i < g.length; i += 3) m = Math.max(m, Math.hypot(g[i], g[i + 1], g[i + 2]));
        return m;
    }

    /**
     * Step-wise minimiser for animation. step(k) runs k iterations and returns the state
     * { energy, terms, maxForce, steps, converged }. method: 'fire' (default) or 'sd'.
     */
    function createMinimizer(model, x0, opts) {
        const o = Object.assign({ method: 'fire', fmax: 0.05, maxSteps: 6000, dt: 0.004, dtMax: 0.012, maxMove: 0.05 }, opts || {});
        const x = Float64Array.from(x0);
        const N = x.length, g = new Float64Array(N), vel = new Float64Array(N);
        let terms = evaluate(model, x, g), steps = 0, fm = maxForce(g);
        let dt = o.dt, alpha = 0.1, nPos = 0, sdStep = 0.02;
        const state = () => ({ energy: terms.total, terms, maxForce: fm, steps, converged: fm < o.fmax, done: fm < o.fmax || steps >= o.maxSteps });
        function fireStep() {
            // P = F·v with F = −g
            let P = 0, vn = 0, fn = 0;
            for (let i = 0; i < N; i++) { P -= g[i] * vel[i]; vn += vel[i] * vel[i]; fn += g[i] * g[i]; }
            vn = Math.sqrt(vn); fn = Math.sqrt(fn) || 1e-12;
            if (P > 0) {
                for (let i = 0; i < N; i++) vel[i] = (1 - alpha) * vel[i] - alpha * vn * g[i] / fn;
                if (++nPos > 5) { dt = Math.min(dt * 1.1, o.dtMax); alpha *= 0.99; }
            } else {
                vel.fill(0); nPos = 0; dt *= 0.5; alpha = 0.1;
            }
            let big = 0;
            for (let i = 0; i < N; i++) { vel[i] -= dt * g[i]; big = Math.max(big, Math.abs(vel[i] * dt)); }
            const scale = big > o.maxMove ? o.maxMove / big : 1;
            for (let i = 0; i < N; i++) x[i] += vel[i] * dt * scale;
            terms = evaluate(model, x, g);
        }
        function sdStepOnce() {
            const gm = maxForce(g) || 1e-12;
            const old = Float64Array.from(x), oldE = terms.total, oldG = Float64Array.from(g);
            for (let i = 0; i < N; i++) x[i] -= sdStep * g[i] / gm;
            terms = evaluate(model, x, g);
            if (terms.total < oldE) sdStep = Math.min(sdStep * 1.2, 0.1);
            else { x.set(old); g.set(oldG); terms = evaluate(model, x, null); sdStep *= 0.5; }
        }
        return {
            x,
            state,
            step(k) {
                for (let s = 0; s < (k || 1); s++) {
                    if (fm < o.fmax || steps >= o.maxSteps) break;
                    if (o.method === 'sd') sdStepOnce(); else fireStep();
                    steps++;
                    fm = maxForce(g);
                }
                return state();
            },
        };
    }

    /** Minimise to convergence; returns { x, energy, terms, maxForce, steps, converged }. */
    function minimize(model, x0, opts) {
        const m = createMinimizer(model, x0, opts);
        let s = m.state();
        while (!s.done) s = m.step(200);
        return Object.assign({ x: m.x }, s);
    }

    /** Seeded random displacement of every atom by up to `amp` Å (mulberry32). */
    function perturb(x0, amp, seed) {
        let a = (seed >>> 0) || 1;
        const rnd = () => {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const x = Float64Array.from(x0);
        for (let i = 0; i < x.length; i += 3) {
            let d;
            do { d = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]; } while (norm(d) > 1);
            x[i] += amp * d[0]; x[i + 1] += amp * d[1]; x[i + 2] += amp * d[2];
        }
        return x;
    }

    /** RMS differences of bond lengths (Å) and bond angles (°) between two coordinate sets. */
    function compare(model, xa, xb) {
        let sb = 0, sa = 0;
        for (const b of model.bonds) { const d = norm(sub(xa, b.i, b.j)) - norm(sub(xb, b.i, b.j)); sb += d * d; }
        for (const a of model.angles) { const d = angleAt(xa, a.i, a.j, a.k) - angleAt(xb, a.i, a.j, a.k); sa += d * d; }
        return { bondRMS: Math.sqrt(sb / Math.max(1, model.bonds.length)), angleRMS: Math.sqrt(sa / Math.max(1, model.angles.length)) };
    }

    const api = { build, energy, evaluate, createMinimizer, minimize, perturb, compare, bondLength, angleAt, toFlat, fromFlat, constants: K };
    root.ChemForceField = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

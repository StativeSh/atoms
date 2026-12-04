// ChemVerse — Crystal Structure Viewer
//
// Every number on this page is computed from the geometry of the lattice and
// the material's measured lattice constant:
//   • atoms per cell Z  = Σ (share of each site inside the cell)
//   • coordination №    = count of neighbours at the nearest-neighbour distance
//   • a(r) relation     = from that nearest-neighbour distance (spheres touch)
//   • packing fraction  = Z · (4/3)πr³ / V_cell
//   • density           = Z · M / (N_A · V_cell)
//   • XRD peaks         = Bragg's law with d_hkl and the structure factor
(function () {
    'use strict';

    const CV = window.ChemVerse;
    const NA = 6.02214076e23;        // mol⁻¹ (exact, SI 2019)
    const LAMBDA_CU_KA = 154.06;     // pm, Cu Kα1 (1.540598 Å)
    const SQ3 = Math.sqrt(3);
    const IDEAL_CA = Math.sqrt(8 / 3); // ideal hcp c/a
    const EPS = 1e-6;

    // ─── Structures ───
    // basis: fractional coordinates in the conventional cell, sp = species key.
    // packing: the textbook figure, kept only as a cross-check of the computed
    // APF (tests/unit/tool-parity.test.mjs reads it); the page shows the computed value.
    const FCC_T = [[0, 0, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.5, 0.5, 0]];
    const shift = (list, d) => list.map(f => f.map((v, i) => v + d[i]));
    const metalBasis = list => list.map(f => ({ f, sp: 'M' }));
    const ionBasis = (cat, an) => cat.map(f => ({ f, sp: 'C' })).concat(an.map(f => ({ f, sp: 'A' })));

    const STRUCTURES = [
        {
            id: 'sc', name: 'Simple Cubic (SC)', lattice: 'Cubic, primitive', cell: 'cubic', kind: 'metal', packing: '52.4%',
            basis: metalBasis([[0, 0, 0]]), relation: 'a = 2r', absence: 'every (hkl) reflects',
            notes: 'Atoms sit only at the corners and touch along the cube edge. Only α-polonium crystallises this way.'
        },
        {
            id: 'bcc', name: 'Body-Centered Cubic (BCC)', lattice: 'Cubic, body-centred', cell: 'cubic', kind: 'metal', packing: '68.0%',
            basis: metalBasis([[0, 0, 0], [0.5, 0.5, 0.5]]), relation: 'a = 4r/√3', absence: 'only h + k + l even reflects',
            notes: 'Corner atoms plus one at the centre. They touch along the body diagonal (4r = √3a), so it is not close-packed.'
        },
        {
            id: 'fcc', name: 'Face-Centered Cubic (FCC / CCP)', lattice: 'Cubic, face-centred', cell: 'cubic', kind: 'metal', packing: '74.0%',
            basis: metalBasis(FCC_T), relation: 'a = 2√2 r', absence: 'h, k, l all odd or all even',
            notes: 'Corner atoms plus one on each face. They touch along the face diagonal (4r = √2a). ABCABC close packing.'
        },
        {
            id: 'hcp', name: 'Hexagonal Close-Packed (HCP)', lattice: 'Hexagonal', cell: 'hex', kind: 'metal', packing: '74.0%',
            basis: metalBasis([[0, 0, 0], [1 / 3, 2 / 3, 0.5]]), relation: 'a = 2r, c = √(8/3)·a', absence: 'absent when l odd and h + 2k = 3n',
            notes: 'Ideal ABAB stacking, c/a ≈ 1.633. The cell drawn is the hexagonal prism (3 primitive cells).'
        },
        {
            id: 'diamond', name: 'Diamond Cubic', lattice: 'Cubic, FCC + 2-atom basis', cell: 'cubic', kind: 'metal', packing: '34.0%',
            basis: metalBasis(FCC_T.concat(shift(FCC_T, [0.25, 0.25, 0.25]))), relation: 'a = 8r/√3', absence: 'FCC rule, and all-even needs h + k + l = 4n',
            notes: 'An FCC lattice with atoms in half of the tetrahedral holes. Each atom bonds tetrahedrally to 4 others.'
        },
        {
            id: 'nacl', name: 'Rock salt (NaCl)', lattice: 'Two interpenetrating FCC', cell: 'cubic', kind: 'ionic',
            basis: ionBasis(FCC_T, shift(FCC_T, [0.5, 0, 0])), relation: 'a = 2(r₊ + r₋)', absence: 'FCC rule (all odd or all even)',
            notes: 'Anions in FCC positions, cations filling every octahedral hole. Each ion has 6 neighbours of the other kind.'
        },
        {
            id: 'cscl', name: 'Caesium chloride (CsCl)', lattice: 'Primitive cubic, 2-ion basis', cell: 'cubic', kind: 'ionic',
            basis: ionBasis([[0.5, 0.5, 0.5]], [[0, 0, 0]]), relation: 'a = 2(r₊ + r₋)/√3', absence: 'every (hkl) reflects',
            notes: 'Anions at the corners, one cation in the cubic hole at the centre. Not body-centred: the two sites hold different ions.'
        },
        {
            id: 'zns', name: 'Zinc blende (ZnS)', lattice: 'FCC, cations in ½ of T-holes', cell: 'cubic', kind: 'ionic',
            basis: ionBasis(shift(FCC_T, [0.25, 0.25, 0.25]), FCC_T), relation: 'a = 4(r₊ + r₋)/√3', absence: 'FCC rule (all odd or all even)',
            notes: 'Anions in FCC positions, cations in half the tetrahedral holes. Same geometry as diamond with two kinds of atom.'
        },
        {
            id: 'caf2', name: 'Fluorite (CaF₂)', lattice: 'FCC, anions in all T-holes', cell: 'cubic', kind: 'ionic',
            basis: ionBasis(FCC_T, shift(FCC_T, [0.25, 0.25, 0.25]).concat(shift(FCC_T, [0.75, 0.75, 0.75]))),
            relation: 'a = 4(r₊ + r₋)/√3', absence: 'FCC rule (all odd or all even)',
            notes: 'Cations in FCC positions, anions in all 8 tetrahedral holes: 8:4 coordination for the 1:2 formula.'
        }
    ];
    const BY_ID = Object.fromEntries(STRUCTURES.map(s => [s.id, s]));

    // ─── Materials ───
    // a, c: room-temperature lattice constants (pm). rho: measured density (g/cm³).
    // Sources: CRC Handbook of Chemistry and Physics, "Crystal structures and lattice
    // parameters of allotropes of the elements" and "Physical constants of inorganic
    // compounds"; Kittel, Introduction to Solid State Physics, 8th ed., ch. 1.
    // Ionic radii (pm): Shannon, Acta Cryst. A32, 751 (1976), six-coordinate values.
    const MATERIALS = {
        sc: [{ id: 'Po', name: 'Polonium (α-Po)', M: 209, a: 335.9, rho: 9.196 }],
        bcc: [
            { id: 'Fe', name: 'Iron (α-Fe)', M: 55.845, a: 286.65, rho: 7.874 },
            { id: 'Li', name: 'Lithium', M: 6.94, a: 351.0, rho: 0.534 },
            { id: 'Na', name: 'Sodium', M: 22.990, a: 429.06, rho: 0.968 },
            { id: 'K', name: 'Potassium', M: 39.098, a: 532.8, rho: 0.862 },
            { id: 'V', name: 'Vanadium', M: 50.942, a: 302.4, rho: 6.11 },
            { id: 'Cr', name: 'Chromium', M: 51.996, a: 288.46, rho: 7.19 },
            { id: 'Mo', name: 'Molybdenum', M: 95.95, a: 314.7, rho: 10.28 },
            { id: 'W', name: 'Tungsten', M: 183.84, a: 316.52, rho: 19.25 }
        ],
        fcc: [
            { id: 'Cu', name: 'Copper', M: 63.546, a: 361.49, rho: 8.96 },
            { id: 'Al', name: 'Aluminium', M: 26.982, a: 404.95, rho: 2.70 },
            { id: 'Ca', name: 'Calcium', M: 40.078, a: 558.8, rho: 1.526 },
            { id: 'Ni', name: 'Nickel', M: 58.693, a: 352.4, rho: 8.908 },
            { id: 'Ag', name: 'Silver', M: 107.87, a: 408.53, rho: 10.49 },
            { id: 'Pt', name: 'Platinum', M: 195.08, a: 392.42, rho: 21.45 },
            { id: 'Au', name: 'Gold', M: 196.97, a: 407.82, rho: 19.30 },
            { id: 'Pb', name: 'Lead', M: 207.2, a: 495.08, rho: 11.34 }
        ],
        hcp: [
            { id: 'Mg', name: 'Magnesium', M: 24.305, a: 320.94, c: 521.05, rho: 1.738 },
            { id: 'Ti', name: 'Titanium (α-Ti)', M: 47.867, a: 295.08, c: 468.55, rho: 4.506 },
            { id: 'Co', name: 'Cobalt (α-Co)', M: 58.933, a: 250.71, c: 406.95, rho: 8.90 },
            { id: 'Zn', name: 'Zinc', M: 65.38, a: 266.49, c: 494.68, rho: 7.134 }
        ],
        diamond: [
            { id: 'C', name: 'Diamond (C)', M: 12.011, a: 356.71, rho: 3.515 },
            { id: 'Si', name: 'Silicon', M: 28.086, a: 543.10, rho: 2.329 },
            { id: 'Ge', name: 'Germanium', M: 72.63, a: 565.75, rho: 5.323 }
        ],
        nacl: [
            { id: 'NaCl', name: 'NaCl', M: 58.443, a: 564.02, rho: 2.165, cat: ['Na⁺', 11, 1, 102], an: ['Cl⁻', 17, -1, 181] },
            { id: 'KCl', name: 'KCl', M: 74.551, a: 629.29, rho: 1.988, cat: ['K⁺', 19, 1, 138], an: ['Cl⁻', 17, -1, 181] },
            { id: 'MgO', name: 'MgO', M: 40.304, a: 421.2, rho: 3.58, cat: ['Mg²⁺', 12, 2, 72], an: ['O²⁻', 8, -2, 140] },
            { id: 'LiF', name: 'LiF', M: 25.939, a: 402.7, rho: 2.635, cat: ['Li⁺', 3, 1, 76], an: ['F⁻', 9, -1, 133] }
        ],
        cscl: [
            { id: 'CsCl', name: 'CsCl', M: 168.36, a: 412.3, rho: 3.988, cat: ['Cs⁺', 55, 1, 167], an: ['Cl⁻', 17, -1, 181] },
            { id: 'CsI', name: 'CsI', M: 259.81, a: 456.7, rho: 4.51, cat: ['Cs⁺', 55, 1, 167], an: ['I⁻', 53, -1, 220] }
        ],
        zns: [
            { id: 'ZnS', name: 'ZnS (sphalerite)', M: 97.47, a: 540.9, rho: 4.09, cat: ['Zn²⁺', 30, 2, 74], an: ['S²⁻', 16, -2, 184] },
            { id: 'CuCl', name: 'CuCl', M: 98.999, a: 541.6, rho: 4.14, cat: ['Cu⁺', 29, 1, 77], an: ['Cl⁻', 17, -1, 181] }
        ],
        caf2: [
            { id: 'CaF2', name: 'CaF₂', M: 78.075, a: 546.26, rho: 3.18, cat: ['Ca²⁺', 20, 2, 100], an: ['F⁻', 9, -1, 133] },
            { id: 'SrF2', name: 'SrF₂', M: 125.62, a: 579.96, rho: 4.24, cat: ['Sr²⁺', 38, 2, 118], an: ['F⁻', 9, -1, 133] }
        ]
    };

    // ─── Geometry (pure) ───
    const HEX_A1 = [1, 0], HEX_A2 = [-0.5, SQ3 / 2];
    const near = (x, y) => Math.abs(x - y) < EPS;

    /** Cartesian position (units of a) of fractional f in the structure's cell. */
    function toCart(s, f, ca) {
        if (s.cell === 'hex') {
            return [f[0] * HEX_A1[0] + f[1] * HEX_A2[0], f[0] * HEX_A1[1] + f[1] * HEX_A2[1], f[2] * ca];
        }
        return f.slice();
    }

    /** Hexagon (circumradius 1, vertex at 0°): number of edges the point lies on, or -1 if outside. */
    function hexEdges(x, y) {
        let on = 0;
        for (let k = 0; k < 6; k++) {
            const t = Math.PI / 6 + k * Math.PI / 3;
            const v = x * Math.cos(t) + y * Math.sin(t) - SQ3 / 2;
            if (v > EPS) return -1;
            if (v > -EPS) on++;
        }
        return on;
    }

    /**
     * Sites drawn in the conventional cell with their share of the cell.
     * @returns {Array<{p:number[], sp:string, w:number, site:string}>}  p in units of a
     */
    function cellSites(s, ca) {
        const out = [];
        const seen = new Set();
        const add = (p, sp, w, site) => {
            const key = p.map(v => Math.round(v * 1e4)).join(',');
            if (seen.has(key)) return;
            seen.add(key);
            out.push({ p, sp, w, site });
        };
        if (s.cell === 'cubic') {
            for (const b of s.basis) {
                for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
                    const f = [b.f[0] + i, b.f[1] + j, b.f[2] + k];
                    if (f.some(v => v < -EPS || v > 1 + EPS)) continue;
                    const nb = f.filter(v => near(v, 0) || near(v, 1)).length;
                    add(f, b.sp, Math.pow(0.5, nb), ['interior', 'face', 'edge', 'corner'][nb]);
                }
            }
        } else {
            for (const b of s.basis) {
                for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -1; k <= 1; k++) {
                    const p = toCart(s, [b.f[0] + i, b.f[1] + j, b.f[2] + k], ca);
                    const zf = p[2] / ca;
                    if (zf < -EPS || zf > 1 + EPS) continue;
                    const edges = hexEdges(p[0], p[1]);
                    if (edges < 0) continue;
                    const zEnd = near(zf, 0) || near(zf, 1);
                    const wXY = edges === 0 ? 1 : edges === 1 ? 0.5 : 1 / 3;
                    const w = wXY * (zEnd ? 0.5 : 1);
                    const site = edges >= 2 ? 'corner' : edges === 1 ? 'edge' : zEnd ? 'face' : 'interior';
                    add(p, b.sp, w, site);
                }
            }
        }
        return out;
    }

    function cellVolume(s, ca) { return s.cell === 'hex' ? 3 * SQ3 / 2 * ca : 1; } // units of a³

    /** Coordination of the first site of species `sp` (to the other species when `unlike`). */
    function coordination(s, ca, sp, unlike) {
        const origin = s.basis.find(b => b.sp === sp);
        const o = toCart(s, origin.f, ca);
        const dists = [];
        for (const b of s.basis) {
            if (unlike ? b.sp === sp : false) continue;
            for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
                const p = toCart(s, [b.f[0] + i, b.f[1] + j, b.f[2] + k], ca);
                const d = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
                if (d > EPS) dists.push(d);
            }
        }
        const dmin = Math.min(...dists);
        return { cn: dists.filter(d => d < dmin * (1 + 1e-3)).length, dnn: dmin };
    }

    /** Predicted cation coordination from the radius-ratio rule. */
    function radiusRatioCN(ratio) {
        if (ratio < 0.155) return { cn: 2, geom: 'linear', range: '< 0.155' };
        if (ratio < 0.225) return { cn: 3, geom: 'trigonal', range: '0.155–0.225' };
        if (ratio < 0.414) return { cn: 4, geom: 'tetrahedral', range: '0.225–0.414' };
        if (ratio < 0.732) return { cn: 6, geom: 'octahedral', range: '0.414–0.732' };
        if (ratio < 1) return { cn: 8, geom: 'cubic', range: '0.732–1' };
        return { cn: 12, geom: 'cuboctahedral', range: '≥ 1' };
    }

    /** Everything the panel shows, from the structure and material alone. */
    function analyse(s, m) {
        const ideal = s.cell === 'hex' ? IDEAL_CA : 1;
        const caReal = s.cell === 'hex' ? m.c / m.a : 1;
        const sites = cellSites(s, ideal);
        const Z = {};
        sites.forEach(t => { Z[t.sp] = (Z[t.sp] || 0) + t.w; });
        const groups = {};
        sites.forEach(t => {
            const key = t.sp + '|' + t.w.toFixed(4);
            groups[key] = groups[key] || { sp: t.sp, w: t.w, n: 0 };
            groups[key].n++;
        });
        const V = cellVolume(s, ideal);
        const Vreal = cellVolume(s, caReal) * Math.pow(m.a, 3);        // pm³
        const out = { s, m, sites, groups: Object.values(groups), V, caReal, ideal };
        if (s.kind === 'metal') {
            const c = coordination(s, ideal, 'M', false);
            out.Z = Z.M;
            out.cn = c.cn;
            out.dnn = c.dnn;                         // a units
            out.aPerR = 2 / c.dnn;                    // a = (2/dnn)·r
            out.apf = out.Z * (4 / 3) * Math.PI * Math.pow(c.dnn / 2, 3) / V;
            out.r = m.a * c.dnn / 2;                  // pm (metallic radius)
            if (s.cell === 'hex') {
                // Real c/a: radius from the basal contact a = 2r; APF changes with c/a.
                out.apfReal = out.Z * (4 / 3) * Math.PI * Math.pow(m.a / 2, 3) / Vreal;
                out.r = m.a / 2;
            }
            out.formulaUnits = out.Z;
        } else {
            const cc = coordination(s, ideal, 'C', true);
            const ca = coordination(s, ideal, 'A', true);
            const rc = m.cat[3], ra = m.an[3];
            out.Zc = Z.C; out.Za = Z.A;
            out.formulaUnits = Math.min(Z.C, Z.A); // one formula unit holds the minority ion once (CaF₂: 4 Ca, 8 F)
            out.cn = cc.cn; out.cnAnion = ca.cn;
            out.dnn = cc.dnn;
            out.aPerR = 1 / cc.dnn;                   // a = (r₊ + r₋)/dnn
            out.ratio = rc / ra;
            out.rule = radiusRatioCN(out.ratio);
            out.aPred = (rc + ra) / cc.dnn;
            out.rhoPred = out.formulaUnits * m.M / (NA * Math.pow(out.aPred, 3) * 1e-30);
            out.apf = (Z.C * Math.pow(rc, 3) + Z.A * Math.pow(ra, 3)) * (4 / 3) * Math.PI / Math.pow(m.a, 3);
            out.Z = out.formulaUnits;
        }
        out.Vpm3 = Vreal;
        out.rho = out.formulaUnits * m.M / (NA * Vreal * 1e-30);     // g/cm³
        out.rhoErr = (out.rho - m.rho) / m.rho;
        return out;
    }

    // ─── Diffraction (pure) ───
    function familyKey(s, h, k, l) {
        if (s.cell === 'hex') {
            return [Math.abs(h), Math.abs(k), Math.abs(h + k)].sort((x, y) => y - x).join('') + '·' + Math.abs(l);
        }
        return [Math.abs(h), Math.abs(k), Math.abs(l)].sort((x, y) => y - x).join('');
    }

    function dSpacing(s, m, h, k, l) {
        if (s.cell === 'hex') {
            const inv = 4 / 3 * (h * h + h * k + k * k) / (m.a * m.a) + l * l / (m.c * m.c);
            return 1 / Math.sqrt(inv);
        }
        return m.a / Math.sqrt(h * h + k * k + l * l);
    }

    /** |F|² with scattering factors ≈ electron count (constant with angle). */
    function structureFactor2(s, m, h, k, l) {
        let re = 0, im = 0;
        for (const b of s.basis) {
            const f = s.kind === 'ionic' ? (b.sp === 'C' ? m.cat[1] - m.cat[2] : m.an[1] - m.an[2]) : 1;
            const ph = 2 * Math.PI * (h * b.f[0] + k * b.f[1] + l * b.f[2]);
            re += f * Math.cos(ph); im += f * Math.sin(ph);
        }
        return re * re + im * im;
    }

    function allowed(s, m, h, k, l) {
        const total = s.basis.reduce((acc, b) => acc + (s.kind === 'ionic'
            ? (b.sp === 'C' ? m.cat[1] - m.cat[2] : m.an[1] - m.an[2]) : 1), 0);
        return structureFactor2(s, m, h, k, l) > 1e-6 * total * total;
    }

    /** Predicted powder pattern up to 2θ = maxTwoTheta. */
    function xrdPeaks(s, m, lambda, maxTwoTheta) {
        lambda = lambda || LAMBDA_CU_KA;
        maxTwoTheta = maxTwoTheta || 120;
        const N = 8, byD = new Map();
        for (let h = -N; h <= N; h++) for (let k = -N; k <= N; k++) for (let l = -N; l <= N; l++) {
            if (!h && !k && !l) continue;
            const d = dSpacing(s, m, h, k, l);
            const sinT = lambda / (2 * d);
            if (sinT >= 1) continue;
            const theta = Math.asin(sinT);
            const tt = 2 * theta * 180 / Math.PI;
            if (tt > maxTwoTheta) continue;
            const F2 = structureFactor2(s, m, h, k, l);
            if (!allowed(s, m, h, k, l)) continue;
            const key = d.toFixed(3);
            let pk = byD.get(key);
            if (!pk) { pk = { d, twoTheta: tt, theta, mult: 0, sumF2: 0, families: new Map() }; byD.set(key, pk); }
            pk.mult++;
            pk.sumF2 += F2;
            const fk = familyKey(s, h, k, l);
            const cur = pk.families.get(fk);
            const cand = [h, k, l];
            const good = h >= 0 && k >= 0 && l >= 0 && (s.cell === 'hex' ? h >= k : h >= k && k >= l);
            if (!cur || (good && !cur.good)) pk.families.set(fk, { hkl: cand, good });
        }
        const peaks = Array.from(byD.values()).map(pk => {
            const t = pk.theta;
            const lp = (1 + Math.pow(Math.cos(2 * t), 2)) / (Math.pow(Math.sin(t), 2) * Math.cos(t));
            const fams = Array.from(pk.families.values()).map(f => f.hkl);
            fams.sort((A, B) => (B[0] * B[0] + B[1] * B[1] + B[2] * B[2]) - (A[0] * A[0] + A[1] * A[1] + A[2] * A[2]) || B[0] - A[0]);
            return { d: pk.d, twoTheta: pk.twoTheta, mult: pk.mult, I: pk.sumF2 * lp, hkl: fams[0], label: fams.map(hklText).join(' / ') };
        }).sort((A, B) => A.twoTheta - B.twoTheta);
        const max = Math.max(...peaks.map(p => p.I), 1e-12);
        peaks.forEach(p => { p.I = 100 * p.I / max; });
        return peaks.filter(p => p.I >= 0.5);   // weaker lines would be lost in background
    }

    function hklText(hkl) {
        const big = hkl.some(v => Math.abs(v) > 9);
        return '(' + hkl.map(v => v < 0 ? '−' + (-v) : String(v)).join(big ? ',' : '') + ')';
    }

    /** Polygon where plane h·x + k·y + l·z = n cuts the unit cube [0,1]³ (fractional). */
    function planePolygon(h, k, l, n) {
        const C = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
        const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
        const val = p => h * p[0] + k * p[1] + l * p[2] - n;
        const pts = [];
        const push = p => { if (!pts.some(q => q.every((v, i) => near(v, p[i])))) pts.push(p); };
        for (const [i, j] of E) {
            const a = C[i], b = C[j], va = val(a), vb = val(b);
            if (Math.abs(va) < EPS) push(a);
            if (Math.abs(vb) < EPS) push(b);
            if (va * vb < -EPS * EPS) {
                const t = va / (va - vb);
                push(a.map((v, q) => v + (b[q] - v) * t));
            }
        }
        if (pts.length < 3) return null;
        const cen = [0, 1, 2].map(q => pts.reduce((acc, p) => acc + p[q], 0) / pts.length);
        const nrm = [h, k, l];
        const ref = Math.abs(h) < 0.9 * Math.hypot(h, k, l) ? [1, 0, 0] : [0, 1, 0];
        const u = cross(nrm, ref), v = cross(nrm, u);
        pts.sort((A, B) => {
            const a = A.map((x, q) => x - cen[q]), b = B.map((x, q) => x - cen[q]);
            return Math.atan2(dot(a, v), dot(a, u)) - Math.atan2(dot(b, v), dot(b, u));
        });
        return pts;
    }
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

    // Pure API (used by tests and the investigation host).
    const CrystalModel = { STRUCTURES, MATERIALS, NA, LAMBDA_CU_KA, analyse, xrdPeaks, dSpacing, allowed, planePolygon, radiusRatioCN, cellSites };

    // ─── Page ───
    const fmt = (x, sig, o) => CV.fmt.num(x, sig, o);
    const $ = id => document.getElementById(id);
    const canvas = $('crys-canvas');
    const xrdCanvas = $('xrd-canvas');

    const DEFAULTS = { s: 'bcc', m: '', h: 1, k: 1, l: 0, plane: true, size: 0.4 };
    const init = CV.state.read(DEFAULTS);
    // Hand-off links (periodic table: crystal.html?structure=bcc) use the long name.
    const linkParams = new URLSearchParams(location.search);
    const linked = (linkParams.get('structure') || '').trim().toLowerCase();
    if (linked && BY_ID[linked] && !linkParams.has('s')) { init.s = linked; init.m = linkParams.get('material') || ''; }
    let active = BY_ID[init.s] || BY_ID.bcc;
    let material = MATERIALS[active.id].find(x => x.id === init.m) || MATERIALS[active.id][0];
    let hkl = [init.h, init.k, init.l].map(v => Math.max(0, Math.min(6, Math.round(v) || 0)));
    let showPlane = init.plane;
    let atomSize = Math.max(0.2, Math.min(1, init.size));
    let model = null, peaks = [];
    let rotX = 0.35, rotY = -0.55, zoom = 1.2;
    const listeners = {};

    function emit(evt) { (listeners[evt] || []).forEach(cb => { try { cb(snapshot()); } catch (_) { /* host callback */ } }); }

    // Controls
    const autoRotateCb = $('auto-rotate');
    const zoomSlider = $('zoom-slider');
    const sizeSlider = $('size-slider');
    const materialSel = $('material-select');
    const millerInputs = ['miller-h', 'miller-k', 'miller-l'].map($);
    const showPlaneCb = $('show-plane');
    autoRotateCb.checked = !CV.prefs.reducedMotion();
    sizeSlider.value = atomSize;
    showPlaneCb.checked = showPlane;
    millerInputs.forEach((el, i) => { el.value = hkl[i]; });

    // Structure buttons
    const buttons = new Map();
    STRUCTURES.forEach(s => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'crys-btn';
        btn.append(s.name);
        const sub = document.createElement('span');
        sub.className = 'crys-sub';
        sub.textContent = s.lattice;
        btn.append(sub);
        btn.addEventListener('click', () => selectStructure(s.id));
        buttons.set(s.id, btn);
        $(s.kind === 'ionic' ? 'crys-list-ionic' : 'crys-list').append(btn);
    });

    function fillMaterials() {
        materialSel.replaceChildren();
        MATERIALS[active.id].forEach(x => {
            const o = document.createElement('option');
            o.value = x.id;
            o.textContent = x.name + ' · a = ' + x.a + ' pm';
            materialSel.append(o);
        });
        materialSel.value = material.id;
    }

    function selectStructure(id, matId) {
        const s = BY_ID[id];
        if (!s) return;
        active = s;
        material = MATERIALS[id].find(x => x.id === matId) || MATERIALS[id][0];
        fillMaterials();
        update();
    }

    materialSel.addEventListener('change', () => {
        material = MATERIALS[active.id].find(x => x.id === materialSel.value) || material;
        update();
    });
    millerInputs.forEach((el, i) => el.addEventListener('input', () => {
        const v = parseInt(el.value, 10);
        if (!isFinite(v)) return;
        hkl[i] = Math.max(0, Math.min(6, v));
        update();
    }));
    showPlaneCb.addEventListener('change', () => { showPlane = showPlaneCb.checked; update(); });
    sizeSlider.addEventListener('input', () => { atomSize = parseFloat(sizeSlider.value); update(); });
    zoomSlider.addEventListener('input', () => { zoom = parseFloat(zoomSlider.value); render.invalidate(); });
    ['show-bonds', 'show-labels', 'show-cell'].forEach(id => $(id).addEventListener('change', () => render.invalidate()));
    autoRotateCb.addEventListener('change', syncRotation);

    function syncRotation() {
        if (autoRotateCb.checked) render.start(); else { render.stop(); render.invalidate(); }
    }

    // ─── Info panel ───
    function text(id, value) { const el = $(id); if (el.textContent !== value) el.textContent = value; }
    const pct = x => fmt(100 * x, 3) + '%';
    const W = { 1: '1', 0.5: '½', 0.25: '¼', 0.125: '⅛' };
    const wText = w => W[w] || (near(w, 1 / 6) ? '⅙' : near(w, 1 / 3) ? '⅓' : fmt(w, 3));

    function updateInfo() {
        const s = active, m = material, A = model;
        buttons.forEach((b, id) => { b.classList.toggle('active', id === s.id); b.setAttribute('aria-pressed', String(id === s.id)); });
        text('crys-name', s.name);
        text('crys-lattice', s.lattice + ' · ' + m.name);
        const ionic = s.kind === 'ionic';
        text('crys-coord', ionic ? A.cn + ' : ' + A.cnAnion : String(A.cn));
        // Z breakdown
        const parts = (sp) => A.groups.filter(g => g.sp === sp).sort((a, b) => a.w - b.w)
            .map(g => g.n + ' × ' + wText(g.w)).join(' + ');
        if (ionic) {
            text('crys-atoms-label', 'Formula units / cell (Z)');
            text('crys-atoms', String(Math.round(A.Z)));
            text('crys-atoms-sum', m.cat[0] + ': ' + parts('C') + ' = ' + fmt(A.Zc, 3, { trim: true }) + ' · ' + m.an[0] + ': ' + parts('A') + ' = ' + fmt(A.Za, 3, { trim: true }));
        } else {
            text('crys-atoms-label', 'Atoms / unit cell (Z)');
            text('crys-atoms', String(Math.round(A.Z)));
            text('crys-atoms-sum', parts('M') + ' = ' + fmt(A.Z, 3, { trim: true }));
        }
        text('crys-relation', s.relation);
        if (ionic) {
            text('crys-radius', 'Contact r₊ + r₋ = ' + fmt(A.dnn, 4) + 'a. From radii ' + m.cat[3] + ' + ' + m.an[3] + ' pm: a = ' + fmt(A.aPred, 4) + ' pm (measured ' + m.a + ' pm)');
            text('crys-packing-label', 'Ion packing fraction');
            text('crys-packing', pct(A.apf));
            text('crys-packing-sub', 'Z₊·(4/3)πr₊³ + Z₋·(4/3)πr₋³ over a³, measured a');
        } else {
            const hex = s.cell === 'hex';
            text('crys-radius', 'a = ' + fmt(A.aPerR, 4) + ' r · ' + m.name + ': a = ' + m.a + ' pm' +
                (hex ? ', c = ' + m.c + ' pm' : '') + ' → r = ' + fmt(A.r, 4) + ' pm');
            text('crys-packing-label', 'Atomic packing fraction');
            text('crys-packing', pct(A.apf));
            text('crys-packing-sub', hex
                ? 'Ideal c/a = 1.633. ' + m.id + ' has c/a = ' + fmt(A.caReal, 4) + ', APF = ' + pct(A.apfReal)
                : 'Z · (4/3)πr³ / a³ = ' + Math.round(A.Z) + ' × (4/3)π(' + fmt(A.dnn / 2, 4) + 'a)³ / a³');
        }
        text('crys-density', fmt(A.rho, 4) + ' g/cm³');
        const vText = s.cell === 'hex' ? '(3√3/2)a²c' : 'a³';
        text('crys-density-sub', Math.round(A.Z) + ' × ' + m.M + ' g/mol ÷ (N_A × ' + vText + ' = ' + fmt(A.Vpm3 * 1e-30, 4) + ' cm³). Measured ' +
            m.rho + ' g/cm³ (' + (A.rhoErr >= 0 ? '+' : '−') + Math.abs(100 * A.rhoErr).toFixed(2) + '%)');
        const ratioCard = $('card-ratio');
        ratioCard.hidden = !ionic;
        if (ionic) {
            const ok = A.rule.cn === A.cn;
            text('crys-ratio', 'r₊/r₋ = ' + m.cat[3] + '/' + m.an[3] + ' = ' + fmt(A.ratio, 3));
            text('crys-ratio-sub', 'Range ' + A.rule.range + ' predicts CN ' + A.rule.cn + ' (' + A.rule.geom + '). Observed CN ' + A.cn +
                (ok ? ' — rule holds.' : ' — rule fails: ' + (A.ratio > 0.732 ? 'the ratio is near the boundary and ions are not hard spheres.' : 'covalent bonding favours lower coordination.')));
            $('crys-ratio-sub').classList.toggle('bad', !ok);
        }
        const others = MATERIALS[s.id].map(x => x.name).join(', ');
        text('crys-examples', others);
        text('crys-notes', s.notes);
    }

    // ─── Miller / XRD readouts ───
    function millerInfo() {
        const [h, k, l] = hkl;
        if (!h && !k && !l) return { ok: false };
        const d = dSpacing(active, material, h, k, l);
        const sinT = LAMBDA_CU_KA / (2 * d);
        return { ok: true, d, twoTheta: sinT < 1 ? 2 * Math.asin(sinT) * 180 / Math.PI : NaN, allowed: allowed(active, material, h, k, l) };
    }

    function updateMiller() {
        const mi = millerInfo();
        const out = $('miller-readout');
        if (!mi.ok) { out.textContent = '(000) is not a plane. Set at least one index.'; return mi; }
        const name = hklText(hkl);
        let msg = name + ': d = ' + fmt(mi.d, 4) + ' pm';
        msg += isFinite(mi.twoTheta) ? ', 2θ = ' + mi.twoTheta.toFixed(2) + '°' : ', beyond Cu Kα reach (λ > 2d)';
        const listed = peaks.some(p => sameHkl(p.hkl));
        msg += mi.allowed ? (listed || !isFinite(mi.twoTheta) || mi.twoTheta > 120 ? '. Reflection allowed.' : '. Allowed, but too weak to see: the two ions scatter almost exactly out of phase.') : '. No peak: the structure factor F(hkl) = 0 (' + active.absence + ').';
        if (active.cell === 'hex') msg += ' Planes are drawn for cubic cells only.';
        out.textContent = msg;
        return mi;
    }

    function updateTable() {
        const tbody = $('xrd-table').tBodies[0];
        tbody.replaceChildren();
        peaks.slice(0, 10).forEach((p, i) => {
            const tr = document.createElement('tr');
            const th = document.createElement('th');
            th.scope = 'row';
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'hkl-btn';
            b.textContent = p.label;
            b.dataset.peak = String(i);
            b.setAttribute('aria-label', 'Show plane ' + p.label);
            if (sameHkl(p.hkl)) { tr.classList.add('sel'); b.setAttribute('aria-current', 'true'); }
            b.addEventListener('click', () => selectPeak(i));
            th.append(b);
            tr.append(th);
            [fmt(p.d, 4), p.twoTheta.toFixed(2), fmt(p.I, 2, { trim: true })].forEach(v => {
                const td = document.createElement('td');
                td.textContent = v;
                tr.append(td);
            });
            tbody.append(tr);
        });
        text('xrd-note', active.absence);
    }

    function sameHkl(x) {
        if (!x) return false;
        const fk = familyKey(active, x[0], x[1], x[2]);
        return fk === familyKey(active, hkl[0], hkl[1], hkl[2]);
    }

    function selectPeak(i) {
        const p = peaks[i];
        if (!p) return;
        hkl = p.hkl.map(v => Math.abs(v));
        millerInputs.forEach((el, q) => { el.value = hkl[q]; });
        showPlane = true;
        showPlaneCb.checked = true;
        update();
    }

    // ─── Main update ───
    function update() {
        model = analyse(active, material);
        peaks = xrdPeaks(active, material);
        updateInfo();
        const mi = updateMiller();
        updateTable();
        $('miller-controls').classList.toggle('is-hex', active.cell === 'hex');
        $('size-val').textContent = Math.round(atomSize * 100) + '%';
        buildLegend();
        CV.state.write({ s: active.id, m: material.id, h: hkl[0], k: hkl[1], l: hkl[2], plane: showPlane, size: atomSize },
            { defaults: Object.assign({}, DEFAULTS, { m: MATERIALS[active.id][0].id }) });
        canvasA11y.update(summaryText(mi));
        xrdA11y.update('Predicted reflections for ' + material.name + ': ' +
            peaks.slice(0, 6).map(p => p.label + ' at ' + p.twoTheta.toFixed(1) + '°').join(', ') + '.');
        render.invalidate();
        drawXrd();
        emit('change');
    }

    function summaryText(mi) {
        const A = model;
        let t = active.name + ', ' + material.name + '. Coordination ' + (active.kind === 'ionic' ? A.cn + ':' + A.cnAnion : A.cn) +
            ', Z = ' + Math.round(A.Z) + ', packing ' + pct(A.apf) + ', density ' + fmt(A.rho, 4) + ' g/cm³ (measured ' + material.rho + ').';
        if (showPlane && mi.ok && active.cell === 'cubic') t += ' Showing plane ' + hklText(hkl) + ', d = ' + fmt(mi.d, 4) + ' pm.';
        return t;
    }

    // ─── Colours ───
    function colours() {
        const P = CV.palette;
        return {
            corner: P.get('data-amber'), face: P.get('data-red'), edge: P.get('data-teal'), interior: P.get('data-blue'),
            C: P.get('data-violet'), A: P.get('data-green'), ink: P.ink, muted: P.muted, mutedStrong: P.get('muted-strong'),
            accent: P.accent, ground: P.ground, card: P.card
        };
    }
    const SITE_NAME = { corner: 'Corner', face: 'Face', edge: 'Edge', interior: 'Interior' };

    function colourOf(site, col) { return active.kind === 'ionic' ? col[site.sp] : col[site.site]; }

    function buildLegend() {
        const col = colours();
        const ul = $('crys-legend');
        ul.replaceChildren();
        const items = [];
        if (active.kind === 'ionic') {
            items.push([col.C, material.cat[0] + ' (r = ' + material.cat[3] + ' pm)'], [col.A, material.an[0] + ' (r = ' + material.an[3] + ' pm)']);
        } else {
            const seen = new Set(model.sites.map(t => t.site));
            ['corner', 'edge', 'face', 'interior'].filter(k => seen.has(k)).forEach(k => {
                const g = model.groups.find(gg => model.sites.some(t => t.site === k && near(t.w, gg.w)));
                items.push([col[k], SITE_NAME[k] + ' (shares ' + wText(g ? g.w : 1) + ')']);
            });
        }
        if (showPlane && active.cell === 'cubic' && millerInfo().ok) items.push([col.accent, 'Plane ' + hklText(hkl)]);
        items.forEach(([c, label]) => {
            const li = document.createElement('li');
            const sw = document.createElement('span');
            sw.className = 'swatch';
            sw.style.background = c;
            li.append(sw, label);
            ul.append(li);
        });
    }

    // ─── 3D view ───
    const render = CV.canvas.loop(dt => {
        if (render.animating) {
            if (!autoRotateCb.checked) { draw(); return false; }
            rotY += dt * 0.35;
        }
        draw();
        return autoRotateCb.checked;
    });

    const view = CV.canvas.setup(canvas, { aspect: 700 / 550, onResize: () => render.invalidate() });
    const canvasA11y = CV.canvas.a11y(canvas, {
        role: 'application', summaryEl: '#crys-summary',
        label: 'Rotatable unit cell. Arrow keys rotate, plus and minus zoom.'
    });

    function toDraw(p) {
        // p in units of a → drawing units (cube spans −1..1; hex prism radius 1, c vertical)
        if (active.cell === 'hex') return [p[0], -(p[2] - model.ideal / 2), p[1]];
        return [2 * p[0] - 1, -(2 * p[1] - 1), 2 * p[2] - 1];
    }
    function unitsPerA() { return active.cell === 'hex' ? 1 : 2; }

    function project(v) {
        const [x, y, z] = v;
        const rx = x * Math.cos(rotY) - z * Math.sin(rotY);
        let rz = x * Math.sin(rotY) + z * Math.cos(rotY);
        const ry = y * Math.cos(rotX) - rz * Math.sin(rotX);
        rz = y * Math.sin(rotX) + rz * Math.cos(rotX);
        const scale = Math.min(view.width, view.height) * 0.2 * zoom;
        return { x: view.width / 2 + rx * scale, y: view.height / 2 + ry * scale, z: rz, scale };
    }

    function cellEdges() {
        if (active.cell === 'hex') {
            const out = [];
            const h = model.ideal;
            const v = k => [Math.cos(k * Math.PI / 3), Math.sin(k * Math.PI / 3)];
            for (let k = 0; k < 6; k++) {
                const a = v(k), b = v((k + 1) % 6);
                out.push([[a[0], a[1], 0], [b[0], b[1], 0]], [[a[0], a[1], h], [b[0], b[1], h]], [[a[0], a[1], 0], [a[0], a[1], h]]);
            }
            return out;
        }
        const C = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
        return [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].map(([i, j]) => [C[i], C[j]]);
    }

    function sphereRadiusA(site) {
        if (active.kind === 'ionic') return (site.sp === 'C' ? material.cat[3] : material.an[3]) / material.a;
        return model.dnn / 2;
    }

    function draw() {
        const ctx = view.ctx, w = view.width, h = view.height;
        const col = colours();
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = col.ground;
        ctx.fillRect(0, 0, w, h);

        const showBonds = $('show-bonds').checked;
        const showLabels = $('show-labels').checked;
        const showCell = $('show-cell').checked;
        const upa = unitsPerA();

        if (showCell) {
            ctx.strokeStyle = CV.palette.alpha(col.accent, 0.45);
            ctx.lineWidth = 1.2;
            ctx.setLineDash([5, 5]);
            cellEdges().forEach(([a, b]) => {
                const p1 = project(toDraw(a)), p2 = project(toDraw(b));
                ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
            });
            ctx.setLineDash([]);
        }

        const pts = model.sites.map(t => {
            const pr = project(toDraw(t.p));
            return Object.assign({}, t, { px: pr.x, py: pr.y, pz: pr.z, rad: sphereRadiusA(t) * upa * pr.scale * atomSize });
        });

        if (showBonds) {
            ctx.strokeStyle = CV.palette.alpha(col.muted, 0.5);
            ctx.lineWidth = Math.max(1, 2 * zoom);
            const lim = model.dnn * 1.001;
            ctx.beginPath();
            for (let i = 0; i < model.sites.length; i++) {
                for (let j = i + 1; j < model.sites.length; j++) {
                    const a = model.sites[i], b = model.sites[j];
                    if (active.kind === 'ionic' && a.sp === b.sp) continue;
                    const d = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]);
                    if (d < lim) { ctx.moveTo(pts[i].px, pts[i].py); ctx.lineTo(pts[j].px, pts[j].py); }
                }
            }
            ctx.stroke();
        }

        // Miller planes (drawn at their depth among the atoms)
        const layers = [];
        if (showPlane && active.cell === 'cubic' && (hkl[0] || hkl[1] || hkl[2])) {
            const [H, K, L] = hkl;
            for (let n = 0; n <= H + K + L; n++) {
                const poly = planePolygon(H, K, L, n);
                if (!poly) continue;
                const proj = poly.map(p => project(toDraw(p)));
                layers.push({ z: proj.reduce((a, p) => a + p.z, 0) / proj.length, poly: proj, main: n === 1 });
            }
        }

        const items = pts.map(p => ({ z: p.pz, atom: p })).concat(layers.map(l => ({ z: l.z, plane: l })));
        items.sort((a, b) => a.z - b.z);
        items.forEach(it => {
            if (it.plane) {
                const L = it.plane;
                ctx.beginPath();
                L.poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
                ctx.closePath();
                ctx.fillStyle = CV.palette.alpha(col.accent, L.main ? 0.24 : 0.12);
                ctx.fill();
                ctx.strokeStyle = CV.palette.alpha(col.accent, L.main ? 0.9 : 0.5);
                ctx.lineWidth = L.main ? 1.6 : 1;
                ctx.stroke();
                return;
            }
            const p = it.atom;
            const r = Math.max(2, p.rad * (1 - p.pz * 0.06));
            const base = colourOf(p, col);
            const grd = ctx.createRadialGradient(p.px - r * 0.3, p.py - r * 0.3, r * 0.1, p.px, p.py, r);
            grd.addColorStop(0, '#ffffff');
            grd.addColorStop(0.35, base);
            grd.addColorStop(1, shade(base, 0.62));
            ctx.beginPath();
            ctx.arc(p.px, p.py, r, 0, Math.PI * 2);
            ctx.fillStyle = grd;
            ctx.fill();
            if (showLabels) {
                ctx.fillStyle = col.mutedStrong;
                ctx.font = CV.palette.font(12, 500);
                ctx.textAlign = 'center';
                const lbl = active.kind === 'ionic' ? (p.sp === 'C' ? material.cat[0] : material.an[0]) : SITE_NAME[p.site];
                ctx.fillText(lbl, p.px, p.py - r - 6);
            }
        });
    }

    function shade(hex, k) {
        const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
        if (!m) return hex;
        const n = parseInt(m[1], 16);
        const r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k);
        return 'rgb(' + r + ',' + g + ',' + b + ')';
    }

    // Pointer: drag rotates, wheel / pinch zooms
    const pointers = new Map();
    let pinchDist = 0;
    function setZoom(z) {
        zoom = Math.max(0.5, Math.min(3, z));
        zoomSlider.value = zoom;
        render.invalidate();
    }
    function stopAuto() {
        if (autoRotateCb.checked) { autoRotateCb.checked = false; syncRotation(); }
    }
    canvas.addEventListener('pointerdown', e => {
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 2) {
            const [a, b] = Array.from(pointers.values());
            pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        }
        stopAuto();
    });
    canvas.addEventListener('pointermove', e => {
        const prev = pointers.get(e.pointerId);
        if (!prev) return;
        const cur = { x: e.clientX, y: e.clientY };
        pointers.set(e.pointerId, cur);
        if (pointers.size === 2) {
            const [a, b] = Array.from(pointers.values());
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (pinchDist > 0) setZoom(zoom * d / pinchDist);
            pinchDist = d;
            return;
        }
        rotY += (cur.x - prev.x) * 0.01;
        rotX += (cur.y - prev.y) * 0.01;
        render.invalidate();
    });
    const endPointer = e => { pointers.delete(e.pointerId); if (pointers.size < 2) pinchDist = 0; };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('wheel', e => { e.preventDefault(); setZoom(zoom - e.deltaY * 0.002); }, { passive: false });

    // Keyboard on the focused canvas
    canvas.addEventListener('keydown', e => {
        const step = e.shiftKey ? 0.3 : 0.1;
        const map = {
            ArrowLeft: () => { rotY -= step; }, ArrowRight: () => { rotY += step; },
            ArrowUp: () => { rotX -= step; }, ArrowDown: () => { rotX += step; },
            Home: () => { rotX = 0.35; rotY = -0.55; }
        };
        const fn = map[e.key];
        if (!fn) return;
        e.preventDefault();
        stopAuto();
        fn();
        render.invalidate();
    });
    CV.shortcuts.register('+', 'Zoom in on the unit cell', () => setZoom(zoom + 0.1));
    CV.shortcuts.register('=', 'Zoom in on the unit cell', () => setZoom(zoom + 0.1));
    CV.shortcuts.register('-', 'Zoom out', () => setZoom(zoom - 0.1));
    CV.shortcuts.register('r', 'Toggle auto-rotate', () => { autoRotateCb.checked = !autoRotateCb.checked; syncRotation(); });
    CV.shortcuts.register('l', 'Toggle atom labels', () => { const c = $('show-labels'); c.checked = !c.checked; render.invalidate(); });
    CV.shortcuts.register('p', 'Toggle the Miller plane', () => { showPlaneCb.checked = !showPlaneCb.checked; showPlane = showPlaneCb.checked; update(); });

    // ─── XRD chart ───
    let xrdMap = null, xrdReady = false;
    const XMIN = 10, XMAX = 120;
    const xrdView = CV.canvas.setup(xrdCanvas, { aspect: 700 / 260, onResize: () => { if (xrdReady) drawXrd(); } });
    xrdReady = true;
    const xrdA11y = CV.canvas.a11y(xrdCanvas, {
        role: 'application', summaryEl: '#xrd-summary',
        label: 'Predicted powder X-ray diffraction pattern. Left and right arrows step through peaks; click a peak to show its plane.'
    });

    function drawXrd() {
        const ctx = xrdView.ctx, w = xrdView.width, h = xrdView.height;
        if (!w || !peaks) return;
        const col = colours();
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = col.card;
        ctx.fillRect(0, 0, w, h);
        const box = { x: 52, y: 26, w: w - 68, h: h - 26 - 46 };
        xrdMap = CV.chart.axes(ctx, box, { xRange: [XMIN, XMAX], yRange: [0, 110], xLabel: '2θ (degrees)', yLabel: 'I (rel.)', ticks: { x: 6, y: 3 } });
        if (!peaks.length) { CV.chart.placeholder(ctx, box, 'No reflections in range'); return; }
        const labelled = [];
        peaks.forEach(p => {
            const x = xrdMap.x(p.twoTheta), sel = sameHkl(p.hkl);
            ctx.strokeStyle = sel ? col.accent : col.ink;
            ctx.lineWidth = sel ? 3 : 1.6;
            ctx.beginPath();
            ctx.moveTo(x, xrdMap.y(0));
            ctx.lineTo(x, xrdMap.y(Math.max(p.I, 0.8)));
            ctx.stroke();
            if ((p.I >= 6 || sel) && !labelled.some(lx => Math.abs(lx - x) < 30)) {
                labelled.push(x);
                ctx.fillStyle = sel ? CV.palette.get('text-blue') : col.mutedStrong;
                ctx.font = CV.palette.font(11, sel ? 600 : 500, 'mono');
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.fillText(p.hkl.map(Math.abs).join(''), x, xrdMap.y(Math.max(p.I, 0.8)) - 3);
            }
        });
    }

    function peakIndexAt(px) {
        if (!xrdMap) return -1;
        let best = -1, bd = 14;
        peaks.forEach((p, i) => { const d = Math.abs(xrdMap.x(p.twoTheta) - px); if (d < bd) { bd = d; best = i; } });
        return best;
    }
    xrdCanvas.addEventListener('pointerdown', e => {
        const i = peakIndexAt(xrdView.toLocal(e).x);
        if (i >= 0) selectPeak(i);
    });
    xrdCanvas.addEventListener('keydown', e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const cur = peaks.findIndex(p => sameHkl(p.hkl));
        const next = cur < 0 ? 0 : Math.max(0, Math.min(peaks.length - 1, cur + (e.key === 'ArrowRight' ? 1 : -1)));
        selectPeak(next);
    });

    // ─── Explain ───
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#card-packing', 'Packing fraction', '<p>The fraction of the cell volume filled by hard spheres: Z · (4/3)πr³ / V<sub>cell</sub>. It is computed from where the spheres touch, so it does not depend on the element.</p>');
        ChemExplain.register('#card-coord', 'Coordination number', '<p>How many nearest neighbours touch each atom (for ions: neighbours of the opposite charge, cation : anion). Counted from the lattice geometry.</p>');
        ChemExplain.register('#card-density', 'Density from the unit cell', '<p>ρ = ZM / (N<sub>A</sub>V<sub>cell</sub>). Z particles of molar mass M sit in one cell of volume a³ (cubic). With a in pm, 1 pm³ = 10<sup>−30</sup> cm³.</p>');
        ChemExplain.register('#card-ratio', 'Radius-ratio rule', '<p>Treat ions as hard spheres: the largest number of anions that can touch a cation without touching each other sets the cation’s coordination. It is a guide, not a law.</p>');
        ChemExplain.register('#miller-controls', 'Miller indices', '<p>(hkl) names a family of parallel planes cutting the cell axes at a/h, a/k, a/l. Their spacing in a cubic cell is d = a / √(h² + k² + l²).</p>');
        ChemExplain.register('#xrd-canvas', 'Bragg’s law', '<p>X-rays reflect strongly when nλ = 2d sin θ. Some (hkl) give no peak because the atoms in the cell scatter out of phase (systematic absences); this identifies the lattice type.</p>');
    }

    // ─── Investigation host ───
    function snapshot() {
        const A = model, mi = millerInfo();
        return {
            structure: active.id, material: material.id, a_pm: material.a, c_pm: material.c || null, M: material.M,
            Z: A.Z, cn: A.cn, apf: A.apf, r_pm: A.r || null, density: A.rho, densityExp: material.rho,
            h: hkl[0], k: hkl[1], l: hkl[2], d_hkl: mi.ok ? mi.d : null, twoTheta: mi.ok ? mi.twoTheta : null,
            radiusRatio: A.ratio || null, predictedCN: A.rule ? A.rule.cn : null
        };
    }
    window.CrystalModel = CrystalModel;
    window.ChemVerseHost = {
        tool: 'crystal',
        get(name) { const s = snapshot(); return name ? s[name] : s; },
        set(name, v) {
            if (name === 'structure' || name === 'lattice') { if (!BY_ID[String(v)]) return false; selectStructure(String(v)); }
            else if (name === 'material') {
                const sid = Object.keys(MATERIALS).find(k => MATERIALS[k].some(x => x.id === v));
                if (sid) selectStructure(sid, v);
            } else if (name === 'h' || name === 'k' || name === 'l') {
                const i = 'hkl'.indexOf(name);
                hkl[i] = Math.max(0, Math.min(6, Math.round(Number(v)) || 0));
                millerInputs[i].value = hkl[i];
                update();
            } else if (name === 'hideDensity') {
                $('card-density').hidden = !!v;
            } else return false;
            return true;
        },
        on(evt, cb) { (listeners[evt] = listeners[evt] || []).push(cb); return () => { listeners[evt] = listeners[evt].filter(f => f !== cb); }; }
    };

    // Init
    fillMaterials();
    update();
    CV.investigate({ exitHref: 'crystal.html' });
    syncRotation();
})();

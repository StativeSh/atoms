// ChemVerse — Organic Molecule Builder
// ═══════════════════════════════════════════════════════════════
//  OrganicChem — pure molecular-graph chemistry (no DOM).
//  SMILES in/out, 2D layout, ring + aromaticity perception, functional
//  groups, CIP priorities (R/S, E/Z), formula/DBE and an IUPAC namer for
//  acyclic and simple monocyclic molecules.
//
//  Molecule: { atoms: [{ el, h, charge, chiral? }], bonds: [{ a, b, order }] }
//  `h` = hydrogens on the atom. `chiral` ('@' | '@@') is the SMILES sense
//  for the neighbour order [heavy neighbours by ascending index…, H].
// ═══════════════════════════════════════════════════════════════
const OrganicChem = (function () {
    'use strict';

    const Z = { H: 1, B: 5, C: 6, N: 7, O: 8, F: 9, P: 15, S: 16, Cl: 17, Br: 35, I: 53 };
    // IUPAC 2021 abridged standard atomic weights
    const MASS = { H: 1.008, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998, P: 30.974, S: 32.06, Cl: 35.45, Br: 79.904, I: 126.904 };
    const VALENCES = { H: [1], B: [3], C: [4], N: [3], O: [2], F: [1], P: [3, 5], S: [2, 4, 6], Cl: [1], Br: [1], I: [1] };
    const HALO = { F: 'fluoro', Cl: 'chloro', Br: 'bromo', I: 'iodo' };

    function allowedValences(el, charge) {
        charge = charge || 0;
        const base = VALENCES[el] || [0];
        if (!charge) return base;
        if (el === 'C') return [3];
        if (el === 'N' || el === 'P') return charge > 0 ? [4] : [2];
        if (el === 'O' || el === 'S') return charge > 0 ? [3] : [1];
        if (el === 'B') return charge < 0 ? [4] : [2];
        if (HALO[el]) return charge < 0 ? [0] : [2];
        return base.map(v => Math.max(0, v - Math.abs(charge)));
    }
    function implicitH(el, charge, bondSum) {
        const v = allowedValences(el, charge).find(x => x >= bondSum);
        return v === undefined ? 0 : v - bondSum;
    }

    function neighbors(mol) {
        const nb = mol.atoms.map(() => []);
        mol.bonds.forEach((b, k) => {
            nb[b.a].push({ j: b.b, order: b.order, k });
            nb[b.b].push({ j: b.a, order: b.order, k });
        });
        return nb;
    }
    function permParity(from, to) {
        const arr = from.slice();
        let swaps = 0;
        for (let i = 0; i < arr.length; i++) {
            if (arr[i] === to[i]) continue;
            const j = arr.indexOf(to[i], i + 1);
            if (j < 0) return -1;
            [arr[i], arr[j]] = [arr[j], arr[i]];
            swaps++;
        }
        return swaps % 2;
    }
    const flip = s => (s === '@' ? '@@' : '@');
    const numSort = (a, b) => a - b;

    function components(mol, nb) {
        const comp = new Array(mol.atoms.length).fill(-1);
        let c = 0;
        for (let s = 0; s < mol.atoms.length; s++) {
            if (comp[s] >= 0) continue;
            const stack = [s];
            comp[s] = c;
            while (stack.length) {
                const u = stack.pop();
                for (const e of nb[u]) if (comp[e.j] < 0) { comp[e.j] = c; stack.push(e.j); }
            }
            c++;
        }
        return { comp, count: c };
    }

    // ─────────────────────────── rings ───────────────────────────
    // Smallest cycle through each bond, then a linearly independent subset
    // (GF(2) over bonds) of size E − V + C: an SSSR for ordinary molecules.
    function findRings(mol, nb) {
        const n = mol.atoms.length, found = [], seen = new Set();
        mol.bonds.forEach((bond, k) => {
            const prev = new Array(n).fill(-1);
            prev[bond.a] = bond.a;
            const q = [bond.a];
            while (q.length && prev[bond.b] < 0) {
                const u = q.shift();
                for (const e of nb[u]) {
                    if (e.k === k || prev[e.j] >= 0) continue;
                    prev[e.j] = u;
                    q.push(e.j);
                }
            }
            if (prev[bond.b] < 0) return;
            const path = [bond.b];
            for (let u = bond.b; u !== bond.a;) { u = prev[u]; path.push(u); }
            const key = path.slice().sort(numSort).join(',');
            if (!seen.has(key)) { seen.add(key); found.push(path); }
        });
        found.sort((a, b) => a.length - b.length);
        const target = mol.bonds.length - n + components(mol, nb).count;
        const bondIndex = new Map();
        mol.bonds.forEach((b, k) => { bondIndex.set(b.a + '-' + b.b, k); bondIndex.set(b.b + '-' + b.a, k); });
        const basis = new Map(), rings = [];
        for (const ring of found) {
            if (rings.length >= target) break;
            let mask = 0n;
            ring.forEach((a, i) => { mask |= 1n << BigInt(bondIndex.get(a + '-' + ring[(i + 1) % ring.length])); });
            while (mask) {
                const lead = mask.toString(2).length;
                if (!basis.has(lead)) { basis.set(lead, mask); rings.push(ring); break; }
                mask ^= basis.get(lead);
            }
        }
        return rings;
    }

    // A ring is aromatic when every atom is sp2 (double bond into a ring, or a
    // lone pair on N/O/S) and the π count is 4n + 2 (Hückel).
    function perceiveAromatic(mol, nb, rings) {
        const inRing = new Set(rings.flat());
        const aromAtoms = new Set(), aromBonds = new Set(), aromRings = [];
        rings.forEach((ring, r) => {
            if (ring.length < 5 || ring.length > 7) return;
            let pi = 0;
            for (const a of ring) {
                const at = mol.atoms[a];
                if (nb[a].some(e => e.order === 3)) return;
                const dbl = nb[a].find(e => e.order === 2);
                if (dbl && inRing.has(dbl.j)) pi += 1;
                else if (dbl) return;
                else if ((at.el === 'N' || at.el === 'P') && nb[a].length + at.h === 3 && !at.charge) pi += 2;
                else if ((at.el === 'O' || at.el === 'S') && nb[a].length === 2 && !at.charge) pi += 2;
                else return;
            }
            if ((pi - 2) % 4 !== 0) return;
            aromRings.push(r);
            ring.forEach((a, i) => {
                aromAtoms.add(a);
                const b = ring[(i + 1) % ring.length];
                const e = nb[a].find(x => x.j === b);
                if (e) aromBonds.add(e.k);
            });
        });
        return { atoms: aromAtoms, bonds: aromBonds, rings: aromRings };
    }

    // ─────────────────────────── SMILES parser ───────────────────────────
    const ORGANIC = ['Cl', 'Br', 'B', 'C', 'N', 'O', 'P', 'S', 'F', 'I'];
    const AROMATIC = ['b', 'c', 'n', 'o', 'p', 's'];

    function parseSmiles(input) {
        const s = String(input || '').trim();
        if (!s) throw new Error('Enter a SMILES string.');
        if (s.length > 300) throw new Error('SMILES is too long for the builder (300 characters at most).');
        const atoms = [], bonds = [], rings = new Map(), branch = [];
        let i = 0, prev = null, pending = null;
        const fail = msg => { throw new Error(`${msg} (position ${i + 1}).`); };

        function addBond(a, b, ch) {
            if (a === b || bonds.some(x => (x.a === a && x.b === b) || (x.a === b && x.b === a))) fail('Duplicate bond');
            let order;
            if (ch === null) order = atoms[a].arom && atoms[b].arom ? 'arom' : 1;
            else order = { '-': 1, '=': 2, '#': 3, ':': 'arom', '/': 1, '\\': 1 }[ch];
            if (order === undefined) fail(`Bond "${ch}" is not supported`);
            bonds.push({ a, b, order, dir: ch === '/' || ch === '\\' ? ch : null });
        }
        function addAtom(atom) {
            atom.nbr = [];
            const idx = atoms.push(atom) - 1;
            if (prev !== null) {
                addBond(prev, idx, pending);
                atoms[prev].nbr.push(idx);
                atom.nbr.push(prev);
            } else if (pending !== null) fail('Bond with no atom before it');
            if (atom.bracket && atom.chiralRaw && atom.h > 0) atom.nbr.push('H');
            pending = null;
            prev = idx;
        }

        while (i < s.length) {
            const ch = s[i];
            if (ch === '(') {
                if (prev === null) fail('Branch with no atom before it');
                branch.push(prev); i++; continue;
            }
            if (ch === ')') {
                if (!branch.length) fail('Unmatched ")"');
                if (pending !== null) fail('Bond at end of branch');
                prev = branch.pop(); i++; continue;
            }
            if ('-=#:/\\'.includes(ch)) {
                if (pending !== null) fail('Two bond symbols in a row');
                pending = ch; i++; continue;
            }
            if (ch === '$') fail('Quadruple bonds are not supported');
            if (ch === '.') { prev = null; pending = null; i++; continue; }
            if (/[0-9%]/.test(ch)) {
                if (prev === null) fail('Ring-closure digit with no atom before it');
                let num;
                if (ch === '%') {
                    num = s.slice(i + 1, i + 3);
                    if (!/^\d\d$/.test(num)) fail('"%" must be followed by two digits');
                    i += 3;
                } else { num = ch; i++; }
                if (rings.has(num)) {
                    const open = rings.get(num);
                    rings.delete(num);
                    const bch = pending !== null ? pending : open.bond;
                    addBond(open.atom, prev, bch);
                    atoms[open.atom].nbr[open.slot] = prev;
                    atoms[prev].nbr.push(open.atom);
                } else {
                    rings.set(num, { atom: prev, bond: pending, slot: atoms[prev].nbr.length });
                    atoms[prev].nbr.push(null);
                }
                pending = null;
                continue;
            }
            if (ch === '[') {
                const m = /^\[(\d*)([A-Z][a-z]?|[a-z])(@@|@)?(H\d?)?([+-]{1,2}|[+-]\d)?(?::\d+)?\]/.exec(s.slice(i));
                if (!m) fail('Unreadable bracket atom');
                let sym = m[2], arom = false;
                if (AROMATIC.includes(sym)) { arom = true; sym = sym.toUpperCase(); }
                if (!(sym in Z)) fail(`Element "${m[2]}" is not supported`);
                let charge = 0;
                if (m[5]) {
                    const sign = m[5][0] === '+' ? 1 : -1;
                    charge = m[5].length === 2 && /\d/.test(m[5][1]) ? sign * Number(m[5][1]) : sign * m[5].length;
                }
                const h = m[4] ? (m[4].length > 1 ? Number(m[4][1]) : 1) : 0;
                addAtom({ el: sym, arom, charge, h, bracket: true, chiralRaw: m[3] || null });
                i += m[0].length;
                continue;
            }
            const two = s.slice(i, i + 2);
            if (two === 'Cl' || two === 'Br') { addAtom({ el: two, arom: false, charge: 0 }); i += 2; continue; }
            if (ORGANIC.includes(ch)) { addAtom({ el: ch, arom: false, charge: 0 }); i++; continue; }
            if (AROMATIC.includes(ch)) { addAtom({ el: ch.toUpperCase(), arom: true, charge: 0 }); i++; continue; }
            fail(`Unexpected "${ch}"`);
        }
        if (pending !== null) fail('Bond at end of SMILES');
        if (branch.length) fail('Unclosed "("');
        if (rings.size) throw new Error(`Ring bond ${[...rings.keys()][0]} is never closed.`);
        if (!atoms.length) throw new Error('No atoms found.');

        // Kekulé structure for aromatic bonds: match atoms that still need a π bond.
        const aromBonds = bonds.filter(b => b.order === 'arom');
        aromBonds.forEach(b => { if (!atoms[b.a].arom || !atoms[b.b].arom) b.order = 1; });
        const degree = atoms.map(() => 0), nonAromSum = atoms.map(() => 0), exoDouble = atoms.map(() => false);
        bonds.forEach(b => {
            degree[b.a]++; degree[b.b]++;
            if (b.order !== 'arom') {
                nonAromSum[b.a] += b.order; nonAromSum[b.b] += b.order;
                if (b.order === 2) { exoDouble[b.a] = true; exoDouble[b.b] = true; }
            }
        });
        const need = new Set();
        atoms.forEach((a, k) => {
            if (!a.arom || exoDouble[k]) return;
            const hx = a.bracket ? a.h : 0;
            if (a.el === 'C') { if (!a.charge) need.add(k); } else if (a.el === 'N' || a.el === 'P') {
                if (a.charge > 0) need.add(k);
                else if (!hx && degree[k] === 2 && !a.charge) need.add(k);
            } else if ((a.el === 'O' || a.el === 'S') && a.charge > 0) need.add(k);
            else if (a.el === 'B' && !a.charge && degree[k] === 2 && !hx) need.add(k);
        });
        const adj = new Map([...need].map(k => [k, []]));
        bonds.forEach((b, k) => {
            if (b.order === 'arom' && need.has(b.a) && need.has(b.b)) { adj.get(b.a).push([b.b, k]); adj.get(b.b).push([b.a, k]); }
        });
        const mate = new Map();
        let steps = 0;
        const solve = () => {
            if (++steps > 200000) return false;
            let best = null, opts = null;
            for (const a of need) {
                if (mate.has(a)) continue;
                const o = adj.get(a).filter(([b]) => !mate.has(b));
                if (!o.length) return false;
                if (!best || o.length < opts.length) { best = a; opts = o; }
            }
            if (best === null) return true;
            for (const [b, k] of opts) {
                mate.set(best, k); mate.set(b, k);
                if (solve()) return true;
                mate.delete(best); mate.delete(b);
            }
            return false;
        };
        if (!solve()) throw new Error('The aromatic ring cannot be given alternating single and double bonds. Check lowercase atoms, or write pyrrole-type N as [nH].');
        const doubles = new Set(mate.values());
        bonds.forEach((b, k) => { if (b.order === 'arom') b.order = doubles.has(k) ? 2 : 1; });

        const sum = atoms.map(() => 0);
        bonds.forEach(b => { sum[b.a] += b.order; sum[b.b] += b.order; });
        const mol = {
            atoms: atoms.map((a, k) => ({ el: a.el, charge: a.charge || 0, h: a.bracket ? a.h : implicitH(a.el, 0, sum[k]) })),
            bonds: bonds.map(b => ({ a: b.a, b: b.b, order: b.order })),
        };
        // Tetrahedral centres → sense for [heavy ascending…, H]
        atoms.forEach((a, k) => {
            if (!a.chiralRaw || a.nbr.length + (a.nbr.includes('H') ? 0 : 0) !== 4) return;
            const heavy = a.nbr.filter(x => x !== 'H').slice().sort(numSort);
            const target = a.nbr.includes('H') ? heavy.concat('H') : heavy;
            const p = permParity(a.nbr, target);
            if (p >= 0) mol.atoms[k].chiral = p ? flip(a.chiralRaw) : a.chiralRaw;
        });
        // Directional bonds around double bonds → cis/trans requests
        mol.stereoBonds = [];
        const dirOf = (sub, atom, bond) => {
            const precedes = sub < atom;
            const up = (bond.dir === '/') !== precedes;
            return up ? 1 : -1;
        };
        bonds.forEach(b => {
            if (b.order !== 2) return;
            const side = (x, other) => bonds.find(o => o.dir && o !== b && (o.a === x || o.b === x) && o.a !== other && o.b !== other);
            const ba = side(b.a, b.b), bb = side(b.b, b.a);
            if (!ba || !bb) return;
            const sa = ba.a === b.a ? ba.b : ba.a, sb = bb.a === b.b ? bb.b : bb.a;
            mol.stereoBonds.push({ a: b.a, b: b.b, sa, sb, cis: dirOf(sa, b.a, ba) === dirOf(sb, b.b, bb) });
        });
        return mol;
    }

    // ─────────────────────────── 2D layout ───────────────────────────
    // Rings as regular polygons (fused rings across the shared bond), chains
    // as 120° zig-zags, sp centres straight; then a light clash relaxation.
    function layout(mol, nb, rings) {
        nb = nb || neighbors(mol);
        rings = rings || findRings(mol, nb);
        const n = mol.atoms.length, pos = new Array(n).fill(null), turn = new Array(n).fill(1);
        const ringsOf = mol.atoms.map(() => []);
        rings.forEach((r, k) => r.forEach(a => ringsOf[a].push(k)));
        const ringDone = new Array(rings.length).fill(false);
        const ang = (from, to) => Math.atan2(to.y - from.y, to.x - from.x);
        const linear = u => nb[u].some(e => e.order === 3) || nb[u].filter(e => e.order === 2).length === 2;

        function placeRing(k) {
            ringDone[k] = true;
            const ring = rings[k], m = ring.length, R = 1 / (2 * Math.sin(Math.PI / m));
            const placed = ring.filter(a => pos[a]);
            if (placed.length === m) return [];
            let adjPair = null;
            for (let i = 0; i < m && !adjPair; i++) {
                const a = ring[i], b = ring[(i + 1) % m];
                if (pos[a] && pos[b]) adjPair = [i, (i + 1) % m];
            }
            const newly = [];
            if (adjPair) {
                const [ia, ib] = adjPair, A = pos[ring[ia]], B = pos[ring[ib]];
                const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
                let nx = -(B.y - A.y), ny = B.x - A.x;
                const len = Math.hypot(nx, ny) || 1;
                nx /= len; ny /= len;
                let score = 0;
                pos.forEach(p => { if (p) score += (p.x - mx) * nx + (p.y - my) * ny; });
                if (score > 0) { nx = -nx; ny = -ny; }
                const apo = 1 / (2 * Math.tan(Math.PI / m));
                const cx = mx + nx * apo, cy = my + ny * apo;
                const ta = Math.atan2(A.y - cy, A.x - cx), tb = Math.atan2(B.y - cy, B.x - cx);
                let step = 2 * Math.PI / m;
                let d = tb - ta;
                while (d > Math.PI) d -= 2 * Math.PI;
                while (d < -Math.PI) d += 2 * Math.PI;
                if (d < 0) step = -step;
                for (let t = 0; t < m; t++) {
                    const a = ring[(ia + t) % m];
                    if (!pos[a]) { pos[a] = { x: cx + R * Math.cos(ta + t * step), y: cy + R * Math.sin(ta + t * step) }; newly.push(a); }
                }
            } else if (placed.length >= 1) {
                const u = placed[0], iu = ring.indexOf(u), P = pos[u];
                const others = nb[u].filter(e => pos[e.j]).map(e => pos[e.j]);
                let dir = 0;
                if (others.length) {
                    let sx = 0, sy = 0;
                    others.forEach(o => { const a = ang(o, P); sx += Math.cos(a); sy += Math.sin(a); });
                    dir = Math.atan2(sy, sx);
                }
                const cx = P.x + R * Math.cos(dir), cy = P.y + R * Math.sin(dir);
                const t0 = dir + Math.PI, step = 2 * Math.PI / m;
                for (let t = 0; t < m; t++) {
                    const a = ring[(iu + t) % m];
                    if (!pos[a]) { pos[a] = { x: cx + R * Math.cos(t0 + t * step), y: cy + R * Math.sin(t0 + t * step) }; newly.push(a); }
                }
            }
            return newly;
        }

        let offsetX = 0;
        for (let start = 0; start < n; start++) {
            if (pos[start]) continue;
            const compStart = new Set();
            pos[start] = { x: 0, y: 0 };
            const queue = [start];
            const visitedOrder = [start];
            while (queue.length) {
                const u = queue.shift();
                compStart.add(u);
                for (const k of ringsOf[u]) {
                    if (ringDone[k]) continue;
                    for (const a of placeRing(k)) { queue.push(a); visitedOrder.push(a); }
                }
                const free = nb[u].filter(e => !pos[e.j]).map(e => e.j);
                if (!free.length) continue;
                const placedN = nb[u].filter(e => pos[e.j]).map(e => ang(pos[u], pos[e.j]));
                let dirs = [];
                const k = free.length;
                if (!placedN.length) {
                    dirs = k === 1 ? [-Math.PI / 6] : free.map((_, t) => -Math.PI / 6 + t * 2 * Math.PI / k);
                } else if (placedN.length === 1) {
                    const din = placedN[0] + Math.PI, D = Math.PI / 3;
                    if (k === 1) dirs = [linear(u) ? din : din + turn[u] * D];
                    else if (k === 2) dirs = [din + D, din - D];
                    else if (k === 3) dirs = [din + Math.PI / 2, din, din - Math.PI / 2];
                    else dirs = free.map((_, t) => placedN[0] + (t + 1) * 2 * Math.PI / (k + 1));
                } else {
                    const sorted = placedN.map(a => (a + 4 * Math.PI) % (2 * Math.PI)).sort(numSort);
                    let gapStart = 0, gap = -1;
                    sorted.forEach((a, t) => {
                        const b = t + 1 < sorted.length ? sorted[t + 1] : sorted[0] + 2 * Math.PI;
                        if (b - a > gap) { gap = b - a; gapStart = a; }
                    });
                    dirs = free.map((_, t) => gapStart + gap * (t + 1) / (k + 1));
                }
                free.forEach((j, t) => {
                    pos[j] = { x: pos[u].x + Math.cos(dirs[t]), y: pos[u].y + Math.sin(dirs[t]) };
                    turn[j] = -turn[u];
                    queue.push(j);
                    visitedOrder.push(j);
                });
            }
            // shift this component to the right of the previous one
            const xs = visitedOrder.map(a => pos[a].x);
            const minX = Math.min(...xs);
            visitedOrder.forEach(a => { pos[a].x += offsetX - minX; });
            offsetX = Math.max(...visitedOrder.map(a => pos[a].x)) + 1.5;
        }

        // Cis/trans requests from SMILES "/" and "\"
        for (const sb of mol.stereoBonds || []) enforceDouble(mol, nb, pos, sb.a, sb.b, sb.sa, sb.sb, sb.cis);

        // Clash relaxation (only when atoms overlap)
        const bonded = new Set(mol.bonds.map(b => Math.min(b.a, b.b) + '-' + Math.max(b.a, b.b)));
        for (let iter = 0; iter < 60; iter++) {
            let moved = false;
            for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
                if (bonded.has(a + '-' + b)) continue;
                const dx = pos[b].x - pos[a].x, dy = pos[b].y - pos[a].y, d = Math.hypot(dx, dy);
                if (d >= 0.7) continue;
                const push = (0.7 - d) / 2 + 0.01, ux = d ? dx / d : 1, uy = d ? dy / d : 0;
                pos[a].x -= ux * push; pos[a].y -= uy * push; pos[b].x += ux * push; pos[b].y += uy * push;
                moved = true;
            }
            if (!moved) break;
            for (const bnd of mol.bonds) {
                const A = pos[bnd.a], B = pos[bnd.b];
                const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1, f = (d - 1) / d * 0.25;
                A.x += dx * f; A.y += dy * f; B.x -= dx * f; B.y -= dy * f;
            }
        }
        return pos;
    }

    function sideOf(A, B, P) {
        const c = (B.x - A.x) * (P.y - A.y) - (B.y - A.y) * (P.x - A.x);
        return Math.abs(c) < 1e-6 ? 0 : Math.sign(c);
    }
    // Reflect the B side of an acyclic A=B bond so substituents sa/sb are cis or trans.
    function enforceDouble(mol, nb, pos, a, b, sa, sb, cis) {
        const A = pos[a], B = pos[b];
        const s1 = sideOf(A, B, pos[sa]), s2 = sideOf(A, B, pos[sb]);
        if (!s1 || !s2 || (s1 === s2) === cis) return true;
        const side = new Set([b]), stack = [b];
        while (stack.length) {
            const u = stack.pop();
            for (const e of nb[u]) {
                if (u === b && e.j === a) continue;
                if (e.j === a) return false; // ring: cannot flip
                if (!side.has(e.j)) { side.add(e.j); stack.push(e.j); }
            }
        }
        const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy;
        side.forEach(k => {
            const P = pos[k], t = ((P.x - A.x) * dx + (P.y - A.y) * dy) / L2;
            const fx = A.x + t * dx, fy = A.y + t * dy;
            P.x = 2 * fx - P.x; P.y = 2 * fy - P.y;
        });
        return true;
    }

    // ─────────────────────────── CIP priorities ───────────────────────────
    // Hierarchical digraph explored sphere by sphere: duplicate atoms for
    // multiple bonds and ring closures, implicit H as Z = 1, phantoms as 0.
    function cipNode(mol, atom, parent, path) { return { z: Z[mol.atoms[atom].el] || 0, atom, parent, path }; }
    function cipChildren(mol, nb, node) {
        if (node.atom < 0 || node.dup) return [];
        const out = [];
        for (let t = 0; t < mol.atoms[node.atom].h; t++) out.push({ z: 1, atom: -1 });
        for (const e of nb[node.atom]) {
            const zj = Z[mol.atoms[e.j].el] || 0;
            if (e.j === node.parent) {
                for (let d = 1; d < e.order; d++) out.push({ z: zj, atom: e.j, dup: true });
                continue;
            }
            if (node.path.includes(e.j)) out.push({ z: zj, atom: e.j, dup: true });
            else out.push({ z: zj, atom: e.j, parent: node.atom, path: node.path.concat(node.atom) });
            for (let d = 1; d < e.order; d++) out.push({ z: zj, atom: e.j, dup: true });
        }
        return out.sort((x, y) => y.z - x.z);
    }
    function cipCompare(mol, nb, A, B) {
        let ga = [[A]], gb = [[B]], budget = 4000;
        for (let depth = 0; depth < 40; depth++) {
            const len = Math.max(ga.length, gb.length);
            for (let g = 0; g < len; g++) {
                const x = ga[g] || [], y = gb[g] || [], m = Math.max(x.length, y.length);
                for (let i = 0; i < m; i++) {
                    const zx = x[i] ? x[i].z : 0, zy = y[i] ? y[i].z : 0;
                    if (zx !== zy) return zx > zy ? 1 : -1;
                }
            }
            const na = [], nbb = [];
            ga.forEach(grp => grp.forEach(node => na.push(cipChildren(mol, nb, node))));
            gb.forEach(grp => grp.forEach(node => nbb.push(cipChildren(mol, nb, node))));
            budget -= na.length + nbb.length;
            if (budget < 0) return 0;
            if (na.every(g => !g.length) && nbb.every(g => !g.length)) return 0;
            ga = na; gb = nbb;
        }
        return 0;
    }

    function stereoAnalysis(mol, nb, rings, coords) {
        const centres = [], doubles = [];
        const aromatic = perceiveAromatic(mol, nb, rings).atoms;
        mol.atoms.forEach((at, i) => {
            if (at.el !== 'C' || at.charge || at.h > 1 || nb[i].length + at.h !== 4 || nb[i].some(e => e.order !== 1)) return;
            const subs = nb[i].map(e => ({ key: e.j, node: cipNode(mol, e.j, i, [i]) }));
            if (at.h) subs.push({ key: 'H', node: { z: 1, atom: -1 } });
            for (let x = 0; x < 4; x++) for (let y = x + 1; y < 4; y++) if (cipCompare(mol, nb, subs[x].node, subs[y].node) === 0) return;
            subs.sort((p, q) => cipCompare(mol, nb, q.node, p.node));
            const ranked = subs.map(s => s.key);
            let descriptor = null;
            if (at.chiral) {
                const order = nb[i].map(e => e.j).sort(numSort).concat(at.h ? ['H'] : []);
                const target = [ranked[3], ranked[0], ranked[1], ranked[2]];
                const p = permParity(order, target);
                const sense = p ? flip(at.chiral) : at.chiral;
                descriptor = sense === '@' ? 'R' : 'S';
            }
            centres.push({ atom: i, ranked, descriptor });
        });
        mol.bonds.forEach((b, k) => {
            if (b.order !== 2 || aromatic.has(b.a) && aromatic.has(b.b)) return;
            if (mol.atoms[b.a].el !== 'C' || mol.atoms[b.b].el !== 'C') return;
            if (rings.some(r => r.length < 8 && r.includes(b.a) && r.includes(b.b))) return;
            const end = (x, other) => {
                const at = mol.atoms[x];
                const others = nb[x].filter(e => e.j !== other);
                if (others.length + at.h !== 2 || at.h > 1) return null;
                const subs = others.map(e => ({ key: e.j, node: cipNode(mol, e.j, x, [x]) }));
                if (at.h) subs.push({ key: 'H', node: { z: 1, atom: -1 } });
                const c = cipCompare(mol, nb, subs[0].node, subs[1].node);
                if (c === 0) return null;
                return c > 0 ? [subs[0].key, subs[1].key] : [subs[1].key, subs[0].key];
            };
            const ea = end(b.a, b.b), eb = end(b.b, b.a);
            if (!ea || !eb) return;
            let descriptor = null;
            if (coords && coords[b.a] && coords[b.b]) {
                const side = (endKeys, x) => {
                    const [hi, lo] = endKeys;
                    if (hi !== 'H' && coords[hi]) return sideOf(coords[b.a], coords[b.b], coords[hi]);
                    if (lo !== 'H' && coords[lo]) return -sideOf(coords[b.a], coords[b.b], coords[lo]);
                    return 0;
                };
                const s1 = side(ea, b.a), s2 = side(eb, b.b);
                if (s1 && s2) descriptor = s1 === s2 ? 'Z' : 'E';
            }
            doubles.push({ bond: k, a: b.a, b: b.b, hiA: ea[0], hiB: eb[0], loA: ea[1], loB: eb[1], descriptor });
        });
        return { centres, doubles };
    }

    // ─────────────────────────── functional groups ───────────────────────────
    const PRIORITY = ['acid', 'ester', 'amide', 'nitrile', 'aldehyde', 'ketone', 'alcohol', 'thiol', 'amine'];
    const ACYL = new Set(['acid', 'ester', 'amide', 'nitrile']);

    function classify(mol, nb) {
        const A = mol.atoms, el = i => A[i].el;
        const carbonyl = new Map(), alcohols = new Map(), thiols = new Map(), amines = new Set(), ethers = new Set();
        const isCO = c => nb[c].some(e => el(e.j) === 'O' && e.order === 2);
        A.forEach((atom, c) => {
            if (atom.el !== 'C') return;
            const n3 = nb[c].find(e => el(e.j) === 'N' && e.order === 3);
            if (n3) { carbonyl.set(c, { cls: nb[n3.j].length === 1 && !A[n3.j].charge ? 'nitrile' : 'other', x: n3.j }); return; }
            const o2 = nb[c].find(e => el(e.j) === 'O' && e.order === 2);
            if (!o2) return;
            const os = nb[c].filter(e => el(e.j) === 'O' && e.order === 1);
            const ns = nb[c].filter(e => el(e.j) === 'N' && e.order === 1);
            const cs = nb[c].filter(e => el(e.j) === 'C');
            const odd = nb[c].some(e => !['C', 'O', 'N'].includes(el(e.j))) || nb[c].filter(e => e.order === 2).length > 1;
            if (odd || os.length + ns.length > 1 || A[o2.j].charge) { carbonyl.set(c, { cls: 'other', o2: o2.j }); return; }
            if (os.length) {
                const o = os[0].j;
                if (A[o].h === 1 && nb[o].length === 1) carbonyl.set(c, { cls: 'acid', o2: o2.j, x: o });
                else if (nb[o].length === 2 && !A[o].h) {
                    const r = nb[o].find(e => e.j !== c).j;
                    if (el(r) === 'C' && !isCO(r)) carbonyl.set(c, { cls: 'ester', o2: o2.j, x: o, alkC: r });
                    else carbonyl.set(c, { cls: 'other', o2: o2.j });
                } else carbonyl.set(c, { cls: 'other', o2: o2.j });
            } else if (ns.length) {
                const N = ns[0].j;
                const imide = nb[N].some(e => e.j !== c && el(e.j) === 'C' && isCO(e.j));
                carbonyl.set(c, { cls: imide || nb[N].some(e => el(e.j) !== 'C') ? 'other' : 'amide', o2: o2.j, x: N });
            } else if (cs.length === 2) carbonyl.set(c, { cls: 'ketone', o2: o2.j });
            else carbonyl.set(c, { cls: 'aldehyde', o2: o2.j });
        });
        const acylX = new Set([...carbonyl.values()].map(g => g.x).filter(x => x !== undefined));
        A.forEach((atom, i) => {
            if (atom.charge) return;
            const cN = nb[i].filter(e => el(e.j) === 'C');
            if (atom.el === 'O' && !acylX.has(i)) {
                if (atom.h === 1 && nb[i].length === 1 && cN.length === 1 && !carbonyl.has(cN[0].j)) alcohols.set(i, cN[0].j);
                else if (nb[i].length === 2 && cN.length === 2 && nb[i].every(e => e.order === 1)) ethers.add(i);
            } else if (atom.el === 'S' && atom.h === 1 && nb[i].length === 1 && cN.length === 1 && nb[i][0].order === 1) thiols.set(i, cN[0].j);
            else if (atom.el === 'N' && !acylX.has(i) && cN.length && cN.length === nb[i].length &&
                nb[i].every(e => e.order === 1) && cN.every(e => !carbonyl.has(e.j))) amines.add(i);
        });
        return { carbonyl, alcohols, thiols, amines, ethers };
    }

    function functionalGroups(mol, nb, rings) {
        const cls = classify(mol, nb), arom = perceiveAromatic(mol, nb, rings);
        const A = mol.atoms, out = [];
        const add = (id, label) => { if (!out.some(g => g.label === label)) out.push({ id, label }); };
        const byCls = c => [...cls.carbonyl.values()].filter(g => g.cls === c).length;
        if (byCls('acid')) add('acid', 'Carboxylic acid (–COOH)');
        if (byCls('ester')) add('ester', 'Ester (–COO–)');
        if (byCls('amide')) add('amide', 'Amide (–CONR₂)');
        if (byCls('nitrile')) add('nitrile', 'Nitrile (–C≡N)');
        if (byCls('aldehyde')) add('aldehyde', 'Aldehyde (–CHO)');
        if (byCls('ketone')) add('ketone', 'Ketone (C=O)');
        for (const [, c] of cls.alcohols) add(arom.atoms.has(c) ? 'phenol' : 'alcohol', arom.atoms.has(c) ? 'Phenol (Ar–OH)' : 'Alcohol (–OH)');
        if (cls.thiols.size) add('thiol', 'Thiol (–SH)');
        for (const N of cls.amines) {
            const deg = nb[N].length;
            add('amine', ['', 'Amine, primary (–NH₂)', 'Amine, secondary (–NH–)', 'Amine, tertiary (–N<)'][deg]);
        }
        if (cls.ethers.size) add('ether', 'Ether (C–O–C)');
        A.forEach((at, i) => {
            if (!HALO[at.el]) return;
            const c = nb[i].find(e => A[e.j].el === 'C');
            if (c) add('halide', `${arom.atoms.has(c.j) ? 'Aryl halide' : 'Haloalkane'} (C–${at.el})`);
        });
        if (arom.rings.length) add('aromatic', 'Aromatic ring');
        if (mol.bonds.some((b, k) => b.order === 2 && !arom.bonds.has(k) && A[b.a].el === 'C' && A[b.b].el === 'C')) add('alkene', 'Alkene (C=C)');
        if (mol.bonds.some(b => b.order === 3 && A[b.a].el === 'C' && A[b.b].el === 'C')) add('alkyne', 'Alkyne (C≡C)');
        return out;
    }

    // ─────────────────────────── formula ───────────────────────────
    function formula(mol) {
        const counts = {};
        let charge = 0;
        mol.atoms.forEach(a => {
            counts[a.el] = (counts[a.el] || 0) + 1;
            if (a.h) counts.H = (counts.H || 0) + a.h;
            charge += a.charge || 0;
        });
        let text = '';
        const part = el => el + (counts[el] > 1 ? counts[el] : '');
        const keys = Object.keys(counts).filter(k => counts[k]);
        if (counts.C) {
            text += part('C');
            if (counts.H) text += part('H');
            keys.filter(k => k !== 'C' && k !== 'H').sort().forEach(k => { text += part(k); });
        } else keys.sort().forEach(k => { text += part(k); });
        if (charge) text += (Math.abs(charge) > 1 ? Math.abs(charge) : '') + (charge > 0 ? '+' : '−');
        let mw = 0;
        Object.keys(counts).forEach(k => { mw += (MASS[k] || 0) * counts[k]; });
        const X = (counts.F || 0) + (counts.Cl || 0) + (counts.Br || 0) + (counts.I || 0);
        const dbe = charge ? null : (2 * (counts.C || 0) + 2 + (counts.N || 0) + (counts.P || 0) - (counts.H || 0) - X) / 2;
        return { text, counts, mw, dbe, charge };
    }

    // ─────────────────────────── canonical SMILES ───────────────────────────
    function canonicalRanks(mol, nb) {
        const n = mol.atoms.length;
        const inv = mol.atoms.map((a, i) => [nb[i].length, Z[a.el] || 0, a.h, a.charge + 8, nb[i].reduce((s, e) => s + e.order, 0)].join('.'));
        const rankBy = keys => {
            const uniq = [...new Set(keys)].sort((x, y) => {
                const px = x.split('|'), py = y.split('|');
                for (let t = 0; t < Math.max(px.length, py.length); t++) {
                    const ax = (px[t] || '').split('.').map(Number), ay = (py[t] || '').split('.').map(Number);
                    for (let u = 0; u < Math.max(ax.length, ay.length); u++) {
                        const d = (ax[u] || 0) - (ay[u] || 0);
                        if (d) return d;
                    }
                }
                return 0;
            });
            return keys.map(k => uniq.indexOf(k));
        };
        let rank = rankBy(inv);
        const refine = () => {
            for (let it = 0; it < n + 2; it++) {
                const keys = rank.map((r, i) => r + '|' + nb[i].map(e => rank[e.j] * 4 + e.order).sort(numSort).join('.'));
                const next = rankBy(keys);
                if (new Set(next).size === new Set(rank).size) { rank = next; return; }
                rank = next;
            }
        };
        refine();
        while (new Set(rank).size < n) {
            const counts = {};
            rank.forEach(r => { counts[r] = (counts[r] || 0) + 1; });
            const tied = Math.min(...Object.keys(counts).filter(r => counts[r] > 1).map(Number));
            const pick = rank.indexOf(tied);
            rank = rank.map((r, i) => r * 2 + (r === tied && i !== pick ? 1 : 0));
            refine();
        }
        return rank;
    }

    function toSmiles(mol, opts) {
        opts = opts || {};
        const nb = neighbors(mol);
        if (!mol.atoms.length) return '';
        const rings = findRings(mol, nb);
        const arom = perceiveAromatic(mol, nb, rings);
        const lowerable = new Set(['C', 'N', 'O', 'S', 'P', 'B']);
        const aromAtom = i => arom.atoms.has(i) && lowerable.has(mol.atoms[i].el);
        const rank = canonicalRanks(mol, nb);
        const n = mol.atoms.length, visited = new Array(n).fill(false), outIdx = new Array(n).fill(-1);
        const children = mol.atoms.map(() => []), closures = mol.atoms.map(() => []), parent = new Array(n).fill(-1);
        const closureBonds = new Set();
        let counter = 0;
        const sortedNb = u => nb[u].slice().sort((x, y) => rank[x.j] - rank[y.j]);
        function dfs(u, from) {
            visited[u] = true;
            outIdx[u] = counter++;
            for (const e of sortedNb(u)) {
                if (e.j === from && e.k === parentBond[u]) continue;
                if (visited[e.j]) {
                    if (!closureBonds.has(e.k)) { closureBonds.add(e.k); closures[e.j].push({ j: u, order: e.order, k: e.k }); closures[u].push({ j: e.j, order: e.order, k: e.k, closing: true }); }
                    continue;
                }
                parent[e.j] = u; parentBond[e.j] = e.k;
                children[u].push(e);
                dfs(e.j, u);
            }
        }
        const parentBond = new Array(n).fill(-1);
        const starts = [];
        for (;;) {
            let s = -1;
            for (let i = 0; i < n; i++) if (!visited[i] && (s < 0 || rank[i] < rank[s])) s = i;
            if (s < 0) break;
            starts.push(s);
            dfs(s, -1);
        }
        // A ring-closure opener's closures come in DFS discovery order: fix the
        // order so openers are listed when the atom is written.
        closures.forEach(list => list.sort((x, y) => (x.closing ? 1 : 0) - (y.closing ? 1 : 0)));

        // Directional bonds for E/Z
        const dirChar = new Map(); // bond index -> '/' or '\\'
        const bondOf = (x, y) => nb[x].find(e => e.j === y);
        for (const d of opts.doubles || []) {
            if (!d.descriptor || d.hiA === 'H' || d.hiB === 'H') continue;
            if (closureBonds.has(bondOf(d.a, d.b).k)) continue;
            const cis = d.descriptor === 'Z';
            const dirFor = (sub, atom, ch) => ((ch === '/') !== (outIdx[sub] < outIdx[atom]) ? 1 : -1);
            const charFor = (sub, atom, dir) => ((dir === 1) !== (outIdx[sub] < outIdx[atom]) ? '/' : '\\');
            const ka = bondOf(d.a, d.hiA).k, kb = bondOf(d.b, d.hiB).k;
            if (closureBonds.has(ka) || closureBonds.has(kb)) continue;
            const chA = dirChar.get(ka) || '/';
            const dirA = dirFor(d.hiA, d.a, chA);
            const want = cis ? dirA : -dirA;
            const chB = charFor(d.hiB, d.b, want);
            if (dirChar.has(kb) && dirChar.get(kb) !== chB) continue;
            dirChar.set(ka, chA); dirChar.set(kb, chB);
        }

        const digits = new Map(); // bond index -> digit
        const free = [];
        for (let dgt = 1; dgt < 100; dgt++) free.push(dgt);
        const bondSym = (e, from, to) => {
            if (dirChar.has(e.k)) return dirChar.get(e.k);
            if (e.order === 2 && !arom.bonds.has(e.k)) return '=';
            if (e.order === 2 && !(aromAtom(from) && aromAtom(to))) return '=';
            if (e.order === 3) return '#';
            if (aromAtom(from) && aromAtom(to) && !arom.bonds.has(e.k)) return '-';
            return '';
        };
        function atomText(u, from) {
            const at = mol.atoms[u], lower = aromAtom(u);
            const sym = lower ? at.el.toLowerCase() : at.el;
            const bondSum = nb[u].reduce((s, e) => s + e.order, 0);
            let chiral = null;
            if (at.chiral && nb[u].length + at.h === 4) {
                const order = [];
                if (from >= 0) order.push(from);
                if (at.h) order.push('H');
                closures[u].forEach(e => order.push(e.j));
                children[u].forEach(e => order.push(e.j));
                const engineOrder = nb[u].map(e => e.j).sort(numSort).concat(at.h ? ['H'] : []);
                const p = permParity(engineOrder, order);
                if (p >= 0) chiral = p ? flip(at.chiral) : at.chiral;
            }
            const organic = ORGANIC.includes(at.el) && !at.charge && !chiral &&
                at.h === implicitH(at.el, 0, bondSum) && !(lower && at.el !== 'C' && at.h > 0);
            if (organic) return sym;
            const hs = at.h ? 'H' + (at.h > 1 ? at.h : '') : '';
            const ch = at.charge ? (at.charge > 0 ? '+' : '-') + (Math.abs(at.charge) > 1 ? Math.abs(at.charge) : '') : '';
            return '[' + sym + (chiral || '') + hs + ch + ']';
        }
        function write(u, from) {
            let s = atomText(u, from);
            for (const e of closures[u]) {
                if (e.closing) {
                    s += digits.has(e.k) ? fmtDigit(digits.get(e.k)) : '';
                    free.push(digits.get(e.k)); free.sort(numSort); digits.delete(e.k);
                } else {
                    const dg = free.shift();
                    digits.set(e.k, dg);
                    s += bondSym(e, u, e.j) + fmtDigit(dg);
                }
            }
            children[u].forEach((e, t) => {
                const sub = bondSym(e, u, e.j) + write(e.j, u);
                s += t < children[u].length - 1 ? '(' + sub + ')' : sub;
            });
            return s;
        }
        const fmtDigit = d => (d < 10 ? String(d) : '%' + d);
        return starts.map(s => write(s, -1)).join('.');
    }

    // ─────────────────────────── IUPAC namer ───────────────────────────
    const STEMS = ['', 'meth', 'eth', 'prop', 'but', 'pent', 'hex', 'hept', 'oct', 'non', 'dec', 'undec', 'dodec',
        'tridec', 'tetradec', 'pentadec', 'hexadec', 'heptadec', 'octadec', 'nonadec', 'icos'];
    const MULT = ['', '', 'di', 'tri', 'tetra', 'penta', 'hexa', 'hepta', 'octa', 'nona', 'deca'];
    const MULT_COMPLEX = ['', '', 'bis', 'tris', 'tetrakis', 'pentakis', 'hexakis'];
    const CHAIN_SUFFIX = { acid: 'oic acid', ester: 'oate', amide: 'amide', nitrile: 'nitrile', aldehyde: 'al', ketone: 'one', alcohol: 'ol', thiol: 'thiol', amine: 'amine' };
    const RING_SUFFIX = { acid: 'carboxylic acid', ester: 'carboxylate', amide: 'carboxamide', nitrile: 'carbonitrile', aldehyde: 'carbaldehyde', ketone: 'one', alcohol: 'ol', thiol: 'thiol', amine: 'amine' };
    const BENZENE_RETAINED = { acid: 'benzoic acid', ester: 'benzoate', amide: 'benzamide', nitrile: 'benzonitrile', aldehyde: 'benzaldehyde', alcohol: 'phenol', amine: 'aniline' };
    const TERMINAL = new Set(['acid', 'ester', 'amide', 'nitrile', 'aldehyde']);

    const cmpArr = (a, b) => {
        for (let i = 0; i < Math.max(a.length, b.length); i++) {
            const x = a[i] === undefined ? -Infinity : a[i], y = b[i] === undefined ? -Infinity : b[i];
            if (x !== y) return x < y ? -1 : 1;
        }
        return 0;
    };
    const alphaKey = name => name.replace(/[^a-z]/gi, '').toLowerCase();
    const vowelStart = s => /^[aeiouy]/.test(s);

    /**
     * Name a complete, connected, neutral molecule. Returns
     * { name, locants: Map(atom → locant) } or { error } when out of scope.
     */
    function iupacName(mol, nb, rings) {
        nb = nb || neighbors(mol);
        rings = rings || findRings(mol, nb);
        const A = mol.atoms, el = i => A[i].el;
        const out = msg => ({ error: msg });
        if (!A.some(a => a.el === 'C')) return out('No carbon atoms');
        if (A.some(a => a.charge)) return out('Charged atoms are outside the namer');
        if (A.some(a => !['C', 'N', 'O', 'S', 'F', 'Cl', 'Br', 'I'].includes(a.el))) return out('Element outside the namer');
        const ringOf = A.map(() => -1);
        for (let r = 0; r < rings.length; r++) {
            for (const a of rings[r]) {
                if (ringOf[a] >= 0) return out('Fused, bridged and spiro rings are outside the namer');
                if (el(a) !== 'C') return out('Heterocycles are outside the namer');
                ringOf[a] = r;
            }
        }
        for (const b of mol.bonds) {
            if (el(b.a) !== 'C' && el(b.b) !== 'C') return out('Heteroatom–heteroatom bonds are outside the namer');
            if (b.order === 2 && (el(b.a) === 'N' || el(b.b) === 'N' || el(b.a) === 'S' || el(b.b) === 'S')) return out('C=N and C=S are outside the namer');
        }
        if (A.some((a, i) => a.el === 'S' && nb[i].length + a.h !== 2)) return out('Hypervalent sulfur is outside the namer');
        const arom = perceiveAromatic(mol, nb, rings);
        const benzene = rings.map((r, k) => r.length === 6 && arom.rings.includes(k));
        if (rings.some((r, k) => arom.rings.includes(k) && !benzene[k])) return out('Only benzene rings are named');
        const G = classify(mol, nb);
        if ([...G.carbonyl.values()].some(g => g.cls === 'other')) return out('This carbonyl group is outside the namer');
        const present = new Set([...G.carbonyl.values()].map(g => g.cls));
        if (G.alcohols.size) present.add('alcohol');
        if (G.thiols.size) present.add('thiol');
        if (G.amines.size) present.add('amine');
        const principal = PRIORITY.find(p => present.has(p)) || null;
        if (A.some((a, i) => a.el === 'N' && !G.amines.has(i) &&
            ![...G.carbonyl.values()].some(g => g.x === i))) return out('This nitrogen group is outside the namer');

        const isChainCarbon = (i, sub) => {
            if (el(i) !== 'C' || ringOf[i] >= 0) return false;
            const g = G.carbonyl.get(i);
            if (g && ACYL.has(g.cls) && (sub || g.cls !== principal)) return false;
            return true;
        };

        const memo = new Map();
        const simple = name => ({ name, complex: false });

        function collectItems(S, ctx) {
            const inS = new Map(S.map((a, i) => [a, i]));
            const items = [];
            for (let idx = 0; idx < S.length; idx++) {
                const a = S[idx], L = idx + 1, g = G.carbonyl.get(a);
                for (const e of nb[a]) {
                    const j = e.j, ej = el(j);
                    if (inS.has(j) || j === ctx.attach) continue;
                    if (ej === 'C' && e.order !== 1) return null; // ylidene
                    if (g && g.cls === ctx.principal && ctx.principal) {
                        if (j === g.o2) { items.push({ t: 'suffix', L }); continue; }
                        if (j === g.x) {
                            if (g.cls === 'nitrile') items.push({ t: 'suffix', L });
                            else if (g.cls === 'ester') {
                                const alk = subName(g.x, g.alkC);
                                if (!alk) return null;
                                items.push({ t: 'ester', sub: alk });
                            } else if (g.cls === 'amide') {
                                for (const f of nb[g.x]) {
                                    if (f.j === a) continue;
                                    const s2 = subName(g.x, f.j);
                                    if (!s2) return null;
                                    items.push({ t: 'prefix', L: 'N', sub: s2 });
                                }
                            }
                            continue;
                        }
                    }
                    if (g && j === g.o2) { items.push({ t: 'prefix', L, sub: simple('oxo') }); continue; }
                    if (ej === 'O' && G.alcohols.get(j) === a) {
                        items.push(ctx.principal === 'alcohol' ? { t: 'suffix', L } : { t: 'prefix', L, sub: simple('hydroxy') });
                        continue;
                    }
                    if (ej === 'S' && G.thiols.get(j) === a) {
                        items.push(ctx.principal === 'thiol' ? { t: 'suffix', L } : { t: 'prefix', L, sub: simple('sulfanyl') });
                        continue;
                    }
                    if (ej === 'N' && G.amines.has(j) && ctx.principal === 'amine') {
                        items.push({ t: 'suffix', L });
                        for (const f of nb[j]) {
                            if (f.j === a) continue;
                            const s2 = subName(j, f.j);
                            if (!s2) return null;
                            items.push({ t: 'prefix', L: 'N', sub: s2 });
                        }
                        continue;
                    }
                    if (ej === 'C' && ctx.isRing && ctx.principal && TERMINAL.has(ctx.principal)) {
                        const gj = G.carbonyl.get(j);
                        if (gj && gj.cls === ctx.principal && nb[j].filter(f => el(f.j) === 'C').length === 1) {
                            items.push({ t: 'suffix', L });
                            if (gj.cls === 'ester') {
                                const alk = subName(gj.x, gj.alkC);
                                if (!alk) return null;
                                items.push({ t: 'ester', sub: alk });
                            } else if (gj.cls === 'amide') {
                                for (const f of nb[gj.x]) {
                                    if (f.j === j) continue;
                                    const s2 = subName(gj.x, f.j);
                                    if (!s2) return null;
                                    items.push({ t: 'prefix', L: 'N', sub: s2 });
                                }
                            }
                            continue;
                        }
                    }
                    const sub = subName(a, j);
                    if (!sub) return null;
                    items.push({ t: 'prefix', L, sub });
                }
            }
            return items;
        }

        function evaluate(S, items, isRing, aromatic) {
            const n = S.length, suffixL = [], prefixes = [], mbL = [], dbL = [], tbL = [];
            items.forEach(t => { if (t.t === 'suffix') suffixL.push(t.L); else if (t.t === 'prefix') prefixes.push(t); });
            suffixL.sort(numSort);
            if (!aromatic) {
                const last = isRing ? n : n - 1;
                for (let i = 0; i < last; i++) {
                    const e = nb[S[i]].find(x => x.j === S[(i + 1) % n]);
                    if (e && e.order > 1) { mbL.push(i + 1); (e.order === 2 ? dbL : tbL).push(i + 1); }
                }
            }
            const numeric = prefixes.filter(p => p.L !== 'N');
            const prefixL = numeric.map(p => p.L).sort(numSort);
            const alphaL = numeric.slice().sort((p, q) => (alphaKey(p.sub.name) < alphaKey(q.sub.name) ? -1 : alphaKey(p.sub.name) > alphaKey(q.sub.name) ? 1 : p.L - q.L)).map(p => p.L);
            return { n, suffixL, mbL, dbL, tbL, prefixL, alphaL, nPrefix: numeric.length, items };
        }
        const numberingKey = k => [k.suffixL, k.mbL, k.dbL, k.prefixL, k.alphaL];
        function cmpNumbering(a, b) {
            const x = numberingKey(a), y = numberingKey(b);
            for (let i = 0; i < x.length; i++) { const c = cmpArr(x[i], y[i]); if (c) return c; }
            return 0;
        }

        function prefixString(prefixes, showLoc) {
            const groups = new Map();
            prefixes.forEach(p => {
                const key = p.sub.name + (p.sub.complex ? '#' : '');
                if (!groups.has(key)) groups.set(key, { sub: p.sub, locs: [] });
                groups.get(key).locs.push(p.L);
            });
            const sorted = [...groups.values()].sort((x, y) => (alphaKey(x.sub.name) < alphaKey(y.sub.name) ? -1 : 1));
            let s = '';
            sorted.forEach((g, gi) => {
                const locs = g.locs.slice().sort((x, y) => (x === 'N' ? -1 : y === 'N' ? 1 : x - y));
                const k = locs.length;
                const cite = showLoc || locs.includes('N');
                const loc = cite ? locs.join(',') + '-' : '';
                const wrap = /[([]/.test(g.sub.name) ? ['[', ']'] : ['(', ')'];
                const body = g.sub.complex ? (k > 1 ? MULT_COMPLEX[k] : '') + wrap[0] + g.sub.name + wrap[1] : MULT[k] + g.sub.name;
                const piece = loc + body;
                s += (gi > 0 && /^[0-9N]/.test(piece) ? '-' : '') + piece;
            });
            return s;
        }

        // stem + unsaturation, with or without locants
        function unsatCore(stem, k, showLoc) {
            if (!k.dbL.length && !k.tbL.length) return { core: stem + 'an', unsat: false };
            let core = stem;
            const multFirst = k.dbL.length ? k.dbL.length > 1 : k.tbL.length > 1;
            if (multFirst) core += 'a';
            if (k.dbL.length) core += (showLoc ? '-' + k.dbL.join(',') + '-' : '') + MULT[k.dbL.length] + 'en';
            if (k.tbL.length) core += (showLoc ? '-' + k.tbL.join(',') + '-' : '') + MULT[k.tbL.length] + 'yn';
            return { core, unsat: true };
        }
        function withSuffix(core, word, locs, count, showLoc) {
            if (!word) return core + 'e';
            const text = MULT[count] + word;
            const loc = showLoc && locs.length ? '-' + locs.join(',') + '-' : '';
            return (vowelStart(text) ? core : core + 'e') + loc + text;
        }

        function subName(p, s) {
            const key = p + ',' + s;
            if (memo.has(key)) return memo.get(key);
            memo.set(key, null);
            const r = subNameRaw(p, s);
            memo.set(key, r);
            return r;
        }
        function oxy(alk) {
            if (alk.name === 'phenyl') return simple('phenoxy');
            if (alk.chainN && alk.chainN <= 4 && alk.saturated) {
                const name = alk.name.replace(/yl$/, 'oxy');
                return { name, complex: alk.complex };
            }
            return { name: alk.name + 'oxy', complex: true };
        }
        function subNameRaw(p, s) {
            const es = el(s), bond = nb[p].find(e => e.j === s);
            if (!bond || bond.order !== 1) return null;
            if (HALO[es]) return simple(HALO[es]);
            if (es === 'O') {
                if (A[s].h === 1) return simple('hydroxy');
                const r = nb[s].find(e => e.j !== p);
                const gr = r && G.carbonyl.get(r.j);
                if (gr && gr.cls === 'ester' && gr.x === s) {
                    const c = nb[r.j].find(e => el(e.j) === 'C');
                    if (!c) return { name: 'formyloxy', complex: true };
                    const alk = subName(r.j, c.j);
                    if (!alk) return null;
                    if (alk.name === 'phenyl') return { name: 'benzoyloxy', complex: true };
                    if (alk.chainN && alk.saturated && !alk.complex) return { name: alk.chainN === 1 ? 'acetyloxy' : STEMS[alk.chainN + 1] + 'anoyloxy', complex: true };
                    return null;
                }
                if (!r || el(r.j) !== 'C' || gr && gr.o2 !== undefined) return null;
                const alk = subName(s, r.j);
                return alk ? oxy(alk) : null;
            }
            if (es === 'S') {
                if (A[s].h === 1) return simple('sulfanyl');
                const r = nb[s].find(e => e.j !== p);
                const alk = r && subName(s, r.j);
                if (!alk) return null;
                return { name: (alk.complex ? '(' + alk.name + ')' : alk.name) + 'sulfanyl', complex: true };
            }
            if (es === 'N') {
                if (!G.amines.has(s)) return null;
                const others = nb[s].filter(e => e.j !== p).map(e => subName(s, e.j));
                if (others.some(o => !o)) return null;
                if (!others.length) return simple('amino');
                return { name: prefixString(others.map(o => ({ L: 'x', sub: o })), false) + 'amino', complex: true };
            }
            if (es !== 'C') return null;
            const g = G.carbonyl.get(s);
            const cNbrs = nb[s].filter(e => el(e.j) === 'C' && e.j !== p);
            if (g && ACYL.has(g.cls)) {
                if (cNbrs.length) return null;
                if (g.cls === 'acid') return simple('carboxy');
                if (g.cls === 'nitrile') return simple('cyano');
                if (g.cls === 'amide') return A[g.x].h === 2 ? simple('carbamoyl') : null;
                const alk = subName(g.x, g.alkC);
                return alk ? { name: oxy(alk).name + 'carbonyl', complex: true } : null;
            }
            if (ringOf[s] >= 0) return ringSub(p, s);
            if (g && g.cls === 'aldehyde' && !cNbrs.length) return simple('formyl');
            // acyclic chain that starts at the attachment atom (locant 1)
            const paths = [];
            const walk = (u, from, path) => {
                const next = nb[u].filter(e => e.j !== from && e.j !== p && isChainCarbon(e.j, true));
                if (!next.length) { paths.push(path); return; }
                next.forEach(e => walk(e.j, u, path.concat(e.j)));
            };
            walk(s, p, [s]);
            let best = null;
            for (const path of paths) {
                const items = collectItems(path, { principal: null, attach: p, isRing: false });
                if (!items) continue;
                const k = evaluate(path, items, false, false);
                const key = [-k.n, -k.mbL.length, -k.dbL.length, -k.nPrefix];
                if (!best || cmpArr(key, best.key) < 0 || (cmpArr(key, best.key) === 0 && cmpNumbering(k, best.k) < 0)) best = { key, k, path };
            }
            if (!best) return null;
            const k = best.k, n = k.n;
            if (n > 20) return null;
            const prefixes = k.items.filter(t => t.t === 'prefix');
            const pre = prefixString(prefixes, n > 1);
            const { core } = unsatCore(STEMS[n], k, n > 2);
            const name = pre + (k.dbL.length || k.tbL.length ? core : STEMS[n]) + 'yl';
            return { name, complex: !!(prefixes.length || (n > 2 && (k.dbL.length || k.tbL.length))), chainN: n, saturated: !k.mbL.length };
        }
        function ringOrders(r, start) {
            const ring = rings[r], m = ring.length, out2 = [];
            const starts = start === undefined ? ring.map((_, i) => i) : [ring.indexOf(start)];
            for (const i0 of starts) for (const dir of [1, -1]) out2.push(ring.map((_, t) => ring[((i0 + dir * t) % m + m) % m]));
            return out2;
        }
        function ringSub(p, s) {
            const r = ringOf[s], aromatic = benzene[r];
            let best = null;
            for (const S of ringOrders(r, s)) {
                const items = collectItems(S, { principal: null, attach: p, isRing: true });
                if (!items) continue;
                const k = evaluate(S, items, true, aromatic);
                if (!best || cmpNumbering(k, best) < 0) best = k;
            }
            if (!best) return null;
            const prefixes = best.items.filter(t => t.t === 'prefix');
            const pre = prefixString(prefixes, true);
            let core;
            if (aromatic) core = 'phenyl';
            else {
                const u = unsatCore('cyclo' + STEMS[best.n], best, true);
                core = (u.unsat ? u.core : 'cyclo' + STEMS[best.n]) + 'yl';
            }
            return { name: pre + core, complex: !!prefixes.length || (!aromatic && best.mbL.length > 0) };
        }

        // ── choose the parent ──
        let bestChain = null, bestRing = null;
        const seenComp = new Set();
        for (let c0 = 0; c0 < A.length; c0++) {
            if (!isChainCarbon(c0, false) || seenComp.has(c0)) continue;
            const comp = [], stack = [c0];
            seenComp.add(c0);
            while (stack.length) {
                const u = stack.pop();
                comp.push(u);
                for (const e of nb[u]) if (isChainCarbon(e.j, false) && !seenComp.has(e.j)) { seenComp.add(e.j); stack.push(e.j); }
            }
            const inComp = new Set(comp);
            const deg = u => nb[u].filter(e => inComp.has(e.j)).length;
            const leaves = comp.filter(u => deg(u) <= 1);
            const pathBetween = (x, y) => {
                const prev = new Map([[x, -1]]), q = [x];
                while (q.length) {
                    const u = q.shift();
                    if (u === y) break;
                    for (const e of nb[u]) if (inComp.has(e.j) && !prev.has(e.j)) { prev.set(e.j, u); q.push(e.j); }
                }
                const path = [];
                for (let u = y; u !== -1; u = prev.get(u)) path.unshift(u);
                return path;
            };
            const paths = [];
            if (leaves.length < 2) paths.push([comp[0]]);
            for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
                const path = pathBetween(leaves[i], leaves[j]);
                paths.push(path, path.slice().reverse());
            }
            for (const S of paths) {
                if (S.length > 20) continue;
                const items = collectItems(S, { principal, attach: -1, isRing: false });
                if (!items) continue;
                const k = evaluate(S, items, false, false);
                const key = [-k.suffixL.length, -k.mbL.length, -k.n, -k.dbL.length, -k.nPrefix];
                if (!bestChain || cmpArr(key, bestChain.key) < 0 || (cmpArr(key, bestChain.key) === 0 && cmpNumbering(k, bestChain.k) < 0)) bestChain = { key, k, S, ring: false };
            }
        }
        rings.forEach((ring, r) => {
            for (const S of ringOrders(r)) {
                const items = collectItems(S, { principal, attach: -1, isRing: true });
                if (!items) continue;
                const k = evaluate(S, items, true, benzene[r]);
                const key = [-k.suffixL.length, -k.n, benzene[r] ? -1 : 0, -k.mbL.length, -k.nPrefix];
                if (!bestRing || cmpArr(key, bestRing.key) < 0 || (cmpArr(key, bestRing.key) === 0 && cmpNumbering(k, bestRing.k) < 0)) bestRing = { key, k, S, ring: true, aromatic: benzene[r] };
            }
        });
        let parent = bestChain;
        if (bestRing && (!bestChain || bestRing.k.suffixL.length > bestChain.k.suffixL.length ||
            (bestRing.k.suffixL.length === bestChain.k.suffixL.length && bestRing.k.n >= bestChain.k.n))) parent = bestRing;
        if (!parent) return out('No nameable parent chain');
        const k = parent.k, n = k.n;
        const prefixes = k.items.filter(t => t.t === 'prefix');
        const esters = k.items.filter(t => t.t === 'ester');
        const numericPrefixes = prefixes.filter(p => p.L !== 'N');
        const nSuffix = k.suffixL.length;
        if (principal === 'ester' && !esters.length) return out('Ester parent not found');
        if (principal && !nSuffix) return out('The principal group could not be placed on a parent');
        const features = numericPrefixes.length + nSuffix + k.mbL.length;
        let showLoc;
        if (parent.ring) showLoc = features > 1;
        else showLoc = n === 1 ? false : n === 2 ? features > 1 : true;
        const pre = prefixString(prefixes, showLoc);
        let core;
        const sufCls = nSuffix ? principal : null;
        if (parent.ring && parent.aromatic) {
            if (nSuffix === 1 && BENZENE_RETAINED[sufCls]) core = BENZENE_RETAINED[sufCls];
            else core = withSuffix('benzen', sufCls ? RING_SUFFIX[sufCls] : '', k.suffixL, nSuffix, showLoc);
        } else {
            const stem = (parent.ring ? 'cyclo' : '') + STEMS[n];
            const u = unsatCore(stem, k, showLoc && (parent.ring || n > 2));
            const word = sufCls ? (parent.ring ? RING_SUFFIX : CHAIN_SUFFIX)[sufCls] : '';
            const citeSuffix = showLoc && !(!parent.ring && TERMINAL.has(sufCls));
            core = withSuffix(u.core, word, k.suffixL, nSuffix, citeSuffix);
        }
        let name = pre + core;
        if (esters.length) {
            const names = esters.map(e => e.sub.name);
            const alk = new Set(names).size === 1 ? MULT[names.length] + names[0] : names.slice().sort((x, y) => (alphaKey(x) < alphaKey(y) ? -1 : 1)).join(' ');
            name = alk + ' ' + name;
        }
        const locants = new Map(parent.S.map((a, i) => [a, i + 1]));
        return { name, locants };
    }

    // ─────────────────────────── high-level analysis ───────────────────────────
    /**
     * @param {object} mol
     * @param {object} [opts] { coords: [{x,y}] per atom, complete: bool }
     */
    function analyze(mol, opts) {
        opts = opts || {};
        const nb = neighbors(mol), rings = findRings(mol, nb);
        const f = formula(mol);
        const comps = components(mol, nb).count;
        const stereo = stereoAnalysis(mol, nb, rings, opts.coords);
        const groups = functionalGroups(mol, nb, rings);
        let name = null, nameError = null, locants = null;
        if (comps > 1) nameError = 'Disconnected fragments';
        else if (opts.complete === false) nameError = 'Incomplete valence';
        else {
            const r = iupacName(mol, nb, rings);
            if (r.error) nameError = r.error;
            else { name = r.name; locants = r.locants; }
        }
        if (name) {
            const desc = [];
            let all = true;
            stereo.centres.forEach(c => { if (c.descriptor) { if (!locants.has(c.atom)) all = false; desc.push({ loc: locants.get(c.atom), d: c.descriptor }); } });
            stereo.doubles.forEach(d => {
                if (!d.descriptor) return;
                if (!locants.has(d.a) || !locants.has(d.b)) all = false;
                desc.push({ loc: Math.min(locants.get(d.a), locants.get(d.b)), d: d.descriptor });
            });
            if (desc.length && all) {
                const tag = desc.length === 1 ? desc[0].d : desc.sort((x, y) => x.loc - y.loc).map(x => x.loc + x.d).join(',');
                name = '(' + tag + ')-' + name;
            }
        }
        const smiles = toSmiles(mol, { doubles: stereo.doubles });
        return { formula: f.text, mw: f.mw, dbe: comps === 1 ? f.dbe : null, charge: f.charge, fragments: comps, name, nameError, groups, stereo, smiles, rings: rings.length };
    }

    function fromSmiles(smiles) {
        const mol = parseSmiles(smiles);
        const nb = neighbors(mol), rings = findRings(mol, nb);
        const coords = layout(mol, nb, rings);
        return { mol, coords };
    }
    /** SMILES → full analysis (layout supplies E/Z geometry). */
    function analyzeSmiles(smiles) {
        const { mol, coords } = fromSmiles(smiles);
        return analyze(mol, { coords });
    }
    function nameSmiles(smiles) {
        const r = analyzeSmiles(smiles);
        return r.name || r.nameError;
    }
    function canonicalSmiles(smiles) { return analyzeSmiles(smiles).smiles; }

    // ─────────────────────────── isomer enumeration ───────────────────────────
    // Constitutional isomers of a neutral formula: grow every spanning tree of
    // the heavy atoms (single bonds), then spend the degrees of unsaturation one
    // at a time on a bond-order increase or a ring-closing bond. Each level is
    // deduplicated with an exact canonical form (refined partition + all
    // labelings inside tied cells), so the counts are exact for small graphs.
    const ISO_VALENCE = { C: 4, N: 3, O: 2, S: 2, F: 1, Cl: 1, Br: 1, I: 1 };
    const ISO_CODE = { C: 'a', N: 'b', O: 'c', S: 'd', F: 'e', Cl: 'f', Br: 'g', I: 'h' };
    const ISO_HETERO = new Set(['N', 'O', 'S', 'F', 'Cl', 'Br', 'I']);
    const ISO_LIMITS = { maxHeavy: 8, maxResults: 400, maxStates: 60000, maxLabelings: 40320, maxStereoUnits: 10 };

    /** 'C4H10O' → { counts, heavy: ['C',…], H, dou } or { error } */
    function parseIsomerFormula(text) {
        const src = String(text || '').replace(/\s+/g, '');
        if (!src) return { error: 'Enter a molecular formula such as C4H10O.' };
        if (!/^([A-Z][a-z]?\d*)+$/.test(src)) return { error: 'Use element symbols and counts only, e.g. C3H8O.' };
        const counts = {};
        for (const [, el, num] of src.matchAll(/([A-Z][a-z]?)(\d*)/g)) {
            if (el !== 'H' && !ISO_VALENCE[el]) return { error: `${el} is not supported (use C, H, N, O, S, F, Cl, Br, I).` };
            const n = num === '' ? 1 : Number(num);
            if (!n) return { error: `Count for ${el} must be at least 1.` };
            counts[el] = (counts[el] || 0) + n;
        }
        const H = counts.H || 0;
        const heavy = [];
        Object.keys(ISO_VALENCE).forEach(el => { for (let i = 0; i < (counts[el] || 0); i++) heavy.push(el); });
        if (!heavy.length) return { error: 'The formula needs at least one heavy atom.' };
        if (heavy.length > ISO_LIMITS.maxHeavy) return { error: `Up to ${ISO_LIMITS.maxHeavy} heavy (non-H) atoms are supported.` };
        const valSum = heavy.reduce((s, el) => s + ISO_VALENCE[el], 0);
        const twice = valSum - H - 2 * (heavy.length - 1);
        if (twice < 0 || twice % 2) return { error: 'No neutral structure fits this formula (check the hydrogen count).' };
        return { counts, heavy, H, dou: twice / 2 };
    }

    // Graph: { el: [...], b: n×n bond orders (flat array) }
    function isoCanon(el, b, wantAut) {
        const n = el.length;
        const deg = new Array(n).fill(0), sum = new Array(n).fill(0);
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (b[i * n + j]) { deg[i]++; sum[i] += b[i * n + j]; }
        const rankOf = keys => { const u = [...new Set(keys)].sort(); return keys.map(k => u.indexOf(k)); };
        let rank = rankOf(el.map((e, i) => ISO_CODE[e] + deg[i] + sum[i]));
        for (let it = 0; it < n; it++) {
            const keys = rank.map((r, i) => {
                const ns = [];
                for (let j = 0; j < n; j++) if (b[i * n + j]) ns.push(String(rank[j] * 4 + b[i * n + j]).padStart(3, '0'));
                return String(r).padStart(3, '0') + ':' + ns.sort().join(',');
            });
            const next = rankOf(keys);
            const stable = new Set(next).size === new Set(rank).size;
            rank = next;
            if (stable) break;
        }
        const cells = [];
        [...new Set(rank)].sort((x, y) => x - y).forEach(r => cells.push(rank.map((x, i) => (x === r ? i : -1)).filter(i => i >= 0)));
        let total = 1;
        const fact = m => (m <= 1 ? 1 : m * fact(m - 1));
        cells.forEach(c => { total *= fact(c.length); });
        if (total > ISO_LIMITS.maxLabelings) return null;
        const perms = arr => {
            if (arr.length <= 1) return [arr.slice()];
            const out = [];
            arr.forEach((x, i) => perms(arr.slice(0, i).concat(arr.slice(i + 1))).forEach(p => out.push([x].concat(p))));
            return out;
        };
        const cellPerms = cells.map(perms);
        const prefix = cells.map(c => ISO_CODE[el[c[0]]] + c.length).join('');
        let best = null, bestLabs = [];
        const lab = [];
        const keyOf = () => {
            let s = '';
            for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) s += b[lab[p] * n + lab[q]];
            return s;
        };
        (function rec(ci) {
            if (ci === cells.length) {
                const k = keyOf();
                if (best === null || k < best) { best = k; bestLabs = [lab.slice()]; } else if (k === best && wantAut) bestLabs.push(lab.slice());
                return;
            }
            const base = lab.length;
            for (const p of cellPerms[ci]) {
                lab.length = base;
                p.forEach(x => lab.push(x));
                rec(ci + 1);
            }
            lab.length = base;
        })(0);
        const res = { key: prefix + '|' + best };
        if (wantAut) {
            const ref = bestLabs[0];
            res.aut = bestLabs.map(L => { const s = new Array(n); ref.forEach((a, p) => { s[a] = L[p]; }); return s; });
        }
        return res;
    }

    function isoFree(el, b, i) {
        const n = el.length;
        let s = 0;
        for (let j = 0; j < n; j++) s += b[i * n + j];
        return ISO_VALENCE[el[i]] - s;
    }
    function isoMol(el, b) {
        const n = el.length, bonds = [];
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (b[i * n + j]) bonds.push({ a: i, b: j, order: b[i * n + j] });
        return { atoms: el.map((e, i) => ({ el: e, h: isoFree(el, b, i), charge: 0 })), bonds };
    }
    // Smallest ring through bond i–j (0 if acyclic)
    function isoRingSize(n, b, i, j) {
        const dist = new Array(n).fill(-1);
        dist[i] = 0;
        const q = [i];
        while (q.length) {
            const u = q.shift();
            for (let v = 0; v < n; v++) {
                if (!b[u * n + v] || dist[v] >= 0 || (u === i && v === j)) continue;
                dist[v] = dist[u] + 1;
                q.push(v);
            }
        }
        return dist[j] < 0 ? 0 : dist[j] + 1;
    }
    /** Structures kept: no triple or cumulated bonds in rings < 8; by default
     *  no X–X heteroatom bonds, enols/imidic acids, gem-diols or hemiacetals. */
    function isoAcceptable(el, b, strict) {
        const n = el.length;
        for (let i = 0; i < n; i++) {
            let doubles = 0, inSmall = false;
            for (let j = 0; j < n; j++) {
                const o = b[i * n + j];
                if (!o) continue;
                const ring = isoRingSize(n, b, i, j);
                if (o === 3 && ring && ring < 8) return false;
                if (o === 2) { doubles++; if (ring && ring < 8) inSmall = true; }
            }
            if (doubles > 1 && inSmall) return false;
        }
        if (!strict) return true;
        for (let i = 0; i < n; i++) {
            for (let j = i + 1; j < n; j++) if (b[i * n + j] && ISO_HETERO.has(el[i]) && ISO_HETERO.has(el[j])) return false;
            if (el[i] !== 'C') continue;
            let sp2 = false, oh = 0, oSingle = 0;
            for (let j = 0; j < n; j++) {
                const o = b[i * n + j];
                if (!o) continue;
                if (o === 2 && (el[j] === 'C' || el[j] === 'N')) sp2 = true;
                if (o === 1 && (el[j] === 'O' || el[j] === 'S')) {
                    oSingle++;
                    if (isoFree(el, b, j) > 0) oh++;
                }
            }
            if (oh && sp2) return false;          // enol / imidic acid
            if (oh && oSingle > 1) return false;  // gem-diol, hemiacetal
        }
        return true;
    }

    /** Stereo units on a constitution and the number of distinct stereoisomers
     *  (orbits of the parity assignments under the graph automorphisms). */
    function isoStereo(el, b, aut) {
        const n = el.length;
        const nbrs = i => { const out = []; for (let j = 0; j < n; j++) if (b[i * n + j]) out.push(j); return out; };
        const units = [];
        for (let i = 0; i < n; i++) {
            if (el[i] !== 'C') continue;
            const ns = nbrs(i), h = isoFree(el, b, i);
            if (h > 1 || ns.length + h !== 4 || ns.some(j => b[i * n + j] !== 1)) continue;
            // Bridgehead of fused/bridged small rings: only the cis junction exists.
            if (ns.filter(j => { const r = isoRingSize(n, b, i, j); return r && r < 8; }).length >= 3) continue;
            units.push({ type: 'tet', atom: i });
        }
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
            if (b[i * n + j] !== 2 || el[i] !== 'C' || el[j] !== 'C') continue;
            const ring = isoRingSize(n, b, i, j);
            if (ring && ring < 8) continue;
            const ok = x => { const h = isoFree(el, b, x), ns = nbrs(x); return h <= 1 && ns.length + h === 3; };
            if (ok(i) && ok(j)) units.push({ type: 'db', a: i, b: j });
        }
        const sortedSign = arr => {
            const s = arr.slice().sort((x, y) => x - y);
            return permParity(arr, s);
        };
        const refOf = (x, partner, map) => {
            const others = nbrs(x).filter(j => j !== partner);
            return Math.min(...others.map(map));
        };
        const unitIndex = new Map(units.map((u, k) => [u.type === 'tet' ? 't' + u.atom : 'd' + Math.min(u.a, u.b) + '-' + Math.max(u.a, u.b), k]));
        // For each automorphism: target unit and parity flip of every unit
        const actions = aut.map(s => units.map(u => {
            if (u.type === 'tet') {
                const img = nbrs(u.atom).map(j => s[j]);
                return { to: unitIndex.get('t' + s[u.atom]), flip: sortedSign(img) };
            }
            const A = s[u.a], B = s[u.b];
            const fa = refOf(A, B, j => j) !== s[refOf(u.a, u.b, j => j)] ? 1 : 0;
            const fb = refOf(B, A, j => j) !== s[refOf(u.b, u.a, j => j)] ? 1 : 0;
            return { to: unitIndex.get('d' + Math.min(A, B) + '-' + Math.max(A, B)), flip: fa ^ fb };
        }));
        const k = units.length;
        if (k > ISO_LIMITS.maxStereoUnits) return { units, configs: null, count: null };
        const canonOf = m => {
            let canon = m;
            for (const act of actions) {
                let img = 0;
                for (let u = 0; u < k; u++) if (((m >> u) & 1) ^ act[u].flip) img |= 1 << act[u].to;
                if (img < canon) canon = img;
            }
            return canon;
        };
        const seen = new Set(), configs = [];
        for (let m = 0; m < (1 << k); m++) {
            const canon = canonOf(m);
            if (!seen.has(canon)) { seen.add(canon); configs.push(canon); }
        }
        // Units whose flip leaves the stereoisomer unchanged are not written.
        const onlyFlips = (act, i) => act[i].to === i && act[i].flip && act.every((x, j) => j === i || (x.to === j && !x.flip));
        const silentMask = units.reduce((acc, u, i) => (actions.some(act => onlyFlips(act, i)) ? acc | (1 << i) : acc), 0);
        const silent = () => silentMask;
        // A centre that some automorphism fixes while inverting its parity is
        // pseudo-asymmetric or ring cis/trans: plain R/S labels do not apply.
        // (An automorphism that only inverts that centre just shows it is not stereogenic.)
        const pseudo = units.some((u, i) => u.type === 'tet' && !((silentMask >> i) & 1) && actions.some(act => act[i].to === i && act[i].flip));
        return { units, configs, count: configs.length, silent, pseudo };
    }

    // SMILES for one parity assignment (tet: '@' for 0; db: cis refs for 1)
    function isoStereoSmiles(el, b, units, mask, silent) {
        const mol = isoMol(el, b), n = el.length;
        const nb = neighbors(mol), rings = findRings(mol, nb);
        units.forEach((u, k) => { if (u.type === 'tet' && !((silent >> k) & 1)) mol.atoms[u.atom].chiral = (mask >> k) & 1 ? '@@' : '@'; });
        const st = stereoAnalysis(mol, nb, rings);
        const ref = (x, p) => { let r = Infinity; for (let j = 0; j < n; j++) if (b[x * n + j] && j !== p) r = Math.min(r, j); return r; };
        const doubles = [];
        units.forEach((u, k) => {
            if (u.type !== 'db' || ((silent >> k) & 1)) return;
            const d = st.doubles.find(x => (x.a === u.a && x.b === u.b) || (x.a === u.b && x.b === u.a));
            if (!d) return;
            const cis = (mask >> k) & 1;
            const flipA = d.hiA !== ref(d.a, d.b), flipB = d.hiB !== ref(d.b, d.a);
            doubles.push({ ...d, descriptor: (cis ^ flipA ^ flipB) ? 'Z' : 'E' });
        });
        return toSmiles(mol, { doubles });
    }

    const ISO_CLASS = ['acid', 'ester', 'amide', 'nitrile', 'aldehyde', 'ketone', 'alcohol', 'phenol', 'thiol', 'amine', 'ether', 'halide', 'aromatic', 'alkyne', 'alkene'];
    function isoDescribe(mol) {
        const nb = neighbors(mol), rings = findRings(mol, nb);
        const groups = functionalGroups(mol, nb, rings);
        const r = iupacName(mol, nb, rings);
        const top = groups.slice().sort((x, y) => ISO_CLASS.indexOf(x.id) - ISO_CLASS.indexOf(y.id))[0];
        const cls = top ? top.label.replace(/\s*\(.*\)$/, '') : rings.length ? 'Cycloalkane' : 'Alkane';
        return { name: r.error ? null : r.name, cls, classId: top ? top.id : 'alkane', groups: groups.map(g => g.label), rings: rings.length, smiles: toSmiles(mol) };
    }

    /**
     * Generator behind enumerateIsomers/enumerateIsomersAsync. Yields
     * { phase, done, states } progress objects; returns the result.
     * opts: { stereo: bool, strict: bool (default true), maxResults, maxStates }
     */
    function* isomerSteps(formulaText, opts) {
        opts = opts || {};
        const strict = opts.strict !== false;
        const maxResults = opts.maxResults || ISO_LIMITS.maxResults, maxStates = opts.maxStates || ISO_LIMITS.maxStates;
        const f = parseIsomerFormula(formulaText);
        if (f.error) return { error: f.error, isomers: [], count: 0 };
        const n = f.heavy.length;
        let truncated = false, ops = 0;
        const tick = function* (phase, states) { if (++ops % 200 === 0) yield { phase, states }; };
        const keyed = (el, b, map) => {
            const c = isoCanon(el, b, false);
            const key = c ? c.key : 'S|' + toSmiles(isoMol(el, b));
            if (map.has(key)) return false;
            map.set(key, { el, b });
            return true;
        };
        // Trees: add one remaining atom at a time, single-bonded to a free atom.
        let level = new Map();
        const remainingAfter = used => { const r = f.heavy.slice(); used.forEach(e => r.splice(r.indexOf(e), 1)); return r; };
        for (const e of new Set(f.heavy)) keyed([e], [0], level);
        for (let size = 1; size < n; size++) {
            const next = new Map();
            for (const { el, b } of level.values()) {
                const rest = [...new Set(remainingAfter(el))];
                for (const e of rest) for (let i = 0; i < size; i++) {
                    if (isoFree(el, b, i) < 1) continue;
                    if (strict && ISO_HETERO.has(e) && ISO_HETERO.has(el[i])) continue;
                    const m = size + 1, nb2 = new Array(m * m).fill(0);
                    for (let p = 0; p < size; p++) for (let q = 0; q < size; q++) nb2[p * m + q] = b[p * size + q];
                    nb2[i * m + size] = nb2[size * m + i] = 1;
                    keyed(el.concat([e]), nb2, next);
                    yield* tick('trees', next.size);
                    if (next.size > maxStates) { truncated = true; break; }
                }
            }
            level = next;
        }
        level = new Map([...level].filter(([, g]) => g.el.every((e, i) => isoFree(g.el, g.b, i) >= 0)));
        // Unsaturation: bond-order increase or ring closure, one unit per level.
        for (let d = 0; d < f.dou; d++) {
            const next = new Map();
            for (const { el, b } of level.values()) {
                for (let i = 0; i < n; i++) {
                    if (isoFree(el, b, i) < 1) continue;
                    for (let j = i + 1; j < n; j++) {
                        if (isoFree(el, b, j) < 1) continue;
                        const o = b[i * n + j];
                        if (o >= 3) continue;
                        if (!o && strict && ISO_HETERO.has(el[i]) && ISO_HETERO.has(el[j])) continue;
                        const b2 = b.slice();
                        b2[i * n + j] = b2[j * n + i] = o + 1;
                        keyed(el, b2, next);
                        yield* tick('unsaturation', next.size);
                    }
                }
                if (next.size > maxStates) { truncated = true; break; }
            }
            level = next;
        }
        const isomers = [];
        for (const { el, b } of level.values()) {
            if (!isoAcceptable(el, b, strict)) continue;
            if (isomers.length >= maxResults) { truncated = true; break; }
            const mol = isoMol(el, b);
            const item = isoDescribe(mol);
            if (opts.stereo) {
                const c = isoCanon(el, b, true);
                const st = c ? isoStereo(el, b, c.aut) : { units: [], configs: null, count: null };
                item.stereoCount = st.count;
                item.stereoisomers = [];
                if (st.configs && st.count > 1) {
                    st.configs.forEach(mask => {
                        let smiles = isoStereoSmiles(el, b, st.units, mask, st.silent(mask)), name = null;
                        try { const a = analyzeSmiles(smiles); name = a.name; smiles = a.smiles; } catch (_) { /* keep raw */ }
                        if (name && st.pseudo) name = name.replace(/^\([^)]*\)-/, '');
                        item.stereoisomers.push({ smiles, name });
                    });
                    const seenNames = {};
                    item.stereoisomers.forEach(s => { if (s.name) seenNames[s.name] = (seenNames[s.name] || 0) + 1; });
                    let k = 0;
                    item.stereoisomers.forEach(s => { if (s.name && seenNames[s.name] > 1) s.name += ` (stereoisomer ${++k})`; });
                }
            }
            isomers.push(item);
            yield* tick('describe', isomers.length);
        }
        isomers.sort((x, y) => (x.rings > 0) - (y.rings > 0) || ISO_CLASS.indexOf(x.classId) - ISO_CLASS.indexOf(y.classId) ||
            x.smiles.length - y.smiles.length || (x.smiles < y.smiles ? -1 : x.smiles > y.smiles ? 1 : 0));
        const stereoTotal = opts.stereo && isomers.every(i => i.stereoCount !== null)
            ? isomers.reduce((s, i) => s + Math.max(1, i.stereoCount), 0) : null;
        return { formula: formulaText, dou: f.dou, count: isomers.length, stereoCount: stereoTotal, isomers, truncated };
    }
    function enumerateIsomers(formulaText, opts) {
        const it = isomerSteps(formulaText, opts);
        for (;;) { const r = it.next(); if (r.done) return r.value; }
    }
    /** Time-sliced so the page stays responsive. opts.onProgress(p), opts.signal ({ aborted }). */
    function enumerateIsomersAsync(formulaText, opts) {
        opts = opts || {};
        const it = isomerSteps(formulaText, opts), slice = opts.sliceMs || 12;
        const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
        return new Promise((resolve, reject) => {
            const run = () => {
                if (opts.signal && opts.signal.aborted) { resolve({ aborted: true, isomers: [], count: 0 }); return; }
                const t0 = now();
                try {
                    for (;;) {
                        const r = it.next();
                        if (r.done) { resolve(r.value); return; }
                        if (opts.onProgress) opts.onProgress(r.value);
                        if (now() - t0 > slice) break;
                    }
                } catch (err) { reject(err); return; }
                setTimeout(run, 0);
            };
            run();
        });
    }

    return {
        Z, MASS, allowedValences, implicitH, neighbors, findRings, perceiveAromatic, parseSmiles, layout,
        enforceDouble, cipCompare, stereoAnalysis, classify, functionalGroups, formula, toSmiles, iupacName,
        analyze, fromSmiles, analyzeSmiles, nameSmiles, canonicalSmiles, permParity,
        parseIsomerFormula, enumerateIsomers, enumerateIsomersAsync, isomerSteps,
    };
})();
if (typeof window !== 'undefined') window.OrganicChem = OrganicChem;

// ═══════════════════════════════════════════════════════════════
//  Builder UI
// ═══════════════════════════════════════════════════════════════
if (typeof document !== 'undefined') (function () {
    'use strict';

    const CV = window.ChemVerse;
    const OC = OrganicChem;
    const WORLD_W = 800, WORLD_H = 450, BOND = 62, H_DIST = 32;

    // Element look: radius (world px) and palette tokens for fill and label text.
    const ATOM_STYLE = {
        C: { r: 16, color: 'muted', text: 'muted-strong' }, O: { r: 14, color: 'data-red', text: 'text-red' },
        N: { r: 14, color: 'data-blue', text: 'text-blue' }, S: { r: 15, color: 'data-amber', text: 'text-amber' },
        Cl: { r: 14, color: 'data-green', text: 'text-green' }, Br: { r: 15, color: 'data-violet', text: 'text-violet' },
        F: { r: 12, color: 'data-teal', text: 'text-teal' }, I: { r: 16, color: 'data-pink', text: 'text-violet' },
        P: { r: 15, color: 'data-orange', text: 'text-orange' }, B: { r: 14, color: 'data-orange', text: 'text-orange' },
        H: { r: 8, color: 'muted', text: 'muted' }
    };
    const PICKER_ELEMENTS = ['C', 'O', 'N', 'S', 'Cl', 'Br', 'F', 'I', 'P', 'H'];
    const FG_COLOR = {
        acid: 'data-red', ester: 'data-orange', amide: 'data-violet', nitrile: 'data-violet', aldehyde: 'data-amber',
        ketone: 'data-amber', alcohol: 'data-red', phenol: 'data-red', thiol: 'data-amber', amine: 'data-blue',
        ether: 'data-teal', halide: 'data-green', aromatic: 'data-green', alkene: 'data-green', alkyne: 'data-teal'
    };
    const PRESET_SMILES = { 'acetic-acid': 'CC(=O)O', benzene: 'c1ccccc1' };

    const $ = id => document.getElementById(id);
    let atoms = [], bonds = [], selectedAtom = null, dragAtom = null, tool = 'C', bondOrder = 1;
    let analysis = null, ready = false;
    const listeners = new Set();

    const canvas = $('org-canvas');
    const elementPicker = $('org-element'), selectedPicker = $('org-selected'), targetPicker = $('org-bond-target');
    const orderPicker = $('org-bond-order'), connectButton = $('org-connect'), removeButton = $('org-remove');
    const stereoButton = $('org-stereo'), hideHBox = $('org-hide-h');
    const summary = $('org-summary');
    const atomButtons = document.querySelectorAll('.atom-btn'), bondButtons = document.querySelectorAll('.bond-btn');
    const smilesForm = $('smiles-form'), smilesInput = $('smiles-input'), smilesMsg = $('smiles-msg');

    const urlState = CV.state.read({ smiles: '', molecule: '', hideH: false });
    hideHBox.checked = urlState.hideH;

    // ─── Canvas platform ───
    let view = null;
    const loop = CV.canvas.loop(() => { render(); });
    view = CV.canvas.setup(canvas, { aspect: WORLD_W / WORLD_H, onResize: () => loop.invalidate() });
    CV.canvas.a11y(canvas, { label: 'Organic molecule canvas', role: 'application', summaryEl: summary });
    const draw = () => loop.invalidate();
    const k = () => (view && view.width ? view.width / WORLD_W : 1);
    const sizeScale = () => Math.max(0.62, Math.min(1.25, k()));

    // ─── Pickers ───
    for (const symbol of PICKER_ELEMENTS) elementPicker.add(new Option(symbol, symbol));
    function selectElement(symbol) {
        tool = elementPicker.value = symbol;
        atomButtons.forEach(button => {
            const active = button.dataset.atom === tool;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }
    function selectOrder(order) {
        bondOrder = Number(order);
        orderPicker.value = String(order);
        bondButtons.forEach(button => {
            const active = Number(button.dataset.bond) === bondOrder;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }
    elementPicker.addEventListener('change', () => selectElement(elementPicker.value));
    orderPicker.addEventListener('change', () => selectOrder(orderPicker.value));
    atomButtons.forEach(button => button.addEventListener('click', () => selectElement(button.dataset.atom)));
    bondButtons.forEach(button => button.addEventListener('click', () => selectOrder(button.dataset.bond)));
    selectElement('C');
    selectOrder(1);

    selectedPicker.addEventListener('change', () => {
        selectedAtom = selectedPicker.value === '' ? null : Number(selectedPicker.value);
        draw(); updateCanvasControls();
    });
    connectButton.addEventListener('click', () => {
        if (selectedAtom === null || targetPicker.value === '') return;
        const target = Number(targetPicker.value);
        setBond(selectedAtom, target, bondOrder);
        draw(); updateInfo(`Set a ${orderPicker.selectedOptions[0].textContent.toLowerCase()} bond between atoms ${selectedAtom + 1} and ${target + 1}.`);
    });
    removeButton.addEventListener('click', removeSelected);
    stereoButton.addEventListener('click', cycleStereo);
    hideHBox.addEventListener('change', () => { CV.state.write({ hideH: hideHBox.checked }, { defaults: { hideH: false } }); draw(); });
    $('org-add').addEventListener('click', () => {
        const grid = Array.from({ length: 77 }, (_, i) => ({ x: 55 + (i % 11) * 69, y: 45 + Math.floor(i / 11) * 60 }));
        const point = grid.find(({ x, y }) => atoms.every(atom => Math.hypot(x - atom.x, y - atom.y) > 35));
        if (point) placeAtom(point.x, point.y);
        else summary.textContent = 'No clear space. Remove or move an atom before placing another.';
    });

    function updateCanvasControls(message = '') {
        const previousTarget = targetPicker.value;
        const options = () => atoms.map((atom, i) => new Option(`${i + 1}. ${atom.el}`, String(i)));
        selectedPicker.replaceChildren(new Option('None', ''), ...options());
        selectedPicker.value = selectedAtom === null ? '' : String(selectedAtom);
        const targets = options().filter(option => option.value !== selectedPicker.value);
        targetPicker.replaceChildren(...targets);
        if (targets.some(option => option.value === previousTarget)) targetPicker.value = previousTarget;
        connectButton.disabled = selectedAtom === null || !targets.length;
        removeButton.disabled = selectedAtom === null;
        stereoButton.disabled = selectedAtom === null || !stereoCentreAt(selectedAtom);
        const selection = selectedAtom === null ? '' : ` Selected atom ${selectedAtom + 1}: ${atoms[selectedAtom].el}.`;
        summary.textContent = [message, `${atoms.length} atoms, ${bonds.length} bonds.${selection}`].filter(Boolean).join(' ');
    }

    // ─── Graph edits ───
    const neighborsOf = i => bonds.filter(b => b.a === i || b.b === i).map(b => (b.a === i ? b.b : b.a));
    function setBond(a, b, order) {
        const current = bonds.find(bond => (bond.a === a && bond.b === b) || (bond.a === b && bond.b === a));
        if (current) current.order = order;
        else bonds.push({ a, b, order });
        delete atoms[a].chiral; delete atoms[b].chiral;
    }
    function placeAtom(x, y) {
        const index = atoms.push({ el: tool, x, y }) - 1;
        if (selectedAtom !== null) {
            setBond(selectedAtom, index, bondOrder);
            selectedAtom = null;
        } else selectedAtom = index;
        draw(); updateInfo();
    }
    function removeSelected() {
        if (selectedAtom === null) return;
        const removed = selectedAtom;
        neighborsOf(removed).forEach(n => delete atoms[n].chiral);
        atoms.splice(removed, 1);
        bonds = bonds.filter(bond => bond.a !== removed && bond.b !== removed).map(({ a, b, order }) => ({
            a: a > removed ? a - 1 : a, b: b > removed ? b - 1 : b, order
        }));
        selectedAtom = null;
        draw(); updateInfo();
    }
    function clearAll() { atoms = []; bonds = []; selectedAtom = null; }

    // Directions (radians) for k new bonds from atom i, in its widest free arcs.
    function freeDirections(i, count) {
        const a = atoms[i];
        const used = neighborsOf(i).map(n => Math.atan2(atoms[n].y - a.y, atoms[n].x - a.x));
        if (!used.length) return Array.from({ length: count }, (_, t) => -Math.PI / 2 + t * 2 * Math.PI / count);
        if (used.length === 1) {
            const back = used[0];
            if (count === 1) return [back + Math.PI];
            return Array.from({ length: count }, (_, t) => back + (t + 1) * 2 * Math.PI / (count + 1));
        }
        // split the free circle among gaps in proportion to their size
        const sorted = used.map(x => (x + 4 * Math.PI) % (2 * Math.PI)).sort((p, q) => p - q);
        const gaps = sorted.map((x, t) => ({ start: x, size: (t + 1 < sorted.length ? sorted[t + 1] : sorted[0] + 2 * Math.PI) - x, n: 0 }));
        for (let t = 0; t < count; t++) {
            gaps.sort((p, q) => q.size / (q.n + 1) - p.size / (p.n + 1));
            gaps[0].n++;
        }
        const out = [];
        gaps.forEach(g => { for (let t = 0; t < g.n; t++) out.push(g.start + g.size * (t + 1) / (g.n + 1)); });
        return out;
    }
    function addHydrogens(i, count) {
        const dirs = freeDirections(i, count), a = atoms[i];
        dirs.forEach(d => {
            atoms.push({ el: 'H', x: clampX(a.x + H_DIST * Math.cos(d)), y: clampY(a.y + H_DIST * Math.sin(d)) });
            bonds.push({ a: i, b: atoms.length - 1, order: 1 });
        });
    }
    function bondSum(i) { return bonds.reduce((s, b) => s + (b.a === i || b.b === i ? b.order : 0), 0); }
    function autoAddH(silent) {
        const origLen = atoms.length;
        for (let i = 0; i < origLen; i++) {
            const atom = atoms[i];
            if (atom.el === 'H') continue;
            const need = OC.implicitH(atom.el, atom.charge || 0, bondSum(i));
            if (need > 0) addHydrogens(i, need);
        }
        if (silent !== true) { draw(); updateInfo(); }
    }
    const clampX = x => Math.max(20, Math.min(WORLD_W - 20, x));
    const clampY = y => Math.max(20, Math.min(WORLD_H - 20, y));

    // ─── Engine bridge ───
    function engineView() {
        const map = atoms.map(() => -1), back = [];
        const nbr = atoms.map(() => []);
        bonds.forEach(b => { nbr[b.a].push(b); nbr[b.b].push(b); });
        const implicit = atoms.map((at, i) => at.el === 'H' && !at.charge && nbr[i].length === 1 && nbr[i][0].order === 1 &&
            atoms[nbr[i][0].a === i ? nbr[i][0].b : nbr[i][0].a].el !== 'H');
        atoms.forEach((at, i) => { if (!implicit[i]) { map[i] = back.length; back.push(i); } });
        const mol = { atoms: back.map(i => ({ el: atoms[i].el, charge: atoms[i].charge || 0, h: 0 })), bonds: [] };
        bonds.forEach(b => {
            if (implicit[b.a]) mol.atoms[map[b.b]].h++;
            else if (implicit[b.b]) mol.atoms[map[b.a]].h++;
            else mol.bonds.push({ a: map[b.a], b: map[b.b], order: b.order });
        });
        back.forEach((i, e) => {
            const at = atoms[i];
            if (!at.chiral) return;
            const sorted = neighborsOf(i).sort((p, q) => p - q);
            if (sorted.length !== 4) return;
            const from = sorted.map(n => (map[n] >= 0 ? map[n] : 'H'));
            if (from.filter(x => x === 'H').length > 1) return;
            const to = from.filter(x => x !== 'H').concat(from.includes('H') ? ['H'] : []);
            const p = OC.permParity(from, to);
            if (p >= 0) mol.atoms[e].chiral = p ? (at.chiral === '@' ? '@@' : '@') : at.chiral;
        });
        let valid = true, complete = true;
        atoms.forEach((at, i) => {
            const allowed = OC.allowedValences(at.el, at.charge || 0), s = bondSum(i);
            if (s > Math.max(...allowed)) valid = false;
            if (!allowed.includes(s)) complete = false;
        });
        const coords = back.map(i => ({ x: atoms[i].x, y: atoms[i].y }));
        return { mol, map, back, coords, valid, complete };
    }

    function loadMolecule(mol, coords, label) {
        clearAll();
        const xs = coords.map(p => p.x), ys = coords.map(p => p.y);
        const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
        const pad = 1.0;
        const scale = Math.min(BOND, (WORLD_W - 60) / Math.max(0.01, maxX - minX + 2 * pad * 0.5), (WORLD_H - 60) / Math.max(0.01, maxY - minY + pad));
        const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
        mol.atoms.forEach((a, i) => {
            const at = { el: a.el, x: clampX(WORLD_W / 2 + (coords[i].x - cx) * scale), y: clampY(WORLD_H / 2 + (coords[i].y - cy) * scale) };
            if (a.charge) at.charge = a.charge;
            if (a.chiral) at.chiral = a.chiral;
            atoms.push(at);
        });
        mol.bonds.forEach(b => bonds.push({ a: b.a, b: b.b, order: b.order }));
        mol.atoms.forEach((a, i) => { if (a.h) addHydrogens(i, a.h); });
        draw(); updateInfo(label || '');
    }

    function loadSmiles(text, opts) {
        opts = opts || {};
        let parsed;
        try { parsed = OC.fromSmiles(text); } catch (err) {
            smilesMsg.textContent = err.message;
            smilesMsg.classList.add('is-error');
            smilesInput.setAttribute('aria-invalid', 'true');
            return false;
        }
        smilesInput.removeAttribute('aria-invalid');
        smilesMsg.classList.remove('is-error');
        smilesMsg.textContent = opts.quiet ? '' : `Loaded ${parsed.mol.atoms.length} heavy atoms from SMILES.`;
        loadMolecule(parsed.mol, parsed.coords);
        return true;
    }
    smilesForm.addEventListener('submit', e => { e.preventDefault(); loadSmiles(smilesInput.value); });
    $('smiles-examples').addEventListener('change', e => {
        if (!e.target.value) return;
        smilesInput.value = e.target.value;
        loadSmiles(e.target.value);
        e.target.value = '';
    });

    // ─── Isomers from a formula ───
    const isoForm = $('iso-form'), isoInput = $('iso-formula'), isoStatus = $('iso-status'), isoList = $('iso-list');
    const isoStereo = $('iso-stereo'), isoUnstable = $('iso-unstable'), isoRun = $('iso-run');
    let isoJob = null;
    function isoRow(label, unnamed, meta, smiles, stereo) {
        const li = document.createElement('li');
        li.className = 'iso-item' + (stereo ? ' is-stereo' : '');
        const name = document.createElement('span');
        name.className = 'iso-name' + (unnamed ? ' is-unnamed' : '');
        name.textContent = label;
        const info = document.createElement('span');
        info.className = 'iso-meta';
        const code = document.createElement('code');
        code.textContent = smiles;
        info.append(meta ? meta + ' · ' : '', code);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'iso-load';
        btn.textContent = 'Load';
        btn.setAttribute('aria-label', `Load ${unnamed ? smiles : label} into the builder`);
        btn.addEventListener('click', () => {
            smilesInput.value = smiles;
            if (loadSmiles(smiles, { quiet: true })) smilesMsg.textContent = `Loaded ${unnamed ? smiles : label}.`;
        });
        li.append(name, btn, info);
        return li;
    }
    function renderIsomers(r) {
        const rows = [];
        r.isomers.forEach(iso => {
            const unnamed = !iso.name;
            const extra = iso.stereoCount > 1 ? ` · ${iso.stereoCount} stereoisomers` : '';
            rows.push(isoRow(iso.name || 'Name not supported', unnamed, iso.cls + extra, iso.smiles, false));
            (iso.stereoisomers || []).forEach(st => rows.push(isoRow(st.name || 'Name not supported', !st.name, 'Stereoisomer', st.smiles, true)));
        });
        isoList.replaceChildren(...rows);
        isoList.hidden = !rows.length;
    }
    function runIsomers() {
        if (isoJob) isoJob.aborted = true;
        const job = isoJob = { aborted: false };
        const text = isoInput.value.trim();
        const parsed = OC.parseIsomerFormula(text);
        if (parsed.error) {
            isoInput.setAttribute('aria-invalid', 'true');
            isoStatus.classList.add('is-error');
            isoStatus.textContent = parsed.error;
            isoList.hidden = true;
            return Promise.resolve(null);
        }
        isoInput.removeAttribute('aria-invalid');
        isoStatus.classList.remove('is-error');
        isoStatus.textContent = 'Enumerating…';
        isoList.setAttribute('aria-busy', 'true');
        isoRun.disabled = true;
        const opts = { stereo: isoStereo.checked, strict: !isoUnstable.checked, signal: job };
        return OC.enumerateIsomersAsync(text, opts).then(r => {
            if (job.aborted || r.aborted) return null;
            renderIsomers(r);
            const n = r.count, word = n === 1 ? 'isomer' : 'isomers';
            let msg = `${text}: ${r.truncated ? 'at least ' : ''}${n} constitutional ${word}`;
            if (r.stereoCount !== null && r.stereoCount !== undefined) msg += `, ${r.stereoCount} counting stereoisomers`;
            msg += ` (degree of unsaturation ${r.dou}).`;
            if (r.truncated) msg += ` Limit reached: only the first ${n} are listed.`;
            isoStatus.textContent = msg;
            return r;
        }).catch(err => {
            isoStatus.classList.add('is-error');
            isoStatus.textContent = 'Enumeration failed: ' + err.message;
            return null;
        }).finally(() => {
            if (isoJob === job) { isoRun.disabled = false; isoList.removeAttribute('aria-busy'); }
        });
    }
    isoForm.addEventListener('submit', e => { e.preventDefault(); runIsomers(); });
    [isoStereo, isoUnstable].forEach(box => box.addEventListener('change', () => { if (isoInput.value.trim()) runIsomers(); }));

    // ─── Quick builds ───
    document.querySelectorAll('.quick-btn').forEach(b => b.addEventListener('click', () => {
        if (b.dataset.chain) buildChain(+b.dataset.chain);
        else if (b.dataset.preset) buildPreset(b.dataset.preset);
    }));
    $('btn-clear').addEventListener('click', () => { clearAll(); draw(); updateInfo(); });
    $('btn-add-h').addEventListener('click', autoAddH);

    function buildChain(n) {
        clearAll();
        const x0 = WORLD_W / 2 - (n - 1) * 40;
        for (let i = 0; i < n; i++) {
            atoms.push({ el: 'C', x: x0 + i * 80, y: 225 + (i % 2) * 30 });
            if (i > 0) bonds.push({ a: i - 1, b: i, order: 1 });
        }
        autoAddH(true); draw(); updateInfo();
    }
    function buildPreset(name) {
        const record = typeof MOLECULE_RECORDS !== 'undefined' && Object.hasOwn(MOLECULE_RECORDS, name) ? MOLECULE_RECORDS[name] : null;
        if (record && record.layout) {
            clearAll();
            const symbols = { 1: 'H', 6: 'C', 7: 'N', 8: 'O', 9: 'F', 16: 'S', 17: 'Cl', 35: 'Br' };
            atoms = record.layout.map(([x, y], i) => ({ el: symbols[record.atoms[i].z] || 'C', x, y }));
            bonds = record.bonds.filter(([a, b]) => a < atoms.length && b < atoms.length).map(([a, b, order]) => ({ a, b, order }));
            autoAddH(true); draw(); updateInfo();
            return true;
        }
        const smi = PRESET_SMILES[name] || (record && record.smiles);
        if (smi) return loadSmiles(smi, { quiet: true });
        return false;
    }

    // ─── Stereo ───
    function stereoCentreAt(i) {
        return analysis && analysis.stereoB && analysis.stereoB.centres.find(c => c.atom === i);
    }
    function cycleStereo() {
        if (selectedAtom === null) return;
        const centre = stereoCentreAt(selectedAtom);
        if (!centre) { updateInfo(`Atom ${selectedAtom + 1} is not a stereocentre.`); return; }
        const at = atoms[selectedAtom];
        at.chiral = !at.chiral ? '@' : at.chiral === '@' ? '@@' : undefined;
        if (!at.chiral) delete at.chiral;
        updateInfo();
        const now = stereoCentreAt(selectedAtom);
        updateInfo(`Atom ${selectedAtom + 1}: ${now && now.descriptor ? 'set to ' + now.descriptor : 'configuration cleared'}.`);
        draw();
    }

    // ─── Pointer + keyboard ───
    const toWorld = evt => { const p = view.toLocal(evt), s = k(); return { x: p.x / s, y: p.y / s }; };
    function findAtom(x, y) {
        const s = k(), hide = hideHBox.checked;
        for (let i = atoms.length - 1; i >= 0; i--) {
            const a = atoms[i];
            if (hide && a.el === 'H') continue;
            const r = (ATOM_STYLE[a.el] || ATOM_STYLE.C).r * sizeScale() + 6;
            if (Math.hypot((a.x - x) * s, (a.y - y) * s) < r) return i;
        }
        return null;
    }
    canvas.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        const { x, y } = toWorld(event);
        const hit = findAtom(x, y);
        if (hit === null) { placeAtom(clampX(x), clampY(y)); return; }
        if (selectedAtom !== null && selectedAtom !== hit) {
            setBond(selectedAtom, hit, bondOrder);
            selectedAtom = null;
        } else {
            selectedAtom = dragAtom = hit;
            canvas.setPointerCapture(event.pointerId);
        }
        draw(); updateInfo();
    });
    canvas.addEventListener('pointermove', event => {
        if (dragAtom === null || !canvas.hasPointerCapture(event.pointerId)) return;
        const { x, y } = toWorld(event);
        moveAtom(dragAtom, x, y);
    });
    canvas.addEventListener('lostpointercapture', () => {
        if (dragAtom !== null) { dragAtom = null; updateInfo(); }
    });
    canvas.addEventListener('keydown', event => {
        if (selectedAtom === null) return;
        if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault();
            removeSelected();
            return;
        }
        const delta = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[event.key];
        if (!delta) return;
        event.preventDefault();
        const atom = atoms[selectedAtom];
        moveAtom(selectedAtom, atom.x + delta[0], atom.y + delta[1]);
        updateInfo(`Moved atom ${selectedAtom + 1}: ${atom.el} to ${Math.round(atom.x)}, ${Math.round(atom.y)}.`);
    });
    function moveAtom(i, x, y) {
        const atom = atoms[i], nx = clampX(x), ny = clampY(y), dx = nx - atom.x, dy = ny - atom.y;
        atom.x = nx; atom.y = ny;
        // hydrogens ride along with their atom
        neighborsOf(i).forEach(n => {
            if (atoms[n].el === 'H' && neighborsOf(n).length === 1) { atoms[n].x = clampX(atoms[n].x + dx); atoms[n].y = clampY(atoms[n].y + dy); }
        });
        draw();
    }
    function cycleSelection(step) {
        if (!atoms.length) return;
        const hide = hideHBox.checked;
        let i = selectedAtom === null ? (step > 0 ? -1 : atoms.length) : selectedAtom;
        for (let t = 0; t < atoms.length; t++) {
            i = (i + step + atoms.length) % atoms.length;
            if (!(hide && atoms[i].el === 'H')) break;
        }
        selectedAtom = i;
        draw(); updateCanvasControls();
    }

    CV.shortcuts.register('1', 'Single bond', () => selectOrder(1));
    CV.shortcuts.register('2', 'Double bond', () => selectOrder(2));
    CV.shortcuts.register('3', 'Triple bond', () => selectOrder(3));
    CV.shortcuts.register(']', 'Select next atom', () => cycleSelection(1));
    CV.shortcuts.register('[', 'Select previous atom', () => cycleSelection(-1));
    CV.shortcuts.register('h', 'Add hydrogens to fill valences', () => autoAddH());
    CV.shortcuts.register('r', 'Cycle R/S at the selected stereocentre', cycleStereo);
    CV.shortcuts.register('v', 'Show or hide hydrogens', () => { hideHBox.checked = !hideHBox.checked; hideHBox.dispatchEvent(new Event('change')); });
    CV.shortcuts.register('/', 'Type a SMILES string', () => smilesInput.focus());

    // ─── Drawing ───
    function render() {
        if (!view) return;
        const ctx = view.ctx, w = view.width, h = view.height, s = k(), sz = sizeScale();
        const P = CV.palette, hide = hideHBox.checked;
        ctx.clearRect(0, 0, w, h);
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, P.card); bg.addColorStop(1, '#F6F6F9');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
        const X = a => a.x * s, Y = a => a.y * s;
        const hidden = i => hide && atoms[i].el === 'H';

        ctx.strokeStyle = P.alpha(P.ink, 0.45); ctx.lineWidth = 2;
        bonds.forEach(b => {
            if (hidden(b.a) || hidden(b.b)) return;
            const aa = atoms[b.a], bb = atoms[b.b];
            const dx = X(bb) - X(aa), dy = Y(bb) - Y(aa), len = Math.hypot(dx, dy) || 1;
            const nx = -dy / len * 3 * sz, ny = dx / len * 3 * sz;
            const line = (ox, oy) => { ctx.beginPath(); ctx.moveTo(X(aa) + ox, Y(aa) + oy); ctx.lineTo(X(bb) + ox, Y(bb) + oy); ctx.stroke(); };
            if (b.order === 1) line(0, 0);
            else if (b.order === 2) { line(nx, ny); line(-nx, -ny); } else { line(0, 0); line(nx * 2, ny * 2); line(-nx * 2, -ny * 2); }
        });

        const st = analysis && analysis.stereoB;
        atoms.forEach((a, i) => {
            if (hidden(i)) return;
            const d = ATOM_STYLE[a.el] || ATOM_STYLE.C, r = d.r * sz, col = P.get(d.color);
            ctx.beginPath(); ctx.arc(X(a), Y(a), r, 0, Math.PI * 2);
            ctx.fillStyle = P.alpha(col, i === selectedAtom ? 0.5 : 0.2);
            ctx.fill();
            ctx.strokeStyle = i === selectedAtom ? P.accent : col;
            ctx.lineWidth = i === selectedAtom ? 2.5 : 1.5;
            ctx.stroke();
            let label = a.el;
            if (hide && a.el !== 'C') {
                const nH = neighborsOf(i).filter(n => atoms[n].el === 'H').length;
                if (nH) label += 'H' + (nH > 1 ? nH : '');
            }
            if (a.charge) label += a.charge > 0 ? '+' : '−';
            ctx.fillStyle = P.get(d.text);
            ctx.font = P.font(Math.round((d.r > 12 ? 14 : 11) * sz), 600);
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(label, X(a), Y(a));
        });

        if (st) {
            ctx.font = P.font(Math.round(13 * sz), 700);
            ctx.fillStyle = P.get('text-violet');
            st.centres.forEach(c => {
                const a = atoms[c.atom], r = (ATOM_STYLE[a.el] || ATOM_STYLE.C).r * sz;
                ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
                ctx.fillText(c.descriptor ? '(' + c.descriptor + ')' : '*', X(a) + r * 0.7, Y(a) - r * 0.7);
            });
            st.doubles.forEach(d => {
                if (!d.descriptor) return;
                const A = atoms[d.a], B = atoms[d.b];
                const mx = (X(A) + X(B)) / 2, my = (Y(A) + Y(B)) / 2, dx = X(B) - X(A), dy = Y(B) - Y(A), L = Math.hypot(dx, dy) || 1;
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(d.descriptor, mx - dy / L * 14 * sz, my + dx / L * 14 * sz);
            });
        }

        if (atoms.length === 0) CV.chart.placeholder(ctx, { x: 0, y: 0, w, h }, 'Place an atom or type a SMILES string');
    }

    // ─── Analysis panel ───
    function setText(id, text) { $(id).textContent = text; }
    function muted(text) { const span = document.createElement('span'); span.className = 'muted-note'; span.textContent = text; return span; }

    function updateInfo(message) {
        const v = atoms.length ? engineView() : null;
        analysis = null;
        let connected = true;
        if (v) {
            const res = OC.analyze(v.mol, { coords: v.coords, complete: v.valid && v.complete });
            connected = res.fragments === 1;
            const mapStereo = st => ({
                centres: st.centres.map(c => Object.assign({}, c, { atom: v.back[c.atom] })),
                doubles: st.doubles.map(d => Object.assign({}, d, { a: v.back[d.a], b: v.back[d.b] }))
            });
            analysis = Object.assign(res, { view: v, stereoB: mapStereo(res.stereo) });
        }
        updateCanvasControls(message);
        const links = $('molecule-links');
        if (!analysis) {
            links.hidden = true;
            ['iupac-name', 'mol-formula2', 'mol-weight', 'dou', 'smiles-out'].forEach(id => setText(id, '—'));
            setText('iupac-note', '');
            $('stereo-out').replaceChildren(muted('No molecule'));
            $('fg-detected').replaceChildren(muted('No molecule'));
            setText('mol-formula', '—'); setText('mol-mw', '—');
            afterUpdate();
            return;
        }
        const a = analysis, v2 = a.view;
        setText('mol-formula2', a.formula);
        setText('mol-formula', 'Formula: ' + a.formula);
        setText('mol-weight', a.mw.toFixed(2) + ' g/mol');
        setText('mol-mw', 'MW: ' + a.mw.toFixed(1));
        const douOk = v2.valid && v2.complete && a.dbe !== null && a.dbe >= 0 && Number.isInteger(a.dbe);
        setText('dou', douOk ? String(a.dbe) : '—');
        setText('smiles-out', a.smiles || '—');

        let name, note = '';
        if (!v2.valid) name = 'Invalid valence';
        else if (!connected) name = 'Disconnected fragments';
        else if (!v2.complete) { name = 'Incomplete valence'; note = 'Press Auto-add H (or H) to fill open valences.'; }
        else if (a.name) name = a.name;
        else { name = 'Name unavailable'; note = a.nameError || ''; }
        setText('iupac-name', name);
        setText('iupac-note', note);

        const plain = a.name ? a.name.replace(/^\([^)]*\)-/, '') : null;
        const recs = typeof MOLECULE_RECORDS !== 'undefined' ? Object.values(MOLECULE_RECORDS) : [];
        const record = plain && recs.find(r => r.iupac === plain || (r.smiles && safeCanonical(r.smiles) === a.smiles));
        links.hidden = !record;
        if (record) {
            $('open-3d').href = CV.links.to('mol3d', { molecule: record.id });
            $('open-spectrum').href = CV.links.to('spectroscopy', { molecule: record.id });
        }

        // stereo list
        const list = [];
        a.stereoB.centres.forEach(c => list.push(`Atom ${c.atom + 1} (${atoms[c.atom].el}): stereocentre, ${c.descriptor ? c.descriptor : 'R/S not set — select it and press R'}`));
        a.stereoB.doubles.forEach(d => list.push(`Atoms ${d.a + 1}=${d.b + 1}: ${d.descriptor ? d.descriptor + ' (from the drawing)' : 'E/Z undefined (atoms in line)'}`));
        const stereoEl = $('stereo-out');
        if (!list.length) stereoEl.replaceChildren(muted('No stereocentres or stereogenic C=C'));
        else {
            const ul = document.createElement('ul');
            ul.className = 'stereo-list';
            list.forEach(t => { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); });
            stereoEl.replaceChildren(ul);
        }

        // functional groups
        const fgEl = $('fg-detected');
        if (!v2.valid || !a.groups.length) fgEl.replaceChildren(muted('None detected'));
        else {
            fgEl.replaceChildren(...a.groups.map(g => {
                const div = document.createElement('div');
                div.className = 'fg-tag2';
                const dot = document.createElement('i');
                dot.className = 'fg-dot';
                dot.style.background = CV.palette.get(FG_COLOR[g.id] || 'muted');
                div.append(dot, document.createTextNode(g.label));
                return div;
            }));
        }
        afterUpdate();
    }
    function safeCanonical(s) { try { return OC.canonicalSmiles(s); } catch (_) { return null; } }

    function afterUpdate() {
        if (ready) CV.state.write({ smiles: analysis ? analysis.smiles : null, molecule: null });
        const snap = snapshot();
        listeners.forEach(cb => { try { cb(snap); } catch (_) { /* host callback */ } });
    }

    function snapshot() {
        const a = analysis;
        return {
            smiles: a ? a.smiles : '', name: a ? a.name : null, formula: a ? a.formula : '', mw: a ? +a.mw.toFixed(3) : 0,
            dbe: a ? a.dbe : null, groups: a ? a.groups.map(g => g.id) : [], atoms: atoms.length,
            heavyAtoms: atoms.filter(x => x.el !== 'H').length,
            stereocentres: a ? a.stereo.centres.length : 0,
            descriptors: a ? a.stereo.centres.map(c => c.descriptor).concat(a.stereo.doubles.map(d => d.descriptor)).filter(Boolean) : []
        };
    }

    window.ChemVerseHost = {
        tool: 'organic',
        get(name) { const s = snapshot(); return name ? s[name] : s; },
        set(name, v) {
            if (name === 'smiles') return loadSmiles(String(v || ''), { quiet: true });
            if (name === 'preset') return buildPreset(String(v));
            if (name === 'hideH') { hideHBox.checked = !!v; draw(); return true; }
            return false;
        },
        on(evt, cb) {
            if (evt !== 'change' || typeof cb !== 'function') return () => { };
            listeners.add(cb);
            return () => listeners.delete(cb);
        }
    };

    function loadInvestigation() {
        if (!new URLSearchParams(location.search).get('investigation')) return;
        const start = () => {
            if (!window.ChemInvestigate) return;
            window.ChemInvestigate.fromURL({ host: window.ChemVerseHost }).catch(err => console.warn('[organic] investigation', err));
        };
        if (!document.querySelector('link[href="investigate.css"]')) {
            const link = document.createElement('link');
            link.rel = 'stylesheet'; link.href = 'investigate.css';
            document.head.appendChild(link);
        }
        if (window.ChemInvestigate) { start(); return; }
        const s = document.createElement('script');
        s.src = 'investigate.js';
        s.onload = start;
        s.onerror = () => console.warn('[organic] investigate.js not available');
        document.head.appendChild(s);
    }

    // ─── Explain ───
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#org-canvas', 'Molecular structure', '<b>Carbon (C)</b> forms 4 bonds, <b>nitrogen (N)</b> 3, <b>oxygen (O)</b> 2 and <b>hydrogen (H)</b> 1.<br>Each line is a shared electron pair. Violet (R)/(S) marks stereocentres; E/Z labels sit on stereogenic double bonds.');
        ChemExplain.register('#card-iupac', 'IUPAC naming', 'Pick the parent (most principal groups, then most multiple bonds, then the longest chain; a ring wins if it is at least as large). Number it so the suffix group, then multiple bonds, then substituents get the lowest locants. Prefixes are cited in alphabetical order.');
        ChemExplain.register('#card-dou', 'Degree of unsaturation', 'Also called the index of hydrogen deficiency.<br>It counts rings plus π bonds.<br><span class="tt-formula">DoU = (2C + 2 + N − H − X) / 2</span>');
        ChemExplain.register('#card-smiles', 'SMILES', 'A line notation for a molecular graph: atoms as symbols, <code>=</code> and <code>#</code> for double and triple bonds, brackets for branches, digits for ring closures, lowercase for aromatic atoms. <code>@</code>/<code>@@</code> give tetrahedral configuration and <code>/</code> <code>\\</code> give double-bond geometry.');
        ChemExplain.register('#card-stereo', 'CIP priorities', 'Rank the four groups by atomic number of the first atom; on a tie, compare the next sphere of atoms (a double bond counts its partner twice). With the lowest priority pointing away, 1→2→3 clockwise is <b>R</b>, anticlockwise <b>S</b>. On a C=C, higher-priority groups on the same side give <b>Z</b>, opposite sides <b>E</b>.');
        ChemExplain.register('#iso-section', 'Isomer enumeration', 'Every way to connect the atoms of the formula with normal valences (C 4, N 3, O 2, halogen 1). The degree of unsaturation is spent on rings or multiple bonds. Duplicates are removed with a canonical graph form. Stereoisomers are counted from R/S centres and E/Z double bonds, and symmetric (meso) forms are counted once.');
        ChemExplain.register('.fg-section', 'Functional groups', 'Groups are recognised from connectivity and bond order. For naming, the suffix group follows the priority acid > ester > amide > nitrile > aldehyde > ketone > alcohol > thiol > amine.');
    }

    // ─── Init ───
    draw(); updateInfo();
    if (urlState.smiles && loadSmiles(urlState.smiles, { quiet: true })) smilesInput.value = urlState.smiles;
    else if (!(urlState.molecule && buildPreset(urlState.molecule))) buildChain(3);
    ready = true;
    loadInvestigation();
})();

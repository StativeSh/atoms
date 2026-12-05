// ChemVerse — Molecular orbital diagram builder
(function () {
    'use strict';

    const CV = window.ChemVerse;
    const P = CV.palette;
    const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸' };
    const VALENCE = { H: 1, He: 2, Li: 1, Be: 2, B: 3, C: 4, N: 5, O: 6, F: 7, Ne: 8 };
    const Z = { H: 1, He: 2, Li: 3, Be: 4, B: 5, C: 6, N: 7, O: 8, F: 9, Ne: 10 };

    // Experimental data (approximate): bond length r (pm), dissociation energy D0 (kJ/mol), magnetism.
    // Huber & Herzberg (1979) via NIST WebBook; CRC Handbook. null = not a bound molecule / not measured in gas phase.
    const SPECIES = {
        h2p: { label: 'H₂⁺', atoms: ['H', 'H'], charge: 1, r: 106, D: 255, mag: 'para' },
        h2: { label: 'H₂', atoms: ['H', 'H'], charge: 0, r: 74, D: 436, mag: 'dia' },
        he2p: { label: 'He₂⁺', atoms: ['He', 'He'], charge: 1, r: 108, D: 238, mag: 'para' },
        he2: { label: 'He₂', atoms: ['He', 'He'], charge: 0, r: null, D: null, mag: null, note: 'not a stable molecule' },
        li2: { label: 'Li₂', atoms: ['Li', 'Li'], charge: 0, r: 267, D: 105, mag: 'dia' },
        be2: { label: 'Be₂', atoms: ['Be', 'Be'], charge: 0, r: 245, D: 10, mag: null, note: 'only a very weakly bound gas-phase dimer' },
        b2: { label: 'B₂', atoms: ['B', 'B'], charge: 0, r: 159, D: 290, mag: 'para' },
        c2: { label: 'C₂', atoms: ['C', 'C'], charge: 0, r: 124, D: 602, mag: 'dia' },
        n2: { label: 'N₂', atoms: ['N', 'N'], charge: 0, r: 110, D: 945, mag: 'dia' },
        n2p: { label: 'N₂⁺', atoms: ['N', 'N'], charge: 1, r: 112, D: 841, mag: 'para' },
        o2: { label: 'O₂', atoms: ['O', 'O'], charge: 0, r: 121, D: 498, mag: 'para' },
        o2p: { label: 'O₂⁺', atoms: ['O', 'O'], charge: 1, r: 112, D: 643, mag: 'para' },
        o2m: { label: 'O₂⁻', atoms: ['O', 'O'], charge: -1, r: 135, D: 395, mag: 'para' },
        o2m2: { label: 'O₂²⁻', atoms: ['O', 'O'], charge: -2, r: 149, D: null, mag: 'dia' },
        f2: { label: 'F₂', atoms: ['F', 'F'], charge: 0, r: 142, D: 159, mag: 'dia' },
        ne2: { label: 'Ne₂', atoms: ['Ne', 'Ne'], charge: 0, r: null, D: null, mag: null, note: 'not a stable molecule' },
        co: { label: 'CO', atoms: ['C', 'O'], charge: 0, r: 113, D: 1072, mag: 'dia' },
        no: { label: 'NO', atoms: ['N', 'O'], charge: 0, r: 115, D: 631, mag: 'para' },
        nop: { label: 'NO⁺', atoms: ['N', 'O'], charge: 1, r: 106, D: 1050, mag: 'dia' },
        hf: { label: 'HF', atoms: ['H', 'F'], charge: 0, r: 92, D: 570, mag: 'dia' },
    };

    function kindOf(sp) {
        if (sp.atoms[0] === 'H' && sp.atoms[1] === 'F') return 'hf';
        if (Z[sp.atoms[0]] <= 2) return 'h';
        return sp.atoms[0] === sp.atoms[1] ? 'homo' : 'hetero';
    }
    function electronsOf(sp) { return VALENCE[sp.atoms[0]] + VALENCE[sp.atoms[1]] - sp.charge; }
    function autoOrder(sp) {
        // s–p mixing is significant when the heavier atom is N or lighter (and for CO, which is isoelectronic with N₂).
        const k = kindOf(sp);
        if (k === 'hetero') return sp.atoms.includes('C') ? 'mixed' : 'unmixed';
        return Math.max(Z[sp.atoms[0]], Z[sp.atoms[1]]) <= 7 ? 'mixed' : 'unmixed';
    }

    // Schematic energy levels (arbitrary units, higher = less stable). type: b bonding, a antibonding, n nonbonding.
    function buildLevels(sp, order) {
        const k = kindOf(sp);
        const [A, B] = sp.atoms;
        if (k === 'h') {
            return {
                aos: [{ side: 0, label: A + ' 1s', name: '1s', E: 3, deg: 1 }, { side: 1, label: B + ' 1s', name: '1s', E: 3, deg: 1 }],
                mos: [
                    { label: 'σ1s', type: 'b', deg: 1, E: 1.6, from: [0, 1] },
                    { label: 'σ*1s', type: 'a', deg: 1, E: 4.6, from: [0, 1] },
                ],
                range: [0.6, 5.6],
            };
        }
        if (k === 'hf') {
            return {
                aos: [{ side: 0, label: 'H 1s', name: '1s', E: 5.6, deg: 1 }, { side: 1, label: 'F 2s', name: '2s', E: 0.6, deg: 1 },
                    { side: 1, label: 'F 2p', name: '2p', E: 3.6, deg: 3 }],
                mos: [
                    { label: '2s (F, nonbonding)', short: 'n(2s)', type: 'n', deg: 1, E: 0.6, from: [1] },
                    { label: 'σ', type: 'b', deg: 1, E: 2.5, from: [0, 2] },
                    { label: 'π (F, nonbonding)', short: 'n(π)', type: 'n', deg: 2, E: 3.6, from: [2] },
                    { label: 'σ*', type: 'a', deg: 1, E: 6.9, from: [0, 2] },
                ],
                range: [0, 7.6],
            };
        }
        const hetero = k === 'hetero';
        const aos = [
            { side: 0, label: A + ' 2s', name: '2s', E: hetero ? 2.4 : 2.0, deg: 1 },
            { side: 0, label: A + ' 2p', name: '2p', E: hetero ? 6.0 : 5.6, deg: 3 },
            { side: 1, label: B + ' 2s', name: '2s', E: hetero ? 1.3 : 2.0, deg: 1 },
            { side: 1, label: B + ' 2p', name: '2p', E: hetero ? 5.0 : 5.6, deg: 3 },
        ];
        const s = [0, 2], p = [1, 3];
        const mixed = order === 'mixed';
        const mos = [
            { label: 'σ2s', type: 'b', deg: 1, E: 0.9, from: s },
            { label: 'σ*2s', type: 'a', deg: 1, E: 3.0, from: s },
            mixed ? { label: 'π2p', type: 'b', deg: 2, E: 4.5, from: p } : { label: 'σ2p', type: 'b', deg: 1, E: 4.2, from: p },
            mixed ? { label: 'σ2p', type: 'b', deg: 1, E: 5.2, from: p } : { label: 'π2p', type: 'b', deg: 2, E: 4.9, from: p },
            { label: 'π*2p', type: 'a', deg: 2, E: 6.6, from: p },
            { label: 'σ*2p', type: 'a', deg: 1, E: 7.8, from: p },
        ];
        return { aos, mos, range: [0.2, 8.5] };
    }

    // ───────────────────────── State ─────────────────────────
    const DEFAULTS = { sp: 'o2', order: 'auto', occ: '', cmp: 'D' };
    const st = CV.state.read(DEFAULTS);
    if (!SPECIES[st.sp]) st.sp = 'o2';
    if (!['auto', 'mixed', 'unmixed'].includes(st.order)) st.order = 'auto';

    let levels = null;      // { aos, mos, range }
    let boxes = [];         // [{ level, idx }]
    let occ = [];           // per box: 0 empty, 1 ↑, 2 ↑↓
    let sel = 0;            // keyboard-selected box
    let focused = false;
    let hits = [];          // [{ x, y, w, h, i }]
    let statusMsg = '';

    const sp = () => SPECIES[st.sp];
    const effOrder = () => st.order === 'auto' ? autoOrder(sp()) : st.order;

    function rebuild() {
        levels = buildLevels(sp(), effOrder());
        boxes = [];
        levels.mos.forEach((m, li) => { for (let j = 0; j < m.deg; j++) boxes.push({ level: li, idx: j }); });
        sel = Math.min(sel, boxes.length - 1);
    }
    function groundState() {
        const out = boxes.map(() => 0);
        let n = electronsOf(sp());
        // Aufbau over levels in energy order, Hund within each level.
        const order = levels.mos.map((m, i) => i).sort((a, b) => levels.mos[a].E - levels.mos[b].E);
        for (const li of order) {
            const ids = boxes.map((b, i) => b.level === li ? i : -1).filter(i => i >= 0);
            for (const i of ids) if (n > 0) { out[i] = 1; n--; }
            for (const i of ids) if (n > 0) { out[i] = 2; n--; }
        }
        return out;
    }
    const placed = () => occ.reduce((a, b) => a + b, 0);

    // ───────────────────────── Analysis ─────────────────────────
    function analyse() {
        const mos = levels.mos;
        let nb = 0, na = 0, nn = 0, unpaired = 0;
        const perLevel = mos.map(() => 0);
        boxes.forEach((b, i) => {
            perLevel[b.level] += occ[i];
            if (occ[i] === 1) unpaired++;
        });
        mos.forEach((m, li) => {
            if (m.type === 'b') nb += perLevel[li];
            else if (m.type === 'a') na += perLevel[li];
            else nn += perLevel[li];
        });
        // Rule checks
        const issues = [];
        const byE = mos.map((m, i) => i).sort((a, b) => mos[a].E - mos[b].E);
        for (let x = 0; x < byE.length; x++) {
            const li = byE[x];
            const full = perLevel[li] === 2 * mos[li].deg;
            if (!full && byE.slice(x + 1).some(lj => perLevel[lj] > 0 && mos[lj].E > mos[li].E + 1e-9)) {
                const higher = byE.slice(x + 1).find(lj => perLevel[lj] > 0);
                issues.push('Aufbau principle: fill ' + mos[li].label + ' before ' + mos[higher].label + '.');
                break;
            }
        }
        mos.forEach((m, li) => {
            if (m.deg < 2) return;
            const vals = boxes.map((b, i) => b.level === li ? occ[i] : -1).filter(v => v >= 0);
            if (vals.includes(2) && vals.includes(0)) issues.push('Hund’s rule: put one electron in each ' + m.label + ' orbital before pairing.');
        });
        const config = mos.map((m, li) => ({ m, n: perLevel[li] }))
            .filter(o => o.n > 0)
            .map(o => '(' + (o.m.short || o.m.label) + ')' + String(o.n).replace(/\d/g, d => SUP[d]))
            .join(' ');
        return { nb, na, nn, unpaired, bo: (nb - na) / 2, issues, config };
    }

    function fmtBO(x) { return Number.isInteger(x) ? String(x) : x.toFixed(1); }
    function magText(unpaired) {
        return unpaired > 0 ? 'Paramagnetic (' + unpaired + ' unpaired electron' + (unpaired > 1 ? 's' : '') + ')' : 'Diamagnetic';
    }

    // ───────────────────────── Canvas ─────────────────────────
    const canvas = document.getElementById('mo-canvas');
    const a11y = CV.canvas.a11y(canvas, {
        role: 'application',
        label: 'Molecular orbital energy-level diagram. Arrow keys select an orbital, Enter or Space adds or removes an electron, plus adds the next electron, minus removes one.',
        summaryEl: '#mo-summary',
    });
    const loop = CV.canvas.loop(draw);
    const handle = CV.canvas.setup(canvas, { aspect: window.innerWidth < 600 ? 0.82 : 720 / 560, onResize: () => loop.invalidate() });

    function boxSize(w) { return Math.max(20, Math.min(30, w / 22)); }

    function drawBox(ctx, x, y, s, n, selected) {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = P.ink;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.rect(x, y, s, s);
        ctx.fill();
        ctx.stroke();
        const arrow = (ax, up) => {
            const top = y + s * 0.18, bot = y + s * 0.82, head = s * 0.18;
            ctx.beginPath();
            ctx.moveTo(ax, top); ctx.lineTo(ax, bot);
            if (up) { ctx.moveTo(ax - head * 0.7, top + head); ctx.lineTo(ax, top); ctx.lineTo(ax + head * 0.7, top + head); }
            else { ctx.moveTo(ax - head * 0.7, bot - head); ctx.lineTo(ax, bot); ctx.lineTo(ax + head * 0.7, bot - head); }
            ctx.stroke();
        };
        if (n >= 1 && n !== undefined) {
            ctx.strokeStyle = P.accent;
            ctx.lineWidth = 2;
            arrow(n === 1 ? x + s / 2 : x + s * 0.33, true);
            if (n === 2) arrow(x + s * 0.67, false);
        }
        if (selected) {
            ctx.strokeStyle = P.accent;
            ctx.lineWidth = 2;
            ctx.strokeRect(x - 4, y - 4, s + 8, s + 8);
        }
    }

    function draw() {
        const { ctx, width: w, height: h } = handle;
        ctx.clearRect(0, 0, w, h);
        const s = boxSize(w), gap = 4;
        const top = 52, bottom = h - 26;
        const [e0, e1] = levels.range;
        const yOf = E => bottom - (E - e0) / (e1 - e0) * (bottom - top);
        const colX = [w * 0.16, w * 0.5, w * 0.84];
        const narrow = w < 480;
        const spc = sp();

        // Headers
        ctx.fillStyle = P.ink;
        ctx.font = P.font(narrow ? 14 : 16, 700, 'display');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(spc.atoms[0], colX[0], 10);
        ctx.fillText(spc.atoms[1], colX[2], 10);
        ctx.fillText(spc.label, colX[1], 10);
        ctx.font = P.font(11, 500);
        ctx.fillStyle = P.muted;
        ctx.fillText('atomic orbitals', colX[0], 30);
        ctx.fillText('atomic orbitals', colX[2], 30);
        ctx.fillText('molecular orbitals', colX[1], 30);

        // Energy arrow
        ctx.strokeStyle = P.muted;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(10, bottom); ctx.lineTo(10, top);
        ctx.moveTo(6, top + 6); ctx.lineTo(10, top); ctx.lineTo(14, top + 6);
        ctx.stroke();
        ctx.save();
        ctx.translate(20, (top + bottom) / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = P.muted;
        ctx.font = P.font(11, 500);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Energy', 0, 0);
        ctx.restore();

        const groupW = deg => deg * s + (deg - 1) * gap;
        // AO positions
        const aoPos = levels.aos.map(ao => {
            const cx = colX[ao.side === 0 ? 0 : 2];
            const gw = groupW(ao.deg);
            return { x: cx - gw / 2, y: yOf(ao.E) - s / 2, w: gw, ao };
        });
        // MO positions
        const moPos = levels.mos.map(m => {
            const gw = groupW(m.deg);
            return { x: colX[1] - gw / 2, y: yOf(m.E) - s / 2, w: gw, m };
        });

        // Correlation lines
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = P.alpha(P.get('muted'), 0.6);
        ctx.lineWidth = 1;
        moPos.forEach(mp => {
            mp.m.from.forEach(ai => {
                const ap = aoPos[ai];
                const left = ap.ao.side === 0;
                ctx.beginPath();
                ctx.moveTo(left ? ap.x + ap.w + 3 : ap.x - 3, ap.y + s / 2);
                ctx.lineTo(left ? mp.x - 3 : mp.x + mp.w + 3, mp.y + s / 2);
                ctx.stroke();
            });
        });
        ctx.restore();

        // AO boxes (empty) and labels
        aoPos.forEach(ap => {
            for (let j = 0; j < ap.ao.deg; j++) drawBox(ctx, ap.x + j * (s + gap), ap.y, s, 0, false);
            ctx.fillStyle = P.get('muted-strong');
            ctx.font = P.font(narrow ? 11 : 12, 500);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(ap.ao.name, ap.x + ap.w / 2, ap.y + s + 4);
        });
        // Valence electron captions
        ctx.font = P.font(11, 500);
        ctx.fillStyle = P.muted;
        ctx.textBaseline = 'bottom';
        ctx.fillText(VALENCE[spc.atoms[0]] + ' valence e⁻', colX[0], h - 6);
        ctx.fillText(VALENCE[spc.atoms[1]] + ' valence e⁻', colX[2], h - 6);
        ctx.fillText(electronsOf(spc) + ' e⁻ to place' + (spc.charge ? ' (charge ' + (spc.charge > 0 ? '+' : '−') + Math.abs(spc.charge) + ')' : ''), colX[1], h - 6);

        // MO boxes
        hits = [];
        boxes.forEach((b, i) => {
            const mp = moPos[b.level];
            const x = mp.x + b.idx * (s + gap);
            drawBox(ctx, x, mp.y, s, occ[i], focused && i === sel);
            hits.push({ x: x - 3, y: mp.y - 3, w: s + 6, h: s + 6, i });
        });
        moPos.forEach(mp => {
            const t = mp.m.type;
            ctx.fillStyle = t === 'b' ? P.get('text-green') : t === 'a' ? P.get('text-red') : P.get('muted-strong');
            ctx.font = P.font(narrow ? 12 : 13, 600);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(narrow ? (mp.m.short || mp.m.label) : mp.m.label, mp.x + mp.w + 8, mp.y + s / 2);
        });
    }

    function hitTest(evt) {
        const { x, y } = handle.toLocal(evt);
        const hit = hits.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
        return hit ? hit.i : -1;
    }

    // ───────────────────────── Actions ─────────────────────────
    function toggle(i) {
        const total = electronsOf(sp());
        if (occ[i] < 2 && placed() >= total) {
            statusMsg = 'All ' + total + ' electrons are placed. Clear an orbital first.';
            occ[i] = 0;
        } else {
            occ[i] = (occ[i] + 1) % 3;
            statusMsg = '';
        }
        commit();
    }
    function addNext() {
        const total = electronsOf(sp());
        if (placed() >= total) { statusMsg = 'All ' + total + ' electrons are placed.'; commit(); return; }
        const byE = levels.mos.map((m, i) => i).sort((a, b) => levels.mos[a].E - levels.mos[b].E);
        for (const li of byE) {
            const ids = boxes.map((b, i) => b.level === li ? i : -1).filter(i => i >= 0);
            const empty = ids.find(i => occ[i] === 0);
            if (empty !== undefined) { occ[empty] = 1; sel = empty; break; }
            const half = ids.find(i => occ[i] === 1);
            if (half !== undefined) { occ[half] = 2; sel = half; break; }
        }
        statusMsg = '';
        commit();
    }
    function removeOne() {
        const byE = levels.mos.map((m, i) => i).sort((a, b) => levels.mos[b].E - levels.mos[a].E);
        for (const li of byE) {
            const ids = boxes.map((b, i) => b.level === li ? i : -1).filter(i => i >= 0).reverse();
            const full = ids.find(i => occ[i] === 2);
            if (full !== undefined) { occ[full] = 1; sel = full; break; }
            const half = ids.find(i => occ[i] === 1);
            if (half !== undefined) { occ[half] = 0; sel = half; break; }
        }
        statusMsg = '';
        commit();
    }

    function commit() {
        const gs = groundState();
        const code = occ.join('');
        st.occ = code === gs.join('') ? '' : code;
        CV.state.write(st, { defaults: DEFAULTS });
        render();
    }

    // ───────────────────────── UI ─────────────────────────
    const $ = id => document.getElementById(id);
    const speciesSel = $('mo-species'), orderSel = $('mo-order'), cmpSel = $('mo-compare');

    function render() {
        const spc = sp();
        const a = analyse();
        const total = electronsOf(spc);
        const n = placed();
        const complete = n === total;
        $('mo-count').textContent = n + ' of ' + total;
        $('mo-bo').textContent = fmtBO(a.bo) + (complete ? '' : ' (so far)');
        $('mo-mag').textContent = magText(a.unpaired) + (complete ? '' : ' (so far)');
        $('mo-config').textContent = a.config || '—';

        const status = $('mo-status');
        let msg = statusMsg, cls = '';
        if (!msg) {
            if (a.issues.length) { msg = a.issues.join(' '); cls = 'is-warn'; }
            else if (!complete) msg = (total - n) + ' electron' + (total - n === 1 ? '' : 's') + ' left to place.';
            else {
                msg = 'Ground-state configuration. Bond order ' + fmtBO(a.bo) + (a.bo <= 0 ? ': no net bonding, so ' + spc.label + ' is not expected to be stable.' : '.');
                cls = 'is-ok';
                if (spc.mag) {
                    const predicted = a.unpaired > 0 ? 'para' : 'dia';
                    if (predicted !== spc.mag) {
                        msg += ' This disagrees with experiment: ' + spc.label + ' is ' + (spc.mag === 'para' ? 'paramagnetic' : 'diamagnetic') + '. Try the other orbital order.';
                        cls = 'is-warn';
                    } else {
                        msg += ' The predicted magnetism matches experiment.';
                    }
                }
            }
        }
        status.textContent = msg;
        status.className = 'mo-status ' + cls;

        $('mo-length').textContent = spc.r ? spc.r + ' pm' : '—';
        $('mo-energy').textContent = spc.D ? spc.D + ' kJ/mol' : '—';
        $('mo-expmag').textContent = spc.mag ? (spc.mag === 'para' ? 'Paramagnetic' : 'Diamagnetic') : (spc.note || '—');

        a11y.update(spc.label + ': ' + n + ' of ' + total + ' valence electrons placed. ' +
            (a.config ? 'Configuration ' + a.config + '. ' : '') + 'Bond order ' + fmtBO(a.bo) + '. ' + magText(a.unpaired) + '.' +
            (focused ? ' Selected: ' + levels.mos[boxes[sel].level].label + ' orbital ' + (boxes[sel].idx + 1) + ', ' + ['empty', 'one electron', 'two electrons'][occ[sel]] + '.' : ''));
        loop.invalidate();
        chartLoop.invalidate();
    }

    function setSpecies(id, fromUrl) {
        st.sp = SPECIES[id] ? id : 'o2';
        speciesSel.value = st.sp;
        orderSel.value = st.order;
        rebuild();
        const gs = groundState();
        if (fromUrl && st.occ && /^[012]+$/.test(st.occ) && st.occ.length === boxes.length &&
            st.occ.split('').reduce((x, c) => x + +c, 0) <= electronsOf(sp())) {
            occ = st.occ.split('').map(Number);
        } else {
            occ = gs;
        }
        statusMsg = '';
        updateLinks();
        commit();
    }

    function updateLinks() {
        const spc = sp();
        const box = $('mo-links');
        box.replaceChildren();
        const seen = new Set();
        spc.atoms.forEach(sym => {
            if (seen.has(sym)) return;
            seen.add(sym);
            const elName = (typeof ELEMENTS_BY_Z !== 'undefined' && ELEMENTS_BY_Z[Z[sym]]) ? ELEMENTS_BY_Z[Z[sym]].name : sym;
            const a = document.createElement('a');
            a.href = CV.links.to('viewer', { z: Z[sym] });
            a.textContent = elName + ' atomic orbitals';
            box.append(a);
        });
        const m = document.createElement('a');
        m.href = CV.links.to('mol3d');
        m.textContent = '3D Molecular Viewer';
        box.append(m);
    }

    speciesSel.addEventListener('change', () => setSpecies(speciesSel.value));
    orderSel.addEventListener('change', () => { st.order = orderSel.value; setSpecies(st.sp); });
    $('mo-add').addEventListener('click', addNext);
    $('mo-remove').addEventListener('click', removeOne);
    $('mo-auto').addEventListener('click', () => { occ = groundState(); statusMsg = ''; commit(); });
    $('mo-clear').addEventListener('click', () => { occ = occ.map(() => 0); statusMsg = ''; commit(); });

    canvas.addEventListener('pointerdown', e => {
        const i = hitTest(e);
        if (i >= 0) { sel = i; toggle(i); }
    });
    canvas.addEventListener('focus', () => { focused = true; render(); });
    canvas.addEventListener('blur', () => { focused = false; render(); });
    canvas.addEventListener('keydown', e => {
        const cur = boxes[sel];
        const levelBoxes = li => boxes.map((b, i) => b.level === li ? i : -1).filter(i => i >= 0);
        const byE = levels.mos.map((m, i) => i).sort((a, b) => levels.mos[a].E - levels.mos[b].E);
        const pos = byE.indexOf(cur.level);
        let used = true;
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            const np = Math.max(0, Math.min(byE.length - 1, pos + (e.key === 'ArrowUp' ? 1 : -1)));
            const ids = levelBoxes(byE[np]);
            sel = ids[Math.min(cur.idx, ids.length - 1)];
            render();
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            const ids = levelBoxes(cur.level);
            const k = ids.indexOf(sel) + (e.key === 'ArrowRight' ? 1 : -1);
            sel = ids[Math.max(0, Math.min(ids.length - 1, k))];
            render();
        } else if (e.key === 'Enter' || e.key === ' ') toggle(sel);
        else if (e.key === '+' || e.key === '=') addNext();
        else if (e.key === '-' || e.key === 'Backspace' || e.key === 'Delete') removeOne();
        else used = false;
        if (used) e.preventDefault();
    });

    // ───────────────────────── Comparison chart ─────────────────────────
    const chartCanvas = $('mo-chart');
    const chartA11y = CV.canvas.a11y(chartCanvas, { label: 'Scatter plot of ground-state bond order against measured bond energy or bond length for every species.', summaryEl: '#mo-chart-summary' });
    const chartLoop = CV.canvas.loop(drawChart);
    const chartHandle = CV.canvas.setup(chartCanvas, { aspect: 420 / 320, onResize: () => chartLoop.invalidate() });

    function groundBO(id) {
        const s = SPECIES[id];
        const lv = buildLevels(s, autoOrder(s));
        let n = electronsOf(s), nb = 0, na = 0;
        lv.mos.slice().sort((a, b) => a.E - b.E).forEach(m => {
            const k = Math.min(n, 2 * m.deg);
            n -= k;
            if (m.type === 'b') nb += k; else if (m.type === 'a') na += k;
        });
        return (nb - na) / 2;
    }

    function drawChart() {
        const { ctx, width: w, height: h } = chartHandle;
        ctx.clearRect(0, 0, w, h);
        const key = st.cmp === 'r' ? 'r' : 'D';
        const box = { x: 66, y: 14, w: w - 80, h: h - 62 };
        const map = CV.chart.axes(ctx, box, {
            xRange: [0, 3.5], yRange: key === 'D' ? [0, 1100] : [60, 280],
            ticks: { x: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], y: key === 'D' ? [0, 250, 500, 750, 1000] : [100, 150, 200, 250] },
            xFormat: v => (v % 1 ? '' : String(v)),
            yFormat: v => String(v),
            xLabel: 'Bond order (ground state)',
        });
        ctx.save();
        ctx.translate(12, box.y + box.h / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = P.ink;
        ctx.font = P.font(12, 500);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(key === 'D' ? 'Bond energy (kJ/mol)' : 'Bond length (pm)', 0, 0);
        ctx.restore();
        const pts = [];
        Object.keys(SPECIES).forEach(id => {
            const s = SPECIES[id];
            if (s[key] === null || id === 'be2') return;
            pts.push({ id, s, x: groundBO(id), y: s[key] });
        });
        pts.forEach(p => {
            const cur = p.id === st.sp;
            const x = map.x(p.x), y = map.y(p.y);
            ctx.beginPath();
            ctx.arc(x, y, cur ? 7 : 4, 0, Math.PI * 2);
            ctx.fillStyle = cur ? P.accent : P.alpha(P.get('muted'), 0.7);
            ctx.fill();
            if (cur) { ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2; ctx.stroke(); }
            ctx.fillStyle = cur ? P.ink : P.muted;
            ctx.font = P.font(cur ? 12 : 10, cur ? 700 : 500);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(p.s.label, x + (cur ? 10 : 6), y);
        });
        const s = sp();
        chartA11y.update(s[key] !== null
            ? s.label + ': ground-state bond order ' + fmtBO(groundBO(st.sp)) + ', measured ' + (key === 'D' ? 'bond energy ' + s.D + ' kJ/mol' : 'bond length ' + s.r + ' pm') + '. Higher bond order generally means a stronger, shorter bond.'
            : s.label + ' has no measured value to plot.');
    }
    cmpSel.value = st.cmp === 'r' ? 'r' : 'D';
    cmpSel.addEventListener('change', () => { st.cmp = cmpSel.value; CV.state.write(st, { defaults: DEFAULTS }); chartLoop.invalidate(); });

    setSpecies(st.sp, true);

    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { loop.invalidate(); chartLoop.invalidate(); });

    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#mo-bo', 'Bond order',
            '<p>½ × (bonding electrons − antibonding electrons). 1 is a single bond, 2 a double bond, 3 a triple bond; 0 means no net bond.</p>');
        ChemExplain.register('#mo-mag', 'Magnetism',
            '<p>Unpaired electrons make a substance paramagnetic: it is pulled into a magnetic field. MO theory explains why O₂ is paramagnetic, which a Lewis structure cannot.</p>');
        ChemExplain.register('#mo-order', 's–p mixing',
            '<p>For light atoms the 2s and 2p orbitals are close in energy and interact, raising σ2p above π2p. This is why B₂ is paramagnetic.</p>');
    }
})();

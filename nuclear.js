// ChemVerse — Nuclear decay: half-life, decay chains, radiocarbon dating, binding energy, decay equations
(function () {
    'use strict';

    const CV = window.ChemVerse;
    const P = CV.palette;
    const LN2 = Math.LN2;
    const MINUS = '−';
    const $ = id => document.getElementById(id);
    const UNIT_NAMES = { y: 'years', d: 'days', h: 'hours', min: 'minutes' };
    const UNIT_SECONDS = { y: 365.25 * 86400, d: 86400, h: 3600, min: 60 };
    const ELEMENTS = (typeof ALL_ELEMENTS !== 'undefined') ? ALL_ELEMENTS : [];
    const BY_Z = (typeof ELEMENTS_BY_Z !== 'undefined') ? ELEMENTS_BY_Z : {};
    const sym = z => (BY_Z[z] ? BY_Z[z].symbol : '?');
    const ename = z => (BY_Z[z] ? BY_Z[z].name : 'Element ' + z);
    const reduced = () => CV.prefs.reducedMotion();

    function num(x, sig) { return signed(CV.fmt.num(x, sig || 3)); }
    function signed(s) { return String(s).replace(/^-/, MINUS); }
    function fmtTime(v, unit) { return CV.fmt.num(v, 3) + ' ' + UNIT_NAMES[unit]; }
    function yLabel(ctx, text, box) {
        if (!text) return;
        ctx.save();
        ctx.translate(14, box.y + box.h / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = P.ink;
        ctx.font = P.font(12, 500);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 0, 0);
        ctx.restore();
    }
    function plotBox(w, h, top) {
        const narrow = w < 480;
        return { x: narrow ? 50 : 70, y: top || 14, w: w - (narrow ? 60 : 86), h: h - (top || 14) - 48 };
    }
    const wideAspect = (wide, narrow) => (window.innerWidth < 600 ? narrow : wide);

    // Half-lives: NNDC NuDat 3.
    const ISOTOPES = [
        { id: 'c14', label: 'Carbon-14', mode: 'β⁻', t: 5730, unit: 'y' },
        { id: 'i131', label: 'Iodine-131', mode: 'β⁻', t: 8.02, unit: 'd' },
        { id: 'u238', label: 'Uranium-238', mode: 'α', t: 4.468e9, unit: 'y' },
        { id: 'tc99m', label: 'Technetium-99m', mode: 'γ', t: 6.01, unit: 'h' },
        { id: 'rn222', label: 'Radon-222', mode: 'α', t: 3.8235, unit: 'd' },
        { id: 'co60', label: 'Cobalt-60', mode: 'β⁻', t: 5.271, unit: 'y' },
        { id: 'h3', label: 'Tritium (H-3)', mode: 'β⁻', t: 12.32, unit: 'y' },
        { id: 'p32', label: 'Phosphorus-32', mode: 'β⁻', t: 14.27, unit: 'd' },
        { id: 'f18', label: 'Fluorine-18', mode: 'β⁺', t: 109.77, unit: 'min' },
    ];

    const DEFAULTS = { iso: 'c14', n0: 400, t: 0, seed: 1, chain: 'mo99', ct: 0.25, pct: 25, bez: 26, bea: 56, ez: 92, ea: 238, em: 'alpha' };
    const st = CV.state.read(DEFAULTS);
    const save = () => CV.state.write(st, { defaults: DEFAULTS });

    // ═════════════════════════ 1. Half-life simulation ═════════════════════════
    const isoSel = $('dc-iso'), n0Sel = $('dc-n0'), timeIn = $('dc-time'), slider = $('dc-slider');
    ISOTOPES.forEach(i => isoSel.append(new Option(i.label + ' (' + i.mode + ', t½ = ' + CV.fmt.num(i.t, 4) + ' ' + i.unit + ')', i.id)));
    const iso = () => ISOTOPES.find(i => i.id === st.iso) || ISOTOPES[0];
    if (![100, 400, 2500].includes(st.n0)) st.n0 = 400;
    const MAX_HALVES = 8;

    let lifetimes = [];   // in half-lives
    function mulberry32(a) {
        return function () {
            a |= 0; a = a + 0x6D2B79F5 | 0;
            let t = Math.imul(a ^ a >>> 15, 1 | a);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }
    function resample() {
        const rnd = mulberry32(st.seed * 7919 + st.n0);
        lifetimes = Array.from({ length: st.n0 }, () => -Math.log2(1 - rnd()));
    }

    const gridCanvas = $('dc-grid'), curveCanvas = $('dc-curve');
    const gridA11y = CV.canvas.a11y(gridCanvas, { label: 'Grid of atoms: blue atoms are undecayed parent nuclei, pale atoms have decayed.', summaryEl: '#dc-grid-summary' });
    const curveA11y = CV.canvas.a11y(curveCanvas, { label: 'Number of undecayed atoms against time in half-lives, simulated and predicted.', summaryEl: '#dc-curve-summary' });
    const gridLoop = CV.canvas.loop(drawGrid);
    const curveLoop = CV.canvas.loop(drawCurve);
    const gridHandle = CV.canvas.setup(gridCanvas, { aspect: 1, onResize: () => gridLoop.invalidate() });
    const curveHandle = CV.canvas.setup(curveCanvas, { aspect: 520 / 360, onResize: () => curveLoop.invalidate() });

    const halves = () => st.t / iso().t;
    const remaining = () => { const x = halves(); return lifetimes.reduce((n, L) => n + (L > x ? 1 : 0), 0); };

    function drawGrid() {
        const { ctx, width: w, height: h } = gridHandle;
        ctx.clearRect(0, 0, w, h);
        const n = st.n0, side = Math.ceil(Math.sqrt(n));
        const pad = 10, cell = (Math.min(w, h) - 2 * pad) / side;
        const r = Math.max(1, cell * 0.38);
        const x = halves();
        const live = P.accent, dead = P.alpha(P.get('muted'), 0.22);
        for (let i = 0; i < n; i++) {
            const cx = pad + (i % side + 0.5) * cell, cy = pad + (Math.floor(i / side) + 0.5) * cell;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fillStyle = lifetimes[i] > x ? live : dead;
            ctx.fill();
        }
    }

    function drawCurve() {
        const { ctx, width: w, height: h } = curveHandle;
        ctx.clearRect(0, 0, w, h);
        const box = plotBox(w, h);
        const map = CV.chart.axes(ctx, box, {
            xRange: [0, MAX_HALVES], yRange: [0, st.n0],
            ticks: { x: [0, 1, 2, 3, 4, 5, 6, 7, 8], y: [0, st.n0 / 4, st.n0 / 2, 3 * st.n0 / 4, st.n0] },
            xFormat: v => String(v), yFormat: v => String(v),
            xLabel: 'Time (half-lives)',
        });
        yLabel(ctx, w < 480 ? '' : 'Atoms left', box);
        const theory = [];
        for (let i = 0; i <= 200; i++) { const x = MAX_HALVES * i / 200; theory.push([x, st.n0 * Math.pow(2, -x)]); }
        CV.chart.line(ctx, map, theory, { color: P.muted, width: 1.5, dash: [5, 4] });
        // simulated step curve up to current time
        const sorted = lifetimes.slice().sort((a, b) => a - b);
        const x = halves();
        const steps = [[0, st.n0]];
        let left = st.n0;
        for (const L of sorted) {
            if (L > x) break;
            steps.push([L, left]); left--; steps.push([L, left]);
        }
        steps.push([Math.min(x, MAX_HALVES), left]);
        CV.chart.line(ctx, map, steps, { color: P.accent, width: 2 });
        const px = map.x(Math.min(x, MAX_HALVES)), py = map.y(left);
        ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fillStyle = P.accent; ctx.fill();
        ctx.font = P.font(11, 500);
        ctx.fillStyle = P.muted;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText('dashed: N₀e^(−λt)', box.x + box.w - 4, box.y + 4);
    }

    function updateDecay() {
        const I = iso();
        st.t = Math.max(0, Math.min(st.t, MAX_HALVES * I.t));
        const lambda = LN2 / I.t;
        const x = halves();
        const ratio = Math.exp(-lambda * st.t);
        const nsim = remaining();
        $('dc-unit').textContent = UNIT_NAMES[I.unit];
        if (document.activeElement !== timeIn) timeIn.value = +st.t.toPrecision(6);
        timeIn.step = 'any';
        slider.value = x.toFixed(3);
        $('dc-halves').textContent = CV.fmt.num(x, 3, { trim: true }) + ' half-lives';
        $('dc-thalf').textContent = fmtTime(I.t, I.unit);
        $('dc-nsim').textContent = nsim + ' of ' + st.n0;
        $('dc-nexp').textContent = CV.fmt.num(st.n0 * ratio, 3);
        $('act-ratio').textContent = ratio.toFixed(3);
        $('dc-lambda').textContent = CV.fmt.num(lambda, 3) + ' ' + I.unit + '⁻¹ (' + CV.fmt.num(lambda / UNIT_SECONDS[I.unit], 3) + ' s⁻¹)';
        isoSel.value = I.id;
        n0Sel.value = String(st.n0);
        gridA11y.update(nsim + ' of ' + st.n0 + ' atoms of ' + I.label + ' remain after ' + fmtTime(st.t, I.unit) + '.');
        curveA11y.update('After ' + CV.fmt.num(x, 3) + ' half-lives the simulation has ' + nsim + ' atoms left; N₀e^(−λt) predicts ' +
            CV.fmt.num(st.n0 * ratio, 3) + '. Activity is ' + ratio.toFixed(3) + ' of its starting value.');
        gridLoop.invalidate();
        curveLoop.invalidate();
        save();
    }

    let playing = false, playLoop = null;
    const playBtn = $('dc-play');
    function setPlaying(on) {
        playing = on;
        playBtn.textContent = on ? 'Pause' : 'Play';
        if (on) playLoop.start(); else playLoop.stop();
    }
    playLoop = CV.canvas.loop(dt => {
        if (!playing) return false;
        st.t += dt * iso().t / 1.5;
        if (st.t >= MAX_HALVES * iso().t) { st.t = MAX_HALVES * iso().t; updateDecay(); setPlaying(false); return false; }
        updateDecay();
        return true;
    });
    playBtn.addEventListener('click', () => {
        if (reduced()) { st.t = Math.min(MAX_HALVES * iso().t, st.t + iso().t); updateDecay(); return; }
        if (!playing && st.t >= MAX_HALVES * iso().t - 1e-9) st.t = 0;
        setPlaying(!playing);
    });
    $('dc-step').addEventListener('click', () => { setPlaying(false); st.t = Math.min(MAX_HALVES * iso().t, (Math.floor(halves() + 1e-9) + 1) * iso().t); updateDecay(); });
    $('dc-reset').addEventListener('click', () => { setPlaying(false); st.t = 0; updateDecay(); });
    $('dc-reseed').addEventListener('click', () => { st.seed = (st.seed % 9999) + 1; resample(); updateDecay(); });
    isoSel.addEventListener('change', () => { setPlaying(false); const x = halves(); st.iso = isoSel.value; st.t = x * iso().t; updateDecay(); });
    n0Sel.addEventListener('change', () => { st.n0 = parseInt(n0Sel.value, 10); resample(); updateDecay(); });
    const onTime = () => { const v = parseFloat(timeIn.value); if (isFinite(v) && v >= 0) { setPlaying(false); st.t = v; updateDecay(); } };
    timeIn.addEventListener('input', onTime);
    timeIn.addEventListener('change', () => { onTime(); timeIn.value = +st.t.toPrecision(6); });
    slider.addEventListener('input', () => { setPlaying(false); st.t = parseFloat(slider.value) * iso().t; updateDecay(); });
    if (!ISOTOPES.some(i => i.id === st.iso)) st.iso = 'c14';
    resample();
    updateDecay();

    // ═════════════════════════ 2. Decay chain (Bateman) ═════════════════════════
    const CHAINS = [
        { id: 'mo99', label: 'Mo-99 → Tc-99m (medical generator)', p: 'Mo-99', d: 'Tc-99m', tp: 65.94, td: 6.0067, unit: 'h', b: 0.876,
            note: 'Hospitals “milk” Tc-99m from a Mo-99 generator. After about a day the Tc-99m activity is back near its transient-equilibrium value, so it can be eluted again.' },
        { id: 'te132', label: 'Te-132 → I-132', p: 'Te-132', d: 'I-132', tp: 76.9, td: 2.295, unit: 'h', b: 1,
            note: 'The daughter lives much less long than the parent, but not enormously so: transient equilibrium, with the daughter slightly more active than the parent.' },
        { id: 'sr90', label: 'Sr-90 → Y-90 (fission product)', p: 'Sr-90', d: 'Y-90', tp: 28.79 * 365.25, td: 2.669, unit: 'd', b: 1,
            note: 'The parent barely decays on the daughter’s timescale, so the daughter activity rises to match it: secular equilibrium.' },
        { id: 'ra226', label: 'Ra-226 → Rn-222 (uranium series)', p: 'Ra-226', d: 'Rn-222', tp: 1600 * 365.25, td: 3.8235, unit: 'd', b: 1,
            note: 'Sealed radium sources reach secular equilibrium with radon in about a month (≈ 7 radon half-lives).' },
        { id: 'po218', label: 'Po-218 → Pb-214 (no equilibrium)', p: 'Po-218', d: 'Pb-214', tp: 3.098, td: 26.8, unit: 'min', b: 1,
            note: 'Here the parent decays faster than the daughter. The parent is soon gone and the daughter then decays with its own half-life: no equilibrium.' },
    ];
    const chainSel = $('ch-preset'), chainTime = $('ch-time');
    CHAINS.forEach(c => chainSel.append(new Option(c.label, c.id)));
    const chain = () => CHAINS.find(c => c.id === st.chain) || CHAINS[0];
    const chCanvas = $('ch-canvas');
    const chA11y = CV.canvas.a11y(chCanvas, { label: 'Parent and daughter activity against time for the selected decay chain.', summaryEl: '#ch-summary' });
    const chLoop = CV.canvas.loop(drawChain);
    const chHandle = CV.canvas.setup(chCanvas, { aspect: wideAspect(720 / 420, 0.95), onResize: () => chLoop.invalidate() });

    function chainModel(c) {
        const l1 = LN2 / c.tp, l2 = LN2 / c.td;
        const range = c.tp / c.td > 100 ? 10 * c.td : Math.max(10 * c.td, 4 * c.tp);
        const A1 = t => Math.exp(-l1 * t);                                       // relative to A1(0)
        const A2 = t => c.b * l2 / (l2 - l1) * (Math.exp(-l1 * t) - Math.exp(-l2 * t));
        const tmax = Math.log(l2 / l1) / (l2 - l1);
        let regime;
        if (l1 >= l2) regime = 'No equilibrium';
        else if (c.tp / c.td > 100) regime = 'Secular equilibrium';
        else regime = 'Transient equilibrium';
        return { l1, l2, range, A1, A2, tmax, regime };
    }

    function drawChain() {
        const { ctx, width: w, height: h } = chHandle;
        ctx.clearRect(0, 0, w, h);
        const c = chain(), m = chainModel(c);
        const box = plotBox(w, h, 30);
        let ymax = 1;
        for (let i = 0; i <= 200; i++) ymax = Math.max(ymax, m.A2(m.range * i / 200));
        ymax = Math.ceil(ymax * 10.5) / 10;
        const map = CV.chart.axes(ctx, box, {
            xRange: [0, m.range], yRange: [0, ymax],
            xLabel: 'Time (' + UNIT_NAMES[c.unit] + ')',
            xFormat: v => CV.fmt.num(v, 3, { trim: true }), yFormat: v => CV.fmt.num(v, 2, { trim: true }),
        });
        yLabel(ctx, w < 480 ? '' : 'Activity ÷ initial parent activity', box);
        const p1 = [], p2 = [];
        for (let i = 0; i <= 300; i++) { const t = m.range * i / 300; p1.push([t, m.A1(t)]); p2.push([t, m.A2(t)]); }
        CV.chart.line(ctx, map, p1, { color: P.get('data-blue'), width: 2.5 });
        CV.chart.line(ctx, map, p2, { color: P.get('data-orange'), width: 2.5 });
        const t = st.ct * m.range;
        CV.chart.line(ctx, map, [[t, 0], [t, ymax]], { color: P.muted, width: 1, dash: [4, 4] });
        [[m.A1(t), 'data-blue'], [m.A2(t), 'data-orange']].forEach(([v, col]) => {
            ctx.beginPath(); ctx.arc(map.x(t), map.y(v), 5, 0, Math.PI * 2);
            ctx.fillStyle = P.get(col); ctx.fill();
        });
        // legend
        ctx.font = P.font(12, 600);
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        let lx = box.x;
        [[c.p + ' (parent)', 'data-blue'], [c.d + ' (daughter)', 'data-orange']].forEach(([txt, col]) => {
            ctx.fillStyle = P.get(col);
            ctx.fillRect(lx, 10, 14, 4);
            ctx.fillStyle = P.ink;
            ctx.fillText(txt, lx + 20, 12);
            lx += ctx.measureText(txt).width + 44;
        });
    }

    function updateChain() {
        const c = chain(), m = chainModel(c);
        st.ct = Math.max(0, Math.min(1, st.ct));
        const t = st.ct * m.range;
        chainSel.value = c.id;
        chainTime.value = st.ct;
        $('ch-time-val').textContent = fmtTime(t, c.unit);
        $('ch-regime').textContent = m.regime;
        const ratio = m.A1(t) > 1e-12 ? m.A2(t) / m.A1(t) : Infinity;
        $('ch-ratio').textContent = isFinite(ratio) ? CV.fmt.num(ratio, 3) : 'parent gone';
        $('ch-tmax').textContent = fmtTime(m.tmax, c.unit);
        let limit = '';
        if (m.regime === 'Transient equilibrium') limit = ' At equilibrium A₂/A₁ = bλ₂/(λ₂ − λ₁) = ' + CV.fmt.num(c.b * m.l2 / (m.l2 - m.l1), 3) + '.';
        if (m.regime === 'Secular equilibrium') limit = ' At equilibrium A₂/A₁ → 1.';
        $('ch-note').textContent = c.note + limit + (c.b < 1 ? ' Only ' + Math.round(c.b * 1000) / 10 + '% of ' + c.p + ' decays produce ' + c.d + '.' : '');
        chA11y.update(c.p + ' → ' + c.d + ', ' + m.regime.toLowerCase() + '. At ' + fmtTime(t, c.unit) + ' the parent activity is ' +
            CV.fmt.num(m.A1(t), 3) + ' and the daughter activity ' + CV.fmt.num(m.A2(t), 3) + ' of the starting parent activity.');
        chLoop.invalidate();
        save();
    }
    chainSel.addEventListener('change', () => { st.chain = chainSel.value; updateChain(); });
    chainTime.addEventListener('input', () => { st.ct = parseFloat(chainTime.value); updateChain(); });
    updateChain();

    // ═════════════════════════ 3. Radiocarbon dating ═════════════════════════
    const C14 = 5730, MODERN = 13.6; // dpm per g C
    const pctIn = $('rc-percent'), actIn = $('rc-activity');
    const rcCanvas = $('rc-canvas');
    const rcA11y = CV.canvas.a11y(rcCanvas, { label: 'Carbon-14 remaining against sample age, with the current sample marked.', summaryEl: '#rc-summary' });
    const rcLoop = CV.canvas.loop(drawRC);
    const rcHandle = CV.canvas.setup(rcCanvas, { aspect: wideAspect(2, 1.1), onResize: () => rcLoop.invalidate() });
    const ageOf = pct => C14 / LN2 * Math.log(100 / pct);

    function drawRC() {
        const { ctx, width: w, height: h } = rcHandle;
        ctx.clearRect(0, 0, w, h);
        const box = plotBox(w, h);
        const map = CV.chart.axes(ctx, box, {
            xRange: [0, 50000], yRange: [0, 100],
            ticks: { x: [0, 10000, 20000, 30000, 40000, 50000], y: [0, 25, 50, 75, 100] },
            xFormat: v => (v / 1000) + 'k', yFormat: v => v + '%',
            xLabel: 'Age (years)',
        });
        yLabel(ctx, w < 480 ? '' : '¹⁴C remaining', box);
        const pts = [];
        for (let a = 0; a <= 50000; a += 250) pts.push([a, 100 * Math.pow(2, -a / C14)]);
        CV.chart.line(ctx, map, pts, { color: P.get('data-teal'), width: 2.5 });
        for (let k = 1; k * C14 <= 50000; k++) {
            ctx.fillStyle = P.muted;
            ctx.font = P.font(10, 500);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(k + ' t½', map.x(k * C14), map.y(100 * Math.pow(2, -k)) - 6);
        }
        const age = ageOf(st.pct);
        if (age <= 50000) {
            CV.chart.line(ctx, map, [[0, st.pct], [age, st.pct], [age, 0]], { color: P.accent, width: 1.2, dash: [4, 4] });
            ctx.beginPath(); ctx.arc(map.x(age), map.y(st.pct), 6, 0, Math.PI * 2);
            ctx.fillStyle = P.accent; ctx.fill();
            ctx.lineWidth = 2; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
        }
    }
    function updateRC(source) {
        st.pct = Math.max(0.1, Math.min(100, st.pct));
        const age = ageOf(st.pct);
        if (source !== 'pct') pctIn.value = +st.pct.toPrecision(4);
        if (source !== 'act') actIn.value = +(st.pct / 100 * MODERN).toPrecision(3);
        $('rc-age').textContent = CV.fmt.num(Math.round(age), 4) + ' years';
        $('rc-halves').textContent = CV.fmt.num(age / C14, 3);
        rcA11y.update('A sample with ' + CV.fmt.num(st.pct, 3) + '% of its carbon-14 left is about ' + CV.fmt.num(Math.round(age), 3) + ' years old.');
        rcLoop.invalidate();
        save();
    }
    pctIn.addEventListener('input', () => { const v = parseFloat(pctIn.value); if (v > 0 && v <= 100) { st.pct = v; updateRC('pct'); } });
    actIn.addEventListener('input', () => { const v = parseFloat(actIn.value); if (v > 0 && v <= MODERN) { st.pct = v / MODERN * 100; updateRC('act'); } });
    updateRC();

    // ═════════════════════════ 4. Binding energy (SEMF) ═════════════════════════
    const aV = 15.8, aS = 18.3, aC = 0.714, aA = 23.2, aP = 12.0;
    function semf(Z, A) {
        if (A < 1 || Z < 0 || Z > A) return NaN;
        const N = A - Z;
        let d = 0;
        if (A % 2 === 0) d = (Z % 2 === 0 ? 1 : -1) * aP / Math.sqrt(A);
        return aV * A - aS * Math.pow(A, 2 / 3) - aC * Z * (Z - 1) / Math.cbrt(A) - aA * (A - 2 * Z) * (A - 2 * Z) / A + d + 0 * N;
    }
    // Measured B/A in MeV (AME2020).
    const MEASURED = {
        '1-2': 1.112, '2-4': 7.074, '3-6': 5.332, '3-7': 5.606, '6-12': 7.680, '7-14': 7.476, '8-16': 7.976, '10-20': 8.032,
        '14-28': 8.448, '26-56': 8.790, '26-58': 8.792, '28-62': 8.795, '36-84': 8.717, '50-120': 8.505, '56-138': 8.393,
        '82-208': 7.868, '92-235': 7.591, '92-238': 7.570,
    };
    const LABELLED = new Set(['2-4', '6-12', '26-56', '28-62', '82-208', '92-238']);
    const bestCurve = [];
    for (let A = 2; A <= 260; A++) {
        let best = -Infinity, bz = 1;
        for (let Z = 1; Z < A; Z++) { const b = semf(Z, A); if (b > best) { best = b; bz = Z; } }
        bestCurve.push({ A, Z: bz, ba: best / A });
    }
    const peak = bestCurve.reduce((a, b) => (b.ba > a.ba ? b : a));

    const beEl = $('be-element'), beA = $('be-a');
    ELEMENTS.forEach(e => beEl.append(new Option(e.z + ' · ' + e.symbol + ' · ' + e.name, String(e.z))));
    const beCanvas = $('be-canvas');
    const beA11y = CV.canvas.a11y(beCanvas, { label: 'Binding energy per nucleon against mass number from the semi-empirical mass formula, with measured values as dots.', summaryEl: '#be-summary' });
    const beLoop = CV.canvas.loop(drawBE);
    const beHandle = CV.canvas.setup(beCanvas, { aspect: wideAspect(720 / 420, 0.95), onResize: () => beLoop.invalidate() });

    function drawBE() {
        const { ctx, width: w, height: h } = beHandle;
        ctx.clearRect(0, 0, w, h);
        const box = plotBox(w, h);
        const map = CV.chart.axes(ctx, box, {
            xRange: [0, 260], yRange: [0, 10], ticks: { x: [0, 50, 100, 150, 200, 250], y: [0, 2, 4, 6, 8, 10] },
            xFormat: v => String(v), yFormat: v => String(v), xLabel: 'Mass number A',
        });
        yLabel(ctx, w < 480 ? '' : 'B/A (MeV per nucleon)', box);
        CV.chart.line(ctx, map, bestCurve.filter(p => p.A >= 4).map(p => [p.A, p.ba]), { color: P.accent, width: 2 });
        ctx.font = P.font(11, 600);
        Object.entries(MEASURED).forEach(([k, v]) => {
            const [z, a] = k.split('-').map(Number);
            const x = map.x(a), y = map.y(v);
            ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2);
            ctx.fillStyle = '#FFFFFF'; ctx.fill();
            ctx.strokeStyle = P.ink; ctx.lineWidth = 1.5; ctx.stroke();
            if (LABELLED.has(k)) {
                ctx.fillStyle = P.ink;
                ctx.textAlign = a > 200 ? 'right' : 'left';
                ctx.textBaseline = k === '28-62' ? 'bottom' : 'top';
                const dy = k === '28-62' ? -6 : 6;
                ctx.fillText(sym(z) + '-' + a, x + (a > 200 ? -6 : 6), y + dy);
            }
        });
        // current nuclide
        const z = st.bez, a = st.bea, b = semf(z, a);
        if (isFinite(b) && b > 0 && a <= 260) {
            ctx.beginPath(); ctx.arc(map.x(a), map.y(b / a), 7, 0, Math.PI * 2);
            ctx.fillStyle = P.get('data-orange'); ctx.fill();
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2; ctx.stroke();
        }
        // regions
        ctx.fillStyle = P.muted;
        ctx.font = P.font(12, 500);
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText('← fusion releases energy', map.x(6), map.y(3.6));
        ctx.textAlign = 'right';
        ctx.fillText('fission releases energy →', map.x(256), map.y(6.6));
    }

    function updateBE() {
        st.bez = Math.max(1, Math.min(118, Math.round(st.bez)));
        st.bea = Math.max(1, Math.min(300, Math.round(st.bea)));
        beEl.value = String(st.bez);
        if (document.activeElement !== beA) beA.value = st.bea;
        const b = semf(st.bez, st.bea);
        const key = st.bez + '-' + st.bea;
        const name = sym(st.bez) + '-' + st.bea;
        const valid = st.bea >= st.bez && isFinite(b);
        $('be-b').textContent = valid ? num(b, 4) + ' MeV' : '—';
        $('be-ba').textContent = valid ? num(b / st.bea, 3) + ' MeV' : '—';
        $('be-exp').textContent = MEASURED[key] ? MEASURED[key].toFixed(3) + ' MeV (' + name + ')' : 'not in table';
        $('be-peak').textContent = 'A = ' + peak.A + ' (' + sym(peak.Z) + '-' + peak.A + '), B/A = ' + peak.ba.toFixed(2) + ' MeV';
        let note = '';
        if (!valid) note = 'The mass number must be at least Z (' + st.bez + ').';
        else if (b <= 0) note = 'The formula gives no binding for ' + name + ': this combination is far from stable.';
        else if (st.bea < 20) note = 'The liquid-drop formula is rough for light nuclei: it misses the extra stability of shells such as ⁴He.';
        else note = 'Nuclei near the peak (Fe, Ni) are the most tightly bound, which is why stars cannot gain energy by fusing beyond iron.';
        $('be-note').textContent = note;
        beA11y.update('Semi-empirical curve peaks at A = ' + peak.A + ' with ' + peak.ba.toFixed(2) + ' MeV per nucleon. ' +
            (valid ? name + ': ' + num(b / st.bea, 3) + ' MeV per nucleon.' : ''));
        beLoop.invalidate();
        save();
    }
    beEl.addEventListener('change', () => {
        st.bez = parseInt(beEl.value, 10);
        const el = BY_Z[st.bez];
        if (el) st.bea = Math.max(st.bez, Math.round(el.mass));
        beA.value = st.bea;
        updateBE();
    });
    beA.addEventListener('input', () => { const v = parseInt(beA.value, 10); if (v >= 1 && v <= 300) { st.bea = v; updateBE(); } });
    updateBE();

    // ═════════════════════════ 5. Decay equations ═════════════════════════
    const eqEl = $('eq-element'), eqA = $('eq-a');
    ELEMENTS.forEach(e => eqEl.append(new Option(e.z + ' · ' + e.symbol + ' · ' + e.name, String(e.z))));
    const MODES = {
        alpha: { dA: -4, dZ: -2, particle: ['4', '2', 'He'], extra: '', name: 'alpha particle' },
        'beta-': { dA: 0, dZ: 1, particle: ['0', MINUS + '1', 'e'], extra: '+ ν̄', name: 'electron (beta-minus particle) and an antineutrino' },
        'beta+': { dA: 0, dZ: -1, particle: ['0', '+1', 'e'], extra: '+ ν', name: 'positron (beta-plus particle) and a neutrino' },
        gamma: { dA: 0, dZ: 0, particle: ['0', '0', 'γ'], extra: '', name: 'gamma photon' },
    };
    function nuclide(a, z, s, cls) {
        const n = document.createElement('span');
        n.className = 'nuc' + (cls ? ' ' + cls : '');
        const sa = document.createElement('span'); sa.className = 'nuc-a'; sa.textContent = a;
        const sz = document.createElement('span'); sz.className = 'nuc-z'; sz.textContent = z;
        const ss = document.createElement('span'); ss.className = 'nuc-s'; ss.textContent = s;
        n.append(sa, sz, ss);
        return n;
    }
    function op(t) { const s = document.createElement('span'); s.className = 'nu-op'; s.textContent = t; s.setAttribute('aria-hidden', 'true'); return s; }

    function updateEq() {
        const m = MODES[st.em] ? st.em : 'alpha';
        st.em = m;
        st.ez = Math.max(1, Math.min(118, Math.round(st.ez)));
        st.ea = Math.max(1, Math.min(300, Math.round(st.ea)));
        eqEl.value = String(st.ez);
        if (document.activeElement !== eqA) eqA.value = st.ea;
        document.querySelectorAll('input[name="eq-mode"]').forEach(r => { r.checked = r.value === m; });
        const mode = MODES[m];
        const out = $('eq-out');
        const z = st.ez, a = st.ea;
        const dz = z + mode.dZ, da = a + mode.dA;
        let problem = '';
        if (a < z) problem = 'A must be at least Z: a nucleus cannot have fewer nucleons than protons.';
        else if (dz < 1 || da < dz || da < 1) problem = 'This nucleus cannot undergo ' + (m === 'alpha' ? 'α' : m === 'beta+' ? 'β⁺' : 'β⁻') + ' decay: the daughter would not exist.';
        else if (dz > 118) problem = 'The daughter would have Z > 118, beyond the known elements.';
        if (problem) {
            out.replaceChildren();
            out.setAttribute('aria-label', 'No valid equation');
            $('eq-daughter').textContent = '—';
            $('eq-change').textContent = '—';
            $('eq-check').textContent = '—';
            $('eq-note').textContent = problem;
            save();
            return;
        }
        const pSym = sym(z), dSym = sym(dz);
        const parts = [nuclide(String(a), String(z), pSym + (m === 'gamma' ? '*' : '')), op('→'),
            nuclide(String(da), String(dz), dSym, 'is-daughter'), op('+'), nuclide(mode.particle[0], mode.particle[1], mode.particle[2])];
        if (mode.extra) { const x = document.createElement('span'); x.className = 'nu-extra'; x.textContent = mode.extra; parts.push(x); }
        out.replaceChildren(...parts);
        out.setAttribute('aria-label', ename(z) + '-' + a + ' decays to ' + ename(dz).toLowerCase() + '-' + da + ' plus ' + (m === 'alpha' ? 'an ' : 'a ') + mode.name + '.');
        $('eq-daughter').textContent = dSym + '-' + da + ' (' + ename(dz) + ')';
        const fmtD = v => (v > 0 ? '+' : v < 0 ? MINUS : '±') + Math.abs(v);
        $('eq-change').textContent = 'ΔA = ' + fmtD(mode.dA) + ', ΔZ = ' + fmtD(mode.dZ);
        const pA = +mode.particle[0], pZ = m === 'beta-' ? -1 : m === 'beta+' ? 1 : +mode.particle[1];
        $('eq-check').textContent = 'A: ' + a + ' = ' + da + ' + ' + pA + ' · Z: ' + z + ' = ' + dz + ' + (' + (pZ > 0 ? '+' : pZ < 0 ? MINUS : '') + Math.abs(pZ) + ')';
        const notes = {
            alpha: 'An α particle is a helium-4 nucleus: the daughter has 2 fewer protons and 4 fewer nucleons.',
            'beta-': 'A neutron becomes a proton and an electron: Z rises by 1 and A is unchanged.',
            'beta+': 'A proton becomes a neutron and a positron: Z falls by 1 and A is unchanged. (Electron capture gives the same daughter.)',
            gamma: 'An excited nucleus (marked *) drops to its ground state by emitting a photon; A and Z do not change.',
        };
        $('eq-note').textContent = notes[m];
        save();
    }
    eqEl.addEventListener('change', () => {
        st.ez = parseInt(eqEl.value, 10);
        const el = BY_Z[st.ez];
        if (el) st.ea = Math.max(st.ez, Math.round(el.mass));
        eqA.value = st.ea;
        updateEq();
    });
    eqA.addEventListener('input', () => { const v = parseInt(eqA.value, 10); if (v >= 1 && v <= 300) { st.ea = v; updateEq(); } });
    document.querySelectorAll('input[name="eq-mode"]').forEach(r => r.addEventListener('change', () => { st.em = r.value; updateEq(); }));
    document.querySelectorAll('[data-eq]').forEach(b => b.addEventListener('click', () => {
        const [z, a, m] = b.dataset.eq.split(',');
        st.ez = +z; st.ea = +a; st.em = m;
        eqA.value = st.ea;
        updateEq();
    }));
    updateEq();

    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => [gridLoop, curveLoop, chLoop, rcLoop, beLoop].forEach(l => l.invalidate()));
    }

    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#act-ratio', 'Activity',
            '<p>Activity A = λN is the number of decays per second (becquerels). It falls by half every half-life, just like the number of atoms.</p>');
        ChemExplain.register('#ch-regime', 'Radioactive equilibrium',
            '<p>When a long-lived parent feeds a short-lived daughter, the daughter decays as fast as it is made, so their activities settle into a fixed ratio.</p>');
        ChemExplain.register('#be-peak', 'Binding energy per nucleon',
            '<p>The energy needed to pull a nucleus apart, shared per proton or neutron. Iron and nickel sit at the top, so both fusion of light nuclei and fission of heavy nuclei release energy.</p>');
        ChemExplain.register('#eq-check', 'Conservation',
            '<p>Nuclear equations conserve mass number (protons + neutrons) and charge (atomic number). Electrons count as Z = −1 and positrons as Z = +1.</p>');
    }
})();

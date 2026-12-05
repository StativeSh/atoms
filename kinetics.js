// ChemVerse — Reaction Kinetics
// Integrated rate laws (order 0/1/2), half-life, linearised plots with R²,
// mystery-order data, Arrhenius plot with fitted Ea, catalyst and energy profile.
(function () {
    'use strict';

    const CV = window.ChemVerse;
    const $ = (id) => document.getElementById(id);
    const R = 8.314462618;            // J mol⁻¹ K⁻¹
    const CAT_FACTOR = 0.6;           // catalysed Ea = 0.6 × Ea
    const LIMITS = { A0: [0.05, 2], k: [1e-4, 10], logA: [4, 16], Ea: [10, 200], T: [200, 800], dH: [-150, 100] };
    const DEFAULTS = { order: 1, kmode: 'k', k: 0.1, A0: 1, logA: 10, Ea: 75, T: 298.15, cat: false, dH: -50, mystery: 0 };
    const K_UNITS = ['M s⁻¹', 's⁻¹', 'M⁻¹ s⁻¹'];

    const url = CV.state.read(DEFAULTS);
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const state = {
        order: [0, 1, 2].includes(url.order) ? url.order : 1,
        kmode: url.kmode === 'arr' ? 'arr' : 'k',
        k: clamp(url.k, ...LIMITS.k),
        A0: clamp(url.A0, ...LIMITS.A0),
        logA: clamp(url.logA, ...LIMITS.logA),
        Ea: clamp(url.Ea, ...LIMITS.Ea),
        T: clamp(url.T, ...LIMITS.T),
        cat: !!url.cat,
        dH: clamp(url.dH, ...LIMITS.dH),
        mystery: Math.max(0, Math.floor(url.mystery) || 0),
        frac: 0,                       // time cursor as a fraction of the plotted range
    };
    let runs = [];
    let mystery = null;                // {order, k, A0, pts:[[t, A]], tEnd}
    let playing = false;
    const reduced = CV.prefs.reducedMotion();

    // ── Random numbers (seeded, reproducible) ──
    function rng(seed) {
        let s = seed >>> 0;
        const next = () => {
            s = (s + 0x6D2B79F5) | 0;
            let t = s;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        next.gauss = () => {
            let u = 0;
            while (u === 0) u = next();
            return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
        };
        return next;
    }
    const noise = rng(20261204);

    // ── Kinetics ──
    function eaEff() { return state.Ea * (state.cat ? CAT_FACTOR : 1); }
    function arrK(T, Ea) { return Math.pow(10, state.logA) * Math.exp(-Ea * 1000 / (R * T)); }
    function kNow() { return state.kmode === 'arr' ? arrK(state.T, eaEff()) : state.k; }

    function conc(order, k, A0, t) {
        if (order === 0) return Math.max(0, A0 - k * t);
        if (order === 1) return A0 * Math.exp(-k * t);
        return A0 / (1 + k * A0 * t);
    }
    function halfLife(order, k, A0) {
        if (order === 0) return A0 / (2 * k);
        if (order === 1) return Math.LN2 / k;
        return 1 / (k * A0);
    }
    function tMax(order, k, A0) {
        if (order === 0) return 1.25 * A0 / k;
        if (order === 1) return 5 * Math.LN2 / k;
        return 9 / (k * A0);
    }
    const TRANSFORMS = [
        (A) => A,
        (A) => (A > 0 ? Math.log(A) : NaN),
        (A) => (A > 0 ? 1 / A : NaN),
    ];

    /** Least-squares line through finite points. */
    function fit(points) {
        const p = points.filter(([x, y]) => isFinite(x) && isFinite(y));
        const n = p.length;
        if (n < 2) return null;
        let sx = 0, sy = 0;
        p.forEach(([x, y]) => { sx += x; sy += y; });
        const mx = sx / n, my = sy / n;
        let sxx = 0, sxy = 0, syy = 0;
        p.forEach(([x, y]) => { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); syy += (y - my) ** 2; });
        if (sxx === 0) return null;
        const slope = sxy / sxx, icpt = my - slope * mx;
        let ssr = 0;
        p.forEach(([x, y]) => { ssr += (y - (icpt + slope * x)) ** 2; });
        return { slope, icpt, r2: syy > 0 ? 1 - ssr / syy : 1, n };
    }

    function makeMystery(seed) {
        const r = rng(seed);
        const order = Math.floor(r() * 3);
        const A0 = 1;
        const tEnd = [60, 120, 300, 600][Math.floor(r() * 4)];
        const left = 0.13 + r() * 0.05;               // fraction left at the last point
        let k;
        if (order === 0) k = (1 - left) * A0 / tEnd;
        else if (order === 1) k = Math.log(1 / left) / tEnd;
        else k = (1 / left - 1) / (A0 * tEnd);
        const pts = [];
        for (let i = 0; i < 12; i++) {
            const t = tEnd * i / 11;
            const A = conc(order, k, A0, t);
            pts.push([t, Math.max(0.005, A * (1 + 0.02 * r.gauss()) + 0.003 * r.gauss())]);
        }
        return { order, k, A0, tEnd, pts };
    }

    /** Data shown in the plots: the model curve, or the mystery points. */
    function dataset() {
        if (mystery) return { points: mystery.pts, tEnd: mystery.tEnd, A0: mystery.A0, curve: null };
        const k = kNow(), A0 = state.A0;
        const te = tMax(state.order, k, A0);
        const curve = [];
        for (let i = 0; i <= 240; i++) {
            const t = te * i / 240;
            curve.push([t, conc(state.order, k, A0, t)]);
        }
        // Sample points for the fits: stop before zero-order completion so ln and 1/[A] exist.
        const tFit = state.order === 0 ? 0.9 * A0 / k : te;
        const points = [];
        for (let i = 0; i <= 40; i++) { const t = tFit * i / 40; points.push([t, conc(state.order, k, A0, t)]); }
        return { points, tEnd: te, A0, curve };
    }

    // ── Canvases ──
    let loop = null;
    const redraw = () => { if (loop) loop.invalidate(); };
    const cv = {};
    [['conc', 'Concentration of A against time'], ['lin0', '[A] against time with straight-line fit'],
        ['lin1', 'ln[A] against time with straight-line fit'], ['lin2', '1/[A] against time with straight-line fit'],
        ['arr', 'Arrhenius plot of ln k against 1/T'], ['profile', 'Reaction energy profile'],
        ['particle', 'Particle picture of A turning into products']].forEach(([id, label]) => {
        cv[id] = CV.canvas.setup('#' + id + '-canvas', { onResize: redraw });
        cv[id].a11y = CV.canvas.a11y(cv[id].canvas, { label, summaryEl: $(id + '-summary') || undefined });
    });

    const tFmt = (v) => CV.fmt.num(v, 3, { trim: true });
    function timeUnitLabel() { return 'Time (s)'; }

    function drawConc(ds) {
        const h = cv.conc, ctx = h.ctx, P = CV.palette;
        ctx.clearRect(0, 0, h.width, h.height);
        const plot = { x: 62, y: 18, w: h.width - 82, h: h.height - 68 };
        const yTop = Math.max(...ds.points.map(p => p[1]), ds.A0) * 1.1;
        const map = CV.chart.axes(ctx, plot, { xRange: [0, ds.tEnd], yRange: [0, yTop], xLabel: timeUnitLabel(), yLabel: '[A] (M)', xFormat: tFmt });
        const t = state.frac * ds.tEnd;
        if (ds.curve) {
            CV.chart.line(ctx, map, ds.curve, { color: P.accent, width: 2.5 });
            // Half-life markers
            const th = halfLife(state.order, kNow(), ds.A0);
            if (th < ds.tEnd) {
                CV.chart.line(ctx, map, [[0, ds.A0 / 2], [th, ds.A0 / 2], [th, 0]], { color: P.dataGreen, width: 1.5, dash: [5, 4] });
                ctx.fillStyle = P.textGreen;
                ctx.font = CV.palette.font(12, 600, 'body');
                ctx.textAlign = 'left';
                ctx.textBaseline = 'bottom';
                ctx.fillText('t½', map.x(th) + 5, map.y(0) - 4);
            }
            // Time cursor
            const A = conc(state.order, kNow(), ds.A0, t);
            ctx.strokeStyle = P.muted; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(map.x(t), plot.y); ctx.lineTo(map.x(t), plot.y + plot.h); ctx.stroke();
            ctx.fillStyle = P.accent; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(map.x(t), map.y(A), 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            h.a11y.update(orderName(state.order) + ' decay of A from ' + CV.fmt.num(ds.A0, 3) + ' M with k = ' + kText() +
                '. Half-life ' + CV.fmt.num(halfLife(state.order, kNow(), ds.A0), 4) + ' s. At t = ' + tFmt(t) + ' s, [A] = ' + CV.fmt.conc(A, 3) + '.');
        } else {
            drawPoints(ctx, map, ds.points, P.accent);
            h.a11y.update('Mystery data: ' + ds.points.length + ' measured concentrations from ' + CV.fmt.num(ds.points[0][1], 3) + ' M down to ' +
                CV.fmt.num(ds.points[ds.points.length - 1][1], 3) + ' M over ' + tFmt(ds.tEnd) + ' s.');
        }
    }

    function drawPoints(ctx, map, pts, colour) {
        ctx.save();
        ctx.fillStyle = colour;
        pts.forEach(([x, y]) => {
            if (!isFinite(y)) return;
            ctx.beginPath(); ctx.arc(map.x(x), map.y(y), 4, 0, Math.PI * 2); ctx.fill();
        });
        ctx.restore();
    }

    const LIN_LABELS = ['[A] (M)', 'ln[A]', '1/[A] (M⁻¹)'];
    function drawLinear(ds) {
        const fits = [];
        for (let i = 0; i < 3; i++) {
            const pts = ds.points.map(([t, A]) => [t, TRANSFORMS[i](A)]);
            const f = fit(pts);
            fits.push(f);
            const h = cv['lin' + i], ctx = h.ctx, P = CV.palette;
            ctx.clearRect(0, 0, h.width, h.height);
            const ys = pts.map(p => p[1]).filter(isFinite);
            let lo = Math.min(...ys), hi = Math.max(...ys);
            if (i === 0) lo = 0;
            const pad = (hi - lo) * 0.1 || 1;
            if (i !== 0) lo -= pad;
            hi += pad;
            const plot = { x: 52, y: 12, w: h.width - 64, h: h.height - 58 };
            const map = CV.chart.axes(ctx, plot, { xRange: [0, ds.points[ds.points.length - 1][0]], yRange: [lo, hi], xLabel: 't (s)', yLabel: LIN_LABELS[i], ticks: { x: 3, y: 4 }, xFormat: tFmt });
            if (f) CV.chart.line(ctx, map, [[0, f.icpt], [map.invX(plot.x + plot.w), f.icpt + f.slope * map.invX(plot.x + plot.w)]], { color: P.dataOrange, width: 1.5, dash: [6, 4] });
            if (mystery) drawPoints(ctx, map, pts, P.accent);
            else CV.chart.line(ctx, map, pts, { color: P.accent, width: 2.5 });
            const r2 = f ? f.r2 : NaN;
            h.a11y.update(LIN_LABELS[i] + ' against time. Straight-line fit R² = ' + (isFinite(r2) ? r2.toFixed(4) : 'not available') + '.');
        }
        return fits;
    }

    /** R² readouts for the three linearised plots (DOM text, updated synchronously). */
    function updateR2(ds) {
        const r2s = [0, 1, 2].map(i => { const f = fit(ds.points.map(([t, A]) => [t, TRANSFORMS[i](A)])); return f ? f.r2 : NaN; });
        let best = -1;
        r2s.forEach((r, i) => { if (isFinite(r) && (best < 0 || r > r2s[best])) best = i; });
        r2s.forEach((r, i) => {
            $('r2-' + i).textContent = isFinite(r) ? r.toFixed(4) : '—';
            $('r2-' + i).parentElement.classList.toggle('is-best', i === best);
        });
    }

    function drawArrhenius() {
        const h = cv.arr, ctx = h.ctx, P = CV.palette;
        ctx.clearRect(0, 0, h.width, h.height);
        const plot = { x: 58, y: 14, w: h.width - 72, h: h.height - 62 };
        if (!runs.length) {
            CV.chart.axes(ctx, plot, { xRange: [1.2, 5], yRange: [-10, 0], xLabel: '1000 / T (K⁻¹)', yLabel: 'ln k', ticks: { x: 4, y: 4 } });
            CV.chart.placeholder(ctx, plot, 'Record runs to plot');
            h.a11y.update('No runs recorded yet.');
            return null;
        }
        const pts = runs.map(r => [1000 / r.T, Math.log(r.k)]);
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const xPad = Math.max(0.05, (Math.max(...xs) - Math.min(...xs)) * 0.12);
        const yPad = Math.max(0.3, (Math.max(...ys) - Math.min(...ys)) * 0.12);
        const map = CV.chart.axes(ctx, plot, {
            xRange: [Math.min(...xs) - xPad, Math.max(...xs) + xPad], yRange: [Math.min(...ys) - yPad, Math.max(...ys) + yPad],
            xLabel: '1000 / T (K⁻¹)', yLabel: 'ln k', ticks: { x: 4, y: 4 },
        });
        const f = fitArrhenius();
        if (f) {
            const x0 = map.invX(plot.x), x1 = map.invX(plot.x + plot.w);
            CV.chart.line(ctx, map, [[x0, f.icpt + f.slope * x0 / 1000], [x1, f.icpt + f.slope * x1 / 1000]], { color: P.dataOrange, width: 1.5, dash: [6, 4] });
        }
        runs.forEach((r, i) => drawPoints(ctx, map, [pts[i]], r.cat ? P.dataGreen : P.accent));
        h.a11y.update(runs.length + ' runs plotted as ln k against 1/T.' + (f ? ' Fitted line gives Ea = ' + CV.fmt.num(f.Ea, 4) + ' kJ/mol.' : ''));
        return f;
    }

    /** Fit ln k vs 1/T (in K⁻¹) for runs of one catalyst state (the latest one recorded). */
    function fitArrhenius() {
        if (!runs.length) return null;
        const cat = runs[runs.length - 1].cat;
        const set = runs.filter(r => r.cat === cat);
        if (new Set(set.map(r => r.T)).size < 2) return null;
        const f = fit(set.map(r => [1 / r.T, Math.log(r.k)]));
        if (!f) return null;
        return { slope: f.slope, icpt: f.icpt, r2: f.r2, Ea: -f.slope * R / 1000, lnA: f.icpt, cat, n: f.n };
    }

    function drawProfile() {
        const h = cv.profile, ctx = h.ctx, P = CV.palette;
        ctx.clearRect(0, 0, h.width, h.height);
        const Ea = state.Ea, dH = state.dH;
        const peak = Math.max(Ea, dH + 5);
        const peakCat = Math.max(Ea * CAT_FACTOR, dH + 5);
        const lo = Math.min(0, dH) - 20, hi = peak + 25;
        const plot = { x: 52, y: 12, w: h.width - 64, h: h.height - 40 };
        const y = (E) => plot.y + plot.h - (E - lo) / (hi - lo) * plot.h;
        const x = (s) => plot.x + s * plot.w;
        const path = (top) => {
            const out = [];
            for (let i = 0; i <= 100; i++) {
                const s = i / 100;
                let E;
                if (s < 0.2) E = 0;
                else if (s < 0.5) E = top * (1 - Math.cos(Math.PI * (s - 0.2) / 0.3)) / 2;
                else if (s < 0.8) E = dH + (top - dH) * (1 + Math.cos(Math.PI * (s - 0.5) / 0.3)) / 2;
                else E = dH;
                out.push([x(s), y(E)]);
            }
            return out;
        };
        const stroke = (pts, colour, width, dash) => {
            ctx.save(); ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.setLineDash(dash || []);
            ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke(); ctx.restore();
        };
        // Axes
        ctx.strokeStyle = P.muted; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(plot.x, plot.y); ctx.lineTo(plot.x, plot.y + plot.h); ctx.lineTo(plot.x + plot.w, plot.y + plot.h); ctx.stroke();
        ctx.fillStyle = P.ink; ctx.font = CV.palette.font(12, 500, 'body'); ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText('Reaction progress', plot.x + plot.w / 2, plot.y + plot.h + 8);
        ctx.save(); ctx.translate(plot.x - 14, plot.y + plot.h / 2); ctx.rotate(-Math.PI / 2); ctx.textBaseline = 'bottom';
        ctx.fillText('Energy (kJ/mol)', 0, 0); ctx.restore();

        stroke(path(peak), state.cat ? CV.palette.alpha(P.accent, 0.45) : P.accent, 2.5);
        if (state.cat) stroke(path(peakCat), P.dataGreen, 2.5, [7, 4]);
        // Ea arrow(s) and ΔH
        const arrow = (xx, e0, e1, colour, label) => {
            ctx.save(); ctx.strokeStyle = colour; ctx.fillStyle = colour; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(xx, y(e0)); ctx.lineTo(xx, y(e1)); ctx.stroke();
            const dir = e1 > e0 ? -1 : 1;
            ctx.beginPath(); ctx.moveTo(xx, y(e1)); ctx.lineTo(xx - 4, y(e1) - dir * 7); ctx.lineTo(xx + 4, y(e1) - dir * 7); ctx.fill();
            ctx.font = CV.palette.font(11, 600, 'body'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            ctx.fillText(label, xx + 6, y((e0 + e1) / 2));
            ctx.restore();
        };
        arrow(x(0.33), 0, peak, P.textBlue, 'Ea ' + Math.round(Ea));
        if (state.cat) arrow(x(0.13), 0, peakCat, P.textGreen, Math.round(Ea * CAT_FACTOR) + '');
        if (Math.abs(dH) > 3) arrow(x(0.9), 0, dH, P.textOrange, 'ΔH');
        ctx.strokeStyle = P.hairline; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(x(0.2), y(0)); ctx.lineTo(x(0.95), y(0)); ctx.stroke(); ctx.setLineDash([]);
        h.a11y.update('Energy profile: activation energy ' + Math.round(Ea) + ' kJ/mol' + (state.cat ? ', catalysed pathway ' + Math.round(Ea * CAT_FACTOR) + ' kJ/mol' : '') +
            '; ΔH = ' + dH + ' kJ/mol (' + (dH < 0 ? 'exothermic' : dH > 0 ? 'endothermic' : 'thermoneutral') + ').');
    }

    // Particle picture
    const NP = 80;
    const pr = rng(7);
    const parts = Array.from({ length: NP }, (_, i) => ({ x: pr(), y: pr(), vx: pr() - 0.5, vy: pr() - 0.5, rank: i }));
    for (let i = NP - 1; i > 0; i--) { const j = Math.floor(pr() * (i + 1)); [parts[i].rank, parts[j].rank] = [parts[j].rank, parts[i].rank]; }

    function drawParticles(dt) {
        const h = cv.particle, ctx = h.ctx, P = CV.palette;
        ctx.clearRect(0, 0, h.width, h.height);
        const ds = mystery ? null : true;
        const frac = ds ? conc(state.order, kNow(), state.A0, state.frac * tMax(state.order, kNow(), state.A0)) / state.A0 : 1;
        const nA = Math.round(NP * frac);
        if (dt && !reduced) {
            parts.forEach(p => {
                p.x += p.vx * dt * 0.25; p.y += p.vy * dt * 0.25 * h.width / h.height;
                if (p.x < 0 || p.x > 1) { p.vx = -p.vx; p.x = clamp(p.x, 0, 1); }
                if (p.y < 0 || p.y > 1) { p.vy = -p.vy; p.y = clamp(p.y, 0, 1); }
            });
        }
        const r = Math.max(3, h.height / 30);
        parts.forEach(p => {
            const isA = p.rank < nA;
            ctx.fillStyle = isA ? P.dataBlue : P.dataGreen;
            ctx.beginPath(); ctx.arc(r + p.x * (h.width - 2 * r), r + p.y * (h.height - 2 * r), r, 0, Math.PI * 2); ctx.fill();
        });
        ctx.font = CV.palette.font(11, 500, 'body'); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillStyle = CV.palette.alpha(P.card, 0.85);
        ctx.fillRect(2, 2, 132, 18);
        ctx.fillStyle = P.textBlue; ctx.fillText('A: ' + nA, 6, 4);
        ctx.fillStyle = P.textGreen; ctx.fillText('products: ' + (NP - nA), 52, 4);
        h.a11y.update(mystery ? 'Particle view is off for mystery data.' : nA + ' of ' + NP + ' particles are still A.');
    }

    // ── Readouts ──
    function orderName(o) { return ['Zero-order', 'First-order', 'Second-order'][o]; }
    function kText() { return CV.fmt.num(kNow(), 4) + ' ' + K_UNITS[state.order]; }

    function updateReadouts() {
        const k = kNow(), A0 = state.A0;
        const te = mystery ? mystery.tEnd : tMax(state.order, k, A0);
        const t = state.frac * te;
        $('time-val').textContent = tFmt(t) + ' s';
        if (mystery) {
            ['k-val', 'half-val', 'conc-val', 'rate-val'].forEach(id => { $(id).textContent = 'hidden'; });
        } else {
            const A = conc(state.order, k, A0, t);
            $('k-val').textContent = kText();
            $('half-val').textContent = CV.fmt.num(halfLife(state.order, k, A0), 4) + ' s';
            $('conc-val').textContent = CV.fmt.conc(A, 3);
            const rate = A > 0 ? k * Math.pow(A, state.order) : 0;
            $('rate-val').textContent = CV.fmt.num(rate, 3) + ' M s⁻¹';
        }
        updateR2(dataset());
        const fa = fitArrhenius();
        if (!runs.length) $('arr-fit').textContent = 'Record runs at two or more temperatures to fit Ea.';
        else if (!fa) $('arr-fit').textContent = 'Record a run at another temperature to fit a line.';
        else {
            $('arr-fit').textContent = 'Fitted Ea = ' + CV.fmt.num(fa.Ea, 4) + ' kJ/mol' + (fa.cat ? ' (catalysed)' : '') +
                ', ln A = ' + CV.fmt.num(fa.lnA, 4) + ', R² = ' + fa.r2.toFixed(4) + ' from ' + fa.n + ' runs.';
        }
    }

    loop = CV.canvas.loop((dt) => {
        if (playing && dt > 0) {
            state.frac = Math.min(1, state.frac + dt / 8);
            $('time-slider').value = Math.round(state.frac * 1000);
            updateReadouts();
            if (state.frac >= 1) setPlaying(false);
        }
        const ds = dataset();
        drawConc(ds);
        drawLinear(ds);
        drawArrhenius();
        drawProfile();
        drawParticles(dt);
        return playing;
    });

    // ── Controls ──
    const fields = {
        A0: { num: $('a0-num'), slider: $('a0-slider'), dec: 3 },
        k: { num: $('k-num'), slider: $('k-slider'), log: true, dec: 6 },
        logA: { num: $('loga-num'), slider: $('loga-slider'), dec: 2 },
        Ea: { num: $('ea-num'), slider: $('ea-slider'), dec: 2 },
        T: { num: $('temp-num'), slider: $('temp-slider'), dec: 2 },
    };

    function syncControls() {
        $('order-select').value = String(state.order);
        $('kmode-k').checked = state.kmode === 'k';
        $('kmode-arr').checked = state.kmode === 'arr';
        const arr = state.kmode === 'arr';
        Object.entries(fields).forEach(([key, f]) => {
            const val = key === 'k' ? kNow() : state[key];
            f.slider.value = f.log ? Math.log10(val) : val;
            if (document.activeElement !== f.num) f.num.value = +(+val).toPrecision(f.dec + 1);
            const off = (key === 'k' && arr) || (['logA', 'Ea', 'T'].includes(key) && !arr);
            f.num.disabled = off; f.slider.disabled = off;
        });
        $('cat-toggle').checked = state.cat;
        $('cat-toggle').disabled = !arr;
        $('arr-fields').classList.toggle('is-off', !arr);
        $('arr-note').hidden = arr;
        ['btn-record', 'btn-series'].forEach(id => { $(id).disabled = !arr || !!mystery; });
        $('k-unit-inline').textContent = K_UNITS[state.order];
        $('dh-slider').value = state.dH;
        $('dh-val').textContent = (state.dH < 0 ? '−' + Math.abs(state.dH) : state.dH) + ' kJ/mol';
        $('btn-mystery').setAttribute('aria-pressed', String(!!mystery));
        $('btn-mystery').textContent = mystery ? 'Back to model' : 'Mystery data';
        $('mystery-panel').hidden = !mystery;
        $('order-select').disabled = !!mystery;
        $('how-to').textContent = mystery
            ? 'Mystery mode: the order is hidden. Find the straight plot below.'
            : 'Change the order or k and watch the curve. Then check which plot below is a straight line.';
        $('btn-play').textContent = playing ? 'Pause' : 'Play';
        $('btn-play').setAttribute('aria-pressed', String(playing));
    }

    function writeUrl() {
        CV.state.write({
            order: state.order, kmode: state.kmode, k: +state.k.toPrecision(6), A0: +state.A0.toPrecision(6), logA: +state.logA.toFixed(3),
            Ea: +state.Ea.toFixed(3), T: +state.T.toFixed(3), cat: state.cat, dH: state.dH, mystery: mystery ? state.mystery : 0,
        }, { defaults: DEFAULTS });
    }

    function changed() {
        syncControls();
        updateReadouts();
        writeUrl();
        loop.invalidate();
    }

    Object.entries(fields).forEach(([key, f]) => {
        f.slider.addEventListener('input', () => {
            const v = parseFloat(f.slider.value);
            state[key] = clamp(f.log ? Math.pow(10, v) : v, ...LIMITS[key]);
            changed();
        });
        f.num.addEventListener('change', () => {
            const v = parseFloat(f.num.value);
            if (isFinite(v)) state[key] = clamp(v, ...LIMITS[key]);
            f.num.value = +(+state[key]).toPrecision(f.dec + 1);
            changed();
        });
    });
    $('order-select').addEventListener('change', (e) => { state.order = +e.target.value; state.frac = 0; changed(); });
    document.querySelectorAll('input[name="kmode"]').forEach(r => r.addEventListener('change', () => {
        state.kmode = $('kmode-arr').checked ? 'arr' : 'k';
        if (state.kmode === 'k') state.cat = false;
        changed();
    }));
    $('cat-toggle').addEventListener('change', (e) => { state.cat = e.target.checked; changed(); });
    $('dh-slider').addEventListener('input', (e) => { state.dH = +e.target.value; changed(); });
    $('time-slider').addEventListener('input', (e) => { state.frac = +e.target.value / 1000; updateReadouts(); loop.invalidate(); });

    function setPlaying(on) {
        playing = on;
        if (on && state.frac >= 1) state.frac = 0;
        syncControls();
        if (on) loop.start(); else loop.stop();
        loop.invalidate();
    }
    $('btn-play').addEventListener('click', () => setPlaying(!playing));
    CV.shortcuts.register('p', 'Play or pause the reaction', () => setPlaying(!playing));

    $('btn-reset').addEventListener('click', () => {
        Object.assign(state, DEFAULTS, { frac: 0 });
        mystery = null; runs = [];
        renderRuns();
        changed();
    });

    // Mystery mode
    function startMystery(seed) {
        state.mystery = seed;
        mystery = makeMystery(seed);
        state.frac = 0;
        $('mystery-feedback').textContent = '';
        $('mystery-feedback').className = 'kn-feedback';
        document.querySelectorAll('input[name="guess"]').forEach(r => { r.checked = false; });
        changed();
    }
    const newSeed = () => 1 + Math.floor(Math.random() * 1e6);
    $('btn-mystery').addEventListener('click', () => {
        if (mystery) { mystery = null; state.mystery = 0; changed(); }
        else startMystery(newSeed());
    });
    $('btn-new-mystery').addEventListener('click', () => startMystery(newSeed()));
    $('guess-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const picked = document.querySelector('input[name="guess"]:checked');
        if (!picked || !mystery) return;
        const fb = $('mystery-feedback');
        const right = +picked.value === mystery.order;
        const kStr = CV.fmt.num(mystery.k, 3) + ' ' + K_UNITS[mystery.order];
        fb.textContent = right
            ? 'Correct: ' + orderName(mystery.order).toLowerCase() + '. The slope of the straight plot gives k = ' + kStr + '.'
            : 'Not quite. Look for the plot whose R² is closest to 1 and whose points show no curve.';
        fb.className = 'kn-feedback ' + (right ? 'is-right' : 'is-wrong');
        if (right && CV.progress) CV.progress.record('kinetics/mystery-order', 1);
    });

    // Arrhenius runs
    function addRun(T) {
        const k = arrK(T, eaEff()) * (1 + 0.01 * noise.gauss());
        runs.push({ T, k, cat: state.cat });
    }
    function renderRuns() {
        const body = $('runs-body');
        body.textContent = '';
        runs.forEach(r => {
            const tr = document.createElement('tr');
            [CV.fmt.num(r.T, 4), CV.fmt.num(r.k, 3), r.k > 0 ? Math.log(r.k).toFixed(3) : '—', (1 / r.T).toExponential(3), r.cat ? 'yes' : 'no'].forEach(v => {
                const td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
            });
            body.appendChild(tr);
        });
    }
    $('btn-record').addEventListener('click', () => { addRun(state.T); renderRuns(); changed(); });
    $('btn-series').addEventListener('click', () => {
        [-40, -20, 0, 20, 40].forEach(d => addRun(clamp(state.T + d, ...LIMITS.T)));
        renderRuns();
        changed();
    });
    $('btn-clear-runs').addEventListener('click', () => { runs = []; renderRuns(); changed(); });

    // Explain mode
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#tile-half', 'Half-life', '<p>The time for [A] to fall to half its value. Only a first-order half-life (ln 2 / k) is independent of the starting concentration.</p>');
        ChemExplain.register('.kn-lin', 'Finding the order', '<p>Each integrated rate law gives a straight line in one plot: [A] (zero order), ln[A] (first order) or 1/[A] (second order). The best R² points to the order.</p>');
        ChemExplain.register('#arr-canvas', 'Arrhenius plot', '<p>ln k = ln A − Ea/(RT). Plotting ln k against 1/T gives a line of slope −Ea/R.</p>');
        ChemExplain.register('#profile-canvas', 'Catalysts', '<p>A catalyst gives a pathway with a lower activation energy. It speeds up both directions and leaves ΔH unchanged.</p>');
    }

    window.Kinetics = {
        conc, halfLife, fit,
        get k() { return kNow(); },
        get arrheniusFit() { return fitArrhenius(); },
        get mysteryOrder() { return mystery ? mystery.order : null; },
        startMystery,
    };

    // ── Investigation host (rate-law-order and friends) ──
    const hostListeners = new Set();
    window.ChemVerseHost = {
        tool: 'kinetics',
        get(name) {
            const snap = { order: state.order, k: kNow(), A0: state.A0, T: state.T, Ea: eaEff(), halfLife: halfLife(state.order, kNow(), state.A0) };
            return name ? snap[name] : snap;
        },
        set(name, value) {
            const v = Number(value);
            if (name === 'concentrationA' || name === 'A0') { if (!isFinite(v)) return false; state.A0 = clamp(v, ...LIMITS.A0); }
            else if (name === 'order') { if (![0, 1, 2].includes(v)) return false; state.order = v; }
            else if (name === 'k') { if (!isFinite(v)) return false; state.kmode = 'k'; state.k = clamp(v, ...LIMITS.k); }
            else if (name === 'T') { if (!isFinite(v)) return false; state.T = clamp(v, ...LIMITS.T); }
            else return false;           // concentrationB, '$stage', unknown names
            changed();
            hostListeners.forEach(cb => { try { cb(); } catch (_) { /* host callback */ } });
            return true;
        },
        on(evt, cb) {
            if (evt !== 'change' || typeof cb !== 'function') return () => { };
            hostListeners.add(cb);
            return () => hostListeners.delete(cb);
        },
    };

    // ── Init ──
    if (state.mystery) mystery = makeMystery(state.mystery);
    syncControls();
    updateReadouts();
    loop.invalidate();
    CV.investigate({ exitHref: 'kinetics.html' });
})();

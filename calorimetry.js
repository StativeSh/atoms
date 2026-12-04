// ChemVerse — Calorimetry & Hess's law
// Pure model (window.CalorimetryModel) + page UI. Canvas drawing is on demand only.
(function () {
    'use strict';

    const CV = window.ChemVerse;
    const C_WATER = 4.184; // J g⁻¹ °C⁻¹

    // ─────────────────────────── data ───────────────────────────
    // Specific heats (J g⁻¹ °C⁻¹), OpenStax Chemistry 2e Table 5.1 / CRC Handbook.
    const MATERIALS = [
        { id: 'Al', name: 'Aluminium', c: 0.897 },
        { id: 'Cu', name: 'Copper', c: 0.385 },
        { id: 'Fe', name: 'Iron', c: 0.449 },
        { id: 'Pb', name: 'Lead', c: 0.130 },
        { id: 'Ag', name: 'Silver', c: 0.235 },
        { id: 'Au', name: 'Gold', c: 0.129 },
        { id: 'Zn', name: 'Zinc', c: 0.388 },
        { id: 'Ni', name: 'Nickel', c: 0.444 },
        { id: 'Ti', name: 'Titanium', c: 0.523 },
        { id: 'Sn', name: 'Tin', c: 0.227 },
    ];
    // ΔsolnH at infinite dilution, 25 °C (kJ/mol), CRC Handbook.
    const SOLUTES = [
        { id: 'NaOH', name: 'NaOH (sodium hydroxide)', M: 40.00, dH: -44.5 },
        { id: 'NH4NO3', name: 'NH₄NO₃ (ammonium nitrate)', M: 80.04, dH: 25.7 },
        { id: 'KCl', name: 'KCl (potassium chloride)', M: 74.55, dH: 17.2 },
        { id: 'CaCl2', name: 'CaCl₂ (calcium chloride)', M: 110.98, dH: -81.3 },
        { id: 'NH4Cl', name: 'NH₄Cl (ammonium chloride)', M: 53.49, dH: 14.8 },
        { id: 'LiCl', name: 'LiCl (lithium chloride)', M: 42.39, dH: -37.0 },
    ];
    const NEUTRALISATION_DH = -55.8; // kJ per mol H2O, strong acid + strong base
    // Standard enthalpies of combustion ΔcH° (kJ/mol), 25 °C.
    const FUELS = [
        { id: 'benzoic', name: 'Benzoic acid, C₆H₅COOH (standard)', M: 122.12, dH: -3227 },
        { id: 'sucrose', name: 'Sucrose, C₁₂H₂₂O₁₁', M: 342.30, dH: -5645 },
        { id: 'glucose', name: 'Glucose, C₆H₁₂O₆', M: 180.16, dH: -2803 },
        { id: 'naphthalene', name: 'Naphthalene, C₁₀H₈', M: 128.17, dH: -5157 },
        { id: 'octane', name: 'Octane, C₈H₁₈', M: 114.23, dH: -5471 },
        { id: 'ethanol', name: 'Ethanol, C₂H₅OH', M: 46.07, dH: -1367 },
        { id: 'graphite', name: 'Graphite, C', M: 12.011, dH: -393.5 },
    ];
    const TAU = { metal: 15, dissolve: 10, neutral: 5, bomb: 25 };
    const T_END = 600, T_MIX = 60;

    // Hess's law. Signed coefficients: reactants negative, products positive.
    const SPECIES = {
        C: 'C(s)', O2: 'O₂(g)', CO: 'CO(g)', CO2: 'CO₂(g)', H2: 'H₂(g)', H2O: 'H₂O(l)',
        C2H2: 'C₂H₂(g)', N2: 'N₂(g)', NO: 'NO(g)', NO2: 'NO₂(g)', CH4: 'CH₄(g)',
    };
    const eq = (r, p, dH) => {
        const m = {};
        Object.entries(r).forEach(([k, v]) => { m[k] = -v; });
        Object.entries(p).forEach(([k, v]) => { m[k] = (m[k] || 0) + v; });
        return { coef: m, dH };
    };
    const PUZZLES = [
        {
            id: 'co', title: 'Formation of carbon monoxide',
            target: eq({ C: 1, O2: 0.5 }, { CO: 1 }, -110.5),
            known: [eq({ C: 1, O2: 1 }, { CO2: 1 }, -393.5), eq({ CO: 1, O2: 0.5 }, { CO2: 1 }, -283.0)],
            answer: [1, -1],
        },
        {
            id: 'no2', title: 'Nitrogen dioxide from N₂ and O₂',
            target: eq({ N2: 1, O2: 2 }, { NO2: 2 }, 66.4),
            known: [eq({ N2: 1, O2: 1 }, { NO: 2 }, 180.5), eq({ NO: 2, O2: 1 }, { NO2: 2 }, -114.1)],
            answer: [1, 1],
        },
        {
            id: 'ch4', title: 'Formation of methane',
            target: eq({ C: 1, H2: 2 }, { CH4: 1 }, -74.8),
            known: [eq({ CH4: 1, O2: 2 }, { CO2: 1, H2O: 2 }, -890.3), eq({ C: 1, O2: 1 }, { CO2: 1 }, -393.5), eq({ H2: 1, O2: 0.5 }, { H2O: 1 }, -285.8)],
            answer: [-1, 1, 2],
        },
        {
            id: 'c2h2', title: 'Formation of acetylene',
            target: eq({ C: 2, H2: 1 }, { C2H2: 1 }, 226.8),
            known: [eq({ C2H2: 1, O2: 2.5 }, { CO2: 2, H2O: 1 }, -1299.6), eq({ C: 1, O2: 1 }, { CO2: 1 }, -393.5), eq({ H2: 1, O2: 0.5 }, { H2O: 1 }, -285.8)],
            answer: [-1, 2, 1],
        },
    ];
    const PUZZLE_BY_ID = Object.fromEntries(PUZZLES.map(p => [p.id, p]));

    // ─────────────────────────── model ───────────────────────────
    const byId = (list, id) => list.find(x => x.id === id) || list[0];

    /**
     * Ideal (no heat loss) result for an experiment.
     * Returns heat capacity C (J/°C) of what the thermometer measures, ideal ΔT, moles n, reference ΔH.
     */
    function compute(p) {
        const cup = p.mode === 'bomb' ? 0 : Math.max(0, p.cup || 0);
        if (p.mode === 'metal') {
            const mat = byId(MATERIALS, p.mat);
            const Cm = p.mm * mat.c, Cw = p.mw * C_WATER + cup;
            const Tf = (Cm * p.mt + Cw * p.t0) / (Cm + Cw);
            return { mode: 'metal', C: Cw, Cm, dT: Tf - p.t0, Tf, q: Cw * (Tf - p.t0), ref: mat.c, mat };
        }
        if (p.mode === 'dissolve') {
            const s = byId(SOLUTES, p.sol);
            const n = p.sm / s.M;
            const C = (p.sw + p.sm) * C_WATER + cup;
            const dT = -n * s.dH * 1000 / C;
            return { mode: 'dissolve', C, n, dT, Tf: p.t0 + dT, ref: s.dH, solute: s };
        }
        if (p.mode === 'neutral') {
            const n = Math.min(p.ca * p.va, p.cb * p.vb) / 1000;
            const C = (p.va + p.vb) * 1.00 * C_WATER + cup;
            const dT = -n * NEUTRALISATION_DH * 1000 / C;
            return { mode: 'neutral', C, n, dT, Tf: p.t0 + dT, ref: NEUTRALISATION_DH };
        }
        const f = byId(FUELS, p.fuel);
        const n = p.fm / f.M;
        const C = p.cc * 1000;
        const dT = -n * f.dH * 1000 / C;
        return { mode: 'bomb', C, n, dT, Tf: p.t0 + dT, ref: f.dH, fuel: f };
    }

    /**
     * Simulated temperature-time record with Newton heat loss (k in s⁻¹) and the
     * standard back-extrapolation of the late linear part to the mixing time.
     */
    function simulate(p) {
        const ideal = compute(p);
        const tau = TAU[p.mode] || 10, k = Math.max(0, p.k || 0);
        const pts = [];
        let T = p.t0;
        const h = 0.25;
        for (let i = 0; i <= T_END / h; i++) {
            const t = i * h;
            if (i % 8 === 0) pts.push([t, T]);
            const src = t >= T_MIX ? ideal.dT / tau * Math.exp(-(t - T_MIX) / tau) : 0;
            // midpoint step for the source, implicit-free Euler for loss (h·k ≪ 1)
            const srcMid = (t + h / 2) >= T_MIX ? ideal.dT / tau * Math.exp(-(t + h / 2 - T_MIX) / tau) : src;
            T += h * (srcMid - k * (T - p.t0));
        }
        // Newton cooling: ln|T − T_room| is linear in t once mixing is over. Fit it and
        // extrapolate back to the mixing time (the curved analogue of the textbook straight line).
        const fitFrom = T_MIX + Math.max(8 * tau, 120);
        const sign = ideal.dT < 0 ? -1 : 1;
        let sx = 0, sy = 0, sxx = 0, sxy = 0, n = 0;
        pts.forEach(([t, y]) => {
            const d = sign * (y - p.t0);
            if (t < fitFrom || !(d > 1e-9)) return;
            const ly = Math.log(d);
            sx += t; sy += ly; sxx += t * t; sxy += t * ly; n++;
        });
        let slope = 0, intercept = -Infinity;
        if (n >= 2) {
            slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
            intercept = (sy - slope * sx) / n;
        }
        const fitT = t => p.t0 + sign * Math.exp(intercept + slope * t);
        const Tex = n >= 2 ? fitT(T_MIX) : p.t0;
        const peak = pts.reduce((best, q) => (Math.abs(q[1] - p.t0) > Math.abs(best - p.t0) ? q[1] : best), p.t0);
        const dTc = Tex - p.t0;
        const out = { ideal, pts, slope, intercept, fitT, Tex, peak, dT: dTc, fitFrom, tau, k };
        if (p.mode === 'metal') {
            out.q = ideal.C * dTc;
            out.result = out.q / (p.mm * (p.mt - Tex)); // measured specific heat
        } else if (p.mode === 'bomb') {
            out.q = ideal.C * dTc;
            out.result = -out.q / ideal.n / 1000; // kJ/mol
        } else {
            out.q = ideal.C * dTc;
            out.result = -out.q / ideal.n / 1000; // kJ/mol
        }
        return out;
    }

    /** Sum known equations with factors. Returns signed net coefficients and ΔH. */
    function hessSum(puzzle, factors) {
        const net = {};
        let dH = 0;
        puzzle.known.forEach((e, i) => {
            const f = factors[i] || 0;
            if (!f) return;
            Object.entries(e.coef).forEach(([k, v]) => { net[k] = (net[k] || 0) + f * v; });
            dH += f * e.dH;
        });
        Object.keys(net).forEach(k => { if (Math.abs(net[k]) < 1e-9) delete net[k]; });
        return { net, dH };
    }

    /** Species whose net coefficient differs from the target (empty when solved). */
    function hessCheck(puzzle, factors) {
        const { net, dH } = hessSum(puzzle, factors);
        const keys = new Set([...Object.keys(net), ...Object.keys(puzzle.target.coef)]);
        const diff = [...keys].filter(k => Math.abs((net[k] || 0) - (puzzle.target.coef[k] || 0)) > 1e-9);
        return { solved: diff.length === 0, diff, net, dH };
    }

    window.CalorimetryModel = { MATERIALS, SOLUTES, FUELS, PUZZLES, NEUTRALISATION_DH, compute, simulate, hessSum, hessCheck };

    // ─────────────────────────── page ───────────────────────────
    if (!CV || !document.getElementById('app-canvas')) return;

    const fmt = CV.fmt, pal = CV.palette;
    const $ = id => document.getElementById(id);
    const num = (v, s) => fmt.num(v, s || 3);
    const fixed = (v, d) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
    const signed = (v, d) => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(d);

    const DEFAULTS = {
        mode: 'metal', mat: 'Cu', mm: 59.7, mt: 100, mw: 60, sol: 'NH4NO3', sm: 5, sw: 100,
        ca: 1, va: 50, cb: 1, vb: 50, fuel: 'benzoic', fm: 1, cc: 10, t0: 22, cup: 0, kl: 3,
        hp: 'co', hf: '',
    };
    const S = CV.state.read(DEFAULTS);
    if (!['metal', 'dissolve', 'neutral', 'bomb'].includes(S.mode)) S.mode = DEFAULTS.mode;
    if (!PUZZLE_BY_ID[S.hp]) S.hp = DEFAULTS.hp;
    const save = () => CV.state.write(S, { defaults: DEFAULTS });
    const reduced = () => CV.prefs.reducedMotion();
    const kOf = () => Math.max(0, Math.min(10, S.kl)) * 0.0002;

    function fill(sel, list, value, label) {
        list.forEach(x => {
            const o = document.createElement('option');
            o.value = x.id; o.textContent = label(x);
            sel.appendChild(o);
        });
        sel.value = byId(list, value).id;
    }
    fill($('metal-mat'), MATERIALS, S.mat, m => m.name + ' (c = ' + m.c.toFixed(3) + ' J/g·°C)');
    fill($('sol-solute'), SOLUTES, S.sol, s => s.name);
    fill($('bomb-fuel'), FUELS, S.fuel, f => f.name);

    const NUM_FIELDS = [
        ['metal-m', 'mm', 1, 1000], ['metal-t', 'mt', -50, 300], ['metal-w', 'mw', 10, 1000],
        ['sol-m', 'sm', 0.1, 100], ['sol-w', 'sw', 10, 1000],
        ['neu-ca', 'ca', 0.01, 6], ['neu-va', 'va', 1, 500], ['neu-cb', 'cb', 0.01, 6], ['neu-vb', 'vb', 1, 500],
        ['bomb-m', 'fm', 0.01, 10], ['bomb-c', 'cc', 1, 50], ['t0', 't0', 0, 80], ['cup', 'cup', 0, 500],
    ];

    // ── canvases ──
    let sim = null, tNow = T_END;
    const loop = CV.canvas.loop(dt => {
        if (loop.animating) tNow = Math.min(T_END, tNow + dt * 120);
        drawApparatus();
        drawChart();
        if (tNow >= T_END) { finishRun(); return false; }
        return true;
    });
    const app = CV.canvas.setup('#app-canvas', { aspect: 240 / 320, onResize: () => loop.invalidate() });
    const chart = CV.canvas.setup('#chart-canvas', { aspect: 560 / 320, onResize: () => loop.invalidate() });
    const appA11y = CV.canvas.a11y('#app-canvas', { label: 'Calorimeter with thermometer', summaryEl: '#app-summary' });
    const chartA11y = CV.canvas.a11y('#chart-canvas', { label: 'Temperature against time, with the extrapolation used to correct for heat loss', summaryEl: '#chart-summary' });

    function tempAt(t) {
        const pts = sim.pts;
        const i = Math.min(pts.length - 1, Math.max(0, Math.floor(t / 2)));
        const a = pts[i], b = pts[Math.min(pts.length - 1, i + 1)];
        if (b[0] === a[0]) return a[1];
        return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]);
    }

    function yRange() {
        let lo = S.t0, hi = S.t0;
        sim.pts.forEach(([, y]) => { lo = Math.min(lo, y); hi = Math.max(hi, y); });
        lo = Math.min(lo, sim.Tex); hi = Math.max(hi, sim.Tex);
        const pad = Math.max(0.3, (hi - lo) * 0.15);
        return [lo - pad, hi + pad];
    }

    function drawApparatus() {
        const { ctx, width: W, height: H } = app;
        ctx.clearRect(0, 0, W, H);
        if (!sim) return;
        const T = tempAt(tNow);
        const [y0, y1] = yRange();
        const cx = W * 0.42;
        const top = H * 0.30, bottom = H * 0.92;
        ctx.lineJoin = 'round';
        if (S.mode === 'bomb') {
            const bw = W * 0.62;
            ctx.fillStyle = pal.alpha(pal.accent, 0.08);
            ctx.fillRect(cx - bw / 2, top + 14, bw, bottom - top - 14);
            ctx.strokeStyle = pal.ink; ctx.lineWidth = 2;
            ctx.strokeRect(cx - bw / 2, top, bw, bottom - top);
            // steel bomb
            const iw = bw * 0.42, ih = (bottom - top) * 0.55, ix = cx - iw / 2 - bw * 0.08, iy = bottom - ih - 10;
            ctx.fillStyle = '#C7C7CC';
            ctx.beginPath(); ctx.roundRect(ix, iy, iw, ih, 8); ctx.fill();
            ctx.strokeStyle = pal.muted; ctx.stroke();
            ctx.strokeStyle = pal.get('data-orange'); ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(ix + iw * 0.35, iy); ctx.lineTo(ix + iw * 0.35, top - 18); ctx.moveTo(ix + iw * 0.65, iy); ctx.lineTo(ix + iw * 0.65, top - 18); ctx.stroke();
            if (tNow >= T_MIX && tNow < T_MIX + 20) {
                ctx.fillStyle = pal.get('data-orange');
                ctx.beginPath(); ctx.arc(ix + iw / 2, iy + ih * 0.6, 6, 0, Math.PI * 2); ctx.fill();
            }
        } else {
            // two nested foam cups
            const tw = W * 0.6, bwid = W * 0.44;
            ctx.fillStyle = pal.alpha(pal.accent, 0.08);
            const liq = top + (bottom - top) * 0.25;
            const wAt = y => bwid + (tw - bwid) * (bottom - y) / (bottom - top);
            ctx.beginPath();
            ctx.moveTo(cx - wAt(liq) / 2, liq); ctx.lineTo(cx + wAt(liq) / 2, liq);
            ctx.lineTo(cx + bwid / 2, bottom); ctx.lineTo(cx - bwid / 2, bottom); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = pal.ink; ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(cx - tw / 2, top); ctx.lineTo(cx - bwid / 2, bottom); ctx.lineTo(cx + bwid / 2, bottom); ctx.lineTo(cx + tw / 2, top);
            ctx.stroke();
            ctx.strokeStyle = pal.muted; ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cx - tw / 2 + 6, top); ctx.lineTo(cx - bwid / 2 + 5, bottom - 5); ctx.lineTo(cx + bwid / 2 - 5, bottom - 5); ctx.lineTo(cx + tw / 2 - 6, top);
            ctx.stroke();
            // lid
            ctx.fillStyle = pal.get('chip'); ctx.strokeStyle = pal.muted;
            ctx.fillRect(cx - tw / 2 - 6, top - 8, tw + 12, 8); ctx.strokeRect(cx - tw / 2 - 6, top - 8, tw + 12, 8);
            if (S.mode === 'metal' && tNow >= T_MIX) {
                ctx.fillStyle = '#B87333';
                if (S.mat !== 'Cu') ctx.fillStyle = '#9A9AA0';
                if (S.mat === 'Au') ctx.fillStyle = '#C9A227';
                ctx.fillRect(cx - 22, bottom - 22, 30, 16);
            }
        }
        // thermometer
        const tx = W * 0.80, tTop = H * 0.14, tBot = bottom - 18;
        const frac = Math.max(0, Math.min(1, (T - y0) / (y1 - y0)));
        ctx.fillStyle = '#fff'; ctx.strokeStyle = pal.ink; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(tx - 5, tTop, 10, tBot - tTop, 5); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(tx, tBot + 6, 9, 0, Math.PI * 2); ctx.fillStyle = pal.get('data-red'); ctx.fill(); ctx.stroke();
        const colTop = tBot - frac * (tBot - tTop - 10);
        ctx.fillStyle = pal.get('data-red');
        ctx.fillRect(tx - 2.5, colTop, 5, tBot - colTop + 4);
        ctx.strokeStyle = pal.muted; ctx.lineWidth = 1;
        for (let i = 0; i <= 5; i++) {
            const yy = tBot - i * (tBot - tTop - 10) / 5;
            ctx.beginPath(); ctx.moveTo(tx + 6, yy); ctx.lineTo(tx + 11, yy); ctx.stroke();
        }
        // readout
        ctx.fillStyle = pal.ink; ctx.font = pal.font(Math.max(14, W / 12), 600, 'display');
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText(T.toFixed(2) + ' °C', 10, 10);
        ctx.fillStyle = pal.muted; ctx.font = pal.font(12, 400);
        ctx.fillText('t = ' + Math.round(tNow) + ' s', 10, 14 + Math.max(14, W / 12));
    }

    function drawChart() {
        const { ctx, width: W, height: H } = chart;
        ctx.clearRect(0, 0, W, H);
        if (!sim) return;
        const narrow = W < 400;
        const box = { x: 54, y: 30, w: W - 54 - 16, h: H - 30 - 50 };
        const [y0, y1] = yRange();
        const map = CV.chart.axes(ctx, box, {
            xRange: [0, T_END], yRange: [y0, y1], xLabel: 'Time (s)', yLabel: 'Temperature (°C)',
            ticks: { x: narrow ? 3 : 6, y: 5 },
        });
        // baseline
        CV.chart.line(ctx, map, [[0, S.t0], [T_END, S.t0]], { color: pal.muted, width: 1, dash: [2, 4] });
        CV.chart.line(ctx, map, sim.pts.filter(p => p[0] <= tNow), { color: pal.accent, width: 2.5 });
        const done = tNow >= T_END;
        if (done) {
            const fit = [];
            for (let t = T_MIX; t <= T_END; t += 10) fit.push([t, sim.fitT(t)]);
            CV.chart.line(ctx, map, fit, { color: pal.get('data-orange'), width: 1.5, dash: [6, 4] });
            CV.chart.line(ctx, map, [[T_MIX, S.t0], [T_MIX, sim.Tex]], { color: pal.get('data-orange'), width: 1.5 });
            ctx.fillStyle = pal.get('data-orange');
            ctx.beginPath(); ctx.arc(map.x(T_MIX), map.y(sim.Tex), 4.5, 0, Math.PI * 2); ctx.fill();
        }
        // legend
        ctx.font = pal.font(12, 500); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        let lx = box.x + 4;
        const items = [[pal.accent, 'Measured', []]];
        if (done) items.push([pal.get('data-orange'), 'Extrapolated to mixing', [6, 4]]);
        items.forEach(([c, label, dash]) => {
            ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.setLineDash(dash);
            ctx.beginPath(); ctx.moveTo(lx, 14); ctx.lineTo(lx + 20, 14); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = pal.ink; ctx.fillText(label, lx + 26, 14);
            lx += 40 + ctx.measureText(label).width;
        });
    }

    function params() {
        return { mode: S.mode, mat: S.mat, mm: S.mm, mt: S.mt, mw: S.mw, sol: S.sol, sm: S.sm, sw: S.sw,
            ca: S.ca, va: S.va, cb: S.cb, vb: S.vb, fuel: S.fuel, fm: S.fm, cc: S.cc, t0: S.t0, cup: S.cup, k: kOf() };
    }

    function finishRun() {
        $('run-btn').disabled = false;
        $('run-btn').textContent = 'Run experiment';
    }

    function updateResults() {
        const r = sim, id = r.ideal;
        const done = tNow >= T_END;
        $('r-dt').textContent = done ? signed(r.dT, 2) + ' °C' : '…';
        const qJ = r.q;
        $('r-q').textContent = done ? (Math.abs(qJ) >= 1000 ? fixed(qJ / 1000, 2) + ' kJ' : fixed(qJ, 0) + ' J') : '…';
        let working, res, ref, resLabel;
        const peakNote = ' Peak reading ' + r.peak.toFixed(2) + ' °C; extrapolated ' + r.Tex.toFixed(2) + ' °C.';
        if (S.mode === 'metal') {
            resLabel = 'Measured c (metal)';
            res = r.result.toFixed(3) + ' J/g·°C';
            ref = id.mat.c.toFixed(3) + ' J/g·°C';
            working = 'q(water) = m c ΔT = ' + num(S.mw) + ' g × 4.184 J/g·°C' + (S.cup ? ' + ' + num(S.cup) + ' J/°C' : '') + ' × ' + signed(r.dT, 2) + ' °C = ' + fixed(qJ, 0) + ' J.  ' +
                'c(metal) = q / [m(metal)(T(metal) − T(f))] = ' + fixed(qJ, 0) + ' / (' + num(S.mm) + ' × ' + (S.mt - r.Tex).toFixed(2) + ') = ' + r.result.toFixed(3) + ' J/g·°C.  ' +
                'Ideal final temperature with no heat loss: ' + id.Tf.toFixed(2) + ' °C.' + peakNote;
        } else if (S.mode === 'bomb') {
            resLabel = 'Measured ΔcH';
            res = fixed(r.result, 0) + ' kJ/mol';
            ref = fixed(id.fuel.dH, 0) + ' kJ/mol';
            working = 'q(calorimeter) = C ΔT = ' + num(S.cc, 4) + ' kJ/°C × ' + signed(r.dT, 3) + ' °C = ' + fixed(qJ / 1000, 2) + ' kJ.  ' +
                'n = ' + num(S.fm, 4) + ' g ÷ ' + id.fuel.M + ' g/mol = ' + num(id.n, 4) + ' mol.  ΔcH ≈ ΔcU = −q / n = ' + fixed(r.result, 0) + ' kJ/mol (' + fixed(r.result / id.fuel.M, 2) + ' kJ/g).' + peakNote;
        } else {
            resLabel = S.mode === 'neutral' ? 'Measured ΔH (neutralisation)' : 'Measured ΔH (solution)';
            res = fixed(r.result, 1) + ' kJ/mol';
            ref = fixed(id.ref, 1) + ' kJ/mol';
            const mass = S.mode === 'neutral' ? S.va + S.vb : S.sw + S.sm;
            const nText = S.mode === 'neutral'
                ? 'n(H₂O formed) = limiting of ' + num(S.ca * S.va / 1000) + ' and ' + num(S.cb * S.vb / 1000) + ' mol = ' + num(id.n) + ' mol.'
                : 'n = ' + num(S.sm) + ' g ÷ ' + id.solute.M + ' g/mol = ' + num(id.n) + ' mol.';
            working = 'q(solution) = m c ΔT = ' + num(mass, 4) + ' g × 4.184 J/g·°C' + (S.cup ? ' + ' + num(S.cup) + ' J/°C' : '') + ' × ' + signed(r.dT, 2) + ' °C = ' + fixed(qJ, 0) + ' J.  ' +
                nText + '  ΔH = −q / n = ' + fixed(r.result, 1) + ' kJ/mol (' + (r.result < 0 ? 'exothermic' : 'endothermic') + ').' + peakNote;
        }
        $('r-res-label').textContent = resLabel;
        $('r-res').textContent = done ? res : '…';
        $('r-ref').textContent = ref;
        $('cal-working').textContent = done ? working : 'Running…';
        appA11y.update('Thermometer reads ' + tempAt(tNow).toFixed(2) + ' °C at ' + Math.round(tNow) + ' s.');
        chartA11y.update(done
            ? 'Temperature starts at ' + S.t0.toFixed(1) + ' °C, changes after mixing at 60 s and peaks at ' + r.peak.toFixed(2) + ' °C. Extrapolating the cooling line back to 60 s gives ' + r.Tex.toFixed(2) + ' °C, so ΔT = ' + signed(r.dT, 2) + ' °C.'
            : 'Experiment running.');
    }

    function recompute(run) {
        ['metal', 'dissolve', 'neutral', 'bomb'].forEach(m => { $('f-' + m).hidden = m !== S.mode; });
        $('cup-field').hidden = S.mode === 'bomb';
        const k = kOf();
        $('kloss-val').textContent = k === 0 ? 'none (perfect insulation)' : 'k = ' + k.toFixed(4) + ' s⁻¹';
        $('kloss').setAttribute('aria-valuetext', k === 0 ? 'No heat loss' : 'k equals ' + k.toFixed(4) + ' per second');
        sim = simulate(params());
        if (run && !reduced()) {
            tNow = 0;
            $('run-btn').disabled = true;
            $('run-btn').textContent = 'Running…';
            loop.start();
            const tick = () => { updateResults(); if (loop.animating) setTimeout(tick, 400); else updateResults(); };
            tick();
        } else {
            loop.stop();
            tNow = T_END;
            finishRun();
            loop.invalidate();
            updateResults();
        }
        save();
    }

    // wire experiment controls
    document.querySelectorAll('input[name="mode"]').forEach(r => {
        r.checked = r.value === S.mode;
        r.addEventListener('change', () => { if (r.checked) { S.mode = r.value; recompute(false); } });
    });
    NUM_FIELDS.forEach(([id, key, lo, hi]) => {
        const el = $(id);
        el.value = S[key];
        el.addEventListener('input', () => {
            const v = parseFloat(el.value);
            if (!isFinite(v)) return;
            S[key] = Math.min(hi, Math.max(lo, v));
            recompute(false);
        });
    });
    [['metal-mat', 'mat'], ['sol-solute', 'sol'], ['bomb-fuel', 'fuel']].forEach(([id, key]) => {
        S[key] = $(id).value;
        $(id).addEventListener('change', e => { S[key] = e.target.value; recompute(false); });
    });
    $('kloss').value = S.kl;
    $('kloss').addEventListener('input', e => { S.kl = parseInt(e.target.value, 10) || 0; recompute(false); });
    $('run-btn').addEventListener('click', () => recompute(true));

    // ── Hess's law builder ──
    function coefText(v) {
        const a = Math.abs(v);
        if (Math.abs(a - 1) < 1e-9) return '';
        if (Math.abs(a - 0.5) < 1e-9) return '½ ';
        if (Math.abs(a - Math.round(a)) < 1e-9) return Math.round(a) + ' ';
        if (Math.abs(a * 2 - Math.round(a * 2)) < 1e-9) return Math.round(a * 2) + '/2 ';
        return a + ' ';
    }
    function equationText(coef) {
        const keys = Object.keys(coef);
        const side = sign => keys.filter(k => Math.sign(coef[k]) === sign).map(k => coefText(coef[k]) + SPECIES[k]).join(' + ') || '0';
        return side(-1) + ' → ' + side(1);
    }
    function scaled(e, f) {
        const m = {};
        Object.entries(e.coef).forEach(([k, v]) => { m[k] = v * f; });
        return m;
    }
    const factorText = f => (f < 0 ? '−' : '') + (coefText(f).trim() || '1');
    const letter = i => String.fromCharCode(65 + i);

    let factors = [];
    function loadFactors() {
        const P = PUZZLE_BY_ID[S.hp];
        const parsed = String(S.hf || '').split(',').map(parseFloat);
        factors = P.known.map((_, i) => {
            const v = parsed[i];
            return isFinite(v) && Math.abs(v) <= 4 && Math.abs(v * 2 - Math.round(v * 2)) < 1e-9 ? v : 0;
        });
    }

    PUZZLES.forEach(p => {
        const o = document.createElement('option');
        o.value = p.id; o.textContent = p.title;
        $('hess-puzzle').appendChild(o);
    });
    $('hess-puzzle').value = S.hp;

    function setFactor(i, f) {
        factors[i] = Math.max(-4, Math.min(4, f));
        renderHess();
        const btn = document.querySelector('[data-card="' + i + '"] [data-act="' + lastAct + '"]');
        if (btn && !btn.disabled) btn.focus();
    }
    let lastAct = '';

    function button(label, act, aria, disabled, onClick) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = label; b.dataset.act = act;
        b.setAttribute('aria-label', aria);
        b.disabled = !!disabled;
        b.addEventListener('click', () => { lastAct = act; onClick(); });
        return b;
    }

    function renderHess() {
        const P = PUZZLE_BY_ID[S.hp];
        $('hess-target').textContent = 'Target: ' + equationText(P.target.coef) + '   ΔH = ?';
        const list = $('known-list');
        list.replaceChildren();
        P.known.forEach((e, i) => {
            const f = factors[i];
            const li = document.createElement('li');
            li.className = 'known-card' + (f ? ' used' : '');
            li.dataset.card = i;
            li.draggable = true;
            li.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/plain', String(i)); ev.dataTransfer.effectAllowed = 'copy'; });
            const line = document.createElement('div'); line.className = 'eq-line';
            const tag = document.createElement('span'); tag.className = 'eq-tag'; tag.textContent = '(' + letter(i) + ')';
            const txt = document.createElement('span'); txt.className = 'eq-text'; txt.textContent = equationText(f ? scaled(e, f) : e.coef);
            const dh = document.createElement('span'); dh.className = 'eq-dh'; dh.textContent = 'ΔH = ' + fixed(f ? f * e.dH : e.dH, 1) + ' kJ';
            line.append(tag, txt, dh);
            const acts = document.createElement('div'); acts.className = 'card-actions';
            const L = letter(i);
            if (!f) acts.append(button('Add to sum', 'add', 'Add equation ' + L + ' to the sum', false, () => setFactor(i, 1)));
            else acts.append(button('Remove', 'remove', 'Remove equation ' + L + ' from the sum', false, () => setFactor(i, 0)));
            acts.append(
                button('Reverse', 'rev', 'Reverse equation ' + L, !f, () => setFactor(i, -f)),
                button('× 2', 'dbl', 'Multiply equation ' + L + ' by 2', !f || Math.abs(f) >= 4, () => setFactor(i, f * 2)),
                button('÷ 2', 'half', 'Divide equation ' + L + ' by 2', !f || Math.abs(f) <= 0.5, () => setFactor(i, f / 2)),
            );
            const fx = document.createElement('span'); fx.className = 'factor';
            fx.textContent = f ? '× ' + (f < 0 ? '(' + factorText(f) + ')' : factorText(f)) : 'not used';
            acts.append(fx);
            li.append(line, acts);
            list.appendChild(li);
        });

        const sumList = $('sum-list');
        sumList.replaceChildren();
        const used = factors.map((f, i) => [f, i]).filter(([f]) => f);
        used.forEach(([f, i]) => {
            const li = document.createElement('li');
            li.textContent = factorText(f) + ' × (' + letter(i) + '):  ' + equationText(scaled(P.known[i], f)) + '   ΔH = ' + fixed(f * P.known[i].dH, 1) + ' kJ';
            sumList.appendChild(li);
        });
        $('sum-empty').hidden = used.length > 0;
        const chk = hessCheck(P, factors);
        $('net-eq').textContent = used.length ? (Object.keys(chk.net).length ? equationText(chk.net) : 'everything cancels') : '—';
        $('dh-book').textContent = used.length
            ? 'ΔH = ' + used.map(([f, i]) => '(' + factorText(f) + ')(' + fixed(P.known[i].dH, 1) + ')').join(' + ') + ' = ' + fixed(chk.dH, 1) + ' kJ'
            : '—';
        const st = $('hess-status');
        if (!used.length) { st.className = 'verdict'; st.textContent = 'Add equations to start.'; }
        else if (chk.solved) {
            st.className = 'verdict yes';
            st.textContent = '✓ The sum matches the target, so ΔH(target) = ' + fixed(chk.dH, 1) + ' kJ.';
            CV.progress.record('calorimetry/hess-' + P.id, 1);
        } else {
            st.className = 'verdict no';
            st.textContent = 'Not yet. These species still differ from the target: ' + chk.diff.map(k => SPECIES[k]).join(', ') + '.';
        }
        S.hf = factors.some(f => f) ? factors.join(',') : '';
        save();
    }

    const zone = $('sum-zone');
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drop-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drop-over'));
    zone.addEventListener('drop', e => {
        e.preventDefault(); zone.classList.remove('drop-over');
        const i = parseInt(e.dataTransfer.getData('text/plain'), 10);
        if (isFinite(i) && factors[i] === 0) { lastAct = 'remove'; setFactor(i, 1); }
    });
    $('hess-puzzle').addEventListener('change', e => { S.hp = e.target.value; S.hf = ''; loadFactors(); renderHess(); });
    $('hess-reset').addEventListener('click', () => { factors = factors.map(() => 0); renderHess(); });
    $('hess-reveal').addEventListener('click', () => { factors = PUZZLE_BY_ID[S.hp].answer.slice(); renderHess(); });

    loadFactors();
    renderHess();
    recompute(false);

    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#chart-canvas', 'Heat-loss correction', 'A real calorimeter leaks heat while it warms. Extending the cooling curve back to the moment of mixing estimates the temperature reached if no heat had been lost.');
        ChemExplain.register('#app-canvas', 'Calorimeter', 'An insulated container. The heat released or absorbed by the process changes the temperature of the water: q = mcΔT, or q = CΔT for a bomb calorimeter.');
        ChemExplain.register('#r-q', 'Sign of q', 'q here is the heat gained by the calorimeter. The process has the opposite sign: q<sub>rxn</sub> = −q<sub>calorimeter</sub>.');
        ChemExplain.register('#dh-book', 'Hess’s law', 'Enthalpy is a state function. Reversing an equation flips the sign of ΔH; multiplying it multiplies ΔH by the same factor.');
    }
})();

// ChemVerse — Phase diagrams, vapour pressure and intermolecular forces
(function () {
    'use strict';

    const CV = window.ChemVerse;
    const P = CV.palette;
    const R = 8.314462618; // J mol⁻¹ K⁻¹
    const ATM = 101325;
    const MINUS = '−';

    // ───────────────────────── Formatting ─────────────────────────
    function signed(str) { return String(str).replace(/^-/, MINUS); }
    function fmtC(K, dp) { return signed((K - 273.15).toFixed(dp ?? 1)) + ' °C'; }
    function fmtP(pa) {
        if (!isFinite(pa)) return '—';
        if (pa < 1e3) return CV.fmt.num(pa, 4) + ' Pa';
        if (pa < 1e6) return CV.fmt.num(pa / 1e3, 4) + ' kPa';
        return CV.fmt.num(pa / 1e6, 4) + ' MPa';
    }
    function fmtPShort(pa) {
        if (pa < 1e3) return CV.fmt.num(pa, 3, { trim: true }) + ' Pa';
        if (pa < 1e6) return CV.fmt.num(pa / 1e3, 3, { trim: true }) + ' kPa';
        return CV.fmt.num(pa / 1e6, 3, { trim: true }) + ' MPa';
    }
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
    function aspectFor(wide, narrow) { return window.innerWidth < 600 ? narrow : wide; }
    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    }

    // ───────────────────────── Phase-boundary data ─────────────────────────
    // Water: IAPWS (Wagner & Pruß 1993 saturation; R14-08 sublimation and ice Ih melting).
    // CO₂: Span & Wagner (1996) vapour pressure, sublimation and melting equations.
    const SUBSTANCES = {
        h2o: {
            name: 'Water', Tt: 273.16, pt: 611.657, Tc: 647.096, pc: 22.064e6,
            tRange: [200, 700], logRange: [0, 8.3], linMax: 30e6,
            tripleText: '0.01 °C · 611.657 Pa', criticalText: '373.95 °C · 22.064 MPa',
            psat(T) {
                const t = 1 - T / this.Tc;
                const s = -7.85951783 * t + 1.84408259 * Math.pow(t, 1.5) - 11.7866497 * t ** 3 +
                    22.6807411 * Math.pow(t, 3.5) - 15.9618719 * t ** 4 + 1.80122502 * Math.pow(t, 7.5);
                return this.pc * Math.exp(this.Tc / T * s);
            },
            psub(T) {
                const th = T / this.Tt;
                const s = -21.2144006 * Math.pow(th, 0.00333333333) + 27.3203819 * Math.pow(th, 1.20666667) -
                    6.10598130 * Math.pow(th, 1.70333333);
                return this.pt * Math.exp(s / th);
            },
            // Ice Ih melting pressure, valid 251.165–273.16 K (negative slope).
            pmelt(T) {
                const th = T / this.Tt;
                return this.pt * (1 + 0.119539337e7 * (1 - th ** 3) + 0.808183159e5 * (1 - Math.pow(th, 25.75)) +
                    0.333826860e4 * (1 - Math.pow(th, 103.75)));
            },
            meltT: [251.165, 273.16],
            phase(T, p) {
                if (T < this.Tt) {
                    if (p < this.psub(T)) return 'gas';
                    if (T >= this.meltT[0] && p > this.pmelt(T)) return 'liquid';
                    return 'solid';
                }
                if (T < this.Tc) return p >= this.psat(T) ? 'liquid' : 'gas';
                return p >= this.pc ? 'supercritical' : 'gas';
            },
            note: 'Water’s solid–liquid line leans to the left: ice is less dense than liquid water, so squeezing ice can melt it.',
        },
        co2: {
            name: 'Carbon dioxide', Tt: 216.592, pt: 0.51795e6, Tc: 304.1282, pc: 7.3773e6,
            tRange: [150, 350], logRange: [2, 8], linMax: 12e6,
            tripleText: MINUS + '56.56 °C · 517.95 kPa', criticalText: '30.98 °C · 7.3773 MPa',
            psat(T) {
                const t = 1 - T / this.Tc;
                const s = -7.0602087 * t + 1.9391218 * Math.pow(t, 1.5) - 1.6463597 * t * t - 3.2995634 * t ** 4;
                return this.pc * Math.exp(this.Tc / T * s);
            },
            psub(T) {
                const x = 1 - T / this.Tt;
                const s = -14.740846 * x + 2.4327015 * Math.pow(x, 1.9) - 5.3061778 * Math.pow(x, 2.9);
                return this.pt * Math.exp(this.Tt / T * s);
            },
            pmelt(T) {
                const x = T / this.Tt - 1;
                return this.pt * (1 + 1955.5390 * x + 2055.4593 * x * x);
            },
            meltT: [216.592, 350],
            phase(T, p) {
                if (T < this.Tt) return p >= this.psub(T) ? 'solid' : 'gas';
                if (p > this.pmelt(T)) return 'solid';
                if (T < this.Tc) return p >= this.psat(T) ? 'liquid' : 'gas';
                return p >= this.pc ? 'supercritical' : 'gas';
            },
            note: 'CO₂’s triple point is above 1 atm, so at everyday pressure there is no liquid: dry ice sublimes at ' + MINUS + '78.5 °C.',
        },
    };

    const PHASE_NAMES = { solid: 'Solid', liquid: 'Liquid', gas: 'Gas', supercritical: 'Supercritical fluid' };
    const PHASE_FILL = {
        solid: () => P.alpha(P.get('data-blue'), 0.10),
        liquid: () => P.alpha(P.get('data-teal'), 0.12),
        gas: () => P.alpha(P.get('data-amber'), 0.10),
        supercritical: () => P.alpha(P.get('data-violet'), 0.10),
    };

    // ───────────────────────── State ─────────────────────────
    const DEFAULTS = { sub: 'h2o', logp: true, T: 298.15, lp: 5.0057, alt: 0, liq: 'water', vlog: false, series: 'hydrides2' };
    const st = CV.state.read(DEFAULTS);
    if (!SUBSTANCES[st.sub]) st.sub = 'h2o';

    function save() { CV.state.write(st, { defaults: DEFAULTS }); }

    // ═════════════════════════ 1. Phase diagram ═════════════════════════
    const pdCanvas = document.getElementById('pd-canvas');
    const subSel = document.getElementById('pd-substance');
    const logBox = document.getElementById('pd-log');
    const tSlider = document.getElementById('pd-temp');
    const pSlider = document.getElementById('pd-pres');
    const pdA11y = CV.canvas.a11y(pdCanvas, {
        role: 'application',
        label: 'Phase diagram. Arrow keys move the state point: left and right change temperature, up and down change pressure.',
        summaryEl: '#pd-summary',
    });
    let pdBox = null, pdMap = null, regionCache = null;
    const pdLoop = CV.canvas.loop(drawPhaseDiagram);
    const pdHandle = CV.canvas.setup(pdCanvas, { aspect: aspectFor(720 / 520, 0.9), onResize: () => { regionCache = null; pdLoop.invalidate(); } });

    function sub() { return SUBSTANCES[st.sub]; }

    function yRange() {
        const s = sub();
        return logBox.checked ? s.logRange : [0, s.linMax];
    }
    function pToY(p) { return logBox.checked ? Math.log10(Math.max(p, 1e-12)) : p; }
    function yToP(v) { return logBox.checked ? Math.pow(10, v) : v; }

    function classify(T, p) {
        const s = sub();
        const near = (a, b, tol) => Math.abs(a - b) <= tol;
        const lp = Math.log10(p);
        if (near(T, s.Tt, 0.05) && near(lp, Math.log10(s.pt), 0.004)) return { key: 'triple', text: 'Triple point: solid, liquid and gas coexist' };
        if (near(T, s.Tc, 0.05) && near(lp, Math.log10(s.pc), 0.004)) return { key: 'critical', text: 'Critical point: liquid and gas become indistinguishable' };
        const phase = s.phase(T, p);
        let boundary = '';
        if (T < s.Tt && near(lp, Math.log10(s.psub(T)), 0.004)) boundary = 'Solid–gas boundary (sublimation)';
        else if (T >= s.Tt && T < s.Tc && near(lp, Math.log10(s.psat(T)), 0.004)) boundary = 'Liquid–gas boundary (boiling)';
        return { key: phase, text: boundary || PHASE_NAMES[phase], boundary: !!boundary };
    }

    function buildRegions(w, h, box) {
        const off = document.createElement('canvas');
        const dpr = pdHandle.dpr;
        off.width = Math.round(w * dpr); off.height = Math.round(h * dpr);
        const c = off.getContext('2d');
        c.scale(dpr, dpr);
        const s = sub();
        const [y0, y1] = yRange();
        const cell = 3;
        const fills = {};
        Object.keys(PHASE_FILL).forEach(k => { fills[k] = PHASE_FILL[k](); });
        const sums = {};
        for (let px = box.x; px < box.x + box.w; px += cell) {
            const T = s.tRange[0] + (px + cell / 2 - box.x) / box.w * (s.tRange[1] - s.tRange[0]);
            for (let py = box.y; py < box.y + box.h; py += cell) {
                const v = y0 + (box.y + box.h - py - cell / 2) / box.h * (y1 - y0);
                const ph = s.phase(T, yToP(v));
                c.fillStyle = fills[ph];
                c.fillRect(px, py, cell, cell);
                const a = sums[ph] || (sums[ph] = { x: 0, y: 0, n: 0 });
                a.x += px; a.y += py; a.n++;
            }
        }
        return { canvas: off, sums };
    }

    function curve(fn, Ta, Tb, n) {
        const pts = [];
        for (let i = 0; i <= n; i++) {
            const T = Ta + (Tb - Ta) * i / n;
            pts.push([T, pToY(fn(T))]);
        }
        return pts;
    }

    function drawPhaseDiagram() {
        const { ctx, width: w, height: h } = pdHandle;
        const s = sub();
        ctx.clearRect(0, 0, w, h);
        const narrow = w < 480;
        pdBox = { x: narrow ? 52 : 86, y: 14, w: w - (narrow ? 62 : 102), h: h - 62 };
        const box = pdBox;
        if (!regionCache) regionCache = buildRegions(w, h, box);
        ctx.drawImage(regionCache.canvas, 0, 0, w, h);

        const tC = CV.chart.ticks(s.tRange[0] - 273.15, s.tRange[1] - 273.15, narrow ? 4 : 7);
        const [y0, y1] = yRange();
        const yt = logBox.checked
            ? Array.from({ length: Math.floor(y1) - Math.ceil(y0) + 1 }, (_, i) => Math.ceil(y0) + i).filter((v, i, a) => !narrow || a.length < 7 || i % 2 === 0)
            : CV.chart.ticks(0, y1, 5);
        pdMap = CV.chart.axes(ctx, box, {
            xRange: s.tRange, yRange: [y0, y1],
            ticks: { x: tC.map(c => c + 273.15), y: yt },
            xFormat: v => signed(Math.round(v - 273.15)),
            yFormat: v => fmtPShort(yToP(v)),
            xLabel: 'Temperature (°C)',
        });
        yLabel(ctx, narrow ? '' : 'Pressure', box);
        const map = pdMap;

        // Phase boundaries
        const ink = P.ink;
        const style = { color: ink, width: 2 };
        CV.chart.line(ctx, map, curve(t => s.psub(t), s.tRange[0], s.Tt, 160), style);
        CV.chart.line(ctx, map, curve(t => s.psat(t), s.Tt, s.Tc, 200), style);
        if (st.sub === 'h2o') {
            CV.chart.line(ctx, map, curve(t => s.pmelt(t), s.Tt, s.meltT[0], 200), style);
        } else {
            const pts = [];
            for (let i = 0; i <= 200; i++) {
                const T = s.Tt + (s.tRange[1] - s.Tt) * i / 200;
                const p = s.pmelt(T);
                pts.push([T, pToY(p)]);
                if (pToY(p) > y1) break;
            }
            CV.chart.line(ctx, map, pts, style);
        }
        // 1 atm reference
        if (pToY(ATM) > y0 && pToY(ATM) < y1) {
            CV.chart.line(ctx, map, [[s.tRange[0], pToY(ATM)], [s.tRange[1], pToY(ATM)]], { color: P.muted, width: 1, dash: [4, 4] });
            ctx.fillStyle = P.muted;
            ctx.font = P.font(11, 500);
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText('1 atm', box.x + box.w - 4, map.y(pToY(ATM)) - 3);
        }
        // Region labels at the centroid of each region
        ctx.font = P.font(narrow ? 12 : 14, 600, 'display');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = P.get('muted-strong');
        Object.entries(regionCache.sums).forEach(([ph, a]) => {
            if (a.n < 40) return;
            ctx.fillText(PHASE_NAMES[ph], a.x / a.n, a.y / a.n);
        });
        // Special points
        const mark = (T, p, label, align) => {
            const x = map.x(T), y = map.y(pToY(p));
            if (y < box.y || y > box.y + box.h) return;
            ctx.beginPath();
            ctx.arc(x, y, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = P.ink;
            ctx.fill();
            ctx.font = P.font(11, 600);
            ctx.textAlign = align;
            ctx.textBaseline = 'top';
            ctx.fillText(label, x + (align === 'left' ? 8 : -8), y + 4);
        };
        mark(s.Tt, s.pt, 'Triple point', 'left');
        mark(s.Tc, s.pc, 'Critical point', 'right');

        // State point
        const T = st.T, p = Math.pow(10, st.lp);
        const sx = map.x(T), sy = map.y(pToY(p));
        ctx.save();
        ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = P.accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, box.y + box.h); ctx.lineTo(sx, sy); ctx.lineTo(box.x, sy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(sx, Math.max(box.y, Math.min(box.y + box.h, sy)), 8, 0, Math.PI * 2);
        ctx.fillStyle = P.accent;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.restore();
    }

    function updatePhaseUI() {
        const s = sub();
        const p = Math.pow(10, st.lp);
        const c = classify(st.T, p);
        document.getElementById('pd-temp-val').textContent = fmtC(st.T, 2) + ' (' + st.T.toFixed(2) + ' K)';
        document.getElementById('pd-pres-val').textContent = fmtP(p) + ' (' + CV.fmt.num(p / ATM, 3) + ' atm)';
        document.getElementById('pd-phase').textContent = c.text;
        document.getElementById('pd-triple').textContent = s.tripleText;
        document.getElementById('pd-critical').textContent = s.criticalText;
        document.getElementById('pd-note').textContent = s.note;
        const pNote = c.key === 'triple' || c.key === 'critical' || c.boundary ? c.text.toLowerCase() : 'a ' + PHASE_NAMES[c.key].toLowerCase();
        pdA11y.update(s.name + ' at ' + fmtC(st.T, 2) + ' and ' + fmtP(p) + ' is ' + (c.key === 'triple' || c.key === 'critical' || c.boundary ? 'at the ' : '') + pNote + '.');
        tSlider.value = st.T;
        pSlider.value = st.lp;
        pdLoop.invalidate();
        save();
    }

    function setSubstance(id, keepPoint) {
        st.sub = SUBSTANCES[id] ? id : 'h2o';
        subSel.value = st.sub;
        const s = sub();
        tSlider.min = s.tRange[0]; tSlider.max = s.tRange[1];
        pSlider.min = s.logRange[0]; pSlider.max = s.logRange[1];
        if (!keepPoint) { st.T = 298.15; st.lp = Math.log10(ATM); }
        clampPoint();
        regionCache = null;
        updatePhaseUI();
    }

    function clampPoint() {
        const s = sub();
        st.T = Math.min(s.tRange[1], Math.max(s.tRange[0], st.T));
        st.lp = Math.min(s.logRange[1], Math.max(s.logRange[0], st.lp));
    }

    subSel.addEventListener('change', () => setSubstance(subSel.value, false));
    logBox.addEventListener('change', () => { st.logp = logBox.checked; regionCache = null; updatePhaseUI(); });
    tSlider.addEventListener('input', () => { st.T = parseFloat(tSlider.value); updatePhaseUI(); });
    pSlider.addEventListener('input', () => { st.lp = parseFloat(pSlider.value); updatePhaseUI(); });
    document.querySelectorAll('[data-jump]').forEach(b => b.addEventListener('click', () => {
        const s = sub();
        if (b.dataset.jump === 'triple') { st.T = s.Tt; st.lp = Math.log10(s.pt); }
        else if (b.dataset.jump === 'critical') { st.T = s.Tc; st.lp = Math.log10(s.pc); }
        else { st.T = 298.15; st.lp = Math.log10(ATM); }
        updatePhaseUI();
    }));

    function moveTo(evt) {
        if (!pdMap) return;
        const { x, y } = pdHandle.toLocal(evt);
        st.T = pdMap.invX(x);
        const v = pdMap.invY(y);
        st.lp = logBox.checked ? v : Math.log10(Math.max(v, 1));
        clampPoint();
        updatePhaseUI();
    }
    let dragging = false;
    pdCanvas.addEventListener('pointerdown', e => {
        dragging = true;
        pdCanvas.setPointerCapture(e.pointerId);
        moveTo(e);
    });
    pdCanvas.addEventListener('pointermove', e => { if (dragging) moveTo(e); });
    pdCanvas.addEventListener('pointerup', () => { dragging = false; });
    pdCanvas.addEventListener('pointercancel', () => { dragging = false; });
    pdCanvas.addEventListener('keydown', e => {
        const big = e.shiftKey;
        let used = true;
        const s = sub();
        const span = s.tRange[1] - s.tRange[0];
        if (e.key === 'ArrowLeft') st.T -= big ? span / 20 : 1;
        else if (e.key === 'ArrowRight') st.T += big ? span / 20 : 1;
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            const dir = e.key === 'ArrowUp' ? 1 : -1;
            if (logBox.checked) st.lp += dir * (big ? 0.5 : 0.05);
            else st.lp = Math.log10(Math.max(1, Math.pow(10, st.lp) + dir * s.linMax * (big ? 0.1 : 0.01)));
        } else used = false;
        if (used) { e.preventDefault(); clampPoint(); updatePhaseUI(); }
    });

    logBox.checked = st.logp;
    setSubstance(st.sub, true);

    // ═════════════════════════ 2. Vapour pressure ═════════════════════════
    // ΔHvap at the normal boiling point and normal boiling points: CRC Handbook of Chemistry and Physics.
    const LIQUIDS = [
        { id: 'ether', name: 'Diethyl ether', Tb: 307.75, dH: 26.5, color: 'data-pink' },
        { id: 'acetone', name: 'Acetone', Tb: 329.2, dH: 29.1, color: 'data-orange' },
        { id: 'methanol', name: 'Methanol', Tb: 337.8, dH: 35.2, color: 'data-amber' },
        { id: 'hexane', name: 'Hexane', Tb: 341.9, dH: 28.9, color: 'data-green' },
        { id: 'ethanol', name: 'Ethanol', Tb: 351.4, dH: 38.6, color: 'data-teal' },
        { id: 'benzene', name: 'Benzene', Tb: 353.2, dH: 30.7, color: 'data-violet' },
        { id: 'water', name: 'Water', Tb: 373.15, dH: 40.65, color: 'data-blue' },
        { id: 'octane', name: 'Octane', Tb: 398.8, dH: 34.4, color: 'data-red' },
    ];
    const vpCanvas = document.getElementById('vp-canvas');
    const placeSel = document.getElementById('vp-place');
    const altSlider = document.getElementById('vp-alt');
    const liqSel = document.getElementById('vp-liquid');
    const vlogBox = document.getElementById('vp-log');
    const vpA11y = CV.canvas.a11y(vpCanvas, { label: 'Vapour pressure against temperature for eight liquids, with a horizontal line at the chosen air pressure.', summaryEl: '#vp-summary' });
    const vpLoop = CV.canvas.loop(drawVapour);
    const vpHandle = CV.canvas.setup(vpCanvas, { aspect: aspectFor(720 / 460, 0.95), onResize: () => vpLoop.invalidate() });

    LIQUIDS.forEach(l => liqSel.append(new Option(l.name, l.id)));

    function vapourPressure(l, T) { return ATM * Math.exp(-l.dH * 1000 / R * (1 / T - 1 / l.Tb)); }
    function boilingPoint(l, p) { return 1 / (1 / l.Tb - R * Math.log(p / ATM) / (l.dH * 1000)); }
    function airPressure(h) { return ATM * Math.pow(1 - 2.25577e-5 * h, 5.25588); }
    function currentLiquid() { return LIQUIDS.find(l => l.id === st.liq) || LIQUIDS[6]; }

    const vpTbody = document.querySelector('#vp-table tbody');
    const vpRows = LIQUIDS.map(l => {
        const tr = document.createElement('tr');
        const name = document.createElement('td');
        const sw = el('span', 'ph-swatch');
        sw.style.background = P.get(l.color);
        sw.setAttribute('aria-hidden', 'true');
        name.append(sw, l.name);
        const bpCell = el('td');
        tr.append(name, el('td', '', String(l.dH)), el('td', '', fmtC(l.Tb)), bpCell);
        vpTbody.append(tr);
        return { tr, bpCell, l };
    });

    function drawVapour() {
        const { ctx, width: w, height: h } = vpHandle;
        ctx.clearRect(0, 0, w, h);
        const narrow = w < 480;
        const box = { x: narrow ? 52 : 86, y: 14, w: w - (narrow ? 62 : 102), h: h - 62 };
        const log = vlogBox.checked;
        const yr = log ? [2, 6] : [0, 220];
        const toY = pa => log ? Math.log10(pa) : pa / 1000;
        const tR = [253.15, 433.15];
        const xt = CV.chart.ticks(-20, 160, narrow ? 4 : 9).map(c => c + 273.15);
        const map = CV.chart.axes(ctx, box, {
            xRange: tR, yRange: yr,
            ticks: { x: xt, y: log ? [2, 3, 4, 5, 6] : CV.chart.ticks(0, 220, 5) },
            xFormat: v => signed(Math.round(v - 273.15)),
            yFormat: v => log ? fmtPShort(Math.pow(10, v)) : String(Math.round(v)),
            xLabel: 'Temperature (°C)',
        });
        yLabel(ctx, narrow ? '' : (log ? 'Vapour pressure' : 'Vapour pressure (kPa)'), box);
        const pExt = airPressure(st.alt);
        const cur = currentLiquid();
        LIQUIDS.forEach(l => {
            if (l === cur) return;
            const pts = [];
            for (let T = tR[0]; T <= tR[1]; T += 1) pts.push([T, toY(vapourPressure(l, T))]);
            CV.chart.line(ctx, map, pts, { color: P.alpha(P.get(l.color), 0.5), width: 1.5 });
        });
        const pts = [];
        for (let T = tR[0]; T <= tR[1]; T += 0.5) pts.push([T, toY(vapourPressure(cur, T))]);
        CV.chart.line(ctx, map, pts, { color: P.get(cur.color), width: 3.5 });

        // External pressure line
        const yExt = map.y(toY(pExt));
        CV.chart.line(ctx, map, [[tR[0], toY(pExt)], [tR[1], toY(pExt)]], { color: P.ink, width: 1.2, dash: [6, 5] });
        ctx.fillStyle = P.ink;
        ctx.font = P.font(12, 600);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText('Air pressure ' + CV.fmt.num(pExt / 1000, 3) + ' kPa', box.x + 8, yExt - 4);

        // Boiling points on the line
        LIQUIDS.forEach(l => {
            const Tb = boilingPoint(l, pExt);
            if (Tb < tR[0] || Tb > tR[1]) return;
            ctx.beginPath();
            ctx.arc(map.x(Tb), yExt, l === cur ? 6 : 3.5, 0, Math.PI * 2);
            ctx.fillStyle = P.get(l.color);
            ctx.fill();
            if (l === cur) { ctx.lineWidth = 2; ctx.strokeStyle = '#FFFFFF'; ctx.stroke(); }
        });
        const Tb = boilingPoint(cur, pExt);
        if (Tb >= tR[0] && Tb <= tR[1]) {
            CV.chart.line(ctx, map, [[Tb, toY(pExt)], [Tb, yr[0]]], { color: P.get(cur.color), width: 1.2, dash: [3, 4] });
            ctx.fillStyle = P.ink;
            ctx.font = P.font(12, 600);
            const tx = map.x(Tb);
            ctx.textAlign = tx > box.x + box.w * 0.7 ? 'right' : 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(cur.name + ' boils at ' + fmtC(Tb), tx + (ctx.textAlign === 'left' ? 8 : -8), yExt + 8);
        }
    }

    function updateVapourUI() {
        const pExt = airPressure(st.alt);
        const cur = currentLiquid();
        document.getElementById('vp-alt-val').textContent = Math.round(st.alt) + ' m · ' + CV.fmt.num(pExt / 1000, 4) + ' kPa';
        const Tb = boilingPoint(cur, pExt);
        document.getElementById('vp-bp').textContent = fmtC(Tb);
        document.getElementById('vp-nbp').textContent = fmtC(cur.Tb);
        document.getElementById('vp-dh').textContent = cur.dH.toFixed(2).replace(/0$/, '') + ' kJ/mol';
        vpRows.forEach(r => {
            r.bpCell.textContent = fmtC(boilingPoint(r.l, pExt));
            r.tr.classList.toggle('is-current', r.l === cur);
        });
        altSlider.value = st.alt;
        const preset = Array.from(placeSel.options).find(o => o.value === String(Math.round(st.alt)));
        placeSel.value = preset ? preset.value : 'custom';
        liqSel.value = cur.id;
        vlogBox.checked = st.vlog;
        vpA11y.update('At ' + Math.round(st.alt) + ' m the air pressure is ' + CV.fmt.num(pExt / 1000, 3) + ' kPa. ' +
            cur.name + ' boils at ' + fmtC(Tb) + ' instead of ' + fmtC(cur.Tb) + '.');
        vpLoop.invalidate();
        save();
    }

    placeSel.addEventListener('change', () => {
        if (placeSel.value !== 'custom') { st.alt = parseFloat(placeSel.value); updateVapourUI(); }
    });
    altSlider.addEventListener('input', () => { st.alt = parseFloat(altSlider.value); updateVapourUI(); });
    liqSel.addEventListener('change', () => { st.liq = liqSel.value; updateVapourUI(); });
    vlogBox.addEventListener('change', () => { st.vlog = vlogBox.checked; updateVapourUI(); });
    st.alt = Math.min(9000, Math.max(0, st.alt));
    updateVapourUI();

    // ═════════════════════════ 3. Intermolecular forces ═════════════════════════
    // Normal boiling points and gas-phase dipole moments: CRC Handbook. null dipole = polar, value not listed.
    const M = (f, mass, e, dip, forces, bp) => ({ f, mass, e, dip, forces, bp });
    const SERIES = {
        hydrides2: {
            items: [M('CH₄', 16.04, 10, 0, 'D', -161.5), M('NH₃', 17.03, 10, 1.47, 'DPH', -33.3),
                M('H₂O', 18.02, 10, 1.85, 'DPH', 100.0), M('HF', 20.01, 10, 1.83, 'DPH', 19.5)],
            text: 'All four molecules have 10 electrons, so their dispersion forces are similar. CH₄ is nonpolar and has only dispersion forces, so it boils far lower than the rest. NH₃, H₂O and HF hydrogen-bond. Water boils highest: each molecule can donate two and accept two hydrogen bonds, whereas HF and NH₃ average about two per molecule.',
        },
        halogens: {
            items: [M('F₂', 38.00, 18, 0, 'D', -188.1), M('Cl₂', 70.90, 34, 0, 'D', -34.0),
                M('Br₂', 159.81, 70, 0, 'D', 58.8), M('I₂', 253.81, 106, 0, 'D', 184.3)],
            text: 'The halogens are nonpolar, so only London dispersion forces act. Down the group the electron count rises from 18 to 106 and the electron clouds become more polarizable, so the boiling point climbs steadily. At room temperature F₂ and Cl₂ are gases, Br₂ is a liquid and I₂ is a solid.',
        },
        group16: {
            items: [M('H₂O', 18.02, 10, 1.85, 'DPH', 100.0), M('H₂S', 34.08, 18, 0.97, 'DP', -60.3),
                M('H₂Se', 80.98, 36, null, 'DP', -41.3), M('H₂Te', 129.62, 54, null, 'DP', -2.2)],
            text: 'From H₂S to H₂Te the boiling point follows dispersion: more electrons, higher boiling point. Water breaks the trend. Extending the H₂S–H₂Te line back to water predicts a boiling point well below 0 °C; hydrogen bonding raises it to 100 °C.',
        },
        alkanes: {
            items: [M('CH₄', 16.04, 10, 0, 'D', -161.5), M('C₂H₆', 30.07, 18, 0, 'D', -88.6),
                M('C₃H₈', 44.10, 26, 0, 'D', -42.1), M('C₄H₁₀', 58.12, 34, 0, 'D', -0.5), M('C₅H₁₂', 72.15, 42, 0, 'D', 36.1)],
            text: 'Straight-chain alkanes are nonpolar. Each extra CH₂ group adds 8 electrons and more contact area between molecules, so dispersion forces grow and the boiling point rises by roughly 35–75 °C per added carbon.',
        },
        mass: {
            items: [M('C₃H₈', 44.10, 26, 0, 'D', -42.1), M('CH₃OCH₃', 46.07, 26, 1.30, 'DP', -24.0),
                M('CH₃CHO', 44.05, 24, 2.75, 'DP', 20.2), M('C₂H₅OH', 46.07, 26, 1.69, 'DPH', 78.3)],
            text: 'These molecules have almost the same molar mass and electron count, so dispersion forces are similar. A permanent dipole (dimethyl ether, acetaldehyde) raises the boiling point; an O–H group that hydrogen-bonds (ethanol) raises it most. Dimethyl ether can accept hydrogen bonds from water but has no O–H, so it cannot hydrogen-bond to itself.',
        },
    };
    const FORCE_INFO = {
        D: { label: 'London dispersion', color: 'text-blue' },
        P: { label: 'dipole–dipole', color: 'text-orange' },
        H: { label: 'hydrogen bonding', color: 'text-red' },
    };
    const imfCanvas = document.getElementById('imf-canvas');
    const seriesSel = document.getElementById('imf-series');
    const imfA11y = CV.canvas.a11y(imfCanvas, { label: 'Bar chart of normal boiling points for the selected series of molecules.', summaryEl: '#imf-summary' });
    const imfLoop = CV.canvas.loop(drawIMF);
    const imfHandle = CV.canvas.setup(imfCanvas, { aspect: aspectFor(720 / 440, 0.95), onResize: () => imfLoop.invalidate() });
    if (!SERIES[st.series]) st.series = 'hydrides2';

    function drawIMF() {
        const { ctx, width: w, height: h } = imfHandle;
        ctx.clearRect(0, 0, w, h);
        const narrow = w < 480;
        const box = { x: narrow ? 48 : 80, y: 34, w: w - (narrow ? 58 : 96), h: h - 82 };
        const items = SERIES[st.series].items;
        const map = CV.chart.axes(ctx, box, {
            xRange: [0, items.length], yRange: [-200, 200],
            ticks: { x: [], y: [-200, -100, 0, 100, 200] },
            yFormat: v => signed(v),
            });
        yLabel(ctx, narrow ? '' : 'Normal boiling point (°C)', box);
        CV.chart.line(ctx, map, [[0, 0], [items.length, 0]], { color: P.muted, width: 1 });
        const slot = box.w / items.length;
        const bw = Math.min(70, slot * 0.55);
        items.forEach((m, i) => {
            const cx = box.x + slot * (i + 0.5);
            const y = map.y(m.bp), y0 = map.y(-200);
            const top = m.forces.includes('H') ? 'data-red' : m.forces.includes('P') ? 'data-orange' : 'data-blue';
            ctx.fillStyle = P.alpha(P.get(top), 0.85);
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(cx - bw / 2, y, bw, y0 - y, [8, 8, 0, 0]);
            else ctx.rect(cx - bw / 2, y, bw, y0 - y);
            ctx.fill();
            // value
            ctx.fillStyle = P.ink;
            ctx.font = P.font(narrow ? 11 : 13, 600);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(signed(m.bp.toFixed(1)) + ' °C', cx, y - 4);
            // formula
            ctx.font = P.font(narrow ? 12 : 15, 600, 'display');
            ctx.textBaseline = 'top';
            ctx.fillText(m.f, cx, box.y + box.h + 8);
            // force chips
            const chips = m.forces.split('');
            const cw = 18, gap = 4;
            let x = cx - (chips.length * cw + (chips.length - 1) * gap) / 2;
            chips.forEach(k => {
                ctx.fillStyle = P.get(FORCE_INFO[k].color);
                ctx.beginPath();
                if (ctx.roundRect) ctx.roundRect(x, box.y + box.h + 28, cw, 16, 8); else ctx.rect(x, box.y + box.h + 28, cw, 16);
                ctx.fill();
                ctx.fillStyle = '#FFFFFF';
                ctx.font = P.font(10, 600, 'mono');
                ctx.textBaseline = 'middle';
                ctx.fillText(k, x + cw / 2, box.y + box.h + 36.5);
                x += cw + gap;
            });
        });
    }

    function updateIMF() {
        const s = SERIES[st.series];
        seriesSel.value = st.series;
        document.getElementById('imf-explain').textContent = s.text;
        const tbody = document.querySelector('#imf-table tbody');
        tbody.replaceChildren(...s.items.map(m => {
            const tr = document.createElement('tr');
            const forces = m.forces.split('').map(k => FORCE_INFO[k].label).join(', ');
            tr.append(el('td', '', m.f), el('td', '', m.mass.toFixed(2)), el('td', '', String(m.e)),
                el('td', '', m.dip === null ? 'polar' : m.dip.toFixed(2)), el('td', '', forces), el('td', '', signed(m.bp.toFixed(1))));
            return tr;
        }));
        imfA11y.update(s.items.map(m => m.f + ' boils at ' + signed(m.bp.toFixed(1)) + ' °C').join('; ') + '. ' + s.text);
        imfLoop.invalidate();
        save();
    }
    seriesSel.addEventListener('change', () => { st.series = seriesSel.value; updateIMF(); });
    updateIMF();

    // Redraw when web fonts arrive (canvas text is measured at draw time)
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => { regionCache = null; pdLoop.invalidate(); vpLoop.invalidate(); imfLoop.invalidate(); });
    }

    // ───────────────────────── Explain mode ─────────────────────────
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#pd-triple', 'Triple point',
            '<p>The single temperature and pressure where solid, liquid and gas are all stable together. For water it defines 273.16 K exactly in the old Kelvin definition.</p>');
        ChemExplain.register('#pd-critical', 'Critical point',
            '<p>Above the critical temperature and pressure, liquid and gas merge into one supercritical fluid; no amount of pressure can liquefy the gas.</p>');
        ChemExplain.register('#vp-bp', 'Boiling at altitude',
            '<p>A liquid boils when its vapour pressure equals the surrounding pressure. Lower air pressure means a lower boiling point, so food cooks more slowly at altitude.</p>');
        ChemExplain.register('#imf-explain', 'Intermolecular forces',
            '<p>Boiling separates molecules, so stronger attractions between molecules mean a higher boiling point. Hydrogen bonds &gt; dipole–dipole &gt; dispersion for molecules of similar size.</p>');
    }
})();

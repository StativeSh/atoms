// ============================================
//  ChemVerse — Equilibrium & Le Chatelier
//  ICE tables solved by bisection on the reaction extent, Q vs K gauge,
//  and an on-demand animated concentration-vs-time chart that relaxes to
//  the new equilibrium after each disturbance (species, volume, temperature).
// ============================================

(function () {
    'use strict';

    const CV = window.ChemVerse;
    const pal = CV.palette;
    const fmt = CV.fmt;
    const R = 8.314; // J mol⁻¹ K⁻¹
    const SEG = 10;  // time units per relaxation segment
    const TAU = 2;   // relaxation time constant (illustrative)
    const MAX_SEGMENTS = 6;

    const TO_SUB = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
    const pretty = f => String(f).replace(/([A-Za-z)])(\d+)/g, (_, a, d) => a + d.replace(/\d/g, c => TO_SUB[c]));

    const REACTIONS = [
        { id: 'haber', name: 'Haber process: N₂ + 3H₂ ⇌ 2NH₃', species: [['N2', -1], ['H2', -3], ['NH3', 2]], K0: 0.105, T0: 745, dH: -92.2, init: [1, 3, 0] },
        { id: 'hi', name: 'Hydrogen iodide: H₂ + I₂ ⇌ 2HI', species: [['H2', -1], ['I2', -1], ['HI', 2]], K0: 50.5, T0: 721, dH: -9.4, init: [0.1, 0.1, 0] },
        { id: 'n2o4', name: 'N₂O₄ ⇌ 2NO₂', species: [['N2O4', -1], ['NO2', 2]], K0: 4.6e-3, T0: 298, dH: 57.2, init: [0.1, 0] },
        { id: 'wgs', name: 'Water–gas shift: CO + H₂O ⇌ CO₂ + H₂', species: [['CO', -1], ['H2O', -1], ['CO2', 1], ['H2', 1]], K0: 1.6, T0: 900, dH: -41.2, init: [1, 1, 0, 0] },
        { id: 'ester', name: 'Ester hydrolysis (liquid mixture)', species: [['CH3COOC2H5', -1], ['H2O', -1], ['CH3COOH', 1], ['C2H5OH', 1]], K0: 0.25, T0: 298, dH: 3, init: [1, 1, 0, 0], liquid: true },
    ];
    REACTIONS.forEach(r => {
        r.nu = r.species.map(s => s[1]);
        r.names = r.species.map(s => pretty(s[0]));
        r.dn = r.nu.reduce((a, b) => a + b, 0);
        r.equation = r.species.filter(s => s[1] < 0).map(s => (s[1] < -1 ? -s[1] : '') + pretty(s[0])).join(' + ') + ' ⇌ ' +
            r.species.filter(s => s[1] > 0).map(s => (s[1] > 1 ? s[1] : '') + pretty(s[0])).join(' + ');
    });

    // ─────────────── Model ───────────────

    /** K at temperature T (van 't Hoff, constant ΔH°). */
    function Kat(r, T) {
        return r.K0 * Math.exp(-(r.dH * 1000 / R) * (1 / T - 1 / r.T0));
    }

    /** Reaction quotient; NaN when undefined (a reactant and a product both zero). */
    function quotient(c, nu) {
        let zeroTop = false, zeroBottom = false, lnq = 0;
        for (let i = 0; i < c.length; i++) {
            if (c[i] <= 0) { if (nu[i] > 0) zeroTop = true; else zeroBottom = true; continue; }
            lnq += nu[i] * Math.log(c[i]);
        }
        if (zeroTop && zeroBottom) return NaN;
        if (zeroTop) return 0;
        if (zeroBottom) return Infinity;
        return Math.exp(lnq);
    }

    /**
     * Extent x (mol/L) such that Q(c + νx) = K. Σ ν ln(c + νx) is strictly increasing
     * on the open interval where every concentration stays positive, so bisection is robust.
     */
    function solveExtent(c, nu, K) {
        let lo = -Infinity, hi = Infinity;
        nu.forEach((v, i) => {
            if (v > 0) lo = Math.max(lo, -c[i] / v);
            else if (v < 0) hi = Math.min(hi, c[i] / -v);
        });
        // lo <= 0 <= hi always; equal only when a reactant and a product are both absent.
        if (!(hi > lo) || !isFinite(lo) || !isFinite(hi)) return 0;
        const lnK = Math.log(K);
        for (let k = 0; k < 400; k++) {
            const mid = lo + (hi - lo) / 2;
            if (mid <= lo || mid >= hi) break;
            let f = -lnK;
            for (let i = 0; i < c.length; i++) f += nu[i] * Math.log(c[i] + nu[i] * mid);
            if (f > 0 || Number.isNaN(f)) hi = mid; else lo = mid;
        }
        return lo + (hi - lo) / 2;
    }

    function equilibrate(c, nu, K) {
        const x = solveExtent(c, nu, K);
        return { x, eq: c.map((v, i) => Math.max(0, v + nu[i] * x)) };
    }

    // ─────────────── DOM ───────────────

    const $ = id => document.getElementById(id);
    const el = {
        reaction: $('reaction-select'), equation: $('equation'), inits: $('init-inputs'), startTemp: $('start-temp'),
        start: $('btn-start'), species: $('species-select'), amount: $('delta-amount'),
        add: $('btn-add'), remove: $('btn-remove'), compress: $('btn-compress'), expand: $('btn-expand'),
        newTemp: $('new-temp'), applyTemp: $('btn-temp'), legend: $('legend'), shift: $('shift-text'),
        kVal: $('k-val'), qVal: $('q-val'), tVal: $('t-val'), vVal: $('v-val'),
        iceHead: $('ice-head'), iceBody: $('ice-body'), iceX: $('ice-x'),
        conc: $('conc-canvas'), gauge: $('gauge-canvas'),
    };

    REACTIONS.forEach(r => {
        const o = document.createElement('option');
        o.value = r.id;
        o.textContent = r.name;
        el.reaction.appendChild(o);
    });

    const COLORS = ['data-blue', 'data-orange', 'data-green', 'data-violet'];

    const DEFAULTS = { rx: 'haber', c: [], T: 0 };
    const url = CV.state.read(DEFAULTS);

    let rxn = REACTIONS.find(r => r.id === url.rx) || REACTIONS[0];
    let segments = [];
    let playT = 0;

    const concA11y = CV.canvas.a11y(el.conc, {
        label: 'Line chart of each species concentration against time, showing relaxation to equilibrium after each change',
        summaryEl: $('conc-summary'),
    });
    const gaugeA11y = CV.canvas.a11y(el.gauge, {
        label: 'Gauge comparing the reaction quotient Q with the equilibrium constant K on a logarithmic scale',
        summaryEl: $('gauge-summary'),
    });

    function buildInputs(values) {
        el.inits.replaceChildren();
        el.species.replaceChildren();
        el.legend.replaceChildren();
        rxn.names.forEach((name, i) => {
            const row = document.createElement('div');
            row.className = 'eq-init-row';
            const label = document.createElement('label');
            label.htmlFor = 'init-' + i;
            label.textContent = '[' + name + ']₀';
            const input = document.createElement('input');
            input.type = 'number';
            input.id = 'init-' + i;
            input.min = '0';
            input.step = 'any';
            input.inputMode = 'decimal';
            const v = values && values[i] !== undefined && values[i] !== '' && isFinite(parseFloat(values[i])) ? parseFloat(values[i]) : rxn.init[i];
            input.value = String(v);
            input.addEventListener('keydown', e => { if (e.key === 'Enter') startRun(); });
            row.append(label, input);
            el.inits.appendChild(row);

            const o = document.createElement('option');
            o.value = String(i);
            o.textContent = name;
            el.species.appendChild(o);

            const li = document.createElement('li');
            const sw = document.createElement('span');
            sw.className = 'eq-swatch';
            sw.style.background = pal.get(COLORS[i % COLORS.length]);
            sw.setAttribute('aria-hidden', 'true');
            const txt = document.createElement('span');
            txt.textContent = '[' + name + ']';
            li.append(sw, txt);
            el.legend.appendChild(li);
        });
        el.equation.textContent = rxn.equation + ' · ΔH° = ' + (rxn.dH > 0 ? '+' : '−') + Math.abs(rxn.dH) + ' kJ/mol';
        el.compress.textContent = rxn.liquid ? 'Halve volume' : 'Halve volume (×2 P)';
        el.expand.textContent = rxn.liquid ? 'Double volume (dilute)' : 'Double volume (½ P)';
    }

    // ─────────────── Segments ───────────────

    function concAt(seg, t) {
        const u = Math.max(0, Math.min(SEG, t - seg.t0));
        const f = (1 - Math.exp(-u / TAU)) / (1 - Math.exp(-SEG / TAU));
        return seg.start.map((v, i) => Math.max(0, v + rxn.nu[i] * seg.x * f));
    }

    function makeSegment(t0, before, start, T, V, label, explain) {
        const K = Kat(rxn, T);
        const { x, eq } = equilibrate(start, rxn.nu, K);
        return { t0, before, start, eq, x, K, T, V, label, Q0: quotient(start, rxn.nu), explain };
    }

    function last() { return segments[segments.length - 1]; }

    function direction(Q, K) {
        if (Number.isNaN(Q)) return 'stuck';
        if (Q === Infinity) return 'left';
        const r = Math.log(Q / K);
        if (Math.abs(r) < 1e-6) return 'none';
        return r < 0 ? 'right' : 'left';
    }

    const fq = v => Number.isNaN(v) ? 'undefined' : v === Infinity ? '∞' : fmt.num(v, 3);

    function shiftSentence(Q, K) {
        const d = direction(Q, K);
        const qk = 'Q = ' + fq(Q) + ', K = ' + fmt.num(K, 3) + '. ';
        if (d === 'stuck') return 'A reactant and a product are both missing, so neither direction can proceed.';
        if (d === 'none') return qk + 'Q = K, so the system is already at equilibrium: no shift.';
        if (d === 'right') return qk + 'Q < K, so the reaction shifts right (toward products) until Q = K.';
        return qk + 'Q > K, so the reaction shifts left (toward reactants) until Q = K.';
    }

    // ─────────────── Actions ───────────────

    function readInits() {
        return rxn.names.map((_, i) => parseFloat($('init-' + i).value));
    }

    function startRun() {
        const c = readInits();
        let T = parseFloat(el.startTemp.value);
        if (c.some(v => !isFinite(v) || v < 0)) {
            el.shift.textContent = 'Enter a concentration of zero or more for every species.';
            return;
        }
        if (!isFinite(T) || T < 100) { T = rxn.T0; el.startTemp.value = String(T); }
        const Q = quotient(c, rxn.nu);
        const K = Kat(rxn, T);
        const text = 'Starting mixture at ' + Math.round(T) + ' K. ' + shiftSentence(Q, K);
        segments = [makeSegment(0, null, c, T, 1, 'Start', text)];
        el.newTemp.value = String(Math.round(T + 100));
        playT = 0;
        afterChange();
        writeUrl();
    }

    function finishAnimation() {
        if (segments.length) playT = last().t0 + SEG;
    }

    function perturb(kind) {
        if (!segments.length) return;
        finishAnimation();
        const prev = last();
        const before = prev.eq.slice();
        let c = before.slice(), T = prev.T, V = prev.V, label = '', why = '';
        if (kind === 'add' || kind === 'remove') {
            const i = parseInt(el.species.value, 10) || 0;
            const amt = parseFloat(el.amount.value);
            if (!isFinite(amt) || amt <= 0) { el.shift.textContent = 'Enter an amount greater than zero.'; return; }
            const name = rxn.names[i];
            const isReactant = rxn.nu[i] < 0;
            if (kind === 'add') {
                c[i] += amt;
                label = '+' + name;
                why = 'Adding ' + fmt.num(amt, 3) + ' M ' + name + ' ' + (isReactant ? 'raises a reactant, so Q falls. ' : 'raises a product, so Q rises. ');
            } else {
                const removed = Math.min(amt, c[i]);
                c[i] = Math.max(0, c[i] - amt);
                label = '−' + name;
                why = 'Removing ' + fmt.num(removed, 3) + ' M ' + name + (removed < amt ? ' (all that was present) ' : ' ') +
                    (isReactant ? 'lowers a reactant, so Q rises. ' : 'lowers a product, so Q falls. ');
            }
        } else if (kind === 'compress' || kind === 'expand') {
            const f = kind === 'compress' ? 0.5 : 2; // new V / old V
            c = c.map(v => v / f);
            V = V * f;
            label = kind === 'compress' ? 'V÷2' : 'V×2';
            const factor = Math.pow(1 / f, rxn.dn);
            const what = rxn.liquid ? (kind === 'compress' ? 'Concentrating the mixture' : 'Diluting the mixture')
                : (kind === 'compress' ? 'Halving the volume (doubling the pressure)' : 'Doubling the volume (halving the pressure)');
            why = what + ' ' + (kind === 'compress' ? 'doubles' : 'halves') + ' every concentration. Δn = ' + String(rxn.dn).replace('-', '−') +
                (rxn.dn === 0 ? ', so Q is unchanged. '
                    : ', so Q is multiplied by ' + fmt.num(factor, 3) + '. The system responds by shifting toward the side with ' +
                    (kind === 'compress' ? 'fewer' : 'more') + ' moles of ' + (rxn.liquid ? 'solute' : 'gas') + '. ');
        } else if (kind === 'temp') {
            const T2 = parseFloat(el.newTemp.value);
            if (!isFinite(T2) || T2 < 100 || T2 > 3000) { el.shift.textContent = 'Enter a temperature between 100 and 3000 K.'; return; }
            if (T2 === T) { el.shift.textContent = 'The temperature is already ' + fmt.num(T, 4, { trim: true }) + ' K.'; return; }
            const K1 = prev.K, K2 = Kat(rxn, T2);
            const up = T2 > T;
            label = 'T→' + Math.round(T2);
            why = (up ? 'Raising' : 'Lowering') + ' T from ' + fmt.num(T, 4, { trim: true }) + ' to ' + fmt.num(T2, 4, { trim: true }) + ' K: the forward reaction is ' +
                (rxn.dH < 0 ? 'exothermic' : 'endothermic') + ' (ΔH° = ' + (rxn.dH > 0 ? '+' : '−') + Math.abs(rxn.dH) + ' kJ/mol), so K ' +
                (K2 < K1 ? 'falls' : 'rises') + ' from ' + fmt.num(K1, 3) + ' to ' + fmt.num(K2, 3) + ' (van ’t Hoff). Concentrations do not change at once. ';
            T = T2;
        }
        const Q = quotient(c, rxn.nu);
        const K = Kat(rxn, T);
        const seg = makeSegment(prev.t0 + SEG, before, c, T, V, label, why + shiftSentence(Q, K));
        segments.push(seg);
        if (segments.length > MAX_SEGMENTS) segments.shift();
        playT = seg.t0;
        afterChange();
    }

    // ─────────────── Rendering ───────────────

    let concHandle = null, gaugeHandle = null;

    function segmentAt(t) {
        for (let i = segments.length - 1; i >= 0; i--) if (t >= segments[i].t0) return segments[i];
        return segments[0];
    }

    function drawConc() {
        if (!concHandle) return;
        const ctx = concHandle.ctx, W = concHandle.width, H = concHandle.height;
        ctx.clearRect(0, 0, W, H);
        const box = { x: 58, y: 24, w: W - 58 - 14, h: H - 24 - 48 };
        if (!segments.length) { CV.chart.placeholder(ctx, box, 'Solve to start'); return; }
        const x0 = segments[0].t0, x1 = last().t0 + SEG;
        let ymax = 0;
        segments.forEach(s => {
            [s.start, s.eq, s.before || []].forEach(arr => arr.forEach(v => { if (v > ymax) ymax = v; }));
        });
        ymax = ymax > 0 ? ymax * 1.12 : 1;
        const map = CV.chart.axes(ctx, box, {
            xRange: [x0, x1], yRange: [0, ymax], xLabel: 'Time (illustrative units)', yLabel: 'Concentration (M)',
            ticks: { x: Math.max(3, Math.min(8, Math.round(box.w / 90))), y: 5 },
        });
        // Disturbance markers
        ctx.save();
        segments.forEach((s, k) => {
            if (k === 0 && !s.before) return;
            const px = Math.round(map.x(s.t0)) + 0.5;
            ctx.strokeStyle = pal.muted;
            ctx.setLineDash([3, 4]);
            ctx.beginPath();
            ctx.moveTo(px, box.y);
            ctx.lineTo(px, box.y + box.h);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = pal.muted;
            ctx.font = pal.font(11, 600, 'body');
            ctx.textAlign = 'left';
            ctx.textBaseline = 'bottom';
            ctx.fillText(s.label, px + 3, box.y - 4);
        });
        ctx.restore();
        // Series
        rxn.names.forEach((_, i) => {
            const pts = [];
            for (const s of segments) {
                if (s.t0 > playT) break;
                if (s.before) pts.push([s.t0, s.before[i]]);
                const end = Math.min(playT, s.t0 + SEG);
                const n = 48;
                for (let k = 0; k <= n; k++) {
                    const t = s.t0 + (end - s.t0) * k / n;
                    pts.push([t, concAt(s, t)[i]]);
                }
            }
            CV.chart.line(ctx, map, pts, { color: pal.get(COLORS[i % COLORS.length]), width: 2.5 });
        });
        // Playhead while animating
        if (playT < x1 - 1e-9) {
            const px = map.x(playT);
            ctx.strokeStyle = pal.alpha(pal.accent, 0.35);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(px, box.y);
            ctx.lineTo(px, box.y + box.h);
            ctx.stroke();
        }
    }

    function drawGauge(Q, K) {
        if (!gaugeHandle) return;
        const ctx = gaugeHandle.ctx, W = gaugeHandle.width, H = gaugeHandle.height;
        ctx.clearRect(0, 0, W, H);
        const pad = 18, x0 = pad, x1 = W - pad, y = 44;
        const span = 3; // decades each side
        const xOf = lr => x0 + (Math.max(-span, Math.min(span, lr)) + span) / (2 * span) * (x1 - x0);
        const mid = xOf(0);
        // Zones
        ctx.fillStyle = pal.alpha(pal.get('data-green'), 0.14);
        ctx.fillRect(x0, y - 6, mid - x0, 12);
        ctx.fillStyle = pal.alpha(pal.get('data-orange'), 0.16);
        ctx.fillRect(mid, y - 6, x1 - mid, 12);
        ctx.font = pal.font(11, 600, 'body');
        ctx.textBaseline = 'top';
        ctx.fillStyle = pal.get('text-green');
        ctx.textAlign = 'left';
        ctx.fillText('Q < K: shifts right →', x0, 8);
        ctx.fillStyle = pal.get('text-orange');
        ctx.textAlign = 'right';
        ctx.fillText('← shifts left: Q > K', x1, 8);
        // Ticks
        ctx.fillStyle = pal.muted;
        ctx.font = pal.font(10, 500, 'body');
        ctx.textAlign = 'center';
        for (let d = -span; d <= span; d++) {
            const px = xOf(d);
            ctx.fillRect(Math.round(px), y + 7, 1, 5);
            const lab = d === 0 ? 'Q = K' : (d > 0 ? '10' + TO_SUP(d) + 'K' : '10' + TO_SUP(d) + 'K');
            if (W > 420 || d % 3 === 0 || d === 0) ctx.fillText(lab, px, y + 16);
        }
        ctx.fillStyle = pal.ink;
        ctx.fillRect(Math.round(mid) - 1, y - 12, 2, 24);
        // Marker
        let lr = NaN;
        if (Q === 0) lr = -Infinity; else if (Q === Infinity) lr = Infinity; else if (!Number.isNaN(Q)) lr = Math.log10(Q / K);
        if (!Number.isNaN(lr)) {
            const px = xOf(lr);
            ctx.beginPath();
            ctx.arc(px, y, 8, 0, Math.PI * 2);
            ctx.fillStyle = pal.accent;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#FFFFFF';
            ctx.stroke();
        }
    }

    const SUP = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
    function TO_SUP(n) { return String(n).replace(/[-0-9]/g, ch => SUP[ch]); }

    function kUnits() {
        if (rxn.dn === 0) return '';
        return ' M' + TO_SUP(rxn.dn);
    }

    function updateReadouts(final) {
        if (!segments.length) return;
        const seg = segmentAt(playT);
        const c = concAt(seg, playT);
        const Q = quotient(c, rxn.nu);
        el.kVal.textContent = fmt.num(seg.K, 3) + kUnits();
        el.qVal.textContent = fq(Q);
        el.tVal.textContent = Math.round(seg.T) + ' K';
        el.vVal.textContent = fmt.num(seg.V, 3) + ' L';
        drawGauge(Q, seg.K);
        if (final) {
            const parts = rxn.names.map((n, i) => '[' + n + '] = ' + fmt.conc(c[i]));
            concA11y.update('After ' + segments.length + ' stage' + (segments.length > 1 ? 's' : '') + ' (latest: ' + seg.label + '): ' + parts.join(', ') + '.');
            const d = direction(Q, seg.K);
            gaugeA11y.update('Q = ' + fq(Q) + ', K = ' + fmt.num(seg.K, 3) + (d === 'none' ? ': at equilibrium.' : d === 'right' ? ': Q < K.' : d === 'left' ? ': Q > K.' : '.'));
        }
    }

    function renderIce() {
        const seg = last();
        el.iceHead.replaceChildren();
        el.iceBody.replaceChildren();
        const corner = document.createElement('th');
        corner.scope = 'col';
        corner.textContent = 'mol/L';
        el.iceHead.appendChild(corner);
        rxn.names.forEach(n => {
            const th = document.createElement('th');
            th.scope = 'col';
            th.textContent = '[' + n + ']';
            el.iceHead.appendChild(th);
        });
        const rows = [
            ['I', seg.start.map(v => fmt.num(v, 3))],
            ['C', rxn.nu.map(v => {
                const d = v * seg.x;
                const coef = (v > 0 ? '+' : '−') + (Math.abs(v) === 1 ? '' : Math.abs(v)) + 'x';
                return coef + ' = ' + (d >= 0 ? '+' : '−') + fmt.num(Math.abs(d), 3);
            })],
            ['E', seg.eq.map(v => fmt.num(v, 3))],
        ];
        rows.forEach(([h, cells]) => {
            const tr = document.createElement('tr');
            const th = document.createElement('th');
            th.scope = 'row';
            th.textContent = h;
            tr.appendChild(th);
            cells.forEach(t => { const td = document.createElement('td'); td.textContent = t; tr.appendChild(td); });
            el.iceBody.appendChild(tr);
        });
        const d = direction(seg.Q0, seg.K);
        el.iceX.textContent = 'Stage “' + seg.label + '”: x = ' + fmt.num(seg.x, 3) + ' M' +
            (d === 'right' ? ' (shift right)' : d === 'left' ? ' (shift left)' : ' (no shift)') +
            '. Check: Q at E = ' + fq(quotient(seg.eq, rxn.nu)) + ' ≈ K = ' + fmt.num(seg.K, 3) + '.';
    }

    const loop = CV.canvas.loop((dt) => {
        let animating = false;
        if (segments.length) {
            const end = last().t0 + SEG;
            if (playT < end) {
                playT = Math.min(end, playT + dt * (SEG / 2.2));
                animating = playT < end;
                if (!animating) updateReadouts(true);
            }
        }
        drawConc();
        updateReadouts(false);
        return animating;
    });

    concHandle = CV.canvas.setup(el.conc, { onResize: () => loop.invalidate() });
    gaugeHandle = CV.canvas.setup(el.gauge, { onResize: () => loop.invalidate() });

    function afterChange() {
        el.shift.textContent = last().explain;
        renderIce();
        if (CV.prefs.reducedMotion()) {
            finishAnimation();
            loop.invalidate();
            updateReadouts(true);
        } else {
            updateReadouts(false);
            loop.start();
        }
    }

    function writeUrl() {
        CV.state.write({
            rx: rxn.id,
            c: readInits().map(v => (isFinite(v) ? +v.toPrecision(6) : '')),
            T: parseFloat(el.startTemp.value) || '',
        }, { defaults: { rx: DEFAULTS.rx } });
    }

    function selectReaction(id, values, T) {
        rxn = REACTIONS.find(r => r.id === id) || REACTIONS[0];
        el.reaction.value = rxn.id;
        buildInputs(values);
        el.startTemp.value = String(T && T >= 100 && T <= 3000 ? T : rxn.T0);
    }

    el.reaction.addEventListener('change', () => { selectReaction(el.reaction.value); startRun(); });
    el.start.addEventListener('click', startRun);
    el.startTemp.addEventListener('keydown', e => { if (e.key === 'Enter') startRun(); });
    el.add.addEventListener('click', () => perturb('add'));
    el.remove.addEventListener('click', () => perturb('remove'));
    el.compress.addEventListener('click', () => perturb('compress'));
    el.expand.addEventListener('click', () => perturb('expand'));
    el.applyTemp.addEventListener('click', () => perturb('temp'));
    el.newTemp.addEventListener('keydown', e => { if (e.key === 'Enter') perturb('temp'); });

    selectReaction(rxn.id, url.c, url.T);
    startRun();

    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#tile-k', 'Equilibrium constant',
            '<p>K<sub>c</sub> is fixed at a given temperature. Only a temperature change alters it (van ’t Hoff).</p>');
        ChemExplain.register('#tile-q', 'Reaction quotient',
            '<p>Q has the same form as K but uses the current concentrations. Comparing Q with K tells you which way the reaction must go.</p>');
        ChemExplain.register('#gauge-wrap', 'Q vs K',
            '<p>Left of centre Q &lt; K: products form. Right of centre Q &gt; K: reactants re-form. The marker moves to the centre as the system relaxes.</p>');
        ChemExplain.register('#ice-table', 'ICE table',
            '<p>Initial, Change, Equilibrium. Each change is the stoichiometric coefficient times x, and x is chosen so Q at E equals K.</p>');
    }

    // ─── Investigation host (le-chatelier) ───
    const hostListeners = new Set();
    window.ChemVerseHost = {
        tool: 'equilibrium',
        get(name) {
            const st = window.EquilibriumLab.state;
            const snap = { reaction: rxn.id, K: st ? st.K : null, Q: st ? st.Q0 : null, T: st ? st.T : null, direction: st ? st.direction : null };
            return name ? snap[name] : snap;
        },
        set(name, value) {
            if (name === 'reaction') {
                if (!REACTIONS.some(r => r.id === value)) return false;
                selectReaction(value);
                startRun();
            } else if (name === 'perturb') {
                if (!['add', 'remove', 'compress', 'expand'].includes(value)) return false;
                perturb(value);
            } else return false;
            hostListeners.forEach(cb => { try { cb(); } catch (_) { /* host callback */ } });
            return true;
        },
        on(evt, cb) {
            if (evt !== 'change' || typeof cb !== 'function') return () => { };
            hostListeners.add(cb);
            return () => hostListeners.delete(cb);
        },
    };
    CV.investigate({ exitHref: 'equilibrium.html' });

    window.EquilibriumLab = {
        solveExtent, Kat, quotient, reactions: REACTIONS,
        perturb, startRun,
        get state() {
            const s = last();
            return s ? { T: s.T, V: s.V, K: s.K, Q0: s.Q0, x: s.x, eq: s.eq.slice(), start: s.start.slice(), stages: segments.length, direction: direction(s.Q0, s.K), done: playT >= s.t0 + SEG } : null;
        },
    };
})();

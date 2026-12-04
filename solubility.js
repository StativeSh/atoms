// ChemVerse — Solubility, Ksp & precipitation
// Pure model (window.SolubilityModel) + page UI. Canvas drawing is on demand only.
(function () {
    'use strict';

    const CV = window.ChemVerse;

    // ─────────────────────────── data ───────────────────────────
    // Ions. `source` is the soluble salt that supplies one of this ion per formula unit.
    const IONS = {
        Ag: { label: 'Ag⁺', source: 'AgNO₃' },
        Ba: { label: 'Ba²⁺', source: 'Ba(NO₃)₂' },
        Ca: { label: 'Ca²⁺', source: 'Ca(NO₃)₂' },
        Pb: { label: 'Pb²⁺', source: 'Pb(NO₃)₂' },
        Mg: { label: 'Mg²⁺', source: 'Mg(NO₃)₂' },
        Sr: { label: 'Sr²⁺', source: 'Sr(NO₃)₂' },
        Fe: { label: 'Fe³⁺', source: 'Fe(NO₃)₃' },
        Al: { label: 'Al³⁺', source: 'Al(NO₃)₃' },
        Cl: { label: 'Cl⁻', source: 'NaCl' },
        Br: { label: 'Br⁻', source: 'NaBr' },
        I: { label: 'I⁻', source: 'NaI' },
        F: { label: 'F⁻', source: 'NaF' },
        OH: { label: 'OH⁻', source: 'NaOH' },
        SO4: { label: 'SO₄²⁻', source: 'Na₂SO₄' },
        CO3: { label: 'CO₃²⁻', source: 'Na₂CO₃' },
        CrO4: { label: 'CrO₄²⁻', source: 'Na₂CrO₄' },
        PO4: { label: 'PO₄³⁻', source: 'Na₃PO₄' },
    };

    // Ksp at 25 °C: OpenStax Chemistry 2e Appendix J / CRC Handbook values.
    // M = molar mass (g/mol); colour = colour of the real solid.
    const SALTS = [
        { id: 'AgCl', formula: 'AgCl', name: 'silver chloride', cat: 'Ag', an: 'Cl', x: 1, y: 1, Ksp: 1.8e-10, M: 143.32, color: '#F1F1EE' },
        { id: 'AgBr', formula: 'AgBr', name: 'silver bromide', cat: 'Ag', an: 'Br', x: 1, y: 1, Ksp: 5.0e-13, M: 187.77, color: '#EFE4B8' },
        { id: 'AgI', formula: 'AgI', name: 'silver iodide', cat: 'Ag', an: 'I', x: 1, y: 1, Ksp: 8.3e-17, M: 234.77, color: '#E9CB45' },
        { id: 'Ag2CrO4', formula: 'Ag₂CrO₄', name: 'silver chromate', cat: 'Ag', an: 'CrO4', x: 2, y: 1, Ksp: 1.1e-12, M: 331.73, color: '#A8382C' },
        { id: 'BaSO4', formula: 'BaSO₄', name: 'barium sulfate', cat: 'Ba', an: 'SO4', x: 1, y: 1, Ksp: 1.1e-10, M: 233.39, color: '#F1F1EE' },
        { id: 'BaCO3', formula: 'BaCO₃', name: 'barium carbonate', cat: 'Ba', an: 'CO3', x: 1, y: 1, Ksp: 2.6e-9, M: 197.34, color: '#F1F1EE' },
        { id: 'CaCO3', formula: 'CaCO₃', name: 'calcium carbonate', cat: 'Ca', an: 'CO3', x: 1, y: 1, Ksp: 3.4e-9, M: 100.09, color: '#F1F1EE' },
        { id: 'CaF2', formula: 'CaF₂', name: 'calcium fluoride', cat: 'Ca', an: 'F', x: 1, y: 2, Ksp: 3.9e-11, M: 78.07, color: '#F1F1EE' },
        { id: 'CaOH2', formula: 'Ca(OH)₂', name: 'calcium hydroxide', cat: 'Ca', an: 'OH', x: 1, y: 2, Ksp: 5.0e-6, M: 74.09, color: '#F1F1EE' },
        { id: 'Ca3PO42', formula: 'Ca₃(PO₄)₂', name: 'calcium phosphate', cat: 'Ca', an: 'PO4', x: 3, y: 2, Ksp: 2.1e-33, M: 310.18, color: '#F1F1EE' },
        { id: 'MgOH2', formula: 'Mg(OH)₂', name: 'magnesium hydroxide', cat: 'Mg', an: 'OH', x: 1, y: 2, Ksp: 5.6e-12, M: 58.32, color: '#F1F1EE' },
        { id: 'SrSO4', formula: 'SrSO₄', name: 'strontium sulfate', cat: 'Sr', an: 'SO4', x: 1, y: 1, Ksp: 3.4e-7, M: 183.68, color: '#F1F1EE' },
        { id: 'PbCl2', formula: 'PbCl₂', name: 'lead(II) chloride', cat: 'Pb', an: 'Cl', x: 1, y: 2, Ksp: 1.7e-5, M: 278.1, color: '#F1F1EE' },
        { id: 'PbI2', formula: 'PbI₂', name: 'lead(II) iodide', cat: 'Pb', an: 'I', x: 1, y: 2, Ksp: 9.8e-9, M: 461.0, color: '#F2C200' },
        { id: 'PbSO4', formula: 'PbSO₄', name: 'lead(II) sulfate', cat: 'Pb', an: 'SO4', x: 1, y: 1, Ksp: 2.5e-8, M: 303.26, color: '#F1F1EE' },
        { id: 'FeOH3', formula: 'Fe(OH)₃', name: 'iron(III) hydroxide', cat: 'Fe', an: 'OH', x: 1, y: 3, Ksp: 2.8e-39, M: 106.87, color: '#A0522D' },
        { id: 'AlOH3', formula: 'Al(OH)₃', name: 'aluminium hydroxide', cat: 'Al', an: 'OH', x: 1, y: 3, Ksp: 1.3e-33, M: 78.00, color: '#F1F1EE' },
    ];
    const SALT_BY_ID = Object.fromEntries(SALTS.map(s => [s.id, s]));

    const PAIRS = {
        'I-Cl': ['AgI', 'AgCl'],
        'Br-Cl': ['AgBr', 'AgCl'],
        'I-Br': ['AgI', 'AgBr'],
    };

    // ─────────────────────────── model ───────────────────────────

    /** Bisection for an increasing function on [lo, hi]; returns the root. */
    function bisect(f, lo, hi, iters) {
        for (let i = 0; i < (iters || 200); i++) {
            const mid = 0.5 * (lo + hi);
            if (f(mid) > 0) hi = mid; else lo = mid;
            if (hi - lo <= 1e-15 * Math.max(1, Math.abs(mid))) break;
        }
        return 0.5 * (lo + hi);
    }

    /** Molar solubility in pure water: s = (Ksp / x^x y^y)^(1/(x+y)). */
    function pureSolubility(salt) {
        const { x, y, Ksp } = salt;
        return Math.pow(Ksp / (Math.pow(x, x) * Math.pow(y, y)), 1 / (x + y));
    }

    /**
     * Molar solubility of salt AxBy with initial [A] = a and [B] = b (common ions).
     * Solves Ksp = (a + x s)^x (b + y s)^y exactly (bisection on ln s).
     * @returns {number} s in mol/L (0 if the solution is already saturated or supersaturated)
     */
    function molarSolubility(salt, a, b) {
        a = Math.max(0, a || 0); b = Math.max(0, b || 0);
        const { x, y, Ksp } = salt;
        const lnK = Math.log(Ksp);
        if (a > 0 && b > 0 && x * Math.log(a) + y * Math.log(b) >= lnK) return 0;
        const sPure = pureSolubility(salt);
        const f = u => {
            const s = Math.exp(u);
            return x * Math.log(a + x * s) + y * Math.log(b + y * s) - lnK;
        };
        const hi = Math.log(sPure) + 1e-9;
        const lo = Math.log(sPure) - 400;
        return Math.exp(bisect(f, lo, hi, 300));
    }

    /**
     * Mix c1 (cation source, V1 mL) with c2 (anion source, V2 mL).
     * Each source supplies one ion per formula unit (nitrates and sodium salts).
     */
    function mix(salt, c1, V1, c2, V2) {
        const { x, y, Ksp, M } = salt;
        const Vt = (V1 + V2) / 1000; // L
        const res = { A0: 0, B0: 0, Q: 0, precipitate: false, p: 0, Aeq: 0, Beq: 0, mol: 0, mass: 0, Vt, limiting: null };
        if (!(Vt > 0)) return res;
        const A0 = c1 * V1 / 1000 / Vt, B0 = c2 * V2 / 1000 / Vt;
        Object.assign(res, { A0, B0, Aeq: A0, Beq: B0 });
        res.Q = (A0 > 0 && B0 > 0) ? Math.pow(A0, x) * Math.pow(B0, y) : 0;
        if (!(res.Q > Ksp)) return res;
        res.precipitate = true;
        const lnK = Math.log(Ksp);
        if (A0 / x <= B0 / y) {
            // A limits: unknown r = [A]eq; [B] = (B0 − y A0/x) + y r / x
            const excess = B0 - y * A0 / x;
            const h = u => { const r = Math.exp(u); return x * u + y * Math.log(excess + y * r / x) - lnK; };
            const r = Math.exp(bisect(h, -800, Math.log(A0), 400));
            res.Aeq = r; res.Beq = excess + y * r / x; res.p = (A0 - r) / x; res.limiting = 'cat';
        } else {
            const excess = A0 - x * B0 / y;
            const h = u => { const r = Math.exp(u); return y * u + x * Math.log(excess + x * r / y) - lnK; };
            const r = Math.exp(bisect(h, -800, Math.log(B0), 400));
            res.Beq = r; res.Aeq = excess + x * r / y; res.p = (B0 - r) / y; res.limiting = 'an';
        }
        res.mol = res.p * Vt;
        res.mass = res.mol * M;
        return res;
    }

    /**
     * Two halides (each cX mol/L in V0 mL) titrated with AgNO3 (cAg mol/L, Vadd mL).
     * Solves the silver mass balance for free [Ag+].
     */
    function selective(pairId, cX, V0, cAg, Vadd) {
        const [s1, s2] = PAIRS[pairId].map(id => SALT_BY_ID[id]);
        const Vt = V0 + Vadd;
        const X1 = cX * V0 / Vt, X2 = cX * V0 / Vt, AgT = cAg * Vadd / Vt;
        const free = (XT, K, a) => Math.min(XT, K / a);
        const out = { ag: 0, free1: X1, free2: X2, frac1: 0, frac2: 0, X1, X2, AgT, salts: [s1, s2] };
        if (!(AgT > 0)) return out;
        const g = u => {
            const a = Math.exp(u);
            const need = a + (X1 - free(X1, s1.Ksp, a)) + (X2 - free(X2, s2.Ksp, a));
            return Math.log(need) - Math.log(AgT);
        };
        const a = Math.exp(bisect(g, -800, Math.log(AgT) + 1e-9, 400));
        out.ag = a;
        out.free1 = free(X1, s1.Ksp, a);
        out.free2 = free(X2, s2.Ksp, a);
        out.frac1 = 1 - out.free1 / X1;
        out.frac2 = 1 - out.free2 / X2;
        return out;
    }

    /** Titrant volume (mL) at which the more soluble salt starts to precipitate, with the state there. */
    function selectiveOnset(pairId, cX, V0, cAg) {
        const s2 = SALT_BY_ID[PAIRS[pairId][1]];
        // second salt appears when [Ag+] reaches Ksp2 / [X2]
        const crit = V => selective(pairId, cX, V0, cAg, V).ag - s2.Ksp / (cX * V0 / (V0 + V));
        let lo = 0, hi = 2 * 2 * cX * V0 / cAg + 1;
        for (let i = 0; i < 100; i++) {
            const mid = 0.5 * (lo + hi);
            if (crit(mid) > 0) hi = mid; else lo = mid;
        }
        const V = 0.5 * (lo + hi);
        const st = selective(pairId, cX, V0, cAg, V);
        return { V, free1: st.free1, frac1Left: st.free1 / st.X1, ag: st.ag };
    }

    window.SolubilityModel = { IONS, SALTS, PAIRS, pureSolubility, molarSolubility, mix, selective, selectiveOnset };

    // ─────────────────────────── page ───────────────────────────
    if (!CV || !document.getElementById('ksp-body')) return;

    const fmt = CV.fmt, pal = CV.palette;
    const $ = id => document.getElementById(id);
    const num = (v, s) => fmt.num(v, s || 3);
    const DEFAULTS = { salt: 'AgCl', ci: 'none', cc: 0.1, ms: 'AgCl', c1: 0.01, v1: 50, c2: 0.01, v2: 50, pair: 'I-Cl', sc: 0.01, ca: 0.05, v: 5 };
    const S = CV.state.read(DEFAULTS);
    if (!SALT_BY_ID[S.salt]) S.salt = DEFAULTS.salt;
    if (!SALT_BY_ID[S.ms]) S.ms = DEFAULTS.ms;
    if (!PAIRS[S.pair]) S.pair = DEFAULTS.pair;
    if (!['none', 'an', 'cat'].includes(S.ci)) S.ci = 'none';
    const reduced = () => CV.prefs.reducedMotion();
    const save = () => CV.state.write(S, { defaults: DEFAULTS });
    const clampNum = (v, lo, hi, d) => { const n = parseFloat(v); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

    function equationText(s) {
        const term = (n, ion) => (n > 1 ? n + ' ' : '') + IONS[ion].label;
        return s.formula + '(s) ⇌ ' + term(s.x, s.cat) + ' + ' + term(s.y, s.an);
    }

    // ── Ksp table (DOM nodes, textContent only) ──
    const tbody = $('ksp-body');
    SALTS.forEach(s => {
        const tr = document.createElement('tr');
        tr.dataset.id = s.id;
        const c1 = document.createElement('td'); c1.textContent = s.formula; c1.title = s.name;
        const c2 = document.createElement('td'); c2.className = 'eq'; c2.textContent = equationText(s);
        const c3 = document.createElement('td'); c3.className = 'num'; c3.textContent = num(s.Ksp, 2);
        const c4 = document.createElement('td');
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = 'Use';
        b.setAttribute('aria-label', 'Use ' + s.name + ' in the calculator');
        b.addEventListener('click', () => { S.salt = s.id; $('salt-select').value = s.id; updateCalc(); });
        c4.appendChild(b);
        tr.append(c1, c2, c3, c4);
        tbody.appendChild(tr);
    });

    function fillSelect(sel, value) {
        SALTS.forEach(s => {
            const o = document.createElement('option');
            o.value = s.id; o.textContent = s.formula + ' (' + s.name + ')';
            sel.appendChild(o);
        });
        sel.value = value;
    }
    fillSelect($('salt-select'), S.salt);
    fillSelect($('mix-salt'), S.ms);
    $('common-select').value = S.ci;
    $('common-conc').value = S.cc;

    // ── Molar solubility calculator ──
    function updateCalc() {
        const salt = SALT_BY_ID[S.salt];
        tbody.querySelectorAll('tr').forEach(tr => {
            const on = tr.dataset.id === S.salt;
            tr.classList.toggle('selected', on);
            tr.querySelector('button').setAttribute('aria-pressed', String(on));
        });
        const commonOpts = $('common-select').options;
        commonOpts[1].textContent = 'Anion ' + IONS[salt.an].label + ' (from ' + IONS[salt.an].source + ')';
        commonOpts[2].textContent = 'Cation ' + IONS[salt.cat].label + ' (from ' + IONS[salt.cat].source + ')';
        $('common-conc').disabled = S.ci === 'none';
        $('common-source').textContent = S.ci === 'none' ? 'Choose a common ion to use this.' :
            'Initial [' + IONS[S.ci === 'an' ? salt.an : salt.cat].label + '] before the salt dissolves.';
        const a = S.ci === 'cat' ? S.cc : 0, b = S.ci === 'an' ? S.cc : 0;
        const s = molarSolubility(salt, a, b);
        const sp = pureSolubility(salt);
        $('s-val').textContent = fmt.conc(s, 3);
        $('s-pure').textContent = fmt.conc(sp, 3);
        $('s-gpl').textContent = num(s * salt.M, 3) + ' g/L';
        const { x, y } = salt;
        const pw = n => n > 1 ? String(n).replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]) : '';
        const term = (c0, n) => (c0 > 0 ? '(' + num(c0, 3) + ' + ' + (n > 1 ? n : '') + 's)' : '(' + (n > 1 ? n : '') + 's)') + pw(n);
        let text = equationText(salt) + '.  Ksp = ' + num(salt.Ksp, 2) + ' = ' + term(a, x) + ' · ' + term(b, y) + '  →  s = ' + fmt.conc(s, 3);
        if (S.ci !== 'none' && s > 0) text += ' (' + num(s / sp * 100, 3) + '% of the pure-water value)';
        if (S.ci !== 'none' && s === 0) text += ' (already saturated)';
        $('s-working').textContent = text;
        save();
    }
    $('salt-select').addEventListener('change', e => { S.salt = e.target.value; updateCalc(); });
    $('common-select').addEventListener('change', e => { S.ci = e.target.value; updateCalc(); });
    $('common-conc').addEventListener('input', e => { S.cc = clampNum(e.target.value, 0, 5, 0); updateCalc(); });

    // ── Beaker canvas ──
    function rng(seed) {
        let t = seed >>> 0;
        return () => {
            t += 0x6D2B79F5;
            let r = Math.imul(t ^ (t >>> 15), 1 | t);
            r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
            return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
        };
    }

    let mixRes = null, mixAnim = 1, particles = [];
    const beakerLoop = CV.canvas.loop(dt => {
        if (beakerLoop.animating) {
            mixAnim = Math.min(1, mixAnim + dt / 1.4);
        }
        drawBeaker();
        return mixAnim < 1;
    });
    const beaker = CV.canvas.setup('#beaker-canvas', { aspect: 560 / 380, onResize: () => beakerLoop.invalidate() });
    const beakerA11y = CV.canvas.a11y('#beaker-canvas', { label: 'Beaker after mixing the two solutions', summaryEl: '#beaker-summary' });

    function buildParticles(res) {
        const r = rng(12345);
        const mg = res.mass * 1000;
        const n = res.precipitate ? Math.max(1, Math.min(520, Math.round(Math.sqrt(mg) * 14))) : 0;
        particles = [];
        // settle into a mound on the bottom
        for (let i = 0; i < n; i++) {
            const layer = Math.floor(Math.sqrt(i / 520) * 9);
            const spread = 0.42 - layer * 0.035;
            particles.push({
                x0: 0.12 + r() * 0.76, y0: 0.05 + r() * 0.75,
                x1: 0.5 + (r() - 0.5) * 2 * spread, y1: 0.985 - layer * 0.022 - r() * 0.02,
                rr: 0.8 + r() * 0.6, delay: r() * 0.35,
            });
        }
        const ions = [];
        const scale = Math.max(res.A0, res.B0) || 1;
        const nA = Math.round(16 * res.Aeq / scale), nB = Math.round(16 * res.Beq / scale);
        for (let i = 0; i < nA + nB; i++) ions.push({ x: 0.1 + r() * 0.8, y: 0.08 + r() * 0.8, cat: i < nA });
        particles.ions = ions;
    }

    function drawBeaker() {
        const { ctx, width: W, height: H } = beaker;
        ctx.clearRect(0, 0, W, H);
        if (!mixRes) return;
        const salt = SALT_BY_ID[S.ms];
        const bw = Math.min(W * 0.5, H * 0.72), bh = H * 0.74;
        const bx = (W - bw) / 2, by = H * 0.16;
        const liqTop = by + bh * 0.18;
        const liqH = bh - (liqTop - by);
        // liquid
        ctx.fillStyle = pal.alpha(pal.accent, 0.07);
        ctx.fillRect(bx, liqTop, bw, liqH);
        ctx.strokeStyle = pal.alpha(pal.accent, 0.35);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(bx, liqTop + 0.5); ctx.lineTo(bx + bw, liqTop + 0.5); ctx.stroke();
        // ions
        const ease = t => 1 - Math.pow(1 - t, 3);
        (particles.ions || []).forEach(p => {
            ctx.fillStyle = p.cat ? pal.accent : pal.get('data-teal');
            ctx.beginPath();
            ctx.arc(bx + p.x * bw, liqTop + p.y * liqH, 3, 0, Math.PI * 2);
            ctx.fill();
        });
        // precipitate
        ctx.fillStyle = salt.color;
        ctx.strokeStyle = pal.alpha('#1D1D1F', 0.35);
        ctx.lineWidth = 0.75;
        const unit = Math.max(2.2, bw / 110);
        particles.forEach(p => {
            const t = ease(Math.min(1, Math.max(0, (mixAnim - p.delay) / (1 - p.delay))));
            const x = bx + (p.x0 + (p.x1 - p.x0) * t) * bw;
            const y = liqTop + (p.y0 + (p.y1 - p.y0) * t) * liqH;
            ctx.beginPath();
            ctx.arc(x, y, unit * p.rr, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        });
        // glass
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(bx - 8, by); ctx.lineTo(bx, by + 6); ctx.lineTo(bx, by + bh);
        ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw, by);
        ctx.stroke();
        // graduations
        ctx.strokeStyle = pal.muted; ctx.lineWidth = 1;
        for (let i = 1; i <= 4; i++) {
            const gy = by + bh - i * bh / 5;
            ctx.beginPath(); ctx.moveTo(bx + bw - 14, gy); ctx.lineTo(bx + bw, gy); ctx.stroke();
        }
        // legend
        ctx.font = pal.font(12, 500);
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        let lx = 14;
        const legend = [[pal.accent, IONS[salt.cat].label + ' (aq)', 'dot'], [pal.get('data-teal'), IONS[salt.an].label + ' (aq)', 'dot'], [salt.color, salt.formula + '(s)', 'solid']];
        legend.forEach(([c, label, kind]) => {
            ctx.fillStyle = c;
            ctx.beginPath(); ctx.arc(lx + 5, 18, kind === 'dot' ? 4 : 5, 0, Math.PI * 2); ctx.fill();
            if (kind === 'solid') { ctx.strokeStyle = pal.alpha('#1D1D1F', 0.35); ctx.stroke(); }
            ctx.fillStyle = pal.ink;
            ctx.fillText(label, lx + 14, 18);
            lx += 26 + ctx.measureText(label).width;
        });
        ctx.fillStyle = pal.muted;
        ctx.font = pal.font(12, 400);
        ctx.textAlign = 'center';
        ctx.fillText(num(mixRes.Vt * 1000, 3) + ' mL total · each dot is a sample of ions, not to scale', W / 2, H - 12);
    }

    function updateMix(animate) {
        const salt = SALT_BY_ID[S.ms];
        $('sol1-legend').textContent = 'Solution 1: ' + IONS[salt.cat].source + ' (' + IONS[salt.cat].label + ')';
        $('sol2-legend').textContent = 'Solution 2: ' + IONS[salt.an].source + ' (' + IONS[salt.an].label + ')';
        mixRes = mix(salt, S.c1, S.v1, S.c2, S.v2);
        buildParticles(mixRes);
        $('mix-q').textContent = num(mixRes.Q, 3);
        $('mix-ksp').textContent = num(salt.Ksp, 2);
        const verdict = $('mix-verdict');
        let summary;
        if (mixRes.precipitate) {
            $('mix-mass').textContent = mixRes.mass >= 0.1 ? num(mixRes.mass, 3) + ' g' : num(mixRes.mass * 1000, 3) + ' mg';
            verdict.className = 'verdict yes';
            verdict.textContent = 'Q > Ksp: ' + salt.formula + ' precipitates until Q = Ksp.';
            summary = salt.formula + ' precipitate forms: ' + $('mix-mass').textContent + '. ' +
                'At equilibrium [' + IONS[salt.cat].label + '] = ' + fmt.conc(mixRes.Aeq) + ', [' + IONS[salt.an].label + '] = ' + fmt.conc(mixRes.Beq) + '.';
        } else {
            $('mix-mass').textContent = 'none';
            verdict.className = 'verdict no';
            verdict.textContent = mixRes.Q > 0 ? 'Q ≤ Ksp: the solution is unsaturated, so no precipitate forms.' : 'Q = 0: both ions are needed for a precipitate.';
            summary = 'No precipitate. The beaker holds dissolved ions only.';
        }
        const pw = n => n > 1 ? String(n).replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]) : '';
        $('mix-working').textContent =
            '[' + IONS[salt.cat].label + ']₀ = ' + num(S.c1) + ' × ' + num(S.v1) + ' / ' + num(S.v1 + S.v2) + ' = ' + fmt.conc(mixRes.A0) +
            ';  [' + IONS[salt.an].label + ']₀ = ' + fmt.conc(mixRes.B0) +
            ';  Q = (' + num(mixRes.A0) + ')' + pw(salt.x) + '(' + num(mixRes.B0) + ')' + pw(salt.y) + ' = ' + num(mixRes.Q) +
            (mixRes.precipitate ? ';  solid formed = ' + num(mixRes.mol) + ' mol × ' + num(salt.M, 5) + ' g/mol' : '');
        beakerA11y.update(summary);
        if (animate && mixRes.precipitate && !reduced()) { mixAnim = 0; beakerLoop.start(); }
        else { mixAnim = 1; beakerLoop.stop(); beakerLoop.invalidate(); }
        save();
    }
    [['mix-c1', 'c1', 2], ['mix-v1', 'v1', 500], ['mix-c2', 'c2', 2], ['mix-v2', 'v2', 500]].forEach(([id, key, max]) => {
        $(id).value = S[key];
        $(id).addEventListener('input', e => { S[key] = clampNum(e.target.value, 0, max, 0); updateMix(false); });
        $(id).addEventListener('change', () => updateMix(true));
    });
    $('mix-salt').addEventListener('change', e => { S.ms = e.target.value; updateMix(true); });
    $('mix-btn').addEventListener('click', () => updateMix(true));

    // ── Selective precipitation chart ──
    const V0 = 50;
    const selLoop = CV.canvas.loop(() => drawSel());
    const selCanvas = CV.canvas.setup('#sel-canvas', { aspect: 560 / 340, onResize: () => selLoop.invalidate() });
    const selA11y = CV.canvas.a11y('#sel-canvas', { label: 'Percent of each halide precipitated against volume of silver nitrate added', summaryEl: '#sel-summary' });
    let selCurve = null;
    const colors = () => [pal.get('data-amber'), pal.get('data-blue')];

    function selVmax() {
        const Veq = 2 * S.sc * V0 / S.ca;
        return Math.max(1, Math.ceil(Veq * 1.5));
    }

    function computeSelCurve() {
        const Vmax = selVmax();
        const pts1 = [], pts2 = [];
        for (let i = 0; i <= 300; i++) {
            const V = Vmax * i / 300;
            const st = selective(S.pair, S.sc, V0, S.ca, V);
            pts1.push([V, st.frac1 * 100]); pts2.push([V, st.frac2 * 100]);
        }
        selCurve = { Vmax, pts1, pts2, onset: selectiveOnset(S.pair, S.sc, V0, S.ca) };
    }

    function drawSel() {
        const { ctx, width: W, height: H } = selCanvas;
        ctx.clearRect(0, 0, W, H);
        if (!selCurve) return;
        const narrow = W < 420;
        const box = { x: 56, y: narrow ? 44 : 30, w: W - 56 - 18, h: H - (narrow ? 44 : 30) - 52 };
        const map = CV.chart.axes(ctx, box, {
            xRange: [0, selCurve.Vmax], yRange: [0, 100],
            xLabel: 'AgNO₃ added (mL)', yLabel: '% precipitated', ticks: { x: narrow ? 4 : 6, y: 5 },
        });
        const [c1, c2] = colors();
        const salts = PAIRS[S.pair].map(id => SALT_BY_ID[id]);
        // onset marker
        const ox = map.x(selCurve.onset.V);
        ctx.save();
        ctx.strokeStyle = pal.muted; ctx.setLineDash([3, 4]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(ox, box.y); ctx.lineTo(ox, box.y + box.h); ctx.stroke();
        ctx.restore();
        CV.chart.line(ctx, map, selCurve.pts1, { color: c1, width: 2.5 });
        CV.chart.line(ctx, map, selCurve.pts2, { color: c2, width: 2.5, dash: [7, 4] });
        // current volume
        const st = selective(S.pair, S.sc, V0, S.ca, S.v);
        const cx = map.x(S.v);
        ctx.strokeStyle = pal.ink; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cx, box.y); ctx.lineTo(cx, box.y + box.h); ctx.stroke();
        [[st.frac1, c1], [st.frac2, c2]].forEach(([f, c]) => {
            ctx.fillStyle = c; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(cx, map.y(f * 100), 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        });
        // legend
        ctx.font = pal.font(12, 500);
        ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        let lx = box.x + 4;
        const ly = narrow ? 14 : 14;
        [[c1, salts[0].formula + '(s)', []], [c2, salts[1].formula + '(s)', [7, 4]]].forEach(([c, label, dash]) => {
            ctx.strokeStyle = c; ctx.lineWidth = 2.5; ctx.setLineDash(dash);
            ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 22, ly); ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = pal.ink; ctx.fillText(label, lx + 28, ly);
            lx += 40 + ctx.measureText(label).width;
        });
        if (!narrow) {
            ctx.fillStyle = pal.muted; ctx.font = pal.font(11, 400);
            ctx.fillText(salts[1].formula + ' starts', Math.min(ox + 4, box.x + box.w - 70), box.y + box.h - 10);
        }
    }

    function updateSel() {
        const salts = PAIRS[S.pair].map(id => SALT_BY_ID[id]);
        const slider = $('sel-v');
        const Vmax = selVmax();
        slider.max = Vmax;
        S.v = Math.min(Vmax, Math.max(0, S.v));
        slider.value = S.v;
        $('sel-v-val').textContent = num(S.v, 3, { trim: true }) + ' mL';
        slider.setAttribute('aria-valuetext', S.v.toFixed(1) + ' millilitres');
        $('sel-c').labels[0].textContent = 'Each halide (mol/L), ' + V0.toFixed(1) + ' mL';
        computeSelCurve();
        const st = selective(S.pair, S.sc, V0, S.ca, S.v);
        const an1 = IONS[salts[0].an].label, an2 = IONS[salts[1].an].label;
        $('sel-ag').textContent = st.ag > 0 ? fmt.conc(st.ag, 3) : '0 M';
        $('sel-l1').textContent = salts[0].formula + ' precipitated';
        $('sel-l2').textContent = salts[1].formula + ' precipitated';
        $('sel-f1').textContent = num(st.frac1 * 100, 3) + '%';
        $('sel-f2').textContent = num(st.frac2 * 100, 3) + '%';
        const on = selCurve.onset;
        $('sel-onset').textContent = salts[0].formula + ' (Ksp ' + num(salts[0].Ksp, 2) + ') precipitates first. ' +
            salts[1].formula + ' (Ksp ' + num(salts[1].Ksp, 2) + ') starts at ' + num(on.V, 3) + ' mL, when [Ag⁺] = ' + fmt.conc(on.ag, 2) +
            '. Then [' + an1 + '] left = ' + fmt.conc(on.free1, 2) + ' (' + num(on.frac1Left * 100, 2) + '% of it), so the separation is ' +
            (on.frac1Left < 1e-3 ? 'essentially complete.' : 'incomplete.');
        selA11y.update('At ' + S.v.toFixed(1) + ' mL of silver nitrate: ' + num(st.frac1 * 100, 3) + '% of ' + an1 + ' and ' +
            num(st.frac2 * 100, 3) + '% of ' + an2 + ' have precipitated. ' + salts[1].formula + ' begins at ' + num(on.V, 3) + ' mL.');
        selLoop.invalidate();
        save();
    }
    $('sel-pair').value = S.pair;
    $('sel-c').value = S.sc;
    $('sel-cag').value = S.ca;
    $('sel-pair').addEventListener('change', e => { S.pair = e.target.value; updateSel(); });
    $('sel-c').addEventListener('input', e => { S.sc = clampNum(e.target.value, 0.001, 0.5, DEFAULTS.sc); updateSel(); });
    $('sel-cag').addEventListener('input', e => { S.ca = clampNum(e.target.value, 0.005, 1, DEFAULTS.ca); updateSel(); });
    $('sel-v').addEventListener('input', e => { S.v = clampNum(e.target.value, 0, 1000, 0); updateSel(); });

    updateCalc();
    updateMix(false);
    updateSel();

    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('.ksp-table', 'Solubility product', 'K<sub>sp</sub> is the equilibrium constant for a solid dissolving into its ions. A smaller K<sub>sp</sub> means less dissolves, but compare molar solubilities only for salts with the same ion ratio.');
        ChemExplain.register('#s-val', 'Molar solubility', 'Moles of salt that dissolve per litre of solution. A common ion already in solution pushes the equilibrium left (Le Chatelier), so less dissolves.');
        ChemExplain.register('#beaker-canvas', 'Precipitation', 'If the ion product Q exceeds K<sub>sp</sub>, solid forms until the remaining ions satisfy Q = K<sub>sp</sub>. The ion in excess stays in solution.');
        ChemExplain.register('#sel-canvas', 'Selective precipitation', 'Silver ions are added slowly. The salt with the smaller K<sub>sp</sub> needs less Ag<sup>+</sup>, so it precipitates first. The dashed line marks where the second salt starts.');
    }
})();

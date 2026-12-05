// ChemVerse — Gas Laws & Kinetic Molecular Theory
// Particle box (2D hard disks, 3D Maxwell–Boltzmann speeds), ideal / van der Waals
// pressure, wall-impulse pressure, speed distribution and hold-constant law plots.
(function () {
    'use strict';

    const CV = window.ChemVerse;
    const $ = (id) => document.getElementById(id);

    // ── Physical constants ──
    const R_ATM = 0.082057366;   // L·atm·mol⁻¹·K⁻¹
    const R_SI = 8.314462618;    // J·mol⁻¹·K⁻¹

    // Van der Waals constants: a in L²·atm·mol⁻², b in L·mol⁻¹.
    // He, N2, O2, CO2, H2O: OpenStax Chemistry 2e Table 9.3.
    // H2, Ar, CH4, NH3: CRC Handbook (97th ed.), converted from bar (÷ 1.01325).
    const GASES = {
        He: { name: 'Helium, He', M: 4.003, a: 0.0342, b: 0.0237, src: 'OpenStax 2e Table 9.3' },
        H2: { name: 'Hydrogen, H₂', M: 2.016, a: 0.244, b: 0.0266, src: 'CRC Handbook' },
        N2: { name: 'Nitrogen, N₂', M: 28.014, a: 1.39, b: 0.0391, src: 'OpenStax 2e Table 9.3' },
        O2: { name: 'Oxygen, O₂', M: 31.998, a: 1.36, b: 0.0318, src: 'OpenStax 2e Table 9.3' },
        Ar: { name: 'Argon, Ar', M: 39.948, a: 1.337, b: 0.0320, src: 'CRC Handbook' },
        CH4: { name: 'Methane, CH₄', M: 16.043, a: 2.273, b: 0.0431, src: 'CRC Handbook' },
        NH3: { name: 'Ammonia, NH₃', M: 17.031, a: 4.170, b: 0.0371, src: 'CRC Handbook' },
        CO2: { name: 'Carbon dioxide, CO₂', M: 44.009, a: 3.59, b: 0.0427, src: 'OpenStax 2e Table 9.3' },
        H2O: { name: 'Water vapour, H₂O', M: 18.015, a: 5.46, b: 0.0305, src: 'OpenStax 2e Table 9.3' },
    };

    const LIMITS = { n: [0.1, 5], V: [5, 50], T: [50, 1000] };
    const DEFAULTS = { gas: 'N2', n: 1, V: 22.414, T: 273.15, vdw: false, mode: 'free' };

    const MODES = {
        free: { fixed: [], hint: 'All three sliders are independent. The plot shows the isotherm through the current state.', title: 'P–V isotherm' },
        boyle: { fixed: ['n', 'T'], hint: 'Boyle’s law: with n and T fixed, P ∝ 1/V. Move the piston.', title: 'Boyle’s law: P vs V' },
        charles: { fixed: ['n', 'V'], dependent: 'V', hint: 'Charles’s law: with n and P fixed, V ∝ T. Change T and the piston moves.', title: 'Charles’s law: V vs T' },
        gaylussac: { fixed: ['n', 'V'], hint: 'Gay-Lussac’s law: with n and V fixed, P ∝ T.', title: 'Gay-Lussac’s law: P vs T' },
        avogadro: { fixed: ['T', 'V'], dependent: 'V', hint: 'Avogadro’s law: with P and T fixed, V ∝ n. Add gas and the piston moves.', title: 'Avogadro’s law: V vs n' },
    };

    // ── Simulation constants (world units; drawn scaled to the canvas) ──
    const WORLD_W = 600;          // box width at V = 50 L
    const WORLD_H = 260;
    const DISK_R = 3;
    const PER_MOL = 16;           // disks per mole
    const SPEED_SCALE = 0.2;      // world units per (m/s)
    const WINDOW_S = 3;           // pressure averaging window (simulated seconds)

    // ── State ──
    const url = CV.state.read({ gas: DEFAULTS.gas, n: DEFAULTS.n, V: DEFAULTS.V, T: DEFAULTS.T, vdw: DEFAULTS.vdw, mode: DEFAULTS.mode });
    const state = {
        gas: GASES[url.gas] ? url.gas : DEFAULTS.gas,
        n: clamp(url.n, ...LIMITS.n),
        V: clamp(url.V, ...LIMITS.V),
        T: clamp(url.T, ...LIMITS.T),
        vdw: !!url.vdw,
        mode: MODES[url.mode] ? url.mode : DEFAULTS.mode,
        heldP: 0,
    };
    let trail = [];
    let running = !CV.prefs.reducedMotion();
    let particles = [];
    let samples = [];             // {dt, imp}
    let rngState = 0x9E3779B9;

    function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
    function rand() {             // mulberry32: reproducible runs
        rngState = (rngState + 0x6D2B79F5) | 0;
        let t = rngState;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function gauss() {
        let u = 0;
        while (u === 0) u = rand();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
    }

    // ── Gas physics ──
    const gas = () => GASES[state.gas];
    function pIdeal(n, V, T) { return n * R_ATM * T / V; }
    function pVdw(n, V, T, g) { return n * R_ATM * T / (V - n * g.b) - g.a * n * n / (V * V); }
    function pModel(n, V, T) { return state.vdw ? pVdw(n, V, T, gas()) : pIdeal(n, V, T); }
    /** Volume giving pressure P (largest, gas-like root for van der Waals). */
    function solveV(n, T, P) {
        if (!state.vdw) return n * R_ATM * T / P;
        const g = gas();
        const f = (V) => pVdw(n, V, T, g) - P;
        const lo = n * g.b * 1.0005;
        let hi = n * R_ATM * T / P + n * g.b + 5;
        let prev = hi, fPrev = f(hi);
        for (let i = 1; i <= 600; i++) {
            const V = hi - (hi - lo) * i / 600;
            const fv = f(V);
            if (fPrev <= 0 !== fv <= 0) {
                let a = V, b = prev;
                for (let k = 0; k < 60; k++) {
                    const m = (a + b) / 2;
                    if ((f(m) <= 0) === (f(a) <= 0)) a = m; else b = m;
                }
                return (a + b) / 2;
            }
            prev = V; fPrev = fv;
        }
        return NaN;
    }
    function speeds(T, M) {
        const m = M / 1000;
        return {
            mp: Math.sqrt(2 * R_SI * T / m),
            avg: Math.sqrt(8 * R_SI * T / (Math.PI * m)),
            rms: Math.sqrt(3 * R_SI * T / m),
        };
    }
    function mbDensity(v, T, M) {
        const m = M / 1000, k = m / (2 * R_SI * T);
        return 4 * Math.PI * Math.pow(k / Math.PI, 1.5) * v * v * Math.exp(-k * v * v);
    }
    /** In-plane velocity component variance in world units² s⁻². */
    function sigma2() { return R_SI * state.T / (gas().M / 1000) * SPEED_SCALE * SPEED_SCALE; }

    // ── Particle box ──
    function boxWidth() { return WORLD_W * state.V / LIMITS.V[1]; }

    function newParticle(w) {
        const s = Math.sqrt(sigma2());
        for (let tries = 0; tries < 200; tries++) {
            const x = DISK_R + rand() * (w - 2 * DISK_R);
            const y = DISK_R + rand() * (WORLD_H - 2 * DISK_R);
            if (particles.every(p => (p.x - x) ** 2 + (p.y - y) ** 2 > 4 * DISK_R * DISK_R)) {
                return { x, y, vx: s * gauss(), vy: s * gauss(), vz: s * gauss() };
            }
        }
        return { x: w / 2, y: WORLD_H / 2, vx: s * gauss(), vy: s * gauss(), vz: s * gauss() };
    }

    /** Scale velocities so the in-plane kinetic energy matches T exactly. */
    function normaliseEnergy() {
        if (!particles.length) return;
        let sum = 0, sumZ = 0;
        particles.forEach(p => { sum += p.vx * p.vx + p.vy * p.vy; sumZ += p.vz * p.vz; });
        const target = sigma2();
        const f = sum > 0 ? Math.sqrt(2 * particles.length * target / sum) : 1;
        const fz = sumZ > 0 ? Math.sqrt(particles.length * target / sumZ) : 1;
        particles.forEach(p => { p.vx *= f; p.vy *= f; p.vz *= fz; });
    }

    function syncParticles() {
        const N = Math.max(1, Math.round(state.n * PER_MOL));
        const w = boxWidth();
        while (particles.length > N) particles.pop();
        while (particles.length < N) particles.push(newParticle(w));
        particles.forEach(p => {
            p.x = clamp(p.x, DISK_R, w - DISK_R);
            p.y = clamp(p.y, DISK_R, WORLD_H - DISK_R);
        });
        normaliseEnergy();
    }

    function resetMeasurement() { samples = []; }

    function step(dt) {
        const w = boxWidth();
        let vmax = 0;
        particles.forEach(p => { vmax = Math.max(vmax, Math.abs(p.vx), Math.abs(p.vy)); });
        const sub = Math.max(1, Math.ceil(vmax * dt / (DISK_R * 0.8)));
        const h = dt / sub;
        let imp = 0;
        const minD2 = 4 * DISK_R * DISK_R;
        for (let s = 0; s < sub; s++) {
            for (const p of particles) {
                p.x += p.vx * h;
                p.y += p.vy * h;
                if (p.x < DISK_R) { p.x = 2 * DISK_R - p.x; if (p.vx < 0) { imp += -2 * p.vx; p.vx = -p.vx; } }
                else if (p.x > w - DISK_R) { p.x = 2 * (w - DISK_R) - p.x; if (p.vx > 0) { imp += 2 * p.vx; p.vx = -p.vx; } }
                if (p.y < DISK_R) { p.y = 2 * DISK_R - p.y; if (p.vy < 0) { imp += -2 * p.vy; p.vy = -p.vy; } }
                else if (p.y > WORLD_H - DISK_R) { p.y = 2 * (WORLD_H - DISK_R) - p.y; if (p.vy > 0) { imp += 2 * p.vy; p.vy = -p.vy; } }
            }
            // Elastic disk–disk collisions (equal masses: swap normal components)
            for (let i = 0; i < particles.length; i++) {
                const a = particles[i];
                for (let j = i + 1; j < particles.length; j++) {
                    const b = particles[j];
                    const dx = b.x - a.x, dy = b.y - a.y;
                    const d2 = dx * dx + dy * dy;
                    if (d2 >= minD2 || d2 === 0) continue;
                    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
                    const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
                    if (rel > 0) {
                        a.vx -= rel * nx; a.vy -= rel * ny;
                        b.vx += rel * nx; b.vy += rel * ny;
                    }
                    const push = (2 * DISK_R - d) / 2;
                    a.x -= nx * push; a.y -= ny * push;
                    b.x += nx * push; b.y += ny * push;
                }
            }
        }
        samples.push({ dt, imp });
        let total = 0;
        for (let i = samples.length - 1; i >= 0; i--) {
            total += samples[i].dt;
            if (total > WINDOW_S) { samples.splice(0, i); break; }
        }
    }

    /** Pressure from wall impulse, in atm, or NaN before 0.5 s of data. */
    function measuredPressure() {
        let t = 0, imp = 0;
        samples.forEach(s => { t += s.dt; imp += s.imp; });
        if (t < 0.5 || !particles.length) return NaN;
        const w = boxWidth();
        // Disk centres stay one radius from each wall, so use the area they can reach.
        const we = w - 2 * DISK_R, he = WORLD_H - 2 * DISK_R;
        const p2d = imp / (2 * (we + he) * t);
        const p2dIdeal = particles.length * sigma2() / (we * he);
        return pIdeal(state.n, state.V, state.T) * p2d / p2dIdeal;
    }

    // ── Canvases ──
    let loop = null;
    const redraw = () => { if (loop) loop.invalidate(); };
    const box = CV.canvas.setup('#box-canvas', { onResize: redraw });
    const mb = CV.canvas.setup('#mb-canvas', { onResize: redraw });
    const law = CV.canvas.setup('#law-canvas', { onResize: redraw });
    const boxA11y = CV.canvas.a11y(box.canvas, { label: 'Particle box: gas molecules colliding inside a cylinder with a movable piston on the right', summaryEl: '#box-summary' });
    const mbA11y = CV.canvas.a11y(mb.canvas, { label: 'Maxwell–Boltzmann speed distribution chart', summaryEl: '#mb-summary' });
    const lawA11y = CV.canvas.a11y(law.canvas, { label: 'Gas law plot', summaryEl: '#law-summary' });

    function boxGeom() {
        const pad = 14, rod = 34;
        const s = Math.min((box.width - 2 * pad - rod) / WORLD_W, (box.height - 2 * pad) / WORLD_H);
        const ox = pad, oy = (box.height - WORLD_H * s) / 2;
        return { s, ox, oy };
    }

    function speedColour(v, mp) {
        if (v < 0.75 * mp) return CV.palette.dataBlue;
        if (v < 1.35 * mp) return CV.palette.dataViolet;
        return CV.palette.dataRed;
    }

    function drawBox() {
        const { ctx, width, height } = box;
        const P = CV.palette;
        ctx.clearRect(0, 0, width, height);
        const { s, ox, oy } = boxGeom();
        const w = boxWidth() * s, H = WORLD_H * s, fullW = WORLD_W * s;
        // Cylinder outline (full length, faint) and gas region
        ctx.fillStyle = P.chip;
        ctx.fillRect(ox, oy, fullW, H);
        ctx.fillStyle = P.card;
        ctx.fillRect(ox, oy, w, H);
        ctx.strokeStyle = P.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ox + fullW + 6, oy - 1); ctx.lineTo(ox - 1, oy - 1);
        ctx.lineTo(ox - 1, oy + H + 1); ctx.lineTo(ox + fullW + 6, oy + H + 1);
        ctx.stroke();
        // Particles
        const mpWorld = speeds(state.T, gas().M).mp * SPEED_SCALE;
        particles.forEach(p => {
            const v = Math.hypot(p.vx, p.vy, p.vz);
            ctx.fillStyle = speedColour(v, mpWorld);
            ctx.beginPath();
            ctx.arc(ox + p.x * s, oy + p.y * s, Math.max(2, DISK_R * s), 0, Math.PI * 2);
            ctx.fill();
        });
        // Piston + rod
        const px = ox + w;
        ctx.fillStyle = P.mutedStrong;
        ctx.fillRect(px, oy, 8, H);
        ctx.fillRect(px + 8, oy + H / 2 - 4, width - px - 8, 8);
        ctx.fillStyle = P.ink;
        ctx.font = CV.palette.font(13, 600, 'body');
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('V = ' + CV.fmt.num(state.V, 3) + ' L', ox + 8, oy + 8);
        ctx.fillStyle = P.muted;
        ctx.font = CV.palette.font(11, 400, 'body');
        ctx.textBaseline = 'bottom';
        const legend = 'colour: slow → fast';
        if (w > ctx.measureText(legend).width + 16) ctx.fillText(legend, ox + 8, oy + H - 6);
        if (!running) {
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            ctx.fillText('Paused', ox + fullW - 4, oy + 8);
        }
    }

    function drawMB() {
        const { ctx, width, height } = mb;
        const P = CV.palette;
        ctx.clearRect(0, 0, width, height);
        const M = gas().M;
        const sp = speeds(state.T, M);
        const xMax = Math.ceil(2.4 * speeds(LIMITS.T[1], M).rms / 500) * 500;
        let yMax = 0;
        const pts = [];
        for (let i = 0; i <= 200; i++) {
            const v = xMax * i / 200, f = mbDensity(v, state.T, M);
            pts.push([v, f * 1000]);   // per 1000 m/s
            yMax = Math.max(yMax, f * 1000);
        }
        // Histogram of simulated speeds (m/s)
        const bins = 24, bw = xMax / bins, counts = new Array(bins).fill(0);
        particles.forEach(p => {
            const v = Math.hypot(p.vx, p.vy, p.vz) / SPEED_SCALE;
            const k = Math.floor(v / bw);
            if (k >= 0 && k < bins) counts[k]++;
        });
        const hist = counts.map(c => particles.length ? c / (particles.length * bw) * 1000 : 0);
        yMax = Math.max(yMax, ...hist.map(h => Math.min(h, yMax * 1.6))) * 1.15;
        const plot = { x: 54, y: 26, w: width - 70, h: height - 74 };
        const map = CV.chart.axes(ctx, plot, {
            xRange: [0, xMax], yRange: [0, yMax], xLabel: 'Speed (m/s)', yLabel: 'Fraction per 1000 m/s', ticks: { x: 4, y: 4 },
        });
        ctx.save();
        ctx.beginPath(); ctx.rect(plot.x, plot.y, plot.w, plot.h); ctx.clip();
        ctx.fillStyle = CV.palette.alpha(P.accent, 0.14);
        hist.forEach((h, k) => {
            if (!h) return;
            const x0 = map.x(k * bw), x1 = map.x((k + 1) * bw), y = map.y(h);
            ctx.fillRect(x0 + 0.5, y, x1 - x0 - 1, map.y(0) - y);
        });
        ctx.restore();
        CV.chart.line(ctx, map, pts, { color: P.accent, width: 2.5 });
        const marks = [['v_mp', sp.mp, P.dataGreen, P.textGreen], ['v_avg', sp.avg, P.dataOrange, P.textOrange], ['v_rms', sp.rms, P.dataViolet, P.textViolet]];
        ctx.font = CV.palette.font(11, 600, 'body');
        ctx.textBaseline = 'top';
        ctx.textAlign = 'right';
        marks.forEach(([label, v, c, tc], i) => {
            const x = map.x(v);
            ctx.strokeStyle = c; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
            ctx.beginPath(); ctx.moveTo(x, plot.y); ctx.lineTo(x, plot.y + plot.h); ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = tc;
            ctx.fillText(label + ' ' + CV.fmt.num(v, 3) + ' m/s', plot.x + plot.w - 2, plot.y + 2 + i * 15);
        });
    }

    function lawSpec() {
        const n = state.n, T = state.T, V = state.V, g = gas();
        const ideal = [], real = [];
        switch (state.mode) {
            case 'charles': {
                const P = state.heldP;
                for (let t = 0; t <= 1000; t += 10) {
                    ideal.push([t, n * R_ATM * t / P]);
                    if (state.vdw && t >= 50) real.push([t, solveV(n, t, P)]);
                }
                return { x: 'T (K)', y: 'V (L)', xr: [0, 1000], yr: [0, 50], ideal, real, pt: [T, V], extrap: 50, desc: 'V against T at constant n and P = ' + CV.fmt.num(P, 3) + ' atm' };
            }
            case 'gaylussac': {
                let top = 0;
                for (let t = 0; t <= 1000; t += 10) {
                    const pi = pIdeal(n, V, t);
                    ideal.push([t, pi]); top = Math.max(top, pi);
                    if (state.vdw && t >= 50) { const pr = pVdw(n, V, t, g); real.push([t, pr]); top = Math.max(top, pr); }
                }
                return { x: 'T (K)', y: 'P (atm)', xr: [0, 1000], yr: [0, niceTop(top)], ideal, real, pt: [T, pModel(n, V, T)], extrap: 50, desc: 'P against T at constant n and V' };
            }
            case 'avogadro': {
                const P = state.heldP;
                for (let k = 0; k <= 50; k++) {
                    const nn = 5 * k / 50;
                    ideal.push([nn, nn * R_ATM * T / P]);
                    if (state.vdw && nn > 0) real.push([nn, solveV(nn, T, P)]);
                }
                return { x: 'n (mol)', y: 'V (L)', xr: [0, 5], yr: [0, 50], ideal, real, pt: [n, V], desc: 'V against n at constant T and P = ' + CV.fmt.num(P, 3) + ' atm' };
            }
            default: {
                let top = pIdeal(n, LIMITS.V[0], T);
                for (let k = 0; k <= 180; k++) {
                    const v = LIMITS.V[0] + (LIMITS.V[1] - LIMITS.V[0]) * k / 180;
                    ideal.push([v, pIdeal(n, v, T)]);
                    if (state.vdw) { const pr = pVdw(n, v, T, g); real.push([v, pr]); top = Math.max(top, pr); }
                }
                return { x: 'V (L)', y: 'P (atm)', xr: [0, 50], yr: [0, niceTop(top)], ideal, real, pt: [V, pModel(n, V, T)], desc: 'P against V at constant n and T' };
            }
        }
    }
    function niceTop(v) {
        if (!(v > 0)) return 1;
        const t = CV.chart.ticks(0, v * 1.08, 4);
        return t[t.length - 1] >= v * 1.05 ? t[t.length - 1] : t[t.length - 1] + (t[1] - t[0]);
    }

    function drawLaw() {
        const { ctx, width, height } = law;
        const P = CV.palette;
        ctx.clearRect(0, 0, width, height);
        const spec = lawSpec();
        const plot = { x: 54, y: 16, w: width - 70, h: height - 64 };
        const map = CV.chart.axes(ctx, plot, { xRange: spec.xr, yRange: spec.yr, xLabel: spec.x, yLabel: spec.y, ticks: { x: 5, y: 4 } });
        if (spec.extrap) {
            CV.chart.line(ctx, map, spec.ideal.filter(p => p[0] <= spec.extrap), { color: P.accent, width: 1.5, dash: [5, 4] });
            CV.chart.line(ctx, map, spec.ideal.filter(p => p[0] >= spec.extrap), { color: P.accent, width: 2.5 });
        } else {
            CV.chart.line(ctx, map, spec.ideal.filter(p => p[0] > 0), { color: P.accent, width: 2.5 });
        }
        if (spec.real.length) CV.chart.line(ctx, map, spec.real, { color: P.dataOrange, width: 2, dash: [7, 4] });
        ctx.save();
        ctx.beginPath(); ctx.rect(plot.x - 4, plot.y - 4, plot.w + 8, plot.h + 8); ctx.clip();
        ctx.fillStyle = CV.palette.alpha(P.ink, 0.35);
        trail.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(map.x(x), map.y(y), 3, 0, Math.PI * 2); ctx.fill(); });
        ctx.fillStyle = P.accent;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(map.x(spec.pt[0]), map.y(spec.pt[1]), 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
        // Legend
        ctx.font = CV.palette.font(11, 500, 'body');
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillStyle = P.textBlue;
        ctx.fillText('ideal', plot.x + plot.w - 4, plot.y + 4);
        if (spec.real.length) { ctx.fillStyle = P.textOrange; ctx.fillText('van der Waals', plot.x + plot.w - 4, plot.y + 18); }
        lawA11y.update(spec.desc + '. Current point: ' + spec.x + ' = ' + CV.fmt.num(spec.pt[0], 3) + ', ' + spec.y + ' = ' + CV.fmt.num(spec.pt[1], 3) + '. ' + trail.length + ' recorded points.');
    }

    let lastReadout = 0;
    loop = CV.canvas.loop((dt, now) => {
        if (running && dt > 0) step(dt);
        drawBox();
        drawMB();
        drawLaw();
        if (!lastReadout || now - lastReadout > 250 || !running) { lastReadout = now; updateMeasured(); }
        return running;
    });

    // ── UI ──
    const ui = {
        gas: $('gas-select'), mode: $('mode-select'), vdw: $('vdw-toggle'),
        n: { num: $('n-num'), slider: $('n-slider') },
        V: { num: $('v-num'), slider: $('v-slider') },
        T: { num: $('t-num'), slider: $('t-slider') },
        play: $('btn-play'), status: $('gl-status'),
    };
    Object.keys(GASES).forEach(k => {
        const o = document.createElement('option');
        o.value = k; o.textContent = GASES[k].name;
        ui.gas.appendChild(o);
    });

    function decimals(key) { return key === 'V' ? 3 : 2; }

    function syncControls() {
        ui.gas.value = state.gas;
        ui.mode.value = state.mode;
        ui.vdw.checked = state.vdw;
        const fixed = MODES[state.mode].fixed;
        ['n', 'V', 'T'].forEach(k => {
            const c = ui[k];
            c.slider.value = state[k];
            if (document.activeElement !== c.num) c.num.value = +state[k].toFixed(decimals(k));
            const off = fixed.includes(k);
            c.slider.disabled = off;
            c.num.disabled = off;
        });
        $('mode-hint').textContent = MODES[state.mode].hint;
        $('law-title').textContent = MODES[state.mode].title;
        const g = gas();
        $('vdw-constants').textContent = 'a = ' + g.a + ' L²·atm/mol², b = ' + g.b + ' L/mol (' + g.src + ')';
        ui.play.textContent = running ? 'Pause' : 'Play';
        ui.play.setAttribute('aria-pressed', String(running));
        $('box-canvas').style.cursor = fixed.includes('V') ? 'default' : 'ew-resize';
    }

    function fmtP(p) { return isFinite(p) ? CV.fmt.num(p, 4) + ' atm' : '—'; }

    function updateReadouts() {
        const { n, V, T } = state, g = gas();
        const pi = pIdeal(n, V, T);
        $('p-ideal').textContent = fmtP(pi);
        const tile = $('tile-vdw');
        if (state.vdw) {
            const pr = pVdw(n, V, T, g);
            $('p-vdw').textContent = fmtP(pr);
            $('z-val').textContent = CV.fmt.num(pr * V / (n * R_ATM * T), 4);
            tile.classList.remove('is-off');
        } else {
            $('p-vdw').textContent = 'off';
            $('z-val').textContent = '1 (ideal)';
            tile.classList.add('is-off');
        }
        const sp = speeds(T, g.M);
        $('v-mp').textContent = CV.fmt.num(sp.mp, 4) + ' m/s';
        $('v-avg').textContent = CV.fmt.num(sp.avg, 4) + ' m/s';
        $('v-rms').textContent = CV.fmt.num(sp.rms, 4) + ' m/s';
        mbA11y.update('Speed distribution for ' + g.name + ' at ' + CV.fmt.num(T, 4) + ' K: most probable ' + CV.fmt.num(sp.mp, 3) +
            ' m/s, average ' + CV.fmt.num(sp.avg, 3) + ' m/s, root-mean-square ' + CV.fmt.num(sp.rms, 3) + ' m/s. Bars show the simulated particles.');
        boxA11y.update(particles.length + ' disks standing for ' + CV.fmt.num(n, 3) + ' mol of ' + g.name + ' in ' + CV.fmt.num(V, 4) +
            ' L at ' + CV.fmt.num(T, 5) + ' K. Ideal-gas pressure ' + fmtP(pi) + '. Simulation ' + (running ? 'running' : 'paused') + '.');
    }

    function updateMeasured() {
        const pm = measuredPressure();
        const el = $('p-meas');
        if (isFinite(pm)) el.textContent = CV.fmt.num(pm, 3) + ' atm';
        else el.textContent = running ? 'measuring…' : '— (press Play)';
    }

    function recordPoint() {
        const spec = lawSpec();
        const last = trail[trail.length - 1];
        if (!last || Math.abs(last[0] - spec.pt[0]) > 1e-9 || Math.abs(last[1] - spec.pt[1]) > 1e-9) {
            trail.push(spec.pt.slice());
            if (trail.length > 300) trail.shift();
        }
    }

    function writeUrl() {
        CV.state.write({ gas: state.gas, n: +state.n.toFixed(4), V: +state.V.toFixed(4), T: +state.T.toFixed(3), vdw: state.vdw, mode: state.mode }, { defaults: DEFAULTS });
    }

    function status(msg) { ui.status.textContent = msg || ''; }

    /** Apply a change to n, V or T, honouring the hold-constant mode. Returns false if refused. */
    function setVar(key, value) {
        value = clamp(value, ...LIMITS[key]);
        const prev = { n: state.n, V: state.V, T: state.T };
        state[key] = value;
        const dep = MODES[state.mode].dependent;
        if (dep === 'V' && key !== 'V') {
            const V = solveV(state.n, state.T, state.heldP);
            if (!(V >= LIMITS.V[0] && V <= LIMITS.V[1])) {
                Object.assign(state, prev);
                status('The piston would leave the cylinder (V must stay between 5 and 50 L).');
                return false;
            }
            state.V = V;
        }
        status('');
        return true;
    }

    function changed(opts) {
        opts = opts || {};
        if (opts.resample) syncParticles();
        resetMeasurement();
        recordPoint();
        syncControls();
        updateReadouts();
        writeUrl();
        loop.invalidate();
    }

    function bindVar(key) {
        const c = ui[key];
        c.slider.addEventListener('input', () => {
            if (!setVar(key, parseFloat(c.slider.value))) { syncControls(); return; }
            changed({ resample: true });
        });
        c.num.addEventListener('change', () => {
            const v = parseFloat(c.num.value);
            if (!isFinite(v)) { syncControls(); return; }
            if (!setVar(key, v)) { c.num.value = +state[key].toFixed(decimals(key)); syncControls(); return; }
            c.num.value = +state[key].toFixed(decimals(key));
            changed({ resample: true });
        });
    }
    ['n', 'V', 'T'].forEach(bindVar);

    function holdPressure() { state.heldP = pModel(state.n, state.V, state.T); }

    ui.gas.addEventListener('change', () => {
        state.gas = ui.gas.value;
        if (MODES[state.mode].dependent) holdPressure();
        trail = [];
        changed({ resample: true });
    });
    ui.mode.addEventListener('change', () => {
        state.mode = ui.mode.value;
        holdPressure();
        trail = [];
        status('');
        changed();
    });
    ui.vdw.addEventListener('change', () => {
        state.vdw = ui.vdw.checked;
        holdPressure();
        trail = [];
        changed();
    });

    function setRunning(on) {
        running = on;
        syncControls();
        updateReadouts();
        if (running) loop.start(); else { loop.stop(); loop.invalidate(); }
    }
    ui.play.addEventListener('click', () => setRunning(!running));
    $('btn-step').addEventListener('click', () => {
        for (let i = 0; i < 6; i++) step(1 / 60);
        loop.invalidate();
    });
    $('btn-clear-trail').addEventListener('click', () => { trail = []; recordPoint(); loop.invalidate(); });
    $('btn-reset').addEventListener('click', () => {
        Object.assign(state, { gas: DEFAULTS.gas, n: DEFAULTS.n, V: DEFAULTS.V, T: DEFAULTS.T, vdw: DEFAULTS.vdw, mode: DEFAULTS.mode });
        holdPressure();
        trail = [];
        particles = [];
        status('');
        changed({ resample: true });
    });
    CV.shortcuts.register('p', 'Play or pause the particle box', () => setRunning(!running));

    // Piston drag
    let dragging = false;
    function dragTo(evt) {
        const { s, ox } = boxGeom();
        const x = box.toLocal(evt).x;
        const V = clamp((x - ox) / s / WORLD_W * LIMITS.V[1], ...LIMITS.V);
        if (setVar('V', V)) changed({ resample: true });
    }
    box.canvas.addEventListener('pointerdown', (e) => {
        if (MODES[state.mode].fixed.includes('V')) { status('Volume is set by the law in this mode. Change the mode to move the piston.'); return; }
        dragging = true;
        box.canvas.setPointerCapture(e.pointerId);
        dragTo(e);
    });
    box.canvas.addEventListener('pointermove', (e) => { if (dragging) dragTo(e); });
    const endDrag = () => { dragging = false; };
    box.canvas.addEventListener('pointerup', endDrag);
    box.canvas.addEventListener('pointercancel', endDrag);

    // Explain mode
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#p-meas', 'Measured pressure', '<p>Each time a disk bounces off a wall it gives the wall momentum 2m|v⊥|. Adding these up per unit wall length per second gives the pressure, averaged over the last 3 s of simulation.</p>');
        ChemExplain.register('#tile-vdw', 'Van der Waals pressure', '<p>P = nRT/(V − nb) − an²/V². The b term (molecular volume) raises P; the a term (attractions) lowers it.</p>');
        ChemExplain.register('#mb-canvas', 'Maxwell–Boltzmann distribution', '<p>The spread of molecular speeds. Heavier gases and lower temperatures give slower, narrower distributions. v<sub>mp</sub> &lt; v<sub>avg</sub> &lt; v<sub>rms</sub>.</p>');
        ChemExplain.register('#mode-select', 'Hold constant', '<p>Each classic gas law fixes two of P, V, T and n and shows how the other two are related.</p>');
    }

    // Test / console hook (read-only numbers)
    window.GasLaws = {
        pIdeal, pVdw: (n, V, T, g) => pVdw(n, V, T, GASES[g || state.gas]), speeds,
        measured: measuredPressure, run: (seconds) => { for (let t = 0; t < seconds; t += 1 / 60) step(1 / 60); updateMeasured(); loop.invalidate(); },
        get state() { return Object.assign({}, state, { particles: particles.length }); },
    };

    // ── Init ──
    holdPressure();
    syncParticles();
    recordPoint();
    syncControls();
    updateReadouts();
    if (running) loop.start(); else loop.invalidate();
})();

// ChemVerse — pH Titration Simulator
//
// One charge-balance solver (calcPH) covers strong, weak and polyprotic
// analytes with α-fractions, temperature-dependent Kw and Ka (van 't Hoff)
// and optional Davies activity coefficients. Everything else (curve,
// derivative, indicator colour, buffer designer, investigation host) reads
// from it.
(function () {
    'use strict';

    const CV = window.ChemVerse;
    const $ = id => document.getElementById(id);

    // pKa at 25 °C (I → 0) and ionization enthalpies ΔH° (kJ/mol) for the van 't
    // Hoff temperature correction. Sources: Goldberg, Kishore & Lennen, J. Phys.
    // Chem. Ref. Data 31, 231 (2002); oxalic acid from Harris, Quantitative
    // Chemical Analysis (no ΔH used, so its Ka is held at the 25 °C value).
    // Acetic acid and ammonia keep the OpenStax textbook Ka = Kb = 1.8 × 10⁻⁵.
    // z0 is the charge of the fully protonated form; anion/cation are spectator
    // Cl⁻/Na⁺ per formula unit of the analyte salt.
    const SPECIES = {
        'hcl': { name: 'HCl', type: 'strong-acid' },
        'acetic': {
            name: 'CH₃COOH', type: 'weak-acid', pKa: [-Math.log10(1.8e-5)], dH: [-0.41],
            forms: ['CH₃COOH', 'CH₃COO⁻'],
        },
        'naoh-a': { name: 'NaOH', type: 'strong-base' },
        'nh3': {
            name: 'NH₃', type: 'weak-base', pKa: [14 + Math.log10(1.8e-5)], dH: [52.21], z0: 1,
            forms: ['NH₄⁺', 'NH₃'],
        },
        'h3po4': {
            name: 'H₃PO₄', type: 'weak-acid', pKa: [2.148, 7.198, 12.35], dH: [-8.0, 3.6, 16.0],
            forms: ['H₃PO₄', 'H₂PO₄⁻', 'HPO₄²⁻', 'PO₄³⁻'],
        },
        'h2co3': {
            name: 'H₂CO₃', type: 'weak-acid', pKa: [6.351, 10.329], dH: [9.15, 14.70],
            forms: ['H₂CO₃', 'HCO₃⁻', 'CO₃²⁻'],
        },
        'oxalic': {
            name: 'H₂C₂O₄', type: 'weak-acid', pKa: [1.25, 4.27], dH: null,
            forms: ['H₂C₂O₄', 'HC₂O₄⁻', 'C₂O₄²⁻'],
        },
        'glycine': {
            name: 'Glycine·HCl', type: 'weak-acid', pKa: [2.351, 9.780], dH: [4.0, 44.2], z0: 1, anion: 1,
            forms: ['H₃N⁺CH₂COOH', 'H₃N⁺CH₂COO⁻', 'H₂NCH₂COO⁻'],
        },
        'na2co3': {
            name: 'Na₂CO₃', type: 'weak-base', pKa: [6.351, 10.329], dH: [9.15, 14.70], cation: 2,
            forms: ['H₂CO₃', 'HCO₃⁻', 'CO₃²⁻'], designer: false,
        },
        'naoh': { name: 'NaOH', type: 'strong-base' },
        'hcl-t': { name: 'HCl', type: 'strong-acid' },
    };

    // pKIn is the midpoint of the HIn ⇌ In⁻ colour change; low/high the visual range.
    const INDICATORS = {
        'phenolphthalein': { name: 'Phenolphthalein', pKIn: 9.3, low: 8.2, high: 10.0, acid: ['ink', 0.04], base: ['data-pink', 0.55], acidName: 'colourless', baseName: 'pink' },
        'bromothymol': { name: 'Bromothymol blue', pKIn: 7.1, low: 6.0, high: 7.6, acid: ['data-amber', 0.5], base: ['data-blue', 0.5], acidName: 'yellow', baseName: 'blue' },
        'methyl-red': { name: 'Methyl red', pKIn: 5.0, low: 4.4, high: 6.2, acid: ['data-red', 0.5], base: ['data-amber', 0.5], acidName: 'red', baseName: 'yellow' },
        'methyl-orange': { name: 'Methyl orange', pKIn: 3.46, low: 3.1, high: 4.4, acid: ['data-red', 0.5], base: ['data-amber', 0.5], acidName: 'red', baseName: 'yellow' },
        'universal': { name: 'Universal indicator', low: 0, high: 14 },
    };

    const STEP = 0.05; // mL per drop; every addition is stored at this resolution
    const DEFAULTS = { a: 'hcl', t: 'naoh', ca: -1, va: 25, ct: -1, ind: 'phenolphthalein', T: 25, act: false, d: false, v: 0 };
    const params = new URLSearchParams(location.search);
    const investigationId = params.get('investigation');
    const investigation = investigationId === 'unknown-acid';
    const unknownConcentration = 0.080;
    let investigationStage = 0;
    let dataPoints = [], volAdded = 0;
    let customCa = null, masked = false, showDerivative = false, dropT = 0;
    let lastDetail = null;

    // ─── Controls ───
    const anSel = $('analyte-select');
    const tiSel = $('titrant-select');
    const anConcSlider = $('analyte-conc');
    const anVolSlider = $('analyte-vol');
    const tiConcSlider = $('titrant-conc');
    const indSel = $('indicator-select');
    const tempSlider = $('temp-slider');
    const actToggle = $('activity-toggle');
    const derivBtn = $('btn-derivative');

    const titrantOptions = Array.from(tiSel.options);
    function syncTitrants() {
        const acidAnalyte = getAnalyte().type.endsWith('acid');
        const keep = tiSel.value;
        tiSel.replaceChildren(...titrantOptions.filter(option =>
            SPECIES[option.value].type.endsWith(acidAnalyte ? 'base' : 'acid')));
        if (Array.from(tiSel.options).some(o => o.value === keep)) tiSel.value = keep;
    }
    function updateTitrants() { syncTitrants(); reset(); }

    function getAnalyte() { return SPECIES[anSel.value]; }
    function getTitrant() { return SPECIES[tiSel.value]; }
    function getCa() { return customCa ?? Math.pow(10, parseFloat(anConcSlider.value)); }
    function getVa() { return parseFloat(anVolSlider.value); }
    function getCt() { return Math.pow(10, parseFloat(tiConcSlider.value)); }
    function getTempC() { return parseFloat(tempSlider.value); }
    function conditions() { return { T: getTempC() + 273.15, activity: actToggle.checked }; }
    function phAt(vt) { return calcPH(vt, conditions()); }
    function detailAt(vt) { return calcPH(vt, Object.assign(conditions(), { detail: true })); }

    // ═══════════════════════════════
    // Chemistry
    // ═══════════════════════════════

    /**
     * pH (−log a(H⁺)) after `vt` mL of titrant, from the exact charge balance
     *   [H⁺] + [Na⁺] + C Σ αⱼ zⱼ = [OH⁻] + [Cl⁻]
     * with α-fractions αⱼ = [H⁺]^(n−j) Π(k≤j) Kₖ / Σ over the n+1 protonation states.
     * Kw(T) uses the integrated van 't Hoff equation with constant ΔCp; each Ka uses
     * van 't Hoff with its ΔH°. With `activity`, Davies γ convert thermodynamic
     * constants to concentration constants and the ionic strength is iterated
     * to self-consistency. Self-contained so tests can lift it out of the file.
     *
     * opts: T (K, default 298.15), activity, detail (return an object),
     * analyte/titrant/Ca/Va/Ct overrides, mix (C, Na, Cl after mixing).
     */
    function calcPH(vt, opts) {
        const o = opts || {};
        const analyte = o.analyte || getAnalyte();
        const titrant = o.titrant || getTitrant();
        const acidAnalyte = analyte.type.endsWith('acid');
        if (!titrant || !titrant.type.endsWith(acidAnalyte ? 'base' : 'acid')) {
            throw new Error('Titration requires an acid and a base');
        }
        const R = 8.314462618, T0 = 298.15;
        const T = o.T || T0;
        const dInvT = 1 / T - 1 / T0;
        // Water: ΔH° = 55.84 kJ/mol, ΔCp° = −224 J/(mol K), Kw(25 °C) = 1.0e-14.
        const Kw = 1e-14 * Math.exp(-55840 / R * dInvT - 224 / R * (Math.log(T / T0) + T0 / T - 1));
        const vantHoff = (K, dH) => (dH ? K * Math.exp(-dH * 1000 / R * dInvT) : K);

        let Ka = [], z0 = 0, cationPerC = 0, anionPerC = 0;
        if (analyte.type.startsWith('strong')) {
            if (acidAnalyte) anionPerC = 1; else cationPerC = 1;
        } else if (analyte.pKa) {
            Ka = analyte.pKa.map((p, i) => vantHoff(10 ** -p, analyte.dH && analyte.dH[i]));
            z0 = analyte.z0 || 0;
            cationPerC = analyte.cation || 0;
            anionPerC = analyte.anion || 0;
        } else if (acidAnalyte) {
            Ka = [analyte.Ka];
        } else {
            Ka = [Kw / analyte.Kb];
            z0 = 1;
        }

        let C, Na, Cl;
        if (o.mix) {
            C = o.mix.C; Na = o.mix.Na || 0; Cl = o.mix.Cl || 0;
        } else {
            const Ca = o.Ca ?? getCa(), Va = o.Va ?? getVa(), Ct = o.Ct ?? getCt();
            const V = Va + vt;
            C = Ca * Va / V;
            const added = Ct * vt / V;
            Na = C * cationPerC + (acidAnalyte ? added : 0);
            Cl = C * anionPerC + (acidAnalyte ? 0 : added);
        }

        const n = Ka.length, z = [];
        for (let j = 0; j <= n; j++) z.push(z0 - j);
        const A = 0.509; // Davies constant for water at 25 °C (log10, mol/kg)
        const fractions = (hh, Kc) => {
            const t = [];
            let prod = 1, sum = 0;
            for (let j = 0; j <= n; j++) {
                if (j > 0) prod *= Kc[j - 1];
                t.push(prod * hh ** (n - j));
                sum += t[j];
            }
            return t.map(x => x / sum);
        };

        let I = 0, gH = 1, h = 1e-7, alpha = [1], KwC = Kw;
        for (let pass = 0; pass < 60; pass++) {
            const sqI = Math.sqrt(I);
            const g = zi => (o.activity ? 10 ** (-A * zi * zi * (sqI / (1 + sqI) - 0.3 * I)) : 1);
            gH = g(1);
            KwC = Kw / (gH * gH);
            const Kc = Ka.map((K, j) => K * g(z[j]) / (gH * g(z[j + 1])));
            let low = -18, high = 2;
            for (let i = 0; i < 64; i++) {
                const mid = (low + high) / 2, hh = 10 ** mid;
                const a = fractions(hh, Kc);
                let charge = 0;
                for (let j = 0; j <= n; j++) charge += a[j] * z[j];
                if (hh + Na + C * charge > KwC / hh + Cl) high = mid;
                else low = mid;
            }
            h = 10 ** ((low + high) / 2);
            alpha = fractions(h, Kc);
            let sum = h + KwC / h + Na + Cl;
            for (let j = 0; j <= n; j++) sum += C * alpha[j] * z[j] * z[j];
            const next = sum / 2;
            const done = !o.activity || Math.abs(next - I) < 1e-10 * (1 + next);
            I = next;
            if (done) break;
        }
        const pH = -Math.log10(gH * h);
        if (!o.detail) return pH;
        return { pH, h, oh: KwC / h, I, gammaH: gH, Kw, pKw: -Math.log10(Kw), Ka, alpha, z, C };
    }

    function protons(an) { return an.type.startsWith('strong') ? 1 : an.pKa.length; }
    function eqVolumes() {
        const v1 = getCa() * getVa() / getCt();
        return Array.from({ length: protons(getAnalyte()) }, (_, k) => (k + 1) * v1);
    }
    function plotLimit() {
        const v1 = getCa() * getVa() / getCt();
        const n = protons(getAnalyte());
        return Math.max(10, Math.ceil(Math.max(1.5, n + 0.5) * v1 / 5) * 5);
    }
    function maxVolume() { return investigation ? 35 : plotLimit(); }

    function indicatorFraction(ph, ind) {
        const info = INDICATORS[ind || indSel.value];
        if (!info || info.pKIn === undefined) return null;
        return 1 / (1 + 10 ** (info.pKIn - ph));
    }

    function rgbOf(token) {
        const hex = CV.palette.get(token);
        const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
        const n = m ? parseInt(m[1], 16) : 0x1D1D1F;
        return [n >> 16, (n >> 8) & 255, n & 255];
    }

    /** Solution colour: linear blend of the HIn and In⁻ colours by the In⁻ fraction. */
    function solutionColor(ph) {
        const ind = indSel.value;
        if (ind === 'universal') {
            const hue = (Math.max(0, Math.min(14, ph)) / 14) * 270;
            return `hsla(${hue.toFixed(0)}, 70%, 50%, 0.5)`;
        }
        const info = INDICATORS[ind];
        const f = indicatorFraction(ph, ind);
        const a = rgbOf(info.acid[0]), b = rgbOf(info.base[0]);
        const mix = i => Math.round(a[i] + (b[i] - a[i]) * f);
        const alpha = info.acid[1] + (info.base[1] - info.acid[1]) * f;
        return `rgba(${mix(0)}, ${mix(1)}, ${mix(2)}, ${alpha.toFixed(3)})`;
    }

    function derivativePoints() {
        const out = [];
        for (let i = 1; i < dataPoints.length - 1; i++) {
            const dv = dataPoints[i + 1].v - dataPoints[i - 1].v;
            if (dv > 0) out.push([dataPoints[i].v, Math.abs(dataPoints[i + 1].ph - dataPoints[i - 1].ph) / dv]);
        }
        return out;
    }

    /** Local maxima of |dpH/dV| above 15 % of the largest (each is an end point). */
    function derivativePeaks(points) {
        const d = points || derivativePoints();
        if (!d.length) return [];
        const top = Math.max(...d.map(p => p[1]));
        const win = 20, peaks = [];
        for (let i = 0; i < d.length; i++) {
            if (d[i][1] < 0.15 * top || d[i][1] < 0.5) continue;
            let best = true;
            for (let k = Math.max(0, i - win); k <= Math.min(d.length - 1, i + win); k++) {
                if (d[k][1] > d[i][1] || (d[k][1] === d[i][1] && k < i)) { best = false; break; }
            }
            if (best && i > 0 && i < d.length - 1) peaks.push({ v: d[i][0], slope: d[i][1] });
        }
        return peaks;
    }

    // ═══════════════════════════════
    // State
    // ═══════════════════════════════

    function reset() {
        volAdded = 0;
        dataPoints = [{ v: 0, ph: phAt(0) }];
        $('analyte-conc-val').textContent = masked ? 'Unknown' : CV.fmt.num(getCa(), 3) + ' M';
        $('analyte-vol-val').textContent = getVa() + ' mL';
        $('titrant-conc-val').textContent = CV.fmt.num(getCt(), 3) + ' M';
        $('temp-val').textContent = getTempC() + ' °C';
        updateAnalysis(); updateReadouts(); render(); saveState(); emit('reset');
    }

    function addTitrant(vol) {
        if (investigation && investigationStage !== 1) return;
        const maxVol = maxVolume();
        const steps = Math.round(vol / STEP);
        const before = volAdded;
        for (let i = 0; i < steps && volAdded < maxVol; i++) {
            volAdded = Math.min(Math.round(volAdded * 100 + STEP * 100) / 100, maxVol);
            dataPoints.push({ v: volAdded, ph: phAt(volAdded) });
        }
        if (volAdded !== before && !CV.prefs.reducedMotion()) { dropT = 0.45; loop.start(); }
        updateReadouts(); render(); saveState(); emit('titrant');
    }

    function titrateTo(v) {
        const target = Math.max(0, Math.min(maxVolume(), Math.round(v / STEP) * STEP));
        if (target + 1e-9 < volAdded) reset();
        const stage = investigationStage;
        investigationStage = 1;
        addTitrant(Math.round((target - volAdded) * 100) / 100);
        investigationStage = stage;
    }

    function saveState() {
        if (investigation || investigationId) return;
        CV.state.write({
            a: anSel.value, t: tiSel.value, ca: parseFloat(anConcSlider.value), va: getVa(),
            ct: parseFloat(tiConcSlider.value), ind: indSel.value, T: getTempC(), act: actToggle.checked,
            d: showDerivative, v: Math.round(volAdded * 100) / 100,
        }, { defaults: DEFAULTS });
    }

    function restoreState() {
        const s = CV.state.read(DEFAULTS);
        const setSel = (sel, v) => { if (Array.from(sel.options).some(o => o.value === v)) sel.value = v; };
        setSel(anSel, s.a);
        syncTitrants();
        setSel(tiSel, s.t);
        anConcSlider.value = s.ca; anVolSlider.value = s.va; tiConcSlider.value = s.ct;
        setSel(indSel, s.ind);
        tempSlider.value = s.T;
        actToggle.checked = s.act;
        setDerivative(s.d, true);
        return s.v;
    }

    // ═══════════════════════════════
    // Readouts
    // ═══════════════════════════════

    const pHColor = ph => {
        const P = CV.palette;
        return ph < 4 ? P.textRed : ph < 6 ? P.textOrange : ph < 8 ? P.textGreen : ph < 10 ? P.textBlue : P.textViolet;
    };
    const f2 = x => x.toFixed(2);

    function currentPH() { return dataPoints.length ? dataPoints[dataPoints.length - 1].ph : phAt(0); }

    function updateReadouts() {
        const ph = currentPH();
        lastDetail = detailAt(volAdded);
        const phVal = $('ph-val');
        phVal.textContent = f2(ph);
        phVal.style.color = pHColor(ph);
        $('vol-added').textContent = volAdded.toFixed(2) + ' mL';
        $('ph-needle').style.left = (Math.max(0, Math.min(14, ph)) / 14 * 100) + '%';

        const d = lastDetail;
        const gamma = actToggle.checked ? ' · γ(H⁺) = ' + d.gammaH.toFixed(3) : '';
        $('cond-val').textContent = 'pKw ' + f2(d.pKw) + ' (neutral pH ' + f2(d.pKw / 2) + ') · I = ' +
            CV.fmt.num(d.I, 2) + ' M' + gamma;

        const info = INDICATORS[indSel.value];
        const frac = indicatorFraction(ph);
        $('ind-val').textContent = frac === null
            ? info.name + ': colour follows pH'
            : info.name + ': ' + Math.round(frac * 100) + '% In⁻ (' + (frac < 0.1 ? info.acidName : frac > 0.9 ? info.baseName : info.acidName + '→' + info.baseName) + ')';
    }

    function updateAnalysis() {
        const analyte = getAnalyte(), titrant = getTitrant();
        const strong = analyte.type.startsWith('strong');
        const eqs = eqVolumes();
        const v1 = eqs[0];
        $('eq-point').textContent = eqs.map(v => v.toFixed(1)).join(' / ') + ' mL';
        $('half-eq').textContent = eqs.map(v => (v - v1 / 2).toFixed(1)).join(' / ') + ' mL';

        const acid = analyte.type.endsWith('acid');
        let rxn;
        if (!strong && analyte.pKa.length > 1) rxn = (acid ? 'Polyprotic acid + ' : 'Polyprotic base + ') + (titrant.type.startsWith('strong') ? 'strong ' : '') + (acid ? 'base' : 'acid');
        else if (acid) rxn = strong ? 'Strong Acid + Strong Base' : 'Weak Acid + Strong Base';
        else rxn = strong ? 'Strong Base + Strong Acid' : 'Weak Base + Strong Acid';
        $('rxn-type').textContent = rxn;

        $('eq-ph').textContent = eqs.map(v => f2(phAt(v))).join(' / ');

        const d = detailAt(0);
        const pKas = d.Ka.map(K => -Math.log10(K));
        const sub = ['₁', '₂', '₃'];
        if (strong) {
            $('pka-val').textContent = 'N/A (strong)';
            $('buffer-region').textContent = 'None';
        } else {
            if (analyte === SPECIES.nh3) {
                $('pka-val').textContent = 'pKb = ' + f2(d.pKw - pKas[0]) + ' (pKa NH₄⁺ ' + f2(pKas[0]) + ')';
            } else {
                $('pka-val').textContent = pKas.length === 1 ? 'pKa = ' + f2(pKas[0])
                    : pKas.map((p, i) => 'pKa' + sub[i] + ' ' + f2(p)).join(' · ');
            }
            $('buffer-region').textContent = pKas
                .filter(p => p - 1 < d.pKw && p + 1 > 0)
                .map(p => 'pH ' + Math.max(0, p - 1).toFixed(1) + '–' + Math.min(d.pKw, p + 1).toFixed(1)).join(', ') || 'None';
        }

        const T = getTempC();
        const parts = [actToggle.checked ? 'Davies activity coefficients' : 'Ideal solution (concentrations as activities)', 'at ' + T + ' °C.'];
        if (T !== 25 && !strong && !analyte.dH) parts.push('Ka held at its 25 °C value (no ΔH° data).');
        if (actToggle.checked && d.I > 0.5) parts.push('Ionic strength above 0.5 M: Davies is unreliable here.');
        $('model-note').textContent = parts.join(' ');
        designBuffer();
    }

    // ═══════════════════════════════
    // Canvases
    // ═══════════════════════════════

    let loop = null;
    const flask = CV.canvas.setup('#flask-canvas', { aspect: 300 / 350, touchAction: false, onResize: () => render() });
    const curve = CV.canvas.setup('#ph-canvas', { aspect: 500 / 350, touchAction: false, onResize: () => render() });
    const flaskA11y = CV.canvas.a11y(flask.canvas, { label: 'Erlenmeyer flask under a burette; the solution colour shows the indicator', summaryEl: '#flask-summary' });
    const curveA11y = CV.canvas.a11y(curve.canvas, { label: 'Titration curve of pH against titrant volume', summaryEl: '#curve-summary' });

    loop = CV.canvas.loop(dt => {
        if (dropT > 0) dropT = Math.max(0, dropT - dt);
        drawFlask(); drawCurve();
        return dropT > 0;
    });
    function render() { if (loop) loop.invalidate(); }

    function drawFlask() {
        const ctx = flask.ctx, w = flask.width, h = flask.height, P = CV.palette;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = P.card; ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.scale(w / 300, h / 350);
        const cx = 150, top = 80, neck = 30, bodyTop = 160, bodyBot = 320, bodyW = 120;

        const fillFrac = Math.min(1, (getVa() + volAdded) / (getVa() * 3));
        const solY = bodyBot - (bodyBot - bodyTop) * fillFrac;
        const ph = currentPH();
        if (fillFrac > 0) {
            const half = bodyW * (1 - (bodyBot - solY) / (bodyBot - bodyTop + 20) * 0.7);
            ctx.fillStyle = solutionColor(ph);
            ctx.beginPath();
            ctx.moveTo(cx - bodyW, bodyBot); ctx.lineTo(cx + bodyW, bodyBot);
            ctx.lineTo(cx + half, solY); ctx.lineTo(cx - half, solY);
            ctx.closePath(); ctx.fill();
        }
        ctx.strokeStyle = CV.palette.alpha(P.ink, 0.3); ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - neck, top); ctx.lineTo(cx - neck, bodyTop - 20);
        ctx.lineTo(cx - bodyW, bodyBot); ctx.lineTo(cx + bodyW, bodyBot);
        ctx.lineTo(cx + neck, bodyTop - 20); ctx.lineTo(cx + neck, top);
        ctx.stroke();

        // Burette tip and falling drop
        ctx.fillStyle = CV.palette.alpha(P.ink, 0.14);
        ctx.fillRect(cx - 3, 22, 6, top - 22);
        if (dropT > 0) {
            const y = top + (1 - dropT / 0.45) * (solY - top);
            ctx.beginPath(); ctx.arc(cx, y, 3.5, 0, Math.PI * 2);
            ctx.fillStyle = CV.palette.alpha(P.accent, 0.6); ctx.fill();
        }

        ctx.fillStyle = P.ink; ctx.font = CV.palette.font(14, 600, 'display'); ctx.textAlign = 'center';
        ctx.fillText('Burette', cx, 16);
        ctx.fillStyle = P.muted; ctx.font = CV.palette.font(12, 400);
        ctx.fillText(getAnalyte().name + ' + ' + getTitrant().name, cx, bodyBot + 20);
        ctx.restore();

        const info = INDICATORS[indSel.value], frac = indicatorFraction(ph);
        const colour = frac === null ? 'coloured by pH' : Math.round(frac * 100) + '% in the ' + info.baseName + ' In⁻ form';
        flaskA11y.update('Flask: ' + getVa() + ' mL ' + getAnalyte().name + ' with ' + volAdded.toFixed(2) + ' mL ' +
            getTitrant().name + ' added. ' + info.name + ' is ' + colour + ' at pH ' + f2(ph) + '.');
    }

    function drawCurve() {
        const ctx = curve.ctx, w = curve.width, h = curve.height, P = CV.palette;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = P.card; ctx.fillRect(0, 0, w, h);
        const box = { x: 52, y: 22, w: Math.max(10, w - 52 - 14), h: Math.max(10, h - 22 - 46) };
        const maxV = maxVolume();
        const deriv = showDerivative ? derivativePoints() : null;
        const pKw = lastDetail ? lastDetail.pKw : 14;
        let yMax = 14;
        if (deriv) yMax = Math.max(1, ...deriv.map(p => p[1])) * 1.1;
        const map = CV.chart.axes(ctx, box, {
            xRange: [0, maxV], yRange: [0, yMax],
            xLabel: 'Volume of titrant (mL)', yLabel: deriv ? '|d(pH)/dV| (per mL)' : 'pH',
            ticks: deriv ? { x: 6, y: 5 } : { x: 6, y: [0, 2, 4, 6, 8, 10, 12, 14] },
        });

        if (!deriv) {
            // Indicator colour-change band and neutral line
            const info = INDICATORS[indSel.value];
            if (info.pKIn !== undefined) {
                ctx.fillStyle = CV.palette.alpha(P.dataViolet, 0.08);
                ctx.fillRect(box.x, map.y(info.high), box.w, map.y(info.low) - map.y(info.high));
            }
            const yN = map.y(pKw / 2);
            ctx.save();
            ctx.strokeStyle = CV.palette.alpha(P.dataGreen, 0.5); ctx.setLineDash([2, 3]);
            ctx.beginPath(); ctx.moveTo(box.x, yN); ctx.lineTo(box.x + box.w, yN); ctx.stroke();
            ctx.restore();
        }

        if (!investigation && !masked) {
            ctx.save();
            ctx.strokeStyle = CV.palette.alpha(P.dataAmber, 0.6); ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
            ctx.fillStyle = P.textAmber; ctx.font = CV.palette.font(11, 600); ctx.textAlign = 'center';
            const eqs = eqVolumes();
            eqs.forEach((v, i) => {
                if (v > maxV) return;
                const x = map.x(v);
                ctx.beginPath(); ctx.moveTo(x, box.y); ctx.lineTo(x, box.y + box.h); ctx.stroke();
                ctx.fillText(eqs.length > 1 ? 'Eq ' + (i + 1) : 'Eq. pt', x, box.y - 6);
            });
            ctx.restore();
        }

        if (dataPoints.length > 1) {
            if (deriv) {
                CV.chart.line(ctx, map, deriv, { color: P.dataViolet, width: 2 });
            } else {
                CV.chart.line(ctx, map, dataPoints.map(p => [p.v, p.ph]), { color: P.accent, width: 2.5 });
                const last = dataPoints[dataPoints.length - 1];
                ctx.beginPath(); ctx.arc(map.x(last.v), map.y(last.ph), 4, 0, Math.PI * 2);
                ctx.fillStyle = P.dataAmber; ctx.fill(); ctx.strokeStyle = P.card; ctx.lineWidth = 2; ctx.stroke();
            }
        } else {
            CV.chart.placeholder(ctx, box, 'Add titrant to draw the curve');
        }
        curveA11y.update(curveSummary(deriv));
    }

    function curveSummary(deriv) {
        const n = dataPoints.length;
        if (n < 2) return 'No titrant added yet. Starting pH ' + f2(currentPH()) + '.';
        let text = (deriv ? 'Derivative plot' : 'pH curve') + ' with ' + n + ' points from 0 to ' + volAdded.toFixed(2) +
            ' mL; current pH ' + f2(currentPH()) + '.';
        const peaks = derivativePeaks();
        if (peaks.length) text += ' Steepest rise at ' + peaks.map(p => p.v.toFixed(2) + ' mL').join(', ') + '.';
        if (!investigation && !masked) text += ' Equivalence at ' + eqVolumes().map(v => v.toFixed(1)).join(', ') + ' mL.';
        return text;
    }

    function setDerivative(on, silent) {
        showDerivative = !!on;
        derivBtn.setAttribute('aria-pressed', String(showDerivative));
        $('curve-title').textContent = showDerivative ? 'Derivative |d(pH)/dV|' : 'pH curve';
        if (!silent) { render(); saveState(); emit('change'); }
    }

    // ═══════════════════════════════
    // Buffer designer
    // ═══════════════════════════════

    const bdPair = $('bd-pair'), bdPH = $('bd-ph'), bdConc = $('bd-conc'), bdVol = $('bd-vol'), bdOut = $('bd-out');
    for (const [key, sp] of Object.entries(SPECIES)) {
        if (!sp.pKa || sp.designer === false) continue;
        sp.pKa.forEach((p, i) => {
            const opt = document.createElement('option');
            opt.value = key + ':' + (i + 1);
            opt.textContent = sp.forms[i] + ' / ' + sp.forms[i + 1] + ' (pKa ' + f2(p) + ')';
            bdPair.append(opt);
        });
    }
    bdPair.value = 'acetic:1';

    /** Henderson–Hasselbalch recipe for a conjugate pair, plus the exact pH of that mixture. */
    function bufferRecipe(key, k, pH, Ctot, conds) {
        const sp = SPECIES[key];
        const cond = conds || conditions();
        const opposite = sp.type.endsWith('acid') ? SPECIES.naoh : SPECIES['hcl-t'];
        const d = calcPH(0, Object.assign({}, cond, { analyte: sp, titrant: opposite, mix: { C: 1e-6 }, detail: true }));
        const pKa = -Math.log10(d.Ka[k - 1]);
        const ratio = 10 ** (pH - pKa); // [base form]/[acid form]
        const cAcid = Ctot / (1 + ratio), cBase = Ctot * ratio / (1 + ratio);
        const zA = (sp.z0 || 0) - (k - 1), zB = zA - 1;
        // Spectator counter-ions of the two salts: Na⁺ for anions, Cl⁻ for cations.
        const Na = cAcid * Math.max(0, -zA) + cBase * Math.max(0, -zB);
        const Cl = cAcid * Math.max(0, zA) + cBase * Math.max(0, zB);
        const exact = calcPH(0, Object.assign({}, cond, { analyte: sp, titrant: opposite, mix: { C: Ctot, Na, Cl } }));
        return { sp, pKa, ratio, cAcid, cBase, exact, acidForm: sp.forms[k - 1], baseForm: sp.forms[k], zA, zB };
    }

    function saltLabel(form, z) {
        if (z < 0) return form + ' (as Na⁺ salt)';
        if (z > 0) return form + ' (as Cl⁻ salt)';
        return form;
    }

    function designBuffer() {
        const [key, kStr] = bdPair.value.split(':');
        const pH = parseFloat(bdPH.value), Ctot = parseFloat(bdConc.value), V = parseFloat(bdVol.value);
        bdOut.replaceChildren();
        if (!SPECIES[key] || !isFinite(pH) || !(Ctot > 0) || !(V > 0)) {
            bdOut.textContent = 'Enter a target pH, a total concentration and a volume.';
            return null;
        }
        const r = bufferRecipe(key, +kStr, pH, Ctot);
        const mmol = c => CV.fmt.num(c * V, 3) + ' mmol';
        const rows = [
            ['Ratio ' + r.baseForm + ' : ' + r.acidForm, CV.fmt.num(r.ratio, 3) + ' : 1'],
            [saltLabel(r.acidForm, r.zA), mmol(r.cAcid)],
            [saltLabel(r.baseForm, r.zB), mmol(r.cBase)],
            ['Henderson–Hasselbalch', 'pH ' + f2(pH)],
            ['Exact charge balance', 'pH ' + f2(r.exact)],
        ];
        const dl = document.createElement('dl');
        for (const [k, v] of rows) {
            const dt = document.createElement('dt'); dt.textContent = k;
            const dd = document.createElement('dd'); dd.textContent = v;
            dl.append(dt, dd);
        }
        bdOut.append(dl);
        const note = document.createElement('p');
        note.className = 'bd-note';
        const diff = r.exact - pH;
        const msgs = [];
        if (Math.abs(pH - r.pKa) > 1) msgs.push('Target is more than 1 unit from pKa ' + f2(r.pKa) + ': little buffer capacity.');
        msgs.push(Math.abs(diff) < 0.02
            ? 'Henderson–Hasselbalch holds to within 0.02.'
            : 'Exact pH differs by ' + (diff > 0 ? '+' : '') + f2(diff) + ' (' + (actToggle.checked ? 'activity, ' : '') + 'water and neighbouring equilibria).');
        note.textContent = msgs.join(' ');
        bdOut.append(note);
        return r;
    }
    [bdPair, bdPH, bdConc, bdVol].forEach(el => el.addEventListener('input', designBuffer));

    // ═══════════════════════════════
    // Investigation (unknown acid)
    // ═══════════════════════════════

    function setMasked(on) {
        masked = !!on;
        for (const id of ['eq-point', 'half-eq', 'eq-ph']) {
            $(id).closest('.readout, .info-card').hidden = masked;
        }
        anConcSlider.hidden = masked;
        $('analyte-conc-val').textContent = masked ? 'Unknown' : CV.fmt.num(getCa(), 3) + ' M';
        render();
    }

    function lockSetup(on) {
        for (const control of [anSel, tiSel, anConcSlider, anVolSlider, tiConcSlider, tempSlider, actToggle]) {
            control.disabled = !!on;
        }
    }

    function setupInvestigation() {
        $('unknown-acid').hidden = false;
        $('open-investigation').hidden = true;
        customCa = unknownConcentration;
        lockSetup(true);
        setMasked(true);

        const predictionForm = $('prediction-form');
        const measurementForm = $('measurement-form');
        const calculationForm = $('calculation-form');
        const feedback = $('investigation-feedback');
        const additions = document.querySelectorAll('.flask-controls button');
        const resetButton = $('btn-reset');
        const prediction = $('predicted-volume');
        const measurement = $('measured-volume');
        const result = $('calculated-concentration');
        const relationship = $('mole-relationship');
        const setEnabled = (form, enabled) => {
            for (const control of form.elements) control.disabled = !enabled;
        };
        for (const button of additions) button.disabled = true;
        resetButton.disabled = true;
        predictionForm.addEventListener('submit', event => {
            event.preventDefault();
            investigationStage = 1;
            setEnabled(predictionForm, false);
            setEnabled(measurementForm, true);
            for (const button of additions) button.disabled = false;
            resetButton.disabled = false;
            feedback.textContent = `Prediction recorded at ${prediction.value} mL. Add NaOH below and record your equivalence volume.`;
            additions[0].focus();
        });
        measurementForm.addEventListener('submit', event => {
            event.preventDefault();
            const equivalence = getCa() * getVa() / getCt();
            if (volAdded + 1e-8 < equivalence) {
                feedback.textContent = 'Continue the titration. You have yet to reach the steep jump near pH 7.';
                return;
            }
            if (Math.abs(measurement.valueAsNumber - equivalence) > 0.051) {
                feedback.textContent = 'Check the volume at pH 7.00. If you passed it, reset and use smaller additions near the jump.';
                return;
            }
            investigationStage = 2;
            setEnabled(measurementForm, false);
            setEnabled(calculationForm, true);
            for (const button of additions) button.disabled = true;
            resetButton.disabled = true;
            feedback.textContent = `You measured ${measurement.value} mL. Use that volume to calculate the moles of NaOH delivered.`;
            relationship.focus();
        });
        calculationForm.addEventListener('submit', event => {
            event.preventDefault();
            if (relationship.value !== 'equal') {
                feedback.textContent = 'Check the balanced equation. One mole of HCl reacts with one mole of NaOH.';
            } else if (Math.abs(result.valueAsNumber - getCa()) > 0.0011) {
                feedback.textContent = 'Multiply 0.100 M by the measured NaOH volume in litres for moles. Divide those moles by 0.02500 L.';
            } else {
                feedback.textContent = `Correct. The acid is ${getCa().toFixed(3)} M. The NaOH delivered ${(getCa() * getVa() / 1000).toFixed(5)} mol, equal to the HCl in 25.00 mL.`;
                CV.progress.record('titration/unknown-acid', 1);
            }
        });
    }

    // ═══════════════════════════════
    // Host adapter for investigations (window.ChemVerseHost)
    // ═══════════════════════════════

    const listeners = {};
    function emit(evt, data) {
        for (const name of [evt, evt === 'change' ? null : 'change']) {
            if (!name) continue;
            for (const cb of listeners[name] || []) {
                try { cb(data === undefined ? evt : data); } catch (err) { console.error(err); }
            }
        }
    }

    function pKasNow() { return (lastDetail || detailAt(0)).Ka.map(K => -Math.log10(K)); }

    const HOST_GET = {
        pH: () => currentPH(),
        volume: () => volAdded,
        analyte: () => anSel.value,
        titrant: () => tiSel.value,
        analyteConc: () => getCa(),
        analyteVolume: () => getVa(),
        titrantConc: () => getCt(),
        temperature: () => getTempC(),
        activity: () => actToggle.checked,
        indicator: () => indSel.value,
        indicatorFraction: () => indicatorFraction(currentPH()),
        derivative: () => showDerivative,
        equivalenceVolumes: () => eqVolumes(),
        equivalenceVolume: () => eqVolumes()[0],
        halfEquivalenceVolume: () => eqVolumes()[0] / 2,
        pKa: () => pKasNow(),
        pKw: () => (lastDetail || detailAt(0)).pKw,
        ionicStrength: () => (lastDetail || detailAt(volAdded)).I,
        derivativePeaks: () => derivativePeaks().map(p => p.v),
        dataPoints: () => dataPoints.map(p => ({ v: p.v, pH: p.ph })),
        masked: () => masked,
        pHAt: () => (v => phAt(v)),
        buffer: () => designBuffer(),
    };

    const HOST_SET = {
        analyte: v => { if (SPECIES[v] && Array.from(anSel.options).some(o => o.value === v)) { anSel.value = v; updateTitrants(); } },
        titrant: v => { if (Array.from(tiSel.options).some(o => o.value === v)) { tiSel.value = v; reset(); } },
        analyteConc: v => { customCa = v === null ? null : +v; reset(); },
        analyteVolume: v => { anVolSlider.value = v; reset(); },
        titrantConc: v => { tiConcSlider.value = Math.log10(+v); reset(); },
        temperature: v => { tempSlider.value = v; updateAnalysis(); reset(); },
        activity: v => { actToggle.checked = !!v; reset(); },
        indicator: v => { indSel.value = v; updateReadouts(); render(); saveState(); emit('change'); },
        derivative: v => setDerivative(v),
        volume: v => titrateTo(+v),
        add: v => { const s = investigationStage; investigationStage = 1; addTitrant(+v); investigationStage = s; },
        reset: () => reset(),
        mask: v => setMasked(v),
        lock: v => lockSetup(v),
    };

    window.ChemVerseHost = {
        tool: 'titration',
        get(name) { const f = HOST_GET[name]; return f ? f() : undefined; },
        set(name, value) {
            const f = HOST_SET[name];
            if (!f) return false;
            f(value);
            return true;
        },
        on(evt, cb) {
            (listeners[evt] = listeners[evt] || []).push(cb);
            return () => { listeners[evt] = listeners[evt].filter(x => x !== cb); };
        },
        names() { return { get: Object.keys(HOST_GET), set: Object.keys(HOST_SET) }; },
    };

    // ═══════════════════════════════
    // Wiring
    // ═══════════════════════════════

    anSel.addEventListener('input', updateTitrants);
    [tiSel, anConcSlider, anVolSlider, tiConcSlider, tempSlider, actToggle].forEach(el => el.addEventListener('input', () => {
        if (el === anConcSlider) customCa = null;
        reset();
    }));
    indSel.addEventListener('input', () => { updateReadouts(); render(); saveState(); emit('change'); });
    derivBtn.addEventListener('click', () => setDerivative(!showDerivative));
    $('btn-reset').addEventListener('click', reset);
    $('btn-add-drop').addEventListener('click', () => addTitrant(STEP));
    $('btn-add-01').addEventListener('click', () => addTitrant(0.1));
    $('btn-add-1').addEventListener('click', () => addTitrant(1));
    $('btn-add-5').addEventListener('click', () => addTitrant(5));

    const enabled = id => !$(id).disabled;
    CV.shortcuts.register('d', 'Add one drop (0.05 mL)', () => { if (enabled('btn-add-drop')) addTitrant(STEP); });
    CV.shortcuts.register('.', 'Add 0.1 mL', () => { if (enabled('btn-add-01')) addTitrant(0.1); });
    CV.shortcuts.register('1', 'Add 1 mL', () => { if (enabled('btn-add-1')) addTitrant(1); });
    CV.shortcuts.register('5', 'Add 5 mL', () => { if (enabled('btn-add-5')) addTitrant(5); });
    CV.shortcuts.register('g', 'Toggle the d(pH)/dV derivative plot', () => setDerivative(!showDerivative));
    CV.shortcuts.register('r', 'Reset the titration', () => { if (enabled('btn-reset')) reset(); });

    // ─── Init ───
    let restoreVolume = 0;
    if (investigation) setupInvestigation();
    else restoreVolume = restoreState();
    syncTitrants();
    reset();
    if (restoreVolume > 0) titrateTo(restoreVolume);

    // ─── Explain Mode Hooks ───
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#ph-canvas', 'Titration Curve', 'Shows the change in pH as titrant is added.<br>The steepest part of the curve marks each equivalence point. The shaded band is the indicator’s colour-change range.');
        ChemExplain.register('#flask-canvas', 'Erlenmeyer Flask', 'Contains the <b>analyte</b> and an indicator. Its colour blends from the HIn form to the In⁻ form as <span class="tt-formula">[In⁻]/[HIn] = 10^(pH − pKIn)</span> rises.');
        ChemExplain.register('#eq-card', 'Equivalence Point', 'Where the added titrant is stoichiometrically equal to the analyte (one point per acidic proton).<br>pH = neutral for strong–strong, above it for weak acid–strong base, below it for weak base–strong acid.');
        ChemExplain.register('#buffer-card', 'Buffer Region', 'A region where the solution resists changes in pH, about one unit either side of each pKa.<br><span class="tt-formula">pH = pKa + log([A⁻]/[HA])</span>');
        ChemExplain.register('#btn-derivative', 'Derivative plot', 'Plots |d(pH)/dV| from neighbouring drops. Each peak is an end point, which is easier to read than the middle of a steep jump.');
        ChemExplain.register('#cond-card', 'Temperature and ionic strength', 'Kw rises with temperature (pKw ≈ 14.94 at 0 °C, 13.27 at 50 °C), so neutral pH is pKw/2, not always 7. Ka values shift by van ’t Hoff: <span class="tt-formula">ln K₂/K₁ = −ΔH°/R (1/T₂ − 1/T₁)</span>');
        ChemExplain.register('label[for="activity-toggle"]', 'Activity coefficients', 'The Davies equation estimates how ions screen one another: <span class="tt-formula">log γ = −0.509 z² (√I/(1+√I) − 0.3 I)</span>. pH is then −log a(H⁺) = −log γ[H⁺].');
        ChemExplain.register('#buffer-designer', 'Buffer designer', 'Henderson–Hasselbalch gives the base:acid ratio for a target pH. The exact check solves the full charge balance, which matters for dilute buffers or pKa values near 2 or 12.');
    }
})();

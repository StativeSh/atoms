// ChemVerse — pH Titration Simulator
(function () {
    'use strict';

    // Acid/base data: Ka or Kb for weak species
    const SPECIES = {
        'hcl': { name: 'HCl', type: 'strong-acid', Ka: 1e7 },
        'acetic': { name: 'CH₃COOH', type: 'weak-acid', Ka: 1.8e-5, pKa: 4.74 },
        'naoh-a': { name: 'NaOH', type: 'strong-base', Kb: 1e7 },
        'nh3': { name: 'NH₃', type: 'weak-base', Kb: 1.8e-5, pKb: 4.74 },
        'naoh': { name: 'NaOH', type: 'strong-base', Kb: 1e7 },
        'hcl-t': { name: 'HCl', type: 'strong-acid', Ka: 1e7 }
    };

    const INDICATORS = {
        'phenolphthalein': { low: 8.2, high: 10.0, colorBelow: 'rgba(29,29,31,0.05)', colorAbove: 'rgba(255,20,147,0.5)', transition: 'rgba(255,130,195,0.4)' },
        'methyl-orange': { low: 3.1, high: 4.4, colorBelow: 'rgba(255,50,50,0.5)', colorAbove: 'rgba(255,200,0,0.5)', transition: 'rgba(255,125,20,0.5)' },
        'bromothymol': { low: 6.0, high: 7.6, colorBelow: 'rgba(255,200,0,0.5)', colorAbove: 'rgba(0,100,255,0.5)', transition: 'rgba(45,170,85,0.5)' },
        'universal': { low: 0, high: 14, colorBelow: '', colorAbove: '' }
    };

    const investigation = new URLSearchParams(location.search).get('investigation') === 'unknown-acid';
    const unknownConcentration = 0.080;
    let investigationStage = 0;
    let dataPoints = [], volAdded = 0;
    const flaskCanvas = document.getElementById('flask-canvas'), fctx = flaskCanvas.getContext('2d');
    const phCanvas = document.getElementById('ph-canvas'), pctx = phCanvas.getContext('2d');

    // ─── Controls ───
    const anSel = document.getElementById('analyte-select');
    const tiSel = document.getElementById('titrant-select');
    const anConcSlider = document.getElementById('analyte-conc');
    const anVolSlider = document.getElementById('analyte-vol');
    const tiConcSlider = document.getElementById('titrant-conc');
    const indSel = document.getElementById('indicator-select');

    const titrantOptions = Array.from(tiSel.options);
    function updateTitrants() {
        const acidAnalyte = getAnalyte().type.endsWith('acid');
        tiSel.replaceChildren(...titrantOptions.filter(option =>
            SPECIES[option.value].type.endsWith(acidAnalyte ? 'base' : 'acid')));
        reset();
    }
    anSel.addEventListener('input', updateTitrants);
    [tiSel, anConcSlider, anVolSlider, tiConcSlider].forEach(el => el.addEventListener('input', reset));
    indSel.addEventListener('input', drawFlask);
    document.getElementById('btn-reset').addEventListener('click', reset);
    document.getElementById('btn-add-drop').addEventListener('click', () => addTitrant(0.05));
    document.getElementById('btn-add-01').addEventListener('click', () => addTitrant(0.1));
    document.getElementById('btn-add-1').addEventListener('click', () => addTitrant(1));
    document.getElementById('btn-add-5').addEventListener('click', () => addTitrant(5));

    function getAnalyte() { return SPECIES[anSel.value]; }
    function getTitrant() { return SPECIES[tiSel.value]; }
    function getCa() { return investigation ? unknownConcentration : Math.pow(10, parseFloat(anConcSlider.value)); }
    function getVa() { return parseFloat(anVolSlider.value); }
    function getCt() { return Math.pow(10, parseFloat(tiConcSlider.value)); }

    function reset() {
        volAdded = 0; dataPoints = [{ v: 0, ph: calcPH(0) }];
        document.getElementById('analyte-conc-val').textContent = investigation ? 'Unknown' : getCa().toFixed(3) + ' M';
        document.getElementById('analyte-vol-val').textContent = getVa() + ' mL';
        document.getElementById('titrant-conc-val').textContent = getCt().toFixed(3) + ' M';
        updateAnalysis(); updatePH(); drawFlask(); drawCurve();
    }

    // ─── pH Calculation ───
    function calcPH(vt) {
        const analyte = getAnalyte(), titrant = getTitrant();
        const acidAnalyte = analyte.type.endsWith('acid');
        if (!titrant || !titrant.type.endsWith(acidAnalyte ? 'base' : 'acid')) {
            throw new Error('Titration requires an acid and a base');
        }
        const volume = getVa() + vt;
        const totalAnalyte = getCa() * getVa() / volume;
        const counterion = getCt() * vt / volume;
        const weak = analyte.type.startsWith('weak');
        const equilibriumConstant = acidAnalyte ? analyte.Ka : analyte.Kb;
        const kw = 1e-14; // Ideal solution at 25 °C.

        // Solve charge balance in log concentration. For a base analyte, the
        // same equation solves for hydroxide instead of hydronium.
        let low = -16, high = 1;
        for (let i = 0; i < 52; i++) {
            const mid = (low + high) / 2;
            const freeIon = 10 ** mid;
            const analyteIon = weak
                ? totalAnalyte * equilibriumConstant / (equilibriumConstant + freeIon)
                : totalAnalyte;
            if (freeIon + counterion > kw / freeIon + analyteIon) high = mid;
            else low = mid;
        }
        const pIon = -(low + high) / 2;
        return acidAnalyte ? pIon : 14 - pIon;
    }

    function plotLimit() {
        return Math.max(10, Math.ceil(1.5 * getCa() * getVa() / getCt() / 5) * 5);
    }

    function addTitrant(vol) {
        if (investigation && investigationStage !== 1) return;
        const maxVol = plotLimit();
        const steps = Math.round(vol / 0.05);
        for (let i = 0; i < steps && volAdded < maxVol; i++) {
            volAdded = Math.min(Math.round(volAdded * 100 + 5) / 100, maxVol);
            dataPoints.push({ v: volAdded, ph: calcPH(volAdded) });
        }
        updatePH(); drawFlask(); drawCurve();
    }

    function updatePH() {
        const ph = dataPoints.length > 0 ? dataPoints[dataPoints.length - 1].ph : calcPH(0);
        document.getElementById('ph-val').textContent = ph.toFixed(2);
        document.getElementById('vol-added').textContent = volAdded.toFixed(2) + ' mL';
        // pH needle
        const needle = document.getElementById('ph-needle');
        needle.style.left = (ph / 14 * 100) + '%';
        // Color
        const phVal = document.getElementById('ph-val');
        phVal.style.color = ph < 4 ? '#BF1F2C' : ph < 6 ? '#A84D00' : ph < 8 ? '#17784A' : ph < 10 ? '#2F5BEA' : '#6A3FC4';
    }

    function updateAnalysis() {
        const Ca = getCa(), Va = getVa(), Ct = getCt(), analyte = getAnalyte(), titrant = getTitrant();
        const eqVol = Ca * Va / Ct;
        document.getElementById('eq-point').textContent = eqVol.toFixed(1) + ' mL';
        document.getElementById('half-eq').textContent = (eqVol / 2).toFixed(1) + ' mL';

        const isAB = analyte.type.includes('acid') && titrant.type.includes('base');
        document.getElementById('rxn-type').textContent = isAB ?
            (analyte.type === 'strong-acid' ? 'Strong Acid + Strong Base' : 'Weak Acid + Strong Base') :
            (analyte.type === 'strong-base' ? 'Strong Base + Strong Acid' : 'Weak Base + Strong Acid');

        const eqPH = calcPH(eqVol);
        document.getElementById('eq-ph').textContent = eqPH.toFixed(2);
        document.getElementById('pka-val').textContent = analyte.pKa ? 'pKa = ' + analyte.pKa : analyte.pKb ? 'pKb = ' + analyte.pKb : 'N/A (strong)';
        document.getElementById('buffer-region').textContent = analyte.pKa ? `pH ${(analyte.pKa - 1).toFixed(1)}–${(+analyte.pKa + 1).toFixed(1)}` :
            analyte.pKb ? `pH ${(14 - analyte.pKb - 1).toFixed(1)}–${(14 - +analyte.pKb + 1).toFixed(1)}` : 'None';
    }

    // ═══════════════════════════════
    // Flask Drawing
    // ═══════════════════════════════
    function drawFlask() {
        const w = flaskCanvas.width, h = flaskCanvas.height;
        fctx.clearRect(0, 0, w, h);
        fctx.fillStyle = '#FFFFFF'; fctx.fillRect(0, 0, w, h);

        // Erlenmeyer flask shape
        const cx = w / 2, top = 80, neck = 30, bodyTop = 160, bodyBot = h - 30, bodyW = 120;
        fctx.strokeStyle = 'rgba(29,29,31,0.30)'; fctx.lineWidth = 2;
        fctx.beginPath();
        fctx.moveTo(cx - neck, top); fctx.lineTo(cx - neck, bodyTop - 20);
        fctx.lineTo(cx - bodyW, bodyBot); fctx.lineTo(cx + bodyW, bodyBot);
        fctx.lineTo(cx + neck, bodyTop - 20); fctx.lineTo(cx + neck, top);
        fctx.stroke();

        // Solution level
        const fillFrac = Math.min(1, (getVa() + volAdded) / (getVa() * 3));
        const solH = (bodyBot - bodyTop) * fillFrac;
        const solY = bodyBot - solH;
        const solColor = getSolutionColor();

        if (fillFrac > 0) {
            const leW = bodyW * (1 - (bodyBot - solY) / (bodyBot - bodyTop + 20) * 0.7);
            const riW = leW;
            fctx.fillStyle = solColor;
            fctx.beginPath();
            fctx.moveTo(cx - bodyW, bodyBot);
            fctx.lineTo(cx + bodyW, bodyBot);
            fctx.lineTo(cx + leW, solY);
            fctx.lineTo(cx - riW, solY);
            fctx.closePath(); fctx.fill();
        }

        // Burette tip
        fctx.fillStyle = 'rgba(29,29,31,0.14)';
        fctx.fillRect(cx - 3, 10, 6, top - 10);

        // Drops
        if (volAdded > 0) {
            const dropY = top + 10 + (Date.now() / 40 % 40);
            fctx.beginPath(); fctx.arc(cx, dropY, 3, 0, Math.PI * 2);
            fctx.fillStyle = '#2F5BEA88'; fctx.fill();
        }

        // Labels
        fctx.fillStyle = '#1D1D1F'; fctx.font = '600 14px "Inter Tight", Inter, sans-serif'; fctx.textAlign = 'center';
        fctx.fillText('Burette', cx, 16);
        fctx.fillStyle = '#6E6E73'; fctx.font = '400 12px Inter, sans-serif';
        fctx.fillText(getAnalyte().name, cx, bodyBot + 18);
    }

    function getSolutionColor() {
        const ph = dataPoints.length > 0 ? dataPoints[dataPoints.length - 1].ph : calcPH(0);
        const ind = indSel.value;
        if (ind === 'universal') {
            const hue = (ph / 14) * 270;
            return `hsla(${hue}, 70%, 50%, 0.5)`;
        }
        const info = INDICATORS[ind];
        if (ph < info.low) return info.colorBelow;
        if (ph > info.high) return info.colorAbove;
        return info.transition;
    }

    // ═══════════════════════════════
    // pH Curve Drawing
    // ═══════════════════════════════
    function drawCurve() {
        const w = phCanvas.width, h = phCanvas.height;
        pctx.clearRect(0, 0, w, h);
        pctx.fillStyle = '#FFFFFF'; pctx.fillRect(0, 0, w, h);

        const pad = { l: 45, r: 15, t: 20, b: 35 };
        const gw = w - pad.l - pad.r, gh = h - pad.t - pad.b;
        const maxV = investigation ? 35 : plotLimit();
        const tick = Math.max(5, Math.ceil(maxV / 50) * 5);

        // Grid
        pctx.strokeStyle = 'rgba(29,29,31,0.06)'; pctx.lineWidth = 1;
        for (let p = 0; p <= 14; p += 2) {
            const y = pad.t + gh - (p / 14) * gh;
            pctx.beginPath(); pctx.moveTo(pad.l, y); pctx.lineTo(w - pad.r, y); pctx.stroke();
            pctx.fillStyle = '#6E6E73'; pctx.font = '400 12px Inter, sans-serif'; pctx.textAlign = 'right';
            pctx.fillText(p, pad.l - 5, y + 3);
        }
        for (let v = 0; v <= maxV; v += tick) {
            const x = pad.l + (v / maxV) * gw;
            pctx.beginPath(); pctx.moveTo(x, pad.t); pctx.lineTo(x, h - pad.b); pctx.stroke();
            { pctx.fillStyle = '#6E6E73'; pctx.font = '400 12px Inter, sans-serif'; pctx.textAlign = 'center'; pctx.fillText(v, x, h - pad.b + 12); }
        }

        // Axes
        pctx.strokeStyle = 'rgba(29,29,31,0.30)'; pctx.lineWidth = 1;
        pctx.beginPath(); pctx.moveTo(pad.l, pad.t); pctx.lineTo(pad.l, h - pad.b); pctx.lineTo(w - pad.r, h - pad.b); pctx.stroke();

        // Labels
        pctx.fillStyle = '#515154'; pctx.font = '500 13px Inter, sans-serif'; pctx.textAlign = 'center';
        pctx.fillText('Volume of Titrant (mL)', w / 2, h - 4);
        pctx.save(); pctx.translate(12, h / 2); pctx.rotate(-Math.PI / 2); pctx.fillText('pH', 0, 0); pctx.restore();

        // Equivalence point line
        if (!investigation) {
            const eqVol = getCa() * getVa() / getCt();
            const eqX = pad.l + (eqVol / maxV) * gw;
            pctx.strokeStyle = 'rgba(201,138,0,0.55)'; pctx.setLineDash([4, 4]); pctx.lineWidth = 1;
            pctx.beginPath(); pctx.moveTo(eqX, pad.t); pctx.lineTo(eqX, h - pad.b); pctx.stroke();
            pctx.setLineDash([]); pctx.fillStyle = '#9A6A00'; pctx.font = '500 12px Inter, sans-serif';
            pctx.fillText('Eq.Pt', eqX, pad.t - 5);

        }

        // pH=7 line
        const y7 = pad.t + gh - (7 / 14) * gh;
        pctx.strokeStyle = 'rgba(30,158,90,0.40)'; pctx.setLineDash([2, 3]);
        pctx.beginPath(); pctx.moveTo(pad.l, y7); pctx.lineTo(w - pad.r, y7); pctx.stroke();
        pctx.setLineDash([]);

        // Plot data
        if (dataPoints.length > 1) {
            pctx.beginPath();
            dataPoints.forEach((dp, i) => {
                const x = pad.l + (dp.v / maxV) * gw;
                const y = pad.t + gh - (dp.ph / 14) * gh;
                if (i === 0) pctx.moveTo(x, y); else pctx.lineTo(x, y);
            });
            pctx.strokeStyle = '#2F5BEA'; pctx.lineWidth = 2.5; pctx.stroke();

            // Current point
            const last = dataPoints[dataPoints.length - 1];
            const lx = pad.l + (last.v / maxV) * gw;
            const ly = pad.t + gh - (last.ph / 14) * gh;
            pctx.beginPath(); pctx.arc(lx, ly, 4, 0, Math.PI * 2);
            pctx.fillStyle = '#E8A400'; pctx.fill(); pctx.strokeStyle = '#FFFFFF'; pctx.lineWidth = 2; pctx.stroke();
        }
    }

    function setupInvestigation() {
        document.getElementById('unknown-acid').hidden = false;
        document.getElementById('open-investigation').hidden = true;
        for (const control of [anSel, tiSel, anConcSlider, anVolSlider, tiConcSlider]) {
            control.disabled = true;
        }
        anConcSlider.hidden = true;
        for (const id of ['eq-point', 'half-eq', 'eq-ph']) {
            document.getElementById(id).closest('.readout, .info-card').hidden = true;
        }

        const predictionForm = document.getElementById('prediction-form');
        const measurementForm = document.getElementById('measurement-form');
        const calculationForm = document.getElementById('calculation-form');
        const feedback = document.getElementById('investigation-feedback');
        const additions = document.querySelectorAll('.flask-controls button');
        const resetButton = document.getElementById('btn-reset');
        const prediction = document.getElementById('predicted-volume');
        const measurement = document.getElementById('measured-volume');
        const result = document.getElementById('calculated-concentration');
        const relationship = document.getElementById('mole-relationship');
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
            }
        });
    }

    // ─── Init ───
    if (investigation) setupInvestigation();
    updateTitrants();
})();

    // ─── Explain Mode Hooks ───
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#ph-canvas', 'Titration Curve', 'Shows the change in pH as titrant is added.<br>The steepest part of the curve represents rapid pH change near the equivalence point.');
        ChemExplain.register('#flask-canvas', 'Erlenmeyer Flask', 'Contains the <b>Analyte</b> (solution of unknown concentration) and an indicator that changes color at a specific pH range.');
        ChemExplain.register('.tit-info .info-card:nth-child(3)', 'Equivalence Point', 'The point where the amount of added titrant is stoichiometrically equal to the amount of analyte.<br>pH = 7 for strong-strong, >7 for weak acid-strong base, <7 for strong acid-weak base.');
        ChemExplain.register('.tit-info .info-card:nth-child(4)', 'Buffer Region', 'A region where the solution resists changes in pH, occurring before the equivalence point in weak acid/base titrations.<br><span class="tt-formula">pH = pKa + log([A-]/[HA])</span>');
    }

// ============================================
//  ChemVerse — Electrochemistry Cell Builder
//  Galvanic/electrolytic cells: Nernst equation, E°(T), K, ΔS°,
//  concentration cells, pH-dependent couples and Faraday electrolysis.
// ============================================
/* global ChemInvestigate */

(function () {
    'use strict';

    const CV = window.ChemVerse;
    const pal = CV.palette;
    const R = 8.314462618;      // J/(mol·K)
    const F = 96485.33212;      // C/mol
    const T_REF = 298.15;       // K, temperature of the tabulated E° and S°
    const P_STD = 1e5;          // Pa (1 bar)

    // ─── Standard molar entropies S° (J K⁻¹ mol⁻¹, 298.15 K) ───
    // CODATA Key Values (Cox, Wagman & Medvedev 1989) where available, else
    // the NBS tables (Wagman et al. 1982). Used only to derive dE°/dT.
    const S0 = {
        'H₂': 130.68, 'H⁺': 0, 'O₂': 205.152, 'H₂O': 69.95,
        Li: 29.12, 'Li⁺': 13.4, K: 64.68, 'K⁺': 102.5, Ca: 41.59, 'Ca²⁺': -56.2,
        Na: 51.30, 'Na⁺': 58.45, Mg: 32.67, 'Mg²⁺': -137, Al: 28.30, 'Al³⁺': -325,
        Zn: 41.63, 'Zn²⁺': -109.8, Fe: 27.28, 'Fe²⁺': -137.7, Ni: 29.87, 'Ni²⁺': -128.9,
        Sn: 51.18, 'Sn²⁺': -17, Pb: 64.81, 'Pb²⁺': 18.5, Cu: 33.15, 'Cu²⁺': -99.6,
        Ag: 42.55, 'Ag⁺': 73.45, 'MnO₄⁻': 191.2, 'Mn²⁺': -73.6,
    };

    // ─── Half-cells: the shared SRP list (indices kept) + two pH-dependent couples ───
    function fromSRP(hc) {
        const isH = hc.metal === 'H₂';
        const charge = hc.n;
        return {
            label: `${hc.metal} / ${hc.ion}`, short: hc.metal, metal: hc.metal, ion: hc.ion,
            E0: hc.E0, digits: 2, n: hc.n, color: hc.color, metalColor: hc.metalColor,
            kind: isH ? 'h2' : 'metal',
            ox: isH ? [[2, 'H⁺']] : [[1, hc.ion]],
            red: isH ? [[1, 'H₂']] : [[1, hc.metal]],
            primary: isH ? { sp: 'H⁺', coef: 2, unit: 'M' } : { sp: hc.ion, coef: 1, unit: 'M' },
            phH: 0,
            inert: hc.metal === 'Pt',
            electrode: isH ? 'Pt | H₂(g)' : hc.metal,
            ionCharge: charge,
        };
    }
    const HC = STANDARD_REDUCTION_POTENTIALS.map(fromSRP).concat([
        {
            label: 'O₂ / H₂O (acidic)', short: 'O₂', metal: 'O₂', ion: 'O₂', E0: 1.229, digits: 3, n: 4,
            color: '#0E9F95', metalColor: '#e0e0e0', kind: 'o2',
            ox: [[1, 'O₂'], [4, 'H⁺']], red: [[2, 'H₂O']],
            primary: { sp: 'O₂', coef: 1, unit: 'bar' }, phH: 4, inert: true, electrode: 'Pt | O₂(g)',
        },
        {
            label: 'MnO₄⁻ / Mn²⁺ (acidic)', short: 'MnO₄⁻', metal: 'MnO₄⁻', ion: 'MnO₄⁻', E0: 1.507, digits: 3, n: 5,
            color: '#7A4FD6', metalColor: '#e0e0e0', kind: 'mno4',
            ox: [[1, 'MnO₄⁻'], [8, 'H⁺']], red: [[1, 'Mn²⁺'], [4, 'H₂O']],
            primary: { sp: 'MnO₄⁻', coef: 1, unit: 'M' }, phH: 8, inert: true, electrode: 'Pt',
        },
    ]);

    // dE°/dT = ΔrS°/(nF) for  ox + ne⁻ + (n/2)H₂ → red + nH⁺  (vs SHE)
    HC.forEach(hc => {
        const sum = list => list.reduce((s, [c, sp]) => (s === null || !(sp in S0)) ? null : s + c * S0[sp], 0);
        const sRed = sum(hc.red), sOx = sum(hc.ox);
        hc.dEdT = sRed === null || sOx === null ? null
            : (sRed + hc.n * S0['H⁺'] - sOx - hc.n / 2 * S0['H₂']) / (hc.n * F);
    });

    const ELEMENT_MASS = {};
    ALL_ELEMENTS.forEach(e => { ELEMENT_MASS[e.symbol] = e.mass; });

    // ─── State ───
    const DEFAULTS = { a: 6, c: 12, mode: 'galvanic', T: T_REF, ca: 0, cc: 0, pH: 7, I: 2, t: 30, eta: 0.5 };
    const st = CV.state.read(DEFAULTS);
    const clampIdx = i => (Number.isInteger(i) && i >= 0 && i < HC.length ? i : null);
    let anodeIdx = clampIdx(st.a) ?? DEFAULTS.a;
    let cathodeIdx = clampIdx(st.c) ?? DEFAULTS.c;
    let cellType = st.mode === 'electrolytic' ? 'electrolytic' : 'galvanic';
    let calc = null;            // latest computed results
    const listeners = new Set();

    const $ = id => document.getElementById(id);
    const anodeSel = $('anode-select');
    const cathodeSel = $('cathode-select');
    const tempSlider = $('nernst-temp');
    const anodeConcSlider = $('nernst-anode-conc');
    const cathodeConcSlider = $('nernst-cathode-conc');
    const phSlider = $('nernst-ph');
    const curSlider = $('el-current');
    const timeSlider = $('el-time');
    const etaSlider = $('el-eta');

    tempSlider.value = st.T;
    anodeConcSlider.value = st.ca;
    cathodeConcSlider.value = st.cc;
    phSlider.value = st.pH;
    curSlider.value = st.I;
    timeSlider.value = st.t;
    etaSlider.value = st.eta;

    // ─── Populate selects ───
    HC.forEach((hc, i) => {
        [anodeSel, cathodeSel].forEach(sel => {
            const opt = document.createElement('option');
            opt.value = i;
            opt.textContent = `${hc.label}  (E° = ${hc.E0.toFixed(hc.digits)} V)`;
            sel.appendChild(opt);
        });
    });
    anodeSel.value = anodeIdx;
    cathodeSel.value = cathodeIdx;

    anodeSel.addEventListener('change', () => { anodeIdx = +anodeSel.value; updateCell(); });
    cathodeSel.addEventListener('change', () => { cathodeIdx = +cathodeSel.value; updateCell(); });

    // ─── Cell type toggle ───
    $('btn-galvanic').addEventListener('click', () => setCellType('galvanic'));
    $('btn-electrolytic').addEventListener('click', () => setCellType('electrolytic'));

    function setCellType(type) {
        cellType = type === 'electrolytic' ? 'electrolytic' : 'galvanic';
        document.querySelectorAll('.type-btn').forEach(b => {
            const on = b.dataset.type === cellType;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', String(on));
        });
        updateCell();
    }

    // ─── Presets ───
    document.querySelectorAll('.preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            anodeIdx = +btn.dataset.anode;
            cathodeIdx = +btn.dataset.cathode;
            anodeSel.value = anodeIdx;
            cathodeSel.value = cathodeIdx;
            if (btn.dataset.ca !== undefined) anodeConcSlider.value = btn.dataset.ca;
            if (btn.dataset.cc !== undefined) cathodeConcSlider.value = btn.dataset.cc;
            updateCell();
        });
    });

    [tempSlider, anodeConcSlider, cathodeConcSlider, phSlider, curSlider, timeSlider, etaSlider]
        .forEach(s => s.addEventListener('input', update));

    // ─── Chemistry ───
    function lcm(a, b) { return (a * b) / gcd(a, b); }
    function gcd(a, b) { while (b) { [a, b] = [b, a % b]; } return a; }

    /** E°(T) by linear extrapolation with dE°/dT (held constant if not tabulated). */
    function e0At(hc, T) { return hc.E0 + (hc.dEdT ?? 0) * (T - T_REF); }

    /** Reduction potential of a half-cell: E = E°(T) + (RT/nF)(ν ln a_primary + h ln a_H⁺). */
    function halfPotential(hc, T, a, pH) {
        const lnH = -pH * Math.LN10;
        return e0At(hc, T) + (R * T / (hc.n * F)) * (hc.primary.coef * Math.log(a) + hc.phH * lnH);
    }

    function fmtSpecies(list) {
        return list.map(([c, sp]) => (c > 1 ? c : '') + sp).join(' + ');
    }
    function electronTerm(n) { return (n > 1 ? n : '') + 'e⁻'; }
    function reductionEq(hc) { return `${fmtSpecies(hc.ox)} + ${electronTerm(hc.n)} → ${fmtSpecies(hc.red)}`; }
    function oxidationEq(hc) { return `${fmtSpecies(hc.red)} → ${fmtSpecies(hc.ox)} + ${electronTerm(hc.n)}`; }

    function overallEquation(anode, cathode, n) {
        if (anode === cathode) {
            const sp = anode.primary.sp;
            return `${sp} (cathode side) → ${sp} (anode side)`;
        }
        const left = new Map(), right = new Map();
        const add = (map, list, k) => list.forEach(([c, sp]) => map.set(sp, (map.get(sp) || 0) + c * k));
        add(left, anode.red, n / anode.n);
        add(left, cathode.ox, n / cathode.n);
        add(right, anode.ox, n / anode.n);
        add(right, cathode.red, n / cathode.n);
        for (const [sp, c] of left) {
            if (right.has(sp)) {
                const m = Math.min(c, right.get(sp));
                left.set(sp, c - m);
                right.set(sp, right.get(sp) - m);
            }
        }
        const str = map => [...map].filter(([, c]) => c > 0).map(([sp, c]) => (c > 1 ? c : '') + sp).join(' + ');
        return `${str(left)} → ${str(right)}`;
    }

    function formatK(log10K) {
        if (!isFinite(log10K)) return '—';
        if (Math.abs(log10K) < 300) return CV.fmt.num(Math.pow(10, log10K), 3);
        let exp = Math.floor(log10K);
        let mant = Math.pow(10, log10K - exp);
        if (+mant.toFixed(2) >= 10) { mant /= 10; exp += 1; }
        const sup = String(exp).replace(/[-0-9]/g, ch => ({ '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' })[ch]);
        return `${mant.toFixed(2)} × 10${sup}`;
    }

    function activityText(hc, a) {
        return hc.primary.unit === 'bar' ? `${CV.fmt.num(a, 3)} bar` : CV.fmt.conc(a);
    }

    /** All cell numbers from the current inputs (pure apart from reading the controls). */
    function compute() {
        const anode = HC[anodeIdx], cathode = HC[cathodeIdx];
        const T = parseFloat(tempSlider.value);
        const aA = Math.pow(10, parseFloat(anodeConcSlider.value));
        const aC = Math.pow(10, parseFloat(cathodeConcSlider.value));
        const pH = parseFloat(phSlider.value);
        const n = lcm(anode.n, cathode.n);
        const sameCouple = anode === cathode;

        const E0std = cathode.E0 - anode.E0;
        const E0T = sameCouple ? 0 : e0At(cathode, T) - e0At(anode, T);
        const dEdT = sameCouple ? 0 : (anode.dEdT === null || cathode.dEdT === null ? null : cathode.dEdT - anode.dEdT);
        const EA = halfPotential(anode, T, aA, pH);
        const EC = halfPotential(cathode, T, aC, pH);
        const E = EC - EA;
        const dG = -n * F * E0T / 1000;                         // kJ/mol
        const dS = dEdT === null ? null : n * F * dEdT;          // J/(K·mol)
        const dH = dS === null ? null : dG + T * dS / 1000;      // kJ/mol
        const log10K = n * F * E0T / (R * T * Math.LN10);
        const lnQ = n * F * (E0T - E) / (R * T);

        return { anode, cathode, T, aA, aC, pH, n, sameCouple, E0std, E0T, dEdT, EA, EC, E, dG, dS, dH, log10K, lnQ };
    }

    /** Electrolysis: competing electrode reactions, minimum voltage and Faraday amounts. */
    function electrolysis(c) {
        const I = parseFloat(curSlider.value);
        const tMin = parseFloat(timeSlider.value);
        const eta = parseFloat(etaSlider.value);
        const q = I * tMin * 60;
        const molE = q / F;
        const waterRed = -(R * c.T * Math.LN10 / F) * c.pH;              // 2H₂O + 2e⁻ → H₂ + 2OH⁻ (≡ H⁺/H₂ at this pH)
        const O2 = HC.find(h => h.kind === 'o2');
        const waterOx = e0At(O2, c.T) - (R * c.T * Math.LN10 / F) * c.pH; // 2H₂O → O₂ + 4H⁺ + 4e⁻, p(O₂) = 1 bar

        // Cathode: the reduction with the highest effective potential wins.
        const cath = [];
        const gasEta = hc => (hc.kind === 'h2' || hc.kind === 'o2' ? eta : 0);
        cath.push({ hc: c.cathode, E: c.EC - gasEta(c.cathode), what: 'couple' });
        if (c.cathode.kind !== 'h2') cath.push({ hc: HC.find(h => h.kind === 'h2'), E: waterRed - eta, what: 'water' });
        cath.sort((x, y) => y.E - x.E);

        // Anode: the oxidation with the lowest effective potential wins (inert electrodes do not dissolve).
        const an = [{ hc: O2, E: waterOx + eta, what: 'water' }];
        if (!c.anode.inert && c.anode.kind !== 'h2') an.push({ hc: c.anode, E: c.EA, what: 'couple' });
        else if (c.anode.kind === 'mno4') an.push({ hc: c.anode, E: c.EA, what: 'couple' });
        an.sort((x, y) => x.E - y.E);

        const cw = cath[0], aw = an[0];
        const vmin = aw.E - cw.E;
        const gasL = mol => mol * R * c.T / P_STD * 1000;

        function product(win, side) {
            const hc = win.hc;
            if (hc.kind === 'h2') {
                const mol = molE / 2;
                return { text: `H₂(g): ${CV.fmt.num(gasL(mol), 3)} L`, mol, sp: 'H₂', value: gasL(mol), unit: 'L' };
            }
            if (hc.kind === 'o2' && side === 'cathode') {
                const mol = molE / 4;
                return { text: `O₂(g) consumed: ${CV.fmt.num(gasL(mol), 3)} L`, mol, sp: 'H₂O', value: gasL(mol), unit: 'L' };
            }
            if (hc.kind === 'o2') {
                const mol = molE / 4;
                return { text: `O₂(g): ${CV.fmt.num(gasL(mol), 3)} L`, mol, sp: 'O₂', value: gasL(mol), unit: 'L' };
            }
            if (hc.kind === 'mno4') {
                const mol = molE / 5;
                const sp = side === 'cathode' ? 'Mn²⁺' : 'MnO₄⁻';
                return { text: `${sp}(aq): ${CV.fmt.num(mol, 3)} mol`, mol, sp, value: mol, unit: 'mol' };
            }
            const mol = molE / hc.n;
            const g = mol * (ELEMENT_MASS[hc.metal] || NaN);
            return {
                text: `${hc.metal}(s) ${side === 'cathode' ? 'deposited' : 'dissolved'}: ${CV.fmt.num(g, 3)} g`,
                mol, sp: hc.metal, value: g, unit: 'g',
            };
        }

        return {
            I, tMin, eta, q, molE, vmin, waterRed, waterOx,
            cathodeWinner: cw, anodeWinner: aw,
            cathodeProduct: product(cw, 'cathode'), anodeProduct: product(aw, 'anode'),
        };
    }

    // ─── Activity series (DOM-built) ───
    function buildActivitySeries() {
        const list = $('series-list');
        list.replaceChildren();
        HC.map((hc, i) => ({ hc, i })).sort((a, b) => a.hc.E0 - b.hc.E0).forEach(({ hc, i }) => {
            const div = document.createElement('div');
            div.className = 'series-item';
            if (i === anodeIdx || i === cathodeIdx) div.classList.add('highlight');
            const m = document.createElement('span');
            m.className = 'si-metal';
            m.textContent = hc.short;
            const e = document.createElement('span');
            e.className = 'si-e0';
            e.textContent = `${hc.E0.toFixed(hc.digits)} V`;
            div.append(m, e);
            list.appendChild(div);
        });
    }

    function sliderLabel(hc, side) {
        if (hc.primary.unit === 'bar') return `p(${hc.primary.sp}) at ${side} (bar)`;
        return `[${hc.primary.sp}] at ${side} (M)`;
    }

    // ─── Update everything ───
    function updateCell() {
        const anode = HC[anodeIdx], cathode = HC[cathodeIdx];
        $('anode-eq').textContent = oxidationEq(anode);
        $('anode-e0').textContent = `E° = ${anode.E0.toFixed(anode.digits)} V`;
        $('cathode-eq').textContent = reductionEq(cathode);
        $('cathode-e0').textContent = `E° = ${cathode.E0.toFixed(cathode.digits)} V`;
        $('nernst-anode-label').textContent = sliderLabel(anode, 'anode');
        $('nernst-cathode-label').textContent = sliderLabel(cathode, 'cathode');
        buildActivitySeries();
        update();
        resetParticles();
        kick();
    }

    function colorFor(v) {
        return v > 1e-9 ? pal.get('text-green') : v < -1e-9 ? pal.get('text-red') : pal.get('muted');
    }

    function update() {
        const c = calc = compute();
        const { anode, cathode, T, n } = c;
        const pH = c.pH;

        $('nernst-temp-val').textContent = `${T.toFixed(2)} K (${(T - 273.15).toFixed(1)} °C)`;
        $('nernst-anode-val').textContent = activityText(anode, c.aA);
        $('nernst-cathode-val').textContent = activityText(cathode, c.aC);
        $('nernst-ph-val').textContent = `pH ${pH.toFixed(1)}`;

        const ecellVal = $('ecell-value');
        ecellVal.textContent = `${c.E0std.toFixed(2)} V`;
        ecellVal.style.color = colorFor(c.E0std);

        const spontEl = $('ecell-spont');
        if (cellType === 'galvanic') {
            if (c.sameCouple) {
                spontEl.textContent = 'Concentration cell: E° = 0, E comes only from RT/nF ln Q';
                spontEl.className = 'result-spontaneity ' + (c.E > 0 ? 'spontaneous' : 'non-spontaneous');
            } else {
                spontEl.textContent = c.E0std > 0 ? 'Forward favored at standard conditions' : c.E0std < 0 ? 'Reverse favored at standard conditions' : 'Equal standard potentials';
                spontEl.className = 'result-spontaneity ' + (c.E0std > 0 ? 'spontaneous' : 'non-spontaneous');
            }
        } else {
            spontEl.textContent = 'Driven by a DC source';
            spontEl.className = 'result-spontaneity non-spontaneous';
        }

        $('prop-type').textContent = cellType === 'galvanic' ? 'Galvanic' : 'Electrolytic';
        $('prop-anode').textContent = `${anode.short} (oxidized)`;
        $('prop-cathode').textContent = `${cathode.short} (reduced)`;
        $('prop-ecell').textContent = `${c.E0T.toFixed(3)} V`;
        $('prop-n').textContent = n;
        $('prop-dg').textContent = `${c.dG.toFixed(1)} kJ/mol`;
        $('prop-k').textContent = c.sameCouple ? '1 (E° = 0)' : formatK(c.log10K);
        $('prop-dedt').textContent = c.dEdT === null ? 'not tabulated' : `${(c.dEdT * 1000).toFixed(3)} mV/K`;
        $('prop-ds').textContent = c.dS === null ? '—' : `${c.dS.toFixed(1)} J/(K·mol)`;
        $('prop-dh').textContent = c.dH === null ? '—' : `${c.dH.toFixed(1)} kJ/mol`;
        c.el = electrolysis(c);
        if (cellType === 'electrolytic') {
            const ea = c.el.anodeWinner.hc, ec = c.el.cathodeWinner.hc;
            $('overall-eq').textContent = ea === ec
                ? `${fmtSpecies(ea.red)} (anode) → ${fmtSpecies(ea.red)} (cathode)`
                : overallEquation(ea, ec, lcm(ea.n, ec.n));
        } else {
            $('overall-eq').textContent = overallEquation(anode, cathode, n);
        }

        const nernstVal = $('nernst-ecell');
        nernstVal.textContent = `${c.E.toFixed(4)} V`;
        nernstVal.style.color = colorFor(c.E);
        const notes = [`Q = ${CV.fmt.num(Math.exp(c.lnQ), 3)}`];
        if (c.dEdT === null) {
            const which = [anode, cathode].filter(h => h.dEdT === null).map(h => h.short).join(', ');
            notes.push(`dE°/dT not tabulated for ${which}: E° held at its 298 K value`);
        }
        $('nernst-note').textContent = notes.join(' · ');

        // Electrolysis panel
        const section = $('electrolysis-section');
        section.hidden = cellType !== 'electrolytic';
        const el = c.el;
        $('el-current-val').textContent = `${el.I.toFixed(1)} A`;
        $('el-time-val').textContent = `${el.tMin} min`;
        $('el-eta-val').textContent = `${el.eta.toFixed(2)} V`;
        $('el-charge').textContent = `${CV.fmt.num(el.q, 4)} C`;
        $('el-mole').textContent = `${CV.fmt.num(el.molE, 4)} mol e⁻`;
        $('el-cathode-product').textContent = el.cathodeProduct.text;
        $('el-anode-product').textContent = el.anodeProduct.text;
        $('el-vmin').textContent = el.vmin > 0 ? `${el.vmin.toFixed(2)} V` : '0 V (runs spontaneously)';
        const elNotes = [];
        if (el.cathodeWinner.what === 'water') {
            elNotes.push(`Water is reduced instead of ${cathode.primary.sp}: E(H₂O/H₂) − η = ${el.cathodeWinner.E.toFixed(2)} V beats ${c.EC.toFixed(2)} V.`);
        }
        if (el.anodeWinner.what === 'water') {
            elNotes.push(anode.inert || anode.kind === 'h2'
                ? `Inert ${anode.electrode} anode: water is oxidized to O₂ (E + η = ${el.anodeWinner.E.toFixed(2)} V).`
                : `Water is oxidized instead of ${anode.short}: E(O₂/H₂O) + η = ${el.anodeWinner.E.toFixed(2)} V is below ${c.EA.toFixed(2)} V.`);
        }
        elNotes.push(`Gas volumes at ${T.toFixed(0)} K and 1 bar; 100% current efficiency; anions assumed non-oxidizable (sulfate/nitrate).`);
        $('el-note').textContent = elNotes.join(' ');

        summary.update(summaryText(c));
        CV.state.write({
            a: anodeIdx, c: cathodeIdx, mode: cellType, T: +T.toFixed(2),
            ca: +parseFloat(anodeConcSlider.value).toFixed(2), cc: +parseFloat(cathodeConcSlider.value).toFixed(2),
            pH: +pH.toFixed(1), I: el.I, t: el.tMin, eta: el.eta,
        }, { defaults: DEFAULTS });
        listeners.forEach(fn => { try { fn(); } catch (_) { /* host listener */ } });
        render.invalidate();
    }

    function summaryText(c) {
        const base = `${cellType === 'galvanic' ? 'Galvanic' : 'Electrolytic'} cell. Anode ${c.anode.electrode} in ${activityText(c.anode, c.aA)} ${c.anode.primary.sp}; cathode ${c.cathode.electrode} in ${activityText(c.cathode, c.aC)} ${c.cathode.primary.sp}.`;
        if (cellType === 'galvanic') {
            const flow = c.sameCouple ? `electrons flow from the ${c.aA < c.aC ? 'dilute anode to the concentrated cathode' : 'anode to the cathode'}` : `electrons flow from ${c.anode.short} to ${c.cathode.short}`;
            return `${base} E = ${c.E.toFixed(3)} V; ${c.E > 0 ? flow : 'no spontaneous current in this direction'}.`;
        }
        return `${base} Cathode product ${c.el.cathodeProduct.text}; anode product ${c.el.anodeProduct.text}; at least ${Math.max(0, c.el.vmin).toFixed(2)} V needed.`;
    }

    // ═══════════════════════════════════════════════
    // Cell canvas (on-demand rendering)
    // ═══════════════════════════════════════════════

    const render = CV.canvas.loop(dt => {
        const animating = render.animating;
        if (animating) {
            time += dt;
            step(dt);
        }
        drawCell();
        syncPlayButton();
        if (animating && performance.now() >= runUntil) return false;
        return undefined;
    });

    const canvasEl = $('cell-canvas');
    const view = CV.canvas.setup(canvasEl, { onResize: () => render.invalidate(), touchAction: false });
    const ctx = view.ctx;
    const summary = CV.canvas.a11y(canvasEl, {
        label: 'Electrochemical cell diagram: two half-cell beakers joined by a wire and a salt bridge',
        summaryEl: '#cell-summary',
    });

    let electrons = [];
    let ions = [];
    let time = 0;
    let runUntil = 0;           // performance.now() at which the animation goes idle
    const RUN_SECONDS = 8;
    let userPaused = false;

    function resetParticles() {
        electrons = [];
        ions = [];
        for (let i = 0; i < 8; i++) electrons.push({ t: i / 8 + Math.random() * 0.05, speed: 0.12 + Math.random() * 0.12 });
        for (let i = 0; i < 6; i++) {
            ['anode', 'cathode'].forEach(side => ions.push({
                u: Math.random(), v: Math.random(),
                vu: (Math.random() - 0.5) * 0.2, vv: (Math.random() - 0.5) * 0.2,
                side,
            }));
        }
    }

    function geometry() {
        const W = view.width, H = view.height;
        const narrow = W < 560;
        const LW = narrow ? 520 : 800, LH = narrow ? 520 : 500;
        const s = Math.min(W / LW, H / LH);
        return { W, H, LW, LH, s, narrow, ox: (W - LW * s) / 2, oy: (H - LH * s) / 2, fs: narrow ? 1.3 : 1 };
    }

    function step(dt) {
        const c = calc;
        const flow = c && (cellType === 'electrolytic' || c.E > 1e-8);
        if (flow) electrons.forEach(e => { e.t = (e.t + e.speed * dt) % 1; });
        ions.forEach(ion => {
            ion.u += ion.vu * dt; ion.v += ion.vv * dt;
            if (ion.u < 0 || ion.u > 1) { ion.vu *= -1; ion.u = Math.max(0, Math.min(1, ion.u)); }
            if (ion.v < 0 || ion.v > 1) { ion.vv *= -1; ion.v = Math.max(0, Math.min(1, ion.v)); }
            ion.vu += (Math.random() - 0.5) * 0.05; ion.vv += (Math.random() - 0.5) * 0.05;
            ion.vu = Math.max(-0.3, Math.min(0.3, ion.vu)); ion.vv = Math.max(-0.3, Math.min(0.3, ion.vv));
        });
    }

    function kick() {
        if (userPaused || CV.prefs.reducedMotion()) { render.invalidate(); return; }
        runUntil = performance.now() + RUN_SECONDS * 1000;
        render.start();
    }

    const playBtn = $('btn-animate');
    function syncPlayButton() {
        const on = render.animating;
        if (playBtn.getAttribute('aria-pressed') !== String(on)) {
            playBtn.setAttribute('aria-pressed', String(on));
            playBtn.textContent = on ? 'Pause' : 'Play';
        }
    }
    function togglePlay() {
        if (render.animating) { render.stop(); userPaused = true; render.invalidate(); }
        else { userPaused = false; runUntil = performance.now() + 60000; render.start(); }
        syncPlayButton();
    }
    playBtn.addEventListener('click', togglePlay);

    function drawCell() {
        const g = geometry();
        const c = calc;
        if (!c) return;
        ctx.save();
        ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
        ctx.clearRect(0, 0, g.W, g.H);
        ctx.fillStyle = pal.get('card');
        ctx.fillRect(0, 0, g.W, g.H);
        ctx.translate(g.ox, g.oy);
        ctx.scale(g.s, g.s);

        const w = g.LW, h = g.LH, fs = g.fs;
        const font = (size, weight, fam) => pal.font(Math.round(size * fs), weight, fam);
        const ink = pal.get('ink'), muted = pal.get('muted'), accent = pal.get('accent');
        const anode = c.anode, cathode = c.cathode;
        const forwardFlow = cellType === 'electrolytic' || c.E > 1e-8;

        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#FFFFFF');
        bg.addColorStop(1, pal.get('ground'));
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const beakerW = w * 0.225, beakerH = h * 0.4;
        const anodeX = w * 0.1, cathodeX = w - w * 0.1 - beakerW;
        const beakerY = h * 0.4;
        const wireY = 60;

        drawBeaker(anodeX, beakerY, beakerW, beakerH, anode.color + '26');
        drawBeaker(cathodeX, beakerY, beakerW, beakerH, cathode.color + '26');

        const anodeRodX = anodeX + beakerW / 2;
        const cathodeRodX = cathodeX + beakerW / 2;
        [[anode, anodeRodX], [cathode, cathodeRodX]].forEach(([hc, x]) => {
            ctx.fillStyle = hc.kind === 'metal' ? hc.metalColor : '#E5E4E2';
            ctx.fillRect(x - 8, beakerY - 30, 16, beakerH + 20);
            ctx.strokeStyle = pal.alpha(ink, 0.4);
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x - 8, beakerY - 30, 16, beakerH + 20);
        });

        // Wire
        ctx.strokeStyle = pal.alpha(ink, 0.45);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(anodeRodX, beakerY - 30);
        ctx.lineTo(anodeRodX, wireY);
        ctx.lineTo(cathodeRodX, wireY);
        ctx.lineTo(cathodeRodX, beakerY - 30);
        ctx.stroke();

        const midX = (anodeRodX + cathodeRodX) / 2;
        ctx.textAlign = 'center';
        if (cellType === 'galvanic') {
            ctx.beginPath();
            ctx.arc(midX, wireY, 24, 0, Math.PI * 2);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.strokeStyle = accent;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = accent;
            ctx.font = font(12, 700);
            ctx.fillText('V', midX, wireY - 5);
            ctx.font = font(11, 600, 'mono');
            ctx.fillText(c.E.toFixed(2), midX, wireY + 10);
        } else {
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = pal.get('data-red');
            ctx.lineWidth = 2;
            ctx.fillRect(midX - 32, wireY - 18, 64, 36);
            ctx.strokeRect(midX - 32, wireY - 18, 64, 36);
            ctx.fillStyle = pal.get('text-red');
            ctx.font = font(11, 700);
            ctx.fillText('DC', midX, wireY - 4);
            ctx.font = font(11, 600, 'mono');
            ctx.fillText(`≥${Math.max(0, c.el.vmin).toFixed(2)} V`, midX, wireY + 11);
        }

        // Salt bridge
        const sbY = beakerY + 40, sbH = 30;
        const sbL = anodeX + beakerW - 5, sbR = cathodeX + 5;
        ctx.fillStyle = pal.alpha(ink, 0.06);
        ctx.strokeStyle = pal.alpha(ink, 0.25);
        ctx.lineWidth = 1;
        ctx.fillRect(sbL, sbY, sbR - sbL, sbH);
        ctx.strokeRect(sbL, sbY, sbR - sbL, sbH);
        ctx.fillStyle = muted;
        ctx.font = font(11, 500);
        ctx.fillText(g.narrow ? 'Salt bridge' : 'Salt bridge (KNO₃)', midX, sbY + sbH / 2 + 4);
        for (let i = 0; i < 8; i++) {
            const sx = sbL + 10 + (sbR - sbL - 20) * ((i + 0.5 + 0.4 * Math.sin(time * 2 + i)) / 8);
            const sy = sbY + 6 + Math.sin(time * 3 + i * 0.8) * 3;
            ctx.beginPath();
            ctx.arc(sx, sy, 2, 0, Math.PI * 2);
            ctx.fillStyle = i % 2 === 0 ? pal.alpha(pal.get('data-green'), 0.6) : pal.alpha(pal.get('data-red'), 0.6);
            ctx.fill();
        }

        // Electrons
        if (forwardFlow) {
            const upLen = beakerY - 30 - wireY;
            const wireLen = cathodeRodX - anodeRodX;
            const total = 2 * upLen + wireLen;
            ctx.fillStyle = pal.get('data-amber');
            electrons.forEach(e => {
                const pos = e.t * total;
                let ex, ey;
                if (pos < upLen) { ex = anodeRodX; ey = beakerY - 30 - pos; }
                else if (pos < upLen + wireLen) { ex = anodeRodX + (pos - upLen); ey = wireY; }
                else { ex = cathodeRodX; ey = wireY + (pos - upLen - wireLen); }
                ctx.beginPath();
                ctx.arc(ex, ey, 3.5, 0, Math.PI * 2);
                ctx.fill();
            });
        }

        // Ions
        ions.forEach(ion => {
            const bx = (ion.side === 'anode' ? anodeX : cathodeX) + 10;
            const x = bx + ion.u * (beakerW - 20);
            const y = beakerY + 30 + ion.v * (beakerH - 45);
            ctx.beginPath();
            ctx.arc(x, y, 3, 0, Math.PI * 2);
            ctx.fillStyle = (ion.side === 'anode' ? anode.color : cathode.color) + 'cc';
            ctx.fill();
        });

        // Labels
        const sideLabels = cellType === 'galvanic' ? ['Anode (−)', 'Cathode (+)'] : ['Anode (+)', 'Cathode (−)'];
        [[anode, anodeRodX, sideLabels[0], 'Oxidation', c.aA], [cathode, cathodeRodX, sideLabels[1], 'Reduction', c.aC]]
            .forEach(([hc, x, title, proc, a]) => {
                ctx.fillStyle = ink;
                ctx.font = font(15, 700, 'display');
                ctx.fillText(title, x, beakerY - 45);
                ctx.fillStyle = muted;
                ctx.font = font(13, 600);
                ctx.fillText(hc.electrode, x, beakerY - 68);
                ctx.font = font(11, 400);
                ctx.fillText(proc, x, beakerY + beakerH + 18);
                ctx.fillStyle = ink;
                ctx.font = font(11, 500, 'mono');
                ctx.fillText(`${hc.primary.sp} ${activityText(hc, a)}`, x, beakerY + beakerH + 36);
            });

        ctx.fillStyle = pal.get('text-amber');
        ctx.font = font(12, 600);
        if (forwardFlow) ctx.fillText('e⁻ →', midX, wireY - 32);

        ctx.textAlign = 'left';
        ctx.fillStyle = ink;
        ctx.font = font(14, 600, 'display');
        const title = cellType === 'galvanic' ? (c.sameCouple ? 'Concentration cell' : 'Galvanic cell') : 'Electrolytic cell';
        ctx.fillText(title, 16, 28);
        if (cellType === 'galvanic' && !forwardFlow) {
            ctx.fillStyle = pal.get('text-red');
            ctx.font = font(11, 500);
            ctx.fillText('E ≤ 0: no spontaneous current this way', 16, h - 14);
        }
        ctx.restore();
    }

    function drawBeaker(x, y, w, h, solColor) {
        ctx.fillStyle = solColor;
        ctx.fillRect(x, y + 30, w, h - 30);
        ctx.strokeStyle = pal.alpha(pal.get('ink'), 0.3);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + h);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x + w, y);
        ctx.stroke();
        ctx.strokeStyle = pal.alpha(pal.get('ink'), 0.12);
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(x, y + 30);
        ctx.lineTo(x + w, y + 30);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    // ─── Keyboard ───
    CV.shortcuts.register('p', 'Play or pause the cell animation', togglePlay);
    CV.shortcuts.register('g', 'Galvanic cell', () => setCellType('galvanic'));
    CV.shortcuts.register('e', 'Electrolytic cell', () => setCellType('electrolytic'));

    // ─── Host adapter for guided investigations ───
    const findIdx = v => {
        if (typeof v === 'number') return clampIdx(v);
        const i = HC.findIndex(h => h.short === v || h.metal === v || h.label === v);
        return i >= 0 ? i : null;
    };
    const host = {
        connected: true,
        get(name) {
            const c = calc;
            if (!c) return undefined;
            switch (name) {
                case 'E': case 'Ecell': case 'ecell': return c.E;
                case 'E0': case 'E0cell': return c.E0T;
                case 'E0std': return c.E0std;
                case 'T': return c.T;
                case 'cAnode': return c.aA;
                case 'cCathode': return c.aC;
                case 'pH': return c.pH;
                case 'n': return c.n;
                case 'Q': return Math.exp(c.lnQ);
                case 'K': return Math.pow(10, c.log10K);
                case 'log10K': return c.log10K;
                case 'dG': return c.dG;
                case 'dS': return c.dS;
                case 'dEdT': return c.dEdT;
                case 'anode': return c.anode.short;
                case 'cathode': return c.cathode.short;
                case 'concentrationCell': return c.sameCouple;
                case 'mode': return cellType;
                case 'current': return c.el.I;
                case 'minutes': return c.el.tMin;
                case 'charge': return c.el.q;
                case 'cathodeProduct': return c.el.cathodeProduct.sp;
                case 'cathodeAmount': return c.el.cathodeProduct.value;
                case 'anodeProduct': return c.el.anodeProduct.sp;
                case 'anodeAmount': return c.el.anodeProduct.value;
                case 'vmin': return c.el.vmin;
                default: return undefined;
            }
        },
        set(name, v) {
            const setLog = (slider, x) => { if (x > 0) slider.value = Math.log10(x); };
            switch (name) {
                case 'anode': case 'anodeMetal': { const i = findIdx(v); if (i !== null) { anodeIdx = i; anodeSel.value = i; } break; }
                case 'cathode': case 'cathodeMetal': { const i = findIdx(v); if (i !== null) { cathodeIdx = i; cathodeSel.value = i; } break; }
                case 'cAnode': case 'anodeConcentration': setLog(anodeConcSlider, +v); break;
                case 'cCathode': case 'cathodeConcentration': setLog(cathodeConcSlider, +v); break;
                case 'T': tempSlider.value = v; break;
                case 'pH': phSlider.value = v; break;
                case 'mode': setCellType(v); return;
                case 'current': curSlider.value = v; break;
                case 'minutes': timeSlider.value = v; break;
                default: return;
            }
            updateCell();
        },
        on(evt, cb) {
            if (evt !== 'change' || typeof cb !== 'function') return null;
            listeners.add(cb);
            return () => listeners.delete(cb);
        },
    };
    window.ChemVerseHost = host;

    // ─── Init ───
    setCellType(cellType);
    if (new URLSearchParams(location.search).has('investigation') && typeof ChemInvestigate !== 'undefined') {
        ChemInvestigate.fromURL({ host }).catch(err => console.warn('[electrochem] investigation', err));
    }

    // ─── Explain mode ───
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('.cell-result', 'Cell Potential (E°cell)', 'The standard electromotive force of the cell.<br><strong>E°cell &gt; 0:</strong> Spontaneous (Galvanic).<br><strong>E°cell &lt; 0:</strong> Non-spontaneous (Electrolytic).<br><span class="tt-formula">E°cell = E°cathode − E°anode</span>');
        ChemExplain.register('.nernst-section', 'Nernst Equation', 'Cell potential under non-standard concentrations and temperature. In a concentration cell both electrodes are the same couple, so E° = 0 and the voltage is RT/nF · ln(c<sub>cathode</sub>/c<sub>anode</sub>).<br><span class="tt-formula">E = E° − (RT/nF) ln Q</span>');
        ChemExplain.register('#cell-props .prop-item:nth-child(5)', 'Gibbs Free Energy (ΔG°)', 'The maximum non-expansion work available from the cell reaction.<br><strong>Negative:</strong> spontaneous.<br><span class="tt-formula">ΔG° = −nFE°</span>');
        ChemExplain.register('#prop-k-row', 'Equilibrium constant', 'Combining ΔG° = −nFE° with ΔG° = −RT ln K. A cell of 1 V with n = 2 has K ≈ 10³⁴, which is why galvanic reactions run essentially to completion.<br><span class="tt-formula">K = exp(nFE°/RT)</span>');
        ChemExplain.register('#prop-ds-row', 'Entropy from dE°/dT', 'Because (∂ΔG°/∂T)<sub>p</sub> = −ΔS°, measuring how E° changes with temperature gives the reaction entropy directly.<br><span class="tt-formula">ΔS° = nF dE°/dT</span>');
        ChemExplain.register('#nernst-ph', 'pH-dependent couples', 'Half-reactions that consume H⁺ shift by −(0.0592·h/n) V per pH unit at 25 °C. For O₂ + 4H⁺ + 4e⁻ → 2H₂O, E falls from 1.229 V at pH 0 to 0.815 V at pH 7.');
        ChemExplain.register('#electrolysis-section', 'Electrolysis and Faraday\'s law', 'Charge Q = It; moles of electrons = Q/F. Each electrode runs the reaction that needs the least voltage: water competes at both electrodes, and gas evolution needs an extra overpotential η.<br><span class="tt-formula">m = ItM/(nF)</span>');
        ChemExplain.register('#cell-canvas', 'Electrochemical Cell', '<b>Anode (left):</b> oxidation; electrons leave through the wire.<br><b>Cathode (right):</b> reduction; electrons arrive.<br><b>Salt bridge:</b> ions migrate to keep both solutions neutral.');
    }
})();

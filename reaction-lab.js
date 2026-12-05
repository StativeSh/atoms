// ============================================
//  ChemVerse — Reaction Lab (page controller)
//  Builder canvas, presets, balancer and the readout panels.
//  Pure maths and reaction data live in reaction-thermo.js (ReactionThermo);
//  the energy diagram is drawn by reaction-energy.js (ReactionEnergy).
//
//  Models: Pauling bond energies, covalent radii and electronegativity for
//  the builder; ΔG°(T) = ΔH° − TΔS° (ΔCp = 0) or, with the ΔCp toggle,
//  Kirchhoff ΔH°(T), ΔS°(T) at constant ΔCp°; K = e^(−ΔG°/RT); Arrhenius
//  kinetics with integrated 0th/1st/2nd-order rate laws; ICE in pressures.
// ============================================
/* global ReactionThermo, ReactionEnergy, ChemInvestigate */

(function () {
    'use strict';

    const CV = window.ChemVerse;
    const TH = ReactionThermo;
    const C = CV.palette.all();          // colours resolved once (light theme only)
    const alpha = (c, a) => CV.palette.alpha(c, a);
    const font = (s, w, f) => CV.palette.font(s, w, f);
    const $ = id => document.getElementById(id);

    // ─── URL state + preferences ───
    const DEFAULTS = { rx: '', T: 298, cat: false, ord: '', p0: 1, a0: 1, cp: false };
    const initial = CV.state.read(DEFAULTS);
    let unit = CV.prefs.get('energyUnit', 'kJ') === 'kcal' ? 'kcal' : 'kJ';
    let cpMode = false;   // true: ΔH°(T), ΔS°(T) from constant ΔCp° (Kirchhoff)

    // ─── State ───
    const atoms = [];
    const bonds = [];
    const particles = [];   // spark/frost particles
    let nextId = 1;
    let dragging = null;
    let dragOffX = 0, dragOffY = 0;
    let dragSaved = false;
    const undoStack = [];
    let activePreset = null;
    let score = 0;
    let reacting = false;
    let anim = null;        // running preset-reaction animation
    let hoveredAtom = null;
    let selectedAtom = null;
    let lastOverlay = null; // {dH, dHbond} for re-rendering on unit change
    let kineticsOrder = null;
    const listeners = {};

    const canvas = $('lab-canvas');
    const elementPicker = $('lab-element');
    const selectedPicker = $('lab-selected');
    const removeButton = $('lab-remove');
    const summary = $('lab-summary');
    const tempSlider = $('temp-slider');
    const tempDisplay = $('temp-display');
    const catBox = $('kin-cat');
    const orderSelect = $('kin-order');
    const a0Input = $('kin-a0');
    const p0Input = $('ice-p0');

    const BASE_RADIUS = 22;
    const BOND_DIST = 72;

    // ─── Canvas (HiDPI, on-demand) ───
    let loop = null;
    const view = CV.canvas.setup(canvas, {
        onResize: () => {
            atoms.forEach(a => clampAtom(a));
            if (loop) loop.invalidate();
        },
    });
    const ctx = view.ctx;
    loop = CV.canvas.loop((dt, now) => {
        let busy = false;
        if (anim) { stepAnimation(now); busy = !!anim; }
        if (particles.length) { stepParticles(dt); busy = busy || particles.length > 0; }
        render();
        return busy;
    });
    const invalidate = () => loop.invalidate();
    CV.canvas.a11y(canvas, { label: 'Reaction canvas', summaryEl: summary, role: 'application' });

    // ─── Units and formatting ───
    const SUP = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
    const sup = n => String(n).replace(/[-0-9]/g, c => SUP[c]);
    const eUnit = () => TH.energyLabel(unit);
    const fmtE = kJ => TH.energy(kJ, unit).toFixed(1);
    const fmtEU = kJ => fmtE(kJ) + ' ' + eUnit();
    const kcalToKJ = kcal => kcal * TH.KJ_PER_KCAL;

    /** Format a positive number given its natural log (works far beyond double range). */
    function fmtLn(lnx, sig) {
        if (!isFinite(lnx)) return lnx < 0 ? '0' : '∞';
        if (Math.abs(lnx) < 690) return CV.fmt.num(Math.exp(lnx), sig || 3);
        const { mant, exp } = TH.sciFromLn(lnx);
        return mant.toFixed((sig || 3) - 1) + ' × 10' + sup(exp);
    }
    const fmtLog10 = (log10x, sig) => fmtLn(log10x * Math.LN10, sig);

    /** Pick a readable time unit for a span in seconds. */
    function timeUnit(seconds) {
        const units = [[1, 's'], [60, 'min'], [3600, 'h'], [86400, 'days'], [3.156e7, 'years']];
        let pick = units[0];
        for (const u of units) if (seconds / u[0] >= 1) pick = u;
        return { div: pick[0], label: pick[1] };
    }
    const fmtTime = s => { const u = timeUnit(s); return CV.fmt.num(s / u.div, 3) + ' ' + u.label; };

    // ─── Chemistry helpers ───
    function getEN(z) { return ELECTRONEGATIVITY[z] || 1.5; }
    function getProps(z) { return ELEMENT_PROPERTIES[z] || { valence: 0, maxBonds: 0, electronsNeeded: 0, isMetal: false, lonePairs: 0 }; }
    function getRadius(z) { return COVALENT_RADII[z] || 0.77; }

    // Atom visual radius scaled by covalent radius (Pauling Ch. 7)
    function atomRadius(z) {
        return Math.max(14, Math.min(32, BASE_RADIUS * (getRadius(z) / 0.77)));
    }

    function getElementColor(z) {
        const el = ELEMENTS_BY_Z[z];
        const cat = el && ELEMENT_CATEGORIES[el.category];
        return cat ? cat.color : '#8A8A90';
    }

    function getElementInfo(z) {
        return ELEMENTS_BY_Z[z] || { symbol: '?', name: 'Unknown', mass: 0 };
    }

    // Bond type from ΔEN (Pauling Ch. 3)
    function determineBondType(z1, z2) {
        const delta = Math.abs(getEN(z1) - getEN(z2));
        if (delta > 1.7) return 'ionic';
        if (delta >= 0.4) return 'polar';
        return 'nonpolar';
    }

    // % ionic character — Pauling: 1 − e^(−ΔEN²/4)
    function ionicCharacter(z1, z2) {
        const delta = Math.abs(getEN(z1) - getEN(z2));
        return Math.round(100 * (1 - Math.exp(-0.25 * delta * delta)));
    }

    // Mean bond enthalpy in kJ/mol (data/bonding.js stores Pauling's kcal values).
    // BOND_ENERGIES keys are not consistently ordered ('6-1-1' and '1-1-1'), so try both.
    const bondKcal = (z1, z2, order) => BOND_ENERGIES[`${z1}-${z2}-${order}`] ?? BOND_ENERGIES[`${z2}-${z1}-${order}`];
    function getBondEnergy(z1, z2, order) {
        const exact = bondKcal(z1, z2, order);
        if (exact) return kcalToKJ(exact);
        const single = bondKcal(z1, z2, 1);
        if (single) return kcalToKJ(single * order * 0.8);
        return kcalToKJ(80 * order); // rough estimate
    }

    function calculateBondOrder(z1, z2) {
        const p1 = getProps(z1), p2 = getProps(z2);
        if (p1.isMetal || p2.isMetal) return 1;
        return Math.min(p1.electronsNeeded, p2.electronsNeeded, 3);
    }

    function getAvailableBonds(atom) {
        const used = atom.bonds.reduce((s, b) => s + b.order, 0);
        return Math.max(0, getProps(atom.z).maxBonds - used);
    }

    function canBond(z1, z2) {
        const p1 = getProps(z1), p2 = getProps(z2);
        if (p1.maxBonds === 0 || p2.maxBonds === 0) return false;
        return !(p1.isMetal && p2.isMetal);
    }

    function getMolecularShape(atom) {
        const lp = getProps(atom.z).lonePairs || 0;
        return MOLECULAR_SHAPES[`${atom.bonds.length + lp}-${lp}`] || null;
    }

    function presetData(preset) {
        return TH.DATA[preset.name] || {
            dH: kcalToKJ(preset.deltaH), dS: kcalToKJ(preset.deltaS), Ea: kcalToKJ(preset.activationEnergy || 50),
            order: 2, A: 1e10, illustrative: true, catalyst: null,
        };
    }
    const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    function el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    // ─── Element pickers ───
    for (const z of LAB_ELEMENTS) {
        const element = getElementInfo(z);
        elementPicker.add(new Option(`${element.name} (${element.symbol})`, String(z)));
    }
    function selectElement(z) {
        elementPicker.value = String(z);
        document.querySelectorAll('.palette-item').forEach(button =>
            button.setAttribute('aria-pressed', String(Number(button.dataset.z) === z)));
    }
    elementPicker.addEventListener('change', () => selectElement(Number(elementPicker.value)));
    selectedPicker.addEventListener('change', () => {
        selectedAtom = atoms.find(atom => atom.id === Number(selectedPicker.value)) ?? null;
        updateCanvasControls();
        invalidate();
    });
    $('lab-add').addEventListener('click', () => {
        if (reacting) return;
        for (let y = 48; y < view.height - 30; y += 60) {
            for (let x = 42; x < view.width - 30; x += 60) {
                if (atoms.every(atom => Math.hypot(atom.x - x, atom.y - y) >= 48)) {
                    addAtom(Number(elementPicker.value), x, y);
                    return;
                }
            }
        }
        summary.textContent = 'No clear space. Remove or move an atom before placing another.';
    });
    removeButton.addEventListener('click', () => {
        if (!reacting && selectedAtom) removeAtom(selectedAtom);
    });

    function updateCanvasControls() {
        if (!atoms.includes(selectedAtom)) selectedAtom = null;
        const options = atoms.map((atom, i) => new Option(`${i + 1}. ${getElementInfo(atom.z).name}`, atom.id));
        selectedPicker.replaceChildren(new Option('None', ''), ...options);
        selectedPicker.value = selectedAtom?.id ?? '';
        removeButton.disabled = !selectedAtom || reacting;
        const selection = selectedAtom ? ` Selected: ${getElementInfo(selectedAtom.z).name}.` : '';
        summary.textContent = `${atoms.length} atoms, ${bonds.length} bonds.${selection}`;
    }

    // ─── Palette ───
    function buildPalette() {
        const list = $('palette-list');
        const searchVal = ($('palette-search').value || '').toLowerCase();
        const items = [];
        LAB_ELEMENTS.forEach(z => {
            const info = getElementInfo(z);
            if (searchVal && !info.name.toLowerCase().includes(searchVal) && !info.symbol.toLowerCase().includes(searchVal)) return;

            const item = el('button', 'palette-item');
            item.type = 'button';
            item.draggable = true;
            item.dataset.z = z;
            const color = getElementColor(z);
            const props = getProps(z);

            const sym = el('div', 'pi-symbol');
            sym.style.background = color + '15';
            sym.style.borderColor = color + '60';
            sym.append(el('span', '', info.symbol), el('span', 'pi-z', String(z)));
            const infoBox = el('div', 'pi-info');
            const stats = el('div', 'pi-stats');
            const stat = (title, text) => { const s = el('span', '', text); s.title = title; return s; };
            stats.append(
                stat('Maximum bonds', `${props.maxBonds} bonds`),
                stat('Electronegativity', `EN ${getEN(z).toFixed(1)}`),
                stat('Covalent radius', `r ${getRadius(z).toFixed(2)}Å`));
            infoBox.append(el('div', 'pi-name', info.name), stats);
            item.append(sym, infoBox);

            item.addEventListener('dragstart', (e) => {
                e.dataTransfer.setData('text/plain', z);
                e.dataTransfer.effectAllowed = 'copy';
            });
            item.setAttribute('aria-pressed', String(Number(elementPicker.value) === z));
            item.addEventListener('click', () => {
                selectElement(z);
                summary.textContent = `${info.name} selected. Tap the canvas or choose Place atom.`;
            });
            items.push(item);
        });
        list.replaceChildren(...items);
    }
    $('palette-search').addEventListener('input', buildPalette);
    buildPalette();

    // ─── Canvas drop ───
    canvas.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    canvas.addEventListener('drop', (e) => {
        e.preventDefault();
        const z = parseInt(e.dataTransfer.getData('text/plain'), 10);
        if (reacting || !LAB_ELEMENTS.includes(z)) return;
        const p = view.toLocal(e);
        addAtom(z, p.x, p.y);
    });

    // ─── Add / remove atoms ───
    function addAtom(z, x, y) {
        saveUndo();
        const atom = addAtomSilent(z, x, y);
        clampAtom(atom);
        selectedAtom = atom;
        updateBondInfo();
        invalidate();
    }

    function addAtomSilent(z, x, y) {
        const atom = { id: nextId++, z, x, y, bonds: [], charge: 0 };
        atoms.push(atom);
        return atom;
    }

    function removeAtom(atom) {
        saveUndo();
        for (let i = bonds.length - 1; i >= 0; i--) {
            if (bonds[i].a === atom || bonds[i].b === atom) {
                const other = bonds[i].a === atom ? bonds[i].b : bonds[i].a;
                other.bonds = other.bonds.filter(b => b !== bonds[i]);
                bonds.splice(i, 1);
            }
        }
        atoms.splice(atoms.indexOf(atom), 1);
        updateBondInfo();
        invalidate();
    }

    function makeBond(a, b, order, type) {
        const bond = { a, b, order, type: type || determineBondType(a.z, b.z), energy: getBondEnergy(a.z, b.z, order), ionicPct: ionicCharacter(a.z, b.z) };
        bonds.push(bond);
        a.bonds.push(bond);
        b.bonds.push(bond);
        return bond;
    }

    // ─── Smart bond engine (free building) ───
    function trySmartBond(newAtom) {
        let avail = getAvailableBonds(newAtom);
        if (avail <= 0) return;
        const candidates = [];
        for (const other of atoms) {
            if (other === newAtom || getAvailableBonds(other) <= 0 || !canBond(newAtom.z, other.z)) continue;
            if (bonds.some(b => (b.a === newAtom && b.b === other) || (b.a === other && b.b === newAtom))) continue;
            const dist = Math.hypot(other.x - newAtom.x, other.y - newAtom.y);
            if (dist < BOND_DIST) candidates.push({ atom: other, dist });
        }
        candidates.sort((a, b) => a.dist - b.dist);
        for (const c of candidates) {
            if (avail <= 0) break;
            const otherAvail = getAvailableBonds(c.atom);
            if (otherAvail <= 0) continue;
            const order = Math.min(calculateBondOrder(newAtom.z, c.atom.z), avail, otherAvail);
            if (order <= 0) continue;
            const bond = makeBond(newAtom, c.atom, order);
            avail -= order;
            if (bond.type === 'ionic') {
                const p1 = getProps(newAtom.z), p2 = getProps(c.atom.z);
                if (p1.isMetal) { newAtom.charge = p1.valence; c.atom.charge = -p1.valence; }
                else { c.atom.charge = p2.valence; newAtom.charge = -p2.valence; }
            }
        }
    }

    // ─── Pointer interaction ───
    function getAtomAt(x, y) {
        for (let i = atoms.length - 1; i >= 0; i--) {
            const a = atoms[i], r = atomRadius(a.z);
            if ((a.x - x) ** 2 + (a.y - y) ** 2 < r * r) return a;
        }
        return null;
    }

    canvas.addEventListener('pointerdown', event => {
        if (reacting || !event.isPrimary || (event.button !== 0 && event.button !== 2)) return;
        const { x, y } = view.toLocal(event);
        const atom = getAtomAt(x, y);
        if (event.button === 2) {
            if (atom) removeAtom(atom);
            return;
        }
        if (!atom) {
            addAtom(Number(elementPicker.value), x, y);
            return;
        }
        selectedAtom = dragging = atom;
        dragSaved = false;
        dragOffX = atom.x - x;
        dragOffY = atom.y - y;
        canvas.setPointerCapture(event.pointerId);
        updateCanvasControls();
        invalidate();
    });
    canvas.addEventListener('pointermove', event => {
        if (reacting) return;
        const { x, y } = view.toLocal(event);
        if (dragging && canvas.hasPointerCapture(event.pointerId)) {
            if (!dragSaved && Math.hypot(x + dragOffX - dragging.x, y + dragOffY - dragging.y) > 3) {
                saveUndo();
                dragSaved = true;
            }
            if (dragSaved) moveAtom(dragging, x + dragOffX, y + dragOffY);
        } else if (event.pointerType === 'mouse') {
            const hit = getAtomAt(x, y);
            canvas.style.cursor = hit ? 'grab' : 'crosshair';
            if (hit !== hoveredAtom) { hoveredAtom = hit; invalidate(); }
        }
    });
    canvas.addEventListener('lostpointercapture', () => { dragging = null; invalidate(); });
    canvas.addEventListener('pointerleave', () => { if (hoveredAtom) { hoveredAtom = null; invalidate(); } });
    canvas.addEventListener('keydown', event => {
        if (!selectedAtom || reacting) return;
        if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault();
            removeAtom(selectedAtom);
            return;
        }
        const step = event.shiftKey ? 30 : 10;
        const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
        if (!delta) return;
        event.preventDefault();
        saveUndo();
        moveAtom(selectedAtom, selectedAtom.x + delta[0], selectedAtom.y + delta[1]);
        summary.textContent = `Moved ${getElementInfo(selectedAtom.z).name} to ${Math.round(selectedAtom.x)}, ${Math.round(selectedAtom.y)}.`;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    function clampAtom(atom) {
        const r = atomRadius(atom.z);
        atom.x = Math.max(r, Math.min(view.width - r, atom.x));
        atom.y = Math.max(r, Math.min(view.height - r, atom.y));
    }

    function moveAtom(atom, x, y) {
        atom.x = x; atom.y = y;
        clampAtom(atom);
        invalidate();
    }

    // ─── Undo / clear ───
    function saveUndo() {
        undoStack.push({
            atoms: atoms.map(a => ({ id: a.id, z: a.z, x: a.x, y: a.y, charge: a.charge, bonds: [] })),
            bonds: bonds.map(b => ({ aId: b.a.id, bId: b.b.id, order: b.order, type: b.type, energy: b.energy, ionicPct: b.ionicPct })),
        });
        if (undoStack.length > 20) undoStack.shift();
    }

    function undo() {
        if (undoStack.length === 0 || reacting) return;
        const snap = undoStack.pop();
        atoms.length = 0; bonds.length = 0;
        snap.atoms.forEach(a => atoms.push(a));
        snap.bonds.forEach(b => {
            const a = atoms.find(at => at.id === b.aId);
            const bAt = atoms.find(at => at.id === b.bId);
            if (a && bAt) {
                const bond = { a, b: bAt, order: b.order, type: b.type, energy: b.energy, ionicPct: b.ionicPct };
                bonds.push(bond);
                a.bonds.push(bond);
                bAt.bonds.push(bond);
            }
        });
        updateBondInfo();
        invalidate();
    }
    $('btn-undo').addEventListener('click', undo);

    $('btn-clear').addEventListener('click', () => {
        if (reacting) return;
        saveUndo();
        atoms.length = 0; bonds.length = 0; particles.length = 0;
        activePreset = null;
        lastOverlay = null;
        ['equation-section', 'balancer-section', 'bond-info-section', 'energy-overlay', 'thermo-section', 'deep-section']
            .forEach(id => { $(id).hidden = true; });
        markActivePreset();
        writeState();
        updateCanvasControls();
        invalidate();
        emit('change');
    });

    // ═══════════════════════════════════════════════════════════════
    // THERMODYNAMICS, KINETICS AND EQUILIBRIUM
    // ═══════════════════════════════════════════════════════════════

    const model = {};   // latest computed values (also exposed via ChemVerseHost)

    function compute() {
        const preset = activePreset;
        if (!preset) return null;
        const d = presetData(preset);
        const T = parseFloat(tempSlider.value);
        const cpInfo = TH.deltaCp(preset.equation);
        const dCp = cpInfo.dCp;
        const useCp = cpMode && dCp !== null;
        const dHT = useCp ? TH.enthalpyAt(d.dH, dCp, T) : d.dH;
        const dST = useCp ? TH.entropyAt(d.dS, dCp, T) : d.dS;
        const dG = TH.gibbs(dHT, dST, T);
        const lnK = TH.lnK(dG, T);
        const bond = TH.bondEnergyDH(preset, getBondEnergy);
        const order = kineticsOrder ?? d.order;
        const catalysed = !!(catBox.checked && d.catalyst);
        const Ea = catalysed ? d.catalyst.Ea : d.Ea;
        const k = TH.rateConstant(d.A, Ea, T);
        const A0 = Math.min(10, Math.max(0.01, parseFloat(a0Input.value) || 1));
        const P0 = Math.min(1000, Math.max(0.01, parseFloat(p0Input.value) || 1));
        Object.assign(model, {
            preset: preset.name, T, dH: d.dH, dS: d.dS, dG, lnK, K: Math.exp(lnK),
            dCp, cpMode: useCp, dHT, dST,
            crossoversCp: dCp !== null ? TH.crossoversCp(d.dH, d.dS, dCp, 200, 2000) : null,
            dHbond: bond.dH, broken: bond.broken, formed: bond.formed,
            crossover: TH.crossoverT(d.dH, d.dS),
            Ea, EaUncat: d.Ea, EaCat: d.catalyst ? d.catalyst.Ea : null, catalysed,
            order, A: d.A, k, A0, halfLife: TH.halfLife(order, k, A0),
            speedup: d.catalyst ? TH.catalystSpeedup(d.Ea, d.catalyst.Ea, T) : null,
            P0, ice: TH.solveICE(preset.equation, lnK, P0), data: d,
        });
        return model;
    }

    function setThermo(id, value, cls) {
        const item = $(id);
        item.querySelector('.thermo-value').textContent = value;
        item.className = 'thermo-item' + (cls ? ' ' + cls : '') + (id === 'thermo-spont' ? ' thermo-spontaneity' : '');
    }

    function updateUnitLabels() {
        document.querySelectorAll('[data-unit-kind="energy"]').forEach(n => { n.textContent = eUnit(); });
        document.querySelectorAll('[data-unit-kind="entropy"]').forEach(n => { n.textContent = TH.entropyLabel(unit); });
        document.querySelectorAll('.unit-btn[data-unit]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.unit === unit)));
    }

    function updateThermo() {
        const m = compute();
        if (!m) return;
        $('thermo-section').hidden = false;
        $('deep-section').hidden = false;
        tempDisplay.textContent = m.T + ' K';
        updateUnitLabels();

        setThermo('thermo-dh', fmtE(m.dH), m.dH < 0 ? 'exo' : 'endo');
        setThermo('thermo-dh-bond', fmtE(m.dHbond), m.dHbond < 0 ? 'exo' : 'endo');
        setThermo('thermo-ds', TH.entropy(m.dS, unit).toFixed(1), m.dS > 0 ? 'endo' : 'exo');
        setThermo('thermo-dg', fmtE(m.dG), m.dG < 0 ? 'exo' : 'endo');
        setThermo('thermo-keq', fmtLn(m.lnK), '');
        setThermo('thermo-dcp', m.dCp === null ? 'n/a' : TH.entropy(m.dCp, unit).toFixed(1), '');
        $('thermo-dg').querySelector('.thermo-label').textContent = m.cpMode ? 'ΔG°(T), with ΔCp' : 'ΔG°(T)';
        const cpLine = $('thermo-cp-line');
        cpLine.textContent = m.dCp === null ? 'No heat-capacity data for this reaction: ΔH° and ΔS° are held constant.'
            : m.cpMode ? `At ${m.T} K: ΔH°(T) = ${fmtEU(m.dHT)}, ΔS°(T) = ${TH.entropy(m.dST, unit).toFixed(1)} ${TH.entropyLabel(unit)}.`
                : `ΔH° and ΔS° held at their 298 K values (ΔCp° ignored).`;
        setThermo('thermo-ea', fmtE(m.Ea) + (m.catalysed ? ' (cat.)' : ''), '');

        const spontVal = $('thermo-spont').querySelector('.thermo-value');
        if (Math.abs(m.lnK) < 0.1) {
            spontVal.textContent = 'K near 1';
            spontVal.className = 'thermo-value equilibrium';
        } else if (m.dG < 0) {
            spontVal.textContent = 'Products favored';
            spontVal.className = 'thermo-value spontaneous';
        } else {
            spontVal.textContent = 'Reactants favored';
            spontVal.className = 'thermo-value non-spontaneous';
        }
        const cross = $('thermo-crossover');
        if (m.cpMode) {
            const roots = m.crossoversCp;
            cross.textContent = roots.length
                ? `With ΔCp, ΔG° changes sign near ${roots.map(r => Math.round(r) + ' K').join(' and ')} (200–2000 K).`
                : `With ΔCp, ΔG° keeps its sign from 200 to 2000 K: ${m.dG < 0 ? 'products' : 'reactants'} favoured throughout.`;
        } else if (m.crossover !== null) {
            cross.textContent = `ΔG° changes sign near ${Math.round(m.crossover)} K (ΔH°/ΔS°): ` +
                (m.dH < 0 ? 'products favoured below it.' : 'products favoured above it.');
        } else {
            cross.textContent = m.dH < 0 ? 'ΔH° < 0 and ΔS° > 0: products favoured at every T.' : 'ΔH° > 0 and ΔS° < 0: reactants favoured at every T.';
        }
        $('thermo-live').textContent = `At ${m.T} K, ΔG° = ${fmtEU(m.dG)}, K = ${fmtLn(m.lnK)}. ${spontVal.textContent}.`;

        drawEnergy();
        updateBondComparison(m);
        updateKinetics(m);
        updateICE(m);
        emit('change');
    }

    // ─── Energy diagram ───
    const energyCanvas = $('energy-diagram');
    const energyView = CV.canvas.setup(energyCanvas, { aspect: 300 / 190, onResize: () => drawEnergy() });
    const energyA11y = CV.canvas.a11y(energyCanvas, { label: 'Reaction energy diagram' });

    function drawEnergy() {
        if (!activePreset || !model.preset) return;
        ReactionEnergy.draw(energyView.ctx, energyView.width, energyView.height, {
            dH: TH.energy(model.dH, unit),
            Ea: TH.energy(model.EaUncat, unit),
            EaCat: model.EaCat === null ? null : TH.energy(model.EaCat, unit),
            catalysed: model.catalysed,
            unit,
            format: v => v.toFixed(0),
        });
        energyA11y.update(`Energy profile: reactants at 0, transition state ${fmtEU(model.Ea)} above them` +
            (model.EaCat !== null ? ` (catalysed path ${fmtEU(model.EaCat)})` : '') +
            `, products at ${fmtEU(model.dH)}.`);
    }

    // ─── Bond-energy ΔH vs tabulated ΔH ───
    function updateBondComparison(m) {
        const bars = $('dh-bars');
        const max = Math.max(Math.abs(m.dH), Math.abs(m.dHbond)) || 1;
        const row = (label, value, cls) => {
            const r = el('div', 'dh-row');
            const track = el('div', 'dh-track');
            const fill = el('div', 'dh-fill ' + cls);
            fill.style.width = (Math.abs(value) / max * 100).toFixed(1) + '%';
            track.append(fill);
            r.append(el('span', 'dh-name', label), track, el('span', 'dh-num', fmtEU(value)));
            return r;
        };
        bars.replaceChildren(
            row('Tabulated ΔH° (ΔfH° data)', m.dH, 'tab'),
            row('Bond-enthalpy estimate', m.dHbond, 'bond'),
            el('p', 'dh-sum', `Bonds broken ${fmtE(m.broken)} − bonds formed ${fmtE(m.formed)} = ${fmtEU(m.dHbond)}`));
        const gap = m.dHbond - m.dH;
        const pct = Math.abs(gap / m.dH) * 100;
        $('dh-gap').textContent = `Gap: ${gap > 0 ? '+' : ''}${fmtEU(gap)} (${pct.toFixed(0)} % of ΔH°). ` +
            (pct < 5 ? 'Close agreement: every species is a gas made of ordinary covalent bonds.' : 'Why they differ:');
        const reasons = TH.gapReasons(activePreset);
        $('dh-reasons').replaceChildren(...reasons.map(r => el('li', '', r)));
    }

    // ─── Kinetics ───
    const kinCanvas = $('kinetics-chart');
    const kinView = CV.canvas.setup(kinCanvas, { aspect: 420 / 230, onResize: () => drawKinetics() });
    const kinA11y = CV.canvas.a11y(kinCanvas, { label: 'Concentration against time' });

    function kineticSpecies() {
        const eq = TH.parseEquation(activePreset.equation);
        const r = eq.reactants.find(s => s.phase !== 's') || eq.reactants[0];
        const p = eq.products.find(s => s.phase !== 's') || eq.products[0];
        return { r, p, ratio: p.coef / r.coef };
    }

    function updateKinetics(m) {
        orderSelect.value = String(m.order);
        const d = m.data;
        catBox.disabled = !d.catalyst;
        $('kin-cat-label').textContent = d.catalyst ? `Catalyst: ${d.catalyst.name}` : 'Catalyst: none listed for this reaction';
        const kUnits = m.order === 1 ? 's⁻¹' : m.order === 0 ? 'M s⁻¹' : 'M⁻¹ s⁻¹';
        $('kin-k').textContent = `${CV.fmt.num(m.k, 3)} ${kUnits}`;
        $('kin-half').textContent = fmtTime(m.halfLife);
        $('kin-speed').textContent = m.speedup === null ? '—' : `× ${CV.fmt.num(m.speedup, 3)} (Eₐ ${fmtE(m.EaUncat)} → ${fmtE(m.EaCat)})`;
        const sp = kineticSpecies();
        $('kin-note').textContent = `Rate = −(1/${sp.r.coef}) d[${sp.r.formula}]/dt, here modelled as −d[A]/dt = k[A]${m.order === 1 ? '' : sup(m.order)} with A = ${sp.r.formula}. ` +
            `A = ${CV.fmt.num(m.A, 2)} (same with and without catalyst). ` +
            (d.illustrative ? 'Eₐ and A for this preset are illustrative.' : 'Eₐ values are textbook data; A is illustrative.');
        drawKinetics();
    }

    function drawKinetics() {
        if (!activePreset || !model.preset) return;
        const m = model;
        const g = kinView.ctx, w = kinView.width, h = kinView.height;
        g.clearRect(0, 0, w, h);
        const tEnd = TH.timeWindow(m.order, m.k, m.A0);
        const tu = timeUnit(tEnd);
        const sp = kineticSpecies();
        const yMax = m.A0 * Math.max(1, sp.ratio);
        const box = { x: 54, y: 24, w: w - 70, h: h - 70 };
        const map = CV.chart.axes(g, box, {
            xRange: [0, tEnd / tu.div], yRange: [0, yMax * 1.05],
            xLabel: `Time (${tu.label})`, yLabel: 'Conc. (M)', ticks: { x: 4, y: 4 },
        });
        const series = TH.concentrationSeries(m.order, m.k, m.A0, tEnd, 160);
        CV.chart.line(g, map, series.map(([t, c]) => [t / tu.div, c]), { color: C.accent, width: 2.5 });
        CV.chart.line(g, map, series.map(([t, c]) => [t / tu.div, sp.ratio * (m.A0 - c)]), { color: C['data-orange'], width: 2, dash: [6, 4] });
        // half-life marker
        const th = m.halfLife / tu.div;
        if (th <= tEnd / tu.div) {
            g.save();
            g.strokeStyle = C.muted;
            g.setLineDash([2, 3]);
            g.beginPath();
            g.moveTo(map.x(th), box.y);
            g.lineTo(map.x(th), box.y + box.h);
            g.stroke();
            g.restore();
            g.fillStyle = C['muted-strong'];
            g.font = font(10, 500, 'body');
            g.textAlign = 'left';
            g.textBaseline = 'top';
            g.fillText('t½', map.x(th) + 3, box.y + 2);
        }
        // legend
        g.font = font(11, 600, 'body');
        g.textBaseline = 'middle';
        g.textAlign = 'left';
        g.fillStyle = C.accent;
        g.fillText('[' + sp.r.formula + ']', box.x + 4, 10);
        g.fillStyle = C['text-orange'];
        g.fillText('[' + sp.p.formula + '] formed', box.x + 70, 10);
        kinA11y.update(`[${sp.r.formula}] falls from ${CV.fmt.num(m.A0, 3)} M with half-life ${fmtTime(m.halfLife)} ` +
            `(${['zeroth', 'first', 'second'][m.order]} order, k = ${CV.fmt.num(m.k, 3)} at ${m.T} K${m.catalysed ? ', catalysed' : ''}).`);
    }

    // ─── ICE table ───
    function updateICE(m) {
        const ice = m.ice;
        const head = $('ice-head'), body = $('ice-body');
        if (ice.gasFree || !ice.rows.length) {
            head.replaceChildren();
            body.replaceChildren();
            $('ice-result').textContent = 'No gaseous species: K involves only pure phases.';
            return;
        }
        const th = (t, scope) => { const c = el('th', '', t); if (scope) c.scope = scope; return c; };
        head.replaceChildren(th('bar', 'col'), ...ice.rows.map(r => th(`${r.formula}`, 'col')));
        const mk = (label, vals) => { const tr = el('tr'); tr.append(th(label, 'row'), ...vals.map(v => el('td', '', v))); return tr; };
        body.replaceChildren(
            mk('I', ice.rows.map(r => CV.fmt.num(r.p0, 3))),
            mk('C', ice.rows.map(r => (r.change > 0 ? '+' : r.change < 0 ? '−' : '') + CV.fmt.num(Math.abs(r.change), 3))),
            mk('E', ice.rows.map(r => fmtLog10(r.log10p, 3))));

        const sp = TH.parseEquation(activePreset.equation);
        let text;
        if (ice.unbounded) {
            const gasP = ice.rows[0];
            const condensed = sp.reactants.map(s => s.formula).join(' + ');
            text = gasP.log10p > Math.log10(Math.max(1000, m.P0 * 100))
                ? `K = ${fmtLn(m.lnK)}: the equilibrium p(${gasP.formula}) would be ${fmtLog10(gasP.log10p)} bar, far above any real pressure, so the reaction runs until ${condensed} is used up.`
                : `Equilibrium p(${gasP.formula}) = ${fmtLog10(gasP.log10p)} bar at ${m.T} K.`;
        } else {
            const pct = ice.fraction * 100;
            const pctText = ice.complete ? '> 99.9999 %' : pct >= 99.99 ? pct.toFixed(4) + ' %' : CV.fmt.num(pct, 3) + ' %';
            text = `Q starts at ${ice.rows.some(r => r.nu > 0) ? '0' : fmtLn(-Math.log(m.P0))}, below K = ${fmtLn(m.lnK)}, so the mixture reacts forward. ` +
                `At equilibrium ${pctText} of the limiting reactant has reacted (x = ${CV.fmt.num(ice.x, 4)} bar).`;
        }
        $('ice-result').textContent = text;
    }

    // ─── Controls ───
    tempSlider.addEventListener('input', () => {
        tempDisplay.textContent = tempSlider.value + ' K';
        if (activePreset) updateThermo();
        writeState();
    });
    catBox.addEventListener('change', () => { if (activePreset) updateThermo(); writeState(); });

    function setCpMode(on) {
        cpMode = !!on;
        document.querySelectorAll('.cp-btn').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.cp === '1') === cpMode)));
        if (activePreset) updateThermo();
        writeState();
    }
    document.querySelectorAll('.cp-btn').forEach(b => b.addEventListener('click', () => setCpMode(b.dataset.cp === '1')));
    orderSelect.addEventListener('change', () => {
        kineticsOrder = Number(orderSelect.value);
        if (activePreset) updateThermo();
        writeState();
    });
    [a0Input, p0Input].forEach(inp => inp.addEventListener('change', () => { if (activePreset) updateThermo(); writeState(); }));

    function setUnit(u) {
        unit = u === 'kcal' ? 'kcal' : 'kJ';
        CV.prefs.set('energyUnit', unit);
        updateUnitLabels();
        refreshPresetLabels();
        if (activePreset) {
            showEquationDH();
            updateThermo();
        }
        if (lastOverlay) showEnthalpy(lastOverlay.dH, 1, lastOverlay.dHbond);
        updateBondInfo();
        invalidate();
    }
    document.querySelectorAll('.unit-btn[data-unit]').forEach(b => b.addEventListener('click', () => setUnit(b.dataset.unit)));

    function writeState() {
        const order = kineticsOrder === null ? '' : String(kineticsOrder);
        CV.state.write({
            rx: activePreset ? slug(activePreset.name) : '',
            T: parseFloat(tempSlider.value), cat: catBox.checked, ord: order, cp: cpMode,
            p0: parseFloat(p0Input.value) || 1, a0: parseFloat(a0Input.value) || 1,
        }, { defaults: DEFAULTS });
    }

    // ═══════════════════════════════════════════════════════════════
    // REACT — product-aware reaction with enthalpy
    // ═══════════════════════════════════════════════════════════════

    function react() {
        if (atoms.length < 2 || reacting) return;
        if (activePreset) {
            runPresetReaction();
        } else {
            saveUndo();
            bonds.length = 0;
            atoms.forEach(a => { a.bonds = []; a.charge = 0; });
            atoms.forEach(a => trySmartBond(a));
            updateBondInfo();
            summary.textContent = `Reacted: ${atoms.length} atoms, ${bonds.length} bonds.`;
            invalidate();
        }
    }
    $('btn-react').addEventListener('click', react);

    const ease = t => t * t * (3 - 2 * t);
    const PHASES = [600, 900, 600, 800];   // scatter, assemble, bond, show ΔH (ms)

    function runPresetReaction() {
        reacting = true;
        saveUndo();
        const preset = activePreset;
        const d = presetData(preset);
        const bond = TH.bondEnergyDH(preset, getBondEnergy);

        const startPositions = atoms.map(a => ({ x: a.x, y: a.y }));
        const groups = [];
        const pool = {};
        atoms.forEach(a => { (pool[a.z] = pool[a.z] || []).push(a); });
        for (const product of preset.products) {
            for (let pi = 0; pi < product.count; pi++) {
                const refs = [];
                let valid = true;
                for (const z of product.atoms) {
                    if (!pool[z] || pool[z].length === 0) { valid = false; break; }
                    refs.push(pool[z].shift());
                }
                if (valid) groups.push({ atomRefs: refs, blueprint: product });
            }
        }

        bonds.length = 0;
        atoms.forEach(a => { a.bonds = []; a.charge = 0; });

        const scatter = atoms.map(a => ({ x: a.x + (Math.random() - 0.5) * 80, y: a.y + (Math.random() - 0.5) * 80 }));
        const targets = new Map();
        groups.forEach((group, gi) => {
            const center = groupCenter(gi, groups.length);
            group.atomRefs.forEach((atom, i) => {
                const layout = group.blueprint.layout[i];
                targets.set(atom.id, { x: center.x + layout.x, y: center.y + layout.y });
            });
        });
        atoms.forEach(a => { if (!targets.has(a.id)) targets.set(a.id, { x: a.x, y: a.y }); });

        anim = { t0: null, startPositions, scatter, targets, groups, bondsFormed: false, dH: d.dH, dHbond: bond.dH };
        updateCanvasControls();
        if (CV.prefs.reducedMotion()) {
            // No motion: jump straight to the products.
            atoms.forEach(a => { const t = targets.get(a.id); a.x = t.x; a.y = t.y; });
            formProductBonds(anim, false);
            finishReaction();
            invalidate();
            return;
        }
        loop.start();
    }

    function formProductBonds(a, withParticles) {
        a.bondsFormed = true;
        a.groups.forEach(group => {
            const bp = group.blueprint;
            bp.bonds.forEach(([ai, bi, order], idx) => {
                const atomA = group.atomRefs[ai], atomB = group.atomRefs[bi];
                const type = (bp.bondTypes && bp.bondTypes[idx]) || determineBondType(atomA.z, atomB.z);
                makeBond(atomA, atomB, order, type);
                if (type === 'ionic') {
                    const p1 = getProps(atomA.z), p2 = getProps(atomB.z);
                    if (p1.isMetal) { atomA.charge = Math.min(p1.valence, order); atomB.charge = -Math.min(p1.valence, order); }
                    else if (p2.isMetal) { atomB.charge = Math.min(p2.valence, order); atomA.charge = -Math.min(p2.valence, order); }
                }
            });
        });
        if (withParticles) spawnReactionParticles(a.dH, view.width / 2, view.height / 2);
    }

    function stepAnimation(now) {
        const a = anim;
        if (a.t0 === null) a.t0 = now;
        const elapsed = now - a.t0;
        const [P1, P2, P3, P4] = PHASES;
        if (elapsed < P1) {
            const t = ease(elapsed / P1);
            atoms.forEach((at, i) => {
                at.x = a.startPositions[i].x + (a.scatter[i].x - a.startPositions[i].x) * t;
                at.y = a.startPositions[i].y + (a.scatter[i].y - a.startPositions[i].y) * t;
            });
        } else if (elapsed < P1 + P2) {
            const t = ease((elapsed - P1) / P2);
            atoms.forEach((at, i) => {
                const target = a.targets.get(at.id);
                at.x = a.scatter[i].x + (target.x - a.scatter[i].x) * t;
                at.y = a.scatter[i].y + (target.y - a.scatter[i].y) * t;
            });
        } else if (elapsed < P1 + P2 + P3) {
            atoms.forEach(at => { const t = a.targets.get(at.id); at.x = t.x; at.y = t.y; });
            if (!a.bondsFormed) formProductBonds(a, true);
        } else if (elapsed < P1 + P2 + P3 + P4) {
            if (!a.bondsFormed) formProductBonds(a, true);
            showEnthalpy(a.dH, ease((elapsed - P1 - P2 - P3) / P4), a.dHbond);
        } else {
            if (!a.bondsFormed) formProductBonds(a, true);
            finishReaction();
        }
    }

    function finishReaction() {
        const a = anim;
        anim = null;
        reacting = false;
        showEnthalpy(a.dH, 1, a.dHbond);
        updateBondInfo();
        updateThermo();
        summary.textContent = `Reacted: ${activePreset.equation}. ΔH° = ${fmtEU(a.dH)}.`;
        emit('react');
    }

    // ─── Enthalpy overlay ───
    function showEnthalpy(dH, t, dHbond) {
        lastOverlay = { dH, dHbond };
        const overlay = $('energy-overlay');
        overlay.hidden = false;
        const fill = $('energy-bar-fill');
        const typeEl = $('energy-type');
        const val = TH.energy(dH * t, unit);
        const label = `ΔH° = ${Math.round(val)} ${eUnit()}`;
        // Only announce the final value: the label is a live region.
        const labelEl = $('energy-label');
        labelEl.setAttribute('aria-live', t >= 1 ? 'polite' : 'off');
        labelEl.textContent = label;
        fill.style.width = Math.min(Math.abs(dH * t) / 1700 * 100, 100) + '%';
        const bondNote = dHbond === undefined ? '' : ` (bond estimate ${Math.round(TH.energy(dHbond, unit))})`;
        if (dH < 0) {
            fill.className = 'energy-bar-fill exothermic';
            typeEl.textContent = 'Exothermic: energy released' + bondNote;
            typeEl.className = 'energy-type exo';
        } else {
            fill.className = 'energy-bar-fill endothermic';
            typeEl.textContent = 'Endothermic: energy absorbed' + bondNote;
            typeEl.className = 'energy-type endo';
        }
    }

    // ─── Reaction particles ───
    function spawnReactionParticles(dHkJ, cx, cy) {
        const isExo = dHkJ < 0;
        const count = Math.min(Math.abs(dHkJ) / 20, 40);
        const base = isExo ? [C['data-orange'], C['data-red'], C['data-amber']] : [C['data-blue'], C['data-teal']];
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 1 + Math.random() * 3;
            particles.push({
                x: cx + (Math.random() - 0.5) * 100,
                y: cy + (Math.random() - 0.5) * 100,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 60 + Math.random() * 40,
                maxLife: 100,
                color: base[i % base.length],
                size: 2 + Math.random() * 3,
            });
        }
    }

    function stepParticles(dt) {
        const f = dt * 60;   // the motion constants were tuned per 60 Hz frame
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx * f; p.y += p.vy * f;
            p.vy += 0.02 * f;
            p.life -= f;
            if (p.life <= 0) particles.splice(i, 1);
        }
    }

    // ─── Bond info panel ───
    function updateBondInfo() {
        updateCanvasControls();
        const section = $('bond-info-section');
        const content = $('bond-info-content');
        if (bonds.length === 0) {
            section.hidden = true;
            content.replaceChildren();
            return;
        }
        section.hidden = false;
        const grid = el('div', 'bond-info-grid');
        const seen = new Set();
        bonds.forEach(b => {
            const el1 = getElementInfo(b.a.z), el2 = getElementInfo(b.b.z);
            const key = `${Math.min(b.a.z, b.b.z)}-${Math.max(b.a.z, b.b.z)}-${b.order}`;
            if (seen.has(key)) return;
            seen.add(key);
            const orderStr = b.order === 1 ? 'Single' : b.order === 2 ? 'Double' : 'Triple';
            const typeStr = b.type === 'ionic' ? 'Ionic' : b.type === 'polar' ? 'Polar Covalent' : 'Nonpolar Covalent';
            const row = el('div', 'bond-info-row');
            const glyph = b.order === 3 ? '≡' : b.order === 2 ? '═' : '─';
            const details = el('div', 'bond-details');
            details.append(el('span', 'bond-tag ' + b.type, typeStr), el('span', 'bond-tag order', orderStr));
            const nums = el('div', 'bond-numbers');
            const e = el('span', '', `${Math.round(TH.energy(b.energy || 0, unit))} ${eUnit()}`);
            e.title = 'Mean bond enthalpy';
            const ion = el('span', '', `${b.ionicPct || 0}% ionic`);
            ion.title = 'Ionic character';
            nums.append(e, ion);
            row.append(el('div', 'bond-pair', `${el1.symbol}${glyph}${el2.symbol}`), details, nums);
            grid.append(row);
        });
        const shapes = [];
        atoms.forEach(a => {
            if (a.bonds.length >= 2) {
                const shape = getMolecularShape(a);
                if (shape) shapes.push(el('div', 'vsepr-label', `${getElementInfo(a.z).symbol}: ${shape.shape} (${shape.angle}°)`));
            }
        });
        content.replaceChildren(grid, ...shapes);
    }

    // ─── Presets ───
    function groupCenter(index, count) {
        const width = view.width, height = view.height;
        const columns = Math.min(count, Math.max(1, Math.floor(width / 110)));
        const rows = Math.ceil(count / columns);
        const row = Math.floor(index / columns);
        const inRow = Math.min(columns, count - row * columns);
        return { x: ((index % columns) + 0.5) * width / inRow, y: (row + 0.5) * height / rows };
    }

    function showEquationDH() {
        const d = presetData(activePreset);
        const dhEl = $('eq-dh');
        dhEl.textContent = `ΔH° = ${fmtEU(d.dH)}`;
        dhEl.className = 'equation-dh ' + (d.dH < 0 ? 'exo' : 'endo');
    }

    function loadPreset(idx, opts) {
        if (reacting) return;
        const preset = PRESET_REACTIONS[idx];
        if (!preset) return;
        activePreset = preset;
        atoms.length = 0; bonds.length = 0; particles.length = 0;
        undoStack.length = 0;
        lastOverlay = null;
        if (!(opts && opts.keepKinetics)) { kineticsOrder = null; catBox.checked = false; }

        const totalGroups = preset.reactantMolecules.reduce((n, mol) => n + mol.count, 0);
        let groupIndex = 0;
        for (const mol of preset.reactantMolecules) {
            for (let mi = 0; mi < mol.count; mi++) {
                const center = groupCenter(groupIndex++, totalGroups);
                const molAtoms = mol.atoms.map((z, ai) => {
                    const angle = mol.atoms.length > 1 ? (ai / mol.atoms.length) * Math.PI * 2 : 0;
                    const spread = mol.atoms.length > 1 ? 28 : 0;
                    return addAtomSilent(z, center.x + Math.cos(angle) * spread, center.y + Math.sin(angle) * spread);
                });
                (mol.bonds || []).forEach(([ai, bi, order]) => makeBond(molAtoms[ai], molAtoms[bi], order));
            }
        }

        $('equation-section').hidden = false;
        $('eq-text').textContent = preset.equation;
        $('eq-name').textContent = preset.name + ' — ' + preset.type;
        showEquationDH();
        $('eq-geometry').textContent = preset.geometry || '';
        $('eq-hybrid').textContent = preset.hybridization || '';
        $('energy-overlay').hidden = true;

        markActivePreset();
        buildBalancer(preset);
        updateBondInfo();
        updateThermo();
        writeState();
        invalidate();
        emit('preset');
    }

    const presetButtons = [];
    function buildPresets() {
        const list = $('preset-list');
        PRESET_REACTIONS.forEach((preset, idx) => {
            const btn = el('button', 'preset-btn');
            btn.type = 'button';
            btn.setAttribute('aria-pressed', 'false');
            const top = el('div', 'preset-top');
            top.append(el('span', 'preset-name', preset.name), el('span', 'preset-type', preset.type));
            const bottom = el('div', 'preset-bottom');
            const dh = el('span', 'preset-dh');
            bottom.append(dh);
            btn.append(top, bottom);
            btn.addEventListener('click', () => loadPreset(idx));
            presetButtons.push({ btn, dh, preset });
            list.append(btn);
        });
        refreshPresetLabels();
    }
    function refreshPresetLabels() {
        presetButtons.forEach(({ dh, preset }) => {
            const v = presetData(preset).dH;
            dh.textContent = `${v > 0 ? '+' : ''}${fmtE(v)} ${unit === 'kcal' ? 'kcal' : 'kJ'}`;
            dh.className = 'preset-dh ' + (v < 0 ? 'exo' : 'endo');
        });
    }
    function markActivePreset() {
        presetButtons.forEach(({ btn, preset }) => btn.setAttribute('aria-pressed', String(preset === activePreset)));
    }

    // ─── Equation balancer ───
    function buildBalancer(preset) {
        $('balancer-section').hidden = false;
        const container = $('balance-terms');
        container.replaceChildren();
        const q = preset.balanceQuestion;
        const allTerms = [];
        const addSide = (formulas) => formulas.forEach((formula, i) => {
            if (i > 0) container.append(el('span', 'balance-operator', '+'));
            const term = createBalanceTerm(formula);
            container.append(term.el);
            allTerms.push(term);
        });
        addSide(Object.keys(q.reactants));
        container.append(el('span', 'balance-arrow', '→'));
        addSide(Object.keys(q.products));

        $('btn-check').onclick = () => {
            const userAnswer = {};
            allTerms.forEach(t => { userAnswer[t.formula] = t.value; });
            const correct = Object.keys(q.answer).every(k => userAnswer[k] === q.answer[k]);
            const fb = $('balance-feedback');
            fb.classList.remove('hidden', 'correct', 'incorrect');
            if (correct) {
                fb.classList.add('correct');
                fb.textContent = 'Perfectly balanced';
                score++;
            } else {
                fb.classList.add('incorrect');
                fb.textContent = 'Not quite: check the atom counts';
                score = Math.max(0, score - 1);
            }
            $('score-num').textContent = score;
        };
        $('balance-feedback').classList.add('hidden');
    }

    function createBalanceTerm(formula) {
        const term = { formula, value: 1, el: null };
        const div = el('div', 'balance-term');
        const minus = el('button', 'coeff-btn', '−');
        minus.type = 'button';
        minus.setAttribute('aria-label', `Decrease coefficient of ${formula}`);
        const val = el('span', 'coeff-value', '1');
        val.setAttribute('aria-live', 'polite');
        const plus = el('button', 'coeff-btn', '+');
        plus.type = 'button';
        plus.setAttribute('aria-label', `Increase coefficient of ${formula}`);
        minus.addEventListener('click', () => { term.value = Math.max(1, term.value - 1); val.textContent = term.value; });
        plus.addEventListener('click', () => { term.value = Math.min(10, term.value + 1); val.textContent = term.value; });
        div.append(minus, val, plus, el('span', 'balance-formula', formula));
        term.el = div;
        return term;
    }

    // ═══════════════════════════════════════════════════════════════
    // CANVAS RENDERING
    // ═══════════════════════════════════════════════════════════════

    function render() {
        const w = view.width, h = view.height;
        ctx.clearRect(0, 0, w, h);

        // Grid dots
        ctx.fillStyle = alpha(C.ink, 0.07);
        for (let gx = 0; gx < w; gx += 40) {
            for (let gy = 0; gy < h; gy += 40) {
                ctx.beginPath();
                ctx.arc(gx, gy, 1, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // ── Bonds ──
        bonds.forEach(bond => {
            const { a, b, order, type } = bond;
            const dx = b.x - a.x, dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            if (dist === 0) return;
            const nx = -dy / dist, ny = dx / dist;
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
            ctx.lineCap = 'round';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            if (type === 'ionic') {
                ctx.setLineDash([4, 6]);
                ctx.strokeStyle = alpha(C['data-amber'], 0.7);
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.font = font(11, 500);
                ctx.fillStyle = C['text-amber'];
                ctx.fillText(`${bond.ionicPct}% ionic`, mx, my - 10);
                return;
            }
            const bondColor = type === 'polar' ? alpha(C.accent, 0.7) : alpha(C.ink, 0.5);
            const glowColor = type === 'polar' ? alpha(C.accent, 0.14) : alpha(C.ink, 0.07);
            for (let i = 0; i < order; i++) {
                const offset = (i - (order - 1) / 2) * 6;
                const ax = a.x + nx * offset, ay = a.y + ny * offset;
                const bx = b.x + nx * offset, by = b.y + ny * offset;
                ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
                ctx.strokeStyle = glowColor; ctx.lineWidth = 6; ctx.stroke();
                ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
                ctx.strokeStyle = bondColor; ctx.lineWidth = 2; ctx.stroke();
            }
            if (type === 'polar') {
                const neg = getEN(a.z) > getEN(b.z) ? a : b, pos = neg === a ? b : a;
                const s = neg === a ? 1 : -1;
                ctx.font = font(12, 500);
                ctx.fillStyle = C['text-blue'];
                ctx.fillText('δ⁻', neg.x + nx * 16 * s, neg.y + ny * 16 * s);
                ctx.fillStyle = C['text-orange'];
                ctx.fillText('δ⁺', pos.x - nx * 16 * s, pos.y - ny * 16 * s);
                ctx.font = font(10, 500);
                ctx.fillStyle = C.muted;
                ctx.fillText(`${bond.ionicPct}%`, mx, my - 10);
            }
            if (bond.energy && !reacting) {
                ctx.font = font(10, 500);
                ctx.fillStyle = C.muted;
                ctx.fillText(`${Math.round(TH.energy(bond.energy, unit))}`, mx, my + 10);
            }
        });

        // ── Atoms ──
        atoms.forEach(atom => {
            const info = getElementInfo(atom.z);
            const color = getElementColor(atom.z);
            const r = atomRadius(atom.z);
            const props = getProps(atom.z);
            const isHot = hoveredAtom === atom || selectedAtom === atom;

            const cloudR = r * 1.8;
            const cloud = ctx.createRadialGradient(atom.x, atom.y, r * 0.3, atom.x, atom.y, cloudR);
            cloud.addColorStop(0, color + '18');
            cloud.addColorStop(0.6, color + '08');
            cloud.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = cloud;
            ctx.beginPath(); ctx.arc(atom.x, atom.y, cloudR, 0, Math.PI * 2); ctx.fill();

            ctx.beginPath();
            ctx.arc(atom.x, atom.y, r, 0, Math.PI * 2);
            ctx.fillStyle = color + (isHot ? '35' : '18');
            ctx.fill();
            ctx.strokeStyle = color + (isHot ? 'cc' : '88');
            ctx.lineWidth = isHot ? 2.5 : 1.5;
            ctx.stroke();
            if (selectedAtom === atom) {
                ctx.setLineDash([3, 3]);
                ctx.strokeStyle = C.accent;
                ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.arc(atom.x, atom.y, r + 4, 0, Math.PI * 2); ctx.stroke();
                ctx.setLineDash([]);
            }

            ctx.fillStyle = C.ink;
            ctx.font = font(Math.max(11, r * 0.7), 700, 'display');
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(info.symbol, atom.x, atom.y - 1);
            ctx.fillStyle = C.muted;
            ctx.font = font(10, 500, 'mono');
            ctx.fillText(atom.z, atom.x, atom.y + r * 0.58);

            // Lone pairs (Lewis dots), placed in the largest gap between bonds
            const usedBonds = atom.bonds.reduce((s, b) => s + b.order, 0);
            const lonePairCount = props.lonePairs || 0;
            if (lonePairCount > 0 && !props.isMetal) {
                const bondAngles = atom.bonds.map(b => {
                    const other = b.a === atom ? b.b : b.a;
                    return Math.atan2(other.y - atom.y, other.x - atom.x);
                });
                for (let lp = 0; lp < lonePairCount; lp++) {
                    let angle;
                    if (bondAngles.length === 0) {
                        angle = (lp / lonePairCount) * Math.PI * 2;
                    } else {
                        const sorted = [...bondAngles].sort((p, q) => p - q);
                        let maxGap = 0, gapStart = 0;
                        for (let gi = 0; gi < sorted.length; gi++) {
                            const next = (gi + 1) % sorted.length;
                            let gap = sorted[next] - sorted[gi];
                            if (next === 0) gap += Math.PI * 2;
                            if (gap > maxGap) { maxGap = gap; gapStart = sorted[gi]; }
                        }
                        angle = gapStart + maxGap * (lp + 1) / (lonePairCount + 1);
                    }
                    const d1 = r + 6, d2 = r + 10, off = 2;
                    const cx = Math.cos(angle), sy = Math.sin(angle);
                    ctx.fillStyle = color + '80';
                    ctx.beginPath();
                    ctx.arc(atom.x + cx * d1 - sy * off, atom.y + sy * d1 + cx * off, 2, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(atom.x + cx * d2 + sy * off, atom.y + sy * d2 - cx * off, 2, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            // Free bonding sites
            const freeBonds = Math.max(0, props.maxBonds - usedBonds);
            if (freeBonds > 0 && !props.isMetal) {
                for (let i = 0; i < freeBonds; i++) {
                    const angle = (i / freeBonds) * Math.PI * 2 - Math.PI / 2;
                    ctx.beginPath();
                    ctx.arc(atom.x + Math.cos(angle) * (r + 8), atom.y + Math.sin(angle) * (r + 8), 2.5, 0, Math.PI * 2);
                    ctx.fillStyle = color + '60';
                    ctx.fill();
                }
            }

            if (atom.charge !== 0) {
                const n = Math.abs(atom.charge);
                const chargeStr = (n === 1 ? '' : n) + (atom.charge > 0 ? '⁺' : '⁻');
                ctx.fillStyle = atom.charge > 0 ? C['text-orange'] : C['text-blue'];
                ctx.font = font(11, 700);
                ctx.textAlign = 'left'; ctx.textBaseline = 'top';
                ctx.fillText(chargeStr, atom.x + r - 6, atom.y - r - 6);
            }

            if (isHot && atom.bonds.length >= 2) {
                const shape = getMolecularShape(atom);
                if (shape) {
                    ctx.fillStyle = C['muted-strong'];
                    ctx.font = font(10, 700);
                    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    ctx.fillText(`${shape.shape} ${shape.angle}°`, atom.x, atom.y - r - 14);
                }
            }
        });

        // ── Drag hint lines ──
        if (dragging && !reacting && getAvailableBonds(dragging) > 0) {
            for (const other of atoms) {
                if (other === dragging || getAvailableBonds(other) <= 0 || !canBond(dragging.z, other.z)) continue;
                if (Math.hypot(other.x - dragging.x, other.y - dragging.y) >= BOND_DIST * 1.5) continue;
                const bondType = determineBondType(dragging.z, other.z);
                ctx.setLineDash([4, 4]);
                ctx.strokeStyle = bondType === 'ionic' ? alpha(C['data-amber'], 0.4) : alpha(C.accent, 0.3);
                ctx.lineWidth = 1;
                ctx.beginPath(); ctx.moveTo(dragging.x, dragging.y); ctx.lineTo(other.x, other.y); ctx.stroke();
                ctx.setLineDash([]);
                ctx.font = font(11, 500);
                ctx.fillStyle = C.muted;
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(bondType, (dragging.x + other.x) / 2, (dragging.y + other.y) / 2 - 8);
            }
        }

        // ── Particles ──
        particles.forEach(p => {
            const a = Math.max(0, p.life / p.maxLife);
            ctx.globalAlpha = a;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1;
    }

    // ─── Keyboard shortcuts ───
    function selectNext() {
        if (!atoms.length) return;
        const i = atoms.indexOf(selectedAtom);
        selectedAtom = atoms[(i + 1) % atoms.length];
        updateCanvasControls();
        invalidate();
    }
    CV.shortcuts.register('r', 'React', react);
    CV.shortcuts.register('u', 'Undo', undo);
    CV.shortcuts.register('n', 'Select the next atom', selectNext);
    CV.shortcuts.register('c', 'Toggle the catalyst', () => {
        if (catBox.disabled) return;
        catBox.checked = !catBox.checked;
        catBox.dispatchEvent(new Event('change'));
    });
    CV.shortcuts.register('k', 'Switch energy units (kJ / kcal)', () => setUnit(unit === 'kJ' ? 'kcal' : 'kJ'));

    // ─── Explain mode ───
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#thermo-dh-bond', 'Bond-enthalpy ΔH',
            'ΔH ≈ Σ(bonds broken) − Σ(bonds formed), using mean gas-phase bond enthalpies. It ignores phase changes and lattice energies, so it can differ from the tabulated ΔH°.');
        ChemExplain.register('#thermo-dg', 'Gibbs energy ΔG°(T)',
            'ΔG° = ΔH° − TΔS°. By default ΔH° and ΔS° are held at their 298 K values (ΔC<sub>p</sub> = 0), a fair approximation over a few hundred kelvin. With the ΔC<sub>p</sub> model they follow Kirchhoff: ΔH°(T) = ΔH° + ΔC<sub>p</sub>(T − 298.15 K), ΔS°(T) = ΔS° + ΔC<sub>p</sub> ln(T/298.15 K).');
        ChemExplain.register('#thermo-dcp', 'Heat-capacity change ΔC<sub>p</sub>°',
            'ΔC<sub>p</sub>° = Σν C<sub>p,m</sub>°(products) − Σν C<sub>p,m</sub>°(reactants) at 298 K (NBS/Atkins data; NIST WebBook). It is taken as constant, and phase changes (water boiling at 373 K, for example) are not modelled.');
        ChemExplain.register('.cp-toggle', 'Temperature model',
            'Constant: ΔH° and ΔS° keep their 298 K values. With ΔC<sub>p</sub>: both are corrected for the heat-capacity change, so ΔG°(T) and K(T) shift further from 298 K.');
        ChemExplain.register('#thermo-keq', 'Equilibrium constant K',
            'K = e<sup>−ΔG°/RT</sup>, with gases relative to 1 bar and pure solids and liquids at activity 1. K &gt; 1 means products are favoured at equilibrium.');
        ChemExplain.register('#thermo-ea', 'Activation energy',
            'The barrier from reactants to the transition state (‡). A catalyst offers a different path with a lower E<sub>a</sub>; it does not change ΔH° or K.');
        ChemExplain.register('#kinetics-card', 'Arrhenius kinetics',
            'k = A e<sup>−E<sub>a</sub>/RT</sup>. Integrated rate laws: [A] = [A]₀ − kt (zeroth), [A]₀e<sup>−kt</sup> (first), 1/[A] = 1/[A]₀ + kt (second).');
        ChemExplain.register('#ice-card', 'ICE table',
            'Initial, Change, Equilibrium partial pressures. The extent x is solved from Q(x) = K. Pure solids and liquids do not appear in Q.');
        ChemExplain.register('.thermo-head .unit-toggle', 'Energy units', '1 kcal = 4.184 kJ (thermochemical calorie). Your choice is remembered.');
    }

    // ─── Host adapter (investigations / external control) ───
    function emit(evt) { (listeners[evt] || []).concat(listeners['*'] || []).forEach(cb => { try { cb(evt, model); } catch (_) { /* listener error */ } }); }
    window.ChemVerseHost = {
        get(name) {
            switch (name) {
                case 'preset': return activePreset ? activePreset.name : null;
                case 'unit': return unit;
                case 'atoms': return atoms.length;
                case 'bonds': return bonds.length;
                case 'catalyst': return catBox.checked;
                case 'cp': return cpMode;
                case 'T': return parseFloat(tempSlider.value);
                case 'fraction': return model.ice ? model.ice.fraction : null;
                default: return model[name];
            }
        },
        set(name, v) {
            switch (name) {
                case 'preset': {
                    const idx = typeof v === 'number' ? v : PRESET_REACTIONS.findIndex(p => p.name === v || slug(p.name) === v);
                    loadPreset(idx);
                    break;
                }
                case 'T': tempSlider.value = v; tempSlider.dispatchEvent(new Event('input')); break;
                case 'unit': setUnit(v); break;
                case 'catalyst': catBox.checked = !!v; catBox.dispatchEvent(new Event('change')); break;
                case 'cp': setCpMode(v); break;
                case 'order': orderSelect.value = String(v); orderSelect.dispatchEvent(new Event('change')); break;
                case 'p0': p0Input.value = v; p0Input.dispatchEvent(new Event('change')); break;
                case 'a0': a0Input.value = v; a0Input.dispatchEvent(new Event('change')); break;
                case 'react': react(); break;
            }
        },
        on(evt, cb) {
            (listeners[evt] = listeners[evt] || []).push(cb);
            return () => { listeners[evt] = listeners[evt].filter(f => f !== cb); };
        },
    };
    if (typeof ChemInvestigate !== 'undefined' && new URLSearchParams(location.search).has('investigation')) {
        ChemInvestigate.fromURL({ host: window.ChemVerseHost }).catch(err => console.warn('[reaction-lab] investigation', err));
    }

    // ─── Init ───
    buildPresets();
    updateUnitLabels();
    tempSlider.value = String(Math.min(2000, Math.max(200, Math.round(initial.T))));
    tempDisplay.textContent = tempSlider.value + ' K';
    a0Input.value = String(initial.a0);
    p0Input.value = String(initial.p0);
    cpMode = !!initial.cp;
    document.querySelectorAll('.cp-btn').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.cp === '1') === cpMode)));
    const startIdx = PRESET_REACTIONS.findIndex(p => slug(p.name) === initial.rx);
    if (startIdx >= 0) {
        if (initial.ord !== '' && [0, 1, 2].includes(Number(initial.ord))) kineticsOrder = Number(initial.ord);
        catBox.checked = !!initial.cat;
        loadPreset(startIdx, { keepKinetics: true });
    } else {
        updateCanvasControls();
    }
    invalidate();
})();

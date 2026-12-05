// ============================================
//  Quantum Mechanical Atomic Model Viewer — entry module
//  orbitals/sampling.js  Slater's rules, radial/angular maths, sampling
//  orbitals/scene.js     Three.js scene, on-demand rendering
//  orbitals/ui.js        panel DOM, energy diagram, radial plot
// ============================================

import {
    BOHR_PM, SCENE_PER_A0, getElectronConfiguration, configToString, analyseAtom, outermostSubshell,
    slaterIonisationEnergy, radialNodes, orbitalName,
} from './orbitals/sampling.js';
import { createScene, ORBITAL_COLORS, MOLECULES } from './orbitals/scene.js';
import {
    el, populateElementSelect, renderSubshellButtons, renderLegend, renderSlaterTable, setReadouts,
    drawEnergyDiagram, drawRadialPlot, showTooltip,
} from './orbitals/ui.js';

const CV = window.ChemVerse;
const $ = id => document.getElementById(id);

// ─── Element data (data/elements.js) ────────────────────────────────────
const ELEMENT_LIST = typeof ALL_ELEMENTS !== 'undefined' ? ALL_ELEMENTS : [];
const ELEMENTS = {};
ELEMENT_LIST.forEach(e => { ELEMENTS[e.z] = e; });

/** Measured first ionisation energy (eV) from shared data, if any page data provides it. */
function measuredIE(z) {
    const e = ELEMENTS[z] || {};
    const v = e.ie1 ?? e.ionizationEnergy ?? e.ionisationEnergy ?? e.firstIonizationEnergy;
    if (typeof v === 'number' && isFinite(v)) return v > 100 ? v / 96.485 : v; // kJ/mol → eV
    // element-properties.js: NIST first ionisation energies in kJ/mol.
    const props = window.ChemElementProps;
    const ie = props && typeof props.get === 'function' ? props.get(z, 'ie') : null;
    if (typeof ie === 'number' && isFinite(ie)) return ie / 96.485;
    /* global IONIZATION_ENERGIES */
    const table = typeof IONIZATION_ENERGIES !== 'undefined' ? IONIZATION_ENERGIES : null;
    const t = table && (table[z] ?? table[e.symbol]);
    if (typeof t === 'number' && isFinite(t)) return t > 100 ? t / 96.485 : t;
    return null;
}

// ─── State (URL-backed) ──────────────────────────────────────────
const DEFAULTS = {
    z: 6, mode: 'atom', mol: 'H2', hl: 'all', density: 1, stylized: false, complex: false,
    scheme: 'quantum', labels: true, glow: true, nucleus: 1,
};
const url = CV.state.read(DEFAULTS);
const state = {
    mode: url.mode === 'molecule' ? 'molecule' : 'atom',
    currentMolecule: MOLECULES[url.mol] ? url.mol : 'H2',
    elementZ: url.z >= 1 && url.z <= 118 && ELEMENTS[Math.round(url.z)] ? Math.round(url.z) : 6,
    cloudDensity: Math.min(2.5, Math.max(0.3, url.density)),
    nucleusScale: Math.min(2.5, Math.max(0.5, url.nucleus)),
    showLabels: url.labels,
    glowEffects: url.glow,
    highlightSubshell: url.hl,
    colorScheme: ORBITAL_COLORS[url.scheme] ? url.scheme : 'quantum',
    stylizedOrbitals: url.stylized,
    complex: url.complex,
    autoRotate: false,
};

function persist() {
    CV.state.write({
        z: state.elementZ, mode: state.mode, mol: state.currentMolecule, hl: state.highlightSubshell,
        density: state.cloudDensity, stylized: state.stylizedOrbitals, complex: state.complex,
        scheme: state.colorScheme, labels: state.showLabels, glow: state.glowEffects, nucleus: state.nucleusScale,
    }, { defaults: DEFAULTS });
}

// ─── Scene (null without WebGL) ──────────────────────────────────
const container = $('canvas-container');
const view = createScene(container, { elements: ELEMENTS, reducedMotion: CV.prefs.reducedMotion() });
let sceneA11y = null;
if (view) {
    view.setBackground(ORBITAL_COLORS[state.colorScheme].bg);
    sceneA11y = CV.canvas.a11y(view.domElement, {
        role: 'application', label: '3D atomic orbital view. Arrow keys rotate, plus and minus zoom.',
    });
} else {
    $('webgl-fallback').hidden = false;
    container.classList.add('no-webgl');
    $('instructions')?.remove();
}

// ─── 2D canvases ─────────────────────────────────────────────────
let current = { config: [], analysis: [], selected: null };
const energyCanvas = $('energy-diagram');
const energyHandle = CV.canvas.setup(energyCanvas, { onResize: () => drawEnergy() });
const energyA11y = CV.canvas.a11y(energyCanvas, { label: 'Energy-level diagram with orbital boxes', summaryEl: $('energy-summary') });
const radialHandle = CV.canvas.setup($('radial-plot'), { aspect: 1.45, onResize: () => drawRadial() });
const radialA11y = CV.canvas.a11y($('radial-plot'), { label: 'Radial distribution plot of r squared R squared against r', summaryEl: $('radial-summary') });

function drawEnergy() {
    if (!current.config.length) return;
    drawEnergyDiagram(energyHandle, current.config, state.highlightSubshell, state.colorScheme);
}
function drawRadial() {
    if (!current.selected) return;
    const res = drawRadialPlot(radialHandle, current.analysis, current.selected.label, state.colorScheme);
    if (res) {
        const s = current.selected;
        radialA11y.update(`Radial distribution r²R² for ${s.label} with Z_eff ${s.zeff.toFixed(2)}: most probable radius ${CV.fmt.num(res.peak, 3)} a₀, ` +
            (res.nodes.length ? `${res.nodes.length} radial node${res.nodes.length > 1 ? 's' : ''} at ${res.nodes.map(r => CV.fmt.num(r, 3)).join(', ')} a₀.` : 'no radial nodes.'));
    }
}

// ─── Rebuild ─────────────────────────────────────────────────────
function selectedSubshell() {
    return current.analysis.find(s => s.label === state.highlightSubshell) || outermostSubshell(current.analysis);
}

function updateAtomReadouts() {
    const s = current.selected;
    const el = ELEMENTS[state.elementZ];
    const ieS = slaterIonisationEnergy(state.elementZ, current.config);
    const ieM = measuredIE(state.elementZ);
    const angular = s.l, radial = s.n - s.l - 1;
    setReadouts({
        'slater-subshell': s.label + (state.highlightSubshell === 'all' ? ' (outermost)' : ''),
        'zeff-readout': `${s.zeff.toFixed(2)} (S = ${s.S.toFixed(2)})`,
        'rmean-readout': `${CV.fmt.num(s.meanRadius, 3)} a₀ = ${CV.fmt.num(s.meanRadius * BOHR_PM, 3)} pm`,
        'energy-readout': `${CV.fmt.num(s.energy, 3)} eV`,
        'nodes-readout': `${radial} radial, ${angular} angular`,
        'ie-slater': `${CV.fmt.num(ieS, 3)} eV`,
        'ie-measured': ieM === null ? '—' : `${CV.fmt.num(ieM, 4)} eV`,
    });
    $('ie-measured-row').hidden = ieM === null;
    renderSlaterTable($('slater-rows'), current.analysis, s.label, pickSubshell);
    energyA11y.update(`${el.name}: ${configToString(current.config)}. ` +
        current.analysis.map(a => `${a.label} ${a.electrons} electrons, ${CV.fmt.num(a.energy, 3)} eV`).join('; ') + '.');
    sceneA11y?.update(`${el.name} (Z = ${el.z}), ${configToString(current.config)}. ` +
        `Showing ${state.highlightSubshell === 'all' ? 'all subshells' : state.highlightSubshell} as ${state.complex ? 'complex' : 'real'} orbitals. ` +
        `${s.label}: Z_eff ${s.zeff.toFixed(2)}, mean radius ${CV.fmt.num(s.meanRadius * BOHR_PM, 3)} pm.`);
}

function rebuildAtom() {
    const el = ELEMENTS[state.elementZ];
    current.config = getElectronConfiguration(state.elementZ);
    current.analysis = analyseAtom(state.elementZ, current.config);
    if (state.highlightSubshell !== 'all' && !current.config.some(s => s.label === state.highlightSubshell)) state.highlightSubshell = 'all';
    current.selected = selectedSubshell();
    $('element-symbol').textContent = el.symbol;
    $('element-name').textContent = el.name;
    $('electron-config-text').textContent = configToString(current.config);
    view?.buildAtom(el, state, current.analysis, textColorsCached());
    renderLegend($('orbital-legend'), current.config, state.colorScheme);
    renderSubshellButtons($('subshell-buttons'), current.config, state.highlightSubshell, pickSubshell);
    updateAtomReadouts();
    energyCanvas.style.height = Math.max(180, current.config.length * 28 + 40) + 'px';
    energyHandle.resize();
    drawEnergy();
    drawRadial();
    persist();
    emit();
}

function rebuildMolecule() {
    const mol = MOLECULES[state.currentMolecule];
    view?.buildMolecule(mol, state);
    $('element-symbol').textContent = state.currentMolecule;
    $('element-name').textContent = mol.name.split(' — ')[1] || mol.name;
    $('electron-config-text').textContent = mol.info;
    $('bond-info').replaceChildren(el('strong', { text: mol.name }), el('br'), mol.info);
    sceneA11y?.update(`${mol.name}. ${mol.info}`);
    persist();
    emit();
}

function rebuild() { if (state.mode === 'molecule') rebuildMolecule(); else rebuildAtom(); }

let cachedTC = null;
function textColorsCached() {
    if (!cachedTC) { const p = CV.palette; cachedTC = ['text-blue', 'text-green', 'text-amber', 'text-red'].map(k => p.get(k)); }
    return cachedTC;
}

function frameAtom() {
    const a = analyseAtom(state.elementZ);
    const R = Math.max(...a.map(s => s.meanRadius)) * SCENE_PER_A0;
    view?.frame(R);
}

function pickSubshell(label) {
    state.highlightSubshell = label;
    rebuildAtom();
}

function setElement(z) {
    if (!ELEMENTS[z]) return;
    state.elementZ = z;
    state.highlightSubshell = 'all';
    $('element-select').value = String(z);
    frameAtom();
    rebuildAtom();
}

function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.mode-btn[data-mode]').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === mode);
        b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    });
    $('atom-controls').style.display = mode === 'atom' ? 'block' : 'none';
    $('molecule-controls').style.display = mode === 'molecule' ? 'block' : 'none';
    if (mode === 'atom') frameAtom();
    rebuild();
}

function setComplex(on) {
    state.complex = !!on;
    document.querySelectorAll('#orbital-type .mode-btn').forEach(b => {
        const active = (b.dataset.type === 'complex') === state.complex;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
    });
    rebuild();
}

// ─── Controls ────────────────────────────────────────────────────
document.querySelectorAll('.mode-btn[data-mode]').forEach(btn => btn.addEventListener('click', () => setMode(btn.dataset.mode)));
document.querySelectorAll('#orbital-type .mode-btn').forEach(btn => btn.addEventListener('click', () => setComplex(btn.dataset.type === 'complex')));
$('molecule-select').addEventListener('change', e => { state.currentMolecule = e.target.value; rebuildMolecule(); });
$('element-select').addEventListener('change', e => setElement(parseInt(e.target.value, 10)));
$('cloud-density').addEventListener('input', e => {
    state.cloudDensity = parseFloat(e.target.value);
    $('density-display').textContent = state.cloudDensity.toFixed(1) + 'x';
    rebuild();
});
$('stylized-orbitals').addEventListener('change', e => { state.stylizedOrbitals = e.target.checked; rebuild(); });
$('nucleus-size').addEventListener('input', e => {
    state.nucleusScale = parseFloat(e.target.value);
    $('nucleus-size-display').textContent = state.nucleusScale.toFixed(1) + 'x';
    view?.setNucleusScale(state.nucleusScale);
    persist();
});
$('show-labels').addEventListener('change', e => { state.showLabels = e.target.checked; rebuild(); });
$('glow-effects').addEventListener('change', e => { state.glowEffects = e.target.checked; rebuild(); });
$('auto-rotate').addEventListener('change', e => { state.autoRotate = e.target.checked; view?.setAutoRotate(state.autoRotate); });
document.querySelectorAll('.color-btn').forEach(btn => btn.addEventListener('click', () => {
    state.colorScheme = btn.dataset.scheme;
    syncSchemeButtons();
    view?.setBackground(ORBITAL_COLORS[state.colorScheme].bg);
    rebuild();
}));
function syncSchemeButtons() {
    document.querySelectorAll('.color-btn').forEach(b => {
        const on = b.dataset.scheme === state.colorScheme;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
    });
}
$('reset-view').addEventListener('click', resetView);
function resetView() {
    state.highlightSubshell = 'all';
    if (state.mode === 'atom') frameAtom();
    rebuild();
}
$('panel-toggle').addEventListener('click', () => {
    const panel = $('control-panel');
    panel.classList.toggle('collapsed');
    const collapsed = panel.classList.contains('collapsed');
    document.querySelector('.toggle-icon').textContent = collapsed ? '▶' : '◀';
    $('panel-toggle').setAttribute('aria-expanded', String(!collapsed));
});

// ─── Click to inspect ────────────────────────────────────────────
if (view) {
    const tooltip = $('info-tooltip'), content = $('tooltip-content');
    view.domElement.addEventListener('click', ev => {
        const d = view.pick(ev.clientX, ev.clientY);
        if (!d) { tooltip.classList.add('hidden'); return; }
        let title = '', lines = [];
        if (d.isNucleon) {
            const p = d.type === 'proton';
            title = p ? 'Proton' : 'Neutron';
            lines = [`Charge: ${p ? '+1e' : '0'}`, `Mass: ~${p ? '1.007' : '1.009'} u`, 'Location: nucleus'];
        } else if (d.isGlow) {
            const e = ELEMENTS[state.elementZ];
            title = `${e.name} nucleus`;
            lines = [`${e.z} protons, ${e.neutrons} neutrons`, `Mass number: ${e.z + e.neutrons}`];
        } else if (d.isOrbitalCloud) {
            title = `${d.orbital} orbital`;
            lines = [`n = ${d.n}, l = ${d.l}, mₗ = ${d.ml}`, `Electrons: ${d.electronCount}`, `Z_eff = ${d.zeff.toFixed(2)}`,
                `${d.n - d.l - 1} radial, ${d.l} angular nodes`];
        } else if (d.isBond) {
            const order = { 1: 'Single', 2: 'Double', 3: 'Triple' }[d.order] || '';
            const type = { covalent: 'covalent', polar: 'polar covalent', ionic: 'ionic' }[d.type] || String(d.type);
            title = `${order} ${type} bond`;
            lines = [`Bond order: ${d.order}`];
        }
        if (title) showTooltip(tooltip, content, title, lines, ev.clientX, ev.clientY);
    });
}

// ─── Keyboard ────────────────────────────────────────────────────
const STEP = Math.PI / 24;
const reg = (k, d, f) => CV.shortcuts.register(k, d, f);
reg('ArrowLeft', 'Rotate left', () => view?.rotate(STEP, 0));
reg('ArrowRight', 'Rotate right', () => view?.rotate(-STEP, 0));
reg('ArrowUp', 'Rotate up', () => view?.rotate(0, STEP));
reg('ArrowDown', 'Rotate down', () => view?.rotate(0, -STEP));
reg('+', 'Zoom in', () => view?.zoom(1.15));
reg('=', 'Zoom in', () => view?.zoom(1.15));
reg('-', 'Zoom out', () => view?.zoom(1 / 1.15));
reg(']', 'Next element', () => state.mode === 'atom' && setElement(Math.min(118, state.elementZ + 1)));
reg('[', 'Previous element', () => state.mode === 'atom' && setElement(Math.max(1, state.elementZ - 1)));
reg('c', 'Toggle real / complex orbitals', () => setComplex(!state.complex));
reg('a', 'Toggle auto-rotate', () => { $('auto-rotate').click(); });
reg('0', 'Reset view', resetView);

// ─── Explain ─────────────────────────────────────────────────────
if (typeof ChemExplain !== 'undefined') {
    ChemExplain.register('#slater-panel', 'Slater\'s rules', '<p>Inner electrons screen the nucleus. Each electron sees Z<sub>eff</sub> = Z − S. Same group: 0.35 each (0.30 in 1s). For s and p, the n−1 shell gives 0.85 each and deeper shells 1.00. For d and f, every inner electron gives 1.00.</p>');
    ChemExplain.register('#radial-plot', 'Radial distribution', '<p>r²R(r)² is the chance of finding the electron in a thin shell at radius r. It is zero at the n − l − 1 radial nodes (circles). The dashed line marks ⟨r⟩ = a₀[3n² − l(l+1)]/(2Z<sub>eff</sub>).</p>');
    ChemExplain.register('#orbital-type', 'Real or complex orbitals', '<p>Complex orbitals have a definite mₗ. Their density |Y<sub>l</sub><sup>m</sup>|² does not depend on φ, so they form rings around the z axis. Real orbitals (px, dxy…) are sums and differences of +m and −m. They have lobes and nodal planes. Both sets describe the same subshell.</p>');
    ChemExplain.register('#energy-diagram', 'Energy levels', '<p>Subshells fill in Aufbau order. Hund\'s rule puts one electron in each box before any pairs. The table above gives Slater orbital energies, ε = −13.6 eV × (Z<sub>eff</sub>/n*)².</p>');
    ChemExplain.register('#config-banner', 'Electron configuration', '<p>The ground-state configuration, including known exceptions such as Cr 4s¹3d⁵ and Cu 4s¹3d¹⁰.</p>');
}

// ─── Host adapter (guided investigations) ────────────────────────
const listeners = new Set();
function emit() { listeners.forEach(cb => { try { cb(); } catch (e) { console.warn(e); } }); }
window.ChemVerseHost = {
    get(name) {
        const s = current.selected;
        switch (name) {
            case 'z': return state.elementZ;
            case 'symbol': return ELEMENTS[state.elementZ]?.symbol;
            case 'config': return configToString(current.config);
            case 'subshell': return s?.label;
            case 'Zeff': return s?.zeff;
            case 'shielding': return s?.S;
            case 'meanRadius': return s ? s.meanRadius * BOHR_PM : undefined;   // pm
            case 'energy': return s?.energy;                                      // eV
            case 'radialNodes': return s ? s.n - s.l - 1 : undefined;
            case 'angularNodes': return s?.l;
            case 'nodePositions': return s ? radialNodes(s.n, s.l, s.zeff) : [];  // a₀
            case 'ieSlater': return slaterIonisationEnergy(state.elementZ, current.config);
            case 'ieMeasured': return measuredIE(state.elementZ);
            case 'complex': return state.complex;
            case 'orbitals': return s ? Array.from({ length: 2 * s.l + 1 }, (_, i) => orbitalName(s.n, s.l, i - s.l, state.complex)) : [];
            case 'mode': return state.mode;
            case 'molecule': return state.currentMolecule;
            default: return undefined;
        }
    },
    set(name, v) {
        if (name === 'z') setElement(Math.round(Number(v)));
        else if (name === 'subshell') pickSubshell(String(v));
        else if (name === 'complex') setComplex(!!v);
        else if (name === 'mode') setMode(v === 'molecule' ? 'molecule' : 'atom');
    },
    on(evt, cb) {
        if (evt !== 'change' || typeof cb !== 'function') return null;
        listeners.add(cb);
        return () => listeners.delete(cb);
    },
};

// ─── Init ────────────────────────────────────────────────────────
populateElementSelect($('element-select'), ELEMENT_LIST, state.elementZ);
$('cloud-density').value = state.cloudDensity;
$('density-display').textContent = state.cloudDensity.toFixed(1) + 'x';
$('nucleus-size').value = state.nucleusScale;
$('nucleus-size-display').textContent = state.nucleusScale.toFixed(1) + 'x';
$('stylized-orbitals').checked = state.stylizedOrbitals;
$('show-labels').checked = state.showLabels;
$('glow-effects').checked = state.glowEffects;
$('panel-toggle').setAttribute('aria-expanded', 'true');
syncSchemeButtons();
document.querySelectorAll('#orbital-type .mode-btn').forEach(b => {
    const active = (b.dataset.type === 'complex') === state.complex;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
});
if (state.mode === 'molecule') {
    $('molecule-select').value = state.currentMolecule;
    // Atom data still drives the readouts if the user switches back.
    rebuildAtomData();
    setMode('molecule');
} else {
    frameAtom();
    rebuildAtom();
}
function rebuildAtomData() {
    current.config = getElectronConfiguration(state.elementZ);
    current.analysis = analyseAtom(state.elementZ, current.config);
    current.selected = selectedSubshell();
}

/* global ChemInvestigate */
if (typeof ChemInvestigate !== 'undefined' && new URLSearchParams(location.search).has('investigation')) {
    ChemInvestigate.fromURL({ host: window.ChemVerseHost }).catch(err => console.warn('[viewer] investigation', err));
}

// Fade the navigation hint (instantly under reduced motion).
setTimeout(() => {
    const instr = $('instructions');
    if (!instr) return;
    if (CV.prefs.reducedMotion()) { instr.style.display = 'none'; return; }
    instr.style.transition = 'opacity 1s ease';
    instr.style.opacity = '0';
    setTimeout(() => { instr.style.display = 'none'; }, 1000);
}, 8000);

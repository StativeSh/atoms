// ============================================
//  ChemVerse — 3D Molecular Viewer
//  Three.js ball-and-stick / space-filling / wireframe views of 114 molecules
//  built from experimental geometries (molecules-3d.js + molecule-records.js).
//  VSEPR analysis, lone-pair directions, Δχ bond-dipole moments, and a
//  force-field Relax / Perturb demo (forcefield.js, loaded on demand).
//  Renders on demand: OrbitControls 'change', keyboard and UI events only.
// ============================================

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const CV = window.ChemVerse;

// ─── Element data helpers ───
const CPK_COLORS = {
    1: 0xD3D3DA, 4: 0xC2FF00, 5: 0xFFB5B5, 6: 0x333333, 7: 0x3050F8, 8: 0xFF0D0D, 9: 0x90E050,
    11: 0xAB5CF2, 12: 0x8AFF00, 14: 0xF0C8A0, 15: 0xFF8000, 16: 0xE6C400, 17: 0x1FF01F,
    19: 0x8F40D4, 20: 0x3DFF00, 26: 0xE06633, 35: 0xA62929, 53: 0x940094, 54: 0x429EB0,
    3: 0xCC80FF, 28: 0x50D050, 33: 0xBD80E3, 34: 0xFFA100,
};
// Values missing from data/bonding.js (Pauling χ and covalent radius).
const EN_FALLBACK = { 28: 1.91, 33: 2.18, 34: 2.55, 54: 2.60 };
const RADIUS_FALLBACK = { 28: 1.24, 33: 1.19, 34: 1.20, 54: 1.31 };

const getCPKColor = z => CPK_COLORS[z] ?? 0x888888;
const getEN = z => (typeof ELECTRONEGATIVITY !== 'undefined' && ELECTRONEGATIVITY[z]) || EN_FALLBACK[z] || 2.0;
const getRadius = z => (typeof COVALENT_RADII !== 'undefined' && COVALENT_RADII[z]) || RADIUS_FALLBACK[z] || 0.77;
function getSymbol(z) {
    if (typeof ELEMENTS_BY_Z !== 'undefined' && ELEMENTS_BY_Z[z]) return ELEMENTS_BY_Z[z].symbol;
    return { 1: 'H', 6: 'C', 7: 'N', 8: 'O', 9: 'F', 54: 'Xe' }[z] || '?';
}
function getENColor(z) {
    const t = Math.min(1, Math.max(0, (getEN(z) - 0.7) / 3.3));
    const r = Math.round(255 * (1 - t));
    const g = Math.round(80 + 100 * (1 - Math.abs(t - 0.5) * 2));
    const b = Math.round(255 * t);
    return (r << 16) | (g << 8) | b;
}

// ═══════════════════════════════════════════════════════════════
// MOLECULE DATA
// ═══════════════════════════════════════════════════════════════

const SUBSCRIPTS = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
const asciiFormula = f => String(f).replace(/[₀-₉]/g, c => SUBSCRIPTS[c]);

// Picker filter groups (molecules-3d.js sets `category`; records fall back to a guess).
const CATEGORIES = {
    diatomic: 'Diatomic', inorganic: 'Inorganic (octet)', hypervalent: 'Expanded octet',
    hydrocarbon: 'Hydrocarbons', oxygen: 'Alcohols, ethers, carbonyls', nitrogen: 'Amines, amides, nitriles',
    halo: 'Organohalogens', aromatic: 'Aromatic', complex: 'Metal complex',
};
function guessCategory(m) {
    const zs = m.atoms.map(a => a.z);
    if (zs.length === 2) return 'diatomic';
    if (!zs.includes(6)) return 'inorganic';
    if (zs.some(z => [9, 17, 35, 53].includes(z))) return 'halo';
    if (zs.includes(7)) return 'nitrogen';
    return zs.includes(8) || zs.includes(16) ? 'oxygen' : 'hydrocarbon';
}

const RECORDS = typeof MOLECULE_RECORDS !== 'undefined' ? MOLECULE_RECORDS : {};
const MOLECULES = [
    ...(window.MOLECULES_3D || []),
    ...Object.values(RECORDS).map(r => ({
        ...r, mu: r.dipoleDebye ?? null, geometry: undefined, hybridization: undefined,
        source: 'RDKit ETKDG conformer, MMFF-optimized (cf. PubChem 3D conformer); μ CRC',
    })),
].map(m => ({ ...m, ascii: asciiFormula(m.formula), category: m.category || guessCategory(m) }));

function findMolecule(query) {
    if (!query) return null;
    const q = String(query).trim().toLowerCase();
    const norm = q.replace(/[\s_]+/g, '-');
    return MOLECULES.find(m => m.id === norm) ||
        MOLECULES.find(m => m.name.toLowerCase() === q) ||
        MOLECULES.find(m => m.ascii.toLowerCase() === q || m.formula.toLowerCase() === q) || null;
}

// ═══════════════════════════════════════════════════════════════
// CHEMISTRY MODELS (pure, no Three.js)
// ═══════════════════════════════════════════════════════════════

const v = {
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]),
    unit: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
const deg = r => r * 180 / Math.PI;
const angleBetween = (a, b) => deg(Math.acos(Math.max(-1, Math.min(1, v.dot(v.unit(a), v.unit(b))))));

function neighbours(mol) {
    const n = mol.atoms.map(() => []);
    for (const [a, b] of mol.bonds) { n[a].push(b); n[b].push(a); }
    return n;
}
const lonePairCount = (mol, i) => (mol.lonePairs || []).filter(lp => lp[0] === i).reduce((s, lp) => s + lp[1], 0);

// VSEPR table: key "X-E" → electron-domain geometry, molecular shape, ideal angle(s).
const VSEPR = {
    '2-0': ['Linear', 'Linear', '180°'],
    '3-0': ['Trigonal planar', 'Trigonal planar', '120°'],
    '2-1': ['Trigonal planar', 'Bent', '<120°'],
    '4-0': ['Tetrahedral', 'Tetrahedral', '109.5°'],
    '3-1': ['Tetrahedral', 'Trigonal pyramidal', '<109.5°'],
    '2-2': ['Tetrahedral', 'Bent', '<109.5°'],
    '5-0': ['Trigonal bipyramidal', 'Trigonal bipyramidal', '90°, 120°'],
    '4-1': ['Trigonal bipyramidal', 'Seesaw', '<90°, <120°'],
    '3-2': ['Trigonal bipyramidal', 'T-shaped', '<90°'],
    '2-3': ['Trigonal bipyramidal', 'Linear', '180°'],
    '6-0': ['Octahedral', 'Octahedral', '90°'],
    '5-1': ['Octahedral', 'Square pyramidal', '<90°'],
    '4-2': ['Octahedral', 'Square planar', '90°'],
    '7-0': ['Pentagonal bipyramidal', 'Pentagonal bipyramidal', '72°, 90°'],
};
const IDEAL_PARENT = { 2: 180, 3: 120, 4: 109.47, 5: 90, 6: 90, 7: 72 };
const SUB_DIGITS = '₀₁₂₃₄₅₆₇₈₉';
const sub = n => (n > 1 ? String(n).replace(/\d/g, d => SUB_DIGITS[d]) : '');

/** VSEPR analysis of the atom with most neighbours (the central atom). */
function analyseVSEPR(mol) {
    const nb = neighbours(mol);
    // Central atom: most bonds to non-hydrogen atoms, then most bonds overall.
    let center = -1, best = [0, 1];
    nb.forEach((list, i) => {
        const score = [list.filter(j => mol.atoms[j].z !== 1).length, list.length];
        if (list.length > 1 && (score[0] > best[0] || (score[0] === best[0] && score[1] > best[1]))) { best = score; center = i; }
    });
    if (center < 0) {
        return { center: -1, axe: '—', domainGeometry: 'Diatomic', shape: mol.atoms.length === 2 ? 'Diatomic' : '—',
            steric: null, lonePairs: 0, idealText: '—', observed: [], hybridization: '—', centres: 0 };
    }
    const X = nb[center].length, E = lonePairCount(mol, center);
    const row = VSEPR[`${X}-${E}`] || ['—', '—', '—'];
    const p = mol.atoms[center].pos;
    const dirs = nb[center].map(j => v.sub(mol.atoms[j].pos, p));
    const observed = [];
    dirs.forEach((d, i) => dirs.slice(i + 1).forEach(o => observed.push(angleBetween(d, o))));
    observed.sort((a, b) => a - b);
    const steric = X + E;
    const hybridization = steric === 2 ? 'sp' : steric === 3 ? 'sp²' : steric === 4 ? 'sp³' : `VSEPR AX${sub(X)}${E ? 'E' + sub(E) : ''}`;
    const centres = nb.filter(list => list.length > 1).length;
    return {
        center, X, E, steric, lonePairs: E, axe: `AX${sub(X)}${E ? 'E' + sub(E) : ''}`,
        domainGeometry: row[0], shape: row[1], idealText: row[2], ideal: IDEAL_PARENT[steric] ?? null,
        observed, hybridization, centres,
    };
}

/**
 * Bond-dipole model: each polar bond contributes μ_b = k·Δχ debye (k = 1 D per Pauling unit)
 * pointing toward the more electronegative atom. Equivalent partial charges
 * q = μ_b / (4.803 D·Å⁻¹·e⁻¹ · r) sit on the two atoms; the molecular dipole is their vector sum.
 */
const DEBYE_PER_E_ANGSTROM = 4.803;
const K_BOND_DIPOLE = 1.0;
function dipoleModel(mol) {
    const charges = mol.atoms.map(() => 0);
    let vec = [0, 0, 0];
    const bondDipoles = [];
    mol.bonds.forEach(([a, b]) => {
        const pa = mol.atoms[a].pos, pb = mol.atoms[b].pos;
        const dChi = getEN(mol.atoms[b].z) - getEN(mol.atoms[a].z); // >0: b is δ−
        const mu = K_BOND_DIPOLE * Math.abs(dChi);
        const r = v.len(v.sub(pb, pa));
        const dir = v.unit(dChi >= 0 ? v.sub(pb, pa) : v.sub(pa, pb)); // toward δ−
        const q = mu / (DEBYE_PER_E_ANGSTROM * r);
        const neg = dChi >= 0 ? b : a, pos = dChi >= 0 ? a : b;
        if (mu > 0) { charges[neg] -= q; charges[pos] += q; }
        vec = v.add(vec, v.scale(dir, mu));
        bondDipoles.push({ a, b, mu, dir });
    });
    return { vector: vec, magnitude: v.len(vec), charges, bondDipoles };
}

/**
 * Lone-pair directions around atom i: unit vectors relaxed on a sphere by 1/r repulsion
 * from the fixed bond directions and from each other (points-on-a-sphere VSEPR).
 */
function lonePairDirections(mol, i, count, nb) {
    const p = mol.atoms[i].pos;
    const bonds = nb[i].map(j => v.unit(v.sub(mol.atoms[j].pos, p)));
    let sum = bonds.reduce((s, d) => v.add(s, d), [0, 0, 0]);
    // Reference direction perpendicular to the "anti" axis keeps sp² lone pairs in the molecular plane.
    let ref = null;
    if (bonds.length === 1) {
        const j = nb[i][0];
        const k = nb[j].find(x => x !== i);
        if (k !== undefined) {
            const r = v.sub(mol.atoms[k].pos, mol.atoms[j].pos);
            ref = v.sub(r, v.scale(bonds[0], v.dot(r, bonds[0])));
        }
    } else if (bonds.length >= 2) {
        ref = v.cross(bonds[0], bonds[1]);
    }
    let anti;
    if (v.len(sum) > 0.15) anti = v.unit(v.scale(sum, -1));
    else if (bonds.length >= 2 && v.len(v.cross(bonds[0], bonds[1])) > 0.1) anti = v.unit(v.cross(bonds[0], bonds[1]));
    else if (bonds.length) anti = v.unit(v.cross(bonds[0], Math.abs(bonds[0][0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    else anti = [0, 0, 1];
    if (!ref || v.len(ref) < 1e-6 || Math.abs(v.dot(v.unit(ref), anti)) > 0.99) {
        ref = v.cross(anti, Math.abs(anti[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
    }
    ref = v.unit(v.sub(ref, v.scale(anti, v.dot(ref, anti))));
    const ref2 = v.cross(anti, ref);

    // Degenerate centres (bond dipoles cancel): place by symmetry.
    if (v.len(sum) <= 0.15 && bonds.length >= 2) {
        if (count === 1) return [anti];
        if (count === 2) return [anti, v.scale(anti, -1)];
    }
    const tilt = count === 1 ? 0 : (bonds.length === 0 ? Math.acos(-1 / 3) : count === 2 ? 0.95 : 1.23);
    let lps = [];
    for (let k = 0; k < count; k++) {
        const phi = 2 * Math.PI * k / count;
        const side = v.add(v.scale(ref, Math.cos(phi)), v.scale(ref2, Math.sin(phi)));
        lps.push(v.unit(v.add(v.scale(anti, Math.cos(tilt)), v.scale(side, Math.sin(tilt)))));
    }
    if (bonds.length === 0) return lps;
    for (let iter = 0; iter < 250; iter++) {
        lps = lps.map((d, a) => {
            let f = [0, 0, 0];
            const others = bonds.concat(lps.filter((_, b) => b !== a));
            for (const o of others) {
                const diff = v.sub(d, o);
                const r = Math.max(v.len(diff), 0.05);
                f = v.add(f, v.scale(diff, 1 / (r * r * r)));
            }
            return v.unit(v.add(d, v.scale(f, 0.02)));
        });
    }
    return lps;
}

// ═══════════════════════════════════════════════════════════════
// DOM HELPERS
// ═══════════════════════════════════════════════════════════════

const $ = id => document.getElementById(id);
function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
}
const fmtDebye = x => (x === null || x === undefined ? 'n/a' : (Math.abs(x) < 0.005 ? '0.00' : x.toFixed(2)) + ' D');
const fmtAngle = a => `${Number(a.toFixed(1))}°`;
/** Distinct angles (within 0.5°), at most `max` of them. */
function fmtAngleList(list, max) {
    const out = [];
    for (const a of list) if (!out.some(o => Math.abs(o - a) < 0.5)) out.push(a);
    const shown = out.slice(0, max || 4).map(fmtAngle);
    return (shown.join(', ') + (out.length > (max || 4) ? ', …' : '')) || '—';
}

// ═══════════════════════════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════════════════════════

const DEFAULTS = { molecule: 'water', mode: 'ball-stick', color: 'element', labels: true, lp: false, dipole: false, axes: false };
const initial = CV ? CV.state.read(DEFAULTS) : { ...DEFAULTS };
const S = {
    mol: null,
    viewMode: ['ball-stick', 'space-fill', 'wireframe'].includes(initial.mode) ? initial.mode : 'ball-stick',
    colorScheme: ['element', 'electronegativity', 'charge'].includes(initial.color) ? initial.color : 'element',
    showLabels: initial.labels, showLonePairs: initial.lp, showDipole: initial.dipole, showAxes: initial.axes,
    autoRotate: false,
    vsepr: null, dipole: null,
    base: null,      // the experimental molecule; S.mol is a copy once the force field moves atoms
    ffEnergy: null,  // last force-field strain energy (kJ/mol)
};
const listeners = [];
function emit() { listeners.forEach(cb => { try { cb(hostSnapshot()); } catch (e) { console.error(e); } }); }
function persist() {
    if (!CV || !S.mol) return;
    CV.state.write({ molecule: S.mol.id, mode: S.viewMode, color: S.colorScheme, labels: S.showLabels,
        lp: S.showLonePairs, dipole: S.showDipole, axes: S.showAxes }, { defaults: DEFAULTS });
}

// ═══════════════════════════════════════════════════════════════
// THREE.JS SETUP (optional: the panel still works without WebGL)
// ═══════════════════════════════════════════════════════════════

const container = $('viewport-container');
const SCALE = 1.8; // Å → scene units

function webglAvailable() {
    try {
        const c = document.createElement('canvas');
        return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (_) { return false; }
}

function createGL() {
    if (!webglAvailable()) return null;
    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (_) { return null; }
    const W = container.clientWidth || 600, H = container.clientHeight || 400;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xF6F6F9);
    scene.fog = new THREE.FogExp2(0xF6F6F9, 0.03);
    const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 1000);
    camera.position.set(0, 2, 8);
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    container.appendChild(renderer.domElement);

    const labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(W, H);
    Object.assign(labelRenderer.domElement.style, { position: 'absolute', top: '0', left: '0', pointerEvents: 'none' });
    container.appendChild(labelRenderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !(CV && CV.prefs.reducedMotion());
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.8;
    controls.zoomSpeed = 1.2;
    controls.minDistance = 2;
    controls.maxDistance = 30;

    scene.add(new THREE.AmbientLight(0xffffff, 1.0));
    const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(5, 8, 5); scene.add(key);
    const fill = new THREE.DirectionalLight(0xdfe6ff, 0.35); fill.position.set(-5, 3, -3); scene.add(fill);
    const rim = new THREE.DirectionalLight(0xfff0e6, 0.25); rim.position.set(0, -3, 5); scene.add(rim);
    const grid = new THREE.GridHelper(20, 40, 0xD6D6DD, 0xE9E9EE);
    grid.position.y = -3;
    scene.add(grid);
    const group = new THREE.Group();
    scene.add(group);
    return { renderer, labelRenderer, scene, camera, controls, group, axes: null, raf: 0, interacting: false, frames: 0 };
}

const gl = createGL();

function frame() {
    gl.raf = 0;
    if (document.hidden) return;
    const moved = gl.controls.update();
    gl.renderer.render(gl.scene, gl.camera);
    gl.labelRenderer.render(gl.scene, gl.camera);
    gl.frames++;
    if (gl.interacting || moved || gl.controls.autoRotate) requestRender();
}
function requestRender() {
    if (!gl || gl.raf || document.hidden) return;
    gl.raf = requestAnimationFrame(frame);
}

if (gl) {
    gl.controls.addEventListener('change', requestRender);
    gl.controls.addEventListener('start', () => { gl.interacting = true; requestRender(); });
    gl.controls.addEventListener('end', () => { gl.interacting = false; requestRender(); });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && gl.raf) { cancelAnimationFrame(gl.raf); gl.raf = 0; }
        else requestRender();
    });
    const onResize = () => {
        const W = container.clientWidth, H = container.clientHeight;
        if (!W || !H) return;
        gl.camera.aspect = W / H;
        gl.camera.updateProjectionMatrix();
        gl.renderer.setSize(W, H);
        gl.labelRenderer.setSize(W, H);
        requestRender();
    };
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(onResize).observe(container);
    else window.addEventListener('resize', onResize);
} else {
    const msg = el('div', 'webgl-fallback');
    msg.setAttribute('role', 'note');
    msg.append(el('strong', null, '3D view unavailable'),
        el('p', null, 'This browser could not start WebGL, so the model cannot be drawn. The molecule data, VSEPR analysis and dipole calculation on this page still work.'));
    container.appendChild(msg);
    container.classList.add('no-webgl');
    ['btn-reset-view', 'btn-screenshot', 'auto-rotate', 'show-axes'].forEach(id => { if ($(id)) $(id).disabled = true; });
}

// ═══════════════════════════════════════════════════════════════
// MOLECULE BUILDING
// ═══════════════════════════════════════════════════════════════

function disposeGroup() {
    gl.group.traverse(child => {
        if (child.isMesh) {
            child.geometry?.dispose();
            (Array.isArray(child.material) ? child.material : [child.material]).forEach(m => m?.dispose());
        }
        if (child.isCSS2DObject && child.element?.parentNode) child.element.parentNode.removeChild(child.element);
    });
    while (gl.group.children.length) gl.group.remove(gl.group.children[0]);
}

function chargeColor(q) {
    // red = δ−, blue = δ+, white-ish = neutral (electrostatic-map convention)
    const t = Math.max(-1, Math.min(1, q / 0.35));
    const c = new THREE.Color(0xF2F2F5);
    return c.lerp(new THREE.Color(t < 0 ? 0xE0322C : 0x2F5BEA), Math.abs(t)).getHex();
}

const toScene = p => new THREE.Vector3(p[0] * SCALE, p[1] * SCALE, p[2] * SCALE);

function cylinderBetween(a, b, radius, material) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const geo = new THREE.CylinderGeometry(radius, radius, dir.length(), 10, 1);
    geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.lookAt(b);
    return mesh;
}

function buildScene(keepView) {
    const mol = S.mol;
    disposeGroup();
    const g = gl.group;
    const charges = S.dipole.charges;
    const atomRadii = [];

    mol.atoms.forEach((atom, i) => {
        const r = getRadius(atom.z);
        const sphereR = r * SCALE * (S.viewMode === 'space-fill' ? 0.9 : S.viewMode === 'wireframe' ? 0.15 : 0.35);
        atomRadii.push(sphereR);
        const color = S.colorScheme === 'element' ? getCPKColor(atom.z)
            : S.colorScheme === 'electronegativity' ? getENColor(atom.z) : chargeColor(charges[i]);
        const mat = new THREE.MeshPhysicalMaterial({ color, metalness: 0.1, roughness: 0.3, clearcoat: 0.4,
            clearcoatRoughness: 0.2, emissive: color, emissiveIntensity: 0.05 });
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(sphereR, 32, 24), mat);
        mesh.position.copy(toScene(atom.pos));
        g.add(mesh);
        if (S.showLabels) {
            const div = el('div', 'atom-label-3d', getSymbol(atom.z));
            if (S.colorScheme === 'charge' && Math.abs(charges[i]) >= 0.005) {
                div.append(el('span', 'atom-label-charge', (charges[i] < 0 ? 'δ−' : 'δ+')));
            }
            const label = new CSS2DObject(div);
            label.position.set(0, sphereR + 0.15, 0);
            mesh.add(label);
        }
        if (S.viewMode === 'ball-stick') {
            const glow = new THREE.Mesh(new THREE.SphereGeometry(sphereR * 2.2, 16, 12),
                new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.04, side: THREE.BackSide }));
            mesh.add(glow);
        }
    });

    mol.bonds.forEach(([a, b, order], bi) => {
        const pa = toScene(mol.atoms[a].pos), pb = toScene(mol.atoms[b].pos);
        const dir = new THREE.Vector3().subVectors(pb, pa).normalize();
        const ionic = mol.bondTypes && mol.bondTypes[bi] === 'ionic';
        const whole = Math.max(1, Math.floor(order));
        const partial = order % 1 > 0.01;
        // Offset direction: in the plane of a neighbouring bond when possible (keeps π bonds in-plane).
        let perp = null;
        const nb = neighbours(mol);
        const k = nb[a].find(x => x !== b) ?? nb[b].find(x => x !== a);
        if (k !== undefined) {
            const pk = toScene(mol.atoms[k].pos);
            const ref = new THREE.Vector3().subVectors(pk, nb[a].includes(k) ? pa : pb);
            perp = ref.sub(dir.clone().multiplyScalar(ref.dot(dir)));
        }
        if (!perp || perp.length() < 1e-3) {
            perp = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
            if (perp.length() < 0.01) perp.crossVectors(dir, new THREE.Vector3(1, 0, 0));
        }
        perp.normalize();
        let bondR = S.viewMode === 'wireframe' ? 0.015 : S.viewMode === 'space-fill' ? 0.04 : 0.06;
        if (whole > 1 || partial) bondR *= 0.7;
        const color = ionic ? 0xFFCC66 : S.colorScheme === 'electronegativity' ? 0x4466AA : 0x667788;
        const offsets = whole === 1 ? [0] : whole === 2 ? [-0.08, 0.08] : [-0.12, 0, 0.12];
        offsets.forEach(off => {
            const mat = new THREE.MeshPhysicalMaterial({ color, metalness: 0.3, roughness: 0.4,
                transparent: ionic, opacity: ionic ? 0.6 : 1 });
            const shift = perp.clone().multiplyScalar(off * SCALE);
            g.add(cylinderBetween(pa.clone().add(shift), pb.clone().add(shift), bondR, mat));
        });
        if (partial) {
            // Delocalised (resonance / aromatic) share: a thin translucent rod inside the ring/plane.
            const mat = new THREE.MeshPhysicalMaterial({ color: 0x2F5BEA, transparent: true, opacity: 0.45, roughness: 0.5 });
            const shift = perp.clone().multiplyScalar((whole === 1 ? 0.1 : 0.2) * SCALE);
            const shrink = dir.clone().multiplyScalar(0.12 * SCALE);
            g.add(cylinderBetween(pa.clone().add(shift).add(shrink), pb.clone().add(shift).sub(shrink), bondR * 0.6, mat));
        }
    });

    if (S.showLonePairs) {
        const nb = neighbours(mol);
        const lobeMat = new THREE.MeshPhysicalMaterial({ color: 0x8FA6F5, transparent: true, opacity: 0.38,
            roughness: 0.6, depthWrite: false });
        const dotMat = new THREE.MeshBasicMaterial({ color: 0x1E3FB0 });
        (mol.lonePairs || []).forEach(([i, count]) => {
            const center = toScene(mol.atoms[i].pos);
            lonePairDirections(mol, i, count, nb).forEach(d => {
                const dir = new THREE.Vector3(...d).normalize();
                const dist = atomRadii[i] + 0.32;
                const lobe = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), lobeMat);
                lobe.scale.set(0.2, 0.2, 0.36);
                lobe.position.copy(center).addScaledVector(dir, dist);
                lobe.lookAt(center.clone().addScaledVector(dir, dist + 1));
                g.add(lobe);
                const side = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
                for (const s of [-1, 1]) {
                    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), dotMat);
                    dot.position.copy(center).addScaledVector(dir, dist + 0.06).addScaledVector(side, 0.08 * s);
                    g.add(dot);
                }
            });
        });
    }

    // Centroid of the atoms (not of overlays, so toggles never move the model).
    const centroid = mol.atoms.reduce((s, a) => s.add(toScene(a.pos)), new THREE.Vector3()).multiplyScalar(1 / mol.atoms.length);

    if (S.showDipole && S.dipole.magnitude >= 0.05) {
        const vec = new THREE.Vector3(...S.dipole.vector);
        const len = Math.max(0.6, Math.min(4, S.dipole.magnitude)) * 0.9 * SCALE;
        const dir = vec.clone().normalize();
        const tail = centroid.clone().addScaledVector(dir, -len / 2);
        const head = centroid.clone().addScaledVector(dir, len / 2);
        const mat = new THREE.MeshBasicMaterial({ color: 0x2F5BEA, depthTest: false, transparent: true });
        const headLen = 0.35;
        const shaft = cylinderBetween(tail, head.clone().addScaledVector(dir, -headLen), 0.05, mat);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15, headLen, 16), mat);
        cone.position.copy(head).addScaledVector(dir, -headLen / 2);
        cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        // Crossed tail marks the δ+ end (chemistry convention: arrow points to δ−).
        const crossDir = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
        const crossAt = tail.clone().addScaledVector(dir, 0.25);
        const cross = cylinderBetween(crossAt.clone().addScaledVector(crossDir, -0.2), crossAt.clone().addScaledVector(crossDir, 0.2), 0.04, mat);
        [shaft, cone, cross].forEach(m => { m.renderOrder = 10; g.add(m); });
        const tag = el('div', 'dipole-label-3d', `μ ≈ ${fmtDebye(S.dipole.magnitude)} (model)`);
        const label = new CSS2DObject(tag);
        label.position.copy(head).addScaledVector(dir, 0.35);
        g.add(label);
    }

    g.position.copy(centroid).negate();
    if (!keepView) resetCamera();
    requestRender();
}

function resetCamera() {
    if (!gl || !S.mol) return;
    const box = new THREE.Box3();
    S.mol.atoms.forEach(a => box.expandByPoint(toScene(a.pos)));
    const size = Math.max(box.getSize(new THREE.Vector3()).length(), 2.5);
    gl.camera.position.set(size * 0.55, size * 0.35, size * 1.75); // a little off-axis so 3D shape reads
    gl.controls.target.set(0, 0, 0);
    gl.controls.update();
    requestRender();
}

// ─── Keyboard camera ───
function orbit(dAz, dPol) {
    if (!gl) return;
    const off = gl.camera.position.clone().sub(gl.controls.target);
    const s = new THREE.Spherical().setFromVector3(off);
    s.theta += dAz;
    s.phi = Math.max(0.05, Math.min(Math.PI - 0.05, s.phi + dPol));
    off.setFromSpherical(s);
    gl.camera.position.copy(gl.controls.target).add(off);
    gl.controls.update();
    requestRender();
}
function zoom(factor) {
    if (!gl) return;
    const off = gl.camera.position.clone().sub(gl.controls.target);
    const d = Math.max(gl.controls.minDistance, Math.min(gl.controls.maxDistance, off.length() * factor));
    gl.camera.position.copy(gl.controls.target).add(off.setLength(d));
    gl.controls.update();
    requestRender();
}

// ═══════════════════════════════════════════════════════════════
// INFO PANEL
// ═══════════════════════════════════════════════════════════════

function bondAngles(mol) {
    const nb = neighbours(mol);
    const angles = [];
    nb.forEach((adjacent, i) => {
        const p = mol.atoms[i].pos;
        const dirs = adjacent.map(j => v.sub(mol.atoms[j].pos, p));
        dirs.forEach((d, j) => {
            for (const o of dirs.slice(j + 1)) {
                const a = angleBetween(d, o);
                if (!angles.some(known => Math.abs(known - a) < 0.25)) angles.push(a);
            }
        });
    });
    return angles.sort((a, b) => a - b).map(fmtAngle).join(', ') || '—';
}

function infoItem(label, value) {
    const item = el('div', 'info-item');
    item.append(el('div', 'info-item-label', label), el('div', 'info-item-value', value));
    return item;
}
function geomRow(label, value, id) {
    const row = el('div', 'geom-row');
    if (id) row.id = id;
    row.append(el('span', 'geom-label', label), el('span', 'geom-value', value));
    return row;
}

function molarMass(mol) {
    return mol.atoms.reduce((s, a) => s + ((typeof ELEMENTS_BY_Z !== 'undefined' && ELEMENTS_BY_Z[a.z]?.mass) || 0), 0);
}

function shapeName(mol) {
    if (mol.geometry && mol.geometry !== 'Multiple centers') return mol.geometry;
    const vs = S.vsepr;
    if (vs.center < 0) return 'Diatomic';
    if (vs.centres > 1) return `${vs.shape} at ${getSymbol(mol.atoms[vs.center].z)} (several centres)`;
    return vs.shape;
}

function compressionNote(vs) {
    if (vs.center < 0 || !vs.observed.length) return 'One bond, so there is no bond angle.';
    if (vs.steric === 4 && vs.E > 0) {
        const obs = vs.observed[0];
        return `Lone pairs repel more strongly than bonding pairs, squeezing the bond angle from the ideal 109.5° to ${fmtAngle(obs)} (${(109.47 - obs).toFixed(1)}° smaller).`;
    }
    if (vs.steric === 3 && vs.E > 0) return `The lone pair compresses the angle below the ideal 120° to ${fmtAngle(vs.observed[0])}.`;
    if (vs.E > 0) return `Lone pairs sit where they have most room and push the bonds together (smallest angle ${fmtAngle(vs.observed[0])}).`;
    return 'No lone pairs on the central atom, so the electron-domain and molecular shapes match.';
}

function updateInfoPanel() {
    const mol = S.mol, vs = S.vsepr, dp = S.dipole;
    const angleText = bondAngles(mol);
    const hybrid = mol.hybridization || vs.hybridization;
    const bondingLabel = hybrid.startsWith('VSEPR') ? 'Bonding model' : 'Hybridization';
    const shape = shapeName(mol);

    const isRecord = Object.hasOwn(RECORDS, mol.id);
    $('molecule-links').hidden = !isRecord;
    if (isRecord) {
        $('open-builder').href = CV ? CV.links.to('organic', { molecule: mol.id }) : `organic.html?molecule=${mol.id}`;
        $('open-spectrum').href = CV ? CV.links.to('spectroscopy', { molecule: mol.id }) : `spectroscopy.html?molecule=${mol.id}`;
    }
    $('info-name').textContent = mol.name;
    $('info-formula').textContent = mol.formula;
    $('info-grid').replaceChildren(
        infoItem('Geometry', shape),
        infoItem('Bond Angle', angleText),
        infoItem(bondingLabel, hybrid),
        infoItem('Atoms', String(mol.atoms.length)),
        infoItem('Bonds', String(mol.bonds.length)),
        infoItem('Molar Mass', `${molarMass(mol).toFixed(1)} g/mol`),
    );
    const note = $('mol-note');
    note.textContent = mol.note || '';
    note.hidden = !mol.note;

    // Bonds
    const seen = new Set();
    const items = [];
    mol.bonds.forEach(([a, b, order]) => {
        const z1 = mol.atoms[a].z, z2 = mol.atoms[b].z;
        const key = `${Math.min(z1, z2)}-${Math.max(z1, z2)}-${order}`;
        if (seen.has(key)) return;
        seen.add(key);
        const len = v.len(v.sub(mol.atoms[a].pos, mol.atoms[b].pos));
        const delta = Math.abs(getEN(z1) - getEN(z2));
        const type = delta > 1.7 ? 'ionic' : delta >= 0.4 ? 'polar' : 'nonpolar';
        const ionicPct = Math.round(100 * (1 - Math.exp(-0.25 * delta * delta)));
        const orderStr = order === 1 ? 'Single' : order === 2 ? 'Double' : order === 3 ? 'Triple' : order === 1.5 ? 'Resonance (1.5)' : `Order ${order}`;
        const sym = order >= 3 ? '≡' : order >= 2 ? '═' : order === 1.5 ? '┄' : '─';
        const div = el('div', 'bond-item-3d');
        const top = el('div');
        top.append(el('span', 'bond-item-pair', `${getSymbol(z1)}${sym}${getSymbol(z2)}`), ' ', el('span', `bond-type-tag ${type}`, type));
        div.append(top, el('div', 'bond-item-meta', `${orderStr} • ${len.toFixed(3)} Å • Δχ ${delta.toFixed(2)} • ${ionicPct}% ionic`));
        items.push(div);
    });
    $('bond-section').hidden = false;
    $('bond-list').replaceChildren(...items);

    // VSEPR
    $('geometry-section').hidden = false;
    const rows = [];
    if (vs.center >= 0) {
        rows.push(geomRow('Central atom', getSymbol(mol.atoms[vs.center].z) + (vs.centres > 1 ? ` (1 of ${vs.centres} centres)` : '')));
        rows.push(geomRow('VSEPR class', vs.axe, 'vsepr-axe'));
        rows.push(geomRow('Steric number', String(vs.steric)));
        rows.push(geomRow('Lone pairs (centre)', String(vs.E)));
        rows.push(geomRow('Electron domains', vs.domainGeometry));
        rows.push(geomRow('Molecular shape', vs.shape, 'vsepr-shape'));
        rows.push(geomRow('Ideal angle', vs.idealText));
        rows.push(geomRow('Measured angle', fmtAngleList(vs.observed), 'vsepr-observed'));
    } else {
        rows.push(geomRow('Shape', shape));
        rows.push(geomRow('Lone pairs', String((mol.lonePairs || []).reduce((s, lp) => s + lp[1], 0))));
    }
    $('geometry-info').replaceChildren(...rows);
    $('compression-note').textContent = compressionNote(vs);

    // Dipole
    $('dipole-model').textContent = fmtDebye(dp.magnitude);
    $('dipole-exp').textContent = fmtDebye(mol.mu);
    let verdict;
    if (mol.mu === null || mol.mu === undefined) verdict = dp.magnitude >= 0.05 ? 'Polar (model)' : 'Nonpolar (model)';
    else verdict = mol.mu >= 0.05 ? 'Polar' : 'Nonpolar';
    $('dipole-verdict').textContent = verdict;
    let comment;
    if (dp.magnitude < 0.05 && (mol.mu ?? 0) < 0.05) {
        const polarBonds = dp.bondDipoles.some(b => b.mu >= 0.4);
        comment = polarBonds ? 'Polar bonds, but the symmetric shape makes their dipoles cancel.' : 'No significant bond dipoles.';
    } else if (mol.mu) {
        const ratio = dp.magnitude / mol.mu;
        comment = ratio > 0.75 && ratio < 1.33
            ? 'The Δχ bond-dipole sum is close to the measured value.'
            : 'The bond-dipole sum differs from experiment: lone pairs, charge transfer and polarisation are not in this simple model.';
    } else {
        comment = 'No gas-phase measurement included for comparison.';
    }
    $('dipole-comment').textContent = comment;
    $('dipole-source').textContent = mol.source
        ? (mol !== S.base ? `Showing a force-field geometry. Experimental geometry and μ: ${mol.source}` : `Geometry and μ: ${mol.source}`) : '';
}

function summaryText() {
    const mol = S.mol, vs = S.vsepr;
    const angles = vs.observed.length ? `bond angle ${fmtAngleList(vs.observed)}` : 'no bond angle';
    return `${mol.name}, ${asciiFormula(mol.formula)}: ${shapeName(mol)}, ${vs.axe !== '—' ? vs.axe + ', ' : ''}${mol.atoms.length} atoms, ${angles}. ` +
        `Dipole moment: model ${fmtDebye(S.dipole.magnitude)}, measured ${fmtDebye(mol.mu)}.`;
}

// ═══════════════════════════════════════════════════════════════
// CONTROLLER
// ═══════════════════════════════════════════════════════════════

let a11y = null;

function rebuild(keepView) {
    if (gl) buildScene(keepView);
}

function selectMolecule(mol, opts) {
    opts = opts || {};
    stopRelax();
    S.mol = mol;
    S.base = mol;
    S.ffEnergy = null;
    resetFFReadout();
    S.vsepr = analyseVSEPR(mol);
    S.dipole = dipoleModel(mol);
    document.querySelectorAll('.mol-btn').forEach(b => {
        const on = b.dataset.id === mol.id;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
    });
    rebuild(false);
    updateInfoPanel();
    if (gl && a11y) gl.renderer.domElement.setAttribute('aria-label', `3D model of ${mol.name}. Arrow keys rotate, plus and minus zoom.`);
    if (a11y) a11y.update(summaryText());
    if (!opts.silent) $('mol-status').textContent = '';
    persist();
    emit();
}

function buildMoleculeGrid() {
    const grid = $('molecule-grid');
    const frag = document.createDocumentFragment();
    MOLECULES.forEach(mol => {
        const btn = el('button', 'mol-btn');
        btn.type = 'button';
        btn.dataset.id = mol.id;
        btn.dataset.search = [mol.name, mol.formula, mol.ascii, mol.id, mol.iupac || ''].join(' ').toLowerCase();
        btn.dataset.category = mol.category;
        btn.setAttribute('aria-pressed', 'false');
        btn.append(el('span', 'mol-btn-name', mol.name), el('span', 'mol-btn-formula', mol.formula));
        btn.addEventListener('click', () => selectMolecule(mol));
        frag.appendChild(btn);
    });
    grid.appendChild(frag);
    $('mol-count').textContent = `${MOLECULES.length} molecules`;
    const select = $('mol-category');
    if (select) {
        for (const [key, label] of Object.entries(CATEGORIES)) {
            const n = MOLECULES.filter(m => m.category === key).length;
            if (!n) continue;
            const opt = el('option', null, `${label} (${n})`);
            opt.value = key;
            select.appendChild(opt);
        }
    }
}

function filterMolecules(query) {
    const q = query.trim().toLowerCase();
    const cat = $('mol-category') ? $('mol-category').value : '';
    let shown = 0;
    document.querySelectorAll('.mol-btn').forEach(b => {
        const hit = (!q || b.dataset.search.includes(q)) && (!cat || b.dataset.category === cat);
        b.hidden = !hit;
        if (hit) shown++;
    });
    $('mol-count').textContent = q || cat ? `${shown} of ${MOLECULES.length} molecules` : `${MOLECULES.length} molecules`;
    $('search-empty').hidden = shown > 0;
}

function setActive(selector, attr, value) {
    document.querySelectorAll(selector).forEach(b => {
        const on = b.dataset[attr] === value;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
    });
}

function setToggle(key, value) {
    const map = { labels: ['showLabels', 'show-labels'], lp: ['showLonePairs', 'show-lone-pairs'],
        dipole: ['showDipole', 'show-dipole'], axes: ['showAxes', 'show-axes'] };
    const [prop, id] = map[key];
    S[prop] = !!value;
    $(id).checked = S[prop];
    if (key === 'axes') {
        if (gl) {
            if (S.showAxes && !gl.axes) { gl.axes = new THREE.AxesHelper(3); gl.scene.add(gl.axes); }
            else if (!S.showAxes && gl.axes) { gl.scene.remove(gl.axes); gl.axes.dispose(); gl.axes = null; }
            requestRender();
        }
    } else {
        rebuild(true);
    }
    persist();
    emit();
}

function wireControls() {
    document.querySelectorAll('.mode-btn').forEach(btn => btn.addEventListener('click', () => {
        S.viewMode = btn.dataset.mode;
        setActive('.mode-btn', 'mode', S.viewMode);
        rebuild(true);
        persist();
    }));
    document.querySelectorAll('.color-btn').forEach(btn => btn.addEventListener('click', () => {
        S.colorScheme = btn.dataset.color;
        setActive('.color-btn', 'color', S.colorScheme);
        rebuild(true);
        persist();
    }));
    [['show-labels', 'labels'], ['show-lone-pairs', 'lp'], ['show-dipole', 'dipole'], ['show-axes', 'axes']].forEach(([id, key]) => {
        $(id).addEventListener('change', e => setToggle(key, e.target.checked));
    });
    $('auto-rotate').addEventListener('change', e => {
        S.autoRotate = e.target.checked;
        if (gl) { gl.controls.autoRotate = S.autoRotate; gl.controls.autoRotateSpeed = 2.0; requestRender(); }
    });
    $('btn-reset-view').addEventListener('click', resetCamera);
    $('btn-screenshot').addEventListener('click', () => {
        if (!gl) return;
        gl.renderer.render(gl.scene, gl.camera);
        const link = document.createElement('a');
        link.download = `chemverse-${S.mol ? S.mol.id : 'molecule'}.png`;
        link.href = gl.renderer.domElement.toDataURL('image/png');
        link.click();
    });

    const search = $('mol-search');
    search.addEventListener('input', () => filterMolecules(search.value));
    if ($('mol-category')) $('mol-category').addEventListener('change', () => filterMolecules(search.value));
    $('btn-ff-perturb').addEventListener('click', () => { perturbAtoms(); });
    $('btn-ff-relax').addEventListener('click', () => { relaxAtoms(); });
    $('btn-ff-restore').addEventListener('click', restoreExperimental);
    search.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
            const first = [...document.querySelectorAll('.mol-btn')].find(b => !b.hidden);
            if (first) { e.preventDefault(); first.click(); first.focus(); }
        } else if (e.key === 'Escape') {
            search.value = '';
            filterMolecules('');
        }
    });

    if (gl) {
        const canvas = gl.renderer.domElement;
        canvas.addEventListener('keydown', e => {
            const step = e.shiftKey ? Math.PI / 6 : Math.PI / 18;
            const k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
            if (k) { e.preventDefault(); orbit(k[0], k[1]); }
        });
    }

    if (CV) {
        CV.shortcuts.register('+', 'Zoom in', () => zoom(0.85));
        CV.shortcuts.register('=', 'Zoom in', () => zoom(0.85));
        CV.shortcuts.register('-', 'Zoom out', () => zoom(1 / 0.85));
        CV.shortcuts.register('r', 'Reset the view', resetCamera);
        CV.shortcuts.register('d', 'Show or hide the dipole arrow', () => setToggle('dipole', !S.showDipole));
        CV.shortcuts.register('l', 'Show or hide lone pairs', () => setToggle('lp', !S.showLonePairs));
        CV.shortcuts.register('/', 'Search molecules', () => $('mol-search').focus());
    }
}

function registerExplain() {
    if (typeof ChemExplain === 'undefined') return;
    ChemExplain.register('#geometry-section', 'VSEPR prediction',
        'Count electron domains on the central atom: bonds (a double bond counts once) plus lone pairs. AXₘEₙ names m bonded atoms and n lone pairs. Domains spread out as far as possible; the shape is named from the atoms only.');
    ChemExplain.register('#compression-note', 'Lone-pair compression',
        'A lone pair is held by one nucleus, so it spreads wider than a bonding pair and pushes bonds together: 109.5° (CH₄) → 107° (NH₃) → 104.5° (H₂O).');
    ChemExplain.register('#dipole-section', 'Dipole moment',
        'Each bond dipole is estimated as 1 D per unit of electronegativity difference, pointing toward the more electronegative atom. Their vector sum is the model μ. Compare it with the measured gas-phase value.');
    ChemExplain.register('#lone-pair-toggle', 'Lone pairs',
        'Lobes show non-bonding electron pairs. Their directions come from minimising repulsion with the bonds and with each other.');
    ChemExplain.register('#color-charge', 'Partial charge colouring',
        'Partial charges from the same Δχ bond-dipole model: red atoms are δ−, blue atoms are δ+.');
    ChemExplain.register('#ff-section', 'Force-field relax',
        'A force field treats bonds as springs (rest length from covalent radii and bond order), angles as hinges (ideal angle from VSEPR, 2.5° tighter per lone pair), adds torsion barriers and van der Waals repulsion, then slides the atoms downhill in energy (FIRE minimiser). Perturb, then Relax, to watch the structure find its minimum, and compare it with experiment.');
    ChemExplain.register('#bond-section', 'Bond polarity',
        'Δχ < 0.4 nonpolar, 0.4–1.7 polar, > 1.7 ionic. Percent ionic character uses Pauling’s 1 − exp(−Δχ²/4).');
}

// ═══════════════════════════════════════════════════════════════
// FORCE-FIELD RELAX (maths in forcefield.js, a classic script loaded on demand)
// ═══════════════════════════════════════════════════════════════

const ffReady = import('./forcefield.js')
    .then(() => window.ChemForceField || null)
    .catch(err => { console.warn('[mol3d] forcefield.js not available', err); return null; });
const ff = { model: null, modelFor: null, raf: 0, resolve: null, seed: 1 };

/** The force-field model is built from the experimental structure (it fixes axial/equatorial sites). */
function ffModel(F) {
    if (ff.modelFor !== S.base) { ff.model = F.build(S.base); ff.modelFor = S.base; }
    return ff.model;
}

function stopRelax() {
    if (ff.raf) cancelAnimationFrame(ff.raf);
    ff.raf = 0;
    if (ff.resolve) { const r = ff.resolve; ff.resolve = null; r(null); }
    const btn = $('btn-ff-relax');
    if (btn) btn.disabled = false;
}

function setCoords(x) {
    if (S.mol === S.base) S.mol = { ...S.base, atoms: S.base.atoms.map(a => ({ ...a, pos: [...a.pos] })) };
    S.mol.atoms.forEach((a, i) => { a.pos = [x[3 * i], x[3 * i + 1], x[3 * i + 2]]; });
    S.vsepr = analyseVSEPR(S.mol);
    S.dipole = dipoleModel(S.mol);
    rebuild(true);
}

function resetFFReadout() {
    const out = $('ff-readout');
    if (!out) return;
    out.replaceChildren('Experimental geometry. ', el('strong', null, 'Perturb'), ' jumbles the atoms; ',
        el('strong', null, 'Relax'), ' minimises a simple force field.');
    $('btn-ff-restore').disabled = true;
}

function showFF(F, label, st) {
    const cmp = F.compare(ffModel(F), F.toFlat(S.mol.atoms), F.toFlat(S.base.atoms));
    const parts = [el('strong', null, label), ` · strain energy ${st.energy.toFixed(1)} kJ/mol`];
    if (st.steps) parts.push(` · ${st.steps} steps · max force ${st.maxForce.toFixed(2)} kJ mol⁻¹ Å⁻¹`);
    parts.push(` · vs experiment: bonds ±${cmp.bondRMS.toFixed(3)} Å, angles ±${cmp.angleRMS.toFixed(1)}°`);
    $('ff-readout').replaceChildren(...parts);
    return cmp;
}

function finishFF(message) {
    updateInfoPanel();
    if (a11y) a11y.update(summaryText());
    $('ff-status').textContent = message;
    $('btn-ff-restore').disabled = S.mol === S.base;
    emit();
}

/** Displace every atom at random (seeded) by up to `amp` Å. Resolves to the new strain energy. */
async function perturbAtoms(amp) {
    const F = await ffReady;
    if (!F || !S.base) return null;
    stopRelax();
    const a = amp ?? 0.3;
    const x = F.perturb(F.toFlat(S.mol.atoms), a, ff.seed++);
    setCoords(x);
    const st = { energy: F.energy(ffModel(F), x).total, steps: 0 };
    S.ffEnergy = st.energy;
    showFF(F, 'Perturbed', st);
    finishFF(`Atoms displaced at random by up to ${a} Å. Strain energy ${st.energy.toFixed(1)} kJ/mol. Press Relax to minimise.`);
    return st.energy;
}

/** Minimise the force-field energy, animated unless reduced motion is on. Resolves to the final state. */
async function relaxAtoms() {
    const F = await ffReady;
    if (!F || !S.base) return null;
    stopRelax();
    const min = F.createMinimizer(ffModel(F), F.toFlat(S.mol.atoms));
    const done = st => {
        ff.raf = 0;
        ff.resolve = null;
        $('btn-ff-relax').disabled = false;
        setCoords(min.x);
        S.ffEnergy = st.energy;
        const cmp = showFF(F, st.converged ? 'Relaxed' : 'Stopped', st);
        finishFF(`${st.converged ? 'Converged' : 'Stopped'} after ${st.steps} steps: strain energy ${st.energy.toFixed(1)} kJ/mol. ` +
            `Bond lengths differ from experiment by ${cmp.bondRMS.toFixed(3)} Å and angles by ${cmp.angleRMS.toFixed(1)}° (RMS).`);
        return st;
    };
    if (!gl || (CV && CV.prefs.reducedMotion())) {
        let st = min.state();
        while (!st.done) st = min.step(500);
        return done(st);
    }
    $('btn-ff-relax').disabled = true;
    return new Promise(resolve => {
        ff.resolve = resolve;
        const tick = () => {
            const st = min.step(2);
            setCoords(min.x);
            showFF(F, 'Relaxing', st);
            if (st.done) resolve(done(st));
            else ff.raf = requestAnimationFrame(tick);
        };
        ff.raf = requestAnimationFrame(tick);
    });
}

function restoreExperimental() {
    stopRelax();
    if (!S.base || S.mol === S.base) return;
    S.mol = S.base;
    S.ffEnergy = null;
    S.vsepr = analyseVSEPR(S.mol);
    S.dipole = dipoleModel(S.mol);
    rebuild(true);
    resetFFReadout();
    finishFF('Experimental geometry restored.');
}

// ─── Investigation / host adapter ───
function hostSnapshot() {
    const vs = S.vsepr || {}, mol = S.mol;
    return {
        molecule: mol?.id, name: mol?.name, axe: vs.axe, shape: vs.shape, electronGeometry: vs.domainGeometry,
        steric: vs.steric, lonePairs: vs.E ?? 0, bondAngle: vs.observed?.length ? Number(vs.observed[0].toFixed(1)) : null,
        idealAngle: vs.ideal ?? null, dipoleModel: S.dipole ? Number(S.dipole.magnitude.toFixed(2)) : null,
        dipoleExp: mol?.mu ?? null, polar: mol ? ((mol.mu ?? S.dipole.magnitude) >= 0.05) : null,
        showLonePairs: S.showLonePairs, showDipole: S.showDipole,
        category: mol?.category, structure: mol && mol !== S.base ? 'force-field' : 'experimental',
        ffEnergy: S.ffEnergy === null ? null : Number(S.ffEnergy.toFixed(2)),
    };
}
window.ChemVerseHost = {
    tool: 'mol3d',
    get(name) { return name ? hostSnapshot()[name] : hostSnapshot(); },
    set(name, value) {
        if (name === 'molecule') {
            const m = findMolecule(value);
            if (m) selectMolecule(m);
            return !!m;
        }
        if (name === 'showLonePairs' || name === 'lonePairs') { setToggle('lp', value); return true; }
        if (name === 'showDipole' || name === 'dipole') { setToggle('dipole', value); return true; }
        return false;
    },
    on(evt, cb) {
        if (evt === 'change' && typeof cb === 'function') listeners.push(cb);
        return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); };
    },
    molecules: () => MOLECULES.map(m => m.id),
};
// Debug / test hook
window.Mol3D = { analyseVSEPR, dipoleModel, lonePairDirections, neighbours, findMolecule, molecules: MOLECULES,
    frames: () => (gl ? gl.frames : 0), webgl: !!gl, orbit, zoom,
    relax: relaxAtoms, perturb: perturbAtoms, restore: restoreExperimental, forceField: () => ffReady,
    current: () => S.mol };

// ─── Init ───
buildMoleculeGrid();
setActive('.mode-btn', 'mode', S.viewMode);
setActive('.color-btn', 'color', S.colorScheme);
$('show-labels').checked = S.showLabels;
$('show-lone-pairs').checked = S.showLonePairs;
$('show-dipole').checked = S.showDipole;
$('show-axes').checked = false;
wireControls();
if (S.showAxes) setToggle('axes', true);
if (gl && CV) {
    a11y = CV.canvas.a11y(gl.renderer.domElement, { role: 'application', label: '3D molecule model', summaryEl: '#mol3d-summary' });
} else if (CV) {
    a11y = { update: t => { $('mol3d-summary').textContent = t; } };
}
registerExplain();

const requested = new URLSearchParams(location.search).get('molecule');
let start = findMolecule(requested || initial.molecule);
if (!start) start = MOLECULES[0];
selectMolecule(start, { silent: true });
if (requested && !findMolecule(requested)) {
    $('mol-status').textContent = `No molecule called “${requested}” in this viewer, so ${start.name} is shown instead. Try the search box.`;
}

// ─── Guided investigation (?investigation=vsepr-prediction) ───
function loadInvestigation() {
    if (!new URLSearchParams(location.search).get('investigation')) return;
    const start = () => {
        if (!window.ChemInvestigate) return;
        window.ChemInvestigate.fromURL({ host: window.ChemVerseHost })
            .catch(err => console.warn('[mol3d] investigation', err));
    };
    if (!document.querySelector('link[href="investigate.css"]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'investigate.css';
        document.head.appendChild(link);
    }
    if (window.ChemInvestigate) { start(); return; }
    const s = document.createElement('script');
    s.src = 'investigate.js';
    s.onload = start;
    s.onerror = () => console.warn('[mol3d] investigate.js not available');
    document.head.appendChild(s);
}
loadInvestigation();

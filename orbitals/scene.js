// ============================================
//  ChemVerse — orbitals/scene.js
//  Three.js scene for the orbital viewer: renderer (with a WebGL fallback),
//  nucleus, orbital point clouds, molecule presets and bonds, on-demand
//  rendering (draws on OrbitControls 'change', pauses when the tab is hidden).
// ============================================

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
    SUBSHELL_LABELS, SCENE_PER_A0, getElectronConfiguration, analyseAtom, sampleOrbitalPositions, orbitalName,
} from './sampling.js';

// Colours by orbital type (s, p, d, f). Data colours from ui.css (--data-*).
export const ORBITAL_COLORS = {
    quantum: { name: 'Quantum', s: 0x2F5BEA, p: 0x1E9E5A, d: 0xC98A00, f: 0xD92D3A, proton: 0xD92D3A, neutron: 0x8A8A90, nucleus_glow: 0xD92D3A, bg: 0xF6F6F9 },
    classic: { name: 'Classic', s: 0x1D4ED8, p: 0x15803D, d: 0xA16207, f: 0xB91C1C, proton: 0xC0392B, neutron: 0x6B7280, nucleus_glow: 0xC0392B, bg: 0xF6F6F9 },
    neon: { name: 'Neon', s: 0x0099CC, p: 0x00B35C, d: 0xD9A300, f: 0xCC00CC, proton: 0xE0245E, neutron: 0x2BB38F, nucleus_glow: 0xE0245E, bg: 0xF6F6F9 },
};

/** '#rrggbb' from a 0xRRGGBB number. */
export const hex = n => '#' + n.toString(16).padStart(6, '0');

export const MOLECULES = {
    H2: { name: 'H₂ — Hydrogen', atoms: [{ z: 1, pos: [-1.5, 0, 0] }, { z: 1, pos: [1.5, 0, 0] }], bonds: [{ from: 0, to: 1, order: 1, type: 'covalent' }], info: 'Single covalent bond. Bond length: 74 pm.' },
    O2: { name: 'O₂ — Oxygen', atoms: [{ z: 8, pos: [-2.0, 0, 0] }, { z: 8, pos: [2.0, 0, 0] }], bonds: [{ from: 0, to: 1, order: 2, type: 'covalent' }], info: 'Double covalent bond. Bond length: 121 pm.' },
    N2: { name: 'N₂ — Nitrogen', atoms: [{ z: 7, pos: [-1.8, 0, 0] }, { z: 7, pos: [1.8, 0, 0] }], bonds: [{ from: 0, to: 1, order: 3, type: 'covalent' }], info: 'Triple covalent bond. Bond length: 110 pm. Very strong.' },
    H2O: {
        name: 'H₂O — Water', atoms: [{ z: 8, pos: [0, 0.4, 0] }, { z: 1, pos: [-2.0, -1.2, 0] }, { z: 1, pos: [2.0, -1.2, 0] }],
        bonds: [{ from: 0, to: 1, order: 1, type: 'polar' }, { from: 0, to: 2, order: 1, type: 'polar' }], info: 'Bent geometry (104.5°). Polar covalent bonds.',
    },
    CO2: {
        name: 'CO₂ — Carbon Dioxide', atoms: [{ z: 6, pos: [0, 0, 0] }, { z: 8, pos: [-3.0, 0, 0] }, { z: 8, pos: [3.0, 0, 0] }],
        bonds: [{ from: 0, to: 1, order: 2, type: 'polar' }, { from: 0, to: 2, order: 2, type: 'polar' }], info: 'Linear geometry (180°). Double polar covalent bonds.',
    },
    NaCl: { name: 'NaCl — Sodium Chloride', atoms: [{ z: 11, pos: [-2.5, 0, 0] }, { z: 17, pos: [2.5, 0, 0] }], bonds: [{ from: 0, to: 1, order: 1, type: 'ionic' }], info: 'Ionic bond. Electron transferred from Na to Cl.' },
    CH4: {
        name: 'CH₄ — Methane', atoms: [{ z: 6, pos: [0, 0, 0] }, { z: 1, pos: [2.2, 2.2, 2.2] }, { z: 1, pos: [2.2, -2.2, -2.2] }, { z: 1, pos: [-2.2, 2.2, -2.2] }, { z: 1, pos: [-2.2, -2.2, 2.2] }],
        bonds: [1, 2, 3, 4].map(to => ({ from: 0, to, order: 1, type: 'covalent' })), info: 'Tetrahedral geometry (109.5°). Four single covalent bonds.',
    },
    NH3: {
        name: 'NH₃ — Ammonia', atoms: [{ z: 7, pos: [0, 0.8, 0] }, { z: 1, pos: [-2.0, -1.0, 1.15] }, { z: 1, pos: [2.0, -1.0, 1.15] }, { z: 1, pos: [0, -1.0, -2.3] }],
        bonds: [1, 2, 3].map(to => ({ from: 0, to, order: 1, type: 'polar' })), info: 'Trigonal pyramidal (107°). Polar covalent bonds. Has lone pair.',
    },
};

/** Density (0–1) → periwinkle → violet → magenta → orange → deep red, readable on a light ground. */
function densityToHeatmap(t) {
    t = Math.max(0, Math.min(1, t));
    const stops = [
        [0.00, 0.58, 0.66, 1.00], [0.25, 0.48, 0.31, 0.84], [0.50, 0.84, 0.26, 0.56],
        [0.75, 0.91, 0.47, 0.06], [1.00, 0.70, 0.12, 0.10],
    ];
    for (let i = 1; i < stops.length; i++) {
        if (t <= stops[i][0]) {
            const a = stops[i - 1], b = stops[i], k = (t - a[0]) / (b[0] - a[0]);
            return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
        }
    }
    return [0.70, 0.12, 0.10];
}

function makeDotTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.8, 'rgba(255,255,255,0.5)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
}

function disposeObject(obj) {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => { if (m.map && m.map.userData?.ownTexture) m.map.dispose(); m.dispose(); });
    }
    if (obj.children) obj.children.forEach(disposeObject);
}

/**
 * Create the 3D scene inside `container`.
 * @returns {object|null}  scene API, or null when WebGL is unavailable
 */
export function createScene(container, opts = {}) {
    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        if (!renderer.getContext()) throw new Error('no context');
    } catch (err) {
        console.warn('[viewer] WebGL unavailable:', err && err.message);
        return null;
    }
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, (container.clientWidth || 1) / (container.clientHeight || 1), 0.01, 2000);
    camera.position.set(14, 10, 14);
    renderer.setSize(container.clientWidth || 1, container.clientHeight || 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !opts.reducedMotion;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.5;
    controls.maxDistance = 700;
    controls.autoRotateSpeed = 1.2;

    scene.add(new THREE.AmbientLight(0xffffff, 1.0));
    [[0xffffff, 1.4, 60, [10, 10, 10]], [0xffe3d1, 0.6, 40, [-10, -5, -10]], [0xdce6ff, 0.5, 30, [0, 15, 0]]].forEach(([c, i, d, p]) => {
        const light = new THREE.PointLight(c, i, d);
        light.position.set(...p);
        scene.add(light);
    });

    const atomGroup = new THREE.Group();
    scene.add(atomGroup);
    const dotTexture = makeDotTexture();
    let nucleusGroup = null;

    // ── on-demand rendering ──
    const loop = ChemVerse.canvas.loop(dt => {
        controls.update(dt);
        renderer.render(scene, camera);
        return controls.autoRotate; // keep animating only while auto-rotating
    });
    controls.addEventListener('change', () => loop.invalidate());

    function fit() {
        const w = container.clientWidth || 1, h = container.clientHeight || 1;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        loop.invalidate();
    }
    window.addEventListener('resize', fit);
    if (window.ResizeObserver) new ResizeObserver(fit).observe(container);

    function clear() {
        while (atomGroup.children.length) {
            const child = atomGroup.children[0];
            atomGroup.remove(child);
            disposeObject(child);
        }
        nucleusGroup = null;
    }

    function buildNucleus(protons, neutrons, scheme, glow) {
        const group = new THREE.Group();
        const total = Math.max(1, protons + neutrons);
        const baseRadius = 0.18 * Math.pow(total, 0.2);
        const particles = [];
        for (let i = 0; i < protons; i++) particles.push('proton');
        for (let i = 0; i < neutrons; i++) particles.push('neutron');
        for (let i = particles.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [particles[i], particles[j]] = [particles[j], particles[i]];
        }
        const geo = new THREE.SphereGeometry(baseRadius * 0.45, 16, 16);
        particles.forEach((type, idx) => {
            const phi = Math.acos(1 - 2 * (idx + 0.5) / total);
            const theta = Math.PI * (1 + Math.sqrt(5)) * idx;
            const dist = idx === 0 ? 0 : baseRadius * 1.2 * Math.cbrt((idx + 1) / total);
            const color = type === 'proton' ? scheme.proton : scheme.neutron;
            const mesh = new THREE.Mesh(idx === 0 ? geo : geo.clone(), new THREE.MeshPhongMaterial({
                color, emissive: new THREE.Color(color).multiplyScalar(0.3), shininess: 80, specular: 0x666666,
            }));
            mesh.position.set(dist * Math.sin(phi) * Math.cos(theta), dist * Math.sin(phi) * Math.sin(theta), dist * Math.cos(phi));
            mesh.userData = { type, isNucleon: true };
            group.add(mesh);
        });
        if (glow) {
            const g = new THREE.Mesh(new THREE.SphereGeometry(baseRadius * 2.5, 32, 32), new THREE.MeshBasicMaterial({
                color: scheme.nucleus_glow, transparent: true, opacity: 0.08, side: THREE.BackSide,
            }));
            g.userData.isGlow = true;
            group.add(g);
        }
        return group;
    }

    function buildOrbitalCloud(n, l, m, electrons, densityMult, zeff, st) {
        const count = Math.max(1, Math.round(electrons * 5000 * densityMult));
        const samples = sampleOrbitalPositions(n, l, m, count, { zeff, complex: st.complex, stylized: st.stylizedOrbitals });
        const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
        let max = 0;
        for (const s of samples) if (s.density > max) max = s.density;
        if (!max) max = 1;
        samples.forEach((s, i) => {
            pos[i * 3] = s.x; pos[i * 3 + 1] = s.y; pos[i * 3 + 2] = s.z;
            const c = densityToHeatmap(Math.pow(s.density / max, 0.6));
            col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        // Point size follows the orbital's size so compact inner shells stay legible.
        const meanR = (3 * n * n - l * (l + 1)) / (2 * zeff) * SCENE_PER_A0;
        const size = Math.min(0.3, Math.max(0.012, 0.12 * meanR / 5));
        const points = new THREE.Points(geo, new THREE.PointsMaterial({
            size, map: dotTexture, vertexColors: true, transparent: true, opacity: 0.95,
            sizeAttenuation: true, blending: THREE.NormalBlending, depthWrite: false,
        }));
        points.userData = {
            subshellLabel: `${n}${SUBSHELL_LABELS[l]}`, orbital: orbitalName(n, l, m, st.complex),
            n, l, ml: m, electronCount: electrons, zeff, isOrbitalCloud: true,
        };
        return points;
    }

    function createLabel(text, position, color) {
        const c = document.createElement('canvas');
        c.width = 300; c.height = 64;
        const g = c.getContext('2d');
        g.font = ChemVerse.palette.font(26, 700, 'body');
        g.fillStyle = color;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(text, 150, 32);
        const tex = new THREE.CanvasTexture(c);
        tex.userData.ownTexture = true;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.9 }));
        sprite.position.copy(position);
        sprite.scale.set(3, 0.64, 1);
        return sprite;
    }

    /** Fill each degenerate orbital once before pairing (Hund's rule). */
    function electronsPerOrbital(l, electrons) {
        const k = 2 * l + 1, out = [];
        for (let i = 0; i < k; i++) out.push(Number(i < electrons) + Number(i + k < electrons));
        return out;
    }

    function addAtomClouds(Z, offset, st, densityScale, opacity, highlight) {
        const config = getElectronConfiguration(Z);
        const analysis = analyseAtom(Z, config);
        analysis.forEach(sub => {
            const on = highlight === undefined || highlight === 'all' || highlight === sub.label;
            electronsPerOrbital(sub.l, sub.electrons).forEach((e, i) => {
                if (!e) return;
                const pts = buildOrbitalCloud(sub.n, sub.l, i - sub.l, e, densityScale * (on ? 1 : 0.15), sub.zeff, st);
                if (opacity !== undefined) pts.material.opacity = opacity;
                if (!on) pts.material.opacity = 0.15;
                pts.position.copy(offset);
                atomGroup.add(pts);
            });
        });
        return analysis;
    }

    const api = {
        domElement: renderer.domElement,
        camera, controls,
        invalidate: () => loop.invalidate(),
        setBackground(color) { scene.background = new THREE.Color(color); loop.invalidate(); },

        /**
         * @param {object} element  { z, symbol, neutrons }
         * @param {object} st       viewer state
         * @param {Array} analysis  analyseAtom() output
         * @param {string[]} textColors  label colours by l
         */
        buildAtom(element, st, analysis, textColors) {
            clear();
            const scheme = ORBITAL_COLORS[st.colorScheme];
            nucleusGroup = buildNucleus(element.z, element.neutrons, scheme, st.glowEffects);
            nucleusGroup.scale.setScalar(st.nucleusScale);
            atomGroup.add(nucleusGroup);
            if (st.showLabels) {
                atomGroup.add(createLabel(`${element.z}p  ${element.neutrons}n`, new THREE.Vector3(0, -1.6 * st.nucleusScale, 0), ChemVerse.palette.muted));
            }
            addAtomClouds(element.z, new THREE.Vector3(), st, st.cloudDensity, undefined, st.highlightSubshell);
            if (st.showLabels) {
                analysis.forEach(sub => {
                    const on = st.highlightSubshell === 'all' || st.highlightSubshell === sub.label;
                    const R = sub.meanRadius * SCENE_PER_A0;
                    // Compact inner shells of heavy atoms would pile up at the nucleus: label them only when chosen.
                    if (!on || (R < 1.2 && st.highlightSubshell !== sub.label)) return;
                    const a = sub.l * 0.8;
                    const pos = new THREE.Vector3((R + 1.2) * Math.cos(a), 1.0 + sub.l * 0.4, (R + 1.2) * Math.sin(a));
                    atomGroup.add(createLabel(`${sub.label}`, pos, textColors[sub.l]));
                });
            }
            loop.invalidate();
        },

        buildMolecule(mol, st) {
            clear();
            const scheme = ORBITAL_COLORS[st.colorScheme];
            const center = new THREE.Vector3();
            mol.atoms.forEach(a => center.add(new THREE.Vector3(...a.pos)));
            center.divideScalar(mol.atoms.length);
            let maxDist = 0;
            mol.atoms.forEach(a => { maxDist = Math.max(maxDist, new THREE.Vector3(...a.pos).distanceTo(center)); });
            maxDist = Math.max(maxDist + 4, 6);
            mol.atoms.forEach(atom => {
                const el = opts.elements[atom.z];
                if (!el) return;
                const offset = new THREE.Vector3(...atom.pos);
                const nuc = buildNucleus(el.z, el.neutrons, scheme, st.glowEffects);
                nuc.scale.setScalar(st.nucleusScale * 0.7);
                nuc.position.copy(offset);
                atomGroup.add(nuc);
                addAtomClouds(atom.z, offset, st, st.cloudDensity * 0.4, 0.35);
                if (st.showLabels) atomGroup.add(createLabel(el.symbol, offset.clone().add(new THREE.Vector3(0, -1.5, 0)), ChemVerse.palette.ink));
            });
            mol.bonds.forEach(b => {
                const A = new THREE.Vector3(...mol.atoms[b.from].pos), B = new THREE.Vector3(...mol.atoms[b.to].pos);
                atomGroup.add(buildBondCylinder(A, B, b.order, b.type));
                const cloud = buildBondCloud(A, B, b.order, st.cloudDensity);
                if (cloud) atomGroup.add(cloud);
            });
            const d = maxDist * 2.2;
            camera.position.set(center.x + d * 0.7, center.y + d * 0.5, center.z + d * 0.7);
            controls.target.copy(center);
            controls.update();
            loop.invalidate();
        },

        /** Point the camera at the origin from a distance that fits radius `R` (scene units). */
        frame(R) {
            controls.target.set(0, 0, 0);
            camera.position.set(14, 10, 14).setLength(Math.max(4, R * 2.5));
            controls.update();
            loop.invalidate();
        },

        setNucleusScale(s) { if (nucleusGroup) { nucleusGroup.scale.setScalar(s); loop.invalidate(); } },

        /** Keyboard orbit: angles in radians. */
        rotate(dAzimuth, dPolar) {
            controls._rotateLeft(dAzimuth);
            controls._rotateUp(dPolar);
            controls.update();
        },
        /** factor > 1 zooms in. */
        zoom(factor) {
            camera.position.sub(controls.target).divideScalar(factor).add(controls.target);
            controls.update();
            loop.invalidate();
        },
        setAutoRotate(on) {
            controls.autoRotate = !!on;
            if (on) loop.start(); else loop.stop();
            loop.invalidate();
        },

        /** Raycast a click; returns the hit object's userData or null. */
        pick(clientX, clientY) {
            const r = renderer.domElement.getBoundingClientRect();
            const mouse = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
            const ray = new THREE.Raycaster();
            ray.params.Points.threshold = 0.3;
            ray.setFromCamera(mouse, camera);
            const hits = ray.intersectObjects(atomGroup.children, true);
            return hits.length ? hits[0].object.userData : null;
        },
    };

    function buildBondCylinder(posA, posB, order, type) {
        const group = new THREE.Group();
        const color = { covalent: 0x88ccff, polar: 0xffaa44, ionic: 0xffee44 }[type] || 0x88ccff;
        const dir = new THREE.Vector3().subVectors(posB, posA);
        const length = dir.length();
        const mid = new THREE.Vector3().addVectors(posA, posB).multiplyScalar(0.5);
        const perp = new THREE.Vector3(0, 1, 0);
        if (Math.abs(dir.dot(perp)) / length > 0.9) perp.set(1, 0, 0);
        const side = new THREE.Vector3().crossVectors(dir, perp).normalize();
        const offsets = order === 1 ? [new THREE.Vector3()]
            : order === 2 ? [side.clone().multiplyScalar(0.15), side.clone().multiplyScalar(-0.15)]
                : [new THREE.Vector3(), side.clone().multiplyScalar(0.2), side.clone().multiplyScalar(-0.2)];
        const radius = order === 1 ? 0.06 : 0.04;
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        offsets.forEach(off => {
            const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 8, 1), new THREE.MeshPhongMaterial({
                color, emissive: color, emissiveIntensity: 0.6, transparent: true, opacity: 0.7, shininess: 80,
            }));
            cyl.position.copy(mid).add(off);
            cyl.quaternion.copy(quat);
            cyl.userData = { isBond: true, type, order };
            group.add(cyl);
            const glow = new THREE.Mesh(new THREE.CylinderGeometry(radius * 3, radius * 3, length, 8, 1),
                new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.08, side: THREE.DoubleSide }));
            glow.position.copy(mid).add(off);
            glow.quaternion.copy(quat);
            group.add(glow);
        });
        return group;
    }

    function buildBondCloud(posA, posB, order, density) {
        const dir = new THREE.Vector3().subVectors(posB, posA);
        const length = dir.length();
        if (length < 0.001) return null;
        const mid = new THREE.Vector3().addVectors(posA, posB).multiplyScalar(0.5);
        const u = dir.clone().normalize();
        const up = new THREE.Vector3(0, 1, 0);
        if (Math.abs(u.dot(up)) > 0.9) up.set(1, 0, 0);
        const p1 = new THREE.Vector3().crossVectors(u, up).normalize();
        const p2 = new THREE.Vector3().crossVectors(u, p1).normalize();
        const count = Math.round(order * 2000 * density);
        const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
        const spread = 0.25 + order * 0.08;
        for (let i = 0; i < count; i++) {
            const t = (Math.random() - 0.5) * length * 0.7;
            const ang = Math.random() * Math.PI * 2;
            const r = Math.min(spread * Math.sqrt(-2 * Math.log(Math.max(1e-6, Math.random()))), spread * 3);
            const c = Math.cos(ang) * r, s = Math.sin(ang) * r;
            pos[i * 3] = mid.x + u.x * t + p1.x * c + p2.x * s;
            pos[i * 3 + 1] = mid.y + u.y * t + p1.y * c + p2.y * s;
            pos[i * 3 + 2] = mid.z + u.z * t + p1.z * c + p2.z * s;
            const h = densityToHeatmap(Math.pow(Math.max(0, 1 - Math.abs(t) / (length * 0.35)), 0.8));
            col[i * 3] = h[0]; col[i * 3 + 1] = h[1]; col[i * 3 + 2] = h[2];
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({
            size: 0.11, map: dotTexture, vertexColors: true, transparent: true, opacity: 0.8,
            sizeAttenuation: true, blending: THREE.NormalBlending, depthWrite: false,
        }));
        pts.userData = { isBondCloud: true };
        return pts;
    }

    return api;
}

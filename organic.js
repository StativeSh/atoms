// ChemVerse — Organic Molecule Builder
(function () {
    'use strict';

    const ATOM_DATA = {
        C: { color: '#6E6E73', r: 16, valence: 4, mass: 12.011 }, O: { color: '#D92D3A', r: 14, valence: 2, mass: 15.999 },
        N: { color: '#2F5BEA', r: 14, valence: 3, mass: 14.007 }, S: { color: '#C98A00', r: 15, valence: 2, mass: 32.06 },
        Cl: { color: '#1E9E5A', r: 14, valence: 1, mass: 35.45 }, Br: { color: '#A64BC9', r: 15, valence: 1, mass: 79.904 },
        F: { color: '#0E9F95', r: 12, valence: 1, mass: 18.998 }, H: { color: '#9A9AA2', r: 8, valence: 1, mass: 1.008 }
    };

    const CHAIN_NAMES = ['', 'meth', 'eth', 'prop', 'but', 'pent', 'hex', 'hept', 'oct', 'non', 'dec'];

    let atoms = [], bonds = [], selectedAtom = null, dragAtom = null, tool = 'C', bondOrder = 1;
    const canvas = document.getElementById('org-canvas'), ctx = canvas.getContext('2d');

    // ─── Tool Selectors ───
    document.querySelectorAll('.atom-btn').forEach(b => b.addEventListener('click', () => {
        tool = b.dataset.atom;
        document.querySelectorAll('.atom-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
    }));
    document.querySelectorAll('.bond-btn').forEach(b => b.addEventListener('click', () => {
        bondOrder = +b.dataset.bond;
        document.querySelectorAll('.bond-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
    }));

    // ─── Quick Builds ───
    document.querySelectorAll('.quick-btn').forEach(b => b.addEventListener('click', () => {
        if (b.dataset.chain) buildChain(+b.dataset.chain);
        else if (b.dataset.preset) buildPreset(b.dataset.preset);
    }));
    document.getElementById('btn-clear').addEventListener('click', () => { atoms = []; bonds = []; selectedAtom = null; draw(); updateInfo(); });
    document.getElementById('btn-add-h').addEventListener('click', autoAddH);

    function buildChain(n) {
        atoms = []; bonds = [];
        for (let i = 0; i < n; i++) {
            atoms.push({ el: 'C', x: 150 + i * 80, y: 225 + (i % 2) * 30 });
            if (i > 0) bonds.push({ a: i - 1, b: i, order: 1 });
        }
        autoAddH(); draw(); updateInfo();
    }

    function buildPreset(name) {
        atoms = []; bonds = [];
        if (name === 'ethanol') {
            atoms.push({ el: 'C', x: 250, y: 225 }, { el: 'C', x: 370, y: 225 }, { el: 'O', x: 490, y: 225 }, { el: 'H', x: 540, y: 225 });
            bonds.push({ a: 0, b: 1, order: 1 }, { a: 1, b: 2, order: 1 }, { a: 2, b: 3, order: 1 });
            autoAddH();
        } else if (name === 'acetone') {
            atoms.push({ el: 'C', x: 250, y: 225 }, { el: 'C', x: 400, y: 225 }, { el: 'C', x: 550, y: 225 }, { el: 'O', x: 400, y: 120 });
            bonds.push({ a: 0, b: 1, order: 1 }, { a: 1, b: 2, order: 1 }, { a: 1, b: 3, order: 2 });
            autoAddH();
        } else if (name === 'acetic-acid') {
            atoms.push({ el: 'C', x: 250, y: 225 }, { el: 'C', x: 400, y: 225 }, { el: 'O', x: 400, y: 120 }, { el: 'O', x: 530, y: 225 }, { el: 'H', x: 600, y: 225 });
            bonds.push({ a: 0, b: 1, order: 1 }, { a: 1, b: 2, order: 2 }, { a: 1, b: 3, order: 1 }, { a: 3, b: 4, order: 1 });
            autoAddH();
        } else if (name === 'benzene') {
            const cx = 400, cy = 225, r = 80;
            for (let i = 0; i < 6; i++) {
                const a = Math.PI / 2 + i * Math.PI / 3;
                atoms.push({ el: 'C', x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) });
            }
            for (let i = 0; i < 6; i++) bonds.push({ a: i, b: (i + 1) % 6, order: i % 2 === 0 ? 2 : 1 });
            autoAddH();
        }
        draw(); updateInfo();
    }

    function autoAddH() {
        // Add implicit H to satisfy valence — iterate only over existing atoms
        const origLen = atoms.length;
        for (let i = 0; i < origLen; i++) {
            const atom = atoms[i];
            if (atom.el === 'H') continue; // don't add H to H
            const v = ATOM_DATA[atom.el].valence;
            let used = 0;
            bonds.forEach(b => { if (b.a === i || b.b === i) used += b.order; });
            const need = v - used;
            if (need <= 0) continue;
            for (let j = 0; j < need; j++) {
                const angle = (j / need) * Math.PI * 2 - Math.PI / 2;
                const dist = 35;
                atoms.push({ el: 'H', x: atom.x + dist * Math.cos(angle + j * 0.8), y: atom.y + dist * Math.sin(angle + j * 0.8) });
                bonds.push({ a: i, b: atoms.length - 1, order: 1 });
            }
        }
        draw(); updateInfo();
    }

    // ─── Canvas Interaction ───
    canvas.addEventListener('mousedown', e => {
        const { x, y } = canvasCoords(e);
        const hit = findAtom(x, y);
        if (hit !== null) {
            if (selectedAtom !== null && selectedAtom !== hit) {
                // Bond between selected and hit
                const existing = bonds.find(b => (b.a === selectedAtom && b.b === hit) || (b.a === hit && b.b === selectedAtom));
                if (existing) existing.order = Math.min(3, existing.order + 1);
                else bonds.push({ a: selectedAtom, b: hit, order: bondOrder });
                selectedAtom = null;
            } else {
                selectedAtom = hit; dragAtom = hit;
            }
        } else {
            // New atom
            atoms.push({ el: tool, x, y });
            if (selectedAtom !== null) {
                bonds.push({ a: selectedAtom, b: atoms.length - 1, order: bondOrder });
                selectedAtom = null;
            } else {
                selectedAtom = atoms.length - 1;
            }
        }
        draw(); updateInfo();
    });

    canvas.addEventListener('mousemove', e => {
        if (dragAtom === null) return;
        const { x, y } = canvasCoords(e);
        atoms[dragAtom].x = x; atoms[dragAtom].y = y;
        draw();
    });
    canvas.addEventListener('mouseup', () => { dragAtom = null; });

    function canvasCoords(e) {
        const rect = canvas.getBoundingClientRect();
        return { x: (e.clientX - rect.left) * (canvas.width / rect.width), y: (e.clientY - rect.top) * (canvas.height / rect.height) };
    }
    function findAtom(x, y) {
        for (let i = atoms.length - 1; i >= 0; i--) {
            const a = atoms[i], d = Math.sqrt((a.x - x) ** 2 + (a.y - y) ** 2);
            if (d < (ATOM_DATA[a.el].r + 5)) return i;
        }
        return null;
    }

    // ═══════════════════════════════════
    // Canvas Drawing
    // ═══════════════════════════════════
    function draw() {
        const w = canvas.width, h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#FFFFFF'); bg.addColorStop(1, '#F6F6F9');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

        // Bonds
        bonds.forEach(b => {
            const aa = atoms[b.a], bb = atoms[b.b];
            const dx = bb.x - aa.x, dy = bb.y - aa.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
            const nx = -dy / len * 3, ny = dx / len * 3;
            ctx.strokeStyle = 'rgba(29,29,31,0.45)'; ctx.lineWidth = 2;
            if (b.order === 1) { ctx.beginPath(); ctx.moveTo(aa.x, aa.y); ctx.lineTo(bb.x, bb.y); ctx.stroke(); }
            else if (b.order === 2) {
                ctx.beginPath(); ctx.moveTo(aa.x + nx, aa.y + ny); ctx.lineTo(bb.x + nx, bb.y + ny); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(aa.x - nx, aa.y - ny); ctx.lineTo(bb.x - nx, bb.y - ny); ctx.stroke();
            } else if (b.order === 3) {
                ctx.beginPath(); ctx.moveTo(aa.x, aa.y); ctx.lineTo(bb.x, bb.y); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(aa.x + nx * 2, aa.y + ny * 2); ctx.lineTo(bb.x + nx * 2, bb.y + ny * 2); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(aa.x - nx * 2, aa.y - ny * 2); ctx.lineTo(bb.x - nx * 2, bb.y - ny * 2); ctx.stroke();
            }
        });

        // Atoms
        atoms.forEach((a, i) => {
            const d = ATOM_DATA[a.el];
            ctx.beginPath(); ctx.arc(a.x, a.y, d.r, 0, Math.PI * 2);
            ctx.fillStyle = i === selectedAtom ? d.color + '88' : d.color + '33';
            ctx.fill();
            ctx.strokeStyle = i === selectedAtom ? '#2F5BEA' : d.color;
            ctx.lineWidth = i === selectedAtom ? 2.5 : 1.5;
            ctx.stroke();
            ctx.fillStyle = d.color; ctx.font = `600 ${d.r > 12 ? 14 : 11}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(a.el, a.x, a.y);
        });

        if (atoms.length === 0) {
            ctx.fillStyle = '#8A8A90'; ctx.font = '500 16px "Inter Tight", Inter, sans-serif'; ctx.textAlign = 'center';
            ctx.fillText('Click to place atoms • Click two atoms to bond them', w / 2, h / 2);
        }
    }

    // ═══════════════════════════════════
    // Analysis: Formula, IUPAC, FG
    // ═══════════════════════════════════
    function updateInfo() {
        if (atoms.length === 0) {
            ['iupac-name', 'mol-formula2', 'mol-weight', 'dou'].forEach(id => document.getElementById(id).textContent = '—');
            document.getElementById('fg-detected').innerHTML = '<span style="color:#8A8A90">No molecule</span>';
            document.getElementById('mol-formula').textContent = '—'; document.getElementById('mol-mw').textContent = '—';
            return;
        }
        // Count elements
        const counts = {};
        atoms.forEach(a => counts[a.el] = (counts[a.el] || 0) + 1);
        // Hill notation puts C and H first only when carbon is present.
        let formula = '';
        if (counts.C) {
            formula += 'C' + (counts.C > 1 ? counts.C : ''); delete counts.C;
            if (counts.H) { formula += 'H' + (counts.H > 1 ? counts.H : ''); delete counts.H; }
        }
        Object.keys(counts).sort().forEach(el => formula += el + (counts[el] > 1 ? counts[el] : ''));
        // MW
        let mw = 0; atoms.forEach(a => mw += ATOM_DATA[a.el].mass);
        document.getElementById('mol-formula2').textContent = formula;
        document.getElementById('mol-formula').textContent = 'Formula: ' + formula;
        document.getElementById('mol-weight').textContent = mw.toFixed(2) + ' g/mol';
        document.getElementById('mol-mw').textContent = 'MW: ' + mw.toFixed(1);

        // DoU
        const c2 = {};
        atoms.forEach(a => c2[a.el] = (c2[a.el] || 0) + 1);
        const nC = c2.C || 0, nH = (c2.H || 0), nN = (c2.N || 0), nHal = (c2.F || 0) + (c2.Cl || 0) + (c2.Br || 0);
        const graph = inspectMolecule();
        const dou = nC > 0 ? (2 * nC + 2 + nN - nH - nHal) / 2 : 0;
        document.getElementById('dou').textContent = graph.valid && graph.connected && graph.complete && dou >= 0 ? dou.toFixed(0) : '—';

        // IUPAC naming (simple alkanes/alkenes/alkynes/alcohols)
        document.getElementById('iupac-name').textContent = getIUPAC(graph);

        // Functional group detection
        detectFG(graph);
    }

    // Ring detection over the carbon skeleton (C-C bonds only)
    function carbonRingInfo() {
        const adj = new Map();
        atoms.forEach((a, i) => { if (a.el === 'C') adj.set(i, []); });
        bonds.forEach(b => {
            if (adj.has(b.a) && adj.has(b.b)) { adj.get(b.a).push({ to: b.b, order: b.order }); adj.get(b.b).push({ to: b.a, order: b.order }); }
        });
        // cycle exists if the C-C graph has a union-find collision
        const parent = [...adj.keys()].reduce((m, k) => m.set(k, k), new Map());
        const find = x => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
        let cyclic = false;
        bonds.forEach(b => {
            if (!adj.has(b.a) || !adj.has(b.b)) return;
            const ra = find(b.a), rb = find(b.b);
            if (ra === rb) cyclic = true; else parent.set(ra, rb);
        });
        // aromatic: a six-membered carbon ring whose bonds alternate double / single
        let aromatic = false;
        const walk = (start, cur, path, orders) => {
            if (aromatic) return;
            if (path.length === 6) {
                const closing = adj.get(cur).find(e => e.to === start);
                if (closing) {
                    const o = orders.concat(closing.order);
                    if (o.every((v, i) => v === (i % 2 === 0 ? o[0] : 3 - o[0])) && (o[0] === 1 || o[0] === 2)) aromatic = true;
                }
                return;
            }
            adj.get(cur).forEach(e => { if (!path.includes(e.to)) walk(start, e.to, path.concat(e.to), orders.concat(e.order)); });
        };
        if (cyclic) [...adj.keys()].forEach(k => walk(k, k, [k], []));
        return { cyclic, aromatic };
    }

    function inspectMolecule() {
        const neighbors = atoms.map(() => []);
        for (const { a, b, order } of bonds) {
            neighbors[a].push({ index: b, order });
            neighbors[b].push({ index: a, order });
        }
        const connected = new Set([0]);
        const pending = [0];
        while (pending.length) {
            for (const { index } of neighbors[pending.pop()]) {
                if (connected.has(index)) continue;
                connected.add(index);
                pending.push(index);
            }
        }
        const valences = neighbors.map(edges => edges.reduce((sum, edge) => sum + edge.order, 0));
        const valid = atoms.every((atom, i) => valences[i] <= ATOM_DATA[atom.el].valence);
        const complete = atoms.every((atom, i) => valences[i] === ATOM_DATA[atom.el].valence);
        return { neighbors, connected: connected.size === atoms.length, valid, complete };
    }

    function getIUPAC(graph) {
        if (!graph.valid) return 'Invalid valence';
        if (!graph.connected) return 'Disconnected fragments';
        if (!graph.complete) return 'Incomplete valence';

        const elements = atoms.map(atom => atom.el);
        const carbons = elements.filter(el => el === 'C').length;
        const hydrogen = elements.filter(el => el === 'H').length;
        const carbonDegree = graph.neighbors.map(edges => edges.filter(edge => elements[edge.index] === 'C').length);
        const hydrocarbon = carbons + hydrogen === atoms.length;
        if (hydrocarbon && carbons === 6 && hydrogen === 6 &&
            elements.every((el, i) => el !== 'C' || carbonDegree[i] === 2) && carbonRingInfo().aromatic) return 'benzene';
        if (hydrocarbon && CHAIN_NAMES[carbons] && hydrogen === 2 * carbons + 2 &&
            elements.every((el, i) => el !== 'C' || carbonDegree[i] <= 2)) return CHAIN_NAMES[carbons] + 'ane';

        const attached = (i, element, order) => graph.neighbors[i].filter(edge =>
            elements[edge.index] === element && edge.order === order);
        const carbonyl = elements.findIndex((el, i) => el === 'C' && attached(i, 'O', 2).length);
        if (carbons === 3 && hydrogen === 6 && elements.length === 10 &&
            carbonyl >= 0 && attached(carbonyl, 'C', 1).length === 2) return 'propan-2-one';
        if (carbons === 2 && hydrogen === 4 && elements.length === 8 &&
            carbonyl >= 0 && attached(carbonyl, 'O', 1).some(edge => attached(edge.index, 'H', 1).length)) return 'ethanoic acid';
        if (carbons === 2 && hydrogen === 6 && elements.length === 9 &&
            elements.some((el, i) => el === 'O' && attached(i, 'C', 1).length && attached(i, 'H', 1).length)) return 'ethanol';
        return 'Name unavailable';
    }

    function detectFG(graph) {
        const fgs = [];
        const hasBond = (i, element, order) => graph.neighbors[i].some(edge =>
            atoms[edge.index].el === element && edge.order === order);
        const match = (element, predicate) => atoms.some((atom, i) => atom.el === element && predicate(i));
        const add = (name, color) => fgs.push({ name, color });

        if (graph.valid && graph.connected) {
            const acid = match('C', i => hasBond(i, 'O', 2) && graph.neighbors[i].some(edge =>
                edge.order === 1 && atoms[edge.index].el === 'O' && hasBond(edge.index, 'H', 1)));
            if (match('C', i => hasBond(i, 'O', 2))) add('Carbonyl (C=O)', '#C77700');
            if (acid) add('Carboxylic acid (–COOH)', '#D92D3A');
            if (match('O', i => hasBond(i, 'H', 1) && graph.neighbors[i].some(edge =>
                edge.order === 1 && atoms[edge.index].el === 'C' && !hasBond(edge.index, 'O', 2)))) {
                add('Hydroxyl (–OH)', '#D92D3A');
            }
            const aromatic = carbonRingInfo().aromatic;
            if (aromatic) add('Aromatic ring', '#1E9E5A');
            else if (match('C', i => hasBond(i, 'C', 2))) add('Alkene (C=C)', '#1E9E5A');
            if (match('C', i => hasBond(i, 'C', 3))) add('Alkyne (C≡C)', '#0E9F95');
            if (match('N', i => graph.neighbors[i].length === 3 &&
                graph.neighbors[i].every(edge => edge.order === 1 && ['C', 'H'].includes(atoms[edge.index].el)) &&
                graph.neighbors[i].some(edge => atoms[edge.index].el === 'C') &&
                graph.neighbors[i].every(edge => !hasBond(edge.index, 'O', 2)))) add('Amine', '#2F5BEA');
            for (const [element, label] of [['Cl', 'Chloro'], ['Br', 'Bromo'], ['F', 'Fluoro']]) {
                if (match(element, i => hasBond(i, 'C', 1))) add(label, '#1E9E5A');
            }
            if (match('S', i => hasBond(i, 'H', 1) && hasBond(i, 'C', 1))) add('Thiol (–SH)', '#C98A00');
            if (match('C', i => hasBond(i, 'N', 3))) add('Nitrile (C≡N)', '#7A4FD6');
        }

        const el = document.getElementById('fg-detected');
        el.innerHTML = ''; // Clear previous content safely
        if (fgs.length === 0) {
            const span = document.createElement('span');
            span.style.color = '#8A8A90';
            span.textContent = 'None detected';
            el.appendChild(span);
            return;
        }
        fgs.forEach(f => {
            const div = document.createElement('div');
            div.className = 'fg-tag2';
            const dot = document.createElement('i');
            dot.className = 'fg-dot';
            dot.style.background = f.color;
            div.appendChild(dot);
            div.appendChild(document.createTextNode(f.name));
            el.appendChild(div);
        });
    }

    // ─── Init ───
    draw(); updateInfo();
    buildChain(3); // Start with propane
})();

    // ─── Explain Mode Hooks ───
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#org-canvas', 'Molecular Structure', '<b>Carbon (C)</b> forms 4 bonds.<br><b>Nitrogen (N)</b> forms 3 bonds.<br><b>Oxygen (O)</b> forms 2 bonds.<br><b>Hydrogen (H)</b> forms 1 bond.<br>Lines represent shared electron pairs.');
        ChemExplain.register('.org-info .info-card:nth-child(2)', 'IUPAC Naming', 'The standard systematic method of naming chemical compounds based on the longest carbon chain and functional group priorities.');
        ChemExplain.register('.org-info .info-card:nth-child(5)', 'Degree of Unsaturation', 'Also known as the Index of Hydrogen Deficiency (IHD).<br>Indicates the total number of rings and/pi bonds.<br><span class="tt-formula">DoU = C + 1 - H/2 + N/2 - X/2</span>');
    }

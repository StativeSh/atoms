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

    const elementPicker = document.getElementById('org-element');
    const selectedPicker = document.getElementById('org-selected');
    const targetPicker = document.getElementById('org-bond-target');
    const orderPicker = document.getElementById('org-bond-order');
    const connectButton = document.getElementById('org-connect');
    const removeButton = document.getElementById('org-remove');
    const summary = document.getElementById('org-summary');
    const atomButtons = document.querySelectorAll('.atom-btn');
    const bondButtons = document.querySelectorAll('.bond-btn');

    for (const symbol of Object.keys(ATOM_DATA)) elementPicker.add(new Option(symbol, symbol));
    function selectElement(symbol) {
        tool = elementPicker.value = symbol;
        atomButtons.forEach(button => {
            const active = button.dataset.atom === tool;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }
    function selectOrder(order) {
        bondOrder = Number(order);
        orderPicker.value = String(order);
        bondButtons.forEach(button => {
            const active = Number(button.dataset.bond) === bondOrder;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }
    elementPicker.addEventListener('change', () => selectElement(elementPicker.value));
    orderPicker.addEventListener('change', () => selectOrder(orderPicker.value));
    atomButtons.forEach(button => button.addEventListener('click', () => selectElement(button.dataset.atom)));
    bondButtons.forEach(button => button.addEventListener('click', () => selectOrder(button.dataset.bond)));
    selectElement('C');
    selectOrder(1);

    selectedPicker.addEventListener('change', () => {
        selectedAtom = selectedPicker.value === '' ? null : Number(selectedPicker.value);
        draw(); updateCanvasControls();
    });
    connectButton.addEventListener('click', () => {
        if (selectedAtom === null || targetPicker.value === '') return;
        const target = Number(targetPicker.value);
        setBond(selectedAtom, target, bondOrder);
        draw(); updateInfo(`Set a ${orderPicker.selectedOptions[0].textContent.toLowerCase()} bond between atoms ${selectedAtom + 1} and ${target + 1}.`);
    });
    removeButton.addEventListener('click', removeSelected);
    document.getElementById('org-add').addEventListener('click', () => {
        const grid = Array.from({ length: 77 }, (_, i) => ({
            x: 55 + (i % 11) * 69, y: 45 + Math.floor(i / 11) * 60
        }));
        const point = grid.find(({ x, y }) => atoms.every(atom => Math.hypot(x - atom.x, y - atom.y) > 35));
        if (point) placeAtom(point.x, point.y);
        else summary.textContent = 'No clear space. Remove or move an atom before placing another.';
    });

    function updateCanvasControls(message = '') {
        const previousTarget = targetPicker.value;
        const options = () => atoms.map((atom, i) => new Option(`${i + 1}. ${atom.el}`, String(i)));
        selectedPicker.replaceChildren(new Option('None', ''), ...options());
        selectedPicker.value = selectedAtom === null ? '' : String(selectedAtom);
        const targets = options().filter(option => option.value !== selectedPicker.value);
        targetPicker.replaceChildren(...targets);
        if (targets.some(option => option.value === previousTarget)) targetPicker.value = previousTarget;
        connectButton.disabled = selectedAtom === null || !targets.length;
        removeButton.disabled = selectedAtom === null;
        const selection = selectedAtom === null ? '' : ` Selected atom ${selectedAtom + 1}: ${atoms[selectedAtom].el}.`;
        summary.textContent = [message, `${atoms.length} atoms, ${bonds.length} bonds.${selection}`].filter(Boolean).join(' ');
    }

    function setBond(a, b, order) {
        const current = bonds.find(bond => (bond.a === a && bond.b === b) || (bond.a === b && bond.b === a));
        if (current) current.order = order;
        else bonds.push({ a, b, order });
    }

    function placeAtom(x, y) {
        const index = atoms.push({ el: tool, x, y }) - 1;
        if (selectedAtom !== null) {
            setBond(selectedAtom, index, bondOrder);
            selectedAtom = null;
        } else selectedAtom = index;
        draw(); updateInfo();
    }

    function removeSelected() {
        if (selectedAtom === null) return;
        const removed = selectedAtom;
        atoms.splice(removed, 1);
        bonds = bonds.filter(bond => bond.a !== removed && bond.b !== removed).map(({ a, b, order }) => ({
            a: a > removed ? a - 1 : a, b: b > removed ? b - 1 : b, order
        }));
        selectedAtom = null;
        draw(); updateInfo();
    }

    // ─── Quick Builds ───
    document.querySelectorAll('.quick-btn').forEach(b => b.addEventListener('click', () => {
        if (b.dataset.chain) buildChain(+b.dataset.chain);
        else if (b.dataset.preset) buildPreset(b.dataset.preset);
    }));
    document.getElementById('btn-clear').addEventListener('click', () => { atoms = []; bonds = []; selectedAtom = null; draw(); updateInfo(); });
    document.getElementById('btn-add-h').addEventListener('click', autoAddH);

    function buildChain(n) {
        atoms = []; bonds = []; selectedAtom = null;
        for (let i = 0; i < n; i++) {
            atoms.push({ el: 'C', x: 150 + i * 80, y: 225 + (i % 2) * 30 });
            if (i > 0) bonds.push({ a: i - 1, b: i, order: 1 });
        }
        autoAddH(); draw(); updateInfo();
    }

    function buildPreset(name) {
        atoms = []; bonds = [];
        selectedAtom = null;
        const record = Object.hasOwn(MOLECULE_RECORDS, name) ? MOLECULE_RECORDS[name] : null;
        if (record) {
            const symbols = { 6: 'C', 8: 'O' };
            atoms = record.layout.map(([x, y], i) => ({ el: symbols[record.atoms[i].z], x, y }));
            bonds = record.bonds.filter(([a, b]) => a < atoms.length && b < atoms.length)
                .map(([a, b, order]) => ({ a, b, order }));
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
    canvas.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        const { x, y } = canvasCoords(event);
        const hit = findAtom(x, y);
        if (hit === null) {
            placeAtom(x, y);
            return;
        }
        if (selectedAtom !== null && selectedAtom !== hit) {
            setBond(selectedAtom, hit, bondOrder);
            selectedAtom = null;
        } else {
            selectedAtom = dragAtom = hit;
            canvas.setPointerCapture(event.pointerId);
        }
        draw(); updateInfo();
    });
    canvas.addEventListener('pointermove', event => {
        if (dragAtom === null || !canvas.hasPointerCapture(event.pointerId)) return;
        const { x, y } = canvasCoords(event);
        moveAtom(atoms[dragAtom], x, y);
    });
    canvas.addEventListener('lostpointercapture', () => { dragAtom = null; });
    canvas.addEventListener('keydown', event => {
        if (selectedAtom === null) return;
        if (event.key === 'Delete') {
            event.preventDefault();
            removeSelected();
            return;
        }
        const delta = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[event.key];
        if (!delta) return;
        event.preventDefault();
        const atom = atoms[selectedAtom];
        moveAtom(atom, atom.x + delta[0], atom.y + delta[1]);
        summary.textContent = `Moved atom ${selectedAtom + 1}: ${atom.el} to ${Math.round(atom.x)}, ${Math.round(atom.y)}.`;
    });

    function moveAtom(atom, x, y) {
        atom.x = Math.max(20, Math.min(canvas.width - 20, x));
        atom.y = Math.max(20, Math.min(canvas.height - 20, y));
        draw();
    }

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
            ctx.fillText('Place an atom to start', w / 2, h / 2);
        }
    }

    // ═══════════════════════════════════
    // Analysis: Formula, IUPAC, FG
    // ═══════════════════════════════════
    function updateInfo(message) {
        updateCanvasControls(message);
        if (atoms.length === 0) {
            document.getElementById('molecule-links').hidden = true;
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
        const iupac = getIUPAC(graph);
        document.getElementById('iupac-name').textContent = iupac;
        const record = Object.values(MOLECULE_RECORDS).find(molecule => molecule.iupac === iupac);
        document.getElementById('molecule-links').hidden = !record;
        if (record) {
            document.getElementById('open-3d').href = `mol3d.html?molecule=${record.id}`;
            document.getElementById('open-spectrum').href = `spectroscopy.html?molecule=${record.id}`;
        }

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
    const moleculeId = new URLSearchParams(location.search).get('molecule');
    if (Object.hasOwn(MOLECULE_RECORDS, moleculeId)) buildPreset(moleculeId);
    else buildChain(3);
})();

    // ─── Explain Mode Hooks ───
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#org-canvas', 'Molecular Structure', '<b>Carbon (C)</b> forms 4 bonds.<br><b>Nitrogen (N)</b> forms 3 bonds.<br><b>Oxygen (O)</b> forms 2 bonds.<br><b>Hydrogen (H)</b> forms 1 bond.<br>Lines represent shared electron pairs.');
        ChemExplain.register('.org-info .info-card:nth-child(2)', 'IUPAC Naming', 'The standard systematic method of naming chemical compounds based on the longest carbon chain and functional group priorities.');
        ChemExplain.register('.org-info .info-card:nth-child(5)', 'Degree of Unsaturation', 'Also known as the Index of Hydrogen Deficiency (IHD).<br>Indicates the total number of rings and/pi bonds.<br><span class="tt-formula">DoU = C + 1 - H/2 + N/2 - X/2</span>');
    }

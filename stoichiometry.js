// ============================================
//  ChemVerse — Stoichiometry & limiting reagent lab
//  Formula parser (parentheses, hydrates) → molar mass from ALL_ELEMENTS,
//  limiting reagent, theoretical yield, excess and percent yield, with an
//  on-demand animated bar chart of the amounts during the reaction.
// ============================================

(function () {
    'use strict';

    const CV = window.ChemVerse;
    const pal = CV.palette;
    const fmt = CV.fmt;

    // ─────────────── Formula parsing ───────────────

    const SUB_DIGITS = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
    const TO_SUB = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];

    const ATOMIC_MASS = {};
    (typeof ALL_ELEMENTS !== 'undefined' ? ALL_ELEMENTS : CV.elements || []).forEach(el => {
        ATOMIC_MASS[el.symbol] = el.mass;
    });

    /** Replace Unicode subscript digits by ASCII digits. */
    function normalise(str) {
        return String(str).replace(/[₀-₉]/g, ch => SUB_DIGITS[ch]).trim();
    }

    /** Display form: subscripts for atom counts, normal digits for hydrate multipliers. */
    function pretty(formula) {
        return normalise(formula).replace(/([A-Za-z)\]])(\d+)/g, (_, a, d) => a + d.replace(/\d/g, c => TO_SUB[c]))
            .replace(/[*.•]/g, '·');
    }

    function mergeInto(target, src, mult) {
        Object.keys(src).forEach(k => { target[k] = (target[k] || 0) + src[k] * mult; });
    }

    function parseGroup(s) {
        const stack = [{}];
        let i = 0;
        const readNum = () => {
            let j = i;
            while (j < s.length && s[j] >= '0' && s[j] <= '9') j++;
            const n = j > i ? parseInt(s.slice(i, j), 10) : 1;
            i = j;
            return n;
        };
        while (i < s.length) {
            const ch = s[i];
            if (ch === '(' || ch === '[') {
                stack.push({});
                i++;
            } else if (ch === ')' || ch === ']') {
                i++;
                if (stack.length < 2) throw new Error('Unbalanced parentheses in ' + s);
                const n = readNum();
                const top = stack.pop();
                mergeInto(stack[stack.length - 1], top, n);
            } else if (ch >= 'A' && ch <= 'Z') {
                let sym = ch;
                i++;
                if (i < s.length && s[i] >= 'a' && s[i] <= 'z') { sym += s[i]; i++; }
                if (!(sym in ATOMIC_MASS)) throw new Error('Unknown element ' + sym);
                const n = readNum();
                const top = stack[stack.length - 1];
                top[sym] = (top[sym] || 0) + n;
            } else {
                throw new Error('Unexpected "' + ch + '" in ' + s);
            }
        }
        if (stack.length !== 1) throw new Error('Unbalanced parentheses in ' + s);
        return stack[0];
    }

    /**
     * Parse a formula such as "Ca(OH)2", "K4[Fe(CN)6]" or "CuSO4·5H2O" into atom counts.
     * @param {string} formula
     * @returns {Object<string, number>}
     */
    function parseFormula(formula) {
        const s = normalise(formula).replace(/\s+/g, '');
        if (!s) throw new Error('Empty formula');
        const total = {};
        s.split(/[·•*.]/).forEach(part => {
            if (!part) throw new Error('Empty hydrate part in ' + formula);
            const m = /^(\d*)(.+)$/.exec(part);
            const mult = m[1] ? parseInt(m[1], 10) : 1;
            mergeInto(total, parseGroup(m[2]), mult);
        });
        return total;
    }

    /** Molar mass in g/mol. */
    function molarMass(formula) {
        const atoms = parseFormula(formula);
        return Object.keys(atoms).reduce((sum, sym) => sum + atoms[sym] * ATOMIC_MASS[sym], 0);
    }

    // ─────────────── Reactions ───────────────

    function parseSide(side) {
        return side.split(/\s\+\s/).map(term => {
            let t = normalise(term).replace(/\((s|l|g|aq)(,[^)]*)?\)\s*$/, '').trim();
            const m = /^(\d+)\s*(.+)$/.exec(t);
            const nu = m ? parseInt(m[1], 10) : 1;
            if (m) t = m[2];
            return { f: t, nu };
        });
    }

    function parseEquation(eq) {
        const sides = eq.split(/→|⇌|->|=/);
        if (sides.length !== 2) throw new Error('Cannot parse ' + eq);
        return { reactants: parseSide(sides[0]), products: parseSide(sides[1]) };
    }

    function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

    const CLASSIC = [
        { id: 'propane', name: 'Propane combustion', eq: 'C3H8 + 5O2 → 3CO2 + 4H2O', defaults: [44, 160] },
        { id: 'octane', name: 'Octane combustion', eq: '2C8H18 + 25O2 → 16CO2 + 18H2O', defaults: [100, 300] },
        { id: 'glucose', name: 'Respiration of glucose', eq: 'C6H12O6 + 6O2 → 6CO2 + 6H2O', defaults: [18, 16] },
        { id: 'thermite', name: 'Thermite', eq: '2Al + Fe2O3 → Al2O3 + 2Fe', defaults: [27, 100] },
        { id: 'blast-furnace', name: 'Iron from haematite', eq: 'Fe2O3 + 3CO → 2Fe + 3CO2', defaults: [160, 56] },
        { id: 'aluminium-chloride', name: 'Aluminium + chlorine', eq: '2Al + 3Cl2 → 2AlCl3', defaults: [5.4, 21.3] },
        { id: 'silver-chloride', name: 'Silver chloride precipitation', eq: 'AgNO3 + NaCl → AgCl + NaNO3', defaults: [17, 5] },
        { id: 'lead-iodide', name: 'Lead(II) iodide precipitation', eq: 'Pb(NO3)2 + 2KI → PbI2 + 2KNO3', defaults: [33.1, 33.2] },
        { id: 'slaked-lime', name: 'Neutralising slaked lime', eq: 'Ca(OH)2 + 2HCl → CaCl2 + 2H2O', defaults: [7.4, 7.3] },
        { id: 'limestone', name: 'Limestone + acid', eq: 'CaCO3 + 2HCl → CaCl2 + H2O + CO2', defaults: [10, 5] },
        { id: 'blue-vitriol', name: 'Dehydrating copper sulfate', eq: 'CuSO4·5H2O → CuSO4 + 5H2O', defaults: [25] },
        { id: 'washing-soda', name: 'Washing soda + acid', eq: 'Na2CO3·10H2O + 2HCl → 2NaCl + CO2 + 11H2O', defaults: [28.6, 7.3] },
    ];

    function buildReactions() {
        const list = [];
        const presets = typeof PRESET_REACTIONS !== 'undefined' ? PRESET_REACTIONS : (CV.reactions || []);
        presets.forEach(p => {
            try {
                const parsed = parseEquation(p.equation);
                list.push({
                    id: slug(p.name), name: p.name, group: 'From the Reaction Lab',
                    reactants: parsed.reactants, products: parsed.products,
                    defaults: p.name === 'Water Formation' ? [4, 16] : null,
                });
            } catch (_) { /* skip unparseable */ }
        });
        CLASSIC.forEach(c => {
            const parsed = parseEquation(c.eq);
            list.push({ id: c.id, name: c.name, group: 'Classic reactions', reactants: parsed.reactants, products: parsed.products, defaults: c.defaults });
        });
        list.forEach(r => {
            r.reactants.forEach(s => { s.M = molarMass(s.f); });
            r.products.forEach(s => { s.M = molarMass(s.f); });
            r.balanced = isBalanced(r);
        });
        return list;
    }

    function isBalanced(r) {
        const count = side => {
            const t = {};
            side.forEach(s => mergeInto(t, parseFormula(s.f), s.nu));
            return t;
        };
        const a = count(r.reactants), b = count(r.products);
        const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
        for (const k of keys) if ((a[k] || 0) !== (b[k] || 0)) return false;
        return true;
    }

    const REACTIONS = buildReactions();

    // ─────────────── Model ───────────────

    /**
     * @param {object} rxn
     * @param {Array<{value:number, unit:'g'|'mol'}>} amounts  one per reactant
     * @returns {object|null}  null if any amount is invalid
     */
    function compute(rxn, amounts) {
        const reactants = rxn.reactants.map((s, i) => {
            const a = amounts[i] || { value: NaN, unit: 'g' };
            const n = a.unit === 'mol' ? a.value : a.value / s.M;
            return { f: s.f, nu: s.nu, M: s.M, n0: n, ratio: n / s.nu };
        });
        if (reactants.some(r => !isFinite(r.n0) || r.n0 < 0)) return null;
        const extent = Math.min(...reactants.map(r => r.ratio));
        const tol = Math.max(1e-12, extent * 1e-9);
        reactants.forEach(r => {
            r.limiting = r.ratio - extent <= tol;
            r.change = -r.nu * extent;
            r.n1 = Math.max(0, r.n0 - r.nu * extent);
        });
        const products = rxn.products.map(s => ({ f: s.f, nu: s.nu, M: s.M, n0: 0, change: s.nu * extent, n1: s.nu * extent }));
        return { extent, reactants, products };
    }

    // ─────────────── DOM ───────────────

    const $ = id => document.getElementById(id);
    const el = {
        reaction: $('reaction-select'), equation: $('equation'), warn: $('balance-warning'),
        inputs: $('reactant-inputs'), yieldProduct: $('yield-product'), actual: $('actual-yield'),
        run: $('btn-run'), reset: $('btn-reset'), progress: $('progress'), progressVal: $('progress-val'),
        limiting: $('limiting-val'), theoretical: $('theoretical-val'), excess: $('excess-val'), percent: $('percent-val'),
        body: $('results-body'), steps: $('steps'), canvas: $('stoich-canvas'),
    };

    const DEFAULTS = { rx: 'water-formation', a: [], u: [], y: '', yp: 0, p: 100 };
    const url = CV.state.read(DEFAULTS);

    let rxn = REACTIONS.find(r => r.id === url.rx) || REACTIONS[0];
    let result = null;
    let progress = Math.max(0, Math.min(1, url.p / 100));

    // Reaction select with optgroups
    const groups = {};
    REACTIONS.forEach(r => {
        if (!groups[r.group]) {
            groups[r.group] = document.createElement('optgroup');
            groups[r.group].label = r.group;
            el.reaction.appendChild(groups[r.group]);
        }
        const o = document.createElement('option');
        o.value = r.id;
        o.textContent = r.name;
        groups[r.group].appendChild(o);
    });

    function equationText(r) {
        const side = list => list.map(s => (s.nu > 1 ? s.nu : '') + pretty(s.f)).join(' + ');
        return side(r.reactants) + ' → ' + side(r.products);
    }

    function buildInputs(values, units) {
        el.inputs.replaceChildren();
        rxn.reactants.forEach((s, i) => {
            const row = document.createElement('div');
            row.className = 'st-amount-row';
            const label = document.createElement('label');
            label.htmlFor = 'amt-' + i;
            label.textContent = pretty(s.f);
            const input = document.createElement('input');
            input.type = 'number';
            input.id = 'amt-' + i;
            input.min = '0';
            input.step = 'any';
            input.inputMode = 'decimal';
            input.className = 'amount-input';
            const def = rxn.defaults && rxn.defaults[i] !== undefined ? rxn.defaults[i] : 10;
            input.value = values && values[i] !== undefined && values[i] !== '' ? values[i] : String(def);
            const unit = document.createElement('select');
            unit.id = 'unit-' + i;
            unit.className = 'unit-select';
            unit.setAttribute('aria-label', 'Unit for ' + s.f);
            [['g', 'g'], ['mol', 'mol']].forEach(([v, t]) => {
                const o = document.createElement('option');
                o.value = v; o.textContent = t;
                unit.appendChild(o);
            });
            unit.value = units && (units[i] === 'mol' || units[i] === 'g') ? units[i] : 'g';
            input.addEventListener('input', () => update(true));
            unit.addEventListener('change', () => update(true));
            row.append(label, input, unit);
            el.inputs.appendChild(row);
        });
        el.yieldProduct.replaceChildren();
        rxn.products.forEach((s, i) => {
            const o = document.createElement('option');
            o.value = String(i);
            o.textContent = pretty(s.f);
            el.yieldProduct.appendChild(o);
        });
    }

    function readAmounts() {
        return rxn.reactants.map((_, i) => {
            const raw = $('amt-' + i).value;
            return { value: raw === '' ? NaN : parseFloat(raw), unit: $('unit-' + i).value, raw };
        });
    }

    const g = (x) => fmt.num(x, 3) + ' g';
    const mol = (x) => fmt.num(x, 3) + ' mol';

    function td(text) { const c = document.createElement('td'); c.textContent = text; return c; }

    function renderTable() {
        el.body.replaceChildren();
        if (!result) return;
        const addRow = (s, isProduct) => {
            const tr = document.createElement('tr');
            if (s.limiting) tr.classList.add('is-limiting');
            if (isProduct) tr.classList.add('is-product');
            const th = document.createElement('td');
            th.textContent = (s.nu > 1 ? s.nu + ' ' : '') + pretty(s.f);
            tr.append(th, td(fmt.num(s.M, 4)), td(fmt.num(s.n0, 3)),
                td(isProduct ? '—' : fmt.num(s.ratio, 3)),
                td((s.change >= 0 ? '+' : '−') + fmt.num(Math.abs(s.change), 3)),
                td(fmt.num(s.n1, 3)), td(fmt.num(s.n1 * s.M, 3)));
            el.body.appendChild(tr);
        };
        result.reactants.forEach(s => addRow(s, false));
        result.products.forEach(s => addRow(s, true));
    }

    function renderSummary() {
        if (!result) {
            el.limiting.textContent = el.theoretical.textContent = el.excess.textContent = el.percent.textContent = '—';
            el.steps.textContent = 'Enter a non-negative amount for every reactant.';
            return;
        }
        const lim = result.reactants.filter(r => r.limiting);
        el.limiting.textContent = result.reactants.length === 1 ? pretty(lim[0].f) + ' (only reactant)'
            : lim.length === result.reactants.length ? 'None (exact ratio)' : lim.map(r => pretty(r.f)).join(', ');
        const pi = Math.min(result.products.length - 1, Math.max(0, parseInt(el.yieldProduct.value, 10) || 0));
        const P = result.products[pi];
        const theoMass = P.n1 * P.M;
        el.theoretical.textContent = g(theoMass) + ' ' + pretty(P.f);
        const excess = result.reactants.filter(r => !r.limiting);
        el.excess.textContent = excess.length ? excess.map(r => g(r.n1 * r.M) + ' ' + pretty(r.f)).join(', ') : 'None';
        const actual = parseFloat(el.actual.value);
        if (isFinite(actual) && actual >= 0 && theoMass > 0) {
            el.percent.textContent = fmt.num(actual / theoMass * 100, 3) + '%';
        } else {
            el.percent.textContent = '—';
        }

        const parts = result.reactants.map(r => {
            const a = readAmounts()[result.reactants.indexOf(r)];
            const conv = a.unit === 'g' ? fmt.num(a.value, 3) + ' g ÷ ' + fmt.num(r.M, 4) + ' g/mol = ' + mol(r.n0) : mol(r.n0);
            return pretty(r.f) + ': ' + conv + '; ÷ ' + r.nu + ' = ' + fmt.num(r.ratio, 3) + '.';
        });
        const limText = result.reactants.length > 1
            ? 'The smallest n ÷ coefficient (' + fmt.num(result.extent, 3) + ') belongs to ' + lim.map(r => pretty(r.f)).join(' and ') + ', so ' + (lim.length > 1 ? 'they run' : 'it runs') + ' out first.'
            : 'With one reactant, it is used up completely.';
        el.steps.textContent = parts.join(' ') + ' ' + limText + ' Theoretical ' + pretty(P.f) + ' = ' + P.nu + ' × ' +
            fmt.num(result.extent, 3) + ' = ' + mol(P.n1) + ' × ' + fmt.num(P.M, 4) + ' g/mol = ' + g(theoMass) + '.';
    }

    // ─────────────── Canvas ───────────────

    const REACT_COLORS = ['data-blue', 'data-orange', 'data-violet', 'data-teal'];
    const PROD_COLORS = ['data-green', 'data-pink', 'data-amber', 'data-teal'];
    let handle = null;
    const a11y = CV.canvas.a11y(el.canvas, {
        label: 'Bar chart of moles of each reactant and product as the reaction proceeds',
        summaryEl: $('canvas-summary'),
    });

    function amountsAt(p) {
        if (!result) return null;
        return {
            reactants: result.reactants.map(r => Math.max(0, r.n0 - r.nu * result.extent * p)),
            products: result.products.map(s => s.nu * result.extent * p),
        };
    }

    function draw() {
        if (!handle) return;
        const ctx = handle.ctx, W = handle.width, H = handle.height;
        ctx.clearRect(0, 0, W, H);
        if (!result) {
            CV.chart.placeholder(ctx, { x: 0, y: 0, w: W, h: H }, 'Enter reactant amounts');
            return;
        }
        const now = amountsAt(progress);
        const nR = result.reactants.length, nP = result.products.length;
        const maxN = Math.max(1e-12, ...result.reactants.map(r => r.n0), ...result.products.map(s => s.n1));
        const small = W < 480;
        const top = 46, bottom = small ? 30 : 40, left = 8, right = 8;
        const arrowW = small ? 30 : 50;
        const slots = nR + nP;
        const slotW = (W - left - right - arrowW) / slots;
        const barW = Math.min(64, slotW * 0.62);
        const baseY = H - bottom, plotH = baseY - top;
        const yOf = n => baseY - (n / maxN) * plotH;

        ctx.strokeStyle = pal.hairline;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(left, baseY + 0.5);
        ctx.lineTo(W - right, baseY + 0.5);
        ctx.stroke();

        const valueFont = pal.font(small ? 10 : 12, 500, 'mono');
        const fitFont = (text, maxW) => {
            for (let size = small ? 12 : 14; size > 7; size--) {
                ctx.font = pal.font(size, 600, 'body');
                if (ctx.measureText(text).width <= maxW) return;
            }
        };

        const drawBar = (cx, n, ghost, colorKey, label, limiting) => {
            const color = pal.get(colorKey);
            // Ghost outline: start amount (reactants) or final amount (products)
            if (ghost > 0) {
                ctx.save();
                ctx.setLineDash([4, 3]);
                ctx.strokeStyle = pal.alpha(color, 0.55);
                ctx.strokeRect(cx - barW / 2 + 0.5, yOf(ghost) + 0.5, barW - 1, baseY - yOf(ghost) - 1);
                ctx.restore();
            }
            const y = yOf(n);
            ctx.fillStyle = color;
            const h = baseY - y;
            if (h > 0.5) {
                ctx.beginPath();
                const r = Math.min(6, barW / 4, h / 2);
                ctx.moveTo(cx - barW / 2, baseY);
                ctx.lineTo(cx - barW / 2, y + r);
                ctx.quadraticCurveTo(cx - barW / 2, y, cx - barW / 2 + r, y);
                ctx.lineTo(cx + barW / 2 - r, y);
                ctx.quadraticCurveTo(cx + barW / 2, y, cx + barW / 2, y + r);
                ctx.lineTo(cx + barW / 2, baseY);
                ctx.closePath();
                ctx.fill();
            }
            ctx.fillStyle = pal.ink;
            ctx.font = valueFont;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            const valueText = fmt.num(n, 3);
            const vw = ctx.measureText(valueText).width;
            if (vw > slotW - 2) ctx.font = pal.font(Math.max(8, Math.floor((small ? 10 : 12) * (slotW - 2) / vw)), 500, 'mono');
            ctx.fillText(valueText, cx, Math.min(y, ghost > 0 ? yOf(ghost) : y) - 4);
            fitFont(label, slotW - 4);
            ctx.textBaseline = 'top';
            ctx.fillStyle = limiting ? pal.get('text-red') : pal.ink;
            ctx.fillText(label, cx, baseY + 6);
            if (limiting && !small) {
                ctx.font = pal.font(10, 600, 'body');
                ctx.fillText('limiting', cx, baseY + 22);
            }
        };

        result.reactants.forEach((r, i) => {
            const cx = left + slotW * (i + 0.5);
            drawBar(cx, now.reactants[i], r.n0, REACT_COLORS[i % REACT_COLORS.length], pretty(r.f), r.limiting && nR > 1);
        });
        // Arrow
        const ax0 = left + slotW * nR + 6, ax1 = ax0 + arrowW - 12, ay = top + plotH / 2;
        ctx.strokeStyle = pal.muted;
        ctx.fillStyle = pal.muted;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ax0, ay);
        ctx.lineTo(ax1 - 6, ay);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ax1, ay);
        ctx.lineTo(ax1 - 8, ay - 5);
        ctx.lineTo(ax1 - 8, ay + 5);
        ctx.closePath();
        ctx.fill();
        result.products.forEach((s, i) => {
            const cx = left + arrowW + slotW * (nR + i + 0.5);
            drawBar(cx, now.products[i], s.n1, PROD_COLORS[i % PROD_COLORS.length], pretty(s.f), false);
        });

        ctx.fillStyle = pal.muted;
        ctx.font = pal.font(11, 500, 'body');
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('Progress ' + Math.round(progress * 100) + '% · dashed = start / final amount', left, 8);
    }

    function describe() {
        if (!result) { a11y.update('No valid amounts entered.'); return; }
        const now = amountsAt(progress);
        const r = result.reactants.map((s, i) => pretty(s.f) + ' ' + mol(now.reactants[i])).join(', ');
        const p = result.products.map((s, i) => pretty(s.f) + ' ' + mol(now.products[i])).join(', ');
        const lim = result.reactants.filter(s => s.limiting).map(s => pretty(s.f)).join(' and ');
        a11y.update('At ' + Math.round(progress * 100) + '% progress: reactants ' + r + '; products ' + p + '. Limiting reagent: ' + lim + '.');
    }

    let anim = null;
    const loop = CV.canvas.loop((dt) => {
        if (anim) {
            anim.t += dt;
            const u = Math.min(1, anim.t / anim.dur);
            const eased = 1 - Math.pow(1 - u, 3);
            setProgress(eased, false);
            if (u >= 1) { anim = null; describe(); writeUrl(); }
        }
        draw();
        return !!anim;
    });

    handle = CV.canvas.setup(el.canvas, { onResize: () => loop.invalidate() });

    function setProgress(p, announce) {
        progress = p;
        const pct = Math.round(p * 100);
        el.progress.value = String(pct);
        el.progressVal.textContent = pct + '%';
        if (announce) describe();
    }

    function runReaction() {
        if (!result) return;
        if (CV.prefs.reducedMotion()) {
            setProgress(1, true);
            loop.invalidate();
            writeUrl();
            return;
        }
        anim = { t: 0, dur: 1.6 };
        setProgress(0, false);
        loop.start();
    }

    // ─────────────── State ───────────────

    function writeUrl() {
        const a = readAmounts();
        CV.state.write({
            rx: rxn.id,
            a: a.map(x => x.raw),
            u: a.map(x => x.unit),
            y: el.actual.value,
            yp: parseInt(el.yieldProduct.value, 10) || 0,
            p: Math.round(progress * 100),
        }, { defaults: { rx: DEFAULTS.rx, y: '', yp: 0, p: 100 } });
    }

    function update(fromInput) {
        result = compute(rxn, readAmounts());
        renderTable();
        renderSummary();
        if (fromInput && !anim) setProgress(1, false);
        describe();
        loop.invalidate();
        writeUrl();
    }

    function selectReaction(id, values, units) {
        rxn = REACTIONS.find(r => r.id === id) || REACTIONS[0];
        el.reaction.value = rxn.id;
        el.equation.textContent = equationText(rxn);
        el.warn.hidden = rxn.balanced;
        el.warn.textContent = rxn.balanced ? '' : 'This equation is not balanced; results are not meaningful.';
        buildInputs(values, units);
    }

    el.reaction.addEventListener('change', () => {
        anim = null;
        loop.stop();
        selectReaction(el.reaction.value);
        el.actual.value = '';
        setProgress(1, false);
        update(false);
    });
    el.yieldProduct.addEventListener('change', () => update(false));
    el.actual.addEventListener('input', () => update(false));
    el.run.addEventListener('click', runReaction);
    el.reset.addEventListener('click', () => {
        anim = null;
        loop.stop();
        selectReaction(rxn.id);
        el.actual.value = '';
        setProgress(1, false);
        update(false);
    });
    el.progress.addEventListener('input', () => {
        anim = null;
        loop.stop();
        setProgress(parseInt(el.progress.value, 10) / 100, true);
        loop.invalidate();
        writeUrl();
    });

    // Init from URL
    selectReaction(rxn.id, url.a, url.u);
    if (url.y) el.actual.value = url.y;
    if (url.yp > 0 && url.yp < rxn.products.length) el.yieldProduct.value = String(url.yp);
    setProgress(progress, false);
    update(false);

    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#tile-limiting', 'Limiting reagent',
            '<p>Divide each reactant\'s moles by its coefficient. The smallest result runs out first and sets how far the reaction can go.</p>');
        ChemExplain.register('#tile-yield', 'Theoretical yield',
            '<p>The most product the limiting reagent can make: coefficient × reaction extent × molar mass.</p>');
        ChemExplain.register('#tile-percent', 'Percent yield',
            '<p>Actual yield ÷ theoretical yield × 100%. Real reactions lose product to side reactions and handling.</p>');
        ChemExplain.register('#results-table', 'Mole bookkeeping',
            '<p>Start − coefficient × extent = end. The “n ÷ coeff.” column is how many times each reactant could run the reaction.</p>');
    }

    // ─── Investigation host (limiting-reagent) ───
    const RX_ALIASES = { water: 'water-formation', ammonia: 'ammonia-synthesis', 'magnesium-oxide': 'magnesium-combustion', methane: 'methane-combustion' };
    const hostListeners = new Set();
    function setAmount(i, grams) {
        const input = $('amt-' + i), unit = $('unit-' + i);
        if (!input) return;
        input.value = String(grams);
        if (unit) unit.value = 'g';
        update(true);
    }
    window.ChemVerseHost = {
        tool: 'stoichiometry',
        get(name) {
            const snap = {
                reaction: rxn.id, equation: equationText(rxn),
                limiting: result && result.reactants ? result.reactants.filter(r => r.limiting).map(r => r.f).join(',') : null,
            };
            return name ? snap[name] : snap;
        },
        set(name, value) {
            if (name === 'reaction') {
                const id = RX_ALIASES[value] || value;
                if (!REACTIONS.some(r => r.id === id)) return false;
                anim = null; loop.stop();
                selectReaction(id);
                el.actual.value = '';
                setProgress(1, false);
                update(false);
            } else if (name === 'massA') setAmount(0, value);
            else if (name === 'massB') setAmount(1, value);
            else return false;
            hostListeners.forEach(cb => { try { cb(); } catch (_) { /* host callback */ } });
            return true;
        },
        on(evt, cb) {
            if (evt !== 'change' || typeof cb !== 'function') return () => { };
            hostListeners.add(cb);
            return () => hostListeners.delete(cb);
        },
    };
    CV.investigate({ exitHref: 'stoichiometry.html' });

    window.StoichLab = { parseFormula, molarMass, compute, parseEquation, reactions: REACTIONS, isBalanced };
})();

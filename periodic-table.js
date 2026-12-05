// ============================================
//  ChemVerse — Periodic Table
//  Category / property heatmaps, element details, trend plot (property vs Z).
//  Data: data/elements.js (positions, categories) + element-properties.js (trends).
// ============================================

(function () {
    'use strict';

    const CV = window.ChemVerse;
    const EP = window.ChemElementProps;

    const grid = document.getElementById('periodic-grid');
    const hoverCard = document.getElementById('hover-card');
    const searchInput = document.getElementById('element-search');
    const legendContainer = document.getElementById('category-legend');
    const colorSelect = document.getElementById('color-mode');
    const trendPropSelect = document.getElementById('trend-prop');
    const trendHlSelect = document.getElementById('trend-hl');
    const heatLegend = document.getElementById('heat-legend');
    const tableStatus = document.getElementById('table-status');
    const detailBody = document.getElementById('detail-body');
    const trendReadout = document.getElementById('trend-readout');

    const PROP_KEYS = EP.keys;
    const METAL_CATS = new Set(['alkali-metal', 'alkaline-earth', 'transition-metal', 'post-transition', 'lanthanide', 'actinide']);
    const CRYSTAL_IDS = new Set(['sc', 'bcc', 'fcc', 'hcp', 'diamond']);
    const CRYSTAL_NAMES = { sc: 'simple cubic', bcc: 'body-centred cubic', fcc: 'face-centred cubic', hcp: 'hexagonal close-packed', diamond: 'diamond cubic' };
    const GROUP_NAMES = { 1: 'alkali metals', 2: 'alkaline earth metals', 15: 'pnictogens', 16: 'chalcogens', 17: 'halogens', 18: 'noble gases' };
    const NOBLE = [2, 10, 18, 36, 54, 86];
    const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
    // Sequential ramp, light (low) → dark blue (high); one hue so order reads without colour names.
    const RAMP = ['#F1F4FF', '#C9D5FC', '#8FA6F5', '#5577EE', '#2F5BEA', '#1C3592'];

    const DEFAULTS = { color: 'category', cat: '', z: 0, prop: 'en', hl: '' };
    const st = CV.state.read(DEFAULTS);
    if (st.color !== 'category' && !PROP_KEYS.includes(st.color)) st.color = 'category';
    if (!PROP_KEYS.includes(st.prop)) st.prop = 'en';
    if (st.cat && !ELEMENT_CATEGORIES[st.cat]) st.cat = '';
    st.z = Math.round(st.z);
    if (!(st.z >= 1 && st.z <= 118)) st.z = 0;
    if (!/^(p[1-7]|g([1-9]|1[0-8]))$/.test(st.hl)) st.hl = '';

    const tilesByZ = {};
    const listeners = new Set();
    let hoverZ = 0;

    // ─────────────────────────── element helpers ───────────────────────────

    const period = el => (el.row <= 7 ? el.row : el.row === 8 ? 6 : 7);
    const group = el => (el.row <= 7 ? el.col : null);
    function block(el) {
        if (el.row >= 8) return 'f';
        if (el.col <= 2 || el.z === 2) return 's';
        if (el.col >= 13) return 'p';
        return 'd';
    }
    const catOf = el => ELEMENT_CATEGORIES[el.category] || ELEMENT_CATEGORIES.unknown;
    const isMetal = el => METAL_CATS.has(el.category);

    /** Value used for colour and plotting (log10 for log-scaled properties). */
    function scaled(key, v) {
        if (v === null) return null;
        if (EP.props[key].scale === 'log') return v > 0 ? Math.log10(v) : null;
        return v;
    }

    function fmtVal(key, v) {
        if (v === null || v === undefined) return '—';
        const p = EP.props[key];
        return CV.fmt.num(v, p.sig, { trim: true }) + (p.unit ? ' ' + p.unit : '');
    }

    /** Why a value is missing, in words. */
    function missingText(z, key) {
        if (key === 'ea' && EP.unbound.includes(z)) return 'no stable anion (EA ≤ 0)';
        if (key === 'mp' && EP.sublimes[z]) return 'sublimes at ' + EP.sublimes[z] + ' K (1 atm)';
        if (key === 'mp' && z === 2) return 'does not freeze at 1 atm';
        if (key === 'en' && [2, 10, 18].includes(z)) return 'no stable compounds';
        return z >= 100 ? 'not measured (too few atoms)' : 'no reliable value';
    }

    // Range per property (in scaled units) with the extreme elements.
    const RANGES = {};
    PROP_KEYS.forEach(key => {
        let lo = null, hi = null;
        ALL_ELEMENTS.forEach(el => {
            const s = scaled(key, EP.get(el.z, key));
            if (s === null) return;
            if (!lo || s < lo.s) lo = { s, el };
            if (!hi || s > hi.s) hi = { s, el };
        });
        RANGES[key] = { min: lo.s, max: hi.s, minEl: lo.el, maxEl: hi.el };
    });

    // ─────────────────────────── colour ramp ───────────────────────────

    function hexToRgb(h) {
        const n = parseInt(h.slice(1), 16);
        return [n >> 16, (n >> 8) & 255, n & 255];
    }
    const RAMP_RGB = RAMP.map(hexToRgb);

    function rampColor(t) {
        t = Math.max(0, Math.min(1, t));
        const f = t * (RAMP_RGB.length - 1);
        const i = Math.min(RAMP_RGB.length - 2, Math.floor(f));
        const u = f - i;
        const a = RAMP_RGB[i], b = RAMP_RGB[i + 1];
        const c = a.map((x, k) => Math.round(x + (b[k] - x) * u));
        return '#' + c.map(x => x.toString(16).padStart(2, '0')).join('');
    }

    function luminance(hex) {
        return hexToRgb(hex).reduce((acc, c, i) => {
            const s = c / 255;
            const lin = s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
            return acc + lin * [0.2126, 0.7152, 0.0722][i];
        }, 0);
    }

    /** Ink or white, whichever contrasts more with the tile colour. */
    function inkFor(bg) {
        const L = luminance(bg);
        const ink = (L + 0.05) / (0.0122 + 0.05);
        const white = 1.05 / (L + 0.05);
        return ink >= white ? '#1D1D1F' : '#FFFFFF';
    }

    function heatT(key, z) {
        const s = scaled(key, EP.get(z, key));
        if (s === null) return null;
        const r = RANGES[key];
        return r.max === r.min ? 0.5 : (s - r.min) / (r.max - r.min);
    }

    // ─────────────────────────── electron configuration ───────────────────────────

    const L_LABEL = ['s', 'p', 'd', 'f'];
    const AUFBAU = [[1, 0], [2, 0], [2, 1], [3, 0], [3, 1], [4, 0], [3, 2], [4, 1], [5, 0], [4, 2], [5, 1], [6, 0],
        [4, 3], [5, 2], [6, 1], [7, 0], [5, 3], [6, 2], [7, 1]];
    // Ground-state exceptions to Madelung filling (NIST ASD), matching the orbital viewer.
    const EXCEPTIONS = {
        24: { '4s': 1, '3d': 5 }, 29: { '4s': 1, '3d': 10 },
        41: { '5s': 1, '4d': 4 }, 42: { '5s': 1, '4d': 5 },
        44: { '5s': 1, '4d': 7 }, 45: { '5s': 1, '4d': 8 },
        46: { '5s': 0, '4d': 10 }, 47: { '5s': 1, '4d': 10 },
        57: { '4f': 0, '5d': 1 }, 58: { '4f': 1, '5d': 1 },
        64: { '4f': 7, '5d': 1 }, 78: { '6s': 1, '5d': 9 },
        79: { '6s': 1, '5d': 10 }, 89: { '5f': 0, '6d': 1 },
        90: { '5f': 0, '6d': 2 }, 91: { '5f': 2, '6d': 1 },
        92: { '5f': 3, '6d': 1 }, 93: { '5f': 4, '6d': 1 },
        96: { '5f': 7, '6d': 1 }, 103: { '6d': 0, '7p': 1 },
        // Ds (6d⁸ 7s²) and Rg (6d⁹ 7s²): predicted configurations follow Madelung order.
    };

    /** [{n, l, label, e}] in filling order, empty subshells removed. */
    function configuration(z) {
        let left = z;
        const out = [];
        for (const [n, l] of AUFBAU) {
            if (left <= 0) break;
            const label = n + L_LABEL[l];
            const cap = 2 * (2 * l + 1);
            const ex = EXCEPTIONS[z] && EXCEPTIONS[z][label];
            const e = ex !== undefined ? ex : Math.min(left, cap);
            left -= e;
            out.push({ n, l, label, e });
        }
        // An exception can leave electrons for a later subshell (e.g. Lr 7p¹): already handled by order.
        return out.filter(s => s.e > 0);
    }

    const sup = n => String(n).replace(/\d/g, d => SUP[d]);
    const orderNL = (a, b) => a.n - b.n || a.l - b.l;

    /** {full, short} strings, e.g. short "[Ar] 3d⁶ 4s²". Subshells listed by n then l. */
    function configStrings(z) {
        const cfg = configuration(z).sort(orderNL);
        const full = cfg.map(s => s.label + sup(s.e)).join(' ');
        const core = NOBLE.filter(n => n < z).pop();
        if (!core) return { full, short: full };
        const coreCfg = {};
        configuration(core).forEach(s => { coreCfg[s.label] = s.e; });
        const rest = cfg.filter(s => coreCfg[s.label] !== s.e).map(s => s.label + sup(s.e - (coreCfg[s.label] || 0)));
        const coreSym = ELEMENTS_BY_Z[core].symbol;
        return { full, short: '[' + coreSym + '] ' + rest.join(' ') };
    }

    // ─────────────────────────── category filters ───────────────────────────

    function buildLegend() {
        const make = (key, label, color) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'legend-item';
            btn.dataset.cat = key;
            const dot = document.createElement('span');
            dot.className = 'legend-dot';
            dot.setAttribute('aria-hidden', 'true');
            dot.style.background = color;
            btn.append(dot, label);
            btn.addEventListener('click', () => {
                st.cat = key && st.cat !== key ? key : '';
                applyFilters();
                save();
            });
            legendContainer.appendChild(btn);
        };
        make('', 'All', CV.palette.accent);
        Object.entries(ELEMENT_CATEGORIES).forEach(([key, cat]) => make(key, cat.label, cat.color));
    }

    // ─────────────────────────── grid ───────────────────────────

    // Display rows (row ids in data/elements.js order) → col → z, for arrow-key moves.
    const DISPLAY_ROWS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const slot = {};
    ALL_ELEMENTS.forEach(el => { (slot[el.row] = slot[el.row] || {})[el.col] = el; });

    function placeholderTile(label, range, catKey) {
        const cat = ELEMENT_CATEGORIES[catKey];
        const ph = document.createElement('div');
        ph.className = 'element-tile placeholder';
        ph.style.setProperty('--tile-color', cat.color);
        ph.setAttribute('aria-hidden', 'true');
        const sym = document.createElement('span');
        sym.className = 'tile-symbol';
        sym.textContent = range;
        const name = document.createElement('span');
        name.className = 'tile-name';
        name.textContent = label;
        ph.append(sym, name);
        return ph;
    }

    function buildGrid() {
        for (let row = 1; row <= 7; row++) {
            for (let col = 1; col <= 18; col++) {
                const el = slot[row] && slot[row][col];
                if (el) grid.appendChild(createTile(el));
                else if (row === 6 && col === 3) grid.appendChild(placeholderTile('Lanthanides', '57–71', 'lanthanide'));
                else if (row === 7 && col === 3) grid.appendChild(placeholderTile('Actinides', '89–103', 'actinide'));
                else grid.appendChild(document.createElement('div'));
            }
        }
        const separator = document.createElement('div');
        separator.className = 'la-ac-separator';
        grid.appendChild(separator);

        [8, 9].forEach(row => {
            const label = document.createElement('div');
            label.className = 'la-ac-label';
            label.style.gridColumn = '1 / 3';
            label.textContent = row === 8 ? 'Lanthanides' : 'Actinides';
            grid.appendChild(label);
            for (let col = 3; col <= 17; col++) {
                const el = slot[row] && slot[row][col];
                grid.appendChild(el ? createTile(el) : document.createElement('div'));
            }
            grid.appendChild(document.createElement('div'));
        });
    }

    function createTile(el) {
        const cat = catOf(el);
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'element-tile cv-compact';
        tile.tabIndex = -1;
        tile.dataset.z = el.z;
        tile.dataset.symbol = el.symbol;
        tile.dataset.name = el.name;
        tile.dataset.category = el.category;
        tile.style.setProperty('--tile-color', cat.color);

        const zEl = document.createElement('span');
        zEl.className = 'tile-z';
        zEl.textContent = el.z;
        const sym = document.createElement('span');
        sym.className = 'tile-symbol';
        sym.textContent = el.symbol;
        const name = document.createElement('span');
        name.className = 'tile-name';
        name.textContent = el.name;
        const val = document.createElement('span');
        val.className = 'tile-mass';
        tile.append(zEl, ' ', sym, ' ', name, ' ', val);   // spaces: visible text reads "1 H Hydrogen 1.01"

        tile.addEventListener('mouseenter', () => showHoverCard(el, tile));
        tile.addEventListener('mouseleave', () => { if (document.activeElement !== tile) hideHoverCard(); });
        tile.addEventListener('focus', () => { setRoving(el.z); showHoverCard(el, tile); });
        tile.addEventListener('blur', hideHoverCard);
        tile.addEventListener('click', () => select(el.z, { scroll: true }));
        tilesByZ[el.z] = tile;
        return tile;
    }

    const massText = el => (typeof el.mass === 'number' ? el.mass.toFixed(el.mass % 1 === 0 ? 0 : 2) : String(el.mass));

    function tileValueText(el) {
        if (st.color === 'category') return massText(el);
        const v = EP.get(el.z, st.color);
        if (v === null) return '—';
        if (st.color === 'rho' && v < 0.01) return 'gas';
        return CV.fmt.num(v, st.color === 'ie' || st.color === 'mp' ? 4 : 3, { trim: true, sci: 'never' }).replace(/,/g, '');
    }

    function tileLabel(el) {
        // Starts with the tile's visible text in reading order (WCAG 2.5.3 label in name).
        let s = el.z + ' ' + el.symbol + ' ' + el.name + ' ' + tileValueText(el) + ', ' + catOf(el).label;
        if (st.color !== 'category') {
            const v = EP.get(el.z, st.color);
            s += ', ' + EP.props[st.color].label.toLowerCase() + ' ' + (v === null ? missingText(el.z, st.color) : fmtVal(st.color, v));
        }
        return s;
    }

    function paintTiles() {
        const heat = st.color !== 'category';
        grid.classList.toggle('heat', heat);
        ALL_ELEMENTS.forEach(el => {
            const tile = tilesByZ[el.z];
            tile.classList.remove('no-data', 'unbound');
            if (heat) {
                const t = heatT(st.color, el.z);
                if (t === null) {
                    tile.classList.add(st.color === 'ea' && EP.unbound.includes(el.z) ? 'unbound' : 'no-data');
                    tile.style.removeProperty('--heat');
                    tile.style.setProperty('--heat-ink', '#515154');
                } else {
                    const bg = rampColor(t);
                    tile.style.setProperty('--heat', bg);
                    tile.style.setProperty('--heat-ink', inkFor(bg));
                }
            }
            tile.lastChild.textContent = tileValueText(el);
            tile.setAttribute('aria-label', tileLabel(el));
        });
        updateHeatLegend();
    }

    function updateHeatLegend() {
        const key = st.color;
        heatLegend.hidden = key === 'category';
        if (key === 'category') return;
        const p = EP.props[key], r = RANGES[key];
        const unscale = s => (p.scale === 'log' ? Math.pow(10, s) : s);
        const f = s => CV.fmt.num(unscale(s), 3, { trim: true });
        document.getElementById('heat-title').textContent = p.label + (p.unit ? ' (' + p.unit + ')' : '') + (p.scale === 'log' ? ', log scale' : '');
        document.getElementById('heat-bar').style.background = 'linear-gradient(to right, ' + RAMP.join(', ') + ')';
        const ticks = document.getElementById('heat-ticks');
        ticks.replaceChildren();
        [r.min, (r.min + r.max) / 2, r.max].forEach(s => {
            const span = document.createElement('span');
            span.textContent = f(s);
            ticks.appendChild(span);
        });
        document.getElementById('heat-bar').setAttribute('aria-label',
            'Colour scale from pale blue for low values (' + f(r.min) + ') to dark blue for high values (' + f(r.max) + ')');
        document.getElementById('key-unbound').hidden = key !== 'ea';
        document.getElementById('heat-source').textContent = 'Lowest: ' + r.minEl.name + ' (' + fmtVal(key, unscale(r.min)) +
            '). Highest: ' + r.maxEl.name + ' (' + fmtVal(key, unscale(r.max)) + '). Source: ' + p.source + '.';
    }

    // ─────────────────────────── roving focus + arrow keys ───────────────────────────

    let rovingZ = 1;
    function setRoving(z) {
        if (tilesByZ[rovingZ]) tilesByZ[rovingZ].tabIndex = -1;
        rovingZ = z;
        tilesByZ[z].tabIndex = 0;
    }

    function rowCols(row) {
        return Object.keys(slot[row] || {}).map(Number).sort((a, b) => a - b);
    }

    function moveFrom(z, key) {
        const el = ELEMENTS_BY_Z[z];
        const cols = rowCols(el.row);
        const ri = DISPLAY_ROWS.indexOf(el.row);
        if (key === 'ArrowLeft' || key === 'ArrowRight') {
            const i = cols.indexOf(el.col) + (key === 'ArrowLeft' ? -1 : 1);
            if (i >= 0 && i < cols.length) return slot[el.row][cols[i]].z;
            // wrap to the neighbouring row in reading order
            const r2 = DISPLAY_ROWS[ri + (key === 'ArrowLeft' ? -1 : 1)];
            if (!r2) return z;
            const c2 = rowCols(r2);
            return slot[r2][key === 'ArrowLeft' ? c2[c2.length - 1] : c2[0]].z;
        }
        if (key === 'Home') return slot[el.row][cols[0]].z;
        if (key === 'End') return slot[el.row][cols[cols.length - 1]].z;
        const step = key === 'ArrowUp' ? -1 : 1;
        for (let r = ri + step; r >= 0 && r < DISPLAY_ROWS.length; r += step) {
            const row = DISPLAY_ROWS[r];
            if (slot[row][el.col]) return slot[row][el.col].z;
        }
        // Nothing in this column that way: nearest column in the adjacent row.
        const adj = DISPLAY_ROWS[ri + step];
        if (!adj) return z;
        const c2 = rowCols(adj);
        const near = c2.reduce((best, c) => (Math.abs(c - el.col) < Math.abs(best - el.col) ? c : best), c2[0]);
        return slot[adj][near].z;
    }

    grid.addEventListener('keydown', e => {
        const tile = e.target.closest && e.target.closest('.element-tile[data-z]');
        if (!tile) return;
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const next = moveFrom(Number(tile.dataset.z), e.key);
        setRoving(next);
        tilesByZ[next].focus();
    });
    grid.addEventListener('focus', () => tilesByZ[rovingZ].focus());

    // ─────────────────────────── hover / focus card ───────────────────────────

    function showHoverCard(el, tile) {
        if (window.matchMedia && window.matchMedia('(max-width: 600px)').matches) return;
        const cat = catOf(el);
        const symbol = document.getElementById('hc-symbol');
        symbol.textContent = el.symbol;
        symbol.style.color = cat.color;
        document.getElementById('hc-name').textContent = el.name;

        const details = document.getElementById('hc-details');
        details.replaceChildren();
        const key = st.color !== 'category' ? st.color : 'en';
        const rows = [
            ['Atomic number', String(el.z)],
            ['Atomic mass', massText(el) + ' u'],
            ['Period · group', period(el) + ' · ' + (group(el) || 'f-block')],
            [EP.props[key].label, EP.get(el.z, key) === null ? missingText(el.z, key) : fmtVal(key, EP.get(el.z, key))],
        ];
        rows.forEach(([k, v], i) => {
            if (i) details.appendChild(document.createElement('br'));
            const strong = document.createElement('strong');
            strong.textContent = v;
            details.append(k + ': ', strong);
        });

        const badge = document.getElementById('hc-badge');
        badge.textContent = cat.label;
        badge.style.color = CV.palette.ink;
        document.getElementById('hc-cta').textContent = 'Click or press Enter for details';

        hoverCard.classList.add('visible');
        const r = tile.getBoundingClientRect();
        const card = hoverCard.getBoundingClientRect();
        let x = r.right + 12;
        if (x + card.width > window.innerWidth - 10) x = r.left - card.width - 12;
        let y = r.top;
        if (y + card.height > window.innerHeight - 10) y = window.innerHeight - card.height - 10;
        hoverCard.style.left = Math.max(10, x) + 'px';
        hoverCard.style.top = Math.max(10, y) + 'px';
    }

    function hideHoverCard() {
        hoverCard.classList.remove('visible');
    }

    // ─────────────────────────── search + filters ───────────────────────────

    function applyFilters() {
        const query = searchInput.value.trim().toLowerCase();
        let shown = 0;
        ALL_ELEMENTS.forEach(el => {
            const tile = tilesByZ[el.z];
            const matchSearch = !query || el.symbol.toLowerCase().includes(query) ||
                el.name.toLowerCase().includes(query) || String(el.z) === query;
            const matchCat = !st.cat || el.category === st.cat;
            const on = matchSearch && matchCat;
            tile.classList.toggle('dimmed', !on);
            if (on) shown++;
        });
        legendContainer.querySelectorAll('.legend-item').forEach(btn => {
            btn.setAttribute('aria-pressed', String(btn.dataset.cat === st.cat));
        });
        tableStatus.textContent = (query || st.cat) ? shown + (shown === 1 ? ' element matches.' : ' elements match.') : '';
    }

    searchInput.addEventListener('input', applyFilters);
    searchInput.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); resetFilters(); }
        if (e.key === 'Enter') {
            const first = ALL_ELEMENTS.find(el => !tilesByZ[el.z].classList.contains('dimmed'));
            if (first && searchInput.value.trim()) { e.preventDefault(); select(first.z); tilesByZ[first.z].focus(); }
        }
    });

    function resetFilters() {
        searchInput.value = '';
        searchInput.blur();
        st.cat = '';
        st.hl = '';
        trendHlSelect.value = '';
        applyFilters();
        paintHighlight();
        loop.invalidate();
        save();
    }

    // ─────────────────────────── selection + detail panel ───────────────────────────

    function select(z, opts) {
        opts = opts || {};
        if (st.z && tilesByZ[st.z]) tilesByZ[st.z].classList.remove('selected');
        st.z = z;
        if (z && tilesByZ[z]) {
            tilesByZ[z].classList.add('selected');
            tilesByZ[z].setAttribute('aria-pressed', 'true');
            setRoving(z);
        }
        Object.values(tilesByZ).forEach(t => { if (Number(t.dataset.z) !== z) t.removeAttribute('aria-pressed'); });
        renderDetail();
        loop.invalidate();
        updateReadout();
        save();
        if (opts.scroll) {
            const panel = document.getElementById('detail-panel');
            const r = panel.getBoundingClientRect();
            if (r.top > window.innerHeight) panel.scrollIntoView({ block: 'nearest', behavior: CV.prefs.reducedMotion() ? 'auto' : 'smooth' });
        }
    }

    function el$(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    }

    function renderDetail() {
        detailBody.replaceChildren();
        const el = ELEMENTS_BY_Z[st.z];
        if (!el) {
            detailBody.appendChild(el$('p', 'detail-empty', 'Select an element in the table to see its configuration, properties and links.'));
            return;
        }
        const cat = catOf(el);
        const head = el$('div', 'detail-head');
        const symbol = el$('div', 'detail-symbol', el.symbol);
        symbol.style.setProperty('--tile-color', cat.color);
        symbol.setAttribute('aria-hidden', 'true');
        const names = el$('div');
        names.append(el$('div', 'detail-name', el.name),
            el$('div', 'detail-sub', 'Z = ' + el.z + ' · ' + massText(el) + ' u · ' + cat.label),
            el$('div', 'detail-sub', 'Period ' + period(el) + ' · ' + (group(el) ? 'Group ' + group(el) : 'f-block (no group number)') + ' · ' + block(el) + '-block'));
        head.append(symbol, names);

        const cfg = configStrings(el.z);
        const cfgBox = el$('div', 'detail-config');
        cfgBox.id = 'detail-config';
        cfgBox.append(el$('small', '', 'Ground-state electron configuration' + (el.z >= 104 ? ' (predicted)' : '')), cfg.short);
        cfgBox.title = cfg.full;

        const dl = el$('dl', 'detail-props');
        PROP_KEYS.forEach(key => {
            const p = EP.props[key];
            const v = EP.get(el.z, key);
            const wrap = el$('div');
            const dt = el$('dt', '', p.label);
            const dd = el$('dd', v === null ? 'na' : '', v === null ? missingText(el.z, key) : fmtVal(key, v));
            dd.dataset.prop = key;
            wrap.append(dt, dd);
            dl.appendChild(wrap);
        });

        const links = el$('div', 'detail-links');
        const a3d = el$('a', 'btn btn-primary', 'Orbitals in 3D');
        a3d.href = CV.links.to('viewer', { z: el.z });
        a3d.id = 'link-viewer';
        const aCfg = el$('a', 'btn btn-quiet', 'Configuration and orbital filling');
        aCfg.href = CV.links.to('viewer', { z: el.z }) + '#config-banner';
        aCfg.id = 'link-config';
        links.append(a3d, aCfg);

        const xs = EP.structure(el.z);
        let note = null;
        if (isMetal(el) || (xs && CRYSTAL_IDS.has(xs))) {
            const known = xs && CRYSTAL_IDS.has(xs);
            const aX = el$('a', 'btn btn-quiet', known ? 'Crystal structure (' + xs.toUpperCase() + ')' : 'Crystal structures');
            aX.href = known ? CV.links.to('crystal', { structure: xs }) : CV.links.to('crystal');
            aX.id = 'link-crystal';
            links.appendChild(aX);
            note = el$('p', 'detail-note', xs
                ? 'Solid at room temperature: ' + (CRYSTAL_NAMES[xs] || xs) + (known ? '.' : ' (not one of the Crystal Viewer lattices).') +
                (el.z === 6 ? ' Graphite is the stable form; diamond is shown.' : '')
                : 'Room-temperature structure not established.');
        }

        detailBody.append(head, cfgBox, dl, links);
        if (note) detailBody.appendChild(note);
    }

    // ─────────────────────────── trend plot ───────────────────────────

    function buildHighlightOptions() {
        const add = (value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; trendHlSelect.appendChild(o); };
        add('', 'None');
        const gp = document.createElement('optgroup');
        gp.label = 'Periods';
        for (let p = 1; p <= 7; p++) { const o = document.createElement('option'); o.value = 'p' + p; o.textContent = 'Period ' + p; gp.appendChild(o); }
        trendHlSelect.appendChild(gp);
        const gg = document.createElement('optgroup');
        gg.label = 'Groups';
        for (let g = 1; g <= 18; g++) {
            const o = document.createElement('option');
            o.value = 'g' + g;
            o.textContent = 'Group ' + g + (GROUP_NAMES[g] ? ' (' + GROUP_NAMES[g] + ')' : '');
            gg.appendChild(o);
        }
        trendHlSelect.appendChild(gg);
    }

    function inHighlight(el, hl) {
        hl = hl === undefined ? st.hl : hl;
        if (!hl) return false;
        const n = Number(hl.slice(1));
        return hl[0] === 'p' ? period(el) === n : group(el) === n;
    }

    function hlLabel(hl) {
        if (!hl) return '';
        const n = Number(hl.slice(1));
        return hl[0] === 'p' ? 'Period ' + n : 'Group ' + n + (GROUP_NAMES[n] ? ' (' + GROUP_NAMES[n] + ')' : '');
    }

    function paintHighlight() {
        ALL_ELEMENTS.forEach(el => tilesByZ[el.z].classList.toggle('in-highlight', inHighlight(el)));
    }

    /** Points {el, v, s} with data for a property, in Z order. */
    function seriesFor(key) {
        return ALL_ELEMENTS.slice().sort((a, b) => a.z - b.z)
            .map(el => ({ el, v: EP.get(el.z, key), s: scaled(key, EP.get(el.z, key)) }))
            .filter(p => p.s !== null);
    }

    /** Plain-language trend across the highlighted elements. */
    function describeTrend(pts) {
        if (pts.length < 2) return '';
        const first = pts[0], last = pts[pts.length - 1];
        const d = last.s - first.s;
        const span = RANGES[st.prop].max - RANGES[st.prop].min;
        if (Math.abs(d) < 0.05 * span) return 'roughly level';
        return d > 0 ? 'increases' : 'decreases';
    }

    const trendCanvas = document.getElementById('trend-canvas');
    const loop = CV.canvas.loop(() => { draw(); });
    const handle = CV.canvas.setup(trendCanvas, { aspect: 1.8, onResize: () => loop.invalidate() });
    const access = CV.canvas.a11y(trendCanvas, {
        role: 'application',
        label: 'Trend plot of the chosen property against atomic number. Left and right arrows step through elements.',
        summaryEl: '#trend-summary',
    });
    let plotPts = [], plotMap = null;

    function draw() {
        const { ctx, width: W, height: H } = handle;
        ctx.clearRect(0, 0, W, H);
        const key = st.prop, p = EP.props[key];
        const pts = seriesFor(key);
        const narrow = W < 420;
        const box = { x: narrow ? 50 : 62, y: 14, w: W - (narrow ? 50 : 62) - 14, h: H - 14 - 46 };
        if (!pts.length) { CV.chart.placeholder(ctx, box, 'No data'); return; }
        const r = RANGES[key];
        const maxZ = pts[pts.length - 1].el.z;
        const xMax = Math.ceil((maxZ + 2) / 10) * 10;
        let yRange, ticksY, yFormat;
        if (p.scale === 'log') {
            yRange = [Math.floor(r.min), Math.ceil(r.max)];
            ticksY = [];
            for (let v = yRange[0]; v <= yRange[1]; v++) ticksY.push(v);
            yFormat = v => (Math.abs(v) <= 2 ? CV.fmt.num(Math.pow(10, v), 1, { trim: true, sci: 'never' })
                : '10' + (v < 0 ? '⁻' : '') + sup(Math.abs(v)));
        } else {
            const pad = (r.max - r.min) * 0.06;
            yRange = [r.min >= 0 ? Math.max(0, r.min - pad) : r.min - pad, r.max + pad];
            ticksY = CV.chart.ticks(yRange[0], yRange[1], narrow ? 4 : 5);
            yFormat = v => CV.fmt.num(v, 4, { trim: true });
        }
        const map = CV.chart.axes(ctx, box, {
            xRange: [0, xMax], yRange,
            ticks: { x: CV.chart.ticks(0, xMax, narrow ? 5 : 10), y: ticksY },
            xLabel: 'Atomic number, Z',
            yLabel: p.label + (p.unit ? ' (' + p.unit + ')' : '') + (p.scale === 'log' ? ', log' : ''),
            yFormat,
        });
        plotMap = map;
        plotPts = pts.map(q => ({ ...q, x: map.x(q.el.z), y: map.y(q.s) }));

        // All elements: thin line broken at gaps in Z
        const line = [];
        pts.forEach((q, i) => {
            if (i && q.el.z !== pts[i - 1].el.z + 1) line.push([NaN, NaN]);
            line.push([q.el.z, q.s]);
        });
        CV.chart.line(ctx, map, line, { color: CV.palette.alpha(CV.palette.muted, 0.45), width: 1 });
        ctx.fillStyle = CV.palette.muted;
        plotPts.forEach(q => { ctx.beginPath(); ctx.arc(q.x, q.y, 2.2, 0, Math.PI * 2); ctx.fill(); });

        // Highlighted period/group
        const hl = plotPts.filter(q => inHighlight(q.el));
        if (hl.length) {
            CV.chart.line(ctx, map, hl.map(q => [q.el.z, q.s]), { color: CV.palette.accent, width: 2 });
            ctx.fillStyle = CV.palette.accent;
            hl.forEach(q => { ctx.beginPath(); ctx.arc(q.x, q.y, 4, 0, Math.PI * 2); ctx.fill(); });
            if (hl.length <= 32) {
                ctx.font = CV.palette.font(11, 600, 'body');
                ctx.fillStyle = CV.palette.textBlue;
                ctx.textAlign = 'right';
                ctx.textBaseline = 'middle';
                hl.forEach(q => ctx.fillText(q.el.symbol, q.x - 7, q.y - 7));
            }
        }

        // Hovered and selected elements
        const ring = (q, color, label) => {
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(q.x, q.y, 7, 0, Math.PI * 2); ctx.stroke();
            ctx.font = CV.palette.font(12, 600, 'body');
            const tw = ctx.measureText(label).width;
            let lx = q.x + 10;
            if (lx + tw + 8 > box.x + box.w) lx = q.x - 10 - tw - 8;
            const ly = Math.max(box.y + 2, q.y - 26);
            ctx.fillStyle = 'rgba(255,255,255,0.92)';
            ctx.fillRect(lx, ly, tw + 8, 18);
            ctx.fillStyle = color;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, lx + 4, ly + 9);
            ctx.restore();
        };
        const labelFor = q => q.el.symbol + ' ' + fmtVal(key, q.v);
        const hov = plotPts.find(q => q.el.z === hoverZ && hoverZ !== st.z);
        if (hov) ring(hov, CV.palette.mutedStrong, labelFor(hov));
        const sel = plotPts.find(q => q.el.z === st.z);
        if (sel) ring(sel, CV.palette.ink, labelFor(sel));

        access.update(summaryText(pts));
    }

    function summaryText(pts) {
        const key = st.prop, p = EP.props[key], r = RANGES[key];
        const unscale = s => (p.scale === 'log' ? Math.pow(10, s) : s);
        let s = p.label + ' against atomic number for ' + pts.length + ' elements with data. Highest ' +
            r.maxEl.name + ' ' + fmtVal(key, unscale(r.max)) + ', lowest ' + r.minEl.name + ' ' + fmtVal(key, unscale(r.min)) + '.';
        if (st.hl) {
            const hl = pts.filter(q => inHighlight(q.el));
            s += ' ' + hlLabel(st.hl) + ' highlighted: ' + (hl.length
                ? hl.map(q => q.el.symbol + ' ' + CV.fmt.num(q.v, p.sig, { trim: true })).join(', ') + '. ' +
                (hl.length > 1 ? 'Across it the value ' + describeTrend(hl) + '.' : '')
                : 'no data.');
        }
        const sel = pts.find(q => q.el.z === st.z);
        if (st.z) s += ' Selected: ' + ELEMENTS_BY_Z[st.z].name + ', ' + (sel ? fmtVal(key, sel.v) : missingText(st.z, key)) + '.';
        return s;
    }

    function updateReadout() {
        if (!st.z) { trendReadout.textContent = 'Select an element, or focus the plot and use the arrow keys.'; return; }
        const el = ELEMENTS_BY_Z[st.z], v = EP.get(st.z, st.prop);
        trendReadout.textContent = el.name + ' (Z = ' + el.z + '): ' + EP.props[st.prop].label.toLowerCase() + ' ' +
            (v === null ? missingText(el.z, st.prop) : fmtVal(st.prop, v)) + '.';
    }

    function nearestPoint(evt) {
        if (!plotPts.length || !plotMap) return null;
        const pt = handle.toLocal(evt);
        let best = null, bd = Infinity;
        plotPts.forEach(q => {
            const d = Math.hypot(q.x - pt.x, (q.y - pt.y) * 0.5);
            if (d < bd) { bd = d; best = q; }
        });
        return bd < 24 ? best : null;
    }

    trendCanvas.addEventListener('pointermove', e => {
        const q = nearestPoint(e);
        const z = q ? q.el.z : 0;
        trendCanvas.style.cursor = q ? 'pointer' : 'default';
        if (z !== hoverZ) { hoverZ = z; loop.invalidate(); }
    });
    trendCanvas.addEventListener('pointerleave', () => { if (hoverZ) { hoverZ = 0; loop.invalidate(); } });
    trendCanvas.addEventListener('pointerdown', e => {
        const q = nearestPoint(e);
        if (q) select(q.el.z);
    });
    trendCanvas.addEventListener('keydown', e => {
        const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
        if (!keys.includes(e.key)) return;
        e.preventDefault();
        const pts = seriesFor(st.prop);
        if (!pts.length) return;
        const hl = pts.filter(q => inHighlight(q.el));
        const list = hl.length && (!st.z || hl.some(q => q.el.z === st.z)) ? hl : pts;
        let i = list.findIndex(q => q.el.z === st.z);
        if (e.key === 'Home') i = 0;
        else if (e.key === 'End') i = list.length - 1;
        else if (i < 0) i = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? list.length - 1 : 0;
        else i = Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1)));
        select(list[i].el.z);
    });

    // ─────────────────────────── controls ───────────────────────────

    function setColor(mode) {
        st.color = mode === 'category' || PROP_KEYS.includes(mode) ? mode : 'category';
        colorSelect.value = st.color;
        if (st.color !== 'category') setProp(st.color, true);
        paintTiles();
        if (st.z) renderDetail();
        save();
    }

    function setProp(key, quiet) {
        if (!PROP_KEYS.includes(key)) return;
        st.prop = key;
        trendPropSelect.value = key;
        loop.invalidate();
        updateReadout();
        if (!quiet) save();
    }

    function setHighlight(hl) {
        st.hl = /^(p[1-7]|g([1-9]|1[0-8]))$/.test(hl || '') ? hl : '';
        trendHlSelect.value = st.hl;
        paintHighlight();
        loop.invalidate();
        save();
    }

    colorSelect.addEventListener('change', () => setColor(colorSelect.value));
    trendPropSelect.addEventListener('change', () => setProp(trendPropSelect.value));
    trendHlSelect.addEventListener('change', () => setHighlight(trendHlSelect.value));

    function save() {
        CV.state.write({ color: st.color, cat: st.cat, z: st.z, prop: st.prop, hl: st.hl }, { defaults: DEFAULTS });
        listeners.forEach(cb => { try { cb(); } catch (e) { console.warn('[periodic-table] listener', e); } });
    }

    // ─────────────────────────── shortcuts + explain ───────────────────────────

    CV.shortcuts.register('/', 'Search elements', () => searchInput.focus());
    CV.shortcuts.register('Escape', 'Clear search, category filter and highlight', resetFilters);
    CV.shortcuts.register('c', 'Next colour-by property', () => {
        const modes = ['category'].concat(PROP_KEYS);
        setColor(modes[(modes.indexOf(st.color) + 1) % modes.length]);
    });
    CV.shortcuts.register('t', 'Focus the trend plot (then arrow keys step through elements)', () => trendCanvas.focus());
    CV.shortcuts.register('g', 'Focus the periodic table (then arrow keys move)', () => tilesByZ[rovingZ].focus());

    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#color-mode', 'Property heatmap',
            'Colours each element by the chosen property, from pale (low) to dark blue (high). Striped tiles have no reliable value. ' +
            'Density uses a log scale because gases are about a thousand times less dense than solids.');
        ChemExplain.register('#heat-legend', 'Reading the colour scale',
            'The bar maps values to colours; the numbers under it are the lowest, middle and highest values among the elements with data.');
        ChemExplain.register('#trend-canvas', 'Periodic trends',
            '<b>Across a period</b> nuclear charge rises while shielding barely changes, so atoms shrink and hold electrons more tightly: ' +
            'radius falls, ionisation energy and electronegativity rise. <b>Down a group</b> a new shell is added each period, so radius grows and IE₁ falls.');
        ChemExplain.register('#detail-config', 'Electron configuration',
            'Electrons fill subshells in order of increasing n + l (Madelung rule). Some atoms such as Cr and Cu deviate because half-filled or filled d subshells are extra stable. ' +
            'The noble-gas core in brackets stands for the inner electrons.');
        ChemExplain.register('#category-legend', 'Element categories',
            'Metals sit to the left and centre, nonmetals to the upper right, and the metalloids along the staircase between them. Pick a category to dim the rest.');
        ChemExplain.register('#trend-hl', 'Period or group',
            'A period is a row: the same outer shell fills across it. A group is a column: the same number of valence electrons, so similar chemistry.');
    }

    // ─────────────────────────── host adapter (investigations) ───────────────────────────

    const bySymbol = {};
    ALL_ELEMENTS.forEach(el => { bySymbol[el.symbol.toLowerCase()] = el; });

    function hostGet(name) {
        const el = ELEMENTS_BY_Z[st.z];
        switch (name) {
            case 'z': return st.z || null;
            case 'symbol': case 'selected': return el ? el.symbol : null;
            case 'name': return el ? el.name : null;
            case 'period': return el ? period(el) : null;
            case 'group': return el ? group(el) : null;
            case 'prop': return st.prop;
            case 'color': return st.color;
            case 'highlight': return st.hl || null;
            case 'value': case 'selectedValue': return el ? EP.get(el.z, st.prop) : null;
            case 'hlSymbols': return seriesFor(st.prop).filter(q => inHighlight(q.el)).map(q => q.el.symbol);
            case 'hlValues': return seriesFor(st.prop).filter(q => inHighlight(q.el)).map(q => q.v);
            case 'hlTrend': return describeTrend(seriesFor(st.prop).filter(q => inHighlight(q.el))) || null;
            default: {
                // "<prop>_<Symbol>", e.g. en_F → 3.98, ie_Na → 495.8
                const m = /^(en|ie|r|ea|rho|mp)_([A-Za-z]{1,3})$/.exec(String(name));
                if (m && bySymbol[m[2].toLowerCase()]) return EP.get(bySymbol[m[2].toLowerCase()].z, m[1]);
                return undefined;
            }
        }
    }

    const PROPERTY_ALIASES = { electronegativity: 'en', ionizationEnergy: 'ie', covalentRadius: 'r', atomicRadius: 'r', electronAffinity: 'ea', density: 'rho', meltingPoint: 'mp' };

    function hostSet(name, v) {
        if (name === 'z' || name === 'symbol') {
            const el = typeof v === 'number' ? ELEMENTS_BY_Z[v] : bySymbol[String(v).toLowerCase()] || ELEMENTS_BY_Z[Number(v)];
            if (el) select(el.z);
        } else if (name === 'prop') setProp(String(v));
        else if (name === 'property') {
            // Investigation definitions use descriptive names; map them to property keys.
            const key = PROPERTY_ALIASES[String(v)] || String(v);
            setProp(key);
            setColor(key);
        }
        else if (name === 'color') setColor(String(v));
        else if (name === 'highlight') setHighlight(String(v || ''));
    }

    window.ChemVerseHost = {
        get: hostGet,
        set: hostSet,
        on(evt, cb) {
            if (evt !== 'change' || typeof cb !== 'function') return () => { };
            listeners.add(cb);
            return () => listeners.delete(cb);
        },
    };

    function loadInvestigation() {
        if (!new URLSearchParams(location.search).get('investigation')) return;
        const start = () => {
            if (!window.ChemInvestigate) return;
            window.ChemInvestigate.fromURL({ host: window.ChemVerseHost })
                .catch(err => console.warn('[periodic-table] investigation', err));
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
        s.onerror = () => console.warn('[periodic-table] investigate.js not available');
        document.head.appendChild(s);
    }

    // ─────────────────────────── init ───────────────────────────

    buildLegend();
    buildGrid();
    buildHighlightOptions();
    colorSelect.value = st.color;
    trendPropSelect.value = st.prop;
    trendHlSelect.value = st.hl;
    setRoving(st.z || 1);
    paintTiles();
    paintHighlight();
    applyFilters();
    if (st.z) select(st.z); else { renderDetail(); updateReadout(); }
    loop.invalidate();
    loadInvestigation();

    // Exposed for tests and the console.
    window.PeriodicTable = Object.freeze({ configuration: configStrings, rampColor, select, setColor, setProp, setHighlight, state: () => ({ ...st }) });
})();

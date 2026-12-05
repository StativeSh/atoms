// ============================================
//  ChemVerse — chemverse.js
//  The shared platform kit every tool page loads first (in <head>).
//  Classic script: defines window.ChemVerse and touches no existing global.
//
//  ChemVerse.canvas     HiDPI canvas setup, on-demand render loop, a11y
//  ChemVerse.palette    colours read from ui.css custom properties
//  ChemVerse.chart      axes, ticks, gridlines, lines, placeholder text
//  ChemVerse.state      URL state (read / debounced replaceState write)
//  ChemVerse.prefs      localStorage preferences, reduced motion
//  ChemVerse.links      cross-tool URL builder
//  ChemVerse.progress   investigation progress (shared with investigate.js)
//  ChemVerse.investigate  mount ?investigation= on a tool page (lazy-loads the engine)
//  ChemVerse.notebook   lab notebook entries (notebook.html)
//  ChemVerse.fmt        number and concentration formatting
//  ChemVerse.esc        HTML escaping
//  ChemVerse.shortcuts  keyboard shortcuts + "?" help dialog
//  Data getters (elements, reactions, srp, records, core, explain) resolve
//  lazily to the globals defined by data/*.js, molecule-records.js,
//  chem-core.js and explain.js, so load order between them does not matter.
// ============================================

(function () {
    'use strict';

    if (window.ChemVerse) return;

    const PREF_PREFIX = 'chemverse:';
    const FONT_FALLBACK = ', sans-serif';

    /** Read a global defined by another classic script (top-level const/let are not on window). */
    function lookup(name) {
        try {
            switch (name) {
                case 'ALL_ELEMENTS': return typeof ALL_ELEMENTS !== 'undefined' ? ALL_ELEMENTS : undefined;
                case 'ELEMENTS_BY_Z': return typeof ELEMENTS_BY_Z !== 'undefined' ? ELEMENTS_BY_Z : undefined;
                case 'PRESET_REACTIONS': return typeof PRESET_REACTIONS !== 'undefined' ? PRESET_REACTIONS : undefined;
                case 'STANDARD_REDUCTION_POTENTIALS': return typeof STANDARD_REDUCTION_POTENTIALS !== 'undefined' ? STANDARD_REDUCTION_POTENTIALS : undefined;
                case 'MOLECULE_RECORDS': return typeof MOLECULE_RECORDS !== 'undefined' ? MOLECULE_RECORDS : undefined;
                case 'ChemCore': return typeof ChemCore !== 'undefined' ? ChemCore : undefined;
                case 'ChemExplain': return typeof ChemExplain !== 'undefined' ? ChemExplain : undefined;
                default: return undefined;
            }
        } catch (_) {
            return undefined; // TDZ while the defining script is still running
        }
    }

    // ─────────────────────────── esc ───────────────────────────

    const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

    /**
     * Escape a value for interpolation into innerHTML.
     * @param {*} str
     * @returns {string}
     */
    function esc(str) {
        return String(str ?? '').replace(/[&<>"']/g, ch => ESCAPES[ch]);
    }

    // ─────────────────────────── prefs ───────────────────────────

    const prefs = {
        /**
         * Read a stored preference (JSON). Never throws.
         * @param {string} key
         * @param {*} [fallback]
         * @returns {*}
         */
        get(key, fallback) {
            try {
                const raw = localStorage.getItem(PREF_PREFIX + key);
                return raw === null ? fallback : JSON.parse(raw);
            } catch (_) {
                return fallback;
            }
        },
        /**
         * Store a preference as JSON. Returns false if storage is unavailable.
         * @param {string} key
         * @param {*} value  undefined removes the key
         * @returns {boolean}
         */
        set(key, value) {
            try {
                if (value === undefined) localStorage.removeItem(PREF_PREFIX + key);
                else localStorage.setItem(PREF_PREFIX + key, JSON.stringify(value));
                if (key === 'reducedMotion') applyMotionAttr();
                return true;
            } catch (_) {
                return false;
            }
        },
        /** @param {string} key */
        remove(key) { return prefs.set(key, undefined); },
        /**
         * True when motion should be reduced: a stored 'reducedMotion' pref (true/false)
         * wins; otherwise the system prefers-reduced-motion setting.
         * @returns {boolean}
         */
        reducedMotion() {
            const stored = prefs.get('reducedMotion', null);
            if (typeof stored === 'boolean') return stored;
            return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        },
    };

    function applyMotionAttr() {
        const root = document.documentElement;
        if (prefs.get('reducedMotion', null) === true) root.setAttribute('data-reduced-motion', 'true');
        else root.removeAttribute('data-reduced-motion');
    }

    // ─────────────────────────── palette ───────────────────────────

    const PALETTE_FALLBACKS = {
        ground: '#FBFBFD', ink: '#1D1D1F', muted: '#6E6E73', 'muted-strong': '#515154',
        hairline: '#E5E5EA', card: '#FFFFFF', 'card-edge': '#ECECF0', chip: '#F2F2F5',
        accent: '#2F5BEA', 'accent-hover': '#1E3FB0', 'accent-soft': 'rgba(47, 91, 234, 0.10)',
        'data-red': '#D92D3A', 'data-orange': '#E8770F', 'data-amber': '#C98A00', 'data-green': '#1E9E5A',
        'data-teal': '#0E9F95', 'data-blue': '#2F5BEA', 'data-violet': '#7A4FD6', 'data-pink': '#D6428F',
        'text-red': '#BF1F2C', 'text-orange': '#A84D00', 'text-amber': '#8A6100', 'text-green': '#17784A',
        'text-teal': '#0B7A72', 'text-violet': '#6A3FC4', 'text-blue': '#2F5BEA',
    };

    const FONT_STACKS = {
        body: "Inter, system-ui" + FONT_FALLBACK,
        display: "'Inter Tight', Inter, system-ui" + FONT_FALLBACK,
        mono: "'JetBrains Mono', ui-monospace, monospace",
    };

    /**
     * Colours from ui.css custom properties, with hard-coded fallbacks.
     * `palette.ink`, `palette.accent`, `palette['data-red']`, `palette.dataRed` … are live getters.
     */
    const palette = {
        /**
         * Read any CSS custom property (name with or without leading "--").
         * @param {string} name
         * @param {string} [fallback]
         * @returns {string}
         */
        get(name, fallback) {
            const key = String(name).replace(/^--/, '');
            let v = '';
            try { v = getComputedStyle(document.documentElement).getPropertyValue('--' + key).trim(); } catch (_) { /* no DOM */ }
            return v || fallback || PALETTE_FALLBACKS[key] || '#1D1D1F';
        },
        /** @returns {Object<string,string>} every known token resolved now (keys as in ui.css, without "--"). */
        all() {
            const out = {};
            Object.keys(PALETTE_FALLBACKS).forEach(k => { out[k] = palette.get(k); });
            return out;
        },
        /**
         * Canvas font string that always ends in a generic family.
         * @param {number} size  px
         * @param {number|string} [weight=400]
         * @param {'body'|'display'|'mono'} [family='body']
         * @returns {string}
         */
        font(size, weight, family) {
            return (weight || 400) + ' ' + size + 'px ' + (FONT_STACKS[family] || FONT_STACKS.body);
        },
        /**
         * Colour with alpha, from a hex token value.
         * @param {string} color  '#RRGGBB' (or a token name)
         * @param {number} alpha
         */
        alpha(color, alpha) {
            const hex = color.startsWith('#') ? color : palette.get(color);
            const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
            if (!m) return hex;
            const n = parseInt(m[1], 16);
            return 'rgba(' + (n >> 16) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ', ' + alpha + ')';
        },
    };
    Object.keys(PALETTE_FALLBACKS).forEach(k => {
        const camel = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        const desc = { get: () => palette.get(k), enumerable: true };
        Object.defineProperty(palette, k, desc);
        if (camel !== k) Object.defineProperty(palette, camel, desc);
    });

    // ─────────────────────────── canvas ───────────────────────────

    function resolveEl(elOrSel) {
        return typeof elOrSel === 'string' ? document.querySelector(elOrSel) : elOrSel;
    }

    /**
     * @typedef {object} CanvasHandle
     * @property {HTMLCanvasElement} canvas
     * @property {CanvasRenderingContext2D} ctx   already scaled: draw in CSS pixels
     * @property {number} width    CSS px
     * @property {number} height   CSS px
     * @property {number} dpr      device pixel ratio in use
     * @property {(evt: MouseEvent|PointerEvent|TouchEvent) => {x:number, y:number}} toLocal
     * @property {() => void} resize   re-measure now
     * @property {() => void} destroy  stop observing
     */

    /**
     * Make a 2D canvas sharp on HiDPI screens and keep its backing store matched
     * to its CSS box. The context is scaled so all drawing is in CSS pixels.
     *
     * @param {HTMLCanvasElement|string} canvasEl
     * @param {object} [opts]
     * @param {(h: CanvasHandle) => void} [opts.onResize]  called after every resize (redraw here)
     * @param {number} [opts.aspect]   width / height; sets CSS aspect-ratio and derives height from width
     * @param {number} [opts.maxDpr=3]
     * @param {boolean} [opts.touchAction=true]  set touch-action: none
     * @returns {CanvasHandle}
     */
    function setup(canvasEl, opts) {
        opts = opts || {};
        const el = resolveEl(canvasEl);
        if (!el) throw new Error('ChemVerse.canvas.setup: canvas not found');
        const ctx = el.getContext('2d');
        if (opts.touchAction !== false) el.style.touchAction = 'none';
        if (opts.aspect) el.style.aspectRatio = String(opts.aspect);

        const handle = {
            canvas: el, ctx, width: 0, height: 0, dpr: 1,
            toLocal(evt) {
                const p = (evt.touches && evt.touches[0]) || (evt.changedTouches && evt.changedTouches[0]) || evt;
                const r = el.getBoundingClientRect();
                const sx = r.width ? handle.width / r.width : 1;
                const sy = r.height ? handle.height / r.height : 1;
                return { x: (p.clientX - r.left) * sx, y: (p.clientY - r.top) * sy };
            },
            resize: () => measure(),
            destroy() { if (ro) ro.disconnect(); else window.removeEventListener('resize', measure); },
        };

        // Fallback size before layout: the width/height attributes.
        const attrW = el.width || 300, attrH = el.height || 150;

        function measure() {
            const r = el.getBoundingClientRect();
            let w = r.width, h = r.height;
            if (!w) return; // hidden: keep last size
            if (opts.aspect) h = w / opts.aspect;
            if (!h) h = w * attrH / attrW;
            const dpr = Math.min(opts.maxDpr || 3, Math.max(1, window.devicePixelRatio || 1));
            const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
            if (bw === el.width && bh === el.height && w === handle.width && h === handle.height) return;
            el.width = bw;
            el.height = bh;
            handle.width = w;
            handle.height = h;
            handle.dpr = dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            if (opts.onResize) opts.onResize(handle);
        }

        let ro = null;
        if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver(() => measure());
            ro.observe(el);
        } else {
            window.addEventListener('resize', measure);
        }
        // DPR changes (moving between screens, browser zoom)
        if (window.matchMedia) {
            const watchDpr = () => {
                const mq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
                const onChange = () => { measure(); watchDpr(); };
                if (mq.addEventListener) mq.addEventListener('change', onChange, { once: true });
            };
            watchDpr();
        }
        handle.width = attrW; handle.height = attrH;
        measure();
        return handle;
    }

    /**
     * @typedef {object} RenderLoop
     * @property {() => void} invalidate  draw once on the next frame
     * @property {() => void} start       draw every frame until stop()
     * @property {() => void} stop
     * @property {boolean} animating      true between start() and stop()
     */

    /**
     * On-demand render controller. Draws only when invalidated or while animating,
     * and pauses while the tab is hidden.
     *
     * @param {(dt: number, now: number) => (void|boolean)} drawFn
     *   dt = seconds since the previous drawn frame (0 on the first, capped at 0.1).
     *   Returning `false` while animating stops the animation.
     * @returns {RenderLoop}
     */
    function loop(drawFn) {
        let raf = 0, animating = false, dirty = false, last = 0;

        function frame(now) {
            raf = 0;
            if (document.hidden) return;
            const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
            last = animating ? now : 0;
            dirty = false;
            const keep = drawFn(dt, now);
            if (animating && keep === false) { animating = false; last = 0; }
            if (animating || dirty) schedule();
        }
        function schedule() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                if (raf) { cancelAnimationFrame(raf); raf = 0; dirty = true; }
                last = 0;
            } else if (animating || dirty) {
                schedule();
            }
        });

        return {
            invalidate() { dirty = true; schedule(); },
            start() { if (!animating) { animating = true; last = 0; schedule(); } },
            stop() { animating = false; last = 0; },
            get animating() { return animating; },
        };
    }

    let a11yCounter = 0;

    /**
     * Give a canvas an accessible name and a polite live text summary.
     *
     * @param {HTMLCanvasElement|string} canvasEl
     * @param {object} opts
     * @param {string} opts.label                 aria-label
     * @param {HTMLElement|string} [opts.summaryEl]  element for the live summary; a .sr-only <p> is created after the canvas if omitted
     * @param {'img'|'application'} [opts.role='img']  use 'application' for canvases that take keyboard input
     * @param {boolean} [opts.focusable]          add tabindex=0 (defaults to true for role=application)
     * @returns {{update: (text: string) => void, summaryEl: HTMLElement}}
     */
    function a11y(canvasEl, opts) {
        opts = opts || {};
        const el = resolveEl(canvasEl);
        const role = opts.role || 'img';
        el.setAttribute('role', role);
        if (opts.label) el.setAttribute('aria-label', opts.label);
        if (opts.focusable ?? role === 'application') {
            if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
        }
        let summary = resolveEl(opts.summaryEl);
        if (!summary) {
            summary = document.createElement('p');
            summary.className = 'sr-only';
            el.insertAdjacentElement('afterend', summary);
        }
        if (!summary.id) summary.id = 'cv-summary-' + (++a11yCounter);
        summary.setAttribute('aria-live', 'polite');
        const described = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
        if (!described.includes(summary.id)) described.push(summary.id);
        el.setAttribute('aria-describedby', described.join(' '));
        return {
            summaryEl: summary,
            update(text) { if (summary.textContent !== text) summary.textContent = text; },
        };
    }

    // ─────────────────────────── chart ───────────────────────────

    /** "Nice" tick values covering [min, max] with about `count` steps. */
    function niceTicks(min, max, count) {
        if (!(isFinite(min) && isFinite(max)) || min === max) return [min];
        const lo = Math.min(min, max), hi = Math.max(min, max);
        const raw = (hi - lo) / Math.max(1, count || 5);
        const mag = Math.pow(10, Math.floor(Math.log10(raw)));
        const norm = raw / mag;
        const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
        const out = [];
        for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) {
            out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
        }
        return out;
    }

    /**
     * @typedef {object} Axes
     * @property {(v:number)=>number} x   data → canvas x
     * @property {(v:number)=>number} y   data → canvas y
     * @property {(px:number)=>number} invX
     * @property {(py:number)=>number} invY
     * @property {{x:number,y:number,w:number,h:number}} box
     */

    /**
     * Draw axes, ticks, gridlines and labels into `box` (the plot area, in CSS px).
     * Labels are drawn outside the box, so leave ~48px on the left and ~40px below.
     *
     * @param {CanvasRenderingContext2D} ctx
     * @param {{x:number,y:number,w:number,h:number}} box
     * @param {object} opts
     * @param {[number,number]} opts.xRange  [min, max]; give [max, min] for a reversed axis (IR)
     * @param {[number,number]} opts.yRange
     * @param {string} [opts.xLabel]
     * @param {string} [opts.yLabel]
     * @param {number|{x:number,y:number}} [opts.ticks=5]  approximate tick count, or explicit arrays {x:[...], y:[...]}
     * @param {boolean} [opts.grid=true]
     * @param {(v:number)=>string} [opts.xFormat]
     * @param {(v:number)=>string} [opts.yFormat]
     * @returns {Axes}
     */
    function axes(ctx, box, opts) {
        opts = opts || {};
        const [x0, x1] = opts.xRange || [0, 1];
        const [y0, y1] = opts.yRange || [0, 1];
        const map = {
            box,
            x: v => box.x + (v - x0) / (x1 - x0) * box.w,
            y: v => box.y + box.h - (v - y0) / (y1 - y0) * box.h,
            invX: px => x0 + (px - box.x) / box.w * (x1 - x0),
            invY: py => y0 + (box.y + box.h - py) / box.h * (y1 - y0),
        };
        const t = opts.ticks ?? 5;
        const pick = (axis, a, b) => {
            const spec = typeof t === 'object' ? t[axis] : t;
            return Array.isArray(spec) ? spec : niceTicks(a, b, spec ?? 5);
        };
        const xt = pick('x', x0, x1), yt = pick('y', y0, y1);
        const fx = opts.xFormat || (v => fmt.num(v, 3, { trim: true }));
        const fy = opts.yFormat || (v => fmt.num(v, 3, { trim: true }));
        const ink = palette.ink, muted = palette.muted, hair = palette.hairline;

        ctx.save();
        ctx.lineWidth = 1;
        if (opts.grid !== false) {
            ctx.strokeStyle = hair;
            ctx.beginPath();
            xt.forEach(v => { const px = Math.round(map.x(v)) + 0.5; ctx.moveTo(px, box.y); ctx.lineTo(px, box.y + box.h); });
            yt.forEach(v => { const py = Math.round(map.y(v)) + 0.5; ctx.moveTo(box.x, py); ctx.lineTo(box.x + box.w, py); });
            ctx.stroke();
        }
        ctx.strokeStyle = muted;
        ctx.beginPath();
        ctx.moveTo(box.x + 0.5, box.y);
        ctx.lineTo(box.x + 0.5, box.y + box.h + 0.5);
        ctx.lineTo(box.x + box.w, box.y + box.h + 0.5);
        ctx.stroke();

        ctx.fillStyle = muted;
        ctx.font = palette.font(11, 400, 'mono');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        xt.forEach(v => ctx.fillText(fx(v), map.x(v), box.y + box.h + 6));
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        yt.forEach(v => ctx.fillText(fy(v), box.x - 6, map.y(v)));

        ctx.fillStyle = ink;
        ctx.font = palette.font(12, 500, 'body');
        if (opts.xLabel) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(opts.xLabel, box.x + box.w / 2, box.y + box.h + 38);
        }
        if (opts.yLabel) {
            ctx.translate(box.x - 40, box.y + box.h / 2);
            ctx.rotate(-Math.PI / 2);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(opts.yLabel, 0, 0);
        }
        ctx.restore();
        return map;
    }

    /**
     * Stroke a data series through an Axes mapping.
     * @param {CanvasRenderingContext2D} ctx
     * @param {Axes} map    returned by chart.axes
     * @param {Array<[number,number]|{x:number,y:number}>} points
     * @param {object} [style]
     * @param {string} [style.color=palette.accent]
     * @param {number} [style.width=2]
     * @param {number[]} [style.dash]
     * @param {boolean} [style.clip=true]  clip to the plot box
     */
    function line(ctx, map, points, style) {
        style = style || {};
        if (!points || !points.length) return;
        ctx.save();
        if (style.clip !== false) { ctx.beginPath(); ctx.rect(map.box.x, map.box.y, map.box.w, map.box.h); ctx.clip(); }
        ctx.strokeStyle = style.color || palette.accent;
        ctx.lineWidth = style.width || 2;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.setLineDash(style.dash || []);
        ctx.beginPath();
        let started = false;
        for (const p of points) {
            const xv = Array.isArray(p) ? p[0] : p.x, yv = Array.isArray(p) ? p[1] : p.y;
            if (!isFinite(xv) || !isFinite(yv)) { started = false; continue; }
            const px = map.x(xv), py = map.y(yv);
            if (started) ctx.lineTo(px, py); else { ctx.moveTo(px, py); started = true; }
        }
        ctx.stroke();
        ctx.restore();
    }

    /**
     * Centered muted text for an empty chart ("Add titrant to see the curve").
     * @param {CanvasRenderingContext2D} ctx
     * @param {{x:number,y:number,w:number,h:number}} box
     * @param {string} text
     */
    function placeholder(ctx, box, text) {
        ctx.save();
        ctx.fillStyle = palette.muted;
        ctx.font = palette.font(14, 500, 'body');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, box.x + box.w / 2, box.y + box.h / 2);
        ctx.restore();
    }

    // ─────────────────────────── state (URL) ───────────────────────────

    function coerce(raw, def) {
        if (typeof def === 'number') { const n = parseFloat(raw); return isFinite(n) ? n : def; }
        if (typeof def === 'boolean') return raw === '1' || raw === 'true' || raw === '';
        if (Array.isArray(def)) return raw === '' ? [] : raw.split(',').map(s => coerce(s, def.length ? def[0] : ''));
        return raw;
    }
    function serialise(v) {
        if (typeof v === 'boolean') return v ? '1' : '0';
        if (Array.isArray(v)) return v.join(',');
        return String(v);
    }

    let pendingWrite = null, writeTimer = 0;

    const state = {
        /**
         * Read URL query params, typed by `defaults` (number, boolean, string, array).
         * Only keys present in `defaults` are returned; missing or invalid values use the default.
         * @template T
         * @param {T} defaults
         * @returns {T}
         */
        read(defaults) {
            const params = new URLSearchParams(location.search);
            const out = {};
            Object.keys(defaults || {}).forEach(k => {
                out[k] = params.has(k) ? coerce(params.get(k), defaults[k]) : defaults[k];
            });
            return out;
        },
        /**
         * Merge `obj` into the URL with history.replaceState (debounced 250 ms).
         * null/undefined/'' remove a key; keys equal to `opts.defaults[key]` are omitted too.
         * @param {object} obj
         * @param {{defaults?: object, immediate?: boolean}} [opts]
         */
        write(obj, opts) {
            opts = opts || {};
            pendingWrite = Object.assign(pendingWrite || {}, obj);
            const defaults = opts.defaults || {};
            const flush = () => {
                writeTimer = 0;
                const params = new URLSearchParams(location.search);
                Object.entries(pendingWrite || {}).forEach(([k, v]) => {
                    if (v === null || v === undefined || v === '' ||
                        (k in defaults && serialise(defaults[k]) === serialise(v))) params.delete(k);
                    else params.set(k, serialise(v));
                });
                pendingWrite = null;
                const qs = params.toString();
                const url = location.pathname + (qs ? '?' + qs : '') + location.hash;
                try { history.replaceState(history.state, '', url); } catch (_) { /* sandboxed */ }
            };
            clearTimeout(writeTimer);
            if (opts.immediate) flush(); else writeTimer = setTimeout(flush, 250);
        },
    };

    // ─────────────────────────── links ───────────────────────────

    const TOOLS = ['index', 'periodic-table', 'viewer', 'mo-diagram', 'spectroscopy', 'nuclear', 'organic', 'mol3d',
        'reaction-lab', 'stoichiometry', 'mechanisms', 'titration', 'electrochem', 'crystal', 'gas-laws', 'equilibrium',
        'kinetics', 'calorimetry', 'solubility', 'phases', 'learn', 'glossary', 'notebook'];

    const links = {
        /** Known tool page ids (file names without .html). */
        tools: TOOLS,
        /**
         * Relative URL to a tool page with query params (null/undefined values skipped).
         * @param {string} tool   e.g. 'mol3d' (".html" optional)
         * @param {object} [params]
         * @returns {string}  e.g. "mol3d.html?molecule=H2O"
         */
        to(tool, params) {
            const id = String(tool).replace(/\.html$/, '');
            const qs = new URLSearchParams();
            Object.entries(params || {}).forEach(([k, v]) => {
                if (v !== null && v !== undefined && v !== '') qs.set(k, serialise(v));
            });
            const q = qs.toString();
            return id + '.html' + (q ? '?' + q : '');
        },
    };

    // ─────────────────────────── progress ───────────────────────────
    // One store for every tool and the investigation engine (investigate.js reads and
    // writes it through this object): localStorage['chemverse.progress'] =
    //   { [id]: { id, completed, score (best, 0–1 or null), attempts, ts } }

    const PROGRESS_KEY = 'chemverse.progress';
    const LEGACY_PROGRESS = PREF_PREFIX + 'progress';     // old ChemVerse.progress store

    function progressStore() { try { return window.localStorage; } catch (_) { return null; } }
    function readProgress() {
        const ls = progressStore();
        if (!ls) return {};
        let all;
        try { all = JSON.parse(ls.getItem(PROGRESS_KEY) || '{}') || {}; } catch (_) { all = {}; }
        // Fold in the old { id, score, best, ts } records once.
        let legacy = null;
        try { legacy = JSON.parse(ls.getItem(LEGACY_PROGRESS) || 'null'); } catch (_) { legacy = null; }
        if (legacy && typeof legacy === 'object') {
            Object.values(legacy).forEach(e => {
                if (!e || !e.id || all[e.id]) return;
                const best = typeof e.best === 'number' ? e.best : (typeof e.score === 'number' ? e.score : null);
                all[e.id] = { id: e.id, completed: true, score: best, attempts: 1, ts: e.ts || Date.now() };
            });
            try { ls.setItem(PROGRESS_KEY, JSON.stringify(all)); ls.removeItem(LEGACY_PROGRESS); } catch (_) { /* full or blocked */ }
        }
        Object.keys(all).forEach(id => { if (all[id] && typeof all[id] === 'object') all[id].id = id; });
        return all;
    }
    function writeProgress(all) {
        const ls = progressStore();
        if (ls) { try { ls.setItem(PROGRESS_KEY, JSON.stringify(all)); } catch (_) { /* full or blocked */ } }
    }

    const progress = {
        key: PROGRESS_KEY,
        /**
         * Merge a patch into a record. score keeps the best value; completed never reverts.
         * @param {string} id
         * @param {{completed?:boolean, score?:number, attempts?:number}} patch
         */
        update(id, patch) {
            patch = patch || {};
            const all = readProgress();
            const prev = all[id] || { id, completed: false, score: null, attempts: 0, ts: 0 };
            const next = Object.assign({}, prev, patch, { id, ts: Date.now() });
            const s = typeof patch.score === 'number' && isFinite(patch.score) ? patch.score : null;
            next.score = typeof prev.score === 'number' ? (s === null ? prev.score : Math.max(prev.score, s)) : s;
            next.completed = Boolean(prev.completed || patch.completed);
            next.attempts = Math.max(0, Number(next.attempts) || 0);
            all[id] = next;
            writeProgress(all);
            try { window.dispatchEvent(new CustomEvent('chemverse:progress', { detail: next })); } catch (_) { /* old browsers */ }
            return next;
        },
        /**
         * Record a completion (e.g. a tool challenge). Keeps the best score.
         * @param {string} id     e.g. 'kinetics/mystery-order' or an investigation id
         * @param {number} [score] 0–1
         */
        record(id, score) {
            const prev = readProgress()[id];
            return progress.update(id, { completed: true, score, attempts: Math.max(1, prev ? prev.attempts || 0 : 0) });
        },
        /** @param {string} id @returns {{id, completed, score, attempts, ts}|null} */
        get(id) { return readProgress()[id] || null; },
        /** All records, newest first. @param {string} [prefix] only ids starting with this */
        all(prefix) {
            return Object.values(readProgress())
                .filter(e => e && (!prefix || e.id.startsWith(prefix)))
                .sort((a, b) => b.ts - a.ts);
        },
        /** The raw { id: record } map. */
        map() { return readProgress(); },
        /** @param {string} [id] clear one record, or everything */
        clear(id) {
            if (!id) { const ls = progressStore(); if (ls) { ls.removeItem(PROGRESS_KEY); ls.removeItem(LEGACY_PROGRESS); } return; }
            const all = readProgress();
            delete all[id];
            writeProgress(all);
        },
    };

    // ─────────────────────────── notebook ───────────────────────────
    // Lab notebook entries in localStorage['chemverse.notebook'] (newest first):
    //   { id, tool, title, url, data: {key: number|string|boolean|null}, image: dataURL|null, notes, ts }
    // Capped by count and by stored size; images go first when space runs out.

    const NOTEBOOK_KEY = 'chemverse.notebook';
    const NOTEBOOK_MAX_ENTRIES = 200;
    const NOTEBOOK_MAX_BYTES = 2 * 1024 * 1024;     // of the 5 MB most browsers allow per origin
    const NOTEBOOK_MAX_IMAGE = 120 * 1024;           // characters of data URL per thumbnail

    function readNotebook() {
        const ls = progressStore();
        if (!ls) return [];
        try {
            const list = JSON.parse(ls.getItem(NOTEBOOK_KEY) || '[]');
            return Array.isArray(list) ? list.filter(e => e && typeof e === 'object' && e.id) : [];
        } catch (_) { return []; }
    }

    /** Keep only small, plain values (the snapshot of a tool's readouts). */
    function cleanData(data, depth) {
        depth = depth || 0;
        if (data === null || data === undefined) return null;
        if (typeof data === 'number') return isFinite(data) ? +data.toPrecision(8) : null;
        if (typeof data === 'string') return data.slice(0, 500);
        if (typeof data === 'boolean') return data;
        if (depth > 2 || typeof data !== 'object') return null;
        if (Array.isArray(data)) return data.slice(0, 50).map(v => cleanData(v, depth + 1));
        const out = {};
        Object.keys(data).slice(0, 60).forEach(k => {
            if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
            const v = cleanData(data[k], depth + 1);
            if (v !== null && v !== undefined && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)) out[k] = v;
        });
        return out;
    }

    function cleanEntry(e) {
        const image = typeof e.image === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(e.image) && e.image.length <= NOTEBOOK_MAX_IMAGE ? e.image : null;
        const url = typeof e.url === 'string' && !/^\s*(javascript|data|vbscript):/i.test(e.url) ? e.url.slice(0, 2000) : '';
        return {
            id: String(e.id || ('n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7))).slice(0, 40),
            tool: String(e.tool || 'unknown').slice(0, 40),
            title: String(e.title || e.tool || 'Untitled').slice(0, 200),
            url,
            data: cleanData(e.data) || {},
            image,
            notes: String(e.notes || '').slice(0, 5000),
            ts: typeof e.ts === 'number' && isFinite(e.ts) ? e.ts : Date.now(),
        };
    }

    /** Write the list, trimming to the caps. Returns the list actually stored. */
    function writeNotebook(list) {
        list = list.slice(0, NOTEBOOK_MAX_ENTRIES);
        const size = () => JSON.stringify(list).length;
        // Over budget: drop thumbnails from the oldest entries, then the oldest entries.
        for (let i = list.length - 1; i >= 0 && size() > NOTEBOOK_MAX_BYTES; i--) if (list[i].image) list[i] = Object.assign({}, list[i], { image: null });
        while (list.length > 1 && size() > NOTEBOOK_MAX_BYTES) list.pop();
        const ls = progressStore();
        if (!ls) return list;
        for (;;) {
            try { ls.setItem(NOTEBOOK_KEY, JSON.stringify(list)); return list; } catch (_) {
                const withImage = list.map((e, i) => (e.image ? i : -1)).filter(i => i >= 0).pop();
                if (withImage !== undefined) list[withImage] = Object.assign({}, list[withImage], { image: null });
                else if (list.length > 1) list.pop();
                else return list;
            }
        }
    }

    function currentTool() {
        const p = location.pathname.split('/').pop().replace(/\.html$/, '');
        return p || 'index';
    }

    /** Small JPEG thumbnail of the page's main canvas, or null. */
    function canvasThumbnail(maxW) {
        maxW = maxW || 320;
        const canvases = Array.from(document.querySelectorAll('main canvas, .stage canvas, canvas'))
            .filter(c => c.width > 40 && c.height > 40 && c.offsetParent !== null);
        canvases.sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
        for (const src of canvases) {
            try {
                const scale = Math.min(1, maxW / src.width);
                const t = document.createElement('canvas');
                t.width = Math.max(1, Math.round(src.width * scale));
                t.height = Math.max(1, Math.round(src.height * scale));
                const ctx = t.getContext('2d');
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, t.width, t.height);
                ctx.drawImage(src, 0, 0, t.width, t.height);
                const px = ctx.getImageData(0, 0, t.width, t.height).data;
                let ink = 0;
                for (let i = 0; i < px.length; i += 16) if (px[i] < 245 || px[i + 1] < 245 || px[i + 2] < 245) ink++;
                if (ink < 4) continue;                        // blank (e.g. a WebGL buffer already cleared)
                const url = t.toDataURL('image/jpeg', 0.72);
                if (url.length <= NOTEBOOK_MAX_IMAGE) return url;
                return t.toDataURL('image/jpeg', 0.45).length <= NOTEBOOK_MAX_IMAGE ? t.toDataURL('image/jpeg', 0.45) : null;
            } catch (_) { /* tainted or unsupported */ }
        }
        return null;
    }

    const notebook = {
        key: NOTEBOOK_KEY,
        maxEntries: NOTEBOOK_MAX_ENTRIES,
        maxBytes: NOTEBOOK_MAX_BYTES,
        /**
         * Save an entry. Any tool may call this.
         * @param {{tool:string, title:string, data?:object, url?:string, image?:string, notes?:string}} entry
         * @returns {object} the stored entry (image may be dropped to fit)
         */
        add(entry) {
            const e = cleanEntry(Object.assign({}, entry, { id: null, ts: Date.now() }));
            const stored = writeNotebook([e, ...readNotebook()]);
            return stored.find(x => x.id === e.id) || null;
        },
        /** Entries, newest first. */
        list() { return readNotebook(); },
        get(id) { return readNotebook().find(e => e.id === id) || null; },
        /** Change notes or title. */
        update(id, patch) {
            const list = readNotebook();
            const i = list.findIndex(e => e.id === id);
            if (i < 0) return null;
            const p = {};
            if (patch && typeof patch.notes === 'string') p.notes = patch.notes;
            if (patch && typeof patch.title === 'string') p.title = patch.title;
            list[i] = cleanEntry(Object.assign({}, list[i], p));
            writeNotebook(list);
            return list[i];
        },
        remove(id) { writeNotebook(readNotebook().filter(e => e.id !== id)); },
        clear() { const ls = progressStore(); if (ls) ls.removeItem(NOTEBOOK_KEY); },
        /** Everything as a JSON string ({ format, exported, entries }). */
        exportJSON() {
            return JSON.stringify({ format: 'chemverse-notebook', version: 1, exported: new Date().toISOString(), entries: readNotebook() }, null, 2);
        },
        /**
         * Merge entries from exportJSON() output (string or object, or a bare array).
         * Entries with an id that already exists are skipped. Returns the number added.
         */
        importJSON(input) {
            const obj = typeof input === 'string' ? JSON.parse(input) : input;
            const incoming = Array.isArray(obj) ? obj : obj && Array.isArray(obj.entries) ? obj.entries : null;
            if (!incoming) throw new Error('Not a ChemVerse notebook file');
            const list = readNotebook();
            const ids = new Set(list.map(e => e.id));
            let added = 0;
            incoming.forEach(raw => {
                if (!raw || typeof raw !== 'object') return;
                const e = cleanEntry(raw);
                if (ids.has(e.id)) return;
                ids.add(e.id); list.push(e); added++;
            });
            list.sort((a, b) => b.ts - a.ts);
            writeNotebook(list);
            return added;
        },
        /** Plain Markdown of every entry (no images). */
        toMarkdown(entries) {
            const md = s => String(s).replace(/([\\`*_[\]<>#|])/g, '\\$1');
            const out = ['# ChemVerse lab notebook', '', `Exported ${new Date().toISOString().slice(0, 10)}`, ''];
            (entries || readNotebook()).forEach(e => {
                out.push(`## ${md(e.title)}`, '', `- Tool: ${md(e.tool)}`, `- Saved: ${new Date(e.ts).toISOString().replace('T', ' ').slice(0, 16)} UTC`);
                if (e.url) out.push(`- Link: <${e.url.replace(/[<>\s]/g, encodeURIComponent)}>`);
                const keys = Object.keys(e.data || {});
                if (keys.length) {
                    out.push('', '| Quantity | Value |', '|---|---|');
                    keys.forEach(k => out.push(`| ${md(k)} | ${md(typeof e.data[k] === 'object' ? JSON.stringify(e.data[k]) : e.data[k])} |`));
                }
                if (e.notes) out.push('', ...e.notes.split('\n').map(l => '> ' + md(l)));
                out.push('');
            });
            return out.join('\n');
        },
        /**
         * Snapshot of the current page: URL state, a canvas thumbnail and, when the tool
         * exposes window.ChemVerseHost, its readouts (host.get() with no name).
         */
        snapshot(extra) {
            let data = {};
            const host = window.ChemVerseHost;
            if (host && typeof host.get === 'function') {
                try { const d = host.get(); if (d && typeof d === 'object') data = d; } catch (_) { /* tool adapter */ }
            }
            const title = (document.title || '').replace(/^ChemVerse\s*[—-]\s*/, '') || currentTool();
            return Object.assign({
                tool: (host && host.tool) || currentTool(),
                title,
                url: location.pathname.split('/').pop() + location.search + location.hash,
                data,
                image: canvasThumbnail(),
            }, extra || {});
        },
        /** snapshot() then add(). */
        saveCurrent(extra) { return notebook.add(notebook.snapshot(extra)); },
    };

    // ─────────────────────────── investigations ───────────────────────────

    /**
     * Mount the guided investigation named by ?investigation= (no-op without it).
     * Loads investigate.css/js on demand, then calls ChemInvestigate.fromURL(opts).
     * @param {{host?:object, container?:(string|Element), exitHref?:string}} [opts]
     * @returns {Promise<object|null>} the controller, or null
     */
    function investigate(opts) {
        if (!new URLSearchParams(location.search).get('investigation')) return Promise.resolve(null);
        opts = Object.assign({}, opts);
        if (!opts.host && window.ChemVerseHost) opts.host = window.ChemVerseHost;
        loadStyle('investigate.css');
        const ready = window.ChemInvestigate ? Promise.resolve() : loadScript('investigate.js');
        return ready.then(() => window.ChemInvestigate.fromURL(opts)).then(ctrl => {
            if (ctrl) document.body.classList.add('in-investigation');
            return ctrl;
        }).catch(err => { console.warn('[ChemVerse] investigation', err); return null; });
    }

    // ─────────────────────────── loaders ───────────────────────────

    const scriptLoads = new Map();
    /**
     * Load a same-origin classic script once (memoised by src). Resolves at once when the
     * page already has a <script src> for it that has run.
     * @param {string} src  e.g. 'pdf-lite.js'
     * @returns {Promise<void>}
     */
    function loadScript(src) {
        if (scriptLoads.has(src)) return scriptLoads.get(src);
        const p = new Promise((resolve, reject) => {
            const existing = Array.from(document.scripts).find(el => el.getAttribute('src') === src);
            if (existing && existing.dataset.cvLoaded !== 'pending') { resolve(); return; }
            const el = document.createElement('script');
            el.src = src;
            el.dataset.cvLoaded = 'pending';
            el.onload = () => { el.dataset.cvLoaded = 'done'; resolve(); };
            el.onerror = () => { scriptLoads.delete(src); reject(new Error(src + ' not available')); };
            document.head.appendChild(el);
        });
        scriptLoads.set(src, p);
        return p;
    }
    /** Add a stylesheet <link> once. */
    function loadStyle(href) {
        if (document.querySelector(`link[rel="stylesheet"][href="${href}"]`)) return;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        document.head.appendChild(link);
    }

    // ─────────────────────────── curriculum ───────────────────────────
    // curriculum.json maps every tool and investigation to NGSS / AP / IB / GCSE. Tool pages
    // get a strip with their tags and progress badges (investigations completed, quiz
    // passed); the landing page's tool tiles get the same. The file is precached by sw.js.

    const FRAMEWORK_ORDER = ['NGSS', 'AP', 'IB', 'GCSE'];
    let curriculumData = null;
    const curriculum = {
        url: 'curriculum.json',
        frameworks: FRAMEWORK_ORDER,
        /** @returns {Promise<object>} the parsed curriculum.json (cached) */
        load() {
            if (!curriculumData) {
                curriculumData = fetch(curriculum.url).then(r => {
                    if (!r.ok) throw new Error('curriculum.json ' + r.status);
                    return r.json();
                });
                curriculumData.catch(() => { curriculumData = null; });
            }
            return curriculumData;
        },
        /** Short display label for a tag: "HS-PS1-7", "AP Unit 4", "IB R2.1", "GCSE Energy changes". */
        label(fw, tag) { return fw === 'NGSS' ? tag : `${fw} ${tag}`; },
        /**
         * Progress for a tool: investigations completed and the Model & sources quiz.
         * @param {object} data curriculum.json  @param {string} tool
         */
        progressFor(data, tool) {
            const t = data && data.tools && data.tools[tool];
            if (!t) return null;
            const ids = t.investigations || [];
            const done = ids.filter(id => { const p = progress.get(id); return p && p.completed; }).length;
            const q = progress.get('quiz/' + tool);
            return {
                investigations: ids.length, completed: done,
                quiz: q ? (q.completed ? 'passed' : 'tried') : 'none',
                quizScore: q && typeof q.score === 'number' ? q.score : null,
            };
        },
        /** Text of the badges, e.g. ["1 of 2 investigations done", "Quiz passed"]. */
        badges(p) {
            if (!p) return [];
            const out = [];
            if (p.investigations) out.push(`${p.completed} of ${p.investigations} ${p.investigations === 1 ? 'investigation' : 'investigations'} done`);
            out.push(p.quiz === 'passed' ? 'Quiz passed' : p.quiz === 'tried' ? `Quiz ${Math.round((p.quizScore || 0) * 100)} %, not passed yet` : 'Quiz not taken');
            return out;
        },
        /** Inject (or refresh) the curriculum and progress strip on a tool page. */
        strip(tool) {
            tool = tool || currentTool();
            return curriculum.load().then(data => {
                const t = data.tools && data.tools[tool];
                if (!t) return null;
                loadStyle('curriculum.css');
                let el = document.querySelector('.cv-strip');
                if (!el) {
                    el = document.createElement('aside');
                    el.className = 'cv-strip';
                    el.setAttribute('aria-label', 'Curriculum and your progress');
                    const nav = document.querySelector('.top-nav');
                    if (nav && nav.parentNode === document.body) nav.after(el);
                    else document.body.insertBefore(el, (document.querySelector('main') || document.body.firstChild));
                }
                const render = () => {
                    const p = curriculum.progressFor(data, tool);
                    const tags = FRAMEWORK_ORDER.flatMap(fw => ((t.curriculum || {})[fw] || []).map(tag => {
                        const desc = (((data.frameworks || {})[fw] || {}).tags || {})[tag];
                        return `<li class="cv-tag cv-tag-${fw.toLowerCase()}"><a href="learn.html?tag=${encodeURIComponent(fw + ':' + tag)}"${desc ? ` title="${esc(desc)}"` : ''}>${esc(curriculum.label(fw, tag))}</a></li>`;
                    })).join('');
                    const b = curriculum.badges(p);
                    const quizLink = document.querySelector('[data-quiz="quiz/' + tool + '"]') ? '#cv-quiz' : null;
                    el.innerHTML =
                        `<ul class="cv-tags" aria-label="Curriculum tags">${tags}</ul>` +
                        `<ul class="cv-badges" aria-label="Your progress">` +
                        (p.investigations ? `<li class="cv-badge${p.completed === p.investigations ? ' is-done' : ''}" data-badge="investigations"><a href="learn.html?tool=${encodeURIComponent(tool)}">${esc(b[0])}</a></li>` : '') +
                        `<li class="cv-badge${p.quiz === 'passed' ? ' is-done' : ''}" data-badge="quiz">${quizLink ? `<a href="${quizLink}">${esc(b[b.length - 1])}</a>` : esc(b[b.length - 1])}</li>` +
                        `</ul>`;
                };
                render();
                if (!el.dataset.bound) {
                    el.dataset.bound = '1';
                    window.addEventListener('chemverse:progress', render);
                    window.addEventListener('storage', ev => { if (ev.key === PROGRESS_KEY) render(); });
                    document.addEventListener('chemverse:quiz-ready', render);
                }
                return el;
            }).catch(err => { console.warn('[ChemVerse] curriculum', err); return null; });
        },
        /** Add tags and progress badges to the landing page's tool tiles (.tile[href]). */
        decorateTiles(root) {
            const tiles = Array.from((root || document).querySelectorAll('a.tile[href$=".html"]'));
            if (!tiles.length) return Promise.resolve(0);
            return curriculum.load().then(data => {
                let n = 0;
                tiles.forEach(tile => {
                    const tool = tile.getAttribute('href').replace(/\.html$/, '');
                    const t = data.tools && data.tools[tool];
                    const cap = tile.querySelector('figcaption');
                    if (!t || !cap) return;
                    cap.querySelectorAll('.tile-curriculum, .tile-progress').forEach(x => x.remove());
                    const tags = document.createElement('span');
                    tags.className = 'tile-curriculum';
                    tags.textContent = FRAMEWORK_ORDER.filter(fw => fw !== 'GCSE')
                        .map(fw => ((t.curriculum || {})[fw] || []).map(tag => curriculum.label(fw, tag)).join(', '))
                        .filter(Boolean).join(' · ');
                    cap.append(tags);
                    const p = curriculum.progressFor(data, tool);
                    if (p && (p.completed || p.quiz !== 'none')) {
                        const badge = document.createElement('span');
                        badge.className = 'tile-progress';
                        badge.textContent = curriculum.badges(p).filter(x => !/not taken/.test(x)).join(' · ');
                        cap.append(badge);
                    }
                    n++;
                });
                return n;
            }).catch(err => { console.warn('[ChemVerse] curriculum', err); return 0; });
        },
    };

    /** The 19 tool pages (the pages with a "Model & sources" panel and a quiz). */
    const TOOL_PAGES = TOOLS.filter(t => !['index', 'learn', 'glossary', 'notebook'].includes(t));

    function pageInit() {
        const page = currentTool();
        if (page === 'index' && document.querySelector('a.tile')) {
            curriculum.decorateTiles();
            window.addEventListener('pageshow', ev => { if (ev.persisted) curriculum.decorateTiles(); });
            return;
        }
        if (!TOOL_PAGES.includes(page)) return;
        // Quizzes live in model-sources.js; load it on pages whose script list lacks it.
        if (!window.ChemModelSources) loadScript('model-sources.js').catch(err => console.warn('[ChemVerse]', err));
        curriculum.strip(page);
    }

    // ─────────────────────────── fmt ───────────────────────────

    const SUP = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
    const nfCache = new Map();
    function nf(sig, trim) {
        const key = sig + (trim ? 't' : '');
        if (!nfCache.has(key)) {
            nfCache.set(key, new Intl.NumberFormat('en-US', {
                minimumSignificantDigits: trim ? 1 : sig,
                maximumSignificantDigits: sig,
            }));
        }
        return nfCache.get(key);
    }

    const fmt = {
        /**
         * Format to `sig` significant figures. Values below 1e-3 or at/above 1e6 use
         * scientific notation ("1.8 × 10⁻⁵"), so a small value never shows as "0.000".
         * @param {number} x
         * @param {number} [sig=3]
         * @param {{trim?: boolean, sci?: 'unicode'|'e'|'never'}} [opts]
         *   trim: drop trailing zeros; sci: 'unicode' (default) "× 10ⁿ", 'e' "1.8e-5", 'never'
         * @returns {string}  "—" for non-finite input
         */
        num(x, sig, opts) {
            sig = Math.max(1, Math.min(21, sig || 3));
            opts = opts || {};
            if (typeof x !== 'number' || !isFinite(x)) return '—';
            if (x === 0) return '0';
            const a = Math.abs(x);
            if (opts.sci !== 'never' && (a < 1e-3 || a >= 1e6)) {
                let exp = Math.floor(Math.log10(a));
                let mant = x / Math.pow(10, exp);
                if (+Math.abs(mant).toPrecision(sig) >= 10) { exp += 1; mant /= 10; }
                const m = nf(sig, opts.trim).format(mant);
                if (opts.sci === 'e') return m + 'e' + exp;
                return m + ' × 10' + String(exp).replace(/[-0-9]/g, c => SUP[c]);
            }
            return nf(sig, opts.trim).format(x);
        },
        /**
         * Concentration in mol/L with units, e.g. "0.100 M", "2.50 × 10⁻⁵ M".
         * @param {number} M
         * @param {number} [sig=3]
         * @returns {string}
         */
        conc(M, sig) {
            if (typeof M !== 'number' || !isFinite(M)) return '—';
            return fmt.num(M, sig || 3) + ' M';
        },
    };

    // ─────────────────────────── shortcuts ───────────────────────────

    const shortcutList = [];
    let shortcutsBound = false, dialog = null;

    function isTyping(t) {
        if (!t || !t.tagName) return false;
        const tag = t.tagName;
        if (t.isContentEditable) return true;
        if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (tag === 'INPUT') return !['checkbox', 'radio', 'range', 'button', 'submit', 'reset'].includes(t.type);
        return false;
    }

    function openShortcutDialog() {
        if (!dialog) {
            dialog = document.createElement('dialog');
            dialog.className = 'cv-shortcuts';
            dialog.setAttribute('aria-labelledby', 'cv-shortcuts-title');
            document.body.appendChild(dialog);
        }
        const rows = shortcutList.map(s => '<dt><kbd>' + esc(s.label) + '</kbd></dt><dd>' + esc(s.desc) + '</dd>').join('');
        dialog.innerHTML = '<h2 id="cv-shortcuts-title">Keyboard shortcuts</h2><dl>' + rows +
            '<dt><kbd>?</kbd></dt><dd>Show this list</dd><dt><kbd>Esc</kbd></dt><dd>Close</dd></dl>' +
            '<form method="dialog"><button class="btn btn-quiet" type="submit">Close</button></form>';
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
    }

    function onShortcutKey(e) {
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
        if (e.key === '?') { e.preventDefault(); openShortcutDialog(); return; }
        if (dialog && dialog.open) return;
        const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        const hit = shortcutList.find(s => s.match === k && (s.shift === null || s.shift === e.shiftKey));
        if (hit) { e.preventDefault(); hit.fn(e); }
    }

    const shortcuts = {
        /**
         * Register a page keyboard shortcut (ignored while typing in a field or with Ctrl/Cmd/Alt).
         * Pressing "?" opens a dialog listing every registered shortcut.
         * @param {string} key   KeyboardEvent.key, e.g. 'r', 'ArrowLeft', ' ', '+'; prefix 'Shift+' to require Shift
         * @param {string} desc  shown in the "?" dialog
         * @param {(e: KeyboardEvent) => void} fn
         * @returns {() => void} unregister
         */
        register(key, desc, fn) {
            let shift = null, k = String(key);
            if (/^shift\+/i.test(k)) { shift = true; k = k.slice(6); }
            const match = k.length === 1 ? k.toLowerCase() : k;
            const label = (shift ? 'Shift+' : '') + (k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k.replace(/^Arrow/, '') );
            const entry = { match, shift, label, desc, fn };
            shortcutList.push(entry);
            if (!shortcutsBound) { document.addEventListener('keydown', onShortcutKey); shortcutsBound = true; }
            return () => { const i = shortcutList.indexOf(entry); if (i >= 0) shortcutList.splice(i, 1); };
        },
        /** @returns {Array<{label:string, desc:string}>} */
        list() { return shortcutList.map(s => ({ label: s.label, desc: s.desc })); },
        /** Open the "?" dialog. */
        show: openShortcutDialog,
    };

    // ─────────────────────────── service worker ───────────────────────────

    function registerServiceWorker() {
        if (!('serviceWorker' in navigator)) return;
        const secure = location.protocol === 'https:' || location.hostname === 'localhost';
        if (!secure || prefs.get('noServiceWorker', false) === true) return;
        navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
    }

    // ─────────────────────────── export ───────────────────────────

    const ChemVerse = {
        version: '1.0.0',
        canvas: { setup, loop, a11y },
        palette,
        chart: { axes, line, placeholder, ticks: niceTicks },
        state,
        prefs,
        links,
        progress,
        investigate,
        curriculum,
        loadScript,
        loadStyle,
        notebook,
        fmt,
        esc,
        shortcuts,
    };
    // Lazy data getters over the existing globals (kept as they are).
    [['elements', 'ALL_ELEMENTS'], ['elementsByZ', 'ELEMENTS_BY_Z'], ['reactions', 'PRESET_REACTIONS'],
    ['srp', 'STANDARD_REDUCTION_POTENTIALS'], ['records', 'MOLECULE_RECORDS'], ['core', 'ChemCore'],
    ['explain', 'ChemExplain']].forEach(([prop, global]) => {
        Object.defineProperty(ChemVerse, prop, { get: () => lookup(global), enumerable: true });
    });

    window.ChemVerse = ChemVerse;

    applyMotionAttr();
    // After every page script (incl. nav.js's DOMContentLoaded work) has run.
    const afterReady = () => setTimeout(pageInit, 0);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', afterReady);
    else afterReady();
    if (document.readyState === 'complete') registerServiceWorker();
    else window.addEventListener('load', registerServiceWorker);
})();

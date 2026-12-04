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
//  ChemVerse.progress   completed investigations
//  ChemVerse.fmt        number and concentration formatting
//  ChemVerse.esc        HTML escaping
//  ChemVerse.shortcuts  keyboard shortcuts + "?" help dialog
//  Data getters (elements, reactions, srp, records, core, explain) resolve
//  lazily to the globals defined by shared.js, molecule-records.js,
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

    const TOOLS = ['index', 'periodic-table', 'viewer', 'spectroscopy', 'organic', 'mol3d', 'reaction-lab',
        'titration', 'electrochem', 'mechanisms', 'crystal'];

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

    const progress = {
        /**
         * Record a completed investigation. Keeps the best score and latest time.
         * @param {string} id     e.g. 'titration/buffer-1'
         * @param {number} [score] 0–1 (or any number)
         * @returns {{id:string, score:(number|null), best:(number|null), ts:number}}
         */
        record(id, score) {
            const all = prefs.get('progress', {}) || {};
            const prev = all[id];
            const s = typeof score === 'number' && isFinite(score) ? score : null;
            const best = prev && typeof prev.best === 'number' ? (s === null ? prev.best : Math.max(prev.best, s)) : s;
            const entry = { id, score: s, best, ts: Date.now() };
            all[id] = entry;
            prefs.set('progress', all);
            return entry;
        },
        /** @param {string} id */
        get(id) { return (prefs.get('progress', {}) || {})[id] || null; },
        /** @param {string} [prefix] only ids starting with this, e.g. 'titration/' */
        all(prefix) {
            return Object.values(prefs.get('progress', {}) || {})
                .filter(e => !prefix || e.id.startsWith(prefix))
                .sort((a, b) => b.ts - a.ts);
        },
        /** @param {string} [id] clear one record, or everything */
        clear(id) {
            if (!id) return prefs.remove('progress');
            const all = prefs.get('progress', {}) || {};
            delete all[id];
            return prefs.set('progress', all);
        },
    };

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
    if (document.readyState === 'complete') registerServiceWorker();
    else window.addEventListener('load', registerServiceWorker);
})();

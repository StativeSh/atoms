// ═══════════════════════════════════════════════════════════════
//  ChemVerse — investigate.js
//  Data-driven guided investigations (see docs/INVESTIGATIONS.md).
//
//  ChemInvestigate.mount(container, def, { seed, host, teacher })
//  ChemInvestigate.fromURL({ container, host })      ?investigation=id&seed=N&teacher=1
//  ChemInvestigate.load(id) / list()                 investigations/*.json
//  ChemInvestigate.expr.parse / evaluate             safe expression evaluator
//  ChemInvestigate.rollParams(def, seed)             seeded parameters
//  ChemInvestigate.checkNumber(value, expected, tol) tolerance check
//  ChemInvestigate.validate(def)                     schema check → [errors]
//
//  Classic script, no dependencies. Touches the DOM only inside mount().
//  Never uses eval/Function and never writes data with innerHTML.
// ═══════════════════════════════════════════════════════════════
const ChemInvestigate = (function () {
    'use strict';

    const PROGRESS_KEY = 'chemverse.progress';
    const BASE = 'investigations/';

    // ─────────────────────────── expression evaluator ───────────────────────────
    //  Grammar (lowest → highest precedence):
    //    ternary  a ? b : c
    //    ||  &&  == !=  < <= > >=  + -  * / %  unary - + !  ^ / ** (right assoc)
    //    postfix  x[i]      primary  number 'string' name name(args) (expr) [list]
    //  Names may be dotted (host.pH, rx.MA). Only own properties are read.

    const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);
    const MAX_SOURCE = 2000, MAX_DEPTH = 64;

    const CONSTANTS = Object.freeze({
        PI: Math.PI, NA: 6.02214076e23, R: 8.314462618, F: 96485.33212, Kw: 1e-14,
        true: true, false: false, null: null,
    });

    function toNum(v) {
        if (typeof v === 'number') return v;
        if (typeof v === 'boolean') return v ? 1 : 0;
        if (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))) return Number(v);
        return NaN;
    }

    function looseEq(a, b) {
        if (Array.isArray(a) && Array.isArray(b)) return sameSet(a, b);
        if (typeof a === typeof b) return a === b;
        const na = toNum(a), nb = toNum(b);
        if (!isNaN(na) && !isNaN(nb) && (typeof a !== 'boolean' && typeof b !== 'boolean')) return na === nb;
        return false;
    }

    function sameSet(a, b) {
        if (!Array.isArray(a) || !Array.isArray(b)) return false;
        const sa = new Set(a.map(String)), sb = new Set(b.map(String));
        if (sa.size !== sb.size) return false;
        for (const x of sa) if (!sb.has(x)) return false;
        return true;
    }

    function sig(x, n) {
        x = toNum(x); n = Math.max(1, Math.min(15, Math.round(toNum(n) || 3)));
        if (!isFinite(x) || x === 0) return x;
        return Number(x.toPrecision(n));
    }

    function safeKey(k) {
        if (typeof k === 'number') return k;
        const s = String(k);
        if (FORBIDDEN.has(s)) throw new Error(`Forbidden property "${s}"`);
        return s;
    }

    function member(obj, key) {
        key = safeKey(key);
        if (obj === null || obj === undefined) return undefined;
        if (Array.isArray(obj) || typeof obj === 'string') {
            if (key === 'length') return obj.length;
            const i = toNum(key);
            return Number.isInteger(i) && i >= 0 && i < obj.length ? obj[i] : undefined;
        }
        if (typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
        return undefined;
    }

    const FUNCTIONS = Object.freeze({
        abs: Math.abs, sqrt: Math.sqrt, exp: Math.exp, floor: Math.floor, ceil: Math.ceil,
        ln: Math.log, log: Math.log10, log10: Math.log10, sin: Math.sin, cos: Math.cos,
        pow: (a, b) => Math.pow(a, b),
        min: (...a) => Math.min(...a.flat()),
        max: (...a) => Math.max(...a.flat()),
        round: (x, n) => { const f = Math.pow(10, toNum(n) || 0); return Math.round(toNum(x) * f) / f; },
        sig,
        num: toNum,
        str: x => String(x),
        get: (o, k) => member(o, k),
        len: a => (Array.isArray(a) || typeof a === 'string') ? a.length : 0,
        includes: (a, x) => Array.isArray(a) && a.some(v => looseEq(v, x)),
        sameSet,
        within: (a, b, tol) => Math.abs(toNum(a) - toNum(b)) <= toNum(tol),
        withinRel: (a, b, rel) => Math.abs(toNum(a) - toNum(b)) <= Math.abs(toNum(rel) * toNum(b)),
        argmax: (arr, keys) => {
            if (!Array.isArray(arr) || !arr.length) return undefined;
            let best = 0;
            arr.forEach((v, i) => { if (toNum(v) > toNum(arr[best])) best = i; });
            return Array.isArray(keys) ? keys[best] : best;
        },
        argmin: (arr, keys) => {
            if (!Array.isArray(arr) || !arr.length) return undefined;
            let best = 0;
            arr.forEach((v, i) => { if (toNum(v) < toNum(arr[best])) best = i; });
            return Array.isArray(keys) ? keys[best] : best;
        },
    });

    const TWO_CHAR = ['<=', '>=', '==', '!=', '&&', '||', '**'];
    const ONE_CHAR = '+-*/%^<>!?:(),[]';

    function tokenize(src) {
        if (typeof src !== 'string') throw new TypeError('Expression must be a string');
        if (src.length > MAX_SOURCE) throw new SyntaxError('Expression too long');
        const out = [];
        let i = 0;
        while (i < src.length) {
            const c = src[i];
            if (/\s/.test(c)) { i++; continue; }
            const rest = src.slice(i);
            let m;
            if ((m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest))) {
                out.push({ t: 'num', v: parseFloat(m[0]), p: i }); i += m[0].length; continue;
            }
            if ((m = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/.exec(rest))) {
                out.push({ t: 'id', v: m[0], p: i }); i += m[0].length; continue;
            }
            if (c === "'" || c === '"') {
                let j = i + 1, s = '';
                while (j < src.length && src[j] !== c) {
                    if (src[j] === '\\' && j + 1 < src.length) { s += src[j + 1]; j += 2; } else s += src[j++];
                }
                if (j >= src.length) throw new SyntaxError(`Unterminated string at ${i}`);
                out.push({ t: 'str', v: s, p: i }); i = j + 1; continue;
            }
            const two = src.substr(i, 2);
            if (TWO_CHAR.includes(two)) { out.push({ t: 'op', v: two, p: i }); i += 2; continue; }
            if (ONE_CHAR.includes(c)) { out.push({ t: 'op', v: c, p: i }); i++; continue; }
            throw new SyntaxError(`Unexpected character "${c}" at ${i}`);
        }
        return out;
    }

    function parse(src) {
        const toks = tokenize(src);
        let pos = 0, depth = 0;
        const peek = () => toks[pos];
        const isOp = v => toks[pos] && toks[pos].t === 'op' && toks[pos].v === v;
        const expect = v => {
            if (!isOp(v)) throw new SyntaxError(`Expected "${v}" ${toks[pos] ? 'at ' + toks[pos].p : 'at end'} in: ${src}`);
            pos++;
        };
        const enter = () => { if (++depth > MAX_DEPTH) throw new SyntaxError('Expression nested too deeply'); };

        function ternary() {
            enter();
            const c = binary(0);
            let node = c;
            if (isOp('?')) {
                pos++;
                const a = ternary();
                expect(':');
                const b = ternary();
                node = { k: 'tern', c, a, b };
            }
            depth--;
            return node;
        }
        const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']];
        function binary(level) {
            if (level >= LEVELS.length) return unary();
            let a = binary(level + 1);
            while (toks[pos] && toks[pos].t === 'op' && LEVELS[level].includes(toks[pos].v)) {
                const op = toks[pos++].v;
                a = { k: 'bin', op, a, b: binary(level + 1) };
            }
            return a;
        }
        function unary() {
            if (isOp('-') || isOp('+') || isOp('!')) {
                enter();
                const op = toks[pos++].v;
                const node = { k: 'un', op, a: unary() };
                depth--;
                return node;
            }
            return power();
        }
        function power() {
            const base = postfix();
            if (isOp('^') || isOp('**')) { pos++; return { k: 'bin', op: '^', a: base, b: unary() }; }
            return base;
        }
        function postfix() {
            let node = primary();
            while (isOp('[')) { pos++; const i = ternary(); expect(']'); node = { k: 'idx', o: node, i }; }
            return node;
        }
        function list(close) {
            const items = [];
            if (!isOp(close)) {
                items.push(ternary());
                while (isOp(',')) { pos++; items.push(ternary()); }
            }
            expect(close);
            return items;
        }
        function primary() {
            const t = peek();
            if (!t) throw new SyntaxError(`Unexpected end of expression: ${src}`);
            if (t.t === 'num') { pos++; return { k: 'num', v: t.v }; }
            if (t.t === 'str') { pos++; return { k: 'str', v: t.v }; }
            if (t.t === 'id') {
                pos++;
                t.v.split('.').forEach(safeKey);
                if (isOp('(')) {
                    if (!Object.prototype.hasOwnProperty.call(FUNCTIONS, t.v)) throw new SyntaxError(`Unknown function "${t.v}"`);
                    pos++;
                    return { k: 'call', name: t.v, args: list(')') };
                }
                return { k: 'id', name: t.v };
            }
            if (isOp('(')) { pos++; const e = ternary(); expect(')'); return e; }
            if (isOp('[')) { pos++; return { k: 'arr', items: list(']') }; }
            throw new SyntaxError(`Unexpected "${t.v}" at ${t.p} in: ${src}`);
        }

        const ast = ternary();
        if (pos < toks.length) throw new SyntaxError(`Unexpected "${toks[pos].v}" at ${toks[pos].p} in: ${src}`);
        return ast;
    }

    const astCache = new Map();
    function compile(src) {
        if (typeof src === 'number') return { k: 'num', v: src };
        let ast = astCache.get(src);
        if (!ast) { ast = parse(src); if (astCache.size > 2000) astCache.clear(); astCache.set(src, ast); }
        return ast;
    }

    /**
     * Evaluate an expression.
     * @param {string|number} src
     * @param {object} [scope] plain object of names (params, answers)
     * @param {{get:function}} [host] adapter; `host.X` reads host.get('X')
     */
    function evaluate(src, scope, host) {
        const ast = compile(src);
        return evalNode(ast, scope || {}, host || null, 0);
    }

    function lookup(name, scope, host) {
        const parts = name.split('.');
        let value, i = 1;
        if (parts[0] === 'host') {
            if (parts.length < 2) throw new ReferenceError('Use host.<name>');
            value = host && typeof host.get === 'function' ? host.get(safeKey(parts[1])) : undefined;
            i = 2;
        } else if (Object.prototype.hasOwnProperty.call(scope, parts[0])) {
            value = scope[parts[0]];
        } else if (Object.prototype.hasOwnProperty.call(CONSTANTS, parts[0])) {
            value = CONSTANTS[parts[0]];
        } else {
            throw new ReferenceError(`Unknown name "${parts[0]}"`);
        }
        for (; i < parts.length; i++) value = member(value, parts[i]);
        return value;
    }

    function evalNode(n, scope, host, d) {
        if (d > MAX_DEPTH * 2) throw new RangeError('Expression too deep');
        switch (n.k) {
            case 'num': case 'str': return n.v;
            case 'id': return lookup(n.name, scope, host);
            case 'arr': return n.items.map(x => evalNode(x, scope, host, d + 1));
            case 'idx': return member(evalNode(n.o, scope, host, d + 1), evalNode(n.i, scope, host, d + 1));
            case 'call': return FUNCTIONS[n.name](...n.args.map(x => evalNode(x, scope, host, d + 1)));
            case 'tern': return evalNode(n.c, scope, host, d + 1) ? evalNode(n.a, scope, host, d + 1) : evalNode(n.b, scope, host, d + 1);
            case 'un': {
                const a = evalNode(n.a, scope, host, d + 1);
                if (n.op === '!') return !a;
                return n.op === '-' ? -toNum(a) : toNum(a);
            }
            case 'bin': {
                if (n.op === '&&') return evalNode(n.a, scope, host, d + 1) && evalNode(n.b, scope, host, d + 1);
                if (n.op === '||') return evalNode(n.a, scope, host, d + 1) || evalNode(n.b, scope, host, d + 1);
                const a = evalNode(n.a, scope, host, d + 1), b = evalNode(n.b, scope, host, d + 1);
                switch (n.op) {
                    case '==': return looseEq(a, b);
                    case '!=': return !looseEq(a, b);
                    case '+':
                        if ((typeof a === 'string' && isNaN(toNum(a))) || (typeof b === 'string' && isNaN(toNum(b)))) return String(a) + String(b);
                        return toNum(a) + toNum(b);
                    case '-': return toNum(a) - toNum(b);
                    case '*': return toNum(a) * toNum(b);
                    case '/': return toNum(a) / toNum(b);
                    case '%': return toNum(a) % toNum(b);
                    case '^': return Math.pow(toNum(a), toNum(b));
                    case '<': return toNum(a) < toNum(b);
                    case '<=': return toNum(a) <= toNum(b);
                    case '>': return toNum(a) > toNum(b);
                    case '>=': return toNum(a) >= toNum(b);
                }
            }
        }
        throw new Error('Bad expression node');
    }

    /** Dotted names an expression reads (e.g. ['host.pH', 'Ca']). */
    function refs(src) {
        const out = new Set();
        (function walk(n) {
            if (!n) return;
            if (n.k === 'id') out.add(n.name);
            ['a', 'b', 'c', 'o', 'i'].forEach(k => n[k] && walk(n[k]));
            (n.args || n.items || []).forEach(walk);
        })(compile(src));
        return [...out];
    }
    const usesHost = src => src !== undefined && src !== null && typeof src !== 'object' && refs(String(src)).some(r => r.startsWith('host.'));

    // ─────────────────────────── seeded RNG ───────────────────────────

    /** FNV-1a 32-bit hash of a string. */
    function hashSeed(str) {
        let h = 0x811c9dc5;
        str = String(str);
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
        return h >>> 0;
    }

    /** mulberry32: small, fast, deterministic PRNG returning [0, 1). */
    function makeRng(seed) {
        let a = (typeof seed === 'number' ? seed : hashSeed(seed)) >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function stepDecimals(step) {
        const s = String(step);
        if (/e-/i.test(s)) return parseInt(s.split(/e-/i)[1], 10);
        return s.includes('.') ? s.split('.')[1].length : 0;
    }

    function rollOne(spec, rng, p) {
        let v;
        if ('value' in spec) v = spec.value;
        else if (Array.isArray(spec.choices)) v = spec.choices[Math.floor(rng() * spec.choices.length)];
        else if ('expr' in spec) v = evaluate(spec.expr, p);
        else if ('min' in spec && 'max' in spec) {
            const step = spec.step || (spec.max - spec.min) / 100;
            const n = Math.round((spec.max - spec.min) / step);
            v = spec.min + step * Math.floor(rng() * (n + 1));
            v = Number(v.toFixed(stepDecimals(step)));
        } else throw new Error(`Parameter "${spec.name}" needs value, choices, expr or min/max`);
        if (typeof v === 'number' && typeof spec.decimals === 'number') v = Number(v.toFixed(spec.decimals));
        return v;
    }

    /** Deterministic parameter set for (def.id, seed). Honours def.constraints. */
    function rollParams(def, seed) {
        const rng = makeRng(hashSeed(`${def.id}#${seed}`));
        const constraints = def.constraints || [];
        for (let attempt = 0; attempt < 200; attempt++) {
            const p = {};
            for (const spec of def.params || []) p[spec.name] = rollOne(spec, rng, p);
            if (constraints.every(c => evaluate(c, p))) return p;
        }
        throw new Error(`Could not satisfy constraints for ${def.id}`);
    }

    // ─────────────────────────── numbers & templates ───────────────────────────

    /** Parse a typed number: accepts "1,5", "−2", "1.2e-3", "1.2 x 10^-3", "1.2×10⁻³". */
    function parseNumber(text) {
        if (typeof text === 'number') return text;
        let s = String(text || '').trim();
        if (!s) return NaN;
        const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };
        s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/g, ch => SUP[ch]).replace(/[−–]/g, '-').replace(/\s+/g, '');
        if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
        s = s.replace(/[x×*]10\^?/i, 'e');
        if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return NaN;
        return Number(s);
    }

    /** |value − expected| within tol.abs, or within tol.rel × |expected|. Default rel 1 %. */
    function checkNumber(value, expected, tol) {
        value = toNum(value); expected = toNum(expected);
        if (!isFinite(value) || !isFinite(expected)) return false;
        tol = tol || {};
        const hasAbs = typeof tol.abs === 'number', hasRel = typeof tol.rel === 'number';
        const diff = Math.abs(value - expected);
        const eps = 1e-9 * Math.max(1, Math.abs(expected));
        if (!hasAbs && !hasRel) return diff <= 0.01 * Math.abs(expected) + eps;
        if (hasAbs && diff <= tol.abs + eps) return true;
        if (hasRel && diff <= tol.rel * Math.abs(expected) + eps) return true;
        return false;
    }

    const SUPS = { '-': '⁻', '+': '', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
    function sci(x, n) {
        const [m, e] = x.toExponential(Math.max(0, n - 1)).split('e');
        return `${m} × 10${String(parseInt(e, 10)).replace(/./g, ch => SUPS[ch])}`;
    }

    /**
     * Format a number. spec: undefined → ≤4 s.f.; "3" → 3 decimals; "3s" → 3 sig figs; "e3" → scientific, 3 s.f.
     */
    function formatNumber(x, spec) {
        if (typeof x !== 'number') return String(x);
        if (!isFinite(x)) return '—';
        const a = Math.abs(x);
        let m;
        if (spec === undefined || spec === null || spec === '') {
            if (Number.isInteger(x) && a < 1e7) return String(x);
            if (a !== 0 && (a < 1e-3 || a >= 1e6)) return sci(x, 3);
            return String(Number(x.toPrecision(4)));
        }
        spec = String(spec);
        if ((m = /^(\d+)$/.exec(spec))) return x.toFixed(+m[1]);
        if ((m = /^(\d+)s$/.exec(spec))) {
            const n = Math.max(1, +m[1]);
            if (a !== 0 && (a < 1e-3 || a >= 1e6)) return sci(x, n);
            const s = x.toPrecision(n);
            return /e/.test(s) ? String(Number(s)) : s;
        }
        if ((m = /^e(\d+)$/.exec(spec))) return sci(x, Math.max(1, +m[1]));
        return String(x);
    }

    function formatValue(v, spec) {
        if (Array.isArray(v)) return v.map(x => formatValue(x, spec)).join(', ');
        if (typeof v === 'number') return formatNumber(v, spec);
        if (typeof v === 'boolean') return v ? 'yes' : 'no';
        if (v === null || v === undefined) return '—';
        if (typeof v === 'object') return v.label || v.name || '[object]';
        return String(v);
    }

    /**
     * Fill {expr} or {expr|fmt} placeholders. Unresolvable placeholders become `missing`.
     * fmt: 3 (decimals) · 3s (sig figs) · e3 (scientific)
     */
    function template(str, scope, host, missing) {
        if (str === undefined || str === null) return '';
        return String(str).replace(/\{([^{}]+)\}/g, (whole, body) => {
            const m = /^(.*?)\|\s*(\d+s?|e\d+)\s*$/.exec(body);
            const src = m ? m[1] : body;
            try {
                const v = evaluate(src.trim(), scope, host);
                if (v === undefined || (typeof v === 'number' && isNaN(v))) return missing === undefined ? '…' : missing;
                return formatValue(v, m ? m[2] : undefined);
            } catch (_) {
                return missing === undefined ? '…' : missing;
            }
        });
    }

    // ─────────────────────────── validation ───────────────────────────

    const INPUT_TYPES = ['number', 'choice', 'multi'];
    const FRAMEWORKS = ['NGSS', 'AP', 'IB', 'GCSE'];

    /** Return a list of human-readable schema errors (empty when valid). */
    function validate(def) {
        const errors = [];
        const err = (path, msg) => errors.push(`${def && def.id ? def.id : '?'}: ${path}: ${msg}`);
        if (!def || typeof def !== 'object') return ['definition must be an object'];
        const isStr = x => typeof x === 'string' && x.trim() !== '';
        if (!isStr(def.id) || !/^[a-z0-9-]+$/.test(def.id)) err('id', 'lower-case slug required');
        ['title', 'tool', 'summary'].forEach(k => { if (!isStr(def[k])) err(k, 'non-empty string required'); });
        if (def.toolPage !== null && def.toolPage !== undefined && !/^[a-z0-9-]+\.html$/.test(def.toolPage)) err('toolPage', 'must be "<tool>.html" or null');
        if (!def.curriculum || typeof def.curriculum !== 'object') err('curriculum', 'object required');
        else {
            for (const [fw, tags] of Object.entries(def.curriculum)) {
                if (!FRAMEWORKS.includes(fw)) err(`curriculum.${fw}`, `framework must be one of ${FRAMEWORKS.join(', ')}`);
                if (!Array.isArray(tags) || !tags.length || !tags.every(isStr)) err(`curriculum.${fw}`, 'non-empty string array required');
            }
        }
        const names = new Set();
        const checkExpr = (path, src) => {
            if (typeof src === 'number') return;
            if (!isStr(src)) { err(path, 'expression string required'); return; }
            try { compile(src); } catch (e) { err(path, e.message); }
        };
        const checkTemplate = (path, str) => {
            if (str === undefined) return;
            if (typeof str !== 'string') { err(path, 'string required'); return; }
            (str.match(/\{([^{}]+)\}/g) || []).forEach(ph => {
                const body = ph.slice(1, -1);
                const m = /^(.*?)\|\s*(\d+s?|e\d+)\s*$/.exec(body);
                checkExpr(path, (m ? m[1] : body).trim());
            });
        };
        if (!Array.isArray(def.params)) err('params', 'array required');
        else def.params.forEach((p, i) => {
            if (!p || !isStr(p.name) || !/^[A-Za-z_][\w]*$/.test(p.name)) err(`params[${i}].name`, 'identifier required');
            else if (names.has(p.name)) err(`params[${i}].name`, `duplicate "${p.name}"`);
            else names.add(p.name);
            const kinds = ['value', 'choices', 'expr'].filter(k => p && k in p).length + (p && 'min' in p && 'max' in p ? 1 : 0);
            if (kinds !== 1) err(`params[${i}]`, 'exactly one of value, choices, expr, min/max');
            if (p && 'min' in p && !(typeof p.min === 'number' && typeof p.max === 'number' && p.max >= p.min)) err(`params[${i}]`, 'min/max numbers with max ≥ min');
            if (p && 'choices' in p && !(Array.isArray(p.choices) && p.choices.length)) err(`params[${i}].choices`, 'non-empty array');
            if (p && 'expr' in p) checkExpr(`params[${i}].expr`, p.expr);
        });
        (def.constraints || []).forEach((c, i) => checkExpr(`constraints[${i}]`, c));

        const hv = def.hostValues || {};
        if (typeof hv !== 'object' || Array.isArray(hv)) err('hostValues', 'object required');
        for (const [k, v] of Object.entries(hv)) {
            if (!v || !['get', 'set', 'both'].includes(v.direction)) err(`hostValues.${k}.direction`, 'get | set | both');
            if (!v || !isStr(v.description)) err(`hostValues.${k}.description`, 'string required');
        }
        const readable = k => hv[k] && (hv[k].direction === 'get' || hv[k].direction === 'both');
        const writable = k => hv[k] && (hv[k].direction === 'set' || hv[k].direction === 'both');
        const checkHostRefs = (path, src) => {
            if (typeof src !== 'string') return;
            try {
                refs(src).filter(r => r.startsWith('host.')).forEach(r => {
                    const k = r.split('.')[1];
                    if (!readable(k)) err(path, `host.${k} is not declared readable in hostValues`);
                });
            } catch (_) { /* reported by checkExpr */ }
        };
        const checkSets = (path, sets) => {
            if (sets === undefined) return;
            if (!sets || typeof sets !== 'object') { err(path, 'object required'); return; }
            for (const [k, src] of Object.entries(sets)) {
                if (!writable(k)) err(`${path}.${k}`, 'not declared writable in hostValues');
                checkExpr(`${path}.${k}`, src);
            }
        };
        checkSets('setup', def.setup);

        const inputIds = new Set();
        const checkInput = (path, inp, quiz) => {
            if (!inp || !INPUT_TYPES.includes(inp.type)) { err(path, `type must be ${INPUT_TYPES.join(' | ')}`); return; }
            if (!quiz) {
                if (!isStr(inp.id) || !/^[A-Za-z_]\w*$/.test(inp.id)) err(`${path}.id`, 'identifier required');
                else if (inputIds.has(inp.id) || names.has(inp.id)) err(`${path}.id`, `"${inp.id}" clashes with a param or input`);
                else inputIds.add(inp.id);
            }
            if (!isStr(quiz ? inp.prompt : inp.label)) err(path, quiz ? 'prompt required' : 'label required');
            checkTemplate(`${path}.${quiz ? 'prompt' : 'label'}`, quiz ? inp.prompt : inp.label);
            if (inp.type === 'number') {
                if ('answer' in inp) { checkExpr(`${path}.answer`, inp.answer); checkHostRefs(`${path}.answer`, inp.answer); }
                if (inp.tolerance && !(typeof inp.tolerance.abs === 'number' || typeof inp.tolerance.rel === 'number')) err(`${path}.tolerance`, 'abs or rel number');
                if (quiz && !('answer' in inp)) err(path, 'quiz number items need an answer');
            } else {
                if (!Array.isArray(inp.options) || inp.options.length < 2) err(`${path}.options`, 'at least two options');
                else inp.options.forEach((o, j) => {
                    if (!o || !isStr(String(o.value)) || !isStr(o.label)) err(`${path}.options[${j}]`, 'value and label required');
                    else checkTemplate(`${path}.options[${j}].label`, o.label);
                });
                const values = (inp.options || []).map(o => String(o && o.value));
                if ('answer' in inp) {
                    const ans = inp.type === 'multi' ? inp.answer : [inp.answer];
                    if (!Array.isArray(ans)) err(`${path}.answer`, 'multi answer must be an array');
                    else ans.forEach(a => { if (!values.includes(String(a))) err(`${path}.answer`, `"${a}" is not an option value`); });
                }
                if ('answerExpr' in inp) { checkExpr(`${path}.answerExpr`, inp.answerExpr); checkHostRefs(`${path}.answerExpr`, inp.answerExpr); }
                if (quiz && !('answer' in inp) && !('answerExpr' in inp)) err(path, 'quiz choice items need answer or answerExpr');
            }
            if (inp.accept) checkExpr(`${path}.accept`, inp.accept);
            (inp.mistakes || []).forEach((mk, j) => { checkExpr(`${path}.mistakes[${j}].if`, mk.if); if (!isStr(mk.feedback)) err(`${path}.mistakes[${j}].feedback`, 'string required'); });
            checkTemplate(`${path}.wrong`, inp.wrong);
            checkTemplate(`${path}.explanation`, inp.explanation);
        };

        if (!Array.isArray(def.stages) || !def.stages.length) err('stages', 'non-empty array required');
        else {
            const stageIds = new Set();
            def.stages.forEach((s, i) => {
                const path = `stages[${i}]`;
                if (!s || !isStr(s.id)) err(`${path}.id`, 'string required');
                else if (stageIds.has(s.id)) err(`${path}.id`, `duplicate "${s.id}"`);
                else stageIds.add(s.id);
                if (!s || !isStr(s.title)) err(`${path}.title`, 'string required');
                if (!s || !isStr(s.prompt)) err(`${path}.prompt`, 'string required');
                if (!s) return;
                checkTemplate(`${path}.prompt`, s.prompt);
                (s.inputs || []).forEach((inp, j) => checkInput(`${path}.inputs[${j}]`, inp, false));
                (s.checks || []).forEach((c, j) => {
                    checkExpr(`${path}.checks[${j}].expr`, c && c.expr);
                    checkHostRefs(`${path}.checks[${j}].expr`, c && c.expr);
                    if (!c || !isStr(c.fail)) err(`${path}.checks[${j}].fail`, 'string required');
                });
                if (s.hints !== undefined && !(Array.isArray(s.hints) && s.hints.every(isStr))) err(`${path}.hints`, 'string array');
                (s.hints || []).forEach((h, j) => checkTemplate(`${path}.hints[${j}]`, h));
                checkTemplate(`${path}.success`, s.success);
                (s.live || []).forEach((l, j) => { checkExpr(`${path}.live[${j}].expr`, l.expr); checkHostRefs(`${path}.live[${j}].expr`, l.expr); });
                if (s.table) {
                    if (!Array.isArray(s.table.columns) || !Array.isArray(s.table.rows)) err(`${path}.table`, 'columns and rows arrays');
                    else s.table.rows.forEach((r, j) => {
                        if (!Array.isArray(r) || r.length !== s.table.columns.length) err(`${path}.table.rows[${j}]`, 'one cell per column');
                        else r.forEach(cell => checkTemplate(`${path}.table.rows[${j}]`, String(cell)));
                    });
                }
                checkSets(`${path}.onEnter`, s.onEnter);
                checkSets(`${path}.onComplete`, s.onComplete);
                if (s.offline) {
                    checkTemplate(`${path}.offline.prompt`, s.offline.prompt);
                    (s.inputs || []).forEach((inp, j) => {
                        if (usesHostSafe(inp.answer) || usesHostSafe(inp.answerExpr)) err(`${path}.inputs[${j}]`, 'offline stages need answers that do not read host values');
                    });
                }
            });
        }
        if (!Array.isArray(def.quiz) || def.quiz.length < 3 || def.quiz.length > 5) err('quiz', '3–5 items required');
        else {
            const qids = new Set();
            def.quiz.forEach((q, i) => {
                checkInput(`quiz[${i}]`, q, true);
                if (!q || !isStr(q.id)) err(`quiz[${i}].id`, 'string required');
                else if (qids.has(q.id)) err(`quiz[${i}].id`, 'duplicate');
                else qids.add(q.id);
            });
            if (!def.quiz.some(q => q && q.type === 'number')) err('quiz', 'at least one numeric item');
        }
        return errors;
    }
    function usesHostSafe(src) { try { return usesHost(src); } catch (_) { return false; } }

    // ─────────────────────────── progress ───────────────────────────

    function storage() { try { return window.localStorage; } catch (_) { return null; } }

    // Same store and record shape as ChemVerse.progress (chemverse.js), which is used
    // when the page loads it; this fallback keeps the engine usable on its own.
    function sharedProgress() {
        const cv = typeof window !== 'undefined' && window.ChemVerse && window.ChemVerse.progress;
        return cv && cv.key === PROGRESS_KEY && typeof cv.update === 'function' ? cv : null;
    }
    const progress = {
        all() {
            const cv = sharedProgress();
            if (cv) return cv.map();
            const ls = storage();
            if (!ls) return {};
            try { return JSON.parse(ls.getItem(PROGRESS_KEY) || '{}') || {}; } catch (_) { return {}; }
        },
        get(id) {
            const cv = sharedProgress();
            if (cv) return cv.get(id);
            return progress.all()[id] || null;
        },
        update(id, patch) {
            const cv = sharedProgress();
            if (cv) return cv.update(id, patch);
            const all = progress.all();
            const prev = all[id] || { id, completed: false, score: null, attempts: 0, ts: 0 };
            const next = Object.assign({}, prev, patch, { id, ts: Date.now() });
            if (typeof prev.score === 'number' && typeof patch.score === 'number') next.score = Math.max(prev.score, patch.score);
            else if (typeof prev.score === 'number') next.score = prev.score;
            next.completed = Boolean(prev.completed || patch.completed);
            all[id] = next;
            const ls = storage();
            if (ls) { try { ls.setItem(PROGRESS_KEY, JSON.stringify(all)); } catch (_) { /* full or blocked */ } }
            return next;
        },
        clear(id) {
            const cv = sharedProgress();
            if (cv) return cv.clear(id);
            const ls = storage();
            if (!ls) return;
            if (!id) { ls.removeItem(PROGRESS_KEY); return; }
            const all = progress.all(); delete all[id];
            ls.setItem(PROGRESS_KEY, JSON.stringify(all));
        },
    };

    function recordProgress(id, patch) {
        return progress.update(id, patch);
    }

    // ─────────────────────────── loading ───────────────────────────

    let indexCache = null;
    function loadIndex(base) {
        base = base || BASE;
        if (!indexCache) indexCache = fetch(base + 'index.json').then(r => { if (!r.ok) throw new Error('index.json ' + r.status); return r.json(); });
        return indexCache;
    }

    /** Fetch investigations/<id>.json (aliases resolved through index.json). */
    async function load(id, base) {
        base = base || BASE;
        if (!/^[a-z0-9-]+$/.test(String(id))) throw new Error('Bad investigation id');
        const idx = await loadIndex(base).catch(() => ({ investigations: [], aliases: {} }));
        const real = (idx.aliases && Object.prototype.hasOwnProperty.call(idx.aliases, id)) ? idx.aliases[id] : id;
        const res = await fetch(`${base}${real}.json`);
        if (!res.ok) throw new Error(`Investigation "${id}" not found`);
        return res.json();
    }

    /** All investigation definitions listed in investigations/index.json. */
    async function list(base) {
        base = base || BASE;
        const idx = await loadIndex(base);
        return Promise.all(idx.investigations.map(id => load(id, base)));
    }

    // ─────────────────────────── DOM helpers ───────────────────────────

    function h(tag, attrs, ...children) {
        const el = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) {
            if (v === undefined || v === null || v === false) continue;
            if (k === 'text') el.textContent = v;
            else if (k === 'className') el.className = v;
            else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
            else if (k === 'hidden' || k === 'disabled' || k === 'checked' || k === 'required') el[k] = Boolean(v);
            else if (k === 'value') el.value = v;
            else el.setAttribute(k, v === true ? '' : String(v));
        }
        for (const c of children.flat(Infinity)) {
            if (c === null || c === undefined || c === false) continue;
            el.append(c instanceof Node ? c : document.createTextNode(String(c)));
        }
        return el;
    }

    /** Text with blank-line paragraphs → <p> elements. */
    function paragraphs(text, className) {
        return String(text).split(/\n\s*\n/).filter(s => s.trim()).map(s => h('p', { className }, s.trim()));
    }

    let uidCounter = 0;

    function readQuery() {
        const q = new URLSearchParams(location.search);
        return { id: q.get('investigation'), seed: q.get('seed'), teacher: q.get('teacher') === '1' };
    }

    function randomSeed() { return 1 + Math.floor(Math.random() * 99999); }

    function download(filename, text) {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = h('a', { href: url, download: filename, hidden: true });
        document.body.append(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 0);
    }

    function wrapHost(host) {
        if (!host) return null;
        return {
            connected: host.connected !== false,
            get(name) {
                try { return typeof host.get === 'function' ? host.get(name) : undefined; } catch (e) { console.warn('[investigate] host.get', name, e); return undefined; }
            },
            set(name, value) {
                try { if (typeof host.set === 'function') host.set(name, value); } catch (e) { console.warn('[investigate] host.set', name, e); }
            },
            on(event, cb) {
                try { return typeof host.on === 'function' ? host.on(event, cb) : null; } catch (_) { return null; }
            },
        };
    }

    // ─────────────────────────── PDF summary ───────────────────────────

    let pdfLiteReady = null;
    /** Load pdf-lite.js on demand (it is not in every page's script list). */
    function loadPdfLite(siteBase) {
        if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
        if (window.PdfLite) return Promise.resolve(window.PdfLite);
        if (!pdfLiteReady) {
            const cv = window.ChemVerse;
            pdfLiteReady = (cv && typeof cv.loadScript === 'function' && !siteBase
                ? cv.loadScript('pdf-lite.js')
                : new Promise((resolve, reject) => {
                    const sc = document.createElement('script');
                    sc.src = (siteBase || '') + 'pdf-lite.js';
                    sc.onload = resolve;
                    sc.onerror = () => reject(new Error('pdf-lite.js not available'));
                    document.head.append(sc);
                })).then(() => window.PdfLite);
            pdfLiteReady.catch(() => { pdfLiteReady = null; });
        }
        return pdfLiteReady;
    }

    /**
     * Build a PdfLite document from a controller's summaryData().
     * @param {object} data  @param {object} [lib] PdfLite (defaults to the global)
     */
    function summaryPdf(data, lib) {
        lib = lib || (typeof window !== 'undefined' ? window.PdfLite : null);
        if (!lib) throw new Error('PdfLite not loaded');
        const doc = lib.create({ title: `ChemVerse: ${data.title}` });
        doc.paragraph(`ChemVerse investigation · ${data.tool}`, { size: 9, muted: true, after: 2 });
        doc.heading(data.title, 1);
        doc.table({
            columns: ['Student', 'Investigation', 'Seed', 'Date (UTC)'],
            rows: [[data.student || '(not given)', data.id, String(data.seed), data.date]],
            widths: [3, 4, 1.2, 2.4],
        });
        data.stages.forEach((s, i) => {
            doc.heading(`Stage ${i + 1}: ${s.title} (${s.status})`, 3);
            doc.paragraph(s.prompt, { size: 9.5 });
            if (s.answers.length) doc.table({ columns: ['Question', 'Answer'], rows: s.answers, widths: [3, 2] });
            if (s.attempts) doc.paragraph(`Attempts: ${s.attempts} · hints used: ${s.hints}`, { size: 9, muted: true });
        });
        doc.heading('Check your understanding', 2);
        if (data.quiz) {
            doc.table({ columns: ['Question', 'Answer', 'Result'], rows: data.quiz.items, widths: [5, 2, 1.3] });
            doc.paragraph(`Quiz: ${data.quiz.correct} / ${data.quiz.total}`, { bold: true });
        } else {
            doc.paragraph('Quiz: not yet submitted.');
        }
        if (data.score !== null && data.score !== undefined) doc.paragraph(`Score: ${data.score} % (stages right first time plus quiz)`, { bold: true });
        return doc;
    }

    /** Input widgets (number / choice / multi) with grading helpers, for one evaluation context. */
    function inputKit(ctx) {
        const { fill, scope, host, online, teacher } = ctx;
        function buildInput(inp, idBase, quiz) {
            const id = `${idBase}-${inp.id}`;
            const labelText = fill(quiz ? inp.prompt : inp.label);
            const field = h('div', { className: 'ci-field', 'data-input': inp.id });
            let get, setDisabled, focus, setInvalid, show;
            if (inp.type === 'number') {
                const describedBy = [];
                const unit = inp.unit ? h('span', { className: 'ci-unit', id: `${id}-unit` }, fill(inp.unit)) : null;
                if (unit) describedBy.push(unit.id);
                const help = inp.help ? h('p', { className: 'ci-help', id: `${id}-help` }, fill(inp.help)) : null;
                if (help) describedBy.push(help.id);
                const input = h('input', {
                    type: 'text', inputmode: 'decimal', id, autocomplete: 'off', spellcheck: 'false',
                    className: 'ci-number-input', 'aria-describedby': describedBy.join(' ') || null,
                });
                field.append(h('label', { for: id, className: quiz ? 'ci-q-label' : null }, labelText), h('div', { className: 'ci-number' }, input, unit), help);
                get = () => parseNumber(input.value);
                setDisabled = d => { input.disabled = d; };
                focus = () => input.focus();
                setInvalid = b => input.setAttribute('aria-invalid', b ? 'true' : 'false');
                show = v => { input.value = typeof v === 'number' && isFinite(v) ? String(v) : ''; };
            } else if (inp.type === 'choice' && inp.display === 'select') {
                const sel = h('select', { id, className: 'ci-select' },
                    h('option', { value: '' }, inp.placeholder || 'Choose an answer'),
                    inp.options.map(o => h('option', { value: String(o.value) }, fill(o.label))));
                field.append(h('label', { for: id, className: quiz ? 'ci-q-label' : null }, labelText), sel);
                get = () => sel.value;
                setDisabled = d => { sel.disabled = d; };
                focus = () => sel.focus();
                setInvalid = b => sel.setAttribute('aria-invalid', b ? 'true' : 'false');
                show = v => { sel.value = v || ''; };
            } else {
                const multi = inp.type === 'multi';
                const boxes = inp.options.map((o, j) => {
                    const oid = `${id}-o${j}`;
                    const box = h('input', { type: multi ? 'checkbox' : 'radio', name: id, id: oid, value: String(o.value) });
                    return { box, el: h('div', { className: 'ci-option' }, box, h('label', { for: oid }, fill(o.label))) };
                });
                const legend = h('legend', { className: quiz ? 'ci-q-label' : null }, labelText);
                const fs = h('fieldset', { className: 'ci-options', id }, legend,
                    multi ? h('p', { className: 'ci-help' }, 'Select all that apply.') : null,
                    boxes.map(b => b.el));
                field.append(fs);
                get = () => multi ? boxes.filter(b => b.box.checked).map(b => b.box.value)
                    : (boxes.find(b => b.box.checked) || { box: { value: '' } }).box.value;
                setDisabled = d => boxes.forEach(b => { b.box.disabled = d; });
                focus = () => (boxes.find(b => b.box.checked) || boxes[0]).box.focus();
                setInvalid = b => fs.setAttribute('aria-invalid', b ? 'true' : 'false');
                show = v => boxes.forEach(b => { b.box.checked = multi ? (v || []).map(String).includes(b.box.value) : String(v) === b.box.value; });
            }
            if (teacher) field.append(answerKey(inp));
            return { inp, field, get, setDisabled, focus, setInvalid, show };
        }

        function expected(inp) {
            if (inp.type === 'number') return 'answer' in inp ? toNum(evaluate(inp.answer, scope(), host)) : undefined;
            if ('answerExpr' in inp) return evaluate(inp.answerExpr, scope(), host);
            return inp.answer;
        }

        function describeAnswer(inp) {
            const hasAnswer = 'answer' in inp || 'answerExpr' in inp;
            if (!hasAnswer) return inp.accept ? 'Any value that passes: ' + inp.accept : 'Any reasonable value (not graded).';
            if (!online && (usesHostSafe(inp.answer) || usesHostSafe(inp.answerExpr))) return 'Matches the live simulator reading.';
            let v;
            try { v = expected(inp); } catch (_) { return 'Depends on earlier answers.'; }
            if (inp.type === 'number') {
                if (!isFinite(v)) return 'Depends on earlier answers.';
                const t = inp.tolerance || { rel: 0.01 };
                const tol = [typeof t.abs === 'number' ? `± ${formatNumber(t.abs)}` : null, typeof t.rel === 'number' ? `± ${formatNumber(t.rel * 100)} %` : null].filter(Boolean).join(' or ');
                return `${formatNumber(v, inp.format)}${inp.unit ? ' ' + fill(inp.unit) : ''} (${tol})`;
            }
            const labels = (Array.isArray(v) ? v : [v]).map(x => {
                const o = inp.options.find(op => String(op.value) === String(x));
                return o ? fill(o.label) : String(x);
            });
            return labels.join('; ');
        }

        function answerKey(inp) {
            const p = h('p', { className: 'ci-answer-key' }, h('strong', {}, 'Answer: '), h('span', {}, describeAnswer(inp)));
            p._refresh = () => { p.lastChild.textContent = describeAnswer(inp); };
            return p;
        }
        return { buildInput, expected, describeAnswer };
    }

    /**
     * Quiz section ("Check your understanding"): numbered items, one submit, per-item
     * feedback. Shared by mount() and the standalone quiz() used on tool pages.
     */
    function quizSection(kit, ctx, items, uid, onGraded, opts) {
        opts = opts || {};
        const { fill, scope, host, online } = ctx;
        const titleId2 = `${uid}-quiz-title`;
        const section = h('section', { className: 'ci-quiz', hidden: opts.hidden !== false, 'aria-labelledby': titleId2 });
        const heading = h(opts.headingTag || 'h3', { id: titleId2, tabindex: '-1' }, opts.title || 'Check your understanding');
        const fields = items.map(q => {
            const x = kit.buildInput(Object.assign({ id: q.id }, q), `${uid}-q`, true);
            const result = h('p', { className: 'ci-q-result', role: 'status' });
            x.field.append(result);
            x.result = result;
            x.offlineHidden = !online && (usesHostSafe(q.answer) || usesHostSafe(q.answerExpr));
            if (x.offlineHidden) x.field.hidden = true;
            return x;
        });
        const fb = h('p', { className: 'ci-feedback', role: 'status', 'aria-live': 'polite' });
        const submit = h('button', { type: 'submit', className: 'btn btn-primary' }, 'Submit answers');
        const retry = h('button', { type: 'button', className: 'btn btn-quiet', hidden: true }, 'Try the quiz again');
        const form = h('form', { className: 'ci-form ci-quiz-form', novalidate: true },
            h('ol', { className: 'ci-quiz-items' }, fields.map(x => h('li', {}, x.field))),
            h('div', { className: 'ci-actions' }, submit, retry), fb);
        section.append(heading, opts.intro ? h('p', { className: 'ci-help' }, opts.intro) : null, form);
        form.addEventListener('submit', ev => { ev.preventDefault(); gradeQuiz(); });
        retry.addEventListener('click', () => {
            fields.forEach(x => { x.setDisabled(false); x.result.textContent = ''; x.result.removeAttribute('data-kind'); x.show(x.inp.type === 'multi' ? [] : ''); });
            submit.disabled = false; retry.hidden = true; fb.textContent = '';
            if (fields[0]) fields[0].focus();
        });
        function gradeQuiz() {
            const active = fields.filter(x => !x.offlineHidden);
            let correct = 0;
            const results = [];
            for (const x of active) {
                const q = x.inp, v = x.get();
                let right = false, exp;
                try {
                    exp = q.type === 'number' ? toNum(evaluate(q.answer, scope(), host))
                        : ('answerExpr' in q ? evaluate(q.answerExpr, scope(), host) : q.answer);
                    right = q.type === 'number' ? checkNumber(v, exp, q.tolerance)
                        : q.type === 'multi' ? sameSet(v, Array.isArray(exp) ? exp : [exp]) : String(v) === String(exp);
                } catch (_) { right = false; }
                if (right) correct++;
                x.result.setAttribute('data-kind', right ? 'success' : 'retry');
                const expl = q.explanation ? ' ' + fill(q.explanation) : '';
                x.result.textContent = (right ? 'Correct.' : `Not quite. Answer: ${kit.describeAnswer(q)}.`) + expl;
                x.setDisabled(true);
                results.push({ id: q.id, value: v, right });
            }
            submit.disabled = true; retry.hidden = false;
            const result = { correct, total: active.length, results };
            const extra = typeof opts.feedback === 'function' ? opts.feedback(result) : '';
            fb.textContent = `You scored ${correct} of ${active.length}.` + (extra ? ' ' + extra : '');
            onGraded(result);
        }
        return { section, heading, fields, focus: () => heading.focus() };
    }

    // ─────────────────────────── mount ───────────────────────────

    /**
     * Render an investigation into `container`.
     * @param {Element|string} container
     * @param {object} def  investigation definition (investigations/*.json)
     * @param {{seed?:(number|string), host?:object, teacher?:boolean, exitHref?:string, exitLabel?:string, siteBase?:string, onComplete?:function}} [opts]
     * @returns controller
     */
    function mount(container, def, opts) {
        opts = opts || {};
        if (typeof container === 'string') container = document.querySelector(container);
        if (!container) throw new Error('ChemInvestigate.mount: container not found');
        const problems = validate(def);
        if (problems.length) console.warn('[investigate] definition problems:\n' + problems.join('\n'));

        const seed = opts.seed === undefined || opts.seed === null || opts.seed === '' ? randomSeed() : opts.seed;
        const params = rollParams(def, seed);
        const host = wrapHost(opts.host);
        const online = Boolean(host && host.connected);
        const teacher = Boolean(opts.teacher);
        const uid = 'ci' + (++uidCounter);
        const answers = {};            // inputId → student value
        const stageState = def.stages.map(() => ({ status: 'locked', attempts: 0, hints: 0, firstTry: null, skipped: false }));
        let current = 0, started = false, quizResult = null, destroyed = false;
        const unsubs = [];
        const liveUpdaters = [];
        // Tool pages live at the site root; siteBase lets nested pages (tests) point there.
        const siteURL = page => new URL((opts.siteBase || '') + page, location.href);

        const scope = () => Object.assign({}, params, answers);
        const fill = (str, missing) => template(str, scope(), online ? host : null, missing);
        const applySets = sets => {
            if (!host || !sets) return;
            for (const [k, src] of Object.entries(sets)) {
                try { host.set(k, evaluate(src, scope(), host)); } catch (e) { console.warn('[investigate] set', k, e); }
            }
        };
        const stageNeedsHost = s => Boolean(s.requiresHost) ||
            (s.checks || []).some(c => usesHostSafe(c.expr)) ||
            (s.inputs || []).some(i => usesHostSafe(i.answer) || usesHostSafe(i.answerExpr));
        const kit = inputKit({ fill, scope, host, online, teacher });
        const { buildInput } = kit;

        // ── shell ──
        const titleId = `${uid}-title`;
        const root = h('section', { className: 'ci-root' + (teacher ? ' ci-teacher' : ''), 'aria-labelledby': titleId, 'data-investigation': def.id, 'data-seed': seed });
        const nameInput = h('input', { type: 'text', id: `${uid}-name`, autocomplete: 'name', className: 'ci-name-input' });
        const head = h('header', { className: 'ci-head' },
            h('div', { className: 'ci-head-text' },
                h('p', { className: 'ci-eyebrow' }, `Investigation · ${def.toolLabel || def.tool}`),
                h('h2', { id: titleId, className: 'ci-title' }, def.title),
                def.intro ? paragraphs(fill(def.intro), 'ci-intro') : null,
                !online && def.stages.some(stageNeedsHost)
                    ? h('p', { className: 'ci-note' }, def.toolPage
                        ? 'Running without the simulator: measurement stages use supplied readings or can be skipped. '
                        : 'Running without the simulator: measurement stages can be skipped. ',
                    def.toolPage ? h('a', { href: `${siteURL(def.toolPage).pathname}?investigation=${encodeURIComponent(def.id)}&seed=${encodeURIComponent(seed)}` }, 'Open it in the simulator') : null)
                    : null),
            h('div', { className: 'ci-tools' },
                h('div', { className: 'ci-name' }, h('label', { for: nameInput.id }, 'Your name (optional)'), nameInput),
                h('div', { className: 'ci-buttons' },
                    h('button', { type: 'button', className: 'btn btn-quiet ci-print', onclick: () => printWorksheet() }, 'Print worksheet'),
                    h('button', { type: 'button', className: 'btn btn-quiet ci-download', onclick: () => download(`${def.id}-seed${seed}-summary.txt`, summaryText()) }, 'Download summary'),
                    h('button', { type: 'button', className: 'btn btn-quiet ci-download-pdf', onclick: () => downloadPdf() }, 'Download PDF'),
                    opts.exitHref ? h('a', { className: 'btn btn-quiet ci-exit', href: opts.exitHref }, opts.exitLabel || 'Free exploration') : null)));
        root.append(head);

        const progressText = h('p', { className: 'ci-progress', id: `${uid}-progress` });
        const progressBar = h('progress', { className: 'ci-progress-bar', max: def.stages.length, value: 0, 'aria-labelledby': progressText.id });
        root.append(h('div', { className: 'ci-progress-row' }, progressText, progressBar));
        const announcer = h('p', { className: 'sr-only', role: 'status', 'aria-live': 'polite' });
        root.append(announcer);

        if (teacher) root.append(teacherPanel());

        const list = h('ol', { className: 'ci-stages' });
        root.append(list);
        const stageEls = def.stages.map((s, i) => buildStage(s, i));
        stageEls.forEach(se => list.append(se.li));

        const quizEl = quizSection(kit, { fill, scope, host, online }, def.quiz || [], uid, r => { quizResult = r; finish(); });
        root.append(quizEl.section);
        const doneEl = h('section', { className: 'ci-done', hidden: true, 'aria-labelledby': `${uid}-done-title` },
            h('h3', { id: `${uid}-done-title`, tabindex: '-1' }, 'Investigation complete'),
            h('p', { className: 'ci-done-text' }));
        root.append(doneEl);

        container.replaceChildren(root);

        // ── host wiring ──
        if (host) {
            applySets(def.setup);
            const off = host.on('change', () => { if (!destroyed) liveUpdaters.forEach(fn => fn()); });
            if (typeof off === 'function') unsubs.push(off);
        }

        const onBeforePrint = () => markPrintPath(true);
        const onAfterPrint = () => markPrintPath(false);
        window.addEventListener('beforeprint', onBeforePrint);
        window.addEventListener('afterprint', onAfterPrint);
        unsubs.push(() => { window.removeEventListener('beforeprint', onBeforePrint); window.removeEventListener('afterprint', onAfterPrint); });

        enterStage(0, false);

        // ── stage construction ──
        function buildStage(s, i) {
            const idBase = `${uid}-s${i}`;
            const headingId = `${idBase}-h`;
            const li = h('li', { className: 'ci-stage', 'data-stage': s.id, 'data-state': 'locked', 'aria-labelledby': headingId });
            const heading = h('h3', { id: headingId, tabindex: '-1', className: 'ci-stage-title' },
                h('span', { className: 'ci-stage-num' }, `Stage ${i + 1}`), ' ', s.title);
            const status = h('span', { className: 'ci-stage-status' });
            const body = h('div', { className: 'ci-stage-body' });
            const promptBox = h('div', { className: 'ci-prompt' });
            const tableBox = h('div', { className: 'ci-table-box' });
            const liveBox = h('dl', { className: 'ci-live', hidden: true });
            const needsHost = stageNeedsHost(s);
            const offlineMode = needsHost && !online;
            const inputs = (s.inputs || []).map(inp => buildInput(inp, idBase, false));
            const feedback = h('p', { className: 'ci-feedback', id: `${idBase}-fb`, role: 'status', 'aria-live': 'polite' });
            const hintList = h('ol', { className: 'ci-hints', 'aria-label': 'Hints' });
            const hints = s.hints || [];
            const hintBtn = hints.length ? h('button', { type: 'button', className: 'btn btn-quiet ci-hint-btn' }, `Show hint (1 of ${hints.length})`) : null;
            const canSkip = s.optional || (offlineMode && !s.offline);
            const skipBtn = canSkip ? h('button', { type: 'button', className: 'btn btn-quiet ci-skip' },
                offlineMode && !s.offline ? 'Skip (needs the simulator)' : 'Skip this stage') : null;
            const hasGraded = inputs.length > 0 || (s.checks || []).length > 0;
            const submitBtn = h('button', { type: 'submit', className: 'btn btn-primary ci-check' },
                s.button || (inputs.length ? (inputs.some(x => 'answer' in x.inp || 'answerExpr' in x.inp) ? 'Check' : 'Record') : (hasGraded ? 'Check' : 'Continue')));
            const form = h('form', { className: 'ci-form', novalidate: true, 'aria-describedby': feedback.id },
                inputs.map(x => x.field),
                h('div', { className: 'ci-actions' }, submitBtn, hintBtn, skipBtn),
                hintList, feedback);
            body.append(promptBox, tableBox, liveBox, form);
            li.append(h('div', { className: 'ci-stage-head' }, heading, status), body);

            if (hintBtn) hintBtn.addEventListener('click', () => {
                const st = stageState[i];
                if (st.hints >= hints.length) return;
                hintList.append(h('li', {}, fill(hints[st.hints])));
                st.hints++;
                if (st.hints >= hints.length) { hintBtn.disabled = true; hintBtn.textContent = 'No more hints'; }
                else hintBtn.textContent = `Show hint (${st.hints + 1} of ${hints.length})`;
                announcer.textContent = `Hint ${st.hints}: ${fill(hints[st.hints - 1])}`;
            });
            if (skipBtn) skipBtn.addEventListener('click', () => {
                stageState[i].skipped = true;
                completeStage(i, 'Skipped.');
            });
            form.addEventListener('submit', ev => { ev.preventDefault(); submitStage(i); });

            function renderPrompt() {
                promptBox.replaceChildren(...paragraphs(fill(s.prompt, '____'), 'ci-prompt-text'));
                if (offlineMode && s.offline && s.offline.prompt) promptBox.append(h('p', { className: 'ci-offline' }, fill(s.offline.prompt, '____')));
                else if (offlineMode && !s.offline) promptBox.append(h('p', { className: 'ci-offline' }, 'This stage reads the simulator. Open the investigation in the tool, or skip it.'));
                tableBox.replaceChildren();
                if (s.table) {
                    const t = h('table', { className: 'ci-table' },
                        s.table.caption ? h('caption', {}, fill(s.table.caption)) : null,
                        h('thead', {}, h('tr', {}, s.table.columns.map(c => h('th', { scope: 'col' }, fill(c))))),
                        h('tbody', {}, s.table.rows.map(r => h('tr', {}, r.map((c, j) => j === 0 ? h('th', { scope: 'row' }, fill(String(c))) : h('td', {}, fill(String(c))))))));
                    tableBox.append(t);
                }
                inputs.forEach(x => {
                    const lab = x.field.querySelector('label, legend');
                    if (lab && x.inp.type !== 'choice' && x.inp.type !== 'multi') lab.textContent = fill(x.inp.label);
                    else if (lab && lab.tagName === 'LEGEND') lab.textContent = fill(x.inp.label);
                    const key = x.field.querySelector('.ci-answer-key');
                    if (key && key._refresh) key._refresh();
                });
            }
            function renderLive() {
                if (!online || !s.live || !s.live.length) return;
                liveBox.hidden = false;
                liveBox.replaceChildren(...s.live.flatMap(l => {
                    let v;
                    try { v = evaluate(l.expr, scope(), host); } catch (_) { v = undefined; }
                    return [h('dt', {}, l.label), h('dd', { className: 'num' }, `${formatValue(v, l.format)}${l.unit ? ' ' + l.unit : ''}`)];
                }));
            }
            liveUpdaters.push(() => { if (stageState[i].status === 'active') renderLive(); });
            renderPrompt();
            inputs.forEach(x => x.setDisabled(true));
            submitBtn.disabled = true;
            if (hintBtn) hintBtn.disabled = true;
            if (skipBtn) skipBtn.disabled = true;

            return { li, heading, status, body, inputs, feedback, submitBtn, hintBtn, skipBtn, renderPrompt, renderLive, offlineMode };
        }

        function setStageState(i, state) {
            const se = stageEls[i];
            stageState[i].status = state;
            se.li.setAttribute('data-state', state);
            se.status.textContent = state === 'done' ? (stageState[i].skipped ? 'Skipped' : 'Done') : state === 'active' ? 'In progress' : 'Locked';
            if (state === 'active') se.li.setAttribute('aria-current', 'step'); else se.li.removeAttribute('aria-current');
            const enabled = state === 'active';
            se.inputs.forEach(x => x.setDisabled(!enabled));
            se.submitBtn.disabled = !enabled;
            if (se.hintBtn) se.hintBtn.disabled = !enabled || stageState[i].hints >= (def.stages[i].hints || []).length;
            if (se.skipBtn) se.skipBtn.disabled = !enabled;
        }

        function updateProgress() {
            const done = stageState.filter(s => s.status === 'done').length;
            progressBar.value = done;
            progressText.textContent = done >= def.stages.length
                ? (quizResult ? 'All stages and quiz complete' : 'All stages complete — finish with the quiz')
                : `Stage ${Math.min(current + 1, def.stages.length)} of ${def.stages.length}`;
        }

        function enterStage(i, moveFocus) {
            current = i;
            if (i >= def.stages.length) { updateProgress(); openQuiz(moveFocus); return; }
            const s = def.stages[i];
            setStageState(i, 'active');
            applySets(s.onEnter);
            if (host) host.set('$stage', s.id);
            stageEls[i].renderPrompt();
            stageEls[i].renderLive();
            updateProgress();
            if (moveFocus) {
                stageEls[i].heading.focus();
                announcer.textContent = `Stage ${i + 1} unlocked: ${s.title}`;
            }
        }

        function showFeedback(i, text, kind) {
            const fb = stageEls[i].feedback;
            fb.textContent = text;
            fb.setAttribute('data-kind', kind);
        }

        function submitStage(i) {
            if (i !== current || stageState[i].status !== 'active') return;
            const s = def.stages[i], se = stageEls[i], st = stageState[i];
            if (!started) { started = true; recordProgress(def.id, { attempts: (progress.get(def.id) || { attempts: 0 }).attempts + 1 }); }

            // 1. collect + basic validation
            const values = {};
            for (const x of se.inputs) {
                const v = x.get();
                x.setInvalid(false);
                if (x.inp.type === 'number' && !isFinite(v)) {
                    x.setInvalid(true); x.focus();
                    showFeedback(i, `Enter a number for “${fill(x.inp.label)}”.`, 'error');
                    return;
                }
                if (x.inp.type === 'choice' && v === '') {
                    x.setInvalid(true); x.focus();
                    showFeedback(i, `Choose an answer for “${fill(x.inp.label)}”.`, 'error');
                    return;
                }
                values[x.inp.id] = v;
            }
            st.attempts++;
            const sc = Object.assign(scope(), values);

            // 2. preconditions
            for (const c of s.checks || []) {
                if (!online && usesHostSafe(c.expr)) continue;
                let ok;
                try { ok = evaluate(c.expr, sc, host); } catch (e) { console.warn('[investigate] check', e); ok = false; }
                if (!ok) { showFeedback(i, template(c.fail, sc, online ? host : null), 'retry'); return; }
            }

            // 3. answers
            for (const x of se.inputs) {
                const inp = x.inp, v = values[inp.id];
                const vs = Object.assign({}, sc, { value: v });
                if (inp.accept) {
                    let ok;
                    try { ok = evaluate(inp.accept, vs, host); } catch (_) { ok = false; }
                    if (!ok) { x.setInvalid(true); x.focus(); showFeedback(i, template(inp.reject || 'That value is outside the allowed range.', vs, host), 'retry'); return; }
                }
                if (!('answer' in inp) && !('answerExpr' in inp)) continue;
                let exp, right;
                try {
                    exp = inp.type === 'number' ? toNum(evaluate(inp.answer, sc, host))
                        : ('answerExpr' in inp ? evaluate(inp.answerExpr, sc, host) : inp.answer);
                    right = inp.type === 'number' ? checkNumber(v, exp, inp.tolerance)
                        : inp.type === 'multi' ? sameSet(v, Array.isArray(exp) ? exp : [exp])
                            : String(v) === String(exp);
                } catch (e) { console.warn('[investigate] answer', e); right = false; }
                if (!right) {
                    x.setInvalid(true); x.focus();
                    let msg = null;
                    for (const mk of inp.mistakes || []) {
                        let hit = false;
                        try { hit = evaluate(mk.if, Object.assign({}, vs, { expected: exp }), host); } catch (_) { hit = false; }
                        if (hit) { msg = mk.feedback; break; }
                    }
                    msg = msg || inp.wrong || (s.hints && s.hints.length && st.hints < s.hints.length ? 'Not quite. Try again, or show a hint.' : 'Not quite. Check your working and try again.');
                    showFeedback(i, template(msg, Object.assign({}, vs, { expected: exp }), online ? host : null), 'retry');
                    return;
                }
            }

            // 4. success
            Object.assign(answers, values);
            if (st.firstTry === null) st.firstTry = st.attempts === 1;
            completeStage(i, fill(s.success || 'Correct.'));
        }

        function completeStage(i, message) {
            const s = def.stages[i];
            showFeedback(i, message, stageState[i].skipped ? 'skip' : 'success');
            stageEls[i].inputs.forEach(x => x.setInvalid(false));
            setStageState(i, 'done');
            applySets(s.onComplete);
            stageEls.forEach(se => se.renderPrompt());
            enterStage(i + 1, true);
        }

        function openQuiz(moveFocus) {
            if (!(def.quiz || []).length) { finish(); return; }
            quizEl.section.hidden = false;
            if (host) host.set('$stage', 'quiz');
            quizEl.fields.forEach(x => {
                const lab = x.field.querySelector('.ci-q-label');
                if (lab) lab.textContent = fill(x.inp.prompt);
            });
            if (moveFocus) { quizEl.focus(); announcer.textContent = 'All stages complete. Check your understanding.'; }
        }

        function computeScore() {
            const graded = def.stages.map((s, i) => ({ s, st: stageState[i] }))
                .filter(({ s, st }) => !st.skipped && (s.inputs || []).some(inp => 'answer' in inp || 'answerExpr' in inp));
            const stagePts = graded.filter(({ st }) => st.firstTry).length;
            const qc = quizResult ? quizResult.correct : 0, qt = quizResult ? quizResult.total : 0;
            const total = graded.length + qt;
            return total ? (stagePts + qc) / total : 1;
        }

        function finish() {
            const score = Math.round(computeScore() * 100) / 100;
            recordProgress(def.id, { completed: true, score });
            if (host) host.set('$stage', 'done');
            doneEl.hidden = false;
            doneEl.querySelector('.ci-done-text').textContent =
                `Score ${Math.round(score * 100)} % (stages right first time plus quiz). Your progress is saved on this device.`;
            updateProgress();
            if (typeof opts.onComplete === 'function') opts.onComplete({ id: def.id, seed, score, answers: Object.assign({}, answers), quiz: quizResult });
        }

        // ── teacher ──
        function teacherPanel() {
            const panel = h('details', { className: 'ci-teacher-panel', open: true });
            panel.append(h('summary', {}, 'Teacher view: answer key and class link'));
            const rows = (def.params || []).map(p => h('tr', {}, h('th', { scope: 'row' }, p.label || p.name), h('td', { className: 'num' }, formatValue(params[p.name], p.format))));
            panel.append(h('table', { className: 'ci-table ci-params' },
                h('caption', {}, `Parameters for seed ${seed}`),
                h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Parameter'), h('th', { scope: 'col' }, 'Value'))),
                h('tbody', {}, rows)));
            const seedId = `${uid}-seed`, linkId = `${uid}-link`;
            const seedInput = h('input', { type: 'number', id: seedId, min: '1', step: '1', value: String(seed), className: 'ci-seed-input' });
            const linkOut = h('input', { type: 'text', id: linkId, readonly: true, className: 'ci-link-output' });
            const copyStatus = h('span', { className: 'ci-copy-status', role: 'status', 'aria-live': 'polite' });
            const page = def.toolPage || 'learn.html';
            const buildLink = () => {
                const u = siteURL(page);
                u.search = '';
                u.searchParams.set('investigation', def.id);
                u.searchParams.set('seed', seedInput.value || String(seed));
                linkOut.value = u.href;
            };
            seedInput.addEventListener('input', buildLink);
            buildLink();
            panel.append(h('div', { className: 'ci-linkbuilder' },
                h('div', { className: 'ci-field' }, h('label', { for: seedId }, 'Class seed (everyone with this link gets the same unknown)'), seedInput),
                h('button', { type: 'button', className: 'btn btn-quiet', onclick: () => { seedInput.value = String(randomSeed()); buildLink(); } }, 'New seed'),
                h('div', { className: 'ci-field ci-link-field' }, h('label', { for: linkId }, 'Class link'), linkOut),
                h('button', {
                    type: 'button', className: 'btn btn-primary ci-copy', onclick: async () => {
                        try { await navigator.clipboard.writeText(linkOut.value); copyStatus.textContent = 'Link copied.'; }
                        catch (_) { linkOut.select(); copyStatus.textContent = 'Press Ctrl+C (⌘C) to copy the selected link.'; }
                    },
                }, 'Copy class link'),
                copyStatus));
            const hv = Object.entries(def.hostValues || {});
            if (hv.length) panel.append(h('p', { className: 'ci-help' }, `Simulator ${online ? 'connected' : 'not connected'}. Host values: ${hv.map(([k]) => k).join(', ')}.`));
            return panel;
        }

        // ── print & summary ──
        function markPrintPath(on) {
            document.documentElement.classList.toggle('ci-printing', on);
            document.querySelectorAll('.ci-print-hide').forEach(el => el.classList.remove('ci-print-hide'));
            if (!on) return;
            let node = root;
            while (node && node.parentElement) {
                for (const sib of node.parentElement.children) if (sib !== node) sib.classList.add('ci-print-hide');
                node = node.parentElement;
                if (node === document.body) break;
            }
        }
        function printWorksheet() {
            markPrintPath(true);
            try { window.print(); } finally { setTimeout(() => markPrintPath(false), 0); }
        }

        function summaryText() {
            const lines = [];
            const name = nameInput.value.trim();
            lines.push(`ChemVerse investigation: ${def.title}`);
            lines.push(`ID: ${def.id}   Seed: ${seed}   Date: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`);
            if (name) lines.push(`Student: ${name}`);
            lines.push('');
            def.stages.forEach((s, i) => {
                const st = stageState[i];
                lines.push(`Stage ${i + 1}: ${s.title} [${st.status === 'done' ? (st.skipped ? 'skipped' : 'done') : st.status}]`);
                lines.push('  ' + fill(s.prompt, '____').replace(/\s*\n\s*/g, ' '));
                (s.inputs || []).forEach(inp => {
                    const v = answers[inp.id];
                    const shown = v === undefined ? '(no answer)' : inp.type === 'number' ? `${v}${inp.unit ? ' ' + fill(inp.unit) : ''}`
                        : (Array.isArray(v) ? v : [v]).map(x => { const o = inp.options.find(op => String(op.value) === String(x)); return o ? fill(o.label) : x; }).join('; ');
                    lines.push(`  - ${fill(inp.label)}: ${shown}`);
                });
                if (st.attempts) lines.push(`  attempts: ${st.attempts}, hints used: ${st.hints}`);
                lines.push('');
            });
            if (quizResult) {
                lines.push(`Quiz: ${quizResult.correct} / ${quizResult.total}`);
                quizResult.results.forEach(r => {
                    const q = def.quiz.find(x => x.id === r.id);
                    const shown = Array.isArray(r.value) ? r.value.join(', ') : r.value;
                    lines.push(`  - ${fill(q.prompt)}: ${shown === '' || (typeof shown === 'number' && isNaN(shown)) ? '(blank)' : shown} [${r.right ? 'correct' : 'incorrect'}]`);
                });
                lines.push(`Score: ${Math.round(computeScore() * 100)} %`);
            } else {
                lines.push('Quiz: not yet submitted');
            }
            return lines.join('\n') + '\n';
        }

        function shownAnswer(inp, v) {
            if (v === undefined) return '(no answer)';
            if (inp.type === 'number') return `${v}${inp.unit ? ' ' + fill(inp.unit) : ''}`;
            return (Array.isArray(v) ? v : [v]).map(x => { const o = inp.options.find(op => String(op.value) === String(x)); return o ? fill(o.label) : x; }).join('; ');
        }

        /** The student summary as structured data (used for the PDF). */
        function summaryData() {
            const name = nameInput.value.trim();
            return {
                title: def.title,
                tool: def.toolLabel || def.tool,
                id: def.id, seed,
                date: new Date().toISOString().slice(0, 16).replace('T', ' '),
                student: name,
                teacher,
                stages: def.stages.map((s, i) => {
                    const st = stageState[i];
                    return {
                        title: s.title,
                        status: st.status === 'done' ? (st.skipped ? 'skipped' : 'done') : st.status,
                        prompt: fill(s.prompt, '____').replace(/\s*\n\s*/g, ' '),
                        answers: (s.inputs || []).map(inp => [fill(inp.label), shownAnswer(inp, answers[inp.id])]),
                        attempts: st.attempts, hints: st.hints,
                    };
                }),
                quiz: quizResult ? {
                    correct: quizResult.correct, total: quizResult.total,
                    items: quizResult.results.map(r => {
                        const q = def.quiz.find(x => x.id === r.id);
                        const shown = Array.isArray(r.value) ? r.value.join(', ') : r.value;
                        return [fill(q.prompt), shown === '' || (typeof shown === 'number' && isNaN(shown)) ? '(blank)' : String(shown), r.right ? 'correct' : 'incorrect'];
                    }),
                } : null,
                score: quizResult ? Math.round(computeScore() * 100) : null,
            };
        }

        function downloadPdf() {
            loadPdfLite(opts.siteBase).then(() => {
                const doc = summaryPdf(summaryData());
                doc.download(`${def.id}-seed${seed}-summary.pdf`);
                announcer.textContent = 'PDF summary downloaded.';
            }).catch(err => { console.warn('[investigate] pdf', err); announcer.textContent = 'Could not make the PDF; use Download summary instead.'; });
        }

        return {
            root,
            seed,
            params: Object.freeze(Object.assign({}, params)),
            answers,
            get stage() { return current < def.stages.length ? def.stages[current].id : (quizResult ? 'done' : 'quiz'); },
            summary: summaryText,
            summaryData,
            refresh() { liveUpdaters.forEach(fn => fn()); },
            destroy() {
                destroyed = true;
                unsubs.forEach(fn => { try { fn(); } catch (_) { /* ignore */ } });
                root.remove();
            },
        };
    }

    /**
     * Schema errors for a bare list of quiz items (as used on "Model & sources" panels).
     * @param {object[]} items  @param {string} [id]  @returns {string[]}
     */
    function validateQuiz(items, id) {
        const stub = { id: id || 'quiz', title: 'Quiz', tool: 'quiz', summary: 'Quiz', curriculum: {}, params: [], stages: [{ id: 's', title: 's', prompt: 's' }], quiz: items };
        return validate(stub);
    }

    /**
     * Standalone quiz (no stages, no params) rendered with the same widgets and grading
     * as an investigation's quiz. Results go to the shared progress store under opts.id:
     * score = fraction right (best kept), completed = passed (score >= passMark).
     * @param {Element|string} container
     * @param {object[]} items  quiz items (investigation quiz schema)
     * @param {{id?:string, title?:string, intro?:string, passMark?:number, teacher?:boolean, headingTag?:string, onGrade?:function}} [opts]
     */
    function quiz(container, items, opts) {
        opts = opts || {};
        if (typeof container === 'string') container = document.querySelector(container);
        if (!container) throw new Error('ChemInvestigate.quiz: container not found');
        const problems = validateQuiz(items, opts.id ? String(opts.id).replace(/[^a-z0-9-]/g, '-') : 'quiz');
        if (problems.length) console.warn('[investigate] quiz problems:\n' + problems.join('\n'));
        const passMark = typeof opts.passMark === 'number' ? opts.passMark : 0.6;
        const teacher = opts.teacher !== undefined ? Boolean(opts.teacher) : (typeof location !== 'undefined' && new URLSearchParams(location.search).get('teacher') === '1');
        const scope = () => ({});
        const fill = (str, missing) => template(str, {}, null, missing);
        const ctx = { fill, scope, host: null, online: false, teacher };
        const kit = inputKit(ctx);
        const uid = 'ci' + (++uidCounter);
        let last = null;
        const el = quizSection(kit, ctx, items, uid, result => {
            const score = result.total ? Math.round(result.correct / result.total * 100) / 100 : 0;
            const passed = score >= passMark;
            last = Object.assign({ score, passed }, result);
            if (opts.id) {
                const prev = progress.get(opts.id);
                progress.update(opts.id, { score, completed: passed, attempts: (prev && prev.attempts || 0) + 1 });
            }
            if (typeof opts.onGrade === 'function') opts.onGrade(last);
        }, {
            hidden: false, title: opts.title, intro: opts.intro, headingTag: opts.headingTag,
            feedback: r => {
                const ok = r.total && r.correct / r.total >= passMark;
                const prev = opts.id ? progress.get(opts.id) : null;
                return ok ? 'Passed. Saved on this device.' : (prev && prev.completed ? 'You passed this quiz before; your best result is kept.' : `Pass mark: ${Math.ceil(passMark * r.total)} of ${r.total}. Try again.`);
            },
        });
        el.section.classList.add('ci-standalone-quiz');
        if (opts.id) el.section.setAttribute('data-quiz', opts.id);
        container.append(el.section);
        return { root: el.section, get result() { return last; }, focus: el.focus };
    }

    /**
     * Mount from the page URL: ?investigation=<id>&seed=<n>&teacher=1.
     * Adds a seed to the URL when missing so a reload keeps the same unknown.
     * Resolves to the controller, or null when the URL names no investigation.
     */
    async function fromURL(opts) {
        opts = opts || {};
        const q = readQuery();
        if (!q.id) return null;
        const def = await load(q.id, opts.base);
        let seed = q.seed;
        if (!seed) {
            seed = String(randomSeed());
            const u = new URL(location.href);
            u.searchParams.set('seed', seed);
            try { history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (_) { /* sandboxed */ }
        }
        let container = opts.container;
        if (typeof container === 'string') container = document.querySelector(container);
        if (!container) {
            container = document.createElement('div');
            container.className = 'ci-mount';
            const nav = document.querySelector('.top-nav');
            if (nav && nav.parentNode) nav.after(container); else document.body.prepend(container);
        }
        return mount(container, def, Object.assign({}, opts, { seed, teacher: opts.teacher !== undefined ? opts.teacher : q.teacher }));
    }

    return Object.freeze({
        mount, fromURL, quiz, validateQuiz, summaryPdf, load, list, validate, rollParams, checkNumber, parseNumber, formatNumber, template,
        progress, makeRng, hashSeed,
        expr: Object.freeze({ parse, evaluate, refs, tokenize, FUNCTIONS: Object.keys(FUNCTIONS) }),
        PROGRESS_KEY,
    });
})();

if (typeof window !== 'undefined') window.ChemInvestigate = ChemInvestigate;

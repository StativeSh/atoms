// Unit tests for investigate.js: expression evaluator, seeded RNG, tolerance
// checks and schema validation of every investigations/*.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadScripts, ROOT } from './load.mjs';

const { ChemInvestigate: CI } = loadScripts(['investigate.js'], ['ChemInvestigate']);
const E = (src, scope, host) => CI.expr.evaluate(src, scope, host);
// Values from the vm context are other-realm objects; compare them as JSON.
const plain = x => JSON.parse(JSON.stringify(x));

const DIR = path.join(ROOT, 'investigations');
const DEFS = readdirSync(DIR).filter(f => f.endsWith('.json') && f !== 'index.json')
    .map(f => ({ file: f, def: JSON.parse(readFileSync(path.join(DIR, f), 'utf8')) }));

test('arithmetic, precedence and associativity', () => {
    assert.equal(E('1 + 2 * 3'), 7);
    assert.equal(E('(1 + 2) * 3'), 9);
    assert.equal(E('2 ^ 3 ^ 2'), 512);
    assert.equal(E('2 ** 3'), 8);
    assert.equal(E('-2 ^ 2'), -4);
    assert.equal(E('10 % 4'), 2);
    assert.equal(E('1.5e-3 * 2'), 0.003);
    assert.equal(E('.5 + .25'), 0.75);
});

test('comparison, logic, ternary, strings and arrays', () => {
    assert.equal(E('3 > 2 && 2 >= 2 && 1 < 2 && 1 <= 1'), true);
    assert.equal(E('1 == 2 || !(1 != 1)'), true);
    assert.equal(E("x > 1 ? 'big' : 'small'", { x: 0 }), 'small');
    assert.equal(E("'2' == 2"), true);
    assert.equal(E("'a' + 'b'"), 'ab');
    assert.deepEqual(plain(E('[1, 2, 1 + 2]')), [1, 2, 3]);
    assert.equal(E('a[1]', { a: [4, 5] }), 5);
    assert.equal(E('includes(a, 2)', { a: [1, 2] }), true);
    assert.equal(E("sameSet(['a','b'], ['b','a'])"), true);
    assert.equal(E('a == b', { a: ['x', 'y'], b: ['y', 'x'] }), true);
});

test('names, dotted members, constants and functions', () => {
    assert.equal(E('rx.MA * 2', { rx: { MA: 2.016 } }), 4.032);
    assert.equal(E('o.list.length', { o: { list: [1, 2, 3] } }), 3);
    assert.equal(E('get(o, k)', { o: { en: 1 }, k: 'en' }), 1);
    assert.ok(Math.abs(E('NA') - 6.022e23) < 1e21);
    assert.equal(E('log(1000)'), 3);
    assert.ok(Math.abs(E('ln(exp(2))') - 2) < 1e-12);
    assert.equal(E('round(1.23456, 2)'), 1.23);
    assert.equal(E('sig(0.0123456, 3)'), 0.0123);
    assert.equal(E('min(3, 1, 2) + max([4, 9])'), 10);
    assert.equal(E('argmax([3, 9, 1])'), 1);
    assert.equal(E("argmax([3, 9, 1], ['a','b','c'])"), 'b');
    assert.equal(E('host.pH + 1', {}, { get: n => (n === 'pH' ? 7 : undefined) }), 8);
    assert.equal(E('host.missing', {}, null), undefined);
});

test('evaluator rejects unsafe or malformed input', () => {
    for (const bad of ['constructor', 'a.__proto__', 'a.constructor', 'a.prototype', 'alert(1)', 'Function("x")',
        'this', 'a = 1', '1 +', '(1', "'open", 'x; y', '`t`', '{}', 'a => a']) {
        assert.throws(() => E(bad, { a: {} }), `should reject: ${bad}`);
    }
    assert.throws(() => E('undefinedName'), /Unknown name/);
    assert.throws(() => E('1+'.repeat(1500) + '1'), /too long/);
    assert.throws(() => E('('.repeat(200) + '1' + ')'.repeat(200)), /deep/);
    // Prototype methods are not reachable through members either.
    assert.equal(E('a.toString', { a: {} }), undefined);
    assert.equal(E("get(a, 'hasOwnProperty')", { a: {} }), undefined);
});

test('refs lists names read', () => {
    assert.deepEqual(plain(CI.expr.refs('host.pH > Ve && abs(x) < 1')).sort(), ['Ve', 'host.pH', 'x']);
});

test('seeded RNG is deterministic and well spread', () => {
    const a = CI.makeRng(42), b = CI.makeRng(42), c = CI.makeRng(43);
    const sa = Array.from({ length: 50 }, a), sb = Array.from({ length: 50 }, b), sc = Array.from({ length: 50 }, c);
    assert.deepEqual(sa, sb);
    assert.notDeepEqual(sa, sc);
    assert.ok(sa.every(x => x >= 0 && x < 1));
    const mean = Array.from({ length: 5000 }, CI.makeRng('spread')).reduce((s, x) => s + x, 0) / 5000;
    assert.ok(Math.abs(mean - 0.5) < 0.02, `mean ${mean}`);
    assert.equal(CI.hashSeed('abc'), CI.hashSeed('abc'));
});

test('rollParams: same seed → same params, grid and constraints respected', () => {
    const def = {
        id: 'demo', params: [
            { name: 'c', min: 0.04, max: 0.12, step: 0.001 },
            { name: 'pick', choices: ['a', 'b', 'c'] },
            { name: 'fixed', value: 25 },
            { name: 'twice', expr: 'c * 2' },
        ], constraints: ['c > 0.05'],
    };
    const p1 = CI.rollParams(def, 7), p2 = CI.rollParams(def, 7);
    assert.deepEqual(p1, p2);
    const seen = new Set();
    for (let s = 1; s <= 200; s++) {
        const p = CI.rollParams(def, s);
        assert.ok(p.c > 0.05 && p.c <= 0.12, `c=${p.c}`);
        assert.equal(Number(p.c.toFixed(3)), p.c);
        assert.equal(p.twice, p.c * 2);
        assert.equal(p.fixed, 25);
        seen.add(p.c);
    }
    assert.ok(seen.size > 30, 'seeds should vary the unknown');
    assert.notDeepEqual(CI.rollParams({ ...def, id: 'other' }, 7).c === p1.c && CI.rollParams({ ...def, id: 'x2' }, 7).c === p1.c, true);
});

test('tolerance checks', () => {
    assert.equal(CI.checkNumber(20.05, 20, { abs: 0.051 }), true);
    assert.equal(CI.checkNumber(20.06, 20, { abs: 0.051 }), false);
    assert.equal(CI.checkNumber(1.019, 1, { rel: 0.02 }), true);
    assert.equal(CI.checkNumber(1.021, 1, { rel: 0.02 }), false);
    assert.equal(CI.checkNumber(1.03, 1, { rel: 0.02, abs: 0.05 }), true, 'either tolerance passes');
    assert.equal(CI.checkNumber(1.009, 1), true, 'default 1 %');
    assert.equal(CI.checkNumber(-0.0005, 0, { abs: 0.001 }), true);
    assert.equal(CI.checkNumber(0.1, 0, { rel: 0.5 }), false, 'rel of zero is exact');
    assert.equal(CI.checkNumber(NaN, 1, { abs: 1 }), false);
    assert.equal(CI.checkNumber('2', 2, { abs: 0 }), true);
    // floating point noise does not fail an exact integer answer
    assert.equal(CI.checkNumber(0.3, 0.1 + 0.2, { abs: 0 }), true);
});

test('number parsing and formatting', () => {
    assert.equal(CI.parseNumber('0,080'), 0.08);
    assert.equal(CI.parseNumber('−2.5'), -2.5);
    assert.equal(CI.parseNumber('1.2e-3'), 0.0012);
    assert.equal(CI.parseNumber('1.2 x 10^-3'), 0.0012);
    assert.equal(CI.parseNumber('1.2×10⁻³'), 0.0012);
    assert.ok(Number.isNaN(CI.parseNumber('')));
    assert.ok(Number.isNaN(CI.parseNumber('12abc')));
    assert.equal(CI.formatNumber(20, '2'), '20.00');
    assert.equal(CI.formatNumber(0.08, '3s'), '0.0800');
    assert.equal(CI.formatNumber(1.8e-5, 'e2'), '1.8 × 10⁻⁵');
    assert.equal(CI.template('V = {Ve|2} mL, c = {c}', { Ve: 20, c: 0.08 }), 'V = 20.00 mL, c = 0.08');
    assert.equal(CI.template('{nope}', {}), '…');
});

test('validate() reports schema problems', () => {
    assert.ok(CI.validate({}).length > 3);
    const errs = CI.validate({
        id: 'Bad Id', title: 't', tool: 'x', summary: 's', curriculum: { XYZ: ['1'] }, params: [{ name: 'a', value: 1 }],
        stages: [{ id: 's', title: 't', prompt: 'p', inputs: [{ id: 'a', type: 'number', label: 'L', answer: 'host.v +' }] }],
        quiz: [],
    });
    const text = errs.join('\n');
    assert.match(text, /id: lower-case slug/);
    assert.match(text, /framework must be/);
    assert.match(text, /clashes/);
    assert.match(text, /quiz: 3–5 items/);
});

test('investigations/index.json lists every definition', () => {
    const idx = JSON.parse(readFileSync(path.join(DIR, 'index.json'), 'utf8'));
    assert.deepEqual([...idx.investigations].sort(), DEFS.map(d => d.def.id).sort());
    assert.ok(DEFS.length >= 11);
    for (const [alias, id] of Object.entries(idx.aliases || {})) assert.ok(idx.investigations.includes(id), alias);
});

for (const { file, def } of DEFS) {
    test(`schema + evaluation: ${file}`, () => {
        assert.equal(file, `${def.id}.json`);
        assert.deepEqual(plain(CI.validate(def)), []);
        const numericQuiz = def.quiz.filter(q => q.type === 'number');
        assert.ok(def.quiz.length >= 3 && def.quiz.length <= 5 && numericQuiz.length >= 1);
        // Every param-only answer, check and template resolves for many seeds.
        const hostFree = src => typeof src === 'number' || !CI.expr.refs(String(src)).some(r => r.startsWith('host.'));
        for (let seed = 1; seed <= 40; seed++) {
            const p = CI.rollParams(def, seed);
            assert.deepEqual(CI.rollParams(def, seed), p, 'deterministic');
            const scope = { ...p };
            for (const stage of def.stages) {
                for (const inp of stage.inputs || []) {
                    if ('answer' in inp && inp.type === 'number' && hostFree(inp.answer)) {
                        const v = E(inp.answer, scope);
                        assert.ok(Number.isFinite(v), `${stage.id}.${inp.id} seed ${seed} → ${v}`);
                        scope[inp.id] = v;     // later stages may use a correct earlier answer
                    } else if ('answerExpr' in inp && hostFree(inp.answerExpr)) {
                        const v = E(inp.answerExpr, scope);
                        const values = inp.options.map(o => String(o.value));
                        for (const x of (Array.isArray(v) ? v : [v])) assert.ok(values.includes(String(x)), `${stage.id}.${inp.id} seed ${seed}: "${x}" not an option`);
                        scope[inp.id] = v;
                    } else if ('answer' in inp && inp.type !== 'number') {
                        scope[inp.id] = inp.answer;
                    } else {
                        scope[inp.id] = 1;
                    }
                }
                for (const str of [stage.prompt, stage.success, ...(stage.hints || []), stage.offline && stage.offline.prompt].filter(Boolean)) {
                    assert.ok(!CI.template(str, scope, null, '⟂').includes('⟂'), `${stage.id} template seed ${seed}: ${str}`);
                }
                for (const c of stage.checks || []) if (hostFree(c.expr)) E(c.expr, scope);
            }
            for (const q of def.quiz) {
                if (q.type === 'number') {
                    const v = E(q.answer, scope);
                    assert.ok(Number.isFinite(v), `quiz ${q.id} seed ${seed} → ${v}`);
                } else if ('answerExpr' in q) {
                    const v = E(q.answerExpr, scope);
                    assert.ok(q.options.some(o => String(o.value) === String(v)), `quiz ${q.id} seed ${seed}`);
                }
                assert.ok(!CI.template(q.prompt, scope, null, '⟂').includes('⟂'), `quiz ${q.id} prompt seed ${seed}`);
            }
        }
        // Self-contained: every stage that needs the host either has an offline fallback or is optional.
        for (const stage of def.stages) {
            const needsHost = stage.requiresHost || (stage.checks || []).some(c => !hostFree(c.expr)) ||
                (stage.inputs || []).some(i => ('answer' in i && !hostFree(i.answer)) || ('answerExpr' in i && !hostFree(i.answerExpr)));
            if (needsHost) assert.ok(stage.offline || stage.optional, `${stage.id} needs host but has no offline/optional path`);
        }
        // Curriculum tags cover all four frameworks.
        for (const fw of ['NGSS', 'AP', 'IB', 'GCSE']) assert.ok(def.curriculum[fw], `${fw} tag`);
    });
}

// curriculum.json and the "Model & sources" quizzes in model-sources.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadScripts, source, ROOT } from './load.mjs';

const CUR = JSON.parse(readFileSync(path.join(ROOT, 'curriculum.json'), 'utf8'));
const TOOL_PAGES = ['periodic-table', 'viewer', 'mo-diagram', 'spectroscopy', 'nuclear', 'organic', 'mol3d',
    'reaction-lab', 'stoichiometry', 'mechanisms', 'titration', 'electrochem', 'crystal', 'gas-laws', 'equilibrium',
    'kinetics', 'calorimetry', 'solubility', 'phases'];

function loadQuizzes() {
    const window = {};
    const document = { readyState: 'complete', querySelector: () => null, currentScript: null };
    const ctx = vm.createContext({ window, document, location: { pathname: '/none.html' }, console, CustomEvent: class {} });
    vm.runInContext(source('model-sources.js'), ctx, { filename: 'model-sources.js' });
    return JSON.parse(JSON.stringify(window.ChemModelSources.quizzes));
}
const QUIZZES = loadQuizzes();
const { ChemInvestigate: CI } = loadScripts(['investigate.js'], ['ChemInvestigate']);

test('every tool page has a valid 3–5 item quiz with a numeric item', () => {
    assert.deepEqual(Object.keys(QUIZZES).sort(), [...TOOL_PAGES].sort());
    for (const [tool, items] of Object.entries(QUIZZES)) {
        assert.deepEqual(JSON.parse(JSON.stringify(CI.validateQuiz(items, tool))), [], tool);
        assert.ok(items.length >= 3 && items.length <= 5, tool);
        assert.ok(items.some(q => q.type === 'number' && q.tolerance), `${tool}: numeric item with a tolerance`);
        items.forEach(q => { assert.ok(q.explanation, `${tool}/${q.id} explanation`); assert.ok(!/[{}]/.test(q.prompt + q.explanation), `${tool}/${q.id}: no template braces`); });
    }
});

// Independent recomputation of the numeric answers (textbook constants).
const R = 8.314, F = 96485, NA = 6.02214076e23;
const EXPECTED = {
    'titration/q1': 25.00 * 0.100 / 0.125,
    'titration/q2': -Math.log10(1.8e-5),
    'electrochem/q1': 0.34 - -0.76,
    'electrochem/q2': -2 * F * 1.10 / 1000,
    'electrochem/q3': 0.05916 / 2 * Math.log10(1.0 / 0.010),
    'electrochem/q4': 2.00 * 965 / F / 2 * 63.55,
    'reaction-lab/q1': 436 + 242 - 2 * 431,
    'reaction-lab/q2': 2 * -285.8,
    'reaction-lab/q5': Math.exp(50000 / R * (1 / 300 - 1 / 310)),
    'organic/q2': 2 * 6 + 2,
    'organic/q3': (2 * 6 + 2 - 6) / 2,
    'mol3d/q5': Math.acos(-1 / 3) * 180 / Math.PI,
    'spectroscopy/q3': 0.450 / (15000 * 1.00),
    'viewer/q1': 3 - 0 - 1,
    'viewer/q3': 2 * 3 ** 2,
    'viewer/q5': 7 - (4 * 0.35 + 2 * 0.85),
    'crystal/q1': 8 / 8 + 6 / 2,
    'crystal/q3': Math.PI / 6,
    'crystal/q4': 4 * 63.55 / (NA * (361.5e-10) ** 3),
    'stoichiometry/q1': 40.08 + 12.01 + 3 * 16.00,
    'stoichiometry/q3': Math.min(4.0 / 2.016 / 2, 16.0 / 32.00) * 2 * 18.02,
    'stoichiometry/q4': 15.3 / 18.0 * 100,
    'equilibrium/q2': (() => { const r = Math.sqrt(50); const x = r / (2 + r); return 2 * x; })(),
    'equilibrium/q3': 1 / 50,
    'gas-laws/q1': 0.082057 * 273.15,
    'gas-laws/q2': 1.0 * 2.0 / 0.50,
    'gas-laws/q3': 3.00 * 400 / 300,
    'gas-laws/q4': 2.00 * 10.0 / (0.08206 * 300),
    'kinetics/q1': Math.LN2 / 0.0230,
    'kinetics/q3': 0.5 ** 3,
    'calorimetry/q1': 100.0 * 4.184 * 5.00,
    'calorimetry/q2': -(100 * 4.184 * 6.70) / 0.0500 / 1000,
    'calorimetry/q3': 100.0 * 4.184 * 3.6 / (50.0 * 76.4),
    'calorimetry/q5': 10.0 * 2.50,
    'solubility/q1': Math.sqrt(1.8e-10),
    'solubility/q2': Math.cbrt(3.9e-11 / 4),
    'solubility/q3': 1.8e-10 / 0.10,
    'phases/q3': Math.exp(-40700 / R * (1 / 363.15 - 1 / 373.15)),
    'mo-diagram/q1': (8 - 4) / 2,
    'mo-diagram/q3': (7 - 2) / 2,
    'nuclear/q1': 5730 * Math.log2(1 / 0.25),
    'nuclear/q2': Math.LN2 / 8.02,
    'nuclear/q5': 100 * 0.5 ** 4,
};

test('numeric quiz answers agree with an independent calculation, within the tolerance', () => {
    for (const [key, value] of Object.entries(EXPECTED)) {
        const [tool, id] = key.split('/');
        const q = QUIZZES[tool].find(x => x.id === id);
        assert.ok(q && q.type === 'number', key);
        const ans = CI.expr.evaluate(q.answer, {});
        assert.ok(CI.checkNumber(value, ans, q.tolerance), `${key}: stored ${ans}, computed ${value}`);
    }
});

test('curriculum.json tags every tool page and investigation with known tags', () => {
    assert.deepEqual(Object.keys(CUR.tools).sort(), [...TOOL_PAGES].sort());
    const known = (fw, tag) => CUR.frameworks[fw] && Object.prototype.hasOwnProperty.call(CUR.frameworks[fw].tags, tag);
    assert.deepEqual(Object.keys(CUR.frameworks.AP.tags), Array.from({ length: 9 }, (_, i) => `Unit ${i + 1}`));
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) assert.ok(known('NGSS', `HS-PS1-${n}`));
    for (const [tool, t] of Object.entries(CUR.tools)) {
        assert.equal(t.page, `${tool}.html`);
        assert.equal(t.quiz, `quiz/${tool}`);
        assert.ok(Object.keys(t.curriculum).length >= 3, tool);
        for (const [fw, tags] of Object.entries(t.curriculum)) tags.forEach(tag => assert.ok(known(fw, tag), `${tool}: ${fw} ${tag}`));
    }
});

test('investigation tags in curriculum.json mirror investigations/*.json', () => {
    const dir = path.join(ROOT, 'investigations');
    const defs = readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'index.json').map(f => JSON.parse(readFileSync(path.join(dir, f), 'utf8')));
    assert.deepEqual(Object.keys(CUR.investigations).sort(), defs.map(d => d.id).sort());
    for (const d of defs) {
        assert.deepEqual(CUR.investigations[d.id].curriculum, d.curriculum, d.id);
        assert.equal(CUR.investigations[d.id].tool, d.tool);
        if (CUR.tools[d.tool]) assert.ok(CUR.tools[d.tool].investigations.includes(d.id), `${d.tool} lists ${d.id}`);
        for (const [fw, tags] of Object.entries(d.curriculum)) tags.forEach(tag => assert.ok(Object.prototype.hasOwnProperty.call(CUR.frameworks[fw].tags, tag), `${d.id}: ${fw} ${tag}`));
    }
});

# Guided investigations

`investigate.js` + `investigate.css` run data-driven investigations defined in
`investigations/<id>.json`. One engine serves every tool; each tool only supplies a
small **host adapter** so investigation stages can read and drive the simulator.

- Hub: `learn.html` lists every investigation (from `investigations/index.json`) with curriculum filters and progress badges.
- Standalone runner: `learn.html?investigation=<id>` runs any investigation with no simulator. Stages that need the tool use their `offline` text, or can be skipped.
- In a tool: `<tool>.html?investigation=<id>&seed=<n>[&teacher=1]`.
- Glossary: `glossary.json`, `glossary.html` and `glossary-lookup.js` (`ChemGlossary.get(term)`).

## Wiring a tool (about 30 lines)

1. Load the engine: `<link rel="stylesheet" href="investigate.css">` and `<script src="investigate.js"></script>`, placed before the tool script.
2. Add an empty container where the investigation should appear, e.g. `<section id="investigation"></section>` above the tool layout.
3. Write a host adapter and call `ChemInvestigate.fromURL`.

```js
// In titration.js, after the simulator is set up.
const listeners = new Set();
let unknown = null, locked = false;

const host = {
    // Read live simulator values. Names are listed in the JSON's hostValues (direction get/both).
    get(name) {
        switch (name) {
            case 'volumeAdded': return volAdded;                       // mL
            case 'pH': return dataPoints[dataPoints.length - 1].ph;
            default: return undefined;
        }
    },
    // Drive the simulator. Names are listed in hostValues (direction set/both).
    // Ignore names you do not know, including the engine's own '$stage'.
    set(name, value) {
        switch (name) {
            case 'analyte': anSel.value = value; updateTitrants(); break;
            case 'unknownConcentration': unknown = value; locked = true; lockSetupControls(); reset(); break;
            case 'burette': setBuretteEnabled(Boolean(value)); break;
            case '$stage': /* 'predict' | 'measure' | … | 'quiz' | 'done' */ break;
        }
    },
    // Subscribe to changes. Call cb() whenever a readable value changes.
    on(event, cb) {
        if (event !== 'change') return () => {};
        listeners.add(cb);
        return () => listeners.delete(cb);
    },
};
// Call this wherever readable state changes (e.g. at the end of addTitrant/reset):
function notifyHost() { listeners.forEach(cb => cb()); }

ChemInvestigate.fromURL({
    container: '#investigation',
    host,
    exitHref: 'titration.html',          // "Free exploration" link
}).then(ctrl => { if (ctrl) document.body.classList.add('in-investigation'); });
```

`fromURL` returns `null` when the URL has no `?investigation=`, so the call is safe on every page load.
When the seed is missing it adds a random one to the URL, so reloading keeps the same unknown.

### Host-adapter contract

| Method | Required | Meaning |
|---|---|---|
| `get(name) → value` | for stages that read the tool | Current value of a readable host value. Return `undefined` if it is not available yet. |
| `set(name, value)` | for `setup` / `onEnter` / `onComplete` | Apply a value. Must ignore unknown names. The engine also sends `$stage` (the stage id, `'quiz'` or `'done'`). |
| `on('change', cb) → unsubscribe` | optional | Call `cb()` after readable values change, so the live readouts refresh. |
| `connected` | optional | Set to `false` to make the engine treat the host as absent. |

Adapter errors are caught and logged; they never break the investigation.
`setup` values are sent once at mount. Each stage's `onEnter` values are sent when the stage unlocks, and its `onComplete` values when it is passed.
Per-investigation names and meanings are in each JSON file's `hostValues`. Use those exact names.

### Lower-level API

```js
const ctrl = ChemInvestigate.mount(containerEl, definition, {
    seed: 42,               // number or string; same (id, seed) → same unknown everywhere
    host,                   // adapter above (optional)
    teacher: false,         // answer key, parameter table, class-link builder
    exitHref, exitLabel,    // optional exit link in the header
    siteBase: '',           // prefix for tool-page links (only needed for nested pages)
    onComplete: ({ id, seed, score, answers, quiz }) => {},
});
ctrl.params; ctrl.stage; ctrl.answers; ctrl.refresh(); ctrl.summary(); ctrl.destroy();
ChemInvestigate.load(id)            // → Promise<definition>; resolves aliases from index.json
ChemInvestigate.list()              // → Promise<definition[]>
ChemInvestigate.validate(def)       // → string[] of schema errors
ChemInvestigate.rollParams(def, seed)
ChemInvestigate.expr.evaluate(src, scope, host)
ChemInvestigate.progress.get(id)    // { id, completed, score (0–1), attempts, ts } | null
```

**Standalone quizzes** (the "Check your understanding" block on each tool's Model & sources panel):

```js
ChemInvestigate.quiz(containerEl, items, { id: 'quiz/kinetics', title, intro, passMark: 0.6 });
ChemInvestigate.validateQuiz(items)          // → string[] of schema errors
```

Items use the investigation quiz schema (no params, no host). The quiz data for all 19 tool pages lives in `model-sources.js` (`quizzes`); `chemverse.js` loads that file on tool pages that do not list it. Results go to `ChemVerse.progress` as `quiz/<tool>` (`score` = best fraction right, `completed` = passed).

**PDF summary:** "Download PDF" next to "Download summary" builds a PDF from `ctrl.summaryData()` with `ChemInvestigate.summaryPdf(data)` and `pdf-lite.js` (loaded on demand, no network; `tests/unit/pdf-lite.test.mjs`). The lab notebook has "Export PDF" too.

**Curriculum:** `curriculum.json` maps every tool and investigation to NGSS, AP, IB and GCSE. Investigation tags must match the JSON files (unit-tested). `ChemVerse.curriculum` loads it and draws the tag and progress strip on tool pages and the landing tiles.

**Shortcut for tool pages:** `ChemVerse.investigate({ exitHref: 'kinetics.html' })` (in `chemverse.js`) does nothing without `?investigation=`; otherwise it lazy-loads `investigate.css`/`investigate.js`, uses `window.ChemVerseHost` as the host and calls `fromURL`. Crystal, stoichiometry, kinetics and equilibrium use it.

**Progress** has one store for the whole site: `localStorage['chemverse.progress']` = `{ [id]: { id, completed, score, attempts, ts } }`.
`ChemVerse.progress` (chemverse.js) owns it (`update`, `record`, `get`, `all`, `map`, `clear`); `ChemInvestigate.progress` delegates to it when the page loads chemverse.js and falls back to the same key and shape otherwise. Tool challenges record there too (e.g. `kinetics/mystery-order`). Old `chemverse:progress` records are migrated on first read.
`score` is the best score as a fraction (0 to 1). `attempts` counts runs where the student submitted at least one answer.

**Score** is the stages answered right first time plus quiz items right, divided by the graded stages plus quiz items. Skipped stages are left out.

**Teacher mode** (`?teacher=1`) shows each input's answer and tolerance, the parameter values for the seed, and a class-link builder (seed field, "New seed", "Copy class link").
Everyone gets "Print worksheet" (print CSS hides the rest of the page and shows every stage) and "Download summary" (a text file of the student's answers, attempts, hints and quiz).

## Porting the titration investigation

`investigations/titration-unknown-acid.json` reproduces the hard-coded flow in `titration.js` (predict → measure → calculate, with the same feedback text), but with a seeded unknown between 0.040 and 0.120 M.
`index.json` maps the old id `unknown-acid` to it, so `titration.html?investigation=unknown-acid` keeps working through `fromURL`.
Host values it needs:

- **get:** `volumeAdded` and `pH`.
- **set:** `analyte`, `titrant`, `analyteVolume`, `titrantConcentration`, `unknownConcentration` (show "Unknown" and lock the setup controls), and `burette` (enable or disable the add and reset buttons).

Hide the equivalence-point readouts while `unknownConcentration` is set.
The element ids used by `tests/chemistry_smoke.py::test_guided_investigation` change. Update that test to use the engine's labels: "Predicted equivalence volume", "Record", "Measured equivalence volume", "Check", "Mole relationship at equivalence" and "Acid concentration". Feedback appears in `li[data-stage=…] .ci-feedback`.

## Definition schema

```jsonc
{
  "id": "titration-unknown-acid",        // slug, equals the file name
  "aliases": ["unknown-acid"],           // optional old ids (mirror them in index.json "aliases")
  "title": "…", "summary": "…",          // summary is shown on the Learn hub
  "tool": "titration",                   // tool id (may be a planned tool)
  "toolLabel": "Titration",              // display name
  "toolPage": "titration.html",          // or null when no tool page exists yet
  "level": "Introductory", "minutes": 20,
  "curriculum": { "NGSS": ["HS-PS1-7"], "AP": ["Unit 4"], "IB": ["R2.1"], "GCSE": ["Quantitative chemistry"] },
  "intro": "Templated text shown under the title.",
  "params": [                            // rolled in order; later ones may use earlier ones
    { "name": "Ca", "label": "Acid (M)", "min": 0.04, "max": 0.12, "step": 0.001, "format": "3" },
    { "name": "Va", "value": 25 },
    { "name": "metal", "choices": [ { "name": "Copper", "Z": 4 }, { "name": "Iron", "Z": 2 } ] },
    { "name": "Ve", "expr": "round(Ca*Va/Ct, 2)", "decimals": 2 }
  ],
  "constraints": ["abs(Ca - 0.080) > 0.004"],   // re-roll (deterministically) until all are true
  "hostValues": {
    "volumeAdded": { "direction": "get", "type": "number", "unit": "mL", "description": "…" },
    "burette":     { "direction": "set", "type": "boolean", "description": "…" }
  },
  "setup": { "burette": "false" },       // host.set at mount; values are expressions
  "stages": [ {
    "id": "measure", "title": "Measure",
    "prompt": "Paragraphs separated by blank lines. {Ve|2} placeholders.",
    "table": { "caption": "…", "columns": ["Exp", "[A]"], "rows": [["1", "{a0|2}"]] },  // optional
    "requiresHost": true,                // implied when any check/answer reads host.*
    "offline": { "prompt": "Shown without a simulator; host checks are skipped." },
    "optional": true,                    // show a Skip button
    "live": [ { "label": "pH", "expr": "host.pH", "format": "2", "unit": "" } ],
    "checks": [ { "expr": "host.volumeAdded >= Ve", "fail": "Keep going." } ],  // preconditions, in order
    "inputs": [
      { "id": "measured", "type": "number", "label": "…", "unit": "mL",
        "answer": "Ve", "tolerance": { "abs": 0.051 } ,        // or { "rel": 0.02 } or both (either passes)
        "accept": "value > 0", "reject": "…",                  // ungraded validation instead of answer
        "wrong": "Shown when wrong.",
        "mistakes": [ { "if": "abs(value - expected*1000) < 1", "feedback": "Units!" } ],
        "help": "Hint under the field", "format": "2" },
      { "id": "rel", "type": "choice", "display": "select", "placeholder": "Choose…", "label": "…",
        "options": [ { "value": "equal", "label": "…" } ], "answer": "equal" },
      { "id": "shifts", "type": "multi", "label": "…", "options": [ … ], "answerExpr": "rx.right" }
    ],
    "hints": ["Revealed one at a time."],
    "success": "Templated success feedback.",
    "onEnter": { "burette": "true" }, "onComplete": { "burette": "false" }
  } ],
  "quiz": [                              // 3–5 items, at least one numeric
    { "id": "q1", "type": "number", "prompt": "…", "answer": "Ca*10/Ct", "tolerance": { "rel": 0.03 }, "explanation": "…" },
    { "id": "q2", "type": "choice", "prompt": "…", "options": [ … ], "answer": "7" }
  ]
}
```

- Input ids become names in later expressions, so they must not clash with param names.
- Choice and multi `answer` values are literal; `answerExpr` is an expression that returns an option value (or an array for multi).
- Number `answer` is always an expression.
- Quiz items that read `host.*` are hidden when no simulator is connected.
- A stage that reads the host must have `offline` or `optional: true`, so every investigation completes without its tool. `tests/unit/investigate.test.mjs` enforces this.

### Expressions (safe evaluator, no `eval`)

- **Values:** numbers (`1.5e-3`), strings (`'hcl'`), arrays (`[1, 2]`) and indexing (`set.el[3]`).
- **Names:** params, earlier answers, `value` (the student's input, in `accept` and `mistakes`), `expected` (in `mistakes`), dotted members (`rx.MA`) and `host.<name>`. Only own properties are readable; `__proto__`, `constructor` and `prototype` are rejected.
- **Operators:** `+ - * / % ^ (**)`, `== != < <= > >=`, `&& || !`, and `a ? b : c`. `==` compares numbers and numeric strings loosely, and arrays as sets.
- **Constants:** `PI`, `NA`, `R`, `F`, `Kw`, `true`, `false` and `null`.
- **Functions:** `abs sqrt exp ln log log10 floor ceil sin cos pow min max round(x, n) sig(x, n) num str get(obj, key) len includes(arr, x) sameSet(a, b) within(a, b, tol) withinRel(a, b, rel) argmax(arr[, keys]) argmin(arr[, keys])`.

**Templates:** `{expr}` or `{expr|fmt}`, where `fmt` is `3` (3 decimals), `3s` (3 significant figures) or `e3` (scientific notation, 3 s.f.). An unresolved placeholder shows `____`.

**Validation:** `ChemInvestigate.validate(def)` checks the schema, compiles every expression and template, and checks that host names used match `hostValues`.
`node --test tests/unit/*.test.mjs` runs it on every file and evaluates all answers for 40 seeds.
Remember to add new files to `investigations/index.json`.

## Host values by investigation

| Investigation | Tool | get | set |
|---|---|---|---|
| titration-unknown-acid | titration | volumeAdded, pH | analyte, titrant, analyteVolume, titrantConcentration, unknownConcentration, burette |
| weak-acid-pka-half-equivalence | titration | volumeAdded, pH | analyte (`'weak-acid'`), titrant, analyteVolume, titrantConcentration, unknownConcentration, unknownKa |
| nernst-concentration-cell | electrochem | ecell | anodeMetal, cathodeMetal, anodeConcentration, cathodeConcentration |
| ir-functional-group | spectroscopy | — | molecule, hideName |
| limiting-reagent | stoichiometry | — | reaction (`water` etc. map to the tool's presets), massA, massB |
| rate-law-order | kinetics | — | concentrationA (sets [A]₀), concentrationB (ignored: one-reactant model) |
| le-chatelier | equilibrium | — | reaction (`haber`/`n2o4`/`hi`; `contact` has no preset) |
| crystal-density | crystal | — | lattice (`sc`/`bcc`/`fcc`/`hcp`/`diamond`) |
| vsepr-prediction | mol3d | — | molecule (e.g. `H2O`) |
| sn1-vs-sn2 | mechanisms | — | mechanism (`sn1`/`sn2`) |
| periodic-trend | periodic-table | selected, selectedValue | property (`electronegativity`/`ionizationEnergy`/`covalentRadius`) |

Every value's meaning is in that JSON's `hostValues[name].description`.

## Glossary lookup for explain tooltips

```js
// <script src="glossary-lookup.js"></script>
ChemGlossary.ready.then(() => {
    const e = ChemGlossary.get('pKa');      // by id, term or alias (case-insensitive)
    if (e) ChemExplain.register('#pka-val', e.term, escapeHTML(e.short));
});
ChemGlossary.url('buffer');                 // "glossary.html#buffer"
```

Each entry has `{ id, term, topic, short, long, related: [term], tools: [toolId], aliases? }`. The text is plain, with no HTML.
The glossary page supports `#<id>` deep links plus `?q=` and `?topic=` filters.

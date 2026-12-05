# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**ChemVerse** is an interactive chemistry education web application. It is pure vanilla JavaScript — no framework, no bundler, no transpiler.

## Commands

### Local Development
```bash
# Serve locally from the project root
python3 -m http.server 8080
```

### Tests (all must pass before a commit)
```bash
npm ci                         # dev tools only: ESLint, axe-core
npm run lint                   # ESLint flat config (eslint.config.mjs)
npm run test:unit              # node --test tests/unit/*.test.mjs (maths, investigations, sw manifest, tool parity)
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome python3 tests/run_all.py   # every browser test
```
- `tests/harness.py` (`ChemTestCase`): local server + headless Chromium; external HTTPS blocked; any page error fails the test.
- `tests/test_<tool>.py` per tool; `tests/chemistry_smoke.py` cross-tool smoke; `tests/test_integration.py` hand-offs, investigations-in-tools, progress, notebook, landing page.
- `tests/test_a11y.py` is the accessibility release gate: axe-core (from `node_modules/axe-core`) on every page, no serious/critical WCAG 2.2 A/AA violations; no horizontal scroll at 390 px; keyboard Tools menu on a phone. New pages are picked up automatically.

### Service-worker precache list
`sw.js` precaches every shipped file. The list is generated: after adding/removing a site file run `node scripts/build-sw-manifest.mjs` and bump `VERSION` in `sw.js`. `tests/unit/sw-manifest.test.mjs` fails if a root site file is missing. The Pages deploy stages files with the same script (`--stage _site`): root html/js/css/json/webmanifest + `data/`, `orbitals/`, `investigations/`, `icons/`, `vendor/`, `media/` (never `tests/`, `docs/`, `scripts/`, `node_modules/`).

## Architecture

### Web Source
- The site is served directly from the repository root using the HTML, JavaScript, CSS, and `media/` files.

### Shared Layer
- `chemverse.js` — The platform kit; every page loads it first in `<head>` and it defines `window.ChemVerse`:
  `canvas` (HiDPI setup, on-demand `loop`, `a11y` summaries), `palette` (colours from `ui.css` tokens), `chart` (axes/ticks/lines), `state` (URL state read/write), `prefs` (localStorage, reduced motion), `links.to(tool, params)`, `fmt`, `esc`, `shortcuts`,
  `progress` (one store, `localStorage['chemverse.progress']` = `{id: {id, completed, score, attempts, ts}}`; investigate.js and learn.js use it),
  `investigate(opts)` (mounts `?investigation=` on a tool page, lazy-loads `investigate.js/css`, defaults `host` to `window.ChemVerseHost`),
  `notebook` (`add({tool, title, data, url, image})`, `list`, `update`, `remove`, `exportJSON`, `importJSON`, `toMarkdown`, `snapshot`, `saveCurrent`; capped in size), and lazy data getters (`elements`, `reactions`, `srp`, `records`, `core`, `explain`). It also registers `sw.js`.
- `window.ChemVerseHost` — Optional per-tool adapter `{ tool, get(name?), set(name, value), on('change', cb) }`. `get()` with no name returns a snapshot of the readouts (the notebook stores it); investigations read/drive the tool through it.
- `chem-core.js` (`ChemCore`) — pure chemistry maths shared with the unit tests. `element-properties.js` (`window.ChemElementProps`) — sourced trend data (χ, IE₁, radius, EA, density, mp, room-temperature structure) used by the periodic table and the orbital viewer. `molecule-records.js`, `molecules-3d.js`, `reaction-thermo.js`, `reaction-energy.js`, `model-sources.js` (assumptions and citations).
- `data/` — Shared chemistry data as classic scripts (top-level `const`s, no imports). Each page loads only the modules its scripts read, before them:
  - `data/elements.js` — all 118 elements (`ALL_ELEMENTS`, `ELEMENTS_BY_Z`, `ELEMENT_CATEGORIES`, `MAX_VIEWABLE_Z`).
  - `data/bonding.js` — `ELECTRONEGATIVITY`, `COVALENT_RADII`, `BOND_ENERGIES`, `ELEMENT_PROPERTIES`, `MOLECULAR_SHAPES` (keyed by Z).
  - `data/reactions.js` — `LAB_ELEMENTS`, `PRESET_REACTIONS`.
  - `data/electrochem.js` — `STANDARD_REDUCTION_POTENTIALS`.
  - `data/util.js` — `escapeHTML` (pages normally use `ChemVerse.esc`).
  - A unit test (`tests/unit/shared-data.test.mjs`) fails if a page's script reads a data global without loading its module first. New globals go in `eslint.config.mjs` too.
- `ui.css` — The one design system for every page except the landing page: light tokens, liquid-glass classes, nav pill, form controls, panel/stage primitives. Each tool's own `*.css` only handles its layout and uses these tokens.
- `nav.js` — Injects the glass navigation pill (brand, page name, Tools menu, Home) into `.top-nav`, plus a skip link; creates the element if a page lacks one. **Add every new page to `GROUPS`** (Fundamentals / Build & React / Simulations / Physical Chemistry / Learn); `test_integration.py` checks this.
- `export.js` — Adds **Export image** (html2canvas PNG) and **Save to notebook** (`ChemVerse.notebook.saveCurrent()`, with a toast) to the nav on every tool page.
- `explain.js` — Shared explain mode (the "Explain" pill and tooltips). Tools register elements with `ChemExplain.register(selector, title, html)`; guard with `typeof ChemExplain !== 'undefined'` (it is a top-level `const`, so it is not on `window`).

### Landing page
- `index.html` is a **self-contained** single-page site (inline CSS, no `ui.css`/`nav.js`) with the same light design tokens as `ui.css`. Its images live in `media/` (real screenshots of the tools, a looping lattice video, and blurred "aura" copies). It must link every page (tested).
- Tool tiles: `.tile` (960x900 webp, `--ar:1.07`) or `.tile.wide` (about 1600x700, `--ar:2.29`, spans two columns); keep wide/narrow pairs so the dense grid has no holes.
- To refresh a screenshot, re-capture the tool page (Playwright, 1440x900 at 2x, nav hidden) and crop the tool's canvas to the same aspect ratio as the file it replaces.

### Module Pattern
Each chemistry tool is a **self-contained HTML + JS + CSS triplet** (e.g., `reaction-lab.html`, `reaction-lab.js`, `reaction-lab.css`). Modules share the `data/` scripts but manage their own state entirely in local JS variables.

### Chemistry Modules
| Module | File prefix | Key technique |
|--------|-------------|---------------|
| Periodic Table | `periodic-table` | DOM grid, property heatmaps from `element-properties.js`, hand-offs to viewer/crystal |
| Atomic Orbitals | `viewer` (`main.js`, `orbitals/*.js`) | Three.js point clouds, Slater Z_eff, radial plot, IE₁ Slater vs measured |
| MO Diagrams | `mo-diagram` | Canvas 2D diatomic MO filling, bond order, magnetism |
| Spectroscopy | `spectroscopy` | Canvas chart, IR / NMR / UV-Vis / MS |
| Nuclear Decay | `nuclear` | Canvas, stochastic decay, chains, binding energy |
| Organic Builder | `organic` | Canvas 2D, SMILES, IUPAC naming, VSEPR |
| 3D Molecular Viewer | `mol3d` | Three.js, CPK/space-fill/ball-stick, dipoles |
| Reaction Lab | `reaction-lab` | Canvas 2D drag-drop, Hess/bond-energy ΔH, kinetics |
| Stoichiometry | `stoichiometry` | Formula parser, limiting reagent, yields |
| Mechanisms | `mechanisms` | Canvas 2D, 6 mechanisms, energy profiles, SN1/SN2/E1/E2 predictor |
| Titration | `titration` | Canvas chart, α-fraction pH solver, indicators |
| Electrochemistry | `electrochem` | Canvas animation, Nernst, electrolysis |
| Crystal Viewer | `crystal` | Canvas 2D, metallic + ionic lattices, Miller planes, XRD; reads `?structure=` |
| Gas Laws | `gas-laws` | KMT particle box, van der Waals, Maxwell–Boltzmann |
| Equilibrium | `equilibrium` | ICE, Q vs K, Le Chatelier |
| Kinetics | `kinetics` | Integrated rate laws, Arrhenius |
| Calorimetry | `calorimetry` | q = mcΔT, bomb calorimeter, Hess puzzles |
| Solubility | `solubility` | Ksp, Q vs Ksp, common-ion |
| Phase Diagrams | `phases` | Phase diagrams, Clausius–Clapeyron |

Learning pages: `learn` (investigation hub), `glossary` (`glossary.json`, `glossary-lookup.js` → `ChemGlossary`), `notebook` (lab notebook).

### Investigation engine
- `investigate.js` (`window.ChemInvestigate`) + `investigate.css` run JSON investigations from `investigations/<id>.json` (list them in `investigations/index.json`). Schema, expression language and host-adapter contract: `docs/INVESTIGATIONS.md`.
- Every investigation's `toolPage` must mount it: the tool defines `window.ChemVerseHost` and calls `ChemVerse.investigate({ exitHref })` after init. `test_integration.py` opens each investigation in its tool; `tests/unit/investigate.test.mjs` validates every file for 40 seeds.

### Rendering
- **Three.js** (local import map) for the 3D modules (`mol3d`, `viewer`/`main.js`).
- **HTML5 Canvas 2D** + `requestAnimationFrame` for all 2D modules.
- No server backend — all chemistry calculations run in the browser.

### Design System (ui.css)
- Light, calm, one accent hue (`--accent` #2F5BEA). No dark mode. Tools sit in white framed "stage" cards; controls are white panels; glass (`.glass`, `.glass-dark`) floats over soft colour.
- Fonts: `Inter Tight` (headings), `Inter` (body), `JetBrains Mono` (code and data).
- Canvas and WebGL colours are hard-coded in each tool's JS and use the same palette (ink `#1D1D1F`, muted `#6E6E73`, accent `#2F5BEA`). Canvas `font` strings need a generic fallback (`, sans-serif`) or they render serif until the web font loads.
- Chemistry data colours (`--data-*`, `--cat-*`) are for dots, bars and tiles. For small *text* use the `--text-*` variants (>= 4.5:1).
- The orbital viewer uses normal (not additive) blending with a light-ground density ramp; the old dark "premium" theme (`premium.js`/`premium.css`) was removed.

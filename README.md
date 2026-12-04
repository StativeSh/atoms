# ChemVerse

An interactive chemistry suite that runs entirely in the browser: 19 hands-on tools, guided investigations, a glossary and a lab notebook. It is plain HTML, CSS and JavaScript, with no framework, no bundler and no server.

**[Live site →](https://stativesh.github.io/atoms/)**

## Tools

| Group | Tool | Page | What it does |
|---|---|---|---|
| Fundamentals | Periodic Table | `periodic-table.html` | All 118 elements, property heatmaps (χ, IE₁, radius, EA, density, melting point), configurations, links to orbitals and crystals |
| | Atomic Orbitals | `viewer.html` | Hydrogen-like orbital clouds scaled by Slater Z_eff, radial distribution plot, Slater vs measured IE₁ |
| | MO Diagrams | `mo-diagram.html` | Molecular orbital diagrams for diatomics, bond order and magnetism |
| | Spectroscopy | `spectroscopy.html` | IR, ¹H/¹³C NMR, UV-Vis (Beer–Lambert) and mass spectra |
| | Nuclear Decay | `nuclear.html` | N = N₀e^−λt, decay chains, binding energy |
| Build & React | Organic Builder | `organic.html` | Draw molecules, IUPAC names, SMILES, formula and mass |
| | 3D Molecular Viewer | `mol3d.html` | Three.js ball-and-stick / space-fill, VSEPR, dipoles |
| | Reaction Lab | `reaction-lab.html` | Drag-and-drop reactions, Hess and bond-energy ΔH, kinetics |
| | Stoichiometry | `stoichiometry.html` | Mole ratios, limiting reagent, theoretical and percent yield |
| | Reaction Mechanisms | `mechanisms.html` | SN1/SN2/E1/E2, addition, esterification, energy profiles and a pathway predictor |
| Simulations | Titration | `titration.html` | pH curves (including polyprotic acids), indicators, derivative plot |
| | Electrochemistry | `electrochem.html` | Galvanic cells, Nernst equation, electrolysis |
| | Crystal Structures | `crystal.html` | SC/BCC/FCC/HCP/diamond and ionic lattices, Miller planes, XRD |
| | Gas Laws | `gas-laws.html` | A KMT particle box, ideal and van der Waals gases, Maxwell–Boltzmann speeds |
| Physical Chemistry | Equilibrium | `equilibrium.html` | ICE tables, Q vs K, Le Chatelier perturbations |
| | Kinetics | `kinetics.html` | Integrated rate laws, half-life, Arrhenius plots, mystery-order challenge |
| | Calorimetry | `calorimetry.html` | Coffee-cup and bomb calorimeters, Hess's-law puzzles |
| | Solubility | `solubility.html` | Ksp, Q vs Ksp, precipitation and the common-ion effect |
| | Phase Diagrams | `phases.html` | Phase diagrams, Clausius–Clapeyron, vapour pressure |
| Learn | Learn hub | `learn.html` | Every guided investigation, with curriculum filters and progress |
| | Glossary | `glossary.html` | Searchable definitions linked to the tools |
| | Lab notebook | `notebook.html` | Saved tool states, readouts and thumbnails; notes; JSON/Markdown export |

Every tool keeps its setup in the URL, so any view can be bookmarked or shared. Every tool page has **Export image** and **Save to notebook** buttons in the navigation bar.

## Run it locally

```bash
git clone https://github.com/StativeSh/atoms.git
cd atoms
python3 -m http.server 8080
# open http://localhost:8080
```

No build step is needed. npm is only used for development tools (ESLint and axe-core).

## Tests

```bash
npm ci                       # ESLint, axe-core
npm run lint                 # ESLint (flat config, browser globals)
npm run test:unit            # node --test: chemistry maths, investigations, service-worker manifest
pip install playwright==1.62.0 && python -m playwright install chromium
python3 tests/run_all.py     # every browser test (tests/chemistry_smoke.py + tests/test_*.py)
```

- `tests/test_<tool>.py` exercise each tool in headless Chromium. External HTTPS is blocked, and an uncaught page error fails the test.
- `tests/test_a11y.py` is the accessibility release gate. It runs axe-core on every page and fails on any serious or critical WCAG 2.2 A/AA violation. It also checks that no page scrolls sideways at 390 px and that the Tools menu works by keyboard on a phone.
- `tests/test_integration.py` covers cross-tool links, investigations mounted in their tools, shared progress, the notebook and the landing page.
- Set `CHROMIUM_PATH` to use a specific Chromium build.

## Offline and installable (PWA)

`manifest.webmanifest` and `sw.js` make the site installable and usable offline. The service worker precaches every shipped file. Pages are network-first and everything else is cache-first.

The precache list is generated. After adding or removing a site file, run:

```bash
node scripts/build-sw-manifest.mjs           # rewrite the list in sw.js
node scripts/build-sw-manifest.mjs --check   # CI: fail if it is stale
```

Then bump `VERSION` in `sw.js`. A unit test fails if any root site file is missing from the list. The Pages deploy stages files with the same script (`--stage _site`). It ships the root HTML/JS/CSS/JSON/webmanifest plus `orbitals/`, `investigations/`, `icons/`, `vendor/` and `media/`. It never ships `tests/`, `docs/`, `scripts/` or `node_modules/`.

## Guided investigations

Investigations are JSON files in `investigations/` (listed in `investigations/index.json`), run by one engine, `investigate.js`:

- Inside a tool: `kinetics.html?investigation=rate-law-order&seed=42`. The same seed gives the whole class the same unknown.
- Without a tool: `learn.html?investigation=<id>`.
- Teacher mode: add `&teacher=1` for answer keys, parameter tables and a class-link builder.

Tools connect through a small host adapter (`window.ChemVerseHost`) and `ChemVerse.investigate()`. Progress goes to one `localStorage` store (`chemverse.progress`), which the Learn hub reads for its badges. See [docs/INVESTIGATIONS.md](docs/INVESTIGATIONS.md) for the schema and adapter contract.

## Lab notebook

Any tool can call:

```js
ChemVerse.notebook.add({ tool, title, data, url, image });
```

The **Save to notebook** button calls `ChemVerse.notebook.saveCurrent()`. It saves the URL state, the tool's readouts (from `ChemVerseHost.get()`) and a canvas thumbnail. Entries live in `localStorage` with caps on count and size. `notebook.html` lists them, with reopen links, notes, delete, JSON/Markdown export and JSON import.

## Contributing

- Each tool is an `html` + `js` + `css` triplet. It loads `chemverse.js` first, then shares `ui.css`, `nav.js`, `export.js` and `explain.js`. See [CLAUDE.md](CLAUDE.md) for the architecture and conventions.
- When you add a tool:
  - add it to `GROUPS` in `nav.js` and give it a tile on `index.html`;
  - add a `ChemVerseHost` adapter if investigations or the notebook should read it;
  - regenerate the service-worker list;
  - add `tests/test_<tool>.py`.
- Keep chemistry sourced: record assumptions and citations in `model-sources.js`.
- Before opening a PR, run `npm run lint && npm run test:unit && python3 tests/run_all.py`.

The roadmap and status are in [docs/UPGRADE_PLAN.md](docs/UPGRADE_PLAN.md).

## Licence

MIT. See [LICENSE](LICENSE). Vendored fonts and libraries keep their own licences (see `vendor/README.md`).

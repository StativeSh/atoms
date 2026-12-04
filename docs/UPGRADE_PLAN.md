# ChemVerse Upgrade Plan

![Roadmap](upgrade-roadmap.svg)

This plan comes from four parallel audits of the codebase, covering chemistry models, architecture, UX/accessibility and the learning layer. File references point at the code as of commit `8550705`.

**Goal:** take ChemVerse from a set of good-looking demos to a classroom-grade chemistry suite with these properties:

- accurate and sourced
- usable by everyone, including keyboard, touch and screen-reader users
- works offline
- holds a curriculum's worth of guided work

**Constraint:** it stays vanilla JS. No framework, no bundler, no backend.

---

## Phase 0: Foundations (weeks 1–2)

Make the codebase safe to change quickly.

| # | Work | Where | Done when |
|---|------|-------|-----------|
| 0.1 | Drop `vendor/three-0.160.0` and point `viewer.html` at 0.170. Both pages use only `three`, `OrbitControls` and `CSS2DRenderer`. | `viewer.html:214`, `vendor/README.md` | `test_webgl_models` passes and about 700 KB is removed |
| 0.2 | Run CI on every PR, not only the Pages deploy. Cache pip and Playwright. | `.github/workflows/` | A PR shows a check run |
| 0.3 | Add node unit tests (`node --test`) for the pure chemistry maths: pH charge balance, Nernst, $\Delta G$/$K$, Laguerre $R_{nl}$, packing fractions. | new `tests/unit/` | Runs in under 2 s with no browser |
| 0.4 | Add ESLint (flat config, browser globals) and a link and asset checker for every page. | CI | Zero errors |
| 0.5 | Add an `esc()` helper. Replace every `innerHTML` sink that takes data (about 45, e.g. `spectroscopy.js:133`, `mol3d.js:585`, `reaction-lab.js:192`) with `textContent` or a DOM builder. Add a CSP `<meta>` on every page. | all tools | No unescaped data reaches a sink |
| 0.6 | Delete dead data: `VSEPR_GEOMETRY` (`shared.js:252`) and `VALENCE_ELECTRONS` (`shared.js:275`). | `shared.js` | grep finds no uses |

## Phase 1: Platform (weeks 3–6)

Build shared infrastructure once, then move every tool onto it.

### 1.1 `ChemVerse` namespace
- Collect the globals into `window.ChemVerse = { elements, reactions, srp, records, explain, links, canvas, chart, state, prefs }`. Today there are 14 top-level `const`s in `shared.js`, plus `ChemExplain` and `MOLECULE_RECORDS`.
- Use the same script order on every page. Load `explain.js` everywhere; reaction-lab, spectroscopy and periodic-table don't load it today.
- Split `shared.js` into data modules: `elements`, `reactions`, `electrochem`. Pages then load only the data they need.

### 1.2 `canvasKit`, shared canvas infrastructure
- **HiDPI:** scale by `devicePixelRatio` and keep it sharp with a `ResizeObserver`. Only `reaction-lab.js:20` does this today; 7 canvases are fixed-size and look blurry.
- **Pointer Events:** one coordinate mapper and `touch-action: none`. This fixes crystal and spectroscopy, which are mouse-only today.
- **Palette:** read colours from CSS tokens instead of hex values hard-coded in 10 files.
- **On-demand rendering:** draw only when something changes or an animation is running, and pause on `visibilitychange`. These loops never stop today: `crystal.js:265`, `electrochem.js:449`, `reaction-lab.js:1322`, `main.js:1314`, `mol3d.js:756`.
- **`chart` helper:** shared axes, ticks, gridlines and placeholder text. Used by spectroscopy, titration, the energy diagram and the orbital radial plot.

### 1.3 State and sharing
- **URL state:** each tool serialises its state to the URL with `history.replaceState`. Any setup can then be bookmarked or shared.
- **Preferences:** `localStorage` keeps units, reduced motion, Explain on/off and recent molecules.
- **Handoff links:** one `ChemVerse.links.to(tool, params)` helper replaces the hand-built URLs in `mol3d.js:567`, `organic.js:322` and `spectroscopy.js:166`.

### 1.4 Accessibility (WCAG 2.2 AA)
- **Canvases:** each gets `role="img"`, an `aria-label` and a live text summary that follows the organic pattern. That covers crystal, mechanisms, titration ×2, electrochem, spectroscopy and viewer.
- **3D views:** keyboard rotate and zoom (arrow keys, `+`/`-`) for crystal, mol3d and viewer.
- **Explain:** make it a real `<button>`. Tooltips also open on `focusin` and on tap, linked with `aria-describedby` (`explain.js:22,41`).
- **Periodic table:** filters become `<button aria-pressed>`, and the hover card also opens on focus.
- **Spectroscopy:** peak rows become buttons.
- **Live regions** (`aria-live="polite"`) for pH, $E_\text{cell}$, reaction results and the mechanism step.
- **Reduced motion:** read `prefers-reduced-motion` in JS. Turn auto-rotate and autoplay off by default when it is set.
- **Skip links** on every tool page.
- **Contrast:** audit the 12 px `.panel-title` and require `--text-*` tokens for all canvas labels.

### 1.5 Mobile
- **Phone breakpoint (about 600 px) in every tool:** stack the panels, make touch targets at least 44 px and size canvases with `aspect-ratio`.
- **Today:** each tool has a single ~1080 px breakpoint. Only titration handles phones.

### 1.6 Offline and installable
- **Install and cache:** add `manifest.webmanifest`, icons, and a cache-first service worker that caches all HTML, JS, CSS, `vendor/` and `media/` under a versioned cache name.
- **Self-hosted fonts:** move Inter, Inter Tight and JetBrains Mono into `vendor/fonts`, so no page needs Google Fonts.
- **Meta tags:** add descriptions to the pages that lack them (titration, crystal), and add OG and Twitter tags, a canonical link and `theme-color` to every page.
- **Titles:** use one format, "ChemVerse — X", on every page.

### 1.7 Split large files
- `main.js` (1558 lines) → `orbitals/sampling.js`, `orbitals/scene.js`, `orbitals/ui.js`
- `reaction-lab.js` (1326 lines) → `thermo.js`, `builder.js`, `energy-diagram.js`
- **Robustness:** a WebGL-unavailable fallback message and a guard for unknown `?molecule=` values.

---

## Phase 2: Chemistry depth (weeks 7–12)

The core equations are correct. The gaps are in what they cover. Each item updates `model-sources.js` with its assumptions and citations.

### Titration
- **Polyprotic acids:** a solver based on $\alpha$-fractions for H₃PO₄, H₂CO₃ and amino acids, showing every equivalence point.
  $$\alpha_i = \frac{[\mathrm{H^+}]^{n-i}\prod_{j\le i}K_{a,j}}{\sum_{k=0}^{n}[\mathrm{H^+}]^{n-k}\prod_{j\le k}K_{a,j}}$$
- **Temperature:** $K_w(T)$ and $K_a(T)$ via van 't Hoff. This replaces the fixed `14 - pIon` (`titration.js:94`).
- **Activity coefficients** from the Davies equation:
  $$\log\gamma = -0.51\,z^2\left(\frac{\sqrt{I}}{1+\sqrt{I}} - 0.3I\right)$$
- **Indicators:** colour blends from the HIn/In⁻ fraction instead of the hard switch at `titration.js:203`.
- **Plots and buffers:** a derivative plot $\mathrm{d(pH)}/\mathrm{d}V$, and a buffer designer based on Henderson–Hasselbalch.

### Electrochemistry
- **Electrolysis with Faraday's law** (current, time, mass), including overpotentials and competition from water:
  $$m = \frac{I\,t\,M}{n\,F}$$
- **Readouts:** $K = e^{nFE^\circ/RT}$, concentration cells, and pH-dependent couples such as O₂/H₂O and MnO₄⁻.
- **Temperature:** use $\mathrm{d}E^\circ/\mathrm{d}T$ so $E^\circ$ changes with $T$, then $\Delta S^\circ = nF\,\mathrm{d}E^\circ/\mathrm{d}T$.
- **Display bug:** labels at `electrochem.js:157` show 1e-4 M as "0.000 M". Use significant figures or scientific notation.

### Reaction lab
- **Kinetics:** Arrhenius rates from the existing `activationEnergy` data, with concentration–time integration for 0th, 1st and 2nd order. A catalyst toggle lowers $E_a$.
  $$k = A\,e^{-E_a/RT}$$
- **Equilibrium:** an ICE table, $Q$ vs $K$, and Le Chatelier perturbations (add reagent, change pressure or temperature).
- **Units:** switch from kcal to kJ (electrochem already uses kJ), with a unit toggle.
- **Heat capacity:** add a $\Delta C_p$ term so $\Delta H(T)$ and $\Delta S(T)$ vary with temperature.
- **Bond-energy ΔH:** today it is computed and then overridden (`reaction-lab.js:684`). Show it beside the Hess value and explain the difference.

### Spectroscopy
- **Measured IR data:** replace the 20-entry synthetic group table with real band lists per molecule (NIST/SDBS), including the fingerprint region.
- **¹H and ¹³C NMR:** shift tables, $n+1$ splitting, $J$-coupling and integration.
- **UV-Vis:** use real $\varepsilon$ values, and add a Beer–Lambert quantitation mode with a calibration curve.
  $$A = \varepsilon\,\ell\,c$$
- **EI-MS:** fragment patterns and isotope patterns, such as M+2 for Cl and Br.

### Organic builder
- **SMILES:** parse SMILES into the graph, and output canonical SMILES.
- **General IUPAC namer:** longest chain, locants, substituents and suffix priority. Today a few names are hard-coded (`organic.js:385-410`).
- **More functional groups:** esters, aldehydes, ketones, amides, ethers and amines.
- **Stereochemistry:** CIP rules for R/S and E/Z, and isomer enumeration from a molecular formula.

### Mechanisms
- **Energy profiles:** a reaction-coordinate diagram for each mechanism, marking the transition state, any intermediate and the rate-determining step.
- **SN1/SN2/E1/E2 predictor:** chooses a pathway from substrate, nucleophile/base, solvent and temperature.
- **Stereochemistry:** inversion vs racemisation, and Zaitsev vs Hofmann products.

### Crystal
- **Calculate, don't hard-code:** compute APF, $a(r)$ and density from element data. The figures are hard-coded strings today (`crystal.js:27-92`).
  $$\rho = \frac{Z\,M}{N_A\,a^3}$$
- **Ionic lattices:** NaCl, CsCl, ZnS and CaF₂, with radius-ratio rules.
- **Miller planes and XRD:** draw $(hkl)$ planes and predict XRD peaks.
  $$n\lambda = 2d\sin\theta$$

### 3D molecules (mol3d)
- **Shared molecule store:** move the 12 hand-placed molecules into `molecule-records.js` with SDF coordinates, and expand it to about 100 molecules from vendored PubChem data.
- **Dipoles:** show dipole vectors from electronegativity and partial charges.
- **Lone-pair angles:** model lone-pair compression (104.5° in H₂O, 107° in NH₃).
- **Force-field relax:** a simple force field to relax structures.

### Orbitals (viewer/main.js)
- **Size and energy:** scale orbitals by $Z_\text{eff}$ from Slater's rules, so 1s in H and U differ. Today size scales only as $n^2$.
  $$\langle r\rangle \propto \frac{n^2}{Z_\text{eff}}$$
- **Radial distribution plot** of $r^2R_{nl}^2$, with markers at the nodes.
- **Real vs complex orbitals,** plus orbital energies.

### Periodic table
- **Property heatmaps:** $\chi$, IE₁, atomic radius and electron affinity.
- **Trend plots** across periods and groups.
- **Element detail:** each element's page links to its orbital view and its crystal structure.

---

## Phase 3: Learning layer (weeks 13–18)

Today there is exactly **one** guided investigation: the titration unknown acid. It is hard-coded in `titration.js:22-354` and its answer is always 0.080 M.

1. **Investigation engine.**
   - **Format:** investigations become JSON describing stages, inputs, checks (a numeric tolerance or a choice), hints and randomised parameters.
   - **Shared unknowns:** a seed in the URL lets a whole class share the same unknown.
   - **Migration:** port the titration investigation to the engine first.
2. **Ten launch investigations:**
   - weak-acid $\mathrm{p}K_a$ at half-equivalence
   - Nernst concentration cell
   - identify the functional group from an IR spectrum
   - limiting reagent
   - rate-law order from data
   - Le Chatelier
   - crystal density
   - VSEPR prediction
   - SN1 vs SN2
   - periodic trend
3. **Progress in `localStorage`.** Completion and attempts per investigation, with badges on the landing-page tool cards. No accounts or backend needed.
4. **Shared glossary** (`glossary.json`).
   - Explain tooltips reference glossary terms instead of inline HTML.
   - Adds a site-wide glossary page.
   - Extends tooltips to the 6 tools that have none (13 registered today).
5. **Check-your-understanding quizzes.** 3–5 items per investigation and per "Model & sources" panel. Numeric items use the simulator's live values.
6. **Teacher mode** (`?teacher=1`).
   - answer keys
   - a link builder for presets and seeds
   - printable worksheets
   - a student summary export (extend `export.js` beyond PNG to PDF or text)
7. **Curriculum tags.** NGSS HS-PS1, AP Chem units 1–9, IB and GCSE, on every tool and investigation, with a filterable index page.

## Phase 4: New tools (weeks 19+)

These fill the biggest curriculum gaps, in priority order. Each tool is an html/js/css triplet built on the `canvasKit`, `chart` and investigation engine.

| # | Tool | Core model |
|---|------|------------|
| 1 | Stoichiometry and limiting reagent | Mole ratios from the existing `PRESET_REACTIONS`, plus percent yield |
| 2 | Gas laws / KMT particle box | $PV=nRT$, a van der Waals toggle, and the Maxwell–Boltzmann speed distribution |
| 3 | Equilibrium and Le Chatelier | ICE tables, $Q$ vs $K$, $K=e^{-\Delta G^\circ/RT}$ |
| 4 | Kinetics | Integrated rate laws, half-life, and Arrhenius plots of $\ln k$ vs $1/T$ |
| 5 | Calorimetry and Hess's law | $q = mc\Delta T$, coffee-cup and bomb calorimeters |
| 6 | Solubility, $K_{sp}$ and precipitation | Common-ion effect, $Q_{sp}$ vs $K_{sp}$ |
| 7 | Intermolecular forces and phase diagrams | Clausius–Clapeyron and vapour pressure |
| 8 | MO diagram builder | Diatomics, bond order $=\tfrac12(n_b-n_a)$, magnetism |
| 9 | Nuclear decay | $N=N_0e^{-\lambda t}$, decay chains, binding energy |
| 10 | Lab notebook | Collects saved states, measurements and exports from every tool |

---

## Release gates (every phase)

- Smoke tests, unit tests and lint pass in CI.
- Lighthouse scores at least 90 for Performance, Accessibility, Best Practices and SEO on every page.
- Zero axe-core violations, checked by a new automated test.
- Every new model has an entry in `model-sources.js` with its assumptions, a worked example and a citation.
- Landing-page screenshots are refreshed whenever a tool's look changes (1440×900 @2x, same crop; see CLAUDE.md).

## Quick wins (under a day each, can start now)

1. Remove Three.js 0.160.
2. Fix the "0.000 M" labels in electrochem.
3. Stop the rAF loops in crystal and electrochem when idle.
4. Add the missing meta descriptions and use one title format.
5. Load `explain.js` on every page.
6. Delete the two dead `shared.js` tables.
7. Run CI on pull requests.

## Risks

- **Scope.** Phase 2 is the largest phase. Ship it tool by tool behind the same gates rather than as one big release.
- **Data licensing.** Real IR, NMR and PubChem data must be redistributable. Record the source and licence in `vendor/README.md`.
- **No-build constraint.** Splitting files and adding the namespace must keep `python3 -m http.server` working. Use native ES modules and import maps only.

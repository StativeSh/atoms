# Browser dependencies

These browser distributions are copied from the public npm packages with the listed versions. Each directory includes the upstream license.

- `three-0.170.0` from `three@0.170.0` for the Atomic Orbitals viewer (`viewer.html`) and the 3D Molecular Viewer (`mol3d.html`). Both use only `three`, `OrbitControls` and `CSS2DRenderer`.
- `html2canvas-1.4.1` from `html2canvas@1.4.1` for image export.

The `three.module.js` files are the published `build/three.module.min.js` distributions. The add-ons come from `examples/jsm`. The export script pins the SHA-384 integrity value for the copied distribution.

// ESLint flat config. The site is plain browser scripts with no bundler:
// classic scripts share top-level consts across files (data/*.js etc.), and
// mol3d.js / main.js are ES modules loaded through an import map.
import js from '@eslint/js';
import globals from 'globals';

// Top-level bindings that classic scripts publish to every page that loads them.
const chemverseGlobals = {
    // data/elements.js
    ELEMENT_CATEGORIES: 'readonly', ALL_ELEMENTS: 'readonly', ELEMENTS_BY_Z: 'readonly',
    MAX_VIEWABLE_Z: 'readonly',
    // data/bonding.js
    ELECTRONEGATIVITY: 'readonly', COVALENT_RADII: 'readonly', BOND_ENERGIES: 'readonly',
    ELEMENT_PROPERTIES: 'readonly', MOLECULAR_SHAPES: 'readonly',
    // data/reactions.js
    LAB_ELEMENTS: 'readonly', PRESET_REACTIONS: 'readonly',
    // data/electrochem.js
    STANDARD_REDUCTION_POTENTIALS: 'readonly',
    // data/util.js
    escapeHTML: 'readonly',
    // other shared scripts
    ChemCore: 'readonly',           // chem-core.js
    ChemExplain: 'readonly',        // explain.js
    ChemExport: 'readonly',         // export.js
    MOLECULE_RECORDS: 'readonly',   // molecule-records.js
    ChemVerse: 'readonly',          // chemverse.js
    ChemInvestigate: 'readonly',    // investigate.js
    ChemGlossary: 'readonly',       // glossary-lookup.js
    ChemElementProps: 'readonly',   // element-properties.js
    PdfLite: 'readonly',            // pdf-lite.js (loaded on demand)
    html2canvas: 'readonly',        // vendor/html2canvas (loaded on demand)
};

export default [
    { ignores: ['vendor/**', 'node_modules/**', '_site/**', 'media/**'] },
    js.configs.recommended,
    {
        files: ['**/*.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'script',
            globals: { ...globals.browser, ...chemverseGlobals },
        },
        rules: {
            // Classic scripts declare globals that other files read, so unused
            // top-level bindings are expected; local ones are still worth a look.
            'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none' }],
            // A script that defines a shared global must not also see it as a readonly global.
            'no-redeclare': ['error', { builtinGlobals: false }],
        },
    },
    {
        files: ['main.js', 'mol3d.js', 'orbitals/*.js'],
        languageOptions: { sourceType: 'module' },
    },
    {
        // Files that define these globals must not also see them as readonly.
        files: ['investigate.js'],
        languageOptions: { globals: { ChemInvestigate: 'off' } },
    },
    {
        files: ['glossary-lookup.js'],
        languageOptions: { globals: { ChemGlossary: 'off' } },
    },
    {
        files: ['tests/fixtures/**/*.js'],
        languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...chemverseGlobals } },
    },
    {
        files: ['sw.js'],
        languageOptions: { globals: { ...globals.serviceworker } },
    },
    {
        files: ['chem-core.js'],
        languageOptions: { globals: { module: 'readonly' } },
    },
    {
        files: ['pdf-lite.js'],
        languageOptions: { globals: { module: 'readonly', PdfLite: 'off' } },
    },
    {
        files: ['**/*.mjs'],
        languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node } },
    },
];

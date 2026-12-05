// ============================================
//  ChemVerse — data/reactions.js
//  Reaction lab palette (LAB_ELEMENTS) and PRESET_REACTIONS with
//  product blueprints and balancing answers. Atoms are listed by Z.
//  Classic script: top-level consts are shared with every script on the page.
// ============================================

// Common elements for the Reaction Lab palette
const LAB_ELEMENTS = [1, 6, 7, 8, 9, 11, 12, 13, 15, 16, 17, 19, 20, 26, 35];

// ─── Preset Reactions with Product Blueprints ───────────────────
// deltaH in kcal/mol (negative = exothermic, positive = endothermic)
const PRESET_REACTIONS = [
    {
        name: 'Water Formation',
        equation: '2H₂(g) + O₂(g) → 2H₂O(g)',
        type: 'Synthesis',
        deltaH: -115.6,
        deltaS: -21.2,
        activationEnergy: 75,
        geometry: 'Bent 104.5°',
        hybridization: 'sp³',
        reactantMolecules: [
            { formula: 'H₂', atoms: [1, 1], bonds: [[0, 1, 1]], count: 2 },
            { formula: 'O₂', atoms: [8, 8], bonds: [[0, 1, 2]], count: 1 }
        ],
        products: [{
            formula: 'H₂O', count: 2, atoms: [8, 1, 1],
            bonds: [[0, 1, 1], [0, 2, 1]],
            layout: [{ x: 0, y: 0 }, { x: -28, y: 24 }, { x: 28, y: 24 }]
        }],
        balanceQuestion: { reactants: { 'H₂': null, 'O₂': null }, products: { 'H₂O': null }, answer: { 'H₂': 2, 'O₂': 1, 'H₂O': 2 } }
    },
    {
        name: 'Salt Formation',
        equation: '2Na(s) + Cl₂(g) → 2NaCl(s)',
        type: 'Ionic',
        deltaH: -196,
        deltaS: -43.4,
        activationEnergy: 5,
        geometry: 'Ionic Lattice',
        hybridization: 'none',
        reactantMolecules: [
            { formula: 'Na', atoms: [11], bonds: [], count: 2 },
            { formula: 'Cl₂', atoms: [17, 17], bonds: [[0, 1, 1]], count: 1 }
        ],
        products: [{
            formula: 'NaCl', count: 2, atoms: [11, 17],
            bonds: [[0, 1, 1]], bondTypes: ['ionic'],
            layout: [{ x: -22, y: 0 }, { x: 22, y: 0 }]
        }],
        balanceQuestion: { reactants: { 'Na': null, 'Cl₂': null }, products: { 'NaCl': null }, answer: { 'Na': 2, 'Cl₂': 1, 'NaCl': 2 } }
    },
    {
        name: 'Rust',
        equation: '4Fe(s) + 3O₂(g) → 2Fe₂O₃(s)',
        type: 'Oxidation',
        deltaH: -399,
        deltaS: -131.3,
        activationEnergy: 40,
        geometry: 'Ionic Crystal',
        hybridization: 'none',
        reactantMolecules: [
            { formula: 'Fe', atoms: [26], bonds: [], count: 4 },
            { formula: 'O₂', atoms: [8, 8], bonds: [[0, 1, 2]], count: 3 }
        ],
        products: [{
            formula: 'Fe₂O₃', count: 2, atoms: [26, 26, 8, 8, 8],
            bonds: [[0, 2, 1], [0, 3, 1], [1, 3, 1], [1, 4, 1], [0, 4, 1]],
            bondTypes: ['ionic', 'ionic', 'ionic', 'ionic', 'ionic'],
            layout: [{ x: -25, y: -20 }, { x: 25, y: -20 }, { x: -35, y: 20 }, { x: 0, y: 25 }, { x: 35, y: 20 }]
        }],
        balanceQuestion: { reactants: { 'Fe': null, 'O₂': null }, products: { 'Fe₂O₃': null }, answer: { 'Fe': 4, 'O₂': 3, 'Fe₂O₃': 2 } }
    },
    {
        name: 'Methane Combustion',
        equation: 'CH₄(g) + 2O₂(g) → CO₂(g) + 2H₂O(l)',
        type: 'Combustion',
        deltaH: -213,
        deltaS: -58.8,
        activationEnergy: 65,
        geometry: 'Linear CO₂ + Bent H₂O',
        hybridization: 'sp (CO₂) + sp³ (H₂O)',
        reactantMolecules: [
            { formula: 'CH₄', atoms: [6, 1, 1, 1, 1], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]], count: 1 },
            { formula: 'O₂', atoms: [8, 8], bonds: [[0, 1, 2]], count: 2 }
        ],
        products: [
            {
                formula: 'CO₂', count: 1, atoms: [6, 8, 8], bonds: [[0, 1, 2], [0, 2, 2]],
                layout: [{ x: 0, y: 0 }, { x: -35, y: 0 }, { x: 35, y: 0 }]
            },
            {
                formula: 'H₂O', count: 2, atoms: [8, 1, 1], bonds: [[0, 1, 1], [0, 2, 1]],
                layout: [{ x: 0, y: 0 }, { x: -28, y: 24 }, { x: 28, y: 24 }]
            }
        ],
        balanceQuestion: { reactants: { 'CH₄': null, 'O₂': null }, products: { 'CO₂': null, 'H₂O': null }, answer: { 'CH₄': 1, 'O₂': 2, 'CO₂': 1, 'H₂O': 2 } }
    },
    {
        name: 'Ammonia Synthesis',
        equation: 'N₂(g) + 3H₂(g) → 2NH₃(g)',
        type: 'Synthesis',
        deltaH: -22,
        deltaS: -47.3,
        activationEnergy: 40,
        geometry: 'Trigonal Pyramidal 107.3°',
        hybridization: 'sp³',
        reactantMolecules: [
            { formula: 'N₂', atoms: [7, 7], bonds: [[0, 1, 3]], count: 1 },
            { formula: 'H₂', atoms: [1, 1], bonds: [[0, 1, 1]], count: 3 }
        ],
        products: [{
            formula: 'NH₃', count: 2, atoms: [7, 1, 1, 1],
            bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1]],
            layout: [{ x: 0, y: -10 }, { x: -28, y: 22 }, { x: 0, y: 32 }, { x: 28, y: 22 }]
        }],
        balanceQuestion: { reactants: { 'N₂': null, 'H₂': null }, products: { 'NH₃': null }, answer: { 'N₂': 1, 'H₂': 3, 'NH₃': 2 } }
    },
    {
        name: 'Hydrogen Chloride',
        equation: 'H₂(g) + Cl₂(g) → 2HCl(g)',
        type: 'Synthesis',
        deltaH: -44,
        deltaS: 4.7,
        activationEnergy: 58,
        geometry: 'Linear',
        hybridization: 'none',
        reactantMolecules: [
            { formula: 'H₂', atoms: [1, 1], bonds: [[0, 1, 1]], count: 1 },
            { formula: 'Cl₂', atoms: [17, 17], bonds: [[0, 1, 1]], count: 1 }
        ],
        products: [{
            formula: 'HCl', count: 2, atoms: [1, 17],
            bonds: [[0, 1, 1]],
            layout: [{ x: -18, y: 0 }, { x: 18, y: 0 }]
        }],
        balanceQuestion: { reactants: { 'H₂': null, 'Cl₂': null }, products: { 'HCl': null }, answer: { 'H₂': 1, 'Cl₂': 1, 'HCl': 2 } }
    },
    {
        name: 'Carbon Dioxide',
        equation: 'C(s, graphite) + O₂(g) → CO₂(g)',
        type: 'Combustion',
        deltaH: -94,
        deltaS: 0.7,
        activationEnergy: 80,
        geometry: 'Linear 180°',
        hybridization: 'sp',
        reactantMolecules: [
            { formula: 'C', atoms: [6], bonds: [], count: 1 },
            { formula: 'O₂', atoms: [8, 8], bonds: [[0, 1, 2]], count: 1 }
        ],
        products: [{
            formula: 'CO₂', count: 1, atoms: [6, 8, 8],
            bonds: [[0, 1, 2], [0, 2, 2]],
            layout: [{ x: 0, y: 0 }, { x: -35, y: 0 }, { x: 35, y: 0 }]
        }],
        balanceQuestion: { reactants: { 'C': null, 'O₂': null }, products: { 'CO₂': null }, answer: { 'C': 1, 'O₂': 1, 'CO₂': 1 } }
    },
    {
        name: 'Magnesium Combustion',
        equation: '2Mg(s) + O₂(g) → 2MgO(s)',
        type: 'Oxidation',
        deltaH: -290,
        deltaS: -51.9,
        activationEnergy: 20,
        geometry: 'Ionic',
        hybridization: 'none',
        reactantMolecules: [
            { formula: 'Mg', atoms: [12], bonds: [], count: 2 },
            { formula: 'O₂', atoms: [8, 8], bonds: [[0, 1, 2]], count: 1 }
        ],
        products: [{
            formula: 'MgO', count: 2, atoms: [12, 8],
            bonds: [[0, 1, 1]], bondTypes: ['ionic'],
            layout: [{ x: -20, y: 0 }, { x: 20, y: 0 }]
        }],
        balanceQuestion: { reactants: { 'Mg': null, 'O₂': null }, products: { 'MgO': null }, answer: { 'Mg': 2, 'O₂': 1, 'MgO': 2 } }
    },
    {
        name: 'Hydrogen Fluoride',
        equation: 'H₂(g) + F₂(g) → 2HF(g)',
        type: 'Synthesis',
        deltaH: -130,
        deltaS: 3.4,
        activationEnergy: 35,
        geometry: 'Linear',
        hybridization: 'none',
        reactantMolecules: [
            { formula: 'H₂', atoms: [1, 1], bonds: [[0, 1, 1]], count: 1 },
            { formula: 'F₂', atoms: [9, 9], bonds: [[0, 1, 1]], count: 1 }
        ],
        products: [{
            formula: 'HF', count: 2, atoms: [1, 9],
            bonds: [[0, 1, 1]],
            layout: [{ x: -18, y: 0 }, { x: 18, y: 0 }]
        }],
        balanceQuestion: { reactants: { 'H₂': null, 'F₂': null }, products: { 'HF': null }, answer: { 'H₂': 1, 'F₂': 1, 'HF': 2 } }
    },
    {
        name: 'Hydrogen Peroxide Decomposition',
        equation: '2H₂O₂(l) → 2H₂O(l) + O₂(g)',
        type: 'Decomposition',
        deltaH: -47,
        deltaS: 29.9,
        activationEnergy: 18,
        geometry: 'Bent H₂O + O₂',
        hybridization: 'sp³',
        reactantMolecules: [
            { formula: 'H₂O₂', atoms: [8, 8, 1, 1], bonds: [[0, 1, 1], [0, 2, 1], [1, 3, 1]], count: 2 }
        ],
        products: [
            {
                formula: 'H₂O', count: 2, atoms: [8, 1, 1], bonds: [[0, 1, 1], [0, 2, 1]],
                layout: [{ x: 0, y: 0 }, { x: -28, y: 24 }, { x: 28, y: 24 }]
            },
            {
                formula: 'O₂', count: 1, atoms: [8, 8], bonds: [[0, 1, 2]],
                layout: [{ x: -18, y: 0 }, { x: 18, y: 0 }]
            }
        ],
        balanceQuestion: { reactants: { 'H₂O₂': null }, products: { 'H₂O': null, 'O₂': null }, answer: { 'H₂O₂': 2, 'H₂O': 2, 'O₂': 1 } }
    },
];

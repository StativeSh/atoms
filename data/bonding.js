// ============================================
//  ChemVerse — data/bonding.js
//  Bonding data for the reaction lab and 3D viewer: Pauling
//  electronegativity, covalent radii, bond energies, valence rules,
//  VSEPR shapes. Keyed by atomic number Z.
//  Sources: Pauling "Nature of the Chemical Bond", Heitler-London,
//  Mulliken, Frenking 2019, Altmann, Woodward-Hoffmann.
//  Classic script: top-level consts are shared with every script on the page.
// ============================================

// Pauling Electronegativity (EN) — Chapter 3-6, Table 3-7
const ELECTRONEGATIVITY = {
    1: 2.20, 3: 0.98, 4: 1.57, 5: 2.04, 6: 2.55, 7: 3.04, 8: 3.44,
    9: 3.98, 11: 0.93, 12: 1.31, 13: 1.61, 14: 1.90, 15: 2.19, 16: 2.58,
    17: 3.16, 19: 0.82, 20: 1.00, 26: 1.83, 29: 1.90, 30: 1.65,
    35: 2.96, 53: 2.66
};

// Pauling Covalent Radii (Å) — Chapter 7, Table 7-2/7-3
const COVALENT_RADII = {
    1: 0.30, 3: 1.34, 4: 0.90, 5: 0.82, 6: 0.77, 7: 0.70, 8: 0.66,
    9: 0.64, 11: 1.54, 12: 1.30, 13: 1.18, 14: 1.11, 15: 1.06, 16: 1.02,
    17: 0.99, 19: 1.96, 20: 1.74, 26: 1.17, 29: 1.17, 30: 1.25,
    35: 1.14, 53: 1.33
};

// Pauling Bond Dissociation Energies (kcal/mol) — Table 3-4
// Keys: "Z1-Z2-order" where order is bond multiplicity
const BOND_ENERGIES = {
    '1-1-1': 104.2,   // H-H
    '6-6-1': 83.1,    // C-C
    '6-6-2': 146,     // C=C
    '6-6-3': 200,     // C≡C
    '6-1-1': 98.8,    // C-H
    '6-8-1': 84,      // C-O
    '6-8-2': 192,     // C=O (as in CO₂)
    '6-7-1': 73,      // C-N
    '6-7-2': 147,     // C=N
    '6-7-3': 213,     // C≡N
    '6-17-1': 78.5,   // C-Cl
    '6-9-1': 116,     // C-F
    '6-16-1': 65,     // C-S
    '7-7-1': 38.4,    // N-N
    '7-7-2': 100,     // N=N
    '7-7-3': 226,     // N≡N
    '7-1-1': 93.4,    // N-H
    '7-8-1': 48,      // N-O
    '8-8-1': 33.2,    // O-O
    '8-8-2': 119.1,   // O=O
    '8-1-1': 110.6,   // O-H
    '9-1-1': 134.6,   // F-H
    '9-9-1': 36.6,    // F-F
    '17-17-1': 58.0,  // Cl-Cl
    '17-1-1': 103.2,  // Cl-H
    '35-35-1': 46.1,  // Br-Br
    '35-1-1': 87.5,   // Br-H
    '11-17-1': 98,    // Na-Cl (ionic)
    '11-9-1': 114,    // Na-F
    '12-8-1': 92,     // Mg-O
    '20-8-1': 110,    // Ca-O
    '26-8-1': 82,     // Fe-O
    '15-1-1': 77,     // P-H
    '16-1-1': 81,     // S-H
    '16-8-1': 54,     // S-O
    '16-8-2': 128,    // S=O
};

// Element bonding properties
const ELEMENT_PROPERTIES = {
    1: { valence: 1, maxBonds: 1, electronsNeeded: 1, isMetal: false, lonePairs: 0 },
    3: { valence: 1, maxBonds: 1, electronsNeeded: 0, isMetal: true, lonePairs: 0 },
    4: { valence: 2, maxBonds: 2, electronsNeeded: 0, isMetal: true, lonePairs: 0 },
    5: { valence: 3, maxBonds: 3, electronsNeeded: 5, isMetal: false, lonePairs: 0 },
    6: { valence: 4, maxBonds: 4, electronsNeeded: 4, isMetal: false, lonePairs: 0 },
    7: { valence: 5, maxBonds: 3, electronsNeeded: 3, isMetal: false, lonePairs: 1 },
    8: { valence: 6, maxBonds: 2, electronsNeeded: 2, isMetal: false, lonePairs: 2 },
    9: { valence: 7, maxBonds: 1, electronsNeeded: 1, isMetal: false, lonePairs: 3 },
    11: { valence: 1, maxBonds: 1, electronsNeeded: 0, isMetal: true, lonePairs: 0 },
    12: { valence: 2, maxBonds: 2, electronsNeeded: 0, isMetal: true, lonePairs: 0 },
    13: { valence: 3, maxBonds: 3, electronsNeeded: 0, isMetal: true, lonePairs: 0 },
    14: { valence: 4, maxBonds: 4, electronsNeeded: 4, isMetal: false, lonePairs: 0 },
    15: { valence: 5, maxBonds: 3, electronsNeeded: 3, isMetal: false, lonePairs: 1 },
    16: { valence: 6, maxBonds: 2, electronsNeeded: 2, isMetal: false, lonePairs: 2 },
    17: { valence: 7, maxBonds: 1, electronsNeeded: 1, isMetal: false, lonePairs: 3 },
    19: { valence: 1, maxBonds: 1, electronsNeeded: 0, isMetal: true, lonePairs: 0 },
    20: { valence: 2, maxBonds: 2, electronsNeeded: 0, isMetal: true, lonePairs: 0 },
    26: { valence: 2, maxBonds: 3, electronsNeeded: 0, isMetal: true, lonePairs: 0 },
    29: { valence: 1, maxBonds: 2, electronsNeeded: 0, isMetal: true, lonePairs: 0 },
    30: { valence: 2, maxBonds: 2, electronsNeeded: 0, isMetal: true, lonePairs: 0 },
    35: { valence: 7, maxBonds: 1, electronsNeeded: 1, isMetal: false, lonePairs: 3 },
    53: { valence: 7, maxBonds: 1, electronsNeeded: 1, isMetal: false, lonePairs: 3 },
};

// Molecular shape from steric number + lone pairs (Pauling Ch. 4)
const MOLECULAR_SHAPES = {
    '2-0': { shape: 'Linear', angle: 180 },
    '3-0': { shape: 'Trigonal Planar', angle: 120 },
    '3-1': { shape: 'Bent', angle: 117 },
    '4-0': { shape: 'Tetrahedral', angle: 109.5 },
    '4-1': { shape: 'Trigonal Pyramidal', angle: 107.3 },
    '4-2': { shape: 'Bent', angle: 104.5 },
    '5-0': { shape: 'Trigonal Bipyramidal', angle: 90 },
    '5-1': { shape: 'Seesaw', angle: 86.5 },
    '5-2': { shape: 'T-shaped', angle: 87.5 },
    '6-0': { shape: 'Octahedral', angle: 90 },
};

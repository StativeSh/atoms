// Teaching conformers generated from SMILES with RDKit ETKDG and optimized with MMFF.
const MOLECULE_RECORDS = {
    ethanol: {
        id: 'ethanol', name: 'Ethanol', formula: 'C₂H₆O', iupac: 'ethanol', cas: 'C64175',
        layout: [[250, 225], [370, 225], [490, 225]],
        atoms: [
            {"z": 6, "pos": [0.816, 0.389, 0.011]},
            {"z": 6, "pos": [-0.319, -0.608, -0.09]},
            {"z": 8, "pos": [-1.471, -0.101, 0.569]},
            {"z": 1, "pos": [0.54, 1.34, -0.456]},
            {"z": 1, "pos": [1.048, 0.604, 1.06]},
            {"z": 1, "pos": [1.716, 0.005, -0.478]},
            {"z": 1, "pos": [-0.043, -1.553, 0.386]},
            {"z": 1, "pos": [-0.573, -0.809, -1.135]},
            {"z": 1, "pos": [-1.714, 0.734, 0.133]}
        ],
        bonds: [[0, 1, 1], [1, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1], [1, 6, 1], [1, 7, 1], [2, 8, 1]],
        lonePairs: [[2, 2]],
        geometry: 'Multiple centers', hybridization: 'sp³',
        groups: ["O-H (alcohol)", "C-H (sp³)", "C-O"],
        uvLambda: null, uvDesc: 'No significant UV absorption in this display range',
        structure: 'CH₃–CH₂–OH',
        dipoleDebye: 1.69 // CRC Handbook, gas phase
    },
    acetone: {
        id: 'acetone', name: 'Acetone', formula: 'C₃H₆O', iupac: 'propan-2-one', cas: 'C67641',
        layout: [[250, 225], [400, 225], [400, 120], [550, 225]],
        atoms: [
            {"z": 6, "pos": [-1.253, -0.243, -0.199]},
            {"z": 6, "pos": [0.025, -0.184, 0.593]},
            {"z": 8, "pos": [0.073, -0.549, 1.767]},
            {"z": 6, "pos": [1.24, 0.342, -0.121]},
            {"z": 1, "pos": [-1.526, 0.763, -0.529]},
            {"z": 1, "pos": [-2.057, -0.64, 0.426]},
            {"z": 1, "pos": [-1.12, -0.9, -1.062]},
            {"z": 1, "pos": [1.057, 1.369, -0.448]},
            {"z": 1, "pos": [1.464, -0.294, -0.981]},
            {"z": 1, "pos": [2.098, 0.335, 0.556]}
        ],
        bonds: [[0, 1, 1], [1, 2, 2], [1, 3, 1], [0, 4, 1], [0, 5, 1], [0, 6, 1], [3, 7, 1], [3, 8, 1], [3, 9, 1]],
        lonePairs: [[2, 2]],
        geometry: 'Multiple centers', hybridization: 'sp² at carbonyl; sp³ at methyl groups',
        groups: ["C-H (sp³)", "C=O (ketone)"],
        uvLambda: 279, uvDesc: 'n→π* transition of C=O',
        structure: 'CH₃–C(=O)–CH₃',
        dipoleDebye: 2.88 // CRC Handbook, gas phase
    }
};

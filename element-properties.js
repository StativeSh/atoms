// ============================================
//  ChemVerse — element-properties.js
//  Periodic-trend properties for all 118 elements (used by periodic-table.js).
//  Classic script: defines window.ChemElementProps only.
//
//  Columns, one row per element (index = Z − 1). null = no reliable value
//  (not measured, only estimated, or the property does not exist at 1 atm).
//
//   en   Pauling electronegativity (dimensionless)
//        CRC Handbook of Chemistry and Physics, 97th ed., "Electronegativity" table
//        (Pauling scale, A. L. Allred, J. Inorg. Nucl. Chem. 17, 215 (1961) and updates).
//        Kr, Xe and Rn use the values from their compounds (Allen/Allred).
//   ie   First ionisation energy, kJ/mol
//        NIST Atomic Spectra Database, "Ionization Energies" (Kramida et al., 2023),
//        converted with 1 eV = 96.485 kJ/mol; Fm–Lr from Sato et al., Nature 520, 209 (2015)
//        and Sewtz/Chhetri et al. laser spectroscopy, as listed by NIST.
//   r    Atomic radius taken as the single-bond covalent radius, pm
//        B. Cordero et al., "Covalent radii revisited", Dalton Trans. 2832 (2008).
//        sp³ carbon; low-spin values for Mn, Fe, Co. Cordero covers Z = 1–96 only.
//   ea   Electron affinity, kJ/mol (positive = energy released when X⁻ forms)
//        CRC Handbook, "Electron Affinities" (T. Andersen, H. K. Haugen, H. Hotop,
//        J. Phys. Chem. Ref. Data 28, 1511 (1999), and later photodetachment work);
//        At from Leimbach et al., Nat. Commun. 11, 3824 (2020); Th from Tiesinga et al.,
//        Phys. Rev. A 103, L030801 (2021). Elements in UNBOUND form no stable anion
//        (EA ≤ 0) and are stored as null. Most lanthanide/actinide values are
//        theoretical or disputed, so they are null.
//   rho  Density near 20–25 °C, g/cm³; gases at 0 °C and 1 atm (CRC; PubChem
//        element pages). Br and Hg are liquids; P is white phosphorus; C graphite;
//        Sn white tin.
//   mp   Melting point at 1 atm, K (CRC; PubChem). null for He (does not freeze at
//        1 atm), C and As (sublime at 1 atm) and elements known only as a few atoms.
//   xs   Structure of the stable solid at room temperature (metals and the
//        diamond-lattice group-14 elements): 'sc' | 'bcc' | 'fcc' | 'hcp' | 'diamond'
//        match a structure in crystal.html; other strings are descriptive.
//        (CRC "Crystal structures of the elements"; Kittel, Introduction to Solid State Physics.)
// ============================================

(function () {
    'use strict';

    const N = null;
    //        en     ie       r     ea       rho        mp        xs
    const ROWS = [
        /* 1 H  */[2.20, 1312.0, 31, 72.77, 0.0000899, 13.99, N],
        /* 2 He */[N, 2372.3, 28, N, 0.0001785, N, N],
        /* 3 Li */[0.98, 520.2, 128, 59.63, 0.534, 453.65, 'bcc'],
        /* 4 Be */[1.57, 899.5, 96, N, 1.85, 1560, 'hcp'],
        /* 5 B  */[2.04, 800.6, 84, 26.99, 2.34, 2349, N],
        /* 6 C  */[2.55, 1086.5, 76, 121.78, 2.267, N, 'diamond'],
        /* 7 N  */[3.04, 1402.3, 71, N, 0.001251, 63.15, N],
        /* 8 O  */[3.44, 1313.9, 66, 140.98, 0.001429, 54.36, N],
        /* 9 F  */[3.98, 1681.0, 57, 328.16, 0.001696, 53.48, N],
        /* 10 Ne */[N, 2080.7, 58, N, 0.0009002, 24.56, N],
        /* 11 Na */[0.93, 495.8, 166, 52.87, 0.968, 370.94, 'bcc'],
        /* 12 Mg */[1.31, 737.7, 141, N, 1.738, 923, 'hcp'],
        /* 13 Al */[1.61, 577.5, 121, 41.76, 2.70, 933.47, 'fcc'],
        /* 14 Si */[1.90, 786.5, 111, 134.07, 2.3296, 1687, 'diamond'],
        /* 15 P  */[2.19, 1011.8, 107, 72.04, 1.823, 317.3, N],
        /* 16 S  */[2.58, 999.6, 105, 200.41, 2.067, 388.36, N],
        /* 17 Cl */[3.16, 1251.2, 102, 348.58, 0.003214, 171.6, N],
        /* 18 Ar */[N, 1520.6, 106, N, 0.001784, 83.81, N],
        /* 19 K  */[0.82, 418.8, 203, 48.38, 0.862, 336.53, 'bcc'],
        /* 20 Ca */[1.00, 589.8, 176, 2.37, 1.55, 1115, 'fcc'],
        /* 21 Sc */[1.36, 633.1, 170, 18.1, 2.985, 1814, 'hcp'],
        /* 22 Ti */[1.54, 658.8, 160, 7.29, 4.506, 1941, 'hcp'],
        /* 23 V  */[1.63, 650.9, 153, 50.91, 6.11, 2183, 'bcc'],
        /* 24 Cr */[1.66, 652.9, 139, 65.21, 7.19, 2180, 'bcc'],
        /* 25 Mn */[1.55, 717.3, 139, N, 7.21, 1519, 'complex cubic (α-Mn)'],
        /* 26 Fe */[1.83, 762.5, 132, 14.79, 7.874, 1811, 'bcc'],
        /* 27 Co */[1.88, 760.4, 126, 63.90, 8.90, 1768, 'hcp'],
        /* 28 Ni */[1.91, 737.1, 124, 111.65, 8.908, 1728, 'fcc'],
        /* 29 Cu */[1.90, 745.5, 132, 119.24, 8.96, 1357.77, 'fcc'],
        /* 30 Zn */[1.65, 906.4, 122, N, 7.14, 692.68, 'hcp'],
        /* 31 Ga */[1.81, 578.8, 122, 41, 5.91, 302.91, 'orthorhombic'],
        /* 32 Ge */[2.01, 762.2, 120, 118.94, 5.323, 1211.40, 'diamond'],
        /* 33 As */[2.18, 947.0, 119, 77.65, 5.727, N, 'rhombohedral'],
        /* 34 Se */[2.55, 941.0, 120, 194.96, 4.81, 494, N],
        /* 35 Br */[2.96, 1139.9, 120, 324.54, 3.1028, 265.8, N],
        /* 36 Kr */[3.00, 1350.8, 116, N, 0.003749, 115.79, N],
        /* 37 Rb */[0.82, 403.0, 220, 46.88, 1.532, 312.46, 'bcc'],
        /* 38 Sr */[0.95, 549.5, 195, 5.02, 2.64, 1050, 'fcc'],
        /* 39 Y  */[1.22, 600.0, 190, 29.6, 4.472, 1799, 'hcp'],
        /* 40 Zr */[1.33, 640.1, 175, 41.81, 6.52, 2128, 'hcp'],
        /* 41 Nb */[1.6, 652.1, 164, 88.52, 8.57, 2750, 'bcc'],
        /* 42 Mo */[2.16, 684.3, 154, 72.10, 10.28, 2896, 'bcc'],
        /* 43 Tc */[1.9, 702, 147, N, 11.5, 2430, 'hcp'],
        /* 44 Ru */[2.2, 710.2, 146, 101.31, 12.45, 2607, 'hcp'],
        /* 45 Rh */[2.28, 719.7, 142, 110.27, 12.41, 2237, 'fcc'],
        /* 46 Pd */[2.20, 804.4, 139, 54.24, 12.023, 1828.05, 'fcc'],
        /* 47 Ag */[1.93, 731.0, 145, 125.86, 10.49, 1234.93, 'fcc'],
        /* 48 Cd */[1.69, 867.8, 144, N, 8.65, 594.22, 'hcp'],
        /* 49 In */[1.78, 558.3, 142, 37.04, 7.31, 429.75, 'tetragonal'],
        /* 50 Sn */[1.96, 708.6, 139, 107.30, 7.287, 505.08, 'tetragonal (white tin)'],
        /* 51 Sb */[2.05, 834, 139, 101.06, 6.685, 903.78, 'rhombohedral'],
        /* 52 Te */[2.1, 869.3, 138, 190.16, 6.24, 722.66, N],
        /* 53 I  */[2.66, 1008.4, 139, 295.15, 4.933, 386.85, N],
        /* 54 Xe */[2.6, 1170.4, 140, N, 0.005894, 161.4, N],
        /* 55 Cs */[0.79, 375.7, 244, 45.51, 1.93, 301.59, 'bcc'],
        /* 56 Ba */[0.89, 502.9, 215, 13.95, 3.51, 1000, 'bcc'],
        /* 57 La */[1.10, 538.1, 207, 53.79, 6.162, 1193, 'double hcp'],
        /* 58 Ce */[1.12, 534.4, 204, N, 6.770, 1068, 'fcc'],
        /* 59 Pr */[1.13, 527, 203, N, 6.77, 1208, 'double hcp'],
        /* 60 Nd */[1.14, 533.1, 201, N, 7.01, 1297, 'double hcp'],
        /* 61 Pm */[1.13, 540, 199, N, 7.26, 1315, 'double hcp'],
        /* 62 Sm */[1.17, 544.5, 198, N, 7.52, 1345, 'rhombohedral'],
        /* 63 Eu */[1.2, 547.1, 198, N, 5.264, 1099, 'bcc'],
        /* 64 Gd */[1.20, 593.4, 196, N, 7.90, 1585, 'hcp'],
        /* 65 Tb */[1.1, 565.8, 194, N, 8.23, 1629, 'hcp'],
        /* 66 Dy */[1.22, 573.0, 192, N, 8.540, 1680, 'hcp'],
        /* 67 Ho */[1.23, 581.0, 192, N, 8.79, 1734, 'hcp'],
        /* 68 Er */[1.24, 589.3, 189, N, 9.066, 1802, 'hcp'],
        /* 69 Tm */[1.25, 596.7, 190, N, 9.32, 1818, 'hcp'],
        /* 70 Yb */[1.1, 603.4, 187, N, 6.90, 1097, 'fcc'],
        /* 71 Lu */[1.27, 523.5, 187, N, 9.841, 1925, 'hcp'],
        /* 72 Hf */[1.3, 658.5, 175, 17.18, 13.31, 2506, 'hcp'],
        /* 73 Ta */[1.5, 761, 170, 31.07, 16.69, 3290, 'bcc'],
        /* 74 W  */[2.36, 770, 162, 78.76, 19.25, 3695, 'bcc'],
        /* 75 Re */[1.9, 760, 151, 5.83, 21.02, 3459, 'hcp'],
        /* 76 Os */[2.2, 840, 144, 103.99, 22.59, 3306, 'hcp'],
        /* 77 Ir */[2.20, 880, 141, 150.91, 22.56, 2719, 'fcc'],
        /* 78 Pt */[2.28, 870, 136, 205.04, 21.45, 2041.4, 'fcc'],
        /* 79 Au */[2.54, 890.1, 136, 222.75, 19.30, 1337.33, 'fcc'],
        /* 80 Hg */[2.00, 1007.1, 132, N, 13.534, 234.32, 'rhombohedral'],
        /* 81 Tl */[1.62, 589.4, 145, 36.4, 11.85, 577, 'hcp'],
        /* 82 Pb */[2.33, 715.6, 146, 34.42, 11.34, 600.61, 'fcc'],
        /* 83 Bi */[2.02, 703, 148, 90.92, 9.78, 544.7, 'rhombohedral'],
        /* 84 Po */[2.0, 812.1, 140, N, 9.196, 527, 'sc'],
        /* 85 At */[2.2, 899.0, 150, 233.09, N, N, N],
        /* 86 Rn */[2.2, 1037, 150, N, 0.00973, 202, N],
        /* 87 Fr */[0.79, 392.8, 260, N, N, N, N],
        /* 88 Ra */[0.9, 509.3, 221, N, 5.5, 973, 'bcc'],
        /* 89 Ac */[1.1, 499, 215, N, 10.07, 1323, 'fcc'],
        /* 90 Th */[1.3, 587, 206, 58.63, 11.72, 2023, 'fcc'],
        /* 91 Pa */[1.5, 568, 200, N, 15.37, 1841, 'tetragonal'],
        /* 92 U  */[1.38, 597.6, 196, N, 19.1, 1405.3, 'orthorhombic'],
        /* 93 Np */[1.36, 604.5, 190, N, 20.45, 912, 'orthorhombic'],
        /* 94 Pu */[1.28, 584.7, 187, N, 19.816, 912.5, 'monoclinic'],
        /* 95 Am */[1.13, 578, 180, N, 12, 1449, 'double hcp'],
        /* 96 Cm */[1.28, 581, 169, N, 13.51, 1613, 'double hcp'],
        /* 97 Bk */[1.3, 601, N, N, 14.78, 1259, 'double hcp'],
        /* 98 Cf */[1.3, 608, N, N, 15.1, 1173, 'double hcp'],
        /* 99 Es */[1.3, 619, N, N, 8.84, 1133, 'fcc'],
        /* 100 Fm */[1.3, 627, N, N, N, N, N],
        /* 101 Md */[1.3, 635, N, N, N, N, N],
        /* 102 No */[1.3, 639.3, N, N, N, N, N],
        /* 103 Lr */[N, 478.6, N, N, N, N, N],
    ];
    // Rf (104) – Og (118): only a few atoms have ever been made; no measured bulk properties.
    while (ROWS.length < 118) ROWS.push([N, N, N, N, N, N, N]);

    /** Elements with no bound anion (EA ≤ 0): He Be N Ne Mg Ar Mn Zn Kr Cd Xe Yb Hg Rn. */
    const UNBOUND = [2, 4, 7, 10, 12, 18, 25, 30, 36, 48, 54, 70, 80, 86];
    /** Elements that sublime rather than melt at 1 atm (sublimation point, K). */
    const SUBLIMES = { 6: 3915, 33: 887 };

    const KEYS = ['en', 'ie', 'r', 'ea', 'rho', 'mp'];

    const PROPS = {
        en: {
            label: 'Electronegativity', short: 'χ', unit: '', sig: 3, scale: 'linear',
            desc: 'Pauling electronegativity: how strongly an atom pulls shared electrons in a bond.',
            source: 'CRC Handbook, 97th ed. (Pauling scale)',
        },
        ie: {
            label: 'First ionisation energy', short: 'IE₁', unit: 'kJ/mol', sig: 4, scale: 'linear',
            desc: 'Energy to remove the outermost electron from one mole of gaseous atoms: X(g) → X⁺(g) + e⁻.',
            source: 'NIST Atomic Spectra Database (2023)',
        },
        r: {
            label: 'Atomic radius', short: 'r', unit: 'pm', sig: 3, scale: 'linear',
            desc: 'Single-bond covalent radius: half the distance between two bonded atoms of the element.',
            source: 'Cordero et al., Dalton Trans. 2008',
        },
        ea: {
            label: 'Electron affinity', short: 'EA', unit: 'kJ/mol', sig: 4, scale: 'linear',
            desc: 'Energy released when a gaseous atom gains an electron: X(g) + e⁻ → X⁻(g). Larger means a more stable anion.',
            source: 'CRC Handbook; Andersen et al. 1999',
        },
        rho: {
            label: 'Density', short: 'ρ', unit: 'g/cm³', sig: 3, scale: 'log',
            desc: 'Mass per volume near room temperature (gases at 0 °C, 1 atm). Coloured on a log scale because gases are about 1000× less dense than solids.',
            source: 'CRC Handbook; PubChem',
        },
        mp: {
            label: 'Melting point', short: 'T_m', unit: 'K', sig: 4, scale: 'linear',
            desc: 'Temperature at which the solid melts at 1 atm.',
            source: 'CRC Handbook; PubChem',
        },
    };

    /**
     * Property value for an element, or null.
     * @param {number} z  1–118
     * @param {'en'|'ie'|'r'|'ea'|'rho'|'mp'} key
     */
    function get(z, key) {
        const row = ROWS[z - 1];
        const i = KEYS.indexOf(key);
        if (!row || i < 0) return null;
        const v = row[i];
        return typeof v === 'number' && isFinite(v) ? v : null;
    }

    /** Room-temperature solid structure (string) or null. */
    function structure(z) {
        const row = ROWS[z - 1];
        return row ? row[6] : null;
    }

    window.ChemElementProps = Object.freeze({
        keys: KEYS.slice(),
        props: PROPS,
        get,
        structure,
        unbound: UNBOUND.slice(),
        sublimes: Object.assign({}, SUBLIMES),
        count: ROWS.length,
    });
})();

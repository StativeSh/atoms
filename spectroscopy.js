// ============================================
//  ChemVerse — Spectroscopy Simulator
//  IR band lists (incl. fingerprint region), ¹H / ¹³C NMR,
//  UV-Vis with ε and Beer–Lambert quantitation, EI mass spectra.
//
//  All peak positions are approximate literature values, rounded, from the
//  NIST Chemistry WebBook (IR gas/condensed-phase, EI-MS, UV-Vis) and SDBS
//  (AIST) for NMR in CDCl₃. Intensities are qualitative.
// ============================================

(function () {
    'use strict';

    const CV = window.ChemVerse;
    const P = CV.palette;

    // ─── Colour families (palette tokens; text uses the text-* variant) ───
    const FAMILY = {
        OH: { label: 'O–H', dot: 'data-red', text: 'text-red' },
        NH: { label: 'N–H', dot: 'data-blue', text: 'text-blue' },
        CH: { label: 'C–H', dot: 'data-green', text: 'text-green' },
        TRIPLE: { label: 'C≡C, C≡N', dot: 'data-violet', text: 'text-violet' },
        CO: { label: 'C=O', dot: 'data-orange', text: 'text-orange' },
        CC: { label: 'C=C, ring', dot: 'data-teal', text: 'text-teal' },
        SINGLE: { label: 'C–O, C–N, C–X', dot: 'data-amber', text: 'text-amber' },
        SKEL: { label: 'Skeletal', dot: 'muted', text: 'muted-strong' },
    };

    // ─── IR correlation table: group → typical range (cm⁻¹) ───
    const IR_GROUPS = {
        'O-H (alcohol)': { range: [3200, 3550], fam: 'OH', desc: 'Hydrogen-bonded alcohol O–H stretch: strong and broad' },
        'O-H (acid)': { range: [2500, 3300], fam: 'OH', desc: 'Carboxylic acid O–H stretch: very broad because the acid forms H-bonded dimers' },
        'N-H': { range: [3150, 3500], fam: 'NH', desc: 'N–H stretch. A primary NH₂ gives two bands (asymmetric and symmetric)' },
        'C-H (sp)': { range: [3260, 3330], fam: 'CH', desc: 'Terminal alkyne ≡C–H stretch: strong and sharp' },
        'C-H (sp²)': { range: [3000, 3110], fam: 'CH', desc: 'Alkene or arene C–H stretch, just above 3000 cm⁻¹' },
        'C-H (sp³)': { range: [2840, 3030], fam: 'CH', desc: 'Alkyl C–H stretch, mostly below 3000 cm⁻¹ (electronegative neighbours push it higher)' },
        'C-H (aldehyde)': { range: [2690, 2850], fam: 'CH', desc: 'Aldehyde C–H stretch: a Fermi doublet near 2820 and 2720 cm⁻¹' },
        'C≡C': { range: [2100, 2260], fam: 'TRIPLE', desc: 'Alkyne C≡C stretch: weak (strongest for terminal alkynes)' },
        'C≡N': { range: [2210, 2260], fam: 'TRIPLE', desc: 'Nitrile C≡N stretch: medium and sharp' },
        'Overtone (arene)': { range: [1650, 2000], fam: 'CC', desc: 'Weak aromatic overtone and combination bands' },
        'C=O (ester)': { range: [1735, 1750], fam: 'CO', desc: 'Saturated ester C=O stretch' },
        'C=O (aldehyde)': { range: [1720, 1740], fam: 'CO', desc: 'Saturated aldehyde C=O stretch' },
        'C=O (ketone)': { range: [1705, 1725], fam: 'CO', desc: 'Saturated ketone C=O stretch' },
        'C=O (acid)': { range: [1700, 1725], fam: 'CO', desc: 'Carboxylic acid C=O stretch (dimer)' },
        'C=O (amide)': { range: [1630, 1690], fam: 'CO', desc: 'Amide I band (C=O stretch), lowered by N lone-pair donation' },
        'C=C': { range: [1590, 1680], fam: 'CC', desc: 'Alkene C=C stretch; conjugation lowers it toward 1600 cm⁻¹' },
        'N-H bend': { range: [1550, 1650], fam: 'NH', desc: 'NH₂ scissoring bend' },
        'C=C (aromatic)': { range: [1450, 1610], fam: 'CC', desc: 'Aromatic ring C=C stretches (often a pair near 1600 and 1500)' },
        'C-H bend': { range: [1340, 1470], fam: 'CH', desc: 'C–H bending: CH₂ scissor ~1465, CH₃ ~1450 and ~1375 cm⁻¹' },
        'O-H bend': { range: [1300, 1440], fam: 'OH', desc: 'In-plane C–O–H bend' },
        'C-N': { range: [1020, 1400], fam: 'SINGLE', desc: 'C–N stretch (aryl amines ~1280, amides up to ~1400 cm⁻¹)' },
        'C-H bend (C–X)': { range: [1150, 1300], fam: 'CH', desc: 'C–H wag or bend on a carbon bearing a halogen' },
        'C-O': { range: [1000, 1300], fam: 'SINGLE', desc: 'C–O stretch (alcohols, ethers, esters): strong' },
        'C-H in-plane (arene)': { range: [1000, 1300], fam: 'CH', desc: 'Aromatic C–H in-plane bend' },
        '=C-H wag': { range: [880, 1000], fam: 'CH', desc: 'Alkene =C–H out-of-plane wag (vinyl: ~990 and ~910 cm⁻¹)' },
        'O-H oop (acid)': { range: [900, 960], fam: 'OH', desc: 'Broad O–H out-of-plane wag of an acid dimer' },
        'C-H oop (arene)': { range: [670, 900], fam: 'CH', desc: 'Aromatic C–H out-of-plane bend; its pattern shows the ring substitution' },
        '≡C-H bend': { range: [610, 700], fam: 'CH', desc: 'Terminal alkyne ≡C–H bend: strong, fairly broad' },
        'C-Cl': { range: [600, 800], fam: 'SINGLE', desc: 'C–Cl stretch' },
        'C-Br': { range: [500, 690], fam: 'SINGLE', desc: 'C–Br stretch' },
        Skeletal: { range: [400, 1200], fam: 'SKEL', desc: 'Skeletal stretches, rocks and bends: unique to each molecule (fingerprint)' },
    };
    // Groups that are not diagnostic on their own (still drawn, not listed as functional groups)
    const NON_DIAGNOSTIC = new Set(['C-H bend', 'Skeletal', 'C-H in-plane (arene)', 'C-H bend (C–X)', 'Overtone (arene)', 'O-H bend']);

    const STRENGTH = { s: 'strong', m: 'medium', w: 'weak' };
    const STRENGTH_A = { s: 0.95, m: 0.5, w: 0.2 }; // peak absorbance units for the drawn trace

    // ─── Molecules ───
    // ir:  [wavenumber cm⁻¹, s|m|w, half-width cm⁻¹, group, assignment]
    // h1:  { d: ppm, n: H count, J: [[neighbours, J Hz]…], br: width Hz, label, assign }
    // c13: { d: ppm, type: C|CH|CH2|CH3, count, assign }
    // uv:  { bands: [[λmax nm, ε L mol⁻¹ cm⁻¹, transition]], solvent, note }
    // ms:  [[ion formula, relative intensity of its lightest isotopologue, description]]; first = M⁺·
    const MOLECULES = [
        {
            id: 'ethanol', name: 'Ethanol', formula: 'C₂H₅OH', ms: 'C2H6O', cas: 'C64175',
            structure: 'CH₃–CH₂–OH', irPhase: 'liquid film',
            ir: [
                [3340, 's', 130, 'O-H (alcohol)', 'O–H stretch, hydrogen-bonded'],
                [2972, 's', 14, 'C-H (sp³)', 'CH₃ asymmetric C–H stretch'],
                [2928, 'm', 14, 'C-H (sp³)', 'CH₂ C–H stretch'],
                [2885, 'm', 14, 'C-H (sp³)', 'Symmetric C–H stretch'],
                [1452, 'm', 14, 'C-H bend', 'CH₂/CH₃ bend'],
                [1381, 'm', 12, 'C-H bend', 'CH₃ symmetric (umbrella) bend'],
                [1330, 'w', 25, 'O-H bend', 'In-plane C–O–H bend'],
                [1088, 'm', 14, 'C-O', 'C–O stretch (coupled with C–C)'],
                [1048, 's', 16, 'C-O', 'C–O stretch of a primary alcohol'],
                [880, 'm', 12, 'Skeletal', 'C–C–O symmetric stretch'],
            ],
            h1: [
                { d: 3.69, n: 2, J: [[3, 7.0]], label: 'CH₂', assign: 'O–CH₂, deshielded by oxygen; split by CH₃' },
                { d: 2.61, n: 1, br: 8, label: 'OH', assign: 'O–H: exchanges quickly, so no coupling; shift varies with concentration' },
                { d: 1.22, n: 3, J: [[2, 7.0]], label: 'CH₃', assign: 'CH₃ split by the neighbouring CH₂' },
            ],
            c13: [
                { d: 58.3, type: 'CH2', count: 1, assign: 'O–CH₂' },
                { d: 18.4, type: 'CH3', count: 1, assign: 'CH₃' },
            ],
            uv: { bands: [], solvent: '', note: 'No absorption above 200 nm: σ→σ* and n→σ* lie in the vacuum UV' },
            msFrag: [
                ['C2H6O', 22, 'Molecular ion M⁺·'],
                ['C2H5O', 51, 'M − H (α-cleavage)'],
                ['CH3O', 100, 'M − CH₃: CH₂=OH⁺ from α-cleavage'],
                ['CHO', 29, 'HCO⁺'],
                ['C2H3', 23, 'C₂H₃⁺'],
            ],
        },
        {
            id: 'acetic-acid', name: 'Acetic Acid', formula: 'CH₃COOH', ms: 'C2H4O2', cas: 'C64197',
            structure: 'CH₃–C(=O)–OH', irPhase: 'liquid film',
            ir: [
                [3000, 's', 260, 'O-H (acid)', 'O–H stretch of the H-bonded dimer (2500–3300)'],
                [1712, 's', 18, 'C=O (acid)', 'C=O stretch, acid dimer'],
                [1412, 'm', 16, 'O-H bend', 'C–O–H in-plane bend coupled with C–O'],
                [1294, 's', 18, 'C-O', 'C–O stretch'],
                [935, 'm', 40, 'O-H oop (acid)', 'O–H out-of-plane wag (dimer)'],
                [620, 'm', 15, 'Skeletal', 'O=C–O bend'],
            ],
            h1: [
                { d: 11.4, n: 1, br: 30, label: 'COOH', assign: 'Acid O–H: strongly deshielded, broad, exchanges' },
                { d: 2.10, n: 3, J: [], label: 'CH₃', assign: 'CH₃ next to C=O; no neighbouring H' },
            ],
            c13: [
                { d: 178.0, type: 'C', count: 1, assign: 'COOH carbonyl' },
                { d: 20.8, type: 'CH3', count: 1, assign: 'CH₃' },
            ],
            uv: { bands: [[204, 41, 'n→π*']], solvent: 'water', note: 'Weak carbonyl n→π* band near the solvent cutoff' },
            msFrag: [
                ['C2H4O2', 75, 'Molecular ion M⁺·'],
                ['CHO2', 89, 'M − CH₃: COOH⁺'],
                ['C2H3O', 100, 'M − OH: acylium CH₃CO⁺'],
                ['C2H2O', 14, 'M − H₂O: ketene ion'],
                ['CH3', 28, 'CH₃⁺'],
            ],
        },
        {
            id: 'acetone', name: 'Acetone', formula: 'CH₃COCH₃', ms: 'C3H6O', cas: 'C67641',
            structure: 'CH₃–C(=O)–CH₃', irPhase: 'liquid film',
            ir: [
                [2967, 'w', 14, 'C-H (sp³)', 'CH₃ C–H stretch'],
                [2925, 'w', 12, 'C-H (sp³)', 'CH₃ C–H stretch'],
                [1716, 's', 14, 'C=O (ketone)', 'C=O stretch, saturated ketone'],
                [1421, 'm', 14, 'C-H bend', 'CH₃ asymmetric bend'],
                [1363, 's', 12, 'C-H bend', 'CH₃ symmetric bend (intensified next to C=O)'],
                [1222, 's', 14, 'Skeletal', 'C–C(=O)–C asymmetric stretch'],
                [1093, 'm', 12, 'Skeletal', 'CH₃ rock'],
                [530, 'm', 12, 'Skeletal', 'C–C=O bend'],
            ],
            h1: [
                { d: 2.17, n: 6, J: [], label: '2 × CH₃', assign: 'Two equivalent CH₃ groups next to C=O; no neighbouring H' },
            ],
            c13: [
                { d: 206.7, type: 'C', count: 1, assign: 'Ketone C=O' },
                { d: 30.8, type: 'CH3', count: 2, assign: '2 × CH₃ (equivalent)' },
            ],
            uv: { bands: [[279, 15, 'n→π*']], solvent: 'hexane', note: 'Symmetry-forbidden n→π* band, so ε is small' },
            msFrag: [
                ['C3H6O', 64, 'Molecular ion M⁺·'],
                ['C2H3O', 100, 'M − CH₃: acylium CH₃CO⁺ (α-cleavage)'],
                ['C2H2O', 8, 'Ketene ion'],
                ['C2H3', 6, 'C₂H₃⁺'],
                ['CH3', 26, 'CH₃⁺'],
            ],
        },
        {
            id: 'benzene', name: 'Benzene', formula: 'C₆H₆', ms: 'C6H6', cas: 'C71432',
            structure: 'Aromatic ring', irPhase: 'liquid film',
            ir: [
                [3091, 'm', 10, 'C-H (sp²)', 'Aromatic C–H stretch'],
                [3036, 'm', 12, 'C-H (sp²)', 'Aromatic C–H stretch'],
                [1960, 'w', 14, 'Overtone (arene)', 'Overtone/combination band'],
                [1815, 'w', 14, 'Overtone (arene)', 'Overtone/combination band'],
                [1479, 's', 10, 'C=C (aromatic)', 'Ring C=C stretch'],
                [1036, 'm', 10, 'C-H in-plane (arene)', 'In-plane C–H bend'],
                [674, 's', 10, 'C-H oop (arene)', 'C–H out-of-plane bend'],
            ],
            h1: [
                { d: 7.36, n: 6, J: [], label: 'Ar–H', assign: 'Six equivalent ring H, deshielded by the ring current' },
            ],
            c13: [
                { d: 128.4, type: 'CH', count: 6, assign: 'Six equivalent ring carbons' },
            ],
            uv: { bands: [[204, 7900, 'π→π* (E₂ band)'], [254, 204, 'π→π* (B band, symmetry-forbidden)']], solvent: 'hexane', note: 'The 254 nm band shows vibrational fine structure in a real spectrum' },
            msFrag: [
                ['C6H6', 100, 'Molecular ion M⁺· (stable aromatic ion)'],
                ['C6H5', 22, 'M − H: phenyl C₆H₅⁺'],
                ['C4H4', 19, 'M − C₂H₂'],
                ['C4H3', 15, 'C₄H₃⁺'],
                ['C4H2', 14, 'C₄H₂⁺·'],
                ['C3H3', 12, 'Cyclopropenyl C₃H₃⁺'],
            ],
        },
        {
            id: 'acetaldehyde', name: 'Acetaldehyde', formula: 'CH₃CHO', ms: 'C2H4O', cas: 'C75070',
            structure: 'CH₃–C(=O)–H', irPhase: 'gas',
            ir: [
                [2965, 'm', 14, 'C-H (sp³)', 'CH₃ C–H stretch'],
                [2822, 'm', 12, 'C-H (aldehyde)', 'Aldehyde C–H stretch (Fermi doublet)'],
                [2722, 'm', 12, 'C-H (aldehyde)', 'Aldehyde C–H, Fermi-doublet partner'],
                [1730, 's', 14, 'C=O (aldehyde)', 'C=O stretch'],
                [1430, 'm', 12, 'C-H bend', 'CH₃ asymmetric bend'],
                [1352, 'm', 12, 'C-H bend', 'CH₃ symmetric bend'],
                [1122, 'm', 12, 'Skeletal', 'C–C–O stretch'],
            ],
            h1: [
                { d: 9.79, n: 1, J: [[3, 2.9]], label: 'CHO', assign: 'Aldehyde H: strongly deshielded by C=O; small coupling to CH₃' },
                { d: 2.20, n: 3, J: [[1, 2.9]], label: 'CH₃', assign: 'CH₃ split by the single aldehyde H' },
            ],
            c13: [
                { d: 200.5, type: 'CH', count: 1, assign: 'Aldehyde C=O' },
                { d: 31.0, type: 'CH3', count: 1, assign: 'CH₃' },
            ],
            uv: { bands: [[290, 17, 'n→π*']], solvent: 'hexane', note: 'Weak carbonyl n→π* band' },
            msFrag: [
                ['C2H4O', 80, 'Molecular ion M⁺·'],
                ['C2H3O', 40, 'M − H: CH₃CO⁺'],
                ['CHO', 100, 'M − CH₃: HCO⁺ (α-cleavage)'],
                ['CH3', 35, 'CH₃⁺'],
            ],
        },
        {
            id: 'ethyl-acetate', name: 'Ethyl Acetate', formula: 'CH₃COOC₂H₅', ms: 'C4H8O2', cas: 'C141786',
            structure: 'CH₃–C(=O)–O–CH₂–CH₃', irPhase: 'liquid film',
            ir: [
                [2984, 'm', 14, 'C-H (sp³)', 'C–H stretch'],
                [2940, 'w', 14, 'C-H (sp³)', 'C–H stretch'],
                [1742, 's', 14, 'C=O (ester)', 'C=O stretch, saturated ester'],
                [1447, 'm', 12, 'C-H bend', 'CH₂/CH₃ bend'],
                [1373, 'm', 12, 'C-H bend', 'Acetyl CH₃ symmetric bend'],
                [1240, 's', 20, 'C-O', 'C(=O)–O stretch (the "acetate band")'],
                [1048, 's', 14, 'C-O', 'O–C–C stretch'],
                [938, 'w', 10, 'Skeletal', 'Skeletal stretch'],
                [848, 'w', 10, 'Skeletal', 'Skeletal stretch'],
            ],
            h1: [
                { d: 4.12, n: 2, J: [[3, 7.1]], label: 'OCH₂', assign: 'O–CH₂, deshielded by the ester oxygen; split by CH₃' },
                { d: 2.05, n: 3, J: [], label: 'COCH₃', assign: 'Acetyl CH₃ next to C=O; no neighbouring H' },
                { d: 1.26, n: 3, J: [[2, 7.1]], label: 'CH₃', assign: 'Ethyl CH₃ split by CH₂' },
            ],
            c13: [
                { d: 171.1, type: 'C', count: 1, assign: 'Ester C=O' },
                { d: 60.5, type: 'CH2', count: 1, assign: 'O–CH₂' },
                { d: 21.0, type: 'CH3', count: 1, assign: 'Acetyl CH₃' },
                { d: 14.2, type: 'CH3', count: 1, assign: 'Ethyl CH₃' },
            ],
            uv: { bands: [[211, 57, 'n→π*']], solvent: 'hexane', note: 'Ester n→π* band, shifted below a ketone’s by the OR group' },
            msFrag: [
                ['C4H8O2', 9, 'Molecular ion M⁺·'],
                ['C3H5O2', 5, 'M − CH₃'],
                ['C4H6O', 12, 'M − H₂O'],
                ['C2H5O2', 15, 'McLafferty-type rearrangement, CH₃C(OH)₂⁺'],
                ['C2H5O', 16, 'OC₂H₅⁺'],
                ['C2H3O', 100, 'Acylium CH₃CO⁺ (α-cleavage)'],
                ['C2H5', 16, 'C₂H₅⁺'],
            ],
        },
        {
            id: 'aniline', name: 'Aniline', formula: 'C₆H₅NH₂', ms: 'C6H7N', cas: 'C62533',
            structure: 'C₆H₅–NH₂', irPhase: 'liquid film',
            ir: [
                [3433, 'm', 22, 'N-H', 'N–H asymmetric stretch (NH₂)'],
                [3356, 'm', 22, 'N-H', 'N–H symmetric stretch (NH₂)'],
                [3036, 'w', 12, 'C-H (sp²)', 'Aromatic C–H stretch'],
                [1619, 's', 14, 'N-H bend', 'NH₂ scissoring bend'],
                [1601, 's', 10, 'C=C (aromatic)', 'Ring C=C stretch'],
                [1499, 's', 10, 'C=C (aromatic)', 'Ring C=C stretch'],
                [1278, 's', 14, 'C-N', 'Aryl C–N stretch'],
                [1176, 'w', 10, 'C-H in-plane (arene)', 'In-plane C–H bend'],
                [754, 's', 12, 'C-H oop (arene)', 'C–H out-of-plane bend (monosubstituted ring)'],
                [692, 's', 10, 'C-H oop (arene)', 'Ring bend (monosubstituted ring)'],
            ],
            h1: [
                { d: 7.17, n: 2, J: [[2, 7.8]], label: 'meta-H', assign: 'meta H, split by two ortho/para neighbours (first-order)' },
                { d: 6.77, n: 1, J: [[2, 7.4]], label: 'para-H', assign: 'para H, shielded by NH₂ donation' },
                { d: 6.70, n: 2, J: [[1, 7.8]], label: 'ortho-H', assign: 'ortho H, most shielded by NH₂ donation' },
                { d: 3.60, n: 2, br: 20, label: 'NH₂', assign: 'N–H: broad, exchanges; no coupling observed' },
            ],
            c13: [
                { d: 146.4, type: 'C', count: 1, assign: 'ipso C–N' },
                { d: 129.3, type: 'CH', count: 2, assign: 'meta CH' },
                { d: 118.6, type: 'CH', count: 1, assign: 'para CH' },
                { d: 115.1, type: 'CH', count: 2, assign: 'ortho CH' },
            ],
            uv: { bands: [[230, 8600, 'π→π* (shifted by NH₂ conjugation)'], [280, 1430, 'π→π* (B band, intensified by NH₂)']], solvent: 'ethanol', note: 'The NH₂ lone pair conjugates with the ring, raising λ and ε relative to benzene' },
            msFrag: [
                ['C6H7N', 100, 'Molecular ion M⁺· (odd mass: one N, nitrogen rule)'],
                ['C6H6N', 10, 'M − H'],
                ['C5H6', 33, 'M − HCN'],
                ['C5H5', 15, 'C₅H₅⁺'],
                ['C3H3', 12, 'C₃H₃⁺'],
            ],
        },
        {
            id: '1-hexyne', name: '1-Hexyne', formula: 'HC≡C(CH₂)₃CH₃', ms: 'C6H10', cas: 'C693027',
            structure: 'HC≡C–CH₂–CH₂–CH₂–CH₃', irPhase: 'liquid film',
            ir: [
                [3312, 's', 14, 'C-H (sp)', '≡C–H stretch'],
                [2961, 's', 14, 'C-H (sp³)', 'CH₃ C–H stretch'],
                [2935, 's', 14, 'C-H (sp³)', 'CH₂ C–H stretch'],
                [2875, 'm', 12, 'C-H (sp³)', 'Symmetric C–H stretch'],
                [2120, 'w', 10, 'C≡C', 'C≡C stretch (terminal)'],
                [1466, 'm', 12, 'C-H bend', 'CH₂ scissor'],
                [1380, 'w', 10, 'C-H bend', 'CH₃ umbrella bend'],
                [630, 's', 25, '≡C-H bend', '≡C–H bend'],
            ],
            h1: [
                { d: 2.18, n: 2, J: [[2, 7.0], [1, 2.6]], label: 'C≡C–CH₂', assign: 'Propargylic CH₂: triplet from CH₂, doublet from long-range ≡C–H coupling' },
                { d: 1.94, n: 1, J: [[2, 2.6]], label: '≡C–H', assign: 'Alkyne H, shielded by the triple bond’s π cylinder; long-range coupling' },
                { d: 1.52, n: 2, J: [[4, 7.0]], label: 'CH₂', assign: 'C4 CH₂ (n + 1 approximation with equal J)' },
                { d: 1.42, n: 2, J: [[5, 7.2]], label: 'CH₂', assign: 'C5 CH₂ (n + 1 approximation with equal J)' },
                { d: 0.91, n: 3, J: [[2, 7.2]], label: 'CH₃', assign: 'Terminal CH₃ split by CH₂' },
            ],
            c13: [
                { d: 84.7, type: 'C', count: 1, assign: 'C2 (internal alkyne C)' },
                { d: 68.2, type: 'CH', count: 1, assign: 'C1 (≡CH)' },
                { d: 30.8, type: 'CH2', count: 1, assign: 'C4' },
                { d: 22.0, type: 'CH2', count: 1, assign: 'C5' },
                { d: 18.2, type: 'CH2', count: 1, assign: 'C3 (propargylic)' },
                { d: 13.6, type: 'CH3', count: 1, assign: 'C6 (CH₃)' },
            ],
            uv: { bands: [], solvent: '', note: 'An isolated C≡C absorbs below 190 nm (vacuum UV)' },
            msFrag: [
                ['C6H10', 5, 'Molecular ion M⁺· (weak)'],
                ['C5H7', 100, 'M − CH₃'],
                ['C4H6', 60, 'M − C₂H₄ (rearrangement)'],
                ['C3H5', 80, 'C₃H₅⁺'],
                ['C3H3', 55, 'Propargyl C₃H₃⁺'],
                ['C2H3', 40, 'C₂H₃⁺'],
            ],
        },
        {
            id: 'acetonitrile', name: 'Acetonitrile', formula: 'CH₃CN', ms: 'C2H3N', cas: 'C75058',
            structure: 'CH₃–C≡N', irPhase: 'liquid film',
            ir: [
                [3003, 'w', 10, 'C-H (sp³)', 'CH₃ asymmetric stretch'],
                [2945, 'w', 10, 'C-H (sp³)', 'CH₃ symmetric stretch'],
                [2254, 'm', 10, 'C≡N', 'C≡N stretch'],
                [1445, 'm', 12, 'C-H bend', 'CH₃ asymmetric bend'],
                [1375, 'm', 10, 'C-H bend', 'CH₃ symmetric bend'],
                [1040, 'm', 10, 'Skeletal', 'CH₃ rock'],
                [918, 'w', 10, 'Skeletal', 'C–C stretch'],
            ],
            h1: [
                { d: 2.10, n: 3, J: [], label: 'CH₃', assign: 'CH₃ next to C≡N; no neighbouring H' },
            ],
            c13: [
                { d: 116.4, type: 'C', count: 1, assign: 'C≡N' },
                { d: 1.9, type: 'CH3', count: 1, assign: 'CH₃ (shielded by the C≡N π system)' },
            ],
            uv: { bands: [], solvent: '', note: 'Transparent above ~190 nm, which is why it is a common HPLC/UV solvent' },
            msFrag: [
                ['C2H3N', 100, 'Molecular ion M⁺· (odd mass: one N)'],
                ['C2H2N', 49, 'M − H'],
                ['C2HN', 17, 'M − 2H'],
                ['C2N', 9, 'M − 3H'],
            ],
        },
        {
            id: 'chloroform', name: 'Chloroform', formula: 'CHCl₃', ms: 'CHCl3', cas: 'C67663',
            structure: 'H–CCl₃', irPhase: 'liquid film',
            ir: [
                [3020, 'w', 10, 'C-H (sp³)', 'C–H stretch (raised by three Cl)'],
                [1216, 's', 12, 'C-H bend (C–X)', 'C–H bend'],
                [760, 's', 18, 'C-Cl', 'C–Cl asymmetric stretch'],
                [668, 'm', 10, 'C-Cl', 'C–Cl symmetric stretch'],
            ],
            h1: [
                { d: 7.26, n: 1, J: [], label: 'CHCl₃', assign: 'Single H strongly deshielded by three Cl (the CDCl₃ residual peak)' },
            ],
            c13: [
                { d: 77.4, type: 'CH', count: 1, assign: 'CHCl₃ carbon' },
            ],
            uv: { bands: [], solvent: '', note: 'Absorbs only below its ~245 nm cutoff (n→σ* of C–Cl)' },
            msFrag: [
                ['CHCl3', 1.5, 'Molecular ion M⁺· (weak)'],
                ['CCl3', 9, 'M − H'],
                ['CHCl2', 100, 'M − Cl: CHCl₂⁺'],
                ['CHCl', 12, 'CHCl⁺·'],
                ['CCl', 30, 'CCl⁺'],
                ['Cl', 8, 'Cl⁺'],
            ],
        },
        {
            id: 'acetamide', name: 'Acetamide', formula: 'CH₃CONH₂', ms: 'C2H5NO', cas: 'C60355',
            structure: 'CH₃–C(=O)–NH₂', irPhase: 'solid (KBr)',
            ir: [
                [3350, 's', 60, 'N-H', 'N–H asymmetric stretch (H-bonded)'],
                [3180, 's', 60, 'N-H', 'N–H symmetric stretch (H-bonded)'],
                [1670, 's', 20, 'C=O (amide)', 'Amide I (C=O stretch)'],
                [1630, 's', 16, 'N-H bend', 'NH₂ bend (amide II region)'],
                [1395, 's', 14, 'C-N', 'C–N stretch'],
                [870, 'w', 12, 'Skeletal', 'C–C stretch'],
                [580, 'm', 20, 'Skeletal', 'N–C=O bend'],
            ],
            h1: [
                { d: 5.8, n: 2, br: 60, label: 'NH₂', assign: 'Amide N–H: broad (restricted C–N rotation and exchange)' },
                { d: 2.02, n: 3, J: [], label: 'CH₃', assign: 'CH₃ next to C=O; no neighbouring H' },
            ],
            c13: [
                { d: 173.0, type: 'C', count: 1, assign: 'Amide C=O' },
                { d: 22.6, type: 'CH3', count: 1, assign: 'CH₃' },
            ],
            uv: { bands: [[214, 60, 'n→π*']], solvent: 'water', note: 'Weak amide n→π* shoulder on a much stronger π→π* band below 200 nm' },
            msFrag: [
                ['C2H5NO', 100, 'Molecular ion M⁺· (odd mass: one N)'],
                ['CH2NO', 75, 'M − CH₃: CONH₂⁺'],
                ['C2H3O', 50, 'M − NH₂: CH₃CO⁺'],
                ['C2H2O', 30, 'Ketene ion'],
                ['CH3', 20, 'CH₃⁺'],
            ],
        },
        {
            id: 'butadiene', name: '1,3-Butadiene', formula: 'CH₂=CH–CH=CH₂', ms: 'C4H6', cas: 'C106990',
            structure: 'CH₂=CH–CH=CH₂', irPhase: 'gas',
            ir: [
                [3101, 'm', 12, 'C-H (sp²)', '=CH₂ asymmetric stretch'],
                [3014, 'w', 12, 'C-H (sp²)', '=C–H stretch'],
                [1599, 'm', 12, 'C=C', 'C=C stretch, lowered by conjugation'],
                [1380, 'w', 10, 'C-H bend', '=CH₂ scissor'],
                [1013, 's', 10, '=C-H wag', 'trans =C–H wag'],
                [908, 's', 10, '=C-H wag', '=CH₂ wag'],
            ],
            h1: [
                { d: 6.30, n: 2, J: [[1, 17.0], [1, 10.4], [1, 10.0]], label: '=CH–', assign: 'Internal vinyl H: trans (17 Hz), cis (10 Hz) and vicinal (10 Hz) couplings' },
                { d: 5.17, n: 2, J: [[1, 17.0]], label: '=CH₂ (trans)', assign: 'Terminal H trans to the internal H (geminal coupling ignored)' },
                { d: 5.06, n: 2, J: [[1, 10.0]], label: '=CH₂ (cis)', assign: 'Terminal H cis to the internal H (geminal coupling ignored)' },
            ],
            c13: [
                { d: 137.2, type: 'CH', count: 2, assign: 'C2/C3 (=CH–)' },
                { d: 116.6, type: 'CH2', count: 2, assign: 'C1/C4 (=CH₂)' },
            ],
            uv: { bands: [[217, 21000, 'π→π* (conjugated diene)']], solvent: 'hexane', note: 'Conjugation narrows the HOMO–LUMO gap; Woodward–Fieser base value 217 nm' },
            msFrag: [
                ['C4H6', 88, 'Molecular ion M⁺·'],
                ['C4H5', 60, 'M − H'],
                ['C4H2', 18, 'C₄H₂⁺·'],
                ['C3H3', 100, 'M − CH₃: C₃H₃⁺'],
                ['C2H4', 30, 'C₂H₄⁺·'],
                ['C2H3', 42, 'C₂H₃⁺'],
            ],
        },
        {
            id: 'bromoethane', name: 'Bromoethane', formula: 'CH₃CH₂Br', ms: 'C2H5Br', cas: 'C74964',
            structure: 'CH₃–CH₂–Br', irPhase: 'liquid film',
            ir: [
                [2977, 'm', 14, 'C-H (sp³)', 'C–H stretch'],
                [2930, 'w', 12, 'C-H (sp³)', 'C–H stretch'],
                [1450, 'm', 12, 'C-H bend', 'CH₃/CH₂ bend'],
                [1384, 'w', 10, 'C-H bend', 'CH₃ umbrella bend'],
                [1252, 's', 12, 'C-H bend (C–X)', 'CH₂–Br wag'],
                [1060, 'w', 10, 'Skeletal', 'C–C stretch'],
                [962, 'm', 10, 'Skeletal', 'CH₃ rock'],
                [770, 'w', 10, 'Skeletal', 'CH₂ rock'],
                [583, 's', 14, 'C-Br', 'C–Br stretch'],
            ],
            h1: [
                { d: 3.43, n: 2, J: [[3, 7.3]], label: 'CH₂Br', assign: 'CH₂ deshielded by Br; split by CH₃' },
                { d: 1.67, n: 3, J: [[2, 7.3]], label: 'CH₃', assign: 'CH₃ split by CH₂' },
            ],
            c13: [
                { d: 28.0, type: 'CH2', count: 1, assign: 'CH₂Br' },
                { d: 19.4, type: 'CH3', count: 1, assign: 'CH₃' },
            ],
            uv: { bands: [[208, 300, 'n→σ* (C–Br)']], solvent: 'hexane', note: 'Lone-pair n→σ* band of the C–Br bond' },
            msFrag: [
                ['C2H5Br', 97, 'Molecular ion M⁺· with M+2 from ⁸¹Br'],
                ['CH2Br', 5, 'M − CH₃: CH₂Br⁺'],
                ['Br', 6, 'Br⁺'],
                ['C2H5', 100, 'M − Br: C₂H₅⁺'],
                ['C2H3', 45, 'C₂H₃⁺'],
                ['C2H2', 12, 'C₂H₂⁺·'],
            ],
        },
    ];

    // ═══════════════════════════════════════════════
    //  Pure chemistry helpers
    // ═══════════════════════════════════════════════

    // Isotope abundances by nominal-mass offset (IUPAC representative values)
    const ISOTOPES = {
        H: [[0, 0.999885], [1, 0.000115]],
        C: [[0, 0.9893], [1, 0.0107]],
        N: [[0, 0.99636], [1, 0.00364]],
        O: [[0, 0.99757], [1, 0.00038], [2, 0.00205]],
        Cl: [[0, 0.7576], [2, 0.2424]],
        Br: [[0, 0.5069], [2, 0.4931]],
    };
    const NOMINAL = { H: 1, C: 12, N: 14, O: 16, Cl: 35, Br: 79 };

    function parseFormula(f) {
        const out = {};
        String(f).replace(/([A-Z][a-z]?)(\d*)/g, (_, el, n) => { out[el] = (out[el] || 0) + (n ? +n : 1); return ''; });
        return out;
    }
    function nominalMass(f) {
        const c = parseFormula(f);
        return Object.keys(c).reduce((m, el) => m + NOMINAL[el] * c[el], 0);
    }
    /** Isotope pattern as abundances by offset from the lightest isotopologue (index 0). */
    function isotopePattern(f) {
        const c = parseFormula(f);
        let dist = [1];
        Object.keys(c).forEach(el => {
            for (let k = 0; k < c[el]; k++) {
                const next = new Array(dist.length + 2).fill(0);
                dist.forEach((p, i) => ISOTOPES[el].forEach(([off, a]) => { next[i + off] += p * a; }));
                dist = next;
            }
        });
        while (dist.length > 1 && dist[dist.length - 1] < 1e-7) dist.pop();
        return dist;
    }
    function subscript(f) {
        return String(f).replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[d]);
    }

    /** EI mass spectrum: { peaks: Map(m/z → %), frags: [{mz, formula, rel, desc, cluster}] } */
    function massSpectrum(mol) {
        const raw = new Map();
        const frags = mol.msFrag.map(([f, i, desc], idx) => {
            const mz = nominalMass(f);
            const pat = isotopePattern(f);
            pat.forEach((p, k) => { if (p / pat[0] > 1e-3) raw.set(mz + k, (raw.get(mz + k) || 0) + i * p / pat[0]); });
            return { mz, formula: f, desc, pat, isM: idx === 0 };
        });
        const max = Math.max(...raw.values());
        const peaks = new Map();
        [...raw.keys()].sort((a, b) => a - b).forEach(k => peaks.set(k, raw.get(k) / max * 100));
        frags.forEach(fr => {
            fr.rel = peaks.get(fr.mz);
            const c = parseFormula(fr.formula);
            if (c.Cl || c.Br) {
                fr.cluster = fr.pat.map((p, k) => [fr.mz + k, p / fr.pat[0] * 100]).filter(([, r], k) => k % 2 === 0 && r >= 0.5);
            }
        });
        frags.sort((a, b) => b.mz - a.mz);
        return { peaks, frags, M: nominalMass(mol.ms) };
    }

    const MULT_NAMES = ['s', 'd', 't', 'q', 'quint', 'sext', 'sept', 'oct', 'non'];
    function multiplicity(m) {
        if (m.br) return 'br s';
        const J = (m.J || []).slice().sort((a, b) => b[1] - a[1]);
        if (!J.length) return 's';
        if (J.length === 1) return MULT_NAMES[J[0][0]] || 'm';
        if (J.some(([k]) => k > 3)) return 'm';
        return J.map(([k]) => MULT_NAMES[k]).join('');
    }
    /** First-order (n + 1) line list: offsets in Hz with relative heights summing to n(H). */
    function multipletLines(m) {
        let lines = [[0, 1]];
        (m.J || []).forEach(([k, J]) => {
            for (let i = 0; i < k; i++) {
                const next = new Map();
                lines.forEach(([o, h]) => {
                    [o - J / 2, o + J / 2].forEach(x => {
                        const key = Math.round(x * 1000) / 1000;
                        next.set(key, (next.get(key) || 0) + h / 2);
                    });
                });
                lines = [...next.entries()].sort((a, b) => a[0] - b[0]);
            }
        });
        return lines.map(([o, h]) => [o, h * m.n]);
    }
    function binomialRow(n) {
        const row = [1];
        for (let k = 1; k <= n; k++) row.push(row[k - 1] * (n - k + 1) / k);
        return row;
    }

    function uvEpsilonAt(mol, nm, sigma) {
        return mol.uv.bands.reduce((s, [l, e]) => s + e * Math.exp(-0.5 * ((nm - l) / (sigma || 12)) ** 2), 0);
    }

    // Seeded PRNG (mulberry32) for reproducible unknowns
    function rng(seed) {
        let a = (seed >>> 0) + 0x6D2B79F5;
        return () => {
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function nice3(x) { return +x.toPrecision(3); }
    const STRAY = 5e-4; // fraction of stray light reaching the detector
    function observedAbs(A) { return -Math.log10((Math.pow(10, -A) + STRAY) / (1 + STRAY)); }

    /** Calibration set for the analytical band: standards, fit and an unknown. */
    function beerLambert(mol, bandIdx, l, seed) {
        const bands = mol.uv.bands;
        if (!bands.length) return null;
        const band = bands[bandIdx] || bands.reduce((a, b) => (b[0] > a[0] ? b : a));
        const [lambda, eps] = band;
        const r = rng(seed * 7919 + Math.round(lambda));
        const cTop = 1.0 / eps;                     // standards chosen for A ≤ 1 at ℓ = 1 cm
        const stds = [0.2, 0.4, 0.6, 0.8, 1.0].map(f => {
            const c = nice3(cTop * f);
            const A = +observedAbs(eps * l * c * (1 + (r() - 0.5) * 0.02)).toFixed(3);
            return { c, A };
        });
        const cUnknown = cTop * (0.15 + 0.75 * r());
        const Au = +observedAbs(eps * l * cUnknown * (1 + (r() - 0.5) * 0.01)).toFixed(3);
        const n = stds.length;
        const mx = stds.reduce((s, p) => s + p.c, 0) / n, my = stds.reduce((s, p) => s + p.A, 0) / n;
        let sxy = 0, sxx = 0, syy = 0;
        stds.forEach(p => { sxy += (p.c - mx) * (p.A - my); sxx += (p.c - mx) ** 2; syy += (p.A - my) ** 2; });
        const slope = sxy / sxx, intercept = my - slope * mx;
        const r2 = syy ? (sxy * sxy) / (sxx * syy) : 1;
        return { lambda, eps, l, stds, slope, intercept, r2, Au, cTrue: cUnknown, cCalc: (Au - intercept) / slope, cTop };
    }

    // ═══════════════════════════════════════════════
    //  State
    // ═══════════════════════════════════════════════

    const MODES = ['ir', 'h1', 'c13', 'uv', 'ms'];
    const MODE_NAMES = { ir: 'IR', h1: '¹H NMR', c13: '¹³C NMR', uv: 'UV-Vis', ms: 'Mass spectrum' };
    const DEFAULTS = { molecule: 'ethanol', mode: 'ir', peak: -1, quant: false, l: 1, u: 1, mhz: 400 };
    const st = CV.state.read(DEFAULTS);
    let activeMol = Math.max(0, MOLECULES.findIndex(m => m.id === st.molecule));
    let activeMode = MODES.includes(st.mode) ? st.mode : 'ir';
    let selected = st.peak;           // index into currentPeaks()
    let hovered = -1;
    let quant = !!st.quant;
    let pathLength = [0.1, 0.5, 1, 2, 5].includes(st.l) ? st.l : 1;
    let unknownSeed = Math.max(1, Math.round(st.u) || 1);
    let mhz = [60, 300, 400, 600].includes(st.mhz) ? st.mhz : 400;
    let revealed = false;
    let blind = false;
    const listeners = [];

    function persist() {
        CV.state.write({
            molecule: MOLECULES[activeMol].id, mode: activeMode, peak: selected,
            quant: activeMode === 'uv' && quant, l: pathLength, u: unknownSeed, mhz,
        }, { defaults: DEFAULTS });
    }
    function emit(evt) {
        listeners.forEach(([e, cb]) => { if (e === evt || e === 'change') { try { cb(evt); } catch (_) { /* listener */ } } });
    }

    const $ = id => document.getElementById(id);
    const canvas = $('spectrum-canvas');
    const render = CV.canvas.loop(() => draw());
    const view = CV.canvas.setup(canvas, { onResize: () => render.invalidate() });
    const ctx = view.ctx;
    const access = CV.canvas.a11y(canvas, {
        role: 'application',
        label: 'Spectrum chart. Use the left and right arrow keys to move between peaks.',
        summaryEl: $('spectrum-summary'),
    });

    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined && text !== null) e.textContent = text;
        return e;
    }

    // ─── Current peak list (what the rows and keyboard step through) ───
    function currentPeaks() {
        const mol = MOLECULES[activeMol];
        if (activeMode === 'ir') {
            return mol.ir.map(([wn, s, w, group, assign]) => ({
                pos: wn, x: wn, strength: s, width: w, group, assign,
                fam: IR_GROUPS[group].fam, range: IR_GROUPS[group].range,
            }));
        }
        if (activeMode === 'h1') return mol.h1.map(m => ({ pos: m.d, x: m.d, m, mult: multiplicity(m) }));
        if (activeMode === 'c13') return mol.c13.map(c => ({ pos: c.d, x: c.d, c }));
        if (activeMode === 'uv') return mol.uv.bands.map(([nm, eps, tr]) => ({ pos: nm, x: nm, eps, tr }));
        return massSpectrum(mol).frags.map(f => ({ pos: f.mz, x: f.mz, f }));
    }

    function peakLabel(p) {
        if (!p) return '';
        if (activeMode === 'ir') return p.pos + ' cm⁻¹';
        if (activeMode === 'h1') return 'δ ' + p.pos.toFixed(2) + ' ppm';
        if (activeMode === 'c13') return 'δ ' + p.pos.toFixed(1) + ' ppm';
        if (activeMode === 'uv') return p.pos + ' nm';
        return 'm/z ' + p.pos;
    }
    function jText(m) {
        const J = (m.J || []).slice().sort((a, b) => b[1] - a[1]);
        if (!J.length || m.br) return '';
        return 'J = ' + J.map(j => j[1].toFixed(1)).join(', ') + ' Hz';
    }
    function peakDetail(p) {
        if (!p) return '';
        const mol = MOLECULES[activeMol];
        if (activeMode === 'ir') {
            const g = IR_GROUPS[p.group];
            const region = p.pos < 1500 ? 'fingerprint region' : 'functional-group region';
            return `${STRENGTH[p.strength]}${p.width > 40 ? ', broad' : ''}: ${p.assign}. Group ${p.group}, typical range ${g.range[0]}–${g.range[1]} cm⁻¹; ${region}.`;
        }
        if (activeMode === 'h1') {
            const j = jText(p.m);
            return `${p.mult}${j ? ' (' + j + ')' : ''}, integral ${p.m.n}H: ${p.m.assign}.`;
        }
        if (activeMode === 'c13') return `${p.c.type}${p.c.count > 1 ? ', ' + p.c.count + ' equivalent C' : ''}: ${p.c.assign}.`;
        if (activeMode === 'uv') return `ε ≈ ${CV.fmt.num(p.eps, 3, { trim: true })} L mol⁻¹ cm⁻¹ (log ε ${Math.log10(p.eps).toFixed(2)}), ${p.tr} in ${mol.uv.solvent}.`;
        const f = p.f;
        let s = `${Math.round(f.rel)}% relative intensity: ${subscript(f.formula)}${f.isM ? '⁺·' : '⁺'}, ${f.desc}.`;
        if (f.cluster && f.cluster.length > 1) s += ' Isotope cluster ' + f.cluster.map(c => c[0]).join(' : ') + ' = ' + f.cluster.map(c => Math.round(c[1])).join(' : ') + '.';
        return s;
    }

    // ═══════════════════════════════════════════════
    //  Drawing
    // ═══════════════════════════════════════════════

    function plotBox() {
        const w = view.width, h = view.height;
        const small = w < 520;
        const left = small ? 46 : 62, right = small ? 12 : 22, top = small ? 30 : 36, bottom = 46;
        return { x: left, y: top, w: Math.max(40, w - left - right), h: Math.max(40, h - top - bottom) };
    }

    let lastMap = null; // axes mapping used by pointer hit-testing

    function draw() {
        const w = view.width, h = view.height;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = P.card;
        ctx.fillRect(0, 0, w, h);
        const mol = MOLECULES[activeMol];
        const box = plotBox();
        lastMap = null;
        if (activeMode === 'ir') drawIR(mol, box);
        else if (activeMode === 'h1') drawH1(mol, box);
        else if (activeMode === 'c13') drawC13(mol, box);
        else if (activeMode === 'uv') { if (quant) drawQuant(mol, box); else drawUV(mol, box); }
        else drawMS(mol, box);
        title(box, MODE_NAMES[activeMode] + (activeMode === 'uv' && quant ? ' · Beer–Lambert' : '') + ' — ' + (blind ? 'Unknown compound' : mol.name));
        updateSummary();
    }

    function title(box, text) {
        ctx.save();
        ctx.fillStyle = P.ink;
        ctx.font = P.font(view.width < 520 ? 13 : 15, 600, 'display');
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(text, box.x + 4, box.y - 12);
        ctx.restore();
    }

    function haloText(text, x, y, color, font, align) {
        ctx.save();
        ctx.font = font;
        ctx.textAlign = align || 'center';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 4;
        ctx.strokeText(text, x, y);
        ctx.fillStyle = color;
        ctx.fillText(text, x, y);
        ctx.restore();
    }

    /** Greedy label placement: draw a label only if it does not overlap one already placed. */
    function labelPlacer() {
        const used = [];
        return (x, wdt) => {
            const a = x - wdt / 2 - 3, b = x + wdt / 2 + 3;
            if (used.some(([u0, u1]) => a < u1 && b > u0)) return false;
            used.push([a, b]);
            return true;
        };
    }

    function focusIdx() { return hovered >= 0 ? hovered : selected; }

    // ─── IR ───
    function irAbsorbance(mol, wn) {
        return mol.ir.reduce((s, [c, str, wdt]) => {
            const g = wdt > 40 ? Math.exp(-0.5 * ((wn - c) / (wdt / 1.1774)) ** 2)    // broad: Gaussian (HWHM = wdt)
                : 1 / (1 + ((wn - c) / wdt) ** 2);                                     // sharp: Lorentzian
            return s + STRENGTH_A[str] * g;
        }, 0);
    }
    function drawIR(mol, box) {
        const map = CV.chart.axes(ctx, box, {
            xRange: [4000, 400], yRange: [0, 100], xLabel: 'Wavenumber (cm⁻¹)', yLabel: '% Transmittance',
            ticks: { x: view.width < 520 ? [4000, 3000, 2000, 1500, 1000, 500] : [4000, 3500, 3000, 2500, 2000, 1500, 1000, 500], y: [0, 20, 40, 60, 80, 100] },
            xFormat: v => String(v), yFormat: v => String(v),
        });
        lastMap = map;
        // Fingerprint region shading (below 1500 cm⁻¹)
        ctx.save();
        ctx.fillStyle = P.alpha(P.ink, 0.035);
        ctx.fillRect(map.x(1500), box.y, map.x(400) - map.x(1500), box.h);
        ctx.fillStyle = P.muted;
        ctx.font = P.font(11, 500, 'body');
        ctx.textAlign = 'center';
        ctx.fillText('fingerprint region', (map.x(1500) + map.x(400)) / 2, box.y + 14);
        ctx.restore();

        const peaks = currentPeaks();
        const f = focusIdx();
        if (peaks[f]) {
            const p = peaks[f];
            ctx.fillStyle = P.alpha(P[FAMILY[p.fam].dot], 0.12);
            ctx.fillRect(map.x(p.range[1]), box.y, map.x(p.range[0]) - map.x(p.range[1]), box.h);
        }

        const pts = [];
        const step = Math.max(1, Math.round(3600 / box.w / 2));
        for (let wn = 4000; wn >= 400; wn -= step) pts.push([wn, 100 * Math.pow(10, -irAbsorbance(mol, wn))]);
        CV.chart.line(ctx, map, pts, { color: P.accent, width: 1.6 });

        // Markers: dots for every band, labels where they fit (strong first, focused always)
        const place = labelPlacer();
        const order = peaks.map((p, i) => i).sort((a, b) => (a === f ? -1 : b === f ? 1 : 'smw'.indexOf(peaks[a].strength) - 'smw'.indexOf(peaks[b].strength)));
        const small = view.width < 520;
        order.forEach(i => {
            const p = peaks[i];
            const x = map.x(p.pos), y = map.y(100 * Math.pow(10, -irAbsorbance(mol, p.pos)));
            const col = P[FAMILY[p.fam].dot];
            ctx.beginPath();
            ctx.arc(x, y, i === f ? 5 : 3, 0, Math.PI * 2);
            ctx.fillStyle = col;
            ctx.fill();
            if (i === f) { ctx.strokeStyle = P.ink; ctx.lineWidth = 1.5; ctx.stroke(); }
            const label = String(p.pos);
            ctx.font = P.font(11, 600, 'mono');
            const tw = ctx.measureText(label).width;
            if ((i === f || !small || p.strength === 's') && place(x, tw)) {
                haloText(label, x, Math.min(y + 16, box.y + box.h - 4), P[FAMILY[p.fam].text], P.font(11, i === f ? 700 : 600, 'mono'));
            }
        });
    }

    // ─── ¹H NMR ───
    function drawH1(mol, box) {
        const maxD = Math.max(...mol.h1.map(m => m.d));
        const x0 = maxD > 10 ? 12.5 : 10, x1 = -0.5;
        const map = CV.chart.axes(ctx, { x: box.x, y: box.y, w: box.w, h: box.h }, {
            xRange: [x0, x1], yRange: [0, 1.15], xLabel: 'Chemical shift δ (ppm)', yLabel: 'Intensity',
            ticks: { x: CV.chart.ticks(0, Math.floor(x0), view.width < 520 ? 6 : 12), y: [] },
            xFormat: v => String(v),
        });
        lastMap = map;
        const allLines = [];
        mol.h1.forEach((m, idx) => {
            const hw = (m.br || 0.8) / 2;
            multipletLines(m).forEach(([o, h]) => allLines.push({ ppm: m.d + o / mhz, h, hw: hw / mhz, idx }));
        });
        const ppmPerPx = Math.abs(x0 - x1) / box.w;
        // Unit-height Lorentzians, broadened to at least ~1 px so narrow lines stay visible
        const shape = (ppm, ln) => {
            const w = Math.max(ln.hw, ppmPerPx * 0.7);
            return ln.h / (1 + ((ppm - ln.ppm) / w) ** 2);
        };
        const pts = [];
        let maxY = 0;
        for (let px = 0; px <= box.w; px++) {
            const ppm = map.invX(box.x + px);
            let y = 0;
            for (const ln of allLines) if (Math.abs(ppm - ln.ppm) < 0.6) y += shape(ppm, ln);
            pts.push([ppm, y]);
            if (y > maxY) maxY = y;
        }
        const scale = maxY ? 0.82 / maxY : 1;
        CV.chart.line(ctx, map, pts.map(([x, y]) => [x, y * scale]), { color: P.accent, width: 1.4 });
        // TMS reference tick
        ctx.save();
        ctx.strokeStyle = P.muted;
        ctx.beginPath(); ctx.moveTo(map.x(0), map.y(0)); ctx.lineTo(map.x(0), map.y(0.06)); ctx.stroke();
        ctx.restore();

        // Integration trace (step curve, rises from high δ to low δ)
        const total = mol.h1.reduce((s, m) => s + m.n, 0);
        const integ = [];
        for (let px = 0; px <= box.w; px += 1) {
            const ppm = map.invX(box.x + px);
            let s = 0;
            mol.h1.forEach(m => {
                const lines = multipletLines(m);
                const span = (lines[lines.length - 1][0] - lines[0][0]) / mhz / 2 + Math.max((m.br || 2) / mhz, ppmPerPx * 3);
                s += m.n / (1 + Math.exp(-(m.d - ppm) / (span / 3)));
            });
            integ.push([ppm, 0.12 + 0.9 * s / total]);
        }
        CV.chart.line(ctx, map, integ, { color: P['data-green'], width: 1.2, dash: [] });

        const f = focusIdx();
        const place = labelPlacer();
        mol.h1.forEach((m, i) => {
            const x = map.x(m.d);
            const label = m.n + 'H';
            ctx.font = P.font(11, 600, 'mono');
            const tw = ctx.measureText(label).width;
            if (i === f || place(x, tw)) haloText(label, x, box.y + box.h - 6, i === f ? P.accent : P['text-green'], P.font(11, 600, 'mono'));
        });
        if (mol.h1[f]) drawMultipletInset(mol.h1[f], box, map);
    }

    function drawMultipletInset(m, box, map) {
        const lines = multipletLines(m);
        const half = Math.max(8, (lines[lines.length - 1][0] - lines[0][0]) / 2 + 6 + (m.br || 0) * 1.2); // Hz
        const iw = Math.min(230, box.w * 0.42), ih = Math.min(120, box.h * 0.42);
        const onLeft = map.x(m.d) > box.x + box.w / 2;
        const ix = onLeft ? box.x + 10 : box.x + box.w - iw - 10, iy = box.y + 8;
        ctx.save();
        ctx.fillStyle = P.card;
        ctx.strokeStyle = P.hairline;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.rect(ix, iy, iw, ih);
        ctx.fill(); ctx.stroke();
        // lineshape in Hz
        const hw = (m.br || 0.8) / 2;
        const maxH = Math.max(...lines.map(l => l[1]));
        const xs = hz => ix + 10 + (half - hz) / (2 * half) * (iw - 20);   // reversed (high δ left)
        const baseY = iy + ih - 22;
        ctx.beginPath();
        for (let k = 0; k <= 200; k++) {
            const hz = half - k * (2 * half) / 200;
            let y = 0;
            lines.forEach(([o, h]) => { y += h / (1 + ((hz - o) / Math.max(hw, half / 120)) ** 2); });
            const py = baseY - y / maxH * (ih - 50);
            if (k) ctx.lineTo(xs(hz), py); else ctx.moveTo(xs(hz), py);
        }
        ctx.strokeStyle = P.accent;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = P.ink;
        ctx.font = P.font(11, 600, 'body');
        ctx.textAlign = 'left';
        ctx.fillText(`δ ${m.d.toFixed(2)} · ${multiplicity(m)} · ${m.n}H`, ix + 8, iy + 15);
        ctx.fillStyle = P['muted-strong'];
        ctx.font = P.font(10, 500, 'mono');
        const jt = jText(m);
        if (jt) ctx.fillText(jt, ix + 8, iy + 28);
        if (!m.br && m.J && m.J.length === 1) {
            const row = binomialRow(m.J[0][0]);
            ctx.textAlign = 'right';
            ctx.fillText(row.join(':'), ix + iw - 8, iy + 15);
        }
        ctx.textAlign = 'center';
        ctx.fillText('±' + Math.round(half) + ' Hz at ' + mhz + ' MHz', ix + iw / 2, iy + ih - 6);
        ctx.restore();
    }

    // ─── ¹³C NMR ───
    function drawC13(mol, box) {
        const map = CV.chart.axes(ctx, box, {
            xRange: [220, -5], yRange: [0, 1.15], xLabel: 'Chemical shift δ (ppm)', yLabel: 'Intensity (not quantitative)',
            ticks: { x: view.width < 520 ? [200, 150, 100, 50, 0] : [220, 200, 180, 160, 140, 120, 100, 80, 60, 40, 20, 0], y: [] },
            xFormat: v => String(v),
        });
        lastMap = map;
        const f = focusIdx();
        const place = labelPlacer();
        mol.c13.forEach((c, i) => {
            const hgt = Math.min(1, (c.type === 'C' ? 0.38 : 0.78) * (1 + 0.12 * (c.count - 1)));
            const x = map.x(c.d);
            ctx.strokeStyle = i === f ? P.ink : P.accent;
            ctx.lineWidth = i === f ? 3 : 2;
            ctx.beginPath(); ctx.moveTo(x, map.y(0)); ctx.lineTo(x, map.y(hgt)); ctx.stroke();
            const label = c.d.toFixed(1);
            ctx.font = P.font(11, 600, 'mono');
            const tw = ctx.measureText(label).width;
            if (i === f || place(x, tw)) haloText(label, x, map.y(hgt) - 8, i === f ? P.ink : P['text-blue'], P.font(11, i === f ? 700 : 600, 'mono'));
        });
        ctx.save();
        ctx.fillStyle = P.muted;
        ctx.font = P.font(11, 500, 'body');
        ctx.textAlign = 'right';
        ctx.fillText('proton-decoupled: one line per unique carbon', box.x + box.w - 6, box.y + 14);
        ctx.restore();
    }

    // ─── UV-Vis ───
    function drawUV(mol, box) {
        const map = CV.chart.axes(ctx, box, {
            xRange: [190, 400], yRange: [0, 5], xLabel: 'Wavelength (nm)', yLabel: 'log₁₀ ε (L mol⁻¹ cm⁻¹)',
            ticks: { x: [200, 250, 300, 350, 400], y: [0, 1, 2, 3, 4, 5] },
            xFormat: v => String(v), yFormat: v => String(v),
        });
        lastMap = map;
        if (!mol.uv.bands.length) {
            CV.chart.placeholder(ctx, box, 'No significant absorption from 190 to 400 nm');
            ctx.save();
            ctx.fillStyle = P['muted-strong'];
            ctx.font = P.font(12, 400, 'body');
            ctx.textAlign = 'center';
            ctx.fillText(mol.uv.note, box.x + box.w / 2, box.y + box.h / 2 + 22);
            ctx.restore();
            return;
        }
        const pts = [];
        for (let nm = 190; nm <= 400; nm += 0.5) pts.push([nm, Math.log10(1 + uvEpsilonAt(mol, nm))]);
        CV.chart.line(ctx, map, pts, { color: P.accent, width: 2 });
        const f = focusIdx();
        currentPeaks().forEach((p, i) => {
            const x = map.x(p.pos), y = map.y(Math.log10(1 + uvEpsilonAt(mol, p.pos)));
            ctx.beginPath(); ctx.arc(x, y, i === f ? 5 : 4, 0, Math.PI * 2);
            ctx.fillStyle = P.accent; ctx.fill();
            ctx.strokeStyle = i === f ? P.ink : '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
            haloText(`λmax ${p.pos} nm · ε ${CV.fmt.num(p.eps, 3, { trim: true })}`, x, y - 12, P['text-blue'], P.font(12, i === f ? 700 : 600, 'body'));
        });
        ctx.save();
        ctx.fillStyle = P.muted;
        ctx.font = P.font(11, 500, 'body');
        ctx.textAlign = 'right';
        ctx.fillText('Colourless: no absorption above 400 nm · solvent ' + mol.uv.solvent, box.x + box.w - 6, box.y + 14);
        ctx.restore();
    }

    // ─── Beer–Lambert calibration ───
    function analysisBand() {
        const bands = MOLECULES[activeMol].uv.bands;
        if (selected >= 0 && selected < bands.length) return selected;
        let best = 0;
        bands.forEach((b, i) => { if (b[0] > bands[best][0]) best = i; });
        return best;
    }
    function currentCalibration() {
        return beerLambert(MOLECULES[activeMol], analysisBand(), pathLength, unknownSeed);
    }
    function drawQuant(mol, box) {
        const cal = currentCalibration();
        if (!cal) {
            CV.chart.axes(ctx, box, { xRange: [0, 1], yRange: [0, 1], xLabel: 'Concentration (M)', yLabel: 'Absorbance A' });
            CV.chart.placeholder(ctx, box, 'No band above 190 nm to measure');
            return;
        }
        const cMax = cal.cTop * 1.1;
        const aMax = Math.max(1.2, ...cal.stds.map(s => s.A), cal.Au) * 1.08;
        const scaleExp = Math.floor(Math.log10(cMax));
        const unit = Math.pow(10, scaleExp);
        const map = CV.chart.axes(ctx, box, {
            xRange: [0, cMax], yRange: [0, aMax],
            xLabel: 'Concentration (' + (scaleExp ? '× 10' + String(scaleExp).replace(/[-0-9]/g, c => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]) + ' ' : '') + 'M)',
            yLabel: 'Absorbance A',
            ticks: { x: CV.chart.ticks(0, cMax, 5), y: CV.chart.ticks(0, aMax, 5) },
            xFormat: v => CV.fmt.num(v / unit, 3, { trim: true, sci: 'never' }),
            yFormat: v => CV.fmt.num(v, 2, { trim: true, sci: 'never' }),
        });
        lastMap = map;
        // Ideal Beer–Lambert line (dashed) and least-squares fit
        CV.chart.line(ctx, map, [[0, 0], [cMax, cal.eps * cal.l * cMax]], { color: P.muted, width: 1, dash: [4, 4] });
        CV.chart.line(ctx, map, [[0, cal.intercept], [cMax, cal.intercept + cal.slope * cMax]], { color: P.accent, width: 2 });
        cal.stds.forEach(s => {
            ctx.beginPath(); ctx.arc(map.x(s.c), map.y(s.A), 5, 0, Math.PI * 2);
            ctx.fillStyle = P.accent; ctx.fill();
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
        });
        // Unknown: horizontal line at its absorbance
        const yU = map.y(cal.Au);
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = P['data-orange'];
        ctx.lineWidth = 1.5;
        const xHit = map.x(Math.min(cMax, cal.cCalc));
        ctx.beginPath(); ctx.moveTo(box.x, yU); ctx.lineTo(revealed ? xHit : box.x + box.w, yU);
        if (revealed) { ctx.lineTo(xHit, box.y + box.h); }
        ctx.stroke();
        ctx.restore();
        haloText('Unknown A = ' + cal.Au.toFixed(3), box.x + 8, yU - 6, P['text-orange'], P.font(12, 600, 'body'), 'left');
        if (revealed) haloText('c = ' + CV.fmt.conc(cal.cCalc), xHit, box.y + box.h - 8, P['text-orange'], P.font(12, 700, 'body'));
        ctx.save();
        ctx.fillStyle = P['muted-strong'];
        ctx.font = P.font(11, 500, 'body');
        ctx.textAlign = 'right';
        ctx.fillText(`λ = ${cal.lambda} nm · ε = ${CV.fmt.num(cal.eps, 3, { trim: true })} L mol⁻¹ cm⁻¹ · ℓ = ${cal.l} cm`, box.x + box.w - 6, box.y + 14);
        ctx.fillText('dashed: ideal A = εℓc', box.x + box.w - 6, box.y + 30);
        ctx.restore();
    }

    // ─── Mass spectrum ───
    function drawMS(mol, box) {
        const ms = massSpectrum(mol);
        const xmax = Math.ceil((ms.M + 12) / 10) * 10;
        const map = CV.chart.axes(ctx, box, {
            xRange: [10, xmax], yRange: [0, 112], xLabel: 'm/z', yLabel: 'Relative intensity (%)',
            ticks: { x: CV.chart.ticks(10, xmax, view.width < 520 ? 5 : 10), y: [0, 25, 50, 75, 100] },
            xFormat: v => String(v), yFormat: v => String(v),
        });
        lastMap = map;
        const frags = currentPeaks();
        const f = focusIdx();
        const focusMz = frags[f] ? frags[f].pos : -1;
        const fCluster = frags[f] && frags[f].f.cluster ? frags[f].f.cluster.map(c => c[0]) : [];
        ctx.save();
        ctx.lineCap = 'butt';
        ms.peaks.forEach((v, mz) => {
            if (v < 0.3) return;
            const x = Math.round(map.x(mz)) + 0.5;
            ctx.strokeStyle = mz === focusMz ? P.ink : fCluster.includes(mz) ? P['data-orange'] : P.accent;
            ctx.lineWidth = mz === focusMz ? 3.5 : 2.5;
            ctx.beginPath(); ctx.moveTo(x, map.y(0)); ctx.lineTo(x, map.y(v)); ctx.stroke();
        });
        ctx.restore();
        const place = labelPlacer();
        const labelled = frags.map((p, i) => i).sort((a, b) => (a === f ? -1 : b === f ? 1 : frags[b].f.rel - frags[a].f.rel));
        labelled.forEach(i => {
            const p = frags[i];
            if (i !== f && p.f.rel < 12 && !p.f.isM) return;
            const x = map.x(p.pos);
            const label = (p.f.isM ? 'M⁺· ' : '') + p.pos;
            ctx.font = P.font(11, 600, 'mono');
            const tw = ctx.measureText(label).width;
            if (i === f || place(x, tw)) haloText(label, x, map.y(Math.max(p.f.rel, 0)) - 6, i === f ? P.ink : P['text-blue'], P.font(11, i === f ? 700 : 600, 'mono'));
        });
        // Isotope cluster label for Cl/Br molecular ions
        const M = frags.find(p => p.f.isM);
        if (M && M.f.cluster && M.f.cluster.length > 1) {
            ctx.save();
            ctx.fillStyle = P['text-orange'];
            ctx.font = P.font(12, 600, 'body');
            ctx.textAlign = 'right';
            ctx.fillText('M : M+2' + (M.f.cluster.length > 2 ? ' : M+4…' : '') + ' = ' + M.f.cluster.map(c => Math.round(c[1])).join(' : '), box.x + box.w - 6, box.y + 14);
            ctx.restore();
        }
    }

    // ═══════════════════════════════════════════════
    //  DOM: molecule list, rows, info
    // ═══════════════════════════════════════════════

    const molList = $('molecule-list');
    MOLECULES.forEach((mol, i) => {
        const btn = el('button', 'mol-btn');
        btn.type = 'button';
        btn.dataset.id = mol.id;
        btn.append(document.createTextNode(mol.name), el('span', 'mol-formula', mol.formula));
        btn.addEventListener('click', () => selectMolecule(i));
        molList.appendChild(btn);
    });

    function setMode(mode) {
        if (!MODES.includes(mode)) return;
        activeMode = mode;
        selected = -1; hovered = -1; revealed = false;
        refresh();
        emit('mode');
    }
    document.querySelectorAll('#mode-toggle .mode-btn').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));

    function selectMolecule(idx) {
        activeMol = Math.max(0, Math.min(MOLECULES.length - 1, idx));
        selected = -1; hovered = -1; revealed = false;
        refresh();
        emit('molecule');
    }

    function selectPeak(i, opts) {
        const n = currentPeaks().length;
        selected = i >= 0 && i < n ? i : -1;
        hovered = -1;
        if (activeMode === 'uv') revealed = false;
        persist();
        updateRows();
        showInfo(selected);
        if (activeMode === 'uv' && quant) updateQuant();
        if (opts && opts.focusRow && selected >= 0) {
            const row = $('peak-table').querySelectorAll('.peak-row')[selected];
            if (row) row.focus();
        }
        render.invalidate();
        emit('peak');
    }

    function refresh() {
        const mol = MOLECULES[activeMol];
        document.querySelectorAll('.mol-btn').forEach((b, i) => {
            b.classList.toggle('active', i === activeMol);
            b.setAttribute('aria-pressed', String(i === activeMol));
        });
        document.querySelectorAll('#mode-toggle .mode-btn').forEach(b => {
            const on = b.dataset.mode === activeMode;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', String(on));
        });
        $('spec-title').textContent = blind ? 'Unknown compound' : mol.name;
        $('spec-formula').textContent = blind ? '' : mol.formula;
        molList.hidden = blind;
        $('mol-heading').hidden = blind;

        const rec = typeof MOLECULE_RECORDS !== 'undefined' ? MOLECULE_RECORDS[mol.id] : null;
        const links = $('molecule-links');
        links.hidden = !rec || blind;
        if (rec) {
            $('open-builder').href = CV.links.to('organic', { molecule: mol.id });
            $('open-3d').href = CV.links.to('mol3d', { molecule: mol.id });
        }
        $('nmr-options').hidden = !(activeMode === 'h1');
        $('uv-options').hidden = activeMode !== 'uv';
        $('btn-uv-spectrum').classList.toggle('active', !quant);
        $('btn-uv-spectrum').setAttribute('aria-pressed', String(!quant));
        $('btn-uv-quant').classList.toggle('active', quant);
        $('btn-uv-quant').setAttribute('aria-pressed', String(quant));
        $('quant-panel').hidden = !(activeMode === 'uv' && quant);
        $('functional-groups').hidden = blind;
        updateReference(mol);
        buildFunctionalGroups(mol);
        buildRows();
        buildLegend();
        showInfo(selected);
        if (activeMode === 'uv' && quant) updateQuant();
        persist();
        render.invalidate();
    }

    function buildFunctionalGroups(mol) {
        const list = $('fg-list');
        list.replaceChildren();
        const seen = new Set();
        mol.ir.forEach(([, , , g]) => {
            if (NON_DIAGNOSTIC.has(g) || seen.has(g)) return;
            seen.add(g);
            const info = IR_GROUPS[g];
            const tag = el('div', 'fg-tag');
            const name = el('span', 'fg-name');
            const dot = el('i', 'fg-dot');
            dot.style.background = `var(--${FAMILY[info.fam].dot})`;
            name.append(dot, document.createTextNode(g));
            tag.append(name, el('span', 'fg-range', `${info.range[0]}–${info.range[1]} cm⁻¹`));
            list.appendChild(tag);
        });
    }

    const SOURCE = {
        ir: m => `Approximate band positions (${m.irPhase}), after NIST Chemistry WebBook / SDBS.`,
        h1: () => 'Approximate shifts in CDCl₃ after SDBS; first-order (n + 1) multiplets.',
        c13: () => 'Approximate shifts in CDCl₃ after SDBS; proton-decoupled.',
        uv: m => m.uv.bands.length ? `Approximate λmax and ε (${m.uv.solvent}) from standard UV tables / NIST.` : 'No band in the 190–400 nm window.',
        ms: () => '70 eV EI, main peaks rounded after the NIST mass spectral library; isotope peaks calculated.',
    };

    function buildRows() {
        const mol = MOLECULES[activeMol];
        const table = $('peak-table');
        table.replaceChildren();
        $('peak-source').textContent = SOURCE[activeMode](mol);
        const peaks = currentPeaks();
        if (!peaks.length) {
            const info = el('div', 'uv-info');
            info.append(el('div', 'uv-label', 'λmax'), el('div', 'uv-lambda uv-none', '—'), el('div', 'peak-desc', mol.uv.note));
            table.appendChild(info);
            return;
        }
        if (activeMode === 'uv') {
            const top = peaks.reduce((a, b) => (b.eps > a.eps ? b : a));
            const info = el('div', 'uv-info');
            info.append(el('div', 'uv-label', 'λmax (strongest band)'), el('div', 'uv-lambda', top.pos + ' nm'), el('div', 'peak-desc', mol.uv.note));
            table.appendChild(info);
        }
        peaks.forEach((p, i) => {
            const row = el('button', 'peak-row');
            row.type = 'button';
            row.dataset.index = String(i);
            const head = el('span', 'peak-row-head');
            let main, chip, chipCls = '', assign, desc;
            if (activeMode === 'ir') {
                main = p.pos + ' cm⁻¹';
                chip = STRENGTH[p.strength] + (p.width > 40 ? ', broad' : '');
                chipCls = STRENGTH[p.strength];
                assign = p.group; desc = p.assign;
            } else if (activeMode === 'h1') {
                main = 'δ ' + p.pos.toFixed(2);
                chip = p.m.n + 'H';
                assign = `${p.m.label} · ${p.mult}${jText(p.m) ? ', ' + jText(p.m) : ''}`;
                desc = p.m.assign;
            } else if (activeMode === 'c13') {
                main = 'δ ' + p.pos.toFixed(1);
                chip = p.c.type.replace(/(\d)/, d => '₀₁₂₃₄₅₆₇₈₉'[d]);
                assign = p.c.assign;
                desc = p.c.count > 1 ? p.c.count + ' equivalent carbons' : '';
            } else if (activeMode === 'uv') {
                main = 'λ ' + p.pos + ' nm';
                chip = 'ε ' + CV.fmt.num(p.eps, 3, { trim: true });
                assign = p.tr; desc = 'log ε = ' + Math.log10(p.eps).toFixed(2);
            } else {
                main = 'm/z ' + p.pos;
                chip = Math.round(p.f.rel) + '%';
                assign = subscript(p.f.formula) + (p.f.isM ? '⁺·' : '⁺');
                desc = p.f.desc + (p.f.cluster && p.f.cluster.length > 1 ? ` · isotopes ${p.f.cluster.map(c => c[0]).join('/')} = ${p.f.cluster.map(c => Math.round(c[1])).join(':')}` : '');
            }
            if (activeMode === 'ir') {
                const dot = el('i', 'fg-dot');
                dot.style.background = `var(--${FAMILY[p.fam].dot})`;
                head.append(dot);
            }
            head.append(el('span', 'peak-wavenumber', main), el('span', 'peak-strength ' + chipCls, chip));
            row.append(head, el('span', 'peak-assignment', assign));
            if (desc) row.append(el('span', 'peak-desc', desc));
            row.addEventListener('click', () => selectPeak(selected === i ? -1 : i));
            row.addEventListener('mouseenter', () => { hovered = i; showInfo(i); render.invalidate(); });
            row.addEventListener('mouseleave', () => { hovered = -1; showInfo(selected); render.invalidate(); });
            row.addEventListener('keydown', e => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    const rows = table.querySelectorAll('.peak-row');
                    const j = (i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
                    rows[j].focus();
                }
            });
            table.appendChild(row);
        });
        updateRows();
    }

    function updateRows() {
        $('peak-table').querySelectorAll('.peak-row').forEach((r, i) => {
            r.classList.toggle('active', i === selected);
            r.setAttribute('aria-pressed', String(i === selected));
        });
    }

    function showInfo(i) {
        const box = $('peak-info');
        const p = currentPeaks()[i];
        box.replaceChildren();
        if (!p) {
            box.append(el('p', 'peak-hint', activeMode === 'uv' && quant ? 'Fit the standards, then read the unknown off the line.' : 'Select a peak for details'));
            return;
        }
        const d = el('div', 'peak-detail');
        d.append(el('strong', '', peakLabel(p)), document.createTextNode(' · ' + peakDetail(p)));
        box.append(d);
    }

    function buildLegend() {
        const wrap = $('legend-items');
        wrap.replaceChildren();
        const add = (color, text) => {
            const it = el('div', 'legend-item');
            const dot = el('span', 'legend-dot');
            dot.style.background = color;
            it.append(dot, document.createTextNode(text));
            wrap.append(it);
        };
        if (activeMode === 'ir') {
            Object.values(FAMILY).forEach(f => add(`var(--${f.dot})`, f.label));
            add('var(--chip)', 'Shaded: fingerprint region (< 1500 cm⁻¹)');
        } else if (activeMode === 'h1') {
            add('var(--accent)', 'Spectrum (Lorentzian lines)');
            add('var(--data-green)', 'Integral trace, labels in H');
        } else if (activeMode === 'c13') {
            add('var(--accent)', 'One line per unique carbon');
        } else if (activeMode === 'uv') {
            add('var(--accent)', quant ? 'Standards and least-squares fit' : 'log ε versus wavelength');
            if (quant) add('var(--data-orange)', 'Unknown sample');
        } else {
            add('var(--accent)', 'Fragment ions');
            add('var(--data-orange)', 'Isotope cluster of the selected ion');
        }
    }

    // ─── NIST reference panel (IR) ───
    const reference = $('measured-spectrum');
    const referenceImage = $('reference-spectrum');
    const referenceError = $('reference-error');
    const webbook = 'https://webbook.nist.gov/cgi/cbook.cgi';
    function updateReference(mol) {
        reference.hidden = !mol.cas || activeMode !== 'ir' || blind;
        if (reference.hidden) { reference.open = false; return; }
        $('reference-source').href = `${webbook}?ID=${mol.cas}&Mask=80#IR-Spec`;
        $('reference-conditions').textContent =
            `NIST Chemistry WebBook, ${mol.name}, IR spectrum 0. Check NIST’s listed phase, instrument and sample preparation before comparing bands.`;
        if (reference.open) loadReference();
    }
    function loadReference() {
        const mol = MOLECULES[activeMol];
        if (reference.hidden || !reference.open) return;
        referenceImage.hidden = false;
        referenceError.hidden = true;
        referenceImage.src = `${webbook}?Spec=${mol.cas}&Index=0&Type=IR`;
    }
    reference.addEventListener('toggle', loadReference);
    referenceImage.addEventListener('error', () => { referenceImage.hidden = true; referenceError.hidden = false; });

    // ─── Beer–Lambert panel ───
    function setQuant(on) {
        quant = !!on;
        revealed = false;
        if (quant && activeMode !== 'uv') activeMode = 'uv';
        refresh();
        emit('mode');
    }
    $('btn-uv-spectrum').addEventListener('click', () => setQuant(false));
    $('btn-uv-quant').addEventListener('click', () => setQuant(true));
    const pathSel = $('path-length');
    pathSel.value = String(pathLength);
    pathSel.addEventListener('change', () => { pathLength = +pathSel.value; revealed = false; updateQuant(); persist(); render.invalidate(); emit('quant'); });
    $('btn-new-unknown').addEventListener('click', () => { unknownSeed += 1; revealed = false; $('unknown-guess').value = ''; updateQuant(); persist(); render.invalidate(); emit('quant'); });
    $('btn-reveal').addEventListener('click', () => { revealed = true; updateQuant(); render.invalidate(); });
    $('quant-form').addEventListener('submit', e => {
        e.preventDefault();
        const cal = currentCalibration();
        const fb = $('quant-feedback');
        const g = parseFloat($('unknown-guess').value);
        if (!cal) return;
        if (!isFinite(g) || g <= 0) { fb.textContent = 'Enter a positive concentration in mol/L (e.g. 2.5e-5).'; fb.dataset.state = 'retry'; return; }
        const err = Math.abs(g - cal.cCalc) / cal.cCalc;
        if (err <= 0.03) { fb.textContent = `Correct: c = (A − b)/slope = ${CV.fmt.conc(cal.cCalc)}.`; fb.dataset.state = 'ok'; }
        else if (Math.abs(g * cal.l - cal.cCalc) / cal.cCalc < 0.03 || Math.abs(g / cal.l - cal.cCalc) / cal.cCalc < 0.03) { fb.textContent = 'Check the path length: the slope of the calibration line already equals εℓ.'; fb.dataset.state = 'retry'; }
        else { fb.textContent = `Not quite (${Math.round(err * 100)}% off). Divide (A_unknown − intercept) by the slope.`; fb.dataset.state = 'retry'; }
        emit('quant');
    });
    const nmrFreq = $('nmr-freq');
    nmrFreq.value = String(mhz);
    nmrFreq.addEventListener('change', () => { mhz = +nmrFreq.value; persist(); render.invalidate(); emit('change'); });

    function updateQuant() {
        const cal = currentCalibration();
        const body = $('standards-body');
        body.replaceChildren();
        const fb = $('quant-feedback');
        if (!cal) {
            $('quant-eq').textContent = 'This compound has no band in the 190–400 nm window, so it cannot be quantified here. Pick another molecule.';
            ['fit-slope', 'fit-r2', 'unknown-abs'].forEach(id => { $(id).textContent = '—'; });
            fb.textContent = '';
            return;
        }
        $('quant-eq').textContent = `A = εℓc at λ = ${cal.lambda} nm, ε = ${CV.fmt.num(cal.eps, 3, { trim: true })} L mol⁻¹ cm⁻¹, ℓ = ${cal.l} cm. Fit the standards, then use c = (A − b) / slope.`;
        cal.stds.forEach(s => {
            const tr = el('tr');
            tr.append(el('td', 'num', CV.fmt.num(s.c, 3)), el('td', 'num', s.A.toFixed(3)));
            body.append(tr);
        });
        $('fit-slope').textContent = CV.fmt.num(cal.slope, 4) + ' M⁻¹';
        $('fit-r2').textContent = cal.r2.toFixed(4);
        $('unknown-abs').textContent = cal.Au.toFixed(3);
        const hi = Math.max(cal.Au, ...cal.stds.map(s => s.A));
        let note = hi > 1.5 ? ' Some absorbances exceed 1.5: stray light makes the response curve (dashed line = ideal), so use a shorter path or dilute.' : '';
        if (revealed) {
            fb.textContent = `c = (${cal.Au.toFixed(3)} − ${CV.fmt.num(cal.intercept, 2)}) / ${CV.fmt.num(cal.slope, 4)} = ${CV.fmt.conc(cal.cCalc)}.` + note;
            fb.dataset.state = 'info';
        } else if (note) { fb.textContent = note.trim(); fb.dataset.state = 'warn'; } else if (fb.dataset.state !== 'ok' && fb.dataset.state !== 'retry') { fb.textContent = ''; }
    }

    // ─── Canvas pointer + keyboard ───
    function nearestPeak(px) {
        if (!lastMap || (activeMode === 'uv' && quant)) return -1;
        const peaks = currentPeaks();
        let best = -1, bd = 24;
        peaks.forEach((p, i) => {
            const d = Math.abs(lastMap.x(p.x) - px);
            if (d < bd) { bd = d; best = i; }
        });
        return best;
    }
    canvas.addEventListener('pointermove', e => {
        const { x } = view.toLocal(e);
        const i = nearestPeak(x);
        if (i !== hovered) { hovered = i; showInfo(i >= 0 ? i : selected); render.invalidate(); }
    });
    canvas.addEventListener('pointerleave', () => { hovered = -1; showInfo(selected); render.invalidate(); });
    canvas.addEventListener('pointerdown', e => {
        const { x } = view.toLocal(e);
        const i = nearestPeak(x);
        if (i >= 0) selectPeak(i);
    });
    function stepScreen(dir) {
        const peaks = currentPeaks();
        if (!peaks.length || !lastMap) return;
        const order = peaks.map((p, i) => i).sort((a, b) => lastMap.x(peaks[a].x) - lastMap.x(peaks[b].x));
        let k = order.indexOf(selected);
        k = k < 0 ? (dir > 0 ? 0 : order.length - 1) : (k + dir + order.length) % order.length;
        selectPeak(order[k]);
    }
    function stepList(dir) {
        const n = currentPeaks().length;
        if (!n) return;
        selectPeak(selected < 0 ? (dir > 0 ? 0 : n - 1) : (selected + dir + n) % n);
    }
    canvas.addEventListener('keydown', e => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); stepScreen(e.key === 'ArrowRight' ? 1 : -1); }
        else if (e.key === 'Escape') { selectPeak(-1); }
    });

    CV.shortcuts.register('n', 'Next peak', () => stepList(1));
    CV.shortcuts.register('p', 'Previous peak', () => stepList(-1));
    CV.shortcuts.register('i', 'IR spectrum', () => setMode('ir'));
    CV.shortcuts.register('h', '¹H NMR spectrum', () => setMode('h1'));
    CV.shortcuts.register('c', '¹³C NMR spectrum', () => setMode('c13'));
    CV.shortcuts.register('u', 'UV-Vis spectrum', () => { quant = false; setMode('uv'); });
    CV.shortcuts.register('b', 'Beer–Lambert quantitation', () => setQuant(!(activeMode === 'uv' && quant)));
    CV.shortcuts.register('m', 'Mass spectrum', () => setMode('ms'));
    CV.shortcuts.register(']', 'Next molecule', () => { if (!blind) selectMolecule((activeMol + 1) % MOLECULES.length); });
    CV.shortcuts.register('[', 'Previous molecule', () => { if (!blind) selectMolecule((activeMol - 1 + MOLECULES.length) % MOLECULES.length); });

    function updateSummary() {
        const mol = MOLECULES[activeMol];
        const name = blind ? 'an unknown compound' : mol.name;
        const peaks = currentPeaks();
        let text;
        if (activeMode === 'uv' && quant) {
            const cal = currentCalibration();
            text = cal ? `Beer–Lambert calibration for ${name} at ${cal.lambda} nm: five standards, slope ${CV.fmt.num(cal.slope, 4)} per molar, R² ${cal.r2.toFixed(4)}; unknown absorbance ${cal.Au.toFixed(3)}.`
                : `${name} has no UV band to quantify.`;
        } else if (!peaks.length) {
            text = `${MODE_NAMES[activeMode]} of ${name}: no peaks in range. ${mol.uv.note}.`;
        } else {
            text = `${MODE_NAMES[activeMode]} of ${name}, ${peaks.length} peaks: ` + peaks.map(peakLabel).join(', ') + '.';
            if (selected >= 0 && peaks[selected]) text += ' Selected: ' + peakLabel(peaks[selected]) + ', ' + peakDetail(peaks[selected]);
        }
        access.update(text);
    }

    // ─── Explain mode ───
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#mode-toggle', 'Techniques', '<p><strong>IR</strong> probes bond vibrations, <strong>NMR</strong> the magnetic environment of ¹H and ¹³C nuclei, <strong>UV-Vis</strong> electronic transitions, and <strong>mass spectrometry</strong> the masses of the molecular ion and its fragments.</p>');
        ChemExplain.register('#spectrum-canvas', 'Reading the spectrum', '<p>IR and NMR axes run right-to-left by convention. In IR, the region above 1500 cm⁻¹ identifies functional groups; the fingerprint region below 1500 cm⁻¹ is unique to each molecule.</p>');
        ChemExplain.register('#peak-table', 'Peak list', '<p>Each row is a button: select it to highlight the peak. Positions are approximate literature values; intensities are qualitative.</p>');
        ChemExplain.register('#fg-list', 'Functional groups', '<p>Diagnostic IR bands and the range where each group usually absorbs.</p>');
        ChemExplain.register('#nmr-freq', 'Spectrometer frequency', '<p>Chemical shift (ppm) is the same on every instrument, but J is fixed in Hz. A multiplet spans J/ν₀ ppm, so it looks narrower on a 600 MHz magnet than at 60 MHz.</p>');
        ChemExplain.register('#quant-panel', 'Beer–Lambert law', '<p>A = εℓc. A calibration line of A against c has slope εℓ, so an unknown’s concentration is (A − intercept)/slope. Above A ≈ 1.5 stray light bends the line.</p>');
    }

    // ─── Investigation host adapter ───
    function firstBand(pred) {
        const b = MOLECULES[activeMol].ir.find(pred);
        return b ? b[0] : 0;
    }
    const host = {
        connected: true,
        get(name) {
            const mol = MOLECULES[activeMol];
            const peaks = currentPeaks();
            const p = peaks[selected];
            switch (name) {
                case 'molecule': return mol.id;
                case 'moleculeName': return mol.name;
                case 'molecules': return MOLECULES.map(m => m.id);
                case 'mode': return activeMode;
                case 'quant': return activeMode === 'uv' && quant;
                case 'peak': return p ? p.pos : null;
                case 'peakGroup': return activeMode === 'ir' && p ? p.group : null;
                case 'peakCount': return peaks.length;
                case 'functionalGroups': return [...new Set(mol.ir.map(b => b[3]).filter(g => !NON_DIAGNOSTIC.has(g)))];
                case 'carbonyl': return firstBand(b => b[3].startsWith('C=O'));
                case 'hasOH': return mol.ir.some(b => b[3].startsWith('O-H ('));
                case 'hasNH': return mol.ir.some(b => b[3] === 'N-H');
                case 'hasCO': return mol.ir.some(b => b[3].startsWith('C=O'));
                case 'hasTriple': return mol.ir.some(b => b[3] === 'C≡C' || b[3] === 'C≡N');
                case 'molecularIon': return nominalMass(mol.ms);
                case 'pathLength': return pathLength;
                case 'absorbance': { const c = currentCalibration(); return c ? c.Au : null; }
                case 'slope': { const c = currentCalibration(); return c ? c.slope : null; }
                case 'concentration': { const c = currentCalibration(); return c ? c.cCalc : null; }
                case 'blind': case 'hideName': return blind;
                default: return undefined;
            }
        },
        set(name, v) {
            if (name === 'molecule') {
                const i = typeof v === 'number' ? v : MOLECULES.findIndex(m => m.id === v);
                if (i >= 0) selectMolecule(i);
            } else if (name === 'mode') {
                if (v === 'quant') setQuant(true); else setMode(String(v));
            } else if (name === 'peak') {
                const i = currentPeaks().findIndex(p => p.pos === v);
                selectPeak(typeof v === 'number' && i < 0 && v < currentPeaks().length ? v : i);
            } else if (name === 'blind' || name === 'hideName') {
                blind = !!v;
                refresh();
            } else if (name === 'pathLength' && [0.1, 0.5, 1, 2, 5].includes(+v)) {
                pathLength = +v; pathSel.value = String(pathLength); updateQuant(); render.invalidate();
            }
        },
        on(evt, cb) {
            const entry = [evt, cb];
            listeners.push(entry);
            return () => { const i = listeners.indexOf(entry); if (i >= 0) listeners.splice(i, 1); };
        },
    };
    window.ChemVerseHost = host;
    // Pure helpers for tests and other tools
    window.ChemSpectro = Object.freeze({
        molecules: MOLECULES.map(m => m.id), isotopePattern, nominalMass, multiplicity, multipletLines,
        massSpectrum: id => massSpectrum(MOLECULES.find(m => m.id === id)),
        beerLambert: (id, l, seed) => beerLambert(MOLECULES.find(m => m.id === id), -1, l || 1, seed || 1),
        data: id => MOLECULES.find(m => m.id === id),
    });

    // ─── Init ───
    refresh();
    if (selected >= 0) selectPeak(selected);
    if (new URLSearchParams(location.search).has('investigation') && typeof window.ChemInvestigate !== 'undefined') {
        window.ChemInvestigate.fromURL({ host }).catch(err => console.warn('[spectroscopy] investigation', err));
    }
})();

(function () {
    'use strict';

    const openStax = 'https://openstax.org/books/chemistry-2e/pages/';
    const models = {
        titration: [
            'Charge balance [H⁺] + [Na⁺] = [OH⁻] + [A⁻] for a monoprotic acid titrated with NaOH. The solver also enforces water autoionization and analyte mass balance at 25 °C.',
            'Solutions are ideal. The simulators use concentrations in place of activities and hold equilibrium constants fixed.',
            '25.00 mL of 0.100 M HCl requires 25.00 mL of 0.100 M NaOH. At equivalence their spectator ion concentrations are equal, so water sets pH 7.00.',
            'OpenStax · Acid–base titrations', openStax + '14-7-acid-base-titrations'
        ],
        electrochem: [
            'E = E° − (RT/nF) ln Q. The balanced half-reactions determine the exponents in Q and the electron count n.',
            'Pure solids and hydrogen gas at its reference pressure have unit activity. Aqueous activities are approximated by concentrations relative to 1 M.',
            'Zn(s) + 2Ag⁺ → Zn²⁺ + 2Ag(s) gives Q = a(Zn²⁺)/a(Ag⁺)². At 298 K, 1.00 M Zn²⁺ and 0.010 M Ag⁺ give E ≈ 1.442 V using the displayed standard potentials.',
            'OpenStax · Potential, free energy, and equilibrium', openStax + '17-4-potential-free-energy-and-equilibrium'
        ],
        'reaction-lab': [
            'ΔG° ≈ ΔH° − TΔS° and K = exp(−ΔG°/RT). The bond builder uses electronegativity and valence rules for illustration.',
            'Reaction presets use approximate standard-state data. The diagram is schematic, and the model holds ΔH° and ΔS° constant when temperature changes.',
            'For 2H₂(g) + O₂(g) → 2H₂O(g), the preset gives about −109 kcal of ΔG° per mole of reaction at 298 K. Direction under actual conditions additionally depends on RT ln Q.',
            'NIST Chemistry WebBook · Water thermochemistry', 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C7732185&Mask=1'
        ],
        organic: [
            'The builder counts elements and recognizes selected functional groups by bond order and connectivity. For suitable neutral formulas, DBE = (2C + 2 + N − H − X)/2.',
            'The model uses ordinary neutral-atom valences. It provides names for a limited set of structures. Two-dimensional positions are a drawing.',
            'Benzene gives DBE = (2 × 6 + 2 − 6)/2 = 4, from one ring and three π-bond equivalents.',
            'IUPAC Blue Book · Organic nomenclature', 'https://iupac.qmul.ac.uk/BlueBook/'
        ],
        mol3d: [
            'Bond angles come from the dot product of two bond directions sharing a central atom.',
            'Each preset is one illustrative geometry. Ethanol and acetone are single MMFF-optimized conformers generated with RDKit. Atom sizes depend on the selected rendering style.',
            'H–O–H has two directions at oxygen and a bond angle near 104.5°. A diatomic molecule has one bond and no bond angle.',
            'OpenStax · Molecular structure and polarity', openStax + '7-6-molecular-structure-and-polarity'
        ],
        spectroscopy: [
            'Schematic IR bands use Gaussian absorbance profiles. Contributions add in absorbance, and fractional transmittance is T = 10⁻ᴬ. UV–Vis profiles are normalized illustrations.',
            'Peak widths and intensities are illustrative. A reference spectrum depends on phase, preparation and instrument.',
            'Acetone has a strong carbonyl band near 1715 cm⁻¹. Compare its location and shape with the measured NIST spectrum.',
            'NIST Chemistry WebBook · Acetone', 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C67641&Mask=80#IR-Spec'
        ],
        viewer: [
            'Hydrogen-like orbital points are sampled using r²|R(r)|² in radius and |Y(θ,φ)|² in angle.',
            'Multi-electron atoms reuse hydrogen-like shapes without shielding. Enhanced contrast changes the angular sampling. The nucleus is drawn at an illustrative scale.',
            'A 2s orbital has n − l − 1 = 1 radial node and no angular node.',
            'OpenStax · Development of quantum theory', openStax + '6-3-development-of-quantum-theory'
        ],
        crystal: [
            'Packing fraction is the effective number of spheres per unit cell multiplied by sphere volume, divided by unit-cell volume.',
            'Coordinates describe ideal structures. Atom sizes and cell outlines are visual guides.',
            'BCC has 2 effective atoms and nearest-neighbor contact along the body diagonal, so 4r = √3a and the packing fraction is about 68%.',
            'OpenStax · Lattice structures in crystalline solids', openStax + '10-6-lattice-structures-in-crystalline-solids'
        ],
        mechanisms: [
            'Curved arrows show electron-pair movement. A wedge indicates a bond toward the viewer, and a hashed wedge indicates a bond away.',
            'The steps illustrate selected pathways. Solvent, substrate, and reagent choices can change the dominant pathway.',
            'In the SN2 example, attack opposite bromine replaces the C–Br bond with a C–O bond and inverts the reacting stereocenter.',
            'OpenStax · The SN2 reaction', 'https://openstax.org/books/organic-chemistry/pages/11-2-the-sn2-reaction'
        ],
        'periodic-table': [
            'Element placement follows atomic number and IUPAC group numbers. Displayed masses are rounded values.',
            'Atomic weights can vary with isotopic composition. Values for elements lacking a standard atomic weight should be read as representative mass numbers.',
            'Carbon is element 6, in period 2 and group 14. Its conventional atomic weight near 12.01 reflects naturally occurring isotopes.',
            'IUPAC · Periodic table of elements', 'https://iupac.org/what-we-do/periodic-table-of-elements/'
        ]
    };

    const page = location.pathname.split('/').pop().replace(/\.html$/, '');
    const model = models[page];
    if (!model) return;
    const panel = document.createElement('details');
    panel.className = 'model-panel model-panel-tool';
    const summary = document.createElement('summary');
    summary.textContent = 'Model & sources';
    panel.append(summary);
    for (const [index, label] of ['Method', 'Assumptions', 'Worked example'].entries()) {
        const row = document.createElement('p');
        const heading = document.createElement('strong');
        heading.textContent = label;
        row.append(heading, ' · ' + model[index]);
        panel.append(row);
    }
    const link = document.createElement('a');
    link.textContent = model[3];
    link.href = model[4];
    panel.append(link);
    const scope = document.querySelector('.org-info, .tit-info, .spec-info, #mol-info, .lab-panel, .ec-info, .mech-info, .crys-info');
    if (scope) scope.append(panel);
    else if (page === 'viewer') document.querySelector('#atom-controls').append(panel);
    else document.currentScript.before(panel);
})();

(function () {
    'use strict';

    const openStax = 'https://openstax.org/books/chemistry-2e/pages/';
    const models = {
        titration: [
            'Exact charge balance [H⁺] + [Na⁺] + C Σ αⱼzⱼ = [OH⁻] + [Cl⁻], with α-fractions αⱼ = [H⁺]ⁿ⁻ʲ ΠKₖ / Σ for every protonation state, solved by bisection in log[H⁺]; polyprotic acids show one equivalence point per proton. Kw(T): integrated van \'t Hoff with ΔH° = 55.84 kJ/mol and ΔCp° = −224 J/(mol K) (Olofsson & Hepler, J. Solution Chem. 4, 127, 1975). Ka(T): van \'t Hoff with the ionization ΔH° of Goldberg, Kishore & Lennen (2002). Optional Davies activity coefficients, log γ = −0.509 z²(√I/(1+√I) − 0.3I), iterated to self-consistent ionic strength; pH = −log a(H⁺). Indicator colour blends HIn and In⁻ by [In⁻]/[HIn] = 10^(pH − pKIn). The derivative plot is |ΔpH/ΔV| from neighbouring drops. The buffer designer uses Henderson–Hasselbalch and re-solves the full charge balance of the resulting mixture.',
            'pKa at 25 °C, I → 0: H₃PO₄ 2.148/7.198/12.35, H₂CO₃ 6.351/10.329, glycine 2.351/9.780 (Goldberg 2002); oxalic 1.25/4.27 (Harris) with no ΔH°, so its Ka stays at 25 °C; acetic acid and NH₃ use the textbook Ka = Kb = 1.8 × 10⁻⁵. ΔH° is held constant with temperature for each Ka. Davies is reliable only below I ≈ 0.5 M and A = 0.509 is kept at its 25 °C value. H₂CO₃ is treated as a non-volatile acid (no CO₂ loss). Ideal mode uses concentrations as activities.',
            '25.00 mL of 0.100 M H₃PO₄ with 0.100 M NaOH: pH 1.63 at the start, ≈ (pKa₁ + pKa₂)/2 = 4.70 at 25.00 mL, pH = pKa₂ = 7.20 at 37.50 mL and 9.66 at 50.00 mL; the third end point (pKa₃ 12.35) is too shallow to see. At 50 °C pKw = 13.28, so a strong acid–strong base equivalence is at pH 6.64. With Davies, 0.100 M HCl reads pH 1.11 (γ = 0.78).',
            'Goldberg, Kishore & Lennen · Thermodynamic quantities for the ionization reactions of buffers', 'https://doi.org/10.1063/1.1416902'
        ],
        electrochem: [
            'Each electrode potential is E = E°(T) − (RT/nF) ln Q_half; E_cell = E_cathode − E_anode. E°(T) = E°(298.15 K) + (dE°/dT)(T − 298.15), with dE°/dT = ΔrS°/(nF) from standard entropies (CODATA Key Values 1989; NBS Tables, Wagman et al. 1982), so ΔS° = nF dE°/dT and ΔH° = ΔG° + TΔS°. K = exp(nFE°/RT). Electrolysis uses Faraday\'s law, m = ItM/(nF); each electrode runs the reaction needing the least voltage, with water reduction (E = −0.0592 pH) and oxidation (E = 1.229 − 0.0592 pH) as competitors.',
            'Activities ≈ concentration/1 M and gas pressure/1 bar; solids and water have unit activity; [Mn²⁺] = 1 M. dE°/dT is held constant (linear over 0–100 °C) and is not tabulated for Pt²⁺ or Au³⁺, whose E° stays fixed. One overpotential η is applied to H₂ and O₂ evolution only; metal deposition has none. Current efficiency is 100% and anions (sulfate/nitrate) are not oxidized.',
            'Zn + 2Ag⁺ at 1.00 M Zn²⁺, 0.010 M Ag⁺ gives E ≈ 1.442 V. Daniell cell: K = exp(2F·1.10/RT) ≈ 1.5 × 10³⁷ and ΔS° ≈ −19 J K⁻¹ mol⁻¹. Cu²⁺ 1 M | 0.001 M concentration cell: E = (RT/2F) ln 1000 = 0.0887 V. 2.0 A for 30 min deposits 3600 C × 63.55/(2F) = 1.19 g Cu.',
            'OpenStax · Potential, free energy, and equilibrium', openStax + '17-4-potential-free-energy-and-equilibrium'
        ],
        'reaction-lab': [
            'ΔG°(T) = ΔH°(T) − TΔS°(T) and K = exp(−ΔG°/RT) (bar standard states), shown in kJ or kcal (1 kcal = 4.184 kJ). A toggle picks the temperature model: constant ΔH° and ΔS°, or Kirchhoff\'s law with constant ΔCp° = ΣνCp,m°(products) − ΣνCp,m°(reactants), giving ΔH°(T) = ΔH° + ΔCp(T − 298.15 K) and ΔS°(T) = ΔS° + ΔCp ln(T/298.15 K). Cp,m° at 298.15 K: NBS tables as reprinted in Atkins, Physical Chemistry (data section), agreeing with the NIST Chemistry WebBook. A bond-enthalpy estimate ΔH ≈ Σ(bonds broken) − Σ(bonds formed) is shown beside the tabulated ΔH°. Kinetics use Arrhenius k = A·exp(−Ea/RT) with integrated 0th-, 1st- and 2nd-order rate laws; a catalyst lowers Ea at the same A. The ICE table solves Q(x) = K for the extent x in partial pressures.',
            'Constant mode: ΔCp = 0, so ΔH° and ΔS° keep their 298 K values and K(T) follows the integrated van \'t Hoff equation. ΔCp mode: ΔCp° is held at its 298 K value (Cp itself varies with T), and phase changes are not modelled (H₂O(l) and H₂O₂(l) stay liquid above their boiling points). Ideal gases at constant volume, starting from a stoichiometric reactant mixture; pure solids and liquids have activity 1 and are in excess. Mean bond enthalpies are gas-phase averages (Pauling), so they miss condensation and lattice energies. Ea for H₂O₂ is textbook data; other Ea values, all pre-exponential factors A and the catalysed barriers except I⁻/H₂O₂ are illustrative.',
            '2H₂(g) + O₂(g) → 2H₂O(g): ΔH° = −483.6 kJ, ΔS° = −88.8 J/K, so ΔG° = −483.6 + 298 × 0.0888 ≈ −457.2 kJ and K ≈ 10⁸⁰ at 298 K. Bond enthalpies give −481 kJ. For N₂ + 3H₂ → 2NH₃, ΔCp° = 2(35.06) − 29.13 − 3(28.82) = −45.5 J/K, so at 1000 K ΔG° = +129.6 kJ with ΔCp versus +106.5 kJ without (tables: about +123 kJ). For 2H₂O₂ → 2H₂O + O₂, I⁻ lowers Ea from 75 to 56 kJ/mol: k rises by e^(19000/(8.314 × 298)) ≈ 2 × 10³.',
            'NIST Chemistry WebBook · Water thermochemistry (ΔfH°, S°); Atkins, Physical Chemistry, data section', 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C7732185&Mask=1'
        ],
        organic: [
            'SMILES (OpenSMILES subset: organic and bracket atoms, branches, ring closures, bond orders, aromatic lowercase, @/@@ and / \\) is read into a graph, kekulized by matching and laid out in 2D. Output SMILES uses Morgan-style canonical ranks. Rings are a smallest set of smallest rings; aromaticity uses the Hückel 4n + 2 count. Names follow IUPAC substitutive rules: parent with most principal groups, then most multiple bonds, then longest chain (a ring wins if at least as large); lowest locants to suffix, multiple bonds, then prefixes; alphabetical prefixes; suffix priority acid > ester > amide > nitrile > aldehyde > ketone > alcohol > thiol > amine. R/S and E/Z use CIP sequence rules (atomic number, sphere by sphere, duplicated atoms for multiple bonds). DBE = (2C + 2 + N − H − X)/2.',
            'Neutral-atom valences. The namer covers acyclic and simple monocyclic carbocycles (benzene, cycloalkanes, cycloalkenes); fused, bridged and heterocyclic rings are not named. Isomer enumeration grows every spanning tree of the heavy atoms, then spends the degrees of unsaturation (DoU from the formula) on bond-order increases or ring closures; duplicates are removed with an exact canonical graph form. Triple and cumulated bonds in rings smaller than 8 are excluded and, by default, so are X–X heteroatom bonds, enols and imidic acids, gem-diols and hemiacetals. Stereoisomers are counted as orbits of tetrahedral-C and C=C parity assignments under the graph automorphisms (so meso forms count once); small-ring bridgeheads are cis only, N inversion and axial (allene) chirality are ignored. Chain choice follows the 1993 rule (unsaturation before length), not the 2013 length-first rule. CIP ties are broken by atomic number per sphere only. E/Z is read from the 2D drawing; R/S needs @/@@ in the SMILES or the Cycle R/S control.',
            'L-Alanine, N[C@@H](C)C(=O)O: priorities N > COOH > CH₃ > H, and with H pointing away N → COOH → CH₃ runs anticlockwise, so it is (S)-2-aminopropanoic acid. Benzene gives DBE = (2 × 6 + 2 − 6)/2 = 4.',
            'IUPAC Blue Book (2013) · P-31, P-41 to P-44, P-92 (CIP)', 'https://iupac.qmul.ac.uk/BlueBook/'
        ],
        mol3d: [
            'Coordinates are built from experimental gas-phase bond lengths and angles (NIST CCCBDB; PubChem/RDKit conformers for ethanol and acetone). VSEPR: steric number = bonded atoms + lone pairs on the central atom, giving AXₘEₙ, the electron-domain geometry and the shape. Lone-pair directions minimise 1/r repulsion with the bonds and each other. Each bond dipole is μ = 1 D × Δχ (Pauling), pointing to the more electronegative atom; the model μ is their vector sum, compared with the measured gas-phase μ (CRC Handbook).',
            'One fixed geometry per molecule (no vibration, one conformer). The Δχ bond-dipole sum ignores lone-pair, charge-transfer and polarisation contributions, so it underestimates H₂O and NH₃, has the wrong sign for CO and badly underestimates ionic NaCl. Lone pairs are drawn for one Lewis/resonance structure.',
            'H₂O: r(O–H) 0.958 Å, ∠HOH 104.5° (AX₂E₂; ideal 109.5°, squeezed by two lone pairs). Δχ(O–H) = 3.44 − 2.20 = 1.24, so μ ≈ 2 × 1.24 D × cos(52.25°) = 1.52 D, versus 1.85 D measured. NH₃ (AX₃E) measures 106.7°.',
            'NIST CCCBDB · Experimental geometries', 'https://cccbdb.nist.gov/expgeom1x.asp'
        ],
        spectroscopy: [
            'IR: per-molecule band lists (functional-group and fingerprint regions) drawn as Lorentzian (sharp) or Gaussian (broad O–H/N–H) absorbance bands; absorbances add and %T = 100 × 10⁻ᴬ. ¹H NMR: first-order n + 1 multiplets with binomial intensities, J in Hz converted to ppm at the chosen spectrometer frequency, integrals ∝ number of H. ¹³C: proton-decoupled lines. UV-Vis: log ε from Gaussian bands with literature λmax and ε; Beer–Lambert A = εℓc, five standards with ±1% noise, least-squares line, c = (A − b)/slope, 0.05% stray light. EI-MS: rounded main fragment intensities; isotope clusters (¹³C, ¹⁵N, ¹⁸O, ³⁷Cl, ⁸¹Br) computed by convolving natural abundances. Data: NIST Chemistry WebBook (IR, EI-MS, UV-Vis), SDBS/AIST (NMR in CDCl₃, IR), Pavia et al. Introduction to Spectroscopy (correlation ranges, ε).',
            'All positions are approximate literature values, rounded (IR ±10 cm⁻¹, ¹H ±0.05 ppm, ¹³C ±1 ppm); IR and MS intensities are qualitative. NMR uses first-order splitting with equal J for each neighbour set (no second-order roofing); exchangeable O–H/N–H are broad singlets. Phase, solvent and instrument change real spectra.',
            'Ethyl acetate ¹H: δ 4.12 (q, J = 7.1 Hz, 2H), 2.05 (s, 3H), 1.26 (t, 3H): integrals 2:3:3, CH₂ split 1:3:3:1 by CH₃. Chloroform M⁺· cluster 118:120:122:124 ≈ 100:96:31:3 from (0.758 + 0.242)³. Benzene at 254 nm (ε = 204), ℓ = 1 cm: A = 0.50 ⇒ c = 2.45 × 10⁻³ M.',
            'NIST Chemistry WebBook · Acetone', 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C67641&Mask=80#IR-Spec'
        ],
        viewer: [
            'Points are sampled from r²R_nl(r)² (hydrogen-like, Laguerre polynomials) and |Y(θ,φ)|², real or complex. Each subshell uses Slater\'s-rules Z_eff = Z − S (Slater, Phys. Rev. 36, 57, 1930), so ⟨r⟩ = a₀[3n² − l(l+1)]/(2Z_eff). Orbital energy ε = −13.606 eV (Z_eff/n*)². IE₁(Slater) = E(X⁺) − E(X) from the summed ε. Constants: CODATA 2018.',
            'Each electron moves in a screened Coulomb field. The shapes are hydrogen-like, with no electron correlation or relativity. ⟨r⟩ uses the true n, so n ≥ 4 orbitals come out larger than Slater\'s n* would make them. Slater energies only estimate ionisation energies, and the estimate is poor for d-block atoms (Cu gives 13.6 eV; the measured value is 7.73 eV). Enhanced contrast changes the angular sampling. The nucleus is drawn at an illustrative scale.',
            'Carbon 2p: S = 3 × 0.35 + 2 × 0.85 = 2.75, so Z_eff = 3.25 and ⟨r⟩ = 10/6.5 a₀ = 81 pm. Zn: Z_eff(4s) = 4.35 and Z_eff(3d) = 8.85. Na 3s (Z_eff = 2.20) has n − l − 1 = 2 radial nodes, at 0.86 a₀ and 3.23 a₀. He: IE₁ ≈ 24.2 eV (measured 24.59 eV).',
            'OpenStax · Electronic structure of atoms (shielding and Z_eff)', openStax + '6-4-electronic-structure-of-atoms-electron-configurations'
        ],
        crystal: [
            'Sites in the conventional cell are generated from the lattice and basis. Z adds each site\'s share of the cell (corner ⅛, edge ¼, face ½). The coordination number counts neighbours at the nearest-neighbour distance. Spheres touch at that distance, which fixes a(r) and APF = Z·(4/3)πr³/V. Density is ρ = ZM/(N_A·V) from the measured lattice constant. XRD uses d = a/√(h²+k²+l²) (hexagonal: 1/d² = 4(h²+hk+k²)/3a² + l²/c²) and nλ = 2d sin θ with Cu Kα1 λ = 154.06 pm. A peak appears when the structure factor F(hkl) ≠ 0.',
            'Atoms and ions are hard spheres. Ideal geometry sets the coordination number and APF (hcp uses c/a = √(8/3)). Real c/a is used only for hcp density and APF. Peak heights use |F|² × multiplicity × the Lorentz-polarisation factor, with scattering factors equal to the electron count and no angle or thermal fall-off, so they are only approximate. The radius-ratio rule uses six-coordinate Shannon radii. Sources: room-temperature lattice constants and densities from the CRC Handbook of Chemistry and Physics (lattice parameters of the elements, physical constants of inorganic compounds) and Kittel, Introduction to Solid State Physics, 8th ed., ch. 1; ionic radii from R. D. Shannon, Acta Cryst. A32, 751 (1976).',
            'α-Fe is BCC (Z = 2) with a = 286.65 pm, so ρ = 2 × 55.845 / (6.022 × 10²³ × (2.8665 × 10⁻⁸ cm)³) = 7.874 g/cm³ (measured 7.874) and r = √3a/4 = 124.1 pm. Its (110) planes have d = 202.7 pm, which puts the first Cu Kα peak at 2θ = 44.67°. For NaCl, r₊/r₋ = 102/181 = 0.564, in the 0.414–0.732 range for octahedral CN 6.',
            'R. D. Shannon (1976) · Revised effective ionic radii', 'https://doi.org/10.1107/S0567739476001551'
        ],
        mechanisms: [
            'Curved arrows show electron-pair movement. Energy profiles join the stationary points (reactants, transition states, intermediates, products) with a smooth curve. The rate-determining step is the highest transition state, and its barrier ΔG‡ is measured from the lowest point before it. Rates use the Eyring equation k = (k_B T/h)·exp(−ΔG‡/RT) with κ = 1 at 298.15 K, and K = exp(−ΔG°/RT). The predictor applies the standard decision tree: substrate class (methyl, 1°, 2°, 3°, allylic, benzylic), nucleophile strength, base strength and bulk, protic vs aprotic solvent, and heat favouring elimination (ΔS > 0).',
            'Free energies are representative magnitudes for aqueous or alcoholic solution, not measurements for each drawn reaction. The SN1/E1 ionisation barrier of 82 kJ/mol matches t-BuCl hydrolysis in water (k ≈ 3 × 10⁻² s⁻¹ at 25 °C, Grunwald–Winstein Y = 3.49). The ester ΔG° of −4 kJ/mol corresponds to K ≈ 5 for Fischer esterification. Predictor ranks are qualitative (major, minor, not observed). E2 ratios for 2-bromo-2-methylbutane are from Solomons & Fryhle, Organic Chemistry (E2 regioselectivity): EtO⁻/EtOH gives 69% 2-methylbut-2-ene and 31% 2-methylbut-1-ene; t-BuO⁻/t-BuOH gives 27.5% and 72.5%. Stereochemical outcomes follow Clayden, Greeves & Warren, Organic Chemistry, chapters 15 and 17.',
            'SN1 of t-BuBr: ΔG‡ = 82 kJ/mol, so k = 6.21 × 10¹² s⁻¹ × exp(−82000/(8.314 × 298.15)) ≈ 0.027 s⁻¹ (half-life about 26 s). SN2 on (R)-2-bromobutane gives (S)-butan-2-ol by Walden inversion, while SN1 at a chiral 3° centre gives a nearly racemic product.',
            'OpenStax Organic Chemistry · Reactions of alkyl halides (SN1, SN2, E1, E2)', 'https://openstax.org/books/organic-chemistry/pages/11-introduction'
        ],
        'periodic-table': [
            'Element placement follows atomic number and IUPAC group numbers. Heatmaps colour each element on a linear scale between the lowest and highest tabulated value (density on a log₁₀ scale); the trend plot draws the same values against Z. Configurations follow the Madelung (n + l) order with the NIST ground-state exceptions (Cr, Cu, Nb, Mo, Ru, Rh, Pd, Ag, La, Ce, Gd, Pt, Au, Ac, Th, Pa, U, Np, Cm, Lr).',
            'Data in element-properties.js: Pauling electronegativity (CRC Handbook, 97th ed.); first ionisation energy (NIST Atomic Spectra Database, 1 eV = 96.485 kJ/mol); atomic radius as the single-bond covalent radius (Cordero et al., Dalton Trans. 2008, Z ≤ 96); electron affinity (CRC; Andersen, Haugen & Hotop, J. Phys. Chem. Ref. Data 28, 1511, 1999), null where the anion is unbound or only theoretical values exist; density near 25 °C, gases at 0 °C and 1 atm, and melting point at 1 atm (CRC; PubChem). Missing values are left blank, never estimated. Configurations for Z ≥ 104 are predictions.',
            'Across period 3, IE₁ rises from Na 495.8 to Ar 1520.6 kJ/mol with dips at Al (577.5, new 3p subshell) and S (999.6, first paired 3p electron). Down group 1 the covalent radius grows from Li 128 pm to Cs 244 pm. Fe: [Ar] 3d⁶ 4s², χ = 1.83, body-centred cubic.',
            'NIST Atomic Spectra Database · Ionization energies', 'https://physics.nist.gov/PhysRefData/ASD/ionEnergy.html'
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

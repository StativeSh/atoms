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
            '114 molecules (diatomics, octet and expanded-octet inorganics, hydrocarbons, O/N/halogen organics, aromatics, Ni(CO)₄). Coordinates are built from experimental gas-phase bond lengths and angles (NIST CCCBDB, microwave/electron-diffraction structures cited per molecule; PubChem/RDKit conformers for ethanol and acetone). VSEPR: steric number = bonded atoms + lone pairs on the central atom, giving AXₘEₙ, the electron-domain geometry and the shape. Lone-pair directions minimise 1/r repulsion with the bonds and each other. Each bond dipole is μ = 1 D × Δχ (Pauling), pointing to the more electronegative atom; the model μ is their vector sum, compared with the measured gas-phase μ (CRC Handbook). Relax (forcefield.js) minimises E = Σ½k_b(r − r₀)² + Σk_θ(cos θ − cos θ₀)² + torsions + repulsive van der Waals with FIRE: r₀ from Pyykkö covalent radii for the bond order (shortened 0.2 Å per unit Δχ above 1.4), θ₀ from VSEPR (180/120/109.5°, 2.5° less per lone pair; 92° for heavier hydrides; axial/equatorial sites for 5–7 domains).',
            'One fixed geometry per molecule (no vibration, one conformer). The Δχ bond-dipole sum ignores lone-pair, charge-transfer and polarisation contributions, so it underestimates H₂O and NH₃, has the wrong sign for CO and badly underestimates ionic NaCl. Lone pairs are drawn for one Lewis/resonance structure. The force field is a teaching model: it has no charges, resonance or radical electrons, so relaxed NO₂ (117.5° vs 134°), H₂S-like angles in rings and ionic bond lengths differ from experiment.',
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

    // "Check your understanding" items for each tool page's Model & sources panel. Same
    // schema as an investigation's quiz (docs/INVESTIGATIONS.md); rendered by
    // ChemInvestigate.quiz and recorded in ChemVerse.progress as 'quiz/<tool>'.
    const choice = (id, prompt, options, answer, explanation) => ({ id, type: 'choice', prompt, options: options.map(([value, label]) => ({ value, label })), answer, explanation });
    const num = (id, prompt, answer, tolerance, unit, explanation) => ({ id, type: 'number', prompt, answer: String(answer), tolerance, unit: unit || undefined, explanation });
    const quizzes = {
        titration: [
            num('q1', '25.00 mL of 0.100 M HCl is titrated with 0.125 M NaOH. What volume of NaOH reaches the equivalence point?', 20.0, { abs: 0.1 }, 'mL', 'n(HCl) = 0.02500 L × 0.100 M = 2.50 mmol; V = 2.50 mmol ÷ 0.125 M = 20.0 mL.'),
            num('q2', 'Acetic acid has Ka = 1.8 × 10⁻⁵. What is the pH at the half-equivalence point of its titration with NaOH?', 4.74, { abs: 0.02 }, '', 'At half-equivalence [HA] = [A⁻], so pH = pKa = −log(1.8 × 10⁻⁵) = 4.74.'),
            choice('q3', 'At the equivalence point of a weak acid–strong base titration, the pH is…', [['below', 'below 7'], ['seven', 'exactly 7'], ['above', 'above 7']], 'above', 'Only the conjugate base A⁻ remains, and it is a weak base: A⁻ + H₂O ⇌ HA + OH⁻.'),
            choice('q4', 'Which indicator suits a weak acid–strong base titration?', [['mo', 'Methyl orange (pH 3.1–4.4)'], ['bb', 'Bromothymol blue (pH 6.0–7.6)'], ['pp', 'Phenolphthalein (pH 8.2–10.0)']], 'pp', 'The steep part of the curve lies above pH 7, where phenolphthalein changes colour.'),
        ],
        electrochem: [
            num('q1', 'E°(Cu²⁺/Cu) = +0.34 V and E°(Zn²⁺/Zn) = −0.76 V. What is E°cell for the Daniell cell?', 1.10, { abs: 0.01 }, 'V', 'E°cell = E°cathode − E°anode = 0.34 − (−0.76) = 1.10 V.'),
            num('q2', 'For that cell (n = 2), what is ΔG° in kJ/mol? (F = 96 485 C/mol)', -212.3, { rel: 0.02 }, 'kJ/mol', 'ΔG° = −nFE° = −2 × 96 485 × 1.10 J/mol = −212 kJ/mol. Negative: the cell reaction is spontaneous.'),
            num('q3', 'A Cu | Cu²⁺ concentration cell has 0.010 M on one side and 1.0 M on the other, at 25 °C. What is Ecell?', 0.0592, { abs: 0.002 }, 'V', 'E = (0.05916 V / n) log(1.0 / 0.010) = (0.05916 / 2) × 2 = 0.0592 V.'),
            num('q4', 'A current of 2.00 A flows for 965 s through CuSO₄ solution. What mass of copper is deposited? (M = 63.55 g/mol)', 0.6355, { rel: 0.02 }, 'g', 'Q = 1930 C = 0.0200 mol e⁻; Cu²⁺ + 2e⁻ → Cu gives 0.0100 mol × 63.55 g/mol = 0.636 g.'),
            choice('q5', 'In any electrochemical cell, oxidation happens at the…', [['anode', 'anode'], ['cathode', 'cathode'], ['salt', 'salt bridge']], 'anode', 'Oxidation at the anode, reduction at the cathode, in galvanic and electrolytic cells alike.'),
        ],
        'reaction-lab': [
            num('q1', 'Use average bond enthalpies H–H 436, Cl–Cl 242 and H–Cl 431 kJ/mol to estimate ΔH for H₂ + Cl₂ → 2HCl.', -184, { abs: 3 }, 'kJ', 'ΔH ≈ Σ(bonds broken) − Σ(bonds formed) = (436 + 242) − 2 × 431 = −184 kJ.'),
            num('q2', 'ΔHf°(H₂O, l) = −285.8 kJ/mol. What is ΔH° for 2H₂(g) + O₂(g) → 2H₂O(l)?', -571.6, { abs: 0.5 }, 'kJ', 'Elements in their standard states have ΔHf° = 0, so ΔH° = 2 × (−285.8) = −571.6 kJ.'),
            choice('q3', 'Adding a catalyst to a reaction…', [['ea', 'lowers the activation energy but leaves ΔH and K unchanged'], ['dh', 'makes ΔH more negative'], ['k', 'increases the equilibrium constant']], 'ea', 'A catalyst offers a lower-barrier path for both directions; the start and end states are unchanged.'),
            choice('q4', 'A reaction has ΔH < 0 and ΔS < 0. When is it spontaneous (ΔG = ΔH − TΔS < 0)?', [['low', 'At low temperature only'], ['high', 'At high temperature only'], ['all', 'At all temperatures'], ['never', 'Never']], 'low', 'The −TΔS term is positive and grows with T, so ΔG is negative only while |ΔH| > T|ΔS|.'),
            num('q5', 'Ea = 50.0 kJ/mol. By what factor does the rate constant increase from 300 K to 310 K? (R = 8.314 J/(mol K))', 1.91, { rel: 0.03 }, '', 'k₂/k₁ = exp[(Ea/R)(1/T₁ − 1/T₂)] = exp(6014 × 1.075 × 10⁻⁴) = 1.91.'),
        ],
        organic: [
            choice('q1', 'What is the IUPAC name of CH₃CH(CH₃)CH₂CH₃?', [['2mb', '2-methylbutane'], ['3mb', '3-methylbutane'], ['pent', 'pentane'], ['ib', 'isobutane']], '2mb', 'The longest chain has four carbons; numbering from the end nearer the branch puts the methyl on C2.'),
            num('q2', 'How many hydrogen atoms does an acyclic alkane with 6 carbon atoms have?', 14, { abs: 0 }, '', 'Alkanes are CₙH₂ₙ₊₂: C₆H₁₄.'),
            num('q3', 'How many degrees of unsaturation (rings + π bonds) does C₆H₆ have?', 4, { abs: 0 }, '', 'DoU = (2C + 2 − H) / 2 = (14 − 6) / 2 = 4: one ring and three C=C.'),
            choice('q4', 'What is the hybridisation of each carbon in a C=C double bond?', [['sp', 'sp'], ['sp2', 'sp²'], ['sp3', 'sp³']], 'sp2', 'Three electron domains (trigonal planar, 120°); the unhybridised p orbitals form the π bond.'),
            choice('q5', 'Which functional group does CH₃COOH contain?', [['ald', 'Aldehyde'], ['est', 'Ester'], ['acid', 'Carboxylic acid'], ['ket', 'Ketone']], 'acid', 'The –COOH group (ethanoic acid).'),
        ],
        mol3d: [
            choice('q1', 'What is the molecular shape of NH₃?', [['tp', 'Trigonal planar'], ['pyr', 'Trigonal pyramidal'], ['tet', 'Tetrahedral'], ['bent', 'Bent']], 'pyr', 'Four electron domains (three bonds, one lone pair): tetrahedral electron geometry, pyramidal molecule.'),
            num('q2', 'What is the H–O–H bond angle in water, to the nearest degree?', 104.5, { abs: 1 }, '°', 'Two lone pairs squeeze the angle below the tetrahedral 109.5° to about 104.5°.'),
            choice('q3', 'Which molecule has polar bonds but no overall dipole moment?', [['h2o', 'H₂O'], ['nh3', 'NH₃'], ['co2', 'CO₂'], ['hcl', 'HCl']], 'co2', 'CO₂ is linear, so its two C=O bond dipoles cancel.'),
            num('q4', 'How many lone pairs are on the xenon atom in XeF₄?', 2, { abs: 0 }, '', 'Xe has 8 valence electrons; 4 bond to F, leaving 2 lone pairs (octahedral domains, square planar shape).'),
            num('q5', 'What is the ideal bond angle in a tetrahedral molecule such as CH₄?', 109.5, { abs: 0.5 }, '°', 'cos θ = −1/3 gives θ = 109.47°.'),
        ],
        spectroscopy: [
            choice('q1', 'An IR spectrum shows a very broad band from 2500 to 3300 cm⁻¹ and a strong band near 1710 cm⁻¹. Which class of compound is it?', [['alc', 'Alcohol'], ['acid', 'Carboxylic acid'], ['ket', 'Ketone'], ['amine', 'Amine']], 'acid', 'The hydrogen-bonded O–H of a carboxylic acid is very broad; the C=O stretch is near 1710 cm⁻¹.'),
            num('q2', 'At about what wavenumber does the C=O stretch of a simple saturated ketone appear?', 1715, { abs: 25 }, 'cm⁻¹', 'Saturated ketones absorb near 1715 cm⁻¹.'),
            num('q3', 'A solution in a 1.00 cm cell has absorbance 0.450. The molar absorptivity is 15 000 L mol⁻¹ cm⁻¹. What is the concentration?', 3.0e-5, { rel: 0.02 }, 'mol/L', 'Beer–Lambert: c = A / (εb) = 0.450 / 15 000 = 3.0 × 10⁻⁵ M.'),
            num('q4', 'How many signals does ethanol, CH₃CH₂OH, give in its ¹H NMR spectrum?', 3, { abs: 0 }, '', 'Three hydrogen environments: CH₃, CH₂ and OH.'),
            choice('q5', 'A mass spectrum shows M and M+2 peaks in a 3 : 1 ratio. Which element is present?', [['cl', 'Chlorine'], ['br', 'Bromine'], ['s', 'Sulfur'], ['n', 'Nitrogen']], 'cl', '³⁵Cl : ³⁷Cl is about 3 : 1; bromine (⁷⁹Br : ⁸¹Br) gives about 1 : 1.'),
        ],
        viewer: [
            num('q1', 'How many radial nodes does a 3s orbital have?', 2, { abs: 0 }, '', 'Radial nodes = n − l − 1 = 3 − 0 − 1 = 2.'),
            num('q2', 'How many angular nodes does a 3d orbital have?', 2, { abs: 0 }, '', 'Angular nodes = l = 2 for any d orbital.'),
            num('q3', 'What is the maximum number of electrons in the n = 3 shell?', 18, { abs: 0 }, '', '2n² = 18 (3s², 3p⁶, 3d¹⁰).'),
            choice('q4', 'Orbitals with l = 1 are called…', [['s', 's orbitals'], ['p', 'p orbitals'], ['d', 'd orbitals'], ['f', 'f orbitals']], 'p', 'l = 0, 1, 2, 3 correspond to s, p, d, f.'),
            num('q5', 'Use Slater\'s rules to find Z_eff for a 2p electron in nitrogen (Z = 7, 1s² 2s² 2p³).', 3.90, { abs: 0.05 }, '', 'S = 4 × 0.35 (other n = 2 electrons) + 2 × 0.85 (1s) = 3.10, so Z_eff = 7 − 3.10 = 3.90.'),
        ],
        crystal: [
            num('q1', 'How many atoms belong to one face-centred cubic (FCC) unit cell?', 4, { abs: 0 }, '', '8 corners × 1/8 + 6 faces × 1/2 = 4.'),
            num('q2', 'What is the coordination number in a body-centred cubic (BCC) metal?', 8, { abs: 0 }, '', 'The body-centre atom touches the 8 corner atoms.'),
            num('q3', 'What is the atomic packing fraction of a simple cubic lattice (as a decimal)?', 0.524, { abs: 0.005 }, '', 'One atom of radius r in a cube of edge 2r: (4/3)πr³ / 8r³ = π/6 = 0.524.'),
            num('q4', 'Copper is FCC with a = 361.5 pm and M = 63.55 g/mol. What is its density?', 8.93, { rel: 0.02 }, 'g/cm³', 'ρ = ZM / (N_A a³) = 4 × 63.55 / (6.022 × 10²³ × (3.615 × 10⁻⁸ cm)³) = 8.93 g/cm³.'),
            choice('q5', 'In a BCC lattice, how are the cell edge a and atomic radius r related?', [['sc', 'a = 2r'], ['bcc', 'a = 4r/√3'], ['fcc', 'a = 2√2 r']], 'bcc', 'Atoms touch along the body diagonal: √3 a = 4r.'),
        ],
        mechanisms: [
            choice('q1', 'What is the rate law of an SN2 reaction?', [['uni', 'rate = k[substrate]'], ['bi', 'rate = k[substrate][nucleophile]'], ['nu', 'rate = k[nucleophile]']], 'bi', 'The nucleophile attacks as the leaving group departs, in one bimolecular step.'),
            choice('q2', '(R)-2-bromobutane reacts with OH⁻ by SN2. What is the product?', [['r', '(R)-butan-2-ol'], ['s', '(S)-butan-2-ol'], ['rac', 'A racemic mixture of butan-2-ol']], 's', 'Backside attack inverts the stereocentre (Walden inversion); OH takes the priority Br had, so R becomes S.'),
            choice('q3', 'A tertiary alkyl halide in water or ethanol with no strong base or nucleophile reacts mainly by…', [['sn2', 'SN2'], ['sn1', 'SN1 (with some E1)'], ['e2', 'E2']], 'sn1', 'Tertiary carbocations are stable and the backside is blocked; a weak nucleophile in a polar protic solvent favours SN1/E1.'),
            choice('q4', 'Which alkene is the major (Zaitsev) product when 2-bromobutane reacts with sodium ethoxide?', [['b1', 'But-1-ene'], ['b2', 'But-2-ene']], 'b2', 'The more substituted alkene is more stable and forms faster with a small base.'),
            num('q5', 'In an SN1 reaction, by what factor does the rate change when the nucleophile concentration is doubled?', 1, { abs: 0 }, '', 'rate = k[substrate]: the nucleophile is not in the rate-determining step.'),
        ],
        'periodic-table': [
            choice('q1', 'Which element has the highest electronegativity?', [['o', 'Oxygen'], ['f', 'Fluorine'], ['cl', 'Chlorine'], ['n', 'Nitrogen']], 'f', 'Fluorine: 3.98 on the Pauling scale.'),
            choice('q2', 'Across period 3 from Na to Cl, the atomic radius…', [['inc', 'increases'], ['dec', 'decreases'], ['same', 'stays about the same']], 'dec', 'Nuclear charge rises while electrons enter the same shell, so they are pulled closer.'),
            choice('q3', 'Why is the first ionisation energy of Al lower than that of Mg?', [['p', 'Al loses a 3p electron, which is higher in energy and shielded by the 3s electrons'], ['charge', 'Al has a smaller nuclear charge'], ['pair', 'Al loses a paired electron']], 'p', 'Mg loses a 3s electron; Al\'s 3p electron is easier to remove.'),
            num('q4', 'How many valence electrons does an element in group 16 have?', 6, { abs: 0 }, '', 'Groups 13–18 have (group number − 10) valence electrons: ns² np⁴.'),
            num('q5', 'In which period is calcium (Z = 20)?', 4, { abs: 0 }, '', '[Ar] 4s²: the outermost shell is n = 4.'),
        ],
        stoichiometry: [
            num('q1', 'What is the molar mass of CaCO₃? (Ca 40.08, C 12.01, O 16.00)', 100.09, { abs: 0.05 }, 'g/mol', '40.08 + 12.01 + 3 × 16.00 = 100.09 g/mol.'),
            choice('q2', '4.0 g of H₂ (2.016 g/mol) reacts with 16.0 g of O₂ (32.00 g/mol): 2H₂ + O₂ → 2H₂O. Which is the limiting reagent?', [['h2', 'H₂'], ['o2', 'O₂']], 'o2', 'H₂ could react 1.98 ÷ 2 = 0.99 times, O₂ only 0.500 ÷ 1 = 0.500 times.'),
            num('q3', 'What mass of water forms in that reaction? (H₂O 18.02 g/mol)', 18.0, { rel: 0.01 }, 'g', '0.500 mol O₂ gives 1.000 mol H₂O = 18.0 g.'),
            num('q4', 'If 15.3 g of water is actually collected, what is the percent yield?', 85.0, { abs: 0.5 }, '%', '15.3 ÷ 18.0 × 100 = 85.0 %.'),
        ],
        equilibrium: [
            choice('q1', 'If Q < K, the reaction…', [['right', 'shifts to the right, toward products'], ['left', 'shifts to the left, toward reactants'], ['none', 'is already at equilibrium']], 'right', 'The product-to-reactant ratio is too small, so more product forms until Q = K.'),
            num('q2', 'H₂ + I₂ ⇌ 2HI has Kc = 50.0. Starting from 1.00 M H₂ and 1.00 M I₂ only, what is [HI] at equilibrium?', 1.559, { rel: 0.01 }, 'M', '(2x)² / (1 − x)² = 50.0, so 2x / (1 − x) = 7.071 and x = 0.780; [HI] = 2x = 1.56 M.'),
            num('q3', 'Kc for a reaction is 50.0. What is Kc for the reverse reaction?', 0.0200, { rel: 0.01 }, '', 'K(reverse) = 1 / K(forward) = 0.0200.'),
            choice('q4', 'N₂ + 3H₂ ⇌ 2NH₃ is exothermic. Raising the temperature…', [['left', 'shifts it left and decreases K'], ['right', 'shifts it right and increases K'], ['kfix', 'shifts it left but leaves K unchanged']], 'left', 'For an exothermic reaction K falls as T rises (van \'t Hoff), so less ammonia is present at equilibrium.'),
            choice('q5', 'For N₂O₄(g) ⇌ 2NO₂(g), compressing the mixture to a smaller volume shifts the equilibrium toward…', [['n2o4', 'N₂O₄ (fewer moles of gas)'], ['no2', 'NO₂ (more moles of gas)'], ['none', 'neither side']], 'n2o4', 'Higher pressure favours the side with fewer gas molecules.'),
        ],
        'gas-laws': [
            num('q1', 'What volume does 1.00 mol of an ideal gas occupy at 273.15 K and 1.00 atm?', 22.4, { abs: 0.05 }, 'L', 'V = nRT/P = 1.00 × 0.082057 × 273.15 / 1.00 = 22.41 L.'),
            num('q2', '2.0 L of gas at 1.0 atm is compressed at constant temperature to 0.50 L. What is the new pressure?', 4.0, { rel: 0.01 }, 'atm', 'Boyle: P₁V₁ = P₂V₂, so P₂ = 1.0 × 2.0 / 0.50 = 4.0 atm.'),
            num('q3', '3.00 L of gas at 300 K is heated to 400 K at constant pressure. What is the new volume?', 4.00, { rel: 0.01 }, 'L', 'Charles: V/T is constant, so V₂ = 3.00 × 400 / 300 = 4.00 L.'),
            num('q4', 'How many moles of gas are in 10.0 L at 2.00 atm and 300 K? (R = 0.08206 L atm mol⁻¹ K⁻¹)', 0.812, { rel: 0.01 }, 'mol', 'n = PV/RT = 2.00 × 10.0 / (0.08206 × 300) = 0.812 mol.'),
            choice('q5', 'A real gas deviates most from ideal behaviour at…', [['hplt', 'high pressure and low temperature'], ['lpht', 'low pressure and high temperature'], ['always', 'all conditions equally']], 'hplt', 'Molecules are close together and slow, so their own volume (b) and attractions (a) matter.'),
        ],
        kinetics: [
            num('q1', 'A first-order reaction has k = 0.0230 s⁻¹. What is its half-life?', 30.1, { rel: 0.01 }, 's', 't½ = ln 2 / k = 0.693 / 0.0230 = 30.1 s, independent of concentration.'),
            choice('q2', 'For a second-order reaction in A, which plot is a straight line?', [['a', '[A] against t'], ['ln', 'ln[A] against t'], ['inv', '1/[A] against t']], 'inv', '1/[A] = 1/[A]₀ + kt.'),
            num('q3', 'What fraction of a first-order reactant is left after three half-lives? (as a decimal)', 0.125, { abs: 0.001 }, '', '(1/2)³ = 0.125.'),
            choice('q4', 'What are the units of k for a second-order reaction?', [['s', 's⁻¹'], ['ms', 'M⁻¹ s⁻¹'], ['m', 'M s⁻¹']], 'ms', 'rate (M s⁻¹) = k[A]² (M²), so k is in M⁻¹ s⁻¹.'),
            num('q5', 'Doubling [A] makes the initial rate four times faster. What is the order in A?', 2, { abs: 0 }, '', '2ⁿ = 4, so n = 2.'),
        ],
        calorimetry: [
            num('q1', 'How much heat warms 100.0 g of water by 5.00 °C? (c = 4.184 J g⁻¹ °C⁻¹)', 2092, { rel: 0.01 }, 'J', 'q = mcΔT = 100.0 × 4.184 × 5.00 = 2092 J.'),
            num('q2', '50.0 mL of 1.00 M HCl and 50.0 mL of 1.00 M NaOH are mixed in a coffee-cup calorimeter; the temperature rises by 6.70 °C. Treat the solution as 100 g of water. What is ΔH of neutralisation?', -56.1, { rel: 0.02 }, 'kJ/mol', 'q = 100 × 4.184 × 6.70 = 2803 J for 0.0500 mol water formed, so ΔH = −2.803 kJ / 0.0500 mol = −56.1 kJ/mol (negative: exothermic).'),
            num('q3', '50.0 g of metal at 100.0 °C is dropped into 100.0 g of water at 20.0 °C; the final temperature is 23.6 °C. What is the metal\'s specific heat?', 0.394, { rel: 0.02 }, 'J g⁻¹ °C⁻¹', 'Heat gained by the water, 100.0 × 4.184 × 3.6 = 1506 J, equals heat lost by the metal: c = 1506 / (50.0 × 76.4) = 0.394 J g⁻¹ °C⁻¹.'),
            choice('q4', 'An exothermic reaction runs in a coffee-cup calorimeter. Which is true?', [['up', 'The solution warms up and q(reaction) is negative'], ['down', 'The solution cools down and q(reaction) is negative'], ['pos', 'The solution warms up and q(reaction) is positive']], 'up', 'Heat released by the reaction (q < 0) is absorbed by the solution, so its temperature rises.'),
            num('q5', 'A bomb calorimeter has C_cal = 10.0 kJ/°C. Burning a sample raises its temperature by 2.50 °C. How much heat did the sample release?', 25.0, { rel: 0.01 }, 'kJ', 'q = C_cal ΔT = 10.0 × 2.50 = 25.0 kJ.'),
        ],
        solubility: [
            num('q1', 'Ksp(AgCl) = 1.8 × 10⁻¹⁰. What is the molar solubility of AgCl in pure water?', 1.34e-5, { rel: 0.02 }, 'mol/L', 's² = Ksp, so s = √(1.8 × 10⁻¹⁰) = 1.34 × 10⁻⁵ M.'),
            num('q2', 'Ksp(CaF₂) = 3.9 × 10⁻¹¹. What is its molar solubility in pure water?', 2.14e-4, { rel: 0.02 }, 'mol/L', 'Ksp = s(2s)² = 4s³, so s = (3.9 × 10⁻¹¹ / 4)^(1/3) = 2.14 × 10⁻⁴ M.'),
            num('q3', 'What is the molar solubility of AgCl (Ksp = 1.8 × 10⁻¹⁰) in 0.10 M NaCl?', 1.8e-9, { rel: 0.03 }, 'mol/L', 'Common ion: s(0.10 + s) = Ksp, and s is tiny, so s = 1.8 × 10⁻¹⁰ / 0.10 = 1.8 × 10⁻⁹ M.'),
            choice('q4', 'Two solutions are mixed and the ion product Q is larger than Ksp. What happens?', [['ppt', 'A precipitate forms until Q = Ksp'], ['dis', 'More solid dissolves'], ['none', 'Nothing; the solution is unsaturated']], 'ppt', 'Q > Ksp means the solution is supersaturated.'),
        ],
        phases: [
            choice('q1', 'What is true at the triple point?', [['three', 'Solid, liquid and gas coexist in equilibrium'], ['crit', 'Liquid and gas become indistinguishable'], ['boil', 'The liquid boils at 1 atm']], 'three', 'The triple point is the single (T, P) where all three phases are in equilibrium.'),
            choice('q2', 'Why does dry ice (solid CO₂) sublime rather than melt at 1 atm?', [['tp', 'Its triple-point pressure (5.11 atm) is above 1 atm, so liquid CO₂ is not stable at 1 atm'], ['light', 'CO₂ molecules are too light to form a liquid'], ['ionic', 'CO₂ is an ionic solid']], 'tp', 'Below the triple-point pressure, heating takes the solid straight to the gas.'),
            num('q3', 'Water boils at 100.0 °C at 1.000 atm and ΔHvap = 40.7 kJ/mol. Use the Clausius–Clapeyron equation to estimate its vapour pressure at 90.0 °C.', 0.697, { rel: 0.02 }, 'atm', 'ln(P₂/P₁) = −(ΔHvap/R)(1/T₂ − 1/T₁) = −(40 700 / 8.314)(1/363.15 − 1/373.15) = −0.361, so P₂ = 0.697 atm (measured: 0.692 atm).'),
            choice('q4', 'Why does the solid–liquid line of water slope backwards (negative slope)?', [['dense', 'Ice is less dense than liquid water'], ['hbond', 'Water has no hydrogen bonds in the solid'], ['heat', 'Melting releases heat']], 'dense', 'Clapeyron: dP/dT = ΔH/(TΔV), and ΔV of melting is negative for water.'),
            choice('q5', 'A liquid with stronger intermolecular forces has…', [['high', 'a lower vapour pressure and a higher boiling point'], ['low', 'a higher vapour pressure and a lower boiling point'], ['same', 'the same vapour pressure']], 'high', 'Fewer molecules have enough energy to escape, so a higher temperature is needed to reach 1 atm.'),
        ],
        'mo-diagram': [
            num('q1', 'What is the bond order of O₂?', 2, { abs: 0 }, '', '8 bonding and 4 antibonding valence electrons: ½(8 − 4) = 2.'),
            num('q2', 'How many unpaired electrons does O₂ have?', 2, { abs: 0 }, '', 'Hund\'s rule puts one electron in each degenerate π*2p orbital, so O₂ is paramagnetic.'),
            num('q3', 'What is the bond order of N₂⁺?', 2.5, { abs: 0.01 }, '', 'N₂ has bond order 3; removing a bonding (σ2p) electron gives ½(7 − 2) = 2.5.'),
            choice('q4', 'Which species is diamagnetic?', [['o2', 'O₂'], ['b2', 'B₂'], ['n2', 'N₂'], ['no', 'NO']], 'n2', 'All of N₂\'s electrons are paired; B₂ and O₂ have two unpaired electrons and NO has one.'),
            choice('q5', 'Removing one electron from O₂ to make O₂⁺ makes the bond…', [['stronger', 'stronger and shorter (bond order 2.5)'], ['weaker', 'weaker and longer (bond order 1.5)'], ['same', 'unchanged']], 'stronger', 'The electron comes from an antibonding π* orbital, so the bond order rises.'),
        ],
        nuclear: [
            num('q1', 'Carbon-14 has t½ = 5730 years. A sample has 25.0 % of its original ¹⁴C. How old is it?', 11460, { rel: 0.01 }, 'years', '25 % = (1/2)², so two half-lives: 2 × 5730 = 11 460 years.'),
            num('q2', 'Iodine-131 has t½ = 8.02 days. What is its decay constant λ?', 0.0864, { rel: 0.02 }, 'day⁻¹', 'λ = ln 2 / t½ = 0.693 / 8.02 d = 0.0864 d⁻¹.'),
            choice('q3', 'Uranium-238 undergoes alpha decay. What nuclide forms?', [['th', 'Thorium-234'], ['pa', 'Protactinium-238'], ['ra', 'Radium-234'], ['u', 'Uranium-234']], 'th', '²³⁸₉₂U → ²³⁴₉₀Th + ⁴₂He: A falls by 4 and Z by 2.'),
            choice('q4', 'In beta-minus decay…', [['np', 'a neutron becomes a proton: Z rises by 1 and A is unchanged'], ['pn', 'a proton becomes a neutron: Z falls by 1'], ['alpha', 'A falls by 4']], 'np', 'n → p + e⁻ + ν̄ₑ.'),
            num('q5', 'After 4 half-lives, what percentage of the original radioactive nuclei remains?', 6.25, { abs: 0.05 }, '%', '(1/2)⁴ = 1/16 = 6.25 %.'),
        ],
    };

    const page = location.pathname.split('/').pop().replace(/\.html$/, '');
    // Loaded statically on some pages and on demand (by chemverse.js) on others: run once.
    if (window.ChemModelSources) return;
    window.ChemModelSources = { models, quizzes, page };

    const model = models[page];
    if (model && !document.querySelector('.model-panel-tool[data-model-sources]')) {
        const panel = document.createElement('details');
        panel.className = 'model-panel model-panel-tool';
        panel.dataset.modelSources = page;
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
        else if (page === 'viewer' && document.querySelector('#atom-controls')) document.querySelector('#atom-controls').append(panel);
        else if (document.currentScript && document.currentScript.parentNode === document.body) document.currentScript.before(panel);
        else (document.querySelector('main') || document.body).append(panel);
    }

    // ── "Check your understanding" quiz, appended to the page's Model panel ──
    function quizPanel() {
        return document.querySelector('.model-panel-tool[data-model-sources]') ||
            document.querySelector('#model, #model-details') ||
            document.querySelector('.model-panel-tool, details.model-panel');
    }
    function loadEngine() {
        const cv = window.ChemVerse;
        if (cv && cv.loadStyle) cv.loadStyle('investigate.css');
        if (window.ChemInvestigate) return Promise.resolve(window.ChemInvestigate);
        if (cv && cv.loadScript) return cv.loadScript('investigate.js').then(() => window.ChemInvestigate);
        return Promise.reject(new Error('investigate.js not loaded'));
    }
    function mountQuiz() {
        const items = quizzes[page];
        const panel = quizPanel();
        if (!items || !panel || panel.querySelector('.ms-quiz')) return;
        const box = document.createElement('div');
        box.className = 'ms-quiz';
        box.id = 'cv-quiz';
        panel.append(box);
        loadEngine().then(CI => {
            if (!CI || typeof CI.quiz !== 'function') throw new Error('quiz renderer missing');
            CI.quiz(box, items, {
                id: 'quiz/' + page,
                title: 'Check your understanding',
                intro: 'Answer from the model above. Pass with 60 % or more; your best result is saved on this device.',
            });
            document.dispatchEvent(new CustomEvent('chemverse:quiz-ready', { detail: { page } }));
        }).catch(err => { console.warn('[model-sources] quiz', err); box.remove(); });
    }
    // Wait for every static script, so a page that loads investigate.js itself is not
    // given a second copy.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountQuiz);
    else mountQuiz();
})();

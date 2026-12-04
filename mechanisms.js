// ChemVerse — Reaction Mechanism Animator
// Step player, reaction-coordinate energy profiles, stereochemical outcomes
// and an SN1/SN2/E1/E2 pathway predictor.
(function () {
    'use strict';
    const CV = window.ChemVerse;
    const ICON_PLAY = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M5 3v10l8-5z"/></svg>';
    const ICON_PAUSE = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.5 3h2.5v10H4.5zM9 3h2.5v10H9z"/></svg>';

    // Atom colour roles → palette tokens (fill/stroke) and text-safe tokens (labels).
    const ROLE_FILL = { red: 'data-red', orange: 'data-orange', amber: 'data-amber', green: 'data-green', blue: 'data-blue', carbon: 'muted', hydrogen: 'muted-strong' };
    const ROLE_TEXT = { red: 'text-red', orange: 'text-orange', amber: 'text-amber', green: 'text-green', blue: 'text-blue', carbon: 'muted-strong', hydrogen: 'muted-strong' };
    const pal = name => CV.palette.get(name);

    // ─── Mechanism Database ───
    const MECHANISMS = [
        {
            name: 'SN2', type: 'Substitution', badge: 'substitution',
            summary: 'One-step backside substitution at a stereogenic carbon. Hydroxide converts 2-bromobutane to butan-2-ol with inversion.',
            concepts: ['Backside attack', 'Walden inversion', 'Concerted (one step)', 'Rate = k[substrate][Nu⁻]'],
            steps: makeSN2Steps()
        },
        {
            name: 'SN1', type: 'Substitution', badge: 'substitution',
            summary: 'Water substitutes for bromide in tert-butyl bromide through a planar carbocation. The product is achiral.',
            concepts: ['Carbocation intermediate', 'Rate = k[substrate]', 'Attack on either face', 'Favored by 3° substrates'],
            steps: makeSN1Steps()
        },
        {
            name: 'E2', type: 'Elimination', badge: 'elimination',
            summary: 'Bimolecular elimination. One-step concerted mechanism that generally favors anti-periplanar geometry.',
            concepts: ['Anti-periplanar geometry', 'Concerted', 'Rate = k[substrate][base]', 'Strong base required', 'Zaitsev\'s rule'],
            steps: [
                {
                    title: 'Base Approaches β-H', desc: 'A strong base (OH⁻) approaches the β-hydrogen. The C-H, C=C, and C-LG bonds all change simultaneously.',
                    atoms: [{ x: 100, y: 200, label: 'OH⁻', color: 'red', r: 16 }, { x: 300, y: 175, label: 'Hβ', color: 'hydrogen', r: 10 }, { x: 400, y: 225, label: 'Cβ', color: 'carbon', r: 14 }, { x: 550, y: 225, label: 'Cα', color: 'carbon', r: 14 }, { x: 700, y: 225, label: 'Br', color: 'orange', r: 16 }, { x: 400, y: 310, label: 'H', color: 'hydrogen', r: 10 }, { x: 550, y: 310, label: 'H', color: 'hydrogen', r: 10 }],
                    bonds: [[1, 2, 1], [2, 3, 1], [3, 4, 1], [2, 5, 1], [3, 6, 1]], arrows: [{ from: [0], to: [1], color: 'red', label: 'O lone pair' },
                        { from: [1, 2], to: [2, 3], color: 'blue', label: 'C=C forms' },
                        { from: [3, 4], to: [4], color: 'orange', label: 'C–Br electrons' }]
                },
                {
                    title: 'Concerted Transition State', desc: 'All bond changes occur simultaneously: C-H breaking, C=C forming, C-Br breaking. Anti-periplanar geometry is generally favored.',
                    atoms: [{ x: 150, y: 200, label: 'HO-H', color: 'red', r: 18 }, { x: 400, y: 225, label: 'C‡', color: 'amber', r: 16 }, { x: 550, y: 225, label: 'C‡', color: 'amber', r: 16 }, { x: 700, y: 225, label: 'Br', color: 'orange', r: 16 }, { x: 400, y: 310, label: 'H', color: 'hydrogen', r: 10 }, { x: 550, y: 310, label: 'H', color: 'hydrogen', r: 10 }],
                    bonds: [[1, 2, 1.5], [2, 3, 0.5], [1, 4, 1], [2, 5, 1]], arrows: [], highlight: true
                },
                {
                    title: 'Alkene Product', desc: 'The base takes the β-hydrogen and bromide departs as the Cα=Cβ bond forms. When several alkenes are possible, the more substituted alkene often predominates.',
                    atoms: [{ x: 100, y: 200, label: 'H₂O', color: 'blue', r: 14 }, { x: 400, y: 225, label: 'C', color: 'carbon', r: 14 }, { x: 550, y: 225, label: 'C', color: 'carbon', r: 14 }, { x: 750, y: 225, label: 'Br⁻', color: 'orange', r: 18 }, { x: 400, y: 310, label: 'H', color: 'hydrogen', r: 10 }, { x: 550, y: 310, label: 'H', color: 'hydrogen', r: 10 }],
                    bonds: [[1, 2, 2], [1, 4, 1], [2, 5, 1]], arrows: []
                }
            ]
        },
        {
            name: 'E1', type: 'Elimination', badge: 'elimination',
            summary: 'Unimolecular elimination. Two-step mechanism via carbocation, then base removes β-H to form alkene.',
            concepts: ['Carbocation intermediate', 'Rate = k[substrate]', 'Zaitsev product', 'Weak base sufficient', 'Two steps'],
            steps: [
                {
                    title: 'Ionization', desc: 'The leaving group departs, forming a carbocation intermediate (same as SN1 first step).',
                    atoms: [{ x: 400, y: 225, label: 'C', color: 'carbon', r: 16 }, { x: 600, y: 225, label: 'Br', color: 'orange', r: 16 }, { x: 300, y: 175, label: 'Hβ', color: 'hydrogen', r: 10 }, { x: 300, y: 225, label: 'Cβ', color: 'carbon', r: 14 }, { x: 400, y: 310, label: 'CH₃', color: 'green', r: 14 }],
                    bonds: [[0, 1, 1], [3, 0, 1], [3, 2, 1], [0, 4, 1]], arrows: [{ from: [0, 1], to: [1], color: 'orange', label: 'C–Br electrons' }]
                },
                {
                    title: 'Carbocation', desc: 'Planar sp² carbocation formed. A weak base can now remove a β-hydrogen.',
                    atoms: [{ x: 400, y: 225, label: 'C⁺', color: 'amber', r: 20 }, { x: 700, y: 225, label: 'Br⁻', color: 'orange', r: 18 }, { x: 280, y: 175, label: 'Hβ', color: 'hydrogen', r: 10 }, { x: 300, y: 225, label: 'Cβ', color: 'carbon', r: 14 }, { x: 400, y: 310, label: 'CH₃', color: 'green', r: 14 }],
                    bonds: [[3, 0, 1], [3, 2, 1], [0, 4, 1]], arrows: [], highlight: true
                },
                {
                    title: 'Deprotonation', desc: 'A base removes the β-hydrogen. Electron pair forms the C=C double bond.',
                    atoms: [{ x: 400, y: 225, label: 'C', color: 'carbon', r: 14 }, { x: 700, y: 225, label: 'Br⁻', color: 'orange', r: 18 }, { x: 120, y: 175, label: 'B-Hβ', color: 'blue', r: 16 }, { x: 300, y: 225, label: 'C', color: 'carbon', r: 14 }, { x: 400, y: 310, label: 'CH₃', color: 'green', r: 14 }],
                    bonds: [[3, 0, 2], [0, 4, 1]], arrows: []
                }
            ]
        },
        {
            name: 'Electrophilic Addition', type: 'Addition', badge: 'addition',
            summary: 'Addition of HBr to an alkene. Two steps: protonation forms carbocation, then bromide attacks.',
            concepts: ['Markovnikov\'s rule', 'Carbocation intermediate', 'Regioselectivity', 'Stepwise addition'],
            steps: [
                {
                    title: 'Alkene + HBr', desc: 'The π electrons of the alkene attack the electrophilic H of HBr.',
                    atoms: [{ x: 300, y: 225, label: 'C', color: 'carbon', r: 14 }, { x: 450, y: 225, label: 'C', color: 'carbon', r: 14 }, { x: 600, y: 200, label: 'H', color: 'hydrogen', r: 10 }, { x: 700, y: 200, label: 'Br', color: 'orange', r: 16 }, { x: 300, y: 310, label: 'H', color: 'hydrogen', r: 10 }, { x: 450, y: 115, label: 'CH₃', color: 'green', r: 14 }, { x: 450, y: 310, label: 'H', color: 'hydrogen', r: 10 }],
                    bonds: [[0, 1, 2], [2, 3, 1], [0, 4, 1], [1, 5, 1], [1, 6, 1]], arrows: [{ from: [0, 1], to: [2], color: 'blue', label: 'π attack on H' }, { from: [2, 3], to: [3], color: 'orange', label: 'H–Br electrons' }]
                },
                {
                    title: 'Carbocation + Br⁻', desc: 'Protonation follows Markovnikov\'s rule — H adds to the less substituted carbon, giving the more stable carbocation.',
                    atoms: [{ x: 300, y: 225, label: 'C', color: 'carbon', r: 14 }, { x: 450, y: 225, label: 'C⁺', color: 'amber', r: 18 }, { x: 700, y: 200, label: 'Br⁻', color: 'orange', r: 18 }, { x: 300, y: 310, label: 'H', color: 'hydrogen', r: 10 }, { x: 450, y: 115, label: 'CH₃', color: 'green', r: 14 }, { x: 450, y: 310, label: 'H', color: 'hydrogen', r: 10 }, { x: 260, y: 145, label: 'H', color: 'hydrogen', r: 10 }],
                    bonds: [[0, 1, 1], [0, 3, 1], [1, 4, 1], [1, 5, 1], [0, 6, 1]], arrows: [{ from: [2], to: [1], color: 'orange', label: 'Br⁻ attacks C⁺' }], highlight: true
                },
                {
                    title: 'Product', desc: 'Bromide adds to the carbocation. The Markovnikov product is formed (Br on more substituted carbon).',
                    atoms: [{ x: 300, y: 225, label: 'C', color: 'carbon', r: 14 }, { x: 450, y: 225, label: 'C', color: 'carbon', r: 14 }, { x: 550, y: 225, label: 'Br', color: 'orange', r: 16 }, { x: 300, y: 310, label: 'H', color: 'hydrogen', r: 10 }, { x: 450, y: 115, label: 'CH₃', color: 'green', r: 14 }, { x: 450, y: 310, label: 'H', color: 'hydrogen', r: 10 }, { x: 260, y: 145, label: 'H', color: 'hydrogen', r: 10 }],
                    bonds: [[0, 1, 1], [1, 2, 1], [0, 3, 1], [1, 4, 1], [1, 5, 1], [0, 6, 1]], arrows: []
                }
            ]
        },
        {
            name: 'Esterification', type: 'Acyl Substitution', badge: 'acyl',
            summary: 'Fischer esterification: acid-catalyzed reaction of a carboxylic acid with an alcohol to form an ester + water.',
            concepts: ['Acid catalysis', 'Tetrahedral intermediate', 'Nucleophilic acyl substitution', 'Equilibrium reaction', 'Le Chatelier'],
            steps: makeEsterificationSteps()
        }
    ];
    function atom(label, x, y, color = 'carbon', r = 16) {
        return { label, x, y, color, r };
    }

    function makeSN2Steps() {
        const center = atom('C', 430, 225);
        const bromine = atom('Br', 615, 225, 'orange');
        const hydroxide = atom('HO⁻', 230, 225, 'red');
        const methyl = atom('CH₃', 430, 115);
        const ethyl = atom('Et', 505, 315);
        const hydrogen = atom('H', 365, 315);
        const skeleton = [[0, 3, 1], [0, 4, 1, 'wedge'], [0, 5, 1, 'dash']];
        return [
            {
                title: 'Backside attack',
                desc: 'Hydroxide attacks opposite bromine. Solid and dashed wedges show bonds toward and away from you. Et means ethyl.',
                atoms: [center, bromine, hydroxide, methyl, ethyl, hydrogen],
                bonds: [[0, 1, 1], ...skeleton],
                arrows: [
                    { from: [2], to: [0], color: 'red', label: 'O lone pair' },
                    { from: [0, 1], to: [1], color: 'orange', label: 'C–Br electrons' }
                ]
            },
            {
                title: 'Transition state',
                desc: 'The C–O bond forms as the C–Br bond breaks. The three other substituents approach a plane at the transition state.',
                atoms: [atom('C‡', 430, 225), bromine, atom('HO', 230, 225, 'red'), methyl, ethyl, hydrogen],
                bonds: [[0, 1, 0.5], [0, 2, 0.5], [0, 3, 1], [0, 4, 1], [0, 5, 1]],
                arrows: [], highlight: true
            },
            {
                title: 'Inverted product',
                desc: 'Butan-2-ol has the inverted configuration. Compare the solid and dashed wedges while OH occupies the side opposite the departing Br.',
                atoms: [center, atom('Br⁻', 700, 225, 'orange'), atom('HO', 230, 225, 'red'), methyl, ethyl, hydrogen],
                bonds: [[0, 2, 1], ...skeleton],
                arrows: []
            }
        ];
    }

    function makeSN1Steps() {
        const center = atom('C', 420, 225);
        const bromine = atom('Br', 620, 225, 'orange');
        const methyls = [atom('CH₃', 370, 125), atom('CH₃', 370, 325), atom('CH₃', 500, 320)];
        const groups = [[0, 2, 1], [0, 3, 1], [0, 4, 1]];
        const bromide = atom('Br⁻', 700, 225, 'orange');
        return [
            {
                title: 'Ionization', desc: 'The C–Br bond breaks heterolytically to form bromide and a planar carbocation.',
                atoms: [center, bromine, ...methyls], bonds: [[0, 1, 1], ...groups],
                arrows: [{ from: [0, 1], to: [1], color: 'orange', label: 'C–Br electrons' }]
            },
            {
                title: 'Water attacks the carbocation', desc: 'Water can attack either face. All three carbon substituents are methyl groups, so the two faces give the same product.',
                atoms: [atom('C⁺', 420, 225), bromide, ...methyls, atom('H₂O', 175, 225, 'blue')],
                bonds: groups, arrows: [{ from: [5], to: [0], color: 'blue', label: 'O lone pair' }]
            },
            {
                title: 'Deprotonation', desc: 'A second water molecule removes a proton from the oxonium ion.',
                atoms: [center, bromide, ...methyls, atom('OH⁺', 265, 225, 'red'), atom('H', 195, 195), atom('H₂O', 100, 255, 'blue')],
                bonds: [...groups, [0, 5, 1], [5, 6, 1]],
                arrows: [
                    { from: [7], to: [6], color: 'blue', label: 'O lone pair' },
                    { from: [5, 6], to: [5], color: 'red', label: 'O–H electrons' }
                ]
            },
            {
                title: 'Achiral product', desc: 'The product is tert-butanol. Hydronium and bromide remain in solution.',
                atoms: [center, bromide, ...methyls, atom('OH', 265, 225, 'red'), atom('H₃O⁺', 105, 255, 'blue')],
                bonds: [...groups, [0, 5, 1]], arrows: []
            }
        ];
    }

    function makeEsterificationSteps() {
        const carbon = atom('C', 400, 225);
        const methyl = atom('CH₃', 270, 225);
        const oxygen = (label, x, y) => atom(label, x, y, 'red', 20);
        const base = [carbon, methyl];
        const acidBonds = [[0, 1, 1], [0, 2, 2], [0, 3, 1]];
        const tetrahedral = [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]];
        const esterBonds = [[0, 1, 1], [0, 2, 2], [0, 4, 1]];
        const arrow = (from, to, label) => ({ from, to, label, color: 'blue' });
        return [
            {
                title: 'Protonate the carbonyl',
                desc: 'A proton from the acid catalyst activates the carbonyl oxygen.',
                atoms: [...base, oxygen('O', 400, 125), oxygen('OH', 510, 225), atom('H⁺', 545, 115)],
                bonds: acidBonds, arrows: [arrow([2], [4], 'O lone pair')]
            },
            {
                title: 'Methanol attacks',
                desc: 'Methanol forms a bond to the carbonyl carbon as the π electrons move onto the protonated oxygen.',
                atoms: [...base, oxygen('OH⁺', 400, 125), oxygen('OH', 510, 225), oxygen('MeOH', 400, 335)],
                bonds: acidBonds,
                arrows: [arrow([4], [0], 'O lone pair'), arrow([0, 2], [2], 'π electrons')]
            },
            {
                title: 'Tetrahedral intermediate',
                desc: 'The attacking oxygen carries the positive charge. Solvent-mediated proton transfers move the proton to the hydroxyl group that will leave. Me means methyl.',
                atoms: [...base, oxygen('OH', 400, 125), oxygen('OH', 510, 225), oxygen('OMeH⁺', 400, 335)],
                bonds: tetrahedral, arrows: []
            },
            {
                title: 'Eliminate water',
                desc: 'After proton transfer, the leaving group is bound water. The other oxygen reforms the carbonyl as water leaves.',
                atoms: [...base, oxygen('OH', 400, 125), oxygen('OH₂⁺', 510, 225), oxygen('OMe', 400, 335)],
                bonds: tetrahedral,
                arrows: [arrow([2], [0, 2], 'C=O forms'), arrow([0, 3], [3], 'C–O electrons')]
            },
            {
                title: 'Regenerate the catalyst',
                desc: 'The protonated ester transfers its proton back to solvent. The neutral product is methyl ethanoate.',
                atoms: [...base, oxygen('OH⁺', 400, 125), oxygen('H₂O', 610, 225), oxygen('OMe', 400, 335)],
                bonds: esterBonds, arrows: []
            },
            {
                title: 'Ester and water',
                desc: 'Methyl ethanoate and water are the products. The acid catalyst is available for another cycle.',
                atoms: [...base, oxygen('O', 400, 125), oxygen('H₂O', 610, 225), oxygen('OMe', 400, 335)],
                bonds: esterBonds, arrows: []
            }
        ];
    }


    // ─── Energy profiles (ΔG relative to separated reactants, kJ/mol, 25 °C) ───
    // kind: 'min' = reactants/products, 'int' = intermediate, 'ts' = transition state.
    // `at[i]` is the stationary point shown by step i; `rds` indexes the rate-determining TS.
    const P = (kind, G, label) => ({ kind, G, label });
    const PROFILES = {
        SN2: {
            conditions: 'HO⁻ + 2-bromobutane, water, 25 °C', molecularity: 2, rds: 1, rdsName: 'Concerted backside attack (single step)',
            points: [P('min', 0, 'HO⁻ + RBr'), P('ts', 100, '[HO···C···Br]⁻‡'), P('min', -75, 'ROH + Br⁻')],
            at: [0, 1, 2]
        },
        SN1: {
            conditions: 't-BuBr in water, 25 °C', molecularity: 1, rds: 1, rdsName: 'Ionisation: C–Br heterolysis',
            points: [P('min', 0, 't-BuBr'), P('ts', 82, 'TS1‡'), P('int', 60, 't-Bu⁺ + Br⁻'), P('ts', 66, 'TS2‡'),
                P('int', 20, 'oxonium ion'), P('ts', 28, 'TS3‡'), P('min', -10, 't-BuOH + H₃O⁺')],
            at: [0, 2, 4, 6]
        },
        E2: {
            conditions: 'HO⁻ + alkyl bromide, 25 °C', molecularity: 2, rds: 1, rdsName: 'Concerted anti-periplanar elimination',
            points: [P('min', 0, 'B⁻ + RBr'), P('ts', 92, '[B···H···C=C···Br]⁻‡'), P('min', -40, 'alkene + H₂O + Br⁻')],
            at: [0, 1, 2]
        },
        E1: {
            conditions: 't-BuBr in water, 25 °C', molecularity: 1, rds: 1, rdsName: 'Ionisation: C–Br heterolysis',
            points: [P('min', 0, 't-BuBr'), P('ts', 82, 'TS1‡'), P('int', 60, 't-Bu⁺ + Br⁻'), P('ts', 70, 'TS2‡'), P('min', 5, 'alkene + H₃O⁺')],
            at: [0, 2, 4]
        },
        addition: {
            conditions: 'propene + HBr, 25 °C', molecularity: 2, rds: 1, rdsName: 'Protonation of the alkene',
            points: [P('min', 0, 'alkene + HBr'), P('ts', 75, 'TS1‡'), P('int', 45, '2° cation + Br⁻'), P('ts', 50, 'TS2‡'), P('min', -45, '2-bromopropane')],
            at: [0, 2, 4]
        },
        ester: {
            conditions: 'CH₃COOH + CH₃OH, H⁺ catalyst, 25 °C', molecularity: 2, rds: 3, rdsName: 'Methanol adds to the protonated carbonyl',
            points: [P('min', 0, 'acid + MeOH'), P('ts', 12, ''), P('int', 8, 'protonated acid'), P('ts', 78, 'TS‡'),
                P('int', 45, 'tetrahedral'), P('ts', 58, ''), P('int', 50, 'C–OH₂⁺'), P('ts', 74, 'TS‡'),
                P('int', 18, 'protonated ester'), P('ts', 24, ''), P('min', -4, 'ester + H₂O')],
            at: [0, 2, 4, 6, 8, 10]
        }
    };

    // ─── Stereochemical outcomes ───
    // E2 product ratios: 2-bromo-2-methylbutane, 2-methylbut-2-ene (Zaitsev) vs 2-methylbut-1-ene (Hofmann).
    const E2_RATIOS = {
        ethoxide: { zaitsev: 69, hofmann: 31, label: 'EtO⁻ in EtOH' },
        'tert-butoxide': { zaitsev: 27.5, hofmann: 72.5, label: 't-BuO⁻ in t-BuOH' }
    };
    const STEREO = {
        SN2: {
            kind: 'inversion', title: 'Walden inversion',
            text: '(R)-2-bromobutane gives (S)-butan-2-ol. Hydroxide enters opposite bromine, so the other three groups flip like an umbrella. Every molecule inverts, so optical purity is kept.',
            bars: [['Inverted (S)-alcohol', 100, 'blue'], ['Retained (R)-alcohol', 0, 'amber']]
        },
        SN1: {
            kind: 'racemisation', title: 'Racemisation',
            text: 'The carbocation is planar, so water can add to either face. A chiral 3° halide such as (R)-3-bromo-3-methylhexane gives (R)- and (S)-3-methylhexan-3-ol in nearly equal amounts. The departing bromide briefly shields one face, so a slight excess of inversion is common. The t-butyl example here is achiral.',
            bars: [['(S) via the back face', 50, 'blue'], ['(R) via the front face', 50, 'amber']]
        },
        E2: {
            kind: 'zaitsev-hofmann', title: 'Zaitsev vs Hofmann',
            text: 'H and Br must be anti-periplanar, so E2 is stereospecific. With 2-bromo-2-methylbutane a small base removes the internal H and gives the more substituted (Zaitsev) alkene. A bulky base reaches the less hindered CH₃ hydrogens and gives the Hofmann alkene.'
        },
        E1: {
            kind: 'zaitsev', title: 'Zaitsev product',
            text: 'The proton is lost after the rate-determining step, from a free carbocation. The most substituted, most stable alkene dominates, and E isomers are favoured over Z. Base size has little effect.'
        },
        addition: {
            kind: 'markovnikov', title: 'Markovnikov, racemic',
            text: 'H adds to CH₂ to give the more stable 2° cation, so Br ends up on the more substituted carbon. 2-Bromopropane is achiral. With but-1-ene a new stereocentre forms, and bromide attacks both faces of the planar cation to give racemic (±)-2-bromobutane.'
        },
        ester: {
            kind: 'retention', title: 'Retention at the alcohol carbon',
            text: 'The alcohol’s C–O bond is never broken. ¹⁸O labelling puts the alcohol oxygen in the ester and the acid’s OH in the water. A chiral alcohol therefore keeps its configuration.'
        }
    };

    const KEYS = ['SN2', 'SN1', 'E2', 'E1', 'addition', 'ester'];
    MECHANISMS.forEach((m, i) => { m.key = KEYS[i]; m.profile = PROFILES[m.key]; m.stereo = STEREO[m.key]; });

    // ─── Physical chemistry helpers ───
    const R_GAS = 8.314462618, KB = 1.380649e-23, H_PLANCK = 6.62607015e-34;
    /** Eyring rate constant (κ = 1) for a barrier in kJ/mol. Units s⁻¹ or M⁻¹ s⁻¹ (1 M standard state). */
    function eyring(dGkJ, T = 298.15) { return KB * T / H_PLANCK * Math.exp(-dGkJ * 1000 / (R_GAS * T)); }
    /** Barrier of the RDS measured from the lowest point before it (energetic span). */
    function rdsBarrier(profile) {
        const ts = profile.points[profile.rds].G;
        const before = profile.points.slice(0, profile.rds).map(p => p.G);
        return ts - Math.min(...before);
    }
    function profileStats(profile) {
        const barrier = rdsBarrier(profile);
        const dG = profile.points[profile.points.length - 1].G - profile.points[0].G;
        return { barrier, k: eyring(barrier), dG, K: Math.exp(-dG * 1000 / (R_GAS * 298.15)) };
    }

    // ─── SN1 / SN2 / E1 / E2 predictor ───
    const SUBSTRATE_NAMES = { methyl: 'methyl', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary', allylic: 'allylic', benzylic: 'benzylic' };
    /**
     * Rank the four pathways for an alkyl halide.
     * @param {{substrate:string, reagent:string, solvent:string, temp:number}} c
     * @returns {{major:string, ranks:Object<string,string>, rate:string, reasons:string[], stereo:string}}
     */
    function predict(c) {
        const ranks = { SN1: 'none', SN2: 'none', E1: 'none', E2: 'none' };
        const reasons = [];
        const hot = c.temp >= 50, protic = c.solvent === 'protic';
        let rate = '';
        const set = (major, minor) => { ranks[major] = 'major'; (minor || []).forEach(k => { ranks[k] = 'minor'; }); };
        const heatNote = () => reasons.push(hot
            ? `At ${c.temp} °C elimination gains: it makes more particles (ΔS > 0), so −TΔS lowers its ΔG.`
            : `At ${c.temp} °C substitution competes well; heating would favour elimination (ΔS > 0).`);

        switch (c.substrate) {
            case 'methyl':
                reasons.push('Methyl has no β-hydrogen, so E1 and E2 are impossible.');
                reasons.push('CH₃⁺ is far too unstable to form, so SN1 cannot occur.');
                set('SN2');
                if (c.reagent === 'weak') { rate = 'very slow'; reasons.push('A weak nucleophile reacts only very slowly, even with an unhindered carbon.'); }
                else if (c.reagent === 'bulky') { rate = 'slow'; reasons.push('A bulky base is a poor nucleophile, but with no β-H it can only substitute (e.g. CH₃I + t-BuO⁻ gives the methyl ether).'); }
                else { rate = 'fast'; reasons.push('Backside attack on CH₃ is the least hindered SN2 there is.'); }
                break;
            case 'primary':
                reasons.push('A 1° carbocation is too unstable, so SN1 and E1 do not occur.');
                if (c.reagent === 'bulky') {
                    set('E2', ['SN2']); rate = 'moderate';
                    reasons.push('A bulky base cannot reach the backside carbon but can still remove an exposed β-H, so E2 wins.');
                } else if (c.reagent === 'weak') {
                    set('SN2'); rate = 'very slow';
                    reasons.push('Water or alcohol is too weak a nucleophile for fast SN2; the reaction is very slow.');
                } else if (c.reagent === 'strong') {
                    set('SN2', ['E2']); rate = 'fast';
                    reasons.push('The unhindered carbon makes SN2 fast. Strong bases give some E2, which grows with heat.');
                    heatNote();
                } else {
                    set('SN2'); rate = 'fast';
                    reasons.push('A good nucleophile that is a weak base gives clean SN2 at an unhindered carbon.');
                }
                break;
            case 'secondary':
                if (c.reagent === 'weak') {
                    if (hot) set('E1', ['SN1']); else set('SN1', ['E1']);
                    rate = protic ? 'slow' : 'very slow';
                    reasons.push('A weak nucleophile waits for ionisation to a 2° carbocation, so the unimolecular pathways compete.');
                    if (!protic) reasons.push('An aprotic solvent cannot hydrogen-bond the leaving bromide, so ionisation is very slow.');
                    heatNote();
                } else if (c.reagent === 'nuc') {
                    set('SN2'); rate = protic ? 'moderate' : 'fast';
                    reasons.push('A good nucleophile that is a weak base substitutes with little elimination.');
                    reasons.push(protic ? 'A protic solvent hydrogen-bonds the anion and slows SN2.' : 'A polar aprotic solvent leaves the anion “naked” and speeds SN2.');
                } else if (c.reagent === 'strong') {
                    set('E2', ['SN2']); rate = 'fast';
                    reasons.push('A strong base at a 2° carbon mostly removes a β-H: E2 is major, SN2 minor.');
                    heatNote();
                } else {
                    set('E2'); rate = 'fast';
                    reasons.push('A bulky strong base gives E2 almost exclusively, favouring the less substituted (Hofmann) alkene.');
                }
                break;
            case 'tertiary':
                reasons.push('Three alkyl groups block backside attack, so SN2 does not occur.');
                if (c.reagent === 'weak' || c.reagent === 'nuc') {
                    if (c.reagent === 'weak' && hot) set('E1', ['SN1']); else set('SN1', ['E1']);
                    rate = protic ? 'fast' : 'slow';
                    reasons.push('The 3° carbocation is stabilised by hyperconjugation, so ionisation is easy.');
                    if (protic) reasons.push('A polar protic solvent stabilises both the cation and the leaving bromide.');
                    else reasons.push('Without a protic solvent ionisation is much slower.');
                    if (c.reagent === 'weak') heatNote();
                    else reasons.push('A weakly basic nucleophile seldom removes a proton, so SN1 dominates.');
                } else if (c.reagent === 'strong') {
                    set('E2'); rate = 'fast';
                    reasons.push('A strong base removes one of nine β-hydrogens faster than ionisation can occur: E2 (Zaitsev).');
                } else {
                    set('E2'); rate = 'fast';
                    reasons.push('A bulky strong base gives E2 and the Hofmann (less substituted) alkene.');
                }
                break;
            default: { // allylic, benzylic (primary, no β-H that can be eliminated)
                const word = c.substrate === 'allylic' ? 'allylic' : 'benzylic';
                reasons.push(`The ${word} cation and the SN2 transition state are both stabilised by the adjacent π system.`);
                reasons.push(c.substrate === 'allylic'
                    ? 'The only β-H is on an sp² carbon, so elimination is not practical.'
                    : 'Benzyl bromide has no β-hydrogen, so elimination cannot occur.');
                if (c.reagent === 'weak') {
                    set('SN1', ['SN2']); rate = protic ? 'fast' : 'slow';
                    reasons.push(`A weak nucleophile in ${protic ? 'a protic' : 'an aprotic'} solvent lets the resonance-stabilised cation form: SN1.`);
                } else {
                    set('SN2'); rate = c.reagent === 'bulky' ? 'slow' : 'fast';
                    reasons.push('An unhindered 1° carbon with a good nucleophile reacts by fast SN2.');
                }
            }
        }
        const major = Object.keys(ranks).find(k => ranks[k] === 'major');
        const stereo = {
            SN2: 'SN2 inverts a stereocentre (Walden inversion).',
            SN1: 'SN1 through a planar cation racemises a stereocentre.',
            E1: 'E1 gives mainly the Zaitsev (more substituted) alkene.',
            E2: c.reagent === 'bulky' ? 'A bulky base gives mainly the Hofmann (less substituted) alkene.' : 'E2 with a small base gives mainly the Zaitsev alkene; H and Br must be anti-periplanar.'
        }[major];
        return { major, ranks, rate, reasons, stereo };
    }

    // ─── State ───
    const DEFAULTS = { m: 'SN2', step: 1, sub: 'secondary', rg: 'strong', sol: 'protic', T: 25, base: 'ethoxide' };
    const init = CV.state.read(DEFAULTS);
    let activeMech = Math.max(0, KEYS.indexOf(init.m));
    let currentStep = 0, playing = false, playTimer = 0, speed = 1;
    let anim = 1, animFrom = 0; // 0→1 transition progress; profile marker coordinate it started from
    let e2Base = E2_RATIOS[init.base] ? init.base : 'ethoxide';
    const pred = {
        substrate: SUBSTRATE_NAMES[init.sub] ? init.sub : DEFAULTS.sub,
        reagent: ['weak', 'nuc', 'strong', 'bulky'].includes(init.rg) ? init.rg : DEFAULTS.rg,
        solvent: init.sol === 'aprotic' ? 'aprotic' : 'protic',
        temp: Math.min(100, Math.max(0, init.T))
    };
    let lastPrediction = predict(pred);
    const listeners = new Set();
    const emit = name => listeners.forEach(cb => { try { cb({ name }); } catch (_) { /* host error */ } });
    const reduced = () => CV.prefs.reducedMotion();
    const $ = id => document.getElementById(id);

    // ─── Canvases ───
    const loop = CV.canvas.loop(dt => {
        if (anim < 1) anim = Math.min(1, anim + dt / 0.6);
        drawStep();
        drawProfile();
        return anim < 1;
    });
    const mechCv = CV.canvas.setup('#mech-canvas', { onResize: () => loop.invalidate() });
    const profCv = CV.canvas.setup('#profile-canvas', { touchAction: false, onResize: () => loop.invalidate() });
    const mechA11y = CV.canvas.a11y('#mech-canvas', { label: 'Mechanism animation: curved arrows on the reacting species', summaryEl: '#mech-canvas-summary' });
    const profA11y = CV.canvas.a11y('#profile-canvas', { label: 'Reaction-coordinate energy profile', summaryEl: '#profile-canvas-summary' });

    // ─── Build Mechanism List ───
    const mechList = $('mech-list');
    MECHANISMS.forEach((m, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mech-btn';
        btn.setAttribute('aria-pressed', 'false');
        const spanName = document.createElement('span');
        spanName.className = 'mech-btn-name';
        spanName.textContent = m.name;
        const spanType = document.createElement('span');
        spanType.className = 'mech-btn-type';
        spanType.textContent = `${i + 1} · ${m.steps.length} steps`;
        const spanBadge = document.createElement('span');
        spanBadge.className = `mech-btn-badge badge-${m.badge}`;
        spanBadge.textContent = m.type;
        btn.append(spanName, spanType, spanBadge);
        btn.addEventListener('click', () => selectMech(i));
        mechList.appendChild(btn);
    });

    // ─── Controls ───
    $('btn-prev').addEventListener('click', prevStep);
    $('btn-next').addEventListener('click', nextStep);
    $('btn-play').addEventListener('click', togglePlay);
    $('speed-slider').addEventListener('input', e => {
        speed = parseFloat(e.target.value);
        $('speed-label').textContent = speed + '×';
    });
    // Arrow keys on sliders adjust the slider, not the step player.
    document.querySelectorAll('input[type="range"]').forEach(el => el.addEventListener('keydown', e => e.stopPropagation()));

    CV.shortcuts.register('ArrowRight', 'Next step', nextStep);
    CV.shortcuts.register('ArrowLeft', 'Previous step', prevStep);
    CV.shortcuts.register(' ', 'Play or pause', togglePlay);
    CV.shortcuts.register('Home', 'First step', () => goStep(0));
    CV.shortcuts.register('End', 'Last step', () => goStep(MECHANISMS[activeMech].steps.length - 1));
    MECHANISMS.forEach((m, i) => CV.shortcuts.register(String(i + 1), `Show ${m.name}`, () => selectMech(i)));

    $('stereo-base').querySelectorAll('button').forEach(b => b.addEventListener('click', () => setBase(b.dataset.base)));

    function selectMech(idx, step = 0) {
        activeMech = idx; stopPlay();
        const m = MECHANISMS[idx];
        currentStep = Math.min(m.steps.length - 1, Math.max(0, step));
        animFrom = m.profile.at[currentStep];
        anim = 1;
        document.querySelectorAll('.mech-btn').forEach((b, i) => {
            b.classList.toggle('active', i === idx);
            b.setAttribute('aria-pressed', String(i === idx));
        });
        $('mech-title').textContent = m.name;
        $('mech-type').textContent = m.type;
        $('mech-summary-text').textContent = m.summary;
        const concepts = $('mech-concepts');
        concepts.replaceChildren(...m.concepts.map(c => { const t = document.createElement('div'); t.className = 'concept-tag'; t.textContent = c; return t; }));
        renderProfileReadout();
        renderStereo();
        updateStepUI();
        startTransition(false);
        emit('mechanism');
    }

    function goStep(n) {
        if (activeMech === null) return;
        const m = MECHANISMS[activeMech];
        const next = Math.min(m.steps.length - 1, Math.max(0, n));
        if (next === currentStep) return;
        animFrom = markerCoord();
        currentStep = next;
        updateStepUI();
        startTransition(true);
        emit('step');
    }
    function prevStep() { goStep(currentStep - 1); }
    function nextStep() { goStep(currentStep + 1); }

    function startTransition(animate) {
        if (animate && !reduced()) { anim = 0; loop.start(); }
        else { anim = 1; animFrom = MECHANISMS[activeMech].profile.at[currentStep]; loop.invalidate(); }
    }

    function togglePlay() {
        if (playing) { stopPlay(); return; }
        const m = MECHANISMS[activeMech];
        if (currentStep >= m.steps.length - 1) goStep(0);
        playing = true;
        const btn = $('btn-play');
        btn.innerHTML = ICON_PAUSE; btn.classList.add('playing');
        btn.setAttribute('aria-pressed', 'true'); btn.setAttribute('aria-label', 'Pause');
        scheduleTick();
    }
    function scheduleTick() {
        clearTimeout(playTimer);
        playTimer = setTimeout(() => {
            const m = MECHANISMS[activeMech];
            if (currentStep < m.steps.length - 1) { nextStep(); scheduleTick(); }
            else stopPlay();
        }, 2500 / speed);
    }
    function stopPlay() {
        playing = false; clearTimeout(playTimer);
        const btn = $('btn-play');
        btn.innerHTML = ICON_PLAY; btn.classList.remove('playing');
        btn.setAttribute('aria-pressed', 'false'); btn.setAttribute('aria-label', 'Play');
    }

    function updateStepUI() {
        const m = MECHANISMS[activeMech], s = m.steps[currentStep];
        $('step-current').textContent = currentStep + 1;
        $('step-total').textContent = m.steps.length;
        $('step-name').textContent = `Step ${currentStep + 1}: ${s.title}`;
        $('step-desc').textContent = s.desc;
        $('btn-prev').disabled = currentStep === 0;
        $('btn-next').disabled = currentStep === m.steps.length - 1;
        const pt = m.profile.points[m.profile.at[currentStep]];
        const kindWord = { min: 'reactants or products', int: 'intermediate', ts: 'transition state' }[pt.kind];
        $('profile-point').textContent = `Now at: ${pt.label || kindWord} (${kindWord}), G = ${fmtSigned(pt.G)} kJ mol⁻¹`;
        const arrows = s.arrows.map(a => a.label).join('; ');
        mechA11y.update(`${m.name}, step ${currentStep + 1} of ${m.steps.length}: ${s.title}. Species: ${s.atoms.map(a => a.label).join(', ')}.` +
            (arrows ? ` Curved arrows: ${arrows}.` : '') + (s.highlight ? ' Transition state or key intermediate.' : ''));
        profA11y.update(`${m.name} energy profile. ` + m.profile.points.map((p, i) =>
            `${p.label || (p.kind === 'ts' ? 'transition state' : 'point')} ${fmtSigned(p.G)} kJ/mol${i === m.profile.rds ? ' (rate-determining)' : ''}`).join(', ') +
            `. Current: ${pt.label || pt.kind}.`);
        CV.state.write({ m: m.key, step: currentStep + 1 }, { defaults: DEFAULTS });
    }

    const fmtSigned = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);

    function renderProfileReadout() {
        const m = MECHANISMS[activeMech], pr = m.profile, st = profileStats(pr);
        $('profile-conditions').textContent = pr.conditions;
        $('rds-name').textContent = pr.rdsName;
        $('rds-barrier').textContent = `${st.barrier} kJ mol⁻¹`;
        $('rds-k').textContent = `${CV.fmt.num(st.k, 2)} ${pr.molecularity === 1 ? 's⁻¹' : 'M⁻¹ s⁻¹'}`;
        $('profile-dg').textContent = `${fmtSigned(st.dG)} kJ mol⁻¹ (K ≈ ${CV.fmt.num(st.K, 2)})`;
    }

    function renderStereo() {
        const m = MECHANISMS[activeMech], s = m.stereo;
        $('stereo-title').textContent = s.title;
        $('stereo-text').textContent = s.text;
        const isE2 = m.key === 'E2';
        $('stereo-base').hidden = !isE2;
        let bars = s.bars;
        if (isE2) {
            const r = E2_RATIOS[e2Base];
            bars = [['2-methylbut-2-ene (Zaitsev)', r.zaitsev, 'blue'], ['2-methylbut-1-ene (Hofmann)', r.hofmann, 'amber']];
            $('stereo-base').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.base === e2Base)));
        }
        const wrap = $('stereo-bars');
        wrap.replaceChildren();
        if (!bars) return;
        const track = document.createElement('div');
        track.className = 'stereo-track';
        track.setAttribute('aria-hidden', 'true');
        const list = document.createElement('ul');
        list.className = 'stereo-legend';
        bars.forEach(([label, pct, tone]) => {
            const seg = document.createElement('span');
            seg.className = `stereo-seg tone-${tone}`;
            seg.style.width = pct + '%';
            track.append(seg);
            const li = document.createElement('li');
            li.className = `tone-${tone}`;
            const val = document.createElement('strong');
            val.textContent = `${pct}%`;
            li.append(val, ' ' + label);
            list.append(li);
        });
        wrap.append(track, list);
        if (isE2) {
            const note = document.createElement('p');
            note.className = 'stereo-note';
            note.textContent = `2-Bromo-2-methylbutane with ${E2_RATIOS[e2Base].label}.`;
            wrap.append(note);
        }
    }

    function setBase(base) {
        if (!E2_RATIOS[base]) return;
        e2Base = base;
        CV.state.write({ base }, { defaults: DEFAULTS });
        if (MECHANISMS[activeMech].key === 'E2') renderStereo();
        emit('base');
    }

    // ═══════════════════════════════════════════════
    // Canvas Drawing: mechanism
    // ═══════════════════════════════════════════════
    function drawStep() {
        if (activeMech === null) return;
        const m = MECHANISMS[activeMech], s = m.steps[currentStep];
        const ctx = mechCv.ctx, W = mechCv.width, H = mechCv.height;
        const k = W / 900;
        ctx.setTransform(mechCv.dpr, 0, 0, mechCv.dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.save();
        ctx.scale(k, k);
        const w = 900, h = 450;
        const minPx = px => Math.max(px, 9.5 / k); // keep labels legible on phones
        const sizeOf = a => Math.min(24, minPx(a.r > 14 ? 14 : 12));
        const rad = a => Math.max(a.r, sizeOf(a) * 0.95);
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, pal('card')); bg.addColorStop(1, pal('ground'));
        ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

        const amber = pal('data-amber');
        if (s.highlight) {
            ctx.fillStyle = CV.palette.alpha(amber, 0.05); ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = CV.palette.alpha(amber, 0.35); ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
            ctx.strokeRect(20, 20, w - 40, h - 40); ctx.setLineDash([]);
            const pt = m.profile.points[m.profile.at[currentStep]];
            ctx.fillStyle = pal('text-amber'); ctx.font = CV.palette.font(12, 600, 'display'); ctx.textAlign = 'right';
            ctx.fillText(pt.kind === 'ts' ? '‡ TRANSITION STATE' : 'INTERMEDIATE', w - 30, 38);
        }

        const ink = pal('ink'), bondCol = CV.palette.alpha(ink, 0.38);
        s.bonds.forEach(([a, b, order, style]) => {
            const aa = s.atoms[a], bb = s.atoms[b];
            if (style) {
                const dx = bb.x - aa.x, dy = bb.y - aa.y;
                const length = Math.hypot(dx, dy);
                const nx = -6 * dy / length, ny = 6 * dx / length;
                ctx.fillStyle = ctx.strokeStyle = pal('muted-strong');
                if (style === 'wedge') {
                    ctx.beginPath();
                    ctx.moveTo(aa.x, aa.y);
                    ctx.lineTo(bb.x + nx, bb.y + ny);
                    ctx.lineTo(bb.x - nx, bb.y - ny);
                    ctx.closePath();
                    ctx.fill();
                } else {
                    ctx.lineWidth = 1.5;
                    for (let i = 2; i < 9; i++) {
                        const t = i / 10;
                        const x = aa.x + t * dx, y = aa.y + t * dy;
                        ctx.beginPath();
                        ctx.moveTo(x - t * nx, y - t * ny);
                        ctx.lineTo(x + t * nx, y + t * ny);
                        ctx.stroke();
                    }
                }
                return;
            }
            if (order === 0.5) { ctx.setLineDash([6, 4]); ctx.strokeStyle = CV.palette.alpha(ink, 0.28); ctx.lineWidth = 2; }
            else if (order === 1.5) { ctx.setLineDash([4, 3]); ctx.strokeStyle = bondCol; ctx.lineWidth = 3; }
            else { ctx.setLineDash([]); ctx.strokeStyle = bondCol; ctx.lineWidth = 2; }
            if (order === 2) {
                const dx = bb.x - aa.x, dy = bb.y - aa.y, len = Math.sqrt(dx * dx + dy * dy);
                const nx = -dy / len * 3, ny = dx / len * 3;
                ctx.beginPath(); ctx.moveTo(aa.x + nx, aa.y + ny); ctx.lineTo(bb.x + nx, bb.y + ny); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(aa.x - nx, aa.y - ny); ctx.lineTo(bb.x - nx, bb.y - ny); ctx.stroke();
            } else {
                ctx.beginPath(); ctx.moveTo(aa.x, aa.y); ctx.lineTo(bb.x, bb.y); ctx.stroke();
            }
            ctx.setLineDash([]);
        });

        // Curved arrows, drawn tail-to-head as the step transition plays.
        const ease = 1 - Math.pow(1 - anim, 3);
        s.arrows.forEach(ar => {
            const fill = pal(ROLE_FILL[ar.color]), text = pal(ROLE_TEXT[ar.color]);
            const [source, partner] = ar.from.map(i => s.atoms[i]);
            const [target, targetPartner] = ar.to.map(i => s.atoms[i]);
            const toAtom = targetPartner ? { x: (target.x + targetPartner.x) / 2, y: (target.y + targetPartner.y) / 2, r: 0 } : { x: target.x, y: target.y, r: rad(target) };
            const fromAtom = partner ? { x: (source.x + partner.x) / 2, y: (source.y + partner.y) / 2, r: 0 } : { x: source.x, y: source.y, r: rad(source) };
            if (!partner) {
                ctx.fillStyle = fill;
                for (const offset of [-3, 3]) {
                    ctx.beginPath();
                    ctx.arc(source.x + offset, source.y - rad(source) - 3, 1.5 / Math.min(1, k * 1.6), 0, Math.PI * 2);
                    ctx.fill();
                }
            }
            const x0 = fromAtom.x, y0 = fromAtom.y - fromAtom.r, x2 = toAtom.x, y2 = toAtom.y - toAtom.r;
            const cx = (fromAtom.x + toAtom.x) / 2, cy = (fromAtom.y + toAtom.y) / 2 - 50;
            const q = (t, a, b, c) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
            ctx.strokeStyle = fill; ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.moveTo(x0, y0);
            const n = 24;
            for (let i = 1; i <= n; i++) { const t = ease * i / n; ctx.lineTo(q(t, x0, cx, x2), q(t, y0, cy, y2)); }
            ctx.stroke();
            if (ease > 0.02) {
                const t = ease, hx = q(t, x0, cx, x2), hy = q(t, y0, cy, y2);
                const tx = 2 * (1 - t) * (cx - x0) + 2 * t * (x2 - cx), ty = 2 * (1 - t) * (cy - y0) + 2 * t * (y2 - cy);
                const angle = Math.atan2(ty, tx);
                ctx.beginPath();
                ctx.moveTo(hx, hy);
                ctx.lineTo(hx - 10 * Math.cos(angle - 0.4), hy - 10 * Math.sin(angle - 0.4));
                ctx.lineTo(hx - 10 * Math.cos(angle + 0.4), hy - 10 * Math.sin(angle + 0.4));
                ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
            }
            ctx.globalAlpha = ease;
            ctx.fillStyle = text; ctx.font = CV.palette.font(minPx(13), 500); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
            ctx.fillText(ar.label, cx, cy - 8);
            ctx.globalAlpha = 1;
        });

        s.atoms.forEach(a => {
            const fill = pal(ROLE_FILL[a.color]);
            const size = sizeOf(a), r = rad(a);
            ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
            ctx.fillStyle = CV.palette.alpha(fill, 0.2); ctx.fill();
            ctx.strokeStyle = fill; ctx.lineWidth = 2; ctx.stroke();
            if (s.highlight && a.label.includes('‡')) { ctx.shadowColor = amber; ctx.shadowBlur = 12; ctx.stroke(); ctx.shadowBlur = 0; }
            ctx.fillStyle = pal(ROLE_TEXT[a.color]); ctx.font = CV.palette.font(size, 600); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(a.label, a.x, a.y);
        });

        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = ink; ctx.font = CV.palette.font(minPx(15), 600, 'display'); ctx.textAlign = 'left';
        ctx.fillText(`Step ${currentStep + 1}: ${s.title}`, 20, h - 16);
        if (k > 0.6) {
            ctx.fillStyle = pal('muted'); ctx.font = CV.palette.font(12, 400); ctx.textAlign = 'right';
            ctx.fillText(m.name + ' mechanism', w - 20, h - 16);
        }
        ctx.restore();
    }

    // ═══════════════════════════════════════════════
    // Canvas Drawing: energy profile
    // ═══════════════════════════════════════════════
    /** Smooth curve through stationary points: cosine easing keeps zero slope at every extremum. */
    function curveG(points, u) {
        const i = Math.max(0, Math.min(points.length - 2, Math.floor(u)));
        const f = Math.min(1, Math.max(0, u - i));
        const e = (1 - Math.cos(Math.PI * f)) / 2;
        return points[i].G + (points[i + 1].G - points[i].G) * e;
    }
    function markerCoord() {
        const at = MECHANISMS[activeMech].profile.at[currentStep];
        const ease = 1 - Math.pow(1 - anim, 3);
        return animFrom + (at - animFrom) * ease;
    }
    let profMap = null;

    function drawProfile() {
        const m = MECHANISMS[activeMech], pr = m.profile, pts = pr.points;
        const ctx = profCv.ctx, W = profCv.width, H = profCv.height;
        ctx.setTransform(profCv.dpr, 0, 0, profCv.dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = pal('card'); ctx.fillRect(0, 0, W, H);
        const narrow = W < 520;
        const box = { x: narrow ? 54 : 60, y: 22, w: W - (narrow ? 56 : 80), h: H - (narrow ? 58 : 66) };
        const Gs = pts.map(p => p.G);
        const lo = Math.min(...Gs), hi = Math.max(...Gs);
        const yMin = Math.floor((lo - 20) / 20) * 20, yMax = Math.ceil((hi + 25) / 20) * 20;
        const map = CV.chart.axes(ctx, box, {
            xRange: [-0.4, pts.length - 0.6], yRange: [yMin, yMax],
            ticks: { x: [], y: 5 }, xLabel: 'Reaction coordinate →', yLabel: 'G (kJ/mol)'
        });
        profMap = map;
        const accent = pal('accent'), red = pal('data-red'), amber = pal('data-amber');

        // RDS band
        const rx = map.x(pr.rds);
        ctx.fillStyle = CV.palette.alpha(red, 0.07);
        ctx.fillRect(rx - box.w / pts.length * 0.45, box.y, box.w / pts.length * 0.9, box.h);

        // Barrier arrow (energetic span)
        const st = profileStats(pr);
        const baseG = pr.points[pr.rds].G - st.barrier;
        const ax = rx + (narrow ? 14 : 22);
        ctx.strokeStyle = pal('text-red'); ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(map.x(0) - 10, map.y(baseG)); ctx.lineTo(ax + 6, map.y(baseG)); ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(ax, map.y(baseG)); ctx.lineTo(ax, map.y(pr.points[pr.rds].G) + 2); ctx.stroke();
        [[map.y(baseG), 1], [map.y(pr.points[pr.rds].G) + 2, -1]].forEach(([y, dir]) => {
            ctx.beginPath(); ctx.moveTo(ax, y); ctx.lineTo(ax - 4, y - 7 * dir); ctx.lineTo(ax + 4, y - 7 * dir); ctx.closePath();
            ctx.fillStyle = pal('text-red'); ctx.fill();
        });
        ctx.fillStyle = pal('text-red'); ctx.font = CV.palette.font(narrow ? 10 : 12, 600); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(`ΔG‡ ${st.barrier}`, ax + 6, (map.y(baseG) + map.y(pr.points[pr.rds].G)) / 2);

        // Curve
        const curve = [];
        for (let u = 0; u <= pts.length - 1 + 1e-9; u += 0.02) curve.push([u, curveG(pts, u)]);
        CV.chart.line(ctx, map, curve, { color: pal('ink'), width: 2.5, clip: false });

        // Stationary points
        pts.forEach((p, i) => {
            const x = map.x(i), y = map.y(p.G);
            const isTs = p.kind === 'ts', isRds = i === pr.rds;
            ctx.beginPath();
            if (isTs) { ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 5, y); ctx.closePath(); }
            else ctx.arc(x, y, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = isRds ? red : isTs ? amber : p.kind === 'int' ? pal('data-teal') : pal('muted-strong');
            ctx.fill();
            const showLabel = !narrow || p.kind !== 'ts' || isRds;
            if (!showLabel || !p.label) return;
            ctx.font = CV.palette.font(narrow ? 9 : 11, isRds ? 600 : 500);
            ctx.textAlign = 'center';
            ctx.fillStyle = isRds ? pal('text-red') : isTs ? pal('text-amber') : p.kind === 'int' ? pal('text-teal') : pal('muted-strong');
            const above = isTs || i === 0 || p.kind === 'int';
            ctx.textBaseline = above ? 'bottom' : 'top';
            const label = isRds ? (narrow ? 'RDS ‡' : p.label + ' RDS') : p.label;
            const half = ctx.measureText(label).width / 2;
            const lx = Math.min(W - half - 4, Math.max(box.x + half + 2, x));
            ctx.fillText(label, lx, above ? y - 9 : y + 9);
            if (!narrow) {
                ctx.font = CV.palette.font(10, 400, 'mono');
                ctx.fillStyle = pal('muted');
                ctx.fillText(fmtSigned(p.G), lx, above ? y - 22 : y + 22);
            }
        });

        // Current-step marker, animated along the curve
        const u = markerCoord();
        const mx = map.x(u), my = map.y(curveG(pts, u));
        ctx.beginPath(); ctx.arc(mx, my, 9, 0, Math.PI * 2);
        ctx.fillStyle = CV.palette.alpha(accent, 0.18); ctx.fill();
        ctx.beginPath(); ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = accent; ctx.fill();
        ctx.strokeStyle = pal('card'); ctx.lineWidth = 2; ctx.stroke();
    }

    // Click / tap the profile → nearest step.
    profCv.canvas.addEventListener('pointerdown', e => {
        if (!profMap) return;
        const p = profCv.toLocal(e);
        const u = profMap.invX(p.x);
        const at = MECHANISMS[activeMech].profile.at;
        let best = 0;
        at.forEach((a, i) => { if (Math.abs(a - u) < Math.abs(at[best] - u)) best = i; });
        goStep(best);
    });

    // ─── Predictor UI ───
    const predEls = { substrate: $('pred-substrate'), reagent: $('pred-reagent'), solvent: $('pred-solvent'), temp: $('pred-temp') };
    predEls.substrate.value = pred.substrate;
    predEls.reagent.value = pred.reagent;
    predEls.solvent.value = pred.solvent;
    predEls.temp.value = pred.temp;
    Object.entries(predEls).forEach(([k, el]) => el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
        pred[k] = k === 'temp' ? Number(el.value) : el.value;
        renderPrediction();
        emit(k);
    }));
    $('pred-show').addEventListener('click', () => {
        const i = KEYS.indexOf(lastPrediction.major);
        if (lastPrediction.major === 'E2') setBase(pred.reagent === 'bulky' ? 'tert-butoxide' : 'ethoxide');
        selectMech(i);
        $('main-content').scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
    });

    function renderPrediction() {
        const r = predict(pred);
        lastPrediction = r;
        $('pred-temp-out').textContent = `${pred.temp} °C`;
        $('pred-major').textContent = r.major;
        $('pred-rate').textContent = r.rate ? `(${r.rate})` : '';
        const ranks = $('pred-ranks');
        ranks.replaceChildren(...['SN1', 'SN2', 'E1', 'E2'].map(k => {
            const li = document.createElement('li');
            li.className = `rank-${r.ranks[k]}`;
            li.dataset.path = k;
            const name = document.createElement('span');
            name.className = 'rank-name';
            name.textContent = k;
            const tag = document.createElement('span');
            tag.className = 'rank-tag';
            tag.textContent = { major: 'Major', minor: 'Minor', none: 'Not observed' }[r.ranks[k]];
            li.append(name, tag);
            return li;
        }));
        $('pred-reasons').replaceChildren(...r.reasons.map(t => { const li = document.createElement('li'); li.textContent = t; return li; }));
        $('pred-stereo').textContent = r.stereo;
        $('pred-show').textContent = `Show ${r.major} mechanism`;
        CV.state.write({ sub: pred.substrate, rg: pred.reagent, sol: pred.solvent, T: pred.temp }, { defaults: DEFAULTS });
    }

    // ─── Host adapter for guided investigations (sn1-vs-sn2) ───
    const HOST_SET = {
        mechanism: v => { const i = KEYS.findIndex(k => k.toLowerCase() === String(v).toLowerCase()); if (i >= 0) selectMech(i); },
        step: v => goStep(Math.round(Number(v)) - 1),
        substrate: v => { if (SUBSTRATE_NAMES[v]) { predEls.substrate.value = pred.substrate = v; renderPrediction(); } },
        reagent: v => { if (['weak', 'nuc', 'strong', 'bulky'].includes(v)) { predEls.reagent.value = pred.reagent = v; renderPrediction(); } },
        solvent: v => { if (v === 'protic' || v === 'aprotic') { predEls.solvent.value = pred.solvent = v; renderPrediction(); } },
        temperature: v => { const t = Math.min(100, Math.max(0, Number(v))); if (isFinite(t)) { predEls.temp.value = pred.temp = t; renderPrediction(); } },
        base: v => setBase(v)
    };
    const host = {
        connected: true,
        get(name) {
            const m = MECHANISMS[activeMech], st = profileStats(m.profile);
            switch (name) {
                case 'mechanism': return m.key;
                case 'step': return currentStep + 1;
                case 'steps': return m.steps.length;
                case 'substrate': return pred.substrate;
                case 'reagent': return pred.reagent;
                case 'solvent': return pred.solvent;
                case 'temperature': return pred.temp;
                case 'major': return lastPrediction.major;
                case 'ranks': return Object.assign({}, lastPrediction.ranks);
                case 'minor': return Object.keys(lastPrediction.ranks).filter(k => lastPrediction.ranks[k] === 'minor');
                case 'barrier': return st.barrier;
                case 'k': return st.k;
                case 'dG': return st.dG;
                case 'rdsStep': return m.profile.rdsName;
                case 'molecularity': return m.profile.molecularity;
                case 'intermediates': return m.profile.points.filter(p => p.kind === 'int').length;
                case 'transitionStates': return m.profile.points.filter(p => p.kind === 'ts').length;
                case 'stereo': return m.stereo.kind;
                case 'base': return e2Base;
                case 'zaitsev': return E2_RATIOS[e2Base].zaitsev;
                case 'hofmann': return E2_RATIOS[e2Base].hofmann;
                default: return undefined;
            }
        },
        set(name, value) { if (HOST_SET[name]) HOST_SET[name](value); },
        on(evt, cb) {
            if (evt !== 'change' || typeof cb !== 'function') return () => {};
            listeners.add(cb);
            return () => listeners.delete(cb);
        }
    };
    window.ChemVerseHost = host;
    window.Mechanisms = Object.freeze({ predict, eyring, rdsBarrier, profileStats, PROFILES, E2_RATIOS });

    function mountInvestigation() {
        if (!new URLSearchParams(location.search).has('investigation')) return;
        const start = () => {
            if (typeof window.ChemInvestigate === 'undefined') return;
            let box = document.getElementById('mech-investigation');
            if (!box) {
                box = document.createElement('div');
                box.id = 'mech-investigation';
                box.className = 'mech-investigation';
                document.querySelector('.mech-layout').before(box);
            }
            window.ChemInvestigate.fromURL({ container: box, host }).catch(err => console.warn('[mechanisms] investigation', err));
        };
        if (typeof window.ChemInvestigate !== 'undefined') { start(); return; }
        const s = document.createElement('script');
        s.src = 'investigate.js';
        s.onload = start;
        document.head.append(s);
    }

    // ─── Init ───
    selectMech(activeMech, init.step - 1);
    renderPrediction();
    mountInvestigation();
    // Autoplay the first mechanism once, unless reduced motion is on or a step/investigation was requested.
    const qs = new URLSearchParams(location.search);
    if (!reduced() && !qs.has('step') && !qs.has('investigation') && !qs.has('m')) togglePlay();

    // ─── Explain Mode Hooks ───
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#mech-canvas', 'Reaction Mechanism', 'Curved arrows show the flow of electrons.<br>• <strong>Tail:</strong> source of electrons (bond or lone pair).<br>• <strong>Head:</strong> destination (forming a bond or taking a charge).<br>A dashed frame marks a <strong>transition state (‡)</strong> or key intermediate.');
        ChemExplain.register('.mech-sidebar', 'Reaction Types', '<strong>SN2 & E2:</strong> concerted (one-step) reactions.<br><strong>SN1 & E1:</strong> stepwise, through a carbocation intermediate.<br><strong>Addition:</strong> a π bond breaks to add two groups.<br><strong>Esterification:</strong> nucleophilic acyl substitution.');
        ChemExplain.register('#profile-canvas', 'Energy profile', 'Free energy along the reaction coordinate. <strong>Peaks</strong> (◆) are transition states; <strong>valleys</strong> between peaks are intermediates that could in principle be isolated or detected.<br>The highest barrier (red band) is the <strong>rate-determining step</strong>. Its height ΔG‡ sets the rate through the Eyring equation k = (k<sub>B</sub>T/h)·e<sup>−ΔG‡/RT</sup>.');
        ChemExplain.register('#stereo-card', 'Stereochemical outcome', '<strong>SN2:</strong> backside attack inverts the stereocentre (Walden inversion).<br><strong>SN1:</strong> a planar carbocation is attacked from both faces, so the product racemises.<br><strong>E2:</strong> small bases give the Zaitsev alkene; bulky bases give the Hofmann alkene.');
        ChemExplain.register('#predictor', 'Pathway predictor', 'The standard decision tree: substrate class decides whether SN2 (unhindered) or SN1/E1 (stable cation) is possible; base strength and bulk decide substitution vs elimination; protic solvents help ionisation, aprotic solvents speed SN2; heat favours elimination because it raises ΔS.');
        ChemExplain.register('.playback-controls', 'Step player', '← and → step through the mechanism, Space plays or pauses, Home and End jump to the first and last step. Press ? for all shortcuts.');
    }
})();

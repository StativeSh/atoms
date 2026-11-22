// ChemVerse — Reaction Mechanism Animator
(function () {
    const ICON_PLAY = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M5 3v10l8-5z"/></svg>';
    const ICON_PAUSE = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.5 3h2.5v10H4.5zM9 3h2.5v10H9z"/></svg>';
    'use strict';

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
                    atoms: [{ x: 100, y: 200, label: 'OH⁻', color: '#D92D3A', r: 16 }, { x: 300, y: 175, label: 'Hβ', color: '#515154', r: 10 }, { x: 400, y: 225, label: 'Cβ', color: '#6E6E73', r: 14 }, { x: 550, y: 225, label: 'Cα', color: '#6E6E73', r: 14 }, { x: 700, y: 225, label: 'Br', color: '#C77700', r: 16 }, { x: 400, y: 310, label: 'H', color: '#515154', r: 10 }, { x: 550, y: 310, label: 'H', color: '#515154', r: 10 }],
                    bonds: [[1, 2, 1], [2, 3, 1], [3, 4, 1], [2, 5, 1], [3, 6, 1]], arrows: [{ from: [0], to: [1], color: '#D92D3A', label: 'O lone pair' },
                        { from: [1, 2], to: [2, 3], color: '#2F5BEA', label: 'C=C forms' },
                        { from: [3, 4], to: [4], color: '#C77700', label: 'C–Br electrons' }]
                },
                {
                    title: 'Concerted Transition State', desc: 'All bond changes occur simultaneously: C-H breaking, C=C forming, C-Br breaking. Anti-periplanar geometry is generally favored.',
                    atoms: [{ x: 150, y: 200, label: 'HO-H', color: '#D92D3A', r: 18 }, { x: 400, y: 225, label: 'C‡', color: '#C98A00', r: 16 }, { x: 550, y: 225, label: 'C‡', color: '#C98A00', r: 16 }, { x: 700, y: 225, label: 'Br', color: '#C77700', r: 16 }, { x: 400, y: 310, label: 'H', color: '#515154', r: 10 }, { x: 550, y: 310, label: 'H', color: '#515154', r: 10 }],
                    bonds: [[1, 2, 1.5], [2, 3, 0.5], [1, 4, 1], [2, 5, 1]], arrows: [], highlight: true
                },
                {
                    title: 'Alkene Product', desc: 'The base takes the β-hydrogen and bromide departs as the Cα=Cβ bond forms. When several alkenes are possible, the more substituted alkene often predominates.',
                    atoms: [{ x: 100, y: 200, label: 'H₂O', color: '#2F5BEA', r: 14 }, { x: 400, y: 225, label: 'C', color: '#6E6E73', r: 14 }, { x: 550, y: 225, label: 'C', color: '#6E6E73', r: 14 }, { x: 750, y: 225, label: 'Br⁻', color: '#C77700', r: 18 }, { x: 400, y: 310, label: 'H', color: '#515154', r: 10 }, { x: 550, y: 310, label: 'H', color: '#515154', r: 10 }],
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
                    atoms: [{ x: 400, y: 225, label: 'C', color: '#6E6E73', r: 16 }, { x: 600, y: 225, label: 'Br', color: '#C77700', r: 16 }, { x: 300, y: 175, label: 'Hβ', color: '#515154', r: 10 }, { x: 300, y: 225, label: 'Cβ', color: '#6E6E73', r: 14 }, { x: 400, y: 310, label: 'CH₃', color: '#22c55e', r: 14 }],
                    bonds: [[0, 1, 1], [3, 0, 1], [3, 2, 1], [0, 4, 1]], arrows: [{ from: [0, 1], to: [1], color: '#C77700', label: 'C–Br electrons' }]
                },
                {
                    title: 'Carbocation', desc: 'Planar sp² carbocation formed. A weak base can now remove a β-hydrogen.',
                    atoms: [{ x: 400, y: 225, label: 'C⁺', color: '#C98A00', r: 20 }, { x: 700, y: 225, label: 'Br⁻', color: '#C77700', r: 18 }, { x: 280, y: 175, label: 'Hβ', color: '#515154', r: 10 }, { x: 300, y: 225, label: 'Cβ', color: '#6E6E73', r: 14 }, { x: 400, y: 310, label: 'CH₃', color: '#22c55e', r: 14 }],
                    bonds: [[3, 0, 1], [3, 2, 1], [0, 4, 1]], arrows: [], highlight: true
                },
                {
                    title: 'Deprotonation', desc: 'A base removes the β-hydrogen. Electron pair forms the C=C double bond.',
                    atoms: [{ x: 400, y: 225, label: 'C', color: '#6E6E73', r: 14 }, { x: 700, y: 225, label: 'Br⁻', color: '#C77700', r: 18 }, { x: 120, y: 175, label: 'B-Hβ', color: '#2F5BEA', r: 16 }, { x: 300, y: 225, label: 'C', color: '#6E6E73', r: 14 }, { x: 400, y: 310, label: 'CH₃', color: '#22c55e', r: 14 }],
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
                    atoms: [{ x: 300, y: 225, label: 'C', color: '#6E6E73', r: 14 }, { x: 450, y: 225, label: 'C', color: '#6E6E73', r: 14 }, { x: 600, y: 200, label: 'H', color: '#515154', r: 10 }, { x: 700, y: 200, label: 'Br', color: '#C77700', r: 16 }, { x: 300, y: 310, label: 'H', color: '#515154', r: 10 }, { x: 450, y: 115, label: 'CH₃', color: '#22c55e', r: 14 }, { x: 450, y: 310, label: 'H', color: '#515154', r: 10 }],
                    bonds: [[0, 1, 2], [2, 3, 1], [0, 4, 1], [1, 5, 1], [1, 6, 1]], arrows: [{ from: [0, 1], to: [2], color: '#2F5BEA', label: 'π attack on H' }, { from: [2, 3], to: [3], color: '#C77700', label: 'H–Br electrons' }]
                },
                {
                    title: 'Carbocation + Br⁻', desc: 'Protonation follows Markovnikov\'s rule — H adds to the less substituted carbon, giving the more stable carbocation.',
                    atoms: [{ x: 300, y: 225, label: 'C', color: '#6E6E73', r: 14 }, { x: 450, y: 225, label: 'C⁺', color: '#C98A00', r: 18 }, { x: 700, y: 200, label: 'Br⁻', color: '#C77700', r: 18 }, { x: 300, y: 310, label: 'H', color: '#515154', r: 10 }, { x: 450, y: 115, label: 'CH₃', color: '#22c55e', r: 14 }, { x: 450, y: 310, label: 'H', color: '#515154', r: 10 }, { x: 260, y: 145, label: 'H', color: '#515154', r: 10 }],
                    bonds: [[0, 1, 1], [0, 3, 1], [1, 4, 1], [1, 5, 1], [0, 6, 1]], arrows: [{ from: [2], to: [1], color: '#C77700', label: 'Br⁻ attacks C⁺' }], highlight: true
                },
                {
                    title: 'Product', desc: 'Bromide adds to the carbocation. The Markovnikov product is formed (Br on more substituted carbon).',
                    atoms: [{ x: 300, y: 225, label: 'C', color: '#6E6E73', r: 14 }, { x: 450, y: 225, label: 'C', color: '#6E6E73', r: 14 }, { x: 550, y: 225, label: 'Br', color: '#C77700', r: 16 }, { x: 300, y: 310, label: 'H', color: '#515154', r: 10 }, { x: 450, y: 115, label: 'CH₃', color: '#22c55e', r: 14 }, { x: 450, y: 310, label: 'H', color: '#515154', r: 10 }, { x: 260, y: 145, label: 'H', color: '#515154', r: 10 }],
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

    function atom(label, x, y, color = '#6E6E73', r = 16) {
        return { label, x, y, color, r };
    }

    function makeSN2Steps() {
        const center = atom('C', 430, 225);
        const bromine = atom('Br', 615, 225, '#C77700');
        const hydroxide = atom('HO⁻', 230, 225, '#D92D3A');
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
                    { from: [2], to: [0], color: '#D92D3A', label: 'O lone pair' },
                    { from: [0, 1], to: [1], color: '#C77700', label: 'C–Br electrons' }
                ]
            },
            {
                title: 'Transition state',
                desc: 'The C–O bond forms as the C–Br bond breaks. The three other substituents approach a plane at the transition state.',
                atoms: [atom('C‡', 430, 225), bromine, atom('HO', 230, 225, '#D92D3A'), methyl, ethyl, hydrogen],
                bonds: [[0, 1, 0.5], [0, 2, 0.5], [0, 3, 1], [0, 4, 1], [0, 5, 1]],
                arrows: [], highlight: true
            },
            {
                title: 'Inverted product',
                desc: 'Butan-2-ol has the inverted configuration. Compare the solid and dashed wedges while OH occupies the side opposite the departing Br.',
                atoms: [center, atom('Br⁻', 700, 225, '#C77700'), atom('HO', 230, 225, '#D92D3A'), methyl, ethyl, hydrogen],
                bonds: [[0, 2, 1], ...skeleton],
                arrows: []
            }
        ];
    }

    function makeSN1Steps() {
        const center = atom('C', 420, 225);
        const bromine = atom('Br', 620, 225, '#C77700');
        const methyls = [atom('CH₃', 370, 125), atom('CH₃', 370, 325), atom('CH₃', 500, 320)];
        const groups = [[0, 2, 1], [0, 3, 1], [0, 4, 1]];
        const bromide = atom('Br⁻', 700, 225, '#C77700');
        return [
            {
                title: 'Ionization', desc: 'The C–Br bond breaks heterolytically to form bromide and a planar carbocation.',
                atoms: [center, bromine, ...methyls], bonds: [[0, 1, 1], ...groups],
                arrows: [{ from: [0, 1], to: [1], color: '#C77700', label: 'C–Br electrons' }]
            },
            {
                title: 'Water attacks the carbocation', desc: 'Water can attack either face. All three carbon substituents are methyl groups, so the two faces give the same product.',
                atoms: [atom('C⁺', 420, 225), bromide, ...methyls, atom('H₂O', 175, 225, '#2F5BEA')],
                bonds: groups, arrows: [{ from: [5], to: [0], color: '#2F5BEA', label: 'O lone pair' }]
            },
            {
                title: 'Deprotonation', desc: 'A second water molecule removes a proton from the oxonium ion.',
                atoms: [center, bromide, ...methyls, atom('OH⁺', 265, 225, '#D92D3A'), atom('H', 195, 195), atom('H₂O', 100, 255, '#2F5BEA')],
                bonds: [...groups, [0, 5, 1], [5, 6, 1]],
                arrows: [
                    { from: [7], to: [6], color: '#2F5BEA', label: 'O lone pair' },
                    { from: [5, 6], to: [5], color: '#D92D3A', label: 'O–H electrons' }
                ]
            },
            {
                title: 'Achiral product', desc: 'The product is tert-butanol. Hydronium and bromide remain in solution.',
                atoms: [center, bromide, ...methyls, atom('OH', 265, 225, '#D92D3A'), atom('H₃O⁺', 105, 255, '#2F5BEA')],
                bonds: [...groups, [0, 5, 1]], arrows: []
            }
        ];
    }

    function makeEsterificationSteps() {
        const carbon = atom('C', 400, 225);
        const methyl = atom('CH₃', 270, 225);
        const oxygen = (label, x, y) => atom(label, x, y, '#D92D3A', 20);
        const base = [carbon, methyl];
        const acidBonds = [[0, 1, 1], [0, 2, 2], [0, 3, 1]];
        const tetrahedral = [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]];
        const esterBonds = [[0, 1, 1], [0, 2, 2], [0, 4, 1]];
        const arrow = (from, to, label) => ({ from, to, label, color: '#2F5BEA' });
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

    // ─── State ───
    let activeMech = null, currentStep = 0, playing = false, playInterval = null, speed = 1, animProgress = 0;
    const canvas = document.getElementById('mech-canvas'), ctx = canvas.getContext('2d');

    // ─── Build Mechanism List ───
    const mechList = document.getElementById('mech-list');
    MECHANISMS.forEach((m, i) => {
        const btn = document.createElement('button');
        btn.className = 'mech-btn';

        const spanName = document.createElement('span');
        spanName.className = 'mech-btn-name';
        spanName.textContent = m.name;

        const spanType = document.createElement('span');
        spanType.className = 'mech-btn-type';
        spanType.textContent = m.type;

        const spanBadge = document.createElement('span');
        spanBadge.className = `mech-btn-badge badge-${m.badge}`;
        spanBadge.textContent = m.type;

        btn.appendChild(spanName);
        btn.appendChild(spanType);
        btn.appendChild(spanBadge);

        btn.addEventListener('click', () => selectMech(i));
        mechList.appendChild(btn);
    });

    // ─── Controls ───
    document.getElementById('btn-prev').addEventListener('click', prevStep);
    document.getElementById('btn-next').addEventListener('click', nextStep);
    document.getElementById('btn-play').addEventListener('click', togglePlay);
    document.getElementById('speed-slider').addEventListener('input', e => {
        speed = parseFloat(e.target.value);
        document.getElementById('speed-label').textContent = speed + '×';
    });

    function selectMech(idx) {
        activeMech = idx; currentStep = 0; stopPlay();
        const m = MECHANISMS[idx];
        document.querySelectorAll('.mech-btn').forEach((b, i) => b.classList.toggle('active', i === idx));
        document.getElementById('mech-title').textContent = m.name;
        document.getElementById('mech-type').textContent = m.type;
        document.getElementById('mech-summary-text').textContent = m.summary;
        const concepts = document.getElementById('mech-concepts');
        concepts.innerHTML = '';
        m.concepts.forEach(c => { const t = document.createElement('div'); t.className = 'concept-tag'; t.textContent = c; concepts.appendChild(t); });
        updateStepUI(); drawStep();
    }

    function prevStep() { if (activeMech === null) return; currentStep = Math.max(0, currentStep - 1); updateStepUI(); drawStep(); }
    function nextStep() { if (activeMech === null) return; const m = MECHANISMS[activeMech]; currentStep = Math.min(m.steps.length - 1, currentStep + 1); updateStepUI(); drawStep(); }

    function togglePlay() {
        if (playing) { stopPlay(); return; }
        playing = true;
        document.getElementById('btn-play').innerHTML = ICON_PAUSE; document.getElementById('btn-play').classList.add('playing');
        playInterval = setInterval(() => {
            const m = MECHANISMS[activeMech];
            if (currentStep < m.steps.length - 1) { currentStep++; updateStepUI(); drawStep(); }
            else stopPlay();
        }, 2500 / speed);
    }

    function stopPlay() {
        playing = false; clearInterval(playInterval);
        document.getElementById('btn-play').innerHTML = ICON_PLAY; document.getElementById('btn-play').classList.remove('playing');
    }

    function updateStepUI() {
        const m = MECHANISMS[activeMech], s = m.steps[currentStep];
        document.getElementById('step-current').textContent = currentStep + 1;
        document.getElementById('step-total').textContent = m.steps.length;
        document.getElementById('step-name').textContent = `Step ${currentStep + 1}: ${s.title}`;
        document.getElementById('step-desc').textContent = s.desc;
    }

    // ═══════════════════════════════════════════════
    // Canvas Drawing
    // ═══════════════════════════════════════════════
    function drawStep() {
        if (activeMech === null) return;
        const m = MECHANISMS[activeMech], s = m.steps[currentStep];
        const w = canvas.width, h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        // Background
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#FFFFFF'); bg.addColorStop(1, '#F6F6F9');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

        // Highlight glow for transition states
        if (s.highlight) {
            ctx.fillStyle = 'rgba(201, 138, 0, 0.05)'; ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = 'rgba(201, 138, 0, 0.35)'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
            ctx.strokeRect(20, 20, w - 40, h - 40); ctx.setLineDash([]);
            ctx.fillStyle = '#9A6A00'; ctx.font = '600 12px "Inter Tight", Inter, sans-serif'; ctx.textAlign = 'right';
            ctx.fillText('‡ TRANSITION STATE', w - 30, 38);
        }

        // Draw bonds
        s.bonds.forEach(([a, b, order, style]) => {
            const aa = s.atoms[a], bb = s.atoms[b];
            if (style) {
                const dx = bb.x - aa.x, dy = bb.y - aa.y;
                const length = Math.hypot(dx, dy);
                const nx = -6 * dy / length, ny = 6 * dx / length;
                ctx.fillStyle = ctx.strokeStyle = '#515154';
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
            if (order === 0.5) { ctx.setLineDash([6, 4]); ctx.strokeStyle = 'rgba(29, 29, 31, 0.28)'; ctx.lineWidth = 2; }
            else if (order === 1.5) { ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(29, 29, 31, 0.38)'; ctx.lineWidth = 3; }
            else { ctx.setLineDash([]); ctx.strokeStyle = 'rgba(29, 29, 31, 0.38)'; ctx.lineWidth = 2; }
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

        // Draw curved arrows
        s.arrows.forEach(ar => {
            const [source, partner] = ar.from.map(i => s.atoms[i]);
            const [target, targetPartner] = ar.to.map(i => s.atoms[i]);
            const toAtom = targetPartner
                ? { x: (target.x + targetPartner.x) / 2, y: (target.y + targetPartner.y) / 2, r: 0 }
                : target;
            const fromAtom = partner
                ? { x: (source.x + partner.x) / 2, y: (source.y + partner.y) / 2, r: 0 }
                : source;
            if (!partner) {
                ctx.fillStyle = ar.color;
                for (const offset of [-3, 3]) {
                    ctx.beginPath();
                    ctx.arc(source.x + offset, source.y - source.r, 1.5, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
            const midX = (fromAtom.x + toAtom.x) / 2, midY = (fromAtom.y + toAtom.y) / 2 - 50;
            ctx.strokeStyle = ar.color; ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.moveTo(fromAtom.x, fromAtom.y - fromAtom.r);
            ctx.quadraticCurveTo(midX, midY, toAtom.x, toAtom.y - toAtom.r); ctx.stroke();
            // Arrowhead
            const angle = Math.atan2(toAtom.y - toAtom.r - midY, toAtom.x - midX);
            ctx.beginPath();
            ctx.moveTo(toAtom.x, toAtom.y - toAtom.r);
            ctx.lineTo(toAtom.x - 10 * Math.cos(angle - 0.4), toAtom.y - toAtom.r - 10 * Math.sin(angle - 0.4));
            ctx.lineTo(toAtom.x - 10 * Math.cos(angle + 0.4), toAtom.y - toAtom.r - 10 * Math.sin(angle + 0.4));
            ctx.closePath(); ctx.fillStyle = ar.color; ctx.fill();
            // Label
            ctx.fillStyle = ar.color; ctx.font = '500 13px Inter, sans-serif'; ctx.textAlign = 'center';
            ctx.fillText(ar.label, midX, midY - 8);
        });

        // Draw atoms
        s.atoms.forEach(a => {
            ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
            ctx.fillStyle = a.color + '33'; ctx.fill();
            ctx.strokeStyle = a.color; ctx.lineWidth = 2; ctx.stroke();
            if (s.highlight && a.label.includes('‡')) { ctx.shadowColor = '#C98A00'; ctx.shadowBlur = 12; ctx.stroke(); ctx.shadowBlur = 0; }
            ctx.fillStyle = a.color; ctx.font = `600 ${a.r > 14 ? 14 : 12}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(a.label, a.x, a.y);
        });

        // Step label
        ctx.fillStyle = '#1D1D1F'; ctx.font = '600 15px "Inter Tight", Inter, sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(`Step ${currentStep + 1}: ${s.title}`, 20, h - 16);
        ctx.fillStyle = '#6E6E73'; ctx.font = '400 12px Inter, sans-serif'; ctx.textAlign = 'right';
        ctx.fillText(m.name + ' Mechanism', w - 20, h - 16);
    }

    // ─── Init ───
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#8A8A90'; ctx.font = '500 18px "Inter Tight", Inter, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Select a mechanism to view its animation', canvas.width / 2, canvas.height / 2);
    selectMech(0);
})();

    // ─── Explain Mode Hooks ───
    if (typeof ChemExplain !== 'undefined') {
        ChemExplain.register('#mech-canvas', 'Reaction Mechanism', 'Curved arrows show the flow of electrons.<br>• <strong>Tail:</strong> Source of electrons (bond or lone pair).<br>• <strong>Head:</strong> Destination of electrons (forming a bond or neutralizing a charge).<br>Dashed brackets indicate a high-energy <strong>Transition State (‡)</strong>.');
        ChemExplain.register('.mech-sidebar', 'Reaction Types', '<strong>SN2 & E2:</strong> Concerted (one-step) reactions.<br><strong>SN1 & E1:</strong> Stepwise reactions forming a carbocation intermediate.<br><strong>Addition:</strong> Breaking a pi bond to add groups.<br><strong>Esterification:</strong> Nucleophilic acyl substitution.');
    }

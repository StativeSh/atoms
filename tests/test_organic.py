"""Organic builder: SMILES, IUPAC namer, groups, stereo. Run: python3 tests/test_organic.py"""

import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402

# SMILES -> IUPAC name (2013 Blue Book substitutive names; textbook chain rule)
NAMES = [
    ('CC', 'ethane'),
    ('CCCC(C)C', '2-methylpentane'),
    ('CC(C)(C)C', '2,2-dimethylpropane'),
    ('CCC(CC)CCC', '3-ethylhexane'),
    ('CCCC(C(C)C)CCC', '4-(1-methylethyl)heptane'),
    ('CC(Cl)CBr', '1-bromo-2-chloropropane'),
    ('CC(Br)C(C)C', '2-bromo-3-methylbutane'),
    ('ClC(Cl)Cl', 'trichloromethane'),
    ('C=CC', 'prop-1-ene'),
    ('C/C=C/C', '(E)-but-2-ene'),
    ('C/C=C\\C', '(Z)-but-2-ene'),
    ('C#CC', 'prop-1-yne'),
    ('C=CC=C', 'buta-1,3-diene'),
    ('C=CC#C', 'but-1-en-3-yne'),
    ('CCCC=C(C)C', '2-methylhex-2-ene'),
    ('CCO', 'ethanol'),
    ('CC(O)C', 'propan-2-ol'),
    ('OCCO', 'ethane-1,2-diol'),
    ('C=CCO', 'prop-2-en-1-ol'),
    ('CCC(C)(C)O', '2-methylbutan-2-ol'),
    ('CC(=O)C', 'propan-2-one'),
    ('CC(=O)CC(C)=O', 'pentane-2,4-dione'),
    ('CC(O)CC(=O)C', '4-hydroxypentan-2-one'),
    ('CCC=O', 'propanal'),
    ('CC(=O)O', 'ethanoic acid'),
    ('CC(C)CC(=O)O', '3-methylbutanoic acid'),
    ('OC(=O)CC(=O)O', 'propanedioic acid'),
    ('CC(=O)OCC', 'ethyl ethanoate'),
    ('CCCC(=O)OC', 'methyl butanoate'),
    ('CC(N)=O', 'ethanamide'),
    ('CCC(=O)N(C)C', 'N,N-dimethylpropanamide'),
    ('CC#N', 'ethanenitrile'),
    ('CC(C)C#N', '2-methylpropanenitrile'),
    ('CCN', 'ethanamine'),
    ('CNC', 'N-methylmethanamine'),
    ('NCCN', 'ethane-1,2-diamine'),
    ('CCOCC', 'ethoxyethane'),
    ('c1ccccc1', 'benzene'),
    ('Cc1ccccc1', 'methylbenzene'),
    ('Clc1ccc(Cl)cc1', '1,4-dichlorobenzene'),
    ('Oc1ccccc1', 'phenol'),
    ('Cc1ccc(O)cc1', '4-methylphenol'),
    ('OC(=O)c1ccccc1', 'benzoic acid'),
    ('O=Cc1ccccc1', 'benzaldehyde'),
    ('Nc1ccccc1', 'aniline'),
    ('CCOC(=O)c1ccccc1', 'ethyl benzoate'),
    ('CC(=O)c1ccccc1', '1-phenylethan-1-one'),
    ('OCCc1ccccc1', '2-phenylethan-1-ol'),
    ('C1CC1', 'cyclopropane'),
    ('OC1CCCCC1', 'cyclohexanol'),
    ('O=C1CCCCC1', 'cyclohexanone'),
    ('CC1=CCCCC1', '1-methylcyclohex-1-ene'),
    ('O=C1C=CCCC1', 'cyclohex-2-en-1-one'),
    ('OC(=O)C1CCCCC1', 'cyclohexanecarboxylic acid'),
    ('CC(=O)Oc1ccccc1C(=O)O', '2-(acetyloxy)benzoic acid'),
    ('N[C@@H](C)C(=O)O', '(S)-2-aminopropanoic acid'),
    ('C[C@@H](N)C(=O)O', '(R)-2-aminopropanoic acid'),
    ('CC[C@@H](C)O', '(R)-butan-2-ol'),
    ('O=C[C@H](O)CO', '(R)-2,3-dihydroxypropanal'),
]


class OrganicTest(ChemTestCase):
    def name(self, smiles):
        return self.page.evaluate('s => OrganicChem.nameSmiles(s)', smiles)

    def load(self, smiles):
        self.page.locator('#smiles-input').fill(smiles)
        self.page.locator('#smiles-input').press('Enter')

    def test_iupac_names(self):
        self.open('organic.html')
        got = self.page.evaluate('list => list.map(s => OrganicChem.nameSmiles(s))', [s for s, _ in NAMES])
        wrong = [(s, g, e) for (s, e), g in zip(NAMES, got) if g != e]
        self.assertEqual(wrong, [])
        self.assertGreaterEqual(len(NAMES), 25)

    def test_out_of_scope_is_reported(self):
        self.open('organic.html')
        self.assertIn('Heterocycles', self.name('c1ccncc1'))
        self.assertIn('Fused', self.name('c1ccc2ccccc2c1'))

    def test_smiles_parser_and_canonical_output(self):
        self.open('organic.html')
        canon = lambda s: self.page.evaluate('s => OrganicChem.canonicalSmiles(s)', s)  # noqa: E731
        self.assertEqual(canon('OCC'), canon('C(O)C'))
        self.assertEqual(canon('CC(=O)OCC'), canon('CCOC(C)=O'))
        self.assertEqual(canon('C1=CC=CC=C1'), 'c1ccccc1')
        self.assertEqual(canon('N[C@@H](C)C(=O)O'), canon('C[C@H](N)C(=O)O'))
        for s, expected in NAMES:
            self.assertEqual(self.name(canon(s)), expected, s)
        for bad in ['C(C', 'C1CC', 'CC)', 'C[Xx]', 'c1cccc1']:
            with self.subTest(bad=bad):
                self.assertTrue(self.page.evaluate(
                    's => { try { OrganicChem.parseSmiles(s); return false; } catch (e) { return true; } }', bad))

    def test_formula_weight_and_unsaturation(self):
        self.open('organic.html')
        self.load('CC(C)Cc1ccc(cc1)C(C)C(=O)O')  # ibuprofen
        expect(self.page.locator('#mol-formula2')).to_have_text('C13H18O2')
        expect(self.page.locator('#mol-weight')).to_have_text('206.28 g/mol')
        expect(self.page.locator('#dou')).to_have_text('5')
        expect(self.page.locator('#iupac-name')).to_have_text('2-[4-(2-methylpropyl)phenyl]propanoic acid')
        self.load('C#CC=C')
        expect(self.page.locator('#dou')).to_have_text('3')
        self.load('ClC(Cl)(F)F')
        expect(self.page.locator('#mol-formula2')).to_have_text('CCl2F2')
        expect(self.page.locator('#dou')).to_have_text('0')

    def test_functional_groups(self):
        self.open('organic.html')
        fg = self.page.locator('#fg-detected')
        for smiles, label in [('CC(=O)OCC', 'Ester'), ('CC=O', 'Aldehyde'), ('CC(C)=O', 'Ketone'),
                              ('CC(N)=O', 'Amide'), ('CCOCC', 'Ether'), ('CCN', 'Amine, primary'),
                              ('CNC', 'Amine, secondary'), ('CC#N', 'Nitrile'), ('CCBr', 'Haloalkane (C–Br)'),
                              ('Clc1ccccc1', 'Aryl halide'), ('Oc1ccccc1', 'Phenol'), ('CCO', 'Alcohol')]:
            with self.subTest(smiles=smiles):
                self.load(smiles)
                expect(fg).to_contain_text(label)
        self.load('CC(=O)OCC')
        expect(fg).not_to_contain_text('Ether')
        expect(fg).not_to_contain_text('Ketone')

    def test_stereo_panel_and_cycle(self):
        self.open('organic.html?smiles=N[C@@H](C)C(=O)O')
        expect(self.page.locator('#iupac-name')).to_have_text('(S)-2-aminopropanoic acid')
        expect(self.page.locator('#stereo-out')).to_contain_text('stereocentre, S')
        # Clear and redraw configuration from the keyboard
        self.load('CC(O)CC')
        expect(self.page.locator('#stereo-out')).to_contain_text('R/S not set')
        centre = self.page.evaluate("ChemVerseHost.get('stereocentres')")
        self.assertEqual(centre, 1)
        self.page.locator('#org-canvas').focus()
        idx = self.page.evaluate("""() => { const t = document.getElementById('stereo-out').textContent;
            return Number(/Atom (\\d+)/.exec(t)[1]) - 1; }""")
        self.page.locator('#org-selected').select_option(str(idx))
        self.page.keyboard.press('r')
        first = self.page.locator('#iupac-name').inner_text()
        self.page.keyboard.press('r')
        second = self.page.locator('#iupac-name').inner_text()
        self.assertEqual({first, second}, {'(R)-butan-2-ol', '(S)-butan-2-ol'})
        self.page.keyboard.press('r')
        expect(self.page.locator('#iupac-name')).to_have_text('butan-2-ol')

    def test_ez_from_drawing_and_url_state(self):
        self.open('organic.html?smiles=C/C=C\\C')
        expect(self.page.locator('#iupac-name')).to_have_text('(Z)-but-2-ene')
        expect(self.page.locator('#smiles-out')).to_have_text('C/C=C\\C')
        self.load('CC(=O)OCC')
        expect(self.page.locator('#iupac-name')).to_have_text('ethyl ethanoate')
        self.page.wait_for_function(
            "() => new URLSearchParams(location.search).get('smiles') === document.getElementById('smiles-out').textContent")
        url = self.page.url
        self.page.goto(url)
        expect(self.page.locator('#iupac-name')).to_have_text('ethyl ethanoate')
        self.assertEqual(self.page.evaluate("ChemVerseHost.get('formula')"), 'C4H8O2')

    def test_presets_and_handoff_links(self):
        self.open('organic.html?molecule=acetone')
        expect(self.page.locator('#iupac-name')).to_have_text('propan-2-one')
        expect(self.page.locator('#open-3d')).to_have_attribute('href', 'mol3d.html?molecule=acetone')
        self.page.locator('[data-preset="benzene"]').click()
        expect(self.page.locator('#fg-detected')).to_have_text('Aromatic ring')
        expect(self.page.locator('#dou')).to_have_text('4')
        self.page.locator('[data-chain="4"]').click()
        expect(self.page.locator('#iupac-name')).to_have_text('butane')
        self.page.locator('#smiles-examples').select_option('CC(N)=O')
        expect(self.page.locator('#iupac-name')).to_have_text('ethanamide')

    def test_bad_smiles_message(self):
        self.open('organic.html')
        self.load('CC(C')
        expect(self.page.locator('#smiles-msg')).to_contain_text('Unclosed')
        expect(self.page.locator('#smiles-input')).to_have_attribute('aria-invalid', 'true')
        expect(self.page.locator('#iupac-name')).to_have_text('propane')

    def test_isomer_enumeration(self):
        self.open('organic.html')
        counts = self.page.evaluate("""list => list.map(f => OrganicChem.enumerateIsomers(f).count)""",
                                    ['C4H10', 'C5H12', 'C6H14', 'C7H16', 'C4H8', 'C3H8O', 'C4H10O', 'C2H6O'])
        self.assertEqual(counts, [2, 3, 5, 9, 5, 3, 7, 2])
        status, items = self.page.locator('#iso-status'), self.page.locator('#iso-list > li')
        field = self.page.get_by_label('Molecular formula')
        field.fill('C4H10O')
        field.press('Enter')
        expect(status).to_contain_text('7 constitutional isomers')
        expect(items).to_have_count(7)
        expect(self.page.locator('#iso-list')).to_contain_text('butan-2-ol')
        # Stereo: but-2-ene splits into E and Z
        field.fill('C4H8')
        self.page.locator('#iso-stereo').check()
        expect(status).to_contain_text('5 constitutional isomers, 6 counting stereoisomers')
        expect(self.page.locator('#iso-list')).to_contain_text('(Z)-but-2-ene')
        # Load an isomer into the builder from the keyboard
        load = self.page.get_by_role('button', name='Load (E)-but-2-ene into the builder')
        load.focus()
        self.page.keyboard.press('Enter')
        expect(self.page.locator('#iupac-name')).to_have_text('(E)-but-2-ene')
        field.fill('C4H11')
        field.press('Enter')
        expect(status).to_contain_text('hydrogen')
        expect(field).to_have_attribute('aria-invalid', 'true')

    def test_keyboard_and_mobile(self):
        mobile = self.browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
        self.addCleanup(mobile.close)
        mobile.route('https://**/*', lambda route: route.abort())
        mobile.on('pageerror', lambda error: self.errors.append(str(error)))
        mobile.goto(f'{self.base_url}/organic.html?smiles=CC(C)Cc1ccc(cc1)C(C)C(=O)O')
        self.assertLessEqual(mobile.evaluate('document.documentElement.scrollWidth'), 390)
        canvas = mobile.locator('#org-canvas')
        expect(canvas).to_have_attribute('role', 'application')
        self.assertGreaterEqual(canvas.bounding_box()['width'], 300)
        mobile.locator('#btn-clear').tap()
        canvas.tap(position={'x': 60, 'y': 60})
        canvas.tap(position={'x': 140, 'y': 60})
        expect(mobile.locator('#org-summary')).to_have_text('2 atoms, 1 bonds.')
        canvas.focus()
        mobile.keyboard.press(']')
        expect(mobile.locator('#org-summary')).to_contain_text('Selected atom 1: C')
        mobile.keyboard.press('h')
        expect(mobile.locator('#iupac-name')).to_have_text('ethane')
        mobile.keyboard.press('v')
        self.assertTrue(mobile.locator('#org-hide-h').is_checked())


if __name__ == '__main__':
    unittest.main()

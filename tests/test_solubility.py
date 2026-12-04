"""Browser tests for solubility.html (Ksp, common ion, mixing, selective precipitation)."""

import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402


class SolubilityTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.console_errors = []
        self.page.on('console', lambda m: self.console_errors.append(m.text) if m.type == 'error' else None)
        self.open('solubility.html')
        self.page.wait_for_load_state('load')

    def tearDown(self):
        self.assertEqual(self.console_errors, [])
        super().tearDown()

    def wait_url(self, fragment):
        # the page CSP forbids eval, so poll from Python instead of wait_for_function
        for _ in range(40):
            if fragment in self.page.url:
                return
            self.page.wait_for_timeout(50)
        self.fail(f'{fragment!r} not in {self.page.url}')

    def model(self, expr):
        return self.page.evaluate(f'(() => {{ const M = window.SolubilityModel; const S = id => M.SALTS.find(s => s.id === id); return {expr}; }})()')

    def test_agcl_pure_and_common_ion(self):
        s = self.model("M.molarSolubility(S('AgCl'), 0, 0)")
        self.assertAlmostEqual(s / 1.3416e-5, 1, places=3)
        s_cl = self.model("M.molarSolubility(S('AgCl'), 0, 0.10)")
        self.assertAlmostEqual(s_cl / 1.8e-9, 1, places=6)
        # common cation behaves the same for a 1:1 salt
        s_ag = self.model("M.molarSolubility(S('AgCl'), 0.10, 0)")
        self.assertAlmostEqual(s_ag / 1.8e-9, 1, places=6)

    def test_caf2_and_other_stoichiometries(self):
        s = self.model("M.molarSolubility(S('CaF2'), 0, 0)")
        self.assertAlmostEqual(s, (3.9e-11 / 4) ** (1 / 3), delta=1e-9)  # 2.14e-4 M
        self.assertAlmostEqual(s, 2.136e-4, delta=0.002e-4)
        # CaF2 in 0.010 M NaF: s (0.010 + 2s)^2 = Ksp, exact root
        s_f = self.model("M.molarSolubility(S('CaF2'), 0, 0.010)")
        self.assertAlmostEqual(s_f * (0.010 + 2 * s_f) ** 2 / 3.9e-11, 1, places=9)
        # Ca3(PO4)2: 108 s^5 = Ksp
        s3 = self.model("M.molarSolubility(S('Ca3PO42'), 0, 0)")
        self.assertAlmostEqual(108 * s3 ** 5 / 2.1e-33, 1, places=6)
        # Fe(OH)3 with 1e-3 M OH-: s ~ Ksp / 1e-9
        s4 = self.model("M.molarSolubility(S('FeOH3'), 0, 1e-3)")
        self.assertAlmostEqual(s4 / 2.8e-30, 1, places=6)

    def test_mixing_precipitate_mass(self):
        r = self.model("M.mix(S('AgCl'), 0.010, 50, 0.010, 50)")
        self.assertTrue(r['precipitate'])
        self.assertAlmostEqual(r['Q'], 2.5e-5, delta=1e-12)
        self.assertAlmostEqual(r['Aeq'] / math.sqrt(1.8e-10), 1, places=6)
        expected = (0.005 - math.sqrt(1.8e-10)) * 0.100 * 143.32
        self.assertAlmostEqual(r['mass'], expected, delta=1e-9)
        # excess chloride: equilibrium satisfies Ksp exactly
        r2 = self.model("M.mix(S('PbI2'), 0.10, 20, 0.10, 80)")
        self.assertAlmostEqual(r2['Aeq'] * r2['Beq'] ** 2 / 9.8e-9, 1, places=6)
        # unsaturated: no solid
        r3 = self.model("M.mix(S('PbCl2'), 0.001, 50, 0.001, 50)")
        self.assertFalse(r3['precipitate'])
        self.assertEqual(r3['mass'], 0)

    def test_selective_precipitation(self):
        st = self.model("M.selective('I-Cl', 0.010, 50, 0.050, 5)")
        self.assertAlmostEqual(st['frac1'], 0.5, places=6)
        self.assertLess(st['frac2'], 1e-9)
        on = self.model("M.selectiveOnset('I-Cl', 0.010, 50, 0.050)")
        self.assertAlmostEqual(on['V'], 10.0, delta=0.01)
        # at onset [I-] = KspAgI [Cl-] / KspAgCl with [Cl-] = 0.5 / 60
        self.assertAlmostEqual(on['free1'] / (8.3e-17 * (0.5 / 60) / 1.8e-10), 1, places=3)

    def test_ui_and_accessibility(self):
        page = self.page
        self.assertIn('1.34', page.locator('#s-val').inner_text())
        page.select_option('#common-select', 'an')
        page.fill('#common-conc', '0.10')
        self.assertIn('1.80', page.locator('#s-val').inner_text())
        self.assertIn('10⁻⁹', page.locator('#s-val').inner_text())
        self.wait_url('ci=an')
        self.assertIn('71.5', page.locator('#mix-mass').inner_text())
        for sel in ('#beaker-canvas', '#sel-canvas'):
            self.assertEqual(page.get_attribute(sel, 'role'), 'img')
            self.assertTrue(page.get_attribute(sel, 'aria-label'))
        self.assertIn('precipitate', page.locator('#beaker-summary').inner_text())
        self.slider('#sel-v', 15)
        self.assertIn('50.0', page.locator('#sel-f2').inner_text())
        self.wait_url('v=15')
        # every control is labelled
        unlabeled = page.evaluate("""[...document.querySelectorAll('main input, main select')]
            .filter(el => !(el.labels && el.labels.length) && !el.getAttribute('aria-label')).map(el => el.id)""")
        self.assertEqual(unlabeled, [])

    def test_state_restored_from_url_and_narrow_layout(self):
        page = self.page
        page.set_viewport_size({'width': 390, 'height': 844})
        self.open('solubility.html?salt=CaF2&ms=PbI2&pair=Br-Cl')
        page.wait_for_load_state('load')
        self.assertEqual(page.input_value('#salt-select'), 'CaF2')
        self.assertIn('2.14', page.locator('#s-val').inner_text())
        self.assertEqual(page.input_value('#sel-pair'), 'Br-Cl')
        self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'), 390)


if __name__ == '__main__':
    unittest.main()

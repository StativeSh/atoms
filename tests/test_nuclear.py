"""Nuclear decay tool. Run: python3 tests/test_nuclear.py"""

import re
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402


class NuclearTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.console_errors = []
        self.page.on('console', lambda m: m.type == 'error' and self.console_errors.append(m.text))

    def tearDown(self):
        self.assertEqual(self.console_errors, [])
        super().tearDown()

    def test_c14_activity_halves_after_5730_years(self):
        self.open('nuclear.html')
        expect(self.page.locator('#act-ratio')).to_have_text('1.000')
        self.page.locator('#dc-time').fill('5730')
        self.page.locator('#dc-time').dispatch_event('change')
        expect(self.page.locator('#act-ratio')).to_have_text('0.500')
        expect(self.page.locator('#dc-halves')).to_have_text('1 half-lives')
        simulated = int(self.page.locator('#dc-nsim').inner_text().split()[0])
        self.assertTrue(140 <= simulated <= 260, simulated)  # 200 ± ~6σ of 400 atoms
        self.page.locator('#dc-step').click()
        expect(self.page.locator('#act-ratio')).to_have_text('0.250')
        expect(self.page).to_have_url(re.compile(r'[?&]t='))

    def test_bateman_transient_equilibrium(self):
        self.open('nuclear.html')
        expect(self.page.locator('#ch-regime')).to_have_text('Transient equilibrium')
        self.slider('#ch-time', 1)
        ratio = float(self.page.locator('#ch-ratio').inner_text())
        self.assertAlmostEqual(ratio, 0.876 * 66.0 / (66.0 - 6.0), delta=0.01)
        self.page.locator('#ch-preset').select_option('ra226')
        expect(self.page.locator('#ch-regime')).to_have_text('Secular equilibrium')
        self.slider('#ch-time', 1)
        self.assertAlmostEqual(float(self.page.locator('#ch-ratio').inner_text()), 1.0, delta=0.002)

    def test_radiocarbon_age(self):
        self.open('nuclear.html')
        expect(self.page.locator('#rc-age')).to_have_text('11,460 years')
        self.page.locator('#rc-percent').fill('50')
        self.page.locator('#rc-percent').dispatch_event('input')
        expect(self.page.locator('#rc-age')).to_have_text('5,730 years')

    def test_semf_peak_near_iron_nickel(self):
        self.open('nuclear.html')
        text = self.page.locator('#be-peak').inner_text()
        m = re.search(r'A = (\d+).*B/A = ([\d.]+) MeV', text)
        self.assertIsNotNone(m, text)
        self.assertTrue(56 <= int(m.group(1)) <= 62, text)
        self.assertTrue(8.7 <= float(m.group(2)) <= 8.8, text)
        ba = float(self.page.locator('#be-ba').inner_text().split()[0])  # Fe-56
        self.assertAlmostEqual(ba, 8.79, delta=0.05)

    def test_decay_equations(self):
        self.open('nuclear.html')
        expect(self.page.locator('#eq-daughter')).to_contain_text('Th-234')
        expect(self.page.locator('#eq-change')).to_have_text('ΔA = −4, ΔZ = −2')
        self.page.locator('[data-eq="6,14,beta-"]').click()
        expect(self.page.locator('#eq-daughter')).to_contain_text('N-14')
        self.page.locator('[data-eq="9,18,beta+"]').click()
        expect(self.page.locator('#eq-daughter')).to_contain_text('O-18')
        self.page.locator('[data-eq="43,99,gamma"]').click()
        expect(self.page.locator('#eq-daughter')).to_contain_text('Tc-99')
        self.page.locator('#eq-element').select_option('1')
        self.page.locator('input[name="eq-mode"][value="alpha"]').check()
        expect(self.page.locator('#eq-note')).to_contain_text('cannot undergo')

    def test_phone_width_no_horizontal_scroll(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.open('nuclear.html')
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), 390)


if __name__ == '__main__':
    unittest.main()

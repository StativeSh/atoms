"""Electrochemistry cell builder. Run: python3 tests/test_electrochem.py"""

import math
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402

R, F = 8.314462618, 96485.33212
S = {'Zn': 41.63, 'Zn2+': -109.8, 'Cu': 33.15, 'Cu2+': -99.6}


class ElectrochemTest(ChemTestCase):
    def text(self, sel):
        return self.page.locator(sel).inner_text()

    def num(self, sel):
        return float(self.text(sel).split()[0].replace('−', '-'))

    def test_tiny_concentration_label(self):
        self.open('electrochem.html')
        self.slider('#nernst-anode-conc', -4)
        expect(self.page.locator('#nernst-anode-val')).to_have_text('1.00 × 10⁻⁴ M')
        self.slider('#nernst-anode-conc', -3)
        expect(self.page.locator('#nernst-anode-val')).to_have_text('0.00100 M')

    def test_equilibrium_constant_and_entropy(self):
        self.open('electrochem.html')  # Daniell cell
        log10k = 2 * F * 1.10 / (R * 298.15 * math.log(10))
        mant = 10 ** (log10k - math.floor(log10k))
        expect(self.page.locator('#prop-k')).to_have_text(f'{mant:.2f} × 10³⁷')
        dedt = ((S['Cu'] - S['Cu2+']) - (S['Zn'] - S['Zn2+'])) / (2 * F)
        self.assertAlmostEqual(self.num('#prop-ds'), 2 * F * dedt, places=1)
        self.slider('#nernst-temp', 348.15)
        self.assertAlmostEqual(self.num('#prop-ecell'), 1.10 + dedt * 50, places=3)
        self.assertAlmostEqual(self.num('#nernst-ecell'), 1.10 + dedt * 50, places=4)

    def test_concentration_cell(self):
        self.open('electrochem.html')
        self.page.locator('#preset-conc').click()
        expected = R * 298.15 / (2 * F) * math.log(1000)
        self.assertAlmostEqual(self.num('#nernst-ecell'), expected, places=4)
        expect(self.page.locator('#prop-ecell')).to_have_text('0.000 V')
        expect(self.page.locator('#overall-eq')).to_contain_text('Cu²⁺ (cathode side)')

    def test_ph_dependent_couples(self):
        self.open('electrochem.html?a=11&c=16&pH=7')
        slope = R * 298.15 * math.log(10) / F
        self.assertAlmostEqual(self.num('#nernst-ecell'), 1.229 - 7 * slope, places=4)
        expect(self.page.locator('#overall-eq')).to_have_text('2H₂ + O₂ → 2H₂O')
        self.page.locator('#cathode-select').select_option('17')  # MnO4-/Mn2+, n = 5, 8 H+
        self.slider('#nernst-ph', 2)
        self.assertAlmostEqual(self.num('#nernst-ecell'), 1.507 - 8 / 5 * 2 * slope, places=4)

    def test_url_state_restores_nernst(self):
        self.open('electrochem.html?a=6&c=13&cc=-2')
        expect(self.page.locator('#nernst-ecell')).to_have_text('1.4417 V')
        self.slider('#nernst-ph', 3)
        self.page.wait_for_timeout(400)
        self.assertIn('pH=3', self.page.url)

    def test_electrolysis_faraday_and_competition(self):
        self.open('electrochem.html?a=12&c=12&mode=electrolytic&I=2&t=30')
        expect(self.page.locator('#electrolysis-section')).to_be_visible()
        mass = 2 * 1800 * 63.55 / (2 * F)
        expect(self.page.locator('#el-cathode-product')).to_have_text(f'Cu(s) deposited: {mass:.3g} g')
        # Na+ cathode, Pt anode: water wins at both electrodes.
        self.page.locator('#cathode-select').select_option('3')
        self.page.locator('#anode-select').select_option('14')
        v = 2 * 1800 / (2 * F) * R * 298.15 / 1e5 * 1000
        expect(self.page.locator('#el-cathode-product')).to_have_text(f'H₂(g): {v:.3g} L')
        expect(self.page.locator('#el-anode-product')).to_have_text(f'O₂(g): {v / 2:.3g} L')
        expect(self.page.locator('#overall-eq')).to_have_text('2H₂O → O₂ + 2H₂')
        # Zn2+ deposits thanks to the H2 overpotential, but not without it.
        self.page.locator('#cathode-select').select_option('6')
        expect(self.page.locator('#el-cathode-product')).to_contain_text('Zn(s) deposited')
        self.slider('#el-eta', 0)
        expect(self.page.locator('#el-cathode-product')).to_contain_text('H₂(g)')

    def test_keyboard_a11y_and_idle(self):
        self.page.emulate_media(reduced_motion='reduce')
        self.open('electrochem.html')
        canvas = self.page.locator('#cell-canvas')
        expect(canvas).to_have_attribute('role', 'img')
        expect(self.page.locator('#cell-summary')).to_contain_text('E = 1.100 V')
        btn = self.page.locator('#btn-animate')
        expect(btn).to_have_attribute('aria-pressed', 'false')  # no autoplay with reduced motion
        self.page.locator('body').press('p')
        expect(btn).to_have_attribute('aria-pressed', 'true')
        self.page.locator('body').press('p')
        expect(btn).to_have_attribute('aria-pressed', 'false')
        self.page.locator('body').press('e')
        expect(self.page.locator('#btn-electrolytic')).to_have_attribute('aria-pressed', 'true')
        self.assertAlmostEqual(self.page.evaluate('ChemVerseHost.get("E")'), 1.10, places=6)

    def test_investigation_host(self):
        self.open('electrochem.html?investigation=nernst-concentration-cell&seed=3')
        expect(self.page.locator('.ci-mount, [class*="ci-"]').first).to_be_visible()
        self.page.evaluate("""() => { const h = window.ChemVerseHost;
            h.set('anodeMetal', 'Ag'); h.set('cathodeMetal', 'Ag');
            h.set('anodeConcentration', 0.01); h.set('cathodeConcentration', 1); }""")
        self.assertAlmostEqual(self.page.evaluate("ChemVerseHost.get('ecell')"),
                               R * 298.15 / F * math.log(100), places=4)
        expect(self.page.locator('#prop-anode')).to_have_text('Ag (oxidized)')

    def test_phone_layout(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.open('electrochem.html?mode=electrolytic')
        overflow = self.page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
        self.assertLessEqual(overflow, 0)


if __name__ == '__main__':
    unittest.main()

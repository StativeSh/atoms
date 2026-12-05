"""Titration tool. Run: python3 tests/test_titration.py"""

import math
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402

KW = 1e-14


def solve_ph(pkas, C, Na=0.0, Cl=0.0, z0=0, kw=KW):
    """Independent ideal charge-balance solver (bisection on log[H+])."""
    Ka = [10 ** -p for p in pkas]
    n = len(Ka)

    def resid(h):
        terms, prod = [], 1.0
        for j in range(n + 1):
            if j:
                prod *= Ka[j - 1]
            terms.append(prod * h ** (n - j))
        s = sum(terms)
        charge = sum(t / s * (z0 - j) for j, t in enumerate(terms))
        return h + Na + C * charge - kw / h - Cl

    lo, hi = -16.0, 1.0
    for _ in range(80):
        mid = (lo + hi) / 2
        if resid(10 ** mid) > 0:
            hi = mid
        else:
            lo = mid
    return -(lo + hi) / 2


class TitrationTest(ChemTestCase):
    def host(self, expr):
        return self.page.evaluate(f'window.ChemVerseHost.{expr}')

    def ph_at(self, v):
        return self.page.evaluate(f'window.ChemVerseHost.get("pHAt")({v})')

    def test_polyprotic_phosphoric_acid(self):
        self.open('titration.html')
        self.page.locator('#analyte-select').select_option('h3po4')
        self.assertEqual(self.host('get("equivalenceVolumes")'), [25, 50, 75])
        pkas = [2.148, 7.198, 12.35]
        # 25 mL 0.100 M H3PO4 + V mL 0.100 M NaOH
        for v in [0, 12.5, 25, 37.5, 50, 60]:
            V = 25 + v
            expected = solve_ph(pkas, 0.1 * 25 / V, Na=0.1 * v / V)
            self.assertAlmostEqual(self.ph_at(v), expected, delta=0.005, msg=f'V={v}')
        self.assertAlmostEqual(self.ph_at(0), 1.63, delta=0.01)        # textbook 0.1 M H3PO4
        self.assertAlmostEqual(self.ph_at(37.5), 7.20, delta=0.02)     # 2nd half-equivalence = pKa2
        self.assertAlmostEqual(self.ph_at(25), (2.148 + 7.198) / 2, delta=0.05)
        expect(self.page.locator('#eq-point')).to_have_text('25.0 / 50.0 / 75.0 mL')
        expect(self.page.locator('#rxn-type')).to_have_text('Polyprotic acid + strong base')
        # Derivative peaks at the two visible end points
        self.host('set("volume", 70)')
        self.page.locator('#btn-derivative').click()
        expect(self.page.locator('#btn-derivative')).to_have_attribute('aria-pressed', 'true')
        peaks = self.host('get("derivativePeaks")')
        self.assertEqual(len(peaks), 2)
        self.assertAlmostEqual(peaks[0], 25, delta=0.1)
        self.assertAlmostEqual(peaks[1], 50, delta=0.1)

    def test_glycine_carbonate_oxalic(self):
        self.open('titration.html?a=glycine')
        self.assertEqual(self.host('get("equivalenceVolumes")'), [25, 50])
        # Isoelectric point at the first equivalence: pI ≈ (pKa1 + pKa2)/2
        self.assertAlmostEqual(self.ph_at(25), (2.351 + 9.780) / 2, delta=0.03)
        V = 50.0
        self.assertAlmostEqual(self.ph_at(25), solve_ph([2.351, 9.780], 0.05, Na=0.05, Cl=0.05, z0=1), delta=0.005)

        self.host('set("analyte", "na2co3")')
        self.assertEqual(self.page.locator('#titrant-select').input_value(), 'hcl-t')
        # Na2CO3 + HCl: first end point is HCO3- (pH ≈ 8.3), second is H2CO3
        self.assertAlmostEqual(self.ph_at(25), 8.34, delta=0.03)
        expected = solve_ph([6.351, 10.329], 0.1 * 25 / V, Na=0.2 * 25 / V, Cl=0.1 * 25 / V)
        self.assertAlmostEqual(self.ph_at(25), expected, delta=0.005)

        self.host('set("analyte", "oxalic")')
        self.assertAlmostEqual(self.ph_at(0), solve_ph([1.25, 4.27], 0.1), delta=0.005)

    def test_temperature_kw_and_van_t_hoff(self):
        self.open('titration.html')
        self.slider('#temp-slider', 0)
        self.assertAlmostEqual(self.host('get("pKw")'), 14.94, delta=0.03)  # Harned & Owen
        self.slider('#temp-slider', 50)
        self.assertAlmostEqual(self.host('get("pKw")'), 13.27, delta=0.03)
        # Strong acid–strong base equivalence is neutral = pKw/2, not 7
        self.assertAlmostEqual(self.ph_at(25), self.host('get("pKw")') / 2, delta=0.005)
        expect(self.page.locator('#cond-val')).to_contain_text('pKw 13.28')
        # Ammonium: ΔH = 52.2 kJ/mol lowers pKa by ~1.4 units from 25 to 50 °C... check van 't Hoff
        self.page.locator('#analyte-select').select_option('nh3')
        pka50 = self.host('get("pKa")')[0]
        R, T0, T = 8.314462618, 298.15, 323.15
        expected = (14 + math.log10(1.8e-5)) + 52210 / R * (1 / T - 1 / T0) / math.log(10)
        self.assertAlmostEqual(pka50, expected, places=4)

    def test_davies_activity(self):
        self.open('titration.html')
        expect(self.page.locator('#ph-val')).to_have_text('1.00')
        self.page.locator('#activity-toggle').check()
        # 0.1 M HCl: I = 0.1, log γ = −0.509(√0.1/(1+√0.1) − 0.03) → pH 1.107
        sq = math.sqrt(0.1)
        expected = 1 + 0.509 * (sq / (1 + sq) - 0.3 * 0.1)
        self.assertAlmostEqual(self.host('get("pH")'), expected, delta=0.002)
        expect(self.page.locator('#ph-val')).to_have_text('1.11')
        self.assertAlmostEqual(self.host('get("ionicStrength")'), 0.1, delta=1e-4)

    def test_indicator_blend_and_buffer_designer(self):
        self.open('titration.html?a=acetic')
        frac = self.page.evaluate('''() => {
            const h = window.ChemVerseHost; h.set("volume", 25); return h.get("indicatorFraction"); }''')
        ph = self.host('get("pH")')
        self.assertAlmostEqual(frac, 1 / (1 + 10 ** (9.3 - ph)), places=6)
        self.assertTrue(0.1 < frac < 0.9)  # pH 8.72 sits inside phenolphthalein's range
        expect(self.page.locator('#ind-val')).to_contain_text('colourless→pink')

        self.page.locator('#bd-pair').select_option('acetic:1')
        self.page.locator('#bd-ph').fill('5.00')
        out = self.page.locator('#bd-out')
        expect(out).to_contain_text('1.80 : 1')          # 10^(5.00 − 4.745)
        expect(out).to_contain_text('3.57 mmol')         # 10 mmol / 2.80
        expect(out).to_contain_text('6.43 mmol')
        self.page.locator('#bd-pair').select_option('h3po4:2')
        self.page.locator('#bd-ph').fill('7.20')
        self.page.locator('#bd-conc').fill('0.050')
        expect(out).to_contain_text('HPO₄²⁻ (as Na⁺ salt)')
        exact = solve_ph([2.148, 7.198, 12.35], 0.05, Na=0.025 * 1 + 0.025 * 2)
        self.assertAlmostEqual(exact, 7.20, delta=0.03)
        expect(out).to_contain_text('pH ' + f'{exact:.2f}')

    def test_keyboard_url_state_and_a11y(self):
        self.open('titration.html')
        self.page.locator('body').press('5')
        self.page.locator('body').press('d')
        expect(self.page.locator('#vol-added')).to_have_text('5.05 mL')
        self.page.locator('body').press('g')
        expect(self.page.locator('#btn-derivative')).to_have_attribute('aria-pressed', 'true')
        self.page.wait_for_url('**v=5.05**')
        self.assertIn('d=1', self.page.url)
        self.page.reload()
        expect(self.page.locator('#vol-added')).to_have_text('5.05 mL')
        for sel in ['#ph-canvas', '#flask-canvas']:
            expect(self.page.locator(sel)).to_have_attribute('role', 'img')
        expect(self.page.locator('#curve-summary')).to_contain_text('5.05 mL')
        expect(self.page.locator('#flask-summary')).to_contain_text('Phenolphthalein')
        self.page.locator('body').press('r')
        expect(self.page.locator('#vol-added')).to_have_text('0.00 mL')

    def test_mobile_layout(self):
        mobile = self.browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
        self.addCleanup(mobile.close)
        mobile.route('https://**/*', lambda route: route.abort())
        mobile.on('pageerror', lambda error: self.errors.append(str(error)))
        mobile.goto(f'{self.base_url}/titration.html?a=h3po4&v=30')
        self.assertLessEqual(mobile.evaluate('document.documentElement.scrollWidth'), 390)
        mobile.locator('#btn-add-1').tap()
        expect(mobile.locator('#vol-added')).to_have_text('31.00 mL')

    def test_investigations_on_engine(self):
        # Legacy alias still works and is seeded through investigate.js
        self.open('titration.html?investigation=unknown-acid&seed=7')
        expect(self.page.locator('.ci-root[data-investigation="titration-unknown-acid"]')).to_be_visible()
        expect(self.page.locator('#analyte-conc-val')).to_have_text('Unknown')
        self.assertTrue(self.host('get("masked")'))
        ca = self.host('get("analyteConc")')
        self.assertTrue(0.04 <= ca <= 0.12)
        self.assertAlmostEqual(self.host('get("equivalenceVolume")'), ca * 25 / 0.1, places=6)
        expect(self.page.locator('#btn-add-1')).to_be_disabled()

        # weak-acid pKa at half-equivalence: a hidden generic HA with the seeded Ka
        self.open('titration.html?investigation=weak-acid-pka-half-equivalence&seed=11')
        expect(self.page.locator('.ci-root[data-investigation="weak-acid-pka-half-equivalence"]')).to_be_visible()
        expect(self.page.locator('#pka-val')).to_be_hidden()
        expect(self.page.locator('#eq-point')).to_be_hidden()
        self.assertEqual(self.host('get("analyte")'), 'weak-acid')
        pka = self.host('get("pKa")')[0]
        self.assertTrue(4.0 <= pka <= 5.5)
        half = self.host('get("halfEquivalenceVolume")')
        self.host(f'set("volume", {half})')
        # pH = pKa at half-equivalence, to within the 0.12 tolerance the stage allows
        self.assertAlmostEqual(self.host('get("pH")'), pka, delta=0.06)
        expect(self.page.locator('.ci-stage[data-stage="concept"]')).to_be_visible()


if __name__ == '__main__':
    unittest.main()

"""Gas laws / KMT tool. Run: python3 tests/test_gas_laws.py"""

import math
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402

R = 0.082057366


class GasLawsTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.console_errors = []
        self.page.on('console', lambda m: m.type == 'error' and self.console_errors.append(m.text))

    def tearDown(self):
        # Blocked web fonts are expected offline; anything else is a bug.
        real = [e for e in self.console_errors if 'fonts.g' not in e and 'ERR_FAILED' not in e]
        self.assertEqual(real, [])
        super().tearDown()

    def fill(self, sel, value):
        self.page.locator(sel).fill(str(value))
        self.page.locator(sel).dispatch_event('change')

    def number(self, sel):
        return float(self.page.locator(sel).inner_text().split()[0])

    def test_ideal_gas_stp(self):
        self.open('gas-laws.html')
        self.fill('#n-num', 1)
        self.fill('#t-num', 273.15)
        self.fill('#v-num', 22.414)
        expect(self.page.locator('#p-ideal')).to_have_text('1.000 atm')
        canvas = self.page.locator('#box-canvas')
        expect(canvas).to_have_attribute('role', 'img')
        self.assertTrue(canvas.get_attribute('aria-label'))
        expect(self.page.locator('#box-summary')).to_contain_text('1.000 atm')

    def test_van_der_waals_and_speeds(self):
        self.open('gas-laws.html?gas=CO2')
        self.page.locator('#vdw-toggle').check()
        a, b, n, V, T = 3.59, 0.0427, 1, 22.414, 273.15
        expected = n * R * T / (V - n * b) - a * n * n / V ** 2
        self.assertAlmostEqual(self.number('#p-vdw'), expected, places=3)
        self.assertLess(self.number('#p-vdw'), 1.0)
        self.fill('#t-num', 300)
        vrms = math.sqrt(3 * 8.314462618 * 300 / 0.044009)
        self.assertAlmostEqual(self.number('#v-rms'), vrms, delta=0.6)
        vmp, vavg = self.number('#v-mp'), self.number('#v-avg')
        self.assertLess(vmp, vavg)
        self.assertLess(vavg, self.number('#v-rms'))

    def test_measured_pressure_matches_ideal(self):
        self.open('gas-laws.html?n=3&V=20&T=400&gas=He')
        ideal = 3 * R * 400 / 20
        self.page.evaluate('GasLaws.run(20)')
        measured = self.page.evaluate('GasLaws.measured()')
        self.assertLess(abs(measured / ideal - 1), 0.12, f'{measured} vs {ideal}')

    def test_boyle_and_charles_modes(self):
        self.open('gas-laws.html')
        self.page.locator('#mode-select').select_option('boyle')
        expect(self.page.locator('#n-slider')).to_be_disabled()
        expect(self.page.locator('#t-slider')).to_be_disabled()
        self.fill('#v-num', 11.207)
        expect(self.page.locator('#p-ideal')).to_have_text('2.000 atm')

        self.page.locator('#mode-select').select_option('charles')
        self.fill('#v-num', 22.414)  # disabled: ignored
        self.fill('#t-num', 546.3)
        self.assertAlmostEqual(float(self.page.locator('#v-num').input_value()), 22.414, places=2)
        expect(self.page.locator('#p-ideal')).to_have_text('2.000 atm')

        self.page.locator('#mode-select').select_option('free')
        self.fill('#v-num', 22.414)
        self.page.locator('#mode-select').select_option('avogadro')
        self.fill('#n-num', 2)
        self.assertAlmostEqual(float(self.page.locator('#v-num').input_value()), 44.828, places=2)
        self.page.wait_for_function('location.search.includes("mode=avogadro")')
        self.page.reload()
        expect(self.page.locator('#mode-select')).to_have_value('avogadro')

    def test_phone_width_and_reduced_motion(self):
        ctx = self.browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        page = ctx.new_page()
        page.route('https://**/*', lambda route: route.abort())
        page.on('pageerror', lambda e: self.errors.append(str(e)))
        page.goto(f'{self.base_url}/gas-laws.html')
        page.wait_for_timeout(300)
        self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'), 390)
        expect(page.locator('#btn-play')).to_have_attribute('aria-pressed', 'false')
        page.keyboard.press('p')
        expect(page.locator('#btn-play')).to_have_attribute('aria-pressed', 'true')
        ctx.close()


if __name__ == '__main__':
    unittest.main()

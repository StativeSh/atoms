"""Phase diagrams, vapour pressure and IMF tool. Run: python3 tests/test_phases.py"""

import re
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402


class PhasesTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.console_errors = []
        self.page.on('console', lambda m: m.type == 'error' and self.console_errors.append(m.text))

    def tearDown(self):
        self.assertEqual(self.console_errors, [])
        super().tearDown()

    def test_water_triple_point(self):
        self.open('phases.html')
        expect(self.page.locator('#pd-triple')).to_contain_text('0.01 °C')
        expect(self.page.locator('#pd-triple')).to_contain_text('611.657 Pa')
        expect(self.page.locator('#pd-phase')).to_have_text('Liquid')
        self.page.locator('[data-jump="triple"]').click()
        expect(self.page.locator('#pd-phase')).to_contain_text('Triple point')
        expect(self.page.locator('#pd-temp-val')).to_contain_text('0.01 °C')
        expect(self.page.locator('#pd-pres-val')).to_contain_text('611.7 Pa')

    def test_keyboard_and_phases(self):
        self.open('phases.html')
        canvas = self.page.locator('#pd-canvas')
        expect(canvas).to_have_attribute('role', 'application')
        canvas.focus()
        for _ in range(8):
            canvas.press('Shift+ArrowRight')  # +200 K → 225 °C at 1 atm: gas
        expect(self.page.locator('#pd-phase')).to_have_text('Gas')
        self.page.locator('[data-jump="critical"]').click()
        for _ in range(3):
            canvas.press('ArrowRight')
            canvas.press('ArrowUp')
        expect(self.page.locator('#pd-phase')).to_have_text('Supercritical fluid')
        expect(self.page).to_have_url(re.compile(r'[?&]T='))

    def test_co2_sublimes_at_1_atm(self):
        self.open('phases.html')
        self.page.locator('#pd-substance').select_option('co2')
        expect(self.page.locator('#pd-phase')).to_have_text('Gas')
        expect(self.page.locator('#pd-triple')).to_contain_text('517.95 kPa')
        self.slider('#pd-temp', 190)  # below the 194.7 K sublimation point at 1 atm
        expect(self.page.locator('#pd-phase')).to_have_text('Solid')

    def test_boiling_point_at_altitude(self):
        self.open('phases.html')
        expect(self.page.locator('#vp-bp')).to_have_text('100.0 °C')
        self.page.locator('#vp-place').select_option('8849')
        bp = float(self.page.locator('#vp-bp').inner_text().split()[0])
        self.assertAlmostEqual(bp, 69.4, delta=0.3)  # ISA pressure 31.4 kPa
        expect(self.page.locator('#vp-table tbody tr')).to_have_count(8)

    def test_imf_series(self):
        self.open('phases.html')
        self.page.locator('#imf-series').select_option('halogens')
        expect(self.page.locator('#imf-table tbody tr')).to_have_count(4)
        expect(self.page.locator('#imf-explain')).to_contain_text('dispersion')
        expect(self.page.locator('#imf-summary')).to_contain_text('I₂ boils at 184.3 °C')

    def test_phone_width_no_horizontal_scroll(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.open('phases.html')
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), 390)


if __name__ == '__main__':
    unittest.main()

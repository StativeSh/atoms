"""Reaction kinetics tool. Run: python3 tests/test_kinetics.py"""

import math
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402


class KineticsTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.console_errors = []
        self.page.on('console', lambda m: m.type == 'error' and self.console_errors.append(m.text))

    def tearDown(self):
        real = [e for e in self.console_errors if 'fonts.g' not in e and 'ERR_FAILED' not in e]
        self.assertEqual(real, [])
        super().tearDown()

    def fill(self, sel, value):
        self.page.locator(sel).fill(str(value))
        self.page.locator(sel).dispatch_event('change')

    def number(self, sel):
        return float(self.page.locator(sel).inner_text().split()[0].replace(',', ''))

    def test_first_order_half_life(self):
        self.open('kinetics.html')
        self.fill('#k-num', 0.1)
        expect(self.page.locator('#half-val')).to_have_text(f'{math.log(2) / 0.1:.3f} s')
        self.fill('#k-num', 0.025)
        self.assertAlmostEqual(self.number('#half-val'), math.log(2) / 0.025, places=1)
        # First order: t½ independent of [A]0; ln[A] plot is the straight one.
        self.fill('#a0-num', 0.5)
        self.assertAlmostEqual(self.number('#half-val'), math.log(2) / 0.025, places=1)
        expect(self.page.locator('#r2-1')).to_have_text('1.0000')
        canvas = self.page.locator('#conc-canvas')
        expect(canvas).to_have_attribute('role', 'img')
        self.assertTrue(canvas.get_attribute('aria-label'))

    def test_zero_and_second_order(self):
        self.open('kinetics.html?k=0.02&A0=0.8')
        self.page.locator('#order-select').select_option('0')
        self.assertAlmostEqual(self.number('#half-val'), 0.8 / (2 * 0.02), places=2)
        expect(self.page.locator('#r2-0')).to_have_text('1.0000')
        self.page.locator('#order-select').select_option('2')
        self.assertAlmostEqual(self.number('#half-val'), 1 / (0.02 * 0.8), places=2)
        expect(self.page.locator('#r2-2')).to_have_text('1.0000')
        self.page.wait_for_url('**order=2**')

    def test_arrhenius_fit_recovers_ea(self):
        self.open('kinetics.html')
        self.page.locator('#kmode-arr').check()
        self.fill('#ea-num', 50)
        self.fill('#loga-num', 10)
        self.fill('#temp-num', 300)
        k = 1e10 * math.exp(-50000 / (8.314462618 * 300))
        self.assertAlmostEqual(self.page.evaluate('Kinetics.k') / k, 1, places=6)
        self.page.locator('#btn-series').click()
        fit = self.page.evaluate('Kinetics.arrheniusFit')
        self.assertLess(abs(fit['Ea'] / 50 - 1), 0.02, fit)
        expect(self.page.locator('#runs-body tr')).to_have_count(5)
        # Catalyst lowers Ea by 40%: k rises and the refit finds ~30 kJ/mol.
        self.page.locator('#cat-toggle').check()
        self.assertGreater(self.page.evaluate('Kinetics.k'), k * 1000)
        self.page.locator('#btn-series').click()
        fit = self.page.evaluate('Kinetics.arrheniusFit')
        self.assertTrue(fit['cat'])
        self.assertLess(abs(fit['Ea'] / 30 - 1), 0.02, fit)

    def test_mystery_order_identified_by_r2(self):
        self.open('kinetics.html')
        for seed in range(1, 31):
            self.page.evaluate(f'Kinetics.startMystery({seed})')
            order = self.page.evaluate('Kinetics.mysteryOrder')
            r2 = [float(self.page.locator(f'#r2-{i}').inner_text()) for i in range(3)]
            self.assertEqual(max(range(3), key=lambda i: r2[i]), order, (seed, r2))
        expect(self.page.locator('#half-val')).to_have_text('hidden')
        self.page.locator(f'input[name="guess"][value="{order}"]').check()
        self.page.get_by_role('button', name='Check').click()
        expect(self.page.locator('#mystery-feedback')).to_contain_text('Correct')

    def test_phone_width_and_keyboard(self):
        ctx = self.browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        page = ctx.new_page()
        page.route('https://**/*', lambda route: route.abort())
        page.on('pageerror', lambda e: self.errors.append(str(e)))
        page.goto(f'{self.base_url}/kinetics.html')
        page.wait_for_timeout(300)
        self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'), 390)
        page.locator('#time-slider').focus()
        page.keyboard.press('End')
        expect(page.locator('#conc-val')).not_to_have_text('1.00 M')
        ctx.close()


if __name__ == '__main__':
    unittest.main()

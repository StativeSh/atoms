"""Equilibrium & Le Chatelier. Run: python3 tests/test_equilibrium.py"""

import math
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402


class EquilibriumTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.console_errors = []
        self.page.on('console', lambda m: m.type == 'error' and self.console_errors.append(m.text))
        self.page.emulate_media(reduced_motion='reduce')

    def tearDown(self):
        self.assertEqual(self.console_errors, [])
        super().tearDown()

    def state(self):
        return self.page.evaluate('() => EquilibriumLab.state')

    def test_hi_textbook_ice(self):
        # OpenStax: H2 + I2 <=> 2HI, Kc = 50.5; 0.100 M each -> x = 0.0780, [HI] = 0.156 M
        self.open('equilibrium.html?rx=hi')
        s = self.state()
        self.assertAlmostEqual(s['K'], 50.5, places=6)
        self.assertAlmostEqual(s['x'], 0.0780, places=4)
        self.assertAlmostEqual(s['eq'][2], 0.156, places=3)
        self.assertAlmostEqual(s['eq'][0], 0.0220, places=4)
        self.assertEqual(s['direction'], 'right')
        expect(self.page.locator('#ice-body tr').nth(2)).to_contain_text('0.156')
        expect(self.page.locator('#shift-text')).to_contain_text('Q < K')

    def test_solver_is_robust(self):
        self.open('equilibrium.html')
        res = self.page.evaluate('''() => {
            const out = [];
            for (const r of EquilibriumLab.reactions) {
                for (const K of [1e-8, 1e-3, 1, 1e3, 1e8]) {
                    for (const c of [r.init, r.init.map((_, i) => i % 2 ? 0.5 : 0.01), r.init.map(() => 0.3)]) {
                        const x = EquilibriumLab.solveExtent(c, r.nu, K);
                        const eq = c.map((v, i) => v + r.nu[i] * x);
                        const q = EquilibriumLab.quotient(eq, r.nu);
                        out.push({ ok: eq.every(v => v >= -1e-12), rel: Math.abs(Math.log(q / K)) });
                    }
                }
            }
            return out;
        }''')
        for r in res:
            self.assertTrue(r['ok'])
            self.assertLess(r['rel'], 1e-6)

    def test_ester_one_third(self):
        # K = 0.25, 1 M ester + 1 M water: x^2/(1-x)^2 = 0.25 -> x = 1/3
        self.open('equilibrium.html?rx=ester')
        self.assertAlmostEqual(self.state()['x'], 1 / 3, places=6)
        self.page.locator('#btn-compress').click()
        s = self.state()
        self.assertEqual(s['direction'], 'none')  # dn = 0: no shift on dilution/concentration

    def test_haber_le_chatelier(self):
        self.open('equilibrium.html')
        s0 = self.state()
        self.assertAlmostEqual(s0['K'], 0.105, places=6)
        self.assertEqual(s0['direction'], 'right')
        nh3_0 = s0['eq'][2]

        # Compress: shifts toward fewer gas moles (right)
        self.page.locator('#btn-compress').click()
        s1 = self.state()
        self.assertEqual(s1['direction'], 'right')
        self.assertAlmostEqual(s1['V'], 0.5)
        self.assertGreater(s1['eq'][2], 2 * nh3_0)
        expect(self.page.locator('#shift-text')).to_contain_text('fewer moles of gas')

        # Add NH3 (product): shifts left
        self.page.select_option('#species-select', '2')
        self.page.fill('#delta-amount', '1')
        self.page.locator('#btn-add').click()
        self.assertEqual(self.state()['direction'], 'left')

        # Raise T: exothermic, so K falls (van 't Hoff) and the system shifts left
        self.page.fill('#new-temp', '845')
        self.page.locator('#btn-temp').click()
        s3 = self.state()
        expected = 0.105 * math.exp(-(-92200 / 8.314) * (1 / 845 - 1 / 745))
        self.assertAlmostEqual(s3['K'], expected, places=8)
        self.assertLess(s3['K'], 0.105)
        self.assertEqual(s3['direction'], 'left')
        expect(self.page.locator('#shift-text')).to_contain_text('exothermic')
        expect(self.page.locator('#t-val')).to_have_text('845 K')
        self.assertEqual(s3['stages'], 4)

    def test_n2o4_endothermic_and_url(self):
        self.open('equilibrium.html?rx=n2o4&c=0.2,0&T=298')
        expect(self.page.locator('#reaction-select')).to_have_value('n2o4')
        k298 = self.state()['K']
        self.page.fill('#new-temp', '350')
        self.page.locator('#btn-temp').click()
        s = self.state()
        self.assertGreater(s['K'], k298)
        self.assertEqual(s['direction'], 'right')
        self.page.select_option('#reaction-select', 'wgs')
        self.page.wait_for_function('() => location.search.includes("rx=wgs")')

    def test_canvas_a11y_animation_and_mobile(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.open('equilibrium.html')
        for sel in ('#conc-canvas', '#gauge-canvas'):
            c = self.page.locator(sel)
            expect(c).to_have_attribute('role', 'img')
            self.assertTrue(c.get_attribute('aria-label'))
        self.page.wait_for_function('() => EquilibriumLab.state.done', timeout=5000)
        expect(self.page.locator('#conc-summary')).to_contain_text('[NH₃]')
        expect(self.page.locator('#gauge-summary')).to_contain_text('equilibrium')
        overflow = self.page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        self.assertLessEqual(overflow, 0)


if __name__ == '__main__':
    unittest.main()

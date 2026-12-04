"""Browser tests for calorimetry.html (coffee-cup, bomb calorimeter, Hess's law builder)."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402

METAL = "{mode:'metal', mat:'Cu', mm:59.7, mt:100, mw:60, t0:22, cup:0, k:0}"


class CalorimetryTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.console_errors = []
        self.page.on('console', lambda m: self.console_errors.append(m.text) if m.type == 'error' else None)
        self.open('calorimetry.html')
        self.page.wait_for_load_state('load')

    def tearDown(self):
        self.assertEqual(self.console_errors, [])
        super().tearDown()

    def model(self, expr):
        return self.page.evaluate(f'(() => {{ const M = window.CalorimetryModel; return {expr}; }})()')

    def wait_url(self, fragment):
        # the page CSP forbids eval, so poll from Python instead of wait_for_function
        for _ in range(40):
            if fragment in self.page.url:
                return
            self.page.wait_for_timeout(50)
        self.fail(f'{fragment!r} not in {self.page.url}')

    def test_metal_in_water_textbook(self):
        # OpenStax Chemistry 2e Example 5.5: 59.7 g metal at 100.0 °C into 60.0 g water at 22.0 °C -> 28.5 °C
        r = self.model(f'M.compute({METAL})')
        self.assertAlmostEqual(r['Tf'], 28.54, delta=0.01)
        # no heat loss: extrapolation recovers the ideal result and c(Cu)
        sim = self.model(f'(() => {{ const s = M.simulate({METAL}); return {{Tex: s.Tex, c: s.result}}; }})()')
        self.assertAlmostEqual(sim['Tex'], r['Tf'], delta=0.01)
        self.assertAlmostEqual(sim['c'], 0.385, delta=0.002)

    def test_heat_loss_extrapolation_beats_peak(self):
        p = "{mode:'neutral', ca:1, va:50, cb:1, vb:50, t0:22, cup:0, k:0.001}"
        sim = self.model(f'(() => {{ const s = M.simulate({p}); return {{Tex: s.Tex, peak: s.peak, ideal: s.ideal.Tf, dH: s.result}}; }})()')
        # ideal: 0.0500 mol x 55.8 kJ / (100 g x 4.184) = 6.67 °C
        self.assertAlmostEqual(sim['ideal'] - 22, 6.668, delta=0.005)
        self.assertLess(sim['peak'], sim['ideal'])
        self.assertLess(abs(sim['Tex'] - sim['ideal']), abs(sim['peak'] - sim['ideal']))
        self.assertAlmostEqual(sim['dH'], -55.8, delta=1.0)

    def test_dissolution_and_bomb(self):
        r = self.model("M.compute({mode:'dissolve', sol:'NH4NO3', sm:8.00, sw:100, t0:25, cup:0})")
        n = 8.00 / 80.04
        self.assertAlmostEqual(r['dT'], -n * 25.7e3 / (108 * 4.184), delta=1e-6)
        self.assertLess(r['dT'], 0)
        b = self.model("M.compute({mode:'bomb', fuel:'benzoic', fm:1.000, cc:10.0, t0:25})")
        self.assertAlmostEqual(b['dT'], 3227 / 122.12 / 10.0, delta=1e-6)  # 2.64 °C
        sim = self.model("M.simulate({mode:'bomb', fuel:'benzoic', fm:1.000, cc:10.0, t0:25, k:0}).result")
        self.assertAlmostEqual(sim, -3227, delta=10)

    def test_hess_solutions(self):
        expected = {'co': -110.5, 'no2': 66.4, 'ch4': -74.8, 'c2h2': 226.8}
        for pid, dh in expected.items():
            chk = self.model(f"(() => {{ const P = M.PUZZLES.find(p => p.id === '{pid}'); return M.hessCheck(P, P.answer); }})()")
            self.assertTrue(chk['solved'], pid)
            self.assertAlmostEqual(chk['dH'], dh, delta=0.05, msg=pid)
        wrong = self.model("(() => { const P = M.PUZZLES[0]; return M.hessCheck(P, [1, 1]); })()")
        self.assertFalse(wrong['solved'])

    def test_hess_builder_with_keyboard_buttons(self):
        page = self.page
        page.get_by_role('button', name='Add equation A to the sum').click()
        page.get_by_role('button', name='Add equation B to the sum').click()
        self.assertIn('Not yet', page.locator('#hess-status').inner_text())
        rev = page.get_by_role('button', name='Reverse equation B')
        rev.focus()
        page.keyboard.press('Enter')
        self.assertIn('−110.5', page.locator('#hess-status').inner_text())
        self.assertIn('(−1)(283.0)', page.locator('#dh-book').inner_text().replace('(−1)(−283.0)', '(−1)(283.0)'))
        self.wait_url('hf=1%2C-1')
        # state restores from the URL
        self.open('calorimetry.html?hp=ch4&hf=-1,1,2')
        page.wait_for_load_state('load')
        self.assertIn('−74.8', page.locator('#hess-status').inner_text())

    def test_experiment_ui_and_accessibility(self):
        page = self.page
        self.assertIn('0.38', page.locator('#r-res').inner_text())
        page.check('input[name="mode"][value="bomb"]')
        self.assertTrue(page.locator('#f-bomb').is_visible())
        self.assertFalse(page.locator('#f-metal').is_visible())
        self.slider('#kloss', 0)
        self.assertIn('3227', page.locator('#r-ref').inner_text())
        self.assertIn('−32', page.locator('#r-res').inner_text())
        self.wait_url('mode=bomb')
        for sel in ('#app-canvas', '#chart-canvas'):
            self.assertEqual(page.get_attribute(sel, 'role'), 'img')
            self.assertTrue(page.get_attribute(sel, 'aria-label'))
        self.assertIn('ΔT', page.locator('#chart-summary').inner_text())
        page.click('#run-btn')
        page.wait_for_timeout(5600)
        self.assertFalse(page.locator('#run-btn').is_disabled())
        unlabeled = page.evaluate("""[...document.querySelectorAll('main input, main select')]
            .filter(el => !(el.labels && el.labels.length) && !el.getAttribute('aria-label')).map(el => el.id || el.value)""")
        self.assertEqual(unlabeled, [])

    def test_narrow_layout(self):
        page = self.page
        page.set_viewport_size({'width': 390, 'height': 844})
        self.open('calorimetry.html?mode=dissolve&sol=NaOH')
        page.wait_for_load_state('load')
        self.assertTrue(page.locator('#f-dissolve').is_visible())
        self.assertIn('44.5', page.locator('#r-ref').inner_text())
        self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'), 390)


if __name__ == '__main__':
    unittest.main()

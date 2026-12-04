"""Stoichiometry & limiting reagent lab. Run: python3 tests/test_stoichiometry.py"""

import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402


class StoichiometryTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.console_errors = []
        self.page.on('console', lambda m: m.type == 'error' and self.console_errors.append(m.text))

    def tearDown(self):
        self.assertEqual(self.console_errors, [])
        super().tearDown()

    def test_formula_parser_and_molar_mass(self):
        self.open('stoichiometry.html')
        res = self.page.evaluate('''() => ({
            caoh2: StoichLab.parseFormula('Ca(OH)2'),
            hydrate: StoichLab.parseFormula('CuSO4·5H2O'),
            nested: StoichLab.parseFormula('K4[Fe(CN)6]'),
            unicode: StoichLab.parseFormula('Al₂(SO₄)₃'),
            mWater: StoichLab.molarMass('H2O'),
            mHydrate: StoichLab.molarMass('CuSO4.5H2O'),
            mGlucose: StoichLab.molarMass('C6H12O6'),
            bad: (() => { try { StoichLab.parseFormula('Xq2'); return 'ok'; } catch (e) { return 'error'; } })(),
            unbalanced: (() => { try { StoichLab.parseFormula('Ca(OH2'); return 'ok'; } catch (e) { return 'error'; } })(),
            allBalanced: StoichLab.reactions.every(r => r.balanced),
            count: StoichLab.reactions.length,
        })''')
        self.assertEqual(res['caoh2'], {'Ca': 1, 'O': 2, 'H': 2})
        self.assertEqual(res['hydrate'], {'Cu': 1, 'S': 1, 'O': 9, 'H': 10})
        self.assertEqual(res['nested'], {'K': 4, 'Fe': 1, 'C': 6, 'N': 6})
        self.assertEqual(res['unicode'], {'Al': 2, 'S': 3, 'O': 12})
        self.assertAlmostEqual(res['mWater'], 18.02, places=1)
        self.assertAlmostEqual(res['mHydrate'], 249.7, delta=0.2)
        self.assertAlmostEqual(res['mGlucose'], 180.2, delta=0.1)
        self.assertEqual(res['bad'], 'error')
        self.assertEqual(res['unbalanced'], 'error')
        self.assertTrue(res['allBalanced'])
        self.assertGreaterEqual(res['count'], 20)

    def test_water_textbook_example(self):
        # 4 g H2 + 16 g O2: O2 limiting (0.500 mol), 18.0 g water, ~1.98 g H2 left
        self.open('stoichiometry.html')
        expect(self.page.locator('#reaction-select')).to_have_value('water-formation')
        self.page.fill('#amt-0', '4')
        self.page.fill('#amt-1', '16')
        expect(self.page.locator('#limiting-val')).to_have_text('O₂')
        expect(self.page.locator('#theoretical-val')).to_have_text('18.0 g H₂O')
        expect(self.page.locator('#excess-val')).to_have_text('1.98 g H₂')
        self.page.fill('#actual-yield', '15.3')
        expect(self.page.locator('#percent-val')).to_have_text('84.9%')
        expect(self.page.locator('#results-body tr.is-limiting')).to_have_count(1)
        expect(self.page.locator('#results-body tr.is-limiting td').first).to_have_text('O₂')
        self.page.wait_for_function('() => location.search.includes("y=15.3")')

    def test_moles_units_and_url_state(self):
        self.open('stoichiometry.html?rx=slaked-lime&a=1,1&u=mol,mol')
        expect(self.page.locator('#reaction-select')).to_have_value('slaked-lime')
        # 1 mol Ca(OH)2 needs 2 mol HCl: HCl limiting, 0.5 mol CaCl2 (55.5 g)
        expect(self.page.locator('#limiting-val')).to_have_text('HCl')
        expect(self.page.locator('#theoretical-val')).to_have_text('55.5 g CaCl₂')
        self.page.select_option('#reaction-select', 'thermite')
        self.page.fill('#amt-0', '2')
        self.page.select_option('#unit-0', 'mol')
        self.page.fill('#amt-1', '1')
        self.page.select_option('#unit-1', 'mol')
        expect(self.page.locator('#limiting-val')).to_have_text('None (exact ratio)')
        self.page.wait_for_function('() => location.search.includes("rx=thermite")')

    def test_run_animation_canvas_and_accessibility(self):
        self.page.emulate_media(reduced_motion='reduce')
        self.open('stoichiometry.html')
        canvas = self.page.locator('#stoich-canvas')
        expect(canvas).to_have_attribute('role', 'img')
        self.assertTrue(canvas.get_attribute('aria-label'))
        self.page.locator('#btn-run').click()
        expect(self.page.locator('#progress')).to_have_value('100')
        self.slider('#progress', '50')
        expect(self.page.locator('#canvas-summary')).to_contain_text('At 50% progress')
        expect(self.page.locator('#progress-val')).to_have_text('50%')
        # Canvas is HiDPI-sized and has been drawn
        dims = self.page.evaluate('''() => { const c = document.getElementById('stoich-canvas');
            const r = c.getBoundingClientRect(); return [c.width, r.width, devicePixelRatio]; }''')
        self.assertAlmostEqual(dims[0], round(dims[1] * dims[2]), delta=1)

    def test_animation_finishes_and_goes_idle(self):
        self.open('stoichiometry.html')
        self.page.locator('#btn-run').click()
        expect(self.page.locator('#progress')).to_have_value('100', timeout=5000)
        expect(self.page.locator('#canvas-summary')).to_contain_text('At 100% progress')

    def test_mobile_layout_no_horizontal_scroll(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.open('stoichiometry.html?rx=washing-soda')
        expect(self.page.locator('#limiting-val')).not_to_have_text('—')
        overflow = self.page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        self.assertLessEqual(overflow, 0)


if __name__ == '__main__':
    unittest.main()

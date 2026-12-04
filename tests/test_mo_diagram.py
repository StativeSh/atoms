"""MO diagram builder. Run: python3 tests/test_mo_diagram.py"""

import re
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402


class MODiagramTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.console_errors = []
        self.page.on('console', lambda m: m.type == 'error' and self.console_errors.append(m.text))

    def tearDown(self):
        self.assertEqual(self.console_errors, [])
        super().tearDown()

    def species(self, sp):
        self.page.locator('#mo-species').select_option(sp)
        self.page.locator('#mo-auto').click()

    def test_o2_paramagnetic_bond_order_2(self):
        self.open('mo-diagram.html')
        self.species('o2')
        expect(self.page.locator('#mo-bo')).to_have_text('2')
        expect(self.page.locator('#mo-mag')).to_contain_text('Paramagnetic (2 unpaired')
        expect(self.page.locator('#mo-count')).to_have_text('12 of 12')

    def test_n2_triple_bond_diamagnetic(self):
        self.open('mo-diagram.html')
        self.species('n2')
        expect(self.page.locator('#mo-bo')).to_have_text('3')
        expect(self.page.locator('#mo-mag')).to_have_text('Diamagnetic')
        expect(self.page.locator('#mo-config')).to_contain_text('(π2p)⁴ (σ2p)²')

    def test_ions_and_heteronuclear(self):
        self.open('mo-diagram.html')
        for sp, bo, para in [('o2p', '2.5', True), ('o2m', '1.5', True), ('n2p', '2.5', True), ('co', '3', False),
                             ('no', '2.5', True), ('hf', '1', False), ('he2', '0', False), ('b2', '1', True), ('c2', '2', False)]:
            self.species(sp)
            expect(self.page.locator('#mo-bo')).to_have_text(bo)
            expect(self.page.locator('#mo-mag')).to_contain_text('Paramagnetic' if para else 'Diamagnetic')

    def test_sp_mixing_switch_changes_b2(self):
        self.open('mo-diagram.html?sp=b2')
        expect(self.page.locator('#mo-mag')).to_contain_text('Paramagnetic')
        self.page.locator('#mo-order').select_option('unmixed')
        expect(self.page.locator('#mo-mag')).to_have_text('Diamagnetic')
        expect(self.page.locator('#mo-status')).to_contain_text('disagrees with experiment')

    def test_keyboard_fill_follows_rules(self):
        self.open('mo-diagram.html?sp=n2')
        self.page.locator('#mo-clear').click()
        expect(self.page.locator('#mo-count')).to_have_text('0 of 10')
        canvas = self.page.locator('#mo-canvas')
        canvas.focus()
        for _ in range(10):
            canvas.press('+')
        expect(self.page.locator('#mo-bo')).to_have_text('3')
        expect(self.page.locator('#mo-status')).to_contain_text('Ground-state')
        # Put an electron in the empty σ*2p while lower orbitals are full → refused (all placed)
        canvas.press('-')
        canvas.press('ArrowUp')  # move selection up from σ2p to π*2p
        canvas.press('Enter')
        expect(self.page.locator('#mo-status')).to_contain_text('Aufbau')
        expect(self.page).to_have_url(re.compile(r'[?&]occ='))

    def test_phone_width_no_horizontal_scroll(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.open('mo-diagram.html')
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), 390)


if __name__ == '__main__':
    unittest.main()

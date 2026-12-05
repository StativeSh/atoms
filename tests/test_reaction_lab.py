"""Reaction Lab: units, ΔG(T)/K(T), bond-energy ΔH, kinetics, ICE, keyboard, mobile.

Run: python3 tests/test_reaction_lab.py
"""

import math
import re
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402

R = 8.314462618


def host(page, name):
    return page.evaluate('n => window.ChemVerseHost.get(n)', name)


class ReactionLabTest(ChemTestCase):
    def load(self, query='', reduced=True):
        if reduced:
            self.page.emulate_media(reduced_motion='reduce')
        self.open('reaction-lab.html' + query)

    def preset(self, name):
        self.page.get_by_role('button', name=name, exact=False).click()

    def value(self, sel):
        return self.page.locator(sel + ' .thermo-value').inner_text()

    def test_units_and_bond_energy_estimate(self):
        self.load()
        self.preset('Water Formation')
        self.assertEqual(self.value('#thermo-dh'), '-483.6')
        self.assertEqual(self.value('#thermo-dg'), '-457.2')    # −483.64 + 298 × 0.08884
        self.assertEqual(self.value('#thermo-dh-bond'), '-480.7')  # 2 H–H + O=O − 4 O–H
        expect(self.page.locator('#thermo-dg .thermo-unit')).to_have_text('kJ/mol')
        expect(self.page.locator('#dh-gap')).to_contain_text('Close agreement')
        self.page.locator('.unit-btn[data-unit="kcal"]').click()
        self.assertEqual(self.value('#thermo-dg'), '-109.3')
        self.assertEqual(self.value('#thermo-dh'), '-115.6')
        expect(self.page.locator('#thermo-ds .thermo-unit')).to_have_text('cal/(mol·K)')
        # Preference survives a reload.
        self.page.reload()
        self.preset('Water Formation')
        expect(self.page.locator('#thermo-dg .thermo-unit')).to_have_text('kcal/mol')
        self.page.keyboard.press('k')
        expect(self.page.locator('#thermo-dg .thermo-unit')).to_have_text('kJ/mol')

    def test_gap_explained_for_condensed_and_ionic(self):
        self.load()
        self.preset('Methane Combustion')
        expect(self.page.locator('#dh-reasons')).to_contain_text('condensation')
        self.preset('Salt Formation')
        expect(self.page.locator('#dh-reasons')).to_contain_text('lattice energy')
        expect(self.page.locator('#dh-reasons')).to_contain_text('atomisation')

    def test_temperature_dependent_k(self):
        self.load()
        self.preset('Ammonia Synthesis')
        dH, dS = -92.22, -198.75
        for T in (298, 600):
            self.slider('#temp-slider', T)
            lnK = -(dH * 1000 - T * dS) / (R * T)
            self.assertAlmostEqual(host(self.page, 'lnK'), lnK, places=6)
        self.slider('#temp-slider', 298)
        self.assertAlmostEqual(math.log10(host(self.page, 'K')), 5.78, delta=0.02)  # Kp ≈ 6 × 10⁵
        expect(self.page.locator('#thermo-crossover')).to_contain_text('464 K')
        self.slider('#temp-slider', 700)
        expect(self.page.locator('#thermo-spont .thermo-value')).to_have_text('Reactants favored')

    def test_delta_cp_toggle(self):
        self.load()
        self.preset('Ammonia Synthesis')
        dH, dS, dCp, T0 = -92.22, -198.75, 2 * 35.06 - 29.13 - 3 * 28.82, 298.15
        expect(self.page.locator('#thermo-dcp .thermo-value')).to_have_text('-45.5')
        self.slider('#temp-slider', 1000)
        constant = host(self.page, 'dG')
        self.assertAlmostEqual(constant, dH - 1000 * dS / 1000, places=6)
        self.page.get_by_role('button', name='With ΔCp').click()
        expect(self.page.locator('.cp-btn[data-cp="1"]')).to_have_attribute('aria-pressed', 'true')
        self.assertTrue(host(self.page, 'cp'))
        dHT = dH + dCp * (1000 - T0) / 1000
        dST = dS + dCp * math.log(1000 / T0)
        self.assertAlmostEqual(host(self.page, 'dG'), dHT - 1000 * dST / 1000, places=6)
        self.assertAlmostEqual(host(self.page, 'lnK'), -(dHT - dST) * 1000 / (R * 1000), places=6)
        expect(self.page.locator('#thermo-cp-line')).to_contain_text('ΔH°(T)')
        expect(self.page.locator('#thermo-crossover')).to_contain_text('With ΔCp')
        expect(self.page).to_have_url(re.compile(r'[?&]cp=1'))
        # The mode survives a reload through the URL.
        self.page.reload()
        self.assertTrue(host(self.page, 'cp'))
        self.page.get_by_role('button', name='Constant', exact=True).click()
        self.assertAlmostEqual(host(self.page, 'dG'), constant, places=6)

    def test_arrhenius_and_catalyst(self):
        self.load()
        self.preset('Hydrogen Peroxide Decomposition')
        k = host(self.page, 'k')
        self.assertAlmostEqual(k / (1e7 * math.exp(-75000 / (R * 298))), 1, places=9)
        self.assertAlmostEqual(host(self.page, 'halfLife'), math.log(2) / k, delta=1e-6 * math.log(2) / k)
        self.page.locator('#kin-cat').check()
        k_cat = host(self.page, 'k')
        self.assertAlmostEqual(k_cat / k, math.exp(19000 / (R * 298)), delta=1)  # ≈ 2140
        expect(self.page.locator('#kin-speed')).to_contain_text('2,140')
        self.page.locator('#kin-order').select_option('2')
        self.assertAlmostEqual(host(self.page, 'halfLife'), 1 / k_cat, delta=1e-9 / k_cat)
        self.page.locator('#kin-order').select_option('0')
        self.assertAlmostEqual(host(self.page, 'halfLife'), 1 / (2 * k_cat), delta=1e-9 / k_cat)
        # Higher temperature speeds the reaction up by the Arrhenius ratio.
        self.page.locator('#kin-order').select_option('1')
        self.slider('#temp-slider', 350)
        ratio = math.exp(56000 / R * (1 / 298 - 1 / 350))
        self.assertAlmostEqual(host(self.page, 'k') / k_cat, ratio, delta=ratio * 1e-9)

    def test_ice_solves_q_equals_k(self):
        self.load()
        self.preset('Ammonia Synthesis')
        self.slider('#temp-slider', 500)
        ice = host(self.page, 'ice')
        lnQ = sum(r['nu'] * r['log10p'] * math.log(10) for r in ice['rows'])
        self.assertAlmostEqual(lnQ, host(self.page, 'lnK'), places=6)
        # Stoichiometric start: p(N₂) = 0.25 bar, p(H₂) = 0.75 bar
        self.assertEqual([round(r['p0'], 4) for r in ice['rows']], [0.25, 0.75, 0])
        expect(self.page.locator('#ice-body tr')).to_have_count(3)
        # Higher pressure pushes N₂ + 3H₂ ⇌ 2NH₃ forward (Le Chatelier).
        before = ice['fraction']
        self.page.locator('#ice-p0').fill('100')
        self.page.locator('#ice-p0').dispatch_event('change')
        self.assertGreater(host(self.page, 'fraction'), before)
        self.preset('Water Formation')
        expect(self.page.locator('#ice-result')).to_contain_text('> 99.9999 %')

    def test_url_state_keyboard_and_reaction(self):
        self.load('?rx=hydrogen-peroxide-decomposition&T=350&cat=1')
        expect(self.page.locator('#eq-text')).to_contain_text('2H₂O₂(l)')
        expect(self.page.locator('#temp-display')).to_have_text('350 K')
        expect(self.page.locator('#kin-cat')).to_be_checked()
        self.page.locator('#lab-canvas').focus()
        self.page.keyboard.press('n')
        expect(self.page.locator('#lab-summary')).to_contain_text('Selected: Oxygen')
        self.page.keyboard.press('r')   # reduced motion: completes at once
        expect(self.page.locator('#lab-summary')).to_contain_text('Reacted')
        expect(self.page.locator('#energy-label')).to_have_text('ΔH° = -196 kJ/mol')
        self.page.keyboard.press('c')
        expect(self.page.locator('#kin-cat')).not_to_be_checked()
        expect(self.page).not_to_have_url(__import__('re').compile('cat=1'))
        canvas = self.page.locator('#lab-canvas')
        expect(canvas).to_have_attribute('role', 'application')
        self.assertTrue(canvas.get_attribute('aria-label'))

    def test_render_loop_idles(self):
        self.page.add_init_script(
            'window.__raf = 0; const _r = window.requestAnimationFrame.bind(window);'
            'window.requestAnimationFrame = cb => { window.__raf++; return _r(cb); };')
        self.load(reduced=False)
        self.preset('Hydrogen Chloride')
        self.page.locator('#btn-react').click()
        expect(self.page.locator('#lab-summary')).to_contain_text('Reacted', timeout=8000)
        self.page.wait_for_timeout(2500)   # let particles fade out
        n = self.page.evaluate('window.__raf')
        self.page.wait_for_timeout(800)
        self.assertEqual(self.page.evaluate('window.__raf'), n)

    def test_phone_layout(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.load('?rx=ammonia-synthesis')
        self.page.wait_for_timeout(200)
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), 390)
        expect(self.page.locator('#kinetics-chart')).to_be_visible()


if __name__ == '__main__':
    unittest.main()

"""Atomic orbital viewer (viewer.html + main.js + orbitals/). Run: python3 tests/test_viewer.py"""

import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402

BOHR_PM = 52.917721


class ViewerTest(ChemTestCase):
    def host(self, name):
        return self.page.evaluate('n => window.ChemVerseHost.get(n)', name)

    def ready(self, path='viewer.html'):
        self.open(path)
        self.page.wait_for_function('() => window.ChemVerseHost && window.ChemVerseHost.get("subshell")')

    def pick(self, label):
        self.page.locator(f'#subshell-buttons [data-subshell="{label}"]').click()

    def test_slater_zeff_textbook_values(self):
        self.ready()
        # Carbon 2p: Z_eff = 6 − (3 × 0.35 + 2 × 0.85) = 3.25
        expect(self.page.locator('#slater-subshell')).to_contain_text('2p')
        expect(self.page.locator('#zeff-readout')).to_contain_text('3.25')
        self.page.locator('#element-select').select_option('30')
        self.pick('4s')
        expect(self.page.locator('#zeff-readout')).to_contain_text('4.35')  # Zn 4s
        self.pick('3d')
        expect(self.page.locator('#zeff-readout')).to_contain_text('8.85')  # Zn 3d
        self.assertAlmostEqual(self.host('Zeff'), 8.85, places=6)
        # ⟨r⟩ = a0 (3n² − l(l+1)) / (2 Z_eff)
        self.assertAlmostEqual(self.host('meanRadius'), (27 - 6) / (2 * 8.85) * BOHR_PM, places=6)
        # Slater energy ε = −13.6057 (Z_eff/n*)², n* = 3 for 3d
        self.assertAlmostEqual(self.host('energy'), -13.605693 * (8.85 / 3) ** 2, places=4)
        self.assertEqual(self.page.locator('#slater-rows tr').count(), 7)

    def test_size_depends_on_zeff(self):
        self.ready('viewer.html?z=1')
        r_h = self.host('meanRadius')
        self.assertAlmostEqual(r_h, 1.5 * BOHR_PM, places=6)
        self.ready('viewer.html?z=92&hl=1s')
        # U 1s: Z_eff = 92 − 0.30 = 91.7, so it is ~92 times smaller than H 1s.
        self.assertAlmostEqual(self.host('Zeff'), 91.7, places=6)
        self.assertAlmostEqual(r_h / self.host('meanRadius'), 91.7, places=4)

    def test_ionisation_energy_and_nodes(self):
        self.ready('viewer.html?z=2')
        # He: IE = 2·13.6057·1.7² − 13.6057·2² = 24.22 eV
        expect(self.page.locator('#ie-slater')).to_have_text('24.2 eV')
        self.ready('viewer.html?z=11&hl=3s')
        # Na 3s: Z_eff = 11 − (8·0.85 + 2) = 2.2; H-like 3s nodes at 1.902 and 7.098 a0, divided by Z_eff
        self.assertAlmostEqual(self.host('Zeff'), 2.2, places=6)
        nodes = self.host('nodePositions')
        self.assertEqual(len(nodes), 2)
        self.assertAlmostEqual(nodes[0], (4.5 - 1.5 * 3 ** 0.5) / 2.2 * 1, places=4)
        self.assertAlmostEqual(nodes[1], (4.5 + 1.5 * 3 ** 0.5) / 2.2, places=4)
        expect(self.page.locator('#nodes-readout')).to_have_text('2 radial, 0 angular')
        expect(self.page.locator('#radial-summary')).to_contain_text('2 radial nodes')
        plot = self.page.locator('#radial-plot')
        expect(plot).to_have_attribute('role', 'img')

    def test_real_and_complex_orbitals(self):
        self.ready('viewer.html?z=26&hl=3d')
        expect(self.page.locator('#subshell-buttons [data-subshell="3d"]')).to_have_attribute('aria-pressed', 'true')
        self.assertIn('3dxy', self.host('orbitals'))
        self.page.locator('#orbital-complex').click()
        expect(self.page.locator('#orbital-complex')).to_have_attribute('aria-pressed', 'true')
        self.assertIn('3d, mₗ = +2', self.host('orbitals'))
        self.page.wait_for_function('() => location.search.includes("complex=1")')
        self.page.locator('body').press('c')
        expect(self.page.locator('#orbital-real')).to_have_attribute('aria-pressed', 'true')

    def test_keyboard_and_url_state(self):
        self.ready()
        self.page.locator('body').press(']')
        expect(self.page.locator('#element-symbol')).to_have_text('N')
        self.page.locator('body').press('[')
        self.page.locator('body').press('[')
        expect(self.page.locator('#element-symbol')).to_have_text('B')
        self.page.wait_for_function('() => location.search.includes("z=5")')
        canvas = self.page.locator('#canvas-container canvas')
        expect(canvas).to_have_attribute('role', 'application')
        self.page.locator('body').press('ArrowLeft')
        self.page.locator('body').press('+')

    def test_phone_layout_has_no_horizontal_scroll(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.ready('viewer.html?z=92')
        width = self.page.evaluate('() => document.documentElement.scrollWidth')
        self.assertLessEqual(width, 390)

    def test_webgl_fallback(self):
        self.page.add_init_script("""
            const orig = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
                return /webgl/.test(type) ? null : orig.call(this, type, ...rest);
            };
        """)
        self.ready('viewer.html?z=24')
        expect(self.page.locator('#webgl-fallback')).to_be_visible()
        expect(self.page.locator('#electron-config-text')).to_contain_text('4s¹ 3d⁵')
        self.assertGreater(self.host('Zeff'), 0)


if __name__ == '__main__':
    unittest.main()

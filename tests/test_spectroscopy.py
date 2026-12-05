"""Spectroscopy tool (IR, NMR, UV-Vis/Beer–Lambert, EI-MS). Run: python3 tests/test_spectroscopy.py"""

import re
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402


class SpectroscopyTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.console_errors = []
        self.page.on('console', lambda m: m.type == 'error' and self.console_errors.append(m.text))

    def tearDown(self):
        real = [e for e in self.console_errors if 'ERR_FAILED' not in e and 'net::' not in e]
        self.assertEqual(real, [])
        super().tearDown()

    def js(self, expr):
        return self.page.evaluate(expr)

    def test_ir_band_list_with_fingerprint_and_buttons(self):
        self.open('spectroscopy.html?molecule=ethyl-acetate')
        rows = self.page.locator('#peak-table button.peak-row')
        expect(rows).to_have_count(9)
        expect(rows.nth(2)).to_contain_text('1742 cm⁻¹')
        expect(self.page.locator('#peak-table')).to_contain_text('1240 cm⁻¹')
        rows.nth(5).click()
        expect(rows.nth(5)).to_have_attribute('aria-pressed', 'true')
        expect(self.page.locator('#peak-info')).to_contain_text('fingerprint region')
        # keyboard: canvas arrows move along the reversed axis, N steps the list
        canvas = self.page.locator('#spectrum-canvas')
        expect(canvas).to_have_attribute('role', 'application')
        self.assertTrue(canvas.get_attribute('aria-label'))
        canvas.focus()
        self.page.keyboard.press('ArrowRight')
        expect(self.page.locator('#peak-info')).to_contain_text('1048 cm⁻¹')
        self.page.locator('body').click(position={'x': 2, 'y': 2})
        self.page.keyboard.press('n')
        expect(rows.nth(7)).to_have_attribute('aria-pressed', 'true')
        expect(self.page.locator('#spectrum-summary')).to_contain_text('Selected: 938 cm⁻¹')
        # diagnostic groups listed, CH bends are not
        fg = self.page.locator('#fg-list')
        expect(fg).to_contain_text('C=O (ester)')
        expect(fg).to_contain_text('C-O')
        expect(fg).not_to_contain_text('C-H bend')

    def test_h1_nmr_multiplets_and_integration(self):
        self.open('spectroscopy.html?molecule=ethyl-acetate&mode=h1')
        rows = self.page.locator('#peak-table .peak-row')
        expect(rows).to_have_count(3)
        expect(rows.nth(0)).to_contain_text('δ 4.12')
        expect(rows.nth(0)).to_contain_text('q, J = 7.1 Hz')
        expect(rows.nth(0)).to_contain_text('2H')
        expect(rows.nth(1)).to_contain_text('· s')
        expect(rows.nth(2)).to_contain_text('t, J = 7.1 Hz')
        self.assertEqual([m['n'] for m in self.js("ChemSpectro.data('ethyl-acetate').h1")], [2, 3, 3])
        # n + 1 rule: quartet 1:3:3:1 spaced by J
        lines = self.js("ChemSpectro.multipletLines({n: 2, J: [[3, 7.1]]})")
        heights = [h / lines[0][1] for _, h in lines]
        self.assertEqual([round(h, 6) for h in heights], [1, 3, 3, 1])
        self.assertAlmostEqual(lines[1][0] - lines[0][0], 7.1, places=6)
        self.assertAlmostEqual(sum(h for _, h in lines), 2.0, places=9)
        # td for the propargylic CH2 of 1-hexyne: 6 lines
        self.assertEqual(self.js("ChemSpectro.multiplicity(ChemSpectro.data('1-hexyne').h1[0])"), 'td')
        self.assertEqual(len(self.js("ChemSpectro.multipletLines(ChemSpectro.data('1-hexyne').h1[0])")), 6)
        self.assertEqual(self.js("ChemSpectro.multiplicity({n:1, br: 8})"), 'br s')
        # frequency selector persists to the URL
        self.page.locator('#nmr-freq').select_option('60')
        expect(self.page).to_have_url(re.compile(r'mhz=60'))

    def test_c13_one_line_per_unique_carbon(self):
        for mol, n in [('ethyl-acetate', 4), ('benzene', 1), ('aniline', 4), ('1-hexyne', 6), ('acetone', 2)]:
            self.open(f'spectroscopy.html?molecule={mol}&mode=c13')
            expect(self.page.locator('#peak-table .peak-row')).to_have_count(n)
        self.open('spectroscopy.html?molecule=acetone&mode=c13')
        expect(self.page.locator('#peak-table .peak-row').first).to_contain_text('δ 206.7')

    def test_mass_spectra_and_isotope_patterns(self):
        self.open('spectroscopy.html?molecule=chloroform&mode=ms')
        for mid in self.js('ChemSpectro.molecules'):
            d = self.js(f"ChemSpectro.data('{mid}')")
            self.assertEqual(self.js(f"ChemSpectro.massSpectrum('{mid}').M"), self.js(f"ChemSpectro.nominalMass('{d['msFrag'][0][0]}')"), mid)
        cl3 = self.js("ChemSpectro.isotopePattern('CCl3')")
        ratio = [round(100 * cl3[k] / cl3[0]) for k in (0, 2, 4, 6)]
        self.assertEqual(ratio, [100, 96, 31, 3])
        br = self.js("ChemSpectro.isotopePattern('C2H5Br')")
        self.assertAlmostEqual(br[2] / br[0], 0.4931 / 0.5069, delta=0.005)
        bz = self.js("ChemSpectro.isotopePattern('C6H6')")
        self.assertAlmostEqual(100 * bz[1] / bz[0], 6 * 1.0816 + 6 * 0.0115, delta=0.05)
        # base peak 83 (CHCl2+) = 100 %, with 85 ≈ 64 %
        peaks = dict(self.js("[...ChemSpectro.massSpectrum('chloroform').peaks]"))
        self.assertAlmostEqual(peaks['83'] if '83' in peaks else peaks[83], 100, delta=0.5)
        self.assertAlmostEqual(peaks.get(85, peaks.get('85')), 64, delta=1.5)
        expect(self.page.locator('#peak-table')).to_contain_text('m/z 118')
        expect(self.page.locator('#peak-table')).to_contain_text('118/120/122/124')
        self.open('spectroscopy.html?molecule=bromoethane&mode=ms')
        expect(self.page.locator('#peak-table')).to_contain_text('108/110 = 100:97')

    def test_uv_epsilon_and_beer_lambert(self):
        self.open('spectroscopy.html?molecule=acetone&mode=uv')
        expect(self.page.get_by_text('279 nm', exact=True)).to_be_visible()
        expect(self.page.locator('#peak-table')).to_contain_text('ε 15')
        self.page.locator('#btn-uv-quant').click()
        expect(self.page.locator('#quant-panel')).to_be_visible()
        for l in ('1', '2'):
            self.page.locator('#path-length').select_option(l)
            cal = self.js(f"ChemSpectro.beerLambert('benzene', {l}, 3)")
            self.assertAlmostEqual(cal['slope'] / (204 * float(l)), 1, delta=0.02)
            self.assertGreater(cal['r2'], 0.995)
            self.assertAlmostEqual(cal['cCalc'] / cal['cTrue'], 1, delta=0.02)
        # acetone, ℓ = 2 cm: the UI fit matches A = εℓc and accepts the computed answer
        self.assertAlmostEqual(float(self.page.locator('#fit-slope').inner_text().split()[0]) / 30, 1, delta=0.02)
        a_unknown = float(self.page.locator('#unknown-abs').inner_text())
        cal = self.js("ChemSpectro.beerLambert('acetone', 2, 1)")
        self.assertAlmostEqual(cal['Au'], a_unknown, places=3)
        self.page.locator('#unknown-guess').fill(f"{cal['cCalc']:.4g}")
        self.page.get_by_role('button', name='Check').click()
        expect(self.page.locator('#quant-feedback')).to_contain_text('Correct')
        self.page.locator('#btn-new-unknown').click()
        expect(self.page).to_have_url(re.compile(r'[?&]u=2'))
        # stray light: A saturates below the ideal εℓc at very high absorbance
        self.assertLess(self.js("ChemSpectro.beerLambert('butadiene', 5, 1).stds[4].A"), 5 * 0.95)

    def test_mode_shortcuts_and_mobile_layout(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.open('spectroscopy.html?molecule=aniline')
        self.assertLessEqual(self.js('document.documentElement.scrollWidth'), 390)
        self.page.keyboard.press('h')
        expect(self.page.locator('#btn-h1')).to_have_attribute('aria-pressed', 'true')
        self.page.keyboard.press('m')
        expect(self.page.locator('#btn-ms')).to_have_attribute('aria-pressed', 'true')
        expect(self.page.locator('#spectrum-summary')).to_contain_text('m/z 93')
        self.page.keyboard.press('b')
        expect(self.page.locator('#quant-panel')).to_be_visible()
        self.assertLessEqual(self.js('document.documentElement.scrollWidth'), 390)

    def test_host_adapter_and_investigation(self):
        self.open('spectroscopy.html')
        self.js("ChemVerseHost.set('molecule', 'acetic-acid')")
        self.assertEqual(self.js("ChemVerseHost.get('carbonyl')"), 1712)
        self.assertTrue(self.js("ChemVerseHost.get('hasOH')"))
        self.assertIn('O-H (acid)', self.js("ChemVerseHost.get('functionalGroups')"))
        self.js("ChemVerseHost.set('hideName', true)")
        expect(self.page.locator('#spec-title')).to_have_text('Unknown compound')
        self.open('spectroscopy.html?investigation=ir-functional-group&seed=4')
        expect(self.page.locator('#spec-title')).to_have_text('Unknown compound', timeout=5000)
        self.assertIn(self.js("ChemVerseHost.get('molecule')"),
                      ['acetic-acid', 'acetaldehyde', 'ethyl-acetate', 'acetonitrile', 'aniline', 'ethanol'])


    def test_ir_investigation_setup_masks_unknown(self):
        # investigations/ir-functional-group.json sets hideName in its setup.
        self.open('spectroscopy.html?investigation=ir-functional-group&seed=5')
        self.page.wait_for_function('() => window.ChemVerseHost && ChemVerseHost.get("blind") === true', timeout=8000)
        expect(self.page.locator('#spec-title')).to_have_text('Unknown compound')
        self.assertTrue(self.page.locator('#functional-groups').is_hidden())


if __name__ == '__main__':
    unittest.main()

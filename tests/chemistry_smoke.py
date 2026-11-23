"""Run with python3 tests/chemistry_smoke.py (Playwright and Chromium required)."""

import os
import shutil
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class ChemistrySmoke(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = partial(QuietHandler, directory=str(Path(__file__).resolve().parents[1]))
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
        cls.addClassCleanup(cls.server.server_close)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.shutdown)
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        executable = os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')
        cls.browser = playwright.chromium.launch(
            executable_path=executable, args=['--enable-unsafe-swiftshader']
        )
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page()
        self.addCleanup(self.page.close)
        self.page.route('https://**/*', lambda route: route.abort())
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def open(self, path):
        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/{path}')

    def slider(self, selector, value):
        self.page.locator(selector).evaluate(
            '(el, value) => { el.value = value; el.dispatchEvent(new Event("input")); }', value
        )

    def test_titration(self):
        self.open('titration.html')
        ph = self.page.locator('#ph-val')
        expect(ph).to_have_text('1.00')
        for _ in range(5):
            self.page.locator('#btn-add-5').click()
        expect(ph).to_have_text('7.00')
        expect(self.page.locator('#vol-added')).to_have_text('25.00 mL')
        self.page.locator('#btn-add-5').click()
        expect(ph).to_have_text('11.96')

        self.page.locator('#analyte-select').select_option('acetic')
        expect(self.page.locator('#titrant-select option')).to_have_count(1)
        expect(self.page.locator('#titrant-select')).to_have_value('naoh')
        expect(ph).to_have_text('2.88')
        self.page.locator('#btn-add-drop').click()
        self.assertGreater(float(ph.inner_text()), 2.88)
        expect(self.page.locator('#eq-ph')).to_have_text('8.72')

        self.page.locator('#analyte-select').select_option('nh3')
        expect(self.page.locator('#titrant-select')).to_have_value('hcl-t')
        expect(self.page.locator('#eq-ph')).to_have_text('5.28')

    def test_nernst_and_balancing(self):
        self.open('electrochem.html')
        self.page.locator('#anode-select').select_option('6')
        cathode = self.page.locator('#cathode-select')
        cathode.select_option('13')
        self.slider('#nernst-cathode-conc', -2)
        expect(self.page.locator('#nernst-ecell')).to_have_text('1.4417 V')
        expect(self.page.locator('#anode-eq')).to_have_text('Zn → Zn²⁺ + 2e⁻')
        cathode.select_option('11')
        expect(self.page.locator('#overall-eq')).to_have_text('Zn + 2H⁺ → Zn²⁺ + H₂')
        expect(self.page.locator('#nernst-ecell')).to_have_text('0.6417 V')

    def test_standard_thermochemistry(self):
        self.open('reaction-lab.html')
        self.page.get_by_role('button', name='Water Formation', exact=False).click()
        expect(self.page.locator('#eq-text')).to_contain_text('2H₂O(g)')
        expect(self.page.locator('#thermo-dg .thermo-value')).to_have_text('-109.3')
        expect(self.page.locator('#thermo-spont .thermo-value')).to_have_text('Products favored')

    def test_organic_presets(self):
        self.open('organic.html')
        for preset, expected in [('benzene', 'benzene'), ('acetone', 'propan-2-one'),
                                 ('acetic-acid', 'ethanoic acid'), ('ethanol', 'ethanol')]:
            self.page.locator(f'[data-preset="{preset}"]').click()
            expect(self.page.locator('#iupac-name')).to_have_text(expected)
            if preset == 'benzene':
                expect(self.page.locator('#fg-detected')).to_have_text('Aromatic ring')
            if preset == 'acetic-acid':
                expect(self.page.locator('#fg-detected')).to_contain_text('Carboxylic acid')

    def test_mechanism_and_crystal(self):
        self.open('mechanisms.html')
        self.page.get_by_role('button', name='SN1', exact=False).click()
        for _ in range(3):
            self.page.locator('#btn-next').click()
        expect(self.page.locator('#step-name')).to_have_text('Step 4: Achiral product')
        self.open('crystal.html')
        self.page.get_by_role('button', name='Hexagonal Close-Packed', exact=False).click()
        expect(self.page.locator('#crys-notes')).to_contain_text('c/a ≈ 1.633')

    def test_spectroscopy_is_schematic(self):
        self.open('spectroscopy.html')
        expect(self.page.get_by_text('These schematic traces', exact=False)).to_be_visible()
        self.page.get_by_role('button', name='Acetone', exact=False).click()
        self.page.locator('#btn-uv').click()
        expect(self.page.get_by_text('279 nm', exact=True)).to_be_visible()

    def test_guided_investigation(self):
        self.open('index.html')
        self.page.get_by_role('link', name='Run the titration investigation').click()
        expect(self.page.locator('#analyte-conc-val')).to_have_text('Unknown')
        expect(self.page.locator('#eq-point')).to_be_hidden()
        expect(self.page.locator('#btn-add-5')).to_be_disabled()
        self.page.locator('#predicted-volume').fill('22')
        self.page.get_by_role('button', name='Record prediction').click()
        self.page.locator('#measured-volume').fill('20')
        self.page.get_by_role('button', name='Record measurement').click()
        expect(self.page.locator('#investigation-feedback')).to_contain_text('Continue the titration')
        for _ in range(4):
            self.page.locator('#btn-add-5').click()
        expect(self.page.locator('#ph-val')).to_have_text('7.00')
        self.page.get_by_role('button', name='Record measurement').click()
        self.page.locator('#mole-relationship').select_option('double')
        self.page.locator('#calculated-concentration').fill('0.080')
        self.page.get_by_role('button', name='Check my calculation').click()
        expect(self.page.locator('#investigation-feedback')).to_contain_text('One mole')
        self.page.locator('#mole-relationship').select_option('equal')
        self.page.get_by_role('button', name='Check my calculation').click()
        expect(self.page.locator('#investigation-feedback')).to_contain_text('Correct. The acid is 0.080 M')
        self.page.get_by_role('link', name='Free exploration').click()
        expect(self.page.locator('#analyte-conc')).to_be_enabled()

    def test_molecule_handoffs_and_offline_export(self):
        self.open('organic.html?molecule=acetone')
        expect(self.page.locator('#iupac-name')).to_have_text('propan-2-one')
        self.page.get_by_role('link', name='View in 3D').click()
        expect(self.page.locator('#info-name')).to_have_text('Acetone')
        self.page.get_by_role('link', name='Compare IR bands').click()
        expect(self.page.locator('#spec-title')).to_have_text('Acetone')
        self.page.get_by_text('Compare with measured IR', exact=True).click()
        expect(self.page.locator('#reference-source')).to_have_attribute('href', 'https://webbook.nist.gov/cgi/cbook.cgi?ID=C67641&Mask=80#IR-Spec')
        self.page.get_by_role('link', name='Open in Organic Builder').click()
        expect(self.page.locator('#iupac-name')).to_have_text('propan-2-one')
        self.open('titration.html')
        self.page.get_by_text('Model & sources', exact=True).click()
        expect(self.page.get_by_text('Worked example', exact=True)).to_be_visible()
        with self.page.expect_download() as download:
            self.page.locator('#export-btn').click()
        self.assertTrue(download.value.suggested_filename.endswith('.png'))

    def test_mobile_canvas_and_keyboard_controls(self):
        mobile = self.browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
        self.addCleanup(mobile.close)
        mobile.route('https://**/*', lambda route: route.abort())
        mobile.on('pageerror', lambda error: self.errors.append(str(error)))
        base = f'http://127.0.0.1:{self.server.server_port}'
        mobile.goto(base + '/organic.html')
        mobile.locator('#btn-clear').tap()
        mobile.locator('#org-element').select_option('O')
        mobile.locator('#org-canvas').tap(position={'x': 84, 'y': 85})
        mobile.locator('#org-element').select_option('C')
        mobile.locator('#org-add').press('Enter')
        expect(mobile.locator('#org-summary')).to_have_text('2 atoms, 1 bonds.')
        mobile.locator('#org-selected').select_option('0')
        mobile.locator('#org-bond-order').select_option('2')
        mobile.locator('#org-connect').press('Enter')
        expect(mobile.locator('#org-summary')).to_contain_text('Selected atom 1: O')
        mobile.locator('#org-canvas').press('ArrowRight')
        expect(mobile.locator('#org-summary')).to_contain_text('Moved atom 1')
        mobile.locator('#org-canvas').press('Delete')
        expect(mobile.locator('#org-summary')).to_have_text('1 atoms, 0 bonds.')
        self.assertLessEqual(mobile.evaluate('document.documentElement.scrollWidth'), 390)

        mobile.goto(base + '/reaction-lab.html')
        mobile.locator('#lab-element').select_option('8')
        mobile.locator('#lab-canvas').tap(position={'x': 86, 'y': 88})
        expect(mobile.locator('#lab-summary')).to_contain_text('Selected: Oxygen')
        mobile.locator('#lab-add').press('Enter')
        expect(mobile.locator('#lab-summary')).to_contain_text('2 atoms')
        mobile.locator('#lab-canvas').press('ArrowDown')
        expect(mobile.locator('#lab-summary')).to_contain_text('Moved Oxygen')
        mobile.locator('#lab-remove').press('Enter')
        expect(mobile.locator('#lab-summary')).to_contain_text('1 atoms')
        self.assertLessEqual(mobile.evaluate('document.documentElement.scrollWidth'), 390)

    def test_webgl_models(self):
        self.open('viewer.html?z=24')
        expect(self.page.locator('#electron-config-text')).to_contain_text('4s¹ 3d⁵')
        self.page.locator('#element-select').select_option('29')
        expect(self.page.locator('#electron-config-text')).to_contain_text('4s¹ 3d¹⁰')
        self.page.locator('#stylized-orbitals').check()
        self.open('mol3d.html')
        self.page.get_by_role('button', name='Hydrogen Fluoride', exact=False).click()
        angle = self.page.locator('.info-item').filter(has_text='Bond Angle').locator('.info-item-value')
        expect(angle).to_have_text('—')
        self.page.get_by_role('button', name='Ozone', exact=False).click()
        expect(angle).to_have_text('116.8°')


if __name__ == '__main__':
    unittest.main()

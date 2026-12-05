"""Periodic table: heatmaps, trend plot, details, keyboard and phone layout.
Run: python3 tests/test_periodic_table.py"""

import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402


class PeriodicTableTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.console_errors = []
        self.page.on('console', lambda m: m.type == 'error' and self.console_errors.append(m.text))

    def tearDown(self):
        real = [e for e in self.console_errors if 'ERR_FAILED' not in e]
        self.assertEqual(real, [])
        super().tearDown()

    def prop(self, key, sym):
        return self.page.evaluate(f'ChemVerseHost.get("{key}_{sym}")')

    def test_property_data_textbook_values(self):
        self.open('periodic-table.html')
        p = self.page
        self.assertEqual(p.evaluate('ChemElementProps.count'), 118)
        self.assertEqual(self.prop('en', 'F'), 3.98)
        self.assertEqual(self.prop('en', 'Cs'), 0.79)
        self.assertIsNone(self.prop('en', 'Ne'))
        self.assertAlmostEqual(self.prop('ie', 'H'), 1312.0, delta=0.5)   # 13.598 eV
        self.assertAlmostEqual(self.prop('ie', 'He'), 2372.3, delta=0.5)
        self.assertAlmostEqual(self.prop('ea', 'Cl'), 348.6, delta=0.5)   # largest EA
        self.assertIsNone(self.prop('ea', 'N'))                           # unbound anion
        self.assertEqual(self.prop('r', 'C'), 76)
        self.assertAlmostEqual(self.prop('rho', 'Os'), 22.59, places=2)
        self.assertAlmostEqual(self.prop('mp', 'W'), 3695, delta=1)
        self.assertIsNone(self.prop('mp', 'Og'))
        # Period-3 IE1 trend with the Al and S dips
        ie = [self.prop('ie', s) for s in ['Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar']]
        self.assertLess(ie[2], ie[1])
        self.assertLess(ie[5], ie[4])
        self.assertLess(ie[0], ie[-1])
        # Radius grows down group 1, shrinks across period 2
        radii = [self.prop('r', s) for s in ['Li', 'Na', 'K', 'Rb', 'Cs']]
        self.assertEqual(radii, sorted(radii))
        self.assertGreater(self.prop('r', 'Li'), self.prop('r', 'F'))
        # Every value is either null or a finite number of the right sign
        bad = p.evaluate('''() => { const out = [];
            for (let z = 1; z <= 118; z++) for (const k of ChemElementProps.keys) {
                const v = ChemElementProps.get(z, k);
                if (v !== null && !(Number.isFinite(v) && (k === 'ea' || v > 0))) out.push(z + k); }
            return out; }''')
        self.assertEqual(bad, [])

    def test_electron_configurations(self):
        self.open('periodic-table.html')
        cfg = lambda z: self.page.evaluate(f'PeriodicTable.configuration({z}).short')
        self.assertEqual(cfg(1), '1s¹')
        self.assertEqual(cfg(8), '[He] 2s² 2p⁴')
        self.assertEqual(cfg(24), '[Ar] 3d⁵ 4s¹')
        self.assertEqual(cfg(26), '[Ar] 3d⁶ 4s²')
        self.assertEqual(cfg(29), '[Ar] 3d¹⁰ 4s¹')
        self.assertEqual(cfg(46), '[Kr] 4d¹⁰')
        self.assertEqual(cfg(64), '[Xe] 4f⁷ 5d¹ 6s²')
        self.assertEqual(cfg(79), '[Xe] 4f¹⁴ 5d¹⁰ 6s¹')
        self.assertEqual(cfg(103), '[Rn] 5f¹⁴ 7s² 7p¹')
        full = self.page.evaluate('PeriodicTable.configuration(26).full')
        self.assertEqual(full, '1s² 2s² 2p⁶ 3s² 3p⁶ 3d⁶ 4s²')

    def test_heatmap_legend_and_url_state(self):
        self.open('periodic-table.html')
        p = self.page
        legend = p.locator('#heat-legend')
        expect(legend).to_be_hidden()
        p.locator('#color-mode').select_option('ie')
        expect(legend).to_be_visible()
        expect(p.locator('#heat-title')).to_contain_text('First ionisation energy')
        expect(p.locator('#heat-source')).to_contain_text('Helium')
        expect(p.locator('#heat-bar')).to_have_attribute('aria-label', 'Colour scale from pale blue for low values (376) to dark blue for high values (2,370)')
        he = p.locator('.element-tile[data-z="2"]')
        cs = p.locator('.element-tile[data-z="55"]')
        self.assertIn('2372 kJ/mol', he.get_attribute('aria-label').replace(',', ''))
        dark = he.evaluate('e => getComputedStyle(e).getPropertyValue("--heat").trim()')
        light = cs.evaluate('e => getComputedStyle(e).getPropertyValue("--heat").trim()')
        self.assertEqual(dark.lower(), '#1c3592')
        self.assertEqual(light.lower(), '#f1f4ff')
        # The trend plot follows the colour mode; state goes to the URL
        expect(p.locator('#trend-prop')).to_have_value('ie')
        p.wait_for_timeout(400)
        self.assertIn('color=ie', p.url)
        # Unbound anions are marked in electron-affinity mode
        p.locator('#color-mode').select_option('ea')
        expect(p.locator('#key-unbound')).to_be_visible()
        expect(p.locator('.element-tile[data-z="7"]')).to_have_class('element-tile cv-compact unbound')

    def test_trend_plot_highlight_and_keyboard(self):
        self.open('periodic-table.html?prop=r&hl=g1')
        p = self.page
        canvas = p.locator('#trend-canvas')
        expect(canvas).to_have_attribute('role', 'application')
        summary = p.locator('#trend-summary')
        expect(summary).to_contain_text('Group 1 (alkali metals) highlighted: H 31, Li 128, Na 166, K 203, Rb 220, Cs 244, Fr 260')
        expect(summary).to_contain_text('increases')
        self.assertEqual(p.evaluate('ChemVerseHost.get("hlTrend")'), 'increases')
        p.locator('#trend-hl').select_option('p2')
        expect(summary).to_contain_text('Period 2 highlighted')
        expect(summary).to_contain_text('decreases')
        self.assertEqual(p.locator('.element-tile.in-highlight').count(), 8)
        canvas.focus()
        p.keyboard.press('Home')
        expect(p.locator('#trend-readout')).to_contain_text('Lithium (Z = 3): atomic radius 128 pm')
        p.keyboard.press('ArrowRight')
        expect(p.locator('#trend-readout')).to_contain_text('Beryllium')
        expect(p.locator('#detail-body')).to_contain_text('[He] 2s²')

    def test_filters_are_toggle_buttons_and_shortcuts(self):
        self.open('periodic-table.html')
        p = self.page
        halogen = p.locator('.legend-item[data-cat="halogen"]')
        expect(halogen).to_have_attribute('aria-pressed', 'false')
        halogen.click()
        expect(halogen).to_have_attribute('aria-pressed', 'true')
        expect(p.locator('.legend-item[data-cat=""]')).to_have_attribute('aria-pressed', 'false')
        self.assertEqual(p.locator('.element-tile[data-z]:not(.dimmed)').count(), 6)
        expect(p.locator('#table-status')).to_have_text('6 elements match.')
        p.locator('body').press('Escape')
        expect(halogen).to_have_attribute('aria-pressed', 'false')
        p.locator('body').press('/')
        expect(p.locator('#element-search')).to_be_focused()
        p.keyboard.type('Fe')
        p.keyboard.press('Enter')
        expect(p.locator('#detail-body')).to_contain_text('Iron')
        labels = [s['label'] for s in p.evaluate('ChemVerse.shortcuts.list()')]
        self.assertIn('/', labels)
        self.assertIn('Escape', labels)

    def test_tile_keyboard_focus_card_and_detail_links(self):
        self.open('periodic-table.html')
        p = self.page
        tile_h = p.locator('.element-tile[data-z="1"]')
        expect(tile_h).to_have_attribute('tabindex', '0')
        tile_h.focus()
        expect(p.locator('#hover-card')).to_have_class('hover-card glass-dark visible')
        expect(p.locator('#hc-name')).to_have_text('Hydrogen')
        p.keyboard.press('ArrowDown')
        expect(p.locator('.element-tile[data-z="3"]')).to_be_focused()
        p.keyboard.press('ArrowRight')
        p.keyboard.press('ArrowDown')
        expect(p.locator('.element-tile[data-z="12"]')).to_be_focused()
        p.keyboard.press('Enter')
        expect(p.locator('#detail-body .detail-name')).to_have_text('Magnesium')
        expect(p.locator('#link-viewer')).to_have_attribute('href', 'viewer.html?z=12')
        expect(p.locator('#link-config')).to_have_attribute('href', 'viewer.html?z=12#config-banner')
        expect(p.locator('#link-crystal')).to_have_attribute('href', 'crystal.html?structure=hcp')
        # Nonmetals get no crystal link
        p.locator('.element-tile[data-z="8"]').click()
        expect(p.locator('#link-crystal')).to_have_count(0)
        expect(p.locator('#detail-body dd[data-prop="ea"]')).to_have_text('141 kJ/mol')

    def test_phone_layout_has_no_horizontal_scroll(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.open('periodic-table.html?color=rho&z=80')
        p = self.page
        p.wait_for_timeout(200)
        self.assertLessEqual(p.evaluate('document.documentElement.scrollWidth'), 390)
        expect(p.locator('#detail-body')).to_contain_text('no stable anion')
        box = p.locator('.legend-item').first.bounding_box()
        self.assertGreaterEqual(box['height'], 44)

    def test_investigation_host(self):
        self.open('periodic-table.html')
        p = self.page
        p.evaluate('() => { window._n = 0; ChemVerseHost.on("change", () => { window._n++; }); }')
        p.evaluate('ChemVerseHost.set("symbol", "Cl")')
        self.assertEqual(p.evaluate('ChemVerseHost.get("z")'), 17)
        p.evaluate('ChemVerseHost.set("prop", "ea")')
        self.assertAlmostEqual(p.evaluate('ChemVerseHost.get("value")'), 348.58, places=2)
        p.evaluate('ChemVerseHost.set("highlight", "g17")')
        self.assertEqual(p.evaluate('ChemVerseHost.get("hlSymbols")'), ['F', 'Cl', 'Br', 'I', 'At'])
        self.assertGreaterEqual(p.evaluate('window._n'), 3)

    def test_periodic_trend_investigation_names_match_adapter(self):
        # The investigation JSON reads host.selected / host.selectedValue and sets
        # 'property' with descriptive names; the adapter must answer to all of them.
        self.open('periodic-table.html?investigation=periodic-trend&seed=3')
        p = self.page
        p.wait_for_function('() => !!window.ChemInvestigate')
        p.evaluate('ChemVerseHost.set("property", "ionizationEnergy")')
        self.assertEqual(p.evaluate('ChemVerseHost.get("prop")'), 'ie')
        p.evaluate('ChemVerseHost.set("symbol", "Na")')
        self.assertEqual(p.evaluate('ChemVerseHost.get("selected")'), 'Na')
        self.assertAlmostEqual(p.evaluate('ChemVerseHost.get("selectedValue")'), 495.8, delta=1)
        p.evaluate('ChemVerseHost.set("property", "electronegativity")')
        self.assertEqual(p.evaluate('ChemVerseHost.get("prop")'), 'en')
        self.assertAlmostEqual(p.evaluate('ChemVerseHost.get("selectedValue")'), 0.93, places=2)
        # Every hostValues name declared by the definition resolves on this page.
        names = p.evaluate('''async () => {
            const def = await (await fetch('investigations/periodic-trend.json')).json();
            return Object.entries(def.hostValues).filter(([, v]) => v.direction === 'get').map(([k]) => k);
        }''')
        for name in names:
            self.assertIsNotNone(p.evaluate('n => ChemVerseHost.get(n)', name), name)


if __name__ == '__main__':
    unittest.main()

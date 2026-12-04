"""Cross-tool wiring: hand-off links, investigations mounted in their tools,
shared progress, the lab notebook and the nav menu."""

import json
import unittest
from pathlib import Path

from playwright.sync_api import expect

from harness import ROOT, ChemTestCase

INVESTIGATIONS = ROOT / 'investigations'


class CrossTool(ChemTestCase):
    def test_crystal_reads_structure_from_periodic_table_link(self):
        self.open('periodic-table.html')
        self.page.locator('button[data-z="26"]').click()     # iron: bcc
        href = self.page.locator('#link-crystal').get_attribute('href')
        self.assertEqual(href, 'crystal.html?structure=bcc')
        self.open('crystal.html?structure=fcc')
        self.assertEqual(self.page.evaluate('ChemVerseHost.get("structure")'), 'fcc')
        self.open(href)
        self.assertEqual(self.page.evaluate('ChemVerseHost.get("structure")'), 'bcc')

    def test_viewer_shows_measured_ionisation_energy(self):
        self.open('viewer.html?z=2')
        row = self.page.locator('#ie-measured-row')
        expect(row).to_be_visible()
        expect(self.page.locator('#ie-measured')).to_contain_text('24.5')    # He 24.587 eV

    def test_superheavy_configurations_agree(self):
        self.open('periodic-table.html')
        for z, tail in ((110, '6d⁸ 7s²'), (111, '6d⁹ 7s²')):
            text = self.page.evaluate(f'PeriodicTable.configuration({z}).short')
            self.assertIn(tail, text)

    def test_every_investigation_mounts_in_its_tool(self):
        index = json.loads((INVESTIGATIONS / 'index.json').read_text())
        for inv in index['investigations']:
            d = json.loads((INVESTIGATIONS / f'{inv}.json').read_text())
            with self.subTest(investigation=inv):
                self.assertTrue(d.get('toolPage'), f'{inv} has no toolPage')
                self.assertTrue((ROOT / d['toolPage']).exists())
                self.open(f"{d['toolPage']}?investigation={inv}&seed=5")
                expect(self.page.locator('.ci-root, .ci-investigation, [data-investigation]').first).to_be_visible(timeout=8000)
                expect(self.page.get_by_text(d['title']).first).to_be_visible()

    def test_investigation_setup_drives_tools(self):
        self.open('stoichiometry.html?investigation=limiting-reagent&seed=5')
        self.page.wait_for_function('document.body.classList.contains("in-investigation")')
        self.assertIn(self.page.evaluate('ChemVerseHost.get("reaction")'),
                      {'water-formation', 'ammonia-synthesis', 'magnesium-combustion', 'methane-combustion', 'rust'})
        self.open('equilibrium.html?investigation=le-chatelier&seed=5')
        self.page.wait_for_function('document.body.classList.contains("in-investigation")')
        self.assertIn(self.page.evaluate('ChemVerseHost.get("reaction")'), {'haber', 'n2o4', 'hi'})

    def test_progress_is_one_store(self):
        self.open('kinetics.html')
        self.page.evaluate("""() => {
            localStorage.setItem('chemverse:progress', JSON.stringify({ old: { id: 'old', score: 0.5, best: 0.7, ts: 1 } }));
            ChemVerse.progress.record('kinetics/mystery-order', 1);
        }""")
        store = json.loads(self.page.evaluate("localStorage.getItem('chemverse.progress')"))
        self.assertEqual(store['kinetics/mystery-order']['completed'], True)
        self.assertEqual(store['old']['score'], 0.7)
        self.assertIsNone(self.page.evaluate("localStorage.getItem('chemverse:progress')"))
        self.open('learn.html')
        self.page.evaluate("ChemVerse.progress.update('rate-law-order', { completed: true, score: 0.5, attempts: 2 })")
        self.page.reload()
        expect(self.page.locator('.ln-card[data-id="rate-law-order"] .ln-badge')).to_contain_text('Completed · 50 %')


class Landing(ChemTestCase):
    def test_landing_links_every_page_and_its_images_load(self):
        self.open('index.html')
        hrefs = set(self.page.evaluate("Array.from(document.querySelectorAll('a[href$=\\'.html\\']')).map(a => a.getAttribute('href'))"))
        for page in sorted(p.name for p in ROOT.glob('*.html') if p.name != 'index.html'):
            self.assertIn(page, hrefs, f'index.html does not link {page}')
        srcs = self.page.evaluate("Array.from(document.images).map(i => i.src)")
        self.assertGreater(len(srcs), 20)
        broken = [src for src in srcs if not self.page.request.get(src).ok]
        self.assertEqual(broken, [])

    def test_nav_lists_every_tool_page(self):
        self.open('kinetics.html')
        links = set(self.page.evaluate("Array.from(document.querySelectorAll('.nav-panel a')).map(a => a.getAttribute('href'))"))
        for page in sorted(p.name for p in ROOT.glob('*.html') if p.name != 'index.html'):
            self.assertIn(page, links, f'nav.js GROUPS is missing {page}')


class Notebook(ChemTestCase):
    def test_save_from_tool_and_manage_in_notebook(self):
        self.open('crystal.html?structure=fcc')
        btn = self.page.locator('#notebook-btn')
        expect(btn).to_have_accessible_name('Save to notebook')
        btn.click()
        expect(self.page.locator('#cv-toast')).to_contain_text('Saved to your lab notebook')
        entries = self.page.evaluate('ChemVerse.notebook.list()')
        self.assertEqual(len(entries), 1)
        e = entries[0]
        self.assertEqual(e['tool'], 'crystal')
        self.assertIn('structure=fcc', e['url'])
        self.assertEqual(e['data']['structure'], 'fcc')
        self.assertTrue(e['image'] and e['image'].startswith('data:image/jpeg'))

        self.page.locator('#cv-toast a').click()
        entry = self.page.locator('.nb-entry')
        expect(entry).to_have_count(1)
        expect(entry.locator('.nb-title')).to_contain_text('Crystal')
        expect(entry.get_by_role('link', name='Reopen')).to_have_attribute('href', e['url'])
        entry.get_by_label('Notes').fill('FCC: 4 atoms per cell')
        entry.get_by_label('Notes').blur()
        self.assertEqual(self.page.evaluate('ChemVerse.notebook.list()[0].notes'), 'FCC: 4 atoms per cell')

        with self.page.expect_download() as dl:
            self.page.get_by_role('button', name='Export JSON').click()
        exported = json.loads(Path(dl.value.path()).read_text())
        self.assertEqual(exported['format'], 'chemverse-notebook')
        self.assertEqual(len(exported['entries']), 1)
        with self.page.expect_download() as dl:
            self.page.get_by_role('button', name='Export Markdown').click()
        md = Path(dl.value.path()).read_text()
        self.assertIn('# ChemVerse lab notebook', md)
        self.assertIn('> FCC: 4 atoms per cell', md)

        self.page.once('dialog', lambda d: d.accept())
        entry.get_by_role('button', name='Delete').click()
        expect(self.page.locator('.nb-entry')).to_have_count(0)
        expect(self.page.locator('#nb-empty')).to_be_visible()

        path = Path(dl.value.path()).with_suffix('.json')
        path.write_text(json.dumps(exported))
        self.page.set_input_files('#nb-import', str(path))
        expect(self.page.locator('.nb-entry')).to_have_count(1)
        expect(self.page.locator('#nb-status')).to_contain_text('Imported 1 entry')

    def test_storage_cap_and_sanitising(self):
        self.open('notebook.html')
        result = self.page.evaluate("""() => {
            const big = 'data:image/jpeg;base64,' + 'A'.repeat(100000);
            for (let i = 0; i < 260; i++) ChemVerse.notebook.add({ tool: 't', title: 'Entry ' + i, image: big, data: { i } });
            const list = ChemVerse.notebook.list();
            const bad = ChemVerse.notebook.add({ tool: 'x', title: '<b>x</b>', url: 'javascript:alert(1)', data: { f() {}, n: Infinity, ok: 1 } });
            return { n: list.length, bytes: localStorage.getItem('chemverse.notebook').length,
                     newest: list[0].title, bad };
        }""")
        self.assertLessEqual(result['n'], 200)
        self.assertLessEqual(result['bytes'], 2 * 1024 * 1024 + 4096)
        self.assertEqual(result['newest'], 'Entry 259')
        self.assertEqual(result['bad']['url'], '')
        self.assertEqual(result['bad']['data'], {'ok': 1})
        self.page.reload()
        expect(self.page.locator('.nb-entry').first.locator('.nb-title')).to_have_text('<b>x</b>')

    def test_every_tool_page_has_notebook_and_export_buttons(self):
        skip = {'index.html', 'notebook.html', 'learn.html', 'glossary.html'}
        for page in sorted(p.name for p in ROOT.glob('*.html') if p.name not in skip):
            with self.subTest(page=page):
                self.open(page)
                expect(self.page.locator('#notebook-btn')).to_have_count(1)
                expect(self.page.locator('#export-btn')).to_have_count(1)
        self.errors = []


if __name__ == '__main__':
    unittest.main()

"""3D molecular viewer (mol3d). Run: python3 tests/test_mol3d.py"""

import math
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402


def geom_value(page, label):
    return page.locator('.geom-row').filter(has_text=label).locator('.geom-value').inner_text()


class Mol3DTest(ChemTestCase):
    def host(self, name):
        return self.page.evaluate('n => window.ChemVerseHost.get(n)', name)

    def test_dataset_size_and_geometry(self):
        self.open('mol3d.html')
        ids = self.page.evaluate('window.ChemVerseHost.molecules()')
        self.assertGreaterEqual(len(ids), 100)
        self.assertEqual(len(ids), len(set(ids)))
        # Every bond length is chemically sensible (0.7–2.5 Å) and no atoms overlap.
        bad = self.page.evaluate('''() => {
            const out = [];
            for (const m of Mol3D.molecules) {
                for (const [a, b] of m.bonds) {
                    const p = m.atoms[a].pos, q = m.atoms[b].pos;
                    const r = Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]);
                    if (r < 0.7 || r > 2.5) out.push(m.id + ' bond ' + r.toFixed(3));
                }
                m.atoms.forEach((x, i) => m.atoms.forEach((y, j) => {
                    if (j > i && Math.hypot(x.pos[0]-y.pos[0], x.pos[1]-y.pos[1], x.pos[2]-y.pos[2]) < 0.7) out.push(m.id + ' clash');
                }));
            }
            return out;
        }''')
        self.assertEqual(bad, [])

    def test_lone_pair_compression(self):
        self.open('mol3d.html?molecule=H2O')
        expect(self.page.locator('#info-name')).to_have_text('Water')
        expect(self.page.locator('.info-item').filter(has_text='Bond Angle').locator('.info-item-value')).to_have_text('104.5°')
        self.assertEqual(geom_value(self.page, 'VSEPR class'), 'AX₂E₂')
        self.assertEqual(geom_value(self.page, 'Molecular shape'), 'Bent')
        expect(self.page.locator('#compression-note')).to_contain_text('109.5°')
        cases = {'NH3': ('AX₃E', 'Trigonal pyramidal', 106.7), 'CH4': ('AX₄', 'Tetrahedral', 109.5),
                 'SF4': ('AX₄E', 'Seesaw', None), 'ClF3': ('AX₃E₂', 'T-shaped', 87.5),
                 'XeF4': ('AX₄E₂', 'Square planar', 90.0), 'BrF5': ('AX₅E', 'Square pyramidal', 84.8),
                 'XeF2': ('AX₂E₃', 'Linear', 180.0), 'BF3': ('AX₃', 'Trigonal planar', 120.0),
                 'PCl5': ('AX₅', 'Trigonal bipyramidal', 90.0), 'SF6': ('AX₆', 'Octahedral', 90.0)}
        for mol, (axe, shape, angle) in cases.items():
            self.assertTrue(self.page.evaluate('m => window.ChemVerseHost.set("molecule", m)', mol), mol)
            self.assertEqual(self.host('axe'), axe, mol)
            self.assertEqual(self.host('shape'), shape, mol)
            if angle is not None:
                self.assertAlmostEqual(self.host('bondAngle'), angle, delta=0.15, msg=mol)
        # Lone pairs on NH3 point away from the three N–H bonds (≈ 112° from each).
        angles = self.page.evaluate('''() => {
            const m = Mol3D.findMolecule('NH3'), nb = Mol3D.neighbours(m);
            const [lp] = Mol3D.lonePairDirections(m, 0, 1, nb);
            return nb[0].map(j => {
                const d = m.atoms[j].pos.map((x, k) => x - m.atoms[0].pos[k]);
                const c = (d[0]*lp[0] + d[1]*lp[1] + d[2]*lp[2]) / Math.hypot(...d);
                return Math.acos(c) * 180 / Math.PI;
            });
        }''')
        for a in angles:
            self.assertAlmostEqual(a, 112.1, delta=0.5)
        # Two lone pairs on water open wider than the H–O–H angle.
        lp_angle = self.page.evaluate('''() => {
            const m = Mol3D.findMolecule('water');
            const [a, b] = Mol3D.lonePairDirections(m, 0, 2, Mol3D.neighbours(m));
            return Math.acos(a[0]*b[0] + a[1]*b[1] + a[2]*b[2]) * 180 / Math.PI;
        }''')
        self.assertGreater(lp_angle, 104.5)
        self.assertLess(lp_angle, 135)

    def test_dipole_model(self):
        self.open('mol3d.html?molecule=water&dipole=1')
        # μ = 2 · Δχ(O–H) · cos(θ/2) with 1 D per Pauling unit
        expected = 2 * (3.44 - 2.20) * math.cos(math.radians(104.48 / 2))
        self.assertAlmostEqual(self.host('dipoleModel'), expected, places=2)
        expect(self.page.locator('#dipole-model')).to_have_text(f'{expected:.2f} D')
        expect(self.page.locator('#dipole-exp')).to_have_text('1.85 D')
        expect(self.page.locator('#dipole-verdict')).to_have_text('Polar')
        self.assertTrue(self.page.locator('#show-dipole').is_checked())
        # Symmetric molecules: polar bonds, zero net dipole
        for mol in ('CO2', 'CCl4', 'BF3', 'SF6', 'XeF4', 'PCl5'):
            self.page.evaluate('m => window.ChemVerseHost.set("molecule", m)', mol)
            self.assertLess(self.host('dipoleModel'), 0.01, mol)
            expect(self.page.locator('#dipole-verdict')).to_have_text('Nonpolar')
        expect(self.page.locator('#dipole-comment')).to_contain_text('cancel')
        # HF: single bond dipole = Δχ
        self.page.evaluate('window.ChemVerseHost.set("molecule", "HF")')
        self.assertAlmostEqual(self.host('dipoleModel'), 3.98 - 2.20, places=2)
        self.assertAlmostEqual(self.host('dipoleExp'), 1.83, places=2)
        # Partial charges sum to zero and O is δ− in water
        q = self.page.evaluate('Mol3D.dipoleModel(Mol3D.findMolecule("water")).charges')
        self.assertAlmostEqual(sum(q), 0, places=9)
        self.assertLess(q[0], 0)

    def test_ozone_and_hf_angles_and_search(self):
        self.open('mol3d.html')
        search = self.page.locator('#mol-search')
        search.fill('SF4')
        expect(self.page.locator('.mol-btn:visible')).to_have_count(1)
        search.press('Enter')
        expect(self.page.locator('#info-name')).to_have_text('Sulfur Tetrafluoride')
        search.fill('zzz')
        expect(self.page.locator('#search-empty')).to_be_visible()
        search.fill('chlor')
        self.assertGreaterEqual(self.page.locator('.mol-btn:visible').count(), 5)
        search.fill('')
        self.page.get_by_role('button', name='Ozone', exact=False).click()
        angle = self.page.locator('.info-item').filter(has_text='Bond Angle').locator('.info-item-value')
        expect(angle).to_have_text('116.8°')
        self.page.wait_for_url('**molecule=ozone**')

    def test_category_filter_and_new_molecules(self):
        self.open('mol3d.html')
        select = self.page.locator('#mol-category')
        select.select_option('aromatic')
        visible = self.page.locator('.mol-btn:visible')
        self.assertGreaterEqual(visible.count(), 8)
        expect(self.page.locator('#mol-count')).to_contain_text('of')
        self.page.locator('#mol-search').fill('pyridine')
        expect(visible).to_have_count(1)
        visible.first.click()
        expect(self.page.locator('#info-name')).to_have_text('Pyridine')
        self.assertEqual(self.host('category'), 'aromatic')
        select.select_option('')
        self.page.locator('#mol-search').fill('')
        # Every molecule cites its own source and has a category
        missing = self.page.evaluate('Mol3D.molecules.filter(m => !m.source || !m.category).map(m => m.id)')
        self.assertEqual(missing, [])
        for mol, axe in (('IF7', 'AX₇'), ('IF5', 'AX₅E'), ('BrF3', 'AX₃E₂'), ('toluene', 'AX₃')):
            self.assertTrue(self.page.evaluate('m => window.ChemVerseHost.set("molecule", m)', mol), mol)
            self.assertEqual(self.host('axe'), axe, mol)
        self.assertEqual(self.host('shape'), 'Trigonal planar')

    def test_force_field_relax(self):
        self.open('mol3d.html?molecule=water')
        self.page.wait_for_function('Mol3D.forceField().then(f => !!f)')
        self.assertTrue(self.page.evaluate('Mol3D.forceField().then(f => !!f)'))
        self.page.locator('#btn-ff-perturb').click()
        expect(self.page.locator('#ff-readout')).to_contain_text('Perturbed')
        self.assertEqual(self.host('structure'), 'force-field')
        perturbed = self.host('ffEnergy')
        self.page.locator('#btn-ff-relax').click()
        expect(self.page.locator('#ff-readout')).to_contain_text('Relaxed', timeout=10000)
        self.assertLess(self.host('ffEnergy'), perturbed)
        self.assertGreater(self.host('bondAngle'), 104)
        self.assertLess(self.host('bondAngle'), 106)
        expect(self.page.locator('#ff-status')).to_contain_text('Converged')
        expect(self.page.locator('#dipole-source')).to_contain_text('force-field')
        # Restore the experimental structure
        self.page.locator('#btn-ff-restore').click()
        self.assertEqual(self.host('structure'), 'experimental')
        self.assertAlmostEqual(self.host('bondAngle'), 104.5, delta=0.05)
        expect(self.page.locator('#btn-ff-restore')).to_be_disabled()
        # CO2: perturb bends it, relax straightens it
        self.page.evaluate('window.ChemVerseHost.set("molecule", "CO2")')
        self.page.evaluate('Mol3D.perturb(0.3)')
        self.page.evaluate('Mol3D.relax()')
        self.assertGreater(self.host('bondAngle'), 179)
        # Changing molecule returns to experimental data
        self.page.evaluate('window.ChemVerseHost.set("molecule", "methane")')
        self.assertEqual(self.host('structure'), 'experimental')

    def test_force_field_reduced_motion(self):
        page = self.browser.new_page(reduced_motion='reduce')
        self.addCleanup(page.close)
        page.goto(f'{self.base_url}/mol3d.html?molecule=methane')
        page.wait_for_function('Mol3D.forceField().then(f => !!f)')
        page.evaluate('Mol3D.perturb(0.3)')
        before = page.evaluate('Mol3D.frames()')
        state = page.evaluate('Mol3D.relax().then(s => ({ steps: s.steps, converged: s.converged }))')
        self.assertTrue(state['converged'])
        self.assertLessEqual(page.evaluate('Mol3D.frames()') - before, 3, 'no per-step animation')
        angle = page.evaluate('window.ChemVerseHost.get("bondAngle")')
        self.assertAlmostEqual(angle, 109.5, delta=1.0)

    def test_unknown_molecule_and_url_state(self):
        self.open('mol3d.html?molecule=unobtainium')
        expect(self.page.locator('#mol-status')).to_contain_text('unobtainium')
        expect(self.page.locator('#info-name')).to_have_text('Water')
        self.open('mol3d.html?molecule=NH3&lp=1&mode=space-fill&color=charge')
        expect(self.page.locator('#info-name')).to_have_text('Ammonia')
        expect(self.page.locator('#mol-status')).to_have_text('')
        self.assertTrue(self.page.locator('#show-lone-pairs').is_checked())
        expect(self.page.locator('#mode-space-fill')).to_have_attribute('aria-pressed', 'true')
        expect(self.page.locator('#color-charge')).to_have_attribute('aria-pressed', 'true')
        # Record molecules shared with organic/spectroscopy keep their handoff links
        self.open('mol3d.html?molecule=acetone')
        expect(self.page.locator('#open-builder')).to_have_attribute('href', 'organic.html?molecule=acetone')
        self.assertEqual(self.host('axe'), 'AX₃')  # carbonyl carbon is the central atom

    def test_keyboard_and_on_demand_rendering(self):
        self.open('mol3d.html?molecule=methane')
        canvas = self.page.locator('#viewport-container canvas').first
        expect(canvas).to_have_attribute('role', 'application')
        self.assertTrue(canvas.get_attribute('aria-label'))
        expect(self.page.locator('#mol3d-summary')).to_contain_text('Tetrahedral')
        self.page.wait_for_timeout(400)
        idle = self.page.evaluate('Mol3D.frames()')
        self.page.wait_for_timeout(500)
        self.assertEqual(self.page.evaluate('Mol3D.frames()'), idle, 'renders while idle')
        canvas.focus()
        before = self.page.evaluate('Mol3D.frames()')
        canvas.press('ArrowLeft')
        canvas.press('ArrowUp')
        self.page.wait_for_timeout(300)
        self.assertGreater(self.page.evaluate('Mol3D.frames()'), before)
        before = self.page.evaluate('Mol3D.frames()')
        self.page.keyboard.press('-')
        self.page.wait_for_timeout(200)
        self.assertGreater(self.page.evaluate('Mol3D.frames()'), before)
        self.page.keyboard.press('d')
        self.assertTrue(self.page.locator('#show-dipole').is_checked())
        self.page.keyboard.press('l')
        self.assertTrue(self.page.locator('#show-lone-pairs').is_checked())

    def test_webgl_fallback_and_mobile(self):
        page = self.browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
        self.addCleanup(page.close)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script('HTMLCanvasElement.prototype.getContext = function () { return null; };')
        page.goto(f'{self.base_url}/mol3d.html?molecule=NH3')
        expect(page.locator('.webgl-fallback')).to_contain_text('3D view unavailable')
        expect(page.locator('.info-item').filter(has_text='Bond Angle').locator('.info-item-value')).to_have_text('106.7°')
        expect(page.locator('#dipole-exp')).to_have_text('1.47 D')
        self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'), 390)
        self.assertEqual(errors, [])

    def test_investigation_host(self):
        self.open('mol3d.html?investigation=vsepr-prediction&seed=1')
        expect(self.page.locator('.ci-mount, [class*="ci-"]').first).to_be_visible(timeout=5000)
        self.page.evaluate('window.ChemVerseHost.set("molecule", "ClF3")')
        expect(self.page.locator('#info-name')).to_have_text('Chlorine Trifluoride')
        self.page.wait_for_timeout(400)
        self.assertIn('investigation=vsepr-prediction', self.page.url)


if __name__ == '__main__':
    unittest.main()

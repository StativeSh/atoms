"""Crystal structure viewer. Run: python3 tests/test_crystal.py"""

import math
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402

NA = 6.02214076e23
CU_KA = 154.06


def density(Z, M, a_pm):
    return Z * M / (NA * (a_pm * 1e-10) ** 3)


def two_theta(d_pm):
    return 2 * math.degrees(math.asin(CU_KA / (2 * d_pm)))


class CrystalTest(ChemTestCase):
    def model(self, expr):
        return self.page.evaluate(f'(() => {{ const M = window.CrystalModel; {expr} }})()')

    def analyse(self, sid, mid=None):
        return self.model(
            f"const s = M.STRUCTURES.find(x => x.id === '{sid}');"
            f"const m = M.MATERIALS['{sid}'].find(x => x.id === {repr(mid) if mid else 'undefined'}) || M.MATERIALS['{sid}'][0];"
            "const A = M.analyse(s, m);"
            "return {Z: A.Z, cn: A.cn, cnA: A.cnAnion, apf: A.apf, rho: A.rho, aPerR: A.aPerR, r: A.r,"
            " ratio: A.ratio, rule: A.rule && A.rule.cn, aPred: A.aPred, exp: m.rho};"
        )

    def test_metal_geometry_is_computed(self):
        self.open('crystal.html')
        expected = {
            'sc': (1, 6, math.pi / 6, 2),
            'bcc': (2, 8, math.pi * math.sqrt(3) / 8, 4 / math.sqrt(3)),
            'fcc': (4, 12, math.pi / (3 * math.sqrt(2)), 2 * math.sqrt(2)),
            'hcp': (6, 12, math.pi / (3 * math.sqrt(2)), 2),
            'diamond': (8, 4, math.pi * math.sqrt(3) / 16, 8 / math.sqrt(3)),
        }
        for sid, (Z, cn, apf, a_per_r) in expected.items():
            A = self.analyse(sid)
            self.assertAlmostEqual(A['Z'], Z, places=9, msg=sid)
            self.assertEqual(A['cn'], cn, sid)
            self.assertAlmostEqual(A['apf'], apf, places=9, msg=sid)
            self.assertAlmostEqual(A['aPerR'], a_per_r, places=9, msg=sid)

    def test_density_matches_experiment(self):
        self.open('crystal.html')
        A = self.analyse('bcc', 'Fe')
        self.assertAlmostEqual(A['rho'], density(2, 55.845, 286.65), places=6)
        self.assertAlmostEqual(A['r'], math.sqrt(3) * 286.65 / 4, places=6)
        A = self.analyse('fcc', 'Cu')
        self.assertAlmostEqual(A['rho'], density(4, 63.546, 361.49), places=6)
        # Every material's computed density is within 1.5 % of the measured value.
        errs = self.model(
            'return M.STRUCTURES.flatMap(s => M.MATERIALS[s.id].map(m => {'
            ' const A = M.analyse(s, m); return [m.id, (A.rho - m.rho) / m.rho]; }));'
        )
        self.assertGreaterEqual(len(errs), 30)
        for mid, err in errs:
            self.assertLess(abs(err), 0.015, mid)

    def test_ionic_lattices_and_radius_ratio(self):
        self.open('crystal.html')
        cases = {'nacl': (4, 6, 6), 'cscl': (1, 8, 8), 'zns': (4, 4, 4), 'caf2': (4, 8, 4)}
        for sid, (Z, cn, cnA) in cases.items():
            A = self.analyse(sid)
            self.assertAlmostEqual(A['Z'], Z, places=9, msg=sid)
            self.assertEqual((A['cn'], A['cnA']), (cn, cnA), sid)
            self.assertEqual(A['rule'], cn, f'{sid}: radius-ratio rule holds')
        A = self.analyse('nacl')
        self.assertAlmostEqual(A['ratio'], 102 / 181, places=9)
        self.assertAlmostEqual(A['aPred'], 2 * (102 + 181), places=6)
        self.assertAlmostEqual(A['rho'], density(4, 58.443, 564.02), places=6)
        self.assertEqual(self.analyse('nacl', 'KCl')['rule'], 8)  # known failure of the rule

        self.page.get_by_role('button', name='Fluorite', exact=False).click()
        expect(self.page.locator('#crys-coord')).to_have_text('8 : 4')
        expect(self.page.locator('#crys-ratio-sub')).to_contain_text('rule holds')
        self.page.locator('#material-select').select_option('SrF2')
        expect(self.page.locator('#crys-density')).to_have_text(f"{density(4, 125.62, 579.96):.3f} g/cm³")

    def test_xrd_peaks_and_absences(self):
        self.open('crystal.html')
        peaks = self.model(
            "const s = M.STRUCTURES.find(x => x.id === 'fcc');"
            "return M.xrdPeaks(s, M.MATERIALS.fcc[0]).map(p => [p.hkl.map(Math.abs).join(''), p.twoTheta]);"
        )
        self.assertEqual([p[0] for p in peaks[:5]], ['111', '200', '220', '311', '222'])
        self.assertAlmostEqual(peaks[0][1], two_theta(361.49 / math.sqrt(3)), places=6)
        self.assertAlmostEqual(peaks[0][1], 43.32, places=2)
        bcc = self.model(
            "const s = M.STRUCTURES.find(x => x.id === 'bcc');"
            "return M.xrdPeaks(s, M.MATERIALS.bcc[0]).map(p => p.hkl.map(Math.abs).join(''));"
        )
        self.assertEqual(bcc[:4], ['110', '200', '211', '220'])
        # Allowed-reflection rules
        rules = self.model(
            "const f = id => M.STRUCTURES.find(x => x.id === id);"
            "const a = (id, h, k, l) => M.allowed(f(id), M.MATERIALS[id][0], h, k, l);"
            "return [a('sc',1,0,0), a('bcc',1,0,0), a('bcc',1,1,0), a('fcc',1,1,0), a('fcc',1,1,1),"
            " a('diamond',2,0,0), a('diamond',4,0,0), a('hcp',0,0,1), a('hcp',0,0,2)];"
        )
        self.assertEqual(rules, [True, False, True, False, True, False, True, False, True])

        self.open('crystal.html?s=fcc&m=Cu&h=1&k=1&l=1')
        expect(self.page.locator('#miller-readout')).to_contain_text('2θ = 43.32°')
        self.page.locator('#miller-l').fill('0')
        expect(self.page.locator('#miller-readout')).to_contain_text('No peak')
        self.page.locator('#xrd-table button', has_text='(200)').click()
        expect(self.page.locator('#miller-l')).to_have_value('0')
        expect(self.page.locator('#miller-h')).to_have_value('2')
        expect(self.page.locator('#miller-readout')).to_contain_text('Reflection allowed')
        self.page.wait_for_timeout(400)
        self.assertIn('h=2', self.page.url)
        self.assertIn('s=fcc', self.page.url)

    def test_plane_polygons(self):
        self.open('crystal.html')
        n = self.model('return [M.planePolygon(1,1,1,1).length, M.planePolygon(1,1,0,1).length,'
                       ' M.planePolygon(1,0,0,0).length, M.planePolygon(1,1,1,0)];')
        self.assertEqual(n, [3, 4, 4, None])

    def test_keyboard_and_a11y(self):
        self.open('crystal.html')
        canvas = self.page.locator('#crys-canvas')
        expect(canvas).to_have_attribute('role', 'application')
        expect(self.page.locator('#crys-summary')).to_contain_text('density 7.874')
        canvas.focus()
        self.page.keyboard.press('ArrowLeft')
        expect(self.page.locator('#auto-rotate')).not_to_be_checked()
        self.page.keyboard.press('+')
        self.assertAlmostEqual(float(self.page.locator('#zoom-slider').input_value()), 1.3, places=6)
        self.page.locator('#xrd-canvas').focus()
        self.page.keyboard.press('ArrowRight')  # (110) is the first BCC peak; next is (200)
        expect(self.page.locator('#miller-h')).to_have_value('2')
        expect(self.page.locator('#miller-k')).to_have_value('0')
        host = self.page.evaluate("window.ChemVerseHost.set('material', 'Au'), window.ChemVerseHost.get()")
        self.assertEqual(host['structure'], 'fcc')
        self.assertAlmostEqual(host['density'], density(4, 196.97, 407.82), places=6)

    def test_reduced_motion_and_phone(self):
        ctx = self.browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        self.addCleanup(ctx.close)
        page = ctx.new_page()
        page.route('https://**/*', lambda route: route.abort())
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(f'{self.base_url}/crystal.html')
        expect(page.locator('#auto-rotate')).not_to_be_checked()
        self.assertLessEqual(page.evaluate('document.documentElement.scrollWidth'), 390)
        self.assertEqual(errors, [])


if __name__ == '__main__':
    unittest.main()

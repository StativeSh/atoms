"""Reaction mechanisms tool. Run: python3 tests/test_mechanisms.py"""

import math
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402

KB, H, R = 1.380649e-23, 6.62607015e-34, 8.314462618


def eyring(dg_kj, T=298.15):
    return KB * T / H * math.exp(-dg_kj * 1000 / (R * T))


class MechanismsTest(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.page.emulate_media(reduced_motion='reduce')

    def host(self, name):
        return self.page.evaluate('n => ChemVerseHost.get(n)', name)

    def test_energy_profile_and_eyring(self):
        self.open('mechanisms.html?m=SN1')
        expect(self.page.locator('#mech-title')).to_have_text('SN1')
        self.assertEqual(self.host('barrier'), 82)
        self.assertEqual(self.host('molecularity'), 1)
        self.assertEqual(self.host('intermediates'), 2)
        self.assertEqual(self.host('transitionStates'), 3)
        self.assertAlmostEqual(self.host('k') / eyring(82), 1, places=6)
        self.assertAlmostEqual(self.host('k'), 0.0268, delta=0.0005)
        expect(self.page.locator('#rds-name')).to_contain_text('Ionisation')
        expect(self.page.locator('#rds-k')).to_have_text('0.027 s⁻¹')
        # SN2: one TS, no intermediate, bimolecular units
        self.page.keyboard.press('1')
        expect(self.page.locator('#mech-title')).to_have_text('SN2')
        self.assertEqual(self.host('intermediates'), 0)
        self.assertEqual(self.host('transitionStates'), 1)
        expect(self.page.locator('#rds-k')).to_contain_text('M⁻¹ s⁻¹')
        # Esterification: RDS is the highest TS; ΔG° = −4 kJ/mol → K ≈ 5
        self.page.keyboard.press('6')
        self.assertEqual(self.host('barrier'), 78)
        self.assertEqual(self.host('dG'), -4)
        expect(self.page.locator('#profile-dg')).to_contain_text('K ≈ 5.0')
        for key in ['SN2', 'SN1', 'E2', 'E1', 'addition', 'ester']:
            stats = self.page.evaluate(
                'k => { const p = Mechanisms.PROFILES[k]; const ts = p.points.filter(x => x.kind === "ts").map(x => x.G);'
                ' return [p.points[p.rds].G, Math.max(...ts), p.at.length]; }', key)
            self.assertEqual(stats[0], stats[1], f'{key}: RDS must be the highest TS')

    def test_step_player_keyboard_and_profile_sync(self):
        self.open('mechanisms.html?m=SN1')
        expect(self.page.locator('#btn-play')).to_have_attribute('aria-pressed', 'false')  # no autoplay (reduced motion)
        self.page.keyboard.press('ArrowRight')
        expect(self.page.locator('#step-name')).to_have_text('Step 2: Water attacks the carbocation')
        expect(self.page.locator('#profile-point')).to_contain_text('intermediate')
        expect(self.page.locator('#profile-point')).to_contain_text('+60')
        self.page.keyboard.press('End')
        expect(self.page.locator('#step-name')).to_have_text('Step 4: Achiral product')
        self.page.keyboard.press('Home')
        self.assertEqual(self.host('step'), 1)
        expect(self.page.locator('#btn-prev')).to_be_disabled()
        self.page.keyboard.press(' ')
        expect(self.page.locator('#btn-play')).to_have_attribute('aria-pressed', 'true')
        self.page.keyboard.press(' ')
        expect(self.page.locator('#btn-play')).to_have_attribute('aria-pressed', 'false')
        # Clicking the last stationary point of the profile jumps to the last step
        self.page.locator('#profile-canvas').scroll_into_view_if_needed()
        box = self.page.locator('#profile-canvas').bounding_box()
        self.page.mouse.click(box['x'] + box['width'] - 25, box['y'] + box['height'] / 2)
        self.assertEqual(self.host('step'), 4)
        self.page.wait_for_timeout(400)
        self.assertIn('step=4', self.page.url)
        canvas = self.page.locator('#mech-canvas')
        expect(canvas).to_have_attribute('role', 'img')
        expect(self.page.locator('#mech-canvas-summary')).to_contain_text('SN1, step 4 of 4')

    def test_stereochemistry(self):
        self.open('mechanisms.html?m=SN2')
        expect(self.page.locator('#stereo-title')).to_have_text('Walden inversion')
        expect(self.page.locator('#stereo-bars')).to_contain_text('100%')
        self.page.keyboard.press('2')
        expect(self.page.locator('#stereo-title')).to_have_text('Racemisation')
        self.assertEqual(self.host('stereo'), 'racemisation')
        self.page.keyboard.press('3')
        expect(self.page.locator('#stereo-base')).to_be_visible()
        self.assertEqual([self.host('zaitsev'), self.host('hofmann')], [69, 31])
        self.page.get_by_role('button', name='tert-Butoxide (bulky)').click()
        expect(self.page.locator('#stereo-bars')).to_contain_text('72.5%')
        self.assertEqual(self.host('hofmann'), 72.5)
        self.page.keyboard.press('4')
        expect(self.page.locator('#stereo-base')).to_be_hidden()

    def test_predictor(self):
        self.open('mechanisms.html')
        cases = [
            ('methyl', 'strong', 'protic', 25, 'SN2'),
            ('primary', 'nuc', 'aprotic', 25, 'SN2'),
            ('primary', 'bulky', 'aprotic', 25, 'E2'),
            ('secondary', 'nuc', 'aprotic', 25, 'SN2'),
            ('secondary', 'strong', 'protic', 25, 'E2'),
            ('secondary', 'weak', 'protic', 25, 'SN1'),
            ('tertiary', 'weak', 'protic', 25, 'SN1'),
            ('tertiary', 'weak', 'protic', 80, 'E1'),
            ('tertiary', 'strong', 'protic', 25, 'E2'),
            ('benzylic', 'weak', 'protic', 25, 'SN1'),
            ('allylic', 'nuc', 'aprotic', 25, 'SN2'),
        ]
        for sub, rg, sol, T, major in cases:
            self.page.locator('#pred-substrate').select_option(sub)
            self.page.locator('#pred-reagent').select_option(rg)
            self.page.locator('#pred-solvent').select_option(sol)
            self.slider('#pred-temp', T)
            expect(self.page.locator('#pred-major')).to_have_text(major)
            self.assertEqual(self.host('major'), major, (sub, rg, sol, T))
        ranks = self.host('ranks')
        self.assertEqual(ranks['E1'], 'none')  # allylic: no elimination
        self.page.locator('#pred-substrate').select_option('tertiary')
        self.page.locator('#pred-reagent').select_option('strong')
        self.assertEqual(self.host('ranks')['SN2'], 'none')
        expect(self.page.locator('#pred-reasons')).to_contain_text('block backside attack')
        self.page.locator('#pred-reagent').select_option('bulky')
        self.page.locator('#pred-show').click()
        expect(self.page.locator('#mech-title')).to_have_text('E2')
        self.assertEqual(self.host('base'), 'tert-butoxide')

    def test_host_adapter(self):
        self.open('mechanisms.html')
        seen = self.page.evaluate('''() => {
            const names = [];
            ChemVerseHost.on('change', e => names.push(e.name));
            ChemVerseHost.set('substrate', 'tertiary');
            ChemVerseHost.set('reagent', 'weak');
            ChemVerseHost.set('mechanism', 'sn1');
            ChemVerseHost.set('step', 3);
            return names;
        }''')
        self.assertEqual(self.host('major'), 'SN1')
        self.assertEqual(self.host('mechanism'), 'SN1')
        self.assertEqual(self.host('step'), 3)
        self.assertIn('mechanism', seen)
        expect(self.page.locator('#pred-substrate')).to_have_value('tertiary')

    def test_investigation_mounts(self):
        self.open('mechanisms.html?investigation=sn1-vs-sn2&seed=1')
        expect(self.page.locator('#mech-investigation')).to_contain_text('SN1 and SN2')
        self.page.evaluate("ChemVerseHost.set('mechanism', 'sn1')")
        expect(self.page.locator('#mech-title')).to_have_text('SN1')

    def test_phone_layout(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.open('mechanisms.html?m=E2')
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), 390)
        size = self.page.locator('#btn-next').bounding_box()
        self.assertGreaterEqual(size['height'], 44)


if __name__ == '__main__':
    unittest.main()

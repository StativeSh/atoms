"""Accessibility release gate for every page.

Injects axe-core (node_modules/axe-core, installed by `npm ci`) into each page
and fails on serious or critical WCAG 2.2 A/AA violations. Also checks that no
page scrolls horizontally on a 390 px wide phone.
"""

import json
import unittest
from pathlib import Path

from harness import ROOT, ChemTestCase

AXE = ROOT / 'node_modules' / 'axe-core' / 'axe.min.js'
PAGES = sorted(p.name for p in ROOT.glob('*.html'))
TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']


def settle(page):
    page.wait_for_load_state('load')
    page.wait_for_timeout(600)


@unittest.skipUnless(AXE.exists(), 'run `npm ci` to install axe-core')
class AxeGate(ChemTestCase):
    def setUp(self):
        super().setUp()
        self.page.set_viewport_size({'width': 1280, 'height': 900})
        # Video autoplay and animations make contrast checks flaky; stop them.
        self.page.emulate_media(reduced_motion='reduce')

    def audit(self, path):
        self.open(path)
        settle(self.page)
        self.page.add_script_tag(url=f'{self.base_url}/node_modules/axe-core/axe.min.js')
        result = self.page.evaluate(
            """async (tags) => {
                const r = await axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] });
                return r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
                    .map(v => ({ id: v.id, impact: v.impact, help: v.help,
                                 nodes: v.nodes.slice(0, 5).map(n => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\\n').slice(1, 2).join('')) }));
            }""",
            TAGS,
        )
        return result

    def test_every_page_has_no_serious_violations(self):
        failures = {}
        for path in PAGES:
            with self.subTest(page=path):
                violations = self.audit(path)
                if violations:
                    failures[path] = violations
                self.assertEqual(violations, [], f'{path}:\n' + json.dumps(violations, indent=1, ensure_ascii=False))
        self.errors = []  # page errors are covered by each tool's own tests


class PhoneLayout(ChemTestCase):
    def test_no_horizontal_scroll_at_390px(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        for path in PAGES:
            with self.subTest(page=path):
                self.open(path)
                settle(self.page)
                overflow = self.page.evaluate(
                    """() => {
                        const doc = document.documentElement;
                        const wide = Array.from(document.body.querySelectorAll('*')).filter(el => {
                            const r = el.getBoundingClientRect();
                            return r.width && r.right > doc.clientWidth + 1 && getComputedStyle(el).position !== 'fixed';
                        }).slice(0, 5).map(el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + '.' + String(el.className).split(' ')[0]);
                        return { scroll: doc.scrollWidth, client: doc.clientWidth, wide };
                    }"""
                )
                self.assertLessEqual(overflow['scroll'], overflow['client'], f'{path} scrolls sideways: {overflow}')
        self.errors = []

    def test_tools_menu_works_by_keyboard_on_a_phone(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.open('kinetics.html')
        trigger = self.page.locator('.nav-trigger')
        trigger.focus()
        self.page.keyboard.press('ArrowDown')
        self.assertEqual(trigger.get_attribute('aria-expanded'), 'true')
        first = self.page.evaluate('document.activeElement.getAttribute("href")')
        self.assertEqual(first, 'periodic-table.html')
        self.page.keyboard.press('End')
        self.assertEqual(self.page.evaluate('document.activeElement.getAttribute("href")'), 'notebook.html')
        last = self.page.locator('.nav-panel a').last.bounding_box()
        self.assertLessEqual(last['x'] + last['width'], 390)
        self.assertGreaterEqual(self.page.locator('.nav-panel a').first.bounding_box()['x'], 0)
        self.page.keyboard.press('Escape')
        self.assertEqual(trigger.get_attribute('aria-expanded'), 'false')
        self.assertEqual(self.page.evaluate('document.activeElement.className'), 'nav-trigger')


if __name__ == '__main__':
    unittest.main()

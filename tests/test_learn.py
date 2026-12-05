"""Learning layer: Learn hub, glossary and the investigation engine.

Run with python3 tests/test_learn.py (or tests/run_all.py). Uses tests/harness.py.
"""

import json
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ChemTestCase  # noqa: E402

FIXTURE = 'tests/fixtures/investigate-fixture.html'


class LearnHub(ChemTestCase):
    def test_hub_lists_filters_and_shows_progress(self):
        self.open('learn.html')
        cards = self.page.locator('.ln-card')
        expect(cards).to_have_count(11)
        expect(self.page.locator('#ln-count')).to_have_text('11 of 11 investigations')
        self.page.locator('#ln-curriculum').select_option('AP:Unit 9')
        expect(cards).to_have_count(1)
        expect(cards.first).to_contain_text('concentration cell')
        expect(cards.first.get_by_role('link', name='Open in Electrochemistry')).to_have_attribute(
            'href', 'electrochem.html?investigation=nernst-concentration-cell')
        self.page.locator('#ln-curriculum').select_option('')
        self.page.locator('#ln-tool').select_option('titration')
        expect(cards).to_have_count(2)

        # Progress badges come from localStorage.
        self.page.evaluate("""localStorage.setItem('chemverse.progress', JSON.stringify({
            'crystal-density': {completed: true, score: 0.8, attempts: 2, ts: 1},
            'vsepr-prediction': {completed: false, score: null, attempts: 1, ts: 1}}))""")
        self.page.reload()
        expect(self.page.locator('[data-id="crystal-density"] .ln-badge')).to_have_text('Completed · 80 %')
        expect(self.page.locator('[data-id="vsepr-prediction"] .ln-badge')).to_have_text('Started · 1 attempt')
        self.page.locator('#ln-status').select_option('done')
        expect(cards).to_have_count(1)

    def test_curriculum_filter_covers_tools(self):
        self.open('learn.html')
        tools = self.page.locator('.ln-toolcard')
        expect(tools).to_have_count(19)
        expect(self.page.locator('#ln-tools-count')).to_have_text('19 of 19 tools')
        # Tags that only tools carry (no investigation yet) are offered too.
        self.page.locator('#ln-curriculum').select_option('NGSS:HS-PS1-8')
        expect(tools).to_have_count(1)
        expect(tools.first).to_contain_text('Nuclear Decay')
        expect(self.page.locator('.ln-card')).to_have_count(0)
        expect(self.page.locator('#ln-tools-title')).to_have_text('Tools for HS-PS1-8')
        self.assertIn('tag=NGSS%3AHS-PS1-8', self.page.url)
        self.page.locator('#ln-curriculum').select_option('IB:R2.3')
        expect(tools).to_have_count(3)  # reaction lab, equilibrium, solubility
        # Progress badges on tool cards; a ?tag= link opens pre-filtered.
        self.page.evaluate("""localStorage.setItem('chemverse.progress', JSON.stringify({
            'quiz/kinetics': {completed: true, score: 1, attempts: 1, ts: 1}}))""")
        self.open('learn.html?tag=AP%3AUnit%205')
        expect(self.page.locator('#ln-curriculum')).to_have_value('AP:Unit 5')
        card = self.page.locator('.ln-toolcard[data-tool="kinetics"]')
        expect(card).to_contain_text('Quiz passed')
        expect(card).to_contain_text('0 of 1 investigation done')
        expect(self.page.locator('.ln-card[data-id="rate-law-order"]')).to_be_visible()

    def test_runner_works_without_a_tool(self):
        self.open('learn.html?investigation=titration-unknown-acid&seed=5')
        expect(self.page.locator('.ci-title')).to_have_text('Find the concentration of an unknown acid')
        ve = self.page.evaluate("document.querySelector('.ci-root').dataset.seed")
        self.assertEqual(ve, '5')
        self.page.get_by_label('Predicted equivalence volume').fill('20')
        self.page.get_by_role('button', name='Record').click()
        measure = self.page.locator('li[data-stage="measure"]')
        expect(measure).to_have_attribute('data-state', 'active')
        expect(measure.locator('.ci-offline')).to_contain_text("your partner's burette readings")

    def test_old_alias_and_seed_written_to_url(self):
        self.open('learn.html?investigation=unknown-acid')
        expect(self.page.locator('.ci-title')).to_have_text('Find the concentration of an unknown acid')
        self.assertIn('seed=', self.page.url)


class Glossary(ChemTestCase):
    def test_search_filter_and_deep_link(self):
        self.open('glossary.html')
        count = self.page.locator('#gl-count')
        expect(count).to_contain_text(' terms')
        total = int(count.inner_text().split(' of ')[1].split()[0])
        self.assertGreaterEqual(total, 120)
        self.page.get_by_label('Search terms').fill('buffer')
        expect(self.page.locator('#buffer')).to_be_visible()
        expect(self.page.locator('#buffer .gl-short')).to_contain_text('resists pH change')
        self.page.get_by_label('Search terms').fill('')
        self.page.get_by_label('Topic').select_option('electrochemistry')
        expect(self.page.locator('#nernst-equation')).to_be_visible()
        expect(self.page.locator('#buffer')).to_have_count(0)

        self.open('glossary.html#pka')
        target = self.page.locator('#pka')
        expect(target).to_have_class('gl-term is-target')
        expect(target).to_be_focused()
        target.get_by_role('link', name='Half-equivalence point').click()
        expect(self.page.locator('#half-equivalence-point')).to_have_class('gl-term is-target')

    def test_lookup_api(self):
        self.open('glossary.html')
        entry = self.page.evaluate("ChemGlossary.ready.then(() => ChemGlossary.get('Ka'))")
        self.assertEqual(entry['id'], 'acid-dissociation-constant')
        self.assertIsNone(self.page.evaluate("ChemGlossary.get('not a term')"))
        self.assertEqual(self.page.evaluate("ChemGlossary.url('SN2')"), 'glossary.html#sn2')


class Engine(ChemTestCase):
    def mount(self, query):
        self.open(f'{FIXTURE}?{query}')
        expect(self.page.locator('body')).to_have_attribute('data-ready', 'true')
        return self.page.evaluate('fixture.controller.params')

    def stage(self, sid):
        return self.page.locator(f'li[data-stage="{sid}"]')

    def test_self_contained_investigation_end_to_end(self):
        p = self.mount('id=rate-law-order&seed=3')
        # Same seed → same parameters after reload.
        self.page.reload()
        expect(self.page.locator('body')).to_have_attribute('data-ready', 'true')
        self.assertEqual(self.page.evaluate('fixture.controller.params'), p)

        s1 = self.stage('orderA')
        expect(s1).to_have_attribute('data-state', 'active')
        expect(self.stage('orderB')).to_have_attribute('data-state', 'locked')
        expect(s1.locator('table.ci-table tbody tr')).to_have_count(3)
        # Wrong answer first: feedback is announced and the stage stays open.
        wrong = (p['m'] + 1) % 3
        s1.locator(f'input[value="{wrong}"]').check()
        s1.get_by_role('button', name='Check').click()
        expect(s1.locator('.ci-feedback')).to_contain_text('Not quite')
        expect(s1.locator('.ci-feedback')).to_have_attribute('role', 'status')
        s1.get_by_role('button', name='Show hint (1 of 1)').click()
        expect(s1.locator('.ci-hints li')).to_contain_text('Rate 2 ÷ rate 1')
        s1.locator(f'input[value="{p["m"]}"]').check()
        s1.get_by_role('button', name='Check').click()
        expect(s1).to_have_attribute('data-state', 'done')
        expect(self.stage('orderB').locator('h3')).to_be_focused()

        # Keyboard only for the next stage.
        s2 = self.stage('orderB')
        self.page.keyboard.press('Tab')
        radio = s2.locator(f'input[value="{p["n"]}"]')
        radio.focus()
        self.page.keyboard.press('Space')
        self.page.keyboard.press('Enter')
        expect(s2).to_have_attribute('data-state', 'done')

        s3 = self.stage('constant')
        s3.get_by_label('Rate constant k').fill('abc')
        s3.get_by_role('button', name='Check').click()
        expect(s3.locator('.ci-feedback')).to_contain_text('Enter a number')
        s3.get_by_label('Rate constant k').fill(f"{p['k']:.4g}")
        s3.get_by_label('Rate constant k').press('Enter')
        expect(s3).to_have_attribute('data-state', 'done')

        s4 = self.stage('predict')
        rate = p['k'] * 0.40 ** p['m'] * 0.050 ** p['n']
        s4.get_by_label('Predicted initial rate').fill(f'{rate:.4e}')
        s4.get_by_role('button', name='Check').click()
        expect(s4).to_have_attribute('data-state', 'done')

        quiz = self.page.locator('.ci-quiz')
        expect(quiz).to_be_visible()
        quiz.get_by_label('What is the overall order').fill(str(p['m'] + p['n']))
        quiz.get_by_label('By what factor does the rate change').fill(str(3 ** p['m']))
        quiz.get_by_label('M⁻¹ s⁻¹').check()
        quiz.get_by_label('is independent of the starting concentration').check()
        quiz.get_by_role('button', name='Submit answers').click()
        expect(quiz.locator('.ci-feedback')).to_have_text('You scored 4 of 4.')
        expect(self.page.locator('.ci-done')).to_be_visible()
        progress = json.loads(self.page.evaluate("localStorage.getItem('chemverse.progress')"))
        entry = progress['rate-law-order']
        self.assertTrue(entry['completed'])
        self.assertEqual(entry['attempts'], 1)
        self.assertAlmostEqual(entry['score'], 0.88, places=2)  # 3 of 4 stages first time + 4/4 quiz

        with self.page.expect_download() as dl:
            self.page.get_by_role('button', name='Download summary').click()
        text = Path(dl.value.path()).read_text()
        self.assertIn('Seed: 3', text)
        self.assertIn('Quiz: 4 / 4', text)

    def test_host_adapter_gates_measurement(self):
        p = self.mount('id=titration-unknown-acid&seed=11&host=1')
        sets = dict(self.page.evaluate('fixture.sets'))
        self.assertEqual(sets['unknownConcentration'], p['Ca'])
        self.assertEqual(sets['analyte'], 'hcl')
        self.page.get_by_label('Predicted equivalence volume').fill('20')
        self.page.get_by_role('button', name='Record').click()
        self.assertIn(['burette', True], self.page.evaluate('fixture.sets'))
        measure = self.stage('measure')
        self.page.evaluate('fixture.setValue("pH", 2.1); fixture.setValue("volumeAdded", 5)')
        expect(measure.locator('.ci-live')).to_contain_text('5.00 mL')
        measure.get_by_label('Measured equivalence volume').fill(f"{p['Ve']:.2f}")
        measure.get_by_role('button', name='Check').click()
        expect(measure.locator('.ci-feedback')).to_contain_text('Continue the titration')
        self.page.evaluate(f'fixture.setValue("volumeAdded", {p["Ve"]})')
        measure.get_by_role('button', name='Check').click()
        expect(measure).to_have_attribute('data-state', 'done')
        calc = self.stage('calculate')
        calc.get_by_label('Mole relationship at equivalence').select_option('double')
        calc.get_by_label('Acid concentration').fill(f"{p['Ca']:.3f}")
        calc.get_by_role('button', name='Check').click()
        expect(calc.locator('.ci-feedback')).to_contain_text('One mole of HCl')
        calc.get_by_label('Mole relationship at equivalence').select_option('equal')
        calc.get_by_role('button', name='Check').click()
        expect(calc.locator('.ci-feedback')).to_contain_text(f"Correct. The acid is {p['Ca']:.3f} M")

    def test_teacher_mode(self):
        p = self.mount('id=crystal-density&seed=8&teacher=1')
        panel = self.page.locator('.ci-teacher-panel')
        expect(panel).to_contain_text('Parameters for seed 8')
        expect(panel).to_contain_text(p['metal']['name'])
        expect(self.stage('count').locator('.ci-answer-key')).to_contain_text(str(p['metal']['Z']))
        link = self.page.get_by_label('Class link')
        expect(link).to_have_value(self.base_url + '/crystal.html?investigation=crystal-density&seed=8')
        self.page.get_by_label('Class seed').fill('1234')
        expect(link).to_have_value(self.base_url + '/crystal.html?investigation=crystal-density&seed=1234')
        expect(self.page.locator('.ci-quiz .ci-answer-key')).to_have_count(3)
        # Print view: the rest of the page is hidden and locked stages are shown.
        self.page.emulate_media(media='print')
        self.page.evaluate("window.dispatchEvent(new Event('beforeprint'))")
        expect(self.page.locator('h1')).to_be_hidden()
        expect(self.stage('density').locator('.ci-prompt')).to_be_visible()


if __name__ == '__main__':
    unittest.main()

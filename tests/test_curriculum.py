"""Curriculum tags, progress badges, Model & sources quizzes and PDF export.

Run with python3 tests/test_curriculum.py (or tests/run_all.py). Uses tests/harness.py.
"""

import json
import re
import sys
import unittest
from pathlib import Path

from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import ROOT, ChemTestCase  # noqa: E402

CURRICULUM = json.loads((ROOT / 'curriculum.json').read_text())
TOOL_PAGES = sorted(CURRICULUM['tools'])


def quiz_of(page, tool):
    panel = page.locator(f'.ci-standalone-quiz[data-quiz="quiz/{tool}"]')
    expect(panel).to_have_count(1)
    # Open the surrounding <details> if the panel is collapsed.
    panel.evaluate('el => { const d = el.closest("details"); if (d) d.open = true; }')
    return panel


def check_pdf(path):
    data = Path(path).read_bytes()
    assert data.startswith(b'%PDF-1.4\n'), data[:20]
    assert data.rstrip().endswith(b'%%EOF')
    start = int(re.search(rb'startxref\n(\d+)\n%%EOF', data).group(1))
    assert data[start:start + 4] == b'xref'
    return data


class ToolPages(ChemTestCase):
    def test_every_tool_page_has_strip_and_quiz(self):
        for tool in TOOL_PAGES:
            with self.subTest(tool=tool):
                self.open(f'{tool}.html')
                strip = self.page.locator('.cv-strip')
                expect(strip).to_be_visible()
                first_fw = next(fw for fw in ('NGSS', 'AP', 'IB', 'GCSE') if fw in CURRICULUM['tools'][tool]['curriculum'])
                expect(strip.locator(f'.cv-tag-{first_fw.lower()}').first).to_be_visible()
                expect(strip.locator('[data-badge="quiz"]')).to_have_text('Quiz not taken')
                items = quiz_of(self.page, tool).locator('.ci-quiz-items > li')
                self.assertTrue(3 <= items.count() <= 5, f'{tool}: {items.count()} quiz items')

    def test_titration_quiz_records_progress_and_updates_badges(self):
        self.open('index.html')
        self.page.evaluate("""localStorage.setItem('chemverse.progress', JSON.stringify({
            'titration-unknown-acid': {completed: true, score: 0.9, attempts: 1, ts: 1}}))""")
        self.open('titration.html')
        strip = self.page.locator('.cv-strip')
        expect(strip.locator('[data-badge="investigations"]')).to_have_text('1 of 2 investigations done')
        expect(strip.locator('.cv-tag-ap a').first).to_have_attribute('href', 'learn.html?tag=AP%3AUnit%204')
        quiz = quiz_of(self.page, 'titration')
        expect(quiz.locator('h3')).to_have_text('Check your understanding')
        # Wrong numeric answer outside the tolerance, then a fail.
        quiz.get_by_label('What volume of NaOH').fill('25')
        quiz.get_by_label('What is the pH at the half-equivalence point').fill('4.74')
        quiz.get_by_label('above 7').check()
        quiz.get_by_label('Methyl orange').check()
        quiz.get_by_role('button', name='Submit answers').click()
        expect(quiz.locator('.ci-feedback')).to_contain_text('You scored 2 of 4.')
        record = self.page.evaluate("ChemVerse.progress.get('quiz/titration')")
        self.assertFalse(record['completed'])
        self.assertEqual(record['score'], 0.5)
        expect(strip.locator('[data-badge="quiz"]')).to_have_text('Quiz 50 %, not passed yet')
        # Retry; 20.04 mL is inside the ±0.1 mL tolerance.
        quiz.get_by_role('button', name='Try the quiz again').click()
        quiz.get_by_label('What volume of NaOH').fill('20.04')
        quiz.get_by_label('What is the pH at the half-equivalence point').fill('4.75')
        quiz.get_by_label('above 7').check()
        quiz.get_by_label('Phenolphthalein').check()
        quiz.get_by_role('button', name='Submit answers').click()
        expect(quiz.locator('.ci-feedback')).to_contain_text('You scored 4 of 4. Passed.')
        record = self.page.evaluate("ChemVerse.progress.get('quiz/titration')")
        self.assertTrue(record['completed'])
        self.assertEqual(record['attempts'], 2)
        expect(strip.locator('[data-badge="quiz"]')).to_have_text('Quiz passed')
        expect(strip.locator('[data-badge="quiz"]')).to_have_class(re.compile('is-done'))

    def test_new_tool_numeric_tolerance_and_teacher_key(self):
        self.open('gas-laws.html?teacher=1')
        quiz = quiz_of(self.page, 'gas-laws')
        expect(quiz.locator('.ci-answer-key').first).to_contain_text('22.4')
        quiz.get_by_label('What volume does 1.00 mol').fill('22.41')
        quiz.get_by_label('is compressed at constant temperature').fill('4')
        quiz.get_by_label('is heated to 400 K').fill('5')
        quiz.get_by_label('How many moles of gas').fill('0.812')
        quiz.get_by_label('high pressure and low temperature').check()
        quiz.get_by_role('button', name='Submit answers').click()
        expect(quiz.locator('.ci-feedback')).to_contain_text('You scored 4 of 5. Passed.')
        expect(quiz.locator('[data-input="q3"] .ci-q-result')).to_contain_text('Not quite. Answer: 4')

    def test_investigation_summary_pdf(self):
        self.open('learn.html?investigation=rate-law-order&seed=3')
        self.page.get_by_label('Your name (optional)').fill('Ada (test)')
        with self.page.expect_download() as dl:
            self.page.get_by_role('button', name='Download PDF').click()
        self.assertTrue(dl.value.suggested_filename.endswith('.pdf'))
        data = check_pdf(dl.value.path())
        self.assertIn(b'(Ada \\(test\\)) Tj', data)
        self.assertIn(b'Quiz: not yet submitted.', data)


class Landing(ChemTestCase):
    def test_tiles_show_tags_and_progress(self):
        self.open('index.html')
        self.page.evaluate("""localStorage.setItem('chemverse.progress', JSON.stringify({
            'le-chatelier': {completed: true, score: 1, attempts: 1, ts: 1},
            'quiz/equilibrium': {completed: true, score: 0.8, attempts: 1, ts: 1}}))""")
        self.page.reload()
        tile = self.page.locator('a.tile[href="equilibrium.html"]')
        expect(tile.locator('.tile-curriculum')).to_have_text('HS-PS1-6 · AP Unit 7 · IB R2.3')
        expect(tile.locator('.tile-progress')).to_have_text('1 of 1 investigation done · Quiz passed')
        expect(self.page.locator('a.tile[href="titration.html"] .tile-progress')).to_have_count(0)
        expect(self.page.locator('.tile-curriculum')).to_have_count(len(TOOL_PAGES))


class Offline(ChemTestCase):
    def test_new_files_are_precached(self):
        sw = (ROOT / 'sw.js').read_text()
        for name in ('curriculum.json', 'curriculum.css', 'pdf-lite.js', 'model-sources.js', 'investigate.js'):
            self.assertIn(f"'{name}'", sw)

    def test_notebook_pdf_export(self):
        self.open('notebook.html')
        self.page.evaluate("ChemVerse.notebook.add({tool: 'titration', title: 'pH (25 °C) run', data: {pH: 7.0}, notes: 'H₂O → fine'})")
        self.page.reload()
        with self.page.expect_download() as dl:
            self.page.get_by_role('button', name='Export PDF').click()
        data = check_pdf(dl.value.path())
        self.assertIn(b'(pH \\(25 \\260C\\) run) Tj', data)
        self.assertIn(b'H2O -> fine', data)


if __name__ == '__main__':
    unittest.main()

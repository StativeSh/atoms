"""Shared Playwright harness for ChemVerse browser tests.

Subclass ChemTestCase in tests/test_<tool>.py. Each class gets a local static
server for the repository root and one headless Chromium; each test gets a
fresh page that blocks external HTTPS and fails on uncaught page errors.
"""

import os
import shutil
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CHROMIUM = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'


def chromium_path():
    """CHROMIUM_PATH, else the bundled sandbox Chromium, else `chromium` on PATH.

    Returns None when nothing is found so Playwright uses its own download.
    """
    if os.environ.get('CHROMIUM_PATH'):
        return os.environ['CHROMIUM_PATH']
    if os.path.exists(DEFAULT_CHROMIUM):
        return DEFAULT_CHROMIUM
    return shutil.which('chromium')


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class ChemTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = partial(QuietHandler, directory=str(ROOT))
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
        cls.addClassCleanup(cls.server.server_close)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.shutdown)
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        cls.browser = playwright.chromium.launch(
            executable_path=chromium_path(), args=['--enable-unsafe-swiftshader']
        )
        cls.addClassCleanup(cls.browser.close)

    @property
    def base_url(self):
        return f'http://127.0.0.1:{self.server.server_port}'

    def setUp(self):
        self.page = self.browser.new_page()
        self.addCleanup(self.page.close)
        self.page.route('https://**/*', lambda route: route.abort())
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def open(self, path):
        self.page.goto(f'{self.base_url}/{path}')

    def slider(self, selector, value):
        self.page.locator(selector).evaluate(
            '(el, value) => { el.value = value; el.dispatchEvent(new Event("input")); }', value
        )

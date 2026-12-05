"""Run every browser test: tests/chemistry_smoke.py plus tests/test_*.py.

    python3 tests/run_all.py [-v] [-k pattern]

Extra arguments go to unittest (e.g. -v, -k, -f).
"""

import sys
import unittest
from pathlib import Path

TESTS = Path(__file__).resolve().parent


def build_suite():
    sys.path.insert(0, str(TESTS))
    loader = unittest.defaultTestLoader
    suite = unittest.TestSuite()
    names = ['chemistry_smoke'] + sorted(p.stem for p in TESTS.glob('test_*.py'))
    for name in names:
        suite.addTests(loader.loadTestsFromName(name))
    return suite


if __name__ == '__main__':
    unittest.main(module='__main__', defaultTest='build_suite', argv=[sys.argv[0], *sys.argv[1:]])

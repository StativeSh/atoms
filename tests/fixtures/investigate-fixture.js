// Fixture driver for tests/test_learn.py. Exposes window.fixture for assertions.
(function () {
    'use strict';
    const ChemInvestigate = window.ChemInvestigate;
    const q = new URLSearchParams(location.search);
    const values = {};
    const listeners = [];
    const sets = [];
    const host = {
        get: name => values[name],
        set: (name, value) => { sets.push([name, value]); },
        on: (event, cb) => { if (event === 'change') listeners.push(cb); return () => {}; },
    };
    window.fixture = {
        sets,
        controller: null,
        /** Simulate the tool changing a live value. */
        setValue(name, value) { values[name] = value; listeners.forEach(cb => cb({ name, value })); },
    };
    ChemInvestigate.load(q.get('id') || 'rate-law-order', '../../investigations/').then(def => {
        window.fixture.controller = ChemInvestigate.mount('#mount', def, {
            seed: q.get('seed') || 1,
            teacher: q.get('teacher') === '1',
            host: q.get('host') === '1' ? host : undefined,
            siteBase: '../../',
        });
        document.body.setAttribute('data-ready', 'true');
    });
})();

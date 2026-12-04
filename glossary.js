// ChemVerse — glossary page: search, topic filter, A–Z index and #term deep links.
(function () {
    'use strict';
    const ChemGlossary = window.ChemGlossary;

    const TOOL_NAMES = {
        'periodic-table': 'Periodic Table', viewer: 'Atomic Orbitals', spectroscopy: 'Spectroscopy',
        organic: 'Organic Builder', mol3d: '3D Molecules', 'reaction-lab': 'Reaction Lab',
        titration: 'Titration', electrochem: 'Electrochemistry', mechanisms: 'Mechanisms', crystal: 'Crystal Structures',
        stoichiometry: 'Stoichiometry', 'gas-laws': 'Gas Laws', solubility: 'Solubility', phases: 'Phases',
    };

    const listEl = document.getElementById('gl-list');
    const alphaEl = document.getElementById('gl-alpha');
    const searchEl = document.getElementById('gl-search');
    const topicEl = document.getElementById('gl-topic');
    const countEl = document.getElementById('gl-count');
    const form = document.getElementById('gl-form');

    function h(tag, attrs, ...children) {
        const el = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) {
            if (v === undefined || v === null || v === false) continue;
            if (k === 'className') el.className = v;
            else if (k === 'hidden') el.hidden = Boolean(v);
            else el.setAttribute(k, String(v));
        }
        for (const c of children.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
        return el;
    }

    const letterOf = term => {
        const c = term.normalize('NFKD').charAt(0).toUpperCase();
        return /[A-Z]/.test(c) ? c : '#';
    };

    let entries = [], topics = {};

    function render() {
        const q = searchEl.value.trim();
        const topic = topicEl.value;
        let shown = ChemGlossary.search(q).filter(e => !topic || e.topic === topic);
        if (!q) shown = shown.sort((a, b) => a.term.localeCompare(b.term));
        listEl.replaceChildren();
        const groups = new Map();
        for (const e of shown) {
            const L = q ? 'Results' : letterOf(e.term);
            if (!groups.has(L)) groups.set(L, []);
            groups.get(L).push(e);
        }
        for (const [L, items] of groups) {
            const sec = h('section', { className: 'gl-letter', id: q ? 'gl-results' : `letter-${L}`, 'aria-labelledby': `gl-h-${L}` },
                h('h2', { id: `gl-h-${L}`, className: 'gl-letter-title' }, L),
                h('dl', { className: 'gl-terms' }, items.map(termBlock)));
            listEl.append(sec);
        }
        if (!shown.length) listEl.append(h('p', { className: 'gl-empty' }, 'No terms match. Try a shorter search or another topic.'));
        countEl.textContent = `${shown.length} of ${entries.length} terms`;
        renderAlpha(q ? new Set() : new Set(groups.keys()));
        listEl.setAttribute('aria-busy', 'false');
    }

    function termBlock(e) {
        const related = (e.related || []).map(r => ChemGlossary.get(r)).filter(Boolean);
        const tools = (e.tools || []).filter(t => TOOL_NAMES[t]);
        return h('div', { className: 'gl-term', id: e.id },
            h('dt', {}, h('a', { href: `#${e.id}`, className: 'gl-anchor' }, e.term),
                h('span', { className: 'gl-topic-chip' }, topics[e.topic] || e.topic),
                e.aliases && e.aliases.length ? h('span', { className: 'gl-alias' }, `also: ${e.aliases.join(', ')}`) : null),
            h('dd', {},
                h('p', { className: 'gl-short' }, e.short),
                h('p', { className: 'gl-long' }, e.long),
                related.length ? h('p', { className: 'gl-related' }, 'Related: ',
                    related.map((r, i) => [i ? ', ' : '', h('a', { href: `#${r.id}` }, r.term)])) : null,
                tools.length ? h('p', { className: 'gl-tools' }, 'See it in: ',
                    tools.map((t, i) => [i ? ', ' : '', h('a', { href: `${t}.html` }, TOOL_NAMES[t])])) : null));
    }

    function renderAlpha(present) {
        alphaEl.replaceChildren(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(L => present.has(L)
            ? h('a', { href: `#letter-${L}`, className: 'gl-alpha-link' }, L)
            : h('span', { className: 'gl-alpha-off', 'aria-hidden': 'true' }, L)));
    }

    function focusHash() {
        const id = decodeURIComponent(location.hash.slice(1));
        if (!id) return;
        let el = document.getElementById(id);
        if (!el && !id.startsWith('letter-')) {
            const e = ChemGlossary.get(id);
            if (e) {
                if (searchEl.value || topicEl.value) { searchEl.value = ''; topicEl.value = ''; render(); }
                el = document.getElementById(e.id);
            }
        } else if (!el) return;
        if (!el) return;
        document.querySelectorAll('.gl-term.is-target').forEach(x => x.classList.remove('is-target'));
        if (el.classList.contains('gl-term')) {
            el.classList.add('is-target');
            el.setAttribute('tabindex', '-1');
        }
        el.scrollIntoView({ block: 'start' });
        if (el.classList.contains('gl-term')) el.focus({ preventScroll: true });
    }

    ChemGlossary.ready.then(list => {
        entries = list;
        topics = ChemGlossary.topics();
        const used = new Set(entries.map(e => e.topic));
        Object.entries(topics).filter(([id]) => used.has(id))
            .sort((a, b) => a[1].localeCompare(b[1]))
            .forEach(([id, label]) => topicEl.append(h('option', { value: id }, label)));
        const q = new URLSearchParams(location.search);
        if (q.get('q')) searchEl.value = q.get('q');
        if (q.get('topic')) topicEl.value = q.get('topic');
        render();
        focusHash();
    });

    let timer = 0;
    searchEl.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(render, 120); });
    topicEl.addEventListener('change', render);
    form.addEventListener('submit', ev => { ev.preventDefault(); render(); });
    window.addEventListener('hashchange', focusHash);
})();

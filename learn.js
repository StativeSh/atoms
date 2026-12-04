// ChemVerse — Learn hub: lists investigations with curriculum filters and progress
// badges; ?investigation=<id> runs one here without a simulator host.
(function () {
    'use strict';

    const CI = window.ChemInvestigate;
    const FRAMEWORK_LABELS = { NGSS: 'NGSS', AP: 'AP Chemistry', IB: 'IB Chemistry', GCSE: 'GCSE' };
    const query = new URLSearchParams(location.search);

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

    // ── runner mode ──
    if (query.get('investigation')) {
        document.getElementById('ln-hub').hidden = true;
        document.getElementById('ln-runner').hidden = false;
        CI.fromURL({ container: '#ln-mount', exitHref: 'learn.html', exitLabel: 'All investigations' })
            .then(ctrl => { if (ctrl) document.title = `ChemVerse — ${ctrl.root.querySelector('.ci-title').textContent}`; })
            .catch(err => {
                document.getElementById('ln-mount').replaceChildren(h('p', { className: 'ln-error', role: 'alert' }, `Could not load the investigation: ${err.message}`));
            });
        return;
    }

    // ── hub mode ──
    const grid = document.getElementById('ln-grid');
    const searchEl = document.getElementById('ln-search');
    const currEl = document.getElementById('ln-curriculum');
    const toolEl = document.getElementById('ln-tool');
    const statusEl = document.getElementById('ln-status');
    const countEl = document.getElementById('ln-count');
    let defs = [];

    function status(id) {
        const p = CI.progress.get(id);
        if (!p) return { key: 'todo', label: 'Not started' };
        if (p.completed) return { key: 'done', label: `Completed${typeof p.score === 'number' ? ` · ${Math.round(p.score * 100)} %` : ''}`, p };
        return { key: 'started', label: `Started · ${p.attempts || 1} ${(p.attempts || 1) === 1 ? 'attempt' : 'attempts'}`, p };
    }

    const tagKey = (fw, tag) => `${fw}:${tag}`;

    function card(d) {
        const st = status(d.id);
        const titleId = `ln-card-${d.id}`;
        const practice = `learn.html?investigation=${encodeURIComponent(d.id)}`;
        const primary = d.toolPage ? `${d.toolPage}?investigation=${encodeURIComponent(d.id)}` : practice;
        const tags = Object.entries(d.curriculum || {}).flatMap(([fw, list]) =>
            list.map(t => h('li', { className: `ln-tag ln-tag-${fw.toLowerCase()}` }, h('span', { className: 'sr-only' }, `${FRAMEWORK_LABELS[fw] || fw} `), fw === 'NGSS' || fw === 'AP' ? (fw === 'AP' ? `AP ${t}` : t) : `${fw} ${t}`)));
        return h('li', { className: 'ln-card', 'data-id': d.id, 'data-status': st.key, 'aria-labelledby': titleId },
            h('div', { className: 'ln-card-top' },
                h('span', { className: 'ln-tool' }, d.toolLabel || d.tool),
                h('span', { className: `ln-badge ln-badge-${st.key}` }, st.label)),
            h('h2', { className: 'ln-card-title', id: titleId }, d.title),
            h('p', { className: 'ln-summary' }, d.summary),
            h('p', { className: 'ln-meta' }, [d.level, d.minutes ? `about ${d.minutes} min` : null, `${d.stages.length} stages + quiz`].filter(Boolean).join(' · ')),
            h('ul', { className: 'ln-tags', 'aria-label': 'Curriculum tags' }, tags),
            h('div', { className: 'ln-actions' },
                h('a', { className: 'btn btn-primary', href: primary, 'aria-describedby': titleId }, d.toolPage ? `Open in ${d.toolLabel || d.tool}` : 'Start'),
                d.toolPage ? h('a', { className: 'btn btn-quiet', href: practice, 'aria-describedby': titleId }, 'Practise here') : null));
    }

    function matches(d) {
        const q = searchEl.value.trim().toLowerCase();
        if (q && !`${d.title} ${d.summary} ${d.tool} ${d.toolLabel || ''}`.toLowerCase().includes(q)) return false;
        if (toolEl.value && d.tool !== toolEl.value) return false;
        if (currEl.value) {
            const [fw, ...rest] = currEl.value.split(':');
            const tag = rest.join(':');
            if (!(d.curriculum[fw] || []).includes(tag)) return false;
        }
        if (statusEl.value && status(d.id).key !== statusEl.value) return false;
        return true;
    }

    function render() {
        const shown = defs.filter(matches);
        grid.replaceChildren(...shown.map(card));
        if (!shown.length) grid.append(h('li', { className: 'ln-empty' }, 'No investigations match these filters.'));
        countEl.textContent = `${shown.length} of ${defs.length} investigations`;
        grid.setAttribute('aria-busy', 'false');
    }

    function populateFilters() {
        const byFw = {};
        const tools = new Map();
        for (const d of defs) {
            tools.set(d.tool, d.toolLabel || d.tool);
            for (const [fw, list] of Object.entries(d.curriculum || {})) {
                byFw[fw] = byFw[fw] || new Set();
                list.forEach(t => byFw[fw].add(t));
            }
        }
        for (const fw of ['NGSS', 'AP', 'IB', 'GCSE']) {
            if (!byFw[fw]) continue;
            const group = h('optgroup', { label: FRAMEWORK_LABELS[fw] });
            [...byFw[fw]].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
                .forEach(t => group.append(h('option', { value: tagKey(fw, t) }, fw === 'AP' ? `AP ${t}` : `${fw === 'NGSS' ? '' : fw + ' '}${t}`)));
            currEl.append(group);
        }
        [...tools].sort((a, b) => a[1].localeCompare(b[1])).forEach(([id, label]) => toolEl.append(h('option', { value: id }, label)));
        if (query.get('tool')) toolEl.value = query.get('tool');
        if (query.get('tag')) currEl.value = query.get('tag');
    }

    CI.list().then(list => {
        defs = list;
        populateFilters();
        render();
    }).catch(err => {
        grid.replaceChildren(h('li', { className: 'ln-error', role: 'alert' }, `Could not load investigations: ${err.message}`));
        grid.setAttribute('aria-busy', 'false');
    });

    [searchEl, currEl, toolEl, statusEl].forEach(el => el.addEventListener(el === searchEl ? 'input' : 'change', render));
    document.getElementById('ln-filters').addEventListener('submit', ev => { ev.preventDefault(); render(); });
    // Progress may change in another tab.
    window.addEventListener('storage', ev => { if (ev.key === CI.PROGRESS_KEY) render(); });
    window.addEventListener('pageshow', ev => { if (ev.persisted && defs.length) render(); });
})();

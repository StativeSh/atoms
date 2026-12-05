// ChemVerse — lab notebook page: lists ChemVerse.notebook entries with reopen links,
// notes, delete, JSON/Markdown export and JSON import.
(function () {
    'use strict';

    const CV = window.ChemVerse;
    const NB = CV.notebook;
    const $ = id => document.getElementById(id);
    const list = $('nb-list');
    const empty = $('nb-empty');
    const search = $('nb-search');
    const statusEl = $('nb-status');

    function h(tag, props, ...children) {
        const el = document.createElement(tag);
        Object.entries(props || {}).forEach(([k, v]) => {
            if (v === null || v === undefined || v === false) return;
            if (k === 'className') el.className = v;
            else if (k === 'text') el.textContent = v;
            else if (k in el && typeof v !== 'string') el[k] = v;
            else el.setAttribute(k, v);
        });
        children.flat().forEach(c => { if (c !== null && c !== undefined) el.append(c); });
        return el;
    }

    function say(msg) { statusEl.textContent = msg; }

    /** Only relative links to our own pages may be reopened. */
    function safeHref(url) {
        if (!url || /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//')) return null;
        return url;
    }

    const when = ts => new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    function value(v) {
        if (typeof v === 'number') return CV.fmt && CV.fmt.num ? CV.fmt.num(v, 4) : String(v);
        if (typeof v === 'object' && v !== null) return JSON.stringify(v);
        return String(v);
    }

    function entryView(e) {
        const titleId = 'nb-title-' + e.id;
        const href = safeHref(e.url);
        const keys = Object.keys(e.data || {});
        const notesId = 'nb-notes-' + e.id;
        const notes = h('textarea', { id: notesId, rows: 3, placeholder: 'Observations, conclusions, questions…' });
        notes.value = e.notes || '';
        let timer = null;
        notes.addEventListener('input', () => {
            clearTimeout(timer);
            timer = setTimeout(() => { NB.update(e.id, { notes: notes.value }); say('Note saved.'); }, 400);
        });
        notes.addEventListener('blur', () => { clearTimeout(timer); NB.update(e.id, { notes: notes.value }); });
        const del = h('button', { type: 'button', className: 'btn btn-quiet nb-danger', 'aria-describedby': titleId, text: 'Delete' });
        del.addEventListener('click', () => {
            if (!window.confirm('Delete “' + e.title + '” from your notebook?')) return;
            NB.remove(e.id);
            say('Entry deleted.');
            render();
            search.focus();
        });
        return h('li', { className: 'nb-entry', id: e.id, 'data-tool': e.tool, 'aria-labelledby': titleId },
            e.image ? h('img', { className: 'nb-thumb', src: e.image, alt: 'Thumbnail of ' + e.title, loading: 'lazy' })
                : h('div', { className: 'nb-thumb nb-thumb-empty', 'aria-hidden': 'true', text: 'No picture' }),
            h('div', { className: 'nb-body' },
                h('div', { className: 'nb-top' },
                    h('h2', { className: 'nb-title', id: titleId, text: e.title }),
                    h('span', { className: 'nb-tool', text: e.tool }),
                    h('time', { className: 'nb-time', dateTime: new Date(e.ts).toISOString(), text: when(e.ts) })),
                keys.length ? h('dl', { className: 'nb-data', 'aria-label': 'Readouts' },
                    keys.map(k => h('div', {}, h('dt', { text: k }), h('dd', { text: value(e.data[k]) })))) : null,
                h('div', { className: 'nb-notes' }, h('label', { for: notesId, text: 'Notes' }), notes),
                h('div', { className: 'nb-row-actions' },
                    href ? h('a', { className: 'btn btn-primary', href, 'aria-describedby': titleId, text: 'Reopen' }) : null,
                    del)));
    }

    function matches(e, q) {
        if (!q) return true;
        return (e.title + ' ' + e.tool + ' ' + (e.notes || '')).toLowerCase().includes(q);
    }

    function render() {
        const all = NB.list();
        const q = search.value.trim().toLowerCase();
        const shown = all.filter(e => matches(e, q));
        list.replaceChildren(...shown.map(entryView));
        empty.hidden = all.length > 0;
        if (all.length && q) say(shown.length + ' of ' + all.length + ' entries match.');
        const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
        if (target && target.classList.contains('nb-entry')) {
            target.classList.add('is-target');
            target.scrollIntoView({ block: 'center' });
        }
    }

    function download(name, text, type) {
        const url = URL.createObjectURL(new Blob([text], { type }));
        const a = h('a', { href: url, download: name });
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    const stamp = () => new Date().toISOString().slice(0, 10);

    $('nb-export-json').addEventListener('click', () => {
        download('chemverse-notebook-' + stamp() + '.json', NB.exportJSON(), 'application/json');
        say('Exported ' + NB.list().length + ' entries as JSON.');
    });
    $('nb-export-md').addEventListener('click', () => {
        download('chemverse-notebook-' + stamp() + '.md', NB.toMarkdown(), 'text/markdown');
        say('Exported ' + NB.list().length + ' entries as Markdown.');
    });
    // PDF export (pdf-lite.js, loaded on demand; works offline).
    const pdfBtn = h('button', { type: 'button', className: 'btn btn-quiet', id: 'nb-export-pdf', text: 'Export PDF' });
    $('nb-export-md').after(pdfBtn);
    pdfBtn.addEventListener('click', () => {
        const entries = NB.list();
        CV.loadScript('pdf-lite.js').then(() => {
            const doc = window.PdfLite.create({ title: 'ChemVerse lab notebook' });
            doc.heading('ChemVerse lab notebook', 1);
            doc.paragraph('Exported ' + stamp() + ' · ' + entries.length + (entries.length === 1 ? ' entry' : ' entries'), { muted: true });
            entries.forEach(e => {
                doc.heading(e.title, 2);
                doc.paragraph('Tool: ' + e.tool + ' · saved ' + new Date(e.ts).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' + (e.url ? ' · ' + e.url : ''), { size: 9, muted: true });
                const keys = Object.keys(e.data || {});
                if (keys.length) doc.table({ columns: ['Quantity', 'Value'], rows: keys.map(k => [k, value(e.data[k])]), widths: [3, 2] });
                if (e.notes) doc.paragraph('Notes: ' + e.notes);
            });
            doc.download('chemverse-notebook-' + stamp() + '.pdf');
            say('Exported ' + entries.length + ' entries as PDF.');
        }).catch(() => say('PDF export is not available.'));
    });
    $('nb-import').addEventListener('change', (ev) => {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        file.text().then(text => {
            const n = NB.importJSON(text);
            say('Imported ' + n + (n === 1 ? ' entry.' : ' entries.'));
            render();
        }).catch(err => say('Import failed: ' + (err && err.message ? err.message : 'not a notebook file') + '.'))
            .finally(() => { ev.target.value = ''; });
    });
    $('nb-clear').addEventListener('click', () => {
        if (!NB.list().length || !window.confirm('Delete every notebook entry? Export first if you want a copy.')) return;
        NB.clear();
        say('Notebook cleared.');
        render();
    });
    search.addEventListener('input', render);
    window.addEventListener('storage', (e) => { if (e.key === NB.key) render(); });

    render();
})();

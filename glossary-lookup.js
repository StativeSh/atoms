// ═══════════════════════════════════════════════════════════════
//  ChemVerse — glossary-lookup.js
//  Loads glossary.json once and answers lookups for explain tooltips.
//
//  ChemGlossary.ready              Promise<entries[]> (starts loading on script load)
//  ChemGlossary.get(term)          entry | null  (by id, term or alias, case-insensitive;
//                                  null until ready — call after `await ChemGlossary.ready`)
//  ChemGlossary.all()              entries[]
//  ChemGlossary.topics()           { topicId: label }
//  ChemGlossary.search(query)      entries ranked by match
//  ChemGlossary.url(term)          "glossary.html#<id>"
//  ChemGlossary.slug(text)         id used in URLs
//
//  Entry: { id, term, topic, short, long, related: [term], tools: [toolId], aliases?: [] }
// ═══════════════════════════════════════════════════════════════
const ChemGlossary = (function () {
    'use strict';

    let entries = [], topicMap = {};
    const index = new Map();

    function slug(text) {
        return String(text).toLowerCase().replace(/[–—]/g, '-').replace(/['′]/g, '')
            .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    }
    const norm = s => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();

    function ingest(data) {
        entries = Array.isArray(data && data.terms) ? data.terms : [];
        topicMap = (data && data.topics) || {};
        index.clear();
        for (const e of entries) {
            [e.id, e.term, slug(e.term), ...(e.aliases || [])].forEach(k => index.set(norm(k), e));
        }
        return entries;
    }

    const src = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src)
        ? new URL('glossary.json', document.currentScript.src).href : 'glossary.json';
    const ready = (typeof fetch === 'function')
        ? fetch(src).then(r => { if (!r.ok) throw new Error('glossary.json ' + r.status); return r.json(); })
            .then(ingest)
            .catch(err => { console.warn('[glossary]', err); return ingest({ terms: [] }); })
        : Promise.resolve(entries);

    function get(term) {
        if (term === undefined || term === null) return null;
        return index.get(norm(term)) || index.get(norm(slug(term))) || null;
    }

    function search(query) {
        const q = norm(query || '');
        if (!q) return entries.slice();
        const scored = [];
        for (const e of entries) {
            const term = norm(e.term);
            const aliases = (e.aliases || []).map(norm);
            let score = 0;
            if (term === q || aliases.includes(q)) score = 100;
            else if (term.startsWith(q) || aliases.some(a => a.startsWith(q))) score = 60;
            else if (term.includes(q) || aliases.some(a => a.includes(q))) score = 40;
            else if (norm(e.short).includes(q)) score = 20;
            else if (norm(e.long).includes(q)) score = 10;
            if (score) scored.push({ e, score });
        }
        return scored.sort((a, b) => b.score - a.score || a.e.term.localeCompare(b.e.term)).map(x => x.e);
    }

    return Object.freeze({
        ready,
        get,
        search,
        slug,
        all: () => entries.slice(),
        topics: () => Object.assign({}, topicMap),
        url: term => 'glossary.html#' + ((get(term) || {}).id || slug(term)),
        _ingest: ingest,   // for tests
    });
})();

if (typeof window !== 'undefined') window.ChemGlossary = ChemGlossary;

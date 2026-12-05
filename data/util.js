// ============================================
//  ChemVerse — data/util.js
//  escapeHTML for any data interpolated into innerHTML.
//  Tool pages normally use ChemVerse.esc (chemverse.js), which is the
//  same function; this file keeps the old global name for scripts that want it.
//  Classic script: top-level consts are shared with every script on the page.
// ============================================

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
}

// ChemVerse — pdf-lite: a minimal, dependency-free PDF 1.4 writer (no network).
//
//   const doc = PdfLite.create({ title: 'Summary' });
//   doc.heading('Titration', 1);
//   doc.paragraph('Some text that wraps to the page width.');
//   doc.table({ columns: ['Quantity', 'Value'], rows: [['pH', '7.00']] });
//   const bytes = doc.toBytes();          // Uint8Array; doc.toBlob() in a browser
//
// Text uses the standard Helvetica / Helvetica-Bold fonts with WinAnsiEncoding, so no
// font is embedded. Characters outside WinAnsi are transliterated (₂ → 2, ⁻ → -, Δ → Delta,
// → → ->); anything else becomes "?". Pages are A4 by default; text wraps and tables
// break across pages. Classic script: defines the global PdfLite and, under Node,
// module.exports.
const PdfLite = (function () {
    'use strict';

    // Advance widths (1/1000 em) for codes 32–126, from the Adobe AFM files.
    const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
        556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
        667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
        278, 278, 278, 469, 556, 333,
        556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
        334, 260, 334, 584];
    const HELV_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
        556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975,
        722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
        333, 278, 333, 584, 556, 333,
        556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500,
        389, 280, 389, 584];

    // Unicode → WinAnsi (cp1252) bytes for the 0x80–0x9F block.
    const CP1252 = {
        0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
        0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91,
        0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98,
        0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F,
    };
    // Transliterations for characters WinAnsi lacks (common in chemistry text).
    const TRANSLIT = {
        '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
        '₊': '+', '₋': '-', '⁰': '0', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-',
        '−': '-', '‑': '-', '‒': '-', '→': '->', '←': '<-', '⇌': '<=>', '⇄': '<=>', '↔': '<->', '≈': '~', '≤': '<=', '≥': '>=',
        '≠': '!=', '∞': 'inf', '√': 'sqrt', '∑': 'Sum', 'Σ': 'Sum', 'Δ': 'Delta ', 'δ': 'delta', 'α': 'alpha', 'β': 'beta',
        'γ': 'gamma', 'λ': 'lambda', 'μ': 'µ', 'π': 'pi', 'σ': 'sigma', 'ε': 'epsilon', 'θ': 'theta', 'ν': 'nu', 'ξ': 'xi',
        'ψ': 'psi', 'Ω': 'Ohm', 'ω': 'omega', '½': '1/2', '⋅': '·', '∙': '·', '✓': 'yes', '✗': 'no', ' ': ' ',
        ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ', '\t': '    ',
    };
    const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻';

    /** Unicode string → WinAnsi byte string (one char per byte, codes 0–255). */
    function toWinAnsi(str) {
        let out = '';
        let prevSup = false;
        for (const ch of String(str === undefined || str === null ? '' : str).normalize('NFC')) {
            // Superscript runs become ^…: 10⁻⁵ → 10^-5, 10⁻¹² → 10^-12. A lone ² ³ ¹ (cm², m³)
            // exists in WinAnsi and is kept.
            const sup = SUPERSCRIPT.includes(ch) && (prevSup || !'¹²³'.includes(ch));
            if (sup) {
                out += (prevSup ? '' : '^') + ({ '¹': '1', '²': '2', '³': '3' }[ch] || TRANSLIT[ch]);
                prevSup = true;
                continue;
            }
            prevSup = false;
            const code = ch.codePointAt(0);
            if (code === 10 || code === 13) { out += ' '; continue; }
            if (code < 32) continue;
            if (code < 127 || (code >= 0xA0 && code <= 0xFF)) { out += ch; continue; }
            if (CP1252[code]) { out += String.fromCharCode(CP1252[code]); continue; }
            if (Object.prototype.hasOwnProperty.call(TRANSLIT, ch)) { out += toWinAnsi(TRANSLIT[ch]); continue; }
            const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            out += base.length === 1 && base.charCodeAt(0) < 127 ? base : '?';
        }
        return out;
    }

    function charWidth(code, bold) {
        const table = bold ? HELV_BOLD : HELV;
        if (code >= 32 && code <= 126) return table[code - 32];
        return 556;
    }

    /** Width in points of a WinAnsi byte string. */
    function textWidth(bytes, size, bold) {
        let w = 0;
        for (let i = 0; i < bytes.length; i++) w += charWidth(bytes.charCodeAt(i), bold);
        return w * size / 1000;
    }

    /** Escape a byte string for a PDF literal string: \ ( ) and bytes ≥ 128 as octal. */
    function pdfString(bytes) {
        let out = '(';
        for (let i = 0; i < bytes.length; i++) {
            const c = bytes.charCodeAt(i);
            const ch = bytes[i];
            if (ch === '\\' || ch === '(' || ch === ')') out += '\\' + ch;
            else if (c < 32 || c > 126) out += '\\' + c.toString(8).padStart(3, '0');
            else out += ch;
        }
        return out + ')';
    }

    /** Greedy word wrap of a byte string to maxWidth points; words longer than a line are split. */
    function wrap(bytes, size, bold, maxWidth) {
        const lines = [];
        let line = '';
        const fits = t => textWidth(t, size, bold) <= maxWidth;
        for (let word of bytes.split(' ')) {
            if (line && fits(line + ' ' + word)) { line += ' ' + word; continue; }
            if (line) { lines.push(line); line = ''; }
            while (!fits(word) && word.length > 1) {
                let k = 1;
                while (k < word.length && fits(word.slice(0, k + 1))) k++;
                lines.push(word.slice(0, k));
                word = word.slice(k);
            }
            line = word;
        }
        lines.push(line);
        return lines;
    }

    const fmt = n => (Math.round(n * 100) / 100).toString();
    const SIZES = { a4: [595.28, 841.89], letter: [612, 792] };
    const INK = '0.114 0.114 0.122', MUTED = '0.431 0.431 0.451', ACCENT = '0.184 0.357 0.918';

    function create(opts) {
        opts = opts || {};
        const [W, H] = SIZES[opts.pageSize] || SIZES.a4;
        const M = typeof opts.margin === 'number' ? opts.margin : 56;
        const contentW = W - 2 * M;
        const pages = [];
        let ops = null, y = 0;

        function newPage() {
            ops = [];
            pages.push(ops);
            y = H - M;
            if (opts.footer !== false) {
                const label = toWinAnsi(`${opts.title || 'ChemVerse'} · page ${pages.length}`);
                ops.push(`BT /F1 8 Tf ${MUTED} rg 1 0 0 1 ${fmt(M)} ${fmt(M / 2)} Tm ${pdfString(label)} Tj ET`);
            }
        }
        function ensure(h) {
            if (!ops) newPage();
            if (y - h < M) newPage();
        }
        function textLine(bytes, x, size, bold, color) {
            ops.push(`BT /${bold ? 'F2' : 'F1'} ${fmt(size)} Tf ${color || INK} rg 1 0 0 1 ${fmt(x)} ${fmt(y)} Tm ${pdfString(bytes)} Tj ET`);
        }

        const doc = {
            /** Wrapped paragraph. @param {string} text @param {{size?:number, bold?:boolean, muted?:boolean, indent?:number}} [o] */
            paragraph(text, o) {
                o = o || {};
                const size = o.size || 10.5, lead = size * 1.4, indent = o.indent || 0;
                const lines = wrap(toWinAnsi(text), size, Boolean(o.bold), contentW - indent);
                lines.forEach(line => {
                    ensure(lead);
                    y -= size;
                    textLine(line, M + indent, size, Boolean(o.bold), o.muted ? MUTED : INK);
                    y -= lead - size;
                });
                y -= o.after === undefined ? size * 0.5 : o.after;
                return doc;
            },
            /** Heading, level 1–3. Keeps at least two body lines with it on the page. */
            heading(text, level) {
                const size = { 1: 18, 2: 14, 3: 12 }[level || 1] || 12;
                ensure(size * 1.4 + 34);
                if (y < H - M - 1) y -= size * 0.6;
                const lines = wrap(toWinAnsi(text), size, true, contentW);
                lines.forEach(line => { y -= size; textLine(line, M, size, true, level === 1 ? ACCENT : INK); y -= size * 0.35; });
                y -= size * 0.3;
                return doc;
            },
            /** Vertical space in points. */
            spacer(pt) { if (!ops) newPage(); y -= pt || 8; return doc; },
            /**
             * Table with a bold shaded header row and cell borders; cells wrap; rows that do
             * not fit move to the next page and the header repeats.
             * @param {{columns:string[], rows:Array<Array<string|number>>, widths?:number[], size?:number}} t
             */
            table(t) {
                const size = t.size || 9.5, pad = 4, lead = size * 1.3;
                const n = t.columns.length;
                const fr = t.widths && t.widths.length === n ? t.widths : t.columns.map(() => 1);
                const sum = fr.reduce((a, b) => a + b, 0);
                const widths = fr.map(f => f / sum * contentW);
                const layout = (cells, bold) => {
                    const wrapped = cells.map((c, i) => wrap(toWinAnsi(c === undefined || c === null ? '' : String(c)), size, bold, widths[i] - 2 * pad));
                    return { wrapped, h: Math.max(...wrapped.map(l => l.length)) * lead + 2 * pad, bold };
                };
                const head = layout(t.columns, true);
                const drawRow = (row, shade) => {
                    let x = M;
                    if (shade) ops.push(`0.945 0.953 0.976 rg ${fmt(M)} ${fmt(y - row.h)} ${fmt(contentW)} ${fmt(row.h)} re f`);
                    ops.push(`0.85 0.85 0.88 RG 0.5 w ${fmt(M)} ${fmt(y - row.h)} ${fmt(contentW)} ${fmt(row.h)} re S`);
                    row.wrapped.forEach((lines, i) => {
                        if (i > 0) ops.push(`${fmt(x)} ${fmt(y)} m ${fmt(x)} ${fmt(y - row.h)} l S`);
                        const top = y;
                        lines.forEach((line, j) => {
                            y = top - pad - size - j * lead + 1.5;
                            textLine(line, x + pad, size, row.bold);
                        });
                        y = top;
                        x += widths[i];
                    });
                    y -= row.h;
                };
                ensure(head.h + lead * 2 + 2 * pad);
                drawRow(head, true);
                t.rows.forEach(r => {
                    const row = layout(r, false);
                    if (y - row.h < M) { newPage(); drawRow(head, true); }
                    drawRow(row, false);
                });
                y -= size;
                return doc;
            },
            /** Number of pages so far. */
            get pageCount() { return pages.length; },
            /** The finished file as a byte string (one char per byte). */
            output() {
                if (!pages.length) newPage();
                const objects = [];          // index i → object number i + 1
                const add = body => { objects.push(body); return objects.length; };
                const catalog = add(null), pagesObj = add(null);
                const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
                const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
                const d = new Date(opts.date || Date.now());
                const pad2 = v => String(v).padStart(2, '0');
                const stamp = `D:${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
                const info = add(`<< /Title ${pdfString(toWinAnsi(opts.title || 'ChemVerse'))} /Producer (ChemVerse pdf-lite) /CreationDate (${stamp}) >>`);
                const kids = pages.map(p => {
                    const stream = p.join('\n');
                    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
                    return add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${fmt(W)} ${fmt(H)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`);
                });
                objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
                objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
                let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
                const offsets = [];
                objects.forEach((body, i) => {
                    offsets.push(out.length);
                    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
                });
                const xref = out.length;
                out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
                offsets.forEach(o => { out += String(o).padStart(10, '0') + ' 00000 n \n'; });
                out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
                return out;
            },
            toBytes() {
                const s = doc.output();
                const bytes = new Uint8Array(s.length);
                for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xFF;
                return bytes;
            },
            toBlob() { return new Blob([doc.toBytes()], { type: 'application/pdf' }); },
            /** Trigger a download in the browser. */
            download(filename) {
                const url = URL.createObjectURL(doc.toBlob());
                const a = document.createElement('a');
                a.href = url; a.download = filename || 'chemverse.pdf'; a.hidden = true;
                document.body.append(a);
                a.click();
                setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 0);
            },
        };
        return doc;
    }

    return Object.freeze({ create, toWinAnsi, textWidth, wrap, pdfString });
})();

if (typeof window !== 'undefined') window.PdfLite = PdfLite;
if (typeof module !== 'undefined' && module.exports) module.exports = PdfLite;

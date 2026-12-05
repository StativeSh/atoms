// Unit tests for pdf-lite.js: parse the generated file's structure (header, objects,
// xref offsets, trailer, stream lengths, %%EOF) without any PDF library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { loadScripts, ROOT } from './load.mjs';

const require = createRequire(import.meta.url);
const PdfLite = require(path.join(ROOT, 'pdf-lite.js'));

/** Parse a PDF byte string into { version, xrefOffset, entries, trailer, objects }. */
function parse(pdf) {
    assert.ok(pdf.startsWith('%PDF-1.4\n'), 'header %PDF-1.4');
    assert.ok(pdf.endsWith('%%EOF\n'), 'ends with %%EOF');
    const sx = /startxref\n(\d+)\n%%EOF\n$/.exec(pdf);
    assert.ok(sx, 'startxref before %%EOF');
    const xrefOffset = Number(sx[1]);
    assert.equal(pdf.slice(xrefOffset, xrefOffset + 5), 'xref\n', 'startxref points at the xref table');
    const head = /^xref\n0 (\d+)\n/.exec(pdf.slice(xrefOffset));
    assert.ok(head, 'xref subsection header');
    const count = Number(head[1]);
    const tableStart = xrefOffset + head[0].length;
    const entries = [];
    for (let i = 0; i < count; i++) {
        const line = pdf.slice(tableStart + i * 20, tableStart + (i + 1) * 20);
        assert.match(line, /^\d{10} \d{5} [nf] \n$/, `xref entry ${i} is 20 bytes`);
        entries.push({ offset: Number(line.slice(0, 10)), gen: Number(line.slice(11, 16)), type: line[17] });
    }
    assert.equal(entries[0].type, 'f');
    assert.equal(entries[0].gen, 65535);
    const trailerText = pdf.slice(tableStart + count * 20);
    assert.match(trailerText, /^trailer\n<<.*>>\nstartxref\n/s);
    const size = Number(/\/Size (\d+)/.exec(trailerText)[1]);
    assert.equal(size, count, '/Size equals the number of xref entries');
    const root = Number(/\/Root (\d+) 0 R/.exec(trailerText)[1]);
    const objects = {};
    entries.slice(1).forEach((e, i) => {
        const n = i + 1;
        assert.equal(e.type, 'n');
        const at = pdf.slice(e.offset);
        assert.ok(at.startsWith(`${n} 0 obj\n`), `xref offset of object ${n} points at "${n} 0 obj"`);
        objects[n] = at.slice(0, at.indexOf('\nendobj\n'));
    });
    return { xrefOffset, entries, size, root, objects };
}

function streamOf(obj) {
    const len = Number(/\/Length (\d+)/.exec(obj)[1]);
    const start = obj.indexOf('stream\n') + 'stream\n'.length;
    const end = obj.lastIndexOf('\nendstream');
    return { len, body: obj.slice(start, end) };
}

test('minimal document has a valid structure', () => {
    const doc = PdfLite.create({ title: 'Test', date: Date.UTC(2026, 0, 2, 3, 4, 5) });
    doc.heading('Hello', 1).paragraph('World');
    const pdf = doc.output();
    const { objects, root } = parse(pdf);
    assert.match(objects[root], /\/Type \/Catalog/);
    const pagesNum = Number(/\/Pages (\d+) 0 R/.exec(objects[root])[1]);
    assert.match(objects[pagesNum], /\/Type \/Pages .*\/Count 1/);
    assert.ok(Object.values(objects).some(o => /\/BaseFont \/Helvetica \/Encoding \/WinAnsiEncoding/.test(o)));
    assert.ok(Object.values(objects).some(o => /\/BaseFont \/Helvetica-Bold/.test(o)));
    assert.ok(Object.values(objects).some(o => o.includes('/CreationDate (D:20260102030405Z)')));
    const content = Object.values(objects).find(o => o.includes('stream\n'));
    const { len, body } = streamOf(content);
    assert.equal(body.length, len, '/Length matches the stream bytes');
    assert.ok(body.includes('(Hello) Tj'));
    assert.ok(body.includes('(World) Tj'));
});

test('bytes are binary-safe and match output()', () => {
    const doc = PdfLite.create();
    doc.paragraph('Temperature 25 °C × 2');
    const s = doc.output();
    const b = doc.toBytes();
    assert.equal(b.length, s.length);
    assert.equal(b['%PDF-1.4\n%'.length], 0xE2, 'binary comment after the header');
    for (let i = 0; i < s.length; i++) assert.ok(s.charCodeAt(i) < 256);
    parse(s);
});

test('long text and tables break onto several pages; every page and stream is consistent', () => {
    const doc = PdfLite.create({ title: 'Long' });
    doc.heading('Report', 1);
    for (let i = 0; i < 40; i++) doc.paragraph(`Paragraph ${i}: ` + 'lorem ipsum dolor sit amet '.repeat(12));
    doc.table({ columns: ['#', 'Quantity', 'Value'], rows: Array.from({ length: 120 }, (_, i) => [String(i), `Item (${i})`, 'x'.repeat(i % 50)]), widths: [1, 3, 3] });
    const pdf = doc.output();
    const { objects, root } = parse(pdf);
    const pagesObj = objects[Number(/\/Pages (\d+) 0 R/.exec(objects[root])[1])];
    const count = Number(/\/Count (\d+)/.exec(pagesObj)[1]);
    assert.ok(count > 3, `several pages (${count})`);
    assert.equal(count, doc.pageCount);
    const kids = [...pagesObj.matchAll(/(\d+) 0 R/g)].map(m => Number(m[1]));
    assert.equal(kids.length, count);
    kids.forEach(k => {
        assert.match(objects[k], /\/Type \/Page /);
        const c = Number(/\/Contents (\d+) 0 R/.exec(objects[k])[1]);
        const { len, body } = streamOf(objects[c]);
        assert.equal(body.length, len);
    });
    assert.ok(pdf.includes('(Item \\(119\\)) Tj'), 'table cells escape parentheses');
});

test('text escaping and WinAnsi transliteration', () => {
    assert.equal(PdfLite.pdfString('a(b)c\\'), '(a\\(b\\)c\\\\)');
    assert.equal(PdfLite.toWinAnsi('H₂O → H⁺ + OH⁻'), 'H2O -> H^+ + OH^-');
    assert.equal(PdfLite.toWinAnsi('1.8 × 10⁻⁵'), '1.8 × 10^-5');
    assert.equal(PdfLite.toWinAnsi('10⁻¹²'), '10^-12');
    assert.equal(PdfLite.toWinAnsi('cm²'), 'cm²');
    assert.equal(PdfLite.toWinAnsi('ΔH − TΔS'), 'Delta H - TDelta S');
    assert.equal(PdfLite.toWinAnsi('“quoted” — dash'), '\x93quoted\x94 \x97 dash');
    assert.equal(PdfLite.pdfString(PdfLite.toWinAnsi('25 °C')), '(25 \\260C)');
    assert.equal(PdfLite.toWinAnsi('漢'), '?');
});

test('word wrap fits the width and keeps every word', () => {
    const text = 'The quick brown fox jumps over the lazy dog '.repeat(10).trim();
    const lines = PdfLite.wrap(text, 10, false, 200);
    assert.ok(lines.length > 1);
    lines.forEach(l => assert.ok(PdfLite.textWidth(l, 10, false) <= 200 + 1e-9));
    assert.equal(lines.join(' '), text);
    const long = PdfLite.wrap('x'.repeat(300), 10, false, 100);
    assert.ok(long.length > 1 && long.every(l => PdfLite.textWidth(l, 10, false) <= 100));
    assert.equal(long.join(''), 'x'.repeat(300));
});

test('loads as a classic script too (global PdfLite)', () => {
    const { PdfLite: P } = loadScripts(['pdf-lite.js'], ['PdfLite']);
    parse(P.create().paragraph('ok').output());
});

test('investigate.js summaryPdf renders a student summary', () => {
    const { ChemInvestigate } = loadScripts(['investigate.js'], ['ChemInvestigate']);
    const data = {
        title: 'Find the concentration (unknown)', tool: 'Titration', id: 'titration-unknown-acid', seed: 5, date: '2026-12-01 10:00',
        student: 'Ada', stages: [{ title: 'Predict', status: 'done', prompt: 'Predict Ve.', answers: [['Predicted equivalence volume', '20 mL']], attempts: 1, hints: 0 }],
        quiz: { correct: 2, total: 3, items: [['Q1', '4.74', 'correct'], ['Q2', '7', 'incorrect'], ['Q3', 'above', 'correct']] }, score: 75,
    };
    const pdf = ChemInvestigate.summaryPdf(data, PdfLite).output();
    parse(pdf);
    assert.ok(pdf.includes('(Find the concentration \\(unknown\\)) Tj'));
    assert.ok(pdf.includes('(Quiz: 2 / 3) Tj'));
    assert.ok(pdf.includes('(Score: 75 % \\(stages right first time plus quiz\\)) Tj'));
});

// ============================================
//  ChemVerse — orbitals/ui.js
//  DOM side of the orbital viewer: element list, subshell buttons, legend,
//  Slater table and readouts, energy-level diagram and the r²R² radial plot.
//  No Three.js here; data goes into the DOM with textContent / DOM building.
// ============================================

import {
    BOHR_PM, radialDistribution, radialNodes, mostProbableRadius, superscript,
} from './sampling.js';
import { ORBITAL_COLORS, hex } from './scene.js';

const CV = window.ChemVerse;
const fmt = (x, sig = 3) => CV.fmt.num(x, sig);

/** Create an element with optional class, text and children. */
export function el(tag, opts = {}, ...children) {
    const node = document.createElement(tag);
    if (opts.cls) node.className = opts.cls;
    if (opts.text !== undefined) node.textContent = opts.text;
    if (opts.attrs) Object.entries(opts.attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (opts.style) Object.assign(node.style, opts.style);
    children.flat().forEach(c => c != null && node.append(c));
    return node;
}

/** Label-text colours by l (the ≥ 4.5:1 --text-* variants). */
export function textColors() {
    const p = CV.palette;
    return [p.get('text-blue'), p.get('text-green'), p.get('text-amber'), p.get('text-red')];
}

export function populateElementSelect(select, elements, z) {
    select.replaceChildren(...[...elements].sort((a, b) => a.z - b.z).map(e => {
        const o = el('option', { text: `${e.z} — ${e.symbol} (${e.name})`, attrs: { value: e.z } });
        if (e.z === z) o.selected = true;
        return o;
    }));
}

export function renderSubshellButtons(container, config, current, onPick) {
    const tc = textColors();
    const make = (label, text, l) => {
        const active = current === label;
        const b = el('button', { cls: 'subshell-btn' + (active ? ' active' : ''), text, attrs: { type: 'button', 'aria-pressed': String(active), 'data-subshell': label } });
        if (l !== undefined) {
            b.style.borderColor = tc[l];
            if (active) { b.style.color = tc[l]; b.style.backgroundColor = CV.palette.alpha(tc[l], 0.12); }
        }
        b.addEventListener('click', () => onPick(label));
        return b;
    };
    container.replaceChildren(make('all', 'All'), ...config.map(s => make(s.label, s.label, s.l)));
}

export function renderLegend(container, config, schemeName) {
    const scheme = ORBITAL_COLORS[schemeName];
    const item = (color, text) => el('div', { cls: 'legend-item' }, el('span', { cls: 'legend-dot', style: { background: color } }), el('span', { text }));
    const names = ['s orbital', 'p orbital', 'd orbital', 'f orbital'];
    container.replaceChildren(
        item(hex(scheme.proton), 'Proton'), item(hex(scheme.neutron), 'Neutron'),
        ...[...new Set(config.map(s => s.l))].map(l => item(hex([scheme.s, scheme.p, scheme.d, scheme.f][l]), `${names[l]} (l=${l})`)),
        el('div', { cls: 'legend-item legend-note', text: 'Point colour: probability density, periwinkle (low) to deep red (high).' }),
    );
}

/** Slater table: one row per occupied subshell. */
export function renderSlaterTable(tbody, analysis, selected, onPick) {
    tbody.replaceChildren(...analysis.map(s => {
        const row = el('tr', { cls: s.label === selected ? 'is-selected' : '', attrs: { 'data-subshell': s.label } },
            el('th', { attrs: { scope: 'row' } }, el('button', { cls: 'link-btn', text: `${s.label}${superscript(s.electrons)}`, attrs: { type: 'button' } })),
            el('td', { text: s.zeff.toFixed(2) }),
            el('td', { text: fmt(s.meanRadius * BOHR_PM, 3) }),
            el('td', { text: fmt(s.energy, 3) }),
        );
        row.querySelector('button').addEventListener('click', () => onPick(s.label));
        return row;
    }));
}

/** Write a key → value map into elements found by id. */
export function setReadouts(map) {
    Object.entries(map).forEach(([id, text]) => {
        const node = document.getElementById(id);
        if (node && node.textContent !== text) node.textContent = text;
    });
}

// ─── Energy-level diagram ────────────────────────────────────────

export function drawEnergyDiagram(h, config, highlight, schemeName) {
    const { ctx } = h;
    const W = h.width, H = h.height;
    const p = CV.palette;
    const scheme = ORBITAL_COLORS[schemeName];
    const colors = [scheme.s, scheme.p, scheme.d, scheme.f].map(hex);
    const tc = textColors();
    ctx.clearRect(0, 0, W, H);
    const pad = { top: 20, bottom: 12, left: 40, right: 12 };
    const levelH = Math.min(26, (H - pad.top - pad.bottom) / Math.max(1, config.length));

    ctx.strokeStyle = p.alpha(p.ink, 0.5);
    ctx.fillStyle = p.alpha(p.ink, 0.5);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(20, H - pad.bottom); ctx.lineTo(20, pad.top - 5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(16, pad.top + 2); ctx.lineTo(20, pad.top - 8); ctx.lineTo(24, pad.top + 2); ctx.fill();
    ctx.save();
    ctx.fillStyle = p.muted;
    ctx.font = p.font(12, 400, 'body');
    ctx.translate(10, H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText('Energy ↑', 0, 0);
    ctx.restore();

    config.forEach((sub, idx) => {
        const y = H - pad.bottom - (idx + 1) * levelH;
        const x = pad.left, lineW = W - pad.left - pad.right;
        const active = highlight === 'all' || highlight === sub.label;
        const faint = p.alpha(p.ink, 0.28);
        ctx.strokeStyle = active ? colors[sub.l] : faint;
        ctx.lineWidth = active ? 2.5 : 1;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + lineW, y); ctx.stroke();
        const k = 2 * sub.l + 1;
        const boxW = Math.max(10, Math.min(20, (lineW - 50) / k - 4));
        // Hund's rule: singly fill every box before pairing.
        for (let m = 0; m < k; m++) {
            const e = Number(m < sub.electrons) + Number(m + k < sub.electrons);
            const bx = x + 45 + m * (boxW + 4);
            ctx.strokeStyle = active ? colors[sub.l] : faint;
            ctx.lineWidth = 1;
            ctx.strokeRect(bx, y - 10, boxW, 12);
            ctx.fillStyle = active ? tc[sub.l] : p.muted;
            ctx.font = p.font(12, 700, 'body');
            ctx.textAlign = 'center';
            if (e >= 1) ctx.fillText('↑', bx + boxW / 2 - (e > 1 ? 3 : 0), y);
            if (e >= 2) ctx.fillText('↓', bx + boxW / 2 + 3, y);
        }
        ctx.fillStyle = active ? p.ink : p.muted;
        ctx.font = p.font(11, active ? 700 : 400, 'body');
        ctx.textAlign = 'left';
        ctx.fillText(sub.label, x + 2, y + 3);
    });
}

// ─── Radial distribution plot ───────────────────────────────────

/**
 * r²R² for the selected subshell (bold) with its radial nodes marked, and the
 * atom's other occupied subshells faintly for comparison. r in a₀.
 * @returns {{peak:number, nodes:number[], rMax:number}}
 */
export function drawRadialPlot(h, analysis, selected, schemeName) {
    const { ctx } = h;
    const W = h.width, H = h.height, p = CV.palette;
    ctx.clearRect(0, 0, W, H);
    const sel = analysis.find(s => s.label === selected);
    const box = { x: 52, y: 24, w: Math.max(40, W - 64), h: Math.max(40, H - 70) };
    if (!sel) { CV.chart.placeholder(ctx, box, 'Pick a subshell'); return null; }
    const scheme = ORBITAL_COLORS[schemeName];
    const color = hex([scheme.s, scheme.p, scheme.d, scheme.f][sel.l]);

    // x range: until the selected curve's tail drops below 0.1 % of its peak.
    const rLimit = (4 * sel.n + 40) * sel.n / (2 * sel.zeff);
    let peak = 0, rMax = rLimit;
    const N = 600;
    const curve = [];
    for (let i = 0; i <= N; i++) {
        const r = i * rLimit / N;
        const P = radialDistribution(sel.n, sel.l, r, sel.zeff);
        curve.push([r, P]);
        peak = Math.max(peak, P);
    }
    for (let i = N; i >= 0; i--) { if (curve[i][1] > peak * 1e-3) { rMax = Math.min(rLimit, curve[i][0] * 1.08); break; } }

    const map = CV.chart.axes(ctx, box, {
        xRange: [0, rMax], yRange: [0, peak * 1.12], xLabel: 'r / a₀', yLabel: 'r²R² / a₀⁻¹',
        ticks: { x: 5, y: 4 },
    });
    analysis.forEach(s => {
        if (s === sel) return;
        const pts = [];
        for (let i = 0; i <= 300; i++) { const r = i * rMax / 300; pts.push([r, radialDistribution(s.n, s.l, r, s.zeff)]); }
        CV.chart.line(ctx, map, pts, { color: p.alpha(p.muted, 0.35), width: 1 });
    });
    const fine = [];
    for (let i = 0; i <= N; i++) { const r = i * rMax / N; fine.push([r, radialDistribution(sel.n, sel.l, r, sel.zeff)]); }
    CV.chart.line(ctx, map, fine, { color, width: 2.5 });

    // ⟨r⟩
    if (sel.meanRadius <= rMax) {
        const x = map.x(sel.meanRadius);
        ctx.save();
        ctx.strokeStyle = p.muted; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, box.y); ctx.lineTo(x, box.y + box.h); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = p.get('muted-strong'); ctx.font = p.font(11, 500, 'body'); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText('⟨r⟩', x + 3, box.y + 2);
        ctx.restore();
    }
    // Radial nodes
    const nodes = radialNodes(sel.n, sel.l, sel.zeff);
    ctx.save();
    nodes.forEach(r => {
        const x = map.x(r), y = map.y(0);
        ctx.strokeStyle = p.get('data-violet'); ctx.lineWidth = 2; ctx.fillStyle = p.card;
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });
    // Title and key above the plot box
    ctx.fillStyle = p.ink; ctx.font = p.font(12, 600, 'body'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(`${sel.label}   Z_eff = ${sel.zeff.toFixed(2)}`, box.x, 10);
    if (nodes.length) {
        const kx = box.x + box.w - 70;
        ctx.strokeStyle = p.get('data-violet'); ctx.lineWidth = 2; ctx.fillStyle = p.card;
        ctx.beginPath(); ctx.arc(kx, 10, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = p.get('text-violet'); ctx.font = p.font(11, 500, 'body');
        ctx.fillText('radial node', kx + 8, 10);
    }
    ctx.restore();
    return { peak: mostProbableRadius(sel.n, sel.l, sel.zeff), nodes, rMax };
}

// ─── Inspect tooltip ────────────────────────────────────────────

/** Fill the tooltip with a bold title and plain lines. */
export function showTooltip(tooltip, content, title, lines, x, y) {
    content.replaceChildren(el('strong', { text: title }), ...lines.flatMap(t => [el('br'), t]));
    tooltip.style.left = Math.min(x + 15, window.innerWidth - 280) + 'px';
    tooltip.style.top = y - 10 + 'px';
    tooltip.classList.remove('hidden');
    clearTimeout(showTooltip.timer);
    showTooltip.timer = setTimeout(() => tooltip.classList.add('hidden'), 4000);
}

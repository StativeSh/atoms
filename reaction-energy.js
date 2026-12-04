// ============================================
//  ChemVerse — reaction-energy.js
//  Reaction-coordinate energy diagram for the Reaction Lab (canvas 2D).
//  Classic script: defines ReactionEnergy. Colours come from ChemVerse.palette.
// ============================================

const ReactionEnergy = (() => {
    'use strict';

    /**
     * Draw an energy profile: reactants at 0, transition state at Ea, products at ΔH.
     * With `EaCat`, a dashed lower-barrier catalysed path is drawn too.
     *
     * @param {CanvasRenderingContext2D} ctx  scaled to CSS px
     * @param {number} w   CSS px
     * @param {number} h   CSS px
     * @param {object} o
     * @param {number} o.dH        display units
     * @param {number} o.Ea        display units (≥ max(0, ΔH) is enforced)
     * @param {number|null} [o.EaCat]
     * @param {boolean} [o.catalysed]  emphasise the catalysed path
     * @param {string} o.unit      'kJ' | 'kcal'
     * @param {(v:number) => string} o.format
     */
    function draw(ctx, w, h, o) {
        const P = ChemVerse.palette;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = P.card;
        ctx.fillRect(0, 0, w, h);

        const dH = o.dH;
        const Ea = Math.max(o.Ea, dH, 0);
        const EaCat = o.EaCat == null ? null : Math.max(o.EaCat, dH, 0);
        const padL = 26, padR = 64, padT = 22, padB = 24;
        const plotW = w - padL - padR, plotH = h - padT - padB;
        const minE = Math.min(0, dH), maxE = Math.max(Ea, 0);
        const span = (maxE - minE) || 1;
        const yOf = e => padT + plotH * (1 - (e - minE) / span);

        const rX = padL + plotW * 0.12, pX = padL + plotW * 0.88, tX = padL + plotW * 0.5;
        const rY = yOf(0), pY = yOf(dH);

        // Axes
        ctx.strokeStyle = P.hairline;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, padT - 6);
        ctx.lineTo(padL, h - padB);
        ctx.lineTo(w - 8, h - padB);
        ctx.stroke();

        const curve = (peak) => {
            const tY = yOf(peak);
            ctx.beginPath();
            ctx.moveTo(rX - 18, rY);
            ctx.lineTo(rX, rY);
            ctx.bezierCurveTo(rX + plotW * 0.14, rY, tX - plotW * 0.14, tY, tX, tY);
            ctx.bezierCurveTo(tX + plotW * 0.14, tY, pX - plotW * 0.14, pY, pX, pY);
            ctx.lineTo(pX + 18, pY);
        };

        // Reactant reference line
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = P.alpha(P.accent, 0.35);
        ctx.beginPath();
        ctx.moveTo(rX - 18, rY);
        ctx.lineTo(pX + 18, rY);
        ctx.stroke();

        // Catalysed path
        if (EaCat !== null) {
            ctx.setLineDash([6, 4]);
            ctx.lineWidth = o.catalysed ? 2.5 : 1.5;
            ctx.strokeStyle = o.catalysed ? P['data-green'] : P.alpha(P['data-green'], 0.55);
            curve(EaCat);
            ctx.stroke();
        }
        ctx.setLineDash([]);

        // Uncatalysed path
        ctx.lineWidth = o.catalysed ? 1.5 : 2.5;
        ctx.strokeStyle = o.catalysed ? P.alpha(P.accent, 0.55) : P.accent;
        curve(Ea);
        ctx.stroke();

        // Arrows
        const arrow = (x, y0, y1, color) => {
            if (Math.abs(y1 - y0) < 2) return;
            const dir = y1 < y0 ? 1 : -1;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(x, y0);
            ctx.lineTo(x, y1);
            ctx.moveTo(x - 4, y1 + 6 * dir);
            ctx.lineTo(x, y1);
            ctx.lineTo(x + 4, y1 + 6 * dir);
            ctx.stroke();
        };
        const activeEa = o.catalysed && EaCat !== null ? EaCat : Ea;
        arrow(tX - 14, rY, yOf(activeEa), P['data-pink']);
        const dhColor = dH < 0 ? P['data-orange'] : P['data-blue'];
        arrow(pX + 26, rY, pY, dhColor);

        // Labels
        ctx.font = P.font(11, 600, 'body');
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.fillStyle = P.ink;
        ctx.fillText('Reactants', rX, rY + (dH < 0 ? -9 : 11));
        ctx.fillText('Products', pX, pY + (dH < 0 ? 11 : -9));
        ctx.fillStyle = P['text-violet'];
        ctx.fillText('‡', tX, yOf(Ea) - 9);

        ctx.textAlign = 'right';
        ctx.fillStyle = P['text-violet'];
        ctx.fillText('Eₐ ' + o.format(activeEa), tX - 20, (rY + yOf(activeEa)) / 2);
        ctx.textAlign = 'left';
        ctx.fillStyle = dH < 0 ? P['text-orange'] : P['text-blue'];
        ctx.fillText('ΔH', pX + 32, (rY + pY) / 2 - 7);
        ctx.fillText(o.format(dH), pX + 32, (rY + pY) / 2 + 7);

        if (EaCat !== null) {
            ctx.fillStyle = P['text-green'];
            ctx.font = P.font(10, 500, 'body');
            ctx.textAlign = 'left';
            ctx.fillText(o.catalysed ? 'catalysed path' : 'with catalyst', tX + 8, yOf(EaCat) - 8);
        }

        ctx.fillStyle = P.muted;
        ctx.font = P.font(10, 500, 'body');
        ctx.textAlign = 'center';
        ctx.fillText('Reaction coordinate', padL + plotW / 2, h - 9);
        ctx.save();
        ctx.translate(11, padT + plotH / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText('Energy (' + (o.unit === 'kcal' ? 'kcal/mol' : 'kJ/mol') + ')', 0, 0);
        ctx.restore();
    }

    return Object.freeze({ draw });
})();

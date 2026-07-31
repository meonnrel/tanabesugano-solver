/**
 * Footnote text (still shown on screen) and chart image export. The chart's
 * SVG already carries resolved colors as presentation attributes (see
 * chart.js), so only the <text> elements — styled via CSS classes rather
 * than attributes — need their computed styles copied over before rasterizing
 * a detached clone.
 */

export function buildFootnoteLines(ctx) {
    const lines = [];
    lines.push(`d${ctx.n} diagram computed at C/B = ${ctx.CoverB.toFixed(3)} (CAMMAG 4.5 run, zeta = 0).`);
    if (ctx.ionLabel) lines.push(`Free-ion B for ${ctx.ionLabel} taken as ${ctx.ionB} cm-1 (typical literature value; varies by source).`);
    lines.push('Only Laporte-forbidden, spin-allowed d-d transitions are fitted (all d-d transitions in Oh are Laporte-forbidden).');
    if (ctx.branchNote) lines.push(ctx.branchNote);
    return lines;
}

function inlineComputedStyles(liveRoot, cloneRoot) {
    const liveEls = liveRoot.querySelectorAll('text');
    const cloneEls = cloneRoot.querySelectorAll('text');
    for (let i = 0; i < liveEls.length; i++) {
        const cs = getComputedStyle(liveEls[i]);
        const c = cloneEls[i];
        c.setAttribute('font-family', cs.fontFamily);
        c.setAttribute('font-size', cs.fontSize);
        c.setAttribute('font-weight', cs.fontWeight);
        c.setAttribute('fill', cs.fill !== 'rgb(0, 0, 0)' ? cs.fill : cs.color);
    }
}

export async function downloadChartAsImage(chart, filename = 'tanabe-sugano-diagram.png', scale = 2) {
    const svg = chart.svg;
    const clone = svg.cloneNode(true);
    inlineComputedStyles(svg, clone);

    clone.setAttribute('width', chart.width);
    clone.setAttribute('height', chart.height);
    clone.removeAttribute('tabindex');

    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('x', '0'); bg.setAttribute('y', '0');
    bg.setAttribute('width', String(chart.width)); bg.setAttribute('height', String(chart.height));
    bg.setAttribute('fill', getComputedStyle(document.documentElement).getPropertyValue('--bg-panel').trim() || '#ffffff');
    clone.insertBefore(bg, clone.firstChild);

    const svgString = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);

    try {
        const img = await new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error('Could not rasterize the chart.'));
            image.src = svgUrl;
        });

        const canvas = document.createElement('canvas');
        canvas.width = chart.width * scale;
        canvas.height = chart.height * scale;
        const ctx2d = canvas.getContext('2d');
        ctx2d.scale(scale, scale);
        ctx2d.drawImage(img, 0, 0);

        const pngBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        const pngUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = pngUrl; a.download = filename;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(pngUrl);
    } finally {
        URL.revokeObjectURL(svgUrl);
    }
}

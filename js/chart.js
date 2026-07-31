/**
 * Hand-rendered SVG Tanabe–Sugano diagram: x = Δo/B, y = E/B, both
 * ground-referenced. No charting library, to match the flat-blocky aesthetic
 * and keep the site dependency-free.
 */
import { getCurve } from './diagrams.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PALETTE = ['--curve-allowed-1', '--curve-allowed-2', '--curve-allowed-3', '--curve-allowed-4'];

function el(name, attrs = {}) {
    const e = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
}

export class TSChart {
    constructor(container, { width = 760, height = 440 } = {}) {
        this.container = container;
        this.width = width;
        this.height = height;
        this.margin = { top: 18, right: 84, bottom: 40, left: 50 };

        this.cfg = null;
        this.branch = 'high';
        this.showForbidden = false;
        this.cursorX = null;
        this.peaksCm1 = [];
        this.peakB = null;
        this.assignedBands = null; // { bands, idxArr } for colored highlighting

        this.onCursorDrag = null; // (x) => void, fired continuously while dragging
        this.onCursorCommit = null; // (x) => void, fired on drag end

        this.svg = el('svg', {
            viewBox: `0 0 ${width} ${height}`,
            width: '100%',
            role: 'img',
            'aria-label': 'Tanabe-Sugano diagram',
            tabindex: '0'
        });
        this.svg.classList.add('ts-chart-svg');
        container.appendChild(this.svg);

        this._bindDrag();
        this._bindKeyboard();
    }

    setConfig(cfg, branch) {
        this.cfg = cfg;
        this.branch = branch;
        this._computeScales();
        this.render();
    }

    setShowForbidden(v) { this.showForbidden = v; this.render(); }

    setPeaks(peaksCm1, B) { this.peaksCm1 = peaksCm1 || []; this.peakB = B || null; this.render(); }

    setAssignment(bands, idxArr) { this.assignedBands = bands ? { bands, idxArr } : null; this.render(); }

    setCursorX(x) { this.cursorX = x; this.render(); }

    _computeScales() {
        const { cfg, margin, width, height } = this;
        const xDomain = [0, cfg.xMax];
        let yMax = 0;
        for (const t of cfg.terms) {
            const curve = getCurve(cfg, t);
            for (const v of curve.y) if (v > yMax) yMax = v;
        }
        yMax *= 1.06;

        const plotW = width - margin.left - margin.right;
        const plotH = height - margin.top - margin.bottom;

        this.X = x => margin.left + ((x - xDomain[0]) / (xDomain[1] - xDomain[0])) * plotW;
        this.X.invert = px => xDomain[0] + ((px - margin.left) / plotW) * (xDomain[1] - xDomain[0]);
        this.Y = y => margin.top + (1 - (y - 0) / (yMax - 0)) * plotH;
        this.xDomain = xDomain;
        this.yMax = yMax;
        this.plotW = plotW;
        this.plotH = plotH;
    }

    _pathForCurve(term) {
        const { X, Y } = this;
        const curve = getCurve(this.cfg, term);
        const { x, y, m } = curve;
        let d = `M ${X(x[0]).toFixed(2)},${Y(y[0]).toFixed(2)}`;
        for (let i = 0; i < x.length - 1; i++) {
            const h = x[i + 1] - x[i];
            const c1x = x[i] + h / 3, c1y = y[i] + m[i] * h / 3;
            const c2x = x[i + 1] - h / 3, c2y = y[i + 1] - m[i + 1] * h / 3;
            d += ` C ${X(c1x).toFixed(2)},${Y(c1y).toFixed(2)} ${X(c2x).toFixed(2)},${Y(c2y).toFixed(2)} ${X(x[i + 1]).toFixed(2)},${Y(y[i + 1]).toFixed(2)}`;
        }
        return d;
    }

    render() {
        const { svg, cfg } = this;
        while (svg.firstChild) svg.removeChild(svg.firstChild);
        if (!cfg) return;

        const { X, Y, margin, width, height, plotW, plotH, yMax } = this;
        const style = getComputedStyle(document.documentElement);
        const cv = name => style.getPropertyValue(name).trim();

        // plot background
        svg.appendChild(el('rect', { x: margin.left, y: margin.top, width: plotW, height: plotH, fill: cv('--bg-panel'), stroke: 'none' }));

        // crossover shading: dim whichever side is NOT the active branch
        if (cfg.crossoverX != null) {
            const cxPx = X(cfg.crossoverX);
            if (this.branch === 'high') {
                svg.appendChild(el('rect', { x: cxPx, y: margin.top, width: (margin.left + plotW) - cxPx, height: plotH, fill: cv('--bg-surface'), opacity: '0.72' }));
            } else {
                svg.appendChild(el('rect', { x: margin.left, y: margin.top, width: cxPx - margin.left, height: plotH, fill: cv('--bg-surface'), opacity: '0.72' }));
            }
            const line = el('line', { x1: cxPx, x2: cxPx, y1: margin.top, y2: margin.top + plotH, stroke: cv('--rule-crossover'), 'stroke-width': 2, 'stroke-dasharray': '5,4' });
            svg.appendChild(line);
            const lbl = el('text', { x: cxPx + 4, y: margin.top + 12, class: 'ts-axis-label', fill: cv('--rule-crossover') });
            lbl.textContent = 'spin crossover';
            svg.appendChild(lbl);
        }

        // axes
        svg.appendChild(el('line', { x1: margin.left, x2: margin.left, y1: margin.top, y2: margin.top + plotH, stroke: cv('--text-primary'), 'stroke-width': 2 }));
        svg.appendChild(el('line', { x1: margin.left, x2: margin.left + plotW, y1: margin.top + plotH, y2: margin.top + plotH, stroke: cv('--text-primary'), 'stroke-width': 2 }));

        // tick marks (x)
        const xTickStep = niceStep(cfg.xMax, 8);
        for (let tx = 0; tx <= cfg.xMax + 1e-9; tx += xTickStep) {
            const px = X(tx);
            svg.appendChild(el('line', { x1: px, x2: px, y1: margin.top + plotH, y2: margin.top + plotH + 5, stroke: cv('--text-muted'), 'stroke-width': 1 }));
            const t = el('text', { x: px, y: margin.top + plotH + 18, class: 'ts-axis-label', 'text-anchor': 'middle' });
            t.textContent = Math.round(tx);
            svg.appendChild(t);
        }
        const xAxisTitle = el('text', { x: margin.left + plotW / 2, y: height - 4, class: 'ts-axis-title', 'text-anchor': 'middle' });
        xAxisTitle.textContent = 'Δo / B';
        svg.appendChild(xAxisTitle);

        // tick marks (y)
        const yTickStep = niceStep(yMax, 6);
        for (let ty = 0; ty <= yMax + 1e-9; ty += yTickStep) {
            const py = Y(ty);
            svg.appendChild(el('line', { x1: margin.left - 5, x2: margin.left, y1: py, y2: py, stroke: cv('--text-muted'), 'stroke-width': 1 }));
            const t = el('text', { x: margin.left - 8, y: py + 3, class: 'ts-axis-label', 'text-anchor': 'end' });
            t.textContent = Math.round(ty);
            svg.appendChild(t);
        }
        const yAxisTitle = el('text', {
            x: 12, y: margin.top + plotH / 2, class: 'ts-axis-title', 'text-anchor': 'middle',
            transform: `rotate(-90 12 ${margin.top + plotH / 2})`
        });
        yAxisTitle.textContent = 'E / B';
        svg.appendChild(yAxisTitle);

        // curves
        const groundKey = this.branch === 'low' ? 'isGroundLS' : 'isGroundHS';
        const spinAllowedKey = this.branch === 'low' ? 'spinAllowedLS' : 'spinAllowedHS';
        const assignedCols = new Set();
        if (this.assignedBands) {
            for (const i of this.assignedBands.idxArr) assignedCols.add(this.assignedBands.bands[i].col);
        }

        let colorIdx = 0;
        for (const t of cfg.terms) {
            const isGround = !!t[groundKey];
            const isAllowed = !!t[spinAllowedKey];
            const isAssigned = assignedCols.has(t.col);

            if (!isGround && !isAllowed && !this.showForbidden) continue;

            const d = this._pathForCurve(t);
            let stroke, width, opacity = 1, dash = null;
            if (isGround) { stroke = cv('--text-primary'); width = 2.5; }
            else if (isAllowed) {
                stroke = cv(PALETTE[colorIdx % PALETTE.length]); colorIdx++;
                width = isAssigned || !this.assignedBands ? 3 : 1.6;
                opacity = isAssigned || !this.assignedBands ? 1 : 0.55;
            } else {
                stroke = cv('--curve-muted'); width = 1; opacity = 0.55; dash = '2,3';
            }
            const path = el('path', { d, fill: 'none', stroke, 'stroke-width': width, opacity, 'stroke-linecap': 'square' });
            if (dash) path.setAttribute('stroke-dasharray', dash);
            svg.appendChild(path);

            if (isGround || isAllowed) {
                const lastY = t.E[t.E.length - 1];
                const lbl = el('text', { x: margin.left + plotW + 4, y: Y(lastY) + 3, class: 'ts-curve-label', fill: stroke });
                lbl.textContent = t.display;
                svg.appendChild(lbl);
            }
        }

        // peak ghosts (need a B to convert cm-1 -> E/B)
        if (this.peakB) {
            for (const p of this.peaksCm1) {
                const yData = p / this.peakB;
                if (yData > yMax) continue;
                const py = Y(yData);
                svg.appendChild(el('line', { x1: margin.left, x2: margin.left + plotW, y1: py, y2: py, stroke: cv('--text-muted'), 'stroke-width': 1, 'stroke-dasharray': '6,3', opacity: 0.6 }));
            }
        }

        // cursor
        if (this.cursorX != null) {
            const cx = X(this.cursorX);
            const handle = el('g', { class: 'ts-cursor', tabindex: '0', 'aria-label': 'Fit cursor: drag to change Δo/B' });
            handle.appendChild(el('line', { x1: cx, x2: cx, y1: margin.top, y2: margin.top + plotH, stroke: cv('--accent-cursor'), 'stroke-width': 2 }));
            handle.appendChild(el('rect', { x: cx - 6, y: margin.top - 14, width: 12, height: 12, fill: cv('--accent-cursor') }));
            // hit area for dragging (wider than the visible line)
            handle.appendChild(el('rect', { x: cx - 8, y: margin.top, width: 16, height: plotH, fill: 'transparent', class: 'ts-cursor-hit', style: 'cursor:ew-resize' }));
            svg.appendChild(handle);

            for (const t of cfg.terms) {
                const isGround = !!t[groundKey];
                const isAllowed = !!t[spinAllowedKey];
                if (!isGround && !isAllowed) continue;
                const yv = getCurve(cfg, t).at(this.cursorX);
                const py = Y(yv);
                svg.appendChild(el('circle', { cx, cy: py, r: 4, fill: cv('--bg-panel'), stroke: cv('--text-primary'), 'stroke-width': 1.5 }));
            }
        }

        this._cxPixelBounds = [margin.left, margin.left + plotW];
    }

    _bindDrag() {
        let dragging = false;
        const move = (clientX) => {
            const rect = this.svg.getBoundingClientRect();
            const scale = this.width / rect.width;
            const svgX = (clientX - rect.left) * scale;
            let x = this.X.invert(svgX);
            x = Math.max(this.xDomain[0], Math.min(this.xDomain[1], x));
            this.cursorX = x;
            this.render();
            if (this.onCursorDrag) this.onCursorDrag(x);
        };
        this.svg.addEventListener('pointerdown', (e) => {
            if (!e.target.classList.contains('ts-cursor-hit')) return;
            dragging = true;
            this.svg.setPointerCapture(e.pointerId);
            move(e.clientX);
        });
        this.svg.addEventListener('pointermove', (e) => { if (dragging) move(e.clientX); });
        const end = (e) => {
            if (!dragging) return;
            dragging = false;
            if (this.onCursorCommit) this.onCursorCommit(this.cursorX);
        };
        this.svg.addEventListener('pointerup', end);
        this.svg.addEventListener('pointercancel', end);
    }

    _bindKeyboard() {
        this.svg.addEventListener('keydown', (e) => {
            if (!this.cfg || this.cursorX == null) return;
            const step = (this.xDomain[1] - this.xDomain[0]) / 200;
            let handled = true;
            if (e.key === 'ArrowRight') this.cursorX = Math.min(this.xDomain[1], this.cursorX + step);
            else if (e.key === 'ArrowLeft') this.cursorX = Math.max(this.xDomain[0], this.cursorX - step);
            else handled = false;
            if (handled) {
                e.preventDefault();
                this.render();
                if (this.onCursorDrag) this.onCursorDrag(this.cursorX);
                if (this.onCursorCommit) this.onCursorCommit(this.cursorX);
            }
        });
    }
}

function niceStep(max, targetTicks) {
    const raw = max / targetTicks;
    const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const norm = raw / mag;
    let step;
    if (norm < 1.5) step = 1;
    else if (norm < 3.5) step = 2;
    else if (norm < 7.5) step = 5;
    else step = 10;
    return step * mag;
}

import { UNITS, toWavenumber, fromWavenumber, formatCm1 } from './units.js';
import { loadConfig, getCurve, getBands, hasBranch, xRangeForBranch } from './diagrams.js';
import { ionsForConfig, FREE_ION_B_NOTE } from './ions.js';
import { solve, buildReport, evaluateLsqAt } from './solver.js';
import { TSChart } from './chart.js';
import { exportToCsv, copyReportToClipboard, buildFootnoteLines } from './export.js';

const CONFIG_NOTES = {
    2: { none: 'd² has no spin crossover in Oh — high spin only.' },
    3: { none: 'd³ has no spin crossover in Oh — high spin only.' },
    4: {
        hsZeroBand: false,
        hs: 'High-spin d⁴ (e.g. Cr²⁺, Mn³⁺) has one spin-allowed band (⁵Eg ↔ ⁵T₂g = 10Dq exactly). Enter exactly one peak — Δo comes directly from it; B and β cannot be determined from a single band.',
        ls: 'Low-spin d⁴ is rare and strongly Jahn–Teller distorted — treat a low-spin fit here as approximate at best.'
    },
    5: {
        hs: 'High-spin d⁵ (e.g. Mn²⁺, Fe³⁺) has zero spin-allowed d–d transitions — every band you would actually observe is spin-forbidden. The diagram is shown read-only; switch to Low spin to fit real bands.',
        ls: 'Low-spin d⁵ bands are usually weak and buried under charge-transfer absorption — fits here are often unreliable.'
    },
    6: {
        hs: 'High-spin d⁶ (e.g. Fe²⁺) has one spin-allowed band (⁵T₂g ↔ ⁵Eg = 10Dq exactly). Enter exactly one peak — Δo comes directly from it; B and β cannot be determined from a single band.',
        ls: 'Low-spin d⁶ (e.g. [Co(NH₃)₆]³⁺) is the well-behaved textbook case — two clean spin-allowed bands (¹A₁g → ¹T₁g, ¹T₂g).'
    },
    7: {
        none: null,
        ls: 'Low-spin d⁷ is Jahn–Teller active and rarely genuinely octahedral in practice — treat results as approximate.'
    },
    8: { none: 'd⁸ has no spin crossover in Oh — high spin only.' }
};

const state = {
    n: 2,
    cfg: null,
    branchPref: 'high',
    effectiveBranch: 'high',
    lastSolve: null,   // raw solve() output actually shown
    lastReport: null,
    lastCtx: null,
    sliderMode: 'fit',
    chart: null,
    dragPreview: false
};

let el = {};

function $(id) { return document.getElementById(id); }

function showToast(message, type = 'info') {
    const container = el.toastContainer;
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 5000);
}

function branchLabel(b) { return b === 'low' ? 'Low spin' : b === 'auto' ? 'Auto' : 'High spin'; }

// ---------------------------------------------------------------- band rows

function createBandRow(value = '', unit = 'cm-1') {
    const row = document.createElement('div');
    row.className = 'band-row';

    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'input-control band-value';
    input.placeholder = 'e.g. 17400';
    input.min = '0';
    input.step = 'any';
    if (value !== '') input.value = value;

    const select = document.createElement('select');
    select.className = 'input-control band-unit';
    for (const u of UNITS) {
        const opt = document.createElement('option');
        opt.value = u.id; opt.textContent = u.label;
        select.appendChild(opt);
    }
    select.value = unit;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn-remove-band';
    removeBtn.innerHTML = '<i class="fas fa-times"></i>';
    removeBtn.title = 'Remove this band';
    removeBtn.addEventListener('click', () => row.remove());

    row.appendChild(input); row.appendChild(select); row.appendChild(removeBtn);
    return row;
}

function readPeaksCm1() {
    const rows = [...el.bandsList.querySelectorAll('.band-row')];
    const peaks = [];
    for (const row of rows) {
        const v = parseFloat(row.querySelector('.band-value').value);
        const unit = row.querySelector('.band-unit').value;
        if (!Number.isFinite(v) || v <= 0) continue;
        const cm1 = toWavenumber(v, unit);
        if (Number.isFinite(cm1)) peaks.push(cm1);
    }
    peaks.sort((a, b) => a - b);
    return peaks;
}

function resetBandRows(count) {
    el.bandsList.innerHTML = '';
    for (let i = 0; i < count; i++) el.bandsList.appendChild(createBandRow());
}

function resetBandRowsForBranch(branch) {
    const cap = branch === 'low' ? 4 : 3;
    const bands = getBands(state.cfg, branch, { cap });
    const defaultRows = bands.length === 0 ? 1 : Math.min(3, bands.length);
    resetBandRows(Math.max(1, defaultRows));
}

// -------------------------------------------------------------- config note

function updateConfigNote() {
    const notes = CONFIG_NOTES[state.n] || {};
    let text = null, cls = 'info-box';
    if (state.branchPref === 'high' && notes.hs) { text = notes.hs; cls = 'info-box warn'; }
    else if (state.branchPref === 'low' && notes.ls) { text = notes.ls; cls = 'info-box warn'; }
    else if (state.branchPref === 'auto' && (notes.hs || notes.ls)) {
        text = [notes.hs, notes.ls].filter(Boolean).join(' ');
        cls = 'info-box warn';
    } else if (notes.none) { text = notes.none; cls = 'info-box'; }

    if (text) { el.configNote.textContent = text; el.configNote.className = cls; el.configNote.hidden = false; }
    else { el.configNote.hidden = true; }
}

function updateSpinBranchAvailability() {
    const cfg = state.cfg;
    const radios = [...document.querySelectorAll('input[name="spinBranch"]')];
    const lsAvailable = hasBranch(cfg, 'low');
    for (const r of radios) {
        const pill = r.closest('.radio-pill');
        if (r.value === 'low' || r.value === 'auto') {
            const disabled = !lsAvailable;
            r.disabled = disabled;
            pill.classList.toggle('disabled', disabled);
            if (disabled && r.checked) { r.checked = false; }
        }
    }
    if (!lsAvailable && (state.branchPref === 'low' || state.branchPref === 'auto')) {
        state.branchPref = 'high';
        document.querySelector('input[name="spinBranch"][value="high"]').checked = true;
    }
}

// ------------------------------------------------------------------ ion box

function populateIons() {
    const sel = el.ionSelect;
    sel.innerHTML = '<option value="">&mdash; none &mdash;</option>';
    for (const ion of ionsForConfig(state.n)) {
        const opt = document.createElement('option');
        opt.value = String(ion.B);
        opt.dataset.symbol = ion.symbol;
        opt.textContent = `${ion.symbol} (B = ${ion.B} cm⁻¹)`;
        sel.appendChild(opt);
    }
}

function selectedIon() {
    const opt = el.ionSelect.selectedOptions[0];
    if (!opt || !opt.value) return null;
    return { symbol: opt.dataset.symbol, B: parseFloat(opt.value) };
}

// --------------------------------------------------------------- config load

async function onConfigChange() {
    state.n = parseInt(el.configSelect.value, 10);
    try {
        state.cfg = await loadConfig(state.n);
    } catch (err) {
        showToast(`Could not load d${state.n} data: ${err.message}`, 'error');
        return;
    }
    updateSpinBranchAvailability();
    updateConfigNote();
    populateIons();

    state.effectiveBranch = state.branchPref === 'low' ? 'low' : 'high';
    resetBandRowsForBranch(state.effectiveBranch);

    if (!el.knownBGroup.hidden) el.knownBGroup.hidden = true;

    state.chart.setConfig(state.cfg, state.effectiveBranch);
    state.chart.setAssignment(null, null);
    state.chart.setPeaks([], null);

    const [xlo, xhi] = xRangeForBranch(state.cfg, state.effectiveBranch) || [0, state.cfg.xMax];
    el.xSlider.min = xlo; el.xSlider.max = xhi;
    el.xSlider.value = (xlo + xhi) / 2;
    state.chart.setCursorX(parseFloat(el.xSlider.value));
    updateSliderLabels();

    resetResultsPanel();
}

function resetResultsPanel() {
    el.resultsPanel.innerHTML = '<div class="empty-state"><p>Enter your observed band positions and click Solve.</p></div>';
    el.footnotes.innerHTML = '';
    state.lastSolve = null; state.lastReport = null; state.lastCtx = null;
}

// ------------------------------------------------------------------ solving

function runSolve() {
    const peaksCm1 = readPeaksCm1();
    if (peaksCm1.length === 0) { showToast('Enter at least one band position.', 'error'); return; }

    const cfg = state.cfg;
    const branchesToTry = state.branchPref === 'auto'
        ? ['high', 'low'].filter(b => b === 'high' || hasBranch(cfg, 'low'))
        : [state.branchPref];

    const knownBRaw = parseFloat(el.knownBInput.value);
    const knownB = Number.isFinite(knownBRaw) && knownBRaw > 0 ? knownBRaw : undefined;

    const attempts = [];
    const failReasons = [];
    for (const branch of branchesToTry) {
        if (branch === 'low' && !hasBranch(cfg, 'low')) continue;
        const capped = branch === 'low' ? getBands(cfg, branch, { cap: 4 }) : getBands(cfg, branch, { cap: 3 });
        const bands = capped.map(t => ({ label: t.display, term: t, curve: getCurve(cfg, t) }));
        const xRange = xRangeForBranch(cfg, branch);
        const result = solve({ bands, peaksCm1Asc: peaksCm1, xRange, knownBCm1: knownB });
        if (result.ok) attempts.push({ branch, bands, result });
        else failReasons.push({ branch, reason: result.reason, available: result.available });
    }

    if (attempts.length === 0) {
        const r = failReasons[0];
        handleSolveFailure(r);
        return;
    }
    el.knownBGroup.hidden = true;

    let chosen = attempts[0];
    if (attempts.length > 1) {
        let bestRms = Infinity;
        for (const a of attempts) {
            const rep = buildReport(a.result);
            if (rep.rms < bestRms) { bestRms = rep.rms; chosen = a; }
        }
    }

    state.effectiveBranch = chosen.branch;
    document.querySelectorAll('input[name="spinBranch"]').forEach(r => {
        if (r.value === state.branchPref) r.checked = true;
    });

    state.sliderMode = 'fit';
    document.querySelectorAll('input[name="sliderMode"]').forEach(r => { r.checked = r.value === 'fit'; });
    el.xSlider.disabled = true; el.bSlider.disabled = true;

    state.lastSolve = chosen.result;
    state.lastReport = buildReport(chosen.result);
    state.lastCtx = buildCtx(chosen.branch, peaksCm1);

    state.chart.setConfig(cfg, chosen.branch);
    if (state.lastSolve.mode !== 'identity') {
        state.chart.setAssignment(chosen.bands, state.lastSolve.best.idxArr);
    } else {
        state.chart.setAssignment(null, null);
    }
    if (state.lastReport.B) {
        state.chart.setPeaks(peaksCm1, state.lastReport.B);
        state.chart.setCursorX(state.lastReport.x);
        el.xSlider.min = xRangeForBranch(cfg, chosen.branch)[0];
        el.xSlider.max = xRangeForBranch(cfg, chosen.branch)[1];
        el.xSlider.value = state.lastReport.x;
        el.bSlider.value = Math.round(state.lastReport.B);
    } else {
        state.chart.setPeaks([], null);
    }
    updateSliderLabels();
    renderResults();
}

function handleSolveFailure({ reason, available }) {
    const messages = {
        'no-bands': 'This branch has no spin-allowed d–d transitions to fit against — try the other spin state.',
        'no-peaks': 'Enter at least one band position.',
        'too-many-peaks': `Only ${available} spin-allowed band${available === 1 ? '' : 's'} available here — remove extra peaks, or check whether they are spin-forbidden/charge-transfer bands.`,
        'single-band-needs-one-peak': 'This configuration has exactly one spin-allowed band — enter exactly one peak.',
        'need-known-B': 'One peak alone can’t fix both Δo and B here. Enter a known B (cm⁻¹) below, or add another peak.',
        'no-valid-fit': 'No physically valid fit (positive B) was found for these peaks in this branch.'
    };
    const msg = messages[reason] || 'Could not solve for these inputs.';
    showToast(msg, 'error');
    if (reason === 'need-known-B') el.knownBGroup.hidden = false;
}

function buildCtx(branch, peaksCm1) {
    const ion = selectedIon();
    const beta = ion && state.lastReport?.B ? state.lastReport.B / ion.B : null;
    let branchNote = null;
    if (state.cfg.crossoverX != null) {
        branchNote = branch === 'low'
            ? `Fitted on the low-spin branch (Δo/B > ${state.cfg.crossoverX.toFixed(2)}).`
            : `Fitted on the high-spin branch (Δo/B < ${state.cfg.crossoverX != null ? state.cfg.crossoverX.toFixed(2) : state.cfg.xMax}).`;
    }
    return {
        n: state.n,
        branch, branchLabel: branchLabel(branch),
        CoverB: state.cfg.cammag.CoverB,
        ionLabel: ion ? ion.symbol : null,
        ionB: ion ? ion.B : null,
        beta,
        branchNote,
        peaksCm1
    };
}

// -------------------------------------------------------------- rendering

function verdictClass(verdict) {
    if (verdict === 'excellent' || verdict === 'consistent' || verdict.startsWith('exact')) return '';
    if (verdict === 'check assignment') return 'warn';
    return 'bad';
}

function renderResults() {
    const report = state.lastReport, ctx = state.lastCtx, result = state.lastSolve;
    if (!report) { resetResultsPanel(); return; }

    const parts = [];

    if (!result.isAscendingBest && result.naturalResult) {
        const improvementPct = ((result.naturalResult.ssr - result.best.ssr) / result.naturalResult.ssr * 100).toFixed(0);
        const swappedLabels = result.best.idxArr.map(i => result.bands[i].label).join(', ');
        parts.push(`<div class="reorder-banner">
            <strong>Non-ascending assignment fits better.</strong>
            Best fit assigns your peaks to <strong>${swappedLabels}</strong> (in that order) rather than the
            ascending-energy default — SSR improves by about ${improvementPct}% versus the naive ascending
            assignment, because these curves cross within this range.
        </div>`);
    }

    parts.push('<div class="result-grid">');
    parts.push(resultCell('Δo', report.deltaO != null ? `${formatCm1(report.deltaO)} cm⁻¹` : '—'));
    parts.push(resultCell('B (least-squares)', report.B != null ? `${formatCm1(report.B)} cm⁻¹` : 'n/a (single band)'));
    parts.push(resultCell('B (mean)', report.Bmean != null ? `${formatCm1(report.Bmean)} cm⁻¹` : '—',
        report.Bspread != null ? `± ${formatCm1(report.Bspread)}` : null));
    parts.push(resultCell('β (nephelauxetic)', ctx.beta != null ? ctx.beta.toFixed(3) : '—', ctx.ionLabel ? null : 'select an ion'));
    parts.push(resultCell('Δo / B', report.x != null ? report.x.toFixed(3) : '—'));
    parts.push(resultCell('Branch', ctx.branchLabel));
    parts.push('</div>');

    parts.push('<table class="transitions-table"><thead><tr><th>Transition</th><th>Observed</th><th>Calculated</th><th>Residual</th></tr></thead><tbody>');
    for (const t of report.transitions) {
        const cls = Math.abs(t.residual) / t.obs < 0.03 ? 'residual-ok' : 'residual-bad';
        parts.push(`<tr><td>${t.label}</td><td>${formatCm1(t.obs)}</td><td>${formatCm1(t.calc)}</td><td class="${cls}">${t.residual >= 0 ? '+' : ''}${formatCm1(t.residual)}</td></tr>`);
    }
    parts.push('</tbody></table>');

    parts.push(`<div class="verdict-row">
        <span>RMS residual: ${formatCm1(report.rms)} cm⁻¹ (${(report.rmsRelative * 100).toFixed(1)}%)</span>
        <span class="verdict-badge ${verdictClass(report.verdict)}">${report.verdict}</span>
    </div>`);

    if (result.alternatives && result.alternatives.length > 0 && result.mode !== 'identity') {
        parts.push('<div class="alternatives-block"><strong>Near-tied alternative assignments</strong> (within 10% SSR — the data doesn’t clearly rule these out):<ul>');
        for (const alt of result.alternatives) {
            const altReport = buildReport({ ...result, best: alt });
            const labels = alt.idxArr.map(i => result.bands[i].label).join(', ');
            parts.push(`<li>${labels} — Δo = ${formatCm1(altReport.deltaO)} cm⁻¹, B = ${altReport.B != null ? formatCm1(altReport.B) : 'n/a'} cm⁻¹, RMS ${formatCm1(altReport.rms)} cm⁻¹</li>`);
        }
        parts.push('</ul></div>');
    }

    el.resultsPanel.innerHTML = parts.join('');

    const footLines = buildFootnoteLines(ctx);
    if (FREE_ION_B_NOTE && ctx.ionLabel) footLines.push(FREE_ION_B_NOTE);
    el.footnotes.innerHTML = footLines.map(l => `<p>&dagger; ${l}</p>`).join('');
}

function resultCell(label, value, sub) {
    return `<div class="result-cell">
        <div class="result-label">${label}</div>
        <div class="result-value">${value}</div>
        ${sub ? `<div class="result-sub">${sub}</div>` : ''}
    </div>`;
}

// ------------------------------------------------------------------ sliders

function updateSliderLabels() {
    el.xSliderValue.textContent = parseFloat(el.xSlider.value).toFixed(2);
    el.bSliderValue.textContent = `${el.bSlider.value} cm⁻¹`;
}

function applySliderMode() {
    const explore = state.sliderMode === 'explore';
    el.xSlider.disabled = !explore;
    el.bSlider.disabled = !explore;
    if (explore) renderExplorePreview();
    else if (state.lastReport) renderResults();
}

function renderExplorePreview() {
    if (!state.cfg) return;
    const x = parseFloat(el.xSlider.value);
    const B = parseFloat(el.bSlider.value);
    state.chart.setCursorX(x);

    const peaksCm1 = readPeaksCm1();
    state.chart.setPeaks(peaksCm1, B);

    const bands = getBands(state.cfg, state.effectiveBranch, { cap: 6 });
    const rows = bands.map(t => {
        const predicted = B * getCurve(state.cfg, t).at(x);
        return `<tr><td>${t.display}</td><td>${formatCm1(predicted)} cm⁻¹</td><td>${fromWavenumber(predicted, 'nm').toFixed(1)} nm</td></tr>`;
    });

    el.resultsPanel.innerHTML = `
        <div class="result-grid">
            ${resultCell('Δo (= x × B)', `${formatCm1(x * B)} cm⁻¹`)}
            ${resultCell('Δo / B', x.toFixed(3))}
            ${resultCell('B', `${B} cm⁻¹`)}
        </div>
        <table class="transitions-table"><thead><tr><th>Band</th><th>Predicted</th><th>&nbsp;</th></tr></thead>
        <tbody>${rows.join('')}</tbody></table>
        <p class="result-sub">Explore mode: drag the sliders or the chart cursor to see predicted band positions at any Δo/B and B — your entered peaks are shown as dashed ghost lines for comparison.</p>
    `;
    el.footnotes.innerHTML = '';
}

// ---------------------------------------------------------------- bindings

function bindEvents() {
    el.configSelect.addEventListener('change', onConfigChange);

    document.querySelectorAll('input[name="spinBranch"]').forEach(r => {
        r.addEventListener('change', () => {
            if (!r.checked) return;
            state.branchPref = r.value;
            state.effectiveBranch = r.value === 'low' ? 'low' : 'high';
            updateConfigNote();
            resetBandRowsForBranch(state.effectiveBranch);
            state.chart.setConfig(state.cfg, state.effectiveBranch);
            const [xlo, xhi] = xRangeForBranch(state.cfg, state.effectiveBranch) || [0, state.cfg.xMax];
            el.xSlider.min = xlo; el.xSlider.max = xhi;
            el.xSlider.value = (xlo + xhi) / 2;
            state.chart.setCursorX(parseFloat(el.xSlider.value));
            updateSliderLabels();
            resetResultsPanel();
        });
    });

    el.btnAddBand.addEventListener('click', () => el.bandsList.appendChild(createBandRow()));
    el.btnSolve.addEventListener('click', runSolve);

    el.ionSelect.addEventListener('change', () => {
        if (state.lastReport) {
            state.lastCtx = buildCtx(state.effectiveBranch, state.lastCtx.peaksCm1);
            renderResults();
        }
    });

    el.showForbidden.addEventListener('change', () => state.chart.setShowForbidden(el.showForbidden.checked));

    document.querySelectorAll('input[name="sliderMode"]').forEach(r => {
        r.addEventListener('change', () => { if (r.checked) { state.sliderMode = r.value; applySliderMode(); } });
    });

    el.xSlider.addEventListener('input', () => { updateSliderLabels(); if (state.sliderMode === 'explore') renderExplorePreview(); });
    el.bSlider.addEventListener('input', () => { updateSliderLabels(); if (state.sliderMode === 'explore') renderExplorePreview(); });

    el.btnExportCsv.addEventListener('click', () => {
        if (!state.lastReport) { showToast('Solve first, then export.', 'error'); return; }
        exportToCsv(state.lastReport, state.lastCtx);
        showToast('CSV downloaded.', 'success');
    });
    el.btnCopyClipboard.addEventListener('click', async () => {
        if (!state.lastReport) { showToast('Solve first, then copy.', 'error'); return; }
        try { await copyReportToClipboard(state.lastReport, state.lastCtx); showToast('Copied to clipboard.', 'success'); }
        catch { showToast('Clipboard copy failed.', 'error'); }
    });
    el.btnPrint.addEventListener('click', () => window.print());

    state.chart.onCursorDrag = (x) => {
        if (state.sliderMode !== 'fit' || !state.lastSolve || state.lastSolve.mode === 'identity') return;
        const bands = state.lastSolve.bands;
        const usedCurves = state.lastSolve.best.idxArr.map(i => bands[i].curve);
        const peaksCm1 = state.lastCtx.peaksCm1;
        const r = evaluateLsqAt(usedCurves, peaksCm1, x);
        if (!Number.isFinite(r.ssr)) return;
        el.xSliderValue.textContent = x.toFixed(2);
        el.bSliderValue.textContent = `${Math.round(r.B)} cm⁻¹ (preview)`;
    };
    state.chart.onCursorCommit = () => { if (state.sliderMode === 'fit' && state.lastReport) { state.chart.setCursorX(state.lastReport.x); updateSliderLabels(); } };
}

// -------------------------------------------------------------------- init

async function init() {
    el = {
        configSelect: $('configSelect'),
        spinBranchGroup: $('spinBranchGroup'),
        configNote: $('configNote'),
        ionSelect: $('ionSelect'),
        bandsList: $('bandsList'),
        btnAddBand: $('btnAddBand'),
        knownBGroup: $('knownBGroup'),
        knownBInput: $('knownBInput'),
        btnSolve: $('btnSolve'),
        chartContainer: $('chartContainer'),
        showForbidden: $('showForbidden'),
        xSlider: $('xSlider'), xSliderValue: $('xSliderValue'),
        bSlider: $('bSlider'), bSliderValue: $('bSliderValue'),
        resultsPanel: $('resultsPanel'),
        footnotes: $('footnotes'),
        btnExportCsv: $('btnExportCsv'),
        btnCopyClipboard: $('btnCopyClipboard'),
        btnPrint: $('btnPrint'),
        toastContainer: $('toastContainer')
    };

    state.chart = new TSChart(el.chartContainer);
    bindEvents();
    await onConfigChange();
}

init();

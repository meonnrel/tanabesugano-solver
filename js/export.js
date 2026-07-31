/**
 * CSV / clipboard / print export. Every export carries the same footnote
 * context as the on-screen results (C/B ratio, ZETA assumption, ion source,
 * Laporte/spin-allowed caveat) — a Δo without that context isn't reproducible.
 */

export function buildFootnoteLines(ctx) {
    const lines = [];
    lines.push(`d${ctx.n} diagram computed at C/B = ${ctx.CoverB.toFixed(3)} (CAMMAG 4.5 run, zeta = 0).`);
    if (ctx.ionLabel) lines.push(`Free-ion B for ${ctx.ionLabel} taken as ${ctx.ionB} cm-1 (typical literature value; varies by source).`);
    lines.push('Only Laporte-forbidden, spin-allowed d-d transitions are fitted (all d-d transitions in Oh are Laporte-forbidden).');
    if (ctx.branchNote) lines.push(ctx.branchNote);
    return lines;
}

export function exportToCsv(report, ctx, filename = 'ts-solver-results.csv') {
    if (!filename.endsWith('.csv')) filename += '.csv';
    const rows = [];
    rows.push([`Tanabe-Sugano fit — d${ctx.n} (${ctx.branchLabel})`]);
    rows.push(['Delta_O (cm-1)', report.deltaO != null ? report.deltaO.toFixed(1) : '']);
    rows.push(['B (cm-1, least-squares)', report.B != null ? report.B.toFixed(1) : 'n/a (single-band case)']);
    rows.push(['B mean (cm-1)', report.Bmean != null ? report.Bmean.toFixed(1) : '']);
    rows.push(['B spread (+/- cm-1)', report.Bspread != null ? report.Bspread.toFixed(1) : '']);
    rows.push(['beta', ctx.beta != null ? ctx.beta.toFixed(3) : '']);
    rows.push(['Delta_O / B', report.x != null ? report.x.toFixed(3) : '']);
    rows.push([]);
    rows.push(['Transition', 'Observed (cm-1)', 'Calculated (cm-1)', 'Residual (cm-1)']);
    for (const t of report.transitions) {
        rows.push([t.label, t.obs.toFixed(1), t.calc.toFixed(1), t.residual.toFixed(1)]);
    }
    rows.push([]);
    rows.push([`RMS residual: ${report.rms.toFixed(1)} cm-1 (${(report.rmsRelative * 100).toFixed(1)}%) - ${report.verdict}`]);
    rows.push([]);
    for (const line of buildFootnoteLines(ctx)) rows.push([line]);

    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

export async function copyReportToClipboard(report, ctx) {
    let text = `Tanabe-Sugano fit — d${ctx.n} (${ctx.branchLabel})\n`;
    text += `Delta_O = ${report.deltaO != null ? report.deltaO.toFixed(1) : '—'} cm-1\n`;
    text += `B (lsq) = ${report.B != null ? report.B.toFixed(1) + ' cm-1' : 'n/a (single-band case)'}\n`;
    if (report.Bmean != null) text += `B (mean) = ${report.Bmean.toFixed(1)} cm-1 (+/- ${report.Bspread.toFixed(1)})\n`;
    if (ctx.beta != null) text += `beta = ${ctx.beta.toFixed(3)}\n`;
    text += `Delta_O/B = ${report.x != null ? report.x.toFixed(3) : '—'}\n\n`;
    text += 'Transitions:\n';
    for (const t of report.transitions) {
        text += `  ${t.label}: obs ${t.obs.toFixed(1)} / calc ${t.calc.toFixed(1)} (residual ${t.residual >= 0 ? '+' : ''}${t.residual.toFixed(1)}) cm-1\n`;
    }
    text += `\nRMS residual: ${report.rms.toFixed(1)} cm-1 (${(report.rmsRelative * 100).toFixed(1)}%) — ${report.verdict}\n\n`;
    text += buildFootnoteLines(ctx).join('\n');
    await navigator.clipboard.writeText(text);
}

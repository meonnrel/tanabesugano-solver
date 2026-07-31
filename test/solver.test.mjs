// Run with: node --test
// Requires Node's built-in test runner (Node 18+). Not executed by any CI in
// this repo yet — run it locally before relying on it after making changes
// to js/solver.js or js/interp.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

const { MonotoneCurve } = await import(path.join(root, 'js/interp.js'));
const { toWavenumber, fromWavenumber } = await import(path.join(root, 'js/units.js'));
const { solve, buildReport, evaluateLsqAt } = await import(path.join(root, 'js/solver.js'));

function loadConfig(n) {
    return JSON.parse(readFileSync(path.join(root, `data/ts-d${n}.json`), 'utf8'));
}

function curveFor(cfg, label) {
    const term = cfg.terms.find(t => t.label === label);
    assert.ok(term, `term ${label} not found`);
    return { term, curve: new MonotoneCurve(cfg.x, term.E) };
}

test('unit conversion round-trips through nm and back', () => {
    const cm1 = 17400;
    const nm = fromWavenumber(cm1, 'nm');
    const back = toWavenumber(nm, 'nm');
    assert.ok(Math.abs(back - cm1) < 0.5, `expected ~${cm1}, got ${back}`);
});

test('unit conversion: eV matches the standard factor', () => {
    const cm1 = toWavenumber(2, 'eV');
    assert.ok(Math.abs(cm1 - 16131.08858) < 0.01);
});

test('d3: ν1 for 4T2g(F) equals Δo/B exactly (no configuration interaction)', () => {
    const cfg = loadConfig(3);
    const { curve } = curveFor(cfg, '4T2g(F)');
    for (const x of [5, 10, 20, 35]) {
        assert.ok(Math.abs(curve.at(x) - x) < 1e-6, `expected E/B == ${x}, got ${curve.at(x)}`);
    }
});

test('d3: literature [Cr(H2O)6]3+ values (17400, 24600 cm-1) fit essentially exactly', () => {
    const cfg = loadConfig(3);
    const bandLabels = ['4T2g(F)', '4T1g(F)', '4T1g(P)'];
    const bands = bandLabels.map(l => { const { term, curve } = curveFor(cfg, l); return { label: l, term, curve }; });
    const xRange = [0, cfg.xMax];
    const result = solve({ bands, peaksCm1Asc: [17400, 24600], xRange });
    assert.equal(result.ok, true);
    const report = buildReport(result);
    assert.ok(Math.abs(report.deltaO - 17400) < 1, `Delta_O should equal ~17400, got ${report.deltaO}`);
    assert.ok(report.B > 700 && report.B < 760, `B should be ~725-730, got ${report.B}`);
    assert.ok(report.rms < 1, `expected an essentially exact fit, got RMS=${report.rms}`);
});

test('d4/d6-style single-band case: Δo equals the peak directly', () => {
    const cfg = loadConfig(4);
    const { term, curve } = curveFor(cfg, '5T2g(D)');
    const bands = [{ label: '5T2g(D)', term, curve }];
    const result = solve({ bands, peaksCm1Asc: [8500], xRange: [0, cfg.xMax] });
    assert.equal(result.ok, true);
    assert.equal(result.mode, 'identity');
    assert.equal(result.deltaO, 8500);
});

test('d5 high spin: zero spin-allowed bands is reported, not silently fit', () => {
    const cfg = loadConfig(5);
    const bands = []; // no term in this config has spinAllowedHS === true
    const result = solve({ bands, peaksCm1Asc: [21000], xRange: [0, cfg.crossoverX] });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'no-bands');
});

test('round-trip: synthetic peaks generated from known (x, B) recover both parameters', () => {
    const cfg = loadConfig(6); // low-spin branch: 1T1g / 1T2g — both symmetries repeat
    // further up the diagram, but Array.find() returns the first (lowest-energy) occurrence.
    const g1 = curveFor(cfg, '1T1g');
    const g2 = curveFor(cfg, '1T2g');
    const xTrue = 34.4, Btrue = 480;
    const p1 = Btrue * g1.curve.at(xTrue);
    const p2 = Btrue * g2.curve.at(xTrue);
    const r = evaluateLsqAt([g1.curve, g2.curve], [p1, p2], xTrue);
    assert.ok(Math.abs(r.B - Btrue) < 0.01, `expected B~${Btrue}, got ${r.B}`);
    assert.ok(r.ssr < 1e-3, `expected ~zero residual at the true x, got ssr=${r.ssr}`);
});

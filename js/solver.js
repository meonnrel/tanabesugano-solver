/**
 * Fits observed band positions (cm⁻¹) to a set of spin-allowed Tanabe–Sugano
 * curves for one branch (high or low spin) of one configuration.
 *
 * The diagrams are scale-free: they give E/B as a function of x = Δo/B. So for
 * any candidate x, the Racah B that best matches the observed peaks follows in
 * closed form (a least-squares scale factor) — only a 1-D search over x is
 * actually needed. That's what makes it cheap enough to re-run on every slider
 * frame in the UI.
 */

function goldenSectionMin(f, a, b, tol) {
    const invphi = (Math.sqrt(5) - 1) / 2;
    let c = b - invphi * (b - a);
    let d = a + invphi * (b - a);
    let fc = f(c), fd = f(d);
    let iter = 0;
    while (Math.abs(b - a) > tol && iter++ < 200) {
        if (fc < fd) {
            b = d; d = c; fd = fc;
            c = b - invphi * (b - a); fc = f(c);
        } else {
            a = c; c = d; fc = fd;
            d = a + invphi * (b - a); fd = f(d);
        }
    }
    const x = (a + b) / 2;
    return x;
}

function coarseThenRefine(f, lo, hi, nSamples = 300) {
    if (hi <= lo) return lo;
    const step = (hi - lo) / nSamples;
    let bestX = lo, bestF = f(lo);
    for (let i = 1; i <= nSamples; i++) {
        const xx = lo + i * step;
        const ff = f(xx);
        if (ff < bestF) { bestF = ff; bestX = xx; }
    }
    const refLo = Math.max(lo, bestX - 2 * step);
    const refHi = Math.min(hi, bestX + 2 * step);
    const tol = Math.max((hi - lo) * 1e-6, 1e-6);
    return goldenSectionMin(f, refLo, refHi, tol);
}

function evalLsq(curves, peaksAsc, x) {
    const rs = curves.map(c => c.at(x));
    let sumRP = 0, sumRR = 0;
    for (let i = 0; i < rs.length; i++) { sumRP += rs[i] * peaksAsc[i]; sumRR += rs[i] * rs[i]; }
    if (sumRR <= 1e-12) return { ssr: Infinity, B: 0, rs };
    const B = sumRP / sumRR;
    if (B <= 0) return { ssr: Infinity, B, rs };
    let ssr = 0;
    for (let i = 0; i < rs.length; i++) { const resid = peaksAsc[i] - B * rs[i]; ssr += resid * resid; }
    return { ssr, B, rs };
}

function evalFixedB(curves, peaksAsc, B, x) {
    const rs = curves.map(c => c.at(x));
    let ssr = 0;
    for (let i = 0; i < rs.length; i++) { const resid = peaksAsc[i] - B * rs[i]; ssr += resid * resid; }
    return { ssr, B, rs };
}

function solveLsqB(curves, peaksAsc, xRange) {
    const [lo, hi] = xRange;
    const x = coarseThenRefine(xx => evalLsq(curves, peaksAsc, xx).ssr, lo, hi);
    const r = evalLsq(curves, peaksAsc, x);
    if (!Number.isFinite(r.ssr)) return null;
    return { x, B: r.B, ssr: r.ssr, rs: r.rs };
}

function solveFixedB(curves, peaksAsc, B, xRange) {
    const [lo, hi] = xRange;
    const x = coarseThenRefine(xx => evalFixedB(curves, peaksAsc, B, xx).ssr, lo, hi);
    const r = evalFixedB(curves, peaksAsc, B, x);
    return { x, B: r.B, ssr: r.ssr, rs: r.rs };
}

function* permutationsIdx(k, m) {
    const used = new Array(k).fill(false);
    const current = [];
    function* rec() {
        if (current.length === m) { yield current.slice(); return; }
        for (let i = 0; i < k; i++) {
            if (used[i]) continue;
            used[i] = true; current.push(i);
            yield* rec();
            current.pop(); used[i] = false;
        }
    }
    yield* rec();
}

function sameSet(a, b) {
    if (a.length !== b.length) return false;
    const sa = [...a].sort((p, q) => p - q);
    const sb = [...b].sort((p, q) => p - q);
    return sa.every((v, i) => v === sb[i]);
}

function fail(reason, extra = {}) {
    return { ok: false, reason, ...extra };
}

/**
 * bands: array of { label, curve } — curve must expose .at(x). Must already be
 *        filtered to the spin-allowed set for the branch being fitted, and
 *        (for practicality) capped to a handful for the low-spin case, since
 *        the permutation search is O((k choose m) * m!).
 * peaksCm1Asc: observed peaks in cm⁻¹, sorted ascending.
 * xRange: [lo, hi] — the branch's valid Δo/B domain.
 * knownBCm1: optional. If supplied, B is held fixed and only x is fit (needed
 *        when there are fewer peaks than unknowns, since x and B can't both be
 *        recovered from a single equation).
 */
export function solve({ bands, peaksCm1Asc, xRange, knownBCm1 }) {
    const k = bands.length;
    const m = peaksCm1Asc.length;

    if (k === 0) return fail('no-bands');
    if (m === 0) return fail('no-peaks');
    if (m > k) return fail('too-many-peaks', { available: k });

    if (k === 1 && m === 1 && !knownBCm1) {
        // The single spin-allowed transition curve is linear in x (E/B = x)
        // for these cases, so the observed peak IS Δo directly — B and x
        // individually are not separable from one equation, but their
        // product is exact.
        return { ok: true, mode: 'identity', deltaO: peaksCm1Asc[0], bands, idxArr: [0] };
    }

    if (m === 1 && !knownBCm1) {
        return fail('need-known-B', { available: k });
    }

    const useFixedB = !!knownBCm1;
    const results = [];
    for (const idxArr of permutationsIdx(k, m)) {
        const curves = idxArr.map(i => bands[i].curve);
        const r = useFixedB
            ? solveFixedB(curves, peaksCm1Asc, knownBCm1, xRange)
            : solveLsqB(curves, peaksCm1Asc, xRange);
        if (r) results.push({ idxArr, ...r });
    }
    if (results.length === 0) return fail('no-valid-fit');

    results.sort((a, b) => a.ssr - b.ssr);
    const best = results[0];
    // Compare in RMS space with an absolute floor, not just a relative one: once
    // the best fit is already within a few cm⁻¹ (peak-reading precision, or just
    // floating-point search noise), a purely relative 10% window is meaningless —
    // two fits that are both "basically exact" must still be flagged as tied.
    const bestRms = Math.sqrt(best.ssr / m);
    const rmsThreshold = Math.max(bestRms * 1.10, bestRms + 25) + 1e-6;
    const alternatives = results
        .filter(r => r !== best && !sameSet(r.idxArr, best.idxArr) && Math.sqrt(r.ssr / m) <= rmsThreshold)
        .slice(0, 2);

    // Reordering diagnostic: would simply assigning peaks in ascending order
    // to the same subset of curves (sorted by value at x̂) have been just as
    // good, or did the fit need a swap?
    const naturalIdxArr = [...best.idxArr].sort((a, b) => bands[a].curve.at(best.x) - bands[b].curve.at(best.x));
    const isAscendingBest = naturalIdxArr.every((v, i) => v === best.idxArr[i]);
    const naturalResult = isAscendingBest ? null : results.find(r => sameSet(r.idxArr, naturalIdxArr) &&
        r.idxArr.every((v, i) => v === naturalIdxArr[i]));

    return {
        ok: true,
        mode: useFixedB ? 'fixed-B' : 'lsq',
        best, alternatives, all: results,
        isAscendingBest, naturalResult,
        bands, peaksCm1Asc
    };
}

/** Turns a solve() success into display-ready numbers. */
export function buildReport(result) {
    if (!result.ok) return null;

    if (result.mode === 'identity') {
        return {
            deltaO: result.deltaO,
            B: null, Bmean: null, Bspread: null,
            transitions: [{ label: result.bands[0].label, obs: result.deltaO, calc: result.deltaO, residual: 0 }],
            rms: 0, rmsRelative: 0, verdict: 'exact (single-band case)'
        };
    }

    const { best, bands, peaksCm1Asc } = result;
    const B = best.B;
    const deltaO = best.x * B;

    const transitions = best.idxArr.map((bi, i) => {
        const r = best.rs[i];
        const calc = B * r;
        const obs = peaksCm1Asc[i];
        const Bk = r > 1e-9 ? obs / r : null;
        return { label: bands[bi].label, obs, calc, residual: obs - calc, Bk };
    });

    const BkVals = transitions.map(t => t.Bk).filter(v => v != null);
    const Bmean = BkVals.length ? BkVals.reduce((a, b) => a + b, 0) / BkVals.length : null;
    const Bspread = BkVals.length > 1 ? (Math.max(...BkVals) - Math.min(...BkVals)) / 2 : null;

    const rms = Math.sqrt(best.ssr / peaksCm1Asc.length);
    const meanPeak = peaksCm1Asc.reduce((a, b) => a + b, 0) / peaksCm1Asc.length;
    const rmsRelative = rms / meanPeak;

    let verdict;
    if (rmsRelative < 0.02) verdict = 'excellent';
    else if (rmsRelative < 0.05) verdict = 'consistent';
    else if (rmsRelative < 0.10) verdict = 'check assignment';
    else verdict = 'poor fit — is this really Oh?';

    return { deltaO, B, Bmean, Bspread, transitions, rms, rmsRelative, verdict, x: best.x };
}

/** Lightweight single-point evaluation for live drag/slider interactions (no permutation search). */
export function evaluateLsqAt(curves, peaksAsc, x) {
    return evalLsq(curves, peaksAsc, x);
}

export function evaluateFixedBAt(curves, peaksAsc, B, x) {
    return evalFixedB(curves, peaksAsc, B, x);
}

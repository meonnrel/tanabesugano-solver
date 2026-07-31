/**
 * Loads the precomputed per-configuration Tanabe–Sugano data (data/ts-d{n}.json,
 * produced by tools/extract.ps1) and exposes branch-aware helpers over it.
 *
 * Units throughout this module are E/B and Δo/B (the diagrams are scale-free) —
 * conversion to cm⁻¹ happens only in solver.js once a fit picks a concrete B.
 */
import { MonotoneCurve } from './interp.js';

const cache = new Map();

export async function loadConfig(n) {
    if (cache.has(n)) return cache.get(n);
    const res = await fetch(`data/ts-d${n}.json`);
    if (!res.ok) throw new Error(`Could not load data for d${n} (${res.status})`);
    const cfg = await res.json();
    for (const t of cfg.terms) t._curve = null;
    cfg._byCol = Object.fromEntries(cfg.terms.map(t => [t.col, t]));
    cache.set(n, cfg);
    return cfg;
}

export function getCurve(cfg, term) {
    if (!term._curve) term._curve = new MonotoneCurve(cfg.x, term.E);
    return term._curve;
}

export function getGroundTerm(cfg, branch) {
    const key = branch === 'low' ? 'isGroundLS' : 'isGroundHS';
    return cfg.terms.find(t => t[key]) || null;
}

/** Terms usable as fit targets for the given branch, sorted by a representative energy. */
export function getBands(cfg, branch, { cap = 6 } = {}) {
    const key = branch === 'low' ? 'spinAllowedLS' : 'spinAllowedHS';
    const bands = cfg.terms.filter(t => t[key]);
    const [lo, hi] = xRangeForBranch(cfg, branch) || [0, cfg.xMax];
    const xRef = lo + (hi - lo) * 0.5;
    bands.sort((a, b) => getCurve(cfg, a).at(xRef) - getCurve(cfg, b).at(xRef));
    return cap ? bands.slice(0, cap) : bands;
}

export function hasBranch(cfg, branch) {
    return branch === 'low' ? cfg.crossoverX != null : true;
}

/** [xLow, xHigh] over which the given branch is the true ground state. Null if unavailable. */
export function xRangeForBranch(cfg, branch) {
    if (branch === 'low') {
        return cfg.crossoverX != null ? [cfg.crossoverX, cfg.xMax] : null;
    }
    return [0, cfg.crossoverX != null ? cfg.crossoverX : cfg.xMax];
}

/** All non-ground terms, for background/spin-forbidden plotting. */
export function getAllExcitedTerms(cfg, branch) {
    const key = branch === 'low' ? 'isGroundLS' : 'isGroundHS';
    return cfg.terms.filter(t => !t[key]);
}

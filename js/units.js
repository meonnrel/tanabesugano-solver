/**
 * Unit conversion — every input is normalised to cm⁻¹ immediately.
 * cm⁻¹ is the only unit the rest of the app ever works with internally.
 */

// factor = cm⁻¹ per 1 unit (linear groups), or the cm⁻¹·unit product (reciprocal groups)
export const UNITS = [
    { id: 'cm-1',    label: 'cm⁻¹',     reciprocal: false, factor: 1 },
    { id: 'kK',      label: 'kK',       reciprocal: false, factor: 1000 },
    { id: 'nm',      label: 'nm',       reciprocal: true,  factor: 1e7 },
    { id: 'um',      label: 'µm',       reciprocal: true,  factor: 1e4 },
    { id: 'angstrom',label: 'Å',        reciprocal: true,  factor: 1e8 },
    { id: 'eV',      label: 'eV',       reciprocal: false, factor: 8065.54429 },
    { id: 'THz',     label: 'THz',      reciprocal: false, factor: 33.35641 },
    { id: 'kJmol',   label: 'kJ/mol',   reciprocal: false, factor: 83.59347 },
    { id: 'kcalmol', label: 'kcal/mol', reciprocal: false, factor: 349.7551 }
];

const BY_ID = Object.fromEntries(UNITS.map(u => [u.id, u]));

export function toWavenumber(value, unitId) {
    const u = BY_ID[unitId];
    if (!u) throw new Error(`Unknown unit: ${unitId}`);
    if (!(value > 0)) return NaN;
    return u.reciprocal ? u.factor / value : value * u.factor;
}

export function fromWavenumber(cm1, unitId) {
    const u = BY_ID[unitId];
    if (!u) throw new Error(`Unknown unit: ${unitId}`);
    if (!(cm1 > 0)) return NaN;
    return u.reciprocal ? u.factor / cm1 : cm1 / u.factor;
}

const DECIMALS = {
    'cm-1': 0, kK: 2, nm: 1, um: 3, angstrom: 0, eV: 3, THz: 3, kJmol: 1, kcalmol: 1
};

export function formatInUnit(cm1, unitId) {
    if (!Number.isFinite(cm1)) return '—';
    const v = fromWavenumber(cm1, unitId);
    const d = DECIMALS[unitId] ?? 2;
    return v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function formatCm1(cm1, decimals = 0) {
    if (!Number.isFinite(cm1)) return '—';
    return cm1.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

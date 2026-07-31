/**
 * Free-ion Racah B values, cm⁻¹, for the nephelauxetic ratio β = B_complex / B_free-ion.
 *
 * These are the values that recur across standard inorganic spectroscopy texts
 * (e.g. Lever, "Inorganic Electronic Spectroscopy"), but different sources do not
 * always agree to the last cm⁻¹ — treat them as typical/approximate, not a pinned
 * citation. β is displayed with that caveat attached.
 */
export const FREE_ION_B = {
    2: [
        { symbol: 'Ti²⁺', B: 695 },
        { symbol: 'V³⁺',  B: 861 }
    ],
    3: [
        { symbol: 'V²⁺',  B: 755 },
        { symbol: 'Cr³⁺', B: 918 },
        { symbol: 'Mn⁴⁺', B: 1064 }
    ],
    4: [
        { symbol: 'Cr²⁺', B: 830 },
        { symbol: 'Mn³⁺', B: 1140 }
    ],
    5: [
        { symbol: 'Mn²⁺', B: 860 },
        { symbol: 'Fe³⁺', B: 1015 }
    ],
    6: [
        { symbol: 'Fe²⁺', B: 917 },
        { symbol: 'Co³⁺', B: 1065 }
    ],
    7: [
        { symbol: 'Co²⁺', B: 971 },
        { symbol: 'Ni³⁺', B: 1115 }
    ],
    8: [
        { symbol: 'Ni²⁺', B: 1041 },
        { symbol: 'Cu³⁺', B: 1240 }
    ]
};

export const FREE_ION_B_NOTE =
    'Free-ion B values are typical literature values (e.g. Lever, Inorganic Electronic ' +
    'Spectroscopy) and vary slightly between sources — treat β as approximate.';

export function ionsForConfig(n) {
    return FREE_ION_B[n] || [];
}

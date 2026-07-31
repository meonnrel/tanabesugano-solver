/**
 * Monotone cubic Hermite interpolation (Fritsch–Carlson).
 *
 * Chosen over a natural cubic spline because the avoided crossings in these
 * diagrams (e.g. 4T1g(F)/4T1g(P) in d3/d7) make natural splines overshoot
 * between samples. A monotone Hermite spline cannot introduce an extremum
 * that isn't already present in the data.
 */
export class MonotoneCurve {
    constructor(x, y) {
        if (x.length !== y.length || x.length < 2) {
            throw new Error('MonotoneCurve requires matching x/y arrays of length >= 2');
        }
        this.x = x;
        this.y = y;
        this._computeTangents();
    }

    _computeTangents() {
        const { x, y } = this;
        const n = x.length;
        const d = new Array(n - 1); // secant slopes
        for (let i = 0; i < n - 1; i++) {
            d[i] = (y[i + 1] - y[i]) / (x[i + 1] - x[i]);
        }

        const m = new Array(n);
        m[0] = d[0];
        m[n - 1] = d[n - 2];
        for (let i = 1; i < n - 1; i++) {
            if (d[i - 1] === 0 || d[i] === 0 || (d[i - 1] > 0) !== (d[i] > 0)) {
                m[i] = 0;
            } else {
                m[i] = (d[i - 1] + d[i]) / 2;
            }
        }

        // Fritsch–Carlson limiter: keeps the Hermite curve monotone on every
        // sub-interval where the data itself is monotone.
        for (let i = 0; i < n - 1; i++) {
            if (d[i] === 0) {
                m[i] = 0;
                m[i + 1] = 0;
                continue;
            }
            const a = m[i] / d[i];
            const b = m[i + 1] / d[i];
            const s = a * a + b * b;
            if (s > 9) {
                const t = 3 / Math.sqrt(s);
                m[i] = t * a * d[i];
                m[i + 1] = t * b * d[i];
            }
        }

        this.m = m;
    }

    /** Evaluate the curve at xq, clamped to the data range. */
    at(xq) {
        const { x, y, m } = this;
        const n = x.length;
        if (xq <= x[0]) return y[0];
        if (xq >= x[n - 1]) return y[n - 1];

        // binary search for the containing segment
        let lo = 0, hi = n - 1;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (x[mid] <= xq) lo = mid; else hi = mid;
        }

        const h = x[hi] - x[lo];
        const t = (xq - x[lo]) / h;
        const t2 = t * t, t3 = t2 * t;
        const h00 = 2 * t3 - 3 * t2 + 1;
        const h10 = t3 - 2 * t2 + t;
        const h01 = -2 * t3 + 3 * t2;
        const h11 = t3 - t2;

        return h00 * y[lo] + h10 * h * m[lo] + h01 * y[hi] + h11 * h * m[hi];
    }
}

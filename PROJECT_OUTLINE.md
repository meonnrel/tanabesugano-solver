# Tanabe–Sugano Solver — Project Outline

A static, client-side web app that fits experimental UV-Vis band positions to Tanabe–Sugano
diagrams for octahedral d²–d⁸ centres, returning Δ<sub>O</sub>, the Racah parameter *B*, β
(nephelauxetic ratio), and the individual assigned transition energies.

Sibling project to **MSDS Generator** — same stack, same visual language, same repo conventions.

---

## 1. Scope and chemistry constraints

### 1.1 What is solved

Only **Laporte-forbidden, spin-allowed** transitions. In O<sub>h</sub> every d–d transition is
Laporte-forbidden (g→g), so "Laporte forbidden" is a *labelling* fact, not a filter — the real
filter is **spin-allowed**: excited term multiplicity must equal ground term multiplicity.

**Both spin states are supported.** The CAMMAG runs span the full field range and the ground term
genuinely changes inside the data, so the low-spin branch is recoverable by re-referencing every
point to the running minimum. Verified crossovers:

| Config | HS ground | LS ground | Crossover at Δ/B |
|---|---|---|---|
| d² | ³T₁g(F) | — | none (no crossover) |
| d³ | ⁴A₂g(F) | — | none |
| d⁴ | ⁵Eg(D) | ³T₁g(H) | 27.9 |
| d⁵ | ⁶A₁g | ²T₂g(I) | 28.6 |
| d⁶ | ⁵T₂g | ¹A₁g | 18.9 |
| d⁷ | ⁴T₁g(F) | ²Eg | 21.9 |
| d⁸ | ³A₂g(F) | — | none |

d², d³ and d⁸ have no accessible spin change in O<sub>h</sub>, so the spin-state control is hidden
for those.

### 1.2 Spin-allowed transitions, per branch

**High spin**

| Config | Ground | Spin-allowed excited terms | Bands | Solvable for |
|---|---|---|---|---|
| d² | ³T₁g(F) | ³T₂g(F), ³T₁g(P), ³A₂g(F) | 3 | Δ<sub>O</sub>, B, β |
| d³ | ⁴A₂g(F) | ⁴T₂g(F), ⁴T₁g(F), ⁴T₁g(P) | 3 | Δ<sub>O</sub>, B, β |
| d⁴ | ⁵Eg(D) | ⁵T₂g(D) | 1 | Δ<sub>O</sub> only |
| d⁵ | ⁶A₁g | *(none)* | 0 | — |
| d⁶ | ⁵T₂g | ⁵Eg | 1 | Δ<sub>O</sub> only |
| d⁷ | ⁴T₁g(F) | ⁴T₂g, ⁴A₂g, ⁴T₁g(P) | 3 | Δ<sub>O</sub>, B, β |
| d⁸ | ³A₂g(F) | ³T₂g(F), ³T₁g(F), ³T₁g(P) | 3 | Δ<sub>O</sub>, B, β |

**Low spin** — the excited manifolds are large (18 triplets above LS d⁴; ~23 singlets above LS d⁶),
so the solver offers only the lowest few above the ground term rather than the whole set. Practical
reliability varies a lot and the UI should say so:

| Config | Ground | Lowest spin-allowed bands | Practical note |
|---|---|---|---|
| d⁴ LS | ³T₁g(H) | ³Eg, ³T₂g, ³A₂g … (17 total) | rare; strong Jahn–Teller distortion |
| d⁵ LS | ²T₂g(I) | ²A₂g, ²T₁g, ²Eg … (~30 total) | bands usually buried under charge transfer |
| d⁶ LS | ¹A₁g | ¹T₁g, ¹T₂g | **well behaved** — the classic Co(III) case |
| d⁷ LS | ²Eg | ²T₂g, ²A₁g … | Jahn–Teller active; rarely genuinely O<sub>h</sub> |

Three cases need explicit UI handling rather than silent failure:

- **d⁵ high-spin has zero spin-allowed d–d transitions.** The app must select d⁵ HS and then say so
  plainly (the weak bands actually seen in Mn(II)/Fe(III) spectra are spin-forbidden). Offer the
  diagram in read-only "explore" mode, disable the solver, and point at the LS toggle.
- **d⁴ and d⁶ high-spin give one band, which *is* Δ<sub>O</sub>** (⁵Eg ↔ ⁵T₂g = 10Dq, both linear
  in Dq). *B* is mathematically undeterminable from one band — report Δ<sub>O</sub> = ν̃₁,
  suppress *B*/β, and explain why.
- **Branch selection.** Default to high spin. When the user switches to low spin the solver is
  clamped to x > crossoverX (and vice versa), because a fit is only meaningful within one branch.
  An "auto" option fits both and reports the lower SSR, with a warning that the choice was inferred
  from band positions rather than from a known spin state.

### 1.3 Explicitly out of scope (v1)

Spin-forbidden bands, tetrahedral/D₄h/low-symmetry fields, spin–orbit coupling (all source runs
used ZETA 0.0), charge-transfer bands, intensity/ε modelling, Jahn–Teller splitting.

---

## 2. Data pipeline — extracting the diagrams

One-off Node script, `tools/build-diagrams.mjs`, run at build time. Output is committed JSON; the
site itself ships no spreadsheet code.

### 2.1 Source layout (verified per workbook)

Every `TSd*cammag.xlsm` is a CAMMAG 4.5 run. The useful sheet is **`ord`** (always
`xl/worksheets/sheet1.xml`); the `raw`/`t4a`/`ts6-*` sheets are unsorted CAMMAG output and the
chartsheets are just views. Column layouts differ per file — hardcode this table:

| File | Header row | x column (delta/B) | y columns | Data rows | B<sub>ref</sub> | C<sub>ref</sub> | C/B | Δ/B max |
|---|---|---|---|---|---|---|---|---|
| d2 | 13 | A | B–L (11) | 14–80 | 886 | 3916 | 4.42 | 40.2 |
| d3 | 13 | A | B–U (20) | 14–102 | 933 | 4199 | 4.50 | 50.9 |
| d4 | 12 | A | B–AR (43) | 13–**82** | 796 | 3662 | 4.60 | 52.0 |
| d5 | 12 | A | B–AQ (42) | 13–93 | 859 | 3848 | 4.48 | 55.9 |
| d6 | 9 | B | C–AS (43) | 10–100 | 1080 | 4774 | 4.42 | 50.0 |
| d7 | 13 | A | B–U (20) | 14–94 | 986 | 4565 | 4.63 | 48.7 |
| d8 | 13 | **B** | C–M (11) | 14–94 | 1042 | 4908 | 4.71 | 46.1 |

Row ranges come from the `All` chartsheet's series refs, not the sheet dimension — the sheets carry
trailing rows the author excluded from the plot.

Three defects found while reading the files:

- **d⁴ row 83 is corrupt — drop it.** Column E (the ³T₁g(H) low-spin ground state) has no cell in
  that row, while rows 80–82 all carry `E = 0`. Naively taking the row minimum makes the ground
  state appear to jump to ¹T₂g(I) at Δ/B = 52.8, which is not physical. The workbook itself hints
  at this: series 20 stops at `$V$82` while every other d⁴ series runs to 83. Use rows 13–82.
- **d⁸ column A is a plain 0,1,2,… index, not Δ/B.** Column B is Δ/B (step ≈ 0.5758). The
  workbook's own chart wires series 1 to column A — a spreadsheet typo that is invisible only
  because that series is the flat ground state. Use column B for all series.
- **d² columns M–P are a separate analytic cross-check**, on their own x-grid, not part of the
  CAMMAG dataset. Header `D/B`, `3T2g(F)-Th`, `3A2g(F)-Th`, `3T1g(P)-Th`; they reproduce the
  closed-form d² triplet solution (verified: at Δ/B = 3.6, F = √(225 + (Δ/B)² + 18·Δ/B) = 17.400,
  ν₁/B = 3.000, ν₃/B = 6.600). Keep as regression fixtures for the interpolator; do not plot.

### 2.2 Transform steps

1. Unzip the `.xlsm`, parse `xl/worksheets/sheet1.xml` + `xl/sharedStrings.xml`.
2. Read the header row → term labels; read the data rows → `x[]` and `E[label][]` in units of *B*.
3. Parse each label `³T₁g(P)` → `{ multiplicity, symmetry, freeIonParent }`.
4. **Re-reference:** `E'ᵢ(x) = Eᵢ(x) − min_j Ej(x)`.
5. **Detect the crossover:** record every x where the argmin term changes. Assert at most one
   change per configuration (this is what catches the d⁴ row-83 defect).
6. **Tag spin-allowed per branch:** `mult === groundMult` evaluated separately below and above the
   crossover, so each term carries `spinAllowedHS` / `spinAllowedLS`.
7. Deduplicate repeated labels (d⁵/d⁶/d⁷ reuse names like `2T1g` many times) by appending a
   parent/ordinal suffix so keys stay unique.
8. Emit `data/ts-d{n}.json`.

### 2.3 Output schema

```jsonc
{
  "n": 6,
  "source": "TSd6cammag.xlsm",
  "cammag": { "B": 1080, "C": 4774, "CoverB": 4.4204, "zeta": 0 },
  "branches": {
    "high": { "ground": "5T2g", "xRange": [0, 18.889] },
    "low":  { "ground": "1A1g", "xRange": [18.889, 50] }
  },
  "crossoverX": 18.889,          // null when the configuration has none
  "x": [0, 0.556, ...],          // Δo/B grid
  "terms": [
    { "label": "5Eg", "mult": 5, "sym": "Eg", "parent": null,
      "spinAllowedHS": true, "spinAllowedLS": false, "bandHS": 1,
      "E": [0, 0.55, ...] },     // E/B, ground-referenced
    ...
  ]
}
```

Total payload ≈ 250 KB unminified across all seven; lazy-load one file per selected configuration.

### 2.4 Validation gate (build fails on breach)

- d² analytic columns vs interpolated d² curves: max |Δ| < 0.02 B units.
- Every ground-state curve is identically 0 after re-referencing.
- **No missing cells** anywhere in a plotted range — the d⁴ defect must be a hard error, not a
  silent skip, or the same class of bug returns whenever the source workbooks are re-exported.
- At most one ground-term change per configuration; the crossover values must match §1.1.
- Monotonic, strictly increasing x grid; no NaN; term count matches the header count.
- Known spot check: d³ ν₁/B at Δ/B = 20 equals 20 (ν₁ ≡ Δ<sub>O</sub> for d³ — ⁴T₂g is linear in
  10Dq with no configuration interaction).

---

## 3. Solver

### 3.1 Unit conversion (input layer)

All input normalised to cm⁻¹ immediately; cm⁻¹ is the only internal unit.

| Unit | → cm⁻¹ |
|---|---|
| cm⁻¹ | ×1 |
| kK | ×1000 |
| nm | 1e7 / λ |
| µm | 1e4 / λ |
| Å | 1e8 / λ |
| eV | ×8065.5437 |
| THz | ×33.356410 |
| kJ mol⁻¹ | ×83.593461 |
| kcal mol⁻¹ | ×349.7551 |

The unit dropdown is per-row (a real spectrum is often quoted mixed: two nm values and one cm⁻¹).
Reciprocal units invert the sort order — always re-sort by cm⁻¹ after conversion.

### 3.2 Interpolation

Monotone cubic Hermite (Fritsch–Carlson) over the ~70–91 point grid, in `js/interp.js`. Chosen over
a natural cubic spline because the ⁴T₁g(F)/⁴T₁g(P) avoided crossing makes natural splines overshoot;
monotone Hermite cannot introduce spurious extrema between samples.

Exposes `curve(label).at(x)` and a cached dense resample (0.05 steps) for chart rendering.

### 3.3 Fitting algorithm

The diagram is scale-free: it gives ν̃/B as a function of x = Δ<sub>O</sub>/B. So for a candidate x,
*B* follows in closed form and only a 1-D search is needed.

For m observed peaks ν̃₁…ν̃ₘ (cm⁻¹, ascending) and an assignment to spin-allowed curves
r₁(x)…rₘ(x) = E/B:

```
B*(x)   = Σ rₖ(x)·ν̃ₖ  /  Σ rₖ(x)²          (least-squares scale factor)
SSR(x)  = Σ ( ν̃ₖ − B*(x)·rₖ(x) )²
x̂       = argmin SSR(x)  over the active branch's x-range
```

Search: coarse sweep on the native grid → golden-section refinement to 1e-4 in x. Cheap enough
(<1 ms) to re-run on every slider frame.

Then:

- `Δo = x̂ · B*`
- `B = B*` (least-squares), reported alongside the **mean Racah parameter**
  `B̄ = (1/m) Σ ν̃ₖ / rₖ(x̂)` — the per-band values Bₖ and their spread are shown, since a large
  spread is the standard diagnostic that the assignment or the octahedral model is wrong.
- `β = B / B_free-ion` from the table in §3.4; suppressed if no ion is chosen.
- Each transition energy: `ν̃ₖ^calc = B·rₖ(x̂)`, reported with the observed value and the residual.

**Quality reporting.** RMS residual in cm⁻¹, max per-band residual, and the Bₖ spread — with a
plain-language verdict ("consistent", "check assignment", "poor fit — is this really O<sub>h</sub>?").

**Under-determined cases.** m = 1 on a 3-band config → cannot fit; require the user to supply *B*
(then x solves directly) or fall back to reporting ratios only. m = 1 on d⁴/d⁶ HS → Δ<sub>O</sub>
directly, no *B*. m > band count → reject the extras with a hint that they are likely
spin-forbidden or charge-transfer.

### 3.4 Free-ion Racah *B* table (for β)

Ion dropdown is filtered by the selected dᴺ count, so only chemically sensible options appear.
Commonly tabulated free-ion values, cm⁻¹:

| dᴺ | Ions (B / cm⁻¹) |
|---|---|
| d² | Ti²⁺ 695, V³⁺ 861 |
| d³ | V²⁺ 755, Cr³⁺ 918, Mn⁴⁺ 1064 |
| d⁴ | Cr²⁺ 830, Mn³⁺ 1140 |
| d⁵ | Mn²⁺ 860, Fe³⁺ 1015 |
| d⁶ | Fe²⁺ 917, Co³⁺ 1065 |
| d⁷ | Co²⁺ 971, Ni³⁺ 1115 |
| d⁸ | Ni²⁺ 1041, Cu³⁺ 1240 |

These are the values that recur across the standard texts, but they **do differ between sources**
(V³⁺ is quoted as both 861 and 862; Ti²⁺ as 695 and 718). Before shipping, pin the whole table to a
single named reference and cite it in the footnote — a β quoted to two decimals off an unsourced
*B* is false precision. Treat the numbers above as provisional.

### 3.5 Assignment and reordering suggestions

Default assignment maps ascending ν̃ to ascending curve energy at x̂. Because the d² and d⁷ curve
order swaps across the diagram, the solver evaluates all m! permutations (≤6) and keeps the lowest
SSR.

The app **actively suggests a reordering** whenever the data warrants it:

- If a non-ascending permutation beats the ascending one, show it as the primary result with a
  banner: *"Best fit assigns your 24 600 cm⁻¹ band to ⁴T₁g(P), not ⁴T₁g(F) — the curves cross near
  Δ/B = 21. [Use ascending order instead]"*
- If the runner-up permutation is within ~10 % SSR of the winner, present both as a ranked list with
  their Δ<sub>O</sub>, *B*, RMS and Bₖ spread side by side, and say the data does not distinguish
  them. Silently picking one would be the wrong call here.
- If every permutation fits badly (RMS > ~5 % of the mean band energy), suggest the concrete likely
  causes in order: wrong dᴺ, wrong spin branch, a charge-transfer band mistaken for d–d, or a
  missing band.
- Manual override per row, with the SSR updating live so the user can see what their choice costs.

---

## 4. Interactive diagram

SVG, hand-rendered (no chart library — keeps the flat-blocky aesthetic and the zero-dependency
build). `js/chart.js`.

- **Axes.** x = Δ<sub>O</sub>/B, y = E/B, both ground-referenced. Secondary top/right axes toggle to
  absolute cm⁻¹ once a fit exists.
- **Curves.** Spin-forbidden thin and muted; spin-allowed thick in the accent palette and labelled
  at the right edge. "Hide spin-forbidden" toggle defaults *on* for clarity, *off* for teaching.
- **Crossover.** Drawn as the conventional vertical rule, with the inactive branch dimmed so it is
  obvious which side of the diagram the current fit lives on. Clicking the dimmed side switches
  branch.
- **Fit cursor.** Draggable vertical line at x̂ with markers where it meets each spin-allowed curve.
  Dragging refits *B* live (peaks fixed) — the pedagogically useful motion, because the user watches
  SSR grow as they leave the optimum.
- **Sliders.** `Δo/B` (x, coupled to the cursor) and `B` (cm⁻¹). Two modes:
  - *Fit mode* — peaks fixed, x solved, sliders follow the solution.
  - *Explore mode* — x and B free, predicted band positions update and are echoed in cm⁻¹/nm next
    to each input for comparison. This is the "sliders for wavenumber" behaviour.
- **Peak ghosts.** Each input peak drawn as a dashed horizontal line at ν̃/B; a good fit is when
  every ghost passes through its marker. One-click "snap to best fit".
- **Hover/keyboard.** Marker tooltip gives term symbol, E/B, ν̃ in cm⁻¹ and λ in nm. Arrow keys nudge
  the cursor; the chart is focusable with an SR-readable summary of the current fit.

---

## 5. UI layout

Mirrors the MSDS Generator shell exactly: `.app-container` → `.navbar` → `.main-grid` (two
`.panel-card`s) → `.footer`, with `.toast-container` for errors.

```
┌──────────────────────────────────────────────────────────────┐
│ NAVBAR   Tanabe–Sugano Solver                         [gh]   │
│          for pre-lab crammers like you and me! :3            │
├───────────────────────────┬──────────────────────────────────┤
│ LEFT PANEL (inputs)       │ RIGHT PANEL (diagram + results)  │
│                           │                                  │
│ Configuration  [d³ ▾]     │  ┌────────────────────────────┐  │
│ Spin state  (•)HS ( )LS   │  │                            │  │
│             [n/a for d³]  │  │   SVG Tanabe–Sugano        │  │
│ Metal ion (opt) [Cr³⁺ ▾]  │  │   diagram + fit cursor     │  │
│                           │  │   + crossover rule         │  │
│ ── Observed bands ──      │  └────────────────────────────┘  │
│ ν₁ [17400] [cm⁻¹ ▾]  ✕   │   Δo/B ├────●──────────┤  22.4    │
│ ν₂ [24600] [cm⁻¹ ▾]  ✕   │   B    ├──────●────────┤  680     │
│ ν₃ [ 270 ] [ nm  ▾]  ✕   │   [ ] show spin-forbidden        │
│ [+ Add band]              │                                  │
│                           │  RESULTS                         │
│ [ Solve ]                 │  Δo        15 230 cm⁻¹           │
│                           │  B (lsq)      680 cm⁻¹           │
│                           │  B̄ (mean)     683 cm⁻¹ (±7)      │
│                           │  β             0.74              │
│                           │  Δo/B         22.4               │
│                           │  ── transitions ──               │
│                           │  ⁴A₂g→⁴T₂g   17 400 / 17 386 (−14)│
│                           │  ⁴A₂g→⁴T₁gF  24 600 / 24 631 (+31)│
│                           │  ⁴A₂g→⁴T₁gP  37 037 / 37 009 (−28)│
│                           │  RMS 22 cm⁻¹ · fit: consistent   │
│                           │  [Copy] [CSV] [PNG] [Print]      │
│                           │ ──────────────────────────────── │
│                           │ † d³ diagram computed at         │
│                           │   C/B = 4.50 (CAMMAG 4.5,        │
│                           │   ζ = 0). Free-ion B for Cr³⁺    │
│                           │   taken as 918 cm⁻¹ [ref].       │
│                           │ ‡ All d–d transitions in Oh are  │
│                           │   Laporte forbidden; only spin-  │
│                           │   allowed ones are fitted here.  │
└───────────────────────────┴──────────────────────────────────┘
```

Mobile (<960 px): grid collapses to one column, diagram first — same breakpoint the MSDS site uses.

**Footnotes are part of the output, not decoration.** The C/B ratio, the ζ = 0 assumption, the
free-ion *B* source, and the Laporte/spin-allowed caveat render beneath the results panel and are
carried into every export (CSV header comment, PNG caption, print footer). A Δ<sub>O</sub> quoted
without its C/B is not reproducible.

---

## 6. Design system (inherited verbatim)

Reuse `msds-generator/css/styles.css` variables unchanged so the two sites read as one family:

- Palette: `--bg-base #f5f2f9`, `--bg-surface #ede8f5`, `--bg-panel #fff`,
  `--bg-header #b8a3dc`, `--purple #7c5cbf`, `--purple-dark #5c3d9e`,
  `--border #a78ec7`, `--text-primary #1e1530`.
- Type: **Playfair Display 700** for the wordmark, **Outfit 400/500/600** for everything else.
- Blocky flat treatment: 2 px solid borders, no border-radius, hard offset shadows
  (`3px 3px 0 #a78ec7` panels, `2px 2px 0 #5c3d9e` buttons), `translate(-1px,-1px)` hover lift,
  `0.15s ease` transitions.
- Font Awesome 6.4 icons; `@meonnrel` footer credit.

**New tokens only where the chart needs them** — a curve-colour ramp derived from the purple
(`--curve-allowed-1..3`, `--curve-muted`), plus `--accent-cursor` for the fit line and
`--rule-crossover`. They go in `css/diagram.css` so the shared file stays a straight copy and future
palette edits propagate to both sites.

Chart aesthetic follows the same rules: square line caps, 2 px strokes, no gradients, no drop shadows
on data, labels in Outfit 600 at the curve terminus rather than in a boxed legend.

---

## 7. Structure and stack

Same as MSDS Generator: static site, vanilla ES modules, no framework, no bundler, deployable to
GitHub Pages.

```
tanabesugano-solver/
├── index.html
├── css/
│   ├── styles.css          # copied from msds-generator (shared shell)
│   └── diagram.css         # chart-only additions
├── js/
│   ├── app.js              # state, wiring, render loop
│   ├── units.js            # unit table + conversion to cm⁻¹
│   ├── diagrams.js         # lazy JSON loader + term metadata + branch selection
│   ├── interp.js           # monotone cubic Hermite
│   ├── solver.js           # B*(x), SSR, golden-section, assignment + reorder ranking
│   ├── ions.js             # free-ion B table, filtered by dᴺ
│   ├── chart.js            # SVG render, cursor drag, sliders, crossover rule
│   └── export.js           # CSV / clipboard / PNG / print, footnotes included
├── data/
│   └── ts-d2.json … ts-d8.json
├── tools/
│   └── build-diagrams.mjs  # xlsm → json (dev-only)
├── test/
│   └── solver.test.mjs     # node --test
├── README.md
└── LICENSE
```

No runtime dependencies. Dev-only: a zip/XML reader for the build script.

---

## 8. Testing

- **Interpolator** vs the d² closed-form columns already in the workbook.
- **Round-trip:** pick x and B, generate synthetic peaks from the curves, confirm the solver
  recovers both to <0.5 % — run on both branches for d⁴–d⁷.
- **Noise robustness:** ±200 cm⁻¹ jitter on synthetic peaks → Δ<sub>O</sub> within a few %.
- **Reordering:** synthesise a d⁷ case past the ⁴T₁g crossing and assert the solver both finds the
  non-ascending assignment and raises the suggestion banner.
- **Literature anchors:**
  [Cr(H₂O)₆]³⁺ (17 400, 24 600 cm⁻¹ → Δ<sub>O</sub> ≈ 17 400, B ≈ 700),
  [Ni(H₂O)₆]²⁺ (8 500, 13 800, 25 300 → Δ<sub>O</sub> ≈ 8 500, B ≈ 900),
  [Co(NH₃)₆]³⁺ LS d⁶ (21 000, 29 500 → Δ<sub>O</sub> ≈ 22 900),
  [Co(H₂O)₆]²⁺, [V(H₂O)₆]³⁺.
- **Units:** 575 nm ≡ 17 391 cm⁻¹ ≡ 2.156 eV round-trips within 0.5 cm⁻¹.
- **Guard rails:** d⁵ HS disables the solver and surfaces the LS hint; d⁴/d⁶ HS suppress *B*;
  4 peaks on d³ rejected; branch clamp holds the fit on one side of the crossover.

---

## 9. Build order

1. `tools/build-diagrams.mjs` + the seven JSON files + validation gate, including the d⁴ row-83
   guard. *(Everything else is blocked on this, and it is where the surprises live.)*
2. `units.js` + `interp.js` with tests — pure functions, no UI.
3. `solver.js` with the synthetic round-trip and literature tests. Still headless.
4. HTML shell + copied CSS; static diagram render from JSON.
5. Input rows, unit dropdowns, spin toggle, solve button, results panel, footnotes.
6. Fit cursor, sliders, explore mode, peak ghosts, crossover rule.
7. Reordering suggestions and ranked alternatives.
8. Export, print stylesheet, accessibility pass, README.

---

## 10. Decisions carried in from review

1. **Free-ion *B*:** ship the per-dᴺ table in §3.4, filtered by configuration. Still needs its
   single citation pinned before release — the numbers vary by source.
2. **Spin states:** both supported; the data carries them. Branch tagging lives in the JSON schema
   from day one, so no retrofit. Where a branch is unavailable or unreliable (d⁵ HS, d⁴/d⁵/d⁷ LS)
   the UI says so rather than failing quietly.
3. **C/B:** fixed per workbook (4.42–4.71), not user-editable. Shown in the results panel *and* as a
   footnote, and carried into every export.
4. **Reordering:** the solver proposes assignments rather than assuming ascending order, shows
   near-tied alternatives side by side, and explains why the curves cross where they do.

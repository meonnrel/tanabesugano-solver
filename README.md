# Tanabe–Sugano Solver

Feed it a couple of UV-Vis peaks, get back Δo, B, and β for octahedral d²–d⁸ metal centres.
Only Laporte-forbidden, spin-allowed transitions — because those are the only ones you'd
actually assign a Δo to.

Sibling project to [MSDS Generator](https://github.com/meonnrel/msds-generator), same look.

## Features

- d²–d⁸, high spin and low spin (where a crossover actually exists)
- Type peaks in cm⁻¹, nm, eV, kK, THz, kJ/mol, whatever — converted under the hood
- Interactive Tanabe–Sugano diagram with a draggable fit cursor + Δo/B and B sliders
- Solves for Δo, Racah B (least-squares and mean), and β against a small free-ion table
- Flags non-ascending band assignments and near-tied alternatives instead of guessing
- CSV / clipboard / print export
- Zero dependencies, no build step — just static files

## Caveats

- d⁵ high spin has zero spin-allowed d–d transitions — that's chemistry, not a bug
- d⁴/d⁶ high spin only give you Δo (one band, can't separate B from it)
- Low-spin bands past the crossover are capped to the lowest few, some configs (d⁴, d⁵, d⁷ LS)
  are rarely truly octahedral in practice — treat those fits as approximate
- Free-ion B values are typical textbook numbers, not pinned to one source — β is a ballpark
- No spin-orbit coupling, no tetrahedral/low-symmetry fields, no charge-transfer modeling

## Running locally

Static site, needs an actual HTTP server (not `file://`) so `fetch()` can load the data:

```bash
npx serve .
```

or, no Node required:

```powershell
powershell -ExecutionPolicy Bypass -File tools/serve.ps1
```

## Regenerating the data

`tools/extract.ps1` re-parses the source CAMMAG `.xlsm` workbooks into `data/*.json`. Only
needed if the source workbooks change — see [PROJECT_OUTLINE.md](PROJECT_OUTLINE.md) for the
gory details on what's in them.

## License

MIT — see [LICENSE](LICENSE).

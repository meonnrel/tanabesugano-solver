# Tanabe-Sugano Solver

A web app for working out Delta-O, the Racah parameter B, and beta for octahedral d2-d8
metal centers from observed UV-Vis band positions (only considers Laporte-forbidden,
spin-allowed transitions)

Tanabe-Sugano data comes from the
[CAMMAG](http://wwwchem.uwimona.edu.jm/courses/Tanabe-Sugano/TSspread.html) spreadsheets
(University of the West Indies, Mona).

## Features

- Supports d2 to d8 electron configurations, including high-spin and low-spin cases where applicable
- Enter absorption peaks in different units such as cm-1, nm, eV, kJ/mol, and more. Values are automatically converted
- Interactive Tanabe-Sugano diagram with adjustable fitting controls
- Estimates Delta-O, Racah parameter B, and nephelauxetic ratio beta from input peaks
- Tests different possible peak assignments and warns when results are uncertain
- Download the diagram as a PNG image
- Runs directly in the browser with no installation or setup required

## Limitations

- d5 high-spin complexes have no spin-allowed d-d transitions, so fitting cannot be performed from these bands
- Some electron configurations only provide enough information to estimate Delta-O, not both Delta-O and B
- Some low-spin cases may give less reliable results depending on the electron configuration
- Free-ion B values are approximate textbook values, so calculated beta values should be treated as estimates
- Does not account for effects such as spin-orbit coupling, tetrahedral complexes, or charge-transfer transitions

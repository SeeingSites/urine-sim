# UrineSim

Interactive, browser-based simulator of human glomerular filtration, nephron reabsorption, and urine composition.

**Live demo:** https://seeingsites.github.io/urine-sim/

## What it simulates

Adjust daily dietary and physiological parameters and watch tubular fluid volume, solute concentrations, osmolality, specific gravity, reabsorption fractions, and estimated urine colour update in real time:

- **Primary inputs:** protein intake (g/day), salt intake (g NaCl/day with mmol Na⁺/day readout), water/fluid intake (L/day), and ADH / vasopressin level (0–10).
- **Advanced parameters:** GFR (30–220 L/day), potassium intake (mmol/day), and muscle mass / creatinine production (mmol/24 h).
- **Visualizations:**
  - Animated diagrammatic SVG nephron (Glomerulus → Proximal Convoluted Tubule → Loop of Henle → Distal Convoluted Tubule → Collecting Duct → Urine Output) with live flow volumes, reabsorption arrows, ADH indicator, and urine colour swatch.
  - Bar chart of final urine solute concentrations (urea, Na⁺, Cl⁻, K⁺, creatinine in mM).
  - Interactive 24-hour solute composition donut chart.
  - Segment-by-segment reabsorption and filtered-vs.-excreted mass-balance tables.

## Scientific background & model summary

The kidneys filter roughly **180 L/day** of plasma (~125 mL/min) into Bowman's capsule and reclaim over **99% of that water** along the nephron, leaving about **1–2 L/day** of urine.

`src/model.js` implements an educational steady-state mass-balance model:

- **Filtered loads:** `GFR × plasma concentration` (Na⁺ 140 mM, K⁺ 4.2 mM, Cl⁻ 103 mM, plus plasma urea and creatinine, which settle where excretion matches production: urea is 5 mM at the default diet and GFR, and creatinine includes ~10% tubular secretion).
- **Daily excretion:** scaled to intake around adult 24-hour reference values (~214 mmol/24 h urea at 75 g protein, ~90 mmol/24 h Na⁺ at 5.3 g NaCl, ~65 mmol/24 h K⁺, ~12 mmol/24 h creatinine, plus unmeasured osmoles such as NH₄⁺, phosphate, sulfate, and organic acids).
- **Water balance & ADH:** ADH sets the collecting duct's water permeability and target urine osmolality within physiological concentrating (~1200 mOsm/kg) and diluting (~50 mOsm/kg) bounds, constrained by available fluid intake and distal delivery.
- **Segmental handling:** textbook reabsorption fractions across the proximal tubule (~67% water, ~65% Na⁺), loop of Henle, distal tubule, and ADH-regulated collecting duct.

Human urine also contains more than **3,000 identified or predicted metabolites** (Bouatra et al., 2013, *PLoS ONE* / Human Urine Metabolome Database); UrineSim models the small set of solutes that dominate osmolality.

## Presets

| Preset | Key settings | Typical effect |
| --- | --- | --- |
| **Normal** | 75 g protein, 5.3 g salt, 2.2 L water, ADH 4, GFR 180 L/day | ~1.56 L/day, ~575 mOsm/kg, >99% water reabsorbed |
| **Dehydrated** | 0.8 L water, ADH 9.5 | Concentrated, low-volume (~0.8 L/day), high-osmolality (>1100 mOsm/kg) urine |
| **High Protein** | 180 g protein, 2.5 L water | Higher urea excretion (~514 mmol/24 h) and larger osmolar load |
| **Low Salt / High Water** | 2.0 g salt, 5.0 L water, ADH 0.5 | Dilute (~200 mOsm/kg), high-volume (~3.9 L/day), low-Na⁺ urine |
| **Reduced GFR** | GFR 60 L/day | Lower fractional water/solute reabsorption to maintain daily excretion |

## Run locally

No build step or dependencies are required; serve the repository root with any static HTTP server:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Run tests

Requires Node.js 18+:

```bash
node --test tests/model.test.js
```

## Disclaimer

UrineSim is an educational physiological model based on simplified approximations. It is **not medical advice** and must not be used for diagnosis or treatment.

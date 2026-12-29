# Mathgem — Visual STEM Learning Lab

**Live Site:** [https://mathgem.in](https://mathgem.in)

Mathgem is an interactive visual learning environment for Mathematics, Physics, and Chemistry. Instead of static text, students can explore over 1,200 concepts through 2D graphs, 3D models, and real-world simulations.

## Features
- **3 Interactive Modes:** Switch between 2D Precision View, 3D Models, and Real World simulations.
- **Subjects Covered:** Mathematics, Physics, Chemistry, and Earth & Space.
- **Interactive Labs:** Change variables in real time to see how systems react.

## How to Run Locally
1. Download or clone this repository.
2. Open `index.html` (a small redirect to `index-2.html`) directly, or serve the folder with any static server, e.g. `python3 -m http.server 8000`.
3. Keep `index-2.html`, `mathgem-models.js`, the `mathgem-*.js` / `mathgem-lab.css` files and `vendor/` together in the same directory.

## v399 upgrade highlights
- **Live 3D homepage hero** (`mathgem-hero.js`): coordinate grid → parabola → cricket ball → orbit → H₂O molecule → wave, with a working speed/angle experiment and a 2D canvas fallback if WebGL/Three.js is unavailable.
- **Flagship Projectile Motion lab** (`mathgem-projectile.js`): 2D Analytical, 3D Conceptual and Real World (cricket ground) views sharing one simulation state; ideal closed-form and realistic RK4 drag/Magnus models; 17 controls; A/B delivery comparison; camera presets; slow motion; tour; screenshot; share URL + QR code; showcase mode.
- **Showcase mode**: "THE BEST OF MATHGEM" overlay with curated entries and a guided tour.
- **Tutor**: dockable panel and a local explanation fallback that uses the validated engine instead of inventing numbers.
- **Shared science engine** (`mathgem-science.js`): projectile, free fall, pendulum, spring, orbit, vectors, calculus and circuit calculations with 16 reference tests (`node --test tests/science.test.mjs`).

### Honest project status
Only the **Projectile Motion** flagship was rebuilt, reference-tested and visually reviewed in detail. The existing catalogue (4,380 embedded records, 484 unique base concepts, 1,244 runtime catalogue masters) is preserved and inventoried in `MODEL_INVENTORY.json`; the remaining legacy models have **not** been individually upgraded or scientifically validated yet. Blender is not installed in this environment, so `blender/generate_assets.py` is a reproducible script that has not been run (0 GLB assets generated). See `MATHGEM_PROGRESS.md` for exact counts and the next tasks.

### Development files
- `MODEL_INVENTORY.json` — machine-readable inventory of every embedded model record and its flags.
- `SCIENTIFIC_VALIDATION.md`, `VISUAL_QA_REPORT.md`, `PERFORMANCE_REPORT.md`, `ASSET_LICENSES.md`, `DEPLOYMENT_GUIDE.md`.
- `tools/build_inventory.py`, `tools/visual_qa.mjs`, `qa/visual_qa_results.json`, `qa/screenshots/`.
- `tests/science.test.mjs` — Node reference tests for the shared engine.

## License
This project is open source under the [MIT License](LICENSE).


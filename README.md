# Mathgem — Visual STEM Learning Lab

**Live Site:** [https://mathgem.in](https://mathgem.in)

Mathgem is an interactive visual learning environment for Mathematics, Physics, and Chemistry. Instead of static text, students can explore over 1,200 concepts through 2D graphs, 3D models, and real-world simulations.

## Features
- **3 Interactive Modes:** Switch between 2D Precision View, 3D Models, and Real World simulations.
- **Subjects Covered:** Mathematics, Physics, Chemistry, and Earth & Space.
- **Interactive Labs:** Change variables in real time to see how systems react.
- **Realistic 3D assets:** 19 original Blender-built PBR models load through Three.js in the hero, the Projectile Motion lab and the 3D Equipment Gallery.

## How to Run Locally
1. Download or clone this repository.
2. Serve the folder with any static server, e.g. `python3 -m http.server 8000`, then open `http://localhost:8000/`.
3. Keep `index-2.html`, `mathgem-models.js`, the `mathgem-*.js` / `mathgem-*.css` files, `vendor/` and `assets/` together in the same directory.

A local HTTP server is needed for the realistic 3D assets: the loader uses ES modules and a WebAssembly Draco decoder, which browsers block on `file://`. If the site is opened directly from disk, or the GLB files are missing, MathGem shows its procedural fallback models and the 2D lab still works.

## v399.1 highlights (realistic Blender assets)
- **19 original Blender assets** (`blender/generate_assets.py`, Blender 4.2.9 LTS headless): cricket ball with raised stitched seam and worn leather, stumps + bails with wood grain, cricket pitch, pendulum stand, helical spring, beaker, flask, glass prism, convex/concave lenses, bar magnet, resistor, battery cell, H₂O molecule, satellite, spur gear, pulley, lab table and telescope. PBR base colour, roughness, metallic and normal maps; 13 assets include a second LOD. All 32 GLBs are Draco-compressed and listed in `assets/blender/manifest.json` (2.23 MB total; 1.31 MB LOD0).
- **Lazy Three.js loading** (`mathgem-assets.js`): GLBs load only after first paint (hero) or first 3D lab open. The lab stays lighter until opened; catalogue assets load only when selected.
- **3D Equipment Gallery** (`mathgem-asset-viewer.js`): catalogue overlay with search, orbit/zoom, LOD switch and a clear schematic fallback when a file is missing or WebGL is weak. Open it from the workspace topbar, the showcase or the hero button.
- **Hero and lab upgraded:** realistic ball, stumps, H₂O molecule and satellite in the hero; realistic ball A/B (blue leather tint for Delivery B), stumps and pitch in the Projectile Motion lab, with the previous procedural meshes kept as fallback.
- **Studio reflections** (`mathgem-vis3d.js`): a procedural environment map gives glass, metal and leather realistic reflections without external HDRIs.

## v399 highlights
- **Live 3D homepage hero** (`mathgem-hero.js`): grid → parabola → cricket ball → orbit → H₂O molecule → wave, with a working speed/angle experiment and a 2D canvas fallback.
- **Flagship Projectile Motion lab** (`mathgem-projectile.js`): 2D Analytical, 3D Conceptual and Real World views; ideal closed-form and realistic RK4 drag/Magnus models; A/B delivery comparison; camera presets; slow motion; tour; screenshot; share URL + QR code.
- **Showcase mode** and a dockable tutor with a local, engine-based explanation fallback.
- **Shared science engine** (`mathgem-science.js`) with 16 reference tests (`node --test tests/science.test.mjs`).

### Honest project status
Only the **Projectile Motion** flagship is reference-tested and reviewed in detail. The existing catalogue is preserved and inventoried; its other 4,355 embedded records are not individually upgraded or scientifically validated. The new Blender assets cover 19 recurring objects (cricket, lab, optics, mechanics, electricity, astronomy). Other catalogue models still draw their original canvas-2D or procedural primitives and are listed as remaining work in `MATHGEM_PROGRESS.md`. No push or deploy was done in this release.

### Development files
- `MODEL_INVENTORY.json` — machine-readable inventory of every embedded model record.
- `MATHGEM_PROGRESS.md`, `SCIENTIFIC_VALIDATION.md`, `VISUAL_QA_REPORT.md`, `PERFORMANCE_REPORT.md`, `ASSET_LICENSES.md`, `DEPLOYMENT_GUIDE.md`.
- `blender/generate_assets.py` + `assets/blender/manifest.json` — the reproducible Blender asset pipeline and its manifest.
- `tools/build_inventory.py`, `tools/visual_qa.mjs`, `qa/visual_qa_results.json`, `qa/screenshots/`.
- `tests/science.test.mjs` — Node reference tests for the shared engine.

## License
This project is open source under the [MIT License](LICENSE). Vendored loader libraries keep their MIT notices; the Draco decoder is Apache 2.0. See `ASSET_LICENSES.md`.

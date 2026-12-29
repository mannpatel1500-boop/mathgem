# MathGem Progress — v399 + v399.1 upgrade

Last updated: 2026-12-29 (UTC)
Branch: `freebuff/6599f6fbf9311600f6b7e380`
Recoverable checkpoint before any change: tag `checkpoint-before-upgrade`, branch `checkpoint/before-upgrade`, commit `fa2e1a1`.
Production deployment: **not performed** (no push, no merge, no GoDaddy upload).

**v399.1 (this turn):** the Blender asset pipeline was executed for real. Blender 4.2.9 LTS ran headless and produced 19 original PBR assets (32 Draco GLBs, 2,334,060 B with LODs, 1,345,892 B LOD0). The hero, Projectile Motion lab and a new catalogue 3D Equipment Gallery load them lazily through Three.js GLTFLoader + DRACOLoader, with procedural fallback kept. Tests: 16/16. Browser QA: 46/46. Live site `https://mathgem.in` returned a GoDaddy bot challenge during the audit, so live vs repository comparison could not be completed.

## Exact numbers (from source and test runs)

| Metric | Value | Source |
|---|---|---|
| Embedded records in `mathgem-models.js` (`modelData`) | **4,380** | `tools/build_inventory.py` |
| — Mathematics / Physics / Chemistry / Earth & Space | 2,500 / 1,200 / 480 / 200 | `MODEL_INVENTORY.json` |
| Distinct `family` handlers | 71 | `MODEL_INVENTORY.json` |
| Unique base concepts (title before ` · `) | 484 | `MODEL_INVENTORY.json` |
| Concepts with generated context variants | 142 | `MODEL_INVENTORY.json` |
| Runtime `V72_MASTER` records parsed from source | 547 | `tools/build_inventory.py` |
| Catalogue count shown by legacy UI | 1,244 | workspace title text, browser check |
| Records inspected programmatically | 4,380 (100% of embedded records) | inventory |
| Flagship experiments rebuilt individually | **1** (Projectile motion, v399 lab) | `mathgem-projectile.js` |
| Legacy records covered by that flagship | 25 (`phys_projectile`, title contains "projectile") | inventory |
| Models improved (records) | 25 records, **1 experiment** | inventory totals |
| Models scientifically tested and passed | 16/16 engine test cases; flagship simulation path | `tests/science.test.mjs` |
| Models visually reviewed in detail | 1 experiment (desktop + mobile views) + 19 Blender assets in hero, lab and gallery | `VISUAL_QA_REPORT.md` |
| Catalogue models opened during QA | 1 (Kepler third law, existing model) | `qa/visual_qa_results.json` |
| Models with unresolved issues / remaining for upgrade | **4,355 records** (4,379 other records are not upgraded; 25 projectile records share the one rebuilt experiment) | inventory |
| Browser QA checks | **46 passed / 0 failed** (27 original + 19 new Blender/asset checks) | `qa/visual_qa_results.json` |
| Blender route | `pip install bpy` failed (no Python 3.12 wheel); official **Blender 4.2.9 LTS Linux tarball** ran headless. No apt used. | `.deb` libraries extracted to `/tmp/blenderlibs` (not shipped) |
| Blender assets generated | **19 assets / 32 Draco GLBs** (`assets/blender`), plus manifest and 18 source texture JPEGs | `blender/generate_assets.py` (executed), `assets/blender/manifest.json` |
| Blender asset weight | **2,334,060 B** with LODs (2.23 MB); LOD0 only **1,345,892 B** (1.31 MB); 13 assets have LOD1 | manifest |
| Site GLB coverage | Hero: ball, stumps, H₂O, satellite. Lab: ball A/B, stumps ×2, pitch. Catalogue 3D Equipment Gallery: all 19. | `mathgem-assets.js`, `mathgem-hero.js`, `mathgem-projectile.js`, `mathgem-asset-viewer.js` |
| New JS/CSS files | v399: `mathgem-science.js`, `mathgem-vis3d.js`, `mathgem-projectile.js`, `mathgem-hero.js`, `mathgem-showcase.js`, `mathgem-upgrade.js`, `mathgem-lab.css`. v399.1 adds `mathgem-assets.js`, `mathgem-asset-viewer.js`, `mathgem-assets.css`. | repository |
| Vendored libraries | Three.js r160 (`vendor/three.min.js`, 669,884 B), qrcode-generator (`vendor/qrcode-generator.js`, 56,694 B). v399.1 adds Three r160 `GLTFLoader`/`DRACOLoader`/`BufferGeometryUtils` (154 KB, lazy) and the Draco decoder (Apache 2.0, lazy). | `ASSET_LICENSES.md` |

> Honesty note: "inspected programmatically" means parsed and flagged by script. It is not a scientific review. Only the projectile flagship has reference tests and detailed browser review. No 100% accuracy claim is made.

## What was found in the audit

- Repository contains `index-2.html` (209,772 B), `mathgem-models.js` (5.26 MB), `README.md`, `LICENSE`. No Three.js/WebGL and no `index.html` entry existed before this release.
- The live site was unreachable for automated comparison (GoDaddy bot challenge). Deployed vs repository differences could not be verified.
- **Hero was empty for two separate reasons**:
  1. Inline script `mg-3d-bot-and-attachment-engine` called `purgeUnusedDomElementsAndFixLanding()` which removed `#home .mk-portal-stage` and `#home #homeForm`.
  2. A later legacy patch (R394 in `mathgem-models.js`) defined `cleanLanding()`, cleared `#vertexHero3D`, hid `.mk-portal-stage` and injected `.mk-portal-stage{display:none!important}`.
  Both were neutralised in v399; the 3D hero now mounts in `.mk-portal-stage`.
- Base catalogue structure: every one of the 48 families with 25 records uses 25 domain labels ("school lab", "engineering demo", … "simulation chamber") on the same base concept. The inventory flags these as `concept_variation_variant` rather than treating them as 25 distinct scientific experiments.
- `data` is `{}` for all 4,380 embedded records; scientific behaviour comes from legacy canvas-2D family handlers. 4,355 records were flagged `legacy_renderer`, `no_3d_implementation`, `no_real_world_environment`, `scientific_validation_not_performed`.
- In v399 Blender was not installed, so no GLB assets were produced. In v399.1 Blender 4.2.9 LTS was downloaded from blender.org and run headless after `pip install bpy` failed; 19 assets were built and exported. Blender itself and its libraries live only in `/tmp` and are not committed.

## Implemented in this session (v399)

1. **Science engine** (`mathgem-science.js`, UMD): SI constants, RK4 integrator with events/interpolation, free fall, projectile (ideal closed form + realistic quadratic drag, relative wind, qualitative Magnus, simple bounce, explain/assumptions), pendulum, spring, orbit, vectors, calculus, circuit. Pure functions, independent of rendering.
2. **Reference tests** (`tests/science.test.mjs`): 16 node tests, all passing. See `SCIENTIFIC_VALIDATION.md`.
3. **Procedural 3D toolkit** (`mathgem-vis3d.js`, updated in v399.1): WebGL check, seeded procedural noise/textures (cricket leather/seam, grass, pitch, Earth), cricket ball with seam, stumps, H₂O molecule, Earth + atmosphere + stars, label sprites, adaptive quality manager, and a new procedural studio environment map (PMREM) for glass/metal/leather reflections. Every procedural mesh stays as the fallback.
4. **Flagship Projectile Motion lab** (`mathgem-projectile.js` + `mathgem-lab.css`): full-screen overlay opened from the hero/workspace; 2D Analytical, 3D Conceptual and Real World (cricket ground) views sharing one simulation state; controls for speed (m/s + km/h), angle, release height, mass, radius, gravity, wind speed/direction, air density, Cd, spin RPM/axis, restitution, friction, ideal vs realistic, delivery A/B comparison; live readouts (velocity components, acceleration, max height, flight time, range, KE, PE, impact velocity, vacuum range, aerodynamic effect); camera presets; timeline play/pause/step/replay/slow motion; tour; screenshot download; WebM recording (browser-dependent); share URL + QR modal; fullscreen; quality selector; 2D fallback if WebGL fails.
5. **Homepage hero** (`mathgem-hero.js`): Three.js live scene on the existing identity — grid → parabola → cricket ball → Earth orbit → H₂O molecule → wave, with interactive speed/angle sliders, Launch, Play story, drag-to-orbit, pointer parallax, adaptive DPR, off-screen pause; 2D canvas fallback when Three.js/WebGL is unavailable (verified by blocking `three.min.js`).
6. **Showcase mode** (`mathgem-showcase.js`, updated in v399.1): "THE BEST OF MATHGEM" overlay with 10 curated cards — 1 verified flagship, 8 existing catalogue links and the new 3D Equipment Gallery — plus a guided 80-second tour entry. Catalogue links are labelled `CATALOGUE` and described honestly as not individually re-validated.
7. **Tutor dock + local fallback** (`mathgem-upgrade.js`): dock/minimise button for the existing tutor, "Local explanation" button that uses the validated engine or on-screen values, and hiding the robot during lab/showcase use.
8. **Integration**: `index-2.html` keeps `#homeForm`/hero stage; workspace mode tabs and banner open the flagship lab only when the active model is projectile; `index.html` redirect preserves query/hash. v399.1 adds `mathgem-assets.js`, `mathgem-asset-viewer.js` and `mathgem-assets.css` with `?v=3991` and cache-busts the changed scripts.
9. **Inventory + QA tooling**: `tools/build_inventory.py` → `MODEL_INVENTORY.json`; `tools/visual_qa.mjs` → `qa/visual_qa_results.json` + 14 screenshots; `blender/generate_assets.py` (unexecuted); `qa/visual_qa_results.json`.
10. **Documentation**: this file plus `MODEL_INVENTORY.json`, `SCIENTIFIC_VALIDATION.md`, `VISUAL_QA_REPORT.md`, `PERFORMANCE_REPORT.md`, `ASSET_LICENSES.md`, `DEPLOYMENT_GUIDE.md`.
11. **Blender pipeline executed (v399.1)**: `blender/generate_assets.py` v1.1 builds 19 assets — cricket ball (raised seam cord, individual stitch geometry, leather base/normal maps), cricket stumps + bails and cricket pitch (wood/pitch grain), pendulum stand, helical spring, beaker (glass wall, liquid, spout, printed graduation arcs), Erlenmeyer flask, glass prism, convex/concave lenses, bar magnet, resistor, battery cell, H₂O molecule, satellite (gold MLI bus, solar panels, dish, rails, antennae), spur gear, pulley, laboratory table, telescope (tube, dew shield, focuser, eyepiece, finder, tripod). Exported as Draco GLB with LOD0/LOD1 where sensible, plus `manifest.json` and procedural source textures (`blender/textures`).
12. **Lazy GLB loading + gallery (v399.1)**: `mathgem-assets.js` dynamically imports the vendored GLTFLoader/DRACOLoader only at the first GLB request; picks LOD by device/quality; caches templates; clones meshes; recolours Delivery B leather blue; hides procedural meshes only after a GLB is ready. `mathgem-asset-viewer.js` provides the catalogue 3D Equipment Gallery (search, orbit/zoom, LOD toggle, metadata, schematic fallback). Entry points: workspace topbar button, showcase card, hero “◈ 3D equipment” button. Hero pauses rendering while lab/gallery overlays are open. Low quality mode and missing GLBs keep the procedural meshes.

## Phase status against the original 13 phases

| Phase | Status |
|---|---|
| 1. Repository audit + checkpoint | Done (checkpoint tag/branch created; live site blocked by bot challenge) |
| 2. Complete model inventory + accuracy assessment | Inventory done (4,380 records); accuracy assessment only for projectile flagship |
| 3. Shared scientific simulation infrastructure | Done for 8 engines in `mathgem-science.js`; 16 tests pass |
| 4. Rendering + Blender asset pipeline | **Done for 19 recurring objects**: Blender 4.2.9 built and exported 19 PBR assets (32 Draco GLBs) with manifest, textures, LODs, browser loader and fallback. Remaining catalogue objects are still procedural/canvas-2D. |
| 5. Flagship projectile experiment | Implemented and browser-tested; see limits in `SCIENTIFIC_VALIDATION.md` |
| 6. Homepage interactive experience | Implemented; 3D + 2D fallback browser-tested |
| 7. One flagship per subject | **Partial**: Physics (projectile) only. Mathematics, Chemistry, Earth & Space flagships not built |
| 8. Upgrade remaining models in verified batches | **Not started** (4,355 records remain; catalogue not upgraded in this session) |
| 9. Real World environments | **Partial**: cricket ground for projectile only; other six environments not built |
| 10. Learning, presentation, sharing | Partial: Explore freely + Predict/Test/Explain preserved; Showcase, tour, share URL/QR, screenshot/record, fullscreen implemented |
| 11. Mobile optimisation + accessibility | Responsive layout + 390×844 emulation tested; full accessibility audit not done |
| 12. Automated scientific + visual validation | Done for shared engines (16 tests) and flagship/asset flows (46 browser checks, incl. all 19 GLBs decoding and fallback paths); full-catalogue traversal QA not built yet |
| 13. Fix regressions, finish remaining models, production build | **Not complete**: regression fixes done for audited flows; production deployment deliberately not performed |

## Exact next tasks (for the next session, in order)

1. Extend the Blender pipeline to more recurring catalogue objects (e.g. inclined planes, pulleys already done, circuits, optics benches, pendulums, rockets/planets, wave apparatus) and wire GLBs into the legacy catalogue views beyond the 3D Equipment Gallery. Consider embedding roughness maps selectively or baking them into a small ORM texture; document each new asset in `ASSET_LICENSES.md`.
2. Build the Physics batch 2 flagship: Pendulum (non-linear RK4 + damping + small-angle comparison) and Spring–mass (Hooke, damping, resonance) using the already tested engines in `mathgem-science.js`; reuse `mathgem-lab.css` shell and labels; add browser QA checks.
3. Build Mathematics flagship (3D conic-section cone + cutting plane, or vector/cross-product 3D lab) using exact geometry and live values.
4. Build Chemistry flagship (VSEPR ball-and-stick/space-filling with reference bond lengths and polarity) and Earth & Space flagship (seasons/eclipses or Kepler orbit) using original or licensed textures; mark schematic vs physical quantities.
5. Extend `tools/visual_qa.mjs` (or add `tools/catalogue_audit.mjs`) to open every catalogue model, check it renders, flag duplicates/blank scenes, and save screenshots; start with the 142 variant concepts.
6. Upgrade legacy family handlers in verified batches; update `MODEL_INVENTORY.json` flags and totals after each batch. Do not mark a record validated because it loads.
7. Test on real GPUs and real phones (Android Chrome, iOS Safari), Firefox and Safari; record measured FPS in `PERFORMANCE_REPORT.md`; replace emulated-only claims.
8. Verify the live deployment vs repository when not blocked by the GoDaddy challenge; deploy only after separate approval.

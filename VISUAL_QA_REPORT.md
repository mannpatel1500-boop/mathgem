# Visual QA Report — MathGem v399.1 (Blender assets)

Date: 2026-12-29
Test machine: cloud Linux container (Ubuntu 24.04, Node v24.22.1, no GPU). Browser: Playwright 1.49.1 Chromium (headless), software WebGL via SwiftShader. Fonts and Chromium system libraries were installed into `/tmp` for this container only; this is a test-environment workaround, not an app requirement.

## Summary

- Automated browser QA: **46 checks, 46 passed, 0 failed** (`qa/visual_qa_results.json`).
- Scientific engine tests: **16/16 passed** (`node --test tests/science.test.mjs`).
- Screenshots on disk: **39 PNG files** in `qa/screenshots/` (14 original QA shots, 7 new numbered Blender shots, 16 manual Blender asset shots, 2 Blender Cycles contact sheets).
- All flows produced **0 page errors and 0 console errors**. The only console entries are the intentional blocked GLB requests in the fallback test (filtered and explained below).
- **Not verified here:** real phones, real GPU performance, Firefox, Safari, fullscreen API, WebM recording, external AI tutor service, GoDaddy deployment.

## New realistic-asset checks (all pass)

| # | Check | Evidence |
|---|---|---|
| 24 | Manifest: 19 GLBs, all files present, MathGem licence recorded, every file Draco-compressed | `assets/blender/manifest.json` |
| 25 | Payload lean: 2,279 KB with LODs; LOD0 only 1,314 KB | manifest |
| 26 | Hero GLBs are lazy: **0 Blender requests during initial parse** | script |
| 27 | Hero loads cricket ball, stumps, H₂O molecule and satellite through GLTFLoader + Draco | `15-blender-hero.png` |
| 28 | Lab GLBs are lazy: pitch is not fetched before the first 3D open | script |
| 29 | Lab loads ball A, ball B, both stump sets and the pitch at LOD0/high with no failures | `16-blender-lab.png` |
| 30 | Catalogue has a “◈ 3D Equipment” button and the gallery lists all 19 manifest assets | script |
| 31 | Gallery loads the cricket ball GLB through GLTFLoader + Draco | `17-blender-gallery-ball.png` |
| 32 | Gallery loads beaker, satellite and telescope GLBs | `18`/`19`/`20-blender-gallery-*.png` |
| 33 | **All 19 GLBs decode in Chromium** via GLTFLoader + Draco | script |
| 34 | LOD toggle switches the preview to LOD1 (94 KB stumps file) | script |
| 35 | Missing GLB → labelled procedural schematic, not a blank screen | `21-blender-gallery-fallback.png` |
| 36 | Blocked lab pitch GLB → lab stays `partial`; ball/stumps still load; no unexpected errors | script |
| 37 | Low graphics quality → procedural lab meshes, no lab GLB fetch | script |
| 38 | No page/console errors in hero, lab, gallery or fallback flows | script |

## Original checks retained (all pass)

| # | Check | Evidence |
|---|---|---|
| 1 | Home desktop: hero stage visible and sized (792×818 at 1440×900) | `01-home-desktop.png` |
| 2 | Three.js hero running (grid → parabola sequence) | `01-home-desktop.png` |
| 3 | Hero sliders change the live experiment (speed 40 m/s → R = 86.0 m) | `02-home-interactive.png` |
| 4 | Blocking `three.min.js` leaves a working 2D canvas trajectory | `03-home-fallback.png` |
| 5 | Lab Real World: renderer, ground, stumps, ball, labels, finite R/T/H | `04-lab-real-world.png` |
| 6 | Lab 2D Analytical: canvas graph active, HTML 3D labels hidden | `05-lab-2d-analytical.png` |
| 7 | Lab 3D Conceptual: scene active | `06-lab-3d-conceptual.png` |
| 8 | Compare mode + angle change updates A and B | `07-lab-compare.png` |
| 9–11 | Engine reference values: 45° range 40.7747 m, free fall 19.62 m, pendulum 2.00607 s | `qa/visual_qa_results.json` |
| 12 | Camera presets respond | script |
| 13–14 | Share modal (compact URL + QR) and shared URL restore | `08-lab-share-qr.png` |
| 15 | Screenshot export downloads a PNG | download event |
| 16 | Workspace mode tabs open the flagship lab | `09-workspace-projectile.png` |
| 17 | Tutor local explanation returns an engine-based answer | script |
| 18 | Showcase has **10** cards (incl. 3D Equipment), flagship badge, robot hidden | `10-showcase.png` |
| 19 | Kepler card opens the existing catalogue model and hides the flagship banner | `11-workspace-kepler.png` |
| 20–22 | Desktop flows: no page/console errors | `qa/visual_qa_results.json` |
| 23 | Mobile 390×844: hero visible, no overflow, caption does not overlap badge | `12-mobile-home.png` |
| 23b | Mobile lab: 87 px header, 439 px stage, no overflow, Play/Pause works | `13`/`14-mobile-lab-*.png` |

## Screenshots reviewed by eye in this release

- `15-blender-hero.png` — realistic red leather cricket ball with raised stitched seam on the hero’s pitch; stumps visible near the crease.
- `16-blender-lab.png` — follow-camera view of the realistic ball in the Projectile Motion lab; marker, labels, trajectory and controls intact.
- `blender_lab_ground.png` — ground-level view of the pitch, stumps and ball near the end of the flight.
- `17-blender-gallery-ball.png` — gallery ball: leather grain, seam cord, stitches, shadow, search list and metadata panel.
- `18-blender-gallery-beaker.png` — glass beaker with partial printed graduation arcs (fixed after the first preview showed full white rings).
- `19-blender-gallery-satellite.png` — gold MLI bus, blue solar panels, dish and frame rails.
- `20-blender-gallery-telescope.png` — refractor tube, dew shield, focuser, eyepiece, finder and tripod.
- `blender_gallery_h2o_molecule.png`, `blender_gallery_glass_prism.png`, `blender_gallery_lab_table.png`, `blender_gallery_satellite.png`, `blender_gallery_spur_gear.png`, `blender_gallery_cricket_stumps.png`, `blender_gallery_fallback.png`.
- `blender_assets_preview_lab.png`, `blender_assets_preview_equipment.png` — Blender Cycles contact sheets rendered from the exported Draco GLBs.

## Defects found during this session and fixes

1. **Hero became empty when the GLB upgrade threw** (`root is not defined` inside the hero scope). Fixed by using `window` references; hero Three.js now starts and the procedural fallback remains.
2. **Blender preview contact sheets scattered the asset parts** because imported GLB roots were scaled individually. Fixed by parenting each asset under an anchor empty; contact sheets now show assembled objects.
3. **Beaker graduation marks looked like white hula-hoops.** Replaced with thin, partial printed enamel arcs and a softer colour.
4. **Beaker and lens previews clipped the frame.** Gallery framing target and camera radius adjusted.
5. **Gallery metadata overflowed sideways on satellite parts.** Parts now show a count, and spec cells wrap.
6. **GLTFLoader 404** — addon imports pointed at the wrong shim path (`vendor/gltf/three-global-shim.js`). Fixed to `vendor/three-global-shim.js`.
7. **Lab asset manager read the DOM root instead of `window`**, so lab GLBs never loaded. Fixed with explicit `window.MathGemAssets`.
8. **Headless 2-core devices were forced to Low quality and skipped GLBs.** Auto quality now uses `medium` for 2 cores; Low remains a user choice and still uses procedural fallback.
9. **Hero kept rendering behind overlays**, slowing the lab and gallery. Paused when `mgf-open` or `mgav-open` is active.

## Known limitations / unresolved issues

- Only **19 recurring objects** have Blender GLBs. The 4,355 other catalogue records still use their original canvas-2D/procedural primitives; no catalogue model beyond the projectile flagship was re-validated.
- GLB roughness is a **scalar value**; procedural roughness-map JPEGs exist in `blender/textures/` as build sources but were not embedded in the GLBs, to keep the payload lean. Normal maps and base-colour maps are embedded.
- Game-style ball marker ring and exaggerated ball scale remain in the lab by design for visibility; the calculations still use the true radius.
- Physics readouts were not changed by the visual upgrade. The ball, stumps, pitch and molecule are visual assets only; they are not scientifically measured.
- WebGL in this container is SwiftShader software rendering. Gallery/lab FPS numbers (1–2 FPS) are not hardware claims.
- Fullscreen/WebM recording and the guided tour were not re-tested end-to-end in this run.
- Live `https://mathgem.in` was not compared or deployed; no push was made.

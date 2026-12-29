# Visual QA Report — MathGem v399

Date: 2026-12-29
Test machine: cloud Linux container (Ubuntu 24.04, Node v24.22.1, 4 GB RAM, no GPU). Browser: Playwright 1.49.1 Chromium (headless), software WebGL via SwiftShader. Fonts and Chromium system libraries had to be installed into `/tmp/pwlibs` for this container; this is a test-environment workaround, not an app requirement.

## Summary

- Automated browser QA: **27 checks, 27 passed, 0 failed** (`qa/visual_qa_results.json`).
- Screenshots saved: 14 PNG files in `qa/screenshots/`.
- Scientific engine tests: 16/16 passed (`node --test tests/science.test.mjs`).
- All reviewed flows produced **0 page errors and 0 console errors** (the intentional blocked `three.min.js` request in the fallback test is filtered and explained below).
- **Not verified here:** real phones, real GPU performance, Firefox, Safari, fullscreen API, WebM recording, external AI tutor service, GoDaddy deployment.

## What was checked (and what the screenshots show)

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Home desktop: hero stage visible and sized (792×818 at 1440×900) | Pass | `01-home-desktop.png` |
| 2 | Home desktop: Three.js hero running (grid → parabola sequence), no console errors | Pass | `01-home-desktop.png` |
| 3 | Hero interactive sliders change the live experiment (speed 40 m/s → R = 86.0 m, mode changes to interactive) | Pass | `02-home-interactive.png` |
| 4 | Hero fallback: blocking `vendor/three.min.js` leaves a working 2D canvas trajectory with its own "2D FALLBACK · LIVE TRAJECTORY" badge | Pass | `03-home-fallback.png` |
| 5 | Lab Real World: Three.js renderer, cricket ground, stumps, ball, labels, finite R/T/H | Pass | `04-lab-real-world.png` |
| 6 | Lab 2D Analytical: canvas graph active, 3D HTML labels hidden, graph title/legend no longer overlap | Pass | `05-lab-2d-analytical.png` |
| 7 | Lab 3D Conceptual: Three.js scene active | Pass | `06-lab-3d-conceptual.png` |
| 8 | Compare mode + angle change updates A and B with different ranges | Pass | `07-lab-compare.png` |
| 9 | Engine spot checks in browser: ideal 45° range 40.7747 m, free fall 19.62 m, pendulum 2.00607 s | Pass | `qa/visual_qa_results.json` |
| 10 | Camera presets respond (side, overhead, follow, ground, orbit) | Pass | script |
| 11 | Share modal opens with compact URL (169 chars in sample) and QR SVG | Pass | `08-lab-share-qr.png` |
| 12 | Screenshot export downloads a PNG (`mathgem-projectile-*.png`) | Pass | download event |
| 13 | Reloading share URL restores angle 50°, Real World view and opens the lab | Pass | script |
| 14 | Workspace: LAUNCH INTERACTIVE LAB → Projectile motion; mode tabs open flagship lab | Pass | `09-workspace-projectile.png` |
| 15 | Tutor: local explanation button returns an engine-based projectile answer | Pass | script |
| 16 | Showcase: "THE BEST OF MATHGEM" has 9 cards, flagship badge, robot hidden | Pass | `10-showcase.png` |
| 17 | Showcase: Kepler Orbit card opens existing catalogue model (Kepler third law) and hides the flagship banner | Pass | `11-workspace-kepler.png` |
| 18 | Mobile 390×844 home: hero visible, no horizontal overflow, badge/caption do not overlap | Pass | `12-mobile-home.png` |
| 19 | Mobile lab: header height 87 px, stage height 439 px, no horizontal overflow, Play/Pause label works | Pass | `13-mobile-lab-2d.png`, `14-mobile-lab-real-world.png` |
| 20 | All flows: no page errors or console errors | Pass | `qa/visual_qa_results.json` |
| 21 | Mobile share modal and 3D view | Manually inspected in earlier run; layout fits | previous `/tmp/mobile_share.png` not committed |
| 22 | WebM recording | **Not tested** | button exists; codec support varies |
| 23 | Fullscreen toggle | **Not tested headlessly** | button exists |
| 24 | Guided 80-second tour | Entry exists; full timing not automatable in this run | not reviewed end-to-end |
| 25 | Workspace legacy models beyond Kepler | **Not reviewed** | 1 catalogue model opened for smoke check only |

## Defects found during this session and fixes

1. **Empty hero (2 causes).** Inline cleanup in `index-2.html` removed `#home .mk-portal-stage`; legacy R394 `cleanLanding()` also hid it with `display:none!important` and cleared `#vertexHero3D`. Fixed by preserving the stage/host and replacing the R394 style block; CSS specificity guard added.
2. **Showcase button wrapping in header.** Moved the ★ SHOWCASE launcher into the hero action row.
3. **2D Analytical view: overlapping title, legend, HUD pills, axis labels and leftover 3D HTML labels.** Fixed with layout constants, hiding HTML labels in 2D, moving the time tag into the plot, and a compact mobile layout.
4. **Mobile 2D: subtitle/legend collision.** Compact title/subtitle and hidden desktop legend on narrow canvases.
5. **Mobile hero: caption overlapped badge.** Fixed with a selector typo (`.mg-portal-stage` → `.mk-portal-stage`) in the mobile CSS.
6. **Mobile lab header took 3 rows and covered the stage.** Compact header: brand hidden, actions in a scrollable single row, close button pinned; stage height grew to 439 px at 390×844.
7. **Play button glyph rendered as a missing-glyph box on mobile.** Replaced icon-only label with text "Play"/"Pause".
8. **Share URLs were long and produced a dense QR.** Compact encoding omits default parameters and rounds numbers (sample URL 169 chars).
9. **Workspace flagship banner stayed visible after opening Kepler.** Banner/launch button now use `!important` display toggling and hide when the active model is not projectile.
10. **Robot overlapped the showcase overlay and lab.** Hidden via body classes `mgf-open` / `mgsc-open`.
11. **Hero fallback drew its own heading under the HTML caption and was clipped by the controls.** Removed duplicate heading, raised the plot, reserved bottom space for controls, and added the 2D fallback badge.
12. **Real World label pile-up in compare mode.** Added vertical offsets for A/B ball, apex and range labels; smaller distance post labels.

## Known limitations / unresolved visual issues

- Legacy catalogue models (4,355 records) were **not** visually reviewed. The Kepler third law model opened correctly in a smoke test, but its scientific correctness was not audited.
- Hero scenes for orbit, molecule and wave phases were seen only partially during the 5-second screenshots; the full 30-second story cycle was not frame-by-frame reviewed.
- Ball and label appearance in the Real World scene uses procedural Three.js geometry (no Blender GLB assets were generated).
- In 2D Analytical view on very narrow screens, vector labels (`vₓ`, `vᵧ`, `|v|`) can sit close to the ball marker; readable but tight.
- The "Live 3D · Drag to orbit" badge text is still used in the 3D hero; the fallback replaces it with "2D Fallback · Live Trajectory".
- WebGL was provided by SwiftShader software rendering; visual results on real GPUs may differ (shadows, antialiasing, bloom-like adaptive tiers).
- Live `https://mathgem.in` could not be compared because of the GoDaddy bot challenge.

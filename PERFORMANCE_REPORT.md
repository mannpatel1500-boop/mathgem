# Performance Report — MathGem v399

## Measurement environment (read this first)

All numbers below were measured on a cloud Linux container: 4 GB RAM, shared CPU, **no hardware GPU**. Chromium ran headless with SwiftShader software WebGL. These are **not** representative of student laptops, phones or Apple/Android GPUs. **No real-hardware performance test was conducted in this session.** Do not reuse these FPS numbers as hardware claims.

## Payload sizes (from files on disk)

| File | Bytes | Notes |
|---|---:|---|
| `index-2.html` | 209,772 | legacy application shell + inline scripts |
| `mathgem-models.js` | 5,263,218 | 4,380 embedded records + legacy engine patches (pre-existing) |
| `mathgem-science.js` | 41,195 | new pure calculation engine |
| `mathgem-vis3d.js` | 17,173 | new procedural 3D toolkit |
| `mathgem-projectile.js` | 76,447 | new flagship lab |
| `mathgem-hero.js` | 30,805 | new homepage hero + 2D fallback |
| `mathgem-showcase.js` | 6,813 | showcase overlay |
| `mathgem-upgrade.js` | 8,905 | tutor dock + local fallback |
| `mathgem-lab.css` | 23,732 | new styles |
| `vendor/three.min.js` | 669,884 | Three.js r160 (MIT) |
| `vendor/qrcode-generator.js` | 56,694 | MIT |
| **New code added in v399** | **≈ 931,648** (~910 KiB) | sum of the 7 new JS/CSS files + 2 vendor libs |
| `MODEL_INVENTORY.json` | 7,184,726 | developer/audit artifact, **not loaded by the website** |
| `qa/screenshots/*.png` | ≈ 7.8 MB (14 files) | QA evidence, **not loaded by the website** |

`mathgem-models.js` dominates startup and was already loaded before v399. This release did **not** split or lazy-load it; that remains an important optimisation task (expected largest win for mobile). The new hero/lab libraries are loaded on every page with `?v=399` cache-busting; they are small relative to the legacy bundle except the vendored Three.js library (670 KB).

## Browser measurements (desktop 1440×900, headless Chromium + SwiftShader, local `python3 -m http.server`, no compression)

| Metric | Measured value |
|---|---:|
| Wall time from navigation start to `load` event | 3,470 ms |
| `domContentLoadedEventEnd` | 2,990 ms |
| `loadEventEnd` | 3,465 ms |
| Resources loaded on home | 22 |
| Sum of `transferSize` | 6,997,894 B (~6.67 MiB) |
| Sum of `decodedBodySize` | 7,381,946 B (~7.04 MiB) |
| JS heap after 4 s idle (`performance.memory`) | 45 MB |
| Hero render loop rate (software WebGL) | ≈ 33 FPS (internal smoothed counter) |
| Lab visual quality auto-selected | `low` |
| Lab HUD FPS, Real World view (see `07-lab-compare.png` / earlier run) | 3 FPS (software WebGL) |
| Lab HUD FPS, 2D Analytical view (see `05-lab-2d-analytical.png`) | 21 FPS (software WebGL) |

Interpretation: on real GPU hardware the automatic quality manager can pick a higher tier; on software rendering it correctly drops to `low` (fewer shadows, lower pixel ratio) and still renders continuously. Load time is dominated by the 5.26 MB legacy bundle; no production compression was measured.

## Adaptive graphics and rendering behaviour (implemented)

- **Quality tiers**: LOW / MEDIUM / HIGH / ULTRA with automatic selection from measured frame time (hysteresis, DPR cap, shadow toggle, geometry detail). Users can override in the lab panel.
- **Pixel ratio**: capped by quality tier and device pixel ratio, updated on resize.
- **Pause off-screen**: hero pauses via `IntersectionObserver` (threshold 0.05) and on `visibilitychange`; lab pauses its loop when closed.
- **Scientific precision is independent of graphics quality**: `MathGemScience` uses fixed RK4 step (`dt = 1/240 s`) and fixed analytical formulas; the renderer only samples `stateAt(sim, t)`. A test verifies frame-rate independence of the projectile result.
- **Lazy work**: the flagship lab DOM/Three.js scene is built on first open, not on page load. The QR library is small; QR rendering happens only when Share is opened.
- **Memory**: screenshot export uses `preserveDrawingBuffer`; WebGL renderer is a singleton; closing the lab cancels the animation frame.

## Not yet measured / risks

- No real Android/iOS/Windows/macOS device testing; emulated viewport only.
- No Lighthouse/WebPageTest run, no CDN/gzip/Brotli transfer sizes.
- Frame times for HIGH and ULTRA tiers were not measured on a GPU.
- Legacy catalogue model rendering performance is unknown; the workspace initial load already includes the full 5.26 MB file.
- `tools/visual_qa.mjs` uses `FONTCONFIG_FILE`/`LD_LIBRARY_PATH` workarounds in this container only; they are not part of the website.

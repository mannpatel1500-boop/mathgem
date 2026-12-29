# Performance Report — MathGem v399.1 (Blender assets)

## Measurement environment (read this first)

All numbers below were measured on a cloud Linux container: shared CPU, **no hardware GPU**. Chromium ran headless with SwiftShader software WebGL. These are **not** representative of student laptops, phones or real GPUs. **No real-hardware performance test was conducted in this session.** Do not reuse these FPS numbers as hardware claims.

## Payload sizes (from files on disk)

| File / group | Bytes | Notes |
|---|---:|---|
| `index-2.html` | 209,937 | Legacy shell + inline scripts (scripts/styles cache-busted for this release). |
| `mathgem-models.js` | 5,263,218 | 4,380 embedded records (pre-existing). Still dominates startup. |
| `mathgem-science.js` | 41,195 | Pure calculation engine. |
| `mathgem-vis3d.js` | 18,999 | Procedural fallback toolkit + studio environment map. |
| `mathgem-assets.js` | 17,674 | Lazy GLB manager (new). |
| `mathgem-asset-viewer.js` | 17,663 | 3D Equipment Gallery (new). |
| `mathgem-assets.css` | 7,113 | Gallery styles (new). |
| `mathgem-projectile.js` | 79,417 | Flagship lab + GLB integration. |
| `mathgem-hero.js` | 34,250 | Hero + lazy GLB upgrade. |
| `mathgem-showcase.js` | 7,434 | Showcase (10 cards, incl. equipment). |
| `mathgem-lab.css` | 23,732 | Flagship styles. |
| `vendor/three.min.js` | 669,884 | Three.js r160 (MIT), loaded on the page. |
| `vendor/qrcode-generator.js` | 56,694 | MIT. |
| `vendor/gltf` loaders (GLTFLoader + DRACOLoader + BufferGeometryUtils) | 154,103 | **Lazy**: imported only at first GLB request. |
| `vendor/draco` decoder (wasm + JS fallback + wrapper) | 763,341 | **Lazy**: only when a Draco-compressed GLB is decoded. The wasm path is preferred. |
| `assets/blender` — 32 Draco GLB files + manifest | 2,334,060 | **Lazy**. LOD0 only: 1,345,892 B (1.31 MB). |
| `blender/textures` — 18 source JPEGs | 959 KB on disk | Build sources; same images are embedded in the GLBs. Not loaded by the site. |
| `qa/screenshots/*.png` | QA evidence only | Not loaded by the website. |

### What loads, and when

1. **Initial parse:** no Blender manifest, GLB, loader addon or Draco decoder is requested. The page loads the existing app plus the small asset manager. QA verifies this (`early requests=0`).
2. **Hero (after first paint, ~950 ms timer):** manifest + first GLBs. On a 4-core-or-fewer device the hero uses LOD1: ball 229,656 B + stumps 96,188 B + H₂O 17,384 B + satellite 230,268 B = **573,496 B**, plus ~24 KB manifest and one-time loader/decoder (~354 KB) = **≈0.95 MB** after first paint. A device with more cores uses LOD0 (604,736 B for the same four) plus the same one-time loader cost.
3. **Projectile lab:** assets load only after the first 3D/Real-World open. Ball A/B share one template (two clones); stumps share one template; add pitch. Unique network at high quality: 243,632 + 100,140 + 142,784 = **486,556 B** (plus the loader only if the hero did not already load it). Medium quality uses LOD1 bytes instead. Low quality uses the procedural meshes and fetches nothing.
4. **3D Equipment Gallery:** manifest + the selected GLB only (3 KB to 234 KB). Other assets load as the user selects them. All 19 GLBs (LOD0) decode correctly if every card is opened.
5. **Fallback:** if a GLB is missing, a request fails or WebGL is unavailable, the page keeps the existing procedural meshes or draws a labelled schematic and never blocks the lab.

## Browser measurements (desktop 1440×900, headless Chromium + SwiftShader, local `python3 -m http.server`, no compression)

| Metric | Measured value |
|---|---:|
| Blender requests during initial parse | 0 |
| Hero kit ready after first paint (2-core headless, LOD1) | ≈4.1 s after asset timer starts |
| Hero first interactive frame | present before the hero kit finishes (procedural ball is visible immediately) |
| Lab kit ready after first Real World open (high/LOD0) | ≈2–4 s in software WebGL |
| Gallery first selected GLB ready | ≈1–3 s |
| Gallery frame rate (software WebGL, hero paused by overlay) | ≈1–2 FPS |
| Lab frame rate, Real World (software WebGL) | ≈2 FPS |
| Lab frame rate, 2D Analytical | ≈20 FPS |
| All 19 GLBs decode sequentially | all pass; individual decode 34–315 ms in the test browser after the loader is warm |

The lab's adaptive quality manager drops from `medium` to `low` under sustained software rendering (below 26 FPS) and the HUD reports it. The GLBs stay usable; new requests would fall back only if quality is set to Low before the first 3D open.

## Adaptive graphics and rendering behaviour

- **Quality tiers**: LOW / MEDIUM / HIGH / ULTRA. Auto selection now uses `low` only for 1 core (or explicit user choice); 2 cores and mobile get `medium`, higher devices get `high`. Measured frame time can still step a tier down.
- **LOD choice**: hero uses LOD1 on ≤4 cores or medium quality, LOD0 otherwise. Lab uses LOD0 at high/ultra, LOD1 at medium, and procedural fallback at low.
- **Hero pause**: when the lab or gallery overlay is open, the hero render loop pauses, saving GPU/battery and making the overlay smoother.
- **Pixel ratio and shadows** remain capped by quality tier; the scientific result is independent of rendering quality.
- **Lazy work**: lab DOM/Three.js scene and lab assets are created on first open. Gallery renderer is created on first open. Loader addons and Draco decoder are dynamically imported only at first GLB request.

## Not yet measured / risks

- No real Android/iOS/Windows/macOS device testing; emulated viewport only.
- No Lighthouse/WebPageTest run, no CDN/gzip/Brotli transfer sizes.
- Gallery FPS in this container is software-rendered and not representative.
- Legacy catalogue model rendering performance is unknown; the workspace still includes the full 5.26 MB file on startup.
- `tools/visual_qa.mjs` uses `FONTCONFIG_FILE`/`LD_LIBRARY_PATH` workarounds in this container only; they are not part of the website.

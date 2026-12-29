# Asset and Library Licences — MathGem v399

## New libraries vendored in this release

| Asset | Version | Licence | Copyright / attribution | Source |
|---|---|---|---|---|
| `vendor/three.min.js` | r160 (global UMD build; logs a deprecation warning from Three.js) | MIT | Copyright © 2010–2023 Three.js Authors, SPDX-License-Identifier: MIT | threejs.org (official npm package `three@0.160.0`, `build/three.min.js`) |
| `vendor/qrcode-generator.js` | 1.x (Kazuhiko Arase) | MIT | Copyright © 2009 Kazuhiko Arase; "QR Code" is a registered trademark of DENSO WAVE INCORPORATED | https://github.com/kazuhikoarase/qrcode-generator |

Both licence headers are preserved inside the vendored files. Both are MIT and compatible with MathGem's MIT licence. They are loaded locally; no third-party network request is needed for Three.js or QR generation.

## Original assets created for v399 (MIT, same as MathGem)

- `mathgem-science.js` — original physics/mathematics engine.
- `mathgem-vis3d.js` — original procedural Three.js toolkit: textures are generated at runtime with seeded noise and canvas drawing (cricket leather/seam, grass, cricket pitch, Earth map, ball normal detail, stars). No external image files, HDRIs or model files are loaded.
- `mathgem-projectile.js` — original flagship lab and procedural cricket ground/ball/stumps geometry.
- `mathgem-hero.js`, `mathgem-showcase.js`, `mathgem-upgrade.js`, `mathgem-lab.css` — original UI code and styles.
- `blender/generate_assets.py` — original Blender Python generation script (unexecuted in this environment; generates original meshes/materials, no third-party models).
- `tests/science.test.mjs`, `tools/build_inventory.py`, `tools/visual_qa.mjs`, `qa/screenshots/*.png`, `MODEL_INVENTORY.json`, documentation — original project artifacts.

No generative-AI images, stock photos, music or third-party 3D models were added.

## Existing third-party/external resources already used by `index-2.html`

These were present before v399 and were not changed:

| Resource | Licence / terms | Loading |
|---|---|---|
| KaTeX 0.16.11 JS/CSS/auto-render (cdn.jsdelivr.net) | MIT (KaTeX Authors) | CDN `<script>` / `<link>` |
| Google Tag Manager / Google Analytics (`googletagmanager.com`) | Google terms | external script already present |
| Google AdSense (`pagead2.googlesyndication.com`) | Google terms | external script already present |
| CodeHype badge SVG (`codehype.ai`) | Third-party badge — see its site | remote image already present |
| MathJax-compatible / inline formulas | original | inline |
| Legacy `mathgem-models.js` content and embedded model data | MIT (MathGem, Mann Patel) | local file; some textures/patterns drawn procedurally in canvas. No external model assets were found in the audit |

If you deploy the site, review the Google/CodeHype badges and the external AI tutor service against your own privacy/terms requirements. The external AI tutor service credentials/endpoints were not modified or exposed by v399.

## Fonts

- UI and canvas text use system font stacks (`system-ui`, `ui-monospace`, `DejaVu Sans` in the test container). No web fonts are bundled by v399. The test containers' DejaVu fonts were used only for screenshots and are not shipped.

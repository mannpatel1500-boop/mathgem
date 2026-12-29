# Deployment Guide — MathGem v399 (static hosting, e.g. GoDaddy)

**Status: not deployed.** No push, merge, or GoDaddy upload was performed. This guide describes a safe manual deployment after approval.

## 1. What gets uploaded

The site is fully static; no build step, no server code, no database and no paid API are required for v399 features.

Upload these files/folders to the web root (same directory as the existing `index-2.html`):

```
index.html                 (new: redirects to index-2.html, preserves ?query and #hash)
index-2.html               (modified: v399 styles/scripts and hero stage kept)
mathgem-models.js          (modified: legacy R394 landing hide neutralised; ?v=399)
mathgem-science.js         (new)
mathgem-vis3d.js           (new)
mathgem-projectile.js      (new)
mathgem-hero.js            (new)
mathgem-showcase.js        (new)
mathgem-upgrade.js         (new)
mathgem-lab.css            (new)
vendor/three.min.js        (new, MIT)
vendor/qrcode-generator.js (new, MIT)
README.md, LICENSE         (documentation/licence)
```

Optional (documentation only, not loaded by the website):
`MATHGEM_PROGRESS.md`, `MODEL_INVENTORY.json`, `SCIENTIFIC_VALIDATION.md`, `VISUAL_QA_REPORT.md`, `PERFORMANCE_REPORT.md`, `ASSET_LICENSES.md`, `DEPLOYMENT_GUIDE.md`, `blender/`, `tools/`, `tests/`, `qa/`, `package.json`.

Do **not** upload `node_modules/`, `__pycache__/`, `_audit_tmp.cjs`, `_t_*.html`, `.git/`.

## 2. Before upload (local verification)

```bash
# 1) Science reference tests (16 tests)
node --test tests/science.test.mjs

# 2) Optional: rebuild the inventory after data changes
python3 tools/build_inventory.py

# 3) Optional browser QA (needs Playwright + Chromium; see notes below)
npm ci
npx playwright install chromium
node tools/visual_qa.mjs
```

Preview locally with any static server so `vendor/` and relative scripts load over HTTP:

```bash
python3 -m http.server 8000
# open http://localhost:8000/index.html  (redirects to index-2.html)
```

On minimal Linux containers the QA browser may need system libraries/fonts; in our test environment we used `FONTCONFIG_FILE` and `LD_LIBRARY_PATH` pointing to libraries in `/tmp/pwlibs`. That workaround is unrelated to the website itself.

## 3. GoDaddy static hosting steps (after approval)

1. Back up the current deployed files (download a copy of the web root or use GoDaddy's file backup).
2. Upload the production files listed in section 1 to the same directory as the existing site. Keep the existing file names/routing/SEO/footer intact.
3. Keep `index.html` as a tiny redirect to `index-2.html` **only if** the existing deployment has no separate home page at `index.html`. If GoDaddy already serves a different `index.html`, do not overwrite it; instead point visitors to `index-2.html` as before.
4. Cache busting: the modified `mathgem-models.js` is referenced as `?v=399`, and all new files use `?v=399`. If you change any new file later, increment that query string in `index-2.html`.
5. Keep `.js`, `.css` served as UTF-8. The new scripts are classic `<script>` tags (no ES modules), so they work on plain static hosting and older browsers.
6. Verify in a private/incognito window:
   - `https://mathgem.in/` or `/index-2.html` shows the headline `DON'T JUST SOLVE IT. ENTER IT.` and the live 3D hero on the right (or the 2D fallback if WebGL/Three.js fails).
   - `★ SHOWCASE` opens "THE BEST OF MATHGEM".
   - `LAUNCH INTERACTIVE LAB` → Projectile motion → click 2D / 3D / Real World opens the flagship lab.
   - Share / QR opens, copy URL, open in a new tab restores the experiment.
   - Screenshot export downloads a PNG.
   - On a phone: hero and lab fit without horizontal scroll.

## 4. Rollback

- Git rollback: before this work a recoverable checkpoint was created (tag `checkpoint-before-upgrade`, branch `checkpoint/before-upgrade`, commit `fa2e1a1`). The pre-v399 repository can be restored from that tag/branch.
- Hosting rollback: restore the backed-up files from step 1 of section 3. v399 does not change the storage format of saved progress (localStorage keys of the legacy app are untouched); the new code uses its own keys under `MathGemUpgrade` and the `#mgprojectile=` URL hash.

## 5. Optional production build / subdirectory notes

- No build system is required. If you later add one, produce a static output directory containing the same file set and keep the paths relative (all new scripts use relative paths such as `vendor/three.min.js`).
- `MODEL_INVENTORY.json` (~7 MB) and `qa/screenshots` (~7.8 MB) are development artifacts. Exclude them from production upload to reduce storage/backup size.

## 6. Known deployment caveats

- Live `https://mathgem.in` returned a GoDaddy "One moment, please..." bot challenge during this session; deployment compatibility could not be tested against the live host.
- The external AI tutor service, Google Tag Manager and AdSense scripts already in `index-2.html` were not modified. Check consent/privacy requirements for your jurisdiction.
- Three.js r160 UMD build prints a deprecation warning in the console; it still works and is vendored locally. Migrating to an ES-module build is a future task.
- Blender assets are not part of this release (script not executed). No `assets/blender/*.glb` files are required by the current site.

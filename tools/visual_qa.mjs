#!/usr/bin/env node
/**
 * MathGem browser QA (v399)
 * Requires: npm i -D playwright && npx playwright install chromium
 * Run: node tools/visual_qa.mjs
 * Writes: qa/visual_qa_results.json and qa/screenshots/*.png
 *
 * On minimal Linux containers Chromium may need fonts and system libraries:
 *   FONTCONFIG_FILE=... LD_LIBRARY_PATH=... node tools/visual_qa.mjs
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOTS = path.join(ROOT, 'qa', 'screenshots');
mkdirSync(SHOTS, { recursive: true });

const PORT = process.env.QA_PORT ? Number(process.env.QA_PORT) : 8125;
let BASE = process.env.QA_URL || `http://localhost:${PORT}/index-2.html`;
let server = null;

async function ensureServer() {
  if (process.env.QA_URL) return;
  server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 900));
  if (!existsSync(path.join(ROOT, 'index-2.html'))) throw new Error('index-2.html missing');
}

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass: !!pass, detail: detail === undefined ? null : detail });
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + String(detail).slice(0, 180) : ''));
}

const browser = await chromium.launch({
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});

async function desktopPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + String(e).slice(0, 220)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 220)); });
  if (opts.blockThree) await page.route('**/vendor/three.min.js*', r => r.abort());
  await page.goto(BASE, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(opts.wait || 4000);
  return { ctx, page, errors };
}

try {
  await ensureServer();

  /* ---------- 1. Desktop home + hero ---------- */
  {
    const { ctx, page, errors } = await desktopPage();
    await page.screenshot({ path: path.join(SHOTS, '01-home-desktop.png') });
    const hero = await page.evaluate(() => {
      const h = window.MathGemHero && window.MathGemHero.state;
      const r = document.querySelector('.mk-portal-stage')?.getBoundingClientRect();
      return { visible: h?.visible, three: h?.three, clock: h?.clock, rect: r ? [r.x | 0, r.y | 0, r.width | 0, r.height | 0] : null };
    });
    check('home: hero stage is visible and sized', hero.rect && hero.rect[2] > 300 && hero.rect[3] > 300, JSON.stringify(hero.rect));
    check('home: Three.js hero is running', hero.three === true && hero.visible === true && hero.clock > 0, JSON.stringify(hero));
    check('home: no page/console errors', errors.length === 0, errors.join(' | '));
    // hero experiment interaction
    const interaction = await page.evaluate(() => {
      const s = document.getElementById('mgHeroSpeed'); s.value = 40; s.dispatchEvent(new Event('input', { bubbles: true }));
      return window.MathGemHero.state.speed;
    });
    await page.waitForTimeout(500);
    const range = await page.evaluate(() => ({ mode: window.MathGemHero.state.mode, text: document.getElementById('mgHeroRange').textContent, R: window.MathGemHero.state.sim.R }));
    check('home: hero slider changes live experiment', interaction === 40 && range.mode === 'interactive' && /R = /.test(range.text), JSON.stringify(range));
    await page.screenshot({ path: path.join(SHOTS, '02-home-interactive.png') });
    await ctx.close();
  }

  /* ---------- 2. Hero fallback without Three.js ---------- */
  {
    const { ctx, page, errors } = await desktopPage({ blockThree: true, wait: 3000 });
    const fb = await page.evaluate(() => ({ three: window.MathGemHero?.state?.three, visible: window.MathGemHero?.state?.visible, canvas: !!document.querySelector('#vertexHero3D canvas') }));
    const shot = path.join(SHOTS, '03-home-fallback.png');
    await page.screenshot({ path: shot });
    check('hero fallback: 2D canvas active when three.min.js is blocked', fb.three === false && fb.canvas === true && fb.visible === true, JSON.stringify(fb));
    const fbErrs = errors.filter(e => !/ERR_FAILED/.test(e));
    check('hero fallback: no unexpected page errors', fbErrs.length === 0, fbErrs.join(' | '));
    await ctx.close();
  }

  /* ---------- 3. Flagship lab desktop ---------- */
  {
    const { ctx, page, errors } = await desktopPage();
    await page.evaluate(() => window.MathGemProjectileLab.open('real'));
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(SHOTS, '04-lab-real-world.png') });

    const real = await page.evaluate(() => {
      const s = window.MathGemProjectileLab.state;
      return { open: s.open, view: s.view, renderer: !!document.querySelector('#mgf3d'), R: s.simA.R, T: s.simA.T, H: s.simA.H, q: s.quality?.current, fps: s.fps };
    });
    const finite = [real.R, real.T, real.H].every(Number.isFinite) && real.R > 0 && real.T > 0 && real.H > 0;
    check('lab: Real World opens with Three.js renderer and finite simulation', real.open && real.view === 'real' && real.renderer && finite, JSON.stringify(real));

    await page.click('[data-view="2d"]'); await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(SHOTS, '05-lab-2d-analytical.png') });
    const d2 = await page.evaluate(() => ({
      view: window.MathGemProjectileLab.state.view,
      visibleLabels: [...document.querySelectorAll('.mgf-label')].filter(e => getComputedStyle(e).display !== 'none').length
    }));
    check('lab: 2D Analytical canvas view active and HTML 3D labels hidden', d2.view === '2d' && d2.visibleLabels === 0, JSON.stringify(d2));

    await page.click('[data-view="3d"]'); await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(SHOTS, '06-lab-3d-conceptual.png') });
    check('lab: 3D Conceptual view active', await page.evaluate(() => window.MathGemProjectileLab.state.view === '3d'));

    await page.click('[data-view="real"]'); await page.waitForTimeout(700);
    await page.check('#mgfCompare'); await page.waitForTimeout(500);
    const before = await page.evaluate(() => window.MathGemProjectileLab.state.simA.R);
    await page.evaluate(() => { const s = document.getElementById('mgf_angle'); s.value = 50; s.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForTimeout(700);
    const after = await page.evaluate(() => { const s = window.MathGemProjectileLab.state; return { R: s.simA.R, RB: s.simB.R, angle: s.paramsA.angle, compare: s.compare, nLabels: Object.keys(s.labels || {}).length }; });
    check('lab: changing angle updates both deliveries and range', after.angle === 50 && after.compare === true && Math.abs(after.R - before) > 0.5 && after.R !== after.RB, JSON.stringify({ before, after }));
    await page.screenshot({ path: path.join(SHOTS, '07-lab-compare.png') });

    // independent analytical check through the shared engine in the browser
    const ref = await page.evaluate(() => {
      const S = window.MathGemScience;
      const res = S.projectile.simulate({ speed: 20, angle: 45, height: 0, gravity: 9.81, physics: 'ideal' });
      return { R: res.R, T: res.T, H: res.H, fall: { distance: S.freeFall.distance(2, 9.81) }, pend: S.pendulum.smallAnglePeriod(1, 9.81) };
    });
    check('engine: reference 45° range ≈ 40.7747 m', Math.abs(ref.R - 40.7747) < 0.001, ref.R);
    check('engine: free fall from rest 2 s = 19.62 m', Math.abs(ref.fall.distance - 19.62) < 1e-9, ref.fall.distance);
    check('engine: 1 m pendulum small-angle period ≈ 2.006 s', Math.abs(ref.pend - 2.006067) < 0.001, ref.pend);

    // camera presets
    for (const cam of ['side', 'overhead', 'follow', 'ground', 'orbit']) { await page.click(`[data-cam="${cam}"]`); await page.waitForTimeout(250); }
    const cam = await page.evaluate(() => window.MathGemProjectileLab.state.cam);
    check('lab: camera presets respond', cam === 'orbit', cam);

    // share + QR
    await page.click('#mgfShare'); await page.waitForTimeout(400);
    const share = await page.evaluate(() => ({ open: !document.getElementById('mgfModal').hidden, url: document.getElementById('mgfShareUrl').value, qr: !!document.querySelector('#mgfQr svg, #mgfQr img, #mgfQr canvas') }));
    check('share: modal opens with compact URL and QR code', share.open && share.url.length < 400 && share.qr, { len: share.url.length, qr: share.qr });
    await page.screenshot({ path: path.join(SHOTS, '08-lab-share-qr.png') });
    await page.click('#mgfModalClose');

    // screenshot download
    const dlp = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
    await page.click('#mgfShot');
    const dl = await dlp;
    check('export: screenshot export downloads a PNG', !!dl && /\.png$/i.test(dl.suggestedFilename()), dl ? dl.suggestedFilename() : 'no download');

    // share restore
    await page.goto(share.url, { waitUntil: 'load' });
    await page.waitForTimeout(3500);
    const restored = await page.evaluate(() => { const s = window.MathGemProjectileLab?.state; return s ? { open: s.open, angle: s.paramsA.angle, view: s.view } : null; });
    check('share: reloading a shared URL restores experiment parameters', restored && restored.open && restored.angle === 50 && restored.view === 'real', JSON.stringify(restored));

    check('lab: no page/console errors during desktop flow', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  /* ---------- 4. Workspace integration + showcase + tutor ---------- */
  {
    const { ctx, page, errors } = await desktopPage();
    await page.click('text=LAUNCH INTERACTIVE LAB'); await page.waitForTimeout(2000);
    const ws = await page.evaluate(() => ({ title: document.getElementById('title')?.textContent, banner: !!document.querySelector('.mgf-banner') }));
    await page.screenshot({ path: path.join(SHOTS, '09-workspace-projectile.png') });
    const btn = await page.$('.mode[data-mode="3d"]');
    if (btn) { await btn.click(); await page.waitForTimeout(900); }
    const opened = await page.evaluate(() => window.MathGemProjectileLab.state.open);
    check('workspace: Projectile mode tabs open the flagship lab', ws.title === 'Projectile motion' && opened === true, JSON.stringify(ws));
    await page.evaluate(() => window.MathGemProjectileLab.close()); await page.waitForTimeout(400);

    const tutor = await page.evaluate(() => {
      const l = document.getElementById('mgLocalHelp'); if (l) l.click();
      const msgs = [...document.querySelectorAll('#messages .msg')];
      return { localBtn: !!l, last: msgs.length ? msgs[msgs.length - 1].textContent.slice(0, 160) : '' };
    });
    check('tutor: local explanation button returns engine-based answer', tutor.localBtn && /Projectile motion|Local MathGem tutor/i.test(tutor.last), { localBtn: tutor.localBtn, last: tutor.last });

    await page.evaluate(() => window.MathGemShowcase.open()); await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOTS, '10-showcase.png') });
    const cards = await page.evaluate(() => ({ cards: document.querySelectorAll('.mgsc-card').length, flagship: !!document.querySelector('.mgsc-card .flagship'), robotHidden: getComputedStyle(document.getElementById('mg3dBotStage') || document.body).display === 'none' }));
    check('showcase: THE BEST OF MATHGEM has 10 curated cards (incl. 3D Equipment) and hides the robot', cards.cards === 10 && cards.flagship && cards.robotHidden, JSON.stringify(cards));
    await page.click('[data-open="1"]'); await page.waitForTimeout(2200);
    const kepler = await page.evaluate(() => { const ban = document.getElementById('mgfBanner'); return { title: document.getElementById('title')?.textContent, overlayOpen: document.getElementById('mgShowcase')?.classList.contains('open'), bannerHidden: !ban || getComputedStyle(ban).display === 'none' }; });
    await page.screenshot({ path: path.join(SHOTS, '11-workspace-kepler.png') });
    check('showcase: Kepler card opens existing catalogue model and hides flagship banner', /kepler/i.test(kepler.title || '') && !kepler.overlayOpen && kepler.bannerHidden === true, JSON.stringify(kepler));
    check('workspace: no page/console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  /* ---------- 5. Blender realistic PBR assets (GLB, lazy load, fallback) ---------- */
  {
    let manifest = null;
    try { manifest = JSON.parse(readFileSync(path.join(ROOT, 'assets', 'blender', 'manifest.json'), 'utf8')); } catch (e) { manifest = null; }
    const blobs = manifest ? manifest.assets : [];
    const missing = blobs.filter(a => ![a.lod0, a.lod1].filter(Boolean).every(f => existsSync(path.join(ROOT, 'assets', 'blender', f))));
    const totalBytes = blobs.reduce((s, a) => s + (a.bytes || 0), 0);
    const lod0Bytes = blobs.reduce((s, a) => s + (a.lod0_bytes || 0), 0);
    const lic = blobs.length > 0 && blobs.every(a => /MathGem/i.test(a.license || ''));
    check('blender assets: 19 GLBs with manifest, LODs and MathGem licence', blobs.length === 19 && missing.length === 0 && lic, 'count=' + blobs.length + ' missing=' + missing.length + ' licence=' + lic);
    check('blender assets: total asset weight is lean (< 3 MB with LODs, LOD0 < 1.5 MB)', totalBytes > 0 && totalBytes < 3 * 1024 * 1024 && lod0Bytes < 1.5 * 1024 * 1024, 'total=' + (totalBytes / 1024).toFixed(0) + ' KB, LOD0=' + (lod0Bytes / 1024).toFixed(0) + ' KB');
    check('blender assets: every GLB uses Draco mesh compression', blobs.length === 19 && blobs.every(a => /draco/i.test(a.compression || '')), blobs[0] && blobs[0].compression);
  }
  /* 5a. Hero: lazy GLB upgrade of ball, stumps, H2O molecule and satellite */
  {
    const { ctx, page, errors } = await desktopPage({ wait: 60 });
    const early = await page.evaluate(() => performance.getEntriesByType('resource').filter(r => /assets\/blender\//.test(r.name)).length);
    await page.waitForFunction(() => { const h = window.MathGemHero && MathGemHero.state; return h && h.assets && h.assets.state && h.assets.state !== 'loading'; }, null, { timeout: 30000 }).catch(() => { });
    const hero = await page.evaluate(() => {
      const h = MathGemHero.state;
      return { state: h.assets, three: h.three, loaded: window.MathGemAssets ? MathGemAssets.status().loadedTemplates : [], btn: !!document.getElementById('mgHeroAssets') };
    });
    check('blender hero: GLBs are lazy-loaded (no Blender request during initial parse)', early === 0, 'early requests=' + early);
    check('blender hero: cricket ball, stumps, H2O and satellite load via GLTFLoader', hero.three === true && hero.state && hero.state.state === 'ready' && ['cricket_ball', 'cricket_stumps', 'h2o_molecule', 'satellite'].every(id => hero.state.loaded.indexOf(id) >= 0), JSON.stringify(hero.state));
    await page.evaluate(() => { const b = document.getElementById('mgHeroLaunch'); if (b) b.click(); window.scrollTo(0, 0); });
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(SHOTS, '15-blender-hero.png') });
    check('blender hero: no page/console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  /* 5b. Projectile lab: lazy GLB ball A/B, stumps and pitch at high quality */
  {
    const { ctx, page, errors } = await desktopPage({ wait: 250 });
    await page.evaluate(() => localStorage.setItem('mathgem.quality399', 'high'));
    const pre = await page.evaluate(() => performance.getEntriesByType('resource').filter(r => /cricket_pitch/.test(r.name)).length);
    await page.evaluate(() => window.MathGemProjectileLab.open('real'));
    await page.waitForFunction(() => { const a = MathGemProjectileLab.assets(); return a.state && a.state !== 'loading' && a.state !== 'idle'; }, null, { timeout: 30000 }).catch(() => { });
    const lab = await page.evaluate(() => {
      const L = MathGemProjectileLab; L.state.playing = false; L.state.time = 0.95; L.setCamera('follow');
      return { assets: L.assets(), q: L.state.quality.current, view: L.state.view, loaded: MathGemAssets.status().loadedTemplates };
    });
    check('blender lab: lab GLBs load lazily on first 3D open (pitch not fetched before)', pre === 0 && lab.loaded.some(x => /cricket_pitch/.test(x)), JSON.stringify({ pre, loaded: lab.loaded }));
    check('blender lab: ball, stumps and pitch GLBs ready at LOD0/high with no failures', lab.assets.state === 'ready' && lab.assets.lod === 'lod0' && lab.assets.loaded.length === 5 && lab.assets.failed.length === 0, JSON.stringify(lab.assets));
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SHOTS, '16-blender-lab.png') });
    const errs = errors.filter(e => !/Failed to load resource/.test(e));
    check('blender lab: no page/console errors', errs.length === 0, errs.join(' | '));
    await page.evaluate(() => localStorage.removeItem('mathgem.quality399'));
    await ctx.close();
  }
  /* 5c. Catalogue 3D Equipment gallery: GLBs, all-19 decode, LOD toggle */
  {
    const { ctx, page, errors } = await desktopPage({ wait: 250 });
    const entry = await page.evaluate(() => ({ btn: !!document.getElementById('mgavLaunch'), viewer: !!window.MathGemAssetViewer }));
    await page.evaluate(() => window.MathGemAssetViewer.open('cricket_ball'));
    await page.waitForFunction(() => { const e = document.getElementById('mgav'); return e && e.dataset.asset === 'cricket_ball' && e.dataset.source === 'glb'; }, null, { timeout: 30000 }).catch(() => { });
    const g1 = await page.evaluate(() => ({ st: MathGemAssetViewer.status(), src: document.getElementById('mgav').dataset.source, items: document.querySelectorAll('.mgav-item').length }));
    check('catalogue: 3D Equipment button opens gallery with all 19 manifest assets', entry.btn && entry.viewer && g1.items === 19, JSON.stringify(g1));
    check('catalogue: gallery loads the cricket ball GLB through GLTFLoader + Draco', g1.src === 'glb' && g1.st.source === 'glb' && g1.st.loadedIds.indexOf('cricket_ball') >= 0, JSON.stringify(g1.st));
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOTS, '17-blender-gallery-ball.png') });
    for (const pair of [['lab_beaker', '18-blender-gallery-beaker.png'], ['satellite', '19-blender-gallery-satellite.png'], ['telescope', '20-blender-gallery-telescope.png']]) {
      const id = pair[0];
      await page.evaluate((id) => { const e = document.getElementById('mgav'); e.dataset.asset = ''; e.dataset.source = ''; MathGemAssetViewer.select(id); }, id);
      await page.waitForFunction((id) => { const e = document.getElementById('mgav'); return e && e.dataset.asset === id && e.dataset.source === 'glb'; }, id, { timeout: 30000 }).catch(() => { });
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(SHOTS, pair[1]) });
    }
    const g2 = await page.evaluate(() => MathGemAssetViewer.status());
    check('catalogue: gallery loaded beaker, satellite and telescope GLBs', ['lab_beaker', 'satellite', 'telescope'].every(id => g2.loadedIds.indexOf(id) >= 0), JSON.stringify(g2.loadedIds));
    await page.evaluate(() => MathGemAssetViewer.close());
    const all = await page.evaluate(async () => {
      const m = await MathGemAssets.manifest(); const out = [];
      for (const a of m.assets) {
        try { const g = await MathGemAssets.load(a.id, { lod: 'high' }); let meshes = 0; g.traverse(o => { if (o.isMesh) meshes++; }); out.push({ id: a.id, ok: meshes > 0 }); }
        catch (e) { out.push({ id: a.id, ok: false, err: String(e && e.message || e) }); }
      }
      return out;
    });
    const bad = all.filter(r => !r.ok);
    check('blender: all 19 GLBs decode in Chromium via GLTFLoader + Draco', all.length === 19 && bad.length === 0, bad.length ? JSON.stringify(bad) : 'all 19 decoded');
    await page.evaluate(() => { const e = document.getElementById('mgav'); e.dataset.asset = 'cricket_stumps'; e.dataset.source = ''; MathGemAssetViewer.select('cricket_stumps'); });
    await page.waitForFunction(() => { const e = document.getElementById('mgav'); return e.dataset.asset === 'cricket_stumps' && e.dataset.source === 'glb'; }, null, { timeout: 20000 }).catch(() => { });
    await page.evaluate(() => { document.getElementById('mgav').dataset.source = ''; document.getElementById('mgavLod').click(); });
    await page.waitForFunction(() => { const e = document.getElementById('mgav'); return e.dataset.source === 'glb' && /LOD1/.test(document.getElementById('mgavSource').textContent); }, null, { timeout: 20000 }).catch(() => { });
    const lodSt = await page.evaluate(() => ({ lod: MathGemAssetViewer.status().lod, pill: document.getElementById('mgavSource').textContent }));
    check('catalogue: LOD toggle switches the preview to LOD1', lodSt.lod === 'low' && /LOD1/.test(lodSt.pill), JSON.stringify(lodSt));
    check('catalogue: no page/console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  /* 5d. Graceful fallback: blocked GLB in gallery + lab, and Low quality mode */
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + String(e).slice(0, 200)));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
    await page.route('**/assets/blender/pulley.lod0.glb', r => r.abort());
    await page.route('**/assets/blender/cricket_pitch.lod0.glb', r => r.abort());
    await page.goto(BASE, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(500);
    await page.evaluate(() => window.MathGemAssetViewer.open('pulley'));
    await page.waitForFunction(() => { const e = document.getElementById('mgav'); return e && e.dataset.asset === 'pulley' && e.dataset.source === 'fallback'; }, null, { timeout: 25000 }).catch(() => { });
    const fb = await page.evaluate(() => ({ src: document.getElementById('mgav').dataset.source, msg: document.getElementById('mgavMsg').textContent }));
    check('fallback: missing GLB shows a procedural schematic with a clear message', fb.src === 'fallback' && /schematic fallback/i.test(fb.msg), JSON.stringify(fb));
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOTS, '21-blender-gallery-fallback.png') });
    await page.evaluate(() => { MathGemAssetViewer.close(); localStorage.setItem('mathgem.quality399', 'high'); MathGemProjectileLab.open('real'); });
    await page.waitForFunction(() => { const a = MathGemProjectileLab.assets(); return a.state && a.state !== 'loading' && a.state !== 'idle'; }, null, { timeout: 30000 }).catch(() => { });
    const labFb = await page.evaluate(() => MathGemProjectileLab.assets());
    check('fallback: lab keeps procedural pitch while ball/stumps GLBs load (partial)', labFb.state === 'partial' && labFb.failed.length === 1 && labFb.loaded.length === 4, JSON.stringify(labFb));
    const errs = errors.filter(e => !/ERR_FAILED|Failed to load resource/.test(e));
    check('fallback: no unexpected page errors when a GLB is blocked', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await desktopPage({ wait: 200 });
    await page.evaluate(() => { localStorage.setItem('mathgem.quality399', 'low'); window.MathGemProjectileLab.open('real'); });
    await page.waitForTimeout(1500);
    const low = await page.evaluate(() => ({ a: MathGemProjectileLab.assets(), q: MathGemProjectileLab.state.quality.current, pitch: performance.getEntriesByType('resource').filter(r => /cricket_pitch/.test(r.name)).length }));
    check('fallback: Low graphics quality keeps procedural lab meshes (no lab GLB fetch)', low.q === 'low' && low.a.state === 'fallback' && low.a.lod === null && low.pitch === 0, JSON.stringify(low));
    await page.evaluate(() => localStorage.removeItem('mathgem.quality399'));
    await ctx.close();
  }

  /* ---------- 6. Mobile 390x844 ---------- */
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    await page.goto(BASE, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(4200);
    await page.screenshot({ path: path.join(SHOTS, '12-mobile-home.png') });
    const home = await page.evaluate(() => {
      const hero = window.MathGemHero?.state || {};
      const tag = document.querySelector('.mg-hero-tag')?.getBoundingClientRect();
      const note = document.querySelector('.mg-hero-note')?.getBoundingClientRect();
      let overlap = false;
      if (tag && note) overlap = !(tag.right <= note.left || tag.left >= note.right || tag.bottom <= note.top || tag.top >= note.bottom);
      return { visible: hero.visible, scrollW: document.documentElement.scrollWidth, tagNoteOverlap: overlap };
    });
    check('mobile home: hero visible, no horizontal overflow', home.visible === true && home.scrollW <= 390, JSON.stringify(home));
    check('mobile home: hero badge and caption do not overlap', home.tagNoteOverlap === false, 'overlap=' + home.tagNoteOverlap);

    await page.evaluate(() => window.MathGemProjectileLab.open('2d')); await page.waitForTimeout(1300);
    await page.screenshot({ path: path.join(SHOTS, '13-mobile-lab-2d.png') });
    await page.click('[data-view="real"]'); await page.waitForTimeout(1300);
    await page.screenshot({ path: path.join(SHOTS, '14-mobile-lab-real-world.png') });
    const lab = await page.evaluate(() => {
      const h = document.querySelector('.mgf-head')?.getBoundingClientRect();
      const st = document.querySelector('.mgf-stage-wrap')?.getBoundingClientRect();
      return { scrollW: document.documentElement.scrollWidth, headH: Math.round(h?.height || 0), stageH: Math.round(st?.height || 0), playingLabel: document.getElementById('mgfPlay')?.textContent };
    });
    check('mobile lab: compact header, usable stage, no overflow, working play button', lab.scrollW <= 390 && lab.headH < 140 && lab.stageH > 250 && /Pause|Play/.test(lab.playingLabel), JSON.stringify(lab));
    check('mobile: no page/console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} catch (err) {
  check('QA harness completed without exception', false, String(err && err.stack || err).slice(0, 600));
} finally {
  await browser.close();
  if (server) server.kill();
}

const passed = results.filter(r => r.pass).length;
const failed = results.length - passed;
const out = {
  generated_at: new Date().toISOString(),
  base_url: BASE,
  browser: 'Playwright Chromium (headless, SwiftShader software WebGL in this environment)',
  totals: { checks: results.length, passed, failed },
  results
};
writeFileSync(path.join(ROOT, 'qa', 'visual_qa_results.json'), JSON.stringify(out, null, 2));
console.log(`\nQA summary: ${passed}/${results.length} checks passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);

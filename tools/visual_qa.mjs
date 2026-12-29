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
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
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
    check('showcase: THE BEST OF MATHGEM has 9 curated cards and hides the robot', cards.cards === 9 && cards.flagship && cards.robotHidden, JSON.stringify(cards));
    await page.click('[data-open="1"]'); await page.waitForTimeout(2200);
    const kepler = await page.evaluate(() => { const ban = document.getElementById('mgfBanner'); return { title: document.getElementById('title')?.textContent, overlayOpen: document.getElementById('mgShowcase')?.classList.contains('open'), bannerHidden: !ban || getComputedStyle(ban).display === 'none' }; });
    await page.screenshot({ path: path.join(SHOTS, '11-workspace-kepler.png') });
    check('showcase: Kepler card opens existing catalogue model and hides flagship banner', /kepler/i.test(kepler.title || '') && !kepler.overlayOpen && kepler.bannerHidden === true, JSON.stringify(kepler));
    check('workspace: no page/console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  /* ---------- 5. Mobile 390x844 ---------- */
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

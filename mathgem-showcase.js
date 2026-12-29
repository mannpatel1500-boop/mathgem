/*!
 * MathGem Showcase Mode — "THE BEST OF MATHGEM" curated presentation overlay.
 * v1.0.0 · MIT License
 * Only Projectile motion is presented as the newly rebuilt flagship. Other cards link to
 * existing catalogue models and are labelled honestly as catalogue entries awaiting the
 * same upgrade standard (see MODEL_INVENTORY.json / VISUAL_QA_REPORT.md).
 */
(function () {
  'use strict';
  var doc = document;
  var ITEMS = [
    { subject: 'Physics', title: 'Projectile Motion · Flagship Lab', badge: 'FLAGSHIP · REBUILT', flagship: true, note: 'Real 3D cricket ground, leather ball with seam, ideal vs realistic RK4 model, drag, qualitative Magnus lift, bounce, camera presets, A/B deliveries, share URL and Showcase mode. Validated against analytical references.', action: 'Open Flagship Lab', tour: true },
    { subject: 'Physics', title: 'Kepler Orbit', badge: 'CATALOGUE', query: 'Kepler orbit', note: 'Explore elliptical orbits, orbital speed and Kepler’s laws in the existing 2D/3D/Real World views.' },
    { subject: 'Physics', title: 'Simple Pendulum', badge: 'CATALOGUE', query: 'Simple pendulum', note: 'Nonlinear swing, damping and energy transfer — compare the small-angle period with the real one.' },
    { subject: 'Physics', title: 'Spring–Mass Oscillator', badge: 'CATALOGUE', query: 'Spring–mass oscillator', note: 'Hooke’s law, damping and resonance in an interactive spring system.' },
    { subject: 'Chemistry', title: 'Sulfur Hexafluoride Geometry', badge: 'CATALOGUE', query: 'Sulfur hexafluoride geometry', note: 'Octahedral VSEPR geometry with 90° bond angles and real molecular rendering.' },
    { subject: 'Chemistry', title: 'Nernst Equation Cell Potential', badge: 'CATALOGUE', query: 'Nernst equation cell potential', note: 'Electrochemistry: concentration, temperature and cell potential linked visually.' },
    { subject: 'Mathematics', title: 'Vector Field', badge: 'CATALOGUE', query: 'Vector field', note: 'See direction, magnitude and flow — change parameters and watch the field respond.' },
    { subject: 'Earth & Space', title: 'Tides', badge: 'CATALOGUE', query: 'Tides', note: 'Gravitational tidal patterns around Earth, with maps and time evolution.' },
    { subject: 'Earth & Space', title: 'Solar Eclipse', badge: 'CATALOGUE', query: 'Solar eclipse', note: 'Sun, Moon and Earth geometry with shadow alignment and orbital views.' },
    { subject: '3D Assets', title: 'Realistic 3D Equipment Gallery', badge: 'BLENDER · NEW', equipment: true, note: 'Inspect 19 original Blender-built PBR models — cricket ball with stitched seam, stumps, lab glassware, optics, mechanics, satellite and telescope — in a rotatable 3D viewer with LODs and automatic schematic fallback.' }
  ];

  function el(tag, cls, html) { var e = doc.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  var overlay;

  function build() {
    overlay = el('div', 'mgsc'); overlay.id = 'mgShowcase'; overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', 'The Best of MathGem');
    var cards = ITEMS.map(function (it, i) {
      return '<article class="mgsc-card" data-i="' + i + '">' +
        '<small>' + it.subject.toUpperCase() + '</small>' +
        '<span class="mgsc-badge ' + (it.flagship ? 'flagship' : '') + '">' + it.badge + '</span>' +
        '<h3>' + it.title + '</h3><p>' + it.note + '</p>' +
        '<button type="button" data-open="' + i + '">' + (it.flagship ? 'Open Flagship Lab →' : it.equipment ? (it.action || 'Open') + ' →' : 'Open in MathGem →') + '</button>' +
        (it.tour ? '<button type="button" class="ghost" data-tour="' + i + '">▶ Guided 80-second tour</button>' : '') +
        '</article>';
    }).join('');
    overlay.innerHTML = '<div class="mgsc-head"><div><small>MATHGEM / CURATED SHOWCASE</small><h2>THE BEST OF <em>MATHGEM</em></h2></div><button type="button" class="mgf-btn close" id="mgscClose" aria-label="Close showcase">✕</button></div>' +
      '<p class="mgsc-intro">A short guided route through Mathematics, Physics, Chemistry and Earth &amp; Space. Only the rebuilt flagship is marked validated in this release; other entries open existing catalogue models and have not yet been individually re-validated (see the inventory and QA report).</p>' +
      '<div class="mgsc-grid">' + cards + '</div>' +
      '<p class="mgsc-foot">Tip: in the Flagship Lab press <b>H</b> to hide panels, <b>Space</b> to pause, <b>1–6</b> for camera presets, <b>S</b> for a screenshot and <b>F</b> for fullscreen. Every shared URL restores the model, parameters and view safely.</p>';
    doc.body.appendChild(overlay);
    overlay.querySelector('#mgscClose').addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    overlay.addEventListener('click', function (e) {
      var tour = e.target.closest('[data-tour]'); if (tour) { close(); var lab = window.MathGemProjectileLab; if (lab) { lab.open('real'); setTimeout(function () { lab.startTour(); }, 400); } return; }
      var open = e.target.closest('[data-open]'); if (!open) return;
      var it = ITEMS[+open.dataset.open];
      if (it.flagship) { close(); if (window.MathGemProjectileLab) window.MathGemProjectileLab.open('real'); return; }
      if (it.equipment) { close(); if (window.MathGemAssetViewer) window.MathGemAssetViewer.open(); else if (window.MathGemV100 && window.MathGemV100.openWorkspace) window.MathGemV100.openWorkspace('Projectile motion'); return; }
      if (it.query) {
        close();
        if (window.MathGemV100 && window.MathGemV100.openWorkspace) window.MathGemV100.openWorkspace(it.query);
        else location.hash = '#workspace';
      }
    });
    doc.addEventListener('keydown', function (e) { if (overlay.classList.contains('open') && e.key === 'Escape') { e.stopPropagation(); close(); } }, true);
  }
  function open() {
    if (!overlay) build();
    overlay.classList.add('open');
    doc.body.classList.add('mgsc-open');
    doc.body.style.overflow = 'hidden';
    try { overlay.querySelector('#mgscClose').focus({ preventScroll: true }); } catch (e) { }
  }
  function close() {
    if (!overlay) return;
    overlay.classList.remove('open'); doc.body.classList.remove('mgsc-open'); doc.body.style.overflow = '';
  }
  function addLauncher() {
    var place = function () {
      var host = doc.querySelector('#home .mk-portal-actions') || doc.querySelector('#home .vertex-site-nav');
      if (host && !doc.getElementById('mgscNavBtn')) {
        var b = el('button', 'mgsc-nav', '★ SHOWCASE');
        b.id = 'mgscNavBtn'; b.type = 'button';
        b.style.cssText = 'padding:10px 15px;border-radius:999px;border:1px solid rgba(255,255,255,.28);background:rgba(10,16,34,.7);color:#e9f1ff;font:800 10px ui-monospace,monospace;letter-spacing:.08em;cursor:pointer;';
        b.addEventListener('click', function (e) { e.preventDefault(); open(); });
        host.appendChild(b);
      }
    };
    place();
    var home = doc.getElementById('home'); if (home) new MutationObserver(place).observe(home, { childList: true, subtree: true });
  }
  window.MathGemShowcase = { version: '1.0.0', open: open, close: close, items: ITEMS };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', addLauncher); else addLauncher();
})();

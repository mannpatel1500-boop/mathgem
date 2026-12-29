/*!
 * MathGem Flagship — Projectile Laboratory (2D Analytical · 3D Conceptual · Real World)
 * v1.0.0 · MIT License · MathGem / Mann Patel
 *
 * Physics is calculated ONLY by MathGemScience (mathgem-science.js), independent of rendering.
 * Three.js is used for genuine 3D and Real World scenes. If WebGL is unavailable, the laboratory
 * falls back to the 2D analytical renderer and never leaves an empty canvas.
 */
(function () {
  'use strict';
  var S = window.MathGemScience, V3 = window.MathGemVisual3D, T = window.THREE;
  if (!S || !V3) { console.warn('[MathGem Lab] Science engine missing'); return; }
  var doc = document;

  function el(tag, cls, html) { var e = doc.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function byId(id) { return doc.getElementById(id); }
  function fmt(x, n) { return (Number.isFinite(+x) ? +x : 0).toFixed(n == null ? 2 : n); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  var DEFAULTS_A = (function () { var d = S.projectile.defaults(); d.speed = 30; d.angle = 28; d.height = 1.6; d.spinRpm = 0; return d; })();
  var DEFAULTS_B = (function () { var d = S.projectile.defaults(); d.speed = 26; d.angle = 38; d.height = 1.6; d.spinRpm = 0; return d; })();

  var CONTROLS = [
    { group: 'Launch', items: [
      { k: 'speed', label: 'Launch speed', min: 0, max: 60, step: 0.5, unit: 'm/s', hint: 'km/h shown below' },
      { k: 'angle', label: 'Launch angle', min: -10, max: 85, step: 0.5, unit: '°' },
      { k: 'height', label: 'Release height', min: 0, max: 4, step: 0.05, unit: 'm' }
    ]},
    { group: 'Ball', items: [
      { k: 'mass', label: 'Ball mass', min: 0.05, max: 0.5, step: 0.001, unit: 'kg' },
      { k: 'radius', label: 'Ball radius', min: 0.015, max: 0.08, step: 0.001, unit: 'm' }
    ]},
    { group: 'Environment', items: [
      { k: 'gravity', label: 'Gravity', min: 1.0, max: 25, step: 0.01, unit: 'm/s²' },
      { k: 'windSpeed', label: 'Wind speed', min: -25, max: 25, step: 0.5, unit: 'm/s' },
      { k: 'windDir', label: 'Wind direction', min: 0, max: 360, step: 5, unit: '°', hint: '0° = along range (tail), 180° = against (head)' },
      { k: 'airDensity', label: 'Air density', min: 0, max: 2, step: 0.005, unit: 'kg/m³' },
      { k: 'dragCoeff', label: 'Drag coefficient C_d', min: 0, max: 1.5, step: 0.01, unit: '' }
    ]},
    { group: 'Aerodynamics', items: [
      { k: 'spinRpm', label: 'Spin rate', min: -8000, max: 8000, step: 50, unit: 'rpm', hint: '0 = no spin; 0° axis = backspin lift' },
      { k: 'spinAz', label: 'Spin axis azimuth', min: 0, max: 360, step: 5, unit: '°' },
      { k: 'spinEl', label: 'Spin axis elevation', min: -60, max: 60, step: 5, unit: '°' }
    ]},
    { group: 'Surface', items: [
      { k: 'restitution', label: 'Restitution e', min: 0, max: 0.95, step: 0.01, unit: '' },
      { k: 'friction', label: 'Surface friction μ', min: 0, max: 1, step: 0.01, unit: '' }
    ]}
  ];

  var VIEWS = [
    { id: '2d', label: '2D Analytical', short: '2D' },
    { id: '3d', label: '3D Conceptual', short: '3D' },
    { id: 'real', label: 'Real World', short: 'Real World' }
  ];
  var CAMERAS = [
    { id: 'orbit', label: 'Free orbit' },
    { id: 'side', label: 'Side view' },
    { id: 'overhead', label: 'Overhead' },
    { id: 'follow', label: 'Follow ball' },
    { id: 'ground', label: 'Ground level' },
    { id: 'analytical', label: 'Analytical' }
  ];

  var state = {
    open: false, view: 'real', cam: 'orbit', playing: false, time: 0, timeScale: 1,
    compare: false, active: 'A', physics: 'realistic',
    paramsA: Object.assign({}, DEFAULTS_A, { physics: 'realistic' }),
    paramsB: Object.assign({}, DEFAULTS_B, { physics: 'realistic' }),
    simA: null, simB: null, quality: null, tour: null, recording: null, recorder: null,
    followCam: false, lastTs: 0, lastReadout: 0, labels: {}, orbit: { az: 2.35, el: 0.42, dist: 1, target: { x: 0, y: 0, z: 0 } },
    camCur: { pos: null, target: null }, camGoal: null, showcase: false, shareOpen: false
  };

  /* =====================================================================
   * DOM construction
   * ===================================================================== */
  var root, stage, stageHost, canvas3d, canvas2d, ctx2d, renderer, scene, camera;
  var labelLayer, panes = {}, viewBtns = {}, camBtns = {}, tabsA = {}, readouts, explainBox, timeSlider, timeLabel, playBtn, controlsWrap;

  function buildDom() {
    root = el('div', 'mgf'); root.id = 'mgFlagship'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'MathGem Projectile Laboratory');
    root.innerHTML = '' +
      '<header class="mgf-head">' +
      '  <div class="mgf-brand"><span class="mgf-logo" aria-hidden="true"></span><div><b>MATHGEM</b><span>FLAGSHIP LAB · PROJECTILE MOTION</span></div></div>' +
      '  <nav class="mgf-views" aria-label="Visual mode">' +
      VIEWS.map(function (v) { return '<button type="button" data-view="' + v.id + '" title="' + v.label + '">' + v.label + '</button>'; }).join('') +
      '  </nav>' +
      '  <div class="mgf-head-actions">' +
      '    <button type="button" id="mgfBest" class="mgf-btn ghost" title="Curated tour — The Best of MathGem">★ Best of MathGem</button>' +
      '    <button type="button" id="mgfShow" class="mgf-btn ghost" title="Showcase mode (H toggles panels)">◉ Showcase</button>' +
      '    <button type="button" id="mgfShare" class="mgf-btn ghost">Share / QR</button>' +
      '    <button type="button" id="mgfShot" class="mgf-btn ghost" title="Export a high-resolution PNG">Screenshot</button>' +
      '    <button type="button" id="mgfRec" class="mgf-btn ghost" title="Record the stage as WebM (if supported)">Record</button>' +
      '    <button type="button" id="mgfFull" class="mgf-btn ghost" title="Fullscreen presentation">Fullscreen</button>' +
      '    <button type="button" id="mgfClose" class="mgf-btn close" title="Close and return to MathGem">✕</button>' +
      '  </div>' +
      '</header>' +
      '<div class="mgf-body">' +
      '  <aside class="mgf-panel mgf-controls" aria-label="Experiment controls">' +
      '    <div class="mgf-ab-tabs" role="tablist" aria-label="Choose delivery">' +
      '      <button type="button" data-active="A" role="tab">Delivery A</button>' +
      '      <button type="button" data-active="B" role="tab">Delivery B</button>' +
      '      <label class="mgf-toggle"><input type="checkbox" id="mgfCompare"> <span>Compare A vs B</span></label>' +
      '    </div>' +
      '    <div class="mgf-physics-toggle" role="group" aria-label="Physics model">' +
      '      <button type="button" data-physics="ideal">Ideal (vacuum)</button>' +
      '      <button type="button" data-physics="realistic">Realistic (drag + lift)</button>' +
      '    </div>' +
      '    <div id="mgfControls"></div>' +
      '    <div class="mgf-presets"><span>DELIVERY PRESETS</span><div>' +
      '      <button type="button" data-preset="cricket">Cricket throw</button>' +
      '      <button type="button" data-preset="lofted">Lofted shot</button>' +
      '      <button type="button" data-preset="spin">Backspin</button>' +
      '      <button type="button" data-preset="moon">Moon gravity</button>' +
      '    </div></div>' +
      '  </aside>' +
      '  <main class="mgf-stage-wrap" aria-label="Simulation stage">' +
      '    <div class="mgf-stage" id="mgfStage">' +
      '      <canvas id="mgf3d"></canvas>' +
      '      <canvas id="mgf2d"></canvas>' +
      '      <div class="mgf-labels" id="mgfLabels" aria-hidden="true"></div>' +
      '      <div class="mgf-hud tl"><span id="mgfHudView">REAL WORLD · FREE ORBIT</span><span id="mgfHudModel"></span></div>' +
      '      <div class="mgf-hud tr"><span id="mgfHudQuality"></span><span id="mgfHudFps"></span></div>' +
      '      <div class="mgf-caption" id="mgfCaption" hidden></div>' +
      '      <div class="mgf-fallback" id="mgfFallback" hidden></div>' +
      '      <div class="mgf-cam-bar" id="mgfCamBar" role="group" aria-label="Camera modes">' +
      CAMERAS.map(function (c) { return '<button type="button" data-cam="' + c.id + '">' + c.label + '</button>'; }).join('') +
      '      </div>' +
      '      <div class="mgf-keys" id="mgfKeys" hidden>Space play/pause · R replay · 1–6 camera · V view · H panels · S screenshot · F fullscreen · Esc close</div>' +
      '    </div>' +
      '    <div class="mgf-timeline">' +
      '      <button type="button" id="mgfPlay" class="mgf-round" title="Play / Pause (Space)">▶</button>' +
      '      <button type="button" id="mgfReplay" class="mgf-btn ghost" title="Replay from t = 0 (R)">↻ Replay</button>' +
      '      <button type="button" id="mgfPrev" class="mgf-btn ghost" title="Step back">−</button>' +
      '      <button type="button" id="mgfNext" class="mgf-btn ghost" title="Step forward">+</button>' +
      '      <select id="mgfRate" aria-label="Playback speed"><option value="1">1× Real time</option><option value="0.5">0.5× Slow motion</option><option value="0.25">0.25× Slow motion</option><option value="0.1">0.1× Ultra slow</option></select>' +
      '      <input type="range" id="mgfTime" min="0" max="5" step="0.005" value="0" aria-label="Simulation timeline">' +
      '      <span id="mgfTimeLabel" class="mgf-mono">t = 0.00 s</span>' +
      '    </div>' +
      '  </main>' +
      '  <aside class="mgf-panel mgf-readouts" aria-label="Live measurements">' +
      '    <h2>Live measurements</h2>' +
      '    <div id="mgfReadouts"></div>' +
      '    <details class="mgf-explain" open><summary>How these numbers follow from the formula</summary><pre id="mgfExplain"></pre></details>' +
      '    <details class="mgf-explain"><summary>Assumptions, limits and scale</summary><div id="mgfAssumptions"></div></details>' +
      '    <div class="mgf-quality-row"><label for="mgfQuality">Graphics quality</label><select id="mgfQuality"><option value="auto">Auto (adaptive)</option><option value="low">LOW</option><option value="medium">MEDIUM</option><option value="high">HIGH</option><option value="ultra">ULTRA</option></select></div>' +
      '  </aside>' +
      '</div>' +
      '<div class="mgf-modal" id="mgfModal" hidden><div class="mgf-modal-card" role="dialog" aria-label="Share experiment">' +
      '  <button type="button" class="mgf-btn close" id="mgfModalClose">✕</button><h3>Share this experiment</h3>' +
      '  <p>The URL restores the selected delivery, parameters, view and camera safely.</p>' +
      '  <div class="mgf-share-row"><input id="mgfShareUrl" readonly aria-label="Share URL"><button type="button" id="mgfCopy" class="mgf-btn">Copy URL</button></div>' +
      '  <div class="mgf-qr" id="mgfQr"></div><div class="mgf-share-actions"><a id="mgfShareOpen" class="mgf-btn ghost" target="_blank" rel="noopener">Open in new tab ↗</a><button type="button" id="mgfShareDownloadQr" class="mgf-btn ghost">Download QR</button></div>' +
      '</div></div>';
    doc.body.appendChild(root);

    stage = byId('mgfStage'); stageHost = stage;
    canvas3d = byId('mgf3d'); canvas2d = byId('mgf2d');
    ctx2d = canvas2d.getContext('2d');
    labelLayer = byId('mgfLabels');
    controlsWrap = byId('mgfControls');
    readouts = byId('mgfReadouts');
    explainBox = byId('mgfExplain');
    timeSlider = byId('mgfTime'); timeLabel = byId('mgfTimeLabel');
    playBtn = byId('mgfPlay');

    root.querySelectorAll('[data-view]').forEach(function (b) {
      viewBtns[b.dataset.view] = b;
      b.addEventListener('click', function () { setView(b.dataset.view); });
    });
    root.querySelectorAll('[data-cam]').forEach(function (b) {
      camBtns[b.dataset.cam] = b;
      b.addEventListener('click', function () { setCamera(b.dataset.cam); });
    });
    root.querySelectorAll('[data-active]').forEach(function (b) {
      b.addEventListener('click', function () { state.active = b.dataset.active; updateTabs(); renderControls(); refreshSim(); });
    });
    root.querySelectorAll('[data-physics]').forEach(function (b) {
      b.addEventListener('click', function () {
        var p = state.active === 'A' ? state.paramsA : state.paramsB;
        p.physics = b.dataset.physics; state.physics = p.physics; refreshSim();
      });
    });
    root.querySelectorAll('[data-preset]').forEach(function (b) {
      b.addEventListener('click', function () { applyPreset(b.dataset.preset); });
    });

    byId('mgfCompare').addEventListener('change', function (e) { state.compare = e.target.checked; if (state.compare) { state.view = state.view === '2d' ? '2d' : state.view; } updateTabs(); refreshSim(); });
    byId('mgfClose').addEventListener('click', function () { close(); });
    byId('mgfPlay').addEventListener('click', function () { togglePlay(); });
    byId('mgfReplay').addEventListener('click', function () { replay(); });
    byId('mgfPrev').addEventListener('click', function () { step(-0.05); });
    byId('mgfNext').addEventListener('click', function () { step(0.05); });
    byId('mgfRate').addEventListener('change', function (e) { state.timeScale = +e.target.value; });
    timeSlider.addEventListener('input', function () { state.time = +timeSlider.value; state.playing = false; updatePlayUi(); resetBallRotation(); });
    byId('mgfShow').addEventListener('click', function () { toggleShowcase(); });
    byId('mgfBest').addEventListener('click', function () { openBestOf(); });
    byId('mgfFull').addEventListener('click', function () { toggleFullscreen(); });
    byId('mgfShare').addEventListener('click', function () { openShare(); });
    byId('mgfModalClose').addEventListener('click', function () { closeShare(); });
    byId('mgfCopy').addEventListener('click', function () { copyShare(); });
    byId('mgfShot').addEventListener('click', function () { screenshot(); });
    byId('mgfRec').addEventListener('click', function () { toggleRecord(); });
    byId('mgfQuality').addEventListener('change', function (e) {
      if (e.target.value === 'auto') { try { localStorage.removeItem('mathgem.quality399'); } catch (er) { } autoQuality(); }
      else { state.quality.apply(e.target.value, true); try { localStorage.setItem('mathgem.quality399', e.target.value); } catch (er) { } }
      applyQualityToRenderer();
      updateHud();
    });
    byId('mgfModal').addEventListener('click', function (e) { if (e.target === byId('mgfModal')) closeShare(); });

    buildControls();
    bindPointer();
    bindKeys();
  }

  /* =====================================================================
   * Controls
   * ===================================================================== */
  function activeParams() { return state.active === 'A' ? state.paramsA : state.paramsB; }

  function buildControls() {
    var html = '';
    CONTROLS.forEach(function (grp) {
      html += '<section class="mgf-group"><h3>' + grp.group + '</h3>';
      grp.items.forEach(function (it) {
        html += '<label class="mgf-field" for="mgf_' + it.k + '"><span class="mgf-field-top"><b>' + it.label + '</b><output id="mgf_out_' + it.k + '"></output></span>' +
          '<input id="mgf_' + it.k + '" type="range" min="' + it.min + '" max="' + it.max + '" step="' + it.step + '" data-k="' + it.k + '">' +
          (it.hint ? '<small>' + it.hint + '</small>' : '') + '</label>';
      });
      html += '</section>';
    });
    controlsWrap.innerHTML = html;
    controlsWrap.querySelectorAll('input[type=range]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var p = activeParams(); p[inp.dataset.k] = +inp.value;
        // Keep rival fields inside their own clamps, never copy.
        var sp = S.projectile.normalize(p); p[inp.dataset.k] = sp[inp.dataset.k];
        syncControlValues(); refreshSim();
      });
    });
  }

  function syncControlValues() {
    var p = activeParams();
    CONTROLS.forEach(function (grp) { grp.items.forEach(function (it) {
      var inp = byId('mgf_' + it.k), out = byId('mgf_out_' + it.k);
      if (!inp) return;
      if (doc.activeElement !== inp) inp.value = p[it.k];
      var txt = fmt(p[it.k], it.step < 0.01 ? 3 : it.step < 1 ? 2 : 1) + (it.unit ? ' ' + it.unit : '');
      if (it.k === 'speed') txt += '  (' + fmt(p.speed * 3.6, 0) + ' km/h)';
      if (out) out.textContent = txt;
    }); });
    root.querySelectorAll('[data-physics]').forEach(function (b) { b.classList.toggle('active', b.dataset.physics === p.physics); });
    var realisticControls = ['windSpeed', 'windDir', 'airDensity', 'dragCoeff', 'spinRpm', 'spinAz', 'spinEl', 'restitution', 'friction'];
    realisticControls.forEach(function (k) { var f = byId('mgf_' + k); if (f) { var dis = p.physics === 'ideal'; f.disabled = dis; if (f.parentElement) f.parentElement.classList.toggle('disabled', dis); } });
    var cmp = byId('mgfCompare'); if (cmp) cmp.checked = state.compare;
  }

  function updateTabs() {
    root.querySelectorAll('[data-active]').forEach(function (b) { b.classList.toggle('active', b.dataset.active === state.active); b.setAttribute('aria-selected', b.dataset.active === state.active); });
    var pB = root.querySelector('[data-active="B"]'); if (pB) pB.style.display = state.compare ? '' : 'none';
    if (!state.compare) state.active = 'A';
    syncControlValues();
  }

  function applyPreset(name) {
    var p = activeParams();
    if (name === 'cricket') Object.assign(p, { speed: 32, angle: 26, height: 1.6, mass: 0.163, radius: 0.036, gravity: 9.81, airDensity: 1.225, dragCoeff: 0.47, windSpeed: 0, spinRpm: 0, physics: 'realistic' });
    if (name === 'lofted') Object.assign(p, { speed: 22, angle: 52, height: 1.6, mass: 0.163, radius: 0.036, gravity: 9.81, airDensity: 1.225, dragCoeff: 0.47, spinRpm: 400, physics: 'realistic' });
    if (name === 'spin') Object.assign(p, { speed: 30, angle: 24, height: 1.6, spinRpm: 3200, spinAz: 0, spinEl: 0, dragCoeff: 0.47, physics: 'realistic' });
    if (name === 'moon') Object.assign(p, { gravity: 1.62, airDensity: 0, dragCoeff: 0.47, speed: 20, angle: 42, height: 1.5, spinRpm: 0, windSpeed: 0, physics: 'realistic' });
    syncControlValues(); refreshSim();
  }

  /* =====================================================================
   * Simulation and state
   * ===================================================================== */
  function refreshSim() {
    var pa = Object.assign({}, state.paramsA); pa.physics = state.paramsA.physics || 'realistic';
    var pb = Object.assign({}, state.paramsB); pb.physics = state.paramsB.physics || 'realistic';
    state.simA = S.projectile.simulate(pa);
    state.simB = S.projectile.simulate(pb);
    var total = Math.max(S.projectile.totalDuration(state.simA), state.compare ? S.projectile.totalDuration(state.simB) : 0);
    state.total = Math.max(0.1, total);
    if (state.time > state.total) state.time = state.total;
    timeSlider.max = state.total;
    replayVisuals();
    updateReadouts(true);
    updateHud();
  }

  function updateTabsForB() { updateTabs(); }

  function togglePlay() { if (state.time >= state.total - 1e-6) state.time = 0; state.playing = !state.playing; updatePlayUi(); }
  function replay() { state.time = 0; state.playing = true; resetBallRotation(); updatePlayUi(); }
  function step(d) { state.playing = false; state.time = S.clamp(state.time + d, 0, state.total); updatePlayUi(); }
  function updatePlayUi() { if (playBtn) { playBtn.textContent = state.playing ? 'Pause' : 'Play'; playBtn.setAttribute('aria-label', state.playing ? 'Pause simulation' : 'Play simulation'); } }

  /* =====================================================================
   * Three.js scene
   * ===================================================================== */
  var envReal, envConcept, groupTraj, ballA, ballB, trajA, trajB, vacA, vacB, apexMarkA, apexMarkB, impactMarkA, impactMarkB;
  var sun, skyDome;
  var pitchMesh, stRealA, stRealB;
  var labAssets = { state: 'idle', loaded: [], failed: [], lod: null };

  function initThree() {
    if (!T || !V3.hasWebGL()) return false;
    try {
      if (!state.quality) autoQuality();
      renderer = new T.WebGLRenderer({ canvas: canvas3d, antialias: state.quality.current !== 'low', alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      scene = new T.Scene();
      scene.background = new T.Color(0x050a16);
      var labEnv = V3.studioEnvironment ? V3.studioEnvironment(renderer) : null;
      if (labEnv) scene.environment = labEnv;
      camera = new T.PerspectiveCamera(46, 1, 0.05, 900);

      // ---------- Real World environment (cricket ground) ----------
      envReal = new T.Group(); envReal.name = 'real-world-cricket-ground';
      // sky dome
      skyDome = new T.Mesh(new T.SphereGeometry(420, 32, 16), new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 top = vec3(0.035,0.085,0.19); vec3 mid = vec3(0.19,0.38,0.62); vec3 hor = vec3(0.94,0.72,0.46); float t = clamp(h*1.15+0.08,0.0,1.0); vec3 c = mix(hor, mid, smoothstep(0.0,0.22,t)); c = mix(c, top, smoothstep(0.18,0.85,t)); gl_FragColor = vec4(c,1.0); }'
      }));
      envReal.add(skyDome);
      // lights
      var hemi = new T.HemisphereLight(0xa8c8ff, 0x314526, 0.9); envReal.add(hemi);
      sun = new T.DirectionalLight(0xfff0d8, 2.5); sun.position.set(48, 80, 36); sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.near = 1; sun.shadow.camera.far = 260; sun.shadow.camera.left = -85; sun.shadow.camera.right = 95; sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70; sun.shadow.bias = -0.0005;
      envReal.add(sun); envReal.add(sun.target); sun.target.position.set(30, 0, 0);
      var fill = new T.DirectionalLight(0x88aaff, 0.35); fill.position.set(-30, 20, -40); envReal.add(fill);
      // grass ground
      var grassTex = V3.grassTexture(); grassTex.wrapS = grassTex.wrapT = T.RepeatWrapping; grassTex.repeat.set(5, 5);
      var ground = new T.Mesh(new T.CircleGeometry(190, 96), new T.MeshStandardMaterial({ map: grassTex, roughness: 0.95, metalness: 0 }));
      ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; envReal.add(ground);
      // pitch (20.12 m × 3.05 m) along +x starting at release crease x = 0
      var pitchTex = V3.pitchTexture(); pitchTex.wrapS = pitchTex.wrapT = T.RepeatWrapping; pitchTex.repeat.set(2, 1);
      var pitch = new T.Mesh(new T.BoxGeometry(24, 0.03, 3.4), new T.MeshStandardMaterial({ map: pitchTex, roughness: 0.96 }));
      pitch.position.set(10, 0.015, 0); pitch.receiveShadow = true; envReal.add(pitch); pitchMesh = pitch;
      // crease lines (white)
      var lineMat = new T.MeshBasicMaterial({ color: 0xf6f8ff });
      function crease(x, len, z, alongZ) {
        var g = alongZ ? new T.BoxGeometry(0.055, 0.006, len) : new T.BoxGeometry(len, 0.006, 0.055);
        var m = new T.Mesh(g, lineMat); m.position.set(x, 0.036, z || 0); envReal.add(m);
      }
      crease(0.0, 2.64, 0, true); crease(20.12, 2.64, 0, true);
      for (var i = -2; i <= 2; i++) { crease(0.0 + 1.22 * 0, 1.0, 0, false); }
      // crease popping creases (1.22 m in front of stumps)
      crease(1.22, 3.05, 0, false); crease(18.9, 3.05, 0, false);
      // stumps at both ends
      var st1 = V3.makeStumps(); st1.position.set(-0.35, 0, 0); envReal.add(st1);
      var st2 = V3.makeStumps(); st2.position.set(20.6, 0, 0); envReal.add(st2);
      stRealA = st1; stRealB = st2;
      // boundary rope at 68 m from the release point
      var rope = new T.Mesh(new T.TorusGeometry(68, 0.09, 6, 180), new T.MeshStandardMaterial({ color: 0xf2f4f8, roughness: 0.7 }));
      rope.rotation.x = Math.PI / 2; rope.position.set(8, 0.09, 0); envReal.add(rope);
      // distance indicators every 10 m along the range axis
      for (var d = 10; d <= 60; d += 10) {
        var post = new T.Mesh(new T.BoxGeometry(0.12, 0.65, 0.12), new T.MeshStandardMaterial({ color: 0xffd16d, emissive: 0x6e5a22, roughness: 0.5 }));
        post.position.set(d, 0.33, 1.9); envReal.add(post);
        var lbl = V3.makeLabelSprite(d + ' m', { fontSize: 30, scale: 0.55 }); lbl.position.set(d, 0.95, 1.9); envReal.add(lbl);
      }
      // 30-yard circle (27.4 m from pitch centre is the real fielding circle; show for scale)
      var ring = new T.Mesh(new T.RingGeometry(27.3, 27.45, 128), new T.MeshBasicMaterial({ color: 0xe8f1ff, transparent: true, opacity: 0.35, side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(10, 0.041, 0); envReal.add(ring);
      scene.add(envReal);

      // ---------- 3D Conceptual environment ----------
      envConcept = new T.Group(); envConcept.name = 'conceptual';
      var grid = new T.GridHelper(120, 60, 0x4f63ff, 0x1e2a55); grid.position.set(28, 0, 0); envConcept.add(grid);
      var axMat = new T.LineBasicMaterial({ color: 0x6fe8ff });
      var axisLine = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(-6, 0.02, 0), new T.Vector3(95, 0.02, 0)]), axMat); envConcept.add(axisLine);
      // transparent vertical frame plane at y-axis
      var planeMat = new T.MeshBasicMaterial({ color: 0x6f86ff, transparent: true, opacity: 0.06, side: T.DoubleSide });
      var plane = new T.Mesh(new T.PlaneGeometry(100, 60), planeMat); plane.position.set(36, 30, 0); envConcept.add(plane);
      envConcept.add(new T.HemisphereLight(0xcfe0ff, 0x101830, 1.05));
      var dl = new T.DirectionalLight(0xffffff, 1.6); dl.position.set(30, 60, 40); envConcept.add(dl);
      scene.add(envConcept);

      // wireframe ground helpers for conceptual view share the same coordinate frame as Real World
      var gridReal = new T.GridHelper(40, 20, 0x3b4a78, 0x1b2542); gridReal.position.set(10, 0.04, 0); gridReal.material.transparent = true; gridReal.material.opacity = 0.35; envConcept.add(gridReal);

      // ---------- shared trajectory objects ----------
      groupTraj = new T.Group(); scene.add(groupTraj);
      ballA = V3.makeCricketBall({ radius: 0.036, quality: state.quality.current, color: '#9a1b1b', marker: 0xffd16d });
      ballB = V3.makeCricketBall({ radius: 0.036, quality: state.quality.current, color: '#264c9e', marker: 0xa98bff });
      scene.add(ballA); scene.add(ballB);
      ballB.visible = false;
      applyQualityToRenderer();
      bindPointer();
      return true;
    } catch (e) {
      console.warn('[MathGem Lab] WebGL init failed:', e);
      renderer = null; return false;
    }
  }

  var qualityAutoTier = null;
  function autoQuality() {
    state.quality = V3.createQuality({ onChange: function (tier, name) { qualityAutoTier = name; applyQualityToRenderer(); updateHud(); } });
    qualityAutoTier = state.quality.current;
    var sel = byId('mgfQuality'); if (sel) sel.value = 'auto';
  }
  function applyQualityToRenderer() {
    if (!renderer || !state.quality) return;
    var t = state.quality.level;
    var dpr = Math.min(window.devicePixelRatio || 1, t.pixelRatio);
    renderer.setPixelRatio(dpr);
    renderer.shadowMap.enabled = t.shadows;
    if (sun) sun.castShadow = t.shadows;
    if (sun) sun.shadow.mapSize.set(t.name === 'ULTRA' ? 2048 : 1024, t.name === 'ULTRA' ? 2048 : 1024);
    resizeCanvases();
    var sel = byId('mgfQuality');
    if (sel && state.quality.manual) sel.value = state.quality.current;
  }

  function resizeCanvases() {
    if (!stage) return;
    var r = stage.getBoundingClientRect();
    var w = Math.max(200, r.width), h = Math.max(200, r.height);
    if (renderer) {
      var dpr = Math.min(window.devicePixelRatio || 1, state.quality ? state.quality.level.pixelRatio : 1.5);
      renderer.setSize(w, h, false);
      canvas3d.style.width = w + 'px'; canvas3d.style.height = h + 'px';
      if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
    }
    var d2 = Math.min(window.devicePixelRatio || 1, 2);
    canvas2d.width = Math.max(1, Math.round(w * d2)); canvas2d.height = Math.max(1, Math.round(h * d2));
    canvas2d.style.width = w + 'px'; canvas2d.style.height = h + 'px';
    ctx2d.setTransform(d2, 0, 0, d2, 0, 0);
    state.stageW = w; state.stageH = h;
  }

  /* ---------- trajectory meshes ---------- */
  function disposeGroup(g) {
    while (g.children.length) {
      var c = g.children.pop();
      c.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) { if (Array.isArray(o.material)) o.material.forEach(function (m) { if (m.map && m.map.isCanvasTexture) m.map.dispose(); m.dispose(); }); else { if (o.material.map && o.material.map.isCanvasTexture) o.material.map.dispose(); o.material.dispose(); } } });
    }
  }
  function v3(x, y, z) { return new T.Vector3(x, y, z || 0); }

  function rebuildTrajectories() {
    if (!renderer) return;
    disposeGroup(groupTraj);
    var sim = state.simA, simB = state.simB, q = sim.q;
    var scaleBall = Math.max(1.6, Math.min(12, 0.20 / Math.max(0.015, q.radius)));
    ballA.scale.setScalar(scaleBall);
    ballB.scale.setScalar(Math.max(1.6, Math.min(12, 0.20 / Math.max(0.015, simB.q.radius))));
    ballB.visible = state.compare;
    var maxRange = Math.max(sim.vacuum.R, sim.R, sim.q.physics === 'ideal' ? 0 : sim.vacuum.R, 5);
    function curveLine(rows, color, width, dashed, opacity) {
      var pts = [];
      var step = Math.max(1, Math.floor(rows.length / (state.quality.current === 'low' ? 40 : 120)));
      for (var i = 0; i < rows.length; i += step) pts.push(v3(rows[i].x, Math.max(0.02, rows[i].y), 0));
      var lastR = rows[rows.length - 1]; if (pts.length === 0 || pts[pts.length - 1].distanceTo(v3(lastR.x, Math.max(0.02, lastR.y), 0)) > 0.01) pts.push(v3(lastR.x, Math.max(0.02, lastR.y), 0));
      if (pts.length < 2) return null;
      var curve = new T.CatmullRomCurve3(pts);
      if (dashed) {
        var g = new T.BufferGeometry().setFromPoints(pts);
        var line = new T.Line(g, new T.LineDashedMaterial({ color: color, dashSize: 0.9, gapSize: 0.65, transparent: true, opacity: opacity == null ? 0.6 : opacity }));
        line.computeLineDistances(); groupTraj.add(line); return line;
      }
      var tube = new T.Mesh(new T.TubeGeometry(curve, Math.min(220, pts.length * 2), width, 5, false), new T.MeshBasicMaterial({ color: color, transparent: opacity != null && opacity < 1, opacity: opacity == null ? 1 : opacity }));
      groupTraj.add(tube); return tube;
    }
    // vacuum comparison (dashed)
    var vacRows = [];
    var vi = sim.vacuum;
    for (var k = 0; k <= 80; k++) {
      var tt = vi.T * k / 80, a = S.rad(q.angle);
      var vx = q.speed * Math.cos(a), vy0 = q.speed * Math.sin(a);
      vacRows.push({ t: tt, x: vx * tt, y: Math.max(0, q.height + vy0 * tt - 0.5 * q.gravity * tt * tt) });
    }
    if (q.physics === 'realistic' || state.compare) curveLine(vacRows, 0xdfe8ff, 0.03, true, 0.55);
    trajA = curveLine(sim.rows, 0xffd16d, 0.085, false, 1);
    if (sim.bounces && sim.bounces.length) sim.bounces.forEach(function (b) { curveLine(b.rows, 0xffb347, 0.055, false, 0.8); });
    if (state.compare) {
      if (simB.q.physics === 'realistic') {
        var vb = simB.vacuum, vbRows = [], ab = S.rad(simB.q.angle);
        for (var j = 0; j <= 60; j++) { var tb = vb.T * j / 60, vxb = simB.q.speed * Math.cos(ab), vyb = simB.q.speed * Math.sin(ab); vbRows.push({ t: tb, x: vxb * tb, y: Math.max(0, simB.q.height + vyb * tb - 0.5 * simB.q.gravity * tb * tb) }); }
        curveLine(vbRows, 0xbba8ff, 0.025, true, 0.4);
      }
      trajB = curveLine(simB.rows, 0xa98bff, 0.075, false, 1);
      if (simB.bounces && simB.bounces.length) simB.bounces.forEach(function (b) { curveLine(b.rows, 0x8f6cff, 0.05, false, 0.75); });
    }
    // launch line / ground lamp
    // impact rings
    function ringAt(x, z, color, r) {
      var m = new T.Mesh(new T.RingGeometry(r * 0.65, r, 28), new T.MeshBasicMaterial({ color: color, side: T.DoubleSide, transparent: true, opacity: 0.85 }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.055, z || 0); groupTraj.add(m); return m;
    }
    impactMarkA = ringAt(sim.R, 0, 0xffd16d, 0.9);
    if (state.compare) impactMarkB = ringAt(simB.R, 0, 0xa98bff, 0.9);
    // release marker
    var rel = new T.Mesh(new T.RingGeometry(0.22, 0.3, 24), new T.MeshBasicMaterial({ color: 0x6fe8ff, side: T.DoubleSide })); rel.position.set(0, q.height, 0); rel.rotation.y = Math.PI / 2; groupTraj.add(rel);
    // apex vertical dashed line
    var apexY = sim.H, apexX = 0, apexT = 0;
    for (var a2 = 0; a2 < sim.rows.length; a2++) if (sim.rows[a2].y >= apexY - 1e-9) { apexX = sim.rows[a2].x; apexT = sim.rows[a2].t; break; }
    sim._apex = { x: apexX, y: apexY, t: apexT };
    state._labels = { apexA: { x: apexX, y: apexY, z: 0 } };
    buildLabelHtml();
    state._ballScale = scaleBall;
  }

  function buildLabelHtml() {
    labelLayer.innerHTML = '<div class="mgf-label apex" data-l="apexA"></div><div class="mgf-label range" data-l="impactA"></div><div class="mgf-label rel" data-l="releaseA"></div><div class="mgf-label ball" data-l="ballA"></div><div class="mgf-label b apex" data-l="apexB"></div><div class="mgf-label b range" data-l="impactB"></div><div class="mgf-label b ball" data-l="ballB"></div>';
    state.labels = {};
    labelLayer.querySelectorAll('[data-l]').forEach(function (d) { state.labels[d.dataset.l] = d; });
  }

  /* =====================================================================
   * View / camera
   * ===================================================================== */
  function setView(view) {
    if (!viewBtns[view]) return;
    state.view = view;
    var threeReady = !!renderer;
    if (view !== '2d' && !threeReady) {
      // fallback: keep 2D analytical, explain why
      byId('mgfFallback').hidden = false;
      byId('mgfFallback').textContent = 'WebGL is not available on this device. Showing the precise 2D Analytical view instead; all physics is identical.';
      state.view = '2d';
    } else byId('mgfFallback').hidden = true;
    Object.keys(viewBtns).forEach(function (k) { viewBtns[k].classList.toggle('active', k === state.view); viewBtns[k].setAttribute('aria-pressed', k === state.view); });
    canvas2d.style.display = state.view === '2d' ? 'block' : 'none';
    canvas3d.style.display = state.view === '2d' ? 'none' : 'block';
    if (state.view === '2d') hideAllLabels();
    byId('mgfCamBar').style.display = state.view === '2d' ? 'none' : 'flex';
    if (envReal) envReal.visible = state.view === 'real';
    if (envConcept) envConcept.visible = state.view === '3d';
    if (scene) { scene.background = new T.Color(state.view === 'real' ? 0x0e1830 : 0x050a16); scene.fog = state.view === 'real' ? new T.FogExp2(0x9fb6c9, 0.0032) : null; }
    if (state.view === '2d') state.cam = 'analytical'; else if (!state.cam || state.cam === 'analytical') state.cam = 'orbit';
    updateCamButtons(); updateHud();
    resizeCanvases();
    snapCamera();
  }
  function setCamera(cam) {
    if (state.view === '2d') return;
    state.cam = cam; state.followCam = cam === 'follow';
    updateCamButtons(); snapCamera(); updateHud();
  }
  function updateCamButtons() {
    Object.keys(camBtns).forEach(function (k) { camBtns[k].classList.toggle('active', k === state.cam); });
  }
  function camRadius() {
    var sim = state.simA; var q = sim.q;
    var R = Math.max(sim.R, sim.vacuum.R, state.compare ? state.simB.R : 0, 4), H = Math.max(sim.H, sim.vacuum.H, state.compare ? state.simB.H : 0, 2);
    return { R: R, H: H };
  }
  function desiredCamera() {
    var c = camRadius(), sim = state.simA, R = c.R, H = c.H;
    var cx = Math.max(2, R * 0.48), cy = H * 0.55;
    if (state.cam === 'side') {
      var halfW = (R * 0.55) / Math.tan(S.rad(46 / 2));
      var d = Math.max(halfW * 1.08, (H * 1.2) / (2 * Math.tan(S.rad(46 / 2) / (state.stageW / state.stageH || 1.6))) * 1.1, 12);
      return { pos: v3(cx, Math.max(cy * 0.9, 1.6), d + 1.5), target: v3(cx, cy * 0.85, 0) };
    }
    if (state.cam === 'overhead') {
      var d2 = Math.max(R * 0.95, H * 2.2, 12);
      return { pos: v3(cx, d2 * 1.15, 0.02), target: v3(cx, 0, 0) };
    }
    if (state.cam === 'ground') return { pos: v3(-0.6, 0.42, 3.6), target: v3(R * 0.35, Math.min(H * 0.5, 2.2), 0) };
    if (state.cam === 'analytical') return { pos: v3(cx, cy * 0.9, Math.max(R * 1.0, H * 1.5, 14)), target: v3(cx, cy * 0.8, 0) };
    if (state.cam === 'follow') {
      var st = S.projectile.stateAt(sim, state.time) || { x: 0, y: 1 };
      return { pos: v3(st.x - 3.2, Math.max(1.8, st.y + 1.2), 4.6), target: v3(st.x, Math.max(0.3, st.y), 0) };
    }
    // free orbit
    var dist = Math.max(R * 1.05, H * 2.4, 14) * (state.orbit.dist || 1);
    var az = state.orbit.az, el = S.clamp(state.orbit.el, 0.08, 1.35);
    return { pos: v3(cx + Math.sin(az) * Math.cos(el) * dist, cy + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist), target: v3(cx, cy * 0.8, 0) };
  }
  function snapCamera() {
    if (!renderer) return;
    state.camGoal = desiredCamera();
    if (!state.camCur.pos) { state.camCur.pos = state.camGoal.pos.clone(); state.camCur.target = state.camGoal.target.clone(); }
    state.camCur.pos.copy(state.camGoal.pos); state.camCur.target.copy(state.camGoal.target);
    camera.position.copy(state.camCur.pos); camera.lookAt(state.camCur.target);
  }
  function updateCamera(dt) {
    if (!renderer) return;
    state.camGoal = desiredCamera();
    if (state.cam === 'follow') {
      // Follow camera tracks the ball directly, with mild smoothing to avoid jitter.
      var k = 1 - Math.exp(-dt * 9);
      state.camCur.pos.lerp(state.camGoal.pos, k); state.camCur.target.lerp(state.camGoal.target, k);
    } else {
      // Cinematic ease on camera preset changes only; free orbit applies immediately.
      var k2 = 1 - Math.exp(-dt * (state.cam === 'orbit' ? 14 : 6.5));
      state.camCur.pos.lerp(state.camGoal.pos, k2); state.camCur.target.lerp(state.camGoal.target, k2);
    }
    camera.position.copy(state.camCur.pos);
    camera.lookAt(state.camCur.target);
    // keep the free-orbit target following the trajectory scale when params change
    if (state.cam === 'orbit') { state.camCur.pos.copy(state.camGoal.pos); state.camCur.target.copy(state.camGoal.target); camera.position.copy(state.camCur.pos); camera.lookAt(state.camCur.target); }
  }

  /* pointer orbit / zoom / touch */
  function bindPointer() {
    var dragging = false, lastX = 0, lastY = 0, pinch = 0;
    var host = stage;
    if (!host || host.dataset.mgfPointer) return; host.dataset.mgfPointer = '1';
    host.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button, select, input') || state.view === '2d') return;
      if (state.cam !== 'orbit') return;
      dragging = true; lastX = e.clientX; lastY = e.clientY; host.setPointerCapture && host.setPointerCapture(e.pointerId);
      stopTour();
    });
    host.addEventListener('pointermove', function (e) {
      if (!dragging || state.cam !== 'orbit') return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY;
      state.orbit.az -= dx * 0.0065; state.orbit.el = S.clamp(state.orbit.el + dy * 0.0045, 0.06, 1.35);
      if (state.camCur.pos) { state.camCur.pos = null; snapCamera(); }
    });
    function endDrag() { dragging = false; }
    host.addEventListener('pointerup', endDrag); host.addEventListener('pointercancel', endDrag); host.addEventListener('pointerleave', endDrag);
    host.addEventListener('wheel', function (e) {
      if (state.view === '2d' || !e.target.closest('#mgfStage')) return;
      if (state.cam === 'orbit') { e.preventDefault(); state.orbit.dist = S.clamp((state.orbit.dist || 1) * (e.deltaY > 0 ? 1.08 : 0.93), 0.3, 3); }
      else if (camera) {
        e.preventDefault();
        // modest zoom by moving along view axis without leaving the ground
        var dir = new T.Vector3().subVectors(state.camCur.target, camera.position).normalize();
        var nudge = e.deltaY > 0 ? -1 : 1;
        var np = camera.position.clone().addScaledVector(dir, nudge * Math.max(1, camRadius().R * 0.04));
        np.y = Math.max(0.3, np.y); state.camCur.pos.copy(np);
        camera.position.copy(np); camera.lookAt(state.camCur.target);
      }
    }, { passive: false });
  }

  /* =====================================================================
   * 2D Analytical renderer (Canvas 2D) — exact scales and annotations
   * ===================================================================== */
  function niceStep(range, target) {
    var raw = range / (target || 6), mag = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
    var n = raw / mag; var step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10; return step * mag;
  }
  function draw2D() {
    var ctx = ctx2d, w = state.stageW || 800, h = state.stageH || 500;
    if (!ctx || !state.simA) return;
    var sim = state.simA, simB = state.simB, q = sim.q;
    ctx.clearRect(0, 0, w, h);
    var g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#08152b'); g.addColorStop(0.6, '#060e1e'); g.addColorStop(1, '#03060f');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    var small = w < 560;
    var titleY = small ? 98 : 68, subY = small ? 112 : 83;
    var L = small ? 40 : 70, Rm = small ? 30 : 36, T0 = small ? 134 : 120, B0 = small ? 74 : 58;
    var pw = Math.max(50, w - L - Rm), ph = Math.max(50, h - T0 - B0);
    var maxX = Math.max(sim.R, sim.vacuum.R, state.compare ? simB.R : 0, 5) * 1.1;
    var maxY = Math.max(sim.H, sim.vacuum.H, state.compare ? simB.H : 0, 2) * 1.22;
    var stepX = niceStep(maxX, small ? 4 : 7), stepY = niceStep(maxY, small ? 4 : 5);
    maxX = Math.ceil(maxX / stepX) * stepX; maxY = Math.ceil(maxY / stepY) * stepY;
    function X(x) { return L + x / maxX * pw; }
    function Y(y) { return T0 + ph - y / maxY * ph; }
    // grid
    ctx.font = '600 ' + (small ? 10 : 11) + 'px ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(120,160,220,.13)'; ctx.lineWidth = 1;
    for (var gx = 0; gx <= maxX + 1e-9; gx += stepX) {
      var xp = X(gx); ctx.beginPath(); ctx.moveTo(xp, T0); ctx.lineTo(xp, T0 + ph); ctx.stroke();
      ctx.fillStyle = '#8fa9cc'; ctx.textAlign = 'center'; ctx.fillText(gx.toFixed(stepX < 1 ? 1 : 0), xp, T0 + ph + 16);
    }
    for (var gy = 0; gy <= maxY + 1e-9; gy += stepY) {
      var yp = Y(gy); ctx.beginPath(); ctx.moveTo(L, yp); ctx.lineTo(L + pw, yp); ctx.stroke();
      ctx.fillStyle = '#8fa9cc'; ctx.textAlign = 'right'; ctx.fillText(gy.toFixed(stepY < 1 ? 1 : 0), L - 10, yp);
    }
    // axes
    ctx.strokeStyle = 'rgba(160,200,255,.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(L, T0); ctx.lineTo(L, T0 + ph); ctx.moveTo(L, T0 + ph); ctx.lineTo(L + pw, T0 + ph); ctx.stroke();
    ctx.fillStyle = '#b9cbe6'; ctx.textAlign = 'left'; ctx.fillText('height (m)', L + 4, T0 - 12); ctx.textAlign = 'right'; ctx.fillText('range (m)', L + pw, T0 - 12);

    function path(rows, color, width, dash, alpha) {
      ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.lineJoin = 'round'; ctx.beginPath();
      var step = Math.max(1, Math.floor(rows.length / 400));
      for (var i = 0; i < rows.length; i += step) { var p = rows[i]; if (i === 0) ctx.moveTo(X(p.x), Y(p.y)); else ctx.lineTo(X(p.x), Y(p.y)); }
      var lr = rows[rows.length - 1]; ctx.lineTo(X(lr.x), Y(lr.y)); ctx.stroke(); ctx.restore();
    }
    // vacuum reference
    var vacRows = [];
    if (q.physics === 'realistic' || state.compare) {
      var a = S.rad(q.angle), vx = q.speed * Math.cos(a), vy = q.speed * Math.sin(a);
      for (var k = 0; k <= 160; k++) { var tt = sim.vacuum.T * k / 160; vacRows.push({ x: vx * tt, y: Math.max(0, q.height + vy * tt - 0.5 * q.gravity * tt * tt) }); }
      path(vacRows, '#dfe8ff', 1.5, [7, 6], 0.55);
    }
    if (state.compare) {
      path(simB.rows, '#a98bff', 2.4, [], 0.95);
      (simB.bounces || []).forEach(function (b) { path(b.rows, '#8f6cff', 1.8, [], 0.75); });
    }
    path(sim.rows, '#ffd16d', 3.2, [], 1);
    (sim.bounces || []).forEach(function (b) { path(b.rows, '#ffb347', 2.2, [], 0.9); });
    // release marker
    ctx.strokeStyle = '#6fe8ff'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(X(0), Y(q.height), 5, 0, 6.3); ctx.stroke();
    ctx.fillStyle = '#6fe8ff'; ctx.textAlign = 'left'; ctx.font = '700 ' + (small ? 10 : 11) + 'px system-ui'; ctx.fillText('release', X(0) + 8, Y(q.height) - 10);
    // apex annotation
    var ap = sim._apex || { x: 0, y: sim.H };
    ctx.save(); ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(255,209,109,.75)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(X(ap.x), Y(ap.y)); ctx.lineTo(X(ap.x), Y(0)); ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#ffd16d'; ctx.textAlign = 'center'; ctx.font = '800 ' + (small ? 10 : 12) + 'px ui-monospace, monospace';
    ctx.fillText('H = ' + fmt(sim.H) + ' m', X(ap.x), Math.max(T0 + 8, Y(ap.y) - 12));
    // impact annotation
    ctx.strokeStyle = '#ffd16d'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(X(sim.R), Y(0), 6, 0, 6.3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(X(sim.R), Y(0)); ctx.lineTo(X(sim.R), Y(0) + 18); ctx.stroke();
    ctx.fillStyle = '#ffe1a1'; ctx.textAlign = 'right'; ctx.fillText('R = ' + fmt(sim.R) + ' m', S.clamp(X(sim.R) - 6, L + 70, L + pw), Y(0) + 32);
    if (state.compare) {
      ctx.strokeStyle = '#a98bff'; ctx.beginPath(); ctx.arc(X(simB.R), Y(0), 5, 0, 6.3); ctx.stroke();
      ctx.fillStyle = '#c7b4ff'; ctx.textAlign = 'left'; ctx.fillText('B · R = ' + fmt(simB.R) + ' m', S.clamp(X(simB.R) + 6, L + 6, L + pw - 86), Y(0) + 46);
    }
    // current state + vectors
    var cur = S.projectile.stateAt(sim, state.time) || { x: 0, y: 0, vx: 0, vy: 0 };
    var bx = X(cur.x), by = Y(cur.y);
    ctx.fillStyle = 'rgba(255,209,109,.25)'; ctx.beginPath(); ctx.arc(bx, by, 14, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ffd16d'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(bx, by, 6.5, 0, 6.3); ctx.fill(); ctx.stroke();
    // velocity vector: screen scale 1 m/s = 0.5 m in world mapping
    var vScale = Math.min(pw / maxX, ph / maxY) * 0.55;
    function arrow(x1, y1, x2, y2, color, label, dash) {
      var len = Math.hypot(x2 - x1, y2 - y1); if (len < 3) return;
      ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2; ctx.setLineDash(dash || []);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
      var ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - Math.cos(ang - 0.42) * 8, y2 - Math.sin(ang - 0.42) * 8); ctx.lineTo(x2 - Math.cos(ang + 0.42) * 8, y2 - Math.sin(ang + 0.42) * 8); ctx.closePath(); ctx.fill();
      if (label) { ctx.font = '800 ' + (small ? 9 : 10) + 'px ui-monospace, monospace'; ctx.textAlign = 'left'; ctx.fillText(label, x2 + 5, y2 - 5); }
      ctx.restore();
    }
    arrow(bx, by, bx + cur.vx * vScale, by, '#6fe8ff', 'vₓ ' + fmt(cur.vx, 1), []);
    arrow(bx, by, bx, by - cur.vy * vScale, '#74ffcd', 'vᵧ ' + fmt(cur.vy, 1), []);
    arrow(bx, by, bx + cur.vx * vScale, by - cur.vy * vScale, '#ffffff', '|v| ' + fmt(Math.hypot(cur.vx, cur.vy), 1), [3, 3]);
    // gravity vector
    arrow(bx, by, bx, by + Math.min(48, ph * 0.16), '#ff8fbc', 'g', []);
    // current time tag
    ctx.fillStyle = 'rgba(5,12,24,.78)'; var tag = 't = ' + fmt(state.time, 2) + ' s   x = ' + fmt(cur.x) + ' m   y = ' + fmt(cur.y) + ' m'; ctx.font = '700 ' + (small ? 10 : 11) + 'px ui-monospace, monospace';
    var tw = ctx.measureText(tag).width + 16; var tx = L + 10; var ty = T0 + 18;
    ctx.beginPath(); if (ctx.roundRect) { ctx.roundRect(tx, ty - 11, tw, 22, 7); ctx.fill(); } else ctx.fillRect(tx, ty - 11, tw, 22);
    ctx.fillStyle = '#dff0ff'; ctx.textAlign = 'left'; ctx.fillText(tag, tx + 8, ty);
    // title/legend
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#f2f7ff'; ctx.font = '800 ' + (small ? 12 : 15) + 'px system-ui';
    ctx.fillText(small ? ('2D ANALYTICAL · ' + (q.physics === 'ideal' ? 'IDEAL MODEL' : 'RK4 + DRAG')) : ('ANALYTICAL VIEW · ' + (q.physics === 'ideal' ? 'IDEAL CLOSED-FORM MODEL' : 'REALISTIC RK4 MODEL')), L, titleY);
    ctx.font = '600 ' + (small ? 9.5 : 11) + 'px ui-monospace, monospace'; ctx.fillStyle = '#93a9c7';
    ctx.fillText(small ? (q.physics === 'ideal' ? 'y = h + x tanθ − g x² / (2v₀²cos²θ)' : 'RK4 · dt = 1/240 s · drag + Magnus') : (q.physics === 'ideal' ? 'y = h + x·tanθ − g x² / (2 v₀² cos²θ)   (no drag, flat ground)' : 'm a = m g + F_drag(v − w) + F_Magnus(ω × v_rel)   · RK4, dt = 1/240 s'), L, subY);
    if (!small) {
      // legend top-right (desktop)
      ctx.textAlign = 'right'; ctx.font = '700 11px ui-monospace, monospace'; ctx.fillStyle = '#ffd16d'; ctx.fillText('— actual path', L + pw, titleY);
      if (q.physics === 'realistic' || state.compare) { ctx.fillStyle = '#dfe8ff'; ctx.fillText('- - vacuum reference', L + pw, titleY + 15); }
      if (state.compare) { ctx.fillStyle = '#a98bff'; ctx.fillText('— delivery B', L + pw, titleY + 30); }
    }
  }

  /* =====================================================================
   * HTML labels in 3D view
   * ===================================================================== */
  function project(p) {
    if (!camera || !renderer) return null;
    var v = new T.Vector3(p.x, p.y, p.z || 0).project(camera);
    if (v.z > 1) return null;
    var r = stage.getBoundingClientRect();
    return { x: (v.x * 0.5 + 0.5) * r.width, y: (-v.y * 0.5 + 0.5) * r.height, visible: v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1 };
  }
  function placeLabel(node, screen) {
    if (!node) return;
    if (!screen || !screen.visible || state.view === '2d') { node.style.display = 'none'; return; }
    node.style.display = 'block';
    node.style.transform = 'translate(' + Math.round(screen.x) + 'px,' + Math.round(screen.y) + 'px)';
  }
  function hideAllLabels() { if (state.labels) Object.keys(state.labels).forEach(function (k) { if (state.labels[k]) state.labels[k].style.display = 'none'; }); }
  function updateLabels() {
    if (state.view === '2d' || !renderer) { hideAllLabels(); return; }
    var lab = state.labels, sim = state.simA;
    var cur = S.projectile.stateAt(sim, state.time) || { x: 0, y: 0 };
    placeLabel(lab.apexA, project({ x: (sim._apex || {}).x || 0, y: sim.H, z: 0 })); if (lab.apexA) lab.apexA.textContent = 'Apex · H = ' + fmt(sim.H) + ' m';
    placeLabel(lab.impactA, project({ x: sim.R, y: 0, z: 0 })); if (lab.impactA) lab.impactA.textContent = 'A · R = ' + fmt(sim.R) + ' m · T = ' + fmt(sim.T) + ' s';
    placeLabel(lab.releaseA, project({ x: 0, y: sim.q.height, z: 0 })); if (lab.releaseA) lab.releaseA.textContent = 'Release · h = ' + fmt(sim.q.height) + ' m';
    placeLabel(lab.ballA, project({ x: cur.x, y: cur.y, z: 0 })); if (lab.ballA) lab.ballA.textContent = 'A · v = ' + fmt(Math.hypot(cur.vx, cur.vy), 1) + ' m/s';
    if (state.compare) {
      var sb = state.simB, cb = S.projectile.stateAt(sb, state.time) || { x: 0, y: 0 };
      placeLabel(lab.apexB, project({ x: (sb._apex || {}).x || 0, y: sb.H, z: 0 })); if (lab.apexB) lab.apexB.textContent = 'B apex · H = ' + fmt(sb.H) + ' m';
      placeLabel(lab.impactB, project({ x: sb.R, y: 0, z: 0 })); if (lab.impactB) lab.impactB.textContent = 'B · R = ' + fmt(sb.R) + ' m';
      placeLabel(lab.ballB, project({ x: cb.x, y: cb.y, z: 0 })); if (lab.ballB) lab.ballB.textContent = 'B · v = ' + fmt(Math.hypot(cb.vx, cb.vy), 1) + ' m/s';
    } else { placeLabel(lab.apexB, null); placeLabel(lab.impactB, null); placeLabel(lab.ballB, null); }
  }

  /* =====================================================================
   * Ball placement and spin
   * ===================================================================== */
  function resetBallRotation() { if (ballA) ballA.userData.spinQ = null; }
  function spinAxis(q) {
    if (!T) return null;
    var az = S.rad(q.spinAz), el = S.rad(q.spinEl);
    return new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
  }
  function placeBall(ball, sim, time, forceHide) {
    if (!ball) return;
    if (forceHide) { ball.visible = false; return; }
    var st = S.projectile.stateAt(sim, time);
    if (!st) { ball.visible = false; return; }
    ball.visible = true;
    ball.position.set(st.x, st.y, 0);
    if (!ball.userData.baseScale) ball.userData.baseScale = ball.scale.x;
    // rotation from spin rate (deterministic in simulation time)
    var omega = Math.abs(sim.q.spinRpm) * 2 * Math.PI / 60 * Math.sign(sim.q.spinRpm || 0);
    var axis = spinAxis(sim.q) || new T.Vector3(0, 0, 1);
    ball.quaternion.setFromAxisAngle(axis, omega * time);
    // make the marker face the camera
    var marker = ball.userData.marker;
    if (marker) marker.quaternion.copy(camera.quaternion);
  }

  /* =====================================================================
   * Readouts
   * ===================================================================== */
  function metric(label, value, cls) { return '<div class="mgf-metric ' + (cls || '') + '"><small>' + label + '</small><b>' + value + '</b></div>'; }
  function simSummary(sim, tag) {
    var st = S.projectile.stateAt(sim, state.time) || { x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, ke: 0, pe: 0, speed: 0 };
    var q = sim.q;
    var h = '<div class="mgf-sim-block ' + (tag === 'B' ? 'b' : 'a') + '">';
    if (state.compare) h += '<h3 class="mgf-block-title">Delivery ' + tag + ' <span>' + (q.physics === 'ideal' ? 'IDEAL' : 'REALISTIC') + '</span></h3>';
    h += '<div class="mgf-metrics">';
    h += metric('Current time', fmt(state.time) + ' s');
    h += metric('Position (x, y)', fmt(st.x) + ', ' + fmt(st.y) + ' m');
    h += metric('Velocity', fmt(Math.hypot(st.vx, st.vy)) + ' m/s');
    h += metric('Horizontal vₓ', fmt(st.vx) + ' m/s');
    h += metric('Vertical vᵧ', fmt(st.vy) + ' m/s');
    h += metric('Acceleration', fmt(Math.hypot(st.ax, st.ay)) + ' m/s²');
    h += metric('Max height H', fmt(sim.H) + ' m');
    h += metric('Time of flight T', fmt(sim.T) + ' s');
    h += metric('Range R', fmt(sim.R) + ' m');
    h += metric('Impact velocity', fmt(sim.impact.speed) + ' m/s');
    h += metric('Current KE', fmt(st.ke, 2) + ' J');
    h += metric('Current PE', fmt(st.pe, 2) + ' J');
    h += metric('Energy (KE + PE)', fmt((st.ke || 0) + (st.pe || 0), 2) + ' J');
    h += '</div>';
    if (q.physics === 'realistic' || state.compare) {
      h += '<div class="mgf-compare-row">';
      h += '<div><small>Vacuum range</small><b>' + fmt(sim.vacuum.R) + ' m</b></div>';
      var diff = sim.R - sim.vacuum.R;
      h += '<div><small>' + (q.physics === 'ideal' ? 'Model' : 'Aerodynamic effect') + '</small><b>' + (q.physics === 'ideal' ? 'Closed form' : (diff <= 0 ? '−' : '+') + fmt(Math.abs(diff)) + ' m (' + fmt(Math.abs(diff) / Math.max(1e-9, sim.vacuum.R) * 100, 1) + '%)') + '</b></div>';
      h += '</div>';
    }
    h += '</div>';
    return h;
  }
  function updateReadouts(force) {
    if (!readouts || !state.simA) return;
    var html = simSummary(state.simA, 'A');
    if (state.compare) html += simSummary(state.simB, 'B');
    // comparison delta
    if (state.compare) {
      var a = state.simA, b = state.simB;
      html += '<div class="mgf-delta"><h3>A vs B</h3><p>Range difference: <b>' + (b.R >= a.R ? '+' : '−') + fmt(Math.abs(b.R - a.R)) + ' m</b> · Apex difference: <b>' + (b.H >= a.H ? '+' : '−') + fmt(Math.abs(b.H - a.H)) + ' m</b> · Impact speed difference: <b>' + (b.impact.speed >= a.impact.speed ? '+' : '−') + fmt(Math.abs(b.impact.speed - a.impact.speed)) + ' m/s</b></p></div>';
    }
    // compact labels in stage HUD
    readouts.innerHTML = html;
    var active = S.projectile.normalize(activeParams());
    explainBox.textContent = S.projectile.explain(state.active === 'A' ? state.simA : state.simB);
    var notes = (state.active === 'A' ? state.simA : state.simB).assumptions;
    var extra = '<p><b>Visual scale:</b> ball drawn ×' + fmt(state._ballScale || 1, 1) + ' larger than its true ' + fmt(active.radius * 2000, 1) + ' mm diameter so it stays visible across the ground. All calculations use the true radius. Trajectory line thickness is also exaggerated. Pitch, stumps and ground follow regulation proportions; the boundary rope is an illustrative 68 m circle.</p>';
    byId('mgfAssumptions').innerHTML = '<ul>' + notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' + extra;
    var extraOld = state.active === 'A' ? (state.active === 'B' ? '' : '') : '';
    void extraOld;
  }
  function updateHud() {
    if (!root) return;
    var v = (VIEWS.find(function (x) { return x.id === state.view; }) || {}).label || state.view;
    var c = (CAMERAS.find(function (x) { return x.id === state.cam; }) || {}).label || state.cam;
    byId('mgfHudView').textContent = v.toUpperCase() + ' · ' + (state.view === '2d' ? 'EXACT SCALES' : c.toUpperCase());
    var qa = state.simA ? state.simA.q : null;
    byId('mgfHudModel').textContent = qa ? (qa.physics === 'ideal' ? 'Ideal model · gravity only' : 'Realistic model · RK4 + drag' + (Math.abs(qa.spinRpm) > 0 ? ' + Magnus (qualitative)' : '')) : '';
    var qname = state.quality ? state.quality.current : '—';
    byId('mgfHudQuality').textContent = 'QUALITY ' + String(qname).toUpperCase();
    byId('mgfHudFps').textContent = state.quality ? Math.round(state.quality.fps) + ' FPS' : '';
    if (timeLabel) timeLabel.textContent = 't = ' + fmt(state.time) + ' s / ' + fmt(state.total) + ' s';
    if (timeSlider && doc.activeElement !== timeSlider) timeSlider.value = state.time;
  }

  /* =====================================================================
   * Animation loop (runs only while the lab is open)
   * ===================================================================== */
  var raf = 0;
  function frame(now) {
    if (!state.open) { raf = 0; return; }
    raf = requestAnimationFrame(frame);
    var dtReal = state.lastTs ? Math.min(0.06, (now - state.lastTs) / 1000) : 0;
    state.lastTs = now;
    if (state.playing) {
      state.time += dtReal * state.timeScale;
      if (state.time >= state.total) { state.time = state.total; state.playing = false; updatePlayUi(); }
    }
    if (state.quality) state.quality.sample(now);
    if (state.tour) tourTick(now);
    if (state.view === '2d') {
      draw2D();
    } else if (renderer) {
      updateCamera(dtReal);
      placeBall(ballA, state.simA, state.time, false);
      placeBall(ballB, state.simB, state.time, !state.compare);
      // hide trajectory objects appropriately
      renderer.render(scene, camera);
      updateLabels();
    }
    if (now - state.lastReadout > 90) { state.lastReadout = now; updateReadouts(); updateHud(); }
    updateTimeSliderThrottled();
  }
  function updateTimeSliderThrottled() {
    if (timeSlider && doc.activeElement !== timeSlider) timeSlider.value = state.time;
    if (timeLabel) timeLabel.textContent = 't = ' + fmt(state.time) + ' s / ' + fmt(state.total) + ' s';
  }
  function replayVisuals() {
    if (!renderer) { if (state.view !== '2d') setView('2d'); return; }
    rebuildTrajectories(); snapCamera();
  }

  /* =====================================================================
   * Realistic Blender assets (lazy: only after the lab opens)
   * ===================================================================== */
  var labKitPromise = null;
  function labLod() {
    var q = state.quality ? state.quality.current : 'high';
    if (q === 'low') return null;            // low-end / reduced quality -> procedural meshes only
    return q === 'medium' ? 'lod1' : 'lod0';
  }
  function scheduleLabAssets() {
    if (labKitPromise || !window.MathGemAssets || !window.MathGemAssets.shouldUseGLB()) return;
    var lod = labLod(); if (!lod) { labAssets.state = 'fallback'; labAssets.lod = null; return; }
    labAssets.state = 'loading'; labAssets.lod = lod;
    labKitPromise = new Promise(function (resolve) {
      setTimeout(function () {
        if (!ballA || !scene) { labAssets.state = 'fallback'; resolve(false); return; }
        var A = window.MathGemAssets;
        var opts = { lod: lod === 'lod1' ? 'low' : 'high', envMapIntensity: 1.05 };
        function done(id, fn) {
          return A.load(id, opts).then(function (g) { fn(g); labAssets.loaded.push(id); }).catch(function (e) {
            labAssets.failed.push(id + ': ' + ((e && e.message) || e));
          });
        }
        var jobs = [
          done('cricket_ball', function (g) {
            A.hideProcedural(ballA, ['ball-marker']);
            g.name = 'blender-ball-a'; ballA.add(g);
          }),
          done('cricket_ball', function (g) {
            A.hideProcedural(ballB, ['ball-marker']);
            A.recolourLeather(g, [22, 46, 112], [126, 168, 255]);   // Delivery B keeps its blue identity
            g.name = 'blender-ball-b'; ballB.add(g);
          }),
          done('cricket_stumps', function (g) {
            if (stRealA) { A.hideProcedural(stRealA); g.name = 'blender-stumps-a'; stRealA.add(g); }
          }),
          done('cricket_stumps', function (g) {
            if (stRealB) { A.hideProcedural(stRealB); g.name = 'blender-stumps-b'; stRealB.add(g); }
          }),
          done('cricket_pitch', function (g) {
            if (pitchMesh) {
              pitchMesh.visible = false;
              g.name = 'blender-pitch'; g.position.set(10.06, 0.028, 0); envReal.add(g);
            }
          })
        ];
        Promise.all(jobs).then(function () {
          labAssets.state = labAssets.loaded.length ? (labAssets.failed.length ? 'partial' : 'ready') : 'fallback';
          resolve(labAssets.state);
        });
      }, 220);
    });
    return labKitPromise;
  }

  /* =====================================================================
   * Open / close
   * ===================================================================== */
  function open(view) {
    if (!root) buildDom();
    if (!state.simA) { state.quality = null; if (!initThree()) { /* 2D fallback */ } refreshSim(); }
    root.classList.add('open'); root.hidden = false;
    state.open = true; doc.body.classList.add('mgf-open', 'mgf-lab-open');
    if (view && viewBtns[view]) setView(view); else setView(state.view);
    if (state.view !== '2d') scheduleLabAssets();
    resizeCanvases(); snapCamera(); updateTabs(); updatePlayUi(); updateReadouts(); updateHud();
    if (!state.playing) { state.playing = true; state.time = 0; playFromStart(); }
    state.lastTs = 0;
    if (!raf) raf = requestAnimationFrame(frame);
    try { byId('mgfClose').focus({ preventScroll: true }); } catch (e) { }
  }
  function playFromStart() { state.time = 0; state.playing = true; updatePlayUi(); }
  function close() {
    if (!state.open) return;
    stopTour(); stopRecording();
    state.open = false; state.playing = false;
    root.classList.remove('open'); root.hidden = true;
    doc.body.classList.remove('mgf-open', 'mgf-showcase', 'mgf-lab-open');
    state.showcase = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (doc.fullscreenElement) doc.exitFullscreen && doc.exitFullscreen().catch(function () { });
  }
  function toggleShowcase() {
    state.showcase = !state.showcase;
    root.classList.toggle('showcase', state.showcase);
    byId('mgfKeys').hidden = !state.showcase;
    if (state.showcase && !doc.fullscreenElement) { try { root.requestFullscreen && root.requestFullscreen().catch(function () { }); } catch (e) { } }
  }
  function toggleFullscreen() {
    if (!doc.fullscreenElement) { try { root.requestFullscreen && root.requestFullscreen().catch(function () { }); } catch (e) { } }
    else { try { doc.exitFullscreen && doc.exitFullscreen(); } catch (e) { } }
  }

  /* =====================================================================
   * Keyboard, tour, presets
   * ===================================================================== */
  function bindKeys() {
    doc.addEventListener('keydown', function (e) {
      if (!state.open) return;
      var tag = (e.target && e.target.tagName) || '';
      if (/INPUT|SELECT|TEXTAREA/.test(tag)) return;
      if (e.key === 'Escape') { if (state.shareOpen) closeShare(); else if (state.showcase) toggleShowcase(); else close(); return; }
      if (e.key === ' ') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'r' || e.key === 'R') replay();
      else if (e.key === 'h' || e.key === 'H') toggleShowcase();
      else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
      else if (e.key === 's' || e.key === 'S') screenshot();
      else if (e.key === 'ArrowLeft') step(-0.05);
      else if (e.key === 'ArrowRight') step(0.05);
      else if (e.key === 'v' || e.key === 'V') { var order = ['2d', '3d', 'real']; setView(order[(order.indexOf(state.view) + 1) % 3]); }
      else if (e.key === 'c' || e.key === 'C') { state.compare = !state.compare; updateTabs(); refreshSim(); }
      else if (/^[1-6]$/.test(e.key)) { var c = CAMERAS[+e.key - 1]; if (c && state.view !== '2d') setCamera(c.id); }
    });
  }

  var TOUR = [
    { caption: 'A cricket ball leaves the hand at release height with a chosen speed and angle. The solid amber path is the calculated flight.', view: 'real', cam: 'orbit', preset: 'cricket', rate: 0.6 },
    { caption: 'Ideal model: gravity only. The dashed line is the vacuum parabola y = h + x·tanθ − g x²/(2v₀²cos²θ).', view: 'real', cam: 'side', physics: 'ideal', rate: 0.8 },
    { caption: 'Realistic model: quadratic air drag uses relative air velocity. Turn on backspin to add the qualitative Magnus lift term.', view: 'real', cam: 'follow', physics: 'realistic', preset: 'spin', rate: 0.5 },
    { caption: 'Compare two deliveries: A (amber) against B (violet). Deltas in range, apex and impact speed appear in Live measurements.', view: 'real', cam: 'orbit', compare: true, rate: 0.7 },
    { caption: '2D Analytical view: the same simulation state with exact scales, axes, vectors and measurements.', view: '2d', rate: 0.8 },
    { caption: '3D Conceptual view: rotate and zoom to see how horizontal and vertical motion combine.', view: '3d', cam: 'orbit', rate: 0.8 },
    { caption: 'Back to the Real World. Drag to orbit, scroll to zoom, and change any control. MathGem keeps the physics and the picture in sync.', view: 'real', cam: 'orbit', compare: false, preset: 'cricket', rate: 0.8 }
  ];
  function openBestOf() {
    if (window.MathGemShowcase && typeof window.MathGemShowcase.open === 'function') window.MathGemShowcase.open('projectile');
    else startTour();
  }
  function startTour() {
    stopTour();
    state.tour = { i: -1, start: performance.now(), stepMs: 7200, done: false };
    byId('mgfCaption').hidden = false;
    applyTourStep(0);
  }
  function applyTourStep(i) {
    var s = TOUR[i]; if (!s) { stopTour(); return; }
    if (s.view) setView(s.view);
    if (s.cam && state.view !== '2d') setCamera(s.cam);
    if (s.preset) applyPreset(s.preset);
    if (s.physics) { state.paramsA.physics = s.physics; syncControlValues(); refreshSim(); }
    if (s.compare != null) { state.compare = s.compare; state.active = 'A'; syncControlValues(); updateTabs(); refreshSim(); }
    if (s.rate) { state.timeScale = s.rate; byId('mgfRate').value = String(s.rate); }
    byId('mgfCaption').textContent = s.caption;
    state.time = 0; state.playing = true; state.lastTs = 0; updatePlayUi();
  }
  function tourTick(now) {
    var t = state.tour; if (!t || t.done) return;
    var idx = Math.floor((now - t.start) / t.stepMs);
    if (idx !== t.i) {
      t.i = idx;
      if (idx >= TOUR.length) { stopTour(); return; }
      t.start = now; applyTourStep(idx);
    }
  }
  function stopTour() {
    if (!state.tour) return;
    state.tour = null;
    var cap = byId('mgfCaption'); if (cap) { cap.hidden = true; cap.textContent = ''; }
  }

  /* =====================================================================
   * Sharing, QR, screenshot, recording
   * ===================================================================== */
  function round3(x) { return Math.round((+x || 0) * 1000) / 1000; }
  function compactParams(p, defaults) {
    var out = {};
    Object.keys(p).forEach(function (k) {
      if (k === 'physics' && p[k] === 'realistic') return;
      var v = k === 'physics' ? p[k] : round3(p[k]);
      if (v === defaults[k]) return;
      out[k] = v;
    });
    return out;
  }
  function expandParams(c, defaults) {
    var p = Object.assign({}, defaults, c || {});
    var n = S.projectile.normalize(p); p = Object.assign({}, defaults, n, { physics: p.physics === 'ideal' ? 'ideal' : 'realistic' });
    return p;
  }
  function encodeState() {
    var payload = {
      v: 1, view: state.view, cam: state.cam, compare: state.compare || undefined,
      active: state.active === 'B' ? 'B' : undefined, t: round3(state.time), rate: state.timeScale === 1 ? undefined : state.timeScale,
      A: compactParams(state.paramsA, DEFAULTS_A), B: state.compare ? compactParams(state.paramsB, DEFAULTS_B) : undefined
    };
    return encodeURIComponent(JSON.stringify(payload));
  }
  function buildShareUrl() { return location.origin + location.pathname + location.search + '#mgprojectile=' + encodeState(); }
  function openShare() {
    var url = buildShareUrl();
    try { history.replaceState(null, '', '#mgprojectile=' + encodeState()); } catch (e) { }
    byId('mgfShareUrl').value = url;
    byId('mgfShareOpen').href = url;
    var qrHost = byId('mgfQr'); qrHost.innerHTML = '';
    try {
      if (typeof window.qrcode === 'function') {
        var qr = window.qrcode(0, 'M'); qr.addData(url); qr.make();
        qrHost.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2 });
        var svg = qrHost.querySelector('svg'); if (svg) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR code for this experiment URL'); }
      } else qrHost.textContent = 'QR generator unavailable — copy the URL.';
    } catch (e) { qrHost.textContent = 'QR code could not be generated for this URL length.'; }
    byId('mgfModal').hidden = false; state.shareOpen = true;
  }
  function closeShare() { byId('mgfModal').hidden = true; state.shareOpen = false; }
  function copyShare() {
    var inp = byId('mgfShareUrl'); inp.select();
    var done = function () { byId('mgfCopy').textContent = 'Copied ✓'; setTimeout(function () { byId('mgfCopy').textContent = 'Copy URL'; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(inp.value).then(done, function () { try { doc.execCommand('copy'); done(); } catch (e) { } });
    else { try { doc.execCommand('copy'); done(); } catch (e) { } }
  }
  function restoreFromHash() {
    var m = /#mgprojectile=([^&]+)/.exec(location.hash || '');
    if (!m) return false;
    try {
      var data = JSON.parse(decodeURIComponent(m[1]));
      if (!data || data.v !== 1) return false;
      if (data.A) state.paramsA = expandParams(data.A, DEFAULTS_A);
      if (data.B) state.paramsB = expandParams(data.B, DEFAULTS_B);
      state.compare = !!data.compare; state.active = data.active === 'B' && state.compare ? 'B' : 'A';
      state.timeScale = [0.1, 0.25, 0.5, 1].indexOf(+data.rate) >= 0 ? +data.rate : 1;
      state.view = ['2d', '3d', 'real'].indexOf(data.view) >= 0 ? data.view : 'real';
      state.cam = ['orbit', 'side', 'overhead', 'follow', 'ground', 'analytical'].indexOf(data.cam) >= 0 ? data.cam : 'orbit';
      state.time = Math.max(0, +(data.time != null ? data.time : data.t) || 0);
      return true;
    } catch (e) { return false; }
  }

  function screenshot() {
    try {
      var out = doc.createElement('canvas');
      var source = state.view === '2d' ? canvas2d : canvas3d;
      if (state.view !== '2d' && renderer) { updateCamera(0); placeBall(ballA, state.simA, state.time, false); placeBall(ballB, state.simB, state.time, !state.compare); renderer.render(scene, camera); }
      var sw = source.width, sh = source.height;
      out.width = sw; out.height = sh;
      var ictx = out.getContext('2d');
      ictx.drawImage(source, 0, 0);
      // optional MathGem branding (bottom-right)
      ictx.fillStyle = 'rgba(4,9,20,.72)'; ictx.fillRect(sw - 340, sh - 44, 328, 32);
      ictx.fillStyle = '#f2f7ff'; ictx.font = '700 18px system-ui, sans-serif'; ictx.textAlign = 'right'; ictx.textBaseline = 'middle';
      ictx.fillText('MATHGEM · PROJECTILE LAB · mathgem.in', sw - 22, sh - 28);
      var a = doc.createElement('a'); a.download = 'mathgem-projectile-' + Math.round(state.time * 100) / 100 + 's.png'; a.href = out.toDataURL('image/png'); a.click();
      flash('Screenshot exported');
    } catch (e) { flash('Screenshot failed: ' + (e.message || e)); }
  }
  function flash(msg) {
    var d = byId('mgfCaption'); if (!d) return; d.hidden = false; d.textContent = msg;
    setTimeout(function () { if (!state.tour) { d.hidden = true; d.textContent = ''; } }, 1800);
  }
  function toggleRecord() {
    if (state.recording) { stopRecording(); return; }
    if (typeof MediaRecorder === 'undefined') { flash('Video recording is not supported by this browser'); return; }
    try {
      var source = state.view === '2d' ? canvas2d : canvas3d;
      var stream = source.captureStream(30);
      var rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm' });
      var chunks = [];
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        try {
          var blob = new Blob(chunks, { type: 'video/webm' });
          var a = doc.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'mathgem-projectile.webm'; a.click();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        } catch (e) { flash('Recording could not be saved'); }
        byId('mgfRec').textContent = 'Record'; byId('mgfRec').classList.remove('recording');
      };
      state.recorder = rec; state.recording = true; rec.start();
      byId('mgfRec').textContent = '■ Stop'; byId('mgfRec').classList.add('recording'); flash('Recording started');
    } catch (e) { flash('Recording not available: ' + (e.message || e)); }
  }
  function stopRecording() {
    if (!state.recording) return;
    try { state.recorder.stop(); } catch (e) { }
    state.recording = false; state.recorder = null;
    var b = byId('mgfRec'); if (b) { b.textContent = 'Record'; b.classList.remove('recording'); }
  }

  /* react to window changes */
  window.addEventListener('resize', function () { if (state.open) { resizeCanvases(); snapCamera(); } });
  doc.addEventListener('fullscreenchange', function () { if (state.open) setTimeout(function () { resizeCanvases(); snapCamera(); }, 80); });
  doc.addEventListener('visibilitychange', function () { if (doc.hidden && state.open) { state.playing = false; updatePlayUi(); } });

  /* =====================================================================
   * Public API + integration with the main MathGem workspace
   * ===================================================================== */
  window.MathGemProjectileLab = {
    version: '1.0.0',
    open: open, close: close, state: state,
    setView: setView, setCamera: setCamera,
    getSim: function () { return state.simA; },
    getReadout: function () { return state.simA ? S.projectile.explain(state.simA) : ''; },
    assets: function () { return labAssets; },
    startTour: startTour, stopTour: stopTour
  };

  /* Integration: when Projectile motion is active in the legacy workspace, mode tabs open the flagship lab. */
  function isProjectileActive() {
    try {
      var t = String((byId('title') && byId('title').textContent) || '');
      if (/projectile/i.test(t)) return true;
      if (window.MathGem5000 && MathGem5000.getState) { var gs = MathGem5000.getState(); if (/projectile/i.test(gs.title || '')) return true; }
    } catch (e) { }
    return false;
  }
  function installWorkspaceHooks() {
    var ws = byId('workspace'); if (!ws) return;
    doc.addEventListener('click', function (e) {
      if (!isProjectileActive()) return;
      var mode = e.target.closest && e.target.closest('.mode[data-mode]');
      if (mode) {
        e.preventDefault(); e.stopImmediatePropagation();
        var map = { '2d': '2d', '3d': '3d', 'real': 'real' };
        open(map[mode.dataset.mode] || 'real');
      }
    }, true);
    // add a launch button in the workspace topbar when projectile is selected
    var top = ws.querySelector('.topcopy'); if (top && !byId('mgfLaunch')) {
      var b = el('button', 'mgf-launch', '▶ Open 3D Projectile Lab'); b.id = 'mgfLaunch'; b.type = 'button';
      b.addEventListener('click', function () { open('real'); });
      var bar = ws.querySelector('.topbar'); if (bar) bar.appendChild(b);
    }
    // Banner under mode tabs
    var head = ws.querySelector('.visual-head');
    if (head && !byId('mgfBanner')) {
      var ban = el('div', 'mgf-banner', '<b>NEW · Flagship Lab</b><span>Projectile motion is upgraded: click <strong>2D</strong>, <strong>3D</strong> or <strong>Real World</strong> to open the new 3D laboratory with live measurements, ideal vs realistic physics and shareable URLs.</span><button type="button" id="mgfBannerOpen">Open Real World Lab →</button>');
      head.parentElement.insertBefore(ban, head.nextSibling);
      byId('mgfBannerOpen').addEventListener('click', function () { open('real'); });
    }
    // Show / hide banner depending on active model
    function syncBanner() {
      var on = isProjectileActive() && !byId('workspace').classList.contains('hidden');
      var ban = byId('mgfBanner'), btn = byId('mgfLaunch');
      if (ban) { ban.style.setProperty('display', on ? 'flex' : 'none', 'important'); ban.setAttribute('aria-hidden', on ? 'false' : 'true'); }
      if (btn) btn.style.setProperty('display', on ? '' : 'none', 'important');
    }
    new MutationObserver(syncBanner).observe(ws, { attributes: true, attributeFilter: ['class'], subtree: true, childList: true, characterData: true });
    setInterval(syncBanner, 800); syncBanner();
  }
  function boot() {
    buildDom();
    restoreFromHash();
    installWorkspaceHooks();
    if (/^#mgprojectile=/.test(location.hash)) { open(state.view); }
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();
})();

/*!
 * MathGem Hero Experience v1.0.0 — live interactive 3D hero
 * A scientific story in one loop: coordinate grid → parabola → cricket-ball flight →
 * Earth orbit → molecular structure → mathematical surface. The visitor can interact at
 * any moment (speed / angle sliders, Launch) to turn the stories into a working experiment.
 * If WebGL or Three.js is unavailable, a Canvas 2D fallback still draws a working live experiment.
 */
(function () {
  'use strict';
  var S = window.MathGemScience, V3 = window.MathGemVisual3D, T = window.THREE;
  if (!S) return;
  var doc = document;

  function byId(id) { return doc.getElementById(id); }
  function fmt(x, n) { return (Number.isFinite(+x) ? +x : 0).toFixed(n == null ? 1 : n); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  var HERO = {
    speed: 30, angle: 28, host: null, canvas: null, renderer: null, scene: null, camera: null,
    mode: 'cinematic', clock: 0, lastTs: 0, raf: 0, visible: true, built: false, three: false,
    pointer: { x: 0, y: 0, tx: 0, ty: 0 }, drag: { on: false, x: 0, az: 0 }, az: 0, azTarget: 0,
    launchT: 0, launching: false, sim: null, groups: {}, ball: null, traj: null, vac: null,
    quality: 'high', frames: 0, windowStart: 0, fps: 60
  };

  /* ---------------------------------------------------------------- */
  function buildUi(host) {
    var ui = doc.createElement('div'); ui.className = 'mg-hero-ui'; ui.setAttribute('role', 'group'); ui.setAttribute('aria-label', 'Quick projectile experiment');
    ui.innerHTML = '' +
      '<label>Speed <input type="range" id="mgHeroSpeed" min="10" max="45" step="1" value="30" aria-label="Launch speed"><output id="mgHeroSpeedOut">30 m/s</output></label>' +
      '<label>Angle <input type="range" id="mgHeroAngle" min="10" max="75" step="1" value="28" aria-label="Launch angle"><output id="mgHeroAngleOut">28°</output></label>' +
      '<span class="mg-hero-range" id="mgHeroRange">R = — m</span>' +
      '<button type="button" id="mgHeroLaunch">▶ Launch</button>' +
      '<button type="button" id="mgHeroStory">◎ Play story</button>' +
      '<button type="button" id="mgHeroAssets">◈ 3D equipment</button>';
    host.appendChild(ui);
    var tag = doc.createElement('div'); tag.className = 'mg-hero-tag'; tag.id = 'mgHeroTag'; tag.textContent = 'LIVE 3D · DRAG TO ORBIT'; host.appendChild(tag);
    var note = doc.createElement('div'); note.className = 'mg-hero-note'; note.id = 'mgHeroNote'; note.textContent = 'Live experiment: change speed and angle, then launch the cricket ball.'; host.appendChild(note);

    byId('mgHeroSpeed').addEventListener('input', function (e) { HERO.speed = +e.target.value; onInputChange(); });
    byId('mgHeroAngle').addEventListener('input', function (e) { HERO.angle = +e.target.value; onInputChange(); });
    byId('mgHeroLaunch').addEventListener('click', function () { HERO.mode = 'interactive'; HERO.launching = true; HERO.launchT = 0; HERO.azTarget = 0; syncHeroUi(); });
    byId('mgHeroStory').addEventListener('click', function () { HERO.mode = 'cinematic'; HERO.clock = 0; HERO.launching = false; syncHeroUi(); });
    var ab = byId('mgHeroAssets'); if (ab) ab.addEventListener('click', function () { if (window.MathGemAssetViewer) window.MathGemAssetViewer.open(); });
  }
  function onInputChange() {
    byId('mgHeroSpeedOut').textContent = HERO.speed + ' m/s';
    byId('mgHeroAngleOut').textContent = HERO.angle + '°';
    HERO.sim = S.projectile.simulate({ speed: HERO.speed, angle: HERO.angle, height: 1.6, physics: 'realistic' });
    byId('mgHeroRange').textContent = 'R = ' + fmt(HERO.sim.R) + ' m · H = ' + fmt(HERO.sim.H) + ' m';
    HERO.mode = 'interactive'; HERO.launching = true; HERO.launchT = 0;
    syncHeroUi();
    if (HERO.three) rebuildHeroProjectile();
    if (HERO.fallbackDraw) HERO.fallbackDraw(true);
  }
  function syncHeroUi() {
    var note = byId('mgHeroNote'), tag = byId('mgHeroTag'), launch = byId('mgHeroLaunch'), story = byId('mgHeroStory');
    if (!note) return;
    if (HERO.mode === 'interactive') {
      tag.textContent = 'LIVE EXPERIMENT · ' + HERO.speed + ' m/s · ' + HERO.angle + '°';
      note.textContent = 'Drag to orbit · change a value to re-calculate instantly. Drag the scene to look around.';
      launch.textContent = '↻ Launch again'; story.textContent = '◎ Play story';
    } else {
      tag.textContent = 'CINEMATIC · DRAG TO ORBIT';
      note.textContent = HERO.phaseText || 'One idea becomes a graph, a ball, an orbit, a molecule and a surface.';
      launch.textContent = '▶ Launch'; story.textContent = '● Story playing';
    }
  }
  function phaseCaption(pi, u) {
    var caps = [
      'A coordinate grid turns an equation into geometry.',
      'The parabola is the exact path of a projectile in a vacuum.',
      'Add speed, angle and release height: the same maths becomes a cricket-ball trajectory.',
      'Gravity shapes orbits too: Earth and satellite obey the same inverse-square law.',
      'Chemistry is geometry in 3D: bond lengths and angles follow VSEPR electron-pair repulsion.',
      'Surfaces, waves and functions: change a parameter and the whole system answers.'
    ];
    return caps[pi] || '';
  }

  /* ================================================================
   * Three.js hero
   * ================================================================ */
  function initThree(host) {
    if (!T || !V3 || !V3.hasWebGL()) return false;
    try {
      HERO.renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      HERO.renderer.setClearColor(0x000000, 0);
      HERO.renderer.outputColorSpace = T.SRGBColorSpace;
      HERO.renderer.toneMapping = T.ACESFilmicToneMapping;
      HERO.renderer.toneMappingExposure = 1.05;
      HERO.canvas = HERO.renderer.domElement; HERO.canvas.className = 'mg-hero-canvas';
      host.appendChild(HERO.canvas);
      HERO.scene = new T.Scene();
      var heroEnv = V3.studioEnvironment ? V3.studioEnvironment(HERO.renderer) : null;
      if (heroEnv) HERO.scene.environment = heroEnv;
      HERO.scene.fog = new T.FogExp2(0x050a18, 0.012);
      HERO.camera = new T.PerspectiveCamera(42, 1, 0.05, 400);
      HERO.scene.add(new T.HemisphereLight(0xa8c4ff, 0x0d1424, 1.0));
      var sun = new T.DirectionalLight(0xfff0dc, 2.2); sun.position.set(8, 14, 9); HERO.scene.add(sun);
      var rim = new T.DirectionalLight(0x7b5cff, 1.4); rim.position.set(-10, 4, -8); HERO.scene.add(rim);

      // --- Phase 0: grid + parabola ---
      var g0 = new T.Group();
      var grid = new T.GridHelper(36, 36, 0x6f86ff, 0x1d2a58); grid.material.transparent = true; grid.material.opacity = 0.7; g0.add(grid);
      var axMat = new T.LineBasicMaterial({ color: 0x6fe8ff });
      g0.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(-9, 0.02, 0), new T.Vector3(24, 0.02, 0)]), axMat));
      g0.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0, 0, -12), new T.Vector3(0, 0, 12)]), axMat));
      HERO.scene.add(g0); HERO.groups.grid = g0;

      // --- Phase 1/2: projectile + cricket ground ---
      var g1 = new T.Group();
      var grassTex = V3.grassTexture(); grassTex.wrapS = grassTex.wrapT = T.RepeatWrapping; grassTex.repeat.set(2.4, 2.4);
      var ground = new T.Mesh(new T.PlaneGeometry(20, 16), new T.MeshStandardMaterial({ map: grassTex, roughness: 0.95 }));
      ground.rotation.x = -Math.PI / 2; ground.position.set(6, -0.01, 0); g1.add(ground);
      var pitchTex = V3.pitchTexture(); pitchTex.wrapS = pitchTex.wrapT = T.RepeatWrapping;
      var pitch = new T.Mesh(new T.BoxGeometry(12, 0.04, 1.9), new T.MeshStandardMaterial({ map: pitchTex, roughness: 0.95 }));
      pitch.position.set(5.2, 0.0, 0); g1.add(pitch);
      var creaseMat = new T.MeshBasicMaterial({ color: 0xffffff });
      var crease = new T.Mesh(new T.BoxGeometry(0.05, 0.008, 1.8), creaseMat); crease.position.set(0.2, 0.03, 0); g1.add(crease);
      var st = V3.makeStumps(); st.position.set(-0.35, 0.02, 0); st.scale.setScalar(1.9); g1.add(st);
      HERO.stumps = st;
      HERO.ball = V3.makeCricketBall({ radius: 0.1, quality: 'high' }); g1.add(HERO.ball);
      g1.add(new T.AmbientLight(0xffffff, 0.35));
      HERO.scene.add(g1); HERO.groups.projectile = g1;
      HERO.groups.projectileObj = ground;

      // --- Phase 3: orbit ---
      var g2 = new T.Group();
      g2.add(V3.makeStars(500, 60));
      var earth = V3.makeEarth({ radius: 2.1 }); earth.position.set(-1.2, 0, 0); earth.rotation.z = 0.41; g2.add(earth); HERO.earth = earth;
      var orbital = new T.Group(); orbital.position.copy(earth.position); g2.add(orbital);
      var ringPts = [];
      for (var k = 0; k <= 96; k++) { var a = k / 96 * Math.PI * 2; ringPts.push(new T.Vector3(Math.cos(a) * 4.2, Math.sin(a) * 0.9, Math.sin(a) * 3.0)); }
      var ring = new T.LineLoop(new T.BufferGeometry().setFromPoints(ringPts), new T.LineBasicMaterial({ color: 0x6fe8ff, transparent: true, opacity: 0.6 })); orbital.add(ring);
      var sat = new T.Group();
      sat.add(new T.Mesh(new T.BoxGeometry(0.34, 0.22, 0.22), new T.MeshStandardMaterial({ color: 0xffd16d, metalness: 0.6, roughness: 0.3 })));
      var panel = new T.Mesh(new T.BoxGeometry(0.9, 0.02, 0.32), new T.MeshStandardMaterial({ color: 0x2c5cff, metalness: 0.4, roughness: 0.25, emissive: 0x112a88 }));
      sat.add(panel); orbital.add(sat); HERO.sat = sat; HERO.orbital = orbital;
      HERO.scene.add(g2); HERO.groups.orbit = g2;

      // --- Phase 4: molecule (water, bent 104.5°) ---
      var g3 = new T.Group();
      var O = new T.Vector3(0, 0.15, 0), H1 = new T.Vector3(1.25, -0.55, 0), H2 = new T.Vector3(-1.25, -0.55, 0);
      g3.add(V3.makeAtom(0.72, 0xff5a6e)); g3.children[0].position.copy(O);
      [H1, H2].forEach(function (p) { var h = V3.makeAtom(0.42, 0xf2f7ff); h.position.copy(p); g3.add(h); var b = V3.makeBond(new T.Vector3(0, 0, 0), p.clone().sub(O), 0.12, 0xd8e2ee); b.position.add(O); g3.add(b); });
      HERO.molecule = g3;
      HERO.scene.add(g3); HERO.groups.molecule = g3;

      // --- Phase 5: mathematical surface (wave) ---
      var g4 = new T.Group();
      var geo = new T.PlaneGeometry(14, 9, 56, 36);
      var mat = new T.MeshBasicMaterial({ color: 0x7b6cff, wireframe: true, transparent: true, opacity: 0.85 });
      var wave = new T.Mesh(geo, mat); wave.rotation.x = -Math.PI / 2.1; wave.position.y = 1.4; g4.add(wave);
      HERO.wave = wave; HERO.waveBase = geo.attributes.position.array.slice();
      var floor = new T.Mesh(new T.PlaneGeometry(16, 11), new T.MeshBasicMaterial({ color: 0x0b1740, transparent: true, opacity: 0.35 })); floor.rotation.x = -Math.PI / 2; g4.add(floor);
      HERO.scene.add(g4); HERO.groups.math = g4;

      HERO.three = true;
      HERO.sim = S.projectile.simulate({ speed: HERO.speed, angle: HERO.angle, height: 1.6, physics: 'realistic' });
      rebuildHeroProjectile();
      resizeHero();
      scheduleHeroAssets();
      return true;
    } catch (e) { console.warn('[MathGem Hero] WebGL init failed:', e); HERO.three = false; return false; }
  }

  /* ------- Blender GLB upgrade: lazy, idle-time, with procedural fallback kept ------- */
  function heroLod() {
    var cores = navigator.hardwareConcurrency || 4;
    var tier = (HERO.quality && HERO.quality.current) || 'high';
    if (tier === 'low' || cores <= 1) return null;   // low-end / reduced quality -> procedural meshes only
    return (cores <= 4 || tier === 'medium') ? 'lod1' : 'lod0';
  }
  function scheduleHeroAssets() {
    if (!window.MathGemAssets || !window.MathGemAssets.shouldUseGLB()) return;
    var lod = heroLod(); if (!lod) return;
    HERO.assets = { state: 'loading', loaded: [], failed: [] };
    setTimeout(function () { upgradeHeroAssets(lod); }, 950);   // lazy: after first paints
  }
  function upgradeHeroAssets(lod) {
    var A = window.MathGemAssets; if (!A) return;
    var opts = { lod: lod === 'lod1' ? 'low' : 'high', envMapIntensity: 1.0 };
    function ok(id) { HERO.assets.loaded.push(id); }
    function fail(id) { return function (e) { HERO.assets.failed.push(id + ': ' + ((e && e.message) || e)); }; }
    // cricket ball: keeps HERO.ball group, spin animation and marker
    A.load('cricket_ball', opts).then(function (g) {
      if (!HERO.ball) return;
      A.hideProcedural(HERO.ball, ['ball-marker']);
      g.scale.setScalar(0.1 / 0.036); g.name = 'blender-cricket-ball';
      HERO.ball.add(g); ok('cricket_ball');
    }).catch(fail('cricket_ball'));
    // stumps and bails
    A.load('cricket_stumps', opts).then(function (g) {
      if (!HERO.stumps) return;
      A.hideProcedural(HERO.stumps);
      g.name = 'blender-stumps'; HERO.stumps.add(g); ok('cricket_stumps');
    }).catch(fail('cricket_stumps'));
    // H2O molecule (bent 104.5°): real geometry replaces ball-and-stick spheres
    A.load('h2o_molecule', opts).then(function (g) {
      if (!HERO.molecule) return;
      A.hideProcedural(HERO.molecule);
      var b = A.boxOf(g), d = Math.max(b.size.x, b.size.y, b.size.z) || 1;
      g.scale.setScalar(3.15 / d);
      g.rotation.x = Math.PI / 2; g.position.set(0, 0.15, 0);
      g.name = 'blender-h2o'; HERO.molecule.add(g); ok('h2o_molecule');
    }).catch(fail('h2o_molecule'));
    // satellite in orbit phase
    A.load('satellite', opts).then(function (g) {
      if (!HERO.sat) return;
      A.hideProcedural(HERO.sat);
      var b = A.boxOf(g), d = Math.max(b.size.x, b.size.y, b.size.z) || 1;
      g.scale.setScalar(1.45 / d);
      g.name = 'blender-satellite'; HERO.sat.add(g); ok('satellite');
    }).catch(fail('satellite'));
    var check = setInterval(function () {
      if (!HERO.assets || HERO.assets.loaded.length + HERO.assets.failed.length >= 4) {
        clearInterval(check);
        if (HERO.assets) HERO.assets.state = HERO.assets.loaded.length ? (HERO.assets.failed.length ? 'partial' : 'ready') : 'fallback';
      }
    }, 250);
  }

  var HERO_SCALE = 0.115; // metres → hero scene units
  function rebuildHeroProjectile() {
    if (!HERO.three || !HERO.groups.projectile) return;
    var g = HERO.groups.projectile, sim = HERO.sim, q = sim.q;
    if (HERO.traj) { g.remove(HERO.traj); HERO.traj.geometry.dispose(); HERO.traj.material.dispose(); HERO.traj = null; }
    if (HERO.vac) { g.remove(HERO.vac); HERO.vac.geometry.dispose(); HERO.vac.material.dispose(); HERO.vac = null; }
    function toHero(x, y) { return new T.Vector3(x * HERO_SCALE, y * HERO_SCALE, 0); }
    var pts = [];
    var step = Math.max(1, Math.floor(sim.rows.length / 90));
    for (var i = 0; i < sim.rows.length; i += step) pts.push(toHero(sim.rows[i].x, Math.max(0.02, sim.rows[i].y)));
    pts.push(toHero(sim.R, 0.02));
    if (pts.length > 1) {
      var curve = new T.CatmullRomCurve3(pts);
      HERO.traj = new T.Mesh(new T.TubeGeometry(curve, 90, 0.045, 5, false), new T.MeshBasicMaterial({ color: 0xffd16d }));
      g.add(HERO.traj);
      // vacuum reference dashed
      var vp = [], a = S.rad(q.angle), vx = q.speed * Math.cos(a), vy0 = q.speed * Math.sin(a);
      for (var j = 0; j <= 60; j++) { var tt = sim.vacuum.T * j / 60; vp.push(toHero(vx * tt, Math.max(0.02, q.height + vy0 * tt - 0.5 * q.gravity * tt * tt))); }
      HERO.vac = new T.Line(new T.BufferGeometry().setFromPoints(vp), new T.LineDashedMaterial({ color: 0xdfe8ff, dashSize: 0.35, gapSize: 0.25, transparent: true, opacity: 0.55 }));
      HERO.vac.computeLineDistances(); g.add(HERO.vac);
    }
    // rescale ground to fit the range? Keep fixed hero ground (20 m wide ≈ 174 m world).
    HERO.ball.scale.setScalar(clamp(1.15 / Math.max(0.3, 0.20 / q.radius), 1, 12) * 0.9);
  }

  function updateHeroProjectile(dt) {
    if (!HERO.three || !HERO.sim) return;
    var sim = HERO.sim;
    if (HERO.launching) { HERO.launchT += dt * 0.72; if (HERO.launchT > sim.T + 0.8) HERO.launchT = 0; }
    var tt = clamp(HERO.launching ? HERO.launchT : sim.T * 0.55, 0, sim.T);
    var st = S.projectile.stateAt(sim, tt) || { x: 0, y: 1 };
    HERO.ball.position.set(st.x * HERO_SCALE, Math.max(0.04, st.y * HERO_SCALE), 0);
    var omega = Math.abs(sim.q.spinRpm) * 2 * Math.PI / 60 * Math.sign(sim.q.spinRpm || 0);
    HERO.ball.quaternion.setFromAxisAngle(new T.Vector3(0, 0, 1), omega * tt + tt * 5.2);
    if (HERO.ball.userData.marker) HERO.ball.userData.marker.quaternion.copy(HERO.camera.quaternion);
  }

  var PHASES = [
    { t: 0, name: 'grid', cam: { p: [11, 9, 15], l: [4, 2.4, 0] } },
    { t: 5.2, name: 'parabola', cam: { p: [8.5, 5.2, 12.5], l: [4.5, 2.2, 0] } },
    { t: 10.4, name: 'projectile', cam: { p: [6.8, 3.4, 9.8], l: [4.2, 1.9, 0] } },
    { t: 16.2, name: 'orbit', cam: { p: [4.8, 3.2, 9.4], l: [-1.0, 0.3, 0] } },
    { t: 22.2, name: 'molecule', cam: { p: [0.6, 0.9, 6.4], l: [0, -0.05, 0] } },
    { t: 27.4, name: 'math', cam: { p: [7, 5.2, 9.4], l: [0, 1.0, 0] } }
  ];
  var PHASE_LEN = 6.0, LOOP = PHASES.length * PHASE_LEN;

  function heroPhaseAt(clock) {
    var t = clock % LOOP, idx = Math.floor(t / PHASE_LEN);
    return { idx: idx, u: (t - idx * PHASE_LEN) / PHASE_LEN };
  }
  function currentCamGoal() {
    if (HERO.mode === 'interactive') {
      var sim = HERO.sim, R = Math.max(6, sim.vacuum.R * HERO_SCALE), H = Math.max(2, sim.H * HERO_SCALE);
      var az = HERO.az + HERO.pointer.x * 0.28;
      var dist = Math.max(R * 1.15, H * 2.5, 8.5) + 2.0;
      var cx = R * 0.5, cy = H * 0.45;
      return { p: [cx + Math.sin(az) * 0.55 * dist, cy + 2.6 + HERO.pointer.y * 1.2, Math.cos(az) * 0.55 * dist + 4.2], l: [cx, cy, 0] };
    }
    // cinematic: blend between current and next phase cameras with ease
    var ph = heroPhaseAt(HERO.clock);
    var a = PHASES[ph.idx], b = PHASES[(ph.idx + 1) % PHASES.length];
    var w = ease(clamp((ph.u - 0.72) / 0.28, 0, 1));
    var az2 = HERO.az + HERO.pointer.x * 0.45;
    function mix(arrA, arrB) { return [arrA[0] + (arrB[0] - arrA[0]) * w, arrA[1] + (arrB[1] - arrA[1]) * w, arrA[2] + (arrB[2] - arrA[2]) * w]; }
    var p = mix(a.cam.p, b.cam.p), l = mix(a.cam.l, b.cam.l);
    var dx = p[0] - l[0], dz = p[2] - l[2];
    var cosA = Math.cos(az2), sinA = Math.sin(az2);
    return { p: [l[0] + dx * cosA - dz * sinA, p[1] + HERO.pointer.y * 0.8, l[2] + dx * sinA + dz * cosA], l: l };
  }
  function updateHeroVisibility(pi, clock) {
    // Each group is visible in its phases with fade via scale/opacity approximation (materials opacity handled for key meshes)
    var g = HERO.groups;
    if (!g.grid) return;
    var showProj = false, showGrid = false, showOrbit = false, showMol = false, showMath = false;
    if (HERO.mode === 'interactive') { showProj = true; showGrid = true; }
    else {
      // t mod LOOP
      var t = clock % LOOP;
      showGrid = t < PHASE_LEN * 2;
      showProj = t >= PHASE_LEN * 1.15 && t < PHASE_LEN * 3;
      showOrbit = t >= PHASE_LEN * 3 && t < PHASE_LEN * 4;
      showMol = t >= PHASE_LEN * 4 && t < PHASE_LEN * 5;
      showMath = t >= PHASE_LEN * 5;
    }
    g.grid.visible = showGrid; g.projectile.visible = showProj; g.orbit.visible = showOrbit; g.molecule.visible = showMol; g.math.visible = showMath;
    // subtle self rotations
    if (showOrbit && HERO.earth) { HERO.earth.rotation.y = clock * 0.18; if (HERO.sat) { var ang = clock * 1.1; HERO.sat.position.set(Math.cos(ang) * 4.2, Math.sin(ang) * 0.9, Math.sin(ang) * 3.0); HERO.sat.lookAt(HERO.earth.position); } }
    if (showMol && HERO.molecule) { HERO.molecule.rotation.y = Math.sin(clock * 0.5) * 0.55 + HERO.pointer.x * 0.5; HERO.molecule.rotation.x = 0.12 + HERO.pointer.y * 0.25; }
    if (showMath && HERO.wave) {
      var pos = HERO.wave.geometry.attributes.position, base = HERO.waveBase;
      for (var i = 0; i < pos.count; i++) {
        var x = base[i * 3], y = base[i * 3 + 1];
        var r = Math.sqrt(x * x + y * y);
        pos.setZ(i, Math.sin(r * 1.25 - clock * 1.9) * 0.62 * Math.exp(-r * 0.08));
      }
      pos.needsUpdate = true;
    }
  }

  function heroFrame(now) {
    if (!HERO.three || !HERO.visible || doc.hidden) { HERO.raf = 0; return; }
    HERO.raf = requestAnimationFrame(heroFrame);
    if (doc.body && doc.body.classList.contains('mgf-open')) { HERO.lastTs = 0; return; }
    if (doc.body && doc.body.classList.contains('mgav-open')) { HERO.lastTs = 0; return; }
    var dt = HERO.lastTs ? Math.min(0.06, (now - HERO.lastTs) / 1000) : 0; HERO.lastTs = now;
    if (HERO.mode === 'cinematic') HERO.clock += dt;
    // pointer smoothing & orbit inertia
    HERO.pointer.x += (HERO.pointer.tx - HERO.pointer.x) * Math.min(1, dt * 5);
    HERO.pointer.y += (HERO.pointer.ty - HERO.pointer.y) * Math.min(1, dt * 5);
    HERO.az += (HERO.azTarget - HERO.az) * Math.min(1, dt * 6);
    var ph = heroPhaseAt(HERO.clock);
    var goal = currentCamGoal();
    var k = 1 - Math.exp(-dt * 3.2);
    HERO.camera.position.x += (goal.p[0] - HERO.camera.position.x) * k;
    HERO.camera.position.y += (goal.p[1] - HERO.camera.position.y) * k;
    HERO.camera.position.z += (goal.p[2] - HERO.camera.position.z) * k;
    HERO.look = HERO.look || new T.Vector3(goal.l[0], goal.l[1], goal.l[2]);
    HERO.look.x += (goal.l[0] - HERO.look.x) * k; HERO.look.y += (goal.l[1] - HERO.look.y) * k; HERO.look.z += (goal.l[2] - HERO.look.z) * k;
    HERO.camera.lookAt(HERO.look);
    updateHeroVisibility(ph.idx, HERO.clock);
    updateHeroProjectile(dt);
    if (HERO.mode === 'cinematic') {
      var cap = phaseCaption(ph.idx);
      var note = byId('mgHeroNote'); if (note && note.textContent !== cap) note.textContent = cap;
      HERO.phaseText = cap;
    }
    HERO.renderer.render(HERO.scene, HERO.camera);
    HERO.frames++;
    if (!HERO.windowStart) HERO.windowStart = now;
    if (now - HERO.windowStart > 1500) {
      HERO.fps = HERO.frames * 1000 / (now - HERO.windowStart); HERO.frames = 0; HERO.windowStart = now;
      // adaptive pixel ratio on weak devices
      var dpr = clamp(HERO.fps < 28 ? 1 : window.devicePixelRatio || 1, 1, 1.75);
      if (Math.abs(HERO.renderer.getPixelRatio() - dpr) > 0.05) { HERO.renderer.setPixelRatio(dpr); resizeHero(); }
    }
  }

  function resizeHero() {
    if (!HERO.host) return;
    var r = HERO.host.getBoundingClientRect(), w = Math.max(200, r.width), h = Math.max(220, r.height);
    if (HERO.three && HERO.renderer) {
      HERO.renderer.setPixelRatio(clamp(window.devicePixelRatio || 1, 1, 1.75));
      HERO.renderer.setSize(w, h, false);
      HERO.canvas.style.width = w + 'px'; HERO.canvas.style.height = h + 'px';
      HERO.camera.aspect = w / h; HERO.camera.updateProjectionMatrix();
    } else if (HERO.canvas) {
      var d = Math.min(window.devicePixelRatio || 1, 2);
      HERO.canvas.width = Math.round(w * d); HERO.canvas.height = Math.round(h * d);
      HERO.canvas.style.width = w + 'px'; HERO.canvas.style.height = h + 'px';
      HERO.fallbackW = w; HERO.fallbackH = h;
    }
  }

  /* ================================================================
   * Canvas 2D fallback (no WebGL): still a working live experiment
   * ================================================================ */
  function initFallback(host) {
    HERO.canvas = doc.createElement('canvas'); HERO.canvas.className = 'mg-hero-canvas';
    host.appendChild(HERO.canvas);
    var ft = doc.getElementById('mgHeroTag'); if (ft) ft.textContent = '2D FALLBACK · LIVE TRAJECTORY';
    HERO.sim = S.projectile.simulate({ speed: HERO.speed, angle: HERO.angle, height: 1.6, physics: 'realistic' });
    HERO.fallbackDraw = function (staticOnly) { drawFallback(); };
    var f = function (now) {
      if (!HERO.visible || doc.hidden) { HERO.fr = 0; return; }
      HERO.fr = requestAnimationFrame(f);
      var dt = HERO.lastTs ? Math.min(0.06, (now - HERO.lastTs) / 1000) : 0; HERO.lastTs = now;
      HERO.clock += dt;
      if (HERO.launching) { HERO.launchT += dt * 0.72; if (HERO.launchT > HERO.sim.T + 0.8) HERO.launchT = 0; }
      drawFallback();
    };
    HERO.fallbackLoop = f; HERO.fr = requestAnimationFrame(f);
    resizeHero(); drawFallback();
  }
  function drawFallback() {
    var c = HERO.canvas; if (!c) return;
    var ctx = c.getContext('2d'), d = Math.min(window.devicePixelRatio || 1, 2);
    var r = HERO.host.getBoundingClientRect(), w = Math.max(200, r.width), h = Math.max(220, r.height);
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); c.style.width = w + 'px'; c.style.height = h + 'px'; }
    ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h);
    // background
    var g = ctx.createRadialGradient(w * 0.6, h * 0.35, 10, w * 0.55, h * 0.5, Math.max(w, h) * 0.8);
    g.addColorStop(0, 'rgba(64,52,170,.55)'); g.addColorStop(0.5, 'rgba(14,22,52,.85)'); g.addColorStop(1, 'rgba(3,6,14,.95)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // orbit scene when cinematic & later phase
    var t = HERO.clock % 30, showOrbit = (HERO.mode !== 'interactive') && t > 14 && t < 22;
    if (showOrbit) {
      for (var i = 0; i < 70; i++) { ctx.fillStyle = 'rgba(220,232,255,' + (0.25 + (i % 5) * 0.13) + ')'; ctx.beginPath(); ctx.arc((i * 137 + 37) % w, (i * 79 + 23) % h, (i % 4 === 0 ? 1.6 : 0.9), 0, 6.3); ctx.fill(); }
      var ex = w * 0.54, ey = h * 0.46, er = Math.min(w, h) * 0.19;
      var eg = ctx.createRadialGradient(ex - er * 0.35, ey - er * 0.35, 2, ex, ey, er);
      eg.addColorStop(0, '#bfe7ff'); eg.addColorStop(0.45, '#2f6fb5'); eg.addColorStop(0.82, '#143b6e'); eg.addColorStop(1, '#071a33');
      ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(ex, ey, er, 0, 6.3); ctx.fill();
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(-0.25); ctx.scale(1, 0.42);
      ctx.strokeStyle = 'rgba(111,232,255,.55)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(0, 0, er * 2.2, 0, 6.3); ctx.stroke(); ctx.restore();
      var a = t * 0.9; ctx.fillStyle = '#ffd16d'; ctx.beginPath(); ctx.arc(ex + Math.cos(a) * er * 2.2, ey + Math.sin(a) * er * 0.92, 4.5, 0, 6.3); ctx.fill();
      return;
    }
    // molecule scene
    if (HERO.mode !== 'interactive' && t >= 22 && t < 27) {
      var mx = w * 0.54, my = h * 0.46, R = Math.min(w, h) * 0.16, rot = Math.sin(t * 0.8) * 0.6;
      function p(x, y) { return [mx + x * Math.cos(rot) - y * Math.sin(rot), my + x * Math.sin(rot) + y * Math.cos(rot)]; }
      var O = p(0, 0), H1 = p(R * 0.92, R * 0.42), H2 = p(-R * 0.92, R * 0.42);
      [[O, H1], [O, H2]].forEach(function (b) { ctx.strokeStyle = '#c9d8ea'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(b[0][0], b[0][1]); ctx.lineTo(b[1][0], b[1][1]); ctx.stroke(); });
      [[O, R * 0.5, '#ff5a6e'], [H1, R * 0.3, '#f2f7ff'], [H2, R * 0.3, '#f2f7ff']].forEach(function (a) {
        var rg = ctx.createRadialGradient(a[0][0] - a[1] * 0.3, a[0][1] - a[1] * 0.3, 2, a[0][0], a[0][1], a[1]);
        rg.addColorStop(0, '#fff'); rg.addColorStop(0.35, a[2]); rg.addColorStop(1, 'rgba(10,14,30,.9)');
        ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(a[0][0], a[0][1], a[1], 0, 6.3); ctx.fill();
      });
      return;
    }
    // Projectile experiment (default + interactive)
    var sim = HERO.sim, compact = w < 560, L = 46, Rm = 22, T0 = compact ? 86 : 78, B0 = compact ? 126 : 112, pw = w - L - Rm, ph = Math.max(80, h - T0 - B0);
    var maxX = Math.max(sim.vacuum.R, 5) * 1.1, maxY = Math.max(sim.H, sim.vacuum.H, 3) * 1.25;
    function X(x) { return L + x / maxX * pw; } function Y(y) { return T0 + ph - y / maxY * ph; }
    // grid
    ctx.strokeStyle = 'rgba(130,160,255,.16)'; ctx.lineWidth = 1;
    for (var gx = 0; gx <= 5; gx++) { var xx = L + pw * gx / 5; ctx.beginPath(); ctx.moveTo(xx, T0); ctx.lineTo(xx, T0 + ph); ctx.stroke(); }
    for (var gy = 0; gy <= 4; gy++) { var yy = T0 + ph * gy / 4; ctx.beginPath(); ctx.moveTo(L, yy); ctx.lineTo(L + pw, yy); ctx.stroke(); }
    // ground
    ctx.fillStyle = 'rgba(34,96,58,.42)'; ctx.fillRect(L, Y(0), pw, 8);
    ctx.strokeStyle = 'rgba(160,200,255,.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(L, T0); ctx.lineTo(L, Y(0)); ctx.moveTo(L, Y(0)); ctx.lineTo(L + pw, Y(0)); ctx.stroke();
    // vacuum dashed
    var a = S.rad(sim.q.angle), vx = sim.q.speed * Math.cos(a), vy = sim.q.speed * Math.sin(a);
    ctx.save(); ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(223,232,255,.5)'; ctx.lineWidth = 1.5; ctx.beginPath();
    for (var k = 0; k <= 80; k++) { var tt = sim.vacuum.T * k / 80; var px = vx * tt, py = Math.max(0, sim.q.height + vy * tt - 0.5 * sim.q.gravity * tt * tt); if (k === 0) ctx.moveTo(X(px), Y(py)); else ctx.lineTo(X(px), Y(py)); }
    ctx.stroke(); ctx.restore();
    // actual path
    ctx.strokeStyle = '#ffd16d'; ctx.lineWidth = 3; ctx.beginPath();
    for (var i = 0; i < sim.rows.length; i += Math.max(1, Math.floor(sim.rows.length / 120))) { var p = sim.rows[i]; if (i === 0) ctx.moveTo(X(p.x), Y(p.y)); else ctx.lineTo(X(p.x), Y(p.y)); }
    var lr = sim.rows[sim.rows.length - 1]; ctx.lineTo(X(lr.x), Y(lr.y)); ctx.stroke();
    // landing marker
    ctx.strokeStyle = '#ffd16d'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X(sim.R), Y(0), 6, 0, 6.3); ctx.stroke();
    ctx.fillStyle = '#ffe1a1'; ctx.font = '700 11px ui-monospace, monospace'; ctx.textAlign = 'right'; ctx.fillText('R = ' + fmt(sim.R) + ' m', X(sim.R) - 8, Y(0) - 10);
    // ball at current time
    var t2 = HERO.mode === 'interactive' ? clamp(HERO.launchT, 0, sim.T) : clamp(HERO.clock % 5.4, 0, sim.T);
    var st = S.projectile.stateAt(sim, t2) || { x: 0, y: 0 };
    var bx = X(st.x), by = Y(st.y);
    ctx.fillStyle = 'rgba(255,209,109,.25)'; ctx.beginPath(); ctx.arc(bx, by, 16, 0, 6.3); ctx.fill();
    var bg = ctx.createRadialGradient(bx - 3, by - 3, 1, bx, by, 8); bg.addColorStop(0, '#ff9b8d'); bg.addColorStop(1, '#8f1414');
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(bx, by, 8, 0, 6.3); ctx.fill();
    ctx.strokeStyle = '#f1dfba'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(bx - 7, by - 4); ctx.lineTo(bx + 7, by + 4); ctx.stroke();
    // axis labels (the heading is provided by the HTML note above the canvas)
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(111,232,255,.75)'; ctx.font = '700 10px ui-monospace, monospace';
    ctx.fillText('range x (m)', L + pw - 78, T0 - 10); ctx.save(); ctx.translate(L - 26, T0 + 52); ctx.rotate(-Math.PI / 2); ctx.fillText('height y (m)', 0, 0); ctx.restore();
  }

  /* ================================================================
   * Mount
   * ================================================================ */
  function bindHeroEvents(host) {
    if (host.dataset.mgHeroBound) return; host.dataset.mgHeroBound = '1';
    host.addEventListener('pointermove', function (e) {
      var r = host.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
      HERO.pointer.tx = clamp(nx * 2, -1, 1); HERO.pointer.ty = clamp(-ny * 2, -1, 1);
    });
    host.addEventListener('pointerleave', function () { HERO.pointer.tx = 0; HERO.pointer.ty = 0; });
    host.addEventListener('pointerdown', function (e) {
      if (e.target.closest('input, button, label')) return;
      HERO.drag.on = true; HERO.drag.x = e.clientX; host.setPointerCapture && host.setPointerCapture(e.pointerId);
    });
    host.addEventListener('pointermove', function (e) {
      if (!HERO.drag.on) return;
      HERO.azTarget += (e.clientX - HERO.drag.x) * 0.008; HERO.drag.x = e.clientX;
    });
    function end() { HERO.drag.on = false; }
    host.addEventListener('pointerup', end); host.addEventListener('pointercancel', end);
    // pause when off-screen or tab hidden
    if (window.IntersectionObserver) {
      var io = new IntersectionObserver(function (entries) { entries.forEach(function (en) { HERO.visible = en.isIntersecting; if (HERO.visible && HERO.three && !HERO.raf) { HERO.lastTs = 0; HERO.raf = requestAnimationFrame(heroFrame); } }); }, { threshold: 0.05 });
      io.observe(host);
    }
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden && HERO.visible && HERO.three && !HERO.raf) { HERO.lastTs = 0; HERO.raf = requestAnimationFrame(heroFrame); } });
  }

  function mountHero() {
    var stage = doc.querySelector('#home .mk-portal-stage') || doc.querySelector('.mk-portal-stage');
    if (!stage) return false;
    var host = byId('vertexHero3D');
    if (!host) {
      // The landing markup normally includes this host; create it if a legacy page removed it.
      host = doc.createElement('div'); host.id = 'vertexHero3D'; host.className = 'vertex-hero-3d mk-hero-3d';
      stage.appendChild(host);
    }
    if (HERO.built && HERO.host === host && host.querySelector('canvas.mg-hero-canvas')) return true;
    host.innerHTML = '';
    HERO.host = host; HERO.built = true;
    HERO.sim = S.projectile.simulate({ speed: HERO.speed, angle: HERO.angle, height: 1.6, physics: 'realistic' });
    buildUi(host);
    bindHeroEvents(host);
    var ok = initThree(host);
    if (!ok) { initFallback(host); }
    else {
      HERO.lastTs = 0; HERO.raf = requestAnimationFrame(heroFrame);
      resizeHero(); syncHeroUi();
    }
    byId('mgHeroRange').textContent = 'R = ' + fmt(HERO.sim.R) + ' m · H = ' + fmt(HERO.sim.H) + ' m';
    return true;
  }

  function bootHero() {
    if (!mountHero()) {
      var tries = 0, iv = setInterval(function () { tries++; if (mountHero() || tries > 30) clearInterval(iv); }, 300);
    }
    window.addEventListener('resize', function () { if (HERO.built) { resizeHero(); } });
    // if the landing page is rebuilt, remount
    var obs = new MutationObserver(function () {
      var host = byId('vertexHero3D');
      if (host && HERO.built && HERO.host !== host) { HERO.built = false; setTimeout(mountHero, 30); }
      if (host && HERO.host === host && !host.querySelector('canvas.mg-hero-canvas')) { HERO.built = false; setTimeout(mountHero, 30); }
    });
    var home = byId('home'); if (home) obs.observe(home, { childList: true, subtree: true });
  }

  window.MathGemHero = { version: '1.0.0', state: HERO, remount: function () { HERO.built = false; mountHero(); } };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', bootHero); else bootHero();
})();

/*!
 * MathGem Visual 3D Toolkit v1.1.0
 * Procedural Three.js fallback assets (cricket ball, ground, stumps, Earth, molecules), a studio
 * environment map for PBR reflections and adaptive quality. Realistic GLB meshes are built with
 * Blender by blender/generate_assets.py and loaded lazily by mathgem-assets.js; every procedural
 * mesh here stays available as the no-WebGL / low-end / missing-file fallback.
 */
(function (root) {
  'use strict';
  var MG = root.MathGemVisual3D = {};
  MG.version = '1.1.0';

  MG.hasWebGL = function () {
    try {
      var c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
    } catch (e) { return false; }
  };

  /* ------- deterministic value noise for procedural textures ------- */
  function hash2(x, y, seed) {
    var h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return h - Math.floor(h);
  }
  function noise2(x, y, seed) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed), c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, seed, oct) {
    var s = 0, amp = 0.5, f = 1;
    for (var i = 0; i < (oct || 4); i++) { s += amp * noise2(x * f, y * f, seed + i * 13); f *= 2.03; amp *= 0.5; }
    return s;
  }
  MG.noise2 = noise2; MG.fbm = fbm;

  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var ctx = c.getContext('2d'); draw(ctx, w, h);
    var t = new root.THREE.CanvasTexture(c);
    t.colorSpace = root.THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  /* ------- procedural textures ------- */
  MG.leatherTexture = function (opts) {
    opts = opts || {};
    var base = opts.color || '#9b1c1c', hi = opts.hi || '#c8382f', dark = opts.dark || '#5f0e0e';
    return canvasTex(512, 256, function (ctx, w, h) {
      ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
      // pebbled leather grain
      var img = ctx.getImageData(0, 0, w, h), d = img.data;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var n = fbm(x / 9, y / 9, 3, 3);
        var g = (n - 0.5) * 46;
        var i = (y * w + x) * 4;
        d[i] = Math.max(0, Math.min(255, d[i] + g * 1.25));
        d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + g * 0.45));
        d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + g * 0.35));
      }
      ctx.putImageData(img, 0, 0);
      // subtle highlight band + seam lines (equator around v = 0.5 in UV = y = h/2)
      var grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(0,0,0,.22)'); grad.addColorStop(.42, 'rgba(255,255,255,.10)');
      grad.addColorStop(.5, 'rgba(0,0,0,.18)'); grad.addColorStop(1, 'rgba(0,0,0,.28)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
      // stitching along equator (two rows of stitches)
      ctx.strokeStyle = '#f2e3c2'; ctx.lineWidth = 2;
      for (var s = 0; s < 2; s++) {
        var yy = h / 2 + (s ? 7 : -7);
        ctx.beginPath();
        for (var xx = 0; xx <= w; xx += 12) {
          if (xx % 24 === 0) ctx.moveTo(xx, yy - 3), ctx.lineTo(xx + 6, yy + 3);
        }
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(20,6,6,.35)'; ctx.fillRect(0, h / 2 - 2, w, 4);
    });
  };

  MG.grassTexture = function (opts) {
    opts = opts || {};
    return canvasTex(1024, 1024, function (ctx, w, h) {
      // mowing stripes + grain
      var img = ctx.createImageData(w, h), d = img.data;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var stripe = Math.floor(x / 64) % 2 ? 1.0 : 0.86;
        var n = fbm(x / 26, y / 26, 17, 4) * 0.45 + hash2(x, y, 5) * 0.12;
        var r = 24 + 24 * n, g = (70 + 62 * n) * stripe, b = 26 + 20 * n;
        var i = (y * w + x) * 4;
        d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      // soft worn patches
      for (var k = 0; k < 70; k++) {
        var px = (hash2(k, 1, 9) * w), py = (hash2(k, 2, 9) * h), rr = 8 + hash2(k, 3, 9) * 40;
        var gr = ctx.createRadialGradient(px, py, 1, px, py, rr);
        gr.addColorStop(0, 'rgba(110,110,55,.14)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(px, py, rr, 0, 6.3); ctx.fill();
      }
    });
  };

  MG.pitchTexture = function () {
    return canvasTex(512, 256, function (ctx, w, h) {
      var img = ctx.createImageData(w, h), d = img.data;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var n = fbm(x / 18, y / 18, 31, 4) * 0.6 + hash2(x, y, 2) * 0.14;
        var i = (y * w + x) * 4;
        d[i] = 164 + 42 * n; d[i + 1] = 138 + 34 * n; d[i + 2] = 92 + 26 * n; d[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      // subtle cracks
      ctx.strokeStyle = 'rgba(70,52,30,.25)'; ctx.lineWidth = 1;
      for (var c = 0; c < 26; c++) {
        var x0 = hash2(c, 4, 7) * w, y0 = hash2(c, 5, 7) * h;
        ctx.beginPath(); ctx.moveTo(x0, y0);
        for (var t = 0; t < 5; t++) ctx.lineTo(x0 + (t + 1) * 14, y0 + (hash2(c, t, 8) - 0.5) * 22);
        ctx.stroke();
      }
    });
  };

  MG.earthTexture = function () {
    return canvasTex(1024, 512, function (ctx, w, h) {
      var img = ctx.createImageData(w, h), d = img.data;
      for (var y = 0; y < h; y++) {
        var lat = (y / h - 0.5) * Math.PI; // -π/2..π/2
        for (var x = 0; x < w; x++) {
          var lon = (x / w) * Math.PI * 2;
          // spherical-ish noise coordinates
          var nx = Math.cos(lat) * Math.cos(lon) * 2.1 + 3.1;
          var ny = Math.sin(lat) * 2.3 + 7.7;
          var nz = Math.cos(lat) * Math.sin(lon) * 2.1 + 1.3;
          var c = fbm(nx + nz * 0.6, ny + nz * 0.4, 41, 5);
          var land = c > 0.52 + Math.abs(Math.sin(lat)) * 0.06;
          var polar = Math.abs(lat) > 1.18;
          var i = (y * w + x) * 4;
          if (polar) { var p = 226 + 20 * c; d[i] = p; d[i + 1] = p + 4; d[i + 2] = 245; }
          else if (land) {
            var alt = (c - 0.5) * 2.4;
            var green = 90 + 70 * alt, brown = 110 + 60 * (1 - alt);
            d[i] = Math.min(220, 92 + brown * 0.55 + alt * 30);
            d[i + 1] = Math.min(220, 96 + green * 0.75);
            d[i + 2] = 54 + 28 * (1 - alt);
            if (alt > 0.42) { d[i] = 148 + alt * 60; d[i + 1] = 138 + alt * 50; d[i + 2] = 118 + alt * 40; } // highlands
          } else {
            var depth = 0.5 + 0.5 * c;
            d[i] = 8 + 22 * depth; d[i + 1] = 34 + 62 * depth; d[i + 2] = 86 + 90 * depth;
          }
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      // swirling cloud bands
      for (var k = 0; k < 90; k++) {
        var cx = hash2(k, 1, 51) * w, cy = 30 + hash2(k, 2, 51) * (h - 60), rw = 24 + hash2(k, 3, 51) * 90;
        var g = ctx.createRadialGradient(cx, cy, 1, cx, cy, rw);
        g.addColorStop(0, 'rgba(255,255,255,.34)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(hash2(k, 4, 51) * 0.7);
        ctx.scale(1, 0.32); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rw, 0, 6.3); ctx.fill(); ctx.restore();
      }
    });
  };

  MG.ballNormalTexture = function () {
    return canvasTex(256, 256, function (ctx, w, h) {
      var img = ctx.createImageData(w, h), d = img.data;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var ex = fbm(x / 10, y / 10, 61, 3) - 0.5, ey = fbm(x / 10 + 9, y / 10, 62, 3) - 0.5;
        var i = (y * w + x) * 4;
        d[i] = 128 + ex * 190; d[i + 1] = 128 + ey * 190; d[i + 2] = 255; d[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    });
  };

  /* ------- cricket ball: leather sphere + raised stitched seam ------- */
  MG.makeCricketBall = function (opts) {
    opts = opts || {};
    var T = root.THREE;
    var r = opts.radius || 0.036;
    var group = new T.Group();
    group.name = 'cricket-ball';
    var leather = MG.leatherTexture({ color: opts.color || '#9a1b1b', hi: opts.hi || '#d24a3a', dark: opts.dark || '#570c0c' });
    var normalMap = MG.ballNormalTexture();
    var mat = new T.MeshStandardMaterial({
      map: leather, normalMap: normalMap, normalScale: new T.Vector2(opts.quality === 'low' ? 0 : 0.55),
      roughness: 0.58, metalness: 0.02
    });
    var sphere = new T.Mesh(new T.SphereGeometry(r, opts.quality === 'low' ? 16 : 40, opts.quality === 'low' ? 12 : 28), mat);
    sphere.castShadow = true; sphere.receiveShadow = false;
    group.add(sphere);
    // Raised central seam: torus around the ball (equator in local XY plane) + stitch ribs
    var seamMat = new T.MeshStandardMaterial({ color: 0xf1dfba, roughness: 0.72, metalness: 0.0 });
    var seam = new T.Mesh(new T.TorusGeometry(r * 1.004, r * 0.035, 8, 48), seamMat);
    seam.rotation.x = Math.PI / 2;
    seam.castShadow = true;
    group.add(seam);
    // Slightly raised leather lip beside the seam (two thin tori)
    var lipMat = new T.MeshStandardMaterial({ color: 0x6e1111, roughness: 0.65 });
    for (var s = -1; s <= 1; s += 2) {
      var lip = new T.Mesh(new T.TorusGeometry(r * 1.002, r * 0.018, 6, 40), lipMat);
      lip.rotation.x = Math.PI / 2; lip.position.y = s * r * 0.095;
      group.add(lip);
    }
    // Outer visual marker so the ball stays readable at long cricket-ground ranges.
    var markerMat = new T.MeshBasicMaterial({ color: opts.marker || 0xffd16d, transparent: true, opacity: 0.55, depthWrite: false });
    var marker = new T.Mesh(new T.RingGeometry(r * 2.3, r * 2.9, 28), markerMat);
    marker.name = 'ball-marker';
    group.add(marker);
    group.userData = { sphere: sphere, seam: seam, marker: marker, radius: r };
    return group;
  };

  /* ------- stumps + bails (regulation: 71.12 cm above ground, 22.86 cm wide) ------- */
  MG.makeStumps = function (opts) {
    opts = opts || {};
    var T = root.THREE;
    var g = new T.Group();
    var wood = new T.MeshStandardMaterial({ color: 0xe8d9b8, roughness: 0.62, metalness: 0.02 });
    var metal = new T.MeshStandardMaterial({ color: 0xc9d1d6, roughness: 0.35, metalness: 0.65 });
    var h = 0.7112, gap = 0.2286 / 2.4;
    for (var i = -1; i <= 1; i++) {
      var stump = new T.Mesh(new T.CylinderGeometry(0.018, 0.021, h, 10), i === 0 ? metal : wood);
      stump.position.set(i * gap, h / 2, 0); stump.castShadow = true; g.add(stump);
      var cap = new T.Mesh(new T.SphereGeometry(0.022, 10, 8), wood);
      cap.position.set(i * gap, h + 0.006, 0); g.add(cap);
    }
    for (var b = -1; b <= 1; b += 2) {
      var bail = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, gap * 0.92, 8), wood);
      bail.rotation.z = Math.PI / 2; bail.position.set(b * gap / 2, h + 0.018, 0.001); bail.castShadow = true; g.add(bail);
    }
    return g;
  };

  /* ------- sphere with seam, used for molecules ------- */
  MG.makeAtom = function (radius, color, opts) {
    opts = opts || {};
    var T = root.THREE;
    var mat = new T.MeshStandardMaterial({ color: color, roughness: opts.roughness != null ? opts.roughness : 0.35, metalness: opts.metalness || 0.05 });
    var m = new T.Mesh(new T.SphereGeometry(radius, opts.quality === 'low' ? 12 : 28, opts.quality === 'low' ? 8 : 20), mat);
    m.castShadow = true;
    return m;
  };
  MG.makeBond = function (a, b, radius, color) {
    var T = root.THREE;
    var dir = new T.Vector3().subVectors(b, a), len = dir.length();
    var mesh = new T.Mesh(new T.CylinderGeometry(radius, radius, len, 10, 1, true), new T.MeshStandardMaterial({ color: color || 0xb9c7d4, roughness: 0.45, metalness: 0.2 }));
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize());
    mesh.castShadow = true;
    return mesh;
  };

  /* ------- Earth with atmosphere shell ------- */
  MG.makeEarth = function (opts) {
    opts = opts || {};
    var T = root.THREE;
    var g = new T.Group();
    var r = opts.radius || 1;
    var earth = new T.Mesh(new T.SphereGeometry(r, opts.quality === 'low' ? 24 : 64, opts.quality === 'low' ? 16 : 40),
      new T.MeshStandardMaterial({ map: MG.earthTexture(), roughness: 0.82, metalness: 0.0 }));
    earth.name = 'earth';
    g.add(earth);
    // atmosphere glow (additive shell)
    var atmo = new T.Mesh(new T.SphereGeometry(r * 1.045, 48, 24),
      new T.ShaderMaterial({
        transparent: true, blending: T.AdditiveBlending, side: T.BackSide, depthWrite: false,
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(1.0 - abs(dot(vN, vV)), 2.4); gl_FragColor = vec4(0.28, 0.56, 1.0, rim * 0.9); }'
      }));
    g.add(atmo);
    g.userData = { earth: earth, atmosphere: atmo, radius: r };
    return g;
  };

  MG.makeStars = function (count, radius) {
    var T = root.THREE, pos = new Float32Array(count * 3);
    for (var i = 0; i < count; i++) {
      var u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u), rr = radius * (0.75 + Math.random() * 0.25);
      pos[i * 3] = Math.cos(th) * s * rr; pos[i * 3 + 1] = u * rr; pos[i * 3 + 2] = Math.sin(th) * s * rr;
    }
    var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    return new T.Points(geo, new T.PointsMaterial({ color: 0xdfe9ff, size: 0.9, sizeAttenuation: true, transparent: true, opacity: 0.9 }));
  };

  /* ------- text sprite (canvas texture) for 3D labels ------- */
  MG.makeLabelSprite = function (text, opts) {
    opts = opts || {};
    var T = root.THREE;
    var pad = 12, fs = opts.fontSize || 34;
    var c = document.createElement('canvas'), ctx = c.getContext('2d');
    ctx.font = '700 ' + fs + 'px system-ui, sans-serif';
    var w = Math.ceil(ctx.measureText(text).width) + pad * 2;
    c.width = w; c.height = fs + pad * 1.6;
    ctx = c.getContext('2d');
    ctx.font = '700 ' + fs + 'px system-ui, sans-serif';
    ctx.fillStyle = opts.bg || 'rgba(6,12,24,.78)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(0, 0, c.width, c.height, 10); ctx.fill(); } else ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = opts.color || '#f2f7ff'; ctx.textBaseline = 'middle'; ctx.fillText(text, pad, c.height / 2 + 1);
    var tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    var sprite = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }));
    var scale = opts.scale || 1;
    sprite.scale.set((c.width / c.height) * 0.55 * scale, 0.55 * scale, 1);
    sprite.userData.isLabel = true;
    return sprite;
  };

  /* ------- studio environment map: gives glass, metal and leather PBR reflections ------- */
  MG.studioEnvironment = function (renderer) {
    var T = root.THREE;
    if (!T || !renderer || typeof T.PMREMGenerator !== 'function') return null;
    if (!MG._studioEnvs) { try { MG._studioEnvs = new WeakMap(); } catch (e) { MG._studioEnvs = null; } }
    if (MG._studioEnvs && MG._studioEnvs.has(renderer)) return MG._studioEnvs.get(renderer);
    try {
      var c = document.createElement('canvas'); c.width = 512; c.height = 256;
      var ctx = c.getContext('2d');
      var g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0.00, '#b9c9e6'); g.addColorStop(0.34, '#e8eef7');
      g.addColorStop(0.50, '#fff4e2'); g.addColorStop(0.54, '#7e8794');
      g.addColorStop(1.00, '#2b303a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
      function soft(x, y, rx, ry, alpha) {
        ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx);
        var rg = ctx.createRadialGradient(0, 0, 1, 0, 0, rx);
        rg.addColorStop(0, 'rgba(255,252,244,' + alpha + ')'); rg.addColorStop(1, 'rgba(255,252,244,0)');
        ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(0, 0, rx, 0, 6.3); ctx.fill(); ctx.restore();
      }
      soft(150, 62, 70, 44, 0.95); soft(370, 78, 56, 34, 0.75); soft(260, 24, 120, 26, 0.45);
      ctx.fillStyle = 'rgba(70,90,130,.55)'; ctx.fillRect(0, 136, 512, 120);
      var tex = new T.CanvasTexture(c);
      tex.mapping = T.EquirectangularReflectionMapping;
      tex.colorSpace = T.SRGBColorSpace;
      var pmrem = new T.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      var env = pmrem.fromEquirectangular(tex).texture;
      tex.dispose(); pmrem.dispose();
      if (MG._studioEnvs) MG._studioEnvs.set(renderer, env);
      return env;
    } catch (e) { return null; }
  };

  /* ------- adaptive quality manager ------- */
  MG.createQuality = function (opt) {
    opt = opt || {};
    var tiers = { low: { name: 'LOW', pixelRatio: 1, shadows: false, seg: 0 }, medium: { name: 'MEDIUM', pixelRatio: 1.35, shadows: true, seg: 1 }, high: { name: 'HIGH', pixelRatio: 1.75, shadows: true, seg: 2 }, ultra: { name: 'ULTRA', pixelRatio: 2, shadows: true, seg: 3 } };
    var saved = null;
    try { saved = localStorage.getItem('mathgem.quality399'); } catch (e) { }
    var cores = navigator.hardwareConcurrency || 4;
    var auto = (cores <= 2 || /Android|iPhone|iPad/i.test(navigator.userAgent)) ? 'medium' : 'high';
    if (cores <= 1) auto = 'low';
    var current = saved && tiers[saved] ? saved : auto;
    var onchange = opt.onChange || function () { };
    var lowFrames = 0, lastT = 0, fps = 60, samples = 0, frames = 0, windowStart = 0;
    var order = ['low', 'medium', 'high', 'ultra'];
    function apply(tier, manual) {
      if (!tiers[tier]) return;
      current = tier;
      if (manual) { try { localStorage.setItem('mathgem.quality399', tier); } catch (e) { } }
      onchange(tiers[tier], tier);
    }
    return {
      tiers: tiers, get current() { return current; }, get level() { return tiers[current]; }, apply: apply,
      get manual() { try { return !!localStorage.getItem('mathgem.quality399'); } catch (e) { return false; } },
      /* Call once per rendered frame. If measured FPS stays below 26 for ~2 s, step down a tier. */
      sample: function (now) {
        frames++;
        if (!windowStart) { windowStart = now; return; }
        if (now - windowStart >= 1000) {
          fps = frames * 1000 / (now - windowStart);
          frames = 0; windowStart = now;
          if (fps < 26) { lowFrames++; } else { lowFrames = Math.max(0, lowFrames - 1); }
          if (lowFrames >= 2 && !this.manual) {
            var i = order.indexOf(current);
            if (i > 0) { lowFrames = 0; apply(order[i - 1], false); }
          }
        }
      },
      get fps() { return fps; }
    };
  };
})(typeof window !== 'undefined' ? window : this);

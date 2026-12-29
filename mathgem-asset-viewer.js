/*!
 * MathGem 3D Equipment Gallery v1.0.0 (MIT)
 * Catalogue view for the Blender-built PBR assets (assets/blender). Loads each GLB on demand via
 * MathGemAssets (GLTFLoader + Draco), with orbit/zoom controls, LOD control and a schematic
 * fallback when a GLB is missing, WebGL is unavailable or the device is low-end.
 */
(function (root) {
  'use strict';
  var doc = root.document;
  var T = root.THREE;
  var A = root.MathGemAssets;
  var V3 = root.MathGemVisual3D;
  var S = root.MathGemScience;
  var overlay = null, canvas = null;
  var st = {
    built: false, open: false, three: false, assets: [], current: null, source: null,
    renderer: null, scene: null, camera: null, model: null, token: 0, raf: 0, last: 0,
    theta: 0.72, phi: 1.12, radius: 2.7, target: null, auto: true, lod: 'high',
    drag: null, loadedIds: {}, fallbackReason: '', fps: 60, frames: 0, t0: 0
  };
  function byId(id) { return doc.getElementById(id); }
  function el(tag, cls, html) { var e = doc.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function kb(b) { return b >= 1048576 ? (b / 1048576).toFixed(2) + ' MB' : Math.round(b / 1024) + ' KB'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  function build() {
    if (st.built) return;
    st.built = true;
    overlay = el('div', 'mgav'); overlay.id = 'mgav';
    overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', 'MathGem 3D Equipment Gallery');
    overlay.innerHTML = '' +
      '<div class="mgav-panel">' +
        '<header class="mgav-head">' +
          '<div><small>MATHGEM / BLENDER PBR ASSETS</small><h2>3D <em>EQUIPMENT</em> GALLERY</h2></div>' +
          '<div class="mgav-head-actions">' +
            '<button type="button" id="mgavAuto" aria-pressed="true">⟳ Auto-rotate: on</button>' +
            '<button type="button" id="mgavLod" aria-pressed="false">LOD: High</button>' +
            '<button type="button" id="mgavClose" class="close" aria-label="Close gallery">✕</button>' +
          '</div>' +
        '</header>' +
        '<div class="mgav-body">' +
          '<aside class="mgav-side">' +
            '<input type="search" id="mgavSearch" placeholder="Search ball, glass, magnet, orbit…" aria-label="Search assets">' +
            '<div class="mgav-list" id="mgavList"></div>' +
            '<p class="mgav-note">Every mesh, PBR texture and LOD here is MathGem’s own work, built with Blender and exported as Draco-compressed GLB. Files load only when selected; if a file is missing or WebGL is unavailable a procedural schematic is shown instead.</p>' +
          '</aside>' +
          '<main class="mgav-stage">' +
            '<canvas id="mgavCanvas" aria-label="3D asset preview"></canvas>' +
            '<div class="mgav-top"><span class="mgav-pill" id="mgavSource">Loading…</span><span class="mgav-pill" id="mgavPerf"></span></div>' +
            '<div class="mgav-msg" id="mgavMsg" hidden></div>' +
            '<div class="mgav-foot"><div class="mgav-info" id="mgavInfo">Choose an asset.</div><span class="mgav-hint">Drag to rotate · scroll to zoom · double-click reset</span></div>' +
          '</main>' +
        '</div>' +
      '</div>';
    doc.body.appendChild(overlay);
    canvas = byId('mgavCanvas');
    byId('mgavClose').addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    byId('mgavAuto').addEventListener('click', function () {
      st.auto = !st.auto; this.textContent = '⟳ Auto-rotate: ' + (st.auto ? 'on' : 'off'); this.setAttribute('aria-pressed', st.auto ? 'true' : 'false');
    });
    byId('mgavLod').addEventListener('click', function () {
      st.lod = st.lod === 'high' ? 'low' : 'high';
      this.textContent = 'LOD: ' + (st.lod === 'high' ? 'High' : 'Low');
      this.setAttribute('aria-pressed', st.lod === 'low' ? 'true' : 'false');
      if (st.current) selectAsset(st.current);
    });
    byId('mgavSearch').addEventListener('input', renderList);
    overlay.addEventListener('pointerdown', onDown, { passive: true });
    overlay.addEventListener('pointermove', onMove, { passive: true });
    overlay.addEventListener('pointerup', onUp, { passive: true });
    overlay.addEventListener('pointercancel', onUp, { passive: true });
    canvas.addEventListener('wheel', function (e) { if (!st.open) return; e.preventDefault(); st.radius = Math.max(1.2, Math.min(6.5, st.radius * (1 + Math.sign(e.deltaY) * 0.09))); }, { passive: false });
    canvas.addEventListener('dblclick', function () { st.theta = 0.72; st.phi = 1.12; st.radius = 2.7; });
    doc.addEventListener('keydown', function (e) {
      if (st.open && e.key === 'Escape') { e.stopPropagation(); close(); }
    }, true);
    root.addEventListener('resize', function () { if (st.open) size(); });
    // Entry button in the catalogue workspace topbar
    var bar = doc.querySelector('#workspace .topbar');
    if (bar && !byId('mgavLaunch')) {
      var b = el('button', 'mgf-launch mgav-launch', '◈ 3D Equipment');
      b.id = 'mgavLaunch'; b.type = 'button'; b.title = 'Open the Blender 3D equipment gallery';
      b.addEventListener('click', function () { open(); });
      bar.appendChild(b);
    }
  }

  function setupThree() {
    if (st.three) return true;
    if (!T || !V3 || !V3.hasWebGL()) return false;
    try {
      st.renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
      st.renderer.outputColorSpace = T.SRGBColorSpace;
      st.renderer.toneMapping = T.ACESFilmicToneMapping;
      st.renderer.toneMappingExposure = 1.08;
      st.renderer.shadowMap.enabled = true;
      st.renderer.shadowMap.type = T.PCFSoftShadowMap;
      st.scene = new T.Scene();
      st.scene.background = new T.Color(0x0a1222);
      var env = V3.studioEnvironment ? V3.studioEnvironment(st.renderer) : null;
      if (env) st.scene.environment = env;
      st.camera = new T.PerspectiveCamera(36, 1, 0.05, 80);
      st.target = new T.Vector3(0, 0.7, 0);
      var hemi = new T.HemisphereLight(0xdbe8ff, 0x18202e, 0.75); st.scene.add(hemi);
      var key = new T.DirectionalLight(0xfff2e0, 2.4); key.position.set(3.2, 5.4, 4.2); key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024); key.shadow.camera.near = 0.5; key.shadow.camera.far = 22;
      key.shadow.camera.left = -3; key.shadow.camera.right = 3; key.shadow.camera.top = 3; key.shadow.camera.bottom = -3;
      key.shadow.bias = -0.0004; st.scene.add(key);
      var rim = new T.DirectionalLight(0x8fb4ff, 1.5); rim.position.set(-4, 2.8, -3.6); st.scene.add(rim);
      var fill = new T.DirectionalLight(0xffe6c8, 0.55); fill.position.set(-2.5, 1.4, 4); st.scene.add(fill);
      var ground = new T.Mesh(new T.CircleGeometry(4.2, 64), new T.MeshStandardMaterial({ color: 0x1a2438, roughness: 0.72, metalness: 0.08 }));
      ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; st.scene.add(ground);
      var grid = new T.GridHelper(6, 24, 0x2f4166, 0x1c2941); grid.position.y = 0.002; grid.material.transparent = true; grid.material.opacity = 0.45; st.scene.add(grid);
      // a soft backdrop ring so glass has something to refract/reflect
      var halo = new T.Mesh(new T.TorusGeometry(1.9, 0.012, 8, 96), new T.MeshBasicMaterial({ color: 0x2a6cff, transparent: true, opacity: 0.35 }));
      halo.rotation.x = Math.PI / 2; halo.position.y = 0.004; st.scene.add(halo);
      st.three = true;
      return true;
    } catch (e) { st.three = false; return false; }
  }
  function size() {
    if (!canvas || !st.renderer) return;
    var host = canvas.parentElement, w = Math.max(200, host.clientWidth), h = Math.max(220, host.clientHeight);
    st.renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
    st.renderer.setSize(w, h, false);
    st.camera.aspect = w / h; st.camera.updateProjectionMatrix();
  }
  function updateCamera() {
    if (!st.camera) return;
    var sp = Math.sin(st.phi), x = st.target.x + st.radius * sp * Math.sin(st.theta),
      y = st.target.y + st.radius * Math.cos(st.phi), z = st.target.z + st.radius * sp * Math.cos(st.theta);
    st.camera.position.set(x, y, z); st.camera.lookAt(st.target);
  }
  function frame(now) {
    if (!st.open || !st.three) { st.raf = 0; return; }
    st.raf = root.requestAnimationFrame(frame);
    var dt = st.last ? Math.min(0.05, (now - st.last) / 1000) : 0; st.last = now;
    st.frames++;
    if (now - st.t0 > 1000) { st.fps = Math.round(st.frames * 1000 / (now - st.t0)); st.frames = 0; st.t0 = now; var pf = byId('mgavPerf'); if (pf) pf.textContent = st.fps + ' FPS'; }
    if (st.auto && !st.drag) st.theta += dt * 0.28;
    updateCamera();
    st.renderer.render(st.scene, st.camera);
  }
  function onDown(e) {
    if (!st.open || !e.target || e.target.id !== 'mgavCanvas') return;
    st.drag = { x: e.clientX, y: e.clientY, theta: st.theta, phi: st.phi };
    try { canvas.setPointerCapture(e.pointerId); } catch (er) { }
  }
  function onMove(e) {
    if (!st.drag || !st.open) return;
    st.theta = st.drag.theta - (e.clientX - st.drag.x) * 0.0085;
    st.phi = Math.max(0.22, Math.min(1.5, st.drag.phi - (e.clientY - st.drag.y) * 0.0075));
  }
  function onUp() { st.drag = null; }

  function filtered() {
    var q = (byId('mgavSearch') && byId('mgavSearch').value || '').toLowerCase().trim();
    return st.assets.filter(function (a) { return !q || (a.name + ' ' + a.category + ' ' + a.id).toLowerCase().indexOf(q) >= 0; });
  }
  function renderList() {
    var host = byId('mgavList'); if (!host) return;
    var items = filtered();
    if (!items.length) { host.innerHTML = '<p class="mgav-empty">No asset matches that search.</p>'; return; }
    var groups = {};
    items.forEach(function (a) { (groups[a.category] = groups[a.category] || []).push(a); });
    host.innerHTML = Object.keys(groups).map(function (cat) {
      return '<div class="mgav-group"><small>' + esc(cat) + '</small>' + groups[cat].map(function (a) {
        return '<button type="button" class="mgav-item' + (a.id === st.current ? ' active' : '') + '" data-asset="' + esc(a.id) + '">' +
          '<span>' + esc(a.name) + '</span><em>' + kb(a.lod0_bytes || a.bytes || 0) + '</em></button>';
      }).join('') + '</div>';
    }).join('');
    host.querySelectorAll('[data-asset]').forEach(function (b) {
      b.addEventListener('click', function () { selectAsset(b.dataset.asset); });
    });
  }
  function setStatus(text) { var n = byId('mgavSource'); if (n) n.textContent = text; }
  function setMsg(text) { var n = byId('mgavMsg'); if (!n) return; if (text) { n.hidden = false; n.textContent = text; } else { n.hidden = true; n.textContent = ''; } }
  function assetInfo(asset, source, lodUsed) {
    var dims = asset.dimensions_m || [];
    var dimTxt = dims.length === 3 ? (Math.max(dims[0], dims[1], dims[2]) < 1 ? dims.map(function (d) { return (d * 100).toFixed(d * 100 < 10 ? 1 : 0); }).join(' × ') + ' cm' : dims.map(function (d) { return d.toFixed(2); }).join(' × ') + ' m') : '—';
    var tri = lodUsed === 'lod1' && asset.triangles_lod1 ? asset.triangles_lod1 : asset.triangles;
    var partsN = Array.isArray(asset.parts) ? asset.parts.length : asset.parts;
    var bytes = source === 'fallback' ? 0 : (lodUsed === 'lod1' ? asset.lod1_bytes : asset.lod0_bytes);
    return '<div class="mgav-title"><b>' + esc(asset.name) + '</b><span>' + esc(asset.category) + '</span></div>' +
      '<div class="mgav-specs">' +
        '<span><small>SIZE</small>' + dimTxt + '</span>' +
        '<span><small>TRIANGLES</small>' + (tri ? Number(tri).toLocaleString('en-US') : '—') + '</span>' +
        '<span><small>GLB</small>' + (bytes ? kb(bytes) + ' · ' + (lodUsed === 'lod1' ? 'LOD1' : 'LOD0') : 'schematic') + '</span>' +
        '<span><small>PARTS</small>' + (partsN || '—') + '</span>' +
        '<span><small>LICENCE</small>MathGem original · MIT</span>' +
      '</div>' + (asset.note ? '<p class="mgav-assetnote">' + esc(asset.note) + '</p>' : '');
  }
  function clearModel() {
    if (st.model && st.scene) {
      st.scene.remove(st.model);
      st.model.traverse(function (o) { if (o.isMesh && o.geometry && o.geometry.dispose && o.userData.ownsGeometry) o.geometry.dispose(); });
    }
    st.model = null;
  }
  function placeModel(g, asset, source, lodUsed) {
    clearModel();
    var wrapper = new T.Group(); wrapper.name = 'asset-' + asset.id;
    wrapper.add(g); st.scene.add(wrapper); st.model = wrapper;
    g.updateMatrixWorld(true);
    var box = new T.Box3().setFromObject(g), sz = new T.Vector3(); box.getSize(sz);
    var dims = Math.max(sz.x, sz.y, sz.z) || 1;
    var desired = asset.id === 'cricket_pitch' ? 2.0 : (asset.id === 'lab_table' ? 1.85 : 1.35);
    var sc = desired / dims; g.scale.multiplyScalar(sc);
    g.updateMatrixWorld(true);
    box.setFromObject(g); var c = box.getCenter(new T.Vector3());
    g.position.x -= c.x; g.position.z -= c.z; g.position.y -= (source === 'fallback' ? 0 : box.min.y);
    if (source === 'fallback') { g.position.y -= box.min.y; }
    g.updateMatrixWorld(true);
    box.setFromObject(g); box.getSize(sz);
    st.target.set(0, Math.max(0.35, sz.y * 0.5), 0);
    st.radius = Math.max(2.6, Math.min(5.0, 2.28 * desired));
    st.theta = 0.72; st.phi = 1.12;
    g.traverse(function (o) { if (o.isMesh) { o.castShadow = !(o.material && o.material.transmission > 0); o.receiveShadow = true; } });
    st.source = source;
    setStatus(source === 'glb' ? 'Blender GLB · Draco · ' + (lodUsed === 'lod1' ? 'LOD1' : 'LOD0') + ' · ' + kb(lodUsed === 'lod1' ? asset.lod1_bytes : asset.lod0_bytes) : 'Schematic fallback · procedural');
    setMsg(source === 'glb' ? '' : (st.fallbackReason || 'GLB unavailable on this device — showing a procedural schematic fallback.'));
    byId('mgavInfo').innerHTML = assetInfo(asset, source, lodUsed);
    overlay.dataset.source = source; overlay.dataset.asset = asset.id;
  }
  function selectAsset(id) {
    var asset = null;
    for (var i = 0; i < st.assets.length; i++) if (st.assets[i].id === id) { asset = st.assets[i]; break; }
    if (!asset) return;
    st.current = id; st.fallbackReason = '';
    renderList();
    setStatus('Loading ' + asset.name + '…'); setMsg('');
    byId('mgavInfo').innerHTML = '<div class="mgav-title"><b>' + esc(asset.name) + '</b><span>' + esc(asset.category) + '</span></div>';
    var token = ++st.token;
    if (!st.three || !A || !A.shouldUseGLB()) {
      st.fallbackReason = 'WebGL or GLB loading is unavailable on this device — showing a procedural schematic fallback.';
      return showFallback(asset, token);
    }
    var opts = { lod: st.lod === 'low' ? 'low' : 'high', envMapIntensity: 1.05 };
    A.load(id, opts).then(function (g) {
      if (token !== st.token) return;
      st.loadedIds[id] = (st.loadedIds[id] || 0) + 1;
      placeModel(g, asset, 'glb', opts.lod === 'low' ? 'lod1' : 'lod0');
    }).catch(function (e) {
      if (token !== st.token) return;
      st.fallbackReason = 'GLB could not be loaded (' + ((e && e.message) || e) + ') — showing a procedural schematic fallback.';
      showFallback(asset, token);
    });
  }
  function showFallback(asset, token) {
    if (token !== st.token) return;
    var g = A && A.fallback ? A.fallback(asset.id) : null;
    if (!g) { setStatus('Fallback unavailable'); setMsg('WebGL is unavailable, so no 3D preview can be drawn on this device.'); return; }
    // scale schematic to a sensible preview size (real metres)
    g.traverse(function (o) { if (o.isMesh) { o.userData.ownsGeometry = true; } });
    placeModel(g, asset, 'fallback', null);
  }

  function open(startId) {
    build();
    if (!st.open) {
      st.open = true; overlay.classList.add('open'); doc.body.classList.add('mgav-open');
      doc.body.style.overflow = 'hidden';
      if (!st.assets.length) {
        if (A) A.list().then(function (list) { st.assets = list; renderList(); if (!st.current) selectAsset(startId || 'cricket_ball'); else if (startId) selectAsset(startId); })
          .catch(function () { st.assets = []; renderList(); setMsg('Asset manifest could not be loaded. Check that assets/blender/manifest.json is deployed.'); });
        else setMsg('Asset manager is not loaded.');
      }
      if (setupThree()) { size(); st.t0 = performance.now(); st.last = 0; if (!st.raf) st.raf = root.requestAnimationFrame(frame); }
      else { setStatus('WebGL unavailable · schematic fallback'); }
      if (startId) selectAsset(startId);
    } else if (startId) selectAsset(startId);
    try { byId('mgavClose').focus({ preventScroll: true }); } catch (e) { }
  }
  function close() {
    if (!st.open) return;
    st.open = false; overlay.classList.remove('open'); doc.body.classList.remove('mgav-open');
    doc.body.style.overflow = '';
    if (st.raf) { root.cancelAnimationFrame(st.raf); st.raf = 0; }
  }
  function boot() { build(); }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();

  root.MathGemAssetViewer = {
    version: '1.0.0', open: open, close: close,
    select: function (id) { if (!st.open) open(id); else selectAsset(id); },
    status: function () {
      return { open: st.open, current: st.current, source: st.source, lod: st.lod, loadedIds: Object.keys(st.loadedIds), three: st.three, assetCount: st.assets.length, fps: st.fps };
    }
  };
})(typeof window !== 'undefined' ? window : this);

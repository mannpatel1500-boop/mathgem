/*!
 * MathGem Blender Asset Manager v1.0.0 (MIT)
 * Lazy-loads the original Blender-built GLB assets (assets/blender/manifest.json) through the
 * vendored Three.js r160 GLTFLoader + Draco decoder (ES modules, imported on demand).
 * Every loader call resolves to a THREE.Group clone; callers keep their procedural meshes as a
 * fallback and only hide them after a GLB is ready. No WebGL or missing files never break the page.
 */
(function (root) {
  'use strict';
  var BASE = 'assets/blender/';
  var VERSION = '3991';
  var doc = root.document;
  var manifestPromise = null, manifestData = null;
  var loaderPromise = null, gltfLoader = null, dracoLoader = null;
  var templates = {}, pending = {}, failed = {}, stats = { requests: 0, loaded: 0, failed: 0, bytes: 0, ms: 0 };
  var startedAt = (root.performance && performance.now) ? performance.now() : 0;

  function baseURL() { return new URL(BASE, doc.baseURI).href; }
  function assetURL(entry, lodKey) {
    var file = lodKey === 'lod1' && entry.lod1 ? entry.lod1 : (entry.lod0 || entry.file);
    return baseURL() + file;
  }
  function shouldUseGLB(opts) {
    opts = opts || {};
    if (!root.THREE || opts.disabled) return false;
    if (navigator.connection && navigator.connection.saveData) return false;
    if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 1) return false;
    return true;
  }
  function loadManifest() {
    if (manifestPromise) return manifestPromise;
    manifestPromise = fetch(BASE + 'manifest.json').then(function (r) {
      if (!r.ok) throw new Error('manifest HTTP ' + r.status);
      return r.json();
    }).then(function (m) {
      manifestData = m;
      return m;
    }).catch(function (e) {
      manifestPromise = null;
      throw e;
    });
    return manifestPromise;
  }
  function findEntry(m, id) {
    var list = (m && m.assets) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function loadLoader() {
    if (loaderPromise) return loaderPromise;
    loaderPromise = import(new URL('vendor/mg-gltf.js?v=' + VERSION, doc.baseURI).href).then(function () {
      var G = root.MathGemGLTF;
      if (!G || !G.GLTFLoader || !G.DRACOLoader) throw new Error('GLTF loader bridge missing');
      dracoLoader = new G.DRACOLoader();
      dracoLoader.setDecoderPath(new URL('vendor/draco/', doc.baseURI).href);
      dracoLoader.setDecoderConfig({ type: 'wasm' });
      gltfLoader = new G.GLTFLoader();
      gltfLoader.setDRACOLoader(dracoLoader);
      return gltfLoader;
    }).catch(function (e) {
      loaderPromise = null;
      throw e;
    });
    return loaderPromise;
  }
  function prepareTemplate(tpl) {
    var T = root.THREE;
    tpl.traverse(function (o) {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(function (m) {
        if (!m) return;
        if (m.map) { m.map.anisotropy = 4; }
        if (m.normalMap) { m.normalMap.anisotropy = 4; }
        if (m.isMeshStandardMaterial) {
          if (m.transmission && m.transmission > 0) { m.envMapIntensity = 1.35; m.transparent = true; o.castShadow = false; }
          else { m.envMapIntensity = 1.0; }
          if (m.roughness != null && m.roughness < 0.08 && m.metalness > 0.7) m.roughness = 0.12;
        }
      });
    });
    return tpl;
  }
  function cloneAsset(tpl, opts) {
    opts = opts || {};
    var g = tpl.clone(true);
    var shadows = opts.shadows !== false;
    var envI = opts.envMapIntensity;
    g.traverse(function (o) {
      if (!o.isMesh) return;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      var glass = false;
      mats.forEach(function (m) { if (m && m.transmission && m.transmission > 0) glass = true; });
      o.castShadow = shadows && !glass;
      o.receiveShadow = shadows && !glass;
      if (envI != null) mats.forEach(function (m) { if (m && m.isMeshStandardMaterial) m.envMapIntensity = envI; });
    });
    g.userData.assetId = opts.id || g.userData.assetId;
    return g;
  }
  function loadTemplate(id, lodKey, opts) {
    var key = id + ':' + lodKey;
    if (templates[key]) return Promise.resolve(templates[key]);
    if (pending[key]) return pending[key];
    opts = opts || {};
    stats.requests++;
    var t0 = (root.performance && performance.now) ? performance.now() : 0;
    pending[key] = Promise.all([loadManifest(), loadLoader()]).then(function (res) {
      var entry = findEntry(res[0], id);
      if (!entry) throw new Error('Unknown asset: ' + id);
      var useLod = lodKey === 'lod1' && entry.lod1 ? 'lod1' : 'lod0';
      var url = assetURL(entry, useLod);
      return gltfLoader.loadAsync(url).then(function (gltf) {
        var tpl = prepareTemplate(gltf.scene);
        tpl.userData.assetId = id;
        tpl.userData.entry = { id: entry.id, name: entry.name, lod: useLod, file: useLod === 'lod1' ? entry.lod1 : entry.lod0 };
        templates[key] = tpl;
        delete pending[key];
        stats.loaded++;
        stats.bytes += (useLod === 'lod1' ? entry.lod1_bytes : entry.lod0_bytes) || 0;
        stats.ms = Math.round(((root.performance && performance.now ? performance.now() : 0) - startedAt));
        return tpl;
      });
    }).catch(function (err) {
      delete pending[key];
      failed[id] = String((err && err.message) || err);
      stats.failed++;
      throw err;
    });
    return pending[key];
  }
  /* Load a cloned asset instance. opts: { lod: 'high'|'low', shadows, envMapIntensity } */
  function load(id, opts) {
    opts = opts || {};
    if (!shouldUseGLB(opts)) return Promise.reject(new Error('GLB loading disabled for this session'));
    var low = opts.lod === 'low';
    return loadTemplate(id, low ? 'lod1' : 'lod0', opts).then(function (tpl) {
      var g = cloneAsset(tpl, { id: id, shadows: opts.shadows, envMapIntensity: opts.envMapIntensity });
      return g;
    });
  }
  function addTo(host, group, opts) {
    opts = opts || {};
    if (opts.scale != null) group.scale.setScalar(opts.scale);
    if (opts.position) group.position.set(opts.position[0], opts.position[1], opts.position[2]);
    if (opts.rotation) group.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
    if (opts.name) group.name = opts.name;
    host.add(group);
    return group;
  }
  function loadInto(host, id, opts) {
    opts = opts || {};
    return load(id, opts).then(function (g) { return addTo(host, g, opts); });
  }
  function boxOf(g) {
    var T = root.THREE;
    g.updateMatrixWorld(true);
    var b = new T.Box3().setFromObject(g), s = new T.Vector3(); b.getSize(s);
    return { box: b, size: s, center: b.getCenter(new T.Vector3()) };
  }
  /* Returns a promise that resolves to a group scaled so its largest dimension = maxDim. */
  function loadFitted(id, opts, maxDim) {
    return load(id, opts).then(function (g) {
      var b = boxOf(g), d = Math.max(b.size.x, b.size.y, b.size.z) || 1;
      g.scale.multiplyScalar(maxDim / d);
      return g;
    });
  }
  function hideProcedural(group, keepNames) {
    if (!group) return;
    group.traverse(function (o) {
      if (!o.isMesh) return;
      if (keepNames && keepNames.indexOf(o.name) >= 0) return;
      o.visible = false;
    });
  }
  /* Recolour a leather (or any) base-colour texture from a source map by luminance gradient. */
  function recolourMap(tex, dark, light) {
    var T = root.THREE;
    try {
      var img = tex.image;
      var w = img.width || img.videoWidth || 256, h = img.height || 256;
      var c = doc.createElement('canvas'); c.width = w; c.height = h;
      var ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, w, h);
      var data = ctx.getImageData(0, 0, w, h), d = data.data;
      var l0 = 0.30, l1 = 0.62;
      for (var i = 0; i < d.length; i += 4) {
        var lum = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255;
        var t = Math.max(0, Math.min(1, (lum - l0) / (l1 - l0)));
        d[i] = Math.round(dark[0] + (light[0] - dark[0]) * t);
        d[i + 1] = Math.round(dark[1] + (light[1] - dark[1]) * t);
        d[i + 2] = Math.round(dark[2] + (light[2] - dark[2]) * t);
      }
      ctx.putImageData(data, 0, 0);
      var out = new T.CanvasTexture(c);
      out.flipY = tex.flipY; out.colorSpace = tex.colorSpace; out.wrapS = tex.wrapS; out.wrapT = tex.wrapT;
      out.anisotropy = 4; out.needsUpdate = true;
      return out;
    } catch (e) { return tex; }
  }
  function recolourLeather(group, dark, light) {
    var cache = {};
    group.traverse(function (o) {
      if (!o.isMesh) return;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      var next = mats.map(function (m) {
        if (!m || !m.map || !m.isMeshStandardMaterial) return m;
        var id = m.uuid;
        if (!cache[id]) {
          var c = m.clone(); c.map = recolourMap(m.map, dark, light); c.needsUpdate = true;
          cache[id] = c;
        }
        return cache[id];
      });
      o.material = Array.isArray(o.material) ? next : next[0];
    });
    return group;
  }
  function prefetch(ids, opts) {
    if (!shouldUseGLB(opts)) return Promise.resolve([]);
    opts = opts || {};
    return loadManifest().then(function () {
      return Promise.all(ids.map(function (id) {
        return loadTemplate(id, opts.lod === 'low' ? 'lod1' : 'lod0', opts).then(function () { return { id: id, ok: true }; }, function (e) { return { id: id, ok: false, error: String(e && e.message || e) }; });
      }));
    }).catch(function (e) { return ids.map(function (id) { return { id: id, ok: false, error: String(e && e.message || e) }; }); });
  }
  function list() {
    return loadManifest().then(function (m) { return m.assets || []; });
  }
  function status() {
    return {
      version: VERSION, manifest: !!manifestData, loaderReady: !!gltfLoader,
      loadedTemplates: Object.keys(templates), pending: Object.keys(pending), failed: Object.assign({}, failed), stats: Object.assign({}, stats)
    };
  }
  /* ---------- simple procedural fallback for the 3D equipment gallery ---------- */
  function fallbackMaterial(color, opts) {
    opts = opts || {};
    var T = root.THREE;
    return new T.MeshStandardMaterial({
      color: color, roughness: opts.roughness != null ? opts.roughness : 0.5,
      metalness: opts.metalness != null ? opts.metalness : 0.15,
      transparent: !!opts.transparent, opacity: opts.opacity != null ? opts.opacity : 1,
      emissive: opts.emissive || 0x000000
    });
  }
  function proceduralFallback(id) {
    var T = root.THREE;
    if (!T) return null;
    var g = new T.Group(); g.name = 'fallback-' + id;
    function add(geo, mat, pos, rot) {
      var m = new T.Mesh(geo, mat); if (pos) m.position.set(pos[0], pos[1], pos[2]);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]); m.castShadow = true; g.add(m); return m;
    }
    var wood = fallbackMaterial(0xd9c39a, { roughness: 0.7 }), steel = fallbackMaterial(0xb8c2cc, { roughness: 0.3, metalness: 0.8 });
    var glass = fallbackMaterial(0xbfe0ee, { roughness: 0.08, metalness: 0, transparent: true, opacity: 0.38 });
    switch (id) {
      case 'cricket_ball':
        add(new T.SphereGeometry(0.036, 20, 14), fallbackMaterial(0x8e1f1c, { roughness: 0.58 }));
        add(new T.TorusGeometry(0.0365, 0.0016, 6, 28), fallbackMaterial(0xf1dfba, { roughness: 0.7 }));
        break;
      case 'cricket_stumps':
        for (var s = -1; s <= 1; s++) {
          add(new T.CylinderGeometry(0.018, 0.02, 0.7112, 10), s === 0 ? steel : wood, [s * 0.095, 0.3556, 0]);
        }
        add(new T.CylinderGeometry(0.008, 0.008, 0.09, 8), wood, [-0.045, 0.726, 0], [0, 0, Math.PI / 2]);
        add(new T.CylinderGeometry(0.008, 0.008, 0.09, 8), wood, [0.045, 0.726, 0], [0, 0, Math.PI / 2]);
        break;
      case 'cricket_pitch':
        add(new T.BoxGeometry(20.12, 3.05, 0.004), fallbackMaterial(0xb49a6e, { roughness: 0.95 }), [0, 0, 0.002]);
        break;
      case 'pendulum_stand':
        add(new T.BoxGeometry(0.36, 0.24, 0.03), steel, [0, 0, 0.015]);
        add(new T.CylinderGeometry(0.012, 0.012, 1.22, 12), steel, [0, 0, 0.62]);
        add(new T.BoxGeometry(0.42, 0.02, 0.02), steel, [0.2, 0, 1.22]);
        add(new T.CylinderGeometry(0.004, 0.004, 0.7, 6), steel, [0.38, 0, 0.87]);
        add(new T.SphereGeometry(0.05, 18, 12), fallbackMaterial(0xd8a02a, { roughness: 0.25, metalness: 0.85 }), [0.38, 0, 0.52]);
        break;
      case 'helical_spring':
        add(new T.TorusKnotGeometry(0.045, 0.008, 96, 8, 2, 18), steel, [0, 0, 0.44]);
        break;
      case 'lab_beaker':
        add(new T.CylinderGeometry(0.055, 0.052, 0.12, 28, 1, true), glass, [0, 0, 0.06]);
        add(new T.CylinderGeometry(0.052, 0.052, 0.004, 28), glass, [0, 0, 0.002]);
        break;
      case 'lab_flask':
        add(new T.ConeGeometry(0.066, 0.1, 28, 1, true), glass, [0, 0, 0.05]);
        add(new T.CylinderGeometry(0.017, 0.017, 0.055, 20, 1, true), glass, [0, 0, 0.127]);
        break;
      case 'glass_prism':
        add(new T.CylinderGeometry(0.055, 0.055, 0.11, 3), glass, [0, 0, 0.055], [0, 0, 0]);
        break;
      case 'convex_lens':
      case 'concave_lens': {
        var lens = add(new T.SphereGeometry(0.036, 24, 16), glass); lens.scale.set(1, 1, id === 'convex_lens' ? 0.35 : 0.22);
        break;
      }
      case 'bar_magnet':
        add(new T.BoxGeometry(0.05, 0.032, 0.05), fallbackMaterial(0xc9342c, { roughness: 0.35, metalness: 0.5 }), [-0.025, 0, 0]);
        add(new T.BoxGeometry(0.05, 0.032, 0.05), fallbackMaterial(0x2f62c9, { roughness: 0.35, metalness: 0.5 }), [0.025, 0, 0]);
        break;
      case 'resistor':
        add(new T.CylinderGeometry(0.011, 0.011, 0.035, 16), fallbackMaterial(0xd8c7a4, { roughness: 0.5 }), [0, 0, 0], [0, 0, Math.PI / 2]);
        add(new T.CylinderGeometry(0.0018, 0.0018, 0.07, 8), steel, [0, 0, 0], [0, 0, Math.PI / 2]);
        break;
      case 'battery_cell':
        add(new T.CylinderGeometry(0.0145, 0.0145, 0.052, 20), fallbackMaterial(0x3d5a99, { roughness: 0.35, metalness: 0.4 }), [0, 0, 0.026]);
        add(new T.CylinderGeometry(0.006, 0.006, 0.006, 12), fallbackMaterial(0xc9a545, { roughness: 0.2, metalness: 0.9 }), [0, 0, 0.055]);
        break;
      case 'h2o_molecule': {
        var o = fallbackMaterial(0xc41c1c, { roughness: 0.2 }), h = fallbackMaterial(0xf1f4f7, { roughness: 0.24 }), b = fallbackMaterial(0x7e8b99, { roughness: 0.32, metalness: 0.5 });
        add(new T.SphereGeometry(0.042, 22, 16), o);
        add(new T.SphereGeometry(0.026, 18, 12), h, [0.079, 0, 0.058]);
        add(new T.SphereGeometry(0.026, 18, 12), h, [-0.079, 0, 0.058]);
        add(new T.CylinderGeometry(0.012, 0.012, 0.094, 12), b, [0.039, 0, 0.029], [0, 0, -0.63]);
        add(new T.CylinderGeometry(0.012, 0.012, 0.094, 12), b, [-0.039, 0, 0.029], [0, 0, 0.63]);
        break;
      }
      case 'satellite':
        add(new T.BoxGeometry(0.5, 0.45, 0.55), fallbackMaterial(0xd2a13c, { roughness: 0.3, metalness: 0.8 }));
        add(new T.BoxGeometry(1.8, 0.03, 0.62), fallbackMaterial(0x21408f, { roughness: 0.25, metalness: 0.4, emissive: 0x081632 }), [-1.2, 0, 0]);
        add(new T.BoxGeometry(1.8, 0.03, 0.62), fallbackMaterial(0x21408f, { roughness: 0.25, metalness: 0.4, emissive: 0x081632 }), [1.2, 0, 0]);
        add(new T.SphereGeometry(0.32, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), fallbackMaterial(0xe6e9ee, { roughness: 0.25, metalness: 0.5 }), [0, 0, 0.4]);
        break;
      case 'spur_gear':
        add(new T.TorusGeometry(0.062, 0.018, 12, 28), steel, [0, 0, 0], [0, 0, 0]);
        add(new T.CylinderGeometry(0.02, 0.02, 0.042, 20), steel, [0, 0, 0], [Math.PI / 2, 0, 0]);
        break;
      case 'pulley':
        add(new T.CylinderGeometry(0.055, 0.055, 0.03, 28), steel, [0, 0, 0], [0, 0, Math.PI / 2]);
        add(new T.BoxGeometry(0.008, 0.008, 0.34), fallbackMaterial(0xcfd6dc, { roughness: 0.8 }), [-0.058, 0, -0.15]);
        add(new T.BoxGeometry(0.008, 0.008, 0.34), fallbackMaterial(0xcfd6dc, { roughness: 0.8 }), [0.058, 0, -0.15]);
        break;
      case 'lab_table':
        add(new T.BoxGeometry(1.8, 0.8, 0.04), fallbackMaterial(0x8f99a4, { roughness: 0.35, metalness: 0.75 }), [0, 0, 0.9]);
        add(new T.BoxGeometry(1.65, 0.72, 0.03), fallbackMaterial(0x5c6670, { roughness: 0.5, metalness: 0.6 }), [0, 0, 0.3]);
        [[-0.85, -0.35], [0.85, -0.35], [-0.85, 0.35], [0.85, 0.35]].forEach(function (p) {
          add(new T.BoxGeometry(0.045, 0.045, 0.88), steel, [p[0], p[1], 0.44]);
        });
        break;
      case 'telescope':
        add(new T.CylinderGeometry(0.055, 0.065, 0.85, 22), fallbackMaterial(0xe8ecef, { roughness: 0.3, metalness: 0.35 }), [0, 0, 1.05], [Math.PI / 2.6, 0, 0]);
        add(new T.CylinderGeometry(0.012, 0.012, 1.2, 10), steel, [0, 0, 0.6]);
        for (var l = 0; l < 3; l++) {
          var a = l * 2.094;
          add(new T.CylinderGeometry(0.012, 0.012, 1.05, 8), steel, [Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.5], [Math.sin(a) * 0.42, -Math.cos(a) * 0.42, 0]);
        }
        break;
      default:
        add(new T.BoxGeometry(0.2, 0.2, 0.2), steel, [0, 0, 0.1]);
    }
    return g;
  }

  root.MathGemAssets = {
    version: VERSION, base: BASE,
    shouldUseGLB: shouldUseGLB,
    manifest: loadManifest, list: list,
    load: load, loadInto: loadInto, loadFitted: loadFitted, prefetch: prefetch,
    recolourLeather: recolourLeather, hideProcedural: hideProcedural,
    boxOf: boxOf, status: status, fallback: proceduralFallback
  };
})(typeof window !== 'undefined' ? window : this);

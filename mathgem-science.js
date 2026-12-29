/*!
 * MathGem Science Engine v1.0.0
 * Pure, rendering-independent SI calculation core shared by 2D, 3D and Real World views.
 * Works in browsers (window.MathGemScience) and Node.js (module.exports).
 * MIT License — Copyright (c) 2026 Mann Patel / MathGem.
 *
 * Conventions:
 *  - SI units throughout: metre (m), kilogram (kg), second (s), radian (rad), kelvin (K), ampere (A), volt (V), ohm (Ω).
 *  - Angles in public JSON parameter objects are degrees; internal maths uses radians.
 *  - Every module documents its governing equations, assumptions and numerical method.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MathGemScience = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var DEG = Math.PI / 180;

  /* ------------------------------------------------------------------
   * Physical constants (CODATA 2018 / SI exact definitions where given)
   * ------------------------------------------------------------------ */
  var constants = Object.freeze({
    gEarth: 9.81,              // m/s²  standard gravity used in school physics (CGPM conventional value)
    gLocal: 9.80665,           // m/s²  standard acceleration of gravity (exact conventional value)
    G: 6.67430e-11,            // m³ kg⁻¹ s⁻² gravitational constant
    c: 299792458,              // m/s   speed of light in vacuum (exact)
    Rgas: 8.314462618,         // J mol⁻¹ K⁻¹ molar gas constant (exact)
    kB: 1.380649e-23,          // J/K   Boltzmann constant (exact)
    NA: 6.02214076e23,         // mol⁻¹ Avogadro constant (exact)
    eCharge: 1.602176634e-19,  // C     elementary charge (exact)
    rhoAirSeaLevel: 1.225,     // kg/m³ ISA sea-level air density at 15 °C (standard atmosphere)
    Mearth: 5.9722e24,         // kg    Earth mass (nominal)
    Rearth: 6.371e6,           // m     Earth mean radius
    Mmoon: 7.342e22,           // kg    Moon mass
    Rsun: 6.957e8,             // m     Sun nominal radius
    Msun: 1.98847e30,          // kg    Sun mass
    AU: 1.495978707e11         // m     astronomical unit (exact by definition)
  });

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function isNum(x) { return typeof x === 'number' && Number.isFinite(x); }
  function rad(deg) { return deg * DEG; }
  function deg(r) { return r / DEG; }

  /* ------------------------------------------------------------------
   * Generic explicit Runge–Kutta 4 integrator with fixed step and
   * event interpolation. `derivative(state, t)` returns an array.
   * ------------------------------------------------------------------ */
  function rk4Step(derivative, state, t, h) {
    var n = state.length, i, k1, k2, k3, k4, tmp = new Array(n), out = new Array(n);
    k1 = derivative(state, t);
    for (i = 0; i < n; i++) tmp[i] = state[i] + 0.5 * h * k1[i];
    k2 = derivative(tmp, t + 0.5 * h);
    for (i = 0; i < n; i++) tmp[i] = state[i] + 0.5 * h * k2[i];
    k3 = derivative(tmp, t + 0.5 * h);
    for (i = 0; i < n; i++) tmp[i] = state[i] + h * k3[i];
    k4 = derivative(tmp, t + h);
    for (i = 0; i < n; i++) out[i] = state[i] + h * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) / 6;
    return out;
  }

  function integrate(initial, derivative, opt) {
    opt = opt || {};
    var dt = opt.dt || 1 / 240;
    var duration = opt.duration || 12;
    var maxSteps = opt.maxSteps || 200000;
    var event = typeof opt.event === 'function' ? opt.event : null; // event(state, t) -> true when triggered
    var t = opt.t0 || 0;
    var s = initial.slice();
    var rows = [{ t: t, state: s.slice() }];
    var events = [];
    var steps = 0;
    var stop = false;
    while (t < duration - 1e-12 && !stop && steps < maxSteps) {
      var h = Math.min(dt, duration - t);
      var next = rk4Step(derivative, s, t, h);
      var bad = false;
      for (var i = 0; i < next.length; i++) if (!isFinite(next[i])) bad = true;
      if (bad) { events.push({ type: 'numerical', t: t }); break; }
      if (event && event(next, t + h)) {
        // Bisection on the step to locate the event time to ~1e-9 s.
        var lo = 0, hi = h;
        for (var k = 0; k < 40; k++) {
          var mid = 0.5 * (lo + hi);
          var probe = rk4Step(derivative, s, t, mid);
          if (event(probe, t + mid)) hi = mid; else lo = mid;
        }
        var hitT = t + hi;
        var hit = rk4Step(derivative, s, t, hi);
        hit = opt.onEvent ? opt.onEvent(hit, hitT) : hit;
        events.push({ type: opt.eventName || 'event', t: hitT, state: hit.slice() });
        rows.push({ t: hitT, state: hit.slice() });
        t = hitT; s = hit;
        if (opt.stopOnEvent !== false) { stop = true; break; }
      }
      t += h; s = next; steps++;
      if (steps % (opt.recordEvery || 1) === 0) rows.push({ t: t, state: s.slice() });
    }
    if (rows[rows.length - 1].t < t - 1e-12) rows.push({ t: t, state: s.slice() });
    return { rows: rows, events: events, duration: t, dt: dt };
  }

  function sampleRows(rows, t) {
    if (!rows || !rows.length) return null;
    if (t <= rows[0].t) return rows[0].state.slice();
    var last = rows[rows.length - 1];
    if (t >= last.t) return last.state.slice();
    var lo = 0, hi = rows.length - 1;
    while (hi - lo > 1) {
      var m = (lo + hi) >> 1;
      if (rows[m].t <= t) lo = m; else hi = m;
    }
    var a = rows[lo], b = rows[hi], u = (t - a.t) / (b.t - a.t || 1);
    var out = new Array(a.state.length);
    for (var i = 0; i < a.state.length; i++) out[i] = a.state[i] + (b.state[i] - a.state[i]) * u;
    return out;
  }

  /* ------------------------------------------------------------------
   * Kinematics: free fall from rest under uniform gravity (no drag).
   * y(t) = h − ½ g t², v(t) = g t.
   * ------------------------------------------------------------------ */
  var freeFall = {
    distance: function (t, g) { return 0.5 * (isNum(g) ? g : constants.gEarth) * t * t; },
    velocity: function (t, g) { return (isNum(g) ? g : constants.gEarth) * t; },
    fallTime: function (h, g) { return Math.sqrt(2 * h / (isNum(g) ? g : constants.gEarth)); }
  };

  /* ------------------------------------------------------------------
   * PROJECTILE MOTION — shared by the flagship 2D / 3D / Real World views.
   *
   * Ideal model (closed form, vacuum, level ground at y = 0):
   *   x(t) = v₀ cosθ · t
   *   y(t) = h + v₀ sinθ · t − ½ g t²
   *   T = (v₀ sinθ + √((v₀ sinθ)² + 2gh)) / g
   *   R = v₀ cosθ · T,  H = h + (v₀ sinθ)²/(2g) if v₀ sinθ > 0 else h
   *
   * Realistic model (numerical, RK4, fixed dt):
   *   a = (0, −g) + a_drag + a_magnus
   *   v_rel = v − w            (w = horizontal wind vector, m/s)
   *   a_drag = −½ ρ Cd A |v_rel| v_rel / m      (quadratic drag, A = πr²)
   *   a_magnus = ½ ρ Cl A |v_rel|² (ω̂ × v̂_rel) / m   (Kutta–Joukowski type lift)
   *   Cl = clamp(kCl · S, 0, Cl_max), S = r|ω|/|v_rel| (dimensionless spin factor)
   *
   * Ground contact: y ≤ 0. First impact ends the primary flight. Optional simple
   * bounce model: v_y⁺ = −e·v_y⁻, horizontal speed reduced by a Coulomb-friction
   * impulse bound (μ is the surface friction coefficient). This bounce model is a
   * deliberately simple textbook approximation, not a coupled contact simulation.
   *
   * ASSUMPTIONS / LIMITS (do not over-claim):
   *  - Constant air density and uniform gravity; flat non-rotating ground.
   *  - Drag coefficient Cd is an input (typical sphere ≈ 0.47 in subcritical flow).
   *  - Magnus coefficient kCl = 0.5 (Cl capped at 0.6) is an illustrative empirical
   *    model; it is NOT validated for cricket seam swing, reverse swing or
   *    boundary-layer transition. Readouts label it as a qualitative aerodynamic term.
   * ------------------------------------------------------------------ */
  var projectile = {
    defaults: function () {
      return {
        speed: 30,          // m/s initial speed
        angle: 30,          // degrees above horizontal
        height: 1.6,        // m release height
        mass: 0.163,        // kg  (regulation cricket ball ≈ 155.9–163 g)
        radius: 0.036,      // m   (regulation circumference 22.4–22.9 cm → r ≈ 35.6–36.4 mm)
        gravity: 9.81,      // m/s²
        windSpeed: 0,       // m/s magnitude
        windDir: 0,         // degrees, direction the wind blows TOWARDS relative to +x launch axis
        airDensity: 1.225,  // kg/m³
        dragCoeff: 0.47,    // dimensionless
        spinRpm: 0,         // revolutions per minute
        spinAz: 0,          // degrees azimuth of spin axis in horizontal plane (0 = +z backspin axis, 90 = +x side-spin axis)
        spinEl: 0,          // degrees elevation of spin axis above horizontal
        restitution: 0.55,  // ground coefficient of restitution (bounce height / drop height = e²)
        friction: 0.4,      // dimensionless surface friction coefficient for bounce approximation
        physics: 'realistic' // 'ideal' | 'realistic'
      };
    },
    normalize: function (p) {
      var d = projectile.defaults(); p = p || {};
      function num(k, lo, hi) { var v = Number(p[k]); return isFinite(v) ? clamp(v, lo, hi) : d[k]; }
      return {
        speed: num('speed', 0, 250),
        angle: num('angle', -90, 90),
        height: num('height', 0, 500),
        mass: num('mass', 0.001, 100),
        radius: num('radius', 0.001, 10),
        gravity: num('gravity', 0.01, 100),
        windSpeed: num('windSpeed', -100, 100),
        windDir: num('windDir', -360, 360),
        airDensity: num('airDensity', 0, 100),
        dragCoeff: num('dragCoeff', 0, 3),
        spinRpm: num('spinRpm', -12000, 12000),
        spinAz: num('spinAz', -360, 360),
        spinEl: num('spinEl', -90, 90),
        restitution: num('restitution', 0, 0.99),
        friction: num('friction', 0, 2),
        physics: p.physics === 'ideal' ? 'ideal' : 'realistic'
      };
    },
    idealFlight: function (p, g) {
      var v0 = Math.max(0, +p.speed || 0), a = rad(+p.angle || 0), h = Math.max(0, +p.height || 0);
      g = isNum(g) ? g : (isNum(+p.gravity) ? +p.gravity : constants.gEarth);
      if (!(g > 0)) g = constants.gEarth;
      var vx = v0 * Math.cos(a), vy = v0 * Math.sin(a);
      var disc = vy * vy + 2 * g * h;
      var T = (vy + Math.sqrt(Math.max(0, disc))) / g;
      var R = vx * T;
      var H = vy > 0 ? h + vy * vy / (2 * g) : h;
      var vImpact = Math.sqrt(vx * vx + Math.pow(vy - g * T, 2));
      return {
        vx: vx, vy: vy, T: T, R: R, H: H,
        timeToApex: vy > 0 ? vy / g : 0,
        xApex: vy > 0 ? vx * vy / g : 0,
        impactVx: vx, impactVy: vy - g * T, impactSpeed: vImpact,
        impactAngleDeg: deg(Math.atan2(-(vy - g * T), vx))
      };
    },
    /* Closed-form position/velocity at time t for ideal flight (clamped to ground). */
    idealAt: function (p, t) {
      var v0 = Math.max(0, +p.speed || 0), a = rad(+p.angle || 0), h = Math.max(0, +p.height || 0);
      var g = isNum(+p.gravity) ? +p.gravity : constants.gEarth; if (!(g > 0)) g = constants.gEarth;
      var vx = v0 * Math.cos(a), vy = v0 * Math.sin(a);
      var f = projectile.idealFlight(p, g);
      var tt = clamp(t, 0, f.T);
      var x = vx * tt, y = Math.max(0, h + vy * tt - 0.5 * g * tt * tt);
      return {
        t: tt, x: x, y: tt >= f.T ? 0 : y, vx: vx, vy: vy - g * tt,
        speed: Math.hypot(vx, vy - g * tt), ax: 0, ay: -g,
        time: tt, state: [x, y, vx, vy - g * tt], ground: tt >= f.T
      };
    },
    /* Aerodynamic accelerations for a state [x,y,vx,vy] plus spin vector (rad/s). */
    acceleration: function (q, state) {
      var vx = state[2], vy = state[3];
      var windRad = rad(q.windDir);
      var wx = q.windSpeed * Math.cos(windRad), wz = q.windSpeed * Math.sin(windRad);
      var rvx = vx - wx, rvy = vy; // wind is horizontal along x; z-wind is lateral (ignored in 2D trajectory except label)
      var speedRel = Math.hypot(rvx, rvy);
      var A = Math.PI * q.radius * q.radius;
      var ax = 0, ay = -q.gravity;
      // Quadratic drag
      if (speedRel > 1e-9 && q.airDensity > 0) {
        var fd = 0.5 * q.airDensity * q.dragCoeff * A * speedRel;
        ax += -fd * rvx / q.mass;
        ay += -fd * rvy / q.mass;
      }
      // Magnus lift (qualitative model, documented above)
      var omega = Math.abs(q.spinRpm) * 2 * Math.PI / 60;
      if (omega > 1e-9 && speedRel > 1e-9 && q.airDensity > 0) {
        var sign = q.spinRpm >= 0 ? 1 : -1;
        var azR = rad(q.spinAz), elR = rad(q.spinEl);
        var ox = Math.sin(azR) * Math.cos(elR);
        var oy = Math.sin(elR);
        var oz = Math.cos(azR) * Math.cos(elR);
        // ω̂ × v̂, with ω scaled by spin rate. Launch plane uses x (range) and y (height); z is lateral.
        var cx = oy * 0 - oz * rvy;
        var cy = oz * rvx - ox * 0;
        var cm = Math.hypot(cx, cy);
        if (cm > 1e-12) {
          var S = q.radius * omega / speedRel;
          var Cl = clamp(0.5 * S, 0, 0.6);
          var fm = 0.5 * q.airDensity * Cl * A * speedRel * speedRel * sign;
          ax += fm * (cx / cm) / q.mass;
          ay += fm * (cy / cm) / q.mass;
        }
      }
      return { ax: ax, ay: ay, rvx: rvx, rvy: rvy, speedRel: speedRel };
    },
    /* Integrate realistic flight with RK4 at fixed dt (default 1/240 s).
     * Returns sampled rows, impact state, bounce rows and summary metrics. */
    simulate: function (params, opt) {
      opt = opt || {};
      var q = projectile.normalize(params);
      var ideal = projectile.idealFlight(q);
      var a = rad(q.angle);
      var state0 = [0, q.height, q.speed * Math.cos(a), q.speed * Math.sin(a)];
      var idealObj = { q: q, rows: null, T: ideal.T, R: ideal.R, H: ideal.H, impact: { t: ideal.T, x: ideal.R, y: 0, vx: ideal.impactVx, vy: ideal.impactVy, speed: ideal.impactSpeed, angleDeg: ideal.impactAngleDeg } };
      if (q.physics === 'ideal') {
        var rowsI = [];
        var Ni = 600, Ti = Math.max(ideal.T, 1e-6);
        for (var i = 0; i <= Ni; i++) { var ti = Ti * i / Ni; rowsI.push(rowForIdeal(q, ideal, ti, i === Ni)); }
        return {
          q: q, model: 'ideal', method: 'analytical closed form',
          rows: rowsI, ideal: idealObj, vacuum: idealObj,
          T: ideal.T, R: ideal.R, H: ideal.H,
          impact: idealObj.impact, events: [{ type: 'impact', t: ideal.T, x: ideal.R, y: 0, vx: ideal.impactVx, vy: ideal.impactVy, speed: ideal.impactSpeed }],
          bounces: [], energy: {
            initialKE: 0.5 * q.mass * q.speed * q.speed, initialPE: q.mass * q.gravity * q.height,
            initial: energyOf(q, state0[1], state0[2], state0[3]),
            impactKE: 0.5 * q.mass * ideal.impactSpeed * ideal.impactSpeed,
            impact: energyOf(q, 0, ideal.impactVx, ideal.impactVy)
          },
          assumptions: idealAssumptions(q)
        };
      }
      var dt = opt.dt || 1 / 240;
      var maxDuration = opt.duration || 12;
      var derivative = function (s) { var acc = projectile.acceleration(q, s); return [s[2], s[3], acc.ax, acc.ay]; };
      var run = integrate(state0, derivative, {
        dt: dt, duration: maxDuration,
        event: function (s) { return s[1] <= 0; },
        onEvent: function (s, t) {
          var vx = s[2], vy = s[3];
          // Cap the recorded impact to the ground plane.
          return [s[0], 0, vx, vy];
        }
      });
      var rows = [], maxY = 0, axPrev = 0, ayPrev = 0;
      var firstImpactIdx = -1;
      for (var r = 0; r < run.rows.length; r++) {
        var rr = run.rows[r], st = rr.state;
        var acc = projectile.acceleration(q, st);
        var row = {
          t: rr.t, x: st[0], y: Math.max(0, st[1]), vx: st[2], vy: st[3],
          ax: acc.ax, ay: acc.ay, speed: Math.hypot(st[2], st[3]),
          ke: 0.5 * q.mass * (st[2] * st[2] + st[3] * st[3]),
          pe: q.mass * q.gravity * Math.max(0, st[1]),
          ground: false
        };
        rows.push(row);
        if (row.y > maxY) maxY = row.y;
      }
      var impactEvent = run.events.find(function (e) { return e.type === 'event'; });
      var impactRow = rows[rows.length - 1];
      if (impactRow) impactRow.ground = true;
      var impact = impactRow ? {
        t: impactRow.t, x: impactRow.x, y: 0, vx: impactRow.vx, vy: impactRow.vy,
        speed: Math.hypot(impactRow.vx, impactRow.vy),
        angleDeg: deg(Math.atan2(-impactRow.vy, Math.abs(impactRow.vx) || 1e-12))
      } : idealObj.impact;

      // Simple bounce sequence after the first ground contact (optional realism control).
      var bounces = [];
      if (impactEvent && q.restitution > 0 && opt.bounces !== false) {
        var bs = state0.slice();
        bs[0] = impact.x; bs[1] = 0;
        bs[2] = impact.vx; bs[3] = -impact.vy; // reflect velocity, then scale by restitution below
        bs[3] = -Math.abs(impact.vy) * q.restitution;
        var vTap = Math.abs(impact.vx);
        bs[2] = Math.max(0, vTap - q.friction * (1 + q.restitution) * q.gravity * dt * 0); // impulse handled at each contact
        var tOff = impact.t;
        var bounceState = [impact.x, 0, Math.max(0, impact.vx), Math.abs(impact.vy) * q.restitution];
        // Coulomb friction impulse at contact: tangential speed reduced by μ(1+e)|v_y⁻|
        bounceState[2] = Math.max(0, Math.abs(impact.vx) - q.friction * (1 + q.restitution) * Math.abs(impact.vy));
        for (var b = 0; b < 3; b++) {
          var tStart = tOff;
          var bRun = integrate(bounceState, derivative, {
            dt: dt, duration: maxDuration, t0: tStart,
            event: function (s) { return s[1] <= 0; },
            onEvent: function (s) { return [s[0], 0, s[2], s[3]]; }
          });
          var bRows = [];
          for (var j = 0; j < bRun.rows.length; j++) {
            var r2 = bRun.rows[j], s2 = r2.state, a2 = projectile.acceleration(q, s2);
            bRows.push({ t: r2.t, x: s2[0], y: Math.max(0, s2[1]), vx: s2[2], vy: s2[3], ax: a2.ax, ay: a2.ay, speed: Math.hypot(s2[2], s2[3]), ke: 0.5 * q.mass * (s2[2] * s2[2] + s2[3] * s2[3]), pe: q.mass * q.gravity * Math.max(0, s2[1]), ground: false });
          }
          var lastB = bRows[bRows.length - 1];
          if (!lastB) break;
          lastB.ground = true;
          bounces.push({ rows: bRows, impact: { t: lastB.t, x: lastB.x, y: 0, vx: lastB.vx, vy: lastB.vy, speed: Math.hypot(lastB.vx, lastB.vy) } });
          tOff = lastB.t;
          if (lastB.speed < 0.05) break;
          bounceState = [lastB.x, 0, Math.max(0, lastB.vx - q.friction * (1 + q.restitution) * Math.abs(lastB.vy)), Math.abs(lastB.vy) * q.restitution];
          if (bounceState[3] < 0.05) break;
        }
      }

      var vacuumRows = null;
      // Vacuum reference uses identical release conditions with gravity only (ideal closed form).
      var vacuumIdeal = projectile.idealFlight({ speed: q.speed, angle: q.angle, height: q.height, gravity: q.gravity });
      var vacuum = {
        T: vacuumIdeal.T, R: vacuumIdeal.R, H: vacuumIdeal.H,
        impact: { t: vacuumIdeal.T, x: vacuumIdeal.R, y: 0, vx: vacuumIdeal.impactVx, vy: vacuumIdeal.impactVy, speed: vacuumIdeal.impactSpeed, angleDeg: vacuumIdeal.impactAngleDeg }
      };

      var energy = {
        initialKE: 0.5 * q.mass * q.speed * q.speed,
        initialPE: q.mass * q.gravity * q.height,
        initial: energyOf(q, q.height, state0[2], state0[3]),
        impactKE: 0.5 * q.mass * (impact.vx * impact.vx + impact.vy * impact.vy),
        impact: energyOf(q, 0, impact.vx, impact.vy)
      };

      return {
        q: q, model: 'realistic', method: 'RK4 fixed step ' + dt.toFixed(5) + ' s, event-interpolated ground contact',
        rows: rows, vacuumRows: null, ideal: idealObj, vacuum: vacuum,
        T: impact.t, R: impact.x, H: maxY, impact: impact,
        events: [{ type: 'impact', t: impact.t, x: impact.x, y: 0, vx: impact.vx, vy: impact.vy, speed: impact.speed }]
          .concat(bounces.map(function (b, i) { return { type: 'bounce', index: i + 1, t: b.impact.t, x: b.impact.x, y: 0, vx: b.impact.vx, vy: b.impact.vy, speed: b.impact.speed }; })),
        bounces: bounces, energy: energy,
        assumptions: realisticAssumptions(q)
      };
    },
    /* Interpolated state at simulation time t from a completed simulate() result. */
    stateAt: function (sim, t) {
      if (!sim || !sim.rows || !sim.rows.length) return null;
      var rows = sim.rows;
      if (t <= 0) return rowOut(rows[0], sim.q);
      if (t <= sim.T || !sim.bounces || !sim.bounces.length) {
        var row = sampleRowObjects(rows, clamp(t, 0, sim.T));
        return rowOut(row, sim.q, t > sim.T);
      }
      var tt = t;
      for (var i = 0; i < sim.bounces.length; i++) {
        var br = sim.bounces[i].rows;
        var t0 = br[0].t, t1 = br[br.length - 1].t;
        if (tt <= t1) return rowOut(sampleRowObjects(br, clamp(tt, t0, t1)), sim.q);
      }
      var lastB = sim.bounces[sim.bounces.length - 1].rows;
      return rowOut(lastB[lastB.length - 1], sim.q, true);
    },
    /* Full-duration (including bounces) for timeline scrubbing. */
    totalDuration: function (sim) {
      if (!sim) return 0;
      if (sim._total) return sim._total;
      var end = sim.T;
      if (sim.bounces && sim.bounces.length) end = sim.bounces[sim.bounces.length - 1].rows.slice(-1)[0].t;
      try { Object.defineProperty(sim, '_total', { value: end, enumerable: false }); } catch (e) { }
      return end;
    },
    /* Explain how the current numbers follow from the formula, with substituted values. */
    explain: function (sim) {
      var q = sim.q, f = sim.ideal, a = rad(q.angle);
      var lines = [];
      lines.push('Release velocity: v₀ = ' + q.speed + ' m/s at ' + q.angle + '° → v₀ₓ = ' + (q.speed * Math.cos(a)).toFixed(3) + ' m/s, v₀ᵧ = ' + (q.speed * Math.sin(a)).toFixed(3) + ' m/s');
      if (sim.model === 'ideal') {
        lines.push('Vacuum flight time: T = (v₀ sinθ + √((v₀ sinθ)² + 2gh)) / g = ' + (f.T).toFixed(4) + ' s');
        lines.push('Range: R = v₀ cosθ · T = ' + f.R.toFixed(3) + ' m (level ground)');
        lines.push('Maximum height: H = h + (v₀ sinθ)²/(2g) = ' + f.H.toFixed(3) + ' m');
        lines.push('Impact speed: |v| = √(v₀ₓ² + (v₀ᵧ − gT)²) = ' + f.impactSpeed.toFixed(3) + ' m/s');
      } else {
        var A = Math.PI * q.radius * q.radius;
        lines.push('Drag scale: ½ρC_dA/m = ' + (0.5 * q.airDensity * q.dragCoeff * A / q.mass).toFixed(6) + ' m⁻¹');
        lines.push('Wind vector: ' + q.windSpeed.toFixed(2) + ' m/s toward ' + q.windDir.toFixed(0) + '°');
        lines.push('Numerical flight time: T = ' + sim.T.toFixed(4) + ' s; range R = ' + sim.R.toFixed(3) + ' m; peak H = ' + sim.H.toFixed(3) + ' m');
        lines.push('Vacuum comparison: R = ' + sim.vacuum.R.toFixed(3) + ' m, H = ' + sim.vacuum.H.toFixed(3) + ' m. Drag lowers both (for this case).');
      }
      return lines.join('\n');
    }
  };

  function energyOf(q, y, vx, vy) { return { ke: 0.5 * q.mass * (vx * vx + vy * vy), pe: q.mass * q.gravity * y, total: 0.5 * q.mass * (vx * vx + vy * vy) + q.mass * q.gravity * y }; }
  function rowForIdeal(q, ideal, t, isEnd) {
    var v0 = q.speed, a = rad(q.angle), vx = v0 * Math.cos(a), vy0 = v0 * Math.sin(a);
    var y = Math.max(0, q.height + vy0 * t - 0.5 * q.gravity * t * t), vy = vy0 - q.gravity * t;
    return { t: t, x: vx * t, y: isEnd ? 0 : y, vx: vx, vy: vy, ax: 0, ay: -q.gravity, speed: Math.hypot(vx, vy), ke: 0.5 * q.mass * (vx * vx + vy * vy), pe: q.mass * q.gravity * y, ground: !!isEnd };
  }
  function sampleRowObjects(rows, t) {
    if (t <= rows[0].t) return rows[0];
    var last = rows[rows.length - 1];
    if (t >= last.t) return last;
    var lo = 0, hi = rows.length - 1;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (rows[m].t <= t) lo = m; else hi = m; }
    var a = rows[lo], b = rows[hi], u = (t - a.t) / (b.t - a.t || 1);
    var out = {};
    for (var k in a) out[k] = (typeof a[k] === 'number') ? a[k] + (b[k] - a[k]) * u : a[k];
    out.t = t;
    return out;
  }
  function rowOut(row, q, atRest) {
    if (!row) return null;
    var o = Object.assign({}, row, { t: row.t, time: row.t, ground: !!row.ground || !!atRest });
    return o;
  }
  function idealAssumptions(q) {
    return [
      'Closed-form ideal projectile: uniform gravity, no air drag, no lift, flat level ground at y = 0.',
      'Assumes release height ' + q.height.toFixed(2) + ' m and g = ' + q.gravity.toFixed(3) + ' m/s²; g is an input so other worlds can be explored.',
      'Exact for this idealised model only; it is not a real-world prediction.'
    ];
  }
  function realisticAssumptions(q) {
    return [
      'RK4 integration at fixed 1/240 s with event interpolation at y = 0. State depends only on simulation time t, not rendering frame rate.',
      'Constant air density ρ = ' + q.airDensity.toFixed(3) + ' kg/m³ and uniform gravity g = ' + q.gravity.toFixed(3) + ' m/s²; flat ground.',
      'Quadratic drag uses relative air velocity v − w, cross-section A = πr², Cd = ' + q.dragCoeff.toFixed(2) + '.',
      'Magnus lift uses an illustrative Cl = clamp(0.5·rω/|v_rel|, 0, 0.6). It is qualitative and not validated for seam swing or reverse swing.',
      'Bounce model is a simple textbook approximation (restitution e = ' + q.restitution.toFixed(2) + ', friction μ = ' + q.friction.toFixed(2) + '); no rolling or spin-transfer coupling.'
    ];
  }

  /* ------------------------------------------------------------------
   * SIMPLE PENDULUM (nonlinear). θ'' = −(g/L) sinθ − b θ'
   * Small-angle approximation: T₀ = 2π√(L/g).
   * State [θ, ω]; energy E = m g L (1 − cosθ) + ½ m L² ω².
   * ------------------------------------------------------------------ */
  var pendulum = {
    defaults: function () { return { length: 1, gravity: 9.81, damping: 0, alphaDeg: 20, mass: 1 }; },
    normalize: function (p) {
      p = p || {};
      function num(k, lo, hi, d) { var v = Number(p[k]); return isFinite(v) ? clamp(v, lo, hi) : d; }
      return { length: num('length', 0.05, 100, 1), gravity: num('gravity', 0.01, 100, 9.81), damping: num('damping', 0, 5, 0), alphaDeg: num('alphaDeg', -179, 179, 20), mass: num('mass', 0.001, 100, 1) };
    },
    smallAnglePeriod: function (L, g) { return 2 * Math.PI * Math.sqrt(L / (g || constants.gEarth)); },
    /* First-order correction series for large amplitude: T ≈ T₀(1 + θ₀²/16 + 11θ₀⁴/3072). */
    largeAnglePeriodApprox: function (L, g, alphaDeg) {
      var a = rad(alphaDeg), T0 = pendulum.smallAnglePeriod(L, g);
      return T0 * (1 + a * a / 16 + 11 * Math.pow(a, 4) / 3072);
    },
    energy: function (q, state) { var th = state[0], om = state[1]; return q.mass * q.gravity * q.length * (1 - Math.cos(th)) + 0.5 * q.mass * q.length * q.length * om * om; },
    simulate: function (params, opt) {
      opt = opt || {};
      var q = pendulum.normalize(params);
      var dt = opt.dt || 1 / 600;
      var duration = opt.duration || 12;
      var deriv = function (s) { return [s[1], -(q.gravity / q.length) * Math.sin(s[0]) - q.damping * s[1]]; };
      var run = integrate([rad(q.alphaDeg), 0], deriv, { dt: dt, duration: duration });
      var rows = run.rows.map(function (r) { return { t: r.t, theta: r.state[0], omega: r.state[1], x: q.length * Math.sin(r.state[0]), y: -q.length * Math.cos(r.state[0]), energy: pendulum.energy(q, r.state) }; });
      // Measure period from successive downward zero-crossings (θ: + → − or − → +).
      var crossings = [];
      for (var i = 1; i < rows.length; i++) {
        var a = rows[i - 1], b = rows[i];
        if ((a.theta > 0 && b.theta <= 0) || (a.theta < 0 && b.theta >= 0)) {
          var u = a.theta / (a.theta - b.theta || 1);
          crossings.push(a.t + (b.t - a.t) * u);
        }
      }
      var period = null;
      // Consecutive zero-crossings are half a period apart for an undamped oscillation.
      if (crossings.length >= 2) period = 2 * (crossings[crossings.length - 1] - crossings[0]) / (crossings.length - 1);
      var T0 = pendulum.smallAnglePeriod(q.length, q.gravity);
      return {
        q: q, rows: rows, dt: dt, method: 'RK4 fixed step ' + dt.toFixed(5) + ' s',
        period: period, smallAnglePeriod: T0, approxPeriod: pendulum.largeAnglePeriodApprox(q.length, q.gravity, q.alphaDeg),
        maxAngleDeg: Math.max.apply(null, rows.map(function (r) { return Math.abs(deg(r.theta)); })),
        energyDrift: (function () { var e0 = rows[0].energy; return Math.max.apply(null, rows.map(function (r) { return Math.abs(r.energy - e0); })); })(),
        assumptions: [
          'Ideal simple pendulum: point mass on a massless rigid rod, no air resistance beyond the viscous damping coefficient b (1/s).',
          "Nonlinear equation θ'' = −(g/L) sinθ − bθ' integrated with RK4 at fixed dt. Valid up to large angles within the point-mass idealisation.",
          'Small-angle period T₀ = 2π√(L/g) is an approximation; compare it with the measured nonlinear period.'
        ]
      };
    },
    stateAt: function (sim, t) {
      var rows = sim.rows; if (t <= 0) return rows[0]; if (t >= rows[rows.length - 1].t) return rows[rows.length - 1];
      var lo = 0, hi = rows.length - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (rows[m].t <= t) lo = m; else hi = m; }
      var a = rows[lo], b = rows[hi], u = (t - a.t) / (b.t - a.t || 1);
      return { t: t, theta: a.theta + (b.theta - a.theta) * u, omega: a.omega + (b.omega - a.omega) * u, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, energy: a.energy + (b.energy - a.energy) * u };
    }
  };

  /* ------------------------------------------------------------------
   * SPRING–MASS OSCILLATOR. m x'' = −k x − c v + F₀ cos(ω_d t)
   * Natural frequency ω₀ = √(k/m), period T = 2π√(m/k), damping ratio ζ = c/(2√(km)).
   * ------------------------------------------------------------------ */
  var spring = {
    defaults: function () { return { mass: 1, k: 10, damping: 0, amplitude: 0.5, forceAmp: 0, driveFreq: 2 }; },
    normalize: function (p) {
      p = p || {};
      function num(k, lo, hi, d) { var v = Number(p[k]); return isFinite(v) ? clamp(v, lo, hi) : d; }
      return { mass: num('mass', 0.01, 100, 1), k: num('k', 0.01, 1000, 10), damping: num('damping', 0, 100, 0), amplitude: num('amplitude', -5, 5, 0.5), forceAmp: num('forceAmp', 0, 100, 0), driveFreq: num('driveFreq', 0.01, 50, 2) };
    },
    simulate: function (params, opt) {
      opt = opt || {};
      var q = spring.normalize(params);
      var dt = opt.dt || 1 / 600, duration = opt.duration || 12;
      var deriv = function (s, t) {
        var drive = q.forceAmp * Math.cos(2 * Math.PI * q.driveFreq * t);
        return [s[1], (-q.k * s[0] - q.damping * s[1] + drive) / q.mass];
      };
      var run = integrate([q.amplitude, 0], deriv, { dt: dt, duration: duration });
      var rows = run.rows.map(function (r) { return { t: r.t, x: r.state[0], v: r.state[1], ke: 0.5 * q.mass * r.state[1] * r.state[1], pe: 0.5 * q.k * r.state[0] * r.state[0], energy: 0.5 * q.mass * r.state[1] * r.state[1] + 0.5 * q.k * r.state[0] * r.state[0] }; });
      var w0 = Math.sqrt(q.k / q.mass);
      return {
        q: q, rows: rows, method: 'RK4 fixed step ' + dt.toFixed(5) + ' s',
        omega0: w0, period: 2 * Math.PI / w0,
        zeta: q.damping / (2 * Math.sqrt(q.k * q.mass)),
        resonantFreq: w0 / (2 * Math.PI),
        energyDrift: (function () { if (q.damping > 1e-12 || q.forceAmp > 1e-12) return null; var e0 = rows[0].energy; return Math.max.apply(null, rows.map(function (r) { return Math.abs(r.energy - e0); })); })(),
        assumptions: ['Hooke’s law F = −kx within the linear elastic limit; viscous damping −cv; optional sinusoidal driving force.', 'Ideal spring is massless with constant stiffness; no geometric nonlinearity or spring fatigue.']
      };
    },
    stateAt: function (sim, t) {
      var rows = sim.rows; if (t <= 0) return rows[0]; if (t >= rows[rows.length - 1].t) return rows[rows.length - 1];
      var lo = 0, hi = rows.length - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (rows[m].t <= t) lo = m; else hi = m; }
      var a = rows[lo], b = rows[hi], u = (t - a.t) / (b.t - a.t || 1);
      return { t: t, x: a.x + (b.x - a.x) * u, v: a.v + (b.v - a.v) * u, ke: a.ke + (b.ke - a.ke) * u, pe: a.pe + (b.pe - a.pe) * u, energy: a.energy + (b.energy - a.energy) * u };
    }
  };

  /* ------------------------------------------------------------------
   * GRAVITATION / ORBITS — two-body central force (2D plane) with RK4.
   * a = −GM r / |r|³. Escape speed √(2GM/r), circular speed √(GM/r),
   * specific orbital energy ε = v²/2 − GM/r, vis-viva v² = GM(2/r − 1/a).
   * State [x, y, vx, vy] (central mass fixed at origin).
   * ------------------------------------------------------------------ */
  var orbit = {
    defaults: function () { return { centralMass: constants.Mearth, mu: null, r0: constants.Rearth + 400000, speed: 7672, radialSpeed: 0, angleDeg: 0 }; },
    normalize: function (p) {
      p = p || {};
      var d = orbit.defaults();
      var mu = isNum(+p.mu) && +p.mu > 0 ? +p.mu : constants.G * clamp(isNum(+p.centralMass) ? +p.centralMass : d.centralMass, 1e15, 1e35);
      return {
        mu: mu,
        r0: clamp(isNum(+p.r0) ? +p.r0 : d.r0, 1, 1e15),
        speed: clamp(isNum(+p.speed) ? +p.speed : d.speed, 0, 1e9),
        radialSpeed: clamp(isNum(+p.radialSpeed) ? +p.radialSpeed : 0, -1e9, 1e9),
        angleDeg: clamp(isNum(+p.angleDeg) ? +p.angleDeg : 0, -360, 360)
      };
    },
    circularSpeed: function (mu, r) { return Math.sqrt(mu / r); },
    escapeSpeed: function (mu, r) { return Math.sqrt(2 * mu / r); },
    specificEnergy: function (mu, r, v) { return 0.5 * v * v - mu / r; },
    /* Elements from state vector (two-body, fixed central body). */
    elements: function (mu, s) {
      var x = s[0], y = s[1], vx = s[2], vy = s[3];
      var r = Math.hypot(x, y), v2 = vx * vx + vy * vy;
      var h = x * vy - y * vx;
      var energy = 0.5 * v2 - mu / r;
      var a = energy < 0 ? -mu / (2 * energy) : Infinity;
      var e = Math.sqrt(Math.max(0, 1 + 2 * energy * h * h / (mu * mu)));
      var period = a > 0 ? 2 * Math.PI * Math.sqrt(Math.pow(a, 3) / mu) : Infinity;
      var rp = e < 1 && a > 0 ? a * (1 - e) : null;
      var ra = e < 1 && a > 0 ? a * (1 + e) : null;
      return { r: r, speed: Math.sqrt(v2), h: h, energy: energy, a: a, e: e, period: period, periapsis: rp, apoapsis: ra, arealVelocity: Math.abs(h) / 2, bound: energy < 0 };
    },
    simulate: function (params, opt) {
      opt = opt || {};
      var q = orbit.normalize(params);
      var ang = rad(q.angleDeg || 0);
      // Start on +x axis; velocity = tangential (perpendicular to radius) + radial component.
      var s0 = [q.r0, 0, q.radialSpeed, q.speed];
      var mu = q.mu;
      var deriv = function (s) {
        var r2 = s[0] * s[0] + s[1] * s[1], r = Math.sqrt(r2), r3 = r2 * r;
        return [s[2], s[3], -mu * s[0] / r3, -mu * s[1] / r3];
      };
      var el0 = orbit.elements(mu, s0);
      var dt = opt.dt || (el0.period && isFinite(el0.period) ? Math.min(el0.period / 2000, 20) : 30);
      var duration = opt.duration || (el0.period && isFinite(el0.period) ? el0.period * 1.05 : (el0.energy < 0 ? 1e5 : 1e5));
      var maxSteps = opt.maxSteps || 60000;
      if (maxSteps && duration / dt > maxSteps) dt = duration / maxSteps;
      var run = integrate(s0, deriv, { dt: dt, duration: duration, maxSteps: maxSteps });
      var rows = [], minR = Infinity, maxR = 0;
      for (var i = 0; i < run.rows.length; i++) {
        var rw = run.rows[i], s = rw.state, r = Math.hypot(s[0], s[1]);
        if (r < minR) minR = r; if (r > maxR) maxR = r;
        rows.push({ t: rw.t, x: s[0], y: s[1], vx: s[2], vy: s[3], r: r, speed: Math.hypot(s[2], s[3]), specificEnergy: 0.5 * (s[2] * s[2] + s[3] * s[3]) - mu / r });
      }
      var el = orbit.elements(mu, s0);
      var energyDrift = (function () { var e0 = rows[0].specificEnergy; return Math.max.apply(null, rows.map(function (r) { return Math.abs(r.specificEnergy - e0); })); })();
      return {
        q: q, rows: rows, mu: mu, dt: dt, method: 'RK4 fixed step ' + dt.toFixed(3) + ' s (two-body fixed central mass)',
        elements: el,
        circularSpeed: orbit.circularSpeed(mu, q.r0),
        escapeSpeed: orbit.escapeSpeed(mu, q.r0),
        period: el.period, eccentricity: el.e, semiMajor: el.a, periapsis: el.periapsis, apoapsis: el.apoapsis,
        specificEnergy: el.energy, energyDrift: energyDrift,
        assumptionText: [
          'Two-body idealisation: central mass fixed at the origin; finite body sizes, oblateness, other bodies and atmospheric drag are neglected.',
          'Kepler’s second law follows from angular momentum conservation (constant areal velocity) — check the swept-area readout.',
          'Specific orbital energy ε = v²/2 − μ/r is conserved by the exact dynamics; the numerical drift is reported.'
        ]
      };
    },
    stateAt: function (sim, t) {
      var rows = sim.rows; if (t <= 0) return rows[0]; if (t >= rows[rows.length - 1].t) return rows[rows.length - 1];
      var lo = 0, hi = rows.length - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (rows[m].t <= t) lo = m; else hi = m; }
      var a = rows[lo], b = rows[hi], u = (t - a.t) / (b.t - a.t || 1);
      function mix(k) { return a[k] + (b[k] - a[k]) * u; }
      return { t: t, x: mix('x'), y: mix('y'), vx: mix('vx'), vy: mix('vy'), r: mix('r'), speed: mix('speed'), specificEnergy: mix('specificEnergy') };
    }
  };

  /* ------------------------------------------------------------------
   * VECTORS — exact 3D vector algebra.
   * ------------------------------------------------------------------ */
  var vectors = {
    add: function (a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; },
    sub: function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
    scale: function (a, s) { return [a[0] * s, a[1] * s, a[2] * s]; },
    dot: function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross: function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; },
    triple: function (a, b, c) { return vectors.dot(a, vectors.cross(b, c)); },
    magnitude: function (a) { return Math.hypot(a[0], a[1], a[2]); },
    normalize: function (a) { var m = vectors.magnitude(a) || 1; return [a[0] / m, a[1] / m, a[2] / m]; },
    angle: function (a, b) { var d = vectors.magnitude(a) * vectors.magnitude(b); return d ? Math.acos(clamp(vectors.dot(a, b) / d, -1, 1)) : 0; },
    projection: function (a, b) { var bb = vectors.dot(b, b); return bb ? vectors.scale(b, vectors.dot(a, b) / bb) : [0, 0, 0]; }
  };

  /* ------------------------------------------------------------------
   * CALCULUS — numerical integration and derivative helpers.
   * ------------------------------------------------------------------ */
  var calculus = {
    riemann: function (f, a, b, n, rule) {
      n = Math.max(1, Math.round(n || 10)); rule = rule || 'midpoint';
      var h = (b - a) / n, sum = 0;
      for (var i = 0; i < n; i++) {
        var x = rule === 'left' ? a + i * h : rule === 'right' ? a + (i + 1) * h : a + (i + 0.5) * h;
        sum += f(x);
      }
      return sum * h;
    },
    trapezoid: function (f, a, b, n) {
      n = Math.max(1, Math.round(n || 10)); var h = (b - a) / n, s = 0.5 * (f(a) + f(b));
      for (var i = 1; i < n; i++) s += f(a + i * h);
      return s * h;
    },
    simpson: function (f, a, b, n) {
      n = Math.max(2, Math.round(n || 10)); if (n % 2) n++;
      var h = (b - a) / n, s = f(a) + f(b);
      for (var i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
      return s * h / 3;
    },
    derivative: function (f, x, h) { h = h || 1e-5; return (f(x + h) - f(x - h)) / (2 * h); }
  };

  /* ------------------------------------------------------------------
   * CIRCUITS — Ohm's law, series/parallel, power.
   * ------------------------------------------------------------------ */
  var circuit = {
    current: function (V, R) { return R ? V / R : 0; },
    voltage: function (I, R) { return I * R; },
    resistance: function (V, I) { return I ? V / I : Infinity; },
    power: function (V, I) { return V * I; },
    series: function (rs) { return rs.reduce(function (a, b) { return a + b; }, 0); },
    parallel: function (rs) { var inv = rs.reduce(function (a, r) { return a + (r ? 1 / r : 0); }, 0); return inv ? 1 / inv : Infinity; }
  };

  return {
    version: VERSION, constants: constants, rad: rad, deg: deg, clamp: clamp,
    rk4Step: rk4Step, integrate: integrate, sampleRows: sampleRows,
    freeFall: freeFall, projectile: projectile, pendulum: pendulum, spring: spring,
    orbit: orbit, vectors: vectors, calculus: calculus, circuit: circuit
  };
});

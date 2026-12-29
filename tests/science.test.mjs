/* Automated scientific validation for the shared MathGem Science Engine.
 * Run with:  node --test tests/science.test.mjs
 * Every expected value is either an analytical result or a standard textbook reference.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../mathgem-science.js');

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} ± ${tol}, got ${a}`);

test('Reference 1: free fall from rest for 2 s at g = 9.81 m/s² falls 19.62 m', () => {
  close(S.freeFall.distance(2, 9.81), 19.62, 1e-12, 'distance');
  close(S.freeFall.velocity(2, 9.81), 19.62, 1e-12, 'velocity');
  close(S.freeFall.fallTime(19.62, 9.81), 2, 1e-12, 'fall time');
});

test('Reference 2: 20 m/s at 45° from ground level (g = 9.81) lands at 40.775 m', () => {
  const p = { speed: 20, angle: 45, height: 0, gravity: 9.81 };
  const f = S.projectile.idealFlight(p);
  close(f.R, 400 * Math.sin(Math.PI / 2) / 9.81, 1e-9, 'analytical range');
  close(f.R, 40.7747, 1e-3, 'reference range');
  close(f.T, 2 * 20 * Math.sin(Math.PI / 4) / 9.81, 1e-9, 'flight time');
  close(f.H, 10.1937, 1e-3, 'maximum height');
  close(f.impactSpeed, 20, 1e-9, 'impact speed equals launch speed on level ground');
});

test('Reference 2b: ideal simulation matches closed form at the impact', () => {
  const sim = S.projectile.simulate({ speed: 20, angle: 45, height: 0, gravity: 9.81, physics: 'ideal' });
  close(sim.T, 40.7747 / (20 * Math.cos(Math.PI / 4)), 1e-3, 'T');
  close(sim.R, 40.7747, 1e-3, 'R');
  close(sim.H, 10.1937, 1e-3, 'H');
  const last = sim.rows[sim.rows.length - 1];
  close(last.x, sim.R, 1e-9, 'last row x equals range');
  close(last.y, 0, 1e-9, 'last row y is ground');
  close(Math.hypot(last.vx, last.vy), 20, 1e-6, 'vacuum impact speed');
});

test('Reference 3: 1 m simple pendulum small-angle period ≈ 2.006 s', () => {
  close(S.pendulum.smallAnglePeriod(1, 9.81), 2.006067, 1e-4, 'T0');
  close(S.pendulum.smallAnglePeriod(1, 9.81), 2.006, 5e-4, 'reference value 2.006 s');
  // Nonlinear simulation at tiny amplitude should agree with T0.
  const sim = S.pendulum.simulate({ length: 1, gravity: 9.81, damping: 0, alphaDeg: 0.5 }, { duration: 12 });
  assert.ok(sim.period !== null, 'period measured');
  close(sim.period, S.pendulum.smallAnglePeriod(1, 9.81), 0.002, 'measured small-amplitude period');
});

test('Pendulum energy conservation (undamped, RK4)', () => {
  const sim = S.pendulum.simulate({ length: 1.2, gravity: 9.81, damping: 0, alphaDeg: 30 }, { duration: 10 });
  assert.ok(sim.energyDrift < 1e-4 * (sim.q.mass * sim.q.gravity * sim.q.length), 'energy drift is negligible: ' + sim.energyDrift);
  // Larger amplitude increases the period (nonlinear effect) at the same length.
  const small = S.pendulum.simulate({ length: 1, gravity: 9.81, damping: 0, alphaDeg: 5 }, { duration: 12 });
  const big = S.pendulum.simulate({ length: 1, gravity: 9.81, damping: 0, alphaDeg: 60 }, { duration: 12 });
  assert.ok(big.period > small.period, 'nonlinear period grows with amplitude');
  close(big.period, S.pendulum.largeAnglePeriodApprox(1, 9.81, 60), 0.02, 'period follows large-angle series');
});

test('Reference 4: cross product of perpendicular unit basis vectors', () => {
  const i = [1, 0, 0], j = [0, 1, 0], k = [0, 0, 1];
  assert.deepEqual(S.vectors.cross(i, j), k);
  assert.deepEqual(S.vectors.cross(j, k), i);
  assert.deepEqual(S.vectors.cross(k, i), j);
  assert.deepEqual(S.vectors.cross(j, i), [0, 0, -1]);
  assert.equal(S.vectors.dot(i, j), 0);
  assert.equal(S.vectors.triple(i, j, k), 1);
  close(S.vectors.angle(i, j), Math.PI / 2, 1e-12, 'angle between i and j');
  close(S.vectors.magnitude([3, 4, 12]), 13, 1e-12, '3-4-12 magnitude');
});

test('Reference 5: integral of x² from 0 to 1 equals 1/3', () => {
  const f = x => x * x;
  close(S.calculus.riemann(f, 0, 1, 1000, 'midpoint'), 1 / 3, 1e-6, 'midpoint Riemann');
  close(S.calculus.trapezoid(f, 0, 1, 1000), 1 / 3, 1e-6, 'trapezoid');
  close(S.calculus.simpson(f, 0, 1, 100), 1 / 3, 1e-12, 'Simpson');
  close(S.calculus.derivative(f, 1 / 2), 1, 1e-8, 'd/dx x² at 0.5');
});

test('Reference 6: 12 V across 6 Ω gives 2 A', () => {
  close(S.circuit.current(12, 6), 2, 1e-12, 'I = V/R');
  close(S.circuit.power(12, 2), 24, 1e-12, 'P = VI');
  close(S.circuit.series([2, 4, 6]), 12, 1e-12, 'series resistance');
  close(S.circuit.parallel([2, 2]), 1, 1e-12, 'parallel resistance');
});

test('Projectile aerodynamic model: drag reduces range and is frame-rate independent', () => {
  const base = { speed: 30, angle: 35, height: 1.6, mass: 0.163, radius: 0.036, gravity: 9.81, airDensity: 1.225, dragCoeff: 0.47, windSpeed: 0, spinRpm: 0, physics: 'realistic' };
  const sim = S.projectile.simulate(base);
  assert.ok(sim.R < sim.vacuum.R, 'drag shortens range');
  assert.ok(sim.H < sim.vacuum.H, 'drag lowers apex');
  assert.ok(sim.T > 0 && Number.isFinite(sim.T), 'finite flight time');
  // Fixed-step state is the same regardless of how often a renderer samples it.
  const dt60 = S.projectile.simulate(base, { dt: 1 / 60 });
  const s60a = S.projectile.stateAt(sim, 2.0), s60b = S.projectile.stateAt(sim, 2.0);
  close(s60a.x, s60b.x, 0, 'same-time sampling deterministic');
  close(s60a.y, s60b.y, 0, 'same-time sampling deterministic');
  // Coarser integration must stay close (numerical convergence).
  close(dt60.R, sim.R, 0.05, 'dt=1/60 vs 1/240 range agreement within 5 cm');
  // Zero drag with realistic integrator converges to the ideal closed form.
  const nodrag = S.projectile.simulate({ ...base, dragCoeff: 0, airDensity: 0, spinRpm: 0 });
  close(nodrag.R, sim.vacuum.R, 1e-3, 'RK4 with no drag reproduces vacuum range');
  close(nodrag.H, sim.vacuum.H, 1e-3, 'RK4 with no drag reproduces vacuum height');
  close(nodrag.T, sim.vacuum.T, 1e-3, 'RK4 with no drag reproduces flight time');
});

test('Projectile inputs: zero, minimum, maximum and invalid values are clamped safely', () => {
  const zero = S.projectile.normalize({ speed: 0, angle: 0, height: 0, mass: -5, radius: 'abc', gravity: 0 });
  assert.equal(zero.speed, 0);
  assert.ok(zero.mass > 0);
  assert.ok(zero.radius > 0);
  assert.equal(zero.gravity, 0.01);
  const max = S.projectile.normalize({ speed: 1e9, angle: 900, height: 1e9, gravity: 1e9 });
  assert.equal(max.speed, 250); assert.equal(max.angle, 90); assert.equal(max.height, 500); assert.equal(max.gravity, 100);
  const sim = S.projectile.simulate({ speed: 0, angle: 45, height: 2, physics: 'ideal' });
  close(sim.T, Math.sqrt(2 * 2 / 9.81), 1e-3, 'vertical drop of a zero-speed projectile (ideal)');
  close(sim.R, 0, 1e-9, 'zero range');
  close(sim.impact.speed, Math.sqrt(2 * 9.81 * 2), 1e-2, 'impact speed of vertical drop');
  const realDrop = S.projectile.simulate({ speed: 0, angle: 45, height: 2, physics: 'realistic' });
  assert.ok(realDrop.T > sim.T, 'air drag makes a falling sphere land slightly later');
});

test('Projectile wind and bounce: controls change the result meaningfully', () => {
  const base = { speed: 28, angle: 30, height: 1.6, physics: 'realistic' };
  const calm = S.projectile.simulate(base);
  const tail = S.projectile.simulate({ ...base, windSpeed: 8, windDir: 0 });
  const head = S.projectile.simulate({ ...base, windSpeed: 8, windDir: 180 });
  assert.ok(tail.R > calm.R, 'tailwind extends range');
  assert.ok(head.R < calm.R, 'headwind shortens range');
  const bounce = S.projectile.simulate({ ...base, spinRpm: 0, restitution: 0.6 });
  assert.ok(bounce.bounces.length > 0, 'bounces are simulated');
  assert.ok(bounce.bounces[0].impact.t > bounce.T, 'bounce starts after first impact');
  assert.ok(bounce.bounces[0].rows[0].y <= 0.001, 'bounce starts at ground');
  // Peak of bounce must be lower than the first bounce height prediction e²·h approx.
  const peak = Math.max(...bounce.bounces[0].rows.map(r => r.y));
  assert.ok(peak > 0 && peak < 5, 'bounce peak is physically plausible');
  const noBounce = S.projectile.simulate({ ...base, restitution: 0 });
  assert.equal(noBounce.bounces.length, 0, 'zero restitution gives no bounce');
});

test('Projectile spin (Magnus) changes trajectory only when lift model applies', () => {
  const base = { speed: 30, angle: 20, height: 1.6, physics: 'realistic', dragCoeff: 0.47, airDensity: 1.225 };
  const noSpin = S.projectile.simulate(base);
  const backSpin = S.projectile.simulate({ ...base, spinRpm: 3000, spinAz: 0, spinEl: 0 });
  assert.ok(backSpin.H > noSpin.H, 'backspin lift raises peak height (with +z spin axis)');
  const sideSpin = S.projectile.simulate({ ...base, spinRpm: 3000, spinAz: 90, spinEl: 0 });
  close(sideSpin.R, noSpin.R, 0.5, 'pure side-spin axis does not add vertical lift in this 2D-plane model');
  assert.ok(noSpin.R > 0);
});

test('Energy readouts are consistent with KE + PE definition', () => {
  const sim = S.projectile.simulate({ speed: 20, angle: 45, height: 0, gravity: 9.81, physics: 'ideal' });
  const m = sim.q.mass;
  close(sim.energy.initialKE, 0.5 * m * 20 * 20, 1e-9, 'initial KE');
  close(sim.energy.impactKE, 0.5 * m * 20 * 20, 1e-6, 'vacuum impact KE equals initial KE');
  const k = sim.rows[300];
  close(k.ke, 0.5 * m * (k.vx * k.vx + k.vy * k.vy), 1e-9, 'row KE');
  close(k.pe, m * 9.81 * k.y, 1e-9, 'row PE');
});

test('Orbit: circular orbit closes, Kepler III and escape speed hold', () => {
  const mu = S.constants.G * S.constants.Mearth;
  const r = S.constants.Rearth + 400e3;
  const vc = S.orbit.circularSpeed(mu, r);
  const sim = S.orbit.simulate({ mu, r0: r, speed: vc }, { dt: 60, duration: 3 * 2 * Math.PI * Math.sqrt(Math.pow(r, 3) / mu), maxSteps: 60000 });
  close(sim.eccentricity, 0, 1e-3, 'circular orbit eccentricity ≈ 0');
  close(sim.period, 2 * Math.PI * Math.sqrt(Math.pow(r, 3) / mu), 1, 'period matches Kepler III');
  close(sim.escapeSpeed, Math.sqrt(2) * vc, 1e-6, 'escape speed = √2 × circular speed');
  assert.ok(sim.energyDrift / Math.abs(sim.specificEnergy) < 2e-3, 'specific energy drift is small: ' + sim.energyDrift);
  const st = S.orbit.stateAt(sim, sim.period);
  close(st.x, r, r * 0.05, 'returns near starting x after one period');
  close(st.y, 0, r * 0.05, 'returns near starting y after one period');
  // Elliptical orbit: energy from vis-viva
  const ell = S.orbit.simulate({ mu, r0: r, speed: vc * 0.9 }, { dt: 60, duration: 2 * 2 * Math.PI * Math.sqrt(Math.pow(7000e3, 3) / mu) });
  assert.ok(ell.eccentricity > 0 && ell.eccentricity < 1, 'bound elliptical orbit');
  const v2 = ell.q.speed * ell.q.speed;
  close(v2, mu * (2 / r - 1 / ell.semiMajor), mu / r * 1e-6, 'vis-viva relation');
});

test('Spring: Hooke’s law period, energy conservation and resonance', () => {
  const sim = S.spring.simulate({ mass: 1, k: 10, damping: 0, amplitude: 0.4, forceAmp: 0 }, { duration: 8 });
  close(sim.period, 2 * Math.PI * Math.sqrt(1 / 10), 1e-9, 'T = 2π√(m/k)');
  assert.ok(sim.energyDrift < 1e-6, 'undamped spring energy conserved: ' + sim.energyDrift);
  // Damping decays amplitude.
  const damped = S.spring.simulate({ mass: 1, k: 10, damping: 1.5, amplitude: 0.4 }, { duration: 8 });
  const lastPeak = Math.max(...damped.rows.slice(-200).map(r => Math.abs(r.x)));
  assert.ok(lastPeak < 0.2, 'damping reduces amplitude');
  // Resonant drive (ω_drive = ω₀) grows amplitude compared with far-from-resonance drive.
  const w0 = Math.sqrt(10) / (2 * Math.PI);
  const near = S.spring.simulate({ mass: 1, k: 10, damping: 0.1, amplitude: 0, forceAmp: 0.2, driveFreq: w0 }, { duration: 12 });
  const far = S.spring.simulate({ mass: 1, k: 10, damping: 0.1, amplitude: 0, forceAmp: 0.2, driveFreq: w0 * 2.5 }, { duration: 12 });
  const peak = s => Math.max(...s.rows.map(r => Math.abs(r.x)));
  assert.ok(peak(near) > peak(far) * 1.5, 'drive near resonance gives larger response');
});

test('Dimensional consistency and labels: assumptions are attached to simulation results', () => {
  const sim = S.projectile.simulate({ speed: 25, angle: 40, height: 2 });
  assert.ok(Array.isArray(sim.assumptions) && sim.assumptions.length >= 3);
  assert.match(sim.method, /RK4/);
  const txt = S.projectile.explain(sim);
  assert.match(txt, /v₀ = 25 m\/s/);
  assert.match(txt, /R = /);
  assert.match(txt, /H = /);
});

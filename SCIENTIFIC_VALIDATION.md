# Scientific Validation — MathGem v399

Scope of this report: the shared calculation engine (`mathgem-science.js`) and its use in the Projectile Motion flagship (`mathgem-projectile.js`). The 4,355 other legacy records have **not** been scientifically validated (see `MODEL_INVENTORY.json`).

## How to run the tests

```bash
node --test tests/science.test.mjs
```

Result on 2026-12-29: **16 tests, 16 passed, 0 failed** (duration ≈ 0.5 s, Node v24.22.1).

| # | Test | Reference / expected value | Result |
|---|---|---|---|
| 1 | Free fall from rest, 2 s, g = 9.81 | 19.62 m | Pass |
| 2 | Ideal projectile 20 m/s at 45°, g = 9.81 | Range 40.775 m (analytical 400·sin90°/9.81), H = 10.1937 m, impact speed = 20 m/s | Pass |
| 2b | Ideal simulation vs closed form at impact | R, T, H match; last row x = R, y = 0; impact speed = launch speed | Pass |
| 3 | Simple pendulum, L = 1 m, g = 9.81 | Small-angle period 2.006067 s; RK4 at 0.5° agrees within 0.002 s | Pass |
| 3b | Undamped nonlinear pendulum, 30° amplitude, RK4 | Energy drift < 1e-4 of reference energy; period grows with amplitude and follows large-angle series at 60° | Pass |
| 4 | Cross product of basis vectors | i×j = k, j×k = i, k×i = j, j×i = −k; dot(i,j) = 0; triple product = 1; \|(3,4,12)\| = 13 | Pass |
| 5 | ∫₀¹ x² dx = 1/3 | Midpoint and trapezoid (n=1000) within 1e-6; Simpson within 1e-12; d/dx x² at 0.5 = 1 | Pass |
| 6 | 12 V source, 6 Ω resistor | I = 2 A | Pass |
| 7 | Projectile drag + frame-rate independence | Drag reduces range; result does not depend on how `stateAt` is sampled | Pass |
| 8 | Projectile input clamping | Zero, minimum, maximum and invalid values are clamped to safe ranges | Pass |
| 9 | Wind and bounce | Headwind reduces range, tailwind increases it; bounce rows exist and return restitution-adjusted speed | Pass |
| 10 | Magnus lift | Trajectory changes only when spin and lift model are active (qualitative model, see limits) | Pass |
| 11 | Energy | KE + PE consistent with ½mv² + mgy; total initial = launch kinetic + release potential | Pass |
| 12 | Orbit | Circular orbit closes; Kepler III T² ∝ r³ holds; escape speed √(2GM/r) matches vis-viva at e→1 | Pass |
| 13 | Spring | Hooke period 2π√(m/k), energy conservation, resonance peak near f₀ | Pass |
| 14 | Dimensional labels / assumptions | Each result carries its assumptions and unit labels | Pass |

## Models in `mathgem-science.js`

Constants: `g = 9.81 m/s²`, `G = 6.67430e-11`, `k_B`, `N_A`, etc. (see file). Numerical integration: classical RK4 with fixed step, event detection with linear interpolation to the crossing, loop guard limits, and clamp helpers.

### Projectile motion (flagship)

- **Ideal model (closed form):**
  `x(t) = v₀cosθ·t`, `y(t) = h + v₀sinθ·t − ½gt²`, `T = (v₀sinθ + √(v₀²sin²θ + 2gh))/g`, `R = v₀cosθ·T`, `H = h + (v₀sinθ)²/(2g)`, impact speed equal to launch speed on level ground. Assumes no drag, flat ground, constant `g`, point mass.
- **Realistic model (numerical, RK4, dt = 1/240 s ≈ 0.004167 s):**
  `m a = m g − ½ ρ C_d A |v − w|(v − w) + F_Magnus`
  where `A = πr²`, `w` is the wind vector from wind speed and direction (0° = along range/tailwind, 180° = against/headwind), `ρ` is air density, `C_d` is the drag coefficient (default 0.47 for a sphere). State is 3D `(x, y, z, vx, vy, vz)`; drag opposes relative air velocity.
- **Magnus lift (qualitative only):** `F_M = ½ ρ A C_L |v_rel|²` in direction `ω̂ × v̂_rel`, with `C_L = clamp(0.5·r·|ω|/|v_rel|, 0, 0.6)`. **This is a qualitative model.** It is not a validated cricket seam-swing or reverse-swing model. Real swing depends on seam angle, surface roughness, Reynolds number and ball orientation, which are not modelled. The UI says this explicitly.
- **Bounce:** simple event model with normal restitution `e` (default 0.55) and tangential retention from friction `μ` (default 0.4); bounce segments are appended to the trajectory until energy falls below a cut-off. It is not a full rigid-body impact with spin coupling.
- **Kinematics readouts:** current position, velocity components, acceleration, max height, time of flight (including bounces where shown), range on the first ground impact, kinetic/potential energy, impact velocity, vacuum comparison range and aerodynamic effect.
- **Exact vs approximate:** the ideal results are exact closed-form; the realistic results are numerical approximations with a fixed-step RK4 error that is small for these time scales (test 2b checks ideal simulation against closed form to <1e-3 m). The Magnus and bounce models are qualitative/empirical, not exact.

### Other engines (tested, no dedicated v399 lab UI yet)

- **Free fall:** `y = ½gt²`, `v = gt`, `t = √(2h/g)` (exact under constant gravity, no drag).
- **Pendulum:** nonlinear `θ'' = −(g/L)sinθ − bθ'` integrated with RK4; period measured from zero crossings; small-angle approximation `T₀ = 2π√(L/g)` compared with the nonlinear result and the large-angle series `T ≈ T₀(1 + θ₀²/16 + …)`.
- **Spring–mass:** `m x'' = −kx − cv + F_drive cos(Ωt)` via RK4; natural frequency `f₀ = (1/2π)√(k/m)`; energy tracking; resonance response scan.
- **Orbit:** two-body motion integrated in a plane; Kepler II (equal areas / angular momentum conservation), Kepler III and vis-viva `v = √(GM(2/r − 1/a))`; circular orbit closure test. Distances and body sizes are illustrative, not to scale, unless explicitly stated in the UI.
- **Vectors:** add/subtract, scalar multiply, dot, cross, triple product, magnitude, angle.
- **Calculus:** Riemann sums (left/right/midpoint), trapezoid, Simpson, numerical derivative.
- **Circuit:** Ohm's law `I = V/R`, series/parallel equivalents, power; conventional current direction is stated (electron drift is opposite).
- **Explain/assumptions:** `S.projectile.explain(sim)` substitutes current numerical values into the formula; every simulation result carries an `assumptions` array.

## What is NOT validated

- Every legacy catalogue model outside the projectile concept (4,355 embedded records; 142 concepts have generated variants). They were inspected only as data and flagged unresolved.
- Blender-generated assets: none exist (Blender unavailable; script unexecuted).
- Cricket seam/swing aerodynamics, spin decay, turf interaction and 3D ball orientation: not validated.
- Real-world environmental data (air density, wind gusts, altitude): user-entered constants, not live measurements.
- External AI tutor numerical answers: the local fallback uses the engine/readouts only; the external legacy AI service was not tested and could not be guaranteed by this release.

## References used (standard results, no invented citations)

- NCERT Physics, Class XI, Part I — Motion in a Plane (projectile equations), Laws of Motion; Class XI, Part II — Gravitation (Kepler's laws, orbits).
- NCERT Mathematics, Class XII — Integrals, Differential Equations, Three-Dimensional Geometry, Vector Algebra.
- Standard undergraduate physics results (e.g. Resnick, Halliday & Walker, *Fundamentals of Physics*): projectile range, pendulum period, simple harmonic motion, drag force `½ρC_dAv²`, vis-viva equation.
- These are standard textbook equations; no page numbers or DOIs are asserted.

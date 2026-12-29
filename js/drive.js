// Physics: the house as colliders, ray-cast suspension, tyres, the stunt track, rivals that follow a racing line.
import RAPIER from '../vendor/rapier.js';

export const DT = 1 / 120, G = 46;
const SOLID = 1, CAR = 2, PROP = 4, LOW = 8, TRACK = 16, POST = 32; // posts stop cars but never the camera
export const G_UP = 21, G_DOWN = 30; // in the air things fall more gently than they grip the floor, so a jump is a jump
const grp = (m, f) => (m << 16) | f;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const V = (a) => ({ x: a[0], y: a[1], z: a[2] }), A = (v) => [v.x, v.y, v.z];
const qrot = (q, v) => { const x = q.x, y = q.y, z = q.z, w = q.w, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
export const yawQ = (a) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
function matQ(m) { // 3x3 rows -> quaternion
  const [a, b, c] = m, t = a[0] + b[1] + c[2]; let x, y, z, w; if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; x = (c[1] - b[2]) / s; y = (a[2] - c[0]) / s; z = (b[0] - a[1]) / s; } else if (a[0] > b[1] && a[0] > c[2]) { const s = Math.sqrt(1 + a[0] - b[1] - c[2]) * 2; w = (c[1] - b[2]) / s; x = s / 4; y = (a[1] + b[0]) / s; z = (a[2] + c[0]) / s; } else if (b[1] > c[2]) { const s = Math.sqrt(1 + b[1] - a[0] - c[2]) * 2; w = (a[2] - c[0]) / s; x = (a[1] + b[0]) / s; y = s / 4; z = (b[2] + c[1]) / s; } else { const s = Math.sqrt(1 + c[2] - a[0] - b[1]) * 2; w = (b[0] - a[1]) / s; x = (a[2] + c[0]) / s; y = (b[2] + c[1]) / s; z = s / 4; } return { x, y, z, w };
}
// house metres (x east, y north, z up) -> game decimetres (x, y up, z = -north)
const J = (p) => [p[0] * 10, p[2] * 10, -p[1] * 10];
function rot(R) { const c = [[1, 0, 0], [0, 0, 1], [0, -1, 0]], m = (a, b) => a.map(r => [0, 1, 2].map(j => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j])), t = c[0].map((_, i) => c.map(r => r[i])); return matQ(m(m(c, R), t)); }

export class World {
  static async init() { await RAPIER.init(); }
  constructor(H, route) {
    const w = this.w = new RAPIER.World({ x: 0, y: -G, z: 0 }); w.timestep = DT; w.numSolverIterations = 4; this.kind = new Map(); this.cars = []; this.props = []; this.time = 0;
    const put = (d, k, g, fr = .25, re = .12) => { d.setFriction(fr).setRestitution(re).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setCollisionGroups(g); const c = w.createCollider(d); this.kind.set(c.handle, k); return c; };
    const solid = grp(SOLID, CAR | PROP), low = grp(LOW, PROP);
    const E = Object.values(H.rooms).reduce((o, r) => [Math.min(o[0], r[0] * 10), Math.max(o[1], r[1] * 10), Math.min(o[2], -r[3] * 10), Math.max(o[3], -r[2] * 10)], [1e9, -1e9, 1e9, -1e9]), cx = (E[0] + E[1]) / 2, cz = (E[2] + E[3]) / 2, hx = (E[1] - E[0]) / 2, hz = (E[3] - E[2]) / 2, top = (H.roof ?? 2.7) * 10; this.box = { x0: E[0], x1: E[1], z0: E[2], z1: E[3], top };
    if (!H.ground) put(RAPIER.ColliderDesc.cuboid(hx + 20, 5, hz + 20).setTranslation(cx, -5, cz), 'floor', solid, .35, .05); put(RAPIER.ColliderDesc.cuboid(hx + 20, 2, hz + 20).setTranslation(cx, top + 2, cz), 'wall', solid);
    for (const [x, z, a, c] of [[E[0] - 5, cz, 5, hz + 12], [E[1] + 5, cz, 5, hz + 12], [cx, E[2] - 5, hx + 12, 5], [cx, E[3] + 5, hx + 12, 5]]) put(RAPIER.ColliderDesc.cuboid(a, top / 2 + 3, c).setTranslation(x, top / 2, z), 'wall', solid);
    if (!H.rails && H.rooms.lib) put(RAPIER.ColliderDesc.cuboid(42.5, 14, 6.2).setTranslation(97.5, 13, -93.5), 'wall', solid);
    for (const c of H.cols) {
      if (c.t === 'rug') continue; const p = J(c.c); let d, top;
      if (c.t === 'cyl') { d = RAPIER.ColliderDesc.cylinder(c.h[1] * 10, Math.max(.03, c.h[0] * 10)); top = p[1] + c.h[1] * 10; } else { d = RAPIER.ColliderDesc.cuboid(c.h[0] * 10, c.h[2] * 10, c.h[1] * 10); const r = rot(c.R); d.setRotation(r); top = p[1] + 10 * (Math.abs(c.R[2][0]) * c.h[0] + Math.abs(c.R[2][1]) * c.h[1] + Math.abs(c.R[2][2]) * c.h[2]); }
      if (top <= .006) continue; const isLow = (top < .24 && c.k !== 'hard' && c.k !== 'wall') || c.k === 'card'; put(d.setTranslation(...p), c.k, c.k === 'post' ? grp(POST, CAR | PROP) : isLow ? low : solid, c.k === 'soft' ? .3 : .1, c.k === 'soft' ? .3 : .15);
    }
    for (const r of H.rugs) put(RAPIER.ColliderDesc.cuboid(r.w * 5, r.h * 5, r.l * 5).setTranslation(r.c[0] * 10, r.h * 5, -r.c[1] * 10).setRotation(yawQ(r.rz * Math.PI / 180)), 'rug', low, .5, .05);
    this.rugs = H.rugs;
    for (const M of H.mesh || []) put(RAPIER.ColliderDesc.trimesh(new Float32Array(M.v.flatMap(J)), new Uint32Array(M.t.flat())), M.k, M.k === 'ground' ? solid : grp(SOLID, CAR | PROP), .1, .05);
    this.runs = []; this.ribs = []; if (H.track) { const T = H.track; put(RAPIER.ColliderDesc.trimesh(new Float32Array(T.v.flatMap(J)), new Uint32Array(T.t.flat())), 'track', grp(TRACK, CAR | PROP), .05, .05);
      if (T.p) { const n = T.p.length, s = T.s.map(x => x * 10); this._run({ name: 'loop', hw: .54, lanes: 1, len: s[n - 1], narrow: true, ribs: [{ P: T.p.map(J), U: T.u.map(q => [q[0], q[2], -q[1]]), f: T.u.map(q => q[2] < .75 ? 1 : 0), b: s.map(x => (x > 6 && x < 9) || (x > 30.4 && x < 32.2) ? 13.5 : 0), s0: 0 }] }); }
      for (const r of H.rails || []) this._run({ ...r, ribs: r.ribs.map(q => { const P = [], U = []; for (let i = 0; i < q.p.length; i += 3) { P.push([q.p[i] / 1000, q.p[i + 2] / 1000, -q.p[i + 1] / 1000]); U.push([q.u[i] / 1000, q.u[i + 2] / 1000, -q.u[i + 1] / 1000]); } return { P, U, f: q.f, b: q.b, s0: q.s0 }; }) });
      this.track = this.runs[0]?.narrow ? this.runs[0].ribs[0] : null; }
    if (H.lift) { this.lift = new Lift(this, H.lift); this.gates = H.lift.levels.map((y, k) => ({ shut: true, col: put(RAPIER.ColliderDesc.cuboid(.05, .5, H.lift.w / 2).setTranslation(H.lift.x - H.lift.w / 2 - .16, y + .5, H.lift.z), 'gate', grp(POST, CAR | PROP)) })); }
    if (route) this.route = new Route(route); this.lawn = H.lawn || null; this.pud = H.pud || [];
  }
  // is this spot lawn? Everything in the garden that is not a path is.
  grass(x, z) { const L = this.lawn; if (x < L.box[0] || x > L.box[1] || z < L.box[2] || z > L.box[3]) return false; const r = Math.hypot(x - L.ring[0], z - L.ring[1]); if (r < L.ring[3]) return false; for (const p of L.paths) if (x > p[0] && x < p[1] && z > p[2] && z < p[3]) return false; return true; }
  wet(x, z) { let m = 0; for (const p of this.pud) { const a = (x - p[0]) / p[2], b = (z - p[1]) / p[3]; m = Math.max(m, 1 - a * a - b * b); } return m; } // how deep in a puddle: 0 at the rim, 1 in the middle
  // a run is one track: ribbons with gaps to jump between them. Every ribbon point goes into a coarse grid so a car can ask which track it is on.
  _run(r) { r.i = this.runs.length; this.reach = Math.max(this.reach || 1, Math.min(2, Math.ceil((r.hw + .3) / 1.5))); const g = this.cells ||= new Map(); for (const q of r.ribs) { q.p = q.P; q.u = q.U; q.n = q.p.length; q.run = r; q.hw = r.hw; q.id = this.ribs.length; const p = q.p, n = q.n, c = r.closed; q.t = p.map((_, i) => norm(add(p[c ? (i + 1) % (n - 1) : Math.min(i + 1, n - 1)], p[c ? (i + n - 2) % (n - 1) : Math.max(i - 1, 0)], -1))); q.s = [0]; for (let i = 1; i < n; i++) q.s.push(q.s[i - 1] + len(add(p[i], p[i - 1], -1))); this.ribs.push(q); p.forEach((v, i) => { const k = `${Math.floor(v[0] / 1.5)},${Math.floor(v[1] / 1.5)},${Math.floor(v[2] / 1.5)}`; let a = g.get(k); if (!a) g.set(k, a = []); a.push(q, i); }); } this.runs.push(r); return r; }
  nearRib(P, up, reach = 1) { const a = Math.floor(P[0] / 1.5), b = Math.floor(P[1] / 1.5), c = Math.floor(P[2] / 1.5); let bd = 1e9, bq = null, bi = 0; if (!this.cells) return null; for (let x = a - reach; x <= a + reach; x++) for (let y = b - reach; y <= b + reach; y++) for (let z = c - reach; z <= c + reach; z++) { const l = this.cells.get(`${x},${y},${z}`); if (l) for (let i = 0; i < l.length; i += 2) { const q = l[i], v = q.p[l[i + 1]], dx = P[0] - v[0], dy = P[1] - v[1], dz = P[2] - v[2], k = dx * dx + dy * dy + dz * dz + (up ? (1 - dot(up, q.u[l[i + 1]])) * 1.5 : 0); if (k < bd) { bd = k; bq = q; bi = l[i + 1]; } } } return bq && [bq, bi]; }
  // where a car is on the ribbon: distance along, sideways offset, height above, the way the track bends
  on(q, bi, P) { const n = q.n, c = q.run.closed, w = (i) => c ? (i + n - 1) % (n - 1) : clamp(i, 0, n - 1), d = add(P, q.p[bi], -1), t = q.t[bi], u = q.u[bi], al = dot(d, t), j = w(al > 0 ? bi + 1 : bi - 1), f = clamp(Math.abs(al) / Math.max(.05, len(add(q.p[j], q.p[bi], -1))), 0, 1), uu = norm(add(mul(u, 1 - f), q.u[j], f)), tt = norm(add(mul(t, 1 - f), q.t[j], f)), kk = (x) => { const a = w(x - 2), b = w(x + 2); return mul(add(q.t[b], q.t[a], -1), 1 / Math.max(.02, len(add(q.p[b], q.p[a], -1)))); }, m = add(mul(q.p[bi], 1 - f), q.p[j], f); return { rb: q, i: bi, t: tt, u: uu, s: q.s[bi] + al, q: m, k: add(mul(kk(bi), 1 - f), kk(j), f), d: Math.abs(dot(d, uu)), o: dot(d, cross(tt, uu)), f: q.f[bi], b: q.b[bi], end: !c && ((bi === n - 1 && al > .02) || (bi === 0 && al < -.3)) }; }
  at(run, s) { const r = run, L = r.len; if (r.closed) s = ((s % L) + L) % L; let q = r.ribs[0]; for (const k of r.ribs) if (k.s0 <= s + .01) q = k; let a = 0, b = q.n - 1; const x = clamp(s - q.s0, 0, q.s[b]); while (b - a > 1) { const m = (a + b) >> 1; if (q.s[m] <= x) a = m; else b = m; } const f = (x - q.s[a]) / Math.max(1e-6, q.s[b] - q.s[a]); return { rb: q, i: a, p: add(mul(q.p[a], 1 - f), q.p[b], f), t: norm(add(mul(q.t[a], 1 - f), q.t[b], f)), u: norm(add(mul(q.u[a], 1 - f), q.u[b], f)), f: q.f[a] }; }
  back(run, s) { for (let i = 0; i < run.ribs.length - 1; i++) { const q = run.ribs[i], e = q.s0 + q.s[q.n - 1]; if (s > e - 9 && s < run.ribs[i + 1].s0 + 1) return this.at(run, run.ribs[i + 1].s0 + 1.2); } return this.at(run, s + .4); } // where a lost car goes back on: never just short of a jump
  ray(o, d, m, f = SOLID | LOW | TRACK | PROP, ex) { return this.w.castRayAndGetNormal(this._ray(o, d), m, true, undefined, grp(0xffff, f), undefined, ex); }
  _ray(o, d) { const r = this.r0 ||= new RAPIER.Ray(V([0, 0, 0]), V([0, 0, 0])); r.origin.x = o[0]; r.origin.y = o[1]; r.origin.z = o[2]; r.dir.x = d[0]; r.dir.y = d[1]; r.dir.z = d[2]; return r; }
  ball(o, d, m, r = .11) { const s = this.b0 ||= new RAPIER.Ball(1); s.radius = r; return this.w.castShape(V(o), { x: 0, y: 0, z: 0, w: 1 }, V(d), s, 0, m, true, undefined, grp(0xffff, SOLID)); }
  prop(kind, p, q, half, mass) { // loose toys
    const b = this.w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...p).setRotation(q).setCanSleep(true).setLinearDamping(.12).setAngularDamping(.35)); const d = kind === 'ball' ? RAPIER.ColliderDesc.ball(half[0]) : RAPIER.ColliderDesc.cuboid(half[0], half[1], half[2]);
    d.setMass(mass).setFriction(kind === 'ball' ? .5 : .42).setRestitution(kind === 'ball' ? .62 : .12).setCollisionGroups(grp(PROP, SOLID | CAR | PROP | LOW | TRACK)); this.w.createCollider(d, b); const o = { b, kind, half, p0: [...p], q0: { ...q }, p, q, p1: [...p], q1: q, hit: 0 }; b.sleep(); this.props.push(o); return o;
  }
  step(on) { this.time += DT; this.lift?.step(DT); for (const c of this.cars) c.step(DT, this); for (const p of this.props) { p.p1 = p.p; p.q1 = p.q; p.v1 = A(p.b.linvel()); } this.w.step(); for (const c of this.cars) c.after(this); for (const p of this.props) { if (p.b.isSleeping()) { p.still = true; continue; } p.still = false; p.p = A(p.b.translation()); const r = p.b.rotation(); p.q = { x: r.x, y: r.y, z: r.z, w: r.w }; const dv = len(add(A(p.b.linvel()), p.v1, -1)); if (dv > 2.2) on?.('prop', dv, p); if (p.p[1] < -3) this.home(p); } }
  home(p) { p.b.setTranslation(V(p.p0), true); p.b.setRotation(p.q0, true); p.b.setLinvel(V([0, 0, 0]), true); p.b.setAngvel(V([0, 0, 0]), true); p.p = p.p1 = [...p.p0]; p.q = p.q1 = { ...p.q0 }; }
}

export class Vehicle {
  constructor(world, spec, p, yaw) {
    this.W = world; this.spec = spec; const m = this.m = spec.mass; this.vmax = 6.8 + 5.8 * spec.speed; this.pull = 7.4 + 5.4 * spec.accel; this.mu = .355 + .115 * spec.grip; this.alat = this.mu * G; this.L = (spec.ax - spec.rx) / 100; this.Iy = .165 * m; const E = this.E = spec.engine, a5 = this.pull * E.gears[0] / E.gears.at(-1) * this.torque(1); this.c0 = .55; this.c2 = (a5 - this.c0) / this.vmax ** 2;
    const h = Math.min(spec.h, 30) / 100, y0 = Math.max(.088, (spec.y0 || 0) * .0072), hy = (h - .012 - y0) / 2, hl = (spec.len ?? 35.5) / 100, hw = (spec.wid ?? 16.2) / 100; this.b = world.w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...p).setRotation(yawQ(yaw)).setCanSleep(false).setCcdEnabled(true));
    this.b.setAdditionalMassProperties(m, V([0, .062, 0]), V([.026 * m, this.Iy, .085 * m]), { x: 0, y: 0, z: 0, w: 1 }, true);
    this.c = world.w.createCollider(RAPIER.ColliderDesc.roundCuboid(hl - .025, hy - .025, hw - .025, .025).setTranslation(0, y0 + hy, 0).setDensity(0).setFriction(.12).setRestitution(.22).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setCollisionGroups(grp(CAR, SOLID | CAR | PROP | TRACK | POST)), this.b);
    this.k = 420 * m; this.cd = 13.5 * m; this.L0 = .16 + G * m / (4 * this.k); const x1 = spec.ax / 100, x2 = spec.rx / 100;
    this.wh = [[x1, -(spec.tri ? 9 : spec.ty) / 100, spec.R], [x1, (spec.tri ? 9 : spec.ty) / 100, spec.R], [x2, -spec.tr / 100, spec.Rr], [x2, spec.tr / 100, spec.Rr]].map(([x, z, R], i) => ({ x, z, R: R / 100, front: i < 2, d: .16, y: 0, ang: 0, w: 0, kind: null, slip: 0 }));
    this.in = { throttle: 0, brake: 0, steer: 0, hand: 0, boost: 0 }; this.steer = 0; this.nitro = 1; this.boostT = 0; this.rub = 0; this.air = 0; this.flip = 0; this.speed = 0; this.p = this.p1 = [...p]; this.q = this.q1 = yawQ(yaw); this.v = [0, 0, 0]; this.imp = 0; this.onTrack = false; this.ti = 0; this.drift = 0; this.surface = 'floor'; this.ground = 4; this.fw = [1, 0, 0]; this.up = [0, 1, 0]; this.pa = 0; this.human = false; this.gear = 0; this.rev = .15; this.shift = 0; this.since = 1; this.ax = 0; this.ay = 0; this.beta = 0; this.spin = 0; this.shifts = 0; world.cars.push(this);
  }
  place(p, yaw) { this.b.setTranslation(V(p), true); this.b.setRotation(yawQ(yaw), true); this.b.setLinvel(V([0, 0, 0]), true); this.b.setAngvel(V([0, 0, 0]), true); this.p = this.p1 = [...p]; this.q = this.q1 = yawQ(yaw); this.v = [0, 0, 0]; this.steer = 0; this.flip = 0; this.gear = 0; this.shift = 0; this.ax = this.ay = 0; for (const w of this.wh) { w.d = .16; } }
  // set down on a track: position, the way it runs, the way it leans, and a starting speed
  set(p, t, u, v = 0) { const f = norm(t), up = norm(add(u, f, -dot(u, f))), r = cross(f, up), q = matQ([[f[0], up[0], r[0]], [f[1], up[1], r[1]], [f[2], up[2], r[2]]]); this.place(p, 0); this.b.setRotation(q, true); this.q = this.q1 = q; this.fw = f; this.up = up; if (v) { this.b.setLinvel(V(mul(f, v)), true); this.v = mul(f, v); const x = Math.max(0, this.E.gears.findIndex(g => g * this.vmax > v)); this.gear = x; } this.air = 0; this.rb = null; this.wasTrack = false; }
  torque(x) { return this.E.ev ? Math.min(1.05, .40 / Math.max(x, .01)) : x > 1.05 ? 0 : .72 + .90 * x - .75 * x * x; } // share of the engine's best pull at this many revs
  lock(sp) { const v = Math.max(sp, 1.2); return Math.min(.56, Math.atan(this.L * Math.min(this.alat / (v * v), 1.5)) + .115); } // the furthest the front wheels turn at this speed: enough to use all the grip, not so much that they only scrub
  step(dt, W) {
    if (this.dock) return; const b = this.b, m = this.m, P = A(b.translation()), q = b.rotation(), v = A(b.linvel()), w = A(b.angvel()), fw = qrot(q, [1, 0, 0]), up = qrot(q, [0, 1, 0]), rt = qrot(q, [0, 0, 1]), I = this.in; this.v0 = v; const dn = mul(up, -1); let J3 = [0, 0, 0], T3 = [0, 0, 0]; const com = add(P, up, .062);
    const push = (p, F) => { J3 = add(J3, F, dt); T3 = add(T3, cross(add(p, com, -1), F), dt); };
    const vf = dot(v, fw), vs = dot(v, rt), sp = Math.abs(vf); this.speed = vf;
    // suspension: three rays a wheel, so it rolls over edges like a disc
    let n = 0, N = [0, 0, 0], trk = 0, Fs = [0, 0, 0]; const surf = {};
    for (const h of this.wh) {
      const an = add(add(add(P, fw, h.x), rt, h.z), up, .16), mx = this.L0 + .02; let best = 1e9, nm = null, kd = null;
      for (const o of [-.6, 0, .6]) { const r = W.ray(add(an, fw, o * h.R), dn, mx, undefined, b); if (!r) continue; const nn = A(r.normal); if (dot(nn, up) < .35 && o) continue; const d = r.timeOfImpact + (o ? .2 * h.R : 0); if (d < best) { best = d; nm = dot(nn, up) > .3 ? nn : up; kd = W.kind.get(r.collider.handle) || 'prop'; } } if (W.lawn && kd === 'floor' && W.grass(P[0] + fw[0] * h.x + rt[0] * h.z, P[2] + fw[2] * h.x + rt[2] * h.z)) kd = 'grass';
      const old = h.d; if (best > this.L0) { h.d = Math.min(this.L0 + .012, old + 3.2 * dt); h.hit = false; h.N = 0; h.kind = null; continue; }
      const rate = sp * .55 + 2.2; h.d = Math.max(best, old - rate * dt); if (best > old) h.d = best; h.hit = true; h.kind = kd; h.n = nm; n++; surf[kd] = (surf[kd] || 0) + 1; if (kd === 'track') trk++;
      const comp = this.L0 - h.d; let F = this.k * comp - this.cd * clamp((h.d - old) / dt, -7, 7); F = clamp(F, 0, 3.4 * m * G / 4 * 2); h.N = F; N = add(N, nm); push(add(an, dn, h.d), mul(nm, F)); if (kd === 'track') Fs = add(Fs, nm, F);
      if (best < .06) J3 = add(J3, nm, m * .25 * Math.max(0, 1.6 - dot(v, nm)));
    }
    this.ground = n; N = n ? norm(N) : [0, 1, 0]; this.N = N; this.surface = Object.keys(surf).sort((a, c) => surf[c] - surf[a])[0] || null; this.air = n ? 0 : this.air + dt;
    // the track holds on to the car: it cancels its weight, presses it down, carries it round bends, and leaves half the slope's pull so hills matter
    this.onTrack = trk > 0; let tq = null, free = false; if (trk || (this.wasTrack && this.air < .1)) { tq = this.trackAt(P); if (tq && (tq.d > 1.1 || tq.end || Math.abs(tq.o) > tq.rb.hw + .3)) tq = null; if (tq?.f === 2) { free = true; } } this.wasTrack = trk > 0 && !!tq && !free; this.tq = tq; { const held = !!tq && !tq.rb.run.narrow; if (held !== this.held) { this.held = held; this.c.setCollisionGroups(grp(CAR, SOLID | CAR | PROP | POST | (held ? 0 : TRACK))); } } /* while the ribbon carries it the body cannot snag on a joint */ if (tq && !free) { const N8 = tq.rb.run.narrow, hw = tq.rb.hw, ty = tq.t[1], side = cross(tq.t, tq.u), vt = dot(v, tq.t), vsd = dot(v, side), dir = dot(fw, tq.t) >= 0 ? 1 : -1, L8 = tq.f === 1; J3 = add(J3, [0, G * m, 0], dt); J3 = add(J3, tq.u, -G * 1.5 * m * dt); J3 = add(J3, tq.t, -dot(Fs, tq.t) * dt); /* where a bank rises under one side the springs would push back against the car: the ribbon takes that */ if (!N8) J3 = add(J3, tq.t, -G * (L8 ? .15 : .5) * ty * m * dt);
      /* holding the wheel over takes you to the edge and then along it, never nose first into the wall */ const lim = hw - (this.spec.wid ?? 16.2) / 100 - .15; this.room = !N8 && I.steer * dir * tq.o > 0 ? clamp((lim + .03 - Math.abs(tq.o)) / .34, 0, 1) : 1;
      const want = N8 ? 0 : -I.steer * this.room * (this.human ? .30 : .22) / (1 + Math.max(0, sp - 8) * .06) * (vf < 0 ? -1 : 1), hd = norm(add(mul(tq.t, dir * Math.cos(want)), side, Math.sin(want) * dir * -1)); // the nose follows the track, the wheel moves you across it
      if (N8) { if (Math.abs(tq.o) < .75) J3 = add(J3, side, (-tq.o * 60 - vsd * 9) * m * dt * (1 - Math.abs(I.steer) * .5)); } else { const ov = Math.abs(tq.o) - lim, sd = Math.sign(tq.o); if (ov > 0) J3 = add(J3, side, -sd * Math.max(0, Math.min(ov, .4) * 950 + vsd * sd * 44) * m * dt); const lean = Math.max(0, I.steer * dir * sd) * clamp((ov + .07) / .07, 0, 1); this.rub += (lean * clamp((sp - 2) / 3, 0, 1) - this.rub) * Math.min(1, dt * 12); if (this.rub > .02) J3 = add(J3, tq.t, -Math.sign(vt) * this.rub * .6 * Math.max(0, sp - 5) * m * dt); } /* leaning on the wall costs a fast car speed, but never stops a slow one */ /* the wall leans on the car before the car can catch on the wall */
      { const e = dot(cross(fw, hd), tq.u), yw = dot(cross(tq.t, tq.k), tq.u) * vt; T3 = add(T3, tq.u, (e * 90 + (yw - dot(w, tq.u)) * 22) * this.Iy * dt); }
      const c = cross(up, tq.u), hn = dot(add(P, tq.q, -1), tq.u); T3 = add(T3, c, 26 * m * dt); J3 = add(J3, tq.k, vt * vt * m * dt); J3 = add(J3, tq.u, clamp(-hn * 900 - dot(v, tq.u) * 26, -400, 400) * m * dt); const wd = mul(cross(tq.t, tq.k), vt), dw = add(wd, w, -1); T3 = add(T3, add(dw, tq.u, -dot(dw, tq.u)), 1.7 * m * dt);
      if (L8 && dir * vt < 10.5 && dir * vt > .6) J3 = add(J3, tq.t, dir * 40 * m * dt); this.slope = tq.u; } else this.rub = 0;
    if (tq && tq.b && dot(fw, tq.t) > 0) { this.boostT = Math.max(this.boostT, .10); if (dot(v, tq.t) < tq.b) J3 = add(J3, tq.t, 62 * m * dt); }
    if (n > 1 && (!tq || free)) { const f = norm(add(fw, N, -dot(fw, N))), k = f[1] * Math.sign(vf || 1); if (Math.abs(f[1]) > .03) J3 = add(J3, f, G * (k > 0 ? .68 : .25) * f[1] * m * dt); } // slopes cost a small car less than their full weight, or it would arrive at the lip with nothing left to jump with
    // over the lip: the front wheels are already flying, so the lighter pull of the air starts here and not when the last wheel lets go
    if (n && n < 4 && !this.wh[0].hit && !this.wh[1].hit && v[1] > .6 && sp > 4) J3 = add(J3, [0, (G - G_UP) * m, 0], dt);
    // off a lip: keep the flight over the next piece of track, whichever way the wheel was turned on take-off
    if (tq) { this.lt = tq; this.leap = null; } else if (!n && this.lt) { const q = this.lt, r = q.rb.run, nx = r.ribs?.[r.ribs.indexOf(q.rb) + 1]; this.lt = null; if (nx && q.s > q.rb.s[q.rb.n - 1] - 2) { const s = cross(nx.t[0], nx.u[0]), gap = Math.max(1, dot(add(nx.p[0], P, -1), nx.t[0])); this.leap = { nx, s, T: (gap + 2) / Math.max(4, dot(v, nx.t[0])) }; } } else if (n && !trk) this.leap = this.lt = null;
    if (this.leap && !n) { const L = this.leap, o = dot(add(P, L.nx.p[0], -1), L.s), vl = dot(v, L.s), T = Math.max(.14, L.T - this.air), lim = L.nx.hw - (this.spec.wid ?? 16.2) / 100 - .30, e = o + vl * T; if (Math.abs(e) > lim) J3 = add(J3, L.s, clamp(-(e - Math.sign(e) * lim) * 2.4 / (T * T), -70, 70) * m * dt); }
    // engine and gearbox
    const E = this.E, GR = E.gears, B = I.boost && this.nitro > .02 && I.throttle > .1; if (B) this.nitro = Math.max(0, this.nitro - dt * .34); else this.nitro = Math.min(1, this.nitro + dt * (.055 + .12 * this.drift)); this.boosting = B || this.boostT > 0; if (this.boostT > 0) { this.boostT -= dt; if (n && !tq && vf < 13.5) J3 = add(J3, fw, 40 * m * dt); }
    this.since += dt; const back = I.brake > 0 && vf < .5 && !I.throttle; let x = sp / (GR[this.gear] * this.vmax); if (this.shift > 0) this.shift -= dt; else if (n > 1 && this.since > .22 && !back) { const up = this.gear < GR.length - 1 && (x > (I.throttle > .45 ? .97 : .64)), dn = this.gear > 0 && sp / (GR[this.gear - 1] * this.vmax) < (I.throttle > .45 ? .74 : I.brake > .2 ? .70 : .42); if (up || dn) { this.gear += up ? 1 : -1; this.shift = E.shift * (up ? 1 : .7); this.since = 0; this.shifts++; } }
    x = sp / (GR[this.gear] * this.vmax); this.reverse = back; const want = E.ev ? x : Math.max(back ? sp / (this.vmax * .28) * .8 : x, this.gear || back ? 0 : I.throttle * .34, n ? 0 : I.throttle * .95), revs = E.ev ? want : E.idle + (1 - E.idle) * Math.min(want, 1.04); this.rev += (revs - this.rev) * Math.min(1, dt * (this.shift > 0 ? 16 : 24)); this.load = this.shift > 0 ? .1 : I.throttle;
    // tyres
    const rug = this.surface === 'rug' ? 1 : this.surface === 'grass' ? 2.2 * (this.spec.off ?? 1) : 0, mu = this.mu * (this.surface === 'grass' ? 1 - .20 * (this.spec.off ?? 1) : rug ? 1.10 : this.surface === 'track' ? 2.6 : 1); this.alat = mu * G; const beta = sp > 1 ? Math.atan2(vs, Math.abs(vf)) : 0; this.beta = beta;
    const lock = this.lock(sp), counter = vf > 2 && Math.sign(I.steer) === Math.sign(beta) ? Math.min(.35, Math.abs(beta)) : 0, aim = clamp(I.steer * (this.held && tq && !free ? this.room * .5 : 1) * (lock + counter) + (vf > 2 && this.human ? beta * .42 * clamp(Math.abs(beta) * 5 - .4, 0, 1) : 0), -.62, .62); this.steer += clamp(aim - this.steer, -dt * 5, dt * 5);
    if (n) {
      let a = 0; if (I.throttle > 0 && this.shift <= 0) { a = this.pull * (GR[0] / GR[this.gear]) * this.torque(x) * I.throttle * (vf < 0 ? 1.5 : 1); if (this.human && !I.hand) a *= 1 - .55 * clamp((Math.abs(beta) - .22) / .3, 0, 1); } if (B && vf > 0) a += 7.2 * Math.max(0, 1 - (vf / (this.vmax * 1.28)) ** 2); if (back) a = -5.2 * I.brake * Math.max(0, 1 + vf / (this.vmax * .28));
      const vm = this.vmax * (tq ? 1.02 : 1), drag = Math.sign(vf) * Math.min(sp * 6, this.c0 + this.c2 * (sp > vm && tq ? vm * vm + .35 * (vf * vf - vm * vm) : vf * vf) + .55 * rug + (I.throttle || back ? 0 : E.ev ? 2.4 : 1.1 + 1.5 * Math.min(1, x))), stop = !back && I.brake > 0 ? 13.5 * I.brake * clamp(sp * 3, 0, 1) : 0, tl = clamp(this.ax / G * .46, -.30, .30), loose = this.human && !E.awd ? this.drift * I.throttle : 0; let sl = 0, spin = 0, scrub = 0; const cs = Math.cos(this.steer), sn = Math.sin(this.steer), q = m * G / 4;
      for (const h of this.wh) {
        if (!h.hit) continue; const c = add(add(P, fw, h.x), rt, h.z), vc = add(v, cross(w, add(c, com, -1))); let wf = fw, ws = rt; if (h.front) { wf = add(mul(fw, cs), rt, sn); ws = add(mul(rt, cs), fw, -sn); } ws = norm(add(ws, N, -dot(ws, N))); wf = norm(add(wf, N, -dot(wf, N)));
        const lat = dot(vc, ws), lon = dot(vc, wf), cap = Math.max(1e-6, mu * (h.front ? 1.0 : 1.05 - loose * .24) * q * clamp(h.N / q, .35, 1.7) * (h.front ? 1 - tl : 1 + tl)); let fx, fy;
        if (I.hand && !h.front) { fx = -Math.sign(lon) * Math.min(cap * .26, Math.abs(lon) * m * .25 / dt * .3); fy = -Math.sign(lat) * Math.min(cap * .46, Math.abs(lat) * m * .25 / dt * .3); } // brake on, tail loose
        else { const drive = E.awd ? .25 : h.front ? 0 : .5, br = Math.sign(vf) * stop * (h.front ? .30 : .20); let f = m * (a * drive - br); if (Math.abs(f) > cap) { spin = Math.max(spin, (Math.abs(f) - cap) / cap); f = Math.sign(f) * cap * .94; } fx = f; const sa = Math.atan2(Math.abs(lat), Math.max(Math.abs(lon), .9)), room = Math.sqrt(Math.max(.10, 1 - .85 * (f / cap) ** 2)), lim = cap * room * Math.sin(1.45 * Math.atan(13.5 * sa)), wn = -lat * m * .25 / dt * (h.front ? .27 : .30); fy = clamp(wn, -lim, lim); }
        h.slip = Math.abs(lat); sl = Math.max(sl, Math.max(0, Math.abs(lat) - .10 * sp) * (I.hand && !h.front ? 1.2 : 1)); push(add(c, up, .05), add(mul(ws, fy), wf, fx)); scrub += dot(ws, v) * fy;
      }
      if (this.human && sp > 1.5 && scrub < 0) J3 = add(J3, v, -scrub / dot(v, v) * dt * (I.hand ? .45 : .62)); // steering and sliding cost less speed than they would in life
      this.spin = lerp(this.spin, Math.min(1, spin * 2.5), dt * 10); J3 = add(J3, norm(add(fw, N, -dot(fw, N))), -drag * m * dt);
      // a light hand on the tail: the tyres do the turning, this only takes the twitch out
      const yr = dot(w, up), lm = this.alat / Math.max(sp, 2.5) * 1.05, ty = clamp(-vf / this.L * Math.tan(clamp(this.steer, -lock, lock)), -lm, lm), past = I.hand && Math.sign(ty) === Math.sign(beta) ? clamp(1.25 - Math.abs(beta) / .62, 0, 1) : 1, ka = I.hand ? 9 : this.human ? 4.5 - 2 * loose : 9; T3 = add(T3, up, (clamp((ty * (I.hand ? 1.35 * past : 1) - yr) * ka, -45, 45) - (I.hand ? 0 : beta * (9 - 7 * loose) * clamp(sp / 5, 0, 1))) * this.Iy * dt * n / 4);
      this.drift = lerp(this.drift, clamp((Math.abs(beta) - .16) / .30, 0, 1) * (sp > 3 ? 1 : 0), dt * 9); this.slip = sl + this.spin * 2.2; const e = cross(up, N); T3 = add(T3, e, 2.2 * m * dt); if (sp < .35 && !I.throttle && !I.brake) { J3 = add(J3, fw, -vf * m * .2); J3 = add(J3, rt, -vs * m * .2); }
    } else { // in the air: lighter gravity, a little steering, and the nose follows the flight so it comes down wheels first
      this.drift *= 1 - dt * 4; this.slip = 0; this.spin *= 1 - dt * 6; if (this.air > .03 || v[1] > .6) { const g = v[1] > 0 ? G_UP : G_DOWN; J3 = add(J3, [0, (G - g) * m, 0], dt); J3 = add(J3, rt, I.steer * 3.2 * m * dt); }
      let tu = [0, 1, 0]; const vl = len(v); if (vl > 3) { const d = mul(v, 1 / vl), k = clamp(d[1], -.62, .5) * .8; tu = norm(add([0, 1, 0], norm([d[0], 0, d[2]]), -k)); } if (this.air > .08 && W.cells) { const f = add(P, v, .16), h = W.nearRib(f, null, 1); if (h) { const l = W.on(h[0], h[1], f); if (Math.abs(l.o) < l.rb.hw + .4 && len(add(f, l.q, -1)) < 1.8 && l.u[1] > .5) { tu = l.u; const out = Math.abs(l.o) - (l.rb.hw - .3); if (out > 0) J3 = add(J3, cross(l.t, l.u), -Math.sign(l.o) * Math.min(out, .6) * 26 * m * dt); if (dot(fw, l.t) > .5) { const e = dot(cross(fw, l.t), up); T3 = add(T3, up, (e * 26 - dot(w, up) * 6) * this.Iy * dt); } } } }
      const e = cross(up, tu); T3 = add(T3, e, 2.4 * m * dt); T3 = add(T3, w, -.16 * m * dt); T3 = add(T3, up, -I.steer * .16 * m * dt); }
    // a ramp gives a little extra spring as the wheels leave it
    if (n) { this.off = surf.ramp || surf.card || surf.book ? 1 : 0; if (this.fly) { if (this.air0 > .16) this.landed = { air: this.air0, v: Math.max(0, -this.vy0), h: Math.max(0, this.top0 - P[1]) }; this.fly = false; } this.top0 = P[1]; } else { if (!this.fly && this.air > .02) { this.fly = true; if (this.off && v[1] > .7) { const j = Math.min(3.8, v[1] * .38 + .6); J3 = add(J3, [0, j * m, 0]); } this.off = 0; } this.air0 = this.air; this.vy0 = v[1]; this.top0 = Math.max(this.top0 || 0, P[1]); }
    T3 = add(T3, add(w, up, -dot(w, up)), -.075 * m * dt);
    b.applyImpulse(V(J3), true); b.applyTorqueImpulse(V(T3), true);
    for (const h of this.wh) { const tw = h.hit || !I.throttle ? vf / h.R * (h.front && !E.awd ? 1 : 1 + this.spin * .8) : this.vmax * GR[this.gear] / h.R; h.w = lerp(h.w, I.hand && !h.front ? 0 : tw, h.hit ? .5 : dt * 6); h.ang += h.w * dt; }
    this.flip = up[1] < .25 && !tq ? this.flip + dt : 0; if (P[1] < -1 || P[1] > W.box.top + 1) this.flip = 9; this.fw = fw; this.up = up; this.J = J3; this.stuck = sp < .5 && I.throttle > .3 ? (this.stuck || 0) + dt : 0;
  }
  after(W) { if (this.dock) { this.p1 = this.p; this.q1 = this.q; this.p = [...this.dock.p]; this.q = this.dock.q; this.v = [0, 0, 0]; this.speed = 0; this.imp = 0; this.v0 = [0, 0, 0]; this.J = [0, 0, 0]; return; } const p = A(this.b.translation()), r = this.b.rotation(), v = A(this.b.linvel()); this.p1 = this.p; this.q1 = this.q; this.p = p; this.q = { x: r.x, y: r.y, z: r.z, w: r.w }; const e = add(add(this.v0, this.J, 1 / this.m), [0, -G * DT, 0]); this.imp = Math.max(this.imp, len(add(v, e, -1))); this.impV = add(v, e, -1); { const d = add(v, this.v0, -1), k = DT / .055, ax = clamp(dot(d, this.fw) / DT, -45, 45), ay = clamp(dot(d, cross(this.fw, this.up)) / DT, -45, 45); this.ax += (ax - this.ax) * k; this.ay += (ay - this.ay) * k; } this.v = v; if (len(v) > 60) this.b.setLinvel(V(mul(v, 50 / len(v))), true); }
  trackAt(P) { const W = this.W; let q = this.rb, bi = 0; if (q && this.wasTrack) { const n = q.n, c = q.run.closed; let bd = 1e9; for (let k = -12; k <= 12; k++) { let i = this.ti + k; if (c) i = (i + n - 1) % (n - 1); else if (i < 0 || i >= n) continue; const d = add(P, q.p[i], -1), e = dot(d, d); if (e < bd) { bd = e; bi = i; } } if (bd > Math.max(4, (q.hw + .6) ** 2)) q = null; } else q = null; if (!q) { const h = W.nearRib(P, this.up, W.reach); if (!h) return null; [q, bi] = h; } this.rb = q; this.ti = bi; return W.on(q, bi, P); }
}

// The lift: a platform on a turntable. It carries whatever stands on it and has it facing the way out when it arrives.
export class Lift {
  constructor(W, L) { this.x = L.x; this.z = L.z; this.hw = L.w / 2; this.lv = L.levels; this.y = 0; this.level = 0; this.to = null; this.v = 0; this.ang = 0; this.b = W.w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(L.x, 0, L.z)); const c = W.w.createCollider(RAPIER.ColliderDesc.cuboid(this.hw + .25, .1, this.hw + .15).setTranslation(-.05, -.1, 0).setFriction(.3).setCollisionGroups(grp(SOLID, CAR | PROP)), this.b); W.kind.set(c.handle, 'deck'); }
  holds(c) { return Math.abs(c.p[0] - this.x) < this.hw + .15 && Math.abs(c.p[2] - this.z) < this.hw * .9 && Math.abs(c.p[1] - this.y) < .5; }
  go(level, car) { if (this.to !== null || (level === this.level && car)) return false; this.to = level; this.y0 = this.y; this.v = 0; this.wait = car ? .45 : 0; this.arrived = false; this.car = car || null; if (car) { const f = car.fw; car.dock = { p: [...car.p], q: { ...car.q } }; this.c0 = [car.p[0] - this.x, car.p[1] - this.y, car.p[2] - this.z]; this.a0 = Math.atan2(-f[2], f[0]); let t = Math.PI - this.a0; t = Math.atan2(Math.sin(t), Math.cos(t)); this.turn = t; car.b.setLinvel(V([0, 0, 0]), true); car.b.setAngvel(V([0, 0, 0]), true); } return true; }
  step(dt) {
    if (this.to === null) return; if (this.wait > 0) { this.wait -= dt; return; } const y1 = this.lv[this.to], d = y1 - this.y, s = Math.sign(d) || 1, far = Math.abs(d); this.v = Math.min(this.v + 14 * dt, 11, Math.sqrt(2 * 16 * far) + .05); this.y = far < .012 ? y1 : this.y + s * Math.min(far, this.v * dt); const f = clamp(Math.abs(this.y - this.y0) / Math.max(.01, Math.abs(y1 - this.y0)), 0, 1), k = f * f * (3 - 2 * f); this.b.setNextKinematicTranslation({ x: this.x, y: this.y, z: this.z });
    if (this.car) { const a = this.turn * k, [x, y, z] = this.c0, c = Math.cos(a), n = Math.sin(a), D = this.car.dock, e = 1 - k * .8; this.ang = a; D.p = [this.x + (x * c + z * n) * e, this.y + y, this.z + (z * c - x * n) * e]; D.q = yawQ(this.a0 + a); this.car.b.setTranslation(V(D.p), true); this.car.b.setRotation(D.q, true); }
    if (this.y === y1) { this.level = this.to; this.to = null; this.arrived = true; if (this.car) { const c = this.car, D = c.dock; c.dock = null; c.b.setLinvel(V([0, 0, 0]), true); c.b.setAngvel(V([0, 0, 0]), true); c.p = c.p1 = [...D.p]; c.q = c.q1 = D.q; for (const w of c.wh) w.d = w.d || .16; this.car = null; } }
  }
}

export class Route { // closed racing line in game units
  constructor(pts) { const p = this.p = pts.map(q => [q[0] * 10, -q[1] * 10]), n = this.n = p.length; this.t = p.map((_, i) => { const a = p[(i + n - 2) % n], b = p[(i + 2) % n], d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d); return [d[0] / l, d[1] / l]; }); this.s = [0]; for (let i = 1; i <= n; i++) { const a = p[i - 1], b = p[i % n]; this.s.push(this.s[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); } this.len = this.s[n]; this.k = this.t.map((_, i) => { const a = this.t[(i + n - 5) % n], b = this.t[(i + 5) % n]; return Math.asin(clamp(a[0] * b[1] - a[1] * b[0], -1, 1)) / 2.6; }); }
  near(x, z, hint) { let b = 1e9, j = 0; const n = this.n, a = hint == null ? 0 : hint - 40, e = hint == null ? n : hint + 60; for (let i = a; i < e; i++) { const k = (i + n) % n, d = (this.p[k][0] - x) ** 2 + (this.p[k][1] - z) ** 2; if (d < b) { b = d; j = k; } } return [j, Math.sqrt(b)]; }
  speeds(alat, acc, brk, vmax) { const n = this.n, v = this.k.map(k => Math.min(vmax, Math.sqrt(alat / Math.max(Math.abs(k), 1e-4)))), ds = this.len / n; for (let r = 0; r < 2; r++) { for (let i = 2 * n - 1; i >= 0; i--) { const a = i % n, b = (i + 1) % n; v[a] = Math.min(v[a], Math.sqrt(v[b] * v[b] + 2 * brk * ds)); } for (let i = 0; i < 2 * n; i++) { const a = i % n, b = (i + n - 1) % n; v[a] = Math.min(v[a], Math.sqrt(v[b] * v[b] + 2 * acc * ds)); } } return v; }
}

export class Rival {
  constructor(car, route, skill = 1, lane = 0) { this.c = car; this.r = route; this.lane = lane; this.off = lane; this.skill = this.base = skill; this.v = route.speeds(car.mu * G * .78, 3.4, 11.5, car.vmax * .99); this.i = null; this.bad = 0; this.back = 0; this.go = true; this.roam = false; this.dir = 1; this.mode = 'cruise'; this.rt = 1.2 + Math.random() * 3.5; this.bt = 0; this.ht = 0; this.pt = 0; this.dt = 0; this.ds = 1; }
  think(dt, all) {
    const c = this.c, I = c.in, R = this.r, n = R.n; const [i, d] = R.near(c.p[0], c.p[2], this.i); if (d > 9) { this.i = null; } else this.i = i; if (!this.go) { I.throttle = 0; I.brake = Math.abs(c.speed) > .4 ? 1 : 0; I.steer = 0; I.hand = 0; return; }
    if (this.roam) {
      this.rt -= dt; this.bt = Math.max(0, this.bt - dt); this.ht = Math.max(0, this.ht - dt); this.pt = Math.max(0, this.pt - dt); this.dt = Math.max(0, this.dt - dt);
      if (this.rt <= 0) {
        this.rt = 1.8 + Math.random() * 4.2;
        this.lane = (Math.random() * 2 - 1) * 1.4;
        this.skill = this.base * (0.45 + Math.random() * 0.9);
        const roll = Math.random();
        if (roll < 0.22) { this.mode = 'sprint'; this.bt = 1.0 + Math.random() * 1.6; }
        else if (roll < 0.36) { this.mode = 'drift'; this.ht = 0.35 + Math.random() * 0.55; }
        else if (roll < 0.45) { this.mode = 'donut'; this.dt = 1.0 + Math.random() * 1.4; this.ds = Math.random() < 0.5 ? -1 : 1; }
        else if (roll < 0.54) { this.mode = 'pause'; this.pt = 0.8 + Math.random() * 1.6; }
        else if (roll < 0.64) { this.mode = 'uturn'; this.dir = -this.dir; }
        else { this.mode = 'cruise'; }
      }
      if (this.pt > 0) { I.throttle = 0; I.brake = Math.abs(c.speed) > .3 ? .65 : 0; I.steer = 0; I.hand = 0; I.boost = 0; return; }
      if (this.dt > 0) { I.throttle = 0.9; I.brake = 0; I.steer = this.ds; I.hand = Math.abs(c.speed) > 1.8 ? 0.8 : 0; I.boost = 0; return; }
    }
    const dir = this.roam ? this.dir : 1;
    const sp = Math.max(0, c.speed), ds = R.len / n, la = 1.0 + sp * .16, j = (i + dir * Math.round(la / ds) + n) % n; let want = this.lane; // look for someone to go round
    for (const o of all) { if (o === c) continue; const e = [o.p[0] - c.p[0], o.p[2] - c.p[2]], f = e[0] * c.fw[0] + e[1] * c.fw[2], s = -e[0] * c.fw[2] + e[1] * c.fw[0]; if (f > -.4 && f < 2.6 && Math.abs(s) < .62) want = this.off + (s > 0 ? -1 : 1) * .65; } const tight = Math.min(1, .35 + 2.2 / (1 + 60 * Math.abs(R.k[j]))); this.off = lerp(this.off, clamp(want, -1.5, 1.5) * tight, dt * 2.2);
    const t = R.t[j], g = [R.p[j][0] - t[1] * this.off, R.p[j][1] + t[0] * this.off], e = [g[0] - c.p[0], g[1] - c.p[2]], f = e[0] * c.fw[0] + e[1] * c.fw[2], s = -e[0] * c.fw[2] + e[1] * c.fw[0], a = Math.atan2(s, f), L = Math.hypot(...e), del = Math.atan(2 * c.L * Math.sin(a) / L), lim = c.lock(sp);
    let v = this.v[i] * this.skill; for (let k = 4; k < 50; k += 4) v = Math.min(v, Math.sqrt(this.v[(i + dir * k + n * 2) % n] ** 2 * this.skill ** 2 + 2 * 11 * k * ds)); if (Math.abs(a) > .9) v = Math.min(v, 3.5);
    I.steer = clamp(del / lim, -1, 1); I.hand = this.ht > 0 && sp > 2 ? 1 : 0; I.boost = this.bt > 0 ? 1 : 0; if (this.back > 0) { this.back -= dt; I.throttle = 0; I.brake = 1; I.steer = -I.steer; return; } I.throttle = sp < v || this.bt > 0 ? clamp((v - sp) * 1.6, .25, 1) : 0; I.brake = sp > v + .35 && this.bt <= 0 ? clamp((sp - v) * .55, 0, 1) : 0;
    this.bad = sp < .8 ? this.bad + dt : Math.max(0, this.bad - dt * 2); if (this.bad > .9 && this.bad < 1.0) { this.back = .55; } if (this.bad > 3 || c.flip > 1 || d > 6) { this.bad = 0; this.rescue(i); }
  }
  rescue(i) { const R = this.r, t = R.t[i], d = this.roam ? this.dir : 1; this.c.place([R.p[i][0], .25, R.p[i][1]], Math.atan2(-t[1] * d, t[0] * d)); }
}

// Someone else on a track: keeps to a lane, eases round slower cars, and is put back if it comes off
export class RailRival {
  constructor(car, run, skill = 1, lane = 0) { this.c = car; this.run = run; this.skill = this.base = skill; this.lane = this.off = lane; this.s = 0; this.lost = 0; this.go = true; this.done = false; this.roam = false; this.rt = 1.5 + Math.random() * 3; this.bt = 0; this.pt = 0; }
  think(dt, all) {
    const c = this.c, I = c.in, R = this.run, q = c.tq; I.hand = 0; I.boost = 0; if (!this.go) { I.throttle = 0; I.brake = Math.abs(c.speed) > .3 ? 1 : 0; I.steer = 0; return; }
    if (this.roam) {
      this.rt -= dt; this.bt = Math.max(0, this.bt - dt); this.pt = Math.max(0, this.pt - dt);
      if (this.rt <= 0) {
        this.rt = 1.6 + Math.random() * 3.4;
        this.lane = (Math.random() * 2 - 1) * (R.hw - .28);
        this.skill = this.base * (0.55 + Math.random() * 0.75);
        const roll = Math.random();
        if (roll < 0.25) this.bt = 0.8 + Math.random() * 1.4;
        else if (roll < 0.36) this.pt = 0.6 + Math.random() * 1.2;
      }
      if (this.pt > 0) { I.throttle = 0; I.brake = Math.abs(c.speed) > .3 ? .6 : 0; I.steer = 0; return; }
    }
    if (q && q.rb.run === R) { this.s = q.rb.s0 + q.s; this.lost = 0; } else if (c.air < .1) this.lost += dt; if (this.done) { I.throttle = 0; I.brake = .5; I.steer = 0; return; }
    let want = this.lane; for (const o of all) { if (o === c || !o.p) continue; const e = add(o.p, c.p, -1), f = dot(e, c.fw), s = dot(e, cross(c.fw, c.up)); if (f > -.5 && f < 3 && Math.abs(s) < .5 && Math.abs(dot(e, c.up)) < .5) want = this.off + (s > 0 ? -.5 : .5); } const lim = R.hw - .24; this.off = lerp(this.off, clamp(want, -lim, lim), dt * 2.4);
    const sp = c.speed, vt = (R.vt || c.vmax * 1.02) * this.skill; if (q) { const e = this.off - q.o, vs = dot(c.v, cross(q.t, q.u)); I.steer = clamp(e * 1.7 - vs * .35, -1, 1); } else I.steer = 0; I.boost = this.bt > 0 ? 1 : 0; I.throttle = sp < vt || this.bt > 0 ? clamp((vt - sp) * 1.4, .15, 1) : 0; I.brake = sp > vt * 1.5 && this.bt <= 0 ? .2 : 0;
    this.slow = sp < 1 ? (this.slow || 0) + dt : 0; if (this.lost > 1.4 || this.slow > 2.2 || c.flip > 1) { this.rescue(); }
  }
  rescue() { this.lost = 0; this.slow = 0; const a = this.c.W.back(this.run, this.s), k = cross(a.t, a.u); this.c.set(add(add(a.p, a.u, .06), k, clamp(this.off, -this.run.hw + .3, this.run.hw - .3)), a.t, a.u, 7); }
}

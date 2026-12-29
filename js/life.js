// The other cars live here. Each one has its own temperament, favourite things, energy and friends,
// picks what to do next by itself and drives there with the same physics as yours.
// Every car in CARS gets a life automatically: nothing to register when a new one is added.
import RAPIER from '../vendor/rapier.js';
import { Vehicle, Rival, RailRival, DT } from './drive.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rnd = (a, b) => a + Math.random() * (b - a), one = (l) => l[Math.random() * l.length | 0];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const LIKES = ['race', 'ramp', 'ball', 'blocks', 'drift', 'jump', 'chase', 'friend', 'explore', 'marble', 'trip', 'you'];
const NATURE = ['Restless', 'Curious', 'Show-off', 'Gentle', 'Cheeky', 'Loyal', 'Dreamy', 'Fearless', 'Fussy', 'Cheerful', 'Stubborn', 'Shy', 'Bossy', 'Easy-going', 'Sly', 'Hopeful'];
const ROOMS = { bed: 'the bedroom', liv: 'the living room', kit: 'the kitchen', cor: 'the hallway', lib: 'the library', bath: 'the bathroom', ent: 'the entrance' };
const C = .8; // grid cell, game units
const memory = new Map(); // what each car remembers while the page is open: needs, friends, where it was

// ---------------------------------------------------------------- where a car can go
export class Nav {
  constructor(W, H, from) {
    const B = W.box, nx = this.nx = Math.ceil((B.x1 - B.x0) / C), nz = this.nz = Math.ceil((B.z1 - B.z0) / C); this.x0 = B.x0; this.z0 = B.z0;
    const shape = new RAPIER.Cuboid(.55, .14, .55), q = { x: 0, y: 0, z: 0, w: 1 }, groups = (0xffff << 16) | 1 | 32, solid = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) solid[j * nx + i] = W.w.intersectionWithShape({ x: B.x0 + (i + .5) * C, y: .27, z: B.z0 + (j + .5) * C }, q, shape, undefined, groups, undefined, undefined, (c) => W.kind.get(c.handle) !== 'ground') ? 1 : 0;
    // a floor track holds whatever drives on to it, so route round it except where it opens out
    for (const run of W.runs) if (run.closed) for (const rb of run.ribs) rb.p.forEach((p, k) => { if (p[1] > 2 || rb.f[k] === 2) return; const R = run.hw + .2; for (let z = p[2] - R; z <= p[2] + R; z += C / 2) for (let x = p[0] - R; x <= p[0] + R; x += C / 2) if (Math.hypot(x - p[0], z - p[2]) <= R && x > B.x0 && x < B.x1 && z > B.z0 && z < B.z1) solid[this.index(x, z)] = 1; });
    this.solid = solid; const open = this.open = new Uint8Array(nx * nz), s = this.index(from[0], from[1]); const todo = [this._any(s, (k) => !solid[k])]; open[todo[0]] = 1;
    while (todo.length) { const k = todo.pop(), i = k % nx, j = k / nx | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, z = j + b, n = z * nx + x; if (x >= 0 && z >= 0 && x < nx && z < nz && !solid[n] && !open[n]) { open[n] = 1; todo.push(n); } } }
    this.near = new Uint8Array(nx * nz); this.cells = []; for (let k = 0; k < nx * nz; k++) if (open[k]) { this.cells.push(k); for (const d of [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1]) if (!open[k + d]) { this.near[k] = 1; break; } }
    this.wide = this.cells.filter((k) => this._clear(k, 6));
    this.rooms = Object.entries(H.rooms || {}).map(([id, r]) => ({ id, cells: this.cells.filter((k) => { const [x, z] = this.point(k); return !this.near[k] && x > r[0] * 10 && x < r[1] * 10 && z > -r[3] * 10 && z < -r[2] * 10; }) })).filter((r) => r.cells.length > 8);
  }
  learn(p) { const k = this.index(p[0], p[1]), h = this.hard ||= new Map(); for (const d of [0, 1, -1, this.nx, -this.nx]) h.set(k + d, Math.min(30, (h.get(k + d) || 0) + 6)); }
  index(x, z) { return clamp(Math.floor((z - this.z0) / C), 0, this.nz - 1) * this.nx + clamp(Math.floor((x - this.x0) / C), 0, this.nx - 1); }
  point(k) { return [this.x0 + (k % this.nx + .5) * C, this.z0 + ((k / this.nx | 0) + .5) * C]; }
  _any(k, ok) { const nx = this.nx; for (let r = 0; r < 60; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const n = k + b * nx + a; if (n >= 0 && n < nx * this.nz && ok(n)) return n; } return k; }
  _clear(k, r) { const i = k % this.nx, j = k / this.nx | 0; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (i + a < 0 || i + a >= this.nx || !this.open[(j + b) * this.nx + i + a]) return false; return true; }
  free(p) { return this.open[this.index(p[0], p[1])] === 1; }
  snap(p) { return this.point(this._any(this.index(p[0], p[1]), (k) => this.open[k] === 1)); }
  random() { return this.point(one(this.cells)); }
  sees(a, b) { const n = Math.ceil(dist(a, b) / (C * .5)); for (let i = 0; i <= n; i++) { const k = this.index(a[0] + (b[0] - a[0]) * i / (n || 1), a[1] + (b[1] - a[1]) * i / (n || 1)); if (!this.open[k] || this.near[k]) return false; } return true; }
  path(from, to) { // A* over the grid, then straightened
    const nx = this.nx, s = this._any(this.index(from[0], from[1]), (k) => this.open[k] === 1), g = this._any(this.index(to[0], to[1]), (k) => this.open[k] === 1), cost = new Map([[s, 0]]), back = new Map(), heap = [[0, s]];
    const h = (k) => Math.hypot(k % nx - g % nx, (k / nx | 0) - (g / nx | 0));
    const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
    const pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return top; };
    let found = s === g, steps = 0; while (heap.length && !found && steps++ < 30000) { const k = pop()[1]; for (const [d, w] of [[1, 1], [-1, 1], [nx, 1], [-nx, 1], [nx + 1, 1.41], [nx - 1, 1.41], [-nx + 1, 1.41], [-nx - 1, 1.41]]) { const n = k + d; if (!this.open[n]) continue; const c = cost.get(k) + w * (this.near[n] ? 4 : 1) + w * (this.hard?.get(n) || 0); if (c < (cost.get(n) ?? 1e9)) { cost.set(n, c); back.set(n, k); if (n === g) { found = true; break; } push([c + h(n), n]); } } }
    if (!found) return null; const raw = []; for (let k = g; k !== undefined; k = back.get(k)) raw.push(this.point(k)); raw.reverse();
    const out = [raw[0]]; for (let i = 0; i < raw.length - 1;) { let j = Math.min(raw.length - 1, i + 24); while (j > i + 1 && !this.sees(raw[i], raw[j])) j--; out.push(raw[j]); i = j; } return out;
  }
}

// ---------------------------------------------------------------- places to do stunts, read off the house itself
function stunts(H, nav) {
  const climbs = [], jumps = [];
  for (const c of H.cols) { if (c.k !== 'ramp' || !c.R || c.h[0] < 1) continue; let a = [c.R[0][0], c.R[1][0], c.R[2][0]]; if (a[2] < 0) a = a.map((v) => -v); if (a[2] < .08) continue;
    const end = (s) => [(c.c[0] + a[0] * c.h[0] * s) * 10, -(c.c[1] + a[1] * c.h[0] * s) * 10], lo = end(-1), hi = end(1), L = dist(lo, hi), d = [(hi[0] - lo[0]) / L, (hi[1] - lo[1]) / L];
    for (const back of [6, 4, 3, 2]) { const from = [lo[0] - d[0] * back, lo[1] - d[1] * back]; if (nav.free(from)) { climbs.push({ from, lo, d, len: L, top: (c.c[2] + a[2] * c.h[0]) * 10 }); break; } } }
  for (const M of H.mesh || []) { if (M.k !== 'ramp') continue; const v = M.v, z1 = Math.max(...v.map((p) => p[2])), z0 = Math.min(...v.map((p) => p[2])); if (z1 - z0 > .2 || z0 > .05) continue;
    const mid = (l) => [0, 1].map((i) => l.reduce((s, p) => s + p[i], 0) / l.length), a = mid(v), b = mid(v.filter((p) => p[2] > z1 - .004)), m = [a[0] * 10, -a[1] * 10], e = [(b[0] - a[0]) * 10, -(b[1] - a[1]) * 10], L = Math.hypot(...e); if (L < .15) continue;
    const d = [e[0] / L, e[1] / L], from = [m[0] - d[0] * 9, m[1] - d[1] * 9], to = [m[0] + d[0] * 8, m[1] + d[1] * 8]; if (nav.free(from) && nav.free(to)) jumps.push({ from, to, d }); }
  return { climbs, jumps };
}

// ---------------------------------------------------------------- one life
class Soul {
  constructor(life, spec, car, v, i) {
    this.life = life; this.spec = spec; this.car = car; this.v = v;
    const n = LIKES.length; this.loves = LIKES[i % n]; this.also = LIKES[(i % n + 1 + (i / n | 0)) % n]; // no two cars share both
    this.nature = NATURE[i % NATURE.length]; this.cruise = 3.4 + spec.speed * 2.6 + (i % 7) * .17; this.lane = ((i % 5) - 2) * .18;
    const m = memory.get(spec.id) || { energy: rnd(.55, 1), fun: rnd(.3, .8), company: rnd(.3, .8), friends: {}, recent: [] }; memory.set(spec.id, this.m = m);
    this.doing = null; this.label = 'Waking up'; this.wait = rnd(.2, 2.5); this.flash = 0; this.bad = 0; this.back = 0; this.tries = 0;
  }
  // the racers' own way back is to be set down on the track; these cars jump instead
  holdRail(r) { r.rescue = () => { r.lost = 0; r.slow = 0; this.tries++; this.hop(); }; }
  get nav() { return this.life.nav; }
  get pos() { return [this.v.p[0], this.v.p[2]]; }
  stop(hand = 0) { const I = this.v.in; I.throttle = 0; I.boost = 0; I.hand = hand; I.steer = 0; I.brake = !hand && this.v.speed > .3 ? 1 : 0; }
  // steer towards a point: the same pure pursuit the racers use
  aim(t, speed, boost = 0) {
    const c = this.v, I = c.in; if (this.back > 0) { this.back -= DT; I.throttle = 0; I.boost = 0; I.hand = 0; I.brake = 1; I.steer = this.turn; return; }
    let e = [t[0] - c.p[0], t[1] - c.p[2]]; let f = e[0] * c.fw[0] + e[1] * c.fw[2], s = -e[0] * c.fw[2] + e[1] * c.fw[0];
    for (const o of this.life.W.cars) { if (o === c || o.dock) continue; const x = o.p[0] - c.p[0], z = o.p[2] - c.p[2], of = x * c.fw[0] + z * c.fw[2], os = -x * c.fw[2] + z * c.fw[0]; if (of > 0 && of < 1.8 && Math.abs(os) < .6 && !this.ram) { s += os > 0 ? -.9 : .9; speed = Math.min(speed, 2.5); } }
    const a = Math.atan2(s, f), L = Math.max(.6, Math.hypot(f, s)), sp = Math.max(0, c.speed);
    if (Math.abs(a) > 2.1 && sp < 1.5) { this.back = .8; this.turn = -Math.sign(a) || 1; return; }
    const want = speed * (1 - Math.min(.6, Math.abs(a) * .55)); I.hand = 0; I.boost = boost; I.steer = clamp(Math.atan(2 * c.L * Math.sin(a) / L) / c.lock(sp), -1, 1); I.throttle = sp < want ? clamp((want - sp) * .8, .25, 1) : 0; I.brake = sp > want + .5 ? clamp((sp - want) * .5, 0, 1) : 0;
    this.bad = sp < .5 ? this.bad + DT : Math.max(0, this.bad - DT * 2);
    if (this.bad > 1.1) { this.bad = 0; this.back = .7; this.turn = Math.random() < .5 ? -1 : 1; this.path = null; this.life.nav.learn(this.pos); if (++this.tries > 2) this.hop(); }
  }
  // drive to a place round the furniture; true once there
  to(t, speed = this.cruise, near = 1.6) {
    const p = this.pos; if (dist(p, t) < near) { this.path = null; return true; }
    if (!this.path || dist(this.goal, t) > 3) { if (this.replan > 0) { this.replan -= DT; this.stop(); return false; } this.path = this.life.nav.path(p, t); this.goal = [...t]; this.wp = 1; this.replan = .5; if (!this.path) { this.lost = true; return false; } }
    const P = this.path; while (this.wp < P.length - 1 && (dist(p, P[this.wp]) < 1.5 || (dist(p, P[this.wp]) < 4 && this.life.nav.sees(p, P[this.wp + 1])))) this.wp++;
    const w = P[Math.min(this.wp, P.length - 1)], last = this.wp >= P.length - 1, d = dist(p, w);
    this.aim(d > 3.2 ? [p[0] + (w[0] - p[0]) * 3.2 / d, p[1] + (w[1] - p[1]) * 3.2 / d] : w, Math.min(speed, last ? 1.5 + d * .7 : 1.8 + d * .9)); if (last && d < near) { this.path = null; return true; } return false;
  }
  // a toy's way out of a tight corner: a little jump towards open floor
  hop() { const c = this.v, p = this.life.nav.snap([c.p[0] - c.fw[0] * 3 + rnd(-3, 3), c.p[2] - c.fw[2] * 3 + rnd(-3, 3)]), d = [p[0] - c.p[0], p[1] - c.p[2]], l = Math.hypot(...d) || 1; c.b.setLinvel({ x: d[0] / l * 5, y: 7.5, z: d[1] / l * 5 }, true); this.path = null; this.back = 0; this.hops = (this.hops || 0) + 1; if (this.tries > 9 && !this.seen) this.rescue(); }
  // on its roof: rock itself over
  right() { const c = this.v, u = c.up, a = [-u[2], 0, u[0]], l = Math.hypot(a[0], a[2]); const ax = l > .1 ? [a[0] / l, 0, a[2] / l] : c.fw; c.b.applyImpulse({ x: 0, y: c.m * 8, z: 0 }, true); c.b.setAngvel({ x: ax[0] * 9, y: 0, z: ax[2] * 9 }, true); c.flip = -.6; if (++this.rolls > 5) { this.rescue(); this.rolls = 0; } }
  rescue() { const c = this.v, p = this.life.nav.snap(this.pos); c.place([p[0], .3, p[1]], rnd(-3.14, 3.14)); this.path = null; this.tries = 0; this.back = 0; this.bad = 0; this.rescues = (this.rescues || 0) + 1; }
}

// ---------------------------------------------------------------- the things a car can decide to do.
// Each returns {name, run(dt) -> true when finished, end()}, or null if it cannot be done right now.
export const DO = {
  explore(s, L) { const r = one(L.nav.rooms), t = L.nav.point(one(r.cells)); return { name: `Exploring ${ROOMS[r.id] || 'the house'}`, max: 45, run: () => s.to(t) }; },
  ball(s, L) { const b = one(L.W.props.filter((o) => o.kind === 'ball')); if (!b) return null; let n = 0, lined = false, t = 0; const a = rnd(0, 6.28); return { name: 'Playing football', max: 35, run(dt) {
    const q = [b.p[0], b.p[2]], behind = L.nav.snap([q[0] - Math.cos(a + n) * 2.5, q[1] - Math.sin(a + n) * 2.5]);
    if (!lined) { s.ram = false; lined = s.to(behind, s.cruise, 1.2); t = 0; } else { s.ram = true; s.aim(q, s.cruise + 2); t += dt; if (t > 2.2 || dist(s.pos, q) < .7) { lined = false; n += 2; if (n > 6) return true; } } return false; } }; },
  blocks(s, L) { const up = L.W.props.filter((o) => o.kind === 'box' && 1 - 2 * (o.q.x * o.q.x + o.q.z * o.q.z) > .85 && o.p[1] < 2); if (!up.length) return null; const b = one(up), q = [b.p[0], b.p[2]]; let lined = false, from, t = 0; return { name: b.half[0] < .05 ? 'Toppling the dominoes' : 'Knocking over blocks', max: 35, run(dt) {
    if (!lined) { from ||= L.nav.snap([q[0] + rnd(-6, 6), q[1] + rnd(-6, 6)]); lined = s.to(from, s.cruise, 1.4); return false; } s.ram = true; s.aim(q, s.cruise + 3, s.v.nitro > .3 ? 1 : 0); t += dt; return t > 3 || dist(s.pos, q) < .5; } }; },
  marble(s, L) { const list = L.toys?.marbles.filter((m) => !m.got); if (!list?.length) return null; const m = one(list), t = L.nav.snap([m.p.x, m.p.z]); let look = 0; return { name: 'Admiring a marble', max: 45, run(dt) { if (!look && !s.to(t, s.cruise * .8, 1.3)) return false; s.stop(); s.flash = look % 1 < .5 ? .6 : 0; look += dt; return look > 3; } }; },
  drift(s, L) { if (!L.nav.wide.length) return null; const t = L.nav.point(one(L.nav.wide)); let spin = 0; const side = Math.random() < .5 ? -1 : 1; return { name: 'Doing donuts', max: 40, run(dt) { if (!spin && !s.to(t, s.cruise, 1.8)) return false; spin += dt; const I = s.v.in; I.steer = side; I.throttle = 1; I.brake = 0; I.boost = 0; I.hand = spin % 1.1 < .3 ? 1 : 0; return spin > 5; } }; },
  ramp(s, L) { const free = L.climbs.filter((r) => !r.taken); if (!free.length) return null; const r = one(free); r.taken = s; let stage = 0, t = 0;
    const along = () => (s.v.p[0] - r.lo[0]) * r.d[0] + (s.v.p[2] - r.lo[1]) * r.d[1], at = (a) => [r.lo[0] + r.d[0] * a, r.lo[1] + r.d[1] * a];
    return { name: 'Climbing up for the view', max: 70, end() { r.taken = null; }, run(dt) {
      if (stage === 0) { if (s.to(r.from, s.cruise, 1.2)) stage = 1; }
      else if (stage === 1) { s.ram = true; s.bad = 0; s.aim(at(Math.max(0, along()) + 2.2), 6.5); t += dt; if (along() > r.len - 3.8) { stage = 2; t = 0; } else if (t > 14) { stage = 3; t = 0; } }
      else if (stage === 2) { s.stop(); s.flash = .8; t += dt; if (t > 2.5) { stage = 3; t = 0; s.flash = 0; } }
      else { const c = s.v, I = c.in, g = at(along() - 2.5), x = g[0] - c.p[0], z = g[1] - c.p[2], f = x * c.fw[0] + z * c.fw[2], side = -x * c.fw[2] + z * c.fw[0]; I.hand = 0; I.boost = 0; I.throttle = 0; I.brake = c.speed < -2.5 ? 0 : .7; I.steer = clamp(Math.atan2(side, -f) * 2, -1, 1); t += dt; return along() < -2.5 || t > 18; }
      return false; } }; },
  jump(s, L) { if (!L.jumps.length) return null; const j = one(L.jumps); let go = false, t = 0; return { name: 'Jumping the ramp', max: 45, run(dt) { if (!go) { go = s.to(j.from, s.cruise, 1.3); return false; } s.ram = true; s.aim(j.to, s.v.vmax * .85, 1); t += dt; return dist(s.pos, j.to) < 2 || t > 5; } }; },
  friend(s, L) { const o = L.pick(s); if (!o) return null; let hi = 0; return { name: `Going to see ${o.spec.name}`, max: 40, run(dt) { if (o.away) return true; if (!hi && !s.to(o.pos, s.cruise, 2)) return false; if (!hi) { o.greet(s); s.label = `Saying hi to ${o.spec.name}`; } hi += dt; s.stop(); s.flash = hi % .5 < .25 ? 1 : 0; if (hi < 2.5) return false; s.m.friends[o.spec.id] = (s.m.friends[o.spec.id] || 0) + 1; o.m.friends[s.spec.id] = (o.m.friends[s.spec.id] || 0) + 1; return true; } }; },
  chase(s, L) { const o = L.pick(s); if (!o) return null; let t = 0; return { name: `Chasing ${o.spec.name}`, max: 30, run(dt) { t += dt; if (o.away) return true; if (dist(s.pos, o.pos) < 2) s.stop(); else s.to(o.pos, s.cruise + 1.5, 2); return t > 14; } }; },
  you(s, L) { const me = L.me; if (!me) return null; let t = 0; return { name: 'Following you', max: 30, run(dt) { t += dt; const p = [me.p[0], me.p[2]]; if (me.p[1] > 2) { s.stop(); return true; } if (dist(s.pos, p) < 2.5) { s.stop(); s.flash = t % .6 < .3 ? .8 : 0; } else s.to(p, s.cruise + 1, 2.5); return t > 16; } }; },
  nap(s, L) { const t = s.bed ||= L.nav.point(one(L.nav.cells.filter((k) => L.nav.near[k]))); let z = 0; const long = rnd(8, 18); return { name: 'Heading off to rest', max: 70, run(dt) { if (!z && !s.to(t, s.cruise * .7, 1.3)) return false; s.label = 'Napping'; z += dt; s.stop(z > 1 ? 1 : 0); s.m.energy = Math.min(1, s.m.energy + dt / long); return z > long; } }; },
  // really go somewhere else: up the lift to the Track Room, out to the garden, or back home
  trip(s, L) { const E = one(L.exits); if (!E) return null; return { name: E.going, max: 90, run() { if (!s.to(E.at, s.cruise, 2)) return false; s.move = E; return true; } }; },
  // the floor circuit: drive on where it is open, do a lap, and leave at the next opening
  circuit(s, L) { const run = L.W.runs.find((r) => r.name === 'Floor Circuit'); if (!run) return null; const gates = []; for (let x = 0; x < run.len; x += 3) { const a = L.W.at(run, x); if (a.f === 2 && L.nav.free([a.p[0], a.p[2]])) gates.push({ x, a }); } if (!gates.length) return null; const { x: x0, a: at } = one(gates); let stage = 0, t = 0, r, last = null, gone = 0, off = 0;
    return { name: 'Lapping the floor circuit', max: 170, run(dt) { const q = s.v.tq, on = q?.rb.run === run;
      if (stage === 0) { if (s.to([at.p[0], at.p[2]], s.cruise, 2)) stage = 1; return false; }
      if (!r) { r = new RailRival(s.v, run, .5 + s.spec.speed * .2, s.lane); r.s = x0; s.holdRail(r); } t += dt; off = on ? 0 : off + dt; if (off > 2.5) return true;
      if (on) { const x = q.rb.s0 + q.s; if (last !== null) { let d = x - last; if (d > run.len / 2) d -= run.len; if (d < -run.len / 2) d += run.len; gone += d; } last = x; r.think(dt, L.W.cars); }
      else { s.ram = true; const a = L.W.at(run, (last ?? x0) + 4); s.aim([a.p[0], a.p[2]], 5); }
      return Math.abs(gone) > run.len && s.nav.free(s.pos) && !s.nav.near[s.nav.index(...s.pos)] || t > 150; } }; },
  // take the lift up a level and race down one of the big runs
  drop(s, L) { const W = L.W, lift = W.lift; if (!lift) return null; const runs = W.runs.filter((r) => !r.closed && !L.busy.has(r.name)); if (!runs.length) return null; const run = one(runs), q = run.ribs[0], P = q.p[0], t0 = q.t[0], level = lift.lv.reduce((b, y, i) => Math.abs(y - P[1]) < Math.abs(lift.lv[b] - P[1]) ? i : b, 0); if (!level) return null;
    const door = [lift.x - lift.hw - 3, lift.z], deck = [lift.x - lift.hw - 2, lift.z], spot = [P[0] - t0[0] * 1.2, P[2] - t0[2] * 1.2]; let stage = 0, t = 0, r; L.busy.add(run.name);
    return { name: `Taking the lift up for the ${run.name}`, max: 150, end() { L.busy.delete(run.name); if (L.rider === s) L.rider = null; }, run(dt) { const v = s.v; t += dt;
      if (stage === 0) { if (s.to(door, s.cruise, 2.5)) { stage = 1; t = 0; } }
      else if (stage === 1) { if (L.rider && L.rider !== s) { s.stop(); return t > 40; } if (L.meNearLift) { s.stop(); return t > 30; } L.rider = s; if (lift.to !== null) { s.stop(); return false; } if (lift.level !== 0) { lift.go(0); return false; } s.ram = true; s.aim([lift.x, lift.z], 2.5); if (lift.holds(v) && Math.abs(v.p[0] - lift.x) < 1) { stage = 2; t = 0; } else if (t > 40) return true; }
      else if (stage === 2) { s.stop(1); if (t > .6 && lift.go(level, v)) { stage = 3; t = 0; } else if (t > 8) return true; }
      else if (stage === 3) { s.stop(1); if (!v.dock && lift.level === level && lift.to === null) { stage = 4; t = 0; s.label = `Driving to the ${run.name}`; } else if (t > 20) return true; }
      else if (stage === 4) { s.ram = true; const out = v.p[0] < lift.x - lift.hw - 1; s.aim(out ? spot : deck, out ? 3 : 4); if (out && L.rider === s) L.rider = null; if (dist(s.pos, spot) < 1.6 || v.tq?.rb.run === run) { stage = 5; t = 0; s.label = `Racing down the ${run.name}`; } else if (t > 20) return true; }
      else { const on = v.tq?.rb.run === run; if (!r) { r = new RailRival(v, run, .7 + s.spec.speed * .15, 0); r.s = 0; s.holdRail(r); } if (!on && r.s < 3) { s.ram = true; s.aim([P[0] + t0[0] * 4, P[2] + t0[2] * 4], 5); } else r.think(dt, W.cars); if (on) r.s = v.tq.rb.s0 + v.tq.s; return r.s >= (run.marks.finish ?? run.len - 4) || t > 80 || (t > 8 && v.p[1] < 1 && !on); }
      return false; } }; },
  race(s, L) { if (!L.W.route || L.race) return null; const o = L.souls.filter((q) => q !== s && !q.away && q.m.energy > .3 && !q.doing?.racing && (!q.doing || q.loves === 'race' || Math.random() < .5)).sort(() => Math.random() - .5).slice(0, 1 + (Math.random() * 3 | 0)); return o.length ? L.startRace([s, ...o]) : null; },
};

// ---------------------------------------------------------------- one place in the world: the house, the Track Room or the garden
class Place {
  constructor(town, name, W, H) {
    this.town = town; this.name = name; this.W = W; this.H = H; this.busy = new Set(); this.rider = null; this.race = null; this.me = null; this.meNearLift = false; this.toys = name === 'house' ? town.toys : null;
    W.step(); const D = H.door, home = H.home, lift = H.lift, from = name === 'house' ? [36.4, -33.2] : name === 'loft' ? [lift.x - 10, lift.z] : [home.x, home.z - 3];
    this.nav = new Nav(W, H, from); Object.assign(this, stunts(H, this.nav)); const door = D && (D.x0 + D.x1) / 2; this.exits = [];
    if (name === 'house') this.exits.push({ to: 'loft', at: this.nav.snap([H.cup.d + 2.5, H.cup.z]), going: 'Heading up to the Track Room' }, { to: 'garden', at: this.nav.snap([door, D.z + 3]), going: 'Going out to the garden' });
    else this.exits.push({ to: 'house', from: name, at: this.nav.snap(name === 'loft' ? [lift.x - lift.w / 2 - 3, lift.z] : [door, D.z - 3]), going: 'Heading home' });
  }
  // the lift gates open where the floor is; the game does this itself only while you are up there to see it
  gates() { const T = this.W.lift; this.W.gates?.forEach((g, k) => { const shut = !(T.to === null && T.level === k); if (g.shut !== shut) { g.shut = shut; g.col.setEnabled(shut); } }); }
  get souls() { return this.town.souls.filter((s) => s.life === this && !s.benched); }
  // where a car coming from another place appears: at the lift or the door, as yours does
  entry(from) { const H = this.H; const p = this.name === 'loft' ? [H.lift.x - H.lift.w / 2 - 3, H.lift.z] : this.name === 'garden' ? [H.home.x, H.home.z - 3] : from === 'loft' ? [H.cup.d + 2.5, H.cup.z] : [(H.door.x0 + H.door.x1) / 2, H.door.z + 3.2]; let q = this.nav.snap(p); for (let k = 0; k < 30 && this.W.cars.some((c) => Math.hypot(c.p[0] - q[0], c.p[2] - q[1]) < 1.5); k++) q = this.nav.snap([p[0] + rnd(-5, 5), p[1] + rnd(-5, 5)]); return q; }
  pick(s) { const l = this.souls.filter((o) => o !== s); if (!l.length) return null; const w = l.map((o) => 1 + (s.m.friends[o.spec.id] || 0) * 2); let r = Math.random() * w.reduce((a, b) => a + b, 0); return l.find((o, i) => (r -= w[i]) <= 0) || l[0]; }
  startRace(list) {
    const R = this.W.route, n = R.n; let start = 0, best = 1e9; R.p.forEach((p, i) => { const d = Math.abs(p[0] - 75) + Math.abs(p[1] + 52) * 3; if (d < best) { best = d; start = i; } });
    const race = this.race = { list: [], wait: 0, go: 0, t: 0, winner: null };
    list.forEach((s, k) => { const i = (start - 4 - k * 6 + n * 2) % n, e = { s, spot: [R.p[i][0], R.p[i][1]], there: false, run: 0, i: null }; race.list.push(e);
      const act = { racing: true, name: 'Lining up to race', max: 150, end: () => { race.list = race.list.filter((q) => q !== e); if (race.list.length < 2 && this.race === race) this.race = null; }, run: (dt) => {
        if (this.race !== race) return true;
        if (!race.go) { if (!e.there) e.there = s.to(e.spot, s.cruise, 2); else s.stop(1); return false; }
        if (!e.r) { e.r = new Rival(s.v, R, .74 + s.spec.speed * .12 + Math.random() * .08, s.lane * 2); e.i = R.near(s.v.p[0], s.v.p[2])[0]; s.label = 'Racing'; }
        e.r.think(dt, this.W.cars); const i = R.near(s.v.p[0], s.v.p[2], e.r.i)[0]; let d = i - e.i; if (d > n / 2) d -= n; if (d < -n / 2) d += n; e.i = i; e.run += d;
        if (e.run < n) return false; if (!race.winner) { race.winner = s; this.town.news = `${s.spec.name} won the race`; } return true; } };
      if (s.doing) s.end(); s.doing = act; s.label = act.name; s.age = 0; });
    return race.list[0] && list[0].doing;
  }
  choose(s) {
    const m = s.m, names = Object.keys(DO), w = names.map((k) => {
      if (k === 'nap') return m.energy < .25 ? 40 : m.energy < .5 ? 1.5 : .15;
      if (k === 'trip') return this.name === 'house' ? (s.loves === 'trip' ? 3 : .8) : Math.min(4, (this.town.t - s.since) / 45);
      if (k === 'circuit') return 3; if (k === 'drop') return 3.5;
      let x = 1; if (k === s.loves) x *= 5; if (k === s.also) x *= 2.5; if (['friend', 'chase', 'race', 'you'].includes(k)) x *= .4 + m.company * 1.6; if (['ramp', 'jump', 'drift', 'ball', 'blocks', 'race'].includes(k)) x *= .4 + m.fun * 1.4; if (m.recent.includes(k)) x *= .15; if (k === 'you') x *= this.me && Math.hypot(this.me.p[0] - s.v.p[0], this.me.p[2] - s.v.p[2]) < 25 ? 1 : .2; return x; });
    for (let n = 0; n < 6; n++) { let r = Math.random() * w.reduce((a, b) => a + b, 0), i = 0; while (i < w.length - 1 && (r -= w[i]) > 0) i++; const k = names[i], act = DO[k](s, this); if (act) { m.recent = [k, ...m.recent].slice(0, 2); if (['friend', 'chase', 'race', 'you'].includes(k)) m.company = 0; if (['ramp', 'jump', 'drift', 'ball', 'blocks', 'race'].includes(k)) m.fun = 0; return act; } w[i] = 0; }
    return DO.explore(s, this);
  }
  // one physics step
  think(dt) {
    const R = this.race; if (R && !R.go) { R.wait += dt; if (R.list.every((e) => e.there) || R.wait > 25) R.go = 1; }
    for (const s of this.souls) {
      const v = s.v, m = s.m; if (v.dock) { if (this.W.lift?.car !== v) v.dock = null; }
      else { m.energy = Math.max(0, m.energy - dt * Math.abs(v.speed) / 900); if (v.p[1] < -1 || v.p[1] > this.W.box.top + 1) s.rescue(); else if (v.flip > 1.2) s.right(); }
      m.fun = Math.min(1, m.fun + dt / 70); m.company = Math.min(1, m.company + dt / 90);
      if (!s.doing) { s.stop(); if ((s.wait -= dt) > 0) continue; s.doing = this.choose(s); s.label = s.doing.name; s.age = 0; s.path = null; s.lost = false; s.tries = 0; s.rolls = 0; }
      s.ram = false; s.age += dt; if (s.doing.run(dt) || s.age > s.doing.max || s.lost) s.end();
    }
  }
}

// ---------------------------------------------------------------- everyone, wherever they are
export class Town {
  // worlds: the physics of each place; specs and models: every car there is, in the same order
  constructor(worlds, specs, models, toys) { this.worlds = worlds; this.specs = specs; this.models = models; this.toys = toys; this.souls = []; this.places = null; this.t = 0; this.watching = null; this.news = null; }
  _spawn(spec, i, place) { let p; const taken = place.W.cars.map((c) => [c.p[0], c.p[2]]); for (let k = 0; k < 80; k++) { p = place.nav.random(); if (!place.nav.near[place.nav.index(p[0], p[1])] && taken.every((q) => dist(p, q) > 6)) break; }
    const v = new Vehicle(place.W, spec, [p[0], .25, p[1]], rnd(-3.14, 3.14)); const s = new Soul(place, spec, null, v, i); s.car = this.models[i]; s.since = this.t; this.souls.push(s); }
  _take(s) { s.doing?.end?.(); s.doing = null; const v = s.v, W = v.W; if (W.lift?.car === v) W.lift.car = null; W.w.removeRigidBody(v.b); const i = W.cars.indexOf(v); if (i >= 0) W.cars.splice(i, 1); }
  _move(s, place, at) { this._take(s); s.life = place; s.v = new Vehicle(place.W, s.spec, [at[0], .3, at[1]], rnd(-3.14, 3.14)); s.v.W = place.W; s.since = this.t; s.label = 'Just arrived'; s.wait = rnd(.5, 1.5); s.path = null; s.move = null; }
  _bench(s, on) { if (!!s.benched === on) return; s.benched = on; const v = s.v, a = v.W.cars; if (on) { s.doing?.end?.(); s.doing = null; v.b.setEnabled(false); const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); this._unshow(s); } else { v.b.setEnabled(true); v.dock = null; a.push(v); } }
  _unshow(s) { if (s.shown) { s.car.show(false); s.shown = false; } }
  // you have started driving in a place: mine is your car, free is false for a race
  begin(here, free, mine, me) {
    this.places ||= Object.fromEntries(Object.entries(this.worlds).map(([k, W]) => [k, new Place(this, k, W, W.H)]));
    this.here = here; this.me = me; this.watching = null; const mineId = this.specs[mine].id;
    this.souls = this.souls.filter((s) => { if (s.spec.id !== mineId) return true; this._bench(s, false); this._take(s); return false; });
    this.specs.forEach((spec, i) => { if (i !== mine && !this.souls.some((s) => s.spec === spec)) this._spawn(spec, i, this.places.house); });
    for (const k in this.places) { const P = this.places[k]; P.me = k === here ? me : null; P.race = null; P.rider = null; P.busy.clear(); P.meNearLift = false; }
    for (const s of this.souls) { this._bench(s, !free && s.life.name === here); if (s.benched) continue; s.doing?.end?.(); s.doing = null; s.v.dock = null; if (s.life.name === here && Math.hypot(s.v.p[0] - me.p[0], s.v.p[2] - me.p[2]) < 4) { const p = s.life.nav.random(); s.v.place([p[0], .3, p[1]], 0); } }
  }
  think(dt) {
    this.t += dt; const me = this.me;
    for (const k in this.places) { const P = this.places[k], L = P.W.lift; if (L) P.meNearLift = !!P.me && Math.hypot(me.p[0] - L.x, me.p[2] - L.z) < 8; if (!P.souls.length) continue; if (L && k !== this.here) P.gates(); P.think(dt); if (k !== this.here) P.W.step(); }
    for (const s of this.souls) if (s.move) { const E = s.move; this._move(s, this.places[E.to], this.places[E.to].entry(E.from)); }
  }
  // the cars in this place that can be seen
  get near() { return this.souls.filter((s) => !s.benched && s.life.name === this.here); }
  // draw: a = how far between the last two physics steps
  follow(a, cam) { for (const s of this.souls) { const on = !s.benched && s.life.name === this.here; if (!on) { this._unshow(s); s.seen = false; continue; } if (!s.shown) { s.car.show(true); s.shown = true; } s.car.follow(s.v, a, cam.position); s.car.U.uHead.value = s.flash; s.v.imp = 0; s.seen = Math.hypot(s.v.p[0] - cam.position.x, s.v.p[2] - cam.position.z) < 25; } }
  // you have left the road (garage, menu): give the models back
  hide() { this.watching = null; for (const s of this.souls) this._unshow(s); }
  // ride along behind one of them
  next() { const l = this.near; this.watching = l[l.indexOf(this.watching) + 1] || null; this.eye = null; return this.watching; }
  camera(cam, dt) {
    const s = this.watching; if (!s) return false; if (s.benched || s.life.name !== this.here) { this.watching = null; return false; } const v = s.v, at = [v.p[0], v.p[1] + .45, v.p[2]];
    const d = [-v.fw[0] * 2.6, .95, -v.fw[2] * 2.6], L = Math.hypot(...d), u = d.map((x) => x / L), hit = v.W.ray(at, u, L, 1), l = hit ? Math.max(.6, hit.timeOfImpact - .2) : L, want = at.map((x, i) => x + u[i] * l);
    const k = this.eye ? 1 - Math.exp(-dt * 5) : 1; this.eye = want.map((x, i) => (this.eye?.[i] ?? x) + (x - (this.eye?.[i] ?? x)) * k); cam.position.set(...this.eye); cam.lookAt(...at); cam.updateMatrixWorld(); return true;
  }
}
Object.assign(Soul.prototype, {
  end() { this.doing?.end?.(); this.doing = null; this.flash = 0; this.path = null; this.back = 0; this.wait = rnd(.4, 2); this.label = 'Thinking'; this.remember(); },
  remember() { this.m.at = this.pos; },
  greet(o) { if (this.doing?.racing || this.away) return; if (this.doing) this.end(); let t = 0; const s = this; this.doing = { name: `Saying hi to ${o.spec.name}`, max: 8, run(dt) { t += dt; s.stop(); s.flash = t % .5 < .25 ? 1 : 0; return t > 2.5; } }; this.label = this.doing.name; this.age = 0; },
});

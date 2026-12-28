// Friends: everyone who has the page open tells the others where their car is, some fifteen times a second. No server of our own, nothing kept.
import * as THREE from 'three';
import { CARS } from './cars.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, r3 = (x) => Math.round(x * 1000) / 1000, num = (x, m = 1e3) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < m, LATE = 120; // drawn this many milliseconds behind, so a late message does not show
export const cleanName = (s) => typeof s === 'string' ? s.replace(/[^\p{L}\p{N} ._'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14) : '';
export class Friends {
  constructor(changed) { this.changed = changed; this.room = null; this.all = new Map(); this.id = null; this.at = 0; this.kit = null; this.sent = {}; }
  async open(room) {
    const r = this.room = room || null; if (!r) return; const off = () => { this.room = null; for (const f of this.all.values()) this._gone(f); this.all.clear(); this.changed(); };
    r.onPeers(c => { for (const p of c.left) { const f = this.all.get(p.peer); if (f) { this._gone(f); this.all.delete(p.peer); } } for (const p of c.peers) { if (p.sameTab) this.id = p.peer; else if (p.kind === 'viewer') this._read(p); } this.changed(); }, off);
  }
  _gone(f) { f.car?.show(false); f.tag?.remove(); f.car = f.tag = null; }
  // everything that arrives was written by somebody else's page, so take only what has the right shape
  _read(p) {
    let f = this.all.get(p.peer); if (!f) this.all.set(p.peer, f = { id: p.peer, buf: [], ang: 0, prog: 0, done: null }); if (f.raw === p.presence) return; f.raw = p.presence; const d = p.presence || {}; const c = d.car; if (Array.isArray(c) && Number.isInteger(c[0]) && c[0] >= 0 && c[0] < CARS.length) { const pi = Number.isInteger(c[1]) ? Math.abs(c[1]) % 3 : 0; if (f.ci !== c[0]) { f.car?.show(false); f.car = null; } else if (f.pi !== pi) f.car?.paint(pi); f.ci = c[0]; f.pi = pi; f.nick = cleanName(c[2]); }
    f.place = typeof d.at === 'string' ? d.at.slice(0, 12) : null; f.join = typeof d.join === 'string' ? d.join.slice(0, 12) : null; const R = d.race; f.race = R && typeof R === 'object' && typeof R.id === 'string' && typeof R.ev === 'string' && num(R.left, 60) ? { id: R.id.slice(0, 12), ev: R.ev.slice(0, 16), left: R.left, order: Array.isArray(R.order) ? R.order.filter(x => typeof x === 'string').slice(0, 4) : [], t: performance.now() } : null; const G = d.prog; if (Array.isArray(G)) { f.prog = num(G[0], 100) ? G[0] : 0; f.done = num(G[1], 3600) ? G[1] : null; }
    const x = d.x; if (Array.isArray(x) && x.length >= 11 && x.every(v => num(v)) && (!f.x || x.some((v, i) => v !== f.x[i]))) { f.x = x; f.buf.push({ t: performance.now(), p: x.slice(0, 3), q: new Q4(x[3], x[4], x[5], x[6]).normalize(), v: x.slice(7, 10), s: x[10] }); if (f.buf.length > 8) f.buf.shift(); }
  }
  get list() { return [...this.all.values()].filter(f => f.ci !== undefined); }
  name(f) { return f.nick || CARS[f.ci].name; }
  // what the others should know about me. Only what changed is sent, and never more than fifteen times a second.
  tell(o, now = performance.now()) { if (!this.room || now - this.at < 66) return; const d = {}; let n = 0; for (const k in o) { const s = JSON.stringify(o[k] ?? null); if (this.sent[k] !== s) { d[k] = o[k] ?? null; this.sent[k] = s; n++; } } if (!n) return; this.at = now; this.room.presence(d).catch(() => { }); }
  pose(v) { const q = v.q; return [...v.p.map(r3), r3(q.x), r3(q.y), r3(q.z), r3(q.w), ...v.v.map(x => Math.round(x * 100) / 100), r3(v.steer)]; }
  // where a friend's car is right now: between the last two messages, or a short way past the last one
  _where(f, now) { const b = f.buf; if (!b.length) return null; const t = now - LATE; let i = b.length - 1; while (i > 0 && b[i].t > t) i--; const a = b[i], c = b[i + 1]; if (c) { const k = Math.min(1, Math.max(0, (t - a.t) / (c.t - a.t))); return { p: a.p.map((x, j) => x + (c.p[j] - x) * k), q: a.q.clone().slerp(c.q, k), v: a.v.map((x, j) => x + (c.v[j] - x) * k), s: a.s + (c.s - a.s) * k }; } const h = Math.min(.25, Math.max(0, t - a.t) / 1000); return { p: a.p.map((x, j) => x + a.v[j] * h), q: a.q, v: a.v, s: a.s }; }
  show(place, dt, cam, W) {
    const now = performance.now(), host = document.querySelector('#tags'); let n = 0; for (const f of this.list) {
      const w = place && f.place === place && n < 3 ? this._where(f, now) : null; if (!w || !this.kit) { if (f.on) { f.car?.show(false); f.on = false; if (f.tag) f.tag.style.display = 'none'; } continue; } n++; const spec = CARS[f.ci]; if (!f.car) { f.car = this.kit.make(spec.id, f.pi); f.on = false; } if (!f.on) { f.car.show(true); f.on = true; f.time = 0; }
      const sp = Math.hypot(...w.v); f.ang += sp * dt / (spec.R / 100); f.time += dt; f.p = w.p; f.v = w.v; f.car.follow({ p: w.p, p1: w.p, q: w.q, q1: w.q, in: { brake: 0 }, speed: sp, W: { time: f.time }, ax: 0, ay: 0, steer: w.s, wh: [0, 1, 2, 3].map(() => ({ d: .16, ang: f.ang })) }, 1, cam.position);
      if (!f.tag && host) { f.tag = document.createElement('b'); host.append(f.tag); } if (f.tag) { const s = new V3(w.p[0], w.p[1] + .46 + spec.h / 200, w.p[2]), d = s.distanceTo(cam.position); s.project(cam); const vis = s.z < 1 && d < 70 && Math.abs(s.x) < 1.1; f.tag.style.display = vis ? '' : 'none'; if (vis) { const t = this.name(f); if (f.tag._t !== t) { f.tag._t = t; f.tag.textContent = t; } f.tag.style.transform = `translate(${((s.x * .5 + .5) * innerWidth).toFixed(1)}px,${((-s.y * .5 + .5) * innerHeight).toFixed(1)}px) translate(-50%,-100%)`; f.tag.style.opacity = Math.min(1, (70 - d) / 20).toFixed(2); } } } }
  hide() { for (const f of this.all.values()) { if (f.on) f.car?.show(false); f.on = false; if (f.tag) f.tag.style.display = 'none'; } }
  // two cars that touch lean on each other. Each page moves only its own.
  bump(me) { for (const f of this.list) if (f.on && f.p) { const dx = me.p[0] - f.p[0], dz = me.p[2] - f.p[2], dy = me.p[1] - f.p[1], d = Math.hypot(dx, dz); if (d < .62 && d > .01 && Math.abs(dy) < .35) { const k = (.62 - d) * 26 * me.m / 120; me.b.applyImpulse({ x: dx / d * k, y: 0, z: dz / d * k }, true); if (.62 - d > .12) me.imp = Math.max(me.imp, 1.3); } } }
}

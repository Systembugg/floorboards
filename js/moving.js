// Solid things that move with the game: the lift and its gates, the garage door. Rounded boxes, lit like the loose toys.
import * as THREE from 'three';
import * as G from './glsl.js';
import { BOX_VS, BOX_FS, rounded } from './toys.js';
export class Movers {
  constructor(eng, max = 64) {
    const e = this.e = eng, U = e.U, src = rounded(), g = this.g = new THREE.InstancedBufferGeometry(); g.index = src.index; for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    for (const k of ['iP', 'iQ', 'iS', 'iC']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } g.instanceCount = 0; this.n = 0;
    const mk = (d, o) => e.mat(BOX_VS, d + BOX_FS, { ...U }, o); this.main = mk('', {}); this.mirror = mk('#define LITE\n', { side: THREE.BackSide }); this.depth = e.mat(BOX_VS, G.DEPTH_FS, { ...U }, { colorWrite: false, side: THREE.DoubleSide }); this.m = new THREE.Mesh(g, this.main); this.m.frustumCulled = false; this.m.layers.set(1); e.sDyn.add(this.m); e.dyn.push(this); this.parts = [];
  }
  // a box of half sizes h, colour c; wood: 1 for grain. Returns its number.
  add(h, c, wood = 0) { const i = this.n++, k = new THREE.Color(c); this.g.attributes.iS.setXYZW(i, h[0], h[1], h[2], 0); this.g.attributes.iC.setXYZW(i, k.r, k.g, k.b, i + (wood ? .7 : .1)); this.g.attributes.iS.needsUpdate = this.g.attributes.iC.needsUpdate = true; this.g.instanceCount = this.n; this.put(i, 0, -50, 0); return i; }
  put(i, x, y, z, yaw = 0, roll = 0) { const P = this.g.attributes.iP, Q = this.g.attributes.iQ, a = Math.sin(yaw / 2), b = Math.cos(yaw / 2), c = Math.sin(roll / 2), d = Math.cos(roll / 2); P.setXYZW(i, x, y, z, 0); Q.setXYZW(i, b * c, a * d, -a * c, b * d); P.needsUpdate = Q.needsUpdate = true; }
  mode(k) { this.m.material = this[k]; }
  show(on) { this.m.visible = on; }
}
// the lift car: floor, posts, roof, back mesh, and a striped gate on every level that opens when the floor is there
export class LiftView {
  constructor(eng, L, W) {
    const M = this.M = new Movers(eng, 72), h = L.w / 2; this.L = L; this.W = W; this.h = h; const red = '#a8221a', dark = '#1d1c1b', yel = '#d99a18', cream = '#e8dfc8'; this.set = [];
    const p = (hs, c, x, y, z, w) => this.set.push([M.add(hs, c, w), x, y, z]); p([h - .02, .07, h - .02], '#b98f5c', 0, -.075, 0, 1); p([h, .05, .05], dark, 0, -.10, h - .03); p([h, .05, .05], dark, 0, -.10, -h + .03); p([.05, .05, h], dark, h - .03, -.10, 0); p([.045, .012, h - .1], yel, -h + .07, .004, 0);
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) p([.045, 1.15, .045], red, x * (h - .10), 1.15, z * (h - .10)); p([h - .04, .045, h - .04], cream, 0, 2.32, 0); for (const y of [.55, 1.10, 1.65]) { p([h - .1, .028, .02], red, 0, y, h - .10); p([h - .1, .028, .02], red, 0, y, -h + .10); p([.02, .028, h - .1], red, h - .10, y, 0); this.set.at(-1).back = true; }
    p([.5, .03, .5], '#fff4da', 0, 2.26, 0); this.cable = M.add([.02, 1, .02], '#33312f'); this.gates = L.levels.map((y, k) => { const bars = []; for (let i = 0; i < 8; i++) bars.push(M.add([.022, .055, (2 * h - .1) / 16], i % 2 ? dark : yel)); return { y, bars, post: M.add([.05, .42, .05], dark), open: k === 0 ? 1 : 0 }; });
  }
  sync(a, dt) { const T = this.W.lift, y = T.y, h = this.h, x0 = this.L.x, z0 = this.L.z; const cam = this.M.e.cam.position, behind = cam.x > x0 + h * .55 && Math.abs(cam.z - z0) < h; for (const q of this.set) { const [i, x, dy, z] = q; this.M.put(i, x0 + x, q.back && behind ? -50 : y + dy, z0 + z); } /* the bars at the back step aside for the camera */ { const top = this.L.top, l = Math.max(.1, (top - y - 2.36) / 2); this.M.g.attributes.iS.setXYZW(this.cable, .02, l, .02, 0); this.M.g.attributes.iS.needsUpdate = true; this.M.put(this.cable, x0, y + 2.36 + l, z0); }
    this.gates.forEach((g, k) => { const want = T.to === null && T.level === k ? 1 : 0; g.open += (want - g.open) * (1 - Math.exp(-dt * (want ? 6 : 9))); W_gate(this.W, k, g.open < .5); const w = (2 * h - .1) / 8, ang = g.open * 1.45, gx = x0 - h - .16, zz = z0 + h - .02; this.M.put(g.post, gx, g.y + .42, zz); g.bars.forEach((b, i) => { const r = (i + .5) * w; this.M.put(b, gx, g.y + .62 + Math.sin(ang) * r, zz - Math.cos(ang) * r, 0, ang); }); }); }
}
const W_gate = (W, k, shut) => { const c = W.gates?.[k]; if (c && c.shut !== shut) { c.shut = shut; c.col.setEnabled(shut); } };

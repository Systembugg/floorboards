// glTF car -> floorboards format.  node tools/addcar.mjs tools/cars/<id>.json <path/to/scene.gltf>
// deps: npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 meshoptimizer sharp
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier as S, MeshoptEncoder as E } from 'meshoptimizer';
import sharp from 'sharp';
const [cfgFile, src] = process.argv.slice(2), cfg = JSON.parse(fs.readFileSync(cfgFile));
const rx = (s) => s ? new RegExp(s, 'i') : /(?!)/; // no pattern = match nothing, not even an empty name
const R = { wheel: rx(cfg.wheel), paint: rx(cfg.paint), glass: rx(cfg.glass), tail: rx(cfg.tail), head: rx(cfg.head), skip: rx(cfg.skip), keep: rx(cfg.keep) };
await S.ready; await E.ready;
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(src);
const lin = (c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const texes = new Map(), mats = new Map(); // mats: textured materials that go into the atlas
const load = async (t) => t && !texes.has(t) && texes.set(t, await sharp(t.getImage()).resize(1024, 1024, { fit: 'fill' }).ensureAlpha().raw().toBuffer());
// BLEND with alpha 0 would be invisible: an export slip, so make it solid
for (const m of doc.getRoot().listMaterials()) if (m.getAlphaMode() === 'BLEND' && m.getBaseColorFactor()[3] === 0) { m.setAlphaMode('OPAQUE').setBaseColorFactor([...m.getBaseColorFactor().slice(0, 3), 1]); console.log('alpha 0 material made solid:', m.getName()); }
for (const m of doc.getRoot().listMaterials()) { await load(m.getBaseColorTexture()); await load(m.getMetallicRoughnessTexture()); }
const texel = (tex, u, v) => { const w = (a) => Math.min(1023, Math.floor((a - Math.floor(a)) * 1024)); return (w(v) * 1024 + w(u)) * 4; };
// source axes -> game axes (x forward, y left, z up). cfg.front = direction of the nose in the glTF
const AX = { '-z': (x, y, z) => [-z, -x, y], '+z': (x, y, z) => [z, x, y], '+x': (x, y, z) => [x, -z, y], '-x': (x, y, z) => [-x, z, y] }[cfg.front || '-z'];
const parts = [];
doc.getRoot().listScenes()[0].traverse((node) => {
  const mesh = node.getMesh(); if (!mesh) return;
  let names = ''; for (let n = node; n && n.getName; n = n.getParentNode?.()) names += n.getName() + ' ';
  const M = node.getWorldMatrix(), flip = node.getWorldMatrix(), det = M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5]);
  for (const p of mesh.listPrimitives()) {
    const mat = p.getMaterial(), mn = mat?.getName() || ''; if (R.skip.test(mn) || R.skip.test(names)) continue;
    const P = p.getAttribute('POSITION'), UV = p.getAttribute('TEXCOORD_0'), n = P.getCount(), pos = new Float32Array(n * 3), col = new Uint8Array(n * 3), alpha = new Float32Array(n).fill(1);
    const f = mat?.getBaseColorFactor() || [1, 1, 1, 1], tex = texes.get(mat?.getBaseColorTexture()), v = [], uv = [];
    for (let i = 0; i < n; i++) {
      P.getElement(i, v); const [x, y, z] = v;
      pos.set(AX(M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]), i * 3);
      let c = [f[0], f[1], f[2]]; alpha[i] = f[3];
      if (tex && UV) { UV.getElement(i, uv); const o = texel(tex, uv[0], uv[1]); c = c.map((k, j) => k * lin(tex[o + j] / 255)); alpha[i] *= tex[o + 3] / 255; }
      col.set(c.map((k) => Math.round(Math.sqrt(Math.min(1, k)) * 255)), i * 3); // shader squares this back
    }
    let idx = Uint32Array.from(p.getIndices()?.getArray() || Array.from({ length: n }, (_, i) => i));
    if (det < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of idx) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i * 3 + k]); hi[k] = Math.max(hi[k], pos[i * 3 + k]); }
    const glass = R.glass.test(mn) || (mat?.getAlphaMode() === 'BLEND' && f[3] < .9);
    const id = R.paint.test(mn) ? 0 : R.tail.test(mn) ? 6 : R.head.test(mn) ? 5 : tex && UV ? 14 : 12, textured = id === 14 && !glass;
    let tuv = null;
    if (textured) {
      tuv = new Float32Array(n * 2); for (let i = 0; i < n; i++) tuv.set(UV.getElement(i, []), i * 2);
      const q = mats.get(mat) || mats.set(mat, { lo: [1e9, 1e9], hi: [-1e9, -1e9] }).get(mat); for (const i of idx) for (let a = 0; a < 2; a++) { q.lo[a] = Math.min(q.lo[a], tuv[i * 2 + a]); q.hi[a] = Math.max(q.hi[a], tuv[i * 2 + a]); }
    }
    if (mat?.getAlphaMode() !== 'OPAQUE' && !glass) { const k = []; for (let i = 0; i < idx.length; i += 3) if (alpha[idx[i]] + alpha[idx[i + 1]] + alpha[idx[i + 2]] > 1.2) k.push(idx[i], idx[i + 1], idx[i + 2]); idx = Uint32Array.from(k); } // cut-out decals
    const seen = new Map(), same = Array.from({ length: n }, (_, i) => { const key = `${textured ? UV.getElement(i, []).map((x) => x.toFixed(3)) : ''},${pos[i * 3].toFixed(4)},${pos[i * 3 + 1].toFixed(4)},${pos[i * 3 + 2].toFixed(4)},${col[i * 3] >> 4},${col[i * 3 + 1] >> 4},${col[i * 3 + 2] >> 4}`; if (!seen.has(key)) seen.set(key, i); return seen.get(key); });
    for (let i = 0; i < idx.length; i++) idx[i] = same[idx[i]];
    parts.push({ pos, col, idx, glass, two: !!mat?.getDoubleSided(), id, tuv, mat, met: mat?.getMetallicFactor() ?? 0, ro: mat?.getRoughnessFactor() ?? .5, lo, hi, mn, wheel: R.wheel.test(names) || R.wheel.test(mn), name: `${names.trim()} [${mn}]` });
  }
});
// wheels = matching parts that are narrow and sit off the centre line
const all = (k, f) => f(...parts.map((p) => (f === Math.min ? p.lo : p.hi)[k]));
let W0 = all(1, Math.max) - all(1, Math.min);
const box = (pos, idx) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of idx) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i * 3 + k]); hi[k] = Math.max(hi[k], pos[i * 3 + k]); } return { lo, hi }; };
const cand = parts.filter((p) => p.wheel && p.idx.length);
if (!cand.length) throw new Error('wheel not found: cfg.wheel matches no node or material name');
// centre of the wheels themselves, not the model origin
const c0 = [0, 1].map((k) => (Math.min(...cand.map((p) => p.lo[k])) + Math.max(...cand.map((p) => p.hi[k]))) / 2);
for (const p of cand) p.cand = true;
// cut every candidate into front/rear x left/right, so a mesh holding several wheels works too
for (const p of cand) {
  const q = [[], [], [], []];
  for (let i = 0; i < p.idx.length; i += 3) {
    const t = [p.idx[i], p.idx[i + 1], p.idx[i + 2]], side = (k) => (t.reduce((s, v) => s + p.pos[v * 3 + k], 0) / 3 > c0[k] ? 0 : 1);
    q[side(0) * 2 + side(1)].push(...t);
  }
  parts.splice(parts.indexOf(p), 1, ...q.filter((l) => l.length).map((l) => { const idx = Uint32Array.from(l); return { ...p, idx, ...box(p.pos, idx) }; }));
}
// a model saved turned on the ground: measure the angle between the axles (tallest piece per corner) and straighten it
const tyres = [[1, 1], [1, 0], [0, 1], [0, 0]].map(([f, l]) => parts.filter((p) => p.cand && ((p.lo[0] + p.hi[0]) / 2 > c0[0]) === !!f && ((p.lo[1] + p.hi[1]) / 2 > c0[1]) === !!l).sort((a, b) => b.hi[2] - b.lo[2] - (a.hi[2] - a.lo[2]))[0]);
if (tyres.every(Boolean)) {
  const [a, b, c, d] = tyres.map((p) => [(p.lo[0] + p.hi[0]) / 2, (p.lo[1] + p.hi[1]) / 2]), yaw = Math.atan2(a[1] + b[1] - c[1] - d[1], a[0] + b[0] - c[0] - d[0]);
  if (Math.abs(yaw) > .005) {
    const co = Math.cos(yaw), si = Math.sin(yaw), turn = (v) => [v[0] * co + v[1] * si, v[1] * co - v[0] * si];
    for (const pos of new Set(parts.map((p) => p.pos))) for (let i = 0; i < pos.length; i += 3) [pos[i], pos[i + 1]] = turn([pos[i], pos[i + 1]]);
    for (const p of parts) if (p.idx.length) Object.assign(p, box(p.pos, p.idx));
    [c0[0], c0[1]] = turn(c0);
    W0 = all(1, Math.max) - all(1, Math.min);
    console.log('model was turned, straightened by degrees:', +(-yaw * 180 / Math.PI).toFixed(2));
  }
}
for (const p of parts) p.wheel &&= p.hi[1] - p.lo[1] < W0 * .25 && Math.abs((p.lo[1] + p.hi[1]) / 2 - c0[1]) > W0 * .2;
const shift = (x, y) => {
  for (const pos of new Set(parts.map((p) => p.pos))) for (let i = 0; i < pos.length; i += 3) { pos[i] -= x; pos[i + 1] -= y; } // pieces share pos
  for (const p of parts) for (const b of [p.lo, p.hi]) { b[0] -= x; b[1] -= y; }
};
shift(...c0);
const dump = () => cand.map((p) => `  ${p.name} x ${p.lo[0].toFixed(2)}..${p.hi[0].toFixed(2)} y ${p.lo[1].toFixed(2)}..${p.hi[1].toFixed(2)} z ${p.lo[2].toFixed(2)}..${p.hi[2].toFixed(2)}`).join('\n');
const corner = (front, left) => {
  const q = parts.filter((p) => p.wheel && (p.lo[0] + p.hi[0] > 0) === front && (p.lo[1] + p.hi[1] > 0) === left);
  if (!q.length) throw new Error('wheel not found, fix cfg.wheel / cfg.front / cfg.skip. Matched (world space):\n' + dump());
  const t = q.reduce((a, b) => (b.hi[2] - b.lo[2] > a.hi[2] - a.lo[2] ? b : a)); // tyre = tallest
  return { q, c: [0, 1, 2].map((k) => (t.lo[k] + t.hi[k]) / 2), r: (t.hi[2] - t.lo[2]) / 2 };
};
// origin between the four tyres, then check that they really form a car
const four = () => [[true, true], [true, false], [false, true], [false, false]].map((a) => corner(...a).c);
shift(...[0, 1].map((k) => four().reduce((s, c) => s + c[k], 0) / 4));
const [fl, fr, bl, br] = four(), tol = (fl[0] - bl[0]) * .05;
if ([fl[0] - fr[0], bl[0] - br[0], fl[1] + fr[1], bl[1] + br[1]].some((e) => Math.abs(e) > tol)) throw new Error('wheels are not symmetric (stray or missing part?), add it to cfg.skip. Matched (world space):\n' + dump());
const F = corner(true, true), B = corner(false, true), k = (cfg.wheelbase ?? 44) / (F.c[0] - B.c[0]);
const dz = F.r - F.c[2]; // tyre bottom on the ground
function build(list, move, scale, budget, glassSplit) {
  const total = list.reduce((s, p) => s + p.idx.length, 0), V = [], I = { io: [], ig: [], i1: [] };
  for (const p of list) {
    const g = glassSplit && p.glass;
    const lod = (frac) => { const want = Math.min(p.idx.length, Math.max(3, Math.floor(p.idx.length * frac / 3) * 3)), a = p.tuv ? S.simplifyWithAttributes(p.idx, p.pos, 3, p.tuv, 2, [.5, .5], null, want, .01)[0] : S.simplify(p.idx, p.pos, 3, want, .01)[0]; return a; }; // no Prune / sloppy: they delete seats, spokes and trim
    if (!p.idx.length) continue;
    for (const [key, ids] of g ? [['ig', p.idx]] : [['io', p.idx], ['i1', lod(budget * .45 / total)]]) {
      const map = (p.map ||= new Map());
      for (const i of ids) {
        if (!map.has(i)) { map.set(i, V.length); V.push({ p: [0, 1, 2].map((a) => (p.pos[i * 3 + a] + move[a]) * scale), c: p.col.subarray(i * 3, i * 3 + 3), t: p.tuv?.subarray(i * 2, i * 2 + 2), s: p, n: [0, 0, 0] }); }
        I[key].push(map.get(i));
      }
    }
  }
  // normals from the simplified faces
  for (const ids of Object.values(I)) for (let i = 0; i < ids.length; i += 3) {
    const [a, b, c] = [ids[i], ids[i + 1], ids[i + 2]].map((j) => V[j]), u = a.p.map((x, j) => b.p[j] - x), w = a.p.map((x, j) => c.p[j] - x);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const v of [a, b, c]) for (let j = 0; j < 3; j++) v.n[j] += n[j];
  }
  // the game culls back faces: give double-sided solid surfaces a real back side
  const back = new Map();
  for (const ids of [I.io, I.i1]) for (let i = 0, end = ids.length; i < end; i += 3) {
    if (!V[ids[i]].s.two) continue;
    ids.push(...[ids[i], ids[i + 2], ids[i + 1]].map((j) => { if (!back.has(j)) { back.set(j, V.length); V.push({ ...V[j], n: V[j].n.map((x) => -x) }); } return back.get(j); }));
  }
  return { V, I };
}
const N = Math.max(1, Math.ceil(Math.sqrt(mats.size))), AT = 4096, T = Math.floor(AT / N), PAD = 4;
const atlasA = Buffer.alloc(AT * AT * 3), atlasM = Buffer.alloc(AT * AT * 3);
[...mats].forEach(([mat, q], i) => {
  q.x = (i % N) * T; q.y = Math.floor(i / N) * T; q.sz = [0, 1].map((a) => Math.max(1e-6, q.hi[a] - q.lo[a]));
  const base = texes.get(mat.getBaseColorTexture()), mr = texes.get(mat.getMetallicRoughnessTexture()), f = mat.getBaseColorFactor(), met = mat.getMetallicFactor(), ro = mat.getRoughnessFactor();
  const srgb = (c) => Math.round(255 * (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055));
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const u = q.lo[0] + (x + .5 - PAD) / (T - 2 * PAD) * q.sz[0], v = q.lo[1] + (y + .5 - PAD) / (T - 2 * PAD) * q.sz[1], o = texel(null, u, v), d = ((q.y + y) * AT + q.x + x) * 3;
    for (let c = 0; c < 3; c++) atlasA[d + c] = srgb(lin(base[o + c] / 255) * f[c]);
    atlasM[d + 1] = Math.round((mr ? mr[o + 1] / 255 : 1) * ro * 255); atlasM[d + 2] = Math.round((mr ? mr[o + 2] / 255 : 1) * met * 255);
  }
});
// shader reads vUv = (aUv - .25) * 4
const atlasUv = (v, a) => { const q = mats.get(v.s.mat), t = ((a ? q.y : q.x) + PAD + (v.t[a] - q.lo[a]) / q.sz[a] * (T - 2 * PAD)) / AT; return Math.round((t / 4 + .25) * 65535); };
const chunks = []; let off = 0;
const put = (b) => { chunks.push(b); const r = [off, b.length]; off += b.length; return r; };
function pack({ V, I }, kind) {
  const n = V.length, o = [0, 1, 2].map((a) => V.reduce((m, v) => Math.min(m, v.p[a]), 1e9)), s = Math.max(...[0, 1, 2].map((a) => V.reduce((m, v) => Math.max(m, v.p[a]), -1e9) - o[a]));
  const pos = new Uint16Array(n * 4), nor = new Int16Array(n * 2), uv = new Uint16Array(n * 2), col = new Uint8Array(n * 4), mr = new Uint8Array(n * 4);
  V.forEach((v, i) => {
    for (let a = 0; a < 3; a++) pos[i * 4 + a] = Math.round((v.p[a] - o[a]) / s * 65535);
    let [x, y, z] = v.n; const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= l; y /= l; z /= l;
    if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x >= 0 ? 1 : -1), (1 - Math.abs(x)) * (y >= 0 ? 1 : -1)];
    nor[i * 2] = Math.round(x * 32767); nor[i * 2 + 1] = Math.round(y * 32767);
    col.set([...v.c, v.s.id], i * 4); if (v.t) uv.set([atlasUv(v, 0), atlasUv(v, 1)], i * 2); mr.set([255, Math.round(v.s.met * 255), Math.round(Math.max(.09, v.s.ro) * 255), 0], i * 4);
  });
  const vb = (a, st) => put(E.encodeVertexBuffer(new Uint8Array(a.buffer), n, st));
  const ib = (ids) => ids.length ? [put(E.encodeIndexBuffer(new Uint8Array(Uint32Array.from(ids).buffer), ids.length, 4)), ids.length] : null;
  return { vn: n, o, s, kind, p: vb(pos, 8), n: vb(nor, 4), u: vb(uv, 4), c: vb(col, 4), m: vb(mr, 4), io: ib(I.io), ig: ib(I.ig), i1: ib(I.i1) };
}
const corners = [true, false].flatMap((fr) => [true, false].map((l) => { try { return { ...corner(fr, l), fr, l }; } catch { const src = fr ? F : B; return { q: src.q, c: [src.c[0], l ? Math.abs(src.c[1]) : -Math.abs(src.c[1]), src.c[2]], r: src.r, fr, l }; } }));
let moved = 0;
for (const p of parts.filter((p) => !p.wheel && !R.keep.test(p.mn))) {
  const rest = [], got = corners.map(() => []);
  for (let i = 0; i < p.idx.length; i += 3) {
    const t = [p.idx[i], p.idx[i + 1], p.idx[i + 2]];
    const c = corners.findIndex((w) => { const ty = w.q.reduce((a, b) => (b.hi[2] - b.lo[2] > a.hi[2] - a.lo[2] ? b : a)), half = (ty.hi[1] - ty.lo[1]) / 2 * 1.03; return t.every((v) => Math.hypot(p.pos[v * 3] - w.c[0], p.pos[v * 3 + 2] - w.c[2]) < w.r * 1.005 && Math.abs(p.pos[v * 3 + 1] - w.c[1]) < half); });
    (c < 0 ? rest : got[c]).push(...t);
  }
  p.idx = Uint32Array.from(rest);
  got.forEach((g, c) => { moved += g.length / 3; if (g.length && corners[c].fr && corners[c].l) { const q = { ...p, idx: Uint32Array.from(g), wheel: true }; parts.push(q); F.q.push(q); } });
}
console.log('static triangles moved out of the body:', moved);
const body = build(parts.filter((p) => !p.wheel), [0, 0, dz], k, cfg.tris ?? 90000, true);
for (const p of parts) delete p.map;
const wk = 5.6 / F.r; // the game's wheels have radius 5.6
const wheel = build(F.q, F.c.map((x) => -x), wk, cfg.wheelTris ?? 9000, false);
const meta = { [cfg.id]: pack(body, 'sheet'), ['wheel_' + cfg.id]: pack(wheel, 'wheel') };
const out = new URL('../assets/cars/x/', import.meta.url); fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(new URL(cfg.id + '.json', out), JSON.stringify(meta));
fs.writeFileSync(new URL(cfg.id + '.bin', out), Buffer.concat(chunks));
const r = (x) => +x.toFixed(2);
for (const [name, data] of [['a', atlasA], ['m', atlasM]]) await sharp(data, { raw: { width: AT, height: AT, channels: 3 } }).webp({ quality: 90 }).toFile(fileURLToPath(new URL(`${cfg.id}_${name}.webp`, out)));
console.log('textured materials', mats.size, 'tile', T);
console.log('spec numbers:', { ax: r(F.c[0] * k), rx: r(B.c[0] * k), R: r(F.r * k), Rr: r(B.r * k), ty: r(Math.abs(F.c[1]) * k), tr: r(Math.abs(B.c[1]) * k), h: r((all(2, Math.max) + dz) * k), len: r((all(0, Math.max) - all(0, Math.min)) * k / 2), wid: r(W0 * k / 2), ws: r(1) });
console.log('bytes', off, 'body verts', body.V.length, 'tris', body.I.io.length / 3, 'glass', body.I.ig.length / 3, 'wheel tris', wheel.I.io.length / 3);

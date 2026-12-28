// glTF car -> floorboards format.  node tools/addcar.mjs tools/cars/<id>.json <path/to/scene.gltf>
// deps: npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 meshoptimizer sharp
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier as S, MeshoptEncoder as E } from 'meshoptimizer';
import sharp from 'sharp';
const [cfgFile, src] = process.argv.slice(2), cfg = JSON.parse(fs.readFileSync(cfgFile));
const rx = (s) => s ? new RegExp(s, 'i') : /$^/;
const R = { wheel: rx(cfg.wheel), paint: rx(cfg.paint), glass: rx(cfg.glass), tail: rx(cfg.tail), head: rx(cfg.head), skip: rx(cfg.skip) };
await S.ready; await E.ready;
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(src);
const lin = (c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const texes = new Map();
for (const m of doc.getRoot().listMaterials()) { const t = m.getBaseColorTexture(); if (t && !texes.has(t)) texes.set(t, await sharp(t.getImage()).resize(256, 256, { fit: 'fill' }).ensureAlpha().raw().toBuffer()); }
// source axes -> game axes (x forward, y left, z up). cfg.front = direction of the nose in the glTF
const AX = { '-z': (x, y, z) => [-z, -x, y], '+z': (x, y, z) => [z, x, y], '+x': (x, y, z) => [x, -z, y], '-x': (x, y, z) => [-x, z, y] }[cfg.front || '-z'];
const parts = [];
doc.getRoot().listScenes()[0].traverse((node) => {
  const mesh = node.getMesh(); if (!mesh) return;
  let names = ''; for (let n = node; n && n.getName; n = n.getParentNode?.()) names += n.getName() + ' ';
  const M = node.getWorldMatrix(), flip = node.getWorldMatrix(), det = M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5]);
  for (const p of mesh.listPrimitives()) {
    const mat = p.getMaterial(), mn = mat?.getName() || ''; if (R.skip.test(mn) || R.skip.test(names)) continue;
    const P = p.getAttribute('POSITION'), UV = p.getAttribute('TEXCOORD_0'), n = P.getCount(), pos = new Float32Array(n * 3), col = new Uint8Array(n * 3), uvs = new Float32Array(n * 2), alpha = new Float32Array(n).fill(1);
    const f = mat?.getBaseColorFactor() || [1, 1, 1, 1], baseTex = mat?.getBaseColorTexture(), tex = texes.get(baseTex), v = [], uv = [];
    for (let i = 0; i < n; i++) {
      P.getElement(i, v); const [x, y, z] = v;
      pos.set(AX(M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]), i * 3);
      let c = [f[0], f[1], f[2]]; alpha[i] = f[3];
      if (UV) { UV.getElement(i, uv); uvs[i * 2] = uv[0] - Math.floor(uv[0]); uvs[i * 2 + 1] = uv[1] - Math.floor(uv[1]); }
      if (tex && UV) { const w = (a) => Math.min(255, Math.floor((a - Math.floor(a)) * 256)), o = (w(uv[1]) * 256 + w(uv[0])) * 4; c = c.map((k, j) => k * lin(tex[o + j] / 255)); alpha[i] *= tex[o + 3] / 255; }
      col.set(c.map((k) => Math.round(Math.sqrt(Math.min(1, k)) * 255)), i * 3); // shader squares this back
    }
    const idx = Uint32Array.from(p.getIndices()?.getArray() || Array.from({ length: n }, (_, i) => i));
    if (det < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of idx) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i * 3 + k]); hi[k] = Math.max(hi[k], pos[i * 3 + k]); }
    const glass = R.glass.test(mn) || (mat?.getAlphaMode() === 'BLEND' && f[3] < .9);
    const isWheel = R.wheel.test(names) || R.wheel.test(mn);
    const id = (cfg.tex && tex && UV && !glass && !isWheel) ? 14 : R.paint.test(mn) ? 0 : R.tail.test(mn) ? 6 : R.head.test(mn) ? 5 : 12;
    const seen = new Map(), same = Array.from({ length: n }, (_, i) => { const uk = cfg.tex ? `,${Math.round(uvs[i * 2] * 64)},${Math.round(uvs[i * 2 + 1] * 64)}` : ''; const key = `${pos[i * 3].toFixed(4)},${pos[i * 3 + 1].toFixed(4)},${pos[i * 3 + 2].toFixed(4)},${col[i * 3] >> 4},${col[i * 3 + 1] >> 4},${col[i * 3 + 2] >> 4}${uk}`; if (!seen.has(key)) seen.set(key, i); return seen.get(key); });
    for (let i = 0; i < idx.length; i++) idx[i] = same[idx[i]];
    parts.push({ pos, col, uvs, hasTex: !!(tex && UV), baseTex, idx, glass, id, met: mat?.getMetallicFactor() ?? 0, ro: mat?.getRoughnessFactor() ?? .5, lo, hi, mn, wheel: R.wheel.test(names) || R.wheel.test(mn) });
  }
});
// wheels = matching parts that are narrow and sit off the centre line
const all = (k, f) => f(...parts.map((p) => (f === Math.min ? p.lo : p.hi)[k]));
const W0 = all(1, Math.max) - all(1, Math.min);
const multiWheel = [];
for (const p of parts) {
  const single = p.hi[1] - p.lo[1] < W0 * .25 && Math.abs(p.lo[1] + p.hi[1]) / 2 > W0 * .2;
  if (p.wheel && !single) { p.wheel = false; p.multiWheel = true; multiWheel.push(p); }
}
const corner = (front, left) => {
  const q = parts.filter((p) => p.wheel && (p.lo[0] + p.hi[0] > 0) === front && (p.lo[1] + p.hi[1] > 0) === left);
  if (!q.length) throw new Error('wheel not found, fix cfg.wheel / cfg.front');
  const t = q.reduce((a, b) => (b.hi[2] - b.lo[2] > a.hi[2] - a.lo[2] ? b : a)); // tyre = tallest
  return { q, c: [0, 1, 2].map((k) => (t.lo[k] + t.hi[k]) / 2), r: (t.hi[2] - t.lo[2]) / 2 };
};
// the origin must sit between the axles before front/rear can be told apart
const mid = (() => {
  const src = parts.filter((p) => p.wheel);
  const pool = src.length ? src : multiWheel;
  const x = pool.map((p) => (p.lo[0] + p.hi[0]) / 2);
  return (Math.min(...x) + Math.max(...x)) / 2;
})();
for (const p of parts) { for (let i = 0; i < p.pos.length; i += 3) p.pos[i] -= mid; p.lo[0] -= mid; p.hi[0] -= mid; }
const splitQuad = (p, front, left) => {
  const keep = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < p.idx.length; i += 3) {
    const a = p.idx[i], b = p.idx[i + 1], c = p.idx[i + 2];
    const cx = (p.pos[a * 3] + p.pos[b * 3] + p.pos[c * 3]) / 3;
    const cy = (p.pos[a * 3 + 1] + p.pos[b * 3 + 1] + p.pos[c * 3 + 1]) / 3;
    if ((cx > 0) === front && (cy > 0) === left) {
      keep.push(a, b, c);
      for (const v of [a, b, c]) for (let k = 0; k < 3; k++) { const val = p.pos[v * 3 + k]; if (val < lo[k]) lo[k] = val; if (val > hi[k]) hi[k] = val; }
    }
  }
  if (!keep.length) return null;
  const q = { ...p, idx: Uint32Array.from(keep), lo, hi, wheel: true, multiWheel: false };
  delete q.map;
  return q;
};
if (!parts.some((p) => p.wheel) && multiWheel.length) {
  for (const p of multiWheel) {
    for (const [f, l] of [[true, true], [true, false], [false, true], [false, false]]) {
      const q = splitQuad(p, f, l);
      if (q) parts.push(q);
    }
  }
}
const F = corner(true, true), B = corner(false, true), k = (cfg.wheelbase ?? 44) / (F.c[0] - B.c[0]);
const dz = F.r - F.c[2]; // tyre bottom on the ground
// multi-corner wheel meshes: exclude from body, split front-left quadrant triangles into F.q with safety bounds check
for (const p of multiWheel) {
  const fl = splitQuad(p, true, true);
  if (fl && !F.q.some((x) => x.idx.length === fl.idx.length && x.mn === fl.mn)) {
    const keep = [];
    for (let i = 0; i < fl.idx.length; i += 3) {
      const a = fl.idx[i], b = fl.idx[i + 1], c = fl.idx[i + 2];
      const cx = (fl.pos[a * 3] + fl.pos[b * 3] + fl.pos[c * 3]) / 3;
      const cz = (fl.pos[a * 3 + 2] + fl.pos[b * 3 + 2] + fl.pos[c * 3 + 2]) / 3;
      if (Math.hypot(cx - F.c[0], cz - F.c[2]) <= F.r * 1.15) keep.push(a, b, c);
    }
    if (keep.length) { fl.idx = Uint32Array.from(keep); F.q.push(fl); }
  }
}
// spatial wheel-cylinder capture: carve fused rims out of static body into wheel_<id>
if (cfg.wheelCapture) {
  const corners = [
    { c: F.c, r: F.r, w: Math.max(F.r * 0.85, ...F.q.map((p) => p.hi[1] - p.lo[1])), fl: true },
    { c: [F.c[0], -F.c[1], F.c[2]], r: F.r, w: Math.max(F.r * 0.85, ...F.q.map((p) => p.hi[1] - p.lo[1])), fl: false },
    { c: B.c, r: B.r, w: Math.max(B.r * 0.85, ...B.q.map((p) => p.hi[1] - p.lo[1])), fl: false },
    { c: [B.c[0], -B.c[1], B.c[2]], r: B.r, w: Math.max(B.r * 0.85, ...B.q.map((p) => p.hi[1] - p.lo[1])), fl: false },
  ];
  let capturedTris = 0;
  for (const p of parts) {
    if (p.wheel || p.multiWheel || p.glass) continue;
    const bodyKeep = [], rimFL = [];
    for (let i = 0; i < p.idx.length; i += 3) {
      const a = p.idx[i], b = p.idx[i + 1], c = p.idx[i + 2];
      let hit = null;
      for (const cn of corners) {
        let allIn = true;
        for (const v of [a, b, c]) {
          const vx = p.pos[v * 3], vy = p.pos[v * 3 + 1], vz = p.pos[v * 3 + 2];
          if (Math.hypot(vx - cn.c[0], vz - cn.c[2]) > cn.r * 1.02 || Math.abs(vy - cn.c[1]) > cn.w * 0.80) { allIn = false; break; }
        }
        if (allIn) { hit = cn; break; }
      }
      if (hit) { capturedTris++; if (hit.fl) rimFL.push(a, b, c); }
      else bodyKeep.push(a, b, c);
    }
    if (bodyKeep.length !== p.idx.length) {
      p.idx = Uint32Array.from(bodyKeep);
      if (rimFL.length) F.q.push({ ...p, idx: Uint32Array.from(rimFL), wheel: true, multiWheel: false });
    }
  }
  console.log(`wheelCapture: moved ${capturedTris} rim triangles from static body into wheel_${cfg.id}`);
}
function build(list, move, scale, budget, glassSplit) {
  const total = list.reduce((s, p) => s + p.idx.length, 0), V = [], I = { io: [], ig: [], i1: [] };
  for (const p of list) {
    const g = glassSplit && p.glass;
    const lod = (frac) => { if (frac >= 1) return p.idx; const want = Math.min(p.idx.length, Math.max(3, Math.floor(p.idx.length * frac / 3) * 3)); return S.simplify(p.idx, p.pos, 3, want, .005)[0]; };
    for (const [key, ids] of g ? [['ig', p.idx]] : [['io', p.idx], ['i1', lod(budget * .45 / total)]]) {
      const map = (p.map ||= new Map());
      for (const i of ids) {
        if (!map.has(i)) { map.set(i, V.length); V.push({ p: [0, 1, 2].map((a) => (p.pos[i * 3 + a] + move[a]) * scale), c: p.col.subarray(i * 3, i * 3 + 3), u: p.uvs ? [p.uvs[i * 2], p.uvs[i * 2 + 1]] : [0, 0], s: p, n: [0, 0, 0] }); }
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
  return { V, I };
}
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
    if (cfg.tex && v.u) { uv[i * 2] = Math.round(((v.u[0] * 0.25) + 0.25) * 65535); uv[i * 2 + 1] = Math.round(((v.u[1] * 0.25) + 0.25) * 65535); }
    col.set([...v.c, v.s.id], i * 4); mr.set([255, Math.round(v.s.met * 255), Math.round(Math.max(.09, v.s.ro) * 255), 0], i * 4);
  });
  const vb = (a, st) => put(E.encodeVertexBuffer(new Uint8Array(a.buffer), n, st));
  const ib = (ids) => ids.length ? [put(E.encodeIndexBuffer(new Uint8Array(Uint32Array.from(ids).buffer), ids.length, 4)), ids.length] : null;
  return { vn: n, o, s, kind, p: vb(pos, 8), n: vb(nor, 4), u: vb(uv, 4), c: vb(col, 4), m: vb(mr, 4), io: ib(I.io), ig: ib(I.ig), i1: ib(I.i1) };
}
const uniqTex = cfg.tex ? [...new Set(parts.map((p) => p.baseTex).filter(Boolean))] : [];
const tCols = Math.max(1, Math.ceil(Math.sqrt(uniqTex.length))), tRows = Math.max(1, Math.ceil(uniqTex.length / tCols));
const texIndex = new Map(uniqTex.map((t, i) => [t, i]));
if (cfg.tex && uniqTex.length) {
  for (const p of parts) {
    const ti = texIndex.get(p.baseTex);
    if (ti === undefined || !p.uvs) continue;
    const cx = (ti % tCols), cy = Math.floor(ti / tCols);
    for (let i = 0; i < p.uvs.length; i += 2) {
      p.uvs[i] = (cx + p.uvs[i]) / tCols;
      p.uvs[i + 1] = (cy + p.uvs[i + 1]) / tRows;
    }
  }
}
const body = build(parts.filter((p) => !p.wheel && !p.multiWheel), [0, 0, dz], k, cfg.tris ?? 90000, true);
for (const p of parts) delete p.map;
const wk = 5.6 / F.r; // the game's wheels have radius 5.6
const wheel = build(F.q, F.c.map((x) => -x), wk, cfg.wheelTris ?? 9000, false);
const meta = { [cfg.id]: pack(body, 'sheet'), ['wheel_' + cfg.id]: pack(wheel, 'wheel') };
const out = new URL('../assets/cars/x/', import.meta.url); fs.mkdirSync(out, { recursive: true });
if (cfg.tex) {
  const uniq = uniqTex;
  const tile = uniq.length <= 1 ? 2048 : Math.max(256, Math.floor(2048 / Math.ceil(Math.sqrt(uniq.length))));
  const cols = tCols, rows = tRows;
  const composites = [];
  for (let i = 0; i < uniq.length; i++) {
    const buf = await sharp(uniq[i].getImage()).resize(tile, tile, { fit: 'fill' }).ensureAlpha().png().toBuffer();
    composites.push({ input: buf, left: (i % cols) * tile, top: Math.floor(i / cols) * tile });
  }
  const W = cols * tile, H = rows * tile;
  if (composites.length) await sharp({ create: { width: W, height: H, channels: 4, background: { r: 128, g: 128, b: 128, alpha: 1 } } }).composite(composites).webp({ quality: 95 }).toFile(new URL(cfg.id + '_a.webp', out).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } }).webp({ quality: 80 }).toFile(new URL(cfg.id + '_m.webp', out).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  console.log(`tex atlas: ${uniq.length} texture(s) -> ${cfg.id}_a.webp (${W}x${H})`);
}
fs.writeFileSync(new URL(cfg.id + '.json', out), JSON.stringify(meta));
fs.writeFileSync(new URL(cfg.id + '.bin', out), Buffer.concat(chunks));
const r = (x) => +x.toFixed(2);
console.log('spec numbers:', { ax: r(F.c[0] * k), rx: r(B.c[0] * k), R: r(F.r * k), Rr: r(B.r * k), ty: r(Math.abs(F.c[1]) * k), tr: r(Math.abs(B.c[1]) * k), h: r((all(2, Math.max) + dz) * k), len: r((all(0, Math.max) - all(0, Math.min)) * k / 2), wid: r(W0 * k / 2), ws: r(1) });
console.log('bytes', off, 'body verts', body.V.length, 'tris', body.I.io.length / 3, 'glass', body.I.ig.length / 3, 'wheel tris', wheel.I.io.length / 3);

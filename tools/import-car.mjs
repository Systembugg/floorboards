// One-command car importer for Floorboards.
// Usage: node tools/import-car.mjs <model.zip|scene.gltf|model.glb> --id <id> --name "<Display Name>"
//        [--like <stockCarId>] [--engine <preset>] [--color <#hex>] [--front -z] [--tris 70000]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MANIFEST = path.join(ROOT, 'assets', 'cars', 'x', 'manifest.json');
const ENGINES = ['v8', 'i4', 'i6', 'i6low', 'f6', 'v8big', 'single', 'v12', 'ev'];
const PRESETS = {
  kestrel: { speed: 0.82, accel: 0.78, grip: 0.66, mass: 1.05, soft: 1.15, engine: 'v8',     kind: 'Muscle car' },
  toge:    { speed: 0.74, accel: 0.82, grip: 0.98, mass: 0.85, soft: 0.95, engine: 'i4',     kind: 'Hot hatch' },
  comet:   { speed: 0.90, accel: 0.70, grip: 0.72, mass: 0.95, soft: 1.05, engine: 'i6',     kind: 'Endurance racer' },
  rackham: { speed: 0.56, accel: 0.66, grip: 0.80, mass: 1.35, soft: 1.45, engine: 'i6low',  kind: 'Pickup' },
  vanta:   { speed: 1.00, accel: 0.86, grip: 0.74, mass: 1.00, soft: 0.70, engine: 'v12',    kind: 'Supercar' },
  concept: { speed: 0.94, accel: 1.00, grip: 0.86, mass: 1.10, soft: 0.60, engine: 'ev',     kind: 'Electric concept' },
  rook:    { speed: 0.93, accel: 0.84, grip: 0.90, mass: 0.98, soft: 0.80, engine: 'f6',     kind: 'Rear-engined coupe' },
  boulder: { speed: 0.62, accel: 0.98, grip: 0.92, mass: 1.90, soft: 2.10, engine: 'v8big',  kind: 'Monster truck' },
  takin:   { speed: 0.58, accel: 0.74, grip: 0.94, mass: 1.50, soft: 1.70, engine: 'i6low',  kind: 'Off-roader' },
  tuk:     { speed: 0.44, accel: 0.62, grip: 0.84, mass: 0.62, soft: 1.60, engine: 'single', kind: 'Auto rickshaw' },
};

// --- parse args ---
const args = process.argv.slice(2);
const srcArg = args.find((a) => !a.startsWith('--'));
const opt = (name, def = null) => { const i = args.indexOf('--' + name); return i >= 0 && i + 1 < args.length ? args[i + 1] : def; };
const id = opt('id'), displayName = opt('name') || id, like = opt('like', 'vanta');
const engineOpt = opt('engine'), colorOpt = opt('color'), frontOpt = opt('front'), tris = Number(opt('tris', '70000'));
if (!srcArg || !id) {
  console.error('Usage: node tools/import-car.mjs <model.zip|scene.gltf|model.glb> --id <id> --name "<Display Name>" [--like vanta] [--engine v12] [--color #ff2200] [--front -z] [--tris 70000]');
  process.exit(1);
}

const base = PRESETS[like] || PRESETS.vanta;
const engine = engineOpt && ENGINES.includes(engineOpt) ? engineOpt : base.engine;
const paintHex = colorOpt || '#d61f1f';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// --- 1. unpack zip if needed ---
let gltfPath = path.resolve(srcArg), tmpDir = null;
const creditsOut = path.join(ROOT, 'assets', 'cars', 'x', `${id}.CREDITS.txt`);
if (gltfPath.toLowerCase().endsWith('.zip')) {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `fb-car-${id}-`));
  if (process.platform === 'win32') {
    execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${gltfPath.replace(/'/g, "''")}' -DestinationPath '${tmpDir.replace(/'/g, "''")}' -Force`], { stdio: 'inherit' });
  } else {
    execFileSync('unzip', ['-q', gltfPath, '-d', tmpDir], { stdio: 'inherit' });
  }
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const files = walk(tmpDir);
  gltfPath = files.find((f) => /scene\.gltf$/i.test(f)) || files.find((f) => /\.(gltf|glb)$/i.test(f));
  if (!gltfPath) throw new Error('No .gltf or .glb found inside zip');
  const lic = files.find((f) => /license\.txt$/i.test(f));
  if (lic) { fs.mkdirSync(path.dirname(creditsOut), { recursive: true }); fs.copyFileSync(lic, creditsOut); }
}

// --- 2. auto-generate tools/cars/<id>.json if missing ---
const cfgPath = path.join(ROOT, 'tools', 'cars', `${id}.json`);
let cfg;
if (fs.existsSync(cfgPath)) {
  cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  console.log(`Reusing existing config: ${cfgPath}`);
} else {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(gltfPath);
  const mats = doc.getRoot().listMaterials();
  const nodes = doc.getRoot().listNodes();
  const wheelRx = '(^|[^a-z])(wheel|tire|tyre|rim)';
  const matchedWheels = nodes.filter((n) => new RegExp(wheelRx, 'i').test(n.getName() || '')).map((n) => n.getName());
  const glassMats = mats.filter((m) => m.getAlphaMode() === 'BLEND' || /glass|window|windshield/i.test(m.getName() || '')).map((m) => esc(m.getName()));
  const headMats = mats.filter((m) => /headlight|head_light|front_light/i.test(m.getName() || '')).map((m) => esc(m.getName()));
  const tailMats = mats.filter((m) => /taillight|tail_light|brake|rear_light/i.test(m.getName() || '')).map((m) => esc(m.getName()));
  const paintMats = mats.filter((m) => /\b(paint|carpaint|body_paint)\b|^body$/i.test(m.getName() || '')).map((m) => esc(m.getName()));
  cfg = {
    id,
    front: frontOpt || '-z',
    wheelbase: 44,
    wheel: matchedWheels.length ? wheelRx : 'wheel_(lf|lr|rf|rr)',
    paint: paintMats.length ? paintMats.join('|') : 'paint|body',
    glass: glassMats.length ? glassMats.join('|') : 'glass|window|windshield',
    head: headMats.length ? headMats.join('|') : 'headlight|lamp',
    tail: tailMats.length ? tailMats.join('|') : 'taillight|brake',
    skip: 'shadow|plane|ground',
    tris,
  };
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  console.log(`Generated config: ${cfgPath}`);
}

// --- 3. run addcar.mjs ---
console.log(`Converting ${gltfPath} ...`);
const out = execFileSync(process.execPath, [path.join(__dirname, 'addcar.mjs'), cfgPath, gltfPath], { encoding: 'utf8' });
console.log(out.trim());

// parse spec numbers from addcar output
const m = out.match(/spec numbers:\s*(\{[\s\S]*?\})/);
const specNums = m ? Function(`return (${m[1]})`)() : { ax: 22, rx: -22, R: 5.6, Rr: 5.6, ty: 13.5, tr: 13.5, h: 18, len: 40, wid: 18, ws: 1 };

// --- 4. generate placeholder thumbnail if missing ---
const thumbPath = path.join(ROOT, 'assets', 'cars', `t_${id}.webp`);
if (!fs.existsSync(thumbPath)) {
  const c = paintHex.replace('#', '');
  const r = parseInt(c.slice(0, 2), 16) || 200, g = parseInt(c.slice(2, 4), 16) || 40, b = parseInt(c.slice(4, 6), 16) || 40;
  await sharp({ create: { width: 320, height: 180, channels: 4, background: { r, g, b, alpha: 1 } } }).webp({ quality: 82 }).toFile(thumbPath);
}

// --- 5. upsert into assets/cars/x/manifest.json ---
const list = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : [];
const entry = {
  id,
  ext: true,
  ...(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).tex ? { tex: true } : {}),
  name: displayName,
  kind: base.kind,
  year: new Date().getFullYear(),
  cast: `No. ${90 + list.length}`,
  wheel: `wheel_${id}`,
  ax: specNums.ax,
  rx: specNums.rx,
  R: specNums.R,
  Rr: specNums.Rr,
  ty: specNums.ty,
  tr: specNums.tr,
  h: specNums.h,
  len: +(specNums.len - 1).toFixed(2),
  wid: +(specNums.wid - 1).toFixed(2),
  ws: specNums.ws ?? 1,
  tuck: 0,
  speed: base.speed,
  accel: base.accel,
  grip: base.grip,
  mass: base.mass,
  engine,
  soft: base.soft,
  paints: [
    [paintHex, 0.55, 'Primary'],
    ['#d8d8d6', 0.85, 'Silver'],
    ['#23252a', 0.70, 'Nero'],
  ],
};
const idx = list.findIndex((x) => x.id === id);
if (idx >= 0) list[idx] = entry; else list.push(entry);
fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
fs.writeFileSync(MANIFEST, JSON.stringify(list, null, 2));

if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });

console.log('\n=== IMPORT SUMMARY ===');
console.log(`Car: ${displayName} (${id}) | like: ${like} | engine: ${engine} (available: ${ENGINES.join(', ')})`);
console.log(`Config: wheel=/${cfg.wheel}/ paint=/${cfg.paint}/ glass=/${cfg.glass}/ head=/${cfg.head}/ tail=/${cfg.tail}/`);
console.log(`Manifest updated: ${MANIFEST}`);

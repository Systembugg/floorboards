# Adding a Car (One-Command Importer)

## Quick Usage
```bash
node tools/import-car.mjs <model.zip|scene.gltf|model.glb> --id <id> --name "<Display Name>" [options]
```

### Options
- `--like <stockCarId>` — Inherit physics/handling stats (`speed`, `accel`, `grip`, `mass`, `soft`, default `engine`). Default: `vanta`.
  Available: `kestrel`, `toge`, `comet`, `rackham`, `vanta`, `concept`, `rook`, `boulder`, `takin`, `tuk`.
- `--engine <preset>` — Override engine sound preset.
  Available: `v8`, `i4`, `i6`, `i6low`, `f6`, `v8big`, `single`, `v12`, `ev`.
- `--color <#hex>` — Primary paint color (e.g. `#d61f1f`).
- `--front <-z|+z|+x|-x>` — Nose direction in source glTF (default: `-z`).
- `--tris <num>` — Body triangle budget (default: `70000`).

### Example
```bash
node tools/import-car.mjs "C:\path\to\ferrari_laferrari.zip" --id laferrari --name "LaFerrari" --like vanta --engine v12 --color "#c21818"
```

### Notes
- Custom cars are automatically registered in `assets/cars/x/manifest.json` — no edits to `js/cars.js` or `js/title.js` are needed.
- If `tools/cars/<id>.json` already exists, `import-car.mjs` reuses it untouched so manual regex tweaks persist across re-runs.
- Merged multi-corner wheel meshes are automatically excluded from the static body and split into the front-left quadrant for `wheel_<id>` by `tools/addcar.mjs`.

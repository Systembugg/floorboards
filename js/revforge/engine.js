// A separate engine for the car(s) that carry `revforge: '<preset id>'`. Every other car keeps js/motor.js.
import { REDLINE } from './presets.js';

export class RevEngine {
  constructor(ctx, out) { this.c = ctx; this.out = out; this.node = null; this.id = 0; this.msg = new Array(10).fill(0); }
  // resolves false if it cannot run, so the game falls back to its own engine
  async use(spec) {
    this.stop(); this.started = false; const id = this.id, c = this.c, preset = spec.revforge;
    if (!REDLINE[preset] || !c.audioWorklet) return false;
    try {
      this.wasm ||= fetch(new URL('./revforge.wasm', import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
      this.mod ||= c.audioWorklet.addModule(new URL('./worklet.js', import.meta.url));
      const [wasm] = await Promise.all([this.wasm, this.mod]); if (id !== this.id) return false;
      const node = new AudioWorkletNode(c, 'revforge-sound', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { wasm, preset } });
      const ok = await new Promise((done) => { node.port.onmessage = (e) => done(e.data === 'ok'); node.onprocessorerror = () => done(false); });
      if (!ok || id !== this.id) { node.port.postMessage('end'); return false; }
      const g = c.createGain(); g.gain.value = 0; node.connect(g); g.connect(this.out);
      Object.assign(this, { node, g, E: spec.engine, red: REDLINE[preset], ev: preset === 'electric', t0: null });
      return true;
    } catch (e) { console.warn('revforge:', e); this.wasm = this.mod = null; return false; }
  }
  stop() { this.id++; if (!this.node) return; this.node.port.postMessage('end'); this.node.disconnect(); this.g.disconnect(); this.node = null; }
  hush() { if (!this.node) return; this.g.gain.setTargetAtTime(0, this.c.currentTime, .03); this.node.port.postMessage('off'); this.t0 = null; }
  // the game's own physics and gearbox drive the sound, so what you hear matches what the car does
  run(car, near = 1) {
    if (!this.node) return;
    const t = this.c.currentTime, m = this.msg, ev = this.ev;
    if (this.t0 === null) { this.t0 = t; if (this.started) this.t0 -= 9; this.started = true; }
    this.g.gain.setTargetAtTime(near * 2.8 * (car.boosting ? 1.18 : 1), t, .03);
    const cranking = !ev && t - this.t0 < .9, idle = ev ? 0 : 850, rev = Math.min(1.02, Math.max(0, car.rev || 0)), shifting = !ev && car.shift > 0, thr = cranking || shifting ? 0 : Math.abs(car.in?.throttle || 0);
    m[0] = (shifting ? 1 : 0) | (cranking ? 2 : 0);
    m[1] = t;
    m[2] = cranking ? 260 : Math.max(idle, rev * this.red);
    m[3] = thr; m[4] = cranking ? 0 : Math.min(1, car.load || 0);
    m[5] = car.boosting ? 1 : thr * Math.min(1, rev * 1.4);
    m[6] = car.reverse ? -1 : ev ? 1 : (car.gear || 0) + 1;
    m[7] = shifting ? 0 : 1;
    m[8] = Math.abs(car.speed || 0) * 5; // toy speed to road speed
    m[9] = Math.max(0, (car.spin || 0) * 8);
    this.node.port.postMessage(m);
  }
}

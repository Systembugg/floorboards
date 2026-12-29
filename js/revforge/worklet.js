// Revforge (MIT, github.com/Wasabules/revforge) sound-only voice. Its C++ core does every sample, unchanged.
class RevforgeSound extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) {
    super();
    let mem;
    // the four WASI calls the C++ runtime links against; the sound never prints or reads files
    const wasi = { fd_close: () => 0, fd_seek: () => 0, fd_write: (fd, iov, n, done) => { new DataView(mem.buffer).setUint32(done, 0, true); return 0; }, random_get: (p, n) => { const b = new Uint8Array(mem.buffer, p, n); for (let i = 0; i < n; i++) b[i] = Math.random() * 256; return 0; } };
    const rf = this.rf = new WebAssembly.Instance(o.module || new WebAssembly.Module(o.wasm), { wasi_snapshot_preview1: wasi }).exports;
    mem = rf.memory; rf._initialize?.();
    const id = rf.revforge_wasm_alloc(64), name = new Uint8Array(mem.buffer, id, 64); name.fill(0); for (let i = 0; i < o.preset.length; i++) name[i] = o.preset.charCodeAt(i);
    this.voice = rf.revforge_sound_create(id, sampleRate, rf.revforge_wasm_alloc(268));
    rf.revforge_wasm_free(id);
    // memory is fixed (16 MB), so these views are made once: no garbage in the audio thread
    this.l = rf.revforge_wasm_alloc(512); this.r = rf.revforge_wasm_alloc(512); this.in = rf.revforge_wasm_alloc(48);
    this.L = new Float32Array(mem.buffer, this.l, 128); this.R = new Float32Array(mem.buffer, this.r, 128); this.v = new DataView(mem.buffer, this.in, 48);
    this.on = false; this.dead = false;
    this.port.onmessage = ({ data: m }) => {
      if (m === 'off') { this.on = false; return; }
      if (m === 'end') { this.dead = true; return; }
      const v = this.v; this.on = true;
      v.setUint32(0, 48, true); v.setUint32(4, m[0], true); v.setFloat64(8, m[1], true);
      for (let i = 0; i < 4; i++) v.setFloat32(16 + 4 * i, m[2 + i], true); // rpm, throttle, load, boost
      v.setInt32(32, m[6], true);
      for (let i = 0; i < 3; i++) v.setFloat32(36 + 4 * i, m[7 + i], true); // clutch, speed, wheel slip
      rf.revforge_sound_set_input(this.voice, this.in);
    };
    this.port.postMessage(this.voice ? 'ok' : 'no such preset');
  }
  process(_, [out]) {
    if (this.dead || !this.voice) return false;
    if (!this.on) return true; // paused: costs nothing
    this.rf.revforge_sound_render(this.voice, this.l, this.r, 128);
    out[0].set(this.L); out[1]?.set(this.R);
    return true;
  }
}
registerProcessor('revforge-sound', RevforgeSound);

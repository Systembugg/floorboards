// Engines, made from scratch: every cylinder fires a pressure pulse into a pipe that rings, for a handful of speeds, on and off the throttle.
// Those short loops are then sped up, slowed down and faded into each other as the revs climb.
const TYPES = {
  v8: { banks: [[0, 270, 450, 540], [90, 180, 360, 630]], pipe: [2.3, 2.05], ring: .66, lump: .20, bright: 3600, dull: 760, growl: 1.9, hiss: .16, gain: 1.05, pops: 1 },
  i4: { banks: [[0, 180, 360, 540]], pipe: [1.45], ring: .60, lump: .07, bright: 5600, dull: 1100, growl: 1.7, hiss: .22, gain: .92, pops: .4 },
  i6: { banks: [[0, 240, 480], [120, 360, 600]], pipe: [1.8, 1.72], ring: .64, lump: .08, bright: 4800, dull: 1000, growl: 1.6, hiss: .18, gain: .95, pops: .8 },
  i6low: { banks: [[0, 120, 240, 360, 480, 600]], pipe: [2.6], ring: .52, lump: .16, bright: 2200, dull: 560, growl: 1.3, hiss: .12, gain: 1.0, pops: .2 },
  f6: { banks: [[0, 240, 480], [120, 360, 600]], pipe: [1.05, .98], ring: .66, lump: .09, bright: 5600, dull: 1150, growl: 1.7, hiss: .26, gain: .95, pops: .8 }, // two flat banks breathing out of step
  v8big: { banks: [[0, 180, 270, 540], [90, 360, 450, 630]], pipe: [.62, .55], ring: .50, lump: .24, bright: 4200, dull: 900, growl: 2.6, hiss: .20, gain: 1.15, pops: 1.0 },
  single: { banks: [[0, 360]], pipe: [.70], ring: .42, lump: .30, bright: 3000, dull: 1100, growl: 1.2, hiss: .22, gain: .95, pops: .3 }, // one small cylinder, put-put-put
  v12: { banks: [[0, 120, 240, 360, 480, 600], [60, 180, 300, 420, 540, 660]], pipe: [1.25, 1.12], ring: .70, lump: .05, bright: 7000, dull: 1500, growl: 1.8, hiss: .20, gain: .90, pops: .7 },
  ev: { gain: .55, pops: 0 },
};
const rng = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// one seamless loop: about a second of the engine held at one speed
export function loop(kind, rpm, load, sr) {
  const T = TYPES[kind], R = rng(Math.round(rpm) * 7 + (load ? 1 : 0) + kind.length * 131), cyc = 120 / rpm, K = Math.max(4, Math.round(.95 / cyc)), n = Math.round(K * cyc * sr), out = new Float32Array(n);
  if (kind === 'ev') { // a motor's whine: whole-number orders of the shaft, each beating slightly
    const f0 = Math.round(rpm / 60 * n / sr) / n; for (const [o, a] of [[2, .30], [4, .55], [8, .34 * (load ? 1 : .5)], [12, .10], [24, .10 * (load ? 1 : .3)], [48, .05]]) { if (f0 * o > .42) continue; const p = R() * 6.28, m = 1 + Math.floor(R() * 5), q = R() * 6.28; for (let i = 0; i < n; i++) out[i] += a * (1 + .25 * Math.sin(m * 6.28318 * i / n + q)) * Math.sin(6.2831853 * f0 * o * i + p); }
    let b = 0; for (let i = 0; i < n; i++) { b += (R() - .5 - b) * .2; out[i] += b * .12; }
  } else {
    const x = new Float32Array(n), y = new Float32Array(n * 2); T.banks.forEach((ev, bi) => {
      x.fill(0); const w0 = Math.max(.0011, cyc * 62 / 720), w = Math.round(w0 * sr); for (let k = 0; k < K; k++) ev.forEach((deg, c) => { const at = Math.round((k + deg / 720) * n / K), idle = Math.max(0, 1 - rpm / 2600), a = (1 + (R() - .5) * 2 * T.lump * (.35 + idle)) * (1 + Math.sin(c * 2.4 + bi) * .07) * (load ? 1 : .55), hs = T.hiss * (load ? 1.5 : .7); for (let i = 0; i < w * 2.6; i++) { const u = i / w, p = u < .15 ? Math.sin(Math.PI * u / .30) ** 2 : u < 1 ? ((1 - u) / .85) ** 1.7 : -.36 * Math.sin(Math.PI * (u - 1) / 1.6) ** 2; x[(at + i) % n] += a * (p + (R() - .5) * hs * Math.max(0, p) * 2); } });
      // the pipe: what comes back from the open end is upside down and a little duller each time
      const D = Math.round(2 * T.pipe[bi] / 343 * sr), D2 = Math.round(D * .37), cut = 1 - Math.exp(-6.2832 * (load ? 2400 : 1300) / sr); let lp = 0, l2 = 0; y.fill(0); for (let i = 0; i < n * 2; i++) { const back = i >= D ? y[i - D] : 0, mid = i >= D2 ? y[i - D2] : 0; lp += (back - lp) * cut; l2 += (mid - l2) * cut; y[i] = x[i % n] - T.ring * lp - .22 * l2; } for (let i = 0; i < n; i++) out[i] += y[n + i] * (bi ? .82 : 1);
    });
  }
  // silencer, body and a touch of overdrive
  const f1 = kind === 'ev' ? 9000 : load ? T.bright : T.dull, k = 1 - Math.exp(-6.2832 * f1 / sr), h = Math.exp(-6.2832 * 38 / sr); let a = 0, b = 0, px = 0, hp = 0, rms = 0; for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const v = out[i]; if (r) { a += (v - a) * k; b += (a - b) * k; const m = b * .72 + a * .28; hp = h * (hp + m - px); px = m; x1[i] = hp; } else { a += (v - a) * k; b += (a - b) * k; const m = b * .72 + a * .28; hp = h * (hp + m - px); px = m; } }
  for (let i = 0; i < n; i++) rms += x1[i] * x1[i]; rms = Math.sqrt(rms / n) || 1; const g = (T.growl || 1.2) * .25 / rms; let e = 0; for (let i = 0; i < n; i++) { out[i] = Math.tanh(x1[i] * g) * .5; e += out[i]; } e /= n; for (let i = 0; i < n; i++) out[i] -= e; return out;
}
const x1 = new Float32Array(200000);
const BANDS = [.14, .26, .40, .58, .78, 1.0];

export class Motor {
  constructor(ctx, out) { this.c = ctx; this.out = out; this.cache = new Map(); this.on = 0; this.v = null; this.rv = []; this.was = 0; }
  buf(kind, rpm, load) { const k = `${kind}${Math.round(rpm)}${load ? 'a' : 'b'}`; let b = this.cache.get(k); if (!b) { const d = loop(kind, rpm, load, this.c.sampleRate); b = this.c.createBuffer(1, d.length, this.c.sampleRate); b.copyToChannel(d, 0); this.cache.set(k, b); } return b; }
  src(b, to) { const s = this.c.createBufferSource(), g = this.c.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(to); s.start(0, Math.random() * b.duration); return { s, g }; }
  async loadSample(carId) {
    if (this.samples?.has(carId)) return this.samples.get(carId);
    this.samples ||= new Map();
    for (const ext of ['mp3', 'wav', 'ogg']) {
      try {
        const r = await fetch(`assets/audio/${carId}.${ext}`);
        if (!r.ok) continue;
        const b = await this.c.decodeAudioData(await r.arrayBuffer());
        this.samples.set(carId, b); return b;
      } catch {}
    }
    this.samples.set(carId, null); return null;
  }
  async loadStart(carId) {
    if (this.starts?.has(carId)) return this.starts.get(carId);
    this.starts ||= new Map();
    for (const ext of ['mp3', 'wav', 'ogg']) {
      try {
        const r = await fetch(`assets/audio/${carId}_start.${ext}`);
        if (!r.ok) continue;
        const b = await this.c.decodeAudioData(await r.arrayBuffer());
        this.starts.set(carId, b); return b;
      } catch {}
    }
    this.starts.set(carId, null); return null;
  }
  async loadPack(carId) {
    if (this.packs?.has(carId)) return this.packs.get(carId);
    this.packs ||= new Map();
    const base = `assets/audio/${carId}_pack`;
    const get = async (p) => { try { const r = await fetch(`${base}/${p}`); return r.ok ? await this.c.decodeAudioData(await r.arrayBuffer()) : null; } catch { return null; } };
    let mf = null;
    try { const mr = await fetch(`${base}/manifest.json`); if (mr.ok) mf = await mr.json(); } catch {}
    if (!mf) { this.packs.set(carId, null); return null; }
    // New RPM-matched dual-layer (on/off throttle) pack format
    if (Array.isArray(mf.loops) && mf.loops.length && mf.loops[0].file) {
      const loadList = async (items) => (await Promise.all(items.map(async (it) => { const b = await get(it.file); return b ? { buf: b, rpm: it.rpm } : null; }))).filter(Boolean).sort((a, b) => a.rpm - b.rpm);
      const idleMeta = mf.loops.find(x => /idle/i.test(x.file));
      const onMeta = mf.loops.filter(x => /\/on_/i.test(x.file));
      const offMeta = mf.loops.filter(x => /\/off_/i.test(x.file));
      const [idleBuf, onLoops, offLoops, ign, shut, launch, s1, s2, s3, downBlip, p1, p2] = await Promise.all([
        idleMeta ? get(idleMeta.file) : null,
        loadList(onMeta),
        loadList(offMeta),
        get('oneshots/start.wav'),
        get('oneshots/stop.wav'),
        get('oneshots/launch.wav'),
        get('oneshots/shift_up_1.wav'),
        get('oneshots/shift_up_2.wav'),
        get('oneshots/shift_up_3.wav'),
        get('oneshots/shift_down.wav'),
        get('oneshots/pop_1.wav'),
        get('oneshots/pop_2.wav'),
      ]);
      // every loop to the same loudness (idle and off-throttle quieter), seams cross-faded, one-shots kept below clipping
      const scale = (b, k) => { for (let ch = 0; ch < b.numberOfChannels; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] *= k; } };
      const stat = (b) => { const d = b.getChannelData(0); let e = 0, pk = 0; for (let i = 0; i < d.length; i++) { e += d[i] * d[i]; pk = Math.max(pk, Math.abs(d[i])); } return { rms: Math.sqrt(e / d.length) || 1e-6, pk: pk || 1e-6 }; };
      const loop = (b, db) => { const n = Math.floor(b.sampleRate * .03); for (let ch = 0; ch < b.numberOfChannels; ch++) { const d = b.getChannelData(ch), L = d.length - n; for (let i = 0; i < n; i++) { const w = i / n; d[i] = d[i] * Math.sin(w * 1.5708) + d[L + i] * Math.cos(w * 1.5708); } } const x = stat(b); scale(b, Math.min(10 ** (db / 20) / x.rms, .9 / x.pk)); b.loopLen = (b.length - n) / b.sampleRate; };
      if (idleBuf) loop(idleBuf, -19);
      for (const x of onLoops) loop(x.buf, -15);
      for (const x of offLoops) loop(x.buf, -19);
      for (const b of [ign, launch, s1, s2, s3, downBlip, p1, p2]) if (b) scale(b, .6 / stat(b).pk);
      const pops = [p1, p2].filter(Boolean);
      const pack = (idleBuf || onLoops.length || offLoops.length) ? {
        v2: true,
        idle: idleBuf ? { buf: idleBuf, rpm: idleMeta?.rpm || 900 } : null,
        onLoops,
        offLoops,
        idleRpm: idleMeta?.rpm || 900,
        redlineRpm: Math.max(7200, ...onLoops.map(x => x.rpm + 800)),
        ign, shut, launch,
        upshifts: [s1, s2, s3],
        downBlip,
        pops,
      } : null;
      this.packs.set(carId, pack);
      return pack;
    }
    // Legacy pack format fallback
    const [idle, low, mid, high, decelLoop, ign, launch, s12, s23, s34, downBlip, pops, shut] = await Promise.all([
      get('loops/engine_idle_loop.wav'),
      get('loops/engine_rpm_low_loop.wav'),
      get('loops/engine_rpm_mid_loop.wav'),
      get('loops/engine_rpm_high_loop.wav'),
      get('loops/engine_decel_loop.wav'),
      get('oneshots/engine_start.wav'),
      get('oneshots/engine_launch.wav'),
      get('oneshots/gear_shift_1_to_2.wav'),
      get('oneshots/gear_shift_2_to_3.wav'),
      get('oneshots/gear_shift_3_to_4.wav'),
      get('oneshots/downshift_blip.wav'),
      get('oneshots/15_crackle_pops.wav'),
      get('oneshots/engine_stop.wav'),
    ]);
    const pack = (idle || low || mid || high) ? { loops: [idle, low, mid, high], decelLoop, ign, launch, upshifts: [s12, s23, s34], downBlip, pops, shut } : null;
    this.packs.set(carId, pack);
    return pack;
  }
  async playOne(buf, gain = 1.6) {
    if (!buf || !this.c) return;
    const s = this.c.createBufferSource(), g = this.c.createGain();
    s.buffer = buf; g.gain.value = gain;
    s.connect(g); g.connect(this.lim || this.out);
    s.start(0);
    return s;
  }
  async playStart(carId) {
    const pk = this.packs?.get(carId) || await this.loadPack(carId);
    if (pk?.ign) {
      this.startEnd = this.c.currentTime + Math.min(2.2, Math.max(0.4, pk.ign.duration * 0.85));
      this.startSrc = await this.playOne(pk.ign, 1.85);
      return true;
    }
    const b = await this.loadStart(carId);
    if (!b || !this.c) return false;
    const s = this.c.createBufferSource(), g = this.c.createGain();
    s.buffer = b; g.gain.value = 1.65;
    s.connect(g); g.connect(this.out);
    s.start(0);
    this.startEnd = this.c.currentTime + Math.min(2.2, Math.max(0.5, b.duration * 0.45));
    this.startSrc = s;
    return true;
  }
  async playStop(carId) {
    const pk = this.packs?.get(carId);
    if (pk?.shut) await this.playOne(pk.shut, 1.5);
  }
  // builds the loops one at a time between frames, so nothing stutters
  async use(spec, rivals = [], own = false) {
    this.stop(); const id = this.id = Symbol(), E = spec.engine, c = this.c, f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.value = 2000; f.Q.value = .4; g.gain.value = 0; f.connect(g); if (!this.lim) { const l = this.lim = c.createDynamicsCompressor(); l.threshold.value = -6; l.knee.value = 4; l.ratio.value = 12; l.attack.value = .003; l.release.value = .12; l.connect(this.out); } g.connect(this.lim); const V = { E, f, g, b: [], kind: E.kind, raw: null, pack: null, id: spec.id }; const rest = () => new Promise(r => setTimeout(r, 4));
    const pk = !own && spec.ext ? await this.loadPack(spec.id) : null;
    if (this.id !== id) return;
    if (pk?.v2) {
      const mk = (it) => { const s = this.src(it.buf, f); s.s.loopEnd = it.buf.loopLen || it.buf.duration; s.rpm = it.rpm; return s; };
      V.packV2 = true;
      V.idle = pk.idle ? mk(pk.idle) : null;
      V.on = pk.onLoops.map(mk);
      V.off = pk.offLoops.map(mk);
      if (V.idle) V.idle.g.gain.value = 1;
      this.v = V;
    } else if (pk) {
      V.pack = pk.loops.map((buf, i) => { if (!buf) return null; const s = this.src(buf, f); s.g.gain.value = i === 0 ? 1 : 0; return s; });
      V.decel = pk.decelLoop ? this.src(pk.decelLoop, f) : null;
      if (V.decel) V.decel.g.gain.value = 0;
      this.v = V;
    } else if (!own) {
      const smp = spec.ext ? await this.loadSample(spec.id) : null;
      if (this.id !== id) return;
      if (smp) { this.loadStart(spec.id); const s = this.src(smp, f); s.g.gain.value = 1; V.raw = s; this.v = V; }
      else { for (const k of [2, 1, 3, 0, 4, 5]) for (const l of [1, 0]) { await rest(); if (this.id !== id) return; const rpm = BANDS[k] * E.red, s = this.src(this.buf(E.kind, rpm, l), f); s.rpm = rpm; (V.b[k] ||= [])[l] = s; this.v = V; } }
    }
    for (const r of rivals) { await rest(); if (this.id !== id) return; const e = r.spec.engine, p = c.createStereoPanner(), q = c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = 1500; q.connect(p); p.connect(this.out); let buf = null, baseRpm = .58 * e.red, isMcq = false; if (r.spec.id === 'mcqueen') { const mp = await this.loadPack('mcqueen'); const mid = mp?.onLoops?.find(x => x.rpm >= 4000) || mp?.onLoops?.[0]; if (mid) { buf = mid.buf; baseRpm = mid.rpm; isMcq = true; } } const s = this.src(buf || this.buf(e.kind, baseRpm, 1), q); this.rv.push({ r, e, p, q, s, rpm: baseRpm, revS: .2, isMcq }); }
  }
  stop() { this.id = null; this.stopPops(); this.arm = false; this._lastGear = undefined; this._shiftCut = 0; this._rpmS = 0; this._loadS = 0; const t = this.c.currentTime + .15; for (const x of [...(this.v?.b.flat() || []), ...(this.v?.raw ? [this.v.raw] : []), ...(this.v?.pack ? this.v.pack.filter(Boolean) : []), ...(this.v?.decel ? [this.v.decel] : []), ...(this.v?.idle ? [this.v.idle] : []), ...(this.v?.on || []), ...(this.v?.off || []), ...this.rv.map(q => q.s)]) { x.g.gain.setTargetAtTime(0, this.c.currentTime, .03); x.s.stop(t + .1); } this.v = null; this.rv = []; }
  popBufs() {
    if (this._popBufs) return this._popBufs;
    const c = this.c, sr = c.sampleRate;
    const mk = (dur, fc, decay) => {
      const n = Math.round(dur * sr), b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
      let lp = 0, hp = 0, px = 0;
      const k = 1 - Math.exp(-6.2832 * fc / sr), hk = Math.exp(-6.2832 * 180 / sr);
      for (let i = 0; i < n; i++) {
        const u = i / n;
        const env = (u < .03 ? u / .03 : Math.exp(-(u - .03) * decay));
        const raw = (Math.random() * 2 - 1) * env;
        lp += (raw - lp) * k;
        hp = hk * (hp + lp - px); px = lp;
        d[i] = Math.tanh(hp * 2.8) * .85;
      }
      return b;
    };
    this._popBufs = [mk(.075, 1100, 14), mk(.095, 780, 11), mk(.06, 1550, 16)];
    return this._popBufs;
  }
  burst(bufs, gain = .78, delay = 0) {
    this.stopPops();
    if (!bufs?.length) return;
    const c = this.c;
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = bufs[Math.floor(Math.random() * bufs.length)];
    s.playbackRate.value = 1; // keep exact original sound
    g.gain.value = gain;
    s.connect(g).connect(this.out);
    s.start(c.currentTime + delay);
    this.pl = [s];
  }
  stopPops() {
    for (const s of this.pl || []) { try { s.stop(); } catch {} }
    this.pl = [];
  }
  hush() { const t = this.c.currentTime; this.v?.g.gain.setTargetAtTime(0, t, .06); for (const q of this.rv) q.s.g.gain.setTargetAtTime(0, t, .06); }
  hushMine() { const t = this.c.currentTime; this.v?.g.gain.setTargetAtTime(0, t, .06); }
  run(car, dt, near = 1) {
    const V = this.v, t = this.c.currentTime; if (!V) return; if (car.engOff) { V.g.gain.setTargetAtTime(0, t, .04); return; } const E = V.E, T = TYPES[V.kind], rev = Math.max(.05, car.rev), rpm = rev * E.red; this.on += ((car.load || 0) - this.on) * Math.min(1, dt * 14); const on = this.on;
    if (V.packV2) {
      const pk = this.packs?.get(V.id);
      const starting = this.startEnd && t < this.startEnd;
      const cut = this._shiftCut && t < this._shiftCut ? .32 : 1;
      const sp = Math.abs(car.speed || 0), thr = car.in?.throttle || 0;
      const idleRev = E.idle || .15;
      const targetRpm = rev <= idleRev
        ? Math.max(750, pk.idleRpm * (rev / idleRev))
        : pk.idleRpm + Math.min(1, (rev - idleRev) / (1 - idleRev)) * (pk.redlineRpm - pk.idleRpm);
      // Forza-style RPM inertia: fast climb, smoother decay so quick taps/shifts never clash
      if (!this._rpmS) this._rpmS = targetRpm;
      const rRate = targetRpm > this._rpmS ? 14 : 7.5;
      this._rpmS += (targetRpm - this._rpmS) * Math.min(1, dt * rRate);
      const realRpm = this._rpmS;
      // Smooth load/throttle hysteresis (fast attack, softer lift-off release)
      const targetLoad = Math.min(1, Math.max(0, on * 0.85 + thr * 0.25));
      const lRate = targetLoad > (this._loadS || 0) ? 14 : 6.5;
      this._loadS = (this._loadS || 0) + (targetLoad - (this._loadS || 0)) * Math.min(1, dt * lRate);
      const load = this._loadS;
      // Smooth equal-power handoff from stationary idle loop to moving loops
      const moveStart = pk.idleRpm + 250, moveFull = (V.on[0]?.rpm || 1800) * 0.92;
      const mv = Math.min(1, Math.max(0, (realRpm - moveStart) / Math.max(100, moveFull - moveStart)));
      const idleW = Math.cos(mv * 1.5708), moveW = Math.sin(mv * 1.5708);
      const onW = Math.sqrt(load) * moveW, offW = Math.sqrt(1 - load) * moveW;
      const duck = starting ? 0.22 : cut;
      const blendBank = (bank, weight) => {
        if (!bank.length) return;
        let i = 0;
        while (i < bank.length - 2 && realRpm > bank[i + 1].rpm) i++;
        const aR = bank[i].rpm, bR = bank[i + 1]?.rpm ?? aR;
        const w = bR > aR ? Math.min(1, Math.max(0, ((realRpm - aR) / (bR - aR) - .3) / .4)) : 0;
        bank.forEach((s, k) => {
          const g = (k === i ? Math.cos(w * 1.5708) : k === i + 1 ? Math.sin(w * 1.5708) : 0) * weight * duck;
          s.g.gain.setTargetAtTime(g, t, .045);
          if (g > 0.004) s.s.playbackRate.setTargetAtTime(Math.min(1.48, Math.max(0.55, realRpm / s.rpm)), t, .03);
        });
      };
      if (V.idle) {
        V.idle.g.gain.setTargetAtTime(idleW * duck, t, .05);
        V.idle.s.playbackRate.setTargetAtTime(Math.min(1.28, Math.max(0.80, realRpm / V.idle.rpm)), t, .035);
      }
      blendBank(V.on, onW);
      blendBank(V.off, offW);
      // Forza-style overrun: pops only kick in a beat after lifting off from high RPM at speed (no gearshift pop/knock)
      const cd = (k, wait) => { const last = this[k] || 0; if (t > last) { this[k] = t + wait; return true; } return false; };
      const pops = pk?.pops || [];
      this._armHold = thr > .6 && rev > .55 ? (this._armHold || 0) + dt : thr > .3 ? (this._armHold || 0) : 0;
      if (thr > .3) this.stopPops();
      if (pk && !starting) {
        const gNow = car.gear | 0;
        if (this._lastGear !== undefined && gNow !== this._lastGear) {
          if (gNow > this._lastGear && cd('_cdSh', .32)) this._shiftCut = t + .08;
        }
        this._lastGear = gNow;
        if (pops.length && this._armHold > .35 && thr < .12) {
          this._armHold = 0;
          if (rev > .60 && sp > 2.5 && cd('_cdPop', 1.1) && Math.random() < .8) {
            const delay = .12 + Math.random() * .12; // hot-exhaust overrun beat after lift-off
            const pick = rev > .78 && pops[1] ? pops[1] : pops[0]; // big burble at high RPM, crisp pop mid-high
            this.burst([pick], .72 + Math.random() * .16, delay);
          }
        }
      }
      this.prevSp = sp;
      this.was = Math.max(this.was * (1 - dt * 3), on);
      V.f.frequency.setTargetAtTime(6500 + 11500 * load, t, .04);
      V.g.gain.setTargetAtTime(near * (.55 + .3 * rev + .35 * load) * (car.boosting ? 1.2 : 1), t, .03);
      return;
    }
    if (V.pack) {
      const pk = this.packs?.get(V.id);
      const starting = this.startEnd && t < this.startEnd;
      const sp = Math.abs(car.speed || 0), thr = car.in?.throttle || 0;
      const coast = !starting && thr < .15 && sp > 2.2 && V.decel;
      const pts = [.14, .36, .62, .90];
      let i = 0; while (i < pts.length - 2 && rev > pts[i + 1]) i++;
      const w = Math.min(1, Math.max(0, (rev - pts[i]) / (pts[i + 1] - pts[i])));
      V.pack.forEach((s, k) => {
        if (!s) return;
        const a = k === i ? Math.cos(w * 1.5708) : k === i + 1 ? Math.sin(w * 1.5708) : 0;
        const rate = Math.min(1.18, Math.max(.86, .92 + (rev / pts[k] - 1) * .24));
        const gTarget = starting ? a * .25 : coast ? a * .18 : a;
        s.g.gain.setTargetAtTime(gTarget, t, .04);
        if (a > 0.01) s.s.playbackRate.setTargetAtTime(rate, t, .03);
      });
      if (V.decel) {
        V.decel.g.gain.setTargetAtTime(coast ? 1.0 : 0, t, .06);
        V.decel.s.playbackRate.setTargetAtTime(Math.min(1.22, Math.max(.78, .85 + rev * .35)), t, .04);
      }
      // --- exact gear-based oneshots ---
      const cd = (k, wait) => { const last = this[k] || 0; if (t > last) { this[k] = t + wait; return true; } return false; };
      if (pk && !starting) {
        // hard launch from standstill
        if (thr > .5 && (this.prevSp || 0) < 1.0 && sp >= .35 && pk.launch && cd('_cdLaunch', 2.2)) this.playOne(pk.launch, 1.55);
        // exact auto gear upshift / downshift detection
        const gNow = car.gear | 0;
        if (this._lastGear !== undefined && gNow !== this._lastGear) {
          if (gNow > this._lastGear && cd('_cdSh', .35)) {
            const clip = pk.upshifts[Math.min(pk.upshifts.length - 1, Math.max(0, this._lastGear))];
            if (clip) this.playOne(clip, 1.6);
          } else if (gNow < this._lastGear && sp > 2.0 && pk.downBlip && cd('_cdDn', .45)) {
            this.playOne(pk.downBlip, 1.5);
          }
        }
        this._lastGear = gNow;
      }
      // lift-off exhaust crackle & pops (real 15_crackle_pops.wav from mcqueen_sounds.zip)
      if (pk?.pops && !starting && this.was > .55 && on < .30 && rev > .45 && cd('_cdPop', 1.5)) {
        this.playOne(pk.pops, 1.55);
      }
      this.prevSp = sp;
      this.was = Math.max(this.was * (1 - dt * 3), on);
      V.f.frequency.setTargetAtTime(18000, t, .04);
      V.g.gain.setTargetAtTime(near * (1.05 + .5 * rev + .45 * on) * (car.boosting ? 1.2 : 1), t, .03);
      return;
    }
    if (V.raw) {
      const starting = this.startEnd && t < this.startEnd;
      const rate = Math.min(2.2, Math.max(.65, .70 + rev * 1.15));
      V.raw.s.playbackRate.setTargetAtTime(rate, t, .02);
      V.raw.g.gain.setTargetAtTime(starting ? .55 : 1.15, t, .05);
      V.f.frequency.setTargetAtTime(18000, t, .04);
      V.g.gain.setTargetAtTime(near * (1.05 + .65 * rev + .55 * on) * (car.boosting ? 1.25 : 1), t, .02);
      return;
    }
    else { let i = 0; while (i < BANDS.length - 2 && rev > BANDS[i + 1]) i++; const w = Math.min(1, Math.max(0, (rev - BANDS[i]) / (BANDS[i + 1] - BANDS[i]))); V.b.forEach((p, k) => { const a = k === i ? Math.cos(w * 1.5708) : k === i + 1 ? Math.sin(w * 1.5708) : 0; for (const l of [0, 1]) { const s = p[l]; if (!s) continue; s.g.gain.setTargetAtTime(a * (l ? Math.sqrt(on) : Math.sqrt(1 - on)), t, .018); if (a > 0) s.s.playbackRate.setTargetAtTime(Math.min(3, Math.max(.2, rpm / s.rpm)), t, .014); } }); }
    V.f.frequency.setTargetAtTime((V.kind === 'ev' ? 2200 : 900) + 6200 * on * rev + 1800 * rev + (car.boosting ? 1500 : 0), t, .04); V.g.gain.setTargetAtTime(T.gain * near * (.085 + .150 * rev + .165 * on * (.4 + .6 * rev)) * (car.boosting ? 1.2 : 1), t, .03);
    if (T.pops && this.was > .7 && on < .45 && rev > .55 && t > (this.pt || 0)) { this.pt = t + .8; const n = Math.round(T.pops * (1 + Math.random() * 4)); let a = t + .05; for (let k = 0; k < n; k++) { a += .035 + Math.random() * .11; this.pop?.(a, .05 + Math.random() * .07); } } this.was = Math.max(this.was * (1 - dt * 3), on);
  }
  others(me, dt) { const t = this.c.currentTime; for (const q of this.rv) { const v = q.r, d = [v.p[0] - me.p[0], v.p[2] - me.p[2]], D = Math.hypot(...d) || 1, s = (-d[0] * me.fw[2] + d[1] * me.fw[0]) / D, cl = ((v.v[0] - me.v[0]) * d[0] + (v.v[2] - me.v[2]) * d[1]) / D; q.revS += (Math.max(.15, v.rev || .15) - q.revS) * Math.min(1, dt * 8); const rate = q.isMcq ? Math.min(1.45, Math.max(.55, (900 + (q.revS - .15) * 7800) / q.rpm)) : Math.max(.35, q.revS * q.e.red / q.rpm); q.p.pan.setTargetAtTime(Math.max(-.85, Math.min(.85, s * Math.min(1, D / 1.5))), t, .08); q.s.g.gain.setTargetAtTime((q.e.ev ? .18 : q.isMcq ? .55 : .40) / (1 + D * D * .025) * (D > 38 ? 0 : 1), t, .08); q.s.s.playbackRate.setTargetAtTime(rate * Math.max(.85, Math.min(1.15, 1 - cl * .005)), t, .08); q.q.frequency.setTargetAtTime((q.isMcq ? 1800 : 1100) + 4800 / (1 + D * .16), t, .1); } }
}

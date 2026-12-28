// Things that move or glint on the floor: glass marbles, loose wooden blocks, dominoes, balls, soft contact shadows.
import * as THREE from 'three';
import * as G from './glsl.js';
const V3 = THREE.Vector3, M4 = THREE.Matrix4;

export const MARBLES = [ // metres: x east, y north
  [3.10, .90], [.86, .42], [1.92, 4.18], [1.10, 2.02], [5.22, .32], [5.92, 3.02], [8.42, .60], [9.82, .72], [9.40, 4.12], [.34, 5.22], [5.06, 5.70], [9.72, 5.62], [7.78, 8.30], [9.60, 6.86], [6.95, 7.72], [6.55, 6.40], [4.44, 8.02], [1.86, 8.62], [.62, 9.46], [5.0, 6.24], [10.52, 7.52], [13.90, .46], [10.52, .52], [13.34, 7.72],
];
const TINT = ['#2f7dd8', '#d8542f', '#3aa35c', '#e2b23a', '#8a4fc0', '#d23b5e'];

const SPH_VS = `in vec3 position;uniform mat4 projectionMatrix,viewMatrix,modelMatrix;out vec3 vW,vL;void main(){vL=position;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const MAR_FS = G.COMMON + G.LIGHT + `
in vec3 vW,vL;uniform vec3 uCam,uC,uTint,uSun,uSunE;uniform float uR;uniform samplerCube tEnv;uniform mat3 uRot;layout(location=0) out vec4 o;
void main(){vec3 I=normalize(vW-uCam),N=normalize(vW-uC);float nv=max(-dot(I,N),.01);float F=.04+.96*p5(1.-nv);vec3 R=reflect(I,N);
 float s=statSh(uC+uSun*uR*1.1,vec3(0,1,0));s*=dynSh(uC+uSun*uR*1.2,vec3(0,1,0),.3);
 vec3 T=refract(I,N,.66);float L=2.*uR*max(-dot(T,N),0.);vec3 p=(vW-uC)/uR;vec3 c=vec3(0.);float a=0.;
 for(int i=0;i<18;i++){float t=(float(i)+.5)/18.*L/uR;vec3 q=uRot*(p+T*t);float an=atan(q.z,q.x)+q.y*2.4;float r=length(q.xz);float bl=abs(fract(an*.4774648)-.5)*2.;float d=smoothstep(.20,.05,bl)*smoothstep(.62,.40,r)*smoothstep(.85,.55,abs(q.y));vec3 k=mix(uTint,vec3(.92,.90,.84),smoothstep(.15,.45,r)*.55);float w=d*.55*(1.-a);c+=k*w;a+=w;}
 vec3 E=shE(shc(uC),normalize(N+vec3(0,.6,0)));c*=E*1.5+uSunE*s*.16;
 vec3 P2=vW+T*L,N2=normalize(uC-P2);vec3 T2=refract(T,N2,1.5);if(dot(T2,T2)<.1)T2=reflect(T,N2);vec3 b=textureLod(tEnv,T2,.6).rgb*vec3(.93,.98,.96);
 // the far side of the ball sees the floor it stands on
 if(P2.y<uR*.9&&T2.y<.0)b=mix(b,E*vec3(.16,.09,.05)*2.+uSunE*s*vec3(.12,.07,.04),.5);
 vec3 col=mix(b,c,a);col=col*(1.-F)+textureLod(tEnv,R,.3).rgb*F;
 vec3 H=normalize(uSun-I);col+=uSunE*s*min(pow(max(dot(N,H),0.),2400.)*420.,40.)*(.04+.96*p5(1.-dot(H,uSun)));
 float cu=pow(max(dot(normalize(P2-uC),-uSun),0.),40.);col+=uSunE*s*cu*.35*mix(vec3(1.),uTint,.5);
 #ifdef LITE
 o=vec4(min(col*uExp,vec3(80.)),1.);
 #else
 o=vec4(pack(col*uExp),1.);
 #endif
}`;
export const BOX_VS = `in vec3 position,normal;in vec4 iP,iQ;in vec4 iS;in vec4 iC;uniform mat4 projectionMatrix,viewMatrix;out vec3 vW,vN,vL;out vec4 vC;
vec3 rq(vec4 q,vec3 v){vec3 t=2.*cross(q.xyz,v);return v+q.w*t+cross(q.xyz,t);}
void main(){vec3 l=iS.w>.5?position*iS.x:sign(position)*iS.xyz+(position-sign(position))*.022;vL=l;vC=iC;vN=rq(iQ,normal);vW=iP.xyz+rq(iQ,l);gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`;
export const BOX_FS = G.COMMON + G.LIGHT + `
in vec3 vW,vN,vL;in vec4 vC;uniform vec3 uCam,uSun,uSunE;layout(location=0) out vec4 o;
void main(){vec3 V=normalize(uCam-vW),N=normalize(vN);float g=fbm2(vec2(vL.x*7.+vC.w*13.,(vL.y+vL.z*.6)*70.));vec3 al=vC.rgb;float wood=step(.5,fract(vC.w));al=mix(al*(.92+.16*g),al*(.70+.55*g),wood);float ro=mix(.34,.55,wood);
 float gr=sat(vW.y*9.);float ao=mix(.42,1.,sat(gr+max(N.y,0.)));vec3 pc=shc(vW);vec3 E=shE(pc,N)*ao;float nl=max(dot(N,uSun),0.),s=0.;if(nl>0.){s=statSh(vW,N);if(s>0.)s*=dynSh(vW,N,igt(gl_FragCoord.xy));}
 vec3 c=al*(E+uSunE*nl/PI*s);
 #ifndef LITE
 float nv=max(dot(N,V),.02);vec2 ab=envBRDF(ro,nv);vec3 R=reflect(-V,N);c+=shE(pc,R)*(.04*ab.x+ab.y)*ao;if(s>0.){vec3 H=normalize(V+uSun);c+=uSunE*(.04+.96*p5(1.-dot(V,H)))*min(ggx(max(dot(N,H),0.),nv,nl,ro*ro),20.)*nl*s;}
 o=vec4(pack(c*uExp),1.);
 #else
 o=vec4(min(c*uExp,vec3(80.)),1.);
 #endif
}`;
const BLOB_VS = `in vec3 position;in vec4 iP,iQ;in vec4 iS;uniform mat4 projectionMatrix,viewMatrix;out vec2 vU;out vec4 vS;
vec3 rq(vec4 q,vec3 v){vec3 t=2.*cross(q.xyz,v);return v+q.w*t+cross(q.xyz,t);}
void main(){vS=iS;vec3 l=vec3(position.x*(iS.x+iS.z*3.),0.,position.z*(iS.y+iS.z*3.));vU=l.xz;vec4 v=viewMatrix*vec4(iP.xyz+rq(iQ,l)+vec3(0.,.0035,0.),1.);gl_Position=projectionMatrix*v;gl_Position.z-=.00002*gl_Position.w;}`;
const BLOB_FS = `precision highp float;in vec2 vU;in vec4 vS;layout(location=0) out vec4 o;void main(){vec2 e=abs(vU)-vS.xy;float d=length(max(e,0.))+min(max(e.x,e.y),0.);float k=smoothstep(vS.z*1.2,-vS.z*1.2,d);float w=exp(-max(d,0.)/(vS.z*1.6))*.35;float a=1.-(1.-vS.w*k)*(1.-w*vS.w);o=vec4(vec3(1.-a),1.);}`;

export function rounded() { // unit cube with a small bevel; the shader keeps the bevel one size whatever the block
  const g = new THREE.BoxGeometry(2, 2, 2, 4, 4, 4), P = g.attributes.position, N = g.attributes.normal; const s = [-1, -.999, 0, .999, 1]; const v = new V3(), c = new V3();
  for (let i = 0; i < P.count; i++) { v.set(...[0, 1, 2].map(k => { const a = Math.round((P.getComponent(i, k) + 1) * 2); return s[a]; })); const nf = new V3().fromBufferAttribute(N, i); c.set(...['x', 'y', 'z'].map(k => Math.abs(v[k]) > .9 ? Math.sign(v[k]) : 0)); const off = new V3(); let n = 0; for (const k of ['x', 'y', 'z']) if (Math.abs(v[k]) >= .9995) { off[k] = Math.sign(v[k]); n++; } const d = off.lengthSq() ? off.clone().normalize() : nf; const q = new V3(); for (const k of ['x', 'y', 'z']) q[k] = c[k] === 0 ? 0 : c[k] - c[k] + c[k]; const p = q.clone().sub(c).add(c); for (const k of ['x', 'y', 'z']) if (c[k] !== 0) p[k] = c[k] * (1 - 1) + c[k] + (off[k] ? d[k] - c[k] : -c[k]) * 1; P.setXYZ(i, p.x || 0, p.y || 0, p.z || 0); N.setXYZ(i, d.x, d.y, d.z); } return g;
}

export class Toys {
  constructor(eng) {
    const e = this.e = eng; this.w = null; const U = e.U; this.max = 96;
    // loose blocks
    const bx = this._inst(rounded(), 96), bm = (d, o) => e.mat(BOX_VS, d + BOX_FS, { ...U }, o); this.box = this._mesh(bx, bm('', {}), bm('#define LITE\n', { side: THREE.BackSide }), e.mat(BOX_VS, G.DEPTH_FS, { ...U }, { colorWrite: false, side: THREE.DoubleSide }));
    const sp = this._inst(new THREE.IcosahedronGeometry(1, 5), 6); this.sph = this._mesh(sp, bm('', {}), bm('#define LITE\n', { side: THREE.BackSide }), e.mat(BOX_VS, G.DEPTH_FS, { ...U }, { colorWrite: false, side: THREE.DoubleSide }));
    // contact shadows
    const q = new THREE.PlaneGeometry(2, 2); q.rotateX(-Math.PI / 2); this.blobG = this._inst(q, 160); this.blob = new THREE.Mesh(this.blobG, e.mat(BLOB_VS, BLOB_FS, { ...U }, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })); this.blob.frustumCulled = false; this.blob.renderOrder = -1; this.blob.layers.set(2); e.sDyn.add(this.blob); this.nb = 0;
    this.marbles = [];
    e.dyn.push(this);
  }
  // the house has arrived: stand the blocks up and drop the marbles on floor and rug
  attach(world) {
    this.w = world; const e = this.e, U = e.U;
    const sg = new THREE.IcosahedronGeometry(1, 5); this.marbles = MARBLES.map(([x, y], i) => { const r = .115, p = new V3(x * 10, r + this.lift(x, y), -y * 10), rot = new THREE.Matrix3().setFromMatrix4(new M4().makeRotationFromEuler(new THREE.Euler(i * 1.7, i * 2.3, i))); const c = new THREE.Color(TINT[i % 6]); const u = { ...U, uC: { value: p }, uR: { value: r }, uTint: { value: new V3(c.r, c.g, c.b) }, uRot: { value: rot }, tEnv: e.rooms[e.roomAt(p)].env }; const m = new THREE.Mesh(sg, null); m.layers.set(1); m.position.copy(p); m.scale.setScalar(r); m.updateMatrixWorld(); e.sDyn.add(m); return { p, r, m, got: false, main: e.mat(SPH_VS, MAR_FS, u), mirror: e.mat(SPH_VS, '#define LITE\n' + MAR_FS, u, { side: THREE.BackSide }), depth: e.mat(SPH_VS, G.DEPTH_FS, u, { colorWrite: false }) }; });
    this.setup();
  }
  lift(x, y) { if (!this.w) return 0; for (const r of this.w.rugs) { const a = r.rz * Math.PI / 180, dx = x - r.c[0], dy = y - r.c[1], u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a); if (Math.abs(u) < r.w / 2 && Math.abs(v) < r.l / 2) return r.h * 10; } return 0; }
  _inst(g, n) { const i = new THREE.InstancedBufferGeometry(); i.index = g.index; for (const k in g.attributes) i.setAttribute(k, g.attributes[k]); for (const k of ['iP', 'iQ', 'iS', 'iC']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); i.setAttribute(k, a); } i.instanceCount = 0; return i; }
  _mesh(g, main, mirror, depth) { const m = new THREE.Mesh(g, main); m.frustumCulled = false; m.layers.set(1); this.e.sDyn.add(m); return { g, m, main, mirror, depth, list: [] }; }
  addBlock(p, yaw, half, col, wood = 0, mass = .05) { const q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, o = this.w.prop('box', p, q, half, mass), c = new THREE.Color(col); this._add(this.box, o, [...half, 0], [c.r, c.g, c.b, this.box.list.length + (wood ? .7 : .1)]); return o; }
  addBall(p, r, col, mass = .12) { const o = this.w.prop('ball', p, { x: 0, y: 0, z: 0, w: 1 }, [r, r, r], mass), c = new THREE.Color(col); this._add(this.sph, o, [r, r, r, 1], [c.r, c.g, c.b, .1]); return o; }
  _add(S, o, s, c) { const i = S.list.length; S.list.push(o); S.g.instanceCount = i + 1; S.g.attributes.iS.setXYZW(i, ...s); S.g.attributes.iC.setXYZW(i, ...c); S.g.attributes.iS.needsUpdate = S.g.attributes.iC.needsUpdate = true; this._put(S, i, o.p, o.q); }
  _put(S, i, p, q) { S.g.attributes.iP.setXYZW(i, p[0], p[1], p[2], 0); S.g.attributes.iQ.setXYZW(i, q.x, q.y, q.z, q.w); S.g.attributes.iP.needsUpdate = S.g.attributes.iQ.needsUpdate = true; }
  setup() { // dominoes in the kitchen window, a pyramid on the library rug, a wall by the front door, two balls
    const pal = ['#c8452e', '#e3a92f', '#2f6d8f', '#4c8a4a', '#e9dfc9', '#d9722c']; let k = 0;
    for (let i = 0; i < 26; i++) { const t = i / 25, a = Math.PI * 1.1 * t, x = 107.2 + 5.2 * t + Math.sin(a * 2) * .7, z = -9.4 - Math.sin(a) * 1.7, x2 = 107.2 + 5.2 * (t + .01) + Math.sin(a * 2.02 + .02) * .7, z2 = -9.4 - Math.sin(Math.PI * 1.1 * (t + .01)) * 1.7; this.addBlock([x, .20, z], Math.atan2(-(z2 - z), x2 - x), [.035, .20, .10], pal[k++ % 6], 0, .03); }
    const wood = ['#b98a55', '#c79a63', '#a97a48']; for (let r = 0; r < 4; r++) for (let i = 0; i < 4 - r; i++) this.addBlock([26.4 + (i - (3 - r) / 2) * .52, .085 + .2 + r * .402, -72.6], .02 * (i - r), [.2, .2, .2], (r + i) % 3 ? wood[(r * 2 + i) % 3] : pal[(r + i) % 6], (r + i) % 3 ? 1 : 0, .07);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) this.addBlock([79.2 + (i + (r % 2) * .5) * .62, .13 + r * .262, -80.6], 0, [.3, .13, .15], pal[(r * 3 + i) % 6], 0, .07);
    this.addBall([93.0, .34, -13.4], .34, '#d9472f', .16); this.addBall([13.5, .27, -53.2], .27, '#e8e2d2', .10);
  }
  show(on) { this.here = on; this.box.m.visible = this.sph.m.visible = on; if (!on) for (const m of this.marbles) m.m.visible = false; else for (const m of this.marbles) m.m.visible = !m.got; }
  reset() { if (!this.w) return; for (const p of this.w.props) this.w.home(p); for (const m of this.marbles) { m.got = false; m.m.visible = true; } }
  collect(p) { for (const m of this.marbles) if (!m.got) { const dx = m.p.x - p[0], dz = m.p.z - p[2], dy = m.p.y - p[1] - .1; if (dx * dx + dz * dz < .19 && dy * dy < .16) { m.got = true; m.m.visible = false; return m; } } return null; }
  blobs(list) { const A = this.blobG.attributes; let n = 0; for (const b of list) { if (n >= 158) break; A.iP.setXYZW(n, b.p[0], b.p[1], b.p[2], 0); A.iQ.setXYZW(n, b.q.x, b.q.y, b.q.z, b.q.w); A.iS.setXYZW(n, b.a, b.b, b.s, b.k); n++; } this.blobG.instanceCount = n; for (const k of ['iP', 'iQ', 'iS']) A[k].needsUpdate = true; }
  sync(a, cam) { // interpolate loose toys and lay down their contact shadows
    const L = this.L ||= []; L.length = 0; for (const S of [this.box, this.sph]) S.list.forEach((o, i) => { const p = o.p.map((v, k) => o.p1[k] + (v - o.p1[k]) * a); if (!o.still || o.dirty !== false) { this._put(S, i, p, o.q); o.dirty = !o.still; } const g = this.lift(p[0] / 10, -p[2] / 10), bot = p[1] - (o.kind === 'ball' ? o.half[0] : 0); const up = 1 - 2 * (o.q.x * o.q.x + o.q.z * o.q.z); if (o.kind === 'ball') L.push({ p: [p[0], g, p[2]], q: { x: 0, y: 0, z: 0, w: 1 }, a: .02, b: .02, s: o.half[0] * .5, k: .9 * Math.max(0, 1 - (bot - g) * 3) }); else { const lying = Math.abs(up) < .7, h = lying ? Math.min(o.half[0], o.half[2]) : o.half[1], gap = p[1] - h - g; if (gap < .3) { const yaw = Math.atan2(2 * (o.q.w * o.q.y + o.q.x * o.q.z), 1 - 2 * (o.q.y * o.q.y + o.q.x * o.q.x)); L.push({ p: [p[0], g, p[2]], q: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, a: lying ? Math.max(o.half[1], o.half[0]) * .9 : o.half[0], b: lying ? o.half[2] : o.half[2], s: .05 + gap * .3, k: .8 * Math.max(0, 1 - gap * 3.2) }); } } });
    for (const m of this.marbles) if (!m.got) { const dx = m.p.x - cam.x, dz = m.p.z - cam.z; m.m.visible = dx * dx + dz * dz < 3600; if (m.m.visible) L.push({ p: [m.p.x, m.p.y - m.r, m.p.z], q: { x: 0, y: 0, z: 0, w: 1 }, a: .005, b: .005, s: .075, k: .8 }); } return L;
  }
  mode(k) { this.box.m.material = this.box[k]; this.sph.m.material = this.sph[k]; this.blob.visible = k === 'main'; for (const m of this.marbles) m.m.material = m[k]; }
}

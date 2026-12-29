import * as THREE from 'three';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.js';
import * as G from './glsl.js';
import { unpackBytes } from './engine.js';
const V3 = THREE.Vector3;
const lin = (h) => new THREE.Color(h).convertSRGBToLinear().toArray ? new V3(...new THREE.Color(h).toArray()) : null; // three colours from hex are linear already

// Engine sound presets matching js/motor.js (used when manifest.json specifies "engine": "<preset>")
export const ENGINES = {
  v8:     { kind: 'v8',     gears: [.30, .52, .76, 1.03],           idle: .15, red: 5600,  shift: .17 },
  i4:     { kind: 'i4',     gears: [.26, .43, .61, .81, 1.03],      idle: .13, red: 7600,  shift: .11 },
  i6:     { kind: 'i6',     gears: [.27, .46, .70, 1.03],           idle: .14, red: 6400,  shift: .15 },
  i6low:  { kind: 'i6low',  awd: true, gears: [.36, .66, 1.03],     idle: .16, red: 4200,  shift: .22 },
  f6:     { kind: 'f6',     gears: [.28, .44, .61, .80, 1.03],      idle: .13, red: 7400,  shift: .12 },
  v8big:  { kind: 'v8big',  awd: true, gears: [.34, .62, 1.03],     idle: .16, red: 5200,  shift: .17 },
  single: { kind: 'single', gears: [.36, .64, 1.03],                idle: .20, red: 5400,  shift: .20 },
  v12:    { kind: 'v12',    awd: true, gears: [.27, .41, .55, .70, .86, 1.03], idle: .13, red: 8500, shift: .09 },
  ev:     { kind: 'ev',     ev: true, awd: true, gears: [1.03],     idle: 0,   red: 16000, shift: 0 },
};

// numbers in millimetres; paints: colour, how metallic the flake is
export const CARS = [
  { id: 'kestrel', name: 'Kestrel 440', kind: 'Muscle car', year: 1971, cast: 'No. 12', wheel: 'wheel0', ax: 23.2, rx: -20.8, R: 5.55, Rr: 5.95, ty: 13.3, tr: 13.5, h: 20.2, speed: .82, accel: .78, grip: .66, mass: 1.05, engine: { kind: 'v8', gears: [.30, .52, .76, 1.03], idle: .15, red: 5600, shift: .17 }, soft: 1.15, paints: [['#0b4fb8', .85, 'Lagoon blue'], ['#b01a12', .8, 'Signal red'], ['#1c1f24', .7, 'Graphite']] },
  { id: 'toge', name: 'Toge 16', kind: 'Hot hatch', year: 1986, cast: 'No. 27', wheel: 'wheel1', ax: 22.8, rx: -19.8, R: 5.5, Rr: 5.5, ty: 12.8, tr: 12.9, h: 22.2, speed: .74, accel: .82, grip: .98, mass: .85, engine: { kind: 'i4', gears: [.26, .43, .61, .81, 1.03], idle: .13, red: 7600, shift: .11 }, soft: .95, paints: [['#e9e7e0', .0, 'Rice white'], ['#c9a227', .55, 'Mustard gold'], ['#2f6f73', .5, 'Teal']] },
  { id: 'comet', name: 'Comet Six', kind: 'Endurance racer', year: 1963, cast: 'No. 07', wheel: 'wheel2', ax: 23.4, rx: -20.6, R: 5.7, Rr: 6.0, ty: 12.9, tr: 13.4, h: 20.0, speed: .90, accel: .70, grip: .72, mass: .95, engine: { kind: 'i6', gears: [.27, .46, .70, 1.03], idle: .14, red: 6400, shift: .15 }, soft: 1.05, paints: [['#0d4a2a', .6, 'Racing green'], ['#9d0f16', .6, 'Rosso'], ['#8fb3c4', .35, 'Pale blue']] },
  { id: 'rackham', off: 0.75, name: 'Rackham Wayfarer', kind: 'Pickup', year: 1952, cast: 'No. 33', wheel: 'wheel3', ax: 23.0, rx: -21.5, R: 5.9, Rr: 5.9, ty: 12.4, tr: 12.6, h: 24.3, speed: .56, accel: .66, grip: .80, mass: 1.35, engine: { kind: 'i6low', gears: [.36, .66, 1.03], idle: .16, red: 4200, shift: .22 }, soft: 1.45, paints: [['#b5501c', .85, 'Copper'], ['#28505a', .6, 'Harbour'], ['#5c1a1a', .6, 'Oxblood']] },
  { id: 'vanta', name: 'Vanta V12', kind: 'Supercar', year: 1985, cast: 'No. 41', wheel: 'wheel4', ax: 23.6, rx: -20.8, R: 5.2, Rr: 5.95, ty: 13.5, tr: 14.4, h: 19.6, speed: 1.0, accel: .86, grip: .74, mass: 1.0, engine: { kind: 'v12', gears: [.30, .46, .63, .82, 1.03], idle: .13, red: 7800, shift: .12 }, soft: .70, paints: [['#f2b705', .0, 'Canary'], ['#d8d8d6', .9, 'Silver'], ['#c22710', .1, 'Tangerine']] },
  { id: 'concept', name: 'Halcyon', kind: 'Electric concept', year: 2031, cast: 'No. 50', wheel: 'wheelC', ax: 26.0, rx: -22.72, R: 6.65, Rr: 6.65, ty: 16.6, tr: 17.0, h: 21.8, speed: .94, accel: 1.0, grip: .86, mass: 1.1, engine: { kind: 'ev', ev: true, awd: true, gears: [1.03], idle: 0, red: 16000, shift: 0 }, soft: .60, paints: [['#8f0d10', .9, 'Carmine'], ['#d9d6cf', .8, 'Pearl'], ['#23364a', .85, 'Midnight']] },
  { id: 'rook', name: 'Rook 6R', kind: 'Rear-engined coupe', year: 1978, cast: 'No. 63', wheel: 'wheel0', ax: 23.4, rx: -20.4, R: 5.3, Rr: 5.8, ty: 13.2, tr: 13.9, h: 19.6, tuck: 9.0, speed: .93, accel: .84, grip: .90, mass: .98, engine: { kind: 'f6', gears: [.28, .44, .61, .80, 1.03], idle: .13, red: 7400, shift: .12 }, soft: .80, paints: [['#c2331c', .0, 'Brick red'], ['#e8e4d6', .0, 'Ivory'], ['#1f4f86', .6, 'Petrol blue']] },
  { id: 'boulder', off: 0.2, name: 'Boulder', kind: 'Monster truck', year: 1979, cast: 'No. 88', wheel: 'wheel5', ax: 24.5, rx: -22.5, R: 11.2, Rr: 11.2, ty: 17.4, tr: 17.4, ws: 1.9, h: 38.0, y0: 18.0, zo: 13.6, zs: 1, tuck: 0, speed: .62, accel: .98, grip: .92, mass: 1.9, engine: { kind: 'v8big', awd: true, gears: [.34, .62, 1.03], idle: .16, red: 5200, shift: .17 }, soft: 2.1, p2: '#e08a12', paints: [['#1b4fa8', .75, 'Storm blue'], ['#5c1f7a', .7, 'Grape'], ['#b3200f', .6, 'Lava']] },
  { id: 'takin', off: 0.3, name: 'Takin 4x4', kind: 'Off-roader', year: 1984, cast: 'No. 71', wheel: 'wheel6', ax: 21.6, rx: -20.6, R: 7.4, Rr: 7.4, ty: 12.9, tr: 12.9, ws: 1.22, h: 31.0, y0: 7.0, zo: 0, zs: .70, tuck: 0, speed: .58, accel: .74, grip: .94, mass: 1.5, engine: { kind: 'i6low', awd: true, gears: [.32, .56, .80, 1.03], idle: .16, red: 4300, shift: .20 }, soft: 1.7, p2: '#8d6f45', paints: [['#4e5d38', .0, 'Olive'], ['#c98f2b', .0, 'Sand'], ['#2c5f78', .0, 'Lake']] },
  { id: 'tuk', name: 'Teen Pahiya', kind: 'Auto rickshaw', year: 1991, cast: 'No. 03', wheel: 'wheel7', ax: 19.5, rx: -16.5, R: 5.0, Rr: 5.0, ty: 0, tr: 11.0, tri: 1, h: 32.0, len: 28.5, wid: 12.8, y0: 5.4, zo: 0, zs: .72, tuck: 0, speed: .44, accel: .62, grip: .84, mass: .62, engine: { kind: 'single', gears: [.36, .64, 1.03], idle: .20, red: 5400, shift: .20 }, soft: 1.6, p2: '#e8a90f', paints: [['#0f6b34', .0, 'City green'], ['#14161a', .0, 'Night black'], ['#b3271c', .0, 'Festival red']] },
];

const CAR_VS = /* glsl */`
in vec4 aPos;in vec2 aNor,aUv;in vec4 aCol,aMr;uniform mat4 projectionMatrix,viewMatrix,modelMatrix;uniform vec4 uQ;uniform float uTuck;out vec3 vW,vO;centroid out vec3 vN,vNo;out vec2 vUv;out vec4 vMr;out vec3 vC;out float vIdf;
vec3 oct(vec2 e){vec3 v=vec3(e,1.-abs(e.x)-abs(e.y));if(v.z<0.)v.xy=(1.-abs(v.yx))*vec2(v.x>=0.?1.:-1.,v.y>=0.?1.:-1.);return normalize(v);}
void main(){vO=uQ.xyz+aPos.xyz/65535.*uQ.w;vNo=oct(aNor);vUv=(aUv-.25)*4.;vMr=aMr;vC=aCol.rgb;vIdf=floor(aCol.a*255.+.5);
 vec3 g=vO;if(g.z<uTuck){float k=smoothstep(-25.8,-30.,g.x)*smoothstep(7.8,11.4,abs(g.y));g.z=mix(g.z,uTuck-(uTuck-g.z)*.34,k);} // the tail's lower corners tuck up, so the tyres show
 vec3 p=vec3(g.x,g.z,-g.y)*.01,n=vec3(vNo.x,vNo.z,-vNo.y);vec4 w=modelMatrix*vec4(p,1.);vW=w.xyz;vN=mat3(modelMatrix)*n;gl_Position=projectionMatrix*viewMatrix*w;}`;
const CAR_FS = /* glsl */`
in vec3 vW,vO;centroid in vec3 vN,vNo;in vec2 vUv;in vec4 vMr;in vec3 vC;in float vIdf;uniform vec3 uCam,uSun,uSunE,uPaint,uPaint2;uniform float uFlake,uBrake,uSheet,uDust,uId;uniform sampler2D tS,tM,tN;uniform samplerCube tCar;uniform float uCubeL;
layout(location=0) out vec4 o;
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
uniform vec2 uLiv;uniform float uHead,uTint;
vec4 sheet(vec3 p,vec3 n,out vec3 code){ // liveries are printed straight on from each side, like the real thing
 vec4 c=vec4(0.);code=vec3(0.);float H=1382.;vec3 a=abs(n);
 float wt=smoothstep(.38,.62,n.z),ws=smoothstep(.40,.62,a.y),wf=smoothstep(.55,.78,a.x);vec2 u;vec4 t;vec3 k;
 #define PUT(w) t=texture(tS,u);k=texture(tM,u).rgb;t.a*=w;c=vec4(mix(c.rgb,t.rgb,t.a/max(t.a+c.a*(1.-t.a),1e-4)),t.a+c.a*(1.-t.a));code=mix(code,k,t.a);
 if(wt>0.){u=vec2((p.x+40.)*12.8/1024.,(614.+(18.-p.y)*12.8)/H);PUT(wt)}
 if(ws>0.){u=p.y<0.?vec2((p.x+40.)*12.8/1024.,(24.-(p.z-uLiv.x)*uLiv.y)*12.8/H):vec2((40.-p.x)*12.8/1024.,(307.+(24.-(p.z-uLiv.x)*uLiv.y)*12.8)/H);PUT(ws)}
 if(wf>0.){u=p.x>0.?vec2((p.y+18.)*12.8/1024.,(1075.+(24.-(p.z-uLiv.x)*uLiv.y)*12.8)/H):vec2((461.+(18.-p.y)*12.8)/1024.,(1075.+(24.-(p.z-uLiv.x)*uLiv.y)*12.8)/H);PUT(wf)}
 return c;}
void main(){
 vec3 V=uCam-vW;float dist=length(V);V/=dist;vec3 Ng=dot(vN,vN)>1e-6?normalize(vN):V,N=Ng;
 #ifdef GLASS
  if(dot(N,V)<0.)N=-N;
 #endif
 float ao=vMr.r;ao=ao*ao*(3.-2.*ao)*.35+ao*.65;vec3 al=vec3(.5);float ro=.4,met=0.,cc=0.,ccR=.04,fl=0.;vec3 em=vec3(0.);float tl=0.;
 int id=int(vIdf+.5);
 if(id==0||id==13){al=id==0?uPaint:uPaint2;met=uFlake;ro=mix(.32,.36,uFlake);cc=1.;fl=uFlake;vec3 code;if(uSheet>.5&&id==0){vec4 s=sheet(vO,normalize(vNo),code);al=mix(al,s.rgb,s.a);met*=1.-s.a;fl*=1.-s.a;ro=mix(ro,.42,s.a);float ch=code.r,sa=code.g;met=mix(met,1.,ch);al=mix(al,vec3(.86,.85,.83),ch);ro=mix(ro,.10,ch);cc*=1.-ch;cc*=1.-sa*.92;ro=mix(ro,.40,sa);if(code.b>.2){cc=1.;ro=.12;al*=.75;em=s.rgb*step(.42,code.b)*s.a*uBrake*step(vO.x,0.);}}}
 else if(id==2){al=vC*vC;ro=.55;ao*=.55;}
 else if(id==3){al=vec3(.86,.85,.83);met=1.;ro=.09;}
 else if(id==4){al=vec3(.013);ro=.42;}
 else if(id==5){float f=fract(vO.y*1.6)*fract(vO.z*1.6);al=vec3(.80,.80,.76);met=.85;ro=.14+.12*f;cc=1.;ccR=.02;em=vec3(1.,.90,.72)*uHead*(7.+9.*f);}
 else if(id==6){al=vec3(.46,.012,.010);ro=.16;cc=1.;ccR=.03;em=vec3(1.5,.05,.03)*uBrake;}
 else if(id==7){al=vec3(.78,.24,.02);ro=.16;cc=1.;ccR=.03;}
 else if(id==8){float g=vnoise(vec2(vO.x*1.2,floor((vO.y+30.6)/3.4)*7.+vO.y*9.));al=mix(vec3(.30,.155,.065),vec3(.55,.32,.15),g);ro=.55;}
 else if(id==9){al=vec3(.0135,.013,.0125);ro=.62;}
 else if(id==10){al=vec3(.84,.83,.81);met=1.;ro=.11;}
 else if(id==11){al=vec3(.30,.30,.31);met=1.;ro=.34;}
 else if(id==12){al=vC*vC;met=vMr.g;ro=vMr.b;}
 else if(id==14){vec4 t=texture(tS,vUv);vec3 m=texture(tM,vUv).rgb;al=pow(max(t.rgb,vec3(0.)),vec3(1.22));float l14=lum(al);al=max(mix(vec3(l14),al,1.25),vec3(0.));ro=max(m.g,.09);met=m.b;float g=t.g-max(t.r,t.b);float gm=uSheet>.5?smoothstep(.02,.10,g)*step(.0,uFlake):0.;if(gm>0.&&uPaint.r+uPaint.g+uPaint.b<2.95){float L=t.g*1.15;al=mix(al,uPaint*L,gm);}float glossy=smoothstep(.55,.22,ro);cc=max(gm,glossy*.28);fl=gm*.7;met=mix(met,.75,gm);ro=mix(ro,.34,gm);
  if(uSheet>.5&&dist<14.){vec3 nm=texture(tN,vUv).xyz*2.-1.;vec3 p1=dFdx(vW),p2=dFdy(vW);vec2 u1=dFdx(vUv),u2=dFdy(vUv);vec3 c2=cross(p2,N),c1=cross(N,p1);vec3 T=c2*u1.x+c1*u2.x,B=c2*u1.y+c1*u2.y;float iv=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-14));N=normalize(N*nm.z+T*iv*nm.x-B*iv*nm.y);}}
 // road dust and thumbprints
 float dus=uDust*(id==14?.18:1.)*(smoothstep(12.,3.,vO.z)*.55+.10)*smoothstep(.35,.75,fbm2(vO.xz*.55+vO.y*.31));al=mix(al,vec3(.33,.28,.22),dus*.55);ro=mix(ro,.75,dus*.6);cc*=1.-dus*.75;
 vec3 pc=shc(vW);vec3 E=shE(pc,N)*ao;float nl=dot(N,uSun);float s=0.;if(nl>0.){s=statSh(vW,Ng);if(s>.0)s*=dynSh(vW,Ng,igt(gl_FragCoord.xy));}nl=max(nl,0.);float sg=smoothstep(.25,.9,s);
 #ifdef LITE
  {vec3 c=al*(E+uSunE*nl/PI*s)*mix(1.,1.6,met)+em;vec3 R0=reflect(-V,N);c+=textureLod(tCar,R0,uCubeL*.45).rgb*(.06+.4*met)*ao;
  #ifdef GLASS
   c=vec3(.01)+textureLod(tCar,R0,2.).rgb*.08;
  #endif
  o=vec4(min(c*uExp,vec3(80.)),1.);return;}
 #endif
 float nv=max(abs(dot(N,V)),.004);vec3 R=reflect(-V,N);vec3 dn=fwidth(N);float gx=min(dot(dn,dn)*.30,.18);
 #ifdef GLASS
  float F=.045+.955*p5(1.-nv);vec3 g=textureLod(tCar,R,gx*8.).rgb*F*sat(ao*1.6);if(s>0.){vec3 H=normalize(V+uSun);g+=uSunE*min(ggx(max(dot(N,H),0.),nv,nl,.006+gx),22.)*nl*sg*(.04+.96*p5(1.-dot(V,H)));}
  float a=mix(uTint>.5?.88:.60,uTint>.5?.97:.80,pow(1.-nv,2.));g*=mix(1.,.35,uTint);g+=vec3(.006,.007,.007)*a*0.;float A=sat(a+F*.5);o=vec4(pack(g*uExp),A);o.rgb=pack(g*uExp);return;
 #endif
 float ra=max(ro*ro,.004);ra=sqrt(min(1.,ra*ra+gx));float r1=sqrt(ra);vec3 f0=mix(vec3(.04),al,met),df=al*(1.-met);
 vec3 c=df*(E*1.12+uSunE*(.63*nl)/PI*s);vec2 ab=envBRDF(r1,nv);float so=sat(pow(nv+ao,exp2(-6.*r1-1.))-1.+ao);vec3 ev=textureLod(tCar,R,r1*(1.7-.7*r1)*uCubeL).rgb;vec3 Ed=E*1.0;ev=mix(ev,Ed,smoothstep(.55,1.,r1)*.6);c+=ev*(f0*ab.x+ab.y)*so;
 if(s>0.){vec3 H=normalize(V+uSun);float nh=max(dot(N,H),0.),vh=max(dot(V,H),0.);vec3 F=f0+(1.-f0)*p5(1.-vh);c+=uSunE*F*min(ggx(nh,nv,nl,ra),18.)*nl*s*.8;}
 if(fl>0.&&dist<9.){ // metal flake: tiny mirrors, each with its own tilt
  float px=length(fwidth(vO));vec3 q=vO*5.5;vec3 h=h33(floor(q)+floor(h33(floor(q)).x*3.));vec3 fn=normalize(N+(h-.5)*.62);float vis=sat(1.3-px*3.2)*fl;vec3 fr=reflect(-V,fn);float gl=pow(h33(floor(q)*1.7+3.).x,6.);vec3 fe=textureLod(tCar,fr,1.5).rgb;c+=al*fe*gl*2.6*vis*so;if(s>0.){vec3 H=normalize(V+uSun);c+=uSunE*al*pow(max(dot(fn,H),0.),260.)*gl*5.*s*vis;}}
 if(cc>0.){float F=(.04+.96*p5(1.-nv))*cc;float cr=sqrt(sqrt(ccR*ccR+gx));vec3 wob=(vec3(vnoise(vO.xz*2.1),vnoise(vO.yz*2.1+4.),vnoise(vO.xy*2.1+9.))-.5)*.012;vec3 r2=reflect(-V,normalize(N+wob));c=c*(1.-F)+textureLod(tCar,r2,cr*uCubeL*.55).rgb*F*so;if(s>0.){vec3 H=normalize(V+uSun);float nh=max(dot(N,H),0.),vh=max(dot(V,H),0.);c+=uSunE*(.04+.96*p5(1.-vh))*min(ggx(nh,nv,nl,max(ccR*ccR*2.4,.0085)+gx),13.)*nl*sg*cc;}}
 c+=em*3.;
 c*=uExp;{float l=lum(c);c*=(1.+l*.10)/(1.+l*.33);} // strong light rolls off on the paint, so it keeps its colour and its curves
 o=vec4(pack(c),uId);
}`;

export class CarKit {
  constructor(eng) { this.e = eng; this.tex = {}; this.geo = {}; }
  async load(tick) {
    const base = new URL('../assets/cars/', import.meta.url).href; const j = await (await fetch(base + 'cars.json')).json(), bin = await unpackBytes(await (await fetch(base + 'cars.png')).arrayBuffer()); tick?.(bin.length); await MeshoptDecoder.ready; this.meta = j;
    try { const mr = await fetch(base + 'x/manifest.json'); if (mr.ok) { for (const c of await mr.json()) { if (!CARS.some(x => x.id === c.id)) CARS.push({ ...c, ext: true, engine: typeof c.engine === 'string' ? (ENGINES[c.engine] || ENGINES.v8) : c.engine }); } } } catch {}
    const dec = (bin, T, k, n, [o, l], st, nz) => { const out = new Uint8Array(n * st); MeshoptDecoder.decodeVertexBuffer(out, n, st, bin.subarray(o, o + l)); return new THREE.BufferAttribute(new T(out.buffer), k, nz); }, ind = (bin, q) => { const [[o, l], n] = q, out = new Uint8Array(n * 4); MeshoptDecoder.decodeIndexBuffer(out, n, 4, bin.subarray(o, o + l)); return new THREE.BufferAttribute(new Uint32Array(out.buffer), 1); };
    const packs = [[j, bin]]; for (const c of CARS.filter(c => c.ext)) { const [x, b] = await Promise.all([fetch(base + `x/${c.id}.json`).then(r => r.json()), fetch(base + `x/${c.id}.bin`).then(r => r.arrayBuffer())]); packs.push([x, new Uint8Array(b)]); }
    for (const [j, bin] of packs) for (const k in j) { const m = j[k], A = { aPos: dec(bin, Uint16Array, 4, m.vn, m.p, 8, false), aNor: dec(bin, Int16Array, 2, m.vn, m.n, 4, true), aUv: dec(bin, Uint16Array, 2, m.vn, m.u, 4, true), aCol: dec(bin, Uint8Array, 4, m.vn, m.c, 4, true), aMr: dec(bin, Uint8Array, 4, m.vn, m.m, 4, true) }; const I = new Map([m.io, m.ig, m.i1].filter(q => q).map(q => [q, ind(bin, q)])), col = A.aCol.array, add = []; // a few triangles span two materials: give those corners of their own
      for (const b of I.values()) { const a = b.array; for (let i = 0; i < a.length; i += 3) { const id = col[a[i] * 4 + 3]; for (let n = 1; n < 3; n++) if (col[a[i + n] * 4 + 3] !== id) { add.push([a[i + n], id]); a[i + n] = m.vn + add.length - 1; } } }
      if (add.length) for (const n in A) { const o = A[n], s = o.itemSize, z = new o.array.constructor((m.vn + add.length) * s); z.set(o.array); add.forEach(([v, id], i) => { for (let q = 0; q < s; q++) z[(m.vn + i) * s + q] = o.array[v * s + q]; if (n === 'aCol') z[(m.vn + i) * s + 3] = id; }); A[n] = new THREE.BufferAttribute(z, s, o.normalized); }
      const mk = (q) => { if (!q) return null; const g = new THREE.BufferGeometry(); for (const a in A) g.setAttribute(a, A[a]); g.setIndex(I.get(q)); g.boundingSphere = new THREE.Sphere(new V3(0, .15, 0), k.startsWith('wheel') ? .35 : .65); return g; }; this.geo[k] = { o: mk(m.io), g: mk(m.ig), f: mk(m.i1), q: new THREE.Vector4(...m.o, m.s) }; }
    const load = async (f, srgb, sz) => { const opts = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; if (sz) { opts.resizeWidth = sz; opts.resizeHeight = sz; opts.resizeQuality = 'high'; } const b = await createImageBitmap(await (await fetch(base + f)).blob(), opts); const t = new THREE.Texture(b); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; this.e.r.initTexture(t); return t; };
    await Promise.all(CARS.filter(c => c.id !== 'concept' && !c.ext).map(c => c.id).flatMap(k => [load(k + '_a.webp', true).then(t => this.tex[k + 'a'] = t), load(k + '_m.webp', false).then(t => this.tex[k + 'm'] = t)]));
    await Promise.all(CARS.filter(c => c.ext).map(c => c.id).flatMap(k => [load('x/' + k + '_a.webp', true, 2048).then(t => this.tex[k + 'a'] = t).catch(() => null), load('x/' + k + '_m.webp', false, 1024).then(t => this.tex[k + 'm'] = t).catch(() => null)]));
  }
  make(id, paint = 0) { return new Car(this, CARS.find(c => c.id === id), paint); }
}
const rough = (c) => c;
export class Car {
  constructor(kit, spec, paint) {
    this.kit = kit; this.spec = spec; const e = kit.e, k = 1; this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); const y0 = spec.y0 ?? 4.6; this.half = new V3((spec.len ?? 37.5) * .01, (spec.h - y0) * .005, (spec.wid ?? 15.5) * .01); this.occ = new THREE.Object3D(); this.occ.position.set(0, y0 * .01 + this.half.y, 0); this.body.add(this.occ); this.meshes = []; this.pos = new V3(); this.tid = undefined; this._q = new THREE.Quaternion(); this.far = false;
    const U = this.U = { uPaint: { value: new V3() }, uPaint2: { value: new V3(.03, .03, .032) }, uFlake: { value: .8 }, uBrake: { value: 0 }, uHead: { value: 0 }, uTint: { value: /^m[456]|^e39$/.test(spec.id) ? 1 : 0 }, uDust: { value: .35 }, uId: { value: 0 }, uLiv: { value: new THREE.Vector2(spec.zo ?? 0, spec.zs ?? 1) }, uSheet: { value: spec.tex ? 1 : spec.id === 'concept' || spec.ext ? 0 : 1 }, tS: { value: kit.tex[spec.id + 'a'] || null }, tM: { value: kit.tex[spec.id + 'm'] || null }, tN: { value: kit.tex[spec.id + 'n'] || null }, tCar: e.U.tCar, uCubeL: e.U.uCubeL };
    this.paint(paint); const mk = (g, q, parent, tuck = 0) => { if (!g) return null; const L = G.COMMON + G.LIGHT, u = { ...e.U, ...U, uQ: { value: q }, uTuck: { value: tuck } }, M = (d, o) => e.mat(CAR_VS, d + L + CAR_FS, u, o); const add = (geo, gl, far) => { if (!geo) return; const D = gl ? '#define GLASS\n' : ''; const m = new THREE.Mesh(geo); m.frustumCulled = true; const k = { m, g0: geo, g1: far || geo, main: M(D, gl ? { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } : {}), mirror: M('#define LITE\n' + D, { side: THREE.BackSide }), depth: e.mat(CAR_VS, G.DEPTH_FS, u, { colorWrite: false, side: THREE.DoubleSide }) }; m.renderOrder = gl ? 2 : 1; m.layers.set(gl ? 2 : 1); this.meshes.push(k); parent.add(m); }; add(g.o, false, g.f); add(g.g, true); };
    const B = kit.geo[spec.id], W = kit.geo[spec.wheel]; mk(B, B.q, this.body, spec.tuck ?? ({ kestrel: 9.2, toge: 9.6, comet: 11, rackham: 8.4, vanta: 10 }[spec.id] || 0)); this.wheels = [];
    const s = .01, base = spec.wheel === 'wheelF' ? 4.97 : spec.wheel === 'wheelC' ? 6.65 : 5.6;
    for (const [x, R, y] of [[spec.ax, spec.R, spec.ty], [spec.rx, spec.Rr, spec.tr]]) for (const sd of [1, -1]) { const ghost = spec.tri && x > 0 && sd < 0, steer = new THREE.Group(), spin = new THREE.Group(), flip = new THREE.Group(); steer.position.set(x * s, R * s, -sd * y * s); steer.add(flip); if (sd < 0) flip.rotation.y = Math.PI; flip.add(spin); spin.scale.set(R / base, R / base, spec.ws || 1); if (!ghost) mk(W, W.q, spin); this.body.parent.add(steer); this.wheels.push({ steer, spin, flip, sd, R: R * s, x: x * s, front: x > 0, y0: R * s }); }
    // opaque cores of wheels spin in place: geometry axis is car-left (+y) => js -z
  }
  paint(i) { if (this.spec.p2) { const q = new THREE.Color(this.spec.p2); this.U.uPaint2.value.set(q.r, q.g, q.b); } const p = this.spec.paints[i % this.spec.paints.length]; this.pi = i; const c = new THREE.Color(p[0]); this.U.uPaint.value.set(c.r, c.g, c.b); this.U.uFlake.value = p[1]; if (this.spec.id === 'concept') { const d = i === 1 ? '#8a8d90' : '#1b1c1f'; const q = new THREE.Color(d); this.U.uPaint2.value.set(q.r, q.g, q.b); } }
  mode(k) { const far = k !== 'main' || this.far; for (const q of this.meshes) { q.m.material = q[k]; q.m.geometry = far ? q.g1 : q.g0; } }
  // follow a physics body, blended between its last two steps
  follow(v, a, cam) {
    const l = (i) => v.p1[i] + (v.p[i] - v.p1[i]) * a; this.root.position.set(l(0), l(1), l(2)); this.root.quaternion.copy(v.q1).slerp(this._q.copy(v.q), a); this.U.uBrake.value = v.in.brake > .05 && v.speed > .5 ? 1 : 0; this.U.uHead.value = v.engOff ? 0 : 1;
    { const S = this.sway ||= { p: 0, r: 0, y: 0, vp: 0, vr: 0, t: 0 }, now = v.W.time, dt = Math.min(.05, Math.max(0, now - S.t)), f = this.spec.soft ?? 1; S.t = now; const lim = (x, m) => m * Math.tanh(x / m), tp = lim(v.ax * .0017 * f, .040), tr = lim(-v.ay * .00195 * f, .062); for (let i = 0, n = Math.max(1, Math.ceil(dt / .009)); i < n; i++) { const h = dt / n; S.vp += ((tp - S.p) * 330 - S.vp * 21) * h; S.p += S.vp * h; S.vr += ((tr - S.r) * 260 - S.vr * 18) * h; S.r += S.vr * h; } this.body.rotation.set(S.r, 0, S.p); this.body.position.y = -Math.abs(S.r) * .035; } // the body leans on its springs
    this.wheels.forEach((w, i) => { const h = v.wh[i], y = Math.min(w.y0 + .05, Math.max(w.y0 - .032, .16 - h.d + w.R)); w.y = w.y === undefined ? y : w.y + (y - w.y) * .6; w.steer.position.y = w.y; w.steer.rotation.y = w.front ? -v.steer : 0; this.spin(w, h.ang); }); this.sync(); this.far = cam && this.pos.distanceToSquared(cam) > 60;
  }
  park(x, y, z, yaw) { this.root.position.set(x, y, z); this.root.rotation.set(0, yaw, 0); this.body.rotation.set(0, 0, 0); this.body.position.y = 0; this.sway = null; this.wheels.forEach((w, i) => { w.steer.position.y = w.y0; w.steer.rotation.y = w.front ? .22 : 0; this.spin(w, i * 1.3); }); this.sync(); this.far = false; }
  show(on) { const e = this.kit.e, i = e.dyn.indexOf(this); if (on && i < 0) { const used = e.dyn.map(d => d.tid); this.tid = [0, 1, 2, 3, 4, 5, 6].find(k => !used.includes(k)); this.U.uId.value = (this.tid ?? 7) / 8; this.prevM = null; e.sDyn.add(this.root); e.dyn.push(this); } if (!on && i >= 0) { e.sDyn.remove(this.root); e.dyn.splice(i, 1); this.prevM = null; } }
  spin(w, a) { w.spin.rotation.z = w.sd > 0 ? -a : a; }
  sync() { this.root.updateMatrixWorld(true); this.pos.setFromMatrixPosition(this.root.matrixWorld); }
}

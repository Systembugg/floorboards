// All GLSL for the house, the cars and the lens.
export const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D; precision highp sampler2DShadow; precision highp samplerCube;
#define PI 3.14159265
#define sat(x) clamp(x,0.,1.)
float p5(float x){x=max(x,0.);float y=x*x;return y*y*x;}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm2(vec2 p){return .5*vnoise(p)+.25*vnoise(p*2.03+7.1)+.125*vnoise(p*4.1+3.7)+.125*vnoise(p*8.3);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 pack(vec3 c){c=min(vec3(c.x>0.?c.x:0.,c.y>0.?c.y:0.,c.z>0.?c.z:0.),vec3(900.));return c/(1.+max(c.r,max(c.g,c.b)));}
vec3 unpack(vec3 c){return c/max(1.-max(c.r,max(c.g,c.b)),1e-3);}
vec2 envBRDF(float r,float nv){vec4 q=r*vec4(-1,-.0275,-.572,.022)+vec4(1,.0425,1.04,-.04);float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y;return vec2(-1.04,1.04)*a+q.zw;}
float ggx(float nh,float nv,float nl,float a){float a2=a*a,d=nh*nh*(a2-1.)+1.;float D=a2/(PI*d*d);float V=.5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)+1e-5);return D*V;}
`;
// sky seen through the windows: the same function the baker used
export const SKY = /* glsl */`
uniform vec3 uSun,uSunE;
vec3 sky(vec3 d){ // d in JS axes, y up
  float cg=dot(d,uSun);vec2 a=normalize(d.xz+1e-6),b=normalize(uSun.xz);float az=dot(a,b);float w=pow(max(0.,az*.5+.5),2.2);
  vec3 hz=mix(vec3(.80,.78,.78),vec3(2.7,1.75,.88),w),ze=vec3(.26,.42,.78)*.95;
  if(d.y<0.){vec3 g=vec3(.21,.185,.085)*(uSunE*(uSun.y/PI)+vec3(.75,.72,.75));return g*(1.-.35*min(1.,-d.y*2.));}
  float t=pow(1.-d.y,3.2);vec3 c=mix(ze,hz,t)+vec3(3.2,2.0,.95)*exp(-(1.-cg)*22.);
  float an=atan(-d.z,d.x);float tr=.17+.07*sin(an*7.)+.04*sin(an*19.+1.);if(az>.8)tr*=1.-.85*min(1.,(az-.8)*7.);
  c+=vec3(.55,.50,.46)*smoothstep(.52,.80,fbm2(vec2(an*3.1+4.,d.y*11.)))*exp(-d.y*2.5)*.5; // thin cloud
  float n1=fbm2(vec2(an*22.,d.y*30.)),n2=fbm2(vec2(an*95.,d.y*110.)+n1*3.);tr+=.09*(n1-.5)+.035*(n2-.5);
  if(d.y<tr){float k=smoothstep(0.,.012,tr-d.y);float depth=sat((tr-d.y)*7.);float leaf=.30+1.15*n2*n2*2.+.7*(n1-.4)*(1.-depth);vec3 q=mix(vec3(.092,.100,.036),vec3(.034,.043,.021),depth)*(1.+2.3*w)*leaf*1.15;q+=vec3(.55,.42,.10)*w*pow(sat(n2*1.35-.35),2.)*(1.-depth)*1.6;q=mix(q,hz*.62,.13+.10*(1.-depth));c=mix(c,q,k*smoothstep(.16,.40,n2+(tr-d.y)*18.));}
  float hd=.028+.010*fbm2(vec2(an*60.,1.));if(d.y<hd){float g=fbm2(vec2(an*160.,d.y*420.));c=mix(vec3(.050,.066,.024)*(1.+2.2*w)*(.5+g),vec3(.20,.21,.07)*(1.+1.6*w)*(.7+.6*g),smoothstep(.010,.0,d.y));}
  return c;}
`;
export const LIGHT = /* glsl */`
uniform sampler2D tLM,tBase,tSunM;uniform sampler3D tSHr,tSHg,tSHb;uniform sampler2DShadow tStat;uniform mat4 uStatM;uniform sampler2D tDyn;uniform mat4 uDynM;uniform vec4 uDynP; // on, texel, depth range, unused
uniform mat4 uCarI;uniform vec3 uCarH;uniform vec4 uCarO; // occluder box, w on
uniform float uExp,uFr;uniform sampler3D tSHl;
float igt(vec2 p){return ign(p+uFr*5.588238);} // noise that changes every frame, so the frames average it away
vec3 bic(sampler2D t,vec2 uv,float N){ // four-tap B-spline
  vec2 p=uv*N-.5,i=floor(p),f=p-i;vec2 f2=f*f,f3=f2*f;vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,w2=1.-w0-w1-w3;vec2 g0=w0+w1,g1=w2+w3;vec2 a=(i-.5+w1/g0+.0)/N+.0/N,b=(i+1.5+w3/g1)/N;a+=vec2(0.);
  return (textureLod(t,vec2(a.x,a.y),0.).rgb*g0.x+textureLod(t,vec2(b.x,a.y),0.).rgb*g1.x)*g0.y+(textureLod(t,vec2(a.x,b.y),0.).rgb*g0.x+textureLod(t,vec2(b.x,b.y),0.).rgb*g1.x)*g1.y;}
vec3 lmE(vec2 uv,bool nr){vec3 r=nr?bic(tLM,uv,float(textureSize(tLM,0).x)):texture(tLM,uv).rgb;return textureLod(tBase,uv,0.).rgb*exp2((r-.5)*6.);}
float lmS(vec2 uv,bool nr){return nr?bic(tSunM,uv,float(textureSize(tSunM,0).x)).r:texture(tSunM,uv).r;}
uniform vec4 uShA,uShY;uniform float uSh0;
vec3 shc(vec3 w){float k=min(uShY.x*log2(1.+max(w.y*uShY.y-uSh0,0.)),uShY.w);return vec3(w.x*uShA.x+uShA.y,(k+.5)*uShY.z,w.z*uShA.z+uShA.w).xzy;} // decimetres -> probe grid
vec3 shE(vec3 c,vec3 n){vec4 q=vec4(1.,2.*n);return max(vec3(dot(textureLod(tSHr,c,0.),q),dot(textureLod(tSHg,c,0.),q),dot(textureLod(tSHb,c,0.),q)),vec3(0.));}
float shRatio(vec3 c,vec3 n,vec3 g){vec4 s=textureLod(tSHl,c,0.);return (max(dot(s,vec4(1.,2.*n)),0.)+.003)/(max(dot(s,vec4(1.,2.*g)),0.)+.003);} // how much more light a tilted bump sees than the flat surface
bool lmNear(vec2 uv){vec2 d=fwidth(uv)*float(textureSize(tLM,0).x);return max(d.x,d.y)<.75;} // smooth lightmap lookup only where its pixels would show
float statSh(vec3 w,vec3 n){float gz=1.-sat(-dot(n,normalize(vec3(uStatM[0].z,uStatM[1].z,uStatM[2].z))));vec4 q=uStatM*vec4(w+n*(.03+.10*gz),1.);vec3 p=q.xyz*.5+.5;if(p.x<0.||p.y<0.||p.x>1.||p.y>1.)return 0.;p.z-=.0004;vec2 t=vec2(1./4096.,1./2048.);float s=0.;
  s+=textureLod(tStat,p+vec3(-.9,-.4,0.)*vec3(t,0.),0.);s+=textureLod(tStat,p+vec3(.4,-.9,0.)*vec3(t,0.),0.);s+=textureLod(tStat,p+vec3(.9,.4,0.)*vec3(t,0.),0.);s+=textureLod(tStat,p+vec3(-.4,.9,0.)*vec3(t,0.),0.);return s*.25;}
#define DB 6
#define DP 10
float dynSh(vec3 w,vec3 n,float rot){ // car and loose toys: sharp where they touch the floor, softer further off
  if(uDynP.x<.5)return 1.;vec4 q=uDynM*vec4(w+n*.010,1.);vec3 p=q.xyz*.5+.5;if(any(lessThan(p,vec3(.01)))||any(greaterThan(p,vec3(.99))))return 1.;
  float bias=(n.y>.9?.62:1.9)*uDynP.y*uDynP.w*.139;float bz=0.,bn=0.;for(int i=0;i<DB;i++){float r=sqrt((float(i)+.5)/float(DB)),a=float(i)*2.39996+rot*6.2832;float d=textureLod(tDyn,p.xy+vec2(cos(a),sin(a))*r*.15/uDynP.w,0.).r;if(d<p.z-bias){bz+=d;bn+=1.;}}
  if(bn<.5)return 1.;float pen=clamp((p.z-bz/bn)*uDynP.z*.0165/uDynP.w,1.1*uDynP.y,.25/uDynP.w);float s=0.;for(int i=0;i<DP;i++){float r=sqrt((float(i)+.5)/float(DP)),a=float(i)*2.39996+rot*6.2832;float d=textureLod(tDyn,p.xy+vec2(cos(a),sin(a))*r*pen,0.).r;s+=step(p.z-bias,d);}return s/float(DP);}
float carAO(vec3 w,vec3 n){ // contact darkening under and around the car body
  if(uCarO.w<.5)return 1.;vec3 p=(uCarI*vec4(w,1.)).xyz;vec3 q=abs(p)-uCarH;float d=length(max(q,0.));if(d>2.4)return 1.;vec2 e=abs(p.xz)-uCarH.xz;float dx=length(max(e,0.))+min(max(e.x,e.y),0.);
  float up=max(-p.y-uCarH.y,0.);float below=step(p.y,0.);float under=smoothstep(.05+up*.9,-.10-up*.9,dx)*exp(-up*1.5)*below;float wide=.44*exp(-d*5.2)*(.45+.55*sat(n.y*.5+.5));return (1.-under*.94)*(1.-wide*(1.-under));}
`;
export const ENV = /* glsl */`
uniform samplerCube tEnv;uniform vec3 uEnvP,uBox0,uBox1;
vec3 envBox(vec3 w,vec3 r,float ro){vec3 a=(uBox1-w)/r,b=(uBox0-w)/r;vec3 m=max(a,b);float d=min(min(m.x,m.y),m.z);vec3 q=w+r*max(d,0.)-uEnvP;return textureLod(tEnv,q,ro*(2.-ro)*5.).rgb;}
`;
// ----------------------------------------------------------------------------------------------------------- static house
export const HOUSE_VS = /* glsl */`
in vec4 aPos;in vec2 aNor,aUv,aLi;uniform mat4 projectionMatrix,viewMatrix;uniform vec4 uQ;
out vec3 vW;centroid out vec3 vN,vE;out vec2 vUv;centroid out vec2 vL;out float vMf,vIsL; // the same at all three corners, so nothing needs a "flat" value (slow on Windows)
vec3 oct(vec2 e){vec3 v=vec3(e,1.-abs(e.x)-abs(e.y));if(v.z<0.)v.xy=(1.-abs(v.yx))*vec2(v.x>=0.?1.:-1.,v.y>=0.?1.:-1.);return normalize(v);}
void main(){float f=aPos.w;vIsL=f>=32768.?1.:0.;vMf=f-vIsL*32768.;vW=uQ.xyz+aPos.xyz/65535.*uQ.w;vN=oct(aNor);vUv=aUv*(8./65535.);
 if(vIsL>.5){vL=aLi/65535.;vE=vec3(0.);}else{vL=vec2(0.);vec2 g=floor(aLi/256.);vec2 l=aLi-g*256.;vE=vec3(l.x,g.x,l.y)/255.*exp2(g.y-128.);}
 gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}
`;
// depth only, drawn first so every pixel is shaded once
export const PRE_VS = /* glsl */`in vec4 aPos;uniform mat4 projectionMatrix,viewMatrix;uniform vec4 uQ;void main(){vec3 vW=uQ.xyz+aPos.xyz/65535.*uQ.w;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`;
export const HOUSE_FS = /* glsl */`
in vec3 vW;centroid in vec3 vN,vE;in vec2 vUv;centroid in vec2 vL;in float vMf,vIsL;uniform sampler2D tMat,tNoise;
uniform sampler2DArray tA,tNr;uniform vec3 uCam,uSun,uSunE;
layout(location=0) out vec4 o;
void main(){
 int vM=int(vMf+.5);vec4 m0=texelFetch(tMat,ivec2(0,vM),0),m1=texelFetch(tMat,ivec2(1,vM),0),m2=texelFetch(tMat,ivec2(2,vM),0),m3=texelFetch(tMat,ivec2(3,vM),0),m4=texelFetch(tMat,ivec2(4,vM),0),m5=texelFetch(tMat,ivec2(5,vM),0);
 vec3 V=uCam-vW;float dist=length(V);V/=dist;vec3 N=normalize(vN),Ng=N;int kind=int(m4.w+.5);bool rt=kind>=8;if(rt)kind-=8;
 vec3 al=m0.rgb;float ro=m4.x;
 if(m0.w>=0.){vec4 t=texture(tA,vec3(vUv*m2.xy+m2.zw,m0.w));if(kind==1){al=mix(m0.rgb,m1.rgb,pow(t.r,1.1))*(1.-.72*t.g);ro+=.3*t.g;}else al*=t.rgb;}
 #ifdef LITE
  vec3 E=vIsL>.5?lmE(vL,false):max(vE,vec3(0.));float s=vIsL>.5?lmS(vL,false):statSh(vW,N);
  vec3 c=al*(E+uSunE*(max(dot(N,uSun),0.)/PI*s));c+=m0.rgb*m5.y;
  if(m4.y>.5)c=al*E*2.2;
  o=vec4(min(c*uExp,vec3(80.)),1.);
 #else
 bool nr=lmNear(vL);
 {float tx=length(fwidth(vUv*m2.xy))*1024.,mg=m0.w>=0.?sat(-log2(max(tx,1e-4))*.45):.12;vec3 q=abs(Ng);vec2 d2=(q.y>.6?vW.xz:q.x>q.z?vW.zy:vW.xy);float n=texture(tNoise,d2*.9).r+texture(tNoise,d2*3.1+.37).r-1.,k=n*mg*sat(1.5-dist/14.)*smoothstep(.12,.45,ro)*(1.-m4.y);al*=max(1.+k*.62,.3);ro=clamp(ro-k*.35,.04,1.);}
 if(m1.w>=0.&&dist<60.){vec2 uv=vUv*m3.xy+m3.zw;vec3 nm=texture(tNr,vec3(uv,m1.w)).xyz;if(rt)ro=mix(ro,nm.z,.75);vec2 b=(nm.xy*2.-1.)*m4.z*sat(1.4-dist/50.);
  vec3 p1=dFdx(vW),p2=dFdy(vW);vec2 u1=dFdx(vUv),u2=dFdy(vUv);vec3 c2=cross(p2,N),c1=cross(N,p1);vec3 T=c2*u1.x+c1*u2.x,B=c2*u1.y+c1*u2.y;float iv=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12));N=normalize(N*sqrt(max(1.-dot(b,b),.05))+T*iv*b.x-B*iv*b.y);}
 float nv=clamp(abs(dot(N,V)),1e-3,1.);
 vec3 E=vIsL>.5?lmE(vL,nr):max(vE,vec3(0.));
 vec3 pc=shc(vW);if(m1.w>=0.&&dist<40.)E*=pow(clamp(shRatio(pc,N,Ng),.45,1.7),mix(.22,1.,smoothstep(.15,.7,m4.z)));
 float ao=carAO(vW,Ng);E*=ao;
 float s=vIsL>.5?lmS(vL,nr):statSh(vW,Ng);float nl=max(dot(N,uSun),0.);if(s*nl>.002)s*=dynSh(vW,Ng,igt(gl_FragCoord.xy));
 vec3 dn=fwidth(N);float ra=ro*ro;ra=sqrt(min(1.,ra*ra+min(dot(dn,dn)*.35,.2)));ro=sqrt(ra);
 float met=m4.y;vec3 f0=mix(vec3(.04),al,met);vec3 df=al*(1.-met);
 vec3 c=df*(E+uSunE*(nl/PI*s));
 vec2 ab=envBRDF(ro,nv);vec3 R=reflect(-V,N);float so=sat(lum(E)*9.+.12);so=mix(so,1.,met*.35);vec3 ev=envBox(vW,R,ro)*(f0*ab.x+ab.y)*so*mix(ao,1.,.3);if(m5.z>0.)ev/=1.+lum(ev)/(lum(c)*.9+m5.z);c+=ev; // track plastic: a skylight may shine on it but not bleach it, as through a polarising filter
 if(s*nl>.002){vec3 H=normalize(V+uSun);float nh=max(dot(N,H),0.),vh=max(dot(V,H),0.);vec3 F=f0+(1.-f0)*p5(1.-vh);c+=uSunE*F*min(ggx(nh,nv,nl,max(ra,.02)),40.)*nl*s;}
 if(m5.x>0.){float rim=pow(sat(1.-nv),2.6)*m5.x;c+=(mix(vec3(lum(df)),df,.6)*1.6+.02)*(E*1.4+uSunE*s*.06*pow(1.-abs(dot(N,uSun)),2.))*rim;}
 c+=m0.rgb*m5.y;
 o=vec4(pack(c*uExp),1.);
 #endif
}
`;
// ----------------------------------------------------------------------------------------------------------- floors
export const FLOOR_FS = /* glsl */`
in vec3 vW;centroid in vec3 vN,vE;in vec2 vUv;centroid in vec2 vL;
uniform sampler2DArray tA,tNr;uniform sampler2D tFA,tFN,tMir,tMirD,tDust,tNoise;
#define fbt(p) texture(tNoise,(p)*.03125).r
uniform vec3 uCam,uSun,uSunE;uniform vec4 uRes;uniform vec2 uNF;uniform float uMirOn,uFoc;uniform vec3 uVx,uVz;
uniform vec4 uTint;uniform vec4 uPud[6];uniform float uTm;layout(location=0) out vec4 o;
float linZ(float d){return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));}
float cov(float e,float hw,float px){px=max(px,1e-5);return clamp((min(e+px*.5,hw)-max(e-px*.5,-hw))/px,0.,1.);} // share of a pixel a thin line covers
vec3 mirror(vec2 uv,float zf,float ro,float nv,vec2 bump){ // planar reflection, blurred by how far the reflected thing is
 vec2 s0=uv+bump;float n0=igt(gl_FragCoord.xy),n1=fract(n0*7.13+.37);vec2 jt=vec2(cos(n1*6.2832),sin(n1*6.2832))*sqrt(n0)*.022*vec2(uRes.y*uRes.z,1.);float zr=linZ(textureLod(tMirD,clamp(s0+jt,vec2(.001),vec2(.999)),0.).r);float hd=max(zr-zf,0.);float a=ro*ro;float rp=hd/max(zr,.01)*a*1.05*uRes.y*.5;rp=clamp(rp,.0,150.);
 float lod=max(0.,log2(max(rp*.55,1.))-.15);vec4 c=vec4(0.);float st=mix(3.4,1.3,sat(nv*2.2));float r0=(n0-.5)*.8;
 for(int i=-2;i<=2;i++){float t=(float(i)+r0)/2.2;float g=exp(-t*t*1.7);vec2 d=vec2(((i&1)==0?.45:-.45)*rp*.35,t*rp*st)/uRes.xy;vec2 q=clamp(s0+d,vec2(.001),vec2(.999));c+=textureLod(tMir,q,lod)*g;}
 return c.rgb/max(c.a,1e-3);}
void main(){
 vec3 V=uCam-vW;float dist=length(V);V/=dist;vec3 Ng=vec3(0,1,0),N=Ng;vec2 p=vec2(vW.x,-vW.z)*.1; // metres, y north
 float ro=.3,ao=1.,cc=1.;vec3 al;vec2 px=fwidth(p);vec2 gx=dFdx(p),gy=dFdy(p);bool nr=lmNear(vL);
 #if FLOOR==0
  #define VARN .22
  const float W=.135,LC=.78;float rw=floor(p.y/W),fy=p.y/W-rw;float off=h11(rw*1.37+3.1)*LC;float x=p.x+off;float i=floor(x/LC);
  #define J(k) (((k)+.5*(h21(vec2(rw,(k)))-.5)*.72)*LC)
  float j0=J(i),j1=J(i+1.);if(x<j0){i-=1.;j1=j0;j0=J(i);}else if(x>=j1){i+=1.;j0=j1;j1=J(i+1.);}
  vec2 id=vec2(rw,i);vec2 h=h22(id+7.7),k2=h22(id*1.7+31.3);float st=floor(h.x*7.999);float fl=k2.x>.5?1.:-1.,fw=k2.y>.5?1.:-1.;
  vec2 uv=vec2(fl*(x-j0)/1.08+h.y,(st+.5+fw*(fy-.5)*.985)/8.);vec2 dx=vec2(fl*gx.x/1.08,fw*gx.y/W*.985/8.),dy=vec2(fl*gy.x/1.08,fw*gy.y/W*.985/8.);
  al=textureGrad(tFA,uv,dx,dy).rgb;vec3 nm=textureGrad(tFN,uv,dx,dy).xyz;float tone=.80+.42*h21(id+3.3);al=mix(vec3(.118,.060,.029),al,.80)*tone;al=mix(al,al.rgb*vec3(1.05,.98,.90),h21(id+9.1));if(uTint.w>0.){float l=lum(al)/.066;al=uTint.rgb*pow(l,.62)*mix(vec3(1.),vec3(1.04,.98,.9),h21(id+9.1));}
  vec2 b=(nm.xy*2.-1.)*vec2(fl,fw)*1.0;float nf=sat(1.3-dist/22.)*.55;N=normalize(vec3(b.x*nf,1.,b.y*nf));
  // each board sits a hair out of level, edges are eased
  N.xz+=(h22(id+17.)-.5)*vec2(.006,.010);float e1=min(fy,1.-fy)*W,e2=min(x-j0,j1-x);float bv=.0011;float s1=fy<.5?1.:-1.,s2=(x-j0)<(j1-x)?1.:-1.;float g1=cov(e1,bv*.6,px.y),g2=cov(e2,bv*.5,px.x);float vis=sat(bv*1.6/max(px.y,1e-6)),vis2=sat(bv*1.6/max(px.x,1e-6));
  N.z+=s1*g1*.55*vis;N.x-=s2*g2*.45*vis2;float gap=max(cov(e1,.00055,px.y),cov(e2,.00042,px.x));al*=1.-.82*gap;ao*=1.-.7*gap;
  ro=mix(.235,nm.z,.55);float wear=fbt(p*2.3);ro+=.13*smoothstep(.42,.72,wear)+.05*(h21(id+5.5)-.5)+.25*max(g1,g2)*.5;
  vec4 du=texture(tDust,p*2.1);
 #elif FLOOR==1
  #define VARN 1.
  const float S=.30;vec2 q=p/S,i=floor(q),f=q-i;float ck=mod(i.x+i.y,2.);vec2 h=h22(i+3.7);vec2 e=min(f,1.-f)*S;float R4=floor(h.x*3.999);vec2 c0=f-.5;vec2 r=R4<1.?c0:R4<2.?vec2(-c0.y,c0.x):R4<3.?-c0:vec2(c0.y,-c0.x);
  vec2 uv=r*.46+h*vec2(7.3,3.9);vec2 dx=gx/S*.46,dy=gy/S*.46;al=ck<.5?textureGrad(tA,vec3(uv,float(KA_W)),dx,dy).rgb*vec3(.93,.89,.80):textureGrad(tA,vec3(uv,float(KA_D)),dx,dy).rgb*1.25+.006;al*=.90+.2*h.y;
  N=vec3((h22(i+11.)-.5)*.011,1.).xzy;N+=vec3(vnoise(p*31.)-.5,0.,vnoise(p*31.+9.)-.5)*.004;float g=min(e.x,e.y);vec2 sg=vec2(f.x<.5?1.:-1.,f.y<.5?1.:-1.);float vis=sat(.003/max(max(px.x,px.y),1e-6));
  N.x-=sg.x*cov(e.x,.0022,px.x)*.4*vis;N.z+=sg.y*cov(e.y,.0022,px.y)*.4*vis;float gr=max(cov(e.x,.0012,px.x),cov(e.y,.0012,px.y));vec3 gc=vec3(.24,.215,.18)*(.8+.4*vnoise(p*700.));al=mix(al,gc,gr);
  ro=mix(.17+.11*smoothstep(.45,.75,fbt(p*3.1)),.85,gr);ao*=1.-.35*gr;vec4 du=texture(tDust,p*2.1)*.8;
 #elif FLOOR==3
  #define VARN .30
  p=vec2(vW.x,-vW.z);px=fwidth(p);vec3 t1=texture(tA,vec3(p*4.1,float(KA_C))).rgb,t2=texture(tA,vec3(p.yx*.53+.31,float(KA_C)),1.5).rgb;al=mix(t1,t2,.62)*vec3(1.02,1.,.965)*.88;
  vec3 nm=mix(texture(tNr,vec3(p*4.1,float(KN_C))).xyz,vec3(.5,.5,.35),.42);N=vec3((nm.x-.5)*.34,1.,-(nm.y-.5)*.34);ro=mix(.13,.40,smoothstep(.28,.72,nm.z));
  float st=smoothstep(.50,.78,fbt(p*7.+2.))*smoothstep(.35,.7,fbt(p*2.3+9.));al*=1.-.42*st;ro=mix(ro,.10,st*.6); // oil, long since wiped up
  {vec2 a=p-vec2(.5,1.9);float r1=abs(length(a-vec2(.55,-.6))-1.32),r2=abs(length(a-vec2(.55,-.6))-1.18);float w=smoothstep(.050,.018,min(r1,r2))*smoothstep(.30,.62,fbt(p*19.))*smoothstep(-.9,.2,p.y)*step(p.x,1.1);al*=1.-.5*w;ro=mix(ro,.5,w*.5);} // where cars have swung in from the door
  vec2 j=abs(fract(p/1.35+.5)-.5)*1.35;float gr=max(cov(j.x,.0030,px.x),cov(j.y,.0030,px.y));al*=1.-.80*gr;ro=mix(ro,.9,gr);ao*=1.-.4*gr;vec4 du=texture(tDust,p*.9)*.55;
 #elif FLOOR==4
  #define VARN 1.
  // sandstone flags laid any old how, moss in the joints, water standing in the low places
  const float C=.44;vec2 q=p/C,i0=floor(q);float d1=9.,d2=9.;vec2 id=vec2(0.),c1=vec2(0.),c2=vec2(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=i0+vec2(x,y);vec2 c=g+.5+(h22(g+2.3)-.5)*.72;vec2 dd=q-c;float d=max(abs(dd.x),abs(dd.y))*.55+length(dd)*.45;if(d<d1){d2=d1;c2=c1;d1=d;id=g;c1=c;}else if(d<d2){d2=d;c2=c;}}
  float fade2=sat(1.35-dist/7.);float e=(d2-d1)*C*.62+(fbt(p*52.)-.5)*.0052;vec2 h=h22(id+5.1);float an=h.x*6.28;mat2 rm=mat2(cos(an),sin(an),-sin(an),cos(an));vec2 uv=rm*p*1.3+h*7.;al=texture(tA,vec3(uv,float(KA_S))).rgb*(.72+.5*h.y)*mix(vec3(1.),vec3(.86,.93,1.02),h.x*.7);vec3 nm=texture(tNr,vec3(uv,float(KN_S))).xyz;vec2 nb0=(nm.xy*2.-1.)*rm*.9;float fade=sat(1.5-dist/26.);if(fade2>0.){vec2 u2=uv.yx*7.3+h;vec3 g2=texture(tA,vec3(u2,float(KA_S))).rgb,n2=texture(tNr,vec3(u2,float(KN_S))).xyz;float gl=dot(g2,vec3(.33));al*=mix(1.,.34+2.9*gl,fade2);nb0+=(n2.xy*2.-1.)*.75*fade2;float pit=smoothstep(.72,.80,fbt(p*88.+3.));al*=1.-.5*pit*fade2;ro=.78;}N=vec3(nb0.x*fade+(h.x-.5)*.03,1.,-nb0.y*fade+(h.y-.5)*.03);ro=.78;
  float jw=.0065+.006*fbt(p*9.);float gr=1.-smoothstep(jw*.92,jw*1.16+px.x*.7,e);vec2 dj=normalize(c1-c2+1e-4);float bev=smoothstep(jw*2.4,jw*1.1,e)*(1.-gr)*sat(.02/max(px.x,1e-5));N.xz-=vec2(dj.x,-dj.y)*bev*.55;float mg=fbt(p*140.);vec3 ms=mix(vec3(.050,.040,.028),vec3(.060,.098,.022),smoothstep(.30,.56,fbt(p*4.+3.)))*(.35+1.5*mg*mg+.25*h21(floor(p*900.)));al=mix(al,ms,gr);ao*=1.-.35*gr;
  float hgt=(nm.z-.5)*.5+(h.y-.5)*.35-gr*.9+.5*(fbt(p*6.)-.5),wl=-9.;for(int k=0;k<6;k++){vec4 u=uPud[k];if(u.z<=0.)continue;vec2 w=(vec2(vW.x,vW.z)-u.xy)/u.zw;wl=max(wl,1.05-dot(w,w)*1.05+.55*(fbt(p*2.6+float(k))-.5));}
  float damp_=smoothstep(-.9,.35,wl-hgt),wat=smoothstep(.22,.36,wl-hgt*.8);al*=mix(1.,.42,damp_);ro=mix(ro,.32,damp_);if(wat>0.){vec2 r1=vec2(vnoise(p*34.+uTm*vec2(.5,.3)),vnoise(p*34.+9.-uTm*vec2(.3,.4)))-.5;N=mix(N,vec3(r1.x*.012,1.,r1.y*.012),wat);ro=mix(ro,.035,wat);al*=mix(1.,.62,wat);}
  vec4 du=vec4(0.);
 #elif FLOOR==5
  #define VARN 0.
  // under and beyond the real blades: thatch near by, a mown sward further off
  float b1=fbt(p*2.1),b2=fbt(p*13.),b3=fbt(p*61.+4.);al=mix(vec3(.050,.043,.020),vec3(.052,.078,.016),smoothstep(.25,.6,b2))*(.55+.9*b3);vec3 far=mix(vec3(.098,.150,.034),vec3(.135,.182,.046),b1)*(.66+.36*b2+.42*(b3-.4));float str=.5+.5*sin(p.x*7.6);far*=.93+.14*smoothstep(.3,.7,str);al=mix(al,far,smoothstep(6.,17.,dist));ro=.95;vec2 nq=vec2(fbt(p*40.)-.5,fbt(p*40.+7.)-.5);N=vec3(nq.x*.7,1.,nq.y*.7);vec4 du=vec4(0.);
 #else
  #define VARN .8
  const float S=.027;const vec2 r=vec2(1.,1.7320508);vec2 q=p/S;vec2 a=mod(q,r)-r*.5,b2=mod(q-r*.5,r)-r*.5;vec2 g=dot(a,a)<dot(b2,b2)?a:b2;vec2 id=q-g;vec2 ag=abs(g);float k6=dot(ag,vec2(.5,.8660254));float hd=(.5-max(ag.x,k6))*S;
  float vis=sat(.0022/max(max(px.x,px.y),1e-6));vec2 h=h22(floor(id*2.+.5));vec2 L=r*vec2(6.,3.);vec2 c1=id-L*floor(id/L+.5),c2=id-L*.5-L*floor((id-L*.5)/L+.5);float dot1=step(min(length(c1),length(c2)),.2);al=vec3(.70,.69,.635)*(.92+.14*h.x);al=mix(al,vec3(.028,.036,.044),dot1);
  float gr=cov(hd,.00095,max(px.x,px.y)*.8);vec2 dir=ag.x>k6?vec2(sign(g.x),0.):sign(g)*vec2(.5,.8660254);float bev=smoothstep(.0036,.0012,hd)*vis;N=vec3(dir.x*bev*.5+(h.x-.5)*.035,1.,-dir.y*bev*.5+(h.y-.5)*.035);al=mix(al,vec3(.15,.143,.13),gr);ro=mix(.13,.9,gr);ao*=1.-.4*gr;vec4 du=texture(tDust,p*2.1)*.5;
 #endif
 // dust, lint and hairs: it gathers in the dark corners
 vec3 E=lmE(vL,nr);
 #if FLOOR<4
float den=smoothstep(.30,.78,fbt(p*1.7+3.))*.55+.45*exp(-lum(E)*26.)+.10;float dk=du.r*sat(den*1.5-du.g*.8)*sat(2.2-dist/9.);al=mix(al,vec3(.50,.45,.385),dk*.75);ro=mix(ro,.9,dk*.8);float film=.030*smoothstep(.35,.8,fbt(p*5.+1.));al+=film*vec3(.30,.27,.22);
 #endif
 N=normalize(N);float nv=max(dot(N,V),.012);
 vec3 pc=shc(vW);if(dist<30.)E*=clamp(shRatio(pc,N,Ng),.5,1.6);
 float co=carAO(vW,Ng);E*=co*ao;
 float s=lmS(vL,nr);float nl=max(dot(N,uSun),0.);if(s>.002)s*=dynSh(vW,Ng,igt(gl_FragCoord.xy));
 vec3 c=al*(E+uSunE*(nl/PI*s));
 vec3 dn=fwidth(N);float ra=ro*ro;ra=sqrt(min(1.,ra*ra+min(dot(dn,dn)*.35,.2)));float r2=sqrt(ra);
 vec2 ab=envBRDF(r2,nv);float F=.04*ab.x+ab.y;vec2 uv2=gl_FragCoord.xy*uRes.zw;float zf=linZ(gl_FragCoord.z);
 vec2 nb=N.xz*VARN;vec2 bump=vec2(dot(nb,uVx.xz)*nv*uRes.y/uRes.x,dot(nb,uVz.xz))*uFoc;
 vec3 rf;
 #if FLOOR==5
  rf=vec3(0.);
 #else
 if(uMirOn>.5&&r2<.62){rf=mirror(uv2,zf,r2,nv,bump);}else{vec3 R=reflect(-V,N);R.y=abs(R.y);rf=envBox(vW,R,r2)*uExp;}
 #endif
 vec3 cx=c*uExp+rf*F*mix(co,1.,.35)*ao;
 if(s*nl>.0){vec3 H=normalize(V+uSun);float nh=max(dot(N,H),0.),vh=max(dot(V,H),0.);float Fs=.04+.96*p5(1.-vh);cx+=uExp*uSunE*Fs*min(ggx(nh,nv,nl,max(ra,.10)),.55)*nl*s;}
 o=vec4(pack(cx),1.);
}
`;
// ----------------------------------------------------------------------------------------------------------- rugs with real tufts
export const RUG_FS = /* glsl */`
in vec3 vW;centroid in vec3 vN,vE;in vec2 vUv;centroid in vec2 vL;
uniform sampler2D tRug;uniform vec4 uRect,uRugA,uRugB;uniform vec3 uCam,uSun,uSunE; // uRugA: width, length (m), cell (m), pile (m)  uRugB: cos, sin, style, turn
layout(location=0) out vec4 o;
vec3 pat(vec2 u,vec2 gx,vec2 gy){vec2 t=uRugB.w>.5?vec2(1.-u.y,u.x):u;vec2 a=uRugB.w>.5?vec2(-gx.y,gx.x):gx,b=uRugB.w>.5?vec2(-gy.y,gy.x):gy;return textureGrad(tRug,uRect.xy+clamp(t,.002,.998)*uRect.zw,a*uRect.zw,b*uRect.zw).rgb;}
void main(){
 vec3 V=uCam-vW;float dist=length(V);V/=dist;vec3 Ng=normalize(vN),N=Ng;vec2 sz=uRugA.xy;vec2 p=vUv*8./8.*1.;p=vUv;vec2 m=p*sz;vec2 gx=dFdx(p),gy=dFdy(p);float cell=uRugA.z,pile=uRugA.w;float pxm=max(length(dFdx(m)),length(dFdy(m)));
 float det=sat(1.6-pxm/cell*1.7);vec3 al;float ao=1.;float hgt=.8;
 vec3 vl=vec3(V.x*uRugB.x+-V.z*uRugB.y*1.,V.y,-V.x*uRugB.y+-V.z*uRugB.x); // view in rug axes (x across, z along)
 if(det>.01&&Ng.y>.6){
  vec2 ro2=m;vec2 dir=-vl.xz/max(vl.y,.06);float t=0.;float top=1.;vec2 c=vec2(0.);bool hit=false;float stepz=1./14.;vec3 nn=vec3(0,1,0);float r0=igt(gl_FragCoord.xy);
  for(int i=0;i<14;i++){float z=1.-float(i)*stepz-r0*stepz*.9;vec2 q=(ro2+dir*(1.-z)*pile)/cell;vec2 ci=floor(q);vec2 hh=h22(ci+uRugA.x*13.);vec2 f=q-ci-.5-(hh-.5)*.42;float ht=.62+.38*h21(ci*1.3+5.);float rad=.62*sqrt(max(0.,1.-pow(z/ht,uRugB.z>1.5?5.:3.)));float d=length(f);if(z<ht&&d<rad){hit=true;c=ci;top=z/ht;nn=normalize(vec3(f.x*1.5,.35+top*.9,f.y*1.5));hgt=z;break;}}
  if(!hit){c=floor((ro2+dir*pile)/cell);top=.05;hgt=.0;}
  vec2 cu=(c+.5)*cell/sz;vec3 a1=pat(cu,vec2(0.),vec2(0.));vec2 fq=h22(c*3.1+1.);float fib=h21(floor((m+dir*(1.-hgt)*pile)/cell*7.)+c*7.);a1*=(.80+.36*fq.x)*(.86+.28*fib);float occ=mix(.24,1.,smoothstep(0.,.95,hgt));
  vec3 a0=pat(p,gx,gy);al=mix(a0,a1,det);ao=mix(1.,occ,det);vec3 nw=vec3(nn.x*uRugB.x-nn.z*uRugB.y,nn.y,-(nn.x*uRugB.y+nn.z*uRugB.x));N=normalize(mix(Ng,nw,det*.75));
 }else{al=pat(p,gx,gy);}
 al*=.93+.14*fbm2(m*5.);
 bool nr=lmNear(vL);vec3 E=lmE(vL,nr);E*=clamp(shRatio(shc(vW),N,vec3(0,1,0)),.55,1.4);E*=carAO(vW,vec3(0,1,0))*ao;
 float s=lmS(vL,nr);if(s>.002)s*=dynSh(vW,vec3(0,1,0),igt(gl_FragCoord.xy));float nl=sat(dot(N,uSun)*.72+.28*uSun.y);float nv=max(dot(N,V),.02);
 vec3 c=al*(E+uSunE*(nl/PI*s*mix(1.,ao,.8)));float rim=pow(sat(1.-dot(Ng,V)),3.);c+=al*(E*.55+uSunE*s*.035)*rim;
 o=vec4(pack(c*uExp),1.);
}
`;
// the hall as seen from the garden, wrapped on a ball like the garden is from the hall
export const HALL_VS = /* glsl */`in vec3 position;uniform mat4 projectionMatrix,viewMatrix;uniform vec3 uCam;out vec3 vD;void main(){vD=position-uCam;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
export const HALL_FS = /* glsl */`in vec3 vD;uniform float uExp;uniform vec3 uCam;uniform sampler2D tDoor;uniform vec4 uDoorC,uDoorA;layout(location=0) out vec4 o;
void main(){vec3 d=normalize(vD),a=uCam-uDoorC.xyz;float b=dot(a,d),k=dot(a,a)-uDoorC.w*uDoorC.w;vec3 q=normalize(a+d*(-b+sqrt(max(b*b-k,0.))));vec2 u=vec2(atan(-q.x,q.z)/uDoorA.x*.5+.5,(uDoorA.z-asin(clamp(q.y,-1.,1.)))/(uDoorA.z-uDoorA.y));vec3 g=textureLod(tDoor,clamp(u,.002,.998),0.).rgb;o=vec4(pack(g*g*uDoorA.w*1.5*uExp),1.);}`;
export const UNDER_FS = /* glsl */`uniform float uExp;layout(location=0) out vec4 o;void main(){o=vec4(pack(vec3(.020,.012,.007)*uExp),1.);}`; // what shows through a hairline gap between two floors
export const DEPTH_FS = /* glsl */`precision highp float;out vec4 o;void main(){o=vec4(1.);}`;
export const GLASS_FS = /* glsl */`
in vec3 vW;centroid in vec3 vN,vE;in vec2 vUv;centroid in vec2 vL;uniform vec3 uCam;uniform float uFrost;layout(location=0) out vec4 o;
void main(){vec3 V=normalize(uCam-vW),N=normalize(vN);if(dot(N,V)<0.)N=-N;float nv=max(dot(N,V),.02);if(uFrost>.5){vec3 c=(vec3(.62,.66,.72)*.55+vec3(.35,.38,.40)*vnoise(vW.xy*9.)*.25);o=vec4(pack(c*uExp),1.);return;}
 float F=.04+.96*p5(1.-nv);F=min(1.,F*1.9);vec3 R=reflect(-V,N);vec3 c=envBox(vW,R,.02);float d=.012+.03*smoothstep(.55,.9,fbm2(vW.xy*.7))*1.;c=c*F+vec3(.5,.47,.42)*d*.4;o=vec4(pack(c*uExp/max(F+d,.02))*1.,sat(F+d));}
`;
export const SKY_VS = /* glsl */`in vec3 position;uniform mat4 projectionMatrix,viewMatrix;out vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position*50.,1.);gl_Position=p.xyww*vec4(1.,1.,.999999,1.);}`;
export const SKY_FS = /* glsl */`in vec3 vD;uniform float uExp;uniform float uRaw;layout(location=0) out vec4 o;int hole=-1;
#ifdef DOOR
// the garden as seen from the front door, wrapped on a ball a few strides across, so it shifts as you drive past
uniform sampler2D tDoor;uniform vec4 uDoorC,uDoorA;
#ifndef OPENINGS
uniform vec3 uCam;
#endif
vec3 garden(vec3 c,vec3 d){vec3 a=c-uDoorC.xyz;float b=dot(a,d),k=dot(a,a)-uDoorC.w*uDoorC.w;vec3 q=normalize(a+d*(-b+sqrt(max(b*b-k,0.))));vec2 u=vec2(atan(q.x,-q.z)/uDoorA.x*.5+.5,(uDoorA.z-asin(clamp(q.y,-1.,1.)))/(uDoorA.z-uDoorA.y));vec3 g=textureLod(tDoor,clamp(u,.002,.998),0.).rgb;vec2 e=smoothstep(vec2(0.),vec2(.03),u)*smoothstep(vec2(1.),vec2(.97),u);return mix(sky(d)*.86,g*g*uDoorA.w,e.x*e.y)*.55;}
#endif
#ifdef OPENINGS
uniform vec3 uCam,uPo[OPENINGS],uPu[OPENINGS],uPv[OPENINGS];bool seen(vec3 d){for(int i=0;i<OPENINGS;i++){vec3 n=cross(uPu[i],uPv[i]);float k=dot(d,n);if(abs(k)<1e-6)continue;float t=dot(uPo[i]-uCam,n)/k;if(t<0.)continue;vec3 q=uCam+d*t-uPo[i];float a=dot(q,uPu[i])/dot(uPu[i],uPu[i]),b=dot(q,uPv[i])/dot(uPv[i],uPv[i]);if(a>-.06&&a<1.06&&b>-.06&&b<1.06){hole=i;return true;}}return false;}
#else
bool seen(vec3 d){return true;}
#endif
void main(){if(!seen(normalize(vD))){o=vec4(pack(vec3(.020,.013,.008)*uExp),1.);return;}vec3 c;
#ifdef DOOR
 #ifdef OPENINGS
 if(hole==DOOR)c=garden(uCam,normalize(vD));else c=sky(normalize(vD))*.86;
 #else
 c=garden(uCam*vec3(1.,-1.,1.),normalize(vD));
 #endif
#else
 c=sky(normalize(vD))*.86;
#endif
 o=uRaw>.5?vec4(c*uExp,1.):vec4(pack(c*uExp),1.);}`;
export const FULL_VS = /* glsl */`in vec3 position;out vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;

// ----------------------------------------------------------------------------------------------------------- lens
export const VOL_FS = /* glsl */`in vec2 vUv;uniform sampler2D tDepth;uniform sampler2DShadow tStat;uniform mat4 uStatM,uIVP;uniform vec3 uCam,uSun;uniform vec2 uNF;uniform float uFrame;layout(location=0) out vec4 o;
void main(){float d=textureLod(tDepth,vUv,0.).r;vec4 q=uIVP*vec4(vUv*2.-1.,d*2.-1.,1.);vec3 w=q.xyz/q.w;vec3 r=w-uCam;float L=length(r);r/=L;L=min(L,75.);const int N=12;float j=ign(gl_FragCoord.xy+uFrame*5.588238);float s=0.;
 for(int i=0;i<N;i++){float f=(float(i)+j)/float(N);float t=L*f*f;float dt=L*2.*f/float(N);vec4 p=uStatM*vec4(uCam+r*t,1.);vec3 c=p.xyz*.5+.5;if(all(greaterThan(c,vec3(0.)))&&all(lessThan(c,vec3(1.))))s+=textureLod(tStat,c,0.)*dt;}
 float cg=dot(r,uSun);const float g=.62;float ph=(1.-g*g)/pow(1.+g*g-2.*g*cg,1.5)*.0796;const float g2=-.25;ph+=(1.-g2*g2)/pow(1.+g2*g2-2.*g2*cg,1.5)*.02;o=vec4(s*ph*.1);}`;
export const BLUR_FS = /* glsl */`in vec2 vUv;uniform sampler2D tSrc,tDepth;uniform vec2 uDir;layout(location=0) out vec4 o;void main(){float d0=textureLod(tDepth,vUv,0.).r;vec4 s=vec4(0.);float w=0.;for(int i=-3;i<=3;i++){vec2 u=vUv+uDir*float(i);float d=textureLod(tDepth,u,0.).r;float k=exp(-float(i*i)*.14)*exp(-abs(d-d0)*900.*(1.-d0+.002)*60.);s+=textureLod(tSrc,u,0.)*k;w+=k;}o=s/w;}`;
// Every frame is drawn a fraction of a pixel to one side. This adds the frames up at the full size of the screen, following
// each surface (and each car) to where it was a frame ago, and throws away anything the new frame says cannot be there.
export const TAA_FS = /* glsl */`in vec2 vUv;uniform sampler2D tCur,tHist,tDepth;uniform vec4 uRes,uOut;uniform vec2 uJit;uniform mat4 uIVP,uPrev[8];uniform float uN,uK;layout(location=0) out vec4 o;
vec3 ycc(vec3 c){return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25)));}
vec3 rgb(vec3 c){float t=c.x-c.z;return vec3(t+c.y,c.x+c.z,t-c.y);}
vec3 past(vec2 uv){vec2 p=uv*uOut.xy,c=floor(p-.5)+.5,f=p-c;vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f);vec2 w12=w1+w2,t0=(c-1.)*uOut.zw,t3=(c+2.)*uOut.zw,t1=(c+w2/w12)*uOut.zw;
 float a=w12.x*w0.y,b=w0.x*w12.y,d=w12.x*w12.y,e=w3.x*w12.y,g=w12.x*w3.y;vec3 s=textureLod(tHist,vec2(t1.x,t0.y),0.).rgb*a+textureLod(tHist,vec2(t0.x,t1.y),0.).rgb*b+textureLod(tHist,t1,0.).rgb*d+textureLod(tHist,vec2(t3.x,t1.y),0.).rgb*e+textureLod(tHist,vec2(t1.x,t3.y),0.).rgb*g;return max(s/(a+b+d+e+g),vec3(0.));}
void main(){
 ivec2 hi=ivec2(uRes.xy)-1;vec2 q=vUv*uRes.xy+uJit;ivec2 i0=ivec2(floor(q));vec2 f=q-vec2(i0)-.5;vec3 m1=vec3(0.),m2=vec3(0.),s=vec3(0.),sw=vec3(0.),mn=vec3(9.),mx=vec3(-9.);float ws=0.,ww=0.,zb=2.;ivec2 kb=i0;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 k=clamp(i0+ivec2(x,y),ivec2(0),hi);vec3 c=ycc(texelFetch(tCur,k,0).rgb);vec2 d=vec2(x,y)-f;float d2=dot(d,d),w=exp(-d2*uK),v=exp(-d2*1.05);s+=c*w;ws+=w;sw+=c*v;ww+=v;m1+=c;m2+=c*c;mn=min(mn,c);mx=max(mx,c);if((x&1)==(y&1)){float z=texelFetch(tDepth,k,0).r;if(z<zb){zb=z;kb=k;}}}
 s/=ws;sw/=ww;float near=exp(-dot(f,f)*uK);vec2 cu=(vec2(kb)+.5-uJit)*uRes.zw;vec4 w=uIVP*vec4(cu*2.-1.,zb*2.-1.,1.);int id=min(int(texelFetch(tCur,kb,0).a*8.+.5),7);vec4 pc=uPrev[id]*vec4(w.xyz/w.w,1.);vec2 uv=vUv-cu+pc.xy/pc.w*.5+.5;
 float a=max(1./(uN+1.),mix(.045,.13,near));if(uN<.5||pc.w<=0.||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){o=vec4(rgb(sw),.4);return;}
 vec3 mu=m1/9.,sg=sqrt(max(m2/9.-mu*mu,vec3(0.)));float mv=length((uv-vUv)*uOut.xy);float qk=sat(mv*.4);vec3 lo=mix(mu-sg*2.2,max(mn,mu-sg*1.05),qk),up=mix(mu+sg*2.2,min(mx,mu+sg*1.05),qk);vec3 h=ycc(past(uv)),ce=.5*(lo+up),ex=.5*(up-lo)+4e-4,v=h-ce,r=abs(v/ex);float m=max(r.x,max(r.y,r.z));if(m>1.)h=ce+v/m;float rj=smoothstep(1.3,3.6,m)*sat(mv*.6);s=mix(s,sw,rj);a=mix(a,.55,rj);
 o=vec4(max(rgb(mix(h,s,a)),vec3(0.)),1.-rj*.6);}`;
// circle of confusion in half-res pixels, signed: near is negative
export const COC_FS = /* glsl */`in vec2 vUv;uniform sampler2D tSrc,tDepth;uniform vec2 uNF,uPx;uniform vec4 uLens;layout(location=0) out vec4 o;
float lin(float d){return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));}
float coc(float z){float c=uLens.y*(z-uLens.x)/max(z,.05);return clamp(c,-uLens.z,uLens.w);}
void main(){vec3 s=vec3(0.);float w=0.,cm=1e3;for(int i=0;i<4;i++){vec2 u=vUv+(vec2(i&1,i>>1)-.5)*uPx;vec3 c=unpack(textureLod(tSrc,u,0.).rgb);float k=1./(1.+lum(c)*.35);s+=c*k;w+=k;float q=coc(lin(textureLod(tDepth,u,0.).r));cm=min(cm,q);}o=vec4(s/w,cm);}`;
export const BOKEH_FS = /* glsl */`in vec2 vUv;uniform sampler2D tSrc;uniform vec2 uPx;uniform vec4 uLens;uniform float uTaps;layout(location=0) out vec4 o;
void main(){vec4 c=textureLod(tSrc,vUv,0.);float mx=max(uLens.z,uLens.w);vec3 bg=c.rgb;float bw=1.;vec3 fg=vec3(0.);float fw=0.;float cc=c.a;float r0=ign(gl_FragCoord.xy)*6.2832;int N=int(uTaps);
 for(int i=0;i<N;i++){float r=sqrt((float(i)+.6)/float(N)),a=float(i)*2.39996+r0;vec2 of=vec2(cos(a),sin(a))*r*mx;vec4 s=textureLod(tSrc,vUv+of*uPx,0.);float d=r*mx;
  float b=sat(max(0.,min(cc,s.a))-d+1.);if(s.a>cc+1.)b=sat(max(0.,min(cc,s.a))-d+1.);bg+=s.rgb*b;bw+=b;float f=sat(-s.a-d+1.)*step(.8,-s.a);fg+=s.rgb*f;fw+=f;}
 bg/=bw;float n=float(N);float al=sat(fw*2.2/n*pow(max(mx,1.)/max(1.,uLens.z),2.)*1.);fg=fw>0.?fg/fw:bg;o=vec4(mix(bg,fg,al),max(al,sat((abs(cc)-.45)*.9)));}`;
export const TENT_FS = /* glsl */`in vec2 vUv;uniform sampler2D tSrc;uniform vec2 uPx;layout(location=0) out vec4 o;void main(){vec4 s=textureLod(tSrc,vUv,0.)*2.;s+=textureLod(tSrc,vUv+uPx*vec2(.7,.7),0.)+textureLod(tSrc,vUv+uPx*vec2(-.7,.7),0.)+textureLod(tSrc,vUv+uPx*vec2(.7,-.7),0.)+textureLod(tSrc,vUv+uPx*vec2(-.7,-.7),0.);o=s/6.;}`;
export const METER_FS = /* glsl */`in vec2 vUv;uniform sampler2D tSrc;layout(location=0) out vec4 o;void main(){float s=0.;for(int y=0;y<4;y++)for(int x=0;x<4;x++){vec2 u=vUv+(vec2(x,y)-1.5)/4./vec2(32.,18.);s+=clamp(log2(lum(unpack(textureLod(tSrc,u,0.).rgb))+.003),-8.,2.6);}o=vec4(s/16.);}`;
export const ADAPT_FS = /* glsl */`uniform sampler2D tSrc,tPrev;uniform float uK,uKey;layout(location=0) out vec4 o;void main(){float s=0.,w=0.,s2=0.,w2=0.;for(int y=0;y<18;y++)for(int x=0;x<32;x++){vec2 u=(vec2(x,y)+.5)/vec2(32.,18.);vec2 d=u-vec2(.5,.40),e=u-vec2(.5,.31);float l=texelFetch(tSrc,ivec2(x,y),0).r,k=.25+exp(-dot(d*d,vec2(5.,9.))),q=exp(-dot(e*e,vec2(26.,44.)));s+=l*k;w+=k;s2+=l*q;w2+=q;}float t=uKey-s/w;t=t<0.?max(t*.90,-3.):min(t*.55,.9);
 // and never so bright that the car in the middle loses its colour in a patch of sun
 t=min(t,max(uKey+1.05-s2/w2,-3.));float p=log2(max(texelFetch(tPrev,ivec2(0),0).r,1e-3));o=vec4(exp2(mix(p,t,t<p||uK>.99?uK:uK*.45)));}`;
export const DOWN_FS = /* glsl */`in vec2 vUv;uniform sampler2D tSrc;uniform vec2 uPx;uniform float uFirst;uniform sampler2D tAuto;layout(location=0) out vec4 o;vec3 g(vec2 d){vec3 c=textureLod(tSrc,vUv+d*uPx,0.).rgb;if(uFirst>.5){c*=texelFetch(tAuto,ivec2(0),0).r;c=min(c,vec3(60.));float l=lum(c);c*=max(l-1.15,0.)/(l+.6);}return c;}
void main(){vec3 a=g(vec2(-1,-1))+g(vec2(1,-1))+g(vec2(-1,1))+g(vec2(1,1));if(uFirst<.5){o=vec4(a*.25,1.);return;}vec3 b=g(vec2(-2,0))+g(vec2(2,0))+g(vec2(0,-2))+g(vec2(0,2));o=vec4(a*.17+b*.05+g(vec2(0.))*.12,1.);}`;
export const UP_FS = /* glsl */`in vec2 vUv;uniform sampler2D tSrc,tAdd;uniform vec2 uPx;uniform float uMix;layout(location=0) out vec4 o;void main(){vec3 s=textureLod(tSrc,vUv+vec2(-.5,-.5)*uPx,0.).rgb+textureLod(tSrc,vUv+vec2(.5,-.5)*uPx,0.).rgb+textureLod(tSrc,vUv+vec2(-.5,.5)*uPx,0.).rgb+textureLod(tSrc,vUv+vec2(.5,.5)*uPx,0.).rgb;o=vec4(textureLod(tAdd,vUv,0.).rgb+s*.25*uMix,1.);}`;
export const FINAL_FS = /* glsl */`in vec2 vUv;uniform sampler2D tSrc,tDof,tBloom,tVol,tDepth,tAuto,tMask;uniform vec4 uRes,uOut,uLens;uniform float uSharp;uniform vec2 uNF;uniform mat4 uReproj;uniform vec3 uVolC;uniform float uTime,uDof,uBloom,uBlur,uGrain,uVig,uFade,uSat,uHud;layout(location=0) out vec4 o;
float lin(float d){return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));}
vec3 crisp(vec2 u){ivec2 p=clamp(ivec2(u*uOut.xy),ivec2(1),ivec2(uOut.xy)-2);vec4 e4=texelFetch(tSrc,p,0);vec3 e=e4.rgb,b=texelFetch(tSrc,p+ivec2(0,-1),0).rgb,d=texelFetch(tSrc,p+ivec2(-1,0),0).rgb,f=texelFetch(tSrc,p+ivec2(1,0),0).rgb,h=texelFetch(tSrc,p+ivec2(0,1),0).rgb;
 vec3 mn=min(e,min(min(b,d),min(f,h))),mx=max(e,max(max(b,d),max(f,h)));vec3 am=sqrt(sat(min(mn,1.-mx)/max(mx,vec3(1e-4))));float w=mix(.16,-am.g*uSharp,e4.a);return max((e+(b+d+f+h)*w)/(1.+4.*w),vec3(0.));} // edges get crisper, flat areas and existing outlines are left alone
vec3 hdr(vec2 u){vec3 c=unpack(textureLod(tSrc,u,0.).rgb);return c;}
vec3 dofx(vec2 u,vec3 c){if(uDof>.5){vec4 d=textureLod(tDof,u,0.);float z=lin(textureLod(tDepth,u,0.).r);float k=uLens.y*(z-uLens.x)/max(z,.05);float a=smoothstep(.35,1.3,abs(k));a=max(a,d.a>.0?smoothstep(.02,.5,d.a)*step(z,uLens.x*30.)*(k<0.?1.:0.):0.);a=max(a,sat(d.a*1.4-.4)*step(k,.8));c=mix(c,d.rgb,sat(a));}return c;}
vec3 film(vec3 x){ // filmic curve with a soft shoulder, a little crosstalk so highlights go to cream not neon
 const mat3 A=mat3(.842,.0423,.0423,.0784,.8786,.0784,.0792,.0792,.8791);x=A*x;x=max(x,1e-6);vec3 a=x*(x*2.35+.074);vec3 b=x*(x*2.25+.62)+.134;x=a/b;const mat3 B=mat3(1.1965,-.0528,-.0529,-.0980,1.1519,-.0980,-.0990,-.0989,1.1510);return sat(B*x);}
void main(){vec2 u=vUv;vec2 q=u-.5;float r2=dot(q*vec2(uRes.x*uRes.w,1.),q*vec2(uRes.x*uRes.w,1.));
 vec3 c;if(uBlur>.001){float z=textureLod(tDepth,u,0.).r;vec4 p=uReproj*vec4(u*2.-1.,z*2.-1.,1.);vec2 pv=p.xy/p.w*.5+.5;vec2 v=(u-pv)*uBlur;float l=length(v*uRes.xy);float car=step(.94,textureLod(tMask,u,0.).a);v*=min(1.,uRes.y*.020/max(l,1e-3))*car;l=length(v*uRes.xy);
  if(l>1.2){float j=ign(gl_FragCoord.xy)-.5;c=vec3(0.);float w=0.;for(int i=0;i<7;i++){vec2 s=u+v*((float(i)+j+.5)/7.-.5);float k=textureLod(tMask,s,0.).a>.94?1.:.02;c+=hdr(s)*k;w+=k;}c/=w;}else c=unpack(crisp(u));}
 else c=unpack(crisp(u));
 c=dofx(u,c);
 c+=textureLod(tVol,u,0.).r*uVolC;c*=texelFetch(tAuto,ivec2(0),0).r;c+=textureLod(tBloom,u,0.).rgb*uBloom;c*=vec3(.945,1.,1.125);
 c*=mix(1.,1./(1.+r2*r2*2.2+r2*.35),uVig);if(uHud>0.){vec2 as=vec2(uRes.x*uRes.w,1.);float k=max(max(1.-length(u*as/vec2(.62,.42)),1.-length((vec2(1.,0.)-u)*as/vec2(.50,.34))),1.-length((vec2(0.,1.)-u)*as/vec2(.52,.24)));c*=1.-.62*smoothstep(0.,.9,k)*uHud;}c=film(c);
 float L=lum(c);c=mix(vec3(L),c,uSat);c=mix(c*vec3(.985,1.0,1.03),c*vec3(1.018,1.002,.965),smoothstep(.05,.75,L)); // cool shadows, warm lights
 c=pow(c,vec3(1./2.2));float g=h21(gl_FragCoord.xy+fract(uTime)*vec2(311.,173.))+h21(gl_FragCoord.xy*1.7+fract(uTime*1.3)*97.)-1.;c+=g*uGrain*(.35+.65*(1.-abs(L*2.-.7)));c+=(ign(gl_FragCoord.xy)-.5)/255.;o=vec4(c*uFade,1.);}`;

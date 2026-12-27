// The hero dust's shaders. Every particle's place on the screen is measured in stage units: from the centre of
// .hero-stage, in halves of its height, so the page can put the stage anywhere at any size (uScr).
export const TRAIL = 14;

export const common = (bones) => /* glsl */ `
precision highp float; precision highp int;
uniform mat4 uBones[${bones}];
uniform vec4 uTrail[${TRAIL}];
uniform vec4 uScr;
uniform float uTime, uBurst;
mat4 skinM(vec4 i, vec4 w){ return uBones[int(i.x+.5)]*w.x+uBones[int(i.y+.5)]*w.y+uBones[int(i.z+.5)]*w.z+uBones[int(i.w+.5)]*w.w; }
float h1(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
/** How stirred a point of the stage is, 0 to 1, by where the pointer is and has just been, and which way it's pushed. */
float stirred(vec2 s, out vec2 push){ float e=0.; push=vec2(0.);
  for(int i=0;i<${TRAIL};i++){ vec2 d=s-uTrail[i].xy; float l=length(d); float f=uTrail[i].z*(1.-smoothstep(uTrail[i].w*.12,uTrail[i].w,l)); e=max(e,f); push+=d/(l+.02)*f; }
  return e; }
`;

/** The samples, one texel a particle: P place and muscle, N normal and baked shade, I and W its bones, R its luck. */
const samples = `uniform sampler2D tP,tN,tI,tW,tR,tOff,tVel; uniform float uHeat[24]; uniform vec3 uClay,uAcc,uHot,uGlow,uCam; uniform float uPx,uYaw;
vec3 cam(vec3 d){ float c=cos(uYaw),s=sin(uYaw); return normalize(vec3(c*d.x+s*d.z,d.y,c*d.z-s*d.x)); }`;

const flow = /* glsl */ `
vec3 flow(vec3 p){
  vec3 a=vec3(sin(p.y*1.7+uTime*.31)+cos(p.z*2.3-uTime*.23), sin(p.z*1.9+uTime*.27)+cos(p.x*2.1+uTime*.19), sin(p.x*1.6-uTime*.29)+cos(p.y*2.4+uTime*.21));
  p=p.yzx*2.13+a*.6;
  vec3 b=vec3(sin(p.y*1.9-uTime*.5)+cos(p.z*1.7+uTime*.4), sin(p.z*2.2+uTime*.45)+cos(p.x*1.8-uTime*.35), sin(p.x*2.1+uTime*.38)+cos(p.y*1.6-uTime*.42));
  return a*.6+b*.5; }
`;

export const full = `in vec3 position; void main(){ gl_Position=vec4(position,1.); }`;

/**
 * One step of the dust: each particle is held to its place on the moving body by a spring that loosens where the
 * pointer stirs it (uReach is how far it may fly, 1 as designed) and tightens again after.
 */
export const simulate = (bones) => `${common(bones)}${samples}${flow}
uniform float uDt; uniform mat4 uVP; uniform vec3 uRight,uUp; uniform vec2 uPush;
layout(location=0) out vec4 oOff; layout(location=1) out vec4 oVel;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 P=texelFetch(tP,p,0),off=texelFetch(tOff,p,0),vel=texelFetch(tVel,p,0);
  float r=texelFetch(tR,p,0).x, r2=fract(r*57.31), r3=fract(r*913.7);
  vec3 home=(skinM(texelFetch(tI,p,0),texelFetch(tW,p,0))*vec4(P.xyz,1.)).xyz;
  vec4 c=uVP*vec4(home+off.xyz,1.), ch=uVP*vec4(home,1.); vec2 s=c.xy/c.w*uScr.xy+uScr.zw, sh=ch.xy/ch.w*uScr.xy+uScr.zw;
  vec2 push,ph; float e=stirred(s,push), eh=stirred(sh,ph), n=vnoise(P.xyz*16.);
  eh=smoothstep(.12+n*.34,.42+n*.34,eh);
  float burst=smoothstep(n*.75,n*.75+.25,uBurst);
  float loose=max(off.w*exp(-uDt*mix(1.4,3.,r2)),max(eh,burst));
  float l=smoothstep(0.,.55,loose), wt=mix(.25,1.75,r*r);
  vec3 f=(uRight*push.x+uUp*push.y)*e*l*2.5*wt + (uRight*uPush.x+uUp*uPush.y)*e*l*.8*wt + flow((home+off.xyz)*2.3)*l*mix(.7,2.6,r3) + vec3(0.,.4,0.)*l*wt + normalize(uCam-home)*(r3-.4)*e*l*2.6;
  float k=mix(90.,2.9,l), d=mix(17.,2.7,l);
  vec3 v=vel.xyz+(f-off.xyz*k-vel.xyz*d)*uDt; v*=min(1.,4./(length(v)+1e-4));
  oOff=vec4(off.xyz+v*uDt,loose); oVel=vec4(v,l); }`;

export const dustVertex = (bones) => `${common(bones)}${samples}
uniform mat4 viewMatrix,projectionMatrix; in vec2 id; out vec4 vC;
vec3 tone(float m, float ao, vec3 n, vec3 v){ float heat=uHeat[int(m+.5)];
  vec3 base=m>20.5?uClay*.2:(m>19.5?uClay*.8:mix(uClay,uAcc*1.25,heat));
  vec3 key=cam(vec3(-.7,.75,.5)), rimL=cam(vec3(.95,.2,-.35)), rimR=cam(vec3(-.8,.1,-.75));
  float d=max((dot(n,key)+.2)/1.2,0.); d*=d; float rim=pow(1.-max(dot(n,v),0.),2.5), sp=pow(max(dot(n,normalize(key+v)),0.),36.);
  return base*(d*2.3+.11)*mix(.22,1.,ao) + base*heat*.95*mix(.4,1.,ao) + uGlow*(pow(max(dot(n,rimL),0.),1.6)*1.5+pow(max(dot(n,rimR),0.),1.6)*1.1)*(.2+rim) + vec3(sp)*.35*ao*(m>20.5?.4:1.); }
void main(){ ivec2 p=ivec2(id+.5); vec4 P=texelFetch(tP,p,0),N=texelFetch(tN,p,0),off=texelFetch(tOff,p,0); float r=texelFetch(tR,p,0).x,r2=fract(r*57.31);
  mat4 M=skinM(texelFetch(tI,p,0),texelFetch(tW,p,0)); vec3 pos=(M*vec4(P.xyz,1.)).xyz+off.xyz, n=normalize(mat3(M)*N.xyz), v=normalize(uCam-pos);
  float far=length(off.xyz), away=smoothstep(.004,.07,far); vec3 c=tone(P.w,N.w,n,v);
  float a=mix(smoothstep(-.05,.22,dot(n,v)),1.,away);
  c=mix(c,mix(uAcc,uHot,pow(r2,3.))*mix(.34,3.4,pow(r,10.)),away*.82);
  a*=mix(1.,(1.-smoothstep(.5,1.5,far))*mix(.35,1.,r2),away);
  vec4 q=viewMatrix*vec4(pos,1.); gl_Position=projectionMatrix*q;
  gl_PointSize=max(1.,uPx*mix(1.1,1.7,r2)*mix(1.,mix(.7,2.6,pow(r,9.)),away)/-q.z); vC=vec4(c,a); if(a<.01) gl_Position=vec4(2.,2.,2.,1.); }`;

export const dustFragment = `precision highp float; in vec4 vC; out vec4 o; void main(){ float d=length(gl_PointCoord-.5); float a=vC.a*smoothstep(.5,.28,d); o=vec4(vC.rgb*a,a); }`;

/** The body itself, unseen: it hides the dust on its far side, and opens where it's stirred. */
export const bodyVertex = (bones) => `${common(bones)} uniform mat4 viewMatrix,projectionMatrix; in vec3 position,normal; in vec4 aI,aW; out vec3 vR; out vec4 vP;
void main(){ vR=position; vP=projectionMatrix*viewMatrix*vec4((skinM(aI,aW)*vec4(position-normal*.004,1.)).xyz,1.); gl_Position=vP; }`;
export const bodyFragment = (bones) => `${common(bones)} in vec3 vR; in vec4 vP; out vec4 o;
void main(){ vec2 push; float e=max(stirred(vP.xy/vP.w*uScr.xy+uScr.zw,push),uBurst*1.05); if(e>.13+(vnoise(vR*16.)*.62+vnoise(vR*47.)*.38)*.62) discard; o=vec4(0.); }`;

export const motesVertex = `precision highp float; in vec3 position; uniform mat4 viewMatrix,projectionMatrix; uniform float uTime,uPx; out float a;
void main(){ vec3 p=position; float s=fract(p.x*7.13+p.z*3.7); p+=vec3(sin(uTime*.11+s*40.),sin(uTime*.13+s*90.),cos(uTime*.09+s*60.))*.22; p.y=mod(p.y+uTime*.02*s+.3,3.)-.3;
  vec4 q=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; gl_PointSize=uPx*mix(.8,3.2,s*s*s)/-q.z; a=mix(.05,.35,s*s)*(.6+.4*sin(uTime*.8+s*70.)); }`;
export const motesFragment = `precision highp float; in float a; uniform vec3 uHot; out vec4 o; void main(){ float d=length(gl_PointCoord-.5); o=vec4(uHot,a*smoothstep(.5,0.,d)); }`;

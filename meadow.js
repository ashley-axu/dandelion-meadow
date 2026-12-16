// Dandelion meadow. Click the grass to plant, click a seed head to blow it away, or blow at the screen with the mic on.
// The mic is only used to sense breath; nothing is recorded or sent. Needs three.min.js (r147) on the page.
"use strict";
const THREE_URL = "three.min.js";
function loadThree() {
  const w = window;
  if (w.THREE && w.THREE.WebGLRenderer) return Promise.resolve(w.THREE);
  if (w.__snowGlobeThree) return w.__snowGlobeThree;
  w.__snowGlobeThree = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = THREE_URL;
    s.async = true;
    s.onload = () => resolve(w.THREE);
    s.onerror = (e) => {
      w.__snowGlobeThree = null;
      reject(e);
    };
    document.head.appendChild(s);
  });
  return w.__snowGlobeThree;
}
const CAM_Z = 9.5;
const GLSL_COMMON = (
  /* glsl */
  `
uniform float uT,uCalm,uBlow,uHill; uniform vec3 uFog; uniform vec4 uPtr; uniform vec4 uLocal; uniform vec2 uLocalDir;
const vec3 SUN=vec3(-.52,.5,-.69);
float ground(vec2 p){float d=${CAM_Z.toFixed(1)}-p.y;float k=smoothstep(13.,40.,d);return k*uHill*(1.5+.95*sin(p.x*.085+1.1)+.45*sin(p.x*.21+p.y*.12));}
vec2 windAt(vec2 p){
  float a=sin(p.x*.38+p.y*.22-uT*1.15)*.55+sin(p.x*.83-p.y*.51-uT*1.9)*.28+sin(p.x*1.9+p.y*1.3-uT*3.1)*.12;
  vec2 w=vec2(1.,.22)*(.13+.2*a)*uCalm;
  vec2 c=p-vec2(0.,${CAM_Z.toFixed(1)}+1.5);float d=length(c);
  w+=c/d*uBlow*(1.15/(1.+d*.035))*(.78+.3*sin(uT*17.+p.x*2.3+p.y*1.7)+.14*sin(uT*29.+p.x*5.));
  vec2 q=p-uPtr.xy;float g=exp(-dot(q,q)/(uPtr.z*uPtr.z));w+=normalize(q+1e-4)*g*uPtr.w;
  vec2 l=p-uLocal.xy;float m=exp(-dot(l,l)/(uLocal.z*uLocal.z));w+=uLocalDir*m*uLocal.w*(.8+.3*sin(uT*21.+p.x*3.));
  return w;}
`
);
const GRASS_VS = (
  /* glsl */
  `
attribute vec4 aP; attribute vec4 aQ; uniform float uHW; varying float vT,vD,vR,vS;varying vec2 vW;varying float vX,vG;
${GLSL_COMMON}
void main(){
  float t=position.y, d=aP.y; vec2 b=vec2(aP.x*(d*uHW*1.12+1.2),${CAM_Z.toFixed(1)}-d);
  float patchy=sin(b.x*.55+b.y*.35)*.5+sin(b.x*1.3-b.y*.9+2.)*.5;
  float H=aP.w*(1.+.2*patchy)*(1.+smoothstep(14.,44.,d)*.5);
  vec2 lean=vec2(cos(aQ.w),sin(aQ.w))*aQ.x;
  vec2 wi=windAt(b);vG=wi.x;vec2 o=(lean+wi*(.75+.5*aQ.y)); float L=length(o); o*=1.15/(1.+.55*L); L=length(o);
  float c=t*t*(1.-.15*t);
  vec3 p=vec3(b.x,ground(b),b.y);
  p.xz+=o*c*H; p.y+=H*t*(1.-.34*L*L*t);
  float w=aQ.z*(1.-pow(t,1.7))*(1.+d*.055);
  vec2 side=vec2(cos(aP.z),sin(aP.z)*.6);
  p.xz+=side*position.x*w;
  vT=t;vD=d;vR=aQ.y;vS=sin(aP.z);vW=b;vX=position.x*2.;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}
`
);
const GRASS_FS = (
  /* glsl */
  `
varying float vT,vD,vR,vS;varying vec2 vW;varying float vX,vG;
${GLSL_COMMON}
void main(){
  float patchy=sin(vW.x*.31+vW.y*.43)*.5+sin(vW.x*.77-vW.y*.21+1.3)*.5;
  vec3 root=vec3(.035,.085,.02), mid=mix(vec3(.13,.29,.045),vec3(.22,.36,.06),vR), tip=mix(vec3(.36,.53,.12),vec3(.60,.66,.22),vR*vR);
  mid*=.92+.16*patchy; tip=mix(tip,vec3(.50,.60,.15),.35*patchy+.2);
  vec3 c=mix(root,mid,smoothstep(0.,.5,vT)); c=mix(c,tip,smoothstep(.4,1.,vT)*.85);
  c*=.82+.3*vS*vX+.14*vS;                                   // folded blade: one half lit
  c+=vec3(.20,.22,.04)*pow(vT,2.5)*(.35+.65*vR)*.55;        // sun through the tips
  if(vR>.965)c=mix(c,vec3(.66,.58,.30),.65*smoothstep(.1,.6,vT)); // a few dry blades
  float sunp=smoothstep(-.35,.75,sin(vW.x*.42+vW.y*.16+.6)*.6+sin(vW.x*.19-vW.y*.52+2.1)*.6); // dappled sun
  c*=mix(vec3(.66,.74,.72),vec3(1.22,1.13,.92),sunp);
  c+=vec3(.16,.17,.05)*smoothstep(.12,.34,vG)*smoothstep(.35,1.,vT);   // gusts run over the field as light
  c=mix(c,uFog,smoothstep(9.,46.,vD)*.8);
  c*=mix(.72,1.,smoothstep(3.5,8.5,vD));
  gl_FragColor=vec4(c,1.);}
`
);
const SEED_VS = (
  /* glsl */
  `
attribute vec2 aUv; attribute float aPart; attribute vec3 aDir; attribute float aRnd;
#ifdef FLY
attribute vec4 aPos; attribute float aFade;
#else
attribute float aOn; uniform float uOpen,uR; uniform vec2 uShake;
#endif
varying vec2 vUv;varying float vPart,vA,vL,vY;
${GLSL_COMMON}
void main(){
  vec3 n=aDir; vec3 p=position; float s,f=1.;
  #ifdef FLY
    s=aPos.w; f=aFade;
  #else
    n=normalize(mix(vec3(aDir.x*.16,1.,aDir.z*.16),aDir,smoothstep(0.,1.,uOpen)));
    n=normalize(n+vec3(uShake.x,0.,uShake.y)*(.6+.8*aRnd)*sin(uT*(22.+aRnd*15.)+aRnd*40.));
    s=uR*aOn*(.93+.12*aRnd)*mix(.55,1.,uOpen);
    if(aPart<.5){float fold=mix(.12,1.,smoothstep(.3,1.,uOpen));p.xz*=fold;p.y=mix(.72+(p.y-.72)*1.8,p.y,fold);}
  #endif
  vec3 u=normalize(cross(n,abs(n.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))),v=cross(n,u);
  float a=aRnd*40.;vec3 e1=u*cos(a)+v*sin(a),e2=cross(n,e1);
  vec3 q=(e1*p.x+n*p.y+e2*p.z)*s;
  #ifdef FLY
    vec4 wp=vec4(aPos.xyz+q,1.); vec3 wn=n;
  #else
    vec4 wp=modelMatrix*vec4(q,1.); vec3 wn=normalize(mat3(modelMatrix)*n);
  #endif
  vUv=aUv;vPart=aPart;vY=p.y;vA=f;
  #ifdef FLY
    vL=.92;
  #else
    vec3 V=normalize(cameraPosition-wp.xyz);
    vL=.60+.32*smoothstep(-.7,.9,dot(wn,SUN))+.16*smoothstep(-.2,.9,wn.y)-.12*smoothstep(.2,-1.,dot(wn,V));
  #endif
  gl_Position=projectionMatrix*viewMatrix*wp;}
`
);
const SEED_FS = (
  /* glsl */
  `
uniform sampler2D uHair; varying vec2 vUv;varying float vPart,vA,vL,vY;
void main(){
  if(vPart<.5){
    float a=texture2D(uHair,vUv).a; a=min(1.,a*1.2)*vA; if(a<.012)discard;
    gl_FragColor=vec4(mix(vec3(.80,.86,.74),vec3(1.,.995,.97),clamp(vL,0.,1.))*(.72+.3*vL),a);
  } else if(vPart<1.5) gl_FragColor=vec4(vec3(.83,.84,.70)*vL,.62*vA);
  else gl_FragColor=vec4(mix(vec3(.27,.20,.10),vec3(.50,.40,.24),vUv.x)*(.6+.5*vL),vA);}
`
);
const PETAL_VS = (
  /* glsl */
  `
attribute vec3 aF; uniform float uOpen,uR; varying vec2 vUv;varying float vF,vL,vRn;
${GLSL_COMMON}
void main(){
  float k=aF.x,t=position.y;                                // k 0 centre .. 1 rim
  float o=smoothstep(0.,1.,clamp(uOpen*1.35-.35*(1.-k),0.,1.));
  float th=mix(.03+.10*k,acos(clamp(1.-k*.98,-1.,1.))*.97+.2*(aF.z-.5),o);
  float bend=mix(-.12,mix(.05,.5,k*k),o);
  float len=mix(.74,1.,k)*mix(.62,1.,o)*(.86+.24*aF.z);
  float a=aF.y; vec3 rd=vec3(cos(a),0.,sin(a)),sd=vec3(-sin(a),0.,cos(a));
  // integrate a gentle arc
  float ph=th+bend*t*.5; vec3 c=(vec3(0.,1.,0.)*cos(ph)+rd*sin(ph))*t*len;
  vec3 p=rd*mix(.07,.2,o)*sqrt(k)+vec3(0.,.08*(1.-k)*o,0.)+c;
  float w=mix(.050,.092,k)*(1.-.2*t)*(1.-.75*pow(t,9.))*mix(.6,1.,o);
  vec3 nn=normalize(-rd*cos(ph)+vec3(0.,1.,0.)*sin(ph));
  p+=sd*position.x*w*2.+nn*(position.x*position.x*4.)*.018;
  vec4 wp=modelMatrix*vec4(p*uR,1.); vec3 n=normalize(mat3(modelMatrix)*nn);
  vL=.82+.26*dot(n,normalize(vec3(-.4,.8,.35)))+.1*position.x*2.*sin(a);
  vUv=vec2(position.x+.5,t);vF=k;vRn=aF.z; gl_Position=projectionMatrix*viewMatrix*wp;}
`
);
const PETAL_FS = (
  /* glsl */
  `
varying vec2 vUv;varying float vF,vL,vRn;
void main(){
  vec3 c=mix(vec3(.96,.63,.02),vec3(1.,.86,.10),smoothstep(.1,.85,vF*.6+vUv.y*.5));
  c=mix(c,vec3(1.,.92,.28),.35*vRn*vUv.y); c*=mix(.50,1.,smoothstep(.15,.85,vUv.y))*vL;
  c*=.94+.06*cos((vUv.x-.5)*18.); gl_FragColor=vec4(c,1.);}
`
);
const BRACT_VS = (
  /* glsl */
  `
attribute vec3 aF; uniform float uBr,uR; varying float vT,vL,vO;
${GLSL_COMMON}
void main(){
  float t=position.y,a=aF.y,outer=aF.x;
  float th=outer>.5?mix(1.3,2.75,uBr):mix(.16,mix(1.35,2.55,smoothstep(.5,1.,uBr)),smoothstep(0.,.5,uBr));
  vec3 rd=vec3(cos(a),0.,sin(a)),sd=vec3(-sin(a),0.,cos(a));
  float ph=th-.25*t+aF.z*.2; float len=outer>.5?.36:.52;
  vec3 p=rd*(.13+.07*sin(3.14*t)*(1.-uBr))+(vec3(0.,1.,0.)*cos(ph)+rd*sin(ph))*t*len+vec3(0.,-.05,0.);
  p+=sd*position.x*.15*(1.-pow(t,1.8));
  vT=t;vO=outer;vL=.75+.3*position.x+.25*sin(ph);
  gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(p*uR,1.);}
`
);
const BRACT_FS = (
  /* glsl */
  `
uniform float uDry;varying float vT,vL,vO;void main(){vec3 c=mix(vec3(.30,.44,.15),vec3(.46,.58,.26),vT);c=mix(c,vec3(.42,.36,.24),smoothstep(.8,1.,vT)*.6);c=mix(c,vec3(.40,.31,.15),uDry);gl_FragColor=vec4(c*vL,1.);}
`
);
const STEM_VS = (
  /* glsl */
  `
uniform vec3 uTip; uniform float uW; varying float vT;varying vec3 vN;
void main(){float t=position.y;float r=uW*(1.15-.3*t);vec3 p=vec3(position.x*r,uTip.y*t,position.z*r);p.xz+=uTip.xz*t*t;
 vT=t;vN=vec3(position.x,0.,position.z);gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(p,1.);}
`
);
const STEM_FS = (
  /* glsl */
  `
uniform float uDry;varying float vT;varying vec3 vN;void main(){vec3 n=normalize(vN);vec3 c=mix(vec3(.34,.30,.12),vec3(.47,.60,.24),smoothstep(0.,.45,vT));c=mix(c,vec3(.48,.39,.19),uDry);
 c*=.62+.45*smoothstep(-.6,.9,dot(n,normalize(vec3(-.8,0.,.45))))+.18*pow(1.-abs(n.z),2.);c*=mix(.35,1.,smoothstep(.05,.45,vT));gl_FragColor=vec4(c,1.);}
`
);
const CORE_VS = (
  /* glsl */
  `varying vec3 vP;varying vec3 vN;void main(){vP=position;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
);
const CORE_FS = (
  /* glsl */
  `
uniform float uDry;varying vec3 vP;varying vec3 vN;void main(){vec3 p=normalize(vP);float la=acos(clamp(p.y,-1.,1.));float row=floor(la*7.);float lo=atan(p.z,p.x)/6.2832;
 float n=max(3.,floor(44.*sin((row+.5)/7.)));vec2 g=vec2(fract(lo*n+row*.5)-.5,fract(la*7.)-.5);float dot_=smoothstep(.36,.2,length(g));
 vec3 c=mix(vec3(.90,.89,.78),vec3(.50,.40,.28),dot_*.75);c=mix(c,vec3(.50,.41,.25),uDry*.8);c*=.66+.36*smoothstep(-.6,.9,dot(vN,normalize(vec3(-.5,.8,.3))));gl_FragColor=vec4(c,1.);}
`
);
const LOOK = { y: 5.4, aim: 0.75, hill: 1, fog: [0.46, 0.6, 0.2], far: 34 };
function mountMeadow(T, canvas, opts) {
  var _a, _b, _c, _d;
  const TAU = Math.PI * 2;
  const GOLD = Math.PI * (3 - Math.sqrt(5));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const look = LOOK;
  const size = clamp((_a = opts.size) != null ? _a : 1, 0.4, 2.5);
  const mature = (_b = opts.mature) != null ? _b : 20;
  const trash = [];
  const keep = (x) => (trash.push(x), x);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: !!(opts.still || opts.manual) });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.autoClear = true;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(34, 1, 0.4, 120);
  const U = {
    uT: { value: 0 },
    uCalm: { value: ((_c = opts.breeze) != null ? _c : 1) * (reduce ? 0.35 : 1) },
    uBlow: { value: 0 },
    uPtr: { value: new T.Vector4(0, 0, 0.9, 0) },
    uLocal: { value: new T.Vector4(0, 0, 1.5, 0) },
    uLocalDir: { value: new T.Vector2(1, 0) },
    uHW: { value: 0.6 },
    uHill: { value: look.hill },
    uFog: { value: new T.Vector3(...look.fog) }
  };
  const shader = (vs, fs, own = {}, extra = {}) => new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { ...U, ...own }, ...extra });
  const ground = (x, z) => {
    const k = smooth(13, 40, CAM_Z - z);
    return k * look.hill * (1.5 + 0.95 * Math.sin(x * 0.085 + 1.1) + 0.45 * Math.sin(x * 0.21 + z * 0.12));
  };
  const windAt = (x, z, out) => {
    const t = U.uT.value;
    const a = Math.sin(x * 0.38 + z * 0.22 - t * 1.15) * 0.55 + Math.sin(x * 0.83 - z * 0.51 - t * 1.9) * 0.28 + Math.sin(x * 1.9 + z * 1.3 - t * 3.1) * 0.12;
    const b = (0.13 + 0.2 * a) * U.uCalm.value;
    out.x = b;
    out.z = b * 0.22;
    const bl = U.uBlow.value;
    if (bl > 1e-3) {
      const cz = z - CAM_Z - 1.5;
      const d = Math.hypot(x, cz);
      const f = bl * 1.15 / (1 + d * 0.035) / d;
      out.x += x * f;
      out.z += cz * f;
    }
    const L = U.uLocal.value;
    if (L.w > 1e-3) {
      const m = Math.exp(-((x - L.x) ** 2 + (z - L.y) ** 2) / (L.z * L.z)) * L.w;
      out.x += U.uLocalDir.value.x * m;
      out.z += U.uLocalDir.value.y * m;
    }
    return out;
  };
  renderer.setClearColor(7706931, 1);
  {
    const g = keep(new T.PlaneGeometry(160, 60, 80, 40));
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, CAM_Z - 30);
    const m = new T.Mesh(
      g,
      shader(
        `varying float vD;${GLSL_COMMON}void main(){vec3 p=position;p.y=ground(p.xz)-.02;vD=${CAM_Z.toFixed(1)}-p.z;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
        `varying float vD;${GLSL_COMMON}void main(){gl_FragColor=vec4(mix(vec3(.06,.12,.025),uFog*.8,smoothstep(8.,40.,vD)),1.);}`
      )
    );
    m.frustumCulled = false;
    scene.add(m);
  }
  {
    const N = Math.round((small ? 38e3 : 84e3) * clamp((_d = opts.density) != null ? _d : 1, 0.2, 2));
    const SEG = 4;
    const pos = [];
    const idx = [];
    for (let i = 0; i <= SEG; i++) pos.push(-0.5, i / SEG, 0, 0.5, i / SEG, 0);
    for (let i = 0; i < SEG; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const g = keep(new T.InstancedBufferGeometry());
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const P = new Float32Array(N * 4);
    const Q = new Float32Array(N * 4);
    const order = Array.from({ length: N }, () => 3.3 * Math.pow(48 / 3.3, Math.pow(Math.random(), 0.86))).sort((a, b) => a - b);
    for (let i = 0; i < N; i++) {
      P.set([rnd(-1, 1), order[i], rnd(0, TAU), rnd(0.34, 0.74) * (Math.random() < 0.08 ? 1.25 : 1)], i * 4);
      Q.set([rnd(0.05, 0.62), Math.random(), rnd(0.019, 0.038), rnd(0, TAU)], i * 4);
    }
    g.setAttribute("aP", new T.InstancedBufferAttribute(P, 4));
    g.setAttribute("aQ", new T.InstancedBufferAttribute(Q, 4));
    g.instanceCount = N;
    const m = new T.Mesh(g, shader(GRASS_VS, GRASS_FS, {}, { side: T.DoubleSide }));
    m.frustumCulled = false;
    scene.add(m);
  }
  const hairTex = (() => {
    const S = 512;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    g.translate(S / 2, S / 2);
    g.lineCap = "round";
    const n = 46;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rnd(-0.05, 0.05);
      const r = S * 0.48 * rnd(0.82, 1);
      const b = a + rnd(-0.07, 0.07);
      g.strokeStyle = `rgba(255,255,255,${rnd(0.65, 1)})`;
      g.lineWidth = rnd(2.6, 4);
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, Math.cos(b) * r, Math.sin(b) * r);
      g.stroke();
      g.lineWidth = 1.3;
      for (let k = 0.45; k < 0.98; k += 0.12) {
        const x = Math.cos(a + (b - a) * k) * r * k;
        const y = Math.sin(a + (b - a) * k) * r * k;
        for (const s of [-1, 1]) {
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(a + s * 0.6) * 15, y + Math.sin(a + s * 0.6) * 15);
          g.stroke();
        }
      }
    }
    const f = g.createRadialGradient(0, 0, 0, 0, 0, S * 0.07);
    f.addColorStop(0, "rgba(255,255,255,.95)");
    f.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = f;
    g.fillRect(-S / 2, -S / 2, S, S);
    const t = keep(new T.CanvasTexture(c));
    t.anisotropy = 4;
    return t;
  })();
  const seedGeo = () => {
    const pos = [];
    const uv = [];
    const part = [];
    const idx = [];
    const v = (x, y, z, u, w, p) => (pos.push(x, y, z), uv.push(u, w), part.push(p), pos.length / 3 - 1);
    const c = v(0, 0.72, 0, 0.5, 0.5, 0);
    const n = 12;
    const mid = [];
    const rim = [];
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU;
      const x = Math.cos(a);
      const z = Math.sin(a);
      mid.push(v(x * 0.17, 0.83, z * 0.17, 0.5 + x * 0.25, 0.5 + z * 0.25, 0));
      rim.push(v(x * 0.33, 0.885, z * 0.33, 0.5 + x * 0.5, 0.5 + z * 0.5, 0));
    }
    for (let i = 0; i < n; i++) idx.push(c, mid[i], mid[i + 1], mid[i], rim[i], rim[i + 1], mid[i], rim[i + 1], mid[i + 1]);
    const tube = (rows, p) => {
      const R = rows.map(([y, r]) => [0, 1, 2, 3].map((k) => v(Math.cos(k / 3 * TAU) * r, y, Math.sin(k / 3 * TAU) * r, y * 4, 0, p)));
      for (let j = 0; j < R.length - 1; j++) for (let k = 0; k < 3; k++) idx.push(R[j][k], R[j + 1][k], R[j][k + 1], R[j][k + 1], R[j + 1][k], R[j + 1][k + 1]);
    };
    tube([[0.22, 7e-3], [0.73, 6e-3]], 1);
    tube([[0.03, 2e-3], [0.1, 0.014], [0.17, 0.017], [0.25, 4e-3]], 2);
    const g = new T.InstancedBufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("aUv", new T.Float32BufferAttribute(uv, 2));
    g.setAttribute("aPart", new T.Float32BufferAttribute(part, 1));
    g.setIndex(idx);
    return keep(g);
  };
  const SEEDS = 150;
  const seedBase = seedGeo();
  const seedDir = new Float32Array(SEEDS * 3);
  const seedRnd = new Float32Array(SEEDS);
  for (let i = 0; i < SEEDS; i++) {
    const y = 1 - (i + 0.5) / SEEDS * 1.9;
    const r = Math.sqrt(1 - y * y);
    seedDir.set([Math.cos(i * GOLD) * r, y, Math.sin(i * GOLD) * r], i * 3);
    seedRnd[i] = Math.random();
  }
  const aDir = new T.InstancedBufferAttribute(seedDir, 3);
  const aRnd = new T.InstancedBufferAttribute(seedRnd, 1);
  const seedLook = { transparent: true, depthWrite: false, side: T.DoubleSide };
  const strap = (seg) => {
    const g = new T.InstancedBufferGeometry();
    const pos = [];
    const idx = [];
    for (let i = 0; i <= seg; i++) pos.push(-0.5, i / seg, 0, 0, i / seg, 0, 0.5, i / seg, 0);
    for (let i = 0; i < seg; i++)
      for (let k = 0; k < 2; k++) {
        const a = i * 3 + k;
        idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      }
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return keep(g);
  };
  const petalGeo = strap(5);
  {
    const n = 340;
    const f = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) f.set([(i + 0.5) / n, i * GOLD + rnd(-0.08, 0.08), Math.random()], i * 3);
    petalGeo.setAttribute("aF", new T.InstancedBufferAttribute(f, 3));
    petalGeo.instanceCount = n;
  }
  const bractGeo = strap(5);
  {
    const f = [];
    for (let i = 0; i < 13; i++) f.push(0, i / 13 * TAU, Math.random());
    for (let i = 0; i < 11; i++) f.push(1, (i + 0.4) / 11 * TAU, Math.random());
    bractGeo.setAttribute("aF", new T.InstancedBufferAttribute(new Float32Array(f), 3));
    bractGeo.instanceCount = 24;
  }
  const stemGeo = keep(new T.CylinderGeometry(1, 1, 1, 8, 12, true));
  stemGeo.translate(0, 0.5, 0);
  const coreGeo = keep(new T.SphereGeometry(1, 24, 16));
  const CAP = small ? 34 : 64;
  const plants = [];
  const UP = new T.Vector3(0, 1, 0);
  const tmpV = new T.Vector3();
  const tmpW = { x: 0, z: 0 };
  const makePlant = (x, z, kind, o = {}) => {
    var _a2, _b2, _c2;
    const s = ((_a2 = o.scale) != null ? _a2 : rnd(0.84, 1.14)) * size;
    const root = new T.Group();
    root.position.set(x, ground(x, z), z);
    const uDry = { value: 0 };
    const stemU = { uDry, uTip: { value: new T.Vector3(0, 0.01, 0) }, uW: { value: 0.0165 * s } };
    const stem = new T.Mesh(stemGeo, shader(STEM_VS, STEM_FS, stemU));
    stem.frustumCulled = false;
    root.add(stem);
    const head = new T.Group();
    root.add(head);
    const R = 0.235 * s;
    const brU = { uDry, uBr: { value: 0 }, uR: { value: R } };
    const bract = new T.Mesh(bractGeo, shader(BRACT_VS, BRACT_FS, brU, { side: T.DoubleSide }));
    const peU = { uOpen: { value: 0 }, uR: { value: R * 0.92 } };
    const petals = new T.Mesh(petalGeo, shader(PETAL_VS, PETAL_FS, peU, { side: T.DoubleSide }));
    const core = new T.Mesh(coreGeo, shader(CORE_VS, CORE_FS, { uDry }));
    core.scale.set(R * 0.185, R * 0.145, R * 0.185);
    const on = new Float32Array(SEEDS).fill(1);
    const aOn = new T.InstancedBufferAttribute(on, 1);
    aOn.setUsage(T.DynamicDrawUsage);
    const sg = new T.InstancedBufferGeometry();
    sg.index = seedBase.index;
    for (const k of ["position", "aUv", "aPart"]) sg.setAttribute(k, seedBase.attributes[k]);
    sg.setAttribute("aDir", aDir);
    sg.setAttribute("aRnd", aRnd);
    sg.setAttribute("aOn", aOn);
    sg.instanceCount = SEEDS;
    const seU = { uOpen: { value: 0 }, uR: { value: R }, uHair: { value: hairTex }, uShake: { value: new T.Vector2() } };
    const seeds = new T.Mesh(sg, shader(SEED_VS, SEED_FS, seU, seedLook));
    [bract, petals, core, seeds].forEach((m) => {
      m.frustumCulled = false;
      head.add(m);
    });
    head.rotation.y = rnd(0, TAU);
    scene.add(root);
    const a = rnd(0, TAU);
    const p = {
      x,
      z,
      s,
      R,
      root,
      stem,
      head,
      bract,
      petals,
      core,
      seeds,
      on,
      aOn,
      sg,
      stemU,
      brU,
      peU,
      seU,
      kind,
      H: ((_b2 = o.h) != null ? _b2 : rnd(0.86, 1.22)) * (0.6 + 0.4 * s),
      lean: { x: Math.cos(a) * rnd(0.03, 0.14), z: Math.sin(a) * rnd(0.03, 0.14) },
      bx: 0,
      bz: 0,
      vx: 0,
      vz: 0,
      yaw: new T.Quaternion().setFromAxisAngle(UP, rnd(0, TAU)),
      age: (_c2 = o.age) != null ? _c2 : 0,
      grow: 0,
      fo: 0,
      po: 0,
      br: 0,
      left: SEEDS,
      rel: null,
      relT: 0,
      turning: false,
      bloom: 0,
      span: rnd(0.65, 1.35),
      slow: 1,
      rest: 0,
      dying: false,
      gone: 0,
      fade: 1.1,
      bare: 0,
      uDry,
      world: new T.Vector3(),
      sprouts: 0
    };
    plants.push(p);
    if (plants.filter((q2) => !q2.dying).length > CAP) {
      const v = plants.find((q2) => !q2.dying && q2.kind === "bare" && q2 !== p) || plants.find((q2) => !q2.dying && q2 !== p);
      if (v) v.dying = true;
    }
    return p;
  };
  const dropPlant = (p) => {
    scene.remove(p.root);
    [p.stem, p.bract, p.petals, p.core, p.seeds].forEach((m) => m.material.dispose());
    p.sg.index = null;
    for (const k of ["position", "aUv", "aPart", "aDir", "aRnd"]) p.sg.deleteAttribute(k);
    p.sg.dispose();
    plants.splice(plants.indexOf(p), 1);
  };
  const MAXF = small ? 1400 : 3200;
  const flyGeo = new T.InstancedBufferGeometry();
  flyGeo.index = seedBase.index;
  for (const k of ["position", "aUv", "aPart"]) flyGeo.setAttribute(k, seedBase.attributes[k]);
  const dyn = (n) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(MAXF * n), n);
    a.setUsage(T.DynamicDrawUsage);
    return a;
  };
  const fPos = dyn(4);
  const fDir = dyn(3);
  const fRnd = dyn(1);
  const fFade = dyn(1);
  flyGeo.setAttribute("aPos", fPos);
  flyGeo.setAttribute("aDir", fDir);
  flyGeo.setAttribute("aRnd", fRnd);
  flyGeo.setAttribute("aFade", fFade);
  flyGeo.instanceCount = 0;
  keep(flyGeo);
  const fly = [];
  const flyMesh = new T.Mesh(flyGeo, shader(SEED_VS, SEED_FS, { uHair: { value: hairTex } }, { ...seedLook, defines: { FLY: 1 } }));
  flyMesh.frustumCulled = false;
  flyMesh.renderOrder = 5;
  scene.add(flyMesh);
  const release = (p, i, gx, gy, gz) => {
    if (!p.on[i]) return;
    p.on[i] = 0;
    p.aOn.needsUpdate = true;
    p.left--;
    tmpV.set(seedDir[i * 3], seedDir[i * 3 + 1], seedDir[i * 3 + 2]).applyQuaternion(p.head.quaternion);
    if (fly.length >= MAXF) fly.shift();
    const k = rnd(0.25, 1.25);
    fly.push({
      x: p.world.x,
      y: p.world.y,
      z: p.world.z,
      dx: tmpV.x,
      dy: tmpV.y,
      dz: tmpV.z,
      s: p.R * (0.93 + 0.12 * seedRnd[i]),
      r: seedRnd[i],
      vx: tmpV.x * 0.5 + gx * k,
      vy: tmpV.y * 0.35 + gy * k,
      vz: tmpV.z * 0.5 + gz * k,
      life: 0,
      max: rnd(9, 17),
      land: -1,
      ph: rnd(0, 100),
      sink: rnd(0.1, 0.36),
      wob: rnd(0.12, 0.55),
      lift: rnd(0.1, 0.75),
      from: p
    });
    if (p.left <= 0 && p.kind === "puff") p.kind = "bare";
  };
  const blowPlant = (p, dirX) => {
    const L = U.uLocal.value;
    L.set(p.x, p.z, 1.2, 1);
    const gz = -0.45;
    const n = Math.hypot(dirX, gz) || 1;
    U.uLocalDir.value.set(dirX / n, gz / n);
    p.vx += dirX / n * 2.6;
    p.vz += gz / n * 2.2;
    p.gust = { x: dirX / n * rnd(1.7, 2.3), y: rnd(0.75, 1.1), z: gz / n * 1.7 };
    if (!p.rel) p.rel = new Float32Array(SEEDS);
    p.relT = 0;
    for (let i = 0; i < SEEDS; i++) {
      tmpV.set(seedDir[i * 3], seedDir[i * 3 + 1], seedDir[i * 3 + 2]).applyQuaternion(p.head.quaternion);
      const lee = tmpV.x * dirX / n + tmpV.y * 0.55;
      p.rel[i] = p.left < SEEDS * 0.25 ? rnd(0, 0.35) : Math.random() < 0.07 ? rnd(2.5, 7) : clamp(0.75 - lee * 0.55, 0, 1.5) * 0.75 + rnd(0, 0.28);
    }
  };
  const ctrl = { plantKind: "puff", blow: 0 };
  let touched = false;
  const first = () => {
    if (!touched) {
      touched = true;
      opts.onFirst && opts.onFirst();
    }
  };
  const advance = (p, dirX) => {
    if (p.grow < 0.8 || p.dying) return;
    first();
    if (p.kind === "flower") {
      if (p.fo > 0.5) p.turning = true;
    } else if (p.kind === "puff") blowPlant(p, dirX);
    else {
      p.kind = "flower";
      p.bare = 0;
      p.fo = 0;
      p.po = 0;
      p.rel = null;
    }
  };
  let W = 1;
  let HH = 1;
  let px = 0;
  let camX = 0;
  const placeCam = () => {
    camera.position.set(camX * 0.35, look.y, CAM_Z);
    camera.lookAt(camX * 0.1, look.aim, 0);
    camera.updateMatrixWorld();
  };
  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    W = w;
    HH = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 40 : 34;
    camera.updateProjectionMatrix();
    U.uHW.value = Math.tan(camera.fov * Math.PI / 360) * camera.aspect;
    placeCam();
  };
  const toGround = (sx, sy) => {
    const o = camera.position;
    tmpV.set(sx / W * 2 - 1, -(sy / HH) * 2 + 1, 0.5).unproject(camera).sub(o).normalize();
    let t = 2;
    let pt = 2;
    for (let i = 0; i < 160; i++) {
      const y = o.y + tmpV.y * t - ground(o.x + tmpV.x * t, o.z + tmpV.z * t);
      if (y < 0) {
        let a = pt;
        let b = t;
        for (let k = 0; k < 12; k++) {
          const m = (a + b) / 2;
          o.y + tmpV.y * m - ground(o.x + tmpV.x * m, o.z + tmpV.z * m) < 0 ? b = m : a = m;
        }
        return { x: o.x + tmpV.x * b, z: o.z + tmpV.z * b };
      }
      pt = t;
      t += 0.08 + t * 0.025;
      if (t > 70) break;
    }
    return null;
  };
  const pick = (sx, sy) => {
    let best = null;
    let bd = 1e9;
    for (const p of plants) {
      if (p.dying || p.grow < 0.5) continue;
      const dist = camera.position.distanceTo(p.world);
      const rr = p.R * (p.kind === "bare" ? 0.55 : 1.02) * HH / (2 * dist * Math.tan(camera.fov * Math.PI / 360));
      tmpV.copy(p.world).project(camera);
      const dx = (tmpV.x + 1) / 2 * W - sx;
      const dy = (1 - tmpV.y) / 2 * HH - sy;
      const d = Math.hypot(dx, dy);
      if (d < Math.max(rr, 20) && dist < bd) {
        bd = dist;
        best = { p, dx };
      }
    }
    return best;
  };
  const plantAt = (sx, sy, kind) => {
    const g = toGround(sx, sy);
    if (!g) return null;
    const d = CAM_Z - g.z;
    if (d > look.far) return null;
    first();
    ripple = 1;
    U.uPtr.value.set(g.x, g.z, 0.75, 0);
    return makePlant(g.x, g.z, kind);
  };
  let ripple = 0;
  let ptrV = 0;
  let down = null;
  let lastP = null;
  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * HH };
  };
  const onDown = (e) => {
    if (e.button) return;
    const p = local(e);
    down = { x: p.x, y: p.y };
  };
  const onMove = (e) => {
    const p = local(e);
    px = p.x / W * 2 - 1;
    if (down && Math.hypot(p.x - down.x, p.y - down.y) > 10) down = null;
    if (e.pointerType === "mouse") {
      canvas.style.cursor = pick(p.x, p.y) ? "pointer" : "crosshair";
      const g = toGround(p.x, p.y);
      if (g && ripple < 0.05) {
        const U4 = U.uPtr.value;
        if (lastP) ptrV = Math.min(0.55, ptrV + Math.hypot(p.x - lastP.x, p.y - lastP.y) * 6e-3);
        U4.x = g.x;
        U4.y = g.z;
        U4.z = 0.55 + 0.04 * (CAM_Z - g.z);
      }
      lastP = p;
    }
  };
  const onUp = (e) => {
    if (!down) return;
    const p = local(e);
    down = null;
    const h = pick(p.x, p.y);
    h ? advance(h.p, Math.abs(h.dx) < 4 ? 1 : Math.sign(h.dx)) : plantAt(p.x, p.y, ctrl.plantKind);
  };
  const onCancel = () => down = null;
  const onKey = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      plantAt(rnd(0.12, 0.88) * W, rnd(0.45, 0.9) * HH, ctrl.plantKind);
    }
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onCancel);
  canvas.addEventListener("keydown", onKey);
  const q = new T.Quaternion();
  const back01 = (t) => {
    const c = 1.4;
    const u = t - 1;
    return 1 + (c + 1) * u * u * u + c * u * u;
  };
  const sproutQueue = [];
  const GAP = 2.4;
  const roomAt = (x, z) => ![...plants, ...sproutQueue].some((p) => Math.hypot(p.x - x, (p.z - z) * 0.6) < GAP);
  const step = (dt) => {
    U.uT.value += dt;
    const t = U.uT.value;
    const b = U.uBlow.value;
    U.uBlow.value += (ctrl.blow - b) * Math.min(1, dt * (ctrl.blow > b ? 9 : 2.6));
    const blow = U.uBlow.value;
    if (blow > 0.25) first();
    U.uLocal.value.w *= Math.exp(-dt * 1.5);
    ripple *= Math.exp(-dt * 3.2);
    ptrV *= Math.exp(-dt * 2.6);
    U.uPtr.value.w = Math.max(ripple * 0.9 * Math.cos(ripple * 5 - 5), 0) + ptrV;
    camX += ((reduce ? 0 : px) - camX) * Math.min(1, dt * 1.6);
    placeCam();
    for (let i = plants.length - 1; i >= 0; i--) {
      const p = plants[i];
      p.age += dt;
      if (p.dying) {
        p.gone += dt / p.fade;
        if (p.gone >= 1) {
          dropPlant(p);
          continue;
        }
      }
      if (p.kind === "bare" && !p.dying && (p.bare += dt) > 2.5) {
        p.dying = true;
        p.fade = 6;
      }
      const dry = p.fade > 2 ? p.gone : 0;
      p.uDry.value = smooth(0, 0.6, dry);
      p.grow = back01(clamp(p.age / 1.25, 0, 1)) * (1 - smooth(dry ? 0.25 : 0, 1, p.gone));
      const ready = p.age > 0.85;
      const isF = p.kind === "flower";
      if (isF && p.fo >= 1 && !p.turning && mature > 0) {
        p.bloom += dt;
        if (p.bloom > mature * p.span) {
          p.turning = true;
          p.slow = 2.4;
          p.rest = 1.6;
        }
      }
      p.fo = clamp(p.fo + (isF && ready && !p.turning ? dt / 1.25 : -dt / (0.8 * p.slow)), 0, 1);
      if (p.turning && p.fo <= 0 && (p.rest -= dt) <= 0) {
        p.turning = false;
        p.bloom = 0;
        p.slow = 1;
        p.rest = 0;
        p.kind = "puff";
        p.on.fill(1);
        p.aOn.needsUpdate = true;
        p.left = SEEDS;
        p.po = 0;
      }
      if (p.kind === "puff" && ready) p.po = clamp(p.po + dt / 1.15, 0, 1);
      const bt = p.kind === "flower" ? 0.5 * p.fo : p.kind === "puff" ? smooth(0.1, 1, p.po) : 1;
      p.br += (bt - p.br) * Math.min(1, dt * 7);
      windAt(p.x, p.z, tmpW);
      const k = 34;
      p.vx += ((tmpW.x * 0.55 - p.bx) * k - p.vx * 3.4) * dt;
      p.vz += ((tmpW.z * 0.55 - p.bz) * k - p.vz * 3.4) * dt;
      p.bx = clamp(p.bx + p.vx * dt, -0.75, 0.75);
      p.bz = clamp(p.bz + p.vz * dt, -0.75, 0.75);
      const wilt = 1 + 5 * smooth(0, 1, dry);
      const ox = clamp(p.lean.x * wilt, -0.6, 0.6) + p.bx;
      const oz = clamp(p.lean.z * wilt, -0.6, 0.6) + p.bz;
      const H = Math.max(0.01, p.H * p.grow);
      const tip = p.stemU.uTip.value;
      tip.set(ox * H, H * (1 - 0.3 * (ox * ox + oz * oz)), oz * H);
      p.head.position.copy(tip);
      tmpV.set(ox * 1.5, 1, oz * 1.5).normalize();
      q.setFromUnitVectors(UP, tmpV);
      p.head.quaternion.copy(q).multiply(p.yaw);
      p.head.scale.setScalar(Math.max(1e-3, dry ? 1 - 0.35 * dry - 0.64 * smooth(0.75, 1, dry) : clamp(p.grow, 0, 1.05)));
      p.root.updateMatrixWorld(true);
      p.world.copy(tip).add(p.root.position);
      p.petals.visible = isF;
      p.core.visible = !isF;
      p.seeds.visible = p.kind === "puff" && p.po > 0;
      p.peU.uOpen.value = p.fo;
      p.brU.uBr.value = p.br;
      p.seU.uOpen.value = p.po;
      if (p.kind === "puff" && p.po > 0.6) {
        const g = U.uLocal.value.w * Math.exp(-((p.x - U.uLocal.value.x) ** 2 + (p.z - U.uLocal.value.y) ** 2) / 2);
        const sh = Math.min(0.14, 0.12 * blow + 0.07 * g);
        p.seU.uShake.value.set(sh, sh);
        if (p.rel) {
          p.relT += dt;
          for (let s = 0; s < SEEDS; s++) if (p.on[s] && p.relT > p.rel[s]) release(p, s, p.gust.x * rnd(0.6, 1.2), p.gust.y * rnd(0.3, 1.2), p.gust.z * rnd(0.5, 1.2));
        }
        if (p.left < SEEDS * 0.2) {
          for (let s = 0; s < SEEDS; s++) if (p.on[s] && Math.random() < 0.3 * dt) release(p, s, rnd(0, 0.5), rnd(0.1, 0.5), rnd(-0.3, 0.1));
        }
        if (blow > 0.12) {
          const d = CAM_Z - p.z;
          const rate = 3.4 * Math.pow(blow, 1.5) * (1.5 / (1 + d * 0.06));
          const dx = p.x / Math.max(3, d);
          for (let s = 0; s < SEEDS; s++) if (p.on[s] && Math.random() < rate * dt) release(p, s, dx * 2.4 + rnd(-1.7, 1.7), rnd(-0.1, 1.6), -rnd(0.4, 3.4) * blow);
        }
      }
    }
    for (let i = fly.length - 1; i >= 0; i--) {
      const f = fly[i];
      f.life += dt;
      if (f.land >= 0) {
        f.land += dt;
        if (f.land > 1.6) {
          fly.splice(i, 1);
          continue;
        }
        continue;
      }
      windAt(f.x, f.z, tmpW);
      const a = t * 0.7 + f.ph;
      const tx = Math.sin(f.y * 1.7 + a) + Math.sin(f.z * 1.1 - a * 1.4);
      const ty = Math.sin(f.x * 1.3 + a * 0.9) + Math.cos(f.z * 1.6 + a * 1.2);
      const tz = Math.cos(f.y * 1.4 - a * 0.8) + Math.sin(f.x * 1.2 + a);
      const fresh = Math.exp(-f.life * 0.5);
      const wx = tmpW.x * 2.3 + 0.16 * U.uCalm.value + tx * 0.24;
      const wy = -f.sink + ty * 0.2 + fresh * f.lift + blow * 0.5;
      const wz = tmpW.z * 2 - 0.1 + tz * 0.22;
      const k = Math.min(1, dt * 1.5);
      f.vx += (wx - f.vx) * k;
      f.vy += (wy - f.vy) * k;
      f.vz += (wz - f.vz) * k;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      const ax = clamp(f.vx * 0.42, -0.9, 0.9) + Math.sin(a * 2.1 + f.ph) * f.wob;
      const az = clamp(f.vz * 0.42, -0.9, 0.9) + Math.cos(a * 1.8 - f.ph) * f.wob;
      const n2 = Math.hypot(ax, 1, az);
      const m = Math.min(1, dt * 2.6);
      f.dx += (ax / n2 - f.dx) * m;
      f.dy += (1 / n2 - f.dy) * m;
      f.dz += (az / n2 - f.dz) * m;
      const gy = ground(f.x, f.z) + 0.32;
      const seen = CAM_Z - f.z;
      if (f.y < gy) {
        f.land = 0;
        const src = f.from;
        if (opts.sprout !== false && src.sprouts < 1 && seen > 5 && seen < 20 && Math.abs(f.x) < seen * U.uHW.value * 0.95 && Math.random() < 0.08 && plants.length + sproutQueue.length < 14 && roomAt(f.x, f.z)) {
          src.sprouts++;
          const wait = sproutQueue.reduce((m2, s) => Math.max(m2, s.t), 0);
          sproutQueue.push({ x: f.x, z: f.z, t: wait + rnd(2.5, 5.5) });
        }
      } else if (f.life > f.max || seen < 0.6 || seen > 44 || Math.abs(f.x) > 40) f.land = 0.4;
    }
    for (let i = sproutQueue.length - 1; i >= 0; i--) {
      const s = sproutQueue[i];
      s.t -= dt;
      if (s.t < 0) {
        makePlant(s.x, s.z, "flower", { scale: rnd(0.66, 0.95), h: rnd(0.78, 1.1) });
        sproutQueue.splice(i, 1);
      }
    }
    const n = fly.length;
    for (let i = 0; i < n; i++) {
      const f = fly[i];
      const j = i * 3;
      const l = Math.hypot(f.dx, f.dy, f.dz) || 1;
      fPos.array[i * 4] = f.x;
      fPos.array[i * 4 + 1] = f.y;
      fPos.array[i * 4 + 2] = f.z;
      fPos.array[i * 4 + 3] = f.s;
      fDir.array[j] = f.dx / l;
      fDir.array[j + 1] = f.dy / l;
      fDir.array[j + 2] = f.dz / l;
      fRnd.array[i] = f.r;
      fFade.array[i] = (f.land >= 0 ? 1 - smooth(0.4, 1.6, f.land) : 1) * smooth(0.6, 2.2, CAM_Z - f.z);
    }
    flyGeo.instanceCount = n;
    flyMesh.visible = n > 0;
    fPos.needsUpdate = fDir.needsUpdate = fRnd.needsUpdate = fFade.needsUpdate = true;
  };
  const render = () => renderer.render(scene, camera);
  resize();
  const seedScene = () => {
    var _a2;
    const wide = W / HH > 1.1;
    const all = wide ? [[0.64, 0.86, "puff", 1.12, 1.2], [0.3, 0.78, "flower", 1.05, 0.95], [0.43, 0.6, "puff", 1, 1.1], [0.82, 0.68, "flower", 1, 1], [0.13, 0.62, "puff", 1, 1.05], [0.72, 0.56, "puff", 1, 1.1], [0.55, 0.7, "flower", 0.9, 0.95], [0.9, 0.86, "flower", 1, 1]] : [[0.64, 0.8, "puff", 1.1, 1.2], [0.28, 0.72, "flower", 1, 0.95], [0.45, 0.58, "puff", 1, 1.1], [0.82, 0.62, "flower", 1, 1], [0.15, 0.56, "puff", 1, 1], [0.7, 0.54, "puff", 1, 1.1], [0.5, 0.68, "flower", 0.9, 0.95], [0.88, 0.74, "flower", 1, 1]];
    const list = all.slice(0, clamp(Math.round((_a2 = opts.start) != null ? _a2 : 3), 0, all.length));
    for (const [u, v, k, s, h] of list) {
      const g = toGround(u * W, v * HH);
      if (g) {
        const p = makePlant(g.x, g.z, k, { scale: s, h, age: 9 });
        p.fo = k === "flower" ? 1 : 0;
        p.po = k === "puff" ? 1 : 0;
        p.br = k === "flower" ? 0.5 : 1;
        p.span = 0.55;
      }
    }
  };
  let seeded = false;
  const ensure = () => {
    if (!seeded && canvas.clientWidth) {
      seeded = true;
      resize();
      seedScene();
    }
  };
  ensure();
  const ro = new ResizeObserver(() => {
    resize();
    ensure();
    if (opts.still) {
      step(1 / 60);
      render();
    }
  });
  ro.observe(canvas);
  let raf = 0;
  let last = 0;
  let slow = 0;
  let stopVisible = () => {
  };
  if (opts.still) {
    for (let i = 0; i < 40; i++) step(1 / 30);
    render();
  } else if (!opts.manual) {
    const loop = (now) => {
      const raw = last ? (now - last) / 1e3 : 1 / 60;
      last = now;
      slow = raw > 1 / 34 && raw < 0.25 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 50 && renderer.getPixelRatio() > 1) {
        renderer.setPixelRatio(Math.max(1, renderer.getPixelRatio() - 0.5));
        resize();
        slow = 0;
      }
      step(Math.min(raw, 1 / 24));
      render();
      raf = requestAnimationFrame(loop);
    };
    const run = (v) => {
      if (v && !raf) {
        last = 0;
        raf = requestAnimationFrame(loop);
      } else if (!v && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    if (opts.onVisible) stopVisible = opts.onVisible(run);
    else run(true);
  }
  return {
    ctrl,
    step,
    render,
    plantAt,
    pick,
    advance,
    plants,
    fly,
    resize,
    makePlant,
    camera,
    destroy() {
      if (raf) cancelAnimationFrame(raf);
      stopVisible();
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("keydown", onKey);
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      trash.forEach((d) => d.dispose && d.dispose());
      renderer.dispose();
    }
  };
}
function makePitch(size, rate) {
  const DEC = Math.max(1, Math.round(rate / 8e3));
  const N = Math.floor(size / DEC);
  const r = rate / DEC;
  const low = new Float32Array(N);
  const sum = new Float64Array(N + 1);
  const x = new Float32Array(N);
  const half = Math.round(r * 35e-4);
  const lagA = Math.floor(r / 420);
  const lagB = Math.ceil(r / 80);
  return (wave) => {
    for (let i = 0; i < N; i++) {
      let v = 0;
      for (let k = 0; k < DEC; k++) v += wave[i * DEC + k];
      low[i] = v / DEC;
      sum[i + 1] = sum[i] + low[i];
    }
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - half);
      const b = Math.min(N, i + half + 1);
      x[i] = low[i] - (sum[b] - sum[a]) / (b - a);
    }
    let best = 0;
    for (let lag = lagA; lag <= lagB; lag++) {
      let c = 0;
      let p = 1e-12;
      let q = 1e-12;
      for (let i = 0; i + lag < N; i++) {
        c += x[i] * x[i + lag];
        p += x[i] * x[i];
        q += x[i + lag] * x[i + lag];
      }
      best = Math.max(best, c / Math.sqrt(p * q));
    }
    return best;
  };
}
async function openBreath() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  if (ctx.state === "suspended") await ctx.resume().catch(() => {
  });
  const an = ctx.createAnalyser();
  an.fftSize = 2048;
  ctx.createMediaStreamSource(stream).connect(an);
  const wave = new Float32Array(an.fftSize);
  const pitchOf = makePitch(an.fftSize, ctx.sampleRate);
  let floor = 6e-3;
  let level = 0;
  return {
    read() {
      an.getFloatTimeDomainData(wave);
      let e = 0;
      for (let i = 0; i < wave.length; i++) e += wave[i] * wave[i];
      const rms = Math.sqrt(e / wave.length);
      const pitch = pitchOf(wave);
      floor += (rms - floor) * (rms < floor ? 0.08 : 15e-4);
      floor = Math.min(floor, 0.05);
      const loud = Math.min(1, Math.max(0, (rms - Math.max(0.02, floor * 3)) / 0.16));
      const breathy = Math.min(1, Math.max(0, (0.65 - pitch) / 0.15));
      const raw = Math.sqrt(loud) * breathy;
      level += (raw - level) * (raw > level ? 0.4 : 0.15);
      return { level: level < 0.06 ? 0 : level, rms, pitch };
    },
    close() {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => {
      });
    }
  };
}
const MEADOW_CSS = `
.dm{position:relative;width:100%;height:100%;overflow:hidden;background:#5c7a2a;isolation:isolate;container-type:inline-size;font:500 15px/1.2 'DM Sans',ui-sans-serif,system-ui,sans-serif;color:#fff;-webkit-tap-highlight-color:transparent}
.dm *{box-sizing:border-box}
.dm canvas{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:crosshair;touch-action:pan-y;outline:none}
.dm canvas:focus-visible{box-shadow:inset 0 0 0 3px #fff}
.dm-vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(120% 95% at 50% 42%,transparent 55%,rgba(10,18,2,.5))}
.dm-bar{position:absolute;left:0;right:0;top:12px;display:flex;justify-content:center;gap:12px;pointer-events:none;padding:0 12px}
.dm-set{position:relative;display:flex;gap:2px;padding:4px;border-radius:999px;pointer-events:auto;transition:transform .45s cubic-bezier(.3,1.5,.5,1)}
.dm-set:active{transform:scale(1.035)}
.dm-glass{position:absolute;inset:0;border-radius:inherit;background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.05) 45%,rgba(255,255,255,.12)),rgba(24,40,6,.14);-webkit-backdrop-filter:blur(7px) saturate(1.5);backdrop-filter:blur(7px) saturate(1.5);box-shadow:0 10px 28px rgba(8,16,0,.30),0 2px 6px rgba(8,16,0,.18),inset 0 0 14px rgba(255,255,255,.13),inset 0 -6px 12px -8px rgba(255,255,255,.35)}
.dm-glass::after,.dm-thumb::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.25px;background:linear-gradient(155deg,rgba(255,255,255,.95),rgba(255,255,255,.28) 26%,rgba(255,255,255,.08) 50%,rgba(255,255,255,.24) 74%,rgba(255,255,255,.80));-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}
.dm-thumb{position:absolute;left:0;top:4px;height:44px;width:0;border-radius:999px;background:linear-gradient(180deg,rgba(252,255,244,.80),rgba(250,255,238,.60));box-shadow:0 3px 10px rgba(8,16,0,.20),inset 0 1px 6px rgba(255,255,255,.65);transition:transform .5s cubic-bezier(.3,1.35,.45,1),width .5s cubic-bezier(.3,1.35,.45,1)}
.dm button{appearance:none;border:0;margin:0;height:44px;min-width:44px;padding:0 18px 0 12px;border-radius:999px;background:transparent;color:#fff;font:inherit;text-shadow:0 1px 3px rgba(10,20,0,.55);display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;white-space:nowrap;position:relative;overflow:hidden;user-select:none;-webkit-user-select:none;transition:background .18s ease,color .25s ease}
.dm button:hover{background:rgba(255,255,255,.12)}
.dm button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.dm button[aria-pressed=true]{background:transparent;color:#1c2a08;text-shadow:none}
.dm button svg{flex:none;position:relative}
.dm button:not([aria-pressed=true]) svg{filter:drop-shadow(0 1px 2px rgba(10,20,0,.4))}
.dm button span{position:relative}
.dm-lv{transition:transform .12s linear;position:absolute;inset:0;border-radius:inherit;background:linear-gradient(180deg,rgba(255,255,255,.42),rgba(255,255,255,.22));transform:translateX(-101%)}
.dm .dm-blow{touch-action:none}
.dm .dm-blow.on,.dm .dm-blow.on:hover{background:rgba(255,255,255,.14)}
.dm-tip{position:absolute;left:0;right:0;top:78px;text-align:center;text-wrap:balance;padding:0 20px;font-weight:400;text-shadow:0 1px 10px rgba(8,16,0,.8);pointer-events:none;transition:opacity .5s ease}
.dm-tip.off{opacity:0}
.dm-fail{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:24px}
@container (max-width:580px){.dm-bar{gap:8px}.dm button{padding:0 11px;gap:0}.dm .dm-pick span:not(.dm-lv){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.dm .dm-blow{gap:7px;padding-right:15px}.dm,.dm-tip{font-size:14px}}
@container (max-width:404px){.dm-bar{padding:0 66px 0 10px}}
@container (max-width:344px){.dm .dm-blow{padding:0 11px}.dm .dm-blow span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}}
@media (prefers-reduced-motion:reduce){.dm button,.dm-tip,.dm-set,.dm-thumb{transition:none}.dm-set:active{transform:none}}
@media (prefers-reduced-transparency:reduce){.dm .dm-glass{background:#26340f;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}.dm .dm-thumb{background:#fff}}
`;
const ICON = {
  flower: `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><g fill="#ffd21f">${Array.from({ length: 12 }, (_, i) => `<rect x="9.7" y="1" width="2.6" height="10" rx="1.3" transform="rotate(${i * 30} 11 11)"/>`).join("")}</g><circle cx="11" cy="11" r="3.4" fill="#f2a500"/></svg>`,
  puff: `<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><g stroke-width="1.1">${Array.from({ length: 10 }, (_, i) => `<path d="M11 8.5V3.6M11 3.6L9.2 1.6M11 3.6V1.2M11 3.6l1.8-2" transform="rotate(${i * 36} 11 11)"/>`).join("")}</g><circle cx="11" cy="11" r="1.7" fill="currentColor" stroke="none"/></svg>`,
  blow: `<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M2.5 8.2h9.8a2.6 2.6 0 1 0-2.5-3.4"/><path d="M2.5 11.8h14a2.7 2.7 0 1 1-2.6 3.5"/><path d="M2.5 15.4h6.2a2 2 0 1 1-1.9 2.6"/></svg>`
};
function bendGlass(host, selector) {
  const NS = "http://www.w3.org/2000/svg";
  if (!/Chrome\//.test(navigator.userAgent)) return () => {
  };
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "dm-defs");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("style", "position:absolute;width:0;height:0;pointer-events:none");
  host.appendChild(svg);
  const draw = (el, id) => {
    const w = Math.round(el.offsetWidth);
    const h = Math.round(el.offsetHeight);
    if (!w || !h) return;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    const im = g.createImageData(w, h);
    const R = h / 2;
    const RIM = R * 0.62;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const sx = Math.min(w - R, Math.max(R, x + 0.5));
        const dx = x + 0.5 - sx;
        const dy = y + 0.5 - R;
        const d = Math.hypot(dx, dy) || 1;
        const t = Math.min(1, Math.max(0, (d - (R - RIM)) / RIM));
        const k = t * t;
        const i = (y * w + x) * 4;
        im.data[i] = 128 - dx / d * k * 127;
        im.data[i + 1] = 128 - dy / d * k * 127;
        im.data[i + 2] = 128;
        im.data[i + 3] = 255;
      }
    g.putImageData(im, 0, 0);
    let f = svg.querySelector("#" + id);
    if (!f) {
      f = document.createElementNS(NS, "filter");
      f.id = id;
      svg.appendChild(f);
    }
    for (const [k, v] of [["x", 0], ["y", 0], ["width", w], ["height", h]]) f.setAttribute(String(k), String(v));
    f.setAttribute("filterUnits", "userSpaceOnUse");
    f.setAttribute("color-interpolation-filters", "sRGB");
    f.innerHTML = `<feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feGaussianBlur in="SourceGraphic" stdDeviation="1" result="b"/><feDisplacementMap in="b" in2="m" scale="${Math.round(h * 0.62)}" xChannelSelector="R" yChannelSelector="G"/>`;
    el.style.setProperty("backdrop-filter", `url(#${id}) saturate(1.35) brightness(1.06)`);
  };
  const uid = "dmg" + Math.random().toString(36).slice(2, 8);
  const all = Array.from(host.querySelectorAll(selector));
  const ro = new ResizeObserver(() => all.forEach((el, i) => draw(el, uid + i)));
  all.forEach((el) => ro.observe(el));
  return () => {
    ro.disconnect();
    svg.remove();
  };
}
function createMeadow(host, o) {
  host.innerHTML = `<div class="dm"><style>${MEADOW_CSS}</style>
<canvas tabindex="0" role="application" aria-label="A meadow. Click the grass to plant a dandelion, click a seed head to blow it away. Enter plants one, holding Space blows."></canvas>
<div class="dm-vig"></div>
${o.controls === false ? "" : `<div class="dm-tip">Click the grass to plant. Click a seed head to blow it away.</div>
<div class="dm-bar"><div class="dm-set dm-pick" role="group" aria-label="What to plant"><i class="dm-glass"></i><i class="dm-thumb"></i>
<button type="button" data-k="flower" aria-pressed="false">${ICON.flower}<span>Flower</span></button>
<button type="button" data-k="puff" aria-pressed="true">${ICON.puff}<span>Seed head</span></button></div>
<div class="dm-set"><i class="dm-glass"></i><button type="button" class="dm-blow"><i class="dm-lv"></i>${ICON.blow}<span></span></button></div></div>`}</div>`;
  const $ = (s) => host.querySelector(s);
  const canvas = $("canvas");
  const tip = $(".dm-tip");
  const blowBtn = $(".dm-blow");
  const lv = $(".dm-lv");
  const unbend = bendGlass(host, ".dm-glass");
  const pickSet = $(".dm-pick");
  const thumb = $(".dm-thumb");
  const slide = () => {
    const b = $("[data-k][aria-pressed=true]");
    if (!b || !thumb) return;
    thumb.style.width = b.offsetWidth + "px";
    thumb.style.transform = `translateX(${b.offsetLeft}px)`;
  };
  const slideRo = new ResizeObserver(slide);
  if (pickSet) pickSet.querySelectorAll("button").forEach((b) => slideRo.observe(b));
  slide();
  let dead = false;
  let scene = null;
  let breath = null;
  let opening = false;
  let timer = 0;
  let held = false;
  let holdMode = false;
  let tipT = 0;
  const say = (s, ms = 0) => {
    if (!tip) return;
    clearTimeout(tipT);
    tip.textContent = s;
    tip.classList.remove("off");
    if (ms) tipT = window.setTimeout(() => tip.classList.add("off"), ms);
  };
  const label = (s) => blowBtn && (blowBtn.querySelector("span").textContent = s);
  const policy = document.permissionsPolicy || document.featurePolicy;
  const canMic = o.mic !== false && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && !(policy && policy.allowsFeature && !policy.allowsFeature("microphone"));
  const toHold = () => {
    holdMode = true;
    label("Hold to blow");
  };
  canMic ? label("Blow with mic") : toHold();
  const setHeld = (v) => {
    held = v;
    if (scene && !breath) scene.ctrl.blow = v ? 0.85 : 0;
    if (lv && !breath) lv.style.transform = `translateX(${v ? 0 : -101}%)`;
  };
  const closeMic = () => {
    if (!breath) return;
    breath.close();
    breath = null;
    clearInterval(timer);
    if (scene) scene.ctrl.blow = 0;
    if (lv) lv.style.transform = "translateX(-101%)";
    if (blowBtn) {
      blowBtn.classList.remove("on");
      label("Blow with mic");
    }
  };
  const openMic = async () => {
    if (opening) return;
    opening = true;
    label("Waiting for mic");
    try {
      const b = await openBreath();
      if (dead) return b.close();
      breath = b;
      blowBtn.classList.add("on");
      label("Mic on");
      say("Blow at your screen.", 6e3);
      timer = window.setInterval(() => {
        const r = breath.read();
        if (scene) scene.ctrl.blow = held ? 0.85 : r.level;
        lv.style.transform = `translateX(${((r.level - 1) * 101).toFixed(1)}%)`;
      }, 33);
    } catch {
      toHold();
      say("No microphone here. Hold the button to blow instead.", 6e3);
    } finally {
      opening = false;
    }
  };
  if (blowBtn) {
    blowBtn.addEventListener("click", () => {
      if (!holdMode) breath ? closeMic() : openMic();
    });
    blowBtn.addEventListener("pointerdown", (e) => {
      if (!holdMode) return;
      try {
        blowBtn.setPointerCapture(e.pointerId);
      } catch {
      }
      setHeld(true);
    });
    ["pointerup", "pointercancel", "lostpointercapture", "blur"].forEach((n) => blowBtn.addEventListener(n, () => setHeld(false)));
    blowBtn.addEventListener("contextmenu", (e) => e.preventDefault());
    host.querySelectorAll("[data-k]").forEach(
      (b) => b.addEventListener("click", () => {
        if (scene) scene.ctrl.plantKind = b.dataset.k;
        host.querySelectorAll("[data-k]").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
        slide();
      })
    );
  }
  const key = (e) => {
    if (e.key !== " " || !(e.target === canvas || holdMode && e.target === blowBtn)) return;
    e.preventDefault();
    setHeld(e.type === "keydown");
  };
  host.addEventListener("keydown", key);
  host.addEventListener("keyup", key);
  const onHide = () => document.hidden && closeMic();
  document.addEventListener("visibilitychange", onHide);
  const ready = loadThree().then((T) => {
    if (dead) return null;
    scene = mountMeadow(T, canvas, {
      still: o.still,
      manual: o.manual,
      mature: o.mature,
      size: o.size,
      start: o.start,
      density: o.density,
      breeze: o.breeze,
      sprout: o.sprout,
      onFirst: () => tip && window.setTimeout(() => tip.classList.add("off"), 900),
      onVisible: (cb) => {
        const io = new IntersectionObserver(
          (es) => es.forEach((e) => {
            cb(e.isIntersecting);
            if (!e.isIntersecting) closeMic();
          })
        );
        io.observe(host);
        return () => io.disconnect();
      }
    });
    return scene;
  }).catch((e) => {
    var _a;
    console.error(e);
    const f = document.createElement("div");
    f.className = "dm-fail";
    f.textContent = "The meadow needs WebGL, which this browser has turned off.";
    (_a = host.firstElementChild) == null ? void 0 : _a.appendChild(f);
  });
  return {
    ready,
    destroy() {
      dead = true;
      unbend();
      slideRo.disconnect();
      closeMic();
      clearTimeout(tipT);
      document.removeEventListener("visibilitychange", onHide);
      host.removeEventListener("keydown", key);
      host.removeEventListener("keyup", key);
      if (scene) scene.destroy();
      host.innerHTML = "";
    }
  };
}

createMeadow(document.getElementById("m"), {});

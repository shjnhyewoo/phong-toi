'use strict';
/* Phong Toi - engine xu ly anh bang WebGL2 (kieu Camera Raw).
   Moi thong so nam trong 1 doi tuong "params" (xem defaultParams). */

const HSL_BANDS = ['Đỏ', 'Cam', 'Vàng', 'Lục', 'Lam', 'Xanh', 'Tím', 'Hồng'];
const HSL_COLORS = ['#e5484d', '#f08a24', '#e8c32a', '#3fb950', '#22b8cf', '#3b82f6', '#9a6bff', '#e255c4'];

function defaultParams() {
  return {
    exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0,
    texture: 0, clarity: 0, dehaze: 0,
    temp: 0, tint: 0, vibrance: 0, saturation: 0, bw: false,
    hsl: { h: [0, 0, 0, 0, 0, 0, 0, 0], s: [0, 0, 0, 0, 0, 0, 0, 0], l: [0, 0, 0, 0, 0, 0, 0, 0] },
    grade: {
      sh: { h: 210, s: 0, l: 0 }, mid: { h: 40, s: 0, l: 0 }, hi: { h: 40, s: 0, l: 0 }, balance: 0
    },
    curve: { rgb: [[0, 0], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] },
    pcurve: { hl: 0, li: 0, da: 0, sh: 0, s1: 25, s2: 50, s3: 75 },
    sharp: 0, sharpMask: 0, sharpRadius: 0, sharpDetail: 50, nrL: 0, nrC: 0, nrLD: 50, nrLCo: 0, nrCD: 50,
    vigAmt: 0, vigMid: 50, vigFeather: 50, vigRound: 0, vigHl: 0, grain: 0, grainSize: 25, grainRough: 50,
    lens: { dist: 0, vert: 0, horiz: 0, scale: 100, caRC: 0, caBY: 0, defringe: 0 },
    masks: [], heal: 0,
    geo: { rot: 0, flipX: false, flipY: false, angle: 0, crop: { cx: 0.5, cy: 0.5, w: 1, h: 1 }, aspect: 'free' }
  };
}

function clone(o) { return JSON.parse(JSON.stringify(o)); }

/* Ghep tu mot doi tuong (cai dat chua day du) voi mac dinh */
function mergeParams(p) {
  const d = defaultParams();
  (function merge(dst, src) {
    for (const k in src) {
      if (!(k in dst)) continue;
      const v = src[k];
      if (Array.isArray(dst[k]) || Array.isArray(v)) { dst[k] = clone(v); }
      else if (v && typeof v === 'object' && dst[k] && typeof dst[k] === 'object') merge(dst[k], v);
      else dst[k] = v;
    }
  })(d, p || {});
  return d;
}

/* ---- Duong cong: noi suy tron, don dieu (Fritsch-Carlson) -> bang tra 256 ---- */
/* Duong cong thong so (Shadows/Darks/Lights/Highlights) -> y theo x */
function paraY(pc, x) {
  const s1 = pc.s1 / 100, s2 = pc.s2 / 100, s3 = pc.s3 / 100, c0 = s1 / 2, c1 = (s1 + s2) / 2, c2 = (s2 + s3) / 2, c3 = (s3 + 1) / 2;
  const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / Math.max(b - a, 1e-4))); return t * t * (3 - 2 * t); };
  const a = ss(c0, c1, x), b = ss(c1, c2, x), c = ss(c2, c3, x);
  const w0 = 1 - a, w1 = a * (1 - b), w2 = b * (1 - c), w3 = c;
  const env = Math.pow(Math.max(0, 4 * x * (1 - x)), 0.6);
  return x + 0.25 * env * (w0 * pc.sh + w1 * pc.da + w2 * pc.li + w3 * pc.hl) / 100;
}
function curveLUT(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0]);
  const n = p.length;
  const out = new Float32Array(256);
  if (n < 2) { for (let i = 0; i < 256; i++) out[i] = i / 255; return out; }
  const dx = [], m = [], t = new Array(n);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(p[i + 1][0] - p[i][0], 1e-6);
    m[i] = (p[i + 1][1] - p[i][1]) / dx[i];
  }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = (m[i - 1] * m[i] <= 0) ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    let y;
    if (x <= p[0][0]) y = p[0][1];
    else if (x >= p[n - 1][0]) y = p[n - 1][1];
    else {
      let k = 0;
      while (k < n - 2 && x > p[k + 1][0]) k++;
      const h = dx[k], s = (x - p[k][0]) / h;
      const s2 = s * s, s3 = s2 * s;
      y = (2 * s3 - 3 * s2 + 1) * p[k][1] + (s3 - 2 * s2 + s) * h * t[k] +
        (-2 * s3 + 3 * s2) * p[k + 1][1] + (s3 - s2) * h * t[k + 1];
    }
    out[i] = Math.min(1, Math.max(0, y));
  }
  return out;
}

function curveIsIdentity(pts) {
  return pts.length === 2 && pts[0][0] === 0 && pts[0][1] === 0 && pts[1][0] === 1 && pts[1][1] === 1;
}

/* ---- Hinh hoc: kich thuoc khung sau khi xoay 90 do ---- */
function frameSize(sw, sh, rot) { return (rot % 2) ? [sh, sw] : [sw, sh]; }

/* 4 goc cua khung cat (don vi pixel khung) -> toa do goc anh (chua xoay thang) */
function cropCornersInBase(geo, fw, fh) {
  const c = geo.crop, a = geo.angle * Math.PI / 180;
  const cx = c.cx * fw, cy = c.cy * fh, hw = c.w * fw / 2, hh = c.h * fh / 2;
  const ca = Math.cos(a), sa = Math.sin(a);
  const res = [];
  for (const [ox, oy] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
    const dx = cx + ox - fw / 2, dy = cy + oy - fh / 2;
    res.push([fw / 2 + ca * dx + sa * dy, fh / 2 - sa * dx + ca * dy]);
  }
  return res;
}
function cropInside(geo, fw, fh) {
  const eps = 0.5;
  return cropCornersInBase(geo, fw, fh).every(p => p[0] >= -eps && p[0] <= fw + eps && p[1] >= -eps && p[1] <= fh + eps);
}
/* Thu nho khung quanh tam cho den khi nam tron trong anh */
function fitCrop(geo, fw, fh) {
  const g = clone(geo);
  if (cropInside(g, fw, fh)) return g.crop;
  const c0 = clone(g.crop);
  let lo = 0.02, hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    g.crop = { cx: c0.cx, cy: c0.cy, w: c0.w * mid, h: c0.h * mid };
    if (cropInside(g, fw, fh)) lo = mid; else hi = mid;
  }
  return { cx: c0.cx, cy: c0.cy, w: c0.w * lo, h: c0.h * lo };
}
/* Khung lon nhat co ti le ar (rong/cao, px) nam trong anh quay goc angle, can giua */
function maxCropForAspect(geo, fw, fh, ar) {
  const g = clone(geo);
  const k = ar * fh / fw;               // w_n = s*k, h_n = s
  const mk = (s) => ({ cx: 0.5, cy: 0.5, w: s * k, h: s });
  let lo = 0, hi = Math.min(1, 1 / k);
  g.crop = mk(hi);
  if (cropInside(g, fw, fh)) return g.crop;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    g.crop = mk(mid);
    if (cropInside(g, fw, fh)) lo = mid; else hi = mid;
  }
  return mk(lo);
}

/* ========================= WebGL ========================= */
const VS = `#version 300 es
in vec2 aPos; out vec2 vUv; uniform float uFlipY;
void main(){ float y = aPos.y*0.5+0.5; vUv = vec2(aPos.x*0.5+0.5, mix(y, 1.0-y, uFlipY)); gl_Position = vec4(aPos,0.0,1.0); }`;

const FS_BLUR = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep;
void main(){
  vec4 c = texture(uTex, vUv)*0.2270270270;
  c += texture(uTex, vUv + uStep*1.3846153846)*0.3162162162;
  c += texture(uTex, vUv - uStep*1.3846153846)*0.3162162162;
  c += texture(uTex, vUv + uStep*3.2307692308)*0.0702702703;
  c += texture(uTex, vUv - uStep*3.2307692308)*0.0702702703;
  o = c;
}`;

const FS_COPY = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D uTex;
void main(){ o = texture(uTex, vUv); }`;

/* Khu nhieu giu canh (bilateral 7x7) - chay mot lan tren GPU, khong can mang/AI */
const FS_DN = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; uniform float uSigR;
void main(){
  vec3 c = texture(uTex, vUv).rgb, acc = vec3(0.0); float ws = 0.0;
  for(int j=-3;j<=3;j++) for(int i=-3;i<=3;i++){
    vec3 s = texture(uTex, vUv + vec2(float(i),float(j))*uPx).rgb, d = s-c;
    float w = exp(-dot(d,d)/(2.0*uSigR*uSigR)) * exp(-float(i*i+j*j)/8.0);
    acc += s*w; ws += w;
  }
  o = vec4(acc/ws, 1.0);
}`;

const FS_MAIN = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 fragColor;
uniform sampler2D uSrc, uBlurS, uBlurL, uLut, uAiTex, uDn; uniform int uShowMask, uMaskOut, uClip;
// hinh hoc
uniform vec2 uFrame, uCropCenterPx, uCropPx; uniform float uAngle; uniform vec2 uFlip; uniform int uRot; uniform float uAspect;
uniform float uShowOutside; uniform vec4 uView; uniform vec3 uBg; uniform float uLod;
// anh
uniform float uExp, uCon, uHl, uSh, uWh, uBk, uTex, uClar, uDehaze, uTemp, uTint, uVib, uSat;
uniform float uSharp, uSharpMask, uNrL, uNrC, uSharpRad, uSharpDet, uNrLD, uNrLCo, uNrCD, uVigRound, uVigHl, uGrainRough;
uniform int uLensOn; uniform float uDist, uVert, uHoriz, uLScale, uCaR, uCaB, uDefr;
uniform float uVigAmt, uVigMid, uVigFeather, uGrain; uniform vec2 uGrainCells;
uniform int uBW, uUseLut;
uniform vec3 uHSL[8];
uniform vec4 uGrade[3]; uniform float uBal;
uniform int uMaskN; uniform vec4 uMaskP[4], uMaskQ[4], uMaskA[4], uMaskB[4], uMaskC[4], uMaskD[4]; uniform vec3 uMaskHSL[32];

vec3 s2l(vec3 c){ return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 l2s(vec3 c){ c=max(c,vec3(0.0)); return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(vec3(0.0031308), c)); }
float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
vec3 rgb2hsv(vec3 c){
  vec4 K=vec4(0.0,-1.0/3.0,2.0/3.0,-1.0); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));
  vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); float e=1.0e-10;
  return vec3(abs(q.z+(q.w-q.y)/(6.0*d+e)), d/(q.x+e), q.x);
}
vec3 hsv2rgb(vec3 c){ vec3 p=abs(fract(c.xxx+vec3(1.0,2.0/3.0,1.0/3.0))*6.0-3.0); return c.z*mix(vec3(1.0),clamp(p-1.0,0.0,1.0),c.y); }
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }

void main(){
  // ---- hinh hoc: toa do dau ra -> toa do anh goc ----
  vec2 ouv = uView.xy + vUv*uView.zw;
  bool outView = (ouv.x<0.0||ouv.y<0.0||ouv.x>1.0||ouv.y>1.0);
  vec2 o = (ouv-0.5)*uCropPx;
  vec2 d = uCropCenterPx + o - 0.5*uFrame;
  float ca=cos(uAngle), sa=sin(uAngle);
  d = vec2(ca*d.x + sa*d.y, -sa*d.x + ca*d.y);
  vec2 b = (0.5*uFrame + d)/uFrame;
  if(uLensOn==1){
    vec2 p = (b-0.5)/uLScale;
    p.x /= (1.0 + uVert*p.y); p.y /= (1.0 + uHoriz*p.x);
    float ar = uFrame.x/uFrame.y;
    vec2 qq = vec2(p.x*ar, p.y);
    float r2 = dot(qq,qq)/(0.25*(ar*ar+1.0));
    qq *= 1.0 + uDist*r2;
    b = vec2(qq.x/ar, qq.y) + 0.5;
  }
  if(uFlip.x>0.5) b.x = 1.0-b.x;
  if(uFlip.y>0.5) b.y = 1.0-b.y;
  vec2 sc = b;
  if(uRot==1) sc = vec2(b.y, 1.0-b.x);
  else if(uRot==2) sc = vec2(1.0-b.x, 1.0-b.y);
  else if(uRot==3) sc = vec2(1.0-b.y, b.x);
  bool outside = (sc.x<0.0||sc.y<0.0||sc.x>1.0||sc.y>1.0);
  sc = clamp(sc, vec2(0.0), vec2(1.0));

  vec3 c0 = texture(uSrc, sc, uLod).rgb;
  if(uLensOn==1){
    if(uCaR!=0.0 || uCaB!=0.0){
      c0.r = texture(uSrc, clamp(0.5+(sc-0.5)*(1.0+uCaR),vec2(0.0),vec2(1.0)), uLod).r;
      c0.b = texture(uSrc, clamp(0.5+(sc-0.5)*(1.0+uCaB),vec2(0.0),vec2(1.0)), uLod).b;
    }
    if(uDefr>0.0){
      vec3 bd = texture(uBlurS, sc).rgb;
      float e = smoothstep(0.03,0.16,abs(luma(c0)-luma(bd)));
      float mx = max(c0.r,max(c0.g,c0.b)), mn = min(c0.r,min(c0.g,c0.b));
      float sat = (mx-mn)/max(mx,0.001);
      vec3 hv = rgb2hsv(c0);
      float pur = smoothstep(0.70,0.76,hv.x)*(1.0-smoothstep(0.86,0.92,hv.x));
      float grn = smoothstep(0.20,0.26,hv.x)*(1.0-smoothstep(0.36,0.42,hv.x));
      float w = max(pur,grn*0.8)*smoothstep(0.2,0.45,sat)*e*uDefr;
      c0 = mix(c0, vec3(luma(c0)), clamp(w,0.0,1.0));
    }
  }
  vec3 bS = texture(uBlurS, sc).rgb;
  vec3 bL = texture(uBlurL, sc).rgb;
  float L0 = luma(c0), Lb = luma(bS), LbL = luma(bL);

  // ---- mat na cuc bo: cong them vao cac thanh truot ----
  vec4 aiv = texture(uAiTex, sc);
  float showM = 0.0, outM = 0.0;
  float dEv=0.0,dCon=0.0,dHl=0.0,dSh=0.0,dTemp=0.0,dSat=0.0,dClar=0.0,dWh=0.0,dBk=0.0,dTex=0.0,dDeh=0.0,dTint=0.0,dVib=0.0,dSharp=0.0,dNrL=0.0,dNrC=0.0;
  float mw[4]=float[4](0.0,0.0,0.0,0.0);
  for(int i=0;i<4;i++){
    if(i>=uMaskN) break;
    vec4 P=uMaskP[i], Q=uMaskQ[i]; float m;
    if(Q.x<0.5){
      vec2 p0=P.xy*vec2(uAspect,1.0), p1=P.zw*vec2(uAspect,1.0); vec2 dd=p1-p0;
      float t=clamp(dot(ouv*vec2(uAspect,1.0)-p0, dd)/max(dot(dd,dd),1.0e-6),0.0,1.0);
      m = 1.0-smoothstep(0.0,1.0,t);
    } else if(Q.x>1.5){
      float a = (i==0)?aiv.x:((i==1)?aiv.y:((i==2)?aiv.z:aiv.w));
      float hh = mix(0.12,0.5,Q.y); m = smoothstep(0.5-hh,0.5+hh,a);
    } else {
      vec2 q=(ouv-P.xy)/max(P.zw,vec2(1.0e-4)); float dist=length(q);
      m = 1.0-smoothstep(clamp(1.0-Q.y,0.0,0.99),1.0,dist);
    }
    if(Q.z>0.5) m=1.0-m;
    if(i==uShowMask) showM=m;
    if(i==uMaskOut) outM=m;
    dEv+=m*uMaskA[i].x; dCon+=m*uMaskA[i].y; dHl+=m*uMaskA[i].z; dSh+=m*uMaskA[i].w;
    dTemp+=m*uMaskB[i].x; dSat+=m*uMaskB[i].y; dClar+=m*uMaskB[i].z; dTint+=m*uMaskB[i].w;
    dWh+=m*uMaskC[i].x; dBk+=m*uMaskC[i].y; dTex+=m*uMaskC[i].z; dDeh+=m*uMaskC[i].w;
    dVib+=m*uMaskD[i].x; dSharp+=m*uMaskD[i].y; dNrL+=m*uMaskD[i].z; dNrC+=m*uMaskD[i].w;
    mw[i]=m;
  }

  // ---- giam nhieu ----
  vec3 c = c0;
  float nrl = clamp(uNrL+dNrL,0.0,1.0), nrc = clamp(uNrC+dNrC,0.0,1.0);
  if(nrl>0.0 || nrc>0.0){
    vec3 dnc = texture(uDn, sc).rgb;
    float Lo = luma(c0), Ld = luma(dnc);
    float Ln = mix(Lo, Ld, nrl), rs = Lo-Ld;
    float ew = smoothstep(0.02,0.08,abs(rs));
    if(uNrLD>0.0) Ln += rs*nrl*uNrLD*0.8*ew; else Ln = mix(Ln, Ld, -uNrLD*0.6*nrl);
    Ln += (Ld-LbL)*uNrLCo*0.5*nrl;
    vec3 chO = c0-vec3(Lo), chD = dnc-vec3(Ld);
    vec3 ch = mix(chO, chD, nrc);
    float ec = smoothstep(0.03,0.12,length(chO-chD));
    if(uNrCD>0.0) ch = mix(ch, chO, nrc*uNrCD*0.8*ec); else ch = mix(ch, chD, -uNrCD*0.6*nrc);
    c = vec3(Ln) + ch;
  }

  // ---- can bang trang + phoi sang (anh tuyen tinh) ----
  vec3 lin = s2l(clamp(c,0.0,1.0));
  float tt=(uTemp+dTemp*100.0)/100.0, ti=(uTint+dTint*100.0)/100.0;
  vec3 gain = vec3(exp(0.32*tt+0.06*ti), exp(-0.16*ti), exp(-0.32*tt+0.06*ti));
  gain /= luma(gain);
  lin *= gain;
  lin *= exp2(uExp + dEv);
  vec3 g = l2s(lin);

  // ---- dehaze ----
  if(uDehaze+dDeh*100.0!=0.0){
    float k=(uDehaze+dDeh*100.0)/100.0;
    if(k>0.0){
      float dark=min(min(bL.r,bL.g),bL.b);
      float t=clamp(1.0-k*0.9*dark/0.95,0.15,1.0);
      g = (g-0.95)/t+0.95;
    } else {
      g = mix(g, vec3(0.78,0.8,0.84), -k*0.45);
    }
  }

  // ---- tuong phan ----
  float con=(uCon+dCon*100.0)/100.0;
  if(con>0.0){
    vec3 cl=clamp(g,0.0,1.0); vec3 s=cl*cl*(3.0-2.0*cl);
    g = mix(g, s, min(con,1.0)); if(con>0.6){ vec3 s2=clamp(g,0.0,1.0); g = mix(g, s2*s2*(3.0-2.0*s2), (con-0.6)*0.6); }
  } else if(con<0.0){
    g = mix(g, 0.5+(g-0.5)*0.35, -con);
  }

  // ---- vung sang / toi / trang / den ----
  float L = luma(g);
  float hl=(uHl+dHl*100.0)/100.0, sh=(uSh+dSh*100.0)/100.0, wh=(uWh+dWh*100.0)/100.0, bk=(uBk+dBk*100.0)/100.0;
  float wHi=smoothstep(0.35,1.0,L), wSh=1.0-smoothstep(0.0,0.65,L);
  float L2=L;
  L2 += hl*0.42*wHi*L;
  L2 += sh*0.34*wSh*(1.0-L);
  L2 += wh*0.28*smoothstep(0.25,1.0,L)*(0.4+L);
  L2 += bk*0.16*(1.0-smoothstep(0.0,0.4,L));
  g += (L2-L);

  // ---- chi tiet cuc bo: texture + clarity ----
  float dF=L0-Lb, dC=L0-LbL;
  float mid=clamp(1.0-pow(abs(2.0*luma(clamp(g,0.0,1.0))-1.0),2.0),0.0,1.0);
  float clar=(uClar+dClar*100.0)/100.0;
  g += vec3((uTex+dTex*100.0)/100.0*0.9*dF + clar*1.1*dC*mid);

  // ---- vibrance / saturation ----
  vec3 gc=clamp(g,0.0,1.0);
  vec3 hsv=rgb2hsv(gc);
  float Lg=luma(g);
  float vib=(uVib+dVib*100.0)/100.0;
  if(vib!=0.0){
    float skin=1.0-smoothstep(0.0,0.1,abs(hsv.x-0.07));
    float f = vib>0.0 ? 1.0+vib*(1.0-hsv.y)*(1.0-0.55*skin)*1.2 : 1.0+vib*(0.5+0.5*hsv.y);
    g = vec3(Lg)+(g-vec3(Lg))*f;
  }
  float sat=(uSat+dSat*100.0)/100.0;
  g = vec3(Lg)+(g-vec3(Lg))*(1.0+sat);

  // ---- tron mau HSL ----
  gc=clamp(g,0.0,1.0); hsv=rgb2hsv(gc);
  {
    float h=hsv.x*360.0;
    float cen[9]=float[9](0.0,30.0,60.0,120.0,180.0,240.0,270.0,300.0,360.0);
    int a=7,bi=0; float t=0.0;
    for(int i=0;i<8;i++){ if(h>=cen[i]&&h<cen[i+1]){ a=i; bi=(i+1)%8; t=(h-cen[i])/(cen[i+1]-cen[i]); } }
    t=smoothstep(0.0,1.0,t);
    vec3 adj=mix(uHSL[a],uHSL[bi],t);
    for(int i=0;i<4;i++){ if(i>=uMaskN) break; adj += mw[i]*mix(uMaskHSL[i*8+a],uMaskHSL[i*8+bi],t); }
    float ws=smoothstep(0.02,0.30,hsv.y)*smoothstep(0.02,0.12,hsv.z);
    if(adj!=vec3(0.0)){
      hsv.x=fract(hsv.x+adj.x*(30.0/360.0)*ws+1.0);
      hsv.y=clamp(hsv.y*(1.0+adj.y*ws),0.0,1.0);
      vec3 r=hsv2rgb(hsv);
      float lum=adj.z*ws*0.65;
      g = r*(1.0+lum) + (lum<0.0?vec3(0.0):vec3(lum*0.25));
    }
  }
  if(uBW==1){ g=vec3(luma(g)); }

  // ---- phoi mau theo vung sang ----
  {
    float Lq=luma(clamp(g,0.0,1.0));
    float midp=clamp(0.5+uBal*0.22,0.2,0.8);
    float wS=1.0-smoothstep(0.0,midp,Lq), wH=smoothstep(midp,1.0,Lq), wM=1.0-wS-wH;
    float ws3[3]=float[3](wS,wM,wH);
    for(int i=0;i<3;i++){
      vec4 G=uGrade[i];
      if(G.y>0.0){
        vec3 tc=hsv2rgb(vec3(G.x,1.0,1.0));
        g += (tc-vec3(luma(tc)))*G.y*ws3[i]*0.55;
      }
      g += G.z*ws3[i]*0.30;
    }
  }

  // ---- duong cong ----
  if(uUseLut==1){
    vec3 gcv=clamp(g,0.0,1.0)*0.99609375+0.001953125;
    g = vec3(texture(uLut,vec2(gcv.r,0.5)).r, texture(uLut,vec2(gcv.g,0.5)).g, texture(uLut,vec2(gcv.b,0.5)).b);
  }

  // ---- lam net ----
  float shp = clamp(uSharp+dSharp,0.0,1.5);
  if(shp>0.0){
    float edge=smoothstep(uSharpMask*0.06,uSharpMask*0.06+0.04,abs(L0-Lb));
    vec3 hf = c0-mix(bS,bL,uSharpRad);
    float dm = mix(0.02,1.0,uSharpDet);
    hf = clamp(hf,vec3(-dm),vec3(dm));
    g += hf*shp*1.6*mix(1.0,edge,step(0.001,uSharpMask));
  }

  // ---- vignette ----
  if(uVigAmt!=0.0){
    vec2 q=(ouv-0.5)*2.0; float r=length(q)/1.41421356;
    { float asp=max(uAspect,0.01); vec2 qc = vec2(q.x*asp, q.y); float rc = length(qc)/sqrt(asp*asp+1.0); r = mix(r, rc, clamp(uVigRound,0.0,1.0)); }
    float st=uVigMid*0.95, en=st+uVigFeather*0.9+0.05;
    float v=smoothstep(st,en,r);
    float hiP = 1.0 - uVigHl*smoothstep(0.45,0.95,luma(clamp(g,0.0,1.0)));
    v *= hiP;
    if(uVigAmt<0.0) g*=1.0+uVigAmt*v; else g=mix(g,vec3(1.0),uVigAmt*v*0.85);
  }

  // ---- hat nhieu (grain) ----
  if(uGrain>0.0){
    vec2 gp=floor(ouv*uGrainCells);
    float nS=0.0;
    for(int k=0;k<4;k++){ vec2 o2=vec2(float(k&1),float(k>>1)); nS+=hash12(gp+o2)+hash12(gp+o2+17.31)-1.0; }
    nS*=0.5;
    float nC=hash12(gp)+hash12(gp+17.31)-1.0;
    float n=mix(nS,nC,uGrainRough);
    float Lq=luma(clamp(g,0.0,1.0));
    g += n*uGrain*0.28*(1.0-pow(abs(2.0*Lq-1.0),3.0)*0.7);
  }

  if(uShowMask>=0) g = mix(g, vec3(1.0,0.2,0.25), showM*0.5);
  // dither nhe de tranh bac thang mau
  g += (hash12(gl_FragCoord.xy)-0.5)/255.0;
  if(uMaskOut>=0){ fragColor = vec4(vec3(outM),1.0); return; }
  vec3 gOut = clamp(g,0.0,1.0);
  if(uClip==1){
    if(max(gOut.r,max(gOut.g,gOut.b))>=0.990) gOut = vec3(1.0,0.12,0.12);
    else if(min(gOut.r,min(gOut.g,gOut.b))<=0.006) gOut = vec3(0.12,0.35,1.0);
  }
  fragColor = outView ? vec4(uBg,1.0) : (outside ? vec4(vec3(0.055)*uShowOutside, 1.0) : vec4(gOut,1.0));
}`;

class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, premultipliedAlpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Thiết bị không hỗ trợ WebGL2');
    this.gl = gl;
    this.maxTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    this.tex = {};
    this.prog = {
      main: this._prog(VS, FS_MAIN),
      blur: this._prog(VS, FS_BLUR),
      copy: this._prog(VS, FS_COPY),
      dn: this._prog(VS, FS_DN)
    };
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    for (const k in this.prog) {
      const loc = gl.getAttribLocation(this.prog[k].p, 'aPos');
      if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0); }
    }
    this.lutTex = gl.createTexture();
    this.aiTex = this._newTex(1, 1, gl.LINEAR); this.aiKey = '';
    this.lutKey = '';
    this.fbo = gl.createFramebuffer();
    this.sw = 0; this.sh = 0;
  }

  _prog(vs, fs) {
    const gl = this.gl;
    const mk = (t, s) => {
      const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(sh));
      return sh;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  _newTex(w, h, filter, mip) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  _pass(prog, target, w, h, bind, flipY) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? this.fbo : null);
    if (target) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog.p);
    gl.bindVertexArray(this.vao);
    gl.uniform1f(prog.u.uFlipY, flipY ? 1 : 0);
    bind(prog.u);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  _blur(srcTex, dstTex, tmpTex, w, h, scale, iters) {
    const gl = this.gl, P = this.prog.blur;
    let from = srcTex;
    for (let i = 0; i < iters; i++) {
      this._pass(P, tmpTex, w, h, (u) => {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from);
        gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uStep, scale / w, 0);
      });
      this._pass(P, dstTex, w, h, (u) => {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tmpTex);
        gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uStep, 0, scale / h);
      });
      from = dstTex;
    }
  }

  /* Nap anh (HTMLImageElement/ImageBitmap/Canvas) thanh bo texture ket cau o kich thuoc toi da maxSide */
  setSource(img, maxSide) {
    const gl = this.gl;
    this.freeSource();
    const iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
    const k = Math.min(1, maxSide / Math.max(iw, ih), this.maxTex / Math.max(iw, ih));
    const w = Math.max(2, Math.round(iw * k)), h = Math.max(2, Math.round(ih * k));
    let srcForTex = img;
    if (k < 1 || !(img instanceof HTMLCanvasElement)) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high';
      // giam dan tung buoc de giu chat luong khi thu nho manh
      if (k < 0.5) {
        let cw = iw, ch = ih, cur = img;
        while (cw * 0.5 > w) {
          const nw = Math.max(w, Math.round(cw * 0.5)), nh = Math.max(h, Math.round(ch * 0.5));
          const t = document.createElement('canvas'); t.width = nw; t.height = nh;
          const tc = t.getContext('2d'); tc.imageSmoothingQuality = 'high'; tc.drawImage(cur, 0, 0, nw, nh);
          cur = t; cw = nw; ch = nh;
        }
        cx.drawImage(cur, 0, 0, w, h);
      } else cx.drawImage(img, 0, 0, w, h);
      srcForTex = c;
    }
    this.sw = w; this.sh = h;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcForTex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex.src = t;

    // lam mo nho (chi tiet min) o do phan giai day du
    const scale = Math.max(w, h) / 1600;
    const tmp = this._newTex(w, h, gl.LINEAR);
    this.tex.blurS = this._newTex(w, h, gl.LINEAR);
    this._blur(t, this.tex.blurS, tmp, w, h, Math.max(0.5, scale), 1);
    gl.deleteTexture(tmp);
    // lam mo lon (clarity/dehaze) o 1/6 kich thuoc
    const lw = Math.max(16, Math.round(w / 6)), lh = Math.max(16, Math.round(h / 6));
    const ds = this._newTex(lw, lh, gl.LINEAR);
    this._pass(this.prog.copy, ds, lw, lh, (u) => {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u.uTex, 0);
    });
    const tmp2 = this._newTex(lw, lh, gl.LINEAR);
    this.tex.blurL = this._newTex(lw, lh, gl.LINEAR);
    this._blur(ds, this.tex.blurL, tmp2, lw, lh, 2, 3);
    gl.deleteTexture(ds); gl.deleteTexture(tmp2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { w, h };
  }

  /* Mat na AI (kenh R,G,B,A ung voi mat na so 0..3), toa do theo anh nguon. list: [{w,h,data} hoac null] */
  setAiMasks(list, key) {
    const gl = this.gl;
    key = key || '';
    if (key === this.aiKey) return;
    this.aiKey = key;
    const first = list.find((x) => x);
    gl.bindTexture(gl.TEXTURE_2D, this.aiTex);
    if (!first) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return; }
    const W = first.w, H = first.h, px = new Uint8Array(W * H * 4);
    list.slice(0, 4).forEach((mk, c) => {
      if (!mk) return;
      for (let y = 0; y < H; y++) {
        const sy = Math.min(mk.h - 1, Math.floor(y * mk.h / H));
        for (let x = 0; x < W; x++) { const sx = Math.min(mk.w - 1, Math.floor(x * mk.w / W)); px[(y * W + x) * 4 + c] = mk.data[sy * mk.w + sx]; }
      }
    });
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /* Anh da khu nhieu (tao khi can, tai su dung cho den khi doi anh nguon) */
  ensureDn() {
    if (this.tex.dn || !this.tex.src) return;
    const gl = this.gl, w = this.sw, h = this.sh;
    const a = this._newTex(w, h, gl.LINEAR), b = this._newTex(w, h, gl.LINEAR);
    const step = Math.max(1, Math.max(w, h) / 2400);
    const run = (from, to, sig) => this._pass(this.prog.dn, to, w, h, (u) => {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from); gl.uniform1i(u.uTex, 0);
      gl.uniform2f(u.uPx, step / w, step / h); gl.uniform1f(u.uSigR, sig);
    });
    run(this.tex.src, a, 0.09); run(a, b, 0.07);
    gl.deleteTexture(a);
    this.tex.dn = b;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  freeSource() {
    const gl = this.gl;
    for (const k of ['src', 'blurS', 'blurL', 'dn']) { if (this.tex[k]) gl.deleteTexture(this.tex[k]); this.tex[k] = null; }
  }

  destroy() {
    this.freeSource();
    const ext = this.gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
  }

  /* Kich thuoc dau ra (px) cua mot khung cat o do phan giai nguon hien tai */
  outputSize(geo) {
    const [fw, fh] = frameSize(this.sw, this.sh, geo.rot);
    return [Math.max(1, Math.round(geo.crop.w * fw)), Math.max(1, Math.round(geo.crop.h * fh))];
  }

  _lut(p) {
    const gl = this.gl;
    const c = p.curve;
    const pc = p.pcurve || { hl: 0, li: 0, da: 0, sh: 0, s1: 25, s2: 50, s3: 75 };
    const key = JSON.stringify([c, pc]);
    if (key === this.lutKey) return this.lutUse;
    this.lutKey = key;
    const pcId = !(pc.hl || pc.li || pc.da || pc.sh);
    const idn = pcId && curveIsIdentity(c.rgb) && curveIsIdentity(c.r) && curveIsIdentity(c.g) && curveIsIdentity(c.b);
    this.lutUse = idn ? 0 : 1;
    if (!idn) {
      const m0 = curveLUT(c.rgb), r = curveLUT(c.r), g = curveLUT(c.g), b = curveLUT(c.b);
      const m = m0.slice();
      if (!pcId) {
        let prev = 0;
        for (let i = 0; i < 256; i++) {
          const x = paraY(pc, i / 255), v = Math.max(0, Math.min(1, x)) * 255, lo = Math.floor(v), hi2 = Math.min(255, lo + 1);
          let y = m0[lo] + (m0[hi2] - m0[lo]) * (v - lo);
          y = Math.max(prev, y); prev = y; m[i] = y;
        }
      }
      const data = new Uint8Array(256 * 4);
      const at = (arr, v) => arr[Math.max(0, Math.min(255, Math.round(v * 255)))];
      for (let i = 0; i < 256; i++) {
        data[i * 4] = Math.round(at(r, m[i]) * 255);
        data[i * 4 + 1] = Math.round(at(g, m[i]) * 255);
        data[i * 4 + 2] = Math.round(at(b, m[i]) * 255);
        data[i * 4 + 3] = 255;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    return this.lutUse;
  }

  /* Ve ra canvas (mac dinh) hoac ra texture nho de lay histogram.
     opts: {width,height (px dau ra), showOutside, geoOverride, toFbo} */
  render(p, opts) {
    opts = opts || {};
    const gl = this.gl;
    if (!this.tex.src) return;
    const geo = opts.geo || p.geo;
    const [fw, fh] = frameSize(this.sw, this.sh, geo.rot);
    const [ow, oh] = this.outputSize(geo);
    let W = opts.width || ow, H = opts.height || oh;
    const toFbo = !!opts.toFbo;
    if (!toFbo) {
      if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    }
    if (p.nrL > 0 || p.nrC > 0 || (p.masks || []).some((m) => m.adj && (m.adj.nrL || m.adj.nrC))) this.ensureDn();
    const use = this._lut(p);
    let target = null;
    if (toFbo) {
      if (!this.histTex || this.histW !== W || this.histH !== H) {
        if (this.histTex) gl.deleteTexture(this.histTex);
        this.histTex = this._newTex(W, H, gl.NEAREST); this.histW = W; this.histH = H;
      }
      target = this.histTex;
    }
    const P = this.prog.main;
    this._pass(P, target, W, H, (u) => {
      const bt = (unit, tex, name) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u[name], unit); };
      bt(0, this.tex.src, 'uSrc'); bt(1, this.tex.blurS, 'uBlurS'); bt(2, this.tex.blurL, 'uBlurL'); bt(3, this.lutTex, 'uLut'); bt(4, this.aiTex, 'uAiTex'); bt(5, this.tex.dn || this.tex.src, 'uDn');
      gl.uniform1i(u.uClip, opts.clip ? 1 : 0); gl.uniform1i(u.uShowMask, opts.showMask == null ? -1 : opts.showMask); gl.uniform1i(u.uMaskOut, opts.maskOut == null ? -1 : opts.maskOut);
      gl.uniform1i(u.uUseLut, use);
      gl.uniform2f(u.uFrame, fw, fh);
      gl.uniform2f(u.uCropCenterPx, geo.crop.cx * fw, geo.crop.cy * fh);
      gl.uniform2f(u.uCropPx, geo.crop.w * fw, geo.crop.h * fh);
      gl.uniform1f(u.uAngle, geo.angle * Math.PI / 180);
      gl.uniform2f(u.uFlip, geo.flipX ? 1 : 0, geo.flipY ? 1 : 0);
      gl.uniform1i(u.uRot, geo.rot % 4);
      gl.uniform1f(u.uAspect, (geo.crop.w * fw) / (geo.crop.h * fh));
      gl.uniform1f(u.uShowOutside, opts.showOutside ? 1 : 0);
      const vw = opts.view || [0, 0, 1, 1]; gl.uniform4f(u.uView, vw[0], vw[1], vw[2], vw[3]);
      const bg = opts.bg || [0, 0, 0]; gl.uniform3f(u.uBg, bg[0], bg[1], bg[2]);
      gl.uniform1f(u.uLod, -0.5);
      const f = (n, v) => gl.uniform1f(u[n], v);
      f('uExp', p.exposure); f('uCon', p.contrast); f('uHl', p.highlights); f('uSh', p.shadows);
      f('uWh', p.whites); f('uBk', p.blacks); f('uTex', p.texture); f('uClar', p.clarity); f('uDehaze', p.dehaze);
      f('uTemp', p.temp); f('uTint', p.tint); f('uVib', p.vibrance); f('uSat', p.saturation);
      f('uSharp', p.sharp / 100); f('uSharpMask', p.sharpMask / 100); f('uNrL', p.nrL / 100); f('uNrC', p.nrC / 100);
      f('uVigAmt', p.vigAmt / 100); f('uVigMid', p.vigMid / 100); f('uVigFeather', p.vigFeather / 100);
      f('uGrain', p.grain / 100);
      f('uSharpRad', p.sharpRadius / 100); f('uSharpDet', p.sharpDetail / 100);
      f('uNrLD', (p.nrLD - 50) / 50); f('uNrLCo', p.nrLCo / 100); f('uNrCD', (p.nrCD - 50) / 50);
      f('uVigRound', p.vigRound / 100); f('uVigHl', p.vigHl / 100); f('uGrainRough', p.grainRough / 100);
      { const L = p.lens || {}; const on = !!(L.dist || L.vert || L.horiz || (L.scale && L.scale !== 100) || L.caRC || L.caBY || L.defringe);
        gl.uniform1i(u.uLensOn, on ? 1 : 0);
        f('uDist', -(L.dist || 0) / 100 * 0.5); f('uVert', (L.vert || 0) / 100 * 0.5); f('uHoriz', (L.horiz || 0) / 100 * 0.5);
        f('uLScale', (L.scale || 100) / 100); f('uCaR', (L.caRC || 0) / 100 * 0.01); f('uCaB', (L.caBY || 0) / 100 * 0.01); f('uDefr', (L.defringe || 0) / 100); }
      const outLong = Math.max(ow, oh);
      const cell = (1 + p.grainSize / 100 * 3.5) * (outLong / 1500);
      gl.uniform2f(u.uGrainCells, ow / Math.max(cell, 0.5), oh / Math.max(cell, 0.5));
      gl.uniform1i(u.uBW, p.bw ? 1 : 0);
      const hsl = new Float32Array(24);
      for (let i = 0; i < 8; i++) { hsl[i * 3] = p.hsl.h[i] / 100; hsl[i * 3 + 1] = p.hsl.s[i] / 100; hsl[i * 3 + 2] = p.hsl.l[i] / 100; }
      gl.uniform3fv(u.uHSL, hsl);
      const gr = new Float32Array(12);
      [p.grade.sh, p.grade.mid, p.grade.hi].forEach((z, i) => { gr[i * 4] = ((z.h % 360) + 360) % 360 / 360; gr[i * 4 + 1] = z.s / 100; gr[i * 4 + 2] = z.l / 100; });
      gl.uniform4fv(u.uGrade, gr);
      f('uBal', p.grade.balance / 100);
      const ms = p.masks.slice(0, 4);
      gl.uniform1i(u.uMaskN, ms.length);
      const MP = new Float32Array(16), MQ = new Float32Array(16), MA = new Float32Array(16), MB = new Float32Array(16), MC = new Float32Array(16), MD = new Float32Array(16), MH = new Float32Array(96);
      ms.forEach((m, i) => {
        if (m.type === 'ai') { MP.set([0, 0, 1, 1], i * 4); MQ.set([2, m.soft == null ? 0.3 : m.soft, m.invert ? 1 : 0, 0], i * 4); }
        else if (m.type === 'lin') { MP.set([m.x0, m.y0, m.x1, m.y1], i * 4); MQ.set([0, 0, m.invert ? 1 : 0, 0], i * 4); }
        else { MP.set([m.cx, m.cy, Math.max(m.rx, 0.001), Math.max(m.ry, 0.001)], i * 4); MQ.set([1, m.feather, m.invert ? 1 : 0, 0], i * 4); }
        const a = m.adj;
        MA.set([a.exposure, a.contrast / 100, a.highlights / 100, a.shadows / 100], i * 4);
        const z = (v) => (v || 0) / 100;
        MB.set([a.temp / 100, a.saturation / 100, a.clarity / 100, z(a.tint)], i * 4);
        MC.set([z(a.whites), z(a.blacks), z(a.texture), z(a.dehaze)], i * 4);
        MD.set([z(a.vibrance), z(a.sharp), z(a.nrL), z(a.nrC)], i * 4);
        if (a.hsl) for (let k = 0; k < 8; k++) { MH[(i * 8 + k) * 3] = z(a.hsl.h[k]); MH[(i * 8 + k) * 3 + 1] = z(a.hsl.s[k]); MH[(i * 8 + k) * 3 + 2] = z(a.hsl.l[k]); }
      });
      gl.uniform4fv(u.uMaskP, MP); gl.uniform4fv(u.uMaskQ, MQ); gl.uniform4fv(u.uMaskA, MA); gl.uniform4fv(u.uMaskB, MB); gl.uniform4fv(u.uMaskC, MC); gl.uniform4fv(u.uMaskD, MD); gl.uniform3fv(u.uMaskHSL, MH);
    }, !toFbo);
  }

  /* doc mau (RGB 0-255) tai diem (x,y) tren canvas dang hien thi, trung binh 3x3 */
  readPixel(x, y) {
    const gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    x = Math.max(1, Math.min(W - 2, Math.round(x))); y = Math.max(1, Math.min(H - 2, Math.round(y)));
    const px = new Uint8Array(36);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(x - 1, H - 1 - y - 1, 3, 3, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let r = 0, g = 0, b = 0; for (let i = 0; i < 9; i++) { r += px[i * 4]; g += px[i * 4 + 1]; b += px[i * 4 + 2]; }
    return [r / 9, g / 9, b / 9];
  }

  /* Ve anh da chinh ra canvas 2D nho (anh thu nho, xem truoc) */
  readImage(p, maxSide, geo) {
    const gl = this.gl, g = geo || p.geo;
    const [ow, oh] = this.outputSize(g), k = Math.min(1, maxSide / Math.max(ow, oh));
    const W = Math.max(8, Math.round(ow * k)), H = Math.max(8, Math.round(oh * k));
    this.render(p, { width: W, height: H, toFbo: true, geo: g });
    const px = new Uint8Array(W * H * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.histTex, 0);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const id = new ImageData(W, H);
    for (let y = 0; y < H; y++) id.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    c.getContext('2d').putImageData(id, 0, 0);
    return c;
  }

  /* Histogram 3 kenh tu mot ban ve nho */
  histogram(p, maxW) {
    const gl = this.gl;
    const [ow, oh] = this.outputSize(p.geo);
    const W = Math.max(8, Math.min(maxW || 160, ow)), H = Math.max(8, Math.round(W * oh / ow));
    this.render(p, { width: W, height: H, toFbo: true });
    const px = new Uint8Array(W * H * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.histTex, 0);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const hist = [new Float32Array(256), new Float32Array(256), new Float32Array(256)];
    for (let i = 0; i < W * H; i++) { hist[0][px[i * 4]]++; hist[1][px[i * 4 + 1]]++; hist[2][px[i * 4 + 2]]++; }
    return hist;
  }
}

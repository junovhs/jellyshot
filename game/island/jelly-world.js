// Canonical playable island: depth-sorted WebGL2 set pieces, instanced cel sprites,
// recorded hit clips, shadows, particles and detached accessory sprites.
// No live Three.js ragdoll scene runs in the game. See CANONICAL-RENDERING-DIRECTION.md.
//
// Coordinates are the entrance scene's units (scenes/entrance.js); "y" is where a thing stands on screen.
// The ragdoll world uses the pop demo's convention: ground y gy = Y0 + (y - Y0) / sin(pitch).
import * as THREE from 'three';
import { celKit } from '../jelly-cel.js';
import { ASSETS, ASSETS_BY_ID, OUTFIT_PRESETS, HUES, assetsForSlot, ambientAssetsForSlot } from '../jelly-assets.js';
import { createScope } from './scope.js';
import { DEFAULT_PHYSICS_PARAMS as JP, computeBurstLayout } from '../jelly-burst.js';

const worldStartMs = performance.now();
const M = window.JELLY_CEL, HM = window.JELLY_HIT, ENT = window.SCENES.entrance;
if (!Number.isFinite(M?.pitch) || !Number.isFinite(HM?.pitch) || Math.abs(M.pitch - HM.pitch) > 1e-4) {
  throw new Error(`Manifest pitch mismatch: cel=${M?.pitch}, hit=${HM?.pitch}`);
}
const [W0, H0] = ENT.size;
const PITCH = M.pitch, FS = Math.sin(PITCH), K = Math.cos(PITCH), Y0 = H0 / 2;
const toScreenY = gy => Y0 + (gy - Y0) * FS, toGroundY = sy => Y0 + (sy - Y0) / FS;
const kit = celKit(PITCH);
const rnd = (a, b) => a + Math.random() * (b - a);
const pow = (a, b, p) => a + Math.pow(Math.random(), p) * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = a => a[Math.floor(Math.random() * a.length)];
const S = () => window.ISLAND_S();          // the island's settings (sliders)
const VIEW = () => window.ISLAND_VIEW;      // the island's pan / zoom
const playMode = document.body.hasAttribute('data-play');
const liteMode = document.body.hasAttribute('data-lite');

/* ---------- canvas & GL ---------- */
const frameEl = document.getElementById('frame');
const frameSize = () => [frameEl.clientWidth || innerWidth, frameEl.clientHeight || innerHeight];
const canvas = document.createElement('canvas');
const ov = document.createElement('canvas');
for (const [c, z] of [[canvas, 1], [ov, 2]]) { Object.assign(c.style, { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: z }); frameEl.append(c); }
const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: true });
if (!gl) throw new Error('WebGL2 needed for the island jellies');
const FLOAT = !!gl.getExtension('EXT_color_buffer_float');
gl.getExtension('OES_texture_float_linear');
const oc = ov.getContext('2d');

function prog(vs, fs) {
  const p = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(t); gl.shaderSource(s, '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n' + src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}
function target(w, h, float, depth = false) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, float ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  let d = null;
  if (depth) { d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); }
  return { t, f, d, w, h, float: !!float };
}
function freeTarget(x) { if (!x) return; gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); if (x.d) gl.deleteRenderbuffer(x.d); }
const clearTarget = (x, depth) => { gl.bindFramebuffer(gl.FRAMEBUFFER, x.f); gl.viewport(0, 0, x.w, x.h); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | (depth ? gl.DEPTH_BUFFER_BIT : 0)); };
function texImg(src, { premul = true, mips = true, repeat = false, internal = gl.RGBA8, format = gl.RGBA, flipY = false, maxLevel = 1000 } = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, format, gl.UNSIGNED_BYTE, src);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
  if (mips) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, maxLevel); gl.generateMipmap(gl.TEXTURE_2D); }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
  return t;
}
function dataTex(w, h, data) {   // RGBA32F, nearest, for texelFetch
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, data);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return t;
}
const loadImg = src => new Promise((r, e) => { const i = new Image(); i.onload = () => r(i); i.onerror = e; i.src = src; });
function canvasTex(w, h, draw, opts) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return texImg(c, opts); }

const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
const fsVao = gl.createVertexArray(); gl.bindVertexArray(fsVao); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
function bindTex(prg, list) { list.forEach(([t, n], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(prg.u[n], i); }); }
let frameDrawCalls = 0, lastDrawCalls = 0;
const drawQuad = () => { frameDrawCalls++; gl.bindVertexArray(fsVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
const drawInstanced = n => { frameDrawCalls++; gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); };

/* ---------- shaders ---------- */
// scene units -> clip space through the on-screen window (x0, y0, w, h)
const VIEW_GLSL = `uniform vec4 uView; vec4 toClip(vec2 p) { return vec4((p.x - uView.x) / uView.z * 2. - 1., 1. - (p.y - uView.y) / uView.w * 2., 0., 1.); }
  // depth for the hidden-jelly silhouettes: nearer the viewer (lower on screen) = smaller
  float depthOf(float z) { return (1. - clamp((z + 1000.) / 4000., 0., 1.)) * 2. - 1.; }`;
const depthOf = z => (1 - clamp((z + 1000) / 4000, 0, 1)) * 2 - 1;
// Point lights (the cursor flashlight): each lights a jelly with a crisp cel band on the side facing it.
const LIGHT_GLSL = `
  uniform vec4 uL[8]; uniform vec4 uLC[8];   // scene x, ground y, height, radius; colour x strength
  uniform vec2 uSun;   // the atmosphere's sun (strength) and shade (strength)
  // the jelly answers the atmosphere's sun: warmer on the side toward the top-left sun, cooler violet away from it
  vec3 sunLight(vec3 col, vec3 N) {
    float l = smoothstep(-.35, .6, dot(N, normalize(vec3(-.55, .55, .62))));
    vec3 k = mix(mix(vec3(1.), vec3(.86, .84, .97), uSun.y * .9), mix(vec3(1.), vec3(1.07, 1.03, .97), uSun.x), l);
    return col * k;
  }
  vec3 celLight(vec3 col, vec3 N, vec2 P) {
    vec3 add = vec3(0.);
    for (int i = 0; i < 8; i++) {
      if (uL[i].w <= 0.) continue;
      vec2 d = vec2(uL[i].x, uL[i].y - uL[i].z * ${K.toFixed(4)}) - P;
      float fall = 1. - smoothstep(uL[i].w * .35, uL[i].w, length(d));
      vec3 L = normalize(vec3(d.x, -d.y, uL[i].w * .3));
      add += uLC[i].rgb * smoothstep(.16, .24, dot(N, L)) * fall;
    }
    return col + col * add * .9 + add * .12;
  }`;
const FS_V = `layout(location=0) in vec2 corner; out vec2 vUv; void main() { vUv = corner * .5 + .5; gl_Position = vec4(corner, 0., 1.); }`;
// a field's rect on screen: uClip = (left, bottom, right, top) in clip space
const RECT_V = `layout(location=0) in vec2 corner; uniform vec4 uClip; out vec2 vUv; void main() { vUv = corner * .5 + .5; gl_Position = vec4(mix(uClip.xy, uClip.zw, vUv), 0., 1.); }`;

// metaball syrup stamps (pop demo, unchanged but for the window)
const stamp = prog(`${VIEW_GLSL}
  layout(location=0) in vec2 corner; layout(location=1) in vec4 cu; layout(location=2) in vec2 ab; layout(location=3) in vec4 colw; layout(location=4) in float seq;
  layout(location=5) in float gz;   // the screen y of the ground under the stamp: its depth among pieces and jellies
  uniform vec3 uGround; out vec2 vP; out vec4 vC; flat out float vSeq; flat out float vZ;
  void main() {
    vec2 v = vec2(-cu.w, cu.z);
    vec2 p = cu.xy + cu.zw * corner.x * ab.x + v * corner.y * ab.y;
    if (uGround.z > .5) p.y = uGround.x + (p.y - uGround.x) * uGround.y;
    vP = corner; vC = colw; vSeq = seq; vZ = depthOf(gz) * .5 + .5; gl_Position = toClip(p);
  }`, `
  in vec2 vP; in vec4 vC; flat in float vSeq; flat in float vZ; out vec4 o; uniform float uPass;
  void main() {
    float d = dot(vP, vP); if (d >= 1.) discard;
    float k = 1. - d; k = k * k * k; float w = vC.a * k;
    if (uPass < .5) { o = vec4(vC.rgb * w, w); return; }
    if (w < .03) discard;
    o = vec4(vC.rgb, vZ); gl_FragDepth = clamp(.95 - vSeq * .0005 - w * .0004, 0., 1.);
  }`);

// sprites: textures (0), soft blobs into the shadow buffer (1), rings and dots (2), ragdoll render target with the
// pop demo's ACES composite (3)
const sprite = prog(`${VIEW_GLSL}
  layout(location=0) in vec2 corner; uniform vec4 uRect; uniform vec4 uUv; uniform float uRot;
  out vec2 vUv; out vec2 vC;
  void main() {
    vec2 c = corner * .5 + .5, q = (c - .5) * uRect.zw; float s = sin(uRot), co = cos(uRot);
    q = vec2(q.x * co - q.y * s, q.x * s + q.y * co);
    vUv = uUv.xy + c * uUv.zw; vC = corner; gl_Position = toClip(uRect.xy + q);
  }`, `
  in vec2 vUv; in vec2 vC; out vec4 o; uniform sampler2D uTex; uniform float uMode, uAlpha, uRing; uniform vec3 uTint;
  void main() {
    if (uMode > 2.5) {
      vec4 t = texture(uTex, vUv); if (t.a < .003) discard;
      vec3 c = t.rgb / t.a * (1.05 / .6);
      c = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * c;
      c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);
      c = clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
      float a = t.a * uAlpha; o = vec4(c * a, a); return;
    }
    if (uMode > 1.5) {
      float d = length(vC);
      float a = uRing > .5 ? exp(-pow((d - .82) / .11, 2.)) * step(d, 1.) : pow(max(0., 1. - d * d), 1.3);
      o = vec4(uTint * a * uAlpha, a * uAlpha); return;
    }
    if (uMode > .5) { float d = length(vC); float a = smoothstep(1., .55, d) * uAlpha; o = vec4(0., 0., 0., a); return; }
    vec4 t = texture(uTex, vUv); o = t * uAlpha;
  }`);

// a set piece: its image standing on its ground point. mode 0 = the piece; mode 1 = the syrup layer, cut to the
// piece's own shape (puddles on the pier); rustle = a bush's sway and squash (shot jelly landing in it)
const piece = prog(`${VIEW_GLSL}
  layout(location=0) in vec2 corner; uniform vec4 uRect; uniform vec3 uRustle; uniform float uFlip, uDepth; out vec2 vUv; out vec2 vScr; out vec2 vScene;
  void main() {
    vec2 c = corner * .5 + .5;
    vec2 q = vec2((c.x - .5) * uRect.z, -c.y * uRect.w);   // from the ground point, up
    q.x *= 1. + uRustle.y; q.y *= 1. - uRustle.y * .8;
    float s = sin(uRustle.x), co = cos(uRustle.x); q = vec2(q.x * co - q.y * s, q.x * s + q.y * co);
    vUv = vec2(uFlip > .5 ? 1. - c.x : c.x, 1. - c.y);
    gl_Position = toClip(uRect.xy + q); vScr = gl_Position.xy * .5 + .5; gl_Position.z = uDepth; vScene = uRect.xy + q;
  }`, `
  in vec2 vUv; in vec2 vScr; in vec2 vScene; out vec4 o; uniform sampler2D uTex, uLayer; uniform float uMode, uShOp; uniform vec3 uShTint; uniform vec4 uClip;
  uniform vec4 uHoles[8]; uniform int uNH;   // foliage: soft see-through circles around jellies standing behind it
  void main() {
    if (vUv.x < uClip.x || vUv.y < uClip.y || vUv.x > uClip.z || vUv.y > uClip.w) discard;   // one part of the piece
    vec4 t = texture(uTex, vUv, -.6);   // biased toward the sharper mip: the generated art drawn small stays crisp
    // mode 2: the shadow buffer multiplied onto the piece (drawn with a multiply blend), so shadows fall on the pier
    if (uMode > 1.5) { float a = texture(uLayer, vScr).a * uShOp * t.a; o = vec4(mix(vec3(1.), uShTint, a), 1.); return; }
    if (uMode > .5) { o = texture(uLayer, vScr) * t.a; return; }
    for (int i = 0; i < 8; i++) { if (i >= uNH) break; vec4 h = uHoles[i];
      t *= mix(.22, 1., smoothstep(h.z * .55, h.z, length((vScene - h.xy) * vec2(1., 1.15)))); }
    if (t.a < .02) discard;   // empty pixels keep the depth of whatever is behind
    o = t;
  }`);

// piece drop shadow: the pre-blurred silhouette (shadowFor), offset, hardened and trimmed from the top, as contact.js
const pshadow = prog(`${VIEW_GLSL}
  layout(location=0) in vec2 corner; uniform vec4 uRect; uniform vec2 uOff; uniform float uFlip; out vec2 vUv;
  void main() { vec2 c = corner * .5 + .5; vUv = vec2(uFlip > .5 ? 1. - c.x : c.x, c.y);   // the prepped texture is bottom-up
    gl_Position = toClip(uRect.xy + uOff + vec2(c.x * uRect.z, (1. - c.y) * uRect.w)); }`, `
  in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec4 uTrim; uniform float uHard;
  void main() {
    float a = texture(uTex, vUv).r;
    a = clamp(a * uHard + .5 - .5 * uHard, 0., 1.);
    // uTrim: (line, ramp, on) in texture v from the top
    if (uTrim.z > .5) a *= smoothstep(uTrim.x, uTrim.x + max(uTrim.y, 1e-4), 1. - vUv.y);
    o = vec4(0., 0., 0., a);
  }`);
// shadow prep: alpha -> R, then separable max (spread) and gaussian (size)
const prepA = prog(FS_V, `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec4 uMap;
  void main() { vec2 uv = (vUv - uMap.xy) * uMap.zw; o = vec4(all(greaterThanEqual(uv, vec2(0.))) && all(lessThanEqual(uv, vec2(1.))) ? texture(uTex, vec2(uv.x, 1. - uv.y)).a : 0., 0., 0., 1.); }`);
const prepMax = prog(FS_V, `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep; uniform int uR;
  void main() { float m = 0.; for (int i = -40; i <= 40; i++) { if (abs(i) > uR) continue; m = max(m, texture(uTex, vUv + uStep * float(i)).r); } o = vec4(m, 0., 0., 1.); }`);
const prepBlur = prog(FS_V, `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep; uniform float uSigma;
  void main() { if (uSigma < .3) { o = texture(uTex, vUv); return; }
    int R = int(ceil(uSigma * 3.)); float s = 0., w = 0.;
    for (int i = -120; i <= 120; i++) { if (abs(i) > R) continue; float k = exp(-float(i * i) / (2. * uSigma * uSigma)); s += texture(uTex, vUv + uStep * float(i)).r * k; w += k; }
    o = vec4(s / w, 0., 0., 1.); }`);
// the shadow buffer onto the island: tinted, at the layer's opacity (contact.js multiplies; this is the same
// over sand, as the tint is premultiplied by the sand colour)
const shadowComp = prog(FS_V, `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec3 uCol; uniform float uOp;
  void main() { float a = texture(uTex, vUv).a * uOp; o = vec4(uCol * a, a); }`);
const blit = prog(FS_V, `in vec2 vUv; out vec4 o; uniform sampler2D uTex; void main() { o = texture(uTex, vUv); }`);
// Darkness and dusk over everything, terrain included (the canvas sits over the island's DOM layers), with pools
// of light around each point light: a soft-stepped cel pool, plus a little additive glow.
const night = prog(FS_V, `in vec2 vUv; out vec4 o; uniform vec4 uView; uniform float uDark, uDusk;
  uniform vec4 uL[8]; uniform vec4 uLC[8];
  void main() {
    vec2 P = uView.xy + vec2(vUv.x, 1. - vUv.y) * uView.zw;
    float lit = 0.; vec3 glow = vec3(0.);
    for (int i = 0; i < 8; i++) {
      if (uL[i].w <= 0.) continue;
      vec2 d = (P - uL[i].xy) * vec2(1., 1. / ${FS.toFixed(4)});   // pools lie on the ground
      float f = 1. - smoothstep(uL[i].w * .25, uL[i].w, length(d));
      f = smoothstep(.0, .08, f) * .45 + smoothstep(.45, .53, f) * .55;   // two soft cel steps
      float s = dot(uLC[i].rgb, vec3(.33));
      lit += f * min(1., s); glow += uLC[i].rgb * f;
    }
    float a = uDark * (1. - clamp(lit, 0., 1.)), dusk = uDusk * .26;
    vec3 rgb = vec3(.03, .05, .16) * a + vec3(.55, .2, .08) * dusk * (1. - a) + glow * .07 * (.4 + uDark);
    o = vec4(rgb, a + dusk * (1. - a));
  }`);

// Atmosphere (owner request 2026-12-03: "some lighting to marry everything together"): one full-screen pass over
// the whole scene. The canvas is composited over the DOM terrain with premultiplied alpha, so a pixel with alpha 0
// ADDS its colour to the sand, sea and set pieces below it, and black with alpha darkens them: warm sunlight and
// soft rays from the top left, slow cloud shadows drifting across the ground (world anchored), a cool violet shade
// toward the edges, and a fine film grain, all on sand, sea, set pieces and jellies alike.
const atmos = prog(FS_V, `in vec2 vUv; out vec4 o; uniform vec4 uView; uniform vec2 uRes; uniform float uT, uSun, uRays, uShade, uCloud, uGrain;
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1., 1.)), f.x), f.y); }
  float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + vec2(17.1, 9.2); a *= .5; } return s; }
  void main() {
    vec2 P = uView.xy + vec2(vUv.x, 1. - vUv.y) * uView.zw;      // scene units
    float asp = uRes.x / uRes.y;
    vec2 sp = vec2(vUv.x * asp, vUv.y), sun = vec2(-.2 * asp, 1.2);
    float sd = length(sp - sun) / max(1., asp * .8);
    // warm sun, brightest toward the top left
    vec3 add = vec3(1., .8, .55) * uSun * .13 * (1. - smoothstep(.0, 1.7, sd));
    // soft light shafts fanning from the sun, slowly breathing
    float ang = atan(sp.y - sun.y, sp.x - sun.x);
    float ray = smoothstep(.35, .95, vn(vec2(ang * 11., uT * .07))) * smoothstep(.3, .9, vn(vec2(ang * 27. + 3.1, uT * .045 + 7.)));
    add += vec3(1., .88, .66) * uRays * .09 * ray * (1. - smoothstep(.2, 1.6, sd));
    // cloud shadows on the ground, drifting with the breeze
    float cloud = 0.;
    if (uCloud > 0.) { vec2 G = vec2(P.x, P.y / ${FS.toFixed(4)}) / 1100. + uT * vec2(.011, .005);
      cloud = smoothstep(.5, .72, fbm(G)) * uCloud; }
    // a cool violet shade gathering toward the edges and the far corner from the sun
    vec2 e = (vUv - .5) * vec2(asp, 1.);
    float vig = smoothstep(.42, 1.2, length(e)) * .8 + smoothstep(.6, 2.2, sd) * .35;
    float dark = clamp(vig * uShade * .42 + cloud * .2, 0., .7);
    // fine film grain, refreshed 24 times a second
    float n = 0.;
    if (uGrain > 0.) n = (h21(floor(gl_FragCoord.xy) + floor(uT * 24.) * vec2(31.7, 17.3)) - .5) * uGrain;
    float a = dark + max(-n, 0.);
    o = vec4(vec3(.1, .07, .24) * dark + add * (1. - dark) + vec3(max(n, 0.)), a);
  }`);

// syrup shading, from the pop demo (ground puddles and airborne gobs), drawn over transparency
const SYRUP_COMMON = `
  uniform float uMix;
  vec3 resolveSyrupColour(vec4 field, vec3 winner) {
    if (field.a < 1e-4) return winner;
    if (uMix < .5) return winner;
    vec3 avg = clamp(field.rgb / field.a, 0., 1.);
    float mx = max(avg.r, max(avg.g, avg.b)), mn = min(avg.r, min(avg.g, avg.b));
    // clamped: a colour with a zero channel (the orange) has sat exactly 1, and rounding past it made pow() NaN (static)
    float sat = clamp((mx - mn) / max(mx, 1e-4), 0., 1.);
    float boostSat = 1. - pow(max(1. - sat, 0.), 1.55);
    float boostVal = max(mx, pow(mx, .78));
    vec3 vivid = mx > 1e-3 ? (boostVal * (1. - boostSat) + (avg - mn) / max(mx - mn, 1e-4) * boostVal * boostSat) : avg;
    return clamp(vivid, 0., 1.);
  }
  vec3 shadeGummy(vec3 col, float h, vec3 N, float T, float thickK) {
    float thick = clamp((h - T) * thickK, 0., 1.);
    float rim = clamp(1. - N.z, 0., 1.);
    vec3 jc = col;
    vec3 darkCol = clamp(col * vec3(.74, .52, .58), 0., 1.);
    vec3 lightPink = mix(col, vec3(1., .80, .87), .50);
    vec3 L = normalize(vec3(-.48, .58, .66));
    vec3 H = normalize(L + vec3(0., 0., 1.));
    float sp = dot(N, H);
    float pinkZone = smoothstep(.825, .855, sp) * smoothstep(.10, .24, thick);
    float whitePill = smoothstep(.934, .948, sp) * smoothstep(.04, .12, thick);
    jc = mix(jc, lightPink, pinkZone * .78);
    float thinRim = smoothstep(.70, .86, rim) * smoothstep(-.15, .45, N.y);
    jc = mix(jc, darkCol, thinRim * .55);
    jc = mix(jc, vec3(1.), whitePill);
    return jc;
  }`;
// uK scales the pop demo's pixel offsets (tuned for a 96 px jelly on a 1 px field) to this jelly on this field
const ground = prog(RECT_V, `
  in vec2 vUv; out vec4 o;
  uniform sampler2D uGround, uCol; uniform vec2 uTexel; uniform float uBump, uFS, uK; uniform vec4 uView; uniform vec4 uGlows[8];
  ${SYRUP_COMMON}
  float S(vec2 uv) { return 1. - exp(-texture(uGround, uv).a * 1.15); }
  void main() {
    vec2 uv = vUv; vec4 g = texture(uGround, uv); float h = g.a;
    vec2 tx = uTexel * 2.45 * uK;
    float tl = S(uv + vec2(-tx.x,  tx.y)), tc = S(uv + vec2(0.,  tx.y)), tr = S(uv + vec2( tx.x,  tx.y));
    float ml = S(uv + vec2(-tx.x,  0.  )),                               mr = S(uv + vec2( tx.x,  0.  ));
    float bl = S(uv + vec2(-tx.x, -tx.y)), bc = S(uv + vec2(0., -tx.y)), br = S(uv + vec2( tx.x, -tx.y));
    float hx = ((tr + 2. * mr + br) - (tl + 2. * ml + bl)) * .25;
    float hy = ((tl + 2. * tc + tr) - (bl + 2. * bc + br)) * .25;
    vec3 N = normalize(vec3(-hx * uBump, -hy * uBump * uFS, 1.));
    float T = .30;
    float topCov = smoothstep(T - .022, T + .022, h);
    vec2 o1 = vec2(0., 2.8 * uK) * uTexel, o2 = vec2(0., 5.8 * uK) * uTexel;
    vec4 gMid = texture(uGround, uv + o1), gLip = texture(uGround, uv + o2);
    float lipCov = max(smoothstep(T - .022, T + .022, gMid.a), smoothstep(T - .022, T + .022, gLip.a));
    float allCov = max(topCov, lipCov);
    float shH = texture(uGround, uv + vec2(-1.2, 10.5) * uK * uTexel).a;
    float celShad = smoothstep(T - .04, T + .04, shH) * (1. - allCov);
    vec4 shade = vec4(vec3(.63, .29, .02) * .4, .4) * celShad;   // the pop demo's tan cel shadow, as a layer over sand
    if (allCov < .002) { o = shade; return; }
    vec4 gSrc = topCov > .5 ? g : (gMid.a >= gLip.a ? gMid : gLip);
    vec2 cUv = topCov > .5 ? uv : (gMid.a >= gLip.a ? uv + o1 : uv + o2);
    vec3 col = resolveSyrupColour(gSrc, texture(uCol, cUv).rgb);
    vec3 darkWall = clamp(col * vec3(.72, .48, .54), 0., 1.);
    vec3 topCol = shadeGummy(col, h, N, T, .62);
    vec2 P = uView.xy + vec2(vUv.x, 1. - vUv.y) * uView.zw;   // scene units
    float glow = 0.;
    for (int i = 0; i < 8; i++) {
      if (uGlows[i].w < .01) continue;
      vec2 d = (P - uGlows[i].xy) * vec2(.82, 1.38);
      glow = max(glow, smoothstep(uGlows[i].z, uGlows[i].z * .06, length(d)) * uGlows[i].w);
    }
    if (glow > .004) {
      vec3 warmMid = mix(min(vec3(1.), col * vec3(1.45, 1.15, .38) + vec3(.52, .34, .02)), vec3(1., .90, .42), .52);
      topCol = mix(topCol, warmMid, smoothstep(.08, .72, glow) * .92);
      topCol = mix(topCol, vec3(1., .99, .88), smoothstep(.56, .90, glow) * .96);
    }
    vec3 finalCol = mix(darkWall, topCol, topCov);
    o = vec4(finalCol, 1.) * allCov + shade * (1. - allCov);
  }`);
const air = prog(RECT_V, `
  in vec2 vUv; out vec4 o; uniform sampler2D uAir, uCol; uniform vec2 uTexel; uniform float uBump, uK;
  ${SYRUP_COMMON}
  float SA(vec2 uv) { return 1. - exp(-texture(uAir, uv).a * 1.45); }
  void main() {
    gl_FragDepth = 1.;   // written on every path (GLSL ES); the real depth is set below where there is syrup
    vec2 uv = vUv; vec4 af = texture(uAir, uv); float h = af.a, T = .28;
    float topCov = smoothstep(T - .028, T + .028, h);
    vec2 lo = vec2(0., 3.2 * uK) * uTexel;
    vec4 afLip = texture(uAir, uv + lo);
    float lipCov = smoothstep(T - .028, T + .028, afLip.a), allCov = max(topCov, lipCov);
    if (allCov < .002) { o = vec4(0.); return; }
    vec2 tx = uTexel * 1.85 * uK;
    float hx = (SA(uv + vec2(tx.x, 0.)) - SA(uv - vec2(tx.x, 0.))), hy = (SA(uv + vec2(0., tx.y)) - SA(uv - vec2(0., tx.y)));
    vec3 N = normalize(vec3(-hx * uBump, -hy * uBump, 1.));
    vec4 src = topCov > .5 ? af : afLip;
    vec4 cz = texture(uCol, topCov > .5 ? uv : uv + lo);
    vec3 col = resolveSyrupColour(src, cz.rgb);
    gl_FragDepth = cz.a;   // the drop's own depth: a post nearer the viewer hides it (depth test)
    vec3 darkWall = clamp(col * vec3(.72, .48, .54), 0., 1.);
    o = vec4(mix(darkWall, shadeGummy(col, h, N, T, .85), topCov), 1.) * allCov;
  }`);

/* ---------- the instanced cel jelly ---------- */
// One quad per walking jelly, one draw per run of jellies between set pieces. The bake stores the cel recipe's raw
// fields (jelly-bake-cel.html); this redoes jelly-cel.js's recipe per screen pixel with the jelly's palette, so band
// edges are cut at screen resolution and stay sharp at any zoom, and the silhouette is sharpened the same way.
// Every jelly shows exactly ONE baked cell each frame (its nearest facing and walk frame, or the idle pose when it
// stands): nothing is ever blended between frames or facings, so there is never a double image. Smoothness comes
// from the live bob, sway and walk squash, and from moving at full frame rate.
const F = M.frames, FI = M.idleFrame, NF = F + 1, DIRS = M.dirs, UNIQUE = M.unique, AS = M.accScale;
// look 'glossy' (canonical since 2026-12-03): the body sheet is the studio's glossy jelly (jelly-model.js) as final
// colour in the cast's reference red, BODY_DIRS facings, never mirrored; each jelly is recoloured live in OKLab.
const HIT_GLOSSY = HM.look === 'glossy';   // glossy hit clips: one colour sheet, recoloured like the walkers
const SHADOW_RAISE = 7;   // body px the glossy drop shadow sits higher
const GLOSSY = M.look === 'glossy', BODY_DIRS = M.bodyDirs ?? UNIQUE, BODY_MIRROR = M.bodyMirror ?? true;
// which body row a 32-way facing uses, and whether that cell is drawn mirrored
const BODY_ROW_GLSL = BODY_MIRROR
  ? `int uq(int f) { return f <= DIRS / 2 ? f : DIRS - f; } float bsx(int f) { return f <= DIRS / 2 ? 1. : -1.; }`
  : `int uq(int f) { return int(floor(float(f) * ${BODY_DIRS}. / float(DIRS) + .5)) % ${BODY_DIRS}; } float bsx(int f) { return 1.; }`;
// OKLab recolour around the reference red: hue turns, chroma and lightness follow the jelly's colour in proportion
// to how coloured each pixel is, so the whites, the outline's depth and the highlight shapes all carry over
const REF_RGB = (M.refColour ?? '#ff5a6e').match(/\w\w/g).map(h => parseInt(h, 16) / 255);
const RECOLOUR_GLSL = `
  vec3 s2l(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
  vec3 l2s(vec3 c) { c = max(c, 0.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
  vec3 toLab(vec3 c) {
    c = s2l(c);
    vec3 lms = vec3(.4122214708 * c.r + .5363325363 * c.g + .0514459929 * c.b,
                    .2119034982 * c.r + .6806995451 * c.g + .1073969566 * c.b,
                    .0883024619 * c.r + .2817188376 * c.g + .6299787005 * c.b);
    lms = sign(lms) * pow(abs(lms), vec3(1. / 3.));
    return vec3(.2104542553 * lms.x + .7936177850 * lms.y - .0040720468 * lms.z,
                1.9779984951 * lms.x - 2.4285922050 * lms.y + .4505937099 * lms.z,
                .0259040371 * lms.x + .7827717662 * lms.y - .8086757660 * lms.z);
  }
  vec3 fromLab(vec3 L) {
    vec3 lms = vec3(L.x + .3963377774 * L.y + .2158037573 * L.z, L.x - .1055613458 * L.y - .0638541728 * L.z, L.x - .0894841775 * L.y - 1.2914855480 * L.z);
    lms = lms * lms * lms;
    return l2s(vec3(4.0767416621 * lms.x - 3.3077115913 * lms.y + .2309699292 * lms.z,
                   -1.2684380046 * lms.x + 2.6097574011 * lms.y - .3413193965 * lms.z,
                   -.0041960863 * lms.x - .7034186147 * lms.y + 1.7076147010 * lms.z));
  }
  vec3 recolour(vec3 c, vec3 target) {
    vec3 R = toLab(vec3(${REF_RGB.map(v => v.toFixed(5)).join(', ')})), T = toLab(target), P = toLab(c);
    float cr = length(R.yz), ct = length(T.yz), cp = length(P.yz);
    if (abs(T.x - R.x) + length(T.yz - R.yz) < 1e-4) return c;   // the reference colour: exactly as baked
    float w = clamp(cp / max(cr, 1e-4), 0., 1.);
    float dh = atan(T.z, T.y) - atan(R.z, R.y), h = atan(P.z, P.y) + dh * w;
    float cn = cp * mix(1., ct / max(cr, 1e-4), w);
    return fromLab(vec3(P.x + (T.x - R.x) * w, cn * cos(h), cn * sin(h)));
  }`;
// The studio's Voronoi seam split (jelly-model.js VORONOI_RUPTURE_GLSL, DEC-25 / ART-24 settings) on the sprite:
// p is the pixel in jelly units (1.75 tall, y up). Seams glow pale with tension, then tear open with a dark rim and a
// pink sheen until the pieces are gone. Returns the colour and how much of the pixel is left.
const f5 = v => (+v).toFixed(5);
const VORONOI_GLSL = `
  vec3 vHash(vec3 p) { p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453123); }
  vec2 vSeams(vec3 p) {
    vec3 n = floor(p), f = fract(p); float d1 = 8., d2 = 8., cid = 0.;
    for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec3 g = vec3(float(i), float(j), float(k)), o = mix(vec3(.5), vHash(n + g), ${f5(JP.voronoiJitter)}), r = g + o - f;
      float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; cid = o.x; } else if (d < d2) d2 = d;
    }
    return vec2(sqrt(d2) - sqrt(d1), cid);
  }
  vec4 rupture(vec3 col, vec2 p, float r, float seed, vec3 liquid) {
    if (r <= 0.) return vec4(col, 1.);
    vec3 q = vec3(p.x, p.y * ${f5(JP.voronoiStretchY)}, .35) * ${f5(JP.voronoiScale)} + vec3(seed * 13.7, seed * 7.3, seed * 19.1);
    q += ${f5(JP.voronoiWarp)} * sin(q.yzx * ${f5(JP.voronoiWarpFreq)} + vec3(0., 2.1, 4.2));
    vec2 vs = vSeams(q);
    if (r <= .14) return vec4(mix(col, vec3(1., .84, .9), (1. - smoothstep(.02, .11, vs.x)) * r / .14 * .72), 1.);
    float t = clamp((r - .14) / .86, 0., 1.);
    float cut = mix(.03, .82, pow(t, ${f5(Math.max(.2, JP.seamSplitCurve))})) + (vs.y - .5) * ${f5(JP.seamRandomness)} * smoothstep(.05, .75, t);
    float dRem = vs.x - cut, rw = ${f5(Math.max(.004, JP.seamRimWidth))}, aw = max(fwidth(vs.x), 1e-4);
    float keep = smoothstep(-aw, aw, dRem);
    float dark = 1. - smoothstep(0., rw, dRem), sheen = smoothstep(rw * .4, rw * 1.3, dRem) * (1. - smoothstep(rw * 1.3, rw * 3.3, dRem));
    col = mix(col, vec3(1., .68, .78), clamp(sheen * ${f5(JP.seamPinkSheen)}, 0., 1.));
    col = mix(col, vec3(.72, .025, .08), clamp(dark * ${f5(JP.seamRimDark)}, 0., 1.));
    // inside the gaps: the jelly's own liquid (deeper low, lighter high, a soft gummy sheen), not the ground; it
    // thins away over the last of the rupture as the core gobs and the splat take over
    float hgt = clamp(p.y / 1.75, 0., 1.);
    vec3 liq = liquid * mix(.78, 1.08, hgt) + vec3(1., .75, .82) * .18 * smoothstep(.55, .9, hgt) * (1. - smoothstep(.9, 1., hgt));
    float inside = 1. - smoothstep(.6, 1., r);
    return vec4(mix(liq, col, keep), max(keep, inside));
  }`;
// the glossy body's own mid red, the liquid inside a cracking jelly before recolouring
const LIQUID_REF = 'vec3(.86, .07, .18)';
// eyes shrink away between (eyePopPoint - .3) and eyePopPoint of the rupture, as the studio's setRupture
const EYE_POP = Math.max(.15, Math.min(1, JP.eyePopPoint)), EYE_START = Math.max(.05, EYE_POP - .3);
const GROUPS = Object.keys(M.acc.groups);   // eyeL, eyeR, heads..., props...
const GI = Object.fromEntries(GROUPS.map((g, i) => [g, i]));
const CEL_RECIPE = `
  #define CEL_HARD(x, e) smoothstep((e) - max(fwidth(x), .005), (e) + max(fwidth(x), .005), x)
  // coverage, sharpened: a crisp edge when magnified, the plain coverage when minified
  float sharpA(float a) { float w = max(fwidth(a), 1e-4); return mix(clamp((a - .5) / w + .5, 0., 1.), a, smoothstep(.3, .7, w)); }
  // jelly-cel.js, step by step. gd < 0: work the glow distance out from hu (sprites); else use the baked one (clips)
  vec3 celColour(vec3 main, vec3 edge, vec3 lip, vec3 under, vec3 glowR, vec3 glowM, float fres, float ny, float vJY, float arm,
                 float notUnderside, vec2 hu, float gdIn, float white, float crater) {
    vec3 cel = mix(main, edge, smoothstep(.58, .90, fres));
    float downW = clamp(-ny * 1.05 + .14, 0., 1.);
    float heightFade = 1. - smoothstep(.14, .48, vJY);
    float underThresh = mix(.88, .46, downW * heightFade), lipThresh = mix(.85, .36, downW * heightFade);
    float side = smoothstep(-.22, .12, -ny + .30 * (1. - vJY));
    float underMask = CEL_HARD(fres, underThresh) * smoothstep(.52, .30, vJY) * side;
    float lipMask = CEL_HARD(fres, lipThresh) * smoothstep(.54, .32, vJY) * side;
    float armBand = smoothstep(.10, .28, arm) * (1. - smoothstep(.66, .90, arm));
    float armCres = armBand * CEL_HARD(-ny, .28) * CEL_HARD(fres, .34) * smoothstep(.62, .22, vJY);
    float gd = gdIn >= 0. ? gdIn : length(vec2((hu.x - .5) * 2. / .64, (vJY - .04) / .29));
    float gClip = (1. - max(underMask, lipMask)) * notUnderside;
    vec3 gCol = mix(glowR, main, smoothstep(.55, .92, gd));
    gCol = mix(glowM, gCol, smoothstep(.35, .55, gd));
    gCol = mix(vec3(.996, .925, .475), gCol, smoothstep(.17, .35, gd));
    gCol = mix(vec3(.988, .980, .651), gCol, smoothstep(.04, .17, gd));
    cel = mix(cel, gCol, smoothstep(.92, .45, gd) * gClip);
    cel = mix(cel, lip, lipMask * (1. - underMask));
    cel = mix(cel, under, clamp(max(underMask, armCres * .95), 0., 1.));
    // the shot's scoop (jelly-cel.js ragdoll): clean cel crater, no flash
    float inScoop = smoothstep(.24, .34, crater), deepScoop = smoothstep(.55, .72, crater);
    cel = mix(cel, mix(main, under, .55), inScoop * .85);
    cel = mix(cel, under * .85, deepScoop * .55);
    return mix(cel, vec3(.996), white * (1. - smoothstep(.12, .28, crater)));
  }`;
const JELLY_VS = `${VIEW_GLSL}
  layout(location=0) in vec2 corner;
  layout(location=1) in vec4 a0;   // x, y (ground point on screen), scene units per body px, alpha
  layout(location=2) in vec4 a1;   // facing (0..32), walk frame (0..F), squash x, squash y
  layout(location=3) in vec4 a2;   // roll, lift (scene units), eye open, palette row
  layout(location=4) in vec4 a3;   // packed (headwear+1)+(eyewear+1)*256, rightHand group, gait (idle below .5), face group
  uniform sampler2D uCells, uAccC, uSock; uniform int uShadow; uniform vec2 uShOff; uniform float uShBlur; uniform vec4 uAccTune, uEyeTune;
  flat out ivec4 vSel; flat out vec4 vW; flat out vec4 vSock; flat out ivec4 vAcc; flat out vec4 vE; flat out int vFace;
  out vec2 vL; out vec2 vScene;
  const int F = ${F}, FI = ${FI}, DIRS = ${DIRS};
  const float AS = ${AS.toFixed(4)};
  ${BODY_ROW_GLSL}
  void growAcc(inout vec4 b, int g, int f, vec2 c) {
    vec4 rc = texelFetch(uAccC, ivec2(f * 2, g), 0), p = texelFetch(uAccC, ivec2(f * 2 + 1, g), 0);
    b = vec4(min(b.xy, c - p.xy / AS), max(b.zw, c + (rc.zw - p.xy) / AS));
  }
  void growAccOff(inout vec4 b, int g, int f) {
    vec4 rc = texelFetch(uAccC, ivec2(f * 2, g), 0), p = texelFetch(uAccC, ivec2(f * 2 + 1, g), 0);
    b = vec4(min(b.xy, p.zw - p.xy / AS), max(b.zw, p.zw + (rc.zw - p.xy) / AS));
  }
  void growAccSlot(inout vec4 b, int g, int f, int row, vec4 tune) {
    if (row == int(tune.w)) {
      vec4 rc = texelFetch(uAccC, ivec2(f * 2, g), 0), p = texelFetch(uAccC, ivec2(f * 2 + 1, g), 0);
      vec2 off = p.zw + tune.xy;
      float s = max(tune.z, 0.05) / AS;
      b = vec4(min(b.xy, off - p.xy * s), max(b.zw, off + (rc.zw - p.xy) * s));
    } else {
      growAccOff(b, g, f);
    }
  }
  void main() {
    int f = int(floor(mod(a1.x, float(DIRS)) + .5)) % DIRS;
    int r = a3.z < .5 ? FI : int(floor(mod(a1.y, float(F)) + .5)) % F;
    // a2.z packs the eye opening (0..1) and the pop's rupture (hundredths) as open + 2 * round(rupture * 100)
    float rq = floor(a2.z / 2.), rup = rq / 100.;
    float eyeOpen = (a2.z - 2. * rq) * (1. - smoothstep(${f5(EYE_START)}, ${f5(EYE_POP)}, rup));
    vSel = ivec4(f, r, 0, 0); vW = vec4(uShBlur / max(a0.z, 1e-4), rup, eyeOpen, a0.w);   // x: shadow blur in body px, y: rupture
    int packedHE = int(floor(a3.x + .5));
    int head = (packedHE % 256) - 1;
    int eyeW = (packedHE / 256) - 1;
    int prop = int(floor(a3.y + .5)), faceG = int(floor(a3.w + .5));
    vAcc = ivec4(head, prop, int(floor(a2.w + .5)), eyeW);
    vFace = faceG;
    vE = vec4(0.);
    vSock = vec4(0.);
    vec4 rc = texelFetch(uCells, ivec2(r * 2, uq(f)), 0), p = texelFetch(uCells, ivec2(r * 2 + 1, uq(f)), 0);
    bool m = bsx(f) < 0.;
    vec4 b = vec4(m ? -(rc.z - p.x) : -p.x, -p.y, m ? p.x : rc.z - p.x, rc.w - p.y);
    if (uShadow == 0) {
      vE = vec4(texelFetch(uAccC, ivec2(f * 2 + 1, 0), 0).zw, texelFetch(uAccC, ivec2(f * 2 + 1, 1), 0).zw);
      growAcc(b, 0, f, vE.xy); growAcc(b, 1, f, vE.zw);
      if (head >= 0) growAccSlot(b, head, f, vAcc.z, uAccTune);
      if (faceG >= 0) growAccOff(b, faceG, f);
      if (eyeW >= 0) growAccSlot(b, eyeW, f, vAcc.z, uEyeTune);
      if (prop >= 0) {
        vSock = texelFetch(uSock, ivec2(r, f), 0);
        float rr = length(texelFetch(uAccC, ivec2(f * 2, prop), 0).zw) / AS;
        b = vec4(min(b.xy, vSock.xy - rr), max(b.zw, vSock.xy + rr));
      }
    }
    float pad = uShadow == 1 ? 2. + uShBlur / max(a0.z, 1e-4) * 2.5 : 2.;
    b += vec4(-pad, -pad, pad, pad);
    vL = mix(b.xy, b.zw, corner * .5 + .5);
    vec2 q = vL * a1.zw;
    float s = sin(a2.x), c = cos(a2.x); q = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
    vec2 P = a0.xy + q * a0.z - vec2(0., a2.y);
    if (uShadow == 1) P = a0.xy + vL * a1.zw * a0.z + uShOff;   // shadows stay on the ground: no lift, no roll
    gl_Position = toClip(P); gl_Position.z = depthOf(a0.y); vScene = P;
  }`;
const JELLY_FS = `
  in vec2 vL; in vec2 vScene; flat in ivec4 vSel; flat in vec4 vW; flat in vec4 vSock; flat in ivec4 vAcc; flat in vec4 vE; flat in int vFace;
  out vec4 o;
  ${LIGHT_GLSL}
  uniform sampler2D uCells, uAccC, uAux, uBodyA, uBodyB, uAcc, uPal, uHl;
  uniform vec2 uBodySize, uAccSize; uniform int uShadow; uniform float uShBlur, uShHard; uniform vec4 uShTrim, uAccTune, uEyeTune;
  const int F = ${F}, FI = ${FI}, DIRS = ${DIRS};
  const float AS = ${AS.toFixed(4)};
  ${BODY_ROW_GLSL}
  vec3 P(int i) { return texelFetch(uPal, ivec2(i, vAcc.z), 0).rgb; }
  ${CEL_RECIPE}
  ${RECOLOUR_GLSL}
  ${VORONOI_GLSL}
  vec4 body(int f, int r, vec2 L) {   // branch-free so the derivatives stay defined
    int u = uq(f); float sx = bsx(f);
    vec4 rc = texelFetch(uCells, ivec2(r * 2, u), 0), pv = texelFetch(uCells, ivec2(r * 2 + 1, u), 0);
    vec2 q = vec2(pv.x + sx * L.x, pv.y + L.y);
    float inside = step(0., q.x) * step(0., q.y) * step(q.x, rc.z) * step(q.y, rc.w);
    vec2 uv = (rc.xy + clamp(q, vec2(0.), rc.zw)) / uBodySize;
    vec4 A = texture(uBodyA, uv) * inside; vec2 B = texture(uBodyB, uv).rg * inside;
    float ia = 1. / max(A.a, 1e-3);
    ${GLOSSY ? `
    vec3 gc = recolour(clamp(A.rgb * ia, 0., 1.), P(6));
    vec2 gn = vec2(B.r, B.g) * ia * 2. - 1.;
    vec3 gN = vec3(gn, sqrt(max(0., 1. - dot(gn, gn))));
    gc = celLight(sunLight(gc, gN), gN, vScene);
    return vec4(gc, 1.) * sharpA(A.a);` : ''}
    float fres = A.r * ia, ny = A.g * ia * 2. - 1., vJY = A.b * ia, arm = B.r * ia, rny = B.g * ia * 2. - 1.;
    vec4 hb = texelFetch(uAux, ivec2(u, 0), 0);
    if (sx < 0.) hb.x = -(hb.x + hb.z);
    vec2 hu = (vec2(L.x, -L.y) - hb.xy) / hb.zw;
    float inBox = step(0., hu.x) * step(hu.x, 1.) * step(0., hu.y) * step(hu.y, 1.);
    float white = texture(uHl, clamp(hu, 0., 1.)).r * inBox * step(fres, .95);
    vec3 cel = celColour(P(0), P(1), P(2), P(3), P(4), P(5), fres, ny, vJY, arm, smoothstep(-.62, -.22, rny), hu, -1., white, 0.);
    // the view normal, for point lights: the bake keeps its up and toward-us parts; left or right is which side of the body
    float nz = 1. - fres, nx = sign(L.x - (hb.x + hb.z * .5) + 1e-4) * sqrt(max(0., 1. - ny * ny - nz * nz));
    cel = celLight(cel, vec3(nx, ny, nz), vScene);
    return vec4(cel, 1.) * sharpA(A.a);
  }
  vec4 accCell(vec4 rc, vec4 pv, vec2 Lr) {   // a colour layer cell (premultiplied), at Lr body px from the layer's anchor
    vec2 q = pv.xy + Lr * AS;
    float inside = step(0., q.x) * step(0., q.y) * step(q.x, rc.z) * step(q.y, rc.w);
    vec4 c = texture(uAcc, (rc.xy + clamp(q, vec2(0.), rc.zw)) / uAccSize) * inside;
    return c * (sharpA(c.a) / max(c.a, 1e-3));
  }
  vec4 acc(int g, int f, vec2 Lr) {
    return accCell(texelFetch(uAccC, ivec2(f * 2, g), 0), texelFetch(uAccC, ivec2(f * 2 + 1, g), 0), Lr);
  }
  vec4 accSlot(int g, int f, vec2 L) {
    vec4 rc = texelFetch(uAccC, ivec2(f * 2, g), 0), pv = texelFetch(uAccC, ivec2(f * 2 + 1, g), 0);
    return accCell(rc, pv, L - pv.zw);
  }
  vec4 accSlotTuned(int g, int f, vec2 L, int row, vec4 tune) {
    if (row == int(tune.w)) {
      vec4 rc = texelFetch(uAccC, ivec2(f * 2, g), 0), pv = texelFetch(uAccC, ivec2(f * 2 + 1, g), 0);
      return accCell(rc, pv, (L - (pv.zw + tune.xy)) / max(tune.z, 0.05));
    }
    return accSlot(g, f, L);
  }
  vec4 over(vec4 top, vec4 under) { return top + under * (1. - top.a); }
  float coverage(int f, int r, vec2 L) {
    int u = uq(f); float sx = bsx(f);
    vec4 rc = texelFetch(uCells, ivec2(r * 2, u), 0), pv = texelFetch(uCells, ivec2(r * 2 + 1, u), 0);
    vec2 q = vec2(pv.x + sx * L.x, pv.y + L.y);
    if (q.x < 0. || q.y < 0. || q.x > rc.z || q.y > rc.w) return 0.;
    return texture(uBodyA, (rc.xy + q) / uBodySize).a;
  }
  void main() {
    int f = vSel.x, r = vSel.y;
    vec2 L = vL;
    if (uShadow == 2) {   // hidden behind a solid piece: a soft grey silhouette, drawn only where something nearer covers it
      float a = sharpA(coverage(f, r, L)) * .5 * vW.w;
      o = vec4(vec3(.42, .43, .5) * a, a); return;
    }
    if (uShadow == 1) {
      // the drop shadow: the body's coverage, blurred by the island's "size" and hardened like contact.js
      float rad = vW.x, a = 0., wsum = 0.;
      for (int i = 0; i < 13; i++) {
        float ang = float(i) * 2.39996, rr = i == 0 ? 0. : sqrt(float(i) / 12.) * rad;
        float k = exp(-rr * rr / max(rad * rad * .5, 1e-3));
        a += coverage(f, r, L + vec2(cos(ang), sin(ang)) * rr) * k; wsum += k;
      }
      a = clamp(a / wsum * uShHard + .5 - .5 * uShHard, 0., 1.);
      float ly = L.y + uShTrim.w;
      if (uShTrim.z > .5) a *= smoothstep(uShTrim.x, uShTrim.x + max(uShTrim.y, 1e-4), ly);
      o = vec4(0., 0., 0., a * vW.w * (1. - vW.y) * (1. - vW.y)); return;   // fades as a pop cracks it apart
    }
    vec4 c = body(f, r, L);
    float open = max(vW.z, .03);
    vec2 e0 = L - vE.xy, e1 = L - vE.zw; e0.y /= open; e1.y /= open;
    c = over(over(acc(0, f, e0), acc(1, f, e1)), c);
    if (vFace >= 0) c = over(accSlot(vFace, f, L), c);
    if (vAcc.w >= 0) c = over(accSlotTuned(vAcc.w, f, L, vAcc.z, uEyeTune), c);
    if (vAcc.x >= 0) c = over(accSlotTuned(vAcc.x, f, L, vAcc.z, uAccTune), c);
    if (vAcc.y >= 0) {
      float s = sin(-vSock.z), co = cos(-vSock.z); vec2 d = L - vSock.xy; d = vec2(d.x * co - d.y * s, d.x * s + d.y * co);
      vec4 pc = acc(vAcc.y, f, d);
      c = vSock.w > .5 ? over(pc, c) : over(c, pc);
    }
    if (vW.y > 0.) {   // popping: crack the whole jelly apart (sprite px -> jelly units, 1.75 tall, y up)
      vec4 rc = rupture(c.rgb / max(c.a, 1e-3), vec2(L.x, -L.y) * ${f5(1.75 / M.jellyPx * K)}, vW.y, float(vAcc.z) * .37, recolour(${LIQUID_REF}, P(6)));
      c = vec4(rc.rgb, 1.) * c.a * rc.a * (1. - smoothstep(.15, 1., vW.y));   // fades out as it cracks
    }
    if (c.a < .003) discard;
    o = c * vW.w;
  }`;
const jellyProg = prog(JELLY_VS, JELLY_FS);
const INST = 16, MAXJ = 256;
const instBuf = gl.createBuffer(), instData = new Float32Array(INST * MAXJ);
gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);
const jVao = gl.createVertexArray();
gl.bindVertexArray(jVao); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribDivisor(1 + i, 1); }
gl.bindVertexArray(null);
function pointInstances(first) {   // instanced attributes start at instance `first` (WebGL2 has no base instance)
  gl.bindVertexArray(jVao); gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  for (let i = 0; i < 4; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, INST * 4, (first * INST + i * 4) * 4);
}

/* ---------- recorded hit reactions (jelly-bake-hit.html, DEC-21) ---------- */
// A shot jelly plays one frame of a clip recorded from the soft-body ragdoll: the chunk blown out, the tumble, the
// landing, the settle, and finally lying wounded. The clip is framed on the body's centroid; the game flies that
// centroid on the live bank-shot arc. Same cel recipe and palette as the walkers, plus the crater.
const hitProg = prog(`${VIEW_GLSL}
  layout(location=0) in vec2 corner; uniform vec4 uRect; uniform vec4 uPos; uniform float uDepth; uniform vec2 uWob; out vec2 vL; out vec2 vScene;
  // uRect: cell (w, h, pivot x, pivot y) in clip px; uPos: centroid on screen (x, y), scene units per clip px, mirror (+-1)
  // uWob: the settle wobble after landing (sway, squish), both dying away over a few seconds
  void main() { vec2 c = corner * .5 + .5; vL = vec2(c.x * uRect.x - uRect.z, (1. - c.y) * uRect.y - uRect.w);
    // gelatin: the top sways while the base stays put, and the body squishes down and out about its base
    float base = uRect.y - uRect.w, up = clamp((base - vL.y) / uRect.y, 0., 1.);
    vec2 q = vec2(vL.x * (1. + uWob.y * .6) + uWob.x * uRect.y * up * up, base - (base - vL.y) * (1. - uWob.y));
    vScene = uPos.xy + vec2(q.x * uPos.w, q.y) * uPos.z; gl_Position = toClip(vScene); gl_Position.z = uDepth; }`, `
  in vec2 vL; in vec2 vScene; out vec4 o; uniform int uXray; uniform float uMirror;
  ${LIGHT_GLSL}
  uniform sampler2D uA, uB, uC, uE, uPal; uniform vec4 uCell, uEye, uEyeP; uniform vec2 uSize, uESize; uniform int uRow; uniform float uAlpha, uES;
  vec3 P(int i) { return texelFetch(uPal, ivec2(i, uRow), 0).rgb; }
  ${CEL_RECIPE}
  ${RECOLOUR_GLSL}
  ${VORONOI_GLSL}
  uniform float uRup;
  void main() {
    vec2 q = uCell.zw + vL;   // uCell: atlas x, y; pivot added in the vertex rect
    vec2 uv = (uCell.xy + q) / uSize;
    vec4 A = texture(uA, uv); vec2 B = texture(uB, uv).rg, C = texture(uC, uv).rg;
    float ia = 1. / max(A.a, 1e-3);
    if (uXray == 1) { float a = sharpA(A.a) * .5 * uAlpha; o = vec4(vec3(.42, .43, .5) * a, a); return; }
    ${HIT_GLOSSY ? `
    {   // glossy clip: final colour (face included) in the reference red, recoloured to this jelly
      vec3 gc = recolour(clamp(A.rgb * ia, 0., 1.), P(6));
      // no baked normals in the clips: a round body's normal from where the pixel sits about the centroid
      vec2 hn = clamp(vL * vec2(uMirror, -1.) / (vec2(uCell.zw) + 1.) * .9, -1., 1.);
      vec3 hN = vec3(hn, sqrt(max(0., 1. - dot(hn, hn))));
      gc = celLight(sunLight(gc, hN), hN, vScene);
      vec4 rc = rupture(gc, vec2(vL.x, -vL.y) * ${f5(1 / (HM.ppu * (HM.glossyScale ?? .5)))}, uRup, float(uRow) * .37, recolour(${LIQUID_REF}, P(6)));
      vec4 gcol = vec4(rc.rgb, 1.) * sharpA(A.a) * rc.a * (1. - smoothstep(.15, 1., uRup));   // fades out as it cracks
      if (gcol.a < .003) discard;
      o = gcol * uAlpha; return;
    }` : ''}
    float fres = A.r * ia, ny = A.g * ia * 2. - 1.;
    vec3 cel = celColour(P(0), P(1), P(2), P(3), P(4), P(5), fres, ny, A.b * ia, B.r * ia, 1., vec2(0.), C.g * ia, C.r * ia, B.g * ia);
    float nz = 1. - fres, nx = sign(vL.x * uMirror + 1e-4) * sqrt(max(0., 1. - ny * ny - nz * nz));
    cel = celLight(cel, vec3(nx, ny, nz), vScene);
    vec4 c = vec4(cel, 1.) * sharpA(A.a);
    vec2 eq = uEyeP.xy + vL * uES;   // the eyes layer, pinned on the same centroid
    float inside = step(0., eq.x) * step(0., eq.y) * step(eq.x, uEye.z) * step(eq.y, uEye.w);
    vec4 e = texture(uE, (uEye.xy + clamp(eq, vec2(0.), uEye.zw)) / uESize) * inside;
    e *= sharpA(e.a) / max(e.a, 1e-3);
    c = e + c * (1. - e.a);
    if (c.a < .003) discard;
    o = c * uAlpha;
  }`);
// stamp instances
const STRIDE = 12, stInst = gl.createBuffer();   // x, y, ux, uy, a, b, r, g, b, weight, seq, ground depth y
const stVao = gl.createVertexArray(); gl.bindVertexArray(stVao);
gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, stInst);
for (const [loc, n, off] of [[1, 4, 0], [2, 2, 4], [3, 4, 6], [4, 1, 10], [5, 1, 11]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, STRIDE * 4, off * 4); gl.vertexAttribDivisor(loc, 1); }
gl.bindVertexArray(null);
let stData = new Float32Array(STRIDE * 4096);

/* ---------- baked sheets & data ---------- */
const BASE = 'assets/jellies/';
// glossy hit clips (jelly-bake-hit-glossy.html) are one colour sheet; the old cel clips were four
const atlasFiles = [M.files.a, M.files.b, M.files.acc, HM.files.a, ...(HIT_GLOSSY ? [] : [HM.files.b, HM.files.c, HM.files.eyes])];
const RG = { internal: gl.RG8, format: gl.RG };
const atlasOptions = [{}, RG, { premul: true }, {}, RG, RG, { premul: true }];
let atlasMode = liteMode ? 'lite' : 'full', atlasGen = 0;
const REVIEW_DEFAULTS = {
  active: false,
  mode: 'pair',
  crowdCount: 60,
  backdrop: 'island-plaza',
  shadows: true,
  atlasMode: liteMode ? 'lite' : 'full',
  col: '#ff5a6e',
  headwear: 'sun-hat-mini-40',
  head: 'sun-hat-mini-40',
  eyewear: null,
  face: null,
  prop: 'drink-green',
  rightHand: 'drink-green',
  rel: 1.0,
  jellyHeight: 40,
  accTune: { dx: 0, dy: 0, scale: 1.0 },
  eyeTune: { dx: 0, dy: 0, scale: 1.0 },
  facing: 0,
  turntable: false,
  turntableSpeed: 6,
  pose: 'idle',
  paused: false,
  frame: 0,
  blinkMode: 'auto',
  jiggle: true,
  scalePreset: 'gameplay',
  mobileFrame: false,
};
const reviewState = {
  ...REVIEW_DEFAULTS,
  accTune: { ...REVIEW_DEFAULTS.accTune },
  eyeTune: { ...REVIEW_DEFAULTS.eyeTune },
};
let reviewWalkCycle = 0, turntableFacing = 0;
function downsampleHalf(img, premul = false) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
  const srcTex = texImg(img, { premul, mips: false });
  const dst = target(hw, hh, false);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f);
  gl.viewport(0, 0, hw, hh);
  gl.useProgram(blit.p);
  bindTex(blit, [[srcTex, 'uTex']]);
  drawQuad();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(dst.f);
  gl.deleteTexture(srcTex);
  gl.bindTexture(gl.TEXTURE_2D, dst.t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 1);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return { tex: dst.t, dimensions: [w, h], physDimensions: [hw, hh], physW: hw, physH: hh, bytesPerPx: 4, mips: true };
}
async function loadAtlasSet(mode) {
  let sizes = null, usePrebuiltLite = false;
  if (mode === 'lite') {
    try {
      const response = await fetch(BASE + 'lite/sizes.json?v=6');
      if (response.ok) { sizes = await response.json(); usePrebuiltLite = true; }
    } catch { /* Fall back to WebGL2 half-res downsampling when lite/sizes.json is unavailable. */ }
  }
  const loadOne = async (file, index) => {
    const opts = atlasOptions[index];
    const bytesPerPx = opts.internal === gl.RG8 ? 2 : 4;
    if (mode === 'lite') {
      if (usePrebuiltLite) {
        const img = await loadImg(BASE + 'lite/' + file);
        const tex = texImg(img, { premul: false, maxLevel: 1, ...opts });
        const pw = img.naturalWidth, ph = img.naturalHeight;
        return { tex, dimensions: sizes[file.split('?')[0]] ?? [pw, ph], physDimensions: [pw, ph], physW: pw, physH: ph, bytesPerPx, mips: true };
      }
      const img = await loadImg(BASE + file);
      return downsampleHalf(img, !!opts.premul);
    }
    const img = await loadImg(BASE + file);
    const tex = texImg(img, { premul: false, maxLevel: 2, ...opts });
    const pw = img.naturalWidth, ph = img.naturalHeight;
    return { tex, dimensions: [pw, ph], physDimensions: [pw, ph], physW: pw, physH: ph, bytesPerPx, mips: true };
  };
  if (mode === 'lite') {
    // Upload in small batches so all seven PNGs do not stay decoded together.
    const out = [];
    for (let i = 0; i < atlasFiles.length; i += 2) {
      out.push(...await Promise.all(atlasFiles.slice(i, i + 2).map((file, offset) => loadOne(file, i + offset))));
    }
    return out;
  }
  return Promise.all(atlasFiles.map(loadOne));
}
let atlases = await loadAtlasSet(atlasMode);
let [bodyA, bodyB, accessories, hitA, hitB, hitC, hitEyes] = atlases;
if (HIT_GLOSSY) [hitB, hitC, hitEyes] = [hitA, hitA, hitA];
let atlasPending = null, atlasPendingMode = null;
async function setAtlasMode(mode) {
  const next = mode === 'lite' ? 'lite' : 'full';
  if (next === atlasMode && !atlasPending) {
    reviewState.atlasMode = next;
    document.body.toggleAttribute('data-lite', next === 'lite');
    return atlasMode;
  }
  if (atlasPending && atlasPendingMode === next) return atlasPending;
  const gen = ++atlasGen;
  atlasPendingMode = next;
  const p = (async () => {
    const loaded = await loadAtlasSet(next);
    if (gen !== atlasGen) {
      for (const a of loaded) if (a?.tex) gl.deleteTexture(a.tex);
      return atlasMode;
    }
    const prev = atlases;
    atlases = loaded;
    [bodyA, bodyB, accessories, hitA, hitB, hitC, hitEyes] = atlases;
    if (HIT_GLOSSY) [hitB, hitC, hitEyes] = [hitA, hitA, hitA];
    for (const a of prev) if (a?.tex) gl.deleteTexture(a.tex);
    atlasMode = next;
    reviewState.atlasMode = next;
    document.body.toggleAttribute('data-lite', next === 'lite');
    return atlasMode;
  })().finally(() => {
    if (atlasPending === p) { atlasPending = null; atlasPendingMode = null; }
  });
  atlasPending = p;
  return p;
}
const cellData = new Float32Array(NF * 2 * BODY_DIRS * 4);
M.body.cells.forEach(([x, y, w, h, px, py], i) => { const d = Math.floor(i / NF), f = i % NF; cellData.set([x, y, w, h, px, py, 0, 0], (d * NF * 2 + f * 2) * 4); });
const texCells = dataTex(NF * 2, BODY_DIRS, cellData);
// per group and facing: the cell rect, then its pivot (atlas px) and its anchor's place (body px from the ground point)
const accData = new Float32Array(DIRS * 2 * GROUPS.length * 4);
GROUPS.forEach((g, gi) => { const G = M.acc.groups[g]; G.cells.forEach(([x, y, w, h, px, py], d) => accData.set([x, y, w, h, px, py, ...G.off[d]], (gi * DIRS * 2 + d * 2) * 4)); });
const texAccC = dataTex(DIRS * 2, GROUPS.length, accData);
const sockData = new Float32Array(NF * DIRS * 4); M.sockets.forEach((s, i) => sockData.set(s, i * 4));
const texSock = dataTex(NF, DIRS, sockData);
const auxData = new Float32Array(Math.max(DIRS, BODY_DIRS) * 4); M.hlBox.forEach((b, i) => auxData.set(b, i * 4));
const texAux = dataTex(DIRS, 1, auxData);
const hlTex = canvasTex(512, 512, (c, S) => {   // the literal jelly-only.html highlight polygons (jelly-cel.js)
  c.fillStyle = '#000'; c.fillRect(0, 0, S, S); c.fillStyle = '#fff';
  for (const poly of kit.HL_POLYS) { c.beginPath(); poly.forEach(([x, y], i) => i ? c.lineTo(x * S, y * S) : c.moveTo(x * S, y * S)); c.closePath(); c.fill(); }
  const d = kit.HL_DOT; c.beginPath(); c.ellipse(d[0] * S, d[1] * S, d[2] * S, d[3] * S, 0, 0, Math.PI * 2); c.fill();
}, { premul: false, flipY: true });
// palettes: one row per jelly, six sRGB colours (main, edge, lip, under, glow red, glow mid)
const palData = new Uint8Array(8 * MAXJ * 4);
const texPal = gl.createTexture();
function writePalette(row, hex) {
  const u = kit.makeCelUniforms(hex);
  ['uCelMain', 'uCelEdge', 'uCelLip', 'uCelUnder', 'uCelGlowR', 'uCelGlowM'].forEach((k, i) => {
    const v = u[k].value; palData.set([v.x * 255, v.y * 255, v.z * 255, 255].map(Math.round), (row * 8 + i) * 4);
  });
  // slot 6: the jelly's own colour, the glossy recolour target
  palData.set([...hex.match(/\w\w/g).map(h => parseInt(h, 16)), 255], (row * 8 + 6) * 4);
  return [u.uCelMain.value.x, u.uCelMain.value.y, u.uCelMain.value.z];   // syrup colour
}
function uploadPalettes() {
  gl.bindTexture(gl.TEXTURE_2D, texPal);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 8, MAXJ, 0, gl.RGBA, gl.UNSIGNED_BYTE, palData);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
}

/* ---------- set pieces ---------- */
const sprites = window.SCENE.sprites;
const pieceTex = {};
await Promise.all([...new Set(ENT.items.map(it => it.id))].map(async id => {
  const s = sprites[id], img = await loadImg(`${s.kind === 'prop' ? 'assets/props' : 'assets/foliage'}/${id}.webp`);
  pieceTex[id] = { t: texImg(img), img, w: img.naturalWidth, h: img.naturalHeight };
}));
const pieces = ENT.items.map((it, i) => {
  const s = sprites[it.id], k = it.w / s.w;
  const bx = (it.flip ? s.w - s.bx : s.bx) * k;   // ground point from the image's left edge
  return { it, i, s, k, z: it.z ?? it.y, left: it.x - bx, top: it.y - s.by * k, w: it.w, h: s.h * k, bush: /^bush/.test(it.id), rustle: 0, squash: 0, shadow: null };
});
// Pieces that stand at more than one depth are drawn in parts, each sorted at the depth where it meets the ground
// (image px of the piece's own image; z: 'ground' = the item's ground y, 'floor' = under everything, else image y).
// The pier: its deck is floor, its posts and rope fences stand at their bases, its side rails in depth slices.
// The flag poles: each pole at its base, the bunting at the depth the designer gave the piece.
const strips = (x0, x1, y0, y1, n) => Array.from({ length: n }, (_, i) => { const a = y0 + (y1 - y0) * i / n, b = y0 + (y1 - y0) * (i + 1) / n; return { r: [x0, a, x1, b], z: b }; });
const PARTS = {
  pier: { base: 'floor', parts: [
    { r: [0, 0, 330, 205], z: 200 }, { r: [530, 0, 900, 205], z: 200 },
    ...strips(240, 340, 205, 537, 14), ...strips(528, 625, 205, 537, 14),
    { r: [248, 212, 320, 314], z: 306 }, { r: [546, 212, 618, 314], z: 306 },
    { r: [220, 330, 300, 537], z: 536 }, { r: [570, 330, 648, 537], z: 536 },
  ] },
  'pennant-left': { parts: [{ r: [0, 0, 64, 900], z: 'ground' }, { r: [486, 0, 552, 900], z: 'ground' }] },
  'pennant-right': { parts: [{ r: [0, 0, 58, 900], z: 'ground' }, { r: [476, 0, 552, 900], z: 'ground' }] },
};
function drawList() {   // [z, piece, clip uv or null] for every piece and part
  const out = [];
  for (const p of pieces) {
    const P = PARTS[p.it.id], iw = p.s.w, ih = p.s.h;
    if (!P) { out.push([p.z, p, null]); continue; }
    out.push([P.base === 'floor' ? -1e9 : p.z, p, null]);
    for (const { r, z } of P.parts) {
      let [u0, v0, u1, v1] = [r[0] / iw, r[1] / ih, r[2] / iw, r[3] / ih];
      if (p.it.flip) [u0, u1] = [1 - u1, 1 - u0];
      out.push([z === 'ground' ? p.it.y : p.top + z / ih * p.h, p, [u0, v0, u1, v1]]);
    }
  }
  return out;
}
let PIECE_DRAWS = null;
// the pier's standing parts (rails, posts, ropes) drawn from a copy with the deck planks cut out: their slices are
// rectangles, and planks inside one would be drawn over a jelly walking beside the rail (square bites out of it)
const pierRailTex = pieceTex.pier && (() => {
  const img = pieceTex.pier.img, c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0); const sx = c.width / 900, sy = c.height / 537;
  g.globalCompositeOperation = 'destination-out'; g.beginPath();
  for (const [x, y] of [[336, 150], [542, 150], [590, 537], [290, 537]]) g.lineTo(x * sx, y * sy);
  g.fill(); return texImg(c);
})();
// point lights this frame: the cursor flashlight (Lighting: flashlight radius). Shots never flash.
// Dynamic lights (up to 8 a frame): the cursor flashlight and the pier's lanterns. No shot or pop flashes (owner:
// bullets don't flash and nothing flashes the jellies around; FIX-06). addFlash stays for scripted lights only.
// The pier's lanterns (its gold post caps), which come up with dusk and night. Jellies are lit
// by them (celLight), and the ground gets pools of light (the night pass).
const NL = 8, LT = { L: new Float32Array(NL * 4), C: new Float32Array(NL * 4), n: 0 };
let flashes = [];   // { x, y (screen), h, r, col: [r, g, b], t, life }
function addFlash(x, y, h, r, col, life) { flashes.push({ x, y, h, r, col, t: 0, life }); if (flashes.length > 12) flashes.shift(); }
const lanterns = [];   // { x, capY }: each lantern's place on screen (scene units)
function findLanterns() {   // the pier's gold ball caps, found in its image: bright gold blobs near the posts' tops
  if (!pierP) return;
  const img = pieceTex.pier.img, sc = Math.min(1, 600 / img.naturalWidth), w = Math.round(img.naturalWidth * sc), h = Math.round(img.naturalHeight * sc);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, cell = 8, bins = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4;
    if (d[i + 3] > 200 && d[i] > 240 && d[i + 1] > 200 && d[i + 2] < 130 && d[i + 1] - d[i + 2] > 110) {
      const k = `${Math.floor(x / cell)},${Math.floor(y / cell)}`; const b = bins.get(k) ?? { x: 0, y: 0, n: 0 }; b.x += x; b.y += y; b.n++; bins.set(k, b); } }
  // merge neighbouring bins into blobs
  const blobs = [];
  for (const b of bins.values()) { const bx = b.x / b.n, by = b.y / b.n;
    const near = blobs.find(o => Math.hypot(o.x / o.n - bx, o.y / o.n - by) < cell * 2.5);
    if (near) { near.x += b.x; near.y += b.y; near.n += b.n; } else blobs.push({ ...b }); }
  const P = pierP, k = P.w / w;
  for (const b of blobs) { if (b.n < 200 * (w / 600) ** 2) continue;   // the 12 post caps; wood highlights are far smaller
    const ix = (P.it.flip ? w - b.x / b.n : b.x / b.n);
    lanterns.push({ x: P.left + ix * k, capY: P.top + (b.y / b.n) * k }); }
}
function gatherLights() {
  const st = S(); LT.L.fill(0); LT.C.fill(0); let n = 0;
  const put = (x, y, h, r, c) => { if (n >= NL) return; LT.L.set([x, y, h, r], n * 4); LT.C.set([c[0], c[1], c[2], 0], n * 4); n++; };
  if (st.lightCursor > 0 && pointerInside) { const [x, y] = toScene(aimX, aimY); put(x, y + size * 1.1 * K, size * 1.1, st.lightCursor, [1, .93, .78]); }
  for (const f of flashes) { const e = 1 - f.t / f.life; put(f.x, f.y, f.h, f.r, f.col.map(v => v * e * e * 1.6)); }
  const glow = clamp(st.lightDusk * .9 + st.lightDark * 1.3, 0, 1.2);
  if (glow > 0) {
    const w = win(), cx = w.x + w.w / 2, cy = w.y + w.h / 2, flick = t => .92 + .08 * Math.sin(T * 9.1 + t * 3.7) * Math.sin(T * 5.3 + t);
    lanterns.map((l, i) => ({ l, i, d: Math.hypot(l.x - cx, l.y - cy) })).sort((a, b) => a.d - b.d)
      .forEach(({ l, i }) => { const h = size * .9; put(l.x, l.capY + h * K, h, size * 3.2, [1, .72, .36].map(v => v * glow * flick(i))); });
  }
  LT.n = n;
}
function setLights(pr) { gl.uniform4fv(pr.u.uL, LT.L); gl.uniform4fv(pr.u.uLC, LT.C); if (pr.u.uSun) gl.uniform2f(pr.u.uSun, S().atmSun ?? 0, S().atmShade ?? 0); }
const FOLIAGE = id => /^(grass|bush|palm|hero)/.test(id);   // hides a jelly behind it; see-through only in target sense
// soft see-through circles in a foliage piece around the jellies standing behind it
function holesFor(p) {
  const out = [];
  if (!sensing) return out;   // behind foliage a jelly is out of view; only target sense (T) sees through it
  for (const j of jellies) {
    if (out.length >= 8 || j.alpha < .3 || !/^(walk|fly|down)$/.test(j.state) || j.inBush) continue;
    if (j.y >= p.z) continue;
    const sz = size * j.rel, cx = j.x, cy = j.y - (j.state === 'walk' ? .45 * sz : (j.lift ?? 0) * K);
    if (cx < p.left - sz || cx > p.left + p.w + sz || cy < p.top - sz || cy > p.it.y + sz) continue;
    out.push(cx, cy, sz * .85, 1);
  }
  return out;
}
const debugHits = [];   // WORLD.showClip(id): a clip's frames laid out on the sand, for review
// bushes catch bank-shot jellies (pop demo): a catch circle on the ground around the canopy
const bushes = pieces.filter(p => p.bush).map(p => ({ p, x: p.it.x, gy: toGroundY(p.it.y - p.h * .22), r: p.w * .42 }));
// the pier: jellies walk on it, syrup lands on it, and off its sides is the sea
const pierP = pieces.find(p => p.it.id === 'pier');
findLanterns();
// every piece's alpha mask (scaled down): footprints for walking, the pier, and what a shot can hit
const ALPHA = {};
for (const [id, { img }] of Object.entries(pieceTex)) {
  const sc = Math.min(1, 480 / img.naturalWidth), w = Math.max(1, Math.round(img.naturalWidth * sc)), h = Math.max(1, Math.round(img.naturalHeight * sc));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, al = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) al[i] = d[i * 4 + 3];
  ALPHA[id] = { w, h, a: al };
  pieceTex[id].img = null;   // no CPU-side copy needed once the hit mask and pier rails are built
}
function pieceAlpha(p, x, y) {
  let u = (x - p.left) / p.w, v = (y - p.top) / p.h; if (u < 0 || v < 0 || u >= 1 || v >= 1) return 0;
  if (p.it.flip) u = 1 - u; const m = ALPHA[p.it.id]; return m.a[Math.floor(v * m.h) * m.w + Math.floor(u * m.w)] / 255;
}
const pierAlpha = (x, y) => pierP ? pieceAlpha(pierP, x, y) : 0;
const shoreY = x => { const s = ENT.shore; if (x <= s[0][0]) return s[0][1]; for (let i = 1; i < s.length; i++) if (s[i][0] >= x) { const a = s[i - 1], b = s[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return s[s.length - 1][1]; };
const onPier = (x, y) => pierAlpha(x, y) > .5;
const inSea = (x, y) => y > shoreY(x) + 6 && !onPier(x, y);

// drop shadow silhouettes, rebuilt when spread or size change (in scene units, as contact.js's filter)
let shadowKey = '';
function buildShadows() {
  const st = S(), key = `${st.shSpread}|${st.shSize}`;
  if (key === shadowKey) return; shadowKey = key;
  const RES = liteMode ? .65 : 1.25;   // texels per scene unit
  for (const p of pieces) {
    freeTarget(p.shadow?.a);
    if (p.it.noShadow) { p.shadow = null; continue; }
    const pad = Math.ceil(st.shSpread + st.shSize * 3 + 4);
    const tw = Math.ceil((p.w + pad * 2) * RES), th = Math.ceil((p.h + pad * 2) * RES);
    const a = target(tw, th, false), b = target(tw, th, false);
    gl.disable(gl.BLEND); gl.viewport(0, 0, tw, th);
    // silhouette alpha, placed in the padded texture
    gl.bindFramebuffer(gl.FRAMEBUFFER, a.f); gl.useProgram(prepA.p);
    gl.uniform4f(prepA.u.uMap, pad / (p.w + pad * 2), pad / (p.h + pad * 2), (p.w + pad * 2) / p.w, (p.h + pad * 2) / p.h);
    bindTex(prepA, [[pieceTex[p.it.id].t, 'uTex']]); drawQuad();
    let src = a, dst = b;
    const pass = (pr, set) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.useProgram(pr.p); set(pr); bindTex(pr, [[src.t, 'uTex']]); drawQuad(); [src, dst] = [dst, src]; };
    const R = Math.round(st.shSpread * RES), sg = st.shSize * RES;
    if (R > 0) { for (const s of [[1 / tw, 0], [0, 1 / th]]) pass(prepMax, pr => { gl.uniform2f(pr.u.uStep, ...s); gl.uniform1i(pr.u.uR, R); }); }
    for (const s of [[1 / tw, 0], [0, 1 / th]]) pass(prepBlur, pr => { gl.uniform2f(pr.u.uStep, ...s); gl.uniform1f(pr.u.uSigma, Math.min(40, sg)); });
    freeTarget(dst);
    p.shadow = { a: src, pad };
  }
}
// the island's sand under the shadows, to premultiply the tint (contact.js multiplies onto the sand)
const SAND = [251 / 255, 220 / 255, 161 / 255];

/* ---------- cast ---------- */
const HEADWEAR_IDS = assetsForSlot('headwear').map(a => a.id).filter(id => id in M.acc.groups);
const EYEWEAR_IDS = assetsForSlot('eyewear').map(a => a.id).filter(id => id in M.acc.groups);
const FACE_IDS = assetsForSlot('face').map(a => a.id).filter(id => id in M.acc.groups);
const PROP_IDS = assetsForSlot('rightHand').map(a => a.id).filter(id => id in M.acc.groups);
const AMBIENT_HEADWEAR = ambientAssetsForSlot('headwear').map(a => a.id).filter(id => id in M.acc.groups);
const AMBIENT_EYEWEAR = ambientAssetsForSlot('eyewear').map(a => a.id).filter(id => id in M.acc.groups);
const AMBIENT_FACE = ambientAssetsForSlot('face').map(a => a.id).filter(id => id in M.acc.groups);
const AMBIENT_PROPS = ambientAssetsForSlot('rightHand').map(a => a.id).filter(id => id in M.acc.groups);

// Rosa's rounds (walkers.js): the pier, up through the arch, and around the plaza behind it
const ROSA_PATHS = {
  pierEnd: [[790, 655], ['pierHead']], pierHead: [[790, 505], ['pierEnd', 'arch']],
  arch: [[790, 420], ['pierHead', 'plazaL', 'plazaR', 'plazaC']], plazaL: [[680, 365], ['arch', 'plazaC', 'backL']],
  plazaR: [[905, 372], ['arch', 'plazaC', 'backR']], plazaC: [[795, 330], ['plazaL', 'plazaR', 'backL', 'backR', 'arch']],
  backL: [[700, 270], ['plazaL', 'plazaC', 'backR']], backR: [[885, 272], ['plazaR', 'plazaC', 'backL']],
};
const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j];
  if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };

/* ---------- where jellies can stand: a walk grid ---------- */
// Land is the sand above the shore plus the pier's deck. Each piece blocks the ground it stands on: the part of
// its own silhouette in a band above its ground point (a palm's trunk base, the sign's and pennants' posts, a
// flamingo's feet, a bush's or flower bed's base). Grass is walked through. On the pier only the planks between
// the rails are deck; its posts, rails and the rope fences block. Blocked ground grows by a jelly's radius, so
// bodies (not just their centres) stay clear. Jellies path-find on this grid (A*, then string-pulled).
const FOOT = id => /^grass/.test(id) ? 0 : /^palm/.test(id) ? .05 : /^hero/.test(id) ? .34 : /^bush/.test(id) ? .45
  : /^pennant/.test(id) ? .04 : id === 'flamingo' ? .07 : id === 'entrance-sign' ? .05 : .1;
// the pier in its own image px (900 x 537): the plank deck, and the rope fences between the posts on the beach
const PIER_IMG = [900, 537];
const DECK_IMG = [[333, 168], [537, 168], [587, 508], [293, 508]];   // bottom kept short of the last plank: a body hangs below its ground point
const FENCES_IMG = [[[22, 172], [175, 192], [277, 195], [315, 170]], [[553, 170], [597, 195], [703, 195], [878, 172]]];
const pierPt = ([ix, iy]) => [pierP.left + ix / PIER_IMG[0] * pierP.w, pierP.top + iy / PIER_IMG[1] * pierP.h];
const DECK = pierP ? DECK_IMG.map(pierPt) : [];
const inDeck = (x, y) => DECK.length && inPoly(x, y, DECK);
const CELL = 4, GX0 = -40, GY0 = -80, NX = Math.ceil((W0 + 80) / CELL), NY = Math.ceil((H0 + 180) / CELL);
let free = new Uint8Array(NX * NY), freeList = [], comp = new Int32Array(NX * NY), compCells = [], mainComp = 0;
const cellOf = (x, y) => { const cx = Math.floor((x - GX0) / CELL), cy = Math.floor((y - GY0) / CELL); return cx < 0 || cy < 0 || cx >= NX || cy >= NY ? -1 : cy * NX + cx; };
const isFree = (x, y) => { const i = cellOf(x, y); return i >= 0 && free[i] === 1; };
const cellXY = i => [GX0 + (i % NX + .5) * CELL, GY0 + (Math.floor(i / NX) + .5) * CELL];
function buildNav() {
  const land = new Uint8Array(NX * NY), block = new Uint8Array(NX * NY);
  for (let i = 0; i < NX * NY; i++) { const [x, y] = cellXY(i); land[i] = (y < shoreY(x) - 8 && x > 8 && x < W0 - 8 && y > -60) || inDeck(x, y) ? 1 : 0; }
  const mark = (x, y) => { const i = cellOf(x, y); if (i >= 0) block[i] = 1; };
  for (const p of pieces) {
    if (p === pierP) continue;
    const band = FOOT(p.it.id); if (!band) continue;
    for (let y = p.it.y - band * p.h; y <= p.it.y + 2; y += CELL / 2) for (let x = p.left; x <= p.left + p.w; x += CELL / 2) if (pieceAlpha(p, x, y) > .5) mark(x, y);
  }
  if (pierP) {
    const yTop = pierP.top + 150 / PIER_IMG[1] * pierP.h;
    for (let y = yTop; y <= pierP.top + pierP.h; y += CELL / 2) for (let x = pierP.left; x <= pierP.left + pierP.w; x += CELL / 2) if (pierAlpha(x, y) > .5 && !inDeck(x, y)) mark(x, y);
    for (const f of FENCES_IMG) for (let k = 1; k < f.length; k++) {
      const [ax, ay] = pierPt(f[k - 1]), [bx, by] = pierPt(f[k]), n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2);
      for (let t = 0; t <= n; t++) for (let o = -4; o <= 4; o += 2) mark(ax + (bx - ax) * t / n, ay + (by - ay) * t / n + o);
    }
  }
  // grow blocked ground by the jelly's footprint (an ellipse: the ground is foreshortened on screen)
  const rx = Math.ceil(size * .42 / CELL), ry = Math.ceil(size * .42 * FS / CELL), grown = block.slice();
  for (let i = 0; i < NX * NY; i++) if (block[i]) { const cx = i % NX, cy = Math.floor(i / NX);
    for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) { if ((dx / (rx + .5)) ** 2 + (dy / (ry + .5)) ** 2 > 1) continue;
      const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < NX && y < NY) grown[y * NX + x] = 1; } }
  free = new Uint8Array(NX * NY); freeList = [];
  for (let i = 0; i < NX * NY; i++) if (land[i] && !grown[i]) { free[i] = 1; freeList.push(i); }
  // connected regions of free ground: goals are only picked where a jelly can actually get to
  comp = new Int32Array(NX * NY).fill(-1); compCells = [];
  for (const s0 of freeList) {
    if (comp[s0] >= 0) continue; const id = compCells.length, cells = [s0]; comp[s0] = id;
    for (let q = 0; q < cells.length; q++) { const i = cells[q], cx = i % NX, cy = Math.floor(i / NX);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= NX || y >= NY) continue;
        const k = y * NX + x; if (free[k] && comp[k] < 0) { comp[k] = id; cells.push(k); } } }
    compCells.push(cells);
  }
  mainComp = compCells.reduce((b, c, i) => c.length > compCells[b].length ? i : b, 0);
  frontCells = compCells[mainComp].filter(i => cellXY(i)[1] > 440);
  for (const j of jellies) if (j.state === 'walk') { if (!isFree(j.x, j.y)) [j.x, j.y] = nearestFree(j.x, j.y); if (compAt(j.x, j.y) !== mainComp) [j.x, j.y] = randomFree(); j.path = null; }
}
const compAt = (x, y) => { const i = cellOf(x, y); return i >= 0 ? comp[i] : -1; };
function nearestFree(x, y) {
  const c = cellOf(x, y); if (c >= 0 && free[c] && comp[c] === mainComp) return [x, y];
  let best = null, bd = 1e18;
  for (const i of compCells[mainComp] ?? []) { const [fx, fy] = cellXY(i), d = (fx - x) ** 2 + ((fy - y) / FS) ** 2; if (d < bd) { bd = d; best = [fx, fy]; } }
  return best ?? [x, y];
}
// goals on the main stretch of ground (all reachable); a third of them in front of the arch, on the beach and the pier,
// which are a small share of the sand but where the action is
let frontCells = [];
const FRONT_MAX = 8;   // the beach and pier hold about this many at once without a jam
const randomFree = () => {
  const inFront = typeof jellies !== 'undefined' ? jellies.filter(j => j.state === 'walk' && ((j.goal?.[1] ?? 0) > 440 || j.y > 440)).length : 0;
  const c = frontCells.length && inFront < FRONT_MAX && Math.random() < .35 ? frontCells : compCells[mainComp];
  return cellXY(c[Math.floor(Math.random() * c.length)]);
};
// Owner direction (2026-12-03): most of the time a jelly shows its eyes. Next goals favour routes toward the camera
// (down the screen): of a few candidates, one that sends it away costs twice its climb, so trips away are short.
const GOAL_AWAY_COST = 0;   // no goal bias: it piled the crowd up at the front; the 4 s rule (keepEyesInView) does the work
function nextGoal(j) {
  let best = null, bs = 1e9;
  for (let i = 0; i < 4; i++) { const g = randomFree(), dy = g[1] - j.y, sc = (dy < 0 ? -dy * GOAL_AWAY_COST : 0) + Math.random() * 120;
    if (sc < bs) { bs = sc; best = g; } }
  return best;
}
// how far a jelly's body turns toward the camera as it walks: up to 35 degrees off its heading, none when it is
// heading straight away (a blob glancing at you over its shoulder reads; one walking backwards does not)
function shownHeading(j) {
  const h = Math.atan2(Math.sin(j.h), Math.cos(j.h)), a = Math.abs(h), turn = Math.min(a * .45, .61) * (1 - smoothstepJ(2.35, 3.0, a));
  return h - Math.sign(h) * turn;
}
const smoothstepJ = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function clearLine(ax, ay, bx, by) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2);
  for (let t = 1; t <= n; t++) if (!isFree(ax + (bx - ax) * t / n, ay + (by - ay) * t / n)) return false;
  return true;
}
const ASTAR = { gen: 0, seen: new Uint32Array(NX * NY), g: new Float32Array(NX * NY), from: new Int32Array(NX * NY), closed: new Uint8Array(NX * NY),
  hf: new Float32Array(NX * NY * 4), hi: new Int32Array(NX * NY * 4) };
// A* over the walk grid (8 neighbours, ground distance), then pulled tight into straight runs
function findPath(sx, sy, tx, ty) {
  [tx, ty] = nearestFree(tx, ty);
  if (clearLine(sx, sy, tx, ty)) return [[tx, ty]];
  const s = cellOf(...nearestFree(sx, sy)), t = cellOf(tx, ty); if (s < 0 || t < 0) return [[tx, ty]];
  // reused buffers (a generation stamp marks what this search has touched) and a typed binary heap
  const A = ASTAR, gen = ++A.gen; if (gen > 4e9) { A.seen.fill(0); A.gen = 1; }
  let hn = 0;
  const push = (i, f) => { let k = hn++; while (k > 0) { const p = (k - 1) >> 1; if (A.hf[p] <= f) break; A.hf[k] = A.hf[p]; A.hi[k] = A.hi[p]; k = p; } A.hf[k] = f; A.hi[k] = i; };
  const pop = () => { const top = A.hi[0], lf = A.hf[--hn], li = A.hi[hn]; let k = 0;
    for (;;) { let m = k * 2 + 1; if (m >= hn) break; if (m + 1 < hn && A.hf[m + 1] < A.hf[m]) m++; if (A.hf[m] >= lf) break; A.hf[k] = A.hf[m]; A.hi[k] = A.hi[m]; k = m; }
    A.hf[k] = lf; A.hi[k] = li; return top; };
  const touch = i => { if (A.seen[i] !== gen) { A.seen[i] = gen; A.g[i] = 1e9; A.from[i] = -1; A.closed[i] = 0; } };
  const tx0 = t % NX, ty0 = Math.floor(t / NX), iFS = 1 / FS;
  const H = i => { const dx = Math.abs(i % NX - tx0), dy = Math.abs(Math.floor(i / NX) - ty0) * iFS; return Math.max(dx, dy) + .414 * Math.min(dx, dy); };
  touch(s); A.g[s] = 0; push(s, H(s));
  let found = false;
  while (hn > 0 && hn < A.hf.length - 8) {
    const i = pop(); if (A.closed[i]) continue; A.closed[i] = 1; if (i === t) { found = true; break; }
    const cx = i % NX, cy = Math.floor(i / NX), gi = A.g[i];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue; const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= NX || y >= NY) continue;
      const k = y * NX + x; if (!free[k]) continue; touch(k); if (A.closed[k]) continue;
      if (dx && dy && (!free[cy * NX + x] || !free[y * NX + cx])) continue;   // no cutting corners
      const ng = gi + (dx && dy ? Math.hypot(1, iFS) : dy ? iFS : 1); if (ng < A.g[k]) { A.g[k] = ng; A.from[k] = i; push(k, ng + H(k)); }
    }
  }
  if (!found) return null;
  const cells = []; for (let i = t; i !== -1; i = A.from[i]) cells.push(cellXY(i)); cells.reverse(); cells[cells.length - 1] = [tx, ty];
  const out = []; let ax = sx, ay = sy, k = 0;
  while (k < cells.length - 1) { let m = cells.length - 1; while (m > k + 1 && !clearLine(ax, ay, ...cells[m])) m--; out.push(cells[m]); [ax, ay] = cells[m]; k = m; }
  if (!out.length) out.push(cells[cells.length - 1]);
  return out;
}

let size = 40, pace = 30, FIRM = .14, crowdN = 60;
const jellies = [];
function setJellyOutfit(j, { headwear = null, eyewear = null, face = null, rightHand = null }) {
  j.headwear = headwear ?? null;
  j.eyewear = eyewear ?? null;
  j.face = face ?? null;
  j.rightHand = rightHand ?? null;
  j.head = j.headwear;
  j.prop = j.rightHand;
  j.look = { headwear: j.headwear, eyewear: j.eyewear, face: j.face, rightHand: j.rightHand };
}
function randomAmbientLook() {
  return {
    col: pick(HUES),
    headwear: AMBIENT_HEADWEAR.length && Math.random() < .40 ? pick(AMBIENT_HEADWEAR) : null,
    eyewear: AMBIENT_EYEWEAR.length && Math.random() < .25 ? pick(AMBIENT_EYEWEAR) : null,
    face: AMBIENT_FACE.length && Math.random() < .20 ? pick(AMBIENT_FACE) : null,
    rightHand: AMBIENT_PROPS.length && Math.random() < .45 ? pick(AMBIENT_PROPS) : null,
  };
}
const specFromAsset = a => (a?.source?.type === 'procedural' ? [a.source.factory, a.source.params] : null);
function makeLook(j, { col, headwear = null, eyewear = null, face = null, rightHand = null }) {
  j.col = col;
  setJellyOutfit(j, { headwear, eyewear, face, rightHand });
  j.rgb = writePalette(j.row, col);
  const hw = j.headwear ? ASSETS_BY_ID[j.headwear] : null;
  const ew = j.eyewear ? ASSETS_BY_ID[j.eyewear] : null;
  const fc = j.face ? ASSETS_BY_ID[j.face] : null;
  const rh = j.rightHand ? ASSETS_BY_ID[j.rightHand] : null;
  j.jellySpec = {
    col,
    size: M.size * j.rel,
    beh: 'idle',
    hat: specFromAsset(hw),
    extras: [ew, fc].map(specFromAsset).filter(Boolean),
    prop: specFromAsset(rh),
    paints: [],
  };
}
function newJelly(rosa) {
  const j = { row: jellies.length, rosa, ph: rnd(0, 20), cycle: rnd(0, 1), gait: 0, alpha: 0, state: 'walk', t: 0, hitAt: -99,
    // each jelly walks its own way: how high it bobs, how much it squashes, how long its stride
    bobK: rnd(.75, 1.3), squashK: rnd(.7, 1.35), stride: rnd(.82, 1.2) };
  j.rel = rosa ? 1 : rnd(.86, 1.1);
  if (rosa) makeLook(j, OUTFIT_PRESETS.rosa);
  else makeLook(j, randomAmbientLook());
  place(j);
  jellies.push(j);
  return j;
}
function place(j) {
  j.state = 'walk'; j.alpha = 0; j.hidden = false; j.restAt = null; j.swelling = false; j.rup = null; j.poppedEyes = 0; j.respawnAt = null;
  Object.assign(j, { knock: null, slide: null, hop: null, lift: 0, play: null, fi: 0, clipT: 0, facSel: null, swell: 0, hits: 0, inBush: null, sinking: false });
  setJellyOutfit(j, j.look);
  debris = debris.filter(d => d.owner !== j);
  if (j.rosa) { j.node = 'pierEnd'; [j.x, j.y] = ROSA_PATHS.pierEnd[0]; j.target = 'pierHead'; j.prev = null; }
  else { [j.x, j.y] = randomFree(); j.goal = nextGoal(j); j.pause = Math.random() < .35 ? rnd(1, 6) : 0; }
  j.path = null;
  j.h = rnd(-Math.PI, Math.PI); j.v = 0; j.speed = (j.rosa ? 1 : rnd(.75, 1.15)); j.awayT = 0; j.face = null; j.hold = 0;
  if (j.pause) j.h = j.face = rnd(-.5, .5);   // standing: facing the camera
}
function setCrowd(n) {
  const num = Number(n);
  const targetN = clamp(Number.isFinite(num) ? Math.round(num) : 0, 0, MAXJ - 1);
  crowdN = targetN;
  while (jellies.length < targetN + 1 && jellies.length < MAXJ) newJelly(jellies.length === 0);
  while (jellies.length > targetN + 1) { const j = jellies.pop(); debris = debris.filter(d => d.owner !== j); }
  uploadPalettes();
  return crowdN;
}

/* ---------- walking ---------- */
const TURN = 3.2, STEP_LEN = .67;   // rad/s; walk cycles per jelly height travelled
function steer(j, tx, ty, dt, want) {
  const dx = tx - j.x, dy = ty - j.y, d = Math.hypot(dx, dy);
  const head = Math.atan2(dx, dy);
  let dh = head - j.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  j.h += clamp(dh, -TURN * dt, TURN * dt);
  const v = want * (.45 + .55 * Math.max(0, Math.cos(dh))) * clamp(d / 10, .35, 1);
  j.v += (v - j.v) * Math.min(1, dt * 4);
  return d;
}
// follow the path to (gx, gy); true on arrival
let pathBudget = 0;   // path searches allowed this step, so a crowd never plans all at once
function goTo(j, gx, gy, dt, want) {
  if (!j.path || j.pathTo?.[0] !== gx || j.pathTo?.[1] !== gy) {
    if (pathBudget <= 0) { j.v *= Math.exp(-dt * 3); return false; }   // wait a frame for a turn to plan
    pathBudget--; j.path = findPath(j.x, j.y, gx, gy) ?? [[j.x, j.y]]; j.pathTo = [gx, gy];
  }
  const [tx, ty] = j.path[0], d = steer(j, tx, ty, dt, want);
  if (d < (j.path.length > 1 ? 9 : 6)) { j.path.shift(); if (!j.path.length) { j.path = null; return true; } }
  return false;
}
// Owner rule (2026-12-03): no jelly goes more than 4 s without the player seeing both eyes. Past AWAY_LIMIT it
// stops and turns to face the camera (Rosa too, on her route); the turn takes well under a second.
const EYES_MAX = 70 * Math.PI / 180, AWAY_LIMIT = 2.6;
function keepEyesInView(j, dt) {
  j.awayT = Math.abs(shownHeading(j)) >= EYES_MAX ? (j.awayT ?? 0) + dt : 0;   // clears only once both eyes show
  if (j.awayT < AWAY_LIMIT) return;
  if (j.face != null && (j.pause > 0 || j.hold > 0)) return;   // already stopping to turn round
  j.face = rnd(-.45, .45);
  if (j.rosa) j.hold = rnd(1.2, 2.2); else { j.pause = rnd(1.2, 3.5); j.path = null; j.resume = j.goal; }   // then carries on where it was going
}
function walk(j, dt) {
  keepEyesInView(j, dt);
  const away = smoothstepJ(-.15, -.75, Math.cos(j.h));   // heading away from the camera: hurry, so it is brief
  const sz = size * j.rel, want = pace * j.speed * sz / 40 * (1 + .9 * away);
  if (j.rosa && j.hold > 0) {   // Rosa pauses on her route to face the camera
    j.hold -= dt; j.v *= Math.exp(-dt * 5);
    let dh = j.face - j.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); j.h += clamp(dh, -TURN * 1.4 * dt, TURN * 1.4 * dt);
    if (j.hold <= 0) { j.face = null; j.path = null; }
  } else if (j.rosa) {
    const [tx, ty] = ROSA_PATHS[j.target][0];
    if (goTo(j, tx, ty, dt, want)) { j.node = j.target; const next = ROSA_PATHS[j.node][1]; let n; do n = pick(next); while (next.length > 1 && n === j.prev); j.prev = j.node; j.target = n; }
  } else if (j.pause > 0) {
    j.pause -= dt; j.v *= Math.exp(-dt * 5);
    if (j.face != null) { let dh = j.face - j.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); j.h += clamp(dh, -TURN * 1.4 * dt, TURN * 1.4 * dt); }   // turn to face the camera
    if (j.pause <= 0) { j.goal = j.resume ?? nextGoal(j); j.resume = null; j.path = null; j.face = null; }
  } else if (goTo(j, j.goal[0], j.goal[1], dt, want)) {
    if (Math.random() < .45) { j.pause = rnd(1.5, 7); j.face = rnd(-.55, .55); } else j.goal = nextGoal(j);   // standing: always facing the camera
  }
  // step aside and ease off for anyone ahead (on the ground, not on screen: depth is foreshortened)
  const fx = Math.sin(j.h), fy = Math.cos(j.h) / FS, fl = Math.hypot(fx, fy);
  let slowK = 1;
  for (const o of jellies) {
    if (o === j || !(o.state === 'walk' || o.state === 'down') || o.alpha < .3) continue;
    const dx = o.x - j.x, dy = (o.y - j.y) / FS, d = Math.hypot(dx, dy), r = BODY_R * size * (j.rel + o.rel);
    // measured in box units: sideways counts for less, so they pass a sprite width apart
    const ex = dx * BODY_R / BOX_X, de = Math.hypot(ex, dy);
    if (de > r * 2.6 || d < 1e-3) continue;
    const ahead = (dx * fx + dy * fy) / (d * fl);
    if (ahead < .25) continue;
    const near = 1 - clamp((de - r) / (r * 1.6), 0, 1);
    if (!(j.face != null && (j.pause > 0 || j.hold > 0))) j.h += Math.sign(dx * fy - dy * fx || 1) * -2.6 * near * ahead * dt;   // turn away from its side (not while turning to face the camera)
    slowK = Math.min(slowK, 1 - .85 * near * ahead);
  }
  j.v *= slowK + (1 - slowK) * Math.exp(-dt * 8);
  // move, sliding along anything in the way rather than into it
  const nx = j.x + Math.sin(j.h) * j.v * dt, ny = j.y + Math.cos(j.h) * j.v * dt;
  if (isFree(nx, ny)) { j.x = nx; j.y = ny; }
  else if (isFree(nx, j.y)) j.x = nx;
  else if (isFree(j.x, ny)) j.y = ny;
  else { j.v *= .5; j.path = null; }
  const g = clamp(j.v / Math.max(1, want * .6), 0, 1);
  j.gait += (g - j.gait) * Math.min(1, dt * 6);
  // walking or standing, with hysteresis: a jelly easing off for a neighbour keeps walking instead of flicking to its idle pose
  j.walking = j.walking ? j.gait > .18 : j.gait > .55;
  // the hop keeps a steady beat: its cadence is set by the jelly's own pace, not by its speed this frame, so
  // slowing for a neighbour or a turn never drags the bob; it eases in and out only when it starts or stops walking
  j.stepK = (j.stepK ?? 0) + ((j.walking ? 1 : 0) - (j.stepK ?? 0)) * Math.min(1, dt * 2.5);
  j.cycle = (j.cycle + j.stepK * want * dt / (sz * STEP_LEN * 1.5 * j.stride)) % 1;
  if (j.stepK < .05) { const rest = Math.round(j.cycle * 2) / 2; j.cycle += (rest - j.cycle) * Math.min(1, dt * 3); j.cycle = (j.cycle + 1) % 1; }
}
// bodies never overlap: walkers are pushed apart (a body's width on the ground), knocked-down jellies don't budge
const BODY_R = .5;   // ground radius per unit of jelly height (the body is about as wide as it is tall)
// Draw order follows screen y, so two jellies only swap order when their y crosses. Each walker is a box: as wide as
// its sprite (hat brims and props included) and a body deep on the ground. While two are side by side (y close) they
// are held a full sprite width apart, so by the time one passes in front of the other their sprites no longer
// overlap and the swap can't be seen. Front-to-back they may stand close and overlap: that order never changes.
const BOX_X = .72;   // sideways half-width per unit of jelly height, on screen
const boxOf = j => j.state === 'down' ? [BOX_X * 1.15, BODY_R * .8] : [BOX_X, BODY_R];
function separate() {
  const live = jellies.filter(j => (j.state === 'walk' && j.alpha > .02) || j.state === 'down');
  for (let it = 0; it < 2; it++) for (let a = 0; a < live.length; a++) for (let b = a + 1; b < live.length; b++) {
    const A = live[a], B = live[b], mA = A.state === 'walk' && !A.swelling, mB = B.state === 'walk' && !B.swelling; if (!mA && !mB) continue;
    const [ax, ay] = boxOf(A), [bx, by] = boxOf(B);
    const dx = B.x - A.x, dy = (B.y - A.y) / FS, rx = size * (ax * A.rel + bx * B.rel), ry = size * (ay * A.rel + by * B.rel);
    const px = rx - Math.abs(dx), py = ry - Math.abs(dy);
    if (px <= 0 || py <= 0) continue;
    // push out the shorter way; sideways only when they are level (keeps the one in front in front)
    let mx = 0, my = 0;
    if (px / rx < py / ry) mx = (dx >= 0 ? 1 : -1) * px; else my = (dy >= 0 ? 1 : -1) * py * FS;
    const canA = mA && isFree(A.x - mx, A.y - my), canB = mB && isFree(B.x + mx, B.y + my);
    const kA = canA ? (canB ? .5 : 1) : 0, kB = canB ? (canA ? .5 : 1) : 0;
    A.x -= mx * kA; A.y -= my * kA; B.x += mx * kB; B.y += my * kB;
  }
}

/* ---------- popping (pop-demo-cel.html, in scene units; SZ scales its pixel speeds to the jelly) ---------- */
let popSeq = 0, MIX = 1, T = 0;
const GRAV = 1520;
let drops = [], bits = [], leaves = [], splashDrops = [], pending = [], ripples = [];
let tracers = [], shockRings = [], callouts = [], pendingBursts = [];
const pops = new Map();
const stampsFor = seq => pops.get(seq)?.st ?? [];
const popFade = p => { const u = (T - p.born) / p.life; return u < .32 ? 1 : Math.pow(Math.max(0, 1 - (u - .32) / .68), 1.5); };
let sensing = false, slow = false, breathHold = false, hitStop = 0, camKick = [0, 0], camVel = [0, 0];
let score = 0, streak = 0, lastHitAt = -99;
const SZ = () => size / 96;
const KR = 1 / Math.sqrt(1 - Math.cbrt(.30));
function ellipseStamp(list, x, y, ux, uy, a, b, rgb, w, seq = popSeq, gz = y) { list.push(x, y, ux, uy, a, b, rgb[0], rgb[1], rgb[2], w, seq, gz); }
const shotDir = () => [0, -1, -.55];   // perch south
const panOf = x => { const w = win(); return clamp((x - (w.x + w.w / 2)) / (w.w / 2), -1, 1); };
function addScore(pts, x, y, label, color) {
  streak = (T - lastHitAt < 4.5) ? Math.min(8, streak + 1) : 1; lastHitAt = T;
  const total = Math.round(pts * (1 + (streak - 1) * .25)); score += total; hud();
  callouts.push({ x, y, text: streak > 1 ? `${label} · ${streak}×` : label, sub: `+${total}`, bg: color, t: 0, life: 1.55 });
  return streak;
}
function fireVisuals(hx, hy, power = 1) {
  const [sx, sy, sz] = shotDir(), dx = sx, dy = sy * FS - sz * K * .35, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
  tracers.push({ x0: hx - ux * size * 5.4, y0: hy - uy * size * 5.4, x1: hx, y1: hy, t: 0, life: .11 });
  shockRings.push({ x: hx, y: hy, r0: size * .08, r1: size * (.65 + .35 * power), t: 0, life: .18, col: '#ffffff' });
}
// The pop, as the studio's Physics & Splat Lab does it (jelly-burst.js, DEC-25 / ART-24 defaults): the jelly cracks
// apart along Voronoi seams over ruptureMs (drawn on its own sprite, see VORONOI_GLSL), its eyes shrinking away by
// eyePopPoint; at ruptureHandOff the splash fires, laid out by the studio's computeBurstLayout (central pool and lobes,
// droplets on cohesive jets, micro specks), converted from studio units (a 1.75-tall jelly) to this jelly.
// Owner direction (2026-12-03): the splat is already a couple of frames into its bloom when the seams start to
// open, so the cracks reveal liquid, never the ground: the splash fires at once and the crack follows RUPTURE_LEAD
// later; the gaps show the jelly's liquid inside (VORONOI_GLSL), which hands over to airborne core gobs.
const RUPTURE_S = Math.max(.03, JP.ruptureMs / 1000), RUPTURE_LEAD = 3 / 60;
function startRupture(j, hx, hy) {
  j.rup = { t: -RUPTURE_LEAD, hx, hy, gobs: false, seed: rnd(0, 97) };
  j.swelling = true; j.v = 0;
  splash(j, hx, hy);
}
function stepRupture(j, dt) {
  const R = j.rup, u = clamp((R.t += dt) / RUPTURE_S, 0, 1);
  // owner direction (2026-12-03): once the cells start cracking the jelly shrinks 20%, quickly (eased over the first
  // 40% of the rupture), while it fades out (RUPTURE_FADE_GLSL)
  const sk = Math.min(1, u / .4); j.swell = -.2 * (1 - (1 - sk) * (1 - sk));
  if (!R.gobs && u >= .5) { R.gobs = true; coreGobs(j); }
  if (u >= 1) {
    j.rup = null; j.gy = toGroundY(j.y); j.state = 'gone'; j.swelling = false; j.hidden = false; j.swell = 0;
  }
}
const rupAmount = j => j.rup ? clamp(j.rup.t / RUPTURE_S, 0, 1) : 0;
// the studio's cohesive core splash gobs: liquid where the body was, bulging out as the last shards clear
function coreGobs(j) {
  const sz = size * j.rel, Hb = sz / K, R = sz * .5, gy = toGroundY(j.y), Sk = sz / 96, seq = popSeq;
  for (let i = 0; i < 18; i++) {
    const a = rnd(0, 6.283), rr = Math.sqrt(Math.random()), h = rnd(.12, .85) * Hb, sp = rnd(40, 150) * Sk;
    drops.push({ x: j.x + Math.cos(a) * rr * R * .7, y: gy + Math.sin(a) * rr * R * .45, z: h,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * .7, vz: rnd(30, 160) * Sk, r: pow(8, 14, 1.2) * Sk, col: j.rgb, seq });
  }
}
function splash(j, hx, hy) {
  popSeq++;
  const sz = size * j.rel, Hb = sz / K, Ws = Hb / 1.75, R = sz * .62;
  const cx = j.x, cy = toGroundY(j.y);
  pops.set(popSeq, { x: cx, gy: cy, born: T, life: rnd(16, 20), st: [], sz });
  const nx = clamp((hx - cx) / R, -1, 1);
  const L = computeBurstLayout({ x: 0, y: .85, z: 0 }, { x: -nx * .4, z: -1 }, 4201 + Math.floor(Math.random() * 1e6), JP);
  const col = j.rgb, gI = GRAV * SZ(), gS = 18.5, z0 = .85 * Ws;
  // the central pool and its lobes bloom over the first 130 ms
  L.centerStamps.forEach((c, i) => pending.push({ at: i === 0 ? 0 : rnd(.02, .13), x: cx + c.x * Ws, y: cy + c.z * Ws,
    ux: Math.cos(c.angle), uy: Math.sin(c.angle), a: c.rx * Ws, b: c.rz * Ws, w: c.weight * 2, grow: .13, col, seq: popSeq }));
  // droplets fly on the studio's trajectories and land where it lands them (same flight time, this world's gravity)
  for (const d of L.dropletDefs) {
    const tF = (d.vy + Math.sqrt(d.vy * d.vy + 2 * gS * Math.max(.05, .85 - .02))) / gS;
    drops.push({ x: cx, y: cy, z: z0, vx: d.landX * Ws / tF, vy: d.landZ * Ws / tF, vz: (.5 * gI * tF * tF - z0) / tF,
      r: d.r * Ws, landK: d.rx / (d.r * KR * 1.24), nd: true, col, seq: popSeq });
  }
  for (const m of L.microSpeckStamps) pending.push({ at: rnd(.18, .42), x: cx + m.x * Ws, y: cy + m.z * Ws,
    ux: Math.cos(m.angle), uy: Math.sin(m.angle), a: m.rx * Ws * 2, b: m.rz * Ws * 2, w: m.weight * 2, grow: .06, col, seq: popSeq });
  play('slime', panOf(hx), 1, rnd(.95, 1.05));   // it turned to jelly: the splat, no hit sound
}
function pop(j, hx, hy) {
  addScore(200, j.x, j.y - size * j.rel * .9, 'JELLY POP!', '#ff4b72');
  startRupture(j, hx, hy);
  j.respawnAt = T + 6;
}
/* ---------- knocked jellies: recorded hit clips on a live path (DEC-21) ---------- */
// A shot sends a jelly along the pop demo's billiard bank-shot arc (calcImpulse and predictArc from
// jelly-ragdoll-cel.js): that arc IS the flight, so the aim preview is exactly where it lands. Meanwhile it plays the
// clip recorded from the real soft-body ragdoll for the nearest hit spot and facing (the chunk blown out, the tumble,
// the landing, the settle), its timing stretched so the clip lands when the arc does; then it lies wounded on the
// clip's last frame, twitching now and then. Nothing is stretched or blended: every frame is one recorded image.
const KN = { PUSH: 5.4, SHOT_PUSH: 3.9, G: -18 };
const U = () => M.ppu * size / M.jellyPx;   // scene units per world unit (the pop demo's UNIT)
function arcFrom(gx, gy, hitX, hitY, bodyR, bodyCy, bodyH) {
  const ex = clamp((hitX - gx) / bodyR, -1.05, 1.05), ey = clamp((hitY - bodyCy) / (bodyH * .55), -1.05, 1.05);
  const Dl = Math.hypot(0, .55, 1), Dx = 0, Dz = -1 / Dl, edge = Math.min(1.1, Math.hypot(ex, ey));
  let hx = Dx * .72 - ex * 1.05, hz = Dz * .72 - ey * .68; const hl = Math.hypot(hx, hz); if (hl > 1.25) { hx *= 1.25 / hl; hz *= 1.25 / hl; }
  const e1 = Math.min(1, edge), power = KN.SHOT_PUSH * (.62 + .38 * e1) + (KN.PUSH - KN.SHOT_PUSH) * Math.pow(e1, .85);
  const vx = hx * power, vz = hz * power, vy = 4.2 + 2.8 * e1 + Math.max(0, -ey) * .9;
  return { ex, ey, vx, vy, vz, x0: gx / U(), z0: (gy - H0 / 2) / U(), tFlight: (2 * vy) / -KN.G * .78 };
}
function arcAt(a, u) {   // ground point (scene) and height (scene units) at u = 0..1 of the flight
  const t = u * a.tFlight, drag = (1 - Math.exp(-.65 * t)) / .65 * .76, Us = U();
  return { gx: (a.x0 + a.vx * drag) * Us, gy: (a.z0 + a.vz * drag) * Us + H0 / 2, h: Math.max(0, 4 * u * (1 - u) * (a.vy * a.vy / (2 * -KN.G)) * .72) * Us };
}
const bodyMid = j => j.state === 'walk' ? [j.x, j.y - .44 * size * j.rel] : [j.x, j.y - (j.lift ?? 0) * K];
// the clip for a hit: nearest recorded facing (front, side, back; the other side mirrored) and hit spot
const clipsBy = {}; for (const c of HM.clips) (clipsBy[c.facing] ??= []).push(c);
const ring = (a, b) => { const d = Math.abs(a - b) % 32; return Math.min(d, 32 - d); };
function pickClip(j, ex, ey) {
  if (HIT_GLOSSY) {   // nearest recorded heading, then nearest hit spot; never mirrored (the shine is fixed to the view)
    const f32g = ((Math.round(j.h / (Math.PI * 2) * 32) % 32) + 32) % 32;
    const fac = Object.keys(clipsBy).map(Number).reduce((b, f) => ring(f, f32g) < ring(b, f32g) ? f : b);
    const clip = clipsBy[fac].reduce((b, c) => (c.ex - ex) ** 2 + (c.ey - ey) ** 2 < (b.ex - ex) ** 2 + (b.ey - ey) ** 2 ? c : b);
    return { clip, mirror: false };
  }
  const f32 = ((Math.round(j.h / (Math.PI * 2) * 32) % 32) + 32) % 32;
  const base = [0, 8, 16, 24].reduce((b, f) => ring(f, f32) < ring(b, f32) ? f : b, 0);
  let mirror = false, fac = base, x = ex;
  if (base === 24) { mirror = true; fac = 8; x = -ex; } else if (base !== 8 && ex > 0) { mirror = true; x = -ex; }
  const clip = clipsBy[fac].reduce((b, c) => (c.ex - x) ** 2 + (c.ey - ey) ** 2 < (b.ex - x) ** 2 + (b.ey - ey) ** 2 ? c : b);
  return { clip, mirror };
}
let debris = [];
function knockOff(j, a) {   // accessories fly off as their own sprites unless non-detaching
  const k = size * j.rel / M.jellyPx, fi = Math.round(((j.h / (Math.PI * 2) * DIRS) % DIRS + DIRS) % DIRS) % DIRS;
  for (const [slotKey, g] of [['headwear', j.headwear], ['eyewear', j.eyewear], ['face', j.face], ['rightHand', j.rightHand]]) {
    if (!g) continue;
    const meta = M.acc.groups[g];
    const cat = ASSETS_BY_ID[g];
    if (!meta || meta.detachOnHit === false || cat?.detachOnHit === false) continue;
    const off = meta.off[fi], s = SZ() * j.rel;
    debris.push({ g, f: fi, owner: j, x: j.x + off[0] * k, gy: toGroundY(j.y), hz: Math.max(2, -off[1] * k / K) + (j.lift ?? 0),
      vx: (a.vx * U() * .45 + rnd(-60, 60) * s), vy: (a.vz * U() * .45 + rnd(-40, 40) * s), vz: rnd(260, 420) * s, rot: 0, vr: rnd(-9, 9), rest: 0 });
    j[slotKey] = null;
    if (slotKey === 'headwear') j.head = null;
    if (slotKey === 'rightHand') j.prop = null;
  }
}
function launch(j, hx, hy) {
  const sz = size * j.rel, [, cy] = bodyMid(j);
  const a = arcFrom(j.x, toGroundY(j.y), hx, hy, sz * .56, cy, sz);
  j.state = 'fly'; j.knock = { t: 0, a }; j.hits = (j.hits ?? 0) + 1; j.restAt = null; j.hidden = false; j.inBush = null;
  j.play = pickClip(j, a.ex, a.ey); j.fi = 0; j.twitchT = rnd(3.2, 4.2);   // let the settle wobble ring out before any twitch
  // the same clip never plays quite the same: its pace, its size, and (where it is symmetric) which way round
  Object.assign(j.play, { speed: rnd(.88, 1.14), scale: rnd(.95, 1.05) });
  if (!HIT_GLOSSY && j.play.clip.facing !== 8 && Math.abs(a.ex) < .25 && Math.random() < .5) j.play.mirror = !j.play.mirror; j.slide = null; j.hop = null; j.v = 0; j.path = null;
  knockOff(j, a);
  return a;
}
function shoot1(j, hx, hy) {
  if (j.swelling) return;
  const sz = size * j.rel, [cx, cy] = bodyMid(j);
  if (Math.hypot((hx - cx) / (sz * .62), (hy - cy) / (sz * .5)) < CENTRE) {   // dead centre: it bursts where it stands
    fireVisuals(hx, hy, 1.25); hitStop = .045; j.v = 0; j.hits = 1;
    knockOff(j, { vx: 0, vz: 0 }); triggerSwellPop(j, hx, hy); return;
  }
  fireVisuals(hx, hy, 1); hitStop = .042;
  const a = launch(j, hx, hy);
  chunk(j, hx, hy, a);
}
const CENTRE = .47;   // burst zone, as a fraction of the body ellipse (was .36; 30% wider)
function triggerSwellPop(j, x, y) { if (j.swelling) return; j.swelling = true; sfxSwell(panOf(x)); pendingBursts.push({ j, x, y, t: 0, dur: JP.swellMs / 1000 }); }
function hitKnocked(j, x, y) {
  if (j.swelling) return;
  const sz = size * j.rel, [cx, cy] = bodyMid(j), centre = Math.hypot((x - cx) / (sz * .62), (y - cy) / (sz * .5)) < CENTRE;
  fireVisuals(x, y, centre || (j.hits ?? 1) >= 2 ? 1.25 : .95);
  if (centre || (j.hits ?? 1) >= 2) { hitStop = .045; j.hits++; triggerSwellPop(j, x, y); return; }
  hitStop = .038;
  const a = launch(j, x, y); chunk(j, x, y, a);
}
function popKnocked(j, x, y) { pop(j, x, y); }
// a knocked (not burst) jelly: the bullet hit sound only. DEC-25: juice only when a jelly pops, never on a regular
// shot, a landing or a twitch; the wound shows as the soft-body crater in the recorded clip
const JUICE_ON_HIT = false;
function chunk(j, hx, hy, a) {
  if (!JUICE_ON_HIT) { play('hit', panOf(hx), .5, rnd(.94, 1.06)); return; }
  popSeq++;
  const Sk = size * j.rel / 96, pg = toGroundY(j.y), pz = Math.max(2 * Sk, (j.y - hy) / K);
  const ol = Math.hypot(a.vx, a.vy, a.vz) || 1, out = { x: a.vx / ol, y: a.vy / ol, z: a.vz / ol };
  pops.set(popSeq, { x: hx, gy: pg, born: T, life: rnd(12, 16), st: [], kind: 'spatter' });
  play('hit', panOf(hx), .5, rnd(.94, 1.06));   // knocked, not burst: the bullet hit (-6 dB)
  for (let i = 0; i < 22; i++) {
    const sp = pow(140, 520, 1.45) * Sk, aa = rnd(-.42, .42), b = rnd(-.32, .32), dx = out.x + aa * out.z, dz = out.z - aa * out.x, dy = out.y + b;
    drops.push({ x: hx, y: pg, z: pz, vx: dx * sp, vy: dz * sp, vz: (dy * sp / Sk + rnd(55, 210)) * Sk, r: pow(4.2, 10.5, 1.4) * Sk, col: j.rgb, seq: popSeq });
  }
}
function burstLeaves(bu) {
  const sy = toScreenY(bu.gy) - bu.p.h * .4;
  for (let i = 0; i < 16; i++) { const a = rnd(0, 6.283), sp = rnd(70, 260) * SZ();
    leaves.push({ x: bu.x + rnd(-22, 22) * SZ(), y: sy + rnd(-16, 16) * SZ(), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - rnd(80, 210) * SZ(), rot: rnd(0, 6.28), vr: rnd(-12, 12), s: rnd(14, 24) * SZ(), t: 0, life: rnd(.55, .95) }); }
}
function burstWaterSplash(x, gy) {
  const sy = toScreenY(gy);
  for (let i = 0; i < 22; i++) { const a = rnd(-1.1, 1.1) - Math.PI / 2, sp = rnd(120, 380) * SZ();
    splashDrops.push({ x: x + rnd(-14, 14) * SZ(), y: sy + rnd(-6, 6) * SZ(), vx: Math.cos(a) * sp * .55, vy: Math.sin(a) * sp - rnd(40, 140) * SZ(), r: rnd(4, 10) * SZ(), t: 0, life: rnd(.45, .85) }); }
}
function knocked(j, dt) {
  const sz = size * j.rel, c = j.play.clip, fr = c.frames, tL = fr[c.landed].t, Us = U() * j.rel;
  if (j.state === 'fly') {
    const a = j.knock.a; j.knock.t += dt;
    const u = j.knock.t / a.tFlight;
    if (u < 1) {
      const p = arcAt(a, u); j.x = p.gx; j.y = toScreenY(p.gy);
      j.clipT = u * tL; j.lift = p.h + fr[0].h * Us;
    } else {
      // down: slide on a little along the throw; the clip carries on through its landing and settle
      const p0 = arcAt(a, .97), p1 = arcAt(a, 1), dtA = a.tFlight * .03;
      j.x = p1.gx; j.y = toScreenY(p1.gy); j.state = 'down';
      j.slide = { vx: (p1.gx - p0.gx) / dtA * .3, vy: (p1.gy - p0.gy) / dtA * .3 };
      j.clipT = tL; j.downAt = j.knock.t; j.wobAt = T; j.wobA = .11;
      if (JUICE_ON_HIT && Math.random() < .7) sfxDrip(rnd(6, 10));
    }
  } else if (j.state === 'down') {
    j.clipT += dt * j.play.speed;
    if (j.slide) { const e = Math.exp(-6 * dt); j.x += j.slide.vx * dt; const gy = toGroundY(j.y) + j.slide.vy * dt; j.y = toScreenY(gy); j.slide.vx *= e; j.slide.vy *= e;
      if (Math.hypot(j.slide.vx, j.slide.vy) < 2) j.slide = null; }
    let hop = 0;
    if (j.hop) { j.hop.vz -= GRAV * SZ() * dt; j.hop.z += j.hop.vz * dt; if (j.hop.z <= 0) j.hop = null; else hop = j.hop.z; }
    const atEnd = j.clipT >= fr[fr.length - 1].t;
    j.lift = fr[Math.min(j.fi, fr.length - 1)].h * Us + hop;
    if (atEnd && !j.slide && !j.restAt && !j.hop) j.restAt = T;
    // now and then a dazed twitch while it lies out in the open: a little hop and a dribble of syrup
    if (j.restAt && !j.hidden && !j.sinking && !j.swelling) {
      j.twitchT = (j.twitchT ?? rnd(1.1, 1.8)) - dt;
      if (j.twitchT <= 0) {
        j.twitchT = rnd(1.25, 2.35); j.hop = { z: 0, vz: rnd(60, 100) * SZ() }; j.wobAt = T; j.wobA = .07;
        const seq = ++popSeq, gy = toGroundY(j.y);
        if (JUICE_ON_HIT) pops.set(seq, { x: j.x, gy, born: T, life: 10, st: [], kind: 'spatter' });
        if (JUICE_ON_HIT) for (let i = 0; i < 3; i++) { const an = rnd(0, 6.28); drops.push({ x: j.x, y: gy, z: sz * .25, vx: Math.cos(an) * rnd(30, 85) * SZ(), vy: Math.sin(an) * rnd(30, 85) * SZ(), vz: rnd(70, 140) * SZ(), r: rnd(4, 7) * SZ(), col: j.rgb, seq }); }
        sfxTwitch(panOf(j.x));
      }
    }
  }
  // the recorded frame for this moment: the last one at or before the clip time (never a blend of two)
  let fi = 0; while (fi + 1 < fr.length && fr[fi + 1].t <= j.clipT) fi++;
  j.fi = fi;
  // keep inside the scene; the sea is open
  j.x = clamp(j.x, 10, W0 - 10); if (j.y < -40) j.y = -40;
  const gy = toGroundY(j.y);
  if (!j.inBush && !j.sinking) for (const bu of bushes) {
    if (Math.hypot(j.x - bu.x, gy - bu.gy) < bu.r * 1.06 && (j.lift ?? 0) < sz * 1.15) {
      j.inBush = bu; j.hidden = true; if (j.state === 'fly') { j.state = 'down'; j.clipT = tL; } j.slide = null;
      bu.p.rustle = 1.25; bu.p.squash = 1; burstLeaves(bu);
      const pts = j.hits === 1 ? 500 : 300, lbl = j.hits === 1 ? '★ CLEAN HIDE!' : 'STASHED IN BUSH!';
      sfxCleanHide(panOf(bu.x), addScore(pts, bu.x, toScreenY(bu.gy) - sz * 1.35, lbl, '#1f9a68'), false);
      j.respawnAt = T + 7; break;
    }
  }
  if (j.inBush) { const e = Math.min(1, dt * 6.5); j.x += (j.inBush.x - j.x) * e; j.y += (toScreenY(j.inBush.gy) - j.y) * e; j.alpha = Math.max(0, j.alpha - dt * 3.4); }
  if (!j.sinking && j.state === 'down' && inSea(j.x, j.y)) {
    j.sinking = true; j.hidden = true;
    for (let i = 0; i < 4; i++) ripples.push({ x: j.x, gy, t: -i * .18, life: 1.65, r: sz * (.65 + i * .32) });
    burstWaterSplash(j.x, gy);
    const pts = j.hits === 1 ? 500 : 300, lbl = j.hits === 1 ? '★ DEEP SIXED!' : 'SLEEPING WITH FISHES!';
    sfxCleanHide(panOf(j.x), addScore(pts, j.x, j.y - sz * .9, lbl, '#1f84b8'), true);
  }
  if (j.sinking) { if (j.slide) { j.slide.vx *= Math.exp(-5 * dt); j.slide.vy *= Math.exp(-5 * dt); } j.alpha -= dt / .95;
    if (j.alpha <= 0) { j.alpha = 0; j.state = 'sunk'; j.respawnAt = T + 5; } }
}
function stepDebris(dt) {
  const g = GRAV * SZ();
  for (const d of debris) {
    if (d.rest) continue;
    d.vz -= g * dt; d.x += d.vx * dt; d.gy += d.vy * dt; d.hz += d.vz * dt; d.rot += d.vr * dt;
    if (d.hz <= 0) {
      if (inSea(d.x, toScreenY(d.gy))) { ripples.push({ x: d.x, gy: d.gy, t: 0, life: .9, r: size * .3 }); d.dead = true; continue; }
      d.hz = 0; d.vz = -d.vz * .35; d.vx *= .5; d.vy *= .5; d.vr *= .5;
      if (d.vz < 40 * SZ()) { d.vz = 0; d.rest = 1; d.vr = 0; d.rot = Math.round(d.rot / Math.PI * 2) * Math.PI / 2 * 0 + d.rot * .0; }
    }
  }
  debris = debris.filter(d => !d.dead);
}
function land(d) {
  const sy = toScreenY(d.y);
  if (inSea(d.x, sy)) { if (d.r > 5 * SZ()) ripples.push({ x: d.x, gy: d.y, t: 0, life: .9, r: d.r * 3 }); return; }
  const sp = Math.hypot(d.vx, d.vy), r = d.r * KR * (d.landK ?? 1), st = stampsFor(d.seq);
  const ux = sp > 1 ? d.vx / sp : 1, uy = sp > 1 ? d.vy / sp : 0, el = 1 + Math.min(.38, sp / (1100 * SZ()));
  ellipseStamp(st, d.x, d.y, ux, uy, r * 1.24 * el, r * 1.18, d.col, 1.05, d.seq);
  if (sp > 250 * SZ() && d.r > 6 * SZ()) ellipseStamp(st, d.x + ux * r * el * .92, d.y + uy * r * el * .92, ux, uy, r * .62, r * .58, d.col, .8, d.seq);
  if (d.r > 8.5 * SZ() && sp > 240 * SZ() && drops.length < 900) for (let i = 0; i < 2; i++) {
    const a = Math.atan2(uy, ux) + rnd(-.75, .75), s = sp * rnd(.24, .44);
    drops.push({ x: d.x, y: d.y, z: 2 * SZ(), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rnd(65, 175) * SZ(), r: d.r * rnd(.42, .58), col: d.col, seq: d.seq });
  }
  if (d.r > 5 * SZ() && Math.random() < .32) sfxDrip(d.r / SZ());
}

/* ---------- sound: the pop demo's synth foley, unchanged ---------- */
let AC = null, NB = null, lastDrip = 0;
const PENT = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
function ensureAudio() {
  AC ??= new (window.AudioContext || window.webkitAudioContext)();
  if (AC.state !== 'running') AC.resume().catch(() => {});
  loadSfx();
  if (!NB) { NB = AC.createBuffer(1, AC.sampleRate * .6, AC.sampleRate); const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
}
// recorded sounds (assets/sfx): the rifle shot, the bolt reload after it, the bullet hitting a jelly, a jelly bursting
const SFX = {}, SFX_FILES = { shot: 'latest-shot.wav', reload: 'reload.wav', hit: 'bullet-hit.mp3', slime: 'slime-impact.mp3' };
let sfxLoading = null;
function loadSfx() {
  return sfxLoading ??= Promise.all(Object.entries(SFX_FILES).map(async ([k, f]) => {
    const response = await fetch('assets/sfx/' + f);
    if (!response.ok) throw new Error(`Sound request failed with ${response.status}`);
    const buf = await AC.decodeAudioData(await response.arrayBuffer());
    // where the sound really starts and ends (past the leading and trailing near-silence)
    const d = buf.getChannelData(0); let a = 0, b = d.length - 1;
    while (a < b && Math.abs(d[a]) < .01) a++; while (b > a && Math.abs(d[b]) < .01) b--;
    SFX[k] = { buf, start: a / buf.sampleRate, end: b / buf.sampleRate };
  }).map(sound => sound.catch(error => console.warn(error))));
}
function play(k, pan = 0, vol = 1, rate = 1) {
  ensureAudio(); const s = SFX[k]; if (!s) return 0;
  const src = AC.createBufferSource(), g = AC.createGain(), p = AC.createStereoPanner();
  src.buffer = s.buf; src.playbackRate.value = rate; g.gain.value = vol; p.pan.value = clamp(pan * .55, -1, 1);
  src.connect(g).connect(p).connect(AC.destination); src.start(AC.currentTime, s.start);
  return (s.end - s.start) / rate;   // seconds of audible sound
}
// 0ms: Supersonic sniper crack + 58Hz chest punch + wet gelatin impact squelch
function sfxShotImpact(pan) {
  ensureAudio();
  const t = AC.currentTime + .003, out = AC.createStereoPanner();
  out.pan.value = clamp(pan * .55, -1, 1); out.connect(AC.destination);

  // 1. Crisp rifle snap transient (0-35ms)
  const n1 = AC.createBufferSource(), f1 = AC.createBiquadFilter(), g1 = AC.createGain();
  n1.buffer = NB; f1.type = 'bandpass'; f1.frequency.setValueAtTime(3200, t); f1.Q.value = .8;
  g1.gain.setValueAtTime(.0001, t); g1.gain.exponentialRampToValueAtTime(.65, t + .003); g1.gain.exponentialRampToValueAtTime(.0001, t + .055);
  n1.connect(f1).connect(g1).connect(out); n1.start(t); n1.stop(t + .065);

  // 2. Sub-bass ballistic punch (5-140ms)
  const sub = AC.createOscillator(), gs = AC.createGain();
  sub.type = 'sine'; sub.frequency.setValueAtTime(195, t); sub.frequency.exponentialRampToValueAtTime(46, t + .13);
  gs.gain.setValueAtTime(.0001, t); gs.gain.exponentialRampToValueAtTime(.82, t + .005); gs.gain.exponentialRampToValueAtTime(.0001, t + .16);
  sub.connect(gs).connect(out); sub.start(t); sub.stop(t + .17);

  // 3. Wet gelatin chunk tear squelch (25-240ms)
  const sq = AC.createOscillator(), lfo = AC.createOscillator(), lg = AC.createGain(), gq = AC.createGain();
  sq.type = 'triangle'; sq.frequency.setValueAtTime(240, t + .02); sq.frequency.exponentialRampToValueAtTime(85, t + .22);
  lfo.frequency.value = 34; lg.gain.value = 75; lfo.connect(lg).connect(sq.frequency);
  gq.gain.setValueAtTime(.0001, t + .018); gq.gain.exponentialRampToValueAtTime(.34, t + .04); gq.gain.exponentialRampToValueAtTime(.0001, t + .24);
  sq.connect(gq).connect(out); sq.start(t + .018); lfo.start(t + .018); sq.stop(t + .26); lfo.stop(t + .26);
}

// 0-48ms pre-pop balloon swell riser!
function sfxSwell(pan) {
  ensureAudio();
  const t = AC.currentTime, out = AC.createStereoPanner(); out.pan.value = clamp(pan * .5, -1, 1); out.connect(AC.destination);
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(540, t + .05);
  g.gain.setValueAtTime(.05, t); g.gain.exponentialRampToValueAtTime(.32, t + .045); g.gain.exponentialRampToValueAtTime(.0001, t + .065);
  o.connect(g).connect(out); o.start(t); o.stop(t + .07);
}

// Full wet balloon rupture + Candy-Crush harmonic sparkle!
function sfxPop(pan, vol = 1, combo = 1) {
  ensureAudio();
  const t = AC.currentTime + .004, out = AC.createStereoPanner(), mv = AC.createGain();
  mv.gain.value = vol; out.pan.value = clamp(pan * .5, -1, 1); out.connect(mv).connect(AC.destination);

  // Deep water-balloon boom
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(42, t + .24);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.95, t + .007); g.gain.exponentialRampToValueAtTime(.0001, t + .32);
  o.connect(g).connect(out); o.start(t); o.stop(t + .34);

  // Wet liquid spray burst
  const n = AC.createBufferSource(), f = AC.createBiquadFilter(), ng = AC.createGain();
  n.buffer = NB; f.type = 'bandpass'; f.Q.value = 1.3;
  f.frequency.setValueAtTime(2800, t); f.frequency.exponentialRampToValueAtTime(420, t + .34);
  ng.gain.setValueAtTime(.0001, t); ng.gain.exponentialRampToValueAtTime(.68, t + .009); ng.gain.exponentialRampToValueAtTime(.0001, t + .42);
  n.connect(f).connect(ng).connect(out); n.start(t); n.stop(t + .45);

  // Bubbly gelatin wobble
  const s = AC.createOscillator(), sg = AC.createGain(), lfo = AC.createOscillator(), lg = AC.createGain();
  s.type = 'triangle'; s.frequency.value = 135; lfo.frequency.value = 30; lg.gain.value = 68;
  lfo.connect(lg).connect(s.frequency);
  sg.gain.setValueAtTime(.0001, t + .025); sg.gain.exponentialRampToValueAtTime(.36, t + .05); sg.gain.exponentialRampToValueAtTime(.0001, t + .38);
  s.connect(sg).connect(out); s.start(t); lfo.start(t); s.stop(t + .4); lfo.stop(t + .4);

  // Sweet pentatonic harmonic pop chime (climbs with combo!)
  const fNote = PENT[(combo - 1) % PENT.length];
  const ch = AC.createOscillator(), cg = AC.createGain();
  ch.type = 'sine'; ch.frequency.setValueAtTime(fNote, t + .015); ch.frequency.exponentialRampToValueAtTime(fNote * 1.02, t + .22);
  cg.gain.setValueAtTime(.0001, t + .015); cg.gain.exponentialRampToValueAtTime(.18, t + .028); cg.gain.exponentialRampToValueAtTime(.0001, t + .26);
  ch.connect(cg).connect(out); ch.start(t + .015); ch.stop(t + .28);
}

// Stealth disposal reward: rustle/splash + crisp two-note rising stealth marimba!
function sfxCleanHide(pan, combo = 1, isWater = false) {
  ensureAudio();
  const t = AC.currentTime, out = AC.createStereoPanner(); out.pan.value = clamp(pan * .55, -1, 1); out.connect(AC.destination);

  const n = AC.createBufferSource(), f = AC.createBiquadFilter(), ng = AC.createGain();
  n.buffer = NB; f.type = isWater ? 'lowpass' : 'bandpass'; f.frequency.setValueAtTime(isWater ? 1300 : 2600, t);
  ng.gain.setValueAtTime(.0001, t); ng.gain.exponentialRampToValueAtTime(isWater ? .55 : .32, t + .02); ng.gain.exponentialRampToValueAtTime(.0001, t + (isWater ? .5 : .3));
  n.connect(f).connect(ng).connect(out); n.start(t); n.stop(t + .55);

  const base = PENT[(combo - 1) % (PENT.length - 2)];
  [base, base * 1.5].forEach((fq, i) => {
    const o = AC.createOscillator(), g = AC.createGain(), st = t + .04 + i * .075;
    o.type = 'triangle'; o.frequency.setValueAtTime(fq, st);
    g.gain.setValueAtTime(.0001, st); g.gain.exponentialRampToValueAtTime(.24, st + .01); g.gain.exponentialRampToValueAtTime(.0001, st + .28);
    o.connect(g).connect(out); o.start(st); o.stop(st + .3);
  });
}

function sfxTwitch(pan) {
  if (!AC) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(), p = AC.createStereoPanner();
  p.pan.value = clamp(pan * .5, -1, 1);
  o.type = 'sine'; o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(340, t + .055);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.07, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + .08);
  o.connect(g).connect(p).connect(AC.destination); o.start(t); o.stop(t + .09);
}

function noiseHit(type, fq, gain, len) {
  ensureAudio(); const t = AC.currentTime;
  const n = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); n.buffer = NB; f.type = type; f.frequency.value = fq;
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + .015); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  n.connect(f).connect(g).connect(AC.destination); n.start(t); n.stop(t + len + .02);
}
const sfxDry = () => noiseHit('highpass', 5000, .12, .04);
const sfxMiss = () => noiseHit('bandpass', 1700, .16, .11);
function sfxDrip(r) {
  if (!AC || AC.currentTime - lastDrip < .024) return; lastDrip = AC.currentTime; const t = AC.currentTime;
  const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; const f0 = rnd(520, 1080) / Math.sqrt(r / 3.5);
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 2.15, t + .048);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.065 * Math.min(2, r / 4.5), t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + .068);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + .075);
}

/* ---------- aiming ---------- */
// What a shot at (x, y) hits: the front-most jelly whose body is under it, unless a piece standing in front of
// that jelly covers the spot (the sign, a palm, a flamingo...). Bodies: an ellipse fitted to the baked sprite.
function pickTarget(x, y) {
  let best = null, bz = -1e9;
  for (const j of jellies) {
    let d = 1e9, z = 0; const sz = size * j.rel;
    if (j.state === 'walk' && j.alpha > .5) { const dx = (x - j.x) / (sz * .66), dy = (y - (j.y - sz * .44)) / (sz * .64); d = dx * dx + dy * dy; z = j.y; }
    else if ((j.state === 'fly' || j.state === 'down') && !j.sinking && !j.hidden) {
      const [cx, cy] = bodyMid(j), dx = (x - cx) / (sz * .66), dy = (y - cy) / (sz * .55); d = dx * dx + dy * dy; z = j.y; }
    if (d >= 1 || z <= bz) continue;
    if (pieces.some(p => p.z > z && pieceAlpha(p, x, y) > .5)) continue;
    best = j; bz = z;
  }
  return best;
}
// a shot leaves the scope now and lands BULLET_T later (game time, so Jelly Time slows it too). The target is the
// jelly under the crosshair when fired; it is hit at the same spot on its body wherever it has walked meanwhile.
const BULLET_T = .32;
let shots = [], recoilAt = -9;
// a 3-round magazine: a shot every 400 ms, and the last one forces a reload (ready 500 ms after its sound ends)
const MAG = 3, SHOT_GAP = .4, RELOAD_AFTER = .45, READY_PAD = .5;
let readyAt = 0, reloadTimer = 0, rounds = MAG;
const canFire = () => performance.now() / 1000 >= readyAt;
function fire(x, y) {
  ensureAudio(); startAudio();
  const now = performance.now() / 1000;
  if (now < readyAt) { sfxDry(); return; }   // between shots or reloading
  recoilAt = now;
  const shotLen = play('shot');
  if (--rounds > 0) readyAt = now + SHOT_GAP;
  else {
    rounds = MAG;
    readyAt = now + RELOAD_AFTER + (SFX.reload ? SFX.reload.end - SFX.reload.start : .9) + READY_PAD;
    clearTimeout(reloadTimer); reloadTimer = setTimeout(() => play('reload', 0, .9), RELOAD_AFTER * 1000);
  }
  if (!shotLen) noiseHit('lowpass', 900, .22, .09);   // sounds not loaded yet (first click)
  const j = pickTarget(x, y);
  if (!j) { shots.push({ t: 0, x, y }); return; }
  const [cx, cy] = bodyMid(j); shots.push({ t: 0, x, y, j, ox: x - cx, oy: y - cy, st: j.state });
}
function stepShots(dt) {
  for (const s of shots) s.t += dt;
  const due = shots.filter(s => s.t >= BULLET_T); if (!due.length) return;
  shots = shots.filter(s => s.t < BULLET_T);
  for (const s of due) {
    const j = s.j, ok = j && !j.swelling && !j.hidden && !j.sinking && (j.state === 'walk' ? j.alpha > .5 : j.state === 'fly' || j.state === 'down');
    if (!ok) { executeShot(s.x, s.y, null); continue; }
    const [cx, cy] = bodyMid(j); executeShot(cx + s.ox, cy + s.oy, j);
  }
}
function executeShot(x, y, forced) {
  ensureAudio();
  const j = forced === undefined ? pickTarget(x, y) : forced;
  if (!j) { fireVisuals(x, y, .55); shockRings.push({ x, y, r0: size * .04, r1: size * .3, t: 0, life: .15, col: '#e8b878' }); sfxMiss(); streak = 0; return; }
  scope?.hit();
  if (j.state === 'walk') shoot1(j, x, y); else hitKnocked(j, x, y);
}

/* ---------- the window on screen ---------- */
let DPR = 1, CW = 1, CH = 1;
// adaptive quality (DEC-01): the canvas resolution steps down when frames run long and back up with headroom
let quality = 1, emaMs = 16.7, devMs = 0, adaptT = 0, slowS = 0, fastS = 0;
function adapt(ms) {
  if (ms > 100 || document.hidden) return;   // a hidden or stalled tab says nothing about the GPU
  emaMs += (ms - emaMs) * .05; devMs += (Math.abs(ms - emaMs) - devMs) * .05; adaptT += ms;
  if (adaptT < 1000) return; adaptT = 0;
  // a steady 30 fps is a capped display (iOS Low Power Mode, a background pane), not a slow GPU: leave it
  const capped = Math.abs(emaMs - 33.3) < 2 && devMs < 2.5;
  // sticky: step down only after three slow seconds in a row and back up after five fast ones, so the canvas never
  // see-saws between resolutions (each change reallocates it, hitches, and softens everything for a moment)
  slowS = emaMs > 19.5 && !capped ? slowS + 1 : 0; fastS = emaMs < 14.5 ? fastS + 1 : 0;
  if (slowS >= 3 && quality > .67) { quality = Math.max(.67, quality * .9); slowS = 0; }
  else if (fastS >= 5 && quality < 1) { quality = Math.min(1, quality / .9); fastS = 0; }
}
function win() {   // the scene rect the window shows, and screen px per scene unit
  const [vw, vh] = frameSize();
  const v = VIEW(), st = S(), a = v.k * st.entScale, ox = v.x + st.entX * v.k, oy = v.y + st.entY * v.k;
  return { a, ox, oy, x: -ox / a, y: -oy / a, w: vw / a, h: vh / a };
}
const toScene = (cx, cy) => { const w = win(); return [(cx - w.ox) / w.a, (cy - w.oy) / w.a]; };
let groundOut, shadowB, fieldKey = '';
// Syrup fields cover only the splats (and the window), at no less than the pop demo's density (its 96 px jelly
// on a 1 px field), so puddles stay as smooth here as there at any zoom. Sizes are powers of two from 256 texels,
// so the targets are rarely reallocated.
const fields = { ground: null, air: null };
function fieldRect(kind, list, ground, w, dens0) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < list.length; i += STRIDE) {
    const x = list[i], y = ground ? Y0 + (list[i + 1] - Y0) * FS : list[i + 1], r = Math.max(list[i + 4], list[i + 5]);
    if (x - r < x0) x0 = x - r; if (x + r > x1) x1 = x + r; if (y - r < y0) y0 = y - r; if (y + r > y1) y1 = y + r;
  }
  const m = size * .35; x0 = Math.max(x0 - m, w.x); y0 = Math.max(y0 - m, w.y); x1 = Math.min(x1 + m, w.x + w.w); y1 = Math.min(y1 + m, w.y + w.h);
  if (x1 <= x0 || y1 <= y0) return null;
  let dens = Math.max(dens0 * 96 / size, w.a * DPR * .75);
  const limit = liteMode ? 1024 : 2048;
  dens = Math.min(dens, limit / (x1 - x0), limit / (y1 - y0));
  const bucket = n => Math.min(limit, 256 * 2 ** Math.max(0, Math.ceil(Math.log2(n / 256))));   // few sizes: rare reallocation
  const fw = bucket((x1 - x0) * dens), fh = bucket((y1 - y0) * dens);
  let f = fields[kind];
  if (!f || f.F.w !== fw || f.F.h !== fh) { if (f) { freeTarget(f.F); freeTarget(f.C); } f = fields[kind] = { F: target(fw, fh, FLOAT), C: target(fw, fh, false, true) }; }
  const view = { x: x0, y: y0, w: fw / dens, h: fh / dens };
  const clip = [(view.x - w.x) / w.w * 2 - 1, 1 - (view.y + view.h - w.y) / w.h * 2, (view.x + view.w - w.x) / w.w * 2 - 1, 1 - (view.y - w.y) / w.h * 2];
  return { ...f, view, clip, dens };
}
function resize() {
  const [vw, vh] = frameSize();
  const cap = liteMode ? Math.min(1.5, Math.sqrt(850000 / (vw * vh))) : 3;
  DPR = Math.min(cap, devicePixelRatio || 1) * quality;
  const cw = Math.round(vw * DPR), ch = Math.round(vh * DPR);
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = ov.width = cw; canvas.height = ov.height = ch; }
  CW = cw; CH = ch;
  const key = `${cw}x${ch}`;
  if (key === fieldKey) return; fieldKey = key;
  for (const x of [groundOut, shadowB]) freeTarget(x);
  groundOut = target(cw, ch, false); shadowB = target(Math.round(cw / 2), Math.round(ch / 2), false);
}

/* ---------- drawing ---------- */
function drawStamps(fb, list, groundMode, colourFb, view) {
  const n = list.length / STRIDE; if (!n) return;
  if (stData.length < list.length) stData = new Float32Array(list.length * 2);
  stData.set(list);
  gl.useProgram(stamp.p); gl.uniform4f(stamp.u.uView, view.x, view.y, view.w, view.h); gl.uniform3f(stamp.u.uGround, Y0, FS, groundMode ? 1 : 0);
  gl.bindVertexArray(stVao); gl.bindBuffer(gl.ARRAY_BUFFER, stInst); gl.bufferData(gl.ARRAY_BUFFER, stData.subarray(0, list.length), gl.DYNAMIC_DRAW);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb.f); gl.viewport(0, 0, fb.w, fb.h);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(stamp.u.uPass, 0);
  drawInstanced(n);
  if (colourFb) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, colourFb.f); gl.viewport(0, 0, colourFb.w, colourFb.h);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.uniform1f(stamp.u.uPass, 1);
    drawInstanced(n); gl.disable(gl.DEPTH_TEST);
  }
  gl.bindVertexArray(null);
}
let V = null;   // this frame's window
function spr(tex, x, y, w, h, uv, opts = {}) {
  gl.useProgram(sprite.p); gl.uniform4f(sprite.u.uView, V.x, V.y, V.w, V.h);
  gl.uniform4f(sprite.u.uRect, x, y, w, h); gl.uniform4f(sprite.u.uUv, ...uv); gl.uniform1f(sprite.u.uRot, opts.rot ?? 0);
  gl.uniform1f(sprite.u.uMode, opts.rag ? 3 : opts.tint ? 2 : opts.shadow ? 1 : 0);
  gl.uniform3fv(sprite.u.uTint, opts.tint ?? [1, 1, 1]); gl.uniform1f(sprite.u.uRing, opts.ring ? 1 : 0); gl.uniform1f(sprite.u.uAlpha, opts.alpha ?? 1);
  if (tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(sprite.u.uTex, 0); }
  drawQuad();
}
function drawPiece(p, mode = 0, clip = null, z = p.z) {
  gl.useProgram(piece.p); gl.uniform4f(piece.u.uView, V.x, V.y, V.w, V.h);
  gl.uniform1f(piece.u.uDepth, depthOf(z));
  const foliage = FOLIAGE(p.it.id), holes = foliage && mode === 0 ? holesFor(p) : [];
  gl.uniform1i(piece.u.uNH, holes.length / 4); if (holes.length) gl.uniform4fv(piece.u.uHoles, new Float32Array([...holes, ...Array(32 - holes.length).fill(0)]));
  // solid pieces (posts, poles, the sign, flamingos) record their depth, so a jelly hidden behind them can show through in grey
  gl.depthMask(mode === 0 && !foliage && z > -1e8);
  gl.uniform4f(piece.u.uRect, p.left + p.w / 2, p.it.y, p.w, p.h);   // centre x, ground y; the quad rises from it
  // the ground point is at bx, not the middle: shift so the image's left edge lands at p.left
  gl.uniform3f(piece.u.uRustle, Math.sin(T * 38) * .055 * p.rustle, Math.sin(T * 34) * .06 * p.squash, 0);
  gl.uniform1f(piece.u.uFlip, p.it.flip ? 1 : 0); gl.uniform1f(piece.u.uMode, mode); gl.uniform4fv(piece.u.uClip, clip ?? [0, 0, 1, 1]);
  bindTex(piece, [[clip && p === pierP && pierRailTex ? pierRailTex : pieceTex[p.it.id].t, 'uTex'], [mode === 2 ? shadowB.t : groundOut.t, 'uLayer']]);
  if (mode === 2) {
    const st = S(); gl.uniform1f(piece.u.uShOp, st.shOpacity);
    gl.uniform3f(piece.u.uShTint, ...[0, 1, 2].map(i => parseInt(SH_HEX.slice(1 + i * 2, 3 + i * 2), 16) / 255));
    gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE);
  }
  drawQuad();
  if (mode === 2) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
}
const eyeTex = canvasTex(112, 112, (c, w) => {
  const g = c.createRadialGradient(w * .38, w * .34, w * .04, w * .5, w * .5, w * .47);
  g.addColorStop(0, '#ffffff'); g.addColorStop(.72, '#f5eff0'); g.addColorStop(1, '#cbbec6');
  c.fillStyle = g; c.beginPath(); c.arc(w / 2, w / 2, w * .46, 0, 7); c.fill();
  c.fillStyle = '#1e1428'; c.beginPath(); c.arc(w * .54, w * .52, w * .21, 0, 7); c.fill();
  c.fillStyle = '#ffffff'; c.beginPath(); c.arc(w * .46, w * .42, w * .075, 0, 7); c.fill();
  c.fillStyle = 'rgba(255,255,255,.65)'; c.beginPath(); c.arc(w * .61, w * .59, w * .032, 0, 7); c.fill();
});
const leafTex = canvasTex(64, 64, (c, w, h) => {
  const g = c.createLinearGradient(8, 8, w - 8, h - 8); g.addColorStop(0, '#a9ef6e'); g.addColorStop(.55, '#52b846'); g.addColorStop(1, '#2b7d38');
  c.fillStyle = g; c.beginPath(); c.moveTo(w * .12, h * .5); c.quadraticCurveTo(w * .5, h * .08, w * .88, h * .5); c.quadraticCurveTo(w * .5, h * .92, w * .12, h * .5); c.fill();
});

// one walking jelly's instance: position, its facing and walk frame (chosen once, never blended), and the live bob,
// sway and walk squash (jelly-rig.js 'walking', applied per frame)
function writeInstance(o, j) {
  const pairReview = reviewState.active && reviewState.mode === 'pair';
  const sz = size * j.rel, k = sz / M.jellyPx;
  const g = pairReview ? (reviewState.pose === 'walk' ? 1 : 0) : (j.stepK ?? 0);
  const s = j.cycle * Math.PI * 2, p = ((s / Math.PI) % 1 + 1) % 1;
  const breath = Math.sin(T * 2.8 + j.ph) * (1 - g);
  const q = g * (.055 * Math.cos(2 * Math.PI * p) + .03 * Math.cos(4 * Math.PI * p - .7) + .012 * Math.cos(6 * Math.PI * p - 1.4)) * 2;
  let bob = Math.abs(Math.sin(s)) * .14 * g * j.bobK, lean = (Math.sin(s) * .07 + Math.sin(2 * s - .9) * .02) * g;
  const qq = q * j.squashK;
  let sx = (1 + qq * .7) * (1 + breath * .022), sy = (1 - qq) * (1 - breath * .028);
  if (pairReview && !reviewState.jiggle) { sx = 1; sy = 1; bob = 0; lean = 0; }
  // the facing it shows: the nearest baked one, held until the heading is well past the halfway mark
  let fac = shownHeading(j) / (Math.PI * 2) * DIRS; fac = ((fac % DIRS) + DIRS) % DIRS;
  let d = fac - (j.facSel ?? fac); d -= Math.round(d / DIRS) * DIRS;
  if (j.facSel == null || Math.abs(d) > .62) j.facSel = (Math.round(fac) % DIRS + DIRS) % DIRS;
  if (pairReview) j.facSel = reviewState.facing;
  let blink = ((T + j.ph * .7) % 3.7) < .12 ? .1 : 1;
  if (pairReview) {
    if (reviewState.blinkMode === 'open') blink = 1;
    else if (reviewState.blinkMode === 'closed') blink = .1;
  }
  const walkingFlag = pairReview ? (reviewState.pose === 'walk' ? 1 : 0) : (j.walking ? 1 : 0);
  const hw = j.headwear && GI[j.headwear] != null ? GI[j.headwear] : -1;
  const ew = j.eyewear && GI[j.eyewear] != null ? GI[j.eyewear] : -1;
  const fc = j.face && GI[j.face] != null ? GI[j.face] : -1;
  const rh = j.rightHand && GI[j.rightHand] != null ? GI[j.rightHand] : -1;
  const packedHE = (hw + 1) + (ew + 1) * 256;
  const eyeRup = Math.min(1, blink) + 2 * Math.round(rupAmount(j) * 100);
  instData.set([j.x, j.y, k * (1 + (j.swell ?? 0)), j.alpha, j.facSel, j.cycle * F, sx, sy, -lean * Math.cos(j.h), bob * M.ppu * k * K, eyeRup, j.row,
    packedHE, rh, walkingFlag, fc], o * INST);
}
// a shot jelly: one recorded frame of its clip, centred on the body's centroid
function drawHit(j, xray = false) {
  const c = j.play.clip, fr = c.frames[j.fi], [x, y, w, h, px, py] = fr.r, [ex, ey, ew, eh, epx, epy] = fr.e ?? [0, 0, 1, 1, 0, 0];
  const k = U() * j.rel / HM.ppu * (j.play.scale ?? 1), cx = j.x, cy = j.y - (j.lift ?? 0) * K;
  gl.useProgram(hitProg.p); const u = hitProg.u;
  gl.uniform4f(u.uView, V.x, V.y, V.w, V.h);
  gl.uniform4f(u.uRect, w, h, px, py); gl.uniform4f(u.uPos, cx, cy, k * (1 + (j.swell ?? 0)), j.play.mirror ? -1 : 1);
  gl.uniform4f(u.uCell, x, y, px, py); gl.uniform4f(u.uEye, ex, ey, ew, eh); gl.uniform4f(u.uEyeP, epx, epy, 0, 0);
  gl.uniform2f(u.uSize, ...hitA.dimensions); gl.uniform2f(u.uESize, ...hitEyes.dimensions); gl.uniform1f(u.uES, HM.eyeScale ?? 1);
  // the settle wobble: kicked on landing and by each twitch, ringing out over about three seconds
  const wt = T - (j.wobAt ?? -99), wa = (j.wobA ?? 0) * Math.exp(-wt / 1.1);
  gl.uniform2f(u.uWob, wa * Math.sin(wt * 2 * Math.PI * 2.4 + (j.ph ?? 0)) * .9, wa * Math.sin(wt * 2 * Math.PI * 3.3) * .8);
  gl.uniform1i(u.uRow, j.row); gl.uniform1f(u.uAlpha, j.alpha); gl.uniform1f(u.uRup, rupAmount(j));
  gl.uniform1f(u.uDepth, depthOf(j.inBush ? j.inBush.p.z - .5 : j.y)); gl.uniform1f(u.uMirror, j.play.mirror ? -1 : 1); gl.uniform1i(u.uXray, xray ? 1 : 0); setLights(hitProg);
  bindTex(hitProg, [[hitA.tex, 'uA'], [hitB.tex, 'uB'], [hitC.tex, 'uC'], [hitEyes.tex, 'uE'], [texPal, 'uPal']]);
  drawQuad();
}
function useJelly(mode) {   // 0 colour, 1 drop shadow, 2 grey silhouette where hidden
  const st = S();
  gl.useProgram(jellyProg.p); const u = jellyProg.u;
  gl.uniform4f(u.uView, V.x, V.y, V.w, V.h); gl.uniform1i(u.uShadow, +mode); setLights(jellyProg);
  gl.uniform2f(u.uBodySize, ...bodyA.dimensions); gl.uniform2f(u.uAccSize, ...accessories.dimensions);
  const a = st.shAngle * Math.PI / 180;
  // the glossy dome meets the ground on a narrower base than the old cel body, so its drop shadow is raised to tuck
  // under it (owner feedback 2026-12-03: "way too low under the jellies")
  gl.uniform2f(u.uShOff, -Math.cos(a) * st.shDistance, Math.sin(a) * st.shDistance - (GLOSSY ? SHADOW_RAISE : 0));
  gl.uniform1f(u.uShBlur, Math.max(.5, st.shSize + st.shSpread * .5)); gl.uniform1f(u.uShHard, st.shHard);
  const Hj = M.jellyPx * 1.1, on = st.shTrim > 0;
  gl.uniform4f(u.uShTrim, Hj * st.shTrim / 100, Hj * (1 - st.shTrim / 100) * st.shFade / 100, on ? 1 : 0, Hj);
  const pairCandidateRow = reviewState.active && reviewState.mode === 'pair' && jellies[1] ? jellies[1].row : -1;
  const uploadTune = (loc, tune) => {
    const { dx, dy, scale } = tune;
    if (pairCandidateRow >= 0 && (dx !== 0 || dy !== 0 || scale !== 1)) {
      gl.uniform4f(loc, dx, dy, scale, pairCandidateRow);
    } else {
      gl.uniform4f(loc, 0, 0, 1, -1);
    }
  };
  uploadTune(u.uAccTune, reviewState.accTune);
  uploadTune(u.uEyeTune, reviewState.eyeTune);
  bindTex(jellyProg, [[texCells, 'uCells'], [texAccC, 'uAccC'], [texSock, 'uSock'], [texAux, 'uAux'], [bodyA.tex, 'uBodyA'], [bodyB.tex, 'uBodyB'], [accessories.tex, 'uAcc'], [texPal, 'uPal'], [hlTex, 'uHl']]);
}

function frame(dt) {
  T += dt;
  frameDrawCalls = 0;
  resize(); buildShadows();
  const w = win(); V = w;
  // only draw what's on screen of the scene (and a margin): the window is the whole canvas
  const st = S();
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
  gl.depthMask(true); gl.colorMask(true, true, true, true); gl.bindVertexArray(null);

  // syrup stamps
  for (const p of pending) if (p.at <= 0) {
    const g = Math.min(1, -p.at / p.grow + .28);
    ellipseStamp(stampsFor(p.seq), p.x, p.y, p.ux, p.uy, p.a * g, p.b * g, p.col, p.w * dt / p.grow * 1.3, p.seq);
    if (-p.at > p.grow) p.done = true;
  }
  pending = pending.filter(p => !p.done);
  const G = [];
  for (const [seq, p] of pops) {
    const f = popFade(p); p.f = f;
    if (f <= 0 && T - p.born > p.life) { pops.delete(seq); bits = bits.filter(b => b.seq !== seq); continue; }
    const s = p.st; for (let i = 0; i < s.length; i += STRIDE) { for (let k = 0; k < STRIDE; k++) G.push(s[i + k]); G[G.length - STRIDE + 9] *= f; }
  }
  const hasGround = G.length > 0, A = [];
  for (const d of drops) {
    const sx = d.x, sy = toScreenY(d.y) - d.z * K, vx = d.vx, vy = d.vy * FS - d.vz * K, sp = Math.hypot(vx, vy), r = d.r * KR, el = 1 + Math.min(.65, sp / (1600 * SZ()));
    ellipseStamp(A, sx, sy, sp > 1 ? vx / sp : 1, sp > 1 ? vy / sp : 0, r * el, r / Math.sqrt(el), d.col, 1, d.seq, toScreenY(d.y));
  }
  const gf = hasGround ? fieldRect('ground', G, true, w, 1) : null, af = A.length ? fieldRect('air', A, false, w, .85) : null;
  if (gf) { clearTarget(gf.F); clearTarget(gf.C, true); drawStamps(gf.F, G, true, gf.C, gf.view); }
  if (af) { clearTarget(af.F); clearTarget(af.C, true); drawStamps(af.F, A, false, af.C, af.view); }

  const pairReview = reviewState.active && reviewState.mode === 'pair';
  const neutralBackdrop = pairReview && (reviewState.backdrop === 'neutral-light' || reviewState.backdrop === 'neutral-dark');
  const drawShadows = !pairReview || reviewState.shadows;

  // shadow buffer: pieces, walking jellies, ragdolls, gobs, eyes
  clearTarget(shadowB); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const sa = st.shAngle * Math.PI / 180, offX = -Math.cos(sa) * st.shDistance, offY = Math.sin(sa) * st.shDistance;
  const walkers = jellies.filter(j => j.state === 'walk' && j.alpha > .01), hit = [...jellies.filter(j => (j.state === 'fly' || j.state === 'down') && j.alpha > .01), ...debugHits];
  if (drawShadows) {
    if (!neutralBackdrop) {
      gl.useProgram(pshadow.p); gl.uniform4f(pshadow.u.uView, w.x, w.y, w.w, w.h); gl.uniform1f(pshadow.u.uHard, st.shHard);
      for (const p of pieces) {
        if (!p.shadow) continue; const pad = p.shadow.pad, th = p.h + pad * 2;
        gl.uniform4f(pshadow.u.uRect, p.left - pad, p.top - pad, p.w + pad * 2, th); gl.uniform2f(pshadow.u.uOff, offX, offY); gl.uniform1f(pshadow.u.uFlip, p.it.flip ? 1 : 0);
        const on = st.shTrim > 0, line = pad * (on ? 1 : 0) + p.h * st.shTrim / 100, ramp = p.h * (1 - st.shTrim / 100) * st.shFade / 100 * (on ? 1 : 0);
        gl.uniform4f(pshadow.u.uTrim, line / th, ramp / th, on ? 1 : 0, 0);
        bindTex(pshadow, [[p.shadow.a.t, 'uTex']]); drawQuad();
      }
    }
    walkers.forEach((j, i) => writeInstance(i, j));
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, walkers.length * INST));
    if (walkers.length) { useJelly(1); pointInstances(0); drawInstanced(walkers.length); }
    for (const j of hit) { const sz = size * j.rel; spr(null, j.x + offX, j.y + offY, sz * 1.3, sz * .5, [0, 0, 1, 1], { shadow: true, alpha: .9 * j.alpha / (1 + (j.lift ?? 0) / (sz * .9)) }); }
    for (const d of debris) { const r = size * .22; spr(null, d.x + offX, toScreenY(d.gy) + offY, r * 2, r * 2 * FS, [0, 0, 1, 1], { shadow: true, alpha: .7 / (1 + d.hz / (60 * SZ())) }); }
    for (const d of drops) { const sr = d.r * KR * (1 + d.z / (150 * SZ())); spr(null, d.x, toScreenY(d.y), sr * 2, sr * 2 * FS, [0, 0, 1, 1], { shadow: true, alpha: .5 / (1 + d.z / (110 * SZ())) }); }
    for (const b of bits) { const f = pops.get(b.seq)?.f ?? 1; spr(null, b.x, toScreenY(b.y) + 2 * SZ(), b.w * 1.1, b.w * 1.1 * FS, [0, 0, 1, 1], { shadow: true, alpha: f * .6 / (1 + b.z / (80 * SZ())) }); }
  }

  // ---- the canvas ----
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, CW, CH); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.depthMask(false); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS);
  gatherLights();
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  // syrup on the ground, kept in groundOut so the pier can show it too
  if (gf) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, groundOut.f); gl.viewport(0, 0, CW, CH); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND);
    gl.useProgram(ground.p); gl.uniform2f(ground.u.uTexel, 1 / gf.F.w, 1 / gf.F.h); gl.uniform4f(ground.u.uClip, ...gf.clip);
    gl.uniform1f(ground.u.uBump, 2.2); gl.uniform1f(ground.u.uMix, MIX); gl.uniform1f(ground.u.uFS, FS);
    gl.uniform1f(ground.u.uK, size * gf.dens / 96); gl.uniform4f(ground.u.uView, gf.view.x, gf.view.y, gf.view.w, gf.view.h);
    const glow = new Float32Array(32); let gi = 0;
    for (const p of pops.values()) { if (p.kind || gi >= 8) continue; glow.set([p.x, toScreenY(p.gy) + p.sz * .22, p.sz * .64, clamp(p.f ?? 1, 0, 1)], gi * 4); gi++; }
    gl.uniform4fv(ground.u.uGlows, glow);
    bindTex(ground, [[gf.F.t, 'uGround'], [gf.C.t, 'uCol']]); drawQuad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, CW, CH); gl.enable(gl.BLEND);
    gl.useProgram(blit.p); bindTex(blit, [[groundOut.t, 'uTex']]); drawQuad();
  }
  // ground shadows fall on the splats as on the sand (drawn over the ground syrup)
  if (drawShadows) {
    const tint = [0, 1, 2].map(i => SAND[i] * parseInt(SH_HEX.slice(1 + i * 2, 3 + i * 2), 16) / 255);
    gl.useProgram(shadowComp.p); gl.uniform3fv(shadowComp.u.uCol, tint); gl.uniform1f(shadowComp.u.uOp, st.shOpacity);
    bindTex(shadowComp, [[shadowB.t, 'uTex']]); drawQuad();
  }
  for (const r of ripples) if (r.t > 0) { const u = r.t / r.life, rr = r.r * (.35 + u); spr(null, r.x, toScreenY(r.gy), rr * 2, rr * 2 * FS, [0, 0, 1, 1], { tint: [.92, .99, 1], ring: true, alpha: .62 * (1 - u) }); }
  // depth-sorted: set pieces, jellies (instanced runs: walking, flying and knocked down alike), popped eyes, hats
  const order = [];
  if (!neutralBackdrop) for (const [z, p, clip] of (PIECE_DRAWS ??= drawList())) order.push([z, 0, { p, clip }]);
  walkers.forEach((j, i) => order.push([j.y, 1, i]));
  for (const j of hit) order.push([j.inBush ? j.inBush.p.z - .5 : j.y, 5, j]);
  for (const b of bits) order.push([toScreenY(b.y) + 1, 3, b]);
  for (const d of debris) order.push([toScreenY(d.gy) + .5, 4, d]);
  order.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  // instances must sit in draw order: rewrite them sorted, then draw each run of consecutive jellies at once
  let ji = 0; const runs = [];
  for (const o of order) if (o[1] === 1) { o[3] = ji; writeInstance(ji++, walkers[o[2]]); }
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, ji * INST));
  for (let i = 0; i < order.length; i++) {
    const [, kind, ref] = order[i];
    if (kind === 0) { drawPiece(ref.p, 0, ref.clip, order[i][0]); if (ref.p === pierP && !ref.clip) { if (gf) drawPiece(ref.p, 1); drawPiece(ref.p, 2); } }
    else if (kind === 1) { let n = 1; while (i + n < order.length && order[i + n][1] === 1) n++; useJelly(0); pointInstances(order[i][3]); drawInstanced(n); i += n - 1; }
    else if (kind === 3) spr(eyeTex, ref.x, toScreenY(ref.y) - ref.z * K - ref.h * .42, ref.w, ref.h, [0, 0, 1, 1], { rot: ref.rot, alpha: pops.get(ref.seq)?.f ?? 1 });
    else if (kind === 4) drawDebris(ref);
    else if (kind === 5) drawHit(ref);
  }
  for (const lf of leaves) spr(leafTex, lf.x, lf.y, lf.s, lf.s * .65, [0, 0, 1, 1], { rot: lf.rot, alpha: 1 - lf.t / lf.life });
  for (const sd of splashDrops) spr(null, sd.x, sd.y, sd.r * 2, sd.r * 2, [0, 0, 1, 1], { tint: [.88, .98, 1], alpha: (1 - sd.t / sd.life) * .85 });
  // airborne syrup over everything
  // airborne syrup, sorted against the solid pieces by each drop's own ground depth
  if (af) {
    gl.depthFunc(gl.LESS);
    gl.useProgram(air.p); gl.uniform2f(air.u.uTexel, 1 / af.F.w, 1 / af.F.h); gl.uniform1f(air.u.uBump, 2.2); gl.uniform1f(air.u.uMix, MIX);
    gl.uniform4f(air.u.uClip, ...af.clip); gl.uniform1f(air.u.uK, size * af.dens / 96); bindTex(air, [[af.F.t, 'uAir'], [af.C.t, 'uCol']]); drawQuad();
    gl.depthFunc(gl.ALWAYS);
  }
  // jellies hidden behind solid pieces: grey silhouettes, only where something nearer covers them
  // (only in target sense mode: a feature to come; T toggles it for now)
  gl.depthFunc(gl.GREATER);
  if (sensing && ji) { useJelly(2); pointInstances(0); drawInstanced(ji); }
  if (sensing) for (const j of hit) if (!j.inBush) drawHit(j, true);
  gl.disable(gl.DEPTH_TEST);
  // night, dusk and light pools
  if (st.lightDark > 0 || st.lightDusk > 0 || LT.n > 0) {
    gl.useProgram(night.p); gl.uniform4f(night.u.uView, w.x, w.y, w.w, w.h); gl.uniform1f(night.u.uDark, st.lightDark); gl.uniform1f(night.u.uDusk, st.lightDusk);
    setLights(night); drawQuad();
  }
  if (st.atmSun > 0 || st.atmRays > 0 || st.atmShade > 0 || st.atmCloud > 0 || st.atmGrain > 0) {
    const u = atmos.u, lite = document.body.hasAttribute('data-lite');
    gl.useProgram(atmos.p); gl.uniform4f(u.uView, w.x, w.y, w.w, w.h); gl.uniform2f(u.uRes, CW, CH);
    gl.uniform1f(u.uT, performance.now() / 1000); gl.uniform1f(u.uSun, st.atmSun); gl.uniform1f(u.uRays, st.atmRays);
    gl.uniform1f(u.uShade, st.atmShade); gl.uniform1f(u.uCloud, lite ? 0 : st.atmCloud); gl.uniform1f(u.uGrain, lite ? 0 : st.atmGrain * .07);
    drawQuad();
  }
  lastDrawCalls = frameDrawCalls;
  drawOverlay(w);
}
let SH_HEX = '#ac7042';
// a knocked-off hat or prop: its baked cell for the facing it flew off at, spinning
function drawDebris(d) {
  const [x, y, w, h, px, py] = M.acc.groups[d.g].cells[d.f], k = size * (d.owner?.rel ?? 1) / M.jellyPx / AS;
  const cx = d.x + (w / 2 - px) * k, cy = toScreenY(d.gy) - d.hz * K + (h / 2 - py) * k;
  const a = (reviewState.active && reviewState.mode === 'pair') ? 1 : (d.owner.state === 'walk' ? Math.max(0, 1 - d.owner.alpha) : 1);
  spr(accessories.tex, cx, cy, w * k, h * k, [x / M.acc.w, y / M.acc.h, w / M.acc.w, h / M.acc.h], { rot: d.rot, alpha: a });
}

/* ---------- simulation ---------- */
function step(dt, rawDt) {
  for (const x of tracers) x.t += rawDt; tracers = tracers.filter(x => x.t < x.life);
  for (const f of flashes) f.t += rawDt; flashes = flashes.filter(f => f.t < f.life);
  for (const x of shockRings) x.t += rawDt; shockRings = shockRings.filter(x => x.t < x.life);
  for (const c of callouts) { c.t += rawDt; c.y -= size * .25 * rawDt; } callouts = callouts.filter(c => c.t < c.life);
  for (let i = pendingBursts.length - 1; i >= 0; i--) {
    const b = pendingBursts[i]; b.t += rawDt;
    b.j.swell = b.dur > 0 ? Math.min(.2, b.t / b.dur * .2) : 0;
    if (b.t >= b.dur) { pendingBursts.splice(i, 1); popKnocked(b.j, b.x, b.y); }
  }
  for (const j of jellies) if (j.rup) stepRupture(j, rawDt);
  stepShots(dt);
  if (hitStop > 0) { hitStop = Math.max(0, hitStop - rawDt); return; }
  if (reviewState.active && reviewState.mode === 'pair') {
    stepPairReview(dt);
    stepDebris(dt);
    for (const r of ripples) r.t += dt; ripples = ripples.filter(r => r.t < r.life);
    return;
  }
  pathBudget = 1;
  for (const j of jellies) {
    if (j.state === 'walk' && j.swelling) j.v = 0;
    else if (j.state === 'walk') { walk(j, dt); j.alpha = Math.min(1, j.alpha + dt * 2.5); }
    else if (j.state === 'fly' || j.state === 'down') knocked(j, dt);
    if (j.respawnAt && T > j.respawnAt) place(j);
  }
  separate();
  stepDebris(dt);
  for (const r of ripples) r.t += dt; ripples = ripples.filter(r => r.t < r.life);
  for (const p of pieces) if (FOLIAGE(p.it.id)) { p.rustle *= Math.exp(-dt * 4.2); p.squash *= Math.exp(-dt * 8); }
  // grass sways as jellies brush through it
  for (const p of pieces) if (/^grass/.test(p.it.id)) for (const j of jellies) {
    if (j.state !== 'walk' || j.v < 4) continue;
    if (Math.abs(j.x - p.it.x) < p.w * .45 && Math.abs(j.y - p.it.y) < size * .5) p.rustle = Math.max(p.rustle, .45);
  }
  for (const p of pending) p.at -= dt;
  const g = GRAV * SZ();
  for (const d of drops) {
    const drag = d.nd ? 1 : Math.exp(-(d.r < 3.5 * SZ() ? 1.4 : .45) * dt); d.vx *= drag; d.vy *= drag; d.vz -= g * dt;
    d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
    if (d.z <= 0) { d.z = 0; land(d); d.dead = true; }
  }
  drops = drops.filter(d => !d.dead && d.x > -W0 && d.x < W0 * 2 && d.y > -H0 * 2 && d.y < H0 * 4);
  for (const b of bits) {
    if (b.rest) continue;
    b.vz -= g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rot += b.vr * dt;
    if (b.z <= 0 && inSea(b.x, toScreenY(b.y))) { b.dead = true; continue; }
    if (b.z <= 0) { b.z = 0; b.vz = -b.vz * .42; b.vx *= .58; b.vy *= .58; b.vr *= .5; if (b.vz < 42 * SZ()) { b.vz = 0; b.rest = 1; b.rot = 0; } }
  }
  bits = bits.filter(b => !b.dead);
  for (const lf of leaves) { lf.t += dt; lf.vy += 420 * SZ() * dt; lf.vx *= Math.exp(-2.2 * dt); lf.x += lf.vx * dt; lf.y += lf.vy * dt; lf.rot += lf.vr * dt; }
  leaves = leaves.filter(lf => lf.t < lf.life);
  for (const sd of splashDrops) { sd.t += dt; sd.vy += 920 * SZ() * dt; sd.x += sd.vx * dt; sd.y += sd.vy * dt; }
  splashDrops = splashDrops.filter(sd => sd.t < sd.life);
}

/* ---------- overlay: reticle, bank-shot arc, tracers, tags, callouts (screen px) ---------- */
let aimX = 0, aimY = 0, pointerInside = false;
const scope = playMode ? createScope(frameEl, window.ISLAND_CAMERA, (x, y) => fire(...toScene(x, y))) : null;
const hintEl = Object.assign(document.createElement('div'), { id: 'aimHint' });
const hudEl = Object.assign(document.createElement('div'), { id: 'playHud' });
const perfEl = Object.assign(document.createElement('div'), { id: 'perfOverlay' });
let perfVisible = new URLSearchParams(location.search).has('perf');
perfEl.hidden = !perfVisible;
hudEl.innerHTML = `<div class="pts">0</div><div class="sub">Contract score${playMode ? '' : ' · <span class="fps"></span>'}</div><button id="playReset">Reset jellies</button> <button id="playSlow">Jelly Time</button> <button id="playSense" title="T">Target sense</button> <button id="playMusic" class="on" title="M">Music</button>`;
document.body.append(hintEl, hudEl, perfEl);
const style = document.createElement('style');
style.textContent = `#frame { cursor: none; } #frame.dragging { cursor: grabbing; }
  #aimHint { position: fixed; left: 50%; top: 12px; transform: translateX(-50%); padding: 6px 15px; border-radius: 999px; font: 850 12.5px ui-rounded, system-ui, sans-serif; color: #fff; box-shadow: 0 4px 14px rgba(30,12,20,.24); pointer-events: none; opacity: 0; white-space: nowrap; z-index: 9; }
  #aimHint.show { opacity: .96; }
  #playHud { position: fixed; left: 12px; top: 12px; z-index: 9; background: rgba(255,251,244,.92); color: #3a2547; padding: 8px 12px; border-radius: 14px; font: 800 12px ui-rounded, system-ui, sans-serif; box-shadow: 0 4px 14px rgba(60,30,20,.14); }
  #playHud .pts { font-size: 20px; font-weight: 900; } #playHud .sub { font-size: 10.5px; color: #8a6a58; text-transform: uppercase; letter-spacing: .4px; margin-bottom: 6px; }
  #playHud button { font: inherit; border: 0; border-radius: 10px; padding: 4px 9px; background: #fff8ee; color: #6e4f40; box-shadow: 0 2px 6px rgba(60,30,20,.18); cursor: pointer; }
  #playHud button.on { background: #26ba9e; color: #fff; }
  #perfOverlay { position: fixed; top: max(12px, env(safe-area-inset-top)); right: max(12px, env(safe-area-inset-right)); z-index: 30; pointer-events: none; background: rgba(12,20,30,.78); color: #eef6ff; padding: 6px 10px; border-radius: 10px; border: 1px solid rgba(255,255,255,.14); font: 650 11px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; letter-spacing: .01em; box-shadow: 0 4px 14px rgba(0,0,0,.24); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); max-width: calc(100vw - 24px); white-space: pre; }
  #perfOverlay[hidden] { display: none; }
  @media (max-width: 640px) { #perfOverlay { white-space: pre-line; } }`;
document.head.append(style);
function hud() { hudEl.querySelector('.pts').textContent = score.toLocaleString(); }
function pill(x, y, text, bg, a = 1, sub = '') {
  oc.save(); oc.globalAlpha = a; oc.font = '800 12px ui-rounded, system-ui, sans-serif';
  const tw = oc.measureText(text).width + (sub ? oc.measureText('  ' + sub).width : 0) + 18;
  oc.fillStyle = bg; oc.shadowColor = 'rgba(30,12,20,.22)'; oc.shadowBlur = 8; oc.shadowOffsetY = 2;
  oc.beginPath(); oc.roundRect(x - tw / 2, y - 12, tw, 24, 12); oc.fill();
  oc.shadowColor = 'transparent'; oc.fillStyle = '#fff'; oc.textAlign = 'center'; oc.textBaseline = 'middle';
  oc.fillText(sub ? `${text}  ${sub}` : text, x, y + .5); oc.restore();
}
let lastHint = '';
function drawOverlay(w) {
  const [vw, vh] = frameSize();
  const X = x => w.ox + x * w.a, Y = y => w.oy + y * w.a, A = w.a;
  oc.setTransform(DPR, 0, 0, DPR, 0, 0); oc.clearRect(0, 0, vw, vh);
  const [ax, ay] = [aimX, aimY], [sx, sy] = toScene(ax, ay);
  if (slow || breathHold) {
    const g = oc.createRadialGradient(ax, ay, Math.min(vw, vh) * .18, ax, ay, Math.max(vw, vh) * .75);
    g.addColorStop(0, 'rgba(20, 40, 55, 0)'); g.addColorStop(1, 'rgba(22, 16, 36, .22)'); oc.fillStyle = g; oc.fillRect(0, 0, vw, vh);
  }
  for (const tr of tracers) {
    const a = 1 - tr.t / tr.life, g = oc.createLinearGradient(X(tr.x0), Y(tr.y0), X(tr.x1), Y(tr.y1));
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,252,235,${(a * .85).toFixed(3)})`);
    oc.strokeStyle = g; oc.lineWidth = 3 * a + 1; oc.beginPath(); oc.moveTo(X(tr.x0), Y(tr.y0)); oc.lineTo(X(tr.x1), Y(tr.y1)); oc.stroke();
  }
  for (const r of shockRings) {
    const u = r.t / r.life, rr = (r.r0 + (r.r1 - r.r0) * (1 - (1 - u) ** 2.4)) * A;
    oc.save(); oc.globalAlpha = (1 - u) * .75; oc.strokeStyle = r.col; oc.lineWidth = 3.2 * (1 - u) + .8; oc.beginPath(); oc.arc(X(r.x), Y(r.y), rr, 0, Math.PI * 2); oc.stroke(); oc.restore();
  }
  // no score callouts over the play: the score counts in the corner card only

  if (window.__nav) { oc.fillStyle = 'rgba(0, 255, 120, .28)'; const c = CELL * A; for (const i of freeList) { const [x, y] = cellXY(i); oc.fillRect(X(x) - c / 2, Y(y) - c / 2, c, c); } }
  if (scope) {
    scope.draw(oc, performance.now() / 1000);
    return;
  }
  if (reviewState.active && reviewState.mode === 'pair') {
    if (lastHint) { lastHint = ''; hintEl.classList.remove('show'); }
    return;
  }
  if (!pointerInside) { if (lastHint) { lastHint = ''; hintEl.classList.remove('show'); } return; }
  // no aim guide: what a shot will do is for the player to discover (the game is played through a scope)
  const ring = 'rgba(58, 37, 71, .72)', hint = null, hintCol = '#3a2547', ready = canFire() || rounds < MAG;   // faded only while reloading
  const r = 21, gap = 8;
  // recoil: the scope kicks up and back on firing, then settles (about 250 ms)
  const recoilT = performance.now() / 1000 - recoilAt;
  const rk = recoilT < .045 ? recoilT / .045 : Math.exp(-(recoilT - .045) * 16) * Math.cos((recoilT - .045) * 22);
  oc.save(); oc.globalAlpha = ready ? 1 : .4; oc.translate(ax + rk * 3, ay - rk * 16); oc.rotate(rk * .07); oc.scale(1 + rk * .12, 1 + rk * .12);
  oc.strokeStyle = 'rgba(255,255,255,.85)'; oc.lineWidth = 4; oc.beginPath(); oc.arc(0, 0, r, 0, Math.PI * 2); oc.stroke();
  oc.strokeStyle = ring; oc.lineWidth = 2.2; oc.beginPath(); oc.arc(0, 0, r, 0, Math.PI * 2); oc.stroke();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    oc.strokeStyle = 'rgba(255,255,255,.9)'; oc.lineWidth = 3.6; oc.beginPath(); oc.moveTo(dx * gap, dy * gap); oc.lineTo(dx * (r + 6), dy * (r + 6)); oc.stroke();
    oc.strokeStyle = ring; oc.lineWidth = 1.8; oc.beginPath(); oc.moveTo(dx * gap, dy * gap); oc.lineTo(dx * (r + 6), dy * (r + 6)); oc.stroke();
  }
  oc.fillStyle = ring; oc.beginPath(); oc.arc(0, 0, 2.3, 0, Math.PI * 2); oc.fill(); oc.restore();
  const hk = hint ? `${hint}|${hintCol}` : '';
  if (hk !== lastHint) { lastHint = hk; if (hint) { hintEl.textContent = hint; hintEl.style.background = hintCol; hintEl.classList.add('show'); } else hintEl.classList.remove('show'); }
}

/* ---------- direct aim in the terrain editor ---------- */
if (!scope) {
  const inPanel = e => e.target.closest?.('#panel, #playHud, #reviewPanel');
  const frameXY = e => { const r = frameEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  let down = null;
  addEventListener('pointermove', e => {
    const [fx, fy] = frameXY(e), [vw, vh] = frameSize();
    aimX = fx; aimY = fy;
    pointerInside = !inPanel(e) && fx >= 0 && fy >= 0 && fx <= vw && fy <= vh && (e.target === frameEl || frameEl.contains(e.target));
    if (!sfxLoading) { AC ??= new (window.AudioContext || window.webkitAudioContext)(); loadSfx(); } }, true);   // decode early; plays once a click resumes it
  addEventListener('pointerdown', e => {
    if ((reviewState.active && reviewState.mode === 'pair') || inPanel(e) || e.button !== 0) return;
    const [fx, fy] = frameXY(e);
    aimX = fx; aimY = fy;
    const [x, y] = toScene(fx, fy);
    if (pickTarget(x, y)) { e.stopImmediatePropagation(); e.preventDefault(); fire(x, y); return; }
    down = [fx, fy];
  }, true);
  addEventListener('pointerup', e => {
    if (!down) return;
    const [fx, fy] = frameXY(e);
    const moved = Math.hypot(fx - down[0], fy - down[1]); down = null;
    if (reviewState.active && reviewState.mode === 'pair') return;
    if (moved < 4 && !inPanel(e)) { const [x, y] = toScene(fx, fy); fire(x, y); }
  }, true);
  document.addEventListener('mouseleave', () => { pointerInside = false; });
  addEventListener('keydown', e => { if (e.key === 'Shift') breathHold = true; });
  addEventListener('keyup', e => { if (e.key === 'Shift') breathHold = false; });
  addEventListener('blur', () => { breathHold = false; down = null; });
}
document.getElementById('playSlow').onclick = e => { slow = !slow; e.currentTarget.classList.toggle('on', slow); };
// background music: loops from the first click (browsers only allow sound after one); Music button or M toggles it
const music = Object.assign(new Audio(), { loop: true, volume: .35, preload: liteMode ? 'none' : 'auto', src: 'assets/music/island-theme-2.mp3' });
// the sea: waves lapping and far-off gulls, always on under the music
const sea = Object.assign(new Audio(), { loop: true, volume: .22, preload: liteMode ? 'none' : 'auto', src: 'assets/music/sea-ambience.mp3' });   // 10 dB under where it was (.7)
let musicOn = true;
const musicBtn = document.getElementById('playMusic');
const setMusic = on => { musicOn = on; musicBtn.classList.toggle('on', on); if (on) music.play().catch(e => console.warn('music', e)); else music.pause(); };
function startAudio(e) {   // any click starts the sea and (unless switched off) the music; shooting clicks too
  if (sea.paused) sea.play().catch(() => {});
  if (e?.target !== musicBtn && musicOn && music.paused) music.play().catch(err => console.warn('music', err));
}
if (playMode) {
  // Touch activation on phones arrives at pointerup, even when the first tap only raises the scope.
  addEventListener('pointerup', event => { ensureAudio(); startAudio(event); }, true);
} else addEventListener('pointerdown', startAudio, true);
musicBtn.onclick = () => setMusic(!musicOn);
addEventListener('keydown', e => { if ((e.key === 'm' || e.key === 'M') && e.target.tagName !== 'INPUT') setMusic(!musicOn); });
const senseBtn = document.getElementById('playSense');
const toggleSense = () => { sensing = !sensing; senseBtn.classList.toggle('on', sensing); };
senseBtn.onclick = toggleSense;
addEventListener('keydown', e => { if ((e.key === 't' || e.key === 'T') && e.target.tagName !== 'INPUT') toggleSense(); });
addEventListener('keydown', e => {
  if ((e.key === 'p' || e.key === 'P') && !e.metaKey && !e.ctrlKey && !e.altKey && !['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName) && !e.target?.isContentEditable) {
    togglePerf();
  }
});
document.getElementById('playReset').onclick = () => {
  clearTimeout(reloadTimer);
  for (const j of jellies) place(j);
  debris = []; pops.clear(); drops = []; bits = []; leaves = []; splashDrops = []; pending = []; pendingBursts = []; shots = []; rounds = MAG; readyAt = 0; ripples = []; callouts = [];
  score = 0; streak = 0; hud();
};

/* ---------- settings from the island's panel ---------- */
function set(o = {}) {
  if (o.size) size = o.size;
  if (o.speed != null) pace = o.speed;
  if (o.color) SH_HEX = o.color;
  if (o.size || !freeList.length) buildNav();
  if (o.crowd != null) setCrowd(o.crowd); else if (!jellies.length) setCrowd(crowdN);
}
const where = () => { const j = jellies[0]; return j ? [j.x, j.y] : null; };

/* ---------- perf & loop ---------- */
const PERF_CAP = 120, MIP_FACTOR = 1.33;
const perfSamples = new Float32Array(PERF_CAP);
const perfScratch = new Float32Array(PERF_CAP);
let perfHead = 0, perfCount = 0, stutterCount = 0, lastPerfHudAt = 0, startupMs = 0;

const targetBytes = t => (t ? t.w * t.h * ((t.float ? 8 : 4) + (t.d ? 4 : 0)) : 0);
function measureGpuTextures() {
  let atlasBase = 0, atlasEst = 0;
  for (const a of atlases) {
    if (!a) continue;
    const pw = a.physW ?? a.dimensions[0], ph = a.physH ?? a.dimensions[1];
    const b = pw * ph * (a.bytesPerPx ?? 4);
    atlasBase += b;
    atlasEst += b * (a.mips ? MIP_FACTOR : 1);
  }
  let otherBase = 0, otherEst = 0;
  const addTex = (w, h, bpp, mips = false) => {
    const b = w * h * bpp;
    otherBase += b;
    otherEst += b * (mips ? MIP_FACTOR : 1);
  };
  addTex(NF * 2, UNIQUE, 16, false);
  addTex(DIRS * 2, GROUPS.length, 16, false);
  addTex(NF, DIRS, 16, false);
  addTex(DIRS, 1, 16, false);
  addTex(8, MAXJ, 4, false);
  addTex(512, 512, 4, true);
  addTex(112, 112, 4, true);
  addTex(64, 64, 4, true);
  for (const pt of Object.values(pieceTex)) addTex(pt.w, pt.h, 4, true);
  if (pierRailTex && pieceTex.pier) addTex(pieceTex.pier.w, pieceTex.pier.h, 4, true);
  let fboBytes = targetBytes(groundOut) + targetBytes(shadowB);
  if (fields.ground) fboBytes += targetBytes(fields.ground.F) + targetBytes(fields.ground.C);
  if (fields.air) fboBytes += targetBytes(fields.air.F) + targetBytes(fields.air.C);
  for (const p of pieces) fboBytes += targetBytes(p.shadow?.a);
  const baseBytes = atlasBase + otherBase + fboBytes;
  const estBytes = atlasEst + otherEst + fboBytes;
  const toMiB = b => +(b / 1048576).toFixed(2);
  return {
    atlasTexMiB: toMiB(atlasEst),
    baseMiB: toMiB(baseBytes),
    totalEstimatedMiB: toMiB(estBytes),
    gpuTexMiB: toMiB(estBytes),
  };
}

function computePerfStats() {
  if (!perfCount) return { samples: 0, fps: 0, medianMs: 0, p95Ms: 0, worstMs: 0, avgMs: 0 };
  let sum = 0, worst = 0;
  for (let i = 0; i < perfCount; i++) {
    const v = perfSamples[i];
    perfScratch[i] = v;
    sum += v;
    if (v > worst) worst = v;
  }
  const view = perfScratch.subarray(0, perfCount);
  view.sort();
  const avg = sum / perfCount;
  const mid = Math.floor(perfCount / 2);
  const median = perfCount % 2 ? view[mid] : (view[mid - 1] + view[mid]) * 0.5;
  const p95 = view[Math.min(perfCount - 1, Math.ceil(0.95 * perfCount) - 1)];
  return {
    samples: perfCount,
    fps: avg > 0 ? Math.round(1000 / avg) : 0,
    medianMs: +median.toFixed(2),
    p95Ms: +p95.toFixed(2),
    worstMs: +worst.toFixed(2),
    avgMs: +avg.toFixed(2),
  };
}

function countActiveJellies() {
  let activeWalkers = 0, activeHits = 0;
  for (let i = 0; i < jellies.length; i++) {
    const j = jellies[i];
    if (j.alpha <= .01) continue;
    if (j.state === 'walk') activeWalkers++;
    else if (j.state === 'fly' || j.state === 'down') activeHits++;
  }
  activeHits += debugHits.length;
  return { activeWalkers, activeHits };
}

function getPerfSnapshot() {
  const stats = computePerfStats();
  const { activeWalkers, activeHits } = countActiveJellies();
  const mem = measureGpuTextures();
  return {
    visible: perfVisible,
    fps: stats.fps,
    medianMs: stats.medianMs,
    p95Ms: stats.p95Ms,
    worstMs: stats.worstMs,
    avgMs: stats.avgMs,
    stutterCount,
    samples: stats.samples,
    drawCalls: lastDrawCalls,
    activeWalkers,
    activeHits,
    debrisCount: debris.length,
    crowdN,
    maxJ: MAXJ,
    dpr: DPR,
    quality,
    canvasW: CW,
    canvasH: CH,
    atlasMode,
    gpuTexMiB: mem.gpuTexMiB,
    atlasTexMiB: mem.atlasTexMiB,
    baseMiB: mem.baseMiB,
    totalEstimatedMiB: mem.totalEstimatedMiB,
    startupMs,
  };
}

function layoutPerfOverlay() {
  if (innerWidth <= 640) {
    const hudVisible = getComputedStyle(hudEl).display !== 'none';
    perfEl.style.top = hudVisible ? `${Math.round(hudEl.getBoundingClientRect().bottom + 8)}px` : 'max(12px, env(safe-area-inset-top))';
    perfEl.style.left = 'max(12px, env(safe-area-inset-left))';
    perfEl.style.right = 'auto';
    return;
  }
  perfEl.style.left = '';
  const rp = document.getElementById('reviewPanel');
  if (rp && !document.body.classList.contains('review-panel-hidden') && getComputedStyle(rp).display !== 'none') {
    perfEl.style.top = 'max(12px, env(safe-area-inset-top))';
    perfEl.style.right = `${Math.round(rp.getBoundingClientRect().width + 18)}px`;
    return;
  }
  const panel = document.getElementById('panel');
  if (panel && !document.body.classList.contains('review-mode') && getComputedStyle(panel).display !== 'none') {
    const r = panel.getBoundingClientRect();
    if (document.body.classList.contains('panel-hidden')) {
      perfEl.style.top = `${Math.round(r.bottom + 8)}px`;
      perfEl.style.right = '';
    } else {
      perfEl.style.top = 'max(12px, env(safe-area-inset-top))';
      perfEl.style.right = `${Math.round(r.width + 18)}px`;
    }
    return;
  }
  perfEl.style.top = '';
  perfEl.style.right = '';
}

function updatePerfOverlay() {
  if (!perfVisible) return;
  layoutPerfOverlay();
  const s = getPerfSnapshot();
  const hitNote = s.activeHits ? ` (+${s.activeHits}h)` : '';
  perfEl.textContent =
    `${s.fps} fps · ${s.medianMs.toFixed(1)}/${s.p95Ms.toFixed(1)}/${s.worstMs.toFixed(1)} ms · ${s.drawCalls} draws · ${s.activeWalkers}/${s.crowdN + 1}${hitNote} jellies\n` +
    `DPR ${s.dpr.toFixed(2)} ${Math.round(s.quality * 100)}% (${s.canvasW}×${s.canvasH}) · ${s.atlasMode} · tex ${s.gpuTexMiB.toFixed(1)} MiB · boot ${Math.round(s.startupMs)} ms`;
}

function resetPerf() {
  perfSamples.fill(0);
  perfHead = 0;
  perfCount = 0;
  stutterCount = 0;
  lastPerfHudAt = 0;
  if (perfVisible) updatePerfOverlay();
}

function togglePerf(force) {
  perfVisible = typeof force === 'boolean' ? force : !perfVisible;
  perfEl.hidden = !perfVisible;
  if (perfVisible) {
    lastPerfHudAt = performance.now();
    updatePerfOverlay();
  }
  return perfVisible;
}

let last = performance.now(), fpsN = 0, fpsT = 0, currentFps = 60;
const fpsEl = hudEl.querySelector('.fps');
function loop(now) {
  if (gl.isContextLost()) {
    music.pause();
    sea.pause();
    clearTimeout(reloadTimer);
    return;
  }
  const ms = now - last, raw = Math.min(.05, ms / 1000); last = now; adapt(ms);
  perfSamples[perfHead] = ms;
  perfHead = (perfHead + 1) % PERF_CAP;
  if (perfCount < PERF_CAP) perfCount++;
  if (ms > 20) stutterCount++;
  if (scope) {
    const aim = scope.update(raw, now / 1000, rounds === MAG && !canFire(), recoilAt);
    aimX = aim.x; aimY = aim.y; pointerInside = aim.active;
  }
  const dt = raw * ((slow || breathHold) ? .24 : 1);
  step(dt, raw); frame(dt);
  if (perfVisible && now - lastPerfHudAt >= 250) {
    lastPerfHudAt = now;
    updatePerfOverlay();
  }
  fpsN++; fpsT += raw;
  if (fpsT > .5) {
    currentFps = Math.round(fpsN / fpsT);
    if (fpsEl) fpsEl.textContent = `${currentFps} fps · ${jellies.filter(j => j.state === 'walk').length} jellies · res ${Math.round(quality * 100)}%`;
    fpsN = 0; fpsT = 0;
  }
  requestAnimationFrame(loop);
}
// Show the DOM fallback if WebGL fails and keep it hidden while the renderer is active.
if (gl.isContextLost()) throw new Error('WebGL context lost during initialization');
const fallbackLayers = ['ent-pieces', 'ent-shadow-wrap'].map(id => document.getElementById(id));
for (const layer of fallbackLayers) layer.hidden = true;
addEventListener('island-graphics-failed', () => { for (const layer of fallbackLayers) layer.hidden = false; }, { once: true });
function showClip(id, x0 = 300, y0 = 60, step = 70, mirror = false) {
  debugHits.length = 0; if (!id) return;
  const clip = HM.clips.find(c => c.id === id);
  clip.frames.forEach((f, i) => debugHits.push({ play: { clip, mirror }, fi: i, x: x0 + (i % 10) * step, y: y0 + Math.floor(i / 10) * step * .9, lift: f.h * U(), rel: 1, alpha: 1, row: 1, swell: 0, state: 'down' }));
}

/* ---------- art review controller ---------- */
function pedestalCenter() {
  return reviewState.backdrop === 'island-occlusion' ? [790, 415] : [795, 345];
}
function stepPairReview(dt) {
  if (jellies.length < 2) setCrowd(1);
  if (reviewState.turntable && !reviewState.paused) {
    turntableFacing = (turntableFacing + reviewState.turntableSpeed * dt) % DIRS;
    if (turntableFacing < 0) turntableFacing += DIRS;
    reviewState.facing = Math.floor(turntableFacing) % DIRS;
  }
  let cycle;
  if (reviewState.paused) {
    cycle = (((reviewState.frame % F) + F) % F) / F;
  } else if (reviewState.pose === 'walk') {
    reviewWalkCycle = (reviewWalkCycle + dt / M.period) % 1;
    reviewState.frame = Math.floor((reviewWalkCycle % 1) * F);
    cycle = reviewWalkCycle;
  } else {
    cycle = (((reviewState.frame % F) + F) % F) / F;
  }
  const [cx, cy] = pedestalCenter();
  const sep = size * reviewState.rel * 1.9;
  for (let i = 0; i < 2; i++) {
    const j = jellies[i];
    j.state = 'walk';
    j.alpha = 1;
    j.rel = reviewState.rel;
    j.bobK = 1;
    j.squashK = 1;
    j.x = cx + (i === 0 ? -sep / 2 : sep / 2);
    j.y = cy;
    j.walking = reviewState.pose === 'walk';
    j.gait = reviewState.pose === 'walk' ? 1 : 0;
    j.cycle = cycle;
    j.facSel = reviewState.facing;
    j.h = (reviewState.facing / DIRS) * Math.PI * 2;
    j.lift = 0;
    j.swell = 0;
    j.swelling = false;
    j.hidden = false;
    j.inBush = null;
    j.sinking = false;
  }
}
function syncPairLooks() {
  if (jellies.length < 2) setCrowd(1);
  jellies[0].rel = reviewState.rel;
  makeLook(jellies[0], { col: reviewState.col, headwear: null, eyewear: null, face: null, rightHand: null });
  jellies[1].rel = reviewState.rel;
  makeLook(jellies[1], {
    col: reviewState.col,
    headwear: reviewState.headwear || null,
    eyewear: reviewState.eyewear || null,
    face: reviewState.face || null,
    rightHand: reviewState.prop || null,
  });
  uploadPalettes();
}
function restoreBackdrop() {
  const stageEl = document.getElementById('stage');
  if (stageEl) stageEl.style.visibility = '';
  frameEl.style.background = '';
}
function frameCamera(preset = reviewState.scalePreset) {
  const cam = window.ISLAND_CAMERA;
  if (!cam) return;
  if (preset === 'survey') { cam.fit?.(); return; }
  const [vw, vh] = frameSize(), st = S();
  const fit = Math.min(vw / window.ISLAND.stage[0], vh / window.ISLAND.stage[1]);
  const radius = Math.min(vw * .455, vh * .445);
  const minScale = Math.max(fit * 1.4, radius / 215);
  const scales = {
    gameplay: 1.0,
    scope: 1.8 * minScale,
    'max-scope': 4.5 * minScale,
    closeup: Math.max(6.0, 4.5 * minScale * 1.4),
  };
  const k = scales[preset] ?? 1.0;
  const [cx, cy] = pedestalCenter();
  const [sx, sy] = reviewState.mode === 'pair' ? [cx, cy - size * reviewState.rel * 0.45] : [795, 345];
  const ix = st.entX + sx * st.entScale, iy = st.entY + sy * st.entScale;
  cam.view.k = k; cam.view.x = vw / 2 - ix * k; cam.view.y = vh / 2 - iy * k;
  cam.apply();
}
function resolveSlotPatch(patch, primaryKey, aliasKey, currentVal) {
  const hasPrimary = primaryKey in patch;
  const hasAlias = aliasKey in patch;
  if (!hasPrimary && !hasAlias) return { present: false, value: currentVal };
  let next;
  if (hasPrimary && !hasAlias) next = patch[primaryKey];
  else if (hasAlias && !hasPrimary) next = patch[aliasKey];
  else next = patch[primaryKey] !== currentVal ? patch[primaryKey] : patch[aliasKey];
  return { present: true, value: next || null };
}
function applyReviewPatch(patch, entering = false) {
  const prevMode = reviewState.mode;
  const prevSize = size;
  if (patch.accTune) reviewState.accTune = { ...reviewState.accTune, ...patch.accTune };
  if (patch.eyeTune) reviewState.eyeTune = { ...reviewState.eyeTune, ...patch.eyeTune };
  const hw = resolveSlotPatch(patch, 'headwear', 'head', reviewState.headwear);
  const rh = resolveSlotPatch(patch, 'rightHand', 'prop', reviewState.prop);
  const hasEyewear = 'eyewear' in patch;
  const hasFace = 'face' in patch;
  const {
    accTune: _accTune,
    eyeTune: _eyeTune,
    atlasMode: nextAtlasMode,
    headwear: _hw,
    head: _h,
    eyewear: _ew,
    face: _fc,
    prop: _p,
    rightHand: _rh,
    ...rest
  } = patch;
  Object.assign(reviewState, rest);
  if (hw.present) {
    reviewState.headwear = hw.value;
    reviewState.head = hw.value;
  }
  if (hasEyewear) {
    reviewState.eyewear = patch.eyewear || null;
  }
  if (hasFace) {
    reviewState.face = patch.face || null;
  }
  if (rh.present) {
    reviewState.prop = rh.value;
    reviewState.rightHand = rh.value;
  }
  if ('facing' in patch) {
    reviewState.facing = ((Math.round(reviewState.facing) % DIRS) + DIRS) % DIRS;
    turntableFacing = reviewState.facing;
  }
  if ('frame' in patch) {
    reviewState.frame = ((Math.round(reviewState.frame) % F) + F) % F;
    reviewWalkCycle = reviewState.frame / F;
  }
  if (nextAtlasMode && nextAtlasMode !== atlasMode) {
    setAtlasMode(nextAtlasMode);
  }
  if (!reviewState.active) return;
  size = reviewState.jellyHeight;
  document.body.classList.toggle('review-mobile', !!reviewState.mobileFrame);
  if (reviewState.mode === 'pair') {
    document.body.classList.add('review-mode');
    const stageEl = document.getElementById('stage');
    if (reviewState.backdrop === 'neutral-light' || reviewState.backdrop === 'neutral-dark') {
      if (stageEl) stageEl.style.visibility = 'hidden';
      frameEl.style.background = reviewState.backdrop === 'neutral-light' ? '#ebe7df' : '#1d2430';
    } else {
      restoreBackdrop();
    }
    if (entering || prevMode !== 'pair') {
      debris = [];
      setCrowd(1);
      syncPairLooks();
    } else {
      if ('col' in patch) {
        for (const j of [jellies[0], jellies[1]]) if (j) {
          j.col = reviewState.col; j.rgb = writePalette(j.row, reviewState.col);
          if (j.jellySpec) j.jellySpec.col = reviewState.col;
        }
        uploadPalettes();
      }
      if (jellies[1] && (hw.present || hasEyewear || hasFace || rh.present)) {
        setJellyOutfit(jellies[1], {
          headwear: reviewState.headwear,
          eyewear: reviewState.eyewear,
          face: reviewState.face,
          rightHand: reviewState.prop,
        });
      }
    }
    stepPairReview(0);
  } else {
    document.body.classList.remove('review-mode');
    restoreBackdrop();
    if (size !== prevSize) buildNav();
    const enteringCrowd = entering || prevMode !== 'crowd';
    if (enteringCrowd) {
      debris = [];
      if (jellies[0]) { makeLook(jellies[0], OUTFIT_PRESETS.rosa); jellies[0].rel = 1; }
      if (jellies[1]) {
        makeLook(jellies[1], randomAmbientLook());
        jellies[1].rel = rnd(.86, 1.1);
      }
    }
    setCrowd(reviewState.crowdCount);
    if (enteringCrowd) jellies.forEach(place);
  }
  if ('scalePreset' in patch || 'mobileFrame' in patch || 'mode' in patch) {
    frameCamera(reviewState.scalePreset);
  }
}
const review = {
  HEADWEAR: HEADWEAR_IDS,
  HEADS: HEADWEAR_IDS,
  EYEWEAR: EYEWEAR_IDS,
  FACE: FACE_IDS,
  PROPS: PROP_IDS,
  PRESETS: OUTFIT_PRESETS,
  HUES,
  manifest: M,
  enter(initialPatch = {}) {
    const wasActive = reviewState.active;
    reviewState.active = true;
    applyReviewPatch(initialPatch, !wasActive);
    if (!('scalePreset' in initialPatch) && !('mobileFrame' in initialPatch) && !('mode' in initialPatch)) {
      frameCamera(reviewState.scalePreset);
    }
    return this.getState();
  },
  exit() {
    reviewState.active = false;
    restoreBackdrop();
    document.body.classList.remove('review-mode', 'review-mobile');
    gl.useProgram(jellyProg.p);
    gl.uniform4f(jellyProg.u.uAccTune, 0, 0, 1, -1);
    gl.uniform4f(jellyProg.u.uEyeTune, 0, 0, 1, -1);
    size = S().jellyHeight;
    buildNav();
    if (jellies[0]) { makeLook(jellies[0], OUTFIT_PRESETS.rosa); jellies[0].rel = 1; }
    if (jellies[1]) {
      makeLook(jellies[1], randomAmbientLook());
      jellies[1].rel = rnd(.86, 1.1);
    }
    setCrowd(S().jellyCrowd);
    debris = [];
    jellies.forEach(place);
  },
  isActive() { return reviewState.active; },
  getState() {
    return {
      ...reviewState,
      head: reviewState.headwear,
      rightHand: reviewState.prop,
      accTune: { ...reviewState.accTune },
      eyeTune: { ...reviewState.eyeTune },
    };
  },
  setState(patch = {}) { applyReviewPatch(patch, false); return this.getState(); },
  setAtlasMode,
  detachTest() {
    if (jellies[1]) knockOff(jellies[1], { vx: 1.8, vz: 0.35 });
  },
  resetOutfit() {
    debris = [];
    if (jellies[1]) {
      setJellyOutfit(jellies[1], {
        headwear: reviewState.headwear,
        eyewear: reviewState.eyewear,
        face: reviewState.face,
        rightHand: reviewState.prop,
      });
    }
  },
  applyPreset(presetId) {
    const preset = OUTFIT_PRESETS[presetId];
    if (!preset) return null;
    return this.setState({
      col: preset.col ?? reviewState.col,
      headwear: preset.headwear ?? null,
      eyewear: preset.eyewear ?? null,
      face: preset.face ?? null,
      prop: preset.rightHand ?? null,
      rightHand: preset.rightHand ?? null,
    });
  },
  frameCamera,
  exportConfig() {
    return {
      exportedAt: new Date().toISOString(),
      manifest: {
        pitch: M.pitch,
        pitchDeg: +(M.pitch * 180 / Math.PI).toFixed(2),
        dirs: M.dirs,
        frames: M.frames,
        ppu: M.ppu,
        accScale: M.accScale,
        jellyPx: M.jellyPx,
        body: { w: M.body.w, h: M.body.h },
        acc: { w: M.acc.w, h: M.acc.h },
      },
      state: this.getState(),
      url: location.href,
    };
  },
  getStats() {
    return {
      fps: currentFps,
      quality,
      dpr: DPR,
      cw: CW,
      ch: CH,
      atlasMode,
      jelliesCount: jellies.length,
      debrisCount: debris.length,
    };
  },
};

const perfApi = {
  getSnapshot: getPerfSnapshot,
  reset: resetPerf,
  toggle: togglePerf,
  setCrowd(n) {
    const num = Number(n);
    return setCrowd(clamp(Number.isFinite(num) ? Math.round(num) : 0, 0, MAXJ - 1));
  },
};

window.WORLD = { set, where, showClip, lanterns, shownHeading, music, sea, get jellies() { return jellies; }, shoot: fire, hitNow: executeShot, pick: pickTarget, toScene, frame, step,
  covered: (x, y) => pieces.filter(p => pieceAlpha(p, x, y) > .5).map(p => p.it.id), isFree, review, perf: perfApi };
set(window.WALKERS?.pending ?? {});
startupMs = +(performance.now() - worldStartMs).toFixed(1);
if (perfVisible) updatePerfOverlay();
last = performance.now();
requestAnimationFrame(loop);

// Soft-body ragdoll + unified idle sprite baker built on the workshop jelly rig (jelly-rig.js).
// Both idle sprites and live ragdolls render through the exact same Three.js lights, environment, and orthographic
// perch camera into HalfFloat targets composited with identical ACES tone mapping — guaranteeing zero colour shift
// on impact. Includes hydrostatic shock bulge, cartoon trauma eyes, flying 3D hats/props, billiard-sniper launch
// physics, and dazed post-landing twitches when left exposed on open sand.
import * as THREE from 'three';
import { makeJelly, animate, useJellyEnv, rAt } from './jelly-rig.js';

const v3 = () => new THREE.Vector3();

const ER = { m: new THREE.Matrix4(), c: [v3(), v3(), v3()], w: v3(), t: v3(), dq: new THREE.Quaternion() };
// rotation part of a 3x3 (column vectors a0,a1,a2), refined from the previous quaternion (Müller et al. 2016)
function extractRotation(a, q, iters = 4) {
  for (let k = 0; k < iters; k++) {
    const m = ER.m.makeRotationFromQuaternion(q).elements, { c, w, t, dq } = ER;
    c[0].set(m[0], m[1], m[2]); c[1].set(m[4], m[5], m[6]); c[2].set(m[8], m[9], m[10]);
    w.set(0, 0, 0); let d = 0;
    for (let i = 0; i < 3; i++) { w.add(t.copy(c[i]).cross(a[i])); d += c[i].dot(a[i]); }
    w.multiplyScalar(1 / (Math.abs(d) + 1e-9));
    const ang = w.length(); if (ang < 1e-9) break;
    dq.setFromAxisAngle(w.multiplyScalar(1 / ang), ang); q.premultiply(dq).normalize();
  }
  return q;
}

export async function createRagdolls(gl, canvas, { pitch, spec }) {
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: true, premultipliedAlpha: true });
  renderer.autoClear = false;
  await useJellyEnv(renderer);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#d6f0ff', '#f3d6a0', 1.35));
  const key = new THREE.DirectionalLight('#fff0d8', 2.7); key.position.set(-.45, .85, .45).multiplyScalar(8); scene.add(key, key.target);
  const rim = new THREE.DirectionalLight('#ffd6c8', .7); rim.position.set(12, 8, -18); scene.add(rim);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 600);
  let rt = null, atlasRt = null, W = 1, H = 1, U = 100, DPR = 1;
  const FS = Math.sin(pitch), K = Math.cos(pitch);
  const live = [], orphans = [];

  // the page's screen px <-> world units: X = x / U, Z = (groundY - H/2) / U, Y = height
  function setView(w, h, u, dpr) {
    W = w; H = h; U = u; DPR = dpr;
    Object.assign(camera, { left: -W / 2 / U, right: W / 2 / U, top: H / 2 / U, bottom: -H / 2 / U });
    const target = new THREE.Vector3(W / 2 / U, 0, 0);
    camera.position.copy(target).add(new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch)).multiplyScalar(200));
    camera.lookAt(target); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const pw = Math.round(W * DPR), ph = Math.round(H * DPR);
    if (!rt || rt.width !== pw || rt.height !== ph) { rt?.dispose(); rt = new THREE.WebGLRenderTarget(pw, ph, { samples: 4, type: THREE.HalfFloatType }); }
  }
  const toScreen = p => [p.x * U, H / 2 + (p.z * FS - p.y * K) * U];

  /* ---------- exact literal highlight polygons from siesta-designer/jelly/jelly-only.html ---------- */
  // Normalized 1:1 to jelly-only.html's exact silhouette bounding box (x: 129.9..1226.3, y: 143.1..993.0)
  // and rasterized into a crisp 512x512 antialiased texture so there is ZERO deviation from the reference!
  const HL_POLYS = [
    [[0.2454,0.2105],[0.246,0.2068],[0.2475,0.2018],[0.2497,0.1958],[0.2523,0.1896],[0.2551,0.1833],[0.2578,0.1776],[0.26,0.1728],[0.2635,0.1667],[0.267,0.1621],[0.2703,0.1581],[0.2737,0.154],[0.2772,0.1497],[0.2806,0.1455],[0.2839,0.1414],[0.2874,0.1375],[0.2913,0.1333],[0.2952,0.1293],[0.2992,0.1253],[0.303,0.1215],[0.3069,0.1178],[0.3108,0.114],[0.3148,0.1105],[0.3187,0.107],[0.3226,0.1035],[0.3265,0.1002],[0.3307,0.097],[0.3353,0.0938],[0.3398,0.0908],[0.3444,0.0879],[0.349,0.0851],[0.3535,0.0824],[0.3581,0.0798],[0.3626,0.0774],[0.3672,0.0752],[0.3718,0.0728],[0.3763,0.0704],[0.3809,0.068],[0.3854,0.0659],[0.39,0.0638],[0.3946,0.0619],[0.3991,0.0604],[0.4037,0.0592],[0.4082,0.0581],[0.4128,0.0568],[0.4174,0.0551],[0.4219,0.0535],[0.4265,0.0524],[0.431,0.0515],[0.4356,0.0508],[0.4402,0.0501],[0.4447,0.0492],[0.4493,0.0485],[0.4538,0.0479],[0.4584,0.0474],[0.463,0.0472],[0.4675,0.0467],[0.4721,0.0462],[0.4767,0.0459],[0.4812,0.0459],[0.4858,0.0462],[0.4903,0.0467],[0.4949,0.0471],[0.4995,0.0474],[0.504,0.0478],[0.5086,0.0486],[0.5131,0.0495],[0.5177,0.0509],[0.5223,0.0524],[0.5265,0.0535],[0.5312,0.0557],[0.5354,0.0589],[0.5397,0.0625],[0.5442,0.0666],[0.5482,0.0709],[0.5506,0.0754],[0.5506,0.0797],[0.5482,0.0844],[0.5442,0.0891],[0.5397,0.0935],[0.5354,0.0973],[0.5312,0.1005],[0.5265,0.1022],[0.5223,0.103],[0.5177,0.104],[0.5131,0.1048],[0.5086,0.1055],[0.504,0.1059],[0.4995,0.1059],[0.4949,0.1058],[0.4903,0.1059],[0.4858,0.1064],[0.4812,0.1068],[0.4767,0.107],[0.4721,0.107],[0.4675,0.107],[0.463,0.1071],[0.4584,0.1074],[0.4538,0.1079],[0.4493,0.1085],[0.4447,0.1092],[0.4402,0.1101],[0.4356,0.1108],[0.431,0.1117],[0.4265,0.1125],[0.4219,0.1132],[0.4174,0.1139],[0.4128,0.1147],[0.4082,0.1159],[0.4037,0.1174],[0.3991,0.1191],[0.3946,0.1207],[0.39,0.1221],[0.3854,0.1238],[0.3809,0.1255],[0.3763,0.1274],[0.3718,0.1294],[0.3672,0.1315],[0.3626,0.1339],[0.3581,0.1363],[0.3535,0.1388],[0.349,0.1415],[0.3444,0.1444],[0.3398,0.1473],[0.3353,0.1504],[0.3307,0.1537],[0.3262,0.1567],[0.3216,0.1598],[0.317,0.163],[0.3128,0.1661],[0.3089,0.1694],[0.305,0.173],[0.3011,0.1764],[0.2972,0.1797],[0.2932,0.183],[0.2893,0.1864],[0.2855,0.1899],[0.2816,0.1937],[0.2776,0.1974],[0.2737,0.2011],[0.2698,0.205],[0.266,0.2088],[0.262,0.2119],[0.2573,0.2137],[0.251,0.2147],[0.2462,0.2131]],
    [[0.188,0.2799],[0.1883,0.2777],[0.1894,0.2746],[0.1908,0.2711],[0.1923,0.2676],[0.1935,0.2646],[0.1946,0.2616],[0.1958,0.2589],[0.1969,0.2564],[0.198,0.254],[0.1996,0.2511],[0.201,0.2485],[0.2026,0.2458],[0.2041,0.243],[0.2056,0.2403],[0.2071,0.2376],[0.2087,0.2351],[0.2101,0.2329],[0.2117,0.2305],[0.2132,0.2281],[0.2147,0.2257],[0.2163,0.2234],[0.2185,0.2205],[0.2208,0.2176],[0.2224,0.2152],[0.2238,0.2127],[0.2254,0.2105],[0.2276,0.2077],[0.2299,0.2058],[0.2338,0.2048],[0.2363,0.207],[0.236,0.2092],[0.235,0.2123],[0.2338,0.2159],[0.2324,0.2196],[0.231,0.223],[0.2299,0.2258],[0.2283,0.2297],[0.2268,0.2325],[0.2254,0.2352],[0.2238,0.238],[0.2224,0.2409],[0.2208,0.2434],[0.2193,0.2458],[0.2178,0.2481],[0.2163,0.2505],[0.2147,0.2532],[0.2132,0.2561],[0.2117,0.2587],[0.2094,0.2618],[0.2071,0.2646],[0.2049,0.2676],[0.2026,0.2705],[0.2003,0.2736],[0.198,0.2764],[0.1958,0.2792],[0.1935,0.2811],[0.1901,0.2818]],
    [[0.0512,0.4588],[0.0514,0.4564],[0.0521,0.4537],[0.0531,0.4508],[0.0543,0.4479],[0.0556,0.445],[0.057,0.4422],[0.0583,0.4397],[0.0594,0.4376],[0.0613,0.4343],[0.0631,0.4319],[0.0648,0.4301],[0.0667,0.4282],[0.0685,0.4262],[0.0703,0.4244],[0.0721,0.4228],[0.074,0.4211],[0.0764,0.4191],[0.0788,0.4171],[0.0813,0.4152],[0.0837,0.4132],[0.0861,0.4113],[0.0886,0.4093],[0.091,0.4073],[0.0934,0.4052],[0.0959,0.4035],[0.0983,0.4022],[0.1007,0.401],[0.1032,0.3999],[0.1056,0.3988],[0.108,0.3976],[0.1105,0.3964],[0.1129,0.3952],[0.1153,0.394],[0.1177,0.3929],[0.1202,0.3917],[0.1226,0.3905],[0.125,0.3893],[0.1275,0.388],[0.1299,0.3869],[0.1323,0.3858],[0.1348,0.3852],[0.1372,0.3849],[0.1396,0.3846],[0.1421,0.3842],[0.1446,0.3839],[0.1469,0.3846],[0.1489,0.3863],[0.1509,0.3885],[0.1527,0.3912],[0.1533,0.394],[0.1529,0.3964],[0.1518,0.399],[0.1501,0.4017],[0.1485,0.4044],[0.1469,0.407],[0.1456,0.4095],[0.1441,0.4118],[0.1426,0.4142],[0.1411,0.4165],[0.1396,0.4188],[0.1378,0.4215],[0.136,0.4242],[0.1342,0.4268],[0.1323,0.4293],[0.1305,0.4318],[0.1287,0.4342],[0.1269,0.4365],[0.125,0.4388],[0.1232,0.4409],[0.1214,0.443],[0.1196,0.445],[0.1177,0.447],[0.1159,0.4489],[0.1141,0.4506],[0.1123,0.4523],[0.1105,0.4541],[0.1086,0.4558],[0.1068,0.4577],[0.105,0.4595],[0.1032,0.4611],[0.1007,0.4629],[0.0983,0.4643],[0.0959,0.4658],[0.0934,0.4675],[0.091,0.469],[0.0886,0.4705],[0.0861,0.4718],[0.0837,0.4731],[0.0813,0.4741],[0.0788,0.4746],[0.0764,0.475],[0.074,0.4752],[0.0715,0.4754],[0.0691,0.4755],[0.0667,0.4752],[0.0643,0.4751],[0.0618,0.4746],[0.0594,0.4729],[0.0578,0.4712],[0.0561,0.4693],[0.0543,0.467],[0.0527,0.4644],[0.0516,0.4617]],
  ];
  const HL_DOT = [0.1757, 0.3652, 0.0068, 0.0088];
  const hlTex = (() => {
    const S = 512, cv = document.createElement('canvas'); cv.width = S; cv.height = S;
    const c = cv.getContext('2d');
    c.fillStyle = '#000'; c.fillRect(0, 0, S, S);
    c.fillStyle = '#fff';
    for (const poly of HL_POLYS) {
      c.beginPath();
      poly.forEach(([x, y], i) => { if (i === 0) c.moveTo(x * S, y * S); else c.lineTo(x * S, y * S); });
      c.closePath(); c.fill();
    }
    c.beginPath();
    c.ellipse(HL_DOT[0] * S, HL_DOT[1] * S, HL_DOT[2] * S, HL_DOT[3] * S, 0, 0, Math.PI * 2);
    c.fill();
    const t = new THREE.CanvasTexture(cv);
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 4; t.needsUpdate = true;
    return t;
  })();

  function computeViewBounds(body) {
    body.updateMatrixWorld(true);
    const pos = body.geometry.attributes.position, mw = body.matrixWorld;
    const origin = v3().setFromMatrixPosition(mw), wp = v3();
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (let i = 0; i < pos.count; i++) {
      wp.fromBufferAttribute(pos, i).applyMatrix4(mw).sub(origin);
      const vx = wp.x, vy = wp.y * K - wp.z * FS;
      if (vx < minX) minX = vx; if (vx > maxX) maxX = vx;
      if (vy < minY) minY = vy; if (vy > maxY) maxY = vy;
    }
    return new THREE.Vector4(minX, minY, 1 / Math.max(1e-4, maxX - minX), 1 / Math.max(1e-4, maxY - minY));
  }

  /* ---------- unified flat vector / cel jelly shader ported directly from jelly-only.html ---------- */
  // Exact sRGB palette, 3-layer underside (.under + .lip + .main), multi-stop bottom-center radial .glow
  // with abrupt curved clip, crisp arm underside crescents, and exact analytical SDF vector highlights
  // (.hl.top tapered banana arc, .hl.streak, .hl.lobe, .dot) — zero noisy normal-based highlight wobble!
  function makeCelUniforms(colHex) {
    // Use exact jelly-only.html hexes for cherry, and derive matching crisp cel ramps for other cast hues
    const isCherry = colHex.toLowerCase() === '#ff5a6e';
    let mainC, edgeC, lipC, underC, glowRed, glowMid;
    if (isCherry) {
      mainC   = new THREE.Color('#fb2b4d');
      edgeC   = new THREE.Color('#f4133e');
      lipC    = new THREE.Color('#f41342');
      underC  = new THREE.Color('#c4031f');
      glowRed = new THREE.Color('#fb594e');
      glowMid = new THREE.Color('#fca354');
    } else {
      const c = new THREE.Color(colHex), hsl = {}; c.getHSL(hsl);
      const s = Math.min(1, hsl.s * 1.12 + .06);
      const l = Math.max(.44, Math.min(.60, hsl.l * .94));
      mainC   = new THREE.Color().setHSL(hsl.h, s, l);
      edgeC   = new THREE.Color().setHSL(hsl.h, Math.min(1, s + .06), l * .92);
      lipC    = new THREE.Color().setHSL((hsl.h + .995) % 1, Math.min(1, s + .08), l * .86);
      underC  = new THREE.Color().setHSL((hsl.h + .990) % 1, Math.min(1, s + .12), l * .58);
      glowRed = new THREE.Color().setHSL((hsl.h + .04) % 1, 1.0, Math.min(.74, l * 1.16));
      glowMid = new THREE.Color().setHSL((hsl.h + .08) % 1, .95, Math.min(.84, l * 1.38));
    }
    // Store in sRGB (0..1) so shader blends identically to CSS gradients, then analytically inverts ACES at output!
    const toSRGBVec = c => new THREE.Vector3(
      c.r <= .0031308 ? c.r * 12.92 : 1.055 * Math.pow(c.r, 1 / 2.4) - .055,
      c.g <= .0031308 ? c.g * 12.92 : 1.055 * Math.pow(c.g, 1 / 2.4) - .055,
      c.b <= .0031308 ? c.b * 12.92 : 1.055 * Math.pow(c.b, 1 / 2.4) - .055,
    );
    return {
      uCelMain:   { value: toSRGBVec(mainC) },
      uCelEdge:   { value: toSRGBVec(edgeC) },
      uCelLip:    { value: toSRGBVec(lipC) },
      uCelUnder:  { value: toSRGBVec(underC) },
      uCelGlowR:  { value: toSRGBVec(glowRed) },
      uCelGlowM:  { value: toSRGBVec(glowMid) },
    };
  }

  function applyCelJellyShader(body, colHex, { isRagdoll = false, hlBox = null } = {}) {
    const mat = body.material, prev = mat.onBeforeCompile;
    const celU = {
      ...makeCelUniforms(colHex),
      uHlTex: { value: hlTex },
      uHlBox: { value: hlBox ?? new THREE.Vector4(-1, -.2, .5, 1) },
    };
    mat.onBeforeCompile = sh => {
      prev(sh);
      Object.assign(sh.uniforms, celU);
      const vDecls = isRagdoll
        ? 'attribute float restY;\nattribute float crater;\nattribute float celArm;\nattribute float restNY;\nattribute vec2 hlUv0;\nvarying float vCr, vCelArm, vRNY;\nvarying vec2 vHlUv;\n'
        : 'uniform vec4 uHlBox;\nvarying float vCelArm, vRNY;\nvarying vec2 vHlUv;\n';
      // Idle projects directly into exact 2D silhouette bounds (uHlBox) -> 1:1 literal pixel match with jelly-only.html!
      const vBody = isRagdoll
        ? 'vJY = restY; vCr = crater; vCelArm = celArm; vRNY = restNY; vHlUv = hlUv0;'
        : 'vJY = position.y / 1.34; vCelArm = abs(armW); vRNY = normal.y; { vec4 vp = modelViewMatrix * vec4(transformed, 1.); vec4 vo = modelViewMatrix * vec4(0., 0., 0., 1.); vHlUv = (vp.xy - vo.xy - uHlBox.xy) * uHlBox.zw; }';
      sh.vertexShader = vDecls + sh.vertexShader.replace('vJY = position.y / 1.34;', vBody);

      const fDecls = (isRagdoll ? 'varying float vCr;\n' : '')
        + `varying float vCelArm, vRNY;
varying vec2 vHlUv;
uniform sampler2D uHlTex;
uniform vec3 uCelMain, uCelEdge, uCelLip, uCelUnder, uCelGlowR, uCelGlowM;

// Exact analytical inverse of Three.js ACES Filmic + sRGB so CSS hex colours render 100% true!
vec3 srgbToACESLinear(vec3 srgb) {
  vec3 lin = mix(srgb / 12.92, pow((srgb + .055) / 1.055, vec3(2.4)), step(.04045, srgb));
  lin = clamp(lin, vec3(.0005), vec3(.994));
  mat3 invM2 = inverse(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602));
  vec3 u = clamp(invM2 * lin, vec3(.0005), vec3(.985));
  vec3 A = max(vec3(.001), 1. - .983729 * u);
  vec3 B = .0245786 - .4329510 * u;
  vec3 C = -(.238081 * u + .000090537);
  vec3 v = (-B + sqrt(max(vec3(0.), B * B - 4. * A * C))) / (2. * A);
  mat3 invM1 = inverse(mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777));
  return max(vec3(0.), invM1 * v) * (.6 / 1.05);
}
`;
      const scoopBlock = isRagdoll
        ? `
  // Clean cel-shaded scoop when shot (no white flash, no dual-shell look!)
  float inScoop = smoothstep(.24, .34, vCr);
  float deepScoop = smoothstep(.55, .72, vCr);
  cel = mix(cel, mix(uCelMain, uCelUnder, .55), inScoop * .85);
  cel = mix(cel, uCelUnder * .85, deepScoop * .55);
  float hlMask = 1. - smoothstep(.12, .28, vCr);`
        : 'float hlMask = 1.;';

      const celOut = `
  // Exact jelly-only.html layered cel rendering in sRGB, then analytically inverted for ACES output!
  vec3 nvCel = normalize(normal);
  vec3 vdirCel = isOrthographic ? vec3(0., 0., 1.) : normalize(vViewPosition);
  float fresCel = 1.0 - saturate(dot(nvCel, vdirCel));
  #define CEL_HARD(x, e) smoothstep((e) - max(fwidth(x), .005), (e) + max(fwidth(x), .005), x)

  // 1. Base body (.main): flat core fading subtly to deeper edge near outer silhouette
  vec3 cel = mix(uCelMain, uCelEdge, smoothstep(.58, .90, fresCel));

  // 2. Underside dark crimson band (.under) + brighter red .lip above it (bottom + lobe undersides only!)
  float downW = clamp(-nvCel.y * 1.05 + .14, 0., 1.);
  float heightFade = 1. - smoothstep(.14, .48, vJY);
  float underThresh = mix(.88, .46, downW * heightFade);
  float lipThresh   = mix(.85, .36, downW * heightFade);
  float underMask = CEL_HARD(fresCel, underThresh) * smoothstep(.52, .30, vJY) * smoothstep(-.22, .12, -nvCel.y + .30 * (1. - vJY));
  float lipMask   = CEL_HARD(fresCel, lipThresh)   * smoothstep(.54, .32, vJY) * smoothstep(-.22, .12, -nvCel.y + .30 * (1. - vJY));

  // Underside arm crescents (.arm.cres): crisp dark crescent tucked neatly under each stubby arm
  float armBand = smoothstep(.10, .28, vCelArm) * (1. - smoothstep(.66, .90, vCelArm));
  float armCres = armBand * CEL_HARD(-nvCel.y, .28) * CEL_HARD(fresCel, .34) * smoothstep(.62, .22, vJY);

  // 3. Multi-stop elliptical bottom-center .glow (#fcfaa6 -> #feec79 -> uCelGlowM -> uCelGlowR -> body)
  //    ABRUPTLY CLIPPED by .main (zero bleed onto .lip or .under) and gated off the flat underside!
  float notUnderside = smoothstep(-.62, -.22, vRNY);
  float uxCentered = (vHlUv.x - .5) * 2.;
  vec2 gUv = vec2(uxCentered / .64, (vJY - .04) / .29);
  float gd = length(gUv);
  float gClip = (1. - max(underMask, lipMask)) * notUnderside;
  vec3 gCol = uCelMain;
  gCol = mix(uCelGlowR,        uCelMain,  smoothstep(.55, .92, gd));
  gCol = mix(uCelGlowM,        gCol,      smoothstep(.35, .55, gd));
  gCol = mix(vec3(.996,.925,.475), gCol,  smoothstep(.17, .35, gd));
  gCol = mix(vec3(.988,.980,.651), gCol,  smoothstep(.04, .17, gd));
  cel = mix(cel, gCol, smoothstep(.92, .45, gd) * gClip);

  // Composite .lip and .under + .arm.cres cleanly on top so the glow has an abrupt curved clip!
  cel = mix(cel, uCelLip,   lipMask * (1. - underMask));
  cel = mix(cel, uCelUnder, clamp(max(underMask, armCres * .95), 0., 1.));
  ${scoopBlock}

  // 4. LITERAL EXACT 4 pure-white highlight polygons from jelly-only.html (.hl.top, .hl.streak, .hl.lobe, .dot)!
  float inBox = step(0., vHlUv.x) * step(vHlUv.x, 1.) * step(0., vHlUv.y) * step(vHlUv.y, 1.);
  float whiteShine = texture2D(uHlTex, clamp(vHlUv, 0., 1.)).r * inBox * step(.05, nvCel.z) * hlMask;

  cel = mix(cel, vec3(.996), whiteShine);
  outgoingLight = mix(srgbToACESLinear(cel), vec3(6.5), whiteShine);
  #include <opaque_fragment>`;

      sh.fragmentShader = fDecls + sh.fragmentShader
        .replace(/outgoingLight = mix\(outgoingLight, vec3\(6\.\)[\s\S]*?#include <opaque_fragment>/, celOut);
    };
    mat.customProgramCacheKey = () => isRagdoll ? 'cel-ragdoll-v5' : 'cel-idle-v5';
    mat.needsUpdate = true;
  }

  /* ---------- unified idle sprite atlas baker ---------- */
  // Renders each cast slot (pose 0: open eyes, pose 1: blink) through the exact same scene, lights & HalfFloat target
  // so idle sprites and spawned ragdolls share 100% identical colour, shading, and accessories.
  const CELL_WU = 2.5, CELL_TOP = 1.92, CELL_BOT = -.58; // 2.5 x 2.5 world units per cell
  const CELL_PX = 256;
  function bakeAtlas(castSpecs) {
    const cols = 4, framesPerSlot = 2, total = castSpecs.length * framesPerSlot;
    const rows = Math.ceil(total / cols), aw = cols * CELL_PX, ah = rows * CELL_PX;
    if (!atlasRt || atlasRt.width !== aw || atlasRt.height !== ah) {
      atlasRt?.dispose();
      atlasRt = new THREE.WebGLRenderTarget(aw, ah, { samples: 4, type: THREE.HalfFloatType });
    }
    const bakeCam = new THREE.OrthographicCamera(-CELL_WU / 2, CELL_WU / 2, CELL_TOP, CELL_BOT, .1, 600);
    bakeCam.position.set(0, Math.sin(pitch) * 200, Math.cos(pitch) * 200);
    bakeCam.lookAt(0, 0, 0); bakeCam.updateProjectionMatrix(); bakeCam.updateMatrixWorld();

    // temporarily hide any live scene objects while baking into atlasRt
    const prevVis = scene.children.filter(o => !o.isLight && o !== key.target).map(o => { const v = o.visible; o.visible = false; return [o, v]; });
    renderer.resetState();
    renderer.setRenderTarget(atlasRt);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, aw, ah);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.setScissorTest(true);

    const cells = [];
    for (let i = 0; i < castSpecs.length; i++) {
      const s = castSpecs[i], j = makeJelly({ ...spec, prop: null, hat: null, extras: [], paints: [], ...s, beh: s.beh ?? 'idle' });
      j.root.position.set(0, 0, 0);
      j.root.rotation.y = (s.dir ?? 0) * Math.PI * 2 / 16;
      scene.add(j.root);
      j.ph = .55; animate(j, 0);
      j.rig.position.y = 0;
      j.rig.scale.set(j.size * .88, j.size * 1.06, j.size * .88);
      j.root.updateMatrixWorld(true);
      applyCelJellyShader(j.body, s.col ?? spec.col, { isRagdoll: false, hlBox: computeViewBounds(j.body) });
      const slotCells = [];
      for (let f = 0; f < framesPerSlot; f++) {
        j.ph = f === 1 ? .04 : .55; // f=0 open eyes, f=1 blink
        animate(j, 0);
        // keep neutral scale/bob in the baked sprite so GPU breathing handles live squash cleanly
        j.rig.position.y = 0;
        j.rig.scale.set(j.size * .88, j.size * 1.06, j.size * .88);
        j.root.updateMatrixWorld(true);
        const idx = i * framesPerSlot + f, cx = idx % cols, cy = Math.floor(idx / cols);
        const vx = cx * CELL_PX, vy = (rows - 1 - cy) * CELL_PX;
        renderer.setViewport(vx, vy, CELL_PX, CELL_PX);
        renderer.setScissor(vx, vy, CELL_PX, CELL_PX);
        renderer.render(scene, bakeCam);
        // GL texture v=0 is bottom; sprite shader flips v via negative height like ragTex
        const u0 = vx / aw, vTop = (vy + CELL_PX) / ah, uw = CELL_PX / aw, vh = -CELL_PX / ah;
        slotCells.push([u0, vTop, uw, vh]);
      }
      cells.push(slotCells);
      scene.remove(j.root);
      j.body.geometry.dispose();
    }
    renderer.setScissorTest(false);
    renderer.setRenderTarget(null);
    renderer.resetState();
    for (const [o, v] of prevVis) o.visible = v;
    return {
      tex: renderer.properties.get(atlasRt.texture).__webglTexture,
      cells,
      worldSpan: CELL_WU,
      // ground origin (0,0,0) sits at (0 - CELL_BOT) / CELL_WU from bottom of cell = (CELL_TOP) / CELL_WU from top
      pivotYFrac: (CELL_TOP + CELL_BOT) / (2 * CELL_WU), // offset of cell centre above ground in world units / CELL_WU
    };
  }

  /* ---------- billiard-sniper launch vector (shared with trajectory preview) ---------- */
  const T = { PUSH: 5.4, SHOT_PUSH: 3.9, YANK: 15, SPIN: 58, SLIDE: 5.2, SMOOSH: .52, TUMBLE: 9.5 };
  let { PUSH, SHOT_PUSH, YANK, TUMBLE } = T;
  const G = -18, SUB = 4;

  // Computes exact world-space launch velocity [vx, vy, vz] given screen hit offset (ex, ey in -1..1) and world shot [sx, sy_h, sz]
  function calcImpulse(ex, ey, shot) {
    const D = new THREE.Vector3(...shot).normalize();
    const edge = Math.min(1.1, Math.hypot(ex, ey));
    // Billiard deflection: hitting left flank (ex < 0) deflects body RIGHT (+x); hitting lower body lifts/tips, hitting upper drives back (-z)
    const deflX = -ex * 1.05;
    const deflZ = -ey * .68;
    // Combine bullet horizontal travel (D.x, D.z) with billiard flank deflection so both perch choice AND edge aim steer the throw
    const horiz = new THREE.Vector3(D.x * .72 + deflX, 0, D.z * .72 + deflZ);
    const hl = horiz.length();
    if (hl > 1.25) horiz.multiplyScalar(1.25 / hl);
    const power = SHOT_PUSH * (.62 + .38 * Math.min(1, edge)) + (PUSH - SHOT_PUSH) * Math.pow(Math.min(1, edge), .85);
    const vx = horiz.x * power;
    const vz = horiz.z * power;
    const vy = 4.2 + 2.8 * Math.min(1, edge) + Math.max(0, -ey) * .9;
    return { vx, vy, vz, edge: Math.min(1, edge), dir: horiz.length() > 1e-3 ? horiz.clone().normalize() : new THREE.Vector3(D.x, 0, D.z).normalize() };
  }

  // Predicts landing point in world units and arc points for UI sniper preview, calibrated to PBD flight + slide
  function predictArc(gx, gy, hitX, hitY, bodyR_px, bodyCy_px, bodyH_px, shot, steps = 14) {
    const ex = Math.max(-1.05, Math.min(1.05, (hitX - gx) / bodyR_px));
    const ey = Math.max(-1.05, Math.min(1.05, (hitY - bodyCy_px) / (bodyH_px * .55)));
    const { vx, vy, vz, edge } = calcImpulse(ex, ey, shot);
    const x0 = gx / U, z0 = (gy - H / 2) / U;
    const tFlight = (2 * vy) / (-G) * .78;
    const travelK = .76; // accounts for PBD cluster damping & air drag
    const pts = [];
    let lx = x0, lz = z0;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, t = u * tFlight;
      const drag = (1 - Math.exp(-.65 * t)) / .65 * travelK;
      const px = x0 + vx * drag, pz = z0 + vz * drag;
      const py = Math.max(0, 4 * u * (1 - u) * (vy * vy / (2 * -G)) * .72);
      pts.push({ sx: px * U, sy: H / 2 + (pz * FS - py * K) * U, gx: px * U, gy: pz * U + H / 2, h: py * U });
      lx = px; lz = pz;
    }
    const endGx = lx * U, endGy = lz * U + H / 2;
    return { pts, endGx, endGy, edge, ex, ey };
  }

  /* ---------- one ragdoll ---------- */
  function spawn({ x: gx, gy, dir, jellySpec, col, hit, shot, firm = .14 }) {
    const fullSpec = { ...spec, prop: null, hat: null, extras: [], paints: [], ...(jellySpec ?? {}), col: col ?? jellySpec?.col ?? spec.col, beh: jellySpec?.beh ?? 'idle' };
    const j = makeJelly(fullSpec); j.ph = .55;
    // Give each eye its own material + texture offset so trauma expressions can deform eyes asymmetrically
    j.eyes.forEach(e => { e.material = e.material.clone(); e.material.map = e.material.map.clone(); e.material.map.needsUpdate = true; });
    j.root.position.set(gx / U, 0, (gy - H / 2) / U); j.root.rotation.y = dir * Math.PI * 2 / 16;
    animate(j, 0);
    j.rig.position.y = 0;
    j.rig.scale.set(j.size * .88, j.size * 1.06, j.size * .88);
    for (const a of j.arms) { a.u.value.set(0, 0, 1, 0); }
    scene.add(j.root); j.root.updateMatrixWorld(true);

    const body = j.body, geo = body.geometry.clone(); body.geometry = geo;
    const pos = geo.attributes.position, nrm = geo.attributes.normal, n = pos.count;
    const armW0 = geo.attributes.armW.array.slice(), side = Float32Array.from({ length: n }, (_, i) => Math.sign(pos.getX(i)));
    const absArm = Float32Array.from(armW0, v => Math.abs(v));
    geo.setAttribute('armW', new THREE.BufferAttribute(new Float32Array(n), 1));
    geo.setAttribute('celArm', new THREE.BufferAttribute(absArm, 1));
    geo.setAttribute('cut', new THREE.BufferAttribute(new Float32Array(n), 1));
    const hlBox = computeViewBounds(body);
    const mw0 = body.matrixWorld, orig0 = v3().setFromMatrixPosition(mw0), wp0 = v3();
    const ry = new Float32Array(n), rny = new Float32Array(n), hlUv0 = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      ry[i] = pos.getY(i) / 1.34; rny[i] = nrm.getY(i);
      wp0.fromBufferAttribute(pos, i).applyMatrix4(mw0).sub(orig0);
      hlUv0[i * 2]     = (wp0.x - hlBox.x) * hlBox.z;
      hlUv0[i * 2 + 1] = ((wp0.y * K - wp0.z * FS) - hlBox.y) * hlBox.w;
    }
    geo.setAttribute('restY', new THREE.BufferAttribute(ry, 1));
    geo.setAttribute('restNY', new THREE.BufferAttribute(rny, 1));
    geo.setAttribute('hlUv0', new THREE.BufferAttribute(hlUv0, 2));
    const mat = body.material;
    geo.setAttribute('crater', new THREE.BufferAttribute(new Float32Array(n), 1));
    geo.setAttribute('restP', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const hole = { uShock: { value: 0 } };
    applyCelJellyShader(body, fullSpec.col, { isRagdoll: true });

    const inv = body.matrixWorld.clone().invert();
    const rest = new Float32Array(n * 3), restN = new Float32Array(n * 3), mw = body.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(mw);
    const p = v3();
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(mw); rest.set([p.x, p.y, p.z], i * 3); geo.attributes.restP.array.set([p.x, p.y, p.z], i * 3);
      p.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize(); restN.set([p.x, p.y, p.z], i * 3);
    }
    let minY = 1e9, maxY = -1e9, cx = 0, cz = 0;
    for (let i = 0; i < n; i++) { minY = Math.min(minY, rest[i * 3 + 1]); maxY = Math.max(maxY, rest[i * 3 + 1]); cx += rest[i * 3]; cz += rest[i * 3 + 2]; }
    cx /= n; cz /= n; const bodyH = maxY - minY;
    let R = 0; for (let i = 0; i < n; i++) R = Math.max(R, Math.hypot(rest[i * 3] - cx, rest[i * 3 + 2] - cz));
    const P = [], NS = 44;
    const dmin = new Float32Array(n).fill(1e9); let cur = 0;
    for (let s = 0; s < NS; s++) {
      P.push([rest[cur * 3], rest[cur * 3 + 1], rest[cur * 3 + 2]]); let best = 0, bd = -1;
      for (let i = 0; i < n; i++) { const dx = rest[i * 3] - P[s][0], dy = rest[i * 3 + 1] - P[s][1], dz = rest[i * 3 + 2] - P[s][2];
        dmin[i] = Math.min(dmin[i], dx * dx + dy * dy + dz * dz); if (dmin[i] > bd) { bd = dmin[i]; best = i; } }
      cur = best;
    }
    for (let k = 0; k < 6; k++) P.push([cx, minY + bodyH * (.12 + k * .15), cz]);
    const np = P.length, x0 = new Float32Array(np * 3), x = new Float32Array(np * 3), v = new Float32Array(np * 3), px = new Float32Array(np * 3);
    P.forEach((q, i) => { x0.set(q, i * 3); x.set(q, i * 3); });
    const RC = bodyH * .62, clusters = [];
    for (let i = 0; i < np; i++) {
      const m = []; for (let k = 0; k < np; k++) { const d = Math.hypot(x0[i * 3] - x0[k * 3], x0[i * 3 + 1] - x0[k * 3 + 1], x0[i * 3 + 2] - x0[k * 3 + 2]); if (d < RC) m.push(k); }
      const c = [0, 0, 0]; for (const k of m) for (let a = 0; a < 3; a++) c[a] += x0[k * 3 + a] / m.length;
      const q = new Float32Array(m.length * 3); m.forEach((k, t) => { for (let a = 0; a < 3; a++) q[t * 3 + a] = x0[k * 3 + a] - c[a]; });
      clusters.push({ m, q, rot: new THREE.Quaternion() });
    }
    const sk = bindPoints(rest, n, x0, np);
    const atts = [];
    for (const o of [...j.eyes, j.acc, ...j.arms.map(a => a.pivot)]) {
      const isEye = j.eyes.includes(o), isAcc = o === j.acc;
      const armObj = j.arms.find(a => a.pivot === o);
      o.updateMatrixWorld(true); const wp = v3(), wq = new THREE.Quaternion(), ws = v3(); o.matrixWorld.decompose(wp, wq, ws);
      scene.attach(o);
      atts.push({
        o, isEye, eyeIdx: j.eyes.indexOf(o), isAcc,
        hold: armObj?.hold ?? null, side: armObj?.side ?? 0,
        q0: wq.clone(), s0: ws.clone(),
        sk: bindPoints(new Float32Array([wp.x, wp.y, wp.z]), 1, x0, np),
      });
    }
    scene.attach(body); body.position.set(0, 0, 0); body.quaternion.identity(); body.scale.set(1, 1, 1); body.updateMatrixWorld(true);
    scene.remove(j.root);
    body.frustumCulled = false;

    const rd = {
      j, body, geo, rest, restN, sk, atts, n, np, x0, x, v, px, clusters, bodyH, R, inv, hole, col: fullSpec.col, armW0, side, mat,
      restN0: restN.slice(), dent: new Float32Array(n * 3), wb: new Float32Array(n), holes: 0, tubes: [], flying: [],
      landed: false, air: 0, firm, alpha: 1, sleep: 0, asleep: false, sinking: false, inBush: null, hidden: false,
      shock: 1, swell: 0, twitchT: 1.1 + Math.random() * .7, dazePh: Math.random() * 6.28, poppedEyes: 0,
    };
    live.push(rd);
    skin(rd);
    return { rd, ...hit2(rd, hit, shot) };
  }

  function bindPoints(pts, n, x0, np) {
    const idx = new Uint8Array(n * 4), w = new Float32Array(n * 4), off = new Float32Array(n * 12);
    const d = new Float32Array(np);
    for (let i = 0; i < n; i++) {
      const near = [-1, -1, -1, -1], nd = [1e9, 1e9, 1e9, 1e9];
      for (let k = 0; k < np; k++) { const dd = Math.hypot(pts[i * 3] - x0[k * 3], pts[i * 3 + 1] - x0[k * 3 + 1], pts[i * 3 + 2] - x0[k * 3 + 2]); d[k] = dd;
        if (dd < nd[3]) { let t = 3; while (t > 0 && dd < nd[t - 1]) { nd[t] = nd[t - 1]; near[t] = near[t - 1]; t--; } nd[t] = dd; near[t] = k; } }
      let sum = 0;
      near.forEach((k, t) => { const ww = 1 / Math.pow(d[k] + .02, 2); idx[i * 4 + t] = k; w[i * 4 + t] = ww; sum += ww;
        for (let a = 0; a < 3; a++) off[i * 12 + t * 3 + a] = pts[i * 3 + a] - x0[k * 3 + a]; });
      for (let t = 0; t < 4; t++) w[i * 4 + t] /= sum;
    }
    return { idx, w, off };
  }

  // Launch an attachment (hat, glasses, held prop, or popped-out eyeball) as a clean rigid 3D body without non-uniform scale shear!
  function launchPiece(rd, obj, D, liftBoost = 1, bounce = .4, isEye = false) {
    obj.updateMatrixWorld(true);
    const wp = v3(), wq = new THREE.Quaternion(), ws = v3();
    obj.matrixWorld.decompose(wp, wq, ws);
    // Compute visual centre of child meshes (e.g. hats sit at y~1.08 above rig origin) so rotation pivots around the hat itself!
    const box = new THREE.Box3().setFromObject(obj);
    const pivotW = box.isEmpty() ? wp.clone() : box.getCenter(v3());
    const g = new THREE.Group();
    g.position.copy(pivotW);
    g.quaternion.copy(wq);
    const uniScale = rd.j.size * .92;
    g.scale.setScalar(uniScale);
    scene.add(g);
    if (obj.parent) obj.parent.remove(obj);
    // Offset obj inside g so its bounding-box centre sits at g's local origin
    const localOff = pivotW.clone().sub(wp).applyQuaternion(wq.clone().invert()).divideScalar(uniScale);
    obj.position.copy(localOff).negate();
    obj.quaternion.identity();
    if (isEye) obj.scale.set(1.25, 1.35, .85);
    else obj.scale.set(1, 1, 1);
    g.add(obj);

    const c = centroid(rd);
    const outw = new THREE.Vector3(pivotW.x - c[0], 0, pivotW.z - c[2]);
    if (outw.lengthSq() > 1e-4) outw.normalize(); else outw.set(Math.random() - .5, 0, .6).normalize();
    const vel = D.clone().multiplyScalar(2.2 + Math.random() * 1.8)
      .addScaledVector(outw, 2.0 + Math.random() * 1.6)
      .add(new THREE.Vector3((Math.random() - .5) * 1.6, (4.4 + Math.random() * 2.4) * liftBoost, (Math.random() - .5) * 1.4));
    const spin = new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize().multiplyScalar(10 + Math.random() * 6);
    rd.flying.push({ g, p: pivotW.clone(), v: vel, w: spin, q: wq.clone(), rest: 0, bounce, floor: .14, born: performance.now() / 1000 });
  }

  // Expressive Happy Tree Friends / Rabbids trauma eyes on hit!
  function applyTraumaEyes(rd, E, X, D) {
    const seg = X ? new THREE.Line3(E, X) : null;
    for (const a of rd.atts) {
      if (!a.isEye || a.free) continue;
      const dEye = seg ? seg.closestPointToPoint(a.o.position, true, v3()).distanceTo(a.o.position) : E.distanceTo(a.o.position);
      // Direct or near-eye hit pops that 3D eyeball clean out of its socket!
      if (dEye < rd.bodyH * .32 && rd.poppedEyes < 1) {
        a.free = true; rd.poppedEyes++;
        launchPiece(rd, a.o, D, 1.25, .52, true);
        continue;
      }
      // Asymmetric cartoon shock: one huge bugged-out eye, one squinted cross-eyed wonky eye!
      const big = a.eyeIdx === 0;
      a.shockScale = big ? [1.48, 1.58, .92] : [.82, .62, .75];
      const map = a.o.material?.map;
      if (map) {
        map.offset.x += (a.eyeIdx === 0 ? .045 : -.055);
        map.offset.y += (a.eyeIdx === 0 ? .03 : -.035);
      }
    }
  }

  const ray = new THREE.Raycaster();
  function nearestVert(rd, p) {
    const a = rd.geo.attributes.position.array; let bd = 1e9, bi = 0;
    for (let i = 0; i < rd.n; i++) { const dx = a[i * 3] - p.x, dy = a[i * 3 + 1] - p.y, dz = a[i * 3 + 2] - p.z, d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; bi = i; } }
    return bi;
  }

  function hit2(rd, hit, shot) {
    ray.setFromCamera(new THREE.Vector2(hit[0] / W * 2 - 1, 1 - hit[1] / H * 2), camera);
    rd.geo.computeBoundingSphere();
    const hits = ray.intersectObject(rd.body, false), q = v3();
    let E, X = null;
    if (hits.length) {
      E = hits[0].point.clone();
      if (hits.length > 1 && hits[hits.length - 1].distance - hits[0].distance > rd.bodyH * .15) X = hits[hits.length - 1].point.clone();
    } else {
      const a = rd.geo.attributes.position.array; let bd = 1e9, bi = 0;
      for (let i = 0; i < rd.n; i++) { q.fromArray(a, i * 3); const d = ray.ray.distanceSqToPoint(q); if (d < bd) { bd = d; bi = i; } }
      E = v3().fromArray(a, bi * 3);
    }
    const D = new THREE.Vector3(...shot).normalize();
    const iE = nearestVert(rd, E), Er = v3().fromArray(rd.rest, iE * 3);
    const Xr = X ? v3().fromArray(rd.rest, nearestVert(rd, X) * 3) : null;
    const into = Xr && Xr.distanceTo(Er) > 1e-3 ? Xr.clone().sub(Er).normalize() : v3().fromArray(rd.restN0, iE * 3).negate();
    const rE = rd.bodyH * .38, rX = rd.bodyH * .42;
    const cr = rd.geo.attributes.crater.array;
    // Compute rest-space centre so opposing scoops never poke through each other
    const restCen = v3();
    for (let i = 0; i < rd.n; i++) { restCen.x += rd.rest[i * 3]; restCen.y += rd.rest[i * 3 + 1]; restCen.z += rd.rest[i * 3 + 2]; }
    restCen.multiplyScalar(1 / rd.n);

    // Smooth, noise-free "melon-baller" solid scoop: watertight 4x MSAA edges, zero torn-paper aliasing!
    const wound = (C, dir, rc, depth) => {
      for (let i = 0; i < rd.n; i++) {
        q.fromArray(rd.rest, i * 3);
        const d = q.distanceTo(C);
        if (d > rc * 1.35) continue;
        const u = Math.min(1, d / rc);
        // Smooth C2 quintic-like bell curve for plump rounded gummy lip
        const f = u < 1 ? (1 - u * u) * (1 - u * u) : 0;
        const rim = Math.min(1, Math.max(0, (1.35 - d / rc) / .55));
        rd.wb[i] = Math.max(rd.wb[i], rim);
        if (f > 0) {
          // Cap inward dent so opposing entry/exit wounds never self-intersect
          const curX = rd.rest[i * 3] + rd.dent[i * 3];
          const curY = rd.rest[i * 3 + 1] + rd.dent[i * 3 + 1];
          const curZ = rd.rest[i * 3 + 2] + rd.dent[i * 3 + 2];
          const toCen = (restCen.x - curX) * dir.x + (restCen.y - curY) * dir.y + (restCen.z - curZ) * dir.z;
          const maxStep = Math.max(0, toCen + rd.bodyH * .08);
          const k = Math.min(depth * f, maxStep);
          for (let a = 0; a < 3; a++) {
            const dk = dir.getComponent(a) * k;
            rd.dent[i * 3 + a] += dk;
            for (let t = 0; t < 4; t++) rd.sk.off[i * 12 + t * 3 + a] += dk;
          }
          cr[i] = Math.max(cr[i], Math.min(1, f * 1.15));
        }
      }
    };
    wound(Er, into, rE * 1.25, rE * .72);
    if (Xr) wound(Xr, into.clone().negate(), rX * 1.28, rX * .76);
    rd.geo.attributes.crater.needsUpdate = true;

    const tmp = new THREE.BufferGeometry(), dp = new Float32Array(rd.n * 3);
    for (let i = 0; i < rd.n * 3; i++) dp[i] = rd.rest[i] + rd.dent[i];
    tmp.setAttribute('position', new THREE.BufferAttribute(dp, 3)); tmp.setIndex(rd.geo.index); tmp.computeVertexNormals();
    // Soften normals slightly across the scoop lip for clean, simplified cartoon gloss
    const tn = tmp.attributes.normal.array;
    const ix = rd.geo.index.array, smoothN = tn.slice();
    for (let pass = 0; pass < 2; pass++) {
      const accN = new Float32Array(rd.n * 3);
      for (let t = 0; t < ix.length; t += 3) {
        const i0 = ix[t], i1 = ix[t + 1], i2 = ix[t + 2];
        for (let a = 0; a < 3; a++) {
          const avg = smoothN[i0 * 3 + a] + smoothN[i1 * 3 + a] + smoothN[i2 * 3 + a];
          accN[i0 * 3 + a] += avg; accN[i1 * 3 + a] += avg; accN[i2 * 3 + a] += avg;
        }
      }
      for (let i = 0; i < rd.n; i++) {
        if (!rd.wb[i]) continue;
        q.fromArray(accN, i * 3);
        if (q.lengthSq() > 1e-6) { q.normalize(); smoothN.set([q.x, q.y, q.z], i * 3); }
      }
    }
    for (let i = 0; i < rd.n; i++) {
      if (!rd.wb[i]) continue; const b = rd.wb[i];
      for (let a = 0; a < 3; a++) rd.restN[i * 3 + a] = rd.restN0[i * 3 + a] + (smoothN[i * 3 + a] - rd.restN0[i * 3 + a]) * b;
      q.fromArray(rd.restN, i * 3).normalize(); rd.restN.set([q.x, q.y, q.z], i * 3);
    }
    tmp.dispose();
    rd.holes++;

    // Trauma eyes + flying hats/accessories + severed arms/dropped drinks!
    applyTraumaEyes(rd, E, X, D);
    const c = centroid(rd), [hx, hy] = toScreen(E), [ox, oy] = toScreen(new THREE.Vector3(...c));
    const ex = Math.max(-1.1, Math.min(1.1, (hx - ox) / (rd.R * U)));
    const ey = Math.max(-1.1, Math.min(1.1, (hy - oy) / (rd.bodyH * .55 * U)));

    for (const a of rd.atts) {
      if (a.free) continue;
      if (a.isAcc && a.o.children.length && (ey < .15 || Math.hypot(ex, ey) > .38 || rd.holes > 1)) {
        a.free = true;
        launchPiece(rd, a.o, D, 1.18, .36);
      } else if (a.side) {
        const S = a.o.position, dS = X ? new THREE.Line3(E, X).closestPointToPoint(S, true, v3()).distanceTo(S) : E.distanceTo(S);
        if (dS < rd.bodyH * .24) {
          popArm(rd, a, D);
        } else if (a.hold && a.hold.children.length && !a.droppedProp && (Math.hypot(ex, ey) > .32 || rd.holes > 1)) {
          // Knock held drink/ice-cream flying out of its stubby hand!
          a.droppedProp = true;
          launchPiece(rd, a.hold, D, 1.1, .38);
        }
      }
    }

    // Billiard-sniper impulse + taffy stretch yank on hit cluster
    const { vx, vy, vz, edge, dir: mv } = calcImpulse(ex, ey, shot);
    const RL = rd.bodyH * .46, yank = new Float32Array(rd.np * 3), mean = [0, 0, 0];
    for (let k = 0; k < rd.np; k++) {
      q.fromArray(rd.x, k * 3); const near = Math.exp(-((q.distanceTo(E) / RL) ** 2));
      // Radial hydrostatic puff outward from wound + pull along bullet
      const rad = q.clone().sub(E); if (rad.lengthSq() > 1e-5) rad.normalize();
      for (let a = 0; a < 3; a++) {
        yank[k * 3 + a] = near * (YANK * D.getComponent(a) + 4.5 * rad.getComponent(a));
        mean[a] += yank[k * 3 + a] / rd.np;
      }
    }
    const tipAmt = TUMBLE * (.35 + .65 * edge);
    const tip = new THREE.Vector3(0, 1, 0).cross(mv).multiplyScalar(tipAmt)
      .add(new THREE.Vector3(0, (ex >= 0 ? -1 : 1) * tipAmt * .65, 0));
    const cv = new THREE.Vector3(...c);
    for (let k = 0; k < rd.np; k++) {
      q.fromArray(rd.x, k * 3).sub(cv); const tv = tip.clone().cross(q);
      rd.v[k * 3] = rd.v[k * 3] * .35 + vx + tv.x + yank[k * 3] - mean[0];
      rd.v[k * 3 + 1] = Math.max(0, rd.v[k * 3 + 1] * .25) + vy + tv.y + yank[k * 3 + 1] - mean[1];
      rd.v[k * 3 + 2] = rd.v[k * 3 + 2] * .35 + vz + tv.z + yank[k * 3 + 2] - mean[2];
    }
    rd.shock = 1;
    rd.asleep = false; rd.sleep = 0; rd.edge = edge; rd.landed = false; rd.air = 0; rd.lt = 0;
    skin(rd);
    const P = X ?? E;
    return { point: P, entry: E, screen: toScreen(P), out: D.clone(), edge, through: !!X };
  }

  function popArm(rd, a, D) {
    const cr = rd.geo.attributes.crater.array, map = new Int32Array(rd.n).fill(-1); let m = 0;
    const S = a.o.position.clone();
    // Compute shoulder centre in rest space so we can smoothly tuck the severed arm stub inward (watertight, no discard!)
    const shC = v3(); let shN = 0;
    for (let i = 0; i < rd.n; i++) {
      if (rd.side[i] !== a.side) continue;
      if (rd.armW0[i] > .10 && rd.armW0[i] <= .35) { shC.x += rd.rest[i * 3]; shC.y += rd.rest[i * 3 + 1]; shC.z += rd.rest[i * 3 + 2]; shN++; }
      if (rd.armW0[i] > .35) map[i] = m++;
    }
    if (!m) return;
    if (shN) shC.multiplyScalar(1 / shN); else shC.copy(S);

    const sub = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(rd.geo.attributes)) {
      const k = attr.itemSize, arr = new Float32Array(m * k);
      for (let i = 0; i < rd.n; i++) if (map[i] >= 0) for (let c = 0; c < k; c++) arr[map[i] * k + c] = attr.array[i * k + c];
      if (name === 'position') for (let i = 0; i < m; i++) { arr[i * 3] -= S.x; arr[i * 3 + 1] -= S.y; arr[i * 3 + 2] -= S.z; }
      sub.setAttribute(name, new THREE.BufferAttribute(arr, k));
    }
    const ix = rd.geo.index.array, tri = [];
    for (let t = 0; t < ix.length; t += 3) { const i0 = map[ix[t]], i1 = map[ix[t + 1]], i2 = map[ix[t + 2]]; if (i0 >= 0 && i1 >= 0 && i2 >= 0) tri.push(i0, i1, i2); }
    sub.setIndex(tri);
    // Tuck severed arm vertices cleanly into the shoulder stub on the main body (zero jagged cut edges!)
    for (let i = 0; i < rd.n; i++) {
      if (rd.side[i] !== a.side || rd.armW0[i] <= .18) continue;
      const pull = Math.min(1, (rd.armW0[i] - .18) / .35);
      for (let ax = 0; ax < 3; ax++) {
        const target = shC.getComponent(ax);
        const cur = rd.rest[i * 3 + ax] + rd.dent[i * 3 + ax];
        const dk = (target - cur) * pull * .92;
        rd.dent[i * 3 + ax] += dk;
        for (let t = 0; t < 4; t++) rd.sk.off[i * 12 + t * 3 + ax] += dk;
      }
      cr[i] = Math.max(cr[i], pull * .65);
    }
    rd.geo.attributes.crater.needsUpdate = true;

    const mesh = new THREE.Mesh(sub, rd.mat); mesh.frustumCulled = false;
    const g = new THREE.Group(); g.position.copy(S); g.add(mesh); scene.add(g); g.updateMatrixWorld(true); g.attach(a.o);
    a.free = true;
    const outw = new THREE.Vector3(S.x - centroid(rd)[0], 0, S.z - centroid(rd)[2]).normalize();
    rd.flying.push({ g, p: S.clone(), v: D.clone().multiplyScalar(4.2).addScaledVector(outw, 2.8).add(new THREE.Vector3(0, 4.8, 0)),
      w: new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize().multiplyScalar(14), q: new THREE.Quaternion(), rest: 0, bounce: .38, floor: .12, born: performance.now() / 1000 });
  }

  // Triggered when a jelly is about to burst: launch any remaining 3D hat, prop, and eyeballs onto the sand as persistent 3D debris!
  function burstDebris(rd, shot) {
    const D = new THREE.Vector3(...(shot ?? [0, -.5, -1])).normalize();
    for (const a of rd.atts) {
      if (a.free) continue;
      if (a.isAcc && a.o.children.length) { a.free = true; launchPiece(rd, a.o, D, 1.3, .36); }
      else if (a.side && a.hold && a.hold.children.length && !a.droppedProp) { a.droppedProp = true; launchPiece(rd, a.hold, D, 1.2, .4); }
    }
    for (const f of rd.flying) { f.born = performance.now() / 1000; orphans.push(f); }
    rd.flying.length = 0;
  }

  /* ---------- simulation ---------- */
  const L = v3(), om = v3(), vc = v3(), r = v3(), w = v3();
  function settle(rd, h) {
    const { x, v, np } = rd; let low = 1e9;
    c.set(0, 0, 0); vc.set(0, 0, 0);
    for (let k = 0; k < np; k++) { low = Math.min(low, x[k * 3 + 1]); c.x += x[k * 3] / np; c.y += x[k * 3 + 1] / np; c.z += x[k * 3 + 2] / np;
      vc.x += v[k * 3] / np; vc.y += v[k * 3 + 1] / np; vc.z += v[k * 3 + 2] / np; }
    // Wait until the body's centre of mass actually descends onto the sand (not a single tumbling rim particle grazing early!)
    if (low > .03 || c.y > rd.bodyH * .44 || rd.sinking || rd.air < .22) return;
    rd.landed = true; rd.lt += h;
    L.set(0, 0, 0); let I = 0;
    for (let k = 0; k < np; k++) { r.set(x[k * 3] - c.x, x[k * 3 + 1] - c.y, x[k * 3 + 2] - c.z); w.set(v[k * 3] - vc.x, v[k * 3 + 1] - vc.y, v[k * 3 + 2] - vc.z);
      L.add(r.clone().cross(w)); I += r.lengthSq(); }
    om.copy(L).multiplyScalar(1 / (I + 1e-9));
    const kr = rd.lt > .28 ? 1 : 1 - Math.exp(-T.SPIN * h), kv = 1 - Math.exp(-T.SLIDE * h);
    for (let k = 0; k < np; k++) { r.set(x[k * 3] - c.x, x[k * 3 + 1] - c.y, x[k * 3 + 2] - c.z); w.copy(om).cross(r);
      v[k * 3] -= kr * w.x + kv * vc.x; v[k * 3 + 1] -= kr * w.y; v[k * 3 + 2] -= kr * w.z + kv * vc.z; }
  }

  const A = [v3(), v3(), v3()], c = v3(), t = v3();
  function step(dt, world) {
    if (dt <= 0) return;
    const h = dt / SUB;
    for (const rd of live) {
      rd.shock = Math.max(0, rd.shock - dt * 11);
      rd.hole.uShock.value = Math.max(rd.shock, rd.swell * 1.25);
      rd.dazePh += dt * 5.5;

      // Dazed Rabbids twitch when wounded and exposed on open sand!
      if (rd.asleep && !rd.inBush && !rd.sinking && rd.swell === 0) {
        rd.twitchT -= dt;
        if (rd.twitchT <= 0) {
          rd.twitchT = 1.25 + Math.random() * 1.1;
          rd.asleep = false; rd.sleep = .25;
          for (let k = 0; k < rd.np; k++) {
            rd.v[k * 3] += (Math.random() - .5) * 1.5;
            rd.v[k * 3 + 1] += .6 + Math.random() * 1.1;
            rd.v[k * 3 + 2] += (Math.random() - .5) * 1.5;
          }
          rd.justTwitched = true;
        }
      }

      if (rd.asleep && rd.swell === 0) { world?.(rd); stepFlying(rd.flying, dt); continue; }
      const { x, v, px, np } = rd; rd.air += dt;
      for (let s = 0; s < SUB; s++) {
        for (let k = 0; k < np; k++) { v[k * 3 + 1] += G * h; for (let a = 0; a < 3; a++) px[k * 3 + a] = x[k * 3 + a] + v[k * 3 + a] * h; }
        collide(rd);
        const acc = new Float32Array(np * 3), cnt = new Float32Array(np);
        for (const cl of rd.clusters) {
          c.set(0, 0, 0); for (const k of cl.m) { c.x += px[k * 3]; c.y += px[k * 3 + 1]; c.z += px[k * 3 + 2]; } c.multiplyScalar(1 / cl.m.length);
          A[0].set(0, 0, 0); A[1].set(0, 0, 0); A[2].set(0, 0, 0);
          cl.m.forEach((k, i) => { const dx = px[k * 3] - c.x, dy = px[k * 3 + 1] - c.y, dz = px[k * 3 + 2] - c.z;
            A[0].x += dx * cl.q[i * 3]; A[0].y += dy * cl.q[i * 3]; A[0].z += dz * cl.q[i * 3];
            A[1].x += dx * cl.q[i * 3 + 1]; A[1].y += dy * cl.q[i * 3 + 1]; A[1].z += dz * cl.q[i * 3 + 1];
            A[2].x += dx * cl.q[i * 3 + 2]; A[2].y += dy * cl.q[i * 3 + 2]; A[2].z += dz * cl.q[i * 3 + 2]; });
          extractRotation(A, cl.rot, 2);
          cl.m.forEach((k, i) => { t.set(cl.q[i * 3], cl.q[i * 3 + 1], cl.q[i * 3 + 2]).applyQuaternion(cl.rot).add(c);
            acc[k * 3] += t.x - px[k * 3]; acc[k * 3 + 1] += t.y - px[k * 3 + 1]; acc[k * 3 + 2] += t.z - px[k * 3 + 2]; cnt[k]++; });
        }
        const fm = rd.firm * (rd.landed ? T.SMOOSH : 1);
        for (let k = 0; k < np; k++) for (let a = 0; a < 3; a++) px[k * 3 + a] += fm * acc[k * 3 + a] / cnt[k];
        collide(rd);
        const damp = Math.exp(-.42 * h);
        for (let k = 0; k < np * 3; k++) { v[k] = (px[k] - x[k]) / h * damp; x[k] = px[k]; }
        settle(rd, h);
      }
      world?.(rd); stepFlying(rd.flying, dt);
      let mv = 0; for (let k = 0; k < np * 3; k++) mv = Math.max(mv, Math.abs(v[k]));
      rd.sleep = mv < (rd.lt > .28 ? .15 : .06) ? rd.sleep + dt : 0;
      if (rd.sleep > .65 && !rd.sinking && rd.swell === 0) rd.asleep = true;
      skin(rd);
    }
    // Step persistent knocked-off hats/props/eyeballs on the sand and expire old ones cleanly
    const nowS = performance.now() / 1000;
    stepFlying(orphans, dt);
    for (let i = orphans.length - 1; i >= 0; i--) {
      const age = nowS - orphans[i].born;
      if (age > 17) {
        const s = Math.max(0, 1 - (age - 17) / 1.5);
        orphans[i].g.scale.setScalar(s);
        if (s <= 0.01) { scene.remove(orphans[i].g); orphans.splice(i, 1); }
      }
    }
  }

  function collide(rd) {
    const { x, px, np } = rd;
    for (let k = 0; k < np; k++) {
      if (rd.sinking) continue;
      if (px[k * 3 + 1] < 0) { px[k * 3 + 1] = 0; px[k * 3] = x[k * 3] + (px[k * 3] - x[k * 3]) * .88; px[k * 3 + 2] = x[k * 3 + 2] + (px[k * 3 + 2] - x[k * 3 + 2]) * .88; }
    }
  }

  const tq = v3(), acc = v3(), cTmp = v3();
  function skinPoint(rd, sk, i, out) {
    out.set(0, 0, 0);
    for (let t = 0; t < 4; t++) { const k = sk.idx[i * 4 + t], w = sk.w[i * 4 + t];
      tq.set(sk.off[i * 12 + t * 3], sk.off[i * 12 + t * 3 + 1], sk.off[i * 12 + t * 3 + 2]).applyQuaternion(rd.clusters[k].rot);
      out.x += w * (rd.x[k * 3] + tq.x); out.y += w * (rd.x[k * 3 + 1] + tq.y); out.z += w * (rd.x[k * 3 + 2] + tq.z); }
    return out;
  }
  function skinMesh(rd, m, swellScale, cen) {
    const pos = m.geo.attributes.position.array, nrm = m.geo.attributes.normal.array;
    for (let i = 0; i < m.n; i++) {
      skinPoint(rd, m.sk, i, acc);
      if (swellScale > 1.001) {
        acc.x = cen.x + (acc.x - cen.x) * swellScale;
        acc.y = cen.y + (acc.y - cen.y) * (1 + (swellScale - 1) * .85);
        acc.z = cen.z + (acc.z - cen.z) * swellScale;
      }
      pos[i * 3] = acc.x; pos[i * 3 + 1] = acc.y; pos[i * 3 + 2] = acc.z;
      tq.fromArray(m.restN, i * 3).applyQuaternion(rd.clusters[m.sk.idx[i * 4]].rot); nrm[i * 3] = tq.x; nrm[i * 3 + 1] = tq.y; nrm[i * 3 + 2] = tq.z;
    }
    m.geo.attributes.position.needsUpdate = true; m.geo.attributes.normal.needsUpdate = true;
  }
  function skin(rd) {
    const cc = centroid(rd); cTmp.set(cc[0], cc[1], cc[2]);
    // Hydrostatic puff right after impact + pre-pop overpressure ballooning!
    const swellScale = 1 + rd.shock * .08 + rd.swell * .32;
    skinMesh(rd, rd, swellScale, cTmp);
    for (const tb of rd.tubes) skinMesh(rd, tb, swellScale, cTmp);
    for (const a of rd.atts) {
      if (a.free) continue;
      skinPoint(rd, a.sk, 0, a.o.position);
      if (swellScale > 1.001) a.o.position.sub(cTmp).multiplyScalar(swellScale).add(cTmp);
      a.o.quaternion.copy(a.q0).premultiply(rd.clusters[a.sk.idx[0]].rot);
      if (a.isEye) {
        // Initial 0..100ms giant cartoon bug-eye frame -> settles into wonky dizzy eyes!
        const bug = Math.max(rd.shock, rd.swell * 1.2);
        const [sx, sy, sz] = a.shockScale ?? [1, 1, 1];
        const wob = .04 * Math.sin(rd.dazePh + a.eyeIdx * 2.4);
        const kx = sx * (1 - bug) + 1.62 * bug + wob;
        const ky = sy * (1 - bug) + 1.68 * bug - wob;
        const kz = sz * (1 - bug) + 1.05 * bug;
        a.o.scale.set(a.s0.x * kx, a.s0.y * ky, a.s0.z * kz);
      }
    }
  }

  const dq = new THREE.Quaternion();
  function stepFlying(list, dt) {
    for (const f of list) {
      if (f.rest > .5) continue;
      f.v.y += G * dt; f.p.addScaledVector(f.v, dt);
      const fl = f.floor ?? .12;
      if (f.p.y < fl) {
        f.p.y = fl;
        if (f.v.y < 0) f.v.y *= -(f.bounce ?? .38);
        f.v.x *= .68; f.v.z *= .68; f.w.multiplyScalar(.58);
      }
      const wl = f.w.length(); if (wl > 1e-4) { dq.setFromAxisAngle(t.copy(f.w).multiplyScalar(1 / wl), wl * dt); f.q.premultiply(dq); }
      f.rest = f.v.length() < .18 && f.p.y <= fl + .02 ? f.rest + dt : 0;
      f.g.position.copy(f.p); f.g.quaternion.copy(f.q);
    }
  }

  function bore(rd, E, X, rE, rX, seed) {
    const D = X.clone().sub(E), len = D.length(); D.normalize();
    const u = Math.abs(D.y) < .9 ? new THREE.Vector3(0, 1, 0).cross(D).normalize() : new THREE.Vector3(1, 0, 0).cross(D).normalize(), w = D.clone().cross(u);
    const L = 14, S = 20, n = (L + 1) * S, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), ins = new Float32Array(n), idx = [], p = v3(), lp = v3();
    for (let l = 0; l <= L; l++) for (let s = 0; s < S; s++) {
      const tt = -.2 + 1.4 * l / L, a = s / S * Math.PI * 2, i = l * S + s;
      const r = rE * 1.12 * (1 + .06 * Math.sin(a * 3 + seed) * Math.sin(a * 5 + tt * 7 + seed));
      const dx = Math.cos(a), dy = Math.sin(a);
      p.copy(E).addScaledVector(D, tt * len).addScaledVector(u, dx * r).addScaledVector(w, dy * r); pos.set([p.x, p.y, p.z], i * 3);
      nrm.set([-(u.x * dx + w.x * dy), -(u.y * dx + w.y * dy), -(u.z * dx + w.z * dy)], i * 3);
      lp.copy(p).applyMatrix4(rd.inv); ins[i] = Math.min(lp.y, 1.34 - lp.y, rAt(lp.y) - Math.hypot(lp.x, lp.z));
      if (l < L) { const s1 = (s + 1) % S, a0 = i, b0 = l * S + s1, c0 = (l + 1) * S + s, d0 = (l + 1) * S + s1; idx.push(a0, c0, b0, b0, c0, d0); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm.slice(), 3));
    geo.setAttribute('inside', new THREE.BufferAttribute(ins, 1)); geo.setIndex(idx);
    const inC = new THREE.Color(rd.col).offsetHSL(0, .06, .08), deepC = new THREE.Color(rd.col).offsetHSL(0, .14, -.22), vc = new Float32Array(n * 3), cc = new THREE.Color();
    for (let l = 0; l <= L; l++) { const tt = Math.min(1, Math.max(0, -.2 + 1.4 * l / L)), d = Math.pow(Math.sin(Math.PI * tt), .6); cc.copy(inC).lerp(deepC, d);
      for (let s2 = 0; s2 < S; s2++) vc.set([cc.r, cc.g, cc.b], (l * S + s2) * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(vc, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, envMapIntensity: .35, side: THREE.DoubleSide });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute float inside;\nvarying float vIn;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vIn = inside;');
      sh.fragmentShader = 'varying float vIn;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n  if (vIn < 0.) discard;');
    };
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; scene.add(mesh);
    rd.tubes.push({ mesh, geo, n, restN: nrm, sk: bindPoints(pos, n, rd.x0, rd.np) });
    const h = rd.holes++; rd.hole.uHA.value[h].copy(E); rd.hole.uHB.value[h].copy(X); rd.hole.uHR.value[h].set(rE, rX, 1);
  }

  function centroid(rd) { const c = [0, 0, 0]; for (let k = 0; k < rd.np; k++) for (let a = 0; a < 3; a++) c[a] += rd.x[k * 3 + a] / rd.np; return c; }
  function screenBox(rd) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const p = v3();
    for (let k = 0; k < rd.np; k++) { p.fromArray(rd.x, k * 3); const [sx, sy] = toScreen(p); x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); }
    const m = rd.bodyH * U * .48; x0 -= m; y0 -= m; x1 += m; y1 += m;
    const fm = U * 1.15; // generous margin for wide sun-hat brims & spinning props
    for (const f of rd.flying) { const [sx, sy] = toScreen(f.p); x0 = Math.min(x0, sx - fm); x1 = Math.max(x1, sx + fm); y0 = Math.min(y0, sy - fm); y1 = Math.max(y1, sy + fm); }
    return [Math.max(0, x0), Math.max(0, y0), Math.min(W, x1), Math.min(H, y1)];
  }
  function orphanBoxes() {
    if (!orphans.length) return [];
    const fm = U * 1.15;
    const boxes = orphans.map(f => {
      const [sx, sy] = toScreen(f.p);
      return [Math.max(0, sx - fm), Math.max(0, sy - fm), Math.min(W, sx + fm), Math.min(H, sy + fm)];
    });
    // Merge any overlapping boxes so adjacent landed props never double-composite
    for (let merged = true; merged;) {
      merged = false;
      for (let i = 0; i < boxes.length && !merged; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], b = boxes[j];
          if (a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]) {
            a[0] = Math.min(a[0], b[0]); a[1] = Math.min(a[1], b[1]);
            a[2] = Math.max(a[2], b[2]); a[3] = Math.max(a[3], b[3]);
            boxes.splice(j, 1); merged = true; break;
          }
        }
      }
    }
    return boxes;
  }
  function nearest(rd, sx, sy) { let bd = 1e9; const p = v3(); for (let k = 0; k < rd.np; k++) { p.fromArray(rd.x, k * 3); const [x, y] = toScreen(p); bd = Math.min(bd, Math.hypot(x - sx, y - sy)); } return bd; }
  function remove(rd) {
    const i = live.indexOf(rd); if (i >= 0) live.splice(i, 1);
    scene.remove(rd.body); for (const a of rd.atts) if (!a.free) scene.remove(a.o); rd.geo.dispose();
    for (const tb of rd.tubes) { scene.remove(tb.mesh); tb.geo.dispose(); tb.mesh.material.dispose(); }
    for (const f of rd.flying) scene.remove(f.g);
  }
  function clear() {
    for (const rd of [...live]) remove(rd);
    for (const f of orphans) scene.remove(f.g);
    orphans.length = 0;
  }

  function render() {
    if (!live.length && !orphans.length) return null;
    renderer.resetState();
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(true, true, false);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.resetState();
    return renderer.properties.get(rt.texture).__webglTexture;
  }
  return {
    tune: T, setTune(o) { Object.assign(T, o); ({ PUSH, SHOT_PUSH, YANK, TUMBLE } = T); },
    setView, bakeAtlas, predictArc, spawn, hit: hit2, burstDebris, skin, step, render, remove, clear,
    centroid, screenBox, orphanBoxes, nearest, toScreen,
    get live() { return live; }, get orphans() { return orphans; }, get U() { return U; },
  };
}

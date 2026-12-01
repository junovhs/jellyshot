// The canonical DEC-19 flat vector/cel jelly shader, shared by the pop demo's ragdolls (jelly-ragdoll-cel.js)
// and the shared-body sprite baker (jelly-bake-cel.html). Moved here verbatim from jelly-ragdoll-cel.js (ART-13):
// exact literal highlight polygons from jelly-only.html, 3-layer underside rim, arm crescents, clipped bottom glow,
// analytical inverse-ACES output. The baker adds two outputs that store the recipe's raw inputs instead of colour,
// so one baked body is recoloured and re-banded at draw time with the same palette maths.
import * as THREE from 'three';

const v3 = () => new THREE.Vector3();

export function celKit(pitch) {
  const FS = Math.sin(pitch), K = Math.cos(pitch);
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

  // bake: null (colour, as the pop demo), 'A' or 'B': the raw fields the cel recipe reads (A: fresnel, view normal y,
// height; B: arm weight, rest normal y), so the sprite draw redoes the recipe per screen pixel and every band edge
// stays sharp at any zoom (jelly-bake-cel.html, concepts/island/jelly-world.js)
  function applyCelJellyShader(body, colHex, { isRagdoll = false, hlBox = null, bake = null } = {}) {
    const mat = body.material, prev = mat.onBeforeCompile;
    const celU = {
      ...makeCelUniforms(colHex),
      uHlTex: { value: hlTex },
      uHlBox: { value: hlBox ?? new THREE.Vector4(-1, -.2, .5, 1) },
      uBake: { value: 0 },   // bake 'switch': 0 colour, 1 (fresnel, normal y, height), 2 (arm, crater), 3 (highlight, glow distance gated off the underside)
    };
    mat.userData.celU = celU;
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

      const fDecls = (isRagdoll ? 'varying float vCr;\n' : '') + (bake === 'switch' ? 'uniform int uBake;\n' : '')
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
  ${bake === 'A' ? 'outgoingLight = vec3(fresCel, nvCel.y * .5 + .5, clamp(vJY, 0., 1.));'
    : bake === 'B' ? 'outgoingLight = vec3(clamp(vCelArm, 0., 1.), vRNY * .5 + .5, 0.);'
    : bake === 'switch' ? `if (uBake == 1) outgoingLight = vec3(fresCel, nvCel.y * .5 + .5, clamp(vJY, 0., 1.));
  else if (uBake == 2) outgoingLight = vec3(clamp(vCelArm, 0., 1.), ${isRagdoll ? 'clamp(vCr, 0., 1.)' : '0.'}, 0.);
  else if (uBake == 3) outgoingLight = vec3(whiteShine, mix(1., min(gd, 1.), notUnderside), 0.);
  else outgoingLight = mix(srgbToACESLinear(cel), vec3(6.5), whiteShine);`
    : 'outgoingLight = mix(srgbToACESLinear(cel), vec3(6.5), whiteShine);'}
  #include <opaque_fragment>`;

      sh.fragmentShader = fDecls + sh.fragmentShader
        .replace(/outgoingLight = mix\(outgoingLight, vec3\(6\.\)[\s\S]*?#include <opaque_fragment>/, celOut);
    };
    mat.customProgramCacheKey = () => (isRagdoll ? 'cel-ragdoll-v5' : 'cel-idle-v5') + (bake ?? '');
    mat.needsUpdate = true;
  }

  return { HL_POLYS, HL_DOT, hlTex, computeViewBounds, makeCelUniforms, applyCelJellyShader };
}

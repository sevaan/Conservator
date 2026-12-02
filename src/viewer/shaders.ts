// GLSL for the painted surface and the gilded frame. Both share one
// description of the studio's light so they always agree.

/** The lamp, the room's fill, and what the room looks like in a reflection. */
const STUDIO = /* glsl */ `
const float PI = 3.14159265;

uniform vec3 uLampPos;
uniform vec3 uLampColor;
uniform vec3 uAmbient;
uniform float uLampRef2;
uniform float uFalloff;
uniform float uRaking;
uniform vec3 uEye;

float ggx(float ndh, float a) {
  float a2 = a * a;
  float d = ndh * ndh * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}

float visibility(float ndl, float ndv, float a) {
  float k = a * 0.5;
  return 0.25 / ((ndl * (1.0 - k) + k) * (ndv * (1.0 - k) + k));
}

vec3 fresnel(vec3 f0, float c) {
  return f0 + (1.0 - f0) * pow(1.0 - c, 5.0);
}

// A tall north window up and to the left behind the viewer, a pale ceiling,
// a dark floor. Only ever seen reflected in varnish and gold.
vec3 studio(vec3 d, float rough) {
  float soft = mix(0.03, 0.5, rough);
  vec3 room = mix(vec3(0.035, 0.03, 0.027), vec3(0.26, 0.25, 0.235), smoothstep(-0.7, 0.9, d.y));
  room += vec3(0.10, 0.085, 0.06) * smoothstep(0.2, 1.0, d.x) * (1.0 - uRaking * 0.7);

  vec3 w = normalize(vec3(-0.6, 0.4, 0.69));
  vec3 wx = normalize(cross(vec3(0.0, 1.0, 0.0), w));
  vec3 wy = cross(w, wx);
  float facing = dot(d, w);
  vec2 q = vec2(dot(d, wx), dot(d, wy)) / max(facing, 1e-3);
  vec2 ext = vec2(0.3, 0.55);
  vec2 e = smoothstep(ext + soft, ext - soft, abs(q));
  // Glazing bars, lost when the reflection is rough.
  float bars = mix(1.0 - 0.5 * smoothstep(0.035, 0.0, abs(fract(q.y * 1.6 + 0.5) - 0.5) / 1.6), 1.0, smoothstep(0.1, 0.3, rough));
  vec3 window = vec3(0.82, 0.92, 1.0) * 4.5 * e.x * e.y * bars * step(0.0, facing) * (1.0 - uRaking * 0.85);
  return room * (1.0 - uRaking * 0.6) + window;
}

float lampFalloff(float d2) {
  return pow(uLampRef2 / d2, uFalloff);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

export const PAINTING_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;

void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const PAINTING_FRAGMENT = /* glsl */ `
precision highp float;
${STUDIO}

uniform sampler2D map;        // this tile of the museum photograph
uniform vec4 uTileRect;       // where the tile sits in the image: x, y, w, h
uniform vec2 uTexel;          // one texel of this tile, in its own uv
uniform float uTexelWorld;    // and in world units

uniform sampler2D uRelief;    // lean in rg, height in b, whole picture
uniform vec2 uReliefTexel;
uniform sampler2D uCracks;    // generated craquelure field, repeating
uniform mat3 uTilt;           // the painting's rotation
uniform float uAspect;
uniform vec2 uSizeCm;
uniform float uThreads;       // threads per cm; 0 for a panel
uniform vec2 uCrackCellCm;
uniform float uCrackAmount;
uniform float uCrackCells;
uniform float uLip;           // height of the frame's sight edge; 0 unframed
uniform float uGloss;         // varnish roughness
uniform float uReliefGain;
uniform float uFineGain;

varying vec2 vUv;
varying vec3 vWorld;

float lightness(vec3 c) {
  return sqrt(dot(c, vec3(0.2126, 0.7152, 0.0722)));
}

// Plain-weave canvas showing through the paint, or the grain of a panel.
vec2 supportLean(vec2 cm, float body) {
  if (uThreads > 0.0) {
    vec2 p = cm * uThreads;
    p += 0.3 * vec2(sin(p.y * 0.093 + 1.3), sin(p.x * 0.081 + 4.1));
    float perPixel = max(fwidth(p.x), fwidth(p.y));
    float seen = 1.0 - smoothstep(0.3, 0.62, perPixel);
    // Threads run both ways; each is a low ridge.
    vec2 s = sin(6.2832 * p);
    float uneven = 0.7 + 0.6 * valueNoise(p * 0.21);
    return vec2(s.x, -s.y) * 0.07 * seen * uneven * (1.0 - 0.6 * body);
  }
  vec2 p = cm * vec2(26.0, 1.3);
  p.x += 1.6 * sin(p.y * 0.7) + valueNoise(p * vec2(0.2, 1.0)) * 3.0;
  float seen = 1.0 - smoothstep(0.3, 0.62, fwidth(p.x));
  float uneven = valueNoise(cm * vec2(3.0, 0.4));
  return vec2(cos(p.x) + 0.5 * cos(p.x * 2.7 + 1.0), 0.0) * 0.016 * seen * uneven * (1.0 - 0.5 * body);
}

// Islands of paint with edges that have curled up, and the crack between.
vec2 crackLean(vec2 cm, out float groove) {
  vec2 warp = 0.35 * vec2(sin(cm.y * 0.31 + 0.7), sin(cm.x * 0.27 + 2.9));
  vec2 uv = (cm + warp) / (uCrackCellCm * uCrackCells);
  vec4 f = texture2D(uCracks, uv);
  float e = f.r * 0.5;                       // distance from the crack, in islands
  vec2 away = f.gb * 2.0 - 1.0;              // image space, y down
  // Some passages have cracked and others have not.
  float patchy = smoothstep(0.3, 0.75, valueNoise(cm * 0.11 + 7.0));
  float amount = uCrackAmount * (0.12 + 0.88 * patchy);

  const float cupWidth = 0.16;
  const float grooveWidth = 0.022;
  float cup = exp(-e / cupWidth);
  float cut = exp(-(e * e) / (grooveWidth * grooveWidth));
  groove = cut * amount;
  // Height falls away from the raised edge, then drops into the crack.
  float dHeight = -0.008 / cupWidth * cup + 0.012 * 2.0 * e / (grooveWidth * grooveWidth) * cut;
  vec2 lean = -dHeight * away / uCrackCellCm;
  return vec2(lean.x, -lean.y) * amount;
}

// The frame's inner edge stands above the picture and shades its margin.
float lipShadow(vec2 q, vec3 l) {
  if (uLip <= 0.0) return 1.0;
  float reach = uLip / max(l.z, 0.05);
  vec2 len = min(vec2(0.07), reach * abs(l.xy));
  float fromX = l.x < 0.0 ? q.x + 0.5 * uAspect : 0.5 * uAspect - q.x;
  float fromY = l.y < 0.0 ? q.y + 0.5 : 0.5 - q.y;
  float sx = smoothstep(len.x * 0.55, len.x * 1.2 + 1e-4, fromX);
  float sy = smoothstep(len.y * 0.55, len.y * 1.2 + 1e-4, fromY);
  return min(sx, sy);
}

void main() {
  vec2 img = uTileRect.xy + vUv * uTileRect.zw;
  vec2 cm = img * uSizeCm;
  vec3 albedo = texture2D(map, vUv).rgb;

  // Relief the pipeline inferred from the whole photograph.
  vec4 relief = texture2D(uRelief, img);
  vec2 lean = (relief.rg * 2.0 - 1.0) * uReliefGain;

  // Finer relief read from this tile, so more resolves the closer you look.
  float l0 = lightness(albedo);
  float lx = lightness(texture2D(map, vUv + vec2(uTexel.x, 0.0)).rgb);
  float ly = lightness(texture2D(map, vUv + vec2(0.0, uTexel.y)).rgb);
  float body = smoothstep(0.2, 0.8, l0);
  lean += vec2(l0 - lx, ly - l0) / uTexelWorld * uFineGain * (0.3 + 0.7 * body);

  lean += supportLean(cm, body);
  float groove;
  lean += crackLean(cm, groove);

  vec3 n = normalize(uTilt * vec3(lean, 1.0));
  vec3 toLamp = uLampPos - vWorld;
  float d2 = dot(toLamp, toLamp);
  vec3 l = toLamp * inversesqrt(d2);
  vec3 v = normalize(uEye - vWorld);
  vec3 h = normalize(l + v);
  float ndl = max(dot(n, l), 0.0);
  float ndv = max(dot(n, v), 1e-3);
  float ndh = max(dot(n, h), 0.0);

  // In raking light, higher ground toward the lamp throws a short shadow.
  vec3 lLocal = l * uTilt;
  vec2 toward = normalize(vec2(lLocal.x, -lLocal.y) + 1e-5) * uReliefTexel * 3.0;
  float rise = texture2D(uRelief, img + toward).b - relief.b;
  float thrown = 1.0 - uRaking * 0.55 * smoothstep(0.004, 0.05, rise);

  vec2 q = vec2((img.x - 0.5) * uAspect, 0.5 - img.y);
  vec3 key = uLampColor * lampFalloff(d2) * thrown * lipShadow(q, lLocal);
  float occlusion = 1.0 - 0.22 * groove;

  // Paint is matt; the varnish over it is a thin gloss coat.
  vec3 color = albedo * (uAmbient * occlusion + key * ndl);
  float a = uGloss * uGloss;
  vec3 f0 = vec3(0.045);
  color += key * ndl * ggx(ndh, a) * visibility(ndl, ndv, a) * fresnel(f0, max(dot(v, h), 0.0));
  // Only the bright window shows in the varnish. The dim room would too,
  // as a grey veil over the darks, which a conservator's lighting avoids.
  vec3 seen = max(studio(reflect(-v, n), uGloss) - 0.3, 0.0);
  color += seen * fresnel(f0, ndv) * 0.6 * occlusion;

  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
`;

export const FRAME_VERTEX = /* glsl */ `
attribute float aHigh;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying float vHigh;

void main() {
  vUv = uv;
  vHigh = aHigh;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const FRAME_FRAGMENT = /* glsl */ `
precision highp float;
${STUDIO}

uniform float uWidth;   // moulding width in world units
uniform vec2 uBead;     // where the sight bead sits across the profile
uniform vec2 uTorus;    // and the top rail

varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;       // along the side from its middle, and across the profile, in moulding widths
varying float vHigh;    // 1 on the proud parts of the profile, 0 in the hollows

// Carved ornament as height, in moulding widths.
float ornament(vec2 uv) {
  float h = 0.0;

  // A run of pearls on the sight edge.
  float bt = (uv.y - uBead.x) / (uBead.y - uBead.x);
  if (bt > 0.0 && bt < 1.0) {
    float x = (fract(uv.x / 0.15) - 0.5) / 0.46;
    float y = (bt - 0.5) / 0.5;
    h += sqrt(max(0.0, 1.0 - x * x - y * y)) * 0.05;
  }

  // Gadroons twisting round the top rail, mirrored about the middle of each side.
  float tt = (uv.y - uTorus.x) / (uTorus.y - uTorus.x);
  if (tt > 0.0 && tt < 1.0) {
    float s = abs(uv.x) / 0.2 - tt * 1.3;
    h += pow(abs(sin(PI * s)), 0.55) * sin(PI * tt) * 0.03;
  }
  return h;
}

void main() {
  float carve = ornament(vUv);
  float tooling = valueNoise(vUv * vec2(14.0, 40.0));
  float grain = valueNoise(vUv * 95.0);
  float height = (carve + tooling * 0.004 + grain * 0.0012) * uWidth;

  // Lean the surface by the slope of the carving.
  vec3 N = normalize(vNormal);
  vec3 dpdx = dFdx(vWorld);
  vec3 dpdy = dFdy(vWorld);
  float dhx = dFdx(height);
  float dhy = dFdy(height);
  vec3 r1 = cross(dpdy, N);
  vec3 r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 n = normalize(abs(det) * N - sign(det) * (dhx * r1 + dhy * r2));

  vec3 toLamp = uLampPos - vWorld;
  float d2 = dot(toLamp, toLamp);
  vec3 l = toLamp * inversesqrt(d2);
  vec3 v = normalize(uEye - vWorld);
  vec3 h = normalize(l + v);
  float ndl = max(dot(n, l), 0.0);
  float ndv = max(dot(n, v), 1e-3);
  float ndh = max(dot(n, h), 0.0);
  vec3 key = uLampColor * lampFalloff(d2);

  float proud = clamp(vHigh * 0.8 + carve * 9.0, 0.0, 1.0);
  float hollow = 1.0 - clamp(vHigh + carve * 12.0, 0.0, 1.0);

  // Water gilding: burnished on the proud parts, matt and toned in the hollows.
  vec3 gold = vec3(0.98, 0.66, 0.25);
  vec3 toning = mix(vec3(1.0), vec3(0.3, 0.2, 0.11), hollow * (0.6 + 0.4 * tooling));
  vec3 f0 = gold * toning;
  float rough = clamp(mix(0.26, 0.55, hollow) + (grain - 0.5) * 0.1, 0.12, 0.9);
  float a = rough * rough;
  float shelter = mix(0.5, 1.0, proud);
  vec3 metal = key * ndl * ggx(ndh, a) * visibility(ndl, ndv, a) * fresnel(f0, max(dot(v, h), 0.0));
  metal += studio(reflect(-v, n), rough) * fresnel(f0, ndv) * 2.1 * shelter;
  // Leaf is never a perfect mirror; a little scatter keeps it from going black.
  metal += f0 * (uAmbient * shelter + key * ndl) * 0.2;

  // Where hands and dusters have rubbed through, the red clay bole shows.
  // It happens in patches, on the parts a hand reaches.
  vec3 bole = vec3(0.2, 0.045, 0.028) * (uAmbient + key * ndl);
  float patches = valueNoise(vUv * vec2(1.7, 5.0) + 3.0);
  float rubbed = smoothstep(0.8, 1.0, proud * 0.5 + tooling * 0.22 + patches * 0.42) * 0.75;

  gl_FragColor = vec4(mix(metal, bole, rubbed), 1.0);
  #include <colorspace_fragment>
}
`;

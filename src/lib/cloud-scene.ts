/**
 * Home page particle cloud, ported from the Rapid-Prototype-App reference
 * (components/three/cloud-scene.tsx + cloud-home.tsx) to plain Three.js.
 *
 * A continuous stage value (0..3, driven by which page section is in view)
 * moves every particle between forms:
 *   0  Idea    a swirling cloud that gathers into the Praxis "P" mark on load
 *              (and breaks apart again as you scroll)
 *   1  Explore a slowly turning constellation of ideas: glowing nodes joined
 *              by fine lines, with sparks traveling between them
 *   2  Build   the points stream into a prototype screen, then resolve into
 *              the real, crisp screenshot as the particles dissolve
 *   3  Decide  a pipeline: real prototypes ride a stream along a curve as
 *              small screens, gathering out of dust and dissolving again
 * Between forms the points return to the billowing cloud, so transitions read
 * as particles drifting in the wind rather than sliding between positions. A
 * thinner ambient field stays around the forms at the last two stops.
 */
import * as THREE from 'three';
import { FlowField, type Brush } from './flow-field';

export interface StageRegion { x0: number; y0: number; x1: number; y1: number }

/** Fallback header height; the real one is measured. */
const HEADER = 72;
/**
 * The pipeline at the last stop: prototype cards ride a stream along a curve.
 * PIPE_CARDS cards are on it at once; each takes 1 / PIPE_SPEED seconds to
 * travel it, gathering out of dust as it enters and dissolving as it leaves.
 */
const PIPE_CARDS = 4;
const PIPE_SPEED = 0.028;
/** Each card is a grid of points (16:9), like the big screen, so its screenshot resolves. */
const CARD_GRID: Record<'wide' | 'narrow', [number, number]> = { wide: [56, 32], narrow: [44, 25] };
const CARD_W = 1.35;
const CARD_H = 0.76;
/** Where along the curve a card is a sharp screenshot (it is particles before and after). */
const CARD_SHARP: [number, number, number, number] = [0.34, 0.42, 0.62, 0.7];
/** The pipeline's center line; must match pipePath() in the shader. */
function pipePath(s: number, out = new THREE.Vector3()) {
  return out.set((s - 0.5) * 3.2, 0.4 * Math.sin(s * 4.712 + 0.6) + 0.12, -1.2 * Math.cos(s * Math.PI));
}
/** The prototype atlas: every screenshot as one tile, so each card can show a different one. */
const ATLAS_COLS = 3;
const ATLAS_TILE_W = 512;
const ATLAS_TILE_H = 288;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The prototype screen: 16:9 on wide viewports, a squarer 4:3 crop on phones so it can use the height. */
const SCREEN_ASPECT = 16 / 9;
const SCREEN_ASPECT_NARROW = 4 / 3;
const FOV = 35;
const CAMERA_Z = 7.5;
const SCREEN_W = 3.5;
/** Half-extents (local units) of each form, used to fit it into its area. */
const formHalves = (screenH: number): [number, number][] => [
  [1.8, 1.45], // logo
  [2.2, 1.9], // constellation (allows for rotation and perspective)
  [SCREEN_W / 2 + 0.05, screenH / 2 + 0.04], // screen
  [1.35, 1.2], // pipeline (cards ride the curve toward you, the stream runs beneath; it turns into depth, so it projects narrower than it is)
];
/** Width of the logo form in local units. */
const LOGO_W = 3.3;
/** Cells across the fluid grid the pointer stirs (see flow-field.ts). */
const FLOW_CELLS = 96;

/**
 * Works out where the 3D can sit for a section: beside its copy when the copy
 * is a side column, otherwise above it. Uses the copy's real size on screen
 * (marked `data-copy`), so it adapts to any viewport width and height. A copy
 * block marked `data-place="above"` always gets the 3D above it.
 */
export function regionFor(section: HTMLElement, vw: number, vh: number, header = HEADER, stopY?: number): StageRegion {
  const m = Math.max(16, Math.min(vw, vh) * 0.04);
  const full = { x0: m, y0: header + m, x1: vw - m, y1: vh - m };
  const copy = section.querySelector<HTMLElement>('[data-copy]');
  if (!copy) return full;
  const s = section.getBoundingClientRect();
  const r = copy.getBoundingClientRect();
  // Shift from the section's current position to where it sits at its stop
  // (centered in the viewport unless the stop's scroll position is given).
  const shift = stopY === undefined ? (vh - s.height) / 2 - s.top : window.scrollY - stopY;
  // Side-by-side from 1024px (matches the page's lg breakpoint); stacked below.
  if (copy.dataset.place !== 'above' && vw >= 1024 && r.width < vw * 0.75) {
    const gap = Math.max(32, vw * 0.03);
    const copyOnLeft = r.left + r.width / 2 < vw / 2;
    return copyOnLeft ? { ...full, x0: r.right + gap } : { ...full, x1: r.left - gap };
  }
  const top = r.top + shift;
  return { x0: m, y0: header + m * 0.5, x1: vw - m, y1: Math.max(header + m + 80, top - Math.max(20, vh * 0.03)) };
}

/* --------------------------------- Shaders ---------------------------------- */

/**
 * Fits a screenshot of aspect `a` onto the screen (aspect uScreenAspect)
 * without stretching: a taller image is cropped from the top (keeping its
 * header), a wider one from the sides (keeping its center).
 */
const cover = /* glsl */ `
  uniform float uScreenAspect;
  vec2 cover(vec2 uv, float a) {
    float fy = min(1.0, a / uScreenAspect);
    float fx = min(1.0, uScreenAspect / a);
    return vec2(0.5 + (uv.x - 0.5) * fx, 1.0 - (1.0 - uv.y) * fy);
  }
`;

/**
 * Water: a displacement field in screen space (from FlowField) that every
 * particle rides. Sampled where the particle would appear on screen, applied
 * in view space so it works for any form, rotation or scale, with a small
 * lift toward the viewer. `grain` lets lighter particles travel further.
 */
const water = /* glsl */ `
  uniform sampler2D uFlow;
  uniform vec2 uFlowScale;
  vec4 water(vec4 mv, float grain) {
    vec4 clip = projectionMatrix * mv;
    vec2 ndc = clip.xy / clip.w;
    vec2 d = texture2D(uFlow, ndc * 0.5 + 0.5).xy;
    float depth = -mv.z;
    mv.xy += d * depth * uFlowScale * grain;
    mv.z += length(d) * depth * uFlowScale.y * 0.35 * grain;
    return mv;
  }
`;

// 3D simplex noise: Ashima Arts / Stefan Gustavson (MIT).
const noise = /* glsl */ `
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }
`;

const vertex = /* glsl */ `
  uniform float uTime;
  uniform float uNet;
  uniform float uScreen;
  uniform float uSwap;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uIntro;
  uniform float uFade;
  uniform float uLogo;
  uniform float uPipe;
  uniform sampler2D uAtlas;
  uniform float uAtlasReady;
  uniform float uAtlasTiles;
  uniform sampler2D uTexA;
  uniform sampler2D uTexB;
  uniform float uAspA;
  uniform float uAspB;
  attribute vec3 aCloud;
  attribute vec3 aNet;
  attribute vec3 aFrom;
  attribute vec4 aTo;
  attribute vec2 aUv;
  attribute float aRand;
  attribute float aGlow;
  attribute float aDelay;
  attribute vec4 aLogo;
  attribute vec3 aLogoCol;
  // Pipeline role. A card point: (u, v, card number, 1). A stream point: (offset, angle, radius, 0).
  attribute vec4 aPipe;
  varying vec3 vColor;
  varying float vAlpha;
  ${noise}
  ${water}
  ${cover}
  // The pipeline's center line: a gentle S from back left to front right.
  vec3 pipePath(float s) {
    return vec3((s - 0.5) * 3.2, 0.4 * sin(s * 4.712 + 0.6) + 0.12, -1.2 * cos(s * 3.14159));
  }
  void main() {
    float t = uTime;

    // Cloud: differential swirl around the vertical axis plus billowing noise.
    vec3 c = aCloud;
    float ang = t * 0.07 * (1.0 + 0.8 / (0.6 + length(c.xz)));
    c.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * c.xz;
    vec3 q = c * 0.5 + vec3(0.0, t * 0.09, 0.0);
    vec3 n = vec3(snoise(q), snoise(q + vec3(31.4, 7.1, 0.0)), snoise(q + vec3(-17.3, 0.0, 13.7)));
    vec3 p = c + n * 0.6;

    // Logo: particles gather into the mark in a staggered wave (a few stay
    // behind as faint dust).
    float lg = clamp(uLogo * 1.6 - aRand * 0.6, 0.0, 1.0);
    lg = lg * lg * (3.0 - 2.0 * lg) * aLogo.w;
    vec3 lp = aLogo.xyz + n * 0.01;
    p = mix(p, lp, lg);
    p.z += sin(lg * 3.14159) * 0.6 * (aRand - 0.35);

    // Constellation: sparks (aTo.w > 0) run along the links; everything else
    // holds its place on a node, a link or in the surrounding dust.
    float trav = step(0.5, aTo.w);
    float kk = fract(t * 0.2 + aTo.w);
    vec3 net = mix(aNet + n * 0.02, mix(aFrom, aTo.xyz, kk), trav);
    p = mix(p, net, uNet);

    // Screen: rows stream in from the top; a ripple carries each image swap.
    float ls = clamp(uScreen * 1.45 - aDelay * 0.45, 0.0, 1.0);
    float e = ls * ls * (3.0 - 2.0 * ls);
    float k = clamp((uSwap * 1.8 - aUv.x * 1.2 - aRand * 0.3) / 0.3, 0.0, 1.0);
    float bump = sin(k * 3.14159);
    vec3 sp = position + n * 0.012;
    sp.z += bump * 0.3;
    p = mix(p, sp, e);
    p.z += sin(e * 3.14159) * 0.9 * aRand;
    // Dissolve toward the viewer as the crisp screenshot takes over.
    p += vec3((aRand - 0.5) * 0.6, (fract(aRand * 9.7) - 0.5) * 0.4, 0.4 + aRand * 1.6) * uFade;

    // Pipeline: cards gather out of dust as they enter the curve, ride it as a
    // recognizable prototype, and dissolve as they leave; the next card brings
    // the next prototype. The rest of the points flow along it as a stream.
    float isCard = step(0.5, aPipe.w);
    float lap = aPipe.z / ${PIPE_CARDS.toFixed(1)} + t * ${PIPE_SPEED};
    float cardT = fract(lap);
    vec3 cc = pipePath(cardT);
    vec3 ct = normalize(pipePath(cardT + 0.01) - pipePath(cardT - 0.01));
    vec3 cRight = normalize(mix(vec3(1.0, 0.0, 0.0), normalize(vec3(ct.x, 0.0, ct.z)), 0.3));
    float form = smoothstep(0.03, 0.22, cardT) * (1.0 - smoothstep(0.78, 0.97, cardT));
    vec3 cardP = cc + cRight * (aPipe.x - 0.5) * ${CARD_W.toFixed(3)} + vec3(0.0, (aPipe.y - 0.5) * ${CARD_H.toFixed(3)}, 0.0) + n * 0.006;
    float sharp = smoothstep(${CARD_SHARP[0]}, ${CARD_SHARP[1]}, cardT) * (1.0 - smoothstep(${CARD_SHARP[2]}, ${CARD_SHARP[3]}, cardT)) * uAtlasReady;
    vec3 cardPos = mix(cc + n * 0.85, cardP, form);
    float sT = fract(aPipe.x + t * 0.05);
    vec3 sc = pipePath(sT) - vec3(0.0, 0.62, 0.0);
    vec3 st = normalize(pipePath(sT + 0.01) - pipePath(sT - 0.01));
    vec3 sN = normalize(cross(st, vec3(0.0, 1.0, 0.0)));
    vec3 sB = cross(sN, st);
    vec3 streamPos = sc + (sN * cos(aPipe.y) + sB * sin(aPipe.y)) * aPipe.z + n * 0.04;
    p = mix(p, mix(streamPos, cardPos, isCard), uPipe);

    vec4 mv = water(modelViewMatrix * vec4(p, 1.0), 0.75 + 0.5 * aRand);
    gl_Position = projectionMatrix * mv;

    // Brand blues: Deep Signal -> Electric -> Ice, with rare Titanium sparks.
    vec3 cloudCol = mix(vec3(0.03, 0.40, 0.70), vec3(0.40, 0.83, 1.0), aRand * aRand);
    cloudCol = mix(cloudCol, vec3(0.76, 0.80, 0.85), step(0.96, aRand));
    vec3 netCol = mix(vec3(0.0, 0.56, 0.84), vec3(0.40, 0.83, 1.0), aGlow);
    netCol = mix(netCol, vec3(0.85, 0.97, 1.0), trav);
    // Logo colors come from the mark itself, with a slow sheen sweeping across.
    float sheen = 0.82 + 0.4 * smoothstep(0.82, 1.0, sin(t * 0.8 - aLogo.x * 1.1));
    vec3 base = mix(cloudCol, aLogoCol * sheen, lg);
    base = mix(base, netCol, uNet);
    vec2 uv = vec2(aUv.x, 1.0 - aUv.y);
    vec3 img = mix(textureLod(uTexA, cover(uv, uAspA), 2.0).rgb, textureLod(uTexB, cover(uv, uAspB), 2.0).rgb, k);
    // Lift dark UI so it glows, over a faint steel base that outlines the screen.
    vec3 screenCol = pow(img, vec3(0.75)) * 1.35 + vec3(0.0, 0.07, 0.12);
    vColor = mix(base, screenCol, smoothstep(0.5, 1.0, e)) + bump * 0.25;
    // Each card shows a prototype from the atlas: the card number plus how many laps it has done.
    float tile = mod(aPipe.z + floor(lap) * ${PIPE_CARDS.toFixed(1)}, uAtlasTiles);
    float col = mod(tile, ${ATLAS_COLS.toFixed(1)});
    float row = floor(tile / ${ATLAS_COLS.toFixed(1)});
    float rows = ceil(uAtlasTiles / ${ATLAS_COLS.toFixed(1)});
    vec2 auv = vec2((col + aPipe.x) / ${ATLAS_COLS.toFixed(1)}, 1.0 - (row + 1.0 - aPipe.y) / rows);
    // Cards are dense and overlap, so they glow less than the big screen does, or additive blending turns them white.
    vec3 cardImg = pow(textureLod(uAtlas, auv, 1.0).rgb, vec3(0.8)) * 1.15 + vec3(0.0, 0.05, 0.1);
    vec3 cardCol = mix(cloudCol, cardImg, uAtlasReady * form);
    float streamFade = smoothstep(0.0, 0.08, sT) * (1.0 - smoothstep(0.92, 1.0, sT));
    vec3 streamCol = mix(vec3(0.03, 0.40, 0.70), vec3(0.40, 0.83, 1.0), aRand * aRand);
    vColor = mix(vColor, mix(streamCol, cardCol, isCard), uPipe);

    float dust = (1.0 - aLogo.w) * uLogo;
    float aCloudA = (0.28 + 0.6 * aRand) * (1.0 - 0.7 * dust);
    float aNetA = mix(mix(0.2, 1.0, aGlow), aGlow * sin(kk * 3.14159) * 1.3, trav);
    float a0 = mix(aCloudA, 0.7, lg);
    vAlpha = mix(mix(a0, aNetA, uNet), 0.85, e) * uIntro * (1.0 - uFade);
    float pipeA = mix((0.22 + 0.5 * aRand) * streamFade, mix(0.25, 0.85, form) * (1.0 - sharp), isCard);
    vAlpha = mix(vAlpha, pipeA * uIntro, uPipe);

    float netSize = mix(0.62, 0.95, aGlow) + trav * 0.3;
    float size = mix(mix(mix(0.86, 0.76, lg), netSize, uNet), 0.72, e) * mix(0.7 + aRand * 0.6, 1.0, max(max(e, lg), uNet * 0.6));
    size = mix(size, mix(0.55 + aRand * 0.35, mix(0.7, 0.6, form), isCard), uPipe);
    gl_PointSize = uSize * uPixelRatio * size * (9.0 / -mv.z);
  }
`;

const fragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    // Sharp round dot with a one-pixel anti-aliased edge.
    float d = length(gl_PointCoord - 0.5);
    float a = 1.0 - smoothstep(0.5 - fwidth(d) * 1.5, 0.5, d);
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

/**
 * Ambient field: finer, dimmer particles swirling around the logo (and then
 * the constellation): a differential orbit around the vertical axis (inner
 * particles faster), passing in front of and behind the form, with billowing
 * noise on top. `position` holds (orbit radius, start angle, height).
 */
const ambientVertex = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uAlpha;
  uniform float uScatter;
  attribute float aRand;
  varying vec3 vColor;
  varying float vAlpha;
  ${noise}
  ${water}
  void main() {
    float t = uTime;
    float r = position.x * (1.0 + uScatter * (0.6 + aRand));
    float ang = position.y + t * 0.11 * (1.0 + 1.0 / (0.5 + position.x));
    vec3 p = vec3(cos(ang) * r * 1.2, position.z, sin(ang) * r * 0.55);
    vec3 q = p * 0.5 + vec3(0.0, t * 0.09, 0.0);
    p += vec3(snoise(q), snoise(q + vec3(31.4, 7.1, 0.0)), snoise(q + vec3(-17.3, 0.0, 13.7))) * 0.45;
    vec4 mv = water(modelViewMatrix * vec4(p, 1.0), 0.8 + 0.6 * aRand);
    gl_Position = projectionMatrix * mv;

    float dist = position.x;
    vColor = mix(vec3(0.03, 0.40, 0.70), vec3(0.40, 0.83, 1.0), aRand * aRand);
    vColor = mix(vColor, vec3(0.76, 0.80, 0.85), step(0.93, aRand));
    float twinkle = 0.75 + 0.25 * sin(t * (0.8 + aRand * 1.6) + aRand * 40.0);
    float near = 1.0 - 0.6 * smoothstep(1.6, 2.6, p.z);
    vAlpha = (0.4 + 0.5 * aRand) * twinkle * near * mix(1.0, 0.4, smoothstep(1.6, 4.4, dist)) * uAlpha;
    gl_PointSize = uSize * uPixelRatio * (0.55 + aRand * 0.4) * (9.0 / -mv.z);
  }
`;

const screenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * The real screenshot, drawn sharp. Swaps between prototypes with a clean
 * left-to-right wipe and a thin light line. Screenshots that are not 16:9
 * are cropped from the top (keeping their header) instead of stretched.
 */
const screenFragment = /* glsl */ `
  uniform sampler2D uTexA;
  uniform sampler2D uTexB;
  uniform float uAspA;
  uniform float uAspB;
  uniform float uSwap;
  uniform float uOpacity;
  varying vec2 vUv;
  ${cover}
  void main() {
    vec3 a = texture2D(uTexA, cover(vUv, uAspA)).rgb;
    vec3 b = texture2D(uTexB, cover(vUv, uAspB)).rgb;
    float w = mix(-0.05, 1.05, uSwap);
    float m = smoothstep(w + 0.015, w - 0.015, vUv.x);
    vec3 col = mix(a, b, m);
    float wiping = step(0.001, uSwap) * step(uSwap, 0.999);
    col += vec3(0.40, 0.83, 1.0) * exp(-pow((vUv.x - w) / 0.005, 2.0)) * wiping;
    vec2 q = abs(vUv - 0.5) * vec2(uScreenAspect, 1.0);
    vec2 hs = vec2(uScreenAspect, 1.0) * 0.5;
    float r = 0.035;
    float d = length(max(q - hs + r, 0.0)) - r;
    float corner = 1.0 - smoothstep(-0.004, 0.0, d);
    gl_FragColor = vec4(col, uOpacity * corner);
  }
`;

/** A pipeline card while it is sharp: one tile of the prototype atlas, with rounded corners. */
const cardFragment = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec4 uTile;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec3 col = texture2D(uAtlas, uTile.xy + vUv * uTile.zw).rgb;
    const float A = ${(CARD_W / CARD_H).toFixed(4)};
    vec2 q = abs(vUv - 0.5) * vec2(A, 1.0);
    vec2 hs = vec2(A, 1.0) * 0.5;
    float d = length(max(q - hs + 0.05, 0.0)) - 0.05;
    float corner = 1.0 - smoothstep(-0.008, 0.0, d);
    gl_FragColor = vec4(col, uOpacity * corner);
  }
`;

/* -------------------------------- Geometry ---------------------------------- */

function shuffle<T>(arr: T[]) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** A random point in a soft cloud: a dense core fading into a sparse halo. */
function cloudPoint(out: number[]) {
  const u = Math.random() * 2 - 1;
  const th = Math.random() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  if (Math.random() < 0.12) {
    const r = 1.8 + Math.pow(Math.random(), 1.5) * 0.8;
    out.push(Math.cos(th) * s * r * 1.1, u * r * 0.95, Math.sin(th) * s * r);
  } else {
    const r = 1.75 * Math.pow(Math.random(), 0.6);
    out.push(Math.cos(th) * s * r * 1.15, u * r * 0.92, Math.sin(th) * s * r);
  }
}

function gauss() {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}

type Vec3 = [number, number, number];
const dist3 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

interface NetPoint { p: Vec3; glow: number; from: Vec3; to: Vec3; spark: number }

/**
 * A constellation of ideas: a dozen nodes spread through an ellipsoid, each
 * linked to its nearest neighbours. Particles go to node cores and halos,
 * along the links, into loose dust, and into short comet-like sparks that
 * travel the links.
 */
function constellationPoints(count: number): NetPoint[] {
  const nodes: { p: Vec3; s: number }[] = [];
  for (let tries = 0; nodes.length < 13 && tries < 5000; tries++) {
    const p: Vec3 = [(Math.random() * 2 - 1) * 1.85, (Math.random() * 2 - 1) * 1.5, (Math.random() * 2 - 1) * 1.2];
    if ((p[0] / 1.85) ** 2 + (p[1] / 1.5) ** 2 + (p[2] / 1.2) ** 2 > 1) continue;
    if (nodes.some((n) => dist3(n.p, p) < 0.85)) continue;
    nodes.push({ p, s: 0.05 + Math.random() * 0.06 });
  }
  nodes[0].s = 0.16;
  if (nodes[1]) nodes[1].s = 0.13;

  const links: [number, number][] = [];
  const seen = new Set<string>();
  nodes.forEach((n, i) => {
    nodes
      .map((m, j) => [j, dist3(n.p, m.p)] as const)
      .filter(([j]) => j !== i)
      .sort((a, b) => a[1] - b[1])
      .slice(0, i < 2 ? 4 : 2)
      .forEach(([j]) => {
        const key = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (!seen.has(key)) {
          seen.add(key);
          links.push([i, j]);
        }
      });
  });

  const out: NetPoint[] = [];
  const still = (p: Vec3, glow: number) => out.push({ p, glow, from: p, to: p, spark: 0 });
  const pickWeighted = <T,>(items: T[], w: (x: T) => number) => {
    const total = items.reduce((a, x) => a + w(x), 0);
    let r = Math.random() * total;
    for (const x of items) if ((r -= w(x)) <= 0) return x;
    return items[items.length - 1];
  };

  const TRAIL = 7;
  for (const [a, b] of links) {
    for (let k = 0; k < 2; k++) {
      const [from, to] = Math.random() < 0.5 ? [nodes[a].p, nodes[b].p] : [nodes[b].p, nodes[a].p];
      const phase = Math.random();
      for (let j = 0; j < TRAIL; j++) {
        out.push({ p: from, glow: 1 - j / TRAIL, from, to, spark: 1 + ((phase - j * 0.012 + 1) % 1) });
      }
    }
  }
  const rest = count - out.length;
  for (let i = 0; i < rest * 0.16; i++) {
    const n = pickWeighted(nodes, (x) => x.s * x.s);
    still([n.p[0] + gauss() * n.s * 0.5, n.p[1] + gauss() * n.s * 0.5, n.p[2] + gauss() * n.s * 0.5], 0.8);
  }
  for (let i = 0; i < rest * 0.18; i++) {
    const n = pickWeighted(nodes, (x) => x.s);
    still([n.p[0] + gauss() * n.s * 2.2, n.p[1] + gauss() * n.s * 2.2, n.p[2] + gauss() * n.s * 2.2], 0.3);
  }
  for (let i = 0; i < rest * 0.34; i++) {
    const [a, b] = pickWeighted(links, ([x, y]) => dist3(nodes[x].p, nodes[y].p));
    const t = Math.random();
    const A = nodes[a].p;
    const B = nodes[b].p;
    still([A[0] + (B[0] - A[0]) * t + gauss() * 0.01, A[1] + (B[1] - A[1]) * t + gauss() * 0.01, A[2] + (B[2] - A[2]) * t + gauss() * 0.01], 0.42);
  }
  while (out.length < count) {
    const u = Math.random() * 2 - 1;
    const th = Math.random() * Math.PI * 2;
    const r = 2.3 * Math.cbrt(Math.random());
    const sq = Math.sqrt(1 - u * u);
    still([Math.cos(th) * sq * r, u * r * 0.8, Math.sin(th) * sq * r * 0.7], 0);
  }
  return shuffle(out).slice(0, count);
}

/**
 * Spread `count` particles over the logo: random filled pixels, with extra
 * weight on edge pixels so the outline reads crisply. About one in seven
 * particles is left out (w = 0) and lingers as faint dust around the mark.
 */
function sampleLogo(img: HTMLImageElement, count: number) {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const pos = new Float32Array(count * 4);
  const col = new Float32Array(count * 3);
  if (!ctx) return { pos, col };
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, W, H).data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && data[(y * W + x) * 4 + 3] > 150;
  const filled: number[] = [];
  const edges: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!solid(x, y)) continue;
      const i = y * W + x;
      filled.push(i);
      if (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1)) edges.push(i);
    }
  }
  if (!filled.length) return { pos, col };
  const scale = LOGO_W / W;
  for (let k = 0; k < count; k++) {
    if (Math.random() < 0.14) continue; // dust
    const src = edges.length && Math.random() < 0.3 ? edges : filled;
    const i = src[Math.floor(Math.random() * src.length)];
    const px = (i % W) + Math.random();
    const py = Math.floor(i / W) + Math.random();
    pos.set([(px - W / 2) * scale, (H / 2 - py) * scale, (Math.random() - 0.5) * 0.1, 1], k * 4);
    col.set([data[i * 4] / 255, data[i * 4 + 1] / 255, data[i * 4 + 2] / 255], k * 3);
  }
  return { pos, col };
}

function buildAmbientGeometry(count: number) {
  const pos = new Float32Array(count * 3);
  const rand = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = 0.6 + Math.pow(Math.random(), 1.6) * 3.8;
    const h = (Math.random() + Math.random() - 1) * (2.4 - r * 0.22);
    pos.set([r, Math.random() * Math.PI * 2, h], i * 3);
    rand[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));
  return geo;
}

function buildCloudGeometry(cols: number, screenAspect: number) {
  const rows = Math.round(cols / screenAspect);
  const SCREEN_H = SCREEN_W / screenAspect;
  const count = cols * rows;
  const screen = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const delay = new Float32Array(count);
  const rand = new Float32Array(count);
  const cloud = new Float32Array(count * 3);
  const net = new Float32Array(count * 3);
  const glow = new Float32Array(count);
  const from = new Float32Array(count * 3);
  const to = new Float32Array(count * 4);
  const netPts = constellationPoints(count);
  const tmp: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const u = c / (cols - 1);
      const v = r / (rows - 1);
      screen.set([(u - 0.5) * SCREEN_W, (0.5 - v) * SCREEN_H, 0], i * 3);
      uv.set([u, v], i * 2);
      rand[i] = Math.random();
      delay[i] = v * 0.8 + rand[i] * 0.2;
      tmp.length = 0;
      cloudPoint(tmp);
      cloud.set(tmp, i * 3);
      const np = netPts[i];
      net.set(np.p, i * 3);
      glow[i] = np.glow;
      from.set(np.from, i * 3);
      to.set([...np.to, np.spark], i * 4);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(screen, 3));
  geo.setAttribute('aCloud', new THREE.BufferAttribute(cloud, 3));
  geo.setAttribute('aNet', new THREE.BufferAttribute(net, 3));
  geo.setAttribute('aFrom', new THREE.BufferAttribute(from, 3));
  geo.setAttribute('aTo', new THREE.BufferAttribute(to, 4));
  geo.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));
  geo.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
  geo.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1));
  geo.setAttribute('aLogo', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  geo.setAttribute('aLogoCol', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  // Pipeline roles: a grid of points per card, the rest the stream. Which
  // particle takes which role is shuffled, so the change of form never shows
  // the grid the points came from.
  const pipe = new Float32Array(count * 4);
  const [gc, gr] = cols < 150 ? CARD_GRID.narrow : CARD_GRID.wide;
  const order = shuffle(Array.from({ length: count }, (_, i) => i));
  let next = 0;
  for (let card = 0; card < PIPE_CARDS; card++) {
    for (let y = 0; y < gr; y++) for (let x = 0; x < gc; x++) pipe.set([(x + 0.5) / gc, (y + 0.5) / gr, card, 1], order[next++] * 4);
  }
  for (; next < count; next++) pipe.set([Math.random(), Math.random() * Math.PI * 2, 0.03 + Math.pow(Math.random(), 1.6) * 0.22, 0], order[next] * 4);
  geo.setAttribute('aPipe', new THREE.BufferAttribute(pipe, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30);
  return geo;
}

/* ----------------------------------- Scene ---------------------------------- */

export interface CloudOptions {
  canvas: HTMLCanvasElement;
  /** Element containing the `[data-stage]` sections. */
  root: HTMLElement;
  /** The fixed layer holding the canvas; carried up with the page past the last stop. */
  layer: HTMLElement;
  textures: string[];
  logoSrc: string;
  /** Index of the screenshot the points form while building. */
  buildIndex?: number;
  onReady?: () => void;
}

export function startCloud({ canvas, root, layer, textures, logoSrc, buildIndex = 0, onReady }: CloudOptions) {
  /* ---- Stage measurement (what the reference app does in CloudHome) ---- */
  const sections = Array.from(root.querySelectorAll<HTMLElement>('[data-stage]'));
  let stops: number[] = [];
  let regions: StageRegion[] = [];
  let stage = 0;
  const pointer = { x: 0, y: 0 };
  let active = true;

  const update = () => {
    const y = window.scrollY;
    let st = 0;
    if (stops.length > 1) {
      if (y <= stops[0]) st = 0;
      else if (y >= stops[stops.length - 1]) st = stops.length - 1;
      else {
        for (let i = 0; i < stops.length - 1; i++) {
          if (y < stops[i + 1]) {
            st = i + (y - stops[i]) / Math.max(1, stops[i + 1] - stops[i]);
            break;
          }
        }
      }
    }
    stage = st;
    const over = stops.length ? Math.max(0, y - stops[stops.length - 1]) : 0;
    layer.style.transform = over ? `translate3d(0, ${-over}px, 0)` : '';
  };
  const measure = () => {
    const header = document.querySelector<HTMLElement>('[data-header]')?.offsetHeight ?? HEADER;
    // Side by side (from 1024px, as in regionFor) each section rests centered in
    // the viewport. Stacked, each rests with its top at the top of the screen:
    // the page pads every section's copy down by the same amount, so the form
    // fills the space above the copy however long the copy is. The first stop
    // is always the top of the page, so what loads is the aligned state.
    const stacked = window.innerWidth < 1024;
    stops = sections.map((el, i) => {
      if (i === 0) return 0;
      const r = el.getBoundingClientRect();
      const top = r.top + window.scrollY;
      return Math.max(0, stacked ? top : top + r.height / 2 - window.innerHeight / 2);
    });
    regions = sections.map((el, i) => regionFor(el, window.innerWidth, window.innerHeight, header, stops[i]));
    update();
  };
  let pointerSeen = false;
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
    pointerSeen = true;
  };
  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(root);
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', measure);
  window.addEventListener('pointermove', onPointer, { passive: true });
  const io = new IntersectionObserver(([entry]) => { active = entry.isIntersecting; }, { rootMargin: '0px' });
  io.observe(root);

  /* ---- Renderer ---- */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setClearColor(0x05080e, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
  camera.position.set(0, 0, CAMERA_Z);
  const size = { width: 1, height: 1 };
  const resize = () => {
    size.width = canvas.clientWidth || window.innerWidth;
    size.height = canvas.clientHeight || window.innerHeight;
    renderer.setSize(size.width, size.height, false);
    camera.aspect = size.width / size.height;
    camera.updateProjectionMatrix();
  };
  resize();
  const narrow = size.width < 768;
  const screenAspect = narrow ? SCREEN_ASPECT_NARROW : SCREEN_ASPECT;
  const FORM_HALF = formHalves(SCREEN_W / screenAspect);
  const pr = renderer.getPixelRatio();

  // The water: a coarse fluid grid over the viewport, square cells on screen,
  // uploaded to the shaders as a half-float displacement texture.
  const flowScale = new THREE.Vector2();
  const flowUniform = { value: null as THREE.DataTexture | null };
  let flow = new FlowField(1, 1);
  let flowData = new Uint16Array(4);
  const buildFlow = () => {
    const aspect = size.width / size.height;
    const w = aspect >= 1 ? FLOW_CELLS : Math.max(16, Math.round(FLOW_CELLS * aspect));
    const h = aspect >= 1 ? Math.max(16, Math.round(FLOW_CELLS / aspect)) : FLOW_CELLS;
    flow = new FlowField(w, h);
    flowData = new Uint16Array(w * h * 4);
    flow.write(flowData);
    // A texture's size is fixed once uploaded, so a resize gets a new one.
    flowUniform.value?.dispose();
    const tex = new THREE.DataTexture(flowData, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    flowUniform.value = tex;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    flowScale.set(tanHalf * aspect, tanHalf);
  };
  buildFlow();
  const onResize = () => { resize(); buildFlow(); };
  window.addEventListener('resize', onResize);

  // Only the screenshot the points form is needed up front; the others, shown
  // in the final wipe, are fetched once the scene is running so they never
  // compete with the hero.
  const loader = new THREE.TextureLoader();
  const maps = textures.map(() => new THREE.Texture());
  const loaded = new Set<number>();
  let atlas: THREE.CanvasTexture | null = null;
  // Every screenshot as one tile of a single texture, so each pipeline card can show a different prototype.
  const buildAtlas = () => {
    if (atlas || loaded.size < textures.length) return;
    const rows = Math.ceil(textures.length / ATLAS_COLS);
    const c = document.createElement('canvas');
    c.width = ATLAS_COLS * ATLAS_TILE_W;
    c.height = rows * ATLAS_TILE_H;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const tileAspect = ATLAS_TILE_W / ATLAS_TILE_H;
    maps.forEach((m, i) => {
      const img = m.image as HTMLImageElement | ImageBitmap;
      const w = img.width, h = img.height;
      // Cover the tile, keeping the top of the screenshot (its header), as the screen does.
      const sw = w / h > tileAspect ? h * tileAspect : w;
      const sh = w / h > tileAspect ? h : w / tileAspect;
      ctx.drawImage(img, (w - sw) / 2, 0, sw, sh, (i % ATLAS_COLS) * ATLAS_TILE_W, Math.floor(i / ATLAS_COLS) * ATLAS_TILE_H, ATLAS_TILE_W, ATLAS_TILE_H);
    });
    atlas = new THREE.CanvasTexture(c);
    atlas.colorSpace = maps[0].colorSpace;
    atlas.minFilter = THREE.LinearMipmapLinearFilter;
    atlas.generateMipmaps = true;
    atlasReadyAt = elapsed;
    (points.material as THREE.ShaderMaterial).uniforms.uAtlas.value = atlas;
  };
  let atlasReadyAt = -1;
  const loadMap = (i: number) => {
    loader.load(textures[i], (tex) => {
      maps[i].image = tex.image;
      maps[i].colorSpace = tex.colorSpace;
      maps[i].needsUpdate = true;
      loaded.add(i);
      buildAtlas();
    });
  };
  loadMap(Math.min(buildIndex, textures.length - 1));
  // The rest are only needed from stop 2 onwards, so they are fetched once the
  // visitor starts scrolling rather than competing with the first screen.
  let restRequested = false;
  const loadRest = () => {
    if (restRequested) return;
    restRequested = true;
    textures.forEach((_, i) => i !== buildIndex && loadMap(i));
  };

  const points = (() => {
    const geo = buildCloudGeometry(narrow ? 120 : 180, screenAspect);
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uNet: { value: 0 },
        uScreen: { value: 0 },
        uSwap: { value: 0 },
        uSize: { value: narrow ? 2.3 : 2.7 },
        uPixelRatio: { value: pr },
        uIntro: { value: 0 },
        uFade: { value: 0 },
        uLogo: { value: 0 },
        uPipe: { value: 0 },
        uAtlas: { value: maps[0] as THREE.Texture },
        uAtlasReady: { value: 0 },
        uAtlasTiles: { value: textures.length },
        uFlow: flowUniform,
        uFlowScale: { value: flowScale },
        uTexA: { value: maps[buildIndex] ?? maps[0] },
        uTexB: { value: maps[buildIndex] ?? maps[0] },
        uAspA: { value: SCREEN_ASPECT },
        uAspB: { value: SCREEN_ASPECT },
        uScreenAspect: { value: screenAspect },
      },
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  })();

  const ambient = (() => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: ambientVertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: narrow ? 2.3 : 2.7 },
        uPixelRatio: { value: pr },
        uAlpha: { value: 0 },
        uScatter: { value: 0 },
        uFlow: flowUniform,
        uFlowScale: { value: flowScale },
      },
    });
    const pts = new THREE.Points(buildAmbientGeometry(narrow ? 4500 : 11000), mat);
    pts.frustumCulled = false;
    return pts;
  })();

  const screen = (() => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: screenVertex,
      fragmentShader: screenFragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTexA: { value: maps[buildIndex] ?? maps[0] },
        uTexB: { value: maps[buildIndex] ?? maps[0] },
        uAspA: { value: SCREEN_ASPECT },
        uAspB: { value: SCREEN_ASPECT },
        uScreenAspect: { value: screenAspect },
        uSwap: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W, SCREEN_W / screenAspect), mat);
    mesh.visible = false;
    mesh.renderOrder = 1;
    return mesh;
  })();

  // The pipeline's sharp cards: one plane per card, shown only mid-curve.
  const atlasRows = Math.ceil(textures.length / ATLAS_COLS);
  const cards = Array.from({ length: PIPE_CARDS }, () => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: screenVertex,
      fragmentShader: cardFragment,
      transparent: true,
      depthWrite: false,
      uniforms: { uAtlas: { value: maps[0] as THREE.Texture }, uTile: { value: new THREE.Vector4() }, uOpacity: { value: 0 } },
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W, CARD_H), mat);
    mesh.visible = false;
    mesh.renderOrder = 2;
    return mesh;
  });

  const group = new THREE.Group();
  group.add(ambient, points, screen, ...cards);
  scene.add(group);

  // Sample the logo into particle targets once its image has loaded.
  let logoReady = false;
  {
    const img = new Image();
    img.src = logoSrc;
    img.decode().then(() => {
      const geo = points.geometry;
      const { pos, col } = sampleLogo(img, geo.getAttribute('aRand').count);
      geo.setAttribute('aLogo', new THREE.BufferAttribute(pos, 4));
      geo.setAttribute('aLogoCol', new THREE.BufferAttribute(col, 3));
      logoReady = true;
    }).catch(() => {});
  }

  /* ---- Frame loop (port of useFrame) ---- */
  let s = 0, lastS = 0, spin = 0, intro = 0, logoT = 0;
  const ptr = { x: 0, y: 0 };
  // The pointer as a brush in the water: position and smoothed velocity in NDC.
  const brush: Brush = { x: 0, y: 0, vx: 0, vy: 0, active: false };
  const brushPrev = { x: 0, y: 0, valid: false };
  const cardPos = new THREE.Vector3();
  const cardAhead = new THREE.Vector3();
  const cardBehind = new THREE.Vector3();
  const cardRight = new THREE.Vector3();
  const cardNormal = new THREE.Vector3();
  const cardBasis = new THREE.Matrix4();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  let last = performance.now();
  let elapsed = 0;
  let readyCount = 0;
  let raf = 0;

  const aspectOf = (m: THREE.Texture) => {
    const img = m.image as { width?: number; height?: number } | undefined;
    return img?.width && img?.height ? img.width / img.height : SCREEN_ASPECT;
  };

  const frame = () => {
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    const delta = (now - last) / 1000;
    last = now;
    if (!active || document.visibilityState !== 'visible') return;
    const dt = Math.min(delta, 0.05);
    elapsed += dt;
    const t = elapsed;

    s += (stage - s) * (1 - Math.exp(-dt * 3.5));
    const st = s;
    if (st > 0.35) loadRest();
    const ds = Math.abs(st - lastS);
    lastS = st;
    const target = pointer;
    const pk = 1 - Math.exp(-dt * 2);
    ptr.x += (target.x - ptr.x) * pk;
    ptr.y += (target.y - ptr.y) * pk;
    intro = Math.min(1, intro + dt * 0.6);
    const introE = intro * intro * (3 - 2 * intro);

    // Logo: gathers shortly after load, breaks apart as scrolling begins.
    if (logoReady) logoT += dt;
    const logoMix = smooth(0.5, 2.3, logoT) * (1 - smooth(0.04, 0.6, st));

    const netMix = smooth(0.15, 0.85, st) * (1 - smooth(1.15, 1.8, st));
    // The screen is built at stop 2, then breaks back into the cloud on the way
    // to stop 3, where the points re-form as the pipeline.
    const screenMix = smooth(1.1, 1.85, st) * (1 - smooth(2.05, 2.5, st));
    const pipeMix = smooth(2.3, 2.9, st);

    const u = (points.material as THREE.ShaderMaterial).uniforms;
    u.uTime.value = t;
    u.uIntro.value = introE;
    u.uNet.value = netMix;
    u.uScreen.value = screenMix;
    u.uLogo.value = logoMix;
    u.uPipe.value = pipeMix;
    u.uAtlasReady.value = atlasReadyAt < 0 ? 0 : smooth(0, 1.2, elapsed - atlasReadyAt);

    // The ambient field thins out around the screen but never leaves, so the
    // later stops keep the same living backdrop as the first ones.
    const leave = smooth(1.1, 1.65, st);
    const au = (ambient.material as THREE.ShaderMaterial).uniforms;
    au.uTime.value = t;
    au.uAlpha.value = introE * (1 - 0.65 * leave);
    au.uScatter.value = leave;

    // Sharp screenshot only while resting at stop 2; the points hold as a
    // screen a little longer before it sharpens, and take over again after.
    const crisp = smooth(1.82, 1.98, st) * (1 - smooth(2.02, 2.25, st));
    u.uFade.value = crisp;
    points.visible = crisp < 0.999;

    const su = (screen.material as THREE.ShaderMaterial).uniforms;
    su.uOpacity.value = crisp;
    screen.visible = crisp > 0.001;
    su.uSwap.value = 0;
    su.uAspA.value = aspectOf(su.uTexA.value as THREE.Texture);
    su.uAspB.value = aspectOf(su.uTexB.value as THREE.Texture);
    u.uAspA.value = aspectOf(u.uTexA.value as THREE.Texture);
    u.uAspB.value = aspectOf(u.uTexB.value as THREE.Texture);

    // Pipeline cards: sharp only while mid-curve, placed exactly where the card's particles are.
    const atlasReady = u.uAtlasReady.value as number;
    for (let c = 0; c < PIPE_CARDS; c++) {
      const mesh = cards[c];
      const lap = c / PIPE_CARDS + t * PIPE_SPEED;
      const T = lap - Math.floor(lap);
      const sharp = smooth(CARD_SHARP[0], CARD_SHARP[1], T) * (1 - smooth(CARD_SHARP[2], CARD_SHARP[3], T)) * pipeMix * atlasReady;
      mesh.visible = sharp > 0.001 && !!atlas;
      if (!mesh.visible) continue;
      pipePath(T, cardPos);
      pipePath(T + 0.01, cardAhead).sub(pipePath(T - 0.01, cardBehind));
      cardRight.set(cardAhead.x, 0, cardAhead.z).normalize().lerp(xAxis, 0.7).normalize();
      cardNormal.crossVectors(cardRight, yAxis);
      cardBasis.makeBasis(cardRight, yAxis, cardNormal);
      mesh.quaternion.setFromRotationMatrix(cardBasis);
      mesh.position.copy(cardPos);
      const cu = (mesh.material as THREE.ShaderMaterial).uniforms;
      const tile = (c + Math.floor(lap) * PIPE_CARDS) % textures.length;
      cu.uAtlas.value = atlas;
      (cu.uTile.value as THREE.Vector4).set((tile % ATLAS_COLS) / ATLAS_COLS, 1 - (Math.floor(tile / ATLAS_COLS) + 1) / atlasRows, 1 / ATLAS_COLS, 1 / atlasRows);
      cu.uOpacity.value = sharp;
    }

    // Placement: each form is centered in the free area beside (or above) its
    // section's copy and scaled to fit it, for any viewport size.
    const vw = size.width;
    const vh = size.height;
    const worldPerPx = (2 * CAMERA_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / vh;
    const place = (k: number): [number, number, number] => {
      const R = regions[k];
      if (!R) return narrow ? [0, 1.3, 0.5] : [k % 2 === 1 ? -2 : 2, 0, 0.85];
      const halfW = ((R.x1 - R.x0) / 2) * worldPerPx;
      const halfH = ((R.y1 - R.y0) / 2) * worldPerPx;
      const [fw, fh] = FORM_HALF[k];
      const fit = Math.min(1.2, Math.max(0.2, Math.min(halfW / fw, halfH / fh)));
      return [((R.x0 + R.x1) / 2 - vw / 2) * worldPerPx, -((R.y0 + R.y1) / 2 - vh / 2) * worldPerPx, fit];
    };
    const i = Math.min(2, Math.floor(st));
    const f = smooth(0.12, 0.88, st - i);
    const a = place(i);
    const b = place(Math.min(3, i + 1));
    pos.set(lerp(a[0], b[0], f), lerp(a[1], b[1], f), 0);
    pos.y += Math.sin(t * 0.6) * 0.05 * (1 - screenMix * 0.7);
    const scale = lerp(a[2], b[2], f);

    // Water: the pointer stirs the fluid with its (smoothed) velocity; the
    // field is stepped and re-uploaded only while something is still moving.
    if (pointerSeen) {
      if (brushPrev.valid) {
        const vk = 1 - Math.exp(-dt * 18);
        brush.vx += (Math.max(-4, Math.min(4, (target.x - brushPrev.x) / dt)) - brush.vx) * vk;
        brush.vy += (Math.max(-4, Math.min(4, (target.y - brushPrev.y) / dt)) - brush.vy) * vk;
      }
      brushPrev.x = target.x; brushPrev.y = target.y; brushPrev.valid = true;
      brush.x = target.x; brush.y = target.y;
      brush.active = Math.hypot(brush.vx, brush.vy) > 0.01;
    } else {
      brush.active = false;
    }
    if (brush.active || flow.live) {
      flow.step(dt, brush);
      flow.write(flowData);
      if (flowUniform.value) flowUniform.value.needsUpdate = true;
    }

    // Orientation: the cloud and constellation turn freely; the screen settles into a
    // gentle, pointer-aware tilt that faces you in the final section.
    spin += (dt * lerp(0.12, 0.16, netMix) * (1 - screenMix) + ds * 2 * (1 - screenMix)) * (1 - logoMix) * (1 - pipeMix);
    e.set(0.18 * Math.sin(t * 0.25) + 0.22 * netMix, spin, 0.06 * netMix);
    qA.setFromEuler(e);
    e.set(0.05 * Math.sin(t * 0.4) - ptr.y * 0.12, 0.22 * Math.sin(t * 0.3) + ptr.x * 0.2, 0);
    qB.setFromEuler(e);
    qA.slerp(qB, logoMix);
    const faceY = lerp(-0.26, 0, smooth(2.2, 2.9, st));
    e.set(0.05 - ptr.y * 0.1, faceY + ptr.x * 0.15, 0);
    qB.setFromEuler(e);
    qA.slerp(qB, screenMix);
    e.set(0.16 - ptr.y * 0.1, -0.18 + ptr.x * 0.18 + 0.05 * Math.sin(t * 0.2), 0);
    qB.setFromEuler(e);
    qA.slerp(qB, pipeMix);

    group.position.copy(pos);
    group.quaternion.copy(qA);
    group.scale.setScalar(scale);

    camera.position.set(ptr.x * 0.25, ptr.y * 0.15, CAMERA_Z);
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
    if (readyCount < 2 && ++readyCount === 2) onReady?.();
  };
  // Compile the shaders before the first frame, in parallel where the driver
  // supports it (KHR_parallel_shader_compile), so the first render does not
  // stall the main thread.
  let destroyed = false;
  renderer
    .compileAsync(scene, camera)
    .catch(() => {})
    .then(() => {
      if (!destroyed) raf = requestAnimationFrame(frame);
    });

  return {
    measure,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', measure);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointer);
      points.geometry.dispose(); (points.material as THREE.Material).dispose();
      ambient.geometry.dispose(); (ambient.material as THREE.Material).dispose();
      screen.geometry.dispose(); (screen.material as THREE.Material).dispose();
      maps.forEach((m) => m.dispose());
      atlas?.dispose();
      cards.forEach((m) => { m.geometry.dispose(); (m.material as THREE.Material).dispose(); });
      flowUniform.value?.dispose();
      renderer.dispose();
    },
  };
}

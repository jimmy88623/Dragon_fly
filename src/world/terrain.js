import * as THREE from 'three';
import { fbm, ridged, noise2, smooth, lerp, clamp } from '../core/noise.js';
import { U } from '../core/shared.js';
import { assets } from '../core/assets.js';

/** 六座島：每座有自己的地貌、色調與地標 */
export const ISLANDS = [
  { id: 'home', name: '晨風島', x: 0, z: 0, r: 175, base: 9, peak: 62, px: -78, pz: -72, pr: 74, seed: 11, beach: [0.55, 0.84],
    grassA: 0x506430, grassB: 0x8a9048, rock: 0x8c857a, snow: 999, tree: ['leaf', 'leaf', 'pine'], n: 210,
    flats: [[0, 40, 46, 10], [62, -10, 40, 12], [-10, -30, 34, 13]],
    paths: [[63, -5, 40, 16], [40, 16, 12, 44], [12, 44, 5, 74], [5, 74, 40, 100], [40, 100, 82, 128], [63, -5, 30, -24], [30, -24, -8, -30], [12, 44, -34, 62]] },
  { id: 'pine', name: '松濤島', x: 430, z: -270, r: 140, base: 14, peak: 78, px: 30, pz: -20, pr: 80, seed: 23, beach: [-0.8, 0.6],
    grassA: 0x3c5232, grassB: 0x6c7c44, rock: 0x7a7c7c, snow: 80, tree: ['pine'], n: 300, flats: [[-48, 40, 26, 17]], paths: [[-48, 40, -92, 66], [-48, 40, -62, 14], [-62, 14, -30, -30]] },
  { id: 'blossom', name: '落櫻島', x: -450, z: -220, r: 130, base: 12, peak: 46, px: -30, pz: -30, pr: 70, seed: 37, beach: [0.9, 0.4],
    grassA: 0x546a38, grassB: 0x949656, rock: 0x928678, snow: 999, tree: ['blossom', 'blossom', 'leaf'], n: 230, flats: [[40, 30, 28, 15]], paths: [[40, 30, 98, 44], [40, 30, 22, 52], [22, 52, -20, 70]] },
  { id: 'frost', name: '霜冠峰', x: 60, z: -690, r: 210, base: 16, peak: 215, px: 0, pz: -20, pr: 118, seed: 53, beach: [0, 1],
    grassA: 0x4a5848, grassB: 0x84886c, rock: 0x7e848c, snow: 33, tree: ['pine'], n: 190, flats: [[20, 118, 30, 22]], paths: [[20, 118, 6, 176], [20, 118, -14, 128], [20, 118, 62, 92]] },
  { id: 'mesa', name: '赤岩島', x: -390, z: 400, r: 140, base: 12, peak: 74, px: -20, pz: 10, pr: 88, seed: 71, beach: [0.7, -0.7], mesa: true,
    grassA: 0x6e5c30, grassB: 0x9a7c44, rock: 0xa86a4c, snow: 999, tree: ['autumn'], n: 130, flats: [[62, -46, 26, 14]], paths: [[62, -46, 98, -98], [62, -46, 46, -72], [62, -46, 88, 8], [88, 8, 60, 64]] },
  { id: 'ruin', name: '古環島', x: 420, z: 350, r: 120, base: 13, peak: 22, px: 0, pz: 0, pr: 60, seed: 89, beach: [-0.7, -0.7],
    grassA: 0x465e38, grassB: 0x7c8a50, rock: 0x86867e, snow: 999, tree: ['leaf', 'pine'], n: 110, flats: [[0, 0, 52, 19]], paths: [[0, 0, -78, -78], [0, 0, 44, 40], [0, 0, -30, 48]] },
];

function rawHeight(I, dx, dz) {
  const len = Math.hypot(dx, dz) || 1e-4;
  const nx = dx / len, nz = dz / len;
  const wob = noise2(nx * 1.7 + 9, nz * 1.7 + 9, I.seed) * 0.34 + noise2(dx * 0.022, dz * 0.022, I.seed + 5) * 0.2;
  const d = len / (I.r * (0.74 + wob));
  const beach = smooth(0.35, 0.95, nx * I.beach[0] + nz * I.beach[1]);
  const coast = 1 - smooth(lerp(0.88, 0.42, beach), 1.03, d);
  let h = I.base + (fbm(dx * 0.014, dz * 0.014, 4, I.seed) - 0.5) * 16;
  const pd = Math.hypot(dx - I.px, dz - I.pz) / I.pr;
  const m = Math.exp(-pd * pd * 1.5);
  if (I.mesa) {
    let k = m * (0.65 + 0.7 * fbm(dx * 0.02, dz * 0.02, 4, I.seed + 3));
    const st = k * 5, f = Math.floor(st);
    k = (f + smooth(0.55, 0.95, st - f)) / 5;
    h += I.peak * k;
  } else {
    h += I.peak * m * (0.42 + 0.75 * ridged(dx * 0.0125, dz * 0.0125, 5, I.seed + 7));
  }
  for (const [fx, fz, fr, fy] of I.flats) {
    const t = 1 - smooth(fr * 0.55, fr * 1.25, Math.hypot(dx - fx, dz - fz));
    h = lerp(h, fy + (noise2(dx * 0.06, dz * 0.06, I.seed) - 0.5) * 0.9, t);
  }
  return lerp(-16, h, Math.pow(coast, 0.85));
}

/** 地表材質：依坡度、高度混合草、岩、沙、雪；細節全在 shader 內計算 */
export const pathUniforms = (I) => { const v = Array.from({ length: 8 }, (_, i) => { const p = I.paths[i]; return p ? new THREE.Vector4(p[0] + I.x, p[1] + I.z, p[2] + I.x, p[3] + I.z) : new THREE.Vector4(9e3, 9e3, 9e3, 9e3); }); return v; };
export const PATH_GLSL = /* glsl */ `
uniform vec4 uPath[8];
float pathMask(vec2 p){
  vec2 w = p + (vec2(texture2D(uNoise, p*0.02).r, texture2D(uNoise, p*0.02+0.5).b)-0.5)*9.0;
  float d = 1e4;
  for(int i=0;i<8;i++){ vec2 a=uPath[i].xy, b=uPath[i].zw-a, q=w-a; float h=clamp(dot(q,b)/max(dot(b,b),0.01),0.0,1.0); d=min(d,length(q-b*h)); }
  return 1.0 - smoothstep(1.3, 2.7, d + (texture2D(uNoise, p*0.16).g-0.5)*1.6);
}
`;
export const GRASS_GLSL = /* glsl */ `
vec3 grassTint(vec3 a, vec3 b, vec2 p){
  float n = texture2D(uNoise, p*0.0065).r;
  float m = texture2D(uNoise, p*0.031).b;
  return mix(a, b, smoothstep(0.3, 0.72, n*0.65 + m*0.35));
}
float cloudShade(vec2 p){
  float n = texture2D(uNoise, p*0.0011 - uTime*vec2(0.0018, 0.0004)).r;
  return mix(0.55, 1.0, smoothstep(0.62, 0.44, n));
}
`;
function terrainMaterial(I) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNoise: U.uNoise, uTime: U.uTime, uSunV: U.uSun, uPath: { value: pathUniforms(I) },
      gA: { value: new THREE.Color(I.grassA) }, gB: { value: new THREE.Color(I.grassB) },
      rk: { value: new THREE.Color(I.rock) }, sn: { value: I.snow }, ms: { value: I.mesa ? 1 : 0 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix*vec4(transformed,1.0)).xyz; vWN = normal;');
    const T = assets.tex; Object.assign(s.uniforms, { tG: { value: T.grass }, tGn: { value: T.grass_n }, tD: { value: T.soil }, tDn: { value: T.soil_n }, tR: { value: T.rock }, tRn: { value: T.rock_n }, tS: { value: T.sand }, tSn: { value: T.sand_n }, tW: { value: T.snow } });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; varying vec3 vWN; uniform sampler2D uNoise, tG, tGn, tD, tDn, tR, tRn, tS, tSn, tW; uniform vec3 gA, gB, rk; uniform float sn, ms, uTime;
      float gWet, gRo, gAO; vec3 gWN;
      ${GRASS_GLSL}
      ${PATH_GLSL}
      // 兩種尺度交錯，消除貼圖重複感
      vec4 two(sampler2D t, vec2 p, float k){ return mix(texture2D(t, p*k), texture2D(t, p.yx*k*0.31+0.37), 0.42); }`)
      .replace('#include <color_fragment>', `
        vec3 wn = normalize(vWN), w = pow(abs(wn), vec3(5.0)); w /= w.x+w.y+w.z; float dist = length(vViewPosition), near = smoothstep(170.0, 12.0, dist);
        float n1 = texture2D(uNoise, vWP.xz*0.017).r, n2 = texture2D(uNoise, vWP.xz*0.07).b, big = texture2D(uNoise, vWP.xz*0.0034).b;
        vec4 g = two(tG, vWP.xz, 0.34), d = two(tD, vWP.xz, 0.30), sa = two(tS, vWP.xz, 0.16), sw = two(tW, vWP.xz, 0.11);
        float kR = 0.085; vec4 r = texture2D(tR, vWP.zy*kR)*w.x + texture2D(tR, vWP.xz*kR)*w.y + texture2D(tR, vWP.xy*kR)*w.z, r2 = texture2D(tR, vWP.zy*kR*0.19)*w.x + texture2D(tR, vWP.xz*kR*0.19)*w.y + texture2D(tR, vWP.xy*kR*0.19)*w.z;
        float slope = wn.y;
        // 高度混合：材質交界依顆粒高低互相咬合
        float wR = smoothstep(0.80, 0.68, slope + (n2-0.5)*0.16 + (r.a-0.5)*0.12);
        float wD = clamp(smoothstep(0.90, 0.80, slope + (n1-0.5)*0.2) + smoothstep(0.60, 0.72, n1*0.6+n2*0.4)*0.75, 0.0, 1.0); float pm = pathMask(vWP.xz); wD = max(wD, pm); wD = smoothstep(0.32, 0.68, wD + (d.a-g.a)*0.42);
        float wS = smoothstep(3.9, 2.1, vWP.y + (n2-0.5)*2.0) * smoothstep(0.7, 0.86, slope);
        float wW = smoothstep(sn-8.0, sn+14.0, vWP.y + (n1-0.5)*34.0 + (r.a-0.5)*14.0) * smoothstep(0.34, 0.56, slope + (r.a-0.5)*0.3);
        vec3 tint = grassTint(gA, gB, vWP.xz); vec3 grass = mix(vec3(1.0), g.rgb/vec3(0.085,0.09,0.035), 0.72)*tint*1.0; grass = mix(grass, grass*vec3(1.35,1.12,0.72), smoothstep(0.5,0.75,big)*0.55);
        float strata = texture2D(uNoise, vec2(vWP.y*0.03 + n2*0.05, 0.3)).b; vec3 rock = (r.rgb*0.6+r2.rgb*0.4)/0.27*rk*1.0*mix(1.0, 0.55+0.9*strata, 0.35+ms*0.5);
        rock = mix(rock, vec3(0.075,0.09,0.035)*(0.5+g.a), smoothstep(0.45,0.8,slope+(n1-0.5)*0.7)*0.6*(1.0-ms*0.6));
        vec3 dirt = d.rgb*1.25*mix(vec3(1.0), rk/0.24, 0.3+ms*0.5);
        vec3 col = mix(grass, dirt, wD); col = mix(col, rock, wR); col = mix(col, sa.rgb*0.9, wS); col = mix(col, sw.rgb*vec3(0.86,0.91,1.0)*0.82, wW);
        gWet = smoothstep(1.6, 0.15, vWP.y + (n2-0.5)*0.7); col *= mix(1.0, 0.38, gWet); col *= mix(0.86, 1.0, wR) ; col *= cloudShade(vWP.xz)*(0.8+0.4*big);
        diffuseColor.rgb = col;
        vec4 ng = texture2D(tGn, vWP.xz*0.34), nd = texture2D(tDn, vWP.xz*0.30), ns = texture2D(tSn, vWP.xz*0.16); vec4 rx = texture2D(tRn, vWP.zy*kR), ry = texture2D(tRn, vWP.xz*kR), rz = texture2D(tRn, vWP.xy*kR);
        vec4 fl = mix(mix(ng, nd, wD), ns, wS); fl = mix(fl, vec4(0.5,0.5,0.55,1.0), wW*0.8); vec3 dF = vec3(fl.x-0.5, 0.0, fl.y-0.5)*1.35*near; float farR = smoothstep(620.0, 60.0, dist);
        vec3 dR = (vec3(0.0,rx.y-0.5,rx.x-0.5)*w.x + vec3(ry.x-0.5,0.0,ry.y-0.5)*w.y + vec3(rz.x-0.5,rz.y-0.5,0.0)*w.z)*3.0*farR;
        gWN = normalize(wn + mix(dF, dR, wR*(1.0-wW*0.7))); gRo = mix(mix(fl.z, rx.z*w.x+ry.z*w.y+rz.z*w.z, wR), 0.28, gWet*0.8); gAO = mix(1.0, mix(fl.a, rx.a*w.x+ry.a*w.y+rz.a*w.z, wR), 0.75);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gRo, 0.25, 1.0);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix*vec4(gWN,0.0)).xyz);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO*gAO; reflectedLight.directDiffuse *= mix(1.0, gAO, 0.4);');
  };
  return m;
}

export class Terrain {
  constructor(scene, q) {
    this.islands = ISLANDS.map((I) => {
      const half = I.r * 1.3;
      const N = Math.round((I.r > 160 ? 270 : 200) * q.grid);
      const H = new Float32Array((N + 1) * (N + 1));
      const step = (half * 2) / N;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = rawHeight(I, -half + i * step, -half + j * step);
      const isl = { ...I, half, N, H, step };
      scene.add((isl.mesh = this.#mesh(isl)));
      // 給草地 shader 用的高度貼圖
      const half16 = new Uint16Array(H.length);
      for (let k = 0; k < H.length; k++) half16[k] = THREE.DataUtils.toHalfFloat(H[k]);
      const t = new THREE.DataTexture(half16, N + 1, N + 1, THREE.RedFormat, THREE.HalfFloatType);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      isl.tex = t;
      return isl;
    });
    // 全海域高度圖：海水深淺、岸邊浪花、小地圖共用
    this.mapHalf = 1150;
    const M = (this.mapN = 640);
    this.map = new Float32Array(M * M);
    const m16 = new Uint16Array(M * M);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const h = this.heightAt(((i + 0.5) / M * 2 - 1) * this.mapHalf, ((j + 0.5) / M * 2 - 1) * this.mapHalf);
      this.map[j * M + i] = h;
      m16[j * M + i] = THREE.DataUtils.toHalfFloat(clamp(h, -16, 50));
    }
    this.mapTex = new THREE.DataTexture(m16, M, M, THREE.RedFormat, THREE.HalfFloatType);
    this.mapTex.minFilter = this.mapTex.magFilter = THREE.LinearFilter;
    this.mapTex.needsUpdate = true;
  }

  #mesh(I) {
    const { N, H, half, step } = I, W = N + 1;
    const pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3), idx = [];
    const at = (i, j) => H[clamp(j, 0, N) * W + clamp(i, 0, N)];
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const k = (j * W + i) * 3;
      pos[k] = -half + i * step; pos[k + 1] = at(i, j); pos[k + 2] = -half + j * step;
      const nx = at(i - 1, j) - at(i + 1, j), nz = at(i, j - 1) - at(i, j + 1), l = Math.hypot(nx, 2 * step, nz);
      nor[k] = nx / l; nor[k + 1] = (2 * step) / l; nor[k + 2] = nz / l;
      if (i < N && j < N && Math.max(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)) > -9) {
        const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, terrainMaterial(I));
    mesh.position.set(I.x, 0, I.z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  heightOn(I, x, z) {
    const u = (x - I.x + I.half) / I.step, v = (z - I.z + I.half) / I.step;
    if (u < 0 || v < 0 || u >= I.N || v >= I.N) return -20;
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, W = I.N + 1, k = j * W + i;
    const a = I.H[k], b = I.H[k + 1], c = I.H[k + W], d = I.H[k + W + 1];
    return fx + fz < 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }

  heightAt(x, z) {
    let h = -20;
    for (const I of this.islands) h = Math.max(h, this.heightOn(I, x, z));
    return h;
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 1.2;
    return out.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize();
  }

  nearest(x, z) {
    let best = null, bd = Infinity;
    for (const I of this.islands) { const d = Math.hypot(x - I.x, z - I.z) - I.r; if (d < bd) { bd = d; best = I; } }
    return { island: best, dist: bd };
  }
}

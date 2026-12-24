import * as THREE from 'three';
import { fbm, ridged, noise2, smooth, lerp, clamp } from '../core/noise.js';
import { U } from '../core/shared.js';

/** 六座島：每座有自己的地貌、色調與地標 */
export const ISLANDS = [
  { id: 'home', name: '晨風島', x: 0, z: 0, r: 175, base: 9, peak: 62, px: -78, pz: -72, pr: 74, seed: 11, beach: [0.55, 0.84],
    grassA: 0x4f8a2c, grassB: 0x9dbb45, rock: 0x7d7468, snow: 999, tree: ['leaf', 'leaf', 'pine'], n: 210,
    flats: [[0, 40, 46, 10], [62, -10, 40, 12], [-10, -30, 34, 13]],
    paths: [[63, -5, 40, 16], [40, 16, 12, 44], [12, 44, 5, 74], [5, 74, 40, 100], [40, 100, 82, 128], [63, -5, 30, -24], [30, -24, -8, -30], [12, 44, -34, 62]] },
  { id: 'pine', name: '松濤島', x: 430, z: -270, r: 140, base: 14, peak: 78, px: 30, pz: -20, pr: 80, seed: 23, beach: [-0.8, 0.6],
    grassA: 0x2f6a3a, grassB: 0x6f9a48, rock: 0x6b7278, snow: 80, tree: ['pine'], n: 300, flats: [[-48, 40, 26, 17]], paths: [[-48, 40, -92, 66], [-48, 40, -62, 14], [-62, 14, -30, -30]] },
  { id: 'blossom', name: '落櫻島', x: -450, z: -220, r: 130, base: 12, peak: 46, px: -30, pz: -30, pr: 70, seed: 37, beach: [0.9, 0.4],
    grassA: 0x5a9440, grassB: 0xb4c65a, rock: 0x8d8078, snow: 999, tree: ['blossom', 'blossom', 'leaf'], n: 230, flats: [[40, 30, 28, 15]], paths: [[40, 30, 98, 44], [40, 30, 22, 52], [22, 52, -20, 70]] },
  { id: 'frost', name: '霜冠峰', x: 60, z: -690, r: 210, base: 16, peak: 215, px: 0, pz: -20, pr: 118, seed: 53, beach: [0, 1],
    grassA: 0x5f8a74, grassB: 0xb4c8b0, rock: 0x7c8698, snow: 33, tree: ['pine'], n: 190, flats: [[20, 118, 30, 22]], paths: [[20, 118, 6, 176], [20, 118, -14, 128], [20, 118, 62, 92]] },
  { id: 'mesa', name: '赤岩島', x: -390, z: 400, r: 140, base: 12, peak: 74, px: -20, pz: 10, pr: 88, seed: 71, beach: [0.7, -0.7], mesa: true,
    grassA: 0x9a7a2e, grassB: 0xd09a3c, rock: 0xa8573a, snow: 999, tree: ['autumn'], n: 130, flats: [[62, -46, 26, 14]], paths: [[62, -46, 98, -98], [62, -46, 46, -72], [62, -46, 88, 8], [88, 8, 60, 64]] },
  { id: 'ruin', name: '古環島', x: 420, z: 350, r: 120, base: 13, peak: 22, px: 0, pz: 0, pr: 60, seed: 89, beach: [-0.7, -0.7],
    grassA: 0x3f8a50, grassB: 0x8fc06a, rock: 0x84857c, snow: 999, tree: ['leaf', 'pine'], n: 110, flats: [[0, 0, 52, 19]], paths: [[0, 0, -78, -78], [0, 0, 44, 40], [0, 0, -30, 48]] },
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
  return mix(0.62, 1.0, smoothstep(0.62, 0.44, n));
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
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; varying vec3 vWN; uniform sampler2D uNoise; uniform vec3 gA, gB, rk; uniform float sn, ms, uTime; uniform vec3 uSunV;
      float gRock, gWet;
      ${GRASS_GLSL}
      ${PATH_GLSL}
      float rockH(vec3 p, vec3 n){
        vec3 w = pow(abs(n), vec3(4.0)); w /= w.x+w.y+w.z;
        float a = texture2D(uNoise, p.zy*vec2(0.05,0.11)).r*w.x + texture2D(uNoise, p.xy*vec2(0.05,0.11)).r*w.z + texture2D(uNoise, p.xz*0.06).r*w.y;
        float b = texture2D(uNoise, p.zy*vec2(0.13,0.3)).g*w.x + texture2D(uNoise, p.xy*vec2(0.13,0.3)).g*w.z + texture2D(uNoise, p.xz*0.2).g*w.y;
        return a*0.65 + b*0.35;
      }`)
      .replace('#include <color_fragment>', `
        vec3 wn = normalize(vWN);
        float rh = rockH(vWP, wn);
        float fine = texture2D(uNoise, vWP.xz*0.35).g;
        vec3 grass = grassTint(gA, gB, vWP.xz) * (0.72 + 0.5*fine);
        float strata = texture2D(uNoise, vec2(vWP.y*0.045 + rh*0.12, 0.3)).b;
        vec3 rock = rk * (0.38 + 1.05*rh) * mix(1.0, 0.72 + 0.6*strata, 0.5 + ms*0.5);
        rock = mix(rock, rock*vec3(0.72,0.9,0.6), smoothstep(0.35,0.8,wn.y)*0.5);
        float dirt = smoothstep(0.88, 0.8, wn.y + (rh-0.5)*0.25);
        gRock = smoothstep(0.79, 0.69, wn.y + (rh-0.5)*0.3);
        vec3 col = mix(grass, vec3(0.30,0.22,0.13)*(0.6+0.8*fine), dirt*0.7);
        // 泥土小徑與嵌石
        float pm = pathMask(vWP.xz) * (1.0-gRock);
        vec2 sp = vWP.xz*0.62 + (texture2D(uNoise, vWP.xz*0.05).rg-0.5)*1.4; vec2 si = floor(sp), sf = fract(sp)-0.5;
        float stone = smoothstep(0.43, 0.34, length(sf + (fract(sin(vec2(dot(si,vec2(127.1,311.7)),dot(si,vec2(269.5,183.3))))*43758.5)-0.5)*0.3));
        vec3 pcol = mix(vec3(0.36,0.26,0.15)*(0.65+0.6*fine), vec3(0.46,0.43,0.38)*(0.6+0.7*rh), stone*step(0.35, fract(sin(dot(si,vec2(12.9,78.2)))*43758.5)));
        col = mix(col, pcol, pm);
        // 草地上的苜蓿、落葉與碎石斑駁
        float speck = texture2D(uNoise, vWP.xz*0.9).a;
        col *= 1.0 + (1.0-gRock)*(speck-0.5)*0.28*smoothstep(90.0, 10.0, length(vViewPosition));
        col = mix(col, rock, gRock);
        float sand = smoothstep(3.6, 1.9, vWP.y + (rh-0.5)*2.4) * smoothstep(0.7, 0.86, wn.y);
        col = mix(col, vec3(0.80,0.65,0.43)*(0.78+0.34*fine)*(0.93+0.13*sin(vWP.x*1.9+vWP.z*2.6+rh*14.0)), sand);
        float snow = smoothstep(sn-8.0, sn+14.0, vWP.y + (rh-0.5)*46.0) * smoothstep(0.3, 0.5, wn.y + (rh-0.5)*0.35);
        col = mix(col, vec3(0.86,0.91,0.98), snow);
        gRock *= 1.0 - snow;
        gWet = smoothstep(1.4, 0.2, vWP.y);
        col *= mix(1.0, 0.5, gWet);
        col *= cloudShade(vWP.xz);
        diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.35, gWet);')
      .replace('#include <normal_fragment_maps>', `
        { // 由岩石高度場推導凹凸法線
          float hh = rh * (0.25 + gRock*1.7);
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec3 g = sign(det) * (dFdx(hh)*r1 + dFdy(hh)*r2);
          float far = smoothstep(420.0, 40.0, length(vViewPosition)) * smoothstep(0.02, 0.3, dot(normalize(vWN), uSunV)); // 背光面不加凹凸，避免漏光白點
          normal = normalize(abs(det)*normal - g*far*0.9);
        }`);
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

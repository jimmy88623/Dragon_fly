import * as THREE from 'three';
import { U } from '../core/shared.js';
import { mulberry32, noise2, fbm, lerp } from '../core/noise.js';
import { GRASS_GLSL, PATH_GLSL, pathUniforms } from './terrain.js';

function leafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), rng = mulberry32(5);
  for (let i = 0; i < 62; i++) {
    const a = rng() * 6.283, d = Math.sqrt(rng()) * 92, l = 22 + rng() * 16, v = 150 + rng() * 105;
    x.save(); x.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); x.rotate(a + (rng() - 0.5) * 1.6);
    x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.moveTo(-l * 0.5, 0); x.quadraticCurveTo(0, -l * 0.42, l * 0.6, 0); x.quadraticCurveTo(0, l * 0.42, -l * 0.5, 0); x.fill();
    x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const SWAY = `
  #ifdef USE_INSTANCING
    vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  #else
    vec3 ip = vec3(0.0);
  #endif
  float sw = smoothstep(1.0, 7.0, position.y);
  transformed.x += sin(uTime*1.3 + ip.x*0.11 + position.y*0.35) * 0.14 * sw + sin(uTime*3.7 + position.x*2.1 + position.z*1.7 + ip.z)*0.05*sw;
  transformed.z += cos(uTime*1.1 + ip.z*0.13 + position.y*0.3) * 0.11 * sw;
`;
function swayMat(opts, extra = '') {
  const m = new THREE.MeshStandardMaterial(opts);
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.uTime; s.uniforms.uSunV = U.uSun; s.uniforms.uNightV = U.uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>' + SWAY);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunV; uniform float uNightV;')
      // 卡片葉雙面都用球面法線，避免背面全黑
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + (extra ? 'normal = normalize(vNormal); nonPerturbedNormal = normal;' : ''))
      .replace('#include <emissivemap_fragment>', extra ? `
        vec3 sv = normalize((viewMatrix*vec4(uSunV,0.0)).xyz);
        float bl = pow(max(dot(normalize(vViewPosition), -sv), 0.0), 3.0);
        totalEmissiveRadiance += diffuseColor.rgb * (0.05 + bl*0.55) * (1.0-uNightV*0.85);` : '');
  };
  return m;
}

/** 闊葉樹：以朝外法線的葉片卡堆成蓬鬆樹冠 */
export function leafyGeometry(seed, cards, blobs = [[0, 5.6, 0, 2.1], [1.5, 4.9, 0.5, 1.6], [-1.3, 5.0, -0.7, 1.6], [0.2, 4.7, 1.5, 1.45], [-0.3, 4.6, -1.6, 1.4], [0.1, 6.9, 0.1, 1.4]], size = 1, y0 = 3.4, y1 = 7.6) {
  const rng = mulberry32(seed), p = [], n = [], uv = [], c = [], idx = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    const b = blobs[i % blobs.length];
    const u = rng() * 2 - 1, a = rng() * 6.283, r = Math.sqrt(1 - u * u);
    nn.set(Math.cos(a) * r, u, Math.sin(a) * r);
    const cx = b[0] + nn.x * b[3] * 0.8, cy = b[1] + nn.y * b[3] * 0.72, cz = b[2] + nn.z * b[3] * 0.8;
    e.set(rng() * 6.28, rng() * 6.28, rng() * 6.28); q.setFromEuler(e);
    const s = (0.85 + rng() * 0.6) * size, k = p.length / 3, sh = lerp(0.42, 1.08, Math.min(1, Math.max(0, (cy - y0) / (y1 - y0)))) * (0.85 + rng() * 0.3);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      v.set(x * s, y * s, 0).applyQuaternion(q);
      p.push(cx + v.x, cy + v.y, cz + v.z);
      const nx = nn.x + v.x * 0.25, ny = nn.y + 0.35 + v.y * 0.25, nz = nn.z + v.z * 0.25, l = Math.hypot(nx, ny, nz);
      n.push(nx / l, ny / l, nz / l); uv.push((x + 1) / 2, (y + 1) / 2); c.push(sh, sh, sh);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  return geo(p, n, uv, c, idx);
}
export function geo(p, n, uv, c, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  if (n) g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(idx);
  if (!n) g.computeVertexNormals();
  return g;
}
/** 針葉樹：多層下垂鋸齒裙片 */
function pineGeometry(seed) {
  const rng = mulberry32(seed), p = [], uv = [], c = [], idx = [], L = 8, S = 14;
  for (let l = 0; l < L; l++) {
    const t = l / (L - 1), y = 1.7 + t * 6.4, r = lerp(2.15, 0.42, Math.pow(t, 0.85)), h = lerp(2.1, 1.25, t), off = rng() * 6.28, top = p.length / 3;
    p.push(0, y + h, 0); uv.push(0, 0); c.push(0.3, 0.3, 0.3);
    for (let j = 0; j < S * 2; j++) {
      const a = off + (j / (S * 2)) * 6.283, tip = j % 2 === 0, rr = r * (tip ? 1 + rng() * 0.18 : 0.62);
      p.push(Math.cos(a) * rr, y - (tip ? 0.3 + rng() * 0.25 : -0.12), Math.sin(a) * rr); uv.push(0, 0);
      const k = tip ? 1.05 + rng() * 0.25 : 0.42; c.push(k, k, k);
    }
    for (let j = 0; j < S * 2; j++) idx.push(top, top + 1 + ((j + 1) % (S * 2)), top + 1 + j);
  }
  return geo(p, null, uv, c, idx);
}
function trunkGeometry(h, r0, r1, branches) {
  const g = new THREE.CylinderGeometry(r1, r0, h, 8, 5), p = g.attributes.position;
  g.translate(0, h / 2 - 0.4, 0);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), k = 1 + Math.max(0, 0.7 - y) * 0.9;
    p.setX(i, p.getX(i) * k + Math.sin(y * 0.8) * 0.12 * branches); p.setZ(i, p.getZ(i) * k + Math.cos(y * 0.7) * 0.1 * branches);
  }
  g.computeVertexNormals();
  return g;
}
export function rockGeometry(seed, detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 0.72 + 0.42 * noise2(v.x * 1.4 + 5, v.y * 1.4 + v.z * 1.9 + 5, seed) + 0.16 * noise2(v.x * 4 + 9, v.z * 4 + v.y * 3 + 9, seed + 1);
    p.setXYZ(i, v.x * k, v.y * k * 0.82, v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

const TINT = {
  leaf: [0x5c9a2e, 0x8cbf3a, 0x3f8030], blossom: [0xffa9b8, 0xffd0d6, 0xff8fa4], autumn: [0xe07a1f, 0xf0b030, 0xc8431c], pine: [0x2f6b46, 0x3f8050, 0x255a42],
};

/** 雙面片狀植物：背面沿用同一法線，不會變黑 */
export function flat(m) {
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;'); };
  return m;
}

/** 是否落在小徑上或田圃內（保持淨空） */
function cleared(I, x, z, r) {
  if (I.id === 'home' && Math.abs(x - 96) < 14 && Math.abs(z - 26) < 11.5) return true;
  return I.paths.some(([a, b, c, d]) => { const vx = c - a, vz = d - b, px = x - I.x - a, pz = z - I.z - b, t = Math.max(0, Math.min(1, (px * vx + pz * vz) / (vx * vx + vz * vz))); return Math.hypot(px - vx * t, pz - vz * t) < r; });
}

export class Vegetation {
  constructor(scene, terrain, q) {
    this.terrain = terrain; this.trees = [];
    const leafTex = leafTexture();
    const leafG = [leafyGeometry(3, q.touch ? 90 : 190), leafyGeometry(8, q.touch ? 80 : 170)];
    const pineG = pineGeometry(4), leafTrunk = trunkGeometry(5.6, 0.34, 0.14, 1), pineTrunk = trunkGeometry(6.5, 0.24, 0.06, 0);
    const leafM = swayMat({ map: leafTex, alphaTest: 0.42, vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.7 }, 'leaf');
    const pineM = swayMat({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 });
    const barkM = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1 });
    const rockM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    const rockG = [rockGeometry(3), rockGeometry(9)];
    const d = new THREE.Object3D(), col = new THREE.Color(), nor = new THREE.Vector3();
    const inst = (g, m, list, shadow = true) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(g, m, list.length);
      list.forEach((t, i) => {
        d.position.set(t.x, t.y, t.z); d.rotation.set(t.rx || 0, t.r, t.rz || 0); d.scale.set(t.s * (t.sx || 1), t.s * (t.sy || 1), t.s * (t.sx || 1)); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
        if (t.c !== undefined) im.setColorAt(i, col.set(t.c).multiplyScalar(t.v ?? 1));
      });
      im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
      return im;
    };
    this.inst = inst; this.kinds = { leafG, leafM, leafTrunk, pineG, pineM, pineTrunk, barkM };

    for (const I of terrain.islands) {
      const rng = mulberry32(I.seed * 7), sets = { leaf0: [], leaf1: [], pine: [] }, rocks = [[], []];
      const target = Math.round(I.n * q.trees);
      for (let k = 0, made = 0; k < target * 14 && made < target; k++) {
        const a = rng() * 6.283, r = Math.sqrt(rng()) * I.r, x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r;
        const y = terrain.heightOn(I, x, z);
        if (y < 5 || y > (I.id === 'frost' ? 95 : 70)) continue;
        if (terrain.normalAt(x, z, nor).y < 0.8) continue;
        if (I.flats.some((f) => Math.hypot(x - I.x - f[0], z - I.z - f[1]) < f[2] * 0.82)) continue;
        if (cleared(I, x, z, 4.5) || fbm(x * 0.018, z * 0.018, 3, I.seed) < 0.44) continue;
        const kind = I.tree[Math.floor(rng() * I.tree.length)], s = 0.85 + rng() * 0.75;
        const T = { x, y: y - 0.15, z, r: rng() * 6.28, s, kind, c: TINT[kind][Math.floor(rng() * 3)], v: 0.85 + rng() * 0.3, sy: 0.9 + rng() * 0.3 };
        (kind === 'pine' ? sets.pine : rng() > 0.5 ? sets.leaf0 : sets.leaf1).push(T);
        this.trees.push(T); made++;
      }
      inst(leafG[0], leafM, sets.leaf0); inst(leafG[1], leafM, sets.leaf1);
      const strip = (l) => l.map((t) => ({ ...t, c: undefined }));
      inst(leafTrunk, barkM, strip([...sets.leaf0, ...sets.leaf1])); inst(pineG, pineM, sets.pine); inst(pineTrunk, barkM, strip(sets.pine));
      for (let k = 0; k < 110 * q.trees; k++) {
        const a = rng() * 6.283, r = Math.sqrt(rng()) * I.r * 1.05, x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r, y = terrain.heightOn(I, x, z);
        if (y < -2 || cleared(I, x, z, 4) || I.flats.some((f) => Math.hypot(x - I.x - f[0], z - I.z - f[1]) < f[2] * 0.75)) continue;
        const big = Math.pow(rng(), 4);
        rocks[k & 1].push({ x, y: y + 0.05, z, r: rng() * 6.28, rx: rng(), s: 0.4 + big * 3.4, c: I.rock, v: 0.75 + rng() * 0.4 });
      }
      rocks.forEach((l, i) => inst(rockG[i], rockM, l));
    }
    this.#flowers(scene, terrain, q);
    this.#grass(scene, q);
  }

  #flowers(scene, terrain, q) {
    const p = [], c = [], idx = [], uv = [];
    // 一小叢：3 枝花莖 + 五瓣
    for (const [ox, oz, h] of [[0, 0, 0.55], [0.22, 0.1, 0.42], [-0.12, 0.2, 0.36]]) {
      let k = p.length / 3;
      p.push(ox - 0.012, 0, oz, ox + 0.012, 0, oz, ox, h, oz); c.push(0.12, 0.3, 0.06, 0.12, 0.3, 0.06, 0.2, 0.45, 0.1); uv.push(0, 0, 0, 0, 0, 0); idx.push(k, k + 1, k + 2);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * 6.283, b = a + 1.05, m = a + 0.52; k = p.length / 3;
        p.push(ox, h, oz, ox + Math.cos(a) * 0.075, h + 0.03, oz + Math.sin(a) * 0.075, ox + Math.cos(m) * 0.17, h + 0.045, oz + Math.sin(m) * 0.17, ox + Math.cos(b) * 0.075, h + 0.03, oz + Math.sin(b) * 0.075);
        c.push(1.3, 1.1, 0.4, 1, 1, 1, 1, 1, 1, 1, 1, 1); uv.push(0, 0, 0, 0, 0, 0, 0, 0); idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
    }
    const g = geo(p, p.map((_, i) => (i % 3 === 1 ? 1 : 0)), uv, c, idx), m = flat(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }));
    const cols = [0xffffff, 0xffd84a, 0xf07ab0, 0x8a7cf0, 0xff7a4a], rng = mulberry32(99);
    for (const I of terrain.islands) {
      const list = [];
      for (let k = 0; k < 2600 * q.trees; k++) {
        const f = I.flats[k % I.flats.length], a = rng() * 6.283, r = Math.sqrt(rng()) * f[2] * 1.5;
        const x = I.x + f[0] + Math.cos(a) * r, z = I.z + f[1] + Math.sin(a) * r, y = terrain.heightOn(I, x, z);
        const n = noise2(x * 0.09, z * 0.09, 21);
        if (y < 4.5 || n < 0.46 || terrain.normalAt(x, z).y < 0.87 || cleared(I, x, z, 3.4)) continue;
        list.push({ x, y, z, r: rng() * 6.28, s: 1.15 + rng() * 0.8, c: cols[Math.floor(noise2(x * 0.03, z * 0.03, 8) * 4.99)] });
      }
      this.inst(g, m, list, false);
    }
  }

  /** 草海：葉片在鏡頭周圍循環重用，高度直接在 shader 讀取地形貼圖 */
  #grass(scene, q) {
    const g = new THREE.InstancedBufferGeometry();
    const seg = q.touch ? 2 : 3, p = [], idx = [];
    for (let i = 0; i < seg; i++) { const t = i / seg; p.push(-0.5 * (1 - t * 0.55), t, 0, 0.5 * (1 - t * 0.55), t, 0); }
    p.push(0, 1, 0);
    for (let i = 0; i < seg - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    idx.push((seg - 1) * 2, (seg - 1) * 2 + 1, seg * 2);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    const rng = mulberry32(1), o = new Float32Array(q.grass * 4);
    for (let i = 0; i < o.length; i++) o[i] = rng();
    g.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 4));
    g.instanceCount = q.grass;
    this.gu = { uH: { value: null }, uC: { value: new THREE.Vector3() }, uI: { value: new THREE.Vector4() }, gA: { value: new THREE.Color() }, gB: { value: new THREE.Color() }, uTile: { value: q.grassTile }, uPath: { value: pathUniforms(this.terrain.islands[0]) } };
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.6 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.gu, { uNoise: U.uNoise, uTime: U.uTime, uPlayer: U.uPlayer, uSunV: U.uSun, uNightV: U.uNight });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aO; uniform sampler2D uH, uNoise; uniform vec3 uC, gA, gB, uPlayer; uniform vec4 uI; uniform float uTile, uTime;
        varying vec3 vCol;
        ${GRASS_GLSL}
        ${PATH_GLSL}
        float gh(vec2 p){ return texture2D(uH, (p - uI.xy + uI.z)/(2.0*uI.z)*uI.w + (1.0-uI.w)*0.5).r; }
        vec3 gN, gP;`)
        .replace('#include <beginnormal_vertex>', `
          vec2 cell = mod(aO.xy*uTile - uC.xz, uTile) - uTile*0.5;
          vec2 w = uC.xz + cell;
          float h = gh(w);
          gN = normalize(vec3(gh(w-vec2(1.2,0.)) - gh(w+vec2(1.2,0.)), 2.4, gh(w-vec2(0.,1.2)) - gh(w+vec2(0.,1.2))));
          gP = vec3(w.x, h, w.y);
          vec3 objectNormal = gN;`)
        .replace('#include <begin_vertex>', `
          float dens = texture2D(uNoise, gP.xz*0.02).b;
          float keep = smoothstep(0.80, 0.88, gN.y) * smoothstep(3.6, 5.2, h) * smoothstep(0.28, 0.42, dens + aO.w*0.12) * (1.0 - pathMask(gP.xz));
          float seed = step(0.9, fract(aO.w*17.3));
          float edge = 1.0 - smoothstep(0.32, 0.5, length(cell)/uTile);
          float ht = (0.32 + aO.z*0.5 + dens*0.42 + seed*0.35) * keep * edge;
          float an = aO.w*6.283; vec2 f = vec2(cos(an), sin(an));
          float wd = 0.062 + 0.03*aO.z + length(cell)*0.0011;
          float gust = texture2D(uNoise, gP.xz*0.008 - uTime*vec2(0.035,0.012)).r - 0.42;
          vec2 bend = vec2(0.9,0.32)*gust*1.5 + f.yx*0.28 + 0.06*sin(uTime*3.0 + an*4.0);
          vec2 away = gP.xz - uPlayer.xz; float pd = length(away);
          float near = smoothstep(1.3, 0.25, pd) * step(abs(h-uPlayer.y), 1.5);
          bend += away/max(pd,0.01)*near*1.6; ht *= 1.0 - near*0.45;
          float y = position.y;
          vec3 transformed = gP;
          transformed.xz += f*position.x*wd*step(0.02, ht) + bend*y*y*ht;
          transformed.y += y*ht*(1.0 - 0.25*dot(bend,bend)*y) - 0.03;
          vCol = grassTint(gA, gB, gP.xz) * mix(0.42, 1.38, y) * (0.85 + 0.3*aO.z) * cloudShade(gP.xz);
          vCol = mix(vCol, vec3(0.78,0.62,0.28)*mix(0.5,1.25,y), seed*smoothstep(0.5,0.9,y)*0.8);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol; uniform vec3 uSunV; uniform float uNightV;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;')
        .replace('#include <emissivemap_fragment>', `
          vec3 sv = normalize((viewMatrix*vec4(uSunV,0.0)).xyz);
          totalEmissiveRadiance += vCol * pow(max(dot(normalize(vViewPosition), -sv), 0.0), 4.0) * 0.7 * (1.0-uNightV);`);
    };
    this.grass = new THREE.Mesh(g, m);
    this.grass.frustumCulled = false;
    this.grass.receiveShadow = true;
    scene.add(this.grass);
  }

  update(camera, focus) {
    const { island, dist } = this.terrain.nearest(focus.x, focus.z);
    const low = camera.position.y - this.terrain.heightAt(camera.position.x, camera.position.z) < 75;
    this.grass.visible = dist < 60 && low;
    if (!this.grass.visible) return;
    const g = this.gu;
    if (g.uH.value !== island.tex) {
      g.uH.value = island.tex;
      g.uI.value.set(island.x, island.z, island.half, island.N / (island.N + 1));
      g.uPath.value = pathUniforms(island);
      g.gA.value.set(island.grassA); g.gB.value.set(island.grassB);
    }
    g.uC.value.copy(focus);
  }
}

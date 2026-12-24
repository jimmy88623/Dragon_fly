import * as THREE from 'three';
import { Kit, G } from '../core/kit.js';
import { U } from '../core/shared.js';
import { mulberry32, noise2 } from '../core/noise.js';

const PL = 0xf0e4cc, WOOD = 0x6e4a2e, WOOD2 = 0x8f6640, ROOF = [0x1f6f78, 0xb5482f, 0x2f5a8a, 0xc98a2c], STONE = 0x9a958a, STONE2 = 0x7c7a74;

/** 岩石材質：頂點色 + 三平面噪聲紋理與凹凸 */
function rockMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = U.uNoise;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP, vWN;').replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix*vec4(transformed,1.0)).xyz; vWN = mat3(modelMatrix)*normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP, vWN; uniform sampler2D uNoise; float rh;
      float tri(vec3 p, vec3 n, vec2 k){ vec3 w = pow(abs(n), vec3(4.0)); w /= w.x+w.y+w.z; return texture2D(uNoise,p.zy*k).r*w.x + texture2D(uNoise,p.xy*k).r*w.z + texture2D(uNoise,p.xz*k.x).r*w.y; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wn = normalize(vWN); rh = tri(vWP, wn, vec2(0.018,0.07))*0.6 + tri(vWP, wn, vec2(0.09,0.2))*0.4;
        diffuseColor.rgb *= 0.35 + 1.3*smoothstep(0.25,0.75,rh);`)
      .replace('#include <normal_fragment_maps>', `{ float hh = rh*2.4; vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1);
        normal = normalize(abs(det)*normal - sign(det)*(dFdx(hh)*r1 + dFdy(hh)*r2)*smoothstep(420.0, 40.0, length(vViewPosition))); }`);
  };
  return m;
}

function cottage(k, roof, r = 3.2) {
  k.add(G.cyl(r + 0.25, r + 0.45, 1.2, 20), STONE2, [0, 0.2, 0], [0, 0, 0], [1, 1, 1], 0.25);
  k.add(G.cyl(r * 0.92, r, 3.6, 20), PL, [0, 2.4, 0]);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + 0.2; k.add(G.box(0.24, 3.6, 0.24), WOOD, [Math.cos(a) * r * 0.97, 2.4, Math.sin(a) * r * 0.97], [0, -a, 0]); }
  // 帽簷上翹的兩層帽形屋頂
  k.add(G.lathe([[r * 1.55, 3.85], [r * 1.5, 4.0], [r * 1.12, 4.6], [r * 0.72, 5.7], [r * 0.4, 7.1], [0.16, 8.8], [0, 8.9]], 22), roof, [0, 0, 0], [0, 0, 0], [1, 1, 1], 0.3);
  k.add(G.lathe([[r * 1.52, 3.86], [r * 0.9, 4.2]], 22), WOOD, [0, 0, 0], [Math.PI, 0, 0], [1, -1, 1]);
  k.add(G.tor(r * 1.13, 0.09, 6, 30), 0xe8c070, [0, 4.6, 0], [Math.PI / 2, 0, 0]);
  k.add(G.sph(0.24), 0xe8c070, [0, 9.05, 0]);
  k.add(G.box(0.7, 2.6, 0.7), STONE, [r * 0.62, 6.2, 0.3], [0, 0.3, 0], [1, 1, 1], 0.3);
  k.add(G.box(1.35, 2.3, 0.3), WOOD2, [0, 1.95, r * 0.97]); k.add(G.cyl(0.67, 0.67, 0.3, 16), WOOD2, [0, 3.1, r * 0.97], [Math.PI / 2, 0, 0]);
  k.add(G.tor(0.74, 0.1, 6, 16, Math.PI), STONE, [0, 3.1, r * 1.0]);
  k.add(G.box(2, 0.25, 1.2), STONE, [0, 0.75, r + 0.75]); k.add(G.box(2.4, 0.25, 1.2), STONE, [0, 0.45, r + 1.4]);
}
const winMat = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa040, emissiveIntensity: 1.3 });

export class Structures {
  constructor(scene, terrain, q) {
    this.scene = scene; this.terrain = terrain; this.colliders = []; this.platforms = []; this.beacons = []; this.spin = []; this.updrafts = [];
    this.stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
    this.#village(); this.#islets(q); this.#stacks(); this.#arches(); this.#beacons(); this.#ruins(); this.#ribs(); this.#updrafts();
  }

  #village() {
    const T = this.terrain, k = new Kit(), wins = new Kit(), rng = mulberry32(3);
    const spots = [[56, -22, 0], [74, -20, 1], [80, 0, 2], [48, -2, 3], [66, 12, 1]];
    for (const [x, z, c] of spots) {
      const y = T.heightAt(x, z), face = Math.atan2(63 - x, -5 - z), s = 0.9 + rng() * 0.3;
      k.push([x, y - 0.2, z], face, s); cottage(k, ROOF[c]); k.pop();
      wins.push([x, y - 0.2, z], face, s);
      for (const a of [0.9, -0.9, 2.4, -2.4]) wins.add(G.box(0.8, 0.95, 0.16), 0xffffff, [Math.sin(a) * 3.05, 2.7, Math.cos(a) * 3.05], [0, a, 0]);
      wins.pop();
      this.colliders.push({ x, z, r: 4.4 * s, y0: y - 3, y1: y + 8.5 * s });
    }
    // 風車
    const wx = 26, wz = -34, wy = T.heightAt(wx, wz);
    k.push([wx, wy - 0.3, wz], 0.9);
    k.add(G.lathe([[4.1, 0], [3.7, 1], [3.1, 6], [2.5, 12], [2.4, 12.4]], 18), PL, [0, 0, 0], [0, 0, 0], [1, 1, 1], 0.08);
    k.add(G.cyl(4.2, 4.4, 1.4, 18), STONE2, [0, 0.4, 0], [0, 0, 0], [1, 1, 1], 0.3);
    for (const y of [5, 9]) k.add(G.tor(y === 5 ? 3.3 : 2.85, 0.14, 6, 24), WOOD, [0, y, 0], [Math.PI / 2, 0, 0]);
    k.add(G.lathe([[3.3, 12.2], [2.6, 13], [1.3, 15.4], [0.1, 17.4]], 18), ROOF[0], [0, 0, 0], [0, 0, 0], [1, 1, 1], 0.25);
    k.add(G.cyl(0.3, 0.3, 3, 10), WOOD, [0, 12.2, 2.6], [Math.PI / 2, 0, 0]); k.add(G.box(1.4, 2.4, 0.3), WOOD2, [0, 1.9, 3.75], [-0.08, 0, 0]);
    k.pop();
    this.colliders.push({ x: wx, z: wz, r: 4.8, y0: wy - 3, y1: wy + 17 });
    const mill = new Kit();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.283, c = Math.cos(a), s = Math.sin(a);
      mill.add(G.box(0.18, 8.4, 0.18), WOOD, [-s * 4.2, c * 4.2, 0], [0, 0, a]);
      mill.add(G.box(1.7, 6, 0.06), [0xf3e6c8, 0xd8573a][i & 1], [-s * 5.1 + c * 0.85, c * 5.1 + s * 0.85, 0], [0, 0.28, a]);
    }
    mill.add(G.sph(0.55), 0xe8c070);
    const mm = mill.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }));
    const mg = new THREE.Group(); mg.position.set(wx + Math.sin(0.9) * 4.2, wy + 11.9, wz + Math.cos(0.9) * 4.2); mg.rotation.y = 0.9; mg.add(mm); this.scene.add(mg);
    this.spin.push({ o: mm, v: 0.5 });
    // 廣場：石板、水井、路燈、木箱
    const cy = T.heightAt(63, -5);
    for (let i = 0; i < 70; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * 8.5, x = 63 + Math.cos(a) * r, z = -5 + Math.sin(a) * r; k.add(G.cyl(0.55 + rng() * 0.4, 0.8, 0.3, 7), STONE, [x, T.heightAt(x, z) - 0.03, z], [0, rng() * 6, 0], [1, 1, 1], 0.2); }
    k.push([63, cy, -5]); k.add(G.cyl(1.3, 1.4, 1, 16), STONE2, [0, 0.45, 0], [0, 0, 0], [1, 1, 1], 0.4); for (const x of [-1.1, 1.1]) k.add(G.box(0.16, 2.4, 0.16), WOOD, [x, 1.7, 0]); k.add(G.cone(1.8, 1.1, 4), ROOF[1], [0, 3.3, 0], [0, 0.78, 0]); k.pop();
    this.colliders.push({ x: 63, z: -5, r: 1.8, y0: cy - 2, y1: cy + 3 });
    for (const [x, z] of [[55, -10], [70, -12], [72, 4], [56, 5], [38, 14], [24, 26]]) {
      const y = T.heightAt(x, z);
      k.add(G.cyl(0.08, 0.13, 3.4, 8), WOOD, [x, y + 1.6, z]); k.add(G.cone(0.42, 0.35, 6), ROOF[0], [x, y + 3.95, z]); wins.add(G.cyl(0.2, 0.15, 0.5, 8), 0xffffff, [x, y + 3.55, z]);
    }
    for (let i = 0; i < 12; i++) { const a = rng() * 6.28, x = 60 + Math.cos(a) * 17, z = -5 + Math.sin(a) * 15, s = 0.6 + rng() * 0.5; k.add(G.box(1, 1, 1), WOOD2, [x, T.heightAt(x, z) + s * 0.45, z], [0, rng() * 3, 0], [s, s, s], 0.2); }
    // 碼頭與小船：沿海灘方向找到岸線
    const dir = new THREE.Vector2(0.55, 0.84).normalize(); let d = 60;
    while (T.heightAt(dir.x * d, dir.y * d) > 1.6 && d < 230) d += 1;
    const ang = Math.atan2(dir.x, dir.y);
    k.push([dir.x * d, 1.9, dir.y * d], ang);
    for (let i = 0; i < 34; i++) k.add(G.box(3.2, 0.16, 0.86), i % 3 ? WOOD2 : 0x7d5836, [0, 0, i * 0.95 - 5], [0, (rng() - 0.5) * 0.04, 0]);
    for (let i = 0; i < 9; i++) for (const x of [-1.6, 1.6]) k.add(G.cyl(0.17, 0.2, 9, 8), WOOD, [x, -3.3, i * 4 - 4]);
    for (const [x, z, r] of [[4.4, 18, 0.2], [-4.8, 24, -0.3]]) {
      k.push([x, -1.75, z], r); k.add(new THREE.SphereGeometry(1, 16, 8, 0, 6.283, Math.PI / 2, Math.PI / 2), 0x8a4a2a, [0, 0.6, 0], [0, 0, 0], [1.15, 1.2, 3.1]); k.add(G.box(1.9, 0.08, 0.5), WOOD2, [0, 0.35, 0]); k.add(G.cyl(0.07, 0.1, 5, 8), WOOD, [0, 2.6, 0.5]); k.add(G.cone(1.5, 3.6, 3), 0xf3e6c8, [0, 3, -0.3], [0, 0.5, 0], [0.12, 1, 1]); k.pop();
    }
    k.pop();
    this.scene.add(k.mesh());
    const wm = wins.mesh(winMat); wm.castShadow = false; this.scene.add(wm);
  }

  /** 浮空小島：草頂、垂掛岩錐、瀑布 */
  #islets(q) {
    const defs = [[-120, 96, 150, 24, 1], [150, 122, -110, 28, 1], [230, 90, 130, 20, 0], [-210, 140, -40, 26, 1], [-120, 165, -420, 30, 1], [250, 150, -480, 22, 0], [-190, 82, 250, 18, 0], [210, 175, 30, 17, 0], [20, 120, 330, 26, 1]];
    const mat = rockMaterial();
    const wmat = (this.fallMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U },
      vertexShader: `varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uTime, uNight; uniform vec3 uHorizon; varying vec2 vU; varying vec3 vW;
        void main(){ float t = 1.0-vU.y; float n = texture2D(uNoise, vec2(vU.x*0.5, vU.y*0.9 + uTime*0.32)).g*0.6 + texture2D(uNoise, vec2(vU.x*1.4, vU.y*2.0 + uTime*0.6)).r*0.5;
          float e = smoothstep(0.0,0.2,vU.x)*smoothstep(1.0,0.8,vU.x); float a = smoothstep(0.32+t*0.32, 0.75, n+0.12)*e*(1.0-smoothstep(0.5,1.0,t))*0.9;
          vec3 c = mix(vec3(0.62,0.84,0.95), vec3(1.0), n)*mix(1.05,0.3,uNight); gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    const V = [], col = new THREE.Color(), gA = new THREE.Color(0x4f8a2c), gB = new THREE.Color(0xa6c44c), rk = new THREE.Color(0x857565), rk2 = new THREE.Color(0x4a4038);
    this.isletTrees = [];
    defs.forEach(([x, y, z, r, fall], n) => {
      const S = 40, pos = [], c = [], idx = [], edge = (a) => 1 + (noise2(Math.cos(a) * 1.8 + 9, Math.sin(a) * 1.8 + 9, n + 50) - 0.5) * 0.55;
      const topH = (px, pz) => noise2(px * 0.12 + 20, pz * 0.12 + 20, n) * 2.6 - 1.3;
      const rings = [[0, 0], [0.35, 0], [0.7, 0], [0.93, 0], [1.0, -0.05], [0.97, -0.16], [0.78, -0.42], [0.6, -0.62], [0.36, -1.02], [0.17, -1.45], [0.03, -1.85]];
      rings.forEach(([rr, yy], i) => {
        for (let j = 0; j < S; j++) {
          const a = (j / S) * 6.283, k = i > 4 ? 1 + (noise2(Math.cos(a) * 3 + 9, Math.sin(a) * 3 + i * 0.9 + 9, n) - 0.5) * 0.75 : 1;
          const R = r * rr * edge(a) * k, px = Math.cos(a) * R, pz = Math.sin(a) * R;
          pos.push(px, i <= 3 ? topH(px, pz) - (i === 3 ? 0.4 : 0) : yy * r + topH(px, pz) * 0.5 * (i === 4 ? 1 : 0) + (noise2(j * 0.8, i * 1.3, n) - 0.5) * r * 0.1, pz);
          i <= 4 ? col.copy(gA).lerp(gB, noise2(px * 0.2 + 5, pz * 0.2 + 5, 4)) : col.copy(rk).lerp(rk2, noise2(j * 0.6, i * 1.7, 6) * 0.8);
          c.push(col.r, col.g, col.b);
        }
      });
      for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < S; j++) { const a = i * S + j, b = i * S + ((j + 1) % S); idx.push(a, b, a + S, b, b + S, a + S); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; this.scene.add(m);
      this.platforms.push({ x, y, z, r: r * 0.86, top: (px, pz) => y + topH(px - x, pz - z), cone: r * 1.75 });
      const rng = mulberry32(n + 200);
      for (let i = 0; i < 5; i++) { const a = rng() * 6.28, d = r * (0.42 + rng() * 0.26), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; this.isletTrees.push({ x: px, y: y + topH(px - x, pz - z) - 0.2, z: pz, r: rng() * 6, s: 0.75 + rng() * 0.5, c: [0xffa9b8, 0x8cbf3a, 0xe8a03a][n % 3], v: 1 }); }
      if (fall) {
        const a = rng() * 6.28, H = 68, W = r * 0.34, R = r * edge(a) * 1.0;
        const fg = new THREE.PlaneGeometry(W, H, 6, 12); const fp = fg.attributes.position;
        for (let i = 0; i < fp.count; i++) { const t = 0.5 - fp.getY(i) / H; fp.setZ(i, Math.sqrt(t) * 7 - 0.6); fp.setX(i, fp.getX(i) * (1 + t * 0.5)); }
        const f = new THREE.Mesh(fg, wmat); f.position.set(x + Math.cos(a) * R * 0.97, y - H / 2 - 0.5, z + Math.sin(a) * R * 0.97); f.rotation.y = Math.atan2(Math.cos(a), Math.sin(a)); f.renderOrder = 6; this.scene.add(f);
      }
    });
  }

  /** 海蝕柱 */
  #stacks() {
    const rng = mulberry32(12), list = [[-60, 215, 13, 58], [-88, 232, 9, 40], [215, 60, 12, 66], [238, 38, 9, 44], [240, -60, 10, 52], [-230, 110, 14, 74], [-256, 84, 9, 46], [-262, 128, 8, 36], [120, -260, 13, 62], [150, -285, 9, 46], [-160, -250, 12, 70], [-180, -278, 8, 40], [270, 210, 11, 54], [300, 190, 8, 38], [-140, 300, 10, 50], [320, -120, 9, 48], [-300, 190, 9, 52]];
    const mat = rockMaterial(), A = new THREE.Color(0x8b7d6e), B = new THREE.Color(0x54493f), Gc = new THREE.Color(0x6f9a3c), c = new THREE.Color();
    list.forEach(([x, z, r, h], n) => {
      const g = new THREE.CylinderGeometry(1, 1, 1, 30, 34, false), p = g.attributes.position, nn = g.attributes.normal, col = [];
      const isTop = []; for (let i = 0; i < p.count; i++) isTop.push(nn.getY(i) > 0.5);
      const lx = (rng() - 0.5) * 6, lz = (rng() - 0.5) * 6;
      for (let i = 0; i < p.count; i++) {
        const t = p.getY(i) + 0.5, a = Math.atan2(p.getZ(i), p.getX(i)), rad = Math.hypot(p.getX(i), p.getZ(i));
        const st = Math.sin(t * h * 0.55 + noise2(Math.cos(a) + 4, Math.sin(a) + 4, n) * 3) * 0.06;
        const k = (1.18 - 0.5 * Math.pow(t, 0.7) + Math.pow(1 - t, 6) * 0.5 + (t > 0.93 ? 0.1 : 0)) * (0.78 + 0.5 * noise2(Math.cos(a) * 1.9 + 7, Math.sin(a) * 1.9 + t * 3.4 + 7, n + 9)) + st;
        p.setXYZ(i, Math.cos(a) * rad * r * k + lx * t * t, -8 + t * (h + 8) + (isTop[i] ? (1 - rad) * 2.4 : 0), Math.sin(a) * rad * r * k + lz * t * t);
        c.copy(B).lerp(A, 0.25 + 0.75 * noise2(a * 1.5 + 9, t * h * 0.32, n)); if (isTop[i] || t > 0.955) c.copy(Gc); if (t * (h + 8) < 9.5) c.multiplyScalar(0.55);
        col.push(c.r, c.g, c.b);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.position.set(x, 0, z); m.castShadow = m.receiveShadow = true; this.scene.add(m);
      this.colliders.push({ x, z, r: r * 1.02, y0: -10, y1: h + 1, big: true });
    });
  }

  /** 天然石拱門：可以騎龍穿越 */
  #arches() {
    this.archList = [[0, 262, 0.1, 30], [205, -165, 0.95, 34], [-250, -20, 1.45, 30], [190, 235, -0.75, 28]];
    const mat = rockMaterial(), A = new THREE.Color(0x94826f), B = new THREE.Color(0x5a4c40), Gc = new THREE.Color(0x6f9a3c), c = new THREE.Color();
    this.archList.forEach(([x, z, ry, R], n) => {
      const g = new THREE.TorusGeometry(R, R * 0.23, 18, 54, Math.PI * 1.16), p = g.attributes.position, v = new THREE.Vector3(), col = [];
      g.rotateZ(-Math.PI * 0.08);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const a = Math.atan2(v.y, v.x), cx = Math.cos(a) * R, cy = Math.sin(a) * R, foot = Math.pow(1 - Math.max(0, Math.sin(a)), 2);
        const k = 0.72 + 0.62 * noise2(v.x * 0.11 + 30, v.y * 0.11 + v.z * 0.17 + 30, n + 4) + foot * 0.5;
        v.set(cx + (v.x - cx) * k, (cy + (v.y - cy) * k) * 1.12, v.z * k * 1.25); p.setXYZ(i, v.x, v.y, v.z);
        c.copy(B).lerp(A, noise2(v.x * 0.2 + 9, v.y * 0.4 + 9, n)); if (v.y > R * 1.24) c.copy(Gc); if (v.y < 2) c.multiplyScalar(0.55); col.push(c.r, c.g, c.b);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.position.set(x, 0, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; this.scene.add(m);
      for (const s of [1, -1]) this.colliders.push({ x: x + Math.cos(ry) * R * s, z: z - Math.sin(ry) * R * s, r: R * 0.27, y0: -10, y1: R * 0.6, big: true });
    });
  }

  #beacons() {
    const T = this.terrain;
    this.fireGeo = new THREE.PlaneGeometry(1, 1);
    for (const I of T.islands) {
      if (I.id === 'home') continue;
      const [fx, fz] = I.flats[0], x = I.x + fx, z = I.z + fz, y = T.heightAt(x, z), k = new Kit();
      k.add(G.cyl(7, 7.8, 1.6, 8), STONE2, [0, 0.3, 0], [0, 0.39, 0], [1, 1, 1], 0.12); k.add(G.cyl(5.4, 5.8, 1.4, 8), STONE, [0, 1.6, 0], [0, 0.39, 0], [1, 1, 1], 0.12);
      k.add(G.lathe([[3.4, 2], [2.7, 3], [2.2, 8], [2.05, 13], [2.6, 14.2], [3.6, 15], [3.6, 15.7], [2.9, 15.8]], 8), STONE, [0, 0, 0], [0, 0.39, 0], [1, 1, 1], 0.16);
      for (const h of [5.2, 10.4]) k.add(G.tor(h < 8 ? 2.65 : 2.35, 0.17, 6, 8), 0xd6a94c, [0, h, 0], [Math.PI / 2, 0, 0.39]);
      for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785; k.add(G.box(0.8, 5.4, 0.8), STONE2, [Math.cos(a) * 6, 3.2, Math.sin(a) * 6], [0, -a, 0], [1, 1, 1], 0.2); k.add(G.cone(0.85, 1.1, 4), 0xd6a94c, [Math.cos(a) * 6, 6.4, Math.sin(a) * 6], [0, -a + 0.785, 0]); k.add(G.cone(0.42, 2.6, 6), 0xd6a94c, [Math.cos(a) * 3.5, 16.7, Math.sin(a) * 3.5], [-Math.sin(a) * -0.35, 0, -Math.cos(a) * 0.35]); }
      k.add(G.lathe([[0.5, 15.6], [1.6, 15.9], [2.5, 17], [2.7, 17.6], [2.3, 17.5], [1.2, 16.6], [0, 16.4]], 16), 0x8a5a2a);
      const m = k.mesh(this.stone); m.position.set(x, y, z); this.scene.add(m);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 1.6, 420, 20, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U, uA: { value: 0 }, uCol: { value: new THREE.Color(1, 0.62, 0.22) } },
        vertexShader: `varying vec2 vU; varying vec3 vN, vV; void main(){ vU=uv; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
        fragmentShader: `uniform float uA,uTime; uniform vec3 uCol; uniform sampler2D uNoise; varying vec2 vU; varying vec3 vN,vV; void main(){ float f=pow(abs(dot(normalize(vN),normalize(vV))),1.6); float n=texture2D(uNoise,vec2(vU.x*2.0,vU.y*3.0-uTime*0.15)).r; gl_FragColor=vec4(uCol*(0.5+n), uA*f*pow(1.0-vU.y,1.4)*0.75); }` }));
      beam.position.set(x, y + 226, z); beam.renderOrder = 7; beam.visible = false; this.scene.add(beam);
      this.beacons.push({ id: I.id, name: I.name, pos: new THREE.Vector3(x, y + 18, z), base: new THREE.Vector3(x, y, z), lit: false, beam, t: 0 });
      this.colliders.push({ x, z, r: 3.9, y0: y - 3, y1: y + 18 });
    }
  }

  #ruins() {
    const T = this.terrain, I = T.islands.find((i) => i.id === 'ruin'), k = new Kit(), glow = new Kit(), rng = mulberry32(31);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283, x = I.x + Math.cos(a) * 31, z = I.z + Math.sin(a) * 31, y = T.heightAt(x, z), h = i % 5 === 3 ? 5 : 11;
      k.push([x, y - 0.6, z], -a); k.add(G.box(2, h, 3.6), STONE, [0, h / 2, 0], [0, 0, (rng() - 0.5) * 0.08], [1, 1, 1], 0.14);
      if (h > 6 && i % 5 !== 2) k.add(G.box(2.3, 1.7, 16.6), STONE2, [0, h + 0.6, 0], [0, 0, 0], [1, 1, i % 2 ? 1 : 0.35], 0.14); k.pop();
      glow.push([x, y, z], -a); for (let j = 0; j < 3; j++) glow.add(G.tor(0.42 - j * 0.07, 0.07, 5, 6 + j * 2), 0xffffff, [-1.08, 2.4 + j * 1.5, 0], [0, Math.PI / 2, j]); glow.pop();
      this.colliders.push({ x, z, r: 2, y0: y - 3, y1: y + h });
    }
    this.scene.add(k.mesh(this.stone));
    this.scene.add(glow.mesh(new THREE.MeshStandardMaterial({ color: 0x0a2a30, emissive: 0x4fe8ff, emissiveIntensity: 1.8 })));
  }

  /** 赤岩島：遠古巨獸的肋骨遺骸 */
  #ribs() {
    const T = this.terrain, I = T.islands.find((i) => i.id === 'mesa'), k = new Kit(), B = 0xe8dcc0, ry = 0.7;
    for (let i = 0; i < 9; i++) {
      const s = Math.sin(((i + 1.5) / 11) * Math.PI), z0 = (i - 4) * 7, x = I.x + 60 + Math.sin(ry) * z0, z = I.z + 64 + Math.cos(ry) * z0, y = Math.max(T.heightAt(x, z), -3);
      k.push([x, y - 2, z], ry);
      for (const m of [0, Math.PI]) k.add(G.tor(11 * s + 2, 0.75 * s + 0.2, 7, 18, 1.75), B, [0, 0, 0], [0, m, 0], [1, 1.35, 1]);
      k.add(G.sph(1.4 * s + 0.4, 9, 7), B, [0, (11 * s + 2) * 1.35, 0], [0, 0, 0], [1, 0.9, 2]); k.pop();
    }
    this.scene.add(k.mesh(this.stone));
  }

  #updrafts() {
    for (const [x, z, h] of [[0, 170, 120], [-150, 60, 150], [180, -10, 160], [30, -480, 230], [300, 70, 140], [-300, 120, 140]]) this.updrafts.push({ x, z, r: 15, h });
  }

  /** 腳下可站立的最高表面（地形或浮空島頂） */
  surfaceAt(x, z, y = Infinity) {
    let h = this.terrain.heightAt(x, z), island = null;
    for (const p of this.platforms) if (Math.hypot(x - p.x, z - p.z) < p.r) { const t = p.top(x, z); if (y > t - 2.5 && t > h) { h = t; island = p; } }
    return { h, platform: island };
  }

  /** 將球體推出圓柱/岩錐碰撞體；回傳是否碰撞 */
  collide(pos, rad, onlyBig = false) {
    let hit = false;
    for (const c of this.colliders) {
      if (onlyBig && !c.big && c.r < 3) continue;
      if (pos.y - rad > c.y1 || pos.y + rad < c.y0) continue;
      const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), R = c.r + rad;
      if (d < R) { const k = R / (d || 0.01); pos.x = c.x + dx * k; pos.z = c.z + dz * k; hit = true; }
    }
    if (onlyBig) for (const p of this.platforms) {
      if (pos.y > p.y - 1 || pos.y < p.y - p.cone) continue;
      const t = 1 - (p.y - pos.y) / p.cone, R = (p.r / 0.86) * Math.pow(t, 0.9) + rad, dx = pos.x - p.x, dz = pos.z - p.z, d = Math.hypot(dx, dz);
      if (d < R) { const k = R / (d || 0.01); pos.x = p.x + dx * k; pos.z = p.z + dz * k; hit = true; }
    }
    return hit;
  }

  light(b, instant) { b.lit = true; b.beam.visible = true; b.t = instant ? 1 : 0; }
  reset() { for (const b of this.beacons) { b.lit = false; b.beam.visible = false; b.t = 0; } }

  update(dt) {
    for (const s of this.spin) s.o.rotation.z += dt * s.v;
    for (const b of this.beacons) if (b.lit) {
      b.t = Math.min(1, b.t + dt * 0.6);
      b.beam.material.uniforms.uA.value = b.t * (0.55 + 0.4 * (1 - Math.min(1, b.t)));
    }
  }
}

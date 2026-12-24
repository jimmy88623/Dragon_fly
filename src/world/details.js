import * as THREE from 'three';
import { Kit, G } from '../core/kit.js';
import { U } from '../core/shared.js';
import { mulberry32, noise2, fbm, damp, wrapAngle } from '../core/noise.js';
import { leafyGeometry, geo, flat } from './vegetation.js';
import { RiderModel } from '../actors/rider.js';
import { builtMaterial } from './materials.js';

const WOOD = 0x4a3422, WOOD2 = 0x6e5236, STONE = 0x9a958a, STONE2 = 0x77756f, RED = 0x7c3426, GOLD = 0xa88440, CREAM = 0xc4b898;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function fernGeometry() {
  const p = [], uv = [], c = [], idx = [], n = [];
  for (let f = 0; f < 8; f++) {
    const a = (f / 8) * 6.283 + f * 0.3, dx = Math.cos(a), dz = Math.sin(a), L = 0.85 + (f % 3) * 0.16;
    for (let j = 0; j < 9; j++) {
      const t = j / 8, r = t * L, y = Math.sin(t * 2.1) * 0.62 * L, w = Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08)) * 0.2 * (j % 2 ? 1 : 0.45);
      for (const s of [-1, 1]) { p.push(dx * r - dz * w * s, y - Math.abs(w) * 0.4, dz * r + dx * w * s); n.push(0, 1, 0); uv.push(0, 0); const k = 0.5 + t * 0.7; c.push(k, k, k); }
      if (j < 8) { const k = p.length / 3 - 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
  }
  return geo(p, n, uv, c, idx);
}
function bladeCluster(num, h, w, spread, tip) {
  const p = [], uv = [], c = [], idx = [], n = [], rng = mulberry32(num * 3);
  for (let i = 0; i < num; i++) { const a = rng() * 6.28, r = rng() * spread, x = Math.cos(a) * r, z = Math.sin(a) * r, H = h * (0.6 + rng() * 0.5), lx = (rng() - 0.5) * 0.5 * H, lz = (rng() - 0.5) * 0.5 * H, k = p.length / 3, b = rng() * 6.28, wx = Math.cos(b) * w, wz = Math.sin(b) * w;
    p.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x + lx * 0.4 - wx * 0.8, H * 0.6, z + lz * 0.4 - wz * 0.8, x + lx * 0.4 + wx * 0.8, H * 0.6, z + lz * 0.4 + wz * 0.8, x + lx, H, z + lz); for (let j = 0; j < 5; j++) { n.push(0, 1, 0); uv.push(0, 0); const q = [0.35, 0.35, 0.8, 0.8, tip][j]; c.push(q, q, q); } idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4); }
  return geo(p, n, uv, c, idx);
}
function kitGeo(fn) { const k = new Kit(); fn(k); return k.mesh().geometry; }

/** 地圖細節層：地被、村落生活感、各島地標、村民與動物、區域天氣 */
export class Details {
  constructor(scene, w, q) {
    this.scene = scene; this.T = w.terrain; this.B = w.build; this.veg = w.veg; this.q = q; this.float = []; this.spin = []; this.steam = []; this.npcs = []; this.sheep = [];
    this.stone = w.build.stone; this.k = new Kit(); this.glow = new Kit();
    this.#undergrowth(); this.#shore(); this.#village(); this.#pine(); this.#blossom(); this.#frost(); this.#mesa(); this.#ruin();
    scene.add(this.k.mesh(this.stone)); const gm = this.glow.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffa850, emissiveIntensity: 1.4 })); gm.castShadow = false; scene.add(gm);
    this.#life(); this.#weather(q);
  }
  h(x, z) { return this.T.heightAt(x, z); }
  isl(id) { return this.T.islands.find((i) => i.id === id); }
  onPath(I, x, z, r) { for (const [a, b, c, d] of I.paths) { const vx = c - a, vz = d - b, px = x - I.x - a, pz = z - I.z - b, t = Math.max(0, Math.min(1, (px * vx + pz * vz) / (vx * vx + vz * vz))); if (Math.hypot(px - vx * t, pz - vz * t) < r) return true; } return false; }

  #scatter(I, count, rng, test) {
    if (this.q.touch) count *= 0.55;
    const out = [], n = new THREE.Vector3();
    for (let i = 0; i < count; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * I.r * 1.04, x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r, y = this.T.heightOn(I, x, z), s = test(x, y, z, this.T.normalAt(x, z, n).y, rng); if (!s || (I.id === 'home' && Math.hypot(x, z - 40) < 34) || this.onPath(I, x, z, 3)) continue; out.push({ x, y, z, r: rng() * 6.283, ...s }); }
    return out;
  }
  #undergrowth() {
    const q = this.q.trees, inst = this.veg.inst, leafM = this.veg.kinds.leafM, plain = flat(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 })), solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    const bush = leafyGeometry(21, this.q.touch ? 26 : 54, [[0, 0.55, 0, 0.75], [0.7, 0.42, 0.2, 0.55], [-0.55, 0.4, -0.35, 0.55]], 0.42, 0, 1.3), fern = fernGeometry(), tuft = bladeCluster(16, 1.5, 0.035, 0.35, 1.5);
    const shroom = kitGeo((k) => { for (const [x, z, h, r] of [[0, 0, 0.42, 0.24], [0.3, 0.12, 0.28, 0.16], [-0.16, 0.26, 0.2, 0.12]]) { k.add(G.cyl(r * 0.25, r * 0.34, h, 8), 0xf4ead4, [x, h / 2, z]); k.add(G.lathe([[0, r * 0.75], [r * 0.6, r * 0.55], [r, 0.02], [r * 0.7, -0.02], [0, 0.03]], 12), 0xffffff, [x, h, z]); } });
    const log = kitGeo((k) => { k.add(G.cyl(0.34, 0.4, 3.6, 10), 0x6b4a30, [0, 0.3, 0], [0, 0, Math.PI / 2], [1, 1, 1], 0.2); k.add(G.cyl(0.3, 0.3, 3.64, 10), 0xc49a68, [0, 0.3, 0], [0, 0, Math.PI / 2]); k.add(G.cyl(0.09, 0.13, 0.9, 6), 0x6b4a30, [0.5, 0.7, 0.1], [0.3, 0, -0.5]); for (let i = 0; i < 6; i++) k.add(G.sph(0.24, 7, 5), 0x6f9a3c, [i * 0.5 - 1.3, 0.62, (i % 2) * 0.16 - 0.08], [0, 0, 0], [1.3, 0.3, 1]); });
    const stump = kitGeo((k) => { k.add(G.cyl(0.46, 0.66, 0.75, 11), 0x6b4a30, [0, 0.3, 0], [0, 0, 0], [1, 1, 1], 0.2); k.add(G.cyl(0.44, 0.44, 0.04, 11), 0xd0a870, [0, 0.69, 0]); });
    const col = { home: [0x6a803c, 0x8c964a], pine: [0x506a40, 0x6a7c4a], blossom: [0x6c8246, 0xd8a4a8], frost: [0x647a66, 0xa0ac98], mesa: [0xb4843c, 0xb4623a], ruin: [0x587446, 0x7c9054] };
    for (const I of this.T.islands) {
      const rng = mulberry32(I.seed * 13), wood = (x, z) => fbm(x * 0.018, z * 0.018, 3, I.seed), C = col[I.id];
      inst(bush, leafM, this.#scatter(I, 900 * q, rng, (x, y, z, n, r) => y > 4.5 && y < 78 && n > 0.76 && wood(x, z) > 0.4 && { s: 0.7 + r() * 1.1, c: C[r() > 0.7 ? 1 : 0], v: 0.8 + r() * 0.4 }), !this.q.touch);
      inst(fern, plain, this.#scatter(I, 1300 * q, rng, (x, y, z, n, r) => I.id !== 'mesa' && y > 4.5 && y < 60 && n > 0.8 && wood(x, z) > 0.47 && { s: 0.8 + r() * 1.0, c: I.id === 'frost' ? 0x647864 : 0x4e6430, v: 0.8 + r() * 0.4 }), false);
      inst(tuft, plain, this.#scatter(I, 1100 * q, rng, (x, y, z, n, r) => y > 3.4 && y < 45 && n > 0.82 && noise2(x * 0.05, z * 0.05, 31) > 0.56 && { s: 0.7 + r() * 0.8, c: [0x94844c, 0x7c8244, 0xa0946c][Math.floor(r() * 3)] }), false);
      inst(shroom, solid, this.#scatter(I, (I.id === 'pine' ? 900 : 260) * q, rng, (x, y, z, n, r) => I.id !== 'mesa' && y > 5 && y < 50 && n > 0.84 && wood(x, z) > 0.5 && { s: 0.8 + r() * 1.5, c: [0x9c4430, 0xb08c5c, 0x7c6c84][Math.floor(r() * 3)] }), false);
      inst(log, solid, this.#scatter(I, 60 * q, rng, (x, y, z, n, r) => y > 5 && y < 40 && n > 0.92 && wood(x, z) > 0.46 && { s: 0.8 + r() * 0.5 })); inst(stump, solid, this.#scatter(I, 80 * q, rng, (x, y, z, n, r) => y > 5 && y < 45 && n > 0.9 && wood(x, z) > 0.44 && { s: 0.7 + r() * 0.6 }));
    }
  }
  /** 岸邊與淺灘：貝殼、漂流木、珊瑚、海草 */
  #shore() {
    const q = this.q.trees, inst = this.veg.inst, solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), plain = flat(solid.clone());
    const coral = kitGeo((k) => { const b = (x, y, z, rx, rz, l, d) => { k.add(G.cyl(0.07 * d, 0.13 * d, l, 6), 0xffffff, [x, y + l / 2, z], [rx, 0, rz]); if (d > 0.5) for (let i = 0; i < 3; i++) b(x - Math.sin(rz) * l * 0.6, y + l * 0.75, z + Math.sin(rx) * l * 0.6, rx + Math.cos(i * 2.1) * 0.6, rz + Math.sin(i * 2.1) * 0.6, l * 0.7, d * 0.62); }; b(0, 0, 0, 0, 0, 0.9, 1.2); });
    const kelp = bladeCluster(12, 3.4, 0.11, 0.5, 1.1), shell = kitGeo((k) => { k.add(new THREE.SphereGeometry(0.2, 10, 6, 0, 6.283, 0, 1.5), 0xffffff, [0, 0, 0], [0.4, 0, 0], [1, 0.5, 1.2]); }), drift = kitGeo((k) => { k.add(G.cyl(0.08, 0.17, 2.6, 7), 0xd8c8a8, [0, 0.13, 0], [0, 0, 1.52]); k.add(G.cyl(0.04, 0.08, 0.9, 6), 0xd8c8a8, [0.3, 0.4, 0], [0.4, 0, 0.7]); });
    for (const I of this.T.islands) {
      const rng = mulberry32(I.seed * 17);
      inst(coral, solid, this.#scatter({ ...I, r: I.r * 1.15 }, 1100 * q, rng, (x, y, z, n, r) => y < -1.6 && y > -7 && { s: 0.8 + r() * 1.6, c: [0xff7a6a, 0xffb05a, 0xe86ab0, 0x8a7af0][Math.floor(r() * 4)] }), false); inst(kelp, plain, this.#scatter({ ...I, r: I.r * 1.15 }, 1100 * q, rng, (x, y, z, n, r) => y < -2 && y > -9 && { s: 0.7 + r() * 0.6, c: 0x4a8a4a }), false);
      inst(shell, solid, this.#scatter({ ...I, r: I.r * 1.1 }, 900 * q, rng, (x, y, z, n, r) => y > 0.5 && y < 2.4 && n > 0.9 && { s: 0.5 + r(), c: [0xffe0d0, 0xf8c8b8, 0xffffff][Math.floor(r() * 3)] }), false); inst(drift, solid, this.#scatter({ ...I, r: I.r * 1.1 }, 160 * q, rng, (x, y, z, n, r) => y > 0.8 && y < 2.8 && n > 0.92 && { s: 0.7 + r() }));
    }
  }
  #lamp(x, z, c = 0x1f6f78) { const y = this.h(x, z); this.k.add(G.cyl(0.07, 0.12, 3, 8), WOOD, [x, y + 1.4, z]); this.k.add(G.box(0.9, 0.08, 0.08), WOOD, [x + 0.35, y + 2.8, z]); this.k.add(G.cone(0.32, 0.26, 6), c, [x + 0.7, y + 2.72, z]); this.glow.add(G.cyl(0.17, 0.13, 0.38, 8), 0xffe0a0, [x + 0.7, y + 2.42, z]); }
  #village() {
    const k = this.k, rng = mulberry32(44), I = this.isl('home');
    // 沿路路燈
    for (const [a, b, c, d] of I.paths) { const L = Math.hypot(c - a, d - b), n = Math.max(1, Math.round(L / 19)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, s = i % 2 ? 3.4 : -3.4; this.#lamp(a + (c - a) * t - ((d - b) / L) * s, b + (d - b) * t + ((c - a) / L) * s); } }
    // 田圃與柵欄
    const fx = 96, fz = 26, W = 22, D = 17, crops = [];
    for (let r = 0; r < 7; r++) for (let i = 0; i < 26; i++) { const x = fx - W / 2 + 1.6 + i * 0.76, z = fz - D / 2 + 1.8 + r * 2.2, y = this.h(x, z); if (y < 4) continue; k.add(G.sph(0.5, 6, 4), 0x5a3d26, [x, y - 0.12, z], [0, i, 0], [1, 0.45, 1.1]); crops.push({ x, y: y + 0.05, z, r: i * 1.7, s: 0.75 + rng() * 0.35, k: r % 3 }); }
    const wheat = bladeCluster(14, 1.1, 0.03, 0.22, 2.2), cab = kitGeo((q) => { for (let i = 0; i < 7; i++) q.add(G.sph(0.24, 7, 5), i % 2 ? 0x9ad05a : 0x6fae3a, [Math.cos(i * 0.9) * 0.18, 0.18, Math.sin(i * 0.9) * 0.18], [Math.sin(i) * 0.6, 0, Math.cos(i) * 0.6], [1, 0.8, 0.35]); q.add(G.sph(0.2, 8, 6), 0xc8e88a, [0, 0.24, 0]); }), pump = kitGeo((q) => { for (let i = 0; i < 6; i++) q.add(G.sph(0.22, 8, 6), 0xf08a2a, [Math.cos(i * 1.05) * 0.13, 0.2, Math.sin(i * 1.05) * 0.13], [0, 0, 0], [1, 0.95, 1]); q.add(G.cyl(0.03, 0.05, 0.2, 5), 0x5a7a2a, [0, 0.46, 0], [0.2, 0, 0.2]); });
    const vm = flat(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 })); [wheat, cab, pump].forEach((g, i) => this.veg.inst(g, vm, crops.filter((c) => c.k === i).map((c) => ({ ...c, c: i ? undefined : 0xe8c050 }))));
    const fence = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 2.1), a = Math.atan2(z1 - z0, x1 - x0); for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = this.h(x, z); if (y < 2) continue; k.add(G.box(0.17, 1.3, 0.17), WOOD2, [x, y + 0.55, z], [0, -a, (rng() - 0.5) * 0.1]); if (i < n) { const x2 = x0 + (x1 - x0) * (i + 1) / n, z2 = z0 + (z1 - z0) * (i + 1) / n, y2 = this.h(x2, z2); for (const o of [0.45, 0.9]) k.add(G.box(L / n + 0.1, 0.1, 0.07), WOOD2, [(x + x2) / 2, (y + y2) / 2 + o, (z + z2) / 2], [0, -a, Math.atan2(y2 - y, L / n)]); } } };
    const x0 = fx - W / 2, x1 = fx + W / 2, z0 = fz - D / 2, z1 = fz + D / 2; fence(x0, z0, x1, z0); fence(x1, z0, x1, z1); fence(x1, z1, x0, z1); fence(x0, z1, x0, fz + 2); fence(x0, fz - 2, x0, z0);
    { const y = this.h(fx, fz); k.add(G.cyl(0.07, 0.07, 2.6, 6), WOOD, [fx, y + 1.3, fz]); k.add(G.box(2, 0.1, 0.1), WOOD, [fx, y + 1.9, fz]); k.add(G.box(0.8, 1.0, 0.3), RED, [fx, y + 1.55, fz]); k.add(G.sph(0.3), 0xe8c878, [fx, y + 2.4, fz]); k.add(G.cone(0.55, 0.5, 12), GOLD, [fx, y + 2.75, fz]); }
    for (const [x, z] of [[82, 20], [84.5, 22], [83, 24.6]]) { const y = this.h(x, z); k.add(G.cyl(1.1, 1.1, 1.3, 14), 0xdcb858, [x, y + 0.95, z], [0, x, Math.PI / 2], [1, 1, 1], 0.2); }
    // 市集攤位
    [[52, 8, 0.5, RED], [47.5, 4, 0.9, 0x2f6a8a], [57, 11, 0.1, GOLD]].forEach(([x, z, r, c], n) => { const y = this.h(x, z); k.push([x, y, z], r); for (const a of [-1.5, 1.5]) for (const b of [-0.9, 0.9]) k.add(G.box(0.12, 2.5, 0.12), WOOD, [a, 1.2, b]); for (let i = 0; i < 8; i++) k.add(G.box(0.46, 0.06, 2.5), i % 2 ? c : CREAM, [i * 0.46 - 1.61, 2.55, 0.1], [0.24, 0, 0]); k.add(G.box(3, 0.12, 1.1), WOOD2, [0, 0.95, 0.4]); k.add(G.box(3, 0.8, 0.1), WOOD2, [0, 0.5, 0.9]); for (let i = 0; i < 9; i++) k.add(n === 1 ? G.cyl(0.11, 0.14, 0.34, 8) : G.sph(0.15, 8, 6), [[0xe2543a, 0xf0a030, 0x8ac04a], [0x5a8ac0, 0xd8c8a8, 0xb06a4a], [0xf0d060, 0xe88a3a, 0xc8482a]][n][i % 3], [(i % 5) * 0.6 - 1.2, 1.12, 0.15 + Math.floor(i / 5) * 0.45]); k.pop(); this.B.colliders.push({ x, z, r: 1.7, y0: y - 2, y1: y + 3 }); });
    // 廣場三角彩旗
    const ring = [[56, -20], [72, -18], [77, -1], [65, 9], [50, 0]]; ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % 5], ay = this.h(ax, az) + 5.4, by = this.h(bx, bz) + 5.4, a = Math.atan2(bz - az, bx - ax), y = this.h(ax, az); k.add(G.cyl(0.08, 0.12, 5.6, 7), WOOD, [ax, y + 2.7, az]); for (let j = 1; j < 14; j++) { const t = j / 14; k.add(G.cone(0.26, 0.55, 3), [RED, GOLD, 0x2f7a80, CREAM][j % 4], [ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(t * Math.PI) * 1.3, az + (bz - az) * t], [Math.PI, a, 0], [1, 1, 0.12]); } });
    for (let i = 0; i < 16; i++) { const a = rng() * 6.28, r = 11 + rng() * 9, x = 63 + Math.cos(a) * r, z = -5 + Math.sin(a) * r, y = this.h(x, z), s = 0.42 + rng() * 0.2; if (this.onPath(I, x, z, 2)) continue; k.add(G.lathe([[s * 0.7, 0], [s, 0.4], [s, 0.8], [s * 0.72, 1.2], [0, 1.2]], 11), i % 2 ? WOOD2 : 0xb06a48, [x, y, z]); if (i % 2) for (const b of [0.3, 0.9]) k.add(G.tor(s * 0.96, 0.04, 5, 14), 0x3a3a40, [x, y + b, z], [Math.PI / 2, 0, 0]); }
  }
  /** 松濤島：千年巨樹 */
  #pine() {
    const I = this.isl('pine'), k = this.k, x = I.x - 14, z = I.z + 66, y = this.h(x, z), rng = mulberry32(5), tube = (pts, r0, r1) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), g = new THREE.TubeGeometry(c, 14, 1, 9), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const t = Math.floor(i / 10) / 14, q = c.getPointAt(Math.min(1, t)), r = r0 + (r1 - r0) * t, n = 0.75 + 0.5 * noise2((i % 10) * 0.9, t * 7, 3); P.setXYZ(i, q.x + (P.getX(i) - q.x) * r * n, q.y + (P.getY(i) - q.y) * r * n, q.z + (P.getZ(i) - q.z) * r * n); } g.computeVertexNormals(); k.add(g, 0x5c4434, [x, y, z], [0, 0, 0], [1, 1, 1], 0.12); };
    tube([[0, -2, 0], [0.6, 10, 0.4], [-0.6, 22, -0.4], [0.4, 36, 0]], 5.2, 2.2); for (let i = 0; i < 9; i++) { const a = i * 0.7, c = Math.cos(a), s = Math.sin(a); tube([[c * 2, 4, s * 2], [c * 6, 1.4, s * 6], [c * 11, -1.6, s * 11]], 1.7, 0.3); }
    const cr = []; for (let i = 0; i < 11; i++) { const a = i * 1.31, c = Math.cos(a), s = Math.sin(a), h = 19 + i * 1.7, L = 17 - i * 0.7; tube([[0, h - 5, 0], [c * L * 0.5, h, s * L * 0.5], [c * L, h + 4, s * L]], 1.4, 0.25); cr.push([c * L, h + 5, s * L]); cr.push([c * L * 0.55, h + 6, s * L * 0.55]); if (i % 2) { const ly = y + h - 4 - rng() * 4; k.add(G.cyl(0.03, 0.03, 5, 4), WOOD, [x + c * L * 0.8, ly + 3, z + s * L * 0.8]); this.glow.add(G.sph(0.5, 10, 8), 0xffe0a0, [x + c * L * 0.8, ly, z + s * L * 0.8], [0, 0, 0], [1, 1.25, 1]); } }
    this.veg.inst(this.veg.kinds.leafG[0], this.veg.kinds.leafM, cr.map(([a, b, c], i) => ({ x: x + a, y: y + b - 13, z: z + c, r: i, s: 2.6 + (i % 3) * 0.4, c: [0x4f9a48, 0x6fb850, 0x3f8248][i % 3], v: 1 }))); this.B.colliders.push({ x, z, r: 5.4, y0: y - 5, y1: y + 36, big: true });
    for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, X = x + Math.cos(a) * 15, Z = z + Math.sin(a) * 15, Y = this.h(X, Z), s = 1.1 + rng() * 0.9; if (Y < 4) continue; k.add(G.cyl(0.2 * s, 0.28 * s, 1.5 * s, 9), CREAM, [X, Y + 0.6 * s, Z]); k.add(G.lathe([[0, 0.62 * s], [0.7 * s, 0.42 * s], [1.0 * s, 0], [0.6 * s, -0.05], [0, 0.05]], 16), [0x3aa8a0, 0xd8603a, 0x8a6ad0][i % 3], [X, Y + 1.35 * s, Z]); }
  }
  /** 落櫻島：池塘水榭與石燈 */
  #blossom() {
    const I = this.isl('blossom'), k = this.k, x = I.x - 22, z = I.z + 66, y = this.h(x, z);
    k.push([x, y, z], 0.5); k.add(G.cyl(5.6, 6, 1.1, 8), STONE, [0, 0.2, 0], [0, 0.39, 0], [1, 1, 1], 0.15); for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.39; k.add(G.cyl(0.2, 0.22, 4.4, 10), RED, [Math.cos(a) * 4.4, 2.8, Math.sin(a) * 4.4]); if (i !== 1) for (const h of [1.3, 1.9]) k.add(G.box(3.3, 0.12, 0.12), RED, [Math.cos(a + 0.39) * 4.07, h, Math.sin(a + 0.39) * 4.07], [0, -(a + 0.39) + Math.PI / 2, 0]); }
    k.add(G.lathe([[7.2, 5.3], [7, 5.05], [5.2, 5.7], [3, 7], [1.6, 8.2]], 8), 0x2f5a66, [0, 0, 0], [0, 0.39, 0], [1, 1, 1], 0.15); k.add(G.lathe([[3.9, 8.9], [3.7, 8.7], [2.2, 9.5], [0.9, 10.9], [0.14, 12.6], [0, 12.7]], 8), 0x2f5a66, [0, 0, 0], [0, 0.39, 0], [1, 1, 1], 0.15); k.add(G.cyl(1.7, 1.7, 1.2, 8), RED, [0, 8.4, 0]); k.add(G.sph(0.34), GOLD, [0, 12.8, 0]); k.add(G.cyl(5, 5, 0.1, 8), 0x3a2a20, [0, 5.0, 0], [0, 0.39, 0]); k.pop();
    for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.39; this.glow.add(G.sph(0.32, 8, 6), 0xffd0a0, [x + Math.cos(a) * 6.2, y + 4.5, z + Math.sin(a) * 6.2], [0, 0, 0], [1, 1.3, 1]); }
    for (const [a, b, c, d] of I.paths) for (let i = 1; i < 6; i++) { const t = i / 6, L = Math.hypot(c - a, d - b), s = i % 2 ? 3 : -3, X = I.x + a + (c - a) * t - ((d - b) / L) * s, Z = I.z + b + (d - b) * t + ((c - a) / L) * s, Y = this.h(X, Z); if (Y < 3) continue; k.add(G.cyl(0.32, 0.42, 0.3, 6), STONE2, [X, Y + 0.1, Z]); k.add(G.cyl(0.13, 0.17, 1.1, 6), STONE, [X, Y + 0.75, Z]); k.add(G.cyl(0.34, 0.26, 0.16, 6), STONE, [X, Y + 1.35, Z]); this.glow.add(G.box(0.3, 0.32, 0.3), 0xffe0b0, [X, Y + 1.58, Z]); k.add(G.cone(0.52, 0.36, 6), STONE2, [X, Y + 1.92, Z]); }
    const gx = I.x + 84, gz = I.z + 41, gy = this.h(gx, gz); k.push([gx, gy, gz], 1.33); for (const s of [-1, 1]) { k.add(G.cyl(0.36, 0.44, 7.6, 12), RED, [s * 3.2, 3.5, 0], [0, 0, s * 0.035]); k.add(G.cyl(0.6, 0.66, 0.8, 12), 0x2a2a30, [s * 3.3, 0.2, 0]); } k.add(G.box(9.6, 0.5, 0.7), RED, [0, 7.4, 0]); k.add(G.box(10.8, 0.3, 1), 0x2a2a30, [0, 7.85, 0]); k.add(G.box(7.4, 0.4, 0.42), RED, [0, 5.9, 0]); k.add(G.box(0.9, 1.1, 0.3), GOLD, [0, 6.65, 0]); k.pop();
  }
  /** 晶簇 */
  #crystals(list, color, emissive) { const g = new Kit(), rng = mulberry32(9); for (const [x, z, s] of list) { const y = this.h(x, z); if (y < 1) continue; for (let i = 0; i < 7; i++) { const a = rng() * 6.28, t = i ? 0.25 + rng() * 0.5 : 0.05, h = s * (i ? 0.5 + rng() * 0.6 : 1.5); g.push([x, y - 0.3, z], a); g.add(G.cyl(0.12 * s, 0.19 * s, h, 6), 0xffffff, [Math.sin(t) * h * 0.5, h * 0.45, 0], [0, 0, -t]); g.add(G.cone(0.12 * s, 0.32 * s, 6), 0xffffff, [Math.sin(t) * (h * 1.0 + 0.1 * s), h * 0.45 + Math.cos(t) * (h * 0.5 + 0.16 * s), 0], [0, 0, -t]); g.pop(); } this.B.colliders.push({ x, z, r: s * 0.35, y0: y - 2, y1: y + s * 1.4 }); } this.scene.add(g.mesh(new THREE.MeshPhysicalMaterial({ color, emissive, emissiveIntensity: 0.42, roughness: 0.12, clearcoat: 1, flatShading: true }))); }
  #frost() {
    const I = this.isl('frost'), rng = mulberry32(61), l = []; for (let i = 0; i < 46; i++) { const a = rng() * 6.28, r = 60 + rng() * 120, x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r; if (!this.onPath(I, x, z, 5) && Math.hypot(x - I.x - 20, z - I.z - 118) > 14) l.push([x, z, 1.6 + Math.pow(rng(), 2) * 5]); } this.#crystals(l, 0x9fe4ff, 0x3fb0f0);
    const x = I.x + 62, z = I.z + 92, y = this.h(x, z), k = this.k; for (let i = 0; i < 9; i++) { const a = -0.3 + i * 0.47, R = 5.5; k.add(G.box(1.5, 1.7, 1.5), 0xdceefa, [x + Math.cos(a) * R, y + Math.max(0.3, Math.sin(a) * R + 0.5), z], [0, 0, a], [1, 1, 1], 0.1); }
    for (const [dx, dz] of [[8, 140], [-6, 150], [10, 158]]) { const X = I.x + dx, Z = I.z + dz, Y = this.h(X, Z); if (Y < 2) continue; k.add(G.box(0.24, 4, 0.24), WOOD, [X, Y + 1.8, Z]); k.add(G.box(0.08, 2.2, 1.1), [RED, GOLD, 0x2f7a80][Math.abs(dx) % 3], [X, Y + 2.7, Z + 0.65]); }
  }
  /** 赤岩島：地熱泉與赤晶 */
  #mesa() {
    const I = this.isl('mesa'), rng = mulberry32(71), l = []; for (let i = 0; i < 26; i++) { const a = rng() * 6.28, r = 40 + rng() * 90; l.push([I.x + Math.cos(a) * r, I.z + Math.sin(a) * r, 1.2 + rng() * 2.6]); } this.#crystals(l, 0xff8a4a, 0xe03a10);
    for (const [dx, dz, r] of [[86, -14, 3.6], [94, -5, 2.4], [84, 18, 2.9], [100, 12, 2.0]]) { const x = I.x + dx, z = I.z + dz, y = this.h(x, z); if (y < 2) continue; for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; this.k.add(G.sph(0.75, 7, 5), i % 2 ? 0xe8c890 : 0xd8925a, [x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r], [i, i, 0], [1, 0.75, 1]); } const p = new THREE.Mesh(new THREE.CircleGeometry(r, 28), new THREE.MeshPhysicalMaterial({ color: 0x2fc0b8, emissive: 0x0a6a68, roughness: 0.06, clearcoat: 1 })); p.rotation.x = -Math.PI / 2; p.position.set(x, y + 0.42, z); this.scene.add(p); this.steam.push(V(x, y + 0.6, z)); }
  }
  /** 古環島：懸浮符石 */
  #ruin() {
    const I = this.isl('ruin'), sm = new THREE.MeshStandardMaterial({ color: 0x8c8b84, roughness: 0.9, flatShading: true }), gm = new THREE.MeshStandardMaterial({ color: 0x0a2a30, emissive: 0x4fe8ff, emissiveIntensity: 2 });
    for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, r = 17 + (i % 3) * 5, g = new THREE.Group(), s = 0.8 + (i % 4) * 0.4, y = this.h(I.x, I.z) + 14 + (i % 5) * 5; const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), sm); m.scale.y = 1.7; m.castShadow = true; g.add(m, new THREE.Mesh(new THREE.TorusGeometry(s * 1.15, 0.05, 5, 20), gm)); g.position.set(I.x + Math.cos(a) * r, y, I.z + Math.sin(a) * r); this.scene.add(g); this.float.push({ g, a, r, y, I, i }); }
    const x = I.x + 44, z = I.z + 40, y = this.h(x, z), k = this.k; k.push([x, y - 0.4, z], -2.4); k.add(G.box(5, 1.4, 5), STONE2, [0, 0.4, 0], [0, 0, 0], [1, 1, 1], 0.12); k.add(G.lathe([[1.9, 1], [1.5, 2.4], [1.1, 4.2], [1.5, 5.2], [1.1, 6.4], [0, 6.8]], 9), STONE, [0, 0, 0], [0, 0, 0.05], [1, 1, 1], 0.1); for (const s of [-1, 1]) k.add(G.cone(0.5, 5.6, 5), STONE, [s * 2.1, 5.2, -0.6], [-0.5, 0, s * -0.7]); k.pop(); this.B.colliders.push({ x, z, r: 2.6, y0: y - 2, y1: y + 7 });
  }
  #life() {
    const looks = [[60, 6, { coat: 0x3a4c44, coatD: 0x20503f, hair: 0x6a3a20, scarf: 0xa88850, hat: true }, 1.0, '市集老闆娘', '聽說每座島都棲息著不同的龍。慢慢走近，牠們最怕奔跑的腳步聲。'], [44, 11, { coat: 0x4c3a4c, coatD: 0x4a2a5a, hair: 0xd8d0c8, scarf: 0x4a5c70 }, 0.99, '老守風人', '偶爾會出現毛色截然不同的龍，我們稱作「異色」。夜裡更容易遇見。'], [90, 24, { coat: 0x6c4630, coatD: 0x7a3a20, hair: 0x2a2020, scarf: 0x5c6a3c, hat: true }, 1.04, '農夫阿穗', '烽火塔被蝕影盤據了。先把牠們趕走，護盾才會消失。'], [10, 60, { coat: 0x36465c, coatD: 0x24386a, hair: 0xb8602a, scarf: 0xb8b4a4 }, 0.76, '小風', '翻滾的時候什麼都打不到你喔！我練習了一百次！'], [70, 116, { coat: 0x40484e, coatD: 0x3a4654, hair: 0x8a8a90, scarf: 0x7c3428 }, 1.03, '船夫', '擊中敵人會累積絕招。每一種龍的絕招都不一樣，換著騎看看吧。']];
    for (const [x, z, look, s, name, line] of looks) { const m = new RiderModel(look, false); m.root.scale.setScalar(s * 1.05); this.scene.add(m.root); this.npcs.push({ m, name, line, home: V(x, 0, z), pos: V(x, this.h(x, z), z), yaw: Math.random() * 6, speed: 0, t: Math.random() * 5, goal: null }); }
    // 雲羊
    const body = kitGeo((k) => { for (let i = 0; i < 15; i++) { const a = i * 2.4, y = 0.2 + (i / 15) * 0.75; k.add(G.sph(0.32, 8, 6), 0xffffff, [Math.cos(a) * 0.32, 0.55 + y * 0.6, Math.sin(a) * 0.48]); } k.add(G.sph(0.24, 9, 7), 0x4a4048, [0, 0.98, 0.78], [0.3, 0, 0], [0.85, 0.9, 1.3]); for (const x of [-1, 1]) { k.add(G.sph(0.1, 6, 5), 0x4a4048, [0.26 * x, 1.06, 0.66], [0, 0, -0.5 * x], [1.6, 0.6, 1]); k.add(G.tor(0.12, 0.045, 5, 10, 4), 0xd8b070, [0.2 * x, 1.22, 0.66], [0, 1.57, 0]); k.add(G.sph(0.035, 5, 4), 0xffffff, [0.13 * x, 1.05, 1.0]); for (const z of [-0.32, 0.34]) k.add(G.cyl(0.06, 0.05, 0.6, 6), 0x4a4048, [0.2 * x, 0.28, z]); } k.add(G.sph(0.24, 8, 6), 0xffffff, [0, 1.2, 0.62]); });
    const sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), rng = mulberry32(2); for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(body, sm), x = -30 + rng() * 44, z = 34 + rng() * 34; m.castShadow = true; m.scale.setScalar(0.85 + rng() * 0.35); this.scene.add(m); this.sheep.push({ m, home: V(x, 0, z), pos: V(x, 0, z), yaw: rng() * 6, t: rng() * 6, goal: null, hop: 0 }); }
  }
  /** 區域天氣：花瓣、飄雪、火星、孢子 */
  #weather(q) {
    const N = q.touch ? 260 : 750, p = new Float32Array(N * 3), rng = mulberry32(18); for (let i = 0; i < p.length; i++) p[i] = rng(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.W = { uAmt: { value: 0 }, uCol: { value: new THREE.Color() }, uFall: { value: 1 }, uSize: { value: 40 }, uPetal: { value: 0 } };
    this.wm = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, ...this.W, uPx: { value: q.dpr } },
      vertexShader: `uniform float uTime,uAmt,uFall,uSize,uPx; varying float vA,vR; void main(){ vec3 b=vec3(70.0,36.0,70.0); vec3 p=position*b; p.y-=uTime*uFall*(0.7+position.x*0.6); p.x+=uTime*2.2+sin(uTime*1.3+position.z*40.0)*1.6; p.z+=sin(uTime*0.9+position.x*50.0)*1.8+uTime*0.8; p=mod(p-cameraPosition,b)-b*0.5+cameraPosition; vec4 mv=viewMatrix*vec4(p,1.0); float d=-mv.z; vA=uAmt*smoothstep(3.0,8.0,d)*smoothstep(35.0,20.0,d); vR=uTime*(1.0+position.y*2.0)+position.x*30.0; gl_PointSize=uPx*uSize*(0.7+position.z*0.6)/d; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uCol; uniform float uPetal; varying float vA,vR; void main(){ vec2 c=gl_PointCoord-0.5; float s=sin(vR),k=cos(vR); c=mat2(k,-s,s,k)*c; c.x/=mix(1.0,0.35+0.5*abs(sin(vR*0.7)),uPetal); float r=length(c)*2.0; float a=mix(pow(max(1.0-r,0.0),1.5),smoothstep(1.0,0.8,r),uPetal)*vA; if(a<0.01) discard; gl_FragColor=vec4(uCol,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })); this.wm.frustumCulled = false; this.wm.renderOrder = 8; this.scene.add(this.wm);
    this.types = { blossom: [0xe0b4b8, 1.7, 70, 1, 0.9], frost: [0xe8ecf0, 2.6, 46, 0, 0.75], mesa: [0xff7a2a, -1.6, 40, 0, 0.95], pine: [0xc8f08a, 0.5, 44, 0, 0.7], ruin: [0x8af0ff, -0.7, 44, 0, 0.7], home: [0xffffff, 0.5, 46, 0, 0.42] };
  }

  update(dt, focus, night, fx, talk) {
    const t = U.uTime.value; for (const f of this.float) { const a = f.a + t * 0.05; f.g.position.set(f.I.x + Math.cos(a) * f.r, f.y + Math.sin(t * 0.6 + f.i) * 1.3, f.I.z + Math.sin(a) * f.r); f.g.rotation.set(t * 0.1 + f.i, t * 0.2, 0); }
    const { island, dist } = this.T.nearest(focus.x, focus.z), ty = this.types[island.id], W = this.W, on = dist < 45 && focus.y < 230; if (this.wid !== island.id) { W.uAmt.value = damp(W.uAmt.value, 0, 3, dt); if (W.uAmt.value < 0.03) { this.wid = island.id; W.uCol.value.set(ty[0]); if (ty[1] < 0) W.uCol.value.multiplyScalar(3); W.uFall.value = ty[1]; W.uSize.value = ty[2]; W.uPetal.value = ty[3]; } } else W.uAmt.value = damp(W.uAmt.value, on ? ty[4] : 0, 1.2, dt); this.wm.visible = W.uAmt.value > 0.02;
    for (const s of this.steam) if (s.distanceTo(focus) < 220 && Math.random() < dt * 5) fx.emit({ x: s.x + Math.random() * 2 - 1, y: s.y, z: s.z + Math.random() * 2 - 1, vx: 0.8, vy: 2.6, life: 3.2, size: 2, end: 6, r: 0.9, g: 0.92, b: 0.95, a: 0.16, add: 0 });
    if (Math.hypot(focus.x - 30, focus.z - 30) > 260) return;
    const walk = (o, range, sp) => { o.t -= dt; if (!o.goal && o.t < 0) { const a = Math.random() * 6.28, r = Math.random() * range, g = V(o.home.x + Math.cos(a) * r, 0, o.home.z + Math.sin(a) * r); if (Math.abs(this.h(g.x, g.z) - this.h(o.pos.x, o.pos.z)) < 2.5) o.goal = g; o.t = 3 + Math.random() * 6; } let s = 0; if (o.goal) { const d = o.goal.clone().sub(o.pos).setY(0); if (d.length() < 0.5 || o.t < 0) { o.goal = null; o.t = 2 + Math.random() * 6; } else { s = sp; o.yaw += wrapAngle(Math.atan2(d.x, d.z) - o.yaw) * (1 - Math.exp(-4 * dt)); } } o.speed = damp(o.speed || 0, s, 5, dt); o.pos.x += Math.sin(o.yaw) * o.speed * dt; o.pos.z += Math.cos(o.yaw) * o.speed * dt; this.B.collide(o.pos, 0.5); o.pos.y = this.h(o.pos.x, o.pos.z); };
    for (const n of this.npcs) { const near = talk && n.pos.distanceTo(talk) < 4.5; if (near) { n.goal = null; n.t = 2; n.yaw += wrapAngle(Math.atan2(talk.x - n.pos.x, talk.z - n.pos.z) - n.yaw) * (1 - Math.exp(-5 * dt)); } walk(n, 7, 1.3); n.m.root.position.copy(n.pos); n.m.root.rotation.y = n.yaw; n.m.update(dt, { speed: n.speed, wind: 1.4, reach: near && n.wave > 0 }); n.wave = Math.max(0, (n.wave || 0) - dt); }
    for (const s of this.sheep) { if (talk && s.pos.distanceTo(talk) < 2.2) { const d = s.pos.clone().sub(talk).setY(0).normalize(); s.goal = s.pos.clone().addScaledVector(d, 5); s.t = 2; } walk(s, 9, 1.5); s.hop += dt * s.speed * 6; s.m.position.copy(s.pos).y += Math.abs(Math.sin(s.hop)) * 0.16 * Math.min(1, s.speed); s.m.rotation.set(s.speed < 0.2 ? Math.max(0, Math.sin(t * 0.6 + s.home.x)) * 0.16 : 0, s.yaw, 0); }
  }
  npcNear(p) { return this.npcs.find((n) => n.pos.distanceTo(p) < 3.4); }
}

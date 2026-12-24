import * as THREE from 'three';
import { Sky } from './sky.js';
import { Terrain } from './terrain.js';
import { Ocean } from './ocean.js';
import { Vegetation } from './vegetation.js';
import { Structures } from './structures.js';
import { Life } from './life.js';
import { Details } from './details.js';
import { assets } from '../core/assets.js';
import { ORDER } from '../actors/species.js';

/** 世界總管：依序建立並回報載入進度 */
export class World {
  static async create(scene, renderer, q, progress) {
    const w = new World();
    const step = async (p, msg, fn) => { progress(p, msg); await new Promise((r) => setTimeout(r, 16)); fn(); };
    // 先備妥材質與必要模型；其餘龍種的高模於背景載入
    progress(0.02, '載入材質與雕塑…'); assets.lowOnly = q.tier === 'low'; await assets.textures(q.touch ? 2 : 8);
    await Promise.all([assets.model('human_lo'), ...(q.tier === 'low' ? [] : [assets.model('human')]), assets.loadDragon('ember'), ...ORDER.map((id) => assets.loadDragon(id, false))]);
    await step(0.05, '調和天光…', () => { w.sky = new Sky(scene, renderer, q); });
    await step(0.2, '升起群島…', () => { w.terrain = new Terrain(scene, q); });
    await step(0.5, '注入海潮…', () => { w.ocean = new Ocean(scene, w.terrain); });
    await step(0.55, '播撒森林與草原…', () => { w.veg = new Vegetation(scene, w.terrain, q); });
    await step(0.75, '喚醒村莊與遺跡…', () => {
      w.build = new Structures(scene, w.terrain, q);
      const k = w.veg.kinds, t = w.build.isletTrees;
      w.veg.inst(k.leafG[0], k.leafM, t); w.veg.inst(k.leafTrunk, k.barkM, t.map((x) => ({ ...x, c: undefined })));
      for (const x of w.veg.trees) x.r2 = 0.45 * x.s;
    });
    await step(0.82, '點綴花木、田圃與市集…', () => { w.details = new Details(scene, w, q); });
    await step(0.9, '野龍歸巢…', () => { w.life = new Life(scene, q); });
    return w;
  }
  /** 鄰近樹木（以 12 m 方格索引） */
  #treesNear(x, z, fn) {
    if (!this.tg) { this.tg = new Map(); for (const t of this.veg.trees) { const k = Math.floor(t.x / 12) + ',' + Math.floor(t.z / 12); (this.tg.get(k) ?? this.tg.set(k, []).get(k)).push(t); } }
    const i = Math.floor(x / 12), j = Math.floor(z / 12); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of this.tg.get(i + a + ',' + (j + b)) ?? []) fn(t);
  }
  /** 樹幹碰撞；rad 為角色半徑 */
  collideTrees(pos, rad = 0.35) {
    this.#treesNear(pos.x, pos.z, (t) => { const dx = pos.x - t.x, dz = pos.z - t.z, d2 = dx * dx + dz * dz, R = t.r2 + rad; if (d2 < R * R && Math.abs(pos.y - t.y) < 4) { const k = R / (Math.sqrt(d2) || 0.01); pos.x = t.x + dx * k; pos.z = t.z + dz * k; } });
  }
  /** 樹冠高度：低空飛越森林時用來抬升，避免穿進樹裡；沒有樹時回傳 -Infinity */
  canopyAt(x, z) { let h = -Infinity; this.#treesNear(x, z, (t) => { const pine = t.kind === 'pine', d = Math.hypot(x - t.x, z - t.z), R = (pine ? 2.4 : 3.2) * t.s + 2.2; if (d < R) h = Math.max(h, t.y + (pine ? 9.6 : 7.6) * t.s * (t.sy ?? 1) * (1 - 0.35 * (d / R) ** 2)); }); return h; }
  /** 點是否在樹冠內（鏡頭用） */
  inTree(p) { let hit = false; this.#treesNear(p.x, p.z, (t) => { const s = t.s, y = (p.y - t.y) / (s * (t.sy ?? 1)), d = Math.hypot(p.x - t.x, p.z - t.z) / s; hit ||= t.kind === 'pine' ? y > 1 && y < 9.8 && d < 2.6 * (1 - y / 10.5) + 0.25 : Math.hypot(d, (y - 5.3) * 1.05) < 3.0 || (y > 0 && y < 4 && d < 0.6); }); return hit; }
  /** 龍的長條身軀：頭、胸、腰、尾分別推離建築與樹幹 */
  collideBody(pos, yaw, k = 1) {
    const sx = Math.sin(yaw), cz = Math.cos(yaw); for (const [o, r] of [[2.7, 0.8], [0.9, 1.25], [-0.9, 1.25], [-3, 0.6]]) { const c = new THREE.Vector3(pos.x + sx * o * k, pos.y + 0.8, pos.z + cz * o * k), x = c.x, z = c.z; this.build.collide(c, r * k); this.collideTrees(c, r * k); pos.x += c.x - x; pos.z += c.z - z; }
  }
  /** 依四個落腳點求站立高度與傾角，避免腳陷進斜坡 */
  stance(pos, yaw, k = 1) {
    const sx = Math.sin(yaw), cz = Math.cos(yaw), at = (f, l) => Math.max(0, this.build.surfaceAt(pos.x + sx * f * k + cz * l * k, pos.z + cz * f * k - sx * l * k, pos.y + 3).h), a = at(1.05, 0.55), b = at(1.05, -0.55), c = at(-0.85, 0.6), d = at(-0.85, -0.6), lim = (v) => Math.max(-0.5, Math.min(0.5, v));
    return { y: (a + b + c + d) / 4, pitch: lim(Math.atan2(a + b - c - d, 3.8 * k)), roll: lim(Math.atan2(a + c - b - d, 2.3 * k)) };
  }
  update(dt, camera, focus, extent, gather) {
    this.sky.update(dt, camera, focus, extent);
    this.ocean.update(camera); this.veg.update(camera, focus); this.build.update(dt); this.life.update(dt, focus, gather);
  }
}

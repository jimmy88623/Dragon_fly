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
  /** 步行時的樹幹碰撞 */
  collideTrees(pos) {
    for (const t of this.veg.trees) {
      const dx = pos.x - t.x, dz = pos.z - t.z, d2 = dx * dx + dz * dz, R = t.r2 + 0.35;
      if (d2 < R * R && Math.abs(pos.y - t.y) < 4) { const k = R / (Math.sqrt(d2) || 0.01); pos.x = t.x + dx * k; pos.z = t.z + dz * k; }
    }
  }
  update(dt, camera, focus, extent, gather) {
    this.sky.update(dt, camera, focus, extent);
    this.ocean.update(camera); this.veg.update(camera, focus); this.build.update(dt); this.life.update(dt, focus, gather);
  }
}

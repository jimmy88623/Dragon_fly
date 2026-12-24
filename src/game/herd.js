import * as THREE from 'three';
import { damp, clamp, wrapAngle } from '../core/noise.js';
import { DragonModel, PIVOT_Y } from '../actors/dragon.js';
import { SPECIES, ORDER } from '../actors/species.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** 為龍種在島上找一塊平坦開闊、走得到又不擁擠的棲地 */
function habitat(world, I, taken) {
  const T = world.terrain, trees = world.veg.trees.filter((t) => Math.hypot(t.x - I.x, t.z - I.z) < I.r), bc = world.build.beacons.find((b) => b.id === I.id); let best = null, bs = 1e9;
  for (let dx = -I.r * 0.72; dx < I.r * 0.72; dx += 5) for (let dz = -I.r * 0.72; dz < I.r * 0.72; dz += 5) {
    const x = I.x + dx, z = I.z + dz, h = T.heightOn(I, x, z); if (h < 6 || h > 55) continue; if (bc && Math.hypot(bc.base.x - x, bc.base.z - z) < 24) continue; if (I.id === 'home' && (Math.hypot(x, z - 40) < 40 || Math.hypot(x - 66, z) < 46)) continue; if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < 58)) continue; if (world.build.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 9)) continue;
    let lo = 99, hi = -99; for (let a = 0; a < 10; a++) for (const r of [7, 14]) { const q = T.heightOn(I, x + Math.cos(a * 0.628) * r, z + Math.sin(a * 0.628) * r); lo = Math.min(lo, q); hi = Math.max(hi, q); } if (lo < 4) continue; const sc = hi - lo + trees.filter((t) => Math.hypot(t.x - x, t.z - z) < 10).length * 0.9; if (sc < bs) { bs = sc; best = new THREE.Vector3(x, 0, z); }
  } return best;
}
/** 野生龍：每次出現都重新決定是否為異色 */
export class Herd {
  constructor(game) {
    this.g = game; this.list = [];
    const taken = []; for (const id of ORDER) { if (!SPECIES[id].home) continue; const I = game.world.terrain.islands.find((i) => i.id === SPECIES[id].home), home = habitat(game.world, I, taken); if (!home) continue; taken.push(home); this.list.push({ id, sp: SPECIES[id], home, pos: V(), yaw: 0, speed: 0, state: 'gone', timer: 0, look: V(), jaw: 0, crouch: 0, alert: 0, glowHit: 0 }); }
  }
  reset() { for (const w of this.list) { w.model?.dispose(); w.model = null; w.state = 'gone'; w.timer = 0; } }
  #appear(w) {
    w.model?.dispose(); const p = this.g.night > 0.5 ? 0.24 : 0.12; w.rare = this.force ?? Math.random() < p; w.model = new DragonModel(w.id, { rare: w.rare }); w.model.root.scale.setScalar(1.12); this.g.scene.add(w.model.root);
    w.pos.copy(w.home); w.pos.y = this.g.world.terrain.heightAt(w.pos.x, w.pos.z); w.yaw = Math.random() * 6; w.state = 'idle'; w.t = 0; w.goal = null; w.seen = false; w.scare = 0;
  }
  /** 結盟或逃離後，過一段時間會有新的野生龍出現 */
  leave(w, sec = 75) { w.state = 'fly'; w.t = 0; w.timer = sec; w.speed = 0; }
  nearest(p) { let b = null, d = 1e9; for (const w of this.list) if (w.model && w.state === 'idle') { const l = w.pos.distanceTo(p); if (l < d) { d = l; b = w; } } return { w: b, d }; }
  update(dt) {
    const G = this.g, T = G.world.terrain, foot = G.state === 'foot', p = G.p, open = G.stage >= 5;
    for (const w of this.list) {
      const far = G.focus.distanceTo(w.home); if (w.state === 'gone') { w.timer -= dt; if (open && w.timer <= 0 && far < 420) this.#appear(w); continue; }
      const m = w.model, singing = G.song?.who === w; m.root.visible = far < 460; w.t += dt; if (far > 700 && w.state === 'idle') { m.dispose(); w.model = null; w.state = 'gone'; w.timer = 0; continue; }
      if (w.state === 'fly') { w.speed = Math.min(30, w.speed + 16 * dt); w.pos.x += Math.sin(w.yaw) * w.speed * dt; w.pos.z += Math.cos(w.yaw) * w.speed * dt; w.pos.y += Math.min(16, 5 + w.t * 7) * dt; m.root.position.copy(w.pos).y += PIVOT_Y * 1.12; m.root.rotation.set(-0.35, w.yaw, 0); m.update(dt, { fly: 1, speed: w.speed, flap: 1, climb: 0.4 }); if (w.t > 9) { m.dispose(); w.model = null; w.state = 'gone'; } continue; }
      const to = p.pos.clone().sub(w.pos).setY(0), d = foot ? to.length() : 999; let sp = 0;
      if (far < 170 && !w.seen) { w.seen = true; G.hud.toast(w.rare ? `異色的${w.sp.name}！` : `野生的${w.sp.name}`, foot ? '放慢腳步靠近，吹響風笛' : '降落後慢慢走近牠', w.rare ? 5200 : 3200); w.rare ? G.audio.rare() : G.audio.chirp(); }
      if (d < 11 && p.speed > 5.6 && !singing) { w.scare += dt; if (w.scare > 0.35) { G.audio.roar(); G.hud.toast(`${w.sp.name}飛走了`, '牠不喜歡奔跑的腳步聲，過一會兒再來吧', 3400); w.yaw = Math.atan2(-to.x, -to.z); this.leave(w); continue; } } else w.scare = Math.max(0, w.scare - dt);
      w.alert = damp(w.alert, d < 11 ? clamp((p.speed - 3) / 3) : 0, 4, dt); w.crouch = singing ? 0.25 : w.alert * 0.6; w.glowHit = Math.max(0, w.glowHit - dt * 3); w.jaw = w.glowHit * 0.7;
      if (d < 18) { const a = wrapAngle(Math.atan2(to.x, to.z) - w.yaw); if (Math.abs(a) > 0.6 || singing) w.yaw += a * (1 - Math.exp(-1.6 * dt)); w.goal = null; }
      else { if (!w.goal && w.t > 5) { const a = Math.random() * 6.28, r = 4 + Math.random() * 11, q = V(w.home.x + Math.cos(a) * r, 0, w.home.z + Math.sin(a) * r); w.t = 0; if (Math.abs(T.heightAt(q.x, q.z) - w.pos.y) < 3) w.goal = q; } if (w.goal) { const g = w.goal.clone().sub(w.pos).setY(0); if (g.length() < 1.5 || w.t > 9) { w.goal = null; w.t = 0; } else { sp = 1.7; w.yaw += wrapAngle(Math.atan2(g.x, g.z) - w.yaw) * (1 - Math.exp(-2 * dt)); } } }
      w.speed = damp(w.speed, sp, 4, dt); w.pos.x += Math.sin(w.yaw) * w.speed * dt; w.pos.z += Math.cos(w.yaw) * w.speed * dt; G.world.build.collide(w.pos, 1.5); w.pos.y = damp(w.pos.y, T.heightAt(w.pos.x, w.pos.z), 10, dt); if (foot && d < 2.2) p.pos.addScaledVector(to.normalize(), 2.2 - d);
      const l = p.pos.clone().add(V(0, 1.4, 0)).sub(w.pos), ly = wrapAngle(Math.atan2(l.x, l.z) - w.yaw), n = T.normalAt(w.pos.x, w.pos.z), sl = -Math.asin(clamp(n.x * Math.sin(w.yaw) + n.z * Math.cos(w.yaw), -0.5, 0.5));
      m.root.position.copy(w.pos).y += PIVOT_Y * 1.12; w.gp = damp(w.gp || 0, sl * 0.8, 5, dt); m.root.rotation.set(-w.gp, w.yaw, 0); if (far < 260) m.update(dt, { fly: 0, speed: w.speed, lookYaw: d < 30 && Math.abs(ly) < 2.2 ? ly : 0, lookPitch: d < 30 ? -0.1 : 0.2, crouch: w.crouch, alert: w.alert, jaw: w.jaw, glow: 0.7 + w.glowHit * 3 });
      if (w.rare && Math.random() < dt * 9 && far < 240) this.g.sparkle(w.pos.clone().add(V((Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 6)));
    }
  }
}

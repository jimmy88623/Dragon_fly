import * as THREE from 'three';
import { U } from '../core/shared.js';
import { damp, clamp, smooth, lerp, wrapAngle } from '../core/noise.js';
import { DragonModel, PIVOT_Y } from '../actors/dragon.js';
import { RiderModel } from '../actors/rider.js';
import { SPECIES, dragonKey, ORDER } from '../actors/species.js';
import { Particles, Trail, Rings, Pickups } from './fx.js';
import { Combat } from './combat.js';
import { Herd } from './herd.js';
import { Specials } from './specials.js';
import { isTouch } from './input.js';
import { assets } from '../core/assets.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const K = (k, t) => (isTouch ? t : k);
const SAVE = 'dragon-rider-v3', OLD = 'dragon-rider-v2';
const UP = V(0, 1, 0);
export const STAGE = { BERRY: 0, FEED: 1, RIDE: 2, MOUNT: 3, RINGS: 4, BEACONS: 5, BOSS: 6, FINALE: 7, FREE: 8 };

/** 自由探索時會重生的蝕影巢 */
const NESTS = [[-210, 150, 60], [240, 130, -130], [40, 120, 420], [-180, 170, -480], [260, 110, 180]];

export class Game {
  constructor({ scene, camera, world, input, hud, audio, q }) {
    Object.assign(this, { scene, camera, world, input, hud, audio, q });
    this.S = 1.12; this.setDragon('ember', false);
    this.rider = new RiderModel(); scene.add(this.rider.root);
    this.fx = new Particles(scene, q.dpr, q.touch ? 800 : 1500); this.trails = [new Trail(scene), new Trail(scene)]; this.rings = new Rings(scene); this.pick = new Pickups(scene, world);
    this.fireLight = new THREE.PointLight(0xff9a3a, 0, 60, 1.7); this.beaconLight = new THREE.PointLight(0xffa040, 0, 110, 1.5); scene.add(this.fireLight, this.beaconLight);
    this.combat = new Combat(this); this.herd = new Herd(this); this.spc = new Specials(this); this.hurtFx = 0; this.storm = 0;
    this.balls = []; this.camPos = V(); this.camLook = V(); this.camYaw = Math.PI; this.camPitch = 0.12; this.shake = 0; this.flash = 0; this.fov = 60; this.speedFx = 0; this.titleT = 0;
    this.reset(false);
    this.state = 'title'; this.cut = true;
  }

  // ───────────────────────── 夥伴龍 ─────────────────────────
  /** 背景載入高模；完成後若正騎著同種龍就換上 */
  async loadHero() { for (const id of ORDER) { await assets.loadDragon(id, true); if (this.dragon.id === id && this.dragon.srcGeo !== assets.dragon(id, true)) this.setDragon(id, this.dragon.rare); await new Promise((r) => setTimeout(r, 120)); } }
  setDragon(id, rare) {
    const old = this.dragon, m = new DragonModel(id, { rare }); m.root.scale.setScalar(this.S); this.scene.add(m.root); if (old) { m.saddle.visible = old.saddle.visible; m.root.position.copy(old.root.position); m.root.quaternion.copy(old.root.quaternion); m.fold = old.fold; old.dispose(); }
    this.dragon = m; this.cur = dragonKey(id, rare); this.sp = SPECIES[id]; this.dname = this.sp.nick ?? (rare ? '異色' : '') + this.sp.name; this.trails?.forEach((t) => t.clear()); this.gp = 0;
  }
  get me() { return this.own[this.cur] ?? { lv: 1, xp: 0 }; }
  get maxHp() { return Math.round(this.sp.stat.hp * (1 + 0.08 * (this.me.lv - 1))); }
  get litCount() { return this.world.build.beacons.filter((b) => b.lit).length; }
  dir() { return this.#dir(); }
  /** 切換騎乘夥伴，生命比例保留 */
  swap(id, rare) {
    if (!this.own[dragonKey(id, rare)] || this.tame || (this.state !== 'foot' && this.state !== 'fly')) return false; const k = this.f.hp / this.maxHp; this.setDragon(id, rare); this.f.hp = this.maxHp * k; this.save();
    const c = this.sp.shot, at = this.state === 'fly' ? this.f.pos : this.d.pos.clone().add(V(0, 2, 0)); this.fx.burst(at, 90, { speed: 10, life: 1.3, size: 0.8, end: 0.05, r: c[0], g: c[1], b: c[2], drag: 1.6 }); this.audio.chirp(); this.hud.toast(`${rare ? '異色・' : ''}${this.sp.name}`, `${this.sp.element}屬性・絕招「${this.sp.special}」`, 2800); return true;
  }
  gainXp(n) { const m = this.me; if (m.lv >= 10) return; m.xp += n; while (m.lv < 10 && m.xp >= 40 * m.lv) { m.xp -= 40 * m.lv; m.lv++; this.f.hp = this.maxHp; this.audio.pick(3); this.hud.toast(`${this.dname} 升至 Lv ${m.lv}`, '生命與威力提升', 2400); } this.save(); }
  charge(n) { this.meter = Math.min(1, this.meter + n); }
  heal(n) { this.f.hp = Math.min(this.maxHp, this.f.hp + n); }
  sparkle(p) { const c = Math.random(); this.fx.emit({ x: p.x, y: p.y, z: p.z, vy: 0.5, life: 0.9, size: 0.5, end: 0.05, r: 1.6 + c, g: 1.8, b: 2.4 - c, a: 0.9 }); }
  packCleared(id, P) {
    this.cleared[id] = 1; this.audio.fanfare(); const b = this.world.build.beacons.find((x) => x.id === id); this.flash = 0.15; if (b) { this.fx.burst(b.pos, 90, { speed: 22, life: 1.2, size: 1.6, end: 0.1, r: 1.8, g: 0.5, b: 1.6, drag: 1.5 }); this.hud.toast(`${b.name}・護盾破碎`, K('按 F 以龍焰點燃高塔', '點「龍焰」點燃高塔'), 4000); } else { this.nestCd[id] = 100; this.gainXp(60); this.hud.toast('蝕影巢已淨化', '獲得大量經驗', 3000); this.combat.despawn(id); } if (P) P.alive = 0;
  }
  defeated() {
    this.audio.roar(); this.hud.toast(`${this.dname} 帶著你撤退了`, '休息片刻，再次出發吧', 4200); this.flash = 0.2; this.hurtFx = 0; this.combat.reset(); this.f.hp = this.maxHp; this.meter = Math.max(this.meter, 0.5); this.bossT = 0; const y = this.world.terrain.heightAt(5, 74); this.state = 'foot'; this.p.pos.set(5, y, 74); this.p.speed = 0; this.p.vy = 0; this.p.ground = true; this.platform = null; this.p.yaw = this.camYaw = Math.PI; this.d.pos.set(9, this.world.terrain.heightAt(9, 71), 71); this.d.yaw = Math.PI; this.cut = true; this.hud.mode('foot');
  }
  bossDown() { this.setStage(STAGE.FINALE); this.finT = 0; this.gainXp(200); this.own['halo'] ??= { lv: Math.max(3, this.me.lv), xp: 0 }; this.save(); this.hud.toast('噬光長蛇消散', '光芒回到了天空…', 6000); this.audio.fanfare(); this.flash = 0.6; }

  reset(keep) {
    const y = (x, z) => this.world.terrain.heightAt(x, z);
    this.own = { ember: { lv: 1, xp: 0 } }; if (this.cur !== 'ember') this.setDragon('ember', false); this.combat.reset(); this.herd.reset(); this.spc.reset(); this.cleared = {}; this.nestCd = {}; this.meter = 0; this.storm = 0; this.bossT = 0; this.talk = null;
    this.stage = 0; this.berries = 0; this.trust = 0; this.feathers = 0; this.night = 0; this.world.sky.setNight(0);
    this.p = { pos: V(5, y(5, 74), 74), vel: V(), yaw: Math.PI, speed: 0, vy: 0, ground: true, step: 0 };
    this.d = { pos: V(-2, y(-2, 24), 24), yaw: 0.35, speed: 0, target: null, eat: 0, wary: 0, home: V(-2, 0, 24), jaw: 0, act: null };
    this.f = { pos: V(), yaw: 0, pitch: 0, roll: 0, speed: 0, lift: 0, stam: 1, spin: 0, flapCd: 0, fireCd: 0, boost: 0, prev: V(), hp: this.maxHp };
    this.tame = null; this.hud.tame?.(null); this.thrown = null; this.dragon.saddle.visible = false; this.rings.reset(); this.rings.group.visible = false; this.pick.reset(); this.world.build.reset(); this.trails.forEach((t) => t.clear());
    for (const b of this.balls) this.scene.remove(b.m); this.balls = [];
    if (!keep) return; localStorage.removeItem?.(SAVE);
  }
  save() { try { localStorage.setItem(SAVE, JSON.stringify({ stage: this.stage, lit: this.world.build.beacons.filter((b) => b.lit).map((b) => b.id), fea: this.pick.feathers.filter((f) => f.got).map((f) => f.i), own: this.own, cur: this.cur })); } catch { /* 無法儲存時略過 */ } }
  static saved() { try { let s = JSON.parse(localStorage.getItem(SAVE)); if (!s) { s = JSON.parse(localStorage.getItem(OLD)); if (s && s.stage >= 6) s.stage = STAGE.FREE; } return s && s.stage >= STAGE.MOUNT ? s : null; } catch { return null; } }
  begin(resume) {
    this.reset(false); const s = resume && Game.saved();
    if (s) {
      this.stage = s.stage === STAGE.FINALE ? STAGE.FREE : s.stage; this.trust = 1; this.own = s.own ?? { ember: { lv: 1, xp: 0 } }; if (this.stage === STAGE.FREE) this.own.halo ??= { lv: 3, xp: 0 }; if (s.cur && this.own[s.cur] && s.cur !== this.cur) this.setDragon(s.cur.replace('*', ''), s.cur.endsWith('*')); this.f.hp = this.maxHp; this.dragon.saddle.visible = true;
      for (const b of this.world.build.beacons) if (s.lit.includes(b.id)) this.world.build.light(b, true);
      for (const f of this.pick.feathers) if (s.fea.includes(f.i)) { f.got = true; f.o.visible = false; this.feathers++; }
      if (this.stage === STAGE.RINGS) this.rings.group.visible = true;
      if (this.stage === STAGE.FREE) { this.night = 1; this.world.sky.setNight(1); this.world.sky.bakeEnv(); }
      this.d.pos.set(1, 0, 66); this.d.pos.y = this.world.terrain.heightAt(1, 66);
    } else { try { localStorage.removeItem(SAVE); } catch { /* */ } }
    this.state = 'foot'; this.hud.show(true); this.hud.mode('foot'); this.hud.feathers(this.feathers, this.pick.total); this.camYaw = Math.PI; this.camPitch = 0.1; this.cut = true;
    this.hud.toast(s ? '歡迎回來，守風人' : '晨風島', s ? `${this.dname} 一直在等你` : '草原深處，傳來一陣從未聽過的低鳴…', 4200);
  }
  setStage(s) { this.stage = s; if (s >= STAGE.MOUNT) this.save(); }

  // ───────────────────────── 主更新 ─────────────────────────
  update(dt) {
    const i = this.input; U.uTime.value += dt;
    if (this.state === 'title') this.#title(dt);
    else {
      if (this.state === 'foot') this.#foot(dt); else if (this.state === 'fly') this.#fly(dt); else if (this.state === 'tame') this.#tameTick(dt); else this.#transition(dt);
      this.#story(dt); this.#fire(dt); this.combat.update(dt); this.herd.update(dt); this.spc.update(dt);
    }
    this.#poses(dt); this.#camera(dt); this.#ambientFx(dt);
    const focus = this.focus; U.uPlayer.value.copy(this.state === 'fly' ? V(0, -999, 0) : this.p.pos);
    this.world.update(dt, this.camera, focus, this.state === 'fly' ? 95 : 48, this.finT > 0 && this.stage === STAGE.FINALE);
    this.fx.update(dt, (innerHeight * 0.5) / Math.tan((this.camera.fov * Math.PI) / 360) * this.dprNow);
    this.flash = damp(this.flash, 0, 3, dt); this.shake = damp(this.shake, 0, 4, dt);
    this.hurtFx = damp(this.hurtFx, 0, 2.6, dt); this.world.details.update(dt, focus, this.night, this.fx, this.state === 'foot' ? this.p.pos : null);
    // 終章後進入日夜循環：約 4 分鐘一輪
    this.cycle = this.stage === STAGE.FREE ? (this.cycle ?? 0) + dt : 0; const nt = this.stage === STAGE.FINALE ? 1 : this.stage === STAGE.FREE ? smooth(0.2, 0.8, 0.5 + 0.5 * Math.cos(this.cycle * 0.026)) : 0, st = this.stage === STAGE.BOSS && this.state !== 'title' ? 1 : 0;
    if (Math.abs(this.night - nt) > 0.001 || Math.abs(this.storm - st) > 0.001) { this.night += clamp(nt - this.night, -dt / 9, dt / 9); this.storm += clamp(st - this.storm, -dt / 5, dt / 5); this.world.sky.setNight(this.night, this.storm); this.envT = (this.envT ?? 0) - dt; if (this.envT <= 0 || (Math.abs(this.night - nt) < 0.01 && Math.abs(this.storm - st) < 0.01)) { this.envT = this.stage === STAGE.FREE ? 7 : 1.5; this.world.sky.bakeEnv(); } }
    let near = null, nd = 260; for (const b of this.world.build.beacons) if (b.lit) { const d = b.pos.distanceTo(focus); if (d < nd) { nd = d; near = b; } }
    if (near) { this.beaconLight.position.copy(near.pos).y += 3; this.beaconLight.intensity = near.t * (900 + Math.sin(U.uTime.value * 11) * 110); } else this.beaconLight.intensity = 0;
    if (this.state !== 'title') this.#hud();
    this.audio.update(this.state === 'fly' ? this.f.speed : this.p.speed, focus.y, this.combat.active ? 3 : this.night > 0.5 ? 2 : this.state === 'fly' ? 1 : 0);
    i.end(dt);
  }
  get focus() { return this.state === 'title' ? this.d.pos : this.state === 'foot' || this.state === 'tame' ? this.p.pos : this.f.pos; }

  #title(dt) { this.titleT += dt; this.d.look = this.camera.position; this.d.speed = 0; }

  // ───────────────────────── 步行 ─────────────────────────
  #foot(dt) {
    const p = this.p, m = this.input.move, mag = Math.hypot(m.x, m.y), B = this.world.build;
    const top = this.input.boost || (isTouch && mag > 0.92) ? 8.2 : 4.6;
    p.speed = damp(p.speed, mag > 0.05 ? top * Math.min(1, mag) : 0, 9, dt);
    if (mag > 0.05) {
      const a = this.camYaw + Math.atan2(-m.x, m.y); p.yaw += wrapAngle(a - p.yaw) * (1 - Math.exp(-11 * dt));
    }
    const old = p.pos.clone(); p.pos.x += Math.sin(p.yaw) * p.speed * dt; p.pos.z += Math.cos(p.yaw) * p.speed * dt;
    B.collide(p.pos, 0.4); this.world.collideTrees(p.pos);
    const s = B.surfaceAt(p.pos.x, p.pos.z, p.pos.y + 1);
    // 太陡、下海、浮空島邊緣都不可通行
    if (s.h < -0.7 || (p.ground && (s.h - old.y > 0.9 * Math.max(0.12, p.speed * dt * 2.2) + 0.12 || (this.platform && !s.platform)))) { p.pos.x = old.x; p.pos.z = old.z; p.speed *= 0.4; }
    const g = B.surfaceAt(p.pos.x, p.pos.z, p.pos.y + 1); this.platform = g.platform;
    if (this.input.pressed('jump') && p.ground) { p.vy = 7.2; p.ground = false; }
    if (!p.ground) { p.vy -= 18 * dt; p.pos.y += p.vy * dt; if (p.pos.y <= g.h) { p.pos.y = g.h; p.ground = true; p.vy = 0; } } else p.pos.y = g.h > p.pos.y - 0.7 ? damp(p.pos.y, g.h, 22, dt) : ((p.ground = false), p.pos.y);
    p.step += p.speed * dt; if (p.step > (p.speed > 6 ? 2.3 : 1.5) && p.ground) { p.step = 0; this.audio.step(); if (p.speed > 6) this.fx.emit({ x: p.pos.x, y: p.pos.y + 0.1, z: p.pos.z, vy: 0.6, life: 0.6, size: 0.35, end: 0.9, r: 0.8, g: 0.75, b: 0.55, a: 0.22, add: 0 }); }
    this.#dragonAI(dt);
  }

  #dragonAI(dt) {
    const d = this.d, p = this.p, to = p.pos.clone().sub(d.pos).setY(0), dist = to.length(), tamed = this.stage >= STAGE.MOUNT;
    let goal = null, sp = 0; d.look = p.pos.clone().add(V(0, 1.4, 0)); d.crouch = 0; d.alert = 0;
    if (this.thrown) {
      if (this.thrown.land) { goal = this.thrown.o.position; sp = 2.6; if (goal.clone().sub(d.pos).setY(0).length() < 3.6) { sp = 0; goal = null; d.eat += dt; d.look = this.thrown.o.position; d.crouch = smooth(0, 0.5, d.eat); d.jaw = Math.sin(d.eat * 14) * 0.5 + 0.5; if (d.eat > 1.5) this.#ate(); } }
    } else if (tamed) {
      if (dist > 70) { d.pos.copy(p.pos).add(V(Math.sin(this.camYaw + 2.6) * 24, 0, Math.cos(this.camYaw + 2.6) * 24)); if (this.world.terrain.heightAt(d.pos.x, d.pos.z) < 0.5) d.pos.copy(p.pos).add(V(3, 0, 3)); }
      const wild = this.herd.nearest(p.pos).d < 26; // 遇見野生龍時在原地等候，不去打擾
      if (!wild && dist > (d.speed > 0.5 ? 6 : 8.5)) { goal = p.pos; sp = dist > 16 ? 10 : 5; }
    } else {
      // 還沒信任：跑太快或沒帶食物靠太近會退縮
      const scary = dist < 7.5 && (p.speed > 5.5 || (this.stage === STAGE.BERRY && dist < 6));
      d.wary = damp(d.wary, scary ? 1 : 0, scary ? 6 : 0.8, dt); d.alert = d.wary; d.crouch = d.wary * 0.8; d.jaw = d.wary * 0.7;
      if (scary) { const a = d.pos.clone().addScaledVector(to.normalize(), -4); if (a.distanceTo(d.home) < 16) { goal = a; sp = 3.4; d.back = true; } if (!this.hiss) { this.hiss = 3; this.audio.roar(); this.hud.toast('Ember 受驚了', this.stage === STAGE.BERRY ? '先帶些星莓來，再慢慢靠近' : '放慢腳步，不要用跑的', 2600); } } else d.back = false;
      this.hiss = Math.max(0, (this.hiss || 0) - dt);
    }
    if (d.eat <= 0 && !d.wary) d.jaw = 0;
    d.speed = damp(d.speed, goal ? sp : 0, 5, dt);
    if (goal) { const a = Math.atan2(goal.x - d.pos.x, goal.z - d.pos.z); d.yaw += wrapAngle((d.back ? a + Math.PI : a) - d.yaw) * (1 - Math.exp(-4 * dt)); const dir = d.back ? a : d.yaw; d.pos.x += Math.sin(dir) * d.speed * dt; d.pos.z += Math.cos(dir) * d.speed * dt; }
    else if (dist < 25) { const a = wrapAngle(Math.atan2(to.x, to.z) - d.yaw); if (Math.abs(a) > 0.7) { d.yaw += a * (1 - Math.exp(-1.8 * dt)); d.speed = Math.max(d.speed, Math.min(1.1, Math.abs(a))); } }
    this.world.collideBody(d.pos, d.yaw, this.S); const st = this.world.stance(d.pos, d.yaw, this.S); d.pos.y = damp(d.pos.y, st.y, 12, dt); this.pushFrom(d.pos, d.yaw, this.sp, tamed);
  }
  /** 人不會走進龍的身體：以頭尾線段加半徑推開 */
  pushFrom(at, yaw, sp, give = false) {
    const p = this.p.pos; if (Math.abs(p.y - at.y) > 3.2) return; const sx = Math.sin(yaw), cz = Math.cos(yaw), dx = p.x - at.x, dz = p.z - at.z, u = clamp(dx * sx + dz * cz, -3.4, 2.4), qx = dx - sx * u, qz = dz - cz * u, l = Math.hypot(qx, qz), R = (u < -1.4 ? 0.75 : 1.05) * sp.shape.girth + 0.42;
    if (l < R) { const nx = l > 0.02 ? qx / l : cz, nz = l > 0.02 ? qz / l : -sx; const g = give ? 0.65 : 0; at.x -= nx * (R - l) * g; at.z -= nz * (R - l) * g; p.x += nx * (R - l) * (1 - g); p.z += nz * (R - l) * (1 - g); /* 夥伴會讓路 */ this.world.build.collide(p, 0.4); }
  }
  #ate() {
    this.scene.remove(this.thrown.o); this.thrown = null; this.d.eat = 0; this.d.jaw = 0; this.trust = Math.min(1, this.trust + 0.2); this.audio.chirp();
    const h = this.dragon.mouth.getWorldPosition(V()); this.fx.burst(h, 26, { speed: 2.2, life: 1.3, size: 0.24, end: 0.02, r: 1.6, g: 0.9, b: 0.3, vy: 1.4, drag: 1.4 });
    if (this.trust >= 0.59) { this.setStage(STAGE.RIDE); this.hud.toast('Ember 不再後退了', '走到牠身旁，躍上龍背', 3800); }
  }

  // ───────────────────────── 躍背馴服 ─────────────────────────
  /** who 為野生龍；null 表示尚未馴服的 Ember */
  #startTame(who = null) {
    const b = who ?? this.d, sp = who ? who.sp : this.sp, hard = who ? clamp(0.8 + sp.stat.power / 60 + (who.rare ? 0.16 : 0), 0.9, 1.3) : 0.72;
    this.tame = { who, b, model: who ? who.model : this.dragon, name: who ? sp.name : 'Ember', hard, t: 0, bal: 0, v: 0, prog: 0, push: 0, pt: 1.2, rear: 3.2, grip: false, hop: 0, air: 0, warn: 0, st: this.world.stance(b.pos, b.yaw, this.S), home: b.pos.clone(), from: this.p.pos.clone(), fromYaw: this.p.yaw };
    this.state = 'tame'; this.p.speed = 0; b.speed = 0; this.hud.mode('tame'); this.audio.whoosh(0.2, 300, 900, 0.4); this.camPitch = 0.1; this.hud.hideToast();
  }
  #tameTick(dt) {
    const T = this.tame, b = T.b, W = this.world, i = this.input; T.t += dt; const on = T.t > 0.65; if (on && !T.on) { T.on = true; this.audio.roar(); this.shake = 0.7; }
    let warn = 0;
    if (on) {
      // 龍往一側猛甩：重心越偏越難拉回，要往反方向壓住
      T.pt -= dt; if (T.pt <= 0) { T.push = (T.push > 0 ? -1 : 1) * (Math.random() < 0.72 ? 1 : -1) * (0.6 + Math.random() * 0.5); T.pt = (0.85 + Math.random() * 0.8) / T.hard; this.audio.flap(0.7); this.shake = Math.max(this.shake, 0.25); }
      T.v += (T.push * 2.0 * T.hard + T.bal * 1.1 + i.move.x * 4.3) * dt; T.v *= Math.exp(-2.4 * dt); T.bal += T.v * dt;
      // 人立：提示期間按下抓緊
      T.rear -= dt; warn = T.rear < 1 ? 1 - Math.max(0, T.rear) : 0; if (warn && !T.grip && i.pressed('jump')) { T.grip = true; this.audio.pick(0); }
      if (T.rear <= 0) { if (T.grip) T.prog += 0.08; else { T.v += (T.bal >= 0 ? 1 : -1) * 1.5; T.prog = Math.max(0, T.prog - 0.1); this.audio.hurt(); this.shake = 0.6; } T.grip = false; T.rear = 3 + Math.random() * 1.4; }
      T.prog += dt / (T.who ? 8.5 : 6.5) * (Math.abs(T.bal) < 0.45 ? 1 : 0.3);
      // 奔竄：留在原地附近，不衝下海或撞進建築
      const calm = 1 - T.prog * 0.65, home = T.home.clone().sub(b.pos).setY(0); let ty = T.push * -1.5 * calm; if (home.length() > 7) ty = wrapAngle(Math.atan2(home.x, home.z) - b.yaw) * 1.8; b.yaw += ty * dt; b.speed = damp(b.speed, 4.6 * calm * (warn ? 0.2 : 1), 4, dt);
      const nx = b.pos.x + Math.sin(b.yaw) * b.speed * dt, nz = b.pos.z + Math.cos(b.yaw) * b.speed * dt, h = W.build.surfaceAt(nx, nz, b.pos.y + 2).h; if (h > 1 && Math.abs(h - b.pos.y) < 1.4) { b.pos.x = nx; b.pos.z = nz; } W.collideBody(b.pos, b.yaw, this.S);
      T.hop = Math.abs(Math.sin(T.t * 4.6)) * 0.75 * calm * (warn ? 0.2 : 1);
      const down = Math.sin(T.t * 4.6) > 0; if (down !== T.down) { T.down = down; this.audio.step(); for (let k = 0; k < 9; k++) { const a = Math.random() * 6.28; this.fx.emit({ x: b.pos.x + Math.cos(a), y: b.pos.y + 0.2, z: b.pos.z + Math.sin(a), vx: Math.cos(a) * 4, vy: 0.8, vz: Math.sin(a) * 4, life: 0.8, size: 0.6, end: 1.6, r: 0.7, g: 0.66, b: 0.5, a: 0.24, add: 0, drag: 2.4 }); } }
    }
    const st = W.stance(b.pos, b.yaw, this.S); b.pos.y = damp(b.pos.y, st.y, 14, dt); if (T.who) { const d = this.d, v = d.pos.clone().sub(b.pos).setY(0), l = v.length(); if (l < 10.5) { d.pos.addScaledVector(l > 0.1 ? v.divideScalar(l) : V(1, 0, 0), Math.min(10.5 - l, 9 * dt)); W.collideBody(d.pos, d.yaw, this.S); } d.pos.y = damp(d.pos.y, W.stance(d.pos, d.yaw, this.S).y, 12, dt); } /* 夥伴退到一旁 */ this.p.pos.copy(b.pos); T.st = st; T.warn = warn;
    this.hud.tame(on ? { name: T.name, bal: T.bal, prog: T.prog, warn: warn > 0 && !T.grip, grip: T.grip, tip: K('A / D 穩住重心，出現提示時按空白鍵抓緊', '搖桿左右穩住重心，出現提示時點「抓緊」') } : null);
    if (on && Math.abs(T.bal) >= 1) return this.#thrownOff(); if (T.prog >= 1) this.#tamed();
  }
  #thrownOff() {
    const T = this.tame, b = T.b, k = Math.sign(T.bal), p = this.p; this.tame = null; this.hud.tame(null); this.state = 'foot'; this.hud.mode('foot'); this.audio.hurt(); this.shake = 0.8;
    p.pos.set(b.pos.x - Math.cos(b.yaw) * 2.6 * k, b.pos.y + 1.6, b.pos.z + Math.sin(b.yaw) * 2.6 * k); this.world.build.collide(p.pos, 0.5); p.vy = 3.4; p.ground = false; p.speed = 0; this.platform = null; b.speed = 0; b.cd = 1.4;
    if (T.who) { T.who.fails = (T.who.fails || 0) + 1; T.who.home.copy(T.who.home); if (T.who.fails >= 3) { this.herd.leave(T.who, 40); this.hud.toast(`${T.name}掙脫飛走了`, '過一會兒牠還會回來', 3600); return; } }
    this.hud.toast('被甩下來了', '往牠甩動的反方向壓住重心，再試一次', 3200);
  }
  #tamed() {
    const T = this.tame; this.tame = null; this.hud.tame(null); if (T.who) this.#ally(T.who); else this.#bond();
    // 馴服後直接載著玩家起飛
    this.p.pos.copy(this.d.pos); this.p.yaw = this.d.yaw; this.d.speed = 0; this.camYaw = this.d.yaw; this.#mount(); this.tt = 0.62; this.gp = T.st.pitch; this.gr = T.st.roll;
  }
  /** 與野生龍結盟：加入龍鑑並成為目前夥伴 */
  #ally(w) {
    const k = dragonKey(w.id, w.rare), isNew = !this.own[k], pos = w.pos.clone(), yaw = w.yaw; this.audio.fanfare(); if (w.rare) this.audio.rare(); w.model.dispose(); w.model = null; w.state = 'gone'; w.timer = 75;
    if (isNew) this.own[k] = { lv: Math.max(1, this.me.lv - 1), xp: 0 }; const hp = this.f.hp / this.maxHp; this.setDragon(w.id, w.rare); this.f.hp = this.maxHp * Math.max(0.5, hp); if (!isNew) this.gainXp(60); this.d.pos.copy(pos); this.d.yaw = yaw; this.d.speed = 0; this.dragon.saddle.visible = true; this.flash = 0.25;
    const c = this.sp.shot; this.fx.burst(pos.add(V(0, 2, 0)), 150, { speed: 8, life: 2.2, size: 0.45, end: 0.03, r: c[0], g: c[1], b: c[2], vy: 2, drag: 1.1 }); this.hud.toast(isNew ? `${w.rare ? '異色・' : ''}${w.sp.name} 成為夥伴` : `再次馴服${w.sp.name}`, isNew ? w.sp.desc : '獲得經驗', 5400);
    if (ORDER.every((id) => id === 'halo' || (this.own[id] && this.own[id + '*'])) && !this.own['halo*']) { this.own['halo*'] = { lv: 5, xp: 0 }; setTimeout(() => this.hud.toast('異色・曜環龍 現身', '群島所有的龍都認可了你', 6000), 5600); } this.save();
  }
  #bond() {
    this.setStage(STAGE.MOUNT); this.audio.fanfare(); this.dragon.saddle.visible = true; this.flash = 0.25;
    this.fx.burst(this.d.pos.clone().add(V(0, 2, 0)), 130, { speed: 7, life: 2.4, size: 0.34, end: 0.03, r: 1.7, g: 1.1, b: 0.4, vy: 2, drag: 1.1 }); this.hud.toast('羈絆締結', 'Ember 認可你了，抓穩', 4600);
  }

  // ───────────────────────── 上龍、起飛、降落 ─────────────────────────
  #mount() {
    this.state = 'mount'; this.tt = 0; this.from = this.p.pos.clone(); this.fromYaw = this.p.yaw; this.hud.mode('fly'); this.audio.chirp(); const f = this.f, d = this.d;
    f.pos.copy(d.pos).add(V(0, PIVOT_Y * this.S, 0)); f.yaw = d.yaw; f.pitch = f.roll = f.lift = 0; f.speed = 0; f.stam = 1; f.prev.copy(f.pos); this.trails.forEach((t) => t.clear());
  }
  #land() {
    const f = this.f, B = this.world.build; let best = null;
    for (const r of [10, 20, 32, 0]) for (const a of [0, 0.5, -0.5, 1.1, -1.1, 2, -2, 3.1]) {
      const x = f.pos.x + Math.sin(f.yaw + a) * r, z = f.pos.z + Math.cos(f.yaw + a) * r, s = B.surfaceAt(x, z, f.pos.y); if (s.h < 1 || f.pos.y - s.h > 48) continue;
      const e = 2.5, sl = Math.max(Math.abs(B.surfaceAt(x + e, z, f.pos.y).h - s.h), Math.abs(B.surfaceAt(x, z + e, f.pos.y).h - s.h)); if (sl > 1.5) continue;
      const t = V(x, s.h, z), c = t.clone(); if (B.collide(c.setY(s.h + 1), 4.2)) continue; const c2 = t.clone(); this.world.collideTrees(c2, 3.4); if (c2.distanceTo(t) > 0.01) continue; best = t; break;
    } if (best) return best; return null;
  }
  #startLand(t) { this.state = 'land'; this.tt = 0; this.lt = t; this.lf = this.f.pos.clone(); this.lv = this.#dir().multiplyScalar(this.f.speed); this.lp = this.f.pitch; }
  #transition(dt) {
    const f = this.f, d = this.d; this.tt += dt; const t = this.tt;
    if (this.state === 'mount') {
      if (t > 0.75) { const u = t - 0.75; if (!this.leapt) { this.leapt = true; this.audio.flap(1); this.audio.roar(); this.shake = 0.6; for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28; this.fx.emit({ x: d.pos.x + Math.cos(a), y: d.pos.y + 0.3, z: d.pos.z + Math.sin(a), vx: Math.cos(a) * 9, vy: 1.2, vz: Math.sin(a) * 9, life: 1.1, size: 0.9, end: 2.4, r: 0.75, g: 0.72, b: 0.55, a: 0.25, add: 0, drag: 2.4 }); } }
        f.lift = 13 * smooth(0, 0.35, u) * (1 - smooth(1.0, 1.9, u) * 0.6); f.speed = lerp(0, 24, smooth(0.25, 1.7, u)); f.pitch = damp(f.pitch, 0.35, 3, dt); f.pos.y += f.lift * dt; f.pos.addScaledVector(this.#dir(), f.speed * dt); this.world.collideTrees(f.pos, 1.5); this.world.build.collide(f.pos, 2, true); this.#clearance(dt); f.prev.copy(f.pos);
        if (u > 1.7) { this.state = 'fly'; this.leapt = false; if (this.stage === STAGE.MOUNT) { this.setStage(STAGE.RINGS); this.rings.group.visible = true; this.hud.toast('初次飛翔', K('W / S 升降・A / D 轉向・Shift 加速', '搖桿控制方向，按住加速'), 5200); } } }
    } else {
      const k = clamp(t / 1.9), e = k * k * (3 - 2 * k), end = this.lt.clone().add(V(0, PIVOT_Y * this.S, 0));
      const a = this.lf.clone().addScaledVector(this.lv, Math.min(t, 0.9) * (1 - k * 0.5)); f.pos.lerpVectors(a, end, e); f.pos.y = lerp(a.y, end.y, smooth(0.05, 1, k)); f.pos.y = Math.max(f.pos.y, end.y - 0.01, this.world.build.surfaceAt(f.pos.x, f.pos.z, f.pos.y).h + PIVOT_Y * this.S);
      f.speed = lerp(this.lv.length(), 0, e); f.pitch = lerp(this.lp, 0.42 * Math.sin(k * Math.PI), smooth(0, 0.3, k)); f.roll = damp(f.roll, 0, 5, dt); f.lift = 0;
      if (k >= 1) { this.state = 'foot'; d.pos.copy(this.lt); d.yaw = f.yaw; d.speed = 0; this.shake = 0.25; this.audio.whoosh(0.3, 200, 500, 0.4); const s = V(Math.cos(f.yaw), 0, -Math.sin(f.yaw)); this.p.pos.copy(d.pos).addScaledVector(s, 2.5); this.world.build.collide(this.p.pos, 0.5); this.world.collideTrees(this.p.pos); this.p.pos.y = this.world.build.surfaceAt(this.p.pos.x, this.p.pos.z, d.pos.y + 2).h; this.p.yaw = f.yaw; this.p.speed = 0; this.p.ground = true; this.p.vy = 0; this.platform = this.world.build.surfaceAt(this.p.pos.x, this.p.pos.z, this.p.pos.y + 1).platform; this.camYaw = f.yaw; this.camPitch = 0.15; this.hud.mode('foot'); this.save(); }
    }
  }
  #dir() { const f = this.f, c = Math.cos(f.pitch); return V(Math.sin(f.yaw) * c, Math.sin(f.pitch), Math.cos(f.yaw) * c); }

  // ───────────────────────── 飛行物理 ─────────────────────────
  #fly(dt) {
    const f = this.f, m = this.input.move, iy = m.y * (this.input.invert ? -1 : 1); f.prev.copy(f.pos);
    const boosting = this.input.boost && f.stam > 0.02; f.boost = damp(f.boost, boosting ? 1 : 0, 5, dt); f.stam = clamp(f.stam + dt * (boosting ? -0.17 : 0.13 + (iy < -0.3 ? 0.12 : 0)));
    f.roll = damp(f.roll, m.x * 1.08, 3.4, dt); f.yaw -= Math.sin(f.roll) * lerp(1.25, 0.8, smooth(25, 70, f.speed)) * dt;
    f.pitch = damp(f.pitch, iy > 0 ? iy * 0.82 : iy * 1.12, 2.3, dt);
    // 重力沿航向分量讓俯衝加速、爬升減速；動能再由阻力慢慢收斂到巡航速度
    f.speed += (-Math.sin(f.pitch) * (f.pitch < 0 ? 30 : 13) - (f.speed - 27 * this.sp.stat.speed) * 0.33 + f.boost * 20 * this.sp.stat.speed) * dt; f.speed = clamp(f.speed, 14, 82 * this.sp.stat.speed);
    f.flapCd -= dt; if (this.input.pressed('jump') && f.flapCd <= 0 && f.stam > 0.1) { f.flapCd = 0.55; f.stam -= 0.09; f.lift += 13; f.hard = 0.55; this.audio.flap(1); this.shake = Math.max(this.shake, 0.18); }
    f.hard = Math.max(0, (f.hard || 0) - dt);
    if (this.input.pressed('roll') && !f.spin) { f.spin = 0.001; f.spinDir = m.x < 0 ? -1 : 1; this.audio.whoosh(0.3, 400, 1500, 0.7); } if (f.spin) { f.spin += dt / 0.85; if (f.spin >= 1) f.spin = 0; }
    this.inDraft = false; for (const u of this.world.build.updrafts) if (Math.hypot(f.pos.x - u.x, f.pos.z - u.z) < u.r && f.pos.y < u.h) { this.inDraft = true; f.lift = Math.min(26, f.lift + 52 * dt); f.stam = Math.min(1, f.stam + dt * 0.5); }
    f.lift = damp(f.lift, 0, 1.5, dt);
    f.pos.addScaledVector(this.#dir(), f.speed * dt); f.pos.y += f.lift * dt;
    if (f.pos.y > 380) { f.pos.y = damp(f.pos.y, 380, 2, dt); }
    const R = Math.hypot(f.pos.x, f.pos.z); if (R > 1150) { const a = wrapAngle(Math.atan2(-f.pos.x, -f.pos.z) - f.yaw); f.yaw += a * dt * smooth(1150, 1300, R) * 2.5; if (!this.edgeT) { this.edgeT = 8; this.hud.toast('前方是未知風暴', 'Ember 不願再往前了', 2600); } } this.edgeT = Math.max(0, (this.edgeT || 0) - dt);
    if (this.world.build.collide(f.pos, 2.4, true)) { f.speed = Math.max(16, f.speed * (1 - dt * 2.5)); this.shake = Math.max(this.shake, 0.25); }
    // 頭目與敵人的身體是實心的，擦撞時滑開
    const solid = (c, R) => { const v = f.pos.clone().sub(c), l = v.length(); if (l < R) { f.pos.addScaledVector(v.divideScalar(l || 1), R - l); this.shake = Math.max(this.shake, 0.3); } }, bs = this.combat.boss; if (bs) for (const g of bs.v.segs) { this.sv ??= V(); solid(g.s.getWorldPosition(this.sv), g.r + 2.2); } if (bs) solid(bs.head, 7); for (const e of this.combat.list) solid(e.pos, 2.6);
    this.#clearance(dt);
    if (this.stage === STAGE.RINGS && this.rings.update(dt, f.pos, f.prev)) {
      this.audio.ring(this.rings.i - 1); f.speed = Math.min(75, f.speed + 6); f.stam = Math.min(1, f.stam + 0.25); this.flash = 0.06; this.fx.burst(f.pos, 50, { speed: 11, life: 1, size: 0.5, end: 0.05, r: 1.8, g: 1.2, b: 0.4, drag: 1.6 });
      if (this.rings.i >= this.rings.rings.length) { this.setStage(STAGE.BEACONS); this.audio.fanfare(); this.hud.toast('風之試煉完成', K('烽火被蝕影盤據。按住 F 或點擊滑鼠以龍焰戰鬥', '烽火被蝕影盤據。按住「龍焰」戰鬥'), 5600); }
    } else if (this.stage === STAGE.BEACONS) this.rings.update(dt, f.pos, null);
  }
  /** 避免穿地：預看前方地形並平順抬升，貼海時激起水花 */
  #clearance(dt) {
    const f = this.f, B = this.world.build, d = this.#dir(), here = B.surfaceAt(f.pos.x, f.pos.z, f.pos.y).h;
    let need = Math.max(here + 2.9, 1.7); for (const k of [0.25, 0.5, 0.8]) { const h = B.surfaceAt(f.pos.x + d.x * f.speed * k, f.pos.z + d.z * f.speed * k, f.pos.y).h + 2.9; need = Math.max(need, lerp(h, need, k * 0.6)); }
    for (const k of [0, 0.3, 0.6]) { const t = this.world.canopyAt(f.pos.x + d.x * f.speed * k, f.pos.z + d.z * f.speed * k); if (t > here && (this.state === 'fly' || (this.state === 'mount' && this.tt > 1.7))) need = Math.max(need, t + 2.2 - k * 1.5); }
    if (f.pos.y < need) { const g = need - f.pos.y; f.pos.y = Math.max(f.pos.y + Math.min(g, (g * 5 + 6) * dt), here + 1.9, 1.2); if (f.pitch < 0.2) f.pitch = damp(f.pitch, clamp(g * 0.09, 0.02, 0.8), 6, dt); }
    this.alt = f.pos.y - Math.max(here, 0); this.overLand = here > 0.5;
    if (!this.overLand && f.pos.y < 6 && f.speed > 15) { const r = V(Math.cos(f.yaw), 0, -Math.sin(f.yaw)); for (let i = 0; i < 3; i++) { const s = Math.random() * 2 - 1; this.fx.emit({ x: f.pos.x + r.x * s * 3 - d.x * 2, y: 0.4, z: f.pos.z + r.z * s * 3 - d.z * 2, vx: r.x * s * 7 + d.x * f.speed * 0.25, vy: 3 + Math.random() * 4, vz: r.z * s * 7 + d.z * f.speed * 0.25, life: 0.9, size: 0.45, end: 1.3, r: 0.85, g: 0.95, b: 1, a: 0.4, add: 0.2, grav: 9, drag: 0.6 }); } }
  }

  // ───────────────────────── 龍焰 ─────────────────────────
  #fire(dt) {
    const f = this.f, S = this.sp, c = S.shot; f.fireCd = Math.max(0, f.fireCd - dt); this.lock = null;
    if (this.state === 'fly') {
      const o = this.dragon.mouth.getWorldPosition(V()), dir = this.#dir(), tg = this.stage >= STAGE.BEACONS ? this.combat.best(o, dir) : null; this.lock = tg; let beacon = null, bs = 0.5;
      if (!tg) for (const b of this.world.build.beacons) if (!b.lit && !this.combat.shielded(b.id) && this.cleared[b.id]) { const t = b.pos.clone().sub(o), l = t.length(), k = t.divideScalar(l).dot(dir); if (l < 190 && k > bs) { bs = k; beacon = b; } }
      if (this.input.firing && f.fireCd <= 0) {
        f.fireCd = S.stat.rate; const sp = f.speed + 105; if (tg) { const T = tg.pos.distanceTo(o) / sp; dir.copy(tg.pos).addScaledVector(tg.vel, T * 0.9).sub(o).normalize(); } else if (beacon) dir.copy(beacon.pos).sub(o).normalize();
        const big = S.stat.power > 18 ? 0.85 : 0.6, m = new THREE.Mesh(this.ballGeo ??= new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0] * 2.2, c[1] * 2.2, c[2] * 2.2) })); m.scale.setScalar(big); m.position.copy(o); this.scene.add(m);
        this.balls.push({ m, v: dir.multiplyScalar(sp), t: 0, target: beacon ?? tg, big }); this.audio.fire(); this.d.jawT = 0.3; this.shake = Math.max(this.shake, 0.1);
      }
      if (this.input.pressed('special')) { if (this.meter >= 1 && this.stage >= STAGE.BEACONS) { this.meter = 0; this.d.jawT = 1; this.spc.cast(this.sp); } else if (this.stage >= STAGE.BEACONS) this.hud.toast('絕招尚未蓄滿', '擊中敵人即可累積', 1500); }
    }
    this.fireLight.color.setRGB(Math.min(1, c[0]), Math.min(1, c[1]), Math.min(1, c[2])); this.fireLight.intensity = damp(this.fireLight.intensity, 0, 5, dt); const dmg = S.stat.power * (1 + 0.08 * (this.me.lv - 1)), targets = this.balls.length ? this.combat.targets() : [];
    this.balls = this.balls.filter((b) => {
      b.t += dt; if (b.target && b.t < 1.6) b.v.lerp(b.target.pos.clone().sub(b.m.position).normalize().multiplyScalar(b.v.length()), 1 - Math.exp(-5.5 * dt)); const st = b.m.position.clone(); b.m.position.addScaledVector(b.v, dt); this.fireLight.position.copy(b.m.position); this.fireLight.intensity = 380;
      for (let i = 0; i < 4; i++) { const q = st.clone().lerp(b.m.position, i / 4); this.fx.emit({ x: q.x, y: q.y, z: q.z, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3 + 1, vz: (Math.random() - 0.5) * 3, life: 0.42, size: 2.2 * b.big, end: 0.15, r: c[0], g: c[1], b: c[2], a: 0.6 }); }
      let hit = b.t > 2.4 || b.m.position.y < Math.max(this.world.terrain.heightAt(b.m.position.x, b.m.position.z), 0); const seg = b.m.position.clone().sub(st), L2 = seg.lengthSq() || 1;
      for (const t of targets) if (!hit) { const k = clamp(t.pos.clone().sub(st).dot(seg) / L2), near = st.clone().addScaledVector(seg, k); if (near.distanceTo(t.pos) < t.r + 1.3) { hit = true; b.m.position.copy(near); this.combat.hurt(t, dmg * (0.9 + Math.random() * 0.2)); } }
      for (const k of this.world.build.beacons) if (!hit && !k.lit && this.stage === STAGE.BEACONS) { const d = b.m.position.distanceTo(k.pos); if (this.combat.shielded(k.id)) { if (d < 11) { hit = true; this.combat.shieldMat.uniforms.uHit.value = 1; } } else if (d < 8 && this.cleared[k.id]) { hit = true; this.#ignite(k); } }
      if (hit) { this.fx.burst(b.m.position, 22, { speed: 10, life: 0.7, size: 1.8 * b.big, end: 0.2, r: c[0], g: c[1], b: c[2], a: 0.7, drag: 2 }); this.scene.remove(b.m); b.m.material.dispose(); } return !hit;
    });
  }
  #ignite(b) {
    this.world.build.light(b); this.audio.ignite(); this.flash = 0.2; this.shake = 0.5; this.fx.burst(b.pos, 120, { speed: 17, life: 1.9, size: 1.7, end: 0.1, r: 2.4, g: 1, b: 0.25, vy: 6, drag: 1.1 }); this.save();
    const n = this.world.build.beacons.filter((x) => x.lit).length;
    if (n < 5) this.hud.toast(`${b.name}・烽火已燃`, `還有 ${5 - n} 座在等待你們`, 3600);
    else { this.setStage(STAGE.BOSS); this.bossT = 0; this.hud.toast('五島烽火重燃', '火光驚動了沉睡在海底的東西…', 5000); this.audio.roar(); }
  }

  // ───────────────────────── 任務 ─────────────────────────
  #story(dt) {
    const at = this.state === 'foot' ? this.p.pos.clone().add(V(0, 0.8, 0)) : this.f.pos, got = this.pick.update(dt, at, this.state === 'foot' ? 1 : 5);
    if (got.berry) { this.berries += got.berry; this.audio.pick(this.berries); this.fx.burst(got.at, 22, { speed: 3, life: 0.9, size: 0.22, end: 0.02, r: 2, g: 0.7, b: 0.3, drag: 1.5 }); if (this.stage === STAGE.BERRY && this.berries >= 3) { this.setStage(STAGE.FEED); this.hud.toast('這些應該夠了', '放慢腳步，走近那隻幼龍', 3600); } }
    if (got.feather) { this.feathers += got.feather; this.audio.pick(5); this.hud.feathers(this.feathers, this.pick.total); this.fx.burst(got.at, 46, { speed: 7, life: 1.3, size: 0.4, end: 0.03, r: 0.4, g: 1.5, b: 2, drag: 1.4 }); if (this.feathers === this.pick.total) this.hud.toast('天羽全數集齊', '你已是真正的守風人', 6000); this.save(); }
    if (this.thrown && !this.thrown.land) { const t = this.thrown; t.v.y -= 14 * dt; t.o.position.addScaledVector(t.v, dt); t.o.rotation.x += dt * 8; const h = this.world.terrain.heightAt(t.o.position.x, t.o.position.z) + 0.15; if (t.o.position.y < h && t.v.y < 0) { t.o.position.y = h; t.land = true; } }
    this.d.cd = Math.max(0, (this.d.cd || 0) - dt); this.prm = null; const act = this.input.pressed('act'), dist = this.p.pos.distanceTo(this.d.pos);
    if (this.state === 'foot') {
      if (this.stage === STAGE.FEED && !this.thrown && this.berries > 0) {
        if (dist < 12) { this.prm = ['E', '拋出星莓', '拋莓']; if (act) { this.berries--; const o = this.pick.mkBerry(), dir = this.d.pos.clone().sub(this.p.pos).setY(0).normalize(); this.p.yaw = Math.atan2(dir.x, dir.z); o.position.copy(this.p.pos).add(V(0, 1.4, 0)); this.scene.add(o); this.thrown = { o, v: dir.multiplyScalar(Math.max(1.5, (dist - 3.2) * 0.62)).setY(4.6), land: false }; this.reach = 0.6; this.audio.whoosh(0.1, 500, 1200, 0.2); } }
      } else if (this.stage === STAGE.RIDE) { if (dist < 5 && !(this.d.cd > 0)) { this.prm = ['E', '躍上龍背', '躍上']; if (act) this.#startTame(); } }
      else if ((this.wildNear = this.herd.nearest(this.p.pos)).d < 5.5 && !(this.wildNear.w.cd > 0)) { const w = this.wildNear.w; this.prm = ['E', `躍上${w.rare ? '異色・' : ''}${w.sp.name}的背`, '躍上']; if (act) this.#startTame(w); }
      else if ((this.npc = this.world.details.npcNear(this.p.pos))) { this.prm = ['E', `與${this.npc.name}交談`, '交談']; if (act) { this.npc.wave = 2; this.hud.toast(this.npc.name, this.npc.line, 5200); this.audio.chirp(); } }
      else if (this.stage >= STAGE.MOUNT && dist < 6.5) { this.prm = ['E', `騎上 ${this.dname}`, '騎乘']; if (act) this.#mount(); }
      else if (this.stage >= STAGE.MOUNT && dist > 20) { this.prm = ['E', `呼喚 ${this.dname}`, '呼喚']; if (act) { this.audio.whistle(); const b = this.p.pos.clone().add(V(Math.sin(this.camYaw + 0.7) * 11, 0, Math.cos(this.camYaw + 0.7) * 11)); const s = this.world.build.surfaceAt(b.x, b.z, this.p.pos.y + 3); if (s.h > 0.5 && Math.abs(s.h - this.p.pos.y) < 6) { this.d.pos.copy(b).setY(s.h); this.fx.burst(b.setY(s.h + 1.5), 50, { speed: 6, life: 1, size: 0.6, end: 0.1, r: 1.4, g: 1, b: 0.4, drag: 2 }); this.audio.flap(1); } } }
    } else if (this.state === 'fly' && this.overLand && this.alt < 40) { this.landT = (this.landT || 0) - dt; if (this.landT <= 0) { this.landT = 0.2; this.landAt = this.#land(); } if (this.landAt) { this.prm = ['E', '降落', '降落']; if (act) { const t = this.#land(); if (t) this.#startLand(t); } } } else this.landAt = null;
    // 蝕影守軍、頭目與重生巢
    if (this.state === 'fly') {
      if (this.stage === STAGE.BEACONS) for (const b of this.world.build.beacons) if (this.combat.packs[b.id] && !b.lit && !this.cleared[b.id] && b.pos.distanceTo(this.f.pos) > 560) this.combat.despawn(b.id); else if (!b.lit && !this.cleared[b.id] && !this.combat.packs[b.id] && !this.combat.active && b.pos.distanceTo(this.f.pos) < 290) { this.combat.guard(b.id, b.base, b.pos); this.hud.toast(`${b.name}・蝕影盤據`, '擊退守軍，解除護盾', 3200); this.audio.roar(); }
      if (this.stage === STAGE.BOSS && !this.combat.boss) { this.bossT += dt; if (this.bossT > 4) { this.bossT = 0; this.combat.startBoss(); this.audio.roar(); this.shake = 1; this.hud.toast('噬光長蛇', '擊碎牠背上的六顆蝕核', 5000); } }
      if (this.stage === STAGE.FREE) NESTS.forEach((n, i) => { const id = 'nest' + i; this.nestCd[id] = Math.max(0, (this.nestCd[id] ?? 20) - dt); const P = V(...n), d = P.distanceTo(this.f.pos); if (!this.combat.packs[id] && this.nestCd[id] <= 0 && d < 260 && !this.combat.active) { this.combat.guard(id, P); this.hud.toast('蝕影巢', '擊倒牠們可獲得經驗', 2600); } else if (this.combat.packs[id] && d > 600) this.combat.despawn(id); });
    }
    if (this.dragon.rare && Math.random() < dt * 8 && this.stage >= STAGE.MOUNT) this.sparkle(this.dragon.root.position.clone().add(V((Math.random() - 0.5) * 5, (Math.random() - 0.3) * 3, (Math.random() - 0.5) * 6)));
    if (this.stage === STAGE.FINALE) { this.finT += dt; if (this.finT > 17) { this.setStage(STAGE.FREE); this.hud.toast('群島之心・完', '曜環龍加入了龍鑑。去尋找所有的龍與天羽吧', 7000); } if (Math.random() < dt * 2.2) { const p = this.focus.clone().add(V((Math.random() - 0.5) * 90, 10 + Math.random() * 35, (Math.random() - 0.5) * 90)), c = [[1.8, 0.8, 0.3], [0.4, 1.8, 1.2], [1.4, 0.6, 1.8]][Math.floor(Math.random() * 3)]; this.fx.burst(p, 60, { speed: 13, life: 1.9, size: 0.8, end: 0.05, r: c[0], g: c[1], b: c[2], grav: 3, drag: 1.4 }); this.audio.tone(90, { dur: 0.4, vol: 0.12, slide: 0.5 }); } }
  }
  #hud() {
    const h = this.hud, B = this.world.build, O = { [STAGE.BERRY]: ['採集星莓', '草原上發著橘光的果實', Math.min(3, this.berries), 3], [STAGE.FEED]: ['取得牠的信任', '慢慢走近，拋出星莓', Math.round(this.trust * 5), 3], [STAGE.RIDE]: ['馴服 Ember', this.tame ? '穩住重心，別被甩下來' : '走到牠身旁，躍上龍背', 0, 0], [STAGE.MOUNT]: ['騎上龍背', '靠近 Ember', 0, 0], [STAGE.RINGS]: ['風之試煉', '穿越所有風之環', this.rings.i, 10], [STAGE.BEACONS]: ['重燃五島烽火', '擊退蝕影守軍，再點燃高塔', B.beacons.filter((b) => b.lit).length, 5], [STAGE.BOSS]: ['噬光長蛇', this.combat.boss ? (this.combat.boss.nodes.some((n) => !n.dead) ? '擊碎背上的蝕核' : '攻擊頭部') : '騎上龍，升空迎戰', this.combat.boss ? this.combat.boss.nodes.filter((n) => n.dead).length : 0, 6], [STAGE.FINALE]: ['群島之心', '抬頭看看天空', 0, 0], [STAGE.FREE]: ['自由翱翔', `龍鑑 ${Object.keys(this.own).length} / 24，降落各島尋找野生龍`, 0, 0] }[this.stage];
    h.objective(...O); const pr = this.prm; h.prompt(isTouch ? '' : pr?.[0] || '', isTouch ? '' : pr?.[1] || ''); h.act(pr?.[2]);
    if (this.state !== 'foot' && this.state !== 'tame') h.flight(this.f.speed, this.f.pos.y, this.f.stam);
    h.battle({ hp: this.f.hp / this.maxHp, meter: this.meter, name: this.dname, lv: this.me.lv, special: this.sp.special, show: this.stage >= STAGE.BEACONS, boss: this.combat.bossBar(), hurt: this.hurtFx }); h.lock(this.state === 'fly' ? this.lock : null, this.camera); h.damageTick(this.camera); h.codexCount(Object.keys(this.own).length, this.stage >= STAGE.MOUNT);
    const marks = [], pts = []; const E = this.d.pos.clone().add(V(0, 4.4, 0));
    if (this.stage === STAGE.BERRY) for (const b of this.pick.berries) if (!b.got) pts.push({ pos: b.o.position, color: '#ff7a3a', r: 3.5 });
    if (this.state === 'foot' && this.stage !== STAGE.BERRY && this.p.pos.distanceTo(this.d.pos) > 4) marks.push({ pos: E, name: this.dname }); if (this.state === 'foot') pts.push({ pos: this.d.pos, color: '#3fd0b8' });
    if (this.stage === STAGE.BERRY) { let n = null, nd = 1e9; for (const b of this.pick.berries) if (!b.got) { const l = b.o.position.distanceTo(this.p.pos); if (l < nd) { nd = l; n = b; } } if (n) marks.push({ pos: n.o.position.clone().add(V(0, 0.9, 0)), name: '' }); }
    if (this.stage === STAGE.RINGS && this.rings.target) { if (this.state !== 'foot') marks.push({ pos: this.rings.target, name: '' }); pts.push({ pos: this.rings.target, color: '#ffd060' }); }
    if (this.stage === STAGE.BEACONS) for (const b of B.beacons) { if (!b.lit && this.state !== 'foot') marks.push({ pos: b.pos.clone().add(V(0, 5, 0)), name: b.name, d: b.pos.distanceTo(this.focus) }); pts.push({ pos: b.pos, color: b.lit ? '#ffb040' : '#ffffff' }); }
    if (this.stage === STAGE.BEACONS && marks.length > 2) { marks.sort((a, b) => a.d - b.d); marks.length = 2; }
    if (this.stage === STAGE.FREE) for (const x of this.pick.feathers) if (!x.got) pts.push({ pos: x.o.position, color: '#6fe0ff', r: 3 });
    for (const w of this.herd.list) if (w.model && w.state === 'idle' && this.tame?.who !== w) { const l = w.pos.distanceTo(this.focus); if (l < 240) { marks.push({ pos: w.pos.clone().add(V(0, 5, 0)), name: (w.rare ? '★異色 ' : '') + w.sp.name }); pts.push({ pos: w.pos, color: w.rare ? '#ffe36a' : '#7af0b0', r: 5 }); } }
    for (const e of this.combat.list) pts.push({ pos: e.pos, color: '#ff4ad0', r: 4 }); if (this.combat.boss) { pts.push({ pos: this.combat.boss.head, color: '#ff2a9a', r: 8 }); if (!this.lock) marks.push({ pos: this.combat.boss.head, name: '噬光長蛇' }); }
    this.mt = (this.mt || 0) + 1; h.markers(marks, this.camera, this.focus); if (this.mt % 3 === 0) h.minimap(this.focus, this.state === 'foot' ? this.p.yaw : this.tame ? this.tame.b.yaw : this.f.yaw, pts);
  }

  // ───────────────────────── 姿勢與鏡頭 ─────────────────────────
  #poses(dt) {
    const D = this.dragon, R = this.rider, d = this.d, f = this.f, air = this.state === 'fly' || this.state === 'land' || (this.state === 'mount' && this.tt > 0.7); d.jawT = Math.max(0, (d.jawT || 0) - dt);
    if (this.state === 'tame') {
      const T = this.tame, b = T.b, M = T.model, calm = 1 - T.prog * 0.65, live = T.on ? 1 : 0, buck = Math.sin(T.t * 4.6 + 0.9) * 0.24 * calm * live * (T.warn ? 0.2 : 1); T.rr = damp(T.rr || 0, T.warn ? 0.52 * smooth(0, 0.6, T.warn) : 0, 7, dt); T.tilt = damp(T.tilt || 0, T.push * 0.3 * calm, 6, dt);
      M.root.position.copy(b.pos).add(V(0, PIVOT_Y * this.S + T.hop + T.rr * 0.9, 0)); M.root.rotation.set(-T.st.pitch - buck - T.rr, b.yaw, T.st.roll + T.tilt); M.update(dt, { fly: 0, speed: b.speed, spread: live * (0.5 + 0.35 * Math.abs(T.push)) * calm, flap: 0.55 * calm, jaw: live * (0.35 + 0.5 * Math.abs(buck) * 4) * calm, lookYaw: Math.sin(T.t * 3) * 0.5 * calm, crouch: live ? 0 : 0.3, glow: 0.8 + T.prog * 1.4 });
      this.#sit(M, smooth(0.05, 0.62, T.t), T.from, T.fromYaw, dt, { wind: 7, turn: 0, rodeo: { r: -T.bal * 0.42, p: buck * 0.7 + T.rr * 0.5 } }, -T.bal * 0.3);
      if (T.who) { this.dragon.root.position.copy(d.pos).add(V(0, PIVOT_Y * this.S, 0)); this.dragon.update(dt, { fly: 0, speed: 0 }); } return;
    }
    if (this.state === 'title' || this.state === 'foot' || (this.state === 'mount' && !air)) {
      const l = d.look ? d.look.clone().sub(d.pos) : V(0, 0, 1), ly = wrapAngle(Math.atan2(l.x, l.z) - d.yaw), sl = this.world.stance(d.pos, d.yaw, this.S);
      this.gp = damp(this.gp || 0, sl.pitch, 6, dt); this.gr = damp(this.gr || 0, sl.roll, 6, dt); D.root.position.copy(d.pos).add(V(0, PIVOT_Y * this.S, 0)); D.root.rotation.set(-this.gp, d.yaw, this.gr);
      D.update(dt, { fly: 0, speed: d.speed, lookYaw: Math.abs(ly) < 2.2 ? ly : 0, lookPitch: Math.atan2(l.y - 2.6, Math.hypot(l.x, l.z)), crouch: this.state === 'mount' ? smooth(0, 0.6, this.tt) : d.crouch || 0, alert: d.alert || 0, jaw: d.jaw || 0, glow: 0.5 + (d.glowHit || 0) * 3 + this.trust * 0.35, tilt: Math.sin(U.uTime.value * 0.5) > 0.75 ? 0.28 : 0 });
    } else {
      D.root.position.copy(f.pos); const land = this.state === 'land' ? smooth(0.72, 1, this.tt / 1.9) : 0; const spin = f.spin ? f.spin * f.spin * (3 - 2 * f.spin) * Math.PI * 2 * f.spinDir : 0; D.root.rotation.set(-f.pitch, f.yaw, f.roll + spin);
      const flap = this.state !== 'fly' ? 1 : clamp(Math.max(f.hard ? 1 : 0, f.boost * 0.9, smooth(0.05, 0.5, f.pitch) * 0.85, smooth(24, 17, f.speed) * 0.7, Math.sin(U.uTime.value * 0.7) > 0.55 && f.pitch > -0.15 ? 0.45 : 0)), was = D.wasDown; D.wasDown = Math.cos(D.flapPhase) < 0; if (!was && D.wasDown && flap > 0.3) this.audio.flap(flap * 0.5);
      f.fl = damp(f.fl ?? 0, flap, 6, dt); D.update(dt, { fly: 1 - land, speed: f.speed * (1 - land), flap: f.fl, turn: -this.input.move.x * (this.state === 'fly' ? 1 : 0), climb: f.pitch, jaw: d.jawT > 0 ? 1.1 : 0, glow: 0.8 + f.boost * 1.6, lookPitch: 0, squint: 0.22 });
      D.root.updateMatrixWorld(true); const a = this.state === 'fly' ? smooth(32, 60, f.speed) * 0.9 + Math.abs(f.roll) * 0.35 : 0; D.wingTips.forEach((w, i) => this.trails[i].update(w.getWorldPosition(V()), a, dt));
    }
    if (this.state === 'foot' || this.state === 'title') { this.trails.forEach((t) => (t.m.material.uniforms.uA.value *= 0.9)); const p = this.p; this.reach = Math.max(0, (this.reach || 0) - dt); R.root.visible = this.state === 'foot'; R.root.position.copy(p.pos); R.root.rotation.set(0, p.yaw, 0); R.root.scale.setScalar(1.02); R.update(dt, { speed: p.speed, air: !p.ground, wind: p.speed + 2.4, reach: this.reach > 0 }); } else {
      this.#sit(D, this.state === 'mount' ? smooth(0.05, 0.62, this.tt) : 1, this.from, this.fromYaw || 0, dt, { wind: f.speed + 4, turn: -f.roll * 0.6, cheer: this.stage === STAGE.FINALE && this.finT > 2 && this.finT < 8 }, 0);
    }
  }
  /** 讓騎士坐上鞍座；k 為躍上的進度 */
  #sit(D, k, from, yaw, dt, o, lean) {
    D.root.updateMatrixWorld(true); const R = this.rider, s = D.seat.getWorldPosition(V()), q = D.seat.getWorldQuaternion(new THREE.Quaternion()); if (lean) q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), lean)); if (!D.saddle.visible) s.add(V(0, -0.1, 0).applyQuaternion(q)); s.add(V(0, -0.94 * 1.02, 0).applyQuaternion(q));
    R.root.visible = true; R.root.scale.setScalar(1.02); R.root.position.copy(k < 1 ? from.clone().lerp(s, k).add(V(0, Math.sin(k * Math.PI) * 1.6, 0)) : s); R.root.quaternion.setFromAxisAngle(UP, yaw).slerp(q, k); R.update(dt, { ride: k > 0.6, air: k <= 0.6, ...o });
  }
  #camera(dt) {
    const c = this.camera, i = this.input, T = this.world.terrain, port = c.aspect < 1; let pos, look, fov = port ? 72 : 58, k = 9, roll = 0;
    if (this.state === 'title') {
      const a = 0.72 + Math.sin(this.titleT * 0.09) * 0.5, r = port ? 15 : 10.5; pos = this.d.pos.clone().add(V(Math.sin(a) * r, 2.5 + Math.sin(this.titleT * 0.13) * 0.5, Math.cos(a) * r)); const side = V(Math.cos(a), 0, -Math.sin(a)); look = this.d.pos.clone().add(V(0, port ? 3.6 : 2.5, 0)).addScaledVector(side, port ? 0 : -3.4); fov = port ? 60 : 44; k = 3;
    } else if (this.state === 'foot') {
      const p = this.p; this.camYaw -= i.look.x * 0.0052; this.camPitch = clamp(this.camPitch + i.look.y * 0.004, -0.35, 1.1);
      if (i.lookIdle > 1.6 && p.speed > 1) this.camYaw += wrapAngle(p.yaw - this.camYaw) * (1 - Math.exp(-0.9 * dt)) * (Math.abs(wrapAngle(p.yaw - this.camYaw)) > 2.4 ? 0.2 : 1);
      { const r = port ? 7.6 : 6.4, cp = Math.cos(this.camPitch); look = p.pos.clone().add(V(0, 1.75, 0)); pos = look.clone().add(V(-Math.sin(this.camYaw) * cp * r, Math.sin(this.camPitch) * r + 0.35, -Math.cos(this.camYaw) * cp * r)); look.add(V(-Math.cos(this.camYaw) * 0.55, 0.15, Math.sin(this.camYaw) * 0.55)); }
    } else if (this.state === 'tame') {
      const b = this.tame.b; this.camYaw += wrapAngle(b.yaw - this.camYaw) * (1 - Math.exp(-3.4 * dt)) - i.look.x * 0.004; look = b.pos.clone().add(V(0, 2.7, 0)); pos = look.clone().add(V(-Math.sin(this.camYaw) * (port ? 12 : 8.6), port ? 3.4 : 2.3, -Math.cos(this.camYaw) * (port ? 12 : 8.6))); k = 6;
    } else {
      const f = this.f, sp = smooth(25, 75, f.speed); this.orbY = damp((this.orbY || 0) - i.look.x * 0.006, 0, i.lookIdle > 1 ? 2 : 0, dt); this.orbP = damp(clamp((this.orbP || 0) + i.look.y * 0.005, -0.8, 1.2), 0, i.lookIdle > 1 ? 2 : 0, dt);
      this.fy = (this.fy ?? f.yaw) + wrapAngle(f.yaw - (this.fy ?? f.yaw)) * (1 - Math.exp(-4.2 * dt)); this.fp = damp(this.fp ?? 0, f.pitch, 3.2, dt); if (this.state === 'mount' && this.tt < 0.05) { this.fy = this.camYaw; }
      let ya = this.fy + this.orbY, pa = this.fp * 0.72 - this.orbP, r = (port ? 16 : 11) + sp * 3 + f.boost * 1.6;
      if (this.stage === STAGE.FINALE && this.finT < 13) { ya += smooth(0, 2, this.finT) * (1 - smooth(11, 13, this.finT)) * (1.6 + this.finT * 0.22); pa -= 0.05; r += 5; }
      const dir = V(Math.sin(ya) * Math.cos(pa), Math.sin(pa), Math.cos(ya) * Math.cos(pa)); pos = f.pos.clone().addScaledVector(dir, -r).add(V(0, 3.9, 0)); look = f.pos.clone().addScaledVector(dir, 11).add(V(0, 1.9, 0)); fov = lerp(port ? 74 : 62, port ? 88 : 84, sp) + f.boost * 4; k = 14; roll = f.roll * 0.2;
    }
    const gh = Math.max(T.heightAt(pos.x, pos.z), 0) + 0.7; if (pos.y < gh) pos.y = gh;
    if (this.cut) { this.camPos.copy(pos); this.camLook.copy(look); this.cut = false; }
    // 飛行時鏡頭跟著位移基準移動，避免高速下拉開距離
    const ground = this.state === 'foot' || this.state === 'title' || this.state === 'tame'; if (!ground && this.lastF) { const m = this.f.pos.clone().sub(this.lastF); if (m.length() < 12) { this.camPos.add(m); this.camLook.add(m); } } this.lastF = ground ? null : this.f.pos.clone();
    // 鏡頭被夥伴龍擋住時暫時隱去龍身
    if (this.state === 'foot') { const m = this.camPos.clone().lerp(this.p.pos, 0.35), q = this.d.pos.clone().add(V(0, 2, 0)); this.dragon.root.visible = (m.distanceTo(q) > 2.9 && this.camPos.distanceTo(q) > 3.6); } else this.dragon.root.visible = true;
    this.camPos.lerp(pos, 1 - Math.exp(-k * dt)); this.camLook.lerp(look, 1 - Math.exp(-k * 1.2 * dt)); if (this.state !== 'title') this.#unclip(this.state === 'fly' || this.state === 'land' || this.state === 'mount' ? this.f.pos.clone().add(V(0, 1.4, 0)) : this.focus.clone().add(V(0, 1.6, 0)), this.camPos); c.position.copy(this.camPos);
    const s = this.shake * 0.35 + (this.state === 'fly' ? this.f.boost * 0.05 : 0), t = U.uTime.value; c.position.add(V(Math.sin(t * 37) * s, Math.sin(t * 43 + 1) * s, Math.sin(t * 31 + 2) * s));
    c.up.set(0, 1, 0); c.lookAt(this.camLook); this.cr = damp(this.cr || 0, roll, 4, dt); c.rotateZ(-this.cr); this.fov = damp(this.fov, fov, 4, dt); c.fov = this.fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.speedFx = damp(this.speedFx, this.state === 'fly' ? smooth(38, 76, this.f.speed) + this.f.boost * 0.35 : 0, 5, dt);
  }
  /** 從主角往鏡頭逐步檢查，碰到地形、建築或岩柱就把鏡頭拉近 */
  #unclip(from, cam) {
    const T = this.world.terrain, B = this.world.build, d = cam.clone().sub(from), n = Math.max(6, Math.ceil(d.length() / 0.55)), q = V(); let ok = 0; const tree = this.state !== 'fly' && !this.world.inTree(from); for (let i = 1; i <= n; i++) { q.copy(from).addScaledVector(d, i / n); if (q.y < Math.max(T.heightAt(q.x, q.z), 0) + 0.35 || B.inside(q, 0.35) || (tree && this.world.inTree(q))) break; ok = i / n; }
    if (ok < 1) { cam.copy(from).addScaledVector(d, Math.max(0.16, ok - 0.03)); const gh = Math.max(T.heightAt(cam.x, cam.z), 0) + 0.4; if (cam.y < gh) cam.y = gh; }
  }
  #ambientFx(dt) {
    const c = this.camera.position;
    for (const b of this.world.build.beacons) if (b.lit && b.pos.distanceTo(c) < 520) for (let i = 0; i < 2; i++) this.fx.emit({ x: b.pos.x + (Math.random() - 0.5) * 2.4, y: b.pos.y - 0.6, z: b.pos.z + (Math.random() - 0.5) * 2.4, vx: (Math.random() - 0.5) * 1.5, vy: 5 + Math.random() * 5, vz: (Math.random() - 0.5) * 1.5, life: 1.0, size: 3.4, end: 0.3, r: 2.0, g: 0.72, b: 0.16, a: 0.5 });
    for (const u of this.world.build.updrafts) if (Math.hypot(u.x - c.x, u.z - c.z) < 330 && Math.random() < dt * 26) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * u.r; this.fx.emit({ x: u.x + Math.cos(a) * r, y: Math.random() * u.h * 0.75, z: u.z + Math.sin(a) * r, vx: -Math.sin(a) * 5, vy: 24, vz: Math.cos(a) * 5, life: 2.1, size: 0.9, end: 0.4, r: 0.65, g: 1.15, b: 1.1, a: 0.5 }); }
    if (this.state === 'fly' && this.f.boost > 0.4) { const h = this.dragon.fan.getWorldPosition(V()); this.fx.emit({ x: h.x, y: h.y, z: h.z, vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 2, vz: (Math.random() - 0.5) * 2, life: 0.8, size: 0.7, end: 0.05, r: 1.8, g: 1.0, b: 0.3, a: 0.7 }); }
  }
}

import * as THREE from 'three';
import { U } from '../core/shared.js';
import { damp, clamp } from '../core/noise.js';
import { makeWing, makeLamp, makeRam, makeSerpent } from '../actors/umbra.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), R = () => Math.random() - 0.5;
const KIND = {
  wing: { make: makeWing, hp: 62, dmg: 9, xp: 14, name: '蝕翼' }, lamp: { make: makeLamp, hp: 130, dmg: 10, xp: 26, name: '棘燈' }, ram: { make: makeRam, hp: 210, dmg: 20, xp: 36, name: '衝角' },
};
const PURPLE = { r: 1.5, g: 0.35, b: 1.3 };

/** 蝕影戰鬥：敵群、彈幕、護盾、頭目 */
export class Combat {
  constructor(game) {
    this.g = game; this.scene = game.scene; this.list = []; this.orbs = []; this.packs = {}; this.boss = null; this.safe = 0; this.hitT = 0; this.slow = 0;
    this.orbGeo = new THREE.IcosahedronGeometry(0.75, 1); this.orbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 0.6, 2.4) });
    this.shieldMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U, uHit: { value: 0 } },
      vertexShader: `varying vec3 vN,vV,vP; void main(){ vP=position; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uTime,uHit; varying vec3 vN,vV,vP; void main(){ float f=pow(1.0-abs(dot(normalize(vN),normalize(vV))),2.2); float n=texture2D(uNoise,vP.xy*0.05+vec2(vP.z*0.04,uTime*0.05)).r; float c=smoothstep(0.05,0.0,abs(n-0.5)); gl_FragColor=vec4(vec3(1.0,0.25,0.85)*(f*1.1+c*0.7+0.06+uHit*0.8),1.0); }` });
  }
  reset() { for (const e of this.list) e.v.g.removeFromParent(); for (const o of this.orbs) o.m.removeFromParent(); for (const k in this.packs) this.packs[k].shield?.removeFromParent(); this.boss?.v.g.removeFromParent(); this.list = []; this.orbs = []; this.packs = {}; this.boss = null; }
  get player() { return this.g.f; }
  get active() { return this.boss || this.list.some((e) => e.aggro); }

  // ---- 生成 ----
  spawn(kind, home, pack) {
    const K = KIND[kind], v = K.make(), lv = 1 + 0.16 * this.g.litCount; v.g.scale.setScalar(kind === 'wing' ? 1.05 : 1.2); this.scene.add(v.g);
    const e = { kind, v, K, name: K.name, home: home.clone(), pos: home.clone().add(V(R() * 60, R() * 16 + 8, R() * 60)), vel: V(), hp: K.hp * lv, max: K.hp * lv, r: v.r * 1.2, t: Math.random() * 3, a: Math.random() * 6.28, ice: 0, hit: 0, pack, aggro: false };
    v.g.position.copy(e.pos); this.list.push(e); return e;
  }
  /** 守護烽火的蝕影群；越晚攻略的島越強 */
  guard(id, pos, shieldAt) {
    const n = this.g.litCount, P = (this.packs[id] = { alive: 0, pos });
    const roster = ['wing', 'wing', 'wing', ...(n >= 1 ? ['lamp', 'wing'] : []), ...(n >= 2 ? ['ram'] : []), ...(n >= 3 ? ['lamp', 'wing'] : []), ...(n >= 4 ? ['ram', 'wing'] : [])];
    for (const k of roster) { this.spawn(k, pos.clone().add(V(0, 26, 0)), id); P.alive++; }
    if (shieldAt) { P.shield = new THREE.Mesh(new THREE.IcosahedronGeometry(8.5, 4), this.shieldMat); P.shield.position.copy(shieldAt); P.shield.renderOrder = 8; this.scene.add(P.shield); }
    return P;
  }
  shielded(id) { return !!this.packs[id]?.shield; }
  despawn(id) { this.list = this.list.filter((e) => { if (e.pack !== id) return true; e.v.g.removeFromParent(); return false; }); this.packs[id]?.shield?.removeFromParent(); delete this.packs[id]; }

  startBoss() {
    const v = makeSerpent(); this.scene.add(v.g); const p = V(0, -40, -330);
    this.boss = { v, name: '噬光長蛇', head: p.clone(), dir: V(0, 0.8, 0.6).normalize(), speed: 34, trail: [], t: 0, mode: 'rise', mt: 0, nodes: v.nodes.map((m) => ({ m, hp: 190, max: 190, dead: false, hit: 0, pos: V() })), hp: 1700, max: 1700, ice: 0, hit: 0 };
    for (let i = 0; i < 500; i++) this.boss.trail.push(p.clone().addScaledVector(this.boss.dir, -i * 1.2));
  }
  /** 可被鎖定的目標清單 */
  targets() {
    const out = this.list.filter((e) => e.hp > 0).map((e) => ({ pos: e.pos, vel: e.vel, r: e.r, e })), B = this.boss;
    if (B && B.mode !== 'die') { const live = B.nodes.filter((n) => !n.dead); if (live.length) for (const n of live) out.push({ pos: n.pos, vel: V(), r: 5.2, node: n }); else out.push({ pos: B.head, vel: B.dir.clone().multiplyScalar(B.speed), r: 9, boss: B }); }
    return out;
  }
  best(o, dir, max = 270, cone = 0.8) { let b = null, s = -1; for (const t of this.targets()) { const d = t.pos.clone().sub(o), l = d.length(), c = d.dot(dir) / (l || 1); if (l < max && c > cone) { const v = c - l / max * 0.25; if (v > s) { s = v; b = t; } } } return b; }

  // ---- 傷害 ----
  hurt(t, dmg, fx = {}) {
    const G = this.g, crit = Math.random() < 0.14; if (crit) dmg *= 1.7; dmg = Math.round(dmg); G.hud.damage(t.pos, dmg, crit); G.audio.hit(crit); G.charge(dmg * 0.0019);
    if (t.e) { const e = t.e; e.hp -= dmg; e.hit = 1; e.aggro = true; if (fx.ice) e.ice = fx.ice; if (e.hp <= 0) this.#kill(e); }
    else if (t.node && !t.node.dead) { const n = t.node; n.hp -= dmg; n.hit = 1; this.boss.hit = 0.4; if (fx.ice) this.boss.ice = fx.ice * 0.5; if (n.hp <= 0) { n.dead = true; n.m.visible = false; G.fx.burst(n.pos, 90, { speed: 20, life: 1.4, size: 2, end: 0.1, ...PURPLE, drag: 1.4 }); G.audio.boom(); G.shake = 0.6; const left = this.boss.nodes.filter((x) => !x.dead).length; G.hud.toast(left ? `蝕核碎裂，還有 ${left} 顆` : '甲殼崩解', left ? '' : '攻擊牠的頭部！', 2600); if (!left) { this.boss.speed = 46; G.audio.roar(); } } }
    else if (t.boss && t.boss.mode !== 'die') { const B = t.boss; B.hp -= dmg; B.hit = 1; if (fx.ice) B.ice = fx.ice * 0.5; if (B.hp <= 0) { B.mode = 'die'; B.mt = 0; G.audio.roar(); for (const o of this.orbs) o.t = 99; } }
  }
  #kill(e) {
    const G = this.g; G.fx.burst(e.pos, 60, { speed: 15, life: 1.1, size: 1.7, end: 0.1, ...PURPLE, drag: 1.6 }); G.fx.burst(e.pos, 26, { speed: 8, life: 1.7, size: 3, end: 5, r: 0.12, g: 0.06, b: 0.16, a: 0.45, add: 0, drag: 1.8 }); G.audio.boom(); G.shake = Math.max(G.shake, 0.3);
    e.v.g.removeFromParent(); e.v.m.dispose(); this.list.splice(this.list.indexOf(e), 1); G.gainXp(e.K.xp, e.pos); G.heal(6); const P = this.packs[e.pack]; if (P && --P.alive <= 0) { if (P.shield) { P.shield.removeFromParent(); P.shield = null; } G.packCleared(e.pack, P); }
  }
  fire(from, vel, dmg) { const m = new THREE.Mesh(this.orbGeo, this.orbMat); m.position.copy(from); this.scene.add(m); this.orbs.push({ m, v: vel, t: 0, dmg }); }
  damagePlayer(d, from) {
    const G = this.g, f = this.player; if (G.state !== 'fly' || f.spin || this.hitT > 0) return false; this.hitT = 0.7; this.safe = 0; f.hp -= d; G.shake = 0.7; G.hurtFx = 1; G.audio.hurt();
    if (from) f.lift += f.pos.y > from.y ? 5 : -3; if (f.hp <= 0) G.defeated(); return true;
  }

  update(dt) {
    const G = this.g, f = this.player, fly = G.state === 'fly', t = U.uTime.value, pv = G.dir().multiplyScalar(f.speed); this.hitT = Math.max(0, this.hitT - dt); this.safe += dt; this.shieldMat.uniforms.uHit.value = damp(this.shieldMat.uniforms.uHit.value, 0, 5, dt);
    if (this.safe > 5) f.hp = Math.min(G.maxHp, f.hp + G.maxHp * 0.07 * dt);
    for (const e of this.list) {
      e.t += dt; e.hit = damp(e.hit, 0, 9, dt); e.ice = Math.max(0, e.ice - dt); const u = e.v.m.userData.u; u.uHit.value = e.hit; u.uIce.value = damp(u.uIce.value, e.ice > 0 ? 1 : 0, 8, dt);
      const to = f.pos.clone().sub(e.pos), d = to.length(), hd = f.pos.distanceTo(e.home); if (fly && d < 210) e.aggro = true; if (!fly || hd > 340) e.aggro = false; if (e.ice > 0) { e.vel.multiplyScalar(Math.exp(-4 * dt)); e.pos.addScaledVector(e.vel, dt); e.v.g.position.copy(e.pos); continue; }
      let want = V(), max = 14, face = null;
      if (!e.aggro) { e.a += dt * 0.35; want = e.home.clone().add(V(Math.cos(e.a) * 30, Math.sin(e.a * 2.3) * 7, Math.sin(e.a) * 30)).sub(e.pos); }
      else if (e.kind === 'wing') { e.a += dt * 0.55; const q = f.pos.clone().addScaledVector(pv, 1.2).add(V(Math.cos(e.a) * 34, 7 + Math.sin(e.a * 1.7) * 12, Math.sin(e.a) * 34)); want = q.sub(e.pos); max = 37; if (d < 95) face = to; if (e.t > 2.7 && d < 120) { e.t = Math.random() * 0.6; const lead = to.clone().addScaledVector(pv, d / 62).normalize(); this.fire(e.pos.clone().addScaledVector(lead, 2.5), lead.multiplyScalar(62), e.K.dmg); G.audio.shot(); } }
      else if (e.kind === 'lamp') { want = e.home.clone().add(V(Math.cos(t * 0.3 + e.a) * 30, 10 + Math.sin(t * 0.7 + e.a) * 8, Math.sin(t * 0.3 + e.a) * 30)).sub(e.pos); max = 9; e.charge = e.t > 3.2 ? (e.t - 3.2) / 0.9 : 0; if (e.t > 4.1 && d < 170) { e.t = 0; const fw = to.normalize(), sd = V(0, 1, 0).cross(fw).normalize(), up = fw.clone().cross(sd); for (let i = 0; i < 9; i++) { const a = (i / 8) * 6.283, k = i === 8 ? 0 : 0.2; this.fire(e.pos.clone(), fw.clone().addScaledVector(sd, Math.cos(a) * k).addScaledVector(up, Math.sin(a) * k).addScaledVector(pv, 0.008).normalize().multiplyScalar(48), e.K.dmg); } G.audio.shot(); } }
      else { // 衝角：跟隨 → 蓄力 → 衝撞
        if (e.dash) { e.dash -= dt; e.pos.addScaledVector(e.dv, dt); face = e.dv; e.vel.copy(e.dv); if (e.pos.distanceTo(f.pos) < 6) { if (this.damagePlayer(e.K.dmg, e.pos)) e.dash = 0; } if (e.dash <= 0) { e.dash = 0; e.t = 0; e.vel.multiplyScalar(0.2); } }
        else { face = to; e.charge = clamp((e.t - 3) / 1.1); want = e.charge > 0 ? V() : f.pos.clone().addScaledVector(pv, 1.3).add(V(Math.cos(e.a) * 55, 14, Math.sin(e.a) * 55)).sub(e.pos); max = 34; if (e.t > 4.1 && d < 150) { e.dash = 1.5; e.charge = 0; e.dv = to.clone().addScaledVector(pv, d / 95).normalize().multiplyScalar(92); G.audio.whoosh(0.35, 200, 900, 0.8); } }
      }
      if (!e.dash) { const l = want.length(); if (l > 0.01) want.multiplyScalar(Math.min(max, l * 1.3) / l); e.vel.lerp(want, 1 - Math.exp(-2.2 * dt)); e.pos.addScaledVector(e.vel, dt); }
      for (const o of this.list) if (o !== e) { const q = e.pos.clone().sub(o.pos), l = q.length(); if (l < 7 && l > 0.01) e.pos.addScaledVector(q, ((7 - l) / l) * dt * 2); }
      const gh = Math.max(G.world.terrain.heightAt(e.pos.x, e.pos.z), 0) + 5; if (e.pos.y < gh) e.pos.y = damp(e.pos.y, gh, 6, dt);
      e.v.g.position.copy(e.pos); const fd = face || (e.vel.lengthSq() > 4 ? e.vel : to); if (e.kind !== 'lamp') { const ty = Math.atan2(fd.x, fd.z), dy = Math.atan2(Math.sin(ty - e.v.g.rotation.y), Math.cos(ty - e.v.g.rotation.y)); e.v.g.rotation.order = 'YXZ'; e.v.g.rotation.y += dy * (1 - Math.exp(-6 * dt)); e.bank = clamp(-dy, -0.8, 0.8); e.v.g.rotation.x = damp(e.v.g.rotation.x, -Math.atan2(fd.y, Math.hypot(fd.x, fd.z)), 6, dt); } else e.v.g.rotation.y += dt * 0.5;
      e.v.tick(t + e.a, e); if (Math.random() < dt * 14 && d < 260) G.fx.emit({ x: e.pos.x + R() * 2, y: e.pos.y + R() * 2, z: e.pos.z + R() * 2, vy: 1, life: 1.1, size: 1.4, end: 3, r: 0.13, g: 0.05, b: 0.17, a: 0.45, add: 0 });
    }
    if (this.boss) this.#boss(dt, t, pv);
    this.orbs = this.orbs.filter((o) => {
      o.t += dt; o.m.position.addScaledVector(o.v, dt); o.m.rotation.x += dt * 5; const d = fly ? o.m.position.distanceTo(f.pos) : 99; if (Math.random() < 0.5) G.fx.emit({ x: o.m.position.x, y: o.m.position.y, z: o.m.position.z, life: 0.4, size: 1.5, end: 0.2, ...PURPLE, a: 0.5 });
      const dead = o.t > 5 || o.m.position.y < 0 || (d < 2.9 && this.damagePlayer(o.dmg, o.m.position)); if (dead) { if (o.t < 5) G.fx.burst(o.m.position, 12, { speed: 6, life: 0.5, size: 0.9, end: 0.1, ...PURPLE }); o.m.removeFromParent(); } return !dead;
    });
  }

  #boss(dt, t, pv) {
    const B = this.boss, G = this.g, f = this.player, v = B.v, u = v.m.userData.u, fly = G.state === 'fly'; B.t += dt; B.mt += dt; B.hit = damp(B.hit, 0, 8, dt); B.ice = Math.max(0, B.ice - dt); u.uHit.value = B.hit * 0.5; u.uIce.value = damp(u.uIce.value, B.ice > 0 ? 0.8 : 0, 6, dt);
    if (B.mode === 'die') {
      B.head.y -= dt * (4 + B.mt * 6); if (Math.random() < dt * 16) { const s = v.segs[Math.floor(Math.random() * v.segs.length)].s.position; G.fx.burst(s, 40, { speed: 18, life: 1.2, size: 3, end: 0.1, r: 2.2, g: 0.8, b: 1.4, drag: 1.4 }); G.audio.boom(); G.shake = 0.5; }
      v.segs.forEach((s, i) => { s.s.position.y -= dt * (3 + B.mt * 7) * (0.6 + (i % 5) * 0.2); s.s.rotation.z += dt * ((i % 3) - 1); s.s.scale.setScalar(s.r * Math.max(0.01, 1 - B.mt / 5.2)); }); v.head.position.copy(B.head); v.head.rotation.z += dt * 0.7; v.head.scale.setScalar(Math.max(0.01, 1 - B.mt / 5.2)); if (B.mt > 5) { v.g.removeFromParent(); this.boss = null; G.bossDown(); } return;
    }
    const rage = B.nodes.every((n) => n.dead), c = fly ? f.pos : V(0, 90, 0); let goal, sp = B.speed;
    if (B.mode === 'rise') { goal = V(0, 150, -160); sp = 60; if (B.mt > 4) { B.mode = 'circle'; B.mt = 0; } }
    else if (B.mode === 'circle') { const a = B.t * (rage ? 0.42 : 0.3), Rr = rage ? 78 : 92; goal = c.clone().addScaledVector(pv, 1.6).add(V(Math.cos(a) * Rr, 12 + Math.sin(B.t * 0.7) * 30, Math.sin(a) * Rr)); goal.y = clamp(goal.y, 45, 260); if (B.mt > (rage ? 6 : 9)) { B.mode = Math.random() < 0.5 ? 'charge' : 'volley'; B.mt = 0; G.audio.roar(); } }
    else if (B.mode === 'charge') { goal = c.clone().addScaledVector(pv, 0.7); sp = 74; if (fly && B.head.distanceTo(f.pos) < 10) { this.damagePlayer(24, B.head); B.mode = 'circle'; B.mt = 0; } if (B.mt > 4.5) { B.mode = 'circle'; B.mt = 0; } }
    else { goal = c.clone().addScaledVector(pv, 1.4).add(V(Math.cos(B.t * 0.3) * 80, 24, Math.sin(B.t * 0.3) * 80)); B.sh = (B.sh || 0) - dt; if (B.sh <= 0 && fly) { B.sh = rage ? 0.3 : 0.45; const from = v.maw.getWorldPosition(V()), d = f.pos.distanceTo(from), l = f.pos.clone().sub(from).addScaledVector(pv, d / 66).normalize(); for (const k of [-0.13, 0, 0.13]) this.fire(from.clone(), l.clone().applyAxisAngle(V(0, 1, 0), k + R() * 0.05).multiplyScalar(66), 10); G.audio.shot(); } if (B.mt > 3.6) { B.mode = 'circle'; B.mt = 0; } }
    if (B.ice > 0) sp *= 0.35; const want = goal.sub(B.head).normalize(); B.dir.lerp(want, 1 - Math.exp(-(B.mode === 'charge' ? 2.2 : 1.35) * dt)).normalize(); const step = sp * dt; B.head.addScaledVector(B.dir, step);
    const gh = Math.max(0, G.world.terrain.heightAt(B.head.x, B.head.z)) + 12; if (B.head.y < gh && B.mode !== 'rise') B.head.y = damp(B.head.y, gh, 4, dt);
    if (B.head.distanceTo(B.trail[0]) > 1.2) { B.trail.unshift(B.head.clone()); B.trail.length = Math.min(B.trail.length, 500); }
    v.head.position.copy(B.head); v.head.lookAt(B.head.clone().add(B.dir)); v.jaw.rotation.x = damp(v.jaw.rotation.x, B.mode === 'circle' ? 0.12 : 0.6, 5, dt);
    let acc = 0; v.segs.forEach((s, i) => { acc += i ? (v.segs[i - 1].r + s.r) * 0.56 : 6; const k = acc / 1.2, a = Math.min(Math.floor(k), B.trail.length - 2), p = B.trail[a].clone().lerp(B.trail[a + 1], k - a), nx = B.trail[Math.max(0, a - 3)]; p.y += Math.sin(t * 1.6 - i * 0.4) * 1.1; s.s.position.copy(p); s.s.lookAt(nx); if (fly && i % 2 === 0 && p.distanceTo(f.pos) < s.r + 2.6) this.damagePlayer(10, p); });
    B.nodes.forEach((n) => { n.hit = damp(n.hit, 0, 8, dt); n.m.getWorldPosition(n.pos); n.m.scale.setScalar(1 + Math.sin(t * 5) * 0.1 + n.hit * 0.5); n.m.rotation.y += dt * 2; });
  }
  bossBar() { const B = this.boss; if (!B || B.mode === 'die') return null; const live = B.nodes.reduce((s, n) => s + Math.max(0, n.hp), 0); return { name: B.name, k: live > 0 ? live / 1140 : Math.max(0, B.hp / B.max), phase: live > 0 ? '蝕核' : '本體' }; }
}

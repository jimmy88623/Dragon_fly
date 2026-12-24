import * as THREE from 'three';
import { U } from '../core/shared.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** 各龍種的絕招（依 species.cast 分六類）：傷害邏輯 + 衝擊波、閃電、光柱等視覺 */
export class Specials {
  constructor(game) { this.g = game; this.live = []; this.sphere = new THREE.IcosahedronGeometry(1, 5); this.tube = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); }
  reset() { for (const o of this.live) o.m.removeFromParent(); this.live = []; }
  #mat(c) {
    return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U, uC: { value: new THREE.Color(...c) }, uA: { value: 1 } }, vertexShader: `varying vec3 vN,vV,vP; void main(){ vP=position; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uTime,uA; uniform vec3 uC; varying vec3 vN,vV,vP; void main(){ float f=pow(1.0-abs(dot(normalize(vN),normalize(vV))),2.6); float n=texture2D(uNoise,vP.xy*0.6+vP.z*0.3+uTime*0.1).r; gl_FragColor=vec4(uC*(f*0.42+smoothstep(0.5,0.56,n)*smoothstep(0.62,0.56,n)*0.3)*uA,1.0); }` });
  }
  wave(pos, R, c, dur = 0.9, delay = 0) { const m = new THREE.Mesh(this.sphere, this.#mat(c)); m.position.copy(pos); m.scale.setScalar(0.01); m.renderOrder = 9; this.g.scene.add(m); this.live.push({ m, t: -delay, dur, R, kind: 'wave' }); }
  bolt(a, b, c, w = 0.35) { const pts = [a.clone()], n = 9, L = a.distanceTo(b); for (let i = 1; i < n; i++) pts.push(a.clone().lerp(b, i / n).add(V((Math.random() - 0.5) * L * 0.13, (Math.random() - 0.5) * L * 0.13, (Math.random() - 0.5) * L * 0.13))); pts.push(b.clone()); const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); for (let i = 0; i < n; i++) { const s = new THREE.Mesh(this.tube, mat), d = pts[i + 1].clone().sub(pts[i]), l = d.length(); s.position.copy(pts[i]).addScaledVector(d, 0.5); s.quaternion.setFromUnitVectors(V(0, 1, 0), d.divideScalar(l)); s.scale.set(w, l, w); g.add(s); } this.g.scene.add(g); this.live.push({ m: g, mat, t: 0, dur: 0.45, kind: 'bolt' }); }
  cast(sp) {
    const G = this.g, C = G.combat, o = G.f.pos.clone(), c = sp.shot, col = c.map((x) => x * 1.4), k = 1 + 0.08 * (G.me.lv - 1), T = C.targets().map((t) => ({ t, d: t.pos.distanceTo(o) })).sort((a, b) => a.d - b.d), id = sp.cast, hit = (t, d, fx) => C.hurt(t, d * k, fx), burst = (p, n = 40, s = 14) => G.fx.burst(p, n, { speed: s, life: 1, size: 1.1, end: 0.1, r: c[0], g: c[1], b: c[2], a: 0.8, drag: 1.7 });
    G.audio.special(); G.shake = 0.9; G.flash = 0.1; C.hitT = 1; G.hud.toast(sp.special, '', 1300); for (const b of C.orbs) if (b.m.position.distanceTo(o) < 130) b.t = 99;
    if (id === 'nova') { this.wave(o, 125, col); this.wave(o, 90, col, 1.1, 0.12); burst(o, 170, 55); for (const { t, d } of T) if (d < 125) { hit(t, 72); burst(t.pos); } }
    else if (id === 'heal') { this.wave(o, 115, col, 1.3); this.wave(o, 40, [0.8, 2.4, 0.8], 1.5, 0.2); burst(o, 130, 30); G.heal(G.maxHp * 0.5); for (const { t, d } of T) if (d < 115) { hit(t, 50); this.bolt(o, t.pos, col, 0.22); burst(t.pos, 26); } }
    else if (id === 'chain') { let from = o; T.filter((x) => x.d < 240).slice(0, 6).forEach(({ t }) => { this.bolt(from, t.pos, col.map((v) => v * 1.6)); this.bolt(from, t.pos, col, 0.16); hit(t, 98); burst(t.pos, 40, 20); from = t.pos; }); this.wave(o, 45, col, 0.6); }
    else if (id === 'freeze') { this.wave(o, 140, col, 1.2); this.wave(o, 140, [0.6, 1.2, 1.6], 1.6, 0.15); burst(o, 170, 60); for (const { t, d } of T) if (d < 140) { hit(t, 44, { ice: 5 }); burst(t.pos, 30, 9); } }
    else if (id === 'meteor') { const m = (T.find((x) => x.d < 270)?.t.pos ?? o.clone().addScaledVector(G.dir(), 90)).clone(); this.bolt(m.clone().add(V(35, 190, -25)), m, [5, 2, 0.6], 2.6); this.wave(m, 62, col, 1); burst(m, 200, 42); G.shake = 1.6; for (const { t } of T) { const d = t.pos.distanceTo(m); if (d < 62) hit(t, d < 14 ? 210 : 85); } }
    else { this.wave(o, 260, col, 1.5); for (const { t, d } of T) if (d < 270) { this.bolt(t.pos.clone().add(V(0, 170, 0)), t.pos, [5, 4, 2], 1.5); hit(t, 118); burst(t.pos, 50, 20); } burst(o, 160, 60); }
  }
  update(dt) { this.live = this.live.filter((o) => { o.t += dt; const k = Math.max(0, o.t) / o.dur; if (o.kind === 'wave') { o.m.scale.setScalar(Math.max(0.01, o.R * (1 - Math.pow(1 - Math.min(1, k), 3)))); o.m.material.uniforms.uA.value = o.t < 0 ? 0 : 1 - k; } else o.mat.opacity = (1 - k) * (0.6 + Math.random() * 0.4); if (k < 1) return true; o.m.removeFromParent(); (o.mat ?? o.m.material).dispose(); return false; }); }
}

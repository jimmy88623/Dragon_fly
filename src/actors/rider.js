import * as THREE from 'three';
import { SkinBuilder, Poser } from './skin.js';
import { damp, smooth, lerp, clamp } from '../core/noise.js';

const C = (h) => new THREE.Color(h);
const M = (p, r = [0, 0, 0], s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));

/** 主角「凜」：守風人學徒 — 赭黃外套、靛藍短髮、朱紅長圍巾、護目鏡 */
export class RiderModel {
  constructor(look = {}) {
    const pal = { coat: 0xc98324, coatD: 0x8c5316, pants: 0x2e3a4c, hair: 0x1d2a4a, scarf: 0xc3352b, goggles: true, ...look };
    this.root = new THREE.Group();
    this.t = 0; this.walk = 0; this.ride = 0; this.blink = 2;
    const s = new SkinBuilder();
    s.bone('hips', [0, 0.86, 0]); s.bone('spine', [0, 1.0, 0], 'hips'); s.bone('chest', [0, 1.16, 0], 'spine'); s.bone('neck', [0, 1.34, 0], 'chest'); s.bone('head', [0, 1.4, 0], 'neck');
    for (const [S, x] of [['L', 1], ['R', -1]]) {
      s.bone('au' + S, [0.17 * x, 1.28, 0], 'chest'); s.bone('al' + S, [0.25 * x, 1.04, 0], 'au' + S); s.bone('hd' + S, [0.29 * x, 0.82, 0.01], 'al' + S);
      s.bone('lu' + S, [0.09 * x, 0.84, 0], 'hips'); s.bone('ll' + S, [0.1 * x, 0.46, 0.01], 'lu' + S); s.bone('ft' + S, [0.1 * x, 0.1, -0.01], 'll' + S);
    }
    let p = 'chest';
    for (let i = 0; i < 6; i++) { s.bone('sc' + i, [0.05, 1.33 - i * 0.02, -0.12 - i * 0.17], p); p = 'sc' + i; }
    this.b = s.map;
    const coat = C(pal.coat), coatD = C(pal.coatD), pants = C(pal.pants), boot = C(0x4b2c1b), skinC = C(0xf0bd94), hair = C(pal.hair), red = C(pal.scarf), white = C(0xf3ead6), tmp = new THREE.Color();
    // 褲、靴
    for (const [S, x] of [['L', 1], ['R', -1]]) {
      s.loft([{ p: [0.09 * x, 0.88, 0], rx: 0.1, ry: 0.11, w: { hips: 0.6, ['lu' + S]: 0.4 } }, { p: [0.1 * x, 0.68, 0.005], rx: 0.092, w: { ['lu' + S]: 1 } }, { p: [0.1 * x, 0.46, 0.012], rx: 0.07, w: { ['lu' + S]: 0.5, ['ll' + S]: 0.5 } }, { p: [0.1 * x, 0.34, 0], rx: 0.066, w: { ['ll' + S]: 1 } }], { radial: 12, color: () => pants });
      s.loft([{ p: [0.1 * x, 0.38, 0], rx: 0.086, w: { ['ll' + S]: 1 } }, { p: [0.1 * x, 0.34, 0], rx: 0.084, w: { ['ll' + S]: 1 } }, { p: [0.1 * x, 0.14, -0.01], rx: 0.064, w: { ['ll' + S]: 0.6, ['ft' + S]: 0.4 } }, { p: [0.1 * x, 0.06, 0.03], rx: 0.07, ry: 0.075, w: { ['ft' + S]: 1 } }, { p: [0.1 * x, 0.045, 0.15], rx: 0.062, ry: 0.045, w: { ['ft' + S]: 1 } }], { radial: 12, color: (a, t) => (t < 0.18 ? white : boot) });
      // 袖、手套
      s.loft([{ p: [0.09 * x, 1.31, 0], rx: 0.07, w: { chest: 1 } }, { p: [0.18 * x, 1.27, 0], rx: 0.08, w: { chest: 0.4, ['au' + S]: 0.6 } }, { p: [0.25 * x, 1.05, 0], rx: 0.062, w: { ['au' + S]: 0.5, ['al' + S]: 0.5 } }, { p: [0.28 * x, 0.92, 0.005], rx: 0.066, w: { ['al' + S]: 1 } }], { radial: 12, color: (a, t) => (t > 0.92 ? white : coat), ref: [0, 0, 1] });
      s.loft([{ p: [0.275 * x, 0.95, 0.005], rx: 0.052, w: { ['al' + S]: 1 } }, { p: [0.29 * x, 0.84, 0.01], rx: 0.042, w: { ['al' + S]: 0.5, ['hd' + S]: 0.5 } }, { p: [0.295 * x, 0.77, 0.02], rx: 0.045, ry: 0.032, w: { ['hd' + S]: 1 } }, { p: [0.295 * x, 0.71, 0.025], rx: 0.03, ry: 0.022, w: { ['hd' + S]: 1 } }], { radial: 10, color: () => boot, ref: [0, 0, 1] });
    }
    // 外套（下擺外張）
    s.loft([{ p: [0, 0.66, 0], rx: 0.25, ry: 0.235, w: { hips: 0.6, luL: 0.2, luR: 0.2 } }, { p: [0, 0.8, 0], rx: 0.19, ry: 0.16, w: { hips: 1 } }, { p: [0, 0.94, 0], rx: 0.148, ry: 0.115, w: { hips: 0.5, spine: 0.5 } }, { p: [0, 1.1, 0], rx: 0.17, ry: 0.128, w: { spine: 0.4, chest: 0.6 } }, { p: [0, 1.25, 0], rx: 0.182, ry: 0.122, w: { chest: 1 } }, { p: [0, 1.34, 0], rx: 0.085, ry: 0.08, w: { chest: 0.7, neck: 0.3 } }],
      { radial: 24, sub: 4, cap: false, color: (a, t) => (t < 0.05 ? white : Math.abs(Math.sin(a) + 1) < 0.018 ? coatD : t > 0.36 && t < 0.44 ? boot : tmp.copy(coatD).lerp(coat, smooth(0, 0.5, t))) });
    s.add(new THREE.TorusGeometry(0.03, 0.009, 6, 14), 'spine', C(0xf0c050), M([0, 0.955, 0.13]));
    s.loft([{ p: [-0.15, 1.27, 0.07], rx: 0.02, ry: 0.012, w: { chest: 1 } }, { p: [0, 1.12, 0.142], rx: 0.022, ry: 0.012, w: { chest: 0.7, spine: 0.3 } }, { p: [0.14, 0.95, 0.07], rx: 0.02, ry: 0.012, w: { spine: 0.5, hips: 0.5 } }], { radial: 6, color: () => boot, ref: [0, 1, 0] });
    s.add(new THREE.BoxGeometry(0.07, 0.13, 0.14), 'hips', C(0x6e4124), M([0.2, 0.84, 0.0], [0, 0, 0.1]));
    // 頭：較大的風格化比例
    s.loft([{ p: [0, 1.3, 0], rx: 0.05, w: { neck: 1 } }, { p: [0, 1.42, 0.01], rx: 0.05, w: { head: 1 } }], { radial: 10, color: () => skinC });
    s.add(new THREE.SphereGeometry(0.158, 28, 22), 'head', (v) => { const q = Math.max(0, 1 - Math.hypot(Math.abs(v.x) - 0.085, v.y - 1.505, (v.z - 0.13) * 1.5) / 0.045); return tmp.copy(skinC).lerp(C(0xe58a6a), q * 0.55); }, M([0, 1.545, 0.01], [0, 0, 0], [0.96, 1.04, 0.96]));
    s.add(new THREE.SphereGeometry(0.018, 10, 8), 'head', C(0xe9ab82), M([0, 1.52, 0.163], [0, 0, 0], [0.8, 0.8, 1]));
    for (const x of [1, -1]) {
      s.add(new THREE.SphereGeometry(0.03, 14, 12), 'head', C(0xffffff), M([0.058 * x, 1.55, 0.138], [0, 0.35 * x, 0], [0.85, 1.25, 0.5]));
      s.add(new THREE.SphereGeometry(0.021, 12, 10), 'head', C(0x3b6b66), M([0.057 * x, 1.547, 0.149], [0, 0.3 * x, 0], [0.85, 1.25, 0.45]));
      s.add(new THREE.SphereGeometry(0.012, 10, 8), 'head', C(0x090b10), M([0.056 * x, 1.547, 0.1555], [0, 0.3 * x, 0], [0.9, 1.4, 0.5]));
      s.add(new THREE.SphereGeometry(0.005, 6, 6), 'head', C(0xffffff), M([0.051 * x + 0.004, 1.558, 0.161]));
      s.add(new THREE.CapsuleGeometry(0.006, 0.045, 3, 6), 'head', hair, M([0.06 * x, 1.602, 0.15], [0, 0, Math.PI / 2 + 0.12 * x]));
    }
    s.add(new THREE.TorusGeometry(0.026, 0.0045, 5, 10, 2.2), 'head', C(0x9a4636), M([0, 1.492, 0.149], [0.15, 0, Math.PI + 0.47]));
    // 頭髮：髮帽 + 髮束
    s.add(new THREE.SphereGeometry(0.172, 26, 16, 0, Math.PI * 2, 0, 1.72), 'head', hair, M([0, 1.562, -0.018], [-0.5, 0, 0]));
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2, front = Math.cos(a) > 0.55, l = front ? 0.12 : 0.19;
      s.add(new THREE.ConeGeometry(0.052, l, 6), 'head', tmp.copy(hair).multiplyScalar(0.85 + (i % 3) * 0.22).clone(), M([Math.sin(a) * 0.142, front ? 1.63 : 1.5, Math.cos(a) * 0.142 - 0.012], [Math.PI - Math.cos(a) * (front ? 0.55 : -0.12), 0, Math.sin(a) * (front ? 0.2 : -0.14)], [1, 1, 0.7]));
    }
    s.add(new THREE.ConeGeometry(0.03, 0.12, 6), 'head', hair, M([0.03, 1.755, -0.05], [-0.7, 0, -0.3]));
    // 護目鏡（推在額頭）
    if (pal.goggles) s.add(new THREE.TorusGeometry(0.168, 0.013, 6, 30), 'head', boot, M([0, 1.64, -0.012], [Math.PI / 2 - 0.25, 0, 0]));
    else s.add(new THREE.LatheGeometry([[0.3, -0.02], [0.17, 0.02], [0.15, 0.11], [0.0, 0.15]].map((p) => new THREE.Vector2(...p)), 18), 'head', C(0xd8b25a), M([0, 1.66, -0.02], [-0.12, 0, 0]));
    if (pal.goggles) for (const x of [1, -1]) { s.add(new THREE.TorusGeometry(0.036, 0.012, 8, 18), 'head', C(0xd9a441), M([0.046 * x, 1.678, 0.143], [-0.45, 0.25 * x, 0])); s.add(new THREE.SphereGeometry(0.034, 12, 8), 'head', C(0x6fd6e6), M([0.046 * x, 1.677, 0.14], [-0.45, 0.25 * x, 0], [1, 1, 0.35])); }
    // 圍巾
    s.add(new THREE.TorusGeometry(0.082, 0.043, 10, 22), 'neck', red, M([0, 1.355, 0.005], [Math.PI / 2 + 0.12, 0, 0], [1.05, 1, 1.05]));
    const sc = [];
    for (let i = 0; i < 6; i++) sc.push({ p: [0.05, 1.33 - i * 0.02, -0.1 - i * 0.17], rx: 0.05 + i * 0.008, ry: 0.012, w: { ['sc' + i]: 1 } });
    sc.push({ p: [0.05, 1.2, -1.1], rx: 0.1, ry: 0.01, w: { sc5: 1 } });
    s.loft(sc, { radial: 8, color: (a, t) => (t > 0.88 && t < 0.94 ? white : red) });

    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide });
    this.mesh = new THREE.SkinnedMesh(s.geometry(), mat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.add(s.map.hips);
    this.root.add(this.mesh);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(s.bones), this.mesh.matrixWorld);
    this.pose = new Poser(this.b);
  }

  /** a: { speed, air, ride, wind, turn, reach, play, boost, cheer } */
  update(dt, a) {
    this.t += dt;
    const P = this.pose, t = this.t, sp = a.speed ?? 0, br = Math.sin(t * 2) * 0.02;
    P.clear();
    let hipY = 0.86;
    if (a.ride) {
      const lean = 0.32 + clamp((a.wind - 18) / 45) * 0.5;
      hipY = 0.86;
      P.set('hips', lean * 0.45); P.set('spine', lean * 0.4 + br, 0, -a.turn * 0.18); P.set('chest', lean * 0.3 + br, -a.turn * 0.2, -a.turn * 0.12);
      P.set('neck', -lean * 0.4); P.set('head', -lean * 0.55, a.turn * 0.4, 0);
      for (const [S, x] of [['L', 1], ['R', -1]]) {
        P.set('lu' + S, -1.05 - lean * 0.45, 0, 0.92 * x); P.set('ll' + S, 1.42, 0, -0.5 * x); P.set('ft' + S, 0.15, 0, 0);
        P.set('au' + S, -0.95 - lean * 0.35 + (a.cheer ? -1.7 : 0), 0, (a.cheer ? 0.5 : -0.1) * x); P.set('al' + S, a.cheer ? -0.3 : -0.55, 0, -0.18 * x); P.set('hd' + S, 0.25);
      }
    } else if (a.air) {
      P.set('spine', 0.1); P.set('luL', -0.75); P.set('llL', 0.95); P.set('luR', 0.1); P.set('llR', 0.55);
      P.set('auL', -0.5, 0, 0.9); P.set('auR', -0.3, 0, -0.9); P.set('alL', -0.5); P.set('alR', -0.5);
    } else {
      const run = smooth(3.5, 7.5, sp), w = clamp(sp / 2.2);
      this.walk += dt * (sp > 0.1 ? lerp(5.2, 10.5, run) * lerp(0.75, 1, w) : 0);
      const s1 = Math.sin(this.walk), c1 = Math.cos(this.walk);
      hipY += Math.abs(c1) * w * lerp(0.02, 0.055, run) - 0.02 * w;
      P.set('hips', run * 0.1, s1 * 0.1 * w, 0); P.set('spine', run * 0.12 + br, -s1 * 0.12 * w, 0); P.set('chest', br, -s1 * 0.1 * w, 0); P.set('head', -run * 0.18, s1 * 0.1 * w);
      const A = lerp(0.5, 0.95, run) * w;
      P.set('luL', -s1 * A - run * 0.12); P.set('luR', s1 * A - run * 0.12);
      P.set('llL', Math.max(0, c1) * lerp(0.7, 1.6, run) * w + 0.05); P.set('llR', Math.max(0, -c1) * lerp(0.7, 1.6, run) * w + 0.05);
      P.set('ftL', s1 * 0.25 * w); P.set('ftR', -s1 * 0.25 * w);
      P.set('auL', s1 * A * 0.85, 0, 0.1); P.set('auR', -s1 * A * 0.85, 0, -0.1);
      P.set('alL', -0.15 - run * 1.15); P.set('alR', -0.15 - run * 1.15);
      if (a.reach) { P.set('auR', -1.42, 0, 0.12); P.set('alR', -0.12); P.set('hdR', -0.5); P.set('spine', 0.14); }
      if (a.play) { for (const [S, x] of [['L', 1], ['R', -1]]) { P.set('au' + S, -0.95, 0.5 * x * -1, 0.25 * x); P.set('al' + S, -1.75, 0, -0.35 * x); } P.set('head', 0.1 + Math.sin(t * 3) * 0.04, 0, Math.sin(t * 2.2) * 0.06); }
    }
    // 圍巾隨風
    const wind = a.wind ?? sp, lift = clamp(wind / 9);
    for (let i = 0; i < 6; i++) {
      const w = Math.sin(t * (4 + wind * 0.18) - i * 0.95) * lerp(0.06, 0.24, lift);
      P.set('sc' + i, i === 0 ? lerp(-1.12, 0.05, lift) : lerp(-0.05, 0, lift) + w * 0.7, Math.sin(t * (3 + wind * 0.12) - i * 0.8) * lerp(0.05, 0.2, lift), w * 0.6);
    }
    this.b.hips.position.y = damp(this.b.hips.position.y, hipY, 18, dt);
    P.apply(dt, 16);
  }
}

import * as THREE from 'three';
import { SkinBuilder, Poser } from './skin.js';
import { damp, smooth, lerp, clamp } from '../core/noise.js';
import { U } from '../core/shared.js';

const C = (h) => new THREE.Color(h);
/** 模型空間中的飛行旋轉中心高度 */
export const PIVOT_Y = 1.6;
export const SEAT = new THREE.Vector3(0, 2.36, 0.2);

export const EMBER = { back: 0x0f6f73, mid: 0x1fa08f, belly: 0xf0dcae, wing: 0xe2603c, wingTip: 0xffb347, horn: 0xe9c98a, leaf: 0xffc24a, glow: 0xffa030, eye: 0xffb21a };
export const WILD = [
  { back: 0x5a2b6e, mid: 0x9354a0, belly: 0xf1d9e6, wing: 0x3a4fa8, wingTip: 0x8fd0ff, horn: 0xe8e0f0, leaf: 0x9fe8ff, glow: 0x66c8ff, eye: 0x9fe8ff },
  { back: 0x7c2f1c, mid: 0xc4622c, belly: 0xf6dfb0, wing: 0x7a1f2a, wingTip: 0xf08a3c, horn: 0x4a3a30, leaf: 0xffdf6a, glow: 0xffc040, eye: 0xffe070 },
  { back: 0x40586a, mid: 0x86a6b4, belly: 0xf4f6f2, wing: 0x2f7f8c, wingTip: 0xc6f4ec, horn: 0xffffff, leaf: 0xb8ffe6, glow: 0x80ffd8, eye: 0x80ffe0 },
];

let scaleTex;
function getScaleTexture() {
  if (scaleTex) return scaleTex;
  const s = 256, c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  x.fillStyle = '#555'; x.fillRect(0, 0, s, s);
  const n = 4, w = s / n;
  for (let r = n * 2 + 1; r >= -1; r--) for (let i = -1; i <= n; i++) {
    const cx = (i + (r & 1 ? 0.5 : 0) + 0.5) * w, cy = r * w * 0.5;
    const g = x.createRadialGradient(cx, cy, 2, cx, cy, w * 0.62);
    g.addColorStop(0, '#d8d8d8'); g.addColorStop(0.75, '#9a9a9a'); g.addColorStop(0.92, '#4a4a4a'); g.addColorStop(1, '#2a2a2a');
    x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, w * 0.55, w * 0.62, 0, 0, 7); x.fill();
  }
  scaleTex = new THREE.CanvasTexture(c);
  scaleTex.wrapS = scaleTex.wrapT = THREE.RepeatWrapping;
  scaleTex.anisotropy = 4;
  return scaleTex;
}

/** 葉片形薄片（背鰭、耳鰭、尾扇） */
function leaf(len, wid, bend = 0.15) {
  const g = new THREE.PlaneGeometry(1, 1, 4, 7), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2, t = p.getY(i) + 0.5;
    const w = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.8) * wid * 0.5 + 0.01;
    p.setXYZ(i, u * w, t * len, (u * u * 0.25 - t * t) * bend * len);
  }
  return g;
}
const M = (p, r = [0, 0, 0], s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));

export class DragonModel {
  constructor(pal = EMBER, { hero = true } = {}) {
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.inner = new THREE.Group();
    this.inner.position.y = -PIVOT_Y;
    this.root.add(this.inner);
    this.t = Math.random() * 10;
    this.flapPhase = 0; this.wingOpen = 0; this.walk = 0; this.fold = 1;
    this.jaw = 0; this.blinkT = 2; this.glow = 0.6; this.lookYaw = 0; this.lookPitch = 0;
    this.#build(pal, hero);
    this.pose = new Poser(this.b);
  }

  #build(pal, hero) {
    const s = new SkinBuilder(), sub = hero ? 4 : 2, rad = hero ? 20 : 10;
    s.bone('hips', [0, 1.55, -0.85]);
    s.bone('spine', [0, 1.62, 0], 'hips');
    s.bone('chest', [0, 1.7, 0.75], 'spine');
    s.bone('neck1', [0, 1.88, 1.35], 'chest'); s.bone('neck2', [0, 2.2, 1.8], 'neck1'); s.bone('neck3', [0, 2.56, 2.08], 'neck2');
    s.bone('head', [0, 2.84, 2.26], 'neck3'); s.bone('jaw', [0, 2.72, 2.4], 'head');
    let par = 'hips';
    for (let i = 1; i <= 7; i++) { s.bone('tail' + i, [0, 1.52 - i * 0.045, -0.75 - i * 0.62], par); par = 'tail' + i; }
    for (const [S, x] of [['L', 1], ['R', -1]]) {
      s.bone('fa' + S, [0.42 * x, 1.5, 0.92], 'chest'); s.bone('fb' + S, [0.54 * x, 0.94, 0.74], 'fa' + S); s.bone('fc' + S, [0.54 * x, 0.36, 0.98], 'fb' + S);
      s.bone('ha' + S, [0.4 * x, 1.5, -0.88], 'hips'); s.bone('hb' + S, [0.62 * x, 0.98, -0.5], 'ha' + S); s.bone('hc' + S, [0.6 * x, 0.42, -1.02], 'hb' + S);
      s.bone('w1' + S, [0.4 * x, 2.02, 0.85], 'chest'); s.bone('w2' + S, [1.7 * x, 2.2, 0.35], 'w1' + S); s.bone('w3' + S, [3.15 * x, 2.24, 1.05], 'w2' + S);
      const tips = [[6.4, 2.1, 0.35], [5.75, 2.08, -1.25], [4.25, 2.08, -2.15]];
      tips.forEach((t, i) => {
        s.bone(`f${i}a${S}`, [3.15 * x, 2.24, 1.05], 'w3' + S);
        s.bone(`f${i}b${S}`, [lerp(3.15, t[0], 0.5) * x, 2.26, lerp(1.05, t[2], 0.46)], `f${i}a${S}`);
      });
    }
    this.b = s.map;

    const back = C(pal.back), mid = C(pal.mid), belly = C(pal.belly), horn = C(pal.horn), leafC = C(pal.leaf), tmp = new THREE.Color();
    const skin = (a, t, p) => {
      const up = Math.sin(a), n = Math.sin(p.z * 5.1 + Math.cos(a) * 3) * 0.5 + 0.5;
      tmp.copy(mid).lerp(back, smooth(-0.1, 0.75, up + n * 0.22));
      tmp.lerp(belly, smooth(-0.42, -0.72, up));
      return tmp;
    };
    // 軀幹：尾 → 頸 一體成形
    const body = [{ p: [0, 1.17, -5.5], rx: 0.025, w: { tail7: 1 } }];
    const tr = [0.42, 0.33, 0.255, 0.195, 0.145, 0.1, 0.065];
    for (let i = 7; i >= 1; i--) body.push({ p: [0, 1.52 - i * 0.045, -0.75 - i * 0.62], rx: tr[i - 1], ry: tr[i - 1] * 1.05, w: i > 1 ? { ['tail' + i]: 0.5, ['tail' + (i - 1)]: 0.5 } : { tail1: 0.5, hips: 0.5 } });
    body.push(
      { p: [0, 1.56, -0.8], rx: 0.53, ry: 0.53, w: { hips: 1 } }, { p: [0, 1.56, -0.15], rx: 0.57, ry: 0.58, w: { hips: 0.4, spine: 0.6 } },
      { p: [0, 1.6, 0.45], rx: 0.62, ry: 0.66, w: { spine: 0.5, chest: 0.5 } }, { p: [0, 1.68, 0.95], rx: 0.56, ry: 0.63, w: { chest: 1 } },
      { p: [0, 1.88, 1.4], rx: 0.4, ry: 0.45, w: { chest: 0.4, neck1: 0.6 } }, { p: [0, 2.2, 1.8], rx: 0.285, ry: 0.31, w: { neck1: 0.5, neck2: 0.5 } },
      { p: [0, 2.55, 2.06], rx: 0.24, ry: 0.255, w: { neck2: 0.5, neck3: 0.5 } }, { p: [0, 2.82, 2.24], rx: 0.23, ry: 0.23, w: { neck3: 0.4, head: 0.6 } });
    s.loft(body, { radial: rad, sub, color: skin, uvRep: 6, uvLen: 1.7 });
    // 頭骨與下顎
    const H = { head: 1 };
    s.loft([
      { p: [0, 2.86, 1.93], rx: 0.1, ry: 0.1, w: H }, { p: [0, 2.92, 2.12], rx: 0.33, ry: 0.27, w: H }, { p: [0, 2.94, 2.4], rx: 0.4, ry: 0.305, w: H },
      { p: [0, 2.89, 2.68], rx: 0.3, ry: 0.215, w: H }, { p: [0, 2.85, 2.94], rx: 0.235, ry: 0.155, w: H }, { p: [0, 2.84, 3.18], rx: 0.2, ry: 0.13, w: H }, { p: [0, 2.83, 3.31], rx: 0.09, ry: 0.06, w: H }],
    { radial: rad, sub, uvRep: 4, uvLen: 1.7, color: (a, t, p) => tmp.copy(mid).lerp(back, smooth(0.1, 0.8, Math.sin(a))).lerp(belly, smooth(-0.2, -0.6, Math.sin(a)) * 0.8) });
    const J = { jaw: 1 };
    s.loft([{ p: [0, 2.74, 2.3], rx: 0.24, ry: 0.1, w: J }, { p: [0, 2.7, 2.6], rx: 0.25, ry: 0.09, w: J }, { p: [0, 2.7, 2.95], rx: 0.19, ry: 0.07, w: J }, { p: [0, 2.71, 3.2], rx: 0.13, ry: 0.05, w: J }],
      { radial: 12, sub: 3, uvRep: 3, color: (a) => (Math.sin(a) > 0.35 ? tmp.set(0x8c2f38) : tmp.copy(belly)) });
    // 眉骨、鼻孔、牙
    const dark = C(0x142024), white = C(0xfff6e2);
    for (const x of [1, -1]) {
      s.loft([{ p: [0.16 * x, 3.12, 2.72], rx: 0.03, w: H }, { p: [0.3 * x, 3.17, 2.52], rx: 0.075, ry: 0.05, w: H }, { p: [0.36 * x, 3.14, 2.24], rx: 0.04, w: H }], { radial: 8, color: () => tmp.copy(back) });
      s.add(new THREE.SphereGeometry(0.028, 8, 6), 'head', dark, M([0.1 * x, 2.91, 3.27]));
      for (const [tx, tz] of [[0.17, 3.05], [0.2, 2.86]]) s.add(new THREE.ConeGeometry(0.022, 0.085, 6), 'head', white, M([tx * x, 2.735, tz], [Math.PI, 0, 0]));
      // 向後彎的分岔角
      const hc = (a, t) => tmp.copy(horn).multiplyScalar(lerp(0.45, 1.05, t));
      s.loft([{ p: [0.18 * x, 3.1, 2.22], rx: 0.085, w: H }, { p: [0.29 * x, 3.35, 1.98], rx: 0.066, w: H }, { p: [0.42 * x, 3.47, 1.62], rx: 0.046, w: H }, { p: [0.46 * x, 3.66, 1.26], rx: 0.008, w: H }], { radial: 8, color: hc });
      s.loft([{ p: [0.34 * x, 3.4, 1.86], rx: 0.045, w: H }, { p: [0.47 * x, 3.62, 1.8], rx: 0.028, w: H }, { p: [0.5 * x, 3.82, 1.66], rx: 0.006, w: H }], { radial: 7, color: hc });
      // 耳鰭
      for (let k = 0; k < 3; k++) s.add(leaf(0.62 - k * 0.12, 0.24, 0.2), 'head', (v) => tmp.copy(mid).lerp(leafC, clamp((Math.abs(v.x) - 0.35) * 2.2)), M([0.34 * x, 2.96 - k * 0.1, 2.12], [-1.2 - k * 0.16, 0, (-1.0 - k * 0.28) * x]));
    }
    // 背脊葉鰭（避開鞍座）
    const crest = [[2.98, 2.02, 'head', 0.3], [2.88, 1.86, 'neck3', 0.36], [2.68, 1.7, 'neck2', 0.4], [2.47, 1.42, 'neck1', 0.42], [2.36, 1.12, 'chest', 0.36],
      [2.12, -0.55, 'hips', 0.42], [2.06, -0.95, 'hips', 0.44]];
    for (const [y, z, bn, l] of crest) s.add(leaf(l, 0.2, 0.3), bn, (v) => tmp.copy(back).lerp(leafC, clamp((v.y - y) / l)), M([0, y - 0.05, z], [-0.75, Math.PI / 2, 0], [1.5, 1, 1]));
    for (let i = 1; i <= 6; i++) { const y = 1.52 - i * 0.045 + tr[i - 1] - 0.03, l = 0.4 - i * 0.035; s.add(leaf(l, 0.17, 0.3), 'tail' + i, (v) => tmp.copy(back).lerp(leafC, clamp((v.y - y) / l)), M([0, y, -0.75 - i * 0.62], [-0.95, Math.PI / 2, 0], [1.5, 1, 1])); }
    // 四肢
    const limb = (a) => tmp.copy(mid).lerp(back, smooth(-0.6, 0.6, Math.cos(a) * 0.4 + 0.2));
    for (const [S, x] of [['L', 1], ['R', -1]]) {
      s.loft([{ p: [0.3 * x, 1.75, 0.9], rx: 0.2, ry: 0.27, w: { chest: 1 } }, { p: [0.45 * x, 1.42, 0.92], rx: 0.2, ry: 0.27, w: { ['fa' + S]: 1 } }, { p: [0.54 * x, 0.94, 0.74], rx: 0.13, ry: 0.16, w: { ['fa' + S]: 0.5, ['fb' + S]: 0.5 } }, { p: [0.54 * x, 0.4, 0.96], rx: 0.1, ry: 0.11, w: { ['fb' + S]: 0.5, ['fc' + S]: 0.5 } }, { p: [0.54 * x, 0.13, 1.06], rx: 0.15, ry: 0.13, w: { ['fc' + S]: 1 } }, { p: [0.54 * x, 0.08, 1.24], rx: 0.13, ry: 0.07, w: { ['fc' + S]: 1 } }], { radial: 12, color: limb, uvRep: 3 });
      s.loft([{ p: [0.26 * x, 1.72, -0.86], rx: 0.22, ry: 0.32, w: { hips: 1 } }, { p: [0.47 * x, 1.4, -0.8], rx: 0.23, ry: 0.36, w: { ['ha' + S]: 1 } }, { p: [0.62 * x, 0.98, -0.5], rx: 0.15, ry: 0.19, w: { ['ha' + S]: 0.5, ['hb' + S]: 0.5 } }, { p: [0.6 * x, 0.44, -1.0], rx: 0.09, ry: 0.1, w: { ['hb' + S]: 0.5, ['hc' + S]: 0.5 } }, { p: [0.6 * x, 0.13, -0.88], rx: 0.14, ry: 0.13, w: { ['hc' + S]: 1 } }, { p: [0.6 * x, 0.08, -0.64], rx: 0.14, ry: 0.07, w: { ['hc' + S]: 1 } }], { radial: 12, color: limb, uvRep: 3 });
      for (const [bn, fx, fz] of [['fc', 0.54, 1.34], ['hc', 0.6, -0.54]]) for (const o of [-0.09, 0, 0.09]) s.add(new THREE.ConeGeometry(0.035, 0.16, 6), bn + S, horn, M([(fx + o) * x, 0.06, fz + 0.03], [1.75, 0, 0]));
      // 翼骨
      const wb = (a, t) => tmp.copy(back).lerp(mid, t * 0.6), R = [0, 0, 1];
      s.loft([{ p: [0.25 * x, 1.96, 0.85], rx: 0.2, ry: 0.17, w: { chest: 1 } }, { p: [0.75 * x, 2.09, 0.72], rx: 0.15, ry: 0.13, w: { ['w1' + S]: 1 } }, { p: [1.7 * x, 2.2, 0.35], rx: 0.09, w: { ['w1' + S]: 0.5, ['w2' + S]: 0.5 } }, { p: [2.4 * x, 2.23, 0.68], rx: 0.085, w: { ['w2' + S]: 1 } }, { p: [3.15 * x, 2.24, 1.05], rx: 0.07, w: { ['w2' + S]: 0.4, ['w3' + S]: 0.6 } }, { p: [3.3 * x, 2.24, 1.12], rx: 0.03, w: { ['w3' + S]: 1 } }], { radial: 10, color: wb, ref: R });
      s.add(new THREE.ConeGeometry(0.05, 0.3, 7), 'w3' + S, horn, M([3.2 * x, 2.28, 1.28], [1.4, 0, 0]));
      const tips = [[6.4, 2.1, 0.35], [5.75, 2.08, -1.25], [4.25, 2.08, -2.15]];
      tips.forEach((t, i) => s.loft([{ p: [3.15 * x, 2.24, 1.05], rx: 0.055, w: { [`f${i}a${S}`]: 1 } }, { p: [lerp(3.15, t[0], 0.5) * x, 2.26, lerp(1.05, t[2], 0.46)], rx: 0.036, w: { [`f${i}a${S}`]: 0.5, [`f${i}b${S}`]: 0.5 } }, { p: [t[0] * x, t[1], t[2]], rx: 0.01, w: { [`f${i}b${S}`]: 1 } }], { radial: 6, color: wb, ref: R }));
    }
    const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, bumpMap: getScaleTexture(), bumpScale: hero ? 1.1 : 0, side: THREE.DoubleSide, sheen: 0.35, sheenRoughness: 0.5, sheenColor: C(pal.wingTip), clearcoat: hero ? 0.25 : 0, clearcoatRoughness: 0.45 });
    this.mesh = skinnedMesh(s.geometry(), mat);
    this.mesh.add(s.map.hips);
    this.inner.add(this.mesh);
    this.mesh.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(s.bones);
    this.mesh.bind(skeleton, this.mesh.matrixWorld);

    // ---- 翼膜 ----
    s.nextMesh();
    const wc = C(pal.wing), wt = C(pal.wingTip), NS = hero ? 8 : 4, NT = hero ? 12 : 6;
    const V3 = (a) => new THREE.Vector3(...a);
    const patch = (fn, x) => {
      const id = [];
      for (let i = 0; i <= NS; i++) { id.push([]); for (let j = 0; j <= NT; j++) { const r = fn(i / NS, j / NT); id[i].push(s.vert(r.p, r.uv, r.c, r.w)); } }
      for (let i = 0; i < NS; i++) for (let j = 0; j < NT; j++) {
        const a = id[i][j], b = id[i + 1][j], c = id[i][j + 1], d = id[i + 1][j + 1];
        x > 0 ? s.idx.push(a, c, b, b, c, d) : s.idx.push(a, b, c, b, d, c);
      }
    };
    for (const [S, x] of [['L', 1], ['R', -1]]) {
      const W0 = V3([3.15 * x, 2.24, 1.05]);
      const T = [[6.4, 2.1, 0.35], [5.75, 2.08, -1.25], [4.25, 2.08, -2.15]].map((t) => V3([t[0] * x, t[1], t[2]]));
      const midP = T.map((t) => new THREE.Vector3(lerp(3.15 * x, t.x, 0.5), 2.26, lerp(1.05, t.z, 0.46)));
      const fp = (i, t) => (t < 0.5 ? W0.clone().lerp(midP[i], t * 2) : midP[i].clone().lerp(T[i], t * 2 - 1));
      const fw = (i, t) => { const k = smooth(0.38, 0.62, t); return [[`f${i}a${S}`, 1 - k], [`f${i}b${S}`, k]]; };
      const colr = (e) => new THREE.Color().copy(wc).lerp(wt, smooth(0.35, 1, e));
      for (let f = 0; f < 2; f++) patch((u, v) => {
        const t = v * (1 - 0.17 * Math.sin(Math.PI * u));
        const p = fp(f, t).lerp(fp(f + 1, t), u);
        p.y += Math.sin(Math.PI * u) * t * 0.16;
        return { p, uv: [f + u, t], c: colr(t), w: [...fw(f, t).map(([b, w]) => [b, w * (1 - u)]), ...fw(f + 1, t).map(([b, w]) => [b, w * u])] };
      }, x);
      const el = V3([1.7 * x, 2.2, 0.35]), sh = V3([0.42 * x, 2.0, 0.8]), at = V3([0.36 * x, 1.86, -1.35]);
      patch((u, v) => {
        const top = u < 0.5 ? W0.clone().lerp(el, u * 2) : el.clone().lerp(sh, u * 2 - 1);
        const t = v * (1 - 0.2 * Math.sin(Math.PI * u));
        const bot = T[2].clone().lerp(at, u);
        const p = top.lerp(bot, t).lerp(fp(2, t), Math.pow(1 - u, 5));
        p.y += Math.sin(Math.PI * u) * Math.sin(Math.PI * t * 0.8) * 0.2;
        const w = {};
        const addw = (b, k) => { w[b] = (w[b] || 0) + k; };
        const k = 1 - t;
        if (u < 0.5) { addw('w3' + S, k * Math.max(0, 1 - u * 4)); addw('w2' + S, k * (1 - Math.max(0, 1 - u * 4))); } else { const q = smooth(0.85, 1, u); addw('w1' + S, k * (1 - q)); addw('chest', k * q); }
        for (const [b, q] of fw(2, t)) addw(b, t * (1 - u) * q);
        addw(t > 0.5 ? 'hips' : 'spine', t * u);
        return { p, uv: [2 + u, t], c: colr(t * (1 - u * 0.6)), w: Object.entries(w) };
      }, x);
    }
    const wm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    wm.onBeforeCompile = (sh) => {
      sh.uniforms.uSunV = U.uSun; sh.uniforms.uNightV = U.uNight;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWu = uv;')
        .replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWu; uniform vec3 uSunV; uniform float uNightV;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float vu = fract(vWu.x);
          float vein = smoothstep(0.035, 0.0, abs(fract(vWu.y*5.0 + abs(vu-0.5)*1.6) - 0.5)*0.35) * 0.35;
          vein += smoothstep(0.05, 0.0, min(vu, 1.0-vu)) * 0.35;
          diffuseColor.rgb *= 1.0 - vein*0.55;`)
        .replace('#include <emissivemap_fragment>', `
          // 逆光時翼膜透光
          vec3 sv = normalize((viewMatrix*vec4(uSunV,0.0)).xyz);
          vec3 nn = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          float tr = max(dot(-nn, sv), 0.0);
          totalEmissiveRadiance += diffuseColor.rgb * diffuseColor.rgb * (tr*1.9*(1.0-uNightV*0.8) + 0.04) * (1.0 - vein);`);
      sh.defines = sh.defines || {};
    };
    wm.defines = { USE_UV: '' };
    this.wings = skinnedMesh(s.geometry(), wm);
    this.inner.add(this.wings);
    this.wings.bind(skeleton, this.mesh.matrixWorld);

    // ---- 眼睛 ----
    this.lids = [];
    const eyeM = new THREE.MeshPhysicalMaterial({ map: eyeTexture(pal.eye), roughness: 0.08, clearcoat: 1, emissive: 0xffffff, emissiveMap: eyeTexture(pal.eye), emissiveIntensity: 0.22 });
    const lidM = new THREE.MeshStandardMaterial({ color: back.clone().lerp(mid, 0.35), roughness: 0.6, side: THREE.DoubleSide });
    for (const x of [1, -1]) {
      const g = new THREE.Group();
      g.position.set(0.268 * x, 2.985 - 2.84, 2.52 - 2.26);
      g.rotation.set(-0.05, 0.86 * x, 0);
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.135, 24, 18), eyeM);
      e.rotation.y = -Math.PI / 2;
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.145, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), lidM);
      g.add(e, lid);
      this.lids.push(lid);
      this.b.head.add(g);
    }
    // ---- 尾端發光葉扇 ----
    this.glowMat = new THREE.MeshStandardMaterial({ color: pal.leaf, emissive: pal.glow, emissiveIntensity: 1.2, side: THREE.DoubleSide, roughness: 0.5 });
    this.fan = new THREE.Group();
    this.fan.position.set(0, 0, -0.35);
    for (let i = -2; i <= 2; i++) {
      const l = new THREE.Mesh(leaf(0.98 - Math.abs(i) * 0.15, 0.32, 0.12), this.glowMat);
      l.rotation.set(-Math.PI / 2, 0, 0);
      const h = new THREE.Group(); h.rotation.y = i * 0.42; h.add(l); l.castShadow = true;
      this.fan.add(h);
    }
    this.b.tail7.add(this.fan);

    if (hero) this.#saddle();
    this.mouth = new THREE.Object3D(); this.mouth.position.set(0, -0.08, 1.15); this.b.head.add(this.mouth);
    this.wingTips = ['L', 'R'].map((S) => { const o = new THREE.Object3D(); o.position.set(1.62 * (S === 'L' ? 1 : -1), -0.16, -0.38); this.b['f0b' + S].add(o); return o; });
    this.seat = new THREE.Object3D(); this.seat.position.copy(SEAT).sub(new THREE.Vector3(0, 1.62, 0)); this.b.spine.add(this.seat);
  }

  #saddle() {
    const g = new THREE.Group(), lea = new THREE.MeshStandardMaterial({ color: 0x6b3a20, roughness: 0.7 }), cloth = new THREE.MeshStandardMaterial({ color: 0x20457a, roughness: 0.95, side: THREE.DoubleSide }), gold = new THREE.MeshStandardMaterial({ color: 0xe6b450, metalness: 0.9, roughness: 0.3 });
    const add = (geo, m, p, r = [0, 0, 0], sc = [1, 1, 1]) => { const o = new THREE.Mesh(geo, m); o.position.set(...p); o.rotation.set(...r); o.scale.set(...sc); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    // 鞍毯：貼合背部的半圓筒
    add(new THREE.CylinderGeometry(0.665, 0.655, 0.86, 26, 1, true, -1.25, 2.5), cloth, [0, -0.02, 0.2], [Math.PI / 2, Math.PI, 0], [1, 1, 1.05]);
    add(new THREE.TorusGeometry(0.672, 0.02, 6, 30, 2.5), gold, [0, -0.02, 0.62], [0, 0, Math.PI / 2 - 1.25], [1, 1.05, 1]);
    add(new THREE.TorusGeometry(0.662, 0.02, 6, 30, 2.5), gold, [0, -0.02, -0.22], [0, 0, Math.PI / 2 - 1.25], [1, 1.05, 1]);
    add(new THREE.SphereGeometry(0.3, 18, 12), lea, [0, 0.68, 0.18], [0, 0, 0], [0.85, 0.3, 1.2]);
    add(new THREE.CapsuleGeometry(0.07, 0.26, 4, 10), lea, [0, 0.8, -0.16], [0, 0, Math.PI / 2]);
    add(new THREE.CapsuleGeometry(0.045, 0.16, 4, 10), lea, [0, 0.84, 0.52], [0, 0, Math.PI / 2]);
    add(new THREE.TorusGeometry(0.665, 0.035, 8, 36), lea, [0, -0.03, 0.42], [0, 0, 0], [0.97, 1.02, 1]);
    for (const x of [1, -1]) add(new THREE.CapsuleGeometry(0.12, 0.2, 6, 12), lea, [0.62 * x, 0.12, -0.34], [Math.PI / 2, 0, 0], [0.75, 1, 1.2]);
    this.saddle = g; g.visible = false;
    this.b.spine.add(g);
  }

  /**
   * a: { fly 0..1, speed, flap 0..1(力道), glide, turn -1..1, climb -1..1, lookYaw, lookPitch, crouch, alert, jaw, sleep, roll }
   */
  update(dt, a) {
    this.t += dt;
    const P = this.pose, t = this.t, fly = a.fly ?? 0, sp = a.speed ?? 0;
    P.clear();
    this.fold = damp(this.fold, fly > 0.5 ? 0 : 1 - (a.alert ?? 0) * 0.45, 5, dt);
    const F = this.fold;
    const breath = Math.sin(t * 1.7);
    const turn = a.turn ?? 0;
    this.jaw = damp(this.jaw, a.jaw ?? 0, 12, dt);
    this.lookYaw = damp(this.lookYaw, clamp(a.lookYaw ?? 0, -1.5, 1.5), 5, dt);
    this.lookPitch = damp(this.lookPitch, clamp(a.lookPitch ?? 0, -0.8, 0.8), 5, dt);

    // ---- 拍翼 ----
    const power = a.flap ?? 0;
    this.flapPhase += dt * lerp(2.0, 9.5, power) * (fly > 0.5 ? 1 : 0.3);
    const ph = this.flapPhase, amp = fly * lerp(0.07, 0.72, smooth(0, 0.6, power));
    const beat = Math.sin(ph) + 0.18 * Math.sin(2 * ph), lag = Math.sin(ph - 0.75), lag2 = Math.sin(ph - 1.35);
    this.downbeat = Math.cos(ph) < 0 && power > 0.2 ? power : 0;
    const dive = clamp(-(a.climb ?? 0)) * fly * smooth(28, 55, sp);
    for (const [S, x] of [['L', 1], ['R', -1]]) {
      const bank = turn * x * 0.1;
      const up = beat * amp + fly * 0.1 + bank;
      const sweep = dive * 0.75;
      P.set('w1' + S, 0.05 * fly - lag * amp * 0.25, (F * 1.25 + sweep * 0.8) * x, (lerp(up, 0.3 + breath * 0.012, F)) * x);
      P.set('w2' + S, 0, (-F * 2.32 - sweep * 1.25) * x, lerp(lag * amp * 0.55 - fly * 0.06, -0.1, F) * x);
      P.set('w3' + S, 0, (F * 1.62 + sweep * 0.75) * x, lerp(lag2 * amp * 0.5 - fly * 0.05, 0.05, F) * x);
      const fanIn = [0.86, 0.4, -0.08];
      for (let i = 0; i < 3; i++) {
        P.set(`f${i}a${S}`, 0, (F * fanIn[i] + sweep * fanIn[i] * 0.35) * x, (lag2 * amp * 0.28) * x);
        P.set(`f${i}b${S}`, 0, 0, (lerp(lag2 * amp * 0.42 + Math.sin(t * 7 + i * 1.3) * 0.022 * smooth(10, 40, sp) * fly, -0.08, F)) * x);
      }
    }

    // ---- 頸、頭 ----
    const ly = this.lookYaw, lp = this.lookPitch, crouch = a.crouch ?? 0;
    const nb = fly * 0.36 + crouch * 0.42;
    P.set('neck1', nb + breath * 0.012 - lp * 0.15, ly * 0.22 + turn * fly * 0.12, 0);
    P.set('neck2', nb * 0.55 - lp * 0.15, ly * 0.26 + turn * fly * 0.12, 0);
    P.set('neck3', -nb * 0.5 - lp * 0.2, ly * 0.26, 0);
    P.set('head', -nb * 1.15 - lp * 0.5 + beat * amp * 0.08, ly * 0.3, (a.tilt ?? 0) - turn * fly * 0.12);
    P.set('jaw', this.jaw * 0.62);
    if (a.sleep) { P.set('neck1', 0.9, 0.5); P.set('neck2', 0.5, 0.5); P.set('neck3', -0.3, 0.3); P.set('head', -0.55, 0.2); }

    // ---- 尾 ----
    for (let i = 1; i <= 7; i++) {
      const w = Math.sin(t * (1.5 + sp * 0.025) - i * 0.62);
      P.set('tail' + i, fly * (0.02 - (a.climb ?? 0) * 0.05 + Math.sin(ph - i * 0.55) * amp * 0.07) + (1 - fly) * (i < 3 ? 0.1 : -0.075), w * lerp(0.085, 0.04, fly) - turn * fly * 0.085, 0);
    }
    P.set('spine', -crouch * 0.05 + fly * lag * amp * 0.05, 0, 0);
    P.set('chest', breath * 0.012 - fly * beat * amp * 0.05, 0, 0);

    // ---- 腳 ----
    this.walk += dt * (1 - fly) * (sp > 0.2 ? 2.6 + sp * 1.25 : 0);
    const wk = clamp(sp / 3) * (1 - fly), run = smooth(4.5, 8, sp);
    const step = (o) => Math.sin(this.walk + o);
    [['faL', 'fbL', 'fcL', 0], ['faR', 'fbR', 'fcR', Math.PI], ['haL', 'hbL', 'hcL', lerp(Math.PI * 1.5, Math.PI, run)], ['haR', 'hbR', 'hcR', lerp(Math.PI * 0.5, Math.PI * 1.25, run)]].forEach(([a1, b1, c1, o], i) => {
      const f = i < 2, sw = step(o) * wk * 0.52, lift = Math.max(0, Math.cos(this.walk + o)) * wk;
      if (f) { P.set(a1, -sw - lift * 0.35 + fly * 1.05 - crouch * 0.35); P.set(b1, lift * 0.75 - fly * 1.25 * -0.6 + crouch * 0.7); P.set(c1, -lift * 0.3 + fly * 0.7 - crouch * 0.35); }
      else { P.set(a1, -sw - lift * 0.3 + fly * 1.15 - crouch * 0.4); P.set(b1, lift * 0.6 + fly * 0.35 + crouch * 0.75); P.set(c1, -lift * 0.35 + fly * 0.9 - crouch * 0.35); }
    });
    const hop = Math.abs(Math.sin(this.walk)) * wk * lerp(0.03, 0.16, run);
    this.b.hips.position.y = damp(this.b.hips.position.y, 1.55 + hop - crouch * 0.28 - (a.sleep ? 0.75 : 0) - beat * amp * 0.16, 16, dt);
    if (a.sleep) for (const S of ['L', 'R']) { P.set('fa' + S, -1.1); P.set('fb' + S, 1.9); P.set('fc' + S, -0.8); P.set('ha' + S, -1.0); P.set('hb' + S, 1.6); P.set('hc' + S, -0.6); }
    P.apply(dt, 15);

    // ---- 眨眼 ----
    this.blinkT -= dt;
    if (this.blinkT < -0.16) this.blinkT = 1.8 + Math.random() * 3.5;
    const bl = a.sleep ? 1 : this.blinkT < 0 ? 1 : (a.squint ?? 0.12);
    for (const l of this.lids) l.rotation.x = damp(l.rotation.x, lerp(-0.62, 1.1, bl), 30, dt);
    this.glowMat.emissiveIntensity = damp(this.glowMat.emissiveIntensity, (a.glow ?? 0.7) * 1.3 * (1 + 0.15 * Math.sin(t * 3)), 8, dt);
  }
}

function skinnedMesh(geo, mat) {
  const m = new THREE.SkinnedMesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}

const eyeCache = {};
function eyeTexture(color) {
  if (eyeCache[color]) return eyeCache[color];
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#1a1410'; x.fillRect(0, 0, 512, 256);
  // SphereGeometry 的 u=0.5 對應 +x 方向
  const cx = 256, cy = 128, base = new THREE.Color(color);
  const g = x.createRadialGradient(cx, cy, 8, cx, cy, 74);
  g.addColorStop(0, '#' + base.clone().lerp(new THREE.Color(0xffffff), 0.35).getHexString());
  g.addColorStop(0.55, '#' + base.getHexString());
  g.addColorStop(0.9, '#' + base.clone().multiplyScalar(0.28).getHexString());
  g.addColorStop(1, '#0c0806');
  x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 74, 0, 7); x.fill();
  x.strokeStyle = 'rgba(80,30,0,.35)'; x.lineWidth = 2;
  for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.283; x.beginPath(); x.moveTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24); x.lineTo(cx + Math.cos(a) * 66, cy + Math.sin(a) * 66); x.stroke(); }
  x.fillStyle = '#050304'; x.beginPath(); x.ellipse(cx, cy, 20, 50, 0, 0, 7); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.arc(cx - 22, cy - 28, 13, 0, 7); x.fill();
  x.globalAlpha = 0.6; x.beginPath(); x.arc(cx + 20, cy + 26, 6, 0, 7); x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (eyeCache[color] = t);
}

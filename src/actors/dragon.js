import * as THREE from 'three';
import { SkinBuilder, Poser } from './skin.js';
import { SPECIES } from './species.js';
import { damp, smooth, lerp, clamp, mulberry32 } from '../core/noise.js';
import { U } from '../core/shared.js';
import { assets } from '../core/assets.js';
import { hideMaterial, cardMaterial, featherTexture, tuftTexture, insectWingTexture, paintHide } from './materials.js';
import { dragonBones, makeWarp, TIPS } from './rig.js';

const C = (h) => new THREE.Color(h);
/** 模型空間中的飛行旋轉中心高度 */
export const PIVOT_Y = 1.6;
export const SEAT = new THREE.Vector3(0, 2.36, 0.2);
const M = (p, r = [0, 0, 0], s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));

/** 自然界的皮膚：壓低彩度與明度（眼睛與發光色保留） */
const toned = new Map();
function natural(p) {
  if (toned.has(p)) return toned.get(p); const o = { ...p }, H = {}, c = new THREE.Color(); for (const [k, s, l] of [['back', 0.7, 0.85], ['mid', 0.66, 0.92], ['belly', 0.7, 0.68], ['mark', 0.9, 0.7], ['horn', 0.75, 0.72], ['wing', 0.72, 0.62], ['wingTip', 0.72, 0.66], ['leaf', 0.85, 0.8]]) { c.setHex(p[k]).getHSL(H); o[k] = c.setHSL(H.h, H.s * s, H.l * l).getHex(); } toned.set(p, o); return o;
}

/** 葉片形薄片（背鰭、耳鰭、尾扇） */
function leaf(len, wid, bend = 0.15) {
  const g = new THREE.PlaneGeometry(1, 1, 6, 9), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2, t = p.getY(i) + 0.5, rib = 1 - 0.07 * Math.abs(Math.sin(u * 7));
    const w = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.8) * wid * 0.5 + 0.01;
    p.setXYZ(i, u * w, t * len * (1 - 0.14 * u * u) * rib, (u * u * 0.25 - t * t) * bend * len);
  }
  return g;
}

/**
 * 龍模型：身體來自 tools/sculpt 烘焙的雕塑網格（.glb），
 * 翼、羽、毛、角飾等薄片構造在此組裝，共用同一套骨架。
 */
export class DragonModel {
  constructor(id = 'ember', { rare = false, hero = true } = {}) {
    this.id = id; this.rare = rare; this.sp = SPECIES[id]; this.hero = hero;
    const pal = (this.pal = natural(rare ? this.sp.rare : this.sp.pal));
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ';
    this.inner = new THREE.Group(); this.inner.position.y = -PIVOT_Y; this.root.add(this.inner);
    this.t = Math.random() * 10; this.flapPhase = 0; this.walk = 0; this.fold = 1; this.jaw = 0; this.blinkT = 2; this.lookYaw = 0; this.lookPitch = 0;
    this.insect = this.sp.wing === 'insect'; this.wingless = this.sp.wing === 'none'; this.wyvern = this.sp.plan === 'wyvern';
    this.#build(pal, hero); this.pose = new Poser(this.b);
  }

  #build(pal, hero) {
    const F = this.sp.feat, K = this.sp.shape, sc = this.sp.sculpt, warp = makeWarp(K), s = (this.sb = new SkinBuilder(warp)), rng = mulberry32(this.id.length * 77 + 5);
    for (const [n, p, par] of dragonBones(this.sp.plan)) s.bone(n, p, par);
    this.b = s.map; for (const S of ['L', 'R']) s.map['w1' + S].rotation.order = 'ZYX'; const at = (bone, ...p) => warp(new THREE.Vector3(...p)).sub(s.rest[bone]);
    const back = C(pal.back), mid = C(pal.mid), horn = C(pal.horn), leafC = C(pal.leaf), tmp = new THREE.Color(), H = { head: 1 }, ivory = C(0xb5a684), wingless = this.wingless;

    // ── 雕塑主體 ──
    const src = assets.dragon(this.id, hero); this.srcGeo = src;
    const bodyGeo = paintHide(src, pal, this.sp, this.rare);
    const skeleton = (this.skeleton = new THREE.Skeleton(s.bones)); this.inner.add(s.map.hips); this.inner.updateMatrixWorld(true); const I4 = new THREE.Matrix4();
    s.bones.forEach((b, i) => skeleton.boneInverses[i].makeTranslation(-s.rest[b.name].x, -s.rest[b.name].y, -s.rest[b.name].z));
    this.hideMat = hideMaterial(this.sp, hero);
    const attach = (geo, mat, cast = true) => { const m = new THREE.SkinnedMesh(geo, mat); m.castShadow = cast && hero; m.receiveShadow = true; m.frustumCulled = false; m.bind(skeleton, I4); this.inner.add(m); return m; };
    this.mesh = attach(bodyGeo, this.hideMat);

    // ── 牙、耳、背飾、翼骨 ──
    for (const x of [1, -1]) {
      if (sc.face !== 'beak' && sc.face !== 'insect') { const W0 = { slender: 0.84, long: 0.9, heavy: 1.2, raptor: 0.92 }[sc.face] ?? 1, n = 9; for (let i = 0; i < n; i++) { const t = i / (n - 1), z = 3.36 - t * 0.66, w = lerp(0.088, 0.168, Math.pow(t, 0.8)) * W0, l = [0.06, 0.135, 0.06, 0.05, 0.1, 0.055, 0.045, 0.04, 0.035][i] * (sc.face === 'slender' ? 0.7 : 1), l2 = [0.1, 0.045, 0.085, 0.045, 0.06, 0.04, 0.035, 0.03, 0.03][i] * (sc.face === 'slender' ? 0.7 : 1);
        s.add(new THREE.ConeGeometry(0.012 + l * 0.085, l, 7), 'head', ivory, M([w * x, 2.795 + t * 0.03 - l * 0.4, z], [Math.PI - 0.12, 0, 0.1 * x])); s.add(new THREE.ConeGeometry(0.011 + l2 * 0.085, l2, 7), 'jaw', ivory, M([(w - 0.018) * x, 2.672 + t * 0.03 + l2 * 0.36, z - 0.045], [-0.1, 0, -0.08 * x])); } }
      const ears = { fin: [3, 0.6, 0.25], big: [3, 0.92, 0.46], plume: [0], soft: [0], antenna: [0], none: [0] }[F.ear];
      for (let k = 0; k < ears[0]; k++) s.add(leaf(ears[1] - k * 0.13, ears[2], 0.25), 'head', (v) => tmp.copy(mid).lerp(back, 0.4).lerp(leafC, clamp((Math.abs(v.x) - 0.3) * 1.9)), M([0.25 * x, 2.95 - k * 0.1, 2.12], [-1.2 - k * 0.16, 0, (-1.0 - k * 0.28) * x]));
      if (F.ear === 'soft') for (const [w, l, c] of [[0.3, 0.52, mid], [0.19, 0.44, C(0x5c4238)]]) s.add(leaf(l, w, -0.35), 'head', c, M([0.24 * x, 3.0, 2.16 + (w < 0.2 ? 0.015 : 0)], [-0.75, 0.3 * x, -1.15 * x]));
      if (F.ear === 'antenna') s.loft([{ p: [0.09 * x, 3.08, 2.62], rx: 0.02, w: H }, { p: [0.2 * x, 3.46, 2.95], rx: 0.015, w: H }, { p: [0.42 * x, 3.62, 3.4], rx: 0.011, w: H }, { p: [0.6 * x, 3.5, 3.8], rx: 0.022, w: H }], { radial: 7, color: () => tmp.copy(horn) });
      if (F.whisker) s.loft([{ p: [0.13 * x, 2.86, 3.18], rx: 0.022, w: H }, { p: [0.42 * x, 2.8, 3.36], rx: 0.016, w: H }, { p: [0.72 * x, 2.98, 3.1], rx: 0.011, w: { head: 0.7, neck3: 0.3 } }, { p: [0.95 * x, 2.8, 2.5], rx: 0.007, w: { head: 0.4, neck2: 0.6 } }, { p: [1.05 * x, 2.7, 1.95], rx: 0.003, w: { neck2: 1 } }], { radial: 6, color: () => tmp.copy(leafC) });
    }
    this.#crest(s, F.crest, { back, leafC, pal });
    // 翼臂與翼指
    if (!wingless && !this.insect) for (const [S, x] of [['L', 1], ['R', -1]]) {
      const wb = (a, t) => tmp.copy(back).lerp(mid, 0.25 + t * 0.4), R = [0, 0, 1], w = (o) => o;
      s.loft([{ p: [0.62 * x, 2.06, 0.75], rx: 0.13, ry: 0.12, w: { ['w1' + S]: 1 } }, { p: [1.0 * x, 2.13, 0.63], rx: 0.135, ry: 0.115, w: { ['w1' + S]: 1 } }, { p: [1.45 * x, 2.18, 0.44], rx: 0.088, w: { ['w1' + S]: 1 } }, { p: [1.7 * x, 2.21, 0.34], rx: 0.098, w: { ['w1' + S]: 0.5, ['w2' + S]: 0.5 } }, { p: [2.0 * x, 2.225, 0.49], rx: 0.1, ry: 0.085, w: { ['w2' + S]: 1 } }, { p: [2.6 * x, 2.24, 0.78], rx: 0.066, w: { ['w2' + S]: 1 } }, { p: [3.08 * x, 2.245, 1.02], rx: 0.075, w: { ['w2' + S]: 0.45, ['w3' + S]: 0.55 } }, { p: [3.3 * x, 2.24, 1.13], rx: 0.045, w: { ['w3' + S]: 1 } }], { radial: hero ? 14 : 8, sub: hero ? 4 : 2, color: wb, ref: R });
      if (this.sp.wing !== 'feather') {
        for (const [dx, dz, ry] of [[0.02, 0.1, 0], [0.12, 0.06, 0.6]]) s.loft([{ p: [(3.13 + dx) * x, 2.25, 1.0 + dz * 0.4], rx: 0.046, w: { ['w3' + S]: 1 } }, { p: [(3.2 + dx * 1.4) * x, 2.29, 1.16 + dz * 0.6], rx: 0.03, w: { ['w3' + S]: 1 } }, { p: [(3.22 + dx * 1.8) * x, 2.2, 1.27 + dz * 0.6], rx: 0.004, w: { ['w3' + S]: 1 } }], { radial: 7, color: () => tmp.copy(horn) });
        TIPS.forEach((t, i) => s.loft([{ p: [3.15 * x, 2.24, 1.05], rx: 0.052, w: { [`f${i}a${S}`]: 1 } }, { p: [lerp(3.15, t[0], 0.25) * x, 2.262, lerp(1.05, t[2], 0.23)], rx: 0.033, w: { [`f${i}a${S}`]: 1 } }, { p: [lerp(3.15, t[0], 0.5) * x, 2.262, lerp(1.05, t[2], 0.46)], rx: 0.04, w: { [`f${i}a${S}`]: 0.5, [`f${i}b${S}`]: 0.5 } }, { p: [lerp(3.15, t[0], 0.56) * x, 2.25, lerp(1.05, t[2], 0.54)], rx: 0.026, w: { [`f${i}b${S}`]: 1 } }, { p: [t[0] * x, t[1], t[2]], rx: 0.008, w: { [`f${i}b${S}`]: 1 } }], { radial: 7, color: wb, ref: R }));
      }
    }
    const bits = s.geometry(); this.#maskDefaults(bits); this.bits = attach(bits, this.hideMat);

    // ── 翼 ──
    if (this.sp.wing === 'membrane' || this.sp.wing === 'fin') this.#membrane(s, attach, pal, hero);
    else if (this.sp.wing === 'feather') this.#feathers(s, attach, pal, hero);
    else if (this.insect) this.#insectWings(s, attach, pal);
    // ── 毛、羽絨 ──
    this.#fur(attach, bodyGeo, hero, rng);

    // ── 眼睛 ──
    this.lids = []; const tex = eyeTexture(pal.eye), W = { slender: 0.84, long: 0.9, heavy: 1.2, raptor: 0.92 }[sc.face] ?? 1;
    const eyeM = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.32, envMapIntensity: 1.2 }), lidM = new THREE.MeshStandardMaterial({ color: C(pal.mark).lerp(back, 0.5), roughness: 0.6, side: THREE.DoubleSide, normalMap: assets.tex.hide_n, normalScale: new THREE.Vector2(0.6, 0.6) });
    for (const x of [1, -1]) {
      const g = new THREE.Group(); g.position.copy(at('head', 0.188 * W * x, 3.0, 2.6)); g.rotation.set(0, 1.12 * x, -0.16 * x); g.scale.setScalar(K.head * K.eye);
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.066, 24, 18), eyeM); e.rotation.y = -Math.PI / 2; const lid = new THREE.Mesh(new THREE.SphereGeometry(0.071, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), lidM); g.add(e, lid); this.lids.push(lid); this.b.head.add(g);
    }
    this.#tailTip(F.tail, at, pal);
    if (this.id === 'halo') {
      this.halo = new THREE.Group(); this.halo.position.copy(at('neck1', 0, 2.75, 0.95)); const hm = (geo) => this.halo.add(new THREE.Mesh(geo, this.glowMat)); hm(new THREE.TorusGeometry(0.92, 0.03, 8, 72)); hm(new THREE.TorusGeometry(0.74, 0.013, 6, 60));
      for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283, L = i % 4 ? 0.16 : 0.42, o = new THREE.Mesh(new THREE.ConeGeometry(0.036, L, 4), this.glowMat); o.position.set(Math.cos(a) * (0.94 + L / 2), Math.sin(a) * (0.94 + L / 2), 0); o.rotation.z = a - Math.PI / 2; this.halo.add(o); } this.b.neck1.add(this.halo);
    }
    if (hero) this.#saddle(attach);
    this.mouth = new THREE.Object3D(); this.mouth.position.copy(at('head', 0, 2.76, 3.41)); this.b.head.add(this.mouth);
    this.wingTips = ['L', 'R'].map((S) => { const o = new THREE.Object3D(), q = S === 'L' ? 1 : -1; if (wingless) { o.position.set(0.3 * q, 0, -0.3); this.b.tail6.add(o); } else { o.position.copy(at('f0b' + S, 6.38 * q, 2.1, 0.34)); this.b['f0b' + S].add(o); } return o; });
    this.seat = new THREE.Object3D(); this.seat.position.set(0, this.seatY ?? SEAT.y, 0.08).sub(s.rest.spine); this.b.spine.add(this.seat);
  }

  #maskDefaults(g) { const n = g.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([1, 0.35, 0, 0.5], i * 4); g.setAttribute('aMask', new THREE.BufferAttribute(a, 4)); }

  #crest(s, kind, { back, leafC, pal }) {
    const tmp = new THREE.Color(), white = C(0xe8f4fa), mark = C(pal.mark), tr = [0.42, 0.33, 0.255, 0.195, 0.145, 0.1, 0.065];
    const spine = [[3.12, 2.08, 'head', 0.3], [2.95, 1.86, 'neck3', 0.36], [2.7, 1.68, 'neck2', 0.4], [2.47, 1.42, 'neck1', 0.42], [2.36, 1.12, 'chest', 0.36], [2.1, -0.55, 'hips', 0.42], [2.04, -0.95, 'hips', 0.44]]; for (let i = 1; i <= 6; i++) spine.push([1.52 - i * 0.045 + tr[i - 1] + 0.0, -0.75 - i * 0.62, 'tail' + i, 0.4 - i * 0.035]);
    if (kind === 'finback') { for (const [z0, z1, y0, y1, h, bones] of [[2.0, 1.0, 2.98, 2.36, 0.5, ['neck3', 'neck2', 'neck1', 'chest']], [-0.45, -4.4, 2.08, 1.32, 0.72, ['hips', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5']]]) { const g = new THREE.PlaneGeometry(1, 1, 22, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5, H = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.7) * h * (0.86 + 0.14 * Math.abs(Math.cos(u * 34))); p.setXYZ(i, Math.sin(u * 40) * 0.008, lerp(y0, y1, u) - 0.06 + v * H, lerp(z0, z1, u) - v * H * 0.55); } const n = bones.length; g.computeVertexNormals(); const uv = g.attributes.uv, base = []; for (let i = 0; i < p.count; i++) { const f = uv.getX(i) * (n - 1), k = Math.min(n - 2, Math.floor(f)), q = f - k, v = uv.getY(i); base.push(s.vert(new THREE.Vector3().fromBufferAttribute(p, i), [uv.getX(i) * 6, v], tmp.copy(back).lerp(leafC, v * 0.9).clone(), [[bones[k], 1 - q], [bones[k + 1], q]])); } for (let i = 0; i < g.index.count; i++) s.idx.push(base[g.index.getX(i)]); } return; }
    spine.forEach(([y, z, bn, l], i) => {
      const fade = (v) => tmp.copy(back).lerp(leafC, clamp((v.y - y) / l));
      if (kind === 'leaf') s.add(leaf(l, 0.2, 0.3), bn, fade, M([0, y - 0.05, z], [-0.75, Math.PI / 2, 0], [1.6, 1, 1]));
      else if (kind === 'plume') for (const k of [-1, 0, 1]) s.add(leaf(l * (k ? 1.1 : 1.5), 0.13, 0.4), bn, fade, M([k * 0.06, y - 0.08, z + 0.05], [-1.1, 0, k * -0.38]));
      else if (kind === 'spike') s.add(new THREE.ConeGeometry(0.045, l * 0.75, 7), bn, (v) => tmp.copy(C(pal.horn)).multiplyScalar(0.7 + 0.6 * clamp((v.y - y) / l)), M([0, y + l * 0.2, z - l * 0.16], [-0.85, 0, 0], [0.7, 1, 1.3]));
      else if (kind === 'crystal') for (const k of [-1, 0, 1]) { const h = l * (k ? 0.75 : 1.3) * (i > 6 ? 0.9 : 1); s.add(new THREE.ConeGeometry(0.06, h, 5), bn, (v) => tmp.copy(leafC).lerp(white, clamp((v.y - y) / l) * 0.7), M([k * 0.12, y + h * 0.25, z - h * 0.18 + k * 0.05], [-0.5, i, k * -0.45])); }
      else if (kind === 'moss') { for (let q = 0; q < 3; q++) s.add(new THREE.SphereGeometry(l * (0.34 - q * 0.05), 10, 7), bn, (v) => tmp.copy(mark).lerp(leafC, 0.15 + 0.4 * Math.abs(Math.sin(v.x * 40) * Math.cos(v.z * 37))), M([Math.sin(i * 2 + q * 2.1) * l * 0.3, y - 0.07, z + Math.cos(i + q * 2.1) * l * 0.35], [0, i, 0], [1.1, 0.42, 1.2])); if (i % 2 === 0 && i < 11) for (const [ox, h] of [[-0.11, 0.16], [0.08, 0.26], [0.02, 0.12]]) { s.add(new THREE.CylinderGeometry(0.013, 0.02, h, 7), bn, C(0xd8ccb0), M([ox, y + h * 0.4, z + ox], [0.1, 0, ox])); s.add(new THREE.LatheGeometry([[0, 0.05], [0.045, 0.04], [0.075, 0.005], [0.05, -0.008], [0, 0]].map((p) => new THREE.Vector2(...p)), 12), bn, (v) => tmp.copy(C(pal.wing)).lerp(C(0xc8a070), 0.3), M([ox, y + h * 0.88, z + ox])); } }
    });
  }

  /** 蝙蝠式翼膜（fin = 平滑鰭翼） */
  #membrane(s, attach, pal, hero) {
    s.nextMesh(); const fin = this.sp.wing === 'fin', wc = C(pal.wing), wt = C(pal.wingTip), NS = hero ? 12 : 5, NT = hero ? 16 : 7, V3 = (a) => new THREE.Vector3(...a), sag = fin ? 0.045 : 0.17;
    const patch = (fn, x) => { const id = []; for (let i = 0; i <= NS; i++) { id.push([]); for (let j = 0; j <= NT; j++) { const r = fn(i / NS, j / NT); id[i].push(s.vert(r.p, r.uv, r.c, r.w)); } } for (let i = 0; i < NS; i++) for (let j = 0; j < NT; j++) { const a = id[i][j], b = id[i + 1][j], c = id[i][j + 1], d = id[i + 1][j + 1]; x > 0 ? s.idx.push(a, c, b, b, c, d) : s.idx.push(a, b, c, b, d, c); } };
    for (const [S, x] of [['L', 1], ['R', -1]]) {
      const W0 = V3([3.15 * x, 2.24, 1.05]), T = TIPS.map((t) => V3([t[0] * x, t[1], t[2]])), midP = T.map((t) => new THREE.Vector3(lerp(3.15 * x, t.x, 0.5), 2.26, lerp(1.05, t.z, 0.46)));
      const fp = (i, t) => (t < 0.5 ? W0.clone().lerp(midP[i], t * 2) : midP[i].clone().lerp(T[i], t * 2 - 1)), fw = (i, t) => { const k = smooth(0.38, 0.62, t); return [[`f${i}a${S}`, 1 - k], [`f${i}b${S}`, k]]; }, colr = (e) => new THREE.Color().copy(wc).lerp(wt, smooth(0.45, 1.05, e));
      for (let f = 0; f < 2; f++) patch((u, v) => { const t = v * (1 - sag * Math.sin(Math.PI * u)), p = fp(f, t).lerp(fp(f + 1, t), u); p.y += Math.sin(Math.PI * u) * t * 0.13 + Math.sin(u * 22 + f) * 0.006 * t; return { p, uv: [f + u, t], c: colr(t), w: [...fw(f, t).map(([b, w]) => [b, w * (1 - u)]), ...fw(f + 1, t).map(([b, w]) => [b, w * u])] }; }, x);
      const el = V3([1.7 * x, 2.2, 0.35]), sh = V3([0.42 * x, 2.0, 0.8]), at = V3([0.4 * x, 1.82, -1.3]);
      patch((u, v) => { const top = u < 0.5 ? W0.clone().lerp(el, u * 2) : el.clone().lerp(sh, u * 2 - 1), t = v * (1 - (sag + 0.03) * Math.sin(Math.PI * u)), bot = T[2].clone().lerp(at, u), p = top.lerp(bot, t).lerp(fp(2, t), Math.pow(1 - u, 5)); p.y += Math.sin(Math.PI * u) * Math.sin(Math.PI * t * 0.8) * 0.16; const w = {}, add = (b, k) => { w[b] = (w[b] || 0) + k; }, k = 1 - t; if (u < 0.5) { const q = Math.max(0, 1 - u * 4); add('w3' + S, k * q); add('w2' + S, k * (1 - q)); } else { const q = smooth(0.85, 1, u); add('w1' + S, k * (1 - q)); add('chest', k * q); } for (const [b, q] of fw(2, t)) add(b, t * (1 - u) * q); add(t > 0.5 ? 'hips' : 'spine', t * u); return { p, uv: [2 + u, t], c: colr(t * (1 - u * 0.6)), w: Object.entries(w) }; }, x);
    }
    const wm = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: fin ? 0.32 : 0.62, side: THREE.DoubleSide, clearcoat: fin ? 0.6 : 0, clearcoatRoughness: 0.3, envMapIntensity: 0.8 });
    wm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uSunV: U.uSun, uNightV: U.uNight, tHide: { value: assets.tex.hide }, tHideN: { value: assets.tex.hide_n }, uNoise: U.uNoise });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWu; varying vec3 vRP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWu = uv; vRP = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWu; varying vec3 vRP; uniform vec3 uSunV; uniform float uNightV; uniform sampler2D tHide, tHideN, uNoise; float thick;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float vu = fract(vWu.x), n1 = texture2D(uNoise, vRP.xz*0.35).r, n2 = texture2D(uNoise, vRP.xz*0.9).b;
          // 樹枝狀血管與皮膜纖維
          float v1 = abs(fract(vWu.y*4.0 + abs(vu-0.5)*1.5 + (n1-0.5)*0.9) - 0.5), v2 = abs(n2 - 0.5);
          thick = smoothstep(0.05, 0.0, v1)*0.45 + smoothstep(0.02, 0.0, v2)*0.3 + smoothstep(0.07, 0.0, min(vu, 1.0-vu))*0.7 + smoothstep(0.12, 0.0, vWu.y)*0.4;
          thick = clamp(thick, 0.0, 1.0); vec4 hd = texture2D(tHide, vRP.xz*1.1);
          diffuseColor.rgb *= (0.55 + 0.6*hd.a)*(0.78 + 0.44*n1)*(1.0 - thick*0.5); diffuseColor.rgb *= 1.0 - 0.45*smoothstep(0.86, 1.0, vWu.y);`)
        .replace('#include <normal_fragment_maps>', `{ vec2 nx = (texture2D(tHideN, vRP.xz*1.1).rg-0.5)*1.5; vec3 ax = normalize(dFdx(vViewPosition)+1e-6), ay = normalize(cross(normal, ax)); normal = normalize(normal + ax*nx.x + ay*nx.y); }`)
        .replace('#include <emissivemap_fragment>', `vec3 sv = normalize((viewMatrix*vec4(uSunV,0.0)).xyz); vec3 nn = normalize(vNormal)*(gl_FrontFacing ? 1.0 : -1.0); float tr = max(dot(-nn, sv), 0.0);
          totalEmissiveRadiance += diffuseColor.rgb*(diffuseColor.rgb+0.08)*(tr*1.5*(1.0-uNightV*0.85))*(1.0-thick*0.85);`);
    };
    this.wings = attach(s.geometry(), wm);
  }

  /** 羽翼：飛羽、大覆羽、小覆羽三層，隨指骨張合 */
  #feathers(s, attach, pal, hero) {
    s.nextMesh(); const wc = C(pal.wing), wt = C(pal.wingTip), arm = new THREE.CatmullRomCurve3([[0.7, 2.09, 0.6], [1.7, 2.24, 0.28], [3.1, 2.26, 0.98], [3.7, 2.24, 0.98], [4.3, 2.22, 0.86]].map((p) => new THREE.Vector3(...p))), rng = mulberry32(9), seg = hero ? 6 : 3;
    const feather = (S, x, base, dir, len, wid, w0, w1, c0, c1, lift) => { const side = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), k0 = []; for (let j = 0; j <= seg; j++) { const t = j / seg, p = base.clone().addScaledVector(dir, len * t); p.y += lift - t * t * 0.12 * len; const w = wid * 0.5, col = c0.clone().lerp(c1, smooth(0.45, 0.95, t)), q = smooth(0.1, 0.7, t); for (const e of [-1, 0, 1]) { const v = p.clone().addScaledVector(side, e * w); v.y -= Math.abs(e) * 0.02; v.x *= x; k0.push(s.vert(v, [(e + 1) / 2, t], col, [...w0.map(([b, k]) => [b + S, k * (1 - q)]), ...w1.map(([b, k]) => [b + S, k * q])])); } } for (let j = 0; j < seg; j++) for (let e = 0; e < 2; e++) { const a = k0[j * 3 + e], b = a + 1, c = a + 3, d = b + 3; s.idx.push(a, c, b, b, c, d); } };
    for (const [S, x] of [['L', 1], ['R', -1]]) for (const [n, lenK, widK, lift, t0, shade] of [[hero ? 27 : 14, 1, 1, 0, 0, 1], [hero ? 25 : 12, 0.5, 0.9, 0.035, 0.01, 0.82], [hero ? 24 : 0, 0.27, 0.8, 0.065, 0.0, 0.68], [hero ? 22 : 0, 0.14, 0.75, 0.085, 0.0, 0.58]]) for (let i = 0; i < n; i++) {
      const t = t0 + (i / (n - 1)) * (1 - t0), base = arm.getPoint(t), out = smooth(0.5, 1, t), ang = lerp(-0.12, 1.36, Math.pow(out, 0.85)), dir = new THREE.Vector3(Math.sin(ang), -0.03, -Math.cos(ang)).normalize(), len = lerp(1.75, 2.55, smooth(0.1, 0.8, t)) * lenK * (0.95 + rng() * 0.1), wid = lerp(0.4, 0.34, out) * widK * (hero ? 1 : 1.9);
      const w0 = t < 0.3 ? [['w1', 1]] : t < 0.62 ? [['w2', 1]] : t < 0.75 ? [['w3', 1]] : [['f0a', 1]], w1 = t < 0.3 ? [['w1', 0.8], ['w2', 0.2]] : t < 0.55 ? [['w2', 0.6], ['f2a', 0.4]] : t < 0.7 ? [['f2a', 0.5], ['f1a', 0.5]] : t < 0.85 ? [['f1a', 0.5], ['f0a', 0.5]] : [['f0a', 0.6], ['f0b', 0.4]], v = 0.85 + rng() * 0.3;
      feather(S, x, base, dir, len, wid, w0, w1, wc.clone().multiplyScalar(shade * v), (lenK === 1 ? wt : wc.clone().lerp(wt, 0.45)).clone().multiplyScalar(v), lift);
    }
    this.wings = attach(s.geometry(), cardMaterial(featherTexture(), { rough: 0.72, trans: 0.7 }));
  }

  #insectWings(s, attach, pal) {
    s.nextMesh(); const c = C(pal.wing), t2 = C(pal.wingTip);
    for (const [S, x] of [['L', 1], ['R', -1]]) for (const [L, W, z0, sweep, y0, bone] of [[5.4, 1.35, 0.72, 0.1, 2.12, 'w1'], [4.3, 1.5, 0.28, -0.42, 2.05, 'w1']]) { const nu = 18, nv = 6, id = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = i / nu, v = j / nv, w = W * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.62) * 0.985 + 0.01), 0.62), px = 0.5 + u * L, pz = z0 + u * L * sweep * 0.9 + (0.28 - v) * w; id.push(s.vert(new THREE.Vector3(px * x, y0 + u * 0.35 - u * u * 0.3 + Math.sin(v * 9) * 0.012, pz), [u, v], c.clone().lerp(t2, u), [[bone + S, 1]])); } for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = id[i * (nv + 1) + j]; s.idx.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1); } }
    const T = insectWingTexture(); this.wings = attach(s.geometry(), new THREE.MeshPhysicalMaterial({ vertexColors: true, map: T, transparent: true, opacity: 0.92, side: THREE.DoubleSide, roughness: 0.12, iridescence: 1, iridescenceIOR: 1.5, envMapIntensity: 1.5, depthWrite: false, forceSinglePass: true })); this.wings.renderOrder = 3;
  }

  /** 毛束／絨羽：依雕塑的毛髮遮罩種在體表，繼承該點的蒙皮權重 */
  #fur(attach, g, hero, rng) {
    const kind = this.sp.sculpt.back, cfg = { fur: [hero ? 9000 : 900, 0.24, 0.11, 0.3], feather: [hero ? 4600 : 480, 0.19, 0.1, 0.2], mane: [hero ? 2100 : 300, 0.5, 0.12, 0.55] }[kind]; if (!cfg) return;
    const m = g.attributes.aMask, P = g.attributes.position, N = g.attributes.normal, CC = g.attributes.color, JI = g.attributes.skinIndex, JW = g.attributes.skinWeight, pool = []; const ey = this.lidAt ??= makeWarp(this.sp.shape)(new THREE.Vector3(0.21, 3.0, 2.62)), q = this.sp.shape.head; for (let i = 0; i < P.count; i++) if (m.getZ(i) > 0.35 && Math.hypot(Math.abs(P.getX(i)) - ey.x, P.getY(i) - ey.y, (P.getZ(i) - ey.z) * 0.6) > 0.17 * q && !(P.getZ(i) > -0.62 && P.getZ(i) < 0.95 && Math.abs(P.getX(i)) < 0.5 * this.sp.shape.girth && P.getY(i) > 1.6 + (this.sp.shape.legs - 1))) pool.push(i); // 鞍座範圍不長毛，避免穿過騎士 if (!pool.length) return;
    const [n0, L, Wd, lift] = cfg, lite = hero && assets.lowOnly, n = Math.round(n0 * (lite ? 0.3 : 1)), sm = (hero ? (lite ? 1.6 : 1) : 2.1), pos = [], nor = [], uv = [], col = [], si = [], sw = [], idx = [], p = new THREE.Vector3(), nn = new THREE.Vector3(), d = new THREE.Vector3(), sd = new THREE.Vector3(), c = new THREE.Color(), leafC = C(this.pal.leaf);
    for (let q = 0; q < n; q++) { const i = pool[Math.floor(rng() * pool.length)]; p.fromBufferAttribute(P, i); nn.fromBufferAttribute(N, i); const head = p.y > 2.6 * this.sp.shape.legs + (this.sp.shape.neck - 1) && p.z > 1.9 ? 0.55 : 1; d.set((rng() - 0.5) * 0.5, kind === 'mane' ? -0.1 : -0.55, -1); d.addScaledVector(nn, -d.dot(nn)).normalize().addScaledVector(nn, lift * (0.7 + rng() * 0.6)).normalize(); sd.crossVectors(d, nn).normalize(); const len = L * (0.7 + rng() * 0.6) * sm * head, w = Wd * (0.8 + rng() * 0.5) * sm * head * 0.5, k = pos.length / 3; c.setRGB(CC.getX(i), CC.getY(i), CC.getZ(i)).multiplyScalar(1.3 / (0.45 + 0.55 * m.getX(i))); if (kind === 'mane') c.lerp(leafC, 0.8); const v = 0.92 + rng() * 0.16;
      for (let j = 0; j < 3; j++) { const t = j / 2; for (const e of [-1, 1]) { pos.push(p.x + d.x * len * t + sd.x * w * e + nn.x * 0.004, p.y + d.y * len * t + sd.y * w * e + nn.y * 0.004 - t * t * len * 0.12, p.z + d.z * len * t + sd.z * w * e + nn.z * 0.004); nor.push(nn.x, nn.y, nn.z); uv.push((e + 1) / 2, t); const s = v * lerp(0.74, 1.1, t); col.push(c.r * s, c.g * s, c.b * s); for (let a = 0; a < 4; a++) { si.push(JI.getComponent(i, a)); sw.push(JW.getComponent(i, a)); } } } idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4, k + 3, k + 5, k + 4); }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); o.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); o.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); o.setIndex(idx);
    this.fur = attach(o, cardMaterial(kind === 'feather' ? featherTexture() : tuftTexture(), { rough: 0.85, trans: 0.35 }), false);
  }

  #tailTip(kind, at, pal) {
    this.glowMat = new THREE.MeshStandardMaterial({ color: pal.leaf, emissive: pal.glow, emissiveIntensity: 0.4, side: THREE.DoubleSide, roughness: 0.45 }); this.fan = new THREE.Group(); this.fan.position.copy(at('tail7', 0, 1.18, -5.42)); this.ribbons = [];
    const G = (geo, p = [0, 0, 0], r = [0, 0, 0], sc = [1, 1, 1], mat = this.glowMat) => { const o = new THREE.Mesh(geo, mat); o.position.set(...p); o.rotation.set(...r); o.scale.set(...sc); o.castShadow = this.hero; this.fan.add(o); return o; };
    const petal = (l, w, yaw, mat = this.glowMat, bend = 0.12) => { const h = new THREE.Group(); h.rotation.y = yaw; const m = new THREE.Mesh(leaf(l, w, bend), mat); m.rotation.x = -Math.PI / 2; m.castShadow = this.hero; h.add(m); this.fan.add(h); };
    const hornM = new THREE.MeshStandardMaterial({ color: pal.horn, roughness: 0.4, normalMap: assets.tex.hide_n }), rockM = new THREE.MeshStandardMaterial({ color: pal.leaf, roughness: 0.9, map: assets.tex.rock, normalMap: assets.tex.rock_n });
    if (kind === 'leaf') for (let i = -2; i <= 2; i++) petal(0.98 - Math.abs(i) * 0.15, 0.32, i * 0.42);
    else if (kind === 'fin') { for (const k of [-1, 1]) for (const [l, a] of [[1.25, 0.5], [0.95, 0.95]]) petal(l, 0.6, k * a); petal(0.8, 0.5, 0); }
    else if (kind === 'fluke') for (const k of [-1, 1]) { petal(1.7, 0.75, k * 1.0, new THREE.MeshPhysicalMaterial({ color: pal.wing, roughness: 0.35, clearcoat: 0.6, side: THREE.DoubleSide }), 0.05); petal(0.85, 0.4, k * 0.4); }
    else if (kind === 'blade') { for (const k of [-1, 1]) petal(0.85, 0.5, k * 0.75, new THREE.MeshStandardMaterial({ color: pal.mark, roughness: 0.6, side: THREE.DoubleSide }), 0.04); G(new THREE.ConeGeometry(0.07, 0.9, 6), [0, 0, -0.4], [-Math.PI / 2, 0, 0], [1, 1, 0.6], hornM); }
    else if (kind === 'sting') { let z = 0, y = 0; for (let i = 0; i < 5; i++) { G(new THREE.SphereGeometry(0.13 - i * 0.012, 14, 10), [0, y, z], [0, 0, 0], [1, 0.9, 1.25], this.hideFlat ??= new THREE.MeshPhysicalMaterial({ color: pal.mid, roughness: 0.5, clearcoat: 0.3 })); z -= 0.17 - i * 0.015; y += 0.03 + i * 0.035; } G(new THREE.ConeGeometry(0.06, 0.5, 8), [0, y + 0.13, z - 0.06], [-0.75, 0, 0]); }
    else if (kind === 'plume') { const m = cardMaterial(featherTexture(), { rough: 0.7, trans: 0.7, color: pal.leaf, noVC: true }), m2 = cardMaterial(featherTexture(), { rough: 0.7, trans: 0.7, color: pal.wing, noVC: true }); for (let i = -4; i <= 4; i++) for (const [l, w, q, mm] of [[1.5 - Math.abs(i) * 0.09, 0.34, 0, m], [0.75, 0.3, 0.03, m2]]) { const g = new THREE.PlaneGeometry(w, l, 2, 5); g.translate(0, l / 2, 0); const p = g.attributes.position; for (let j = 0; j < p.count; j++) p.setZ(j, -Math.pow(p.getY(j) / l, 2) * 0.22 + q); g.computeVertexNormals(); const h = new THREE.Group(); h.rotation.y = i * 0.2; const o = new THREE.Mesh(g, mm); o.rotation.x = -Math.PI / 2; o.castShadow = this.hero; h.add(o); this.fan.add(h); } }
    else if (kind === 'ribbon' || kind === 'mane') { const fur = kind === 'mane', mm = fur ? cardMaterial(tuftTexture(), { rough: 0.8, trans: 0.4, color: pal.leaf, noVC: true }) : this.glowMat; if (fur) for (let i = 0; i < 16; i++) { const g = new THREE.PlaneGeometry(0.34, 1.15, 1, 4); g.translate(0, 0.55, 0); const o = new THREE.Mesh(g, mm), h = new THREE.Group(); h.rotation.set((i % 3 - 1) * 0.22, (i - 7.5) * 0.07, i * 0.7); o.rotation.x = -Math.PI / 2; h.add(o); this.fan.add(h); } else for (const k of [-1, 1]) { let par = new THREE.Group(); par.position.x = 0.03 * k; this.fan.add(par); for (let i = 0; i < 7; i++) { const g = new THREE.Group(); if (i) g.position.z = -0.42; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.15 + Math.sin(i * 0.5) * 0.09, 0.44), mm); m.rotation.x = -Math.PI / 2; m.position.z = -0.21; g.add(m); par.add(g); this.ribbons.push({ g, i, k }); par = g; } } }
    else if (kind === 'club') { G(new THREE.IcosahedronGeometry(0.4, 3), [0, 0, -0.2], [0.3, 0.4, 0], [1.1, 0.85, 1.25], rockM); for (let i = 0; i < 9; i++) { const a = i * 0.7; G(new THREE.ConeGeometry(0.085, 0.36, 7), [Math.cos(a) * 0.42, Math.sin(a) * 0.32, -0.2 - (i % 3) * 0.14 + 0.1], [0, 0, a - Math.PI / 2], [1, 1, 1], hornM); } }
    else if (kind === 'crystal') for (let i = 0; i < 9; i++) { const a = i * 0.9, l = i ? 0.45 + (i % 3) * 0.14 : 1.1; G(new THREE.ConeGeometry(0.08, l, 5), [Math.cos(a) * 0.13 * !!i, Math.sin(a) * 0.13 * !!i, -l * 0.42], [-Math.PI / 2 + Math.sin(a) * 0.5 * !!i, 0, -Math.cos(a) * 0.6 * !!i]); }
    else if (kind === 'ring') { G(new THREE.TorusGeometry(0.42, 0.035, 8, 44), [0, 0, -0.45]); for (let i = 0; i < 3; i++) G(new THREE.ConeGeometry(0.05, 0.55, 4), [Math.cos(i * 2.094 + 1.57) * 0.42, Math.sin(i * 2.094 + 1.57) * 0.42, -0.45], [0, 0, i * 2.094]); }
    this.b.tail7.add(this.fan);
  }

  /** 鞍具依各龍種的背部輪廓取樣貼合，鞍毯與龍身共用蒙皮，不會陷入或飄起 */
  #saddle(attach) {
    const T = assets.tex, g = new THREE.Group(), P = this.srcGeo.attributes.position, JI = this.srcGeo.attributes.skinIndex, JW = this.srcGeo.attributes.skinWeight, K = this.sp.shape, z0 = -0.34, z1 = 0.6, cy = 1.58 + (K.legs - 1);
    const lea = new THREE.MeshStandardMaterial({ color: 0x3c2416, roughness: 0.66, map: T.hide, normalMap: T.hide_n }), cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, map: T.cloth_4, normalMap: T.cloth_n_4 }), iron = new THREE.MeshStandardMaterial({ color: 0x5c564c, metalness: 0.85, roughness: 0.42 });
    // 以角度 × 前後切片記錄最大半徑（只看軀幹，排除四肢與翼根）
    const NA = 25, NZ = 13, R = Array.from({ length: NZ }, () => new Float32Array(NA)), near = Array.from({ length: NZ }, () => new Int32Array(NA).fill(-1)), A0 = 1.5;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); if (z < z0 - 0.08 || z > z1 + 0.08 || y < cy - 0.1 || Math.abs(x) > 0.66 * K.girth) continue; const a = Math.atan2(x, y - cy), r = Math.hypot(x, y - cy); if (Math.abs(a) > A0 + 0.1) continue; const ia = Math.round(((a + A0) / (2 * A0)) * (NA - 1)), iz = Math.round(((z - z0) / (z1 - z0)) * (NZ - 1)); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const p = iz + u, q = ia + v; if (p >= 0 && p < NZ && q >= 0 && q < NA && r > R[p][q]) { R[p][q] = r; near[p][q] = i; } } }
    for (let u = 0; u < NZ; u++) for (let v = 0; v < NA; v++) if (!R[u][v]) { R[u][v] = R[u][NA - 1 - v] || 0.5 * K.girth; near[u][v] = near[u][NA - 1 - v] >= 0 ? near[u][NA - 1 - v] : near[6][12]; }
    const strip = (u0, u1, off, a0, a1, col, trim) => { const pos = [], uv = [], cc = [], si = [], sw = [], idx = [], N = 28, M2 = 12, c = new THREE.Color(col), e = new THREE.Color(trim); for (let i = 0; i <= M2; i++) for (let j = 0; j <= N; j++) { const u = lerp(u0, u1, i / M2) * (NZ - 1), a = lerp(a0, a1, j / N), v = ((a + A0) / (2 * A0)) * (NA - 1), iu = Math.min(NZ - 2, Math.floor(u)), iv = clamp(Math.floor(v), 0, NA - 2), fu = u - iu, fv = v - iv, r = lerp(lerp(R[iu][iv], R[iu][iv + 1], fv), lerp(R[iu + 1][iv], R[iu + 1][iv + 1], fv), fu) + off, n = near[Math.round(u)][Math.round(clamp(v, 0, NA - 1))]; pos.push(Math.sin(a) * r, cy + Math.cos(a) * r, z0 + (u / (NZ - 1)) * (z1 - z0)); uv.push(j / N * 4, i / M2 * 2); const edge = i === 0 || i === M2 || j < 2 || j > N - 2 ? e : c; cc.push(edge.r, edge.g, edge.b); for (let k = 0; k < 4; k++) { si.push(JI.getComponent(n, k)); sw.push(JW.getComponent(n, k)); } } for (let i = 0; i < M2; i++) for (let j = 0; j < N; j++) { const p = i * (N + 1) + j; idx.push(p, p + N + 1, p + 1, p + 1, p + N + 1, p + N + 2); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); o.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); o.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); o.setIndex(idx); o.computeVertexNormals(); return o; };
    const lea2 = lea.clone(); lea2.vertexColors = true; lea2.color.set(0xffffff); lea2.side = THREE.DoubleSide;
    this.tack = [attach(strip(0, 1, 0.03, -1.05, 1.05, 0x1e2a36, 0x7a5a2a), cloth), attach(strip(0.72, 0.84, 0.045, -1.48, 1.48, 0x3c2416, 0x2a180e), lea2), attach(strip(0.16, 0.27, 0.045, -1.48, 1.48, 0x3c2416, 0x2a180e), lea2)];
    // 座墊、前橋、後橋與踏板；高度取背脊實際高度
    let top = 0; for (let u = 3; u <= 9; u++) top = Math.max(top, cy + R[u][12]); this.seatY = top + 0.2;
    const add = (geo, m, p, r = [0, 0, 0], sc = [1, 1, 1]) => { const o = new THREE.Mesh(geo, m); o.position.set(...p); o.rotation.set(...r); o.scale.set(...sc); o.castShadow = o.receiveShadow = true; g.add(o); return o; }, y = top + 0.03;
    const pad = new THREE.SphereGeometry(0.3, 26, 16), pp = pad.attributes.position; for (let i = 0; i < pp.count; i++) { const z = pp.getZ(i) / 0.3; pp.setY(i, pp.getY(i) * 0.5 + z * z * 0.13); } pad.computeVertexNormals(); add(pad, lea, [0, y + 0.04, 0.12], [0, 0, 0], [0.72, 1, 1.45]);
    add(new THREE.CapsuleGeometry(0.05, 0.2, 6, 14), lea, [0, y + 0.17, 0.5], [0, 0, Math.PI / 2]); add(new THREE.CapsuleGeometry(0.06, 0.24, 6, 14), lea, [0, y + 0.15, -0.27], [0.2, 0, Math.PI / 2]);
    for (const x of [1, -1]) add(new THREE.SphereGeometry(0.17, 18, 12), lea, [0.27 * x, y - 0.04, 0.28], [0.1, 0, -0.75 * x], [1, 0.3, 1.25]);
    g.position.copy(this.sb.rest.spine).negate(); this.b.spine.add(g); this.saddle = { get visible() { return g.visible; }, set visible(v) { g.visible = v; for (const m of this.t) m.visible = v; }, t: this.tack, position: g.position, scale: g.scale }; this.saddle.visible = false;
  }

  dispose() { this.root.removeFromParent(); this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }

  /**
   * a: { fly 0..1, speed, flap 0..1(力道), glide, turn -1..1, climb -1..1, lookYaw, lookPitch, crouch, alert, jaw, sleep, roll }
   */
  update(dt, a) {
    this.t += dt;
    const P = this.pose, t = this.t, fly = a.fly ?? 0, sp = a.speed ?? 0;
    P.clear();
    this.fold = damp(this.fold, fly > 0.5 ? 0 : 1 - Math.max((a.alert ?? 0) * 0.4, a.spread ?? 0), a.spread ? 9 : 5, dt);
    const F = this.fold;
    const breath = Math.sin(t * 1.7);
    const turn = a.turn ?? 0;
    this.jaw = damp(this.jaw, a.jaw ?? 0, 12, dt);
    this.lookYaw = damp(this.lookYaw, clamp(a.lookYaw ?? 0, -1.5, 1.5), 5, dt);
    this.lookPitch = damp(this.lookPitch, clamp(a.lookPitch ?? 0, -0.8, 0.8), 5, dt);

    // ---- 拍翼 ----
    const power = a.flap ?? 0, wf = Math.max(fly, (a.spread ?? 0) * 0.75);
    this.flapPhase += dt * (this.insect ? 42 : lerp(2.0, 9.5, power)) * (wf > 0.5 ? 1 : 0.3);
    const ph = this.flapPhase, amp = wf * (this.insect ? 0.42 : lerp(0.07, 0.72, smooth(0, 0.6, power)));
    const beat = Math.sin(ph) + 0.18 * Math.sin(2 * ph), lag = Math.sin(ph - 0.75), lag2 = Math.sin(ph - 1.35);
    this.downbeat = Math.cos(ph) < 0 && power > 0.2 ? power : 0;
    const dive = clamp(-(a.climb ?? 0)) * fly * smooth(28, 55, sp);
    for (const [S, x] of [['L', 1], ['R', -1]]) {
      const bank = turn * x * 0.1;
      const up = beat * amp + fly * 0.1 + (a.spread ?? 0) * 0.32 + bank;
      const sweep = dive * 0.75;
      P.set('w1' + S, 0.05 * fly - lag * amp * 0.25, (F * 1.06 + sweep * 0.8) * x, (lerp(up, (this.wyvern ? 0.9 : 1.02) + breath * 0.012, F)) * x);
      P.set('w2' + S, 0, (-F * 1.78 - sweep * 1.25) * x, lerp(lag * amp * 0.55 - fly * 0.06, 0.05, F) * x);
      P.set('w3' + S, 0, (F * (1.52 - Math.max(0, this.sp.shape.chord - 1) * 0.55) + sweep * 0.75) * x, lerp(lag2 * amp * 0.5 - fly * 0.05, 0.05, F) * x);
      const fanIn = [0.8, 0.42, 0.02];
      for (let i = 0; i < 3; i++) {
        P.set(`f${i}a${S}`, 0, (F * fanIn[i] + sweep * fanIn[i] * 0.35) * x, (lag2 * amp * 0.28) * x);
        P.set(`f${i}b${S}`, 0, 0, (lerp(lag2 * amp * 0.42 + Math.sin(t * 7 + i * 1.3) * 0.022 * smooth(10, 40, sp) * fly, -0.08, F)) * x);
      }
    }

    // ---- 頸、頭 ----
    const ly = this.lookYaw, lp = this.lookPitch, crouch = a.crouch ?? 0;
    const nb = fly * 0.36 + (1 - fly) * 0.3 + crouch * 0.38;
    P.set('neck1', nb + breath * 0.012 - lp * 0.15, ly * 0.22 + turn * fly * 0.12, 0);
    P.set('neck2', nb * 0.55 - lp * 0.15, ly * 0.26 + turn * fly * 0.12, 0);
    P.set('neck3', -nb * 0.5 - lp * 0.2, ly * 0.26, 0);
    P.set('head', -nb * 1.15 - lp * 0.5 + beat * amp * 0.08, ly * 0.3, (a.tilt ?? 0) - turn * fly * 0.12);
    P.set('jaw', this.jaw * 0.62 - 0.05 + breath * 0.02);
    if (a.sleep) { P.set('neck1', 0.9, 0.5); P.set('neck2', 0.5, 0.5); P.set('neck3', -0.3, 0.3); P.set('head', -0.55, 0.2); }

    // ---- 尾 ----
    for (let i = 1; i <= 7; i++) {
      const w = Math.sin(t * (1.5 + sp * 0.025) - i * 0.62);
      P.set('tail' + i, fly * (0.02 - (a.climb ?? 0) * 0.05 + Math.sin(ph - i * 0.55) * amp * 0.07) + (1 - fly) * (i < 3 ? 0.1 : -0.075), w * lerp(0.085, this.wingless ? 0.2 : 0.04, fly) - turn * fly * 0.085, 0);
    }
    if (this.wingless) { const q = fly * 0.16; P.addTo('neck1', Math.sin(t * 2.4) * q, Math.sin(t * 1.9) * q); P.addTo('neck2', 0, Math.sin(t * 1.9 + 0.6) * q); P.addTo('head', 0, -Math.sin(t * 1.9 + 0.3) * q * 1.4); }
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
    this.b.hips.position.y = damp(this.b.hips.position.y, this.b.hips.userData.rest.y + hop - crouch * 0.28 - (a.sleep ? 0.75 : 0) - beat * amp * 0.16, 16, dt);
    if (a.sleep) for (const S of ['L', 'R']) { P.set('fa' + S, -1.1); P.set('fb' + S, 1.9); P.set('fc' + S, -0.8); P.set('ha' + S, -1.0); P.set('hb' + S, 1.6); P.set('hc' + S, -0.6); }
    P.apply(dt, 15);

    for (const r of this.ribbons) r.g.rotation.set(Math.sin(t * 3.1 - r.i * 0.75 + r.k) * (0.12 + fly * 0.06) + (1 - fly) * (r.i ? -0.02 : -0.25), Math.sin(t * 2.3 - r.i * 0.6) * 0.16 + (r.i ? 0 : r.k * 0.2), 0);
    if (this.halo) this.halo.rotation.z = t * 0.35;

    // ---- 眨眼 ----
    this.blinkT -= dt;
    if (this.blinkT < -0.16) this.blinkT = 1.8 + Math.random() * 3.5;
    const bl = a.sleep ? 1 : this.blinkT < 0 ? 1 : (a.squint ?? 0.12);
    for (const l of this.lids) l.rotation.x = damp(l.rotation.x, lerp(-0.42, 1.2, bl), 30, dt);
    this.glowMat.emissiveIntensity = damp(this.glowMat.emissiveIntensity, (a.glow ?? 0.7) * 0.6 * (1 + 0.15 * Math.sin(t * 3)), 8, dt);
  }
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
  for (let i = 0; i < 130; i++) { const a = (i / 130) * 6.283 + Math.sin(i * 7) * 0.05; x.strokeStyle = i % 3 ? `rgba(60,25,0,${0.15 + (i % 5) * 0.06})` : 'rgba(255,240,190,.16)'; x.beginPath(); x.moveTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24); x.lineTo(cx + Math.cos(a) * 66, cy + Math.sin(a) * 66); x.stroke(); }
  x.fillStyle = '#050304'; x.beginPath(); x.ellipse(cx, cy, 20, 50, 0, 0, 7); x.fill();
    const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (eyeCache[color] = t);
}

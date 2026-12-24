import * as THREE from 'three';
import { damp } from '../core/noise.js';

const V = (a) => new THREE.Vector3(...a);

/**
 * 程序化角色建模工具：以「骨架 + 放樣管」產生單一 SkinnedMesh。
 * 所有骨頭的綁定姿勢旋轉皆為 0，因此 rotation.x/y/z 就是模型空間的俯仰/偏航/翻滾。
 */
export class SkinBuilder {
  /** warp：可選的體型變形函式，同時套用在骨架與頂點，讓同一套骨架長出不同體型 */
  constructor(warp = (p) => p) {
    this.warp = warp;
    this.bones = []; this.map = {}; this.rest = {};
    this.pos = []; this.uv = []; this.col = []; this.si = []; this.sw = []; this.idx = []; this.seams = []; this.fixedN = new Map();
  }

  bone(name, p, parent) {
    const b = new THREE.Bone();
    b.name = name;
    this.rest[name] = this.warp(V(p));
    b.position.copy(this.rest[name]);
    if (parent) { b.position.sub(this.rest[parent]); this.map[parent].add(b); }
    b.userData.i = this.bones.length;
    b.userData.rest = b.position.clone();
    this.bones.push(b);
    this.map[name] = b;
    return b;
  }

  vert(q, uv, c, weights) {
    const p = this.warp(q.clone());
    this.pos.push(p.x, p.y, p.z); this.uv.push(uv[0], uv[1]); this.col.push(c.r, c.g, c.b);
    const w = weights.filter((x) => x[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const s = w.reduce((n, x) => n + x[1], 0) || 1;
    for (let i = 0; i < 4; i++) { this.si.push(w[i] ? this.map[w[i][0]].userData.i : 0); this.sw.push(w[i] ? w[i][1] / s : 0); }
    return this.pos.length / 3 - 1;
  }

  /** st: [{p, rx, ry, w:{bone:weight}}]；color(angle, t, point) */
  loft(st, { radial = 12, sub = 3, color, ref = [1, 0, 0], uvRep = 6, uvLen = 2.2, cap = true } = {}) {
    const curve = new THREE.CatmullRomCurve3(st.map((s) => V(s.p)), false, 'centripetal');
    const n = (st.length - 1) * sub, side0 = V(ref), rings = [];
    let len = 0, prev = null;
    for (let i = 0; i <= n; i++) {
      const f = (i / n) * (st.length - 1), k = Math.min(Math.floor(f), st.length - 2), t = f - k;
      const e = t * t * (3 - 2 * t);
      const A = st[k], B = st[k + 1];
      const c = curve.getPoint(f / (st.length - 1));
      const T = curve.getTangent(f / (st.length - 1)).normalize();
      const up = T.clone().cross(side0).normalize(), side = up.clone().cross(T).normalize();
      const rx = A.rx + (B.rx - A.rx) * e, ry = (A.ry ?? A.rx) + ((B.ry ?? B.rx) - (A.ry ?? A.rx)) * e;
      const w = {};
      for (const [b, x] of Object.entries(A.w)) w[b] = (w[b] || 0) + x * (1 - e);
      for (const [b, x] of Object.entries(B.w)) w[b] = (w[b] || 0) + x * e;
      if (prev) len += c.distanceTo(prev);
      prev = c;
      const ring = [];
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const p = c.clone().addScaledVector(side, Math.cos(a) * rx).addScaledVector(up, Math.sin(a) * ry);
        ring.push(this.vert(p, [(j / radial) * uvRep, len * uvLen], color(a, i / n, p), Object.entries(w)));
      }
      this.seams.push([ring[0], ring[radial]]);
      rings.push({ ring, c, w });
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < radial; j++) {
      const a = rings[i].ring[j], b = rings[i].ring[j + 1], c = rings[i + 1].ring[j], d = rings[i + 1].ring[j + 1];
      this.idx.push(a, b, c, b, d, c);
    }
    if (cap) for (const [r, flip] of [[rings[0], true], [rings[n], false]]) {
      const c = this.vert(r.c, [0, 0], color(Math.PI / 2, flip ? 0 : 1, r.c), Object.entries(r.w));
      for (let j = 0; j < radial; j++) flip ? this.idx.push(c, r.ring[j + 1], r.ring[j]) : this.idx.push(c, r.ring[j], r.ring[j + 1]);
    }
    return this;
  }

  /** 把現成幾何體剛性綁在一根骨頭上 */
  add(geo, bone, color, m) {
    const g = geo.index ? geo : geo;
    if (m) g.applyMatrix4(m);
    const p = g.attributes.position, uv = g.attributes.uv, base = this.pos.length / 3, v = new THREE.Vector3();
    g.computeVertexNormals();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      this.vert(v, uv ? [uv.getX(i) * 2, uv.getY(i) * 2] : [0, 0], typeof color === 'function' ? color(v) : color, [[bone, 1]]);
      this.fixedN.set(base + i, new THREE.Vector3().fromBufferAttribute(g.attributes.normal, i));
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    return this;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    const n = g.attributes.normal;
    for (const [a, b] of this.seams) {
      const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
    }
    for (const [i, v] of this.fixedN) n.setXYZ(i, v.x, v.y, v.z);
    return g;
  }

  /** 清掉網格資料但保留骨架，用來再做一張共用骨架的網格（例如翼膜） */
  nextMesh() {
    this.pos = []; this.uv = []; this.col = []; this.si = []; this.sw = []; this.idx = []; this.seams = []; this.fixedN = new Map();
  }
}

/** 姿勢混合器：每幀設定目標旋轉，再平滑趨近 */
export class Poser {
  constructor(map) {
    this.map = map; this.t = {};
    for (const k in map) this.t[k] = [0, 0, 0];
  }
  clear() { for (const k in this.t) this.t[k].fill(0); }
  set(k, x = 0, y = 0, z = 0) { const t = this.t[k]; t[0] = x; t[1] = y; t[2] = z; }
  addTo(k, x = 0, y = 0, z = 0) { const t = this.t[k]; t[0] += x; t[1] += y; t[2] += z; }
  apply(dt, k = 14) {
    for (const n in this.t) {
      const r = this.map[n].rotation, t = this.t[n];
      r.set(damp(r.x, t[0], k, dt), damp(r.y, t[1], k, dt), damp(r.z, t[2], k, dt));
    }
  }
}


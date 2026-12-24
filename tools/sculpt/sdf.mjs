// 有號距離場雕塑：以圓錐膠囊、橢球等「肌肉」平滑融合，再用 surface nets 轉成網格
import { writeFileSync } from 'node:fs';
const { sqrt, abs, min, max, exp, hypot, floor, sin, cos } = Math;

function hash(x, y, z) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ 1274126177; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function n3(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z), a = x - i, b = y - j, c = z - k, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), w = c * c * (3 - 2 * c), L = (p, q, t) => p + (q - p) * t;
  return L(L(L(hash(i, j, k), hash(i + 1, j, k), u), L(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v), L(L(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), L(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w);
}

export class Sculpt {
  constructor() { this.p = []; this.neg = []; this.disp = null; }
  /** o: { b 骨頭, k 融合半徑, m 材質遮罩 {horn, accent, mouth, fur, region}, flat [sx,sy,sz] } */
  #push(t, o, bb) { const q = { ...t, bone: o.b, k: o.k ?? 0.08, m: o.m ?? {}, bb, x: t.x ?? 0 }; (o.neg ? this.neg : this.p).push(q); return this; }
  /** 圓錐膠囊；自動左右對稱（只在 x>=0 計算） */
  cap(a, b, ra, rb, o) { const r = max(ra, rb); const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2 || 1e-6; return this.#push({ t: 0, a, d: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2, ra, rb, rr: (ra + rb) / 2 }, o, [min(a[0], b[0]) - r, min(a[1], b[1]) - r, min(a[2], b[2]) - r, max(a[0], b[0]) + r, max(a[1], b[1]) + r, max(a[2], b[2]) + r]); }
  ell(c, r, o) { const R = max(...r), e = o.rot ?? [0, 0, 0], cx = cos(e[0]), sx = sin(e[0]), cy = cos(e[1]), sy = sin(e[1]), cz = cos(e[2]), sz = sin(e[2]); // 世界→局部（Rx·Ry·Rz 的轉置）
    const M = [cy * cz, sx * sy * cz + cx * sz, -cx * sy * cz + sx * sz, -cy * sz, -sx * sy * sz + cx * cz, cx * sy * sz + sx * cz, sy, -sx * cy, cx * cy]; return this.#push({ t: 1, a: c, r, M, rr: (r[0] + r[1] + r[2]) / 3 }, o, [c[0] - R, c[1] - R, c[2] - R, c[0] + R, c[1] + R, c[2] + R]); }
  chain(pts, rs, bones, o = {}) { for (let i = 0; i < pts.length - 1; i++) this.cap(pts[i], pts[i + 1], rs[i], rs[i + 1], { ...o, b: Array.isArray(bones) ? bones[i] : bones }); return this; }

  static dist(q, x, y, z) {
    if (q.t === 0) { const px = x - q.a[0], py = y - q.a[1], pz = z - q.a[2]; let h = (px * q.d[0] + py * q.d[1] + pz * q.d[2]) / q.l2; h = h < 0 ? 0 : h > 1 ? 1 : h; const ex = px - q.d[0] * h, ey = py - q.d[1] * h, ez = pz - q.d[2] * h; return sqrt(ex * ex + ey * ey + ez * ez) - (q.ra + (q.rb - q.ra) * h); }
    const px = x - q.a[0], py = y - q.a[1], pz = z - q.a[2], M = q.M, lx = M[0] * px + M[1] * py + M[2] * pz, ly = M[3] * px + M[4] * py + M[5] * pz, lz = M[6] * px + M[7] * py + M[8] * pz, [a, b, c] = q.r;
    const k0 = sqrt((lx / a) ** 2 + (ly / b) ** 2 + (lz / c) ** 2), k1 = sqrt((lx / (a * a)) ** 2 + (ly / (b * b)) ** 2 + (lz / (c * c)) ** 2); return k0 < 1e-6 ? -min(a, b, c) : (k0 * (k0 - 1)) / k1;
  }
  eval(x, y, z, P = this.p, N = this.neg) {
    x = abs(x); let d = 1e3;
    for (let i = 0; i < P.length; i++) { const q = P[i], e = Sculpt.dist(q, x, y, z), k = q.k, h = max(k - abs(d - e), 0) / k; d = min(d, e) - h * h * k * 0.25; }
    for (let i = 0; i < N.length; i++) { const q = N[i], e = -Sculpt.dist(q, x, y, z), k = q.k, h = max(k - abs(d - e), 0) / k; d = max(d, e) + h * h * k * 0.25; }
    return this.disp ? d + this.disp(x, y, z, d) : d;
  }

  /** 非均勻網格 surface nets。axes: 三個座標陣列（X 需左右對稱） */
  mesh(axes) {
    const [X, Y, Z] = axes, nx = X.length, ny = Y.length, nz = Z.length, F = new Float32Array(nx * ny * nz).fill(1), id = (i, j, k) => (k * ny + j) * nx + i, B = 6, half = floor(nx / 2);
    // 分區塊剔除：只計算可能碰到表面的格子
    for (let k0 = 0; k0 < nz; k0 += B) for (let j0 = 0; j0 < ny; j0 += B) for (let i0 = half; i0 < nx; i0 += B) {
      const i1 = min(i0 + B, nx) - 1, j1 = min(j0 + B, ny) - 1, k1 = min(k0 + B, nz) - 1, pad = 0.2, lo = [X[i0] - pad, Y[j0] - pad, Z[k0] - pad], hi = [X[i1] + pad, Y[j1] + pad, Z[k1] + pad];
      const f = (q) => q.bb[0] < hi[0] && q.bb[3] > lo[0] && q.bb[1] < hi[1] && q.bb[4] > lo[1] && q.bb[2] < hi[2] && q.bb[5] > lo[2], P = this.p.filter(f); if (!P.length) continue; const N = this.neg.filter(f);
      for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const v = this.eval(X[i], Y[j], Z[k], P, N); F[id(i, j, k)] = v; F[id(nx - 1 - i, j, k)] = v; }
    }
    const V = [], map = new Int32Array(nx * ny * nz).fill(-1), I = [];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let mask = 0; const c = []; for (let n = 0; n < 8; n++) { const v = F[id(i + (n & 1), j + ((n >> 1) & 1), k + (n >> 2))]; c.push(v); if (v < 0) mask |= 1 << n; } if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, m = 0; for (let a = 0; a < 8; a++) for (const s of [1, 2, 4]) if (!(a & s)) { const b = a | s; if ((c[a] < 0) !== (c[b] < 0)) { const t = c[a] / (c[a] - c[b]); sx += (a & 1) + (s === 1 ? t : 0); sy += ((a >> 1) & 1) + (s === 2 ? t : 0); sz += (a >> 2) + (s === 4 ? t : 0); m++; } }
      map[id(i, j, k)] = V.length / 3; V.push(X[i] + (X[i + 1] - X[i]) * (sx / m), Y[j] + (Y[j + 1] - Y[j]) * (sy / m), Z[k] + (Z[k + 1] - Z[k]) * (sz / m));
    }
    const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; const D = (p, q) => (V[p * 3] - V[q * 3]) ** 2 + (V[p * 3 + 1] - V[q * 3 + 1]) ** 2 + (V[p * 3 + 2] - V[q * 3 + 2]) ** 2; const T = D(a, c) < D(b, d) ? [a, b, c, a, c, d] : [a, b, d, b, c, d]; if (f) I.push(T[0], T[2], T[1], T[3], T[5], T[4]); else I.push(...T); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = F[id(i, j, k)] < 0;
      if (s !== F[id(i + 1, j, k)] < 0) quad(map[id(i, j - 1, k - 1)], map[id(i, j, k - 1)], map[id(i, j, k)], map[id(i, j - 1, k)], !s);
      if (s !== F[id(i, j + 1, k)] < 0) quad(map[id(i - 1, j, k - 1)], map[id(i - 1, j, k)], map[id(i, j, k)], map[id(i, j, k - 1)], !s);
      if (s !== F[id(i, j, k + 1)] < 0) quad(map[id(i - 1, j - 1, k)], map[id(i, j - 1, k)], map[id(i, j, k)], map[id(i - 1, j, k)], !s); }
    // 去除過細尖端斷裂產生的碎片，只留大塊連通網格
    const par = Int32Array.from({ length: V.length / 3 }, (_, i) => i), root = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }; for (let i = 0; i < I.length; i += 3) { par[root(I[i])] = root(I[i + 1]); par[root(I[i + 1])] = root(I[i + 2]); }
    const cnt = new Map(); for (let i = 0; i < par.length; i++) { const a = root(i); cnt.set(a, (cnt.get(a) ?? 0) + 1); } const re = new Int32Array(par.length).fill(-1), V2 = [], I2 = []; for (let i = 0; i < par.length; i++) if (cnt.get(root(i)) > 160) { re[i] = V2.length / 3; V2.push(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]); } for (let i = 0; i < I.length; i += 3) if (re[I[i]] >= 0) I2.push(re[I[i]], re[I[i + 1]], re[I[i + 2]]);
    return this.#finish(V2, I2);
  }
  grad(x, y, z, e = 0.004) { const a = this.eval(x + e, y, z) - this.eval(x - e, y, z), b = this.eval(x, y + e, z) - this.eval(x, y - e, z), c = this.eval(x, y, z + e) - this.eval(x, y, z - e), l = hypot(a, b, c) || 1; return [a / l, b / l, c / l]; }
  /** 貼合等值面、計算環境遮蔽、曲率、蒙皮權重與材質遮罩 */
  #finish(V, I) {
    const n = V.length / 3, out = { pos: new Float32Array(V), idx: I, ao: new Float32Array(n), curv: new Float32Array(n), nor: new Float32Array(n * 3), w: [], mask: { horn: new Float32Array(n), accent: new Float32Array(n), mouth: new Float32Array(n), fur: new Float32Array(n), a: new Float32Array(n), b: new Float32Array(n) } }, P = out.pos;
    for (let i = 0; i < n; i++) {
      let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; const ax = abs(x) + 1e-9, pad = 0.35, near = this.p.filter((q) => ax > q.bb[0] - pad && ax < q.bb[3] + pad && y > q.bb[1] - pad && y < q.bb[4] + pad && z > q.bb[2] - pad && z < q.bb[5] + pad), ng = this.neg.filter((q) => ax > q.bb[0] - pad && ax < q.bb[3] + pad && y > q.bb[1] - pad && y < q.bb[4] + pad && z > q.bb[2] - pad && z < q.bb[5] + pad), E = (a, b, c) => this.eval(a, b, c, near, ng);
      let g; const e = 0.005, G = () => { const a = E(x + e, y, z) - E(x - e, y, z), b = E(x, y + e, z) - E(x, y - e, z), c = E(x, y, z + e) - E(x, y, z - e), l = hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };
      for (let it = 0; it < 2; it++) { g = G(); const d = max(-0.015, min(0.015, E(x, y, z))); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; } g = G(); P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; out.nor.set(g, i * 3);
      let occ = 0, wt = 1; for (const h of [0.02, 0.05, 0.1, 0.18, 0.3]) { occ += max(0, h - E(x + g[0] * h, y + g[1] * h, z + g[2] * h)) / h * wt; wt *= 0.75; } out.ao[i] = max(0, 1 - occ * 0.42);
      const s = 0.022; out.curv[i] = max(-1, min(1, (E(x + s, y, z) + E(x - s, y, z) + E(x, y + s, z) + E(x, y - s, z) + E(x, y, z + s) + E(x, y, z - s) - 6 * E(x, y, z)) / s * 0.8));
      const W = {}, ds = near.map((q) => Sculpt.dist(q, abs(x), y, z)), dm = min(...ds); let ms = 0; const M = { horn: 0, accent: 0, mouth: 0, fur: 0, a: 0, b: 0 };
      near.forEach((q, j) => { const sg = 0.02 + q.rr * 0.16, w = exp(-(ds[j] - dm) / sg); if (w > 0.01) { const b = q.bone.endsWith('*') ? q.bone.slice(0, -1) + (x >= 0 ? 'L' : 'R') : q.bone; W[b] = (W[b] ?? 0) + w; } const v = exp(-(ds[j] - dm) / (q.m.soft ?? 0.007)); ms += v; for (const k in q.m) if (k in M) M[k] += v * q.m[k]; });
      ng.forEach((q) => { if (q.m.mouth && abs(Sculpt.dist(q, abs(x), y, z)) < (q.m.w ?? 0.014)) M.mouth = ms * q.m.mouth; }); for (const k in M) out.mask[k][i] = M[k] / (ms || 1); out.w.push(W);
    }
    return out;
  }
}
/** 非均勻座標軸：segs = [[起, 迄, 間距], ...]；mirror 會產生左右對稱軸 */
export function axis(segs, mirror) { const a = []; for (const [s, e, d] of segs) { const n = Math.max(1, Math.round((e - s) / d)); for (let i = 0; i < n; i++) a.push(s + ((e - s) * i) / n); } a.push(segs.at(-1)[1]); if (!mirror) return a; const h = a.map((v) => v + segs[0][2] / 2); return [...h.map((v) => -v).reverse(), ...h]; }

/** 輸出含骨架的標準 glTF 2.0（.glb），Blender 可直接開啟 */
export function writeGlb(path, m, bones, warp, name) {
  const n = m.pos.length / 3, bi = Object.fromEntries(bones.map((b, i) => [b[0], i])), pos = new Float32Array(n * 3), J = new Uint8Array(n * 4), W = new Uint8Array(n * 4), c = new Uint8Array(n * 4), c2 = new Uint8Array(n * 4), u8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255))), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) {
    const p = warp({ x: m.pos[i * 3], y: m.pos[i * 3 + 1], z: m.pos[i * 3 + 2], set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }), a = [p.x, p.y, p.z]; pos.set(a, i * 3); a.forEach((v, k) => { mn[k] = Math.min(mn[k], Math.fround(v)); mx[k] = Math.max(mx[k], Math.fround(v)); });
    const w = Object.entries(m.w[i]).sort((x, y) => y[1] - x[1]).slice(0, 4), s = w.reduce((q, x) => q + x[1], 0); let left = 255; w.forEach(([b, v], k) => { if (!(b in bi)) throw new Error('未知骨頭 ' + b); J[i * 4 + k] = bi[b]; const q = k === w.length - 1 ? left : Math.min(left, Math.round((v / s) * 255)); W[i * 4 + k] = q; left -= q; }); if (left && w.length) W[i * 4] += left * (w.length < 4 ? 0 : 0);
    c.set([u8(m.ao[i]), u8(m.mask.a[i]), u8(m.mask.horn[i]), u8(m.mask.accent[i])], i * 4); c2.set([u8(m.mask.mouth[i]), u8(m.mask.fur[i]), u8(m.curv[i] * 0.5 + 0.5), u8(m.mask.b[i])], i * 4);
  }
  const idx = n < 65536 ? new Uint16Array(m.idx) : new Uint32Array(m.idx), rest = bones.map((b) => { const p = warp({ x: b[1][0], y: b[1][1], z: b[1][2], set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }); return [p.x, p.y, p.z]; }), ibm = new Float32Array(bones.length * 16); rest.forEach((r, i) => ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -r[0], -r[1], -r[2], 1], i * 16));
  const parts = [pos, J, W, c, c2, ibm, idx], views = [], acc = [], bufs = []; let off = 0; const add = (arr, target, type, comp, count, extra = {}) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (b.length % 4)) % 4; views.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(target ? { target } : {}) }); acc.push({ bufferView: views.length - 1, componentType: comp, count, type, ...extra }); bufs.push(b, Buffer.alloc(pad)); off += b.length + pad; };
  add(pos, 34962, 'VEC3', 5126, n, { min: mn, max: mx }); add(J, 34962, 'VEC4', 5121, n); add(W, 34962, 'VEC4', 5121, n, { normalized: true }); add(c, 34962, 'VEC4', 5121, n, { normalized: true }); add(c2, 34962, 'VEC4', 5121, n, { normalized: true }); add(ibm, 0, 'MAT4', 5126, bones.length); add(idx, 34963, 'SCALAR', n < 65536 ? 5123 : 5125, idx.length);
  const nodes = bones.map((b, i) => { const p = b[2] ? rest[bi[b[2]]] : [0, 0, 0], ch = bones.map((q, j) => (q[2] === b[0] ? j : -1)).filter((j) => j >= 0); return { name: b[0], translation: rest[i].map((v, k) => v - p[k]), ...(ch.length ? { children: ch } : {}) }; }); nodes.push({ name, mesh: 0, skin: 0 });
  const json = { asset: { version: '2.0', generator: 'dragon-rider sculpt' }, scene: 0, scenes: [{ nodes: [0, nodes.length - 1] }], nodes, meshes: [{ name, primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2, COLOR_0: 3, _MASK: 4 }, indices: 6, material: 0 }] }], materials: [{ name: 'skin', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.6 } }], skins: [{ joints: bones.map((_, i) => i), inverseBindMatrices: 5, skeleton: 0 }], accessors: acc, bufferViews: views, buffers: [{ byteLength: off }] };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]); const bin = Buffer.concat(bufs), h = Buffer.alloc(20); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + bin.length, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16); const h2 = Buffer.alloc(8); h2.writeUInt32LE(bin.length, 0); h2.writeUInt32LE(0x004e4942, 4); writeFileSync(path, Buffer.concat([h, js, h2, bin])); return { verts: n, tris: idx.length / 3, kb: Math.round((28 + js.length + bin.length) / 1024) };
}

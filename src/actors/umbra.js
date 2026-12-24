import * as THREE from 'three';
import { U } from '../core/shared.js';
import { noise2, lerp } from '../core/noise.js';

/** 蝕影材質：紫黑外殼 + 流動裂紋；受擊閃白、冰凍轉藍 */
export function umbraMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x1c1428, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide });
  m.userData.u = { uHit: { value: 0 }, uIce: { value: 0 }, uCrack: { value: new THREE.Color(1.6, 0.22, 1.1) } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, m.userData.u, { uNoise: U.uNoise, uTime: U.uTime });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; uniform float uHit, uIce, uTime; uniform vec3 uCrack; uniform sampler2D uNoise;')
      .replace('#include <emissivemap_fragment>', `
        float n = texture2D(uNoise, vOP.xy*0.11 + vOP.z*0.07).r*0.6 + texture2D(uNoise, vOP.zy*0.2 + 0.3).b*0.4;
        float crack = smoothstep(0.028, 0.0, abs(n - 0.5 - 0.03*sin(uTime*1.4)));
        float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal))), 3.0);
        totalEmissiveRadiance += uCrack*(crack*1.3 + rim*0.16)*(1.0-uIce) + vec3(0.25,0.75,1.2)*uIce*(0.35+rim) + vec3(0.55,0.32,0.5)*uHit;`);
  };
  return m;
}
const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.7, 2.2) });
const mesh = (g, m, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => { const o = new THREE.Mesh(g, m); o.position.set(...p); o.rotation.set(...r); o.scale.set(...s); o.castShadow = true; return o; };
function rough(g, amt, seed) {
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + (noise2(v.x * 1.1 + 20, v.y * 1.3 + v.z * 0.9 + 20, seed) - 0.5) * amt); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
function wingGeo(x) {
  const pts = [[0, 0, 0.7], [2.6, 0.5, 1.2], [5.4, 0.2, 0.1], [4.2, 0, -1.2], [3.1, 0.1, -0.7], [2.2, 0, -1.9], [1.3, 0, -1.0], [0, 0, -1.2]], p = [], idx = [];
  for (const [a, b, c] of pts) p.push(a * x, b, c);
  for (let i = 1; i < pts.length - 1; i++) idx.push(0, i, i + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); const n = g.toNonIndexed(); n.computeVertexNormals(); return n;
}

/** 蝕翼：四翼暗影 */
export function makeWing() {
  const g = new THREE.Group(), m = umbraMaterial(), fl = [];
  g.add(mesh(rough(new THREE.IcosahedronGeometry(1, 2), 0.5, 3), m, [0, 0, 0], [0, 0, 0], [0.8, 0.75, 1.7]), mesh(new THREE.ConeGeometry(0.45, 2.6, 7), m, [0, 0.1, -2.4], [-Math.PI / 2, 0, 0]));
  for (const x of [1, -1]) {
    g.add(mesh(new THREE.ConeGeometry(0.16, 1.3, 6), m, [0.42 * x, 0.75, 1.0], [-0.7, 0, -0.35 * x]), mesh(new THREE.SphereGeometry(0.17, 10, 8), coreMat, [0.38 * x, 0.22, 1.42]));
    for (const [z, s, ph] of [[0.4, 1, 0], [-0.9, 0.62, 1]]) { const h = new THREE.Group(); h.position.set(0.45 * x, 0.25, z); h.scale.setScalar(s); h.add(mesh(wingGeo(x), m)); g.add(h); fl.push([h, x, ph]); }
  }
  g.add(mesh(new THREE.OctahedronGeometry(0.34), coreMat, [0, -0.62, 0.3]));
  return { g, m, r: 2.4, tick: (t, e) => { for (const [h, x, p] of fl) h.rotation.z = Math.sin(t * 9 - p * 1.2) * 0.75 * x; g.rotation.z = e.bank || 0; } };
}
/** 棘燈：懸浮的刺殼燈籠 */
export function makeLamp() {
  const g = new THREE.Group(), m = umbraMaterial(), arms = [];
  g.add(mesh(new THREE.LatheGeometry([[0, 2.6], [0.9, 2.3], [2.2, 1.2], [2.6, 0.1], [2.1, -0.4], [1.7, 0], [1.2, 0.8], [0, 1.1]].map((p) => new THREE.Vector2(...p)), 14), m));
  const core = mesh(new THREE.IcosahedronGeometry(0.95, 1), coreMat, [0, 0, 0]); g.add(core);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; g.add(mesh(new THREE.ConeGeometry(0.22, 1.9, 5), m, [Math.cos(a) * 2.5, 1.1, Math.sin(a) * 2.5], [Math.sin(a) * 1.0, 0, -Math.cos(a) * 1.0])); let par = new THREE.Group(); par.position.set(Math.cos(a) * 1.7, -0.2, Math.sin(a) * 1.7); g.add(par); for (let j = 0; j < 5; j++) { const s = new THREE.Group(); if (j) s.position.y = -1.0; s.add(mesh(new THREE.ConeGeometry(0.2 - j * 0.03, 1.15, 5), m, [0, -0.5, 0], [Math.PI, 0, 0])); par.add(s); arms.push([s, i, j]); par = s; } }
  return { g, m, r: 3.2, tick: (t, e) => { for (const [s, i, j] of arms) s.rotation.set(Math.sin(t * 1.8 - j * 0.7 + i) * 0.22, 0, Math.cos(t * 1.5 - j * 0.6 + i * 2) * 0.22); core.scale.setScalar(1 + (e.charge || 0) * 0.8 + Math.sin(t * 5) * 0.08); } };
}
/** 衝角：重甲破城者 */
export function makeRam() {
  const g = new THREE.Group(), m = umbraMaterial(), fl = [];
  for (let i = 0; i < 5; i++) g.add(mesh(rough(new THREE.SphereGeometry(1.75 - Math.abs(i - 1.4) * 0.28, 14, 10, 0, 6.283, 0, 2), 0.3, i), m, [0, 0, 1.3 - i * 1.15], [-0.35, 0, 0], [1.1, 0.95, 0.85]));
  g.add(mesh(new THREE.ConeGeometry(0.62, 4.6, 8), m, [0, 0.35, 4.2], [Math.PI / 2 - 0.12, 0, 0]));
  for (const x of [1, -1]) { g.add(mesh(new THREE.ConeGeometry(0.34, 2.6, 6), m, [1.25 * x, 0.6, 2.7], [1.2, 0, -0.45 * x]), mesh(new THREE.SphereGeometry(0.22, 10, 8), coreMat, [0.72 * x, 0.55, 2.5])); const h = new THREE.Group(); h.position.set(1.3 * x, 0.6, -0.4); h.add(mesh(wingGeo(x), m, [0, 0, 0], [0, 0, 0], [0.8, 1, 0.8])); g.add(h); fl.push([h, x]); }
  const jet = mesh(new THREE.ConeGeometry(0.9, 3.4, 10, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.5, 1.8), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }), [0, 0, -5.4], [-Math.PI / 2, 0, 0]); jet.castShadow = false; g.add(jet);
  return { g, m, r: 3.3, tick: (t, e) => { for (const [h, x] of fl) h.rotation.z = Math.sin(t * 16) * 0.5 * x; jet.scale.set(1, e.dash ? 1.6 : 0.2 + (e.charge || 0) * 0.6, 1); } };
}
/** 噬光長蛇：沿頭部軌跡行進的多節巨蛇 */
export function makeSerpent() {
  const g = new THREE.Group(), m = umbraMaterial(), segs = [], N = 30, nodes = [];
  const head = new THREE.Group();
  head.add(mesh(rough(new THREE.SphereGeometry(5, 26, 18), 0.35, 9), m, [0, 1, 0], [0, 0, 0], [1, 0.78, 1.5]), mesh(rough(new THREE.SphereGeometry(3.3, 20, 14), 0.3, 5), m, [0, 0.4, 7.4], [0, 0, 0], [0.95, 0.62, 1.45]));
  const jaw = new THREE.Group(); jaw.position.set(0, -1.4, 2.6); jaw.add(mesh(rough(new THREE.SphereGeometry(3, 18, 12), 0.25, 6), m, [0, -0.4, 4], [0, 0, 0], [0.95, 0.34, 1.75])); head.add(jaw);
  const maw = mesh(new THREE.SphereGeometry(1.7, 16, 12), coreMat, [0, -0.7, 5.6]); maw.castShadow = false; head.add(maw);
  for (const x of [1, -1]) {
    head.add(mesh(new THREE.SphereGeometry(0.85, 14, 10), coreMat, [3.5 * x, 2.3, 3.7], [0, 0, 0], [0.6, 0.55, 1.25]));
    for (const [y, z, l, a, b] of [[4, -1, 9, -1.15, 0.35], [2.2, -3, 7.5, -1.35, 0.8], [0, -3.4, 6, -1.5, 1.2]]) head.add(mesh(new THREE.ConeGeometry(0.9, l, 7), m, [(2.6 + b * 1.6) * x, y, z - l * 0.32], [a, 0, -b * 0.5 * x]));
    for (let i = 0; i < 6; i++) { head.add(mesh(new THREE.ConeGeometry(0.28, 1.6, 6), new THREE.MeshStandardMaterial({ color: 0xd8c8d8 }), [(2.7 - i * 0.18) * x, -0.8, 5 + i * 1.15], [Math.PI, 0, 0])); jaw.add(mesh(new THREE.ConeGeometry(0.22, 1.2, 6), new THREE.MeshStandardMaterial({ color: 0xd8c8d8 }), [(2.2 - i * 0.14) * x, 0.7, 2.6 + i * 1.05])); }
  }
  g.add(head);
  const sg = rough(new THREE.SphereGeometry(1, 18, 12), 0.35, 11), spike = new THREE.ConeGeometry(0.26, 1.7, 5), fin = wingGeo(1);
  for (let i = 0; i < N; i++) {
    const s = new THREE.Group(), r = lerp(4.6, 0.9, Math.pow(i / N, 1.25)) * (i === 0 ? 0.92 : 1);
    s.add(mesh(sg, m, [0, 0, 0], [0, 0, i * 0.7], [1, 0.92, 1.12]), mesh(spike, m, [0, 1.35, -0.2], [-0.5, 0, 0]));
    if (i % 4 === 1) for (const x of [1, -1]) s.add(mesh(fin, m, [0.8 * x, 0.1, 0], [0, 0, 0.35 * x], [0.42 * x, 0.42, 0.42]));
    s.scale.setScalar(r); g.add(s); segs.push({ s, r });
    if (i % 4 === 2 && nodes.length < 6) { const n = mesh(new THREE.OctahedronGeometry(0.62, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 0.7, 2.2) }), [0, 1.25, 0.1]); const shell = mesh(new THREE.TorusGeometry(0.8, 0.13, 8, 20), m, [0, 1.0, 0.1], [Math.PI / 2, 0, 0]); s.add(n, shell); nodes.push(n); }
  }
  return { g, m, head, jaw, segs, nodes, maw };
}

import * as THREE from 'three';
import { SkinBuilder, Poser } from './skin.js';
import { damp, smooth, lerp, clamp, mulberry32, noise2 } from '../core/noise.js';
import { assets } from '../core/assets.js';
import { U } from '../core/shared.js';
import { cardMaterial, hairTexture } from './materials.js';
import { humanBones } from './rig.js';

const C = (h) => new THREE.Color(h);
const M = (p, r = [0, 0, 0], s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
let irisTex;
const iris = () => { if (irisTex) return irisTex; const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#cfc4ba'; x.fillRect(0, 0, 512, 256); const v = x.createRadialGradient(256, 128, 40, 256, 128, 120); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(120,40,30,.35)'); x.fillStyle = v; x.fillRect(0, 0, 512, 256); const g = x.createRadialGradient(256, 128, 6, 256, 128, 47); g.addColorStop(0, '#8a6a3c'); g.addColorStop(0.5, '#5c5a3a'); g.addColorStop(0.9, '#2c3a34'); g.addColorStop(1, '#141a18'); x.fillStyle = g; x.beginPath(); x.arc(256, 128, 47, 0, 7); x.fill(); for (let i = 0; i < 90; i++) { const a = i * 0.07; x.strokeStyle = i % 2 ? 'rgba(20,16,8,.35)' : 'rgba(220,200,140,.22)'; x.beginPath(); x.moveTo(256 + Math.cos(a) * 15, 128 + Math.sin(a) * 15); x.lineTo(256 + Math.cos(a) * 37, 128 + Math.sin(a) * 37); x.stroke(); } x.fillStyle = '#050505'; x.beginPath(); x.arc(256, 128, 15, 0, 7); x.fill(); irisTex = new THREE.CanvasTexture(c); irisTex.colorSpace = THREE.SRGBColorSpace; return irisTex; };

/** 布料、皮革、皮膚共用一個材質，以頂點遮罩切換細節 */
function clothMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.75 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tC: { value: assets.tex.cloth }, tCn: { value: assets.tex.cloth_n }, tH: { value: assets.tex.hide }, tHn: { value: assets.tex.hide_n }, uSunV: U.uSun, uNightV: U.uNight });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMask; varying vec4 vM; varying vec3 vRP, vRN; varying mat3 vB;').replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\nvRN = normal; vRP = position; vM = aMask;\nvB = normalMatrix*mat3(skinMatrix);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vM; varying vec3 vRP, vRN; varying mat3 vB; uniform sampler2D tC, tCn, tH, tHn; uniform vec3 uSunV; uniform float uNightV; vec3 gN; float gR;
      vec3 triN(sampler2D t, vec3 p, vec3 w, float k){ vec2 x=(texture2D(t,p.zy*k).rg-0.5)*2.0, y=(texture2D(t,p.xz*k).rg-0.5)*2.0, z=(texture2D(t,p.xy*k).rg-0.5)*2.0; return vec3(0.0,x.y,x.x)*w.x+vec3(y.x,0.0,y.y)*w.y+vec3(z.x,z.y,0.0)*w.z; }
      float triA(sampler2D t, vec3 p, vec3 w, float k){ return texture2D(t,p.zy*k).a*w.x+texture2D(t,p.xz*k).a*w.y+texture2D(t,p.xy*k).a*w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 rn = normalize(vRN), w = pow(abs(rn), vec3(5.0)); w /= w.x+w.y+w.z;
        gN = normalize(rn + triN(tCn, vRP, w, 5.0)*vM.y*0.55 + triN(tHn, vRP, w, 6.0)*vM.z*0.5 + triN(tHn, vRP, w, 16.0)*vM.w*0.12);
        diffuseColor.rgb *= mix(1.0, 0.72+0.5*triA(tC, vRP, w, 5.0), vM.y) * mix(1.0, 0.6+0.6*triA(tH, vRP, w, 6.0), vM.z);
        gR = vM.y*0.93 + vM.z*0.52 + vM.w*0.5;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gR, 0.4, 1.0);').replace('#include <normal_fragment_maps>', 'normal = normalize(vB*gN);')
      .replace('#include <emissivemap_fragment>', `{ vec3 sv = normalize((viewMatrix*vec4(uSunV,0.0)).xyz); float d = dot(normal, sv), wr = clamp((d+0.45)/1.45,0.0,1.0)-clamp(d,0.0,1.0); totalEmissiveRadiance += diffuseColor.rgb*vec3(1.0,0.42,0.3)*wr*0.75*vM.w*(1.0-uNightV*0.8)*vM.x; }`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vM.x; reflectedLight.indirectSpecular *= vM.x*vM.x;');
  };
  return m;
}
let sharedCloth;

/** 主角「凜」與村民：雕塑人體 + 布料、皮革、髮束與眼球 */
export class RiderModel {
  constructor(look = {}, hero = true) {
    const pal = { coat: 0x8a6230, pants: 0x2c3038, leather: 0x3e281a, trim: 0xb8a88c, skin: 0xc68d68, hair: 0x17181d, scarf: 0x7e261f, goggles: false, ...look };
    this.root = new THREE.Group(); this.t = Math.random() * 9; this.walk = 0; this.blink = 2; this.lids = [];
    const s = new SkinBuilder(); for (const [n, p, par] of humanBones()) s.bone(n, p, par); this.b = s.map;
    const skeleton = new THREE.Skeleton(s.bones); s.bones.forEach((b, i) => skeleton.boneInverses[i].makeTranslation(-s.rest[b.name].x, -s.rest[b.name].y, -s.rest[b.name].z)); this.root.add(s.map.hips);
    const I4 = new THREE.Matrix4(), attach = (g, mat) => { const m = new THREE.SkinnedMesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.bind(skeleton, I4); this.root.add(m); return m; };
    sharedCloth ??= clothMaterial();
    // ── 依遮罩上色 ──
    const src = assets.geo[hero && assets.geo.human ? 'human' : 'human_lo'] ?? assets.geo.human, g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index);
    const P = src.attributes.position, A = src.attributes.m1, B = src.attributes.m2, n = P.count, col = new Float32Array(n * 3), mk = new Float32Array(n * 4), skin = C(pal.skin), coat = C(pal.coat), lea = C(pal.leather), pants = C(pal.pants), trim = C(pal.trim), lip = C(pal.skin).lerp(C(0x8a3a34), 0.62), hair = C(pal.hair), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ao = A.getX(i), a = A.getY(i), le = A.getZ(i), co = A.getW(i), mo = B.getX(i), fu = B.getY(i), cv = B.getZ(i) * 2 - 1, pa = B.getW(i), ax = Math.abs(x), N = noise2(x * 26 + 40, y * 26 + z * 19 + 40, 3); c.setRGB(0, 0, 0);
      const add = (k, w) => { c.r += k.r * w; c.g += k.g * w; c.b += k.b * w; }; add(skin, a); add(lea, le); add(coat, co); add(pants, pa); add(trim, fu); const w = a + le + co + pa + fu || 1; c.multiplyScalar(1 / w);
      if (a > 0.4) { if (mo > 0.02) c.lerp(lip, Math.min(1, mo) * 0.85); const bl = Math.exp(-(((ax - 0.045) / 0.02) ** 2) - (((y - 1.603) / 0.018) ** 2)) * (z > 0.03 ? 0.34 : 0) + Math.exp(-((x / 0.012) ** 2) - (((y - 1.602) / 0.012) ** 2)) * (z > 0.08 ? 0.3 : 0); c.lerp(C(0xb85a48), bl); c.multiplyScalar(0.94 + N * 0.12); if (y > 1.672 - (z > 0.05 ? -0.034 : z * -0.3) || (z < -0.02 && y > 1.585)) c.lerp(hair, 0.92); }
      else c.multiplyScalar((0.82 + N * 0.34) * (1 + clamp(cv, -0.8, 0.8) * 0.3) * lerp(0.72, 1, smooth(0.0, 0.5, y)));
      c.multiplyScalar(lerp(0.4, 1, ao)); col.set([c.r, c.g, c.b], i * 3); mk.set([ao, (co + pa + fu) / w, le / w, a / w], i * 4);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMask', new THREE.BufferAttribute(mk, 4)); this.mesh = attach(g, sharedCloth);

    // ── 圍巾、扣具、護目鏡 ──
    const red = C(pal.scarf), brass = C(0x8c6c34), dark = C(0x1c1512), sc = [];
    const nk = new THREE.TorusGeometry(0.074, 0.03, 12, 30), np = nk.attributes.position; for (let i = 0; i < np.count; i++) { const a = Math.atan2(np.getY(i), np.getX(i)), q = 1 + 0.13 * Math.sin(a * 7) + 0.09 * Math.sin(a * 13 + 1); np.setXYZ(i, np.getX(i) * (0.96 + q * 0.05), np.getY(i) * (0.96 + q * 0.05), np.getZ(i) * q * 1.15); }
    s.add(nk, 'neck', (v) => c.copy(red).multiplyScalar(0.75 + 0.4 * noise2(v.x * 60 + 9, v.y * 60 + v.z * 50 + 9, 2)), M([0, 1.475, -0.008], [Math.PI / 2 + 0.14, 0, 0], [1.08, 1.02, 1]));
    for (let i = 0; i < 6; i++) sc.push({ p: [0.05, 1.45 - i * 0.02, -0.085 - i * 0.17], rx: 0.042 + i * 0.006, ry: 0.008, w: { ['sc' + i]: 1 } }); sc.push({ p: [0.05, 1.32, -1.1], rx: 0.084, ry: 0.004, w: { sc5: 1 } });
    s.loft(sc, { radial: 14, sub: 4, color: (a, t) => c.copy(red).multiplyScalar((0.72 + 0.28 * Math.abs(Math.sin(a * 3))) * (t > 0.93 ? 0.7 : 1)) });
    s.add(new THREE.TorusGeometry(0.02, 0.0045, 6, 16), 'spine', brass, M([0, 1.035, 0.11])); s.add(new THREE.CylinderGeometry(0.012, 0.012, 0.006, 12), 'chest', brass, M([0.07, 1.3, 0.112], [1.3, 0, 0]));
    const pouch = new THREE.BoxGeometry(0.075, 0.095, 0.045, 3, 3, 3); s.add(pouch, 'hips', lea, M([0.165, 0.965, 0.01], [0, Math.PI / 2, 0.08]));
    if (pal.goggles) { s.add(new THREE.TorusGeometry(0.0955, 0.007, 6, 40), 'head', dark, M([0, 1.708, -0.014], [Math.PI / 2 - 0.2, 0, 0], [0.93, 1.06, 1.6])); for (const x of [1, -1]) { s.add(new THREE.TorusGeometry(0.0225, 0.0062, 10, 26), 'head', brass, M([0.029 * x, 1.722, 0.086], [-0.42, 0.28 * x, 0])); s.add(new THREE.SphereGeometry(0.0215, 16, 10), 'head', C(0x1c3036), M([0.029 * x, 1.7215, 0.0845], [-0.42, 0.28 * x, 0], [1, 1, 0.28])); } }
    if (pal.hat) { s.add(new THREE.LatheGeometry([[0.2, -0.012], [0.15, 0.002], [0.1, 0.008], [0.094, 0.05], [0.07, 0.085], [0, 0.095]].map((p) => new THREE.Vector2(...p)), 30), 'head', (v) => c.setHex(0xa88850).multiplyScalar(0.72 + 0.35 * Math.abs(Math.sin(Math.atan2(v.x, v.z) * 40 + v.y * 300))), M([0, 1.705, -0.015], [-0.08, 0, 0])); }
    // 睫毛與眉
    for (const x of [1, -1]) { s.loft([{ p: [0.0155 * x, 1.6462, 0.0868], rx: 0.0008, w: { head: 1 } }, { p: [0.031 * x, 1.651, 0.0877], rx: 0.0016, w: { head: 1 } }, { p: [0.0485 * x, 1.643, 0.0745], rx: 0.0011, w: { head: 1 } }], { radial: 5, color: () => dark }); s.loft([{ p: [0.013 * x, 1.6645, 0.093], rx: 0.001, ry: 0.0022, w: { head: 1 } }, { p: [0.031 * x, 1.6685, 0.0895], rx: 0.0012, ry: 0.0026, w: { head: 1 } }, { p: [0.051 * x, 1.6645, 0.0715], rx: 0.0006, ry: 0.0012, w: { head: 1 } }], { radial: 6, color: () => c.copy(hair).lerp(C(0x3a2a1e), 0.35) }); }
    const bg = s.geometry(), bn = bg.attributes.position.count, bm = new Float32Array(bn * 4); for (let i = 0; i < bn; i++) bm.set([1, 0.8, 0.2, 0], i * 4); bg.setAttribute('aMask', new THREE.BufferAttribute(bm, 4)); attach(bg, sharedCloth);

    // ── 頭髮：沿頭皮梳理的髮束 ──
    s.nextMesh(); const rng = mulberry32(pal.hair & 255), H = hero ? 330 : 120, cx = 0, cy = 1.658, cz = -0.018, long = pal.long ?? 1;
    for (let i = 0; i < H; i++) {
      const az = (i / H) * 6.283 * 7.03 + rng() * 0.3, f = Math.cos(az), front = f > 0.42, ly = 1.025 + (i / H) * 0.13 + rng() * 0.02, w = (hero ? 0.0165 : 0.03) * (0.7 + rng() * 0.6), a0 = 0.04 + rng() * 0.45, a1 = front ? 1.2 + (1 - f) * 0.62 + rng() * 0.16 : 1.62 + rng() * 0.2, hang = front ? 0 : (0.045 + rng() * 0.05) * long, k = [], N = 7, part = 0.28 * Math.sign(Math.sin(az) + 0.25), v0 = 0.72 + rng() * 0.6, curl = (rng() - 0.5) * 0.2;
      for (let j = 0; j <= N; j++) { const t = j / N, u = Math.min(1, t / (front ? 1 : 0.72)), th = lerp(a0, a1, u), az2 = az + (front ? part * u * 0.8 : curl * t), dn = Math.max(0, (t - 0.72) / 0.28) * hang * (front ? 0 : 1), rr = ly + (front ? u * u * 0.05 : 0), x = cx + Math.sin(az2) * Math.sin(th) * 0.0805 * rr, y = cy + Math.cos(th) * 0.0935 * rr - dn, z = cz + Math.cos(az2) * Math.sin(th) * 0.0985 * rr, tw = w * (t < 0.7 ? 1 : lerp(1, 0.4, (t - 0.7) / 0.3)); const tx = Math.cos(az2), tz = -Math.sin(az2); c.copy(hair).multiplyScalar(v0 * lerp(0.7, 1.25, t)); for (const e of [-1, 1]) k.push(s.vert(new THREE.Vector3(x + tx * tw * e, y, z + tz * tw * e), [(e + 1) / 2, t], c.clone(), [['head', 1]])); }
      for (let j = 0; j < N; j++) { const a = k[j * 2]; s.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    this.hairMesh = attach(s.geometry(), (this.hairMat = cardMaterial(hairTexture(), { rough: 0.62, trans: 0.2 }))); this.hairMat.envMapIntensity = 0.22;
    // ── 眼球 ──
    const em = new THREE.MeshPhysicalMaterial({ map: iris(), roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.3 }), lm = new THREE.MeshStandardMaterial({ color: C(pal.skin).multiplyScalar(0.72), roughness: 0.6, side: THREE.DoubleSide });
    for (const x of [1, -1]) { const e = new THREE.Group(); e.position.set(0.0318 * x, 1.6412 - 1.55, 0.0752 - 0.005); e.rotation.y = 0.1 * x; const b = new THREE.Mesh(new THREE.SphereGeometry(0.0132, 22, 16), em); b.rotation.y = -Math.PI / 2; const l = new THREE.Mesh(new THREE.SphereGeometry(0.0139, 18, 9, 0, 6.283, 0, 1.571), lm); l.rotation.x = -0.2; e.add(b, l); this.lids.push(l); this.b.head.add(e); }
    this.pose = new Poser(this.b);
  }

  /** a: { speed, air, ride, wind, turn, reach, play, boost, cheer } */
  update(dt, a) {
    this.t += dt;
    const P = this.pose, t = this.t, sp = a.speed ?? 0, br = Math.sin(t * 2) * 0.02;
    P.clear();
    let hipY = 0.94;
    if (a.ride) {
      const lean = 0.32 + clamp((a.wind - 18) / 45) * 0.5;
      P.set('hips', lean * 0.45); P.set('spine', lean * 0.4 + br, 0, -a.turn * 0.18); P.set('chest', lean * 0.3 + br, -a.turn * 0.2, -a.turn * 0.12);
      P.set('neck', -lean * 0.4); P.set('head', -lean * 0.55, a.turn * 0.4, 0);
      for (const [S, x] of [['L', 1], ['R', -1]]) {
        P.set('lu' + S, -1.0 - lean * 0.45, 0, 0.86 * x); P.set('ll' + S, 1.42, 0, -0.5 * x); P.set('ft' + S, 0.15, 0, 0);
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
      P.set('auL', s1 * A * 0.8, 0, 0.04); P.set('auR', -s1 * A * 0.8, 0, -0.04);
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
    this.blink -= dt; if (this.blink < -0.13) this.blink = 2 + Math.random() * 4; for (const l of this.lids) l.rotation.x = this.blink < 0 ? 0.95 : -0.2;
  }
}

import * as THREE from 'three';
import { U } from '../core/shared.js';
import { assets } from '../core/assets.js';
import { noise2, smooth, clamp, mulberry32 } from '../core/noise.js';

/** 依雕塑遮罩上色：背腹反蔭、斑紋、縫隙加深、稜線提亮、四肢末端變暗 */
export function paintHide(src, pal, sp, rare) {
  const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index);
  const P = src.attributes.position, N = src.attributes.normal, A = src.attributes.m1, B = src.attributes.m2, n = P.count, col = new Float32Array(n * 3), mk = new Float32Array(n * 4), C = (h) => new THREE.Color(h), back = C(pal.back), mid = C(pal.mid), belly = C(pal.belly), horn = C(pal.horn), leaf = C(pal.leaf), mark = C(pal.mark), mouth = C(0x4a1c1e), c = new THREE.Color(), t = new THREE.Color(), kind = sp.sculpt.back;
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ny = N.getY(i), ao = A.getX(i), be = A.getY(i), ho = A.getZ(i), ac = A.getW(i), mo = B.getX(i), fu = B.getY(i), cv = B.getZ(i) * 2 - 1, pt = B.getW(i), ax = Math.abs(x);
    c.copy(mid).lerp(back, smooth(-0.35, 0.95, ny + (pt - 0.5) * (kind === 'fur' ? 0.5 : 1.0))); let m = 0;
    if (kind === 'leaf' || kind === 'smooth') m = smooth(0.35, 0.75, Math.sin(z * 4.6 + ax * 2.6 + pt * 2.4)) * 0.6; else if (kind === 'bark' || kind === 'plate') m = smooth(0.52, 0.68, pt) * 0.75; else if (kind === 'shell') m = smooth(0.5, 0.9, Math.sin(z * 7 + ny * 2)) * 0.5; else if (kind === 'dorsal') m = smooth(0.56, 0.62, noise2(z * 2.4 + 40, ax * 3.2 + y * 2.4 + 40, 3)) * 0.7; else if (kind === 'ridge') m = smooth(0.3, 0.9, Math.sin(z * 5.4 + Math.sin(y * 5) * 1.1 + pt * 3)) * 0.65; else m = smooth(0.35, 0.95, pt) * (kind === 'fur' ? 0.22 : 0.4);
    c.lerp(mark, m * smooth(-0.45, 0.25, ny)); c.lerp(belly, clamp(be) * 0.82);
    c.lerp(mark, smooth(0.75, 0.1, y) * 0.55 * (1 - be)); if (z > 2.3) c.lerp(mark, smooth(2.85, 3.35, z) * 0.35);
    const v = (0.86 + (noise2(x * 9 + 50, z * 9 + y * 7 + 50, 5) - 0.5) * (kind === 'fur' ? 0.1 : 0.3)) * (1 + clamp(cv, -0.8, 0.8) * 0.34); c.multiplyScalar(v);
    if (ac > 0.01) c.lerp(t.copy(leaf).multiplyScalar(0.8 + 0.4 * pt), Math.min(1, ac)); if (ho > 0.01) c.lerp(t.copy(horn).multiplyScalar(0.62 + 0.55 * smooth(2.9, 3.7, y) * 0.3 + (y < 0.4 ? 0.1 : 0) + 0.25 * smooth(0.3, 0.8, pt)), Math.min(1, ho)); if (mo > 0.01) c.lerp(mouth, Math.min(1, mo));
    c.multiplyScalar(0.34 + 0.66 * ao); if (fu > 0.3 && kind !== 'mane') c.multiplyScalar(0.8); col.set([c.r, c.g, c.b], i * 3);
    const face = smooth(2.5, 2.75, y - (sp.shape.neck - 1) * 1.05) * smooth(1.9, 2.3, z); mk.set([ao, Math.max(ho, face * 0.35), fu, clamp(be + face * 0.6)], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMask', new THREE.BufferAttribute(mk, 4)); return g;
}

/** 龍皮：靜止姿勢座標的三平面鱗片／皮革法線，隨骨架轉動不會滑動 */
export function hideMaterial(sp, hero) {
  const smoothSkin = { shell: 1, dorsal: 1 }[sp.sculpt.back] ? 1 : 0, soft = sp.sculpt.back === 'fur' ? 1 : 0;
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, clearcoat: smoothSkin ? 0.12 : 0, clearcoatRoughness: 0.6, envMapIntensity: 1.15 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tS: { value: assets.tex.scales }, tSn: { value: assets.tex.scales_n }, tH: { value: assets.tex.hide }, tHn: { value: assets.tex.hide_n }, uK: { value: new THREE.Vector3(smoothSkin, soft, hero ? 1 : 0.55) }, uSunV: U.uSun, uNightV: U.uNight });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMask; varying vec4 vM; varying vec3 vRP, vRN; varying mat3 vB;')
      .replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\nvRN = normal; vRP = position; vM = aMask;\n#ifdef USE_SKINNING\nvB = normalMatrix*mat3(skinMatrix);\n#else\nvB = normalMatrix;\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vM; varying vec3 vRP, vRN; varying mat3 vB; uniform sampler2D tS, tSn, tH, tHn; uniform vec3 uK, uSunV; uniform float uNightV; vec3 gN; float gR;
      vec3 triN(sampler2D t, vec3 p, vec3 n, vec3 w, float k, out float r){ // whiteout 混合
        vec4 a = texture2D(t, p.yz*k), b = texture2D(t, p.xz*k), c = texture2D(t, p.xy*k); r = a.b*w.x + b.b*w.y + c.b*w.z;
        vec2 x = (a.rg-0.5)*2.0, y = (b.rg-0.5)*2.0, z = (c.rg-0.5)*2.0; return vec3(0.0,x.x,x.y)*w.x + vec3(y.x,0.0,y.y)*w.y + vec3(z.x,z.y,0.0)*w.z; }
      float triC(sampler2D t, vec3 p, vec3 w, float k){ return texture2D(t,p.yz*k).a*w.x + texture2D(t,p.xz*k).a*w.y + texture2D(t,p.xy*k).a*w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 rn = normalize(vRN), w = pow(abs(rn), vec3(5.0)); w /= w.x+w.y+w.z; float r1, r2, r3;
        float fine = clamp(vM.w + uK.y, 0.0, 1.0);                       // 臉與腹部改用細皮紋
        vec3 dS = triN(tSn, vRP, rn, w, 0.95, r1), dF = triN(tSn, vRP, rn, w, 2.3, r3), dH = triN(tHn, vRP, rn, w, 1.9, r2);
        float sc = (1.0-fine)*(1.0-vM.y)*(1.0-uK.x*0.75);
        gN = normalize(rn + (dS*sc*1.45 + dF*fine*(1.0-vM.y)*0.45*(1.0-uK.y) + dH*0.55)*uK.z);
        gR = mix(mix(r1, r2, fine*0.7), 0.36, vM.y*0.8); gR = mix(gR, 0.62, uK.x*0.6);
        float cs = triC(tS, vRP, w, 0.95), ch = triC(tH, vRP, w, 1.9);
        diffuseColor.rgb *= mix(1.0, 0.36 + 1.02*cs, sc) * (0.74 + 0.42*ch);
        diffuseColor.rgb *= mix(1.0, 0.8 + 0.25*sin(vRP.y*70.0 + vRP.z*36.0), step(0.6, vM.y)*0.22);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gR*0.75 + 0.27, 0.38, 1.0);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(vB*gN) * (gl_FrontFacing ? 1.0 : 1.0); nonPerturbedNormal = normalize(vB*normalize(vRN));')
      .replace('#include <clearcoat_normal_fragment_begin>', '#ifdef USE_CLEARCOAT\nvec3 clearcoatNormal = normal;\n#endif')
      .replace('#include <emissivemap_fragment>', `{ // 薄處次表面散射（耳、鰭、鼻翼）
          vec3 sv = normalize((viewMatrix*vec4(uSunV,0.0)).xyz); float wr = clamp((dot(normal, sv)+0.35)/1.35, 0.0, 1.0) - clamp(dot(normal, sv), 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb*vec3(1.0,0.55,0.4)*wr*0.5*(1.0-uNightV)*vM.x; }`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vM.x; reflectedLight.indirectSpecular *= vM.x*vM.x;');
  };
  return m;
}

/** 羽毛、毛束等卡片材質：雙面、透光、alpha 裁切 */
export function cardMaterial(map, { rough = 0.8, trans = 0.5, color = 0xffffff, noVC = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: !noVC, color, alphaTest: 0.42, side: THREE.DoubleSide, roughness: rough, envMapIntensity: 0.7 }); if (noVC) m.color.multiplyScalar(1.2); m.customProgramCacheKey = () => 'card' + trans;
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uSunV: U.uSun, uNightV: U.uNight }); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunV; uniform float uNightV;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;')
    .replace('#include <emissivemap_fragment>', `vec3 sv = normalize((viewMatrix*vec4(uSunV,0.0)).xyz); float bl = pow(max(dot(normalize(vViewPosition), -sv), 0.0), 2.0); totalEmissiveRadiance += diffuseColor.rgb*bl*${trans.toFixed(2)}*(1.0-uNightV*0.85);`); };
  return m;
}
const cache = {};
function canvasTex(name, w, h, draw) { if (cache[name]) return cache[name]; const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), mulberry32(name.length * 13)); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return (cache[name] = t); }
/** v=0 為羽根、v=1 為羽尖 */
export const featherTexture = () => canvasTex('feather', 128, 512, (x, r) => {
  const half = (t) => 56 * Math.pow(Math.sin(Math.PI * Math.min(0.985, Math.pow(t, 0.7) * 0.93 + 0.05)), 0.55), Y = (t) => 508 - t * 500;
  for (const s of [-1, 1]) for (let i = 0; i < 620; i++) { const t = 0.04 + (i / 620) * 0.95, w = half(t) * (0.9 + r() * 0.1); if (r() < 0.012) { i += 7; continue; } const v = 170 + r() * 70 - (s < 0 ? 18 : 0); x.strokeStyle = `rgb(${v},${v},${v})`; x.lineWidth = 1.5; x.beginPath(); x.moveTo(64, Y(t)); x.quadraticCurveTo(64 + s * w * 0.55, Y(t) - 6, 64 + s * w, Y(t) - 24); x.stroke(); }
  x.strokeStyle = '#e8e0d0'; x.lineWidth = 4; x.beginPath(); x.moveTo(64, 511); x.lineTo(64, 14); x.stroke(); x.strokeStyle = 'rgba(60,50,40,.6)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(67, 511); x.lineTo(65, 20); x.stroke();
});
export const tuftTexture = () => canvasTex('tufts', 128, 256, (x, r) => { for (let i = 0; i < 74; i++) { const b = 24 + r() * 80, e = 64 + (b - 64) * 0.75 + (r() - 0.5) * 34, l = 120 + r() * 130, v = 140 + r() * 115, w = 2 + r() * 3.2; x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.moveTo(b - w, 256); x.quadraticCurveTo((b + e) / 2 - w * 0.6, 256 - l * 0.6, e, 256 - l); x.quadraticCurveTo((b + e) / 2 + w * 0.6, 256 - l * 0.6, b + w, 256); x.fill(); } });
/** 髮絲：縱向細絲、髮尾漸疏 */
export const hairTexture = () => canvasTex('hairs', 128, 512, (x, r) => { for (let i = 0; i < 95; i++) { const b = 4 + r() * 120, v = 120 + r() * 135, l = 380 + r() * 130; x.strokeStyle = `rgb(${v},${v},${v})`; x.lineWidth = 1.6 + r() * 2.2; x.beginPath(); x.moveTo(b, 512); x.bezierCurveTo(b + (r() - 0.5) * 12, 512 - l * 0.4, b + (r() - 0.5) * 16, 512 - l * 0.7, 64 + (b - 64) * 0.8, 512 - l); x.stroke(); } });
export const insectWingTexture = () => canvasTex('insectwing', 1024, 256, (x, r) => {
  x.fillStyle = 'rgba(235,250,245,.2)'; x.fillRect(0, 0, 1024, 256); x.lineCap = 'round'; const line = (w, a, f) => { x.strokeStyle = `rgba(40,34,26,${a})`; x.lineWidth = w; x.beginPath(); f(); x.stroke(); };
  for (const [y0, y1, w] of [[70, 20, 7], [84, 70, 5], [100, 120, 4.5], [118, 170, 4], [134, 215, 3.5], [150, 245, 3]]) line(w, 0.9, () => { x.moveTo(0, y0); x.bezierCurveTo(300, y0 - 10, 700, y1 - 6, 1020, y1); });
  for (let i = 0; i < 240; i++) { const a = r() * 1000, b = r() * 250, s = 14 + r() * 20; line(1.3, 0.55, () => { x.moveTo(a, b); x.lineTo(a + (r() - 0.5) * 12, b + s); x.lineTo(a + 14, b + s + 8); }); }
});

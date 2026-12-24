import * as THREE from 'three';
import { smooth, lerp } from '../core/noise.js';

/** 依體型參數產生變形函式：頸、頭、吻、胸圍、腿、翼展、翼寬、尾（遊戲與雕塑工具共用） */
export function makeWarp(k) {
  return (p) => {
    const { x, y, z } = p, ax = Math.abs(x), sx = Math.sign(x);
    const wing = smooth(0.5, 1.0, ax) * smooth(1.55, 1.95, y) * (1 - smooth(1.5, 1.8, z));
    const headish = Math.max(smooth(2.62, 2.85, y), smooth(2.25, 2.4, z) * smooth(2.3, 2.5, y)) * (1 - wing);
    const neck = Math.max(smooth(1.2, 2.15, z), smooth(2.55, 2.85, y)) * smooth(1.4, 1.8, y) * (1 - wing);
    let nx = x, ny = y, nz = z;
    if (z < -1.2) nz = -1.2 + (z + 1.2) * k.tail;
    if (z > 2.7 && y > 2) nz = 2.7 + (z - 2.7) * lerp(1, k.snout, headish);
    const body = (1 - headish) * (1 - wing), g = lerp(1, k.girth, body), yc = z < -1.2 ? 1.45 : lerp(1.6, y, neck * 0.9);
    nx *= g; ny = yc + (ny - yc) * lerp(1, g, smooth(0.55, 1.2, y));
    nx *= lerp(1, k.head, headish); ny = lerp(ny, 2.84 + (ny - 2.84) * k.head, headish); nz = lerp(nz, 2.2 + (nz - 2.2) * k.head, headish);
    ny += (k.neck - 1) * 1.05 * neck; nz += (k.neck - 1) * 0.6 * neck;
    nx = lerp(nx, sx * (0.5 * k.girth + (ax - 0.5) * k.span), wing); nz = lerp(nz, 0.6 + (z - 0.6) * k.chord, wing); ny = lerp(ny, y + (k.girth - 1) * 0.35, wing);
    ny = ny < 1 ? ny * k.legs : ny + (k.legs - 1);
    return p.set(nx, ny, nz);
  };
}
export const TIPS = [[6.4, 2.1, 0.35], [5.75, 2.08, -1.25], [4.25, 2.08, -2.15]];

/** 龍骨架：[名稱, 綁定位置, 父骨]。plan: quad 四足 / wyvern 雙足 */
export function dragonBones(plan = 'quad') {
  const b = [['hips', [0, 1.55, -0.85]], ['spine', [0, 1.62, 0], 'hips'], ['chest', [0, 1.7, 0.75], 'spine'], ['neck1', [0, 1.88, 1.35], 'chest'], ['neck2', [0, 2.2, 1.8], 'neck1'], ['neck3', [0, 2.56, 2.08], 'neck2'], ['head', [0, 2.84, 2.26], 'neck3'], ['jaw', [0, 2.74, 2.34], 'head']];
  let par = 'hips'; for (let i = 1; i <= 7; i++) { b.push(['tail' + i, [0, 1.52 - i * 0.045, -0.75 - i * 0.62], par]); par = 'tail' + i; }
  const hz = plan === 'wyvern' ? 0.62 : 0;
  for (const [S, x] of [['L', 1], ['R', -1]]) {
    b.push(['fa' + S, [0.42 * x, 1.5, 0.92], 'chest'], ['fb' + S, [0.54 * x, 0.94, 0.74], 'fa' + S], ['fc' + S, [0.54 * x, 0.36, 0.98], 'fb' + S]);
    b.push(['ha' + S, [0.4 * x, 1.5, -0.88 + hz], 'hips'], ['hb' + S, [0.62 * x, 0.98, -0.5 + hz], 'ha' + S], ['hc' + S, [0.6 * x, 0.42, -1.02 + hz], 'hb' + S]);
    b.push(['w1' + S, [0.4 * x, 2.02, 0.85], 'chest'], ['w2' + S, [1.7 * x, 2.2, 0.35], 'w1' + S], ['w3' + S, [3.15 * x, 2.24, 1.05], 'w2' + S]);
    TIPS.forEach((t, i) => { b.push([`f${i}a${S}`, [3.15 * x, 2.24, 1.05], 'w3' + S], [`f${i}b${S}`, [lerp(3.15, t[0], 0.5) * x, 2.26, lerp(1.05, t[2], 0.46)], `f${i}a${S}`]); });
  }
  return b;
}

/** 人物骨架（寫實比例，身高約 1.72 m） */
export function humanBones() {
  const b = [['hips', [0, 0.94, 0]], ['spine', [0, 1.07, 0.005], 'hips'], ['chest', [0, 1.24, 0], 'spine'], ['neck', [0, 1.46, -0.015], 'chest'], ['head', [0, 1.55, 0.005], 'neck']];
  for (const [S, x] of [['L', 1], ['R', -1]]) b.push(['au' + S, [0.175 * x, 1.4, -0.01], 'chest'], ['al' + S, [0.235 * x, 1.13, -0.015], 'au' + S], ['hd' + S, [0.265 * x, 0.89, 0.015], 'al' + S], ['lu' + S, [0.09 * x, 0.92, 0], 'hips'], ['ll' + S, [0.105 * x, 0.5, 0.01], 'lu' + S], ['ft' + S, [0.11 * x, 0.09, -0.02], 'll' + S]);
  let p = 'chest'; for (let i = 0; i < 6; i++) { b.push(['sc' + i, [0.05, 1.44 - i * 0.02, -0.12 - i * 0.17], p]); p = 'sc' + i; }
  return b;
}
export const v3 = (a) => new THREE.Vector3(...a);

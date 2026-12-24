import * as THREE from 'three';
import { U } from '../core/shared.js';
import { assets } from '../core/assets.js';

/** 世界座標三平面材質：岩石、建築共用。scale 紋理密度、amt 反照率影響、bump 法線強度、moss 朝上面長苔 */
export function stoneMaterial({ scale = 0.16, amt = 1, bump = 1, moss = 0, tex = 'rock', rough = 0.92, ...o } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: rough, ...o });
  m.customProgramCacheKey = () => ['stone', scale, amt, bump, moss].join('|'); // 參數寫進 shader，需各自編譯
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tA: { value: assets.tex[tex] }, tN: { value: assets.tex[tex + '_n'] }, uNoise: U.uNoise });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP, vWN;').replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
        vWP = (modelMatrix*instanceMatrix*vec4(transformed,1.0)).xyz; vWN = mat3(modelMatrix)*mat3(instanceMatrix)*normal;
      #else
        vWP = (modelMatrix*vec4(transformed,1.0)).xyz; vWN = mat3(modelMatrix)*normal;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP, vWN; uniform sampler2D tA, tN, uNoise; vec3 gWN; float gAO;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wn = normalize(vWN)*(gl_FrontFacing ? 1.0 : -1.0), w = pow(abs(wn), vec3(5.0)); w /= w.x+w.y+w.z; float k = ${scale.toFixed(3)};
        vec4 a = texture2D(tA, vWP.zy*k)*w.x + texture2D(tA, vWP.xz*k)*w.y + texture2D(tA, vWP.xy*k)*w.z; vec4 b = texture2D(tA, vWP.zy*k*0.21)*w.x + texture2D(tA, vWP.xz*k*0.21)*w.y + texture2D(tA, vWP.xy*k*0.21)*w.z;
        vec4 nx = texture2D(tN, vWP.zy*k), ny = texture2D(tN, vWP.xz*k), nz = texture2D(tN, vWP.xy*k); float fade = smoothstep(260.0, 30.0, length(vViewPosition));
        vec3 d = vec3(0.0, nx.y-0.5, nx.x-0.5)*w.x + vec3(ny.x-0.5, 0.0, ny.y-0.5)*w.y + vec3(nz.x-0.5, nz.y-0.5, 0.0)*w.z; gWN = normalize(wn + d*2.4*${bump.toFixed(2)}*fade); gAO = mix(1.0, nx.a*w.x+ny.a*w.y+nz.a*w.z, 0.7*${amt.toFixed(2)});
        vec3 tint = mix(vec3(1.0), (a.rgb*0.55+b.rgb*0.45)/0.25, ${amt.toFixed(2)}); diffuseColor.rgb *= tint*mix(1.0, 0.3+1.25*(a.a*0.5+b.a*0.5), ${(amt * 0.85).toFixed(2)})*(0.82+0.36*texture2D(uNoise, vWP.xz*0.013+vWP.y*0.02).r);
        float ms = ${moss.toFixed(2)}*smoothstep(0.45, 0.85, wn.y + (a.a-0.5)*0.5 + (texture2D(uNoise, vWP.xz*0.05).r-0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085,0.105,0.04)*(0.6+0.8*a.a), ms);
        diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(-0.2, 2.6, vWP.y));`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix*vec4(gWN,0.0)).xyz);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO; reflectedLight.directDiffuse *= mix(1.0, gAO, 0.35);');
  };
  return m;
}
/** 建築用：保留頂點色，疊上風化顆粒 */
export const builtMaterial = (o = {}) => stoneMaterial({ vertexColors: true, scale: 0.42, amt: 0.62, bump: 0.55, ...o });

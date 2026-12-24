import * as THREE from 'three';
import { makeNoiseTexture } from './noise.js';

/** 所有 shader 共用的 uniform（同一個物件參照，改一次全部生效） */
export const U = {
  uTime: { value: 0 },
  uNoise: { value: makeNoiseTexture() },
  uSun: { value: new THREE.Vector3(-0.55, 0.42, -0.72).normalize() },
  uSunCol: { value: new THREE.Color(1.0, 0.74, 0.46) },
  uZenith: { value: new THREE.Color(0.03, 0.15, 0.5) },
  uHorizon: { value: new THREE.Color(0.42, 0.62, 0.8) },
  uNight: { value: 0 },
  uPlayer: { value: new THREE.Vector3() },
};

export const SKY_GLSL = /* glsl */ `
uniform vec3 uSun, uSunCol, uZenith, uHorizon;
uniform float uNight, uTime;
uniform sampler2D uNoise;
vec3 skyBase(vec3 d){
  float y = max(d.y, 0.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-y * 3.4));
  float s = max(dot(d, uSun), 0.0);
  c += uSunCol * (pow(s, 6.0) * 0.09 + pow(s, 60.0) * 0.3);
  return c;
}
`;

// ---- 大氣透視：覆寫 Three.js 內建霧，加入高度霧與面向太陽的暖色散射 ----
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
varying vec3 vFogDir;
#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
vFogDir = transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
export const FOG_FN = /* glsl */ `
float fogAmount(vec3 dir, float camY, float density){
  float dist = length(dir);
  float k = 0.012;
  float dy = dir.y * k;
  float integ = abs(dy) < 1e-3 ? 1.0 : (1.0 - exp(-dy)) / dy;
  float f = density * dist * exp(-max(camY, 0.0) * k * 0.55) * integ;
  return 1.0 - exp(-f);
}
vec3 fogTint(vec3 base, vec3 dir){
  vec2 h = normalize(dir.xz + 1e-5);
  float s = max(dot(h, vec2(-0.607, -0.795)), 0.0);
  return base * mix(vec3(0.86, 0.95, 1.06), vec3(1.42, 1.12, 0.86), pow(s, 4.0));
}
`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor;
uniform float fogDensity;
varying vec3 vFogDir;
${FOG_FN}
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
gl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint(fogColor, vFogDir), fogAmount(vFogDir, cameraPosition.y, fogDensity));
#endif`;

/** 依裝置決定畫質 */
export function pickQuality() {
  const url = new URLSearchParams(location.search).get('q');
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const tier = url || (touch ? 'low' : 'high');
  return {
    high: { tier, dpr: 1.75, shadow: 2048, grass: 60000, grassTile: 84, trees: 1, grid: 1, post: true, clouds: 46, touch },
    medium: { tier, dpr: 1.25, shadow: 1536, grass: 30000, grassTile: 70, trees: 0.7, grid: 0.8, post: true, clouds: 32, touch },
    low: { tier, dpr: 1.25, shadow: 1024, grass: 12000, grassTile: 46, trees: 0.45, grid: 0.6, post: true, clouds: 22, touch },
  }[tier] ?? { tier: 'high', dpr: 1.5, shadow: 2048, grass: 40000, grassTile: 80, trees: 1, grid: 1, post: true, clouds: 40, touch };
}

import * as THREE from 'three';
import { U, SKY_GLSL, FOG_FN } from '../core/shared.js';

/** 海洋：頂點波浪 + 噪聲法線 + 菲涅耳天空反射 + 岸邊透明漸層與浪花 */
export class Ocean {
  constructor(scene, terrain) {
    const R = 120, S = 128, pos = [], idx = [];
    for (let i = 0; i <= R; i++) {
      const r = i === 0 ? 0 : 1.5 * Math.pow(3600 / 1.5, i / R);
      for (let j = 0; j < S; j++) { const a = (j / S) * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
    }
    for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) {
      const a = i * S + j, b = i * S + ((j + 1) % S), c = a + S, d = b + S;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { ...U, uMap: { value: terrain.mapTex }, uHalf: { value: terrain.mapHalf }, uDens: { value: 0.00058 } },
      vertexShader: `uniform float uTime; varying vec3 vW;
        void main(){
          vec3 p = (modelMatrix*vec4(position,1.0)).xyz;
          float d = length(position.xz), f = smoothstep(420.0, 20.0, d);
          p.y += f*(sin(p.x*0.07+uTime*0.9)*0.32 + sin(p.z*0.09-uTime*1.1+p.x*0.03)*0.28 + sin((p.x+p.z)*0.19+uTime*1.7)*0.12);
          vW = p; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.0);
        }`,
      fragmentShader: `${SKY_GLSL}${FOG_FN}
        uniform sampler2D uMap; uniform float uHalf, uDens; varying vec3 vW;
        vec2 grad(vec2 uv){ float e=0.006; float a=texture2D(uNoise,uv).r; return vec2(texture2D(uNoise,uv+vec2(e,0.)).r-a, texture2D(uNoise,uv+vec2(0.,e)).r-a); }
        void main(){
          vec3 toC = cameraPosition - vW; float dist = length(toC); vec3 v = toC/dist;
          vec2 p = vW.xz; float t = uTime;
          vec2 n2 = grad(p*0.0042 + t*vec2(0.004,0.0022))*1.7
                  + grad(p*0.017 + t*vec2(-0.011,0.009))*1.5
                  + grad(p*0.062 + t*vec2(0.021,-0.028))*1.0*smoothstep(500.0,40.0,dist);
          vec3 n = normalize(vec3(-n2.x*3.4, 1.0, -n2.y*3.4));
          vec2 uv = p/uHalf*0.5+0.5;
          float land = (uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) ? -16.0 : texture2D(uMap, uv).r;
          float depth = max(vW.y - land, 0.0);
          vec3 day = mix(vec3(0.045,0.46,0.46), vec3(0.006,0.085,0.17), 1.0-exp(-depth*0.2));
          day = mix(vec3(0.30,0.60,0.50), day, 1.0-exp(-depth*0.75));
          vec3 body = day * mix(1.0, 0.16, uNight);
          float fres = 0.02 + 0.98*pow(1.0-max(dot(n,v),0.0), 5.0);
          fres = min(fres, 0.72);
          vec3 r = reflect(-v, n); r.y = abs(r.y)*0.94+0.03;
          vec3 refl = skyBase(normalize(r));
          vec3 c = mix(body, refl, fres);
          // 浪峰透光
          c += vec3(0.02,0.16,0.14)*(1.0-uNight)*smoothstep(0.25,0.9,vW.y)*max(dot(-v,uSun)*0.5+0.5,0.0);
          float sp = pow(max(dot(reflect(-v, n), uSun), 0.0), 260.0);
          c += uSunCol * sp * 9.0;
          // 岸邊浪花
          float fn = texture2D(uNoise, p*0.045 + t*0.01).g, f2 = texture2D(uNoise, p*0.13 - t*0.014).r;
          float wave = sin(depth*1.7 + t*1.15 + fn*5.0)*0.5+0.5;
          float foam = smoothstep(4.6, 0.2, depth) * smoothstep(0.52, 0.8, wave*0.55 + f2*0.6);
          foam = max(foam, smoothstep(1.1, 0.1, depth)*smoothstep(0.3,0.6,f2));
          foam = max(foam, smoothstep(0.66,0.8,texture2D(uNoise,p*0.012+t*0.004).r*0.55+f2*0.5)*0.16);
          foam *= smoothstep(1100.0, 200.0, dist);
          c = mix(c, vec3(0.92,0.96,1.0)*mix(0.95,0.28,uNight), clamp(foam,0.0,0.92));
          c = mix(c, fogTint(uHorizon*0.95, -toC), fogAmount(-toC, cameraPosition.y, uDens));
          gl_FragColor = vec4(c, smoothstep(0.0, 0.9, depth));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }
  update(camera) { this.mesh.position.set(camera.position.x, 0, camera.position.z); }
}

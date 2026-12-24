import * as THREE from 'three';
import { U, SKY_GLSL } from '../core/shared.js';
import { mulberry32 } from '../core/noise.js';

export class Sky {
  constructor(scene, renderer, quality) {
    this.scene = scene;
    this.renderer = renderer;
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: { ...U, uDisc: { value: 1 } },
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `${SKY_GLSL}
        uniform float uDisc; varying vec3 vD;
        float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
        void main(){
          vec3 d = normalize(vD);
          vec3 c = skyBase(d);
          float s = max(dot(d, uSun), 0.0);
          // 高空捲雲
          if (d.y > 0.02) {
            vec2 p = d.xz / (d.y + 0.18);
            float n = texture2D(uNoise, p*0.11 + uTime*0.0008).r * 0.65 + texture2D(uNoise, p*vec2(0.42,0.2) - uTime*0.0012).b*0.35;
            float cl = smoothstep(0.5, 0.78, n) * smoothstep(0.02, 0.3, d.y) * 0.6;
            vec3 cc = mix(uHorizon*1.25, uSunCol*1.5 + 0.15, 0.25 + 0.5*pow(s, 3.0));
            c = mix(c, cc, cl * (1.0 - uNight*0.45));
          }
          // 星空與極光
          if (uNight > 0.01) {
            vec2 g = vec2(atan(d.z, d.x)*70.0, asin(clamp(d.y,-1.,1.))*70.0);
            vec2 id = floor(g); float r = h21(id);
            float star = smoothstep(0.16, 0.0, length(fract(g)-0.5 - (vec2(h21(id+3.1),h21(id+7.7))-0.5)*0.6)) * step(0.93, r);
            c += star * (0.7 + 0.5*sin(uTime*2.0 + r*90.0)) * uNight * smoothstep(0.05, 0.35, d.y) * 1.6;
            float a = atan(d.x, -d.z);
            for (int i = 0; i < 3; i++) {
              float fi = float(i);
              float w = texture2D(uNoise, vec2(a*0.16 + fi*0.31 + uTime*0.004, uTime*0.006 + fi*0.2)).r;
              float y0 = 0.16 + fi*0.12 + (w-0.5)*0.5;
              float ray = 0.55 + 0.45*texture2D(uNoise, vec2(a*2.2 + w*1.5, uTime*0.012)).g*2.0 - 0.3;
              float band = smoothstep(y0-0.015, y0+0.03, d.y) * exp(-max(d.y-y0,0.0)*6.5);
              vec3 ac = mix(vec3(0.08,0.95,0.55), vec3(0.5,0.22,0.95), clamp((d.y-y0)*3.6,0.0,1.0));
              c += ac * band * ray * uNight * 0.5;
            }
          }
          c += uSunCol * smoothstep(0.99935, 0.9997, s) * 22.0 * uDisc * (1.0 - uNight*0.6);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    scene.add(this.mesh);

    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality.shadow);
    this.sun.shadow.bias = -0.0009;
    this.sun.shadow.normalBias = 0.16;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 520;
    this.hemi = new THREE.HemisphereLight(0xbfdcff, 0x6d7a4a, 0.55);
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = new THREE.FogExp2(0xffffff, 0.00058);
    scene.environmentIntensity = 0.75;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.night = -1;
    this.setNight(0);
    this.bakeEnv();
    this.#clouds(quality);
  }

  /** 0 = 午後金光，1 = 極光之夜 */
  setNight(n, storm = 0) {
    if (Math.abs(n - this.night) < 0.001 && Math.abs(storm - (this.storm ?? 0)) < 0.001) return;
    this.night = n; this.storm = storm;
    U.uNight.value = n;
    U.uZenith.value.setRGB(0.03, 0.15, 0.5).lerp(new THREE.Color(0.008, 0.016, 0.075), n);
    U.uHorizon.value.setRGB(0.42, 0.62, 0.8).lerp(new THREE.Color(0.2, 0.15, 0.27), n);
    U.uSunCol.value.setRGB(1.0, 0.74, 0.46).lerp(new THREE.Color(0.55, 0.22, 0.16), n);
    U.uSun.value.set(-0.55, 0.42 - n * 0.3, -0.72).normalize();
    if (storm > 0) { U.uZenith.value.lerp(new THREE.Color(0.05, 0.02, 0.13), storm * 0.9); U.uHorizon.value.lerp(new THREE.Color(0.42, 0.15, 0.32), storm * 0.85); U.uSunCol.value.lerp(new THREE.Color(1.0, 0.3, 0.35), storm); }
    this.scene.fog.color.copy(U.uHorizon.value).multiplyScalar(0.95);
    this.sun.color.setRGB(1, 0.86, 0.66).lerp(new THREE.Color(0.62, 0.55, 0.95), n);
    this.sun.intensity = (4.3 - n * 2.4) * (1 - storm * 0.45);
    this.hemi.intensity = 0.55 + n * 1.0 + storm * 0.5;
    if (this.cloudMat) this.cloudMat.uniforms.uShade.value = n;
  }

  bakeEnv() {
    const s = new THREE.Scene();
    const m = new THREE.Mesh(this.mesh.geometry, this.mat);
    m.frustumCulled = false;
    s.add(m);
    this.mat.uniforms.uDisc.value = 0;
    const old = this.env;
    this.env = this.pmrem.fromScene(s, 0.02, 0.1, 10);
    this.mat.uniforms.uDisc.value = 1;
    this.scene.environment = this.env.texture;
    old?.dispose();
  }

  /** 積雲：柔邊公告板叢集，依距離排序 */
  #clouds(q) {
    const rng = mulberry32(77);
    const puffs = [];
    for (let i = 0; i < q.clouds; i++) {
      const a = rng() * Math.PI * 2, d = 260 + Math.sqrt(rng()) * 1500;
      const cx = Math.cos(a) * d, cz = Math.sin(a) * d - 120;
      const cy = 130 + rng() * 190, size = 30 + rng() * 60;
      const n = 16 + Math.floor(rng() * 14);
      for (let j = 0; j < n; j++) {
        const t = rng() * 2 - 1, u = rng() * 2 - 1;
        const up = Math.pow(rng(), 1.5) * (1 - Math.abs(t)) * 0.75;
        puffs.push({ x: cx + t * size * 1.7, y: cy + up * size, z: cz + u * size * 0.8, s: size * (0.75 + rng() * 0.65) * (1 - Math.abs(t) * 0.45), h: up, r: rng() });
      }
    }
    this.puffs = puffs;
    const g = new THREE.InstancedBufferGeometry();
    g.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.pA = new THREE.InstancedBufferAttribute(new Float32Array(puffs.length * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.pB = new THREE.InstancedBufferAttribute(new Float32Array(puffs.length * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aP', this.pA);
    g.setAttribute('aQ', this.pB);
    g.instanceCount = puffs.length;
    this.cloudMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...U, uShade: { value: 0 } },
      vertexShader: `attribute vec4 aP; attribute vec2 aQ; varying vec2 vU; varying vec3 vW; varying vec2 vQ; varying float vFade;
        void main(){
          vU = position.xy; vQ = aQ;
          vec4 mv = viewMatrix * vec4(aP.xyz, 1.0);
          float dist = -mv.z;
          vFade = smoothstep(4.0, aP.w*1.1, dist);
          float a = aQ.y*6.28; vec2 p = mat2(cos(a),-sin(a),sin(a),cos(a))*position.xy;
          mv.xy += p * aP.w * vec2(1.0,0.82);
          vW = aP.xyz + transpose(mat3(viewMatrix))*vec3(p*aP.w,0.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `${SKY_GLSL} uniform float uShade; varying vec2 vU; varying vec3 vW; varying vec2 vQ; varying float vFade;
        void main(){
          float r = length(vU);
          if (r > 1.0) discard;
          float n = texture2D(uNoise, vU*0.23 + vQ.y*3.7 + uTime*0.0015).r*0.6 + texture2D(uNoise, vU*0.5 + vQ.y*1.3).g*0.4;
          float a = smoothstep(1.0, 0.1, r + (n-0.5)*1.35);
          vec3 d = normalize(vW - cameraPosition);
          float s = max(dot(d, uSun), 0.0);
          float lit = clamp(0.42 + vQ.x*0.75 + vU.y*0.22 + (n-0.5)*0.7, 0.0, 1.0);
          vec3 c = mix(mix(uZenith, uHorizon, 0.62)*0.92, uSunCol*0.9 + vec3(0.42,0.46,0.52)*(1.0-uShade*0.8), lit);
          c += uSunCol * pow(s, 9.0) * (1.0 - a*0.6) * 1.1;
          float dist = length(vW - cameraPosition);
          c = mix(c, skyBase(normalize(vec3(d.x, 0.06, d.z))), 1.0 - exp(-dist*0.00055));
          gl_FragColor = vec4(c, a * 0.62 * vFade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.clouds = new THREE.Mesh(g, this.cloudMat);
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = 5;
    this.scene.add(this.clouds);
    this.sortT = 0;
  }

  update(dt, camera, focus, extent) {
    for (const p of this.puffs) { p.x += dt * 1.6; if (p.x > 1900) p.x -= 3800; }
    this.sortT -= dt;
    if (this.sortT <= 0) {
      this.sortT = 0.25;
      const c = camera.position;
      for (const p of this.puffs) p.d = (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2;
      this.puffs.sort((a, b) => b.d - a.d);
    }
    this.puffs.forEach((p, i) => { this.pA.setXYZW(i, p.x, p.y, p.z, p.s); this.pB.setXY(i, p.h, p.r); });
    this.pA.needsUpdate = this.pB.needsUpdate = true;

    // 陰影相機跟著玩家，並對齊貼圖格避免閃爍
    const cam = this.sun.shadow.camera;
    if (Math.abs(cam.right - extent) > 1) {
      cam.left = cam.bottom = -extent; cam.right = cam.top = extent; cam.updateProjectionMatrix();
    }
    const snap = (extent * 2) / this.sun.shadow.mapSize.x * 8;
    this.sun.target.position.set(Math.round(focus.x / snap) * snap, Math.round(focus.y / snap) * snap, Math.round(focus.z / snap) * snap);
    this.sun.position.copy(this.sun.target.position).addScaledVector(U.uSun.value, 260);
  }
}

import * as THREE from 'three';
import { U } from '../core/shared.js';
import { mulberry32 } from '../core/noise.js';
import { DragonModel } from '../actors/dragon.js';

/** 生態：海鳥群、天空巨鰩、野生龍、空氣中的花粉與螢光 */
export class Life {
  constructor(scene, q) {
    const rng = mulberry32(8);
    // 海鳥（頂點 shader 拍翅與繞圈）
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.55, 0, 0, -0.5, 1.5, 0, -0.1, 0, 0, 0.55, -1.5, 0, -0.1, 0, 0, -0.5], 3));
    const N = q.touch ? 60 : 150, a = new Float32Array(N * 4), b = new Float32Array(N * 4), flock = [[40, 60, 190], [-60, 70, -30], [330, 80, -200], [-360, 60, -150], [100, 170, -560], [-330, 85, 320]];
    for (let i = 0; i < N; i++) {
      const f = flock[i % flock.length];
      a.set([f[0] + rng() * 50 - 25, f[1] + rng() * 26, f[2] + rng() * 50 - 25, 35 + rng() * 60], i * 4); b.set([rng() * 6.28, 0.1 + rng() * 0.12, rng() * 6.28, 0.55 + rng() * 0.4], i * 4);
    }
    g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = N;
    const birds = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U },
      vertexShader: `attribute vec4 aA, aB; uniform float uTime; varying float vS; void main(){ float t = aB.x + uTime*aB.y; vec3 p = position*aB.w; float w = abs(position.x)/1.5;
        p.y += w*sin(uTime*8.0*(0.7+aB.w*0.5)+aB.z)*0.55*smoothstep(-0.4,0.5,sin(uTime*0.7+aB.z)) + w*0.12; vec2 f = vec2(-sin(t), cos(t)), r = vec2(cos(t), sin(t));
        vec3 c = vec3(aA.x + r.x*aA.w, aA.y + sin(uTime*0.4+aB.z)*4.0, aA.z + r.y*aA.w); p.y += p.x*0.3; vec3 o = vec3(r.x*p.x + f.x*p.z, p.y, r.y*p.x + f.y*p.z); vS = 0.75 + w*0.25; gl_Position = projectionMatrix*viewMatrix*vec4(c+o,1.0); }`,
      fragmentShader: `uniform vec3 uHorizon; uniform float uNight; varying float vS; void main(){ gl_FragColor = vec4(mix(vec3(0.95,0.93,0.9)*vS, uHorizon, 0.25)*(1.0-uNight*0.7), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` }));
    birds.frustumCulled = false; scene.add(birds);

    // 天空巨鰩
    const rg = new THREE.PlaneGeometry(2, 1, 28, 14), p = rg.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i), v = p.getY(i) * 2, au = Math.abs(u), ch = Math.pow(1 - au, 0.75);
      p.setXYZ(i, u * 17, Math.sqrt(Math.max(0, 1 - v * v)) * 2.2 * Math.pow(1 - au, 2), v * 8 * ch - au * au * 5);
      const s = Math.pow(1 - au, 2) * 0.25 + (Math.sin(u * 30) * Math.sin(v * 9) > 0.72 ? 0.5 : 0); col.push(0.09 + s * 0.6, 0.2 + s * 0.9, 0.34 + s);
    }
    rg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); rg.computeVertexNormals();
    const rm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 });
    rm.onBeforeCompile = (s) => { s.uniforms.uTime = U.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat q = abs(position.x)/17.0; transformed.y += sin(uTime*1.1 - q*2.2)*q*q*8.0;'); };
    this.rays = [[0, 190, -60, 260, 0.035, 1], [-60, 150, 90, 330, -0.028, 0.7], [80, 230, -300, 300, 0.025, 1.25]].map(([x, y, z, R, w, s]) => {
      const m = new THREE.Mesh(rg, rm); m.scale.setScalar(s); m.frustumCulled = false; const gp = new THREE.Group(); gp.add(m);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.4, 20, 5), rm); tail.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(tail.geometry.attributes.position.count * 3).fill(0.12), 3)); tail.rotation.x = -Math.PI / 2; tail.position.z = -16 * s; gp.add(tail);
      scene.add(gp); return { gp, x, y, z, R, w, a: rng() * 6 };
    });

    // 野生龍
    this.wild = (q.touch ? ['plume', 'moss'] : ['plume', 'moss', 'frost']).map((id, i) => {
      const d = new DragonModel(id, { hero: false, rare: i === 1 }); d.root.scale.setScalar([1.5, 1.2, 1.9][i]); scene.add(d.root);
      d.mesh.castShadow = d.wings.castShadow = false;
      return { d, a: i * 2.1, R: [150, 210, 270][i], y: [95, 130, 165][i], w: [0.12, -0.1, 0.08][i], c: [[0, 0], [-60, -120], [60, -250]][i] };
    });

    // 花粉 / 夜間螢光：以 modulo 包覆在鏡頭周圍
    const M = q.touch ? 220 : 520, pp = new Float32Array(M * 3); for (let i = 0; i < pp.length; i++) pp[i] = rng();
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    this.motes = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uPx: { value: q.dpr } },
      vertexShader: `uniform float uTime, uPx, uNight; varying float vA; void main(){ vec3 b = vec3(38.0,18.0,38.0); vec3 p = position*b + vec3(uTime*0.7 + sin(uTime*0.6+position.y*30.0), sin(uTime*0.8+position.x*40.0)*0.7, uTime*0.3);
        p = mod(p - cameraPosition, b) - b*0.5 + cameraPosition; vec4 mv = viewMatrix*vec4(p,1.0); float d = -mv.z; vA = smoothstep(0.8,3.0,d)*smoothstep(19.0,10.0,d)*(0.45+0.55*sin(uTime*2.0+position.z*50.0))*(1.0+uNight*1.5); gl_PointSize = uPx*(30.0+uNight*18.0)/d; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform float uNight; varying float vA; void main(){ float r = length(gl_PointCoord-0.5)*2.0; float a = pow(max(1.0-r,0.0),2.0)*vA; gl_FragColor = vec4(mix(vec3(1.0,0.85,0.5), vec3(0.4,1.0,0.7), uNight)*1.1, a*0.8); }` }));
    this.motes.frustumCulled = false; scene.add(this.motes);
  }
  update(dt, focus, gather) {
    for (const r of this.rays) { r.a += dt * r.w; r.gp.position.set(r.x + Math.cos(r.a) * r.R, r.y + Math.sin(r.a * 3) * 8, r.z + Math.sin(r.a) * r.R); r.gp.rotation.set(0, Math.atan2(-Math.sin(r.a) * Math.sign(r.w), Math.cos(r.a) * Math.sign(r.w)), 0.12 * Math.sign(r.w)); }
    this.wild.forEach((w, i) => {
      w.a += dt * w.w * (gather ? 2.2 : 1);
      const R = gather ? 34 + i * 13 : w.R, cx = gather ? focus.x : w.c[0], cz = gather ? focus.z : w.c[1], y = gather ? focus.y + 8 + i * 6 : w.y;
      const t = new THREE.Vector3(cx + Math.cos(w.a) * R, y + Math.sin(w.a * 2.3) * 6, cz + Math.sin(w.a) * R);
      if (!w.init) { w.d.root.position.copy(t); w.init = 1; } else w.d.root.position.lerp(t, 1 - Math.exp(-(gather ? 1.1 : 4) * dt));
      const s = Math.sign(w.w); w.d.root.rotation.set(0, Math.atan2(-Math.sin(w.a) * s, Math.cos(w.a) * s), 0.35 * s);
      w.d.update(dt, { fly: 1, speed: 24, flap: Math.max(0, Math.sin(w.a * 9 + i)) * 0.75, turn: -s * 0.4, glow: 1 });
    });
  }
}

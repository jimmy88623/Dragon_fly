import * as THREE from 'three';
import { U } from '../core/shared.js';

/** 單一粒子池：火焰、水花、光塵、塵土都由這裡產生 */
export class Particles {
  constructor(scene, dpr, max = 1400) {
    this.max = max; this.i = 0;
    this.p = Array.from({ length: max }, () => ({ life: 0 }));
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.dat = new THREE.BufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('aC', this.col); g.setAttribute('aD', this.dat);
    // 預乘 alpha：aD.y=1 為加亮，0 為一般混合
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uH: { value: 800 } },
      vertexShader: `attribute vec4 aC; attribute vec2 aD; uniform float uH; varying vec4 vC; varying float vA; void main(){ vC=aC; vA=aD.y; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(aD.x*uH/max(-mv.z,0.1), 420.0); gl_Position=projectionMatrix*mv; if(aC.a<=0.0) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: `varying vec4 vC; varying float vA; void main(){ float r=length(gl_PointCoord-0.5)*2.0; float a=vC.a*pow(max(1.0-r,0.0),1.4); gl_FragColor=vec4(vC.rgb*a, a*(1.0-vA)); }` });
    this.obj = new THREE.Points(g, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = 9; scene.add(this.obj);
  }
  emit(o) {
    const p = this.p[this.i]; this.i = (this.i + 1) % this.max;
    Object.assign(p, { x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, life: o.life, max: o.life, s0: o.size, s1: o.end ?? o.size, r: o.r, g: o.g, b: o.b, a: o.a ?? 1, add: o.add ?? 1, grav: o.grav || 0, drag: o.drag || 0 });
  }
  burst(pos, n, o) {
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * 6.283, r = Math.sqrt(1 - u * u), v = o.speed * (0.35 + Math.random() * 0.65);
      this.emit({ ...o, x: pos.x, y: pos.y, z: pos.z, vx: Math.cos(a) * r * v + (o.vx || 0), vy: u * v + (o.vy || 0), vz: Math.sin(a) * r * v + (o.vz || 0), life: o.life * (0.5 + Math.random() * 0.5) });
    }
  }
  update(dt, h) {
    this.mat.uniforms.uH.value = h;
    for (let i = 0; i < this.max; i++) {
      const p = this.p[i];
      if (p.life <= 0) { if (this.col.array[i * 4 + 3] !== 0) this.col.array[i * 4 + 3] = 0; continue; }
      p.life -= dt; const t = 1 - Math.max(0, p.life) / p.max, k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      this.pos.setXYZ(i, p.x, p.y, p.z); this.dat.setXY(i, p.s0 + (p.s1 - p.s0) * t, p.add);
      this.col.setXYZW(i, p.r, p.g, p.b, p.life > 0 ? p.a * Math.min(1, (1 - t) * 1.6) * Math.min(1, t * 12 + 0.2) : 0);
    }
    this.pos.needsUpdate = this.col.needsUpdate = this.dat.needsUpdate = true;
  }
}

/** 翼尖氣流帶 */
export class Trail {
  constructor(scene, n = 46) {
    this.n = n; this.pts = [];
    const g = new THREE.BufferGeometry(); this.a = new THREE.BufferAttribute(new Float32Array(n * 6), 3); this.o = new THREE.BufferAttribute(new Float32Array(n * 2), 1);
    g.setAttribute('position', this.a); g.setAttribute('aO', this.o);
    const idx = []; for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx);
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uA: { value: 0 }, uNight: U.uNight },
      vertexShader: `attribute float aO; varying float v; void main(){ v=aO*smoothstep(7.0,16.0,distance(position,cameraPosition)); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform float uA,uNight; varying float v; void main(){ gl_FragColor=vec4(mix(vec3(1.0),vec3(0.5,1.0,0.8),uNight), v*v*uA*0.55); }` }));
    this.m.frustumCulled = false; this.m.renderOrder = 8; scene.add(this.m);
  }
  update(p, alpha, dt) {
    this.m.material.uniforms.uA.value += (alpha - this.m.material.uniforms.uA.value) * Math.min(1, dt * 5);
    this.pts.unshift(p.clone()); if (this.pts.length > this.n) this.pts.pop();
    for (let i = 0; i < this.n; i++) { const q = this.pts[Math.min(i, this.pts.length - 1)], w = 0.075 * (1 - i / this.n); this.a.setXYZ(i * 2, q.x, q.y + w, q.z); this.a.setXYZ(i * 2 + 1, q.x, q.y - w, q.z); this.o.setX(i * 2, 1 - i / this.n); this.o.setX(i * 2 + 1, 1 - i / this.n); }
    this.a.needsUpdate = this.o.needsUpdate = true;
  }
  clear() { this.pts.length = 0; this.m.material.uniforms.uA.value = 0; }
}

/** 風之環 */
export class Rings {
  constructor(scene) {
    this.group = new THREE.Group(); scene.add(this.group);
    const c = new THREE.CatmullRomCurve3([[35, 38, 105], [70, 30, 175], [40, 24, 235], [0, 20, 262], [-55, 34, 268], [-125, 62, 235], [-175, 92, 165], [-165, 118, 80], [-105, 122, 20], [-20, 104, -30]].map((p) => new THREE.Vector3(...p)));
    this.rings = [];
    for (let i = 0; i < 10; i++) {
      const t = i / 9, p = c.getPoint(t), d = c.getTangent(t), m = new THREE.Mesh(new THREE.TorusGeometry(7.5, 0.32, 10, 56), new THREE.MeshBasicMaterial({ color: 0xffc860, transparent: true }));
      const inner = new THREE.Mesh(new THREE.CircleGeometry(7.2, 40), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U, uA: { value: 1 } }, vertexShader: `varying vec2 v; void main(){ v=uv-0.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `uniform sampler2D uNoise; uniform float uTime,uA; varying vec2 v; void main(){ float r=length(v)*2.0; float a=atan(v.y,v.x)/6.283; float n=texture2D(uNoise,vec2(a*2.0+r*0.4-uTime*0.05,r*0.4-uTime*0.12)).r; gl_FragColor=vec4(vec3(1.0,0.75,0.3)*pow(r,3.0)*n*uA*0.9,1.0); }` }));
      m.add(inner); m.position.copy(p); m.lookAt(p.clone().add(d)); this.group.add(m); this.rings.push({ m, inner, p, d, pass: 0 });
    }
    this.i = 0; this.group.visible = false;
  }
  reset() { this.i = 0; for (const r of this.rings) r.pass = 0; }
  get target() { return this.rings[this.i]?.p; }
  update(dt, pos, prev) {
    let hit = false; const t = U.uTime.value;
    this.rings.forEach((r, k) => {
      const cur = k === this.i, col = cur ? 2.4 : 0.8;
      if (k < this.i) { r.pass = Math.min(1, r.pass + dt * 1.8); r.m.scale.setScalar(1 + r.pass * 0.7); r.m.visible = r.pass < 1; r.m.material.opacity = 1 - r.pass; } else { r.m.visible = k < this.i + 4; r.m.scale.setScalar(cur ? 1 + Math.sin(t * 4) * 0.03 : 0.94); r.m.material.opacity = cur ? 1 : 0.45; }
      r.m.material.color.setRGB(1.0 * col, 0.72 * col, 0.28 * col); r.inner.material.uniforms.uA.value = (cur ? 1 : 0.3) * (1 - r.pass);
    });
    const r = this.rings[this.i];
    if (r && prev) { const a = prev.clone().sub(r.p).dot(r.d), b = pos.clone().sub(r.p).dot(r.d); if ((a < 0) !== (b < 0) && pos.distanceTo(r.p) < 10) { this.i++; hit = true; } }
    return hit;
  }
}

/** 收集物：星莓與天羽 */
export class Pickups {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    const berryM = new THREE.MeshStandardMaterial({ color: 0xff6a3a, emissive: 0xff4a18, emissiveIntensity: 1.5, roughness: 0.3 }), leafM = new THREE.MeshStandardMaterial({ color: 0x6fc04a, side: THREE.DoubleSide });
    const mk = () => { const g = new THREE.Group(); for (const [x, y, z] of [[0, 0, 0], [0.17, 0.06, 0.05], [-0.1, 0.05, 0.14], [0.03, 0.18, 0.05]]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), berryM); m.position.set(x, y, z); m.castShadow = true; g.add(m); } for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.16, 5), leafM); l.scale.set(1, 0.45, 1); l.position.set(Math.cos(i * 2.1) * 0.13, 0.33, Math.sin(i * 2.1) * 0.13); l.rotation.set(-1.1, i * 2.1, 0); g.add(l); } return g; };
    this.mkBerry = mk; this.berries = []; this.feathers = [];
    for (const [x, z] of [[14, 52], [-18, 50], [22, 34], [-24, 30], [4, 14], [-8, 62]]) { const o = mk(); o.position.set(x, world.terrain.heightAt(x, z) + 0.75, z); scene.add(o); this.berries.push({ o, got: false, y: o.position.y }); }
    const shape = new THREE.PlaneGeometry(1, 1, 6, 12), p = shape.attributes.position, c = [];
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) * 2, t = p.getY(i) + 0.5, w = Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.06)), 0.6) * 0.42; p.setXYZ(i, u * w + Math.sin(t * 2) * 0.2, (t - 0.5) * 2.6, u * u * 0.12); const k = 1 - Math.abs(u) * 0.35; c.push(k * 0.45, k * 0.95, k); }
    shape.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); shape.computeVertexNormals();
    const fm = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0x2ad0ff, emissiveIntensity: 0.9, side: THREE.DoubleSide, roughness: 0.4 });
    const spots = []; for (const q of world.build.platforms) spots.push([q.x, q.y + 4, q.z]);
    for (const [x, z, , R] of world.build.archList) spots.push([x, R * 0.62, z]);
    spots.push([60, 238, -710], [-78, 88, -72], [-88, 60, 196], [228, 70, 50], [-243, 82, 98], [135, 68, -272], [462, 112, -290], [-470, 78, -250], [-330, 34, 464], [420, 42, 350], [26, 66, -34], [320, 60, -120]);
    this.total = spots.length;
    spots.forEach(([x, y, z], i) => { const o = new THREE.Mesh(shape, fm); o.position.set(x, Math.max(y, world.terrain.heightAt(x, z) + 5), z); scene.add(o); this.feathers.push({ o, i, got: false, y: o.position.y }); });
  }
  reset() { for (const b of [...this.berries, ...this.feathers]) { b.got = false; b.o.visible = true; } }
  update(dt, pos, reach) {
    const t = U.uTime.value, out = { berry: 0, feather: 0, at: null };
    for (const b of this.berries) if (!b.got) { b.o.rotation.y += dt; b.o.position.y = b.y + Math.sin(t * 2 + b.y * 9) * 0.1; if (pos.distanceTo(b.o.position) < 1.9 && reach < 3) { b.got = true; b.o.visible = false; out.berry++; out.at = b.o.position; } }
    for (const b of this.feathers) if (!b.got) { b.o.rotation.y += dt * 1.4; b.o.position.y = b.y + Math.sin(t * 1.5 + b.i) * 0.5; if (pos.distanceTo(b.o.position) < reach + 2) { b.got = true; b.o.visible = false; out.feather++; out.at = b.o.position; } }
    return out;
  }
}

import * as THREE from 'three';

/** 建築積木：把許多小幾何體合併成單一頂點上色網格，減少 draw call */
export class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.stack = [new THREE.Matrix4()]; }
  push(pos, rotY = 0, scale = 1) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3().setScalar(scale));
    this.stack.push(this.stack.at(-1).clone().multiply(m));
    return this;
  }
  pop() { this.stack.pop(); return this; }
  add(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], jitter = 0) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
    g.applyMatrix4(this.stack.at(-1).clone().multiply(m));
    const c = new THREE.Color(color), P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i));
      const k = 1 + (jitter ? (Math.abs(Math.sin(Math.floor(i / 6) * 12.9898) * 43758.5453) % 1 - 0.5) * jitter : 0);
      this.c.push(c.r * k, c.g * k, c.b * k);
    }
    return this;
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    const m = new THREE.Mesh(g, mat ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}
export const G = {
  box: (x, y, z) => new THREE.BoxGeometry(x, y, z),
  cyl: (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n),
  cone: (r, h, n = 14) => new THREE.ConeGeometry(r, h, n),
  sph: (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b),
  tor: (r, t, a = 8, b = 28, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, a, b, arc),
  lathe: (pts, n = 20) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), n),
};

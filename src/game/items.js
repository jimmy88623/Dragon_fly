import * as THREE from 'three';
import { ISLAND_RADIUS, mulberry32 } from './world.js';

const PICKUP_DISTANCE = 1.2;
const FRUIT_COUNT = 6;

/** 散落在島上的發光果實 */
export class Fruits {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.geo = new THREE.IcosahedronGeometry(0.22, 0);
    this.mat = new THREE.MeshStandardMaterial({
      color: 0xff8f5a,
      emissive: 0xff5a2e,
      emissiveIntensity: 0.6,
      flatShading: true,
    });
    this.time = 0;
    this.reset();
  }

  reset() {
    for (const f of this.items) this.scene.remove(f);
    this.items = [];
    const rng = mulberry32(Math.floor(Math.random() * 1e6));
    for (let i = 0; i < FRUIT_COUNT; i++) {
      const a = rng() * Math.PI * 2;
      const d = 3 + rng() * (ISLAND_RADIUS - 5);
      const m = new THREE.Mesh(this.geo, this.mat);
      m.position.set(Math.cos(a) * d, 0.5, Math.sin(a) * d);
      m.castShadow = true;
      m.userData.phase = rng() * Math.PI * 2;
      this.scene.add(m);
      this.items.push(m);
    }
  }

  /** 回傳這一幀撿到的數量 */
  update(dt, player) {
    this.time += dt;
    let picked = 0;
    this.items = this.items.filter((m) => {
      m.rotation.y += dt * 1.5;
      m.position.y = 0.5 + Math.sin(this.time * 2 + m.userData.phase) * 0.12;
      const dx = m.position.x - player.position.x;
      const dz = m.position.z - player.position.z;
      if (dx * dx + dz * dz < PICKUP_DISTANCE * PICKUP_DISTANCE) {
        this.scene.remove(m);
        picked++;
        return false;
      }
      return true;
    });
    return picked;
  }

  get remaining() {
    return this.items.length;
  }
}

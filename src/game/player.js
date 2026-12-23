import * as THREE from 'three';
import { loadModel, toonMaterial } from './models.js';
import { ISLAND_RADIUS } from './world.js';

const SPEED = 6;
export const CAMERA_OFFSET = new THREE.Vector3(0, 7, 10);

export class Player {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.position.set(0, 0, 8);
    scene.add(this.root);
    this.fruits = 0;
    this.velocity = new THREE.Vector3();
    this.anim = null;
    this.#buildPlaceholder();
    this.#tryLoadModel();
  }

  #buildPlaceholder() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.8, 4, 8), toonMaterial(0xd9674e));
    body.position.y = 0.75;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), toonMaterial(0xf1c9a5));
    head.position.y = 1.5;
    for (const m of [body, head]) m.castShadow = true;
    g.add(body, head);
    this.placeholder = g;
    this.root.add(g);
  }

  async #tryLoadModel() {
    const model = await loadModel('player');
    if (!model) return;
    this.root.remove(this.placeholder);
    this.root.add(model.scene);
    this.anim = model;
    model.actions.idle?.play();
  }

  update(dt, input, camera) {
    const dir = new THREE.Vector3(input.x, 0, input.z);
    if (dir.lengthSq() > 0) {
      dir.normalize();
      this.root.rotation.y = Math.atan2(dir.x, dir.z);
    }
    this.velocity.copy(dir).multiplyScalar(SPEED);
    this.root.position.addScaledVector(this.velocity, dt);

    // 不要走出島外
    const flat = new THREE.Vector2(this.root.position.x, this.root.position.z);
    const max = ISLAND_RADIUS - 0.8;
    if (flat.length() > max) {
      flat.setLength(max);
      this.root.position.x = flat.x;
      this.root.position.z = flat.y;
    }

    this.#playAnim(dir.lengthSq() > 0 ? 'walk' : 'idle');
    this.anim?.mixer?.update(dt);

    // 鏡頭平滑跟隨
    const target = this.root.position.clone().add(CAMERA_OFFSET);
    camera.position.lerp(target, 1 - Math.exp(-5 * dt));
    camera.lookAt(this.root.position.x, this.root.position.y + 1, this.root.position.z);
  }

  #playAnim(name) {
    if (!this.anim || this.currentAnim === name) return;
    const next = this.anim.actions[name];
    if (!next) return;
    this.anim.actions[this.currentAnim]?.fadeOut(0.2);
    next.reset().fadeIn(0.2).play();
    this.currentAnim = name;
  }

  get position() {
    return this.root.position;
  }
}

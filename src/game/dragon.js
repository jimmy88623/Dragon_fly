import * as THREE from 'three';
import { loadModel, toonMaterial } from './models.js';
import { ISLAND_RADIUS } from './world.js';

export const FEED_DISTANCE = 2.5;
const WARY_DISTANCE = 2.0;
const TRUST_PER_FEED = 20;

/** 原創幼龍 Ember：好奇但膽小 */
export class Dragon {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.position.set(0, 0, -3);
    scene.add(this.root);
    this.trust = 0;
    this.time = 0;
    this.wanderTarget = this.root.position.clone();
    this.wanderTimer = 0;
    this.anim = null;
    this.#buildPlaceholder();
    this.#tryLoadModel();
  }

  #buildPlaceholder() {
    const g = new THREE.Group();
    const teal = toonMaterial(0x3fb8a4);
    const belly = toonMaterial(0xf3e2b3);
    const glow = new THREE.MeshStandardMaterial({ color: 0xffd36b, emissive: 0xffb02e, emissiveIntensity: 0.8, flatShading: true });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), teal);
    body.scale.set(1, 0.85, 1.25);
    body.position.y = 0.6;
    const tummy = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), belly);
    tummy.position.set(0, 0.5, 0.25);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), teal);
    head.position.set(0, 1.15, 0.55);
    const eyeGeo = new THREE.SphereGeometry(0.07, 6, 6);
    const eyeMat = toonMaterial(0x1f2d36);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.15, 1.22, 0.88);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.15;

    const wingGeo = new THREE.ConeGeometry(0.35, 0.7, 3);
    const wingL = new THREE.Mesh(wingGeo, teal);
    wingL.position.set(-0.55, 0.95, -0.1);
    wingL.rotation.z = Math.PI / 2.4;
    const wingR = wingL.clone();
    wingR.position.x = 0.55;
    wingR.rotation.z = -Math.PI / 2.4;

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 6), teal);
    tail.position.set(0, 0.5, -0.95);
    tail.rotation.x = -Math.PI / 2.2;
    const fin = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), glow);
    fin.position.set(0, 0.42, -1.42);

    for (const m of [body, tummy, head, wingL, wingR, tail, fin]) m.castShadow = true;
    g.add(body, tummy, head, eyeL, eyeR, wingL, wingR, tail, fin);
    this.wings = [wingL, wingR];
    this.placeholder = g;
    this.root.add(g);
  }

  async #tryLoadModel() {
    const model = await loadModel('dragon_baby');
    if (!model) return;
    this.root.remove(this.placeholder);
    this.wings = null;
    this.root.add(model.scene);
    this.anim = model;
    model.actions.idle?.play();
  }

  get tamed() {
    return this.trust >= 100;
  }

  feed() {
    this.trust = Math.min(100, this.trust + TRUST_PER_FEED);
    this.hop = 0.5;
    this.anim?.actions.eat?.reset().play();
  }

  update(dt, player) {
    this.time += dt;
    const pos = this.root.position;
    const toPlayer = new THREE.Vector3().subVectors(player.position, pos).setY(0);
    const dist = toPlayer.length();

    let speed = 0;
    if (this.tamed) {
      // 馴服後跟著玩家
      if (dist > 2.2) {
        this.wanderTarget.copy(player.position);
        speed = 4.5;
      }
    } else if (dist < WARY_DISTANCE && player.fruits === 0) {
      // 膽小：沒帶食物靠太近就後退
      this.wanderTarget.copy(pos).addScaledVector(toPlayer.normalize(), -2.5);
      speed = 3.5;
    } else {
      this.wanderTimer -= dt;
      if (this.wanderTimer <= 0) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.random() * (ISLAND_RADIUS - 4);
        this.wanderTarget.set(Math.cos(a) * d, 0, Math.sin(a) * d);
        this.wanderTimer = 3 + Math.random() * 3;
      }
      speed = 1.5;
    }

    const move = new THREE.Vector3().subVectors(this.wanderTarget, pos).setY(0);
    if (move.length() > 0.3 && speed > 0) {
      move.normalize();
      pos.addScaledVector(move, speed * dt);
      this.root.rotation.y = Math.atan2(move.x, move.z);
    } else if (dist < FEED_DISTANCE + 1) {
      this.root.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
    }

    // 保持在島上
    const flat = new THREE.Vector2(pos.x, pos.z);
    if (flat.length() > ISLAND_RADIUS - 1.2) {
      flat.setLength(ISLAND_RADIUS - 1.2);
      pos.x = flat.x;
      pos.z = flat.y;
    }

    // 佔位模型的簡單動畫：拍翅、呼吸、餵食時跳一下
    this.hop = Math.max(0, (this.hop ?? 0) - dt);
    pos.y = Math.sin((this.hop / 0.5) * Math.PI) * 0.4;
    if (this.wings) {
      const flap = Math.sin(this.time * (speed > 2 ? 14 : 4)) * 0.3;
      this.wings[0].rotation.z = Math.PI / 2.4 + flap;
      this.wings[1].rotation.z = -Math.PI / 2.4 - flap;
      this.placeholder.scale.setScalar(1 + Math.sin(this.time * 2) * 0.02);
    }
    this.anim?.mixer?.update(dt);
  }
}

import * as THREE from 'three';
import { toonMaterial } from './models.js';

export const ISLAND_RADIUS = 14;

export function createWorld(scene) {
  scene.background = new THREE.Color(0x9fd3ea);
  scene.fog = new THREE.Fog(0x9fd3ea, 30, 90);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x88a0b0, 1.2);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2d6, 2.2);
  sun.position.set(12, 20, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = sun.shadow.camera;
  s.left = s.bottom = -20;
  s.right = s.top = 20;
  scene.add(sun);

  // 主島
  scene.add(makeIsland(ISLAND_RADIUS, new THREE.Vector3(0, 0, 0)));

  // 遠方小浮空島（飛行里程碑會用到）
  const far = [
    [30, 6, -25, 5],
    [-35, 10, -15, 4],
    [10, 14, -45, 6],
  ];
  for (const [x, y, z, r] of far) scene.add(makeIsland(r, new THREE.Vector3(x, y, z)));

  // 樹與岩石點綴
  const rng = mulberry32(7);
  for (let i = 0; i < 10; i++) {
    const a = rng() * Math.PI * 2;
    const d = 7 + rng() * 5.5;
    const pos = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d);
    scene.add(rng() > 0.4 ? makeTree(pos, rng) : makeRock(pos, rng));
  }

  return { sun };
}

function makeIsland(radius, pos) {
  const group = new THREE.Group();
  const top = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 0.92, 1, 24),
    toonMaterial(0x7cc46a),
  );
  top.position.y = -0.5;
  top.receiveShadow = true;
  const bottom = new THREE.Mesh(
    new THREE.ConeGeometry(radius * 0.92, radius * 1.1, 12),
    toonMaterial(0x8a6a4f),
  );
  bottom.rotation.x = Math.PI;
  bottom.position.y = -1 - radius * 0.55;
  group.add(top, bottom);
  group.position.copy(pos);
  return group;
}

function makeTree(pos, rng) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 1.2, 6), toonMaterial(0x7a5538));
  trunk.position.y = 0.6;
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 + rng() * 0.4, 0), toonMaterial(0x3f9e5a));
  crown.position.y = 1.8;
  for (const m of [trunk, crown]) m.castShadow = true;
  g.add(trunk, crown);
  g.position.copy(pos);
  g.userData.solid = 0.6;
  return g;
}

function makeRock(pos, rng) {
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5 + rng() * 0.4, 0), toonMaterial(0x9aa4a8));
  rock.position.copy(pos).setY(0.3);
  rock.rotation.set(rng(), rng(), rng());
  rock.castShadow = true;
  return rock;
}

export function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

import * as THREE from 'three';
import { createWorld } from './game/world.js';
import { Player, CAMERA_OFFSET } from './game/player.js';
import { Dragon, FEED_DISTANCE } from './game/dragon.js';
import { Fruits } from './game/items.js';
import { HUD } from './game/ui.js';
import { TouchControls, isTouchDevice } from './game/touch.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 7, 18);

createWorld(scene);
let player = new Player(scene);
let dragon = new Dragon(scene);
const fruits = new Fruits(scene);
const hud = new HUD();
const touch = new TouchControls({ onFeed: () => tryFeed(), onRestart: () => restart() });

// ---- 輸入 ----
const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyE') tryFeed();
  if (e.code === 'KeyR') restart();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

function readInput() {
  const x = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const z = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  // 鍵盤與搖桿合併（搖桿有輸入時優先）
  const t = touch.vector;
  if (t.x !== 0 || t.z !== 0) return t;
  return { x, z };
}

// ---- 遊戲邏輯 ----
function distToDragon() {
  return player.position.distanceTo(dragon.root.position);
}

function tryFeed() {
  if (dragon.tamed || player.fruits === 0 || distToDragon() > FEED_DISTANCE) return;
  player.fruits--;
  dragon.feed();
  hud.setFruits(player.fruits);
  hud.setTrust(dragon.trust);
  if (dragon.tamed) {
    hud.showBanner('馴服成功！', `Ember 現在願意跟著你了 · ${isTouchDevice ? '點 ↻' : '按 R'} 重新開始`);
  }
}

function restart() {
  scene.remove(player.root, dragon.root);
  player = new Player(scene);
  dragon = new Dragon(scene);
  fruits.reset();
  hud.setFruits(0);
  hud.setTrust(0);
  hud.hideBanner();
}

function updateHint() {
  const near = distToDragon() < FEED_DISTANCE;
  touch.setFeedEnabled(!dragon.tamed && near && player.fruits > 0);
  if (dragon.tamed) return hud.setHint('');
  if (near && player.fruits > 0) return hud.setHint(isTouchDevice ? '點「餵食」餵 Ember' : '按 E 餵食 Ember');
  if (near) return hud.setHint('Ember 有點害怕…先去撿果實吧');
  if (player.fruits === 0 && fruits.remaining === 0) return hud.setHint(`果實吃完了，${isTouchDevice ? '點 ↻' : '按 R'} 重新開始`);
  hud.setHint('');
}

// ---- 主迴圈 ----
const clock = new THREE.Clock();
function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  player.update(dt, readInput(), camera);
  dragon.update(dt, player);
  const picked = fruits.update(dt, player);
  if (picked) {
    player.fruits += picked;
    hud.setFruits(player.fruits);
  }
  updateHint();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
tick();

// 直式螢幕視野較窄，加大 FOV 讓畫面看得到更多
function fitCamera() {
  camera.aspect = window.innerWidth / window.innerHeight;
  const portrait = camera.aspect < 1;
  camera.fov = portrait ? 70 : 55;
  // 直式時鏡頭拉高、往下看，減少空白天空
  CAMERA_OFFSET.set(0, portrait ? 13 : 7, portrait ? 11 : 10);
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
fitCamera();
window.addEventListener('resize', fitCamera);

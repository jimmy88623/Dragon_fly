import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// 由 Vite 在建置時找出 src/assets/models/ 底下所有 .glb
const modelUrls = import.meta.glob('../assets/models/*.glb', {
  eager: true,
  query: '?url',
  import: 'default',
});

const loader = new GLTFLoader();

/**
 * 載入指定名稱的 .glb；檔案不存在時回傳 null，讓呼叫端使用幾何體佔位。
 * @param {string} name 例如 'dragon_baby'
 */
export async function loadModel(name) {
  const url = modelUrls[`../assets/models/${name}.glb`];
  if (!url) return null;
  try {
    const gltf = await loader.loadAsync(url);
    gltf.scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    const mixer = gltf.animations.length ? new THREE.AnimationMixer(gltf.scene) : null;
    const actions = {};
    if (mixer) {
      for (const clip of gltf.animations) actions[clip.name] = mixer.clipAction(clip);
    }
    return { scene: gltf.scene, mixer, actions };
  } catch (err) {
    console.warn(`[models] 載入 ${name}.glb 失敗，改用佔位幾何體`, err);
    return null;
  }
}

export function toonMaterial(color) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.8 });
}

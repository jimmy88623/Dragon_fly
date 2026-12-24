import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const TEX = import.meta.glob('../assets/tex/*.webp', { eager: true, query: '?url', import: 'default' });
const GLB = import.meta.glob('../assets/models/*.glb', { eager: true, query: '?url', import: 'default' });

/** 材質貼圖與雕塑模型的載入與快取。高模在背景載入，未就緒前先用低模 */
class Assets {
  constructor() { this.tex = {}; this.geo = {}; this.loader = new GLTFLoader(); this.pending = {}; this.lowOnly = false; }
  async textures(aniso = 4) {
    const L = new THREE.TextureLoader();
    await Promise.all(Object.entries(TEX).map(async ([k, url]) => { const n = k.match(/([^/]+)\.webp$/)[1], t = await L.loadAsync(url); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.colorSpace = n.endsWith('_n') ? THREE.NoColorSpace : THREE.SRGBColorSpace; this.tex[n] = t; }));
    for (const n of ['cloth', 'cloth_n']) { const t = this.tex[n].clone(); t.repeat.set(4, 4); t.needsUpdate = true; this.tex[n + '_4'] = t; }
  }
  /** 讀入一個 .glb 的幾何並轉成遊戲用屬性名稱 */
  model(name) {
    if (this.geo[name]) return Promise.resolve(this.geo[name]); if (this.pending[name]) return this.pending[name];
    return (this.pending[name] = this.loader.loadAsync(GLB[`../assets/models/${name}.glb`]).then((g) => { let m; g.scene.traverse((o) => { if (o.isMesh) m = o; }); const s = m.geometry, o = new THREE.BufferGeometry(); o.setAttribute('position', s.attributes.position); o.setAttribute('skinIndex', s.attributes.skinIndex); o.setAttribute('skinWeight', s.attributes.skinWeight); o.setAttribute('m1', s.attributes.color); o.setAttribute('m2', s.attributes._mask); o.setIndex(s.index); o.computeVertexNormals(); return (this.geo[name] = o); }));
  }
  dragon(id, hero) { const hi = this.geo['dragon_' + id]; if (hero && hi && !this.lowOnly) return hi; return this.geo[`dragon_${id}_lo`] ?? hi; }
  ready(id) { return !!this.dragon(id, true); }
  loadDragon(id, hero = true) { return this.model(`dragon_${id}${hero && !this.lowOnly ? '' : '_lo'}`); }
}
export const assets = new Assets();

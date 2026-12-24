import * as THREE from 'three';
import { SPECIES, ORDER, dragonKey } from '../actors/species.js';
import { DragonModel } from '../actors/dragon.js';

/** 龍鑑：收集進度、能力、切換騎乘夥伴。縮圖即時由遊戲模型算繪 */
export class Codex {
  constructor(renderer, onPick) {
    this.r = renderer; this.onPick = onPick; this.cache = {}; this.el = document.getElementById('codex'); this.grid = document.getElementById('codex-grid');
    this.s = new THREE.Scene(); this.s.add(new THREE.HemisphereLight(0xdfeeff, 0x7a7050, 2.0)); const l = new THREE.DirectionalLight(0xfff0d8, 3.4); l.position.set(-3, 6, 7); this.s.add(l); this.c = new THREE.PerspectiveCamera(27, 1.5, 0.1, 60); this.W = 360; this.H = 240;
    this.rt = new THREE.WebGLRenderTarget(this.W, this.H, { samples: 4 }); this.rt.texture.colorSpace = THREE.SRGBColorSpace; this.black = new THREE.MeshBasicMaterial({ color: 0x24404c });
  }
  #thumb(id, rare, known) {
    const k = dragonKey(id, rare) + known; if (this.cache[k]) return this.cache[k];
    const d = new DragonModel(id, { rare, hero: known }), h = SPECIES[id].shape.neck; d.root.position.y = 1.6; for (let i = 0; i < 40; i++) d.update(1 / 30, { fly: 0, speed: 0 }); this.s.add(d.root); if (!known) d.root.traverse((o) => { if (o.isMesh) { const m = o.material; o.material = this.black; if (m.alphaTest) { o.material = m.clone(); o.material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(0.018, 0.051, 0.072, 1.0);'); }; o.material.customProgramCacheKey = () => 'sil'; } } });
    this.c.position.set(-6.4, 3.4, 9.4); this.c.lookAt(0, 1.75 + (h - 1) * 0.5, -0.35); this.c.updateMatrixWorld();
    const r = this.r, old = r.getRenderTarget(), sh = r.shadowMap.enabled, col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(); r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.setClearColor(0x000000, 0); r.clear(); r.render(this.s, this.c); const buf = new Uint8Array(this.W * this.H * 4); r.readRenderTargetPixels(this.rt, 0, 0, this.W, this.H, buf); r.setRenderTarget(old); r.setClearColor(col, al); r.shadowMap.autoUpdate = true; r.shadowMap.enabled = sh; d.dispose();
    const cv = document.createElement('canvas'); cv.width = this.W; cv.height = this.H; const x = cv.getContext('2d'), im = x.createImageData(this.W, this.H);
    for (let j = 0; j < this.H; j++) for (let i = 0; i < this.W; i++) { const a = ((this.H - 1 - j) * this.W + i) * 4, b = (j * this.W + i) * 4; im.data[b] = buf[a]; im.data[b + 1] = buf[a + 1]; im.data[b + 2] = buf[a + 2]; im.data[b + 3] = buf[a + 3]; }
    x.putImageData(im, 0, 0); return (this.cache[k] = cv.toDataURL());
  }
  open(own, current) {
    this.el.classList.add('show'); document.getElementById('codex-n').textContent = `${Object.keys(own).length} / 24`; this.grid.replaceChildren(); const jobs = [];
    for (const id of ORDER) for (const rare of [false, true]) {
      const sp = SPECIES[id], k = dragonKey(id, rare), o = own[k], c = document.createElement('button'); c.className = 'dg' + (o ? '' : ' un') + (rare ? ' rare' : '') + (k === current ? ' cur' : ''); c.disabled = !o; const S = sp.stat, bar = (n, v) => `<span>${n}</span><i style="--v:${v}"></i>`;
      const hint = id === 'halo' ? (rare ? '集滿其餘二十二種龍' : '擊敗噬光長蛇') : `棲地：${{ home: '晨風島', pine: '松濤島', blossom: '落櫻島', frost: '霜冠峰', mesa: '赤岩島', ruin: '古環島' }[sp.home]}`;
      c.innerHTML = `<img alt=""><b>${o ? sp.name : '？？？'}</b><em>${rare ? '異色' : '一般'}${o ? `・${sp.element}・Lv ${o.lv}` : ''}</em>${o ? `<div class="st">${bar('速度', (S.speed - 0.7) / 0.5)}${bar('生命', S.hp / 180)}${bar('威力', Math.min(1, S.power / S.rate / 60))}</div>` : `<p>${hint}</p>`}<u>${k === current ? '騎乘中' : o ? '選擇' : ''}</u>`;
      c.onclick = () => { this.onPick(id, rare); }; this.grid.append(c); jobs.push(() => { c.querySelector('img').src = this.#thumb(id, rare, !!o); });
    }
    const run = () => { const j = jobs.shift(); if (!j || !this.el.classList.contains('show')) return; j(); setTimeout(run, 0); }; run();
  }
  close() { this.el.classList.remove('show'); }
  get shown() { return this.el.classList.contains('show'); }
}

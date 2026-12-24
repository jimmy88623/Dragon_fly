import * as THREE from 'three';
const $ = (id) => document.getElementById(id);

export class HUD {
  constructor(terrain) {
    this.v = new THREE.Vector3(); this.marks = [];
    const c = $('map'), N = (this.mapN = 200); c.width = c.height = N; this.cx = c.getContext('2d');
    const off = (this.base = document.createElement('canvas')); off.width = off.height = N; const x = off.getContext('2d'), im = x.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const h = terrain.map[Math.floor((j + 0.5) / N * terrain.mapN) * terrain.mapN + Math.floor((i + 0.5) / N * terrain.mapN)], k = (j * N + i) * 4;
      const col = h < -15 ? [18, 62, 84] : h < 0 ? [34, 112, 122] : h < 3 ? [226, 200, 142] : h < 45 ? [104 + h, 158 - h * 0.6, 72] : h < 75 ? [134, 122, 108] : [232, 240, 248];
      im.data.set([...col, 255], k);
    }
    x.putImageData(im, 0, 0); this.half = terrain.mapHalf;
  }
  show(on) { document.body.classList.toggle('playing', on); }
  objective(title, sub, n, total) { const k = title + sub + n; if (this.ok === k) return; this.ok = k; $('obj-title').textContent = title; $('obj-sub').textContent = sub; const p = $('obj-pips'); p.replaceChildren(...Array.from({ length: total || 0 }, (_, i) => Object.assign(document.createElement('i'), { className: i < n ? 'on' : '' }))); $('objective').animate([{ transform: 'translateX(-14px)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'ease-out' }); }
  prompt(key, text) { const s = key + text; if (this.ps === s) return; this.ps = s; $('prompt').classList.toggle('show', !!text); if (text) { $('prompt-key').textContent = key; $('prompt-key').hidden = !key; $('prompt-text').textContent = text; } }
  act(label) { const b = $('btn-act'); b.classList.toggle('ready', !!label); b.textContent = label || '互動'; }
  toast(title, sub = '', ms = 3200) { const t = $('toast'); $('toast-title').textContent = title; $('toast-sub').textContent = sub; t.classList.add('show'); clearTimeout(this.tt); this.tt = setTimeout(() => t.classList.remove('show'), ms); }
  hideToast() { $('toast').classList.remove('show'); }
  mode(m) { document.body.dataset.mode = m; }
  flight(speed, alt, st) { $('spd').textContent = Math.round(speed * 3.6); $('alt').textContent = Math.max(0, Math.round(alt)); $('stam').style.transform = `scaleX(${st})`; $('stam').classList.toggle('low', st < 0.2); }
  feathers(n, t) { $('fea').textContent = `${n} / ${t}`; }
  tame(o) { const e = $('tame'); e.classList.toggle('show', !!o); if (!o) return; const b = Math.max(-1, Math.min(1, o.bal)); $('tame-n').textContent = `馴服${o.name}`; $('tame-tip').textContent = o.tip; $('tame-m').style.left = `${50 + b * 50}%`; $('tame-bar').classList.toggle('bad', Math.abs(b) > 0.45); $('tame-p').style.transform = `scaleX(${Math.min(1, o.prog)})`; $('tame-g').classList.toggle('on', o.warn); $('tame-g').textContent = o.grip ? '抓穩了' : '抓緊！'; $('tame-g').classList.toggle('ok', o.grip); $('btn-jump').classList.toggle('alert', o.warn); }
  /** 目標指示：在畫面內標示位置，畫面外貼齊邊緣 */
  markers(list, cam, from) {
    const box = $('marks'), W = innerWidth, H = innerHeight;
    while (this.marks.length < list.length) { const e = document.createElement('div'); e.className = 'mark'; e.innerHTML = '<b></b><span></span>'; box.append(e); this.marks.push(e); }
    this.marks.forEach((e, i) => {
      const m = list[i]; e.hidden = !m; if (!m) return;
      this.v.copy(m.pos).project(cam); let x = this.v.x, y = this.v.y; const behind = this.v.z > 1; if (behind) { x = -x; y = -Math.abs(y) - 0.2; }
      const mx = 1 - 130 / W, top = 1 - 200 / H, bot = -1 + 260 / H, s = Math.max(Math.abs(x) / mx, y > 0 ? y / top : y / bot, behind ? 1.0001 : 0), edge = s > 1; if (edge) { x /= s; y /= s; }
      e.style.transform = `translate(${(x * 0.5 + 0.5) * W}px,${(-y * 0.5 + 0.5) * H}px)`; e.classList.toggle('edge', edge); e.lastChild.textContent = `${m.name ? m.name + ' ' : ''}${Math.round(from.distanceTo(m.pos))} m`;
    });
  }
  battle(o) {
    document.body.classList.toggle('armed', o.show); $('hp').style.transform = `scaleX(${Math.max(0, o.hp)})`; $('hp').classList.toggle('low', o.hp < 0.3); $('meter').style.transform = `scaleX(${o.meter})`; $('meter').classList.toggle('full', o.meter >= 1); $('btn-special').classList.toggle('ready', o.meter >= 1);
    const n = `${o.name}　Lv ${o.lv}`; if (this.dn !== n) $('dn').textContent = this.dn = n; const sp = o.meter >= 1 && !document.body.classList.contains('touch') ? `R　${o.special}` : o.special; if (this.sn !== sp) $('sn').textContent = this.sn = sp;
    $('hurt').style.opacity = Math.max(o.hurt, o.hp < 0.3 ? 0.35 : 0); const b = $('boss'); b.classList.toggle('show', !!o.boss); if (o.boss) { $('boss-n').textContent = `${o.boss.name}・${o.boss.phase}`; $('boss-k').style.transform = `scaleX(${o.boss.k})`; }
  }
  lock(t, cam) {
    const e = $('lock'); if (!t) { e.hidden = true; return; } this.v.copy(t.pos).project(cam); e.hidden = this.v.z > 1; const d = t.pos.distanceTo(cam.position), s = Math.max(34, Math.min(130, (t.r * 1500) / d)); e.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * innerWidth}px,${(-this.v.y * 0.5 + 0.5) * innerHeight}px)`; e.style.setProperty('--s', s + 'px');
    const o = t.e ?? t.node ?? t.boss; $('lock-k').style.transform = `scaleX(${Math.max(0, o.hp / o.max)})`; const n = t.e ? t.e.name : t.node ? '蝕核' : '噬光長蛇'; if (this.ln !== n) $('lock-n').textContent = this.ln = n;
  }
  damage(pos, n, crit) { this.dm ??= Array.from({ length: 18 }, () => { const e = document.createElement('div'); e.className = 'dmg'; $('marks').append(e); return { e, t: 9, p: new THREE.Vector3() }; }); const d = this.dm[(this.di = ((this.di ?? 0) + 1) % 18)]; d.t = 0; d.p.copy(pos); d.x = (Math.random() - 0.5) * 60; d.e.textContent = n; d.e.classList.toggle('crit', crit); }
  damageTick(cam) { if (this.dm) for (const d of this.dm) { if (d.t > 0.9) { d.e.style.opacity = 0; continue; } d.t += 1 / 60; this.v.copy(d.p).project(cam); if (this.v.z > 1) { d.t = 9; continue; } d.e.style.opacity = Math.min(1, (0.9 - d.t) * 3); d.e.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * innerWidth + d.x}px,${(-this.v.y * 0.5 + 0.5) * innerHeight - 20 - d.t * 60}px)`; } }
  codexCount(n, on) { $('codex-btn').hidden = !on; if (this.cn !== n) $('codex-c').textContent = this.cn = n; }
  minimap(pos, yaw, pts) {
    const c = this.cx, N = this.mapN, z = 1.9, s = (N / (2 * this.half)) * z, px = (pos.x + this.half) * s, pz = (pos.z + this.half) * s;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#123e54'; c.fillRect(0, 0, N, N); c.translate(N / 2, N / 2); c.save(); c.imageSmoothingEnabled = true; c.drawImage(this.base, -px, -pz, N * z, N * z);
    for (const p of pts) { let x = (p.pos.x - pos.x) * s, y = (p.pos.z - pos.z) * s; const l = Math.hypot(x, y), R = N / 2 - 13; if (l > R) { x *= R / l; y *= R / l; } c.fillStyle = p.color; c.beginPath(); c.arc(x, y, p.r || 5, 0, 7); c.fill(); c.strokeStyle = 'rgba(8,24,34,.7)'; c.lineWidth = 1.5; c.stroke(); }
    c.rotate(Math.PI - yaw); c.fillStyle = '#fff'; c.strokeStyle = '#0c2430'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -10); c.lineTo(7, 8); c.lineTo(0, 4); c.lineTo(-7, 8); c.closePath(); c.fill(); c.stroke(); c.restore();
  }
}

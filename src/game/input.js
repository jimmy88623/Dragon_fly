const TOUCH = window.matchMedia('(pointer: coarse)').matches;
export const isTouch = TOUCH;

/** 鍵盤、滑鼠、觸控統一成同一份輸入狀態 */
export class Input {
  constructor(canvas) {
    this.keys = new Set(); this.hit = new Set(); this.held = new Set(); this.stick = { x: 0, y: 0 }; this.look = { x: 0, y: 0 }; this.lookIdle = 9; this.invert = false;
    const map = { KeyE: 'act', Enter: 'act', Space: 'jump', KeyF: 'fire', KeyQ: 'roll', KeyR: 'special', Tab: 'codex', KeyB: 'codex', KeyM: 'mute', KeyH: 'help', Escape: 'help', KeyI: 'invert' };
    addEventListener('keydown', (e) => {
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) { if (map[e.code]) this.hit.add(map[e.code]); if (['KeyA', 'ArrowLeft'].includes(e.code)) this.hit.add('n0'); if (['KeyW', 'ArrowUp'].includes(e.code)) this.hit.add('n1'); if (['KeyD', 'ArrowRight'].includes(e.code)) this.hit.add('n2'); }
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.held.clear(); });
    let id = null, lx = 0, ly = 0, sx = 0, sy = 0, dt0 = 0;
    canvas.addEventListener('pointerdown', (e) => { if (id !== null) return; id = e.pointerId; lx = sx = e.clientX; ly = sy = e.clientY; dt0 = performance.now(); });
    addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; this.look.x += e.clientX - lx; this.look.y += e.clientY - ly; lx = e.clientX; ly = e.clientY; this.lookIdle = 0; });
    const up = (e) => { if (e.pointerId !== id) return; id = null; if (e.pointerType === 'mouse' && Math.hypot(e.clientX - sx, e.clientY - sy) < 6 && performance.now() - dt0 < 300) this.hit.add('fire'); }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.classList.toggle('touch', TOUCH);
    this.#touch();
  }
  #touch() {
    const base = document.getElementById('stick'), knob = document.getElementById('knob'); let id = null, r;
    const move = (e) => { if (e.pointerId !== id) return; const R = r.width * 0.4; let x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; const l = Math.hypot(x, y); if (l > R) { x *= R / l; y *= R / l; } knob.style.transform = `translate(${x}px,${y}px)`; const m = Math.hypot(x, y) / R; this.stick = m < 0.12 ? { x: 0, y: 0 } : { x: x / R, y: -y / R }; };
    base.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; r = base.getBoundingClientRect(); move(e); });
    addEventListener('pointermove', move);
    const end = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; this.stick = { x: 0, y: 0 }; }; addEventListener('pointerup', end); addEventListener('pointercancel', end);
    for (const b of document.querySelectorAll('[data-key]')) {
      const k = b.dataset.key;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('on'); this.hit.add(k); this.held.add(k); });
      const off = () => { b.classList.remove('on'); this.held.delete(k); }; b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
    }
  }
  get move() {
    const k = this.keys, d = (a, b) => (k.has(a) || k.has(b) ? 1 : 0);
    let x = d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft'), y = d('KeyW', 'ArrowUp') - d('KeyS', 'ArrowDown');
    if (this.stick.x || this.stick.y) return this.stick;
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } return { x, y };
  }
  get boost() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.held.has('boost'); }
  get firing() { return this.keys.has('KeyF') || this.held.has('fire') || this.hit.has('fire'); }
  pressed(k) { return this.hit.has(k); }
  end(dt) { this.hit.clear(); this.look.x = this.look.y = 0; this.lookIdle += dt; }
}

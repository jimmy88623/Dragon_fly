/**
 * 手機觸控操作：左下虛擬搖桿 + 右下動作按鈕。
 * 只在觸控裝置上顯示；桌機仍使用鍵盤。
 */
export const isTouchDevice =
  window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

const STICK_RADIUS = 50; // 搖桿可移動半徑（px）
const DEAD_ZONE = 0.15;

export class TouchControls {
  constructor({ onFeed, onRestart }) {
    this.vector = { x: 0, z: 0 };
    if (!isTouchDevice) return;

    document.body.classList.add('touch');
    this.root = document.getElementById('touch-controls');
    this.base = document.getElementById('stick-base');
    this.knob = document.getElementById('stick-knob');
    this.feedBtn = document.getElementById('btn-feed');
    this.restartBtn = document.getElementById('btn-restart');
    this.pointerId = null;

    this.base.addEventListener('pointerdown', (e) => this.#start(e));
    window.addEventListener('pointermove', (e) => this.#move(e));
    window.addEventListener('pointerup', (e) => this.#end(e));
    window.addEventListener('pointercancel', (e) => this.#end(e));

    this.#bindButton(this.feedBtn, onFeed);
    this.#bindButton(this.restartBtn, onRestart);
  }

  #bindButton(el, fn) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.classList.add('pressed');
      fn();
    });
    const release = () => el.classList.remove('pressed');
    el.addEventListener('pointerup', release);
    el.addEventListener('pointerleave', release);
  }

  #start(e) {
    e.preventDefault();
    this.pointerId = e.pointerId;
    const r = this.base.getBoundingClientRect();
    this.center = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    this.#move(e);
  }

  #move(e) {
    if (e.pointerId !== this.pointerId) return;
    let dx = e.clientX - this.center.x;
    let dy = e.clientY - this.center.y;
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) {
      dx = (dx / len) * STICK_RADIUS;
      dy = (dy / len) * STICK_RADIUS;
    }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const nx = dx / STICK_RADIUS;
    const ny = dy / STICK_RADIUS;
    const mag = Math.hypot(nx, ny);
    this.vector = mag < DEAD_ZONE ? { x: 0, z: 0 } : { x: nx, z: ny };
  }

  #end(e) {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.knob.style.transform = '';
    this.vector = { x: 0, z: 0 };
  }

  /** 依目前狀態讓「餵食」按鈕亮起或變暗 */
  setFeedEnabled(enabled) {
    this.feedBtn?.classList.toggle('ready', enabled);
  }
}

export class HUD {
  constructor() {
    this.trustFill = document.getElementById('trust-fill');
    this.fruitCount = document.getElementById('fruit-count');
    this.hint = document.getElementById('hint');
    this.banner = document.getElementById('banner');
  }

  setTrust(value) {
    this.trustFill.style.width = `${value}%`;
  }

  setFruits(n) {
    this.fruitCount.textContent = String(n);
  }

  setHint(text) {
    this.hint.textContent = text ?? '';
    this.hint.classList.toggle('show', Boolean(text));
  }

  showBanner(title, sub) {
    this.banner.innerHTML = `${title}<small>${sub}</small>`;
    this.banner.classList.remove('hidden');
  }

  hideBanner() {
    this.banner.classList.add('hidden');
  }
}

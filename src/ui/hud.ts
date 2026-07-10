import type { ConstellationInfo } from '../sky/skyview';

/** Start overlay, permission chips, constellation label and toasts. */
export class Hud {
  private overlay: HTMLElement;
  private chips: Record<string, HTMLElement> = {};
  private label = document.getElementById('constellation-label')!;
  private labelName = this.label.querySelector('.label-name')!;
  private labelSymbol = this.label.querySelector('.label-symbol')!;
  private labelSub = this.label.querySelector('.label-sub')!;
  private reticle = document.getElementById('reticle')!;
  private toastEl: HTMLElement;
  private toastTimer = 0;
  private currentAbbr: string | null = null;

  constructor() {
    this.overlay = document.createElement('div');
    this.overlay.id = 'start-overlay';
    this.overlay.innerHTML = `
      <div class="start-title">Stargazer</div>
      <div class="start-tag">Point your phone at the night sky to reveal the constellations above you.</div>
      <div class="perm-chips">
        <span class="chip" data-chip="camera">Camera</span>
        <span class="chip" data-chip="location">Location</span>
        <span class="chip" data-chip="motion">Motion</span>
      </div>
      <button class="start-btn" type="button">Begin</button>
      <div class="start-foot">
        Works best outdoors under a dark sky.<br />
        Star data: HYG Database (CC BY-SA) · Constellation lines: Stellarium (GPL)
      </div>`;
    document.body.appendChild(this.overlay);
    for (const el of this.overlay.querySelectorAll<HTMLElement>('[data-chip]')) {
      this.chips[el.dataset.chip!] = el;
    }

    this.toastEl = document.createElement('div');
    this.toastEl.id = 'toast';
    document.body.appendChild(this.toastEl);
  }

  onStart(fn: () => void): void {
    this.overlay.querySelector('.start-btn')!.addEventListener('click', fn, { once: true });
  }

  setChip(name: 'camera' | 'location' | 'motion', state: 'ok' | 'err'): void {
    this.chips[name]?.classList.add(state);
  }

  dismissOverlay(): void {
    this.overlay.classList.add('fade');
    setTimeout(() => this.overlay.remove(), 700);
  }

  toast(msg: string, ms = 3200): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }

  /** Updates the floating constellation label; pass null to hide. */
  updateLabel(
    info: ConstellationInfo | null,
    pos: { x: number; y: number } | null,
    enabled: boolean,
  ): void {
    const show = enabled && info !== null && pos !== null;
    this.reticle.classList.toggle('locked', info !== null);
    if (!show) {
      this.label.classList.add('hidden');
      this.currentAbbr = null;
      return;
    }
    if (this.currentAbbr !== info.abbr) {
      this.currentAbbr = info.abbr;
      this.labelName.textContent = info.name;
      this.labelSymbol.textContent = info.sym ?? '';
      this.labelSub.textContent =
        info.en && info.en.toLowerCase() !== info.name.toLowerCase() ? info.en : '';
    }
    // keep the label on screen
    const x = Math.max(70, Math.min(window.innerWidth - 70, pos.x));
    const y = Math.max(90, Math.min(window.innerHeight - 40, pos.y));
    this.label.style.left = `${x}px`;
    this.label.style.top = `${y}px`;
    this.label.classList.remove('hidden');
  }
}

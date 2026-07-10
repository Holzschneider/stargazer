import { store, type Settings } from '../state';

interface MenuHooks {
  onRecalibrate: () => void;
  onRetryLocation: () => void;
  starCount: number;
}

/** Floating burger button + slide-in settings panel. */
export class Menu {
  private panel: HTMLElement;
  private btn: HTMLElement;
  private infoEl!: HTMLElement;

  constructor(hooks: MenuHooks) {
    this.btn = document.createElement('button');
    this.btn.id = 'menu-btn';
    this.btn.setAttribute('aria-label', 'Settings');
    this.btn.innerHTML = '<span></span><span></span><span></span>';
    document.body.appendChild(this.btn);

    this.panel = document.createElement('div');
    this.panel.id = 'menu-panel';
    document.body.appendChild(this.panel);

    this.btn.addEventListener('click', () => {
      const open = this.panel.classList.toggle('open');
      this.btn.classList.toggle('open', open);
    });

    this.build(hooks);
  }

  private build(hooks: MenuHooks): void {
    const s = store.get();

    this.section('Visualization');
    this.slider('Star brightness', 'magLimit', 4.0, 6.2, 0.1, s.magLimit, (v) => v.toFixed(1));
    this.slider('Star size', 'starSize', 0.5, 1.8, 0.05, s.starSize, (v) => `${Math.round(v * 100)}%`);
    this.slider('Twinkle', 'twinkle', 0, 1, 0.05, s.twinkle, (v) => `${Math.round(v * 100)}%`);
    this.slider('Line intensity', 'lineOpacity', 0.05, 0.8, 0.05, s.lineOpacity, (v) => `${Math.round(v * 100)}%`);

    this.section('Constellations');
    this.toggle('Zodiac only', 'zodiacOnly', s.zodiacOnly);
    this.toggle('Show names', 'showLabels', s.showLabels);

    this.section('View');
    this.toggle('Camera passthrough', 'cameraOn', s.cameraOn);
    this.toggle('Night mode (red)', 'nightMode', s.nightMode);
    this.slider('Field of view', 'fov', 35, 90, 1, s.fov, (v) => `${Math.round(v)}°`);

    this.section('Alignment');
    this.slider('Compass trim', 'compassOffset', -45, 45, 1, s.compassOffset, (v) => `${Math.round(v)}°`);
    this.button('Recalibrate compass', hooks.onRecalibrate);
    this.button('Refresh GPS location', hooks.onRetryLocation);

    this.section('About');
    this.infoEl = document.createElement('div');
    this.infoEl.className = 'menu-info';
    this.panel.appendChild(this.infoEl);
    this.setInfo('locating…', 'waiting for sensors');
    const foot = document.createElement('div');
    foot.className = 'menu-info';
    foot.style.marginTop = '10px';
    foot.innerHTML = `${hooks.starCount.toLocaleString()} stars · 88 constellations<br/>HYG Database (CC BY-SA 2.5)<br/>Stellarium sky culture (GPLv2)`;
    this.panel.appendChild(foot);
  }

  setInfo(location: string, sensor: string): void {
    this.infoEl.innerHTML = `Location: <b>${location}</b><br/>Tracking: <b>${sensor}</b>`;
  }

  close(): void {
    this.panel.classList.remove('open');
    this.btn.classList.remove('open');
  }

  get isOpen(): boolean {
    return this.panel.classList.contains('open');
  }

  private section(title: string): void {
    const el = document.createElement('div');
    el.className = 'menu-section';
    el.textContent = title;
    this.panel.appendChild(el);
  }

  private slider(
    label: string,
    key: keyof Settings,
    min: number,
    max: number,
    step: number,
    value: number,
    fmt: (v: number) => string,
  ): void {
    const row = document.createElement('div');
    row.className = 'ctl';
    const id = `ctl-${key}`;
    row.innerHTML = `<label for="${id}">${label}</label><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"/><span class="val">${fmt(value)}</span>`;
    const input = row.querySelector('input')!;
    const val = row.querySelector('.val')!;
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      val.textContent = fmt(v);
      store.set({ [key]: v } as Partial<Settings>);
    });
    this.panel.appendChild(row);
  }

  private toggle(label: string, key: keyof Settings, value: boolean): void {
    const row = document.createElement('div');
    row.className = 'ctl';
    const id = `ctl-${key}`;
    row.innerHTML = `<label for="${id}">${label}</label><span class="switch"><input id="${id}" type="checkbox" ${value ? 'checked' : ''}/><span class="track"></span></span>`;
    const input = row.querySelector('input')!;
    input.addEventListener('change', () => store.set({ [key]: input.checked } as Partial<Settings>));
    this.panel.appendChild(row);
  }

  private button(label: string, fn: () => void): void {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'menu-btn-row';
    el.textContent = label;
    el.addEventListener('click', fn);
    this.panel.appendChild(el);
  }
}

export interface Settings {
  magLimit: number; // faintest visible magnitude
  starSize: number; // base point size multiplier
  twinkle: number; // 0..1
  lineOpacity: number; // 0..1 baseline for constellation lines
  fov: number; // camera vertical field of view (match to phone camera)
  compassOffset: number; // degrees, manual calibration
  zodiacOnly: boolean;
  showLabels: boolean;
  nightMode: boolean;
  cameraOn: boolean;
}

export const DEFAULTS: Settings = {
  magLimit: 5.8,
  starSize: 1.0,
  twinkle: 0.6,
  lineOpacity: 0.35,
  fov: 62,
  compassOffset: 0,
  zodiacOnly: false,
  showLabels: true,
  nightMode: false,
  cameraOn: true,
};

const KEY = 'stargazer.settings.v1';

type Listener = (s: Settings) => void;

class Store {
  private settings: Settings;
  private listeners = new Set<Listener>();

  constructor() {
    let saved: Partial<Settings> = {};
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    } catch {
      /* corrupted storage — fall back to defaults */
    }
    this.settings = { ...DEFAULTS, ...saved };
  }

  get(): Settings {
    return this.settings;
  }

  set(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      /* private mode etc. — persistence is best-effort */
    }
    for (const fn of this.listeners) fn(this.settings);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.settings);
    return () => this.listeners.delete(fn);
  }
}

export const store = new Store();

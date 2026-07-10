import './style.css';
import { SkyView } from './sky/skyview';
import { OrientationController } from './sensors/orientation';
import { getLocation, type GeoState } from './sensors/location';
import { Hud } from './ui/hud';
import { Menu } from './ui/menu';
import { store } from './state';
import { DEG } from './astro/coords';

const canvas = document.getElementById('sky') as HTMLCanvasElement;
const video = document.getElementById('camera') as HTMLVideoElement;

const sky = new SkyView(canvas);
const orientation = new OrientationController();
const hud = new Hud();

let geo: GeoState = { lat: 52.52, lon: 13.41, source: 'default' };
let started = false;

const menu = new Menu({
  starCount: sky.starCount,
  onRecalibrate: () => {
    orientation.recalibrate();
    hud.toast('Compass re-aligned — hold your phone upright and level');
    menu.close();
  },
  onRetryLocation: async () => {
    menu.close();
    const g = await getLocation();
    applyLocation(g);
  },
});

store.subscribe((s) => {
  sky.applySettings(s);
  orientation.compassOffsetDeg = s.compassOffset;
  document.body.classList.toggle('night', s.nightMode);
  video.classList.toggle('off', !s.cameraOn);
});

function applyLocation(g: GeoState): void {
  geo = g;
  const name = `${g.lat.toFixed(2)}°, ${g.lon.toFixed(2)}°`;
  const srcLabel = { gps: 'GPS', cached: 'last known', default: 'default' }[g.source];
  updateMenuInfo();
  if (g.source === 'gps') {
    hud.setChip('location', 'ok');
  } else {
    hud.setChip('location', 'err');
    hud.toast(`No GPS fix — using ${srcLabel} location (${name})`);
  }
}

function updateMenuInfo(): void {
  const loc = `${geo.lat.toFixed(2)}°, ${geo.lon.toFixed(2)}° (${geo.source})`;
  const track =
    orientation.mode === 'sensor'
      ? orientation.usesCompass
        ? 'gyroscope + compass'
        : 'gyroscope (trim compass manually)'
      : 'touch drag (no sensors)';
  menu.setInfo(loc, track);
}

async function startCamera(): Promise<void> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play().catch(() => undefined);
    hud.setChip('camera', 'ok');
  } catch {
    hud.setChip('camera', 'err');
    store.set({ cameraOn: false });
    hud.toast('Camera unavailable — dark-sky mode');
  }
}

async function begin(): Promise<void> {
  if (started) return;
  started = true;

  // iOS: must be requested from within the user gesture
  const motionOk = await orientation.requestPermission();
  hud.setChip('motion', motionOk ? 'ok' : 'err');
  orientation.start(canvas);

  const [g] = await Promise.all([getLocation(), startCamera()]);
  applyLocation(g);

  // give sensors a moment; fall back to drag-look if nothing arrives
  setTimeout(() => {
    if (!orientation.hasSensor) {
      orientation.mode = 'drag';
      hud.toast('No motion sensors — drag to look around, pinch to zoom');
    }
    updateMenuInfo();
  }, 1500);

  hud.dismissOverlay();
}

hud.onStart(begin);

orientation.onPinch = (scale) => {
  const fov = Math.max(35, Math.min(90, store.get().fov / scale));
  store.set({ fov });
};

window.addEventListener('resize', () => sky.resize());
window.addEventListener('orientationchange', () => setTimeout(() => sky.resize(), 300));

// keep the screen awake while stargazing
async function keepAwake(): Promise<void> {
  try {
    const nav = navigator as Navigator & { wakeLock?: { request(type: string): Promise<unknown> } };
    await nav.wakeLock?.request('screen');
  } catch {
    /* not critical */
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && started) keepAwake();
});

const t0 = performance.now();
function frame(): void {
  const t = (performance.now() - t0) / 1000;
  orientation.update();
  sky.render(t, orientation.quaternion, geo.lat * DEG, geo.lon);
  const enabled = store.get().showLabels && started;
  hud.updateLabel(sky.highlighted(), sky.highlightScreenPos(), enabled);
  requestAnimationFrame(frame);
}
frame();

// wake lock needs a user gesture on some platforms
document.addEventListener('click', () => keepAwake(), { once: true });

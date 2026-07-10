export interface GeoState {
  lat: number;
  lon: number;
  source: 'gps' | 'cached' | 'default';
}

const KEY = 'stargazer.location.v1';
// Fallback so the sky still renders with no GPS: central Europe.
const DEFAULT: GeoState = { lat: 52.52, lon: 13.41, source: 'default' };

function cached(): GeoState | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && Number.isFinite(v.lat) && Number.isFinite(v.lon)) {
      return { lat: v.lat, lon: v.lon, source: 'cached' };
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Resolves the observer position: live GPS if permitted, otherwise the
 * last known fix, otherwise a default. Never rejects.
 */
export function getLocation(timeoutMs = 8000): Promise<GeoState> {
  const fallback = cached() ?? DEFAULT;
  if (!('geolocation' in navigator)) return Promise.resolve(fallback);

  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs + 500);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer);
        const state: GeoState = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          source: 'gps',
        };
        try {
          localStorage.setItem(KEY, JSON.stringify({ lat: state.lat, lon: state.lon }));
        } catch {
          /* best effort */
        }
        resolve(state);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 600000 },
    );
  });
}

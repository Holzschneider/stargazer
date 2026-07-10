import { Matrix4, Quaternion } from 'three';

export const DEG = Math.PI / 180;

/** Greenwich Mean Sidereal Time in radians for a given date. */
export function gmst(date: Date): number {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const d = jd - 2451545.0;
  const t = d / 36525;
  let deg = 280.46061837 + 360.98564736629 * d + 0.000387933 * t * t - (t * t * t) / 38710000;
  deg = ((deg % 360) + 360) % 360;
  return deg * DEG;
}

/** Local Sidereal Time in radians. */
export function lst(date: Date, lonDeg: number): number {
  return gmst(date) + lonDeg * DEG;
}

const m = new Matrix4();

/**
 * Rotation that maps equatorial coordinates (x toward vernal equinox,
 * z toward the north celestial pole) into the local horizon frame used
 * by the renderer: X = East, Y = Up (zenith), Z = South.
 *
 * Star vectors are static in the equatorial frame; applying this
 * (time/location dependent) quaternion to the whole star group makes
 * the sky wheel overhead correctly.
 */
export function equatorialToHorizon(latRad: number, lstRad: number, out: Quaternion): Quaternion {
  const sp = Math.sin(latRad);
  const cp = Math.cos(latRad);
  const st = Math.sin(lstRad);
  const ct = Math.cos(lstRad);
  // rows: East, Up, South (= -North), each expressed in the equatorial basis
  m.set(
    -st,      ct,      0,  0,
    cp * ct,  cp * st, sp, 0,
    sp * ct,  sp * st, -cp, 0,
    0, 0, 0, 1,
  );
  return out.setFromRotationMatrix(m);
}

/**
 * Approximate RGB for a star's B-V color index (piecewise fit,
 * good enough for display purposes).
 */
export function bvToRgb(bv: number): [number, number, number] {
  const t = Math.max(-0.4, Math.min(2.0, bv));
  let r: number;
  let g: number;
  let b: number;

  if (t < 0.0) {
    r = 0.62 + 0.32 * ((t + 0.4) / 0.4);
  } else if (t < 0.4) {
    r = 0.94 + 0.06 * (t / 0.4);
  } else {
    r = 1.0;
  }

  if (t < 0.0) {
    g = 0.7 + 0.24 * ((t + 0.4) / 0.4);
  } else if (t < 0.4) {
    g = 0.94 + 0.05 * (t / 0.4);
  } else if (t < 1.6) {
    g = 0.99 - 0.32 * ((t - 0.4) / 1.2);
  } else {
    g = 0.67 - 0.3 * ((t - 1.6) / 0.4);
  }

  if (t < 0.4) {
    b = 1.0;
  } else if (t < 1.5) {
    b = 1.0 - 0.55 * ((t - 0.4) / 1.1);
  } else {
    b = 0.45 - 0.32 * ((t - 1.5) / 0.5);
  }

  return [r, Math.max(0, g), Math.max(0, b)];
}

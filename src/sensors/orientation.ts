import { Euler, Quaternion, Vector3 } from 'three';
import { DEG } from '../astro/coords';

/**
 * Turns device orientation events into a camera quaternion in the app's
 * world frame (X = East, Y = Up, Z = South). Falls back to touch-drag
 * look-around when no usable sensor data arrives (e.g. desktop).
 */
export class OrientationController {
  /** Smoothed camera orientation — read this every frame. */
  readonly quaternion = new Quaternion();

  mode: 'sensor' | 'drag' = 'drag';
  /** Manual compass calibration, degrees. */
  compassOffsetDeg = 0;

  private target = new Quaternion();
  private sensorSeen = false;
  private headingOffsetRad = 0; // auto-alignment from iOS compass
  private headingCaptured = false;
  private lastEvent: { alpha: number; beta: number; gamma: number; heading: number | null } | null = null;

  // drag state
  private dragYaw = 0;
  private dragPitch = 12 * DEG; // start slightly above horizon
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  onPinch: ((scale: number) => void) | null = null;

  // scratch
  private euler = new Euler();
  private q0 = new Quaternion();
  private qYaw = new Quaternion();
  private static readonly Q_CAMERA = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2); // look out the device's back
  private static readonly Z_AXIS = new Vector3(0, 0, 1);
  private static readonly Y_AXIS = new Vector3(0, 1, 0);

  /** iOS 13+ requires an explicit permission request from a user gesture. */
  async requestPermission(): Promise<boolean> {
    const doe = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof doe.requestPermission === 'function') {
      try {
        return (await doe.requestPermission()) === 'granted';
      } catch {
        return false;
      }
    }
    return true; // no gate on this platform
  }

  start(dragSurface: HTMLElement): void {
    // Prefer the absolute variant (Android Chrome): alpha is referenced to
    // true north instead of "wherever the phone was pointing at page load".
    const useAbsolute = 'ondeviceorientationabsolute' in window;
    window.addEventListener(
      useAbsolute ? ('deviceorientationabsolute' as 'deviceorientation') : 'deviceorientation',
      this.onOrientation,
      true,
    );
    this.bindDrag(dragSurface);
  }

  private onOrientation = (e: DeviceOrientationEvent): void => {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    const heading = (e as DeviceOrientationEvent & { webkitCompassHeading?: number })
      .webkitCompassHeading;
    this.lastEvent = {
      alpha: e.alpha,
      beta: e.beta,
      gamma: e.gamma,
      heading: typeof heading === 'number' && heading >= 0 ? heading : null,
    };
    if (!this.sensorSeen) {
      this.sensorSeen = true;
      this.mode = 'sensor';
    }
    // iOS: alpha has an arbitrary zero point but tracks smoothly via gyro.
    // webkitCompassHeading gives an absolute (magnetometer) heading, so
    // capture the offset between the two once, then keep using smooth alpha.
    if (!this.headingCaptured && this.lastEvent.heading !== null) {
      this.headingOffsetRad = ((360 - this.lastEvent.heading) - e.alpha) * DEG;
      this.headingCaptured = true;
    }
  };

  /** Re-capture the compass alignment (menu button + shake it off). */
  recalibrate(): void {
    this.headingCaptured = false;
  }

  get hasSensor(): boolean {
    return this.sensorSeen;
  }

  get usesCompass(): boolean {
    return this.headingCaptured || 'ondeviceorientationabsolute' in window;
  }

  /** Call once per frame; smooths toward the latest sensor/drag pose. */
  update(): void {
    if (this.mode === 'sensor' && this.lastEvent) {
      const { alpha, beta, gamma } = this.lastEvent;
      const orient = (screen.orientation?.angle ?? 0) * DEG;
      // standard W3C deviceorientation -> three.js camera mapping (ZXY device euler)
      this.euler.set(beta * DEG, alpha * DEG + this.headingOffsetRad, -gamma * DEG, 'YXZ');
      this.target.setFromEuler(this.euler);
      this.target.multiply(OrientationController.Q_CAMERA);
      this.target.multiply(this.q0.setFromAxisAngle(OrientationController.Z_AXIS, -orient));
      // manual calibration: extra rotation about the world's up axis
      this.qYaw.setFromAxisAngle(OrientationController.Y_AXIS, this.compassOffsetDeg * DEG);
      this.target.premultiply(this.qYaw);
      this.quaternion.slerp(this.target, 0.25);
    } else {
      this.euler.set(this.dragPitch, -this.dragYaw, 0, 'YXZ');
      this.target.setFromEuler(this.euler);
      this.quaternion.slerp(this.target, 0.35);
    }
  }

  private bindDrag(el: HTMLElement): void {
    el.addEventListener('pointerdown', (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    el.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY };
      if (this.pointers.size === 1 && this.mode === 'drag') {
        const scale = 0.16 * DEG;
        this.dragYaw += (cur.x - prev.x) * scale;
        this.dragPitch += (cur.y - prev.y) * scale;
        const lim = 89 * DEG;
        this.dragPitch = Math.max(-lim, Math.min(lim, this.dragPitch));
      }
      this.pointers.set(e.pointerId, cur);
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchDist > 0 && this.onPinch) this.onPinch(d / this.pinchDist);
        this.pinchDist = d;
      }
    });
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      this.pinchDist = 0;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
}

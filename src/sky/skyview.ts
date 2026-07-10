import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineSegments,
  PerspectiveCamera,
  Points,
  Quaternion,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import dataset from '../data/dataset.json';
import { bvToRgb, equatorialToHorizon, lst } from '../astro/coords';
import type { Settings } from '../state';

const SPHERE_RADIUS = 900;

export interface ConstellationInfo {
  abbr: string;
  name: string;
  en: string;
  sym: string | null;
  zodiac: boolean;
}

interface ConstellationMeta extends ConstellationInfo {
  centroid: Vector3; // unit vector, equatorial frame
  radius: number; // angular radius (rad)
}

const STAR_VERT = /* glsl */ `
  attribute float aMag;
  attribute float aPhase;
  attribute float aCon;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uTwinkle;
  uniform float uMagLimit;
  uniform float uSizeScale;
  uniform float uPixelRatio;
  uniform float uHighlight;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;

    // fade out stars fainter than the limit instead of popping
    float visible = 1.0 - smoothstep(uMagLimit - 0.6, uMagLimit, aMag);

    // per-star twinkle: independent phase + speed
    float tw = sin(uTime * (1.8 + fract(aPhase * 13.7) * 3.2) + aPhase * 6.28318);
    float twinkle = 1.0 - uTwinkle * (0.28 + 0.22 * fract(aPhase * 5.1)) * (0.5 + 0.5 * tw);

    float brightness = clamp(1.05 - 0.10 * (aMag + 1.5), 0.3, 1.0);
    float highlighted = (uHighlight >= 0.0 && abs(aCon - uHighlight) < 0.5) ? 1.0 : 0.0;
    vAlpha = visible * brightness * twinkle * (1.0 + 0.7 * highlighted);

    float size = uSizeScale * pow(1.38, 1.8 - aMag) * (0.85 + 0.15 * twinkle) * (1.0 + 0.5 * highlighted);
    gl_PointSize = clamp(size * uPixelRatio, 1.0, 30.0 * uPixelRatio);
    if (visible <= 0.001) gl_PointSize = 0.0;
  }
`;

const STAR_FRAG = /* glsl */ `
  precision mediump float;
  uniform float uNight;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    // soft round core with a wide faint halo
    float core = smoothstep(0.5, 0.12, d);
    float halo = smoothstep(0.5, 0.0, d) * 0.35;
    float a = (core * core + halo) * vAlpha;
    vec3 col = mix(vColor, vec3(1.0, 0.32, 0.18), uNight);
    gl_FragColor = vec4(col, a);
  }
`;

const LINE_VERT = /* glsl */ `
  attribute float aCon;
  attribute float aZodiac;
  varying float vCon;
  varying float vZodiac;
  void main() {
    vCon = aCon;
    vZodiac = aZodiac;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LINE_FRAG = /* glsl */ `
  precision mediump float;
  uniform float uOpacity;
  uniform float uHighlight;
  uniform float uZodiacOnly;
  uniform float uNight;
  uniform float uTime;
  varying float vCon;
  varying float vZodiac;
  void main() {
    if (uZodiacOnly > 0.5 && vZodiac < 0.5) discard;
    float hi = (uHighlight >= 0.0 && abs(vCon - uHighlight) < 0.5) ? 1.0 : 0.0;
    // faint laser baseline; highlighted constellation glows and gently pulses
    float pulse = 1.0 + 0.12 * sin(uTime * 2.2);
    float a = mix(uOpacity * 0.55, min(uOpacity * 2.6 + 0.3, 1.0) * pulse, hi);
    // when something is highlighted, dim everyone else a touch more
    if (uHighlight >= 0.0 && hi < 0.5) a *= 0.55;
    vec3 col = mix(vec3(0.42, 0.72, 1.0), vec3(1.0, 0.28, 0.15), uNight);
    col = mix(col, vec3(0.75, 0.92, 1.0), hi * 0.6);
    gl_FragColor = vec4(col, a);
  }
`;

export class SkyView {
  readonly renderer: WebGLRenderer;
  readonly camera: PerspectiveCamera;
  private scene = new Scene();
  private eqGroup = new Group();
  private starMat: ShaderMaterial;
  private lineMat: ShaderMaterial;
  private constellations: ConstellationMeta[] = [];
  private eqQuat = new Quaternion();
  private zodiacOnly = false;

  highlightIndex = -1;

  // scratch
  private fwd = new Vector3();
  private invQuat = new Quaternion();
  private tmp = new Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.camera = new PerspectiveCamera(62, 1, 0.1, 3000);

    const uniforms = {
      uTime: { value: 0 },
      uTwinkle: { value: 0.6 },
      uMagLimit: { value: 5.8 },
      uSizeScale: { value: 7.0 },
      uPixelRatio: { value: 1 },
      uHighlight: { value: -1 },
      uNight: { value: 0 },
    };

    this.starMat = new ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      uniforms: {
        uTime: uniforms.uTime,
        uTwinkle: uniforms.uTwinkle,
        uMagLimit: uniforms.uMagLimit,
        uSizeScale: uniforms.uSizeScale,
        uPixelRatio: uniforms.uPixelRatio,
        uHighlight: uniforms.uHighlight,
        uNight: uniforms.uNight,
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
    });

    this.lineMat = new ShaderMaterial({
      vertexShader: LINE_VERT,
      fragmentShader: LINE_FRAG,
      uniforms: {
        uTime: uniforms.uTime,
        uOpacity: { value: 0.35 },
        uHighlight: uniforms.uHighlight,
        uZodiacOnly: { value: 0 },
        uNight: uniforms.uNight,
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
    });

    this.buildSky();
    this.scene.add(this.eqGroup);
    this.resize();
  }

  private buildSky(): void {
    const raw = dataset.stars as number[];
    const names = dataset.names as Record<string, string>;
    void names; // reserved for star labels in a future version
    const count = raw.length / 4;

    const positions = new Float32Array(count * 3);
    const mags = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const starCon = new Float32Array(count).fill(-1);
    const unit: Vector3[] = new Array(count);

    for (let i = 0; i < count; i++) {
      const ra = raw[i * 4];
      const dec = raw[i * 4 + 1];
      const mag = raw[i * 4 + 2];
      const ci = raw[i * 4 + 3];
      const cd = Math.cos(dec);
      const v = new Vector3(cd * Math.cos(ra), cd * Math.sin(ra), Math.sin(dec));
      unit[i] = v;
      positions[i * 3] = v.x * SPHERE_RADIUS;
      positions[i * 3 + 1] = v.y * SPHERE_RADIUS;
      positions[i * 3 + 2] = v.z * SPHERE_RADIUS;
      mags[i] = mag;
      // deterministic pseudo-random phase per star
      phases[i] = ((Math.sin(i * 127.1) * 43758.5453) % 1 + 1) % 1;
      const [r, g, b] = bvToRgb(ci);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    // constellation lines
    const cons = dataset.constellations as Array<ConstellationInfo & { segs: number[] }>;
    let vertTotal = 0;
    for (const c of cons) vertTotal += c.segs.length;
    const linePos = new Float32Array(vertTotal * 3);
    const lineCon = new Float32Array(vertTotal);
    const lineZod = new Float32Array(vertTotal);

    let vi = 0;
    cons.forEach((c, ci2) => {
      const centroid = new Vector3();
      let members = new Set<number>();
      for (const s of c.segs) members.add(s);
      for (const s of members) centroid.add(unit[s]);
      centroid.normalize();
      let maxAng = 0;
      for (const s of members) {
        maxAng = Math.max(maxAng, centroid.angleTo(unit[s]));
        if (starCon[s] < 0) starCon[s] = ci2;
      }
      this.constellations.push({
        abbr: c.abbr,
        name: c.name,
        en: c.en,
        sym: c.sym,
        zodiac: c.zodiac,
        centroid,
        radius: maxAng,
      });
      for (const s of c.segs) {
        linePos[vi * 3] = unit[s].x * SPHERE_RADIUS;
        linePos[vi * 3 + 1] = unit[s].y * SPHERE_RADIUS;
        linePos[vi * 3 + 2] = unit[s].z * SPHERE_RADIUS;
        lineCon[vi] = ci2;
        lineZod[vi] = c.zodiac ? 1 : 0;
        vi++;
      }
    });

    const starGeo = new BufferGeometry();
    starGeo.setAttribute('position', new Float32BufferAttribute(positions, 3));
    starGeo.setAttribute('aMag', new Float32BufferAttribute(mags, 1));
    starGeo.setAttribute('aPhase', new Float32BufferAttribute(phases, 1));
    starGeo.setAttribute('aColor', new Float32BufferAttribute(colors, 3));
    starGeo.setAttribute('aCon', new Float32BufferAttribute(starCon, 1));

    const lineGeo = new BufferGeometry();
    lineGeo.setAttribute('position', new Float32BufferAttribute(linePos, 3));
    lineGeo.setAttribute('aCon', new Float32BufferAttribute(lineCon, 1));
    lineGeo.setAttribute('aZodiac', new Float32BufferAttribute(lineZod, 1));

    const lines = new LineSegments(lineGeo, this.lineMat);
    lines.frustumCulled = false;
    lines.renderOrder = 1;
    const stars = new Points(starGeo, this.starMat);
    stars.frustumCulled = false;
    stars.renderOrder = 2;

    this.eqGroup.add(lines, stars);
  }

  applySettings(s: Settings): void {
    this.starMat.uniforms.uTwinkle.value = s.twinkle;
    this.starMat.uniforms.uMagLimit.value = s.magLimit;
    this.starMat.uniforms.uSizeScale.value = 7.0 * s.starSize;
    this.starMat.uniforms.uNight.value = s.nightMode ? 1 : 0;
    this.lineMat.uniforms.uOpacity.value = s.lineOpacity;
    this.lineMat.uniforms.uZodiacOnly.value = s.zodiacOnly ? 1 : 0;
    this.zodiacOnly = s.zodiacOnly;
    if (this.camera.fov !== s.fov) {
      this.camera.fov = s.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.starMat.uniforms.uPixelRatio.value = pr;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Renders one frame.
   * @param time seconds since start (drives twinkle)
   * @param viewQuat camera orientation in the horizon frame
   * @param latRad observer latitude
   * @param lonDeg observer longitude
   */
  render(time: number, viewQuat: Quaternion, latRad: number, lonDeg: number): void {
    this.starMat.uniforms.uTime.value = time;
    this.eqGroup.quaternion.copy(equatorialToHorizon(latRad, lst(new Date(), lonDeg), this.eqQuat));
    this.camera.quaternion.copy(viewQuat);
    this.updateHighlight();
    this.starMat.uniforms.uHighlight.value = this.highlightIndex;
    this.lineMat.uniforms.uHighlight.value = this.highlightIndex;
    this.renderer.render(this.scene, this.camera);
  }

  /** Picks the constellation the camera center currently points at. */
  private updateHighlight(): void {
    this.fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    // into the equatorial frame
    this.invQuat.copy(this.eqGroup.quaternion).invert();
    this.fwd.applyQuaternion(this.invQuat);

    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < this.constellations.length; i++) {
      const c = this.constellations[i];
      if (this.zodiacOnly && !c.zodiac) continue;
      const ang = this.fwd.angleTo(c.centroid);
      const reach = Math.min(Math.max(c.radius * 0.85, 0.12), 0.4); // 7°..23°
      if (ang > reach) continue;
      const score = ang / reach;
      // hysteresis: the current pick gets a bonus so the label doesn't flicker
      const adjusted = i === this.highlightIndex ? score * 0.8 : score;
      if (adjusted < bestScore) {
        bestScore = adjusted;
        best = i;
      }
    }
    this.highlightIndex = best;
  }

  /** Current highlight metadata, or null. */
  highlighted(): ConstellationInfo | null {
    return this.highlightIndex >= 0 ? this.constellations[this.highlightIndex] : null;
  }

  /**
   * Screen position (CSS px) of the highlighted constellation's centroid,
   * or null when off-screen / nothing highlighted.
   */
  highlightScreenPos(): { x: number; y: number } | null {
    if (this.highlightIndex < 0) return null;
    const c = this.constellations[this.highlightIndex];
    this.tmp.copy(c.centroid).multiplyScalar(SPHERE_RADIUS).applyQuaternion(this.eqGroup.quaternion);
    this.tmp.project(this.camera);
    if (this.tmp.z > 1) return null; // behind the camera
    return {
      x: (this.tmp.x * 0.5 + 0.5) * window.innerWidth,
      y: (-this.tmp.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  get starCount(): number {
    return (dataset.stars as number[]).length / 4;
  }
}

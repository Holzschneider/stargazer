# Stargazer

A stand-alone mobile web app: point your phone at the sky and see the
constellations overlaid on the live camera image — twinkling WebGL stars
connected by faint laser lines, aligned to your location and device
orientation. No backend: the full star catalog is compiled into the bundle.

## Try it on your phone

```bash
npm install
npm run dev          # starts an HTTPS dev server on your LAN
```

Then on the phone (same Wi-Fi):

1. Open `https://<your-mac-ip>:5173` (the exact URL is printed in the terminal).
2. Accept the self-signed-certificate warning (Advanced → proceed). HTTPS is
   required — browsers only expose camera, GPS and motion sensors on secure
   origins.
3. Tap **Begin** and grant camera, location and motion access.
4. Point the phone at the sky. Aim the center reticle at a constellation to
   highlight it and see its name and symbol.

For a production build: `npm run build && npm run preview` (serves `dist/`).

## Controls

- **Burger menu (top right)** — star brightness (limiting magnitude), star
  size, twinkle amount, line intensity, zodiac-only filter, name labels,
  camera passthrough, night mode (red), field of view, compass trim,
  compass recalibration, GPS refresh.
- **Pinch** — zoom (adjusts field of view).
- **Drag** — look around (automatic fallback when no motion sensors exist,
  e.g. desktop browsers).

If the sky appears rotated horizontally, use **Recalibrate compass** while
holding the phone upright, or nudge **Compass trim**. Phone compasses are
often 5–15° off, especially indoors.

## How it works

- **Data** (`npm run dataset` regenerates `src/data/dataset.json`):
  - 6,320 stars (all stars to magnitude 6.2 plus every constellation-line
    star) from the [HYG Database v4.0](https://github.com/astronexus/HYG-Database)
    — CC BY-SA 2.5.
  - Line figures for all 88 IAU constellations from the
    [Stellarium](https://github.com/Stellarium/stellarium) *modern* sky
    culture — GPLv2. Zodiac constellations carry their Unicode symbol.
  - Raw source files live in `raw-data/`.
- **Positioning**: stars are placed on a unit sphere in equatorial
  coordinates (RA/Dec). A single quaternion — computed from your latitude
  and the local sidereal time — rotates the whole sphere into the local
  horizon frame every frame. Device orientation (gyro + compass, W3C
  `deviceorientation`) drives the camera; iOS compass headings are used to
  anchor the gyro's arbitrary yaw origin.
- **Rendering**: three.js. Stars are GPU point sprites with a custom shader:
  per-star color from the B–V index, size/alpha from magnitude, per-star
  twinkle phase. Constellation lines are additive-blended line segments;
  the constellation under the reticle gets boosted opacity, brighter member
  stars and a floating name label. Everything runs in one draw call per
  layer — smooth even on older phones.

## Stack

Vite · TypeScript · three.js · WebGL shaders · Sensor APIs
(`getUserMedia`, Geolocation, DeviceOrientation) · self-signed HTTPS dev
server (`@vitejs/plugin-basic-ssl`).

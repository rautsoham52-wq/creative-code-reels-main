# Rose bouquet — 3D particle edition

A dome-shaped bouquet of **36 red roses** (31 that bloom and 5 tucked-in buds) grows from tiny buds into full bloom over 30 seconds. It is built from about **460,000 tiny round particles**: about 10,200 per rose (367,000 for the roses alone), plus about 91,000 for leaves, stems and thorns. There are no meshes, images or text glyphs. Portrait **1080 × 1920**.

## Run
**No install:** double-click `rose-bouquet-standalone.html` to open it in Chrome or Edge.

**In VS Code:** open this folder, open the terminal (Ctrl + `), then:
```bash
npm install
npm run dev      # then Ctrl+click the localhost link
```
Nothing is drawn on screen except the bouquet. Controls are hidden on the keyboard:

| Key | Action |
|---|---|
| **E** | Export **1080×1920 MP4, 30 fps, 30 s**: every frame is rendered exactly, then it downloads. A thin red line shows progress |
| **Shift+E** | Same at 60 fps |
| **R** | Restart · **Space** pause · **F** fullscreen |

URL options: `?t=21` freezes the frame at 21 s, and `?q=0.5` halves the particle count for slower machines.
After 30 s the wind keeps blowing and the camera keeps a slow orbit, so you can record longer if you want.

## How it works
- **Each rose** is 22 parametric petals arranged by the golden angle, from tight inner spiral to broad outer petals, plus 5 sepals and a hip. A particle stores only *which petal and where on it* (u, v). The vertex shader rebuilds that petal surface every frame, so blooming and wind move whole petals and the shape never scatters.
- **Blooming:** outer petals open first, then the middle ones, then the inner ones, and the edges roll back. All 36 roses have their own appear time, bloom start, speed and final openness. The roses sit in rings on the dome (1 + 6 + 11 + 13), and the centre blooms first, then each ring outward. Five stay buds and five stay half-open.
- **Colour:** deep burgundy in the folds and centre, through crimson, ruby, rose and cherry, to soft scarlet on lit rims, with lighting computed from each petal's real surface normal.
- **Wind:** layered sine waves give each rose its own phase. Gusts arrive now and then, rose heads sway and nod, petal tips flutter more than bases, leaves flutter most at their tips, and stems bend more toward the heads.
- **Rendering:** three `THREE.Points` draw calls (roses, foliage, dust) with custom GLSL. Dots are smooth circles with a small highlight. GSAP drives the master 30 s timeline and the camera.

```
src/bouquet/layout.js      composition: RINGS = rose rings on the dome (edit to change the count), leaves, stems, timing
src/bouquet/particles.js   particle generation (typed arrays)
src/shaders/bouquetShaders.js  petal surfaces, bloom, wind, colour, round dots
src/timeline.js            GSAP 30 s story + camera moves
src/exporter.js            WebCodecs H.264 -> MP4 (MediaRecorder fallback)
```

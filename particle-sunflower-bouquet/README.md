# Sunflower bouquet — 3D particle edition

A dome-shaped bouquet of **36 sunflowers** (31 that bloom and 5 tucked-in buds) grows from tiny green buds into full bloom over 30 seconds. It is built from about **490,000 tiny round particles**: about 11,000 per sunflower (396,000 for the flowers alone) plus about 96,000 for leaves and stems. There are no meshes, images or text glyphs. Portrait **1080 × 1920**.

## Run
**No install:** double-click `sunflower-bouquet-standalone.html` to open it in Chrome or Edge.

**In VS Code:** open this folder, open the terminal (Ctrl + `), then:
```bash
npm install
npm run dev      # then Ctrl+click the localhost link
```
Nothing is drawn on screen except the bouquet. Controls are hidden on the keyboard:

| Key | Action |
|---|---|
| **E** | Export **1080×1920 MP4, 30 fps, 30 s**: every frame is rendered exactly, then it downloads. A thin gold line shows progress |
| **Shift+E** | Same at 60 fps |
| **R** | Restart · **Space** pause · **F** fullscreen |

URL options: `?t=21` freezes the frame at 21 s, and `?q=0.5` halves the particle count for slower machines.
After 30 s the wind keeps blowing and the camera keeps a slow orbit, so you can record longer if you want.

## How it works
- **Each sunflower** has three parts, all rebuilt on the GPU every frame from a few numbers per particle:
  - a **seed disc** of 560 seeds placed on a golden-angle (Fibonacci) spiral, slightly domed, dark chocolate with lighter spiral arms and a ring of golden florets;
  - **42 ray petals** in two rows (21 + 21, the second row offset by half a step). Each is a pointed, lance-shaped petal that droops at the tip as it opens;
  - **30 green bracts** behind the head in three rows. They wrap the bud closed, then fold back as the flower opens.
- **Blooming:** while a bud, the rays are short, green and folded over the disc. The back row of rays opens first, then the front row, and the tips droop. All 36 flowers have their own appear time, bloom start, speed and final openness. The flowers sit in rings on the dome (1 + 6 + 11 + 13): the centre blooms first, then each ring outward. Five stay buds and some stay half-open.
- **Colour:** orange at the root of each ray, through golden to lemon at the tips, with a darker midrib. Lighting is computed from each petal's real surface normal.
- **Wind:** layered sine waves give each flower its own phase. Gusts arrive now and then, heads sway and nod, petal tips flutter more than bases, and leaves flutter most at their tips.
- **Rendering:** three `THREE.Points` draw calls (flowers, foliage, pollen dust) with custom GLSL. Dots are smooth circles with a small highlight. GSAP drives the master 30 s timeline and the camera.

```
src/bouquet/layout.js      composition: RINGS = flower rings on the dome (edit to change the count), leaves, stems, timing
src/bouquet/particles.js   particle generation (typed arrays): rays, bracts, seed disc, leaves, stems
src/shaders/bouquetShaders.js  sunflower surfaces, bloom, wind, colour, round dots
src/timeline.js            GSAP 30 s story + camera moves
src/exporter.js            WebCodecs H.264 -> MP4 (MediaRecorder fallback)
```

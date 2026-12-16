# 🌸 Code Sakura — a tree that grows out of code

A 3D cherry-blossom tree that grows in 4 stages: a glowing **green skeleton** of branches → **wood** → **pink blossoms** → **falling petals**. About 12,000 branches and 34,000 blossoms, all generated with Three.js. No images or 3D models.

![Code Sakura](./cover.jpg)

## Run it (no install)
Double-click **`code-sakura.html`**. It opens in Chrome, Edge or Firefox.
- Drag to rotate · scroll to zoom · **R** replay · **Space** pause
- It needs internet the first time, to load three.js.

## Reel version
`reel/index.html` is the exact reel layout: the 3D window, the POV line and the code typing in an editor. Browsers block fonts from double-clicked files, so open it through a small local server:
```bash
cd code-sakura/reel
npx serve .
```
Or, in VS Code, right-click `index.html` → **Open with Live Server**. In the browser console, `setTime(12)` jumps to 12 seconds.

## How it works
`grow(pos, dir, len, depth)` calls itself: each branch splits into 2–3 smaller bent branches until depth 10, and the tips become blossoms. Branches are drawn as glowing green lines first, then fade into wood while blossoms and petals pop in. UnrealBloomPass gives the glow.

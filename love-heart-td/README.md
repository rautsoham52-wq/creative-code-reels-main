# ❤ Love Heart · TouchDesigner style

> 📄 **Code PDF:** [Love_Heart_TouchDesigner_Source_Code.pdf](https://github.com/Argupta99/creative-code-reels/raw/main/love-heart-td/Love_Heart_TouchDesigner_Source_Code.pdf) (tap to download)
> 💻 **Run it:** download this repo with **Code → Download ZIP** and follow the steps below.

**4,000 wireframe birds** dissolve into **460,000 particles**. The particles build a 3D heart made of **"I love you" in 117 languages**, it turns, then crumbles back into dust. Built with three.js and custom GLSL in a single HTML file.

## Run it in VS Code
1. Download this repo (**Code → Download ZIP**) and open the `love-heart-td` folder in VS Code.
2. Open the terminal (Ctrl + `) and run:
   ```bash
   npx serve .
   ```
   (needs [Node.js](https://nodejs.org)). Or right-click `index.html` → **Open with Live Server**.
3. Open the link it prints, e.g. http://localhost:3000.

Don't double-click `index.html`: browsers block `phrases.json` on `file://` pages, so it must be opened through a local server like above.
It needs internet: three.js and the Noto fonts for all 117 scripts load from the jsDelivr CDN.

**Controls:** `Space` pause · `R` restart · add `?t=10` to the URL to jump to 10 s.

## Export the exact MP4 (1080 × 1920, 30 fps)
```bash
pip install playwright imageio-ffmpeg
python -m playwright install chromium
python render.py
```
This renders every frame in order and saves `love_heart_td.mp4`, identical to the reel. It takes a while: each frame is rendered at full quality.

## Files
| File | What it does |
|---|---|
| `index.html` | Everything: bird flock (boids), particle heart, dot-matrix words, post effects, camera, HUD |
| `phrases.json` | "I love you" in 117 languages and the font each script uses |
| `render.py` | Frame-by-frame MP4 export |
| `fonts/` | Space Grotesk + JetBrains Mono for the titles and HUD |
| `Love_Heart_TouchDesigner_Source_Code.pdf` | The full code as a PDF, with explanations |

## Change things
- **Colours:** `RED` / `GRN` in the particle shader, and `vC` in the word shader.
- **Bird count / particle count:** `NB`, `NT`, `NS` at the top of the script.
- **Timing:** `TD0…VAN1` (dissolve, assemble, crumble) and the `KEYS` camera path.
- **Your own words:** edit `phrases.json` (`[language, text, script]`).

Made by **Arpita Tech AI**. If you make your own version, tag me.

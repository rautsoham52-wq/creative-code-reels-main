# 🪈 Krishna · beat-synced reel (AI images + Kling + Python)

> 📄 **Full guide PDF (prompts + workflow + code):** [Krishna_Reel_Prompts_and_Code.pdf](https://github.com/Argupta99/creative-code-reels/raw/main/krishna-beats/Krishna_Reel_Prompts_and_Code.pdf) (tap to download)

Only the pictures come from AI: **3 images** and **one 5-second Kling clip**. Every motion, transition and effect is calculated in **Python** (NumPy, OpenCV, Pillow), frame by frame, and timed to the beats of the audio:
the window that widens on every beat, the rising silhouette, the shockwave on the drop, the colour flood out of the eyes, **1,800 golden embers**, and every Hindi word built from flying golden particles.

## How I made it (step by step)
1. **Images (ChatGPT / any image AI):** Krishna with eyes closed, the same Krishna with glowing golden eyes open, and a black silhouette with a sun halo. Generate the two face images in the **same chat**, one after the other, so the face stays identical. The exact prompts are in the PDF.
2. **Kling (Image to Video → Start & End Frames):** eyes-closed image as the start frame, eyes-open image as the end frame, 16:9, 5 s. This makes the eyes open smoothly. Prompt and negative prompt are in the PDF.
3. **Beat map:** find the hits in your audio and put their times in `BEATS` at the top of `krishna_beats.py`. Every visual event is pinned to those times.
4. **Python:** renders the whole 1080 × 1920 reel frame by frame (commands below).
5. **Audio:** add your dialogue/music track at the end (in any editor, or with ffmpeg).

## Run it
```bash
pip install numpy opencv-python pillow imageio-ffmpeg
python krishna_beats.py --still 0.7,3.9,5.3,12.4      # preview frames -> stills/
python krishna_beats.py --render krishna_video.mp4    # full 14.5 s video (no sound)
```
Add your audio:
```bash
ffmpeg -i krishna_video.mp4 -i audio.aac -map 0:v -map 1:a -c:v copy -c:a aac -shortest final.mp4
```

## Files
| File | What it is |
|---|---|
| `krishna_beats.py` | The beat-synced reel (the one in the video) |
| `krishna_code.py` | The 14 s "code" version: terminal hook, Sudarshan chakra drawn with maths, Devanagari rain |
| `krishna_audio.py` | Generates a soundtrack for the code version |
| `src/` | `kling.mp4` (eyes opening), `krishna_open.png`, `silhouette.png` |
| `fonts/` | Yatra One, Tiro Devanagari Hindi, Noto Sans Devanagari, JetBrains Mono (free, SIL Open Font License) |
| `Krishna_Reel_Prompts_and_Code.pdf` | Prompts, Kling settings, beat map, full code |

**Make it your own:** change the times in `BEATS` for another song, edit `WORDS` for other dialogue, or change `GOLD` to recolour every particle.

Copy the code from here, not from the PDF (PDFs add line numbers and break spaces).
Made by **Arpita Tech AI**. Tag me if you make your own version ❤

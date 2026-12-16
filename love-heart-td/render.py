"""
Export the reel as an MP4 (1080 x 1920, 30 fps, 20 s), frame by frame, exactly like the posted video.

Setup (once):
    pip install playwright imageio-ffmpeg
    python -m playwright install chromium

Run (inside this folder):
    python render.py              # -> love_heart_td.mp4
    python render.py --frames 90  # quick test: first 3 seconds only

Needs internet the first time (three.js and the Noto fonts load from the jsDelivr CDN).
"""
import argparse, functools, http.server, os, subprocess, threading, time
import imageio_ffmpeg
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('--frames', type=int, default=600)
ap.add_argument('--out', default='love_heart_td.mp4')
ap.add_argument('--port', type=int, default=8765)
args = ap.parse_args()

# serve this folder (the page fetches phrases.json, so it must be opened over http)
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=HERE)
handler.log_message = lambda *a: None
server = http.server.ThreadingHTTPServer(('127.0.0.1', args.port), handler)
threading.Thread(target=server.serve_forever, daemon=True).start()

ff = imageio_ffmpeg.get_ffmpeg_exe()
enc = subprocess.Popen([ff, '-y', '-v', 'error', '-f', 'image2pipe', '-framerate', '30', '-i', '-',
                        '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-maxrate', '30M', '-bufsize', '60M',
                        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', os.path.join(HERE, args.out)], stdin=subprocess.PIPE)
with sync_playwright() as p:
    b = p.chromium.launch(args=['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 720, 'height': 1280}, device_scale_factor=1.5)   # 720x1280 css px -> 1080x1920
    pg.on('pageerror', lambda e: print('page error:', e))
    pg.set_default_timeout(300000)
    pg.goto(f'http://127.0.0.1:{args.port}/index.html')
    pg.wait_for_function('window.ready !== undefined')
    print('scene:', pg.evaluate('window.ready'), flush=True)
    t0 = time.time()
    for f in range(args.frames):
        pg.evaluate(f'setTime({f / 30})')          # frames are rendered in order: the bird flock and the trails stay exact
        enc.stdin.write(pg.screenshot(type='jpeg', quality=95))
        if f % 30 == 0: print(f'frame {f}/{args.frames}  {time.time() - t0:.0f}s', flush=True)
    b.close()
enc.stdin.close(); enc.wait(); server.shutdown()
print('saved', args.out)

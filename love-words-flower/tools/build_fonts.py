"""Subset Noto / Cormorant fonts to exactly the glyphs used by the language data.

Usage: python3 tools/build_fonts.py <fontsource-extract-dir>
Reads src/utils/languageData.json; writes src/fonts/*.woff2 and src/fonts/manifest.json
"""
import json, os, sys, glob, re
from fontTools.ttLib import TTFont
from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1]
OUT = os.path.join(ROOT, "src", "fonts")
os.makedirs(OUT, exist_ok=True)
for f in glob.glob(os.path.join(OUT, "*")):
    os.remove(f)

PKG = {
    "latin": "cormorant-garamond", "greek": "noto-serif", "devanagari": "noto-serif-devanagari",
    "bengali": "noto-serif-bengali", "jp": "noto-serif-jp", "kr": "noto-serif-kr", "sc": "noto-serif-sc",
    "tc": "noto-serif-tc", "arabic": "noto-naskh-arabic", "thai": "noto-serif-thai",
    "hebrew": "noto-serif-hebrew", "tamil": "noto-serif-tamil", "telugu": "noto-serif-telugu",
    "gujarati": "noto-serif-gujarati", "kannada": "noto-serif-kannada", "malayalam": "noto-serif-malayalam",
    "gurmukhi": "noto-serif-gurmukhi", "oriya": "noto-serif-oriya", "urdu": "noto-nastaliq-urdu",
    "sinhala": "noto-serif-sinhala", "khmer": "noto-serif-khmer", "armenian": "noto-serif-armenian",
    "georgian": "noto-serif-georgian", "ethiopic": "noto-serif-ethiopic",
    "lao": "noto-serif-lao", "myanmar": "noto-serif-myanmar",
}
FALLBACK = "noto-serif"


def pkg_files(pkg):
    d = glob.glob(os.path.join(SRC, f"fontsource-{pkg}-[0-9]*", "package", "files"))[0]
    files = sorted(glob.glob(os.path.join(d, "*-normal.woff2")))
    for w in ("600", "500", "700", "400"):
        sel = [f for f in files if f"-{w}-normal" in f]
        if sel:
            return sel
    raise SystemExit("no files for " + pkg)


cmap_cache = {}
def cmap(path):
    if path not in cmap_cache:
        cmap_cache[path] = set(TTFont(path).getBestCmap().keys())
    return cmap_cache[path]


phrases = json.load(open(os.path.join(ROOT, "src", "utils", "languageData.json"), encoding="utf-8"))
need = {}
for p in phrases:
    need.setdefault(p["font"], set()).update(ord(c) for c in p["text"])

manifest = []
for key, chars in need.items():
    chars = set(chars) | {0x20}
    picks = {}  # file -> chars
    for pkg in (PKG[key], FALLBACK):
        for f in pkg_files(pkg):
            cov = chars & cmap(f)
            if not cov:
                continue
            # keep whole-script files (shaping) whenever they cover anything new
            new = cov - set().union(*picks.values()) if picks else cov
            if new - {0x20}:
                picks[f] = cov
        missing = chars - set().union(*picks.values())
        if not (missing - {0x20}):
            break
    missing = chars - set().union(*picks.values()) - {0x20}
    if missing:
        print("WARN", key, "missing", [chr(c) for c in missing])
    for i, (f, cov) in enumerate(picks.items()):
        name = f"lw-{key}-{i}"
        opts = subset.Options()
        opts.flavor = "woff2"
        opts.layout_features = ["*"]
        opts.name_IDs = ["*"]
        opts.notdef_outline = True
        font = TTFont(f)
        s = subset.Subsetter(options=opts)
        # include the whole script's chars present in the file so contextual forms survive
        s.populate(unicodes=sorted(cov))
        s.subset(font)
        outp = os.path.join(OUT, name + ".woff2")
        font.flavor = "woff2"
        font.save(outp)
        manifest.append({"family": name, "key": key, "file": name + ".woff2",
                         "bytes": os.path.getsize(outp), "src": os.path.basename(f)})

json.dump(manifest, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
tot = sum(m["bytes"] for m in manifest)
for m in manifest:
    print(f'{m["family"]:18} {m["bytes"]:7} {m["src"]}')
print("total", tot)

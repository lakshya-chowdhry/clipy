#!/usr/bin/env python3
"""Render the demo fixture's screenshots.

They are SYNTHETIC: an editor-style window drawn with Pillow around real lines
of this repository's source, with a ring where the pointer was. Run from
anywhere:  python3 codewalk/fixtures/render-clipy-tour-frames.py
"""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
OUT = HERE / "clipy-tour" / "frames"

# One scene per moment in frames.json, in time order.
SCENES = [
    ("pnpm-workspace.yaml", 1),
    ("packages/capture/src/ffmpegArgs.ts", "export function buildFfmpegArgs"),
    ("packages/transcribe/src/local.ts", "export async function transcribeLocal"),
    ("packages/moments/src/index.ts", "export async function planMoments"),
    ("packages/config/src/index.ts", "export function loadConfig"),
    ("desktop/src-tauri/src/local/mod.rs", "fn write_arec"),
    (".github/workflows/ci.yml", 1),
]
TREE = ["clipy", "  .github/workflows", "  desktop", "  examples", "  packages", "    capture", "    config", "    moments", "    transcribe", "  plugins", "  scripts", "  codewalk"]

W, H = 1280, 720
BG, PANEL, TEXT, DIM, ACCENT = (30, 31, 38), (37, 38, 47), (214, 218, 228), (120, 126, 142), (255, 196, 61)


def font(size):
    for path in ("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", "/Library/Fonts/Menlo.ttc", "C:/Windows/Fonts/consola.ttf"):
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def render(ts, path, anchor, frame):
    lines = (REPO / path).read_text(encoding="utf8").split("\n")
    target = anchor if isinstance(anchor, int) else next(i + 1 for i, l in enumerate(lines) if anchor in l)
    first = max(1, target - 3)
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    f, small = font(17), font(14)
    d.rectangle([0, 0, W, 38], fill=PANEL)
    for i, c in enumerate(((255, 95, 86), (255, 189, 46), (39, 201, 63))):
        d.ellipse([16 + i * 22, 12, 28 + i * 22, 24], fill=c)
    d.text((W // 2 - 140, 10), f"{path}  —  clipy", font=small, fill=DIM)
    d.rectangle([0, 38, 250, H], fill=PANEL)
    for i, row in enumerate(TREE):
        d.text((16, 56 + i * 26), row, font=small, fill=TEXT if row.strip() in path.split("/") else DIM)
    y0, ring = 60, None
    for n in range(first, min(len(lines), first + 29) + 1):
        y = y0 + (n - first) * 22
        if n == target:
            d.rectangle([262, y - 3, W - 12, y + 19], fill=(52, 54, 70))
            ring = (300 + len(str(n)) * 12, y + 8)
        d.text((270, y), str(n).rjust(4), font=f, fill=DIM)
        d.text((330, y), lines[n - 1].replace("\t", "  ")[:100], font=f, fill=TEXT)
    d.text((W - 372, H - 30), "synthetic demo frame (CodeWalk fixture)", font=small, fill=DIM)
    px, py = int(frame["x"] * W), int(frame["y"] * H)
    py = ring[1] if ring else py
    px = max(px, 340)
    d.ellipse([px - 26, py - 26, px + 26, py + 26], outline=ACCENT, width=3)
    img.save(OUT / f"{ts:012d}.jpg", quality=82)


frames = sorted(json.loads((HERE / "clipy-tour" / "frames.json").read_text()), key=lambda m: m["timestampMs"])
assert len(frames) == len(SCENES), f"{len(frames)} moments but {len(SCENES)} scenes"
OUT.mkdir(parents=True, exist_ok=True)
for old in OUT.glob("*.jpg"):
    old.unlink()
for frame, (path, anchor) in zip(frames, SCENES):
    render(frame["timestampMs"], path, anchor, frame)
    print("rendered", frame["timestampMs"], path)

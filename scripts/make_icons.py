"""Draw the app icons (coffee cup on a purple-door background).

Usage:  python scripts/make_icons.py
Needs:  Pillow  (pip install pillow)
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "icons"
PURPLE = (107, 63, 160)
ORANGE = (224, 122, 46)
CREAM = (251, 245, 236)
COFFEE = (139, 90, 43)
YELLOW = (242, 193, 78)


def draw(size: int, maskable: bool = False, rounded: bool = True) -> Image.Image:
    S = 1024  # draw large, then downscale for smooth edges
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable or not rounded:
        d.rectangle([0, 0, S, S], fill=PURPLE)
    else:
        d.rounded_rectangle([0, 0, S, S], radius=220, fill=PURPLE)
    # yellow frame (like a door peephole frame, simple oval)
    pad = 210 if maskable else 120
    d.ellipse([pad, pad, S - pad, S - pad], outline=YELLOW, width=34 if not maskable else 26)

    k = 0.78 if maskable else 1.0  # shrink content into the maskable safe zone
    cx, cy = S / 2, S / 2 + 30 * k

    def P(x, y):
        return (cx + x * k, cy + y * k)

    # saucer
    d.ellipse([*P(-250, 170), *P(250, 230)], fill=CREAM)
    # handle
    d.ellipse([*P(120, -110), *P(280, 70)], outline=CREAM, width=int(44 * k))
    # cup body
    d.rounded_rectangle([*P(-200, -150), *P(170, 190)], radius=int(120 * k), fill=CREAM)
    d.rectangle([*P(-200, -150), *P(170, -40)], fill=CREAM)
    # coffee surface
    d.ellipse([*P(-185, -175), *P(155, -125)], fill=COFFEE)
    d.ellipse([*P(-200, -180), *P(170, -120)], outline=CREAM, width=int(16 * k))
    # steam
    for dx in (-110, -15, 80):
        pts = [P(dx + 25 * ((i % 2) * 2 - 1), -230 - i * 55) for i in range(4)]
        d.line(pts, fill=ORANGE, width=int(30 * k), joint="curve")
    # "EN" on the cup
    try:
        font = ImageFont.truetype("arialbd.ttf", int(150 * k))
    except OSError:
        font = ImageFont.load_default()
    d.text(P(-15, 30), "EN", fill=PURPLE, font=font, anchor="mm")
    return img.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(exist_ok=True)
    draw(192).save(OUT / "icon-192.png")
    draw(512).save(OUT / "icon-512.png")
    draw(512, maskable=True).save(OUT / "icon-maskable-512.png")
    # iOS adds its own rounded corners and needs an opaque image
    draw(180, rounded=False).convert("RGB").save(OUT / "apple-touch-icon.png")
    print("icons written to", OUT)


if __name__ == "__main__":
    main()

"""Generates the original contemporary detective investigation room backdrop for IMPOSTOR.

Output: stand-frontend/public/games/impostor/impostor-backdrop.webp (900x1600 portrait WebP).
All geometry, lighting, and grain are procedurally generated with Pillow (original asset, no third-party rights).
"""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFilter

WIDTH = 900
HEIGHT = 1600
OUT_PATH = Path(__file__).resolve().parents[2] / "public" / "games" / "impostor" / "impostor-backdrop.webp"


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def main() -> None:
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGB", (WIDTH, HEIGHT), (18, 21, 26))
    pixels = img.load()

    horizon_y = int(HEIGHT * 0.56)
    lamp_x = WIDTH * 0.50
    lamp_y = HEIGHT * 0.34

    for y in range(HEIGHT):
        ny = y / HEIGHT
        is_desk = y >= horizon_y
        for x in range(WIDTH):
            nx = (x / WIDTH) - 0.5

            if not is_desk:
                wt = y / horizon_y
                r = lerp(24, 34, wt)
                g = lerp(27, 37, wt)
                b = lerp(33, 44, wt)
            else:
                dt = (y - horizon_y) / (HEIGHT - horizon_y)
                r = lerp(30, 17, dt)
                g = lerp(29, 17, dt)
                b = lerp(32, 21, dt)

            dx = (x - lamp_x) / (WIDTH * 0.62)
            dy = (y - lamp_y) / (HEIGHT * (0.40 if not is_desk else 0.52))
            glow = math.exp(-(dx * dx + dy * dy) * 1.9)
            r += glow * 64
            g += glow * 49
            b += glow * 31

            if is_desk:
                pdx = (x - WIDTH * 0.5) / (WIDTH * 0.44)
                pdy = (y - HEIGHT * 0.63) / (HEIGHT * 0.19)
                pool = math.exp(-(pdx * pdx + pdy * pdy) * 1.65)
                r += pool * 42
                g += pool * 33
                b += pool * 21

            vig = max(0.0, min(1.0, 1.0 - (nx * nx * 1.25 + (ny - 0.48) ** 2 * 1.15)))
            shade = 0.58 + 0.42 * vig
            grain = (((x * 37 + y * 17) ^ (x * 13 - y * 29)) & 7) - 3.5

            pixels[x, y] = (
                max(0, min(255, int(r * shade + grain * 0.65))),
                max(0, min(255, int(g * shade + grain * 0.65))),
                max(0, min(255, int(b * shade + grain * 0.65))),
            )

    overlay = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    panel_color = (255, 248, 236, 10)
    for px in (110, 300, 600, 790):
        draw.line([(px, 0), (px, horizon_y)], fill=panel_color, width=2)

    draw.rectangle([0, horizon_y - 18, WIDTH, horizon_y], fill=(12, 14, 18, 125))
    draw.line([(0, horizon_y), (WIDTH, horizon_y)], fill=(230, 212, 182, 42), width=2)

    draw.polygon(
        [(WIDTH * 0.36, 0), (WIDTH * 0.64, 0), (WIDTH * 0.70, 92), (WIDTH * 0.30, 92)],
        fill=(19, 21, 26, 220),
    )
    draw.line([(WIDTH * 0.30, 92), (WIDTH * 0.70, 92)], fill=(242, 214, 168, 95), width=3)

    mat_poly = [
        (WIDTH * 0.10, horizon_y + 42),
        (WIDTH * 0.90, horizon_y + 42),
        (WIDTH * 0.98, HEIGHT * 0.95),
        (WIDTH * 0.02, HEIGHT * 0.95),
    ]
    draw.polygon(mat_poly, fill=(20, 22, 27, 92), outline=(218, 204, 180, 26))

    note_poly = [
        (WIDTH * 0.05, horizon_y + 72),
        (WIDTH * 0.24, horizon_y + 56),
        (WIDTH * 0.28, horizon_y + 210),
        (WIDTH * 0.08, horizon_y + 228),
    ]
    draw.polygon(note_poly, fill=(228, 221, 208, 28), outline=(240, 234, 222, 34))

    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=1.2))
    composed = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    composed.save(OUT_PATH, format="WEBP", quality=82, method=6)
    print(f"Generated {OUT_PATH} ({OUT_PATH.stat().st_size} bytes)")


if __name__ == "__main__":
    main()

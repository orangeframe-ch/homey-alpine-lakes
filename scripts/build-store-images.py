#!/usr/bin/env python3
"""
Generate placeholder app store images (small/large/xlarge) with an
atmospheric Alpine lake gradient suggesting mountains and water.

Run from repo root:
    python3 scripts/build-store-images.py

Replace the output PNGs with real photography before publishing
(Homey App Store rejects flat unicolored shapes per the guidelines).
"""

from PIL import Image, ImageDraw, ImageFilter

OUT = [
    ('assets/images/small.png',  250,  175),
    ('assets/images/large.png',  500,  350),
    ('assets/images/xlarge.png', 1000, 700),
]

def make(width, height):
    img = Image.new('RGB', (width, height), (14, 127, 184))
    draw = ImageDraw.Draw(img)

    # Sky gradient (top half)
    sky_top = (170, 200, 220)
    sky_bot = (90, 140, 175)
    for y in range(height // 2):
        t = y / (height // 2)
        r = int(sky_top[0] + (sky_bot[0] - sky_top[0]) * t)
        g = int(sky_top[1] + (sky_bot[1] - sky_top[1]) * t)
        b = int(sky_top[2] + (sky_bot[2] - sky_top[2]) * t)
        draw.line([(0, y), (width, y)], fill=(r, g, b))

    # Mountains
    mid = height // 2
    peak1 = [(0, mid), (width * 0.18, mid - height * 0.18), (width * 0.32, mid)]
    peak2 = [(width * 0.25, mid), (width * 0.55, mid - height * 0.28), (width * 0.78, mid)]
    peak3 = [(width * 0.62, mid), (width * 0.85, mid - height * 0.22), (width, mid)]
    draw.polygon(peak1, fill=(70, 95, 115))
    draw.polygon(peak2, fill=(58, 80, 100))
    draw.polygon(peak3, fill=(72, 95, 110))
    # Snow caps
    draw.polygon([(width * 0.13, mid - height * 0.12),
                  (width * 0.18, mid - height * 0.18),
                  (width * 0.23, mid - height * 0.12)], fill=(245, 250, 255))
    draw.polygon([(width * 0.50, mid - height * 0.20),
                  (width * 0.55, mid - height * 0.28),
                  (width * 0.60, mid - height * 0.20)], fill=(245, 250, 255))
    draw.polygon([(width * 0.81, mid - height * 0.16),
                  (width * 0.85, mid - height * 0.22),
                  (width * 0.89, mid - height * 0.16)], fill=(245, 250, 255))

    # Water gradient (bottom half) with reflections
    water_top = (40, 90, 130)
    water_bot = (10, 50, 90)
    for y in range(mid, height):
        t = (y - mid) / (height - mid)
        r = int(water_top[0] + (water_bot[0] - water_top[0]) * t)
        g = int(water_top[1] + (water_bot[1] - water_top[1]) * t)
        b = int(water_top[2] + (water_bot[2] - water_top[2]) * t)
        draw.line([(0, y), (width, y)], fill=(r, g, b))

    # Light ripples on water
    for i in range(8):
        y = mid + height * (0.05 + i * 0.06)
        a = int(80 - i * 8)
        if a > 0:
            draw.line([(0, y), (width, y)], fill=(180 + a // 4, 220, 240), width=1)

    img = img.filter(ImageFilter.GaussianBlur(radius=0.6))
    return img

if __name__ == '__main__':
    import os
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    for path, w, h in OUT:
        out = os.path.join(here, path)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        make(w, h).save(out, 'PNG', optimize=True)
        print(f'wrote {path} ({w}x{h})')

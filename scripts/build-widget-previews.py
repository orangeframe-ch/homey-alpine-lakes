#!/usr/bin/env python3
"""
Generate widget preview PNGs — 1024x1024, transparent background,
abstract temperature gradient shape. No text, no screenshots (per
Homey widget spec).

Run:  python3 scripts/build-widget-previews.py
"""

from PIL import Image, ImageDraw, ImageFilter

STOPS = [
    (0.00, (30, 58, 138, 255)),
    (0.20, (43, 108, 176, 255)),
    (0.45, (60, 179, 113, 255)),
    (0.70, (232, 199, 47, 255)),
    (1.00, (192, 57, 43, 255)),
]

def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(4))

def grad(t):
    if t <= 0: return STOPS[0][1]
    if t >= 1: return STOPS[-1][1]
    for i in range(len(STOPS) - 1):
        a, b = STOPS[i], STOPS[i + 1]
        if a[0] <= t <= b[0]:
            return lerp(a[1], b[1], (t - a[0]) / (b[0] - a[0]))
    return STOPS[-1][1]

def make(dark):
    size = 1024
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    cx, cy = size // 2, size // 2
    max_r = int(size * 0.42)
    # radial gradient: cold (blue) at outer ring, warm (red) towards centre
    for r in range(max_r, 0, -1):
        t = 1 - (r / max_r)
        col = grad(t)
        draw.ellipse([(cx - r, cy - r), (cx + r, cy + r)], fill=col)

    # Ripple lines (lake surface feel)
    stroke_col = (255, 255, 255, 160) if not dark else (220, 235, 245, 140)
    for i, y_frac in enumerate([0.30, 0.44, 0.58, 0.70, 0.80]):
        y = int(size * y_frac)
        amp = 22 + i * 4
        pts = []
        for x in range(0, size, 10):
            dy = int(amp * (0.5 + 0.5 * ((x / size) * 6.28).__sin__() if False else 0))
            # simple sinusoid
            import math
            dy = int(amp * math.sin((x / size) * 6.28 * 2 + i))
            pts.append((x, y + dy))
        draw.line(pts, fill=stroke_col, width=4)

    img = img.filter(ImageFilter.GaussianBlur(radius=2))
    return img

if __name__ == '__main__':
    import os
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_dir = os.path.join(here, 'widgets', 'lake-temperature')
    make(dark=False).save(os.path.join(out_dir, 'preview-light.png'), 'PNG')
    make(dark=True).save(os.path.join(out_dir, 'preview-dark.png'), 'PNG')
    print('wrote preview-light.png and preview-dark.png')

#!/usr/bin/env python3
"""
Generate crisp non-vector PNG App icons for www/, Android mipmaps, and iOS AppIcon.appiconset.
Strictly raster PNG (zero SVG).
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def draw_master_icon(size=1024):
    img = Image.new("RGBA", (size, size), (15, 118, 110, 255))
    draw = ImageDraw.Draw(img)

    # Smooth teal-to-emerald vertical gradient background
    for y in range(size):
        t = y / float(size - 1)
        r = int(13 * (1 - t) + 15 * t)
        g = int(148 * (1 - t) + 92 * t)
        b = int(136 * (1 - t) + 118 * t)
        draw.line([(0, y), (size, y)], fill=(r, g, b, 255))

    # Subtle warm glow circle behind the open study notebook
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse(
        [size * 0.14, size * 0.14, size * 0.86, size * 0.86],
        fill=(255, 246, 219, 36),
    )
    img = Image.alpha_composite(img, glow)
    draw = ImageDraw.Draw(img)

    # Rounded paper card (warm cream)
    pad = int(size * 0.16)
    rad = int(size * 0.11)
    draw.rounded_rectangle(
        [pad, pad + int(size * 0.03), size - pad, size - pad + int(size * 0.03)],
        radius=rad,
        fill=(6, 78, 59, 95),
    )
    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=rad,
        fill=(253, 250, 241, 255),
        outline=(243, 201, 105, 255),
        width=max(6, size // 85),
    )

    # Top bookmark ribbon
    bx0, bx1 = int(size * 0.66), int(size * 0.77)
    by0, by1 = pad, int(size * 0.37)
    draw.polygon(
        [(bx0, by0), (bx1, by0), (bx1, by1), ((bx0 + bx1) // 2, by1 - int(size * 0.045)), (bx0, by1)],
        fill=(217, 119, 6, 255),
    )

    # Open book / study lines graphic
    cx = size // 2
    left_x = int(size * 0.25)
    right_x = int(size * 0.75)
    # Book header pill ("HK AI")
    pill_y0 = int(size * 0.26)
    pill_y1 = int(size * 0.37)
    draw.rounded_rectangle(
        [left_x, pill_y0, int(size * 0.59), pill_y1],
        radius=int(size * 0.04),
        fill=(15, 118, 110, 255),
    )

    # Load a bold font if available, else default
    font_candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ]
    font_sm = None
    font_lg = None
    for fp in font_candidates:
        if os.path.exists(fp):
            font_sm = ImageFont.truetype(fp, int(size * 0.062))
            font_lg = ImageFont.truetype(fp, int(size * 0.145))
            break
    if font_sm is None:
        font_sm = ImageFont.load_default()
        font_lg = ImageFont.load_default()

    draw.text((int(size * 0.285), int(size * 0.278)), "HK AI", fill=(255, 255, 255, 255), font=font_sm)

    # Clean A+ badge & study checklist lines
    draw.text((int(size * 0.26), int(size * 0.41)), "A+", fill=(15, 118, 110, 255), font=font_lg)

    # Checklist bars next to A+
    bar_x0 = int(size * 0.52)
    bar_x1 = int(size * 0.75)
    for idx, (y_frac, w_frac, col) in enumerate([
        (0.45, 1.0, (245, 158, 11, 255)),
        (0.515, 0.85, (14, 165, 233, 255)),
        (0.58, 0.92, (16, 185, 129, 255)),
    ]):
        y = int(size * y_frac)
        h = max(10, int(size * 0.032))
        x1 = bar_x0 + int((bar_x1 - bar_x0) * w_frac)
        draw.rounded_rectangle([bar_x0, y, x1, y + h], radius=h // 2, fill=col)

    # Bottom accent bar ("P1 - S6")
    bot_y0 = int(size * 0.67)
    bot_y1 = int(size * 0.77)
    draw.rounded_rectangle(
        [left_x, bot_y0, right_x, bot_y1],
        radius=int(size * 0.035),
        fill=(236, 253, 245, 255),
        outline=(167, 232, 204, 255),
        width=max(4, size // 180),
    )
    draw.text((int(size * 0.345), int(size * 0.686)), "P1 - S6", fill=(6, 95, 70, 255), font=font_sm)

    return img.convert("RGB")


def save_resized(master, out_path, px):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    resized = master.resize((px, px), Image.Resampling.LANCZOS)
    resized.save(out_path, format="PNG", optimize=True)


def main():
    master = draw_master_icon(1024)

    # 1. Web / PWA icons
    save_resized(master, os.path.join(ROOT, "www", "icons", "icon-192.png"), 192)
    save_resized(master, os.path.join(ROOT, "www", "icons", "icon-512.png"), 512)
    save_resized(master, os.path.join(ROOT, "www", "icons", "icon-1024.png"), 1024)

    # 2. Android launcher mipmaps (if android/ exists)
    android_res = os.path.join(ROOT, "android", "app", "src", "main", "res")
    if os.path.isdir(android_res):
        densities = {
            "mipmap-mdpi": 48,
            "mipmap-hdpi": 72,
            "mipmap-xhdpi": 96,
            "mipmap-xxhdpi": 144,
            "mipmap-xxxhdpi": 192,
        }
        for folder, px in densities.items():
            save_resized(master, os.path.join(android_res, folder, "ic_launcher.png"), px)
            save_resized(master, os.path.join(android_res, folder, "ic_launcher_round.png"), px)
            save_resized(master, os.path.join(android_res, folder, "ic_launcher_foreground.png"), px)

    # 3. iOS AppIcon (if ios/ exists)
    ios_icon_dir = os.path.join(ROOT, "ios", "App", "App", "Assets.xcassets", "AppIcon.appiconset")
    if os.path.isdir(ios_icon_dir):
        save_resized(master, os.path.join(ios_icon_dir, "AppIcon-512@2x.png"), 1024)

    print("Generated crisp non-vector PNG icons successfully!")


if __name__ == "__main__":
    main()

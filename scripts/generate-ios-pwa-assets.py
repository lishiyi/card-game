#!/usr/bin/env python3
"""Generate optimized iOS PWA icons and dark cold-start splash screens.

Usage:
    python3 scripts/generate-ios-pwa-assets.py

Outputs:
    - icons/icon-180.png   (180x180 opaque RGB, <= 30 KB)
    - icons/icon-192.png   (192x192 optimized,  <= 35 KB)
    - icons/icon-512.png   (512x512 optimized,  <= 120 KB)
    - icons/splash/splash-<W>x<H>.png (8 iPhone portrait splash PNGs,
      each <= 25 KB, combined <= 180 KB)
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = REPO_ROOT / "icons"
SPLASH_DIR = ICONS_DIR / "splash"

ICON_BG_RGB = (17, 15, 21)  # #110f15

# Matches #boot-splash radial-gradient(circle at 50% 38%, #212636 0%, #10131c 62%, #090b11 100%)
SPLASH_STOPS = (
    (0.0, (0x21, 0x26, 0x36)),
    (0.62, (0x10, 0x13, 0x1C)),
    (1.0, (0x09, 0x0B, 0x11)),
)

# (width, height, device_width, device_height, dpr, label)
IPHONE_SPLASH_SPECS = (
    (750, 1334, 375, 667, 2, "SE"),
    (1125, 2436, 375, 812, 3, "mini / X / XS / 11 Pro"),
    (1170, 2532, 390, 844, 3, "12 / 13 / 14"),
    (1179, 2556, 393, 852, 3, "14 Pro / 15 / 16"),
    (1206, 2622, 402, 874, 3, "16 Pro / 17"),
    (1284, 2778, 428, 926, 3, "12-14 Plus / Pro Max"),
    (1290, 2796, 430, 932, 3, "14-16 Plus / Pro Max"),
    (1320, 2868, 440, 956, 3, "16 Pro Max / 17 Pro Max"),
)

ICON_BUDGETS = {
    "icon-512.png": 120 * 1024,
    "icon-192.png": 35 * 1024,
    "icon-180.png": 30 * 1024,
}
SPLASH_SINGLE_BUDGET = 25 * 1024
SPLASH_TOTAL_BUDGET = 180 * 1024


def _has_transparency(img: Image.Image) -> bool:
    if img.mode not in ("RGBA", "LA", "PA"):
        return False
    alpha = img.getchannel("A")
    lo, _ = alpha.getextrema()
    return lo < 255


def _flatten_opaque(img: Image.Image, bg_rgb: tuple[int, int, int]) -> Image.Image:
    rgba = img.convert("RGBA")
    bg = Image.new("RGBA", rgba.size, (*bg_rgb, 255))
    return Image.alpha_composite(bg, rgba).convert("RGB")


def _quantize_and_save(
    img: Image.Image,
    out_path: Path,
    *,
    max_bytes: int,
    preserve_alpha: bool,
    color_steps: tuple[int, ...] = (256, 192, 160, 128, 96, 64),
    dither: Image.Dither = Image.Dither.FLOYDSTEINBERG,
) -> int:
    """Save a palette-quantized PNG within max_bytes, stepping down colors only if needed."""
    last_size = 0
    for colors in color_steps:
        if preserve_alpha and _has_transparency(img):
            quantized = img.convert("RGBA").quantize(
                colors=colors,
                method=Image.Quantize.FASTOCTREE,
                dither=dither,
            )
        else:
            quantized = img.convert("RGB").quantize(
                colors=colors,
                method=Image.Quantize.MEDIANCUT,
                dither=dither,
            )
        quantized.save(out_path, format="PNG", optimize=True, compress_level=9)
        last_size = out_path.stat().st_size
        if last_size <= max_bytes:
            return last_size
    raise RuntimeError(
        f"{out_path.name} exceeded budget ({last_size} bytes > {max_bytes} bytes)"
    )


def optimize_app_icons() -> dict[str, tuple[int, int]]:
    src_512_path = ICONS_DIR / "icon-512.png"
    src_192_path = ICONS_DIR / "icon-192.png"
    out_180_path = ICONS_DIR / "icon-180.png"

    before_512 = src_512_path.stat().st_size
    before_192 = src_192_path.stat().st_size
    before_180 = out_180_path.stat().st_size if out_180_path.exists() else 0

    with Image.open(src_512_path) as im:
        master = im.convert("RGBA")

    if master.size != (512, 512):
        master = master.resize((512, 512), Image.Resampling.LANCZOS)

    preserve_alpha = _has_transparency(master)

    # 180x180 opaque iOS apple-touch-icon
    opaque_512 = _flatten_opaque(master, ICON_BG_RGB)
    icon_180 = opaque_512.resize((180, 180), Image.Resampling.LANCZOS)
    after_180 = _quantize_and_save(
        icon_180,
        out_180_path,
        max_bytes=ICON_BUDGETS["icon-180.png"],
        preserve_alpha=False,
    )

    # 192x192 optimized icon
    icon_192 = master.resize((192, 192), Image.Resampling.LANCZOS)
    after_192 = _quantize_and_save(
        icon_192,
        src_192_path,
        max_bytes=ICON_BUDGETS["icon-192.png"],
        preserve_alpha=preserve_alpha,
    )

    # 512x512 optimized icon
    after_512 = _quantize_and_save(
        master,
        src_512_path,
        max_bytes=ICON_BUDGETS["icon-512.png"],
        preserve_alpha=preserve_alpha,
    )

    return {
        "icon-512.png": (before_512, after_512),
        "icon-192.png": (before_192, after_192),
        "icon-180.png": (before_180, after_180),
    }


def _lerp_color(t: float) -> tuple[int, int, int]:
    if t <= SPLASH_STOPS[0][0]:
        return SPLASH_STOPS[0][1]
    for idx in range(len(SPLASH_STOPS) - 1):
        t0, c0 = SPLASH_STOPS[idx]
        t1, c1 = SPLASH_STOPS[idx + 1]
        if t <= t1:
            f = (t - t0) / (t1 - t0)
            return (
                int(round(c0[0] + (c1[0] - c0[0]) * f)),
                int(round(c0[1] + (c1[1] - c0[1]) * f)),
                int(round(c0[2] + (c1[2] - c0[2]) * f)),
            )
    return SPLASH_STOPS[-1][1]


def _render_radial_bg(width: int, height: int) -> Image.Image:
    """Render the dark radial gradient matching #boot-splash cleanly and fast."""
    # Compute at 1/4 resolution and upscale with BICUBIC for smooth, banding-free gradients
    sw = max(64, width // 4)
    sh = max(64, height // 4)
    cx = sw * 0.5
    cy = sh * 0.38
    max_r = math.hypot(max(cx, sw - cx), max(cy, sh - cy))

    # Build lookup table for radial distance
    lut = [_lerp_color(i / 255.0) for i in range(256)]
    buf = bytearray(sw * sh * 3)
    pos = 0
    for y in range(sh):
        dy = y - cy
        dy2 = dy * dy
        for x in range(sw):
            dx = x - cx
            idx = int(min(255.0, (math.hypot(dx, dy) / max_r) * 255.0))
            r, g, b = lut[idx]
            buf[pos] = r
            buf[pos + 1] = g
            buf[pos + 2] = b
            pos += 3

    small = Image.frombytes("RGB", (sw, sh), bytes(buf))
    return small.resize((width, height), Image.Resampling.BICUBIC)


def _render_spire_crest(diameter: int) -> Image.Image:
    """Render the centered golden ring + Spire tower + crimson/gold flame emblem (2x supersampled)."""
    ss = 2
    pad = int(diameter * 0.35)
    canvas_size = (diameter + pad * 2) * ss
    cx = canvas_size / 2.0
    cy = canvas_size / 2.0
    r = (diameter * ss) / 2.0

    # Soft golden halo behind ring
    glow = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse(
        [cx - r * 1.06, cy - r * 1.06, cx + r * 1.06, cy + r * 1.06],
        outline=(229, 184, 105, 85),
        width=max(4, int(r * 0.14)),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(radius=max(6, int(r * 0.24))))

    layer = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    # Subtle inner disc fill
    draw.ellipse(
        [cx - r, cy - r, cx + r, cy + r],
        fill=(18, 22, 33, 210),
        outline=(229, 184, 105, 165),
        width=max(2, int(round(r * 0.055))),
    )

    # Coordinate helper mapping SVG 64x64 viewBox inside the crest
    icon_box = r * 1.24
    ox = cx - icon_box / 2.0
    oy = cy - icon_box / 2.0
    scale = icon_box / 64.0

    def pt(x: float, y: float) -> tuple[float, float]:
        return (ox + x * scale, oy + y * scale)

    # Outer crimson flame
    outer_flame = [
        pt(32, 5),
        pt(34.5, 12.5),
        pt(37.5, 16),
        pt(36, 20),
        pt(39.5, 19.5),
        pt(40, 24.5),
        pt(37.5, 28.5),
        pt(32, 31),
        pt(26.5, 28.5),
        pt(24, 24.5),
        pt(24.5, 19.5),
        pt(28, 20),
        pt(26.5, 16),
        pt(29.5, 12.5),
    ]
    draw.polygon(outer_flame, fill=(229, 57, 75, 255))

    # Inner golden flame
    inner_flame = [
        pt(32, 11),
        pt(34, 17.5),
        pt(34.5, 23.5),
        pt(33.2, 28.2),
        pt(32, 29.5),
        pt(30.8, 28.2),
        pt(29.5, 23.5),
        pt(30, 17.5),
    ]
    draw.polygon(inner_flame, fill=(255, 217, 122, 255))

    # Spire silhouette with golden stroke
    spire_pts = [
        pt(32, 18),
        pt(36, 30),
        pt(40, 42),
        pt(48, 58),
        pt(16, 58),
        pt(24, 42),
        pt(28, 30),
    ]
    draw.polygon(spire_pts, fill=(30, 34, 45, 255))
    stroke_w = max(2, int(round(2.0 * scale)))
    draw.line([*spire_pts, spire_pts[0]], fill=(229, 184, 105, 255), width=stroke_w, joint="curve")

    # Golden lightning fissure
    bolt_pts = [
        pt(30.5, 31),
        pt(32.5, 31),
        pt(30.5, 42),
        pt(36, 40),
        pt(28, 53),
        pt(26, 53),
        pt(32, 42),
        pt(28.5, 43.5),
    ]
    draw.polygon(bolt_pts, fill=(243, 201, 105, 255))

    combined = Image.alpha_composite(glow, layer)
    final_size = diameter + pad * 2
    return combined.resize((final_size, final_size), Image.Resampling.LANCZOS)


def generate_splash_screens() -> list[tuple[str, int, int, int]]:
    SPLASH_DIR.mkdir(parents=True, exist_ok=True)
    results: list[tuple[str, int, int, int]] = []
    total_bytes = 0

    for width, height, _dw, _dh, dpr, _label in IPHONE_SPLASH_SPECS:
        bg = _render_radial_bg(width, height).convert("RGBA")

        # Match #boot-splash crest (~58 CSS px -> 58 * dpr physical px, slightly scaled for presence)
        crest_diameter = int(round(72 * dpr))
        crest = _render_spire_crest(crest_diameter)
        crest_x = (width - crest.width) // 2
        crest_y = int(round(height * 0.44)) - crest.height // 2
        bg.alpha_composite(crest, (crest_x, crest_y))

        # Subtle horizontal golden ornament bar under crest
        orn_draw = ImageDraw.Draw(bg)
        bar_y = crest_y + crest.height + int(round(8 * dpr))
        bar_half = int(round(68 * dpr))
        cx = width // 2
        orn_draw.line(
            [(cx - bar_half, bar_y), (cx - int(8 * dpr), bar_y)],
            fill=(229, 184, 105, 130),
            width=max(1, dpr),
        )
        orn_draw.line(
            [(cx + int(8 * dpr), bar_y), (cx + bar_half, bar_y)],
            fill=(229, 184, 105, 130),
            width=max(1, dpr),
        )
        diamond = int(round(4 * dpr))
        orn_draw.polygon(
            [
                (cx, bar_y - diamond),
                (cx + diamond, bar_y),
                (cx, bar_y + diamond),
                (cx - diamond, bar_y),
            ],
            fill=(229, 184, 105, 220),
        )

        out_name = f"splash-{width}x{height}.png"
        out_path = SPLASH_DIR / out_name
        size_bytes = _quantize_and_save(
            bg.convert("RGB"),
            out_path,
            max_bytes=SPLASH_SINGLE_BUDGET,
            preserve_alpha=False,
            color_steps=(28, 24, 20, 16),
            dither=Image.Dither.NONE,
        )
        total_bytes += size_bytes
        results.append((out_name, width, height, size_bytes))

    if total_bytes > SPLASH_TOTAL_BUDGET:
        raise RuntimeError(
            f"Total splash size {total_bytes} bytes exceeded {SPLASH_TOTAL_BUDGET} bytes"
        )
    return results


def main() -> None:
    icon_stats = optimize_app_icons()
    print("=== App Icons ===")
    for name, (before, after) in icon_stats.items():
        before_kb = before / 1024
        after_kb = after / 1024
        print(f"  {name:14s}: {before_kb:6.1f} KB -> {after_kb:6.1f} KB")

    splash_stats = generate_splash_screens()
    total_splash = sum(item[3] for item in splash_stats)
    print("\n=== iOS Splash Screens ===")
    for name, w, h, sz in splash_stats:
        print(f"  {name:24s} ({w}x{h}): {sz / 1024:5.1f} KB")
    print(f"  TOTAL ({len(splash_stats)} files): {total_splash / 1024:.1f} KB")


if __name__ == "__main__":
    main()

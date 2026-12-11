#!/usr/bin/env python3
"""
Standard-tier Simple Classic WebP asset pipeline for Slay the Spire Lite.

Specs (locked in Phase 0):
- Battle/scene backgrounds (`bg`):   1280x720 RGB WebP (q=78, method=6), budget <= 60 KB
- Hero & enemy sprites (`sprite`):   512px height RGBA WebP (q=75, method=6), budget <= 55 KB
  with edge flood-fill pure-white removal, enclosed pure-white hole cleanup, and 2px white-matte decontamination.
- Card illustrations (`card`):       400x300 RGB WebP (q=78, method=6), budget <= 25 KB
- Card mobile thumbnails (`card_sm`): 240x180 RGB WebP (q=76, method=6), budget <= 12 KB
  (auto-derived when dst is under `assets/art/cards/` unless `--no-sm` is passed)
- Non-combat scene banners (`scene`): 960x540 RGB WebP (q=78, method=6), budget <= 45 KB
- Seamless repeating textures (`tile`): 512x512 RGB WebP (q=78, method=6), budget <= 25 KB
- Event storybook plates (`event`):  480x360 RGB WebP (q=78, method=6), budget <= 28 KB
- Potion icons (`potion`):           128x128 RGBA WebP (q=80, method=6), budget <= 8 KB
  with edge flood-fill pure-white removal, enclosed pure-white hole cleanup, 2px white-matte decontamination, and centered square padding.
- Relic icons (`relic`):             128x128 RGBA WebP (q=80, method=6), budget <= 8 KB
  sharing the potion centered square transparent pipeline with ink-bordered interior hole protection.

Usage:
  python3 scripts/process-art.py bg     input.jpg assets/art/bg/act1.webp
  python3 scripts/process-art.py sprite input.jpg assets/art/heroes/ironclad.webp
  python3 scripts/process-art.py card   input.jpg assets/art/cards/ironclad/bash.webp
  python3 scripts/process-art.py card   input.jpg out/bash.webp --sm-dst out_sm/bash.webp
  python3 scripts/process-art.py card   raw_dir/  assets/art/cards/necrobinder/ --strict
  python3 scripts/process-art.py card   raw_dir/  assets/art/cards/necrobinder/ --no-sm
  python3 scripts/process-art.py scene  input.jpg assets/art/scenes/campfire.webp
  python3 scripts/process-art.py tile   input.jpg assets/art/scenes/map_parchment.webp
  python3 scripts/process-art.py event  input.jpg assets/art/events/golden_idol.webp
  python3 scripts/process-art.py potion input.png assets/art/potions/fire_potion.webp
  python3 scripts/process-art.py relic  input.png assets/art/relics/burning_blood.webp
"""

import argparse
import os
import posixpath
import sys
from collections import deque
from PIL import Image, ImageEnhance


BUDGET_KB = {
    "bg": 60.0,
    "sprite": 55.0,
    "card": 25.0,
    "card_sm": 12.0,
    "scene": 45.0,
    "tile": 25.0,
    "event": 28.0,
    "potion": 8.0,
    "relic": 8.0,
}

SUPPORTED_IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".webp")


def derive_card_sm_path(dst_path: str) -> str | None:
    """
    Derives the matching `assets/art/cards_sm/...` thumbnail output path from a
    `assets/art/cards/...` destination path. Returns None if dst_path is not under
    `assets/art/cards/`.
    """
    norm = posixpath.normpath(dst_path.replace("\\", "/"))
    if "/assets/art/cards/" in norm:
        return norm.replace("/assets/art/cards/", "/assets/art/cards_sm/", 1)
    if norm.startswith("assets/art/cards/"):
        return "assets/art/cards_sm/" + norm[len("assets/art/cards/"):]
    return None


def brighten_sprite_rgba(
    im: Image.Image,
    gamma: float = 0.78,
    brightness: float = 1.06,
    color: float = 1.12,
    ink_protect_threshold: int = 34,
) -> Image.Image:
    """
    Lifts mid-dark tones (armor, cloaks, leather) via a gamma curve while keeping
    dark ink outlines crisp and avoiding highlight clipping. Preserves Alpha verbatim.
    """
    rgb = im.convert("RGB")
    w, h = rgb.size
    px = rgb.load()

    # Precompute 0..255 gamma LUT
    lut = [min(255, max(0, int(round(((i / 255.0) ** gamma) * 255.0)))) for i in range(256)]

    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            if lum <= ink_protect_threshold:
                continue
            # Smoothly blend from 0% lift at ink threshold to 100% lift above lum=68
            blend = min(1.0, (lum - ink_protect_threshold) / 34.0)
            nr = int(round(r + (lut[r] - r) * blend))
            ng = int(round(g + (lut[g] - g) * blend))
            nb = int(round(b + (lut[b] - b) * blend))
            px[x, y] = (nr, ng, nb)

    rgb = ImageEnhance.Brightness(rgb).enhance(brightness)
    rgb = ImageEnhance.Color(rgb).enhance(color)
    out = rgb.convert("RGBA")
    out.putalpha(im.getchannel("A"))
    return out


def remove_white_bg(
    img_path: str,
    target_height: int = 512,
    remove_interior_holes: bool = True,
    require_ink_border: bool = False,
) -> Image.Image:
    im = Image.open(img_path).convert("RGBA")
    w, h = im.size
    px = im.load()

    def is_bg_pixel(r: int, g: int, b: int) -> bool:
        mx = max(r, g, b)
        mn = min(r, g, b)
        return mn >= 228 and (mx - mn) <= 18

    visited = [[False] * w for _ in range(h)]
    bg = [[False] * w for _ in range(h)]
    q = deque()

    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_bg_pixel(r, g, b):
                visited[y][x] = True
                bg[y][x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not visited[y][x]:
                r, g, b, _ = px[x, y]
                if is_bg_pixel(r, g, b):
                    visited[y][x] = True
                    bg[y][x] = True
                    q.append((x, y))

    while q:
        x, y = q.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                r, g, b, _ = px[nx, ny]
                if is_bg_pixel(r, g, b):
                    visited[ny][nx] = True
                    bg[ny][nx] = True
                    q.append((nx, ny))

    if remove_interior_holes:
        hole_vis = [[False] * w for _ in range(h)]
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                if bg[y][x] or hole_vis[y][x]:
                    continue
                r, g, b, _ = px[x, y]
                if min(r, g, b) >= 242 and (max(r, g, b) - min(r, g, b)) <= 10:
                    comp = []
                    hq = deque([(x, y)])
                    hole_vis[y][x] = True
                    while hq:
                        cx, cy = hq.popleft()
                        comp.append((cx, cy))
                        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                            if 0 <= nx < w and 0 <= ny < h and not bg[ny][nx] and not hole_vis[ny][nx]:
                                rr, gg, bb, _ = px[nx, ny]
                                if min(rr, gg, bb) >= 232 and (max(rr, gg, bb) - min(rr, gg, bb)) <= 16:
                                    hole_vis[ny][nx] = True
                                    hq.append((nx, ny))
                    if len(comp) >= 15:
                        is_true_hole = True
                        if require_ink_border:
                            comp_set = set(comp)
                            pure_white_cnt = sum(
                                1
                                for cx, cy in comp
                                if min(px[cx, cy][:3]) >= 250
                                and (max(px[cx, cy][:3]) - min(px[cx, cy][:3])) <= 4
                            )
                            if pure_white_cnt / len(comp) < 0.50:
                                is_true_hole = False
                            else:
                                dark_cnt = 0
                                total_bpts = 0
                                for cx, cy in comp:
                                    for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                                        nx, ny = cx + dx, cy + dy
                                        if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in comp_set and not bg[ny][nx]:
                                            total_bpts += 1
                                            min_lum = 255.0
                                            for step in range(1, 6):
                                                sx, sy = cx + dx * step, cy + dy * step
                                                if 0 <= sx < w and 0 <= sy < h:
                                                    rr, gg, bb, _ = px[sx, sy]
                                                    lum = 0.299 * rr + 0.587 * gg + 0.114 * bb
                                                    if lum < min_lum:
                                                        min_lum = lum
                                            if min_lum < 110.0:
                                                dark_cnt += 1
                                if total_bpts == 0 or (dark_cnt / total_bpts) < 0.85:
                                    is_true_hole = False
                        if is_true_hole:
                            for cx, cy in comp:
                                bg[cy][cx] = True

    alpha = [[0 if bg[y][x] else 255 for x in range(w)] for y in range(h)]

    for step in range(2):
        updates = []
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                if alpha[y][x] == 255:
                    touches_bg = (
                        alpha[y - 1][x] < 128
                        or alpha[y + 1][x] < 128
                        or alpha[y][x - 1] < 128
                        or alpha[y][x + 1] < 128
                    )
                    if touches_bg:
                        r, g, b, _ = px[x, y]
                        lum = 0.299 * r + 0.587 * g + 0.114 * b
                        sat = max(r, g, b) - min(r, g, b)
                        if lum > 175 and sat < 30:
                            a = max(0, min(255, int((245 - lum) / (245 - 140) * 255)))
                            updates.append((x, y, a))
                        elif lum > 110 and sat < 35 and step == 0:
                            a = max(120, min(255, int((255 - lum) / (255 - 80) * 255)))
                            updates.append((x, y, a))
        for x, y, a in updates:
            alpha[y][x] = a

    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    opx = out.load()
    for y in range(h):
        for x in range(w):
            a = alpha[y][x]
            if a == 0:
                opx[x, y] = (0, 0, 0, 0)
            elif a == 255:
                r, g, b, _ = px[x, y]
                opx[x, y] = (r, g, b, 255)
            else:
                r, g, b, _ = px[x, y]
                af = a / 255.0
                nr = int(max(0, min(255, (r - 255.0 * (1.0 - af)) / max(af, 0.15))))
                ng = int(max(0, min(255, (g - 255.0 * (1.0 - af)) / max(af, 0.15))))
                nb = int(max(0, min(255, (b - 255.0 * (1.0 - af)) / max(af, 0.15))))
                opx[x, y] = (nr, ng, nb, a)

    bbox = out.getbbox()
    if bbox:
        pad = 6
        out = out.crop((max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(w, bbox[2] + pad), min(h, bbox[3] + pad)))

    cw, ch = out.size
    scale = target_height / float(max(cw, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    return out.resize((nw, nh), Image.Resampling.LANCZOS)


def save_webp_within_budget(
    im: Image.Image,
    dst_path: str,
    initial_quality: int,
    budget_kb: float,
    min_quality: int = 62,
    allow_downscale: bool = False,
) -> tuple[int, tuple[int, int]]:
    scales = (1.0, 0.90, 0.82, 0.74, 0.66) if allow_downscale else (1.0,)
    best_q = initial_quality
    best_size = im.size
    for scale in scales:
        work = (
            im
            if scale == 1.0
            else im.resize(
                (max(1, int(round(im.width * scale))), max(1, int(round(im.height * scale)))),
                Image.Resampling.LANCZOS,
            )
        )
        q = initial_quality if scale == 1.0 else min(initial_quality, 72)
        while True:
            work.save(dst_path, "WEBP", quality=q, method=6)
            size_kb = os.path.getsize(dst_path) / 1024.0
            best_q = q
            best_size = work.size
            if size_kb <= budget_kb:
                return best_q, best_size
            if q <= min_quality:
                break
            q = max(min_quality, q - 3)
    return best_q, best_size


def process_asset(
    kind: str,
    src_path: str,
    dst_path: str,
    flip_x: bool = False,
    generate_sm: bool = True,
    sm_dst_path: str | None = None,
) -> bool:
    os.makedirs(os.path.dirname(os.path.abspath(dst_path)), exist_ok=True)
    budget = BUDGET_KB[kind]
    raw_card: Image.Image | None = None
    if kind == "bg":
        im = Image.open(src_path).convert("RGB").resize((1280, 720), Image.Resampling.LANCZOS)
        if flip_x:
            im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        used_q, used_dim = save_webp_within_budget(im, dst_path, initial_quality=78, budget_kb=budget, min_quality=58)
    elif kind == "sprite":
        cut = remove_white_bg(src_path, target_height=512, remove_interior_holes=True)
        if flip_x:
            cut = cut.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        cut = brighten_sprite_rgba(cut)
        used_q, used_dim = save_webp_within_budget(
            cut, dst_path, initial_quality=75, budget_kb=budget, min_quality=64, allow_downscale=True
        )
    elif kind == "card":
        raw_card = Image.open(src_path).convert("RGB")
        if flip_x:
            raw_card = raw_card.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        im = raw_card.resize((400, 300), Image.Resampling.LANCZOS)
        used_q, used_dim = save_webp_within_budget(
            im, dst_path, initial_quality=78, budget_kb=budget, min_quality=36, allow_downscale=True
        )
    elif kind == "scene":
        im = Image.open(src_path).convert("RGB").resize((960, 540), Image.Resampling.LANCZOS)
        if flip_x:
            im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        used_q, used_dim = save_webp_within_budget(im, dst_path, initial_quality=78, budget_kb=budget, min_quality=42, allow_downscale=True)
    elif kind == "tile":
        im = Image.open(src_path).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
        if flip_x:
            im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        used_q, used_dim = save_webp_within_budget(im, dst_path, initial_quality=78, budget_kb=budget, min_quality=40, allow_downscale=False)
    elif kind == "event":
        im = Image.open(src_path).convert("RGB").resize((480, 360), Image.Resampling.LANCZOS)
        if flip_x:
            im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        used_q, used_dim = save_webp_within_budget(im, dst_path, initial_quality=78, budget_kb=budget, min_quality=38, allow_downscale=True)
    elif kind in ("potion", "relic"):
        cut = remove_white_bg(
            src_path, target_height=116, remove_interior_holes=True, require_ink_border=True
        )
        if flip_x:
            cut = cut.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        canvas = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        ox = (128 - cut.width) // 2
        oy = (128 - cut.height) // 2
        canvas.paste(cut, (ox, oy), cut)
        used_q, used_dim = save_webp_within_budget(
            canvas, dst_path, initial_quality=80, budget_kb=budget, min_quality=50, allow_downscale=False
        )
    else:
        raise ValueError(f"Unknown asset kind: {kind}")

    size_kb = os.path.getsize(dst_path) / 1024.0
    within_budget = size_kb <= budget
    status = "OK" if within_budget else f"WARN (> {budget:.0f} KB budget)"
    print(f"[{kind}] {dst_path}: {size_kb:.1f} KB ({used_dim[0]}x{used_dim[1]}, q={used_q}) — {status}")

    if kind == "card" and generate_sm:
        target_sm = sm_dst_path or derive_card_sm_path(dst_path)
        if target_sm:
            os.makedirs(os.path.dirname(os.path.abspath(target_sm)), exist_ok=True)
            sm_budget = BUDGET_KB["card_sm"]
            sm_im = raw_card.resize((240, 180), Image.Resampling.LANCZOS)
            sm_q, sm_dim = save_webp_within_budget(
                sm_im, target_sm, initial_quality=76, budget_kb=sm_budget, min_quality=36, allow_downscale=True
            )
            sm_size_kb = os.path.getsize(target_sm) / 1024.0
            sm_ok = sm_size_kb <= sm_budget
            sm_status = "OK" if sm_ok else f"WARN (> {sm_budget:.0f} KB budget)"
            print(f"[card_sm] {target_sm}: {sm_size_kb:.1f} KB ({sm_dim[0]}x{sm_dim[1]}, q={sm_q}) — {sm_status}")
            within_budget = within_budget and sm_ok

    return within_budget


def main() -> int:
    parser = argparse.ArgumentParser(description="Process art into standard-tier Simple Classic WebP.")
    parser.add_argument("kind", choices=["bg", "sprite", "card", "scene", "tile", "event", "potion", "relic"])
    parser.add_argument("src", help="Input raw image path or source directory for batch mode")
    parser.add_argument("dst", help="Output .webp path or destination directory for batch mode")
    parser.add_argument("--flip-x", action="store_true", help="Mirror image horizontally")
    parser.add_argument("--no-sm", action="store_true", help="Skip cards_sm mobile thumbnail derivation for cards")
    parser.add_argument("--sm-dst", default=None, help="Explicit card_sm output path in single-file mode")
    parser.add_argument("--strict", action="store_true", help="Exit with non-zero code if any output exceeds budget")
    args = parser.parse_args()

    if os.path.isdir(args.src):
        entries = []
        for name in sorted(os.listdir(args.src)):
            if name.startswith("."):
                continue
            full_src = os.path.join(args.src, name)
            if not os.path.isfile(full_src):
                continue
            _, ext = os.path.splitext(name)
            if ext.lower() in SUPPORTED_IMAGE_EXTS:
                entries.append((name, full_src))

        if not entries:
            print(f"[batch] no supported image files found in {args.src}", file=sys.stderr)
            return 1

        within_count = 0
        warn_count = 0
        for name, full_src in entries:
            stem = os.path.splitext(name)[0]
            out_path = os.path.join(args.dst, f"{stem}.webp")
            ok = process_asset(
                args.kind,
                full_src,
                out_path,
                flip_x=args.flip_x,
                generate_sm=not args.no_sm,
            )
            if ok:
                within_count += 1
            else:
                warn_count += 1

        print(f"[batch] processed {len(entries)} files ({within_count} within budget, {warn_count} warnings)")
        if args.strict and warn_count > 0:
            return 1
        return 0

    ok = process_asset(
        args.kind,
        args.src,
        args.dst,
        flip_x=args.flip_x,
        generate_sm=not args.no_sm,
        sm_dst_path=args.sm_dst,
    )
    if args.strict and not ok:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

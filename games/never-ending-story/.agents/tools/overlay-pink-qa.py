#!/usr/bin/env python3
"""Composite NES overlays on dark pink (#8B1E4F) and the room backdrop.

Writes a contact sheet and reports halo / edge metrics:
  - surround pixels brighter than the wall (fringe/shadow only)
  - max alpha on the transparent rim (hard alpha steps)
  - connected component counts
Never reads or prints environment secrets.
"""
from __future__ import annotations

import argparse
import os
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

PINK = (0x8B, 0x1E, 0x4F)
# Same luma weights as the v0.6.30 calendar rebuild.
LW = np.array([0.299, 0.587, 0.114], np.float32)
def default_backdrop() -> Path:
    rel = Path("games/never-ending-story/public/img/player-room-wide.jpg")
    game_rel = Path("public/img/player-room-wide.jpg")
    candidates = []
    env = os.environ.get("NES_REPO")
    if env:
        candidates.append(Path(env) / rel)
    here = Path(__file__).resolve()
    # tools live at games/never-ending-story/.agents/tools
    candidates.append(here.parent.parent.parent / game_rel)
    for parent in here.parents:
        candidates.append(parent / rel)
    candidates.append(Path("/workspace/kgh") / rel)  # legacy box default
    for c in candidates:
        if c.is_file():
            return c
    return candidates[0]


DEFAULT_BACKDROP = default_backdrop()


def font(size: int):
    for p in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ):
        if Path(p).is_file():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def load_rgba(path: Path) -> np.ndarray:
    im = Image.open(path).convert("RGBA")
    return np.asarray(im).astype(np.uint8)


def luma(rgb: np.ndarray) -> np.ndarray:
    return rgb.astype(np.float32) @ LW


def components(alpha: np.ndarray, min_alpha: int) -> int:
    h, w = alpha.shape
    seen = np.zeros((h, w), dtype=np.uint8)
    mask = alpha > min_alpha
    n = 0
    # iterative flood fill over a flat list; fine for 720x1280
    for y, x in zip(*np.where(mask)):
        if seen[y, x]:
            continue
        n += 1
        stack = [(int(y), int(x))]
        seen[y, x] = 1
        while stack:
            cy, cx = stack.pop()
            y0, y1 = max(0, cy - 1), min(h, cy + 2)
            x0, x1 = max(0, cx - 1), min(w, cx + 2)
            region = mask[y0:y1, x0:x1] & (seen[y0:y1, x0:x1] == 0)
            ys, xs = np.where(region)
            for dy, dx in zip(ys, xs):
                seen[y0 + dy, x0 + dx] = 1
                stack.append((y0 + int(dy), x0 + int(dx)))
    return n



def _rim_mask(alpha: np.ndarray) -> np.ndarray:
    trans = alpha == 0
    neigh = np.zeros_like(alpha, dtype=bool)
    neigh[1:, :] |= trans[:-1, :]
    neigh[:-1, :] |= trans[1:, :]
    neigh[:, 1:] |= trans[:, :-1]
    neigh[:, :-1] |= trans[:, 1:]
    return (alpha > 0) & neigh


def rim_alpha(alpha: np.ndarray) -> int:
    """Max alpha of a pixel that touches a fully transparent neighbour."""
    if alpha.size == 0:
        return 0
    border = _rim_mask(alpha)
    return int(alpha[border].max()) if border.any() else 0


def edge_wobble(alpha: np.ndarray, box: dict, side: str) -> float:
    """Second-difference wobble of a straight side, same idea as calendarAssets."""
    cov = np.clip((alpha.astype(np.float32) - 80) / 175, 0, 1)
    x0, x1, y0, y1 = box["x0"], box["x1"], box["y0"], box["y1"]
    e = []
    if side == "bottom":
        for x in range(x0 + 7, max(x0 + 8, x1 - 8)):
            e.append(float(cov[max(0, y1 - 12) : y1 + 8, x].sum()) if 0 <= x < cov.shape[1] else 0.0)
    elif side == "top":
        for x in range(x0 + 7, max(x0 + 8, x1 - 8)):
            e.append(float(cov[max(0, y0 - 4) : y0 + 12, x].sum()) if 0 <= x < cov.shape[1] else 0.0)
    elif side == "left":
        for y in range(y0 + 6, max(y0 + 7, y1 - 6)):
            e.append(float(cov[y, max(0, x0 - 4) : x0 + 11].sum()) if 0 <= y < cov.shape[0] else 0.0)
    else:
        for y in range(y0 + 6, max(y0 + 7, y1 - 6)):
            e.append(float(cov[y, max(0, x1 - 9) : x1 + 6].sum()) if 0 <= y < cov.shape[0] else 0.0)
    worst = 0.0
    for i in range(1, len(e) - 1):
        worst = max(worst, abs(e[i - 1] - 2 * e[i] + e[i + 1]))
    return worst



def dilate(mask: np.ndarray, radius: int = 1) -> np.ndarray:
    m = mask.astype(bool)
    out = m.copy()
    h, w = m.shape
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            ys = slice(max(0, dy), h + min(0, dy))
            xs = slice(max(0, dx), w + min(0, dx))
            tys = slice(max(0, -dy), h + min(0, -dy))
            txs = slice(max(0, -dx), w + min(0, -dx))
            out[tys, txs] |= m[ys, xs]
    return out


def metrics(arr: np.ndarray, backdrop: np.ndarray | None) -> dict:
    a = arr[..., 3]
    rgb = arr[..., :3].astype(np.float32)
    body = a > 200
    # Soft contact shadow / leftover matte, excluding the body's 1 px anti-aliased rim.
    # This matches the v0.6.30 "no pixel around the object brighter than the wall" check.
    surround = (a > 2) & (a <= 80) & (~dilate(body, 1))
    fringe = (a > 2) & (a <= 200)
    ys, xs = np.where(a > 10)
    opaque_ys, opaque_xs = np.where(body)
    box = None
    opaque_box = None
    if ys.size:
        box = dict(x0=int(xs.min()), y0=int(ys.min()), x1=int(xs.max()), y1=int(ys.max()))
    if opaque_xs.size:
        opaque_box = dict(
            x0=int(opaque_xs.min()),
            y0=int(opaque_ys.min()),
            x1=int(opaque_xs.max()),
            y1=int(opaque_ys.max()),
        )
    brighter = None
    if backdrop is not None:
        H = min(arr.shape[0], backdrop.shape[0])
        W = min(arr.shape[1], backdrop.shape[1])
        a_f = a[:H, :W].astype(np.float32) / 255.0
        sur = surround[:H, :W]
        bg = backdrop[:H, :W, :3].astype(np.float32)
        ov = rgb[:H, :W]
        comp = bg * (1 - a_f[..., None]) + ov * a_f[..., None]
        if sur.any():
            brighter = int((luma(comp)[sur] > luma(bg)[sur] + 0.5).sum())
        else:
            brighter = 0
    # Wobble uses the dense body (ignore sparse nail/rope rows) so a hanging
    # calendar is scored on the page, not the peg.
    wobble = {}
    wobble_box = opaque_box
    if opaque_ys.size:
        row_counts = body.sum(axis=1)
        thresh = 0.6 * float(row_counts.max()) if row_counts.max() else 0
        dense_rows = np.where(row_counts >= thresh)[0]
        if dense_rows.size:
            y0, y1 = int(dense_rows[0]), int(dense_rows[-1])
            cols = np.where(body[y0:y1 + 1].any(axis=0))[0]
            if cols.size:
                wobble_box = dict(x0=int(cols[0]), y0=y0, x1=int(cols[-1]), y1=y1)
    if wobble_box:
        for side in ("left", "right", "top", "bottom"):
            wobble[side] = round(edge_wobble(a, wobble_box, side), 3)
    return {
        "width": int(arr.shape[1]),
        "height": int(arr.shape[0]),
        "bbox_alpha10": box,
        "bbox_body": opaque_box,
        "body_pixels": int(body.sum()),
        "fringe_pixels": int(fringe.sum()),
        "components_alpha0": components(a, 0),
        "components_body": components(a, 200),
        "max_rim_alpha": rim_alpha(a),
        "hard_rim_pixels": int(((a > 3) & _rim_mask(a)).sum()) if a.size else 0,
        "surround_pixels_brighter_than_wall": brighter,
        "edge_wobble": wobble,
    }


def composite_on(arr: np.ndarray, bg_rgb: tuple[int, int, int] | np.ndarray) -> Image.Image:
    h, w = arr.shape[:2]
    if isinstance(bg_rgb, tuple):
        bg = Image.new("RGBA", (w, h), bg_rgb + (255,))
    else:
        canvas = np.zeros((h, w, 4), dtype=np.uint8)
        bh, bw = bg_rgb.shape[:2]
        canvas[:bh, :bw, :3] = bg_rgb[:h, :w, :3] if bg_rgb.ndim == 3 else 0
        canvas[..., 3] = 255
        if bh < h or bw < w:
            # fill leftover with pink so size mismatches are obvious
            if bh < h:
                canvas[bh:, :, :3] = PINK
            if bw < w:
                canvas[:, bw:, :3] = PINK
        bg = Image.fromarray(canvas, "RGBA")
    ov = Image.fromarray(arr, "RGBA")
    return Image.alpha_composite(bg, ov)


def crops_for(box: dict | None, w: int, h: int) -> list[tuple[str, tuple[int, int, int, int], int]]:
    if not box:
        return [("full", (0, 0, w, h), 1)]
    x0, y0, x1, y1 = box["x0"], box["y0"], box["x1"], box["y1"]
    pad = 16
    full = (max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad + 1), min(h, y1 + pad + 1))
    tiles = [("object", full, 2)]
    # corners at 8x
    cw, ch = 48, 48
    corners = {
        "TL": (x0, y0),
        "TR": (x1 - cw + 1, y0),
        "BL": (x0, y1 - ch + 1),
        "BR": (x1 - cw + 1, y1 - ch + 1),
    }
    for name, (cx, cy) in corners.items():
        a0, b0 = max(0, cx - 8), max(0, cy - 8)
        tiles.append((name, (a0, b0, min(w, a0 + cw), min(h, b0 + ch)), 8))
    return tiles


def contact_sheet(rows: list[list[Image.Image]], caption: str, path: Path) -> Path:
    f = font(13)
    labeled = []
    for row in rows:
        labeled.append(row)
    width = max(sum(t.width + 8 for t in row) for row in labeled) + 8
    height = sum(max(t.height for t in row) + 8 for row in labeled) + 8 + 28
    sheet = Image.new("RGB", (width, height), (40, 40, 40))
    draw = ImageDraw.Draw(sheet)
    y = 8
    for row in labeled:
        x = 8
        for t in row:
            sheet.paste(t, (x, y))
            x += t.width + 8
        y += max(t.height for t in row) + 8
    draw.text((8, height - 22), caption, fill=(220, 220, 220), font=f)
    path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(path)
    return path


def label_tile(im: Image.Image, text: str) -> Image.Image:
    f = font(13)
    out = Image.new("RGB", (im.width, im.height + 18), (20, 20, 20))
    out.paste(im.convert("RGB"), (0, 18))
    ImageDraw.Draw(out).text((4, 2), text, fill="white", font=f)
    return out


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("pngs", nargs="+", help="overlay PNG paths (typically 720×1280 RGBA)")
    p.add_argument("--backdrop", default=str(DEFAULT_BACKDROP))
    p.add_argument("--pink", default="#8B1E4F")
    p.add_argument("--out", default=".", help="output directory")
    p.add_argument("--name", default="overlay-pink-qa", help="contact sheet / metrics stem")
    return p.parse_args()


def parse_hex(s: str) -> tuple[int, int, int]:
    s = s.lstrip("#")
    if len(s) != 6:
        raise SystemExit(f"error: expected #RRGGBB, got {s}")
    return int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)


def main() -> int:
    args = parse_args()
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    pink = parse_hex(args.pink)
    backdrop_path = Path(args.backdrop)
    backdrop = None
    if backdrop_path.is_file():
        backdrop = np.asarray(Image.open(backdrop_path).convert("RGB"))
    else:
        print(f"warning: no backdrop at {backdrop_path}; room composite skipped", file=sys.stderr)

    report = []
    pink_rows: list[list[Image.Image]] = []
    room_rows: list[list[Image.Image]] = []
    for png in args.pngs:
        path = Path(png)
        arr = load_rgba(path)
        m = metrics(arr, backdrop)
        m["file"] = str(path)
        m["name"] = path.name
        report.append(m)
        box = m["bbox_alpha10"] or dict(x0=0, y0=0, x1=arr.shape[1] - 1, y1=arr.shape[0] - 1)
        pink_im = composite_on(arr, pink)
        tiles = []
        for lab, crop, z in crops_for(box, arr.shape[1], arr.shape[0]):
            t = pink_im.crop(crop).resize(
                ((crop[2] - crop[0]) * z, (crop[3] - crop[1]) * z), Image.NEAREST
            )
            tiles.append(label_tile(t, f"{path.stem} pink {lab} x{z}"))
        pink_rows.append(tiles)
        if backdrop is not None:
            room_im = composite_on(arr, backdrop)
            rtiles = []
            for lab, crop, z in crops_for(box, arr.shape[1], arr.shape[0]):
                t = room_im.crop(crop).resize(
                    ((crop[2] - crop[0]) * z, (crop[3] - crop[1]) * z), Image.NEAREST
                )
                rtiles.append(label_tile(t, f"{path.stem} room {lab} x{z}"))
            room_rows.append(rtiles)
        rim = m["max_rim_alpha"]
        bright = m["surround_pixels_brighter_than_wall"]
        print(
            f"{path.name}: rim_alpha={rim} hard_rim={m['hard_rim_pixels']} brighter_than_wall={bright} "
            f"components={m['components_alpha0']}/{m['components_body']} "
            f"body={m['bbox_body']} wobble={m['edge_wobble']}"
        )

    sheet = contact_sheet(
        pink_rows,
        "Dark pink #8B1E4F. Object at 2×, corners at 8×. Check halos and ragged edges.",
        out_dir / f"{args.name}-pink.png",
    )
    paths = [str(sheet)]
    if room_rows:
        rsheet = contact_sheet(
            room_rows,
            "Composited on the room backdrop. Same crops as the pink sheet.",
            out_dir / f"{args.name}-room.png",
        )
        paths.append(str(rsheet))
    metrics_path = out_dir / f"{args.name}-metrics.json"
    metrics_path.write_text(json.dumps({"overlays": report, "sheets": paths}, indent=2) + "\n")
    print(f"wrote {sheet}")
    for p in paths[1:]:
        print(f"wrote {p}")
    print(f"wrote {metrics_path}")
    # Non-zero rim or halo is a report, not a hard fail — the caller decides.
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

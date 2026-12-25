"""Shared by the pack scripts: cuts every cell of a baked sheet to its visible part, packs
the parts tightly into one picture and stores it as AVIF. shared/sheet.js reads the result.

Two thirds to one half of a cell is empty. Left in, the browser decodes it, keeps it in
memory and draws it with every sprite.

A packed sheet is { "src": data URI, "cells": [x, y, w, h, ox, oy, ...] }: six numbers per
cell (frame * dirs + dir): where the part lies in the picture, its size, and where it sat in
the cell. All in stored pixels.
"""
import base64, io
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image

GRID = 8   # parts start and end on whole coding blocks, so neighbours do not smear into each other


def solid(alpha, limit):
    """(x0, y0, x1, y1) of what is there, widened to the grid; None for an empty cell"""
    ys, xs = np.where(alpha > limit)
    if not len(xs):
        return None
    h, w = alpha.shape
    return (int(xs.min()) // GRID * GRID, int(ys.min()) // GRID * GRID,
            min(w, -(-(int(xs.max()) + 1) // GRID) * GRID), min(h, -(-(int(ys.max()) + 1) // GRID) * GRID))


def layout(boxes):
    """Shelves, tallest first. Returns [(x, y)], width, height"""
    area = sum((w + GRID) * (h + GRID) for w, h in boxes)
    width = max(max(w for w, _ in boxes) + GRID, min(4096, int(area ** .5 * 1.25)))
    width = -(-width // GRID) * GRID
    at, x, y, row = [None] * len(boxes), 0, 0, 0
    for i in sorted(range(len(boxes)), key=lambda i: (-boxes[i][1], -boxes[i][0])):
        w, h = boxes[i]
        if x + w > width:
            x, y, row = 0, y + row + GRID, 0
        at[i] = (x, y)
        x += w + GRID
        row = max(row, h)
    return at, max(p[0] + b[0] for p, b in zip(at, boxes)), y + row


def spread(rgba):
    """Colour under transparent pixels: carried over from the nearest visible ones. Black there
    costs bytes and darkens the rim of the figure."""
    a = rgba[..., 3:].astype(np.float32) / 255
    levels = [(rgba[..., :3] * a, a)]
    while min(levels[-1][1].shape[:2]) > 1:
        c, w = levels[-1]
        h2, w2 = (c.shape[0] + 1) // 2, (c.shape[1] + 1) // 2
        pad = ((0, h2 * 2 - c.shape[0]), (0, w2 * 2 - c.shape[1]), (0, 0))
        half = [np.pad(v, pad).reshape(h2, 2, w2, 2, -1).sum((1, 3)) for v in (c, w)]
        levels.append(tuple(half))
    c, w = levels[-1]
    fill = c / np.maximum(w, 1e-6)
    for c, w in reversed(levels[:-1]):
        up = fill.repeat(2, 0).repeat(2, 1)[:c.shape[0], :c.shape[1]]
        k = np.minimum(1, w * 8)
        fill = (c / np.maximum(w, 1e-6)) * k + up * (1 - k)
    out = rgba.copy()
    out[..., :3] = np.where(a > .02, rgba[..., :3], np.clip(fill + .5, 0, 255).astype(np.uint8))
    return out


def avif(im, quality, gray=False):
    buf = io.BytesIO()
    im.save(buf, 'AVIF', quality=quality, speed=3, subsampling='4:0:0' if gray else '4:4:4')
    return 'data:image/avif;base64,' + base64.b64encode(buf.getvalue()).decode(), len(buf.getvalue())


def pack(png, cw, ch, dirs, frames, quality, mask=None, gray=False, shared=False):
    """png, mask: paths. frames: which rows to keep. gray: only the alpha matters (shadows).
    shared: all cells get the same cut (buildings: their stages dissolve into one another).
    Returns ({src, cells[, mask]}, bytes)"""
    sheet = np.asarray(Image.open(png).convert('RGBA'))
    paint = np.asarray(Image.open(mask).convert('RGBA'))[..., 3] if mask else None
    if paint is not None and paint.max() <= 8:
        paint = None                                   # nothing in the team's colour
    limit = 6 if gray else 1
    src = [(d * cw, f * ch) for f in frames for d in range(dirs)]
    cuts = [solid(sheet[y:y + ch, x:x + cw, 3], limit) or (0, 0, GRID, GRID) for x, y in src]
    if shared:
        cuts = [(min(c[0] for c in cuts), min(c[1] for c in cuts), max(c[2] for c in cuts), max(c[3] for c in cuts))] * len(cuts)
    at, W, H = layout([(c[2] - c[0], c[3] - c[1]) for c in cuts])
    out, tint, cells = np.zeros((H, W, 4), np.uint8), np.zeros((H, W), np.uint8), []
    for (sx, sy), (x0, y0, x1, y1), (x, y) in zip(src, cuts, at):
        w, h = x1 - x0, y1 - y0
        cell = sheet[sy + y0:sy + y1, sx + x0:sx + x1]
        out[y:y + h, x:x + w] = cell if gray else spread(cell)
        if paint is not None:
            tint[y:y + h, x:x + w] = paint[sy + y0:sy + y1, sx + x0:sx + x1]
        cells += [x, y, w, h, x0, y0]
    e, n = {'cells': cells}, 0
    e['src'], n = avif(Image.fromarray(out[..., 3]) if gray else Image.fromarray(out), quality, gray)
    if paint is not None:
        e['mask'], m = avif(Image.fromarray(tint), quality, True)
        n += m
    return e, n


def _job(job):
    args, options = job
    return pack(*args, **options)


def pack_all(jobs):
    """jobs: [(args, options)] for pack(), one sheet per process. Results in the same order."""
    with ProcessPoolExecutor() as pool:
        return list(pool.map(_job, jobs))

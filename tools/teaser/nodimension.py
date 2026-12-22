#!/usr/bin/env python3
"""Teaser picture for NoDimension: a 3D room with three directions of gravity.
Renders boxes with numpy (perspective, one shadowed sun, a few lamps) and writes
assets/collection/nodimension.webp and nodimension-s.webp.
    python3 tools/teaser/nodimension.py
"""
import pathlib
import numpy as np
from PIL import Image, ImageFilter

OUT = pathlib.Path(__file__).resolve().parents[2] / 'assets' / 'collection'
W, H = 2400, 1350
EYE = np.array([30.0, 36.0, 13.0])            # the player's camera, inside the room
AIM = np.array([6.5, 9.5, -0.6])
FOV = 54                                      # degrees across the picture
SHIFT = (.07, .02)                             # keeps the left third quiet for the title
AHEAD = (AIM - EYE) / np.linalg.norm(AIM - EYE)
R = np.cross(AHEAD, [0, 0, 1]); R /= np.linalg.norm(R)
U = np.cross(R, AHEAD)
SUN = np.array([.78, .34, .56]); SUN /= np.linalg.norm(SUN)
X, Y, Z = np.eye(3)

STONE, WALL, STEP, BRASS, CLOTH, SKIN, GLOW, DARK = range(8)
ALBEDO = np.array([[.50, .34, .24], [.30, .18, .13], [.66, .48, .32], [.72, .46, .18],
                   [.55, .10, .05], [.80, .58, .42], [1.0, .62, .18], [.07, .045, .04]])
boxes = []                                    # (lo, hi, material)


def box(a, b, mat=STONE):
    a, b = np.asarray(a, float), np.asarray(b, float)
    boxes.append((np.minimum(a, b), np.maximum(a, b), mat))


def local(o, f, u, s, a, b, mat):
    """A box in a frame of its own: forward f, up u, side s."""
    box(o + f * a[0] + u * a[1] + s * a[2], o + f * b[0] + u * b[1] + s * b[2], mat)


def stair(o, f, u, s, n, width=2.4, run=.62, rise=.46, mat=STEP, lit=False):
    o = np.asarray(o, float)
    for i in range(n):
        local(o, f, u, s, (i * run, i * rise - .34, 0), ((i + 1) * run, (i + 1) * rise, width), mat)
        local(o, f, u, s, (i * run - .05, (i + 1) * rise - .07, -.06), (i * run + .1, (i + 1) * rise + .03, width + .06),
              GLOW if lit else BRASS)
    return o + f * n * run + u * n * rise


def slab(o, f, u, s, length, width, mat=STONE):
    o = np.asarray(o, float)
    local(o, f, u, s, (0, -.55, 0), (length, 0, width), mat)
    local(o, f, u, s, (-.1, -.14, -.1), (length + .1, .02, .06), BRASS)
    local(o, f, u, s, (-.1, -.14, width + .04), (length + .1, .02, width + .1), BRASS)


def rail(o, f, u, s, length):
    o = np.asarray(o, float)
    for i in range(int(length / .9) + 1):
        local(o, f, u, s, (i * .9, 0, 0), (i * .9 + .09, .9, .09), DARK)
    local(o, f, u, s, (0, .9, -.03), (length, 1.0, .12), BRASS)


def walker(o, f, u, s, step=.22, size=1.4):
    """The player: red coat, lantern. 'u' is this walker's own up."""
    o = np.asarray(o, float)
    f, u, s = f * size, u * size, s * size
    local(o, f, u, s, (-step, 0, -.22), (-step + .2, .55, -.04), DARK)
    local(o, f, u, s, (step, 0, .04), (step + .2, .55, .22), DARK)
    local(o, f, u, s, (-.24, .5, -.3), (.26, 1.18, .3), CLOTH)
    local(o, f, u, s, (-.19, 1.18, -.2), (.21, 1.56, .2), SKIN)
    local(o, f, u, s, (-.25, 1.46, -.26), (.14, 1.68, .26), CLOTH)
    local(o, f, u, s, (.3, .55, .3), (.52, .82, .5), GLOW)


# ---------------------------------------------------------------- the room
FLOOR = -13.0
box((-3, -3, FLOOR - 2), (70, 70, FLOOR), WALL)
box((-3, -3, FLOOR), (0, 70, 40), WALL)       # left wall, faces +x
box((0, -3, FLOOR), (70, 0, 40), WALL)        # right wall, faces +y

# gravity 1: up is +z
slab((3, 3, -4), X, Z, Y, 5.5, 4.2)
stair((8.5, 3.6, -4), X, Z, Y, 9)
slab((14.08, 2.6, .14), X, Z, Y, 3.6, 4.4)
rail((14.1, 2.7, .14), X, Z, Y, 3.5)
stair((5.6, 16.6, -9.2), -Y, Z, X, 11, width=2.2)     # up from the lower floor
slab((3.6, 7.2, -4.14), X, Z, Y, 4.4, 2.8)
slab((3.0, 14.5, -9.2), X, Z, Y, 6.4, 3.4)

# the flight that can be moved: slid out of its place, its edges alight
stair((3.4, 3.0, -4), -X + 0 * Y, Z, Y, 2, width=2.2)
stair((9.0, 9.6, -2.6), -X, Z, Y, 8, width=2.3, lit=True)
for k in range(9):                                    # the empty place it came from
    box((9.0 - k * .62, 6.4, -2.6 + k * .46), (9.14 - k * .62, 6.54, -2.46 + k * .46), GLOW)
    box((9.0 - k * .62, 8.6, -2.6 + k * .46), (9.14 - k * .62, 8.74, -2.46 + k * .46), GLOW)

# gravity 2: up is +x (out of the left wall)
slab((.6, 13.5, 1.0), Y, X, Z, 4.5, 3.0)
stair((0.6, 13.5, 2.0), -Y, X, Z, 11, width=2.2)
slab((5.6, 2.8, 1.6), Y, X, Z, 4.0, 3.4)
stair((2.0, 17.6, -6.4), Y, X, -Z, 8, width=2.0)
walker((5.6, 4.9, 3.0), -Y, X, Z)

# gravity 3: up is +y (out of the right wall)
slab((10.5, .6, 4.2), X, Y, Z, 5.0, 3.0)
stair((10.5, .5, 4.6), -X, Y, Z, 10, width=2.2)
slab((1.4, 5.1, 4.6), X, Y, Z, 3.2, 3.2)
stair((16.0, 1.0, -7.4), -X, Y, Z, 9, width=2.0)
walker((12.4, .6, 5.6), X, Y, Z)

# bridges and loose pieces high up and deep down
slab((2.5, 6.0, 8.6), X, Z, Y, 9.0, 2.2)
stair((11.5, 6.0, 8.6), X, Z, Y, 7, width=2.2)
rail((2.6, 6.05, 8.6), X, Z, Y, 8.8)
walker((6.4, 7.0, 8.6), X, Z, Y)
slab((1.0, 1.0, -8.0), X, Z, Y, 3.0, 9.0)
for p in ((19, 9, -6), (9, 21, 1.5), (22, 3, 7)):
    stair(p, -X, Z, Y, 7, width=1.8)
for px, py, top in ((4.0, 4.0, -4.55), (6.5, 16.0, -9.75), (15.5, 3.4, -.41)):
    box((px, py, FLOOR), (px + .9, py + .9, top), STONE)
    box((px - .2, py - .2, top - .5), (px + 1.1, py + 1.1, top - .2), BRASS)

walker((5.0, 5.0, -4), X, Z, Y, .3)                   # our hero, under the gap

# ---------------------------------------------------------------- render
half = np.tan(np.radians(FOV / 2))
sx = half * (2 * (np.arange(W) + .5) / W - 1 + SHIFT[0])
sy = half * H / W * (1 - 2 * (np.arange(H) + .5) / H + SHIFT[1])
depth = np.full((H, W), -1e9, np.float32)     # minus the distance along the ray
axis = np.zeros((H, W), np.int8)
mat = np.zeros((H, W), np.int8)
ident = np.zeros((H, W), np.int32)


def rays(x, y):
    gx, gy = np.meshgrid(x, y)
    d = AHEAD + gx[..., None] * R + gy[..., None] * U
    return d / np.linalg.norm(d, axis=-1, keepdims=True)


for i, (lo, hi, m) in enumerate(boxes):
    corners = np.array([[(lo, hi)[a][0], (lo, hi)[b][1], (lo, hi)[c][2]] for a in (0, 1) for b in (0, 1) for c in (0, 1)]) - EYE
    z = corners @ AHEAD
    if z.min() > .5:
        cx, cy = corners @ R / z, corners @ U / z
        x0, x1 = np.searchsorted(sx, [cx.min(), cx.max()])
        y0, y1 = np.searchsorted(-sy, [-cy.max(), -cy.min()])
    else:                                     # the room reaches behind the camera
        x0, x1, y0, y1 = 0, W, 0, H
    if x1 <= x0 or y1 <= y0:
        continue
    d = rays(sx[x0:x1], sy[y0:y1])
    t1, t2 = (lo - EYE) / d, (hi - EYE) / d
    near = np.minimum(t1, t2)
    enter, leave = near.max(-1), np.maximum(t1, t2).min(-1)
    win = (enter < leave) & (enter > 0) & (-enter > depth[y0:y1, x0:x1])
    depth[y0:y1, x0:x1][win] = -enter[win]
    axis[y0:y1, x0:x1][win] = near.argmax(-1)[win]
    mat[y0:y1, x0:x1][win] = m
    ident[y0:y1, x0:x1][win] = i + 1

D = rays(sx, sy).astype(np.float32)
P = EYE.astype(np.float32) - depth[..., None] * D
normal = np.eye(3, dtype=np.float32)[axis] * -np.sign(D)
pos = (P + normal * .02).reshape(-1, 3)

# sun shadows: only points inside a box's outline as the sun sees it are tested
a = np.cross(SUN, Z); a /= np.linalg.norm(a)
b = np.cross(SUN, a)
la, lb = pos @ a.astype(np.float32), pos @ b.astype(np.float32)
lit = np.ones(len(pos), bool)
for lo, hi, m in boxes[3:]:                               # the room itself casts none
    if m == GLOW:
        continue
    corners = np.array([[(lo, hi)[i][0], (lo, hi)[j][1], (lo, hi)[k][2]] for i in (0, 1) for j in (0, 1) for k in (0, 1)])
    ca, cb = corners @ a, corners @ b
    idx = np.flatnonzero(lit & (la >= ca.min()) & (la <= ca.max()) & (lb >= cb.min()) & (lb <= cb.max()))
    if not len(idx):
        continue
    t1, t2 = (lo - pos[idx]) / SUN, (hi - pos[idx]) / SUN
    enter, leave = np.minimum(t1, t2).max(-1), np.maximum(t1, t2).min(-1)
    lit[idx[(enter < leave) & (leave > 0)]] = False
lit = lit.reshape(H, W)

rng = np.random.default_rng(9)


def noise(cells):
    small = Image.fromarray((rng.random((cells * H // W, cells)) * 255).astype(np.uint8))
    return np.asarray(small.resize((W, H), Image.BICUBIC), np.float32) / 255 - .5


def grain(p, scale):
    """Value noise fixed to the world, so it follows the faces."""
    q = p / scale
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for c in range(8):
        d = np.array([c & 1, c >> 1 & 1, c >> 2])
        j = i + d
        h = (j[..., 0] * 73856093 ^ j[..., 1] * 19349663 ^ j[..., 2] * 83492791) % 1009 / 1009
        w = np.where(d, f, 1 - f).prod(-1)
        out = out + h * w
    return out.astype(np.float32) - .5


col = ALBEDO[mat].astype(np.float32)
col *= (1 + .35 * grain(P, 1.7) + .22 * grain(P, .35))[..., None]
rust = np.clip(grain(P + 31, 2.6) * 3, 0, 1)[..., None]
col = col * (1 - .45 * rust * (mat != GLOW)[..., None]) + np.array([.34, .12, .05]) * .45 * rust * (mat != GLOW)[..., None]

# the walls and the floor: courses of blocks, arched openings, the way out
glow = np.zeros((H, W, 3), np.float32)
room = (ident >= 1) & (ident <= 3)
horiz = np.where(axis == 0, P[..., 1], P[..., 0])
vert = np.where(axis == 2, P[..., 1], P[..., 2])
row = np.floor(vert / 1.3)
joint = ((vert / 1.3 - row) < .07) | (((horiz + row * 1.4) / 2.8 % 1) < .028)
col[room & joint] *= .55


def arch(face, at, bottom, w, h, light):
    d = np.abs(horiz - at)
    spring = bottom + h - w / 2
    inside = (vert >= bottom) & ((d < w / 2) & (vert <= spring) | (np.hypot(d, vert - spring) < w / 2))
    rim = (vert >= bottom - .3) & ((d < w / 2 + .42) & (vert <= spring) | (np.hypot(d, vert - spring) < w / 2 + .42)) & ~inside
    m = room & (axis == face)
    col[m & rim] = ALBEDO[STONE] * 1.25
    col[m & inside] = ALBEDO[DARK]
    if light:
        heat = np.clip(1.15 - (vert - bottom) / h, 0, 1)
        bars = 1 - .75 * ((np.abs((horiz - at) % .8 - .4) < .07) | (np.abs((vert - bottom) % 1.3 - .65) < .06))
        glow[m & inside] = (np.array([1.0, .46, .1]) * ((.25 + .75 * heat) * bars * light)[..., None])[m & inside]


for at, bot, lamp in ((5.5, 4.5, .55), (11.5, 4.5, 0), (21, -2, .7), (20, 10, 0), (10, -11, .45), (27, 4, 0)):
    arch(0, at, bot, 2.6, 4.4, lamp)
for at, bot, lamp in ((5.5, -10.5, 0), (8.0, 8.6, 0), (19.5, 3.0, .6), (26, -6, .4), (3.0, -1.0, 0)):
    arch(1, at, bot, 2.6, 4.4, lamp)

# the exit: a door standing in the right wall, on the gravity of that landing
door = room & (axis == 1) & (P[..., 0] > 14.0) & (P[..., 0] < 17.4) & (P[..., 2] > -.2) & (P[..., 2] < 5.4)
frame = door & ((P[..., 0] < 14.4) | (P[..., 0] > 17.0) | (P[..., 2] > 5.0))
inner = door & ~frame & (P[..., 2] > .14)
col[frame] = ALBEDO[BRASS]
glow[inner] = (np.array([1.0, .74, .34]) * (1.25 - .06 * np.abs(P[..., 0] - 15.7))[..., None])[inner]

sun = np.clip(normal @ SUN.astype(np.float32), 0, 1) * lit
face = np.array([.62, .38, .80], np.float32)[axis]        # ambient by face, keeps the faces apart
light = face[..., None] * np.array([.50, .36, .34]) + sun[..., None] * np.array([1.18, .80, .48])
for at, power, tint in (((15.7, 2.0, 2.6), 26, (1.0, .66, .3)), ((6.0, 8.0, -1.0), 13, (1.0, .55, .18)),
                        ((5.4, 5.6, -3.2), 3.5, (1.0, .7, .35)), ((2.5, 5.5, 7.0), 9, (1.0, .42, .15)),
                        ((2.5, 21.0, 1.0), 16, (1.0, .45, .12)), ((3.0, 10.0, -10.0), 12, (.35, .7, .65)),
                        ((19.5, 2.5, 6.0), 9, (1.0, .45, .12))):
    v = np.array(at, np.float32) - P
    d2 = (v * v).sum(-1)
    facing = np.clip((v * normal).sum(-1) / np.sqrt(d2), 0, 1)
    light += (power * facing / (d2 + 6))[..., None] * np.array(tint, np.float32)
img = col * light

# corners and edges: darken where the neighbour stands in front, a thin lit rim on the near side
for dy, dx in ((0, 3), (3, 0), (0, -3), (-3, 0), (0, 14), (14, 0), (0, -14), (-14, 0)):
    step = np.roll(depth, (dy, dx), (0, 1)) - depth
    far = max(abs(dy), abs(dx)) > 3
    img *= (1 - (.07 if far else .16) * np.clip(step, 0, 1.2))[..., None]
edge = (ident != np.roll(ident, 2, 0)) | (ident != np.roll(ident, 2, 1)) | (axis != np.roll(axis, 2, 0)) | (axis != np.roll(axis, 2, 1))
img[edge & ~room] *= 1.22
img = np.where((mat == GLOW)[..., None], ALBEDO[GLOW] * 1.25, img)
img = np.where((glow.sum(-1) > 0)[..., None], glow, img)

# depth haze (warm low down), bloom, dust, vignette
haze = np.clip((-P[..., 2] - 3) / 11, 0, 1)[..., None] * .7
img = img * (1 - haze) + np.array([.16, .075, .045]) * haze + (noise(9) * .05)[..., None] * haze
far = np.clip((-depth - 38) / 45, 0, 1)[..., None] * .75
img = img * (1 - far) + np.array([.20, .095, .05]) * far
bright = np.clip(img - .72, 0, None) + glow * .55
bloom = 0
for radius, k in ((8, .5), (30, .55), (90, .6)):
    layer = Image.fromarray((np.clip(bright, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius))
    bloom = bloom + np.asarray(layer, np.float32) / 255 * k
img = img + bloom
yy, xx = np.mgrid[0:H, 0:W]
for _ in range(260):
    cx, cy, r = rng.integers(8, W - 8), rng.integers(8, H - 8), rng.uniform(1, 3.2)
    ys, xs = slice(cy - 7, cy + 8), slice(cx - 7, cx + 8)
    d = np.hypot(xx[ys, xs] - cx, yy[ys, xs] - cy)
    img[ys, xs] += (np.exp(-(d / r) ** 2) * rng.uniform(.15, .8))[..., None] * np.array([1.0, .55, .18])
img *= (1 - .38 * (((xx / W - .58) / .75) ** 2 + ((yy / H - .45) / .72) ** 2))[..., None]
img = 1 - np.exp(-np.clip(img, 0, None) * 1.55)           # soft shoulder
img = np.clip(img ** 1.08 * 1.08 + (noise(W // 2) * .025)[..., None], 0, 1)

full = Image.fromarray((img[:, ::-1] * 255).astype(np.uint8))   # mirrored: the exit ends up clear of the title
full.resize((1600, 900), Image.LANCZOS).save(OUT / 'nodimension.webp', quality=82, method=6)
full.crop((300, 100, 2300, 1225)).resize((480, 270), Image.LANCZOS).save(OUT / 'nodimension-s.webp', quality=82, method=6)

"""Draws the loose pen-and-wash leaves, flowers and grapes that grow along the page.

Usage: python tools/botanicals.py sheet.svg
Each drawing sits in its own 400px square. The finished pieces are already in
src/art, so you only need this to change the drawings.
"""
import math, random, sys

INK = "#33403a"
CELL, COLS = 400, 6
R = random.Random(41)
out = []


def smooth(pts, n=7):
    """A flowing line through the given points."""
    p = [pts[0]] + list(pts) + [pts[-1]]
    res = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(n):
            t = i / n
            res.append(tuple(.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t
                                   + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3) for k in (0, 1)))
    return res + [pts[-1]]


def pen(pts, w=2.6, op=.9, shake=.7, taper=True, color=INK):
    """One pen stroke: presses harder and softer, and thins out at the ends."""
    n = len(pts)
    if n < 2:
        return
    ph, left, right, dx, dy = R.uniform(0, 6), [], [], 0, 0
    for i, (x, y) in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(n - 1, i + 1)]
        d = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
        nx, ny = -(b[1] - a[1]) / d, (b[0] - a[0]) / d
        dx, dy = dx * .8 + R.uniform(-shake, shake) * .5, dy * .8 + R.uniform(-shake, shake) * .5
        t = i / (n - 1)
        k = w / 2 * (.72 + .38 * math.sin(i * .23 + ph) + R.uniform(-.08, .08))
        if taper:
            k *= min(1, .25 + 5 * t, .12 + 3.2 * (1 - t))
        left.append((x + dx + nx * k, y + dy + ny * k)); right.append((x + dx - nx * k, y + dy - ny * k))
    d = "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in left + right[::-1]) + "Z"
    out.append(f'<path d="{d}" fill="{color}" opacity="{op}"/>')


def wash(pts, color, op, dx=0, dy=0, filt="wet"):
    d = "M" + "L".join(f"{x + dx:.1f} {y + dy:.1f}" for x, y in pts) + "Z"
    out.append(f'<path d="{d}" fill="{color}" opacity="{op}" filter="url(#{filt})"/>')


def broken(pts, w, op=.9):
    """An outline drawn in several strokes, lifting the pen now and then."""
    i = 0
    while i < len(pts) - 3:
        n = R.randint(28, 70)
        pen(pts[i:i + n], w * R.uniform(.8, 1.2), op)
        i += n - R.choice([3, 2, 1, -2])


def leaf(squash, bend, tilt, colors, scale=1.0, tatter=.1):
    """A grape leaf. The stalk joins at the origin and the tip points up."""
    lobes = [(0, 1, 40), (-52, .84, 34), (54, .8, 34), (-108, .6, 40), (110, .57, 40)]
    lobes = [(a + R.uniform(-6, 6), l * R.uniform(.9, 1.08), w) for a, l, w in lobes]
    size = 205 * scale

    def place(a, r):
        x, y = math.sin(math.radians(a)) * r * size, -math.cos(math.radians(a)) * r * size
        x = x * squash + bend * (y / size) ** 2 * size
        t = math.radians(tilt)
        return x * math.cos(t) - y * math.sin(t), x * math.sin(t) + y * math.cos(t) + 88 * scale

    def reach(a):
        return max(max(.4, l * (1 - .5 * min(1.3, abs(a - la) / w) ** 1.25)) for la, l, w in lobes)

    edge, a, tooth = [], -163, 0
    while a < 163:
        r = reach(a) * (1.045 if tooth % 2 else .925) + R.uniform(-1, 1) * tatter * .35
        edge.append(place(a, r * (.72 if abs(a) > 152 else 1)))
        a += R.uniform(4.5, 8.5) if tooth % 2 else R.uniform(6, 11)
        tooth += 1
    base = place(0, 0)
    line = [base]
    for p, q in zip([base] + edge, edge + [base]):
        for i in range(1, 7):
            t = i / 6; bow = math.sin(t * math.pi) * R.uniform(-1.5, 3)
            line.append((p[0] + (q[0] - p[0]) * t + bow, p[1] + (q[1] - p[1]) * t - bow * .5))

    ox, oy = R.uniform(-9, 9), R.uniform(-5, 8)                  # colour never quite meets the line
    cx, cy = place(0, .4)
    wash(line, colors[0], .62, ox, oy)
    wash([(cx + (x - cx) * .8, cy + (y - cy) * .8) for x, y in line], colors[1], .42, ox - 5, oy + 6)
    s = R.choice([-1, 1])
    shade = [place(0, 0)] + [place(s * a, reach(s * a) * .92) for a in range(4, 150, 8)]
    wash(shade, colors[2], .42, ox, oy)
    if tatter > .1:
        for _ in range(3):
            qa = R.uniform(-100, 100); q = place(qa, reach(qa) * .72)
            wash([(q[0] + math.cos(i) * R.uniform(9, 22), q[1] + math.sin(i) * R.uniform(9, 22)) for i in range(6)], "#a0713c", .4)

    broken(line, 3)
    for la, l, _ in lobes:                                       # veins, with side veins and hatching
        k = R.uniform(-7, 7)
        v = smooth([base, place(la * .9 + k, l * .33), place(la + k * .5, l * .65), place(la, l * .93)], 9)
        pen(v, 3.2, .85)
        for t in (.36, .55, .73):
            q = v[int(t * (len(v) - 1))]
            for sd in (-1, 1):
                if R.random() < .85:
                    ea = la + sd * (25 - 11 * t); e = place(ea, min(l * (t + .2), reach(ea) * .86))
                    pen(smooth([q, ((q[0] + e[0]) / 2 + R.uniform(-4, 4), (q[1] + e[1]) / 2 + R.uniform(-4, 4)), e]), 1.6, .65)
    for a in range(8, 128, 6):                                   # shading strokes on one side
        r = reach(s * a) * R.uniform(.74, .86)
        if R.random() < .8:
            pen(smooth([place(s * a, r), place(s * (a + 2), r - R.uniform(.1, .22))]), 1.4, .5)


def flower(turn, squash):
    for i in range(5):
        a = math.radians(turn + i * 72 + R.uniform(-7, 7)); l, w = R.uniform(128, 158), R.uniform(29, 38)

        def at(u, v):
            x, y = math.cos(a) * u - math.sin(a) * v, math.sin(a) * u + math.cos(a) * v
            return x, y * squash
        c = R.uniform(-13, 13)
        side = [(8, 0), (l * .3, -w * .62), (l * .68, -w + c * .3), (l * .94, -w * .42 + c), (l, c), (l * .92, w * .5 + c), (l * .62, w), (l * .28, w * .6), (8, 0)]
        p = smooth([at(*q) for q in side])
        wash(p, R.choice(["#86aeda", "#93b9e0", "#789fd0"]), .72, R.uniform(-5, 5), R.uniform(-4, 5))
        wash(smooth([at(6, 0), at(l * .4, -w * .4), at(l * .6, 0), at(l * .4, w * .4), at(6, 0)]), "#4d74b0", .42)
        broken(p, 2.8)
        for v in (-.32, 0, .3):
            pen(smooth([at(24, v * 10), at(l * .4, v * w), at(l * R.uniform(.55, .8), v * w + c * .5)]), 1.4, .55)
    for i in range(5):
        a = math.radians(turn + 36 + i * 72)
        pen(smooth([(0, 0), (math.cos(a) * 13, math.sin(a) * 11), (math.cos(a) * 21, math.sin(a) * 17)]), 6, .95, color="#33507f")


def grapes():
    pen(smooth([(4, -186), (-5, -150), (6, -112), (0, -80)]), 8, .95, color="#5b4a37")
    spots = []
    for row, n in enumerate([4, 5, 4, 4, 3, 2, 1]):
        for i in range(n):
            spots.append(((i - (n - 1) / 2) * 45 + R.uniform(-7, 7), -84 + row * 38 + R.uniform(-6, 6), R.uniform(21, 27)))
    R.shuffle(spots)
    for x, y, r in spots:
        ring = [(x + math.cos(i / 26 * math.tau) * r * R.uniform(.96, 1.04), y + math.sin(i / 26 * math.tau) * r * R.uniform(.96, 1.05)) for i in range(29)]
        out.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.0f}" fill="#eef1ec"/>')
        wash(ring, R.choice(["#5d6c9e", "#6f7cab", "#4e5a8a", "#7b7199"]), .8, 1.5, 2)
        out.append(f'<ellipse cx="{x - r * .32:.0f}" cy="{y - r * .36:.0f}" rx="{r * .22:.1f}" ry="{r * .15:.1f}" fill="#f3f5f0" opacity=".75"/>')
        pen(ring, 2.6, .9)
        for k in range(4):
            a = .25 + k * .33
            pen(smooth([(x + math.cos(a) * r * .84, y + math.sin(a) * r * .84), (x + math.cos(a + .3) * r * .5, y + math.sin(a + .2) * r * .55)]), 1.5, .6)


SAGE = ("#8ea36c", "#6c8a52", "#4d6b45")
OLIVE = ("#a3a868", "#7f8f50", "#5c7044")
BASIL = ("#7f9d6b", "#587d4c", "#3f5f3f")
TURNING = ("#b3a566", "#8d9654", "#7a6a3f")
pieces = [
    ("leaf-1", lambda: leaf(1, .05, 0, SAGE)), ("leaf-2", lambda: leaf(.8, -.2, 6, BASIL)),
    ("leaf-3", lambda: leaf(1.05, .16, -5, OLIVE, .95)), ("leaf-4", lambda: leaf(.58, .26, 4, BASIL)),
    ("leaf-5", lambda: leaf(.92, -.1, -4, TURNING, .9, .17)), ("leaf-6", lambda: leaf(.7, .1, 8, SAGE, .85)),
    ("flower-1", lambda: flower(-90, 1)), ("flower-2", lambda: flower(-60, .72)), ("grapes-1", grapes), ("grapes-2", grapes),
]
if __name__ == "__main__":
    body = []
    for i, (name, draw) in enumerate(pieces):
        out.clear(); draw()
        body.append(f'<g transform="translate({i % COLS * CELL + 200} {i // COLS * CELL + 200})">{"".join(out)}</g>')
    W, H = COLS * CELL, -(-len(pieces) // COLS) * CELL
    open(sys.argv[1], "w", encoding="utf8").write(f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}"><defs>
<filter id="wet" x="-15%" y="-15%" width="130%" height="130%">
<feTurbulence type="fractalNoise" baseFrequency=".022" numOctaves="4" seed="5" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="16" result="d"/>
<feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.4 0 0 0 1.95" result="m"/>
<feComposite in="d" in2="m" operator="in"/></filter></defs>{"".join(body)}</svg>''')
    print(" ".join(n for n, _ in pieces))

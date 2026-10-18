#!/usr/bin/env python3
"""Genera src/assets/sprites/player.png (192x96): zorro pixel-art, celdas de 32x32.

Fila 0: idle (4 frames)   Fila 1: run (6 frames)   Fila 2: jump (2) + fall (1)
Uso:  python3 tools/make_sprite.py        (requiere Pillow)
El zorro mira hacia la DERECHA; el componente lo espeja con `flip`.
"""
import math
from pathlib import Path
from PIL import Image, ImageDraw

CELL, COLS, ROWS = 32, 6, 3

OUT   = (58, 30, 24, 255)      # contorno
ORG   = (232, 117, 38, 255)    # naranja
ORG_D = (184, 82, 28, 255)     # naranja oscuro (miembros lejanos)
CREAM = (250, 232, 205, 255)
SOCK  = (88, 46, 34, 255)      # patas
NOSE  = (30, 18, 18, 255)
EYE   = (30, 18, 18, 255)


def leg(d, hip, foot, color, sock=True):
    """Pata de 3 px de ancho: del cadera (x,y) al pie (x,y), con calcetin oscuro."""
    (hx, hy), (fx, fy) = hip, foot
    n = max(1, fy - hy)
    for i in range(n + 1):
        x = round(hx + (fx - hx) * i / n)
        y = hy + i
        c = SOCK if (sock and y >= fy - 1) else color
        d.rectangle([x, y, x + 2, y], fill=c)


def fox(body_dy=0, head_dy=0, tail=(4, 16), legs=None, eye="open", squash=0, ears_back=False):
    """Dibuja un frame (sin contorno) y devuelve una imagen 32x32 RGBA."""
    im = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    by = body_dy + squash

    # Cola (detras del cuerpo): linea gruesa + punta crema
    tx, ty = tail
    d.line([(10, 18 + by), (tx + 3, ty + by)], fill=ORG, width=5)
    d.ellipse([tx - 1, ty - 2 + by, tx + 4, ty + 3 + by], fill=CREAM)

    # Patas lejanas (mas oscuras), luego cuerpo, luego patas cercanas
    L = legs or {"nf": ((19, 23), (20, 29)), "ff": ((16, 23), (16, 29)),
                 "nb": ((10, 23), (9, 29)), "fb": ((13, 23), (13, 29))}
    for k in ("ff", "fb"):
        (h, f) = L[k]
        leg(d, (h[0], h[1] + by), (f[0], f[1] + squash), ORG_D)

    d.rectangle([9, 15 + by, 22, 23 + by], fill=ORG)            # torso
    d.rectangle([11, 22 + by, 21, 23 + by], fill=CREAM)         # panza

    for k in ("nb", "nf"):
        (h, f) = L[k]
        leg(d, (h[0], h[1] + by), (f[0], f[1] + squash), ORG)

    # Cabeza
    hy = head_dy + by
    d.rectangle([19, 10 + hy, 28, 19 + hy], fill=ORG)           # craneo
    d.rectangle([27, 14 + hy, 30, 17 + hy], fill=ORG)           # hocico
    d.rectangle([22, 17 + hy, 28, 19 + hy], fill=CREAM)         # mejilla
    d.rectangle([27, 17 + hy, 30, 17 + hy], fill=CREAM)
    d.point((30, 14 + hy), fill=NOSE)                           # nariz
    # Orejas
    if ears_back:
        d.polygon([(19, 10 + hy), (21, 7 + hy), (23, 10 + hy)], fill=ORG)
        d.polygon([(22, 10 + hy), (24, 8 + hy), (26, 10 + hy)], fill=ORG)
    else:
        d.polygon([(20, 10 + hy), (21, 6 + hy), (23, 10 + hy)], fill=ORG)
        d.polygon([(24, 10 + hy), (26, 6 + hy), (27, 10 + hy)], fill=ORG)
        d.point((21, 8 + hy), fill=SOCK)
        d.point((26, 8 + hy), fill=SOCK)
    # Ojo
    if eye == "open":
        d.rectangle([25, 13 + hy, 25, 14 + hy], fill=EYE)
    else:
        d.rectangle([24, 14 + hy, 25, 14 + hy], fill=EYE)
    return im


def outline(im):
    """Contorno de 1 px alrededor de los pixeles opacos."""
    px = im.load()
    w, h = im.size
    res = im.copy()
    rp = res.load()
    for y in range(h):
        for x in range(w):
            if px[x, y][3] == 0:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] > 0:
                        rp[x, y] = OUT
                        break
    return res


def idle(i):
    wag = [(3, 17), (3, 16), (3, 15), (3, 16)][i]
    return fox(head_dy=[0, 0, 1, 1][i], tail=wag, eye="closed" if i == 3 else "open")


def run(i):
    p = i / 6
    def foot(off, base_x, hip_x):
        a = 2 * math.pi * (p + off)
        dx = round(5 * math.sin(a))
        lift = round(3 * max(0, math.cos(a)))
        return ((hip_x, 23), (base_x + dx, 29 - lift))
    legs = {"nf": foot(0.00, 20, 19), "ff": foot(0.12, 17, 16),
            "nb": foot(0.50, 10, 10), "fb": foot(0.62, 13, 13)}
    bob = -1 if i in (1, 4) else 0
    return fox(body_dy=bob, head_dy=0, tail=(2, 16 + (1 if i % 2 else 0)), legs=legs)


def jump(i):
    if i == 0:   # agachado / impulso
        legs = {"nf": ((19, 23), (21, 29)), "ff": ((16, 23), (18, 29)),
                "nb": ((10, 23), (8, 29)), "fb": ((13, 23), (11, 29))}
        return fox(squash=2, tail=(3, 18), legs=legs)
    legs = {"nf": ((19, 23), (25, 26)), "ff": ((16, 23), (22, 25)),     # subiendo: patas recogidas
            "nb": ((10, 23), (4, 25)), "fb": ((13, 23), (7, 26))}
    return fox(body_dy=-2, head_dy=-1, tail=(1, 19), legs=legs)


def fall():
    legs = {"nf": ((19, 23), (24, 29)), "ff": ((16, 23), (21, 28)),
            "nb": ((10, 23), (6, 28)), "fb": ((13, 23), (9, 29))}
    return fox(body_dy=-1, tail=(3, 13), legs=legs, ears_back=True)


def main():
    frames = {(0, i): idle(i) for i in range(4)}
    frames.update({(1, i): run(i) for i in range(6)})
    frames.update({(2, 0): jump(0), (2, 1): jump(1), (2, 2): fall()})

    sheet = Image.new("RGBA", (CELL * COLS, CELL * ROWS), (0, 0, 0, 0))
    for (r, c), im in frames.items():
        sheet.paste(outline(im), (c * CELL, r * CELL))

    out = Path(__file__).resolve().parent.parent / "src/assets/sprites/player.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)
    print(f"OK -> {out}  {sheet.size}")


if __name__ == "__main__":
    main()

"""Genera los sprite sheets placeholder del juego (pixel art procedural, sin dependencias salvo Pillow).
Uso: python3 tools/make_sprites.py   — reemplazá los PNG de demo/assets/sprites por arte propio cuando quieras."""
import math, os
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), '..', 'demo', 'assets', 'sprites')
os.makedirs(OUT, exist_ok=True)

OUTLINE = (20, 18, 28, 255)
SKIN = (240, 200, 160, 255)
ARMOR = (74, 163, 223, 255)
ARMOR_HI = (143, 211, 244, 255)
ARMOR_LO = (44, 104, 160, 255)
CAPE = (192, 57, 43, 255)
STEEL = (232, 232, 240, 255)
BOOT = (58, 47, 74, 255)
SHADOW = (0, 0, 0, 70)

def sheet(cols, rows, cw, ch):
    return Image.new('RGBA', (cols * cw, rows * ch), (0, 0, 0, 0))

def cell(img, col, row, cw, ch):
    c = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
    return c, ImageDraw.Draw(c)

# ------------------------------------------------------------------ jugador (32x32)
def knight(direction, state, f):
    c, d = cell(None, 0, 0, 32, 32)
    bob = 0
    lift_l = lift_r = 0
    if state == 'idle': bob = 1 if f in (1, 2) else 0
    if state == 'walk':
        ph = f / 6 * 2 * math.pi
        bob = 1 if math.sin(ph * 2) > 0.3 else 0
        lift_l = 2 if math.sin(ph) > 0.3 else 0
        lift_r = 2 if math.sin(ph) < -0.3 else 0
    d.ellipse((7, 26, 25, 30), fill=SHADOW)
    side = direction == 'side'
    # piernas
    if side:
        d.rectangle((12, 24 - lift_l, 15, 29 - lift_l), fill=BOOT, outline=OUTLINE)
        d.rectangle((16, 24 - lift_r, 19, 29 - lift_r), fill=BOOT, outline=OUTLINE)
    else:
        d.rectangle((11, 24 - lift_l, 15, 29 - lift_l), fill=BOOT, outline=OUTLINE)
        d.rectangle((17, 24 - lift_r, 21, 29 - lift_r), fill=BOOT, outline=OUTLINE)
    # capa (detrás si mira abajo; visible si mira arriba)
    if direction == 'up': d.rectangle((10, 13 - bob, 22, 26 - bob), fill=CAPE, outline=OUTLINE)
    # cuerpo
    bx0, bx1 = (12, 20) if side else (10, 22)
    if direction != 'up':
        d.rectangle((bx0, 14 - bob, bx1, 25 - bob), fill=ARMOR, outline=OUTLINE)
        d.rectangle((bx0 + 1, 15 - bob, bx0 + 2, 23 - bob), fill=ARMOR_HI)
        d.rectangle((bx0, 22 - bob, bx1, 23 - bob), fill=ARMOR_LO)
    else:
        d.rectangle((bx0 + 1, 14 - bob, bx1 - 1, 20 - bob), fill=ARMOR_LO, outline=OUTLINE)
    # cabeza
    d.ellipse((10, 3 - bob, 22, 15 - bob), fill=SKIN, outline=OUTLINE)
    d.pieslice((9, 1 - bob, 23, 13 - bob), 180, 360, fill=ARMOR_HI, outline=OUTLINE)
    d.rectangle((15, 0 - bob, 16, 3 - bob), fill=CAPE)
    if direction == 'down':
        d.rectangle((13, 9 - bob, 14, 10 - bob), fill=OUTLINE); d.rectangle((18, 9 - bob, 19, 10 - bob), fill=OUTLINE)
    elif direction == 'side':
        d.rectangle((19, 9 - bob, 20, 10 - bob), fill=OUTLINE)
    else:
        d.ellipse((10, 3 - bob, 22, 13 - bob), fill=ARMOR_LO, outline=OUTLINE)
    # brazos y espada
    atk = state == 'attack'
    if side:
        if atk:
            if f == 0:  d.line((20, 17, 22, 8), fill=STEEL, width=2); d.rectangle((19, 16, 21, 18), fill=SKIN)
            if f == 1:
                d.line((20, 17, 31, 16), fill=STEEL, width=2); d.rectangle((19, 16, 21, 18), fill=SKIN)
                d.arc((14, 2, 40, 30), 290, 360, fill=(255, 255, 255, 230), width=2)
            if f == 2:  d.line((20, 18, 28, 24), fill=STEEL, width=2); d.rectangle((19, 17, 21, 19), fill=SKIN)
        else:
            d.rectangle((19, 16 - bob, 21, 19 - bob), fill=SKIN, outline=OUTLINE)
            d.line((21, 17 - bob, 23, 9 - bob), fill=STEEL, width=2)
    else:
        sgn = 1 if direction == 'down' else -1
        d.rectangle((7, 15 - bob, 10, 22 - bob), fill=ARMOR, outline=OUTLINE)
        d.rectangle((22, 15 - bob, 25, 22 - bob), fill=ARMOR, outline=OUTLINE)
        if atk:
            ex = 16
            ys, ye = (22, 31) if sgn > 0 else (12, 1)
            if f == 0: d.line((24, 14, 24, 5), fill=STEEL, width=2)
            if f == 1:
                d.line((ex, ys, ex, ye), fill=STEEL, width=2)
                d.arc((4, 4, 28, 30) if sgn > 0 else (4, 0, 28, 26), 20, 160 if sgn > 0 else 340, fill=(255, 255, 255, 230), width=2)
            if f == 2: d.line((24, 18, 24, 28 if sgn > 0 else 8), fill=STEEL, width=2)
        else:
            d.line((24, 14 - bob, 24, 6 - bob), fill=STEEL, width=2)
    return c

p = sheet(6, 9, 32, 32)
rows = [('down', 'idle', 4), ('down', 'walk', 6), ('side', 'idle', 4), ('side', 'walk', 6), ('side', 'attack', 3),
        ('up', 'idle', 4), ('up', 'walk', 6), ('down', 'attack', 3), ('up', 'attack', 3)]
for r, (dr, st, n) in enumerate(rows):
    for f in range(n): p.paste(knight(dr, st, f), (f * 32, r * 32))
p.save(os.path.join(OUT, 'player.png'))

# ------------------------------------------------------------------ jefe (48x48, mira a la derecha)
BODY = (91, 58, 140, 255); BODY_HI = (132, 94, 190, 255); BODY_LO = (54, 32, 92, 255)
HORN = (232, 220, 190, 255); EYE = (255, 210, 63, 255); GLOW = (255, 90, 60, 255)

def boss(state, f):
    c, d = cell(None, 0, 0, 48, 48)
    bob = 0; lean = 0; eye = EYE; flash = False; arms_up = 0; mouth = 0; ring = 0
    if state == 'idle': bob = [0, 1, 2, 1][f]
    if state == 'telegraph': flash = (f == 0); eye = GLOW; bob = 1
    if state == 'charge': lean = 2; eye = GLOW; bob = f % 2
    if state == 'shoot': mouth = f + 1; eye = GLOW
    if state == 'slam':
        arms_up = [1, 2, 0, 0][f]; ring = [0, 0, 1, 2][f]; eye = GLOW
    body = (255, 255, 255, 255) if flash else BODY
    hi = (255, 235, 235, 255) if flash else BODY_HI
    d.ellipse((6, 40, 42, 47), fill=SHADOW)
    # piernas
    d.rectangle((14 + lean, 36, 21 + lean, 44), fill=BODY_LO, outline=OUTLINE)
    d.rectangle((27 + lean, 36, 34 + lean, 44), fill=BODY_LO, outline=OUTLINE)
    # brazos
    ay = {0: 22, 1: 10, 2: 4}[arms_up]
    d.rectangle((3 + lean, ay, 10 + lean, ay + 16), fill=body, outline=OUTLINE)
    d.rectangle((38 + lean, ay, 45 + lean, ay + 16), fill=body, outline=OUTLINE)
    # torso
    d.ellipse((8 + lean, 10 - bob, 40 + lean, 42 - bob), fill=body, outline=OUTLINE)
    d.ellipse((12 + lean, 14 - bob, 24 + lean, 26 - bob), fill=hi)
    d.arc((8 + lean, 10 - bob, 40 + lean, 42 - bob), 20, 160, fill=BODY_LO, width=3)
    # cuernos
    d.polygon([(11 + lean, 16 - bob), (5 + lean, 2 - bob), (17 + lean, 11 - bob)], fill=HORN, outline=OUTLINE)
    d.polygon([(37 + lean, 16 - bob), (43 + lean, 2 - bob), (31 + lean, 11 - bob)], fill=HORN, outline=OUTLINE)
    # ojos
    d.rectangle((17 + lean, 20 - bob, 22 + lean, 24 - bob), fill=eye, outline=OUTLINE)
    d.rectangle((27 + lean, 20 - bob, 32 + lean, 24 - bob), fill=eye, outline=OUTLINE)
    d.rectangle((20 + lean, 21 - bob, 21 + lean, 23 - bob), fill=OUTLINE)
    d.rectangle((30 + lean, 21 - bob, 31 + lean, 23 - bob), fill=OUTLINE)
    # boca
    mh = 2 + mouth * 3
    d.rectangle((17 + lean, 30 - bob, 32 + lean, 30 + mh - bob), fill=OUTLINE)
    if mouth: d.ellipse((20 + lean, 29 - bob, 29 + lean, 29 + mh - bob), fill=GLOW)
    # onda de choque
    if ring:
        r = 14 + ring * 5
        d.ellipse((24 - r, 44 - r // 2, 24 + r, 44 + r // 2), outline=(255, 200, 120, 200), width=2)
    return c

b = sheet(6, 5, 48, 48)
for r, (st, n) in enumerate([('idle', 4), ('telegraph', 2), ('charge', 4), ('shoot', 3), ('slam', 4)]):
    for f in range(n): b.paste(boss(st, f), (f * 48, r * 48))
b.save(os.path.join(OUT, 'boss.png'))

# ------------------------------------------------------------------ moneda (16x16, 6 frames)
coin = sheet(6, 1, 16, 16)
for f in range(6):
    c, d = cell(None, 0, 0, 16, 16)
    w = max(1, int(abs(math.cos(f / 6 * math.pi)) * 6))
    d.ellipse((8 - w, 2, 8 + w, 13), fill=(255, 205, 60, 255), outline=(150, 100, 20, 255))
    if w > 2: d.rectangle((7, 5, 8, 10), fill=(255, 240, 160, 255))
    coin.paste(c, (f * 16, 0))
coin.save(os.path.join(OUT, 'coin.png'))

# ------------------------------------------------------------------ proyectil (16x16, 4 frames)
pr = sheet(4, 1, 16, 16)
for f in range(4):
    c, d = cell(None, 0, 0, 16, 16)
    r = 4 + (f % 2)
    d.ellipse((8 - r - 2, 8 - r - 2, 8 + r + 2, 8 + r + 2), fill=(255, 90, 60, 90))
    d.ellipse((8 - r, 8 - r, 8 + r, 8 + r), fill=(255, 110, 70, 255), outline=(120, 20, 40, 255))
    d.ellipse((6, 6, 9, 9), fill=(255, 230, 170, 255))
    pr.paste(c, (f * 16, 0))
pr.save(os.path.join(OUT, 'projectile.png'))
print('sprites ok')

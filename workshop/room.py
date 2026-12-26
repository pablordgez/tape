"""El cuarto: arquitectura, mueble y aparatos. El tablero está en y=0.

Todo objeto con atlas "arch" o "furn" recibe mapa de luz; los nodos con nombre propio
(teclas, mandos, puertas) se animan en la app y por eso conservan su pivote."""
import math, os
from kit import *

HERE = os.path.dirname(os.path.abspath(__file__))

STACK_X = -2.6
AMP = (STACK_X, 0.07, 0.5)
DECK = (STACK_X, 1.62, 0.42)
TV = (4.75, 0.0, 0.35)
SPK = (-6.15, 0.95)
MAT = (10.9, 0.0, 0.5)
WALL_Z = -2.7
WIN = (8.6, 14.2, 3.1, 10.6)
RACK = (-2.6, 6.45, 8.3, 3.7)  # centro x,y  ancho, alto interior


def materials():
    mat("wall", (0.10, 0.20, 0.21), 0.85)
    mat("ceiling", (0.62, 0.6, 0.55), 0.9)
    mat("floor", (0.30, 0.18, 0.09), 0.5)
    mat("trim", (0.72, 0.70, 0.64), 0.55)
    mat("walnut", (0.27, 0.14, 0.07), 0.45)
    mat("walnut_dark", (0.12, 0.06, 0.035), 0.5)
    mat("silver", (0.62, 0.62, 0.61), 0.35, 0.6)
    mat("silver_dark", (0.20, 0.20, 0.21), 0.4, 0.6)
    mat("chassis", (0.035, 0.035, 0.038), 0.55)
    mat("black", (0.018, 0.018, 0.02), 0.5)
    mat("rubber", (0.02, 0.02, 0.02), 0.9)
    mat("knob", (0.66, 0.66, 0.65), 0.28, 1)
    mat("steel", (0.75, 0.75, 0.76), 0.25, 1)
    mat("brass", (0.72, 0.52, 0.25), 0.3, 1)
    mat("key", (0.55, 0.55, 0.54), 0.35, 0.5)
    mat("key_red", (0.55, 0.06, 0.04), 0.4)
    mat("glass", (0.02, 0.02, 0.02), 0.05)
    mat("cone", (0.05, 0.05, 0.052), 0.85)
    mat("dome", (0.35, 0.33, 0.3), 0.6)
    mat("tvshell", (0.72, 0.66, 0.55), 0.42)
    mat("tvface", (0.045, 0.042, 0.04), 0.45)
    mat("tvknob", (0.10, 0.10, 0.10), 0.35)
    mat("screen", (0.03, 0.035, 0.035), 0.12)
    mat("wmblue", (0.10, 0.19, 0.36), 0.35, 0.3)
    mat("wmsilver", (0.62, 0.63, 0.65), 0.32, 0.7)
    mat("orange", (0.85, 0.24, 0.04), 0.5)
    mat("foam", (0.80, 0.23, 0.04), 1.0)
    mat("mat_green", (0.04, 0.13, 0.11), 0.75)
    mat("paper", (0.82, 0.78, 0.69), 0.85)
    mat("card", (0.52, 0.37, 0.22), 0.9)
    mat("ceramic", (0.75, 0.72, 0.66), 0.25)
    mat("frame", (0.03, 0.028, 0.026), 0.4)
    mat("poster", (0.35, 0.25, 0.2), 0.7)
    mat("clockface", (0.85, 0.82, 0.74), 0.6)
    mat("dymo", (0.13, 0.30, 0.42), 0.4)
    mat("tape_a", (0.72, 0.28, 0.16), 0.5)
    mat("tape_b", (0.16, 0.38, 0.42), 0.5)
    mat("tape_c", (0.80, 0.62, 0.22), 0.5)
    mat("cloth", (0.10, 0.08, 0.07), 0.95)


def architecture():
    M = bpy.data.materials
    x0, x1, y0, y1 = WIN
    L, R, F, C = -15.5, 18.5, -7.2, 17.5
    with within(None, "arch"):
        zz = WALL_Z - 0.6
        parts = [
            box("wall_back", ((L + x0) / 2, (F + C) / 2, zz), (x0 - L, C - F, 1.2), 0, m=M["wall"]),
            box("w", ((R + x1) / 2, (F + C) / 2, zz), (R - x1, C - F, 1.2), 0, m=M["wall"]),
            box("w", ((x0 + x1) / 2, (F + y0) / 2, zz), (x1 - x0, y0 - F, 1.2), 0, m=M["wall"]),
            box("w", ((x0 + x1) / 2, (C + y1) / 2, zz), (x1 - x0, C - y1, 1.2), 0, m=M["wall"]),
        ]
        join("wall_back", parts)
        box("wall_left", (L - 0.2, (F + C) / 2, 8), (0.4, C - F, 24), 0, m=M["wall"])
        box("wall_right", (R + 0.2, (F + C) / 2, 8), (0.4, C - F, 24), 0, m=M["wall"])
        box("floor", ((L + R) / 2, F - 0.1, 9), (R - L, 0.2, 26), 0, m=M["floor"])
        box("top", (2.6, -0.18, 0.12), (26.4, 0.36, 5.64), 0.05, 4, M["walnut"])
        # marco de la ventana
        w = []
        d = 0.32
        for (cx, cy, sx, sy) in (
            ((x0 + x1) / 2, y0 + 0.02, x1 - x0 + 0.7, 0.34), ((x0 + x1) / 2, y1 - 0.02, x1 - x0 + 0.7, 0.34),
            (x0 - 0.02, (y0 + y1) / 2, 0.34, y1 - y0), (x1 + 0.02, (y0 + y1) / 2, 0.34, y1 - y0)):
            w.append(box("window_frame", (cx, cy, WALL_Z + 0.03), (sx, sy, d), 0.03, 2, M["trim"], grain="x"))
        w.append(box("w", ((x0 + x1) / 2, (y0 + y1) / 2, WALL_Z - 0.75), (0.2, y1 - y0, 0.16), 0.02, 2, M["trim"]))
        w.append(box("w", ((x0 + x1) / 2, y0 + 0.17, WALL_Z - 0.75), (x1 - x0, 0.26, 0.16), 0.02, 2, M["trim"]))
        w.append(box("w", ((x0 + x1) / 2, y1 - 0.17, WALL_Z - 0.75), (x1 - x0, 0.26, 0.16), 0.02, 2, M["trim"]))
        for sx in (x0 + 0.16, x1 - 0.16):
            w.append(box("w", (sx, (y0 + y1) / 2, WALL_Z - 0.75), (0.2, y1 - y0, 0.16), 0.02, 2, M["trim"]))
        w.append(box("w", ((x0 + x1) / 2, y0 - 0.1, WALL_Z + 0.22), (x1 - x0 + 1.1, 0.16, 0.9), 0.04, 3, M["trim"]))
        join("window_frame", w)
        box("skirting", ((L + R) / 2, F + 0.55, WALL_Z + 0.08), (R - L, 1.1, 0.16), 0.04, 2, M["trim"])
    with within(None, "bounce"):
        box("b_ceiling", ((L + R) / 2, C + 0.1, 9), (R - L, 0.2, 26), 0, m=M["ceiling"])
        box("b_front", ((L + R) / 2, (F + C) / 2, 21), (R - L, C - F, 0.4), 0, m=M["ceiling"])


def cabinet():
    M = bpy.data.materials
    with within(None, "arch"):
        box("cab_body", (-1.7, -2.7, 0.0), (17.0, 4.7, 5.0), 0.03, 2, M["walnut_dark"])
        for i in range(4):
            cx = -1.7 + (i - 1.5) * 4.2
            box("cab_door", (cx, -2.62, 2.56), (4.12, 4.3, 0.16), 0.035, 3, M["walnut"], uv=9.0)
            box("cab_pull", (cx + (1.75 if i % 2 == 0 else -1.75), -1.2, 2.72), (0.08, 0.95, 0.18), 0.03, 3, M["brass"])
        for x in (-9.6, 6.2):
            for z in (-2.0, 2.0):
                cyl("leg", (x, -6.2, z), 0.17, 2.1, M["walnut_dark"], 0.02, axis="y", n=20)
        box("desk_side", (15.4, -3.7, 0.0), (0.34, 6.9, 5.0), 0.03, 2, M["walnut"], grain="y")


def rack():
    M = bpy.data.materials
    cx, cy, w, h = RACK
    d, z = 0.86, WALL_Z + 0.43
    with within(None, "furn"):
        fr = [
            box("rack_frame", (cx, cy + h / 2 + 0.11, z), (w + 0.44, 0.22, d + 0.1), 0.03, 3, M["walnut"]),
            box("r", (cx, cy - h / 2 - 0.11, z), (w + 0.44, 0.22, d + 0.1), 0.03, 3, M["walnut"]),
            box("r", (cx - w / 2 - 0.11, cy, z), (0.22, h, d + 0.1), 0.03, 3, M["walnut"], grain="y"),
            box("r", (cx + w / 2 + 0.11, cy, z), (0.22, h, d + 0.1), 0.03, 3, M["walnut"], grain="y"),
            box("r", (cx, cy, WALL_Z + 0.03), (w, h, 0.06), 0, m=M["walnut_dark"]),
        ]
        join("rack_frame", fr)
        n = 18
        pitch = h / n
        shelves = [box("rack_shelves", (cx, cy - h / 2 + i * pitch, z - 0.05), (w, 0.018, d - 0.14), 0.004, 1, M["walnut_dark"]) for i in range(1, n)]
        join("rack_shelves", shelves)
        # luz de cuadro
        lit = [
            cyl("rack_light", (cx, cy + h / 2 + 0.62, WALL_Z + 1.35), 0.13, 4.6, M["brass"], 0.03, axis="x", n=28),
            tube("t", [(cx - 0.9, cy + h / 2 + 0.36, WALL_Z), (cx - 0.9, cy + h / 2 + 0.62, WALL_Z + 0.3), (cx - 0.9, cy + h / 2 + 0.72, WALL_Z + 0.8), (cx - 0.9, cy + h / 2 + 0.64, WALL_Z + 1.35)], 0.035, M["brass"]),
            tube("t", [(cx + 0.9, cy + h / 2 + 0.36, WALL_Z), (cx + 0.9, cy + h / 2 + 0.62, WALL_Z + 0.3), (cx + 0.9, cy + h / 2 + 0.72, WALL_Z + 0.8), (cx + 0.9, cy + h / 2 + 0.64, WALL_Z + 1.35)], 0.035, M["brass"]),
            rbox("t", (cx, cy + h / 2 + 0.42, WALL_Z + 0.03), 2.3, 0.26, 0.06, 0.1, M["brass"], 0.015),
        ]
        join("rack_light", lit)


def knob(name, at, rad, depth, ribs=36, m="knob", mark=True):
    """Mando torneado con moleteado; gira sobre z."""
    M = bpy.data.materials
    r = rad
    k = [lathe(name, at, [(r * 1.06, 0.0), (r * 1.06, 0.03), (r, 0.045), (r * 0.985, depth - 0.03), (r * 0.955, depth - 0.008), (r * 0.9, depth), (r * 0.86, depth - 0.006), (0.0001, depth - 0.012)], M[m], n=64, sharp=25)]
    for i in range(ribs):
        a = 2 * math.pi * i / ribs
        b = box("rib", (at[0] + math.cos(a) * r * 0.995, at[1] + math.sin(a) * r * 0.995, at[2] + 0.045 + (depth - 0.08) / 2), (0.012, r * 0.05, depth - 0.09), 0.003, 1, M[m])
        rot(b, rz=math.degrees(a))
        k.append(b)
    for o in k:
        o["atlas"] = "occl"
    if mark:
        k.append(box("rib", (at[0], at[1] + r * 0.62, at[2] + depth - 0.002), (r * 0.07 + 0.008, r * 0.42, 0.012), 0.002, 1, M["orange"]))
    return join(name, k)


def screw(at, r=0.035):
    M = bpy.data.materials
    s = lathe("screw", at, [(0.0001, 0.012), (r * 0.6, 0.012), (r, 0.004), (r, 0)], M["steel"], n=20)
    b = box("screw", (at[0], at[1], at[2] + 0.0125), (r * 1.3, r * 0.22, 0.004), 0, m=M["black"])
    rot(b, rz=(at[0] * 97) % 180)
    return [s, b]


DW, DH, DD = 4.3, 1.46, 2.75
WELL_Y = 0.88
WELLS = {"A": -1.38, "B": 1.38}


def deck():
    M = bpy.data.materials
    root = empty("deck", DECK)
    with within(root, "furn"):
        face = rbox("deck_face", (0, DH / 2, -0.05), DW, DH, 0.1, 0.03, M["silver"], r=0.012, segs=3)
        cutters = []
        for wx in WELLS.values():
            cutters.append(rbox("c", (wx, WELL_Y, 0), 1.24, 0.94, 0.4, 0.035, M["silver"], r=0))
            cutters.append(rbox("c", (wx, 0.215, 0), 1.24, 0.27, 0.4, 0.02, M["silver"], r=0))
        cutters.append(rbox("c", (0, 0.93, 0.02), 1.36, 0.84, 0.09, 0.03, M["silver"], r=0))
        cut(face, *cutters, r=0.006, segs=2)
        body = [box("deck_body", (0, DH / 2, -0.1 - DD / 2), (DW - 0.06, DH - 0.04, DD - 0.1), 0.02, 2, M["chassis"])]
        # fondo de las pletinas
        cut(body[0], *[box("c", (wx, WELL_Y, -0.2), (1.24, 0.94, 0.62), 0, m=M["black"]) for wx in WELLS.values()],
            *[box("c", (wx, 0.215, -0.2), (1.24, 0.27, 0.5), 0, m=M["black"]) for wx in WELLS.values()])
        for sx in (-1, 1):
            for z in (-0.35, -2.4):
                body.append(cyl("f", (sx * 1.85, -0.03, z), 0.16, 0.1, M["rubber"], 0.015, axis="y", n=28))
        for i in range(22):
            body.append(box("v", (0, DH - 0.018, -0.7 - i * 0.075), (2.6, 0.012, 0.03), 0, m=M["black"]))
        join("deck_body", body)
        rbox("deck_glass", (0, 0.93, -0.028), 1.35, 0.83, 0.012, 0.028, M["glass"], r=0.003)
        sc = []
        for sx in (-1, 1):
            for y in (0.1, DH - 0.1):
                sc += screw((sx * (DW / 2 - 0.08), y, 0))
        join("deck_screws", sc)

        for k, wx in WELLS.items():
            # mecanismo del fondo
            mech = [rbox("mech" + k, (wx, WELL_Y, -0.47), 1.22, 0.92, 0.04, 0.03, M["chassis"], r=0.01)]
            for sx in (-1, 1):
                mech.append(cyl("m", (wx + sx * 0.2125, WELL_Y + 0.02, -0.44), 0.075, 0.03, M["black"], 0.006, n=32))
                mech.append(rbox("m", (wx + sx * 0.52, WELL_Y + 0.05, -0.36), 0.05, 0.6, 0.2, 0.02, M["silver_dark"], r=0.008))
            join("mech" + k, mech)
            for sx, s in ((-1, "L"), (1, "R")):
                sp = [cyl("spindle" + k + s, (wx + sx * 0.2125, WELL_Y + 0.02, -0.33), 0.024, 0.22, M["steel"], 0.006, n=20)]
                for i in range(3):
                    b = box("s", (wx + sx * 0.2125, WELL_Y + 0.02, -0.30), (0.062, 0.011, 0.12), 0.003, 1, M["hub"])
                    rot(b, rz=60 * i)
                    sp.append(b)
                join("spindle" + k + s, sp)
            # cabezal: sube al reproducir
            hd = [box("head" + k, (wx, WELL_Y - 0.375, -0.26), (0.15, 0.09, 0.12), 0.012, 2, M["steel"])]
            hd.append(box("h", (wx, WELL_Y - 0.43, -0.29), (0.8, 0.03, 0.2), 0.008, 2, M["silver_dark"]))
            for sx in (-1, 1):
                hd.append(cyl("h", (wx + sx * 0.23, WELL_Y - 0.385, -0.26), 0.055, 0.09, M["rubber"], 0.006, n=28))
                hd.append(cyl("h", (wx + sx * 0.23, WELL_Y - 0.385, -0.26), 0.014, 0.13, M["steel"], 0.002, n=14))
            join("head" + k, hd)
            # puerta: bisagra abajo
            py, pz = WELL_Y - 0.44, -0.03
            door = empty("door" + k, (wx, py, pz))
            with within(door):
                fr = rbox("doorframe" + k, (0, 0.445, 0.055), 1.2, 0.9, 0.055, 0.045, M["silver_dark"], r=0.012, segs=3)
                cut(fr, rbox("c", (0, 0.462, 0.055), 1.04, 0.70, 0.3, 0.035, M["silver_dark"], r=0), r=0.006)
                rbox("doorglass" + k, (0, 0.462, 0.052), 1.05, 0.71, 0.018, 0.035, M["glass"], r=0.004, atlas="")
                hold = [box("holder" + k, (0, 0.05, -0.09), (1.08, 0.03, 0.2), 0.006, 1, M["black"])]
                for sx in (-1, 1):
                    hold.append(box("h", (sx * 0.535, 0.34, -0.09), (0.03, 0.6, 0.2), 0.006, 1, M["black"]))
                    hold.append(box("h", (sx * 0.47, 0.34, -0.19), (0.13, 0.6, 0.015), 0.004, 1, M["black"]))
                join("holder" + k, hold)
            # teclas
            names = ("rew", "play", "ff", "stop", "pause", "eject") if k == "A" else ("rec", "rew", "play", "ff", "stop", "pause", "eject")
            step = 1.2 / len(names)
            for i, nm in enumerate(names):
                kx = wx - 0.6 + step * (i + 0.5)
                pts = [(-0.14, -0.105), (0.10, -0.105), (0.135, -0.075), (0.115, 0.075), (0.085, 0.105), (-0.14, 0.105)]
                prism(f"key{k}_{nm}", (kx, 0.215, 0.0), [(-z, y) for z, y in reversed(pts)], step - 0.014, M["key_red"] if nm == "rec" else M["key"], r=0.012, segs=3, axis="x")
        # palancas del panel central
        for i, nm in enumerate(("type", "rev", "mon", "dub")):
            x = -0.48 + i * 0.32
            rbox("levslot_" + nm, (x, 0.30, 0.001), 0.2, 0.06, 0.012, 0.028, M["black"], r=0.002)
            lv = [box("lev_" + nm, (x, 0.30, 0.045), (0.05, 0.1, 0.09), 0.012, 3, M["knob"])]
            lv.append(box("l", (x, 0.30, 0.091), (0.008, 0.07, 0.004), 0, m=M["black"]))
            join("lev_" + nm, lv)
        for nm, x in (("A", -0.42), ("B", 0.42)):
            cyl("creset" + nm, (x + (0.17 if nm == "A" else -0.17), 0.62, -0.005), 0.026, 0.05, M["key"], 0.006, n=24)


AW, AH, AD = 4.3, 1.48, 2.95


def amp():
    M = bpy.data.materials
    root = empty("amp", AMP)
    with within(root, "furn"):
        face = rbox("amp_face", (0, AH / 2, -0.06), AW, AH, 0.12, 0.03, M["silver"], r=0.014, segs=3)
        cut(face, rbox("c", (-0.72, 0.93, 0.0), 2.46, 0.78, 0.16, 0.035, M["silver"], r=0), r=0.008)
        body = [box("amp_body", (0, AH / 2, -0.12 - AD / 2), (AW - 0.06, AH - 0.04, AD - 0.12), 0.02, 2, M["chassis"])]
        for sx in (-1, 1):
            for z in (-0.35, -2.5):
                body.append(cyl("f", (sx * 1.85, -0.03, z), 0.18, 0.1, M["rubber"], 0.015, axis="y", n=28))
        join("amp_body", body)
        # fondo de los vúmetros, un pelo por delante del hueco del frontal, que acaba en -0.08: al ras parpadeaban
        well = box("meter_box", (-0.72, 0.93, -0.127), (2.46, 0.78, 0.1), 0, m=M["black"])
        rbox("meter_glass", (-0.72, 0.93, -0.012), 2.44, 0.76, 0.014, 0.033, M["glass"], r=0.003, atlas="")
        sc = []
        for sx in (-1, 1):
            for y in (0.1, AH - 0.1):
                sc += screw((sx * (AW / 2 - 0.08), y, 0))
        join("amp_screws", sc)
        lathe("vol_ring", (1.38, 0.86, 0), [(0.50, 0.0), (0.50, 0.012), (0.475, 0.022), (0.46, 0.012), (0.46, 0.0)], M["silver_dark"], n=72)
        knob("knob_vol", (1.38, 0.86, 0.0), 0.40, 0.34, 72)
        for nm, x in (("bass", -0.62), ("treble", -0.12), ("bal", 0.38)):
            knob("knob_" + nm, (x, 0.27, 0.0), 0.115, 0.2, 26)
        rbox("amp_power", (-1.78, 0.27, 0.03), 0.34, 0.18, 0.12, 0.03, M["key"], r=0.014, segs=3)
        cyl("jack", (-1.28, 0.27, 0.005), 0.055, 0.02, M["steel"], 0.005, n=28)
        cyl("jackhole", (-1.28, 0.27, 0.011), 0.033, 0.02, M["black"], 0, n=24)


def speakers():
    M = bpy.data.materials
    w, h, d = 2.3, 4.05, 2.2
    for i, x in enumerate(SPK):
        s = "LR"[i]
        root = empty("speaker" + s, (x, 0, 0.35))
        with within(root, "furn"):
            cab = box("spk_cab" + s, (0, h / 2 + 0.05, -d / 2), (w, h, d), 0.035, 3, M["walnut"], grain="y")
            cut(cab, box("c", (0, h / 2 + 0.05, 0), (w - 0.24, h - 0.24, 0.16), 0, m=M["black"]), r=0.0, grain="y")
            box("spk_baffle" + s, (0, h / 2 + 0.05, -0.095), (w - 0.25, h - 0.25, 0.04), 0, m=M["black"])
            wy, ty = 1.35, 3.12
            ring = [
                lathe("spk_rings" + s, (0, wy, -0.075), [(0.99, 0), (0.99, 0.035), (0.96, 0.05), (0.88, 0.05), (0.86, 0.02), (0.86, 0)], M["silver_dark"], n=64),
                lathe("r", (0, ty, -0.075), [(0.42, 0), (0.42, 0.03), (0.40, 0.045), (0.22, 0.03), (0.2, 0.0)], M["silver_dark"], n=48),
                lathe("r", (0.68, 2.55, -0.075), [(0.26, 0), (0.26, 0.03), (0.22, 0.03), (0.19, -0.02), (0.19, -0.015)], M["black"], n=36),
            ]
            for a in range(6):
                t = math.radians(60 * a + 30)
                ring += screw((math.cos(t) * 0.925, wy + math.sin(t) * 0.925, -0.03), 0.032)
            for a in range(4):
                t = math.radians(90 * a + 45)
                ring += screw((math.cos(t) * 0.34, ty + math.sin(t) * 0.34, -0.045), 0.024)
            join("spk_rings" + s, ring)
            sur = [(0.86, 0.0)] + [(0.79 + 0.07 * math.cos(a), 0.06 * math.sin(a)) for a in [i * math.pi / 10 for i in range(11)]] + [(0.72, 0.0)]
            lathe("spk_surround" + s, (0, wy, -0.055), sur, M["rubber"], n=64)
            cone = [lathe("spk_cone" + s, (0, wy, -0.055), [(0.725, 0.0), (0.60, -0.075), (0.45, -0.15), (0.27, -0.215)], M["cone"], n=64)]
            cone.append(lathe("c", (0, wy, -0.055), [(0.285, -0.215), (0.26, -0.165), (0.2, -0.13), (0.1, -0.108), (0.0001, -0.1)], M["black"], n=48))
            join("spk_cone" + s, cone)
            lathe("spk_dome" + s, (0, ty, -0.06), [(0.2, 0.0), (0.185, 0.045), (0.14, 0.09), (0.07, 0.115), (0.0001, 0.122)], M["dome"], n=36)
            rbox("spk_badge" + s, (-0.66, 0.36, -0.068), 0.5, 0.12, 0.016, 0.01, M["silver"], r=0.003)
            for sx in (-1, 1):
                for z in (-0.3, -1.9):
                    cyl("spk_foot", (sx * 0.9, 0.02, z), 0.12, 0.06, M["rubber"], 0, axis="y", n=16)


def television():
    M = bpy.data.materials
    root = empty("tv", TV)
    W, H = 3.9, 3.35
    cy = H / 2 + 0.16
    with within(root, "furn"):
        shell = rbox("tv_shell", (0, cy, -1.1), W, H, 2.2, 0.42, M["tvshell"], r=0.09, segs=5, n=14)
        cut(shell, rbox("c", (0, cy, 0.02), W - 0.26, H - 0.26, 0.24, 0.32, M["tvshell"], r=0, n=14), rbox("c", (-0.36, cy + 0.06, 0), 2.8, 2.2, 1.4, 0.2, M["tvshell"], r=0), r=0.02, segs=3)
        back = rbox("tv_back", (0, cy + 0.05, -2.35), W * 0.72, H * 0.72, 0.7, 0.4, M["tvface"], r=0.12, segs=4)
        sx, sy = -0.36, cy + 0.06
        face = rbox("tv_face", (0, cy, -0.09), W - 0.27, H - 0.27, 0.1, 0.31, M["tvface"], r=0.015, n=14)
        cut(face, rbox("c", (sx, sy, 0), 2.66, 2.06, 0.6, 0.24, M["tvface"], r=0, n=12), r=0.035, segs=4)
        # embudo negro tras la máscara
        fun = rbox("tv_mask", (sx, sy, -0.15), 2.74, 2.14, 0.1, 0.27, M["black"], r=0)
        cut(fun, rbox("c", (sx, sy, 0), 2.60, 2.0, 0.6, 0.23, M["black"], r=0, n=12), r=0.012)
        # tubo abombado
        n = 28
        bm = bmesh.new()
        uvl = bm.loops.layers.uv.new("UVMap")
        w2, h2 = 1.345, 1.045
        grid = [[bm.verts.new(V((u * 2 - 1) * w2, (v * 2 - 1) * h2, -0.13 * ((u * 2 - 1) ** 2 + 0.75 * (v * 2 - 1) ** 2))) for u in [i / n for i in range(n + 1)]] for v in [j / n for j in range(n + 1)]]
        for j in range(n):
            for i in range(n):
                f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
                for l, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                    l[uvl].uv = (a / n, b / n)
        scr = _screen(bm, M["screen"], (sx, sy, -0.045))
        cx = 1.43
        rbox("tv_panel", (cx, cy, -0.035), 0.66, 2.5, 0.03, 0.06, M["silver_dark"], r=0.008)
        knob("tv_ch", (cx, cy + 0.82, -0.02), 0.235, 0.2, 10, "tvknob")
        knob("tv_color", (cx, cy + 0.22, -0.02), 0.13, 0.15, 20, "tvknob")
        knob("tv_gain", (cx, cy - 0.16, -0.02), 0.13, 0.15, 20, "tvknob")
        grl = []
        for i in range(9):
            grl.append(box("tv_grille", (cx, cy - 0.48 - i * 0.055, -0.02), (0.46, 0.022, 0.012), 0.004, 1, M["black"]))
        join("tv_grille", grl)
        rbox("tv_power", (cx, cy - 1.08, 0.0), 0.3, 0.14, 0.09, 0.03, M["key_red"], r=0.012, segs=3)
        ft = [box("tv_feet", (s * 1.3, 0.08, -1.0), (0.35, 0.17, 1.7), 0.03, 2, M["black"]) for s in (-1, 1)]
        join("tv_feet", ft)
        ant = [lathe("tv_antenna", (0, cy + H / 2 - 0.02, -1.2), [(0.42, 0), (0.4, 0.08), (0.25, 0.16), (0.0001, 0.19)], M["black"], axis="y", n=36)]
        for s, l, a in ((-1, 3.0, 27), (1, 2.5, 34)):
            dx, dy = math.sin(math.radians(a)) * s, math.cos(math.radians(a))
            b0 = (s * 0.1, cy + H / 2 + 0.12, -1.2)
            mid = (b0[0] + dx * l * 0.5, b0[1] + dy * l * 0.5, -1.25)
            end = (b0[0] + dx * l, b0[1] + dy * l, -1.3)
            ant.append(tube("a", [b0, mid], 0.026, M["steel"], res=1))
            ant.append(tube("a", [mid, end], 0.016, M["steel"], res=1))
            ant.append(lathe("a", end, [(0.0001, -0.03), (0.03, -0.015), (0.03, 0.015), (0.0001, 0.03)], M["steel"], axis="y", n=14))
        join("tv_antenna", ant)


def _screen(bm, m, at):
    me = bpy.data.meshes.new("tv_screen")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("tv_screen", me)
    import kit
    kit._place(ob, "", at)
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def walkman():
    """Origen en el centro; frente a +z. Se coge con la mano, no lleva mapa de luz."""
    M = bpy.data.materials
    w, h, d = 0.94, 1.40, 0.36
    root = empty("walkman", (0.75, 0.19, 1.95))
    with within(root, ""):
        b = rbox("wm_body", (0, 0, -0.03), w, h, d - 0.06, 0.07, M["wmblue"], r=0.02, segs=3)
        cut(b, rbox("c", (-0.07, 0.10, 0.09), 0.70, 1.06, 0.36, 0.03, M["wmblue"], r=0), r=0.006)
        mech = [rbox("wm_mech", (-0.07, 0.10, -0.095), 0.69, 1.05, 0.02, 0.02, M["chassis"], r=0.003)]
        join("wm_mech", mech)
        for sy, s in ((1, "L"), (-1, "R")):
            sp = [cyl("wm_spindle" + s, (-0.05, 0.10 + sy * 0.2125, -0.02), 0.024, 0.16, M["steel"], 0.006, n=20)]
            for i in range(3):
                bb = box("s", (-0.05, 0.10 + sy * 0.2125, 0.0), (0.062, 0.011, 0.09), 0.003, 1, M["silver_dark"])
                rot(bb, rz=60 * i)
                sp.append(bb)
            join("wm_spindle" + s, sp)
        strip = [rbox("wm_strip", (0, -0.565, 0.125), w - 0.06, 0.2, 0.02, 0.02, M["wmsilver"], r=0.004)]
        strip.append(box("s", (0.375, 0.1, 0.125), (0.125, 1.06, 0.02), 0.005, 1, M["wmsilver"]))
        join("wm_strip", strip)
        door = empty("wm_door", (-0.42, 0.10, 0.10))
        with within(door):
            fr = rbox("wm_doorframe", (0.35, 0, 0.045), 0.72, 1.08, 0.06, 0.04, M["wmsilver"], r=0.014, segs=3)
            cut(fr, rbox("c", (0.35, 0.0, 0.045), 0.40, 0.72, 0.3, 0.04, M["wmsilver"], r=0), r=0.006)
            rbox("wm_doorglass", (0.35, 0, 0.045), 0.41, 0.73, 0.02, 0.04, M["glass"], r=0.003)
        for i, nm in enumerate(("play", "stop", "rew", "ff", "eject")):
            y = 0.52 - i * 0.205
            rbox("wm_" + nm, (0.435, y, 0.10), 0.1, 0.17, 0.14, 0.02, M["orange"] if nm == "play" else M["silver_dark"], r=0.014, segs=3)
        vol = [rbox("wm_vol", (0.18, -0.565, 0.145), 0.06, 0.13, 0.05, 0.015, M["black"], r=0.008)]
        join("wm_vol", vol)
        cyl("wm_jack", (-0.36, 0.71, 0.0), 0.04, 0.03, M["steel"], 0.004, axis="y", n=20)
        cyl("wm_led", (-0.38, -0.565, 0.135), 0.018, 0.02, M["key_red"], 0.004, n=16)
    # auriculares, apoyados en el tablero
    hp = empty("headphones", (3.85, 0.0, 1.85))
    with within(hp, ""):
        r = 0.78
        arc = [(math.cos(a) * r, 0.16, -math.sin(a) * r * 1.05) for a in [math.pi * i / 12 for i in range(13)]]
        parts = [tube("hp", arc, 0.022, M["steel"], n=8)]
        for s in (-1, 1):
            parts.append(tube("h", [(s * r, 0.16, 0), (s * r * 0.99, 0.17, 0.2), (s * r * 0.95, 0.19, 0.38)], 0.02, M["black"], n=8))
            parts.append(lathe("h", (s * r * 0.86, 0.2, 0.42), [(0.0001, -0.07), (0.17, -0.07), (0.225, -0.04), (0.235, 0.0), (0.225, 0.035), (0.0001, 0.05)], M["foam"], axis="x", n=36))
            parts.append(lathe("h", (s * r * 0.99, 0.2, 0.42), [(0.0001, -0.03), (0.15, -0.03), (0.16, 0.0), (0.14, 0.03), (0.0001, 0.035)], M["black"], axis="x", n=32))
        join("hp", parts)
    tube("hp_cable", [(x + 1.6, y, z) for x, y, z in ((1.58, 0.12, 2.3), (1.45, 0.02, 2.6), (1.0, 0.018, 2.72), (0.3, 0.018, 2.6), (-0.15, 0.018, 2.3), (-0.1, 0.02, 1.5), (0.1, 0.03, 1.05), (0.39, 0.15, 1.08), (0.39, 0.19, 1.22))], 0.014, M["black"], atlas="", n=8, res=10)


def bench():
    M = bpy.data.materials
    x, _, z = MAT
    with within(None, "furn"):
        rbox("cutmat", (x, 0.012, z), 5.2, 3.6, 0.024, 0.09, M["mat_green"], r=0.006, axis="y")
        # bote de rotuladores
        lathe("pencup", (8.45, 0, -1.7), [(0.0001, 0.02), (0.36, 0.0), (0.38, 0.02), (0.40, 1.02), (0.385, 1.05), (0.365, 1.03), (0.35, 0.06), (0.0001, 0.05)], M["ceramic"], axis="y", n=48)
        # cinta adhesiva decorada
        for i, (mm, px, pz, rr, hh) in enumerate((("tape_a", 9.75, -1.85, 0.30, 0.15), ("tape_b", 10.3, -2.0, 0.30, 0.15), ("tape_c", 9.8, -1.88, 0.27, 0.12))):
            y = 0.0 if i < 2 else 0.15
            lathe("washi%d" % i, (px, y, pz), [(rr * 0.72, 0.002), (rr, 0.002), (rr, hh), (rr * 0.72, hh), (rr * 0.72, 0.002)], M[mm], axis="y", n=48)
            lathe("washicore%d" % i, (px, y, pz), [(rr * 0.66, 0.0), (rr * 0.72, 0.0), (rr * 0.72, hh + 0.003), (rr * 0.66, hh + 0.003), (rr * 0.66, 0.0)], M["paper"], axis="y", n=48)
        # rotuladora
        dy = [rbox("dymo_body", (14.15, 0.17, 0.75), 0.62, 1.55, 0.3, 0.2, M["dymo"], r=0.05, segs=4, axis="y")]
        dy.append(cyl("d", (14.15, 0.37, 0.28), 0.46, 0.12, M["black"], 0.03, axis="y", n=48))
        dy.append(cyl("d", (14.15, 0.44, 0.28), 0.17, 0.06, M["dymo"], 0.02, axis="y", n=32))
        for i in range(24):
            a = 2 * math.pi * i / 24
            b = box("d", (14.15 + math.cos(a) * 0.455, 0.37, 0.28 + math.sin(a) * 0.455), (0.03, 0.12, 0.05), 0.008, 1, M["black"])
            rot(b, ry=-math.degrees(a))
            dy.append(b)
        dy.append(rbox("d", (14.15, 0.05, -0.62), 0.16, 0.5, 0.012, 0.01, M["key_red"], r=0.002, axis="y"))
        join("dymo_body", dy)
        # taza
        mg = [lathe("mug", (7.35, 0, -1.55), [(0.0001, 0.02), (0.33, 0.0), (0.37, 0.03), (0.40, 0.2), (0.405, 0.86), (0.395, 0.89), (0.375, 0.87), (0.37, 0.2), (0.3, 0.07), (0.0001, 0.06)], M["ceramic"], axis="y", n=48)]
        mg.append(tube("m", [(7.35 - 0.38, 0.72, -1.5), (7.35 - 0.62, 0.74, -1.42), (7.35 - 0.68, 0.48, -1.4), (7.35 - 0.56, 0.24, -1.44), (7.35 - 0.38, 0.22, -1.5)], 0.055, M["ceramic"], n=12))
        mg.append(cyl("m", (7.35, 0.72, -1.55), 0.37, 0.01, M["cloth"], 0, axis="y", n=40))
        join("mug", mg)
    # prototipo de rotulador: punta en el origen, cuerpo hacia +y
    root = empty("marker", (0, 0, 40))
    with within(root, ""):
        lathe("marker_body", (0, 0, 0), [(0.052, 0.2), (0.075, 0.24), (0.075, 1.24), (0.068, 1.28), (0.0001, 1.285)], M["black"], axis="y", n=28)
        lathe("marker_band", (0, 0, 0), [(0.0765, 0.30), (0.0765, 0.46), (0.0755, 0.462), (0.0755, 0.30)], M["orange"], axis="y", n=28)
        lathe("marker_end", (0, 0, 0), [(0.0765, 1.18), (0.0765, 1.29), (0.06, 1.31), (0.0001, 1.31)], M["orange"], axis="y", n=28)
        lathe("marker_tip", (0, 0, 0), [(0.0001, 0.0), (0.012, 0.008), (0.024, 0.06), (0.026, 0.12), (0.05, 0.15), (0.052, 0.2)], M["orange"], axis="y", n=20)
    root = empty("markercap", (0, 0, 41))
    with within(root, ""):
        lathe("cap", (0, 0, 0), [(0.0001, 0.0), (0.066, 0.0), (0.08, 0.03), (0.084, 0.56), (0.079, 0.57), (0.076, 0.55)], M["orange"], axis="y", n=28)


def decor():
    M = bpy.data.materials
    with within(None, "furn"):
        # caja de zapatos: por aquí entra la música
        bx, bz, w, d, h = -9.1, 1.35, 2.7, 1.75, 1.05
        s = [box("musicbox", (bx, 0.03, bz), (w, 0.05, d), 0.006, 1, M["card"])]
        s.append(box("b", (bx, h / 2, bz + d / 2), (w, h, 0.05), 0.008, 1, M["card"]))
        s.append(box("b", (bx, h / 2, bz - d / 2), (w, h, 0.05), 0.008, 1, M["card"]))
        s.append(box("b", (bx - w / 2, h / 2, bz), (0.05, h, d), 0.008, 1, M["card"]))
        s.append(box("b", (bx + w / 2, h / 2, bz), (0.05, h, d), 0.008, 1, M["card"]))
        join("musicbox", s)
        # reloj
        lathe("clock", (5.35, 7.1, WALL_Z), [(1.02, 0), (1.05, 0.1), (1.05, 0.2), (0.99, 0.24), (0.95, 0.2), (0.94, 0.1), (0.94, 0.0)], M["steel"], n=72)
        cyl("clock_face", (5.35, 7.1, WALL_Z + 0.06), 0.95, 0.08, M["clockface"], 0, n=64)
        # cuadros
        for nm, x, y, fw, fh in (("frame1", -10.6, 6.4, 4.0, 5.6), ("frame2", 16.55, 6.6, 2.7, 3.6)):
            f = box(nm, (x, y, WALL_Z + 0.09), (fw, fh, 0.18), 0.015, 2, M["frame"])
            cut(f, box("c", (x, y, WALL_Z + 0.15), (fw - 0.26, fh - 0.26, 0.2), 0, m=M["frame"]))
            p = box(nm + "_art", (x, y, WALL_Z + 0.055), (fw - 0.24, fh - 0.24, 0.02), 0, m=M["poster"])
            uv = p.data.uv_layers["UVMap"]
            for li, lp in enumerate(p.data.loops):
                c = p.data.vertices[lp.vertex_index].co
                uv.data[li].uv = (c.x / (fw - 0.24) + 0.5, c.z / (fh - 0.24) + 0.5)
        # manual de instrucciones
        man = rbox("manual", (6.0, 0.035, 2.0), 1.05, 1.5, 0.05, 0.01, M["paper"], r=0.004, axis="y")
        rot(man, ry=9)
        uv = man.data.uv_layers["UVMap"]
        for li, lp in enumerate(man.data.loops):
            c = man.data.vertices[lp.vertex_index].co
            uv.data[li].uv = (c.x / 1.05 + 0.5, c.y / 1.5 + 0.5)
    lid = empty("musiclid", (-9.1, 1.07, 0.47))
    with within(lid, "furn"):
        l = [box("musiclid_m", (0, 0.13, 0.89), (2.82, 0.05, 1.87), 0.008, 1, M["card"])]
        for (cx, cz, sx, sz) in ((0, 1.81, 2.82, 0.04), (0, -0.03, 2.82, 0.04), (-1.4, 0.89, 0.04, 1.87), (1.4, 0.89, 0.04, 1.87)):
            l.append(box("l", (cx, -0.02, cz), (sx, 0.3, sz), 0.008, 1, M["card"]))
        join("musiclid_m", l)


def imported():
    """Planta y flexo de Poly Haven (CC0)."""
    def load(name, prefix, at, scale, ry, atlas):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, "src-assets", name, name + ".gltf"))
        new = [o for o in bpy.data.objects if o not in before]
        meshes = [o for o in new if o.type == "MESH"]
        bpy.context.view_layer.update()
        for o in meshes:
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
        for o in new:
            if o.type != "MESH":
                bpy.data.objects.remove(o)
        bpy.ops.object.select_all(action="DESELECT")
        for o in meshes:
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        if len(meshes) > 1:
            bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active
        ob.name = prefix
        ob.scale = (scale,) * 3
        ob.rotation_mode = "XYZ"
        ob.rotation_euler = (0, 0, math.radians(ry))
        ob.location = V(*at)
        ob["atlas"] = atlas
        for i, m in enumerate(ob.data.materials):
            m.name = f"ph_{prefix}_{i}"
        uvs = ob.data.uv_layers
        uvs[0].name = "UVMap"
        d = ob.dimensions
        print("IMPORT", name, [round(v, 2) for v in d], [m.name for m in ob.data.materials], len(ob.data.polygons))
        return ob

    load("potted_plant_02", "plant", (-8.95, 0, -1.35), 5.6, 20, "occl")
    load("desk_lamp_arm_01", "lamp", (14.25, 0, -0.95), 10, 112, "occl")


def build():
    materials()
    mat("hub", (0.85, 0.84, 0.8), 0.45)
    architecture()
    cabinet()
    rack()
    deck()
    amp()
    speakers()
    television()
    walkman()
    bench()
    decor()
    imported()

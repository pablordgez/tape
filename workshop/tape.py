"""La cinta y su caja. Origen en el centro; cara A mirando a +z.

Cassette: 100.4 x 63.8 x 12 mm. Caja: 70 x 109 x 17 mm (en vertical, lomo a la izquierda)."""
import math
from kit import *

HUB_X, HUB_Y = 0.2125, 0.02


def materials():
    mat("shell", (0.08, 0.08, 0.09), 0.38)
    mat("shell_window", (0.8, 0.85, 0.9), 0.1)
    mat("hub", (0.85, 0.84, 0.8), 0.45)
    mat("steel", (0.75, 0.75, 0.76), 0.28, 1)
    mat("copper", (0.7, 0.4, 0.2), 0.3, 1)
    mat("felt", (0.65, 0.55, 0.4), 0.95)
    mat("label", (0.9, 0.88, 0.82), 0.7)
    mat("dark", (0.02, 0.02, 0.022), 0.6)
    mat("case_clear", (0.9, 0.93, 0.95), 0.08)
    mat("case_tray", (0.05, 0.05, 0.055), 0.3)
    mat("tapefilm", (0.09, 0.05, 0.035), 0.25)


def cassette():
    M = bpy.data.materials
    root = empty("cassette")
    with within(root):
        body = rbox("shell", (0, 0, 0), 1.004, 0.638, 0.087, 0.03, M["shell"], r=0.008)
        trap = prism("trap", (0, -0.2525, 0), [(-0.355, -0.0665), (0.355, -0.0665), (0.325, 0.0665), (-0.325, 0.0665)], 0.118, M["shell"], r=0.007)
        # hueco interior: se ve por la ventana y en las carcasas translúcidas
        hollow = rbox("h", (0, 0.03, 0), 0.94, 0.52, 0.062, 0.05, M["shell"], r=0)
        cutters = [hollow]
        for sx in (-1, 1):
            cutters.append(cyl("c", (sx * HUB_X, HUB_Y, 0), 0.056, 0.3, M["shell"], n=40))
            cutters.append(cyl("c", (sx * 0.105, -0.262, 0), 0.026, 0.3, M["shell"], n=20))
            cutters.append(cyl("c", (sx * 0.245, -0.275, 0), 0.019, 0.3, M["shell"], n=20))
            cutters.append(box("c", (sx * 0.43, 0.319, 0.01), (0.055, 0.03, 0.05), 0, m=M["shell"]))
        # ventana
        cutters.append(rbox("c", (0, HUB_Y, 0), 0.215, 0.125, 0.3, 0.02, M["shell"], r=0))
        # rebaje de la etiqueta en ambas caras
        for sz in (-1, 1):
            cutters.append(rbox("c", (0, 0.062, sz * 0.0435), 0.912, 0.435, 0.005, 0.025, M["shell"], r=0))
        cut(body, *cutters, r=0.0025, segs=2, angle=60)
        slots = [cyl("c", (sx * 0.105, -0.262, 0), 0.026, 0.3, M["shell"], n=20) for sx in (-1, 1)]
        slots += [cyl("c", (sx * 0.245, -0.275, 0), 0.019, 0.3, M["shell"], n=20) for sx in (-1, 1)]
        slots.append(rbox("c", (0, 0.03, 0), 0.94, 0.52, 0.062, 0.05, M["shell"], r=0))
        # ventanas del canto por donde asoma la cinta
        slots.append(box("c", (0, -0.32, 0), (0.15, 0.07, 0.066), 0, m=M["shell"]))
        for sx in (-1, 1):
            slots.append(box("c", (sx * 0.15, -0.32, 0), (0.09, 0.07, 0.066), 0, m=M["shell"]))
            slots.append(box("c", (sx * 0.29, -0.32, 0), (0.075, 0.07, 0.066), 0, m=M["shell"]))
        cut(trap, *slots, r=0.002, segs=1, angle=60)
        lines = []
        for sz in (-1, 1):
            for i in range(5):
                lines.append(box("ridge", (0, -0.298 + i * 0.006, sz * 0.0592), (0.16, 0.0022, 0.0012), 0, m=M["shell"]))
        shell = join("shell", [body, trap, *lines])

        rbox("shell_window", (0, HUB_Y, 0), 0.214, 0.124, 0.084, 0.02, M["shell_window"], r=0.002)
        for sx, n in ((-1, "hubL"), (1, "hubR")):
            ring = lathe(n, (sx * HUB_X, HUB_Y, 0), [(0.041, -0.041), (0.052, -0.041), (0.054, -0.038), (0.054, -0.024), (0.108, -0.022), (0.108, 0.022), (0.054, 0.024), (0.054, 0.038), (0.052, 0.041), (0.041, 0.041), (0.041, -0.041)], M["hub"], n=48)
            parts = [ring]
            for i in range(6):
                a = math.radians(60 * i + 30)
                t = box("t", (sx * HUB_X + math.cos(a) * 0.035, HUB_Y + math.sin(a) * 0.035, 0), (0.018, 0.0095, 0.066), 0.002, 1, M["hub"])
                rot(t, rz=60 * i + 30)
                parts.append(t)
            clip = box("t", (sx * HUB_X, HUB_Y + 0.1, 0), (0.05, 0.02, 0.0445), 0.003, 1, M["felt"])
            parts.append(clip)
            join(n, parts)
        screws = []
        for x, y in ((-0.462, 0.28), (0.462, 0.28), (-0.462, -0.28), (0.462, -0.28), (0, -0.236)):
            z = 0.059 if x == 0 else 0.0435
            s = lathe("s", (x, y, z), [(0.0001, 0.0005), (0.01, 0.0005), (0.017, 0.004), (0.0205, 0.0035), (0.0215, 0.0)], M["steel"], n=20)
            screws.append(s)
            for a in (0, 90):
                b = box("s", (x, y, z + 0.0012), (0.02, 0.0045, 0.0016), 0, m=M["dark"])
                rot(b, rz=a + 20 + x * 50)
                screws.append(b)
        join("screws", screws)
        guts = [box("guts", (0, -0.285, -0.004), (0.1, 0.03, 0.03), 0.004, 1, M["felt"])]
        guts.append(box("g", (0, -0.268, 0), (0.17, 0.004, 0.05), 0, m=M["copper"]))
        for sx in (-1, 1):
            guts.append(cyl("g", (sx * 0.43, -0.262, 0), 0.028, 0.05, M["hub"], 0.003, n=24))
        guts.append(box("g", (0, -0.301, 0), (0.86, 0.002, 0.038), 0, m=M["tapefilm"]))
        join("guts", guts)
        # etiquetas: plano con el hueco de los carretes; UV 0..1 sobre 0.9 x 0.425
        for side, name in ((1, "labelA"), (-1, "labelB")):
            lab = rbox(name, (0, 0.062, side * 0.0424), 0.9, 0.425, 0.0012, 0.022, M["label"], r=0)
            cut(lab, rbox("c", (0, HUB_Y, side * 0.0424), 0.60, 0.165, 0.1, 0.08, M["label"], r=0, n=16))
            uv = lab.data.uv_layers["UVMap"]
            for li, loop in enumerate(lab.data.loops):
                c = lab.data.vertices[loop.vertex_index].co
                u = c.x / 0.9 + 0.5
                uv.data[li].uv = (u if side > 0 else 1 - u, c.z / 0.425 + 0.5)
    return root


W, H, T, t = 0.70, 1.09, 0.17, 0.0125


def case():
    M = bpy.data.materials
    root = empty("case")
    with within(root):
        hinge = (-W / 2 + 0.02, 0, -T / 2 + 0.02)
        lid = empty("lid", hinge)
    with within(lid):
        o = hinge

        def at(x, y, z):
            return (x - o[0], y - o[1], z - o[2])

        parts = [
            box("lid_clear", at(0, 0, T / 2 - t / 2), (W, H, t), 0.004, 2, M["case_clear"]),
            box("p", at(-W / 2 + t / 2, 0, 0.004), (t, H, T - 0.012), 0.004, 2, M["case_clear"]),
        ]
        for sy in (-1, 1):
            # paredes cortas de la solapa, con su curva de bisagra
            pts = [(-W / 2, -T / 2 + 0.01), (-W / 2 + 0.05, -T / 2 + 0.01), (-W / 2 + 0.17, 0.0), (-W / 2 + 0.2, T / 2 - 0.004), (-W / 2, T / 2 - 0.004)]
            p = prism("p", at(0, sy * (H / 2 - t / 2), 0), [(x, -z) for x, z in pts], t, M["case_clear"], axis="y", sm=False)
            parts.append(p)
        # pestañas interiores que sujetan la carátula
        for sy in (-1, 1):
            parts.append(box("p", at(0.12, sy * (H / 2 - 0.03), T / 2 - t - 0.012), (0.14, 0.03, 0.004), 0.001, 1, M["case_clear"]))
        join("lid_clear", parts)
    with within(root):
        z0 = -T / 2 + t / 2
        tray = [box("tray", (0.012, 0, z0), (W - 0.026, H - 0.03, t), 0.004, 2, M["case_tray"])]
        tray.append(box("p", (W / 2 - t / 2, 0, -0.007), (t, H - 0.03, T - 0.018), 0.004, 2, M["case_tray"]))
        for sy in (-1, 1):
            tray.append(box("p", (0.10, sy * (H / 2 - 0.022), -0.007), (W - 0.21, t, T - 0.018), 0.004, 2, M["case_tray"]))
        for sy in (-1, 1):
            # postes que frenan los carretes
            y = sy * HUB_X
            tray.append(lathe("p", (HUB_Y, y, 0), [(0.001, 0.03), (0.024, 0.03), (0.028, 0.024), (0.03, -T / 2 + t), (0.045, -T / 2 + t)], M["case_tray"], n=28))
            for i in range(3):
                b = box("p", (HUB_Y, y, -0.02), (0.075, 0.009, 0.085), 0.002, 1, M["case_tray"])
                rot(b, rz=60 * i)
                tray.append(b)
        join("tray", tray)
        rbox("case_lo", (0, 0, 0), W, H, T, 0.006, M["case_clear"], r=0.006, n=2)
    return root


def build():
    materials()
    cassette()
    case()

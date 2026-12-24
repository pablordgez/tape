"""Utilidades de modelado. Todo se escribe en coordenadas de la habitación:
x derecha, y arriba, z hacia quien mira; 1 unidad = 10 cm. V() traduce a Blender."""
import bpy, bmesh, math
from mathutils import Vector


def V(x, y, z):
    return Vector((x, -z, y))


ACTIVE = {"atlas": None, "parent": None}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color=(0.5, 0.5, 0.5), rough=0.6, metal=0.0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def _place(ob, atlas, origin=None):
    bpy.context.scene.collection.objects.link(ob)
    if origin:
        ob.location = V(*origin)
    ob["atlas"] = atlas if atlas is not None else (ACTIVE["atlas"] or "")
    if ACTIVE["parent"]:
        ob.parent = ACTIVE["parent"]


def _link(name, bm, material, atlas, origin):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    _place(ob, atlas, origin)
    if material:
        me.materials.append(material if not isinstance(material, str) else bpy.data.materials[material])
    return ob


def empty(name, at=(0, 0, 0)):
    ob = bpy.data.objects.new(name, None)
    _place(ob, "", at)
    return ob


def apply_mods(ob):
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    ob.modifiers.clear()
    old = ob.data
    ob.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)


def bevel(ob, w, segs=3, angle=30):
    if w <= 0:
        return ob
    m = ob.modifiers.new("b", "BEVEL")
    m.width = w
    m.segments = segs
    m.limit_method = "ANGLE"
    m.angle_limit = math.radians(angle)
    m.use_clamp_overlap = True
    apply_mods(ob)
    return ob


def smooth(ob, angle=35):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    a = math.radians(angle)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > a)
    bm.to_mesh(ob.data)
    bm.free()
    m = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
    m.keep_sharp = True
    m.weight = 80
    apply_mods(ob)
    return ob


def boxuv(ob, scale=10.0, grain="x"):
    """UV por proyección cúbica a escala real; grain indica el eje de la veta (u)."""
    me = ob.data
    uv = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
    loc = ob.location
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co + loc
            x, y, z = c.x, c.z, -c.y
            if ax == 0:
                a, b = z, y
            elif ax == 1:
                a, b = x, y
            else:
                a, b = x, z
            if grain == "y":
                a, b = b, a
            uv.data[li].uv = (a / scale, b / scale)
    return ob


def box(name, at, size, r=0.02, segs=3, m=None, atlas=None, uv=10.0, grain="x", origin=None):
    """Caja biselada centrada en `at`. `origin` fija el pivote (coordenadas del padre)."""
    o = origin or at
    d = V(at[0] - o[0], at[1] - o[1], at[2] - o[2])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[2], v.co.z * size[1])) + d
    ob = _link(name, bm, m, atlas, o)
    bevel(ob, r, segs)
    smooth(ob)
    boxuv(ob, uv, grain)
    return ob


def rrect(w, h, r, n=8):
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4)
    if r <= 1e-5:
        return [(w / 2, h / 2), (-w / 2, h / 2), (-w / 2, -h / 2), (w / 2, -h / 2)]
    pts = []
    for cx, cy, a0 in (
        (w / 2 - r, h / 2 - r, 0),
        (-w / 2 + r, h / 2 - r, 90),
        (-w / 2 + r, -h / 2 + r, 180),
        (w / 2 - r, -h / 2 + r, 270),
    ):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def _axis(axis, a, b, d):
    if axis == "z":
        return (a, b, d)
    if axis == "y":
        return (a, d, -b)
    return (d, b, -a)


def prism(name, at, pts, depth, m=None, r=0.0, segs=2, atlas=None, axis="z", uv=10.0, grain="x", origin=None, angle=40, sm=True):
    """Extruye un polígono 2D (x,y) `depth` centrado en `at`, a lo largo de `axis`."""
    o = origin or at
    off = (at[0] - o[0], at[1] - o[1], at[2] - o[2])
    bm = bmesh.new()

    def P(a, b, d):
        q = _axis(axis, a, b, d)
        return V(q[0] + off[0], q[1] + off[1], q[2] + off[2])

    lo = [bm.verts.new(P(a, b, -depth / 2)) for a, b in pts]
    hi = [bm.verts.new(P(a, b, depth / 2)) for a, b in pts]
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    n = len(pts)
    for i in range(n):
        bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = _link(name, bm, m, atlas, o)
    bevel(ob, r, segs, angle)
    if sm:
        smooth(ob)
    boxuv(ob, uv, grain)
    return ob


def rbox(name, at, w, h, depth, cr, m=None, r=0.01, axis="z", n=8, **k):
    """Prisma de esquinas redondeadas (cr) con canto biselado (r)."""
    return prism(name, at, rrect(w, h, cr, n), depth, m, r, axis=axis, **k)


def cyl(name, at, rad, depth, m=None, r=0.0, axis="z", n=48, segs=2, **k):
    pts = [(rad * math.cos(2 * math.pi * i / n), rad * math.sin(2 * math.pi * i / n)) for i in range(n)]
    return prism(name, at, pts, depth, m, r, segs, axis=axis, **k)


def lathe(name, at, prof, m=None, axis="z", n=48, atlas=None, origin=None, uv=10.0, sharp=30):
    """Revoluciona un perfil [(radio, altura)] alrededor de `axis`."""
    o = origin or at
    off = (at[0] - o[0], at[1] - o[1], at[2] - o[2])
    bm = bmesh.new()

    def P(a, b, d):
        q = _axis(axis, a, b, d)
        return V(q[0] + off[0], q[1] + off[1], q[2] + off[2])

    rings = []
    for rad, h in prof:
        if rad < 1e-5:
            rings.append([bm.verts.new(P(0, 0, h))])
        else:
            rings.append([bm.verts.new(P(rad * math.cos(2 * math.pi * i / n), rad * math.sin(2 * math.pi * i / n), h)) for i in range(n)])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = _link(name, bm, m, atlas, o)
    smooth(ob, sharp)
    boxuv(ob, uv)
    return ob


def tube(name, pts, rad, m=None, atlas=None, n=10, cyclic=False, res=6, origin=(0, 0, 0)):
    """Tubo que sigue una curva suave por puntos de la habitación."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    sp = cu.splines.new("POLY" if len(pts) < 3 else "NURBS")
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (*(V(*q) - V(*origin)), 1)
    sp.use_cyclic_u = cyclic
    if len(pts) > 2:
        sp.use_endpoint_u = not cyclic
        sp.order_u = min(4, len(pts))
    sp.resolution_u = res
    cu.bevel_depth = rad
    cu.bevel_resolution = max(1, n // 4)
    cu.use_fill_caps = True
    tmp = bpy.data.objects.new(name + "_c", cu)
    bpy.context.scene.collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    ob = bpy.data.objects.new(name, me)
    _place(ob, atlas, origin)
    me.materials.clear()
    if m:
        me.materials.append(m)
    smooth(ob, 50)
    boxuv(ob)
    return ob


def cut(ob, *cutters, r=0.0, segs=2, angle=50, uv=10.0, grain="x"):
    for c in cutters:
        md = ob.modifiers.new("c", "BOOLEAN")
        md.operation = "DIFFERENCE"
        md.object = c
        md.solver = "EXACT"
        apply_mods(ob)
        bpy.data.objects.remove(c)
    if r:
        bevel(ob, r, segs, angle)
    smooth(ob)
    boxuv(ob, uv, grain)
    return ob


def join(name, obs):
    """Une objetos conservando el pivote del primero."""
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    obs[0].name = name
    return obs[0]


def rot(ob, rx=0, ry=0, rz=0):
    """Giros en grados sobre los ejes de la habitación (x, y, z)."""
    ob.rotation_euler = (math.radians(rx), -math.radians(rz), math.radians(ry))
    return ob


class within:
    def __init__(self, parent=None, atlas=None):
        self.p, self.a = parent, atlas

    def __enter__(self):
        self.old = dict(ACTIVE)
        if self.p is not None:
            ACTIVE["parent"] = self.p
        if self.a is not None:
            ACTIVE["atlas"] = self.a

    def __exit__(self, *a):
        ACTIVE.update(self.old)

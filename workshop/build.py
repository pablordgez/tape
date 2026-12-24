"""Construye, hornea y exporta. blender -b --python build.py -- [tape] [room] [bake] [size=2048] [spp=512]"""
import sys, os, math, json, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from kit import *
import room, tape

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "room", "public", "models")
WORK = os.path.join(HERE, "..", ".work")
args = sys.argv[sys.argv.index("--") + 1:]
opt = dict(a.split("=") for a in args if "=" in a)
SIZE, SPP = int(opt.get("size", 2048)), int(opt.get("spp", 512))

LIGHTS = json.load(open(os.path.join(HERE, "lights.json")))
METAL = {"steel", "knob", "brass"}


def export(path):
    for ob in bpy.data.objects:
        ob.select_set(ob.type in ("MESH", "EMPTY") and not ob.name.startswith("b_"))
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=False, export_yup=True,
        export_texcoords=True, export_normals=True, export_tangents=False, export_animations=False,
        export_image_format="JPEG", export_extras=False)
    print("EXPORT", path, os.path.getsize(path) // 1024, "KB")


def aim(o, at, to):
    o.location = V(*at)
    o.rotation_euler = (V(*to) - V(*at)).to_track_quat("-Z", "Y").to_euler()


def make_lights():
    out = {}
    for name, l in LIGHTS.items():
        d = bpy.data.lights.new(name, l["type"])
        d.energy = 0
        if l["type"] == "AREA":
            d.shape = "RECTANGLE"
            d.size, d.size_y = l["size"]
        if l["type"] == "SPOT":
            d.spot_size = math.radians(l["angle"] * 2)
            d.spot_blend = l.get("blend", 0.4)
            d.use_square = l.get("square", False)
            d.shadow_soft_size = 0.15
        o = bpy.data.objects.new(name, d)
        bpy.context.scene.collection.objects.link(o)
        aim(o, l["at"], l["to"])
        out[name] = (o, l)
    return out


LOW = {"wall_left": 0.3, "wall_right": 0.4, "floor": 0.22, "wall_back": 0.62, "skirting": 0.35, "cab_body": 0.4,
       "desk_side": 0.4, "deck_body": 0.45, "amp_body": 0.45, "tv_back": 0.4}


def lm_unwrap(atlas):
    obs = [o for o in bpy.data.objects if o.type == "MESH" and o.get("atlas") == atlas]
    # los metales puros no tienen difusa: no gastan resolución
    for o in list(obs):
        if all(m.name in METAL for m in o.data.materials):
            o["atlas"] = "occl"
            obs.remove(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.data.uv_layers.active = o.data.uv_layers.new(name="LM")
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.6, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in obs:
        k = next((v for n, v in LOW.items() if o.name.startswith(n)), 1.0)
        if k != 1.0:
            for d in o.data.uv_layers["LM"].data:
                d.uv = d.uv * k
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=0.0022, shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")
    print("UNWRAP", atlas, len(obs), "objetos", sum(len(o.data.polygons) for o in obs), "caras", flush=True)
    return obs


def bake(atlases):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "OPTIX"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "OPTIX"
    sc.cycles.device = "GPU"
    sc.cycles.samples = SPP
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 8
    sc.cycles.diffuse_bounces = 6
    sc.cycles.sample_clamp_indirect = 8
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.color = (0, 0, 0)
    if w.node_tree:
        for n in w.node_tree.nodes:
            if n.type == "BACKGROUND":
                n.inputs[1].default_value = 0
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.hide_render = o.get("atlas") == ""
    lights = make_lights()
    sc.render.bake.margin = 6
    sc.render.bake.margin_type = "EXTEND"
    meta = {}
    names = list(lights)
    for atlas, obs in atlases.items():
        img = bpy.data.images.new("lm_" + atlas, SIZE, SIZE, float_buffer=True, is_data=True)
        nodes = []
        for m in bpy.data.materials:
            if m.node_tree:
                n = m.node_tree.nodes.new("ShaderNodeTexImage")
                n.image = img
                m.node_tree.nodes.active = n
                nodes.append((m, n))
        bpy.ops.object.select_all(action="DESELECT")
        for o in obs:
            o.select_set(True)
            o.data.uv_layers.active = o.data.uv_layers["LM"]
        bpy.context.view_layer.objects.active = obs[0]
        chans = {}
        for name, (_, l) in lights.items():
            for k, (o2, l2) in lights.items():
                o2.data.energy = l2["power"] if k == name else 0
                o2.hide_render = k != name
            t0 = time.time()
            f = {"INDIRECT"} if l.get("indirect") else {"DIRECT", "INDIRECT"}
            bpy.ops.object.bake(type="DIFFUSE", pass_filter=f, use_clear=True)
            a = np.empty(SIZE * SIZE * 4, dtype=np.float32)
            img.pixels.foreach_get(a)
            a = a.reshape(SIZE, SIZE, 4)[::-1, :, :3].mean(axis=2)
            nz = a[a > 1e-6]
            scale = float(np.percentile(nz, 99.7)) if nz.size else 1.0
            chans[name] = np.sqrt(np.clip(a / scale, 0, 1))
            meta.setdefault(name, {})[atlas] = scale
            print("BAKE", atlas, name, "escala %.4f" % scale, "%.0fs" % (time.time() - t0), flush=True)
        for m, n in nodes:
            m.node_tree.nodes.remove(n)
        rng = np.random.default_rng(1)
        for i in range(0, len(names), 3):
            rgb = np.stack([chans[n] for n in names[i:i + 3]], axis=2)
            np.clip(rgb * 255 + rng.random(rgb.shape), 0, 255).astype(np.uint8).tofile(os.path.join(WORK, f"lm_{atlas}_{i // 3}.raw"))
    json.dump({"size": SIZE, "scale": meta, "lights": LIGHTS}, open(os.path.join(OUT, "light.json"), "w"), indent=1)


if "tape" in args:
    reset()
    tape.build()
    export(os.path.join(OUT, "tape.glb"))

if "room" in args or "bake" in args:
    reset()
    room.build()
    pl = bpy.data.objects["plant"]
    md = pl.modifiers.new("d", "DECIMATE")
    md.ratio = 0.35
    apply_mods(pl)
    atl = {a: lm_unwrap(a) for a in ("arch", "furn")}
    for o in bpy.data.objects:
        if o.type == "MESH" and "UVMap" in o.data.uv_layers:
            o.data.uv_layers.active = o.data.uv_layers["UVMap"]
            o.data.uv_layers["UVMap"].active_render = True
    export(os.path.join(OUT, "room.glb"))
    who = {o.name: o["atlas"] for o in bpy.data.objects if o.type == "MESH" and o.get("atlas") in ("arch", "furn")}
    json.dump(who, open(os.path.join(OUT, "atlas.json"), "w"))
    if "bake" in args:
        # un solo objeto por atlas: Cycles paga un coste fijo por cada objeto horneado
        bake({a: [join("atlas_" + a, obs)] for a, obs in atl.items()})

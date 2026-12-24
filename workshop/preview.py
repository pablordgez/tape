"""Vista previa rápida: blender -b --python preview.py -- <escena> <salida> cam=x,y,z to=x,y,z fov=35 [spp=48]"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import kit, room, tape

args = sys.argv[sys.argv.index("--") + 1:]
opt = dict(a.split("=") for a in args if "=" in a)
which, out = args[0], args[1]
vec = lambda s: tuple(float(v) for v in s.split(","))

reset()
if which in ("room", "all"):
    room.build()
if which == "tape":
    tape.build()
    M = bpy.data.objects
    M["case_lo"].hide_render = True
    M["case"].location = V(1.3, 0, 0)
    M["lid"].rotation_euler = (0, 0, math.radians(-float(opt.get("open", 0))))
    fl = box("fl", (0, -0.9, 0), (40, 0.1, 40), 0, m=mat("bg", (0.3, 0.3, 0.3)))

sc = bpy.context.scene
sc.render.engine = "CYCLES"
p = bpy.context.preferences.addons["cycles"].preferences
p.compute_device_type = "OPTIX"
p.get_devices()
for d in p.devices:
    d.use = d.type == "OPTIX"
sc.cycles.device = "GPU"
sc.cycles.samples = int(opt.get("spp", 48))
sc.cycles.use_denoising = True
w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.5, 0.55, 0.6, 1)
bg.inputs[1].default_value = float(opt.get("bg", 0.5))


def area(at, to, size, power, col=(1, 1, 1)):
    l = bpy.data.lights.new("a", "AREA")
    l.size = size
    l.energy = power
    l.color = col
    o = bpy.data.objects.new("a", l)
    sc.collection.objects.link(o)
    o.location = V(*at)
    o.rotation_euler = (V(*to) - V(*at)).to_track_quat("-Z", "Y").to_euler()


if which == "room":
    bpy.data.objects["b_front"].visible_camera = False
    area((-6, 14, 14), (0, 2, 0), 6, 6000, (1, 0.85, 0.7))
    area((12, 9, 3), (11, 0, 0), 1.0, 700, (1, 0.8, 0.6))
else:
    area((-2, 3, 4), (0, 0, 0), 2, 160)
    area((4, 2, 2), (0, 0, 0), 1, 60, (0.8, 0.9, 1))
cam = bpy.data.cameras.new("c")
cam.angle = math.radians(float(opt.get("fov", 40)))
co = bpy.data.objects.new("c", cam)
sc.collection.objects.link(co)
co.location = V(*vec(opt["cam"]))
co.rotation_euler = (V(*vec(opt["to"])) - co.location).to_track_quat("-Z", "Y").to_euler()
sc.camera = co
sc.render.resolution_x, sc.render.resolution_y = 1600, 900
sc.view_settings.view_transform = "AgX"
sc.render.filepath = out
bpy.ops.render.render(write_still=True)

"""
Renders the guitar body behind the sandbox's Acoustic Guitar: straight down, with no strings,
which the page draws live on top (components/sandbox/artifacts/acoustic-guitar.tsx).

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
    -P scripts/render-guitar.py -- out.png [pixels per inch] [samples]

The one on the site is 80 pixels per inch, saved as public/sandbox/guitar-body.webp.

One unit is one inch. The origin is the center of the sound hole, the neck runs toward +x and the
bass side is +y. The page relies on the numbers under "shared with the page": change them in both.
"""

import math
import sys

import bpy
import numpy as np

args = sys.argv[sys.argv.index("--") + 1 :]
OUT = args[0]
PPI = float(args[1]) if len(args) > 1 else 72
SAMPLES = int(args[2]) if len(args) > 2 else 256

# shared with the page
VIEW_W, VIEW_H = 40, 17
VIEW_X = -1.0
SCALE_LENGTH = 25.4
SADDLE_X = -5.6
NUT_X = SADDLE_X + SCALE_LENGTH
NUT_HALF, SADDLE_HALF = 0.875, 1.3
PIN_X = -6.2

HOLE = 1.95
GROUND_Z = -4.2


def string_half(x):
    """Half the spread of the strings at x."""
    return SADDLE_HALF + (NUT_HALF - SADDLE_HALF) * (x - SADDLE_X) / SCALE_LENGTH


# ---- setup

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = True
    scene.cycles.device = "GPU"
except TypeError:
    pass
scene.render.resolution_x = round(VIEW_W * PPI)
scene.render.resolution_y = round(VIEW_H * PPI)
scene.render.filepath = OUT
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"

camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
camera.data.type = "ORTHO"
camera.data.ortho_scale = VIEW_W
camera.location = (VIEW_X, 0, 40)
scene.collection.objects.link(camera)
scene.camera = camera


# ---- materials


def rgb(value):
    """A hex color, as the linear values Blender works in."""
    parts = [int(value[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return (
        *[c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in parts],
        1,
    )


class Material:
    def __init__(self, name, roughness=0.5, coat=0.0, coat_roughness=0.1, metallic=0.0):
        self.data = bpy.data.materials.new(name)
        self.data.use_nodes = True
        self.nodes = self.data.node_tree.nodes
        self.links = self.data.node_tree.links
        self.shader = next(n for n in self.nodes if n.type == "BSDF_PRINCIPLED")
        self.set("Roughness", roughness)
        self.set("Coat Weight", coat)
        self.set("Coat Roughness", coat_roughness)
        self.set("Metallic", metallic)

    def set(self, name, value):
        self.shader.inputs[name].default_value = value

    def link(self, out, to):
        self.links.new(out, to)

    def math(self, op, a, b=None, c=None):
        node = self.nodes.new("ShaderNodeMath")
        node.operation = op
        for slot, value in enumerate((a, b, c)):
            if value is None:
                continue
            if isinstance(value, (int, float)):
                node.inputs[slot].default_value = value
            else:
                self.link(value, node.inputs[slot])
        return node.outputs[0]

    def position(self, sx=1, sy=1, sz=1, mirror=False):
        """Object coordinates, stretched, optionally mirrored about the center seam."""
        coords = self.nodes.new("ShaderNodeTexCoord").outputs["Object"]
        split = self.nodes.new("ShaderNodeSeparateXYZ")
        self.link(coords, split.inputs[0])
        join = self.nodes.new("ShaderNodeCombineXYZ")
        y = self.math("ABSOLUTE", split.outputs[1]) if mirror else split.outputs[1]
        for out, factor, slot in ((split.outputs[0], sx, 0), (y, sy, 1), (split.outputs[2], sz, 2)):
            self.link(self.math("MULTIPLY", out, factor), join.inputs[slot])
        return join.outputs[0]

    def noise(self, vector, scale=1, detail=2, distortion=0):
        node = self.nodes.new("ShaderNodeTexNoise")
        self.link(vector, node.inputs["Vector"])
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Distortion"].default_value = distortion
        return node.outputs[0]

    def ramp(self, value, stops):
        node = self.nodes.new("ShaderNodeValToRGB")
        elements = node.color_ramp.elements
        while len(elements) < len(stops):
            elements.new(0.5)
        for element, (at, color) in zip(elements, stops):
            element.position = at
            element.color = rgb(color)
        self.link(value, node.inputs[0])
        return node.outputs[0]

    def mix(self, kind, factor, a, b):
        node = self.nodes.new("ShaderNodeMix")
        node.data_type = "RGBA"
        node.blend_type = kind
        slots = [s for s in node.inputs if s.type == "RGBA"]
        amount = next(s for s in node.inputs if s.type == "VALUE")
        for value, slot in ((factor, amount), (a, slots[0]), (b, slots[1])):
            if isinstance(value, (int, float, tuple)):
                slot.default_value = value
            else:
                self.link(value, slot)
        return next(s for s in node.outputs if s.type == "RGBA")

    def color(self, value):
        slot = self.shader.inputs["Base Color"]
        if isinstance(value, str):
            slot.default_value = rgb(value)
        else:
            self.link(value, slot)
        return self

    def bump(self, height, strength=0.1, distance=0.01):
        node = self.nodes.new("ShaderNodeBump")
        node.inputs["Strength"].default_value = strength
        node.inputs["Distance"].default_value = distance
        self.link(height, node.inputs["Height"])
        self.link(node.outputs[0], self.shader.inputs["Normal"])

    def dome(self, curve):
        """Tilts the lacquer's normals outward, as a real top's slight arch does, so it catches
        the light unevenly. The geometry stays flat."""
        coords = self.nodes.new("ShaderNodeTexCoord").outputs["Object"]
        split = self.nodes.new("ShaderNodeSeparateXYZ")
        self.link(coords, split.inputs[0])
        join = self.nodes.new("ShaderNodeCombineXYZ")
        self.link(self.math("MULTIPLY", split.outputs[0], curve), join.inputs[0])
        self.link(self.math("MULTIPLY", split.outputs[1], curve), join.inputs[1])
        join.inputs[2].default_value = 1
        normal = self.nodes.new("ShaderNodeVectorMath")
        normal.operation = "NORMALIZE"
        self.link(join.outputs[0], normal.inputs[0])
        self.link(normal.outputs[0], self.shader.inputs["Coat Normal"])


def spruce():
    m = Material("spruce", roughness=0.42, coat=0.6, coat_roughness=0.16)
    # growth rings run the length of the top, book-matched about the seam, wider toward the edges
    wander = m.noise(m.position(0.05, 0.3, 0.3, mirror=True), detail=3)
    rings = m.noise(m.position(0.03, 20, 1, mirror=True), detail=2, distortion=0.1)
    fibers = m.noise(m.position(0.4, 75, 1, mirror=True), detail=4)
    silk = m.noise(m.position(2.2, 0.9, 1, mirror=True), detail=4, distortion=2)
    base = m.ramp(rings, [(0.28, "#bd8544"), (0.42, "#d3a05a"), (0.56, "#ddae69"), (0.75, "#e3b878")])
    base = m.mix("OVERLAY", 0.3, base, m.ramp(fibers, [(0.3, "#6c6c6c"), (0.7, "#9a9a9a")]))
    base = m.mix("SOFT_LIGHT", 0.16, base, m.ramp(silk, [(0.35, "#707070"), (0.65, "#a8a8a8")]))
    base = m.mix("SOFT_LIGHT", 0.7, base, m.ramp(wander, [(0.3, "#6a5a50"), (0.7, "#aaa59a")]))
    m.color(base)
    m.bump(fibers, 0.05)
    m.dome(0.02)
    return m


def dark_wood(name, deep, mid, light, roughness, coat=0.0):
    m = Material(name, roughness=roughness, coat=coat, coat_roughness=0.25)
    figure = m.noise(m.position(0.16, 5, 2), detail=5, distortion=0.8)
    pores = m.noise(m.position(2.2, 48, 4), detail=2)
    base = m.ramp(figure, [(0.3, deep), (0.52, mid), (0.72, light)])
    base = m.mix("MULTIPLY", 0.75, base, m.ramp(pores, [(0.34, "#3a3a3a"), (0.46, "#ffffff")]))
    m.color(base)
    m.bump(pores, 0.12)
    return m


def tortoise():
    m = Material("tortoise", roughness=0.2, coat=1.0, coat_roughness=0.05)
    blotch = m.noise(m.position(1.1, 1.1, 1), detail=4, distortion=1.6)
    m.color(m.ramp(blotch, [(0.36, "#120705"), (0.5, "#2c0f08"), (0.62, "#5a210e"), (0.75, "#8a3f18")]))
    m.dome(0.05)
    return m


def abalone():
    m = Material("abalone", roughness=0.18, coat=1.0, coat_roughness=0.05, metallic=0.35)
    swirl = m.noise(m.position(4.5, 4.5, 1), detail=4, distortion=2.4)
    m.color(m.ramp(swirl, [(0.3, "#123f46"), (0.42, "#2f8f83"), (0.5, "#a9c7b4"), (0.57, "#8f5a86"), (0.7, "#1c5476")]))
    return m


def plain(name, color, roughness=0.4, coat=0.0, metallic=0.0):
    return Material(name, roughness=roughness, coat=coat, metallic=metallic).color(color)


SPRUCE = spruce()
ROSEWOOD = dark_wood("rosewood", "#1c0e09", "#3a2016", "#5b3522", 0.42, 0.15)
EBONY = dark_wood("ebony", "#0f0a08", "#1f1511", "#352419", 0.4, 0.1)
MAHOGANY = dark_wood("mahogany", "#4a2213", "#6d3820", "#8a4d2c", 0.4, 0.4)
TORTOISE = tortoise()
ABALONE = abalone()
IVORY = plain("ivory", "#eadfc6", 0.3, 0.6)
BLACK = plain("black", "#0c0a09", 0.35, 0.5)
BONE = plain("bone", "#efe7d3", 0.28, 0.3)
NICKEL = plain("nickel", "#c9c5bb", 0.22, 0, 1.0)
PEARL = plain("pearl", "#d8d8ce", 0.2, 1.0)
PAPER = plain("paper", "#e6d9b8", 0.9)
INK = plain("ink", "#2a1c14", 0.9)
GROUND = plain("ground", "#1d5145", 0.95)


# ---- shapes


def spline(points, per_segment=16):
    """A smooth closed curve through the points (a centripetal Catmull-Rom spline)."""
    p = np.array(points, float)
    n = len(p)
    out = []
    for i in range(n):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]
        t = np.cumsum([0, *[np.sqrt(np.linalg.norm(q - r)) for q, r in ((b, a), (c, b), (d, c))]])
        for s in np.linspace(t[1], t[2], per_segment, endpoint=False):
            ab = (t[1] - s) / (t[1] - t[0]) * a + (s - t[0]) / (t[1] - t[0]) * b
            bc = (t[2] - s) / (t[2] - t[1]) * b + (s - t[1]) / (t[2] - t[1]) * c
            cd = (t[3] - s) / (t[3] - t[2]) * c + (s - t[2]) / (t[3] - t[2]) * d
            abc = (t[2] - s) / (t[2] - t[0]) * ab + (s - t[0]) / (t[2] - t[0]) * bc
            bcd = (t[3] - s) / (t[3] - t[1]) * bc + (s - t[1]) / (t[3] - t[1]) * cd
            out.append((t[2] - s) / (t[2] - t[1]) * abc + (s - t[1]) / (t[2] - t[1]) * bcd)
    return np.array(out)


def inset(outline, by):
    """The outline moved inward."""
    tangent = np.roll(outline, -1, 0) - np.roll(outline, 1, 0)
    tangent /= np.linalg.norm(tangent, axis=1)[:, None]
    x, y = outline.T
    area = np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)
    normal = np.stack([-tangent[:, 1], tangent[:, 0]], 1) * np.sign(area)
    return outline + normal * by


def circle(radius, x=0.0, y=0.0, count=160):
    a = np.linspace(0, 2 * math.pi, count, endpoint=False)
    return np.stack([x + radius * np.cos(a), y + radius * np.sin(a)], 1)


def slab(name, outlines, bottom, top, material, bevel=0.0):
    """A flat piece between two heights. Outlines after the first cut holes in it."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    curve.extrude = max((top - bottom) / 2 - bevel, 0)
    curve.bevel_depth = bevel
    curve.bevel_resolution = 4
    curve.offset = -bevel
    for outline in outlines:
        path = curve.splines.new("POLY")
        path.points.add(len(outline) - 1)
        for point, (x, y) in zip(path.points, outline):
            point.co = (x, y, 0, 1)
        path.use_cyclic_u = True
    curve.materials.append(material.data)
    piece = bpy.data.objects.new(name, curve)
    piece.location.z = (top + bottom) / 2
    scene.collection.objects.link(piece)
    return piece


def ring(name, outer, inner, material, height=0.004):
    slab(name, [circle(outer), circle(inner)], -0.02, height, material)


# ---- the body: half its width at each distance from the sound hole toward the tail

HALF = [
    (-5.65, 1.8), (-5.2, 3.6), (-4.2, 4.95), (-2.7, 5.6), (-1, 5.42), (0.5, 4.98), (1.8, 4.8),
    (3.2, 5.03), (5, 5.88), (7, 6.92), (9, 7.45), (10.8, 7.2), (12.4, 6.1), (13.5, 4.4), (14.1, 2.3),
]  # fmt: skip
body = spline(
    [(5.75, 0)]
    + [(-u, w) for u, w in HALF]
    + [(-14.25, 0)]
    + [(-u, -w) for u, w in reversed(HALF)]
)
hole = circle(HOLE)

slab("sides", [body, inset(body, 0.12)], -4, -0.1, MAHOGANY)
slab("back", [body], -4.1, -4, MAHOGANY)
slab("binding", [body, inset(body, 0.13)], -0.25, 0, IVORY, 0.035)
slab("purfling black", [inset(body, 0.125), inset(body, 0.165)], -0.11, 0.002, BLACK)
slab("purfling shell", [inset(body, 0.165), inset(body, 0.225)], -0.11, 0.002, ABALONE)
slab("purfling inner", [inset(body, 0.225), inset(body, 0.265)], -0.11, 0.002, BLACK)
slab("top", [inset(body, 0.2), hole], -0.11, 0, SPRUCE)

# the braces and label seen through the hole
for y in (-1.3, 1.3):
    slab("brace", [np.array([(-1.9, y - 0.15), (1.9, y - 0.15), (1.9, y + 0.15), (-1.9, y + 0.15)])], -4, -3.7, SPRUCE)
slab("label", [np.array([(-1.5, -1.15), (1.5, -1.15), (1.5, 1.15), (-1.5, 1.15)])], -3.7, -3.68, PAPER)
for text, size, x in (("Anthony Hoang", 0.29, 0.3), ("New York", 0.17, -0.35)):
    curve = bpy.data.curves.new(text, "FONT")
    curve.body = text
    curve.size = size
    curve.align_x = curve.align_y = "CENTER"
    curve.materials.append(INK.data)
    words = bpy.data.objects.new(text, curve)
    words.location = (x, 0, -3.67)
    # reads upright with the neck pointing up
    words.rotation_euler.z = -math.pi / 2
    scene.collection.objects.link(words)

# the rosette: a shell ring between fine black and ivory lines
for name, outer, inner, material in (
    ("r1", 2.2, 2.17, BLACK), ("r2", 2.17, 2.14, IVORY), ("r3", 2.14, 2.11, BLACK),
    ("r4", 2.74, 2.7, BLACK), ("r5", 2.7, 2.66, IVORY), ("r6", 2.66, 2.62, BLACK),
    ("shell", 2.62, 2.42, ABALONE),
    ("r7", 2.42, 2.38, BLACK), ("r8", 2.38, 2.34, IVORY), ("r9", 2.34, 2.3, BLACK),
    ("r10", 2.96, 2.93, BLACK), ("r11", 2.93, 2.9, IVORY), ("r12", 2.9, 2.87, BLACK),
):  # fmt: skip
    ring(name, outer, inner, material)

# the pickguard, on the treble side, following the rosette
arc = [(-2.5 * math.sin(a), -2.5 * math.cos(a)) for a in np.radians(np.linspace(-32, 42, 9))]
guard = spline(arc + [(-3.1, -1.75), (-4.3, -1.95), (-4.95, -2.7), (-4.7, -3.65), (-3.6, -4.1), (-2.2, -3.95), (-0.8, -3.6), (0.5, -3.05), (1.25, -2.5)], 10)
slab("pickguard", [guard], 0, 0.05, TORTOISE, 0.018)

# ---- the neck

FB_END, FB_FAR = 2.2, 21
overhang = 0.17
board = np.array([
    (FB_END, -string_half(FB_END) - overhang), (FB_FAR, -string_half(FB_FAR) - overhang),
    (FB_FAR, string_half(FB_FAR) + overhang), (FB_END, string_half(FB_END) + overhang),
])  # fmt: skip
slab("fretboard", [board], 0, 0.27, EBONY, 0.02)
slab("neck", [np.array([(5.6, -1.25), (FB_FAR, -1), (FB_FAR, 1), (5.6, 1.25)])], -0.8, 0.01, MAHOGANY, 0.1)
frets = [NUT_X - SCALE_LENGTH * (1 - 2 ** (-n / 12)) for n in range(0, 21)]
for n in range(1, 21):
    bpy.ops.mesh.primitive_cylinder_add(
        radius=0.048, depth=2 * (string_half(frets[n]) + overhang - 0.01), vertices=32,
        location=(frets[n], 0, 0.27), rotation=(math.pi / 2, 0, 0),
    )  # fmt: skip
    bpy.context.object.data.materials.append(NICKEL.data)
    bpy.ops.object.shade_smooth()
    if n in (3, 5, 7, 9, 12, 15, 17, 19):
        middle = (frets[n] + frets[n - 1]) / 2
        for y in (-0.5, 0.5) if n == 12 else (0,):
            slab("dot", [circle(0.11, middle, y, 40)], 0.2, 0.273, PEARL)

# ---- the bridge

half_bridge = [(-5.18, 0), (-5.18, 1.7), (-5.22, 2.6), (-5.4, 3.25), (-5.8, 3.42), (-6.25, 3.3), (-6.5, 2.7), (-6.72, 1.7), (-6.9, 0.8)]
bridge = spline(half_bridge + [(-6.95, 0)] + [(x, -y) for x, y in reversed(half_bridge[1:])])
slab("bridge", [bridge], 0, 0.32, ROSEWOOD, 0.09)
slant = 0.05
slab("saddle", [np.array([(SADDLE_X - 0.055 - slant, 1.5), (SADDLE_X - 0.055 + slant, -1.5), (SADDLE_X + 0.055 + slant, -1.5), (SADDLE_X + 0.055 - slant, 1.5)])], 0.2, 0.45, BONE, 0.03)
for i in range(6):
    y = SADDLE_HALF - i * 2 * SADDLE_HALF / 5
    x = PIN_X
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.125, segments=48, ring_count=24, location=(x, y, 0.35))
    pin = bpy.context.object
    pin.scale.z = 0.7
    pin.data.materials.append(BONE.data)
    bpy.ops.object.shade_smooth()
    slab("pin dot", [circle(0.045, x, y, 32)], 0.4, 0.441, BLACK)

# ---- the ground and the light

bpy.ops.mesh.primitive_plane_add(size=300, location=(0, 0, GROUND_Z))
bpy.context.object.data.materials.append(GROUND.data)


def light(name, location, size, power, color="#ffffff"):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.shape = "DISK"
    lamp.size = size
    lamp.energy = power
    lamp.color = rgb(color)[:3]
    item = bpy.data.objects.new(name, lamp)
    item.location = location
    direction = -item.location
    item.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    item.visible_camera = False
    scene.collection.objects.link(item)


# a big soft window up and to the left, and a dim fill across from it
light("key", (-26, 24, 34), 16, 26000, "#fff1de")
light("fill", (30, -22, 30), 30, 3200, "#dfe9ff")
world = bpy.data.worlds.new("world")
scene.world = world
world.use_nodes = True
background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
background.inputs[0].default_value = rgb("#cfd6dd")
background.inputs[1].default_value = 0.45

bpy.ops.render.render(write_still=True)

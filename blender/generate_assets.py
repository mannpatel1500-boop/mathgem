#!/usr/bin/env python3
"""
MathGem procedural Blender asset generator
==========================================
Run with Blender (3.6 LTS or 4.x):

    blender --background --python blender/generate_assets.py -- --out assets/blender --lod all

IMPORTANT STATUS NOTE
---------------------
Blender was NOT available in the environment where this release was prepared
(`which blender` returned nothing). This script is therefore UNEXECUTED and
no GLB/glTF files were generated for v399. The web application does not depend
on these files: the 3D hero and the projectile lab use procedural Three.js
geometry from mathgem-vis3d.js. Run this script locally to produce production
assets, then place the exported GLB files under assets/blender/ and load them
with GLTFLoader or convert them to optimised glTF.

Design rules
------------
* Real-world dimensions in metres (Blender units = 1 m).
* Separate, named movable parts (e.g. seam, stumps, bails, bob, spring).
* Correct origins: object origin at the pivot or base as noted.
* PBR Principled BSDF materials; textures are procedural (no external images).
* Smooth shading + bevels + weighted normals on hard-surface parts.
* LOD export: --lod all writes *_lod0.glb (full), *_lod1.glb (50% decimate),
  *_lod2.glb (20% decimate). Physics motion is NEVER baked: the browser's
  MathGemScience engine drives all movement.
"""

import argparse
import math
import os
import sys

try:
    import bpy
    import bmesh
    from mathutils import Vector
except Exception as exc:  # pragma: no cover
    sys.stderr.write(
        "This script must be run inside Blender's Python (bpy).\n"
        "Install Blender 3.6+ and run: blender --background --python blender/generate_assets.py -- --out assets/blender\n"
        f"Import error: {exc}\n"
    )
    sys.exit(2)


# ----------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for block in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.images):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def srgb(hex_color):
    h = hex_color.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return r, g, b, 1.0


def make_material(name, color, metallic=0.0, roughness=0.5, transmission=0.0, ior=1.45,
                  emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    if bsdf is None:
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
        out = nt.nodes.get('Material Output') or nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    rgba = srgb(color) if isinstance(color, str) else color

    def put(names, value):
        for n in names:
            if n in bsdf.inputs:
                bsdf.inputs[n].default_value = value
                return

    put(['Base Color'], rgba)
    put(['Metallic'], metallic)
    put(['Roughness'], roughness)
    put(['IOR'], ior)
    put(['Transmission Weight', 'Transmission'], transmission)
    put(['Alpha'], alpha)
    if alpha < 1.0:
        try:
            mat.blend_method = 'BLEND'
        except Exception:
            pass
    if emission is not None:
        put(['Emission Color', 'Emission'], srgb(emission) if isinstance(emission, str) else emission)
        put(['Emission Strength'], emission_strength)
    mat.diffuse_color = rgba
    return mat


def link_object(obj, collection=None):
    (collection or bpy.context.scene.collection).objects.link(obj)
    return obj


def new_mesh_object(name, bm, material=None, smooth=True):
    mesh = bpy.data.meshes.new(name + '_mesh')
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    link_object(obj)
    if material:
        obj.data.materials.append(material)
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
        mod = obj.modifiers.new('SmoothByAngle', 'WEIGHTED_NORMAL') if hasattr(bpy.types, 'WeightedNormalModifier') else None
        if mod is None and hasattr(obj.data, 'use_auto_smooth'):
            try:
                obj.data.use_auto_smooth = True
                obj.data.auto_smooth_angle = math.radians(40)
            except Exception:
                pass
    return obj


def add_bevel(obj, width=0.002, segments=2):
    mod = obj.modifiers.new('Bevel', 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    return mod


def add_boolean_difference(target, cutter):
    mod = target.modifiers.new('Cut', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = cutter
    cutter.hide_render = True
    cutter.hide_viewport = True
    return mod


def add_cylinder(name, radius, depth, location=(0, 0, 0), rotation=(0, 0, 0), vertices=48,
                 material=None, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=vertices,
                          radius1=radius, radius2=radius, depth=depth)
    obj = new_mesh_object(name, bm, material)
    obj.location = location
    obj.rotation_euler = rotation
    if bevel > 0:
        add_bevel(obj, bevel)
    return obj


def add_uv_sphere(name, radius, location=(0, 0, 0), segments=32, rings=16, material=None, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    obj = new_mesh_object(name, bm, material)
    obj.location = location
    obj.scale = scale
    return obj


def add_box(name, size, location=(0, 0, 0), material=None, bevel=0.0, rotation=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    obj = new_mesh_object(name, bm, material, smooth=False)
    obj.location = location
    obj.rotation_euler = rotation
    if bevel > 0:
        add_bevel(obj, bevel)
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


def add_torus(name, major, minor, location=(0, 0, 0), rotation=(0, 0, 0), segments=64, ring=16, material=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=segments,
                                     minor_segments=ring, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    if material:
        obj.data.materials.append(material)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def add_helix(name, radius, pitch, turns, thickness, material=None, location=(0, 0, 0)):
    """Helical spring as a bevelled curve converted to mesh (real geometry)."""
    curve = bpy.data.curves.new(name + '_curve', 'CURVE')
    curve.dimensions = '3D'
    curve.resolution_u = 12
    curve.bevel_depth = thickness
    curve.bevel_resolution = 6
    spline = curve.splines.new('POLY')
    n = int(turns * 28)
    spline.points.add(n)
    for i in range(n + 1):
        t = turns * 2 * math.pi * i / n
        spline.points[i].co = (radius * math.cos(t), radius * math.sin(t), location[2] + pitch * i / n, 1)
    obj = bpy.data.objects.new(name, curve)
    link_object(obj)
    obj.location = (location[0], location[1], 0)
    if material:
        curve.materials.append(material)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target='MESH')
    obj.select_set(False)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def join_named(objs, name):
    if not objs:
        return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    return obj


# ----------------------------------------------------------------------------
# Asset builders
# Each builder returns a list of top-level objects. Units: metres.
# ----------------------------------------------------------------------------
def build_cricket_ball():
    """Cricket ball: regulation mass 0.155-0.163 kg, circumference 22.4-22.9 cm -> r ≈ 0.036 m."""
    leather = make_material('MG_BallLeather', '#8f1a1a', roughness=0.42)
    seam = make_material('MG_BallSeam', '#f2ead8', roughness=0.72)
    # add fine leather grain via noise -> bump
    nt = leather.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    if bsdf:
        noise = nt.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 220.0
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = 0.18
        nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    ball = add_uv_sphere('CricketBall_Leather', 0.036, segments=48, rings=24, material=leather)
    ball['dimensions_note'] = 'r = 0.036 m (circumference 22.6 cm)'
    # seam: raised equatorial ring + small stitch bumps around it
    seam_ring = add_torus('CricketBall_SeamRing', 0.0362, 0.0016, rotation=(math.radians(90), 0, 0), material=seam)
    stitches = []
    for i in range(72):
        a = 2 * math.pi * i / 72
        # two rows of stitches either side of the seam
        for side in (-1, 1):
            st = add_uv_sphere(f'Stitch_{i}_{side}', 0.0011,
                               location=(math.cos(a) * 0.0362, side * 0.004, math.sin(a) * 0.0362),
                               segments=8, rings=6, material=seam)
            stitches.append(st)
    stitches_mesh = join_named(stitches, 'CricketBall_Stitches')
    return [ball, seam_ring, stitches_mesh]


def build_cricket_stumps():
    """Three stumps 0.7112 m tall, 0.2286 m apart overall; two bails on top."""
    wood = make_material('MG_StumpWood', '#e8d6b3', roughness=0.55)
    bail_mat = make_material('MG_BailWood', '#d9c39a', roughness=0.5)
    objs = []
    for i, x in enumerate((-0.1143, 0.0, 0.1143)):
        st = add_cylinder(f'Stump_{i + 1}', 0.019, 0.7112, location=(x, 0, 0.3556), material=wood, bevel=0.0015)
        st['origin'] = 'base centre'
        objs.append(st)
    for i, x in enumerate((-0.057, 0.057)):
        b = add_cylinder(f'Bail_{i + 1}', 0.006, 0.115, location=(x, 0, 0.713), rotation=(0, math.radians(90), 0), vertices=16, material=bail_mat)
        objs.append(b)
    return objs


def build_pendulum_stand():
    """Laboratory pendulum stand with separate pivot and bob (dynamic motion driven by engine)."""
    steel = make_material('MG_Steel', '#9aa3ad', metallic=0.9, roughness=0.32)
    cast = make_material('MG_CastIron', '#2c3038', metallic=0.6, roughness=0.55)
    brass = make_material('MG_Brass', '#c49a4a', metallic=0.95, roughness=0.28)
    base = add_box('PendulumBase', (0.42, 0.28, 0.035), location=(0, 0, 0.0175), material=cast, bevel=0.006)
    rod = add_cylinder('PendulumRod', 0.011, 1.15, location=(0, 0, 0.035 + 0.575), material=steel)
    arm = add_cylinder('PendulumArm', 0.009, 0.34, location=(0.0, 0, 1.17), rotation=(0, math.radians(90), 0), material=steel)
    clamp = add_cylinder('PendulumClamp', 0.021, 0.045, location=(0, 0, 1.17), material=cast)
    pivot = add_cylinder('PendulumPivot', 0.007, 0.11, location=(0.16, 0, 1.17), rotation=(math.radians(90), 0, 0), material=brass)
    bob = add_uv_sphere('PendulumBob', 0.05, location=(0.16, 0.0, 1.17 - 1.0), material=brass)
    bob['origin'] = 'sphere centre; attach rigid rod/string in browser to PendulumPivot at (0.16, 0, 1.17)'
    return [base, rod, arm, clamp, pivot, bob]


def build_spring():
    """Helical spring: real procedural coil geometry 0.9 m free length."""
    steel = make_material('MG_SpringSteel', '#aab4c0', metallic=0.95, roughness=0.25)
    spring = add_helix('HelicalSpring', radius=0.045, pitch=0.9, turns=16, thickness=0.008, material=steel)
    spring['free_length_m'] = 0.9
    spring['origin'] = 'base of spring; browser scales Z to show compression/extension'
    return [spring]


def build_lab_beaker():
    """250 ml glass beaker with spout approximation and volume ticks."""
    glass = make_material('MG_Glass', '#d8f1ff', roughness=0.05, transmission=0.95, ior=1.45, alpha=0.35)
    glass = make_material('MG_GlassClear', '#e8f7ff', roughness=0.04, transmission=0.98, ior=1.47)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=64, radius1=0.042, radius2=0.052, depth=0.115)
    body = new_mesh_object('BeakerGlass', bm, glass)
    body.location = (0, 0, 0.0575)
    # hollow using Solidify + Boolean cut
    cutter = add_cylinder('BeakerInnerCutter', 0.046, 0.13, location=(0, 0, 0.075), vertices=64)
    add_boolean_difference(body, cutter)
    sol = body.modifiers.new('Solidify', 'SOLIDIFY')
    sol.thickness = 0.003
    add_bevel(body, 0.0015)
    ticks = []
    for i in range(1, 6):
        tick = add_box(f'BeakerTick_{i}', (0.012, 0.0012, 0.0012), location=(0.046, -0.036 + 0.014 * i, 0.02 + 0.015 * i), material=glass)
        ticks.append(tick)
    return [body] + ticks


def build_glass_prism():
    """Equilateral triangular glass prism, 0.08 m side, 0.12 m long, for optics/refraction."""
    glass = make_material('MG_PrismGlass', '#dff4ff', roughness=0.02, transmission=0.97, ior=1.52, alpha=0.4)
    bm = bmesh.new()
    h = 0.08 * math.sqrt(3) / 2
    tri = [(-0.04, -h / 3), (0.04, -h / 3), (0.0, 2 * h / 3)]
    verts_a = [bm.verts.new((x, -0.06, z)) for x, z in tri]
    verts_b = [bm.verts.new((x, 0.06, z)) for x, z in tri]
    bm.faces.new(list(reversed(verts_a)))
    bm.faces.new(verts_b)
    for i in range(3):
        bm.faces.new([verts_a[i], verts_a[(i + 1) % 3], verts_b[(i + 1) % 3], verts_b[i]])
    bm.normal_update()
    obj = new_mesh_object('GlassPrism', bm, glass, smooth=False)
    add_bevel(obj, 0.0012, 2)
    obj['ior_note'] = 'Use material IOR 1.52 for crown-glass dispersion demonstration; browser computes Snell rays.'
    return [obj]


def build_convex_lens():
    """Biconvex lens (r1 = r2 = 0.12 m, aperture 0.07 m) - ray optics focal length ~0.115 m at n=1.52."""
    glass = make_material('MGLensGlass', '#dff4ff', roughness=0.02, transmission=0.97, ior=1.52, alpha=0.45)
    outer = add_uv_sphere('LensSphereA', 0.12, location=(0, 0.12 - 0.014, 0), material=glass, segments=64, rings=32)
    outer2 = add_uv_sphere('LensSphereB', 0.12, location=(0, -0.12 + 0.014, 0), material=glass, segments=64, rings=32)
    # intersecting spheres give a biconvex lens solid
    mod = outer.modifiers.new('LensIntersect', 'BOOLEAN')
    mod.operation = 'INTERSECT'
    mod.object = outer2
    outer2.hide_render = True
    outer2.hide_viewport = True
    outer.name = 'ConvexLens'
    outer['origin'] = 'optical centre'
    return [outer]


def build_bar_magnet():
    steel = make_material('MGMagnetN', '#d13b3b', metallic=0.4, roughness=0.4)
    south = make_material('MGMagnetS', '#3b6ad1', metallic=0.4, roughness=0.4)
    metal = make_material('MGMagnetBody', '#8b929c', metallic=0.9, roughness=0.3)
    n = add_box('Magnet_NorthPole', (0.03, 0.03, 0.04), location=(0, 0, 0.04), material=steel, bevel=0.002)
    s = add_box('Magnet_SouthPole', (0.03, 0.03, 0.04), location=(0, 0, -0.04), material=south, bevel=0.002)
    body = add_box('Magnet_Body', (0.032, 0.032, 0.08), location=(0, 0, 0), material=metal, bevel=0.001)
    return [n, s, body]


def build_resistor():
    body_mat = make_material('MGResistorBeige', '#d8c08a', roughness=0.55)
    band = make_material('MGBandRed', '#b22222', roughness=0.4)
    metal = make_material('MGLeadMetal', '#b9c0c8', metallic=0.95, roughness=0.2)
    body = add_cylinder('ResistorBody', 0.0028, 0.0095, rotation=(0, math.radians(90), 0), material=body_mat, bevel=0.0006)
    objs = [body]
    for i, x in enumerate((-0.0022, 0.0018)):
        b = add_cylinder(f'ResistorBand_{i}', 0.0029, 0.0009, location=(x, 0, 0), rotation=(0, math.radians(90), 0), material=band)
        objs.append(b)
    for side in (-1, 1):
        lead = add_cylinder(f'ResistorLead_{side}', 0.00035, 0.012, location=(side * 0.0105, 0, 0), rotation=(0, math.radians(90), 0), material=metal, vertices=12)
        objs.append(lead)
    return objs


def build_water_molecule():
    """H2O: O-H = 0.09584 nm (scaled x1e-9 to metres), H-O-H = 104.45 degrees."""
    oxygen = make_material('MGOxygen', '#e33b3b', roughness=0.25)
    hydrogen = make_material('MGHydrogen', '#eef2f6', roughness=0.25)
    bond = make_material('MGBond', '#9aa8b8', roughness=0.4)
    bond_len = 0.09584
    half = math.radians(104.45 / 2)
    o = add_uv_sphere('Oxygen', 0.036, segments=32, rings=16, material=oxygen)
    h1 = add_uv_sphere('Hydrogen1', 0.022, location=(bond_len * math.sin(half), 0, bond_len * math.cos(half)), material=hydrogen)
    h2 = add_uv_sphere('Hydrogen2', 0.022, location=(-bond_len * math.sin(half), 0, bond_len * math.cos(half)), material=hydrogen)
    # bond cylinders
    objs = [o, h1, h2]
    for i, h in enumerate((h1, h2)):
        mid = Vector((h.location.x / 2, 0, h.location.z / 2))
        length = math.sqrt(h.location.x ** 2 + h.location.z ** 2)
        ang = math.atan2(h.location.x, h.location.z)
        b = add_cylinder(f'OHBond_{i + 1}', 0.008, length, location=mid, rotation=(0, ang, 0), vertices=20, material=bond)
        objs.append(b)
    o['dimensions_note'] = 'O-H 95.84 pm, angle 104.45 deg (scaled in metres); schematic ball-and-stick model'
    return objs


def build_satellite():
    gold = make_material('MGSatFoil', '#d4a017', metallic=0.85, roughness=0.35)
    panel = make_material('MGSolarPanel', '#183a78', metallic=0.6, roughness=0.22)
    metal = make_material('MGSatMetal', '#aeb7c2', metallic=0.9, roughness=0.3)
    bus = add_box('SatelliteBus', (0.6, 0.6, 0.8), material=gold, bevel=0.03)
    objs = [bus]
    for side in (-1, 1):
        wing = add_box(f'SolarWing_{side}', (1.8, 0.04, 0.7), location=(side * 1.25, 0, 0), material=panel, bevel=0.01)
        strut = add_cylinder(f'SolarStrut_{side}', 0.03, 0.7, location=(side * 0.37, 0, 0), rotation=(0, math.radians(90), 0), material=metal)
        objs += [wing, strut]
    dish_bm = bmesh.new()
    bmesh.ops.create_cone(dish_bm, cap_ends=True, segments=40, radius1=0.05, radius2=0.35, depth=0.14)
    dish = new_mesh_object('SatelliteDish', dish_bm, metal)
    dish.location = (0, 0, 0.62)
    objs.append(dish)
    return objs


def build_gear_pulley():
    steel = make_material('MGGearSteel', '#8c96a3', metallic=0.9, roughness=0.35)
    # spur gear with 20 teeth
    bm = bmesh.new()
    teeth, r_root, r_tip, width = 20, 0.075, 0.088, 0.025
    seg = teeth * 4
    ring_top, ring_bot = [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        phase = i % 4
        r = r_tip if phase in (1, 2) else r_root
        ring_top.append(bm.verts.new((r * math.cos(a), r * math.sin(a), width / 2)))
        ring_bot.append(bm.verts.new((r * math.cos(a), r * math.sin(a), -width / 2)))
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new([ring_bot[i], ring_bot[j], ring_top[j], ring_top[i]])
    bm.faces.new(ring_top)
    bm.faces.new(list(reversed(ring_bot)))
    bm.normal_update()
    gear = new_mesh_object('SpurGear', bm, steel, smooth=False)
    add_bevel(gear, 0.001)
    for p in gear.data.polygons:
        p.use_smooth = True
    gear['origin'] = 'gear centre; rotation axis Z'
    pulley = add_cylinder('PulleyWheel', 0.05, 0.024, rotation=(0, math.radians(90), 0), material=steel, bevel=0.002)
    groove = add_torus('PulleyGroove', 0.05, 0.004, rotation=(0, math.radians(90), 0), material=steel)
    axle = add_cylinder('PulleyAxle', 0.012, 0.05, rotation=(0, math.radians(90), 0), material=steel)
    return [gear, pulley, groove, axle]


def build_lab_table():
    top = make_material('MGLabTableTop', '#22262e', roughness=0.4, metallic=0.1)
    frame = make_material('MGLabFrame', '#8b95a1', metallic=0.85, roughness=0.35)
    t = add_box('LabTableTop', (1.8, 0.8, 0.04), location=(0, 0, 0.9), material=top, bevel=0.008)
    objs = [t]
    for sx in (-0.82, 0.82):
        for sy in (-0.33, 0.33):
            leg = add_cylinder(f'LabTableLeg_{sx}_{sy}', 0.025, 0.88, location=(sx, sy, 0.44), material=frame)
            objs.append(leg)
    shelf = add_box('LabTableShelf', (1.6, 0.62, 0.02), location=(0, 0, 0.28), material=frame, bevel=0.004)
    objs.append(shelf)
    return objs


def build_telescope():
    tube = make_material('MGTelescopeTube', '#f0f2f5', roughness=0.3, metallic=0.3)
    dark = make_material('MGTelescopeDark', '#1f232b', roughness=0.45)
    glass = make_material('MGTelescopeGlass', '#a9d7ff', roughness=0.02, transmission=0.9, ior=1.5, alpha=0.6)
    t1 = add_cylinder('TelescopeTube', 0.07, 0.8, rotation=(math.radians(90), 0, 0), material=tube)
    lens = add_cylinder('TelescopeLens', 0.065, 0.012, location=(0, -0.4, 0), rotation=(math.radians(90), 0, 0), material=glass)
    eyepiece = add_cylinder('TelescopeEyepiece', 0.022, 0.12, location=(0, 0.44, 0), rotation=(math.radians(90), 0, 0), material=dark, vertices=32)
    mount = add_cylinder('TelescopeMount', 0.04, 0.25, location=(0, 0.04, -0.16), material=dark)
    tripod = add_cylinder('TelescopeTipod', 0.03, 0.6, location=(0, 0.04, -0.55), material=dark)
    return [t1, lens, eyepiece, mount, tripod]


BUILDERS = [
    ('cricket_ball', build_cricket_ball),
    ('cricket_stumps', build_cricket_stumps),
    ('pendulum_stand', build_pendulum_stand),
    ('helical_spring', build_spring),
    ('lab_beaker', build_lab_beaker),
    ('glass_prism', build_glass_prism),
    ('convex_lens', build_convex_lens),
    ('bar_magnet', build_bar_magnet),
    ('resistor', build_resistor),
    ('water_molecule', build_water_molecule),
    ('satellite', build_satellite),
    ('gear_pulley', build_gear_pulley),
    ('lab_table', build_lab_table),
    ('telescope', build_telescope),
]


def export_glb(path, lod):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH' and not obj.hide_render:
            obj.select_set(True)
            if lod != 'lod0':
                ratio = 0.5 if lod == 'lod1' else 0.2
                mod = obj.modifiers.new('LOD_Decimate', 'DECIMATE')
                mod.ratio = ratio
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
    )


def main():
    argv = sys.argv
    argv = argv[argv.index('--') + 1:] if '--' in argv else []
    parser = argparse.ArgumentParser(description='Generate MathGem procedural Blender assets')
    parser.add_argument('--out', default='assets/blender', help='output directory for GLB files')
    parser.add_argument('--lod', default='all', choices=['all', 'lod0', 'lod1', 'lod2', 'none'], help='LOD exports')
    parser.add_argument('--only', default='', help='comma-separated asset names')
    args = parser.parse_args(argv)
    out_dir = os.path.abspath(args.out)
    os.makedirs(out_dir, exist_ok=True)

    wanted = [s.strip() for s in args.only.split(',') if s.strip()]
    exported = []
    for name, fn in BUILDERS:
        if wanted and name not in wanted:
            continue
        reset_scene()
        fn()
        lods = ['lod0', 'lod1', 'lod2'] if args.lod == 'all' else ([] if args.lod == 'none' else [args.lod])
        for lod in lods:
            path = os.path.join(out_dir, f'{name}_{lod}.glb')
            export_glb(path, lod)
            exported.append(path)
            print('exported', path)
        if args.lod == 'none':
            blend = os.path.join(out_dir, f'{name}.blend')
            bpy.ops.wm.save_as_mainfile(filepath=blend)
            exported.append(blend)
            print('saved', blend)
    print(f'Done. {len(exported)} files written to {out_dir}')
    print('Reminder: physics motion must stay driven by mathgem-science.js; do not bake animation clips into these assets.')


if __name__ == '__main__':
    main()

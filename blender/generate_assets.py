#!/usr/bin/env python3
"""
MathGem realistic procedural Blender asset generator — v399.1 (Blender 4.2 LTS)
==============================================================================
Generates original, detailed science/engineering assets with procedural PBR textures,
exports Draco-compressed GLB files (LOD0 + LOD1 where sensible) and writes
assets/blender/manifest.json plus optional Blender Cycles preview renders.

Run:
    blender -b --factory-startup -P blender/generate_assets.py -- \
        --out assets/blender --textures blender/textures [--only cricket_ball] [--preview]

All units are metres (Blender 1 BU = 1 m). All motion stays driven by the
browser's MathGemScience engine — no animation is baked into these assets.
All assets are original MathGem work (MIT licence), generated from code in this file.
"""
import argparse
import datetime
import json
import math
import os
import sys
import time

import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX_CACHE = {}


# ============================================================================
# Scene / utility helpers
# ============================================================================
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    TEX_CACHE.clear()
    for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.images, bpy.data.node_groups):
        for item in list(coll):
            try:
                if item.users == 0:
                    coll.remove(item)
            except Exception:
                pass


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def set_active(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_transform(obj):
    set_active(obj)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def smooth(obj, angle=math.radians(38)):
    for p in obj.data.polygons:
        p.use_smooth = True
    if hasattr(obj, 'data') and hasattr(obj.data, 'set_sharp_from_angle'):
        try:
            obj.data.set_sharp_from_angle(angle=angle)
        except Exception:
            pass


def add_bevel(obj, width=0.001, segments=2, angle=math.radians(35)):
    mod = obj.modifiers.new('Bevel', 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = angle
    return mod


def add_subsurf(obj, levels=1):
    mod = obj.modifiers.new('Subsurf', 'SUBSURF')
    mod.levels = levels
    mod.render_levels = levels
    return mod


def uv_box(obj, scale=1.0, offset=(0.0, 0.0)):
    me = obj.data
    layer = me.uv_layers.active or me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if ax == 0:
                u, v = co.y, co.z
            elif ax == 1:
                u, v = co.x, co.z
            else:
                u, v = co.x, co.y
            layer.data[li].uv = (u * scale + offset[0], v * scale + offset[1])


def uv_cylindrical(obj, axis='Z', repeat_u=1.0, repeat_v=1.0):
    me = obj.data
    layer = me.uv_layers.active or me.uv_layers.new(name='UVMap')
    coords = [v.co for v in me.vertices]
    if axis == 'Z':
        zmin = min(c.z for c in coords); zmax = max(c.z for c in coords); span = max(1e-6, zmax - zmin)
        for poly in me.polygons:
            for li in poly.loop_indices:
                c = coords[me.loops[li].vertex_index]
                u = (math.atan2(c.y, c.x) / (2 * math.pi) + 0.5) * repeat_u
                v = ((c.z - zmin) / span) * repeat_v
                layer.data[li].uv = (u, v)
    elif axis == 'X':
        xmin = min(c.x for c in coords); xmax = max(c.x for c in coords); span = max(1e-6, xmax - xmin)
        for poly in me.polygons:
            for li in poly.loop_indices:
                c = coords[me.loops[li].vertex_index]
                u = ((c.x - xmin) / span) * repeat_u
                v = (math.atan2(c.z, c.y) / (2 * math.pi) + 0.5) * repeat_v
                layer.data[li].uv = (u, v)
    else:
        uv_box(obj)


def uv_planar(obj, axes=('X', 'Y'), bounds=None):
    me = obj.data
    layer = me.uv_layers.active or me.uv_layers.new(name='UVMap')
    coords = [v.co for v in me.vertices]
    ax_i = 'XYZ'.index(axes[0]); ax_j = 'XYZ'.index(axes[1])
    if bounds is None:
        b = (min(c[ax_i] for c in coords), max(c[ax_i] for c in coords), min(c[ax_j] for c in coords), max(c[ax_j] for c in coords))
    else:
        b = bounds
    du = max(1e-6, b[1] - b[0]); dv = max(1e-6, b[3] - b[2])
    for poly in me.polygons:
        for li in poly.loop_indices:
            c = coords[me.loops[li].vertex_index]
            layer.data[li].uv = ((c[ax_i] - b[0]) / du, (c[ax_j] - b[2]) / dv)


def bm_to_obj(name, bm, mat=None, smooth_faces=True, uv_mode='box'):
    mesh = bpy.data.meshes.new(name + '_mesh')
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    link(obj)
    if mat:
        obj.data.materials.append(mat)
    if smooth_faces:
        for p in obj.data.polygons:
            p.use_smooth = True
    if uv_mode == 'box':
        uv_box(obj)
    return obj


def add_box(name, size, location=(0, 0, 0), rotation=(0, 0, 0), mat=None, bevel=0.0, seg=2, uv=True):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges) + list(bm.verts), offset=bevel if bevel > 0 else 0.0, segments=seg, affect='EDGES') if bevel > 0 else None
    obj = bm_to_obj(name, bm, mat, smooth_faces=bevel > 0, uv_mode='none' if not uv else 'box')
    obj.location = location
    obj.rotation_euler = rotation
    if uv:
        uv_box(obj, scale=1.0)
    return obj


def add_cylinder(name, radius, depth, location=(0, 0, 0), rotation=(0, 0, 0), vertices=32, mat=None,
                 bevel=0.0, seg=2, radius2=None, caps=True, uv='cyl'):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=radius if radius2 is None else radius2,
                                    depth=depth, end_fill_type='NGON' if caps else 'NOTHING', location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    obj.location = location
    obj.rotation_euler = rotation
    if mat:
        obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=min(bevel, radius * 0.48), segments=seg)
    smooth(obj)
    if uv == 'cyl':
        uv_cylindrical(obj, 'Z')
    elif uv == 'box':
        uv_box(obj)
    return obj


def add_sphere(name, radius, location=(0, 0, 0), segments=32, rings=16, mat=None, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    if mat:
        obj.data.materials.append(mat)
    smooth(obj)
    return obj


def add_torus(name, major, minor, location=(0, 0, 0), rotation=(0, 0, 0), major_seg=48, minor_seg=10, mat=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=major_seg,
                                     minor_segments=minor_seg, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    smooth(obj)
    return obj


def add_arc_tube(name, major, minor, arc_deg, start_deg=0.0, location=(0, 0, 0), major_seg=28, minor_seg=6, mat=None):
    """Partial torus tube (printed graduation arc) around Z."""
    bm = bmesh.new()
    rings = []
    for i in range(major_seg + 1):
        a = math.radians(start_deg + arc_deg * i / major_seg)
        ring = []
        for j in range(minor_seg):
            b = 2 * math.pi * j / minor_seg
            rr = major + minor * math.cos(b)
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), minor * math.sin(b))))
        rings.append(ring)
    for i in range(major_seg):
        a, b = rings[i], rings[i + 1]
        for j in range(minor_seg):
            j2 = (j + 1) % minor_seg
            bm.faces.new((a[j], b[j], b[j2], a[j2]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.normal_update(); bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new(name, mesh); link(obj); obj.location = location
    if mat:
        obj.data.materials.append(mat)
    smooth(obj)
    return obj


def add_lathe(name, profile, segments=48, mat=None, location=(0, 0, 0), rotation=(0, 0, 0), uv=True, repeat_u=1.0):
    """Surface of revolution around Z from profile [(radius, z), ...] bottom to top."""
    bm = bmesh.new()
    rings = []
    for (r, z) in profile:
        if abs(r) < 1e-7:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / segments), r * math.sin(2 * math.pi * i / segments), z)) for i in range(segments)])
    for a, b in zip(rings[:-1], rings[1:]):
        if len(a) == 1 and len(b) == 1:
            continue
        for i in range(segments):
            j = (i + 1) % segments
            if len(a) == 1:
                bm.faces.new((a[0], b[j], b[i]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    if len(rings[0]) > 1:
        bm.faces.new(list(reversed(rings[0])))
    if len(rings[-1]) > 1:
        bm.faces.new(rings[-1])
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    obj = bm_to_obj(name, bm, mat, smooth_faces=True, uv_mode='none')
    obj.location = location
    obj.rotation_euler = rotation
    if uv:
        uv_cylindrical(obj, 'Z', repeat_u=repeat_u)
    return obj


def add_tube_curve(name, points, thickness, mat=None, resolution=8, cyclic=False):
    """Poly curve with round bevel converted to mesh (used for spring, wires, leads)."""
    cu = bpy.data.curves.new(name + '_curve', 'CURVE')
    cu.dimensions = '3D'
    cu.resolution_u = 1
    cu.bevel_depth = thickness
    cu.bevel_resolution = max(2, resolution // 2)
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(points) - 1)
    for i, p in enumerate(points):
        sp.points[i].co = (p[0], p[1], p[2], 1.0)
    sp.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, cu)
    link(obj)
    if mat:
        cu.materials.append(mat)
    set_active(obj)
    bpy.ops.object.convert(target='MESH')
    obj = bpy.context.active_object
    obj.name = name
    smooth(obj)
    return obj


def add_text(name, text, size, location=(0, 0, 0), rotation=(0, 0, 0), mat=None, extrude=0.0005):
    cu = bpy.data.curves.new(name + '_font', 'FONT')
    cu.body = text
    cu.size = size
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.extrude = extrude
    obj = bpy.data.objects.new(name, cu)
    link(obj)
    if mat:
        cu.materials.append(mat)
    set_active(obj)
    bpy.ops.object.convert(target='MESH')
    obj = bpy.context.active_object
    obj.name = name
    obj.location = location
    obj.rotation_euler = rotation
    return obj


# ============================================================================
# Procedural textures (numpy -> JPEG files in blender/textures/)
# ============================================================================
def _value_noise(w, h, cx, cy, seed):
    rng = np.random.default_rng(int(seed) & 0x7FFFFFFF)
    g = rng.random((cy + 1, cx + 1)).astype(np.float32)
    xs = np.linspace(0, cx, w, endpoint=False); ys = np.linspace(0, cy, h, endpoint=False)
    xi = xs.astype(int); yi = ys.astype(int)
    xf = xs - xi; yf = ys - yi
    u = (xf * xf * (3 - 2 * xf)); v = (yf * yf * (3 - 2 * yf))
    u = np.tile(u, (h, 1)); v = np.tile(v[:, None], (1, w))
    a = g[np.ix_(yi, xi)]; b = g[np.ix_(yi, xi + 1)]
    c = g[np.ix_(yi + 1, xi)]; d = g[np.ix_(yi + 1, xi + 1)]
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v


def fbm(w, h, cx, cy, seed, octaves=4, persistence=0.5):
    out = np.zeros((h, w), np.float32); amp = 1.0; norm = 0.0
    for o in range(octaves):
        out += amp * _value_noise(w, h, max(1, int(cx * (2 ** o))), max(1, int(cy * (2 ** o))), seed + o * 37)
        norm += amp; amp *= persistence
    return out / norm


def normal_from_height(hmap, strength=2.5):
    gy, gx = np.gradient(hmap.astype(np.float32))
    nx = -gx * strength; ny = -gy * strength; nz = np.ones_like(nx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    out = np.stack([nx / ln * 0.5 + 0.5, ny / ln * 0.5 + 0.5, nz / ln * 0.5 + 0.5], axis=-1)
    return np.clip(out, 0, 1)


def hex_rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


def mix(a, b, t):
    t = np.clip(t, 0.0, 1.0)[..., None] if isinstance(t, np.ndarray) and t.ndim == 2 else t
    return a * (1 - t) + b * t


def save_jpeg(tex_dir, name, rgb):
    os.makedirs(tex_dir, exist_ok=True)
    rgb = np.clip(rgb, 0, 1)
    if rgb.ndim == 2:
        rgb = np.stack([rgb, rgb, rgb], axis=-1)
    h, w = rgb.shape[:2]
    arr = np.ones((h, w, 4), np.float32); arr[..., :3] = rgb
    img = bpy.data.images.new('tmp_' + name, w, h, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(arr.ravel())
    path = os.path.join(tex_dir, name + '.jpg')
    img.filepath_raw = path; img.file_format = 'JPEG'; img.save()
    bpy.data.images.remove(img)
    TEX_CACHE.setdefault('_files', {})[name] = path
    return path


def gen_textures(tex_dir):
    """Generate all procedural texture maps once. Returns dict of name -> path."""
    T = {}
    N = 512
    # ---------------- Leather (cricket ball): grain + worn patches ----------------
    grain = fbm(N, N, 90, 90, 11, octaves=4, persistence=0.55)
    grain_fine = fbm(N, N, 220, 220, 12, octaves=2, persistence=0.5)
    blotch = fbm(N, N, 5, 5, 13, octaves=4, persistence=0.55)
    worn = np.clip((blotch - 0.55) * 4.0, 0, 1) * 0.75
    dark = hex_rgb('#6b1212'); mid = hex_rgb('#8e1f1c'); light = hex_rgb('#b86a56')
    base = mix(dark, mid, np.clip((grain - 0.3) * 1.6, 0, 1))
    base = mix(base, light, worn * 0.55)
    # subtle pore speckles
    specks = (_value_noise(N, N, 180, 180, 14) > 0.78).astype(np.float32)
    base = base * (1 - 0.12 * specks[..., None])
    T['leather_base'] = save_jpeg(tex_dir, 'leather_base', base)
    rough = 0.42 + 0.20 * grain + 0.10 * grain_fine - 0.22 * worn
    T['leather_rough'] = save_jpeg(tex_dir, 'leather_rough', np.clip(rough, 0.15, 0.9))
    height = 0.55 * grain + 0.45 * grain_fine - 0.4 * worn * grain
    T['leather_normal'] = save_jpeg(tex_dir, 'leather_normal', normal_from_height(height, 5.5))

    # ---------------- Wood (stumps, bails): long grain ----------------
    W, H = 512, 512
    warp = fbm(W, H, 3, 2, 21, octaves=3) * 10.0
    yy = np.linspace(0, 1, H, dtype=np.float32)[:, None] * np.ones((1, W), np.float32)
    xx = np.linspace(0, 1, W, dtype=np.float32)[None, :] * np.ones((H, 1), np.float32)
    rings = 0.5 + 0.5 * np.sin((xx * 55.0 + warp + 2.5 * fbm(W, H, 8, 2, 22, 3)) * 2 * math.pi)
    grain_h = fbm(W, H, 40, 3, 23, octaves=4, persistence=0.55)
    fine = fbm(W, H, 160, 16, 24, octaves=2)
    wood_light = hex_rgb('#e1c99d'); wood_mid = hex_rgb('#c9a878'); wood_dark = hex_rgb('#9c7a4e')
    base = mix(wood_light, wood_mid, np.clip(rings * 0.6 + grain_h * 0.5, 0, 1))
    base = mix(base, wood_dark, np.clip((grain_h - 0.55) * 2.4, 0, 1) * 0.55)
    base = base * (0.93 + 0.14 * fine[..., None])
    T['wood_base'] = save_jpeg(tex_dir, 'wood_base', base)
    T['wood_rough'] = save_jpeg(tex_dir, 'wood_rough', 0.42 + 0.18 * grain_h + 0.08 * fine)
    T['wood_normal'] = save_jpeg(tex_dir, 'wood_normal', normal_from_height(rings * 0.35 + grain_h * 0.55 + fine * 0.25, 3.0))

    # ---------------- Pitch (cricket pitch): dry clay, cracks, worn strip, grass edges ----------------
    PW, PH = 1024, 256
    clay = fbm(PW, PH, 18, 5, 31, octaves=4); finec = fbm(PW, PH, 140, 36, 32, octaves=2)
    xcoords = np.linspace(0, 1, PW, dtype=np.float32)[None, :] * np.ones((PH, 1), np.float32)
    ycoords = np.linspace(0, 1, PH, dtype=np.float32)[:, None] * np.ones((1, PW), np.float32)
    base_c = mix(hex_rgb('#c2a778'), hex_rgb('#a88b5e'), np.clip(clay * 0.8 + 0.15 * finec, 0, 1))
    # green grass fringe at the long edges (v near 0 and 1)
    edge = np.clip((np.abs(ycoords - 0.5) - 0.36) / 0.14, 0, 1)
    grass_n = fbm(PW, PH, 160, 40, 33, octaves=3)
    grass = mix(hex_rgb('#527a35'), hex_rgb('#3e6428'), grass_n)
    base_c = mix(base_c, grass, edge * 0.85)
    # darker worn strip through middle
    strip = np.exp(-((ycoords - 0.5) / 0.16) ** 2)
    base_c = base_c * (1 - 0.12 * strip[..., None] * (0.6 + 0.4 * clay[..., None]))
    # cracks: thin dark lines from ridged noise
    ridge = 1.0 - np.abs(2 * fbm(PW, PH, 26, 8, 34, octaves=3) - 1)
    cracks = np.clip((ridge - 0.90) * 18, 0, 1) * (1 - edge * 0.7)
    base_c = mix(base_c, hex_rgb('#5e4a32'), cracks * 0.75)
    T['pitch_base'] = save_jpeg(tex_dir, 'pitch_base', base_c)
    T['pitch_rough'] = save_jpeg(tex_dir, 'pitch_rough', 0.82 + 0.12 * finec - 0.08 * cracks)
    T['pitch_normal'] = save_jpeg(tex_dir, 'pitch_normal', normal_from_height(clay * 0.7 + finec * 0.3 - cracks * 0.9, 3.5))

    # ---------------- Gold MLI foil (satellite) ----------------
    cr = np.abs(2 * fbm(N, N, 12, 12, 41, octaves=5, persistence=0.6) - 1)
    cr2 = np.abs(2 * fbm(N, N, 30, 30, 42, octaves=4) - 1)
    foil_h = np.power(1 - cr, 2) * 0.7 + cr2 * 0.3
    base_f = mix(hex_rgb('#8c5a0c'), hex_rgb('#e2b13c'), foil_h)
    base_f = mix(base_f, hex_rgb('#fff0b0'), np.clip((foil_h - 0.72) * 3, 0, 1) * 0.6)
    T['foil_base'] = save_jpeg(tex_dir, 'foil_base', base_f)
    T['foil_rough'] = save_jpeg(tex_dir, 'foil_rough', 0.22 + 0.35 * (1 - foil_h) + 0.1 * cr2)
    T['foil_normal'] = save_jpeg(tex_dir, 'foil_normal', normal_from_height(foil_h, 7.0))

    # ---------------- Solar panel cells ----------------
    SW, SH = 512, 256
    cell = np.zeros((SH, SW, 3), np.float32); cell[:, :] = hex_rgb('#12265a')
    rr = np.random.default_rng(51)
    # faint blue cell variation
    for r in range(4):
        for c in range(8):
            x0 = int(c * SW / 8); y0 = int(r * SH / 4)
            col = hex_rgb('#17346e') * (0.85 + 0.3 * rr.random())
            cell[y0:y0 + SH // 4, x0:x0 + SW // 8] = col
    # fingers
    for c in range(1, 8):
        x = int(c * SW / 8); cell[:, max(0, x - 2):x + 2, :] = hex_rgb('#c8d4e6') * 0.8
    for r in range(1, 4):
        y = int(r * SH / 4); cell[max(0, y - 2):y + 2, :, :] = hex_rgb('#c8d4e6') * 0.8
    # busbars
    for frac in (0.25, 0.75):
        y = int(frac * SH); cell[y - 1:y + 1, :, :] = hex_rgb('#dbe3ef') * 0.85
    T['solar_base'] = save_jpeg(tex_dir, 'solar_base', cell)
    T['solar_rough'] = save_jpeg(tex_dir, 'solar_rough', np.full((SH, SW), 0.16, np.float32) + 0.08 * fbm(SW, SH, 20, 10, 52, 2))
    T['solar_normal'] = save_jpeg(tex_dir, 'solar_normal', normal_from_height(fbm(SW, SH, 8, 8, 53, 2) * 0.2, 1.5))

    # ---------------- Lab table top: dark epoxy laminate with fine speckle ----------------
    spk = (_value_noise(N, N, 260, 260, 61) > 0.86).astype(np.float32)
    base_t = np.ones((N, N, 3), np.float32) * hex_rgb('#20242b')
    base_t = base_t * (0.90 + 0.18 * fbm(N, N, 30, 30, 62, 3)[..., None])
    base_t = mix(base_t, hex_rgb('#7d8794'), spk * 0.35)
    T['table_base'] = save_jpeg(tex_dir, 'table_base', base_t)
    T['table_rough'] = save_jpeg(tex_dir, 'table_rough', 0.36 + 0.16 * fbm(N, N, 40, 40, 63, 3) + 0.15 * spk)
    T['table_normal'] = save_jpeg(tex_dir, 'table_normal', normal_from_height(fbm(N, N, 120, 120, 64, 3), 1.6))

    T['_files'] = dict(T)
    return T


def tex_path(tex_dir, key):
    files = TEX_CACHE.get('_files')
    if files is None:
        T = gen_textures(tex_dir)
        files = T.get('_files', T)
    return files[key]


_IMG_CACHE = {}


def load_image(path, srgb):
    key = (path, srgb)
    if key in _IMG_CACHE:
        return _IMG_CACHE[key]
    img = bpy.data.images.load(path, check_existing=False)
    img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    _IMG_CACHE[key] = img
    return img


def make_pbr(name, color='#888888', metallic=0.0, roughness=0.5, transmission=0.0, ior=1.45, alpha=1.0,
             base_tex=None, rough_tex=None, normal_tex=None, normal_strength=1.0, emission=None,
             emission_strength=0.0, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    if bsdf is None:
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
        out = nt.nodes.get('Material Output') or nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(bsdf.outputs[0], out.inputs[0])

    def put(names, value):
        for nm in names:
            if nm in bsdf.inputs:
                try:
                    bsdf.inputs[nm].default_value = value
                except Exception:
                    pass
                return

    rgba = list(hex_rgb(color)) + [1.0] if isinstance(color, str) else color
    put(['Base Color'], rgba)
    put(['Metallic'], metallic)
    put(['Roughness'], roughness)
    put(['IOR'], ior)
    put(['Transmission Weight', 'Transmission'], transmission)
    put(['Alpha'], alpha)
    if coat:
        put(['Coat Weight', 'Clearcoat'], coat)
        put(['Coat Roughness', 'Clearcoat Roughness'], 0.08)
    if emission is not None:
        put(['Emission Color', 'Emission'], list(hex_rgb(emission)) + [1.0])
        put(['Emission Strength'], emission_strength)
    mat.use_backface_culling = True
    mat.diffuse_color = (rgba[0], rgba[1], rgba[2], alpha)
    if alpha < 1.0:
        try:
            mat.blend_method = 'BLEND'
        except Exception:
            pass
    if transmission > 0:
        try:
            mat.use_screen_refraction = True
        except Exception:
            pass
    if base_tex:
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = load_image(base_tex, True)
        nt.links.new(n.outputs['Color'], bsdf.inputs['Base Color'])
    # NOTE: roughness maps are generated for reproducibility in blender/textures/ but are not
    # wired into the GLB material: glTF packs them into large PNG ORM textures. The scalar
    # roughness above plus base-colour/normal maps keeps the web payload small and realistic.
    if normal_tex:
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = load_image(normal_tex, False)
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = normal_strength
        nt.links.new(n.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


# ============================================================================
# Asset builders (each creates objects in the current scene)
# ============================================================================
def build_cricket_ball(tex):
    leather = make_pbr('BallLeather', '#8f1c19', roughness=0.5, base_tex=tex_path(tex, 'leather_base'),
                       rough_tex=tex_path(tex, 'leather_rough'), normal_tex=tex_path(tex, 'leather_normal'), normal_strength=0.9)
    seam_mat = make_pbr('BallSeamThread', '#efe3c8', roughness=0.78)
    R = 0.036
    ball = add_sphere('CricketBall_Ball', R, segments=64, rings=32, mat=leather)
    # real raised seam: two slightly offset torus halves + stitches
    seam = add_torus('CricketBall_SeamCord', R * 1.006, 0.00125, rotation=(math.radians(90), 0, 0), major_seg=64, minor_seg=8, mat=seam_mat)
    seam.scale = (1, 1, 1)
    stitches = []
    for i in range(48):
        a = 2 * math.pi * i / 48
        for side in (-1, 1):
            x = math.cos(a) * R * 1.004
            z = math.sin(a) * R * 1.004
            st = add_sphere(f'Stitch_{i}_{side}', 0.00125, location=(x, side * 0.0038, z), segments=6, rings=3, mat=seam_mat)
            st.scale = (1.7, 0.75, 0.55)
            st.rotation_euler = (0, -a, 0)
            stitches.append(st)
    # join stitches into one mesh for efficiency
    bpy.ops.object.select_all(action='DESELECT')
    for s in stitches:
        s.select_set(True)
    bpy.context.view_layer.objects.active = stitches[0]
    bpy.ops.object.join()
    stitches_obj = bpy.context.active_object
    stitches_obj.name = 'CricketBall_Stitches'
    return {'note': 'r = 0.036 m (regulation circumference 22.6 cm); raised cord seam + 96 stitches; procedural leather grain/worn patches',
            'origin': 'centre of sphere; rotation axis Z (spin around Y in glTF)', 'materials': ['BallLeather', 'BallSeamThread']}


def build_cricket_stumps(tex):
    wood = make_pbr('StumpWood', '#d8bd8f', roughness=0.55, base_tex=tex_path(tex, 'wood_base'),
                    rough_tex=tex_path(tex, 'wood_rough'), normal_tex=tex_path(tex, 'wood_normal'), normal_strength=0.8)
    wood_end = make_pbr('StumpWoodBand', '#4b3620', roughness=0.6)
    # each stump: turned cylinder 0.7112 m tall, ~0.035 m diameter, rounded top
    total = 0.7112
    xpos = (-0.1143, 0.0, 0.1143)
    for idx, x in enumerate(xpos):
        prof = [(0.0, 0.0), (0.0175, 0.0), (0.0175, 0.012), (0.0185, 0.018), (0.0175, 0.026),
                (0.0168, 0.10), (0.0162, 0.45), (0.0160, 0.655), (0.0168, 0.668), (0.0178, 0.676),
                (0.0176, 0.692), (0.0162, 0.704), (0.012, 0.7105), (0.006, 0.7112), (0.0, 0.7112)]
        st = add_lathe(f'Stump_{idx + 1}', prof, segments=32, mat=wood, location=(x, 0, 0), repeat_u=1.0)
        st['origin'] = 'base centre'
    # bails: turned wooden cylinders 0.111 m long with grooves, lying along X atop stumps
    for idx, x in enumerate((-0.057, 0.057)):
        bay = [(0.0, -0.0555), (0.0032, -0.0555), (0.0038, -0.050), (0.0052, -0.040), (0.0052, 0.040),
               (0.0038, 0.050), (0.0032, 0.0555), (0.0, 0.0555)]
        b = add_lathe(f'Bail_{idx + 1}', bay, segments=20, mat=wood, rotation=(0, math.radians(90), 0),
                      location=(x + 0.057, 0, total + 0.005), repeat_u=1.0)
    # subtle darker ring band near the base of each stump
    for idx, x in enumerate(xpos):
        band = add_cylinder(f'StumpBand_{idx + 1}', 0.0184, 0.004, location=(x, 0, 0.686), vertices=32, mat=wood_end)
    return {'note': '3 regulation stumps (0.7112 m tall, 0.2286 m apart overall) + 2 turned bails; wood grain PBR maps',
            'origin': 'base of stumps at z=0, centred on middle stump', 'materials': ['StumpWood', 'StumpWoodBand']}


def build_cricket_pitch(tex):
    pitch_mat = make_pbr('PitchClay', '#b89c6d', roughness=0.9, base_tex=tex_path(tex, 'pitch_base'),
                         rough_tex=tex_path(tex, 'pitch_rough'), normal_tex=tex_path(tex, 'pitch_normal'), normal_strength=0.6)
    length, width, thick = 20.12, 3.05, 0.012
    # subdivided top plane with slight micro-relief
    nx, ny = 48, 10
    bm = bmesh.new()
    verts = {}
    rng = np.random.default_rng(77)
    for ix in range(nx + 1):
        for iy in range(ny + 1):
            x = -length / 2 + length * ix / nx
            y = -width / 2 + width * iy / ny
            bump = 0.0025 * (math.sin(ix * 1.7 + iy * 0.9) * 0.5 + 0.5) + 0.0015 * rng.random()
            verts[(ix, iy)] = bm.verts.new((x, y, bump))
    for ix in range(nx):
        for iy in range(ny):
            bm.faces.new((verts[(ix, iy)], verts[(ix + 1, iy)], verts[(ix + 1, iy + 1)], verts[(ix, iy + 1)]))
    # side skirt down to z=0
    boundary = [verts[(ix, 0)] for ix in range(nx)] + [verts[(nx, iy)] for iy in range(ny)] + \
               [verts[(ix, ny)] for ix in range(nx, 0, -1)] + [verts[(0, iy)] for iy in range(ny, 0, -1)]
    lower = [bm.verts.new((v.co.x, v.co.y, 0.0)) for v in boundary]
    for i in range(len(boundary)):
        j = (i + 1) % len(boundary)
        bm.faces.new((boundary[i], lower[i], lower[j], boundary[j]))
    bm.normal_update()
    pitch = bm_to_obj('CricketPitch', bm, pitch_mat, smooth_faces=True, uv_mode='none')
    uv_planar(pitch, ('X', 'Y'), (-length / 2, length / 2, -width / 2, width / 2))
    pitch.location = (length / 2, 0, 0.004)
    return {'note': '20.12 m x 3.05 m strip with micro-relief; dry clay, cracks, worn strip and grass fringe textures; extends x=0..20.12 in landed coordinates',
            'origin': 'centre of pitch; in lab place at x=+10.06, z=0', 'materials': ['PitchClay'], 'single_lod': True}


def build_pendulum_stand(tex):
    cast = make_pbr('PendulumCastIron', '#23262c', metallic=0.55, roughness=0.62)
    steel = make_pbr('PendulumSteel', '#aab2bc', metallic=0.92, roughness=0.28)
    brass = make_pbr('PendulumBrass', '#c9973f', metallic=1.0, roughness=0.22)
    string = make_pbr('PendulumString', '#d8d2c0', roughness=0.8)
    base = add_box('PendulumBase', (0.46, 0.30, 0.032), location=(0, 0, 0.016), mat=cast, bevel=0.006)
    add_subsurf(base, 1)
    # rubber feet
    for sx in (-0.19, 0.19):
        for sy in (-0.11, 0.11):
            add_cylinder(f'PendulumFoot_{sx}_{sy}', 0.018, 0.012, location=(sx, sy, -0.002), vertices=20, mat=make_pbr('RubberFoot', '#15171a', roughness=0.85))
    # bolts
    for sx in (-0.16, 0.16):
        add_cylinder(f'PendulumBolt_{sx}', 0.012, 0.006, location=(sx, 0.0, 0.035), vertices=16, mat=steel, bevel=0.001)
    # vertical rod + clamp
    add_cylinder('PendulumRod', 0.0085, 1.22, location=(0, 0, 0.032 + 0.61), vertices=28, mat=steel, bevel=0.0008)
    add_cylinder('PendulumRodCollar', 0.018, 0.035, location=(0, 0, 1.17), vertices=28, mat=cast, bevel=0.002)
    add_cylinder('PendulumBoss', 0.016, 0.04, location=(0, 0, 1.02), vertices=24, mat=cast, bevel=0.0015)
    # horizontal arm
    add_cylinder('PendulumArm', 0.008, 0.36, location=(0.15, 0, 1.17), rotation=(0, math.radians(90), 0), vertices=24, mat=steel, bevel=0.0006)
    # pivot clamp + screw
    add_cylinder('PendulumPivotClamp', 0.019, 0.022, location=(0.33, 0, 1.17), rotation=(math.radians(90), 0, 0), vertices=24, mat=cast, bevel=0.002)
    add_cylinder('PendulumPivotScrew', 0.006, 0.06, location=(0.33, 0, 1.17), rotation=(math.radians(90), 0, 0), vertices=18, mat=steel)
    # suspension string (separate object, origin at pivot) and bob
    pivot = (0.33, 0, 1.17)
    L = 0.92
    bob_r = 0.048
    bob_center = (pivot[0], pivot[1], pivot[2] - L - bob_r)
    add_cylinder('PendulumString', 0.0011, L, location=(pivot[0], 0, pivot[2] - L / 2), vertices=10, mat=string, uv='none')
    add_cylinder('PendulumStringHook', 0.0038, 0.02, location=(bob_center[0], 0, bob_center[2] + bob_r + 0.008), vertices=16, mat=brass)
    bob = add_sphere('PendulumBob', bob_r, location=bob_center, segments=40, rings=24, mat=brass)
    # engraved scale plate on base front
    plate = add_box('PendulumScalePlate', (0.16, 0.004, 0.016), location=(0.10, -0.151, 0.016), mat=make_pbr('ScalePlate', '#c9c9c4', metallic=0.7, roughness=0.35))
    return {'note': 'cast-iron base, steel rod/arm, brass bob (r=0.048 m), suspension L=0.92 m; bob and string are separate objects for live pendulum motion',
            'origin': 'base centre on floor z=0', 'materials': ['PendulumCastIron', 'PendulumSteel', 'PendulumBrass', 'PendulumString']}


def build_spring(tex):
    steel = make_pbr('SpringSteel', '#b6c0cb', metallic=1.0, roughness=0.24, coat=0.25)
    coil_r = 0.05
    height = 0.9
    turns = 15
    wire_r = 0.0045
    pts = []
    n = turns * 28
    for i in range(n + 1):
        a = turns * 2 * math.pi * i / n
        z = 0.04 + (height - 0.08) * i / n
        pts.append((coil_r * math.cos(a), coil_r * math.sin(a), z))
    spring = add_tube_curve('HelicalSpring', pts, wire_r, mat=steel, resolution=8)
    # closed end loops
    add_torus('SpringEndTop', 0.022, 0.0045, location=(coil_r, 0, height - 0.038), rotation=(math.radians(90), 0, 0), major_seg=32, minor_seg=8, mat=steel)
    add_torus('SpringEndBottom', 0.022, 0.0045, location=(coil_r, 0, 0.038), rotation=(math.radians(90), 0, 0), major_seg=32, minor_seg=8, mat=steel)
    return {'note': 'real helical coil (15 turns, 0.05 m radius, 0.9 m free length, 4.5 mm wire); origin at bottom, axis Z; browser scales Z for compression/extension',
            'origin': 'bottom centre; axis Z', 'materials': ['SpringSteel']}


def build_lab_beaker(tex):
    glass = make_pbr('BorosilicateGlass', '#e8f8ff', roughness=0.03, transmission=0.97, ior=1.47, alpha=0.35, coat=0.4)
    liquid = make_pbr('WaterLiquid', '#9fd8ff', roughness=0.04, transmission=0.9, ior=1.33, alpha=0.33)
    enamel = make_pbr('EnamelMarks', '#e4ebf2', roughness=0.42, metallic=0.0)
    H = 0.115; r_out = 0.052; r_in = 0.0486; t = 0.0042
    prof = [(0.0, 0.0), (r_out * 0.82, 0.0), (r_out * 0.92, 0.004), (r_out, 0.012), (r_out, H - 0.006),
            (r_out + 0.003, H), (r_out + 0.002, H + 0.003), (r_out - 0.001, H + 0.003), (r_in + 0.001, H - 0.001),
            (r_in, H - 0.006), (r_in, 0.012), (r_in * 0.9, 0.007), (r_in * 0.75, 0.0055), (0.0, 0.0055)]
    body = add_lathe('BeakerGlass', prof, segments=56, mat=glass)
    # spout (flattened small cone at rim)
    spout = add_cylinder('BeakerSpout', 0.011, 0.01, location=(r_out + 0.003, 0, H + 0.0005), rotation=(0, math.radians(72), 0), vertices=20, mat=glass)
    spout.scale = (1.0, 1.9, 0.4)
    # liquid inside (separate object so UI can hide/alter)
    liq = add_lathe('BeakerLiquid', [(0.0, 0.007), (r_in * 0.78, 0.007), (r_in * 0.94, 0.009), (r_in * 0.99, 0.012),
                                    (r_in * 0.99, 0.066), (0.0, 0.066)], segments=48, mat=liquid)
    # printed enamel graduation arcs (partial, progressively longer, like a real 250 ml beaker)
    for i, ml in enumerate((50, 100, 150, 200, 250)):
        z = 0.016 + 0.088 * (ml / 250.0)
        add_arc_tube(f'BeakerMark_{ml}', r_out + 0.0005, 0.00042, 26 + i * 9, start_deg=-(26 + i * 9) / 2, location=(0, 0, z), major_seg=24, minor_seg=6, mat=enamel)
    return {'note': '250 ml borosilicate beaker: thick lathe wall, rolled rim, spout, liquid (separate BeakerLiquid object), printed enamel graduation arcs',
            'origin': 'base centre at z=0', 'materials': ['BorosilicateGlass', 'WaterLiquid', 'EnamelMarks']}


def build_lab_flask(tex):
    glass = make_pbr('FlaskGlass', '#e8f8ff', roughness=0.03, transmission=0.97, ior=1.47, alpha=0.35, coat=0.4)
    liquid = make_pbr('FlaskSolution', '#f0a25a', roughness=0.04, transmission=0.88, ior=1.35, alpha=0.42)
    H = 0.145
    prof = [(0.0, 0.0), (0.058, 0.0), (0.066, 0.006), (0.062, 0.022), (0.045, 0.070), (0.030, 0.098),
            (0.021, 0.110), (0.019, 0.120), (0.019, 0.140), (0.023, 0.145), (0.021, 0.147), (0.017, 0.144),
            (0.016, 0.138), (0.016, 0.118), (0.018, 0.108), (0.027, 0.096), (0.041, 0.069), (0.058, 0.024),
            (0.060, 0.012), (0.052, 0.007), (0.0, 0.006)]
    body = add_lathe('FlaskGlassBody', prof, segments=56, mat=glass)
    liq = add_lathe('FlaskLiquid', [(0.0, 0.009), (0.052, 0.009), (0.057, 0.016), (0.052, 0.028), (0.040, 0.062), (0.0, 0.064)],
                    segments=48, mat=liquid)
    ring = add_torus('FlaskNeckRing', 0.0205, 0.0018, location=(0, 0, 0.118), major_seg=40, minor_seg=6, mat=glass)
    return {'note': 'Erlenmeyer flask with conical borosilicate body, neck ring, rolled lip and orange solution (separate FlaskLiquid object)',
            'origin': 'base centre at z=0', 'materials': ['FlaskGlass', 'FlaskSolution']}


def build_glass_prism(tex):
    glass = make_pbr('PrismGlass', '#dff4ff', roughness=0.02, transmission=0.97, ior=1.52, alpha=0.4, coat=0.5)
    bm = bmesh.new()
    side = 0.085
    h = side * math.sqrt(3) / 2
    L = 0.13
    pts = [(-side / 2, -h / 3), (side / 2, -h / 3), (0.0, 2 * h / 3)]
    a = [bm.verts.new((x, -L / 2, z + h / 3)) for x, z in pts]
    b = [bm.verts.new((x, L / 2, z + h / 3)) for x, z in pts]
    bm.faces.new(list(reversed(a))); bm.faces.new(b)
    for i in range(3):
        bm.faces.new((a[i], a[(i + 1) % 3], b[(i + 1) % 3], b[i]))
    bm.normal_update(); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    obj = bm_to_obj('GlassPrism', bm, glass, smooth_faces=False, uv_mode='box')
    add_bevel(obj, 0.0012, 2)
    return {'note': 'equilateral crown-glass prism (85 mm side, 130 mm long, IOR 1.52); beveled edges, polished glass',
            'origin': 'centre; long axis Y (range direction in browser)', 'materials': ['PrismGlass'], 'single_lod': True}


def _lens_profile(radius, center_thick, edge_thick, samples=14):
    # returns lathe profile around Z; optical axis = Z (browser rotates if needed)
    pts_front = []
    for i in range(samples + 1):
        r = radius * (1 - i / samples)
        s = math.sqrt(max(0.0, 1 - (r / radius) ** 2))
        z = edge_thick / 2 + (center_thick - edge_thick) / 2 * (s if center_thick > edge_thick else (1 - s))
        pts_front.append((r, -z))
    pts_back = [(r, -z) for (r, z) in pts_front[::-1]]
    prof = pts_front + pts_back
    return prof


def build_convex_lens(tex):
    glass = make_pbr('LensGlass', '#e4f6ff', roughness=0.015, transmission=0.98, ior=1.52, alpha=0.32, coat=0.6)
    # biconvex: thick centre 26 mm, thin edge 3 mm, aperture radius 35 mm
    prof = []
    R_ap = 0.035; tc = 0.026; te = 0.004
    sag = lambda r: (tc - te) / 2 * math.sqrt(max(0.0, 1 - (r / R_ap) ** 2))
    for i in range(17):  # front surface edge -> centre (z>0)
        r = R_ap * (1 - i / 16)
        prof.append((r, te / 2 + sag(r)))
    for i in range(1, 17):  # back surface centre -> edge (z<0)
        r = R_ap * (i / 16)
        prof.append((r, -(te / 2 + sag(r))))
    obj = add_lathe('ConvexLens', prof, segments=56, mat=glass)
    # add a fine ground glass rim band around the edge
    add_torus('ConvexLensEdge', R_ap, 0.0018, location=(0, 0, 0), major_seg=56, minor_seg=6, mat=make_pbr('LensEdgeGlass', '#b9d7e6', roughness=0.28, transmission=0.7, ior=1.5, alpha=0.5))
    return {'note': 'biconvex lens: 70 mm aperture, 26 mm centre thickness, 4 mm edge; glass IOR 1.52; f≈0.10 m for this radius',
            'origin': 'optical centre at z=0; optical axis Z', 'materials': ['LensGlass', 'LensEdgeGlass'], 'single_lod': True}


def build_concave_lens(tex):
    glass = make_pbr('ConcaveLensGlass', '#e4f6ff', roughness=0.015, transmission=0.98, ior=1.52, alpha=0.32, coat=0.6)
    R_ap = 0.035; tc = 0.004; te = 0.018
    prof = []
    for i in range(17):
        r = R_ap * (1 - i / 16)
        s = 1 - math.sqrt(max(0.0, 1 - (r / R_ap) ** 2))
        prof.append((r, te / 2 - (te - tc) / 2 * s))
    for i in range(1, 17):
        r = R_ap * (i / 16)
        s = 1 - math.sqrt(max(0.0, 1 - (r / R_ap) ** 2))
        prof.append((r, -(te / 2 - (te - tc) / 2 * s)))
    obj = add_lathe('ConcaveLens', prof, segments=56, mat=glass)
    add_torus('ConcaveLensEdge', R_ap, 0.0018, major_seg=56, minor_seg=6, mat=make_pbr('ConcaveEdgeGlass', '#b9d7e6', roughness=0.28, transmission=0.7, ior=1.5, alpha=0.5))
    return {'note': 'biconcave lens: 70 mm aperture, 4 mm centre thickness, 18 mm edge; glass IOR 1.52',
            'origin': 'optical centre at z=0; optical axis Z', 'materials': ['ConcaveLensGlass', 'ConcaveEdgeGlass'], 'single_lod': True}


def build_bar_magnet(tex):
    red = make_pbr('MagnetNorth', '#b32229', roughness=0.36, metallic=0.25, coat=0.35)
    blue = make_pbr('MagnetSouth', '#1f4e9c', roughness=0.36, metallic=0.25, coat=0.35)
    chrome = make_pbr('MagnetChrome', '#c9d0d7', metallic=1.0, roughness=0.18)
    white = make_pbr('MagnetMark', '#f2f4f6', roughness=0.4)
    L, W, H = 0.10, 0.032, 0.032
    # two painted halves with tiny center gap look, beveled
    north = add_box('MagnetNorthHalf', (L / 2 - 0.0005, W, H), location=(-L / 4, 0, 0), mat=red, bevel=0.003, seg=3)
    south = add_box('MagnetSouthHalf', (L / 2 - 0.0005, W, H), location=(L / 4, 0, 0), mat=blue, bevel=0.003, seg=3)
    # bright pole faces (end plates)
    add_box('MagnetPoleN', (0.002, W * 0.98, H * 0.98), location=(-L / 2 - 0.0005, 0, 0), mat=chrome, bevel=0.001)
    add_box('MagnetPoleS', (0.002, W * 0.98, H * 0.98), location=(L / 2 + 0.0005, 0, 0), mat=chrome, bevel=0.001)
    # N and S markings on both faces (simple vector bars, no external font needed)
    for side, mat, sign in ((-1, white, -1), (1, white, 1)):
        y = side * (W / 2 + 0.0004)
        # raised white "N" / "S" converted from Blender text
        txt = add_text(f'MagnetLabel_{"N" if sign < 0 else "S"}', 'N' if sign < 0 else 'S', 0.017,
                       location=(-L / 4 if sign < 0 else L / 4, y, 0),
                       rotation=(math.radians(90) if side > 0 else math.radians(-90), 0, 0), mat=white, extrude=0.0006)
        if side < 0:
            txt.rotation_euler = (math.radians(-90), math.radians(180), 0)
    # hanging ring
    add_torus('MagnetRing', 0.012, 0.0025, location=(0, 0, -H / 2 - 0.008), rotation=(math.radians(90), 0, 0), major_seg=32, minor_seg=8, mat=chrome)
    return {'note': 'bar magnet 100 x 32 x 32 mm, painted N/S poles with chrome end plates, raised letters and hanging ring',
            'origin': 'centre; long axis X', 'materials': ['MagnetNorth', 'MagnetSouth', 'MagnetChrome', 'MagnetMark']}


def build_resistor(tex):
    body_mat = make_pbr('ResistorBody', '#d5bf8c', roughness=0.55)
    band_colors = [('ResistorBandBrown', '#5b3118'), ('ResistorBandBlack', '#131416'), ('ResistorBandRed', '#b41f24'), ('ResistorBandGold', '#c79a3a')]
    metal = make_pbr('ResistorLead', '#c2c8cf', metallic=0.95, roughness=0.2)
    body = add_cylinder('ResistorBody', 0.0031, 0.012, rotation=(0, math.radians(90), 0), vertices=28, mat=body_mat, bevel=0.0008, seg=3)
    # end caps
    add_cylinder('ResistorCapL', 0.00325, 0.0018, location=(-0.0054, 0, 0), rotation=(0, math.radians(90), 0), vertices=28, mat=metal, bevel=0.0004)
    add_cylinder('ResistorCapR', 0.00325, 0.0018, location=(0.0054, 0, 0), rotation=(0, math.radians(90), 0), vertices=28, mat=metal, bevel=0.0004)
    xs = (-0.0036, -0.0018, -0.0002, 0.0022)
    for i, (nm, col) in enumerate(band_colors):
        m = make_pbr(nm, col, roughness=0.42, metallic=0.05)
        add_cylinder(f'ResistorBand_{i + 1}', 0.0033, 0.0011, location=(xs[i], 0, 0), rotation=(0, math.radians(90), 0), vertices=28, mat=m)
    # bent wire leads
    for side in (-1, 1):
        x_end = side * 0.0088
        pts = [(x_end, 0, 0), (side * 0.015, 0, 0)]
        for k in range(1, 9):
            a = (k / 8) * (math.pi / 2)
            pts.append((side * (0.015 + 0.006 * math.sin(a)), 0, -0.006 * (1 - math.cos(a))))
        pts.append((side * 0.021, 0, -0.03))
        add_tube_curve(f'ResistorLead_{side}', pts, 0.00045, mat=metal, resolution=6)
    return {'note': 'axial resistor 12 mm body, 1 kΩ colour bands (brown-black-red-gold), chamfered end caps, bent tinned leads',
            'origin': 'centre of body; axis X', 'materials': ['ResistorBody', 'ResistorBandBrown', 'ResistorBandBlack', 'ResistorBandRed', 'ResistorBandGold', 'ResistorLead']}


def build_battery_cell(tex):
    wrap = make_pbr('BatteryWrap', '#1d232c', roughness=0.42, metallic=0.15)
    copper = make_pbr('BatteryCopper', '#c78b3f', metallic=0.95, roughness=0.28)
    steel = make_pbr('BatterySteel', '#b8c0c8', metallic=1.0, roughness=0.22)
    r, h = 0.0072, 0.0505
    body = add_cylinder('BatteryBody', r, h - 0.002, location=(0, 0, h / 2), vertices=36, mat=wrap, bevel=0.0009, seg=2)
    add_cylinder('BatteryTopBand', r + 0.00015, 0.007, location=(0, 0, h - 0.007), vertices=36, mat=copper)
    add_cylinder('BatteryBottomBand', r + 0.00015, 0.004, location=(0, 0, 0.0025), vertices=36, mat=copper)
    add_cylinder('BatteryPositiveCap', 0.0026, 0.0022, location=(0, 0, h + 0.0007), vertices=28, mat=steel, bevel=0.0004)
    add_cylinder('BatteryPositiveRing', 0.0046, 0.0012, location=(0, 0, h - 0.0004), vertices=28, mat=steel)
    add_cylinder('BatteryNegativePlate', r * 0.86, 0.0008, location=(0, 0, -0.0002), vertices=32, mat=steel)
    # label stripes (thin raised bands suggesting print)
    for z in (0.013, 0.017, 0.021):
        add_cylinder(f'BatteryStripe_{z}', r + 0.0002, 0.0016, location=(0, 0, z), vertices=36, mat=steel)
    return {'note': 'AA-size 1.5 V cell (14.4 mm x 50.5 mm), dark wrapper, copper bands, steel positive cap and negative plate',
            'origin': 'base centre; axis Z', 'materials': ['BatteryWrap', 'BatteryCopper', 'BatterySteel']}


def build_water_molecule(tex):
    o_mat = make_pbr('AtomOxygen', '#b01616', roughness=0.3, coat=0.35)
    h_mat = make_pbr('AtomHydrogen', '#eef2f6', roughness=0.28, coat=0.3)
    bond_mat = make_pbr('BondCylinder', '#7e8b99', metallic=0.5, roughness=0.32)
    scale = 1.0  # metres, 0.09584 works; browser scales
    L = 0.09584
    ang = math.radians(104.45)
    half = ang / 2
    o = add_sphere('Oxygen', 0.036, segments=44, rings=24, mat=o_mat)
    h1 = add_sphere('Hydrogen1', 0.023, location=(L * math.sin(half), 0, L * math.cos(half)), segments=36, rings=20, mat=h_mat)
    h2 = add_sphere('Hydrogen2', 0.023, location=(-L * math.sin(half), 0, L * math.cos(half)), segments=36, rings=20, mat=h_mat)
    for i, hobj in enumerate((h1, h2)):
        p1 = Vector((0, 0, 0)); p2 = Vector((hobj.location.x, 0, hobj.location.z))
        mid = (p1 + p2) / 2
        d = p2 - p1
        length = d.length
        rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_euler()
        add_cylinder(f'BondOH_{i + 1}', 0.0135, length * 0.92, location=tuple(mid), rotation=tuple(rot), vertices=24, mat=bond_mat, bevel=0.001)
    return {'note': 'H2O ball-and-stick: O-H = 95.84 pm (drawn in m), H-O-H = 104.45°; CPK colours, glossy atoms, separate atom objects',
            'origin': 'oxygen centre; molecule in XZ plane, angle bisector along Z', 'materials': ['AtomOxygen', 'AtomHydrogen', 'BondCylinder'], 'scale_for_viewer': 4.0}


def build_satellite(tex):
    foil = make_pbr('SatFoil', '#c99a2d', metallic=1.0, roughness=0.32, base_tex=tex_path(tex, 'foil_base'),
                    rough_tex=tex_path(tex, 'foil_rough'), normal_tex=tex_path(tex, 'foil_normal'), normal_strength=1.0)
    solar = make_pbr('SatSolarPanel', '#14306b', metallic=0.45, roughness=0.18, base_tex=tex_path(tex, 'solar_base'),
                     rough_tex=tex_path(tex, 'solar_rough'), normal_tex=tex_path(tex, 'solar_normal'), normal_strength=0.4)
    metal = make_pbr('SatAluminium', '#c3cad2', metallic=0.95, roughness=0.25)
    black = make_pbr('SatBlack', '#14171c', roughness=0.5)
    dish_mat = make_pbr('SatDish', '#e8eaed', roughness=0.35, metallic=0.2)
    bus = add_box('SatelliteBus', (0.62, 0.62, 0.82), location=(0, 0, 0), mat=foil, bevel=0.035, seg=3)
    uv_box(bus, scale=1.1)
    # bus edge rails
    for sx in (-0.32, 0.32):
        for sy in (-0.32, 0.32):
            add_box(f'SatRail_{sx}_{sy}', (0.035, 0.035, 0.84), location=(sx, sy, 0), mat=metal, bevel=0.006)
    # top deck
    add_box('SatelliteTopDeck', (0.58, 0.58, 0.03), location=(0, 0, 0.42), mat=metal, bevel=0.01)
    # solar wings: two panels each side, framed
    for side in (-1, 1):
        for k in range(2):
            cx = side * (0.46 + 0.47 + k * 0.95)
            wing = add_box(f'SolarPanel_{side}_{k}', (0.90, 0.028, 0.68), location=(cx, 0, 0.02), mat=solar, bevel=0.008)
            uv_box(wing, scale=1.0)
            # frame rails
            for zz in (-0.35, 0.35):
                add_box(f'SolarFrameH_{side}_{k}_{zz}', (0.93, 0.036, 0.022), location=(cx, 0, 0.02 + zz), mat=metal, bevel=0.004)
            for xx in (-0.455, 0.455):
                add_box(f'SolarFrameV_{side}_{k}_{xx}', (0.022, 0.036, 0.70), location=(cx + xx, 0, 0.02), mat=metal, bevel=0.004)
        # hinge strut
        add_cylinder(f'SolarHinge_{side}', 0.022, 0.75, location=(side * 0.45, 0, 0.02), rotation=(math.radians(90), 0, 0), vertices=20, mat=metal)
    # high-gain dish on top (lathe bowl facing +Z)
    dish_prof = [(0.0, 0.012), (0.06, 0.014), (0.13, 0.026), (0.20, 0.050), (0.27, 0.088), (0.285, 0.095),
                 (0.28, 0.101), (0.20, 0.063), (0.13, 0.040), (0.06, 0.028), (0.0, 0.027)]
    dish = add_lathe('SatelliteDish', [(r * 0.85, z) for r, z in dish_prof], segments=48, mat=dish_mat, location=(0, 0, 0.46))
    add_cylinder('SatelliteFeedMast', 0.007, 0.26, location=(0, 0, 0.60), vertices=16, mat=metal)
    add_sphere('SatelliteFeedHorn', 0.028, location=(0, 0, 0.735), segments=24, rings=12, mat=metal)
    # thruster nozzles at bottom
    for sx, sy in ((-0.18, -0.18), (0.18, -0.18), (-0.18, 0.18), (0.18, 0.18)):
        add_cylinder(f'SatThruster_{sx}_{sy}', 0.038, 0.07, location=(sx, sy, -0.46), vertices=20, mat=metal, radius2=0.018)
    # whip antennas
    add_cylinder('SatAntenna1', 0.0045, 0.42, location=(-0.24, -0.24, -0.66), vertices=12, mat=metal)
    add_cylinder('SatAntenna2', 0.0045, 0.34, location=(0.24, -0.24, -0.62), vertices=12, mat=metal)
    add_sphere('SatLensPayload', 0.075, location=(0.0, -0.33, 0.08), segments=28, rings=14, mat=black)
    return {'note': 'Earth-observation satellite: gold MLI bus, 4 framed solar panels, high-gain dish with feed, thrusters, whip antennas, optical payload',
            'origin': 'centre of bus at z=0; solar wings along X, dish on +Z', 'materials': ['SatFoil', 'SatSolarPanel', 'SatAluminium', 'SatDish', 'SatBlack']}


def build_spur_gear(tex):
    steel = make_pbr('GearSteel', '#8e98a4', metallic=0.95, roughness=0.28)
    steel_dark = make_pbr('GearSteelDark', '#5a626c', metallic=0.9, roughness=0.4)
    teeth, r_root, r_tip, r_rim_in, width = 24, 0.072, 0.084, 0.058, 0.026
    seg = teeth * 4
    bm = bmesh.new()
    top, bot = [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        phase = i % 4
        r = r_tip if phase in (1, 2) else r_root
        top.append(bm.verts.new((r * math.cos(a), r * math.sin(a), width / 2)))
        bot.append(bm.verts.new((r * math.cos(a), r * math.sin(a), -width / 2)))
    inner_top, inner_bot = [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        inner_top.append(bm.verts.new((r_rim_in * math.cos(a), r_rim_in * math.sin(a), width / 2)))
        inner_bot.append(bm.verts.new((r_rim_in * math.cos(a), r_rim_in * math.sin(a), -width / 2)))
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((top[i], top[j], bot[j], bot[i]))
        bm.faces.new((top[j], top[i], inner_top[i], inner_top[j]))
        bm.faces.new((bot[i], bot[j], inner_bot[j], inner_bot[i]))
        bm.faces.new((inner_top[i], inner_bot[i], inner_bot[j], inner_top[j])) if False else None
    # rim side faces
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((inner_top[i], inner_top[j], inner_bot[j], inner_bot[i]))
    bm.normal_update(); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    ring = bm_to_obj('GearTeethRing', bm, steel, smooth_faces=False, uv_mode='box')
    add_bevel(ring, 0.0018, 2, angle=math.radians(30))
    # spokes: 5 tapered webs from hub to rim
    spoke_objs = [ring]
    for k in range(5):
        a = 2 * math.pi * k / 5
        sp = add_box(f'GearSpoke_{k}', (r_rim_in - 0.022, 0.018, width * 0.62), location=(0, 0, 0), mat=steel_dark, bevel=0.003)
        sp.location = ((r_rim_in + 0.02) / 2 * math.cos(a), (r_rim_in + 0.02) / 2 * math.sin(a), 0)
        sp.rotation_euler = (0, 0, a)
        spoke_objs.append(sp)
    hub = add_cylinder('GearHub', 0.026, width * 1.25, location=(0, 0, 0), vertices=36, mat=steel, bevel=0.003, seg=3)
    boss = add_cylinder('GearBoreRing', 0.015, width * 1.55, location=(0, 0, 0), vertices=32, mat=steel_dark, bevel=0.0015)
    # central bore hole appearance: dark cylinder inset
    bore = add_cylinder('GearBore', 0.0105, width * 1.6, location=(0, 0, 0), vertices=28, mat=make_pbr('GearBoreInner', '#0f1114', roughness=0.8))
    return {'note': '24-tooth spur gear (pitch radius ~78 mm, face width 26 mm) with beveled teeth, 5 spokes, hub and keyed bore',
            'origin': 'gear centre; rotation axis Z', 'materials': ['GearSteel', 'GearSteelDark', 'GearBoreInner']}


def build_pulley(tex):
    steel = make_pbr('PulleySteel', '#9aa4b0', metallic=0.95, roughness=0.3)
    rim_mat = make_pbr('PulleyRim', '#c4ccd4', metallic=1.0, roughness=0.2)
    dark = make_pbr('PulleyGroove', '#23272d', metallic=0.4, roughness=0.55)
    rope = make_pbr('PulleyRope', '#b59f74', roughness=0.85)
    R = 0.062; groove_r = 0.009; width = 0.028
    # wheel profile with rope groove: lathe around Z, then rotate axis to X
    prof = [(0.0, -width / 2), (0.018, -width / 2), (0.022, -width / 2 + 0.002), (0.052, -width / 2),
            (R, -width / 2 + 0.004), (R, -groove_r - 0.002), (R - groove_r, -groove_r * 0.4), (R - groove_r, groove_r * 0.4),
            (R, groove_r + 0.002), (R, width / 2 - 0.004), (0.052, width / 2), (0.022, width / 2 - 0.002), (0.018, width / 2), (0.0, width / 2)]
    wheel = add_lathe('PulleyWheel', prof, segments=56, mat=rim_mat, rotation=(0, math.radians(90), 0))
    # side flanges
    for s in (-1, 1):
        add_torus(f'PulleyFlange_{s}', R - 0.002, 0.0035, location=(s * (width / 2 - 0.001), 0, 0), rotation=(0, math.radians(90), 0), major_seg=56, minor_seg=8, mat=steel)
    add_cylinder('PulleyHub', 0.020, width + 0.03, location=(0, 0, 0), rotation=(0, math.radians(90), 0), vertices=32, mat=steel, bevel=0.003)
    # bracket/yoke + hook
    add_box('PulleyBracketTop', (0.056, 0.006, 0.014), location=(0, 0, R + 0.022), mat=steel, bevel=0.002)
    for s in (-1, 1):
        add_box(f'PulleyBracketSide_{s}', (0.006, 0.014, R + 0.03), location=(s * 0.028, 0, 0.012), mat=steel, bevel=0.0018)
    add_cylinder('PulleyHookShank', 0.005, 0.045, location=(0, 0, R + 0.055), vertices=18, mat=steel, bevel=0.001)
    add_torus('PulleyHook', 0.019, 0.0048, location=(0, 0, R + 0.094), rotation=(math.radians(90), 0, 0), major_seg=36, minor_seg=10, mat=steel)
    # rope gripping the groove (short wraps)
    pts = []
    for k in range(25):
        a = math.radians(-70 + k * 140 / 24)
        rr = R - groove_r * 0.72
        pts.append((groove_r * 0.42 * (k / 24 - 0.5) * 2, math.sin(a) * rr, math.cos(a) * rr + 0.0))
    add_tube_curve('PulleyRopeWrap', [(p[0], p[1], p[2] + 0.012) for p in pts], 0.0042, mat=rope, resolution=8)
    add_cylinder('PulleyRopeTail', 0.0042, 0.3, location=(0, 0, -0.03), vertices=12, mat=rope)
    return {'note': 'single fixed pulley: grooved 124 mm wheel, flanges, yoke, hook and rope wrap; origin at wheel centre, axle along X',
            'origin': 'wheel centre at z=0; rotation axis X', 'materials': ['PulleyRim', 'PulleySteel', 'PulleyRope']}


def build_lab_table(tex):
    top_mat = make_pbr('TableTopEpoxy', '#20242b', roughness=0.42, base_tex=tex_path(tex, 'table_base'),
                       rough_tex=tex_path(tex, 'table_rough'), normal_tex=tex_path(tex, 'table_normal'), normal_strength=0.5)
    frame = make_pbr('TableSteel', '#9ba5b0', metallic=0.9, roughness=0.3)
    dark = make_pbr('TableDarkTrim', '#2a2f36', metallic=0.4, roughness=0.5)
    W, D, H, top_t = 1.8, 0.8, 0.92, 0.04
    top = add_box('LabTableTop', (W, D, top_t), location=(0, 0, H - top_t / 2), mat=top_mat, bevel=0.006, seg=3)
    uv_box(top, scale=1.0)
    # dark edge trim / upstand
    add_box('LabTableEdgeFront', (W + 0.004, 0.012, top_t * 0.8), location=(0, -D / 2 - 0.002, H - top_t / 2), mat=dark, bevel=0.002)
    add_box('LabTableEdgeBack', (W + 0.004, 0.012, top_t * 0.8), location=(0, D / 2 + 0.002, H - top_t / 2), mat=dark, bevel=0.002)
    # legs: square steel tube with levelling feet
    for sx in (-W / 2 + 0.07, W / 2 - 0.07):
        for sy in (-D / 2 + 0.06, D / 2 - 0.06):
            add_box(f'LabTableLeg_{sx:.2f}_{sy:.2f}', (0.045, 0.045, H - top_t - 0.02), location=(sx, sy, (H - top_t - 0.02) / 2 + 0.01), mat=frame, bevel=0.006, seg=2)
            add_cylinder(f'LabTableFoot_{sx:.2f}_{sy:.2f}', 0.028, 0.012, location=(sx, sy, 0.006), vertices=24, mat=dark, bevel=0.002)
    # aprons / cross rails
    for sy in (-D / 2 + 0.06, D / 2 - 0.06):
        add_box(f'LabTableApron_{sy:.2f}', (W - 0.18, 0.03, 0.055), location=(0, sy, H - top_t - 0.045), mat=frame, bevel=0.003)
    for sx in (-W / 2 + 0.07, W / 2 - 0.07):
        add_box(f'LabTableSideRail_{sx:.2f}', (0.03, D - 0.15, 0.055), location=(sx, 0, H - top_t - 0.045), mat=frame, bevel=0.003)
    # lower shelf
    shelf = add_box('LabTableShelf', (W - 0.22, D - 0.16, 0.018), location=(0, 0, 0.24), mat=dark, bevel=0.004)
    # drawer on front apron with handle
    add_box('LabTableDrawer', (0.52, 0.02, 0.115), location=(0.42, -D / 2 + 0.045, H - top_t - 0.088), mat=make_pbr('DrawerFront', '#333941', roughness=0.45, metallic=0.2), bevel=0.004)
    add_cylinder('LabTableDrawerHandle', 0.006, 0.16, location=(0.42, -D / 2 + 0.028, H - top_t - 0.088), rotation=(0, math.radians(90), 0), vertices=16, mat=frame, bevel=0.001)
    # rear power rail with sockets (suggests a real lab bench)
    add_box('LabTablePowerRail', (0.9, 0.05, 0.045), location=(0, D / 2 - 0.035, H - top_t - 0.05), mat=dark, bevel=0.004)
    for sx in (-0.25, 0.0, 0.25):
        add_cylinder(f'LabTableSocket_{sx}', 0.017, 0.008, location=(sx, D / 2 - 0.004, H - top_t - 0.05), rotation=(math.radians(90), 0, 0), vertices=24, mat=top_mat, bevel=0.001)
    return {'note': '1.8 x 0.8 x 0.92 m laboratory bench: dark epoxy top with speckle texture, square-tube steel frame, levelling feet, shelf, drawer, power rail',
            'origin': 'floor centre under table (z=0)', 'materials': ['TableTopEpoxy', 'TableSteel', 'TableDarkTrim', 'DrawerFront']}


def build_telescope(tex):
    tube_mat = make_pbr('TelescopeTube', '#f2f4f7', roughness=0.28, metallic=0.25, coat=0.5)
    trim = make_pbr('TelescopeTrim', '#1d222b', roughness=0.4, metallic=0.5)
    chrome = make_pbr('TelescopeChrome', '#c9d1da', metallic=1.0, roughness=0.18)
    glass = make_pbr('TelescopeObjectiveGlass', '#9bcfff', roughness=0.02, transmission=0.92, ior=1.52, alpha=0.5, coat=0.7)
    rubber = make_pbr('TelescopeRubber', '#14171b', roughness=0.85)
    # tube axis along Y (front objective at -Y), mounted at z~1.28
    O = 0.06
    add_cylinder('TelescopeOpticalTube', 0.062, 0.78, location=(0, 0, 1.28), rotation=(math.radians(90), 0, 0), vertices=48, mat=tube_mat, bevel=0.0025, seg=2)
    # dew shield
    add_cylinder('TelescopeDewShield', 0.070, 0.20, location=(0, -0.49, 1.28), rotation=(math.radians(90), 0, 0), vertices=48, mat=tube_mat, bevel=0.003, seg=2)
    add_torus('TelescopeFrontRim', 0.069, 0.0055, location=(0, -0.59, 1.28), rotation=(math.radians(90), 0, 0), major_seg=48, minor_seg=10, mat=trim)
    # objective lens recessed inside dew shield
    add_cylinder('TelescopeObjectiveLens', 0.060, 0.008, location=(0, -0.56, 1.28), rotation=(math.radians(90), 0, 0), vertices=48, mat=glass)
    # focuser at rear
    add_cylinder('TelescopeFocuserBody', 0.046, 0.095, location=(0, 0.42, 1.28), rotation=(math.radians(90), 0, 0), vertices=36, mat=trim, bevel=0.003)
    add_cylinder('TelescopeFocuserDrawtube', 0.037, 0.12, location=(0, 0.50, 1.28), rotation=(math.radians(90), 0, 0), vertices=32, mat=chrome, bevel=0.0015)
    add_cylinder('TelescopeEyepieceChrome', 0.025, 0.055, location=(0, 0.585, 1.28), rotation=(math.radians(90), 0, 0), vertices=32, mat=chrome, bevel=0.0015)
    add_cylinder('TelescopeEyepieceCup', 0.029, 0.05, location=(0, 0.63, 1.28), rotation=(math.radians(90), 0, 0), vertices=32, mat=rubber, bevel=0.004)
    add_cylinder('TelescopeFocusKnob1', 0.014, 0.03, location=(0.055, 0.47, 1.28), rotation=(0, math.radians(90), 0), vertices=24, mat=trim, bevel=0.002)
    add_cylinder('TelescopeFocusKnob2', 0.014, 0.03, location=(-0.055, 0.47, 1.28), rotation=(0, math.radians(90), 0), vertices=24, mat=trim, bevel=0.002)
    # tube rings + dovetail bar
    for y in (-0.20, 0.16):
        add_torus(f'TelescopeRing_{y}', 0.064, 0.0065, location=(0, y, 1.28), rotation=(math.radians(90), 0, 0), major_seg=48, minor_seg=8, mat=trim)
    add_box('TelescopeDovetail', (0.055, 0.5, 0.014), location=(0, -0.02, 1.212), mat=trim, bevel=0.002)
    # finder scope on top
    add_cylinder('TelescopeFinderTube', 0.021, 0.22, location=(0, 0.20, 1.37), rotation=(math.radians(90), 0, 0), vertices=28, mat=tube_mat, bevel=0.002)
    add_cylinder('TelescopeFinderFront', 0.026, 0.05, location=(0, 0.095, 1.37), rotation=(math.radians(90), 0, 0), vertices=28, mat=trim)
    add_box('TelescopeFinderBracket', (0.024, 0.03, 0.05), location=(0, 0.26, 1.34), mat=trim, bevel=0.002)
    # mount head
    add_cylinder('TelescopeMountBase', 0.045, 0.055, location=(0, 0.0, 1.165), vertices=36, mat=trim, bevel=0.004)
    add_cylinder('TelescopeMountColumn', 0.032, 0.10, location=(0, 0.0, 1.09), vertices=32, mat=trim, bevel=0.003)
    add_box('TelescopeMountArm', (0.09, 0.045, 0.11), location=(0, 0.0, 1.10), mat=trim, bevel=0.006)
    for sx in (-1, 1):
        add_cylinder(f'TelescopeAltKnob_{sx}', 0.024, 0.028, location=(sx * 0.062, 0.0, 1.14), rotation=(0, math.radians(90), 0), vertices=28, mat=trim, bevel=0.004)
    # tripod: three legs with spreader
    hub_z = 1.04
    for k in range(3):
        a = math.radians(90 + k * 120)
        top = Vector((0, 0, hub_z))
        foot = Vector((0.42 * math.cos(a), 0.42 * math.sin(a), 0.02))
        d = foot - top; mid = (top + foot) / 2
        leg = add_cylinder(f'TelescopeLeg_{k}', 0.016, d.length, location=tuple(mid), vertices=20, mat=trim, bevel=0.002, seg=2)
        leg.rotation_euler = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_euler()
        # inner extension leg (two-stage) near the foot
        mid2 = top + d * 0.72
        leg2 = add_cylinder(f'TelescopeLegInner_{k}', 0.011, d.length * 0.46, location=tuple(mid2), vertices=18, mat=chrome)
        leg2.rotation_euler = leg.rotation_euler
        add_cylinder(f'TelescopeLegClamp_{k}', 0.021, 0.035, location=tuple(top + d * 0.62), vertices=20, mat=trim)
        add_sphere(f'TelescopeLegFoot_{k}', 0.020, location=tuple(foot), segments=18, rings=10, mat=rubber)
        # spreader arm
        sp_top = Vector((0, 0, 0.42))
        sp_foot = top + d * (0.42 / d.length)
        sd = sp_foot - sp_top
        arm = add_cylinder(f'TelescopeSpreader_{k}', 0.007, sd.length, location=tuple((sp_top + sp_foot) / 2), vertices=16, mat=trim)
        arm.rotation_euler = Vector((0, 0, 1)).rotation_difference(sd.normalized()).to_euler()
    add_cylinder('TelescopeTripodHub', 0.058, 0.035, location=(0, 0, hub_z), vertices=32, mat=trim, bevel=0.003)
    return {'note': '80 mm refractor telescope on alt-az tripod: dew shield, objective lens (glass), focuser, eyepiece, finder scope, tube rings, three two-stage legs and spreader',
            'origin': 'floor centre between tripod feet z=0; tube axis along Y at z≈1.28', 'materials': ['TelescopeTube', 'TelescopeTrim', 'TelescopeChrome', 'TelescopeObjectiveGlass', 'TelescopeRubber']}


ASSETS = [
    ('cricket_ball', 'Cricket ball', 'Sports', build_cricket_ball),
    ('cricket_stumps', 'Stumps and bails', 'Sports', build_cricket_stumps),
    ('cricket_pitch', 'Cricket pitch', 'Sports', build_cricket_pitch),
    ('pendulum_stand', 'Pendulum stand', 'Physics · Mechanics', build_pendulum_stand),
    ('helical_spring', 'Helical spring', 'Physics · Oscillations', build_spring),
    ('lab_beaker', 'Glass beaker', 'Chemistry · Laboratory', build_lab_beaker),
    ('lab_flask', 'Erlenmeyer flask', 'Chemistry · Laboratory', build_lab_flask),
    ('glass_prism', 'Glass prism', 'Physics · Optics', build_glass_prism),
    ('convex_lens', 'Convex lens', 'Physics · Optics', build_convex_lens),
    ('concave_lens', 'Concave lens', 'Physics · Optics', build_concave_lens),
    ('bar_magnet', 'Bar magnet', 'Physics · Magnetism', build_bar_magnet),
    ('resistor', 'Resistor', 'Physics · Circuits', build_resistor),
    ('battery_cell', 'Battery cell', 'Physics · Circuits', build_battery_cell),
    ('h2o_molecule', 'Water molecule (H2O)', 'Chemistry · Molecules', build_water_molecule),
    ('satellite', 'Satellite', 'Earth & Space', build_satellite),
    ('spur_gear', 'Spur gear', 'Engineering · Mechanics', build_spur_gear),
    ('pulley', 'Pulley', 'Engineering · Mechanics', build_pulley),
    ('lab_table', 'Laboratory table', 'Laboratory', build_lab_table),
    ('telescope', 'Telescope', 'Astronomy · Optics', build_telescope),
]


# ============================================================================
# Export
# ============================================================================
def scene_objects():
    return [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.hide_render]


def scene_bounds():
    mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
    dg = bpy.context.evaluated_depsgraph_get()
    for o in scene_objects():
        eo = o.evaluated_get(dg)
        for c in eo.bound_box:
            w = eo.matrix_world @ Vector(c)
            mins.x = min(mins.x, w.x); mins.y = min(mins.y, w.y); mins.z = min(mins.z, w.z)
            maxs.x = max(maxs.x, w.x); maxs.y = max(maxs.y, w.y); maxs.z = max(maxs.z, w.z)
    return mins, maxs


def scene_tris():
    dg = bpy.context.evaluated_depsgraph_get()
    total = 0
    for o in scene_objects():
        eo = o.evaluated_get(dg)
        me = eo.to_mesh()
        me.calc_loop_triangles()
        total += len(me.loop_triangles)
        eo.to_mesh_clear()
    return total


def export_glb(path, draco=True, lod=None, decimate_ratio=None):
    bpy.ops.object.select_all(action='DESELECT')
    meshes = scene_objects()
    for o in meshes:
        o.select_set(True)
    added = []
    if decimate_ratio is not None and decimate_ratio < 1.0:
        for o in meshes:
            mod = o.modifiers.new('LODDecimate', 'DECIMATE')
            mod.ratio = decimate_ratio
            mod.use_collapse_triangulate = True
            added.append((o, mod))
    bpy.context.view_layer.objects.active = meshes[0]
    kwargs = dict(
        filepath=path, export_format='GLB', use_selection=True, export_apply=True,
        export_yup=True, export_materials='EXPORT', export_cameras=False, export_lights=False,
        export_animations=False, export_extras=False, export_texcoords=True, export_normals=True,
        export_tangents=False, export_image_format='AUTO', export_jpeg_quality=86,
        export_draco_mesh_compression_enable=bool(draco),
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        export_draco_color_quantization=10,
        export_draco_generic_quantization=12,
    )
    bpy.ops.export_scene.gltf(**kwargs)
    for o, mod in added:
        try:
            o.modifiers.remove(mod)
        except Exception:
            pass


def export_asset(aid, name, category, builder, tex_dir, out_dir, draco=True):
    reset_scene()
    meta = builder(tex_dir) or {}
    os.makedirs(out_dir, exist_ok=True)
    tris = scene_tris()
    mins, maxs = scene_bounds()
    dims = [round(maxs.x - mins.x, 4), round(maxs.y - mins.y, 4), round(maxs.z - mins.z, 4)]
    parts = [o.name for o in scene_objects()]
    mats = sorted({m.name for o in scene_objects() for m in o.data.materials if m})
    lod0 = f'{aid}.lod0.glb'
    path0 = os.path.join(out_dir, lod0)
    export_glb(path0, draco=draco)
    entry = {
        'id': aid, 'name': name, 'category': category,
        'file': lod0, 'lod0': lod0, 'lod1': None, 'lod0_bytes': os.path.getsize(path0), 'lod1_bytes': 0,
        'triangles': tris, 'triangles_lod1': 0,
        'dimensions_m': dims, 'parts': parts, 'materials': mats,
        'origin': meta.get('origin', ''), 'note': meta.get('note', ''),
        'single_lod': bool(meta.get('single_lod', False)),
        'scale_for_viewer': meta.get('scale_for_viewer', None),
        'compression': 'Draco (KHR_draco_mesh_compression)' if draco else 'none',
        'license': 'MIT — original MathGem work (generated by blender/generate_assets.py)',
    }
    # LOD1 (used on low quality tiers) for assets with enough geometry
    multi_obj = len(parts) > 1
    if (not meta.get('single_lod')) and tris >= 1800:
        lod1 = f'{aid}.lod1.glb'
        path1 = os.path.join(out_dir, lod1)
        ratio = 0.42 if tris < 9000 else 0.35
        stats = scene_tris()
        export_glb(path1, draco=draco, decimate_ratio=ratio)
        entry['lod1'] = lod1
        entry['lod1_bytes'] = os.path.getsize(path1)
        # measured triangles with modifiers evaluated
        bpy.context.view_layer.update()
        # add decimate temporarily to measure count
        for o in scene_objects():
            mod = o.modifiers.new('LODMeasure', 'DECIMATE'); mod.ratio = ratio; mod.use_collapse_triangulate = True
        entry['triangles_lod1'] = scene_tris()
        for o in scene_objects():
            mod = o.modifiers.get('LODMeasure')
            if mod:
                o.modifiers.remove(mod)
    entry['bytes'] = entry['lod0_bytes'] + entry['lod1_bytes']
    print(f'[asset] {aid}: tris={tris} lod0={entry["lod0_bytes"]}B lod1={entry["lod1_bytes"]}B dims={dims} parts={len(parts)}')
    return entry


# ============================================================================
# Cycles preview render (optional --preview)
# ============================================================================
def render_preview(out_dir, preview_path, asset_ids, samples=24, width=1280, height=720):
    """Import exported GLBs into a lit studio scene and render with Cycles CPU."""
    reset_scene()
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    # studio world
    world = bpy.data.worlds.new('PreviewWorld')
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.085, 0.105, 0.15, 1)
    bg.inputs['Strength'].default_value = 1.5

    # import and arrange in rows
    items = []
    for aid in asset_ids:
        p = os.path.join(out_dir, f'{aid}.lod0.glb')
        if not os.path.exists(p):
            continue
        before = set(bpy.context.scene.objects)
        bpy.ops.import_scene.gltf(filepath=p)
        new = [o for o in bpy.context.scene.objects if o not in before]
        roots = [o for o in new if o.parent is None]
        # compute imported bounds
        mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
        for o in new:
            if o.type == 'MESH':
                for c in o.bound_box:
                    w = o.matrix_world @ Vector(c)
                    mins.x = min(mins.x, w.x); mins.y = min(mins.y, w.y); mins.z = min(mins.z, w.z)
                    maxs.x = max(maxs.x, w.x); maxs.y = max(maxs.y, w.y); maxs.z = max(maxs.z, w.z)
        items.append((aid, roots, new, mins, maxs))
    # arrange scaled to common footprints on rows (parent each imported asset under an anchor empty)
    positions = []
    x = 0.0; row = 0; max_row_w = 2.75
    for aid, roots, new, mins, maxs in items:
        if aid == 'cricket_pitch':
            continue
        size = maxs - mins
        target = 0.70
        if aid in ('lab_table',): target = 1.15
        if aid in ('telescope', 'pendulum_stand'): target = 0.86
        if aid in ('cricket_ball', 'lab_beaker', 'lab_flask', 'glass_prism', 'h2o_molecule', 'bar_magnet'): target = 0.42
        if aid in ('convex_lens', 'concave_lens', 'spur_gear'): target = 0.46
        if aid in ('satellite',): target = 1.05
        if aid == 'cricket_stumps': target = 0.72
        scale = target / max(size.x, size.y, size.z, 1e-6)
        w = size.x * scale; d = size.y * scale; h = size.z * scale
        if x + w > max_row_w and x > 0:
            row += 1; x = 0.0
        anchor = bpy.data.objects.new('ANCHOR_' + aid, None)
        link(anchor)
        for r in roots:
            r.parent = anchor
        positions.append((aid, anchor, roots, mins, maxs, scale, x, row, w, d, h))
        x += w + 0.30
    total_rows = max(1, max(p[7] for p in positions) + 1) if positions else 1
    row_ys = [((total_rows - 1) / 2 - r) * 0.98 for r in range(total_rows)]
    all_min = Vector((1e9, 1e9, 1e9)); all_max = Vector((-1e9, -1e9, -1e9))
    for aid, anchor, roots, mins, maxs, scale, xpos, row, w, d, h in positions:
        center = (mins + maxs) / 2
        anchor.scale = (scale, scale, scale)
        anchor.location.x = xpos + w / 2 - center.x * scale
        anchor.location.y = row_ys[row]
        anchor.location.z = -mins.z * scale
        bpy.context.view_layer.update()
        for o in roots:
            if o.type == 'MESH':
                for c in o.bound_box:
                    wpt = o.matrix_world @ Vector(c)
                    all_min.x = min(all_min.x, wpt.x); all_min.y = min(all_min.y, wpt.y); all_min.z = min(all_min.z, wpt.z)
                    all_max.x = max(all_max.x, wpt.x); all_max.y = max(all_max.y, wpt.y); all_max.z = max(all_max.z, wpt.z)
    # ground plane for contact shadows
    bpy.ops.mesh.primitive_plane_add(size=40, location=(2.2, 0, 0))
    ground = bpy.context.active_object
    gm = bpy.data.materials.new('PreviewGround'); gm.use_nodes = True
    gb = gm.node_tree.nodes.get('Principled BSDF')
    gb.inputs['Base Color'].default_value = (0.11, 0.12, 0.145, 1)
    gb.inputs['Roughness'].default_value = 0.34
    ground.data.materials.append(gm)
    # lights
    def area(name, loc, energy, size, color=(1, 1, 1), rot=(0, 0, 0)):
        data = bpy.data.lights.new(name, 'AREA'); data.energy = energy; data.size = size; data.color = color
        obj = bpy.data.objects.new(name, data); link(obj)
        obj.location = loc; obj.rotation_euler = rot
        return obj
    cx = (all_min.x + all_max.x) / 2 if all_min.x < 1e8 else 2.0
    cy = (all_min.y + all_max.y) / 2 if all_min.y < 1e8 else 0.0
    span_x = max(1.0, all_max.x - all_min.x) if all_min.x < 1e8 else 5.0
    span_y = max(1.0, all_max.y - all_min.y) if all_min.y < 1e8 else 2.0
    area('Key', (cx - 1.8, cy - 2.6, 3.2), 360, 2.6, (1.0, 0.93, 0.84), (math.radians(48), 0, math.radians(35)))
    area('Fill', (cx + 2.8, cy - 1.6, 2.0), 180, 3.0, (0.72, 0.82, 1.0), (math.radians(62), 0, math.radians(125)))
    area('Rim', (cx + 1.6, cy + 2.6, 2.5), 220, 2.0, (1.0, 0.9, 0.8), (math.radians(118), 0, math.radians(200)))
    # camera
    cam_data = bpy.data.cameras.new('PreviewCam'); cam = bpy.data.objects.new('PreviewCam', cam_data); link(cam)
    cam_data.lens = 50
    hfov = 2 * math.atan(18.0 / 50.0)
    vfov = 2 * math.atan((18.0 / (width / height)) / 50.0)
    dist = max((span_x * 1.18) / (2 * math.tan(hfov / 2)), (span_y * 1.32) / (2 * math.tan(vfov / 2)), 3.0)
    cam_z = 2.15 + span_y * 0.22
    target = Vector((cx, cy, 0.30 + (all_max.z if all_max.z < 1e8 else 0.3) * 0.35))
    cam.location = (cx + 0.35, cy - dist * 0.95, cam_z + 0.25)
    d = target - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    scene.render.filepath = preview_path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f'[preview] rendered {preview_path} in {time.time() - t0:.1f}s ({len(positions)} assets)')


# ============================================================================
# Main
# ============================================================================
def main():
    argv = sys.argv
    argv = argv[argv.index('--') + 1:] if '--' in argv else []
    parser = argparse.ArgumentParser(description='Generate MathGem realistic Blender assets')
    parser.add_argument('--out', default=os.path.join(ROOT, 'assets', 'blender'))
    parser.add_argument('--textures', default=os.path.join(ROOT, 'blender', 'textures'))
    parser.add_argument('--only', default='', help='comma-separated asset ids')
    parser.add_argument('--no-draco', action='store_true')
    parser.add_argument('--preview', action='store_true')
    parser.add_argument('--preview-only', action='store_true')
    parser.add_argument('--samples', type=int, default=24)
    args = parser.parse_args(argv)
    out_dir = os.path.abspath(args.out)
    tex_dir = os.path.abspath(args.textures)
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(tex_dir, exist_ok=True)
    wanted = [s.strip() for s in args.only.split(',') if s.strip()]
    draco = not args.no_draco

    manifest_path = os.path.join(out_dir, 'manifest.json')
    old = {}
    if os.path.exists(manifest_path):
        try:
            old = {a['id']: a for a in json.load(open(manifest_path, encoding='utf-8')).get('assets', [])}
        except Exception:
            old = {}

    t_all = time.time()
    if not args.preview_only:
        gen_textures(tex_dir)
        for aid, name, category, builder in ASSETS:
            if wanted and aid not in wanted:
                continue
            old[aid] = export_asset(aid, name, category, builder, tex_dir, out_dir, draco=draco)
        # keep manifest in canonical ASSETS order
        ordered = [old[aid] for aid, _, _, _ in ASSETS if aid in old]
        manifest = {
            'generator': 'blender/generate_assets.py',
            'generator_version': '1.1.0',
            'blender_version': bpy.app.version_string,
            'generated_at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
            'units': 'metres',
            'up_axis': 'glTF Y-up (Blender Z-up converted on export)',
            'compression': 'Draco (KHR_draco_mesh_compression)' if draco else 'none',
            'license': 'MIT — original MathGem work. Generated procedurally from code in blender/generate_assets.py; no third-party models or image assets.',
            'total_bytes': sum(a['bytes'] for a in ordered),
            'total_lod0_bytes': sum(a['lod0_bytes'] for a in ordered),
            'asset_count': len(ordered),
            'assets': ordered,
        }
        with open(manifest_path, 'w', encoding='utf-8') as f:
            json.dump(manifest, f, indent=2)
        print(f'[manifest] {manifest_path}: {len(ordered)} assets, total={manifest["total_bytes"]}B in {time.time() - t_all:.1f}s')

    if args.preview or args.preview_only:
        sheets = [
            ('blender_assets_preview_lab.png', ['cricket_ball', 'cricket_stumps', 'lab_beaker', 'lab_flask', 'glass_prism', 'convex_lens', 'bar_magnet', 'resistor', 'h2o_molecule', 'battery_cell']),
            ('blender_assets_preview_equipment.png', ['pendulum_stand', 'helical_spring', 'spur_gear', 'pulley', 'telescope', 'satellite', 'lab_table']),
        ]
        for fname, preview_ids in sheets:
            preview_path = os.path.join(ROOT, 'qa', 'screenshots', fname)
            os.makedirs(os.path.dirname(preview_path), exist_ok=True)
            render_preview(out_dir, preview_path, preview_ids, samples=args.samples)


if __name__ == '__main__':
    main()

"""Measure an asset, compare it with its spec, and render fixed views. Run through asset.mjs."""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

# Direction from the asset to the camera. A glTF front (+Z) becomes -Y in Blender.
VIEWS = {
    "front": (0, -1, 0),
    "back": (0, 1, 0),
    "left": (1, 0, 0),
    "right": (-1, 0, 0),
    "three-quarter": (0.7, -1, 0.35),
    "topdown": (0.3, -0.4, 0.866),
    "face": (0, -1, 0),
    "bust": (0.7, -1, 0.1),
    "wireframe": (0.7, -1, 0.35),
}
SHEET = ["front", "back", "left", "right", "three-quarter", "topdown", "face", "bust", "wireframe"]
CLIP_FRAMES = 6


def load(path):
    if path.lower().endswith(".blend"):
        bpy.ops.wm.open_mainfile(filepath=path)
        return
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)


def visible_meshes():
    # The glTF importer adds a hidden helper shape for bones.
    return [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.hide_render and o.visible_get()]


def islands(bm):
    seen = set()
    for start in bm.faces:
        if start in seen:
            continue
        seen.add(start)
        stack, group = [start], []
        while stack:
            face = stack.pop()
            group.append(face)
            for edge in face.edges:
                for other in edge.link_faces:
                    if other not in seen:
                        seen.add(other)
                        stack.append(other)
        yield group


def is_inside_out(group):
    volume = 0.0
    for face in group:
        if any(len(e.link_faces) != 2 for e in face.edges):
            return False
        a = face.verts[0].co
        for i in range(1, len(face.verts) - 1):
            volume += a.dot(face.verts[i].co.cross(face.verts[i + 1].co))
    return volume < 0


def measure(objects, outside_size):
    graph = bpy.context.evaluated_depsgraph_get()
    result = dict(triangles=0, vertices=0, draw_calls=0, zero_area_faces=0, inside_out_parts=0,
                  open_edges=0, open_edges_by_mesh={}, edges_with_3_or_more_faces=0, meshes_without_uv=[], vertices_without_weight=0,
                  vertices_over_4_bones=0)
    materials, points = set(), []
    for obj in objects:
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        mesh.calc_loop_triangles()
        result["triangles"] += len(mesh.loop_triangles)
        result["vertices"] += len(mesh.vertices)
        used = {p.material_index for p in mesh.polygons}
        result["draw_calls"] += len(used)
        materials |= {obj.material_slots[i].material for i in used if i < len(obj.material_slots)} - {None}
        if not mesh.uv_layers:
            result["meshes_without_uv"].append(obj.name)
        if obj.name not in outside_size:
            points += [obj.matrix_world @ v.co for v in mesh.vertices]
        if any(m.type == "ARMATURE" for m in obj.modifiers):
            bones = {g.index for g in obj.vertex_groups}
            for vertex in obj.data.vertices:
                count = sum(1 for g in vertex.groups if g.weight > 0 and g.group in bones)
                result["vertices_without_weight"] += count == 0
                result["vertices_over_4_bones"] += count > 4
        bm = bmesh.new()
        bm.from_mesh(mesh)
        # glTF splits vertices at every seam, so weld before looking for holes.
        size = max(obj.dimensions) or 1
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=size * 1e-5)
        result["zero_area_faces"] += sum(1 for f in bm.faces if f.calc_area() < size * size * 1e-12)
        open_here = sum(1 for e in bm.edges if len(e.link_faces) == 1)
        if open_here:
            result["open_edges"] += open_here
            result["open_edges_by_mesh"][obj.name] = open_here
        result["edges_with_3_or_more_faces"] += sum(1 for e in bm.edges if len(e.link_faces) > 2)
        result["inside_out_parts"] += sum(1 for g in islands(bm) if is_inside_out(g))
        bm.free()
        evaluated.to_mesh_clear()
    low = Vector([min(p[i] for p in points) for i in range(3)])
    high = Vector([max(p[i] for p in points) for i in range(3)])
    images = {n.image for m in materials if m.node_tree for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image}
    rigs = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
    fps = bpy.context.scene.render.fps
    result.update(
        meshes=len(objects), materials=sorted(m.name for m in materials),
        textures=[dict(name=i.name, size=list(i.size)) for i in sorted(images, key=lambda i: i.name)],
        size_m=dict(width=round(high.x - low.x, 4), depth=round(high.y - low.y, 4), height=round(high.z - low.z, 4)),
        lowest_point_m=round(low.z, 4),
        bones=sorted(b.name for r in rigs for b in r.data.bones),
        clips=[dict(name=a.name, seconds=round((a.frame_range[1] - a.frame_range[0]) / fps, 3))
               for a in sorted(bpy.data.actions, key=lambda a: a.name)],
    )
    return result, low, high


def compare(m, spec, file_bytes):
    rows = []

    def row(name, target, value, ok):
        rows.append(dict(check=name, target=target, result=value, ok=bool(ok)))

    row("zero-area faces", 0, m["zero_area_faces"], m["zero_area_faces"] == 0)
    row("parts inside out", 0, m["inside_out_parts"], m["inside_out_parts"] == 0)
    if m["bones"]:
        row("vertices without a bone", 0, m["vertices_without_weight"], m["vertices_without_weight"] == 0)
        row("vertices over 4 bones", 0, m["vertices_over_4_bones"], m["vertices_over_4_bones"] == 0)
    if m["textures"]:
        row("meshes without UVs", 0, len(m["meshes_without_uv"]), not m["meshes_without_uv"])
    limits = {"max_triangles": m["triangles"], "max_materials": len(m["materials"]), "max_draw_calls": m["draw_calls"],
              "max_texture_px": max((max(t["size"]) for t in m["textures"]), default=0),
              "max_file_mb": round(file_bytes / 1e6, 3), "max_open_edges": m["open_edges"]}
    known = set(limits) | {"min_triangles", "size_without", "id", "type", "face_at", "height_m", "height_tolerance", "on_ground", "bones", "clips"}
    unknown = sorted(set(spec) - known)
    if unknown:
        raise SystemExit(f"Unknown spec keys: {', '.join(unknown)}. Known: {', '.join(sorted(known))}")
    for key, value in limits.items():
        if key in spec:
            row(key, spec[key], value, value <= spec[key])
    if "min_triangles" in spec:
        row("min_triangles", spec["min_triangles"], m["triangles"], m["triangles"] >= spec["min_triangles"])
    if "height_m" in spec:
        height, tolerance = m["size_m"]["height"], spec.get("height_tolerance", 0.03)
        row("height_m", spec["height_m"], height, abs(height - spec["height_m"]) <= spec["height_m"] * tolerance)
    if spec.get("on_ground"):
        low = m["lowest_point_m"]
        row("lowest point at 0", 0, low, abs(low) <= 0.01 * max(m["size_m"]["height"], 0.01))
    for key, have in (("bones", m["bones"]), ("clips", [c["name"] for c in m["clips"]])):
        if key in spec:
            missing = [n for n in spec[key] if n not in have]
            row(key, spec[key], f"missing {missing}" if missing else "all present", not missing)
    return rows


def setup_scene(size):
    scene = bpy.context.scene
    for obj in list(scene.objects):
        if obj.type in {"LIGHT", "CAMERA"}:
            bpy.data.objects.remove(obj)
    engines = scene.render.bl_rna.properties["engine"].enum_items.keys()
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 32
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    world = bpy.data.worlds.new("inspect")
    scene.world = world
    if not world.node_tree:
        world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs[0].default_value = (0.42, 0.44, 0.48, 1)
    background.inputs[1].default_value = 0.6
    for energy, angles in ((2.0, (50, 0, 35)), (0.5, (60, 0, -120))):
        sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        sun.data.energy = energy
        sun.rotation_euler = [math.radians(a) for a in angles]
        scene.collection.objects.link(sun)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type = "ORTHO"
    scene.collection.objects.link(camera)
    scene.camera = camera
    return scene, camera


def show_wireframe(objects):
    dark = bpy.data.materials.new("inspect-wire")
    dark.diffuse_color = (0.02, 0.02, 0.02, 1)
    if not dark.node_tree:
        dark.use_nodes = True
    shader = next(n for n in dark.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (0.02, 0.02, 0.02, 1)
    plain = bpy.data.materials.new("inspect-plain")
    for obj in objects:
        size = max(obj.dimensions) or 1
        if not obj.data.materials:
            obj.data.materials.append(plain)
        obj.data.materials.append(dark)
        modifier = obj.modifiers.new("inspect-wire", "WIREFRAME")
        modifier.thickness = size * 0.0015
        modifier.use_replace = False
        modifier.use_even_offset = False
        modifier.material_offset = len(obj.data.materials)


def render(objects, low, high, config, spec):
    scene, camera = setup_scene(config["size"])
    names = config["views"] or [
        n for n in SHEET if n not in ("face", "bust") or spec.get("type") == "character" or "face_at" in spec]
    unknown = [n for n in names if n not in VIEWS]
    if unknown:
        raise SystemExit(f"Unknown views: {unknown}. Known: {list(VIEWS)}")
    paths = {}
    corners = [Vector((x, y, z)) for x in (low.x, high.x) for y in (low.y, high.y) for z in (low.z, high.z)]
    for name in sorted(names, key=lambda n: n == "wireframe"):
        if name == "wireframe":
            show_wireframe(objects)
        away = Vector(VIEWS[name]).normalized()
        camera.rotation_euler = away.to_track_quat("Z", "Y").to_euler()
        bpy.context.view_layer.update()
        turn = camera.matrix_world.to_3x3().inverted()
        flat = [turn @ c for c in corners]
        spans = [(min(p[i] for p in flat), max(p[i] for p in flat)) for i in range(3)]
        scale = max(spans[0][1] - spans[0][0], spans[1][1] - spans[1][0]) * 1.08
        center = Vector([(a + b) / 2 for a, b in spans])
        if name in ("face", "bust"):
            tall = high.z - low.z
            scale = tall * (0.2 if name == "face" else 0.36)
            center = turn @ Vector(((low.x + high.x) / 2, (low.y + high.y) / 2, low.z + tall * spec.get("face_at", 0.92)))
        reach = (high - low).length + 1
        camera.data.ortho_scale = scale
        camera.data.clip_end = reach * 3
        camera.location = camera.matrix_world.to_3x3() @ center + away * reach
        paths[name] = scene.render.filepath = os.path.join(config["out"], f"{name}.png")
        bpy.ops.render.render(write_still=True)
    return paths


def play_only(clip):
    """Leave one clip playing. The glTF importer puts each clip on tracks that carry its name."""
    found = False
    blocks = list(bpy.context.scene.objects)
    blocks += [o.data.shape_keys for o in blocks if o.type == "MESH" and o.data.shape_keys]
    for block in blocks:
        data = block.animation_data
        if not data or not data.nla_tracks:
            continue
        data.action = None
        for track in data.nla_tracks:
            track.is_solo = False
            track.mute = track.name != clip
            found |= track.name == clip
    return found


def render_clips(low, high, config):
    """One strip of frames for each clip, from the three-quarter view."""
    scene, camera = setup_scene(config["size"])
    names = sorted({t.name for o in scene.objects if o.animation_data for t in o.animation_data.nla_tracks})
    away = Vector(VIEWS["three-quarter"]).normalized()
    camera.rotation_euler = away.to_track_quat("Z", "Y").to_euler()
    reach = (high - low).length + 1
    camera.data.ortho_scale = max(high - low) * 1.6
    camera.data.clip_end = reach * 3
    camera.location = (low + high) / 2 + away * reach
    for clip in names:
        play_only(clip)
        ends = [s.frame_range for o in scene.objects if o.animation_data for t in o.animation_data.nla_tracks
                if t.name == clip for s in [t.strips[0].action]]
        start, end = min(e[0] for e in ends), max(e[1] for e in ends)
        paths = {}
        for index in range(CLIP_FRAMES):
            frame = start + (end - start) * index / (CLIP_FRAMES - 1)
            scene.frame_set(int(frame), subframe=frame - int(frame))
            paths[index] = scene.render.filepath = os.path.join(config["out"], "frame.png")
            bpy.ops.render.render(write_still=True)
            paths[index] = os.path.join(config["out"], f"frame-{index}.png")
            os.replace(scene.render.filepath, paths[index])
        safe = "".join(c if c.isalnum() or c in "-_" else "-" for c in clip)
        contact_sheet(paths, config["size"], config["out"], f"clip-{safe}.png", list(paths), CLIP_FRAMES)
        for path in paths.values():
            os.remove(path)
        print(f"clip-{safe}.png: {CLIP_FRAMES} frames from start to end")


def contact_sheet(paths, size, out, file="sheet.png", order=SHEET, columns=5):
    names = [n for n in order if n in paths]
    columns = min(columns, len(names))
    rows = math.ceil(len(names) / columns)
    sheet = np.ones((rows * size, columns * size, 4), dtype=np.float32)
    for index, name in enumerate(names):
        image = bpy.data.images.load(paths[name])
        pixels = np.empty(size * size * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        r, c = rows - 1 - index // columns, index % columns
        sheet[r * size:(r + 1) * size, c * size:(c + 1) * size] = pixels.reshape(size, size, 4)
    result = bpy.data.images.new(file, columns * size, rows * size)
    result.pixels.foreach_set(sheet.ravel())
    result.filepath_raw = os.path.join(out, file)
    result.file_format = "PNG"
    result.save()
    return names


def main():
    config = json.loads(sys.argv[sys.argv.index("--") + 1])
    os.makedirs(config["out"], exist_ok=True)
    spec = {}
    if config["spec"]:
        with open(config["spec"], encoding="utf-8") as handle:
            spec = json.load(handle)
    load(config["file"])
    objects = visible_meshes()
    if not objects:
        raise SystemExit("The file has no visible mesh.")
    outside_size = spec.get("size_without", [])
    missing = sorted(set(outside_size) - {o.name for o in objects})
    if missing or len(outside_size) == len(objects):
        raise SystemExit(f"size_without names {missing or 'every mesh'}. Meshes: {[o.name for o in objects]}")
    measured, low, high = measure(objects, outside_size)
    checks = compare(measured, spec, os.path.getsize(config["file"]))
    report = dict(file=config["file"], measured=measured, checks=checks, passed=all(c["ok"] for c in checks))
    with open(os.path.join(config["out"], "report.json"), "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2, ensure_ascii=False)
    print("\n== inspect ==")
    print(f"triangles {measured['triangles']}, materials {len(measured['materials'])}, "
          f"draw calls {measured['draw_calls']}, bones {len(measured['bones'])}, "
          f"clips {len(measured['clips'])}, size {measured['size_m']}")
    if measured["open_edges"]:
        print(f"note: {measured['open_edges']} open edges, {measured['open_edges_by_mesh']}. "
              "Fine for cloth and cards, a hole anywhere else.")
    for check in checks:
        print(f"{'PASS' if check['ok'] else 'FAIL'}  {check['check']}: target {check['target']}, result {check['result']}")
    if config["render"]:
        if measured["clips"] and not config["views"]:
            render_clips(low, high, config)
            bpy.context.scene.frame_set(0)
            play_only(None)
        names = contact_sheet(render(objects, low, high, config, spec), config["size"], config["out"])
        print(f"sheet.png, left to right, top row first: {', '.join(names)}")
    print("The numbers do not judge the look. Open the images.")
    if not report["passed"]:
        sys.exit(1)


main()

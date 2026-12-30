"""Turn a front picture on a plain background into a closed, textured mesh. Run through asset.mjs relief."""
import json
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt


def read_image(path):
    image = bpy.data.images.load(path)
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(height, width, 4)  # row 0 is the bottom


def blur(field, radius):
    kernel = np.ones(2 * radius + 1) / (2 * radius + 1)
    for axis in (0, 1):
        field = np.apply_along_axis(lambda line: np.convolve(np.pad(line, radius, mode="edge"), kernel, "valid"), axis, field)
    return field


def largest_part(mask):
    labels = np.where(mask, np.arange(1, mask.size + 1).reshape(mask.shape), 0)
    while True:
        grown = labels.copy()
        for axis in (0, 1):
            # Running maxima along unbroken runs spread a label across the whole run at once.
            for flip in (False, True):
                view = np.flip(grown, axis) if flip else grown
                view = np.moveaxis(view, axis, 0)
                for i in range(1, view.shape[0]):
                    view[i] = np.where(view[i] > 0, np.maximum(view[i], view[i - 1]), 0)
        if np.array_equal(grown, labels):
            break
        labels = grown
    ids, counts = np.unique(labels[labels > 0], return_counts=True)
    return labels == ids[counts.argmax()]


def find_mask(pixels, threshold):
    if pixels[..., 3].min() < 0.5:
        return largest_part(pixels[..., 3] > 0.5)
    border = np.concatenate([pixels[0], pixels[-1], pixels[:, 0], pixels[:, -1]])[:, :3]
    background = np.median(border, axis=0)
    noise = np.abs(border - background).max(axis=1)
    if np.percentile(noise, 90) > threshold:
        raise SystemExit("The background is not plain. Ask for the picture again on one flat color.")
    different = np.abs(pixels[..., :3] - background).max(axis=2) > threshold
    outside = largest_part(np.pad(~different, 1, constant_values=True))[1:-1, 1:-1]
    return largest_part(~outside)


def outlines(mask):
    """Closed loops of pixel corners, with the inside on the left."""
    padded = np.pad(mask, 1)
    following = {}
    for y, x in zip(*np.nonzero(padded)):
        for dy, dx, a, b in ((-1, 0, (x, y), (x + 1, y)), (0, 1, (x + 1, y), (x + 1, y + 1)),
                             (1, 0, (x + 1, y + 1), (x, y + 1)), (0, -1, (x, y + 1), (x, y))):
            if not padded[y + dy, x + dx]:
                following.setdefault(a, []).append(b)
    while following:
        start = next(iter(following))
        loop, at = [start], start
        while True:
            options = following[at]
            to = options.pop()
            if not options:
                del following[at]
            if to == start:
                break
            loop.append(to)
            at = to
        yield np.array(loop, dtype=float) - 1


def smooth(loop, passes):
    for _ in range(passes):
        loop = (np.roll(loop, 1, 0) + 2 * loop + np.roll(loop, -1, 0)) / 4
    return loop


def simplify(points, tolerance):
    keep = np.zeros(len(points), dtype=bool)
    half = int(np.linalg.norm(points - points[0], axis=1).argmax())
    closed = np.vstack([points, points[:1]])
    stack = [(0, half), (half, len(points))]
    keep[[0, half]] = True
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        line = closed[b] - closed[a]
        away = closed[a + 1:b] - closed[a]
        length = np.linalg.norm(line) or 1
        distance = np.abs(line[0] * away[:, 1] - line[1] * away[:, 0]) / length
        worst = int(distance.argmax())
        if distance[worst] > tolerance:
            middle = a + 1 + worst
            keep[middle] = True
            stack += [(a, middle), (middle, b)]
    return points[keep]


def distance_to(points, loops):
    best = np.full(len(points), np.inf)
    for loop in loops:
        for a, b in zip(loop, np.roll(loop, -1, 0)):
            line = b - a
            share = np.clip(((points - a) @ line) / max(line @ line, 1e-9), 0, 1)
            best = np.minimum(best, np.linalg.norm(points - a - share[:, None] * line, axis=1))
    return best


def main():
    config = json.loads(sys.argv[sys.argv.index("--") + 1])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    pixels = read_image(config["file"])
    step = max(1, round(max(pixels.shape[:2]) / 640))
    small = pixels[::step, ::step]
    mask = find_mask(small, config["threshold"])
    if mask[0].any() or mask[-1].any() or mask[:, 0].any() or mask[:, -1].any():
        raise SystemExit("The asset touches the edge of the picture. Ask for the picture again with a margin.")
    ys, xs = np.nonzero(mask)
    left, right, bottom, top = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    tall = top - bottom
    loops = [simplify(smooth(l, 2), config["tolerance"]) for l in outlines(mask) if len(l) > tall * 0.03]
    loops = [l for l in loops if len(l) > 2]

    spacing = tall / config["detail"]
    grid = np.array([(x + (spacing / 2 if row % 2 else 0), y) for row, y in enumerate(np.arange(bottom, top, spacing * 0.87))
                     for x in np.arange(left, right, spacing)])
    cells = np.clip(grid.astype(int), 0, [mask.shape[1] - 1, mask.shape[0] - 1])
    grid = grid[mask[cells[:, 1], cells[:, 0]]]
    grid = grid[distance_to(grid, loops) > spacing * 0.45]
    points, edges = [], []
    for loop in loops:
        start = len(points)
        points += [Vector(p) for p in loop]
        edges += [(start + i, start + (i + 1) % len(loop)) for i in range(len(loop))]
    points += [Vector(p) for p in grid]
    flat, _, triangles, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-4)
    flat = np.array([tuple(p) for p in flat])
    middle = flat[np.array(triangles)].mean(axis=1).astype(int)
    middle = np.clip(middle, 0, [mask.shape[1] - 1, mask.shape[0] - 1])
    triangles = [t for t, (x, y) in zip(triangles, middle) if mask[y, x]]

    # Thickness: rises like a circle from the outline until the half thickness set for that height.
    scale = config["height"] / tall
    inside = distance_to(flat, loops) * scale
    inside[inside < 1e-7] = 0
    share = (flat[:, 1] - bottom) / tall
    marks = sorted(config["thickness"])
    half = np.interp(share, [m[0] for m in marks], [m[1] / 2 for m in marks])
    reach = np.minimum(inside / half, 1)
    depth = half * np.sqrt(1 - (1 - reach) ** 2)

    used = sorted({i for t in triangles for i in t})
    rim = {i for i in used if inside[i] == 0}
    middle_x = (left + right) / 2
    front, back, vertices, uvs = {}, {}, [], []
    pad = 0.04 * tall
    square = max(right - left, top - bottom) + 2 * pad
    origin = np.array([middle_x - square / 2, bottom - pad])
    for i in used:
        x, z = (flat[i][0] - middle_x) * scale, (flat[i][1] - bottom) * scale - config["origin"] * config["height"]
        front[i] = back[i] = len(vertices)
        vertices.append((x, -depth[i], z))
        uvs.append((flat[i] - origin) / square)
        if i not in rim:
            back[i] = len(vertices)
            vertices.append((x, depth[i], z))
            uvs.append(uvs[-1])
    faces = [tuple(front[i] for i in t) for t in triangles]
    faces += [tuple(back[i] for i in reversed(t)) for t in triangles if not all(i in rim for i in t)]
    # A triangle with all corners on the outline has no thickness, so give its back a middle point.
    for t in triangles:
        if all(i in rim for i in t):
            x, y, z = np.mean([vertices[front[i]] for i in t], axis=0)
            vertices.append((x, y + 0.02 * float(half.max()), z))
            uvs.append(np.mean([uvs[front[i]] for i in t], axis=0))
            a, b, c = (front[i] for i in reversed(t))
            m = len(vertices) - 1
            faces += [(a, b, m), (b, c, m), (c, a, m)]
    mesh = bpy.data.meshes.new(config["name"])
    mesh.from_pydata(vertices, [], faces)
    layer = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    mesh.shade_smooth()
    obj = bpy.data.objects.new(config["name"], mesh)
    bpy.context.scene.collection.objects.link(obj)

    # Texture: the picture, cropped, with the colors at the outline pushed outward so no background shows.
    size = config["texture"]
    axis = (np.arange(size) + 0.5) / size * square
    column = np.clip(((origin[0] + axis) * step).astype(int), 0, pixels.shape[1] - 1)
    line = np.clip(((origin[1] + axis) * step).astype(int), 0, pixels.shape[0] - 1)
    color = pixels[np.ix_(line, column)].copy()
    known = mask[np.clip(line // step, 0, mask.shape[0] - 1)][:, np.clip(column // step, 0, mask.shape[1] - 1)]
    known = blur(known.astype(float), max(2, size // 340)) > 0.98
    for _ in range(size // 48):
        total, weight = np.zeros_like(color), np.zeros(known.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            near = np.roll(known, (dy, dx), (0, 1))
            total += np.roll(color, (dy, dx), (0, 1)) * near[..., None]
            weight += near
        fill = ~known & (weight > 0)
        color[fill] = total[fill] / weight[fill][:, None]
        known |= fill
    color[~known] = np.median(color[known], axis=0)
    color[..., 3] = 1
    texture = bpy.data.images.new(config["name"], size, size)
    texture.pixels.foreach_set(color.astype(np.float32).ravel())
    texture.pack()
    material = bpy.data.materials.new(config["name"])
    if not material.node_tree:
        material.use_nodes = True
    nodes = material.node_tree.nodes
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value = 0.6
    picture = nodes.new("ShaderNodeTexImage")
    picture.image = texture
    material.node_tree.links.new(picture.outputs["Color"], shader.inputs["Base Color"])
    mesh.materials.append(material)

    os.makedirs(os.path.dirname(config["out"]), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(config["out"])[0] + ".blend")
    bpy.ops.export_scene.gltf(filepath=config["out"])
    print(f"relief: {len(faces)} triangles, height {config['height']} m, origin at {config['origin']} of the height, wrote {config['out']}")


main()

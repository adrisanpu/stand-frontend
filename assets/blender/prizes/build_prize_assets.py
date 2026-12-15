"""
Blender 4.2 LTS procedural asset generator for reusable STAND 3D prize models.

Produces for each model ID (chupito, cubata, camiseta, vale_descuento, entrada):
  1. stand-frontend/assets/blender/prizes/<id>.blend   (editable 3D source)
  2. stand-frontend/public/prizes/models/<id>.glb      (lightweight animated web GLB)
  3. stand-frontend/public/prizes/previews/<id>.png    (512x512 transparent static PNG)
  4. stand-backend/layers/stand_common/python/stand_common/prize_models/<id>.png

Run headless:
  blender --background --python stand-frontend/assets/blender/prizes/build_prize_assets.py
"""
import math
import os
import shutil
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
REPO_ROOT = os.path.abspath(os.path.join(FRONTEND_DIR, ".."))
OUT_GLB = os.path.join(FRONTEND_DIR, "public", "prizes", "models")
OUT_PNG = os.path.join(FRONTEND_DIR, "public", "prizes", "previews")
OUT_BACKEND_PNG = os.path.join(
    REPO_ROOT,
    "stand-backend",
    "layers",
    "stand_common",
    "python",
    "stand_common",
    "prize_models",
)

for d in (OUT_GLB, OUT_PNG, OUT_BACKEND_PNG):
    os.makedirs(d, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_smooth(obj):
    if obj.type == "MESH":
        for poly in obj.data.polygons:
            poly.use_smooth = True


def make_mat(
    name,
    color,
    roughness=0.35,
    metallic=0.0,
    alpha=1.0,
    coat=0.0,
    ior=1.45,
    emission=None,
    emission_strength=0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = ior
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    if alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_lathe_mesh(name, profile_rz, segments=40, mat=None, parent=None, location=(0, 0, 0)):
    """Create a revolved mesh from a list of (radius, z) profile points."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for r, z in profile_rz:
        if r <= 1e-5:
            v = bm.verts.new((0.0, 0.0, z))
            rings.append([v])
        else:
            ring = []
            for i in range(segments):
                ang = (2.0 * math.pi * i) / segments
                ring.append(bm.verts.new((r * math.cos(ang), r * math.sin(ang), z)))
            rings.append(ring)

    for idx in range(len(rings) - 1):
        a = rings[idx]
        b = rings[idx + 1]
        if len(a) == 1 and len(b) > 1:
            for i in range(segments):
                bm.faces.new((a[0], b[(i + 1) % segments], b[i]))
        elif len(a) > 1 and len(b) == 1:
            for i in range(segments):
                bm.faces.new((a[i], a[(i + 1) % segments], b[0]))
        elif len(a) > 1 and len(b) > 1:
            for i in range(segments):
                ni = (i + 1) % segments
                bm.faces.new((a[i], a[ni], b[ni], b[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
    if parent:
        obj.parent = parent
    return obj


def add_rounded_box(name, size, bevel=0.04, segments=3, location=(0, 0, 0), rotation=(0, 0, 0), mat=None, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = "ANGLE"
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
    if parent:
        obj.parent = parent
    return obj


def add_idle_animation(root, tilt_x=0.14, float_amp=0.045, frames=120):
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = frames
    scene.render.fps = 30

    root.rotation_mode = "XYZ"
    steps = 8
    for i in range(steps + 1):
        frame = 1 + int(round((frames - 1) * (i / steps)))
        phase = (2.0 * math.pi * i) / steps
        root.rotation_euler = (tilt_x, 0.0, phase)
        root.location = (0.0, 0.0, math.sin(phase) * float_amp)
        root.keyframe_insert(data_path="rotation_euler", frame=frame)
        root.keyframe_insert(data_path="location", frame=frame)

    if root.animation_data and root.animation_data.action:
        root.animation_data.action.name = "IdleSpin"
        for fcurve in root.animation_data.action.fcurves:
            for kp in fcurve.keyframe_points:
                kp.interpolation = "LINEAR" if fcurve.data_path == "rotation_euler" else "BEZIER"


def setup_studio_render(camera_dist=3.6, camera_z=0.95, look_z=0.05):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("PrizeStudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.18, 0.20, 0.25, 1.0)
    bg.inputs["Strength"].default_value = 0.65

    lights = [
        ("KeyLight", (2.8, -3.0, 3.2), (0.98, 0.96, 0.92), 260.0, 2.2),
        ("FillLight", (-3.2, -2.0, 1.6), (0.78, 0.88, 1.0), 115.0, 2.8),
        ("RimLight", (0.2, 3.2, 2.6), (1.0, 0.92, 0.80), 180.0, 2.0),
    ]
    for name, loc, color, energy, size in lights:
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.color = color
        ldata.size = size
        lobj = bpy.data.objects.new(name, ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = loc
        direction = Vector((0.0, 0.0, look_z)) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    cam_data = bpy.data.cameras.new("StudioCamera")
    cam_data.lens = 58
    cam_obj = bpy.data.objects.new("StudioCamera", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = (0.0, -camera_dist, camera_z)
    direction = Vector((0.0, 0.0, look_z)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj


def export_model(model_id, root, camera_dist=3.6, camera_z=0.95, look_z=0.05):
    blend_path = os.path.join(SCRIPT_DIR, f"{model_id}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    glb_path = os.path.join(OUT_GLB, f"{model_id}.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
        export_animations=True,
        export_lights=False,
        export_cameras=False,
    )

    setup_studio_render(camera_dist=camera_dist, camera_z=camera_z, look_z=look_z)
    bpy.context.scene.frame_set(10)
    png_path = os.path.join(OUT_PNG, f"{model_id}.png")
    bpy.context.scene.render.filepath = png_path
    bpy.ops.render.render(write_still=True)

    backend_png_path = os.path.join(OUT_BACKEND_PNG, f"{model_id}.png")
    shutil.copy2(png_path, backend_png_path)
    print(
        f"[{model_id}] blend={os.path.getsize(blend_path)}B, "
        f"glb={os.path.getsize(glb_path)}B, png={os.path.getsize(png_path)}B"
    )


def build_chupito():
    clear_scene()
    root = bpy.data.objects.new("ChupitoRoot", None)
    bpy.context.collection.objects.link(root)

    mat_glass = make_mat("ShotGlassCrystal", (0.90, 0.96, 1.0), roughness=0.06, metallic=0.05, alpha=0.34, coat=1.0, ior=1.52)
    mat_base_glass = make_mat("ShotGlassBase", (0.86, 0.93, 0.98), roughness=0.09, metallic=0.08, alpha=0.58, coat=1.0, ior=1.52)
    mat_spirit = make_mat("AmberSpirit", (0.88, 0.44, 0.05), roughness=0.08, metallic=0.04, alpha=0.92, coat=0.8)
    mat_lime_rind = make_mat("LimeRind", (0.12, 0.48, 0.10), roughness=0.45)
    mat_lime_pulp = make_mat("LimePulp", (0.64, 0.88, 0.24), roughness=0.22, coat=0.5)
    mat_salt = make_mat("SaltRim", (0.95, 0.95, 0.93), roughness=0.72)

    make_lathe_mesh(
        "GlassBase",
        [(0.0, -0.78), (0.42, -0.78), (0.46, -0.74), (0.48, -0.46), (0.41, -0.42), (0.0, -0.42)],
        segments=40,
        mat=mat_base_glass,
        parent=root,
    )
    make_lathe_mesh(
        "GlassBody",
        [
            (0.46, -0.74), (0.49, -0.46), (0.58, 0.56), (0.57, 0.62),
            (0.53, 0.62), (0.51, 0.55), (0.42, -0.40), (0.0, -0.42),
        ],
        segments=44,
        mat=mat_glass,
        parent=root,
    )
    make_lathe_mesh(
        "SpiritLiquid",
        [(0.0, -0.40), (0.40, -0.39), (0.49, 0.34), (0.48, 0.37), (0.32, 0.34), (0.0, 0.33)],
        segments=40,
        mat=mat_spirit,
        parent=root,
    )

    for i in range(28):
        ang = (2.0 * math.pi * i) / 28
        if 0.15 < ang < 0.85:
            continue
        r = 0.555 + 0.01 * math.sin(i * 3.1)
        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=1,
            radius=0.022 + 0.005 * (i % 3),
            location=(r * math.cos(ang), r * math.sin(ang), 0.625),
        )
        grain = bpy.context.active_object
        grain.name = f"Salt_{i}"
        grain.data.materials.append(mat_salt)
        grain.parent = root

    lime_pivot = bpy.data.objects.new("LimeWedgePivot", None)
    bpy.context.collection.objects.link(lime_pivot)
    lime_pivot.location = (0.48, 0.25, 0.63)
    lime_pivot.rotation_euler = (math.radians(24), math.radians(-30), math.radians(32))
    lime_pivot.parent = root

    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.30, depth=0.11, location=(0, 0, 0))
    rind = bpy.context.active_object
    rind.name = "LimeRind"
    rind.scale = (1.0, 0.55, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    rind.data.materials.append(mat_lime_rind)
    set_smooth(rind)
    rind.parent = lime_pivot

    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.26, depth=0.12, location=(0, -0.01, 0))
    pulp = bpy.context.active_object
    pulp.name = "LimePulp"
    pulp.scale = (1.0, 0.50, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    pulp.data.materials.append(mat_lime_pulp)
    set_smooth(pulp)
    pulp.parent = lime_pivot

    add_idle_animation(root, tilt_x=0.16, float_amp=0.04)
    export_model("chupito", root, camera_dist=3.6, camera_z=0.95, look_z=0.02)


def build_cubata():
    clear_scene()
    root = bpy.data.objects.new("CubataRoot", None)
    bpy.context.collection.objects.link(root)

    mat_glass = make_mat("HighballGlass", (0.90, 0.96, 1.0), roughness=0.05, metallic=0.05, alpha=0.30, coat=1.0, ior=1.52)
    mat_base = make_mat("HighballBase", (0.85, 0.93, 0.98), roughness=0.08, metallic=0.08, alpha=0.56, coat=1.0, ior=1.52)
    mat_drink = make_mat("CubataDrink", (0.52, 0.14, 0.03), roughness=0.09, metallic=0.04, alpha=0.92, coat=0.9)
    mat_foam = make_mat("DrinkFizz", (0.86, 0.58, 0.30), roughness=0.22, alpha=0.88)
    mat_ice = make_mat("IceCube", (0.88, 0.96, 1.0), roughness=0.08, metallic=0.02, alpha=0.55, coat=1.0, ior=1.31)
    mat_straw = make_mat("CocktailStraw", (0.95, 0.24, 0.22), roughness=0.24, metallic=0.12, coat=0.6)
    mat_lime_rind = make_mat("CocktailLimeRind", (0.10, 0.50, 0.12), roughness=0.42)
    mat_lime_pulp = make_mat("CocktailLimePulp", (0.66, 0.90, 0.26), roughness=0.20, coat=0.5)

    make_lathe_mesh(
        "HighballBase",
        [(0.0, -0.96), (0.38, -0.96), (0.42, -0.92), (0.44, -0.70), (0.38, -0.66), (0.0, -0.66)],
        segments=40,
        mat=mat_base,
        parent=root,
    )
    make_lathe_mesh(
        "HighballWall",
        [
            (0.42, -0.92), (0.44, -0.70), (0.55, 0.72), (0.54, 0.78),
            (0.50, 0.78), (0.49, 0.71), (0.39, -0.65), (0.0, -0.66),
        ],
        segments=44,
        mat=mat_glass,
        parent=root,
    )
    make_lathe_mesh(
        "DrinkLiquid",
        [(0.0, -0.64), (0.37, -0.63), (0.46, 0.48), (0.45, 0.50), (0.0, 0.49)],
        segments=40,
        mat=mat_drink,
        parent=root,
    )
    make_lathe_mesh(
        "DrinkTopRing",
        [(0.0, 0.49), (0.44, 0.50), (0.46, 0.54), (0.38, 0.55), (0.0, 0.53)],
        segments=36,
        mat=mat_foam,
        parent=root,
    )

    ice_specs = [
        ((-0.14, 0.08, 0.36), (0.35, -0.22, 0.45), (0.28, 0.27, 0.26)),
        ((0.15, -0.10, 0.44), (-0.28, 0.40, -0.30), (0.27, 0.26, 0.25)),
        ((-0.02, -0.14, 0.08), (0.20, 0.32, 0.80), (0.26, 0.26, 0.26)),
        ((0.12, 0.14, -0.24), (-0.30, -0.25, 0.50), (0.25, 0.25, 0.25)),
    ]
    for idx, (loc, rot, sz) in enumerate(ice_specs):
        add_rounded_box(
            f"IceCube_{idx}",
            size=sz,
            bevel=0.045,
            segments=3,
            location=loc,
            rotation=rot,
            mat=mat_ice,
            parent=root,
        )

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=20,
        radius=0.036,
        depth=1.68,
        location=(0.14, 0.04, 0.22),
        rotation=(math.radians(-6), math.radians(15), 0.0),
    )
    straw_main = bpy.context.active_object
    straw_main.name = "StrawStem"
    straw_main.data.materials.append(mat_straw)
    set_smooth(straw_main)
    straw_main.parent = root

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=20,
        radius=0.036,
        depth=0.42,
        location=(0.48, 0.08, 1.06),
        rotation=(math.radians(-6), math.radians(52), 0.0),
    )
    straw_tip = bpy.context.active_object
    straw_tip.name = "StrawTip"
    straw_tip.data.materials.append(mat_straw)
    set_smooth(straw_tip)
    straw_tip.parent = root

    lime_pivot = bpy.data.objects.new("LimeSlicePivot", None)
    bpy.context.collection.objects.link(lime_pivot)
    lime_pivot.location = (-0.42, -0.18, 0.72)
    lime_pivot.rotation_euler = (math.radians(58), math.radians(-26), math.radians(-18))
    lime_pivot.parent = root

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.33, depth=0.075, location=(0, 0, 0))
    rind = bpy.context.active_object
    rind.name = "LimeWheelRind"
    rind.data.materials.append(mat_lime_rind)
    set_smooth(rind)
    rind.parent = lime_pivot

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.285, depth=0.082, location=(0, 0, 0))
    pulp = bpy.context.active_object
    pulp.name = "LimeWheelPulp"
    pulp.data.materials.append(mat_lime_pulp)
    set_smooth(pulp)
    pulp.parent = lime_pivot

    add_idle_animation(root, tilt_x=0.14, float_amp=0.04)
    export_model("cubata", root, camera_dist=4.2, camera_z=1.05, look_z=0.06)


def build_camiseta():
    clear_scene()
    root = bpy.data.objects.new("CamisetaRoot", None)
    bpy.context.collection.objects.link(root)

    mat_fabric = make_mat("CottonMain", (0.14, 0.24, 0.48), roughness=0.78, metallic=0.0, coat=0.05)
    mat_trim = make_mat("CollarTrim", (0.94, 0.95, 0.97), roughness=0.68, metallic=0.0)
    mat_emblem = make_mat("ChestEmblem", (0.96, 0.74, 0.18), roughness=0.34, metallic=0.65, coat=0.4)

    mesh = bpy.data.meshes.new("ShirtTorso")
    bm = bmesh.new()
    segs = 36
    levels = [
        (-0.82, 0.56, 0.21, 0.01),
        (-0.56, 0.54, 0.21, 0.015),
        (-0.22, 0.53, 0.22, 0.02),
        (0.12, 0.57, 0.24, 0.03),
        (0.42, 0.62, 0.25, 0.025),
        (0.64, 0.60, 0.22, 0.01),
        (0.76, 0.44, 0.18, 0.0),
        (0.80, 0.26, 0.16, 0.0),
    ]
    rings = []
    for li, (z, rx, ry, bulge) in enumerate(levels):
        ring = []
        for i in range(segs):
            ang = (2.0 * math.pi * i) / segs
            ca, sa = math.cos(ang), math.sin(ang)
            fold = 0.014 * math.sin(ang * 5.0 + li * 0.6) * max(0.0, 1.0 - (li / len(levels)))
            x = ca * (rx + fold)
            y = sa * (ry + fold) - (bulge if sa < 0 else 0.0)
            dz = -0.10 * max(0.0, -sa) if li == len(levels) - 1 else 0.0
            ring.append(bm.verts.new((x, y, z + dz)))
        rings.append(ring)

    for li in range(len(rings) - 1):
        a, b = rings[li], rings[li + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((a[i], a[ni], b[ni], b[i]))

    bottom_center = bm.verts.new((0.0, 0.0, -0.82))
    for i in range(segs):
        bm.faces.new((bottom_center, rings[0][(i + 1) % segs], rings[0][i]))

    top_center = bm.verts.new((0.0, 0.0, 0.68))
    for i in range(segs):
        bm.faces.new((rings[-1][i], rings[-1][(i + 1) % segs], top_center))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    torso = bpy.data.objects.new("ShirtTorso", mesh)
    bpy.context.collection.objects.link(torso)
    torso.data.materials.append(mat_fabric)
    set_smooth(torso)
    torso.parent = root

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=28,
            radius=0.22,
            depth=0.58,
            location=(side * 0.74, 0.0, 0.44),
            rotation=(0.0, side * math.radians(52), 0.0),
        )
        sleeve = bpy.context.active_object
        sleeve.name = f"Sleeve_{side}"
        sleeve.scale = (1.0, 0.84, 1.0)
        bpy.ops.object.transform_apply(scale=True)
        sleeve.data.materials.append(mat_fabric)
        set_smooth(sleeve)
        sleeve.parent = root

        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.215,
            minor_radius=0.024,
            major_segments=32,
            minor_segments=12,
            location=(side * 0.94, 0.0, 0.28),
            rotation=(0.0, side * math.radians(52), 0.0),
        )
        cuff = bpy.context.active_object
        cuff.name = f"SleeveCuff_{side}"
        cuff.scale = (1.0, 0.84, 1.0)
        bpy.ops.object.transform_apply(scale=True)
        cuff.data.materials.append(mat_trim)
        set_smooth(cuff)
        cuff.parent = root

    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.255,
        minor_radius=0.042,
        major_segments=36,
        minor_segments=14,
        location=(0.0, -0.02, 0.77),
        rotation=(math.radians(14), 0.0, 0.0),
    )
    collar = bpy.context.active_object
    collar.name = "CrewCollar"
    collar.scale = (1.02, 0.70, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    collar.data.materials.append(mat_trim)
    set_smooth(collar)
    collar.parent = root

    for side_y in (-1, 1):
        add_rounded_box(
            f"ChestStripe_{side_y}",
            size=(0.68, 0.025, 0.075),
            bevel=0.008,
            segments=2,
            location=(0.0, side_y * 0.245, 0.24),
            mat=mat_trim,
            parent=root,
        )
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=5,
            radius=0.11,
            depth=0.03,
            location=(0.0, side_y * 0.255, 0.38),
            rotation=(math.radians(90), 0.0, math.radians(18)),
        )
        badge = bpy.context.active_object
        badge.name = f"ShirtBadge_{side_y}"
        badge.data.materials.append(mat_emblem)
        badge.parent = root

    add_idle_animation(root, tilt_x=0.12, float_amp=0.04)
    export_model("camiseta", root, camera_dist=4.1, camera_z=0.72, look_z=0.04)


def build_vale_descuento():
    clear_scene()
    root = bpy.data.objects.new("ValeDescuentoRoot", None)
    bpy.context.collection.objects.link(root)

    mat_card = make_mat("VoucherCard", (0.96, 0.30, 0.22), roughness=0.28, metallic=0.14, coat=0.75)
    mat_gold = make_mat("VoucherGold", (0.96, 0.76, 0.24), roughness=0.20, metallic=0.92, coat=0.5)
    mat_cream = make_mat("VoucherCream", (0.98, 0.96, 0.92), roughness=0.35, metallic=0.04, coat=0.4)
    mat_dark = make_mat("VoucherDark", (0.14, 0.14, 0.18), roughness=0.38, metallic=0.25)

    add_rounded_box(
        "VoucherBody",
        size=(1.76, 0.11, 1.06),
        bevel=0.045,
        segments=3,
        location=(0, 0, 0),
        mat=mat_card,
        parent=root,
    )

    for z in (-0.49, 0.49):
        add_rounded_box(
            f"FrameH_{z}",
            size=(1.68, 0.128, 0.042),
            bevel=0.012,
            segments=2,
            location=(0, 0, z),
            mat=mat_gold,
            parent=root,
        )
    for x in (-0.84, 0.84):
        add_rounded_box(
            f"FrameV_{x}",
            size=(0.042, 0.128, 0.98),
            bevel=0.012,
            segments=2,
            location=(x, 0, 0),
            mat=mat_gold,
            parent=root,
        )

    for x in (-0.85, 0.85):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=24,
            radius=0.12,
            depth=0.135,
            location=(x, 0.0, 0.0),
            rotation=(math.radians(90), 0.0, 0.0),
        )
        notch = bpy.context.active_object
        notch.name = f"VoucherNotch_{x}"
        notch.data.materials.append(mat_dark)
        set_smooth(notch)
        notch.parent = root

    for i in range(7):
        z = -0.36 + i * 0.12
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14,
            radius=0.024,
            depth=0.128,
            location=(0.36, 0.0, z),
            rotation=(math.radians(90), 0.0, 0.0),
        )
        dot = bpy.context.active_object
        dot.name = f"PerfDot_{i}"
        dot.data.materials.append(mat_gold)
        dot.parent = root

    for side_y in (-1, 1):
        y = side_y * 0.068
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=36,
            radius=0.33,
            depth=0.03,
            location=(-0.18, y, 0.0),
            rotation=(math.radians(90), 0.0, 0.0),
        )
        medallion = bpy.context.active_object
        medallion.name = f"Medallion_{side_y}"
        medallion.data.materials.append(mat_cream)
        set_smooth(medallion)
        medallion.parent = root

        add_rounded_box(
            f"PercentSlash_{side_y}",
            size=(0.072, 0.036, 0.44),
            bevel=0.012,
            segments=2,
            location=(-0.18, y + side_y * 0.018, 0.0),
            rotation=(0.0, side_y * math.radians(-34), 0.0),
            mat=mat_card,
            parent=root,
        )
        for ox, oz in ((-0.13, 0.14), (0.13, -0.14)):
            bpy.ops.mesh.primitive_torus_add(
                major_radius=0.072,
                minor_radius=0.026,
                major_segments=24,
                minor_segments=10,
                location=(-0.18 + side_y * ox, y + side_y * 0.020, oz),
                rotation=(math.radians(90), 0.0, 0.0),
            )
            ring = bpy.context.active_object
            ring.name = f"PercentRing_{side_y}_{ox}"
            ring.data.materials.append(mat_card)
            set_smooth(ring)
            ring.parent = root

        for bz, bw in ((0.20, 0.24), (0.04, 0.28), (-0.12, 0.20), (-0.26, 0.24)):
            add_rounded_box(
                f"StubBar_{side_y}_{bz}",
                size=(bw, 0.028, 0.048),
                bevel=0.008,
                segments=2,
                location=(0.59, y + side_y * 0.005, bz),
                mat=mat_cream,
                parent=root,
            )

    add_idle_animation(root, tilt_x=0.14, float_amp=0.04)
    export_model("vale_descuento", root, camera_dist=4.1, camera_z=0.75, look_z=0.0)


def build_entrada():
    clear_scene()
    root = bpy.data.objects.new("EntradaRoot", None)
    bpy.context.collection.objects.link(root)

    mat_ticket = make_mat("TicketNavy", (0.10, 0.14, 0.28), roughness=0.30, metallic=0.18, coat=0.7)
    mat_gold = make_mat("TicketGold", (0.98, 0.78, 0.22), roughness=0.18, metallic=0.94, coat=0.6)
    mat_foil = make_mat("TicketFoil", (0.28, 0.84, 0.94), roughness=0.15, metallic=0.88, coat=0.8)
    mat_cream = make_mat("TicketCream", (0.96, 0.95, 0.92), roughness=0.38, metallic=0.04)

    add_rounded_box(
        "TicketBody",
        size=(1.90, 0.095, 0.94),
        bevel=0.036,
        segments=3,
        location=(0, 0, 0),
        mat=mat_ticket,
        parent=root,
    )

    for z in (-0.43, 0.43):
        add_rounded_box(
            f"TicketBorderH_{z}",
            size=(1.78, 0.112, 0.036),
            bevel=0.01,
            segments=2,
            location=(0, 0, z),
            mat=mat_gold,
            parent=root,
        )

    add_rounded_box(
        "HolographicStrip",
        size=(0.14, 0.108, 0.82),
        bevel=0.01,
        segments=2,
        location=(-0.64, 0.0, 0.0),
        mat=mat_foil,
        parent=root,
    )

    for sx in (-0.91, 0.91):
        for sz in (-0.43, 0.43):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=20,
                radius=0.085,
                depth=0.115,
                location=(sx, 0.0, sz),
                rotation=(math.radians(90), 0.0, 0.0),
            )
            corner = bpy.context.active_object
            corner.name = f"CornerNotch_{sx}_{sz}"
            corner.data.materials.append(mat_gold)
            set_smooth(corner)
            corner.parent = root

    for i in range(7):
        z = -0.33 + i * 0.11
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14,
            radius=0.022,
            depth=0.112,
            location=(0.44, 0.0, z),
            rotation=(math.radians(90), 0.0, 0.0),
        )
        perf = bpy.context.active_object
        perf.name = f"TicketPerf_{i}"
        perf.data.materials.append(mat_cream)
        perf.parent = root

    def create_star_mesh(name, outer_r=0.25, inner_r=0.11, depth=0.036):
        mesh = bpy.data.meshes.new(name)
        bm = bmesh.new()
        pts = []
        for k in range(10):
            ang = math.radians(90 + k * 36)
            r = outer_r if k % 2 == 0 else inner_r
            pts.append((r * math.cos(ang), r * math.sin(ang)))
        front = [bm.verts.new((px, -depth * 0.5, pz)) for px, pz in pts]
        back = [bm.verts.new((px, depth * 0.5, pz)) for px, pz in pts]
        fc = bm.verts.new((0.0, -depth * 0.5 - 0.015, 0.0))
        bc = bm.verts.new((0.0, depth * 0.5 + 0.015, 0.0))
        for k in range(10):
            nk = (k + 1) % 10
            bm.faces.new((fc, front[k], front[nk]))
            bm.faces.new((bc, back[nk], back[k]))
            bm.faces.new((front[k], back[k], back[nk], front[nk]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        return mesh

    for side_y in (-1, 1):
        y = side_y * 0.062
        star_mesh = create_star_mesh(f"VipStarMesh_{side_y}")
        star = bpy.data.objects.new(f"VipStar_{side_y}", star_mesh)
        bpy.context.collection.objects.link(star)
        star.location = (-0.12, y, 0.03)
        star.data.materials.append(mat_gold)
        star.parent = root

        add_rounded_box(
            f"VipBar_{side_y}",
            size=(0.64, 0.025, 0.065),
            bevel=0.008,
            segments=2,
            location=(-0.12, y, -0.27),
            mat=mat_cream,
            parent=root,
        )

        for idx, bx in enumerate((0.58, 0.64, 0.71, 0.76, 0.82)):
            w = 0.026 if idx % 2 == 0 else 0.016
            add_rounded_box(
                f"StubCode_{side_y}_{idx}",
                size=(w, 0.024, 0.52),
                bevel=0.004,
                segments=1,
                location=(bx, y, 0.0),
                mat=mat_cream,
                parent=root,
            )

    add_idle_animation(root, tilt_x=0.14, float_amp=0.04)
    export_model("entrada", root, camera_dist=4.2, camera_z=0.72, look_z=0.0)


def main():
    build_chupito()
    build_cubata()
    build_camiseta()
    build_vale_descuento()
    build_entrada()
    print("All 5 prize models built successfully.")


if __name__ == "__main__":
    main()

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


def add_lime(parent, rind, pulp):
    pith = make_mat("CitrusPith", (0.88, 0.96, 0.51), roughness=0.62)
    juice = make_mat("JuiceFacets", (0.47, 0.78, 0.085), roughness=0.24, coat=0.5)
    make_lathe_mesh("Peel", [(0.26, -0.046), (0.29, -0.046), (0.30, -0.037),
                             (0.30, 0.037), (0.29, 0.046), (0.26, 0.046), (0.26, -0.046)],
                    segments=60, mat=rind, parent=parent)
    make_lathe_mesh("Pith", [(0, -0.047), (0.271, -0.047), (0.271, 0.047), (0, 0.047)],
                    segments=60, mat=pith, parent=parent)
    bm = bmesh.new()
    for side in (-1, 1):
        for sector in range(10):
            start = math.tau * sector / 10
            inner = bm.verts.new((0.026*math.cos(start+0.31), 0.026*math.sin(start+0.31), side*0.049))
            arc = []
            for k in range(7):
                a = start + 0.023 + k * (math.tau/10 - 0.046) / 6
                r = 0.249 + 0.004*math.sin(7*sector+k)
                arc.append(bm.verts.new((r*math.cos(a), r*math.sin(a), side*(0.049 + 0.004*(k % 2)))))
            for k in range(6):
                verts = (inner, arc[k], arc[k+1])
                bm.faces.new(verts if side > 0 else verts[::-1]).material_index = (k+sector) % 2
    mesh = bpy.data.meshes.new("LimeSegments")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(pulp)
    mesh.materials.append(juice)
    segments = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(segments)
    segments.parent = parent


def add_beads(name, parent, mat, points, smooth=True):
    # Batch the small details into one mesh rather than a draw call per bead.
    bm = bmesh.new()
    for pos, radius in points:
        verts = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=radius)["verts"]
        bmesh.ops.translate(bm, verts=verts, vec=Vector(pos))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat)
    obj.parent = parent
    if smooth:
        set_smooth(obj)


def add_glass_details(root, radius, rim_z, base_z, base_radius):
    crystal = make_mat("PolishedEdges", (0.74, 0.91, 1.0), roughness=0.12, alpha=0.61, coat=1)
    for z, r, thickness in ((rim_z, radius, 0.019), (base_z, base_radius, 0.014),
                            (base_z+0.052, base_radius+0.006, 0.007)):
        bpy.ops.mesh.primitive_torus_add(major_segments=56, minor_segments=8, major_radius=r,
                                        minor_radius=thickness, location=(0, 0, z))
        ring = bpy.context.active_object
        ring.name = "PolishedGlassEdge"
        ring.data.materials.append(crystal)
        ring.parent = root
        set_smooth(ring)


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

    add_glass_details(root, 0.554, 0.62, -0.72, 0.454)
    salt = []
    for i in range(128):
        ang = math.tau * i / 128
        if 0.15 < ang < 0.85:
            continue
        r = 0.555 + 0.01 * math.sin(i * 3.1)
        salt.append(((r*math.cos(ang), r*math.sin(ang), 0.638+0.006*math.sin(13*ang)),
                     0.012+0.012*math.sin(5*i)**2))
    add_beads("SaltCrystals", root, mat_salt, salt, smooth=False)

    lime_pivot = bpy.data.objects.new("LimeWedgePivot", None)
    bpy.context.collection.objects.link(lime_pivot)
    lime_pivot.location = (0.48, 0.25, 0.63)
    lime_pivot.rotation_euler = (math.radians(67), 0, math.radians(27))
    lime_pivot.scale = (1, 1, 1.25)
    lime_pivot.parent = root

    add_lime(lime_pivot, mat_lime_rind, mat_lime_pulp)

    add_idle_animation(root, tilt_x=0.16, float_amp=0.04)
    export_model("chupito", root, camera_dist=3.35, camera_z=0.95, look_z=0.08)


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
        [(0.39, 0.49), (0.46, 0.49), (0.46, 0.516), (0.425, 0.53), (0.39, 0.49)],
        segments=36,
        mat=mat_foam,
        parent=root,
    )

    add_glass_details(root, 0.52, 0.78, -0.88, 0.423)
    bubbles = []
    for i in range(100):
        a = i * 2.4
        z = 0.515 + 0.011*math.cos(i) if i < 60 else -0.54 + (i-60)*0.026
        r = 0.4 + 0.035*math.sin(5*i) if i < 60 else 0.424 + 0.08*z
        bubbles.append(((r*math.cos(a), r*math.sin(a), z), 0.009 + 0.014*math.sin(i)**2))
    add_beads("Carbonation", root, mat_foam, bubbles)

    ice_specs = [
        ((-0.14, 0.14, 0.56), (0.35, -0.22, 0.45), (0.29, 0.27, 0.26)),
        ((0.15, -0.15, 0.51), (-0.28, 0.40, -0.30), (0.29, 0.26, 0.25)),
        ((-0.16, -0.18, 0.47), (0.19, 0.16, 0.32), (0.23, 0.24, 0.28)),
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

    stripe = make_mat("StrawStripe", (1, 0.96, 0.89), roughness=0.35)
    joint = (0.35, 0.14, 1.0)
    for name, length, angle in (("Stem", -1.64, 15), ("Tip", 0.36, 54)):
        profile = [(0.038, length*i/24) for i in range(25)]
        profile.extend([(0.027, length), (0.027, 0), profile[0]])
        straw = make_lathe_mesh(name, profile, segments=24, mat=mat_straw, parent=root, location=joint)
        straw.rotation_euler.y = math.radians(angle)
        straw.data.materials.append(stripe)
        # Twist the outer rings so the stripes follow a continuous helix.
        for vert in straw.data.vertices:
            x, y, z = vert.co
            a = z * math.tau / 0.64
            vert.co.xy = (x*math.cos(a) - y*math.sin(a), x*math.sin(a) + y*math.cos(a))
        for face in straw.data.polygons:
            if face.index < 24*24:
                face.material_index = int(face.index % 12 < 5)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.041, location=joint)
    elbow = bpy.context.active_object
    elbow.name = "StrawElbow"
    elbow.parent = root
    elbow.data.materials.append(mat_straw)
    set_smooth(elbow)

    lime_pivot = bpy.data.objects.new("LimeSlicePivot", None)
    bpy.context.collection.objects.link(lime_pivot)
    lime_pivot.location = (-0.42, -0.18, 0.72)
    lime_pivot.rotation_euler = (math.radians(58), math.radians(-26), math.radians(-18))
    lime_pivot.parent = root

    lime_pivot.scale = (1.1, 1.1, 0.84)
    add_lime(lime_pivot, mat_lime_rind, mat_lime_pulp)

    add_idle_animation(root, tilt_x=0.14, float_amp=0.04)
    export_model("cubata", root, camera_dist=4.2, camera_z=1.05, look_z=0.06)


def build_camiseta():
    clear_scene()
    root = bpy.data.objects.new("CamisetaRoot", None)
    bpy.context.collection.objects.link(root)

    knit = make_mat("StripedKnit", (1, 1, 1), roughness=0.82)
    tree = knit.node_tree
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = bpy.data.images.load(os.path.join(SCRIPT_DIR, "camiseta.png"))
    texture.image.pack()
    tree.links.new(texture.outputs["Color"], tree.nodes["Principled BSDF"].inputs["Base Color"])
    black = make_mat("BlackRib", (0.009, 0.010, 0.014), roughness=0.76)
    white = make_mat("IvoryMesh", (0.92, 0.92, 0.9), roughness=0.82)
    gold = make_mat("AmberCuff", (1.0, 0.46, 0.004), roughness=0.74)
    grey = make_mat("CollarCheck", (0.105, 0.115, 0.13), roughness=0.78)

    def panel(name, rows, materials, pattern, reverse=False):
        width = len(rows[0])
        faces = []
        indices = []
        for j in range(len(rows) - 1):
            for i in range(width - 1):
                k = j * width + i
                face = (k, k + 1, k + width + 1, k + width)
                faces.append(face[::-1] if reverse else face)
                indices.append(pattern(i, j))
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([p for row in rows for p in row], [], faces)
        for mat in materials:
            mesh.materials.append(mat)
        for face, index in zip(mesh.polygons, indices):
            face.material_index = index
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = root
        set_smooth(obj)
        return mesh

    # Share the armhole and neckline profiles with the adjoining panels.
    panels = {}
    for front in (True, False):
        rows = []
        for j in range(41):
            t = j / 40
            arm = max(0, (j - 24) / 16)
            row = []
            for i in range(-32, 33):
                u = i / 32
                neck = math.sqrt(max(0, 1 - (i / 12) ** 2))
                top = 0.84 - 0.18 * max(0, abs(u) - 0.375) - neck * (0.19 if front else 0.03)
                z = -0.85 + 1.64*t + (top - 0.79)*t**6
                z += (0.012*math.sin(8*u) + 0.009*math.cos(15*u)) * (1-t)**5
                x = u * (0.555 - 0.042*math.sin(math.pi*t)**2 + 0.034*math.sin(math.pi*arm))
                fold = 0.012*math.sin(19*u + 3*t) + 0.007*math.cos(31*u - 5*t)
                fold += 0.012*math.sin(48*t + 6*u)*(1-t)**3
                depth = (0.195 + 0.055*math.sin(math.pi*t) + fold) * math.sqrt(1-u**4)
                depth += 0.175 * math.sin(math.pi*arm) * u**6
                depth = depth*(1-t**12) + 0.155*neck*t**12
                row.append((x, -depth if front else depth, z))
            rows.append(row)
        panels[front] = rows
        mesh = panel("Front" if front else "Back", rows, [knit, black],
                     lambda i, j: int(j == 0 or i in (0, 63)), reverse=not front)
        uv = mesh.uv_layers.new()
        for loop in mesh.loops:
            x, _, z = mesh.vertices[loop.vertex_index].co
            # Sample only unprinted knit on the back.
            v = 0.5 + z / 1.92 if front else 0.12 + ((z + 0.9) / 1.92) * 0.17
            uv.data[loop.index].uv = (0.5 + x / 1.28, v)

    placket = []
    for row in panels[True][31:]:
        placket.append([(x, y-0.005, z) for x, y, z in row[30:35]])
    panel("ButtonPlacket", placket, [black, grey], lambda i, j: int(j == 0))
    for j in (2, 6):
        x, y, z = placket[j][2]
        slope = Vector(placket[j+1][2]) - Vector(placket[j-1][2])
        angle = math.atan2(slope.y, slope.z)
        button = make_lathe_mesh("PoloButton", [(0, 0), (0.018, 0), (0.019, 0.006),
                                                (0.016, 0.009), (0.013, 0.006), (0, 0.006)],
                                 segments=20, mat=grey, parent=root, location=(x, y, z))
        button.rotation_euler.x = math.pi/2 - angle
        add_beads("ButtonThread", button, black, [((dx, 0, 0.006), 0.004) for dx in (-0.006, 0.006)])

    def sleeve_pattern(i, j):
        if j == 23:
            return 1
        if j >= 20:
            return 2
        if 12 <= i < 20:
            return ((i - 12)//2 + j//2) % 2
        return int(j == 0)

    for side in (-1, 1):
        edge = 0 if side < 0 else -1
        seam = [row[edge] for row in panels[True][24:]]
        seam += [row[edge] for row in panels[False][39:23:-1]]
        rows = []
        for t in [j / 24 for j in range(24)] + [0.97, 1.0]:
            row = []
            for i, start in enumerate(seam):
                a = math.pi*i/16
                c, s = math.cos(a), math.sin(a)
                cuff = Vector((side*(0.768 - 0.192*c), -0.166*s, -0.05 - 0.069*c))
                p = Vector(start).lerp(cuff, t)
                bow = math.sin(math.pi*t)
                p.x += side * (0.054 - 0.073*c) * bow
                p.y -= s * (0.027 + 0.01*math.cos(7*a + 2*t)) * bow
                p.z += 0.036*(1-c)*bow
                row.append(p)
            rows.append(row)
        panel(f"Sleeve_{side}", rows, [white, black, gold], sleeve_pattern, reverse=side > 0)

        # Fold the checked collar over the neckband, tapering to two points.
        neckline = [panels[True][-1][32 + side*i] for i in range(13)]
        neckline += [panels[False][-1][32 + side*i] for i in range(11, -1, -1)]
        ridge = [(x*0.96, y*0.96, z+0.085) for x, y, z in neckline]
        panel(f"Neckband_{side}", [neckline, ridge], [black], lambda i, j: 0, reverse=side < 0)
        lapel = []
        for j in range(7):
            t = j/6
            row = []
            for i in range(2, 25):
                x, y, z = ridge[i]
                point = max(0, 1 - (i-2)/10)
                row.append((x*(1+0.43*t) + side*0.115*point*t,
                            y*(1+0.54*t) - 0.05*point*t,
                            z - (0.122 + 0.041*point)*t + 0.018*math.sin(math.pi*t)))
            lapel.append(row)
        panel(f"PoloCollar_{side}", lapel, [black, grey, white],
              lambda i, j: 2 if j == 4 else (i//2 + j//2) % 2, reverse=side > 0)

    add_idle_animation(root, tilt_x=0.04, float_amp=0.04)
    export_model("camiseta", root, camera_dist=3.65, camera_z=0.45, look_z=0.04)


def add_lettering(parent, text, width, x, y, z, mat, vertical=False):
    bpy.ops.object.text_add(location=(x, y, z))
    label = bpy.context.active_object
    label.name = text
    label.data.body = text
    label.data.align_x = "CENTER"
    label.data.align_y = "CENTER"
    label.data.space_character = 1.16
    label.data.resolution_u = 4
    label.data.offset = 0.012
    label.data.extrude = 0.018
    label.data.materials.append(mat)
    bpy.ops.object.convert(target="MESH")
    scale = width / label.dimensions.x
    label.scale = (scale, scale, scale)
    label.rotation_euler = (math.pi/2, -math.pi/2 if vertical else 0, math.pi if y > 0 else 0)
    label.parent = parent


def punch_card(body, holes):
    bm = bmesh.new()
    for x, z, r in holes:
        verts = bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=r, radius2=r, depth=0.4)["verts"]
        bmesh.ops.translate(bm, vec=Vector((x, z, 0)), verts=verts)
    mesh = bpy.data.meshes.new("DieCut")
    bm.to_mesh(mesh)
    bm.free()
    cutter = bpy.data.objects.new("DieCut", mesh)
    bpy.context.collection.objects.link(cutter)
    cutter.rotation_euler.x = math.pi/2
    modifier = body.modifiers.new("DieCut", "BOOLEAN")
    modifier.operation = "DIFFERENCE"
    modifier.object = cutter
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(cutter, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    for face in body.data.polygons:
        if abs(face.normal.y) > 0.999:
            face.use_smooth = False


def build_vale_descuento():
    clear_scene()
    root = bpy.data.objects.new("ValeDescuentoRoot", None)
    bpy.context.collection.objects.link(root)

    mat_card = make_mat("VoucherCard", (0.65, 0.045, 0.055), roughness=0.36, metallic=0.08, coat=0.42)
    mat_gold = make_mat("VoucherGold", (0.96, 0.76, 0.24), roughness=0.20, metallic=0.92, coat=0.5)
    mat_cream = make_mat("VoucherCream", (0.98, 0.96, 0.92), roughness=0.35, metallic=0.04, coat=0.4)
    body = add_rounded_box(
        "VoucherBody",
        size=(1.76, 0.11, 1.06),
        bevel=0.045,
        segments=3,
        location=(0, 0, 0),
        mat=mat_card,
        parent=root,
    )

    punch_card(body, [(x, 0, 0.095) for x in (-0.88, 0.88)] +
               [(0.36, i*0.073, 0.016) for i in range(-5, 6)])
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
        for z in (-0.30, 0.30):
            add_rounded_box("FrameSide", (0.042, 0.128, 0.39), bevel=0.012, segments=2,
                            location=(x, 0, z), mat=mat_gold, parent=root)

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
        bpy.ops.mesh.primitive_torus_add(major_radius=0.33, minor_radius=0.018, major_segments=64,
                                        minor_segments=8, location=(-0.18, y, 0), rotation=(math.pi/2, 0, 0))
        rim = bpy.context.active_object
        rim.name = "SealRim"
        rim.data.materials.append(mat_gold)
        rim.parent = root
        set_smooth(rim)
        add_beads("SealPearls", root, mat_gold,
                  [((-0.18+0.389*math.cos(a), side_y*0.056, 0.389*math.sin(a)), 0.013)
                   for a in (math.tau*i/48 for i in range(48))])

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
                location=(-0.18 - side_y * ox, y + side_y * 0.020, oz),
                rotation=(math.radians(90), 0.0, 0.0),
            )
            ring = bpy.context.active_object
            ring.name = f"PercentRing_{side_y}_{ox}"
            ring.data.materials.append(mat_card)
            set_smooth(ring)
            ring.parent = root

        add_lettering(root, "DESCUENTO", 0.76, 0.56, side_y*0.056, 0, mat_cream, vertical=True)
        for z in (-0.34, 0.34):
            add_rounded_box("FoilDiamond", (0.071, 0.016, 0.071), bevel=0.004, segments=1,
                            location=(-0.65, side_y*0.056, z), rotation=(0, math.pi/4, 0),
                            mat=mat_gold, parent=root)

    add_idle_animation(root, tilt_x=0.14, float_amp=0.04)
    export_model("vale_descuento", root, camera_dist=3.32, camera_z=0.55, look_z=0.0)


def build_entrada():
    clear_scene()
    root = bpy.data.objects.new("EntradaRoot", None)
    bpy.context.collection.objects.link(root)

    mat_ticket = make_mat("TicketNavy", (0.016, 0.038, 0.14), roughness=0.34, metallic=0.18, coat=0.5)
    mat_gold = make_mat("TicketGold", (0.98, 0.78, 0.22), roughness=0.18, metallic=0.94, coat=0.6)
    mat_foil = make_mat("TicketFoil", (0.28, 0.84, 0.94), roughness=0.15, metallic=0.88, coat=0.8)
    mat_cream = make_mat("TicketCream", (0.96, 0.95, 0.92), roughness=0.38, metallic=0.04)

    body = add_rounded_box(
        "TicketBody",
        size=(1.90, 0.095, 0.94),
        bevel=0.036,
        segments=3,
        location=(0, 0, 0),
        mat=mat_ticket,
        parent=root,
    )

    punch_card(body, [(x, 0, 0.073) for x in (-0.95, 0.95)] +
               [(0.44, i*0.067, 0.015) for i in range(-5, 6)])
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

    for i in range(-3, 4):
        add_rounded_box("FoilDiamond", (0.064, 0.118, 0.064), bevel=0.004, segments=1,
                        location=(-0.64, 0, 0.111*i), rotation=(0, math.pi/4, 0),
                        mat=mat_gold, parent=root)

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
        star.location = (-0.07, y, 0.082)
        star.data.materials.append(mat_gold)
        star.parent = root

        add_lettering(root, "ENTRADA", 0.78, -0.07, side_y*0.049, -0.255, mat_cream)
        for direction in (-1, 1):
            for i in range(-1, 2):
                add_rounded_box("StarRay", (0.136, 0.016, 0.018), bevel=0.005, segments=2,
                                location=(-0.07 + direction*0.35, side_y*0.05, 0.085+i*0.082),
                                rotation=(0, -direction*i*0.32, 0), mat=mat_gold, parent=root)

    for i, width in enumerate((2, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 1)):
        add_rounded_box("StubCode", (width*0.007, 0.105, 0.50 + 0.06*(i % 4 == 0)),
                        bevel=0.002, segments=1, location=(0.522 + i*0.028, 0, 0),
                        mat=mat_cream, parent=root)

    add_idle_animation(root, tilt_x=0.14, float_amp=0.04)
    export_model("entrada", root, camera_dist=3.55, camera_z=0.56, look_z=0.0)


def main():
    build_chupito()
    build_cubata()
    build_camiseta()
    build_vale_descuento()
    build_entrada()
    print("All 5 prize models built successfully.")


if __name__ == "__main__":
    main()

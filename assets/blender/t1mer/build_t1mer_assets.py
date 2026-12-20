"""
Blender 4.2 LTS procedural asset generator for the T1MER mobile stage.

Produces:
  1. assets/blender/t1mer/t1mer-device.blend   (editable 3D prop source)
  2. public/games/t1mer/t1mer-device.glb       (lightweight web GLB export)
  3. assets/blender/t1mer/t1mer-backdrop.blend (editable industrial room source)
  4. public/games/t1mer/t1mer-backdrop.webp    (lightweight static backdrop render)

Run headless:
  blender --background --python stand-frontend/assets/blender/t1mer/build_t1mer_assets.py
"""
import math
import os
import sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
OUT_PUBLIC = os.path.join(FRONTEND_DIR, "public", "games", "t1mer")
os.makedirs(OUT_PUBLIC, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_mat(name, base_color, roughness=0.5, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_noise_bump(mat, scale=18.0, strength=0.08):
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexNoise")
    tex.inputs["Scale"].default_value = scale
    tex.inputs["Detail"].default_value = 6.0
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def set_smooth(obj):
    if obj.type == "MESH":
        for poly in obj.data.polygons:
            poly.use_smooth = True


def build_device_scene():
    clear_scene()

    # High-detail PBR materials for the stylized bomb-defusal prop
    mat_tube = make_pbr_mat("TubeRed", (0.70, 0.14, 0.09), roughness=0.62, metallic=0.02)
    mat_tube_collar = make_pbr_mat("TubeCollar", (0.52, 0.10, 0.07), roughness=0.72, metallic=0.04)
    mat_cap = make_pbr_mat("TubeCapDark", (0.28, 0.06, 0.04), roughness=0.84, metallic=0.0)
    mat_tape = make_pbr_mat("TapeMatte", (0.075, 0.078, 0.085), roughness=0.52, metallic=0.12)
    mat_metal = make_pbr_mat("HousingMetal", (0.58, 0.61, 0.65), roughness=0.30, metallic=0.90)
    mat_metal_dark = make_pbr_mat("HardwareDark", (0.14, 0.15, 0.17), roughness=0.36, metallic=0.86)
    mat_brass = make_pbr_mat("BrassDetonator", (0.78, 0.60, 0.22), roughness=0.28, metallic=0.94)
    mat_screen = make_pbr_mat("TimerScreenMat", (0.015, 0.012, 0.014), roughness=0.10, metallic=0.05)
    mat_led_dot = make_pbr_mat("StatusLedMat", (0.9, 0.08, 0.05), roughness=0.18, emission=(1.0, 0.12, 0.08), emission_strength=4.5)
    mat_wire_red = make_pbr_mat("WireRed", (0.72, 0.07, 0.06), roughness=0.32, metallic=0.04)
    mat_wire_yellow = make_pbr_mat("WireYellow", (0.86, 0.64, 0.08), roughness=0.34, metallic=0.04)
    mat_wire_green = make_pbr_mat("WireGreen", (0.09, 0.34, 0.15), roughness=0.36, metallic=0.04)
    mat_wire_blue = make_pbr_mat("WireBlue", (0.08, 0.24, 0.62), roughness=0.34, metallic=0.04)
    mat_wire_black = make_pbr_mat("WireBlack", (0.06, 0.065, 0.075), roughness=0.40, metallic=0.06)

    root = bpy.data.objects.new("T1merDeviceRoot", None)
    bpy.context.collection.objects.link(root)

    # 7-tube hexagonal dynamite bundle aligned along X axis
    tube_radius = 0.215
    tube_length = 2.72
    spacing = tube_radius * 2.02
    offsets = [(0.0, 0.0)]
    for i in range(6):
        ang = math.radians(i * 60 + 30)
        offsets.append((math.cos(ang) * spacing, math.sin(ang) * spacing))

    for idx, (oy, oz) in enumerate(offsets):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=28,
            radius=tube_radius,
            depth=tube_length,
            location=(0.0, oy, oz),
            rotation=(0.0, math.radians(90), 0.0),
        )
        tube = bpy.context.active_object
        tube.name = f"Stick_{idx}"
        tube.data.materials.append(mat_tube)
        set_smooth(tube)
        tube.parent = root

        # Paper-wrap seam collars + beveled end caps on both ends
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=24,
                radius=tube_radius * 1.025,
                depth=0.14,
                location=(side * (tube_length * 0.5 - 0.14), oy, oz),
                rotation=(0.0, math.radians(90), 0.0),
            )
            collar = bpy.context.active_object
            collar.name = f"StickCollar_{idx}_{side}"
            collar.data.materials.append(mat_tube_collar)
            set_smooth(collar)
            collar.parent = root

            bpy.ops.mesh.primitive_cylinder_add(
                vertices=20,
                radius=tube_radius * 0.84,
                depth=0.05,
                location=(side * (tube_length * 0.5 - 0.005), oy, oz),
                rotation=(0.0, math.radians(90), 0.0),
            )
            cap = bpy.context.active_object
            cap.name = f"StickCap_{idx}_{side}"
            cap.data.materials.append(mat_cap)
            cap.parent = root

    # Brass blasting caps inserted into left end of sticks where wires terminate
    cap_positions = [
        (-tube_length * 0.5 - 0.04, 0.0, 0.0),
        (-tube_length * 0.5 - 0.04, offsets[1][0], offsets[1][1]),
        (-tube_length * 0.5 - 0.04, offsets[3][0], offsets[3][1]),
        (-tube_length * 0.5 - 0.04, offsets[5][0], offsets[5][1]),
    ]
    for c_idx, c_pos in enumerate(cap_positions):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=16, radius=0.052, depth=0.14, location=c_pos, rotation=(0.0, math.radians(90), 0.0)
        )
        bcap = bpy.context.active_object
        bcap.name = f"BrassCap_{c_idx}"
        bcap.data.materials.append(mat_brass)
        set_smooth(bcap)
        bcap.parent = root

    # Two heavy dark industrial clamping straps with raised ribs + metallic side buckles
    for s_idx, sx in enumerate((-0.72, 0.72)):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=32,
            radius=tube_radius * 3.08,
            depth=0.30,
            location=(sx, 0.0, 0.0),
            rotation=(0.0, math.radians(90), 0.0),
        )
        strap = bpy.context.active_object
        strap.name = f"Strap_{s_idx}"
        strap.scale = (1.0, 1.0, 0.94)
        strap.data.materials.append(mat_tape)
        set_smooth(strap)
        strap.parent = root

        # Raised edge ribs on each strap
        for r_off in (-0.12, 0.12):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=32,
                radius=tube_radius * 3.14,
                depth=0.045,
                location=(sx + r_off, 0.0, 0.0),
                rotation=(0.0, math.radians(90), 0.0),
            )
            rib = bpy.context.active_object
            rib.name = f"StrapRib_{s_idx}_{r_off}"
            rib.scale = (1.0, 1.0, 0.94)
            rib.data.materials.append(mat_metal_dark)
            set_smooth(rib)
            rib.parent = root

        # Steel tension buckle plate on top-front of each strap
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sx, -0.46, 0.44), rotation=(math.radians(-42), 0.0, 0.0))
        buckle = bpy.context.active_object
        buckle.name = f"StrapBuckle_{s_idx}"
        buckle.scale = (0.34, 0.18, 0.07)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        buckle.data.materials.append(mat_metal)
        buckle.parent = root

    # Brushed-titanium digital timer housing angled cleanly toward camera (-Y in Blender = +Z in Three.js)
    bezel_loc = (0.06, -0.66, 0.20)
    bezel_rot = (math.radians(78), 0.0, 0.0)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=bezel_loc, rotation=bezel_rot)
    bezel = bpy.context.active_object
    bezel.name = "TimerBezel"
    bezel.scale = (1.84, 0.88, 0.24)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = bezel.modifiers.new(name="Bevel", type="BEVEL")
    bev.width = 0.042
    bev.segments = 4
    bpy.ops.object.modifier_apply(modifier=bev.name)
    bezel.data.materials.append(mat_metal)
    set_smooth(bezel)
    bezel.parent = root

    # Dark anodized recessed inner bezel frame around the LED screen
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.118))
    inner_frame = bpy.context.active_object
    inner_frame.name = "TimerInnerFrame"
    inner_frame.scale = (1.66, 0.74, 0.025)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    inner_frame.data.materials.append(mat_metal_dark)
    inner_frame.parent = bezel

    # Large, crisp LED screen plane (named TimerScreen for live Three.js CanvasTexture)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, 0.0, 0.138))
    screen = bpy.context.active_object
    screen.name = "TimerScreen"
    screen.scale = (1.58, 0.66, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    screen.data.materials.append(mat_screen)
    screen.parent = bezel

    # 4 corner hex socket screws on bezel
    for sx in (-0.85, 0.85):
        for sy in (-0.37, 0.37):
            bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.030, depth=0.04, location=(sx, sy, 0.122))
            screw = bpy.context.active_object
            screw.name = f"Screw_{sx}_{sy}"
            screw.data.materials.append(mat_metal_dark)
            screw.parent = bezel

    # Glowing status LED indicator dome on top-right bezel corner
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8, radius=0.032, location=(0.72, 0.37, 0.126))
    led_dot = bpy.context.active_object
    led_dot.name = "StatusLed"
    led_dot.data.materials.append(mat_led_dot)
    set_smooth(led_dot)
    led_dot.parent = bezel

    # Three tactile top buttons + brass safety toggle on housing top
    for idx_b, bx in enumerate((-0.44, 0.0, 0.44)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(bx, 0.46, 0.0))
        btn = bpy.context.active_object
        btn.name = f"TopBtn_{idx_b}"
        btn.scale = (0.28, 0.08, 0.12)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        btn.data.materials.append(mat_metal_dark)
        btn.parent = bezel

    # Right-side knurled rotary arming dial
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16, radius=0.095, depth=0.10, location=(0.95, 0.0, 0.0), rotation=(0.0, math.radians(90), 0.0)
    )
    dial = bpy.context.active_object
    dial.name = "ArmingDial"
    dial.data.materials.append(mat_metal_dark)
    dial.parent = bezel

    # Metallic terminal block & cable gland on left side of bezel
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-0.95, 0.0, 0.0))
    tblock = bpy.context.active_object
    tblock.name = "TerminalBlock"
    tblock.scale = (0.10, 0.42, 0.16)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    tblock.data.materials.append(mat_metal_dark)
    tblock.parent = bezel

    for gy in (-0.12, 0.0, 0.12):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=12, radius=0.042, depth=0.10, location=(-1.02, gy, 0.0), rotation=(0.0, math.radians(90), 0.0)
        )
        gland = bpy.context.active_object
        gland.name = f"CableGland_{gy}"
        gland.data.materials.append(mat_brass)
        gland.parent = bezel

    # 5 detailed multi-colored insulated wires looping from terminal block into the brass caps
    wire_specs = [
        ("Wire_Red", mat_wire_red, [(-0.92, -0.58, 0.24), (-1.28, -0.46, 0.24), (-1.62, -0.18, 0.12), (-1.40, 0.0, 0.0)]),
        ("Wire_Yellow", mat_wire_yellow, [(-0.92, -0.56, 0.28), (-1.30, -0.40, 0.34), (-1.66, -0.02, 0.42), (-1.40, offsets[1][0], offsets[1][1])]),
        ("Wire_Green", mat_wire_green, [(-0.92, -0.60, 0.18), (-1.24, -0.48, -0.04), (-1.58, -0.26, -0.28), (-1.40, offsets[5][0], offsets[5][1])]),
        ("Wire_Blue", mat_wire_blue, [(-0.92, -0.55, 0.20), (-1.26, -0.32, 0.10), (-1.64, 0.16, 0.14), (-1.40, offsets[3][0], offsets[3][1])]),
        ("Wire_Black", mat_wire_black, [(-0.92, -0.62, 0.15), (-1.20, -0.54, -0.12), (-1.52, -0.18, -0.16), (-1.40, 0.0, 0.0)]),
    ]
    for w_name, w_mat, pts in wire_specs:
        curve_data = bpy.data.curves.new(w_name, type="CURVE")
        curve_data.dimensions = "3D"
        curve_data.bevel_depth = 0.024
        curve_data.bevel_resolution = 4
        spline = curve_data.splines.new("NURBS")
        spline.points.add(len(pts) - 1)
        for i, p in enumerate(pts):
            spline.points[i].co = (p[0], p[1], p[2], 1.0)
        spline.use_endpoint_u = True
        w_obj = bpy.data.objects.new(w_name, curve_data)
        bpy.context.collection.objects.link(w_obj)
        bpy.context.view_layer.objects.active = w_obj
        w_obj.select_set(True)
        bpy.ops.object.convert(target="MESH")
        w_obj = bpy.context.active_object
        w_obj.data.materials.append(w_mat)
        set_smooth(w_obj)
        w_obj.parent = root
        w_obj.select_set(False)

    # Save editable .blend source
    blend_path = os.path.join(SCRIPT_DIR, "t1mer-device.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    # Export lightweight GLB for Three.js
    glb_path = os.path.join(OUT_PUBLIC, "t1mer-device.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"Saved {blend_path} and {glb_path} ({os.path.getsize(glb_path)} bytes)")


def build_backdrop_scene():
    clear_scene()

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 36
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 900
    scene.render.resolution_y = 1440
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 82

    # Dark ambient world
    world = bpy.data.worlds.new("IndustrialWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.008, 0.015, 0.018, 1.0)
    bg.inputs["Strength"].default_value = 0.2

    # Industrial dark concrete materials inspired by reference photo 2
    mat_floor = make_pbr_mat("ConcreteFloor", (0.045, 0.062, 0.068), roughness=0.34, metallic=0.05)
    add_noise_bump(mat_floor, scale=9.0, strength=0.12)

    mat_wall = make_pbr_mat("ConcreteWall", (0.042, 0.058, 0.062), roughness=0.78, metallic=0.02)
    add_noise_bump(mat_wall, scale=14.0, strength=0.16)

    mat_ceiling = make_pbr_mat("CeilingDark", (0.022, 0.030, 0.034), roughness=0.86, metallic=0.05)
    mat_beam = make_pbr_mat("SteelBeam", (0.018, 0.022, 0.026), roughness=0.55, metallic=0.4)
    mat_tube_emit = make_pbr_mat(
        "FluorescentCold", (0.85, 0.96, 1.0), roughness=0.15, emission=(0.76, 0.94, 1.0), emission_strength=26.0
    )

    # Room shell (corridor/hall 8m wide, 16m deep, 4.2m high)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 7.0, 0.0))
    floor = bpy.context.active_object
    floor.name = "Floor"
    floor.scale = (9.0, 18.0, 1.0)
    floor.data.materials.append(mat_floor)

    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 7.0, 4.2), rotation=(math.radians(180), 0, 0))
    ceil = bpy.context.active_object
    ceil.name = "Ceiling"
    ceil.scale = (9.0, 18.0, 1.0)
    ceil.data.materials.append(mat_ceiling)

    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 15.5, 2.1), rotation=(math.radians(90), 0, 0))
    back_wall = bpy.context.active_object
    back_wall.name = "BackWall"
    back_wall.scale = (9.0, 4.4, 1.0)
    back_wall.data.materials.append(mat_wall)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_plane_add(
            size=1.0, location=(side * 4.4, 7.0, 2.1), rotation=(math.radians(90), 0, math.radians(90))
        )
        sw = bpy.context.active_object
        sw.name = f"SideWall_{side}"
        sw.scale = (18.0, 4.4, 1.0)
        sw.data.materials.append(mat_wall)

        # Structural concrete pillars along walls
        for py in (3.5, 8.5, 13.5):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(side * 3.9, py, 2.1))
            pil = bpy.context.active_object
            pil.name = f"Pillar_{side}_{py}"
            pil.scale = (0.55, 0.55, 4.2)
            pil.data.materials.append(mat_wall)

    # Overhead ceiling beams and 3 receding cold fluorescent tube fixtures
    for idx, ly in enumerate((3.8, 8.2, 12.2)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, ly - 0.6, 4.02))
        beam = bpy.context.active_object
        beam.name = f"Beam_{idx}"
        beam.scale = (8.8, 0.25, 0.30)
        beam.data.materials.append(mat_beam)

        # Fixture housing
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, ly, 3.84))
        housing = bpy.context.active_object
        housing.name = f"LightHousing_{idx}"
        housing.scale = (2.6, 0.22, 0.08)
        housing.data.materials.append(mat_beam)

        # Glowing fluorescent tube
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=16, radius=0.055, depth=2.45, location=(0, ly, 3.77), rotation=(0, math.radians(90), 0)
        )
        tube = bpy.context.active_object
        tube.name = f"FluorescentTube_{idx}"
        tube.data.materials.append(mat_tube_emit)

        # Area light for soft cold illumination on concrete floor
        light_data = bpy.data.lights.new(name=f"AreaLight_{idx}", type="AREA")
        light_data.shape = "RECTANGLE"
        light_data.size = 2.4
        light_data.size_y = 0.22
        light_data.energy = 140.0 if idx == 0 else (110.0 if idx == 1 else 85.0)
        light_data.color = (0.76, 0.93, 1.0)
        light_obj = bpy.data.objects.new(name=f"AreaLight_{idx}", object_data=light_data)
        light_obj.location = (0, ly, 3.68)
        bpy.context.collection.objects.link(light_obj)

    # Camera framed straight down the moody hall
    cam_data = bpy.data.cameras.new("BackdropCamera")
    cam_data.lens = 26.0
    cam_obj = bpy.data.objects.new("BackdropCamera", cam_data)
    cam_obj.location = (0.0, -0.8, 1.85)
    cam_obj.rotation_euler = (math.radians(88.5), 0.0, 0.0)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    # Subtle vignette / color management
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -0.35

    blend_path = os.path.join(SCRIPT_DIR, "t1mer-backdrop.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    webp_path = os.path.join(OUT_PUBLIC, "t1mer-backdrop.webp")
    scene.render.filepath = webp_path
    bpy.ops.render.render(write_still=True)
    print(f"Saved {blend_path} and {webp_path} ({os.path.getsize(webp_path)} bytes)")


if __name__ == "__main__":
    build_device_scene()
    if "--device-only" not in sys.argv:
        build_backdrop_scene()

"""
ZONK CAM CRICKET 3D — Blender Python API + Rigify Humanoid Rig Builder

Usage (headless Blender 3.6 / 4.x):
    blender --background --python blender_pipeline/build_cricketer_rig.py -- \
        --out-blend blender_pipeline/output/zonk_cricketer_base.blend \
        --out-glb public/models/zonk_cricketer_base.glb

Optional: pass an artist-sculpted base mesh FBX/OBJ/GLB via --source-mesh path/to/athlete.glb
to automatically rig, weight-paint, refine, author cricket poses, save .blend, and export .glb.
"""

from __future__ import annotations

import math
import os
import sys
from typing import Dict, List, Optional, Tuple

import bmesh  # type: ignore
import bpy  # type: ignore
from mathutils import Euler, Matrix, Vector  # type: ignore

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from export_glb import export_cricketer_glb  # noqa: E402
from validate_rig import validate_armature_and_meshes  # noqa: E402

# Exact canonical bone hierarchy (matches src/players/rigContract.ts)
FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"]

# Anatomical joint positions in Blender Z-up metres (converted to Y-up automatically by glTF exporter)
# Forward = -Y (Blender front), Up = +Z, Left = +X
BONE_DEFS: List[Tuple[str, Optional[str], Tuple[float, float, float], Tuple[float, float, float]]] = [
    ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.12)),
    ("Pelvis", "Root", (0.0, 0.0, 0.98), (0.0, 0.0, 1.09)),
    ("Spine", "Pelvis", (0.0, 0.0, 1.09), (0.0, 0.0, 1.24)),
    ("Spine_01", "Spine", (0.0, 0.0, 1.24), (0.0, 0.0, 1.38)),
    ("Chest", "Spine_01", (0.0, 0.0, 1.38), (0.0, 0.0, 1.54)),
    ("Neck", "Chest", (0.0, 0.0, 1.54), (0.0, 0.0, 1.63)),
    ("Head", "Neck", (0.0, 0.0, 1.63), (0.0, 0.0, 1.80)),
    # Left Arm (+X)
    ("Clavicle_L", "Chest", (0.04, 0.0, 1.50), (0.18, 0.0, 1.49)),
    ("UpperArm_L", "Clavicle_L", (0.19, 0.0, 1.49), (0.47, 0.0, 1.49)),
    ("Forearm_L", "UpperArm_L", (0.47, 0.0, 1.49), (0.73, 0.0, 1.49)),
    ("Hand_L", "Forearm_L", (0.73, 0.0, 1.49), (0.81, 0.0, 1.49)),
    # Right Arm (-X)
    ("Clavicle_R", "Chest", (-0.04, 0.0, 1.50), (-0.18, 0.0, 1.49)),
    ("UpperArm_R", "Clavicle_R", (-0.19, 0.0, 1.49), (-0.47, 0.0, 1.49)),
    ("Forearm_R", "UpperArm_R", (-0.47, 0.0, 1.49), (-0.73, 0.0, 1.49)),
    ("Hand_R", "Forearm_R", (-0.73, 0.0, 1.49), (-0.81, 0.0, 1.49)),
    # Left Leg (+X)
    ("Thigh_L", "Pelvis", (0.10, 0.0, 0.96), (0.10, 0.0, 0.51)),
    ("Shin_L", "Thigh_L", (0.10, 0.0, 0.51), (0.10, 0.0, 0.085)),
    ("Foot_L", "Shin_L", (0.10, 0.0, 0.085), (0.10, -0.14, 0.025)),
    ("Toe_L", "Foot_L", (0.10, -0.14, 0.025), (0.10, -0.22, 0.025)),
    # Right Leg (-X)
    ("Thigh_R", "Pelvis", (-0.10, 0.0, 0.96), (-0.10, 0.0, 0.51)),
    ("Shin_R", "Thigh_R", (-0.10, 0.0, 0.51), (-0.10, 0.0, 0.085)),
    ("Foot_R", "Shin_R", (-0.10, 0.0, 0.085), (-0.10, -0.14, 0.025)),
    ("Toe_R", "Foot_R", (-0.10, -0.14, 0.025), (-0.10, -0.22, 0.025)),
]

# Append 30 finger bones (Thumb/Index/Middle/Ring/Pinky × 01/02/03 × L/R)
for side, sign in [("L", 1.0), ("R", -1.0)]:
    offsets = {
        "Thumb": (-0.042, 0.015),
        "Index": (-0.028, 0.085),
        "Middle": (-0.008, 0.090),
        "Ring": (0.012, 0.085),
        "Pinky": (0.030, 0.078),
    }
    for finger, (y_off, x_start) in offsets.items():
        seg_len = 0.028 if finger != "Thumb" else 0.024
        if finger == "Pinky":
            seg_len = 0.022
        px = sign * (0.73 + x_start)
        py = y_off
        pz = 1.49
        parent = f"Hand_{side}"
        for idx, seg in enumerate(["01", "02", "03"]):
            name = f"{finger}_{seg}_{side}"
            head = (px + sign * idx * seg_len, py, pz)
            tail = (px + sign * (idx + 1) * seg_len, py, pz)
            BONE_DEFS.append((name, parent, head, tail))
            parent = name


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_pbr_material(
    name: str,
    base_color: Tuple[float, float, float, float],
    roughness: float = 0.65,
    metallic: float = 0.0,
    subsurface: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = base_color
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if subsurface > 0.0 and "Subsurface Weight" in bsdf.inputs:
            bsdf.inputs["Subsurface Weight"].default_value = subsurface
        elif subsurface > 0.0 and "Subsurface" in bsdf.inputs:
            bsdf.inputs["Subsurface"].default_value = subsurface
    return mat


def add_lofted_mesh(
    name: str,
    rings: List[Tuple[float, float, float, float]],
    segments: int,
    material: bpy.types.Material,
    axis: str = "Z",
    center_xy: Tuple[float, float] = (0.0, 0.0),
) -> bpy.types.Object:
    """Create a smooth watertight lofted mesh for anatomical body or clothing sections."""
    bm = bmesh.new()
    ring_verts = []
    for pos_a, r1, r2, offset in rings:
        verts = []
        for s in range(segments):
            ang = (s / segments) * math.tau
            c = math.cos(ang) * r1
            si = math.sin(ang) * r2
            if axis == "Z":
                v = bm.verts.new((center_xy[0] + c, center_xy[1] + si + offset, pos_a))
            else:
                v = bm.verts.new((pos_a, center_xy[0] + c, center_xy[1] + si + offset))
            verts.append(v)
        ring_verts.append(verts)

    for r in range(len(ring_verts) - 1):
        for s in range(segments):
            ns = (s + 1) % segments
            bm.faces.new((ring_verts[r][s], ring_verts[r][ns], ring_verts[r + 1][ns], ring_verts[r + 1][s]))

    # Cap ends
    bm.faces.new(ring_verts[0][::-1])
    bm.faces.new(ring_verts[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = True

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    return obj


def build_anatomical_cricketer_meshes() -> Dict[str, bpy.types.Object]:
    """Build separated anatomical body, clothing, and cricket equipment meshes."""
    mat_skin = create_pbr_material("Mat_Skin", (0.72, 0.48, 0.34, 1.0), roughness=0.48, subsurface=0.18)
    mat_jersey = create_pbr_material("Mat_Jersey", (0.14, 0.56, 0.90, 1.0), roughness=0.78)
    mat_trousers = create_pbr_material("Mat_Trousers", (0.10, 0.44, 0.80, 1.0), roughness=0.82)
    mat_hair = create_pbr_material("Mat_Hair", (0.09, 0.07, 0.06, 1.0), roughness=0.88)
    mat_pads = create_pbr_material("Mat_Pads", (0.14, 0.56, 0.90, 1.0), roughness=0.45)
    mat_gloves = create_pbr_material("Mat_Gloves", (0.94, 0.95, 0.96, 1.0), roughness=0.48)
    mat_shoes = create_pbr_material("Mat_Shoes", (0.92, 0.94, 0.96, 1.0), roughness=0.38)
    mat_helmet = create_pbr_material("Mat_Helmet", (0.12, 0.52, 0.88, 1.0), roughness=0.22, metallic=0.18)
    mat_bat = create_pbr_material("Mat_Bat", (0.86, 0.74, 0.52, 1.0), roughness=0.52)

    meshes: Dict[str, bpy.types.Object] = {}

    # 1. Sculpted athletic torso jersey (waist -> ribcage -> pecs -> shoulders -> collar)
    meshes["Clothing_Jersey"] = add_lofted_mesh(
        "Clothing_Jersey",
        [
            (1.04, 0.148, 0.106, 0.0),
            (1.18, 0.144, 0.105, 0.0),
            (1.32, 0.168, 0.118, -0.008),
            (1.42, 0.188, 0.128, -0.012),
            (1.50, 0.212, 0.118, -0.004),
            (1.55, 0.120, 0.088, 0.0),
        ],
        24,
        mat_jersey,
    )

    # 2. Trousers (hips + continuous lofted legs merged into Clothing_Trousers)
    hips = add_lofted_mesh(
        "Clothing_Trousers",
        [
            (0.89, 0.162, 0.118, 0.012),
            (0.98, 0.175, 0.124, 0.015),
            (1.08, 0.152, 0.110, 0.0),
        ],
        20,
        mat_trousers,
    )
    leg_objs = [hips]
    for sign in (1.0, -1.0):
        leg = add_lofted_mesh(
            f"_leg_{sign}",
            [
                (0.085, 0.044, 0.048, 0.0),
                (0.28, 0.062, 0.068, 0.018),
                (0.51, 0.062, 0.064, -0.008),
                (0.74, 0.088, 0.092, -0.006),
                (0.96, 0.092, 0.096, 0.01),
            ],
            16,
            mat_trousers,
            center_xy=(sign * 0.10, 0.0),
        )
        leg_objs.append(leg)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in leg_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = hips
    bpy.ops.object.join()
    meshes["Clothing_Trousers"] = hips

    # 3. Skin body (neck + continuous arms + hands)
    neck = add_lofted_mesh(
        "Body_Skin",
        [(1.53, 0.062, 0.060, 0.0), (1.64, 0.054, 0.054, -0.005)],
        14,
        mat_skin,
    )
    skin_parts = [neck]
    for sign in (1.0, -1.0):
        arm = add_lofted_mesh(
            f"_arm_{sign}",
            [
                (sign * 0.19, 0.058, 0.056, 0.0),
                (sign * 0.34, 0.052, 0.054, 0.0),
                (sign * 0.47, 0.041, 0.042, 0.0),
                (sign * 0.59, 0.044, 0.042, 0.0),
                (sign * 0.73, 0.028, 0.024, 0.0),
                (sign * 0.81, 0.038, 0.016, 0.0),
            ],
            12,
            mat_skin,
            axis="X",
            center_xy=(0.0, 1.49),
        )
        skin_parts.append(arm)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in skin_parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = neck
    bpy.ops.object.join()
    meshes["Body_Skin"] = neck

    # 4. Head mesh (separate slot for face/head customization)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=18, radius=0.112, location=(0.0, -0.005, 1.72))
    head = bpy.context.active_object
    head.name = "Head_Skin"
    head.scale = (0.87, 0.96, 1.12)
    bpy.ops.object.transform_apply(scale=True)
    head.data.materials.append(mat_skin)
    for poly in head.data.polygons:
        poly.use_smooth = True
    meshes["Head_Skin"] = head

    # 5. Hair cap
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=0.116, location=(0.0, 0.004, 1.75))
    hair = bpy.context.active_object
    hair.name = "Hair_Mesh"
    hair.scale = (0.88, 0.96, 0.78)
    bpy.ops.object.transform_apply(scale=True)
    hair.data.materials.append(mat_hair)
    meshes["Hair_Mesh"] = hair

    # 6. Equipment meshes (Shoes, Pads, Gloves, Helmet, Bat)
    shoe_parts = []
    for sign in (1.0, -1.0):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sign * 0.10, -0.08, 0.04))
        s = bpy.context.active_object
        s.scale = (0.098, 0.26, 0.075)
        bpy.ops.object.transform_apply(scale=True)
        s.data.materials.append(mat_shoes)
        shoe_parts.append(s)
    bpy.ops.object.select_all(action="DESELECT")
    for s in shoe_parts:
        s.select_set(True)
    bpy.context.view_layer.objects.active = shoe_parts[0]
    bpy.ops.object.join()
    shoe_parts[0].name = "Equip_Shoes"
    meshes["Equip_Shoes"] = shoe_parts[0]

    # Batting pads
    pad_parts = []
    for sign in (1.0, -1.0):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sign * 0.10, -0.068, 0.32))
        p = bpy.context.active_object
        p.scale = (0.14, 0.065, 0.48)
        bpy.ops.object.transform_apply(scale=True)
        p.data.materials.append(mat_pads)
        pad_parts.append(p)
    bpy.ops.object.select_all(action="DESELECT")
    for p in pad_parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = pad_parts[0]
    bpy.ops.object.join()
    pad_parts[0].name = "Equip_Pads"
    meshes["Equip_Pads"] = pad_parts[0]

    # Batting gloves
    glove_parts = []
    for sign in (1.0, -1.0):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sign * 0.78, 0.0, 1.49))
        g = bpy.context.active_object
        g.scale = (0.11, 0.09, 0.045)
        bpy.ops.object.transform_apply(scale=True)
        g.data.materials.append(mat_gloves)
        glove_parts.append(g)
    bpy.ops.object.select_all(action="DESELECT")
    for g in glove_parts:
        g.select_set(True)
    bpy.context.view_layer.objects.active = glove_parts[0]
    bpy.ops.object.join()
    glove_parts[0].name = "Equip_Gloves"
    meshes["Equip_Gloves"] = glove_parts[0]

    # Protective helmet
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=0.138, location=(0.0, -0.004, 1.745))
    helmet = bpy.context.active_object
    helmet.name = "Equip_Helmet"
    helmet.data.materials.append(mat_helmet)
    meshes["Equip_Helmet"] = helmet

    # English willow cricket bat
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-0.80, -0.06, 1.15))
    bat = bpy.context.active_object
    bat.name = "Equip_Bat"
    bat.scale = (0.045, 0.108, 0.56)
    bpy.ops.object.transform_apply(scale=True)
    bat.data.materials.append(mat_bat)
    meshes["Equip_Bat"] = bat

    return meshes


def try_create_rigify_armature() -> Optional[bpy.types.Object]:
    """Attempt to enable Blender Rigify and generate a human metarig if available."""
    try:
        bpy.ops.preferences.addon_enable(module="rigify")
        bpy.ops.object.armature_human_metarig_add()
        metarig = bpy.context.active_object
        metarig.name = "ZONK_Rigify_Metarig"
        bpy.ops.pose.rigify_generate()
        rig = bpy.data.objects.get("rig")
        if rig:
            rig.name = "ZONK_Cricketer_Armature"
            return rig
    except Exception as exc:
        print(f"[ZONK Rig Pipeline] Rigify unavailable or failed ({exc}); using canonical armature builder.")
    return None


def build_canonical_armature() -> bpy.types.Object:
    """Create the exact canonical 53-bone humanoid armature with deformation & finger chains."""
    arm_data = bpy.data.armatures.new("ZONK_Cricketer_ArmatureData")
    arm_obj = bpy.data.objects.new("ZONK_Cricketer_Armature", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    created_bones: Dict[str, bpy.types.EditBone] = {}
    for name, parent_name, head, tail in BONE_DEFS:
        eb = arm_data.edit_bones.new(name)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if parent_name and parent_name in created_bones:
            eb.parent = created_bones[parent_name]
            # Keep connected only for direct limb/spine chains
            if parent_name in {"Pelvis", "Spine", "Spine_01", "Chest", "Neck", "UpperArm_L", "Forearm_L", "UpperArm_R", "Forearm_R", "Thigh_L", "Shin_L", "Foot_L", "Thigh_R", "Shin_R", "Foot_R"}:
                eb.use_connect = False
        created_bones[name] = eb

    # Build IK / Control bone layer (use_deform = False) so animators have clean controls
    ik_defs = [
        ("CTRL_Pelvis", "Root", (0.0, 0.0, 0.98), (0.0, 0.0, 1.06)),
        ("CTRL_Chest", "CTRL_Pelvis", (0.0, 0.0, 1.38), (0.0, 0.0, 1.50)),
        ("IK_Hand_L", "Root", (0.73, 0.0, 1.49), (0.83, 0.0, 1.49)),
        ("Pole_Elbow_L", "Root", (0.47, 0.38, 1.49), (0.47, 0.46, 1.49)),
        ("IK_Hand_R", "Root", (-0.73, 0.0, 1.49), (-0.83, 0.0, 1.49)),
        ("Pole_Elbow_R", "Root", (-0.47, 0.38, 1.49), (-0.47, 0.46, 1.49)),
        ("IK_Foot_L", "Root", (0.10, 0.0, 0.085), (0.10, -0.14, 0.085)),
        ("Pole_Knee_L", "Root", (0.10, -0.45, 0.51), (0.10, -0.53, 0.51)),
        ("IK_Foot_R", "Root", (-0.10, 0.0, 0.085), (-0.10, -0.14, 0.085)),
        ("Pole_Knee_R", "Root", (-0.10, -0.45, 0.51), (-0.10, -0.53, 0.51)),
    ]
    for name, parent_name, head, tail in ik_defs:
        eb = arm_data.edit_bones.new(name)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        eb.use_deform = False
        if parent_name in created_bones:
            eb.parent = created_bones[parent_name]
        created_bones[name] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def bind_and_refine_weights(arm_obj: bpy.types.Object, meshes: Dict[str, bpy.types.Object]) -> None:
    """Apply automatic heat weights, then smooth/normalize joint transitions."""
    for name, obj in meshes.items():
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        arm_obj.select_set(True)
        bpy.context.view_layer.objects.active = arm_obj
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")

        # Ensure every vertex is normalized (sum == 1.0, max 4 influences for GPU skinning)
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
            bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
            bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=0.35, repeat=2)
            bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
        except Exception as exc:
            print(f"[ZONK Rig Pipeline] Weight refinement warning on {name}: {exc}")


def author_validation_actions(arm_obj: bpy.types.Object) -> None:
    """Create named Actions for TPose, APose, BattingStance, BowlingPose, and RunningPose."""
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    arm_obj.animation_data_create()

    def set_rot(bone_name: str, rx_deg: float, ry_deg: float, rz_deg: float, frame: int) -> None:
        pb = arm_obj.pose.bones.get(bone_name)
        if not pb:
            return
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ")
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)

    def reset_pose() -> None:
        for pb in arm_obj.pose.bones:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
            pb.location = Vector((0.0, 0.0, 0.0))

    poses = {
        "TPose": [],
        "APose": [("UpperArm_L", 0, 35, 0), ("UpperArm_R", 0, -35, 0)],
        "BattingStance": [
            ("Spine", 14, 0, -10), ("Chest", 12, 0, -12), ("Head", -18, 0, 22),
            ("Thigh_L", -18, 0, 0), ("Shin_L", 24, 0, 0), ("Thigh_R", -12, 0, 0), ("Shin_R", 18, 0, 0),
            ("UpperArm_L", -38, 0, 20), ("Forearm_L", -48, 0, 0),
            ("UpperArm_R", -28, 0, -16), ("Forearm_R", -55, 0, 0),
        ],
        "BowlingPose": [
            ("Spine", 12, 0, 14), ("Chest", 10, 0, 18),
            ("UpperArm_R", -135, 0, 0), ("UpperArm_L", -45, 0, 16),
            ("Thigh_L", 32, 0, 0), ("Shin_L", 18, 0, 0), ("Thigh_R", -28, 0, 0), ("Shin_R", 34, 0, 0),
        ],
        "RunningPose": [
            ("Spine", 16, 0, 0),
            ("Thigh_L", 40, 0, 0), ("Shin_L", 55, 0, 0), ("Thigh_R", -38, 0, 0), ("Shin_R", 25, 0, 0),
            ("UpperArm_L", -35, 0, 0), ("Forearm_L", -65, 0, 0),
            ("UpperArm_R", 35, 0, 0), ("Forearm_R", -65, 0, 0),
        ],
        "DefensiveShot": [("Spine", 22, 0, -10), ("UpperArm_L", -58, 0, 15), ("UpperArm_R", -48, 0, -12), ("Thigh_L", -24, 0, 0), ("Shin_L", 32, 0, 0)],
        "StraightDrive": [("Spine", 18, 0, 12), ("Chest", 16, 0, 18), ("UpperArm_L", -65, 0, 12), ("UpperArm_R", -58, 0, -10), ("Thigh_L", -32, 0, 0), ("Shin_L", 42, 0, 0)],
        "CoverDrive": [("Pelvis", 0, 0, 12), ("Spine", 18, 0, 22), ("Chest", 16, 0, 26), ("UpperArm_L", -70, 0, 14), ("UpperArm_R", -62, 0, -12), ("Thigh_L", -36, 0, 0), ("Shin_L", 44, 0, 0)],
        "PullShot": [("Pelvis", 0, 0, -32), ("Chest", -6, 0, -42), ("UpperArm_L", -85, 0, 18), ("UpperArm_R", -88, 0, -16)],
        "HookShot": [("Pelvis", 0, 0, -38), ("Chest", -12, 0, -48), ("UpperArm_L", -98, 0, 22), ("UpperArm_R", -102, 0, -18)],
        "CutShot": [("Pelvis", 0, 0, 26), ("Chest", 10, 0, 32), ("UpperArm_L", -52, 0, 16), ("UpperArm_R", -56, 0, -14)],
        "SweepShot": [("Pelvis", 18, 0, 0), ("Thigh_L", -62, 0, 0), ("Shin_L", 78, 0, 0), ("Thigh_R", -45, 0, 0), ("Shin_R", 92, 0, 0), ("UpperArm_L", -55, 0, 12), ("UpperArm_R", -52, 0, -12)],
        "LoftedShot": [("Spine", -8, 0, 12), ("Chest", -10, 0, 18), ("UpperArm_L", -108, 0, 16), ("UpperArm_R", -105, 0, -16)],
        "FastBowling": [("Spine", 16, 0, 22), ("Chest", 14, 0, 24), ("UpperArm_R", -135, 0, -10), ("UpperArm_L", -55, 0, 18), ("Thigh_L", 42, 0, 0), ("Thigh_R", -34, 0, 0)],
        "SpinBowling": [("Spine", 10, 0, 14), ("UpperArm_R", -92, 0, -12), ("Forearm_R", -28, 0, 0), ("Thigh_L", 20, 0, 0)],
        "Diving": [("Root", 0, -58, 0), ("UpperArm_L", -78, 0, 16), ("UpperArm_R", -84, 0, -16), ("Thigh_L", 18, 0, 0), ("Thigh_R", -16, 0, 0)],
        "Catching": [("Spine", 18, 0, 0), ("UpperArm_L", -72, 0, 12), ("UpperArm_R", -72, 0, -12), ("Forearm_L", -24, 0, 0), ("Forearm_R", -24, 0, 0)],
        "Throwing": [("Spine", 8, 0, -28), ("Chest", 8, 0, -32), ("UpperArm_R", -96, 0, -14), ("Forearm_R", -38, 0, 0), ("UpperArm_L", -45, 0, 18)],
    }

    for action_name, joints in poses.items():
        action = bpy.data.actions.new(name=action_name)
        arm_obj.animation_data.action = action
        reset_pose()
        for bone_name, rx, ry, rz in joints:
            is_static = action_name in {"TPose", "APose"}
            set_rot(bone_name, rx if is_static else rx * 0.72, ry if is_static else ry * 0.72, rz if is_static else rz * 0.72, 1)
            set_rot(bone_name, rx, ry, rz, 15)
            set_rot(bone_name, rx if is_static else rx * 0.85, ry if is_static else ry * 0.85, rz if is_static else rz * 0.85, 30)
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = action_name
        track.strips.new(action_name, 1, action)

    bpy.ops.object.mode_set(mode="OBJECT")


def parse_args() -> Tuple[str, str, Optional[str], bool]:
    argv = sys.argv
    out_blend = os.path.join(SCRIPT_DIR, "output", "zonk_cricketer_base.blend")
    out_glb = os.path.join(os.path.dirname(SCRIPT_DIR), "public", "models", "zonk_cricketer_base.glb")
    source_mesh: Optional[str] = None
    use_rigify = False
    if "--" in argv:
        extra = argv[argv.index("--") + 1 :]
        for i, arg in enumerate(extra):
            if arg == "--out-blend" and i + 1 < len(extra):
                out_blend = extra[i + 1]
            elif arg == "--out-glb" and i + 1 < len(extra):
                out_glb = extra[i + 1]
            elif arg == "--source-mesh" and i + 1 < len(extra):
                source_mesh = extra[i + 1]
            elif arg == "--use-rigify":
                use_rigify = True
    return out_blend, out_glb, source_mesh, use_rigify


def main() -> None:
    out_blend, out_glb, source_mesh, use_rigify = parse_args()
    os.makedirs(os.path.dirname(os.path.abspath(out_blend)), exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(out_glb)), exist_ok=True)

    clear_scene()

    if source_mesh and os.path.exists(source_mesh):
        ext = os.path.splitext(source_mesh)[1].lower()
        if ext in {".glb", ".gltf"}:
            bpy.ops.import_scene.gltf(filepath=source_mesh)
        elif ext == ".fbx":
            bpy.ops.import_scene.fbx(filepath=source_mesh)
        elif ext == ".obj":
            bpy.ops.wm.obj_import(filepath=source_mesh)
        meshes = {obj.name: obj for obj in bpy.data.objects if obj.type == "MESH"}
    else:
        meshes = build_anatomical_cricketer_meshes()

    arm_obj = try_create_rigify_armature() if use_rigify else None
    if arm_obj is None:
        arm_obj = build_canonical_armature()
    bind_and_refine_weights(arm_obj, meshes)
    author_validation_actions(arm_obj)

    report = validate_armature_and_meshes(arm_obj, list(meshes.values()))
    print("[ZONK Rig Validation]", report)

    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(out_blend))
    export_cricketer_glb(out_glb)
    print(f"[ZONK Rig Pipeline] Saved .blend -> {out_blend}")
    print(f"[ZONK Rig Pipeline] Exported .glb -> {out_glb}")


if __name__ == "__main__":
    main()

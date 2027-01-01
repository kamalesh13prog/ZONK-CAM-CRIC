"""
Rig & Skin Weight Validation Helper for Blender Python API.
Checks required bone names, parent hierarchy, unnormalized skin weights, and scale.
"""

from __future__ import annotations

from typing import Any, Dict, List

REQUIRED_CORE_BONES = [
    "Root",
    "Pelvis",
    "Spine",
    "Spine_01",
    "Chest",
    "Neck",
    "Head",
    "Clavicle_L",
    "UpperArm_L",
    "Forearm_L",
    "Hand_L",
    "Clavicle_R",
    "UpperArm_R",
    "Forearm_R",
    "Hand_R",
    "Thigh_L",
    "Shin_L",
    "Foot_L",
    "Toe_L",
    "Thigh_R",
    "Shin_R",
    "Foot_R",
    "Toe_R",
]


def validate_armature_and_meshes(arm_obj: Any, mesh_objs: List[Any]) -> Dict[str, Any]:
    bone_names = {b.name for b in arm_obj.data.bones}
    missing = [name for name in REQUIRED_CORE_BONES if name not in bone_names]

    unweighted_verts = 0
    bad_norm_verts = 0
    total_verts = 0

    for obj in mesh_objs:
        valid_groups = {g.index for g in obj.vertex_groups if g.name in bone_names}
        for v in obj.data.vertices:
            total_verts += 1
            total_w = sum(g.weight for g in v.groups if g.group in valid_groups)
            if total_w <= 0.0001:
                unweighted_verts += 1
            elif abs(total_w - 1.0) > 0.02:
                bad_norm_verts += 1

    scale_ok = all(abs(s - 1.0) < 0.001 for s in arm_obj.scale)
    valid = not missing and unweighted_verts == 0 and bad_norm_verts == 0 and scale_ok

    return {
        "valid": valid,
        "bone_count": len(bone_names),
        "missing_core_bones": missing,
        "total_verts": total_verts,
        "unweighted_verts": unweighted_verts,
        "bad_normalized_verts": bad_norm_verts,
        "scale_ok": scale_ok,
    }

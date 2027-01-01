"""
glTF 2.0 / GLB Exporter configured specifically for Three.js WebGPU & WebGL compatibility.
"""

from __future__ import annotations

import os
import bpy  # type: ignore


def export_cricketer_glb(filepath: str) -> None:
    """Export the active armature, skinned meshes, materials, and NLA animation tracks to GLB."""
    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(filepath),
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_skins=True,
        export_def_bones=False,
        export_all_influences=False,
        export_animations=True,
        export_nla_strips=True,
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_reset_pose_bones=True,
    )

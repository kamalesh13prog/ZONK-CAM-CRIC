# ZONK CAM CRICKET 3D — Character Rigging & Asset Pipeline

> **Status:** The old procedural prototype GLB (`zonk_cricketer_base.glb`), its Node generator scripts, and all simplified placeholder player meshes have been completely removed. The Blender rigging pipeline in `blender_pipeline/` is preserved for building future sculpted humanoid character assets.

## Asset Folders

Static `.glb`/`.gltf` assets can be placed in:

- `public/assets/players/` — Rigged humanoid cricket players (plus optional reference images in `references/`)
- `public/assets/animations/` — Standalone GLB animation clips
- `public/assets/equipment/` — Bats, helmets, gloves, leg pads, shoes, stumps
- `public/assets/stadium/` — Pavilion, grandstand, floodlights, sight screens, scoreboards, ad boards
- `public/assets/environment/` — Trees, boundary decorations, outer buildings
- `public/assets/teams/` — Team-specific uniform or prop assets

Register static files in `public/assets/manifest.json`, or import `.glb`/`.gltf` files directly inside the in-game **3D Asset Studio** (button in the bottom bar, or press `G`).

## Canonical Humanoid Architecture

Runtime contracts live in `src/players/characterArchitecture.ts` and support automatic fuzzy bone-name detection for:

- Blender Rigify (`DEF-pelvis`, `DEF-spine`, `DEF-upper_arm.L`, …)
- Mixamo (`mixamorig:Hips`, `mixamorig:Spine`, …)
- Ready Player Me / Tripo3D Auto-Rig / VRM / custom skeletons

## Blender Pipeline (Preserved)

- `blender_pipeline/build_cricketer_rig.py`
- `blender_pipeline/export_glb.py`
- `blender_pipeline/validate_rig.py`
- `blender_pipeline/README.md`

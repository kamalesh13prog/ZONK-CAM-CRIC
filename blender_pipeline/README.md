# Blender Rigging Pipeline — ZONK CAM CRICKET 3D

Reproducible Blender Python API pipeline producing the canonical 53-bone humanoid armature (23 core + 30 finger bones), `.blend` master file, and Three.js-ready `.glb`.

## Prerequisites
Install Blender 3.6 LTS or 4.x:
```powershell
winget install BlenderFoundation.Blender
```

## Generate `.blend` and Export `.glb`
```powershell
blender --background --python blender_pipeline/build_cricketer_rig.py -- `
  --out-blend blender_pipeline/output/zonk_cricketer_base.blend `
  --out-glb public/models/zonk_cricketer_base.glb
```

## Rig an Artist-Sculpted Athlete Mesh
Pass any `.glb`, `.fbx`, or `.obj` human mesh to bind it to the exact ZONK skeleton contract:
```powershell
blender --background --python blender_pipeline/build_cricketer_rig.py -- `
  --source-mesh path/to/sculpted_athlete.glb `
  --out-blend blender_pipeline/output/zonk_cricketer_base.blend `
  --out-glb public/models/zonk_cricketer_base.glb
```

## Notes on Rigify
`build_cricketer_rig.py` includes `try_create_rigify_armature()` for environments with Rigify enabled, and exports using the canonical bone names defined in `src/players/rigContract.ts` so every animation clip stays interchangeable between Blender, Mixamo/DCC exports, and Three.js `GLTFLoader`.

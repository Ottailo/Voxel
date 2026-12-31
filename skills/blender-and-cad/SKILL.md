---
name: blender-and-cad
description: Drive photorealistic 3D scenes via Blender MCP and build watertight parametric hardware meshes with CadQuery and trimesh.
---

# Blender & CAD Skill

## Workflow
1. For photorealistic studio scenes and camera flythroughs, configure `mcp/mcp-config.example.json` (`uvx mcp-for-blender`, GPL-3.0 >= v2.4 external MCP).
2. For parametric printable or manifold meshes on CPU, start from `templates/cad-trimesh/generate_part.py`.
3. Inspect any exported `.glb` binary before rendering or embedding:
   ```bash
   node pipelines/inspect_glb.mjs renders/asset.glb
   ```

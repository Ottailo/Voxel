# AGENTS.md — Voxel 3D, WebGL & CAD Studio

You are working inside **Voxel**, a cross-platform 3D, WebGL/Three.js, GLSL shader, Blender MCP, CAD/trimesh, and Gaussian Splatting studio with deterministic shader and scene-budget verification.

## Golden Rules

1. **Start with Core 3D (`node setup/install.mjs core`).** Default to **Three.js + R3F/drei + Theatre.js** on CPU, and add Blender MCP or CAD/trimesh only when needed.
2. **Never vendor upstream repositories.** Upstream tools are installed via npm, `uv`, or `pip`.
3. **Check licenses before commercial delivery.** Prefer commercial-safe defaults (`Three.js`, `gsplat`, `TRELLIS`, `trimesh`, `CadQuery`). Keep GPL tools (`mcp-for-blender` >= v2.4, `MeshLab`) external via MCP/CLI, and flag non-commercial/territorial restrictions (`graphdeco-inria/gaussian-splatting`, `Hunyuan3D-2`, `LYGIA`).
4. **Enforce deterministic shaders & clean disposal.** Run `node bin/voxel.mjs shader-lint` and `node pipelines/audit_scene.mjs` before delivery.

## Task-to-Tool Routing

| What you need | Primary Tool(s) | Skill |
| --- | --- | --- |
| Browser 3D hero, PBR lighting, turntable | **Three.js** (`templates/threejs-studio/`) | `skills/webgl-and-shaders/SKILL.md` |
| Custom GLSL fragment/vertex shaders | `templates/glsl-shader/` + `bin/voxel.mjs shader-lint` | `skills/webgl-and-shaders/SKILL.md` |
| Photorealistic 3D scene & camera flythrough | **Blender MCP** (`mcp/mcp-config.example.json`) | `skills/blender-and-cad/SKILL.md` |
| Parametric watertight CAD / STL / GLB | **CadQuery / trimesh** (`templates/cad-trimesh/`) | `skills/blender-and-cad/SKILL.md` |
| Image-to-3D & commercial 3DGS | **TRELLIS / TripoSR / gsplat** | `skills/ai-3d-and-splatting/SKILL.md` |
| GLB mesh & draw-call inspection | `pipelines/inspect_glb.mjs` & `pipelines/audit_scene.mjs` | `skills/webgl-and-shaders/SKILL.md` |

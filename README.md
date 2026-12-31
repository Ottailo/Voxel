# Voxel

3D, WebGL, GLSL shader, Blender MCP, CAD/trimesh, and Gaussian Splatting studio — wired with deterministic shader, disposal, and draw-call budget gates (`bin/voxel.mjs`).

## Quickstart

```bash
node setup/install.mjs --check
node setup/install.mjs core
```

## Install Profiles

| Profile | What it configures / installs | Hardware |
| --- | --- | --- |
| `core` | Three.js, R3F, drei, Theatre.js readiness | CPU / Browser GPU |
| `blender` | `mcp-for-blender` + Blender check | CPU / GPU |
| `cad` | `trimesh`, `open3d`, CadQuery notes | CPU |
| `ai-3d` | `gsplat`, `nerfstudio`, TRELLIS/TripoSR/InstantMesh notes | NVIDIA CUDA |
| `all` | Runs `core`, `blender`, `cad`, `ai-3d` | CPU + GPU |

## Deterministic Gates

* `shader-lint`: Checks GLSL `uTime` declaration, bans `Math.random()`/`.clone()` in render loops, and verifies `.dispose()`.
* `scene-budget`: Enforces draw-call caps, DPR clamp, and reduced-motion support.
* `post-preset`: Emits validated `ACESFilmicToneMapping` + fog/post configurations.
* `pipelines/inspect_glb.mjs`: Pure-Node GLB binary header & JSON chunk inspector.

## Tests

```bash
node --test
```

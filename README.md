<p align="center">
  <img src="assets/banner.svg" alt="Voxel 3D Studio Banner" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.0.0-a855f7?style=flat-square" alt="Version 2.0.0" />
  <img src="https://img.shields.io/badge/tier-build--studio-c084fc?style=flat-square" alt="Build Studio" />
  <img src="https://img.shields.io/badge/license-MIT-10b981?style=flat-square" alt="MIT License" />
</p>

# Voxel

**3D, WebGL, GLSL shaders, Blender MCP, and CAD — with draw-call and disposal guardrails built in.**

Most AI-written Three.js scenes leak GPU memory on unmount, allocate `Vector3` inside `useFrame`, or blow mobile frame budgets. **Voxel** pairs curated 3D workflows (`Three.js`, `R3F/drei`, `Theatre.js`, `Blender MCP`, `trimesh/CadQuery`, `gsplat`, `TRELLIS`) with deterministic Node gates that lint shaders, verify `.dispose()`, inspect `.glb` binaries, and enforce draw-call budgets.

```mermaid
flowchart LR
  T[templates/threejs-studio or cad-trimesh] --> A[pipelines/audit_scene.mjs]
  A -->|shader-lint + scene-budget| G[pipelines/inspect_glb.mjs]
  M[mcp/mcp-config.example.json] -->|Blender MCP| G
```

## Quickstart

```bash
git clone https://github.com/Ottailo/Voxel.git
cd Voxel
node setup/install.mjs --check
node setup/install.mjs core
```

## Install Profiles

| Profile | What it configures / installs | Hardware |
| --- | --- | --- |
| `core` | Three.js, React Three Fiber, drei, Theatre.js readiness | CPU / Browser GPU |
| `blender` | `mcp-for-blender` + Blender 3.0+ check | CPU / GPU |
| `cad` | `trimesh`, `open3d`, CadQuery notes | CPU |
| `ai-3d` | `gsplat`, `nerfstudio`, TRELLIS/TripoSR/InstantMesh notes | NVIDIA CUDA |

## Deterministic Gates (`bin/voxel.mjs`)

* `shader-lint`: Enforces `uniform float uTime;` in GLSL, bans `Math.random()` and `.clone()` inside render loops, and verifies `.dispose()`.
* `scene-budget`: Enforces draw-call caps, DPR clamp (`<= 2`), and `prefers-reduced-motion` support.
* `post-preset`: Outputs validated `ACESFilmicToneMapping` + fog/post configurations (`volumetric-cinema`, `technical-cad`, `mobile-60fps`).
* `pipelines/inspect_glb.mjs`: Pure-Node GLB binary header and JSON chunk inspector.

## Works Anywhere

Zero external Node dependencies — clone into `~/Downloads/Voxel` or any workspace and run directly on Node 20+.

## Tests

```bash
node --test
```

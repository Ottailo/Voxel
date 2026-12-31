---
name: ai-3d-and-splatting
description: Generate 3D meshes from images/text (TRELLIS, TripoSR, InstantMesh) and commercial-safe 3D Gaussian Splats (gsplat, Nerfstudio).
---

# AI 3D & Gaussian Splatting Skill

## License & Hardware Guardrails
1. Check GPU readiness with `node setup/install.mjs --check`.
2. Prefer commercial-safe **gsplat** (Apache-2.0) + **Nerfstudio** over `graphdeco-inria/gaussian-splatting` (non-commercial research license).
3. Prefer **TRELLIS** (MIT), **TripoSR** (MIT), or **InstantMesh** (Apache-2.0) over **Hunyuan3D-2** (excludes EU/UK/South Korea).
4. Validate resulting `.glb` meshes with `node pipelines/inspect_glb.mjs <file.glb>`.

# CLAUDE.md — Voxel 3D, WebGL & CAD Studio

Read [AGENTS.md](AGENTS.md) and [docs/TOOLS.md](docs/TOOLS.md) before writing 3D scenes, shaders, or CAD scripts.

- Run `node setup/install.mjs --check` to inspect Node, Python, Blender, and CUDA availability.
- Run `node pipelines/audit_scene.mjs <dir>` to execute `voxel.mjs` shader and scene-budget checks.
- Keep `.glb`, `.stl`, `.ply`, and render outputs in `renders/` (gitignored).

# Voxel

WebGL, Three.js, and GLSL shader discipline and scene-budget verification CLI.

## What It Does

* `shader-lint`: Scans GLSL shaders and Three.js/R3F code for missing fragment precision qualifiers, undeclared `uTime` uniforms, non-deterministic `Math.random()` or `Date.now()` calls inside render loops, per-variable `.dispose()` cleanup, PBR `sheen`/`clearcoatRoughness` traps, uninstanced loop meshes, and per-frame object allocations.
* `scene-budget`: Checks draw-call limits, geometry complexity, `shaderErrors`/`contextLost`, and `prefers-reduced-motion` handling.
* `mesh-audit`: Verifies `{ vertices, indices, normals }` JSON meshes for non-finite coordinates, degenerate triangles, flipped normal winding, and non-manifold/boundary edges.
* `post-preset`: Outputs calibrated Three.js post-processing and tone-mapping presets (`volumetric-cinema`, `technical-cad`, `mobile-60fps`).

## Usage

```bash
node bin/voxel.mjs list
node bin/voxel.mjs shader-lint ./src
node bin/voxel.mjs scene-budget ./src
node bin/voxel.mjs post-preset --preset volumetric-cinema
```

## Tests

```bash
node --test
```

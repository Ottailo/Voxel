---
name: webgl-and-shaders
description: Build deterministic Three.js, React Three Fiber, and GLSL scenes with ACESFilmic lighting, clean disposal, and draw-call budget verification.
---

# WebGL & Shaders Skill

## Workflow
1. Start from `templates/threejs-studio/index.html` or `templates/glsl-shader/turntable.frag`.
2. Pre-allocate scratch vectors/matrices outside render loops and dispose every geometry/material/texture on teardown.
3. Always declare `uniform float uTime;` in GLSL shaders and ban `Math.random()` in animation loops.
4. Verify before shipping:
   ```bash
   node pipelines/audit_scene.mjs templates/glsl-shader
   node bin/voxel.mjs post-preset --preset volumetric-cinema
   ```

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { listCapabilities, lintShaderFile, checkSceneBudget, runShaderLint, getPostPreset, main as voxelMain } from "../bin/voxel.mjs";

test("listCapabilities returns expected commands and default budget", () => {
  const caps = listCapabilities();
  assert.equal(caps.name, "Voxel");
  assert.deepEqual(caps.commands, ["list", "shader-lint", "scene-budget", "post-preset"]);
  assert.deepEqual(caps.presets, ["volumetric-cinema", "technical-cad", "mobile-60fps"]);
  assert.equal(caps.defaultBudget.maxDpr, 2);
});

test("lintShaderFile catches missing precision, unused uniforms, per-frame allocs, and missing dispose", () => {
  const badFrag = "uniform float uUnused;\nvoid main() { gl_FragColor = vec4(1.0); }";
  const fragIssues = lintShaderFile("test.frag", badFrag);
  assert.ok(fragIssues.some((i) => i.rule === "glsl-precision"));
  assert.ok(fragIssues.some((i) => i.rule === "glsl-unused-uniform"));

  const badR3f = `
    const geo = new THREE.BufferGeometry();
    useFrame(() => {
      const v = new THREE.Vector3();
    });
  `;
  const r3fIssues = lintShaderFile("Scene.tsx", badR3f);
  assert.ok(r3fIssues.some((i) => i.rule === "r3f-frame-allocation"));
  assert.ok(r3fIssues.some((i) => i.rule === "three-missing-dispose"));

  const cleanR3f = `
    const v = new THREE.Vector3();
    const geo = new THREE.BufferGeometry();
    useEffect(() => () => geo.dispose(), [geo]);
    useFrame(() => { v.set(1, 2, 3); });
  `;
  assert.equal(lintShaderFile("Clean.tsx", cleanR3f).length, 0);
});

test("checkSceneBudget validates JSON scene budgets and reduced-motion", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "voxel-test-"));
  const goodJson = path.join(tmp, "good.json");
  fs.writeFileSync(goodJson, JSON.stringify({
    drawCalls: 40,
    triangles: 50000,
    textures: 6,
    lights: 2,
    dpr: 2,
    reducedMotionSupported: true,
  }));
  assert.equal(checkSceneBudget(goodJson).ok, true);

  const badJson = path.join(tmp, "bad.json");
  fs.writeFileSync(badJson, JSON.stringify({
    drawCalls: 250,
    dpr: 3,
    reducedMotionSupported: false,
  }));
  const badRes = checkSceneBudget(badJson);
  assert.equal(badRes.ok, false);
  assert.ok(badRes.issues.some((i) => i.rule === "budget-draw-calls"));
  assert.ok(badRes.issues.some((i) => i.rule === "budget-dpr"));
  assert.ok(badRes.issues.some((i) => i.rule === "a11y-reduced-motion"));

  const cleanShaderDir = path.join(tmp, "src");
  fs.mkdirSync(cleanShaderDir);
  fs.writeFileSync(path.join(cleanShaderDir, "pass.frag"), "precision highp float;\nuniform float uTime;\nvoid main(){ gl_FragColor = vec4(uTime); }");
  assert.equal(runShaderLint(cleanShaderDir).ok, true);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("lintShaderFile enforces deterministic uTime, bans Math.random/.clone in loop, and checks material/texture dispose", () => {
  const badGlsl = "precision highp float;\nvoid main(){ gl_FragColor = vec4(sin(uTime)); }";
  const glslIssues = lintShaderFile("pulse.frag", badGlsl);
  assert.ok(glslIssues.some((i) => i.rule === "glsl-undeclared-utime"));

  const badLoop = `
    const mat = new THREE.MeshStandardMaterial();
    const tex = new THREE.CanvasTexture(canvas);
    useFrame((state) => {
      const jitter = Math.random();
      const copy = pos.clone();
      const m = new THREE.Matrix4();
    });
  `;
  const loopIssues = lintShaderFile("BadLoop.tsx", badLoop);
  assert.ok(loopIssues.some((i) => i.rule === "non-deterministic-random"));
  assert.ok(loopIssues.some((i) => i.rule === "r3f-frame-allocation"));
  assert.ok(loopIssues.some((i) => i.rule === "three-missing-dispose"));

  const cleanLoop = `
    const _scratchVec = new THREE.Vector3();
    const _scratchMat = new THREE.Matrix4();
    const mat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } } });
    useEffect(() => () => mat.dispose(), [mat]);
    useFrame(({ clock }) => {
      mat.uniforms.uTime.value = clock.elapsedTime;
      _scratchVec.set(1, 0, 0);
      _scratchMat.identity();
    });
  `;
  assert.equal(lintShaderFile("CleanLoop.tsx", cleanLoop).length, 0);
});

test("getPostPreset and CLI post-preset return valid Three.js configs and reject unknown presets", () => {
  for (const name of ["volumetric-cinema", "technical-cad", "mobile-60fps"]) {
    const cfg = getPostPreset(name);
    assert.equal(cfg.ok, true);
    assert.equal(cfg.renderer.toneMapping, "ACESFilmicToneMapping");
    assert.ok(cfg.fog);
    assert.equal(voxelMain(["post-preset", "--preset", name]), 0);
  }

  const invalid = getPostPreset("unknown-preset");
  assert.equal(invalid.ok, false);
  assert.equal(voxelMain(["post-preset", "--preset", "unknown-preset"]), 2);
});

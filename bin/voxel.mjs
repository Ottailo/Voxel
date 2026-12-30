#!/usr/bin/env node
/**
 * Voxel CLI: GLSL/Three.js shader-lint and scene-budget verifier.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_BUDGET = {
  maxDrawCalls: 100,
  maxTriangles: 150000,
  maxTextures: 16,
  maxLights: 4,
  maxDpr: 2,
};

const POST_PRESETS = {
  "volumetric-cinema": {
    preset: "volumetric-cinema",
    description: "Cinematic ACESFilmic pipeline with volumetric-style FogExp2, HalfFloat EffectComposer, mipmap Bloom, and DepthOfField.",
    renderer: {
      toneMapping: "ACESFilmicToneMapping",
      toneMappingExposure: 1.05,
      outputColorSpace: "SRGBColorSpace",
      antialias: false,
      dpr: [1, 2],
      powerPreference: "high-performance",
    },
    fog: {
      type: "FogExp2",
      color: "#0b101b",
      density: 0.032,
      volumetricScattering: { enabled: true, anisotropy: 0.65, steps: 24, deterministicUniform: "uTime" },
    },
    postProcessing: {
      enabled: true,
      multisampling: 4,
      frameBufferType: "HalfFloatType",
      passes: [
        { effect: "Bloom", mipmapBlur: true, luminanceThreshold: 1.0, intensity: 0.45 },
        { effect: "DepthOfField", focusDistance: 0.02, focalLength: 0.05, bokehScale: 2.0 },
        { effect: "Vignette", offset: 0.35, darkness: 0.55 },
        { effect: "ToneMapping", mode: "ACES_FILMIC" },
      ],
    },
    budget: { maxDrawCalls: 120, maxTriangles: 250000, maxDpr: 2 },
  },
  "technical-cad": {
    preset: "technical-cad",
    description: "Crisp CAD/engineering viewport with ACESFilmicToneMapping, linear depth cue Fog, MSAA, and N8AO contact shadows.",
    renderer: {
      toneMapping: "ACESFilmicToneMapping",
      toneMappingExposure: 1.0,
      outputColorSpace: "SRGBColorSpace",
      antialias: true,
      dpr: [1, 2],
      powerPreference: "high-performance",
    },
    fog: {
      type: "Fog",
      color: "#f4f6f8",
      near: 40,
      far: 180,
      volumetricScattering: { enabled: false },
    },
    postProcessing: {
      enabled: true,
      multisampling: 4,
      frameBufferType: "HalfFloatType",
      passes: [
        { effect: "N8AO", aoRadius: 0.5, intensity: 1.6, distanceFalloff: 0.8 },
        { effect: "Outline", edgeStrength: 2.5, visibleEdgeColor: "#1f2937" },
        { effect: "ToneMapping", mode: "ACES_FILMIC" },
      ],
    },
    budget: { maxDrawCalls: 150, maxTriangles: 300000, maxDpr: 2 },
  },
  "mobile-60fps": {
    preset: "mobile-60fps",
    description: "Tile-GPU-friendly 60fps mobile starter with ACESFilmicToneMapping, capped DPR, and zero FBO post-processing overhead.",
    renderer: {
      toneMapping: "ACESFilmicToneMapping",
      toneMappingExposure: 1.0,
      outputColorSpace: "SRGBColorSpace",
      antialias: true,
      dpr: [1, 1.5],
      powerPreference: "high-performance",
    },
    fog: {
      type: "FogExp2",
      color: "#111827",
      density: 0.02,
      volumetricScattering: { enabled: false },
    },
    postProcessing: {
      enabled: false,
      multisampling: 0,
      frameBufferType: "UnsignedByteType",
      passes: [],
    },
    budget: { maxDrawCalls: 50, maxTriangles: 60000, maxDpr: 1.5 },
  },
};

const CODE_EXTS = new Set([".glsl", ".vert", ".frag", ".js", ".mjs", ".ts", ".tsx", ".jsx"]);
const GLSL_EXTS = new Set([".glsl", ".vert", ".frag"]);

function collectFiles(targetPath) {
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) return [targetPath];
  const results = [];
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist") continue;
    const full = path.join(targetPath, entry.name);
    if (entry.isDirectory()) results.push(...collectFiles(full));
    else if (CODE_EXTS.has(path.extname(entry.name))) results.push(full);
  }
  return results;
}

export function lintShaderFile(filePath, content) {
  const issues = [];
  const ext = path.extname(filePath).toLowerCase();
  const isGlsl = GLSL_EXTS.has(ext);
  const isFrag = ext === ".frag" || (isGlsl && /gl_FragColor|out\s+vec4/.test(content));

  if (isFrag && !/precision\s+(highp|mediump|lowp)\s+float\s*;/.test(content)) {
    issues.push({
      file: filePath,
      rule: "glsl-precision",
      severity: "error",
      message: "Fragment shader missing explicit 'precision mediump|highp float;' qualifier",
    });
  }

  if (isGlsl) {
    const uniformMatches = [...content.matchAll(/uniform\s+\w+\s+([a-zA-Z_]\w*)\s*;/g)];
    for (const m of uniformMatches) {
      const uname = m[1];
      const refs = content.match(new RegExp(`\\b${uname}\\b`, "g")) || [];
      if (refs.length <= 1) {
        issues.push({
          file: filePath,
          rule: "glsl-unused-uniform",
          severity: "warn",
          message: `Declared uniform '${uname}' is never referenced in shader body`,
        });
      }
    }
    if (/\b(uTime|u_time)\b/.test(content) && !/uniform\s+float\s+(uTime|u_time)\s*;/.test(content)) {
      issues.push({
        file: filePath,
        rule: "glsl-undeclared-utime",
        severity: "error",
        message: "Deterministic time variable 'uTime'/'u_time' referenced without 'uniform float uTime;' declaration",
      });
    }
  } else {
    // Check Three.js / R3F per-frame allocations & non-deterministic RNG inside render loops
    const frameBlockRe = /(useFrame\s*\(|requestAnimationFrame\s*\(|function\s+animate\s*\(|onBeforeRender\s*[=(]|function\s+tick\s*\()[\s\S]{0,1200}/g;
    for (const match of content.matchAll(frameBlockRe)) {
      const block = match[0];
      const allocRe = /\bnew\s+(?:THREE\.)?(Vector[234]|Matrix[34]|Quaternion|Color|Raycaster|Box3|Euler|Sphere|Plane)\b/g;
      const allocs = [...block.matchAll(allocRe)].map((a) => a[1]);
      if (allocs.length > 0) {
        issues.push({
          file: filePath,
          rule: "r3f-frame-allocation",
          severity: "error",
          message: `Per-frame allocation inside render loop (${[...new Set(allocs)].join(", ")}); pre-allocate scratch outside loop`,
        });
      }

      if (/\.\s*clone\s*\(\s*\)/.test(block)) {
        issues.push({
          file: filePath,
          rule: "r3f-frame-allocation",
          severity: "error",
          message: "Per-frame .clone() inside render loop; reuse pre-allocated scratch Vector3/Matrix4",
        });
      }

      if (/Math\.random\s*\(/.test(block)) {
        issues.push({
          file: filePath,
          rule: "non-deterministic-random",
          severity: "error",
          message: "Math.random() banned inside render/shader loop; use deterministic uTime or seeded PRNG",
        });
      }

      if (/Date\.now\s*\(/.test(block)) {
        issues.push({
          file: filePath,
          rule: "non-deterministic-time",
          severity: "error",
          message: "Date.now() inside render loop; use deterministic clock.elapsedTime / uTime uniform",
        });
      }
    }

    if (/\bShaderMaterial\b|\bshaderMaterial\b/.test(content) && /Math\.random\s*\(/.test(content)) {
      issues.push({
        file: filePath,
        rule: "non-deterministic-random",
        severity: "error",
        message: "Math.random() banned in shader setup; pass deterministic uTime / seeded uniform",
      });
    }

    // Check GPU resource creation without .dispose()
    const createsResource = /\bnew\s+(?:THREE\.)?(BufferGeometry|BoxGeometry|SphereGeometry|PlaneGeometry|TorusGeometry|InstancedBufferGeometry|ShaderMaterial|RawShaderMaterial|MeshStandardMaterial|MeshPhysicalMaterial|MeshBasicMaterial|PointsMaterial|WebGLRenderTarget|DataTexture|Texture|CanvasTexture|CubeTexture|PMREMGenerator)\b/.test(content);
    if (createsResource && !/\.dispose\s*\(/.test(content)) {
      issues.push({
        file: filePath,
        rule: "three-missing-dispose",
        severity: "error",
        message: "Allocates GPU resource (Geometry/Material/RenderTarget/Texture) without calling .dispose()",
      });
    }
  }

  return issues;
}

export function runShaderLint(targetPath) {
  const files = collectFiles(targetPath);
  const issues = [];
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    issues.push(...lintShaderFile(f, text));
  }
  const errors = issues.filter((i) => i.severity === "error");
  return {
    ok: errors.length === 0,
    filesScanned: files.length,
    errorCount: errors.length,
    warningCount: issues.length - errors.length,
    issues,
  };
}

export function checkSceneBudget(targetPath, overrides = {}) {
  const budget = { ...DEFAULT_BUDGET, ...overrides };
  const issues = [];

  if (fs.statSync(targetPath).isFile() && path.extname(targetPath) === ".json") {
    const scene = JSON.parse(fs.readFileSync(targetPath, "utf8"));
    if ((scene.drawCalls ?? 0) > budget.maxDrawCalls) {
      issues.push({ rule: "budget-draw-calls", severity: "error", message: `drawCalls ${scene.drawCalls} > max ${budget.maxDrawCalls}` });
    }
    if ((scene.triangles ?? 0) > budget.maxTriangles) {
      issues.push({ rule: "budget-triangles", severity: "error", message: `triangles ${scene.triangles} > max ${budget.maxTriangles}` });
    }
    if ((scene.textures ?? 0) > budget.maxTextures) {
      issues.push({ rule: "budget-textures", severity: "error", message: `textures ${scene.textures} > max ${budget.maxTextures}` });
    }
    if ((scene.lights ?? 0) > budget.maxLights) {
      issues.push({ rule: "budget-lights", severity: "error", message: `lights ${scene.lights} > max ${budget.maxLights}` });
    }
    if ((scene.dpr ?? 1) > budget.maxDpr) {
      issues.push({ rule: "budget-dpr", severity: "error", message: `dpr ${scene.dpr} > max ${budget.maxDpr}` });
    }
    if (!scene.reducedMotionSupported) {
      issues.push({ rule: "a11y-reduced-motion", severity: "error", message: "Scene config does not declare reducedMotionSupported: true" });
    }
    return { ok: issues.length === 0, budget, issues };
  }

  const files = collectFiles(targetPath);
  let meshCount = 0;
  let hasReducedMotion = false;

  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    const meshes = text.match(/<mesh\b|new\s+(?:THREE\.)?Mesh\b/g) || [];
    meshCount += meshes.length;
    if (/prefers-reduced-motion|useReducedMotion|reducedMotion/i.test(text)) {
      hasReducedMotion = true;
    }

    const dprMatch = text.match(/dpr=\{\s*\[\s*[\d.]+\s*,\s*([\d.]+)\s*\]\s*\}/);
    if (dprMatch && Number(dprMatch[1]) > budget.maxDpr) {
      issues.push({
        file: f,
        rule: "budget-dpr",
        severity: "error",
        message: `Canvas max dpr ${dprMatch[1]} exceeds budget ${budget.maxDpr}`,
      });
    }

    const highSeg = text.match(/(?:SphereGeometry|PlaneGeometry|TorusGeometry)\([^)]*?(\d{3,})/g);
    if (highSeg) {
      issues.push({
        file: f,
        rule: "budget-geometry-segments",
        severity: "warn",
        message: `High-segment geometry detected (${highSeg[0]}); verify triangle budget`,
      });
    }
  }

  if (meshCount > budget.maxDrawCalls) {
    issues.push({
      rule: "budget-draw-calls",
      severity: "error",
      message: `Estimated mesh count ${meshCount} > maxDrawCalls ${budget.maxDrawCalls}; use InstancedMesh`,
    });
  }
  if (!hasReducedMotion) {
    issues.push({
      rule: "a11y-reduced-motion",
      severity: "error",
      message: "No prefers-reduced-motion / useReducedMotion guard found in scene sources",
    });
  }

  const errors = issues.filter((i) => i.severity === "error");
  return { ok: errors.length === 0, filesScanned: files.length, meshCount, budget, issues };
}

export function getPostPreset(presetName) {
  const key = String(presetName || "").trim();
  const preset = POST_PRESETS[key];
  if (!preset) {
    return {
      ok: false,
      error: `Unknown preset '${key}'. Valid presets: ${Object.keys(POST_PRESETS).join(", ")}`,
      validPresets: Object.keys(POST_PRESETS),
    };
  }
  return { ok: true, ...preset };
}

export function listCapabilities() {
  return {
    name: "Voxel",
    version: "1.1.0",
    commands: ["list", "shader-lint", "scene-budget", "post-preset"],
    presets: Object.keys(POST_PRESETS),
    defaultBudget: DEFAULT_BUDGET,
  };
}

export function main(argv = process.argv.slice(2)) {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log("Usage: voxel <list|shader-lint|scene-budget|post-preset> [path|--preset name]");
    return 0;
  }
  if (cmd === "list") {
    console.log(JSON.stringify(listCapabilities(), null, 2));
    return 0;
  }
  if (cmd === "shader-lint") {
    const target = rest[0] || ".";
    const res = runShaderLint(path.resolve(target));
    console.log(JSON.stringify(res, null, 2));
    return res.ok ? 0 : 1;
  }
  if (cmd === "scene-budget") {
    const target = rest[0] || ".";
    const res = checkSceneBudget(path.resolve(target));
    console.log(JSON.stringify(res, null, 2));
    return res.ok ? 0 : 1;
  }
  if (cmd === "post-preset") {
    const presetIdx = rest.indexOf("--preset");
    const presetName = presetIdx >= 0 ? rest[presetIdx + 1] : rest[0];
    const res = getPostPreset(presetName);
    console.log(JSON.stringify(res, null, 2));
    return res.ok ? 0 : 2;
  }
  console.error(`Unknown command: ${cmd}`);
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exit(main());
}

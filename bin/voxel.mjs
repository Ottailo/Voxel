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

    // Check GPU resource creation without .dispose() (per-variable + PMREMGenerator/EffectComposer)
    const resTypePattern = "(?:BufferGeometry|BoxGeometry|SphereGeometry|PlaneGeometry|TorusGeometry|InstancedBufferGeometry|ShaderMaterial|RawShaderMaterial|MeshStandardMaterial|MeshPhysicalMaterial|MeshBasicMaterial|PointsMaterial|WebGLRenderTarget|DataTexture|Texture|CanvasTexture|CubeTexture|PMREMGenerator|EffectComposer)";
    const namedResRe = new RegExp(`\\b(?:const|let|var)\\s+([a-zA-Z_$][\\w$]*)\\s*=\\s*new\\s+(?:THREE\\.)?${resTypePattern}\\b`, "g");
    const namedRes = [...content.matchAll(namedResRe)].map((m) => m[1]);
    if (namedRes.length > 0) {
      for (const varName of namedRes) {
        if (!new RegExp(`\\b${varName}\\s*\\.\\s*dispose\\s*\\(`).test(content)) {
          issues.push({
            file: filePath,
            rule: "three-missing-dispose",
            severity: "error",
            message: `GPU resource '${varName}' allocated without calling ${varName}.dispose()`,
          });
        }
      }
    } else if (new RegExp(`\\bnew\\s+(?:THREE\\.)?${resTypePattern}\\b`).test(content) && !/\.dispose\s*\(/.test(content)) {
      issues.push({
        file: filePath,
        rule: "three-missing-dispose",
        severity: "error",
        message: "Allocates GPU resource (Geometry/Material/RenderTarget/Texture) without calling .dispose()",
      });
    }

    // Three.js PBR material physics contracts (img2threejs material_physics.py)
    if (/\bMeshPhysicalMaterial\b/.test(content)) {
      const sheenM = content.match(/\bsheen\s*:\s*([\d.]+)/);
      if (sheenM && Number(sheenM[1]) > 0 && !/\bsheenColor\b/.test(content)) {
        issues.push({
          file: filePath,
          rule: "pbr-sheen-no-color",
          severity: "error",
          message: "MeshPhysicalMaterial sets sheen > 0 without non-black sheenColor (silent no-op in Three.js)",
        });
      }
      const ccM = content.match(/\bclearcoatRoughness\s*:\s*([\d.]+)/);
      if (ccM && Number(ccM[1]) < 0.0525) {
        issues.push({
          file: filePath,
          rule: "pbr-clearcoat-clamped",
          severity: "warn",
          message: `clearcoatRoughness ${ccM[1]} is clamped to >= 0.0525 by Three.js shader`,
        });
      }
    }

    // Repeated Mesh inside loop without InstancedMesh/BatchedMesh
    if (/(?:\bfor\s*\([^)]*\)|\.map\s*\()[\s\S]{0,300}(?:new\s+(?:THREE\.)?Mesh\b|<mesh\b)/.test(content) && !/\b(?:InstancedMesh|BatchedMesh|instancedMesh)\b/.test(content)) {
      issues.push({
        file: filePath,
        rule: "r3f-loop-mesh-uninstanced",
        severity: "warn",
        message: "Repeated Mesh inside loop without InstancedMesh/BatchedMesh inflates draw calls",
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
    if ((scene.shaderErrors ?? 0) > 0) {
      issues.push({ rule: "webgl-shader-error", severity: "error", message: `shaderErrors ${scene.shaderErrors} > 0` });
    }
    if (scene.contextLost === true) {
      issues.push({ rule: "webgl-context-lost", severity: "error", message: "WebGL contextLost is true" });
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

export function auditMeshJson(targetPath) {
  const mesh = JSON.parse(fs.readFileSync(targetPath, "utf8"));
  const verts = Array.isArray(mesh.vertices) ? mesh.vertices : [];
  const indices = Array.isArray(mesh.indices) ? mesh.indices : [];
  const normals = Array.isArray(mesh.normals) ? mesh.normals : [];
  const issues = [];

  for (let i = 0; i < verts.length; i++) {
    if (!Number.isFinite(verts[i])) {
      issues.push({ rule: "mesh-non-finite-vertex", severity: "error", message: `Non-finite vertex coordinate at index ${i}` });
      break;
    }
  }

  let degenerateTriangles = 0;
  let flippedTriangles = 0;
  const edgeCounts = new Map();
  const triCount = Math.floor(indices.length / 3);
  const keyOf = (idx) => {
    const o = idx * 3;
    return `${Math.round((verts[o] || 0) * 1e6)}:${Math.round((verts[o + 1] || 0) * 1e6)}:${Math.round((verts[o + 2] || 0) * 1e6)}`;
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3], i1 = indices[t * 3 + 1], i2 = indices[t * 3 + 2];
    const ax = verts[i0 * 3], ay = verts[i0 * 3 + 1], az = verts[i0 * 3 + 2];
    const bx = verts[i1 * 3], by = verts[i1 * 3 + 1], bz = verts[i1 * 3 + 2];
    const cx = verts[i2 * 3], cy = verts[i2 * 3 + 1], cz = verts[i2 * 3 + 2];
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const fx = aby * acz - abz * acy, fy = abz * acx - abx * acz, fz = abx * acy - aby * acx;
    const area2 = Math.hypot(fx, fy, fz);
    if (area2 < 1e-12) {
      degenerateTriangles++;
    } else if (normals.length >= verts.length) {
      const nx = (normals[i0 * 3] + normals[i1 * 3] + normals[i2 * 3]) / 3;
      const ny = (normals[i0 * 3 + 1] + normals[i1 * 3 + 1] + normals[i2 * 3 + 1]) / 3;
      const nz = (normals[i0 * 3 + 2] + normals[i1 * 3 + 2] + normals[i2 * 3 + 2]) / 3;
      if (fx * nx + fy * ny + fz * nz < 0) flippedTriangles++;
    }
    const ks = [keyOf(i0), keyOf(i1), keyOf(i2)];
    for (const [u, v] of [[ks[0], ks[1]], [ks[1], ks[2]], [ks[2], ks[0]]]) {
      const ek = u < v ? `${u}|${v}` : `${v}|${u}`;
      edgeCounts.set(ek, (edgeCounts.get(ek) || 0) + 1);
    }
  }

  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  for (const cnt of edgeCounts.values()) {
    if (cnt === 1) boundaryEdges++;
    else if (cnt > 2) nonManifoldEdges++;
  }
  if (degenerateTriangles > 0) issues.push({ rule: "mesh-degenerate-triangles", severity: "error", message: `${degenerateTriangles} zero-area triangle(s)` });
  if (flippedTriangles > 0) issues.push({ rule: "mesh-flipped-normals", severity: "error", message: `${flippedTriangles} triangle(s) with flipped winding vs vertex normals` });
  if (nonManifoldEdges > 0) issues.push({ rule: "mesh-non-manifold", severity: "error", message: `${nonManifoldEdges} non-manifold edge(s) (>2 faces)` });

  return {
    ok: issues.filter((i) => i.severity === "error").length === 0,
    triangles: triCount,
    boundaryEdges,
    nonManifoldEdges,
    degenerateTriangles,
    flippedTriangles,
    issues,
  };
}

export function listCapabilities() {
  return {
    name: "Voxel",
    version: "1.1.0",
    commands: ["list", "shader-lint", "scene-budget", "mesh-audit", "post-preset"],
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
  if (cmd === "mesh-audit") {
    const target = rest[0];
    if (!target) {
      console.error("Usage: voxel mesh-audit <mesh.json>");
      return 2;
    }
    const res = auditMeshJson(path.resolve(target));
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

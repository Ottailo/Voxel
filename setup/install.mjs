#!/usr/bin/env node
/**
 * Voxel Studio — Cross-platform environment checker & profile installer.
 */
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const PROFILES = {
  core: { hardware: "CPU / Browser GPU", description: "Three.js, R3F/drei, Theatre.js & Node/Python checks" },
  blender: { hardware: "CPU / GPU", description: "Blender 3.0+ & mcp-for-blender (external GPL-3.0 MCP)" },
  cad: { hardware: "CPU", description: "trimesh, open3d & CadQuery parametric CAD" },
  "ai-3d": { hardware: "NVIDIA CUDA", description: "gsplat, Nerfstudio & TRELLIS/TripoSR/InstantMesh notes" },
};

function which(bin) {
  const cmd = process.platform === "win32" ? "where" : "which";
  const res = spawnSync(cmd, [bin], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  if (res.status === 0 && res.stdout) {
    return res.stdout.split(/\r?\n/).find(Boolean) || "";
  }
  return "";
}

function checkBin(name, hint) {
  const p = which(name);
  return { name, present: Boolean(p), path: p, hint };
}

function runCheck(asJson) {
  const binaries = [
    checkBin("node", "Node.js 20+ required"),
    checkBin("npx", "Bundled with Node.js"),
    checkBin("python", "Python 3.10+ for CAD/trimesh & AI-3D"),
    checkBin("uv", "Install uv/uvx for mcp-for-blender"),
    checkBin("blender", "Install Blender 3.0+ for Blender MCP"),
    checkBin("nvidia-smi", "Optional NVIDIA CUDA GPU for gsplat / TRELLIS"),
  ];
  const report = {
    studio: "Voxel",
    platform: process.platform,
    binaries,
    profiles: Object.keys(PROFILES),
  };
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  console.log("Voxel Studio Environment Check:");
  for (const b of binaries) {
    const tag = b.present ? "OK  " : "MISS";
    console.log(`  [${tag}] ${b.name.padEnd(12)} ${b.present ? b.path : b.hint}`);
  }
  console.log("Run 'node setup/install.mjs core --dry-run' to preview core setup.");
  return 0;
}

function installProfile(profile, dryRun) {
  if (profile === "all") {
    for (const p of Object.keys(PROFILES)) {
      const rc = installProfile(p, dryRun);
      if (rc !== 0) return rc;
    }
    return 0;
  }
  if (!PROFILES[profile]) {
    console.error(`Unknown profile: ${profile}`);
    return 1;
  }
  console.log(`\n[Voxel] Profile: ${profile} (${PROFILES[profile].hardware})`);
  if (profile === "core") {
    console.log("  i Three.js, R3F, drei, and Theatre.js are commercial-safe (MIT / Apache-2.0).");
    console.log("  i Open templates/threejs-studio/index.html or lint shaders with: node bin/voxel.mjs shader-lint <dir>");
    return 0;
  }
  if (profile === "blender") {
    const hasBlender = Boolean(which("blender"));
    if (!hasBlender) console.log("  ! Blender not found on PATH. Install Blender 3.0+ for MCP rendering.");
    const cmd = which("uv") ? ["uv", "pip", "install", "mcp-for-blender"] : ["python", "-m", "pip", "install", "mcp-for-blender"];
    console.log(`  $ ${cmd.join(" ")}`);
    if (!dryRun) execFileSync(cmd[0], cmd.slice(1), { stdio: "inherit" });
    return 0;
  }
  if (profile === "cad") {
    const cmd = which("uv") ? ["uv", "pip", "install", "trimesh", "open3d"] : ["python", "-m", "pip", "install", "trimesh", "open3d"];
    console.log(`  $ ${cmd.join(" ")}`);
    if (!dryRun) execFileSync(cmd[0], cmd.slice(1), { stdio: "inherit" });
    console.log("  i For CadQuery, install in a dedicated venv: pip install cadquery");
    return 0;
  }
  if (profile === "ai-3d") {
    if (!which("nvidia-smi")) {
      console.log("  ! No NVIDIA CUDA GPU detected. Skipping gsplat/nerfstudio install.");
      return 0;
    }
    console.log("  i CUDA detected. Install commercial-safe 3DGS: pip install nerfstudio gsplat");
    return 0;
  }
  return 0;
}

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const dryRun = args.includes("--dry-run");
const isCheck = args.includes("--check");
const isHelp = args.includes("--help") || args.includes("-h");
const profile = args.find((a) => !a.startsWith("-"));

if (isHelp) {
  console.log("Usage: node setup/install.mjs [--check [--json]] [<profile> [--dry-run]]");
  process.exit(0);
}
if (isCheck) {
  process.exit(runCheck(asJson));
}
if (profile) {
  process.exit(installProfile(profile, dryRun));
}
console.log("Usage: node setup/install.mjs [--check [--json]] [<profile> [--dry-run]]");

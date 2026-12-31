#!/usr/bin/env node
/**
 * Run Voxel deterministic shader-lint (and optional scene-budget) over a target directory.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h") || args.length === 0) {
  console.log("Usage: node pipelines/audit_scene.mjs <target_dir> [--budget <scene.json>]");
  process.exit(0);
}

const targetDir = args[0];
const budgetIdx = args.indexOf("--budget");
const budgetFile = budgetIdx !== -1 ? args[budgetIdx + 1] : "";
const voxelBin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "voxel.mjs");

if (!fs.existsSync(targetDir)) {
  console.error(`Target not found: ${targetDir}`);
  process.exit(1);
}

execFileSync(process.execPath, [voxelBin, "shader-lint", targetDir], { stdio: "inherit" });
if (budgetFile) {
  execFileSync(process.execPath, [voxelBin, "scene-budget", budgetFile], { stdio: "inherit" });
}

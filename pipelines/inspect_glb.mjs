#!/usr/bin/env node
/**
 * Pure-Node GLB binary header & JSON chunk inspector (no external deps).
 */
import fs from "node:fs";
import process from "node:process";

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h") || args.length === 0) {
  console.log("Usage: node pipelines/inspect_glb.mjs <model.glb>");
  process.exit(0);
}

const file = args[0];
if (!fs.existsSync(file)) {
  console.error(`File not found: ${file}`);
  process.exit(1);
}

const buf = fs.readFileSync(file);
if (buf.length < 20 || buf.toString("ascii", 0, 4) !== "glTF") {
  console.error("Invalid GLB magic header (expected 'glTF').");
  process.exit(2);
}

const version = buf.readUInt32LE(4);
const totalBytes = buf.readUInt32LE(8);
const jsonLen = buf.readUInt32LE(12);
const chunkType = buf.toString("ascii", 16, 20);
if (chunkType !== "JSON" || 20 + jsonLen > buf.length) {
  console.error("Missing or truncated GLB JSON chunk.");
  process.exit(2);
}

const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
const report = {
  file,
  glbVersion: version,
  bytes: totalBytes,
  meshes: (gltf.meshes || []).length,
  materials: (gltf.materials || []).length,
  textures: (gltf.textures || []).length,
  animations: (gltf.animations || []).length,
};
console.log(JSON.stringify(report, null, 2));

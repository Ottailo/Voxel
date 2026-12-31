"""Parametric 3D asset generator for Voxel Studio (CadQuery with trimesh fallback)."""

from pathlib import Path
import sys


def main() -> int:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("renders/hero_part.glb")
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        import cadquery as cq

        part = cq.Workplane("XY").circle(20.0).extrude(5.0).edges().fillet(0.6)
        stl_path = out.with_suffix(".stl")
        cq.exporters.export(part, str(stl_path))
        print(f"Exported CadQuery STL -> {stl_path}")
        return 0
    except ImportError:
        pass

    try:
        import trimesh

        cyl = trimesh.creation.cylinder(radius=20.0, height=5.0, sections=64)
        cyl.export(str(out))
        print(f"Exported trimesh GLB -> {out} (watertight={cyl.is_watertight}, faces={len(cyl.faces)})")
        return 0
    except ImportError:
        print("Install trimesh or cadquery via: node setup/install.mjs cad", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

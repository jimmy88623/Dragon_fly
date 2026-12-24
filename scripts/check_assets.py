"""檢查 src/assets/models/ 底下的 .glb 是否符合 CLAUDE.md 的規範。

規範：
- 面數上限：高模 90,000 tris、低模（*_lo）25,000 tris
- 檔名為小寫加底線
- 貼圖 ≤ 1024px

用法：.venv/bin/python scripts/check_assets.py   （或 npm run check:assets）
"""

import re
import sys
from pathlib import Path

MAX_TRIS = 90000
MAX_TRIS_LO = 25000
MAX_TEXTURE = 1024
MODELS_DIR = Path(__file__).resolve().parent.parent / "src" / "assets" / "models"
NAME_RE = re.compile(r"^[a-z0-9_]+\.glb$")


def check(path: Path) -> list[str]:
    import trimesh

    problems = []
    if not NAME_RE.match(path.name):
        problems.append("檔名需為小寫英數加底線")

    scene = trimesh.load(path, force="scene")
    tris = sum(len(g.faces) for g in scene.geometry.values() if hasattr(g, "faces"))
    limit = MAX_TRIS_LO if path.stem.endswith("_lo") else MAX_TRIS
    if tris >= limit:
        problems.append(f"面數 {tris} 超過上限 {limit}")

    for geom in scene.geometry.values():
        material = getattr(getattr(geom, "visual", None), "material", None)
        for attr in ("baseColorTexture", "image"):
            img = getattr(material, attr, None)
            if img is not None and hasattr(img, "size") and max(img.size) > MAX_TEXTURE:
                problems.append(f"貼圖 {img.size} 超過 {MAX_TEXTURE}px")

    print(f"  {path.name}: {tris} tris")
    return problems


def main() -> int:
    files = sorted(MODELS_DIR.glob("*.glb"))
    if not files:
        print("src/assets/models/ 目前沒有 .glb（遊戲會使用佔位幾何體）")
        return 0

    failed = False
    for f in files:
        for p in check(f):
            failed = True
            print(f"  ✗ {f.name}: {p}")
    print("全部通過 ✓" if not failed else "有模型不符合規範")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

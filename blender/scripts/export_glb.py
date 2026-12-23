"""在 Blender 內把目前場景（或選取物件）匯出成遊戲用的 .glb。

用法（Blender MCP 的 execute_blender_code，或 Blender 的文字編輯器）：
    exec(open("blender/scripts/export_glb.py").read())
    export_glb("dragon_baby")              # 匯出整個場景
    export_glb("fruit", selected_only=True)

命令列（無介面）：
    blender my_model.blend --background --python blender/scripts/export_glb.py -- dragon_baby
"""

import sys
from pathlib import Path

import bpy

PROJECT_ROOT = Path(__file__).resolve().parents[2] if "__file__" in globals() else Path.cwd()
MODELS_DIR = PROJECT_ROOT / "src" / "assets" / "models"


def export_glb(name: str, selected_only: bool = False) -> Path:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    out = MODELS_DIR / f"{name}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out),
        export_format="GLB",
        use_selection=selected_only,
        export_apply=True,  # 套用修改器
        export_yup=True,  # +Y up，符合 Three.js
        export_animations=True,
        export_skins=True,
        export_image_format="AUTO",
    )
    print(f"已匯出 {out}")
    return out


if __name__ == "__main__" and "--" in sys.argv:
    args = sys.argv[sys.argv.index("--") + 1 :]
    if args:
        export_glb(args[0])

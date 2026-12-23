# 專案：原創馴龍小遊戲（Dragon Rider）

## 遊戲概念
玩家是一位年輕馴龍師，透過餵食、互動建立信任，馴服一隻原創幼龍，
之後騎乘牠在浮空島之間飛行、收集物品。
所有角色與龍的造型必須是原創設計，不得模仿任何既有電影或動畫角色（例如 DreamWorks《馴龍高手》的角色）。

## 技術規格
- 3D 建模：Blender（透過 blender MCP 操作，設定在 .mcp.json），風格為 low-poly、卡通配色
- 遊戲引擎：Three.js + Vite，在瀏覽器執行（`npm run dev`）
- 模型格式：glTF Binary（.glb），存放於 `src/assets/models/`
- 單一模型面數 < 5,000 tris，貼圖 ≤ 1024px
- Python 工具（資產檢查）在 `.venv` 內執行：`.venv/bin/python scripts/check_assets.py`

## 協作規則
- 企劃以 `docs/game-design.md` 為準，有變更先更新文件再實作
- 模型命名：小寫加底線，例如 `dragon_baby.glb`；動畫命名：`idle`、`walk`、`fly`、`eat`
- blender-artist 匯出模型後，在 `docs/assets.md` 登記檔名、面數、尺寸比例、動畫清單
- 每使用一個外部素材，都要在 `docs/credits.md` 記錄來源網址、作者與授權；只使用 CC0 或 CC-BY，不使用 Editorial 授權素材
- 每完成一個里程碑，執行 `npm run build` 與 `npm run check:assets` 確認無錯誤

## 開發里程碑
1. 灰盒原型：方塊代替模型，完成移動與鏡頭（已完成基本版）
2. 馴龍系統：信任值、餵食互動（已完成基本版）
3. 飛行系統：騎乘、飛行操控
4. 替換正式模型與動畫、加入 UI 與音效

## 程式結構
- `src/main.js`：進入點，建立遊戲迴圈
- `src/game/world.js`：場景、光源、浮空島
- `src/game/player.js`：玩家移動與鏡頭跟隨
- `src/game/dragon.js`：幼龍行為與信任值
- `src/game/items.js`：可收集的食物
- `src/game/ui.js`：HUD
- `src/game/models.js`：載入 .glb，找不到時退回幾何體佔位

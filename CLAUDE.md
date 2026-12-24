# 專案：原創馴龍小遊戲（Dragon Rider）

## 遊戲概念
玩家是守風人學徒「凜」，以星莓與風笛取得原創幼龍 Ember 的信任，馴服後騎乘牠翱翔群島，
擊退「蝕影」、重燃五座烽火、打敗噬光長蛇，並收集六種原創龍（各有一般版與異色版）。
所有角色與龍的造型必須是原創設計，不得模仿任何既有電影或動畫角色（例如 DreamWorks《馴龍高手》的角色）。

## 技術規格
- 遊戲引擎：Three.js + Vite，在瀏覽器執行（`npm run dev`），無其他執行期依賴
- 模型、貼圖、音效目前全部由程式生成，不需要任何素材檔
- 3D 建模（選用）：Blender 透過 blender MCP 操作，設定在 .mcp.json；匯出 .glb 至 `src/assets/models/`
  （目前程式未載入 .glb，要使用時需先在 `src/actors/` 接上 GLTFLoader）
- 畫質分級在 `src/core/shared.js` 的 `pickQuality()`；網址加 `?q=low|medium|high` 可強制指定
- 測試：網址加 `?test` 會停用自動迴圈，並在 `window.__g` 提供 `step(dt)`、`render()`、`game`

## 協作規則
- 企劃以 `docs/game-design.md` 為準，有變更先更新文件再實作
- 模型命名：小寫加底線，例如 `dragon_baby.glb`；動畫命名：`idle`、`walk`、`fly`、`eat`
- blender-artist 匯出模型後，在 `docs/assets.md` 登記檔名、面數、尺寸比例、動畫清單
- 每使用一個外部素材，都要在 `docs/credits.md` 記錄來源網址、作者與授權；只使用 CC0 或 CC-BY，不使用 Editorial 授權素材
- 每完成一個里程碑，執行 `npm run build` 與 `npm run check:assets` 確認無錯誤

## 開發里程碑
1. 灰盒原型、2. 馴龍系統、3. 飛行系統、4. 正式造型、光影、UI 與音效：皆已完成
5. 龍鑑與異色、空戰與頭目、地圖細節：已完成
6. 之後可做：風環競速計時、更多龍種與敵人、Blender 精修模型

## 程式結構
- `src/main.js`：進入點、選單、遊戲迴圈、自動降畫質
- `src/core/`：噪聲、共用 shader uniform 與大氣霧、建築積木
- `src/world/`：天空、地形、海洋、植被、建築與地標、地圖細節（details.js）、生態
- `src/actors/`：骨架蒙皮建模工具、龍、龍種資料（species.js）、騎士、蝕影敵人（umbra.js）
- `src/game/`：玩法與鏡頭（game.js）、戰鬥（combat.js）、絕招（specials.js）、野生龍（herd.js）、龍鑑（codex.js）、輸入、特效、後製、音效、HUD
- 新增龍種：在 species.js 加一筆資料（配色 pal/rare、體型 shape、構造 feat、數值 stat），再到 herd.js 設定棲息點

# 專案：原創馴龍小遊戲（Dragon Rider）

## 遊戲概念
玩家是守風人學徒「凜」，以星莓取得原創幼龍 Ember 的信任，躍上龍背、在牠掙扎時穩住重心完成馴服，騎乘牠翱翔群島，
擊退「蝕影」、重燃五座烽火、打敗噬光長蛇，並收集十二種原創龍（各有一般版與異色版）。
所有角色與龍的造型必須是原創設計，不得模仿任何既有電影或動畫角色（例如 DreamWorks《馴龍高手》、Pocketpair《Palworld》的角色）。

## 技術規格
- 遊戲引擎：Three.js + Vite，在瀏覽器執行（`npm run dev`），無其他執行期依賴
- 美術方向：偏寫實的奇幻自然；色彩克制、以材質與光影表現細節
- 模型由 `tools/sculpt/` 以體積融合雕塑，烘焙成含骨架的 .glb（`npm run bake:models`）；另有 `_lo` 低模
- 材質貼圖由 `tools/bake_textures.py` 合成（`npm run bake:textures`，需 numpy、scipy、pillow）
- .glb 可用 Blender 開啟精修；保留骨頭名稱與 COLOR_0、_MASK 頂點遮罩即可直接換回遊戲
- 材質參數若以字串寫進 onBeforeCompile，必須設定 customProgramCacheKey，否則會共用到錯的 shader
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
6. 擬真化：雕塑模型、材質貼圖、環境遮蔽、十二龍種：已完成；龍造型重塑、躍背馴服、全面碰撞：已完成
7. 之後可做：風環競速計時、更多龍種與敵人、Blender 精修模型

## 程式結構
- `src/main.js`：進入點、選單、遊戲迴圈、自動降畫質
- `src/core/`：噪聲、共用 shader uniform 與大氣霧、建築積木
- `src/world/`：天空、地形、海洋、植被、建築與地標、地圖細節（details.js）、生態
- `tools/`：雕塑與貼圖烘焙（離線執行，不進遊戲）
- `src/actors/`：骨架（rig.js）、龍、龍種資料（species.js）、皮膚與羽毛材質（materials.js）、人物（rider.js）、蝕影敵人（umbra.js）
- `src/game/`：玩法與鏡頭（game.js）、戰鬥（combat.js）、絕招（specials.js）、野生龍（herd.js）、龍鑑（codex.js）、輸入、特效、後製、音效、HUD
- 新增龍種：在 species.js 加一筆資料（配色 pal/rare、體型 shape、雕塑 sculpt、構造 feat、數值 stat），執行 `npm run bake:models <id>`；棲地會自動挑選

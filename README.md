# 🐉 Dragon Rider：群島之心

在瀏覽器裡馴服幼龍，騎上牠的背飛越六座島嶼，擊退蝕影、挑戰噬光長蛇，
並收集十二種原創龍與牠們的異色版本。
以 **Three.js + Vite** 製作，模型、材質、光影與音樂全部由本專案的工具生成。

## 快速開始

### 方法一：Dev Container（推薦，環境完全一致）
1. 安裝 [Docker](https://www.docker.com/) 與 VS Code 的 **Dev Containers** 擴充功能
2. 用 VS Code 開啟本專案 → 選「Reopen in Container」
3. 容器會自動執行 `scripts/setup.sh`，完成後執行 `npm run dev`

### 方法二：本機安裝
需要 Node.js 20 以上。

```bash
# macOS / Linux
bash scripts/setup.sh

# Windows（PowerShell）
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
```

腳本會安裝 [uv](https://docs.astral.sh/uv/)、建立 Python 虛擬環境 `.venv`、安裝 npm 套件。之後：

```bash
npm run dev            # 啟動遊戲 → http://localhost:5173
npm run build          # 建置到 dist/
npm run check:assets   # 檢查模型面數、命名、貼圖尺寸
```

> `.venv/` 與 `node_modules/` 不會上傳到 GitHub，clone 下來後執行安裝腳本即可重建。

## 連接 Blender（給 Claude Code 使用）

1. 安裝 Blender 4.x
2. 安裝 Blender MCP 外掛：下載 [blender-mcp 的 addon.py](https://github.com/ahujasid/blender-mcp)，在 Blender「Edit → Preferences → Add-ons → Install」安裝並啟用
3. 在 Blender 側邊欄（N）找到 BlenderMCP 分頁，按「Connect to Claude」
4. 在本專案資料夾執行 `claude`，輸入 `/mcp` 確認 `blender` 已連線（設定已寫在 `.mcp.json`）

注意事項：
- Blender 必須先開著，否則所有 Blender 工具呼叫都會失敗
- 在 Dev Container 內使用時，Blender 跑在你的主機上，容器會透過 `host.docker.internal` 連線
- Windows 若找不到 `uvx`，把 `.mcp.json` 的 `command` 改成 `"cmd"`、`args` 改成 `["/c", "uvx", "blender-mcp"]`
- `.mcp.json` 已設定 `DISABLE_TELEMETRY=true`，關閉外掛的使用資料收集

## Agent 團隊

設定檔在 `.claude/agents/`，專案總規則在 `CLAUDE.md`：

| Agent | 職責 |
|---|---|
| `game-designer` | 維護 `docs/game-design.md`、控制範圍、每個里程碑後試玩回報 |
| `blender-artist` | 透過 Blender MCP 建模、綁骨架、做動畫、匯出 `.glb` |
| `game-developer` | 用 Three.js 實作玩法、鏡頭、UI，載入模型 |

開始開發時，在 Claude Code 輸入：

```
請依照 CLAUDE.md 繼續開發這個遊戲：
1. 先讓 game-designer 檢視 docs/game-design.md 並規劃風環競速
2. 確認後由 game-developer 實作
3. 每個里程碑結束由 game-designer 試玩檢查，彙整問題後再進入下一階段
```

## 專案結構

```
├── CLAUDE.md                 專案總規則（所有 agent 都會讀）
├── .claude/agents/           三個 agent 的設定
├── .mcp.json                 Blender MCP 設定
├── .devcontainer/            Dev Container 開發環境
├── docs/
│   ├── game-design.md        遊戲企劃
│   ├── assets.md             模型清單
│   └── credits.md            外部素材來源與授權
├── blender/scripts/          Blender 建模／匯出腳本
├── scripts/                  安裝腳本、資產檢查
└── src/
    ├── core/                 噪聲、共用 shader、積木工具
    ├── world/                天空、地形、海洋、植被、地標、生態
    ├── actors/               龍與騎士
    └── game/                 玩法、輸入、特效、音效、HUD
```

## 操作

| 電腦 | 手機 | 動作 |
|---|---|---|
| W A S D／方向鍵 | 左下搖桿 | 移動；飛行時升降與轉向 |
| Shift | 搖桿推到底／「加速」 | 奔跑；飛行加速 |
| 空白鍵 | 跳躍／躍升 | 跳躍；飛行時拍翼上升 |
| E | 右下主按鈕 | 互動、騎乘、降落、呼喚 |
| F（按住連發）或點擊滑鼠 | 龍焰 | 攻擊、點燃烽火 |
| R | 絕招 | 蓄滿後施放，每種龍不同 |
| Q | 翻滾 | 閃避，期間無敵 |
| B 或 Tab | 龍鑑 | 查看收集、切換夥伴 |
| 拖曳滑鼠 | 拖曳畫面 | 環顧四周 |
| H 或 Esc | ☰ | 選單 |

**馴服**：慢慢走近龍，按 E 躍上龍背；用 A／D（手機搖桿）往反方向壓住重心，出現「抓緊！」時按空白鍵（手機點「抓緊」）。

畫面太慢時，在網址後面加 `?q=low`。

## 用手機玩

**同一個 Wi-Fi 測試**：電腦執行 `npm run dev`，用手機打開終端機顯示的 `Network: http://192.168.x.x:5173`。Windows 跳出防火牆提示時請按「允許」。

**發布到網路（GitHub Pages）**：
1. 到 GitHub repo 的 **Settings → Pages**，Source 選 **GitHub Actions**
2. 之後每次 `git push` 到 main，就會自動建置並發布（可在 **Actions** 分頁看進度）
3. 網址為 `https://<你的帳號>.github.io/<repo 名稱>/`

> 免費帳號只有 **Public** repo 能使用 GitHub Pages；Private repo 需要付費方案。

## 素材授權

所有角色為原創設計。使用外部素材時請登記在 `docs/credits.md`，只使用 CC0 或 CC-BY 授權。

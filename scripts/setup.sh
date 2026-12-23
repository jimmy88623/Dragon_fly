#!/usr/bin/env bash
# 一鍵建立開發環境（macOS / Linux / Dev Container）
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> 檢查 Node.js"
if ! command -v node >/dev/null; then
  echo "請先安裝 Node.js 20 以上版本：https://nodejs.org" >&2
  exit 1
fi
node -v

echo "==> 安裝 uv（若尚未安裝）"
if ! command -v uv >/dev/null; then
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi
uv --version

echo "==> 建立 Python 虛擬環境 .venv"
uv venv .venv --python 3.12
uv pip install --python .venv -r requirements.txt

echo "==> 安裝 JavaScript 套件"
npm install

echo "==> 預先下載 Blender MCP 伺服器"
uvx blender-mcp --help >/dev/null 2>&1 || true

cat <<'EOF'

完成！接下來：
  1. npm run dev                  啟動遊戲（http://localhost:5173）
  2. 開啟 Blender，安裝並啟用 Blender MCP 外掛（見 README）
  3. 在專案資料夾執行 claude，輸入 /mcp 確認 blender 已連線
EOF

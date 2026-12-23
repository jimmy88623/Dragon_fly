# 一鍵建立開發環境（Windows PowerShell）
# 用法：powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

Write-Host "==> 檢查 Node.js"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "請先安裝 Node.js 20 以上版本：https://nodejs.org"
}
node -v

Write-Host "==> 安裝 uv（若尚未安裝）"
if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
  powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
  $env:Path = "$env:USERPROFILE\.local\bin;$env:Path"
}
uv --version

Write-Host "==> 建立 Python 虛擬環境 .venv"
uv venv .venv --python 3.12
uv pip install --python .venv -r requirements.txt

Write-Host "==> 安裝 JavaScript 套件"
npm install

Write-Host ""
Write-Host "完成！接下來："
Write-Host "  1. npm run dev                  啟動遊戲（http://localhost:5173）"
Write-Host "  2. 開啟 Blender，安裝並啟用 Blender MCP 外掛（見 README）"
Write-Host "  3. 在專案資料夾執行 claude，輸入 /mcp 確認 blender 已連線"
Write-Host ""
Write-Host "注意：Windows 上若 Claude Code 找不到 uvx，請把 .mcp.json 的 command 改成 cmd，args 改成 [\"/c\", \"uvx\", \"blender-mcp\"]"

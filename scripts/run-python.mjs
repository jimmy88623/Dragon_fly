// 用專案的 .venv 執行 Python 腳本（跨平台）：node scripts/run-python.mjs <script.py>
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const venvPython = process.platform === 'win32'
  ? join('.venv', 'Scripts', 'python.exe')
  : join('.venv', 'bin', 'python');

if (!existsSync(venvPython)) {
  console.error('找不到 .venv，請先執行 scripts/setup.sh（Windows: scripts\\setup.ps1）');
  process.exit(1);
}

const result = spawnSync(venvPython, process.argv.slice(2), { stdio: 'inherit' });
process.exit(result.status ?? 1);

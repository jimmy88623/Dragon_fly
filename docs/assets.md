# 資產清單

> 全部由本專案程式產生，沒有外部素材。

| 檔案 | 產生方式 | 面數（高／低） | 說明 |
|---|---|---|---|
| `dragon_<龍種>.glb`、`_lo.glb` ×12 | `tools/sculpt/dragons.mjs` | 約 6–8.5 萬／1.7–2.3 萬 | 體長約 7–14 m，骨架見 `src/actors/rig.js` |
| `human.glb`、`human_lo.glb` | `tools/sculpt/human.mjs` | 約 6.3 萬／2.1 萬 | 身高約 1.75 m |
| `src/assets/tex/*.webp` ×18 | `tools/bake_textures.py` | – | 512 px 無縫；`_n` 為法線、粗糙度、遮蔽 |

動畫由程式即時計算（`dragon.js`、`rider.js` 的 `update()`），.glb 內不含動畫片段。

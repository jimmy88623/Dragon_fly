"""產生遊戲用的無縫材質貼圖（全部程式合成，無外部素材）。
用法：python3 tools/bake_textures.py   → src/assets/tex/*.webp
每組：<name>.webp = 反照率 RGB + 高度 A；<name>_n.webp = 法線 XY + 粗糙度 + 遮蔽
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

N = 512
OUT = Path(__file__).resolve().parent.parent / "src" / "assets" / "tex"
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)
yy, xx = np.mgrid[0:N, 0:N] / N


def norm(a): return (a - a.min()) / (np.ptp(a) + 1e-9)


def spec(beta, lo=1, hi=N, aniso=(1, 1)):
    """頻譜合成噪聲：天然無縫"""
    f = np.fft.fftfreq(N, 1 / N)
    k = np.hypot(f[None] * aniso[0], f[:, None] * aniso[1])
    k[0, 0] = 1
    a = np.where((k >= lo) & (k <= hi), k ** -beta, 0)
    n = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * a))
    n = (n - n.mean()) / n.std()
    return np.clip(n * 0.18 + 0.5, 0, 1)


def worley(n, pts=None, k=3, warp=0.0):
    p = rng.random((n, 2)) if pts is None else pts
    t = np.concatenate([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
    q = np.stack([xx, yy], -1).reshape(-1, 2)
    if warp:
        q = q + np.stack([spec(1.6, 2) - 0.5, spec(1.6, 2) - 0.5], -1).reshape(-1, 2) * warp
    d, i = cKDTree(t).query(q, k=k)
    return d.reshape(N, N, k) * np.sqrt(n), (i[:, 0] % len(p)).reshape(N, N)


def mix(a, b, t): return a + (b - a) * t[..., None]
def rgb(h): return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def save(name, col, h, rough, strength):
    h = norm(h)
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    l = np.sqrt(gx**2 + gy**2 + 1)
    ao = np.clip(1 - (gaussian_filter(h, 7, mode="wrap") - h) * 2.6, 0, 1)
    nm = np.stack([-gx / l * 0.5 + 0.5, -gy / l * 0.5 + 0.5, np.clip(rough, 0, 1), ao], -1)
    a = np.concatenate([np.clip(col, 0, 1), np.maximum(h, 0.02)[..., None]], -1)
    for n, d in ((name, a), (name + "_n", nm)):
        Image.fromarray((np.clip(d, 0, 1) * 255).astype(np.uint8), "RGBA").save(OUT / f"{n}.webp", quality=86, alpha_quality=88, method=6, exact=True)


# ── 岩石：層理 + 裂隙 + 顆粒 ──
d, i = worley(46, warp=0.10)
crack = ss(0.0, 0.10, d[..., 1] - d[..., 0])
d2, _ = worley(420, warp=0.03)
face = rng.random(46)[i]
h = 0.42 * spec(1.7, 1) + 0.30 * face * crack + 0.12 * ss(0, 0.16, d2[..., 1] - d2[..., 0]) + 0.18 * spec(0.9, 12) + 0.2 * crack
c = mix(rgb(0x6E685F), rgb(0x9C948A), spec(1.4, 2)); c = mix(c, rgb(0x57504A), (1 - crack) * 0.8); c = mix(c, rgb(0x8A7C66), ss(0.55, 0.8, spec(1.8, 2)) * 0.5); c *= (0.78 + 0.44 * spec(0.6, 30))[..., None]
save("rock", c, h, 0.78 + 0.15 * spec(1, 8), 7)

# ── 草地底層：細碎草葉、枯草與泥土 ──
h = np.zeros((N, N)); col = mix(rgb(0x3C3322), rgb(0x54472F), spec(1.2, 3)); lay = 0.28 * spec(1.5, 3); h += lay
greens = [0x4E5F2A, 0x5F7033, 0x708040, 0x46562A, 0x8A8450, 0x6A6236]
for s in range(5200):
    x0, y0 = rng.random(2) * N; a = rng.random() * 6.283; L = 9 + rng.random() * 20; b = (rng.random() - 0.5) * 0.09; n = int(L * 1.6); t = np.linspace(0, 1, n)
    ang = a + b * t * L; px = x0 + np.cumsum(np.cos(ang)) * 0.62; py = y0 + np.cumsum(np.sin(ang)) * 0.62; g = rgb(greens[rng.integers(6)]) * (0.62 + 0.6 * rng.random()); z = 0.25 + 0.6 * s / 5200
    for o in (-1, 0, 1):
        ix = np.round(px - np.sin(a) * o * 0.8).astype(int) % N; iy = np.round(py + np.cos(a) * o * 0.8).astype(int) % N
        keep = np.abs(o) < 1.4 * (1 - t) + 0.4; ix, iy = ix[keep], iy[keep]; col[iy, ix] = g * (0.72 + 0.5 * t[keep])[:, None] * (1 if o == 0 else 0.84); h[iy, ix] = z * (0.7 + 0.3 * t[keep]) - abs(o) * 0.05
save("grass", col, gaussian_filter(h, 0.6, mode="wrap"), np.full((N, N), 0.86), 3.2)

# ── 泥土小徑：土粒、碎石、枯葉 ──
d, i = worley(230, warp=0.012); sz = rng.random(230)[i]; peb = ss(0.34, 0.22, d[..., 0]) * (sz > 0.62); d2, i2 = worley(1500); grit = ss(0.4, 0.1, d2[..., 0]) * (rng.random(1500)[i2] > 0.55)
h = 0.4 * spec(1.5, 2) + 0.5 * peb * np.sqrt(np.clip(1 - (d[..., 0] / 0.34) ** 2, 0, 1)) + 0.16 * grit + 0.12 * spec(0.6, 40)
c = mix(rgb(0x4A3A28), rgb(0x7A6246), spec(1.3, 2)); c = mix(c, mix(rgb(0x6E675C), rgb(0xA09684), sz), peb * 0.92); c *= (0.82 + 0.36 * spec(0.5, 40))[..., None]
save("soil", c, h, 0.9 - 0.12 * peb, 5)

# ── 沙灘：風紋 + 顆粒 ──
r = 0.5 + 0.5 * np.sin((yy * 9 + (spec(2.0, 1, 12) - 0.5) * 1.5) * 2 * np.pi); h = 0.55 * r**1.4 + 0.2 * spec(1.6, 2) + 0.2 * spec(0.2, 60)
c = mix(rgb(0xA98F68), rgb(0xD2BC92), 0.6 * r + 0.4 * spec(1.2, 3)) * (0.86 + 0.28 * spec(0.1, 80))[..., None]
save("sand", c, h, np.full((N, N), 0.88), 2.4)

# ── 積雪 ──
h = 0.8 * spec(2.0, 1) + 0.12 * spec(0.7, 25); save("snow", mix(rgb(0xC4CEDA), rgb(0xF2F4F6), norm(h)), h, 0.55 + 0.3 * spec(0.4, 40), 3)

# ── 樹皮 ──
v = spec(1.35, 2, N, (1.0, 0.16)); d, _ = worley(70, warp=0.05); pts = rng.random((150, 2)); w, _ = worley(150, pts * [1, 1], warp=0.02)
rid = ss(0.42, 0.62, norm(v)); h = 0.75 * rid + 0.25 * spec(0.9, 14, N, (1, 0.4)); c = mix(rgb(0x2E241C), rgb(0x7B6550), 0.75 * rid + 0.25 * spec(1, 10)); c = mix(c, rgb(0x5C6640), ss(0.6, 0.85, spec(1.8, 2)) * 0.45)
save("bark", c, h, np.full((N, N), 0.93), 7)

# ── 龍鱗：交錯鱗片，中脊隆起 ──
R, C = 16, 12; H = np.zeros((N, N)); T = np.zeros((N, N))
for r_ in range(R * 2, -3, -1):
    for c_ in range(-1, C + 1):
        jx, jy = np.sin(r_ * 12.9 + (c_ % C) * 78.2) * 0.08, np.sin((r_ % R) * 39.3 + (c_ % C) * 11.1) * 0.06; cx = (c_ + (r_ % 2) * 0.5 + 0.5 + jx) / C; cy = (r_ * 0.5 * 2 / R * 0.5 * 2 + jy / R) * 0.5 * 2 / 2 * 1.0
        cy = (r_ + jy) / R; dx = (xx - cx) * C; dy = (yy - cy) * R / 1.55; e = np.abs(dx / 0.56) ** 2.2 + np.abs(np.where(dy > 0, dy / 0.78, dy / 0.75)) ** 2.0; m = e < 1
        hh = 0.32 + 0.55 * (1 - e) ** 0.42 * (0.62 + 0.38 * ss(-0.6, 0.7, dy)) + 0.16 * np.exp(-((dx / 0.09) ** 2)) * (1 - np.clip(e, 0, 1)); m2 = m & True; H = np.where(m2, np.nan_to_num(hh), H); T = np.where(m2, (np.sin(r_ * 7.7 + (c_ % C) * 3.3) + 1) / 2, T)
H = H + 0.05 * spec(0.7, 25, N, (1, 0.5)); save("scales", np.repeat((0.62 + 0.3 * T + 0.16 * (norm(H) - 0.5))[..., None], 3, 2), H, 0.62 - 0.3 * norm(H), 5.5)

# ── 皮革紋：細格皺褶 ──
d, i = worley(620, warp=0.02); e = d[..., 1] - d[..., 0]; d2, _ = worley(2600); h = 0.55 * ss(0, 0.32, e) + 0.2 * ss(0, 0.3, d2[..., 1] - d2[..., 0]) + 0.3 * spec(1.5, 3)
save("hide", np.repeat((0.66 + 0.34 * norm(h))[..., None], 3, 2), h, 0.72 - 0.2 * norm(h), 3.6)

# ── 布料：斜紋織法 ──
u, w_ = xx * 72, yy * 72; tw = 0.5 + 0.5 * np.sin((u + w_) * 2 * np.pi); th = 0.5 + 0.5 * np.sin(u * 2 * np.pi * 1.0) * np.sin(w_ * 2 * np.pi); h = 0.6 * tw + 0.25 * th + 0.35 * spec(1.6, 2)
save("cloth", np.repeat((0.74 + 0.16 * tw + 0.2 * (spec(1.4, 3) - 0.5))[..., None], 3, 2), h, np.full((N, N), 0.9), 1.6)
for f in sorted(OUT.glob("*.webp")): print(f.name, f.stat().st_size // 1024, "KB")

"""把一张测试票图转成 Y4M 循环视频，喂给 Chromium 的虚拟摄像头做真实取景/快门回归。"""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent
src = Image.open(ROOT / "ticket-2026150-win.png").convert("RGB")
canvas = Image.new("RGB", (720, 960), (238, 232, 220))
# 票面缩到相机画面中间，四周留出桌面背景，模拟举着手机拍桌面上彩票的取景。
scale = min(610 / src.width, 790 / src.height)
src_resized = src.resize((round(src.width * scale), round(src.height * scale)), Image.Resampling.LANCZOS)
x = (canvas.width - src_resized.width) // 2
y = (canvas.height - src_resized.height) // 2 + 6
canvas.paste(src_resized, (x, y))

arr = np.asarray(canvas, dtype=np.float32)
r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
yy = 0.299 * r + 0.587 * g + 0.114 * b
u = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
v = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b


def downsample(plane):
    return plane.reshape(plane.shape[0] // 2, 2, plane.shape[1] // 2, 2).mean(axis=(1, 3))


y_plane = np.clip(yy, 16, 235).astype(np.uint8).tobytes()
u_plane = np.clip(downsample(u), 16, 240).astype(np.uint8).tobytes()
v_plane = np.clip(downsample(v), 16, 240).astype(np.uint8).tobytes()
frame = y_plane + u_plane + v_plane

out = ROOT / "fake-camera-ticket.y4m"
with out.open("wb") as handle:
    handle.write(b"YUV4MPEG2 W720 H960 F30:1 Ip A1:1 C420jpeg\n")
    # 十帧循环：Chromium 虚拟摄像头在文件结束后会重新读取，体积也保持在 10 MB 左右。
    for _ in range(10):
        handle.write(b"FRAME\n")
        handle.write(frame)
print(f"写入 {out} ({out.stat().st_size / 1024 / 1024:.1f} MB)")

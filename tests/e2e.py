"""ทดสอบเว็บจริงทั้งเส้นทาง: วิดีโอนิ้วจำลอง -> กล้องปลอมของ Chrome -> กดปุ่ม -> อ่านผลบนจอ"""
import asyncio, sys, tempfile
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT

SHOTS = ROOT / "tests/shots"; SHOTS.mkdir(exist_ok=True)
W, H, FPS = 160, 120, 30


def y4m(path, bpm, sec=40, lead=2.0, depth=2.0, lift=None):
    """bpm=None = ถ่ายห้องเฉย ๆ ไม่มีนิ้ว; lift=(a,b) = ยกนิ้วช่วงนั้น"""
    rng = np.random.default_rng(7)
    gy, gx = np.mgrid[0:H, 0:W]
    glow = 1 - .18 * np.hypot((gx - 60) / W, (gy - 40) / H)
    room = rng.integers(30, 220, (6, 8, 3)).repeat(20, 0).repeat(20, 1).astype(float)
    with open(path, "wb") as f:
        f.write(f"YUV4MPEG2 W{W} H{H} F{FPS}:1 Ip A1:1 C420jpeg\n".encode())
        for i in range(int(sec * FPS)):
            s = i / FPS
            if bpm is None or s < lead or (lift and lift[0] <= s < lift[1]):
                rgb = np.roll(room, i % 40, 1)
            else:
                p = (s * bpm / 60) % 1
                y = depth * (np.exp(-(((p - .15) / .09) ** 2)) + .35 * np.exp(-(((p - .45) / .12) ** 2))) + 1.5 * np.sin(1.4 * s)
                rgb = np.stack([(205 - y) * glow, (42 - .4 * y) * glow, (30 - .2 * y) * glow], -1)
            rgb = np.clip(rgb + rng.normal(0, 3, (H, W, 3)), 0, 255)
            R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
            Y = 16 + .257 * R + .504 * G + .098 * B
            U = 128 - .148 * R - .291 * G + .439 * B
            V = 128 + .439 * R - .368 * G - .071 * B
            sub = lambda c: c.reshape(H // 2, 2, W // 2, 2).mean((1, 3))
            f.write(b"FRAME\n" + b"".join(np.round(c).astype(np.uint8).tobytes() for c in (Y, sub(U), sub(V))))


async def case(name, port, tmp, bpm, **kw):
    p = Path(tmp) / f"{name}.y4m"
    await asyncio.to_thread(y4m, p, bpm, **kw)
    cam = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={p}"]
    async with Browser(port, cam) as b:
        await b.size(390, 844)
        await b.open("index.html")
        await asyncio.sleep(.5)
        await b.js("document.getElementById('start').click()")
        if bpm is None:
            await asyncio.sleep(12)
            v = await b.js("document.body.dataset.view+' force='+!document.getElementById('force').hidden")
            await b.shot(SHOTS / f"{name}_place.png")
            await b.js("document.getElementById('force').click()")   # ฝืนวัดทั้งที่ไม่มีนิ้ว
            end = await b.until("['done','fail'].includes(document.body.dataset.view)&&document.body.dataset.view", 45)
            return name, bpm, f"{v} -> forced -> {end}", b.log
        await b.until("document.body.dataset.view==='run'", 15)
        await asyncio.sleep(9)
        live = await b.js("document.getElementById('liveBpm').textContent")
        await b.shot(SHOTS / f"{name}_run.png")
        end = await b.until("['done','fail'].includes(document.body.dataset.view)&&document.body.dataset.view", 60)
        await asyncio.sleep(.4)
        await b.shot(SHOTS / f"{name}_{end}.png", full=True)
        got = await b.js("document.getElementById('bpm').textContent+' '+document.getElementById('clear').textContent")
        return name, bpm, f"{end} live={live} result={got}", b.log


async def main():
    with tempfile.TemporaryDirectory(dir=r"D:\Temp") as tmp:
        jobs = [case("slow", 8911, tmp, 52), case("rest", 8921, tmp, 78), case("fast", 8931, tmp, 124),
                case("weak", 8941, tmp, 66, depth=.6), case("lift", 8951, tmp, 88, lift=(9, 11)), case("nofinger", 8961, tmp, None)]
        for r in await asyncio.gather(*jobs, return_exceptions=True):
            print(r if isinstance(r, tuple) else repr(r))

asyncio.run(main())

"""ชุดปรับสูตร (DEV): สัญญาณจำลอง + Welltory  ห้ามเรียกผลชุดนี้ว่าความแม่นสุดท้าย"""
import asyncio, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT, summary

rng = np.random.default_rng(1)


def synth(bpm, sec=20, noise=0.0, hrv=0.03, fps=30, depth=1.0):
    """คลื่นชีพจรจำลอง: ยอดหลัก + คลื่นสะท้อน, ชีพจรแกว่ง, หายใจ, เวลาเฟรมสั่น, ปัดเป็นจำนวนเต็มแบบกล้อง"""
    beats, t = [], -1.0
    while t < sec + 1:
        beats.append(t)
        t += 60 / bpm * (1 + hrv * np.sin(2 * np.pi * 0.25 * t) + hrv / 3 * rng.normal())
    beats = np.array(beats)
    ts = np.cumsum(np.maximum(5, rng.normal(1000 / fps, 4, int(sec * fps)))) / 1000
    y = np.zeros_like(ts)
    for b, n in zip(beats[:-1], beats[1:]):
        T = n - b
        y += np.exp(-(((ts - b - .15 * T) / (.09 * T)) ** 2)) + .35 * np.exp(-(((ts - b - .45 * T) / (.12 * T)) ** 2))
    y = depth * y + .8 * np.sin(2 * np.pi * .22 * ts) + .4 * ts / sec + noise * rng.normal(size=len(ts))
    q = lambda v: np.round(v * 60) / 60  # เฉลี่ยหลายพิกเซลแล้วยังเหลือขั้นหยาบ
    inside = beats[(beats >= 0) & (beats <= sec)]
    return {"t": (ts * 1000).tolist(), "r": q(210 - y).tolist(), "g": q(30 - .5 * y).tolist(), "b": q(20 - .3 * y).tolist()}, 60 / np.diff(inside).mean()


def junk(kind, sec=20, fps=30):
    n = sec * fps; t = np.arange(n) / fps
    if kind == "noise": x = rng.normal(size=(3, n))
    elif kind == "walk": x = np.cumsum(rng.normal(size=(3, n)), 1) * .3
    else:  # เปิดปิดนิ้วสุ่ม
        s = np.repeat(rng.normal(size=(3, sec * 2)), fps // 2, 1) * 20; x = s + rng.normal(size=(3, n))
    return {"t": (t * 1000).tolist(), "r": (120 + x[0]).tolist(), "g": (60 + x[1]).tolist(), "b": (50 + x[2]).tolist()}


def welltory(sec):
    out = []
    for d in sorted((ROOT / "data/welltory").glob("subject_*")):
        p = np.genfromtxt(d / "PPG.csv", delimiter=",", skip_header=1)
        rr = np.array((d / "RR.txt").read_text().split(), float)
        bt = np.concatenate([[0], np.cumsum(rr)])
        t = p[:, 0]; end = min(t[-1], bt[-1])
        for a in np.arange(0, end - sec * 1000 + 1, sec * 1000):
            m = (t >= a) & (t < a + sec * 1000)
            k = (bt[:-1] >= a) & (bt[1:] <= a + sec * 1000)
            out.append((d.name, {"t": t[m].tolist(), "r": p[m, 1].tolist(), "g": p[m, 2].tolist(), "b": p[m, 3].tolist()}, 60000 / rr[k].mean()))
    return out


async def main():
    async with Browser(8901) as b:
        await b.open("blank.html"); await b.js("0")
        await b.js((ROOT / "docs/ppg.js").read_text("utf-8") + ";0")
        for noise in (0, .3, .7, 1.2):
            S = [synth(x, noise=noise) for x in np.linspace(42, 190, 75)]
            R = await b.analyze([s[0] for s in S])
            print(f"synthetic noise={noise}:", summary([r["bpm"] - s[1] for r, s in zip(R, S) if r["ok"]], len(S)))
        for k in ("noise", "walk", "onoff"):
            R = await b.analyze([junk(k) for _ in range(150)])
            print(f"junk {k}: wrongly accepted {sum(r['ok'] for r in R)}/150")
        for sec in (10, 20, 60):
            W = welltory(sec)
            R = await b.analyze([w[1] for w in W])
            print(f"Welltory {sec}s:", summary([r["bpm"] - w[2] for r, w in zip(R, W) if r["ok"]], len(W)))
            for r, w in zip(R, W):
                if r["ok"] and abs(r["bpm"] - w[2]) > 5: print("   BIG", w[0], round(r["bpm"], 1), "ref", round(w[2], 1), r["channel"], round(r["score"], 2))
            if sec == 20:
                rej = [(w[0], r["reason"]) for r, w in zip(R, W) if not r["ok"]]
                print("   rejected:", rej, "channels", {c: sum(r.get("channel") == c for r in R) for c in "rgb"})

asyncio.run(main())

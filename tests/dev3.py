"""ชุดพัฒนารอบ 3: BUT PPG คนรหัสคู่ + MTHS เลขคู่ + Welltory + สัญญาณจำลอง + สัญญาณขยะ  (ไม่แตะโฟลเดอร์ holdout)
ใช้: py dev3.py [ไฟล์ .js ...]   ห้ามเรียกผลชุดนี้ว่าความแม่นสุดท้าย"""
import asyncio, json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
import final_test as F, dev_data as V


def mths(folder, sec=20, delay=8):
    """ช่วงละ 20 วินาทีไม่ทับกัน ค่าจริง = เฉลี่ยค่าจากเครื่องวัดปลายนิ้ว (1 ค่าต่อวินาที) ช่วงเดียวกัน เลื่อนช้า delay วินาที
    (ชุดพัฒนา: ค่าบนเครื่องวัดตามหลังชีพจรจริงราว 8-10 วินาที)"""
    out = []
    for f in sorted(folder.glob("signal_*.npy"), key=lambda f: int(f.stem[7:])):
        s, l = np.load(f, allow_pickle=False), np.load(f.with_name(f.name.replace("signal", "label")), allow_pickle=False)
        n = min(len(s) // 30, len(l))
        for a in range(0, n - sec - delay + 1, sec):
            h = l[a + delay:a + delay + sec, 0]
            if not (h > 30).all(): continue
            p = s[a * 30:(a + sec) * 30]
            out.append((f.stem[7:], {"t": (np.arange(len(p)) * 1000 / 30).tolist(), **{c: p[:, i].tolist() for i, c in enumerate("rgb")}}, float(h.mean())))
    return out


def load():
    ref = json.load(open(ROOT / "tests/ref_ecg.json"))
    ids = [i for i in ref if int(i[:3]) % 2 == 0 and ref[i]["ok"]]
    S = [V.synth(x, noise=n, dn=dn) for n in (0, .3, .7) for dn in (.35, .6) for x in np.linspace(42, 190, 40)]
    return {"BUT10s": [(i[:3], F.load(i), ref[i]["ann"]) for i in ids], "MTHS20s": mths(ROOT / "data/mths_dev"),
            "Welltory20s": V.welltory(20), "synth": [(str(k), *s) for k, s in enumerate(S)],
            "junk": [(k, V.junk(k), np.nan) for k in ("noise", "walk", "onoff") for _ in range(100)]}


def stat(R, X, ok=None):
    ok = np.array([r["ok"] for r in R]) if ok is None else ok
    t = np.array([x[2] for x in X]); p = np.array([x[0] for x in X])
    if not ok.any(): return f"shown   0/{len(X)}"
    e = np.array([abs(r["bpm"] - v) for r, v, k in zip(R, t, ok) if k]); w = np.array([np.mean(e[p[ok] == q] <= 5) for q in sorted(set(p[ok]))])
    return f"shown {ok.sum():4d}/{len(X)} ({100*ok.mean():3.0f}%) people {len(w):2d}/{len(set(p))} | <=5 {100*(e<=5).mean():5.1f}% (per person {100*w.mean():5.1f}) | MAE {e.mean():5.2f} | >10: {(e>10).sum():3d} | max {e.max():5.1f}"


async def run(js, X, port=8901):
    async with Browser(port) as b:
        await b.open("blank.html"); await b.js(Path(js).read_text("utf-8") + ";0")
        return {k: await b.analyze([x[1] for x in v]) for k, v in X.items()}


async def main():
    X = load(); files = sys.argv[1:] or [str(ROOT / "docs/ppg.js")]
    for js, R in zip(files, await asyncio.gather(*[run(f, X, 8901 + 10 * i) for i, f in enumerate(files)])):
        print("==", Path(js).name)
        for k in X:
            if k == "junk": print(f"{k:12s} wrongly shown {sum(r['ok'] for r in R[k])}/{len(X[k])}")
            else: print(f"{k:12s}", stat(R[k], X[k]))


if __name__ == "__main__": asyncio.run(main())

"""docs/ppg.js รวมสองสูตรไว้ในไฟล์เดียว ตรวจว่าให้ค่าเท่าฉบับที่ล็อกและสอบแล้วทุกคลิป (ppg_v2.js, ppg_v3.js)
แล้วสรุปผลแบบที่เว็บใช้จริง: สูตรไหนผ่านก่อนใช้ค่านั้น"""
import asyncio, hashlib, json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
import dev3, final_test3 as T


async def main():
    for v in ("v2", "v3"):
        assert hashlib.sha256((ROOT / f"tests/ppg_{v}.js").read_bytes()).hexdigest().upper() == (ROOT / f"tests/ppg_{v}.lock").read_text().strip(), v
    J = [x[1] for d in dev3.load().values() for x in d]
    for _, s, _ in [*T.mths(), *T.uw()]:
        for e in (20, 30, 40):
            q = s[(e - 20) * 30:e * 30]; J.append({"t": (np.arange(len(q)) * 1000 / 30).tolist(), **{c: q[:, i].tolist() for i, c in enumerate("rgb")}})
    async def go(port, f, extra=""): return await T.run((ROOT / f).read_text("utf-8") + extra, port, J)
    a, b, c, d = await asyncio.gather(go(8901, "tests/ppg_v2.js"), go(8911, "docs/ppg.js"), go(8921, "tests/ppg_v3.js"), go(8931, "docs/ppg.js", ";PPG.analyze=PPG.backup"))
    key = lambda r: (r["ok"], r["bpm"], r.get("score"))
    print("clips", len(J), "| main formula differs:", sum(key(x) != key(y) for x, y in zip(a, b)), "| backup differs:", sum(key(x) != key(y) for x, y in zip(c, d)))
    rec = json.loads(T.OUT.read_text())
    for r in rec: r["web"] = min((r["old"], r["new"]), key=lambda z: z["sec"] or 99)
    for n in ("MTHS", "UW", None):
        s = [r for r in rec if n in (None, r["set"]) and r["web"]["ref"]]; e = np.array([abs(r["web"]["bpm"] - r["web"]["ref"]) for r in s if r["web"]["bpm"]])
        print(f"web procedure on round-3 people {n or 'ALL':4s}: shown {len(e)}/{len(s)} | <=5 {(e<=5).sum()} = {100*(e<=5).mean():.1f}% | MAE {e.mean():.2f} | >10: {(e>10).sum()} | max {e.max():.0f}")

asyncio.run(main())

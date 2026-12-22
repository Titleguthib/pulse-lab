"""ดูว่าแถบคุณภาพและคำแนะนำสมเหตุผลไหมบน Welltory (ชุดพัฒนา) ไม่ใช่การวัดความแม่น"""
import asyncio, sys
from collections import Counter
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
from dev_data import welltory


async def main():
    W = welltory(6)
    async with Browser(8841) as b:
        await b.open("blank.html")
        for f in ("ppg.js", "quality.js"):
            await b.js((ROOT / "docs" / f).read_text("utf-8") + ";0")
        import json
        R = []
        for i in range(0, len(W), 100):
            R += await b.js(f"({json.dumps([w[1] for w in W[i:i+100]])}).map(d=>SIGNAL.check(d))")
    # Welltory ไม่มีภาพ จึงตรวจเรื่องแสงลอดไม่ได้
    print("windows", len(R), "levels", dict(Counter(r["level"] for r in R)))
    print("why when not clear", dict(Counter(str(r["why"]) for r in R if r["level"] < 3)))
    for lv in (1, 2, 3):
        s = [r for r in R if r["level"] == lv]
        if s:
            for k in ("move", "size"):
                print("level", lv, k, "p5/50/95", np.round(np.percentile([r[k] for r in s], [5, 50, 95]), 4))
    good = [r for r in R if r["level"] == 3]
    print("clear windows that would trip a hint limit: move", sum(r["move"] > .06 for r in good), "weak", sum(r["size"] < .0015 for r in good), "of", len(good))

asyncio.run(main())

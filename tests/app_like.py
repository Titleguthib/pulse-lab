"""จำลองขั้นตอนของแอปบน Welltory (ชุดพัฒนา): เริ่มวัด ครบ 20 วิ ลองทุก 1 วิ จนถึง 40 วิ"""
import asyncio, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT, summary
async def main():
    J, M = [], []
    for d in sorted((ROOT/"data/welltory").glob("subject_*")):
        p = np.genfromtxt(d/"PPG.csv", delimiter=",", skip_header=1); rr = np.array((d/"RR.txt").read_text().split(), float); bt = np.concatenate([[0], np.cumsum(rr)])
        for z in (1000, 41000 if p[-1,0] > 81000 else None):
            if z is None: continue
            for e in range(20, 41):
                m = (p[:,0] >= z+(e-20)*1000) & (p[:,0] < z+e*1000); k = (bt[:-1] >= z+(e-20)*1000) & (bt[1:] <= z+e*1000)
                J.append({"t": p[m,0].tolist(), "r": p[m,1].tolist(), "g": p[m,2].tolist(), "b": p[m,3].tolist()}); M.append((d.name, z, e, 60000/rr[k].mean()))
    async with Browser(8991) as b:
        await b.open("blank.html"); await b.js((ROOT/"docs/ppg.js").read_text("utf-8")+";0"); R = await b.analyze(J)
    first = {}
    for r, (n, z, e, ref) in zip(R, M):
        first.setdefault((n, z), None)
        if r["ok"] and first[(n, z)] is None: first[(n, z)] = (r["bpm"]-ref, e)
    ok = [v for v in first.values() if v]
    print("app-like on Welltory:", summary([v[0] for v in ok], len(first)), "| median seconds", np.median([v[1] for v in ok]))
asyncio.run(main())

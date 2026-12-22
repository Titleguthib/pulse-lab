"""สำรวจด่านคุณภาพ ใช้เฉพาะคนรหัสเลขคู่ของ BUT PPG (ครึ่งพัฒนา) + Welltory"""
import asyncio, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
import final_test as F
import importlib.util
async def main():
    q, s = F.rows("quality-hr-ann.csv"), F.rows("subject-info.csv")
    ids = [i for i in q if s[i]["Ear/finger"] == "1" and int(i[:3]) % 2 == 0]
    async with Browser(8901) as b:
        await b.open("blank.html"); await b.js((ROOT/"web/ppg.js").read_text("utf-8") + ";0")
        R = await b.analyze([F.load(i) for i in ids])
    A = np.array([[r.get("score",0), r["feat"]["wander"], r["feat"]["agree"], r["feat"]["others"], r["feat"]["minScore"], abs(r["bpm"]-float(q[i]["HR"])), int(q[i]["Quality"]), r["bpm"], float(q[i]["HR"])] for i, r in zip(ids, R) if r["ok"]])
    np.save(ROOT/"data/dev_half.npy", A)
    print("people", len({i[:3] for i in ids}), "files", len(ids), "accepted", len(A), "good files", sum(q[i]["Quality"]=="1" for i in ids))
    bad = A[:,5] > 5
    def show(name, m):
        k = A[m]; print(f"{name:44s} keep {len(k):4d} (good-signal {int(k[:,6].sum()):4d}) within5 {100*(k[:,5]<=5).mean():5.1f}% MAE {k[:,5].mean():5.2f}")
    show("now", A[:,0] > -1)
    for t in (.4,.5,.6,.7,.8): show(f"score>={t}", A[:,0] >= t)
    for t in (.4,.5,.6,.7): show(f"minScore>={t}", A[:,4] >= t)
    for t in (30,10,3,1): show(f"wander<{t}", A[:,1] < t)
    for n in (0,1,2): show(f"channels agreeing == {n} (3ch files)", (A[:,2]==n)&(A[:,3]==2))
    for t in (.5,.6,.7):
        for n in (1,2): show(f"minScore>={t} & agree>={n}", (A[:,4]>=t)&(A[:,2]>=np.minimum(n,A[:,3])))
    for w in (3,10):
        show(f"minScore>=.6 & agree>=1 & wander<{w}", (A[:,4]>=.6)&(A[:,2]>=np.minimum(1,A[:,3]))&(A[:,1]<w))
    for lo,hi in ((40,55),(55,70),(70,90),(90,200)): show(f"shown bpm {lo}-{hi}", (A[:,7]>=lo)&(A[:,7]<hi))
asyncio.run(main())

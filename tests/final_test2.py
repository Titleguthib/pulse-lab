"""สอบรอบ 2 ครั้งเดียว: คนรหัสคี่ของ BUT PPG + จำลองขั้นตอนใช้จริงของแอปบน Welltory (ชุดพัฒนา)"""
import asyncio, hashlib, json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT, summary
import final_test as F
OUT = ROOT/"tests/final2_result.json"
ref = json.load(open(ROOT/"tests/ref_ecg.json")); q = F.rows("quality-hr-ann.csv")
async def main():
    if OUT.exists(): return report(json.loads(OUT.read_text()))
    js = (ROOT/"docs/ppg.js").read_bytes()
    assert hashlib.sha256(js).hexdigest().upper() == (ROOT/"tests/ppg_v2.lock").read_text().strip()
    ids = [i for i in ref if int(i[:3]) % 2 == 1 and ref[i]["ok"]]
    async with Browser(8901) as b:
        await b.open("blank.html"); await b.js(js.decode()+";0")
        R = await b.analyze([F.load(i) for i in ids])
    rec = [{"id": i, "p": i[:3], "q": q[i]["Quality"], "ref": ref[i]["ann"], "ok": r["ok"], "bpm": r["bpm"]} for i, r in zip(ids, R)]
    OUT.write_text(json.dumps(rec)); report(rec)
def report(rec):
    for n, s in (("ALL", rec), ("good signal", [r for r in rec if r["q"]=="1"]), ("poor signal", [r for r in rec if r["q"]=="0"])):
        a = [r for r in s if r["ok"]]
        print(f"{n:12s}", summary([r["bpm"]-r["ref"] for r in a], len(s)), "| people", len({r["p"] for r in s}), "accepted from", len({r["p"] for r in a}))
    a = [r for r in rec if r["ok"]]; P = sorted({r["p"] for r in a}); rng = np.random.default_rng(0)
    hit = {p: [abs(r["bpm"]-r["ref"]) <= 5 for r in a if r["p"]==p] for p in P}
    bs = [np.mean(sum((hit[p] for p in rng.choice(P, len(P))), [])) for _ in range(4000)]
    print("within5 95% CI, resampling people:", np.round(100*np.percentile(bs, [2.5, 97.5]), 1))
    print("per person n/right:", {p: f"{sum(h)}/{len(h)}" for p, h in hit.items()})
    print("wrong >5:", [(r["id"], r["q"], round(r["bpm"]), round(r["ref"])) for r in a if abs(r["bpm"]-r["ref"])>5])
if __name__ == "__main__": asyncio.run(main())

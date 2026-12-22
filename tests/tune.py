"""เลือกค่าตั้ง: BUT PPG คนรหัสคู่ + Welltory 20 วิ + สัญญาณจำลอง (ครึ่งคนรหัสคี่ไม่ถูกโหลด)"""
import asyncio, json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
import final_test as F, dev_data as V
ref=json.load(open(ROOT/"tests/ref_ecg.json"))
ids=[i for i in ref if int(i[:3])%2==0 and ref[i]["ok"]]
D=[F.load(i) for i in ids]; T=np.array([ref[i]["ann"] for i in ids])
W=V.welltory(20); S=[V.synth(x,noise=n,dn=dn) for n in (0,.3) for dn in (.35,.6) for x in np.linspace(42,190,40)]
def st(r,t,smin):
    e=np.array([abs(a["bpm"]-b) for a,b in zip(r,t) if a["ok"] and a["score"]>=smin])
    return f"{100*len(e)/len(t):3.0f}% {100*(e<=5).mean() if len(e) else 0:5.1f} {e.mean() if len(e) else 0:5.2f}"
async def one(port,cfgs):
    out=[]
    async with Browser(port) as b:
        await b.open("blank.html"); await b.js((ROOT/"docs/ppg.js").read_text("utf-8")+";0")
        for c in cfgs:
            await b.js(f"Object.assign(PPG.CFG,{json.dumps(c)});0")
            r=await b.analyze(D); w=await b.analyze([x[1] for x in W]); s=await b.analyze([x[0] for x in S])
            j=await b.analyze([V.junk(k) for k in ("noise","walk","onoff") for _ in range(100)])
            for m in (0,.6,.7,.8):
                out.append(f"{str(c):38s} score>={m}  BUT-dev {st(r,T,m)} | Welltory {st(w,[x[2] for x in W],m)} | synth {st(s,[x[1] for x in S],m)} | junk {sum(x['ok'] and x['score']>=m for x in j)}/300")
    return out
async def main():
    C=[{"even":e,"pick":p} for e in (False,True) for p in (.85,.7,.55)]
    print("columns: accepted% within5% MAE;  files",len(ids))
    for o in await asyncio.gather(*[one(8901+10*k,C[k::3]) for k in range(3)]): print("\n".join(o))
asyncio.run(main())

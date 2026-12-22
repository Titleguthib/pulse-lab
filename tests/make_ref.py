"""สร้างค่าจริงใหม่จาก ECG ดิบ (ไม่ใช้ PPG หรือผลของเว็บเลย) -> tests/ref_ecg.json
ใช้ได้เมื่อ: ตัวจับ QRS ของเราเอง กับ จุด .qrs ของชุดข้อมูล ให้อัตราต่างกันไม่เกิน 3 ครั้ง/นาที"""
import json, sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfiltfilt, find_peaks
sys.path.insert(0, str(Path(__file__).parent))
import final_test as F
SOS = butter(2, [8, 25], "band", fs=1000, output="sos")
def ann(i):
    b=np.fromfile(F.X/i/f"{i}.qrs","<u2"); t=0; o=[]; k=0
    while k<len(b):
        a,d=int(b[k])>>10,int(b[k])&1023; k+=1
        if a==0 and d==0: break
        if a==59: t+=(int(b[k])<<16)+int(b[k+1]); k+=2; continue
        if a==63: k+=(d+1)//2; continue
        if a>=60: continue
        t+=d; o.append(t)
    return np.array(o)
def own(i):
    h=(F.X/i/f"{i}_ECG.hea").read_text().split("\n"); p=h[1].split()
    nsig,ns=int(h[0].split()[1]),int(h[0].split()[3])
    e=np.fromfile(F.X/i/f"{i}_ECG.dat","<i4" if p[1].startswith("32") else "<i2").astype(float)
    if nsig>1:
        gb=[l.split()[2].split("/")[0] for l in h[1:1+nsig]]
        e=(e-np.array([float(s.split("(")[1][:-1]) for s in gb]))/np.array([float(s.split("(")[0]) for s in gb])
    v=np.convolve(sosfiltfilt(SOS,e)**2,np.ones(120)/120,"same")
    pk,_=find_peaks(v,distance=280,height=.25*np.median(np.sort(v.reshape(10,-1).max(1))[2:8]))
    return pk
rate=lambda p: 60000/np.mean(np.diff(p)) if len(p)>=5 else np.nan
q,s=F.rows("quality-hr-ann.csv"),F.rows("subject-info.csv"); out={}
for i in q:
    if s[i]["Ear/finger"]!="1": continue
    a,o=rate(ann(i)),rate(own(i)); rr=np.diff(ann(i))
    out[i]={"ann":float(a),"own":float(o),"csv":float(q[i]["HR"]),"ok":bool(abs(a-o)<=3)}
json.dump(out,open(F.ROOT/"tests/ref_ecg.json","w"))
A=np.array([[v["ann"],v["own"],v["csv"],v["ok"]] for v in out.values()]); ok=A[:,3]==1
print("finger files",len(A),"| two ECG methods agree",int(ok.sum()))
d=np.abs(A[ok,2]-A[ok,0]); print("CSV table differs from ECG by >5:",int((d>5).sum()),"of",int(ok.sum()),"| >20:",int((d>20).sum()))
gq=np.array([q[i]["Quality"]=="1" for i in out]); print("among quality-1 files:",int((np.abs(A[ok&gq,2]-A[ok&gq,0])>5).sum()),"of",int((ok&gq).sum()))
R=json.loads((F.ROOT/"tests/final_result.json").read_text("utf-8"))
for r in R:
    v=out[r["id"]]; r["ref"]=v["ann"] if v["ok"] else float("nan")
print("\n=== LOCKED version (ppg.lock), first look, reference recomputed from raw ECG ==="); F.report(R)

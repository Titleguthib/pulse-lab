import sys
from pathlib import Path
import numpy as np, matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
sys.path.insert(0, str(Path(__file__).parent))
import final_test as F
from scipy.signal import butter, sosfiltfilt
q=F.rows("quality-hr-ann.csv")
def qrs(i):
    b=np.fromfile(F.X/i/f"{i}.qrs","<u2"); t=0; o=[]; k=0
    while k<len(b):
        a,d=b[k]>>10,b[k]&1023; k+=1
        if a==0 and d==0: break
        if a==59: t+=(int(b[k])<<16)+int(b[k+1]); k+=2; continue
        if a==63: k+=(d+1)//2; continue
        if a>=60: continue
        t+=int(d); o.append(t)
    return np.array(o)
def ecg(i):
    h=(F.X/i/f"{i}_ECG.hea").read_text().split("\n"); f=h[1].split()[1]
    raw=np.fromfile(F.X/i/f"{i}_ECG.dat","<i4" if f.startswith("32") else "<i2"); return f,raw
fig,ax=plt.subplots(6,1,figsize=(15,14))
for a,i in zip(ax,["142034","142007","142045","136075","132022","142033"]):
    f,e=ecg(i); r=qrs(i); d=F.load(i); x=np.array(d["g"]); y=-sosfiltfilt(butter(2,[.5,5],"band",fs=30,output="sos"),x)
    n=len(e); a.plot(np.linspace(0,10,n),(e-np.median(e))/np.ptp(e)*2-1.5,lw=.7); a.plot(np.arange(300)/30,y/np.abs(y).max())
    a.plot(r/1000,np.full(len(r),-2),"r|",ms=12); a.set_title(f"{i} ref {q[i]['HR']} qrs n={len(r)} median {60000/np.median(np.diff(r)) if len(r)>1 else 0:.0f} fmt {f} n={n}",fontsize=9)
plt.tight_layout(); plt.savefig(F.ROOT/"tests/shots/ref.png",dpi=65)

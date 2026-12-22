"""ดูคลื่นที่ให้คำตอบผิดทั้งที่คะแนนสูง (ครึ่งพัฒนา)"""
import asyncio, sys
from pathlib import Path
import numpy as np, matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
import final_test as F
async def main():
    q, s = F.rows("quality-hr-ann.csv"), F.rows("subject-info.csv")
    ids = [i for i in q if s[i]["Ear/finger"] == "1" and int(i[:3]) % 2 == 0]
    D = {i: F.load(i) for i in ids}
    async with Browser(8901) as b:
        await b.open("blank.html"); await b.js((ROOT/"web/ppg.js").read_text("utf-8") + ";0")
        R = await b.analyze(list(D.values()))
    pick = [(i, r) for i, r in zip(ids, R) if r["ok"] and r["score"] > .6 and abs(r["bpm"]-float(q[i]["HR"])) > 8]
    print(len(pick)); pick = pick[::max(1, len(pick)//12)][:12]
    fig, ax = plt.subplots(6, 2, figsize=(15, 14))
    from scipy.signal import butter, sosfiltfilt
    for a, (i, r) in zip(ax.flat, pick):
        x = np.array(D[i][r["channel"]]); y = sosfiltfilt(butter(2, [.5, 5], "band", fs=30, output="sos"), x)
        ecg = np.fromfile(F.X/i/f"{i}_ECG.dat", "<i2")
        a.plot(np.arange(len(y))/30, -y/np.abs(y).max()); a.plot(np.arange(len(ecg))/1000, ecg/np.abs(ecg).max()*.6-1.6, lw=.6)
        a.set_title(f"{i} q{q[i]['Quality']} ch {r['channel']} shown {r['bpm']:.0f} ref {q[i]['HR']} score {r['score']:.2f} agree {r['feat']['agree']} motion {s[i]['Motion']} amp {np.ptp(x):.3g}", fontsize=9)
    plt.tight_layout(); plt.savefig(ROOT/"tests/shots/wrong.png", dpi=70)
asyncio.run(main())

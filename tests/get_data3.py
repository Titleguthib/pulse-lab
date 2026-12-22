"""โหลดชุดข้อมูลรอบ 3 และแบ่งก่อนเปิดดู: MTHS เลขคู่ = ปรับสูตร, เลขคี่ = เก็บไว้สอบ, UW ทั้ง 6 คน = เก็บไว้สอบ
MTHS: github.com/MahdiFarvardin/MEDVSE (CC BY-NC-ND 4.0) · UW: github.com/ubicomplab/oximetry-phone-cam-data (MIT)"""
import json, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
D = Path(__file__).resolve().parents[1] / "data"
RAW = "https://raw.githubusercontent.com/"


def get(job):
    url, f = job
    if f.exists(): return 0
    f.parent.mkdir(parents=True, exist_ok=True)
    b = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "python"}), timeout=60).read()
    f.write_bytes(b); return len(b)


jobs = []
for n in range(2, 67):
    for k in ("signal", "label"):
        jobs.append((f"{RAW}MahdiFarvardin/MEDVSE/HEAD/MTHS/Data/{k}_{n}.npy", D / ("mths_dev" if n % 2 == 0 else "mths_holdout") / f"{k}_{n}.npy"))
for i in range(100001, 100007):
    jobs.append((f"{RAW}ubicomplab/oximetry-phone-cam-data/HEAD/data/gt/{i}.csv", D / f"uw_holdout/gt/{i}.csv"))
    for h in ("Left", "Right"):
        jobs.append((f"{RAW}ubicomplab/oximetry-phone-cam-data/HEAD/data/ppg-csv/{h}/{i}.csv", D / f"uw_holdout/{h}/{i}.csv"))
jobs += [(f"{RAW}MahdiFarvardin/MEDVSE/HEAD/README.md", D / "mths_README.md"), (f"{RAW}ubicomplab/oximetry-phone-cam-data/HEAD/README.md", D / "uw_README.md")]


def safe(j):
    try: return j, get(j), None
    except Exception as e: return j, 0, str(e)


with ThreadPoolExecutor(8) as p: R = list(p.map(safe, jobs))
print("MB", round(sum(r[1] for r in R) / 1e6, 1), "missing", [(r[0][1].name, r[2]) for r in R if r[2]])
for d in ("mths_dev", "mths_holdout", "uw_holdout"): print(d, sum(f.is_file() for f in (D / d).rglob("*")))

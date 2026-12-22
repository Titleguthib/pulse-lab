"""สอบครั้งเดียวกับ BUT PPG v2.0.0 (ไฟล์ที่วัดที่นิ้ว) ตาม TEST_PLAN.md"""
import asyncio, csv, hashlib, json, sys
from collections import defaultdict
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT, summary

OUT = ROOT / "tests/final_result.json"
X = next((ROOT / "data/butppg/x").iterdir())


def load(rid):
    h = (X / rid / f"{rid}_PPG.hea").read_text().split("\n")
    _, nsig, fs, ns = h[0].split()[:4]
    nsig, ns, fs = int(nsig), int(ns), float(fs)
    gb = [l.split()[2].split("/")[0] for l in h[1:1 + nsig]]
    gain = np.array([float(s.split("(")[0]) for s in gb]); base = np.array([float(s.split("(")[1][:-1]) for s in gb])
    d = np.fromfile(X / rid / f"{rid}_PPG.dat", "<i2").reshape(ns, nsig)
    p = (d - base) / gain
    if nsig == 300:  # 48 ไฟล์แรกเก็บกลับด้าน และมีช่องเดียว
        p = p.T
    t = (np.arange(len(p)) * 1000 / fs).tolist()
    return {"t": t, **{c: p[:, i].tolist() for i, c in enumerate("rgb"[:p.shape[1]])}}


def rows(f):
    return {r["ID"]: r for r in csv.DictReader(open(X / f, encoding="utf-8-sig"))}


async def main():
    if OUT.exists():
        sys.exit("สอบไปแล้ว ดู final_result.json")
    js = (ROOT / "docs/ppg.js").read_bytes()
    assert hashlib.sha256(js).hexdigest().upper() == (ROOT / "tests/ppg.lock").read_text().strip(), "ppg.js ไม่ตรงกับที่ล็อก"
    q, s = rows("quality-hr-ann.csv"), rows("subject-info.csv")
    ids = [i for i in q if s[i]["Ear/finger"] == "1"]
    async with Browser(8901) as b:
        await b.open("blank.html"); await b.js(js.decode() + ";0")
        R = await b.analyze([load(i) for i in ids])
    rec = [{"id": i, "person": i[:3], "motion": s[i]["Motion"], "quality": q[i]["Quality"], "ref": float(q[i]["HR"] or "nan"),
            "ok": r["ok"], "bpm": r["bpm"], "level": r.get("level"), "reason": r.get("reason"), "score": r.get("score")} for i, r in zip(ids, R)]
    OUT.write_text(json.dumps(rec), "utf-8")
    report(rec)


def report(rec):
    def line(name, sel):
        sel = [r for r in sel if np.isfinite(r["ref"]) and r["ref"] > 0]
        print(f"{name:26s}", summary([r["bpm"] - r["ref"] for r in sel if r["ok"]], len(sel)) if sel else "none")
    good = [r for r in rec if r["quality"] == "1"]
    print("files", len(rec), "people", len({r["person"] for r in rec}), "| good files", len(good), "people", len({r["person"] for r in good}))
    line("PRIMARY good signal", good)
    line("quality 0", [r for r in rec if r["quality"] == "0"])
    line("ALL finger", rec)
    for lv in ("clear", "fair"):
        line("good, level " + lv, [r for r in good if r["level"] == lv])
        line("all, level " + lv, [r for r in rec if r["level"] == lv])
    for m in sorted({r["motion"] for r in rec}):
        line("motion " + m + " all", [r for r in rec if r["motion"] == m])
    P = defaultdict(list)
    for r in good:
        if r["ok"]: P[r["person"]].append(abs(r["bpm"] - r["ref"]))
    m = {k: np.mean(v) for k, v in P.items()}
    print("per-person MAE (good, accepted): people", len(m), "mean", round(float(np.mean(list(m.values()))), 2), "worst", sorted(((round(float(v), 1), k, len(P[k])) for k, v in m.items()), reverse=True)[:5])
    big = [r for r in rec if r["ok"] and abs(r["bpm"] - r["ref"]) > 10]
    print("errors >10:", len(big), "of", sum(r["ok"] for r in rec), [(r["id"], r["quality"], round(r["bpm"]), r["ref"], r["level"]) for r in big[:15]])


if __name__ == "__main__":
    if "--report" in sys.argv: report(json.loads(OUT.read_text("utf-8")))
    else: asyncio.run(main())

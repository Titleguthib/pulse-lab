"""สอบรอบ 3 ครั้งเดียว ตาม TEST_PLAN.md: คนที่ไม่เคยใช้ปรับสูตร (MTHS เลขคี่ + UW) ขั้นตอนเหมือนแอป เทียบสูตรเก่ากับใหม่บนข้อมูลเดียวกัน"""
import asyncio, csv, hashlib, json, subprocess, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
OUT, D = ROOT / "tests/final3_result.json", ROOT / "data"
LOOK = range(20, 41)


def mths(delay=8):
    for f in sorted((D / "mths_holdout").glob("signal_*.npy"), key=lambda f: int(f.stem[7:])):
        s, l = np.load(f, allow_pickle=False), np.load(f.with_name(f.name.replace("signal", "label")), allow_pickle=False)[:, 0]
        n = min(len(s) // 30, len(l) - delay)
        for a in range(0, n - 39, 40):
            yield {"set": "MTHS", "p": f.stem[7:], "a": a}, s[a * 30:(a + 40) * 30], l[a + delay:a + delay + 40]


def num(v):
    try: return float(v)
    except (TypeError, ValueError): return np.nan


def uw():
    for i in range(100001, 100007):
        with open(D / f"uw_holdout/gt/{i}.csv", encoding="utf-8-sig") as f:
            rows = [r for r in csv.reader(f) if any(r)]
        head = [h.strip() for h in rows[0]]; col = lambda n: np.array([num(r[head.index(n)]) if head.index(n) < len(r) else np.nan for r in rows[1:]])
        ecg, pulse = col("ECG 3"), np.array([col(f"Pulse {k}") for k in (1, 2, 4, 5)])
        pulse[~((pulse > 30) & (pulse < 220))] = np.nan
        with np.errstate(all="ignore"): med = np.nanmedian(pulse, 0)
        ref = np.where((ecg > 30) & (ecg < 220), ecg, med)
        for hand in ("Left", "Right"):
            s = np.genfromtxt(D / f"uw_holdout/{hand}/{i}.csv", delimiter=",", skip_header=1)
            for a in range(0, min(len(s) // 30, len(ref)) - 39, 40):
                yield {"set": "UW", "p": str(i), "hand": hand, "a": a}, s[a * 30:(a + 40) * 30], ref[a:a + 40]


def procedure(looks, consecutive):
    """looks = [(วินาที, ok, bpm)]  สูตรเก่าจบทันทีที่ผ่าน สูตรใหม่ต้องผ่าน 3 ครั้งติดและต่างกันไม่เกิน 4"""
    h = []
    for e, ok, bpm in looks:
        h = h + [bpm] if ok else []
        if len(h) >= consecutive and max(h[-consecutive:]) - min(h[-consecutive:]) <= 4: return e, bpm
    return None, None


async def run(code, port, J):
    async with Browser(port) as b:
        await b.open("blank.html"); await b.js(code + ";0"); return await b.analyze(J, 60)


async def main():
    if OUT.exists(): return report(json.loads(OUT.read_text()))
    new = (ROOT / "docs/ppg.js").read_bytes()
    assert hashlib.sha256(new).hexdigest().upper() == (ROOT / "tests/ppg_v3.lock").read_text().strip(), "ppg.js ไม่ตรงกับที่ล็อก"
    old = (ROOT / "tests/ppg_v2.js").read_bytes()
    assert hashlib.sha256(old).hexdigest().upper() == (ROOT / "tests/ppg_v2.lock").read_text().strip()
    A = [*mths(), *uw()]; J = []
    for _, s, _ in A:
        for e in LOOK:
            q = s[(e - 20) * 30:e * 30]; J.append({"t": (np.arange(len(q)) * 1000 / 30).tolist(), **{c: q[:, i].tolist() for i, c in enumerate("rgb")}})
    cut = len(J) // 2 // len(LOOK) * len(LOOK)
    r = await asyncio.gather(run(old.decode(), 8901, J[:cut]), run(old.decode(), 8911, J[cut:]), run(new.decode(), 8921, J[:cut]), run(new.decode(), 8931, J[cut:]))
    R = {"old": r[0] + r[1], "new": r[2] + r[3]}; rec = []
    for k, (m, _, l) in enumerate(A):
        o = {**m, "range": float(np.nanmax(l) - np.nanmin(l)) if np.isfinite(l).any() else None}
        for v, c in (("old", 1), ("new", 3)):
            e, bpm = procedure([(e, x["ok"], x["bpm"]) for e, x in zip(LOOK, R[v][k * len(LOOK):(k + 1) * len(LOOK)])], c)
            q = l[e - 20:e] if e else l[:20]; good = np.isfinite(q).all() and (q > 30).all()
            o[v] = {"sec": e, "bpm": bpm, "ref": float(q.mean()) if good else None}
        rec.append(o)
    OUT.write_text(json.dumps(rec)); report(rec)


def report(rec):
    rng = np.random.default_rng(0)
    def line(name, sel, v):
        ok = [r for r in sel if r[v]["ref"]]; s = [r for r in ok if r[v]["bpm"]]
        if not s: return print(f"{name:26s} {v}: shown 0/{len(ok)}")
        e = np.array([abs(r[v]["bpm"] - r[v]["ref"]) for r in s]); P = sorted({(r["set"], r["p"]) for r in ok}); by = {p: [] for p in P}
        for r in ok: by[(r["set"], r["p"])].append((bool(r[v]["bpm"]), r[v]["bpm"] and abs(r[v]["bpm"] - r[v]["ref"]) <= 5))
        B = [];
        for _ in range(4000):
            z = sum((by[P[i]] for i in rng.integers(0, len(P), len(P))), []); n = sum(a for a, _ in z); B.append((n / len(z), sum(bool(b) for _, b in z) / n if n else np.nan))
        c = np.nanpercentile(np.array(B) * 100, [2.5, 97.5], axis=0)
        print(f"{name:26s} {v}: shown {len(s):3d}/{len(ok)} = {100*len(s)/len(ok):.0f}% [{c[0,0]:.0f}-{c[1,0]:.0f}] people {len({r['p'] for r in s})}/{len(P)} | <=5 {100*(e<=5).mean():.1f}% [{c[0,1]:.0f}-{c[1,1]:.0f}] | MAE {e.mean():.2f} median {np.median(e):.2f} | >10: {(e>10).sum()} | max {e.max():.0f} | sec {np.median([r[v]['sec'] for r in s]):.0f}")
    for n, f in (("PRIMARY all", lambda r: True), ("MTHS odd", lambda r: r["set"] == "MTHS"), ("UW", lambda r: r["set"] == "UW"), ("MTHS steady reference", lambda r: r["set"] == "MTHS" and (r["range"] or 99) <= 15)):
        for v in ("old", "new"): line(n, [r for r in rec if f(r)], v)
    for r in rec:
        if r["new"]["bpm"] and r["new"]["ref"] and abs(r["new"]["bpm"] - r["new"]["ref"]) > 5: print("  wrong >5:", r["set"], r["p"], r.get("hand", ""), r["a"], "got", round(r["new"]["bpm"]), "ref", round(r["new"]["ref"]), "ref range", round(r["range"]), "| old", r["old"]["bpm"] and round(r["old"]["bpm"]))


if __name__ == "__main__": asyncio.run(main())

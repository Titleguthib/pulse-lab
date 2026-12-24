"""สร้างไฟล์จำลองหลายรูปแบบ (ไม่ใช้ไฟล์ของคนจริง) ให้หน้าเว็บอ่าน แล้วเทียบตัวเลขกับที่ Python เขียนไว้"""
import asyncio, json, math, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
SHOTS = ROOT / "tests/shots"; TMP = ROOT / "data/file_test"; TMP.mkdir(parents=True, exist_ok=True); bad = []


def check(name, ok, got=""):
    print("PASS" if ok else "FAIL", name, got)
    if not ok: bad.append(name)


rnd = np.random.default_rng(5); FS = 513.625
uv = np.round(700 * np.exp(-((np.arange(15360) / FS % .8 - .4) / .012) ** 2) + 9 * rnd.normal(size=15360), 3)
hr = np.round(110 + 30 * np.sin(np.arange(600) / 60) + rnd.normal(size=600)).astype(int); t0 = datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
HEAD = 'Name,ZZPRIVATE\nDate of Birth,"1 Jan 1990"\nRecorded Date,2026-01-02 10:04:05 +0700\nClassification,ZZCLASS\nSymptoms,\nSoftware Version,1.90\nDevice,"Watch5,1"\nSample Rate,513.625 hertz\n\n\nLead,Lead I\nUnit,µV\n\n'
iso = lambda i: (t0 + timedelta(seconds=int(i))).strftime("%Y-%m-%dT%H:%M:%SZ")
F = {
    "apple.csv": HEAD + "\n".join(f"{x:.3f}" for x in uv) + "\n",
    "apple_crlf_bom.csv": "\ufeff" + (HEAD + "\n".join(f"{x:.3f}" for x in uv)).replace("\n", "\r\n"),
    "apple_comma.csv": HEAD.replace("513.625", "513,625") + "\n".join(f"{x:.3f}".replace(".", ",") for x in uv) + "\n",
    "apple_quoted.csv": HEAD + "\n".join('"' + f"{x:.3f}".replace(".", ",") + '"' for x in uv) + "\n",
    "run.tcx": '<?xml version="1.0"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Running"><Lap><Track>' + "".join(f'<Trackpoint><Time>{iso(i)}</Time><Position><LatitudeDegrees>7.0</LatitudeDegrees></Position><HeartRateBpm><Value>{h}</Value></HeartRateBpm></Trackpoint>' for i, h in enumerate(hr)) + "</Track></Lap></Activity></Activities></TrainingCenterDatabase>",
    "run.gpx": '<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><trkseg>' + "".join(f'<trkpt lat="7" lon="100"><time>{iso(i)}</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>{h}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>' for i, h in enumerate(hr)) + "</trkseg></trk></gpx>",
    "hr_date.csv": "Date,Heart Rate (bpm),Steps\n" + "\n".join(f"{(t0 + timedelta(seconds=i * 5)).strftime('%Y-%m-%d %H:%M:%S')},{h},0" for i, h in enumerate(hr)),
    "semi.csv": "time_s;signal\n" + "\n".join(f"{i / 250:.3f}".replace(".", ",") + ";" + f"{math.sin(i / 20):.4f}".replace(".", ",") for i in range(5000)),
    "multi.csv": "t_ms,mv0,mv1,mv2,mv3,label,rep\n" + "\n".join(f"{13317 + i},{1650 + i % 7},{1600 + i % 11},{1500 + i % 13},{1640 + i % 5},rest,1" for i in range(4000)),
    "plain.txt": "\n".join(f"{x:.2f}" for x in uv[:3000]),
    "evil.csv": 't_ms,"<img src=x onerror=window.HIT=1>",b\n' + "\n".join(f"{i},{i % 9},{i % 4}" for i in range(500)),
}
BAD = {"empty.csv": "", "words.csv": "hello\nthis is\nnot data\nat all\n", "short.csv": "1\n2", "broken.tcx": F["run.tcx"][:5000], "nohr.gpx": '<?xml version="1.0"?><gpx><trk><trkseg><trkpt lat="1" lon="2"><time>2026-01-01T00:00:00Z</time></trkpt></trkseg></trk></gpx>', "export.xml": '<?xml version="1.0"?><HealthData locale="en"><Record/></HealthData>', "html.csv": "<html><body>x</body></html>"}
for n, s in {**F, **BAD}.items(): (TMP / n).write_text(s, encoding="utf-8", newline="")
(TMP / "image.png").write_bytes(bytes([137, 80, 78, 71, 13, 10, 26, 10]) + rnd.bytes(4000)); (TMP / "run.fit").write_bytes(bytes([14, 16, 0, 0, 9, 9, 0, 0]) + b".FIT" + rnd.bytes(3000))


async def main():
    async with Browser(int(sys.argv[1]) if len(sys.argv) > 1 else 8701) as b:
        await b.size(390, 844); await b.open("file/index.html"); await asyncio.sleep(.6); await b.shot(SHOTS / "file_start.png", full=True); fit = "document.documentElement.scrollWidth<=innerWidth"; check("fits 390 start", await b.js(fit))
        await b.js("window.__r=READ.read;READ.read=(...a)=>window.__d=__r(...a);0")
        async def give(n):
            await b.js("window.__d=null;if(!document.getElementById('view').hidden){const k=pick.click;pick.click=()=>{};other.click();pick.click=k}")
            doc = await b.cmd("DOM.getDocument"); node = await b.cmd("DOM.querySelector", nodeId=doc["root"]["nodeId"], selector="#pick"); await b.cmd("DOM.setFileInputFiles", nodeId=node["nodeId"], files=[str(TMP / n)])
            await b.until("window.__d||document.getElementById('error').textContent", 15)
            return await b.js("({err:document.getElementById('error').textContent,kind:__d?.kind,fs:__d?.fs,unit:__d?.unit,n:__d?.v.length,hidden:__d?.hidden,cols:__d?.columns,v:__d?[...__d.v].slice(0,20000):null,t:__d?.t?[...__d.t]:null,info:info.textContent,body:document.body.innerText})")
        for n in ("apple.csv", "apple_crlf_bom.csv", "apple_comma.csv", "apple_quoted.csv"):
            r = await give(n); ok = r["kind"] == "wave" and abs(r["fs"] - FS) < 1e-9 and r["n"] == len(uv) and np.allclose(r["v"], uv / 1000, atol=1e-9)
            check(n, ok and r["hidden"] and r["unit"] == "mV", (r["err"], r["kind"], r["fs"], r["n"])); check(n + " private text never shown", "ZZ" not in r["body"] and "1990" not in r["body"])
        await b.shot(SHOTS / "file_ecg.png", full=True)
        for n in ("run.tcx", "run.gpx", "hr_date.csv"):
            r = await give(n); step = 5 if n == "hr_date.csv" else 1; ok = r["kind"] == "rate" and np.array_equal(r["v"], hr) and np.allclose(r["t"], np.arange(600) * step); check(n, ok, (r["err"], r["kind"], r["n"]))
            s = await b.js("[min.textContent,mean.textContent,max.textContent]"); check(n + " min mean max", s == [str(hr.min()), str(math.floor(hr.mean() + .5)), str(hr.max())], s)
        await b.shot(SHOTS / "file_rate.png", full=True)
        r = await give("semi.csv"); check("semicolon + decimal comma", r["kind"] == "wave" and abs(r["fs"] - 250) < .5 and np.allclose(r["v"], np.round(np.sin(np.arange(5000) / 20), 4)), (r["err"], r["fs"], r["n"]))
        r = await give("multi.csv"); check("columns to choose, time and text left out", r["fs"] == 1000 and [c["name"] for c in r["cols"]] == ["mv0", "mv1", "mv2", "mv3", "rep"], (r["fs"], r["cols"], r["unit"]))
        await b.js("col.value=3;col.dispatchEvent(new Event('change'))"); check("picking a column", (await b.js("__d.v[1]")) == 1501 and await b.js("col.value") == "3")
        r = await give("plain.txt"); check("no sample rate: asks", not await b.js("fsBox.hidden") and r["n"] == 3000); await b.js("fs.value=500;fs.dispatchEvent(new Event('change'))"); check("typed rate is used", "ยาว 6 วินาที" in await b.js("info.textContent"), await b.js("info.textContent"))
        r = await give("evil.csv"); await asyncio.sleep(.3); check("file text cannot run as code", not await b.js("!!window.HIT") and not await b.js("document.querySelectorAll('main img').length"), r["err"])
        for n in [*BAD, "image.png", "run.fit"]: r = await give(n); check("refuses " + n, r["err"] and not r.get("kind") and await b.js("document.getElementById('view').hidden"), r["err"])
        # การใช้งาน
        await give("apple.csv"); R = "(()=>{const r=plot.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()"; await b.js("plot.scrollIntoView({block:'center'})"); x, y, w, h = await b.js(R)
        async def drag(x0, x1):
            for k, q in (("mousePressed", x0), ("mouseMoved", (x0 + x1) / 2), ("mouseMoved", x1), ("mouseReleased", x1)): await b.cmd("Input.dispatchMouseEvent", type=k, x=q, y=y + h / 2, button="left", buttons=1, clickCount=1)
        shot0 = await b.js("plot.toDataURL().length+plot.toDataURL().slice(5000,6000)"); await drag(x + 300, x + 60); check("drag moves the wave", shot0 != await b.js("plot.toDataURL().length+plot.toDataURL().slice(5000,6000)"))
        await b.js("ruler.click()"); span = w / 190 if w / 190 > 2.4 else 2.4; await drag(x + w * .35, x + w * .2); await drag(x + w * .65, x + w * .2 + w * .8 / span); m = await b.js("measure.textContent"); check("ruler: 0.8 s = 75 per minute", "75 ครั้งต่อนาที" in m, m); await b.shot(SHOTS / "file_ruler.png")
        await b.js("ruler.click();document.getElementById('in').click()"); await b.js("all.click?.()||document.getElementById('all').click()"); check("whole file disables zoom out", await b.js("out.disabled")); await b.js("for(let i=0;i<20;i++)document.getElementById('in').click()"); check("zoom in stops", await b.js("document.getElementById('in').disabled"))
        await b.js("document.getElementById('all').click()"); s = await b.js("(()=>{const o=new Set();return 0})()")
        big = "\n".join(str(round(v, 2)) for v in np.sin(np.arange(3_000_000) / 40)); (TMP / "big.csv").write_text("Sample Rate,512 hertz\n" + big); import time; t = time.time(); r = await give("big.csv"); dt = time.time() - t; check("3 million values open", r["n"] == 3_000_000 and dt < 15, f"{dt:.1f} s"); (TMP / "big.csv").unlink()
        ms = await b.js("(()=>{document.getElementById('all').click();const a=performance.now();for(let i=0;i<5;i++)document.getElementById('all').dispatchEvent(new Event('click'));plot.dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}));return performance.now()-a})()"); check("redraw stays quick", ms < 1500, f"{ms:.0f} ms for 1-6 redraws")
        check("nothing kept in storage", await b.js("localStorage.length+sessionStorage.length") == 0)
        await b.size(1280, 800, 1, mobile=False); await b.open("file/index.html?1"); await b.shot(SHOTS / "file_start_desktop.png"); await b.js("sampleWave.click()"); await asyncio.sleep(.3); await b.js("ruler.click()"); await b.shot(SHOTS / "file_desktop.png"); check("sample wave", "จำลอง" in await b.js("title.textContent"))
        await b.size(340, 700, 2, dark=True); await b.open("file/index.html?2"); await b.js("sampleRate.click()"); await asyncio.sleep(.3); check("fits 340 dark", await b.js(fit)); await b.shot(SHOTS / "file_dark.png", full=True)
        log = [e for e in b.log if "favicon" not in e]; check("no errors", not log, log)
    print("RESULT", "FAILED " + ", ".join(bad) if bad else "all passed"); sys.exit(bool(bad))

asyncio.run(main())

"""ตรวจแบบจำลองใน bio.js ด้วยตัวเลข แล้วกดหน้าคลื่นจำลองจริงใน Chrome ทุกปุ่มและทุกภารกิจ"""
import asyncio, json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
SHOTS = ROOT / "tests/shots"; bad = []


def check(name, ok, got=""):
    print("PASS" if ok else "FAIL", name, got)
    if not ok: bad.append(name)


async def model(b):
    await b.open("blank.html"); await b.js((ROOT / "docs/bio.js").read_text("utf-8") + ";0")
    out = []
    for bpm in (40, 60, 75, 100, 140, 180):   # หายอด R จากคลื่นที่ได้ แล้วเทียบกับค่าที่ตั้ง
        x = np.array(await b.js(f"(()=>{{const h=new BIO.Heart(4);h.bpm={bpm};h.beats=[{{t:.5,rr:60/{bpm}}}];h.fill(64);const o=[];for(let i=0;i<15000;i++)o.push(+h.ecg(i/250).toFixed(4));return o}})()"))
        pk = [i for i in range(1, len(x) - 1) if x[i] > .7 and x[i] >= x[i - 1] and x[i] > x[i + 1]]
        got = 60 / (np.mean(np.diff(pk)) / 250); out.append((bpm, round(got, 1)))
    check("ECG rate = slider within 1", all(abs(a - g) < 1 for a, g in out), out)
    r = await b.js("""(()=>{const o={};for(const [k,on] of [['still',false],['breath',true]]){const h=new BIO.Heart(4);h.breath=on;h.fill(120);const r=h.beats.slice(1).map(b=>b.rr),m=r.reduce((a,b)=>a+b)/r.length;o[k]=Math.sqrt(r.reduce((a,b)=>a+(b-m)**2,0)/r.length)/m*100}return o})()""")
    check("deep breathing makes beats uneven", r["breath"] > 3 * r["still"], {k: round(v, 2) for k, v in r.items()})
    lag = await b.js("""(()=>{const h=new BIO.Heart(4);h.fill(20);const b=h.beats[8].t;let best=-1,at=0;for(let u=0;u<.7;u+=.002){const v=h.ppg(b+u);if(v>best){best=v;at=u}}return at})()""")
    check("finger wave comes after R", .25 < lag < .45, round(lag, 3))
    e = await b.js("""(()=>[0,.05,.15,.3,.5,.75,1].map(d=>{const m=new BIO.Muscle(7);let s=0,x=[];for(let i=0;i<6000;i++){const v=m.step(d);if(i>1000){s+=v*v;x.push(v)}}return {d,rms:Math.sqrt(s/5000),on:m.on,x:d===1||d===.3?x:null}}))()""")
    rms = [q["rms"] for q in e]; check("EMG grows with force, silent at rest", all(a < c for a, c in zip(rms, rms[1:])) and rms[0] < .02 and rms[-1] > 25 * rms[0], [round(v, 3) for v in rms])
    check("muscle units join one by one, all at full force", [q["on"] for q in e] == sorted(q["on"] for q in e) and e[-1]["on"] == 60 and e[0]["on"] == 0, [q["on"] for q in e])
    p = np.abs(np.fft.rfft(np.array(e[-1]["x"][:4096]) * np.hanning(4096))) ** 2; f = np.fft.rfftfreq(4096, .001); med = f[np.searchsorted(np.cumsum(p), p.sum() / 2)]
    check("EMG median frequency in surface-EMG range 50-150 Hz", 50 < med < 150, round(float(med), 1))
    s = await b.js("(()=>[60,180].map(h=>Object.fromEntries(BIO.shape(60/h).map(p=>[p.name,p.at]))))()")
    check("T comes earlier when fast, QRS unchanged", s[1]["T"] < .65 * s[0]["T"] and s[1]["S"] == s[0]["S"], s)


async def page(b):
    await b.size(390, 844); await b.open("waves/index.html"); await asyncio.sleep(1.2); await b.shot(SHOTS / "waves_heart.png")
    fit = "document.documentElement.scrollWidth<=innerWidth"
    check("fits 390 px", await b.js(fit))
    slide = lambda i, v: b.js(f"{i}.value={v};{i}.dispatchEvent(new Event('input'))"); press = lambda i: b.js(f"document.getElementById('{i}').click()")
    moved = await b.js("(async()=>{const c=trace.getContext('2d'),g=()=>c.getImageData(0,0,trace.width,trace.height).data.slice();const a=g();await new Promise(r=>setTimeout(r,500));const z=g();return a.some((v,i)=>v!==z[i])})()")
    check("trace moves", moved)
    await slide("bpm", 175); await asyncio.sleep(1.8); check("task: T meets P", await b.js("tasks.children[0].className==='ok'")); check("slider text", await b.js("bpmOut.textContent") == "175")
    await slide("bpm", 60); await press("hum"); await asyncio.sleep(2); await b.shot(SHOTS / "waves_hum.png"); await press("hum"); await asyncio.sleep(.3); check("task: clean hum", await b.js("tasks.children[2].className==='ok'"))
    await press("breath"); await press("finger"); await asyncio.sleep(8.6); check("task: breathing", await b.js("tasks.children[1].className==='ok'")); await b.shot(SHOTS / "waves_finger.png")
    for i in range(4): await b.js(f"parts.children[{i}].click()"); check(f"part {i} explained", len(await b.js("partText.textContent")) > 20)
    await b.js("beat.querySelector('rect[data-id=T]').dispatchEvent(new MouseEvent('click'))"); check("tap on the wave picks the part", await b.js("parts.children[2].getAttribute('aria-pressed')") == "true")
    await press("sound"); await press("move"); await press("pause"); await asyncio.sleep(.4)
    still = await b.js("(async()=>{const c=trace.getContext('2d'),g=()=>c.getImageData(0,0,trace.width,trace.height).data.slice();const a=g();await new Promise(r=>setTimeout(r,400));const z=g();return !a.some((v,i)=>v!==z[i])})()"); check("pause freezes", still); await press("sound")
    await press("toMuscle"); await asyncio.sleep(.6); check("muscle rest = 0 units", (await b.js("units.textContent")).startswith("กลุ่มเส้นใยที่ทำงาน 0 "))
    await slide("force", 6); await asyncio.sleep(2.2); check("task: soft", await b.js("tasks.children[0].className==='ok'"), await b.js("units.textContent"))
    await slide("force", 0); await asyncio.sleep(1); await press("hum"); await asyncio.sleep(1.6); check("task: fake", await b.js("tasks.children[2].className==='ok'")); await press("hum")
    y = await b.js("(()=>{squeeze.scrollIntoView({block:'center'});const r=squeeze.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")
    await b.cmd("Input.dispatchMouseEvent", type="mousePressed", x=y[0], y=y[1], button="left", clickCount=1); await asyncio.sleep(2); await b.shot(SHOTS / "waves_muscle.png")
    check("hold to squeeze: all units", await b.js("tasks.children[1].className==='ok'"), await b.js("units.textContent"))
    await b.cmd("Input.dispatchMouseEvent", type="mouseReleased", x=y[0], y=y[1], button="left", clickCount=1); await asyncio.sleep(1.2); check("release relaxes", "0%" == await b.js("forceOut.textContent"), await b.js("forceOut.textContent"))
    await b.size(1280, 800, 1, mobile=False); await asyncio.sleep(.5); await b.shot(SHOTS / "waves_muscle_desktop.png"); await press("toHeart"); await b.js("scrollTo(0,0)"); await asyncio.sleep(.6); await b.shot(SHOTS / "waves_desktop.png", full=True)
    await b.size(340, 700, 2, dark=True); await asyncio.sleep(.6); check("fits 340 px dark", await b.js(fit)); await b.shot(SHOTS / "waves_dark.png", full=True)
    log = [e for e in b.log if "favicon" not in e]; check("no errors", not log, log)   # blank.html has no icon


async def main():
    async with Browser(int(sys.argv[1]) if len(sys.argv) > 1 else 8601) as b: await model(b); await page(b)
    print("RESULT", "FAILED " + ", ".join(bad) if bad else "all passed"); sys.exit(bool(bad))

asyncio.run(main())

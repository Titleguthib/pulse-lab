"""โหมดเทียบเครื่องวัดกับกล้องจำลอง, กันจอดับ, และเปิดเว็บตอนไม่มีเน็ต"""
import asyncio, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
src = (ROOT / "tests/e2e.py").read_text("utf-8").split("async def case")[0]; ns = {"__file__": str(ROOT / "tests/e2e.py")}; exec(src, ns); y4m = ns["y4m"]   # ใช้วิดีโอนิ้วจำลองตัวเดียวกัน
SHOTS = ROOT / "tests/shots"; bad = []


def check(name, ok, got=""):
    print("PASS" if ok else "FAIL", name, got)
    if not ok: bad.append(name)


async def pairs(port, tmp):
    p = Path(tmp) / "cmp.y4m"; await asyncio.to_thread(y4m, p, 72, lead=0, sec=60)
    async with Browser(port, ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={p}"]) as b:
        await b.size(390, 844); await b.open("index.html"); await asyncio.sleep(.6); await b.shot(SHOTS / "home_light.png", full=True); view = "document.body.dataset.view"
        check("home fits 390", await b.js("document.documentElement.scrollWidth<=innerWidth"))
        await b.js("window.lock=[];window.buzz=[];navigator.wakeLock.request=async k=>{lock.push(k);return {release:async()=>lock.push(`off`)}};Navigator.prototype.vibrate=n=>buzz.push(n);0")
        await b.js("cmp.click()"); await asyncio.sleep(.2); await b.shot(SHOTS / "cmp_intro.png"); check("compare intro", await b.js(view) == "cmp"); await b.js("cmpGo.click()")
        end = await b.until(f"[`ref`,`done`,`fail`].includes({view})&&{view}", 70); check("asks for the device value first", end == "ref", end)
        check("camera result hidden until answered", "72" not in await b.js("document.body.innerText")); await b.shot(SHOTS / "cmp_ref.png")
        check("screen kept on, then released; buzz at the end", await b.js("lock.join()+buzz.join()") == "screen,off120", await b.js("lock.join()+` `+buzz.join()"))
        send = lambda v: b.js(f"document.getElementById(`ref`).value=`{v}`;document.getElementById(`ref`).dispatchEvent(new Event(`input`));refForm.requestSubmit()")
        for v in ("", "12", "72.5", "900"): await send(v); check(f"refuses value [{v}]", await b.js(view) == "ref" and "25" in await b.js("refErr.textContent"))
        await send(75); got = int(await b.js("bpm.textContent")); text = await b.js("document.getElementById(`clear`).textContent"); check("then shows both", await b.js(view) == "done" and str(75 - got) in text, text); await b.shot(SHOTS / "cmp_done.png", full=True)
        check("camera value near 72", abs(got - 72) <= 2, got)
        await b.js("document.querySelectorAll(`[name=act]`)[2].click();again.click()"); await b.until(f"{view}===`ref`", 70)
        r = await b.js("(async()=>{for(let i=0;i<=20;i++){tap.click();if(document.getElementById(`ref`).value)break;await new Promise(r=>setTimeout(r,800))}return document.getElementById(`ref`).value})()"); check("tapping every 0.8 s counts about 75", 72 <= int(r) <= 76, r)
        await b.js("refForm.requestSubmit()"); check("two pairs in the table", await b.js("pairRows.children.length") == 2, await b.js("pairSum.textContent"))
        csv = await b.js("new Promise(r=>{const o=URL.createObjectURL;URL.createObjectURL=f=>{f.text().then(r);return o(f)};HTMLAnchorElement.prototype.click=function(){window.fn=this.download};save.click()})"); rows = csv.strip().split("\n"); print("   ", rows)
        check("CSV file", rows[0].endswith("difference") and len(rows) == 3 and rows[1].split(",")[4:6] == ["75", "device"] and rows[2].split(",")[5] == "tap" and "เพิ่งขยับตัว" in rows[1])
        await b.js("document.querySelector(`[data-for=done] .stop`).click()"); check("home leaves compare mode", await b.js(view) == "home"); await b.shot(SHOTS / "cmp_home_after.png", full=True)
        await b.js("document.getElementById(`start`).click()"); await asyncio.sleep(4); await b.js("document.querySelector(`[data-for=place] .stop`).click()"); check("cancel releases the screen lock", (await b.js("lock.at(-1)")) == "off")
        check("nothing kept in storage", await b.js("localStorage.length+sessionStorage.length") == 0); check("no errors", not b.log, b.log)


async def offline(port):
    async with Browser(port) as b:
        await b.size(390, 844); await b.open(""); await b.until("navigator.serviceWorker.controller&&caches.open(`pulse-lab-v4`).then(c=>c.keys()).then(k=>k.length>=20)", 20); await asyncio.sleep(1)
        m = await b.cmd("Page.getAppManifest"); check("installable manifest", not m["errors"], m["errors"])
        await b.runner.cleanup()   # ปิดเซิร์ฟเวอร์จริง
        for page, probe in (("", "!!window.PPG&&!!window.SIGNAL"), ("waves/", "!!window.BIO&&bpmOut.textContent===`70`"), ("hand/", "!!window.Game&&goal.textContent.length>5"), ("file/", "!!window.READ"), ("waves/index.html", "document.title.length>3")):
            await b.open(page); await asyncio.sleep(.6); check(f"offline /{page}", await b.js(probe) and "ERR_" not in await b.js("document.body.innerText"), await b.js("document.title"))
        await b.open(""); await b.js("document.getElementById(`demo`).click()"); check("offline demo gives 74", abs(int(await b.until("document.body.dataset.view===`done`&&bpm.textContent", 20)) - 74) <= 2)


async def cannot(port, tmp):
    """วัดไม่ได้ในโหมดเทียบ ต้องถูกนับในตารางและไฟล์ ไม่หายไปเงียบ ๆ"""
    p = Path(tmp) / "leak.y4m"; await asyncio.to_thread(y4m, p, 72, sec=50, leak=.24)
    async with Browser(port, ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={p}"]) as b:
        await b.size(390, 844); await b.open("index.html"); await b.js("cmp.click();cmpGo.click()"); view = "document.body.dataset.view"
        end = await b.until(f"[`ref`,`done`,`fail`].includes({view})&&{view}", 90); check("light leak: no number", end == "fail", end)
        check("failed reading is counted", "วัดไม่ได้ 1 ครั้ง" in await b.js("pairSum.textContent") and "วัดไม่ได้" in await b.js("pairRows.textContent"), await b.js("pairSum.textContent")); await b.shot(SHOTS / "cmp_fail.png", full=True)
        csv = await b.js("new Promise(r=>{const o=URL.createObjectURL;URL.createObjectURL=f=>{f.text().then(r);return o(f)};HTMLAnchorElement.prototype.click=function(){};save.click()})"); check("and is in the CSV", "no_reading" in csv, csv.strip().split("\n")[-1])


async def main():
    with tempfile.TemporaryDirectory(dir=r"D:\Temp") as tmp: await asyncio.gather(pairs(8761, tmp), cannot(8781, tmp), offline(8771))
    print("RESULT", "FAILED " + ", ".join(bad) if bad else "all passed"); sys.exit(bool(bad))

asyncio.run(main())

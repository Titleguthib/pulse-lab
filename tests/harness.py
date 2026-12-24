"""เปิด Chrome แบบไม่มีหน้าต่าง + เซิร์ฟเวอร์ไฟล์ในเครื่อง เพื่อทดสอบโค้ด JS ตัวจริงของเว็บ (ppg.js / app.js)"""
import asyncio, base64, json, shutil, subprocess, tempfile, time
from pathlib import Path
from aiohttp import web, ClientSession, WSMsgType

ROOT = Path(__file__).resolve().parents[1]
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


class Browser:
    def __init__(self, port, args=()):
        self.port, self.args = port, list(args)

    async def __aenter__(self):
        app = web.Application()
        app.router.add_get("/blank.html", lambda q: web.Response(text="<!doctype html><title>t</title>", content_type="text/html"))
        for d in ("", "waves/", "hand/", "file/"):   # GitHub Pages ส่ง index.html เมื่อเปิดโฟลเดอร์
            app.router.add_get("/" + d, lambda q, d=d: web.FileResponse(ROOT / "docs" / d / "index.html"))
        app.router.add_static("/", ROOT / "docs")
        self.runner = web.AppRunner(app, access_log=None)
        await self.runner.setup()
        await web.TCPSite(self.runner, "127.0.0.1", self.port).start()
        self.dir = tempfile.mkdtemp(prefix="pulse_chrome_", dir=r"D:\Temp")
        self.proc = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={self.port+1}",
                                      f"--user-data-dir={self.dir}", "--no-first-run", "--mute-audio",
                                      "--autoplay-policy=no-user-gesture-required", *self.args, "about:blank"],
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.http = ClientSession()
        for _ in range(300):
            try:
                tabs = await (await self.http.get(f"http://127.0.0.1:{self.port+1}/json")).json()
                page = next(t for t in tabs if t["type"] == "page")
                break
            except Exception:
                await asyncio.sleep(0.1)
        self.ws = await self.http.ws_connect(page["webSocketDebuggerUrl"], max_msg_size=0)
        self.n, self.wait, self.log = 0, {}, []
        self.task = asyncio.create_task(self._read())
        for d in ("Page", "Runtime", "Log"):
            await self.cmd(d + ".enable")
        return self

    async def _read(self):
        async for m in self.ws:
            if m.type != WSMsgType.TEXT:
                break
            d = json.loads(m.data)
            if "id" in d and d["id"] in self.wait:
                self.wait.pop(d["id"]).set_result(d)
            elif d.get("method") == "Runtime.exceptionThrown":
                e = d["params"]["exceptionDetails"]
                self.log.append("EXC " + str(e.get("exception", {}).get("description", e.get("text"))))
            elif d.get("method") == "Log.entryAdded" and d["params"]["entry"]["level"] == "error":
                self.log.append("LOG " + d["params"]["entry"]["text"] + " " + d["params"]["entry"].get("url", ""))

    async def cmd(self, method, **params):
        self.n += 1
        f = self.wait[self.n] = asyncio.get_running_loop().create_future()
        await self.ws.send_json({"id": self.n, "method": method, "params": params})
        d = await asyncio.wait_for(f, 120)
        if "error" in d:
            raise RuntimeError(d["error"])
        return d["result"]

    async def js(self, expr):
        r = await self.cmd("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True, userGesture=True)
        if "exceptionDetails" in r:
            raise RuntimeError(r["exceptionDetails"].get("exception", {}).get("description"))
        return r["result"].get("value")

    async def open(self, path=""):
        await self.cmd("Page.navigate", url=f"http://127.0.0.1:{self.port}/{path}")
        for _ in range(100):
            await asyncio.sleep(0.1)
            if await self.js("document.readyState==='complete' && location.href!=='about:blank'"):
                return

    async def size(self, w, h, scale=2, dark=False, mobile=True):
        await self.cmd("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=scale, mobile=mobile)
        await self.cmd("Emulation.setEmulatedMedia", features=[{"name": "prefers-color-scheme", "value": "dark" if dark else "light"}])

    async def shot(self, path, full=False):
        r = await self.cmd("Page.captureScreenshot", format="png", captureBeyondViewport=full)
        Path(path).write_bytes(base64.b64decode(r["data"]))

    async def until(self, expr, timeout=60):
        t = time.time()
        while time.time() - t < timeout:
            v = await self.js(expr)
            if v:
                return v
            await asyncio.sleep(0.2)
        raise TimeoutError(expr)

    async def analyze(self, records, chunk=100):
        """records = [{t,r,g,b}] -> ผลจาก PPG.analyze ตัวจริง"""
        out = []
        for i in range(0, len(records), chunk):
            payload = json.dumps(records[i:i + chunk])
            out += await self.js(f"({payload}).map(d=>{{const r=PPG.analyze(d);delete r.wave;return r}})")
        return out

    async def __aexit__(self, *a):
        try:
            await asyncio.wait_for(self.cmd("Browser.close"), 3)
        except Exception:
            pass
        self.task.cancel()
        await self.ws.close()
        await self.http.close()
        try:
            self.proc.wait(5)
        except subprocess.TimeoutExpired:
            subprocess.run(["taskkill", "/PID", str(self.proc.pid), "/T", "/F"], capture_output=True)
        await self.runner.cleanup()
        shutil.rmtree(self.dir, ignore_errors=True)


def summary(err, n_all):
    import numpy as np
    e = np.asarray(err, float)
    if not len(e):
        return f"accepted 0/{n_all}"
    a = np.abs(e)
    return (f"accepted {len(e)}/{n_all} ({100*len(e)/n_all:.0f}%) | MAE {a.mean():.2f} | median {np.median(a):.2f} | "
            f"p95 {np.percentile(a,95):.2f} | max {a.max():.1f} | bias {e.mean():+.2f} | within5 {100*(a<=5).mean():.1f}%")

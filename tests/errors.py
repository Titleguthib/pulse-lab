import asyncio, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
async def main():
    async with Browser(8901) as b:
        await b.size(390, 844); await b.open("index.html")
        for n in ("NotFoundError","NotAllowedError","NotReadableError"):
            await b.js(f"navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('x','{n}'));document.getElementById('start').click()"); await asyncio.sleep(.3)
            print(n, "->", await b.js("document.body.dataset.view+' | '+failMsg.textContent+' | '+failTip.textContent"))
        await b.shot(ROOT/"tests/shots/fail.png")
        await b.js("document.querySelector('[data-for=fail] .stop').click()"); await asyncio.sleep(.5)
        await b.js("document.getAnimations().forEach(a=>{a.pause();a.currentTime=100})"); await b.shot(ROOT/"tests/shots/home_open.png")
        print(b.log)
asyncio.run(main())

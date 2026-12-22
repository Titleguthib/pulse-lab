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
        await b.shot(ROOT/"tests/shots/fail.png"); print('outside LINE, button hidden:', await b.js("outside.hidden"))
        await b.cmd('Emulation.setUserAgentOverride', userAgent='Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile Safari/537.36 Line/15.0.0')
        await b.js("navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('x','NotAllowedError'));document.getElementById('start').click()"); await asyncio.sleep(.3)
        print('inside LINE:', await b.js("outside.hidden+' '+outside.href+' '+diagText.textContent.split('\\n').pop()")); await b.shot(ROOT/"tests/shots/fail_line.png")
        await b.js("document.querySelector('[data-for=fail] .stop').click()"); await asyncio.sleep(.5)
        await b.js("document.getAnimations().forEach(a=>{a.pause();a.currentTime=100})"); await b.shot(ROOT/"tests/shots/home_open.png")
        print(b.log)
asyncio.run(main())

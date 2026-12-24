"""สร้างไอคอนและภาพตอนแชร์ลิงก์จาก icon.svg"""
import asyncio, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
D = ROOT / "docs"


async def main():
    async with Browser(8751) as b:
        await b.open("blank.html")
        for n in (192, 512):
            await b.size(n, n, 1, mobile=False); await b.js(f"document.body.innerHTML=`<img src=icon.svg style=display:block;width:{n}px;height:{n}px>`;document.body.style.margin=0;0"); await asyncio.sleep(.4); await b.shot(D / f"icon-{n}.png")
        await b.size(1200, 630, 1, mobile=False)
        await b.js("""document.body.innerHTML=`<link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Anuphan:wght@500;700&display=swap"><div style="width:1200px;height:630px;box-sizing:border-box;background:#e3203f;color:#fff;font-family:Anuphan;padding:70px 80px;position:relative;overflow:hidden">
<div style="font-size:84px;line-height:1.2;font-weight:700">ดูชีพจรตัวเอง<br>ผ่านกล้องมือถือ</div><div style="font-size:38px;margin-top:22px;font-weight:500">วางปลายนิ้ว 20 วินาที ใช้เพื่อเรียนรู้</div>
<svg viewBox="0 0 1200 200" style="position:absolute;left:0;bottom:36px;width:1200px"><path d="M0 130h180c20 0 24-20 40-20s20 20 40 20h40l16 22 30-140 34 182 20-64h60c36 0 40-44 76-44s40 44 76 44h120c20 0 24-20 40-20s20 20 40 20h40l16 22 30-140 34 182 20-64h60c36 0 40-44 76-44s40 44 76 44h60" fill="none" stroke="#fff" stroke-width="9" stroke-linejoin="round"/></svg></div>`;document.body.style.margin=0;0"""); await b.js("document.fonts.ready.then(()=>0)"); await asyncio.sleep(2); await b.shot(D / "share.png")

asyncio.run(main())

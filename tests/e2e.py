"""ทดสอบเว็บจริงทั้งเส้นทาง: วิดีโอนิ้วจำลอง -> กล้องปลอมของ Chrome -> กดปุ่ม -> อ่านผลบนจอ"""
import asyncio, json, sys, tempfile
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT

SHOTS = ROOT / "tests/shots"; SHOTS.mkdir(exist_ok=True)
W, H, FPS = 160, 120, 30


def y4m(path, bpm, sec=40, lead=2.0, depth=2.0, lift=None, dim=None, leak=0, shake=0, slow=0, FPS=FPS):
    """bpm=None = ถ่ายห้องเฉย ๆ ไม่มีนิ้ว; lift=(a,b) = ยกนิ้วช่วงนั้น"""
    rng = np.random.default_rng(7)
    gy, gx = np.mgrid[0:H, 0:W]
    glow = 1 - .18 * np.hypot((gx - 60) / W, (gy - 40) / H)
    room = rng.integers(30, 220, (6, 8, 3)).repeat(20, 0).repeat(20, 1).astype(float)
    wob = np.interp(np.arange(int(sec * FPS)) / 12, np.arange(200), np.random.default_rng(3).uniform(-1, 1, 200))
    with open(path, "wb") as f:
        f.write(f"YUV4MPEG2 W{W} H{H} F{FPS}:1 Ip A1:1 C420jpeg\n".encode())
        for i in range(int(sec * FPS)):
            s = i / FPS
            if bpm is None or s < lead or (lift and lift[0] <= s < lift[1]):
                rgb = np.roll(room, (i % 40) if bpm is None else int(rng.integers(160)), 1)
            else:
                p = (s * bpm / 60) % 1
                y = depth * (np.exp(-(((p - .15) / .09) ** 2)) + .35 * np.exp(-(((p - .45) / .12) ** 2))) + 1.5 * np.sin(1.4 * s) + slow * np.sin(2 * np.pi * .47 * s + np.sin(.6 * s))   # slow = คลื่นช้าจากกล้องปรับแสง
                rgb = np.stack([(205 - y) * glow, (42 - .4 * y) * glow, (30 - .2 * y) * glow], -1)
            if leak: rgb[:, :int(W * leak)] = 210 + rng.normal(0, 25)      # แสงห้องลอดที่ขอบ วูบวาบ
            if shake: rgb = rgb * (1 + shake * wob[i])                     # นิ้วขยับ
            if dim and s < dim: rgb = rgb * .15   # แสงแฟลชไปไม่ถึงกล้อง
            rgb = np.clip(rgb + rng.normal(0, 3, (H, W, 3)), 0, 255)
            R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
            Y = 16 + .257 * R + .504 * G + .098 * B
            U = 128 - .148 * R - .291 * G + .439 * B
            V = 128 + .439 * R - .368 * G - .071 * B
            sub = lambda c: c.reshape(H // 2, 2, W // 2, 2).mean((1, 3))
            f.write(b"FRAME\n" + b"".join(np.round(c).astype(np.uint8).tobytes() for c in (Y, sub(U), sub(V))))


async def case(name, port, tmp, bpm, **kw):
    p = Path(tmp) / f"{name}.y4m"
    await asyncio.to_thread(y4m, p, bpm, **kw)
    cam = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={p}"]
    async with Browser(port, cam) as b:
        await b.size(390, 844)
        await b.open("index.html")
        await asyncio.sleep(.5)
        await b.js("window.used={main:0,backup:0};for(const [k,f] of [['main','analyze'],['backup','backup']]){const g=PPG[f];PPG[f]=d=>{const r=g(d);if(r.ok&&r.sec>19)used[k]++;return r}};0")   # จดว่าสูตรไหนเป็นคนให้ตัวเลข
        await b.js("document.getElementById('start').click()")
        if bpm is None:
            await asyncio.sleep(12)
            v = await b.js("document.body.dataset.view+' force='+!document.getElementById('force').hidden")
            await b.shot(SHOTS / f"{name}_place.png")
            await b.js("document.getElementById('force').click()")   # ฝืนวัดทั้งที่ไม่มีนิ้ว
            await asyncio.sleep(24); end = await b.js("document.body.dataset.view+' '+document.getElementById('placeMsg').textContent")
            return name, bpm, f"{v} -> forced -> {end}", b.log
        await b.until("document.body.dataset.view==='run'", 15)
        await asyncio.sleep(9)
        live = await b.js("document.getElementById('liveBpm').textContent+' ['+meterText.textContent+' / '+runTip.textContent+']'")
        await b.shot(SHOTS / f"{name}_run.png")
        end = await b.until("['done','fail'].includes(document.body.dataset.view)&&document.body.dataset.view", 60)
        await asyncio.sleep(.4)
        await b.shot(SHOTS / f"{name}_{end}.png", full=True)
        got = await b.js("document.getElementById('bpm').textContent+' '+document.getElementById('clear').textContent+' / '+failTip.textContent")
        return name, bpm, f"{end} live={live} result={got} used={await b.js('JSON.stringify(used)')}", b.log


REC = """(async()=>{const c=document.createElement('canvas');c.width=320;c.height=240;const x=c.getContext('2d');
const st=c.captureStream(30),m=new MediaRecorder(st,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:6e6}),ch=[];m.ondataavailable=e=>ch.push(e.data);m.start();
const t0=performance.now();await new Promise(r=>{const f=()=>{const s=(performance.now()-t0)/1000,p=(s*BPM/60)%1,y=3*(Math.exp(-(((p-.15)/.09)**2))+.35*Math.exp(-(((p-.45)/.12)**2)));
x.fillStyle=`rgb(${205-y} ${42-y/2} ${30-y/3})`;x.fillRect(0,0,320,240);s<17?requestAnimationFrame(f):r()};f()});
await new Promise(r=>{m.onstop=r;m.stop()});const d=new DataTransfer();d.items.add(new File(ch,'a.webm',{type:'video/webm'}));
const i=document.getElementById('file');i.files=d.files;i.dispatchEvent(new Event('change'));return ch.reduce((a,b)=>a+b.size,0)})()"""


async def video(port, bpm):
    async with Browser(port) as b:
        await b.size(390, 844); await b.open("index.html")
        size = await b.js(REC.replace("BPM", str(bpm)))
        end = await b.until("['done','fail'].includes(document.body.dataset.view)&&document.body.dataset.view", 60)
        return "videofile", bpm, f"{size} bytes -> {end} " + await b.js("document.getElementById('bpm').textContent"), b.log


async def looks(port):
    async with Browser(port) as b:   # ไม่มีกล้อง + ตัวอย่าง + มืด + จอคอม + จอเล็ก
        await b.size(390, 844); await b.open("index.html"); await asyncio.sleep(1)
        await b.shot(SHOTS / "home_light.png")
        await b.size(390, 844, dark=True); await b.shot(SHOTS / "home_dark.png")
        await b.size(1280, 800, 1, mobile=False); await b.shot(SHOTS / "home_desktop.png", full=True)
        await b.js("document.getElementById('start').click()"); await asyncio.sleep(1)
        nocam = await b.js("document.getElementById('failMsg').textContent")
        await b.js("document.getElementById('demo').click()")
        await b.until("document.body.dataset.view==='done'", 20)
        demo = await b.js("bpm.textContent+' | '+document.getElementById('clear').textContent")
        await asyncio.sleep(.4); await b.shot(SHOTS / "demo_desktop.png")
        await b.size(340, 700, 2, dark=True); await asyncio.sleep(.4); await b.shot(SHOTS / "demo_small_dark.png")
        over = await b.js("document.documentElement.scrollWidth+'/'+innerWidth")
        return "looks", None, f"no camera: {nocam}; demo {demo}; width {over}", b.log


# กล้องปลอมไม่มีแฟลช จึงแกล้งบอกเว็บว่ามี แล้วจดว่าเว็บสั่งเปิดไฟจริงไหม
TORCH = """const P=MediaStreamTrack.prototype,g=P.getCapabilities,a=P.applyConstraints;window.lit=[];
P.getCapabilities=function(){return {...g.call(this),torch:true}};P.applyConstraints=function(c){lit.push(JSON.stringify(c));return Promise.resolve()};0"""


async def far_flash(port, tmp, torch, cams=1):
    p = Path(tmp) / f"far{port}.y4m"
    await asyncio.to_thread(y4m, p, 72, sec=45, lead=0, dim=9)
    cam = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={p}"]
    async with Browser(port, cam) as b:
        await b.size(390, 844); await b.open("index.html")
        if torch: await b.js(TORCH)
        if cams > 1:   # แกล้งว่ามีกล้องหลังสองตัว และจดว่าปุ่มเปลี่ยนกล้องขอตัวไหน
            await b.js("""const M=navigator.mediaDevices,e=M.enumerateDevices.bind(M),u=M.getUserMedia.bind(M);window.asked=[];
M.enumerateDevices=async()=>{const d=(await e()).filter(x=>x.kind===`videoinput`)[0];return [d,{kind:`videoinput`,label:`back 2`,deviceId:`second`}]};
M.getUserMedia=c=>{asked.push(c.video.deviceId?.exact||`default`);return u({video:true})};0""")
        await b.js("document.getElementById('start').click()"); await asyncio.sleep(4)
        said = await b.js("placeMsg.textContent+' / '+placeTip.textContent")
        await b.shot(SHOTS / f"far_torch{int(torch)}_cams{cams}.png")
        if cams > 1:
            await b.js("document.getElementById('swap').click()"); await asyncio.sleep(.5)
            said += " | swap asked " + await b.js("asked.join()")
        end = await b.until("['done','fail'].includes(document.body.dataset.view)&&document.body.dataset.view", 60)
        return "far_flash", 72, f"torch={torch} cams={cams} dim: {said} -> {end} " + await b.js("bpm.textContent+' reset tip: '+placeTip.textContent+' lit '+(window.lit||0)"), b.log


# แกล้งว่ากล้องล็อกแสงได้ good=True ล็อกแล้วภาพคงเดิม, False ล็อกแล้วภาพมืดลงครึ่งหนึ่ง (ต้องปลดล็อกเอง)
LOCK = """const P=MediaStreamTrack.prototype,g=P.getCapabilities,s=P.getSettings;window.lit=[];let dark=false;
P.getCapabilities=function(){return {...g.call(this),torch:true,exposureMode:[`continuous`,`manual`],exposureTime:{min:1,max:500,step:1},whiteBalanceMode:[`continuous`,`manual`]}};
P.getSettings=function(){return {...s.call(this),exposureTime:80}};
P.applyConstraints=function(c){const j=JSON.stringify(c.advanced);lit.push(j);dark=!GOOD&&j.includes(`manual`);return Promise.resolve()};
const C=CanvasRenderingContext2D.prototype,d=C.getImageData;C.getImageData=function(...a){const o=d.apply(this,a);if(dark)for(let i=0;i<o.data.length;i++)if(i%4<3)o.data[i]*=.5;return o};0"""


# จำลองมือถือหลายเลนส์: รายชื่อเลนส์ เลนส์ที่เบราว์เซอร์เปิดให้ตอนแรก เลนส์ที่มีแฟลช และเวลาที่กว่าเครื่องจะบอกว่ามีแฟลช
LENS = """const M=navigator.mediaDevices,u=M.getUserMedia.bind(M),P=MediaStreamTrack.prototype,L=LABELS;window.asked=[];window.lit=0;let cur,at;
M.enumerateDevices=async()=>L.map(l=>({kind:`videoinput`,label:l,deviceId:l}));
M.getUserMedia=c=>{cur=c.video.deviceId?.exact||FIRST;at=performance.now();asked.push(cur);return u({video:true})};
P.getSettings=()=>({deviceId:cur,width:640,height:480});P.getCapabilities=()=>TORCHES.includes(cur)&&performance.now()-at>DELAY?{torch:true}:{};
P.applyConstraints=c=>{if(JSON.stringify(c).includes(`torch`))lit++;return Promise.resolve()};0"""
ANDROID = ["camera2 2, facing back", "camera2 1, facing front", "camera2 0, facing back", "camera2 3, facing back"]
IPHONE = ["Front Camera", "Back Triple Camera", "Back Dual Wide Camera", "Back Ultra Wide Camera", "Back Camera", "Back Telephoto Camera"]


async def lens(port, tmp, name, labels, first, torches, delay):
    p = Path(tmp) / f"lens{port}.y4m"
    await asyncio.to_thread(y4m, p, 72, lead=0)
    cam = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={p}"]
    async with Browser(port, cam) as b:
        await b.size(390, 844); await b.open("index.html")
        await b.js(LENS.replace("LABELS", json.dumps(labels)).replace("FIRST", json.dumps(labels[first])).replace("TORCHES", json.dumps(torches)).replace("DELAY", str(delay)))
        await b.js("document.getElementById('start').click()")
        end = await b.until("['done','fail'].includes(document.body.dataset.view)&&document.body.dataset.view", 60)
        one = await b.js("asked.join(' > ')+' lit='+lit+' bpm='+bpm.textContent")
        await b.js("asked.length=0;document.getElementById('again').click()"); await asyncio.sleep(3)
        two = await b.js("asked.join(' > ')")
        await b.js("document.querySelector('#diag').open=true"); await b.shot(SHOTS / f"lens_{name}.png", full=True)
        return "lens " + name, 72, f"{end} {one} | again: {two} | " + (await b.js("diagText.textContent")).replace("\n", " ; "), b.log


async def lock(port, tmp, good):
    p = Path(tmp) / f"lock{port}.y4m"
    await asyncio.to_thread(y4m, p, 72, lead=0)
    cam = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={p}"]
    async with Browser(port, cam) as b:
        await b.size(390, 844); await b.open("index.html"); await b.js(LOCK.replace("GOOD", str(good).lower()))
        await b.js("document.getElementById('start').click()")
        end = await b.until("['done','fail'].includes(document.body.dataset.view)&&document.body.dataset.view", 60)
        return "lock", 72, f"good={good} -> {end} " + await b.js("bpm.textContent+' '+lit.join(' THEN ')"), b.log


async def main():
    with tempfile.TemporaryDirectory(dir=r"D:\Temp") as tmp:
        jobs = [case("slow", 8911, tmp, 52), case("rest", 8921, tmp, 78), case("fast", 8931, tmp, 124),
                case("weak", 8941, tmp, 66, depth=.6), case("lift", 8951, tmp, 88, lift=(9, 11)), case("nofinger", 8961, tmp, None), video(8971, 71), looks(8981),
                far_flash(8861, tmp, True), far_flash(8871, tmp, True, 2), far_flash(8881, tmp, False),
                case("press", 8801, tmp, 72, sec=50, depth=.03), case("leak", 8811, tmp, 72, sec=50, leak=.24), case("shake", 8821, tmp, 72, sec=50, shake=.12),
                lock(8831, tmp, True), lock(8851, tmp, False),
                lens(8711, tmp, "android", ANDROID, 0, [ANDROID[2]], 600), lens(8721, tmp, "android_torch_on_2", ANDROID, 0, [ANDROID[0]], 0),
                lens(8731, tmp, "iphone", IPHONE, 1, IPHONE[1:], 0), lens(8741, tmp, "samsung_no_torch_info", ANDROID, 0, [], 0),
                case("slowcam", 8751, tmp, 72, sec=50, FPS=8), case("slowwave", 8761, tmp, 84, sec=50, slow=5)]
        half = {"a": jobs[:8], "b": jobs[8:11], "c": jobs[11:16], "d": jobs[16:], "e": jobs[21:]}.get(sys.argv[1] if len(sys.argv) > 1 else "", jobs)   # a-e = รันทีละส่วน อย่ารันพร้อมกันเกิน 11 จอ ไม่งั้นภาพตกเฟรม
        for j in jobs:
            if j not in half: j.close()
        jobs = half
        for r in await asyncio.gather(*jobs, return_exceptions=True):
            print(r if isinstance(r, tuple) else repr(r))

asyncio.run(main())

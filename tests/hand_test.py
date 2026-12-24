"""เล่นเกมมือหุ่นยนต์ด้วยผู้เล่นจำลอง (กติกาล้วน) แล้วเล่นผ่านหน้าเว็บจริงด้วยปุ่มกด"""
import asyncio, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from harness import Browser, ROOT
SHOTS = ROOT / "tests/shots"; bad = []


def check(name, ok, got=""):
    print("PASS" if ok else "FAIL", name, got)
    if not ok: bad.append(name)


# ผู้เล่นจำลอง: ตอบสนองช้ากว่าที่เห็น 0.25 วินาที ยกเว้นด่านรับบอลที่กะจังหวะจากลูกที่กำลังตก
PLAY = """((level,bot,seed,set)=>{const g=new Game(level,seed);if(set?.thr)g.thr=set.thr;if(set?.win)g.setWindow(set.win);const seen=[];let inp={close:false,open:false};
for(let k=0;k<60*90&&g.status==='play';k++){seen.push({c:g.c,grip:g.grip,stage:g.stage,drop:g.drop,moving:g.moving});inp=bot(seen[Math.max(0,seen.length-15)],g);g.step(1/60,inp)}
return {s:g.status,why:g.why,t:+g.t.toFixed(1),caught:g.caught,self:g.self,delay:+g.delay.toFixed(3),c:+g.c.toFixed(2)}})"""
BOT = dict(
    ball="s=>({close:s.stage===0,open:s.stage===2})", idle="()=>({close:false,open:false})", mash="()=>({close:true,open:false})",
    egg="(s,g)=>({close:s.grip<.42,open:false})", noise="s=>({close:s.stage===1,open:s.stage===0&&s.c>.05})",
    catch_="(s,g)=>({close:g.drop>Game.FALL-.08-.25*g.win/1000&&g.drop<Game.FALL+.35,open:false})")


async def rules(b):
    await b.open("blank.html")
    for f in ("docs/bio.js", "docs/hand/game.js"): await b.js((ROOT / f).read_text("utf-8") + ";0")
    run = lambda lv, bot, set="null", seeds=12: b.js(f"Array.from({{length:{seeds}}},(_,i)=>{PLAY}({lv},{BOT[bot]},i+1,{set}))")
    wins = lambda r: sum(q["s"] == "win" for q in r)
    r = await run(0, "ball"); check("1 ball: player wins every time", wins(r) == 12, r[0])
    r = await run(0, "idle", seeds=4); check("1 ball: hand stays still when idle", wins(r) == 0 and all(q["c"] == 0 and q["self"] == 0 for q in r), r[0])
    r = await run(1, "egg"); check("2 egg: careful player (0.25 s late) wins", wins(r) >= 11, [q["why"] or q["t"] for q in r])
    r = await run(1, "mash", seeds=6); check("2 egg: squeezing hard breaks it", all(q["why"] == "crush" for q in r))
    r = await run(1, "idle", seeds=3); check("2 egg: doing nothing does not win", wins(r) == 0)
    r = await run(2, "noise", seeds=6); check("3 noise: cannot win with the first threshold", wins(r) == 0 and all(q["c"] > .9 or q["self"] for q in r), r[0])
    r = await run(2, "noise", "{thr:.26}"); check("3 noise: wins after raising the line", wins(r) == 12, r[0])
    r = await run(2, "noise", "{thr:.58}", 6); check("3 noise: line too high = hand never closes", wins(r) == 0)
    for w in (100, 140, 200, 300, 500):
        r = await run(3, "catch_", f"{{win:{w}}}"); n = len(r); q = dict(win=w, wins=wins(r), caught=sum(x["caught"] for x in r) / n, self=sum(x["self"] for x in r) / n, delay=round(sum(x["delay"] for x in r) / n * 1000)); print("   ", q)
        if w == 100: short = q
        if w == 200: mid = q
        if w == 500: long = q
    check("4 catch: short average = hand moves by itself, middle = steady", short["self"] > 15 and mid["self"] < 1 and short["wins"] <= 4)
    check("4 catch: longer average = slower hand", short["delay"] < mid["delay"] < long["delay"])
    check("4 catch: good player wins at 200 ms, luck does not", mid["wins"] >= 11)
    r = await run(3, "idle", "{win:200}", 6); check("4 catch: idle loses", wins(r) == 0); r = await run(3, "mash", "{win:200}", 6); check("4 catch: holding all the time loses", wins(r) == 0)


async def page(b):
    await b.size(390, 844); await b.open("hand/index.html"); await b.js("localStorage.clear()"); await b.open("hand/index.html?1"); await asyncio.sleep(.6); await b.shot(SHOTS / "hand_1.png")
    fit = "document.documentElement.scrollWidth<=innerWidth"; check("fits 390", await b.js(fit))
    check("both buttons on the first screen", await b.js("Math.max(close_=document.getElementById('close').getBoundingClientRect().bottom,0)<=innerHeight"), await b.js("document.getElementById('close').getBoundingClientRect().bottom"))
    async def mouse(kind, i):
        y = await b.js(f"(()=>{{const r=document.getElementById('{i}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}})()"); await b.cmd("Input.dispatchMouseEvent", type=kind, x=y[0], y=y[1], button="left", clickCount=1)
    async def shown(): return await b.until("!document.getElementById('result').hidden", 12)
    text = lambda i: b.js(f"document.getElementById('{i}').textContent")
    await mouse("mousePressed", "close"); await asyncio.sleep(.9); await b.shot(SHOTS / "hand_grab.png"); await mouse("mouseReleased", "close"); await asyncio.sleep(1.4)
    await mouse("mousePressed", "open"); await shown(); await mouse("mouseReleased", "open"); check("level 1 by touch", await text("verdict") == "ผ่านแล้ว"); await b.shot(SHOTS / "hand_win.png")
    await b.js("document.getElementById('next').click()"); key = lambda t, c="KeyF": b.js(f"dispatchEvent(new KeyboardEvent('{t}',{{code:'{c}'}}))")
    down = False
    for _ in range(260):   # คุมแรงบีบด้วยปุ่ม F จากเข็มบนหน้าจอ
        g = float((await b.js("needle.style.bottom")).rstrip("%") or 0); want = g < 42
        if want != down: await key("keydown" if want else "keyup"); down = want
        if _ == 60: await b.shot(SHOTS / "hand_egg.png")
        if not await b.js("document.getElementById('result').hidden"): break
        await asyncio.sleep(.04)
    await key("keyup"); check("level 2 by keyboard", await text("verdict") == "ผ่านแล้ว", await text("lesson"))
    await b.js("document.getElementById('levels').children[1].click()"); await key("keydown"); await shown(); await key("keyup"); check("egg breaks when squeezed", "แตก" in await text("lesson")); await b.shot(SHOTS / "hand_crush.png")
    await b.js("document.getElementById('levels').children[2].click()"); await asyncio.sleep(1); check("level 3 hand closes by itself", "กำเอง" in await text("goal"), await text("goal")); await b.shot(SHOTS / "hand_noise.png")
    await b.js("(()=>{const r=document.querySelector('#tune input');r.value=26;r.dispatchEvent(new Event('input'))})()"); await asyncio.sleep(.4); await key("keydown", "KeyJ"); await asyncio.sleep(.8); await key("keyup", "KeyJ"); await asyncio.sleep(3.6); await key("keydown"); await shown(); await key("keyup"); check("level 3 by raising the line", await text("verdict") == "ผ่านแล้ว")
    await b.js("document.getElementById('next').click()"); await b.js("(()=>{const r=document.querySelector('#tune input');r.value=200;r.dispatchEvent(new Event('input'))})()")
    await asyncio.sleep(2.2); await b.shot(SHOTS / "hand_catch.png"); check("level 4 runs to its end", await b.until("!document.getElementById('result').hidden", 30)); await b.shot(SHOTS / "hand_lose.png"); print("   ", await text("verdict"), "|", await text("lesson"))
    check("done marks kept after reload", (await b.js("localStorage.getItem('hand-done')")) == '["ball","egg","noise"]')
    await b.size(1280, 800, 1, mobile=False); await b.open("hand/index.html?2"); await asyncio.sleep(1.2); await b.shot(SHOTS / "hand_desktop.png", full=True)
    await b.size(340, 640, 2, dark=True); await b.open("hand/index.html?3"); await asyncio.sleep(1); check("fits 340 dark", await b.js(fit)); check("small phone 340x640: buttons on screen", await b.js("document.getElementById('close').getBoundingClientRect().bottom<=innerHeight"), await b.js("document.getElementById('close').getBoundingClientRect().bottom")); await b.shot(SHOTS / "hand_dark.png")
    log = [e for e in b.log if "favicon" not in e]; check("no errors", not log, log)


async def main():
    async with Browser(int(sys.argv[1]) if len(sys.argv) > 1 else 8641) as b: await rules(b); await page(b)
    print("RESULT", "FAILED " + ", ".join(bad) if bad else "all passed"); sys.exit(bool(bad))

asyncio.run(main())

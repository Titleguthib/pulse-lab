// หน้าจอและกล้อง ส่วนการคำนวณอยู่ใน ppg.js
(() => {
  "use strict";
  const $ = id => document.getElementById(id), body = document.body, video = $("cam");
  const NEED = 20, MAX = 40, SETTLE = 1000, TYPICAL_ERR = 5;
  const calm = matchMedia("(prefers-reduced-motion:reduce)");
  const probe = document.createElement("canvas"); probe.width = 64; probe.height = 48;
  const pctx = probe.getContext("2d", { willReadFrequently: true });

  let run = null;            // รอบที่กำลังวัด
  const results = [];        // เก็บในหน่วยความจำเท่านั้น
  let camIds = [], camAt = -1;
  let compare = false, pending = null; // โหมดเทียบเครื่องวัด: ซ่อนผลไว้จนกว่าจะใส่ค่าจากเครื่อง
  const pairs = [];          // คู่ที่เทียบแล้ว เก็บในหน่วยความจำเท่านั้น
  let info = {};             // ข้อมูลเครื่องของรอบล่าสุด แสดงให้ผู้ใช้คัดลอกเอง ไม่ส่งออก

  const view = v => { body.dataset.view = v; $("live").hidden = v !== "run"; if (v === "home") $("arc").style.strokeDasharray = "0 100"; };
  const say = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  const newData = () => ({ t: [], r: [], g: [], b: [], k: [] }); // k = สัดส่วนแสงที่ลอดเข้ามา

  // ---------- อ่านหนึ่งเฟรม ----------
  function readFrame() {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w) return null;
    pctx.imageSmoothingQuality = "medium";
    pctx.drawImage(video, w * .15, h * .15, w * .7, h * .7, 0, 0, 64, 48);
    const p = pctx.getImageData(0, 0, 64, 48).data, n = p.length / 4;
    let r = 0, g = 0, b = 0, rr = 0, k = 0;
    for (let i = 0; i < p.length; i += 4) { r += p[i]; g += p[i + 1]; b += p[i + 2]; rr += p[i] * p[i]; if (p[i] > 60 && p[i + 1] > .75 * p[i]) k++; }
    r /= n; g /= n; b /= n;
    const uneven = Math.sqrt(Math.max(0, rr / n - r * r)) / (r || 1);
    const red = r / (r + g + b || 1);
    return { r, g, b, k: k / n, part: red > .4 && k / n > .03, finger: r > 50 && red > .5 && uneven < .35, maybe: r > 25 && red > .4 && uneven < .5, dark: r + g + b < 60, dim: r + g + b < 60 || (r <= 50 && red > .4) };
  }

  function eachFrame(me, fn) {
    let last = -1;
    const tick = (now, meta) => {
      if (run !== me) return;
      const t = meta ? (me.file ? meta.mediaTime * 1000 : meta.captureTime ?? now) : me.file ? video.currentTime * 1000 : now;
      if (t > last) { last = t; const f = readFrame(); if (f) fn(t, f); }
      if (run === me) next();
    };
    const next = () => video.requestVideoFrameCallback ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(n => tick(n));
    next();
  }

  // ---------- เริ่มและหยุด ----------
  function stop() {
    if (!run) return;
    clearInterval(run.timer);
    run.stream?.getTracks().forEach(t => t.stop()); // ปิดไฟแฟลชไปด้วย
    run.wake?.release().catch(() => {});
    if (run.url) URL.revokeObjectURL(run.url);
    video.pause(); video.srcObject = null; video.removeAttribute("src");
    $("lens").style.transform = "";
    run = null;
  }
  const home = () => { stop(); compare = false; pending = null; view("home"); };
  // กันจอดับระหว่างวัด เครื่องที่ไม่รองรับก็วัดได้ตามเดิม
  async function awake(me) { try { me.wake = await navigator.wakeLock.request("screen"); if (run !== me) me.wake.release(); } catch { /* ไม่รองรับหรือแบตต่ำ */ } }
  function fail(msg, tip) { if (run && !run.file && !run.demo) report(run, tip); if (compare && run?.key !== undefined) { pairs.push({ at: new Date(), act: "", bpm: null, ref: null }); drawPairs(); } stop(); say("failMsg", msg); say("failTip", tip); view("fail"); }

  // ---------- เลือกเลนส์และเปิดแฟลช ----------
  const CLOSED = "เปิดลิงก์นี้ใน Chrome หรือ Safari แล้วกดอนุญาตให้ใช้กล้อง ถ้ายังไม่ได้ ให้ถ่ายวิดีโอนิ้วแตะกล้องพร้อมเปิดแฟลช 25 วินาที แล้วเลือกวิดีโอจากหน้าแรก";
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let goodCam = null; // เลนส์ที่เลือกไว้แล้วในรอบนี้ ครั้งต่อไปไม่ต้องหาใหม่

  async function open(me, id) {
    me.stream?.getTracks().forEach(t => t.stop()); // มือถือหลายรุ่นเปิดสองเลนส์พร้อมกันไม่ได้
    if (!navigator.mediaDevices?.getUserMedia) throw { name: "Unsupported" };
    const size = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: id ? { ...size, deviceId: { exact: id } } : { ...size, facingMode: { ideal: "environment" } } });
    if (run !== me) { stream.getTracks().forEach(t => t.stop()); throw { name: "Stopped" }; }
    me.stream = stream;
    video.srcObject = stream;
    await video.play().catch(() => {});
    return stream.getVideoTracks()[0];
  }

  // เบราว์เซอร์อาจเปิดเลนส์มุมกว้างหรือเลนส์รวมที่สลับเองเมื่อมีของมาใกล้ จึงเรียงให้เลนส์หลักมาก่อน
  // Android: "camera2 0, facing back" เลขน้อยสุดมักเป็นเลนส์หลัก; iPhone: "Back Camera" ชื่อสั้นสุดคือเลนส์เดี่ยวปกติ
  async function listCams() {
    const all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput");
    return all.map(d => {
      let face = [];
      try { face = d.getCapabilities?.().facingMode || []; } catch { /* บางเบราว์เซอร์ไม่บอก */ }
      const label = d.label || "", front = face.includes("user") || /front|user|หน้า/i.test(label), n = /camera2?\s*(\d+)/i.exec(label);
      const back = !front && (face.includes("environment") || /back|rear|environment|หลัง/i.test(label));
      const odd = /ultra|tele|triple|dual|macro|depth|อัลตร้า|เทเล|มาโคร/i.test(label);
      return { id: d.deviceId, label, front, back, rank: (odd ? 1000 : 0) + (n ? +n[1] : label.length) };
    });
  }

  // บางเครื่องบอกว่ามีแฟลชหลังเปิดกล้องไปแล้วครู่หนึ่ง ถามครั้งเดียวจะพลาด
  async function hasTorch(track) {
    for (let i = 0; i < 12; i++) {
      try { if (track.getCapabilities?.().torch) return true; } catch { return false; }
      if (!track.getCapabilities) return false;
      await wait(100);
    }
    return false;
  }

  async function pickLens(me, track) {
    const backs = me.cams.filter(c => c.back).sort((p, q) => p.rank - q.rank);
    if (backs.length < 2) return track;
    const here = track.getSettings?.().deviceId;
    let at = here;
    for (const c of backs.slice(0, 3)) {
      if (c.id !== at) { try { track = await open(me, c.id); at = c.id; } catch (e) { if (e.name === "Stopped") throw e; at = null; continue; } }
      if (await hasTorch(track)) { goodCam = c.id; return track; }
      if (run !== me) throw { name: "Stopped" };
    }
    goodCam = backs[0].id;
    if (at !== backs[0].id) track = await open(me, backs[0].id).catch(e => { if (e.name === "Stopped") throw e; return open(me, here); });
    return track;
  }

  async function start(deviceId) {
    stop();
    const me = run = { data: newData(), since: 0, lost: 0 };
    awake(me);
    say("placeMsg", "กำลังเปิดกล้องและแฟลช");
    say("placeTip", "ถ้ามือถือถามเรื่องกล้อง ให้กดอนุญาต");
    $("force").hidden = $("swap").hidden = $("outside").hidden = true;
    view("place");
    info = { result: "กำลังวัด" };
    const known = goodCam;
    let track;
    try {
      track = await open(me, deviceId || known);
      me.cams = await listCams().catch(() => []);
      if (!deviceId && !known) track = await pickLens(me, track);
    } catch (e) {
      if (run !== me) return;
      if (known && !deviceId) { goodCam = null; return start(); }
      info.result = `เปิดกล้องไม่ได้ (${e.name})`;
      if (e.name === "NotFoundError") return fail("ไม่พบกล้อง", "เปิดหน้านี้บนมือถือ หรือเลือกวิดีโอนิ้วแตะกล้องที่ถ่ายไว้จากหน้าแรก");
      if (e.name === "NotReadableError") return fail("แอปอื่นกำลังใช้กล้องอยู่", "ปิดแอปนั้นแล้วกดลองใหม่");
      $("outside").hidden = !/\bLine\//.test(navigator.userAgent); // ลิงก์ที่เปิดจากแชต LINE
      return fail("เปิดกล้องไม่ได้", CLOSED);
    }
    me.torch = await hasTorch(track);
    if (run !== me) return;
    // บางเครื่องไม่บอกว่ามีแฟลชทั้งที่มี จึงลองสั่งเปิดเสมอ
    try { await track.applyConstraints({ advanced: [{ torch: true }] }); me.blind = !me.torch; } catch { me.torch = false; }
    if (run !== me) return;
    const now = track.getSettings?.() || {};
    camIds = me.cams.filter(c => !c.front).map(c => c.id);
    camAt = camIds.indexOf(now.deviceId);
    $("swap").hidden = camIds.length < 2;
    Object.assign(info, { cams: me.cams.map(c => c.label + (c.id === now.deviceId ? " (ใช้ตัวนี้)" : "")), torch: me.torch ? "สั่งเปิดได้" : "เครื่องไม่บอกว่ามี ลองสั่งแล้ว", size: `${now.width}×${now.height}` });
    me.tip = me.torch ? "ภาพในวงกลมควรกลายเป็นสีแดงทั้งวง" : "ถ้าแฟลชไม่ติด ให้หันกล้องเข้าหาแสงสว่าง แล้ววางนิ้วปิดกล้อง";
    say("placeMsg", "วางนิ้วปิดกล้องกับแฟลช"); say("placeTip", me.tip);
    me.t0 = performance.now();
    eachFrame(me, (t, f) => onFrame(me, t, f));
  }

  function onFrame(me, t, f) {
    const ok = f.finger || (me.forced && f.maybe); // กดฝืนได้ แต่ภาพต้องออกแดงและเรียบพอ
    if (body.dataset.view === "place") {
      if (!ok) {
        me.since = 0;
        if (performance.now() - me.t0 > 8000) $("force").hidden = false;
        me.dim = f.dim ? me.dim || t : 0;
        const far = me.torch && me.dim && t - me.dim > 1200; // ไฟติดแล้วแต่ภาพยังมืด = แฟลชอยู่ห่างกล้อง หรือนิ้วไม่ได้แตะแฟลช
        const lost = !f.dim && !f.part && performance.now() - me.t0 > 6000; // เห็นห้องอยู่ = นิ้วปิดเลนส์ผิดตัว
        say("placeTip", lost ? "มือถือหลายเลนส์ใช้แค่เลนส์เดียว ลองเลื่อนนิ้วไปทีละเลนส์จนภาพเป็นสีแดง" : far ? `วางนิ้วแนวยาวให้แตะทั้งกล้องและแฟลช${$("swap").hidden ? "" : " หรือกดเปลี่ยนกล้อง"}` : me.tip);
        if (far) say("placeMsg", "แสงแฟลชยังไปไม่ถึงกล้อง");
        else if (f.dark && !me.torch) say("placeMsg", "มืดไป หาที่สว่างกว่านี้");
        else if (me.forced) say("placeMsg", "ยังไม่เห็นนิ้วบนกล้อง ลองเลื่อนนิ้ว");
        else if (f.part) say("placeMsg", "ยังมีแสงลอด เลื่อนนิ้วให้ปิดกล้องมิด");
        else say("placeMsg", me.slipped ? "นิ้วขยับออก วางใหม่อีกครั้ง" : "วางนิ้วปิดกล้องกับแฟลช");
        return;
      }
      me.since ||= t;
      me.dim = 0;
      say("placeMsg", "ใช่เลย ค้างไว้"); say("placeTip", me.tip);
      if (t - me.since > 800) begin(me, t + SETTLE); // รอให้กล้องปรับแสงเสร็จก่อนเก็บ
      return;
    }
    if (!ok) {
      me.lost ||= t;
      if (t - me.lost > 400) { me.slipped = true; me.since = 0; me.t0 = performance.now(); clearInterval(me.timer); unlock(me, t); view("place"); }
      return;
    }
    me.lost = 0;
    if (t < me.from) return;
    if (!me.lock && !me.noLock) return void lock(me, f);
    if (me.lock === "wait") return;
    if (me.lock === "set") { me.lock = "check"; me.lockAt = t; me.from = t + 500; return; }
    if (me.lock === "check") {
      me.lock = "on";
      const now = f.r + f.g + f.b;
      if (now < .75 * me.before || now > 1.33 * me.before) { unlock(me, t); me.from = t + SETTLE; return; } // ล็อกแล้วภาพเปลี่ยนไปมาก ให้กล้องปรับเองตามเดิม
    }
    push(me, t, f);
  }

  // ---------- ล็อกความสว่างกล้อง ----------
  // กล้องที่ปรับแสงเองอาจไล่ตามชีพจรจนคลื่นเล็กลง จึงขอให้ค้างค่าเดิมไว้ระหว่างวัด เครื่องที่สั่งไม่ได้ก็วัดแบบเดิม
  const light = me => me.torch || me.blind ? [{ torch: true }] : []; // คำสั่งใหม่ทับของเก่าทั้งหมด จึงต้องสั่งเปิดไฟซ้ำทุกครั้ง
  async function lock(me, f) {
    me.lock = "wait"; me.before = f.r + f.g + f.b;
    let ok = false;
    try {
      const tr = me.stream.getVideoTracks()[0], can = tr.getCapabilities?.() || {}, now = tr.getSettings?.() || {}, sets = [];
      const keep = (...names) => Object.fromEntries(names.filter(n => can[n] && now[n]).map(n => [n, now[n]]));
      if (can.exposureMode?.includes("manual")) sets.push({ exposureMode: "manual", ...keep("exposureTime", "iso") });
      if (can.whiteBalanceMode?.includes("manual")) sets.push({ whiteBalanceMode: "manual", ...keep("colorTemperature") });
      if (sets.length) {
        me.touched = true;
        await Promise.race([tr.applyConstraints({ advanced: [...light(me), ...sets] }), new Promise((_, no) => setTimeout(no, 1500))]);
        ok = true;
      }
    } catch { /* สั่งไม่ได้ ใช้แบบเดิม */ }
    if (run !== me || me.lock !== "wait") return;
    if (ok) me.lock = "set"; else unlock(me, 0);
  }
  function unlock(me, t) {
    if (!me.lock) return;
    if (!me.lockAt || t - me.lockAt < 1500) me.noLock = true; // เพี้ยนทันทีหลังล็อก = เครื่องนี้ไม่ควรล็อก
    me.lock = null; me.lockAt = 0;
    if (!me.touched) return;
    me.touched = false;
    try {
      const tr = me.stream.getVideoTracks()[0], can = tr.getCapabilities?.() || {};
      const auto = ["exposureMode", "whiteBalanceMode"].filter(n => can[n]?.includes("continuous")).map(n => ({ [n]: "continuous" }));
      tr.applyConstraints({ advanced: [...light(me), ...auto] }).catch(() => {});
    } catch { /* กล้องปิดไปแล้ว */ }
  }

  function push(me, t, f) {
    const d = me.data;
    d.t.push(t); d.r.push(f.r); d.g.push(f.g); d.b.push(f.b); d.k.push(f.k || 0);
  }
  const seconds = d => d.t.length > 1 ? (d.t.at(-1) - d.t[0]) / 1000 : 0;
  function tail(d, sec) {
    const from = d.t.at(-1) - sec * 1000, i = Math.max(0, d.t.findIndex(t => t >= from));
    return { t: d.t.slice(i), r: d.r.slice(i), g: d.g.slice(i), b: d.b.slice(i), k: d.k.slice(i) };
  }

  function slice(d, a, b) {
    const keep = d.t.map((t, i) => i).filter(i => d.t[i] >= d.t[0] + a * 1000 && d.t[i] < d.t[0] + b * 1000);
    return Object.fromEntries(Object.entries(d).map(([c, v]) => [c, keep.map(i => v[i])]));
  }

  function begin(me, from) {
    me.data = newData(); me.from = from; me.lost = 0; me.ch = null; me.shown = me.key = ""; me.same = me.level = 0; me.why = {}; me.hits = [];
    $("meter").hidden = !!me.file; meter(0);
    say("runMsg", me.demo ? "ตัวอย่างจากสัญญาณจำลอง" : me.file ? "กำลังอ่านวิดีโอ" : "ค้างนิ้วไว้นิ่ง ๆ");
    say("runTip", me.demo ? "ไม่ใช่ชีพจรของคุณ" : me.file ? "ใช้เวลาเท่าความยาววิดีโอ" : "แตะเบา ๆ พอปิดกล้อง ไม่ต้องกดแรง");
    say("liveBpm", "--");
    view("run");
    clearInterval(me.timer);
    let n = 0;
    me.timer = setInterval(() => { if (run === me) step(me, n++); }, 66);
  }

  function step(me, n) {
    const sec = seconds(me.data);
    const part = me.file ? video.currentTime / (video.duration || 1) : sec / NEED;
    $("arc").style.strokeDasharray = `${Math.min(100, part * 100)} 100`;
    if (sec < 1) return drawWave(null);
    const live = tail(me.data, 7);
    drawWave(PPG.pulseWave(live.t, live[me.ch || (Math.max(...live.r) - Math.min(...live.r) > .05 ? "r" : "g")]));
    if (n % 8 === 0 && sec >= 5) {
      const a = PPG.analyze(tail(me.data, 12));
      if (a.channel) me.ch = a.channel;
      say("liveBpm", a.ok ? String(Math.round(a.bpm)) : "--");
      if (!me.file) guide(me, SIGNAL.check(tail(me.data, 6)));
    }
    if (me.file || sec < NEED || n % 15) return;
    const last = tail(me.data, NEED), res = PPG.analyze(last);
    if (res.ok) return finish(me, last, res);
    const alt = steady(me, last);
    if (alt) return finish(me, last, alt);
    if (sec < MAX) return say("runMsg", me.level === 3 ? "ดีแล้ว ค้างไว้อีกนิด" : "ขออีกนิด สัญญาณยังไม่นิ่ง");
    explain(res, me);
  }

  // สูตรหลักยังไม่ยอมให้ตัวเลข จึงถามสูตรสำรอง ต้องได้ค่าใกล้กัน 3 ครั้งติด
  function steady(me, d) {
    const r = PPG.backup(d);
    me.hits = r.ok ? [...me.hits, r.bpm].slice(-3) : [];
    return me.hits.length === 3 && Math.max(...me.hits) - Math.min(...me.hits) <= 4 ? { ...r, alt: true } : null;
  }

  // ---------- แถบคุณภาพสัญญาณ ----------
  const TIPS = {
    good: "ดีแล้ว ค้างท่านี้ไว้",
    leak: "มีแสงลอดเข้ากล้อง เลื่อนนิ้วให้ปิดเลนส์มิด",
    move: "ภาพแกว่ง วางมือบนโต๊ะแล้วอยู่นิ่ง ๆ",
    weak: "คลื่นยังเบา ลองแตะเบาลง ถ้ามือเย็นให้ถูมือก่อน",
    vague: "ลองขยับนิ้วทีละนิด แล้วค้างไว้เมื่อแถบเต็ม",
  };
  function meter(level) {
    $("meter").dataset.level = level;
    say("meterText", ["กำลังหาสัญญาณ", "สัญญาณอ่อน", "เกือบชัดแล้ว", "สัญญาณชัด"][level]);
  }
  function guide(me, q) {
    meter(me.level = q.level);
    if (me.demo || !q.level) return;
    const key = q.level === 3 ? "good" : q.why || "vague";
    if (key !== "good") me.why[key] = (me.why[key] || 0) + 1;
    me.same = key === me.key ? me.same + 1 : 1; me.key = key;
    if (me.same >= 3 && me.shown !== key) { me.shown = key; say("runTip", TIPS[key]); } // รอให้ซ้ำก่อน ข้อความจะได้ไม่กะพริบ
  }
  // สาเหตุที่เจอบ่อยพอระหว่างวัด ถ้าไม่ชัดก็ไม่เดา
  function mainCause(me) {
    const all = Object.entries(me?.why || {}), total = all.reduce((s, [, n]) => s + n, 0);
    const [key, n] = all.filter(([k]) => k !== "vague").sort((a, b) => b[1] - a[1])[0] || [];
    return n >= 5 && n >= total * .4 ? key : null;
  }

  function explain(res, me) {
    if (me?.stream && res.reason === "short") return fail("ครั้งนี้วัดไม่ได้", "กล้องส่งภาพมาช้าเกินไป ปิดแอปอื่น ปิดโหมดประหยัดแบตเตอรี่ แล้วลองใหม่");
    const why = {
      leak: "มีแสงจากข้างนอกลอดเข้ากล้อง เลื่อนนิ้วให้ปิดเลนส์มิด ภาพควรเป็นสีแดงทั้งวง",
      move: "ภาพแกว่งระหว่างวัด น่าจะเพราะนิ้วขยับ วางมือและมือถือบนโต๊ะแล้วลองใหม่",
      weak: "คลื่นชีพจรเบามาก อาจเพราะกดแรงไป มือเย็น หรือแสงแฟลชไปไม่ถึงกล้อง ลองแตะเบาลง ถูมือให้อุ่น และวางนิ้วแนวยาวให้แตะแฟลชด้วย",
    }[mainCause(me)];
    if (why) return fail("ครั้งนี้วัดไม่ได้", why);
    const tips = {
      flat: "กล้องมองไม่เห็นความเปลี่ยนแปลงของแสง ลองแตะเบาลง หรือเลื่อนนิ้วให้แฟลชส่องผ่าน",
      short: "ได้ภาพนิ้วแตะกล้องสั้นไป ต้องต่อเนื่องอย่างน้อย 10 วินาที",
      unstable: "ชีพจรที่จับได้ระหว่างวัดไม่คงที่ วางมือบนโต๊ะ อยู่นิ่ง ๆ แล้วลองใหม่",
    };
    fail("ครั้งนี้วัดไม่ได้", tips[res.reason] || "สัญญาณไม่ชัดพอ จึงไม่แสดงตัวเลข ลองวางมือบนโต๊ะ แตะเบาลง และอุ่นมือถ้ามือเย็น ถ้าแฟลชอยู่ห่างกล้อง ให้วางนิ้วแนวยาวแตะทั้งสองจุด");
  }

  // ---------- ข้อมูลเครื่อง ----------
  // ไม่มีตัวเลขชีพจรในนี้ ผู้ใช้เห็นข้อความทั้งหมดก่อนคัดลอก
  async function report(me, result) {
    const d = me.data, sec = seconds(d), q = d.t.length > 1 ? SIGNAL.check(tail(d, 6)) : null, i = info;
    const lens = d.t.length ? ["r", "g", "b"].map(c => Math.round(d[c].at(-1))).join("/") : "-";
    const lock = !me.lock ? (me.noLock ? "ใช้ไม่ได้" : "ยังไม่ได้ลอง") : "ล็อกแล้ว";
    let model = "";
    try { const h = await navigator.userAgentData?.getHighEntropyValues(["model", "platformVersion"]); if (h) model = `${h.model} ${h.platform} ${h.platformVersion}`; } catch { /* เบราว์เซอร์ไม่บอก */ }
    say("diagText", [
      `รุ่น: ${model || "เบราว์เซอร์ไม่บอก พิมพ์เพิ่มเอง"}`, `เบราว์เซอร์: ${navigator.userAgent}`,
      `กล้อง: ${(i.cams || []).join(" | ") || "-"}`, `แฟลช: ${i.torch || "-"}`, `ล็อกแสง: ${lock}`,
      `ภาพ: ${i.size || "-"} ${sec > 1 ? (d.t.length / sec).toFixed(1) : "-"} เฟรม/วินาที`,
      `สัญญาณ: ${q ? `${q.level} ขีด คลื่น ${(q.size * 100 || 0).toFixed(2)}% แกว่ง ${(q.move * 100 || 0).toFixed(1)}% แสงลอด ${(q.leak * 100 || 0).toFixed(1)}%` : "-"} สี ${lens}`,
      `ผล: ${i.result === "กำลังวัด" ? result : i.result}`,
    ].join("\n"));
    $("diag").hidden = false;
  }
  $("copy").onclick = async () => {
    try { await navigator.clipboard.writeText($("diagText").textContent); say("copy", "คัดลอกแล้ว"); }
    catch { getSelection().selectAllChildren($("diagText")); say("copy", "เลือกข้อความไว้แล้ว กดคัดลอกเอง"); }
    setTimeout(() => say("copy", "คัดลอก"), 3000);
  };

  // ---------- คลื่นสด ----------
  const wave = $("wave"), wctx = wave.getContext("2d");
  let amp = 0;
  function drawWave(w) {
    const S = wave.clientWidth, k = devicePixelRatio || 1;
    if (wave.width !== Math.round(S * k)) wave.width = wave.height = Math.round(S * k);
    wctx.setTransform(k, 0, 0, k, 0, 0);
    wctx.clearRect(0, 0, S, S);
    if (!w) return;
    const n = Math.min(w.length, 5 * PPG.CFG.fs), s = w.subarray(w.length - n);
    const top = Math.max(...s.map(Math.abs)) || 1;
    amp = amp ? amp * .8 + top * .2 : top;
    const mid = S * .64, H = S * .15, X = i => S - ((n - 1 - i) / (5 * PPG.CFG.fs)) * S, Y = v => mid - Math.max(-1.3, Math.min(1.3, v / amp)) * H;
    wctx.beginPath();
    for (let i = 0; i < n; i += 2) wctx.lineTo(X(i), Y(s[i]));
    wctx.lineWidth = Math.max(3, S * .013); wctx.lineJoin = wctx.lineCap = "round"; wctx.strokeStyle = "#fff";
    wctx.stroke();
    if (!calm.matches) $("lens").style.transform = `scale(${(1 + .025 * Math.max(-1, Math.min(1, s[n - 1] / amp))).toFixed(4)})`;
  }

  // ---------- ผล ----------
  function finish(me, data, res) {
    if (!me.file && !me.demo) navigator.vibrate?.(120);
    const demo = me.demo, beat = PPG.oneBeat(data, res);
    if (me.stream) { report(me, res.alt ? "วัดได้ด้วยสูตรสำรอง" : "วัดได้"); goodCam = camIds[camAt] || goodCam; }
    stop();
    say("bpm", String(Math.round(res.bpm)));
    say("clear", demo ? "ตัวอย่างจากสัญญาณจำลอง ไม่ใช่ชีพจรของคุณ" : `${res.alt ? "สัญญาณไม่ค่อยชัด แต่คำนวณได้ใกล้กัน 3 ครั้งติด" : "สัญญาณชัด"} ลองวัดซ้ำอีกครั้ง ถ้าได้ใกล้กันจึงค่อยเชื่อ`);
    say("again", demo ? "วัดของจริง" : compare ? "วัดคู่ถัดไป" : "วัดอีกครั้งเพื่อเทียบ");
    document.querySelector("fieldset").hidden = demo;
    const cmp = compare && me.stream;
    if (cmp) pending = { bpm: res.bpm, alt: !!res.alt, at: new Date() };
    else if (!demo) {
      results.push({ bpm: res.bpm, act: document.querySelector("[name=act]:checked").value, at: new Date() });
      drawLog();
    }
    if (cmp) askRef(); else view("done");
    lastBeat = beat && { ...beat, bpm: res.bpm };
    drawBeat();
    $("panel").scrollIntoView({ block: "nearest" });
  }

  let lastBeat = null;
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text) e.textContent = text; return e; };
  function drawBeat() {
    const svg = $("beat"), W = svg.clientWidth, H = 230, b = lastBeat;
    if (!W || !b) return svg.replaceChildren();
    const lo = Math.min(...b.y), hi = Math.max(...b.y), n = b.y.length;
    const X = i => 4 + (i / (n - 1)) * (W - 8), Y = v => H - 34 - ((v - lo) / (hi - lo || 1)) * (H - 84);
    const path = b.y.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join("");
    const px = X(b.peak), base = H - 34;
    let up = b.peak; while (up > 0 && b.y[up - 1] < b.y[up]) up--;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.replaceChildren(
      el("path", { class: "area", d: `${path}L${X(n - 1)} ${base}L${X(0)} ${base}Z` }),
      el("path", { class: "ln", d: path }),
      el("circle", { class: "dot", cx: px, cy: Y(b.y[b.peak]), r: 8 }),
      el("text", { x: px, y: 22, "text-anchor": "middle" }, "เลือดเต็มปลายนิ้ว"),
      el("line", { class: "tick", x1: X(up), x2: X(up), y1: Y(b.y[up]), y2: base + 8 }),
      el("text", { x: Math.max(X(up), 44), y: H - 8, "text-anchor": "middle" }, "หัวใจบีบ"),
      el("text", { x: W - 4, y: H - 8, "text-anchor": "end" }, "เลือดไหลกลับ รอจังหวะถัดไป"),
    );
    say("beatNote", `หนึ่งจังหวะของหัวใจ ยาว ${(60 / b.bpm).toFixed(2)} วินาที เฉลี่ยจาก ${b.count} จังหวะ`);
  }
  new ResizeObserver(drawBeat).observe($("beat"));

  function drawLog() {
    $("log").hidden = !results.length;
    const items = results.map(r => {
      const li = document.createElement("li"), name = document.createElement("span"), bar = document.createElement("i");
      name.textContent = r.act;
      bar.textContent = `${Math.round(r.bpm)} ครั้ง/นาที`;
      bar.style.width = `max(8.4em,${Math.min(100, r.bpm / 1.8)}%)`;
      li.append(name, bar);
      return li;
    });
    if (results.length > 1) {
      const [a, b] = results.slice(-2), d = Math.round(b.bpm) - Math.round(a.bpm), li = document.createElement("li"), p = document.createElement("p");
      p.style.gridColumn = "1/-1";
      p.textContent = Math.abs(d) <= TYPICAL_ERR ? `สองครั้งล่าสุดใกล้กัน เฉลี่ย ${Math.round((a.bpm + b.bpm) / 2)} ครั้ง/นาที` : `ครั้งล่าสุด${d > 0 ? "เร็วขึ้น" : "ช้าลง"} ${Math.abs(d)} ครั้ง/นาที`;
      li.append(p); items.push(li);
    }
    $("rows").replaceChildren(...items);
  }

  // ---------- เทียบกับเครื่องวัด ----------
  let taps = [];
  function askRef() { taps = []; $("ref").value = ""; say("refErr", ""); say("tap", "ไม่มีเครื่อง แตะตรงนี้ตามชีพจรที่ข้อมือ"); view("ref"); }
  // นับจากช่วงเวลาระหว่างแตะครั้งแรกถึงครั้งสุดท้าย
  $("tap").onclick = e => {
    const now = e.timeStamp;
    if (taps.length && now - taps.at(-1) > 3000) taps = [];
    taps.push(now);
    const sec = (now - taps[0]) / 1000;
    if (sec < 15) return say("tap", `แตะตามไปเรื่อย ๆ อีก ${Math.ceil(15 - sec)} วินาที`);
    $("ref").value = Math.round(60 * (taps.length - 1) / sec); $("ref").dataset.how = "tap";
    say("tap", `แตะได้ ${taps.length} ครั้ง กดดูเฉลยได้เลย`); taps = [];
  };
  $("ref").oninput = () => { $("ref").dataset.how = "device"; };
  $("refForm").onsubmit = e => {
    e.preventDefault();
    const v = +$("ref").value;
    if (!Number.isInteger(v) || v < 25 || v > 240) { say("refErr", "ใส่ตัวเลข 25 ถึง 240"); $("ref").focus(); return; }
    const p = { ...pending, ref: v, how: $("ref").dataset.how || "device", act: document.querySelector("[name=act]:checked").value }, d = Math.round(p.bpm) - v;
    pairs.push(p); pending = null; drawPairs();
    say("clear", d ? `กล้องได้${d > 0 ? "มากกว่า" : "น้อยกว่า"}${p.how === "tap" ? "ที่คุณนับ" : "เครื่องวัด"} ${Math.abs(d)} ครั้ง/นาที` : `ตรงกับ${p.how === "tap" ? "ที่คุณนับ" : "เครื่องวัด"}`);
    view("done"); drawBeat();
  };
  $("skip").onclick = () => { pending = null; start(); };
  function drawPairs() {
    const ok = pairs.filter(p => p.ref), diff = ok.map(p => Math.round(p.bpm) - p.ref), failed = pairs.length - ok.length;
    $("pairs").hidden = !pairs.length;
    const row = (p, i) => { const tr = document.createElement("tr"), d = p.ref ? Math.round(p.bpm) - p.ref : null; for (const t of [i + 1, p.ref ? Math.round(p.bpm) : "วัดไม่ได้", p.ref ?? "–", d === null ? "–" : d > 0 ? `+${d}` : `${d}`.replace("-", "−")]) { const td = document.createElement("td"); td.textContent = t; tr.append(td); } return tr; };
    $("pairRows").replaceChildren(...pairs.map(row));
    const mean = diff.reduce((s, d) => s + Math.abs(d), 0) / (diff.length || 1);
    say("pairSum", `${ok.length ? `${ok.length} คู่ ต่างกันเฉลี่ย ${mean.toFixed(1)} ครั้ง/นาที มากสุด ${Math.max(...diff.map(Math.abs))}` : "ยังไม่มีคู่ที่วัดได้"}${failed ? ` วัดไม่ได้ ${failed} ครั้ง` : ""}${ok.length < 10 ? " ลองให้ครบ 10 คู่ ทั้งตอนพักและหลังเดินขึ้นบันได" : ""}`);
  }
  const csv = () => "time,activity,camera_bpm,formula,reference_bpm,reference_type,difference\n" + pairs.map(p => {
    const t = new Date(p.at - p.at.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace("T", " ");
    return p.ref ? [t, p.act, p.bpm.toFixed(1), p.alt ? "backup" : "main", p.ref, p.how, (p.bpm - p.ref).toFixed(1)].join() : [t, "", "", "no_reading", "", "", ""].join();
  }).join("\n") + "\n";
  $("save").onclick = () => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + csv()], { type: "text/csv" })); a.download = "pulse-compare.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };

  // ---------- วิดีโอจากเครื่อง ----------
  async function openFile(file) {
    stop(); compare = false;
    const me = run = { file: true, data: newData(), url: URL.createObjectURL(file) };
    const segs = [me.data];
    video.src = me.url;
    begin(me, 0);
    const done = () => {
      if (run !== me) return;
      const d = segs.concat([me.data]).sort((a, b) => seconds(b) - seconds(a))[0];
      const res = seconds(d) < 10 ? { ok: false, reason: "short" } : PPG.analyze(tail(d, MAX));
      if (res.ok) return finish(me, tail(d, MAX), res);
      for (let e = NEED; res.reason !== "short" && e <= seconds(d); e++) { // ไล่ดูทีละวินาทีแบบเดียวกับวัดสด
        const w = slice(d, e - NEED, e), alt = steady(me, w);
        if (alt) return finish(me, w, alt);
      }
      explain(res);
    };
    video.onended = done;
    video.onerror = () => run === me && fail("เปิดวิดีโอนี้ไม่ได้", "ลองเลือกไฟล์ MP4 หรือถ่ายใหม่ด้วยแอปกล้องของเครื่อง");
    let gone = 0;
    eachFrame(me, (t, f) => {
      if (f.finger) { gone = 0; if (t > 500) push(me, t, f); }
      else if (++gone === 10 && me.data.t.length) { segs.push(me.data); me.data = newData(); }
    });
    await video.play().catch(() => run === me && video.onerror());
  }

  // ---------- ตัวอย่าง ----------
  function demo() {
    stop();
    const me = run = { demo: true }, T = 60 / 74;
    begin(me, 0);
    const t0 = performance.now() - 13000;
    let t = t0;
    const fill = () => {
      if (run !== me) return;
      for (; t < performance.now(); t += 33.3) {
        const s = (t - t0) / 1000, p = ((s + .02 * Math.sin(1.5 * s)) % T) / T;
        const y = Math.exp(-(((p - .2) / .1) ** 2)) + .38 * Math.exp(-(((p - .5) / .13) ** 2)) + .05 * Math.random() + .3 * Math.sin(1.4 * s);
        push(me, t, { r: 210 - y, g: 30 - y / 2, b: 20 - y / 3 });
      }
      requestAnimationFrame(fill);
    };
    fill();
  }

  $("start").onclick = $("again").onclick = $("retry").onclick = () => start();
  $("demo").onclick = demo;
  $("cmp").onclick = () => view("cmp");
  $("cmpGo").onclick = () => { compare = true; start(); };
  $("swap").onclick = () => start(camIds[(camAt + 1) % camIds.length]);
  $("force").onclick = () => { if (run) run.forced = true; };
  $("file").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) openFile(f); };
  document.querySelectorAll(".stop").forEach(b => b.onclick = home);
  document.querySelectorAll("[name=act]").forEach(r => r.onchange = () => { if (compare) { const p = pairs.at(-1); if (p?.ref) p.act = r.value; } else if (results.length) { results.at(-1).act = r.value; drawLog(); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden && run && !run.demo) home(); });
  // ใช้ได้แม้ไม่มีเน็ต หลังเปิดครั้งแรก
  if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
})();

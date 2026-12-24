// หน้าคลื่นจำลอง: วาดสัญญาณจาก bio.js และให้ผู้ใช้ปรับ
(() => {
  "use strict";
  const $ = id => document.getElementById(id), body = document.body, calm = matchMedia("(prefers-reduced-motion:reduce)");
  const say = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  const on = id => $(id).getAttribute("aria-pressed") === "true";
  const FS = 1000, r = BIO.rng(11);
  const heart = new BIO.Heart(3), muscle = new BIO.Muscle(5, FS), env = new BIO.Rms(200);
  let mode = "heart", t = 0, last = 0, force = 0, held = false, buf = [], wander = 0, drift = 0, lastBeep = 0;
  const done = new Set(), seen = {};

  // ---------- สร้างสัญญาณ ----------
  const span = () => Math.max(2.4, $("trace").clientWidth / (mode === "heart" ? 190 : 300)); // วินาทีที่เห็นในจอ
  function advance(dt) {
    const step = mode === "heart" ? 1 / 250 : 1 / FS;
    heart.bpm = +$("bpm").value; heart.breath = on("breath"); heart.fill(t + dt + 3);
    const goal = held ? 1 : +$("force").value / 100;
    for (const end = t + dt; t < end; t += step) {
      force += (goal - force) * step * (goal > force ? 5 : 9);
      wander += (-wander * 1.2 + (on("move") ? 7 * BIO.gauss(r) : 0)) * step * 4; drift += (wander - drift) * step * 6;
      const hum = on("hum") ? Math.sin(2 * Math.PI * 50 * t) : 0;
      if (mode === "heart") buf.push([t, heart.ecg(t) + 0.12 * hum + 0.45 * drift + 0.008 * BIO.gauss(r), heart.ppg(t)]);
      else { const v = muscle.step(force < 0.012 ? 0 : force) + 0.35 * hum + 1.1 * drift; buf.push([t, v, env.push(v)]); }
    }
    const from = t - span() - 0.2; let k = 0; while (k < buf.length && buf[k][0] < from) k++; if (k) buf.splice(0, k);
    heart.drop(from - 2);
  }

  // ---------- วาด ----------
  const cv = $("trace"), c = cv.getContext("2d"); let ink = {};
  function colours() { const probe = document.createElement("i"); document.body.append(probe); const get = v => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; }; ink = { g1: get("--g1"), g2: get("--g2"), trace: get("--trace"), btn: get("--btn") }; probe.remove(); }
  colours(); matchMedia("(prefers-color-scheme:dark)").addEventListener("change", colours);
  function draw() {
    const W = cv.clientWidth, H = cv.clientHeight, k = Math.min(3, devicePixelRatio || 1);
    if (cv.width !== Math.round(W * k) || cv.height !== Math.round(H * k)) { cv.width = Math.round(W * k); cv.height = Math.round(H * k); }
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, H);
    const S = W / span(), box = S / 25, mv = mode === "heart" ? Math.min(H * 0.42, box * 10 * 1.35) : H * 0.21; // ช่องเล็ก = 0.04 วินาที
    c.lineWidth = 1;
    for (let pass = 0; pass < 2; pass++) {
      c.strokeStyle = pass ? ink.g2 : ink.g1; c.beginPath();
      for (let i = 0, x = 0; x < W; x = ++i * box) if ((i % 5 === 0) === !!pass) { c.moveTo(x, 0); c.lineTo(x, H); }
      for (let i = 0, y = 0; y < H; y = ++i * box) if ((i % 5 === 0) === !!pass) { c.moveTo(0, y); c.lineTo(W, y); }
      c.stroke();
    }
    const two = mode === "heart" && on("finger"), mid = mode === "heart" ? (two ? H * 0.5 : H * 0.68) : H / 2, X = q => W - (t - q) * S;
    const line = (f, col, w) => { c.beginPath(); for (const p of buf) c.lineTo(X(p[0]), f(p)); c.strokeStyle = col; c.lineWidth = w; c.lineJoin = "round"; c.stroke(); };
    const fit = v => Math.max(3, Math.min(H - 3, v));
    line(p => fit(mid - p[1] * mv * (two ? 0.72 : 1)), ink.trace, mode === "heart" ? 2.6 : 1.3);
    if (two) line(p => H * 0.94 - p[2] * H * 0.26, ink.btn, 3);
    if (mode === "muscle") { line(p => fit(mid - p[2] * mv), ink.btn, 3.5); line(p => fit(mid + p[2] * mv), ink.btn, 3.5); }
  }

  function drawBody() {
    if (mode === "heart") {
      const p = heart.phase(t), z = calm.matches ? 0 : 1;
      $("atria").style.transform = `scale(${1 - 0.09 * z * p.atria})`; $("ventricles").style.transform = `scale(${1 - 0.1 * z * p.ventricles})`;
      $("atria").style.filter = p.atria > 0.1 ? "brightness(1.28)" : ""; $("ventricles").style.filter = p.ventricles > 0.1 ? "brightness(1.28)" : "";
      say("now", p.ventricles > 0.1 ? "ห้องล่างบีบ ส่งเลือดออก" : p.atria > 0.1 ? "ห้องบนบีบ เติมห้องล่าง" : "คลายตัว รับเลือดเข้า");
    } else {
      const u = force;
      $("skin").setAttribute("d", `M44 220C84 ${216 - 62 * u} 168 ${214 - 62 * u} 204 222Z`);
      $("biceps").setAttribute("d", `M56 238C88 ${218 - 52 * u} 164 ${216 - 52 * u} 198 238C164 ${256 + 4 * u} 90 ${256 + 4 * u} 56 238Z`);
      $("pads").style.transform = `translateY(${(-38 * u).toFixed(1)}px)`;
      $("fore").style.transform = `rotate(${(-10 * u).toFixed(2)}deg)`; $("fore").style.transformOrigin = "224px 250px";
      say("now", u < 0.02 ? "ปล่อยสบาย" : u < 0.35 ? "เกร็งเบา ๆ" : u < 0.75 ? "เกร็งปานกลาง" : "เกร็งเต็มแรง");
      const n = $("force").value; if (held || n > 0 || force > 0.02) say("forceOut", `${Math.round((held ? force : n / 100) * 100)}%`); else say("forceOut", "0%");
      say("units", `กลุ่มเส้นใยที่ทำงาน ${muscle.on} จาก ${BIO.UNITS}`);
      if (muscle.on !== seen.dots) { seen.dots = muscle.on; [...$("dots").children].forEach((d, i) => d.classList.toggle("on", i < muscle.on)); }
    }
  }

  // ---------- ภารกิจ ----------
  // ช่วงพักระหว่างจบ T กับเริ่ม P ถัดไป เมื่อหัวใจเต้นด้วยอัตรานี้
  const rest = bpm => { const rr = 60 / bpm, s = BIO.shape(rr); return rr + (s[0].at - 2 * s[0].w) - (s[4].at + 2 * s[4].w); };
  const TASKS = {
    heart: [
      ["meet", "เร่งหัวใจจนคลื่น T ชนกับ P ของจังหวะถัดไป", "ช่วงพักหายไปก่อน ส่วนยอดแหลมกว้างเท่าเดิม", () => rest(heart.bpm) <= 0 && seen.fast > 1],
      ["breath", "เปิดหายใจลึก แล้วรอดูจังหวะถี่ห่างสลับกัน", "หายใจเข้าหัวใจเร็วขึ้นนิดหนึ่ง หายใจออกช้าลง", () => seen.breath > 8],
      ["clean", "เปิดไฟบ้านรบกวน แล้วปิดให้คลื่นสะอาดเหมือนเดิม", "ไฟบ้านแกว่ง 50 ครั้งต่อวินาที เส้นจึงหนาเป็นแถบ", () => seen.hum > 1.5 && !on("hum")],
    ],
    muscle: [
      ["soft", "เกร็งเบาที่สุดที่ยังเห็นคลื่น ใช้ไม่เกิน 15 กลุ่ม", "แรงน้อยใช้กลุ่มเส้นใยเล็กไม่กี่กลุ่ม", () => seen.soft > 1.2],
      ["all", "เรียกกลุ่มเส้นใยมาทำงานให้ครบทั้ง 60 กลุ่ม", "กลุ่มใหญ่ถูกเรียกทีหลังสุด", () => muscle.on === BIO.UNITS],
      ["fake", "ทำให้แถบคลื่นหนาขึ้นโดยไม่เกร็งเลย", "สัญญาณรบกวนหลอกแขนเทียมให้ขยับเองได้", () => seen.fake > 1],
    ],
  };
  function tasks(dt) {
    const add = (k, ok) => { seen[k] = ok ? (seen[k] || 0) + dt : k === "hum" ? seen[k] || 0 : 0; };
    if (mode === "heart") { add("fast", rest(heart.bpm) <= 0); add("breath", on("breath")); add("hum", on("hum")); }
    else { add("soft", muscle.on > 0 && muscle.on <= 15); add("fake", force < 0.02 && (on("hum") || on("move"))); }
    for (const [id, , , ok] of TASKS[mode]) if (!done.has(id) && ok()) { done.add(id); list(); }
  }
  function list() {
    $("tasks").replaceChildren(...TASKS[mode].map(([id, name, why]) => {
      const li = document.createElement("li"), i = document.createElement("i"), p = document.createElement("span"), s = document.createElement("small");
      p.textContent = name; if (done.has(id)) { li.className = "ok"; s.textContent = why; p.append(s); }
      i.setAttribute("role", "img"); i.setAttribute("aria-label", done.has(id) ? "ทำได้แล้ว" : "ยังไม่ได้ทำ");
      li.append(i, p); return li;
    }));
  }

  // ---------- หนึ่งจังหวะ ----------
  const TEXT = {
    P: ["P", "ไฟฟ้าวิ่งผ่านหัวใจห้องบน ห้องบนจึงบีบไล่เลือดลงห้องล่าง คลื่นเตี้ยเพราะกล้ามเนื้อห้องบนบาง"],
    QRS: ["QRS", "ไฟฟ้าวิ่งผ่านห้องล่างอย่างรวดเร็ว ยอดจึงสูงและแคบ จากนั้นห้องล่างบีบส่งเลือดไปทั่วตัว คลื่นชีพจรที่ปลายนิ้วตามมาทีหลัง"],
    T: ["T", "กล้ามเนื้อห้องล่างรีเซ็ตไฟฟ้า เตรียมพร้อมสำหรับจังหวะหน้า"],
    rest: ["ช่วงพัก", "หัวใจคลายตัวและรับเลือดเข้า เมื่อหัวใจเต้นเร็วขึ้น ช่วงนี้หดสั้นที่สุด"],
  };
  let part = "QRS";
  const el = (n, a, s) => { const e = document.createElementNS("http://www.w3.org/2000/svg", n); for (const k in a) e.setAttribute(k, a[k]); if (s) e.textContent = s; return e; };
  function drawBeat() {
    const svg = $("beat"), W = svg.clientWidth, H = 260; if (!W) return;
    const rr = 60 / $("bpm").value, s = BIO.shape(rr), a = s[0].at - 3 * s[0].w - 0.02, b = a + Math.max(rr, 0.62), X = q => ((q - a) / (b - a)) * W, Y = v => 176 - v * 126;
    const edges = { P: [s[0].at - 2.6 * s[0].w, s[0].at + 2.6 * s[0].w], QRS: [-0.06, 0.066], T: [s[4].at - 2.4 * s[4].w, s[4].at + 2.4 * s[4].w] }; edges.rest = [Math.min(edges.T[1], b), b];
    edges.T[0] = Math.max(edges.T[0], edges.QRS[1]);
    let d = ""; for (let x = 0; x <= W; x += 1.5) { const q = a + (x / W) * (b - a); let v = 0; for (const g of s) v += g.mv * Math.exp(-0.5 * ((q - g.at) / g.w) ** 2); d += `${x ? "L" : "M"}${x} ${Y(v).toFixed(1)}`; }
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.replaceChildren(...Object.entries(edges).filter(([, e]) => e[1] - e[0] > 0.02).flatMap(([id, e]) => {
      const x = X(e[0]), w = X(e[1]) - x, q = el("rect", { x, y: 4, width: w, height: H - 8, rx: 10, class: id === part ? "on" : "", "data-id": id });
      q.onclick = () => pick(id); return [q, el("text", { x: x + w / 2, y: H - 14, "pointer-events": "none" }, w > 58 || id !== "rest" ? TEXT[id][0] : "พัก")];
    }), el("path", { class: "ln", d, "pointer-events": "none" }));
  }
  function pick(id) {
    part = id; drawBeat(); say("partText", TEXT[id][1]);
    [...$("parts").children].forEach(b => b.setAttribute("aria-pressed", b.dataset.id === id));
  }
  $("parts").append(...Object.entries(TEXT).map(([id, [n]]) => { const b = document.createElement("button"); b.textContent = n; b.dataset.id = id; b.onclick = () => pick(id); return b; }));
  const watch = new ResizeObserver(drawBeat); watch.observe($("beat"));

  // ---------- เสียง ----------
  let audio = null;
  function beep() {
    const b = heart.beats.filter(q => q.t <= t).at(-1);
    if (!audio || !b || b.t === lastBeep) return;
    lastBeep = b.t;
    const o = audio.createOscillator(), g = audio.createGain(), s = audio.currentTime;
    o.frequency.value = 880; g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.16, s + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.09);
    o.connect(g).connect(audio.destination); o.start(s); o.stop(s + 0.1);
  }

  // ---------- ปุ่ม ----------
  const TELL = {
    hum: "ไฟบ้านแกว่ง 50 ครั้งต่อวินาทีเข้ามาปนในสาย เครื่องวัดจริงจึงมีตัวกรอง 50 Hz",
    move: "ขยับตัวแล้วเส้นลอยขึ้นลง จึงต้องนอนนิ่งตอนตรวจคลื่นหัวใจ",
    breath: "ดูระยะห่างระหว่างยอดแหลม จะถี่และห่างสลับกันตามการหายใจ",
    finger: "เส้นล่างคือเลือดที่มาถึงปลายนิ้ว มาช้ากว่ายอดแหลมทุกครั้ง หน้าวัดชีพจรใช้คลื่นแบบนี้",
    sound: "ติ๊ดทุกครั้งที่ห้องล่างได้รับสัญญาณไฟฟ้า", pause: "หยุดภาพไว้แล้ว ช่องเล็กหนึ่งช่องกว้าง 0.04 วินาที",
  };
  for (const id of Object.keys(TELL)) $(id).onclick = () => {
    const now = !on(id); $(id).setAttribute("aria-pressed", now); say("tell", now ? TELL[id] : "");
    if (id === "sound") { if (now) { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } else { audio?.close(); audio = null; } }
  };
  const fill = e => e.style.setProperty("--p", `${((e.value - e.min) / (e.max - e.min)) * 100}%`);
  $("bpm").oninput = () => { fill($("bpm")); say("bpmOut", $("bpm").value); drawBeat(); };
  $("force").oninput = () => fill($("force"));
  const hold = v => e => { if (v && e.type === "keydown" && (e.repeat || ![" ", "Enter"].includes(e.key))) return; if (e.type.startsWith("key")) e.preventDefault(); held = v; };
  const sq = $("squeeze");
  sq.onpointerdown = e => { sq.setPointerCapture?.(e.pointerId); held = true; };
  sq.onpointerup = sq.onpointercancel = sq.onlostpointercapture = () => held = false;
  sq.onkeydown = hold(true); sq.onkeyup = sq.onblur = e => held = false; sq.oncontextmenu = e => e.preventDefault();
  $("dots").append(...Array.from({ length: BIO.UNITS }, () => document.createElement("i")));

  function show(m) {
    mode = m; body.dataset.mode = m; buf = []; held = false;
    for (const id of ["hum", "move", "pause"]) $(id).setAttribute("aria-pressed", "false");
    $("toHeart").setAttribute("aria-pressed", m === "heart"); $("toMuscle").setAttribute("aria-pressed", m === "muscle");
    say("title", m === "heart" ? "ลองเร่งหัวใจ แล้วดูคลื่นเปลี่ยน" : "ลองเกร็ง แล้วดูไฟฟ้ากล้ามเนื้อ");
    document.title = m === "heart" ? "คลื่นหัวใจจำลอง" : "คลื่นกล้ามเนื้อจำลอง";
    cv.setAttribute("aria-label", m === "heart" ? "คลื่นไฟฟ้าหัวใจจำลองที่กำลังวิ่ง" : "คลื่นไฟฟ้ากล้ามเนื้อจำลองที่กำลังวิ่ง เส้นหนาคือความแรงเฉลี่ย");
    say("scale", m === "heart" ? "ช่องใหญ่ = 0.2 วินาที" : "เส้นสีแดง = ความแรงเฉลี่ย"); say("tell", "");
    history.replaceState(null, "", m === "muscle" ? "#muscle" : location.pathname);
    advance(span()); list(); drawBeat(); draw(); drawBody();
  }
  $("toHeart").onclick = () => show("heart"); $("toMuscle").onclick = () => show("muscle");

  function tick(now) {
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
    if (!on("pause")) { advance(dt); tasks(dt); if (mode === "heart" && on("sound")) beep(); drawBody(); }
    draw(); requestAnimationFrame(tick);
  }
  fill($("bpm")); fill($("force")); pick("QRS"); show(location.hash === "#muscle" ? "muscle" : "heart"); requestAnimationFrame(tick);
  document.addEventListener("visibilitychange", () => { last = 0; held = false; });
  if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("../sw.js").catch(() => {}); // ใช้ได้แม้ไม่มีเน็ต
})();

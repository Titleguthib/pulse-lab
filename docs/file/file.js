// หน้าจอของตัวเปิดไฟล์ การอ่านไฟล์อยู่ใน read.js
(() => {
  "use strict";
  const $ = id => document.getElementById(id), say = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  let text = "", name = "", d = null, a = 0, b = 1, end = 1, lo = 0, hi = 1, marks = null, rule = false;

  // ---------- เปิดไฟล์ ----------
  const LIMIT = 80e6;
  async function open(file) {
    say("error", "");
    try {
      if (file.size > LIMIT) throw new Error("ไฟล์ใหญ่เกิน 80 MB ลองเลือกไฟล์ที่สั้นกว่านี้");
      load(await file.text(), file.name);
    } catch (e) { say("error", /[ก-๙]/.test(e.message) ? e.message : "อ่านไฟล์นี้ไม่ได้ ลองส่งออกใหม่เป็น CSV, TCX หรือ GPX"); }
    $("pick").value = "";
  }
  function load(t, n, opt) {
    const r = READ.read(t, opt); text = t; name = n; d = r;
    $("start").hidden = true; $("view").hidden = false; marks = null; setRule(false);
    if (d.columns && $("col").children.length !== d.columns.length || !opt) $("col").replaceChildren(...(d.columns || []).map(c => { const o = document.createElement("option"); o.value = c.i; o.textContent = c.name; return o; }));
    $("col").value = d.column; $("colBox").hidden = !d.columns; $("fsBox").hidden = d.kind === "rate" || !(d.guess || opt?.fs);
    if (d.kind === "wave" && !d.fs) d.fs = 250; if (d.kind === "wave") $("fs").value = +d.fs.toFixed(3);
    $("setup").hidden = $("colBox").hidden && $("fsBox").hidden;
    end = d.kind === "wave" ? d.v.length / d.fs : d.t.at(-1);
    const s = Float64Array.from(d.v.filter(q => !isNaN(q))).sort(), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    if (d.kind === "rate") { lo = Math.floor((s[0] - 5) / 10) * 10; hi = Math.ceil((s.at(-1) + 5) / 10) * 10; } else { const m = q(0.0005), M = q(0.9995), z = (M - m) * 0.12 || 1; lo = m - z; hi = M + z; }
    say("title", d.kind === "wave" ? "คลื่นจากไฟล์" : "ชีพจรจากไฟล์");
    say("info", [`${clock(end, true)}`, d.kind === "wave" ? `${+d.fs.toFixed(2)} ค่าต่อวินาที${$("fsBox").hidden ? "" : " (ใส่เอง แก้ได้)"}` : `${d.v.length.toLocaleString("en")} ค่า`, d.hidden ? "ซ่อนข้อมูลส่วนตัวในไฟล์แล้ว" : ""].filter(Boolean).join(" · "));
    $("plot").setAttribute("aria-label", d.kind === "wave" ? "คลื่นจากไฟล์ เลื่อนด้วยลูกศรซ้ายขวา ซูมด้วยเครื่องหมายบวกลบ" : "กราฟชีพจรตามเวลา เลื่อนด้วยลูกศรซ้ายขวา ซูมด้วยเครื่องหมายบวกลบ");
    a = 0; b = d.kind === "wave" ? Math.min(end, Math.max(2.4, $("plot").clientWidth / 190)) : end; $("stats").hidden = d.kind !== "rate"; draw();
  }
  const again = () => { try { say("error", ""); load(text, name, { column: +$("col").value, fs: $("fsBox").hidden ? 0 : +$("fs").value || 0 }); } catch (e) { say("measure", e.message); } };
  $("col").onchange = again; $("fs").onchange = again;
  $("pick").onchange = e => e.target.files[0] && open(e.target.files[0]);
  addEventListener("dragover", e => { e.preventDefault(); $("drop").classList.add("over"); });
  addEventListener("dragleave", e => { if (!e.relatedTarget) $("drop").classList.remove("over"); });
  addEventListener("drop", e => { e.preventDefault(); $("drop").classList.remove("over"); if (e.dataTransfer.files[0]) { home(); open(e.dataTransfer.files[0]); } });
  function home() { $("view").hidden = true; $("start").hidden = false; d = null; text = ""; say("error", ""); }
  $("other").onclick = () => { home(); $("pick").click(); };

  // ---------- เวลาและหน่วย ----------
  const pad = n => String(n).padStart(2, "0");
  function clock(s, words) {
    if (words) return s < 60 ? `ยาว ${+s.toFixed(1)} วินาที` : s < 3600 ? `ยาว ${Math.floor(s / 60)} นาที ${Math.round(s % 60)} วินาที` : `ยาว ${Math.floor(s / 3600)} ชั่วโมง ${Math.round(s % 3600 / 60)} นาที`;
    const m = Math.floor(s / 60); return s >= 3600 ? `${Math.floor(m / 60)}:${pad(m % 60)}:${pad(Math.floor(s % 60))}` : `${m}:${pad(Math.floor(s % 60))}`;
  }
  const nice = (x, set) => { const p = 10 ** Math.floor(Math.log10(x)); return (set.find(k => k * p >= x) || 10) * p; };
  const STEP = [0.04, 0.2, 1, 5, 10, 30, 60, 300, 600, 1800, 3600, 7200, 21600, 86400];

  // ---------- วาด ----------
  const css = v => { const i = document.createElement("i"); i.style.color = `var(${v})`; document.body.append(i); const s = getComputedStyle(i).color; i.remove(); return s; };
  let ink = {}; const colours = () => { ink = Object.fromEntries(["ink", "soft", "g1", "g2", "trace", "btn", "band", "paper", "btn-ink"].map(k => [k, css("--" + k)])); if (d) draw(); };
  colours(); matchMedia("(prefers-color-scheme:dark)").addEventListener("change", colours);
  function fit(cv) { const W = cv.clientWidth, H = cv.clientHeight, k = Math.min(3, devicePixelRatio || 1); if (cv.width !== Math.round(W * k) || cv.height !== Math.round(H * k)) { cv.width = Math.round(W * k); cv.height = Math.round(H * k); } const c = cv.getContext("2d"); c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, H); return [c, W, H]; }
  // เส้นที่ไม่ตกหล่นยอด: เมื่อจุดแน่นกว่าพิกเซลให้ลากจากค่าต่ำสุดถึงสูงสุดของแต่ละพิกเซล
  function trace(c, W, from, to, y) {
    const v = d.v; c.beginPath();
    if (d.kind === "rate") {
      const gap = 60; let pen = false; const T = d.t; let i = low(T, from) - 1; i = Math.max(0, i);
      for (; i < T.length; i++) { const x = (T[i] - from) / (to - from) * W; if (i && T[i] - T[i - 1] > gap) pen = false; pen ? c.lineTo(x, y(v[i])) : c.moveTo(x, y(v[i])); pen = true; if (T[i] > to) break; }
    } else {
      const i0 = Math.max(0, Math.floor(from * d.fs) - 1), i1 = Math.min(v.length, Math.ceil(to * d.fs) + 2), per = (i1 - i0) / W; let pen = false;
      if (per <= 2) for (let i = i0; i < i1; i++) { if (isNaN(v[i])) { pen = false; continue; } const x = (i / d.fs - from) / (to - from) * W; pen ? c.lineTo(x, y(v[i])) : c.moveTo(x, y(v[i])); pen = true; }
      else for (let x = 0; x < W; x++) { let m = Infinity, M = -Infinity; for (let i = i0 + Math.floor(x * per), e = i0 + Math.floor((x + 1) * per); i <= e && i < i1; i++) { const q = v[i]; if (q < m) m = q; if (q > M) M = q; } if (M < m) { pen = false; continue; } pen ? c.lineTo(x, y(M)) : c.moveTo(x, y(M)); c.lineTo(x, y(m)); pen = true; }
    }
    c.stroke();
  }
  const low = (T, x) => { let i = 0, j = T.length; while (i < j) { const m = (i + j) >> 1; T[m] < x ? i = m + 1 : j = m; } return i; };
  function draw() {
    if (!d || $("view").hidden) return;
    const [c, W, H] = fit($("plot")), X = t => (t - a) / (b - a) * W, foot = 28, Y = v => (H - foot) - (v - lo) / (hi - lo) * (H - foot - 8);
    const font = getComputedStyle(document.body).fontFamily; c.font = `500 14px ${font}`;
    const px = W / (b - a), big = STEP.find(s => s * px >= 64) || STEP.at(-1) * Math.ceil(64 / px / STEP.at(-1)), sub = big === 0.2 ? 5 : 0;
    if (d.kind === "wave" && 0.04 * px > 5) { c.strokeStyle = ink.g1; c.lineWidth = 1; c.beginPath(); for (let i = Math.ceil(a / 0.04); i * 0.04 < b; i++) { c.moveTo(X(i * 0.04), 0); c.lineTo(X(i * 0.04), H - foot); } c.stroke(); }
    c.strokeStyle = ink.g2; c.beginPath(); for (let i = Math.ceil(a / big); i * big <= b; i++) { c.moveTo(X(i * big), 0); c.lineTo(X(i * big), H - foot); }
    const vs = nice((hi - lo) / Math.max(3, H / 90), d.kind === "rate" ? [1, 2, 5, 10] : [1, 2, 5, 10]); for (let i = Math.ceil(lo / vs); i * vs <= hi; i++) { c.moveTo(0, Y(i * vs)); c.lineTo(W, Y(i * vs)); } c.stroke();
    if (marks) { c.fillStyle = ink.btn; c.globalAlpha = 0.16; c.fillRect(X(Math.min(...marks)), 0, Math.abs(X(marks[1]) - X(marks[0])), H - foot); c.globalAlpha = 1; }
    c.strokeStyle = d.kind === "rate" ? ink.btn : ink.trace; c.lineWidth = d.kind === "rate" ? 3 : 2; c.lineJoin = "round"; c.save(); c.beginPath(); c.rect(0, 0, W, H - foot); c.clip(); trace(c, W, a, b, Y); c.restore();
    c.fillStyle = ink.ink; c.textAlign = "center";
    let edge = -99; const each = Math.max(1, Math.ceil(56 / (big * px))); for (let i = Math.ceil(a / big); i * big <= b; i += 1) { if (i % each) continue; const s = d.kind === "wave" && b - a < 120 ? `${+(i * big).toFixed(2)} วิ` : clock(i * big), x = Math.max(24, Math.min(W - 26, X(i * big))); if (x - edge > 52) { c.fillText(s, x, H - 9); edge = x; } }
    c.textAlign = "left"; for (let i = Math.ceil(lo / vs); i * vs <= hi; i++) { const y = Y(i * vs); if (y < 16 || y > H - foot - 6) continue; const s = `${+(i * vs).toPrecision(6)}${d.unit === "mV" ? " mV" : ""}`; c.fillStyle = ink.paper; c.globalAlpha = 0.85; c.fillRect(4, y - 17, c.measureText(s).width + 8, 18); c.globalAlpha = 1; c.fillStyle = ink.ink; c.fillText(s, 8, y - 3); }
    if (marks) marks.forEach((m, i) => { const x = X(m); c.strokeStyle = ink.btn; c.lineWidth = 3; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H - foot); c.stroke(); c.fillStyle = ink.btn; c.beginPath(); c.arc(x, H - foot - 26, 15, 0, 7); c.fill(); c.fillStyle = ink["btn-ink"]; c.textAlign = "center"; c.font = `700 15px ${font}`; c.fillText(i ? "ข" : "ก", x, H - foot - 21); });
    const [m, w, h] = fit($("mini")); m.fillStyle = ink.band; m.fillRect(a / end * w, 0, Math.max(6, (b - a) / end * w), h); m.strokeStyle = ink.soft; m.lineWidth = 1; trace(m, w, 0, end, v => h - 4 - (v - lo) / (hi - lo) * (h - 8)); m.strokeStyle = ink.btn; m.lineWidth = 3; m.strokeRect(Math.min(w - 8, a / end * w) + 1.5, 1.5, Math.max(6, (b - a) / end * w) - 3, h - 3);
    $("in").disabled = b - a <= least() * 1.01; $("out").disabled = $("all").disabled = b - a >= end * 0.999;
    if (d.kind === "rate") { const s = d.v.subarray(low(d.t, a), Math.max(low(d.t, a) + 1, low(d.t, b + 1e-9))); let m = Infinity, M = -Infinity, q = 0; for (const v of s) { m = Math.min(m, v); M = Math.max(M, v); q += v; } say("min", s.length ? `${Math.round(m)}` : "–"); say("max", s.length ? `${Math.round(M)}` : "–"); say("mean", s.length ? `${Math.round(q / s.length)}` : "–"); }
    measure();
  }

  // ---------- วัดระยะ ----------
  const value = t => { if (d.kind === "wave") return d.v[Math.max(0, Math.min(d.v.length - 1, Math.round(t * d.fs)))]; const i = low(d.t, t); return i && (i >= d.t.length || t - d.t[i - 1] < d.t[i] - t) ? d.v[i - 1] : d.v[i]; };
  function measure() {
    if (!marks) return say("measure", rule ? "" : "ลากกราฟเพื่อเลื่อน ใช้สองนิ้วหรือปุ่ม + เพื่อซูม");
    const s = Math.abs(marks[1] - marks[0]);
    if (d.kind === "rate") return say("measure", `ก ${Math.round(value(marks[0]))} ข ${Math.round(value(marks[1]))} ครั้งต่อนาที ห่างกัน ${clock(s)}`);
    const n = `ก ถึง ข ห่างกัน ${s.toFixed(3)} วินาที`, bpm = 60 / s; say("measure", bpm >= 20 && bpm <= 250 ? `${n} ถ้านี่คือหนึ่งจังหวะ จะเท่ากับ ${Math.round(bpm)} ครั้งต่อนาที` : n);
  }
  function setRule(on) { rule = on; $("ruler").setAttribute("aria-pressed", on); $("plot").classList.toggle("rule", on); if (on) marks ||= [a + (b - a) * 0.35, a + (b - a) * 0.65]; else marks = null; }
  $("ruler").onclick = () => { setRule(!rule); draw(); };

  // ---------- เลื่อนและซูม ----------
  const least = () => d.kind === "wave" ? Math.max(0.2, 12 / d.fs) : Math.min(end, 20);
  function go(from, width) { width = Math.max(least(), Math.min(end, width)); a = Math.max(0, Math.min(end - width, from)); b = a + width; draw(); }
  const zoom = (k, at = (a + b) / 2) => { const w = Math.max(least(), Math.min(end, (b - a) * k)); go(at - (at - a) * (w / (b - a)), w); };
  $("in").onclick = () => zoom(0.5); $("out").onclick = () => zoom(2); $("all").onclick = () => go(0, end);
  const P = $("plot"), tip = new Map(); let grab = -1;
  const time = e => { const r = P.getBoundingClientRect(); return a + (e.clientX - r.left) / r.width * (b - a); };
  P.onpointerdown = e => { P.setPointerCapture(e.pointerId); tip.set(e.pointerId, e.clientX); if (marks && tip.size === 1) { const t = time(e); grab = Math.abs(t - marks[0]) <= Math.abs(t - marks[1]) ? 0 : 1; marks[grab] = Math.max(0, Math.min(end, t)); draw(); } };
  P.onpointermove = e => {
    if (!tip.has(e.pointerId)) return; const W = P.clientWidth, was = tip.get(e.pointerId);
    if (tip.size === 2) { const o = [...tip].find(q => q[0] !== e.pointerId)[1], r = P.getBoundingClientRect(), k = Math.max(12, Math.abs(was - o)) / Math.max(12, Math.abs(e.clientX - o)); grab = -1; zoom(k, a + (o - r.left) / W * (b - a)); }
    else if (grab >= 0 && marks) { marks[grab] = Math.max(0, Math.min(end, time(e))); draw(); }
    else if (tip.size === 1) go(a - (e.clientX - was) / W * (b - a), b - a);
    tip.set(e.pointerId, e.clientX);
  };
  P.onpointerup = P.onpointercancel = e => { tip.delete(e.pointerId); grab = -1; };
  P.addEventListener("wheel", e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.004), time(e)); } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); go(a + e.deltaX / P.clientWidth * (b - a), b - a); } }, { passive: false });
  P.onkeydown = e => { const w = b - a, k = { ArrowLeft: () => go(a - w * 0.2, w), ArrowRight: () => go(a + w * 0.2, w), "+": () => zoom(0.5), "=": () => zoom(0.5), "-": () => zoom(2), Home: () => go(0, w), End: () => go(end - w, w) }[e.key]; if (k) { e.preventDefault(); k(); } };
  const M = $("mini"), jump = e => { const r = M.getBoundingClientRect(), w = b - a; go((e.clientX - r.left) / r.width * end - w / 2, w); };
  M.onpointerdown = e => { M.setPointerCapture(e.pointerId); jump(e); }; M.onpointermove = e => { if (M.hasPointerCapture(e.pointerId)) jump(e); };
  new ResizeObserver(() => d && draw()).observe(P);

  if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("../sw.js").catch(() => {}); // ใช้ได้แม้ไม่มีเน็ต

  // ---------- ไฟล์ตัวอย่าง สร้างในเครื่องแล้วอ่านด้วยทางเดียวกับไฟล์จริง ----------
  $("sampleWave").onclick = () => {
    const h = new BIO.Heart(8), r = BIO.rng(4); h.bpm = 72; h.breath = true; h.fill(33); let s = "Sample Rate,512 hertz\nLead,Lead I\nUnit,µV\n\n";
    for (let i = 0; i < 512 * 30; i++) s += `${(1000 * (h.ecg(i / 512) * 0.75 + 0.05 * Math.sin(i / 1400)) + 7 * BIO.gauss(r)).toFixed(3)}\n`;
    load(s, "จำลอง"); say("title", "คลื่นหัวใจจำลอง");
  };
  $("sampleRate").onclick = () => {
    const r = BIO.rng(9); let s = "time_s,heart_rate\n", v = 82; for (let t = 0; t <= 1800; t += 2) { const goal = t < 240 ? 82 + t / 6 : t < 1380 ? 142 + 16 * Math.sin(t / 95) : 92 + 45 * Math.exp(-(t - 1380) / 110); v += (goal - v) * 0.08 + 0.7 * BIO.gauss(r); s += `${t},${Math.round(v)}\n`; }
    load(s, "จำลอง"); say("title", "ชีพจรตอนวิ่งจำลอง");
  };
})();

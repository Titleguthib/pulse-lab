// หน้าจอของเกมมือหุ่นยนต์ กติกาอยู่ใน game.js
(() => {
  "use strict";
  const $ = id => document.getElementById(id), L = Game.LEVELS;
  const say = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  let game, level = 0, seed = Date.now() % 100000, last = 0, trail = [], over = false;
  const input = { close: false, open: false };
  let done = []; try { done = JSON.parse(localStorage.getItem("hand-done")) || []; } catch {}

  // ---------- วาดมือ ----------
  const mix = (a, b, k) => a + (b - a) * k;
  const FINGER = { at: [240, 262], len: [66, 52, 40], open: [40, 24, 10], shut: [14, -62, -140], w: 34 };
  const THUMB = { at: [160, 268], len: [60, 50], open: [-58, -36], shut: [-34, 46], w: 36 };
  function chain(f, c, dx, dy, back) {
    let [x, y] = [f.at[0] + dx, f.at[1] + dy], d = `M${x} ${y}`; const pts = [[x, y]];
    f.len.forEach((l, i) => { const a = mix(f.open[i], f.shut[i], c) * Math.PI / 180; x += l * Math.sin(a); y -= l * Math.cos(a); d += `L${x.toFixed(1)} ${y.toFixed(1)}`; pts.push([x, y]); });
    return `<path class="seg${back ? " b" : ""}" stroke-width="${f.w}" d="${d}"/>` + (back ? "" : pts.slice(0, -1).map(p => `<circle class="j" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="7"/>`).join(""));
  }
  const BALL = `<circle class="ballx" r="42"/><path class="bally" d="M-42 0h84M0-42c22 24 22 60 0 84"/>`;
  const SHELL = `<path class="shell" d="M0-50C22-50 36-14 36 8C36 32 20 44 0 44S-36 32-36 8C-36-14-22-50 0-50Z"/>`;
  const at = (x, y, s) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${s}</g>`;
  let fallT = 0;
  function drawHand(dt) {
    const g = game, c = g.c;
    $("back").innerHTML = chain(FINGER, Math.max(0, c - 0.05), 14, -6, true);
    $("front").innerHTML = chain(FINGER, c, 0, 0) + chain(THUMB, c, 0, 0);
    $("arm").setAttribute("transform", `translate(0 ${(-26 * g.lift).toFixed(1)})`);
    $("box").style.display = g.id === "ball" ? "" : "none";
    let held = "", loose = ""; const home = [200, 198];
    if (g.id === "ball") { if (g.status === "win") { fallT = Math.min(1, fallT + dt * 1.8); loose = at(mix(200, 338, fallT), 172 - 90 * Math.sin(Math.PI * fallT) + 106 * fallT, BALL); } else held = at(...home, BALL); }
    if (g.id === "egg") {
      if (g.why === "crush") held = at(home[0], home[1] + 2, SHELL + `<path class="yolk" d="M-34 14Q-20 60-6 30Q8 76 20 28Q34 40 34 10Z"/><path class="crack" d="M-34-6l16 12 12-16 14 18 12-16 14 10"/>`);
      else if (g.why === "slip") { fallT = Math.min(1, fallT + dt * 2); loose = at(200 - 120 * fallT, 172 + 170 * fallT * fallT, `<g transform="rotate(${-110 * fallT})">${SHELL}</g>`); }
      else held = at(home[0], home[1] - 2, SHELL);
    }
    if (g.id === "catch" && g.status === "play") {
      const top = 36, d = g.drop, F = Game.FALL;
      if (g.has) held = at(...home, BALL);
      else if (d < 0) loose = at(200, top, BALL);
      else if (d < F) loose = at(200, mix(top, home[1], (d / F) ** 2), BALL);
      else if (g.shot === 1) loose = at(200, home[1] - 5 * Math.abs(Math.sin((d - F) * 14)), BALL);
      else { const k = Math.min(1, (d - F) / 0.6), from = g.c < 0.3 ? home[1] : 120; loose = at(200 - 190 * k, from - 70 * Math.sin(Math.PI * Math.min(1, k * 1.2)) + 190 * k * k, BALL); }
    }
    $("thing").innerHTML = held; $("loose").innerHTML = loose;
  }

  // ---------- กราฟสัญญาณ ----------
  const cv = $("signal"), x = cv.getContext("2d");
  function css(v) { const i = document.createElement("i"); i.style.color = `var(${v})`; document.body.append(i); const s = getComputedStyle(i).color; i.remove(); return s; }
  let ink = {}; const colours = () => ink = Object.fromEntries(["ink", "soft", "line", "btn", "bg"].map(k => [k, css("--" + k)])); colours();
  matchMedia("(prefers-color-scheme:dark)").addEventListener("change", colours);
  function drawSignal() {
    const W = cv.clientWidth, H = cv.clientHeight, k = Math.min(3, devicePixelRatio || 1);
    if (cv.width !== Math.round(W * k) || cv.height !== Math.round(H * k)) { cv.width = Math.round(W * k); cv.height = Math.round(H * k); }
    x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, W, H);
    const lane = H / 2, S = W / 900, off = 900 - trail.length;
    ["กำ", "แบ"].forEach((name, c) => {
      const base = lane * (c + 1) - 8, y = v => base - Math.min(lane - 12, Math.abs(v) * (lane - 14) / 0.62);
      x.lineWidth = 1; x.strokeStyle = ink.soft; x.globalAlpha = 0.55; x.beginPath();
      trail.forEach((p, i) => { const q = (i + off) * S; x.moveTo(q, base); x.lineTo(q, y(p[c])); }); x.stroke(); x.globalAlpha = 1;
      x.lineWidth = 3; x.strokeStyle = ink.btn; x.lineJoin = "round"; x.beginPath(); trail.forEach((p, i) => x.lineTo((i + off) * S, y(p[c + 2]))); x.stroke();
      if (game.id !== "egg") { x.setLineDash([8, 6]); x.lineWidth = 2; x.strokeStyle = ink.ink; x.beginPath(); x.moveTo(0, y(game.thr)); x.lineTo(W, y(game.thr)); x.stroke(); x.setLineDash([]); }
      x.font = `600 15px ${getComputedStyle(document.body).fontFamily}`; const w = x.measureText(name).width; x.fillStyle = ink.bg; x.fillRect(0, lane * c + 2, w + 10, 24); x.fillStyle = ink.ink; x.fillText(name, 2, lane * c + 19);
    });
  }

  // ---------- ข้อความ ----------
  function goal() {
    const g = game;
    if (g.id === "ball") return g.stage === 0 ? "กดกำค้างไว้จนมือจับลูกบอล" : g.stage === 1 ? "ปล่อยปุ่มได้ มือค้างท่าไว้เอง" : "กดแบเพื่อปล่อยลูกบอลลงกล่อง";
    if (g.id === "egg") return !g.stage ? "กดกำเพิ่มแรง ปล่อยเพื่อลดแรง" : g.grip > Game.EGG.hi - 0.06 ? "แรงไปแล้ว ปล่อยก่อน" : g.grip < Game.EGG.lo + 0.05 ? "เบาไป กดเพิ่ม" : "ดีมาก คุมให้อยู่ในแถบเขียว";
    if (g.id === "noise") return g.stage ? "ดีแล้ว คราวนี้กดกำให้มือปิดสุด" : g.moving === 1 && !input.close ? "ยังไม่ได้เกร็ง แต่มือกำเอง ลองเลื่อนเส้นประขึ้น" : g.c >= 0.3 ? "กดแบเพื่อเปิดมือ" : "ปล่อยมือให้แบนิ่ง 3 วินาที";
    return g.balls.length || g.drop >= 0 ? `รับได้ ${g.caught} จาก ${g.balls.length} ลูก` : `กดกำตอนลูกถึงมือ รับให้ได้ ${Game.NEED} ลูก`;
  }
  const ms = s => `${Math.round(s * 100) * 10} มิลลิวินาที`;
  function lesson() {
    const g = game;
    if (g.id === "ball") return "กล้ามเนื้อสองมัดสั่งคนละท่า เมื่อไม่เกร็งมือจะค้างท่าเดิม จึงถือของได้โดยไม่ต้องเกร็งตลอด";
    if (g.id === "egg") return g.status === "win" ? "ยิ่งเกร็งแรง มือยิ่งบีบแรง คุณคุมแรงโดยดูแถบ เพราะมือหุ่นยนต์ไม่มีความรู้สึกส่งกลับมา" : g.why === "crush" ? "ไข่แตก แรงบีบเกินแถบเขียว ลองปล่อยปุ่มให้เร็วขึ้น" : "ไข่หลุดมือ แรงบีบต่ำกว่าแถบเขียวนานไป ลองกดเป็นจังหวะสั้น ๆ";
    if (g.id === "noise") return "เส้นเริ่มทำงานต้องอยู่สูงกว่าสัญญาณรบกวน แต่ต่ำกว่าแรงเกร็ง แขนเทียมจึงต้องปรับให้เข้ากับแต่ละคน";
    const s = `ใช้ช่วงเฉลี่ย ${g.win} มิลลิวินาที${g.delays.length ? ` มือเริ่มขยับหลังกดราว ${ms(g.delay)}` : ""} และขยับเอง ${g.self} ครั้ง`;
    return s + (g.self > 2 ? " ลองเฉลี่ยนานขึ้นให้มือนิ่งขึ้น" : g.win > 320 ? " ลองเฉลี่ยสั้นลงให้มือไวขึ้น" : " เฉลี่ยนานขึ้นมือจะนิ่งขึ้นแต่ช้าลง");
  }

  // ---------- ด่าน ----------
  function start(n) {
    const keep = game && n === level ? { thr: game.thr, win: game.win } : null; // เล่นซ้ำใช้ค่าที่ปรับไว้
    level = n; game = new Game(n, ++seed); if (keep) { game.thr = keep.thr; game.setWindow(keep.win); }
    trail = []; fallT = 0; over = false; input.close = input.open = false; $("result").hidden = true;
    $("levels").replaceChildren(...L.map((l, i) => { const b = document.createElement("button"); b.innerHTML = "<i></i>"; const nm = document.createElement("span"); nm.textContent = l.name; b.append(`${i + 1}`, nm); b.setAttribute("aria-label", `ด่าน ${i + 1} ${l.name}`); b.setAttribute("aria-pressed", i === n); b.className = done.includes(l.id) ? "done" : ""; if (b.className) b.setAttribute("aria-label", `ด่าน ${i + 1} ${l.name} ผ่านแล้ว`); b.onclick = () => start(i); return b; }));
    $("meter").hidden = game.id !== "egg"; $("open").disabled = game.id === "egg" || game.id === "catch";
    const [name, out] = $("tune").children, r = $("tune").querySelector("input"); $("tune").hidden = !["noise", "catch"].includes(game.id);
    if (game.id === "noise") { name.textContent = "เส้นเริ่มทำงาน"; Object.assign(r, { min: 2, max: 60, step: 1 }); r.value = Math.round(game.thr * 100); r.oninput = () => { game.thr = r.value / 100; out.textContent = r.value; paint(r); }; }
    if (game.id === "catch") { name.textContent = "ช่วงเวลาที่เฉลี่ย"; Object.assign(r, { min: 100, max: 600, step: 20 }); r.value = game.win; r.oninput = () => { game.setWindow(+r.value); out.textContent = `${r.value} ms`; paint(r); }; }
    if (r.oninput && !$("tune").hidden) r.oninput();
    $("band").style.bottom = `${Game.EGG.lo * 100}%`; $("band").style.height = `${(Game.EGG.hi - Game.EGG.lo) * 100}%`;
  }
  const paint = e => e.style.setProperty("--p", `${((e.value - e.min) / (e.max - e.min)) * 100}%`);
  function finish() {
    over = true; const ok = game.status === "win";
    if (ok && !done.includes(game.id)) { done.push(game.id); try { localStorage.setItem("hand-done", JSON.stringify(done)); } catch {} $("levels").children[level].classList.add("done"); }
    say("verdict", !ok ? (game.id === "catch" ? `รับได้ ${game.caught} ลูก ลองอีกที` : "ลองอีกครั้ง") : done.length === L.length ? "ผ่านครบทุกด่านแล้ว" : "ผ่านแล้ว"); say("lesson", lesson());
    const more = ok && level < L.length - 1; $("next").hidden = !more; $("again").className = more ? "" : "main";
    setTimeout(() => { if (over) { $("result").hidden = false; (more ? $("next") : $("again")).focus({ preventScroll: true }); } }, 900);
  }
  $("again").onclick = () => start(level); $("next").onclick = () => start(level + 1);

  // ---------- ปุ่ม ----------
  const press = (k, on) => { input[k] = on && !$(k).disabled; $(k).classList.toggle("down", input[k]); };
  for (const k of ["close", "open"]) {
    const b = $(k);
    b.onpointerdown = e => { b.setPointerCapture?.(e.pointerId); press(k, true); };
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => press(k, false);
    b.oncontextmenu = e => e.preventDefault();
    b.onkeydown = e => { if ([" ", "Enter"].includes(e.key)) { e.preventDefault(); press(k, true); } }; b.onkeyup = b.onblur = () => press(k, false);
  }
  const KEY = { KeyF: "close", KeyJ: "open" };
  addEventListener("keydown", e => { if (KEY[e.code] && !e.ctrlKey && !e.metaKey && !e.altKey) press(KEY[e.code], true); });
  addEventListener("keyup", e => { if (KEY[e.code]) press(KEY[e.code], false); });
  addEventListener("blur", () => { press("close", false); press("open", false); });

  let skip = 0;
  function tick(now) {
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    if (!over) game.step(dt, input, (v, e) => { if (skip++ % 4 === 0) { trail.push([v[0], v[1], e[0], e[1]]); } });
    if (trail.length > 900) trail.splice(0, trail.length - 900);
    if (!over && game.status !== "play") finish();
    drawHand(dt); drawSignal(); if (!over) say("goal", goal());
    $("bar").firstChild.style.width = `${game.progress * 100}%`; $("bar").setAttribute("aria-valuenow", Math.round(game.progress * 100));
    if (game.id === "egg") $("needle").style.bottom = `${Math.min(94, game.grip * 100)}%`;
    requestAnimationFrame(tick);
  }
  start(Math.max(0, L.findIndex(l => !done.includes(l.id)))); requestAnimationFrame(tick);
  if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("../sw.js").catch(() => {}); // ใช้ได้แม้ไม่มีเน็ต
})();

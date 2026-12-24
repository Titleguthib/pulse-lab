// READ = อ่านไฟล์คลื่นหัวใจหรือชีพจรจากนาฬิกาเป็นตัวเลข ไม่ยุ่งกับหน้าจอ ไม่แปลผล
// ผลลัพธ์: { kind:"wave"|"rate", v, t (วินาที), fs, unit, hidden, columns } หรือ throw Error ที่มีข้อความไทย
(function (root) {
  "use strict";
  const PRIVATE = /name|birth|ชื่อ|เกิด|geboorte|naam|classification|symptom|classificatie|ผลการจำแนก|อาการ/i;
  const fail = m => { throw new Error(m); };
  const median = a => { const s = Float64Array.from(a).sort(); return s.length ? s[s.length >> 1] : NaN; };

  // แยกแถว CSV โดยรักษาข้อความในเครื่องหมายคำพูด
  function split(line, d) {
    if (!line.includes('"')) return line.split(d);
    const out = []; let s = "", q = false;
    for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === '"') { if (q && line[i + 1] === '"') { s += c; i++; } else q = !q; } else if (c === d && !q) { out.push(s); s = ""; } else s += c; }
    out.push(s); return out;
  }
  function num(s, comma) {
    s = s.trim().replace(/\u2212/g, "-"); if (!s) return NaN;
    if (comma) s = s.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
    return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? +s : NaN;
  }
  // เวลาเป็นตัวเลข หรือวันที่ คืนค่าเป็นวินาที
  function when(s, comma) { const n = num(s, comma); if (!isNaN(n)) return n; const c = s.trim(); if (/^\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(c)) return c.split(":").reduce((a, b) => a * 60 + +b, 0) * (c.split(":").length === 2 ? 1 : 1); const d = Date.parse(c.replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d)/, "$1T$2").replace(/ ([+-]\d{4})$/, "$1").replace(/([+-]\d\d)(\d\d)$/, "$1:$2")); return isNaN(d) ? NaN : d / 1000; }

  function xml(text) {
    if (/<HealthData[\s>]/.test(text.slice(0, 200000))) fail("นี่คือไฟล์รวมทั้งหมดของแอปสุขภาพ ให้เปิดไฟล์ ecg ที่อยู่ในโฟลเดอร์ electrocardiograms แทน");
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) fail("ไฟล์เสียหรือไม่ครบ ลองส่งออกจากนาฬิกาใหม่อีกครั้ง");
    const t = [], v = [], add = (time, hr) => { const a = Date.parse(time) / 1000, b = +hr; if (isFinite(a) && b > 0 && b < 300) { t.push(a); v.push(b); } };
    const one = (e, n) => e.getElementsByTagNameNS("*", n)[0];
    for (const p of doc.getElementsByTagNameNS("*", "Trackpoint")) { const h = one(p, "HeartRateBpm"), w = one(p, "Time"); if (h && w) add(w.textContent, (one(h, "Value") || h).textContent); }       // TCX
    if (!v.length) for (const p of doc.getElementsByTagNameNS("*", "trkpt")) { const h = one(p, "hr"), w = one(p, "time"); if (h && w) add(w.textContent, h.textContent); }                                    // GPX
    if (!v.length) fail("ไฟล์นี้ไม่มีข้อมูลชีพจร");
    return rate(t, v, /<gpx[\s>]/i.test(text.slice(0, 2000)));
  }

  // เรียงเวลา ตัดเวลาซ้ำ แล้วเริ่มนับจากศูนย์
  function rate(t, v, place) {
    const k = t.map((_, i) => i).sort((a, b) => t[a] - t[b]).filter((q, i, a) => !i || t[q] !== t[a[i - 1]]);
    const T = Float64Array.from(k, i => t[i] - t[k[0]]), V = Float64Array.from(k, i => v[i]);
    if (V.length < 2) fail("ไฟล์นี้มีชีพจรแค่ค่าเดียว จึงวาดกราฟไม่ได้");
    return { kind: "rate", v: V, t: T, unit: "ครั้ง/นาที", hidden: place, columns: null };
  }

  function csv(text, opt) {
    const lines = text.split(/\r\n|\n|\r/); while (lines.length && !lines.at(-1).trim()) lines.pop();
    if (lines.length < 3) fail("ไฟล์นี้ว่างหรือสั้นเกินไป");
    // หาตัวคั่นจากแถวกลางไฟล์ ซึ่งพ้นส่วนหัวแล้ว
    const mid = lines.slice(Math.floor(lines.length * 0.5), Math.floor(lines.length * 0.5) + 40).filter(l => l.trim());
    const count = d => median(mid.map(l => split(l, d).length));
    let d = ["\t", ";", ","].find(q => count(q) > 1) || ",", comma = false;
    const headText = lines.slice(0, 40).join("\n");
    const oneCol = mid.length && mid.every(l => /^"?[-+\u2212]?\d+,\d+"?,*$/.test(l.trim()));
    if (d === "," && oneCol && /hertz|\bhz\b|µV|μV|mV|\bECG\b/i.test(headText)) { d = "\t"; comma = true; }  // ค่าเดียวต่อแถว ใช้จุลภาคเป็นทศนิยม
    else if (d !== ",") comma = mid.some(l => /\d,\d/.test(l)) && !mid.some(l => /\d\.\d/.test(l));
    const cells = l => split(comma && d === "\t" ? l.replace(/,+$/, m => m.length > 1 ? "" : m).replace(/"/g, "") : l, d);
    const isRow = l => l.trim() && cells(l).some(c => !isNaN(num(c, comma)));
    // ข้อมูลเริ่มที่แถวแรกของช่วงตัวเลขยาวต่อเนื่อง
    const width = Math.max(1, median(mid.map(l => cells(l).length)));
    const good = l => { const c = cells(l); return l.trim() && c.length >= width && c.slice(0, width).some(q => !isNaN(num(q, comma))) && (width > 1 || !isNaN(num(c[0], comma))); };
    let s = 0; for (; s < lines.length; s++) { if (!good(lines[s])) continue; let e = s; while (e < lines.length && e < s + 8 && good(lines[e])) e++; if (e - s >= Math.min(8, lines.length - s)) break; }
    if (s >= lines.length || !isRow(lines[s])) fail("ไม่พบแถวตัวเลขในไฟล์นี้");
    const head = lines.slice(0, s).filter(l => l.trim());
    const names = head.length && width > 1 && cells(head.at(-1)).length >= width ? cells(head.at(-1)).map(q => q.trim()) : Array.from({ length: width }, (_, i) => `คอลัมน์ ${i + 1}`);
    const rows = []; for (let i = s; i < lines.length; i++) if (lines[i].trim()) rows.push(cells(lines[i]));
    const probe = rows.filter((_, i) => i % Math.ceil(rows.length / 400) === 0);
    const col = names.slice(0, width).map((name, i) => {
      const n = probe.map(r => num(r[i] ?? "", comma)), ok = n.filter(q => !isNaN(q)).length / probe.length, w = probe.map(r => when(r[i] ?? "", comma));
      const up = w.every((q, j) => !isNaN(q) && (!j || q >= w[j - 1])) && w.at(-1) > w[0];
      return { i, name, numeric: ok > 0.8, clock: up && (ok < 0.1 || /time|date|เวลา|วันที่|^t$|^t_|stamp|^ms$|second/i.test(name)), private: PRIVATE.test(name) };
    });
    const clock = col.find(c => c.clock), list = col.filter(c => c.numeric && c !== clock && !c.private);
    if (!list.length) fail("ไม่พบคอลัมน์ที่เป็นตัวเลข");
    const isHr = n => /heart.?rate|^hr\b|_hr$|bpm|ชีพจร|หัวใจ/i.test(n);
    const pick = list.find(c => c.i === opt.column) || list.find(c => isHr(c.name)) || list[0];
    const v = Float64Array.from(rows, r => num(r[pick.i] ?? "", comma));
    // เวลา
    const hz = headText.match(/([\d]+(?:[.,]\d+)?)\s*(?:hertz|hz)\b/i); let fs = opt.fs || (hz ? +hz[1].replace(",", ".") : 0), t = null, guess = false;
    if (clock) {
      t = Float64Array.from(rows, r => when(r[clock.i] ?? "", comma)); const step = median(t.slice(1).map((q, i) => q - t[i]).filter(q => q > 0));
      const named = /ms|milli|มิลลิ/i.test(clock.name) ? 0.001 : /us$|µs|micro/i.test(clock.name) ? 1e-6 : /\bs\b|_s$|sec|วินาที/i.test(clock.name) ? 1 : 0;
      const k = !isNaN(num(rows[0][clock.i], comma)) ? named || (t[0] > 1e11 ? 0.001 : 1) : 1; guess = !named && k === 1 && !isNaN(num(rows[0][clock.i], comma)) && t[0] < 1e9 && step >= 1 && !isHr(pick.name);
      const z = t[0]; t = t.map(q => (q - z) * k); if (!opt.fs) fs = 1 / (step * k);
    }
    const mean = median(v.filter(q => !isNaN(q)).slice(0, 5000));
    const kind = isHr(pick.name) || (clock && fs <= 5 && mean > 30 && mean < 230) ? "rate" : "wave";
    const hidden = head.some(l => PRIVATE.test(l) && l !== head.at(-1)) || col.some(c => c.private);
    const columns = list.length > 1 ? list.map(c => ({ i: c.i, name: c.name })) : null;
    if (kind === "rate") { if (!t) fail("ไฟล์นี้มีชีพจรแต่ไม่มีคอลัมน์เวลา"); const k = [...v.keys()].filter(i => v[i] > 0 && v[i] < 300 && !isNaN(t[i])); return { ...rate(k.map(i => t[i]), k.map(i => v[i]), false), hidden, columns, column: pick.i }; }
    const unit = /µV|μV|\buV\b|microvolt/i.test(headText) ? "µV" : /\bmV\b|millivolt|^mv\d*$/i.test(headText) || /^mv/i.test(pick.name) ? "mV" : "";
    const V = unit === "µV" ? v.map(q => q / 1000) : v; if (v.filter(q => !isNaN(q)).length < 10) fail("ไฟล์นี้มีตัวเลขน้อยเกินไป");
    return { kind, v: V, fs: fs || 0, unit: unit ? "mV" : "", hidden, columns, column: pick.i, guess: guess || !fs };
  }

  function read(text, opt = {}) {
    text = text.replace(/^\uFEFF/, ""); const start = text.slice(0, 400);
    if (/\u0000/.test(text.slice(0, 2000)) || /^\uFFFD?PNG|^\.?PK\u0003|^%PDF/.test(start) || (start.match(/\uFFFD/g) || []).length > 8) fail(/\.FIT/.test(start.slice(0, 20)) ? "ไฟล์ FIT อ่านไม่ได้ ให้ส่งออกเป็น TCX หรือ GPX แทน" : "เปิดไฟล์ชนิดนี้ไม่ได้ ใช้ไฟล์ CSV, TCX หรือ GPX");
    if (!text.trim()) fail("ไฟล์นี้ว่างหรือสั้นเกินไป");
    return /^\s*</.test(text) ? xml(text) : csv(text, opt);
  }
  root.READ = { read };
})(typeof self !== "undefined" ? self : globalThis);

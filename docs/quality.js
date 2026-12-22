// SIGNAL = บอกว่าตอนนี้สัญญาณดีแค่ไหน และน่าจะติดที่อะไร ใช้ช่วยวางนิ้วเท่านั้น
// การตัดสินว่าจะแสดงชีพจรหรือไม่ยังอยู่ใน PPG.analyze ที่เดียว
(function (root) {
  "use strict";
  // ค่าตั้งต้นสำหรับเลือกคำแนะนำ ยังไม่ได้ปรับกับมือถือจริง
  const LIMIT = { near: 0.45, leak: 0.03, sway: 0.06, weak: 0.0015 };

  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

  // ภาพสว่างขึ้นลงช้า ๆ แค่ไหน เทียบกับความสว่างเฉลี่ย (นิ้วขยับ = แกว่งมาก)
  function sway(d) {
    const sums = d.t.map((_, i) => d.r[i] + d.g[i] + d.b[i]), blocks = [];
    let from = d.t[0], part = [];
    d.t.forEach((t, i) => {
      if (t - from >= 500) { if (part.length) blocks.push(mean(part)); from = t; part = []; }
      part.push(sums[i]);
    });
    return blocks.length > 1 ? (Math.max(...blocks) - Math.min(...blocks)) / (mean(sums) || 1) : 0;
  }

  // d = {t,r,g,b,k} ช่วงล่าสุดราว 6 วินาที; k = สัดส่วนพิกเซลที่มีแสงขาวลอดเข้ามา
  // level: 0 ยังไม่รู้, 1 อ่อน, 2 เกือบชัด, 3 ชัด
  function check(d) {
    const a = root.PPG.analyze(d);
    if (a.reason === "short") return { level: 0, why: null };
    const level = a.ok ? 3 : a.score >= LIMIT.near ? 2 : 1;
    const leak = d.k && d.k.length ? mean(d.k) : 0, move = sway(d);
    let size = 0;
    if (a.wave) size = Math.sqrt(mean(Array.from(a.wave, v => v * v))) / (mean(d[a.channel]) || 1);
    const why = level === 3 ? null : leak > LIMIT.leak ? "leak" : move > LIMIT.sway ? "move" : size < LIMIT.weak ? "weak" : null;
    return { level, why, leak, move, size };
  }

  root.SIGNAL = { LIMIT, check };
})(typeof self !== "undefined" ? self : globalThis);

// PPG = แปลงความสว่างของแต่ละเฟรม (นิ้วแตะกล้อง) เป็นชีพจร
// ไฟล์นี้ไม่ยุ่งกับหน้าจอหรือกล้อง หน้าเว็บและชุดทดสอบใช้ไฟล์เดียวกันนี้
(function (root) {
  "use strict";

  const CFG = {
    fs: 60,            // Hz หลังจัดเวลาให้สม่ำเสมอ
    band: [0.5, 5],    // Hz คลื่นที่แสดงบนจอ
    find: [1, 6],      // Hz คลื่นที่ใช้หาชีพจร ตัดคลื่นช้าจากการหายใจและกล้องปรับแสง
    minBpm: 40,
    maxBpm: 200,
    win: 8,            // วินาทีต่อหน้าต่าง
    step: 1,
    grid: 0.012,       // ชีพจรที่ลองไล่ห่างกันทีละ 1.2%
    reach: 9,          // ระหว่างหน้าต่างติดกัน ชีพจรขยับได้ไม่เกินกี่ช่อง
    smooth: 6,         // ยิ่งกระโดดไกลยิ่งเสียคะแนน
    half: 0.8,         // หักคะแนนถ้าคลื่นซ้ำตั้งแต่ครึ่งจังหวะ กันนับสองจังหวะเป็นหนึ่ง
    rival: 0.1,        // ค่าที่ห่างเกิน 10% ถือเป็นคู่แข่ง
    show: 0.85,        // ความมั่นใจขั้นต่ำที่ยอมให้แสดงตัวเลข
  };
  // ความมั่นใจ = คะแนนของคำตอบ + ระยะที่ชนะคู่แข่ง  ข้อมูลสั้นหลอกง่ายกว่า จึงต้องมั่นใจมากกว่า
  const need = sec => CFG.show + Math.min(0.15, 0.03 * Math.max(0, 19.5 - sec));
  const GRID = [];
  for (let b = CFG.minBpm; b <= CFG.maxBpm; b *= 1 + CFG.grid) GRID.push(b);

  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const median = a => {
    const b = Array.from(a).sort((x, y) => x - y), m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  };

  // เวลาเฟรมจากมือถือไม่สม่ำเสมอ จึงจัดใหม่ให้ห่างเท่ากัน
  function resample(t, x, fs) {
    const n = Math.floor(((t[t.length - 1] - t[0]) / 1000) * fs) + 1;
    const out = new Float64Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const ti = t[0] + (i * 1000) / fs;
      while (j < t.length - 2 && t[j + 1] < ti) j++;
      const w = Math.min(1, Math.max(0, (ti - t[j]) / (t[j + 1] - t[j] || 1)));
      out[i] = x[j] + (x[j + 1] - x[j]) * w;
    }
    return out;
  }

  function biquad(type, f, fs) {
    const w = (2 * Math.PI * f) / fs, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al;
    const b = type === "low" ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2];
    return { b: b.map(v => v / a0), a: [(-2 * c) / a0, (1 - al) / a0] };
  }
  function run(x, q) {
    const y = new Float64Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = q.b[0] * x[i] + q.b[1] * x1 + q.b[2] * x2 - q.a[0] * y1 - q.a[1] * y2;
      x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
    }
    return y;
  }
  // กรองไปและกลับ จังหวะจึงไม่เลื่อน ต่อขอบแบบสะท้อนกันคลื่นเพี้ยนที่ปลาย
  function filtfilt(x, qs, fs) {
    const n = x.length, p = Math.min(n - 1, Math.round(fs * 2));
    let y = new Float64Array(n + 2 * p);
    for (let i = 0; i < p; i++) {
      y[i] = 2 * x[0] - x[p - i];
      y[n + p + i] = 2 * x[n - 1] - x[n - 2 - i];
    }
    y.set(x, p);
    const off = y[0];
    for (let i = 0; i < y.length; i++) y[i] -= off;
    for (const q of qs) y = run(y, q);
    y.reverse();
    for (const q of qs) y = run(y, q);
    y.reverse();
    return y.slice(p, p + n);
  }

  // เลือดมาถึงนิ้ว = ภาพมืดลง จึงกลับเครื่องหมายให้ยอดคลื่นคือเลือดเต็ม
  function pulseWave(t, x, band = CFG.band, fs = CFG.fs) {
    const u = resample(t, x, fs);
    for (let i = 0; i < u.length; i++) u[i] = -u[i];
    return filtfilt(u, [biquad("high", band[0], fs), biquad("low", band[1], fs)], fs);
  }

  // ขั้นที่ 1: เลื่อนคลื่นทับตัวเอง ระยะที่ทับกันพอดีคือหนึ่งจังหวะ
  function selfMatch(x, max) {
    const n = x.length, m = mean(x), y = x.map(v => v - m), c = new Float64Array(n + 1), r = new Float64Array(max + 2);
    for (let i = 0; i < n; i++) c[i + 1] = c[i] + y[i] * y[i];
    for (let k = 0; k <= max + 1 && k < n - 10; k++) {
      let s = 0;
      for (let i = 0; i + k < n; i++) s += y[i] * y[i + k];
      r[k] = s / (Math.sqrt(c[n - k] * (c[n] - c[k])) || 1);
    }
    return r;
  }
  const at = (r, l) => { const i = Math.floor(l); return i + 1 < r.length ? r[i] + (r[i + 1] - r[i]) * (l - i) : 0; };

  // คะแนนของชีพจรแต่ละค่า: คลื่นต้องซ้ำที่ 1 และ 2 จังหวะ แต่ไม่ซ้ำที่ครึ่งหรือหนึ่งในสามจังหวะ
  function belief(x, fs) {
    const r = selfMatch(x, Math.ceil((2 * 60 * fs) / CFG.minBpm) + 2);
    return { r, s: GRID.map(b => { const L = (60 * fs) / b; return (at(r, L) + at(r, 2 * L)) / 2 - CFG.half * Math.max(0, at(r, L / 2), at(r, L / 3)); }) };
  }

  // ขั้นที่ 2: ไล่เส้นทางชีพจรที่ต่อเนื่องที่สุดตลอดช่วงวัด (Viterbi)  ban = ช่องที่ห้ามผ่าน
  function bestPath(S, ban) {
    const n = GRID.length, back = [], score = (k, i) => (ban && ban(k, i) ? -9 : S[k][i]);
    let v = S[0].map((_, i) => score(0, i));
    for (let k = 1; k < S.length; k++) {
      const u = new Array(n), p = new Array(n);
      for (let i = 0; i < n; i++) {
        let top = -Infinity, from = i;
        for (let j = Math.max(0, i - CFG.reach); j <= Math.min(n - 1, i + CFG.reach); j++) {
          const q = v[j] - CFG.smooth * CFG.grid * Math.abs(i - j);
          if (q > top) { top = q; from = j; }
        }
        u[i] = top + score(k, i); p[i] = from;
      }
      v = u; back.push(p);
    }
    let i = v.indexOf(Math.max(...v));
    const path = [i], total = v[i] / S.length;
    for (let k = back.length - 1; k >= 0; k--) path.unshift(i = back[k][i]);
    return { path, score: total };
  }

  // หายอดคลื่นทีละลูก เมื่อรู้ความยาวจังหวะคร่าว ๆ แล้ว
  function findBeats(x, period) {
    const gap = 0.6 * period, half = Math.round(period / 2), c = [];
    for (let i = 1; i < x.length - 1; i++) {
      if (!(x[i] > x[i - 1] && x[i] >= x[i + 1])) continue;
      let lo = Infinity;
      for (let j = Math.max(0, i - half); j < i; j++) if (x[j] < lo) lo = x[j];
      c.push({ i, h: x[i] - lo });
    }
    if (!c.length) return [];
    const hs = c.map(p => p.h).sort((a, b) => b - a);
    const ref = median(hs.slice(0, Math.max(1, Math.round(x.length / period))));
    const keep = [];
    for (const p of c.filter(p => p.h > 0.4 * ref).sort((a, b) => b.h - a.h))
      if (keep.every(q => Math.abs(q.i - p.i) >= gap)) keep.push(p);
    return keep.sort((a, b) => a.i - b.i).map(({ i }) => {
      const d = x[i - 1] - 2 * x[i] + x[i + 1];
      return i + (d ? (0.5 * (x[i - 1] - x[i + 1])) / d : 0);
    });
  }

  function beatAverage(x, beats, period) {
    const a = Math.round(period * 0.35), b = Math.round(period * 0.65), segs = [];
    for (const p of beats) {
      const c = Math.round(p);
      if (c - a < 0 || c + b >= x.length) continue;
      segs.push(x.slice(c - a, c + b + 1));
    }
    if (segs.length < 2) return null;
    const avg = new Float64Array(a + b + 1);
    for (const s of segs) for (let i = 0; i < s.length; i++) avg[i] += s[i] / segs.length;
    return { avg, corr: median(segs.map(s => pearson(s, avg))), count: segs.length };
  }
  function pearson(a, b) {
    const ma = mean(a), mb = mean(b);
    let s = 0, p = 0, q = 0;
    for (let i = 0; i < a.length; i++) { const u = a[i] - ma, v = b[i] - mb; s += u * v; p += u * u; q += v * v; }
    return s / (Math.sqrt(p * q) || 1);
  }

  // จังหวะเดียวที่กระตุกแรงจะกลบจังหวะอื่น จึงปรับแต่ละช่วงให้สูงพอ ๆ กัน
  function evenOut(x, fs) {
    const h = Math.round(fs * 0.75), c = new Float64Array(x.length + 1), out = new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) c[i + 1] = c[i] + x[i] * x[i];
    const floor = 0.15 * Math.sqrt(c[x.length] / x.length);
    for (let i = 0; i < x.length; i++) {
      const a = Math.max(0, i - h), b = Math.min(x.length, i + h + 1);
      out[i] = x[i] / Math.max(floor, Math.sqrt((c[b] - c[a]) / (b - a)) || 1);
    }
    return out;
  }

  // ขั้นที่ 3: นับยอดคลื่นจริงโดยมีเส้นทางจากขั้นที่ 2 นำ ถ้านับได้ไม่ครบหรือไม่ตรงกัน คืน null
  function countBeats(w, rates, bpm, fs) {
    const T = (60 * fs) / bpm, z = evenOut(w, fs), p = findBeats(z, T);
    const good = p.slice(1).map((v, i) => v - p[i]).filter((v, i) => {
      const k = Math.max(0, Math.min(rates.length - 1, Math.round((p[i] / fs - CFG.win / 2) / CFG.step))), L = (60 * fs) / rates[k];
      return Math.abs(v - L) < 0.25 * L;
    });
    if (!good.length || good.length < (0.7 * z.length) / T) return null;
    const v = (60 * fs) / mean(good);
    return Math.abs(v - bpm) < 0.05 * bpm ? v : null;
  }

  // data = {t:[ms], r:[], g:[], b:[]}  คืน {ok, bpm, score, reason, ...}  score = ความมั่นใจ
  function analyze(data) {
    const sec = data.t.length > 1 ? (data.t[data.t.length - 1] - data.t[0]) / 1000 : 0, fs = CFG.fs;
    if (sec < 5 || data.t.length < sec * 12) return { ok: false, bpm: null, reason: "short", sec };
    const ch = [];
    for (const c of ["r", "g", "b"]) {
      const x = data[c];
      if (!x || Math.max(...x) - Math.min(...x) < 1e-6) continue; // ช่องสีนิ่งสนิท = ชนเพดานหรือมืดสนิท
      const w = pulseWave(data.t, x, CFG.find), n = Math.min(w.length, Math.round(CFG.win * fs)), wins = [];
      for (let s = 0; s + n <= w.length; s += CFG.step * fs) wins.push(belief(evenOut(w.subarray(s, s + n), fs), fs));
      ch.push({ c, w, wins });
    }
    if (!ch.length) return { ok: false, bpm: null, reason: "flat", sec };

    // รวมทุกสี สีที่คลื่นชัดในช่วงนั้นได้น้ำหนักมากกว่า
    const S = [], W = [];
    for (let k = 0; k < ch[0].wins.length; k++) {
      const w = ch.map(h => Math.max(0.02, Math.max(...h.wins[k].s)) ** 2), sum = w.reduce((a, b) => a + b, 0);
      W.push(w.map(v => v / sum));
      S.push(GRID.map((_, i) => ch.reduce((a, h, j) => a + W[k][j] * h.wins[k].s[i], 0)));
    }
    const best = bestPath(S), other = bestPath(S, (k, i) => Math.abs(i - best.path[k]) * CFG.grid < CFG.rival);
    const rates = best.path.map((i, k) => { // จูนละเอียดจากยอดที่ 2 จังหวะ
      const L = (120 * fs) / GRID[i];
      let top = -Infinity, l2 = L;
      for (let l = 0.96 * L; l <= 1.04 * L; l += 0.25) {
        const v = ch.reduce((a, h, j) => a + W[k][j] * at(h.wins[k].r, l), 0);
        if (v > top) { top = v; l2 = l; }
      }
      return (120 * fs) / l2;
    });
    const clear = h => mean(best.path.map((i, k) => h.wins[k].s[i])), lead = ch.reduce((a, h) => (clear(h) > clear(a) ? h : a));
    const weight = best.path.map((i, k) => Math.max(0.01, S[k][i]) ** 2);
    const bpm = countBeats(lead.w, rates, mean(rates), fs) ?? rates.reduce((a, v, k) => a + v * weight[k], 0) / weight.reduce((a, v) => a + v, 0);
    const score = 2 * best.score - other.score, ok = score > need(sec) && bpm >= CFG.minBpm && bpm <= CFG.maxBpm;
    return { ok, bpm: ok ? bpm : null, guess: bpm, reason: ok ? undefined : "noisy", score, channel: lead.c, wave: pulseWave(data.t, data[lead.c]), fs, sec };
  }

  // รูปคลื่นหนึ่งจังหวะเฉลี่ย สำหรับหน้าอธิบาย
  function oneBeat(data, res) {
    const w = pulseWave(data.t, data[res.channel], [0.5, 8]), period = (60 * CFG.fs) / res.bpm;
    const b = beatAverage(w, findBeats(w, period), period);
    return b && { y: Array.from(b.avg), peak: Math.round(period * 0.35), fs: CFG.fs, count: b.count };
  }

  root.PPG = { CFG, analyze, pulseWave, oneBeat, resample };
})(typeof self !== "undefined" ? self : globalThis);

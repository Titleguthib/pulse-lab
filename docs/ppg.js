// PPG = แปลงความสว่างของแต่ละเฟรม (นิ้วแตะกล้อง) เป็นชีพจร
// ไฟล์นี้ไม่ยุ่งกับหน้าจอหรือกล้อง หน้าเว็บและชุดทดสอบใช้ไฟล์เดียวกันนี้
(function (root) {
  "use strict";

  const CFG = {
    fs: 60,            // Hz หลังจัดเวลาให้สม่ำเสมอ
    band: [0.5, 5],    // Hz ช่วงที่เก็บไว้
    minBpm: 40,
    maxBpm: 200,
    win: 8,            // วินาทีต่อหน้าต่าง
    step: 2,
    acfMin: 0.45,      // ความซ้ำตัวเองของคลื่นขั้นต่ำ
    shapeMin: 0.75,    // แต่ละจังหวะต้องหน้าตาคล้ายกัน
    agreeMax: 0.08,    // สองวิธีต้องได้ค่าใกล้กัน
    spreadMax: 0.2,    // ชีพจรระหว่างหน้าต่างต่างกันได้ไม่เกินนี้
    pick: 0.7,         // ยอดแรกที่สูงถึงสัดส่วนนี้ของยอดสูงสุด = หนึ่งจังหวะ
    even: true,        // ปรับความสูงคลื่นให้เท่ากันก่อนวัดจังหวะ
    showMin: 0.7,      // คะแนนรวมขั้นต่ำที่ยอมให้แสดงตัวเลข
    okShare: 0.5,      // สัดส่วนหน้าต่างที่ต้องผ่าน
  };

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

  // วิธีที่ 1: เลื่อนคลื่นทับตัวเอง ระยะที่ทับกันพอดีคือหนึ่งจังหวะ
  function acfPeriod(x, fs) {
    const n = x.length, m = mean(x), lo = Math.floor((fs * 60) / CFG.maxBpm), hi = Math.min(n - 2, Math.ceil((fs * 60) / CFG.minBpm));
    const r = new Float64Array(hi + 2);
    for (let k = lo - 1; k <= hi + 1; k++) {
      let s = 0, a = 0, b = 0;
      for (let i = 0; i + k < n; i++) {
        const u = x[i] - m, v = x[i + k] - m;
        s += u * v; a += u * u; b += v * v;
      }
      r[k] = s / (Math.sqrt(a * b) || 1);
    }
    const pk = [];
    for (let k = lo; k <= hi; k++) if (r[k] > r[k - 1] && r[k] >= r[k + 1]) pk.push(k);
    if (!pk.length) return null;
    const best = Math.max(...pk.map(k => r[k]));
    const k = pk.find(k => r[k] >= CFG.pick * best); // จังหวะที่สั้นที่สุดที่ยังทับกันดี กันนับสองจังหวะเป็นหนึ่ง
    const d = r[k - 1] - 2 * r[k] + r[k + 1];
    return { lag: k + (d ? (0.5 * (r[k - 1] - r[k + 1])) / d : 0), r: r[k] };
  }

  // วิธีที่ 2: หายอดคลื่นทีละลูก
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

  function windowRate(x, fs) {
    if (CFG.even) x = evenOut(x, fs);
    const bad = { ok: false, bpm: null, score: 0 };
    const ac = acfPeriod(x, fs);
    if (!ac) return bad;
    const beats = findBeats(x, ac.lag);
    if (beats.length < 4) return bad;
    const ibi = beats.slice(1).map((b, i) => b - beats[i]), md = median(ibi);
    const good = ibi.filter(v => Math.abs(v - md) < 0.3 * md);
    const bpmA = (60 * fs) / ac.lag, bpmB = (60 * fs) / mean(good);
    const shape = beatAverage(x, beats, ac.lag);
    const agree = Math.abs(bpmA - bpmB) / bpmB, corr = shape ? shape.corr : 0;
    const ok = ac.r >= CFG.acfMin && corr >= CFG.shapeMin && agree <= CFG.agreeMax && good.length >= 0.7 * ibi.length;
    return { ok, bpm: bpmB, score: Math.max(0, ac.r) * Math.max(0, corr) * (1 - Math.min(1, agree * 4)), acf: ac.r, corr, agree };
  }

  function rateChannel(t, x) {
    const fs = CFG.fs, w = pulseWave(t, x), n = Math.round(CFG.win * fs), st = Math.round(CFG.step * fs), wins = [];
    if (w.length < n) wins.push(windowRate(w, fs));
    for (let s = 0; s + n <= w.length; s += st) wins.push(windowRate(w.subarray(s, s + n), fs));
    const ok = wins.filter(v => v.ok);
    return { wave: w, wins, ok, score: mean(wins.map(v => v.score)) };
  }

  // data = {t:[ms], r:[], g:[], b:[]}  คืน {ok, bpm, level, reason, ...}
  function analyze(data) {
    const sec = data.t.length > 1 ? (data.t[data.t.length - 1] - data.t[0]) / 1000 : 0;
    if (sec < 5 || data.t.length < sec * 12) return { ok: false, bpm: null, reason: "short", sec };
    let best = null;
    for (const ch of ["r", "g", "b"]) {
      const x = data[ch];
      if (!x) continue;
      if (Math.max(...x) - Math.min(...x) < 1e-6) continue; // ช่องสีนิ่งสนิท = ชนเพดานหรือมืดสนิท
      const c = rateChannel(data.t, x);
      c.ch = ch;
      if (!best || c.score > best.score) best = c;
    }
    if (!best) return { ok: false, bpm: null, reason: "flat", sec };
    const out = { ok: false, bpm: null, channel: best.ch, score: best.score, wave: best.wave, fs: CFG.fs, sec };
    if (best.ok.length < Math.max(1, CFG.okShare * best.wins.length)) return { ...out, reason: "noisy" };
    if (best.score < CFG.showMin) return { ...out, reason: "noisy" };
    const bpms = best.ok.map(v => v.bpm), bpm = mean(bpms), md = median(bpms);
    if ((Math.max(...bpms) - Math.min(...bpms)) / md > CFG.spreadMax) return { ...out, reason: "unstable" };
    if (bpm < CFG.minBpm || bpm > CFG.maxBpm) return { ...out, reason: "range" };
    return { ...out, ok: true, bpm };
  }

  // ---------- สูตรสำรอง ----------
  // ใช้เมื่อสูตรหลักข้างบนไม่ยอมให้ตัวเลข: รวมทั้งสามสี แล้วไล่ชีพจรที่ต่อเนื่องที่สุดตลอดช่วง
  // ผู้เรียกควรรอให้ผ่าน 3 ครั้งติดกันและต่างกันไม่เกิน 4 ก่อนแสดง (ดู TEST_PLAN.md รอบ 3)
  const ALT = {
    find: [1, 6],      // Hz คลื่นที่ใช้หาชีพจร ตัดคลื่นช้าจากการหายใจและกล้องปรับแสง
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
  const need = sec => ALT.show + Math.min(0.15, 0.03 * Math.max(0, 19.5 - sec));
  const GRID = [];
  for (let b = CFG.minBpm; b <= CFG.maxBpm; b *= 1 + ALT.grid) GRID.push(b);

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
    return { r, s: GRID.map(b => { const L = (60 * fs) / b; return (at(r, L) + at(r, 2 * L)) / 2 - ALT.half * Math.max(0, at(r, L / 2), at(r, L / 3)); }) };
  }

  // ขั้นที่ 2: ไล่เส้นทางชีพจรที่ต่อเนื่องที่สุดตลอดช่วงวัด (Viterbi)  ban = ช่องที่ห้ามผ่าน
  function bestPath(S, ban) {
    const n = GRID.length, back = [], score = (k, i) => (ban && ban(k, i) ? -9 : S[k][i]);
    let v = S[0].map((_, i) => score(0, i));
    for (let k = 1; k < S.length; k++) {
      const u = new Array(n), p = new Array(n);
      for (let i = 0; i < n; i++) {
        let top = -Infinity, from = i;
        for (let j = Math.max(0, i - ALT.reach); j <= Math.min(n - 1, i + ALT.reach); j++) {
          const q = v[j] - ALT.smooth * ALT.grid * Math.abs(i - j);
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

  // ขั้นที่ 3: นับยอดคลื่นจริงโดยมีเส้นทางจากขั้นที่ 2 นำ ถ้านับได้ไม่ครบหรือไม่ตรงกัน คืน null
  function countBeats(w, rates, bpm, fs) {
    const T = (60 * fs) / bpm, z = evenOut(w, fs), p = findBeats(z, T);
    const good = p.slice(1).map((v, i) => v - p[i]).filter((v, i) => {
      const k = Math.max(0, Math.min(rates.length - 1, Math.round((p[i] / fs - ALT.win / 2) / ALT.step))), L = (60 * fs) / rates[k];
      return Math.abs(v - L) < 0.25 * L;
    });
    if (!good.length || good.length < (0.7 * z.length) / T) return null;
    const v = (60 * fs) / mean(good);
    return Math.abs(v - bpm) < 0.05 * bpm ? v : null;
  }

  // data = {t:[ms], r:[], g:[], b:[]}  คืน {ok, bpm, score, reason, ...}  score = ความมั่นใจ
  function backup(data) {
    const sec = data.t.length > 1 ? (data.t[data.t.length - 1] - data.t[0]) / 1000 : 0, fs = CFG.fs;
    if (sec < 5 || data.t.length < sec * 12) return { ok: false, bpm: null, reason: "short", sec };
    const ch = [];
    for (const c of ["r", "g", "b"]) {
      const x = data[c];
      if (!x || Math.max(...x) - Math.min(...x) < 1e-6) continue; // ช่องสีนิ่งสนิท = ชนเพดานหรือมืดสนิท
      const w = pulseWave(data.t, x, ALT.find), n = Math.min(w.length, Math.round(ALT.win * fs)), wins = [];
      for (let s = 0; s + n <= w.length; s += ALT.step * fs) wins.push(belief(evenOut(w.subarray(s, s + n), fs), fs));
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
    const best = bestPath(S), other = bestPath(S, (k, i) => Math.abs(i - best.path[k]) * ALT.grid < ALT.rival);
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

  // ---------- รูปคลื่น ----------
  // รูปคลื่นหนึ่งจังหวะเฉลี่ย สำหรับหน้าอธิบาย
  function oneBeat(data, res) {
    const w = pulseWave(data.t, data[res.channel], [0.5, 8]), period = (60 * CFG.fs) / res.bpm;
    const b = beatAverage(w, findBeats(w, period), period);
    return b && { y: Array.from(b.avg), peak: Math.round(period * 0.35), fs: CFG.fs, count: b.count };
  }

  root.PPG = { CFG, ALT, analyze, backup, pulseWave, oneBeat, resample };
})(typeof self !== "undefined" ? self : globalThis);

// BIO = สัญญาณหัวใจและกล้ามเนื้อจำลอง ไม่ยุ่งกับหน้าจอ หน้าเว็บและชุดทดสอบใช้ไฟล์เดียวกันนี้
// รูปคลื่น ECG: บวกเนินเกาส์เซียนของ P Q R S T ตามแนวคิด McSharry et al. 2003 (doi 10.1109/TBME.2003.808805)
// EMG: หน่วยกล้ามเนื้อเล็กเริ่มก่อน แรงขึ้นแล้วยิงถี่ขึ้น ตามแนวคิด Fuglevand et al. 1993 (doi 10.1152/jn.1993.70.6.2470)
// ค่าทั้งหมดเลือกให้เห็นภาพง่าย ไม่ใช่ค่าของคนจริงคนใด
(function (root) {
  "use strict";

  // ตัวสุ่มที่ใส่ seed ได้ ผลทดสอบจึงซ้ำเดิมทุกครั้ง
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

  // ---------- หัวใจ ----------
  // แต่ละเนิน: at = ห่างจากยอด R กี่วินาทีเมื่อเต้น 60 ครั้ง/นาที, w = ความกว้าง, mv = ความสูง
  // T เลื่อนเข้าใกล้ R เมื่อหัวใจเต้นเร็ว ส่วน QRS กว้างเท่าเดิม ช่วงพักจึงหดมากที่สุด
  const PARTS = {
    P: { at: -0.17, w: 0.022, mv: 0.14 },
    Q: { at: -0.032, w: 0.009, mv: -0.12 },
    R: { at: 0, w: 0.011, mv: 1.1 },
    S: { at: 0.03, w: 0.011, mv: -0.26 },
    T: { at: 0.29, w: 0.048, mv: 0.3 },
  };
  function shape(rr) {
    const k = Math.sqrt(Math.min(1.5, rr)), p = Math.pow(Math.min(1.5, rr), 0.25);
    return Object.entries(PARTS).map(([name, q]) => ({ name, mv: q.mv, at: q.at * (name === "T" ? k : name === "P" ? p : 1), w: q.w * (name === "T" ? k : name === "P" ? p : 1) }));
  }

  class Heart {
    constructor(seed = 1) { this.r = rng(seed); this.bpm = 70; this.breath = false; this.beats = [{ t: 0.5, rr: 60 / 70 }]; }
    // จังหวะถัดไปใช้ชีพจรที่ตั้งไว้ตอนนั้น หายใจเข้าเร็วขึ้นเล็กน้อย หายใจออกช้าลง
    fill(until) {
      let last = this.beats.at(-1);
      while (last.t < until) {
        const sway = this.breath ? 0.09 * Math.sin(2 * Math.PI * 0.25 * last.t) : 0;
        const rr = (60 / this.bpm) * (1 + 0.006 * gauss(this.r) - sway);
        last = { t: last.t + rr, rr };
        this.beats.push(last);
      }
      return this;
    }
    drop(before) { while (this.beats.length > 3 && this.beats[2].t < before) this.beats.shift(); }
    near(t) { return this.beats.filter(b => t > b.t - 0.7 && t < b.t + 1.4); }
    ecg(t) {
      let v = 0;
      for (const b of this.near(t)) {
        const rr = b.next ?? (b.next = this.beats[this.beats.indexOf(b) + 1]?.rr) ?? b.rr;
        for (const g of shape(g_rr(b, rr))) { const z = (t - b.t - g.at) / g.w; if (z > -6 && z < 6) v += g.mv * Math.exp(-0.5 * z * z); }
      }
      return v;
    }
    // คลื่นชีพจรที่ปลายนิ้ว มาถึงหลังไฟฟ้าหัวใจราว 0.2 วินาที
    ppg(t) {
      let v = 0;
      for (const b of this.near(t)) {
        const rr = Math.min(1.2, b.rr), u = t - b.t - 0.2;
        if (u < -0.1 || u > 1.4) continue;
        v += Math.exp(-0.5 * ((u - 0.14) / 0.055) ** 2) + 0.42 * Math.exp(-0.5 * ((u - 0.14 - 0.22 * Math.sqrt(rr)) / (0.09 * Math.sqrt(rr))) ** 2);
      }
      return v;
    }
    // ช่วงใดของจังหวะ ใช้ระบายสีหัวใจ: ห้องบนบีบหลัง P, ห้องล่างบีบหลัง QRS
    phase(t) {
      let atria = 0, ventricles = 0;
      for (const b of this.near(t)) {
        const s = shape(b.rr), P = s[0].at, T = s[4].at, bump = (x, a, z) => x > a && x < z ? Math.sin(Math.PI * (x - a) / (z - a)) : 0;
        atria = Math.max(atria, bump(t - b.t, P, P + 0.13));
        ventricles = Math.max(ventricles, bump(t - b.t, 0.01, T + 0.06));
      }
      return { atria, ventricles };
    }
  }
  const g_rr = (b, next) => Math.min(b.rr, next); // ใช้ช่วงที่สั้นกว่า คลื่นจึงไม่ล้ำจังหวะถัดไปตอนเร่งกะทันหัน

  // ---------- กล้ามเนื้อ ----------
  const UNITS = 60;
  class Muscle {
    constructor(seed = 2, fs = 1000) {
      this.fs = fs; this.r = rng(seed); this.i = 0; this.on = 0; this.noise = 0.012; this.gain = 1; this.hum = 0;
      this.ring = new Float64Array(64);
      this.u = Array.from({ length: UNITS }, (_, k) => {
        const p = k / (UNITS - 1), s = (0.0034 - 0.0011 * p) * fs, n = 2 * Math.ceil(3 * s) + 1; // หน่วยใหญ่คลื่นสูงและแคบกว่า
        const size = 0.045 * Math.exp(Math.log(9) * p) * (this.r() < 0.5 ? -1 : 1) * (0.75 + 0.5 * this.r());
        return { th: 0.015 + 0.72 * Math.pow(p, 1.7), next: 0, live: false, wave: Float64Array.from({ length: n }, (_, j) => { const z = (j - (n - 1) / 2) / s; return size * (1 - 2 * z * z) * Math.exp(-z * z); }) };
      });
    }
    // drive 0..1 = ออกแรงแค่ไหน  คืนค่าหนึ่งตัวอย่าง
    step(drive) {
      const n = this.ring.length, now = this.i++;
      this.on = 0;
      for (const m of this.u) {
        if (drive < m.th) { m.live = false; continue; }
        this.on++;
        const rate = Math.min(35, 8 + 42 * (drive - m.th)), gap = () => (this.fs / rate) * Math.max(0.3, 1 + 0.2 * gauss(this.r));
        if (!m.live) { m.live = true; m.next = now + this.r() * (this.fs / rate); }
        if (now >= m.next) { for (let j = 0; j < m.wave.length; j++) this.ring[(now + j) % n] += m.wave[j]; m.next = now + gap(); }
      }
      const v = this.ring[now % n]; this.ring[now % n] = 0;
      return this.gain * v + this.noise * gauss(this.r) + this.hum * Math.sin(2 * Math.PI * 50 * now / this.fs);
    }
  }

  // ความแรงเฉลี่ยของสัญญาณย้อนหลังหนึ่งหน้าต่าง
  class Rms {
    constructor(n) { this.size(n); }
    size(n) { this.b = new Float64Array(Math.max(1, Math.round(n))); this.k = this.sum = 0; }
    push(v) { const q = v * v, j = this.k++ % this.b.length; this.sum += q - this.b[j]; this.b[j] = q; return Math.sqrt(Math.max(0, this.sum) / this.b.length); }
  }

  root.BIO = { rng, gauss, PARTS, shape, Heart, Muscle, Rms, UNITS };
})(typeof self !== "undefined" ? self : globalThis);

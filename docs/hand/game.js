// กติกาของเกมมือหุ่นยนต์ ไม่ยุ่งกับหน้าจอ ชุดทดสอบเล่นไฟล์นี้ด้วยผู้เล่นจำลอง
// สัญญาณกล้ามเนื้อ → ความแรงเฉลี่ยย้อนหลังหนึ่งหน้าต่าง → ข้ามเส้นเริ่มทำงาน → มือขยับ
(function (root) {
  "use strict";
  const FULL = 0.42;                      // ความแรงเฉลี่ยเมื่อเกร็งเต็มที่ใน bio.js
  const TOUCH = { ball: 0.62, egg: 0.7 }; // มือหุบถึงตรงนี้แล้วแตะของพอดี
  const LEVELS = [
    { id: "ball", name: "หยิบลูกบอล", win: 200, thr: 0.1 },
    { id: "egg", name: "ถือไข่", win: 200, thr: 0.05 },
    { id: "noise", name: "มือขยับเอง", win: 200, thr: 0.06 },
    { id: "catch", name: "รับลูกบอล", win: 100, thr: 0.25 },
  ];
  const BALLS = 6, NEED = 4, FALL = 0.85, STAY = 0.45;
  const EGG = { lo: 0.24, hi: 0.66, hold: 5 };

  class Game {
    constructor(level, seed = 1) {
      Object.assign(this, { level, id: LEVELS[level].id, win: LEVELS[level].win, thr: LEVELS[level].thr });
      this.r = BIO.rng(seed + 100); this.mus = [new BIO.Muscle(seed), new BIO.Muscle(seed + 7)]; this.env = [new BIO.Rms(this.win), new BIO.Rms(this.win)];
      this.t = 0; this.drive = [0, 0]; this.e = [0, 0]; this.v = [0, 0]; this.c = 0; this.lift = 0; this.status = "play"; this.stage = 0; this.clock = 0; this.progress = 0; this.has = false; this.moving = 0; this.why = "";
      this.grip = 0; this.bad = 0; this.shot = 0; this.caught = 0; this.balls = []; this.wait = 1.6; this.drop = -1; this.pressAt = -1; this.delays = []; this.self = 0; this.spike = 0; this.quiet = 0.5;
      if (this.id === "noise") this.mus[0].hum = 0.17; // ไฟบ้านปนเข้ามาที่ขั้วฝั่งกำมือ
    }
    setWindow(ms) { if (ms !== this.win) { this.win = ms; for (const e of this.env) e.size(ms); } }
    end(ok, why = "") { this.status = ok ? "win" : "lose"; this.why = why; }

    // input = { close, open } ปุ่มที่กดอยู่  each(v, e) เรียกทุกตัวอย่างเพื่อวาดกราฟ
    step(dt, input, each) {
      const n = Math.round(dt * 1000);
      if (input.close && !this.was) { this.pressAt = this.t; } this.was = input.close;
      for (let i = 0; i < n; i++) { this.ms(input); each?.(this.v, this.e); }
    }
    ms(input) {
      const h = 0.001, egg = this.id === "egg"; this.t += h;
      [input.close, input.open].forEach((on, k) => {
        const up = egg && !k ? 0.36 : 5, down = egg && !k ? 0.4 : 9; // ด่านไข่ แรงค่อย ๆ ขึ้นลงเพื่อให้คุมได้
        this.drive[k] = Math.max(0, Math.min(1, this.drive[k] + (on ? up : -down) * h));
        let v = this.mus[k].step(this.drive[k] < 0.012 ? 0 : this.drive[k]);
        if (this.id === "catch" && !k) { if ((this.quiet -= h) <= 0) { this.quiet = 0.35 + 0.6 * this.r(); this.spike = 20; } if (this.spike-- > 0) v += this.spike % 4 < 2 ? 0.75 : -0.75; } // สายขยับ เกิดสัญญาณสั้น 20 ms
        this.v[k] = v; this.e[k] = this.env[k].push(v);
      });
      const [f, o] = this.e, close = f > this.thr && f >= o, open = !close && o > this.thr;
      const limit = this.has ? TOUCH[egg ? "egg" : "ball"] : 1, was = this.moving;
      this.moving = close ? 1 : open || (this.id === "catch" && !close) ? -1 : 0;
      if (this.moving === 1 && was !== 1) { if (this.pressAt >= 0 && this.t - this.pressAt < 0.8) { this.delays.push(this.t - this.pressAt); this.pressAt = -1; } else if (!input.close && this.drive[0] === 0) this.self++; }
      this.c = Math.max(0, Math.min(Math.max(limit, 0), this.c + this.moving * h * (this.id === "catch" ? (this.moving > 0 ? 6 : 1.1) : this.moving > 0 ? 3 : 2.4)));
      if (this.status === "play") this[this.id](h);
    }

    ball(h) {
      if (this.stage === 0) { this.has = this.c < TOUCH.ball + 0.02; if (this.c >= TOUCH.ball) { this.stage = 1; this.clock = 0; } this.progress = 0.4 * Math.min(1, this.c / TOUCH.ball); }
      else if (this.stage === 1) {
        this.clock += h; this.lift = Math.min(1, this.clock / 0.9); this.progress = 0.4 + 0.3 * Math.min(1, this.clock / 1.4);
        if (this.c < TOUCH.ball - 0.12) { this.stage = 0; this.lift = 0; } else if (this.clock > 1.4) this.stage = 2;
      } else { if (this.c < TOUCH.ball - 0.12) { this.has = false; this.progress = 1; this.end(true); } }
    }

    egg(h) {
      this.has = true; this.grip += ((this.c >= TOUCH.egg ? this.e[0] / FULL : 0) - this.grip) * h / 0.12; // มอเตอร์ตอบสนองช้ากว่าสัญญาณเล็กน้อย
      if (this.grip > EGG.hi) { this.bad += h; if (this.bad > 0.12) { this.has = false; return this.end(false, "crush"); } } else if (this.stage && this.grip < EGG.lo) { this.bad += h; if (this.bad > 0.5) { this.has = false; return this.end(false, "slip"); } } else this.bad = 0;
      if (this.grip >= EGG.lo) this.stage = 1;
      if (this.grip >= EGG.lo && this.grip <= EGG.hi) this.clock += h;
      this.lift = this.stage ? Math.min(1, this.lift + h * 1.2) : 0;
      this.progress = Math.min(1, this.clock / EGG.hold); if (this.progress >= 1) this.end(true);
    }

    noise(h) {
      if (this.stage === 0) { this.clock = this.c < 0.3 && this.moving !== 1 ? this.clock + h : 0; this.progress = 0.7 * Math.min(1, this.clock / 3); if (this.clock >= 3) this.stage = 1; }
      else { this.progress = 0.7 + 0.3 * this.c; if (this.c >= 0.95) this.end(true); }
    }

    // ลูกบอลรออยู่ข้างบน แล้วตกในเวลาที่เดาไม่ได้ ต้องหุบมือตอนลูกอยู่ในมือพอดี
    catch(h) {
      if (this.drop < 0) { this.wait -= h; if (this.wait <= 0) this.drop = 0; return; }
      this.drop += h;
      if (this.drop < FALL) return;
      if (this.drop - h < FALL) this.shot = this.c < 0.3 ? 1 : 2;      // 1 = ลงกลางมือ, 2 = มือหุบอยู่ ลูกกระเด้งออก
      if (this.shot === 1 && this.c >= TOUCH.ball && !this.has) { this.has = true; this.c = TOUCH.ball; this.caught++; this.balls.push(true); this.hold = 0.5; }
      if (this.has) { this.hold -= h; if (this.hold > 0) return; this.has = false; return this.next(); }
      if (this.drop > FALL + STAY && this.shot === 1) { this.shot = 2; }
      if (this.drop > FALL + STAY + 0.5) { this.balls.push(false); this.next(); }
    }
    next() {
      this.drop = -1; this.shot = 0; this.wait = 1 + 1.4 * this.r(); this.progress = this.balls.length / BALLS;
      if (this.balls.length >= BALLS) this.end(this.caught >= NEED);
    }
    get delay() { return this.delays.length ? this.delays.reduce((a, b) => a + b, 0) / this.delays.length : 0; }
  }
  Object.assign(Game, { LEVELS, TOUCH, EGG, BALLS, NEED, FALL, STAY, FULL });
  root.Game = Game;
})(typeof self !== "undefined" ? self : globalThis);

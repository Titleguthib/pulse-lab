# ปัญหาข้ามรุ่นมือถือ และสิ่งที่เว็บทำ (22 ธ.ค. 2026)

ทั้งหมดทดสอบกับกล้องจำลองใน Chrome เท่านั้น **ยังไม่ได้ทดสอบกับมือถือจริง**

| ปัญหา | หลักฐาน | สิ่งที่เว็บทำ |
|---|---|---|
| iPhone เปิดเลนส์มุมกว้างพิเศษแทนเลนส์หลัก (พบบน iPhone 12 Pro, 14 Pro, iOS 16.4) | [WebKit 253186](https://bugs.webkit.org/show_bug.cgi?id=253186) แก้แล้ว | หาเลนส์เดี่ยวปกติก่อน |
| iPhone ที่มีเลนส์รวม 3 ตัวสลับเลนส์เองเมื่อมีของมาใกล้ (iOS 17) | [WebKit 262416](https://bugs.webkit.org/show_bug.cgi?id=262416) ยังไม่ปิด ณ วันที่อ่าน | เลี่ยงเลนส์ชื่อ Triple / Dual / Ultra / Tele |
| Android บางรุ่นเปิดเลนส์ผิดตัว | รายงานใน Stack Overflow 59636464 อ่านได้แค่ผลค้นหา ไม่ได้อ่านหน้าเต็ม | เรียง "camera2 0" ก่อน (เป็นการเดาจากเลขกล้อง) |
| ข้อมูลว่ามีแฟลชมาช้า | หมายเหตุในโค้ด [vue-qrcode-reader](https://raw.githubusercontent.com/gruhn/vue-qrcode-reader/master/src/misc/camera.ts) รอ 0.5 วินาที | ถามซ้ำได้นาน 1.2 วินาที |
| Samsung บางเครื่องไม่บอกว่ามีแฟลช | [Samsung forum](https://forum.developer.samsung.com/t/torch-capability-not-detected-on-samsung-devices-using-applyconstraint/37914) อ่านได้แค่ผลค้นหา หน้าเต็มเปิดไม่ได้ | ลองเลนส์อื่น แล้วลองสั่งเปิดแฟลชอยู่ดี |
| iPhone รุ่นระบบเก่าเปิดแฟลชผ่านเว็บไม่ได้ | [WebKit 243075](https://bugs.webkit.org/show_bug.cgi?id=243075) มีผู้รายงานว่าใช้ได้บน iOS 17.5.1 | แนะนำให้หันหาแสง หรือใช้วิดีโอที่ถ่ายไว้ |
| iOS 18 รายงานสถานะแฟลชผิด | [WebKit 280970](https://bugs.webkit.org/show_bug.cgi?id=280970) | ไม่ใช้ค่านั้นตัดสิน |
| กล้องปรับแสงและสีเอง ทำให้สัญญาณแต่ละรุ่นต่างกัน | Xuan 2023, [10.3389/fdgth.2023.1301019](https://doi.org/10.3389/fdgth.2023.1301019) Pixel 4, Pixel 7, Galaxy S22, Moto G 2022 (งานวัดอัตราส่วนสี ไม่ใช่ชีพจร) | ล็อกแสงและสีเมื่อเครื่องรองรับ |
| ภาพตกเฟรม ทำให้ผิดที่ชีพจรสูง (Nexus 5X) และมือสั่น (Note 20 Ultra) | [arXiv 2506.23414](https://arxiv.org/abs/2506.23414) 20 รุ่น | บอกว่ากล้องส่งภาพช้า ไม่แสดงตัวเลข |
| เปิดลิงก์ในแอป LINE | [LINE Developers](https://developers.line.biz/en/docs/messaging-api/using-line-url-scheme/) | ถ้ากล้องเปิดไม่ได้ มีปุ่มเปิดนอกแอป; แชร์ลิงก์แบบเติม `?openExternalBrowser=1` |

ช่อง "ข้อมูลเครื่องนี้" ท้ายหน้า ให้ผู้ทดสอบคัดลอกส่งเอง ไม่มีตัวเลขชีพจร เว็บไม่ส่งอะไรออกไป

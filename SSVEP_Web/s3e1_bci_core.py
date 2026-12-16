"""Unicorn Core-4: Filtered EEG to LSL (Headless / Auto-Retry)."""

import time
import gpype as gp

# เรียงลำดับช่องสัญญาณให้ตรงกับหน้าเว็บ (O1, O2, Pz, Fz)
MONTAGE = gp.Montage(["O1", "Pz", "Fz", "O2"])


if __name__ == "__main__":
    print("=== Unicorn Core-4 LSL Streamer (Filtered 1-30Hz + Notch) ===")
    print("กำลังเริ่มต้นระบบและค้นหาสัญญาณ Bluetooth (กด Ctrl+C เพื่อยกเลิก)...")

    while True:
        p = gp.Pipeline()

        # 1. รับสัญญาณจาก Unicorn Core-4
        source = gp.BCICore(montage=MONTAGE, channel_selection=range(4))

        # 2. ตัวกรองสัญญาณ (ตัด DC Offset และไฟบ้าน 50/60Hz เพื่อให้กราฟไม่ตกขอบ ±100 uV)
        bandpass = gp.Bandpass(f_lo=1, f_hi=30)
        notch50 = gp.Bandstop(f_lo=48, f_hi=52)
        notch60 = gp.Bandstop(f_lo=58, f_hi=62)

        # 3. ส่งสัญญาณที่กรองแล้วเข้า LSL (หน้าเว็บและ LabRecorder รับไปใช้งานได้ทันที)
        sender = gp.LSLSender(stream_name="Core4_EEG")

        # เชื่อมต่อสายสัญญาณ: source -> bandpass -> notch50 -> notch60 -> sender
        p.connect(source, bandpass)
        p.connect(bandpass, notch50)
        p.connect(notch50, notch60)
        p.connect(notch60, sender)

        try:
            print("\n[STATUS] กำลังสแกนหาอุปกรณ์ Unicorn Core-4...")
            p.start()
            print("[CONNECTED] เชื่อมต่อสำเร็จ! กำลังส่งสัญญาณ EEG ที่กรองแล้วเข้า LSL ('Core4_EEG')...")
            print("กด Ctrl+C เพื่อหยุดการทำงาน")

            while True:
                time.sleep(1)

        except ConnectionError:
            print("[NOT FOUND] หาอุปกรณ์ไม่เจอ! (กรุณาเช็กว่าเปิดสวิตช์หมวกและเปิด Bluetooth แล้ว)")
            print("[RETRY] จะลองค้นหาใหม่อีกครั้งใน 3 วินาที...")
            try:
                p.stop()
                p.close()
            except Exception:
                pass
            time.sleep(3)

        except KeyboardInterrupt:
            print("\n[STOPPED] หยุดการทำงานเรียบร้อยแล้ว")
            try:
                p.stop()
                p.close()
            except Exception:
                pass
            break

        except Exception as e:
            print(f"\n[ERROR] เกิดข้อผิดพลาด: {e}")
            try:
                p.stop()
                p.close()
            except Exception:
                pass
            break
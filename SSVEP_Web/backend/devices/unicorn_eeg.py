import time
import math
import random
import threading
from collections import deque
import numpy as np
from scipy.signal import butter, filtfilt, welch
from sklearn.cross_decomposition import CCA

try:
    from pylsl import StreamInlet, resolve_byprop
except ImportError:
    StreamInlet = None
    resolve_byprop = None

FS = 250  # Sampling rate ของ Unicorn Hybrid Black (250 Hz)

# ลำดับช่องสัญญาณที่ต้องการใช้งานในเว็บ
EEG_CHANNELS = ["O1", "Pz", "Fz", "O2"]

# ลำดับ index ของช่องสัญญาณที่รับมาจาก LSL
CHANNEL_REORDER_INDICES = [0, 1, 2, 3]

TARGET_FREQS = {
    "top-center": [7.0, 14.0],
    "center-right": [8.0, 16.0],
    "center-bottom": [13.0, 26.0],
    "center-left": [6.0, 18.0],
    "center": [15.0, 7.5]
}


class UnicornEEGDevice:
    def __init__(self):
        self.inlet = None
        self.device_name = None
        self.is_connected = False
        self.mode = "DISCONNECTED"
        self.latest_sample = [0.0] * len(EEG_CHANNELS)
        self.latest_quality = [0] * len(EEG_CHANNELS)
        # บัฟเฟอร์หน้าต่าง 1 วินาที (250 samples) สำหรับประเมินคุณภาพสัญญาณจริง
        self.quality_window = deque(maxlen=FS)
        self.trial_buffer = []
        self.is_recording_trial = False
        self._lock = threading.Lock()

    def connect(self, allow_simulation=False, serial_id=None):
        """เชื่อมต่อสตรีมสัญญาณ LSL ชื่อ 'Core4_EEG' ที่ส่งมาจาก gpype"""
        if self.mode == "UNICORN_LIVE" and self.is_connected:
            return True

        if resolve_byprop is not None:
            try:
                print("[Unicorn EEG] กำลังค้นหาสตรีม LSL 'Core4_EEG'...")
                streams = resolve_byprop("name", "Core4_EEG", timeout=3.0)
                if streams:
                    self.inlet = StreamInlet(streams[0], max_buflen=360)
                    self.device_name = "Core4_EEG (LSL: O1, Pz, Fz, O2)"
                    self.is_connected = True
                    self.mode = "UNICORN_LIVE"
                    threading.Thread(target=self._acquisition_loop, daemon=True).start()
                    print(f"[Unicorn EEG] เชื่อมต่อ LSL สำเร็จ: {self.device_name}")
                    return True
            except Exception as e:
                print(f"[Unicorn EEG] เชื่อมต่อ LSL ไม่สำเร็จ: {e}")

        if not allow_simulation:
            self.is_connected = False
            self.mode = "DISCONNECTED"
            raise ConnectionError("ไม่พบสตรีม LSL 'Core4_EEG' กรุณารันไฟล์ s3e1_bci_core.py ก่อน")

        self.is_connected = True
        self.mode = "SIMULATION"
        print("[Unicorn EEG] ยังไม่พบสตรีม LSL กำลังทำงานในโหมด SIMULATION และรอเชื่อมต่ออัตโนมัติ...")
        threading.Thread(target=self._auto_reconnect_loop, daemon=True).start()
        return True

    def _auto_reconnect_loop(self):
        """วนค้นหาสตรีม 'Core4_EEG' ในเบื้องหลังทุก 2 วินาทีจนกว่าหมวกจะพร้อม"""
        while self.mode == "SIMULATION" and resolve_byprop is not None:
            try:
                streams = resolve_byprop("name", "Core4_EEG", timeout=1.5)
                if streams:
                    self.inlet = StreamInlet(streams[0], max_buflen=360)
                    self.device_name = "Core4_EEG (LSL: O1, Pz, Fz, O2)"
                    self.is_connected = True
                    self.mode = "UNICORN_LIVE"
                    threading.Thread(target=self._acquisition_loop, daemon=True).start()
                    print(f"[Unicorn EEG] สลับเข้าสู่โหมดหมวกจริงสำเร็จ: {self.device_name}")
                    break
            except Exception:
                pass
            time.sleep(2.0)

    def _compute_real_signal_quality(self, window_arr: np.ndarray):
        """
        ประเมินคุณภาพสัญญาณจริง (0-100%) จากหน้าต่างข้อมูล 1 วินาทีล่าสุด (250 samples)
        - Flatline / อิเล็กโทรดไม่สัมผัสผิว (RMS < 1.0 uV) -> คุณภาพต่ำ
        - สัญญาณ EEG ปกติ (RMS 3 - 45 uV และ Peak-to-Peak < 150 uV) -> คุณภาพสูง (85-100%)
        - สัญญาณรบกวนแรง / ขยับศีรษะ / อิเล็กโทรดหลวม (RMS > 50 uV) -> คุณภาพลดลงตามความแรงของ Noise
        """
        if window_arr.shape[0] < 50:
            return [0] * len(EEG_CHANNELS)

        qualities = []
        for ch in range(len(EEG_CHANNELS)):
            sig = window_arr[:, ch]
            sig_centered = sig - np.mean(sig)
            rms = float(np.sqrt(np.mean(sig_centered ** 2)))
            ptp = float(np.ptp(sig_centered))

            if rms < 0.8 or ptp < 2.0:
                score = int(np.clip(rms * 25.0, 0, 20))
            elif rms <= 45.0 and ptp <= 160.0:
                noise_penalty = max(0.0, (rms - 12.0) * 0.42)
                score = int(np.clip(100.0 - noise_penalty, 85, 100))
            else:
                excess_rms = max(0.0, rms - 45.0)
                excess_ptp = max(0.0, (ptp - 160.0) * 0.15)
                score = int(np.clip(84.0 - (excess_rms * 0.9) - excess_ptp, 5, 84))

            qualities.append(score)
        return qualities

    def _acquisition_loop(self):
        """วนลูปดึงข้อมูลจาก LSL และคำนวณคุณภาพสัญญาณจริง"""
        last_q_calc = 0.0
        while self.mode == "UNICORN_LIVE" and self.inlet is not None:
            try:
                chunk, timestamps = self.inlet.pull_chunk(timeout=0.05, max_samples=25)
                if timestamps:
                    raw_arr = np.array(chunk, dtype=np.float32)
                    if raw_arr.shape[1] >= 4:
                        eeg_4ch = raw_arr[:, CHANNEL_REORDER_INDICES]
                    else:
                        eeg_4ch = raw_arr[:, :len(EEG_CHANNELS)]

                    now = time.time()
                    with self._lock:
                        self.latest_sample = [round(float(v), 2) for v in eeg_4ch[-1]]
                        for row in eeg_4ch:
                            self.quality_window.append(row)

                        # อัปเดตเปอร์เซ็นต์ความสมบูรณ์จริงทุก 0.25 วินาที
                        if now - last_q_calc >= 0.25 and len(self.quality_window) >= 50:
                            win_np = np.array(self.quality_window, dtype=np.float32)
                            self.latest_quality = self._compute_real_signal_quality(win_np)
                            last_q_calc = now

                        if self.is_recording_trial:
                            self.trial_buffer.append(eeg_4ch.copy())
                else:
                    time.sleep(0.005)
            except Exception as e:
                print(f"[Unicorn EEG] LSL Read Error: {e}")
                self.mode = "DISCONNECTED"
                self.is_connected = False
                break

    def read_sample(self):
        """อ่านค่า EEG ล่าสุด 1 ตัวอย่างพร้อมคุณภาพสัญญาณจริง (4 Channels: O1, Pz, Fz, O2)"""
        if self.mode == "UNICORN_LIVE":
            with self._lock:
                channels = list(self.latest_sample)
                quality = list(self.latest_quality)
            return {"channels": channels, "quality": quality, "mode": self.mode}

        if self.mode == "SIMULATION":
            t = time.time()
            channels = [
                round(16.0 * math.sin(2 * math.pi * (8 + i * 2) * t) + random.uniform(-4.5, 4.5), 2)
                for i in range(len(EEG_CHANNELS))
            ]
            quality = [0 for _ in EEG_CHANNELS]
            return {"channels": channels, "quality": quality, "mode": self.mode}

        return None

    def start_trial_capture(self):
        """เริ่มเก็บหน้าต่างสัญญาณ EEG เมื่อเข้าสู่ช่วงกระตุ้น (STIM)"""
        with self._lock:
            self.trial_buffer = []
            self.is_recording_trial = True

    def stop_and_analyze_trial(self, freq_mode: str = "Fundamental"):
        """หยุดเก็บสัญญาณเมื่อจบรอบกระตุ้น แล้ววิเคราะห์ FBCCA + ความล้า EEG"""
        with self._lock:
            self.is_recording_trial = False
            chunks = list(self.trial_buffer)
            self.trial_buffer = []

        if not chunks or self.mode != "UNICORN_LIVE":
            return None

        eeg_window = np.vstack(chunks)
        if eeg_window.shape[0] < FS:
            return None

        predicted_pos, fbcca_score = self._analyze_fbcca(eeg_window, freq_mode)
        eeg_fatigue_pct = self._compute_eeg_fatigue(eeg_window)

        return {
            "type": "TRIAL_RESULT",
            "predicted_pos": predicted_pos,
            "cca_score": fbcca_score,
            "eeg_fatigue_pct": eeg_fatigue_pct
        }

    def _subband_filter(self, data, low, high):
        nyq = 0.5 * FS
        b, a = butter(4, [low / nyq, min(high, nyq - 1) / nyq], btype="band")
        return filtfilt(b, a, data, axis=0)

    def _analyze_fbcca(self, eeg_window: np.ndarray, freq_mode: str = "Fundamental", num_bands: int = 5):
        n_samples = eeg_window.shape[0]
        t = np.arange(n_samples) / FS
        cca = CCA(n_components=1)

        a, b = 1.25, 0.25
        weights = [(n ** (-a)) + b for n in range(1, num_bands + 1)]
        filtered_bands = [
            self._subband_filter(eeg_window, low=n * 6.0, high=45.0)
            for n in range(1, num_bands + 1)
        ]

        best_pos = "center"
        max_score = -1.0

        for pos, freqs in TARGET_FREQS.items():
            f_list = freqs if freq_mode == "Mixed" else [freqs[0], freqs[0] * 2]
            ref_signals = []
            for f in f_list:
                ref_signals.extend([np.sin(2 * np.pi * f * t), np.cos(2 * np.pi * f * t)])
            Y_ref = np.column_stack(ref_signals)

            weighted_sum = 0.0
            for band_idx, band_data in enumerate(filtered_bands):
                U, V = cca.fit_transform(band_data, Y_ref)
                corr = np.corrcoef(U[:, 0], V[:, 0])[0, 1]
                weighted_sum += weights[band_idx] * (corr ** 2)

            if weighted_sum > max_score:
                max_score = weighted_sum
                best_pos = pos

        return best_pos, round(float(max_score), 3)

    def _compute_eeg_fatigue(self, eeg_window: np.ndarray):
        filtered = self._subband_filter(eeg_window, low=4.0, high=40.0)
        freqs_psd, psd = welch(filtered, fs=FS, nperseg=min(256, filtered.shape[0]), axis=0)
        mean_psd = np.mean(psd, axis=1)

        theta_power = np.trapezoid(mean_psd[(freqs_psd >= 4) & (freqs_psd < 8)])
        alpha_power = np.trapezoid(mean_psd[(freqs_psd >= 8) & (freqs_psd <= 13)])
        beta_power = np.trapezoid(mean_psd[(freqs_psd > 13) & (freqs_psd <= 30)])

        ratio = (theta_power + alpha_power) / max(beta_power, 1e-6)
        eeg_fatigue_pct = float(np.clip(((ratio - 0.5) / 3.0) * 100.0, 10.0, 98.0))
        return round(eeg_fatigue_pct, 1)

    def disconnect(self):
        self.mode = "DISCONNECTED"
        self.is_connected = False
        if self.inlet is not None:
            try:
                self.inlet.close_stream()
            except Exception:
                pass
            self.inlet = None
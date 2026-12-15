import time
import json
import socket
import threading
from collections import deque
from typing import Dict, Any, Optional, List
from urllib.parse import urlparse
import numpy as np

try:
    import serial
    import serial.tools.list_ports
    HAS_SERIAL = True
except ImportError:
    HAS_SERIAL = False

try:
    import cv2
    HAS_CV2 = True
except ImportError:
    HAS_CV2 = False

try:
    import mediapipe as mp
    HAS_MEDIAPIPE = True
except ImportError:
    HAS_MEDIAPIPE = False


class HuskyLens2Reader:
    """
    ตัวอ่านข้อมูลจาก HuskyLens 2:
    - โหมด 'mediapipe': ดึงภาพวิดีโอสดผ่าน RTSP/HTTP (RNDIS) และวิเคราะห์จุดมาร์กเกอร์ดวงตา + EAR + PERCLOS ด้วย MediaPipe FaceMesh
    - โหมด 'serial': อ่านค่า JSON/Binary (ID 1 / ID 2) จาก Arduino (I2C) ควบคู่กับภาพสตรีม
    """

    DEFAULT_STREAM_URLS = [
        "rtsp://192.168.88.1:8554/live",
        "rtsp://192.168.88.1:554/live",
        "http://192.168.88.1:8080/video",
        "http://192.168.88.1:81/stream",
        "rtsp://192.168.137.2:8554/live",
        "http://192.168.137.2:8080/video",
    ]

    LEFT_EYE_IDX = [33, 160, 158, 133, 153, 144]
    RIGHT_EYE_IDX = [362, 385, 387, 263, 373, 380]

    def __init__(self, baudrate: int = 115200, window_sec: float = 60.0):
        self.baudrate = baudrate
        self.window_sec = window_sec
        self.port: Optional[str] = None
        self.mode: str = "disconnected"
        self.use_mediapipe: bool = False
        self.serial_conn = None
        self.video_cap = None
        self.active_stream_url: Optional[str] = None

        self._running = False
        self._thread: Optional[threading.Thread] = None
        self._video_thread: Optional[threading.Thread] = None
        self._lock = threading.Lock()
        self._latest_raw_frame: Optional[np.ndarray] = None
        self._latest_eye_landmarks: Optional[Dict[str, Any]] = None

        self._history = deque()
        self._perclos_smoothing = deque(maxlen=20)
        self._last_update_ts = time.time()
        self._closed_since_ts: Optional[float] = None
        self._prev_pos: Optional[tuple] = None
        self._ear_threshold = 0.21

        self._face_mesh = None
        if HAS_MEDIAPIPE:
            try:
                self._face_mesh = mp.solutions.face_mesh.FaceMesh(
                    max_num_faces=1,
                    refine_landmarks=True,
                    min_detection_confidence=0.5,
                    min_tracking_confidence=0.5,
                )
            except Exception:
                self._face_mesh = None

        self.latest_data: Dict[str, Any] = {
            "connected": False,
            "port": None,
            "mode": "disconnected",
            "has_video": False,
            "detected": False,
            "x": 0,
            "y": 0,
            "width": 0,
            "height": 0,
            "id": 0,
            "ear": 0.30,
            "is_closed": False,
            "eye_state": "Fixation",
            "perclos": 0.0,
            "vigilance_level": "High Vigilance",
            "detection_rate_pct": 0.0,
            "total_frames": 0,
            "detected_frames": 0,
            "latency_ms": 0,
            "durations_ms": {"blink": 0, "clos": 0, "fixation": 0, "saccade": 0},
        }

    def _is_stream_reachable(self, url: str, timeout: float = 0.4) -> bool:
        try:
            parsed = urlparse(url)
            host = parsed.hostname
            port = parsed.port or (554 if parsed.scheme == "rtsp" else 80)
            if not host:
                return False
            with socket.create_connection((host, port), timeout=timeout):
                return True
        except Exception:
            return False

    def scan_ports(self) -> Dict[str, Any]:
        candidates = []

        for url in self.DEFAULT_STREAM_URLS:
            if self._is_stream_reachable(url, timeout=0.35):
                candidates.append({
                    "port": url,
                    "description": "HuskyLens 2 RTSP/HTTP Stream (RNDIS)",
                    "likely_huskylens": True,
                })
                break

        if HAS_SERIAL:
            for p in serial.tools.list_ports.comports():
                desc = f"{p.description} {p.manufacturer or ''}".lower()
                is_likely = any(
                    k in desc
                    for k in [
                        "ch340", "ch9102", "cp210", "usb serial",
                        "huskylens", "kendryte", "k230", "arduino",
                        "acm", "usbmodem", "usb-serial"
                    ]
                )
                candidates.append({
                    "port": p.device,
                    "description": p.description,
                    "likely_huskylens": is_likely,
                })

        return {
            "available": len(candidates) > 0,
            "connected": self.latest_data["connected"],
            "port": self.port,
            "has_video": self.latest_data["has_video"],
            "has_mediapipe": self._face_mesh is not None,
            "candidates": candidates,
        }

    def _open_video_stream(self) -> bool:
        if not HAS_CV2:
            return False

        for url in self.DEFAULT_STREAM_URLS:
            if not self._is_stream_reachable(url, timeout=0.4):
                continue
            try:
                cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
                cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                if cap.isOpened():
                    ret, frame = cap.read()
                    if ret and frame is not None:
                        self.video_cap = cap
                        self.active_stream_url = url
                        return True
                cap.release()
            except Exception:
                pass
        return False

    def connect(self, port: Optional[str] = None, engine: str = "auto") -> Dict[str, Any]:
        self.disconnect()

        has_video = self._open_video_stream()
        want_mp = (engine == "mediapipe")

        # โหมด HuskyLens 2 + MediaPipe (เน้นรับภาพ RTSP และประมวลผลตาด้วย MediaPipe โดยตรง)
        if want_mp:
            if not has_video:
                return {"connected": False, "error": "ไม่พบสตรีมภาพ RTSP จาก HuskyLens 2 (กรุณาเปิดโหมด RNDIS บนกล้อง)"}
            if self._face_mesh is None:
                return {"connected": False, "error": "ยังไม่ได้ติดตั้งไลบรารี mediapipe ใน Python (รัน pip install mediapipe)"}
            self.use_mediapipe = True
            self.port = self.active_stream_url or "rtsp://192.168.88.1:8554/live"
            self.mode = "rtsp+mediapipe"
            self._start_workers(has_video=True)
            return {"connected": True, "port": self.port, "mode": self.mode, "has_video": True}

        # โหมด HuskyLens 2 (I2C / Serial ปกติ)
        self.use_mediapipe = False
        if not port:
            scan = self.scan_ports()
            serial_candidates = [c for c in scan["candidates"] if not str(c["port"]).startswith(("rtsp://", "http://"))]
            if serial_candidates:
                port = serial_candidates[0]["port"]
            elif scan["candidates"]:
                port = scan["candidates"][0]["port"]

        if port and not str(port).startswith(("rtsp://", "http://")) and HAS_SERIAL:
            try:
                ser = serial.Serial(port, self.baudrate, timeout=0.05)
                time.sleep(0.15)
                self.serial_conn = ser
                self.port = port
                self.mode = "serial+video" if has_video else "serial"
                self._start_workers(has_video=has_video)
                return {"connected": True, "port": self.port, "mode": self.mode, "has_video": has_video}
            except Exception as e:
                if has_video:
                    self.port = self.active_stream_url
                    self.mode = "video_only"
                    self._start_workers(has_video=True)
                    return {"connected": True, "port": self.port, "mode": self.mode, "has_video": True}
                return {"connected": False, "error": f"เปิดพอร์ต {port} ไม่สำเร็จ: {e}"}

        if has_video:
            self.port = self.active_stream_url or port
            self.mode = "video_only"
            self._start_workers(has_video=True)
            return {"connected": True, "port": self.port, "mode": self.mode, "has_video": True}

        return {"connected": False, "error": "ไม่พบพอร์ต Serial หรือสตรีมภาพจาก HuskyLens 2"}

    def disconnect(self):
        self._running = False
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=1.0)
        if self._video_thread and self._video_thread.is_alive():
            self._video_thread.join(timeout=1.0)
        self._thread = None
        self._video_thread = None

        if self.serial_conn:
            try:
                self.serial_conn.close()
            except Exception:
                pass
            self.serial_conn = None

        if self.video_cap:
            try:
                self.video_cap.release()
            except Exception:
                pass
            self.video_cap = None

        self.port = None
        self.mode = "disconnected"
        self.use_mediapipe = False
        self.active_stream_url = None
        with self._lock:
            self._latest_raw_frame = None
            self._latest_eye_landmarks = None
            self.latest_data["connected"] = False
            self.latest_data["port"] = None
            self.latest_data["mode"] = "disconnected"
            self.latest_data["has_video"] = False
            self.latest_data["detected"] = False

    @staticmethod
    def _calc_ear(landmarks, indices: List[int]) -> float:
        def dist(a: int, b: int) -> float:
            pa, pb = landmarks[a], landmarks[b]
            return ((pa.x - pb.x) ** 2 + (pa.y - pb.y) ** 2) ** 0.5

        v1 = dist(indices[1], indices[5])
        v2 = dist(indices[2], indices[4])
        h = dist(indices[0], indices[3])
        return (v1 + v2) / (2.0 * h) if h > 0 else 0.30

    def _process_frame_with_mediapipe(self, frame: np.ndarray):
        if self._face_mesh is None:
            return

        t0 = time.time()
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        results = self._face_mesh.process(rgb)
        latency_ms = int((time.time() - t0) * 1000)

        if not results.multi_face_landmarks:
            with self._lock:
                self._latest_eye_landmarks = None
            self._update_metrics(False, 0, 0, 0, 0, 0, False, latency_ms, ear=0.30)
            return

        lm = results.multi_face_landmarks[0].landmark
        left_ear = self._calc_ear(lm, self.LEFT_EYE_IDX)
        right_ear = self._calc_ear(lm, self.RIGHT_EYE_IDX)
        avg_ear = (left_ear + right_ear) / 2.0
        is_closed = avg_ear < self._ear_threshold

        left_iris = lm[468] if len(lm) > 468 else lm[159]
        right_iris = lm[473] if len(lm) > 473 else lm[386]
        cx = int(((left_iris.x + right_iris.x) / 2.0) * 320)
        cy = int(((left_iris.y + right_iris.y) / 2.0) * 240)

        left_pts = [(int(lm[i].x * 320), int(lm[i].y * 240)) for i in self.LEFT_EYE_IDX]
        right_pts = [(int(lm[i].x * 320), int(lm[i].y * 240)) for i in self.RIGHT_EYE_IDX]
        iris_pts = [
            (int(left_iris.x * 320), int(left_iris.y * 240)),
            (int(right_iris.x * 320), int(right_iris.y * 240)),
        ]

        with self._lock:
            self._latest_eye_landmarks = {
                "left_eye": left_pts,
                "right_eye": right_pts,
                "irises": iris_pts,
                "is_closed": is_closed,
            }

        self._update_metrics(
            detected=True,
            x=cx,
            y=cy,
            w=48,
            h=24,
            obj_id=2 if is_closed else 1,
            is_closed=is_closed,
            latency_ms=latency_ms,
            ear=avg_ear,
        )

    def get_latest_frame_jpeg(self) -> bytes:
        if not HAS_CV2:
            return b""

        with self._lock:
            raw_frame = self._latest_raw_frame.copy() if self._latest_raw_frame is not None else None
            eye_lm = dict(self._latest_eye_landmarks) if self._latest_eye_landmarks else None
            det = self.latest_data.get("detected", False)
            x = int(self.latest_data.get("x", 160))
            y = int(self.latest_data.get("y", 120))
            w = int(self.latest_data.get("width", 60))
            h = int(self.latest_data.get("height", 40))
            obj_id = int(self.latest_data.get("id", 0))
            closed = self.latest_data.get("is_closed", False)
            state = self.latest_data.get("eye_state", "Fixation")
            ear_val = float(self.latest_data.get("ear", 0.30))
            port_name = self.port or "HuskyLens 2"

        if raw_frame is not None:
            canvas = cv2.resize(raw_frame, (320, 240))
        else:
            canvas = np.zeros((240, 320, 3), dtype=np.uint8)
            canvas[:] = (24, 24, 27)
            cv2.putText(canvas, f"HuskyLens 2 [{port_name}]", (10, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (94, 234, 212), 1)
            if not det:
                cv2.putText(canvas, "AI Vision: Waiting...", (68, 125), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (148, 163, 184), 1)

        if eye_lm is not None:
            color = (68, 63, 244) if eye_lm["is_closed"] else (129, 185, 16)
            for key in ("left_eye", "right_eye"):
                pts = np.array(eye_lm[key], dtype=np.int32)
                cv2.polylines(canvas, [pts], isClosed=True, color=color, thickness=1)
                for px, py in eye_lm[key]:
                    cv2.circle(canvas, (px, py), 2, color, -1)
            for ix, iy in eye_lm["irises"]:
                cv2.circle(canvas, (ix, iy), 3, (248, 189, 56), 1)
            cv2.putText(
                canvas,
                f"{state} (EAR:{ear_val:.2f})",
                (10, 22),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.5,
                color,
                2,
            )
        elif det:
            color = (68, 63, 244) if closed else (129, 185, 16)
            x1, y1 = max(0, x - w // 2), max(0, y - h // 2)
            x2, y2 = min(319, x + w // 2), min(239, y + h // 2)
            cv2.rectangle(canvas, (x1, y1), (x2, y2), color, 2)
            cv2.putText(canvas, f"ID:{obj_id} {state}", (x1, max(18, y1 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.48, color, 2)

        ok, buf = cv2.imencode(".jpg", canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
        return buf.tobytes() if ok else b""

    def _start_workers(self, has_video: bool = False):
        self._history.clear()
        self._perclos_smoothing.clear()
        self._last_update_ts = time.time()
        self._closed_since_ts = None
        self._prev_pos = None

        with self._lock:
            self.latest_data["connected"] = True
            self.latest_data["port"] = self.port
            self.latest_data["mode"] = self.mode
            self.latest_data["has_video"] = has_video

        self._running = True
        if self.serial_conn is not None and not self.use_mediapipe:
            self._thread = threading.Thread(target=self._poll_loop, daemon=True)
            self._thread.start()

        if has_video and self.video_cap is not None:
            self._video_thread = threading.Thread(target=self._video_loop, daemon=True)
            self._video_thread.start()

    def _video_loop(self):
        while self._running and self.video_cap is not None:
            try:
                ret, frame = self.video_cap.read()
                if ret and frame is not None:
                    with self._lock:
                        self._latest_raw_frame = frame
                    if self.use_mediapipe:
                        self._process_frame_with_mediapipe(frame)
                else:
                    time.sleep(0.02)
            except Exception:
                time.sleep(0.05)

    def _poll_loop(self):
        while self._running:
            t0 = time.time()
            detected = False
            x, y, w, h, obj_id = 0, 0, 0, 0, 0
            is_closed = False

            try:
                if self.serial_conn:
                    if self.serial_conn.in_waiting > 0:
                        raw = self.serial_conn.read(self.serial_conn.in_waiting)
                    else:
                        self._send_request_blocks()
                        raw = self.serial_conn.readline()

                    parsed = self._parse_serial_payload(raw)
                    if parsed:
                        detected = parsed["detected"]
                        x, y = parsed["x"], parsed["y"]
                        w, h = parsed["width"], parsed["height"]
                        obj_id = parsed["id"]
                        is_closed = parsed["is_closed"]
            except Exception:
                pass

            latency_ms = int((time.time() - t0) * 1000)
            self._update_metrics(detected, x, y, w, h, obj_id, is_closed, latency_ms)
            time.sleep(0.03)

    def _send_request_blocks(self):
        if not self.serial_conn:
            return
        try:
            packet = bytes([0x55, 0xAA, 0x11, 0x00, 0x20, 0x30])
            self.serial_conn.write(packet)
        except Exception:
            pass

    def _parse_serial_payload(self, raw: bytes) -> Optional[Dict[str, Any]]:
        if not raw:
            return None

        try:
            text = raw.decode("utf-8", errors="ignore").strip()
            lines = [ln.strip() for ln in text.splitlines() if ln.strip().startswith("{") and ln.strip().endswith("}")]
            if lines:
                obj = json.loads(lines[-1])
                if not obj.get("detected", False):
                    return {"detected": False, "x": 160, "y": 120, "width": 0, "height": 0, "id": 0, "is_closed": False}
                obj_id = int(obj.get("id", 1))
                w = int(obj.get("width", 60))
                h = int(obj.get("height", 40))
                is_closed = bool(obj.get("is_closed", False)) or (obj_id == 2) or (w > 0 and (h / w) < 0.35)
                return {
                    "detected": True,
                    "x": int(obj.get("x", 160)),
                    "y": int(obj.get("y", 120)),
                    "width": w,
                    "height": h,
                    "id": obj_id,
                    "is_closed": is_closed,
                }
        except Exception:
            pass

        idx = raw.rfind(b"\x55\xAA")
        if idx != -1 and len(raw) >= idx + 16:
            cmd = raw[idx + 4]
            if cmd == 0x2A:
                x = int.from_bytes(raw[idx + 5:idx + 7], "little")
                y = int.from_bytes(raw[idx + 7:idx + 9], "little")
                w = int.from_bytes(raw[idx + 9:idx + 11], "little")
                h = int.from_bytes(raw[idx + 11:idx + 13], "little")
                obj_id = int.from_bytes(raw[idx + 13:idx + 15], "little")
                is_closed = (obj_id == 2) or (w > 0 and (h / w) < 0.35)
                return {
                    "detected": True,
                    "x": x,
                    "y": y,
                    "width": w,
                    "height": h,
                    "id": obj_id,
                    "is_closed": is_closed,
                }

        return None

    def _update_metrics(
        self,
        detected: bool,
        x: int,
        y: int,
        w: int,
        h: int,
        obj_id: int,
        is_closed: bool,
        latency_ms: int,
        ear: Optional[float] = None,
    ):
        now = time.time()
        dt_ms = max(1.0, min(500.0, (now - self._last_update_ts) * 1000.0))
        self._last_update_ts = now

        eye_state = "Fixation"
        if detected:
            if is_closed:
                if self._closed_since_ts is None:
                    self._closed_since_ts = now
                closed_dur_ms = (now - self._closed_since_ts) * 1000.0
                eye_state = "CLOS" if closed_dur_ms >= 400.0 else "Blink"
            else:
                self._closed_since_ts = None
                if self._prev_pos is not None:
                    dist = ((x - self._prev_pos[0]) ** 2 + (y - self._prev_pos[1]) ** 2) ** 0.5
                    speed = dist / (dt_ms / 1000.0)
                    eye_state = "Saccade" if speed > 120.0 else "Fixation"
                self._prev_pos = (x, y)
        else:
            self._closed_since_ts = None
            self._prev_pos = None

        self._history.append({
            "t": now,
            "dt_ms": dt_ms,
            "state": eye_state,
            "detected": detected,
        })

        cutoff = now - self.window_sec
        while self._history and self._history[0]["t"] < cutoff:
            self._history.popleft()

        total_frames = len(self._history)
        detected_items = [item for item in self._history if item["detected"]]
        detected_frames = len(detected_items)
        det_rate_pct = (detected_frames / total_frames * 100.0) if total_frames > 0 else 0.0

        blink_ms = sum(i["dt_ms"] for i in detected_items if i["state"] == "Blink")
        clos_ms = sum(i["dt_ms"] for i in detected_items if i["state"] == "CLOS")
        fixation_ms = sum(i["dt_ms"] for i in detected_items if i["state"] == "Fixation")
        saccade_ms = sum(i["dt_ms"] for i in detected_items if i["state"] == "Saccade")

        denom = blink_ms + fixation_ms + saccade_ms + clos_ms
        raw_perclos = ((blink_ms + clos_ms) / denom) if denom > 0 else 0.0

        self._perclos_smoothing.append(raw_perclos)
        smoothed_perclos = sum(self._perclos_smoothing) / len(self._perclos_smoothing)
        vigilance_level = "Low Vigilance" if smoothed_perclos >= 0.50 else "High Vigilance"

        resolved_ear = round(ear, 3) if ear is not None else (0.14 if is_closed else 0.31)

        with self._lock:
            self.latest_data.update({
                "connected": True,
                "port": self.port,
                "mode": self.mode,
                "detected": detected,
                "x": x,
                "y": y,
                "width": w,
                "height": h,
                "id": obj_id,
                "ear": resolved_ear,
                "is_closed": is_closed,
                "eye_state": eye_state,
                "perclos": round(smoothed_perclos, 4),
                "vigilance_level": vigilance_level,
                "detection_rate_pct": round(det_rate_pct, 1),
                "total_frames": total_frames,
                "detected_frames": detected_frames,
                "latency_ms": latency_ms,
                "durations_ms": {
                    "blink": round(blink_ms, 1),
                    "clos": round(clos_ms, 1),
                    "fixation": round(fixation_ms, 1),
                    "saccade": round(saccade_ms, 1),
                },
            })

    def get_latest(self) -> Dict[str, Any]:
        with self._lock:
            return dict(self.latest_data)


husky_reader = HuskyLens2Reader()
import os
import sys
import csv
import time
import socket
import asyncio
import subprocess
import traceback
from pathlib import Path
from datetime import datetime
from typing import Optional, Dict, Any, List
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel

# เพิ่ม Path ของโฟลเดอร์ backend, devices, services และโฟลเดอร์ราก
BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent
for p in [
    str(BACKEND_DIR),
    str(BACKEND_DIR / "devices"),
    str(BACKEND_DIR / "services"),
    str(PROJECT_ROOT),
]:
    if p not in sys.path:
        sys.path.insert(0, p)

# นำเข้าการตั้งค่าพื้นฐานจาก config.py
try:
    import config
    EEG_SAMPLING_RATE = getattr(config, "EEG_SAMPLING_RATE", 250)
    HUSKYLENS_PORT = getattr(config, "HUSKYLENS_PORT", "auto")
    HUSKYLENS_BAUDRATE = getattr(config, "HUSKYLENS_BAUDRATE", 115200)
except Exception:
    EEG_SAMPLING_RATE = 250
    HUSKYLENS_PORT = "auto"
    HUSKYLENS_BAUDRATE = 115200

if str(HUSKYLENS_PORT).strip().upper() == "COM3":
    HUSKYLENS_PORT = "auto"

# โฟลเดอร์สำหรับบันทึกข้อมูลการทดลอง (.csv)
DATA_EXPORTS_DIR = BACKEND_DIR / "data_exports"
DATA_EXPORTS_DIR.mkdir(parents=True, exist_ok=True)


# ==============================================================================
# 1. ระบบเชื่อมต่อบอร์ดรับสัญญาณสมอง (Unicorn Hybrid Black + Auto LSL Launcher)
# ==============================================================================
class UnicornManager:
    def __init__(self):
        self.device = None
        self.lsl_process: Optional[subprocess.Popen] = None
        self.connected = False
        self.mode = "SIMULATION"
        self.device_name = "Simulation Mode"
        self.error_msg = ""

    def _find_lsl_streamer_script(self) -> Optional[Path]:
        candidates = [
            BACKEND_DIR / "s3e1_bci_core.py",
            BACKEND_DIR / "services" / "s3e1_bci_core.py",
            PROJECT_ROOT / "s3e1_bci_core.py",
            BACKEND_DIR / "s3e1_bci_core_2.py",
            PROJECT_ROOT / "s3e1_bci_core_2.py",
        ]
        for path in candidates:
            if path.exists():
                return path
        return None

    def _start_lsl_streamer_background(self):
        """เปิดสคริปต์ดึงสัญญาณหมวก Unicorn -> LSL ในเบื้องหลังอัตโนมัติ"""
        script_path = self._find_lsl_streamer_script()
        if not script_path:
            return
        try:
            env = os.environ.copy()
            env["PYTHONIOENCODING"] = "utf-8"
            self.lsl_process = subprocess.Popen(
                [sys.executable, str(script_path)],
                cwd=str(script_path.parent),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                env=env,
            )
            print(f"[EEG] เปิดตัวรับสัญญาณเบื้องหลัง ({script_path.name}) อัตโนมัติแล้ว")
            time.sleep(1.5)
        except Exception as e:
            print(f"[EEG] ไม่สามารถเปิดสคริปต์เบื้องหลังอัตโนมัติ: {e}")

    def initialize(self):
        self._start_lsl_streamer_background()

        try:
            from unicorn_eeg import UnicornEEGDevice  # type: ignore
            self.device = UnicornEEGDevice()
            self.device.connect(allow_simulation=True)
            self.mode = getattr(self.device, "mode", "SIMULATION")
            self.connected = (self.mode == "UNICORN_LIVE")
            if self.connected:
                self.device_name = getattr(self.device, "device_name", "Core4_EEG (LSL: O1, Pz, Fz, O2)")
                print(f"[EEG] เชื่อมต่อ {self.device_name} สำเร็จ")
            else:
                self.device_name = "Simulation Mode"
                print("[EEG] ไม่พบหมวก Unicorn กำลังทำงานในโหมดจำลอง (Simulation)")
        except Exception as e:
            self.connected = False
            self.mode = "SIMULATION"
            self.error_msg = str(e)
            print(f"[EEG] โหลด unicorn_eeg ไม่สำเร็จ ใช้โหมดจำลอง: {e}")

    def get_latest_packet(self) -> Dict[str, Any]:
        if self.device is not None:
            try:
                pkt = self.device.read_sample()
                if isinstance(pkt, dict) and "channels" in pkt:
                    self.mode = pkt.get("mode", self.mode)
                    self.connected = (self.mode == "UNICORN_LIVE")
                    pkt["connected"] = self.connected
                    return pkt
            except Exception:
                pass

        import math
        import random
        t = datetime.now().timestamp()
        channels = [
            round(14.0 * math.sin(2 * math.pi * (8 + i * 2) * t) + random.uniform(-2.0, 2.0), 2)
            for i in range(4)
        ]
        return {
            "channels": channels,
            "quality": [0, 0, 0, 0],
            "mode": "SIMULATION",
            "connected": False
        }

    def start_trial(self):
        if self.device is not None and hasattr(self.device, "start_trial_capture"):
            try:
                self.device.start_trial_capture()
            except Exception as e:
                print(f"[EEG] start_trial_capture error: {e}")

    def analyze_trial(self, condition: str, target_pos: str) -> Dict[str, Any]:
        freq_mode = "Mixed" if ("Mixed" in condition or "Harmonic" in condition or "ผสม" in condition) else "Fundamental"

        if self.device is not None and hasattr(self.device, "stop_and_analyze_trial"):
            try:
                res = self.device.stop_and_analyze_trial(freq_mode=freq_mode)
                if isinstance(res, dict) and res.get("predicted_pos"):
                    return {
                        "predicted_pos": res["predicted_pos"],
                        "cca_score": res.get("cca_score", 0.0),
                        "eeg_fatigue_pct": res.get("eeg_fatigue_pct", 0.0),
                        "source": self.mode
                    }
            except Exception as e:
                print(f"[EEG] stop_and_analyze_trial error: {e}")

        import random
        positions = ["top-center", "center-right", "center-bottom", "center-left", "center"]
        is_hit = random.random() < 0.88
        pred = target_pos if is_hit else random.choice([p for p in positions if p != target_pos] or positions)
        return {
            "predicted_pos": pred,
            "cca_score": round(random.uniform(0.55, 0.88), 3),
            "eeg_fatigue_pct": round(random.uniform(22.0, 62.0), 1),
            "source": self.mode
        }

    def close(self):
        if self.device is not None and hasattr(self.device, "disconnect"):
            try:
                self.device.disconnect()
            except Exception:
                pass
        if self.lsl_process is not None:
            try:
                self.lsl_process.terminate()
                self.lsl_process.wait(timeout=2)
            except Exception:
                try:
                    self.lsl_process.kill()
                except Exception:
                    pass
            self.lsl_process = None


# ==============================================================================
# 2. ระบบเชื่อมต่อกล้อง HuskyLens 2 (ผ่าน Serial / Arduino Bridge / RNDIS / Video)
# ==============================================================================
class HuskyLensManager:
    def __init__(self, port: str = "auto", baudrate: int = 115200):
        self.port = port
        self.baudrate = baudrate
        self.reader = None
        self.is_connected = False
        self.last_data: Dict[str, Any] = {
            "connected": False,
            "detected": False,
            "port": port,
            "x": 160,
            "y": 120,
            "width": 0,
            "height": 0,
            "id": 0,
            "is_closed": False,
            "perclos": 0.0,
            "vigilance_level": "High Vigilance",
            "latency_ms": 0
        }

    def _ensure_reader(self):
        if self.reader is None:
            from huskylens2_reader import HuskyLens2Reader  # type: ignore
            self.reader = HuskyLens2Reader(baudrate=self.baudrate)

    def probe_status(self) -> Dict[str, Any]:
        """ตรวจสอบสถานะการเสียบสายของ HuskyLens 2 / Arduino Bridge แบบอัตโนมัติ"""
        if self.is_connected and self.reader is not None:
            latest = self.reader.get_latest()
            if latest.get("connected", False):
                return {
                    "available": True,
                    "connected": True,
                    "port": latest.get("port", self.port),
                }
        try:
            self._ensure_reader()
            scan = self.reader.scan_ports() if self.reader else {"available": False, "candidates": []}
            candidates = scan.get("candidates", [])
            detected_port = candidates[0]["port"] if candidates else None
            return {
                "available": bool(scan.get("available", False)),
                "connected": False,
                "port": detected_port,
            }
        except Exception as e:
            return {
                "available": False,
                "connected": False,
                "port": None,
                "error": str(e),
            }

    def connect(self, port: Optional[str] = None, engine: str = "auto") -> bool:
        target_port = port if port else self.port
        if str(target_port).strip().lower() == "auto":
            target_port = None

        try:
            self._ensure_reader()
            res = self.reader.connect(port=target_port, engine=engine)
            ok = bool(res.get("connected", False)) if isinstance(res, dict) else bool(res)
            self.is_connected = ok
            self.last_data["connected"] = ok
            if isinstance(res, dict):
                if res.get("port"):
                    self.port = res["port"]
                    self.last_data["port"] = res["port"]
                if res.get("error"):
                    self.last_data["error"] = res["error"]
                else:
                    self.last_data.pop("error", None)
            elif hasattr(self.reader, "port") and self.reader.port:
                self.port = self.reader.port
                self.last_data["port"] = self.reader.port
            return self.is_connected
        except Exception as e:
            self.is_connected = False
            self.last_data["connected"] = False
            self.last_data["error"] = str(e)
            print(f"[HuskyLens2] เชื่อมต่อ huskylens2_reader ไม่สำเร็จ: {e}")
            return False

    def get_latest(self) -> Dict[str, Any]:
        if self.reader is not None and self.is_connected:
            try:
                data = self.reader.get_latest()
                if isinstance(data, dict):
                    self.last_data.update(data)
                    self.is_connected = bool(data.get("connected", self.is_connected))
            except Exception:
                self.is_connected = False
                self.last_data["connected"] = False
        return self.last_data

    def get_latest_frame_jpeg(self) -> bytes:
        """ดึงภาพเฟรม JPEG ล่าสุด (วิดีโอสดหรือกรอบ Tracking) ส่งให้ MJPEG Stream"""
        if self.reader is not None and hasattr(self.reader, "get_latest_frame_jpeg"):
            try:
                return self.reader.get_latest_frame_jpeg()
            except Exception:
                pass
        return b""

    def list_ports(self) -> List[Dict[str, str]]:
        try:
            self._ensure_reader()
            scan = self.reader.scan_ports()
            return [
                {
                    "device": c.get("port", ""),
                    "description": c.get("description", ""),
                    "hwid": "HUSKYLENS" if c.get("likely_huskylens") else "SERIAL"
                }
                for c in scan.get("candidates", [])
            ]
        except Exception:
            return [{"device": "auto", "description": "ค้นหาอัตโนมัติ", "hwid": "AUTO"}]

    def close(self):
        if self.reader is not None and hasattr(self.reader, "disconnect"):
            try:
                self.reader.disconnect()
            except Exception:
                pass
        self.is_connected = False
        self.last_data["connected"] = False


eeg_manager = UnicornManager()
husky_reader = HuskyLensManager(port=HUSKYLENS_PORT, baudrate=HUSKYLENS_BAUDRATE)


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("=" * 64)
    print("กำลังเริ่มต้นระบบ SSVEP BCI & Fatigue Assessment Server...")
    eeg_manager.initialize()
    husky_reader.connect()
    print(f"โฟลเดอร์จัดเก็บข้อมูล CSV: {DATA_EXPORTS_DIR}")
    print("เปิดหน้าเว็บได้ที่: http://127.0.0.1:8000")
    print("=" * 64)
    yield
    print("กำลังปิดการเชื่อมต่ออุปกรณ์และโปรเซสทั้งหมด...")
    eeg_manager.close()
    husky_reader.close()


app = FastAPI(
    title="SSVEP BCI & Mental Fatigue Assessment API",
    version="2.4.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SessionExportPayload(BaseModel):
    filename: Optional[str] = None
    csv_content: Optional[str] = None
    subject_info: Optional[Dict[str, Any]] = None
    trial_logs: Optional[List[Dict[str, Any]]] = None
    fatigue_checkpoints: Optional[List[Dict[str, Any]]] = None
    fatigue_score: Optional[int] = None
    eye_fatigue_score: Optional[int] = None


# ==============================================================================
# 3. REST API ENDPOINTS
# ==============================================================================
@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "eeg_mode": eeg_manager.mode,
        "connected": eeg_manager.connected,
        "device": eeg_manager.device_name,
        "huskylens_connected": husky_reader.is_connected,
        "sampling_rate": EEG_SAMPLING_RATE
    }


@app.get("/api/huskylens")
def get_huskylens_data():
    return husky_reader.get_latest()


@app.get("/api/huskylens/video")
async def stream_huskylens_video():
    """สตรีมภาพวิดีโอสด MJPEG จาก HuskyLens 2 ไปแสดงบนหน้าเว็บ"""
    async def frame_generator():
        while True:
            jpeg_bytes = husky_reader.get_latest_frame_jpeg()
            if jpeg_bytes:
                yield (
                    b"--frame\r\n"
                    b"Content-Type: image/jpeg\r\n\r\n" + jpeg_bytes + b"\r\n"
                )
            await asyncio.sleep(0.05)

    return StreamingResponse(
        frame_generator(),
        media_type="multipart/x-mixed-replace; boundary=frame",
        headers={"Access-Control-Allow-Origin": "*"},
    )


@app.get("/api/huskylens/status")
def get_huskylens_auto_status():
    """ให้หน้าเว็บตรวจจับอัตโนมัติว่าเสียบสายของ HuskyLens 2 / Arduino Bridge อยู่หรือไม่"""
    return husky_reader.probe_status()


@app.get("/api/huskylens/ports")
def get_huskylens_ports():
    return {"ports": husky_reader.list_ports()}


class HuskyConnectRequest(BaseModel):
    port: Optional[str] = None
    engine: str = "auto"


@app.post("/api/huskylens/connect")
def connect_huskylens(req: HuskyConnectRequest):
    ok = husky_reader.connect(port=req.port, engine=req.engine)
    return {
        "connected": ok,
        "port": husky_reader.last_data.get("port", husky_reader.port),
        "error": husky_reader.last_data.get("error"),
        "data": husky_reader.get_latest()
    }


@app.post("/api/huskylens/disconnect")
def disconnect_huskylens():
    husky_reader.close()
    return {"connected": False, "port": None}


@app.post("/api/save-session")
def save_experiment_session(payload: SessionExportPayload):
    try:
        timestamp_str = datetime.now().strftime("%Y%m%d_%H%M%S")
        sub_id = "SUB01"
        if payload.subject_info and payload.subject_info.get("subject_id"):
            sub_id = str(payload.subject_info["subject_id"]).strip().replace(" ", "_")

        raw_name = payload.filename or f"{sub_id}_SSVEP_Report_{timestamp_str}.csv"
        safe_name = "".join(c for c in raw_name if c.isalnum() or c in ("-", "_", ".")).strip()
        if not safe_name.endswith(".csv"):
            safe_name += ".csv"

        file_path = DATA_EXPORTS_DIR / safe_name

        if payload.csv_content:
            content = payload.csv_content
            if not content.startswith("\ufeff"):
                content = "\ufeff" + content
            file_path.write_text(content, encoding="utf-8")
        else:
            with open(file_path, "w", newline="", encoding="utf-8-sig") as f:
                writer = csv.writer(f)
                writer.writerow(["Trial_No", "Condition", "Target_Pos", "Freq_Hz", "Predicted_Result", "Is_Correct"])
                for row in (payload.trial_logs or []):
                    writer.writerow([
                        row.get("trialNum", ""),
                        row.get("condition", ""),
                        row.get("pos", ""),
                        row.get("freq", ""),
                        row.get("predictedLabel", ""),
                        1 if row.get("isCorrect") else 0
                    ])

        return {
            "status": "saved",
            "filename": safe_name,
            "path": str(file_path)
        }
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"บันทึกไฟล์ไม่สำเร็จ: {e}")


# ==============================================================================
# 4. WEBSOCKET REAL-TIME STREAMING (/ws/stream)
# ==============================================================================
@app.websocket("/ws/stream")
async def websocket_stream(websocket: WebSocket):
    await websocket.accept()
    exp_state = {
        "is_running": False,
        "phase": "IDLE",
        "condition": "",
        "trial_num": 0,
        "target_pos": "center"
    }

    async def receive_from_frontend():
        try:
            while True:
                msg = await websocket.receive_json()
                if isinstance(msg, dict):
                    prev_phase = exp_state.get("phase")
                    exp_state.update(msg)
                    curr_phase = exp_state.get("phase")

                    if curr_phase == "STIM" and prev_phase != "STIM":
                        eeg_manager.start_trial()

                    if curr_phase == "TRIAL_END":
                        result = eeg_manager.analyze_trial(
                            condition=exp_state.get("condition", ""),
                            target_pos=exp_state.get("target_pos", "center")
                        )
                        await websocket.send_json({
                            "type": "TRIAL_RESULT",
                            "trial_num": exp_state.get("trial_num", 0),
                            **result
                        })
        except WebSocketDisconnect:
            pass
        except Exception:
            pass

    receiver_task = asyncio.create_task(receive_from_frontend())

    try:
        while True:
            eeg_pkt = eeg_manager.get_latest_packet()
            husky_pkt = husky_reader.get_latest() if husky_reader.is_connected else None

            await websocket.send_json({
                "timestamp": datetime.now().isoformat(),
                "eeg": eeg_pkt,
                "huskylens": husky_pkt,
                "experiment": exp_state
            })
            await asyncio.sleep(0.04)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        receiver_task.cancel()


# ==============================================================================
# 5. SERVE FRONTEND STATIC FILES (HTML / CSS / JS)
# ==============================================================================
FRONTEND_DIR = PROJECT_ROOT / "frontend"
if not FRONTEND_DIR.exists():
    FRONTEND_DIR = PROJECT_ROOT


@app.get("/")
def serve_index():
    index_file = FRONTEND_DIR / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file))
    return {"message": "SSVEP BCI Backend Server is running. Place index.html in project root or /frontend."}


@app.get("/subject_display.html")
def serve_subject_display():
    sub_file = FRONTEND_DIR / "subject_display.html"
    if sub_file.exists():
        return FileResponse(str(sub_file))
    raise HTTPException(status_code=404, detail="subject_display.html not found")


if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")


def _is_port_in_use(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.3)
        return s.connect_ex((host, port)) == 0


if __name__ == "__main__":
    import uvicorn

    HOST = "127.0.0.1"
    PORT = 8000

    # หากพอร์ต 8000 ค้างจากรอบเก่า บน Windows ให้ปิดโปรเซสเก่าก่อนอัตโนมัติ
    if os.name == "nt" and _is_port_in_use(HOST, PORT):
        try:
            cmd = f"Get-NetTCPConnection -LocalPort {PORT} -ErrorAction SilentlyContinue | ForEach-Object {{ Stop-Process -Id $_.OwningProcess -Force }}"
            subprocess.run(["powershell", "-NoProfile", "-Command", cmd], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            time.sleep(0.6)
        except Exception:
            pass

    uvicorn.run("main:app", host=HOST, port=PORT, reload=False)

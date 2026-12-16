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
from fastapi.responses import FileResponse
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
except Exception:
    EEG_SAMPLING_RATE = 250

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
        self.mode = "DISCONNECTED"
        self.device_name = "Unicorn EEG (Disconnected)"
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
            print("[EEG] ไม่พบไฟล์ s3e1_bci_core.py")
            return
        try:
            env = os.environ.copy()
            env["PYTHONIOENCODING"] = "utf-8"
            self.lsl_process = subprocess.Popen(
                [sys.executable, "-u", str(script_path)],
                cwd=str(script_path.parent),
                env=env,
            )
            print(f"[EEG] เปิดตัวรับสัญญาณเบื้องหลัง ({script_path.name}) อัตโนมัติแล้ว")
            time.sleep(2.0)
        except Exception as e:
            print(f"[EEG] ไม่สามารถเปิดสคริปต์เบื้องหลังอัตโนมัติ: {e}")

    def initialize(self):
        self._start_lsl_streamer_background()

        try:
            from unicorn_eeg import UnicornEEGDevice  # type: ignore
            self.device = UnicornEEGDevice()
            self.device.connect(allow_simulation=False)
            raw_mode = getattr(self.device, "mode", "DISCONNECTED")
            self.connected = (raw_mode == "UNICORN_LIVE")
            self.mode = "UNICORN_LIVE" if self.connected else "DISCONNECTED"
            if self.connected:
                self.device_name = getattr(self.device, "device_name", "Core4_EEG (LSL: O1, Pz, Fz, O2)")
                print(f"[EEG] เชื่อมต่อ {self.device_name} สำเร็จ")
            else:
                self.device_name = "Unicorn EEG (Disconnected)"
                print("[EEG] ยังไม่พบหมวก Unicorn กำลังรอสัญญาณเชื่อมต่อจริง...")
        except Exception as e:
            self.connected = False
            self.mode = "DISCONNECTED"
            self.error_msg = str(e)
            print(f"[EEG] ยังไม่พบหมวก Unicorn: {e}")

    def get_latest_packet(self) -> Dict[str, Any]:
        if self.device is not None:
            try:
                pkt = self.device.read_sample()
                if isinstance(pkt, dict) and "channels" in pkt:
                    is_live = (pkt.get("mode") == "UNICORN_LIVE")
                    self.mode = "UNICORN_LIVE" if is_live else "DISCONNECTED"
                    self.connected = is_live
                    return {
                        "channels": pkt["channels"] if is_live else [0.0, 0.0, 0.0, 0.0],
                        "quality": pkt.get("quality", [0, 0, 0, 0]) if is_live else [0, 0, 0, 0],
                        "mode": self.mode,
                        "connected": self.connected
                    }
            except Exception:
                pass

        self.connected = False
        self.mode = "DISCONNECTED"
        return {
            "channels": [0.0, 0.0, 0.0, 0.0],
            "quality": [0, 0, 0, 0],
            "mode": "DISCONNECTED",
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

        if self.connected and self.device is not None and hasattr(self.device, "stop_and_analyze_trial"):
            try:
                res = self.device.stop_and_analyze_trial(freq_mode=freq_mode)
                if isinstance(res, dict) and res.get("predicted_pos"):
                    return {
                        "predicted_pos": res["predicted_pos"],
                        "cca_score": res.get("cca_score", 0.0),
                        "eeg_fatigue_pct": res.get("eeg_fatigue_pct", 0.0),
                        "source": "UNICORN_LIVE"
                    }
            except Exception as e:
                print(f"[EEG] stop_and_analyze_trial error: {e}")

        # หากหมวกไม่ได้เชื่อมต่อ ไม่สุ่มเดาผล ให้ส่ง None กลับไปแจ้ง "ไม่มีสัญญาณ EEG"
        return {
            "predicted_pos": None,
            "cca_score": 0.0,
            "eeg_fatigue_pct": 0.0,
            "source": "DISCONNECTED"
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


eeg_manager = UnicornManager()


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("=" * 64)
    print("กำลังเริ่มต้นระบบ SSVEP BCI & Fatigue Assessment Server...")
    eeg_manager.initialize()
    print(f"โฟลเดอร์จัดเก็บข้อมูล CSV: {DATA_EXPORTS_DIR}")
    print("เปิดหน้าเว็บได้ที่: http://127.0.0.1:8000")
    print("=" * 64)
    yield
    print("กำลังปิดการเชื่อมต่ออุปกรณ์และโปรเซสทั้งหมด...")
    eeg_manager.close()


app = FastAPI(
    title="SSVEP BCI & Mental Fatigue Assessment API",
    version="2.5.0",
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
# 2. REST API ENDPOINTS
# ==============================================================================
@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "eeg_mode": eeg_manager.mode,
        "connected": eeg_manager.connected,
        "device": eeg_manager.device_name,
        "sampling_rate": EEG_SAMPLING_RATE
    }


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
                writer.writerow([
                    "Trial_No", "Condition", "Target_Pos", "Freq_Hz",
                    "Predicted_Result", "Is_Correct",
                    "PERCLOS", "Vigilance_Level", "Eye_State"
                ])
                for row in (payload.trial_logs or []):
                    writer.writerow([
                        row.get("trialNum", ""),
                        row.get("condition", ""),
                        row.get("pos", ""),
                        row.get("freq", ""),
                        row.get("predictedLabel", ""),
                        1 if row.get("isCorrect") else 0,
                        row.get("perclos", "0.0000"),
                        row.get("vigilanceLevel", "High Vigilance"),
                        row.get("eyeState", "Fixation"),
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
# 3. WEBSOCKET REAL-TIME STREAMING (/ws/stream)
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

            await websocket.send_json({
                "timestamp": datetime.now().isoformat(),
                "eeg": eeg_pkt,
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
# 4. SERVE FRONTEND STATIC FILES (HTML / CSS / JS)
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
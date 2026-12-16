import random
from devices.huskylens2_reader import HuskyLens2Reader


class EyeTrackerDevice:
    def __init__(self, port: str = "COM3", baudrate: int = 115200):
        self.mode = "WEBCAM_SIM"
        self.husky = HuskyLens2Reader(port=port, baudrate=baudrate)

    def connect_huskylens(self, port: str = None, baudrate: int = None) -> bool:
        ok = self.husky.connect(port=port, baudrate=baudrate)
        self.mode = "HUSKYLENS_LIVE" if ok else "WEBCAM_SIM"
        return ok

    def read_gaze(self, target_pos: str = "center"):
        """คืนค่าพิกัดสายตา (x, y ในช่วง 0-100%) และค่า PERCLOS ล่าสุด"""
        if self.husky.is_connected:
            data = self.husky.get_latest()
            gaze_x = round((data.get("x", 160) / 320.0) * 100.0, 1)
            gaze_y = round((data.get("y", 120) / 240.0) * 100.0, 1)
            return {
                "x": gaze_x,
                "y": gaze_y,
                "on_target": bool(data.get("detected", False)),
                "perclos_pct": data.get("perclos_pct", 0.0),
                "is_closed": bool(data.get("is_closed", False)),
                "source": "huskylens",
            }

        pos_map = {
            "top-center": (50.0, 15.0),
            "center-bottom": (50.0, 85.0),
            "center-left": (15.0, 50.0),
            "center-right": (85.0, 50.0),
            "center": (50.0, 50.0),
        }
        base_x, base_y = pos_map.get(target_pos, (50.0, 50.0))
        gaze_x = round(base_x + random.uniform(-2.5, 2.5), 1)
        gaze_y = round(base_y + random.uniform(-2.5, 2.5), 1)
        on_target = abs(gaze_x - base_x) < 8.0 and abs(gaze_y - base_y) < 8.0

        return {
            "x": gaze_x,
            "y": gaze_y,
            "on_target": on_target,
            "perclos_pct": 0.0,
            "is_closed": False,
            "source": "simulation",
        }
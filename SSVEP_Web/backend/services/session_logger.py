import os
import csv
from datetime import datetime
from typing import Dict, Any, List


class SessionLogger:
    def __init__(self, export_dir: str = "data_exports"):
        self.export_dir = export_dir
        os.makedirs(self.export_dir, exist_ok=True)

    def save_session_csv(self, payload: Dict[str, Any]) -> str:
        subject_info = payload.get("subject_info", {})
        sub_id = str(subject_info.get("subject_id", "SUB-01")).strip() or "SUB-01"
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = payload.get("filename") or f"{sub_id}_SSVEP_Report_{timestamp}.csv"
        filename = os.path.basename(filename)
        filepath = os.path.join(self.export_dir, filename)

        csv_content = payload.get("csv_content")
        if csv_content and isinstance(csv_content, str):
            with open(filepath, "w", encoding="utf-8-sig", newline="") as f:
                f.write(csv_content)
            return filepath

        trial_logs: List[Dict[str, Any]] = payload.get("trial_logs", [])
        checkpoints: List[Dict[str, Any]] = payload.get("fatigue_checkpoints", [])
        mental_score = payload.get("fatigue_score", 3)
        eye_score = payload.get("eye_fatigue_score", 3)

        with open(filepath, "w", encoding="utf-8-sig", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["Subject_ID", "Age", "Gender", "Final_Mental_Fatigue_1to5", "Final_Eye_Fatigue_1to5"])
            writer.writerow([
                sub_id,
                subject_info.get("age", "-"),
                subject_info.get("gender", "-"),
                mental_score,
                eye_score,
            ])
            writer.writerow([])

            writer.writerow(["=== EVERY-5-TRIALS FATIGUE CHECKPOINTS ==="])
            writer.writerow(["Condition", "Trial_No", "Mental_Fatigue_1to5", "Eye_Fatigue_1to5", "Will_Continue", "EEG_Fatigue_Pct", "EEG_Fatigue_Level", "PERCLOS_0to1", "Vigilance_Level", "Camera_Detection_Pct"])
            for cp in checkpoints:
                p_val = cp.get("perclos", 0.0)
                vig = cp.get("vigilanceLevel") or cp.get("vigilance_level") or ("Low Vigilance" if float(p_val or 0) >= 0.5 else "High Vigilance")
                writer.writerow([
                    cp.get("condition", "-"),
                    cp.get("trialNum", cp.get("trial_num", 0)),
                    cp.get("mentalFatigue", cp.get("mental_fatigue", 3)),
                    cp.get("eyeFatigue", cp.get("eye_fatigue", 3)),
                    "Yes" if cp.get("willContinue", True) else "No",
                    cp.get("eegFatiguePct", cp.get("eeg_fatigue_pct", 0)),
                    cp.get("eegFatigueLevel", cp.get("eeg_fatigue_level", "-")),
                    f"{float(p_val or 0):.4f}",
                    vig,
                    f"{float(cp.get('cameraDetectionPct', cp.get('camera_detection_pct', 0))):.1f}",
                ])
            writer.writerow([])

            writer.writerow(["=== TRIAL-BY-TRIAL LOG ==="])
            writer.writerow(["Condition", "Trial_No", "Target_Position", "Target_Frequency", "Predicted_Result", "Correct", "Duration_Sec", "PERCLOS", "Vigilance_Level", "Eye_State"])
            for t in trial_logs:
                writer.writerow([
                    t.get("condition", "-"),
                    t.get("trialNum", 0),
                    t.get("pos", "-"),
                    t.get("freq", "-"),
                    t.get("predictedLabel", "-"),
                    1 if t.get("isCorrect") else 0,
                    t.get("duration", 6),
                    t.get("perclos", "0.0000"),
                    t.get("vigilanceLevel", "High Vigilance"),
                    t.get("eyeState", "Fixation"),
                ])

        return filepath

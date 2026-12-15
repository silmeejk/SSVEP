import os
import csv
from datetime import datetime
from typing import List, Dict, Any

EXPORT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data_exports")
os.makedirs(EXPORT_DIR, exist_ok=True)


def save_session_csv(
    subject_info: dict,
    trial_logs: list,
    fatigue_score: int = 3,
    eye_fatigue_score: int = 3,
    fatigue_checkpoints: List[Dict[str, Any]] = None
) -> str:
    subject_id = subject_info.get("subject_id", "SUB-01").strip() or "SUB-01"
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"{subject_id}_session_{timestamp}.csv"
    filepath = os.path.join(EXPORT_DIR, filename)

    with open(filepath, mode="w", newline="", encoding="utf-8-sig") as f:
        writer = csv.writer(f)
        writer.writerow(["Subject ID", subject_id])
        writer.writerow(["Age", subject_info.get("age", "-")])
        writer.writerow(["Gender", subject_info.get("gender", "-")])
        writer.writerow(["Mental Fatigue Score (1-5)", fatigue_score])
        writer.writerow(["Eye Fatigue Score (1-5)", eye_fatigue_score])
        writer.writerow(["Saved At", datetime.now().strftime("%d/%m/%Y %H:%M:%S")])
        writer.writerow([])

        if fatigue_checkpoints:
            writer.writerow(["Condition", "Trial No", "Mental Fatigue (1-5)", "Eye Fatigue (1-5)", "EEG Fatigue (%)", "Level"])
            for cp in fatigue_checkpoints:
                writer.writerow([
                    cp.get("condition", "-"),
                    cp.get("trialNum", "-"),
                    cp.get("mentalFatigue", "-"),
                    cp.get("eyeFatigue", "-"),
                    cp.get("eegFatiguePct", "-"),
                    cp.get("eegFatigueLevel", "-")
                ])
            writer.writerow([])

        writer.writerow(["Trial ID", "Condition", "Target Position", "Target Frequency", "Predicted", "Is Correct", "Duration (s)"])
        for idx, item in enumerate(trial_logs, start=1):
            writer.writerow([
                idx,
                item.get("condition", "-"),
                item.get("pos", "-"),
                item.get("freq", "-"),
                item.get("predictedLabel", "-"),
                item.get("isCorrect", "-"),
                item.get("duration", 6)
            ])

    return filepath
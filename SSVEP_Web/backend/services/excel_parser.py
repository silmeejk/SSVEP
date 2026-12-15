import pandas as pd

def parse_model_results(file_path: str) -> dict:
    """อ่านไฟล์ Excel/CSV ผลรันโมเดล (STFT, PSD, CWT, DWT x SVM, RF, ANN, KNN, DT, XGB, NB)"""
    if file_path.lower().endswith(".csv"):
        df = pd.read_csv(file_path)
    else:
        df = pd.read_excel(file_path)

    # ปรับชื่อคอลัมน์ให้ยืดหยุ่น
    col_map = {}
    for col in df.columns:
        c = str(col).strip().lower()
        if "method" in c or "feature" in c:
            col_map[col] = "Method"
        elif "model" in c or "clf" in c or "classifier" in c:
            col_map[col] = "Model"
        elif "correct" in c:
            col_map[col] = "Correct"
        elif "total" in c:
            col_map[col] = "Total"
        elif "acc" in c:
            col_map[col] = "Accuracy"
        elif "fatigue" in c or "pred" in c or "result" in c:
            col_map[col] = "Fatigue_Prediction"
        elif "conf" in c:
            col_map[col] = "Confidence"

    df = df.rename(columns=col_map)

    if "Correct" not in df.columns:
        df["Correct"] = 0
    if "Total" not in df.columns:
        df["Total"] = 30
    if "Accuracy" not in df.columns:
        df["Accuracy"] = (df["Correct"] / df["Total"].replace(0, 1)) * 100
    if "Fatigue_Prediction" not in df.columns:
        df["Fatigue_Prediction"] = "Fatigued"
    if "Confidence" not in df.columns:
        df["Confidence"] = df["Accuracy"]

    df_sorted = df.sort_values(by=["Correct", "Accuracy"], ascending=False).fillna("-")
    records = []
    for _, row in df_sorted.iterrows():
        records.append({
            "method": str(row.get("Method", "-")),
            "model": str(row.get("Model", "-")),
            "correct": int(row["Correct"]),
            "total": int(row["Total"]),
            "accuracy": round(float(row["Accuracy"]), 2),
            "fatigue_prediction": str(row["Fatigue_Prediction"]),
            "confidence": round(float(row["Confidence"]), 1)
        })

    best = records[0] if records else None
    return {
        "best_model": best,
        "ranking_table": records
    }
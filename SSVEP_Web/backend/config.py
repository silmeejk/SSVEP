# ศูนย์รวมค่าตั้งต้นทั้งหมดของระบบ SSVEP-BCI & Fatigue
EEG_SAMPLING_RATE = 250
EEG_CHANNELS = ["O1", "Pz", "Fz", "O2"]

# พอร์ตเชื่อมต่ออุปกรณ์
HUSKYLENS_PORT = "auto"
HUSKYLENS_BAUDRATE = 115200

# ตั้งค่าตัวกระตุ้น (ตรงตามไฟล์ Stimuli เดิม)
SINGLE_FREQS = [6, 7, 8, 13, 15]
MIXED_FREQS = [(6, 18), (7, 14), (8, 16), (13, 26), (15, 7.5)]

# รายชื่อเมธอดและโมเดลสำหรับอ่านจากไฟล์ Excel
FEATURE_METHODS = ["STFT", "PSD", "CWT", "DWT"]
ML_MODELS = ["SVM", "RF", "ANN", "KNN", "DT", "XGB", "NB"]
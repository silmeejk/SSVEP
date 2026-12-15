const PATTERNS = ["Checkerboard", "Dot 80", "Dot 160"];
const FREQ_MODES = [
    { id: "single", label: "ความถี่เดี่ยว", short: "Fundamental" },
    { id: "harmonic", label: "ผสมฮาร์มอนิกส์", short: "Mixed" }
];

const TARGET_POS_THAI = {
    "top-center": "บน",
    "center-bottom": "ล่าง",
    "center-left": "ซ้าย",
    "center-right": "ขวา",
    "center": "กลาง"
};

const state = {
    subject: { id: "", age: "", gender: "", receiveFeedback: true },
    config: { pattern: "Checkerboard", freqMode: "single", totalTrials: 60 },
    completedConditions: {},
    conditionResults: {},
    trialLogs: [],
    currentBlockLogs: [],
    fatigueCheckpointLogs: [],
    activeQueue: [],
    activeTrialIndex: 0,
    halfwayAsked: false,
    midwayMentalFatigue: null,
    finalMentalFatigue: 3,
    finalEyeFatigue: 3,
    latestBlockResult: null,
    stage3Rows: [],
    hasExportedCSV: false,
    exportDirHandle: null,
    isRunning: false,
    animFrameId: null
};

const AUTO_SAVE_KEY = "ssvep_bci_autosave_v1";

function autoSaveSession(silent = true) {
    try {
        const snapshot = {
            savedAt: new Date().toISOString(),
            completed: true,
            subject: state.subject,
            config: state.config,
            completedConditions: state.completedConditions,
            conditionResults: state.conditionResults,
            trialLogs: state.trialLogs,
            fatigueCheckpointLogs: state.fatigueCheckpointLogs,
            midwayMentalFatigue: state.midwayMentalFatigue,
            finalMentalFatigue: state.finalMentalFatigue,
            finalEyeFatigue: state.finalEyeFatigue,
            latestBlockResult: state.latestBlockResult,
            stage3Rows: state.stage3Rows
        };
        localStorage.setItem(AUTO_SAVE_KEY, JSON.stringify(snapshot));
        if (!silent) {
            showToast("บันทึกข้อมูลผลการทดลองเรียบร้อยแล้ว");
        }
    } catch (err) {
        console.warn("Storage error:", err);
    }
}

function clearAutoSavedSession() {
    try {
        localStorage.removeItem(AUTO_SAVE_KEY);
    } catch (err) { }
}
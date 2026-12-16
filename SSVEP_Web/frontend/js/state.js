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
    finalMentalFatigue: null,
    finalEyeFatigue: null,
    latestBlockResult: null,
    stage3Rows: [],
    hasExportedCSV: false,
    exportDirHandle: null,
    isRunning: false,
    animFrameId: null
};

const AUTO_SAVE_KEY = "ssvep_bci_autosave_v1";

function resetSessionState() {
    state.subject = { id: "", age: "", gender: "", receiveFeedback: true };
    state.config = { pattern: "Checkerboard", freqMode: "single", totalTrials: 60 };
    state.completedConditions = {};
    state.conditionResults = {};
    state.trialLogs = [];
    state.currentBlockLogs = [];
    state.fatigueCheckpointLogs = [];
    state.activeQueue = [];
    state.activeTrialIndex = 0;
    state.halfwayAsked = false;
    state.midwayMentalFatigue = null;
    state.finalMentalFatigue = null;
    state.finalEyeFatigue = null;
    state.latestBlockResult = null;
    state.stage3Rows = [];
    state.hasExportedCSV = false;
    state.isRunning = false;
    clearAutoSavedSession();
}

function autoSaveSession(silent = true) {
    // บันทึกเฉพาะเมื่อมีการลงทะเบียนอาสาสมัครหรือมีรอบการทดลองจริงแล้วเท่านั้น
    if (!state.subject?.id && (!state.trialLogs || state.trialLogs.length === 0)) {
        return;
    }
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
        if (!silent && typeof showToast === "function") {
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
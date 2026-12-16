/**
 * api-socket.js
 * เชื่อมต่อ WebSocket (/ws/stream) และ REST API กับ Backend
 * รองรับการสตรีม EEG 250Hz จาก Unicorn Core 4 จริง พร้อม Watchdog ตรวจจับหมวกหลุด
 * และการบันทึกค่า PERCLOS / Vigilance / Eye_State ลง CSV
 */

let ws = null;
let reconnectTimer = null;
let lastEEGReceivedAt = 0;
let eegWatchdogTimer = null;

window.latestRealEEGResult = {
    trialNum: null,
    predictedPos: null,
    ccaScore: 0,
    eegFatiguePct: 0,
    eegFatigueHistory: []
};

function getBackendBaseUrl() {
    if (window.location.origin.includes(":8000")) {
        return window.location.origin;
    }
    return "http://127.0.0.1:8000";
}

function getWebSocketUrl() {
    if (window.location.origin.includes(":8000")) {
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        return `${protocol}//${window.location.host}/ws/stream`;
    }
    return "ws://127.0.0.1:8000/ws/stream";
}

function updateSignalQualityUI(quality, mode = "DISCONNECTED") {
    const badge = document.getElementById("eeg-quality-badge");
    const headerBadge = document.getElementById("unicorn-conn-badge");
    const headerDot = document.getElementById("unicorn-conn-dot");
    const headerText = document.getElementById("unicorn-conn-text");

    const validVals = Array.isArray(quality) ? quality.map(q => Number(q) || 0) : [0, 0, 0, 0];
    const avgQ = Math.round(validVals.reduce((a, b) => a + b, 0) / 4);
    const isLive = mode === "UNICORN_LIVE";

    validVals.forEach((q, idx) => {
        const chNum = idx + 1;
        const pctEl = document.getElementById(`ch${chNum}-pct`);
        const barEl = document.getElementById(`ch${chNum}-bar`);
        if (pctEl) {
            pctEl.textContent = !isLive && q === 0 ? "—%" : `${q}%`;
            pctEl.className = q >= 80
                ? "font-bold text-emerald-600"
                : (q >= 50 ? "font-bold text-amber-600" : "font-bold text-rose-600");
        }
        if (barEl) {
            barEl.style.width = `${Math.max(0, Math.min(100, q))}%`;
            barEl.className = q >= 80
                ? "h-full bg-emerald-500 rounded-full transition-all"
                : (q >= 50 ? "h-full bg-amber-500 rounded-full transition-all" : "h-full bg-rose-500 rounded-full transition-all");
        }
    });

    if (badge) {
        if (isLive) {
            badge.textContent = `ความสมบูรณ์: ${avgQ}% (เชื่อมต่อแล้ว)`;
            badge.className = "px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono text-xs font-bold transition-colors";
        } else {
            badge.textContent = `ความสมบูรณ์: ${avgQ}% (ยังไม่เชื่อมต่อ)`;
            badge.className = "px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-mono text-xs font-bold transition-colors";
        }
    }

    if (headerBadge && headerDot && headerText) {
        if (isLive) {
            headerBadge.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700";
            headerDot.className = "w-2 h-2 rounded-full bg-emerald-500 pulse-live";
            headerText.textContent = "Unicorn EEG (Live)";
        } else {
            headerBadge.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700";
            headerDot.className = "w-2 h-2 rounded-full bg-rose-500";
            headerText.textContent = "Unicorn EEG (Disconnected)";
        }
    }
}

function startEEGWatchdog() {
    if (eegWatchdogTimer) clearInterval(eegWatchdogTimer);
    eegWatchdogTimer = setInterval(() => {
        if (lastEEGReceivedAt > 0 && (Date.now() - lastEEGReceivedAt > 2500)) {
            lastEEGReceivedAt = 0;
            const modeLabel = document.getElementById("eeg-stream-mode-label");
            if (modeLabel) modeLabel.textContent = "Disconnected";
            updateSignalQualityUI([0, 0, 0, 0], "DISCONNECTED");
        }
    }, 1000);
}

function connectLiveStreams() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
    }

    const wsUrl = getWebSocketUrl();
    try {
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
            console.log("[WS] เชื่อมต่อ /ws/stream สำเร็จ:", wsUrl);
            if (reconnectTimer) {
                clearTimeout(reconnectTimer);
                reconnectTimer = null;
            }
            startEEGWatchdog();
            const modeLabel = document.getElementById("eeg-stream-mode-label");
            if (modeLabel) modeLabel.textContent = "Waiting for Headset...";
        };

        ws.onmessage = (event) => {
            try {
                const payload = JSON.parse(event.data);

                if (payload.type === "TRIAL_RESULT") {
                    window.latestRealEEGResult.trialNum = payload.trial_num !== undefined ? Number(payload.trial_num) : null;
                    window.latestRealEEGResult.predictedPos = payload.predicted_pos || null;
                    window.latestRealEEGResult.ccaScore = Number(payload.cca_score || 0);
                    if (typeof payload.eeg_fatigue_pct === "number") {
                        window.latestRealEEGResult.eegFatiguePct = payload.eeg_fatigue_pct;
                        window.latestRealEEGResult.eegFatigueHistory.push(payload.eeg_fatigue_pct);
                        if (window.latestRealEEGResult.eegFatigueHistory.length > 50) {
                            window.latestRealEEGResult.eegFatigueHistory.shift();
                        }
                    }
                    return;
                }

                if (payload.eeg && Array.isArray(payload.eeg.channels)) {
                    const channels = payload.eeg.channels;
                    const quality = payload.eeg.quality || [0, 0, 0, 0];
                    const streamMode = payload.eeg.mode || "DISCONNECTED";

                    // ตรวจสอบว่าสัญญาณไม่เป็น 0 ทั้งหมด (ป้องกันกรณีหมวกปิดแล้วบอร์ดส่งค่า 0 ค้าง)
                    const hasActiveSignal = channels.some(v => Math.abs(Number(v) || 0) > 0.0001);

                    if (streamMode === "UNICORN_LIVE" && hasActiveSignal) {
                        lastEEGReceivedAt = Date.now();
                        const modeLabel = document.getElementById("eeg-stream-mode-label");
                        if (modeLabel) modeLabel.textContent = "250 Hz Live";

                        if (typeof MonitorCharts !== "undefined") {
                            MonitorCharts.pushEEG(channels, quality);
                            const eegCanvas = document.getElementById("eeg-canvas");
                            if (eegCanvas && state.currentStage === 2) {
                                MonitorCharts.drawEEG(eegCanvas);
                            }
                        }
                        updateSignalQualityUI(quality, "UNICORN_LIVE");
                    } else {
                        lastEEGReceivedAt = 0;
                        const modeLabel = document.getElementById("eeg-stream-mode-label");
                        if (modeLabel) modeLabel.textContent = "Disconnected";
                        updateSignalQualityUI([0, 0, 0, 0], "DISCONNECTED");
                    }
                }
            } catch (err) {
                console.warn("[WS] อ่านข้อมูลไม่สำเร็จ:", err);
            }
        };

        ws.onclose = () => {
            lastEEGReceivedAt = 0;
            const modeLabel = document.getElementById("eeg-stream-mode-label");
            if (modeLabel) modeLabel.textContent = "Disconnected";
            updateSignalQualityUI([0, 0, 0, 0], "DISCONNECTED");
            if (!reconnectTimer) {
                reconnectTimer = setTimeout(connectLiveStreams, 3000);
            }
        };

        ws.onerror = () => {
            ws.close();
        };
    } catch (e) {
        console.error("[WS] ไม่สามารถสร้าง WebSocket:", e);
    }
}

const connectEEGWebSocket = connectLiveStreams;

function sendExperimentStatus(statusObj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        try {
            ws.send(JSON.stringify({
                timestamp: Date.now(),
                ...statusObj
            }));
        } catch (err) {
            console.warn("[WS] ส่งสถานะการทดลองไม่สำเร็จ:", err);
        }
    }
}

async function exportSessionCSV(silent = false) {
    const subId = (state.subject?.id || document.getElementById("sub-id")?.value || "SUB-01").trim() || "SUB-01";
    const age = state.subject?.age || document.getElementById("sub-age")?.value || "-";
    const gender = state.subject?.gender || document.getElementById("sub-gender")?.value || "-";
    const receiveFb = state.subject?.receiveFeedback !== false ? "Yes" : "No";

    const perclosNow = window.latestPerclosResult || {
        perclos: 0.0,
        vigilanceLevel: "High Vigilance",
        detectionRatePct: 0
    };

    const lines = [
        ["1. PARTICIPANT PROFILE & SESSION METADATA"],
        ["Subject_ID", "Age", "Gender", "Receive_Feedback", "Export_Timestamp", "Latest_PERCLOS_0to1", "Vigilance_Level", "Camera_Detection_Pct"],
        [
            `"${subId}"`,
            age,
            `"${gender}"`,
            `"${receiveFb}"`,
            `"${new Date().toISOString()}"`,
            Number(perclosNow.perclos || 0).toFixed(4),
            `"${perclosNow.vigilanceLevel || (Number(perclosNow.perclos || 0) >= 0.5 ? "Low Vigilance" : "High Vigilance")}"`,
            Number(perclosNow.detectionRatePct || 0).toFixed(1)
        ],
        [],
        ["2. TRIAL-BY-TRIAL LOG (บันทึกผลรายรอบ)"],
        ["Condition", "Trial_No", "Target_Position", "Target_Frequency", "Predicted_Result", "Correct", "Duration_Sec", "PERCLOS", "Vigilance_Level", "Eye_State"]
    ];

    (state.trialLogs || []).forEach(t => {
        lines.push([
            `"${t.condition || "-"}"`,
            t.trialNum || 0,
            `"${t.pos || "-"}"`,
            `"${t.freq || t.targetLabel || "-"}"`,
            `"${t.predictedLabel || "-"}"`,
            t.isCorrect ? 1 : 0,
            t.duration || 6,
            t.perclos ?? "0.0000",
            `"${t.vigilanceLevel || "High Vigilance"}"`,
            `"${t.eyeState || "Fixation"}"`
        ]);
    });

    lines.push([]);
    lines.push(["3. EVERY-5-TRIALS FATIGUE & PERCLOS CHECKPOINTS (บันทึกความล้าและ PERCLOS ทุก 5 รอบ)"]);
    lines.push(["Condition", "Trial_No", "Mental_Fatigue_1to5", "Eye_Fatigue_1to5", "Will_Continue", "EEG_Fatigue_Pct", "EEG_Fatigue_Level", "PERCLOS_0to1", "Vigilance_Level", "Camera_Detection_Pct"]);

    (state.fatigueCheckpointLogs || []).forEach(cp => {
        const pVal = typeof cp.perclos === "number" ? cp.perclos : (Number(cp.perclosPct || 0) / 100);
        const vigLabel = cp.vigilanceLevel || (pVal >= 0.5 ? "Low Vigilance" : "High Vigilance");
        lines.push([
            `"${cp.condition || "-"}"`,
            cp.trialNum || 0,
            cp.mentalFatigue || 3,
            cp.eyeFatigue || 3,
            cp.willContinue !== false ? `"Yes"` : `"No"`,
            cp.eegFatiguePct || 0,
            `"${cp.eegFatigueLevel || "-"}"`,
            pVal.toFixed(4),
            `"${vigLabel}"`,
            Number(cp.cameraDetectionPct || 0).toFixed(1)
        ]);
    });

    lines.push([]);
    lines.push(["4. CONDITION-BY-CONDITION SUMMARY (สรุปผลการทดลองแยกตามเงื่อนไข)"]);
    lines.push(["Condition_No", "Stimulus_Pattern", "Frequency_Mode", "Correct_Trials", "Total_Trials", "Accuracy_Pct", "Status"]);

    (state.stage3Rows || []).forEach(r => {
        lines.push([
            r.index || 0,
            `"${r.pattern || "-"}"`,
            `"${r.freqLabel || "-"}"`,
            r.correct || 0,
            r.trials || 0,
            Number(r.ssvepPct || 0).toFixed(1),
            r.isCompleted ? `"Completed"` : `"Stopped"`
        ]);
    });

    const csvContent = "\uFEFF" + lines.map(row => row.join(",")).join("\n");
    const filename = `${subId}_SSVEP_Report_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;

    try {
        await fetch(`${getBackendBaseUrl()}/api/save-session`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                filename,
                csv_content: csvContent,
                subject_info: { subject_id: subId, age, gender },
                trial_logs: state.trialLogs || [],
                fatigue_checkpoints: state.fatigueCheckpointLogs || [],
                fatigue_score: state.finalMentalFatigue || 3,
                eye_fatigue_score: state.finalEyeFatigue || 3
            })
        });
    } catch (err) {
        console.warn("[API] บันทึก CSV ลงเซิร์ฟเวอร์ไม่สำเร็จ:", err);
    }

    if (!silent) {
        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    state.hasExportedCSV = true;
    if (!silent && typeof showToast === "function") {
        showToast(`บันทึกไฟล์ ${filename} เรียบร้อยแล้ว`);
    }
}
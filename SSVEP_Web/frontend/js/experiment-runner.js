let lastSentStatusKey = "";
let isFatigueModalOpen = false;

function isDarkThemeActive(targetDoc = document) {
    return document.documentElement.classList.contains("dark") ||
        (targetDoc && targetDoc.documentElement && targetDoc.documentElement.classList.contains("dark")) ||
        localStorage.getItem("ssvep_theme") === "dark";
}

function renderProtocolMatrix() {
    const grid = document.getElementById("protocol-matrix-grid");
    if (!grid) return;

    const conditions = [];
    PATTERNS.forEach(p => {
        FREQ_MODES.forEach(f => {
            conditions.push({ pattern: p, freqMode: f.id, freqLabel: f.label });
        });
    });

    let doneCount = 0;
    grid.innerHTML = conditions.map((cond, idx) => {
        const key = `${cond.pattern}|${cond.freqMode}`;
        const isDone = Boolean(state.completedConditions[key]);
        const isSelected = state.config.pattern === cond.pattern && state.config.freqMode === cond.freqMode;
        if (isDone) doneCount++;

        let cls = "py-1.5 rounded-lg text-center font-mono text-xs font-bold border transition-all cursor-pointer ";
        if (isDone) {
            cls += isSelected
                ? "bg-emerald-600 text-white border-emerald-700 ring-2 ring-[#087f8c]/40"
                : "bg-emerald-50 text-emerald-700 border-emerald-300";
        } else if (isSelected) {
            cls += "bg-[#edf7f7] text-[#076875] border-[#087f8c] ring-2 ring-[#087f8c]/25";
        } else {
            cls += "bg-slate-50 text-slate-500 border-slate-200 hover:border-slate-300";
        }

        return `<button type="button" onclick="selectConditionPair('${cond.pattern}', '${cond.freqMode}')"
            title="${cond.pattern} (${cond.freqLabel})" class="${cls}">${isDone ? "✓" : idx + 1}</button>`;
    }).join("");

    document.getElementById("protocol-progress-label").textContent = `${doneCount} / 6 เงื่อนไข`;
    document.getElementById("protocol-overall-bar").style.width = `${(doneCount / 6) * 100}%`;
    updateRestartButtonState();
}

function updateRestartButtonState() {
    const restartBtn = document.getElementById("btn-restart-cond");
    if (!restartBtn) return;

    const key = `${state.config.pattern}|${state.config.freqMode}`;
    const isCurrentDone = Boolean(state.completedConditions[key]);
    const hasProgress = (state.currentBlockLogs && state.currentBlockLogs.length > 0) ||
        Number(document.getElementById("trial-current")?.textContent || 0) > 0;

    restartBtn.disabled = !(isCurrentDone || hasProgress);
}

function resetCurrentCondition() {
    const key = `${state.config.pattern}|${state.config.freqMode}`;
    const freqModeLabel = state.config.freqMode === "harmonic" ? "Mixed" : "Fundamental";
    const fmThai = state.config.freqMode === "harmonic" ? "ผสมฮาร์มอนิกส์" : "ความถี่เดี่ยว";
    const condCode = `${state.config.pattern}_${freqModeLabel}`;

    const isCurrentDone = Boolean(state.completedConditions[key]);
    const hasProgress = (state.currentBlockLogs && state.currentBlockLogs.length > 0) ||
        Number(document.getElementById("trial-current")?.textContent || 0) > 0;

    if (!isCurrentDone && !hasProgress) return;

    pauseExperiment();

    delete state.completedConditions[key];
    delete state.conditionResults[key];
    state.trialLogs = (state.trialLogs || []).filter(log => log.condition !== condCode);

    state.currentBlockLogs = [];
    state.activeQueue = [];
    state.activeTrialIndex = 0;
    state.halfwayAsked = false;
    state.hasExportedCSV = false;

    const curEl = document.getElementById("trial-current");
    const barEl = document.getElementById("trial-progress-bar");
    if (curEl) curEl.textContent = "0";
    if (barEl) barEl.style.width = "0%";

    renderClassificationLogUI();
    renderProtocolMatrix();
    autoSaveSession(true);
    showToast(`ลบบันทึกเดิมของ "${state.config.pattern} (${fmThai})" แล้ว พร้อมเริ่มวัดใหม่`);
}

function selectConditionPair(pattern, freqMode) {
    if (state.isRunning) return;
    selectPattern(pattern);
    setFreqMode(freqMode);
}

function selectPattern(pat) {
    if (state.isRunning) return;
    state.config.pattern = pat;
    PATTERNS.forEach(p => {
        const btn = document.getElementById(`pat-${p}`);
        if (!btn) return;
        const active = p === pat;
        btn.className = active
            ? "pat-btn py-3.5 px-1 rounded-xl bg-white text-[#076875] shadow-sm ring-1 ring-[#087f8c]/25 text-center transition-all cursor-pointer"
            : "pat-btn py-3.5 px-1 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-white/60 text-center transition-all cursor-pointer";
        const labelDiv = btn.querySelector("div");
        if (labelDiv) {
            labelDiv.className = active
                ? "text-[14.5px] sm:text-[15px] font-bold tracking-tight whitespace-nowrap"
                : "text-[14.5px] sm:text-[15px] font-semibold tracking-tight whitespace-nowrap";
        }
    });
    renderProtocolMatrix();
}

function setFreqMode(mode) {
    if (state.isRunning) return;
    state.config.freqMode = mode;
    const singleBtn = document.getElementById("mode-single-btn");
    const harmonicBtn = document.getElementById("mode-harmonic-btn");
    const singleDot = document.getElementById("mode-single-dot");
    const harmonicDot = document.getElementById("mode-harmonic-dot");

    if (singleBtn) {
        singleBtn.className = mode === "single"
            ? "py-3 px-3 rounded-xl bg-white text-[#076875] shadow-sm ring-1 ring-[#087f8c]/25 text-center transition-all cursor-pointer"
            : "py-3 px-3 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-white/60 text-center transition-all cursor-pointer";
    }
    if (harmonicBtn) {
        harmonicBtn.className = mode === "harmonic"
            ? "py-3 px-3 rounded-xl bg-white text-[#076875] shadow-sm ring-1 ring-[#087f8c]/25 text-center transition-all cursor-pointer"
            : "py-3 px-3 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-white/60 text-center transition-all cursor-pointer";
    }
    if (singleDot) singleDot.className = mode === "single" ? "w-1.5 h-1.5 rounded-full bg-[#087f8c]" : "w-1.5 h-1.5 rounded-full bg-transparent";
    if (harmonicDot) harmonicDot.className = mode === "harmonic" ? "w-1.5 h-1.5 rounded-full bg-[#087f8c]" : "w-1.5 h-1.5 rounded-full bg-transparent";
    renderProtocolMatrix();
}

function setQuickTrials(n) {
    if (state.isRunning) return;
    document.getElementById("total-trials-input").value = n;
    regenerateBalancedQueue();
}

function regenerateBalancedQueue() {
    const n = Math.max(1, Math.min(300, Number(document.getElementById("total-trials-input").value) || 60));
    state.config.totalTrials = n;
    document.getElementById("trial-total-disp").textContent = n;

    document.querySelectorAll(".quick-trial-btn").forEach(btn => {
        const active = Number(btn.dataset.trials) === n;
        btn.className = active
            ? "quick-trial-btn px-3 py-1 text-sm font-mono font-bold rounded-lg bg-white text-[#076875] shadow-2xs ring-1 ring-[#087f8c]/25 cursor-pointer transition-all"
            : "quick-trial-btn px-3 py-1 text-sm font-mono font-semibold rounded-lg text-slate-500 hover:text-slate-800 cursor-pointer transition-all";
    });

    updateTimingSummary();
}

function updateTimingSummary() {
    const trials = Math.max(1, parseInt(document.getElementById("total-trials-input")?.value, 10) || 60);
    const cue = parseFloat(document.getElementById("dur-cue")?.value) || 1.0;
    const flicker = parseFloat(document.getElementById("dur-flicker")?.value) || 5.0;
    const rest = parseFloat(document.getElementById("dur-rest")?.value) || 6.0;

    const perTrialSec = cue + flicker + rest;
    const totalSec = Math.round(trials * perTrialSec);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;

    const pill = document.getElementById("timing-summary-pill");
    const estText = document.getElementById("estimated-duration-text");
    if (pill) pill.textContent = `รวม ${perTrialSec.toFixed(1)} วิ/รอบ`;
    if (estText) estText.textContent = `${mins} นาที ${secs} วิ`;
}


function isSubjectRegistered() {
    const subId = (state.subject?.id || "").trim();
    const subAge = Number(state.subject?.age);
    const subGender = (state.subject?.gender || "").trim();
    return Boolean(subId && subAge > 0 && subGender);
}

function updateStartButtonRegistrationState() {
    const startBtn = document.getElementById("btn-start-exp");
    if (!startBtn) return;

    const registered = isSubjectRegistered();
    if (!registered) {
        startBtn.disabled = true;
        startBtn.title = "กรุณาลงทะเบียนข้อมูลอาสาสมัครในขั้นตอนที่ 1 ก่อนเริ่มการกระตุ้น";
        startBtn.classList.add("opacity-50", "cursor-not-allowed");
    } else if (!state.isRunning) {
        startBtn.disabled = false;
        startBtn.title = "";
        startBtn.classList.remove("opacity-50", "cursor-not-allowed");
    }
}


// =========================================================================
// REAL-TIME CLASSIFICATION LOG
// =========================================================================
function classifyTrialResponse(targetObj, freqModeLabel, expectedTrialNum) {
    const realData = window.latestRealEEGResult;
    let predictedPos = null;

    if (realData && realData.predictedPos) {
        // ตรวจสอบเลขรอบเพื่อป้องกันผลลัพธ์จากรอบเก่าที่ส่งมาดีเลย์
        if (realData.trialNum === null || realData.trialNum === expectedTrialNum) {
            predictedPos = realData.predictedPos;
        }
        realData.predictedPos = null;
        realData.trialNum = null;
    }

    const targetPosTh = TARGET_POS_THAI[targetObj.pos] || targetObj.pos;
    const targetFreqStr = freqModeLabel === "Mixed" ? `${targetObj.mixed.join(", ")} Hz` : `${targetObj.single} Hz`;

    if (!predictedPos) {
        return {
            isCorrect: false,
            targetLabel: `${targetPosTh} (${targetFreqStr})`,
            predictedLabel: "ไม่มีสัญญาณ EEG (No Signal)"
        };
    }

    const isCorrect = (predictedPos === targetObj.pos);
    const predictedObj = (typeof StimulusEngine !== "undefined"
        ? StimulusEngine.TARGETS.find(t => t.pos === predictedPos)
        : null) || targetObj;

    const predPosTh = TARGET_POS_THAI[predictedObj.pos] || predictedObj.pos;
    const predFreqStr = freqModeLabel === "Mixed" ? `${predictedObj.mixed.join(", ")} Hz` : `${predictedObj.single} Hz`;

    return {
        isCorrect,
        targetLabel: `${targetPosTh} (${targetFreqStr})`,
        predictedLabel: `${predPosTh} (${predFreqStr})`
    };
}

function clearClassificationLog() {
    state.currentBlockLogs = [];
    renderClassificationLogUI();
}

function renderClassificationLogUI() {
    const logs = state.currentBlockLogs || [];
    const correctCount = logs.filter(l => l.isCorrect).length;
    const incorrectCount = logs.length - correctCount;
    const accText = logs.length > 0 ? `${((correctCount / logs.length) * 100).toFixed(0)}%` : "—";

    const cEl = document.getElementById("clf-correct-count");
    const iEl = document.getElementById("clf-incorrect-count");
    const aEl = document.getElementById("clf-live-accuracy");
    const listEl = document.getElementById("clf-log-list");

    if (cEl) cEl.textContent = correctCount;
    if (iEl) iEl.textContent = incorrectCount;
    if (aEl) aEl.textContent = accText;
    if (!listEl) return;

    if (logs.length === 0) {
        listEl.innerHTML = `
            <div id="clf-empty-state"
                class="flex-1 flex flex-col items-center justify-center text-center px-4 py-3 border border-dashed border-slate-200 rounded-xl bg-[#f8fafb]">
                <span class="text-xs font-bold text-slate-700">ยังไม่มีผลการจำแนกในชุดนี้</span>
                <span class="text-[11px] font-medium text-slate-500 mt-1">เมื่อจบแต่ละรอบ ระบบจะรายงานเป้าหมายและผลที่นี่</span>
            </div>`;
        return;
    }

    listEl.innerHTML = [...logs].reverse().map(item => {
        const rowBorder = item.isCorrect ? "border-emerald-200/80 bg-white" : "border-rose-200 bg-rose-50/40";
        const badge = item.isCorrect
            ? `<span class="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[10px] shrink-0">✓ ถูกต้อง</span>`
            : `<span class="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-bold text-[10px] shrink-0">✕ ผิด</span>`;

        return `
            <div class="px-2.5 py-2 rounded-xl border ${rowBorder} flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                        <span class="font-mono font-bold text-slate-500">#${item.trialNum}</span>
                        <span class="font-bold text-[#14283f] truncate">เป้าหมายที่มอง: ${item.targetLabel}</span>
                    </div>
                    <div class="text-[10.5px] text-slate-500 mt-0.5 truncate">
                        ผลจากสัญญาณ EEG: <strong class="${item.isCorrect ? 'text-emerald-700' : 'text-rose-600'}">${item.predictedLabel}</strong>
                    </div>
                </div>
                ${badge}
            </div>`;
    }).join("");
}

// =========================================================================
// POPUP แจ้งผลทายถูก/ผิดทุกรอบ (รองรับ Dark/Light Mode โทนดำ-เทา)
// =========================================================================
function showTrialFeedbackPopup(clfResult, trialNum, totalTrials) {
    if (!isDualScreenActive() || !externalSubjectWin || !externalSubjectWin.document) {
        return;
    }

    const doc = externalSubjectWin.document;
    const old = doc.getElementById("trial-instant-feedback-popup");
    if (old) old.remove();

    const isDark = isDarkThemeActive(doc);
    const isCorrect = clfResult.isCorrect;

    const overlay = doc.createElement("div");
    overlay.id = "trial-instant-feedback-popup";
    overlay.style.cssText = `position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:${isDark ? "rgba(0,0,0,0.78)" : "rgba(15,23,42,0.62)"};backdrop-filter:blur(5px);padding:24px;`;

    const badgeColor = isCorrect ? (isDark ? "#34d399" : "#059669") : (isDark ? "#fb7185" : "#e11d48");
    const badgeBg = isCorrect
        ? (isDark ? "rgba(16, 185, 129, 0.16)" : "#ecfdf5")
        : (isDark ? "rgba(244, 63, 94, 0.16)" : "#fff1f2");

    const cardBg = isDark ? "#1b1b1d" : "#ffffff";
    const cardBorder = isDark ? "#2e2e32" : "#e2e8f0";
    const boxBg = isDark ? "#242427" : "#f8fafc";
    const boxBorder = isDark ? "#3a3a3f" : "#e2e8f0";
    const textMain = isDark ? "#f4f4f5" : "#0f172a";
    const textSub = isDark ? "#a1a1aa" : "#64748b";
    const dashBorder = isDark ? "#3a3a3f" : "#cbd5e1";

    const iconSvg = isCorrect
        ? `<svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="${badgeColor}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`
        : `<svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="${badgeColor}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;

    overlay.innerHTML = `
        <div style="width:100%;max-width:600px;background:${cardBg};border-radius:34px;padding:36px 34px;box-shadow:0 30px 70px -15px rgba(0,0,0,0.45);border:1.5px solid ${cardBorder};text-align:center;font-family:'Noto Sans Thai',sans-serif;">
            <div style="font-size:16px;font-weight:700;color:${textSub};">ผลการวิเคราะห์คลื่นสมอง • รอบที่ ${trialNum} / ${totalTrials}</div>
            
            <div style="width:88px;height:88px;border-radius:26px;background:${badgeBg};display:flex;align-items:center;justify-content:center;margin:18px auto;">
                ${iconSvg}
            </div>
            
            <div style="font-size:38px;font-weight:800;color:${badgeColor};line-height:1.15;">
                ${isCorrect ? "ถูกต้อง!" : "ผิด"}
            </div>

            <div style="margin-top:22px;padding:18px 22px;border-radius:20px;background:${boxBg};border:1.5px solid ${boxBorder};text-align:left;font-size:18px;line-height:1.8;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
                    <span style="color:${textSub};font-weight:600;">เป้าหมายที่มอง:</span>
                    <strong style="color:${textMain};font-size:19px;">${clfResult.targetLabel}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:10px;padding-top:10px;border-top:1.5px dashed ${dashBorder};">
                    <span style="color:${textSub};font-weight:600;">ผลจากสัญญาณ EEG:</span>
                    <strong style="color:${badgeColor};font-size:19px;">${clfResult.predictedLabel}</strong>
                </div>
            </div>

            <div style="margin-top:20px;font-size:15px;font-weight:600;color:${textSub};">
                ${trialNum % 5 === 0 ? "กำลังเปิดแบบประเมินความล้า..." : "กำลังเริ่มตัวกระตุ้นรอบถัดไปอัตโนมัติ..."}
            </div>
        </div>
    `;
    doc.body.appendChild(overlay);
}

function hideTrialFeedbackPopup() {
    if (externalSubjectWin && externalSubjectWin.document) {
        const el = externalSubjectWin.document.getElementById("trial-instant-feedback-popup");
        if (el) el.remove();
    }
}

// =========================================================================
// POPUP ประเมินความล้า 2 ขั้นตอน (รองรับ Dark/Light Mode โทนดำ-เทา)
// =========================================================================
function openEvery5TrialsFatigueModal(trialNum, totalTrials, isFinalBlockEnd = false) {
    isFatigueModalOpen = true;
    pauseExperiment();

    const doneCount = Object.keys(state.completedConditions).length;
    const currentKey = `${state.config.pattern}|${state.config.freqMode}`;
    const projectedDoneCount = state.completedConditions[currentKey] ? doneCount : doneCount + 1;
    const isAll6Completed = isFinalBlockEnd && (projectedDoneCount >= 6);

    if (!state.fatigueCheckpointLogs) state.fatigueCheckpointLogs = [];
    if (typeof state.finalMentalFatigue !== "number") state.finalMentalFatigue = 3;
    if (typeof state.finalEyeFatigue !== "number") state.finalEyeFatigue = 3;

    const targetWin = (isDualScreenActive() && externalSubjectWin && externalSubjectWin.document)
        ? externalSubjectWin
        : window;
    const doc = targetWin.document;

    if (targetWin !== window) {
        targetWin.focus();
        showToast(isFinalBlockEnd
            ? `ส่งแบบประเมินจบเงื่อนไขไปยังหน้าจอผู้ทดสอบแล้ว`
            : `ส่งแบบสอบถามความล้า (ครบ ${trialNum} รอบ) ไปยังหน้าจอผู้ทดสอบแล้ว`);
    }

    const old = doc.getElementById("dual-fatigue-survey-modal");
    if (old) old.remove();

    const isDark = isDarkThemeActive(doc);

    const th = isDark ? {
        backdrop: "rgba(0,0,0,0.82)",
        cardBg: "#1b1b1d",
        cardBorder: "1.5px solid #2e2e32",
        boxBg: "#242427",
        boxBorder: "#3a3a3f",
        optBg: "#18181b",
        optBorder: "#3a3a3f",
        optText: "#f4f4f5",
        optSub: "#a1a1aa",
        selBg: "rgba(245, 158, 11, 0.18)",
        selBorder: "2.5px solid #f59e0b",
        selNum: "#fbbf24",
        selSub: "#fcd34d",
        title: "#ffffff",
        textMain: "#f4f4f5",
        textSub: "#a1a1aa",
        badgeBg: "rgba(13, 148, 136, 0.20)",
        badgeBorder: "#14b8a6",
        badgeText: "#5eead4",
        stepActiveLbl: "#5eead4",
        stepInactiveBar: "#3a3a3f",
        stepInactiveLbl: "#71717a",
        primaryBtnBg: "#0d9488",
        backBtnBg: "#242427",
        backBtnBorder: "#3a3a3f",
        backBtnText: "#f4f4f5",
        contBoxBg: "rgba(13, 148, 136, 0.12)",
        contBoxBorder: "rgba(45, 212, 191, 0.35)",
        stopBtnBg: "#18181b",
        stopBtnBorder: "rgba(244, 63, 94, 0.45)",
        stopBtnText: "#fda4af",
        gaugeTrack: "#3a3a3f",
        pillInactiveBg: "#18181b",
        pillInactiveBorder: "#3a3a3f",
        pillInactiveText: "#71717a"
    } : {
        backdrop: "rgba(15,23,42,0.68)",
        cardBg: "#ffffff",
        cardBorder: "1.5px solid #e2e8f0",
        boxBg: "#f8fafc",
        boxBorder: "#e2e8f0",
        optBg: "#ffffff",
        optBorder: "#cbd5e1",
        optText: "#1e293b",
        optSub: "#475569",
        selBg: "#fffbeb",
        selBorder: "2.5px solid #f59e0b",
        selNum: "#b45309",
        selSub: "#92400e",
        title: "#0f172a",
        textMain: "#0f172a",
        textSub: "#475569",
        badgeBg: "#f0fdfa",
        badgeBorder: "#99f6e4",
        badgeText: "#0f766e",
        stepActiveLbl: "#076875",
        stepInactiveBar: "#e2e8f0",
        stepInactiveLbl: "#94a3b8",
        primaryBtnBg: "#0d1526",
        backBtnBg: "#ffffff",
        backBtnBorder: "#cbd5e1",
        backBtnText: "#334155",
        contBoxBg: "#f0fdfa",
        contBoxBorder: "#99f6e4",
        stopBtnBg: "#ffffff",
        stopBtnBorder: "#fda4af",
        stopBtnText: "#be123c",
        gaugeTrack: "#E2E8F0",
        pillInactiveBg: "#ffffff",
        pillInactiveBorder: "#e2e8f0",
        pillInactiveText: "#94a3b8"
    };

    const scaleLabels = [
        { val: 1, title: "1", sub: "ไม่ล้าเลย" },
        { val: 2, title: "2", sub: "ล้าเล็กน้อย" },
        { val: 3, title: "3", sub: "ล้าปานกลาง" },
        { val: 4, title: "4", sub: "ล้ามาก" },
        { val: 5, title: "5", sub: "ล้าที่สุด" }
    ];

    const renderScaleButtons = (groupName, currentVal) => {
        return scaleLabels.map(item => {
            const isSel = item.val === currentVal;
            const bg = isSel ? th.selBg : th.optBg;
            const border = isSel ? th.selBorder : `1.5px solid ${th.optBorder}`;
            const numColor = isSel ? th.selNum : th.optText;
            const subColor = isSel ? th.selSub : th.optSub;
            return `
                <button type="button" data-group="${groupName}" data-val="${item.val}"
                    style="padding:20px 8px;border-radius:18px;background:${bg};border:${border};text-align:center;cursor:pointer;transition:all 0.15s;">
                    <div style="font-size:28px;font-weight:800;color:${numColor};font-family:monospace;line-height:1.1;">${item.title}</div>
                    <div style="font-size:14px;font-weight:700;color:${subColor};margin-top:6px;">${item.sub}</div>
                </button>
            `;
        }).join("");
    };

    const continueSectionHtml = !isAll6Completed
        ? `
            <div style="background:${th.contBoxBg};border:2px solid ${th.contBoxBorder};border-radius:22px;padding:20px 22px;margin-top:20px;text-align:center;">
                <div style="font-size:19px;font-weight:800;color:${th.title};">
                    ${isFinalBlockEnd
            ? `เสร็จสิ้นเงื่อนไขที่ ${projectedDoneCount} / 6 แล้ว คุณต้องการทำเงื่อนไขถัดไปต่อหรือไม่?`
            : `คุณต้องการดำเนินการทดสอบต่อหรือไม่?`}
                </div>
                <div style="font-size:15px;color:${th.textSub};margin-top:5px;">
                    หากรู้สึกตาล้าหรือล้าสมองมาก สามารถเลือกหยุดพักการทดสอบและดูผลสรุปได้ทันที
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:16px;">
                    <button type="button" id="btn-fatigue-stop-early"
                        style="padding:16px 14px;border-radius:16px;background:${th.stopBtnBg};border:2px solid ${th.stopBtnBorder};color:${th.stopBtnText};font-weight:800;font-size:16px;cursor:pointer;transition:all 0.15s;">
                        ✕ ไม่ทำต่อ (หยุดพัก & ดูผลสรุป)
                    </button>
                    <button type="button" id="btn-fatigue-confirm-next"
                        style="padding:16px 14px;border-radius:16px;background:#087f8c;border:none;color:#ffffff;font-weight:800;font-size:16px;cursor:pointer;box-shadow:0 8px 20px -4px rgba(8,127,140,0.4);transition:all 0.15s;">
                        ${isFinalBlockEnd ? "✓ ทำต่อ (ไปเงื่อนไขถัดไป) »" : "✓ ทำต่อ (เริ่มรอบถัดไป) »"}
                    </button>
                </div>
            </div>
        `
        : `
            <div style="margin-top:20px;">
                <button type="button" id="btn-fatigue-confirm-next"
                    style="width:100%;padding:18px 22px;border-radius:18px;background:#087f8c;border:none;color:#ffffff;font-weight:800;font-size:18px;cursor:pointer;box-shadow:0 8px 20px -4px rgba(8,127,140,0.4);">
                    เสร็จสิ้นครบทั้ง 6 เงื่อนไข • ดูสรุปผลการทดลอง »
                </button>
            </div>
        `;

    const modal = doc.createElement("div");
    modal.id = "dual-fatigue-survey-modal";
    modal.style.cssText = `position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;background:${th.backdrop};backdrop-filter:blur(5px);padding:20px;overflow-y:auto;`;

    modal.innerHTML = `
        <div style="width:100%;max-width:780px;background:${th.cardBg};border-radius:34px;padding:32px 34px;box-shadow:0 30px 70px -15px rgba(0,0,0,0.5);border:${th.cardBorder};font-family:'Noto Sans Thai',sans-serif;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                <span style="padding:7px 16px;border-radius:999px;background:${th.badgeBg};border:1.5px solid ${th.badgeBorder};color:${th.badgeText};font-size:15px;font-weight:700;">
                    ${isFinalBlockEnd
            ? `จบเงื่อนไขที่ ${projectedDoneCount}/6 (${trialNum}/${totalTrials} รอบ)`
            : `จุดประเมินทุก 5 รอบ (${trialNum} / ${totalTrials} รอบ)`}
                </span>
                <span id="dual-step-kicker" style="font-size:14px;font-weight:700;color:${th.textSub};font-family:monospace;letter-spacing:0.08em;">STEP 1 OF 2</span>
            </div>

            <h3 id="dual-modal-title" style="font-size:26px;font-weight:800;color:${th.title};margin:14px 0 6px 0;">
                ประเมินระดับความล้าของคุณในขณะนี้
            </h3>
            <p id="dual-modal-sub" style="font-size:16px;color:${th.textSub};margin:0 0 18px 0;">
                กรุณาเลือกระดับความรู้สึกทั้ง 2 ด้าน (1 = ไม่ล้าเลย ถึง 5 = ล้าที่สุด)
            </p>

            <!-- Stepper Bar -->
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:22px;">
                <div>
                    <div id="dual-bar-1" style="height:7px;border-radius:999px;background:#087f8c;transition:0.2s;"></div>
                    <div id="dual-lbl-1" style="font-size:14px;font-weight:700;color:${th.stepActiveLbl};margin-top:6px;">1. ประเมินความล้าทางจิตใจและสายตา</div>
                </div>
                <div>
                    <div id="dual-bar-2" style="height:7px;border-radius:999px;background:${th.stepInactiveBar};transition:0.2s;"></div>
                    <div id="dual-lbl-2" style="font-size:14px;font-weight:600;color:${th.stepInactiveLbl};margin-top:6px;">2. ผลความล้า (EEG) และยืนยันทำต่อ</div>
                </div>
            </div>

            <!-- STEP 1: ถามคะแนนความล้าทางจิตใจ & ทางสายตา -->
            <div id="dual-step-1-body">
                <div style="background:${th.boxBg};border:1.5px solid ${th.boxBorder};border-radius:20px;padding:18px 20px;margin-bottom:16px;">
                    <div style="font-size:18px;font-weight:700;color:${th.textMain};margin-bottom:12px;display:flex;align-items:center;gap:10px;">
                        <span style="display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9px;background:${isDark ? "rgba(99,102,241,0.22)" : "#e0e7ff"};color:${isDark ? "#a5b4fc" : "#4338ca"};font-size:15px;font-weight:800;">1</span>
                        ความล้าทางจิตใจ / สมอง (Mental Fatigue)
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;">
                        ${renderScaleButtons("mental", state.finalMentalFatigue)}
                    </div>
                </div>

                <div style="background:${th.boxBg};border:1.5px solid ${th.boxBorder};border-radius:20px;padding:18px 20px;margin-bottom:22px;">
                    <div style="font-size:18px;font-weight:700;color:${th.textMain};margin-bottom:12px;display:flex;align-items:center;gap:10px;">
                        <span style="display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9px;background:${isDark ? "rgba(13,148,136,0.22)" : "#ccfbf1"};color:${isDark ? "#5eead4" : "#0f766e"};font-size:15px;font-weight:800;">2</span>
                        ความล้าทางสายตา / การจ้องมอง (Visual / Eye Fatigue)
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;">
                        ${renderScaleButtons("eye", state.finalEyeFatigue)}
                    </div>
                </div>

                <button type="button" id="btn-dual-go-step2"
                    style="width:100%;padding:18px 24px;border-radius:18px;background:${th.primaryBtnBg};border:none;color:#ffffff;font-weight:800;font-size:18px;cursor:pointer;box-shadow:0 10px 20px -5px rgba(0,0,0,0.3);">
                    ถัดไป • ดูผลการตรวจวัดความล้า →
                </button>
            </div>

            <!-- STEP 2: มาตรวัดความล้าแบบโค้งครึ่งวงกลม + ปุ่มทำต่อ/ไม่ทำต่อ -->
            <div id="dual-step-2-body" style="display:none;">
                <div id="dual-gauge-card" style="border-radius:24px;padding:24px 26px;display:flex;align-items:center;gap:26px;border:2px solid #fde68a;background:rgba(255,251,235,0.55);transition:all 0.2s;">
                    <div style="position:relative;width:200px;height:116px;flex-shrink:0;display:flex;align-items:flex-end;justify-content:center;">
                        <svg viewBox="0 0 180 100" style="width:100%;height:100%;overflow:visible;">
                            <path d="M 15 90 A 75 75 0 0 1 165 90" fill="none" stroke="${th.gaugeTrack}" stroke-width="15" stroke-linecap="round" />
                            <path id="dual-gauge-arc" d="M 15 90 A 75 75 0 0 1 165 90" fill="none" stroke="#F59E0B" stroke-width="15" stroke-linecap="round" stroke-dasharray="235.6" stroke-dashoffset="117.8" style="transition:stroke-dashoffset 0.35s ease, stroke 0.25s ease;" />
                        </svg>
                        <div style="position:absolute;bottom:4px;text-align:center;">
                            <div style="font-size:11px;font-weight:700;color:${th.textSub};letter-spacing:0.6px;">EEG ANALYSIS</div>
                            <div id="dual-gauge-center-lvl" style="font-size:23px;font-weight:800;color:#b45309;line-height:1.1;margin-top:2px;">ระดับกลาง</div>
                        </div>
                    </div>

                    <div style="flex:1;min-width:0;">
                        <div style="font-size:15px;font-weight:600;color:${th.textSub};">ระดับความล้าที่ตรวจวัดได้ (EEG Analysis)</div>
                        <div id="dual-gauge-title" style="font-size:24px;font-weight:800;color:#b45309;margin-top:4px;">
                            ระดับความล้า: กลาง (Medium)
                        </div>
                        <div id="dual-gauge-scores" style="font-size:15px;font-weight:700;color:${th.stepActiveLbl};margin-top:6px;font-family:monospace;">
                            คะแนนที่ประเมิน: ใจ ${state.finalMentalFatigue}/5 • ตา ${state.finalEyeFatigue}/5
                        </div>

                        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px;text-align:center;font-size:14px;font-weight:700;">
                            <div id="dual-pill-low" style="padding:10px 6px;border-radius:11px;border:1.5px solid ${th.pillInactiveBorder};background:${th.pillInactiveBg};color:${th.pillInactiveText};">ต่ำ (Low)</div>
                            <div id="dual-pill-med" style="padding:10px 6px;border-radius:11px;border:1.5px solid ${th.pillInactiveBorder};background:${th.pillInactiveBg};color:${th.pillInactiveText};">กลาง (Medium)</div>
                            <div id="dual-pill-high" style="padding:10px 6px;border-radius:11px;border:1.5px solid ${th.pillInactiveBorder};background:${th.pillInactiveBg};color:${th.pillInactiveText};">สูง (High)</div>
                        </div>
                    </div>
                </div>

                ${continueSectionHtml}

                <div style="margin-top:14px;text-align:left;">
                    <button type="button" id="btn-dual-back-step1"
                        style="padding:11px 18px;border-radius:12px;background:${th.backBtnBg};border:1.5px solid ${th.backBtnBorder};color:${th.backBtnText};font-size:15px;font-weight:700;cursor:pointer;">
                        « ย้อนกลับไปแก้ไขคะแนน
                    </button>
                </div>
            </div>
        </div>
    `;

    doc.body.appendChild(modal);

    const refreshGaugeDisplay = () => {
        const m = evaluateCurrentBlockMetrics(doneCount, totalTrials);
        const totalArcLen = 235.6;
        const arcEl = doc.getElementById("dual-gauge-arc");
        const cardEl = doc.getElementById("dual-gauge-card");
        const titleEl = doc.getElementById("dual-gauge-title");
        const centerLvlEl = doc.getElementById("dual-gauge-center-lvl");
        const scoresEl = doc.getElementById("dual-gauge-scores");

        if (arcEl) {
            arcEl.style.strokeDashoffset = totalArcLen * (1 - (m.fatigueIndexPct / 100));
        }
        if (scoresEl) {
            scoresEl.textContent = `คะแนนที่ประเมิน: ใจ ${state.finalMentalFatigue}/5 • ตา ${state.finalEyeFatigue}/5`;
        }

        ["dual-pill-low", "dual-pill-med", "dual-pill-high"].forEach(id => {
            const p = doc.getElementById(id);
            if (p) {
                p.style.border = `1.5px solid ${th.pillInactiveBorder}`;
                p.style.background = th.pillInactiveBg;
                p.style.color = th.pillInactiveText;
            }
        });

        if (m.fatigueLevel === "ต่ำ") {
            const c = isDark ? "#34d399" : "#047857";
            const bg = isDark ? "rgba(16, 185, 129, 0.14)" : "rgba(236,253,245,0.55)";
            const bd = isDark ? "rgba(16, 185, 129, 0.45)" : "#a7f3d0";
            if (cardEl) { cardEl.style.borderColor = bd; cardEl.style.background = bg; }
            if (arcEl) arcEl.setAttribute("stroke", "#10B981");
            if (centerLvlEl) { centerLvlEl.textContent = "ระดับต่ำ"; centerLvlEl.style.color = c; }
            if (titleEl) { titleEl.textContent = "ระดับความล้า: ต่ำ (Low)"; titleEl.style.color = c; }
            const box = doc.getElementById("dual-pill-low");
            if (box) { box.style.border = "2.5px solid #10B981"; box.style.background = isDark ? "rgba(16, 185, 129, 0.2)" : "#ecfdf5"; box.style.color = c; }
        } else if (m.fatigueLevel === "สูง") {
            const c = isDark ? "#fb7185" : "#be123c";
            const bg = isDark ? "rgba(244, 63, 94, 0.14)" : "rgba(255,241,242,0.55)";
            const bd = isDark ? "rgba(244, 63, 94, 0.45)" : "#fecdd3";
            if (cardEl) { cardEl.style.borderColor = bd; cardEl.style.background = bg; }
            if (arcEl) arcEl.setAttribute("stroke", "#E11D48");
            if (centerLvlEl) { centerLvlEl.textContent = "ระดับสูง"; centerLvlEl.style.color = c; }
            if (titleEl) { titleEl.textContent = "ระดับความล้า: สูง (High)"; titleEl.style.color = c; }
            const box = doc.getElementById("dual-pill-high");
            if (box) { box.style.border = "2.5px solid #E11D48"; box.style.background = isDark ? "rgba(244, 63, 94, 0.2)" : "#fff1f2"; box.style.color = c; }
        } else {
            const c = isDark ? "#fbbf24" : "#b45309";
            const bg = isDark ? "rgba(245, 158, 11, 0.14)" : "rgba(255,251,235,0.55)";
            const bd = isDark ? "rgba(245, 158, 11, 0.45)" : "#fde68a";
            if (cardEl) { cardEl.style.borderColor = bd; cardEl.style.background = bg; }
            if (arcEl) arcEl.setAttribute("stroke", "#F59E0B");
            if (centerLvlEl) { centerLvlEl.textContent = "ระดับกลาง"; centerLvlEl.style.color = c; }
            if (titleEl) { titleEl.textContent = "ระดับความล้า: กลาง (Medium)"; titleEl.style.color = c; }
            const box = doc.getElementById("dual-pill-med");
            if (box) { box.style.border = "2.5px solid #F59E0B"; box.style.background = isDark ? "rgba(245, 158, 11, 0.2)" : "#fffbeb"; box.style.color = c; }
        }
    };

    const switchModalStep = (step) => {
        const s1 = doc.getElementById("dual-step-1-body");
        const s2 = doc.getElementById("dual-step-2-body");
        const bar2 = doc.getElementById("dual-bar-2");
        const lbl2 = doc.getElementById("dual-lbl-2");
        const kicker = doc.getElementById("dual-step-kicker");
        const title = doc.getElementById("dual-modal-title");
        const sub = doc.getElementById("dual-modal-sub");

        if (s1) s1.style.display = step === 1 ? "block" : "none";
        if (s2) s2.style.display = step === 2 ? "block" : "none";
        if (bar2) bar2.style.background = step === 2 ? "#087f8c" : th.stepInactiveBar;
        if (lbl2) {
            lbl2.style.color = step === 2 ? th.stepActiveLbl : th.stepInactiveLbl;
            lbl2.style.fontWeight = step === 2 ? "700" : "600";
        }
        if (kicker) kicker.textContent = `STEP ${step} OF 2`;

        if (step === 1) {
            if (title) title.textContent = "ประเมินระดับความล้าของคุณในขณะนี้";
            if (sub) sub.textContent = "กรุณาเลือกระดับความรู้สึกทั้ง 2 ด้าน (1 = ไม่ล้าเลย ถึง 5 = ล้าที่สุด)";
        } else {
            if (title) title.textContent = "ผลการตรวจวัดความล้า (EEG Analysis)";
            if (sub) sub.textContent = "ตรวจสอบระดับความล้าที่ประเมินได้ และเลือกดำเนินการทดสอบต่อหรือหยุดพัก";
            refreshGaugeDisplay();
        }
    };

    const goStep2Btn = doc.getElementById("btn-dual-go-step2");
    if (goStep2Btn) goStep2Btn.addEventListener("click", () => switchModalStep(2));

    const backStep1Btn = doc.getElementById("btn-dual-back-step1");
    if (backStep1Btn) backStep1Btn.addEventListener("click", () => switchModalStep(1));

    modal.querySelectorAll("button[data-group]").forEach(btn => {
        btn.addEventListener("click", () => {
            const group = btn.getAttribute("data-group");
            const val = Number(btn.getAttribute("data-val"));
            if (group === "mental") state.finalMentalFatigue = val;
            if (group === "eye") state.finalEyeFatigue = val;

            modal.querySelectorAll(`button[data-group="${group}"]`).forEach(b => {
                const isSel = Number(b.getAttribute("data-val")) === val;
                b.style.background = isSel ? th.selBg : th.optBg;
                b.style.border = isSel ? th.selBorder : `1.5px solid ${th.optBorder}`;
                const divs = b.querySelectorAll("div");
                if (divs[0]) divs[0].style.color = isSel ? th.selNum : th.optText;
                if (divs[1]) divs[1].style.color = isSel ? th.selSub : th.optSub;
            });
        });
    });

    const saveCheckpointAndClose = (willContinue) => {
        isFatigueModalOpen = false;
        const updatedMetrics = evaluateCurrentBlockMetrics(doneCount, totalTrials);
        const perclosInfo = window.latestPerclosResult || {
            perclos: 0.0,
            vigilanceLevel: "High Vigilance",
            source: "mediapipe",
            detectionRatePct: 0
        };

        state.fatigueCheckpointLogs.push({
            condition: `${state.config.pattern}_${state.config.freqMode === "harmonic" ? "Mixed" : "Fundamental"}`,
            trialNum,
            mentalFatigue: state.finalMentalFatigue,
            eyeFatigue: state.finalEyeFatigue, // บันทึกคะแนนความล้าทางสายตาให้ครบถ้วน
            willContinue,
            eegFatiguePct: updatedMetrics.fatigueIndexPct,
            eegFatigueLevel: updatedMetrics.fatigueLevel,
            perclos: perclosInfo.perclos,
            vigilanceLevel: perclosInfo.vigilanceLevel,
            cameraDetectionPct: perclosInfo.detectionRatePct,
            timestamp: new Date().toISOString()
        });

        modal.remove();
        autoSaveSession(true);
        return updatedMetrics;
    };

    const confirmBtn = doc.getElementById("btn-fatigue-confirm-next");
    if (confirmBtn) {
        confirmBtn.addEventListener("click", () => {
            const updatedMetrics = saveCheckpointAndClose(true);

            if (isFinalBlockEnd) {
                if (!isAll6Completed) {
                    showOperatorSubjectDecisionAlert(
                        updatedMetrics.fatigueLevel,
                        true,
                        `ใจ ${state.finalMentalFatigue}/5 • ตา ${state.finalEyeFatigue}/5`,
                        `จบเงื่อนไขที่ ${projectedDoneCount} / 6`
                    );
                }
                finalizeBlockAfterSurvey(updatedMetrics, totalTrials);
            } else {
                showOperatorSubjectDecisionAlert(
                    updatedMetrics.fatigueLevel,
                    true,
                    `ใจ ${state.finalMentalFatigue}/5 • ตา ${state.finalEyeFatigue}/5`,
                    `${trialNum} / ${totalTrials} รอบ`
                );
                startExperiment();
            }
        });
    }

    const stopBtn = doc.getElementById("btn-fatigue-stop-early");
    if (stopBtn) {
        stopBtn.addEventListener("click", async () => {
            const updatedMetrics = saveCheckpointAndClose(false);

            showOperatorSubjectDecisionAlert(
                updatedMetrics.fatigueLevel,
                false,
                `ใจ ${state.finalMentalFatigue}/5 • ตา ${state.finalEyeFatigue}/5`,
                isFinalBlockEnd ? `จบเงื่อนไขที่ ${projectedDoneCount} / 6` : `${trialNum} / ${totalTrials} รอบ`
            );

            const curLogs = state.currentBlockLogs || [];
            const curCorrect = curLogs.filter(l => l.isCorrect).length;
            state.completedConditions[currentKey] = true;
            state.conditionResults[currentKey] = {
                correct: curCorrect,
                trials: trialNum,
                ssvepPct: trialNum > 0 ? ((curCorrect / trialNum) * 100).toFixed(1) : "0.0"
            };

            const newDoneCount = Object.keys(state.completedConditions).length;
            const partialMetrics = evaluateCurrentBlockMetrics(newDoneCount, trialNum);
            state.latestBlockResult = {
                ...partialMetrics,
                conditionName: isFinalBlockEnd
                    ? `จบเงื่อนไขที่ ${newDoneCount} / 6 (Stopped Between Conditions)`
                    : `หยุดพักที่ ${trialNum} / ${totalTrials} รอบ (Stopped Early)`,
                doneCount: newDoneCount
            };

            state.activeQueue = [];
            state.activeTrialIndex = 0;
            state.halfwayAsked = false;
            state.hasExportedCSV = false;
            autoSaveSession(true);

            renderStage3Summary();
            await exportSessionCSV(true);
            navigateToStage(3);
        });
    }
}

async function finalizeBlockAfterSurvey(updatedMetrics, totalTrials) {
    const key = `${state.config.pattern}|${state.config.freqMode}`;
    state.completedConditions[key] = true;
    renderProtocolMatrix();

    const doneCount = Object.keys(state.completedConditions).length;
    const fmLabel = state.config.freqMode === "harmonic" ? "ผสมฮาร์มอนิกส์" : "ความถี่เดี่ยว";

    state.conditionResults[key] = {
        correct: (state.currentBlockLogs || []).filter(l => l.isCorrect).length || Math.round(totalTrials * (Number(updatedMetrics.ssvepPct) / 100)),
        trials: totalTrials,
        ssvepPct: updatedMetrics.ssvepPct
    };

    const finalMetrics = evaluateCurrentBlockMetrics(doneCount, totalTrials);
    state.latestBlockResult = {
        ...finalMetrics,
        conditionName: doneCount >= 6 ? "ครบทั้ง 6 เงื่อนไข (All 6 Conditions)" : `${state.config.pattern} (${fmLabel})`,
        doneCount
    };

    const all6Keys = [];
    PATTERNS.forEach(p => {
        FREQ_MODES.forEach(f => {
            all6Keys.push(`${p}|${f.id}`);
        });
    });
    const remainingKeys = all6Keys.filter(k => !state.completedConditions[k]);

    if (remainingKeys.length > 0) {
        document.getElementById("trial-current").textContent = "0";
        document.getElementById("trial-progress-bar").style.width = "0%";
        state.currentBlockLogs = [];
        renderClassificationLogUI();

        const [nextPat, nextFreq] = remainingKeys[0].split("|");
        selectPattern(nextPat);
        setFreqMode(nextFreq);

        showToast(`บันทึกผลเรียบร้อยแล้ว (${doneCount}/6 เงื่อนไข) — เตรียมเริ่มเงื่อนไขถัดไป`);
        return;
    }

    state.hasExportedCSV = false;
    autoSaveSession(true);
    renderStage3Summary();
    await exportSessionCSV(true);
    navigateToStage(3);
}

// =========================================================================
// EXPERIMENT EXECUTION LOOP
// =========================================================================
function startExperiment() {

    if (!isSubjectRegistered()) {
        if (typeof showToast === "function") {
            showToast("⚠️ กรุณาลงทะเบียนข้อมูลอาสาสมัคร (ขั้นตอนที่ 1) ก่อนเริ่มการกระตุ้น");
        }
        if (typeof navigateToStage === "function") {
            navigateToStage(1);
        }
        return;
    }

    const mainModal = document.getElementById("dual-fatigue-survey-modal");
    const subModal = (externalSubjectWin && externalSubjectWin.document)
        ? externalSubjectWin.document.getElementById("dual-fatigue-survey-modal")
        : null;
    if (!mainModal && !subModal) {
        isFatigueModalOpen = false;
    }

    if (state.isRunning || isFatigueModalOpen) return;

    const totalTrials = Number(document.getElementById("total-trials-input").value) || 60;
    const cueDur = Number(document.getElementById("dur-cue").value) || 1.0;
    const flickerDur = Number(document.getElementById("dur-flicker").value) || 5.0;
    const restDur = Number(document.getElementById("dur-rest").value) || 6.0;
    const stimTotal = cueDur + flickerDur;
    const feedbackDur = 2.5;

    if (!state.activeQueue || state.activeQueue.length !== totalTrials || state.activeTrialIndex === 0 || state.activeTrialIndex >= totalTrials) {
        clearClassificationLog();
        state.activeQueue = Array.from({ length: totalTrials }, (_, i) => StimulusEngine.TARGETS[i % 5]).sort(() => Math.random() - 0.5);
        state.activeTrialIndex = 0;
        state.halfwayAsked = false;
    }

    state.isRunning = true;
    window.isExperimentRunning = true;
    document.getElementById("btn-start-exp").disabled = true;
    document.getElementById("btn-pause-exp").disabled = false;

    const queue = state.activeQueue;
    let idx = state.activeTrialIndex;
    let phase = "FIXATION", phaseStart = performance.now();

    function tick() {
        if (!state.isRunning) return;
        const now = performance.now();
        const elapsed = (now - phaseStart) / 1000;
        const target = queue[idx];
        const freqModeLabel = state.config.freqMode === "harmonic" ? "Mixed" : "Fundamental";
        const condCode = `${state.config.pattern}_${freqModeLabel}`;

        if (phase === "FIXATION") {
            document.getElementById("stim-phase-badge").textContent = `พักสายตา (${Math.max(0, restDur - elapsed).toFixed(1)}s)`;
            currentRenderState = {
                phase: "FIXATION",
                isRunning: true,
                pattern: state.config.pattern,
                phaseStartEpoch: Date.now() - (elapsed * 1000)
            };

            const statusKey = `FIXATION_${idx}`;
            if (statusKey !== lastSentStatusKey) {
                lastSentStatusKey = statusKey;
                sendExperimentStatus({
                    is_running: true,
                    phase: "FIXATION",
                    condition: condCode,
                    trial_num: idx + 1,
                    total_trials: totalTrials,
                    target_pos: "center"
                });
            }

            if (elapsed >= restDur) {
                phase = "STIM";
                phaseStart = now;

                if (typeof EyeTrackerClient !== "undefined" && typeof EyeTrackerClient.startTrialTracking === "function") {
                    EyeTrackerClient.startTrialTracking();
                }
            }
        } else if (phase === "STIM") {
            const freqStr = freqModeLabel === "Mixed" ? target.mixed.join(", ") : target.single;
            const subPhase = elapsed < cueDur ? "CUE" : "STIM";
            document.getElementById("stim-phase-badge").textContent = `เป้าหมาย ${freqStr} Hz`;
            const overlay = document.getElementById("eeg-stim-overlay");
            if (overlay) {
                overlay.classList.remove("hidden");
                document.getElementById("eeg-active-freq").textContent = `${freqStr} Hz`;
            }

            const statusKey = `${subPhase}_${idx}_${target.pos}`;
            if (statusKey !== lastSentStatusKey) {
                lastSentStatusKey = statusKey;
                sendExperimentStatus({
                    is_running: true,
                    phase: subPhase,
                    condition: condCode,
                    trial_num: idx + 1,
                    total_trials: totalTrials,
                    target_pos: target.pos,
                    target_freq: `${freqStr} Hz`
                });
            }

            currentRenderState = {
                phase: subPhase,
                isRunning: true,
                pattern: state.config.pattern,
                freqMode: freqModeLabel,
                targetPos: target.pos,
                cueDur,
                elapsed,
                phaseStartEpoch: Date.now() - (elapsed * 1000),
                trialIndex: idx
            };

            if (elapsed >= stimTotal) {
                const clfResult = classifyTrialResponse(target, freqModeLabel, idx + 1);
                const eyeSummary = (typeof EyeTrackerClient !== "undefined" && typeof EyeTrackerClient.finishTrialTracking === "function")
                    ? EyeTrackerClient.finishTrialTracking()
                    : {
                        perclos: Number(window.latestPerclosResult?.perclos ?? 0).toFixed(4),
                        vigilanceLevel: window.latestPerclosResult?.vigilanceLevel || "High Vigilance",
                        eyeState: window.latestPerclosResult?.eyeState || "Fixation"
                    };

                const logItem = {
                    trialNum: idx + 1,
                    condition: condCode,
                    pattern: state.config.pattern,
                    freqMode: state.config.freqMode,
                    pos: target.pos,
                    freq: `${freqStr} Hz`,
                    duration: stimTotal,
                    perclos: eyeSummary.perclos,
                    vigilanceLevel: eyeSummary.vigilanceLevel,
                    eyeState: eyeSummary.eyeState,
                    ...clfResult
                };
                state.trialLogs.push(logItem);
                state.currentBlockLogs.push(logItem);
                renderClassificationLogUI();

                sendExperimentStatus({
                    is_running: true,
                    phase: "TRIAL_END",
                    condition: condCode,
                    trial_num: idx + 1,
                    total_trials: totalTrials,
                    target_pos: target.pos,
                    is_correct: clfResult.isCorrect
                });

                idx++;
                state.activeTrialIndex = idx;
                document.getElementById("trial-current").textContent = idx;
                document.getElementById("trial-progress-bar").style.width = `${(idx / totalTrials) * 100}%`;

                const canShowFeedback = state.subject.receiveFeedback !== false;
                if (canShowFeedback) {
                    showTrialFeedbackPopup(clfResult, idx, totalTrials);
                }

                phase = "FEEDBACK";
                phaseStart = now;
                currentRenderState = {
                    phase: "FEEDBACK",
                    isRunning: true,
                    pattern: state.config.pattern
                };
                document.getElementById("stim-phase-badge").textContent = canShowFeedback ? `ผลรอบที่ ${idx}` : `จบที่รอบ ${idx}`;
                const ov = document.getElementById("eeg-stim-overlay");
                if (ov) ov.classList.add("hidden");
            }
        } else if (phase === "FEEDBACK") {
            const activeFeedbackDur = (state.subject.receiveFeedback !== false) ? feedbackDur : 0;
            if (elapsed >= activeFeedbackDur) {
                hideTrialFeedbackPopup();

                if (idx >= totalTrials) {
                    state.activeQueue = [];
                    state.activeTrialIndex = 0;
                    state.halfwayAsked = false;
                    closeUserPOVFullscreen();
                    openEvery5TrialsFatigueModal(idx, totalTrials, true);
                    return;
                }

                if (idx % 5 === 0) {
                    openEvery5TrialsFatigueModal(idx, totalTrials, false);
                    return;
                }

                phase = "FIXATION";
                phaseStart = now;
                currentRenderState = {
                    phase: "FIXATION",
                    isRunning: true,
                    pattern: state.config.pattern,
                    phaseStartEpoch: Date.now()
                };
            }
        }

        renderAllStimulusCanvases();
    }

    updateRestartButtonState();
    currentRenderState = {
        phase: "FIXATION",
        isRunning: true,
        pattern: state.config.pattern,
        phaseStartEpoch: Date.now()
    };
    renderAllStimulusCanvases();
    clearInterval(state.animFrameId);
    state.animFrameId = setInterval(tick, 16);
}

function pauseExperiment() {
    state.isRunning = false;
    window.isExperimentRunning = false;
    lastSentStatusKey = "";
    hideTrialFeedbackPopup();
    sendExperimentStatus({ is_running: false, phase: "IDLE", target_pos: "center" });
    currentRenderState = { phase: "IDLE", isRunning: false, pattern: state.config.pattern };
    renderAllStimulusCanvases();
    clearInterval(state.animFrameId);
    updateStartButtonRegistrationState(); document.getElementById("btn-pause-exp").disabled = true;
    document.getElementById("stim-phase-badge").textContent = "Standby";
    const overlay = document.getElementById("eeg-stim-overlay");
    if (overlay) overlay.classList.add("hidden");
    updateRestartButtonState();
}

function evaluateCurrentBlockMetrics(doneCount, totalTrials) {
    let sumCorrect = 0;
    let sumTrials = 0;
    Object.values(state.conditionResults || {}).forEach(r => {
        sumCorrect += Number(r.correct) || 0;
        sumTrials += Number(r.trials) || 0;
    });

    const recordedLogs = state.currentBlockLogs || [];
    const currentKey = `${state.config.pattern}|${state.config.freqMode}`;
    const alreadySavedThisBlock = Boolean(state.conditionResults && state.conditionResults[currentKey]);

    let totalCorrectAll = sumCorrect;
    let totalTrialsAll = sumTrials;
    let ssvepPct = "0.0";

    if (!alreadySavedThisBlock && recordedLogs.length > 0) {
        const currentCorrect = recordedLogs.filter(l => l.isCorrect).length;
        totalCorrectAll += currentCorrect;
        totalTrialsAll += recordedLogs.length;
    }

    if (totalTrialsAll > 0) {
        ssvepPct = ((totalCorrectAll / totalTrialsAll) * 100).toFixed(1);
    }

    const eegHist = (window.latestRealEEGResult && window.latestRealEEGResult.eegFatigueHistory) || [];
    const avgEEGFatigue = eegHist.length > 0
        ? eegHist.reduce((a, b) => a + b, 0) / eegHist.length
        : (totalTrialsAll > 0 ? Math.min(88, Math.max(20, (100 - Number(ssvepPct)) * 2.8 + 12)) : 0);

    const mentalScore = Number(state.finalMentalFatigue) || 1;
    const eyeScore = Number(state.finalEyeFatigue) || 1;
    const avgSubjectiveScore = (mentalScore + eyeScore) / 2;
    const subjectivePct = ((avgSubjectiveScore - 1) / 4) * 100;

    const rawFatigueIdx = (totalTrialsAll === 0 && eegHist.length === 0 && !state.finalMentalFatigue)
        ? 0
        : Math.round(Math.min(100, Math.max(0, (0.6 * avgEEGFatigue) + (0.4 * subjectivePct))));

    let fatigueLevel = "ต่ำ";
    let fatigueEng = "Low";
    if (rawFatigueIdx >= 65) {
        fatigueLevel = "สูง";
        fatigueEng = "High";
    } else if (rawFatigueIdx >= 40) {
        fatigueLevel = "กลาง";
        fatigueEng = "Medium";
    }

    return {
        fatigueLevel,
        fatigueEng,
        fatigueIndexPct: rawFatigueIdx,
        ssvepPct,
        correctCount: totalCorrectAll,
        totalTrials: totalTrialsAll
    };
}

function completeCurrentCondition() {
    pauseExperiment();
    closeUserPOVFullscreen();
    currentRenderState = { phase: "IDLE", isRunning: false };
    renderAllStimulusCanvases();
    const totalTrials = Number(document.getElementById("total-trials-input").value) || 60;
    openEvery5TrialsFatigueModal(totalTrials, totalTrials, true);
}

// =========================================================================
// POST-STIMULUS FATIGUE ASSESSMENT MODAL & SUMMARY
// =========================================================================
function goAssessmentStep(step) {
    const s1 = document.getElementById("assessment-step-1");
    const s2 = document.getElementById("assessment-step-2");
    const kicker = document.getElementById("post-stim-step-kicker");
    const title = document.getElementById("post-stim-modal-title");

    if (s1) s1.classList.toggle("hidden", step !== 1);
    if (s2) s2.classList.toggle("hidden", step !== 2);

    [1, 2].forEach(i => {
        const bar = document.getElementById(`main-bar-${i}`);
        const lbl = document.getElementById(`main-lbl-${i}`);
        if (bar) {
            bar.className = i <= step
                ? "h-1.5 rounded-full bg-[#0d9488] transition-all"
                : "h-1.5 rounded-full bg-slate-200 transition-all";
        }
        if (lbl) {
            lbl.className = i <= step
                ? "text-xs font-bold text-[#0f766e] mt-2"
                : "text-xs font-semibold text-slate-400 mt-2";
        }
    });

    if (kicker) kicker.textContent = `STEP ${step} OF 2`;
    if (title) {
        title.textContent = step === 1
            ? "ประเมินระดับความล้าทางจิตใจ"
            : "ผลการตรวจวัดความล้า (EEG Analysis)";
    }
}


// =========================================================================
// ALERT แจ้งเตือนฝั่งผู้ดูแลระบบ
// =========================================================================
function showOperatorSubjectDecisionAlert(fatigueLevelRaw, continueNext, subjectiveScoreText, progressLabel) {
    const existing = document.getElementById("operator-decision-alert-modal");
    if (existing) existing.remove();

    const cleanLevel = String(fatigueLevelRaw || "กลาง").replace("ระดับ", "").trim();
    const isContinue = Boolean(continueNext);
    const modal = document.createElement("div");
    modal.id = "operator-decision-alert-modal";
    modal.className = "fixed inset-0 z-[80] bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-4 transition-opacity";

    let levelUi = {
        cardCls: "bg-amber-50/75 border-amber-200/90",
        iconCls: "bg-amber-100 text-amber-700",
        textCls: "text-amber-700",
        pillCls: "bg-amber-100/90 text-amber-800 border-amber-200",
        eng: "Medium",
        label: "ระดับกลาง"
    };

    if (cleanLevel === "ต่ำ") {
        levelUi = {
            cardCls: "bg-emerald-50/75 border-emerald-200/90",
            iconCls: "bg-emerald-100 text-emerald-700",
            textCls: "text-emerald-700",
            pillCls: "bg-emerald-100/90 text-emerald-800 border-emerald-200",
            eng: "Low",
            label: "ระดับต่ำ"
        };
    } else if (cleanLevel === "สูง") {
        levelUi = {
            cardCls: "bg-rose-50/75 border-rose-200/90",
            iconCls: "bg-rose-100 text-rose-700",
            textCls: "text-rose-700",
            pillCls: "bg-rose-100/90 text-rose-800 border-rose-200",
            eng: "High",
            label: "ระดับสูง"
        };
    }

    const theme = isContinue
        ? {
            pillClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
            dotClass: "bg-emerald-600",
            statusText: "CONTINUE • ดำเนินการทดสอบต่อ",
            iconWrap: "bg-emerald-50 text-emerald-600 ring-4 ring-emerald-50/60",
            headline: `อาสาสมัครเลือก <span class="text-emerald-600">"ดำเนินการทดสอบต่อ"</span>`,
            subtext: "ระบบกำลังดำเนินการกระตุ้นในรอบที่เหลือต่อโดยอัตโนมัติ",
            iconSvg: `<svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4" d="M5 13l4 4L19 7"/></svg>`
        }
        : {
            pillClass: "bg-rose-50 text-rose-700 border-rose-200/80",
            dotClass: "bg-rose-600",
            statusText: "STOP & REST • หยุดพัก",
            iconWrap: "bg-rose-50 text-rose-600 ring-4 ring-rose-50/60",
            headline: `อาสาสมัครเลือก <span class="text-rose-600">"ไม่ทำต่อ (หยุดพัก)"</span>`,
            subtext: "ระบบบันทึกข้อมูลรอบที่ทำไปแล้วเรียบร้อย และแสดงหน้าสรุปผลการทดลองทันที",
            iconSvg: `<svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`
        };

    modal.innerHTML = `
        <div class="w-full max-w-xl rounded-[32px] bg-white p-7 sm:p-8 shadow-[0_32px_90px_-16px_rgba(15,23,42,0.35)] border border-slate-100 space-y-6">
            <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-mono font-bold ${theme.pillClass}">
                    <span class="w-1.5 h-1.5 rounded-full ${theme.dotClass}"></span>
                    ${theme.statusText}
                </span>
                <span class="font-mono text-xs font-bold text-slate-400">${progressLabel}</span>
            </div>

            <div class="text-center space-y-2.5 pt-1">
                <div class="mx-auto w-14 h-14 rounded-2xl ${theme.iconWrap} flex items-center justify-center">
                    ${theme.iconSvg}
                </div>
                <h3 class="text-xl sm:text-2xl font-bold text-slate-900 pt-1">${theme.headline}</h3>
                <p class="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">${theme.subtext}</p>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50/90 border border-slate-200/70 rounded-2xl p-3">
                <div class="rounded-xl border px-4 py-3.5 flex items-center gap-3.5 transition-all ${levelUi.cardCls}">
                    <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${levelUi.iconCls}">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M3 12h4l3-7 4 14 3-7h4"/>
                        </svg>
                    </div>
                    <div class="min-w-0 text-left">
                        <div class="text-xs font-semibold text-slate-500">ผลความล้า (EEG Analysis)</div>
                        <div class="flex items-center gap-2 mt-0.5">
                            <span class="text-base font-extrabold whitespace-nowrap ${levelUi.textCls}">${levelUi.label}</span>
                            <span class="px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${levelUi.pillCls}">${levelUi.eng}</span>
                        </div>
                    </div>
                </div>

                <div class="bg-white rounded-xl border border-slate-200/80 px-4 py-3.5 flex items-center gap-3.5">
                    <div class="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
                        </svg>
                    </div>
                    <div class="min-w-0 text-left">
                        <div class="text-xs font-semibold text-slate-400">คะแนนความล้า (ใจ / ตา)</div>
                        <div class="font-mono text-base font-extrabold text-teal-700 mt-0.5 whitespace-nowrap">${subjectiveScoreText}</div>
                    </div>
                </div>
            </div>

            <button type="button" onclick="document.getElementById('operator-decision-alert-modal').remove()"
                class="w-full py-4 rounded-2xl bg-[#0d1526] hover:bg-slate-800 text-white font-bold text-sm shadow-lg shadow-slate-900/15 transition-all cursor-pointer">
                รับทราบและดำเนินการต่อ
            </button>
        </div>`;

    document.body.appendChild(modal);
}

// =========================================================================
// STAGE 3 SUMMARY RENDERER (SSVEP + ความล้า EEG + อัตราถูก–ผิด — ค่าจริงเท่านั้น)
// =========================================================================
function renderStage3Summary() {
    const subId = state.subject.id || "—";
    const totalTrials = Number(document.getElementById("total-trials-input")?.value) || 60;
    const completedCount = Object.keys(state.completedConditions || {}).length;
    const hasAnyData = completedCount > 0 || Boolean(state.latestBlockResult);

    const latest = state.latestBlockResult || { fatigueLevel: "ไม่มีข้อมูล", fatigueIndexPct: 0, ssvepPct: "0.0" };
    const displayIdxPct = hasAnyData ? Number(latest.fatigueIndexPct || 0).toFixed(1) : "0.0";

    const subBadgeEl = document.getElementById("s3-sub-badge");
    if (subBadgeEl) subBadgeEl.textContent = subId;

    const fCard = document.getElementById("s3-fatigue-card");
    const fBadge = document.getElementById("s3-fatigue-badge");
    const fIcon = document.getElementById("s3-fatigue-icon");
    const fTitle = document.getElementById("s3-fatigue-title");
    const fIdx = document.getElementById("s3-fatigue-idx");

    if (!hasAnyData) {
        fCard.className = "clinical-card border-2 border-slate-200 p-6 flex flex-col justify-between transition-all";
        fBadge.className = "px-2.5 py-0.5 text-xs font-mono font-bold rounded-lg bg-slate-100 text-slate-600 border border-slate-200";
        fIcon.className = "w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500 shrink-0";
        fTitle.textContent = "ยังไม่มีข้อมูลการทดลอง";
        fTitle.className = "text-xl font-bold text-slate-600";
        fIdx.textContent = "0.0%";
        fIdx.className = "font-mono font-bold text-slate-600";
    } else if (latest.fatigueLevel === "ต่ำ") {
        fCard.className = "clinical-card border-2 border-emerald-300 p-6 flex flex-col justify-between transition-all";
        fBadge.className = "px-2.5 py-0.5 text-xs font-mono font-bold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200";
        fIcon.className = "w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0";
        fTitle.textContent = "ความล้าระดับต่ำ (Low)";
        fTitle.className = "text-xl font-bold text-emerald-700";
        fIdx.textContent = `${displayIdxPct}%`;
        fIdx.className = "font-mono font-bold text-emerald-700";
    } else if (latest.fatigueLevel === "สูง") {
        fCard.className = "clinical-card border-2 border-rose-300 p-6 flex flex-col justify-between transition-all";
        fBadge.className = "px-2.5 py-0.5 text-xs font-mono font-bold rounded-lg bg-rose-50 text-rose-700 border border-rose-200";
        fIcon.className = "w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0";
        fTitle.textContent = "ความล้าระดับสูง (High)";
        fTitle.className = "text-xl font-bold text-rose-700";
        fIdx.textContent = `${displayIdxPct}%`;
        fIdx.className = "font-mono font-bold text-rose-700";
    } else {
        fCard.className = "clinical-card border-2 border-amber-300 p-6 flex flex-col justify-between transition-all";
        fBadge.className = "px-2.5 py-0.5 text-xs font-mono font-bold rounded-lg bg-amber-50 text-amber-700 border border-amber-200";
        fIcon.className = "w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0";
        fTitle.textContent = "ความล้าระดับกลาง (Medium)";
        fTitle.className = "text-xl font-bold text-amber-700";
        fIdx.textContent = `${displayIdxPct}%`;
        fIdx.className = "font-mono font-bold text-amber-700";
    }

    const conditionOrder = [
        { pattern: "Checkerboard", freqMode: "single", freqLabel: "Fundamental" },
        { pattern: "Checkerboard", freqMode: "harmonic", freqLabel: "Mixed" },
        { pattern: "Dot 80", freqMode: "single", freqLabel: "Fundamental" },
        { pattern: "Dot 80", freqMode: "harmonic", freqLabel: "Mixed" },
        { pattern: "Dot 160", freqMode: "single", freqLabel: "Fundamental" },
        { pattern: "Dot 160", freqMode: "harmonic", freqLabel: "Mixed" }
    ];

    let sumCorrect = 0;
    let sumTrials = 0;
    state.stage3Rows = [];

    const tbody = document.getElementById("s3-conditions-tbody");
    tbody.innerHTML = conditionOrder.map((c, idx) => {
        const key = `${c.pattern}|${c.freqMode}`;
        const isCompleted = Boolean(state.completedConditions[key]);
        const saved = state.conditionResults[key];

        const usedTrials = isCompleted && saved ? Number(saved.trials || totalTrials) : 0;
        const correct = isCompleted && saved ? Number(saved.correct || 0) : 0;
        const ssvepPct = isCompleted && saved && usedTrials > 0
            ? Number(saved.ssvepPct || ((correct / usedTrials) * 100)).toFixed(1)
            : "0.0";

        if (isCompleted && saved) {
            sumCorrect += correct;
            sumTrials += usedTrials;
        }

        state.stage3Rows.push({
            index: idx + 1,
            pattern: c.pattern,
            freqLabel: c.freqLabel,
            correct,
            trials: usedTrials,
            ssvepPct,
            isCompleted
        });

        const freqTextColor = c.freqMode === "harmonic"
            ? "text-indigo-600 dark:text-indigo-400"
            : "text-sky-600 dark:text-sky-400";

        if (!isCompleted || !saved) {
            return `
                <tr class="bg-slate-50/60 text-slate-400">
                    <td class="py-3.5 px-6 font-mono font-bold">#${idx + 1}</td>
                    <td class="py-3.5 px-4 font-semibold">${c.pattern}</td>
                    <td class="py-3.5 px-4 font-bold text-xs opacity-60 ${freqTextColor}">${c.freqLabel}</td>
                    <td class="py-3.5 px-4 text-center font-mono">0 / 0</td>
                    <td class="py-3.5 px-6 text-right font-mono">0.0%</td>
                </tr>`;
        }

        return `
            <tr class="hover:bg-[#f8fafb] transition-colors">
                <td class="py-3.5 px-6 font-mono font-bold text-slate-500">#${idx + 1}</td>
                <td class="py-3.5 px-4 font-semibold text-slate-700">${c.pattern}</td>
                <td class="py-3.5 px-4 font-bold text-xs ${freqTextColor}">${c.freqLabel}</td>
                <td class="py-3.5 px-4 text-center font-mono font-bold text-[#14283f]">${correct} / ${usedTrials}</td>
                <td class="py-3.5 px-6 text-right font-mono font-bold text-[#087f8c]">${ssvepPct}%</td>
            </tr>`;
    }).join("");

    const sumWrong = Math.max(0, sumTrials - sumCorrect);
    const avgSsvep = sumTrials > 0 ? ((sumCorrect / sumTrials) * 100).toFixed(1) : "0.0";
    const wrongPct = sumTrials > 0 ? (100 - Number(avgSsvep)).toFixed(1) : "0.0";

    const condPillEl = document.getElementById("s3-cond-pill");
    const accEl = document.getElementById("s3-accuracy-pct");
    const fracEl = document.getElementById("s3-correct-fraction");
    const blocksEl = document.getElementById("s3-completed-blocks");
    if (condPillEl) condPillEl.textContent = `${completedCount} Conditions`;
    if (accEl) accEl.textContent = `${avgSsvep}%`;
    if (fracEl) fracEl.textContent = `(${sumCorrect} / ${sumTrials} รอบ)`;
    if (blocksEl) blocksEl.textContent = `${completedCount} / 6 เงื่อนไข`;

    const correctCntEl = document.getElementById("s3-correct-count");
    const wrongCntEl = document.getElementById("s3-wrong-count");
    const correctPillEl = document.getElementById("s3-correct-pct-pill");
    const wrongPillEl = document.getElementById("s3-wrong-pct-pill");
    const correctBarEl = document.getElementById("s3-clf-correct-bar");
    const wrongBarEl = document.getElementById("s3-clf-wrong-bar");
    const totalTrialsTxtEl = document.getElementById("s3-total-trials-txt");

    if (correctCntEl) correctCntEl.innerHTML = `${sumCorrect} <span class="text-xs font-medium text-[#0f766e]">ครั้ง</span>`;
    if (wrongCntEl) wrongCntEl.innerHTML = `${sumWrong} <span class="text-xs font-medium text-[#e11d48]">ครั้ง</span>`;
    if (correctPillEl) correctPillEl.textContent = `${avgSsvep}%`;
    if (wrongPillEl) wrongPillEl.textContent = `${wrongPct}%`;
    if (correctBarEl) correctBarEl.style.width = `${avgSsvep}%`;
    if (wrongBarEl) wrongBarEl.style.width = `${wrongPct}%`;
    if (totalTrialsTxtEl) totalTrialsTxtEl.textContent = `${sumTrials} รอบ`;

    if (isDualScreenActive() && typeof externalSubjectWin.showSubjectFinalSummary === "function") {
        externalSubjectWin.showSubjectFinalSummary({
            subId,
            fatigueLevel: hasAnyData ? latest.fatigueLevel : "ไม่มีข้อมูล",
            displayIdxPct,
            avgSsvep,
            wrongPct,
            sumCorrect,
            sumWrong,
            sumTrials,
            completedCount,
            rows: state.stage3Rows
        });
    }
}

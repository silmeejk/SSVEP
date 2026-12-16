function showToast(message) {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = "pointer-events-auto px-4 py-2.5 rounded-xl bg-white border border-[#bde2e3] text-[#14283f] shadow-lg text-xs font-semibold flex items-center gap-2 transition-all";
    toast.innerHTML = `<span class="w-2 h-2 rounded-full bg-[#087f8c]"></span><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = "0";
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function navigateToStage(stageNum) {
    state.currentStage = stageNum;

    // ซ่อน/แสดง Section ตามขั้นตอน
    document.querySelectorAll(".stage-section").forEach((el, idx) => {
        el.classList.toggle("hidden", idx + 1 !== stageNum);
    });

    // อัปเดตสถานะและล็อกขนาดปุ่มขั้นตอนด้านบนให้คงที่ (!text-sm font-bold)
    [1, 2, 3].forEach(num => {
        const btn = document.getElementById(`step-btn-${num}`);
        if (!btn) return;
        btn.className = (num === stageNum)
            ? "stage-link is-active !text-sm font-bold"
            : "stage-link !text-sm font-bold";
    });

    if (stageNum === 2) {
        if (typeof initEEGCanvas === "function") {
            initEEGCanvas();
        }
        if (typeof renderProtocolMatrix === "function") {
            renderProtocolMatrix();
        }
        if (typeof renderStimulusPreview === "function") {
            renderStimulusPreview();
        }
        if (typeof updateStartButtonRegistrationState === "function") {
            updateStartButtonRegistrationState();
        }
        const eegCanvas = document.getElementById("eeg-canvas");
        if (eegCanvas && typeof MonitorCharts !== "undefined") {
            MonitorCharts.drawEEG(eegCanvas);
        }

    } else if (stageNum === 3) {
        if (typeof renderStage3Summary === "function") {
            renderStage3Summary();
        }
        if (typeof renderAnalyticsCharts === "function") {
            renderAnalyticsCharts();
        }
        if (typeof populateAnalyticsSummary === "function") {
            populateAnalyticsSummary();
        }
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
}

function handleStage1Submit(e) {
    e.preventDefault();
    const newSubId = document.getElementById("sub-id").value.trim();
    const newSubAge = parseInt(document.getElementById("sub-age").value, 10);
    const newSubGender = document.getElementById("sub-gender").value;
    const receiveFeedback = document.getElementById("sub-feedback")?.value !== "false";

    if (!newSubId || !newSubAge || !newSubGender) {
        showToast("กรุณากรอกข้อมูลอาสาสมัครให้ครบถ้วน");
        return;
    }

    const validKeys = ["Checkerboard|single", "Checkerboard|harmonic", "Dot 80|single", "Dot 80|harmonic", "Dot 160|single", "Dot 160|harmonic"];
    const isAlreadyFull = validKeys.every(k => Boolean(state.completedConditions[k]));

    if (state.subject.id !== newSubId || isAlreadyFull) {
        state.completedConditions = {};
        state.conditionResults = {};
        state.trialLogs = [];
        state.currentBlockLogs = [];
        state.fatigueCheckpointLogs = [];
        state.midwayMentalFatigue = null;
        state.finalMentalFatigue = null;
        state.finalEyeFatigue = null;
        state.latestBlockResult = null;
        state.stage3Rows = [];
        state.hasExportedCSV = false;
        clearAutoSavedSession();
        const curEl = document.getElementById("trial-current");
        const barEl = document.getElementById("trial-progress-bar");
        if (curEl) curEl.textContent = "0";
        if (barEl) barEl.style.width = "0%";
        renderClassificationLogUI();
        renderProtocolMatrix();
    }

    state.subject.id = newSubId;
    state.subject.age = newSubAge;
    state.subject.gender = newSubGender;
    state.subject.receiveFeedback = receiveFeedback;

    if (typeof updateStartButtonRegistrationState === "function") {
        updateStartButtonRegistrationState();
    }

    const fbLabel = receiveFeedback ? "รับฟีดแบค" : "ไม่รับฟีดแบค";
    document.getElementById("disp-sub-id").textContent = state.subject.id;
    document.getElementById("disp-sub-meta").textContent = `• ${state.subject.age} ปี • ${state.subject.gender} • ${fbLabel}`;
    showToast(`บันทึกข้อมูลอาสาสมัคร ${state.subject.id} (${fbLabel}) เรียบร้อย`);
    navigateToStage(2);
}

function startNewSubject(forceReset = false) {
    if (!forceReset && !state.hasExportedCSV && Object.keys(state.completedConditions).length > 0) {
        const subId = state.subject.id || "SUB-01";
        showToast(`⚠️ ยังไม่ได้บันทึกข้อมูลของ ${subId} กรุณากด "ส่งออกข้อมูลรวม (.csv)" ก่อน`);
        const warnModal = document.getElementById("unsaved-warning-modal");
        if (warnModal) {
            const subLabel = document.getElementById("unsaved-sub-id-label");
            if (subLabel) subLabel.textContent = subId;
            warnModal.classList.remove("hidden");
        }
        return;
    }

    const warnModal = document.getElementById("unsaved-warning-modal");
    if (warnModal) warnModal.classList.add("hidden");

    if (isDualScreenActive() && typeof externalSubjectWin.hideSubjectFinalSummary === "function") {
        externalSubjectWin.hideSubjectFinalSummary();
    }

    clearAutoSavedSession();
    state.subject = { id: "", age: "", gender: "", receiveFeedback: true };
    state.completedConditions = {};
    state.conditionResults = {};
    state.trialLogs = [];
    state.currentBlockLogs = [];
    state.fatigueCheckpointLogs = [];
    state.midwayMentalFatigue = null;
    state.finalMentalFatigue = null;
    state.finalEyeFatigue = null;
    state.latestBlockResult = null;
    state.stage3Rows = [];
    state.hasExportedCSV = false;

    const subIdInput = document.getElementById("sub-id");
    const subAgeInput = document.getElementById("sub-age");
    const subGenderInput = document.getElementById("sub-gender");
    const subFeedbackInput = document.getElementById("sub-feedback");
    if (subIdInput) subIdInput.value = "SUB-";
    if (subAgeInput) subAgeInput.value = "";
    if (subGenderInput) subGenderInput.value = "";
    if (subFeedbackInput) subFeedbackInput.value = "";

    document.getElementById("disp-sub-id").textContent = "ยังไม่ระบุ";
    document.getElementById("disp-sub-meta").textContent = "";
    document.getElementById("trial-current").textContent = "0";
    document.getElementById("trial-progress-bar").style.width = "0%";
    renderClassificationLogUI();
    renderProtocolMatrix();

    // ล็อกปุ่มเริ่มการกระตุ้นอีกครั้งเมื่อล้างข้อมูลอาสาสมัคร
    if (typeof updateStartButtonRegistrationState === "function") {
        updateStartButtonRegistrationState();
    }

    navigateToStage(1);
}

async function exportAndProceedNewSubject() {
    const warnModal = document.getElementById("unsaved-warning-modal");
    if (warnModal) warnModal.classList.add("hidden");
    await exportSessionCSV(false);
    if (state.hasExportedCSV) {
        startNewSubject(true);
    }
}

function closeUnsavedWarningModal() {
    const warnModal = document.getElementById("unsaved-warning-modal");
    if (warnModal) warnModal.classList.add("hidden");
}

function mountAppComponents() {
    const mainContainer = document.getElementById("app-main-container");
    const modalsContainer = document.getElementById("app-modals-container");

    if (mainContainer) {
        mainContainer.innerHTML = [
            Stage1Component.render(),
            Stage2Component.render(),
            Stage3Component.render()
        ].join("\n");
    }

    if (modalsContainer) {
        modalsContainer.innerHTML = ModalsComponent.render();
    }
}

// =========================================================================
// DARK MODE CONTROLLER
// =========================================================================
function applyTheme(isDark) {
    document.documentElement.classList.toggle("dark", isDark);
    document.body.classList.toggle("dark", isDark); // เผื่อ CSS เดิมอ้างอิง body.dark
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light"); // เผื่อใช้ data-theme
    localStorage.setItem("ssvep_theme", isDark ? "dark" : "light");

    const btn = document.getElementById("btn-toggle-darkmode");
    if (btn) {
        btn.innerHTML = isDark
            ? `<svg class="w-4 h-4 text-amber-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 3.43l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
               </svg><span class="whitespace-nowrap">Light Mode</span>`
            : `<svg class="w-4 h-4 text-slate-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
               </svg><span class="whitespace-nowrap">Dark Mode</span>`;
    }

    const eegCanvas = document.getElementById("eeg-canvas");
    if (eegCanvas && typeof MonitorCharts !== "undefined") {
        MonitorCharts.drawEEG(eegCanvas);
    }

    if (typeof externalSubjectWin !== "undefined" && externalSubjectWin && !externalSubjectWin.closed) {
        externalSubjectWin.document.documentElement.classList.toggle("dark", isDark);
    }
}

function toggleDarkMode() {
    const isCurrentlyDark = document.documentElement.classList.contains("dark");
    applyTheme(!isCurrentlyDark);
}

function initDarkModeButton() {
    const savedTheme = localStorage.getItem("ssvep_theme");
    const isDark = savedTheme === "dark";

    const headerInner = document.querySelector(".header-inner") || document.querySelector("header") || document.body;
    if (!document.getElementById("btn-toggle-darkmode")) {
        const btn = document.createElement("button");
        btn.id = "btn-toggle-darkmode";
        btn.type = "button";
        btn.onclick = toggleDarkMode;
        btn.className = "ml-2 shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all cursor-pointer shadow-2xs";

        if (headerInner === document.body) {
            btn.style.cssText = "position:fixed;top:14px;right:16px;z-index:999;";
        }
        headerInner.appendChild(btn);
    }

    applyTheme(isDark);
}

window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeUserPOVFullscreen();
});

document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) {
        const modal = document.getElementById("user-pov-modal");
        if (modal) modal.classList.add("hidden");
    }
});

window.addEventListener("DOMContentLoaded", () => {
    mountAppComponents();
    initDarkModeButton();
    clearAutoSavedSession();

    try { selectPattern(state.config.pattern || "Checkerboard"); } catch (e) { console.error(e); }
    try { setFreqMode(state.config.freqMode || "single"); } catch (e) { console.error(e); }
    try { regenerateBalancedQueue(); } catch (e) { console.error(e); }
    try { renderProtocolMatrix(); } catch (e) { console.error(e); }

    // ล็อกปุ่มเริ่มการกระตุ้นทันทีตอนเปิดหน้าเว็บครั้งแรก
    if (typeof updateStartButtonRegistrationState === "function") {
        updateStartButtonRegistrationState();
    }

    try { updateTimingSummary(); } catch (e) { console.error(e); }
    try { renderClassificationLogUI(); } catch (e) { console.error(e); }
    try { renderAllStimulusCanvases(); } catch (e) { console.error(e); }
    try { connectLiveStreams(); } catch (e) { console.error(e); }
    try { startDemoEEGLoop(); } catch (e) { console.error(e); }

    const eegCanvas = document.getElementById("eeg-canvas");
    if (eegCanvas && typeof MonitorCharts !== "undefined") {
        MonitorCharts.drawEEG(eegCanvas);
    }
});

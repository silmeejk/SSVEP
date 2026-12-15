let externalSubjectWin = null;
let cachedSecondBounds = null;
let currentRenderState = { phase: "IDLE", isRunning: false };
window.currentRenderState = currentRenderState;

const dualScreenChannel = typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("ssvep_bci_dual_screen")
    : null;

function isDualScreenActive() {
    return Boolean(externalSubjectWin && !externalSubjectWin.closed);
}

async function cacheSecondScreenBounds() {
    try {
        if ("getScreenDetails" in window) {
            const details = await window.getScreenDetails();
            const extScreen = details.screens.find(s => s !== details.currentScreen);
            if (extScreen) {
                cachedSecondBounds = {
                    availLeft: extScreen.availLeft,
                    availTop: extScreen.availTop,
                    availWidth: extScreen.availWidth,
                    availHeight: extScreen.availHeight
                };
            }
        }
    } catch (e) { }
}

function closeUserPOVFullscreen() {
    const modal = document.getElementById("user-pov-modal");
    if (modal) modal.classList.add("hidden");
    if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => { });
    }
}

function openUserPOVFullscreen() {
    const modal = document.getElementById("user-pov-modal");
    if (!modal) return;
    modal.classList.remove("hidden");
    if (!document.fullscreenElement && modal.requestFullscreen) {
        modal.requestFullscreen().catch(() => { });
    }
    renderAllStimulusCanvases();
}

function renderAllStimulusCanvases() {
    window.currentRenderState = currentRenderState;

    const previewCanvas = document.getElementById("stim-preview-canvas");
    if (previewCanvas && typeof StimulusEngine !== "undefined") {
        StimulusEngine.renderFrame(previewCanvas.getContext("2d"), previewCanvas.width, previewCanvas.height, currentRenderState);
    }

    const povModal = document.getElementById("user-pov-modal");
    const povCanvas = document.getElementById("user-pov-canvas");
    if (povModal && !povModal.classList.contains("hidden") && povCanvas && typeof StimulusEngine !== "undefined") {
        StimulusEngine.renderFrame(povCanvas.getContext("2d"), povCanvas.width, povCanvas.height, currentRenderState);
    }

    if (dualScreenChannel) {
        try {
            dualScreenChannel.postMessage(currentRenderState);
        } catch (e) { }
    }

    if (isDualScreenActive() && typeof externalSubjectWin.updateSubjectRenderState === "function") {
        try {
            externalSubjectWin.updateSubjectRenderState(currentRenderState);
        } catch (e) { }
    }
}

function openExternalSubjectMonitor(keepRunningState = false) {
    if (state.isRunning && !keepRunningState) {
        pauseExperiment();
    }
    closeUserPOVFullscreen();

    if (!keepRunningState) {
        state.isRunning = false;
        window.isExperimentRunning = false;
        currentRenderState = { phase: "IDLE", isRunning: false };
        window.currentRenderState = currentRenderState;
    }

    const isDark = document.documentElement.classList.contains("dark");

    if (externalSubjectWin && !externalSubjectWin.closed) {
        externalSubjectWin.document.documentElement.classList.toggle("dark", isDark);
        externalSubjectWin.focus();
        if (typeof externalSubjectWin.enterSubjectFullscreen === "function") {
            externalSubjectWin.enterSubjectFullscreen();
        }
        renderAllStimulusCanvases();
        return;
    }

    const targetLeft = cachedSecondBounds ? cachedSecondBounds.availLeft : ((window.screen.availLeft || 0) + 120);
    const targetTop = cachedSecondBounds ? cachedSecondBounds.availTop : ((window.screen.availTop || 0) + 80);
    const targetW = cachedSecondBounds ? cachedSecondBounds.availWidth : Math.min(1280, window.screen.availWidth - 160);
    const targetH = cachedSecondBounds ? cachedSecondBounds.availHeight : Math.min(800, window.screen.availHeight - 140);

    const features = `popup=yes,toolbar=no,location=no,status=no,menubar=no,scrollbars=no,resizable=yes,left=${targetLeft},top=${targetTop},width=${targetW},height=${targetH}`;
    externalSubjectWin = window.open("subject_display.html?v=6", "SubjectStimulusWindow", features);

    if (!externalSubjectWin) {
        return showToast("เบราว์เซอร์บล็อก Pop-up กรุณาอนุญาต Pop-up");
    }

    try {
        externalSubjectWin.document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => { });
    } catch (e) { }

    externalSubjectWin.addEventListener("load", () => {
        const currentDark = document.documentElement.classList.contains("dark");
        externalSubjectWin.document.documentElement.classList.toggle("dark", currentDark);

        if (typeof externalSubjectWin.enterSubjectFullscreen === "function") {
            externalSubjectWin.enterSubjectFullscreen();
        }
        renderAllStimulusCanvases();
    });

    const badge = document.getElementById("dual-screen-badge");
    const dot = document.getElementById("dual-screen-dot");
    const text = document.getElementById("dual-screen-text");
    if (badge && dot && text) {
        badge.className = "inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs";
        dot.className = "w-2 h-2 rounded-full bg-emerald-500 pulse-live";
        text.textContent = "เปิดจอที่ 2 แล้ว";
        text.className = "font-bold text-emerald-700";
    }

    externalSubjectWin.addEventListener("beforeunload", () => {
        if (badge && dot && text) {
            badge.className = "inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#f8fafb] border border-[#e2eaf0] text-xs";
            dot.className = "w-2 h-2 rounded-full bg-slate-300";
            text.textContent = "ยังไม่เปิด";
            text.className = "font-semibold text-slate-600";
        }
        externalSubjectWin = null;
    });

    cacheSecondScreenBounds();
}
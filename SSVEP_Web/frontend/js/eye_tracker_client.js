/**
 * ระบบตรวจจับดวงตาด้วย Webcam + MediaPipe FaceMesh และคำนวณค่า PERCLOS (0.00 - 1.00)
 * รองรับช่วง Warm-up Delay 30 วินาทีแรก, ระบบ Auto-Zoom เกาะตามใบหน้า และสรุปพฤติกรรมดวงตาเด่นราย Trial
 */

window.latestPerclosResult = {
    perclos: 0.0,
    vigilanceLevel: "High Vigilance",
    isWarmup: true,
    warmupRemainingSec: 30,
    detectionRatePct: 0,
    eyeState: "Fixation",
    closedDurationSec: 0,
    totalWindowSec: 0
};

const EyeTrackerClient = {
    selectedDeviceId: "",
    isCamRunning: false,
    mediaStream: null,
    faceMesh: null,
    rafId: null,

    // ตั้งค่า Auto-Zoom ติดตามใบหน้า
    zoomFactor: 1.8,
    smoothCenterX: 0.5,
    smoothCenterY: 0.45,
    latestLandmarks: null,

    warmupDurationMs: 30000,   // ดีเลย์ปรับฐานข้อมูล 30 วินาทีแรก
    sessionStartTimeMs: null,  // เวลาที่เริ่มเปิดกล้อง
    windowDurationMs: 60000,
    eyeStateHistory: [],
    perclosSlidingBuffer: [],
    smoothingSamples: 20,

    // บันทึกพฤติกรรมดวงตาเฉพาะช่วงที่ตัวกระตุ้นแสดง (Flicker Phase)
    isTrackingTrial: false,
    trialEyeSamples: [],

    lastFrameTimeMs: null,
    closedSinceMs: null,
    prevIrisPos: null,
    lastEar: 0.30,
    earThreshold: 0.21,

    resetMetrics() {
        this.sessionStartTimeMs = Date.now();
        this.eyeStateHistory = [];
        this.perclosSlidingBuffer = [];
        this.isTrackingTrial = false;
        this.trialEyeSamples = [];
        this.lastFrameTimeMs = null;
        this.closedSinceMs = null;
        this.prevIrisPos = null;
        this.earThreshold = 0.21;
        this.smoothCenterX = 0.5;
        this.smoothCenterY = 0.45;
        this.latestLandmarks = null;
    },

    startTrialTracking() {
        this.isTrackingTrial = true;
        this.trialEyeSamples = [];
    },

    finishTrialTracking() {
        this.isTrackingTrial = false;
        const samples = this.trialEyeSamples.filter(s => s.detected);
        this.trialEyeSamples = [];

        const latest = window.latestPerclosResult || {
            perclos: 0.0,
            vigilanceLevel: "High Vigilance",
            eyeState: "Fixation"
        };

        if (samples.length === 0) {
            return {
                perclos: Number(latest.perclos || 0).toFixed(4),
                vigilanceLevel: latest.vigilanceLevel || "High Vigilance",
                eyeState: latest.eyeState || "Fixation"
            };
        }

        // หากมีหลับตานาน (CLOS) เกิดขึ้นระหว่างตัวกระตุ้น ให้รายงานเป็น CLOS ทันที
        const hasClos = samples.some(s => s.state === "CLOS");
        if (hasClos) {
            return {
                perclos: Number(latest.perclos || 0).toFixed(4),
                vigilanceLevel: latest.vigilanceLevel || "High Vigilance",
                eyeState: "CLOS"
            };
        }

        // หาพฤติกรรมที่ใช้เวลานานที่สุดตลอดช่วงตัวกระตุ้น (Fixation / Saccade / Blink)
        const durations = { Fixation: 0, Saccade: 0, Blink: 0, CLOS: 0 };
        for (const s of samples) {
            durations[s.state] = (durations[s.state] || 0) + (s.dtMs || 33);
        }

        let dominantState = "Fixation";
        let maxDur = -1;
        for (const [st, dur] of Object.entries(durations)) {
            if (dur > maxDur) {
                maxDur = dur;
                dominantState = st;
            }
        }

        return {
            perclos: Number(latest.perclos || 0).toFixed(4),
            vigilanceLevel: latest.vigilanceLevel || "High Vigilance",
            eyeState: dominantState
        };
    },

    getWarmupStatus(nowMs = Date.now()) {
        if (!this.sessionStartTimeMs) {
            return { isWarmup: true, remainingSec: Math.ceil(this.warmupDurationMs / 1000) };
        }
        const elapsedMs = nowMs - this.sessionStartTimeMs;
        if (elapsedMs < this.warmupDurationMs) {
            return {
                isWarmup: true,
                remainingSec: Math.max(1, Math.ceil((this.warmupDurationMs - elapsedMs) / 1000))
            };
        }
        return { isWarmup: false, remainingSec: 0 };
    },

    /**
     * ลบ/ซ่อนปุ่ม HuskyLens 2 และข้อความสูตร PERCLOS ออกจากหน้าเว็บ
     */
    cleanupLegacyUI() {
        const btnHusky = document.getElementById("cam-src-huskylens");
        if (btnHusky) btnHusky.remove();

        const btnHuskyMp = document.getElementById("cam-src-huskylens-mp");
        if (btnHuskyMp) btnHuskyMp.remove();

        const localWrap = document.getElementById("local-camera-picker-wrap");
        if (localWrap) localWrap.classList.remove("hidden");

        const allTextNodes = document.querySelectorAll("p, span, div, small");
        allTextNodes.forEach((el) => {
            if (el.children.length === 0) {
                const txt = (el.textContent || "").trim();
                if (
                    txt.includes("Blink + Fixation + Saccade + CLOS") ||
                    txt.includes("PERCLOS = (Blink + CLOS)")
                ) {
                    el.remove();
                }
            }
        });
    },

    initAutoDeviceDetection() {
        this.cleanupLegacyUI();

        if (navigator.mediaDevices && "ondevicechange" in navigator.mediaDevices) {
            navigator.mediaDevices.ondevicechange = async () => {
                await this.refreshCameraDevices(true);
            };
        }

        this.checkDualScreenStatus();
        window.addEventListener("resize", () => this.checkDualScreenStatus());
        if (window.screen && "onchange" in window.screen) {
            window.screen.onchange = () => this.checkDualScreenStatus();
        }
    },

    async refreshCameraDevices(autoSelectExternal = false) {
        const selectEl = document.getElementById("camera-device-select");
        if (!selectEl || !navigator.mediaDevices?.enumerateDevices) return;

        try {
            let tempStream = null;
            if (!this.isCamRunning) {
                tempStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }).catch(() => null);
            }
            const devices = await navigator.mediaDevices.enumerateDevices();
            if (tempStream) {
                tempStream.getTracks().forEach(t => t.stop());
            }

            const videoInputs = devices.filter(d => d.kind === "videoinput");
            selectEl.innerHTML = "";

            if (videoInputs.length === 0) {
                selectEl.innerHTML = `<option value="">ไม่พบกล้องในเครื่อง</option>`;
                return;
            }

            if (autoSelectExternal && videoInputs.length > 1) {
                const externalCam = videoInputs.find(c => !/integrated|built-in|facetime/i.test(c.label));
                if (externalCam && externalCam.deviceId !== this.selectedDeviceId) {
                    this.selectedDeviceId = externalCam.deviceId;
                    if (typeof showToast === "function") {
                        showToast(`ตรวจพบกล้องภายนอก: ${externalCam.label || "USB Camera"}`);
                    }
                    if (this.isCamRunning) {
                        await this.onCameraDeviceChange(externalCam.deviceId);
                        return;
                    }
                }
            }

            const stillExists = videoInputs.some(c => c.deviceId === this.selectedDeviceId);
            if (!stillExists) {
                const preferred = videoInputs.find(c => !/integrated|built-in|facetime/i.test(c.label)) || videoInputs[0];
                this.selectedDeviceId = preferred.deviceId;
            }

            videoInputs.forEach((cam, idx) => {
                const opt = document.createElement("option");
                opt.value = cam.deviceId;
                const isBuiltIn = /integrated|built-in|facetime/i.test(cam.label);
                const prefix = isBuiltIn ? "[ในเครื่อง] " : "[USB ภายนอก] ";
                opt.textContent = cam.label ? `${prefix}${cam.label}` : `Camera ${idx + 1}`;
                if (cam.deviceId === this.selectedDeviceId) {
                    opt.selected = true;
                }
                selectEl.appendChild(opt);
            });
        } catch (err) {
            console.warn("[Camera] ไม่สามารถดึงรายชื่อกล้องได้:", err);
            selectEl.innerHTML = `<option value="">ไม่สามารถอ่านรายชื่อกล้อง</option>`;
        }
    },

    checkDualScreenStatus() {
        const dotEl = document.getElementById("dual-screen-dot");
        const textEl = document.getElementById("dual-screen-text");
        if (!dotEl || !textEl) return;

        const hasSecondScreen = Boolean(window.screen?.isExtended);
        if (hasSecondScreen) {
            dotEl.className = "w-2 h-2 rounded-full bg-emerald-500 animate-pulse";
            textEl.textContent = "ตรวจพบจอที่ 2 พร้อมใช้งาน";
            textEl.className = "font-semibold text-emerald-700";
        } else {
            dotEl.className = "w-2 h-2 rounded-full bg-amber-400";
            textEl.textContent = "ต่อ 1 จอ (เปิดหน้าต่างแยกได้)";
            textEl.className = "font-semibold text-slate-600";
        }
    },

    async onCameraDeviceChange(deviceId) {
        this.selectedDeviceId = deviceId;
        if (this.isCamRunning) {
            const videoEl = document.getElementById("eye-webcam-video");
            const canvasEl = document.getElementById("eye-overlay-canvas");
            const btnEl = document.getElementById("btn-toggle-eye-cam");
            this.stopCamera(videoEl, canvasEl, btnEl);
            await this.toggleRealWebcam(videoEl, canvasEl, btnEl);
        }
    },

    stopCamera(videoEl, canvasEl, btnEl) {
        this.isCamRunning = false;
        this.sessionStartTimeMs = null;
        this.isTrackingTrial = false;
        this.trialEyeSamples = [];
        this.latestLandmarks = null;

        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        if (this.mediaStream) {
            this.mediaStream.getTracks().forEach(track => track.stop());
            this.mediaStream = null;
        }
        if (videoEl) {
            videoEl.srcObject = null;
            videoEl.classList.add("hidden");
        }
        if (canvasEl) {
            const ctx = canvasEl.getContext("2d");
            ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        }
        if (btnEl) {
            btnEl.className = "px-4 py-1.5 rounded-xl bg-[#087f8c] hover:bg-[#076875] text-white text-xs font-bold transition-all cursor-pointer shrink-0";
            btnEl.textContent = "เปิดกล้อง (MediaPipe)";
        }

        this.updateEyeMetricsUI({
            perclos: 0.0,
            detected: false,
            eyeState: "Fixation",
            ear: 0.30,
            latencyMs: 0,
            detectionRatePct: 0,
            closedSec: 0,
            totalSec: 0,
            sourceLabel: "ปิดกล้องแล้ว"
        });
    },

    async toggleRealWebcam(videoEl, canvasEl, btnEl) {
        if (this.isCamRunning) {
            this.stopCamera(videoEl, canvasEl, btnEl);
            return;
        }

        this.resetMetrics();
        await this.startLocalMediaPipeCamera(videoEl, canvasEl, btnEl);
    },

    async initBrowserFaceMesh(canvasEl, sourceLabel) {
        if (typeof FaceMesh === "undefined") return false;
        if (!this.faceMesh) {
            this.faceMesh = new FaceMesh({
                locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
            });
            this.faceMesh.setOptions({
                maxNumFaces: 1,
                refineLandmarks: true,
                minDetectionConfidence: 0.45,
                minTrackingConfidence: 0.45
            });
        }
        this.faceMesh.onResults((results) => {
            this.onFaceMeshResults(results, canvasEl, sourceLabel);
        });
        return true;
    },

    async startLocalMediaPipeCamera(videoEl, canvasEl, btnEl) {
        if (!navigator.mediaDevices?.getUserMedia) {
            if (typeof showToast === "function") showToast("เบราว์เซอร์นี้ไม่รองรับการเข้าถึงกล้อง");
            return;
        }

        try {
            const constraints = this.selectedDeviceId
                ? { deviceId: { exact: this.selectedDeviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
                : { width: { ideal: 640 }, height: { ideal: 480 } };

            this.mediaStream = await navigator.mediaDevices.getUserMedia({
                video: constraints,
                audio: false
            });

            if (videoEl) {
                // ซ่อน video element และให้ canvas วาดภาพซูม + จุด Landmarks ร่วมกันเพื่อไม่ให้จุดลอย
                videoEl.classList.add("hidden");
                videoEl.srcObject = this.mediaStream;
                await videoEl.play();
            }

            const activeTrack = this.mediaStream.getVideoTracks()[0];
            if (activeTrack && activeTrack.getSettings().deviceId) {
                this.selectedDeviceId = activeTrack.getSettings().deviceId;
                const selectEl = document.getElementById("camera-device-select");
                if (selectEl) selectEl.value = this.selectedDeviceId;
            }

            this.isCamRunning = true;
            this.resetMetrics();

            if (btnEl) {
                btnEl.textContent = "ปิดกล้อง (MediaPipe)";
                btnEl.className = "px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all cursor-pointer shrink-0";
            }

            const camLabel = activeTrack?.label || "Webcam + MediaPipe";
            await this.initBrowserFaceMesh(canvasEl, camLabel);

            const processLoop = async () => {
                if (!this.isCamRunning) return;
                if (videoEl && videoEl.readyState >= 2) {
                    if (this.faceMesh) {
                        await this.faceMesh.send({ image: videoEl }).catch(() => { });
                    } else {
                        this.renderZoomedFrameAndLandmarks(videoEl, canvasEl, null, false);
                        const stats = this.recordEyeBehavior(false, false, null, 0.30);
                        this.updateEyeMetricsUI({
                            ...stats,
                            detected: false,
                            ear: 0.30,
                            latencyMs: 12,
                            sourceLabel: camLabel
                        });
                    }
                }
                this.rafId = requestAnimationFrame(processLoop);
            };
            this.rafId = requestAnimationFrame(processLoop);
        } catch (err) {
            console.error("[Camera] เปิดกล้องไม่สำเร็จ:", err);
            if (typeof showToast === "function") {
                showToast("ไม่สามารถเปิดกล้องได้ กรุณาตรวจสอบสิทธิ์หรือเลือกกล้องตัวอื่น");
            }
        }
    },

    /**
     * วาดภาพวิดีโอแบบ Auto-Zoom เกาะตามใบหน้า พร้อมวาดจุด Landmarks ดวงตาลงบน Canvas ผืนเดียวกัน
     * เพื่อป้องกันปัญหาจุดลอยหรือสัดส่วนเหลื่อมกับแท็ก <video>
     */
    renderZoomedFrameAndLandmarks(videoEl, canvasEl, landmarks, isClosed) {
        if (!videoEl || !canvasEl || videoEl.readyState < 2) return;

        const dpr = window.devicePixelRatio || 1;
        const rect = canvasEl.getBoundingClientRect();
        const targetW = Math.max(1, Math.round(rect.width * dpr));
        const targetH = Math.max(1, Math.round(rect.height * dpr));

        if (canvasEl.width !== targetW || canvasEl.height !== targetH) {
            canvasEl.width = targetW;
            canvasEl.height = targetH;
        }

        const ctx = canvasEl.getContext("2d");
        const vw = videoEl.videoWidth || 640;
        const vh = videoEl.videoHeight || 480;

        // 1. คำนวณจุดกึ่งกลางระหว่างดวงตาทั้งสองข้างเพื่อเลื่อนกล้องตามแบบนุ่มนวล
        if (landmarks && landmarks.length > 263) {
            const leftEye = landmarks[33];
            const rightEye = landmarks[263];
            const targetX = (leftEye.x + rightEye.x) / 2;
            const targetY = (leftEye.y + rightEye.y) / 2;

            this.smoothCenterX += (targetX - this.smoothCenterX) * 0.16;
            this.smoothCenterY += (targetY - this.smoothCenterY) * 0.16;
        } else {
            this.smoothCenterX += (0.5 - this.smoothCenterX) * 0.08;
            this.smoothCenterY += (0.45 - this.smoothCenterY) * 0.08;
        }

        // 2. คำนวณกรอบตัดภาพ (Crop) ให้ตรงสัดส่วนกล่อง Canvas และซูมเข้าตาม zoomFactor
        const canvasAspect = targetW / targetH;
        const videoAspect = vw / vh;

        let baseCropW = vw;
        let baseCropH = vh;
        if (videoAspect > canvasAspect) {
            baseCropW = vh * canvasAspect;
        } else {
            baseCropH = vw / canvasAspect;
        }

        const cropW = baseCropW / this.zoomFactor;
        const cropH = baseCropH / this.zoomFactor;

        let sx = (this.smoothCenterX * vw) - (cropW / 2);
        let sy = (this.smoothCenterY * vh) - (cropH / 2);
        sx = Math.max(0, Math.min(vw - cropW, sx));
        sy = Math.max(0, Math.min(vh - cropH, sy));

        ctx.save();
        ctx.clearRect(0, 0, targetW, targetH);

        // 3. วาดภาพวิดีโอแบบ Mirror (กลับซ้าย-ขวา) ลงบน Canvas
        ctx.save();
        ctx.translate(targetW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(videoEl, sx, sy, cropW, cropH, 0, 0, targetW, targetH);
        ctx.restore();

        // 4. วาดจุด Landmarks ของดวงตาด้วยสูตรแปลงพิกัดชุดเดียวกัน
        if (landmarks && landmarks.length > 468) {
            const mapPoint = (pt) => {
                const px = pt.x * vw;
                const py = pt.y * vh;
                const normX = (px - sx) / cropW;
                const normY = (py - sy) / cropH;
                return {
                    x: (1 - normX) * targetW,
                    y: normY * targetH
                };
            };

            const leftEyeIdx = [33, 160, 158, 133, 153, 144];
            const rightEyeIdx = [362, 385, 387, 263, 373, 380];
            const eyeColor = isClosed ? "#f43f5e" : "#10b981";

            const drawEyeContour = (indices) => {
                const pts = indices.map(i => landmarks[i]).filter(Boolean).map(mapPoint);
                if (pts.length === 0) return;

                ctx.save();
                ctx.strokeStyle = eyeColor;
                ctx.lineWidth = 1.8 * dpr;
                ctx.beginPath();
                pts.forEach((p, idx) => {
                    if (idx === 0) ctx.moveTo(p.x, p.y);
                    else ctx.lineTo(p.x, p.y);
                });
                ctx.closePath();
                ctx.stroke();

                ctx.fillStyle = eyeColor;
                pts.forEach(p => {
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, 2.4 * dpr, 0, Math.PI * 2);
                    ctx.fill();
                });
                ctx.restore();
            };

            drawEyeContour(leftEyeIdx);
            drawEyeContour(rightEyeIdx);

            // วาดจุดกึ่งกลางม่านตา (Iris)
            [468, 473].forEach(irisIdx => {
                const irisPt = landmarks[irisIdx];
                if (!irisPt) return;
                const p = mapPoint(irisPt);
                ctx.save();
                ctx.strokeStyle = "#38bdf8";
                ctx.lineWidth = 1.6 * dpr;
                ctx.beginPath();
                ctx.arc(p.x, p.y, 4 * dpr, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            });
        }

        ctx.restore();
    },

    onFaceMeshResults(results, canvasEl, sourceLabel = "Webcam + MediaPipe") {
        if (!canvasEl) return;
        const videoEl = document.getElementById("eye-webcam-video");
        const landmarks = results?.multiFaceLandmarks?.[0];

        if (!landmarks) {
            this.latestLandmarks = null;
            this.renderZoomedFrameAndLandmarks(videoEl, canvasEl, null, false);
            const stats = this.recordEyeBehavior(false, false, null, this.lastEar);
            this.updateEyeMetricsUI({
                ...stats,
                detected: false,
                ear: this.lastEar,
                latencyMs: 14,
                sourceLabel
            });
            return;
        }

        this.latestLandmarks = landmarks;
        const leftEyeIdx = [33, 160, 158, 133, 153, 144];
        const rightEyeIdx = [362, 385, 387, 263, 373, 380];

        const leftEAR = this.calculateEAR(landmarks, leftEyeIdx);
        const rightEAR = this.calculateEAR(landmarks, rightEyeIdx);
        const avgEAR = (leftEAR + rightEAR) / 2.0;
        this.lastEar = avgEAR;

        const leftIris = landmarks[468] || landmarks[159];
        const rightIris = landmarks[473] || landmarks[386];
        const irisCenter = (leftIris && rightIris)
            ? { x: (leftIris.x + rightIris.x) / 2, y: (leftIris.y + rightIris.y) / 2 }
            : null;

        const isClosed = avgEAR < this.earThreshold;
        const stats = this.recordEyeBehavior(true, isClosed, irisCenter, avgEAR);

        // วาดภาพซูม + เส้นกรอบตาลงบน Canvas เดียวกัน
        this.renderZoomedFrameAndLandmarks(videoEl, canvasEl, landmarks, isClosed);

        this.updateEyeMetricsUI({
            ...stats,
            detected: true,
            ear: avgEAR,
            latencyMs: 14,
            sourceLabel
        });
    },

    calculateEAR(lm, idx) {
        const dist = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);
        const v1 = dist(idx[1], idx[5]);
        const v2 = dist(idx[2], idx[4]);
        const h = dist(idx[0], idx[3]);
        return h > 0 ? (v1 + v2) / (2.0 * h) : 0.30;
    },

    recordEyeBehavior(detected, isClosed, irisPos, ear) {
        const now = Date.now();
        if (this.sessionStartTimeMs === null) {
            this.sessionStartTimeMs = now;
        }

        const dtMs = this.lastFrameTimeMs === null
            ? 33.0
            : Math.max(1.0, Math.min(500.0, now - this.lastFrameTimeMs));
        this.lastFrameTimeMs = now;

        let eyeState = "Fixation";
        if (detected) {
            if (isClosed) {
                if (this.closedSinceMs === null) {
                    this.closedSinceMs = now;
                }
                const closedDurationMs = now - this.closedSinceMs;
                eyeState = closedDurationMs >= 400 ? "CLOS" : "Blink";
            } else {
                this.closedSinceMs = null;
                if (irisPos && this.prevIrisPos) {
                    const distNorm = Math.hypot(irisPos.x - this.prevIrisPos.x, irisPos.y - this.prevIrisPos.y);
                    const angularVelNorm = distNorm / (dtMs / 1000.0);
                    eyeState = angularVelNorm > 0.18 ? "Saccade" : "Fixation";
                }
                if (irisPos) {
                    this.prevIrisPos = { x: irisPos.x, y: irisPos.y };
                }
            }
        } else {
            this.closedSinceMs = null;
            this.prevIrisPos = null;
        }

        if (this.isTrackingTrial) {
            this.trialEyeSamples.push({ dtMs, state: eyeState, detected });
        }

        this.eyeStateHistory.push({
            t: now,
            dtMs,
            state: eyeState,
            detected,
            ear
        });

        const cutoff = now - this.windowDurationMs;
        while (this.eyeStateHistory.length > 0 && this.eyeStateHistory[0].t < cutoff) {
            this.eyeStateHistory.shift();
        }

        const totalFrames = this.eyeStateHistory.length;
        const detectedSamples = this.eyeStateHistory.filter(s => s.detected);
        const detectionRatePct = totalFrames > 0 ? (detectedSamples.length / totalFrames) * 100 : 0;

        let blinkMs = 0;
        let closMs = 0;
        let fixationMs = 0;
        let saccadeMs = 0;

        for (const s of detectedSamples) {
            if (s.state === "Blink") blinkMs += s.dtMs;
            else if (s.state === "CLOS") closMs += s.dtMs;
            else if (s.state === "Fixation") fixationMs += s.dtMs;
            else if (s.state === "Saccade") saccadeMs += s.dtMs;
        }

        const numeratorMs = blinkMs + closMs;
        const denominatorMs = blinkMs + fixationMs + saccadeMs + closMs;
        const rawPerclos = denominatorMs > 0 ? (numeratorMs / denominatorMs) : 0.0;

        this.perclosSlidingBuffer.push(rawPerclos);
        if (this.perclosSlidingBuffer.length > this.smoothingSamples) {
            this.perclosSlidingBuffer.shift();
        }
        const smoothedPerclos = this.perclosSlidingBuffer.reduce((a, b) => a + b, 0) / this.perclosSlidingBuffer.length;

        const warmup = this.getWarmupStatus(now);
        const effectivePerclos = warmup.isWarmup ? 0.0 : smoothedPerclos;

        return {
            perclos: effectivePerclos,
            eyeState,
            detectionRatePct,
            closedSec: numeratorMs / 1000.0,
            totalSec: denominatorMs / 1000.0,
            isWarmup: warmup.isWarmup,
            warmupRemainingSec: warmup.remainingSec
        };
    },

    updateEyeMetricsUI({
        perclos,
        detected,
        eyeState = "Fixation",
        ear,
        latencyMs,
        detectionRatePct,
        closedSec = 0,
        totalSec = 0,
        sourceLabel
    }) {
        const warmup = this.isCamRunning ? this.getWarmupStatus() : { isWarmup: false, remainingSec: 0 };
        const clamped = warmup.isWarmup ? 0.0 : Math.max(0, Math.min(1, Number(perclos) || 0));
        const pct = clamped * 100;

        const isLowVigilance = !warmup.isWarmup && clamped >= 0.50;
        const vigilanceText = warmup.isWarmup
            ? `Warm-up (${warmup.remainingSec}s)`
            : (isLowVigilance ? "Low Vigilance" : "High Vigilance");

        window.latestPerclosResult = {
            perclos: clamped,
            vigilanceLevel: warmup.isWarmup ? "Warm-up" : vigilanceText,
            isWarmup: warmup.isWarmup,
            warmupRemainingSec: warmup.remainingSec,
            detectionRatePct: Number(detectionRatePct) || 0,
            eyeState: eyeState || "Fixation",
            closedDurationSec: Number(closedSec) || 0,
            totalWindowSec: Number(totalSec) || 0
        };

        const valEl = document.getElementById("perclos-value-disp");
        const pctSubEl = document.getElementById("perclos-pct-sub");
        const statusEl = document.getElementById("perclos-status-disp");
        const barEl = document.getElementById("perclos-progress-bar");

        if (valEl) {
            valEl.textContent = clamped.toFixed(2);
            valEl.className = warmup.isWarmup
                ? "font-mono text-4xl font-extrabold text-amber-500"
                : (isLowVigilance
                    ? "font-mono text-4xl font-extrabold text-rose-600"
                    : "font-mono text-4xl font-extrabold text-emerald-600");
        }
        if (pctSubEl) {
            pctSubEl.textContent = warmup.isWarmup
                ? `(ปรับฐาน ${warmup.remainingSec} วิ)`
                : `(${pct.toFixed(1)}%)`;
        }
        if (statusEl) {
            statusEl.textContent = vigilanceText;
            statusEl.className = warmup.isWarmup
                ? "px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs font-bold text-amber-700 leading-none shrink-0"
                : (isLowVigilance
                    ? "px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-xs font-bold text-rose-600 leading-none shrink-0"
                    : "px-2.5 py-1 rounded-lg bg-white border border-[#d9eded] text-xs font-bold text-emerald-600 leading-none shrink-0");
        }
        if (barEl) {
            barEl.style.width = `${pct.toFixed(1)}%`;
            barEl.className = isLowVigilance
                ? "h-full bg-rose-500 transition-all duration-300"
                : "h-full bg-emerald-500 transition-all duration-300";
        }

        const behaviorEl = document.getElementById("gaze-blink-val");
        const ratioEl = document.getElementById("gaze-coords-val");
        const confEl = document.getElementById("gaze-confidence-val");
        const srcEl = document.getElementById("gaze-focus-status");

        if (behaviorEl) {
            if (!this.isCamRunning) {
                behaviorEl.textContent = "Fixation (EAR 0.30)";
            } else if (!detected) {
                behaviorEl.textContent = "ไม่พบใบหน้า (Searching...)";
            } else {
                behaviorEl.textContent = `${eyeState} (EAR ${ear.toFixed(2)})`;
            }
        }

        if (ratioEl) {
            ratioEl.textContent = `${Number(closedSec).toFixed(1)}s / ${Number(totalSec).toFixed(1)}s`;
        }

        if (confEl) {
            confEl.textContent = this.isCamRunning
                ? `${Math.round(detectionRatePct)}% (${latencyMs}ms)`
                : "รอเปิดกล้อง";
        }

        if (srcEl) {
            srcEl.textContent = sourceLabel || "Standby";
        }
    }
};

window.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
        if (typeof EyeTrackerClient !== "undefined") {
            EyeTrackerClient.cleanupLegacyUI();
            EyeTrackerClient.refreshCameraDevices(true);
            EyeTrackerClient.initAutoDeviceDetection();
        }
    }, 300);
});
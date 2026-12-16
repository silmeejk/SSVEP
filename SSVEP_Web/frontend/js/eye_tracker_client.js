/**
 * eye_tracker_client.js
 * จัดการระบบตรวจจับดวงตา & คำนวณค่า PERCLOS (0.00 - 1.00) โดยเฉพาะ
 * แยกการทำงาน 3 โหมดชัดเจน:
 * 1. 'mediapipe'    : Webcam + MediaPipe FaceMesh
 * 2. 'huskylens'    : HuskyLens 2 ล้วน (ดึงค่าพิกัด x, y, width, height และ ID จากกล้องโดยตรง)
 * 3. 'huskylens_mp' : HuskyLens 2 + MediaPipe FaceMesh (ใช้สตรีม RTSP + วิเคราะห์ MediaPipe บน Backend)
 */

window.latestPerclosResult = {
    perclos: 0.0,
    vigilanceLevel: "High Vigilance",
    source: "mediapipe",
    detectionRatePct: 0,
    ear: 0.30,
    closedDurationSec: 0,
    totalWindowSec: 0
};

const EyeTrackerClient = {
    cameraSource: "mediapipe", // 'mediapipe' | 'huskylens' | 'huskylens_mp'
    selectedDeviceId: "",
    isCamRunning: false,
    mediaStream: null,
    faceMesh: null,
    rafId: null,
    pollingTimer: null,
    huskyScanTimer: null,

    windowDurationMs: 60000,
    eyeStateHistory: [],
    perclosSlidingBuffer: [],
    smoothingSamples: 20,

    lastFrameTimeMs: null,
    closedSinceMs: null,
    prevIrisPos: null,
    lastEar: 0.30,
    prevEar: 0.30,
    earThreshold: 0.21,

    resetMetrics() {
        this.eyeStateHistory = [];
        this.perclosSlidingBuffer = [];
        this.lastFrameTimeMs = null;
        this.closedSinceMs = null;
        this.prevIrisPos = null;
        this.earThreshold = 0.21;
    },

    ensureHuskyMpButton() {
        const btnHusky = document.getElementById("cam-src-huskylens");
        if (!btnHusky) return;

        const container = btnHusky.parentElement;
        if (container) {
            container.classList.add("inline-flex", "flex-wrap", "items-center", "gap-1");
        }

        if (document.getElementById("cam-src-huskylens-mp")) return;

        const btnHuskyMp = document.createElement("button");
        btnHuskyMp.type = "button";
        btnHuskyMp.id = "cam-src-huskylens-mp";
        btnHuskyMp.className = this.cameraSource === "huskylens_mp"
            ? "py-1 px-3 rounded-lg bg-white text-[#076875] shadow-2xs ring-1 ring-[#087f8c]/25 text-xs font-bold transition-all cursor-pointer"
            : "py-1 px-3 rounded-lg text-slate-500 hover:text-slate-800 text-xs font-bold transition-all cursor-pointer";
        btnHuskyMp.textContent = "HuskyLens 2 + MediaPipe";
        btnHuskyMp.onclick = () => this.setCameraSource("huskylens_mp");

        btnHusky.insertAdjacentElement("afterend", btnHuskyMp);
    },

    initAutoDeviceDetection() {
        this.ensureHuskyMpButton();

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

        this.detectHuskyLensPort();
        if (this.huskyScanTimer) clearInterval(this.huskyScanTimer);
        this.huskyScanTimer = setInterval(() => {
            this.ensureHuskyMpButton();
            if (!this.isCamRunning) {
                this.detectHuskyLensPort();
            }
        }, 3000);
    },

    setCameraSource(source) {
        this.ensureHuskyMpButton();
        const wasRunning = this.isCamRunning;
        this.cameraSource = source;

        if (wasRunning) {
            const videoEl = document.getElementById("eye-webcam-video");
            const canvasEl = document.getElementById("eye-overlay-canvas");
            const btnEl = document.getElementById("btn-toggle-eye-cam");
            this.stopCamera(videoEl, canvasEl, btnEl);
        }

        const btnMediaPipe = document.getElementById("cam-src-mediapipe");
        const btnHusky = document.getElementById("cam-src-huskylens");
        const btnHuskyMp = document.getElementById("cam-src-huskylens-mp");
        const localWrap = document.getElementById("local-camera-picker-wrap");
        const btnToggle = document.getElementById("btn-toggle-eye-cam");

        const activeCls = "py-1 px-3 rounded-lg bg-white text-[#076875] shadow-2xs ring-1 ring-[#087f8c]/25 text-xs font-bold transition-all cursor-pointer";
        const idleCls = "py-1 px-3 rounded-lg text-slate-500 hover:text-slate-800 text-xs font-bold transition-all cursor-pointer";

        if (btnMediaPipe) btnMediaPipe.className = source === "mediapipe" ? activeCls : idleCls;
        if (btnHusky) btnHusky.className = source === "huskylens" ? activeCls : idleCls;
        if (btnHuskyMp) btnHuskyMp.className = source === "huskylens_mp" ? activeCls : idleCls;
        if (localWrap) localWrap.classList.toggle("hidden", source !== "mediapipe");

        if (btnToggle) {
            btnToggle.className = "px-4 py-1.5 rounded-xl bg-[#087f8c] hover:bg-[#076875] text-white text-xs font-bold transition-all cursor-pointer shrink-0";
            if (source === "mediapipe") {
                btnToggle.textContent = "เปิดกล้อง (MediaPipe)";
            } else if (source === "huskylens_mp") {
                btnToggle.textContent = "เชื่อมต่อ HuskyLens 2 + MP";
            } else {
                btnToggle.textContent = "เชื่อมต่อ HuskyLens 2";
            }
        }

        if (source === "mediapipe") {
            this.refreshCameraDevices(false);
        } else {
            this.detectHuskyLensPort();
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
                    if (this.isCamRunning && this.cameraSource === "mediapipe") {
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

    async detectHuskyLensPort() {
        this.ensureHuskyMpButton();
        const btnHusky = document.getElementById("cam-src-huskylens");
        const btnHuskyMp = document.getElementById("cam-src-huskylens-mp");
        if (!btnHusky && !btnHuskyMp) return;

        const baseUrl = typeof getBackendBaseUrl === "function" ? getBackendBaseUrl() : "http://127.0.0.1:8000";
        try {
            const resp = await fetch(`${baseUrl}/api/huskylens/status`);
            if (!resp.ok) return;
            const data = await resp.json();
            if (btnHusky) {
                if (data.available || data.connected) {
                    btnHusky.innerHTML = `HuskyLens 2 <span class="text-[10px] font-mono text-emerald-600">(${data.port || "Ready"})</span>`;
                } else {
                    btnHusky.textContent = "HuskyLens 2";
                }
            }
            if (btnHuskyMp) {
                if (data.available || data.connected) {
                    btnHuskyMp.innerHTML = `HuskyLens 2 + MediaPipe <span class="text-[10px] font-mono text-emerald-600">(RTSP)</span>`;
                } else {
                    btnHuskyMp.textContent = "HuskyLens 2 + MediaPipe";
                }
            }
        } catch (_) { }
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
        if (this.isCamRunning && this.cameraSource === "mediapipe") {
            const videoEl = document.getElementById("eye-webcam-video");
            const canvasEl = document.getElementById("eye-overlay-canvas");
            const btnEl = document.getElementById("btn-toggle-eye-cam");
            this.stopCamera(videoEl, canvasEl, btnEl);
            await this.toggleRealWebcam(videoEl, canvasEl, btnEl);
        }
    },

    stopCamera(videoEl, canvasEl, btnEl) {
        this.isCamRunning = false;

        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        if (this.pollingTimer) {
            clearInterval(this.pollingTimer);
            this.pollingTimer = null;
        }
        if (this.mediaStream) {
            this.mediaStream.getTracks().forEach(track => track.stop());
            this.mediaStream = null;
        }
        if (videoEl) {
            videoEl.srcObject = null;
            videoEl.classList.remove("hidden");
        }
        const huskyImg = document.getElementById("huskylens-stream-img");
        if (huskyImg) {
            huskyImg.src = "";
            huskyImg.classList.add("hidden");
        }
        if (canvasEl) {
            const ctx = canvasEl.getContext("2d");
            ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        }
        if (btnEl) {
            btnEl.className = "px-4 py-1.5 rounded-xl bg-[#087f8c] hover:bg-[#076875] text-white text-xs font-bold transition-all cursor-pointer shrink-0";
            if (this.cameraSource === "mediapipe") {
                btnEl.textContent = "เปิดกล้อง (MediaPipe)";
            } else if (this.cameraSource === "huskylens_mp") {
                btnEl.textContent = "เชื่อมต่อ HuskyLens 2 + MP";
            } else {
                btnEl.textContent = "เชื่อมต่อ HuskyLens 2";
            }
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

        if (this.cameraSource === "huskylens") {
            await this.startHuskyLensCoordsOnly(videoEl, canvasEl, btnEl);
        } else if (this.cameraSource === "huskylens_mp") {
            await this.startHuskyLensWithMediaPipe(videoEl, canvasEl, btnEl);
        } else {
            await this.startLocalMediaPipeCamera(videoEl, canvasEl, btnEl);
        }
    },

    async initBrowserFaceMesh(canvasEl, sourceLabel, mirrorX = true) {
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
            this.onFaceMeshResults(results, canvasEl, sourceLabel, mirrorX);
        });
        return true;
    },

    // =========================================================================
    // โหมดที่ 1: Webcam + MediaPipe
    // =========================================================================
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

            const huskyImg = document.getElementById("huskylens-stream-img");
            if (huskyImg) huskyImg.classList.add("hidden");

            if (videoEl) {
                videoEl.classList.remove("hidden");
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

            await this.initBrowserFaceMesh(canvasEl, activeTrack?.label || "Webcam + MediaPipe", true);

            const processLoop = async () => {
                if (!this.isCamRunning || this.cameraSource !== "mediapipe") return;
                if (videoEl && videoEl.readyState >= 2) {
                    if (this.faceMesh) {
                        await this.faceMesh.send({ image: videoEl }).catch(() => { });
                    } else {
                        const stats = this.recordEyeBehavior(false, false, null, 0.30);
                        this.updateEyeMetricsUI({
                            ...stats,
                            detected: false,
                            ear: 0.30,
                            latencyMs: 12,
                            sourceLabel: activeTrack?.label || "Webcam + MediaPipe"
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

    // =========================================================================
    // โหมดที่ 2: HuskyLens 2 ปกติ (ดึงค่าพิกัด x, y, width, height และ ID จากกล้องโดยตรง ไม่ใช้ MediaPipe)
    // =========================================================================
    async startHuskyLensCoordsOnly(videoEl, canvasEl, btnEl) {
        const baseUrl = typeof getBackendBaseUrl === "function" ? getBackendBaseUrl() : "http://127.0.0.1:8000";
        try {
            const res = await fetch(`${baseUrl}/api/huskylens/connect`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ port: null, engine: "coords_only" })
            });
            const info = await res.json();
            if (!info.connected) {
                if (typeof showToast === "function") {
                    showToast(info.error || "ไม่พบพอร์ตหรือสตรีม HuskyLens 2 กรุณาตรวจสอบสายเชื่อมต่อ");
                }
                return;
            }
        } catch (err) {
            if (typeof showToast === "function") {
                showToast("ไม่สามารถเชื่อมต่อ Backend เพื่ออ่านค่าพิกัดจาก HuskyLens 2");
            }
            return;
        }

        if (videoEl) videoEl.classList.add("hidden");

        const huskyImg = document.getElementById("huskylens-stream-img");
        if (huskyImg) {
            huskyImg.removeAttribute("crossOrigin");
            huskyImg.src = `${baseUrl}/api/huskylens/video?t=${Date.now()}`;
            huskyImg.classList.remove("hidden");
        }

        this.isCamRunning = true;

        if (btnEl) {
            btnEl.textContent = "ตัดการเชื่อมต่อ HuskyLens";
            btnEl.className = "px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all cursor-pointer shrink-0";
        }

        // ดึงค่าพิกัด x, y, width, height และ ID จากตัวกล้องโดยตรงทุก 80ms
        this.pollingTimer = setInterval(async () => {
            if (!this.isCamRunning || this.cameraSource !== "huskylens") return;
            const t0 = performance.now();
            try {
                const resp = await fetch(`${baseUrl}/api/huskylens`);
                const data = await resp.json();
                const latency = Math.round(performance.now() - t0);

                const detected = Boolean(data.detected);
                const x = Number(data.x) || 160;
                const y = Number(data.y) || 120;
                const w = Number(data.width) || 60;
                const h = Number(data.height) || 40;
                const objId = Number(data.id) || 0;
                const isClosed = Boolean(data.is_closed) || (objId === 2);

                // ประเมินอัตราส่วนความสูง/กว้างกรอบพิกัดของกล้องโดยตรง (ไม่พึ่ง MediaPipe)
                const aspectRatio = (w > 0 && h > 0) ? Number((h / w).toFixed(2)) : (isClosed ? 0.14 : 0.31);

                const stats = this.recordEyeBehavior(
                    detected,
                    isClosed,
                    detected ? { x: x / 320, y: y / 240 } : null,
                    aspectRatio
                );

                // วาดกรอบพิกัด (Bounding Box) และจุดศูนย์กลาง (x, y) จากค่าที่กล้องส่งมาลงบน Canvas
                this.drawHuskyLensCoordsOverlay(canvasEl, { detected, x, y, w, h, objId, isClosed });

                const finalPerclos = typeof data.perclos === "number" ? data.perclos : stats.perclos;
                const dur = data.durations_ms || {};
                const backendClosedSec = ((dur.blink || 0) + (dur.clos || 0)) / 1000;
                const backendTotalSec = ((dur.blink || 0) + (dur.clos || 0) + (dur.fixation || 0) + (dur.saccade || 0)) / 1000;

                const coordTag = detected ? `ID:${objId} (${x},${y})` : "Searching...";
                this.updateEyeMetricsUI({
                    perclos: finalPerclos,
                    detected,
                    eyeState: data.eye_state || stats.eyeState,
                    ear: aspectRatio,
                    latencyMs: data.latency_ms || latency,
                    detectionRatePct: (typeof data.detection_rate_pct === "number" && data.total_frames > 0)
                        ? data.detection_rate_pct
                        : stats.detectionRatePct,
                    closedSec: backendTotalSec > 0 ? backendClosedSec : stats.closedSec,
                    totalSec: backendTotalSec > 0 ? backendTotalSec : stats.totalSec,
                    sourceLabel: `HuskyLens 2 Coords [${coordTag}]`
                });
            } catch (e) {
                console.warn("[HuskyLens Coords] Polling error:", e);
            }
        }, 80);
    },

    drawHuskyLensCoordsOverlay(canvasEl, { detected, x, y, w, h, objId, isClosed }) {
        if (!canvasEl) return;
        const rect = canvasEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            canvasEl.width = Math.round(rect.width);
            canvasEl.height = Math.round(rect.height);
        }

        const ctx = canvasEl.getContext("2d");
        const cw = canvasEl.width;
        const ch = canvasEl.height;
        ctx.clearRect(0, 0, cw, ch);

        if (!detected) return;

        // แปลงพิกัดกล้อง 320x240 เป็นขนาดหน้าจอแสดงผล
        const scaleX = cw / 320;
        const scaleY = ch / 240;
        const cx = x * scaleX;
        const cy = y * scaleY;
        const bw = w * scaleX;
        const bh = h * scaleY;

        const color = isClosed ? "#f43f5e" : "#10b981";
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);

        // วาดจุดกึ่งกลางพิกัด (x, y)
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
        ctx.fill();

        // ป้ายแสดงพิกัดและ ID
        ctx.font = "bold 11px monospace";
        ctx.fillStyle = color;
        ctx.fillText(`ID:${objId} (${x},${y})`, Math.max(6, cx - bw / 2), Math.max(14, cy - bh / 2 - 5));
        ctx.restore();
    },

    // =========================================================================
    // โหมดที่ 3: HuskyLens 2 + MediaPipe (ใช้สตรีม RTSP + วิเคราะห์ MediaPipe บน Backend)
    // =========================================================================
    async startHuskyLensWithMediaPipe(videoEl, canvasEl, btnEl) {
        const baseUrl = typeof getBackendBaseUrl === "function" ? getBackendBaseUrl() : "http://127.0.0.1:8000";
        let connectedPort = "RTSP";

        try {
            const res = await fetch(`${baseUrl}/api/huskylens/connect`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ port: null, engine: "mediapipe" })
            });
            const info = await res.json();
            if (!info.connected) {
                if (typeof showToast === "function") {
                    showToast(info.error || "ไม่พบสตรีมภาพ RTSP จาก HuskyLens 2 (กรุณาเปิดโหมด RNDIS บนกล้อง)");
                }
                return;
            }
            connectedPort = info.port || connectedPort;
        } catch (err) {
            if (typeof showToast === "function") {
                showToast("ไม่สามารถเชื่อมต่อ Backend เพื่อดึงภาพ HuskyLens 2");
            }
            return;
        }

        if (videoEl) videoEl.classList.add("hidden");
        if (canvasEl) {
            const ctx = canvasEl.getContext("2d");
            ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        }

        const huskyImg = document.getElementById("huskylens-stream-img");
        if (huskyImg) {
            huskyImg.removeAttribute("crossOrigin");
            huskyImg.src = `${baseUrl}/api/huskylens/video?t=${Date.now()}`;
            huskyImg.classList.remove("hidden");
        }

        this.isCamRunning = true;

        if (btnEl) {
            btnEl.textContent = "ตัดการเชื่อมต่อ HuskyLens 2 + MP";
            btnEl.className = "px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all cursor-pointer shrink-0";
        }

        // ดึงค่า EAR, PERCLOS และสถานะการตรวจจับที่ประมวลผลแล้วจาก Backend ทุก 80ms
        this.pollingTimer = setInterval(async () => {
            if (!this.isCamRunning || this.cameraSource !== "huskylens_mp") return;
            const t0 = performance.now();
            try {
                const resp = await fetch(`${baseUrl}/api/huskylens`);
                const data = await resp.json();
                const latency = Math.round(performance.now() - t0);

                const detected = Boolean(data.detected);
                const earVal = typeof data.ear === "number" ? data.ear : 0.30;
                const dur = data.durations_ms || {};
                const closedSec = ((dur.blink || 0) + (dur.clos || 0)) / 1000;
                const totalSec = ((dur.blink || 0) + (dur.clos || 0) + (dur.fixation || 0) + (dur.saccade || 0)) / 1000;

                this.updateEyeMetricsUI({
                    perclos: typeof data.perclos === "number" ? data.perclos : 0.0,
                    detected,
                    eyeState: data.eye_state || "Fixation",
                    ear: earVal,
                    latencyMs: data.latency_ms || latency,
                    detectionRatePct: typeof data.detection_rate_pct === "number" ? data.detection_rate_pct : 0,
                    closedSec,
                    totalSec,
                    sourceLabel: `HuskyLens 2 + MP (${connectedPort})`
                });
            } catch (e) {
                console.warn("[HuskyLens MP] Polling error:", e);
            }
        }, 80);
    },

    onFaceMeshResults(results, canvasEl, sourceLabel = "Webcam + MediaPipe", mirrorX = true) {
        if (!canvasEl) return;
        const rect = canvasEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            canvasEl.width = Math.round(rect.width);
            canvasEl.height = Math.round(rect.height);
        }

        const ctx = canvasEl.getContext("2d");
        const cw = canvasEl.width;
        const ch = canvasEl.height;
        ctx.clearRect(0, 0, cw, ch);

        const videoEl = document.getElementById("eye-webcam-video");
        const huskyImg = document.getElementById("huskylens-stream-img");
        const srcW = (mirrorX && videoEl && videoEl.videoWidth > 0)
            ? videoEl.videoWidth
            : (huskyImg && huskyImg.naturalWidth > 0 ? huskyImg.naturalWidth : 320);
        const srcH = (mirrorX && videoEl && videoEl.videoHeight > 0)
            ? videoEl.videoHeight
            : (huskyImg && huskyImg.naturalHeight > 0 ? huskyImg.naturalHeight : 240);

        const scale = Math.max(cw / srcW, ch / srcH);
        const renderedW = srcW * scale;
        const renderedH = srcH * scale;
        const offsetX = (cw - renderedW) / 2;
        const offsetY = (ch - renderedH) / 2;

        const mapPoint = (pt) => ({
            x: offsetX + (mirrorX ? (1 - pt.x) : pt.x) * renderedW,
            y: offsetY + pt.y * renderedH
        });

        const landmarks = results?.multiFaceLandmarks?.[0];
        if (!landmarks) {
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

        const leftEyeIdx = [33, 160, 158, 133, 153, 144];
        const rightEyeIdx = [362, 385, 387, 263, 373, 380];

        const leftEAR = this.calculateEAR(landmarks, leftEyeIdx);
        const rightEAR = this.calculateEAR(landmarks, rightEyeIdx);
        const avgEAR = (leftEAR + rightEAR) / 2.0;

        this.prevEar = this.lastEar;
        this.lastEar = avgEAR;

        const leftIris = landmarks[468] || landmarks[159];
        const rightIris = landmarks[473] || landmarks[386];
        const irisCenter = (leftIris && rightIris)
            ? { x: (leftIris.x + rightIris.x) / 2, y: (leftIris.y + rightIris.y) / 2 }
            : null;

        const isClosed = avgEAR < this.earThreshold;
        const stats = this.recordEyeBehavior(true, isClosed, irisCenter, avgEAR);
        const eyeColor = isClosed ? "#f43f5e" : "#10b981";

        const drawEyeContour = (indices) => {
            const pts = indices.map(i => landmarks[i]).filter(Boolean).map(mapPoint);
            if (pts.length === 0) return;

            ctx.save();
            ctx.strokeStyle = eyeColor;
            ctx.lineWidth = 1.8;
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
                ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.restore();
        };

        drawEyeContour(leftEyeIdx);
        drawEyeContour(rightEyeIdx);

        [468, 473].forEach(irisIdx => {
            const irisPt = landmarks[irisIdx];
            if (!irisPt) return;
            const p = mapPoint(irisPt);
            ctx.save();
            ctx.strokeStyle = "#38bdf8";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        });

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

        return {
            perclos: smoothedPerclos,
            eyeState,
            detectionRatePct,
            closedSec: numeratorMs / 1000.0,
            totalSec: denominatorMs / 1000.0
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
        const clamped = Math.max(0, Math.min(1, Number(perclos) || 0));
        const pct = clamped * 100;

        const isLowVigilance = clamped >= 0.50;
        const vigilanceText = isLowVigilance ? "Low Vigilance" : "High Vigilance";

        window.latestPerclosResult = {
            perclos: clamped,
            vigilanceLevel: vigilanceText,
            source: this.cameraSource,
            detectionRatePct: Number(detectionRatePct) || 0,
            ear: Number(ear) || 0.30
        };

        const valEl = document.getElementById("perclos-value-disp");
        const pctSubEl = document.getElementById("perclos-pct-sub");
        const statusEl = document.getElementById("perclos-status-disp");
        const barEl = document.getElementById("perclos-progress-bar");

        if (valEl) {
            valEl.textContent = clamped.toFixed(2);
            valEl.className = isLowVigilance
                ? "font-mono text-4xl font-extrabold text-rose-600"
                : "font-mono text-4xl font-extrabold text-emerald-600";
        }
        if (pctSubEl) {
            pctSubEl.textContent = `(${pct.toFixed(1)}%)`;
        }
        if (statusEl) {
            statusEl.textContent = vigilanceText;
            statusEl.className = isLowVigilance
                ? "px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-xs font-bold text-rose-600 shrink-0"
                : "px-2.5 py-1 rounded-lg bg-white border border-[#d9eded] text-xs font-bold text-emerald-600 shrink-0";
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
            EyeTrackerClient.refreshCameraDevices(true);
            EyeTrackerClient.initAutoDeviceDetection();
        }
    }, 600);
});
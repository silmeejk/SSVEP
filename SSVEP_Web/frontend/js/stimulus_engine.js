const StimulusEngine = (() => {
    const ROWS = 4, COLS = 5;
    const TARGETS = [
        { pos: "top-center", single: 7, mixed: [7, 14] },
        { pos: "center-right", single: 8, mixed: [8, 16] },
        { pos: "center-bottom", single: 13, mixed: [13, 26] },
        { pos: "center-left", single: 6, mixed: [6, 18] },
        { pos: "center", single: 15, mixed: [15, 7.5] }
    ];

    function generateDots(count, width, height, radius = 2.0, isPoisson = true) {
        const minDist = isPoisson ? (3.5 * radius + 1) : (2 * radius + 2);
        const pts = [];
        let attempts = 0;
        const maxAttempts = 100000;

        while (pts.length < count && attempts < maxAttempts) {
            const x = radius + Math.random() * (width - 2 * radius);
            const y = radius + Math.random() * (height - 2 * radius);
            let valid = true;
            for (let i = 0; i < pts.length; i++) {
                if (Math.hypot(x - pts[i].x, y - pts[i].y) < minDist) {
                    valid = false;
                    break;
                }
            }
            if (valid) pts.push({ x, y });
            attempts++;
        }
        return pts;
    }

    let dotCache = {
        "Dot 80": TARGETS.map(() => generateDots(80, 150, 120, 2.0, true)),
        "Dot 160_Single": TARGETS.map(() => generateDots(160, 150, 120, 2.0, false)),
        "Dot 160_Mixed": TARGETS.map(() => generateDots(160, 150, 120, 2.0, true))
    };

    let lastTrialKey = "";
    let lastPhase = "IDLE";

    // ฟังก์ชันจัดการ Fullscreen อัตโนมัติตามสถานะการกระตุ้น
    function syncFullscreen(canvas, currentPhase) {
        if (currentPhase === lastPhase) return;

        const isRunning = currentPhase && currentPhase !== "IDLE";
        const wasRunning = lastPhase && lastPhase !== "IDLE";

        if (isRunning && !wasRunning) {
            if (!document.fullscreenElement && canvas.requestFullscreen) {
                canvas.requestFullscreen().catch(err => console.warn("Fullscreen blocked:", err));
            }
        } else if (!isRunning && wasRunning) {
            if (document.fullscreenElement && document.exitFullscreen) {
                document.exitFullscreen().catch(err => console.warn("Exit fullscreen error:", err));
            }
        }
        lastPhase = currentPhase || "IDLE";
    }

    function refreshDotsIfNeeded(state) {
        if (!state || state.phase !== "STIM" || state.pattern === "Checkerboard") return;

        const currentKey = `${state.trialIndex ?? ""}_${state.targetPos}_${state.pattern}_${state.freqMode}`;
        if (currentKey !== lastTrialKey) {
            lastTrialKey = currentKey;

            if (state.pattern === "Dot 80") {
                dotCache["Dot 80"] = TARGETS.map(() => generateDots(80, 150, 120, 2.0, true));
            } else if (state.pattern === "Dot 160" && state.freqMode === "Mixed") {
                dotCache["Dot 160_Mixed"] = TARGETS.map(() => generateDots(160, 150, 120, 2.0, true));
            }
        }
    }

    function getBoxXY(pos, w, h, bw, bh) {
        const marginX = w * 0.08;
        const marginY = h * 0.08;
        if (pos === "top-center") return [(w - bw) / 2, marginY];
        if (pos === "center-bottom") return [(w - bw) / 2, h - bh - marginY - h * 0.035];
        if (pos === "center-left") return [marginX, (h - bh) / 2];
        if (pos === "center-right") return [w - bw - marginX, (h - bh) / 2];
        return [(w - bw) / 2, (h - bh) / 2];
    }

    function renderFrame(ctx, rawW, rawH, state) {
        const canvas = ctx.canvas;
        const currentPhase = state ? state.phase : "IDLE";

        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            const targetW = Math.round(rect.width * dpr);
            const targetH = Math.round(rect.height * dpr);
            if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
            }
        }
        const w = canvas.width;
        const h = canvas.height;

        ctx.fillStyle = "rgb(128, 128, 128)";
        ctx.fillRect(0, 0, w, h);
        if (!state || state.phase === "IDLE") {
            ctx.fillStyle = "#1E293B";
            ctx.font = `bold ${Math.round(20 * dpr)}px 'Noto Sans Thai', sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("กดปุ่ม Spacebar เพื่อขยายเต็มหน้าจอและเริ่มการกระตุ้น", w / 2, h / 2 - Math.round(14 * dpr));

            ctx.fillStyle = "#334155";
            ctx.font = `500 ${Math.round(14 * dpr)}px 'Noto Sans Thai', sans-serif`;
            ctx.fillText("หรือคลิกปุ่ม 'เริ่มการกระตุ้น' ที่หน้าจอควบคุมหลัก", w / 2, h / 2 + Math.round(16 * dpr));
            return;
        }

        if (state.phase === "FIXATION" || state.phase === "FEEDBACK") {
            const cx = w / 2, cy = h / 2, len = Math.min(w, h) * 0.035;
            ctx.strokeStyle = "#000000";
            ctx.lineWidth = Math.max(2, 2 * dpr);
            ctx.beginPath();
            ctx.moveTo(cx - len, cy); ctx.lineTo(cx + len, cy);
            ctx.moveTo(cx, cy - len); ctx.lineTo(cx, cy + len);
            ctx.stroke();
            return;
        }

        refreshDotsIfNeeded(state);

        const bw = Math.round(w * 0.075);
        const bh = Math.round(bw * (ROWS / COLS));
        const cellW = bw / COLS;
        const cellH = bh / ROWS;

        const cueDuration = Number(state.cueDur) || 1.0;
        const elapsedFlicker = Math.max(0, state.elapsed - cueDuration);
        const isFlickering = state.phase === "STIM" && state.elapsed >= cueDuration;

        TARGETS.forEach((t, idx) => {
            const [bx, by] = getBoxXY(t.pos, w, h, bw, bh);
            const isMixed = state.freqMode === "Mixed";
            const f1 = isMixed ? t.mixed[0] : t.single;
            const f2 = isMixed ? t.mixed[1] : t.single;

            const inv1 = isFlickering ? Math.floor(elapsedFlicker * 2 * f1) % 2 === 1 : false;
            const inv2 = isFlickering ? Math.floor(elapsedFlicker * 2 * f2) % 2 === 1 : false;

            if (state.pattern === "Checkerboard") {
                for (let r = 0; r < ROWS; r++) {
                    for (let c = 0; c < COLS; c++) {
                        const isEven = (r + c) % 2 === 0;
                        const inv = isEven ? inv1 : inv2;
                        const isWhite = isEven ? !inv : inv;
                        ctx.fillStyle = isWhite ? "#ffffff" : "#000000";
                        ctx.fillRect(bx + c * cellW, by + r * cellH, Math.ceil(cellW), Math.ceil(cellH));
                    }
                }
            } else if (state.pattern === "Dot 80" || state.pattern === "Dot 160") {
                const cacheKey = state.pattern === "Dot 80"
                    ? "Dot 80"
                    : (isMixed ? "Dot 160_Mixed" : "Dot 160_Single");
                const dots = dotCache[cacheKey][idx];
                const half = dots.length / 2;
                const scaleX = bw / 150, scaleY = bh / 120;

                dots.forEach((pt, i) => {
                    const isFirstHalf = i < half;
                    const inv = isFirstHalf ? inv1 : inv2;
                    const isWhite = isFirstHalf ? inv : !inv;
                    ctx.fillStyle = isWhite ? "#ffffff" : "#000000";
                    ctx.beginPath();
                    ctx.arc(bx + pt.x * scaleX, by + pt.y * scaleY, Math.max(1.2, bw * 0.014), 0, Math.PI * 2);
                    ctx.fill();
                });
            }

            const fontSize = Math.max(12, Math.round(bh * 0.14));
            ctx.fillStyle = "#000000";
            ctx.font = `${fontSize}px 'Times New Roman', serif`;
            ctx.textAlign = "center";
            const label = `${t.single} Hz`;
            ctx.fillText(label, bx + bw / 2, by + bh + Math.round(fontSize * 1.3));

            if (t.pos === state.targetPos) {
                ctx.strokeStyle = "rgb(0, 0, 255)";
                ctx.lineWidth = Math.max(2, 2 * dpr);
                ctx.strokeRect(bx - 3 * dpr, by - 3 * dpr, bw + 6 * dpr, bh + 6 * dpr);
            }
        });
    }

    return { TARGETS, renderFrame };
})();
window.StimulusEngine = StimulusEngine;
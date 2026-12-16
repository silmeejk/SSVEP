/**
 * monitor_charts.js
 * จัดการการวาดกราฟสัญญาณ EEG (4 ช่องสัญญาณ: O1, Pz, Fz, O2) แบบเรียลไทม์
 */

const MonitorCharts = {
    maxSamples: 500,
    eegBuffers: [
        new Array(500).fill(0),
        new Array(500).fill(0),
        new Array(500).fill(0),
        new Array(500).fill(0)
    ],
    channelColors: ["#0284c7", "#059669", "#4f46e5", "#d97706"],
    channelQuality: [0, 0, 0, 0],

    pushEEG(samples, quality = null) {
        if (!Array.isArray(samples) || samples.length < 4) return;
        for (let ch = 0; ch < 4; ch++) {
            this.eegBuffers[ch].push(Number(samples[ch]) || 0);
            if (this.eegBuffers[ch].length > this.maxSamples) {
                this.eegBuffers[ch].shift();
            }
        }
        if (Array.isArray(quality) && quality.length >= 4) {
            this.channelQuality = quality.slice(0, 4);
        }
    },

    drawEEG(canvas) {
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            if (canvas.width !== Math.round(rect.width) || canvas.height !== Math.round(rect.height)) {
                canvas.width = Math.round(rect.width);
                canvas.height = Math.round(rect.height);
            }
        }

        const ctx = canvas.getContext("2d");
        const w = canvas.width;
        const h = canvas.height;
        if (w <= 0 || h <= 0) return;

        const isDark = document.documentElement.classList.contains("dark");
        ctx.clearRect(0, 0, w, h);

        ctx.fillStyle = isDark ? "#18181b" : "#ffffff";
        ctx.fillRect(0, 0, w, h);

        const rowH = h / 4;

        ctx.strokeStyle = isDark ? "rgba(255,255,255,0.05)" : "rgba(148,163,184,0.16)";
        ctx.lineWidth = 1;
        const gridCols = 10;
        for (let c = 1; c < gridCols; c++) {
            const gx = (w / gridCols) * c;
            ctx.beginPath();
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx, h);
            ctx.stroke();
        }

        for (let ch = 0; ch < 4; ch++) {
            const centerY = rowH * ch + rowH / 2;

            if (ch > 0) {
                ctx.strokeStyle = isDark ? "#2e2e32" : "#e2e8f0";
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(0, rowH * ch);
                ctx.lineTo(w, rowH * ch);
                ctx.stroke();
            }

            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = isDark ? "rgba(255,255,255,0.12)" : "rgba(148,163,184,0.35)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, centerY);
            ctx.lineTo(w, centerY);
            ctx.stroke();
            ctx.restore();

            const buf = this.eegBuffers[ch];
            const scaleY = (rowH * 0.44) / 100.0;
            ctx.strokeStyle = this.channelColors[ch];
            ctx.lineWidth = 1.6;
            ctx.beginPath();

            for (let i = 0; i < buf.length; i++) {
                const x = (i / (this.maxSamples - 1)) * w;
                const clampedVal = Math.max(-110, Math.min(110, buf[i]));
                const y = centerY - clampedVal * scaleY;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
    }
};
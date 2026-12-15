const Stage2Component = {
    render() {
        return `
        <section id="stage-2" class="stage-section hidden space-y-4">
            <!-- แถบสถานะอาสาสมัครและปุ่มจอที่ 2 -->
            <div class="clinical-card px-5 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3.5">
                <div class="flex flex-wrap items-center gap-3.5">
                    <div class="flex items-center gap-2.5">
                        <div class="w-8 h-8 rounded-xl bg-[#edf7f7] border border-[#d9eded] text-[#087f8c] flex items-center justify-center shrink-0">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                    d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                            </svg>
                        </div>
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-sm font-semibold text-slate-500">อาสาสมัคร</span>
                            <span id="disp-sub-id" class="font-mono font-bold text-sm text-[#076875] bg-[#edf7f7] border border-[#d9eded] px-2.5 py-0.5 rounded-lg">ยังไม่ระบุ</span>
                            <span id="disp-sub-meta" class="text-slate-600 text-sm hidden md:inline"></span>
                        </div>
                    </div>

                    <span class="h-5 w-[1px] bg-slate-200 hidden sm:inline-block"></span>

                    <div id="dual-screen-badge" class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#f8fafb] border border-[#e2eaf0] text-sm">
                        <span id="dual-screen-dot" class="w-2 h-2 rounded-full bg-slate-300"></span>
                        <span class="text-slate-500 font-medium">จอผู้ทดสอบ:</span>
                        <span id="dual-screen-text" class="font-semibold text-slate-700">ยังไม่เปิด</span>
                    </div>
                </div>

                <div class="flex flex-wrap items-center gap-2.5">
                    <button type="button" onclick="openExternalSubjectMonitor()"
                        class="teal-gradient-btn px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2">
                        <svg class="w-4 h-4 text-teal-100" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                        </svg>
                        <span>เปิดหน้าจอผู้ทดสอบ (จอที่ 2)</span>
                    </button>

                    <button type="button" onclick="simulateAll6Blocks()"
                        class="px-3.5 py-2 rounded-xl bg-[#f8fafb] hover:bg-[#edf7f7] text-slate-600 hover:text-[#076875] border border-[#dfe7ed] text-sm font-semibold transition-all cursor-pointer">
                        จำลองครบ 6/6 (Demo)
                    </button>
                </div>
            </div>

            <!-- ครึ่งบน: ซ้าย (ควบคุมชุดการทดลอง 4 คอลัมน์) | ขวา (EEG + จอผู้ทดสอบ + Prediction Log 8 คอลัมน์) -->
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                <!-- คอลัมน์ซ้าย: ควบคุมชุดการทดลอง -->
                <div class="lg:col-span-4 flex">
                    <div class="clinical-card p-4 flex flex-col justify-between gap-3.5 w-full">
                        <div class="space-y-3.5">
                            <div class="border-b border-[#edf1f4] pb-2.5 space-y-2">
                                <div class="flex items-start justify-between gap-2">
                                    <div>
                                        <span class="text-[11px] font-bold uppercase tracking-widest text-[#087f8c]">PROTOCOL CONSOLE</span>
                                        <h3 class="font-bold text-[#14283f] text-base mt-0.5">ควบคุมชุดการทดลอง</h3>
                                    </div>
                                    <span id="protocol-progress-label"
                                        class="font-mono text-xs font-bold text-[#076875] bg-[#edf7f7] border border-[#d9eded] px-2.5 py-0.5 rounded-lg shrink-0">0 / 6 เงื่อนไข</span>
                                </div>
                                <div id="protocol-matrix-grid" class="grid grid-cols-6 gap-1"></div>
                                <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                    <div id="protocol-overall-bar" class="h-full bg-gradient-to-r from-[#087f8c] to-[#126b91] transition-all duration-300" style="width: 0%"></div>
                                </div>
                            </div>

                            <!-- 01: รูปแบบตัวกระตุ้น -->
                            <div class="space-y-1.5">
                                <div class="flex items-center justify-between">
                                    <div class="flex items-center gap-1.5">
                                        <span class="font-mono text-[11px] font-bold text-[#087f8c] bg-[#eaf5f5] border border-[#d4ebeb] px-2 py-0.5 rounded">01</span>
                                        <label class="text-sm font-bold text-[#1e324a]">รูปแบบตัวกระตุ้น</label>
                                    </div>
                                    <span class="text-[11px] font-bold tracking-widest text-slate-400">PATTERN</span>
                                </div>
                                <div class="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#f1f5f9] border border-[#e2e8f0]">
                                    <button type="button" onclick="selectPattern('Checkerboard')" id="pat-Checkerboard"
                                        class="pat-btn py-3 px-1 rounded-xl bg-white text-[#076875] shadow-sm ring-1 ring-[#087f8c]/25 text-center transition-all cursor-pointer">
                                        <div class="text-[14px] font-bold tracking-tight whitespace-nowrap">Checkerboard</div>
                                    </button>
                                    <button type="button" onclick="selectPattern('Dot 80')" id="pat-Dot 80"
                                        class="pat-btn py-3 px-1 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-white/60 text-center transition-all cursor-pointer">
                                        <div class="text-[14px] font-semibold tracking-tight whitespace-nowrap">Dot 80</div>
                                    </button>
                                    <button type="button" onclick="selectPattern('Dot 160')" id="pat-Dot 160"
                                        class="pat-btn py-3 px-1 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-white/60 text-center transition-all cursor-pointer">
                                        <div class="text-[14px] font-semibold tracking-tight whitespace-nowrap">Dot 160</div>
                                    </button>
                                </div>
                            </div>

                            <!-- 02: ชุดความถี่การกระตุ้น -->
                            <div class="space-y-1.5">
                                <div class="flex items-center justify-between">
                                    <div class="flex items-center gap-1.5">
                                        <span class="font-mono text-[11px] font-bold text-[#087f8c] bg-[#eaf5f5] border border-[#d4ebeb] px-2 py-0.5 rounded">02</span>
                                        <label class="text-sm font-bold text-[#1e324a]">ชุดความถี่การกระตุ้น</label>
                                    </div>
                                    <span class="text-[11px] font-bold tracking-widest text-slate-400">FREQUENCY</span>
                                </div>
                                <div class="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#f1f5f9] border border-[#e2e8f0]">
                                    <button type="button" onclick="setFreqMode('single')" id="mode-single-btn"
                                        class="py-2 px-2 rounded-lg bg-white text-[#076875] shadow-sm ring-1 ring-[#087f8c]/25 text-center transition-all cursor-pointer">
                                        <div class="text-xs font-bold flex items-center justify-center gap-1.5">
                                            <span id="mode-single-dot" class="w-1.5 h-1.5 rounded-full bg-[#087f8c]"></span>
                                            <span>ความถี่เดี่ยว</span>
                                        </div>
                                        <div class="text-[12px] font-mono font-medium text-slate-500 mt-0.5">Fundamental</div>
                                    </button>
                                    <button type="button" onclick="setFreqMode('harmonic')" id="mode-harmonic-btn"
                                        class="py-2 px-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-white/60 text-center transition-all cursor-pointer">
                                        <div class="text-xs font-bold flex items-center justify-center gap-1.5">
                                            <span id="mode-harmonic-dot" class="w-1.5 h-1.5 rounded-full bg-transparent"></span>
                                            <span>ผสมฮาร์มอนิกส์</span>
                                        </div>
                                        <div class="text-[12px] font-mono font-medium text-slate-400 mt-0.5">Mixed Frequencies</div>
                                    </button>
                                </div>
                            </div>

                            <!-- 03: จำนวนรอบต่อชุด และตั้งค่าช่วงเวลา -->
                            <div class="space-y-2">
                                <div class="flex items-center justify-between gap-1.5 flex-wrap">
                                    <div class="flex items-center gap-1.5">
                                        <span class="font-mono text-[11px] font-bold text-[#087f8c] bg-[#eaf5f5] border border-[#d4ebeb] px-2 py-0.5 rounded">03</span>
                                        <label for="total-trials-input" class="text-sm font-bold text-[#1e324a]">จำนวนรอบต่อชุด (Trials)</label>
                                    </div>
                                    <div class="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#f1f5f9] border border-[#e2e8f0]" id="quick-trial-btns">
                                        <button type="button" onclick="setQuickTrials(30)" data-trials="30" class="quick-trial-btn px-2.5 py-0.5 text-xs font-mono font-semibold rounded-md text-slate-500 hover:text-slate-800 cursor-pointer transition-all">30</button>
                                        <button type="button" onclick="setQuickTrials(60)" data-trials="60" class="quick-trial-btn px-2.5 py-0.5 text-xs font-mono font-bold rounded-md bg-white text-[#076875] shadow-2xs ring-1 ring-[#087f8c]/25 cursor-pointer transition-all">60</button>
                                    </div>
                                </div>

                                <div class="grid grid-cols-12 gap-2">
                                    <div class="col-span-5 relative flex items-center bg-white border border-[#cbd5e1] focus-within:border-[#087f8c] focus-within:ring-2 focus-within:ring-[#087f8c]/15 rounded-xl px-3 py-1.5 transition-all shadow-2xs">
                                        <input type="number" id="total-trials-input" value="60" min="1" max="300"
                                            oninput="regenerateBalancedQueue()" onchange="regenerateBalancedQueue()"
                                            class="w-full bg-transparent text-[#14283f] font-mono text-lg font-bold focus:outline-none" />
                                        <span class="text-xs font-semibold text-slate-400 shrink-0 ml-1">รอบ</span>
                                    </div>

                                    <div class="col-span-7 bg-gradient-to-r from-[#edf7f7] to-[#f4fafa] border border-[#cbe6e7] rounded-xl px-3.5 py-1.5 flex flex-col justify-center">
                                        <span class="text-[11px] font-semibold text-slate-500 leading-none">เวลารวมโดยประมาณ</span>
                                        <span id="estimated-duration-text" class="font-mono text-sm font-bold text-[#076875] mt-1 leading-none">12 นาที 0 วิ</span>
                                    </div>
                                </div>

                                <!-- กล่องตั้งค่าช่วงเวลาต่อรอบ -->
                                <div class="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-2.5 space-y-2">
                                    <div class="flex items-center justify-between gap-2">
                                        <div class="flex items-center gap-1.5">
                                            <span class="w-5 h-5 rounded-md bg-[#eaf5f5] text-[#087f8c] flex items-center justify-center shrink-0">
                                                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                                                </svg>
                                            </span>
                                            <span class="text-xs font-bold text-[#334155]">ตั้งค่าช่วงเวลาต่อรอบ</span>
                                        </div>
                                        <span id="timing-summary-pill" class="font-mono text-[11px] font-bold text-[#076875] bg-white px-2 py-0.5 rounded-lg border border-[#d4ebeb] shadow-2xs shrink-0">
                                            รวม 12.0 วิ/รอบ
                                        </span>
                                    </div>

                                    <div class="grid grid-cols-3 gap-1.5">
                                        <div class="bg-white p-2 rounded-lg border border-[#e2e8f0] focus-within:border-[#087f8c] transition-all shadow-2xs">
                                            <label for="dur-cue" class="block text-[11px] font-semibold text-slate-500">Cue (วิ)</label>
                                            <input type="number" id="dur-cue" value="1.0" step="0.2" min="0.2" max="5"
                                                oninput="updateTimingSummary()" onchange="updateTimingSummary()"
                                                class="w-full font-mono text-sm font-bold text-[#14283f] focus:outline-none mt-0.5" />
                                        </div>
                                        <div class="bg-white p-2 rounded-lg border border-[#087f8c]/50 ring-1 ring-[#087f8c]/10 focus-within:border-[#087f8c] transition-all shadow-2xs">
                                            <label for="dur-flicker" class="block text-[11px] font-bold text-[#087f8c]">กระตุ้น (วิ)</label>
                                            <input type="number" id="dur-flicker" value="5.0" step="0.5" min="0.5" max="10"
                                                oninput="updateTimingSummary()" onchange="updateTimingSummary()"
                                                class="w-full font-mono text-sm font-bold text-[#076875] focus:outline-none mt-0.5" />
                                        </div>
                                        <div class="bg-white p-2 rounded-lg border border-[#e2e8f0] focus-within:border-[#087f8c] transition-all shadow-2xs">
                                            <label for="dur-rest" class="block text-[11px] font-semibold text-slate-500">พัก (วิ)</label>
                                            <input type="number" id="dur-rest" value="6.0" step="0.5" min="0.5" max="15"
                                                oninput="updateTimingSummary()" onchange="updateTimingSummary()"
                                                class="w-full font-mono text-sm font-bold text-[#14283f] focus:outline-none mt-0.5" />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- แถบความคืบหน้าและปุ่มสั่งการ -->
                        <div class="pt-3 border-t border-[#edf1f4] space-y-2.5">
                            <div class="space-y-1.5">
                                <div class="flex justify-between text-xs">
                                    <span class="text-slate-600 font-medium">ความคืบหน้ารอบปัจจุบัน:</span>
                                    <span class="font-mono font-bold text-[#14283f]"><span id="trial-current" class="text-[#087f8c]">0</span> / <span id="trial-total-disp">60</span> รอบ</span>
                                </div>
                                <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                                    <div id="trial-progress-bar" class="h-full bg-gradient-to-r from-[#087f8c] to-[#126b91] transition-all duration-300" style="width: 0%"></div>
                                </div>
                            </div>

                            <div class="space-y-2">
                                <button type="button" onclick="startExperiment()" id="btn-start-exp"
                                    class="teal-gradient-btn w-full py-2.5 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2">
                                    <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                                        <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clip-rule="evenodd" />
                                    </svg>
                                    <span>เริ่มการกระตุ้น</span>
                                </button>

                                <div class="grid grid-cols-2 gap-2">
                                    <button type="button" onclick="pauseExperiment()" id="btn-pause-exp" disabled
                                        class="py-2 px-3 rounded-xl bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100 disabled:opacity-40 disabled:pointer-events-none text-xs font-bold transition-all cursor-pointer">
                                        พักชั่วคราว
                                    </button>
                                    <button type="button" onclick="resetCurrentCondition()" id="btn-restart-cond" disabled
                                        class="py-2 px-3 rounded-xl bg-[#edf7f7] hover:bg-[#dff0f0] text-[#076875] border border-[#d9eded] disabled:opacity-40 disabled:pointer-events-none text-xs font-bold transition-all cursor-pointer">
                                        เริ่มใหม่
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- คอลัมน์ขวา: กราฟ EEG + จอผู้ทดสอบ + รายงานผล -->
                <div class="lg:col-span-8 flex flex-col justify-between gap-4">
                    <!-- แถวบน: สัญญาณคลื่นไฟฟ้าสมอง -->
                    <div class="clinical-card p-4 flex flex-col gap-3">
                        <div class="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#edf1f4] pb-2.5 shrink-0">
                            <div class="flex items-center gap-2.5">
                                <div class="w-9 h-9 rounded-xl bg-[#edf7f7] border border-[#d9eded] flex items-center justify-center text-[#087f8c] shrink-0">
                                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                                    </svg>
                                </div>
                                <div>
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <h2 class="text-base font-bold text-[#14283f]">สัญญาณคลื่นไฟฟ้าสมอง (Unicorn Core 4)</h2>
                                        <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
                                            <span class="w-2 h-2 rounded-full bg-emerald-500 pulse-live"></span>
                                            <span id="eeg-stream-mode-label">250 Hz Live</span>
                                        </span>
                                    </div>
                                    <p class="text-xs font-medium text-slate-600 mt-0.5">ตรวจสอบเสถียรภาพอิเล็กโทรดและคลื่น SSVEP แบบเรียลไทม์ (O1, Pz, Fz, O2)</p>
                                </div>
                            </div>

                            <div id="eeg-quality-badge" class="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-mono text-xs font-bold transition-colors">
                                ความสมบูรณ์: 0% (ยังไม่เชื่อมต่อ)
                            </div>
                        </div>

                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
                            <div id="ch1-card" class="bg-[#f8fafb] border border-[#e3eaf0] rounded-xl px-3 py-2 transition-colors">
                                <div class="flex items-center justify-between text-xs font-mono">
                                    <span class="font-bold text-slate-700">Ch1 (O1)</span>
                                    <span id="ch1-pct" class="font-bold text-emerald-600">—%</span>
                                </div>
                                <div class="w-full h-1 bg-slate-200/80 rounded-full mt-1.5 overflow-hidden">
                                    <div id="ch1-bar" class="h-full bg-emerald-500 rounded-full transition-all" style="width: 0%"></div>
                                </div>
                            </div>

                            <div id="ch2-card" class="bg-[#f8fafb] border border-[#e3eaf0] rounded-xl px-3 py-2 transition-colors">
                                <div class="flex items-center justify-between text-xs font-mono">
                                    <span class="font-bold text-slate-700">Ch2 (Pz)</span>
                                    <span id="ch2-pct" class="font-bold text-emerald-600">—%</span>
                                </div>
                                <div class="w-full h-1 bg-slate-200/80 rounded-full mt-1.5 overflow-hidden">
                                    <div id="ch2-bar" class="h-full bg-emerald-500 rounded-full transition-all" style="width: 0%"></div>
                                </div>
                            </div>

                            <div id="ch3-card" class="bg-[#f8fafb] border border-[#e3eaf0] rounded-xl px-3 py-2 transition-colors">
                                <div class="flex items-center justify-between text-xs font-mono">
                                    <span class="font-bold text-slate-700">Ch3 (Fz)</span>
                                    <span id="ch3-pct" class="font-bold text-emerald-600">—%</span>
                                </div>
                                <div class="w-full h-1 bg-slate-200/80 rounded-full mt-1.5 overflow-hidden">
                                    <div id="ch3-bar" class="h-full bg-emerald-500 rounded-full transition-all" style="width: 0%"></div>
                                </div>
                            </div>

                            <div id="ch4-card" class="bg-[#f8fafb] border border-[#e3eaf0] rounded-xl px-3 py-2 transition-colors">
                                <div class="flex items-center justify-between text-xs font-mono">
                                    <span class="font-bold text-slate-700">Ch4 (O2)</span>
                                    <span id="ch4-pct" class="font-bold text-emerald-600">—%</span>
                                </div>
                                <div class="w-full h-1 bg-slate-200/80 rounded-full mt-1.5 overflow-hidden">
                                    <div id="ch4-bar" class="h-full bg-emerald-500 rounded-full transition-all" style="width: 0%"></div>
                                </div>
                            </div>
                        </div>

                        <div class="relative w-full h-[235px] bg-white rounded-xl border border-[#dfe7ed] overflow-hidden shadow-inner">
                            <canvas id="eeg-canvas" class="w-full h-full block"></canvas>

                            <div class="absolute top-0 left-0 bottom-0 flex flex-col justify-around py-2 px-2.5 pointer-events-none">
                                <div class="bg-sky-50/95 border border-sky-200 px-2 py-0.5 rounded text-[11px] font-mono font-bold text-sky-700">Ch1 (O1) ±100µV</div>
                                <div class="bg-emerald-50/95 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-mono font-bold text-emerald-700">Ch2 (Pz) ±100µV</div>
                                <div class="bg-indigo-50/95 border border-indigo-200 px-2 py-0.5 rounded text-[11px] font-mono font-bold text-indigo-700">Ch3 (Fz) ±100µV</div>
                                <div class="bg-amber-50/95 border border-amber-200 px-2 py-0.5 rounded text-[11px] font-mono font-bold text-amber-700">Ch4 (O2) ±100µV</div>
                            </div>

                            <div id="eeg-stim-overlay" class="hidden absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-lg bg-teal-50/95 border border-teal-200 text-xs font-mono font-semibold text-[#087f8c] shadow-2xs">
                                SSVEP: <span id="eeg-active-freq" class="font-bold text-slate-900">13 Hz</span>
                            </div>
                        </div>
                    </div>

                    <!-- แถวล่างของคอลัมน์ขวา: ภาพจำลองจอผู้ทดสอบ คู่กับ รายงานผลการจำแนก -->
                    <div class="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch flex-1">
                        <!-- การ์ดซ้าย: ภาพจำลองจอผู้ทดสอบ -->
                        <div class="md:col-span-6 clinical-card p-4 flex flex-col justify-between gap-2.5">
                            <div class="flex items-center justify-between gap-2 border-b border-[#edf1f4] pb-2 shrink-0">
                                <div class="flex items-center gap-2 min-w-0">
                                    <div class="w-7 h-7 rounded-lg bg-[#edf7f7] border border-[#d9eded] text-[#087f8c] flex items-center justify-center shrink-0">
                                        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                                d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                        </svg>
                                    </div>
                                    <div class="min-w-0">
                                        <h3 class="text-sm font-bold text-[#14283f] truncate">ภาพจำลองจอผู้ทดสอบ</h3>
                                    </div>
                                </div>

                                <div class="flex items-center gap-1.5 shrink-0">
                                    <span id="stim-phase-badge" class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#edf7f7] text-[#076875] border border-[#d9eded]">Standby</span>
                                    <button type="button" onclick="openExternalSubjectMonitor()"
                                        class="px-2 py-0.5 rounded-full bg-[#f8fafb] hover:bg-[#edf7f7] text-[#076875] border border-[#d9eded] text-[11px] font-bold transition-all cursor-pointer">
                                        จอที่ 2 ↗
                                    </button>
                                </div>
                            </div>

                            <div onclick="openExternalSubjectMonitor()" title="คลิกเพื่อเปิดหน้าต่างจอที่ 2"
                                class="cursor-pointer group relative w-full flex-1 min-h-[195px] bg-[#808080] rounded-xl border border-slate-300 overflow-hidden flex items-center justify-center shadow-inner">
                                <canvas id="stim-preview-canvas" class="w-full h-full block"></canvas>
                            </div>
                        </div>

                        <!-- การ์ดขวา: รายงานผลการจำแนก (Prediction Log) -->
                        <div class="md:col-span-6 clinical-card p-4 flex flex-col justify-between gap-2.5">
                            <div class="flex items-center justify-between gap-2 border-b border-[#edf1f4] pb-2 shrink-0">
                                <div class="flex items-center gap-2 min-w-0">
                                    <span class="w-2 h-2 rounded-full bg-[#087f8c] shrink-0"></span>
                                    <div class="min-w-0">
                                        <h3 class="text-sm font-bold text-[#14283f] truncate">รายงานผลการจำแนก (Prediction Log)</h3>
                                    </div>
                                </div>

                                <button type="button" onclick="clearClassificationLog()"
                                    class="text-xs font-semibold text-slate-400 hover:text-rose-600 transition-colors cursor-pointer shrink-0">
                                    ล้างรายการ
                                </button>
                            </div>

                            <div class="grid grid-cols-3 gap-2 shrink-0">
                                <div class="bg-white border border-emerald-200 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-1">
                                    <span class="text-xs font-bold text-slate-600 truncate">ถูกต้อง</span>
                                    <span id="clf-correct-count" class="font-mono text-sm font-bold text-emerald-600">0</span>
                                </div>
                                <div class="bg-white border border-rose-200 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-1">
                                    <span class="text-xs font-bold text-slate-600 truncate">ผิดพลาด</span>
                                    <span id="clf-incorrect-count" class="font-mono text-sm font-bold text-rose-600">0</span>
                                </div>
                                <div class="bg-[#edf7f7] border border-[#d9eded] rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-1">
                                    <span class="text-xs font-bold text-[#076875] truncate">แม่นยำ</span>
                                    <span id="clf-live-accuracy" class="font-mono text-sm font-bold text-[#087f8c]">—</span>
                                </div>
                            </div>

                            <div id="clf-log-list" class="flex-1 min-h-[145px] max-h-[155px] overflow-y-auto space-y-1.5 flex flex-col">
                                <div id="clf-empty-state"
                                    class="flex-1 flex flex-col items-center justify-center text-center px-4 py-3 border border-dashed border-slate-200 rounded-xl bg-[#f8fafb]">
                                    <span class="text-xs font-bold text-slate-700">ยังไม่มีผลการจำแนกในชุดนี้</span>
                                    <span class="text-[11px] font-medium text-slate-500 mt-1">เมื่อจบแต่ละรอบ ระบบจะรายงานเป้าหมายและผลที่นี่</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- แถวล่างเต็มความกว้าง (Full-Width 12 คอลัมน์): ตรวจจับดวงตา & PERCLOS -->
            <div class="clinical-card p-4 flex flex-col gap-3 w-full">
                <div class="flex flex-col gap-3 border-b border-[#edf1f4] pb-3">
                    <!-- บรรทัดที่ 1: ไอคอน + หัวข้อ + สูตร PERCLOS -->
                    <div class="flex items-center gap-2.5">
                        <div class="w-8 h-8 rounded-lg bg-[#edf7f7] border border-[#d9eded] text-[#087f8c] flex items-center justify-center shrink-0">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                    d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                    d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                        </div>
                        <div>
                            <h3 class="text-sm font-bold text-[#14283f]">ตรวจจับดวงตา & PERCLOS (Vigilance Level)</h3>
                            <p class="text-[11px] text-slate-500 font-mono">PERCLOS = (Blink + CLOS) / (Blink + Fixation + Saccade + CLOS) • Sliding Average</p>
                        </div>
                    </div>

                    <!-- บรรทัดที่ 2: แถบเลือกโหมด + Dropdown + ปุ่มเปิดกล้อง -->
                    <div class="flex items-center gap-2 flex-wrap">
                        <div class="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
                            <button type="button" id="cam-src-mediapipe"
                                onclick="EyeTrackerClient.setCameraSource('mediapipe')"
                                class="py-1 px-3 rounded-lg bg-white text-[#076875] shadow-2xs ring-1 ring-[#087f8c]/25 text-xs font-bold transition-all cursor-pointer">
                                Webcam + MediaPipe
                            </button>
                            <button type="button" id="cam-src-huskylens"
                                onclick="EyeTrackerClient.setCameraSource('huskylens')"
                                class="py-1 px-3 rounded-lg text-slate-500 hover:text-slate-800 text-xs font-bold transition-all cursor-pointer">
                                HuskyLens 2
                            </button>
                            <button type="button" id="cam-src-huskylens-mp"
                                onclick="EyeTrackerClient.setCameraSource('huskylens_mp')"
                                class="py-1 px-3 rounded-lg text-slate-500 hover:text-slate-800 text-xs font-bold transition-all cursor-pointer">
                                HuskyLens 2 + MediaPipe
                            </button>
                        </div>

                        <!-- Dropdown เลือกตัวกล้อง (อัปเดตอัตโนมัติเมื่อเสียบ/ถอดกล้อง USB) -->
                        <div id="local-camera-picker-wrap" class="inline-flex items-center gap-1.5">
                            <select id="camera-device-select"
                                onchange="EyeTrackerClient.onCameraDeviceChange(this.value)"
                                class="py-1.5 px-3 rounded-full bg-white border border-[#cbd5e1] text-xs font-mono font-semibold text-slate-700 w-[230px] truncate focus:outline-none focus:border-[#087f8c]">
                                <option value="">กำลังค้นหากล้องในเครื่อง...</option>
                            </select>
                            <button type="button" onclick="EyeTrackerClient.refreshCameraDevices(false)" title="ค้นหากล้องใหม่"
                                class="w-8 h-8 rounded-full bg-[#f8fafb] hover:bg-[#edf7f7] border border-[#cbd5e1] text-slate-600 text-xs flex items-center justify-center cursor-pointer transition-all shrink-0">
                                ↻
                            </button>
                        </div>

                        <button type="button" id="btn-toggle-eye-cam"
                            onclick="EyeTrackerClient.toggleRealWebcam(document.getElementById('eye-webcam-video'), document.getElementById('eye-overlay-canvas'), this)"
                            class="px-4 py-1.5 rounded-xl bg-[#087f8c] hover:bg-[#076875] text-white text-xs font-bold transition-all cursor-pointer shrink-0">
                            เปิดกล้อง (MediaPipe)
                        </button>
                    </div>
                </div>

                <!-- แบ่ง 3 คอลัมน์แนวนอนเต็มความกว้าง 12 คอลัมน์ -->
                <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                    <!-- ส่วนที่ 1 (ซ้าย - 4 คอลัมน์): จอกล้อง -->
                    <div class="lg:col-span-4 flex flex-col">
                        <div class="relative w-full h-[185px] bg-slate-900 rounded-xl border border-slate-300 overflow-hidden shadow-inner">
                            <video id="eye-webcam-video" autoplay playsinline muted
                                class="w-full h-full object-cover scale-x-[-1] opacity-85"></video>
                            <img id="huskylens-stream-img" alt="HuskyLens 2 Live Feed"
                                class="hidden absolute inset-0 w-full h-full object-cover" />
                            <canvas id="eye-overlay-canvas" class="absolute inset-0 w-full h-full block"></canvas>
                        </div>
                    </div>

                    <!-- ส่วนที่ 2 (กลาง - 4 คอลัมน์): แดชบอร์ดค่า PERCLOS (0.00 - 1.00) -->
                    <div class="lg:col-span-4 bg-[#edf7f7] border border-[#cbe6e7] rounded-xl p-4 flex flex-col justify-between gap-2.5">
                        <div class="flex items-start justify-between gap-2">
                            <div>
                                <div class="text-xs font-bold text-[#076875]">ดัชนี PERCLOS (ช่วง 0.00 – 1.00)</div>
                                <div class="text-[11px] text-slate-500 mt-0.5">ปรับเรียบด้วย Sliding Average Algorithm</div>
                            </div>
                            <span id="perclos-status-disp" class="px-2.5 py-1 rounded-lg bg-white border border-[#d9eded] text-xs font-bold text-emerald-600 shrink-0">
                                High Vigilance
                            </span>
                        </div>

                        <div class="flex items-baseline justify-between gap-2">
                            <div class="flex items-baseline gap-2">
                                <span id="perclos-value-disp" class="font-mono text-4xl font-extrabold text-emerald-600">0.00</span>
                                <span id="perclos-pct-sub" class="font-mono text-xs font-bold text-slate-500">(0.0%)</span>
                            </div>
                            <div class="text-[11px] font-mono text-slate-600 text-right leading-snug">
                                <div>High Vigilance: &lt; 0.50</div>
                                <div>Low Vigilance: &ge; 0.50</div>
                            </div>
                        </div>

                        <div class="space-y-1">
                            <div class="relative w-full h-2.5 bg-white rounded-full overflow-hidden border border-[#d9eded]">
                                <div id="perclos-progress-bar" class="h-full bg-emerald-500 transition-all duration-300" style="width: 0%"></div>
                                <div class="absolute top-0 bottom-0 left-1/2 w-[2px] bg-slate-500/70" title="เกณฑ์แบ่ง 0.50"></div>
                            </div>
                            <div class="flex justify-between text-[10px] font-mono text-slate-400">
                                <span>0.00 (ตื่นตัว)</span>
                                <span>0.50 (เกณฑ์)</span>
                                <span>1.00 (หลับตา)</span>
                            </div>
                        </div>
                    </div>

                    <!-- ส่วนที่ 3 (ขวา - 4 คอลัมน์): รายละเอียดพฤติกรรมดวงตา 4 กล่อง -->
                    <div class="lg:col-span-4 grid grid-cols-2 gap-2.5">
                        <div class="bg-[#f8fafb] border border-[#e3eaf0] rounded-xl px-3.5 py-3 flex flex-col justify-center">
                            <div class="text-[11px] font-semibold text-slate-500">พฤติกรรมดวงตาปัจจุบัน</div>
                            <div id="gaze-blink-val" class="font-mono text-xs sm:text-sm font-bold text-[#14283f] mt-1 truncate">Fixation (EAR 0.30)</div>
                        </div>

                        <div class="bg-[#f8fafb] border border-[#e3eaf0] rounded-xl px-3.5 py-3 flex flex-col justify-center">
                            <div class="text-[11px] font-semibold text-slate-500">สัดส่วน Blink + CLOS</div>
                            <div id="gaze-coords-val" class="font-mono text-xs sm:text-sm font-bold text-[#14283f] mt-1 truncate">0.0s / 0.0s</div>
                        </div>

                        <div class="bg-[#f8fafb] border border-[#e3eaf0] rounded-xl px-3.5 py-3 flex flex-col justify-center">
                            <div class="text-[11px] font-semibold text-slate-500">จับภาพได้ / ความหน่วง</div>
                            <div id="gaze-confidence-val" class="font-mono text-xs sm:text-sm font-bold text-[#087f8c] mt-1 truncate">รอเปิดกล้อง</div>
                        </div>

                        <div class="bg-[#f8fafb] border border-[#e3eaf0] rounded-xl px-3.5 py-3 flex flex-col justify-center">
                            <div class="text-[11px] font-semibold text-slate-500">แหล่งสัญญาณกล้อง</div>
                            <div id="gaze-focus-status" class="text-xs sm:text-sm font-bold text-slate-700 mt-1 truncate">Standby</div>
                        </div>
                    </div>
                </div>
            </div>
        </section>`;
    }
};
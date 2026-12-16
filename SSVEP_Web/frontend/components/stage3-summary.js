const Stage3Component = {
    render() {
        return `
        <section id="stage-3" class="stage-section hidden space-y-6">
            <div class="clinical-banner p-6 sm:p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
                <div class="relative z-10">
                    <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#9edbd8]">
                        <span class="w-2 h-2 rounded-full bg-[#65d3c7]"></span>
                        <span>ขั้นตอนที่ 03 / 03 — EXPERIMENTAL SUMMARY & DATA EXPORT</span>
                    </div>
                    <h2 class="text-2xl sm:text-3xl font-bold text-white mt-1.5 tracking-tight">
                        สรุปผลการทดลองและส่งออกข้อมูลสัญญาณ</h2>
                    <p class="text-sm sm:text-base text-[#d8eaee] mt-1 max-w-2xl">
                        รวบรวมผลการตอบสนองคลื่น SSVEP และระดับความล้าทั้ง 6 เงื่อนไข สำหรับนำไปวิเคราะห์ข้อมูลต่อ
                    </p>
                </div>

                <div class="relative z-10 flex flex-wrap items-center gap-2.5 shrink-0">
                    <button type="button" onclick="exportSessionCSV()"
                        class="px-4 py-2.5 rounded-xl bg-white hover:bg-[#edf7f7] text-[#076875] text-sm font-bold shadow-sm transition-all flex items-center gap-2 cursor-pointer">
                        <svg class="w-4 h-4 text-[#087f8c]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                        </svg>
                        <span>ส่งออกข้อมูลรวม (.csv)</span>
                    </button>
                    <button type="button" onclick="startNewSubject()"
                        class="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-sm font-bold transition-all cursor-pointer">
                        + ลงทะเบียนอาสาสมัครรายถัดไป
                    </button>
                </div>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <!-- การ์ดที่ 1: สภาวะความล้าประเมินจาก SSVEP -->
                <div id="s3-fatigue-card" class="clinical-card border-2 border-slate-200 p-6 flex flex-col justify-between transition-all">
                    <div>
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="text-sm font-bold uppercase tracking-wider text-slate-600">สภาวะความล้าประเมินจาก SSVEP</span>
                            <span id="s3-fatigue-badge" class="px-2.5 py-1 text-xs font-mono font-bold rounded-lg bg-slate-100 text-slate-600 border border-slate-200">SSVEP Estimate</span>
                        </div>
                        <div class="mt-4 flex items-center gap-4">
                            <div id="s3-fatigue-icon" class="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500 shrink-0">
                                <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                                </svg>
                            </div>
                            <div>
                                <div id="s3-fatigue-title" class="text-xl font-bold text-slate-600">ยังไม่มีข้อมูลการทดลอง</div>
                            </div>
                        </div>
                    </div>
                    <div class="mt-5 pt-4 border-t border-[#edf1f4] flex justify-between text-sm">
                        <span class="text-slate-600 font-medium">ดัชนีความล้าเฉลี่ย (Fatigue Index):</span>
                        <span id="s3-fatigue-idx" class="font-mono font-bold text-slate-600">0.0%</span>
                    </div>
                </div>

                <!-- การ์ดที่ 2: อัตราการตอบสนอง SSVEP เฉลี่ย -->
                <div class="clinical-card p-6 flex flex-col justify-between">
                    <div>
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="text-sm font-bold uppercase tracking-wider text-slate-600">อัตราการตอบสนอง SSVEP เฉลี่ย</span>
                            <span id="s3-cond-pill" class="px-2.5 py-1 text-xs font-mono font-bold rounded-lg bg-[#edf7f7] text-[#076875] border border-[#d9eded]">0 Conditions</span>
                        </div>
                        <div class="mt-4 flex items-baseline gap-3">
                            <div id="s3-accuracy-pct" class="text-3xl font-bold font-mono text-[#14283f]">0.0%</div>
                            <div id="s3-correct-fraction" class="text-base font-bold font-mono text-[#087f8c]">(0 / 0 รอบ)</div>
                        </div>
                        <p class="text-sm text-slate-600 mt-1.5">สัดส่วนความคมชัดของคลื่นความถี่เป้าหมายตลอดการทดลอง</p>
                    </div>
                    <div class="mt-5 pt-4 border-t border-[#edf1f4]">
                        <div class="bg-[#f8fafb] border border-[#e3eaf0] rounded-xl p-3 flex items-center justify-between">
                            <span class="text-sm text-slate-600 font-medium">เงื่อนไขที่เสร็จสิ้นครบถ้วน</span>
                            <span id="s3-completed-blocks" class="font-mono font-bold text-base text-[#076875]">0 / 6 เงื่อนไข</span>
                        </div>
                    </div>
                </div>

                <!-- การ์ดที่ 3: อัตราการทายถูก–ผิด (Classification) -->
                <div class="clinical-card p-6 flex flex-col justify-between">
                    <div>
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-sm font-bold uppercase tracking-wider text-slate-600">อัตราถูก–ผิด (Classification)</span>
                            <span id="s3-sub-badge"
                                class="px-2.5 py-1 text-xs font-mono font-bold rounded-lg bg-[#edf7f7] text-[#076875] border border-[#d9eded]">—</span>
                        </div>

                        <div class="mt-4 grid grid-cols-2 gap-3">
                            <div class="rounded-2xl bg-[#f0fdfa] border border-[#ccfbf1] p-3.5">
                                <div class="flex items-center justify-between">
                                    <span class="text-sm font-bold text-[#0f766e]">✓ ถูกต้อง</span>
                                    <span id="s3-correct-pct-pill"
                                        class="font-mono text-xs font-bold text-[#0f766e] bg-[#ccfbf1]/70 px-2 py-0.5 rounded-md">0.0%</span>
                                </div>
                                <div id="s3-correct-count"
                                    class="font-mono text-2xl font-bold text-[#115e59] mt-1.5">0 <span
                                        class="text-sm font-medium text-[#0f766e]">ครั้ง</span></div>
                            </div>

                            <div class="rounded-2xl bg-[#fff1f2] border border-[#ffe4e6] p-3.5">
                                <div class="flex items-center justify-between">
                                    <span class="text-sm font-bold text-[#e11d48]">✕ ผิด</span>
                                    <span id="s3-wrong-pct-pill"
                                        class="font-mono text-xs font-bold text-[#e11d48] bg-[#ffe4e6] px-2 py-0.5 rounded-md">0.0%</span>
                                </div>
                                <div id="s3-wrong-count"
                                    class="font-mono text-2xl font-bold text-[#be123c] mt-1.5">0 <span
                                        class="text-sm font-medium text-[#e11d48]">ครั้ง</span></div>
                            </div>
                        </div>

                        <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden mt-3.5 flex">
                            <div id="s3-clf-correct-bar"
                                class="h-full bg-[#14b8a6] transition-all duration-300" style="width: 0%"></div>
                            <div id="s3-clf-wrong-bar"
                                class="h-full bg-[#fda4af] transition-all duration-300" style="width: 0%"></div>
                        </div>
                    </div>

                    <div id="s3-total-clf-summary"
                        class="mt-5 pt-3 border-t border-[#edf1f4] flex items-center justify-between text-sm text-slate-600">
                        <span class="font-medium">จำนวนรอบทดสอบทั้งหมด:</span>
                        <span id="s3-total-trials-txt" class="font-mono font-bold text-slate-800">0 รอบ</span>
                    </div>
                </div>
            </div>

            <div class="clinical-card overflow-hidden">
                <div class="px-6 py-4 border-b border-[#edf1f4] flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h3 class="font-bold text-[#14283f] text-base sm:text-lg">ตารางสรุปผลการทดลองแยกตามเงื่อนไขทั้ง 6 แบบ</h3>
                    </div>
                    <span class="px-3.5 py-1.5 rounded-lg bg-[#edf7f7] text-[#076875] border border-[#d9eded] text-sm font-semibold">
                        ข้อมูลพร้อมส่งออก (.csv)
                    </span>
                </div>
                <div class="overflow-x-auto">
                    <table class="w-full text-left border-collapse">
                        <thead class="bg-[#f8fafb] text-slate-700 text-sm uppercase border-b border-[#e3eaf0]">
                            <tr>
                                <th class="py-4 px-6 font-bold">ลำดับ</th>
                                <th class="py-4 px-4 font-bold">รูปแบบตัวกระตุ้น (Stimulus)</th>
                                <th class="py-4 px-4 font-bold">ชุดความถี่ (Frequency Mode)</th>
                                <th class="py-4 px-4 font-bold text-center">ความถี่ที่ตอบสนองถูกต้อง (รอบ)</th>
                                <th class="py-4 px-6 font-bold text-right">อัตราการตอบสนอง SSVEP (%)</th>
                            </tr>
                        </thead>
                        <tbody id="s3-conditions-tbody" class="divide-y divide-[#edf1f4] text-sm">
                            <tr>
                                <td colspan="5" class="py-8 text-center text-slate-500">ยังไม่มีข้อมูลการทดลอง กรุณาลงทะเบียนและเริ่มการทดสอบ</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </section>`;
    }
};
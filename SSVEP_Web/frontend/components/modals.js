const ModalsComponent = {
    render() {
        return `
        <!-- OVERLAY: มุมมองผู้ทดสอบเต็มจอ -->
        <div id="user-pov-modal" class="hidden fixed inset-0 z-50 bg-[#808080] flex items-center justify-center">
            <canvas id="user-pov-canvas" class="w-full h-full block"></canvas>
        </div>

        <!-- MODAL: แจ้งเตือนยังไม่ได้บันทึกข้อมูล -->
        <div id="unsaved-warning-modal"
            class="hidden fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4">
            <div class="bg-white border border-amber-200 rounded-3xl max-w-md w-full shadow-2xl overflow-hidden">
                <div class="bg-amber-50/80 border-b border-amber-200/80 px-6 py-4 flex items-center gap-3">
                    <div class="w-10 h-10 rounded-2xl bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                    </div>
                    <div>
                        <span class="text-[10px] font-bold uppercase tracking-wider text-amber-700">UNSAVED DATA WARNING</span>
                        <h3 class="text-base font-bold text-[#14283f]">ยังไม่ได้บันทึกข้อมูลการทดลอง</h3>
                    </div>
                </div>

                <div class="p-6 space-y-5">
                    <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        คุณยังไม่ได้กดส่งออกข้อมูล (.csv) ของอาสาสมัคร <strong id="unsaved-sub-id-label" class="font-mono text-[#076875]">SUB-01</strong>
                        หากดำเนินการต่อข้อมูลชุดนี้อาจไม่ถูกจัดเก็บในโฟลเดอร์ของคุณ
                    </p>

                    <div class="flex flex-col gap-2.5">
                        <button type="button" onclick="exportAndProceedNewSubject()"
                            class="teal-gradient-btn w-full py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2">
                            <span>บันทึกข้อมูล (.csv) เดี๋ยวนี้ & ไปรายถัดไป</span>
                        </button>
                        <div class="grid grid-cols-2 gap-2.5">
                            <button type="button" onclick="closeUnsavedWarningModal()"
                                class="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all cursor-pointer">
                                กลับไปหน้าสรุป
                            </button>
                            <button type="button" onclick="startNewSubject(true)"
                                class="py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-all cursor-pointer">
                                ข้ามโดยไม่บันทึก
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>`;
    }
};
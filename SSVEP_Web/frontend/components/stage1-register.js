const Stage1Component = {
    render() {
        return `
        <section id="stage-1" class="stage-section registration-stage">
            <div class="registration-layout">
                <aside class="registration-intro">
                    <div class="intro-kicker"><span class="intro-kicker-dot"></span> STUDY PARTICIPANT PORTAL</div>
                    <div class="intro-art" aria-hidden="true">
                        <div class="art-orbit orbit-one"></div>
                        <div class="art-orbit orbit-two"></div>
                        <div class="art-core">
                            <svg viewBox="0 0 64 64" fill="none">
                                <path d="M8 32h9l6-15 11 30 7-19 5 4h10" stroke="currentColor" stroke-width="3"
                                    stroke-linecap="round" stroke-linejoin="round" />
                                <circle cx="32" cy="32" r="28" stroke="currentColor" stroke-width="1.5" opacity=".25" />
                            </svg>
                        </div>
                        <span class="art-chip chip-top">EEG</span>
                        <span class="art-chip chip-bottom">SSVEP</span>
                    </div>
                    <h2>เริ่มต้นการ<br><span>ประเมินความล้า</span></h2>
                    <p class="intro-description !text-base">
                        ลงทะเบียนข้อมูลพื้นฐานของอาสาสมัครก่อนเริ่มการทดลอง</p>
                    <div class="intro-divider"></div>
                    <div class="protocol-note">
                        <div class="note-icon">
                            <svg viewBox="0 0 24 24" fill="none">
                                <path d="M12 3 4.5 6v5.5c0 4.5 3.2 7.8 7.5 9.5 4.3-1.7 7.5-5 7.5-9.5V6L12 3Z"
                                    stroke="currentColor" stroke-width="1.7" />
                                <path d="m9 12 2 2 4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
                                    stroke-linejoin="round" />
                            </svg>
                        </div>
                        <div>
                            <strong class="!text-base">ข้อมูลสำหรับการทดลอง</strong>
                            <p class="!text-xs !leading-relaxed">กรุณาตรวจสอบความถูกต้องก่อนดำเนินการในขั้นตอนถัดไป</p>
                        </div>
                    </div>
                </aside>

                <div class="registration-card">
                    <div class="form-heading">
                        <div>
                            <span class="form-step-label">SUBJECT REGISTRATION</span>
                            <h3>ข้อมูลอาสาสมัคร</h3>
                            <p class="!text-base !text-slate-600 mt-1">กรอกข้อมูลพื้นฐานเพื่อสร้างโปรไฟล์สำหรับการทดลอง</p>
                        </div>
                        <div class="form-heading-icon">
                            <svg viewBox="0 0 24 24" fill="none">
                                <path d="M20 21a8 8 0 0 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" stroke="currentColor"
                                    stroke-width="1.7" stroke-linecap="round" />
                            </svg>
                        </div>
                    </div>

                    <form id="subject-form" onsubmit="handleStage1Submit(event)" class="registration-form">
                        <div class="form-section-caption"><span>01</span> ข้อมูลทั่วไป</div>

                        <div class="form-fields-grid">
                            <div class="field-group">
                                <label for="sub-id">รหัสอาสาสมัคร <span class="field-en">SUBJECT ID</span> <span
                                        class="required-mark">*</span></label>
                                <div class="field-control has-prefix">
                                    <span class="field-prefix">ID</span>
                                    <input type="text" id="sub-id" value="SUB-" placeholder="เช่น SUB-01" required
                                        autocomplete="off" />
                                </div>
                                <p class="field-hint">รหัสประจำตัวสำหรับจัดเก็บข้อมูลการทดลอง</p>
                            </div>
                            <div class="field-group">
                                <label for="sub-age">อายุ <span class="field-en">AGE (YEARS)</span> <span
                                        class="required-mark">*</span></label>
                                <div class="field-control">
                                    <input type="number" id="sub-age" value="" placeholder="กรอกอายุ" min="18" max="80"
                                        required />
                                    <span class="field-suffix">ปี</span>
                                </div>
                            </div>
                            <div class="field-group">
                                <label for="sub-gender">เพศ <span class="field-en">GENDER</span> <span
                                        class="required-mark">*</span></label>
                                <div class="field-control select-control">
                                    <select id="sub-gender" required>
                                        <option value="" disabled selected>เลือกเพศ</option>
                                        <option value="ชาย (Male)">ชาย (Male)</option>
                                        <option value="หญิง (Female)">หญิง (Female)</option>
                                        <option value="ไม่ระบุ (Unspecified)">ไม่ระบุ (Unspecified)</option>
                                    </select>
                                </div>
                            </div>
                            <div class="field-group">
                                <label for="sub-feedback">การรับข้อมูลฟีดแบค <span class="field-en">FEEDBACK</span> <span
                                        class="required-mark">*</span></label>
                                <div class="field-control select-control">
                                    <select id="sub-feedback" required>
                                        <option value="" disabled selected>เลือกการรับข้อมูลฟีดแบค</option>
                                        <option value="true">รับฟีดแบค (Receive)</option>
                                        <option value="false">ไม่รับฟีดแบค (None)</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                        <div class="form-footer">
                            <p><span class="required-mark">*</span> จำเป็นต้องกรอกข้อมูล</p>
                            <button type="submit" class="continue-button">
                                <span>บันทึกและดำเนินการต่อ</span>
                                <svg viewBox="0 0 24 24" fill="none">
                                    <path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.8"
                                        stroke-linecap="round" stroke-linejoin="round" />
                                </svg>
                            </button>
                        </div>
                    </form>
                    <div class="card-footnote !text-xs !font-small">
                        <svg viewBox="0 0 24 24" fill="none">
                            <path d="M12 3 4.5 6v5.5c0 4.5 3.2 7.8 7.5 9.5 4.3-1.7 7.5-5 7.5-9.5V6L12 3Z"
                                stroke="currentColor" stroke-width="1.6" />
                            <path d="m9 12 2 2 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"
                                stroke-linejoin="round" />
                        </svg>
                        ข้อมูลจะถูกใช้เพื่อประกอบการทดลองและการวิเคราะห์ผลเท่านั้น
                    </div>
                </div>
            </div>
        </section>`;
    }
};
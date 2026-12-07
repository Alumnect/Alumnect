package com.alumnect.alumnect_backend.common.enums;

/** Cách khớp người tham gia Google Meet với học viên của Task. */
public enum MentoringMeetMatchMethod {
    /** Khớp theo mã tài khoản Google (users/{id}) */
    GOOGLE_ID,
    /** Khớp theo tên hiển thị (không dấu, không phân biệt hoa thường) */
    DISPLAY_NAME,
    /** Chỉ còn đúng một người tham gia ngoài Mentor nên được coi là học viên (độ tin cậy thấp) */
    ANONYMOUS_FALLBACK,
    /** Không khớp được người tham gia nào */
    NONE
}

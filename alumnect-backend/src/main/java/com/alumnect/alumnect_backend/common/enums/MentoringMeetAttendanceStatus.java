package com.alumnect.alumnect_backend.common.enums;

/** Kết quả đối soát điểm danh của buổi học (dựa trên dữ liệu Google Meet). */
public enum MentoringMeetAttendanceStatus {
    /** Chưa đối soát hoặc chưa có dữ liệu cuộc họp */
    PENDING_CHECK,
    /** Học viên tham gia đạt ngưỡng yêu cầu */
    VERIFIED_PASS,
    /** Học viên tham gia thấp hơn ngưỡng (hoặc không xác định được học viên) - cần xem xét */
    LOW_ATTENDANCE_WARNING,
    /** Học viên không tham gia buổi học */
    NO_SHOW
}

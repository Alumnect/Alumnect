package com.alumnect.alumnect_backend.common.enums;

/** Trạng thái vòng đời của một buổi học trực tuyến Google Meet gắn với Mentoring Task. */
public enum MentoringMeetSessionStatus {
    /** Đã tạo phòng, chờ đến giờ học */
    SCHEDULED,
    /** Google ghi nhận cuộc họp đang diễn ra */
    IN_PROGRESS,
    /** Cuộc họp đã kết thúc và đã có dữ liệu đối soát */
    COMPLETED,
    /** Mentor đã hủy buổi học trước giờ bắt đầu */
    CANCELLED
}

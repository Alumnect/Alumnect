package com.alumnect.alumnect_backend.dto.response.mentorship;

import com.alumnect.alumnect_backend.common.enums.MentoringMeetAttendanceStatus;
import com.alumnect.alumnect_backend.common.enums.MentoringMeetMatchMethod;
import com.alumnect.alumnect_backend.common.enums.MentoringMeetSessionStatus;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

/** Thông tin một buổi học Google Meet (không lộ spaceName / conferenceRecordId nội bộ). */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MentoringMeetSessionResponse {
    private Long id;
    private Long taskId;
    private Long mentorId;
    private String mentorName;
    private Long studentId;
    private String studentName;
    private String title;
    private String meetingUri;
    private String meetingCode;
    private Instant scheduledStartTime;
    private Integer scheduledDurationMinutes;
    private MentoringMeetSessionStatus status;
    private MentoringMeetAttendanceStatus attendanceStatus;
    private MentoringMeetMatchMethod attendanceMatchMethod;
    private Integer menteeAttendedMinutes;
    private Integer mentorAttendedMinutes;
    private BigDecimal attendanceRatio;
    private String attendanceWarningNote;
    private Instant checkedAt;
    private Instant createdAt;
    private Instant updatedAt;
    /** Người gọi (Mentor của Task hoặc Admin) có thể đối soát điểm danh */
    private boolean canCheckAttendance;
    /** Người gọi (Mentor của Task) có thể hủy buổi học */
    private boolean canCancel;
}

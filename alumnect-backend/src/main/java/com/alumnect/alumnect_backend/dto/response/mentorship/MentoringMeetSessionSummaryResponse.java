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

/** Bản rút gọn của buổi học Google Meet, dùng trong bối cảnh tranh chấp của Admin. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MentoringMeetSessionSummaryResponse {
    private Long id;
    private String title;
    private Instant scheduledStartTime;
    private Integer scheduledDurationMinutes;
    private MentoringMeetSessionStatus status;
    private MentoringMeetAttendanceStatus attendanceStatus;
    private Integer menteeAttendedMinutes;
    private Integer mentorAttendedMinutes;
    private BigDecimal attendanceRatio;
    private String attendanceWarningNote;
    private MentoringMeetMatchMethod matchMethod;
}

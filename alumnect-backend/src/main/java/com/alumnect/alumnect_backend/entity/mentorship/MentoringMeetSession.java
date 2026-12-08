package com.alumnect.alumnect_backend.entity.mentorship;

import com.alumnect.alumnect_backend.common.enums.MentoringMeetAttendanceStatus;
import com.alumnect.alumnect_backend.common.enums.MentoringMeetMatchMethod;
import com.alumnect.alumnect_backend.common.enums.MentoringMeetSessionStatus;
import com.alumnect.alumnect_backend.entity.user.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Entity ánh xạ bảng mentoring_meet_sessions — một buổi học trực tuyến qua Google Meet
 * của Mentoring Task, kèm kết quả đối soát điểm danh từ Google Meet REST API.
 */
@Entity
@Table(name = "mentoring_meet_sessions")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MentoringMeetSession {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Task chứa buổi học */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "task_id", nullable = false)
    private MentoringTask task;

    /** Mentor - chủ phòng Meet */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "mentor_id", nullable = false)
    private User mentor;

    /** Học viên đại diện của Task */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "student_id", nullable = false)
    private User student;

    @Column(name = "title", length = 255, nullable = false)
    private String title;

    /** Đường dẫn vào phòng, ví dụ https://meet.google.com/abc-defg-hij */
    @Column(name = "meeting_uri", length = 500, nullable = false)
    private String meetingUri;

    @Column(name = "meeting_code", length = 50)
    private String meetingCode;

    /** Tên tài nguyên space của Google (spaces/xxxx) - chỉ dùng nội bộ */
    @Column(name = "space_name", length = 100, nullable = false)
    private String spaceName;

    /** Mã conferenceRecord đã đối soát (conferenceRecords/xxxx) - chỉ dùng nội bộ */
    @Column(name = "conference_record_id", length = 150)
    private String conferenceRecordId;

    @Column(name = "scheduled_start_time", nullable = false)
    private Instant scheduledStartTime;

    @Column(name = "scheduled_duration_minutes", nullable = false)
    @Builder.Default
    private Integer scheduledDurationMinutes = 60;

    @Column(name = "mentee_attended_minutes")
    private Integer menteeAttendedMinutes;

    @Column(name = "mentor_attended_minutes")
    private Integer mentorAttendedMinutes;

    /** Tỷ lệ tham gia của học viên (%), thang 0.00 - 100.00 */
    @Column(name = "attendance_ratio", precision = 5, scale = 2)
    private BigDecimal attendanceRatio;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", length = 20, nullable = false)
    @Builder.Default
    private MentoringMeetSessionStatus status = MentoringMeetSessionStatus.SCHEDULED;

    @Enumerated(EnumType.STRING)
    @Column(name = "attendance_status", length = 30, nullable = false)
    @Builder.Default
    private MentoringMeetAttendanceStatus attendanceStatus = MentoringMeetAttendanceStatus.PENDING_CHECK;

    @Enumerated(EnumType.STRING)
    @Column(name = "attendance_match_method", length = 30)
    private MentoringMeetMatchMethod attendanceMatchMethod;

    @Column(name = "attendance_warning_note", columnDefinition = "TEXT")
    private String attendanceWarningNote;

    @Column(name = "checked_at")
    private Instant checkedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @PreUpdate
    public void preUpdate() {
        updatedAt = Instant.now();
    }
}

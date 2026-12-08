-- V46: Tích hợp Google Meet cho Mentoring Task
-- 1) Lưu liên kết Google của Mentor (refresh token được MÃ HÓA AES-256-GCM ở tầng ứng dụng).
-- 2) Bảng buổi học trực tuyến (phòng Meet) + kết quả đối soát điểm danh.
ALTER TABLE mentor_profiles
    ADD COLUMN google_meet_refresh_token TEXT,
    ADD COLUMN google_meet_email         VARCHAR(255),
    ADD COLUMN google_meet_user_id       VARCHAR(64),
    ADD COLUMN google_meet_connected_at  TIMESTAMPTZ;

CREATE TABLE mentoring_meet_sessions (
    id                          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    task_id                     BIGINT       NOT NULL,
    mentor_id                   BIGINT       NOT NULL,
    student_id                  BIGINT       NOT NULL,
    title                       VARCHAR(255) NOT NULL,
    meeting_uri                 VARCHAR(500) NOT NULL,
    meeting_code                VARCHAR(50),
    space_name                  VARCHAR(100) NOT NULL,
    conference_record_id        VARCHAR(150),
    scheduled_start_time        TIMESTAMPTZ  NOT NULL,
    scheduled_duration_minutes  INT          NOT NULL DEFAULT 60,
    mentee_attended_minutes     INT,
    mentor_attended_minutes     INT,
    attendance_ratio            DECIMAL(5,2),
    status                      VARCHAR(20)  NOT NULL DEFAULT 'SCHEDULED',
    attendance_status           VARCHAR(30)  NOT NULL DEFAULT 'PENDING_CHECK',
    attendance_match_method     VARCHAR(30),
    attendance_warning_note     TEXT,
    checked_at                  TIMESTAMPTZ,
    created_at                  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at                  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_mentoring_meet_sessions_status CHECK (status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
    CONSTRAINT ck_mentoring_meet_sessions_attendance CHECK (attendance_status IN ('PENDING_CHECK', 'VERIFIED_PASS', 'LOW_ATTENDANCE_WARNING', 'NO_SHOW')),
    CONSTRAINT ck_mentoring_meet_sessions_match CHECK (attendance_match_method IS NULL OR attendance_match_method IN ('GOOGLE_ID', 'DISPLAY_NAME', 'ANONYMOUS_FALLBACK', 'NONE')),
    CONSTRAINT fk_mentoring_meet_sessions_task FOREIGN KEY (task_id) REFERENCES mentoring_tasks(id) ON DELETE CASCADE,
    CONSTRAINT fk_mentoring_meet_sessions_mentor FOREIGN KEY (mentor_id) REFERENCES users(id),
    CONSTRAINT fk_mentoring_meet_sessions_student FOREIGN KEY (student_id) REFERENCES users(id)
);

CREATE INDEX idx_mentoring_meet_sessions_task ON mentoring_meet_sessions(task_id);
CREATE INDEX idx_mentoring_meet_sessions_status_start ON mentoring_meet_sessions(status, scheduled_start_time);

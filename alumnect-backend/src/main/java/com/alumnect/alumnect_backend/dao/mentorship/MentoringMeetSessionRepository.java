package com.alumnect.alumnect_backend.dao.mentorship;

import com.alumnect.alumnect_backend.common.enums.MentoringMeetAttendanceStatus;
import com.alumnect.alumnect_backend.common.enums.MentoringMeetSessionStatus;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringMeetSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

/** Repository truy vấn bảng mentoring_meet_sessions. */
@Repository
public interface MentoringMeetSessionRepository extends JpaRepository<MentoringMeetSession, Long> {

    /** Các buổi học của Task, mới nhất trước. */
    List<MentoringMeetSession> findByTaskIdOrderByScheduledStartTimeDescIdDesc(Long taskId);

    /** Các buổi học chưa đối soát và đã bắt đầu trước mốc thời gian (dùng cho scheduler). */
    List<MentoringMeetSession> findByStatusInAndAttendanceStatusAndScheduledStartTimeBefore(
            Collection<MentoringMeetSessionStatus> statuses,
            MentoringMeetAttendanceStatus attendanceStatus,
            Instant scheduledBefore);
}

package com.alumnect.alumnect_backend.scheduler.mentorship;

import com.alumnect.alumnect_backend.common.enums.MentoringMeetAttendanceStatus;
import com.alumnect.alumnect_backend.common.enums.MentoringMeetSessionStatus;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringMeetSessionRepository;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringMeetSession;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetProperties;
import com.alumnect.alumnect_backend.service.mentorship.MentoringMeetSessionService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Tự động đối soát điểm danh các buổi học Google Meet đã qua giờ kết thúc dự kiến + độ trễ cấu hình.
 * Tắt bằng app.google.meet.scheduler-enabled=false. Lỗi của từng buổi học không làm dừng cả lượt quét.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class MentoringMeetAttendanceScheduler {

    private static final List<MentoringMeetSessionStatus> OPEN_STATUSES =
            List.of(MentoringMeetSessionStatus.SCHEDULED, MentoringMeetSessionStatus.IN_PROGRESS);

    private final MentoringMeetSessionRepository sessionRepository;
    private final MentoringMeetSessionService sessionService;
    private final GoogleMeetProperties properties;

    @Scheduled(cron = "${app.mentoring.meet-attendance-cron:0 */10 * * * *}")
    public void checkFinishedSessions() {
        if (!properties.getMeet().isSchedulerEnabled() || !properties.isConfigured()) {
            return;
        }
        Instant now = Instant.now();
        Duration delay = Duration.ofMinutes(properties.getMeet().getAutoCheckDelayMinutes());
        // Tiền lọc theo giờ bắt đầu; điều kiện giờ kết thúc + độ trễ được kiểm tra chính xác bên dưới
        List<MentoringMeetSession> candidates = sessionRepository
                .findByStatusInAndAttendanceStatusAndScheduledStartTimeBefore(
                        OPEN_STATUSES, MentoringMeetAttendanceStatus.PENDING_CHECK, now.minus(delay));
        int checked = 0;
        for (MentoringMeetSession s : candidates) {
            Instant due = s.getScheduledStartTime().plus(Duration.ofMinutes(s.getScheduledDurationMinutes())).plus(delay);
            if (now.isBefore(due)) {
                continue;
            }
            try {
                sessionService.autoCheckSession(s.getId());
                checked++;
            } catch (Exception e) {
                log.warn("Tự động đối soát buổi học Meet id={} thất bại: {}", s.getId(), e.getMessage());
            }
        }
        if (checked > 0) {
            log.info("Đã tự động đối soát {} buổi học Google Meet", checked);
        }
    }
}

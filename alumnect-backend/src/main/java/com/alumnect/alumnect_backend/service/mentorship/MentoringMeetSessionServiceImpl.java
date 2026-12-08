package com.alumnect.alumnect_backend.service.mentorship;

import com.alumnect.alumnect_backend.common.enums.MentorStatus;
import com.alumnect.alumnect_backend.common.enums.MentoringMeetAttendanceStatus;
import com.alumnect.alumnect_backend.common.enums.MentoringMeetMatchMethod;
import com.alumnect.alumnect_backend.common.enums.MentoringMeetSessionStatus;
import com.alumnect.alumnect_backend.common.enums.MentoringParticipationType;
import com.alumnect.alumnect_backend.common.enums.MentoringTaskStatus;
import com.alumnect.alumnect_backend.common.enums.MentoringWorkingMode;
import com.alumnect.alumnect_backend.dao.mentorship.MentorProfileRepository;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringMeetSessionRepository;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringRequestMemberRepository;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringTaskRepository;
import com.alumnect.alumnect_backend.dao.user.UserRepository;
import com.alumnect.alumnect_backend.dto.request.mentorship.CreateMentoringMeetSessionRequest;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringMeetAttendanceResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringMeetParticipantResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringMeetSessionResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringMeetSessionSummaryResponse;
import com.alumnect.alumnect_backend.entity.mentorship.MentorProfile;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringMeetSession;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringRequestMember;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringTask;
import com.alumnect.alumnect_backend.entity.user.User;
import com.alumnect.alumnect_backend.exception.BadRequestException;
import com.alumnect.alumnect_backend.exception.ConflictException;
import com.alumnect.alumnect_backend.exception.ForbiddenException;
import com.alumnect.alumnect_backend.exception.GoogleMeetReauthRequiredException;
import com.alumnect.alumnect_backend.exception.ResourceNotFoundException;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetException;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetGateway;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ConferenceRecordInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ParticipantInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.SpaceInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetProperties;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetTokenCipher;
import com.alumnect.alumnect_backend.service.mail.MailService;
import com.alumnect.alumnect_backend.service.mentorship.MeetAttendanceCalculator.ParticipantData;
import com.alumnect.alumnect_backend.service.notification.NotificationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;

/**
 * Triển khai dịch vụ buổi học Google Meet. Gọi Google bằng token của Mentor (chủ phòng):
 * tạo phòng ({@code meetings.space.created}) và đọc dữ liệu cuộc họp ({@code meetings.space.readonly}).
 * Xem giới hạn của Google Meet API và thuật toán khớp người tham gia ở {@link MeetAttendanceCalculator}.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MentoringMeetSessionServiceImpl implements MentoringMeetSessionService {

    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));
    private static final Set<MentoringTaskStatus> CREATABLE_TASK_STATUSES =
            Set.of(MentoringTaskStatus.PREPARATION, MentoringTaskStatus.IN_PROGRESS);
    private static final String NOT_CONFIGURED_MESSAGE = "Tính năng Google Meet chưa được cấu hình";
    private static final String REAUTH_MESSAGE = "Phiên liên kết Google đã hết hạn, vui lòng liên kết lại";
    private static final int PAST_TOLERANCE_MINUTES = 5;

    private final MentoringTaskRepository taskRepository;
    private final MentoringMeetSessionRepository sessionRepository;
    private final MentorProfileRepository mentorProfileRepository;
    private final MentoringRequestMemberRepository requestMemberRepository;
    private final UserRepository userRepository;
    private final MentoringGroupService mentoringGroupService;
    private final MentoringConversationService conversationService;
    private final NotificationService notificationService;
    private final MailService mailService;
    private final GoogleMeetGateway gateway;
    private final GoogleMeetTokenCipher cipher;
    private final GoogleMeetProperties properties;

    // ------------------------------------------------------------------ Tạo phòng

    @Override
    @Transactional(noRollbackFor = GoogleMeetReauthRequiredException.class)
    public MentoringMeetSessionResponse createSession(Long currentUserId, Long taskId, CreateMentoringMeetSessionRequest request) {
        requireConfigured();
        MentoringTask task = findTask(taskId);
        if (!task.getMentor().getId().equals(currentUserId)) {
            throw new ForbiddenException("Chỉ Mentor của Task mới được tạo buổi học Google Meet.");
        }
        if (!CREATABLE_TASK_STATUSES.contains(task.getStatus())) {
            throw new ConflictException("Chỉ có thể tạo buổi học khi Task đang ở giai đoạn Chuẩn bị hoặc Đang thực hiện.");
        }
        if (task.getWorkingMode() != MentoringWorkingMode.ONLINE && task.getWorkingMode() != MentoringWorkingMode.BOTH) {
            throw new BadRequestException("Task này hướng dẫn trực tiếp (OFFLINE) nên không thể tạo buổi học Google Meet.");
        }
        Instant start = request.getScheduledStartTime();
        if (start == null || start.isBefore(Instant.now().minus(Duration.ofMinutes(PAST_TOLERANCE_MINUTES)))) {
            throw new BadRequestException("Thời gian bắt đầu không được ở trong quá khứ.");
        }
        int duration = request.getScheduledDurationMinutes() != null ? request.getScheduledDurationMinutes() : 60;
        if (duration < 15 || duration > 480) {
            throw new BadRequestException("Thời lượng buổi học phải từ 15 đến 480 phút.");
        }

        MentorProfile profile = mentorProfileRepository.findByUserId(currentUserId)
                .orElseThrow(() -> new ForbiddenException("Bạn chưa có hồ sơ Mentor."));
        if (profile.getMentorStatus() != MentorStatus.ACTIVE) {
            throw new ForbiddenException("Hồ sơ Mentor của bạn chưa ở trạng thái hoạt động.");
        }
        String accessToken = obtainAccessToken(profile);

        SpaceInfo space;
        try {
            space = gateway.createSpace(accessToken);
        } catch (GoogleMeetException e) {
            throw translate(e);
        }

        MentoringMeetSession saved = sessionRepository.save(MentoringMeetSession.builder()
                .task(task)
                .mentor(task.getMentor())
                .student(task.getStudent())
                .title(request.getTitle().trim())
                .meetingUri(space.meetingUri())
                .meetingCode(space.meetingCode())
                .spaceName(space.name())
                .scheduledStartTime(start)
                .scheduledDurationMinutes(duration)
                .status(MentoringMeetSessionStatus.SCHEDULED)
                .attendanceStatus(MentoringMeetAttendanceStatus.PENDING_CHECK)
                .build());
        log.info("Mentor userId={} tạo buổi học Meet id={} cho taskId={}", currentUserId, saved.getId(), taskId);

        notifyMeetSessionCreated(saved);
        return toResponse(saved, currentUserId, false);
    }

    // ------------------------------------------------------------------ Xem / Hủy

    @Override
    @Transactional(readOnly = true)
    public List<MentoringMeetSessionResponse> getSessions(Long currentUserId, Long taskId) {
        MentoringTask task = findTask(taskId);
        boolean admin = isAdmin(loadUser(currentUserId));
        if (!admin && !task.getMentor().getId().equals(currentUserId) && !task.getStudent().getId().equals(currentUserId)
                && !mentoringGroupService.isActiveMember(task.getRequest(), currentUserId)) {
            throw new ForbiddenException("Bạn không có quyền xem các buổi học của Mentoring Task này.");
        }
        return sessionRepository.findByTaskIdOrderByScheduledStartTimeDescIdDesc(taskId).stream()
                .map(s -> toResponse(s, currentUserId, admin)).toList();
    }

    @Override
    @Transactional
    public MentoringMeetSessionResponse cancelSession(Long currentUserId, Long sessionId) {
        MentoringMeetSession session = findSession(sessionId);
        if (!session.getTask().getMentor().getId().equals(currentUserId)) {
            throw new ForbiddenException("Chỉ Mentor của Task mới được hủy buổi học.");
        }
        if (session.getStatus() != MentoringMeetSessionStatus.SCHEDULED || !session.getScheduledStartTime().isAfter(Instant.now())) {
            throw new ConflictException("Chỉ có thể hủy buổi học đã lên lịch và chưa bắt đầu.");
        }
        session.setStatus(MentoringMeetSessionStatus.CANCELLED);
        MentoringMeetSession saved = sessionRepository.save(session);

        try {
            String mentorName = resolveName(session.getMentor());
            String content = "[Google Meet] " + mentorName + " đã hủy buổi học \"" + session.getTitle()
                    + "\" dự kiến lúc " + TIME.format(session.getScheduledStartTime()) + ".";
            for (User recipient : resolveRecipients(session.getTask())) {
                notificationService.sendMentoringTaskEventNotification(session.getMentor(), recipient, session.getTask(),
                        "MEET_SESSION_CANCELLED", String.valueOf(session.getId()), "Buổi học Google Meet đã bị hủy", content);
            }
            conversationService.postSystemMessage(session.getTask().getConversation(), session.getMentor(), content);
        } catch (Exception e) {
            log.error("Lỗi khi gửi thông báo hủy buổi học Meet id={}: {}", sessionId, e.getMessage());
        }
        return toResponse(saved, currentUserId, false);
    }

    @Override
    @Transactional(readOnly = true)
    public List<MentoringMeetSessionSummaryResponse> getSessionSummaries(Long taskId) {
        return sessionRepository.findByTaskIdOrderByScheduledStartTimeDescIdDesc(taskId).stream()
                .map(s -> MentoringMeetSessionSummaryResponse.builder()
                        .id(s.getId())
                        .title(s.getTitle())
                        .scheduledStartTime(s.getScheduledStartTime())
                        .scheduledDurationMinutes(s.getScheduledDurationMinutes())
                        .status(s.getStatus())
                        .attendanceStatus(s.getAttendanceStatus())
                        .menteeAttendedMinutes(s.getMenteeAttendedMinutes())
                        .mentorAttendedMinutes(s.getMentorAttendedMinutes())
                        .attendanceRatio(s.getAttendanceRatio())
                        .attendanceWarningNote(s.getAttendanceWarningNote())
                        .matchMethod(s.getAttendanceMatchMethod())
                        .build())
                .toList();
    }

    // ------------------------------------------------------------------ Đối soát điểm danh

    @Override
    @Transactional(noRollbackFor = GoogleMeetReauthRequiredException.class)
    public MentoringMeetAttendanceResponse checkSessionAttendance(Long currentUserId, Long sessionId, String conferenceRecordId) {
        MentoringMeetSession session = findSession(sessionId);
        boolean admin = isAdmin(loadUser(currentUserId));
        if (!admin && !session.getMentor().getId().equals(currentUserId)) {
            throw new ForbiddenException("Chỉ Mentor của Task hoặc Quản trị viên mới được đối soát điểm danh.");
        }
        if (session.getStatus() == MentoringMeetSessionStatus.CANCELLED) {
            throw new ConflictException("Buổi học đã bị hủy nên không thể đối soát điểm danh.");
        }
        return performAttendanceCheck(session, conferenceRecordId, currentUserId, admin);
    }

    @Override
    @Transactional(noRollbackFor = GoogleMeetReauthRequiredException.class)
    public void autoCheckSession(Long sessionId) {
        MentoringMeetSession session = sessionRepository.findById(sessionId).orElse(null);
        if (session == null || session.getStatus() == MentoringMeetSessionStatus.CANCELLED
                || session.getAttendanceStatus() != MentoringMeetAttendanceStatus.PENDING_CHECK) {
            return;
        }
        Instant due = session.getScheduledStartTime()
                .plus(Duration.ofMinutes(session.getScheduledDurationMinutes()))
                .plus(Duration.ofMinutes(properties.getMeet().getAutoCheckDelayMinutes()));
        if (Instant.now().isBefore(due)) {
            return;
        }
        performAttendanceCheck(session, null, session.getMentor().getId(), false);
        MentoringMeetAttendanceStatus result = session.getAttendanceStatus();
        if (result == MentoringMeetAttendanceStatus.LOW_ATTENDANCE_WARNING || result == MentoringMeetAttendanceStatus.NO_SHOW) {
            notifyAttendanceWarning(session);
        }
    }

    private MentoringMeetAttendanceResponse performAttendanceCheck(MentoringMeetSession session, String conferenceRecordId,
                                                                   Long currentUserId, boolean admin) {
        requireConfigured();
        MentorProfile profile = mentorProfileRepository.findByUserId(session.getMentor().getId()).orElse(null);
        if (profile == null || isBlank(profile.getGoogleMeetRefreshToken())) {
            throw new BadRequestException("Mentor đã ngắt liên kết Google Meet nên không thể đối soát điểm danh.");
        }
        String accessToken = obtainAccessToken(profile);
        Instant now = Instant.now();
        Instant scheduledEnd = session.getScheduledStartTime().plus(Duration.ofMinutes(session.getScheduledDurationMinutes()));

        ConferenceRecordInfo record;
        List<ParticipantData> participants = new ArrayList<>();
        try {
            List<ConferenceRecordInfo> records = gateway.listConferenceRecords(accessToken, session.getSpaceName());
            record = pickRecord(records, conferenceRecordId);
            if (record == null && !isBlank(conferenceRecordId)) {
                throw new BadRequestException("Không tìm thấy bản ghi cuộc họp này trong phòng Meet của buổi học.");
            }
            if (record != null) {
                for (ParticipantInfo p : gateway.listParticipants(accessToken, record.name())) {
                    participants.add(new ParticipantData(p, gateway.listParticipantSessions(accessToken, p.name())));
                }
            }
        } catch (GoogleMeetException e) {
            throw translate(e);
        }

        session.setCheckedAt(now);

        // Chưa có dữ liệu cuộc họp từ Google
        if (record == null) {
            Instant noShowAfter = scheduledEnd.plus(Duration.ofMinutes(properties.getMeet().getAutoCheckDelayMinutes()));
            if (now.isAfter(noShowAfter)) {
                session.setStatus(MentoringMeetSessionStatus.COMPLETED);
                session.setAttendanceStatus(MentoringMeetAttendanceStatus.NO_SHOW);
                session.setAttendanceMatchMethod(MentoringMeetMatchMethod.NONE);
                session.setMenteeAttendedMinutes(0);
                session.setMentorAttendedMinutes(0);
                session.setAttendanceRatio(BigDecimal.ZERO.setScale(2));
                session.setAttendanceWarningNote("Google Meet không ghi nhận cuộc họp nào trong phòng sau giờ kết thúc dự kiến. "
                        + "Có thể không ai tham gia hoặc dữ liệu chưa kịp đồng bộ; hãy đối soát lại nếu nghi ngờ.");
                MentoringMeetSession saved = sessionRepository.save(session);
                return buildAttendanceResponse(saved, List.of(), currentUserId, admin,
                        "Không có cuộc họp nào được ghi nhận sau giờ kết thúc dự kiến.");
            }
            MentoringMeetSession saved = sessionRepository.save(session);
            return buildAttendanceResponse(saved, List.of(), currentUserId, admin, "Chưa có dữ liệu cuộc họp từ Google");
        }

        boolean ended = record.endTime() != null;
        Instant windowEnd = ended ? record.endTime() : now;
        MeetAttendanceCalculator.Result result = MeetAttendanceCalculator.evaluate(
                participants,
                profile.getGoogleMeetUserId(),
                resolveName(session.getMentor()),
                resolveName(session.getStudent()),
                session.getScheduledDurationMinutes(),
                properties.getMeet().getAttendanceThresholdPercent(),
                record.startTime(),
                windowEnd);

        session.setConferenceRecordId(record.name());
        session.setMenteeAttendedMinutes(result.menteeMinutes());
        session.setMentorAttendedMinutes(result.mentorMinutes());
        session.setAttendanceRatio(result.ratio());
        session.setAttendanceMatchMethod(result.matchMethod());
        session.setAttendanceWarningNote(result.note());
        String message;
        if (ended) {
            session.setStatus(MentoringMeetSessionStatus.COMPLETED);
            session.setAttendanceStatus(result.status());
            message = "Đã đối soát điểm danh xong.";
        } else {
            // Cuộc họp còn diễn ra: chỉ cập nhật số liệu tạm thời, chưa chốt kết quả
            session.setStatus(MentoringMeetSessionStatus.IN_PROGRESS);
            session.setAttendanceStatus(MentoringMeetAttendanceStatus.PENDING_CHECK);
            message = "Cuộc họp đang diễn ra, số liệu mang tính tạm thời. Hãy đối soát lại sau khi buổi học kết thúc.";
        }
        MentoringMeetSession saved = sessionRepository.save(session);

        List<MentoringMeetParticipantResponse> details = result.participants().stream()
                .map(c -> MentoringMeetParticipantResponse.builder()
                        .displayName(c.displayName()).role(c.role()).minutes(c.minutes())
                        .matchMethod(c.matchMethod().name()).build())
                .toList();
        return buildAttendanceResponse(saved, details, currentUserId, admin, message);
    }

    private MentoringMeetAttendanceResponse buildAttendanceResponse(MentoringMeetSession session,
                                                                    List<MentoringMeetParticipantResponse> participants,
                                                                    Long currentUserId, boolean admin, String message) {
        return MentoringMeetAttendanceResponse.builder()
                .session(toResponse(session, currentUserId, admin))
                .participants(participants)
                .message(message)
                .build();
    }

    /** Chọn conferenceRecord theo mã chỉ định hoặc bản ghi mới nhất. */
    private ConferenceRecordInfo pickRecord(List<ConferenceRecordInfo> records, String conferenceRecordId) {
        if (records == null || records.isEmpty()) {
            return null;
        }
        if (!isBlank(conferenceRecordId)) {
            String wanted = conferenceRecordId.startsWith("conferenceRecords/") ? conferenceRecordId : "conferenceRecords/" + conferenceRecordId;
            return records.stream().filter(r -> wanted.equals(r.name())).findFirst().orElse(null);
        }
        return records.stream()
                .max(Comparator.comparing(ConferenceRecordInfo::startTime, Comparator.nullsFirst(Comparator.naturalOrder())))
                .orElse(null);
    }

    // ------------------------------------------------------------------ Thông báo

    /** Gửi email, thông báo trong app và tin nhắn hệ thống; mọi lỗi chỉ được ghi log. */
    void notifyMeetSessionCreated(MentoringMeetSession session) {
        MentoringTask task = session.getTask();
        String mentorName = resolveName(session.getMentor());
        String when = TIME.format(session.getScheduledStartTime());
        String content = "[Google Meet] " + mentorName + " đã tạo buổi học trực tuyến \"" + session.getTitle() + "\" lúc " + when
                + " (" + session.getScheduledDurationMinutes() + " phút). Tham gia tại: " + session.getMeetingUri();
        List<User> recipients = List.of();
        try {
            recipients = resolveRecipients(task);
        } catch (Exception e) {
            log.error("Không xác định được người nhận thông báo buổi học Meet id={}: {}", session.getId(), e.getMessage());
        }
        for (User recipient : recipients) {
            try {
                mailService.sendMentoringMeetSessionEmail(recipient.getEmail(), resolveName(recipient), mentorName,
                        task.getTaskTitle(), session.getMeetingUri(), session.getScheduledStartTime(), session.getScheduledDurationMinutes());
            } catch (Exception e) {
                log.error("Lỗi gửi email buổi học Meet id={}: {}", session.getId(), e.getMessage());
            }
            try {
                notificationService.sendMentoringTaskEventNotification(session.getMentor(), recipient, task, "MEET_SESSION",
                        String.valueOf(session.getId()), "Buổi học Google Meet mới",
                        mentorName + " đã tạo buổi học \"" + session.getTitle() + "\" lúc " + when + ".");
            } catch (Exception e) {
                log.error("Lỗi gửi thông báo buổi học Meet id={}: {}", session.getId(), e.getMessage());
            }
        }
        try {
            conversationService.postSystemMessage(task.getConversation(), session.getMentor(), content);
        } catch (Exception e) {
            log.error("Lỗi đăng tin nhắn hệ thống buổi học Meet id={}: {}", session.getId(), e.getMessage());
        }
    }

    private void notifyAttendanceWarning(MentoringMeetSession session) {
        try {
            MentoringTask task = session.getTask();
            boolean noShow = session.getAttendanceStatus() == MentoringMeetAttendanceStatus.NO_SHOW;
            String title = noShow ? "Học viên vắng mặt buổi học Google Meet" : "Cảnh báo tham gia buổi học Google Meet";
            String detail = session.getAttendanceWarningNote() != null ? session.getAttendanceWarningNote() : "";
            notificationService.sendMentoringTaskEventNotification(null, session.getMentor(), task, "MEET_ATTENDANCE",
                    String.valueOf(session.getId()), title,
                    "Buổi học \"" + session.getTitle() + "\": " + detail + " Bạn có thể xem và đối soát lại trong Workspace của Task.");
            for (User recipient : resolveRecipients(task)) {
                notificationService.sendMentoringTaskEventNotification(null, recipient, task, "MEET_ATTENDANCE",
                        String.valueOf(session.getId()), title,
                        "Hệ thống ghi nhận " + (noShow ? "bạn không tham gia" : "bạn tham gia chưa đủ thời lượng")
                                + " buổi học \"" + session.getTitle() + "\". Nếu có sai sót, vui lòng liên hệ Mentor để làm rõ.");
            }
        } catch (Exception e) {
            log.error("Lỗi gửi cảnh báo điểm danh buổi học Meet id={}: {}", session.getId(), e.getMessage());
        }
    }

    /** Học viên của Task và (với Task nhóm) mọi thành viên trong snapshot Request. */
    private List<User> resolveRecipients(MentoringTask task) {
        List<User> result = new ArrayList<>();
        result.add(task.getStudent());
        if (task.getParticipationType() == MentoringParticipationType.GROUP && task.getRequest() != null) {
            for (MentoringRequestMember m : requestMemberRepository.findByRequestId(task.getRequest().getId())) {
                User u = m.getUser();
                if (u != null && result.stream().noneMatch(x -> x.getId().equals(u.getId()))
                        && !u.getId().equals(task.getMentor().getId())) {
                    result.add(u);
                }
            }
        }
        return result;
    }

    // ------------------------------------------------------------------ Tiện ích

    /** Giải mã refresh token và đổi lấy access token; invalid_grant sẽ xóa liên kết hỏng. */
    private String obtainAccessToken(MentorProfile profile) {
        if (isBlank(profile.getGoogleMeetRefreshToken())) {
            throw new ConflictException("Mentor chưa liên kết Google Meet. Vui lòng liên kết tài khoản Google trước.");
        }
        String refreshToken;
        try {
            refreshToken = cipher.decrypt(profile.getGoogleMeetRefreshToken());
        } catch (IllegalStateException e) {
            clearLink(profile);
            throw new GoogleMeetReauthRequiredException(REAUTH_MESSAGE);
        }
        try {
            return gateway.refreshAccessToken(refreshToken).accessToken();
        } catch (GoogleMeetException e) {
            if (e.getKind() == GoogleMeetException.Kind.INVALID_GRANT) {
                clearLink(profile);
                throw new GoogleMeetReauthRequiredException(REAUTH_MESSAGE);
            }
            throw translate(e);
        }
    }

    private void clearLink(MentorProfile profile) {
        profile.setGoogleMeetRefreshToken(null);
        profile.setGoogleMeetEmail(null);
        profile.setGoogleMeetUserId(null);
        profile.setGoogleMeetConnectedAt(null);
        mentorProfileRepository.save(profile);
        log.warn("Đã xóa liên kết Google Meet hỏng của mentorProfileId={}", profile.getId());
    }

    private BadRequestException translate(GoogleMeetException e) {
        if (e.getKind() == GoogleMeetException.Kind.INVALID_GRANT) {
            return new GoogleMeetReauthRequiredException(REAUTH_MESSAGE);
        }
        return new BadRequestException(e.getMessage());
    }

    private void requireConfigured() {
        if (!properties.isConfigured()) {
            throw new BadRequestException(NOT_CONFIGURED_MESSAGE);
        }
    }

    private MentoringTask findTask(Long taskId) {
        return taskRepository.findById(taskId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy Mentoring Task với ID: " + taskId));
    }

    private MentoringMeetSession findSession(Long sessionId) {
        return sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy buổi học Google Meet với ID: " + sessionId));
    }

    private User loadUser(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thông tin người dùng đang đăng nhập."));
    }

    private boolean isAdmin(User user) {
        return user != null && user.getRole() != null
                && ("ADMIN".equalsIgnoreCase(user.getRole().getName()) || "ROLE_ADMIN".equalsIgnoreCase(user.getRole().getName()));
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private String resolveName(User user) {
        if (user != null && user.getProfile() != null && user.getProfile().getFullName() != null
                && !user.getProfile().getFullName().isBlank()) {
            return user.getProfile().getFullName().trim();
        }
        return user != null && user.getEmail() != null ? user.getEmail() : "Người dùng";
    }

    private MentoringMeetSessionResponse toResponse(MentoringMeetSession s, Long currentUserId, boolean admin) {
        boolean isMentor = currentUserId != null && s.getMentor().getId().equals(currentUserId);
        boolean notCancelled = s.getStatus() != MentoringMeetSessionStatus.CANCELLED;
        return MentoringMeetSessionResponse.builder()
                .id(s.getId())
                .taskId(s.getTask().getId())
                .mentorId(s.getMentor().getId())
                .mentorName(resolveName(s.getMentor()))
                .studentId(s.getStudent().getId())
                .studentName(resolveName(s.getStudent()))
                .title(s.getTitle())
                .meetingUri(s.getMeetingUri())
                .meetingCode(s.getMeetingCode())
                .scheduledStartTime(s.getScheduledStartTime())
                .scheduledDurationMinutes(s.getScheduledDurationMinutes())
                .status(s.getStatus())
                .attendanceStatus(s.getAttendanceStatus())
                .attendanceMatchMethod(s.getAttendanceMatchMethod())
                .menteeAttendedMinutes(s.getMenteeAttendedMinutes())
                .mentorAttendedMinutes(s.getMentorAttendedMinutes())
                .attendanceRatio(s.getAttendanceRatio())
                .attendanceWarningNote(s.getAttendanceWarningNote())
                .checkedAt(s.getCheckedAt())
                .createdAt(s.getCreatedAt())
                .updatedAt(s.getUpdatedAt())
                .canCheckAttendance((isMentor || admin) && notCancelled)
                .canCancel(isMentor && s.getStatus() == MentoringMeetSessionStatus.SCHEDULED
                        && s.getScheduledStartTime().isAfter(Instant.now()))
                .build();
    }
}

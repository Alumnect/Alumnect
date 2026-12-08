package com.alumnect.alumnect_backend.unit;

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
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringMeetSessionResponse;
import com.alumnect.alumnect_backend.entity.mentorship.MentorProfile;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringMeetSession;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringRequest;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringTask;
import com.alumnect.alumnect_backend.entity.message.Conversation;
import com.alumnect.alumnect_backend.entity.user.Role;
import com.alumnect.alumnect_backend.entity.user.User;
import com.alumnect.alumnect_backend.entity.user.UserProfile;
import com.alumnect.alumnect_backend.exception.BadRequestException;
import com.alumnect.alumnect_backend.exception.ConflictException;
import com.alumnect.alumnect_backend.exception.ForbiddenException;
import com.alumnect.alumnect_backend.exception.GoogleMeetReauthRequiredException;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetException;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetGateway;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ConferenceRecordInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ParticipantInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ParticipantType;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.SessionInterval;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.SpaceInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.TokenResponse;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetProperties;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetTokenCipher;
import com.alumnect.alumnect_backend.service.mail.MailService;
import com.alumnect.alumnect_backend.service.mentorship.MentoringConversationService;
import com.alumnect.alumnect_backend.service.mentorship.MentoringGroupService;
import com.alumnect.alumnect_backend.service.mentorship.MentoringMeetSessionServiceImpl;
import com.alumnect.alumnect_backend.service.notification.NotificationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Unit Test FE-70: Google Meet - tạo phòng, xem, hủy và đối soát điểm danh (mock GoogleMeetGateway, không gọi mạng).
 */
@ExtendWith(MockitoExtension.class)
@DisplayName("FE-70 Google Meet - Meet sessions")
class FE70_MentoringMeetSessionTest {

    private static final Long MENTOR_ID = 10L;
    private static final Long STUDENT_ID = 20L;
    private static final Long OTHER_ID = 30L;
    private static final Long ADMIN_ID = 40L;
    private static final Long TASK_ID = 100L;
    private static final Long SESSION_ID = 500L;
    private static final String KEY = Base64.getEncoder().encodeToString("0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8));

    @Mock private MentoringTaskRepository taskRepository;
    @Mock private MentoringMeetSessionRepository sessionRepository;
    @Mock private MentorProfileRepository mentorProfileRepository;
    @Mock private MentoringRequestMemberRepository requestMemberRepository;
    @Mock private UserRepository userRepository;
    @Mock private MentoringGroupService mentoringGroupService;
    @Mock private MentoringConversationService conversationService;
    @Mock private NotificationService notificationService;
    @Mock private MailService mailService;
    @Mock private GoogleMeetGateway gateway;

    private GoogleMeetProperties props;
    private GoogleMeetTokenCipher cipher;
    private MentoringMeetSessionServiceImpl service;

    private User mentor;
    private User student;
    private User admin;
    private MentoringTask task;
    private MentorProfile profile;
    private Conversation conversation;

    @BeforeEach
    void setUp() {
        props = new GoogleMeetProperties();
        props.setClientId("cid");
        props.setClientSecret("secret");
        props.getMeet().setTokenEncryptionKey(KEY);
        cipher = new GoogleMeetTokenCipher(props);
        service = new MentoringMeetSessionServiceImpl(taskRepository, sessionRepository, mentorProfileRepository,
                requestMemberRepository, userRepository, mentoringGroupService, conversationService, notificationService,
                mailService, gateway, cipher, props);

        mentor = User.builder().id(MENTOR_ID).email("mentor@fpt.edu.vn")
                .profile(UserProfile.builder().fullName("Trần Mentor").build()).build();
        student = User.builder().id(STUDENT_ID).email("student@fpt.edu.vn")
                .profile(UserProfile.builder().fullName("Nguyễn Văn An").build()).build();
        admin = User.builder().id(ADMIN_ID).email("admin@fpt.edu.vn").role(Role.builder().name("ADMIN").build()).build();
        conversation = new Conversation();
        MentoringRequest request = new MentoringRequest();
        task = MentoringTask.builder().id(TASK_ID).mentor(mentor).student(student).request(request).conversation(conversation)
                .taskTitle("Review CV").status(MentoringTaskStatus.IN_PROGRESS)
                .workingMode(MentoringWorkingMode.ONLINE).participationType(MentoringParticipationType.INDIVIDUAL).build();
        profile = MentorProfile.builder().id(7L).user(mentor).mentorStatus(MentorStatus.ACTIVE)
                .googleMeetRefreshToken(cipher.encrypt("refresh-token")).googleMeetUserId("gid-mentor")
                .googleMeetEmail("mentor@gmail.com").build();
    }

    private CreateMentoringMeetSessionRequest request(Instant start) {
        return CreateMentoringMeetSessionRequest.builder().title("Buổi 1").scheduledStartTime(start).scheduledDurationMinutes(60).build();
    }

    private void stubCreateHappyPath() {
        when(taskRepository.findById(TASK_ID)).thenReturn(Optional.of(task));
        when(mentorProfileRepository.findByUserId(MENTOR_ID)).thenReturn(Optional.of(profile));
        when(gateway.refreshAccessToken("refresh-token")).thenReturn(new TokenResponse("access", null, 3600L, null, null));
        when(gateway.createSpace("access")).thenReturn(new SpaceInfo("spaces/abc", "https://meet.google.com/abc-defg-hij", "abc-defg-hij"));
        when(sessionRepository.save(any(MentoringMeetSession.class))).thenAnswer(inv -> {
            MentoringMeetSession s = inv.getArgument(0);
            s.setId(SESSION_ID);
            return s;
        });
    }

    // ---------------------------------------------------------------- Tạo phòng

    @Test
    @DisplayName("UTCID01: Tạo phòng thành công, lưu SCHEDULED/PENDING_CHECK và gửi đủ thông báo")
    void createSuccess() {
        stubCreateHappyPath();

        MentoringMeetSessionResponse res = service.createSession(MENTOR_ID, TASK_ID, request(Instant.now().plus(Duration.ofHours(2))));

        assertThat(res.getId()).isEqualTo(SESSION_ID);
        assertThat(res.getMeetingUri()).isEqualTo("https://meet.google.com/abc-defg-hij");
        assertThat(res.getStatus()).isEqualTo(MentoringMeetSessionStatus.SCHEDULED);
        assertThat(res.getAttendanceStatus()).isEqualTo(MentoringMeetAttendanceStatus.PENDING_CHECK);
        assertThat(res.isCanCancel()).isTrue();
        assertThat(res.isCanCheckAttendance()).isTrue();
        verify(mailService).sendMentoringMeetSessionEmail(eq("student@fpt.edu.vn"), anyString(), anyString(), eq("Review CV"),
                eq("https://meet.google.com/abc-defg-hij"), any(Instant.class), eq(60));
        verify(notificationService).sendMentoringTaskEventNotification(eq(mentor), eq(student), eq(task), eq("MEET_SESSION"),
                eq(String.valueOf(SESSION_ID)), anyString(), anyString());
        verify(conversationService).postSystemMessage(eq(conversation), eq(mentor), anyString());
    }

    @Test
    @DisplayName("UTCID02: Lỗi gửi thông báo không làm hỏng việc tạo phòng")
    void createNotificationFailureIgnored() {
        stubCreateHappyPath();
        org.mockito.Mockito.doThrow(new RuntimeException("smtp down")).when(mailService)
                .sendMentoringMeetSessionEmail(anyString(), anyString(), anyString(), anyString(), anyString(), any(), any());
        org.mockito.Mockito.doThrow(new RuntimeException("ws down")).when(conversationService).postSystemMessage(any(), any(), anyString());

        MentoringMeetSessionResponse res = service.createSession(MENTOR_ID, TASK_ID, request(Instant.now().plus(Duration.ofHours(1))));
        assertThat(res.getId()).isEqualTo(SESSION_ID);
    }

    @Test
    @DisplayName("UTCID03: Không phải Mentor của Task -> 403")
    void createNotTaskMentor() {
        when(taskRepository.findById(TASK_ID)).thenReturn(Optional.of(task));
        assertThatThrownBy(() -> service.createSession(OTHER_ID, TASK_ID, request(Instant.now().plus(Duration.ofHours(1)))))
                .isInstanceOf(ForbiddenException.class);
        verify(gateway, never()).createSpace(anyString());
    }

    @Test
    @DisplayName("UTCID04: Task đã COMPLETED/DISPUTED không được tạo buổi học")
    void createInvalidTaskStatus() {
        task.setStatus(MentoringTaskStatus.DISPUTED);
        when(taskRepository.findById(TASK_ID)).thenReturn(Optional.of(task));
        assertThatThrownBy(() -> service.createSession(MENTOR_ID, TASK_ID, request(Instant.now().plus(Duration.ofHours(1)))))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    @DisplayName("UTCID05: Task OFFLINE không được tạo buổi học Meet")
    void createOfflineTask() {
        task.setWorkingMode(MentoringWorkingMode.OFFLINE);
        when(taskRepository.findById(TASK_ID)).thenReturn(Optional.of(task));
        assertThatThrownBy(() -> service.createSession(MENTOR_ID, TASK_ID, request(Instant.now().plus(Duration.ofHours(1)))))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("OFFLINE");
    }

    @Test
    @DisplayName("UTCID06: Thời gian bắt đầu quá khứ (hơn 5 phút) bị từ chối")
    void createPastTime() {
        when(taskRepository.findById(TASK_ID)).thenReturn(Optional.of(task));
        assertThatThrownBy(() -> service.createSession(MENTOR_ID, TASK_ID, request(Instant.now().minus(Duration.ofMinutes(30)))))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("quá khứ");
    }

    @Test
    @DisplayName("UTCID07: Mentor chưa liên kết Google Meet -> 409")
    void createNotLinked() {
        profile.setGoogleMeetRefreshToken(null);
        when(taskRepository.findById(TASK_ID)).thenReturn(Optional.of(task));
        when(mentorProfileRepository.findByUserId(MENTOR_ID)).thenReturn(Optional.of(profile));
        assertThatThrownBy(() -> service.createSession(MENTOR_ID, TASK_ID, request(Instant.now().plus(Duration.ofHours(1)))))
                .isInstanceOf(ConflictException.class).hasMessageContaining("chưa liên kết Google Meet");
    }

    @Test
    @DisplayName("UTCID08: Google trả invalid_grant -> xóa token hỏng và báo liên kết lại")
    void createInvalidGrant() {
        when(taskRepository.findById(TASK_ID)).thenReturn(Optional.of(task));
        when(mentorProfileRepository.findByUserId(MENTOR_ID)).thenReturn(Optional.of(profile));
        when(gateway.refreshAccessToken("refresh-token"))
                .thenThrow(new GoogleMeetException(GoogleMeetException.Kind.INVALID_GRANT, "invalid"));

        assertThatThrownBy(() -> service.createSession(MENTOR_ID, TASK_ID, request(Instant.now().plus(Duration.ofHours(1)))))
                .isInstanceOf(GoogleMeetReauthRequiredException.class).hasMessageContaining("liên kết lại");
        assertThat(profile.getGoogleMeetRefreshToken()).isNull();
        assertThat(profile.getGoogleMeetUserId()).isNull();
        verify(mentorProfileRepository).save(profile);
        verify(gateway, never()).createSpace(anyString());
    }

    @Test
    @DisplayName("UTCID09: Chưa cấu hình Google Meet -> báo lỗi rõ ràng")
    void createNotConfigured() {
        props.setClientSecret("");
        assertThatThrownBy(() -> service.createSession(MENTOR_ID, TASK_ID, request(Instant.now().plus(Duration.ofHours(1)))))
                .isInstanceOf(BadRequestException.class).hasMessage("Tính năng Google Meet chưa được cấu hình");
    }

    // ---------------------------------------------------------------- Xem / Hủy

    private MentoringMeetSession sessionEntity(Instant start, MentoringMeetSessionStatus status) {
        return MentoringMeetSession.builder().id(SESSION_ID).task(task).mentor(mentor).student(student).title("Buổi 1")
                .meetingUri("https://meet.google.com/abc").spaceName("spaces/abc").scheduledStartTime(start)
                .scheduledDurationMinutes(60).status(status).attendanceStatus(MentoringMeetAttendanceStatus.PENDING_CHECK).build();
    }

    @Test
    @DisplayName("UTCID10: Mentor, học viên, thành viên nhóm và Admin xem được; người ngoài bị 403")
    void getSessionsAccess() {
        when(taskRepository.findById(TASK_ID)).thenReturn(Optional.of(task));
        when(userRepository.findById(any())).thenAnswer(inv -> {
            Long id = inv.getArgument(0);
            return Optional.of(id.equals(ADMIN_ID) ? admin : id.equals(MENTOR_ID) ? mentor : id.equals(STUDENT_ID) ? student
                    : User.builder().id(id).email("x@x").build());
        });
        when(sessionRepository.findByTaskIdOrderByScheduledStartTimeDescIdDesc(TASK_ID))
                .thenReturn(List.of(sessionEntity(Instant.now().plus(Duration.ofDays(1)), MentoringMeetSessionStatus.SCHEDULED)));
        when(mentoringGroupService.isActiveMember(task.getRequest(), 31L)).thenReturn(true);
        when(mentoringGroupService.isActiveMember(task.getRequest(), OTHER_ID)).thenReturn(false);

        assertThat(service.getSessions(MENTOR_ID, TASK_ID).get(0).isCanCancel()).isTrue();
        MentoringMeetSessionResponse forStudent = service.getSessions(STUDENT_ID, TASK_ID).get(0);
        assertThat(forStudent.isCanCancel()).isFalse();
        assertThat(forStudent.isCanCheckAttendance()).isFalse();
        assertThat(service.getSessions(31L, TASK_ID)).hasSize(1);
        assertThat(service.getSessions(ADMIN_ID, TASK_ID).get(0).isCanCheckAttendance()).isTrue();
        assertThatThrownBy(() -> service.getSessions(OTHER_ID, TASK_ID)).isInstanceOf(ForbiddenException.class);
    }

    @Test
    @DisplayName("UTCID11: Mentor hủy buổi học SCHEDULED chưa bắt đầu và thông báo học viên")
    void cancelSuccess() {
        MentoringMeetSession s = sessionEntity(Instant.now().plus(Duration.ofHours(3)), MentoringMeetSessionStatus.SCHEDULED);
        when(sessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(s));
        when(sessionRepository.save(s)).thenReturn(s);

        MentoringMeetSessionResponse res = service.cancelSession(MENTOR_ID, SESSION_ID);

        assertThat(res.getStatus()).isEqualTo(MentoringMeetSessionStatus.CANCELLED);
        verify(notificationService).sendMentoringTaskEventNotification(eq(mentor), eq(student), eq(task),
                eq("MEET_SESSION_CANCELLED"), anyString(), anyString(), anyString());
        verify(conversationService).postSystemMessage(eq(conversation), eq(mentor), anyString());
    }

    @Test
    @DisplayName("UTCID12: Hủy bởi người khác, buổi đã bắt đầu hoặc đã hủy đều bị từ chối")
    void cancelRejected() {
        MentoringMeetSession future = sessionEntity(Instant.now().plus(Duration.ofHours(3)), MentoringMeetSessionStatus.SCHEDULED);
        when(sessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(future));
        assertThatThrownBy(() -> service.cancelSession(STUDENT_ID, SESSION_ID)).isInstanceOf(ForbiddenException.class);

        MentoringMeetSession started = sessionEntity(Instant.now().minus(Duration.ofMinutes(10)), MentoringMeetSessionStatus.SCHEDULED);
        when(sessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(started));
        assertThatThrownBy(() -> service.cancelSession(MENTOR_ID, SESSION_ID)).isInstanceOf(ConflictException.class);

        MentoringMeetSession cancelled = sessionEntity(Instant.now().plus(Duration.ofHours(3)), MentoringMeetSessionStatus.CANCELLED);
        when(sessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(cancelled));
        assertThatThrownBy(() -> service.cancelSession(MENTOR_ID, SESSION_ID)).isInstanceOf(ConflictException.class);
    }

    // ---------------------------------------------------------------- Đối soát

    private void stubAttendanceBasics(MentoringMeetSession s) {
        when(sessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(s));
        when(userRepository.findById(MENTOR_ID)).thenReturn(Optional.of(mentor));
        when(mentorProfileRepository.findByUserId(MENTOR_ID)).thenReturn(Optional.of(profile));
        when(gateway.refreshAccessToken("refresh-token")).thenReturn(new TokenResponse("access", null, 3600L, null, null));
        when(sessionRepository.save(any(MentoringMeetSession.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private void stubConference(Instant start, Instant end, int menteeMinutes) {
        when(gateway.listConferenceRecords("access", "spaces/abc"))
                .thenReturn(List.of(new ConferenceRecordInfo("conferenceRecords/cr1", start, end)));
        ParticipantInfo m = new ParticipantInfo("conferenceRecords/cr1/participants/pm", "Trần Mentor", "gid-mentor", ParticipantType.SIGNED_IN);
        ParticipantInfo st = new ParticipantInfo("conferenceRecords/cr1/participants/ps", "nguyen van an", null, ParticipantType.ANONYMOUS);
        when(gateway.listParticipants("access", "conferenceRecords/cr1")).thenReturn(List.of(m, st));
        when(gateway.listParticipantSessions("access", m.name())).thenReturn(List.of(new SessionInterval(start, end)));
        when(gateway.listParticipantSessions("access", st.name()))
                .thenReturn(List.of(new SessionInterval(start, start.plus(Duration.ofMinutes(menteeMinutes)))));
    }

    @Test
    @DisplayName("UTCID13: Đối soát đạt (>= 80%) -> VERIFIED_PASS, COMPLETED, khớp theo tên")
    void attendancePass() {
        Instant start = Instant.now().minus(Duration.ofHours(3));
        MentoringMeetSession s = sessionEntity(start, MentoringMeetSessionStatus.SCHEDULED);
        stubAttendanceBasics(s);
        stubConference(start, start.plus(Duration.ofMinutes(60)), 48);

        MentoringMeetAttendanceResponse res = service.checkSessionAttendance(MENTOR_ID, SESSION_ID, null);

        assertThat(res.getSession().getAttendanceStatus()).isEqualTo(MentoringMeetAttendanceStatus.VERIFIED_PASS);
        assertThat(res.getSession().getStatus()).isEqualTo(MentoringMeetSessionStatus.COMPLETED);
        assertThat(res.getSession().getMenteeAttendedMinutes()).isEqualTo(48);
        assertThat(res.getSession().getMentorAttendedMinutes()).isEqualTo(60);
        assertThat(res.getSession().getAttendanceMatchMethod()).isEqualTo(MentoringMeetMatchMethod.DISPLAY_NAME);
        assertThat(res.getParticipants()).extracting("role").containsExactlyInAnyOrder("MENTOR", "MENTEE");
        assertThat(s.getConferenceRecordId()).isEqualTo("conferenceRecords/cr1");
        assertThat(s.getCheckedAt()).isNotNull();
    }

    @Test
    @DisplayName("UTCID14: Học viên 79% -> LOW_ATTENDANCE_WARNING")
    void attendanceLow() {
        Instant start = Instant.now().minus(Duration.ofHours(3));
        MentoringMeetSession s = sessionEntity(start, MentoringMeetSessionStatus.SCHEDULED);
        s.setScheduledDurationMinutes(100);
        stubAttendanceBasics(s);
        stubConference(start, start.plus(Duration.ofMinutes(100)), 79);

        MentoringMeetAttendanceResponse res = service.checkSessionAttendance(MENTOR_ID, SESSION_ID, null);
        assertThat(res.getSession().getAttendanceStatus()).isEqualTo(MentoringMeetAttendanceStatus.LOW_ATTENDANCE_WARNING);
        assertThat(res.getSession().getAttendanceWarningNote()).contains("79/100");
    }

    @Test
    @DisplayName("UTCID15: Chưa có cuộc họp và chưa quá hạn -> giữ PENDING_CHECK, không NO_SHOW")
    void attendanceNoDataYet() {
        Instant start = Instant.now().minus(Duration.ofMinutes(10));
        MentoringMeetSession s = sessionEntity(start, MentoringMeetSessionStatus.SCHEDULED);
        stubAttendanceBasics(s);
        when(gateway.listConferenceRecords("access", "spaces/abc")).thenReturn(List.of());

        MentoringMeetAttendanceResponse res = service.checkSessionAttendance(MENTOR_ID, SESSION_ID, null);
        assertThat(res.getSession().getAttendanceStatus()).isEqualTo(MentoringMeetAttendanceStatus.PENDING_CHECK);
        assertThat(res.getMessage()).isEqualTo("Chưa có dữ liệu cuộc họp từ Google");
    }

    @Test
    @DisplayName("UTCID16: Không có cuộc họp sau giờ kết thúc + độ trễ -> NO_SHOW")
    void attendanceNoShowAfterDeadline() {
        Instant start = Instant.now().minus(Duration.ofHours(5));
        MentoringMeetSession s = sessionEntity(start, MentoringMeetSessionStatus.SCHEDULED);
        stubAttendanceBasics(s);
        when(gateway.listConferenceRecords("access", "spaces/abc")).thenReturn(List.of());

        MentoringMeetAttendanceResponse res = service.checkSessionAttendance(MENTOR_ID, SESSION_ID, null);
        assertThat(res.getSession().getAttendanceStatus()).isEqualTo(MentoringMeetAttendanceStatus.NO_SHOW);
        assertThat(res.getSession().getStatus()).isEqualTo(MentoringMeetSessionStatus.COMPLETED);
    }

    @Test
    @DisplayName("UTCID17: Người ngoài (không phải Mentor/Admin) không được đối soát")
    void attendanceForbidden() {
        MentoringMeetSession s = sessionEntity(Instant.now().minus(Duration.ofHours(3)), MentoringMeetSessionStatus.SCHEDULED);
        when(sessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(s));
        when(userRepository.findById(STUDENT_ID)).thenReturn(Optional.of(student));
        assertThatThrownBy(() -> service.checkSessionAttendance(STUDENT_ID, SESSION_ID, null)).isInstanceOf(ForbiddenException.class);
    }

    @Test
    @DisplayName("UTCID18: Admin đối soát được bằng token của Mentor; Mentor đã ngắt liên kết thì báo lỗi")
    void attendanceAdminAndDisconnectedMentor() {
        Instant start = Instant.now().minus(Duration.ofHours(3));
        MentoringMeetSession s = sessionEntity(start, MentoringMeetSessionStatus.SCHEDULED);
        when(sessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(s));
        when(userRepository.findById(ADMIN_ID)).thenReturn(Optional.of(admin));
        profile.setGoogleMeetRefreshToken(null);
        when(mentorProfileRepository.findByUserId(MENTOR_ID)).thenReturn(Optional.of(profile));

        assertThatThrownBy(() -> service.checkSessionAttendance(ADMIN_ID, SESSION_ID, null))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("ngắt liên kết");
    }

    @Test
    @DisplayName("UTCID19: Tự động đối soát cảnh báo cả Mentor và học viên khi học viên vắng mặt")
    void autoCheckNotifiesOnNoShow() {
        Instant start = Instant.now().minus(Duration.ofHours(5));
        MentoringMeetSession s = sessionEntity(start, MentoringMeetSessionStatus.SCHEDULED);
        when(sessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(s));
        when(mentorProfileRepository.findByUserId(MENTOR_ID)).thenReturn(Optional.of(profile));
        when(gateway.refreshAccessToken("refresh-token")).thenReturn(new TokenResponse("access", null, 3600L, null, null));
        when(sessionRepository.save(any(MentoringMeetSession.class))).thenAnswer(inv -> inv.getArgument(0));
        when(gateway.listConferenceRecords("access", "spaces/abc")).thenReturn(List.of());

        service.autoCheckSession(SESSION_ID);

        assertThat(s.getAttendanceStatus()).isEqualTo(MentoringMeetAttendanceStatus.NO_SHOW);
        verify(notificationService).sendMentoringTaskEventNotification(any(), eq(mentor), eq(task), eq("MEET_ATTENDANCE"), anyString(), anyString(), anyString());
        verify(notificationService).sendMentoringTaskEventNotification(any(), eq(student), eq(task), eq("MEET_ATTENDANCE"), anyString(), anyString(), anyString());
    }

    @Test
    @DisplayName("UTCID20: Tự động đối soát bỏ qua buổi chưa tới hạn")
    void autoCheckSkipsNotDue() {
        MentoringMeetSession s = sessionEntity(Instant.now().minus(Duration.ofMinutes(30)), MentoringMeetSessionStatus.SCHEDULED);
        when(sessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(s));
        service.autoCheckSession(SESSION_ID);
        verify(gateway, never()).refreshAccessToken(anyString());
    }
}

package com.alumnect.alumnect_backend.unit;

import org.junit.jupiter.api.BeforeEach;
import com.alumnect.alumnect_backend.exception.ConflictException;
import com.alumnect.alumnect_backend.dto.request.mentorship.CreateMentoringWorkLogRequest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import java.util.List;
import com.alumnect.alumnect_backend.service.mentorship.MentoringGroupService;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringTask;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringTaskRepository;
import com.alumnect.alumnect_backend.common.enums.MentoringTaskStatus;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringWorkLog;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringWorkLogFeedbackRepository;
import com.alumnect.alumnect_backend.mapper.mentorship.MentoringWorkLogMapper;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringWorkLogRepository;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringWorkLogResponse;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringWorkLogRevisionRepository;
import com.alumnect.alumnect_backend.service.mentorship.MentoringWorkLogServiceImpl;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import com.alumnect.alumnect_backend.service.notification.NotificationService;
import java.util.Optional;
import org.mockito.quality.Strictness;
import org.junit.jupiter.api.Test;
import com.alumnect.alumnect_backend.dto.request.mentorship.UpdateMentoringWorkLogRequest;
import com.alumnect.alumnect_backend.entity.user.User;
import com.alumnect.alumnect_backend.common.enums.WorkLogStatus;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * FE-57 Work logs of a task that the Admin has RESOLVED.
 * Report sheet : FE-57 (Report5_Unit_Test.xlsx)
 * Functions    : MentoringWorkLogServiceImpl.createWorkLog(), updateWorkLog(), getWorkLogsByTaskId(), getWorkLogDetail()
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
@DisplayName("FE-57 Work logs of a RESOLVED task")
class FE57_ResolvedTaskWorkLogTest {

    @Mock MentoringGroupService mentoringGroupService;
    @Mock MentoringTaskRepository taskRepository;
    @Mock MentoringWorkLogRepository workLogRepository;
    @Mock MentoringWorkLogFeedbackRepository feedbackRepository;
    @Mock MentoringWorkLogRevisionRepository revisionRepository;
    @Mock MentoringWorkLogMapper workLogMapper;
    @Mock NotificationService notificationService;
    @InjectMocks MentoringWorkLogServiceImpl service;

    @BeforeEach
    void setUp() {
        User student = User.builder().id(1L).build();
        User mentor = User.builder().id(2L).build();
        MentoringTask task = MentoringTask.builder().id(100L).student(student).mentor(mentor)
                .status(MentoringTaskStatus.RESOLVED).build();
        MentoringWorkLog workLog = MentoringWorkLog.builder().id(500L).task(task).mentor(mentor)
                .status(WorkLogStatus.PENDING_CONFIRMATION).build();
        when(taskRepository.findById(100L)).thenReturn(Optional.of(task));
        when(workLogRepository.findByIdAndTaskId(500L, 100L)).thenReturn(Optional.of(workLog));
        when(workLogRepository.findByTaskIdOrderByLogDateDesc(100L)).thenReturn(List.of(workLog));
        when(workLogMapper.toWorkLogResponse(workLog)).thenAnswer(i -> new MentoringWorkLogResponse());
    }

    @Test
    @DisplayName("UTCID17 - createWorkLog on a RESOLVED task -> ConflictException")
    // XL|A|Task RESOLVED by the Admin && Caller is the mentor|createWorkLog(request)|E:ConflictException: Mentoring Task đã được Ban Quản Trị giải quyết, không thể thêm nhật ký công việc mới.
    void utcid17() {
        assertThatThrownBy(() -> service.createWorkLog(2L, 100L, new CreateMentoringWorkLogRequest()))
                .isInstanceOf(ConflictException.class)
                .hasMessage("Mentoring Task đã được Ban Quản Trị giải quyết, không thể thêm nhật ký công việc mới.");
        verify(workLogRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID18 - updateWorkLog on a RESOLVED task -> ConflictException")
    // XL|A|Task RESOLVED by the Admin && Work log not confirmed|updateWorkLog(logId, request)|E:ConflictException: Mentoring Task đã được Ban Quản Trị giải quyết, không thể chỉnh sửa nhật ký công việc.
    void utcid18() {
        assertThatThrownBy(() -> service.updateWorkLog(2L, 100L, 500L, new UpdateMentoringWorkLogRequest()))
                .isInstanceOf(ConflictException.class)
                .hasMessage("Mentoring Task đã được Ban Quản Trị giải quyết, không thể chỉnh sửa nhật ký công việc.");
        verify(workLogRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID19 - getWorkLogsByTaskId on a RESOLVED task -> no actions allowed")
    // XL|N|Task RESOLVED && Log waiting for confirmation|getWorkLogsByTaskId(student)|R:canEdit = canConfirm = canReject = false
    void utcid19() {
        MentoringWorkLogResponse res = service.getWorkLogsByTaskId(1L, 100L).get(0);

        assertThat(res.getCanEdit()).isFalse();
        assertThat(res.getCanConfirm()).isFalse();
        assertThat(res.getCanReject()).isFalse();
    }

    @Test
    @DisplayName("UTCID20 - getWorkLogDetail on a RESOLVED task -> no actions allowed")
    // XL|N|Task RESOLVED && Log waiting for confirmation|getWorkLogDetail(mentor, logId)|R:canEdit = canConfirm = canReject = false
    void utcid20() {
        MentoringWorkLogResponse res = service.getWorkLogDetail(2L, 100L, 500L);

        assertThat(res.getCanEdit()).isFalse();
        assertThat(res.getCanConfirm()).isFalse();
        assertThat(res.getCanReject()).isFalse();
    }
}

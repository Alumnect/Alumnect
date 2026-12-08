package com.alumnect.alumnect_backend.controller.mentorship;

import com.alumnect.alumnect_backend.common.api.ApiResponse;
import com.alumnect.alumnect_backend.dao.user.UserRepository;
import com.alumnect.alumnect_backend.dto.request.mentorship.CheckMentoringMeetAttendanceRequest;
import com.alumnect.alumnect_backend.dto.request.mentorship.CreateMentoringMeetSessionRequest;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringMeetAttendanceResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringMeetSessionResponse;
import com.alumnect.alumnect_backend.exception.ResourceNotFoundException;
import com.alumnect.alumnect_backend.service.mentorship.MentoringMeetSessionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Controller buổi học Google Meet của Mentoring Task. */
@RestController
@RequestMapping("/mentoring")
@RequiredArgsConstructor
@Tag(name = "Mentoring Meet Sessions", description = "Tạo phòng Google Meet, xem lịch và đối soát điểm danh")
public class MentoringMeetSessionController {

    private final MentoringMeetSessionService sessionService;
    private final UserRepository userRepository;

    @PostMapping("/tasks/{taskId}/meet-sessions")
    @PreAuthorize("hasRole('ALUMNI')")
    @Operation(summary = "Tạo buổi học Google Meet cho Task", description = "Chỉ Mentor của Task; Task PREPARATION/IN_PROGRESS và ONLINE/BOTH")
    public ResponseEntity<ApiResponse<MentoringMeetSessionResponse>> createSession(
            @PathVariable Long taskId,
            @Valid @RequestBody CreateMentoringMeetSessionRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success("Tạo buổi học Google Meet thành công",
                sessionService.createSession(getCurrentUserId(), taskId, request)));
    }

    @GetMapping("/tasks/{taskId}/meet-sessions")
    @Operation(summary = "Danh sách buổi học Google Meet của Task", description = "Mentor, học viên, thành viên nhóm và Admin; mới nhất trước")
    public ResponseEntity<ApiResponse<List<MentoringMeetSessionResponse>>> getSessions(@PathVariable Long taskId) {
        return ResponseEntity.ok(ApiResponse.success("Lấy danh sách buổi học thành công",
                sessionService.getSessions(getCurrentUserId(), taskId)));
    }

    @PostMapping("/meet-sessions/{sessionId}/cancel")
    @Operation(summary = "Hủy buổi học Google Meet", description = "Mentor của Task, chỉ khi buổi học SCHEDULED và chưa bắt đầu")
    public ResponseEntity<ApiResponse<MentoringMeetSessionResponse>> cancelSession(@PathVariable Long sessionId) {
        return ResponseEntity.ok(ApiResponse.success("Đã hủy buổi học",
                sessionService.cancelSession(getCurrentUserId(), sessionId)));
    }

    @PostMapping("/meet-sessions/{sessionId}/check-attendance")
    @Operation(summary = "Đối soát điểm danh từ Google Meet", description = "Mentor của Task hoặc Admin; body tùy chọn {conferenceRecordId}")
    public ResponseEntity<ApiResponse<MentoringMeetAttendanceResponse>> checkAttendance(
            @PathVariable Long sessionId,
            @Valid @RequestBody(required = false) CheckMentoringMeetAttendanceRequest request) {
        String recordId = request != null ? request.getConferenceRecordId() : null;
        return ResponseEntity.ok(ApiResponse.success("Đối soát điểm danh thành công",
                sessionService.checkSessionAttendance(getCurrentUserId(), sessionId, recordId)));
    }

    private Long getCurrentUserId() {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thông tin người dùng đang đăng nhập."))
                .getId();
    }
}

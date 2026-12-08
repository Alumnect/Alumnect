package com.alumnect.alumnect_backend.controller.mentorship;

import com.alumnect.alumnect_backend.common.api.ApiResponse;
import com.alumnect.alumnect_backend.dao.user.UserRepository;
import com.alumnect.alumnect_backend.dto.request.mentorship.CreateMentoringTaskDocumentRequest;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringAttachmentResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringTaskDocumentResponse;
import com.alumnect.alumnect_backend.exception.ResourceNotFoundException;
import com.alumnect.alumnect_backend.service.mentorship.MentoringTaskDocumentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Controller kho tài liệu của Mentoring Task (Mentoring Workspace).
 */
@RestController
@RequestMapping("/mentoring/tasks")
@RequiredArgsConstructor
@Tag(name = "Mentoring Task Documents", description = "Kho tài liệu của Mentoring Task")
public class MentoringTaskDocumentController {

    private final MentoringTaskDocumentService documentService;
    private final UserRepository userRepository;

    @GetMapping("/{taskId}/documents")
    @Operation(summary = "Lấy danh sách tài liệu của Task",
               description = "Student, Mentor và thành viên nhóm xem được; mới nhất trước")
    public ResponseEntity<ApiResponse<List<MentoringTaskDocumentResponse>>> getDocuments(@PathVariable Long taskId) {
        return ResponseEntity.ok(ApiResponse.success("Lấy danh sách tài liệu thành công",
                documentService.getDocuments(getCurrentUserId(), taskId)));
    }

    @PostMapping("/{taskId}/documents")
    @Operation(summary = "Thêm tài liệu/liên kết vào kho tài liệu của Task",
               description = "Metadata của tệp đã upload qua presigned URL hoặc liên kết ngoài; không giới hạn dung lượng")
    public ResponseEntity<ApiResponse<MentoringTaskDocumentResponse>> addDocument(
            @PathVariable Long taskId,
            @Valid @RequestBody CreateMentoringTaskDocumentRequest request) {
        MentoringTaskDocumentResponse response = documentService.addDocument(getCurrentUserId(), taskId, request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Thêm tài liệu thành công", response));
    }

    @GetMapping("/{taskId}/request-attachments")
    @Operation(summary = "Lấy tệp đính kèm ban đầu của Request gốc",
               description = "Student, Mentor và thành viên nhóm của Task xem được")
    public ResponseEntity<ApiResponse<List<MentoringAttachmentResponse>>> getRequestAttachments(@PathVariable Long taskId) {
        return ResponseEntity.ok(ApiResponse.success("Lấy tệp đính kèm yêu cầu thành công",
                documentService.getRequestAttachments(getCurrentUserId(), taskId)));
    }

    private Long getCurrentUserId() {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thông tin người dùng đang đăng nhập."))
                .getId();
    }
}

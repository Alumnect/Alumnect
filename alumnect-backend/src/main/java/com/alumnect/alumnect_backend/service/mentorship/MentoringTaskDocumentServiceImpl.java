package com.alumnect.alumnect_backend.service.mentorship;

import com.alumnect.alumnect_backend.common.enums.MentoringTaskDocumentType;
import com.alumnect.alumnect_backend.common.enums.MentoringTaskStatus;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringRequestAttachmentRepository;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringTaskDocumentRepository;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringTaskRepository;
import com.alumnect.alumnect_backend.dao.user.UserRepository;
import com.alumnect.alumnect_backend.dto.request.mentorship.CreateMentoringTaskDocumentRequest;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringAttachmentResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringTaskDocumentResponse;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringTask;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringTaskDocument;
import com.alumnect.alumnect_backend.entity.user.User;
import com.alumnect.alumnect_backend.exception.BadRequestException;
import com.alumnect.alumnect_backend.exception.ConflictException;
import com.alumnect.alumnect_backend.exception.ForbiddenException;
import com.alumnect.alumnect_backend.exception.ResourceNotFoundException;
import com.alumnect.alumnect_backend.service.notification.NotificationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Triển khai dịch vụ kho tài liệu của Mentoring Task (Mentoring Workspace).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MentoringTaskDocumentServiceImpl implements MentoringTaskDocumentService {

    private final MentoringTaskRepository taskRepository;
    private final MentoringTaskDocumentRepository documentRepository;
    private final MentoringRequestAttachmentRepository requestAttachmentRepository;
    private final MentoringGroupService mentoringGroupService;
    private final UserRepository userRepository;
    private final NotificationService notificationService;

    @Override
    @Transactional(readOnly = true)
    public List<MentoringTaskDocumentResponse> getDocuments(Long currentUserId, Long taskId) {
        MentoringTask task = findAndVerifyTaskAccess(currentUserId, taskId);
        return documentRepository.findByTaskIdOrderByCreatedAtDescIdDesc(task.getId())
                .stream().map(this::toResponse).toList();
    }

    @Override
    @Transactional
    public MentoringTaskDocumentResponse addDocument(Long currentUserId, Long taskId, CreateMentoringTaskDocumentRequest request) {
        MentoringTask task = findAndVerifyTaskAccess(currentUserId, taskId);

        MentoringTaskStatus status = task.getStatus();
        if (status == MentoringTaskStatus.COMPLETED || status == MentoringTaskStatus.CANCELLED
                || status == MentoringTaskStatus.DISPUTED || status == MentoringTaskStatus.RESOLVED) {
            throw new ConflictException("Mentoring Task đã kết thúc, bị hủy hoặc đang tranh chấp, không thể thêm tài liệu mới.");
        }

        String fileUrl = request.getFileUrl().trim();
        if (request.getDocType() == MentoringTaskDocumentType.LINK) {
            String lower = fileUrl.toLowerCase();
            if (!lower.startsWith("http://") && !lower.startsWith("https://")) {
                throw new BadRequestException("Liên kết phải bắt đầu bằng http:// hoặc https://.");
            }
        }

        User uploader = userRepository.findById(currentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thông tin người dùng đang đăng nhập."));

        MentoringTaskDocument saved = documentRepository.save(MentoringTaskDocument.builder()
                .task(task)
                .uploadedBy(uploader)
                .docType(request.getDocType())
                .title(request.getTitle().trim())
                .fileUrl(fileUrl)
                .fileName(request.getFileName() != null && !request.getFileName().isBlank() ? request.getFileName().trim() : null)
                .fileSize(request.getFileSize())
                .fileType(request.getFileType())
                .build());
        log.info("User id={} thêm tài liệu id={} vào taskId={}", currentUserId, saved.getId(), taskId);

        // Thông báo cho bên còn lại (Mentor <-> Student); lỗi thông báo không làm hỏng giao dịch chính
        try {
            User recipient = task.getMentor().getId().equals(currentUserId) ? task.getStudent() : task.getMentor();
            String uploaderName = resolveName(uploader);
            notificationService.sendMentoringTaskEventNotification(uploader, recipient, task, "DOCUMENT",
                    String.valueOf(saved.getId()), "Tài liệu mới trong Task",
                    uploaderName + " đã thêm tài liệu \"" + saved.getTitle() + "\" vào kho tài liệu của Task.");
        } catch (Exception e) {
            log.error("Lỗi khi gửi thông báo tài liệu mới của taskId={}: {}", taskId, e.getMessage());
        }

        return toResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<MentoringAttachmentResponse> getRequestAttachments(Long currentUserId, Long taskId) {
        MentoringTask task = findAndVerifyTaskAccess(currentUserId, taskId);
        if (task.getRequest() == null) {
            return List.of();
        }
        return requestAttachmentRepository.findByRequestId(task.getRequest().getId()).stream()
                .map(a -> MentoringAttachmentResponse.builder()
                        .id(a.getId())
                        .fileName(a.getFileName())
                        .fileUrl(a.getFileUrl())
                        .fileSize(a.getFileSize())
                        .fileType(a.getFileType())
                        .createdAt(a.getCreatedAt())
                        .build())
                .toList();
    }

    /** Chỉ Student, Mentor của Task và thành viên nhóm đang hoạt động mới được truy cập. */
    private MentoringTask findAndVerifyTaskAccess(Long currentUserId, Long taskId) {
        MentoringTask task = taskRepository.findById(taskId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy Mentoring Task với ID: " + taskId));
        if (!task.getStudent().getId().equals(currentUserId) && !task.getMentor().getId().equals(currentUserId)
                && !mentoringGroupService.isActiveMember(task.getRequest(), currentUserId)) {
            throw new ForbiddenException("Bạn không có quyền truy cập kho tài liệu của Mentoring Task này.");
        }
        return task;
    }

    private String resolveName(User user) {
        if (user.getProfile() != null && user.getProfile().getFullName() != null && !user.getProfile().getFullName().isBlank()) {
            return user.getProfile().getFullName().trim();
        }
        return "Một thành viên";
    }

    private MentoringTaskDocumentResponse toResponse(MentoringTaskDocument d) {
        User u = d.getUploadedBy();
        return MentoringTaskDocumentResponse.builder()
                .id(d.getId())
                .taskId(d.getTask().getId())
                .docType(d.getDocType())
                .title(d.getTitle())
                .fileUrl(d.getFileUrl())
                .fileName(d.getFileName())
                .fileSize(d.getFileSize())
                .fileType(d.getFileType())
                .uploaderId(u.getId())
                .uploaderName(u.getProfile() != null && u.getProfile().getFullName() != null
                        ? u.getProfile().getFullName() : u.getEmail())
                .uploaderAvatar(u.getProfile() != null ? u.getProfile().getAvatarUrl() : null)
                .createdAt(d.getCreatedAt())
                .build();
    }
}

package com.alumnect.alumnect_backend.service.mentorship;

import com.alumnect.alumnect_backend.dto.request.mentorship.CreateMentoringTaskDocumentRequest;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringAttachmentResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringTaskDocumentResponse;

import java.util.List;

/**
 * Dịch vụ quản lý kho tài liệu của Mentoring Task (Mentoring Workspace).
 */
public interface MentoringTaskDocumentService {

    /** Lấy danh sách tài liệu của Task (mới nhất trước). Student, Mentor và thành viên nhóm được xem. */
    List<MentoringTaskDocumentResponse> getDocuments(Long currentUserId, Long taskId);

    /** Thêm tài liệu/liên kết vào Task; bị chặn khi Task đã kết thúc/hủy/tranh chấp. */
    MentoringTaskDocumentResponse addDocument(Long currentUserId, Long taskId, CreateMentoringTaskDocumentRequest request);

    /** Lấy tệp đính kèm ban đầu của Request gốc tạo ra Task (cho Student, Mentor, thành viên nhóm). */
    List<MentoringAttachmentResponse> getRequestAttachments(Long currentUserId, Long taskId);
}

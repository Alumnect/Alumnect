package com.alumnect.alumnect_backend.dto.response.mentorship;

import com.alumnect.alumnect_backend.common.enums.MentoringTaskDocumentType;
import lombok.*;

import java.time.Instant;

/**
 * DTO phản hồi một tài liệu trong kho tài liệu của Mentoring Task.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MentoringTaskDocumentResponse {
    private Long id;
    private Long taskId;
    private MentoringTaskDocumentType docType;
    private String title;
    private String fileUrl;
    private String fileName;
    private Long fileSize;
    private String fileType;
    private Long uploaderId;
    private String uploaderName;
    private String uploaderAvatar;
    private Instant createdAt;
}

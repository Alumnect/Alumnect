package com.alumnect.alumnect_backend.entity.mentorship;

import com.alumnect.alumnect_backend.common.enums.MentoringTaskDocumentType;
import com.alumnect.alumnect_backend.entity.user.User;
import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;

/**
 * Entity ánh xạ bảng mentoring_task_documents — tài liệu/liên kết trong kho tài liệu của Mentoring Task.
 * Chỉ lưu metadata; tệp thật nằm trên Cloudflare R2. Không giới hạn dung lượng và không hỗ trợ xóa.
 */
@Entity
@Table(name = "mentoring_task_documents")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MentoringTaskDocument {

    /** Khóa chính tự sinh */
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Task chứa tài liệu này */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "task_id", nullable = false)
    private MentoringTask task;

    /** Người tải lên */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "uploaded_by", nullable = false)
    private User uploadedBy;

    /** Loại tài liệu (FILE hoặc LINK) */
    @Enumerated(EnumType.STRING)
    @Column(name = "doc_type", length = 20, nullable = false)
    private MentoringTaskDocumentType docType;

    /** Tiêu đề hiển thị */
    @Column(name = "title", length = 255, nullable = false)
    private String title;

    /** Đường dẫn tệp (R2) hoặc URL liên kết */
    @Column(name = "file_url", length = 1000, nullable = false)
    private String fileUrl;

    /** Tên gốc của tệp (chỉ với FILE) */
    @Column(name = "file_name", length = 255)
    private String fileName;

    /** Dung lượng tệp (bytes), chỉ mang tính thông tin */
    @Column(name = "file_size")
    private Long fileSize;

    /** MIME type của tệp */
    @Column(name = "file_type", length = 100)
    private String fileType;

    /** Thời điểm tải lên */
    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private Instant createdAt = Instant.now();
}

package com.alumnect.alumnect_backend.common.enums;

/**
 * Loại tài liệu trong kho tài liệu của Mentoring Task.
 */
public enum MentoringTaskDocumentType {
    /** Tệp tin đã upload lên Cloudflare R2 */
    FILE,

    /** Đường dẫn liên kết ngoài (http/https) */
    LINK
}

package com.alumnect.alumnect_backend.integration.google;

/**
 * Lỗi khi gọi Google OAuth / Meet REST API. Thông điệp bằng tiếng Việt và tuyệt đối không chứa token hay body phản hồi.
 */
public class GoogleMeetException extends RuntimeException {

    /** Phân loại lỗi để tầng service quyết định cách xử lý. */
    public enum Kind {
        /** refresh token/code bị Google từ chối (đã thu hồi, hết hạn 7 ngày ở chế độ Testing...) */
        INVALID_GRANT,
        /** Access token không hợp lệ (401) */
        UNAUTHORIZED,
        /** Thiếu quyền/scope hoặc tài khoản không được phép đọc dữ liệu (403) */
        FORBIDDEN,
        /** Không tìm thấy tài nguyên (404) */
        NOT_FOUND,
        /** Vượt hạn mức (429) */
        RATE_LIMITED,
        /** Google lỗi máy chủ (5xx) */
        SERVER_ERROR,
        /** Không kết nối được (timeout, DNS...) */
        NETWORK,
        /** Phản hồi sai định dạng hoặc lỗi khác */
        BAD_RESPONSE
    }

    private final Kind kind;

    public GoogleMeetException(Kind kind, String message) {
        super(message);
        this.kind = kind;
    }

    public GoogleMeetException(Kind kind, String message, Throwable cause) {
        super(message, cause);
        this.kind = kind;
    }

    public Kind getKind() {
        return kind;
    }
}

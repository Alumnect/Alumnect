package com.alumnect.alumnect_backend.exception;

/**
 * Ngoại lệ khi phiên liên kết Google của Mentor đã hết hạn/bị thu hồi (invalid_grant) → HTTP 400.
 * Dùng với {@code noRollbackFor} để việc xóa token hỏng vẫn được lưu.
 */
public class GoogleMeetReauthRequiredException extends BadRequestException {
    public GoogleMeetReauthRequiredException(String message) {
        super(message);
    }
}

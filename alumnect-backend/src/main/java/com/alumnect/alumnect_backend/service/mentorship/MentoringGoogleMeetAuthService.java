package com.alumnect.alumnect_backend.service.mentorship;

import com.alumnect.alumnect_backend.dto.response.mentorship.GoogleMeetAuthUrlResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.GoogleMeetStatusResponse;

/** Dịch vụ liên kết tài khoản Google (OAuth 2.0) của Mentor để tạo phòng Google Meet. */
public interface MentoringGoogleMeetAuthService {

    /** Trạng thái liên kết của Mentor hiện tại (không ném lỗi khi hệ thống chưa cấu hình). */
    GoogleMeetStatusResponse getStatus(Long currentUserId);

    /** Sinh URL đồng ý OAuth của Google kèm state đã ký. */
    GoogleMeetAuthUrlResponse buildAuthUrl(Long currentUserId);

    /**
     * Xử lý callback từ Google: xác thực state, đổi code lấy token và lưu liên kết.
     *
     * @return URL của frontend để redirect (kèm googleMeet=connected hoặc googleMeet=error&amp;reason=...)
     */
    String handleCallback(String code, String state, String error);

    /** Ngắt liên kết: thu hồi token tại Google (best-effort) rồi xóa dữ liệu liên kết. */
    void disconnect(Long currentUserId);
}

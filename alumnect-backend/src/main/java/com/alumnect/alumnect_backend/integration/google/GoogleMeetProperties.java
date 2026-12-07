package com.alumnect.alumnect_backend.integration.google;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Cấu hình tích hợp Google Meet (prefix app.google).
 * <ul>
 *   <li>app.google.client-id / client-secret: OAuth client loại Web (dùng chung client-id với đăng nhập Google).</li>
 *   <li>app.google.meet.*: redirect URI, khóa mã hóa token, ngưỡng điểm danh, scheduler...</li>
 * </ul>
 * Khi chưa cấu hình đủ ({@link #isConfigured()} = false) mọi API Meet trả lỗi rõ ràng nhưng ứng dụng vẫn khởi động bình thường.
 */
@Getter
@Setter
@Component
@ConfigurationProperties(prefix = "app.google")
public class GoogleMeetProperties {

    private String clientId = "";
    private String clientSecret = "";
    private Meet meet = new Meet();

    @Getter
    @Setter
    public static class Meet {
        /** OAuth client riêng cho Meet (tùy chọn); để trống thì dùng app.google.client-id (client đăng nhập Google) */
        private String clientId = "";
        /** Client secret riêng cho Meet (tùy chọn); để trống thì dùng app.google.client-secret */
        private String clientSecret = "";
        /** URI Google redirect về sau khi cấp quyền; phải khớp "Authorized redirect URI" trên Google Cloud Console */
        private String redirectUri = "http://localhost:8080/api/v1/mentoring/google-meet/callback";
        /** Khóa AES-256-GCM: chuỗi base64 của đúng 32 byte */
        private String tokenEncryptionKey = "";
        /** Khóa HMAC-SHA256 ký state OAuth; để trống thì dùng chung tokenEncryptionKey */
        private String stateSecret = "";
        private String frontendRedirectUrl = "http://localhost:5173/app/mentoring/status";
        private int attendanceThresholdPercent = 80;
        private int autoCheckDelayMinutes = 15;
        private boolean schedulerEnabled = true;
    }

    /** Đã đủ client-id, client-secret và khóa mã hóa để dùng tính năng Google Meet. */
    public boolean isConfigured() {
        return notBlank(resolveClientId()) && notBlank(resolveClientSecret()) && notBlank(meet.getTokenEncryptionKey());
    }

    /** Client ID dùng cho Meet: app.google.meet.client-id nếu có, ngược lại dùng client-id đăng nhập Google. */
    public String resolveClientId() {
        return notBlank(meet.getClientId()) ? meet.getClientId() : clientId;
    }

    /** Client secret dùng cho Meet: app.google.meet.client-secret nếu có, ngược lại dùng app.google.client-secret. */
    public String resolveClientSecret() {
        return notBlank(meet.getClientSecret()) ? meet.getClientSecret() : clientSecret;
    }

    /** Khóa dùng cho HMAC của state: state-secret nếu có, ngược lại dùng chung khóa mã hóa token. */
    public String resolveStateSecret() {
        return notBlank(meet.getStateSecret()) ? meet.getStateSecret() : meet.getTokenEncryptionKey();
    }

    private static boolean notBlank(String v) {
        return v != null && !v.isBlank();
    }
}

package com.alumnect.alumnect_backend.service.mentorship;

import com.alumnect.alumnect_backend.common.enums.MentorStatus;
import com.alumnect.alumnect_backend.dao.mentorship.MentorProfileRepository;
import com.alumnect.alumnect_backend.dto.response.mentorship.GoogleMeetAuthUrlResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.GoogleMeetStatusResponse;
import com.alumnect.alumnect_backend.entity.mentorship.MentorProfile;
import com.alumnect.alumnect_backend.exception.BadRequestException;
import com.alumnect.alumnect_backend.exception.ForbiddenException;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetException;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetGateway;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.TokenResponse;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetProperties;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetStateSigner;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetStateSigner.StatePayload;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetTokenCipher;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

/**
 * Triển khai luồng OAuth 2.0 (authorization code, offline access) để Mentor liên kết Google Meet.
 * Refresh token được mã hóa AES-256-GCM trước khi lưu và không bao giờ xuất hiện trong response/log.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MentoringGoogleMeetAuthServiceImpl implements MentoringGoogleMeetAuthService {

    static final String AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
    static final String SCOPES = "https://www.googleapis.com/auth/meetings.space.created "
            + "https://www.googleapis.com/auth/meetings.space.readonly openid email";
    static final String NOT_CONFIGURED_MESSAGE = "Tính năng Google Meet chưa được cấu hình";

    private final MentorProfileRepository mentorProfileRepository;
    private final GoogleMeetGateway gateway;
    private final GoogleMeetProperties properties;
    private final GoogleMeetStateSigner stateSigner;
    private final GoogleMeetTokenCipher cipher;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Override
    @Transactional(readOnly = true)
    public GoogleMeetStatusResponse getStatus(Long currentUserId) {
        MentorProfile profile = mentorProfileRepository.findByUserId(currentUserId).orElse(null);
        boolean connected = profile != null && profile.getGoogleMeetRefreshToken() != null
                && !profile.getGoogleMeetRefreshToken().isBlank();
        return GoogleMeetStatusResponse.builder()
                .configured(properties.isConfigured())
                .connected(connected)
                .email(connected ? profile.getGoogleMeetEmail() : null)
                .connectedAt(connected ? profile.getGoogleMeetConnectedAt() : null)
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public GoogleMeetAuthUrlResponse buildAuthUrl(Long currentUserId) {
        requireConfigured();
        MentorProfile profile = requireActiveMentor(currentUserId);
        String state = stateSigner.sign(profile.getId(), currentUserId);
        String url = AUTH_ENDPOINT
                + "?client_id=" + enc(properties.resolveClientId())
                + "&redirect_uri=" + enc(properties.getMeet().getRedirectUri())
                + "&response_type=code"
                + "&scope=" + enc(SCOPES)
                + "&access_type=offline"
                + "&prompt=consent"
                + "&include_granted_scopes=true"
                + "&state=" + enc(state);
        return GoogleMeetAuthUrlResponse.builder().url(url).build();
    }

    @Override
    @Transactional
    public String handleCallback(String code, String state, String error) {
        if (!properties.isConfigured()) {
            return redirect("error", "not_configured");
        }
        Optional<StatePayload> payload = stateSigner.verify(state);
        if (payload.isEmpty()) {
            log.warn("Callback Google Meet với state không hợp lệ hoặc đã hết hạn");
            return redirect("error", "invalid_state");
        }
        if (error != null && !error.isBlank()) {
            log.info("Mentor userId={} từ chối cấp quyền Google Meet (error={})", payload.get().userId(), error);
            return redirect("error", "access_denied");
        }
        if (code == null || code.isBlank()) {
            return redirect("error", "missing_code");
        }

        MentorProfile profile = mentorProfileRepository.findById(payload.get().mentorProfileId()).orElse(null);
        if (profile == null || profile.getUser() == null || !profile.getUser().getId().equals(payload.get().userId())
                || profile.getMentorStatus() != MentorStatus.ACTIVE) {
            return redirect("error", "invalid_mentor");
        }

        TokenResponse token;
        try {
            token = gateway.exchangeCode(code);
        } catch (GoogleMeetException e) {
            log.warn("Đổi authorization code Google Meet thất bại cho userId={} (kind={})", payload.get().userId(), e.getKind());
            return redirect("error", "exchange_failed");
        }
        if (token.refreshToken() == null || token.refreshToken().isBlank()) {
            // Google chỉ trả refresh_token khi cấp quyền lần đầu: người dùng cần thu hồi quyền cũ rồi liên kết lại
            log.warn("Google không trả refresh_token cho userId={}", payload.get().userId());
            return redirect("error", "no_refresh_token");
        }

        JsonNode claims = decodeIdToken(token.idToken());
        if (claims == null) {
            return redirect("error", "invalid_token");
        }
        String sub = claims.hasNonNull("sub") ? claims.get("sub").asText() : null;
        String email = claims.hasNonNull("email") ? claims.get("email").asText() : null;
        if (sub == null || sub.isBlank()) {
            return redirect("error", "invalid_token");
        }

        profile.setGoogleMeetRefreshToken(cipher.encrypt(token.refreshToken()));
        profile.setGoogleMeetEmail(email);
        profile.setGoogleMeetUserId(sub);
        profile.setGoogleMeetConnectedAt(Instant.now());
        mentorProfileRepository.save(profile);
        log.info("Mentor userId={} đã liên kết Google Meet", payload.get().userId());
        return redirect("connected", null);
    }

    @Override
    @Transactional
    public void disconnect(Long currentUserId) {
        MentorProfile profile = mentorProfileRepository.findByUserId(currentUserId)
                .orElseThrow(() -> new ForbiddenException("Chỉ Mentor mới có thể ngắt liên kết Google Meet."));
        String encrypted = profile.getGoogleMeetRefreshToken();
        if (encrypted != null && !encrypted.isBlank() && properties.isConfigured()) {
            try {
                gateway.revokeToken(cipher.decrypt(encrypted));
            } catch (Exception e) {
                // Thu hồi thất bại không chặn việc ngắt liên kết cục bộ
                log.warn("Thu hồi token Google Meet thất bại cho userId={}: {}", currentUserId, e.getClass().getSimpleName());
            }
        }
        profile.setGoogleMeetRefreshToken(null);
        profile.setGoogleMeetEmail(null);
        profile.setGoogleMeetUserId(null);
        profile.setGoogleMeetConnectedAt(null);
        mentorProfileRepository.save(profile);
        log.info("Mentor userId={} đã ngắt liên kết Google Meet", currentUserId);
    }

    private void requireConfigured() {
        if (!properties.isConfigured()) {
            throw new BadRequestException(NOT_CONFIGURED_MESSAGE);
        }
    }

    private MentorProfile requireActiveMentor(Long userId) {
        MentorProfile profile = mentorProfileRepository.findByUserId(userId)
                .orElseThrow(() -> new ForbiddenException("Bạn chưa có hồ sơ Mentor."));
        if (profile.getMentorStatus() != MentorStatus.ACTIVE) {
            throw new ForbiddenException("Hồ sơ Mentor của bạn chưa ở trạng thái hoạt động nên không thể liên kết Google Meet.");
        }
        return profile;
    }

    /**
     * Đọc claims trong id_token. Token nhận trực tiếp từ Google qua TLS nên không kiểm chữ ký,
     * nhưng vẫn kiểm iss và aud (= client-id).
     */
    private JsonNode decodeIdToken(String idToken) {
        if (idToken == null) return null;
        String[] parts = idToken.split("\\.");
        if (parts.length < 2) return null;
        try {
            JsonNode claims = objectMapper.readTree(Base64.getUrlDecoder().decode(parts[1]));
            String iss = claims.path("iss").asText("");
            boolean issOk = "https://accounts.google.com".equals(iss) || "accounts.google.com".equals(iss);
            boolean audOk = properties.resolveClientId().equals(claims.path("aud").asText(""));
            return issOk && audOk ? claims : null;
        } catch (Exception e) {
            return null;
        }
    }

    private String redirect(String result, String reason) {
        String base = properties.getMeet().getFrontendRedirectUrl();
        String sep = base.contains("?") ? "&" : "?";
        String url = base + sep + "googleMeet=" + result;
        return reason != null ? url + "&reason=" + enc(reason) : url;
    }

    private static String enc(String v) {
        return URLEncoder.encode(v, StandardCharsets.UTF_8);
    }
}

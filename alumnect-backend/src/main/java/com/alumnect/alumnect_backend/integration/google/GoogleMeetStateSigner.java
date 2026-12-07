package com.alumnect.alumnect_backend.integration.google;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

/**
 * Tạo/xác thực tham số {@code state} của luồng OAuth (chống CSRF và giả mạo callback).
 * Định dạng: {@code base64url(mentorProfileId:userId:expEpochSeconds:nonce) + "." + base64url(HMAC-SHA256)}.
 * Khóa HMAC lấy từ {@link GoogleMeetProperties#resolveStateSecret()}.
 */
@Component
@RequiredArgsConstructor
public class GoogleMeetStateSigner {

    /** Thời hạn hiệu lực của state: 10 phút */
    public static final long TTL_SECONDS = 600;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final GoogleMeetProperties properties;

    /** Dữ liệu đã xác thực trong state. */
    public record StatePayload(Long mentorProfileId, Long userId, Instant expiresAt) {}

    public String sign(Long mentorProfileId, Long userId) {
        return sign(mentorProfileId, userId, Instant.now().plusSeconds(TTL_SECONDS));
    }

    public String sign(Long mentorProfileId, Long userId, Instant expiresAt) {
        byte[] nonceBytes = new byte[12];
        RANDOM.nextBytes(nonceBytes);
        String nonce = Base64.getUrlEncoder().withoutPadding().encodeToString(nonceBytes);
        String payload = mentorProfileId + ":" + userId + ":" + expiresAt.getEpochSecond() + ":" + nonce;
        String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        return encoded + "." + hmac(encoded);
    }

    /** Trả về payload nếu chữ ký đúng và chưa hết hạn; ngược lại Optional.empty(). */
    public Optional<StatePayload> verify(String state) {
        if (state == null || state.isBlank()) {
            return Optional.empty();
        }
        int dot = state.indexOf('.');
        if (dot <= 0 || dot == state.length() - 1) {
            return Optional.empty();
        }
        String encoded = state.substring(0, dot);
        String signature = state.substring(dot + 1);
        try {
            byte[] expected = hmac(encoded).getBytes(StandardCharsets.UTF_8);
            // So sánh thời gian hằng số để tránh timing attack
            if (!MessageDigest.isEqual(expected, signature.getBytes(StandardCharsets.UTF_8))) {
                return Optional.empty();
            }
            String payload = new String(Base64.getUrlDecoder().decode(encoded), StandardCharsets.UTF_8);
            String[] parts = payload.split(":");
            if (parts.length != 4) {
                return Optional.empty();
            }
            Instant exp = Instant.ofEpochSecond(Long.parseLong(parts[2]));
            if (Instant.now().isAfter(exp)) {
                return Optional.empty();
            }
            return Optional.of(new StatePayload(Long.parseLong(parts[0]), Long.parseLong(parts[1]), exp));
        } catch (RuntimeException e) {
            return Optional.empty();
        }
    }

    private String hmac(String data) {
        String secret = properties.resolveStateSecret();
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("Chưa cấu hình khóa ký state của Google Meet.");
        }
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Không thể ký state Google Meet.", e);
        }
    }
}

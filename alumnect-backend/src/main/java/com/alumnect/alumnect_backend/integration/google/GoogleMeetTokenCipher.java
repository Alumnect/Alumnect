package com.alumnect.alumnect_backend.integration.google;

import com.alumnect.alumnect_backend.exception.BadRequestException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * Mã hóa/giải mã refresh token của Google bằng AES-256-GCM.
 * Định dạng lưu: {@code base64(iv 12 byte):base64(ciphertext + tag 128 bit)}; IV ngẫu nhiên cho mỗi lần mã hóa.
 */
@Component
@RequiredArgsConstructor
public class GoogleMeetTokenCipher {

    private static final int IV_LENGTH = 12;
    private static final int TAG_BITS = 128;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final GoogleMeetProperties properties;

    /** Mã hóa văn bản thuần thành chuỗi "iv:cipher" (base64). */
    public String encrypt(String plainText) {
        try {
            byte[] iv = new byte[IV_LENGTH];
            RANDOM.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, loadKey(), new GCMParameterSpec(TAG_BITS, iv));
            byte[] encrypted = cipher.doFinal(plainText.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(iv) + ":" + Base64.getEncoder().encodeToString(encrypted);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Không thể mã hóa token Google Meet.", e);
        }
    }

    /** Giải mã chuỗi "iv:cipher"; ném IllegalStateException nếu dữ liệu hỏng hoặc khóa sai. */
    public String decrypt(String encryptedValue) {
        try {
            String[] parts = encryptedValue.split(":", 2);
            if (parts.length != 2) {
                throw new IllegalStateException("Định dạng token đã mã hóa không hợp lệ.");
            }
            byte[] iv = Base64.getDecoder().decode(parts[0]);
            byte[] encrypted = Base64.getDecoder().decode(parts[1]);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, loadKey(), new GCMParameterSpec(TAG_BITS, iv));
            return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new IllegalStateException("Không thể giải mã token Google Meet (sai khóa hoặc dữ liệu bị hỏng).", e);
        }
    }

    private SecretKey loadKey() {
        String base64 = properties.getMeet().getTokenEncryptionKey();
        if (base64 == null || base64.isBlank()) {
            throw new BadRequestException("Tính năng Google Meet chưa được cấu hình");
        }
        byte[] raw;
        try {
            raw = Base64.getDecoder().decode(base64.trim());
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("GOOGLE_MEET_TOKEN_ENCRYPTION_KEY phải là chuỗi base64 hợp lệ.", e);
        }
        if (raw.length != 32) {
            throw new IllegalStateException("GOOGLE_MEET_TOKEN_ENCRYPTION_KEY phải giải mã base64 ra đúng 32 byte (AES-256).");
        }
        return new SecretKeySpec(raw, "AES");
    }
}

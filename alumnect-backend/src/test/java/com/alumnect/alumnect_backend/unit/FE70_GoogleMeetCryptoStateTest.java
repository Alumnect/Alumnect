package com.alumnect.alumnect_backend.unit;

import com.alumnect.alumnect_backend.integration.google.GoogleMeetProperties;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetStateSigner;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetTokenCipher;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Unit Test FE-70: Google Meet - mã hóa token (AES-256-GCM) và state OAuth (HMAC-SHA256).
 */
@DisplayName("FE-70 Google Meet - Crypto & OAuth state")
class FE70_GoogleMeetCryptoStateTest {

    private static final String KEY_A = Base64.getEncoder().encodeToString("0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8));
    private static final String KEY_B = Base64.getEncoder().encodeToString("fedcba9876543210fedcba9876543210".getBytes(StandardCharsets.UTF_8));

    private GoogleMeetProperties props;
    private GoogleMeetTokenCipher cipher;
    private GoogleMeetStateSigner signer;

    @BeforeEach
    void setUp() {
        props = new GoogleMeetProperties();
        props.setClientId("client-id");
        props.setClientSecret("secret");
        props.getMeet().setTokenEncryptionKey(KEY_A);
        cipher = new GoogleMeetTokenCipher(props);
        signer = new GoogleMeetStateSigner(props);
    }

    @Test
    @DisplayName("UTCID32: Mã hóa rồi giải mã trả về đúng bản gốc, định dạng iv:cipher")
    void roundTrip() {
        String enc = cipher.encrypt("1//refresh-token-abc");
        assertThat(enc).contains(":").doesNotContain("refresh-token-abc");
        assertThat(cipher.decrypt(enc)).isEqualTo("1//refresh-token-abc");
    }

    @Test
    @DisplayName("UTCID33: Mỗi lần mã hóa dùng IV khác nhau")
    void ivDiffers() {
        String a = cipher.encrypt("same");
        String b = cipher.encrypt("same");
        assertThat(a).isNotEqualTo(b);
        assertThat(a.split(":")[0]).isNotEqualTo(b.split(":")[0]);
    }

    @Test
    @DisplayName("UTCID34: Giải mã bằng khóa sai thì lỗi")
    void wrongKey() {
        String enc = cipher.encrypt("secret-token");
        props.getMeet().setTokenEncryptionKey(KEY_B);
        assertThatThrownBy(() -> cipher.decrypt(enc)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("UTCID35: Khóa không đủ 32 byte hoặc dữ liệu hỏng thì lỗi")
    void invalidKeyOrData() {
        props.getMeet().setTokenEncryptionKey(Base64.getEncoder().encodeToString("short".getBytes(StandardCharsets.UTF_8)));
        assertThatThrownBy(() -> cipher.encrypt("x")).isInstanceOf(IllegalStateException.class);
        props.getMeet().setTokenEncryptionKey(KEY_A);
        assertThatThrownBy(() -> cipher.decrypt("khong-hop-le")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("UTCID36: isConfigured chỉ true khi đủ client-id, secret và khóa mã hóa")
    void isConfigured() {
        assertThat(props.isConfigured()).isTrue();
        props.setClientSecret("");
        assertThat(props.isConfigured()).isFalse();
        props.setClientSecret("s");
        props.getMeet().setTokenEncryptionKey("");
        assertThat(props.isConfigured()).isFalse();
    }

    @Test
    @DisplayName("UTCID37: State đúng chữ ký và còn hạn được chấp nhận")
    void stateValid() {
        String state = signer.sign(11L, 22L);
        var payload = signer.verify(state);
        assertThat(payload).isPresent();
        assertThat(payload.get().mentorProfileId()).isEqualTo(11L);
        assertThat(payload.get().userId()).isEqualTo(22L);
    }

    @Test
    @DisplayName("UTCID38: State sai chữ ký (bị sửa payload hoặc đổi khóa) bị từ chối")
    void stateTampered() {
        String state = signer.sign(11L, 22L);
        String[] parts = state.split("\\.");
        String forgedPayload = Base64.getUrlEncoder().withoutPadding()
                .encodeToString("99:99:9999999999:abc".getBytes(StandardCharsets.UTF_8));
        assertThat(signer.verify(forgedPayload + "." + parts[1])).isEmpty();
        assertThat(signer.verify(parts[0] + ".chu-ky-gia")).isEmpty();
        props.getMeet().setStateSecret("khoa-khac");
        assertThat(signer.verify(state)).isEmpty();
    }

    @Test
    @DisplayName("UTCID39: State hết hạn hoặc rỗng bị từ chối")
    void stateExpired() {
        String expired = signer.sign(1L, 2L, Instant.now().minusSeconds(5));
        assertThat(signer.verify(expired)).isEmpty();
        assertThat(signer.verify(null)).isEmpty();
        assertThat(signer.verify("")).isEmpty();
        assertThat(signer.verify("khongcodau")).isEmpty();
    }
}

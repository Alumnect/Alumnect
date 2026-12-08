package com.alumnect.alumnect_backend.unit;

import com.alumnect.alumnect_backend.exception.BadRequestException;
import java.util.Base64;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.extension.ExtendWith;
import com.alumnect.alumnect_backend.exception.ForbiddenException;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetException;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetGateway;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetProperties;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetStateSigner;
import com.alumnect.alumnect_backend.dto.response.mentorship.GoogleMeetStatusResponse;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetTokenCipher;
import com.alumnect.alumnect_backend.entity.mentorship.MentorProfile;
import com.alumnect.alumnect_backend.dao.mentorship.MentorProfileRepository;
import com.alumnect.alumnect_backend.common.enums.MentorStatus;
import com.alumnect.alumnect_backend.service.mentorship.MentoringGoogleMeetAuthServiceImpl;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import java.util.Optional;
import java.nio.charset.StandardCharsets;
import org.mockito.quality.Strictness;
import org.junit.jupiter.api.Test;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.TokenResponse;
import com.alumnect.alumnect_backend.entity.user.User;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * FE-71 Google Meet account connection of a Mentor.
 * Report sheet : FE-71 (Report5_Unit_Test.xlsx)
 * Functions    : MentoringGoogleMeetAuthServiceImpl.getStatus(), buildAuthUrl(), handleCallback(), disconnect()
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
@DisplayName("FE-71 Google Meet account connection")
class FE71_GoogleMeetAccountTest {

    private static final String KEY = Base64.getEncoder().encodeToString("0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8));

    @Mock MentorProfileRepository mentorProfileRepository;
    @Mock GoogleMeetGateway gateway;

    private GoogleMeetProperties props;
    private GoogleMeetTokenCipher cipher;
    private GoogleMeetStateSigner signer;
    private MentoringGoogleMeetAuthServiceImpl service;
    private MentorProfile profile;

    @BeforeEach
    void setUp() {
        props = new GoogleMeetProperties();
        props.setClientId("cid");
        props.setClientSecret("secret");
        props.getMeet().setTokenEncryptionKey(KEY);
        props.getMeet().setFrontendRedirectUrl("https://app/status");
        cipher = new GoogleMeetTokenCipher(props);
        signer = new GoogleMeetStateSigner(props);
        service = new MentoringGoogleMeetAuthServiceImpl(mentorProfileRepository, gateway, props, signer, cipher);
        profile = MentorProfile.builder().id(7L).user(User.builder().id(10L).build()).mentorStatus(MentorStatus.ACTIVE).build();
        when(mentorProfileRepository.findByUserId(10L)).thenReturn(Optional.of(profile));
        when(mentorProfileRepository.findById(7L)).thenReturn(Optional.of(profile));
    }

    private String idToken(String aud) {
        String json = "{\"iss\":\"https://accounts.google.com\",\"aud\":\"" + aud + "\",\"sub\":\"g-1\",\"email\":\"m@gmail.com\"}";
        return "h." + Base64.getUrlEncoder().withoutPadding().encodeToString(json.getBytes(StandardCharsets.UTF_8)) + ".s";
    }

    private void tokens(String refresh, String id) {
        when(gateway.exchangeCode("code")).thenReturn(new TokenResponse("access", refresh, 3600L, id, null));
    }

    private String callback() {
        return service.handleCallback("code", signer.sign(7L, 10L), null);
    }

    @Test
    @DisplayName("UTCID01 - getStatus: connected mentor -> connected = true with email")
    // XL|N|Google Meet is configured && Mentor has a stored refresh token|getStatus(10)|R:configured = true, connected = true, Google email returned
    void utcid01() {
        profile.setGoogleMeetRefreshToken(cipher.encrypt("rt"));
        profile.setGoogleMeetEmail("m@gmail.com");

        GoogleMeetStatusResponse res = service.getStatus(10L);

        assertThat(res.isConnected()).isTrue();
        assertThat(res.isConfigured()).isTrue();
        assertThat(res.getEmail()).isEqualTo("m@gmail.com");
    }

    @Test
    @DisplayName("UTCID02 - getStatus: no mentor profile -> connected = false")
    // XL|A|User has no Mentor profile|getStatus(99)|R:connected = false, email = null
    void utcid02() {
        GoogleMeetStatusResponse res = service.getStatus(99L);

        assertThat(res.isConnected()).isFalse();
        assertThat(res.getEmail()).isNull();
    }

    @Test
    @DisplayName("UTCID03 - buildAuthUrl: active mentor -> Google consent URL with offline access and signed state")
    // XL|N|Google Meet is configured && Mentor profile is ACTIVE|buildAuthUrl(10)|R:Google OAuth URL with client_id, access_type=offline, prompt=consent and state
    void utcid03() {
        String url = service.buildAuthUrl(10L).getUrl();

        assertThat(url).startsWith("https://accounts.google.com/o/oauth2/v2/auth?client_id=cid")
                .contains("access_type=offline").contains("prompt=consent").contains("&state=");
    }

    @Test
    @DisplayName("UTCID04 - buildAuthUrl: not configured -> BadRequestException")
    // XL|A|Google Meet is not configured|buildAuthUrl(10)|E:BadRequestException: Tính năng Google Meet chưa được cấu hình
    void utcid04() {
        props.setClientSecret("");

        assertThatThrownBy(() -> service.buildAuthUrl(10L))
                .isInstanceOf(BadRequestException.class).hasMessage("Tính năng Google Meet chưa được cấu hình");
    }

    @Test
    @DisplayName("UTCID05 - buildAuthUrl: no mentor profile -> ForbiddenException")
    // XL|A|User has no Mentor profile|buildAuthUrl(99)|E:ForbiddenException: Bạn chưa có hồ sơ Mentor.
    void utcid05() {
        assertThatThrownBy(() -> service.buildAuthUrl(99L))
                .isInstanceOf(ForbiddenException.class).hasMessage("Bạn chưa có hồ sơ Mentor.");
    }

    @Test
    @DisplayName("UTCID06 - buildAuthUrl: mentor not ACTIVE -> ForbiddenException")
    // XL|A|Mentor status is PAYMENT_PENDING|buildAuthUrl(10)|E:ForbiddenException: Mentor profile is not active
    void utcid06() {
        profile.setMentorStatus(MentorStatus.PAYMENT_PENDING);

        assertThatThrownBy(() -> service.buildAuthUrl(10L)).isInstanceOf(ForbiddenException.class);
    }

    @Test
    @DisplayName("UTCID07 - handleCallback: valid code -> encrypted refresh token saved, redirect connected")
    // XL|N|Valid signed state && Google returns a refresh token and a valid id_token|handleCallback(code, state, null)|R:Refresh token saved encrypted, redirect googleMeet=connected
    void utcid07() {
        tokens("refresh-1", idToken("cid"));

        assertThat(callback()).isEqualTo("https://app/status?googleMeet=connected");
        assertThat(profile.getGoogleMeetRefreshToken()).isNotEqualTo("refresh-1");
        assertThat(cipher.decrypt(profile.getGoogleMeetRefreshToken())).isEqualTo("refresh-1");
        assertThat(profile.getGoogleMeetUserId()).isEqualTo("g-1");
        verify(mentorProfileRepository).save(profile);
    }

    @Test
    @DisplayName("UTCID08 - handleCallback: forged state -> invalid_state")
    // XL|A|State is forged or expired|handleCallback(code, 'abc.def', null)|R:Redirect reason=invalid_state, nothing saved
    void utcid08() {
        assertThat(service.handleCallback("code", "abc.def", null)).endsWith("reason=invalid_state");
        verify(mentorProfileRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID09 - handleCallback: user denied consent -> access_denied")
    // XL|A|User refused the Google consent screen|handleCallback(null, state, 'access_denied')|R:Redirect reason=access_denied
    void utcid09() {
        assertThat(service.handleCallback(null, signer.sign(7L, 10L), "access_denied")).endsWith("reason=access_denied");
    }

    @Test
    @DisplayName("UTCID10 - handleCallback: missing code -> missing_code")
    // XL|B|State is valid but the code is blank|handleCallback('', state, null)|R:Redirect reason=missing_code
    void utcid10() {
        assertThat(service.handleCallback("", signer.sign(7L, 10L), null)).endsWith("reason=missing_code");
    }

    @Test
    @DisplayName("UTCID11 - handleCallback: state of another user -> invalid_mentor")
    // XL|A|Mentor profile in the state belongs to a different user|handleCallback(code, state, null)|R:Redirect reason=invalid_mentor
    void utcid11() {
        assertThat(service.handleCallback("code", signer.sign(7L, 999L), null)).endsWith("reason=invalid_mentor");
        verify(gateway, never()).exchangeCode(anyString());
    }

    @Test
    @DisplayName("UTCID12 - handleCallback: code exchange fails -> exchange_failed")
    // XL|A|Google rejects the authorization code|handleCallback(code, state, null)|R:Redirect reason=exchange_failed
    void utcid12() {
        when(gateway.exchangeCode("code")).thenThrow(new GoogleMeetException(GoogleMeetException.Kind.INVALID_GRANT, "bad"));

        assertThat(callback()).endsWith("reason=exchange_failed");
    }

    @Test
    @DisplayName("UTCID13 - handleCallback: no refresh token -> no_refresh_token")
    // XL|A|Google returns no refresh token|handleCallback(code, state, null)|R:Redirect reason=no_refresh_token, nothing saved
    void utcid13() {
        tokens(null, idToken("cid"));

        assertThat(callback()).endsWith("reason=no_refresh_token");
        verify(mentorProfileRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID14 - handleCallback: id_token issued for another client -> invalid_token")
    // XL|A|id_token audience is another client id|handleCallback(code, state, null)|R:Redirect reason=invalid_token, nothing saved
    void utcid14() {
        tokens("refresh-1", idToken("other-client"));

        assertThat(callback()).endsWith("reason=invalid_token");
        verify(mentorProfileRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID15 - disconnect: token cleared even when revoke fails")
    // XL|N|Mentor is connected && Google revoke call fails|disconnect(10)|R:All Google Meet fields cleared and saved
    void utcid15() {
        profile.setGoogleMeetRefreshToken(cipher.encrypt("rt"));
        profile.setGoogleMeetEmail("m@gmail.com");
        doThrow(new RuntimeException("offline")).when(gateway).revokeToken("rt");

        service.disconnect(10L);

        verify(gateway).revokeToken("rt");
        assertThat(profile.getGoogleMeetRefreshToken()).isNull();
        assertThat(profile.getGoogleMeetEmail()).isNull();
        verify(mentorProfileRepository).save(profile);
    }

    @Test
    @DisplayName("UTCID16 - disconnect: user is not a mentor -> ForbiddenException")
    // XL|A|User has no Mentor profile|disconnect(99)|E:ForbiddenException: Chỉ Mentor mới có thể ngắt liên kết Google Meet.
    void utcid16() {
        assertThatThrownBy(() -> service.disconnect(99L))
                .isInstanceOf(ForbiddenException.class).hasMessage("Chỉ Mentor mới có thể ngắt liên kết Google Meet.");
    }
}

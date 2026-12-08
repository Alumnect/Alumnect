package com.alumnect.alumnect_backend.integration.google;

import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ConferenceRecordInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ParticipantInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.SessionInterval;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.SpaceInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.TokenResponse;

import java.util.List;

/**
 * Cổng giao tiếp với Google OAuth 2.0 và Google Meet REST API v2. Tách thành interface để service dễ mock khi test.
 * Mọi lỗi được ném dưới dạng {@link GoogleMeetException}.
 */
public interface GoogleMeetGateway {

    /** Đổi authorization code lấy access/refresh/id token. */
    TokenResponse exchangeCode(String code);

    /** Dùng refresh token lấy access token mới; invalid_grant được ném với Kind.INVALID_GRANT. */
    TokenResponse refreshAccessToken(String refreshToken);

    /** Thu hồi token tại Google (best-effort). */
    void revokeToken(String token);

    /** Tạo phòng họp mới (accessType OPEN để học viên vào không cần xin phép). */
    SpaceInfo createSpace(String accessToken);

    /** Liệt kê các conferenceRecord của một space (mọi trang). */
    List<ConferenceRecordInfo> listConferenceRecords(String accessToken, String spaceName);

    /** Liệt kê người tham gia của một conferenceRecord (mọi trang). */
    List<ParticipantInfo> listParticipants(String accessToken, String conferenceRecordName);

    /** Liệt kê các lượt vào-ra của một người tham gia (mọi trang). */
    List<SessionInterval> listParticipantSessions(String accessToken, String participantName);
}

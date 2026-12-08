package com.alumnect.alumnect_backend.integration.google;

import com.alumnect.alumnect_backend.integration.google.GoogleMeetException.Kind;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ConferenceRecordInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ParticipantInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ParticipantType;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.SessionInterval;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.SpaceInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.TokenResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.ResourceAccessException;

import java.net.http.HttpClient;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Cài đặt {@link GoogleMeetGateway} bằng {@link RestClient} (JDK HttpClient, timeout kết nối 5s / đọc 15s).
 * Không bao giờ ghi log token hoặc body phản hồi; chỉ log mã trạng thái và mã lỗi ngắn của Google.
 */
@Slf4j
@Component
public class GoogleMeetGatewayImpl implements GoogleMeetGateway {

    static final String TOKEN_URL = "https://oauth2.googleapis.com/token";
    static final String REVOKE_URL = "https://oauth2.googleapis.com/revoke";
    static final String MEET_BASE = "https://meet.googleapis.com/v2";
    private static final int MAX_PAGES = 50;
    /** Chỉ cho phép tên tài nguyên dạng conferenceRecords/abc/participants/xyz để tránh chèn đường dẫn lạ */
    private static final Pattern RESOURCE_NAME = Pattern.compile("^[A-Za-z0-9_\\-]+(/[A-Za-z0-9_\\-]+)*$");

    private final ObjectMapper mapper = new ObjectMapper();
    private final GoogleMeetProperties properties;
    private final RestClient restClient;

    public GoogleMeetGatewayImpl(GoogleMeetProperties properties) {
        this.properties = properties;
        HttpClient httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(15));
        this.restClient = RestClient.builder().requestFactory(factory).build();
    }

    // ------------------------------------------------------------------ OAuth

    @Override
    public TokenResponse exchangeCode(String code) {
        String form = "code=" + enc(code)
                + "&client_id=" + enc(properties.resolveClientId())
                + "&client_secret=" + enc(properties.resolveClientSecret())
                + "&redirect_uri=" + enc(properties.getMeet().getRedirectUri())
                + "&grant_type=authorization_code";
        return parseToken(postForm(TOKEN_URL, form));
    }

    @Override
    public TokenResponse refreshAccessToken(String refreshToken) {
        String form = "refresh_token=" + enc(refreshToken)
                + "&client_id=" + enc(properties.resolveClientId())
                + "&client_secret=" + enc(properties.resolveClientSecret())
                + "&grant_type=refresh_token";
        return parseToken(postForm(TOKEN_URL, form));
    }

    @Override
    public void revokeToken(String token) {
        postForm(REVOKE_URL, "token=" + enc(token));
    }

    private TokenResponse parseToken(JsonNode n) {
        String access = text(n, "access_token");
        if (access == null) {
            throw new GoogleMeetException(Kind.BAD_RESPONSE, "Google không trả về access token hợp lệ.");
        }
        return new TokenResponse(access, text(n, "refresh_token"),
                n.hasNonNull("expires_in") ? n.get("expires_in").asLong() : null,
                text(n, "id_token"), text(n, "scope"));
    }

    // ------------------------------------------------------------------ Meet API

    @Override
    public SpaceInfo createSpace(String accessToken) {
        JsonNode n = send(restClient.post().uri(MEET_BASE + "/spaces")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"config\":{\"accessType\":\"OPEN\"}}"), true);
        String name = text(n, "name");
        String uri = text(n, "meetingUri");
        if (name == null || uri == null) {
            throw new GoogleMeetException(Kind.BAD_RESPONSE, "Google không trả về thông tin phòng họp hợp lệ.");
        }
        return new SpaceInfo(name, uri, text(n, "meetingCode"));
    }

    @Override
    public List<ConferenceRecordInfo> listConferenceRecords(String accessToken, String spaceName) {
        requireResourceName(spaceName);
        List<ConferenceRecordInfo> result = new ArrayList<>();
        String filter = "space.name=\"" + spaceName + "\"";
        String pageToken = null;
        for (int page = 0; page < MAX_PAGES; page++) {
            JsonNode n = getJson(accessToken, MEET_BASE + "/conferenceRecords?pageSize=100&filter={f}"
                    + (pageToken != null ? "&pageToken={t}" : ""), pageToken != null
                    ? Map.of("f", filter, "t", pageToken) : Map.of("f", filter));
            for (JsonNode item : n.path("conferenceRecords")) {
                result.add(new ConferenceRecordInfo(text(item, "name"), instant(item, "startTime"), instant(item, "endTime")));
            }
            pageToken = text(n, "nextPageToken");
            if (pageToken == null) break;
        }
        return result;
    }

    @Override
    public List<ParticipantInfo> listParticipants(String accessToken, String conferenceRecordName) {
        requireResourceName(conferenceRecordName);
        List<ParticipantInfo> result = new ArrayList<>();
        String pageToken = null;
        for (int page = 0; page < MAX_PAGES; page++) {
            JsonNode n = getJson(accessToken, MEET_BASE + "/" + conferenceRecordName + "/participants?pageSize=100"
                    + (pageToken != null ? "&pageToken={t}" : ""), pageToken != null ? Map.of("t", pageToken) : Map.of());
            for (JsonNode p : n.path("participants")) {
                result.add(toParticipant(p));
            }
            pageToken = text(n, "nextPageToken");
            if (pageToken == null) break;
        }
        return result;
    }

    @Override
    public List<SessionInterval> listParticipantSessions(String accessToken, String participantName) {
        requireResourceName(participantName);
        List<SessionInterval> result = new ArrayList<>();
        String pageToken = null;
        for (int page = 0; page < MAX_PAGES; page++) {
            JsonNode n = getJson(accessToken, MEET_BASE + "/" + participantName + "/participantSessions?pageSize=100"
                    + (pageToken != null ? "&pageToken={t}" : ""), pageToken != null ? Map.of("t", pageToken) : Map.of());
            for (JsonNode s : n.path("participantSessions")) {
                Instant start = instant(s, "startTime");
                if (start != null) {
                    result.add(new SessionInterval(start, instant(s, "endTime")));
                }
            }
            pageToken = text(n, "nextPageToken");
            if (pageToken == null) break;
        }
        return result;
    }

    private ParticipantInfo toParticipant(JsonNode p) {
        String name = text(p, "name");
        if (p.hasNonNull("signedinUser")) {
            JsonNode u = p.get("signedinUser");
            String user = text(u, "user");
            String id = user != null && user.startsWith("users/") ? user.substring("users/".length()) : user;
            return new ParticipantInfo(name, text(u, "displayName"), id, ParticipantType.SIGNED_IN);
        }
        if (p.hasNonNull("anonymousUser")) {
            return new ParticipantInfo(name, text(p.get("anonymousUser"), "displayName"), null, ParticipantType.ANONYMOUS);
        }
        if (p.hasNonNull("phoneUser")) {
            return new ParticipantInfo(name, text(p.get("phoneUser"), "displayName"), null, ParticipantType.PHONE);
        }
        return new ParticipantInfo(name, null, null, ParticipantType.UNKNOWN);
    }

    // ------------------------------------------------------------------ HTTP helpers

    private JsonNode getJson(String accessToken, String urlTemplate, Map<String, String> vars) {
        return send(restClient.get().uri(urlTemplate, vars)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken), true);
    }

    private JsonNode postForm(String url, String form) {
        return send(restClient.post().uri(url)
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form), false);
    }

    /** Thực thi request, đọc body dạng chuỗi và ánh xạ lỗi HTTP sang {@link GoogleMeetException}. */
    private JsonNode send(RestClient.RequestHeadersSpec<?> spec, boolean meetApi) {
        try {
            return spec.exchange((request, response) -> {
                int status = response.getStatusCode().value();
                byte[] bytes = response.getBody().readAllBytes();
                String body = new String(bytes, java.nio.charset.StandardCharsets.UTF_8);
                if (status >= 200 && status < 300) {
                    if (body.isBlank()) {
                        return mapper.createObjectNode();
                    }
                    try {
                        return mapper.readTree(body);
                    } catch (Exception e) {
                        throw new GoogleMeetException(Kind.BAD_RESPONSE, "Phản hồi từ Google không đúng định dạng.");
                    }
                }
                throw mapError(status, body, meetApi);
            });
        } catch (GoogleMeetException e) {
            throw e;
        } catch (ResourceAccessException e) {
            log.warn("Không kết nối được tới Google: {}", e.getClass().getSimpleName());
            throw new GoogleMeetException(Kind.NETWORK, "Không kết nối được tới Google, vui lòng thử lại sau.", e);
        } catch (RuntimeException e) {
            log.warn("Lỗi không mong đợi khi gọi Google: {}", e.getClass().getSimpleName());
            throw new GoogleMeetException(Kind.NETWORK, "Không kết nối được tới Google, vui lòng thử lại sau.", e);
        }
    }

    private GoogleMeetException mapError(int status, String body, boolean meetApi) {
        String code = null;
        try {
            JsonNode n = mapper.readTree(body);
            JsonNode err = n.path("error");
            code = err.isTextual() ? err.asText() : err.path("status").asText(null);
        } catch (Exception ignored) {
            // bỏ qua: body không phải JSON
        }
        log.warn("Google trả về lỗi HTTP {} (mã lỗi: {})", status, code);
        if ("invalid_grant".equals(code)) {
            return new GoogleMeetException(Kind.INVALID_GRANT, "Phiên liên kết Google đã hết hạn hoặc bị thu hồi.");
        }
        return switch (status) {
            case 401 -> new GoogleMeetException(Kind.UNAUTHORIZED, "Google từ chối thông tin xác thực.");
            case 403 -> new GoogleMeetException(Kind.FORBIDDEN, meetApi
                    ? "Google từ chối truy cập dữ liệu cuộc họp (thiếu quyền hoặc tài khoản không được phép)."
                    : "Google từ chối yêu cầu.");
            case 404 -> new GoogleMeetException(Kind.NOT_FOUND, "Không tìm thấy dữ liệu trên Google Meet.");
            case 429 -> new GoogleMeetException(Kind.RATE_LIMITED, "Google đang giới hạn số lượng yêu cầu, vui lòng thử lại sau ít phút.");
            default -> status >= 500
                    ? new GoogleMeetException(Kind.SERVER_ERROR, "Dịch vụ Google tạm thời gặp sự cố, vui lòng thử lại sau.")
                    : new GoogleMeetException(Kind.BAD_RESPONSE, "Google từ chối yêu cầu (mã " + status + ").");
        };
    }

    private static void requireResourceName(String name) {
        if (name == null || !RESOURCE_NAME.matcher(name).matches()) {
            throw new GoogleMeetException(Kind.BAD_RESPONSE, "Tên tài nguyên Google Meet không hợp lệ.");
        }
    }

    private static String text(JsonNode n, String field) {
        return n != null && n.hasNonNull(field) ? n.get(field).asText() : null;
    }

    private static Instant instant(JsonNode n, String field) {
        String v = text(n, field);
        if (v == null || v.isBlank()) return null;
        try {
            return Instant.parse(v);
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static String enc(String v) {
        return java.net.URLEncoder.encode(v == null ? "" : v, java.nio.charset.StandardCharsets.UTF_8);
    }
}

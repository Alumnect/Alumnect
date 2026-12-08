package com.alumnect.alumnect_backend.integration.google;

import java.time.Instant;

/** Các DTO nội bộ mô tả dữ liệu Google trả về (đã chuẩn hóa, không phụ thuộc định dạng JSON gốc). */
public final class GoogleMeetModels {

    private GoogleMeetModels() {
    }

    /** Kết quả đổi code / làm mới token. refreshToken chỉ có ở lần đổi code đầu tiên. */
    public record TokenResponse(String accessToken, String refreshToken, Long expiresIn, String idToken, String scope) {
        /** Che thông tin nhạy cảm khi vô tình ghi log. */
        @Override
        public String toString() {
            return "TokenResponse[***]";
        }
    }

    /** Không gian họp (spaces/{id}). */
    public record SpaceInfo(String name, String meetingUri, String meetingCode) {}

    /** Bản ghi cuộc họp (conferenceRecords/{id}); endTime = null nghĩa là đang diễn ra. */
    public record ConferenceRecordInfo(String name, Instant startTime, Instant endTime) {}

    /** Loại người tham gia. */
    public enum ParticipantType { SIGNED_IN, ANONYMOUS, PHONE, UNKNOWN }

    /** Người tham gia cuộc họp; googleUserId chỉ có với tài khoản Google đăng nhập (đã bỏ tiền tố "users/"). */
    public record ParticipantInfo(String name, String displayName, String googleUserId, ParticipantType type) {}

    /** Một lượt vào-ra của người tham gia; end = null nghĩa là vẫn đang trong phòng. */
    public record SessionInterval(Instant start, Instant end) {}
}

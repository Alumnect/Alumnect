package com.alumnect.alumnect_backend.unit;

import com.alumnect.alumnect_backend.common.enums.MentoringMeetAttendanceStatus;
import com.alumnect.alumnect_backend.common.enums.MentoringMeetMatchMethod;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ParticipantInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ParticipantType;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.SessionInterval;
import com.alumnect.alumnect_backend.service.mentorship.MeetAttendanceCalculator;
import com.alumnect.alumnect_backend.service.mentorship.MeetAttendanceCalculator.ParticipantData;
import com.alumnect.alumnect_backend.service.mentorship.MeetAttendanceCalculator.Result;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Unit Test FE-70: thuật toán đối soát điểm danh Google Meet.
 */
@DisplayName("FE-70 Google Meet - Attendance calculator")
class FE70_MeetAttendanceCalculatorTest {

    private static final Instant T0 = Instant.parse("2026-01-10T10:00:00Z");
    private static final String MENTOR_GID = "111222333";

    private static Instant at(int minute) {
        return T0.plusSeconds(minute * 60L);
    }

    private static SessionInterval iv(int from, int to) {
        return new SessionInterval(at(from), at(to));
    }

    private static ParticipantData signedIn(String name, String gid, SessionInterval... ivs) {
        return new ParticipantData(new ParticipantInfo("p/" + name, name, gid, ParticipantType.SIGNED_IN), List.of(ivs));
    }

    private static ParticipantData anon(String name, SessionInterval... ivs) {
        return new ParticipantData(new ParticipantInfo("p/" + name, name, null, ParticipantType.ANONYMOUS), List.of(ivs));
    }

    private static Result evaluate(List<ParticipantData> list, int scheduled) {
        return MeetAttendanceCalculator.evaluate(list, MENTOR_GID, "Trần Mentor", "Nguyễn Văn An", scheduled, 80, at(0), at(scheduled));
    }

    @Test
    @DisplayName("UTCID21: Gộp khoảng thời gian chồng lấn không bị tính trùng")
    void mergeOverlap() {
        int minutes = MeetAttendanceCalculator.mergedMinutes(List.of(iv(0, 30), iv(20, 50), iv(60, 70)), at(0), at(120));
        assertThat(minutes).isEqualTo(60);
    }

    @Test
    @DisplayName("UTCID22: Rời rồi vào lại chỉ cộng thời gian thực sự ở trong phòng")
    void rejoin() {
        int minutes = MeetAttendanceCalculator.mergedMinutes(List.of(iv(0, 20), iv(30, 50)), at(0), at(60));
        assertThat(minutes).isEqualTo(40);
    }

    @Test
    @DisplayName("UTCID23: Giới hạn trong cửa sổ họp, endTime trống tính tới hết cửa sổ, làm tròn xuống")
    void clipAndOpenEnd() {
        assertThat(MeetAttendanceCalculator.mergedMinutes(List.of(iv(-10, 30)), at(0), at(60))).isEqualTo(30);
        assertThat(MeetAttendanceCalculator.mergedMinutes(List.of(new SessionInterval(at(40), null)), at(0), at(60))).isEqualTo(20);
        assertThat(MeetAttendanceCalculator.mergedMinutes(
                List.of(new SessionInterval(at(0), at(0).plusSeconds(119))), at(0), at(60))).isEqualTo(1);
    }

    @Test
    @DisplayName("UTCID24: Không ai ngoài Mentor -> NO_SHOW")
    void noShow() {
        Result r = evaluate(List.of(signedIn("Trần Mentor", MENTOR_GID, iv(0, 60))), 60);
        assertThat(r.status()).isEqualTo(MentoringMeetAttendanceStatus.NO_SHOW);
        assertThat(r.menteeMinutes()).isZero();
        assertThat(r.mentorMinutes()).isEqualTo(60);
    }

    @Test
    @DisplayName("UTCID25: 79% -> LOW_ATTENDANCE_WARNING, kèm ghi chú chi tiết")
    void lowAttendance79() {
        Result r = evaluate(List.of(
                signedIn("Trần Mentor", MENTOR_GID, iv(0, 100)),
                anon("nguyen van an", iv(0, 79))), 100);
        assertThat(r.status()).isEqualTo(MentoringMeetAttendanceStatus.LOW_ATTENDANCE_WARNING);
        assertThat(r.menteeMinutes()).isEqualTo(79);
        assertThat(r.ratio()).isEqualByComparingTo(new BigDecimal("79.00"));
        assertThat(r.note()).contains("79/100").contains("80%");
    }

    @Test
    @DisplayName("UTCID26: 80% -> VERIFIED_PASS; tối đa 100%")
    void pass80() {
        Result r = evaluate(List.of(
                signedIn("Trần Mentor", MENTOR_GID, iv(0, 100)),
                anon("Nguyễn Văn An", iv(0, 80))), 100);
        assertThat(r.status()).isEqualTo(MentoringMeetAttendanceStatus.VERIFIED_PASS);
        assertThat(r.matchMethod()).isEqualTo(MentoringMeetMatchMethod.DISPLAY_NAME);

        Result full = MeetAttendanceCalculator.evaluate(List.of(
                signedIn("Trần Mentor", MENTOR_GID, iv(0, 100)),
                anon("Nguyễn Văn An", iv(0, 100))), MENTOR_GID, "Trần Mentor", "Nguyễn Văn An", 60, 80, at(0), at(100));
        assertThat(full.ratio()).isEqualByComparingTo(new BigDecimal("100.00"));
    }

    @Test
    @DisplayName("UTCID27: Mentor được nhận diện theo mã Google dù tên hiển thị khác")
    void mentorByGoogleId() {
        Result r = evaluate(List.of(
                signedIn("Biệt danh lạ", MENTOR_GID, iv(0, 60)),
                signedIn("Nguyen Van An", "999", iv(0, 60))), 60);
        assertThat(r.mentorMinutes()).isEqualTo(60);
        assertThat(r.status()).isEqualTo(MentoringMeetAttendanceStatus.VERIFIED_PASS);
        assertThat(r.participants()).anyMatch(p -> p.role().equals("MENTOR") && p.matchMethod() == MentoringMeetMatchMethod.GOOGLE_ID);
        assertThat(r.participants()).anyMatch(p -> p.role().equals("MENTEE"));
    }

    @Test
    @DisplayName("UTCID28: Khớp tên không dấu, không phân biệt hoa thường và thứ tự từ")
    void displayNameNormalization() {
        assertThat(MeetAttendanceCalculator.normalizeName("  Nguyễn  Đức ")).isEqualTo("nguyen duc");
        Result r = evaluate(List.of(
                signedIn("Trần Mentor", MENTOR_GID, iv(0, 60)),
                anon("AN NGUYEN VAN", iv(0, 60))), 60);
        assertThat(r.matchMethod()).isEqualTo(MentoringMeetMatchMethod.DISPLAY_NAME);
    }

    @Test
    @DisplayName("UTCID29: Chỉ còn một người ẩn danh khác tên -> ANONYMOUS_FALLBACK, ghi chú độ tin cậy thấp")
    void anonymousFallback() {
        Result r = evaluate(List.of(
                signedIn("Trần Mentor", MENTOR_GID, iv(0, 60)),
                anon("Guest 1234", iv(0, 30))), 60);
        assertThat(r.matchMethod()).isEqualTo(MentoringMeetMatchMethod.ANONYMOUS_FALLBACK);
        assertThat(r.menteeMinutes()).isEqualTo(30);
        assertThat(r.status()).isEqualTo(MentoringMeetAttendanceStatus.LOW_ATTENDANCE_WARNING);
        assertThat(r.note()).contains("độ tin cậy THẤP");
    }

    @Test
    @DisplayName("UTCID30: Nhiều người không xác định -> không đoán, cảnh báo xem xét thủ công")
    void ambiguous() {
        Result r = evaluate(List.of(
                signedIn("Trần Mentor", MENTOR_GID, iv(0, 60)),
                anon("Guest A", iv(0, 60)),
                anon("Guest B", iv(0, 60))), 60);
        assertThat(r.matchMethod()).isEqualTo(MentoringMeetMatchMethod.NONE);
        assertThat(r.status()).isEqualTo(MentoringMeetAttendanceStatus.LOW_ATTENDANCE_WARNING);
        assertThat(r.menteeMinutes()).isNull();
        assertThat(r.note()).contains("xem xét thủ công");
    }

    @Test
    @DisplayName("UTCID31: Học viên vào-ra nhiều lần trên nhiều thiết bị được gộp một lần")
    void multiDeviceMerged() {
        Result r = evaluate(List.of(
                signedIn("Trần Mentor", MENTOR_GID, iv(0, 60)),
                anon("Nguyễn Văn An", iv(0, 30)),
                anon("Nguyễn Văn An", iv(20, 50))), 60);
        assertThat(r.menteeMinutes()).isEqualTo(50);
    }
}

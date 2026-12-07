package com.alumnect.alumnect_backend.service.mentorship;

import com.alumnect.alumnect_backend.common.enums.MentoringMeetAttendanceStatus;
import com.alumnect.alumnect_backend.common.enums.MentoringMeetMatchMethod;
import com.alumnect.alumnect_backend.common.util.VietnameseStringUtils;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ParticipantInfo;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.ParticipantType;
import com.alumnect.alumnect_backend.integration.google.GoogleMeetModels.SessionInterval;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Thuật toán thuần (không I/O) đối soát điểm danh từ dữ liệu Google Meet REST API v2.
 *
 * <h3>Giới hạn của Google Meet API cần lưu ý</h3>
 * <ul>
 *   <li>Danh sách participants / participantSessions chỉ đọc được bằng token của chủ phòng (Mentor) với scope
 *       meetings.space.readonly; Admin hay học viên không tự gọi được.</li>
 *   <li>Dữ liệu conferenceRecords có độ trễ sau khi buổi họp kết thúc (thường vài phút, đôi khi lâu hơn) nên scheduler
 *       chỉ đối soát sau {@code auto-check-delay-minutes} kể từ giờ kết thúc dự kiến.</li>
 *   <li>API không trả email. Người dùng đăng nhập Google chỉ có displayName + mã {@code users/{id}}; người ẩn danh
 *       và người gọi điện chỉ có tên hiển thị tự nhập, nên việc khớp học viên là gần đúng.</li>
 *   <li>Với Gmail cá nhân, một số dữ liệu chi tiết có thể bị hạn chế so với Google Workspace; khi bị từ chối (403)
 *       hoặc không có dữ liệu, kết quả giữ ở trạng thái chờ để Mentor/Admin xem xét thủ công.</li>
 * </ul>
 *
 * <h3>Cách khớp và fallback</h3>
 * <ol>
 *   <li>Mentor: khớp mã Google ({@code users/{id}}) với google_meet_user_id; nếu không có thì khớp tên hiển thị.</li>
 *   <li>Học viên: khớp tên hiển thị (không dấu, không phân biệt hoa thường, không phân biệt thứ tự từ) -> DISPLAY_NAME.</li>
 *   <li>Nếu không khớp tên và sau khi loại Mentor chỉ còn đúng 1 người -> ANONYMOUS_FALLBACK (độ tin cậy thấp).</li>
 *   <li>Nếu còn nhiều người không xác định -> KHÔNG đoán (NONE) và đánh dấu cảnh báo để xem xét thủ công.</li>
 *   <li>Thời gian tham gia = tổng các khoảng [vào, ra] đã gộp (rời/vào lại không bị tính trùng), cắt trong cửa sổ cuộc họp.</li>
 * </ol>
 */
public final class MeetAttendanceCalculator {

    private MeetAttendanceCalculator() {
    }

    /** Người tham gia kèm các lượt vào-ra. */
    public record ParticipantData(ParticipantInfo info, List<SessionInterval> intervals) {}

    /** Người tham gia sau phân loại. */
    public record Classified(String displayName, String role, int minutes, MentoringMeetMatchMethod matchMethod) {}

    /** Kết quả đối soát. menteeMinutes/ratio có thể null khi không xác định được học viên. */
    public record Result(MentoringMeetAttendanceStatus status,
                         MentoringMeetMatchMethod matchMethod,
                         Integer menteeMinutes,
                         Integer mentorMinutes,
                         BigDecimal ratio,
                         String note,
                         List<Classified> participants) {}

    /**
     * Gộp các khoảng thời gian chồng lấn, cắt trong [windowStart, windowEnd] và trả về số phút (làm tròn xuống).
     * Khoảng có end = null được coi là kéo dài tới windowEnd.
     */
    public static int mergedMinutes(List<SessionInterval> intervals, Instant windowStart, Instant windowEnd) {
        if (intervals == null || intervals.isEmpty() || windowEnd == null) {
            return 0;
        }
        List<Instant[]> clipped = new ArrayList<>();
        for (SessionInterval i : intervals) {
            if (i == null || i.start() == null) continue;
            Instant s = i.start();
            Instant e = i.end() != null ? i.end() : windowEnd;
            if (windowStart != null && s.isBefore(windowStart)) s = windowStart;
            if (e.isAfter(windowEnd)) e = windowEnd;
            if (e.isAfter(s)) {
                clipped.add(new Instant[]{s, e});
            }
        }
        clipped.sort(Comparator.comparing(a -> a[0]));
        long seconds = 0;
        Instant curStart = null;
        Instant curEnd = null;
        for (Instant[] c : clipped) {
            if (curStart == null) {
                curStart = c[0];
                curEnd = c[1];
            } else if (!c[0].isAfter(curEnd)) {
                if (c[1].isAfter(curEnd)) curEnd = c[1];
            } else {
                seconds += Duration.between(curStart, curEnd).getSeconds();
                curStart = c[0];
                curEnd = c[1];
            }
        }
        if (curStart != null) {
            seconds += Duration.between(curStart, curEnd).getSeconds();
        }
        return (int) (seconds / 60);
    }

    /** Chuẩn hóa tên để so khớp: bỏ dấu, thường hóa, gộp khoảng trắng. */
    public static String normalizeName(String name) {
        if (name == null) return "";
        String s = VietnameseStringUtils.removeAccents(name);
        s = s == null ? "" : s;
        return s.toLowerCase(Locale.ROOT).replace('đ', 'd').replaceAll("[^a-z0-9 ]", " ").trim().replaceAll("\\s+", " ");
    }

    static boolean namesMatch(String a, String b) {
        String na = normalizeName(a);
        String nb = normalizeName(b);
        if (na.isEmpty() || nb.isEmpty()) return false;
        if (na.equals(nb)) return true;
        Set<String> ta = new HashSet<>(Arrays.asList(na.split(" ")));
        Set<String> tb = new HashSet<>(Arrays.asList(nb.split(" ")));
        return ta.size() >= 2 && ta.equals(tb);
    }

    /**
     * Phân loại người tham gia và tính kết quả điểm danh.
     *
     * @param scheduledMinutes thời lượng dự kiến (phút)
     * @param thresholdPercent ngưỡng đạt (%)
     * @param windowStart/windowEnd cửa sổ cuộc họp thực tế (windowEnd = giờ kết thúc, hoặc hiện tại nếu đang diễn ra)
     */
    public static Result evaluate(List<ParticipantData> participants,
                                  String mentorGoogleUserId,
                                  String mentorName,
                                  String studentName,
                                  int scheduledMinutes,
                                  int thresholdPercent,
                                  Instant windowStart,
                                  Instant windowEnd) {
        List<ParticipantData> mentorGroup = new ArrayList<>();
        List<ParticipantData> others = new ArrayList<>();
        boolean hasMentorById = mentorGoogleUserId != null && !mentorGoogleUserId.isBlank()
                && participants.stream().anyMatch(p -> isMentorById(p, mentorGoogleUserId));
        for (ParticipantData p : participants) {
            boolean isMentor = hasMentorById
                    ? isMentorById(p, mentorGoogleUserId)
                    : namesMatch(p.info().displayName(), mentorName);
            (isMentor ? mentorGroup : others).add(p);
        }

        List<ParticipantData> menteeGroup = new ArrayList<>();
        MentoringMeetMatchMethod method = MentoringMeetMatchMethod.NONE;
        for (ParticipantData p : others) {
            if (namesMatch(p.info().displayName(), studentName)) {
                menteeGroup.add(p);
            }
        }
        if (!menteeGroup.isEmpty()) {
            method = MentoringMeetMatchMethod.DISPLAY_NAME;
        } else if (others.size() == 1) {
            menteeGroup.add(others.get(0));
            method = MentoringMeetMatchMethod.ANONYMOUS_FALLBACK;
        }

        int mentorMinutes = minutesOf(mentorGroup, windowStart, windowEnd);

        // Phân loại chi tiết từng người
        List<Classified> classified = new ArrayList<>();
        for (ParticipantData p : mentorGroup) {
            classified.add(new Classified(label(p), "MENTOR", minutesOf(List.of(p), windowStart, windowEnd),
                    hasMentorById ? MentoringMeetMatchMethod.GOOGLE_ID : MentoringMeetMatchMethod.DISPLAY_NAME));
        }
        for (ParticipantData p : others) {
            boolean mentee = menteeGroup.contains(p);
            classified.add(new Classified(label(p), mentee ? "MENTEE" : "OTHER", minutesOf(List.of(p), windowStart, windowEnd),
                    mentee ? method : MentoringMeetMatchMethod.NONE));
        }

        // Không có ai ngoài Mentor -> học viên vắng mặt
        if (others.isEmpty()) {
            return new Result(MentoringMeetAttendanceStatus.NO_SHOW, MentoringMeetMatchMethod.NONE, 0, mentorMinutes,
                    BigDecimal.ZERO.setScale(2),
                    "Google Meet không ghi nhận người tham gia nào ngoài Mentor. Học viên không có mặt trong buổi học.",
                    classified);
        }

        // Nhiều người không xác định được -> không đoán
        if (menteeGroup.isEmpty()) {
            return new Result(MentoringMeetAttendanceStatus.LOW_ATTENDANCE_WARNING, MentoringMeetMatchMethod.NONE, null, mentorMinutes,
                    null,
                    "Không xác định được học viên trong " + others.size() + " người tham gia (tên hiển thị không khớp và có nhiều người ẩn danh/khác). "
                            + "Hệ thống không tự đoán; cần xem xét thủ công.",
                    classified);
        }

        int menteeMinutes = minutesOf(menteeGroup, windowStart, windowEnd);
        int scheduled = Math.max(1, scheduledMinutes);
        BigDecimal ratio = BigDecimal.valueOf(menteeMinutes).multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(scheduled), 2, RoundingMode.HALF_UP);
        if (ratio.compareTo(BigDecimal.valueOf(100)) > 0) {
            ratio = BigDecimal.valueOf(100).setScale(2);
        }

        String confidence = method == MentoringMeetMatchMethod.ANONYMOUS_FALLBACK
                ? " Lưu ý độ tin cậy THẤP: học viên được suy ra vì đó là người duy nhất ngoài Mentor (có thể là tài khoản ẩn danh/khác tên)."
                : " Khớp theo tên hiển thị trên Google Meet.";

        if (menteeMinutes == 0) {
            return new Result(MentoringMeetAttendanceStatus.NO_SHOW, method, 0, mentorMinutes, ratio,
                    "Học viên có tên trong phòng nhưng thời gian tham gia thực tế bằng 0 phút." + confidence, classified);
        }

        // So sánh số nguyên để tránh sai số làm tròn: menteeMinutes*100 < threshold*scheduled
        boolean low = (long) menteeMinutes * 100 < (long) thresholdPercent * scheduled;
        if (low) {
            String note = "Học viên tham gia " + menteeMinutes + "/" + scheduled + " phút (" + ratio.stripTrailingZeros().toPlainString()
                    + "%), thấp hơn ngưỡng " + thresholdPercent + "%." + confidence;
            return new Result(MentoringMeetAttendanceStatus.LOW_ATTENDANCE_WARNING, method, menteeMinutes, mentorMinutes, ratio, note, classified);
        }
        String note = method == MentoringMeetMatchMethod.ANONYMOUS_FALLBACK ? "Học viên tham gia " + menteeMinutes + "/" + scheduled
                + " phút (" + ratio.stripTrailingZeros().toPlainString() + "%)." + confidence : null;
        return new Result(MentoringMeetAttendanceStatus.VERIFIED_PASS, method, menteeMinutes, mentorMinutes, ratio, note, classified);
    }

    private static boolean isMentorById(ParticipantData p, String mentorGoogleUserId) {
        return p.info().type() == ParticipantType.SIGNED_IN && mentorGoogleUserId.equals(p.info().googleUserId());
    }

    private static int minutesOf(List<ParticipantData> group, Instant windowStart, Instant windowEnd) {
        List<SessionInterval> all = new ArrayList<>();
        for (ParticipantData p : group) {
            if (p.intervals() != null) all.addAll(p.intervals());
        }
        return mergedMinutes(all, windowStart, windowEnd);
    }

    private static String label(ParticipantData p) {
        String n = p.info().displayName();
        return n == null || n.isBlank() ? "Người tham gia ẩn danh" : n;
    }
}

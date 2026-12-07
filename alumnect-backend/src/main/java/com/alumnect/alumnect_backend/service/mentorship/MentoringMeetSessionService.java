package com.alumnect.alumnect_backend.service.mentorship;

import com.alumnect.alumnect_backend.dto.request.mentorship.CreateMentoringMeetSessionRequest;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringMeetAttendanceResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringMeetSessionResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringMeetSessionSummaryResponse;

import java.util.List;

/** Dịch vụ buổi học Google Meet của Mentoring Task: tạo phòng, xem, hủy và đối soát điểm danh. */
public interface MentoringMeetSessionService {

    /** Mentor của Task tạo phòng Google Meet mới cho Task. */
    MentoringMeetSessionResponse createSession(Long currentUserId, Long taskId, CreateMentoringMeetSessionRequest request);

    /** Danh sách buổi học của Task (Mentor, học viên, thành viên nhóm và Admin), mới nhất trước. */
    List<MentoringMeetSessionResponse> getSessions(Long currentUserId, Long taskId);

    /** Mentor hủy buổi học đang SCHEDULED và chưa bắt đầu. */
    MentoringMeetSessionResponse cancelSession(Long currentUserId, Long sessionId);

    /** Mentor của Task hoặc Admin đối soát điểm danh bằng token của Mentor (chủ phòng). */
    MentoringMeetAttendanceResponse checkSessionAttendance(Long currentUserId, Long sessionId, String conferenceRecordId);

    /** Dành cho scheduler: tự đối soát một buổi học đã quá giờ kết thúc + độ trễ, rồi cảnh báo nếu cần. */
    void autoCheckSession(Long sessionId);

    /** Bản rút gọn các buổi học của Task cho bối cảnh tranh chấp của Admin. */
    List<MentoringMeetSessionSummaryResponse> getSessionSummaries(Long taskId);
}

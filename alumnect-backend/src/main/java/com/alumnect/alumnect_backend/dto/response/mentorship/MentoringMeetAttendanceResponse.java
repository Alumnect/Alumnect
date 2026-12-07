package com.alumnect.alumnect_backend.dto.response.mentorship;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

/** Kết quả đối soát điểm danh: buổi học sau cập nhật + chi tiết người tham gia đã phân loại. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MentoringMeetAttendanceResponse {
    private MentoringMeetSessionResponse session;
    private List<MentoringMeetParticipantResponse> participants;
    private String message;
}

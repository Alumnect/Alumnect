package com.alumnect.alumnect_backend.dto.request.mentorship;

import jakarta.validation.constraints.Pattern;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** DTO tùy chọn khi đối soát điểm danh: chỉ định conferenceRecord cụ thể (mặc định lấy bản ghi mới nhất). */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class CheckMentoringMeetAttendanceRequest {

    /** Mã conferenceRecord, chấp nhận "abc" hoặc "conferenceRecords/abc" */
    @Pattern(regexp = "^(conferenceRecords/)?[A-Za-z0-9_\\-]{1,120}$", message = "Mã bản ghi cuộc họp không hợp lệ.")
    private String conferenceRecordId;
}

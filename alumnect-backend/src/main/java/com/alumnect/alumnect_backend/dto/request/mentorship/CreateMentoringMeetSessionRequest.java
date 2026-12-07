package com.alumnect.alumnect_backend.dto.request.mentorship;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** DTO yêu cầu tạo buổi học Google Meet cho Mentoring Task. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CreateMentoringMeetSessionRequest {

    @NotBlank(message = "Tiêu đề buổi học không được để trống.")
    @Size(max = 255, message = "Tiêu đề buổi học không vượt quá 255 ký tự.")
    private String title;

    /** Giờ bắt đầu dự kiến (không được ở quá khứ quá 5 phút) */
    @NotNull(message = "Thời gian bắt đầu không được để trống.")
    private Instant scheduledStartTime;

    /** Thời lượng dự kiến (phút), mặc định 60 */
    @Min(value = 15, message = "Thời lượng buổi học tối thiểu 15 phút.")
    @Max(value = 480, message = "Thời lượng buổi học tối đa 480 phút.")
    private Integer scheduledDurationMinutes;
}

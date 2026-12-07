package com.alumnect.alumnect_backend.dto.response.mentorship;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** Trạng thái liên kết Google Meet của Mentor. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GoogleMeetStatusResponse {
    /** Hệ thống đã cấu hình tính năng Google Meet hay chưa */
    private boolean configured;
    private boolean connected;
    private String email;
    private Instant connectedAt;
}

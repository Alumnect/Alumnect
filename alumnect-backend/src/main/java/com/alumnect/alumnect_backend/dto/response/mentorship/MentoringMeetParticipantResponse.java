package com.alumnect.alumnect_backend.dto.response.mentorship;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Người tham gia cuộc họp đã được phân loại khi đối soát. role: MENTOR, MENTEE hoặc OTHER. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MentoringMeetParticipantResponse {
    private String displayName;
    private String role;
    private int minutes;
    /** GOOGLE_ID, DISPLAY_NAME, ANONYMOUS_FALLBACK hoặc NONE */
    private String matchMethod;
}

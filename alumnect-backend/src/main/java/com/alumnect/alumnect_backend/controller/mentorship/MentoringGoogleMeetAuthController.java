package com.alumnect.alumnect_backend.controller.mentorship;

import com.alumnect.alumnect_backend.common.api.ApiResponse;
import com.alumnect.alumnect_backend.dao.user.UserRepository;
import com.alumnect.alumnect_backend.dto.response.mentorship.GoogleMeetAuthUrlResponse;
import com.alumnect.alumnect_backend.dto.response.mentorship.GoogleMeetStatusResponse;
import com.alumnect.alumnect_backend.exception.ResourceNotFoundException;
import com.alumnect.alumnect_backend.service.mentorship.MentoringGoogleMeetAuthService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;

/** Controller liên kết Google Meet (OAuth 2.0) cho Mentor. */
@RestController
@RequestMapping("/mentoring/google-meet")
@RequiredArgsConstructor
@Tag(name = "Mentoring Google Meet Auth", description = "Liên kết tài khoản Google của Mentor để tạo phòng Google Meet")
public class MentoringGoogleMeetAuthController {

    private final MentoringGoogleMeetAuthService authService;
    private final UserRepository userRepository;

    @GetMapping("/status")
    @PreAuthorize("hasRole('ALUMNI')")
    @Operation(summary = "Trạng thái liên kết Google Meet của Mentor")
    public ResponseEntity<ApiResponse<GoogleMeetStatusResponse>> getStatus() {
        return ResponseEntity.ok(ApiResponse.success("Lấy trạng thái liên kết Google Meet thành công",
                authService.getStatus(getCurrentUserId())));
    }

    @GetMapping("/auth-url")
    @PreAuthorize("hasRole('ALUMNI')")
    @Operation(summary = "Sinh URL đồng ý OAuth của Google", description = "Chỉ Mentor ACTIVE; state ký HMAC hiệu lực 10 phút")
    public ResponseEntity<ApiResponse<GoogleMeetAuthUrlResponse>> getAuthUrl() {
        return ResponseEntity.ok(ApiResponse.success("Tạo đường dẫn liên kết Google thành công",
                authService.buildAuthUrl(getCurrentUserId())));
    }

    /** Công khai (trình duyệt được Google redirect về, không có JWT); an toàn nhờ state ký HMAC. */
    @GetMapping("/callback")
    @Operation(summary = "Callback OAuth của Google", description = "Redirect 302 về frontend kèm kết quả liên kết")
    public ResponseEntity<Void> callback(@RequestParam(required = false) String code,
                                         @RequestParam(required = false) String state,
                                         @RequestParam(required = false) String error) {
        String redirectUrl = authService.handleCallback(code, state, error);
        return ResponseEntity.status(302).header(HttpHeaders.LOCATION, URI.create(redirectUrl).toString()).build();
    }

    @DeleteMapping("/disconnect")
    @PreAuthorize("hasRole('ALUMNI')")
    @Operation(summary = "Ngắt liên kết Google Meet")
    public ResponseEntity<ApiResponse<Void>> disconnect() {
        authService.disconnect(getCurrentUserId());
        return ResponseEntity.ok(ApiResponse.success("Đã ngắt liên kết Google Meet", null));
    }

    private Long getCurrentUserId() {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thông tin người dùng đang đăng nhập."))
                .getId();
    }
}

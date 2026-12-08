package com.alumnect.alumnect_backend.service.mail;

/**
 * Interface định nghĩa dịch vụ gửi email trong hệ thống.
 */
public interface MailService {

    /**
     * Gửi email chứa mã OTP và link kích hoạt tài khoản cho người dùng.
     *
     * @param toEmail Địa chỉ email nhận
     * @param token Chuỗi mã OTP 6 số
     * @param fullName Họ tên đầy đủ của người nhận
     */
    void sendVerificationEmail(String toEmail, String token, String fullName);

    /**
     * Gửi email chứa mã OTP xác nhận yêu cầu đặt lại mật khẩu cho người dùng.
     *
     * @param toEmail Địa chỉ email nhận
     * @param token Chuỗi mã OTP 6 số dùng để đặt lại mật khẩu
     * @param fullName Họ tên đầy đủ của người nhận
     */
    void sendPasswordResetEmail(String toEmail, String token, String fullName);

    /**
     * Gửi email thông báo buổi học trực tuyến Google Meet mới của Mentoring Task.
     *
     * @param toEmail Địa chỉ email người nhận (học viên)
     * @param studentName Tên người nhận
     * @param mentorName Tên Mentor
     * @param taskTitle Tiêu đề Task
     * @param meetingUri Đường dẫn vào phòng Google Meet
     * @param scheduledStartTime Giờ bắt đầu dự kiến
     * @param durationMinutes Thời lượng dự kiến (phút)
     */
    void sendMentoringMeetSessionEmail(String toEmail, String studentName, String mentorName, String taskTitle,
                                       String meetingUri, java.time.Instant scheduledStartTime, Integer durationMinutes);
}

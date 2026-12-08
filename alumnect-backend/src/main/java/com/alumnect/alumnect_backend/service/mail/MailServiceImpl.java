package com.alumnect.alumnect_backend.service.mail;

import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

/**
 * Lớp dịch vụ thực thi việc gửi email thực tế qua giao thức SMTP (Gmail) hoặc
 * in ra console làm giả lập nếu cấu hình lỗi.
 * Triển khai interface {@link MailService}.
 */
@Service
@Slf4j
public class MailServiceImpl implements MailService {

    @Autowired(required = false)
    private JavaMailSender mailSender;

    @Value("${spring.mail.username:}")
    private String fromEmail;

    @Value("${app.mail.from-name:AlumNect}")
    private String fromName;

    /**
     * Thực hiện tạo khuôn mẫu HTML và gửi email chứa mã OTP xác thực tài khoản.
     * Nếu không có kết nối SMTP hoặc lỗi xảy ra, thông tin sẽ được in ra console để
     * phát triển cục bộ dễ dàng.
     */
    @Override
    @Async
    public void sendVerificationEmail(String toEmail, String token, String fullName) {
        String subject = "Xác nhận tài khoản AlumNect của bạn";
        String htmlContent = "<div style=\"font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f3f4f6; padding: 40px 10px; margin: 0; min-height: 100%;\">"
                + "  <div style=\"max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);\">"
                + "    <!-- Top Banner with FPT/AlumNect color gradient -->"
                + "    <div style=\"background: linear-gradient(135deg, #1e3a8a 0%, #f97316 100%); padding: 30px; text-align: center;\">"
                + "      <h1 style=\"color: #ffffff; margin: 0; font-size: 28px; font-weight: 700; letter-spacing: 1px;\">AlumNect</h1>"
                + "      <p style=\"color: #e0f2fe; margin: 5px 0 0 0; font-size: 14px;\">Mạng lưới kết nối cựu sinh viên FPT</p>"
                + "    </div>"
                + "    "
                + "    <!-- Body Content -->"
                + "    <div style=\"padding: 40px 30px; color: #334155; line-height: 1.6;\">"
                + "      <h3 style=\"color: #1e3a8a; margin-top: 0; font-size: 20px;\">Xin chào " + fullName + ",</h3>"
                + "      <p style=\"font-size: 16px;\">Cảm ơn bạn đã đăng ký tham gia mạng lưới AlumNect.</p>"
                + "      <p style=\"font-size: 16px;\">Dưới đây là mã xác thực tài khoản (OTP) của bạn. Vui lòng nhập mã này vào trang xác thực để hoàn tất quá trình đăng ký:</p>"
                + "      "
                + "      <!-- OTP Display Box -->"
                + "      <div style=\"text-align: center; margin: 35px 0;\">"
                + "        <div style=\"display: inline-block; background-color: #f8fafc; border: 2px dashed #cbd5e1; border-radius: 10px; padding: 15px 35px; font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #f97316; font-family: 'Courier New', Courier, monospace;\">"
                + token
                + "        </div>"
                + "      </div>"
                + "      "
                + "      <p style=\"font-size: 14px; color: #64748b; margin-top: 30px; border-left: 3px solid #f97316; padding-left: 10px;\">"
                + "        <strong>Lưu ý:</strong> Mã xác thực này có hiệu lực trong vòng <strong>5 phút</strong> và chỉ được sử dụng một lần duy nhất. Vì lý do an toàn, vui lòng không chia sẻ mã này cho bất kỳ ai khác."
                + "      </p>"
                + "    </div>"
                + "    "
                + "    <!-- Footer -->"
                + "    <div style=\"background-color: #f8fafc; padding: 25px 30px; text-align: center; font-size: 13px; color: #94a3b8; border-top: 1px solid #e2e8f0;\">"
                + "      <p style=\"margin: 0;\">Trân trọng,</p>"
                + "      <p style=\"margin: 5px 0 15px 0; font-weight: bold; color: #475569;\">Đội ngũ vận hành AlumNect</p>"
                + "      <hr style=\"border: none; border-top: 1px solid #e2e8f0; margin: 15px 0;\" />"
                + "      <p style=\"margin: 0; font-size: 11px;\">Đây là email tự động từ hệ thống AlumNect. Vui lòng không trả lời email này.</p>"
                + "    </div>"
                + "  </div>"
                + "</div>";

        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");

            if (fromEmail != null && !fromEmail.isBlank()) {
                helper.setFrom(fromEmail, (fromName != null && !fromName.isBlank()) ? fromName : "AlumNect");
            }
            helper.setTo(toEmail);
            helper.setSubject(subject);
            helper.setText(htmlContent, true);

            mailSender.send(message);
            log.info("Gửi email xác thực thành công tới: {}", toEmail);
        } catch (Exception e) {
            log.error("Gửi email xác thực qua SMTP thất bại: {}. HIỂN THỊ TRÊN CONSOLE.", e.getMessage());
            System.out.println("====================================================================");
            System.out.println("ALUMNECT - DỊCH VỤ EMAIL GIẢ LẬP");
            System.out.println("Tới: " + toEmail);
            System.out.println("Tiêu đề: " + subject);
            System.out.println("Mã OTP Xác thực: " + token);
            System.out.println("====================================================================");
        }
    }

    /**
     * Thực hiện tạo khuôn mẫu HTML và gửi email chứa mã OTP khôi phục mật khẩu.
     * Nếu không có kết nối SMTP hoặc lỗi xảy ra, thông tin sẽ được in ra console để
     * phát triển cục bộ dễ dàng.
     */
    @Override
    @Async
    public void sendPasswordResetEmail(String toEmail, String token, String fullName) {
        String subject = "Đặt lại mật khẩu tài khoản AlumNect";
        String htmlContent = "<div style=\"font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f3f4f6; padding: 40px 10px; margin: 0; min-height: 100%;\">"
                + "  <div style=\"max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);\">"
                + "    <!-- Top Banner with FPT/AlumNect color gradient -->"
                + "    <div style=\"background: linear-gradient(135deg, #1e3a8a 0%, #f97316 100%); padding: 30px; text-align: center;\">"
                + "      <h1 style=\"color: #ffffff; margin: 0; font-size: 28px; font-weight: 700; letter-spacing: 1px;\">AlumNect</h1>"
                + "      <p style=\"color: #e0f2fe; margin: 5px 0 0 0; font-size: 14px;\">Mạng lưới kết nối cựu sinh viên FPT</p>"
                + "    </div>"
                + "    "
                + "    <!-- Body Content -->"
                + "    <div style=\"padding: 40px 30px; color: #334155; line-height: 1.6;\">"
                + "      <h3 style=\"color: #1e3a8a; margin-top: 0; font-size: 20px;\">Xin chào " + fullName + ",</h3>"
                + "      <p style=\"font-size: 16px;\">Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản AlumNect của bạn.</p>"
                + "      <p style=\"font-size: 16px;\">Dưới đây là mã OTP khôi phục mật khẩu. Vui lòng nhập mã này vào trang khôi phục để thiết lập mật khẩu mới:</p>"
                + "      "
                + "      <!-- OTP Display Box -->"
                + "      <div style=\"text-align: center; margin: 35px 0;\">"
                + "        <div style=\"display: inline-block; background-color: #f8fafc; border: 2px dashed #cbd5e1; border-radius: 10px; padding: 15px 35px; font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #f97316; font-family: 'Courier New', Courier, monospace;\">"
                + token
                + "        </div>"
                + "      </div>"
                + "      "
                + "      <p style=\"font-size: 14px; color: #64748b; margin-top: 30px; border-left: 3px solid #f97316; padding-left: 10px;\">"
                + "        <strong>Lưu ý:</strong> Mã xác thực này có hiệu lực trong vòng <strong>5 phút</strong> và chỉ được sử dụng một lần duy nhất. Nếu bạn không gửi yêu cầu này, vui lòng bỏ qua email và bảo mật tài khoản của mình."
                + "      </p>"
                + "    </div>"
                + "    "
                + "    <!-- Footer -->"
                + "    <div style=\"background-color: #f8fafc; padding: 25px 30px; text-align: center; font-size: 13px; color: #94a3b8; border-top: 1px solid #e2e8f0;\">"
                + "      <p style=\"margin: 0;\">Trân trọng,</p>"
                + "      <p style=\"margin: 5px 0 15px 0; font-weight: bold; color: #475569;\">Đội ngũ vận hành AlumNect</p>"
                + "      <hr style=\"border: none; border-top: 1px solid #e2e8f0; margin: 15px 0;\" />"
                + "      <p style=\"margin: 0; font-size: 11px;\">Đây là email tự động từ hệ thống AlumNect. Vui lòng không trả lời email này.</p>"
                + "    </div>"
                + "  </div>"
                + "</div>";

        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");

            if (fromEmail != null && !fromEmail.isBlank()) {
                helper.setFrom(fromEmail, (fromName != null && !fromName.isBlank()) ? fromName : "AlumNect");
            }
            helper.setTo(toEmail);
            helper.setSubject(subject);
            helper.setText(htmlContent, true);

            mailSender.send(message);
            log.info("Gửi email đặt lại mật khẩu thành công tới: {}", toEmail);
        } catch (Exception e) {
            log.error("Gửi email đặt lại mật khẩu qua SMTP thất bại: {}. HIỂN THỊ TRÊN CONSOLE.", e.getMessage());
            System.out.println("====================================================================");
            System.out.println("ALUMNECT - DỊCH VỤ EMAIL GIẢ LẬP ĐẶT LẠI MẬT KHẨU");
            System.out.println("Tới: " + toEmail);
            System.out.println("Tiêu đề: " + subject);
            System.out.println("Mã OTP Đặt lại mật khẩu: " + token);
            System.out.println("====================================================================");
        }
    }

    /**
     * Gửi email thông báo buổi học Google Meet mới. Lỗi gửi chỉ được ghi log (không ảnh hưởng nghiệp vụ chính).
     */
    @Override
    @Async
    public void sendMentoringMeetSessionEmail(String toEmail, String studentName, String mentorName, String taskTitle,
                                              String meetingUri, java.time.Instant scheduledStartTime, Integer durationMinutes) {
        String subject = "Buổi học trực tuyến Google Meet mới - " + taskTitle;
        String when = java.time.format.DateTimeFormatter.ofPattern("HH:mm 'ngày' dd/MM/yyyy")
                .withZone(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).format(scheduledStartTime);
        String htmlContent = "<div style=\"font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f3f4f6; padding: 40px 10px; margin: 0;\">"
                + "  <div style=\"max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);\">"
                + "    <div style=\"background: linear-gradient(135deg, #1e3a8a 0%, #f97316 100%); padding: 30px; text-align: center;\">"
                + "      <h1 style=\"color: #ffffff; margin: 0; font-size: 28px; font-weight: 700; letter-spacing: 1px;\">AlumNect</h1>"
                + "      <p style=\"color: #e0f2fe; margin: 5px 0 0 0; font-size: 14px;\">Mạng lưới kết nối cựu sinh viên FPT</p>"
                + "    </div>"
                + "    <div style=\"padding: 40px 30px; color: #334155; line-height: 1.6;\">"
                + "      <h3 style=\"color: #1e3a8a; margin-top: 0; font-size: 20px;\">Xin chào " + escapeHtml(studentName) + ",</h3>"
                + "      <p style=\"font-size: 16px;\">Mentor <strong>" + escapeHtml(mentorName) + "</strong> vừa tạo một buổi học trực tuyến cho Task <strong>" + escapeHtml(taskTitle) + "</strong>.</p>"
                + "      <p style=\"font-size: 16px;\">Thời gian: <strong>" + when + "</strong> (" + (durationMinutes != null ? durationMinutes : 60) + " phút)</p>"
                + "      <div style=\"text-align: center; margin: 35px 0;\">"
                + "        <a href=\"" + escapeHtml(meetingUri) + "\" style=\"display: inline-block; background-color: #f97316; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-size: 16px; font-weight: 700;\">Tham gia Google Meet</a>"
                + "      </div>"
                + "      <p style=\"font-size: 14px; color: #64748b; border-left: 3px solid #f97316; padding-left: 10px;\">"
                + "        <strong>Lưu ý:</strong> Hãy vào phòng đúng giờ bằng tên thật của bạn để hệ thống ghi nhận điểm danh chính xác."
                + "      </p>"
                + "    </div>"
                + "    <div style=\"background-color: #f8fafc; padding: 25px 30px; text-align: center; font-size: 13px; color: #94a3b8; border-top: 1px solid #e2e8f0;\">"
                + "      <p style=\"margin: 0;\">Trân trọng,</p>"
                + "      <p style=\"margin: 5px 0 15px 0; font-weight: bold; color: #475569;\">Đội ngũ vận hành AlumNect</p>"
                + "      <p style=\"margin: 0; font-size: 11px;\">Đây là email tự động từ hệ thống AlumNect. Vui lòng không trả lời email này.</p>"
                + "    </div>"
                + "  </div>"
                + "</div>";
        try {
            if (mailSender == null) {
                log.warn("Chưa cấu hình SMTP, bỏ qua email buổi học Meet tới: {}", toEmail);
                return;
            }
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            if (fromEmail != null && !fromEmail.isBlank()) {
                helper.setFrom(fromEmail, (fromName != null && !fromName.isBlank()) ? fromName : "AlumNect");
            }
            helper.setTo(toEmail);
            helper.setSubject(subject);
            helper.setText(htmlContent, true);
            mailSender.send(message);
            log.info("Gửi email buổi học Google Meet thành công tới: {}", toEmail);
        } catch (Exception e) {
            log.error("Gửi email buổi học Google Meet thất bại tới {}: {}", toEmail, e.getMessage());
        }
    }

    /** Thoát ký tự HTML cơ bản cho dữ liệu người dùng nhập. */
    private static String escapeHtml(String text) {
        if (text == null) {
            return "";
        }
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}

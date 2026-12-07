# Package: `com.alumnect.alumnect_backend.integration.google`

## Tổng quan
Adapter tích hợp Google gồm hai phần:

1. Xác thực người dùng bằng Google OAuth 2.0 (đăng nhập, dùng `app.google.client-id`).
2. **Google Meet REST API v2** cho Mentoring: Mentor liên kết tài khoản Google (OAuth 2.0, offline access), hệ thống
   tạo phòng Meet cho Task, gửi thông báo và đối soát điểm danh tự động.

| Lớp | Vai trò |
|---|---|
| `GoogleMeetProperties` | Cấu hình `app.google.*`, `isConfigured()` |
| `GoogleMeetGateway` / `GoogleMeetGatewayImpl` | Gọi OAuth + Meet API bằng `RestClient` (timeout 5s/15s), không log token |
| `GoogleMeetModels` | DTO nội bộ (token, space, conferenceRecord, participant, interval) |
| `GoogleMeetException` | Lỗi Google đã dịch sang tiếng Việt, có `Kind` (INVALID_GRANT, FORBIDDEN, RATE_LIMITED...) |
| `GoogleMeetTokenCipher` | Mã hóa refresh token AES-256-GCM, lưu dạng `base64(iv):base64(cipher+tag)` |
| `GoogleMeetStateSigner` | Ký/kiểm `state` OAuth bằng HMAC-SHA256, hạn 10 phút |

Khi chưa cấu hình `GOOGLE_CLIENT_SECRET` hoặc `GOOGLE_MEET_TOKEN_ENCRYPTION_KEY`, ứng dụng vẫn khởi động bình thường;
`GET /mentoring/google-meet/status` trả `configured=false` và các API Meet khác trả lỗi
"Tính năng Google Meet chưa được cấu hình".

## Cấu hình Google Cloud Console
1. Tạo (hoặc dùng) project, vào **APIs & Services > Library** và bật **Google Meet REST API**.
2. **OAuth consent screen**: loại External, để chế độ **Testing**, thêm email các Mentor thử nghiệm vào **Test users**.
   Thêm các scope nhạy cảm:
   - `https://www.googleapis.com/auth/meetings.space.created` (tạo và quản lý phòng do ứng dụng tạo)
   - `https://www.googleapis.com/auth/meetings.space.readonly` (đọc thông tin cuộc họp và người tham gia)
   - `openid`, `email`
3. **Credentials > Create credentials > OAuth client ID**, loại **Web application**. Thêm **Authorized redirect URI**
   khớp chính xác `GOOGLE_MEET_REDIRECT_URI`, ví dụ `http://localhost:8080/api/v1/mentoring/google-meet/callback`.
   Copy Client ID vào `GOOGLE_CLIENT_ID` và Client secret vào `GOOGLE_CLIENT_SECRET`.
4. Lưu ý: ở chế độ Testing, **refresh token hết hạn sau 7 ngày** (Mentor phải liên kết lại; hệ thống tự phát hiện
   `invalid_grant`, xóa liên kết hỏng và báo "Phiên liên kết Google đã hết hạn, vui lòng liên kết lại").
   Chuyển sang In production (cần Google xác minh vì dùng scope nhạy cảm) để token không bị giới hạn 7 ngày.

## Biến môi trường

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `GOOGLE_CLIENT_ID` | OAuth client (dùng chung với đăng nhập Google) | (đã có) |
| `GOOGLE_CLIENT_SECRET` | Client secret của OAuth client Web | trống = tắt Meet |
| `GOOGLE_MEET_REDIRECT_URI` | Redirect URI backend nhận callback | `http://localhost:8080/api/v1/mentoring/google-meet/callback` |
| `GOOGLE_MEET_TOKEN_ENCRYPTION_KEY` | Khóa AES-256 (base64 của 32 byte) | trống = tắt Meet |
| `GOOGLE_MEET_STATE_SECRET` | Khóa HMAC ký state; trống thì dùng chung khóa mã hóa ở trên | trống |
| `GOOGLE_MEET_FRONTEND_REDIRECT_URL` | Trang FE nhận kết quả (`?googleMeet=connected` hoặc `?googleMeet=error&reason=...`) | `http://localhost:5173/app/mentoring/status` |
| `GOOGLE_MEET_ATTENDANCE_THRESHOLD_PERCENT` | Ngưỡng % tham gia để đạt | `80` |
| `GOOGLE_MEET_AUTO_CHECK_DELAY_MINUTES` | Phút chờ sau giờ kết thúc dự kiến trước khi tự đối soát | `15` |
| `GOOGLE_MEET_SCHEDULER_ENABLED` | Bật/tắt scheduler đối soát tự động | `true` |

Sinh khóa mã hóa:

```bash
openssl rand -base64 32
```

Mất hoặc đổi khóa mã hóa sẽ làm mọi refresh token đã lưu không giải mã được (Mentor phải liên kết lại).

## Luồng

```
Mentor (FE)            Backend                         Google
   | GET /auth-url        |                               |
   |--------------------->| ký state (HMAC, 10 phút)      |
   |<-- {url} ------------|                               |
   | mở url ------------------------------------------->  | cấp quyền
   |<------------- 302 /callback?code&state -------------|
   |   GET /callback ---->| verify state, đổi code ------>| /token
   |                      |<-- refresh_token + id_token --|
   |                      | mã hóa AES-GCM, lưu MentorProfile
   |<-- 302 FE?googleMeet=connected                       |
   | POST /tasks/{id}/meet-sessions                       |
   |--------------------->| refresh -> access ----------->| /token
   |                      | POST /v2/spaces (OPEN) ------>| meet.googleapis.com
   |                      | lưu session, email + thông báo + tin hệ thống
   | (buổi học diễn ra)   |                               |
   | scheduler 10 phút / POST /check-attendance           |
   |                      | conferenceRecords -> participants -> participantSessions
   |                      | gộp khoảng thời gian, khớp học viên, VERIFIED_PASS / LOW_ATTENDANCE_WARNING / NO_SHOW
```

## Giới hạn của Google Meet API ảnh hưởng đối soát điểm danh
- Chỉ **chủ phòng** (Mentor, tài khoản đã tạo space) đọc được `conferenceRecords/participants/participantSessions`
  qua scope `meetings.space.readonly`; Admin và học viên không tự gọi được nên mọi đối soát dùng token của Mentor.
  Nếu Mentor ngắt liên kết thì không thể đối soát.
- Dữ liệu có **độ trễ** sau khi họp kết thúc; vì vậy scheduler chỉ chạy sau `auto-check-delay-minutes`.
  Chưa có dữ liệu thì giữ `PENDING_CHECK`; chỉ coi là `NO_SHOW` khi đã quá giờ kết thúc + độ trễ mà Google vẫn không có cuộc họp.
- API **không trả email**. Tài khoản Google đăng nhập chỉ có `displayName` và `users/{id}`; người vào ẩn danh hoặc gọi
  điện chỉ có tên tự nhập. Hệ thống khớp học viên theo tên hiển thị (không dấu, không phân biệt hoa thường/thứ tự từ);
  nếu không khớp mà chỉ còn một người ngoài Mentor thì dùng `ANONYMOUS_FALLBACK` (độ tin cậy thấp, có ghi chú);
  nếu còn nhiều người không xác định thì **không đoán** và đánh dấu `LOW_ATTENDANCE_WARNING` để xem xét thủ công.
- **Gmail cá nhân và Google Workspace**: với Gmail cá nhân, một số dữ liệu chi tiết (danh sách người tham gia, bản ghi)
  có thể bị hạn chế hoặc trả 403 so với tài khoản Workspace. Khi gặp lỗi này hệ thống báo lỗi rõ ràng và giữ nguyên
  trạng thái chờ thay vì kết luận vắng mặt. Nên khuyến nghị Mentor dùng tài khoản Workspace khi cần đối soát chính xác.
- Space được tạo với `accessType: OPEN` để học viên vào không cần xin phép.
- Giới hạn hạn mức (429) và lỗi 5xx của Google được dịch sang thông báo tiếng Việt, không làm hỏng giao dịch khác.

## Endpoint
Prefix `/api/v1`: `GET /mentoring/google-meet/status|auth-url|callback`, `DELETE /mentoring/google-meet/disconnect`,
`POST|GET /mentoring/tasks/{taskId}/meet-sessions`, `POST /mentoring/meet-sessions/{id}/cancel`,
`POST /mentoring/meet-sessions/{id}/check-attendance`. Riêng `/callback` là công khai (đã thêm vào `Endpoints.PUBLIC_GET`)
và được bảo vệ bằng `state` ký HMAC.

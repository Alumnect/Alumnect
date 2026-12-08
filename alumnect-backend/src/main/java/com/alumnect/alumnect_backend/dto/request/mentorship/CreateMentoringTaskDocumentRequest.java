package com.alumnect.alumnect_backend.dto.request.mentorship;

import com.alumnect.alumnect_backend.common.enums.MentoringTaskDocumentType;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.*;

/**
 * DTO yêu cầu thêm tài liệu/liên kết vào kho tài liệu của Mentoring Task.
 * Không có ràng buộc dung lượng tệp.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CreateMentoringTaskDocumentRequest {

    /** Loại tài liệu: FILE hoặc LINK */
    @NotNull(message = "Loại tài liệu không được để trống.")
    private MentoringTaskDocumentType docType;

    /** Tiêu đề tài liệu */
    @NotBlank(message = "Tiêu đề tài liệu không được để trống.")
    @Size(max = 255, message = "Tiêu đề tài liệu không vượt quá 255 ký tự.")
    private String title;

    /** Đường dẫn tệp (R2) hoặc URL liên kết */
    @NotBlank(message = "Đường dẫn tài liệu không được để trống.")
    @Size(max = 1000, message = "Đường dẫn tài liệu không vượt quá 1000 ký tự.")
    private String fileUrl;

    @Size(max = 255, message = "Tên tệp không vượt quá 255 ký tự.")
    private String fileName;

    private Long fileSize;

    @Size(max = 100, message = "Định dạng tệp không vượt quá 100 ký tự.")
    private String fileType;

    /** Nếu là LINK thì URL phải bắt đầu bằng http:// hoặc https:// */
    @JsonIgnore
    @AssertTrue(message = "Liên kết phải bắt đầu bằng http:// hoặc https://.")
    public boolean isLinkUrlValid() {
        if (docType != MentoringTaskDocumentType.LINK || fileUrl == null) {
            return true;
        }
        String url = fileUrl.trim().toLowerCase();
        return url.startsWith("http://") || url.startsWith("https://");
    }
}

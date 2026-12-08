package com.alumnect.alumnect_backend.unit;

import com.alumnect.alumnect_backend.exception.BadRequestException;
import org.junit.jupiter.api.BeforeEach;
import com.alumnect.alumnect_backend.exception.ConflictException;
import com.alumnect.alumnect_backend.dto.request.mentorship.CreateMentoringTaskDocumentRequest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.extension.ExtendWith;
import com.alumnect.alumnect_backend.exception.ForbiddenException;
import org.mockito.InjectMocks;
import java.util.List;
import com.alumnect.alumnect_backend.service.mentorship.MentoringGroupService;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringRequest;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringRequestAttachment;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringRequestAttachmentRepository;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringTask;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringTaskDocument;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringTaskDocumentRepository;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringTaskDocumentResponse;
import com.alumnect.alumnect_backend.service.mentorship.MentoringTaskDocumentServiceImpl;
import com.alumnect.alumnect_backend.common.enums.MentoringTaskDocumentType;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringTaskRepository;
import com.alumnect.alumnect_backend.common.enums.MentoringTaskStatus;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import com.alumnect.alumnect_backend.service.notification.NotificationService;
import java.util.Optional;
import com.alumnect.alumnect_backend.exception.ResourceNotFoundException;
import org.mockito.quality.Strictness;
import org.junit.jupiter.api.Test;
import com.alumnect.alumnect_backend.entity.user.User;
import com.alumnect.alumnect_backend.entity.user.UserProfile;
import com.alumnect.alumnect_backend.dao.user.UserRepository;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * FE-72 Mentoring Workspace - task documents.
 * Report sheet : FE-72 (Report5_Unit_Test.xlsx)
 * Functions    : MentoringTaskDocumentServiceImpl.getDocuments(), addDocument(), getRequestAttachments()
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
@DisplayName("FE-72 Task documents")
class FE72_TaskDocumentTest {

    @Mock MentoringTaskRepository taskRepository;
    @Mock MentoringTaskDocumentRepository documentRepository;
    @Mock MentoringRequestAttachmentRepository requestAttachmentRepository;
    @Mock MentoringGroupService mentoringGroupService;
    @Mock UserRepository userRepository;
    @Mock NotificationService notificationService;
    @InjectMocks MentoringTaskDocumentServiceImpl service;

    private User student;
    private User mentor;
    private MentoringTask task;

    @BeforeEach
    void setUp() {
        student = User.builder().id(1L).email("s@fpt.edu.vn").build();
        mentor = User.builder().id(2L).email("m@fpt.edu.vn")
                .profile(UserProfile.builder().fullName("Trần Mentor").build()).build();
        task = MentoringTask.builder().id(100L).student(student).mentor(mentor)
                .request(MentoringRequest.builder().id(200L).build()).status(MentoringTaskStatus.IN_PROGRESS).build();
        when(taskRepository.findById(100L)).thenReturn(Optional.of(task));
        when(userRepository.findById(2L)).thenReturn(Optional.of(mentor));
        when(documentRepository.save(any(MentoringTaskDocument.class))).thenAnswer(i -> {
            MentoringTaskDocument d = i.getArgument(0);
            d.setId(9L);
            return d;
        });
    }

    private CreateMentoringTaskDocumentRequest doc(MentoringTaskDocumentType type, String url) {
        return CreateMentoringTaskDocumentRequest.builder().docType(type).title("  Tài liệu 1  ").fileUrl(url).build();
    }

    @Test
    @DisplayName("UTCID01 - addDocument: mentor uploads a file -> saved and student notified")
    // XL|N|Task IN_PROGRESS && Caller is the mentor|addDocument(FILE, title with spaces, url)|R:Document saved with trimmed title, the student is notified
    void utcid01() {
        MentoringTaskDocumentResponse res = service.addDocument(2L, 100L, doc(MentoringTaskDocumentType.FILE, "https://cdn/a.pdf"));

        assertThat(res.getTitle()).isEqualTo("Tài liệu 1");
        assertThat(res.getUploaderName()).isEqualTo("Trần Mentor");
        verify(notificationService).sendMentoringTaskEventNotification(eq(mentor), eq(student), eq(task), eq("DOCUMENT"),
                eq("9"), anyString(), anyString());
    }

    @Test
    @DisplayName("UTCID02 - addDocument: notification fails -> document still saved")
    // XL|A|Notification service throws an error|addDocument(FILE)|R:Document is still saved and returned
    void utcid02() {
        doThrow(new RuntimeException("ws down")).when(notificationService)
                .sendMentoringTaskEventNotification(any(), any(), any(), any(), any(), any(), any());

        assertThat(service.addDocument(2L, 100L, doc(MentoringTaskDocumentType.FILE, "https://cdn/a.pdf")).getId()).isEqualTo(9L);
    }

    @Test
    @DisplayName("UTCID03 - addDocument: LINK with upper-case http scheme accepted")
    // XL|B|Document type is LINK|addDocument(LINK, 'HTTP://example.com')|R:Link accepted (scheme check ignores letter case)
    void utcid03() {
        assertThat(service.addDocument(2L, 100L, doc(MentoringTaskDocumentType.LINK, "HTTP://example.com")).getId()).isEqualTo(9L);
    }

    @Test
    @DisplayName("UTCID04 - addDocument: LINK without http -> BadRequestException")
    // XL|A|Document type is LINK|addDocument(LINK, 'javascript:alert(1)')|E:BadRequestException: Liên kết phải bắt đầu bằng http:// hoặc https://.
    void utcid04() {
        assertThatThrownBy(() -> service.addDocument(2L, 100L, doc(MentoringTaskDocumentType.LINK, "javascript:alert(1)")))
                .isInstanceOf(BadRequestException.class).hasMessage("Liên kết phải bắt đầu bằng http:// hoặc https://.");
        verify(documentRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID05 - addDocument: finished or disputed task -> ConflictException")
    // XL|A|Task is COMPLETED / CANCELLED / DISPUTED / RESOLVED|addDocument(FILE)|E:ConflictException: no new document can be added
    void utcid05() {
        for (MentoringTaskStatus status : List.of(MentoringTaskStatus.COMPLETED, MentoringTaskStatus.CANCELLED,
                MentoringTaskStatus.DISPUTED, MentoringTaskStatus.RESOLVED)) {
            task.setStatus(status);
            assertThatThrownBy(() -> service.addDocument(2L, 100L, doc(MentoringTaskDocumentType.FILE, "https://cdn/a.pdf")))
                    .isInstanceOf(ConflictException.class);
        }
        verify(documentRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID06 - getDocuments: outsider -> ForbiddenException")
    // XL|A|Caller is not the student, mentor or an active group member|getDocuments(99, 100)|E:ForbiddenException
    void utcid06() {
        assertThatThrownBy(() -> service.getDocuments(99L, 100L)).isInstanceOf(ForbiddenException.class);
    }

    @Test
    @DisplayName("UTCID07 - getDocuments: active group member can read")
    // XL|N|Caller is an active member of the mentoring group|getDocuments(3, 100)|R:List of documents with uploader information
    void utcid07() {
        when(mentoringGroupService.isActiveMember(task.getRequest(), 3L)).thenReturn(true);
        when(documentRepository.findByTaskIdOrderByCreatedAtDescIdDesc(100L)).thenReturn(List.of(
                MentoringTaskDocument.builder().id(1L).task(task).uploadedBy(student).title("A").build()));

        assertThat(service.getDocuments(3L, 100L)).singleElement()
                .satisfies(d -> assertThat(d.getUploaderName()).isEqualTo("s@fpt.edu.vn"));
    }

    @Test
    @DisplayName("UTCID08 - getDocuments: unknown task -> ResourceNotFoundException")
    // XL|A|Task id 404 does not exist|getDocuments(1, 404)|E:ResourceNotFoundException
    void utcid08() {
        assertThatThrownBy(() -> service.getDocuments(1L, 404L)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    @DisplayName("UTCID09 - getRequestAttachments: returns the files of the original request")
    // XL|N|The mentoring request has 1 attachment|getRequestAttachments(1, 100)|R:List with the attachment of the request
    void utcid09() {
        when(requestAttachmentRepository.findByRequestId(200L)).thenReturn(List.of(
                MentoringRequestAttachment.builder().id(4L).fileName("cv.pdf").fileUrl("https://cdn/cv.pdf").build()));

        assertThat(service.getRequestAttachments(1L, 100L)).singleElement()
                .satisfies(a -> assertThat(a.getFileName()).isEqualTo("cv.pdf"));
    }

    @Test
    @DisplayName("UTCID10 - getRequestAttachments: task without a request -> empty list")
    // XL|B|Task has no mentoring request|getRequestAttachments(1, 100)|R:Empty list
    void utcid10() {
        task.setRequest(null);

        assertThat(service.getRequestAttachments(1L, 100L)).isEmpty();
    }
}

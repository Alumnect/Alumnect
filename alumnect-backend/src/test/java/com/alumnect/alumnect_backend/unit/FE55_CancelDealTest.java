package com.alumnect.alumnect_backend.unit;

import org.mockito.ArgumentCaptor;
import com.alumnect.alumnect_backend.exception.BadRequestException;
import org.junit.jupiter.api.BeforeEach;
import com.alumnect.alumnect_backend.entity.message.Conversation;
import com.alumnect.alumnect_backend.dao.message.ConversationParticipantRepository;
import com.alumnect.alumnect_backend.dao.message.ConversationRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.extension.ExtendWith;
import com.alumnect.alumnect_backend.exception.ForbiddenException;
import org.mockito.InjectMocks;
import com.alumnect.alumnect_backend.service.mentorship.MentoringConversationService;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringDeal;
import com.alumnect.alumnect_backend.mapper.mentorship.MentoringDealMapper;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringDealRepository;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringDealResponse;
import com.alumnect.alumnect_backend.service.mentorship.MentoringDealServiceImpl;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringDealSnapshotRepository;
import com.alumnect.alumnect_backend.common.enums.MentoringDealStatus;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringRequest;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringRequestDistributionRepository;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringRequestRepository;
import com.alumnect.alumnect_backend.service.mentorship.MentoringRules;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringTaskRepository;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import java.util.Optional;
import org.mockito.quality.Strictness;
import org.junit.jupiter.api.Test;
import com.alumnect.alumnect_backend.entity.user.User;
import com.alumnect.alumnect_backend.dao.user.UserRepository;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * FE-55 Mentoring Deal - cancel a deal.
 * Report sheet : FE-55 (Report5_Unit_Test.xlsx)
 * Functions    : MentoringDealServiceImpl.cancelDeal()
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
@DisplayName("FE-55 Mentoring Deal - cancel")
class FE55_CancelDealTest {

    @Mock MentoringDealRepository dealRepository;
    @Mock MentoringDealSnapshotRepository snapshotRepository;
    @Mock MentoringRequestRepository requestRepository;
    @Mock MentoringRequestDistributionRepository distributionRepository;
    @Mock MentoringTaskRepository taskRepository;
    @Mock ConversationRepository conversationRepository;
    @Mock ConversationParticipantRepository participantRepository;
    @Mock UserRepository userRepository;
    @Mock MentoringConversationService conversationService;
    @Mock MentoringDealMapper dealMapper;
    @Mock MentoringRules mentoringRules;
    @InjectMocks MentoringDealServiceImpl service;

    private MentoringDeal deal;
    private User student;
    private User mentor;

    @BeforeEach
    void setUp() {
        student = User.builder().id(1L).build();
        mentor = User.builder().id(2L).build();
        MentoringRequest request = MentoringRequest.builder().id(100L).student(student).build();
        deal = MentoringDeal.builder().id(500L).student(student).mentor(mentor).request(request)
                .conversation(Conversation.builder().id(10L).mentoringRequest(request).mentoringMentor(mentor).build())
                .version(1).status(MentoringDealStatus.MENTOR_CONFIRMED).isLocked(false).build();
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        when(userRepository.findById(2L)).thenReturn(Optional.of(mentor));
        when(userRepository.findById(999L)).thenReturn(Optional.of(User.builder().id(999L).build()));
        when(dealRepository.findRequestIdByDealId(500L)).thenReturn(Optional.of(100L));
        when(requestRepository.findByIdForUpdate(100L)).thenReturn(Optional.of(request));
        when(dealRepository.findDetailById(500L)).thenReturn(Optional.of(deal));
        when(dealMapper.toResponse(deal)).thenReturn(new MentoringDealResponse());
        when(conversationService.displayName(any())).thenReturn("Người dùng");
    }

    @Test
    @DisplayName("UTCID18 - cancelDeal by the student with a reason -> CANCELLED, system message contains reason")
    // XL|N|Deal not locked && Caller is the student|cancelDeal(1, 500, 'Đổi lịch học')|R:Deal CANCELLED, system message contains the reason
    void utcid18() {
        service.cancelDeal(1L, 500L, "Đổi lịch học");

        assertThat(deal.getStatus()).isEqualTo(MentoringDealStatus.CANCELLED);
        verify(dealRepository).save(deal);
        verify(conversationService).postSystemMessage(eq(deal.getConversation()), eq(student), contains("vì lý do: Đổi lịch học"));
    }

    @Test
    @DisplayName("UTCID19 - cancelDeal by the mentor with a blank reason -> CANCELLED")
    // XL|B|Deal not locked && Caller is the mentor|cancelDeal(2, 500, blank reason)|R:Deal CANCELLED, system message without a reason
    void utcid19() {
        service.cancelDeal(2L, 500L, "   ");

        assertThat(deal.getStatus()).isEqualTo(MentoringDealStatus.CANCELLED);
        ArgumentCaptor<String> message = ArgumentCaptor.forClass(String.class);
        verify(conversationService).postSystemMessage(any(), eq(mentor), message.capture());
        assertThat(message.getValue()).doesNotContain("vì lý do");
    }

    @Test
    @DisplayName("UTCID20 - cancelDeal by an outsider -> ForbiddenException")
    // XL|A|Caller is neither the student nor the mentor|cancelDeal(999, 500, reason)|E:ForbiddenException: Bạn không có quyền hủy bỏ thỏa thuận này.
    void utcid20() {
        assertThatThrownBy(() -> service.cancelDeal(999L, 500L, "x"))
                .isInstanceOf(ForbiddenException.class).hasMessage("Bạn không có quyền hủy bỏ thỏa thuận này.");
        verify(dealRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID21 - cancelDeal twice -> BadRequestException")
    // XL|A|Deal is already CANCELLED|cancelDeal(1, 500, reason)|E:BadRequestException: Thỏa thuận này đã bị hủy bỏ trước đó.
    void utcid21() {
        deal.setStatus(MentoringDealStatus.CANCELLED);

        assertThatThrownBy(() -> service.cancelDeal(1L, 500L, "x"))
                .isInstanceOf(BadRequestException.class).hasMessage("Thỏa thuận này đã bị hủy bỏ trước đó.");
    }
}

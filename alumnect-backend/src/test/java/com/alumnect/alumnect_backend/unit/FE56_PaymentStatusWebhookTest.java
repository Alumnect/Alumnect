package com.alumnect.alumnect_backend.unit;

import com.alumnect.alumnect_backend.exception.BadRequestException;
import org.junit.jupiter.api.BeforeEach;
import java.math.BigDecimal;
import com.alumnect.alumnect_backend.dao.message.ConversationRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import com.alumnect.alumnect_backend.service.mentorship.MentoringConversationService;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringDeal;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringDealRepository;
import com.alumnect.alumnect_backend.service.mentorship.MentoringGroupService;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringPaymentLedgerRepository;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringRequestDistributionRepository;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringRequestRepository;
import com.alumnect.alumnect_backend.service.mentorship.MentoringRules;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringTaskAmendmentRepository;
import com.alumnect.alumnect_backend.mapper.mentorship.MentoringTaskMapper;
import com.alumnect.alumnect_backend.entity.mentorship.MentoringTaskPayment;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringTaskPaymentRepository;
import com.alumnect.alumnect_backend.service.mentorship.MentoringTaskPaymentServiceImpl;
import com.alumnect.alumnect_backend.dto.response.mentorship.MentoringTaskPaymentStatusResponse;
import com.alumnect.alumnect_backend.dao.mentorship.MentoringTaskRepository;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import com.alumnect.alumnect_backend.dao.notification.NotificationRepository;
import com.alumnect.alumnect_backend.service.notification.NotificationService;
import java.util.Optional;
import com.alumnect.alumnect_backend.integration.payos.PayOSGateway;
import vn.payos.model.v2.paymentRequests.PaymentLink;
import com.alumnect.alumnect_backend.common.enums.PaymentStatus;
import com.alumnect.alumnect_backend.exception.ResourceNotFoundException;
import org.mockito.quality.Strictness;
import org.junit.jupiter.api.Test;
import com.alumnect.alumnect_backend.entity.user.User;
import vn.payos.model.webhooks.Webhook;
import vn.payos.model.webhooks.WebhookData;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * FE-56 Task payment - status check and PayOS webhook branches.
 * Report sheet : FE-56 (Report5_Unit_Test.xlsx)
 * Functions    : MentoringTaskPaymentServiceImpl.checkTaskPaymentStatus(), handlePayOSWebhook(), handleVerifiedWebhook()
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
@DisplayName("FE-56 Task payment - status and webhook")
class FE56_PaymentStatusWebhookTest {

    @Mock MentoringDealRepository dealRepository;
    @Mock NotificationRepository notificationRepository;
    @Mock MentoringTaskRepository taskRepository;
    @Mock MentoringTaskPaymentRepository paymentRepository;
    @Mock MentoringRequestRepository requestRepository;
    @Mock ConversationRepository conversationRepository;
    @Mock MentoringConversationService conversationService;
    @Mock MentoringPaymentLedgerRepository ledgerRepository;
    @Mock MentoringRequestDistributionRepository distributionRepository;
    @Mock PayOSGateway payOSGateway;
    @Mock MentoringTaskMapper taskMapper;
    @Mock NotificationService notificationService;
    @Mock MentoringGroupService mentoringGroupService;
    @Mock MentoringTaskAmendmentRepository amendmentRepository;
    @Mock MentoringRules mentoringRules;
    @InjectMocks MentoringTaskPaymentServiceImpl service;

    private static final Long ORDER = 987L;
    private MentoringTaskPayment payment;

    @BeforeEach
    void setUp() {
        MentoringDeal deal = MentoringDeal.builder().id(100L).student(User.builder().id(1L).build())
                .mentor(User.builder().id(2L).build()).build();
        payment = MentoringTaskPayment.builder().id(10L).deal(deal).orderCode(ORDER)
                .amount(BigDecimal.valueOf(500000)).paymentStatus(PaymentStatus.PENDING).build();
        when(paymentRepository.findForUpdateByOrderCode(ORDER)).thenReturn(Optional.of(payment));
        when(taskMapper.toStatusResponse(payment)).thenReturn(new MentoringTaskPaymentStatusResponse());
    }

    private void payOs(String status) {
        PaymentLink link = mock(PaymentLink.class, RETURNS_DEEP_STUBS);
        when(link.getStatus().toString()).thenReturn(status);
        when(payOSGateway.getPaymentLinkInformation(ORDER)).thenReturn(link);
    }

    private WebhookData data(long amount, String code) {
        WebhookData data = mock(WebhookData.class);
        when(data.getOrderCode()).thenReturn(ORDER);
        when(data.getAmount()).thenReturn(amount);
        when(data.getCode()).thenReturn(code);
        return data;
    }

    @Test
    @DisplayName("UTCID21 - checkTaskPaymentStatus: unknown order -> ResourceNotFoundException")
    // XL|A|Order code does not exist|checkTaskPaymentStatus(1, 404)|E:ResourceNotFoundException: Không tìm thấy giao dịch thanh toán với mã đơn
    void utcid21() {
        assertThatThrownBy(() -> service.checkTaskPaymentStatus(1L, 404L))
                .isInstanceOf(ResourceNotFoundException.class).hasMessageContaining("Không tìm thấy giao dịch");
    }

    @Test
    @DisplayName("UTCID22 - checkTaskPaymentStatus: already PAID -> success message, PayOS not called")
    // XL|N|Transaction already PAID|checkTaskPaymentStatus(1, 987)|R:Message 'Thanh toán thành công...', PayOS is not called
    void utcid22() {
        payment.setPaymentStatus(PaymentStatus.PAID);

        assertThat(service.checkTaskPaymentStatus(1L, ORDER).getMessage()).startsWith("Thanh toán thành công");
        verify(payOSGateway, never()).getPaymentLinkInformation(any());
    }

    @Test
    @DisplayName("UTCID23 - checkTaskPaymentStatus: PayOS CANCELLED -> CANCELLED")
    // XL|A|Transaction PENDING && PayOS reports CANCELLED|checkTaskPaymentStatus(1, 987)|R:Transaction CANCELLED, message 'Giao dịch thanh toán đã bị hủy.'
    void utcid23() {
        payOs("CANCELLED");

        assertThat(service.checkTaskPaymentStatus(1L, ORDER).getMessage()).isEqualTo("Giao dịch thanh toán đã bị hủy.");
        assertThat(payment.getPaymentStatus()).isEqualTo(PaymentStatus.CANCELLED);
    }

    @Test
    @DisplayName("UTCID24 - checkTaskPaymentStatus: PayOS EXPIRED -> EXPIRED")
    // XL|A|Transaction PENDING && PayOS reports EXPIRED|checkTaskPaymentStatus(1, 987)|R:Transaction EXPIRED, message 'Giao dịch thanh toán đã hết hạn.'
    void utcid24() {
        payOs("EXPIRED");

        assertThat(service.checkTaskPaymentStatus(1L, ORDER).getMessage()).isEqualTo("Giao dịch thanh toán đã hết hạn.");
        assertThat(payment.getPaymentStatus()).isEqualTo(PaymentStatus.EXPIRED);
    }

    @Test
    @DisplayName("UTCID25 - checkTaskPaymentStatus: PayOS unreachable -> still PENDING")
    // XL|A|Transaction PENDING && PayOS gateway throws an error|checkTaskPaymentStatus(2, 987) by the mentor|R:Transaction stays PENDING, waiting message returned
    void utcid25() {
        when(payOSGateway.getPaymentLinkInformation(ORDER)).thenThrow(new RuntimeException("timeout"));

        assertThat(service.checkTaskPaymentStatus(2L, ORDER).getMessage()).contains("đang chờ thanh toán");
        assertThat(payment.getPaymentStatus()).isEqualTo(PaymentStatus.PENDING);
    }

    @Test
    @DisplayName("UTCID26 - handleVerifiedWebhook: amount mismatch -> FAILED, no task created")
    // XL|B|Transaction amount is 500,000 && Webhook amount is 499,999|handleVerifiedWebhook(data)|R:Transaction FAILED, no task created
    void utcid26() {
        service.handleVerifiedWebhook(data(499999L, "00"));

        assertThat(payment.getPaymentStatus()).isEqualTo(PaymentStatus.FAILED);
        verify(taskRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID27 - handleVerifiedWebhook: gateway error code -> FAILED")
    // XL|A|Webhook code is not 00|handleVerifiedWebhook(data)|R:Transaction FAILED, no task created
    void utcid27() {
        service.handleVerifiedWebhook(data(500000L, "01"));

        assertThat(payment.getPaymentStatus()).isEqualTo(PaymentStatus.FAILED);
        verify(taskRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID28 - handleVerifiedWebhook: CANCELLED payment -> ignored")
    // XL|A|Transaction already CANCELLED|handleVerifiedWebhook(data)|R:Webhook ignored, task is not activated
    void utcid28() {
        payment.setPaymentStatus(PaymentStatus.CANCELLED);

        service.handleVerifiedWebhook(data(500000L, "00"));

        verify(paymentRepository, never()).save(any());
        verify(taskRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID29 - handleVerifiedWebhook: order of another flow -> ignored")
    // XL|A|Order code is not a task payment|handleVerifiedWebhook(data)|R:Webhook ignored, no error
    void utcid29() {
        when(paymentRepository.findForUpdateByOrderCode(ORDER)).thenReturn(Optional.empty());

        service.handleVerifiedWebhook(data(500000L, "00"));

        verify(paymentRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID30 - handlePayOSWebhook: empty data -> BadRequestException")
    // XL|A|Signature is valid but the data is empty|handlePayOSWebhook(webhook)|E:BadRequestException: Dữ liệu Webhook PayOS không hợp lệ.
    void utcid30() {
        when(payOSGateway.verifyPaymentWebhookData(any())).thenReturn(null);

        assertThatThrownBy(() -> service.handlePayOSWebhook(mock(Webhook.class)))
                .isInstanceOf(BadRequestException.class).hasMessage("Dữ liệu Webhook PayOS không hợp lệ.");
    }

    @Test
    @DisplayName("UTCID31 - handlePayOSWebhook: valid signature -> forwarded to processing")
    // XL|N|Valid webhook with code 01|handlePayOSWebhook(webhook)|R:Webhook is verified then processed (transaction FAILED)
    void utcid31() {
        WebhookData d = data(500000L, "01");
        when(payOSGateway.verifyPaymentWebhookData(any())).thenReturn(d);

        service.handlePayOSWebhook(mock(Webhook.class));

        assertThat(payment.getPaymentStatus()).isEqualTo(PaymentStatus.FAILED);
    }
}

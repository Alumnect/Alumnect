package com.alumnect.alumnect_backend.unit;

import com.alumnect.alumnect_backend.exception.BadRequestException;
import org.junit.jupiter.api.BeforeEach;
import java.math.BigDecimal;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import java.time.Instant;
import com.alumnect.alumnect_backend.service.mentorship.MentorEligibilityService;
import com.alumnect.alumnect_backend.dao.mentorship.MentorPackageRepository;
import com.alumnect.alumnect_backend.service.payment.MentorPaymentServiceImpl;
import com.alumnect.alumnect_backend.entity.mentorship.MentorProfile;
import com.alumnect.alumnect_backend.dao.mentorship.MentorProfileRepository;
import com.alumnect.alumnect_backend.common.enums.MentorStatus;
import com.alumnect.alumnect_backend.entity.mentorship.MentorSubscription;
import com.alumnect.alumnect_backend.dao.mentorship.MentorSubscriptionRepository;
import com.alumnect.alumnect_backend.common.enums.MentorSubscriptionStatus;
import com.alumnect.alumnect_backend.service.mentorship.MentoringTermsService;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import java.util.Optional;
import com.alumnect.alumnect_backend.integration.payos.PayOSGateway;
import vn.payos.model.v2.paymentRequests.PaymentLink;
import com.alumnect.alumnect_backend.common.enums.PaymentStatus;
import com.alumnect.alumnect_backend.entity.payment.PaymentTransaction;
import com.alumnect.alumnect_backend.dao.payment.PaymentTransactionRepository;
import com.alumnect.alumnect_backend.dto.response.payment.PaymentTransactionStatusResponse;
import com.alumnect.alumnect_backend.exception.ResourceNotFoundException;
import org.mockito.quality.Strictness;
import org.junit.jupiter.api.Test;
import com.alumnect.alumnect_backend.common.enums.TransactionType;
import com.alumnect.alumnect_backend.entity.user.User;
import com.alumnect.alumnect_backend.dao.user.UserRepository;
import vn.payos.model.webhooks.Webhook;
import vn.payos.model.webhooks.WebhookData;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * FE-50 Mentor plan payment - status check and PayOS webhook.
 * Report sheet : FE-50 (Report5_Unit_Test.xlsx)
 * Functions    : MentorPaymentServiceImpl.getPaymentStatus(), handlePayOSWebhook(), handleVerifiedWebhook()
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
@DisplayName("FE-50 Mentor plan payment - status and webhook")
class FE50_MentorPaymentStatusTest {

    @Mock UserRepository userRepository;
    @Mock MentorProfileRepository mentorProfileRepository;
    @Mock MentorPackageRepository mentorPackageRepository;
    @Mock MentorSubscriptionRepository mentorSubscriptionRepository;
    @Mock PaymentTransactionRepository paymentTransactionRepository;
    @Mock PayOSGateway payOSGateway;
    @Mock MentoringTermsService mentoringTermsService;
    @Mock MentorEligibilityService mentorEligibilityService;
    @InjectMocks MentorPaymentServiceImpl paymentService;

    private static final String EMAIL = "alumni@fpt.edu.vn";
    private static final Long ORDER = 555L;
    private PaymentTransaction tx;
    private MentorSubscription sub;

    @BeforeEach
    void setUp() {
        User user = User.builder().id(10L).email(EMAIL).build();
        MentorProfile profile = MentorProfile.builder().id(50L).user(user).mentorStatus(MentorStatus.PAYMENT_PENDING).build();
        sub = MentorSubscription.builder().id(70L).mentorProfile(profile).durationMonths(1)
                .status(MentorSubscriptionStatus.PENDING_PAYMENT).build();
        tx = PaymentTransaction.builder().id(900L).user(user).mentorSubscription(sub).orderCode(ORDER)
                .amount(BigDecimal.valueOf(100000)).transactionType(TransactionType.MENTOR_SUBSCRIPTION)
                .paymentStatus(PaymentStatus.PENDING).paymentExpiresAt(Instant.now().plusSeconds(600)).build();
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(user));
        when(paymentTransactionRepository.findByOrderCodeAndUserId(ORDER, 10L)).thenReturn(Optional.of(tx));
        when(paymentTransactionRepository.findForUpdateByOrderCode(ORDER)).thenReturn(Optional.of(tx));
    }

    private void payOs(String status) {
        PaymentLink link = mock(PaymentLink.class, RETURNS_DEEP_STUBS);
        when(link.getStatus().toString()).thenReturn(status);
        when(link.getId()).thenReturn("link-1");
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
    @DisplayName("UTCID21 - getPaymentStatus: unknown email -> ResourceNotFoundException")
    // XL|A|Email does not belong to any account|getPaymentStatus(ghost@fpt.edu.vn, 555)|E:ResourceNotFoundException: Người dùng không tồn tại.
    void utcid21() {
        assertThatThrownBy(() -> paymentService.getPaymentStatus("ghost@fpt.edu.vn", ORDER))
                .isInstanceOf(ResourceNotFoundException.class).hasMessage("Người dùng không tồn tại.");
    }

    @Test
    @DisplayName("UTCID22 - getPaymentStatus: order of another user -> ResourceNotFoundException")
    // XL|A|The order code does not belong to the signed-in user|getPaymentStatus(email, 999)|E:ResourceNotFoundException: Giao dịch không tồn tại hoặc bạn không có quyền truy cập.
    void utcid22() {
        assertThatThrownBy(() -> paymentService.getPaymentStatus(EMAIL, 999L))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessage("Giao dịch không tồn tại hoặc bạn không có quyền truy cập.");
    }

    @Test
    @DisplayName("UTCID23 - getPaymentStatus: PayOS reports PAID -> transaction PAID, subscription ACTIVE")
    // XL|N|Transaction PENDING && PayOS reports PAID|getPaymentStatus(email, 555)|R:paymentStatus = PAID, subscriptionStatus = ACTIVE
    void utcid23() {
        payOs("PAID");

        PaymentTransactionStatusResponse result = paymentService.getPaymentStatus(EMAIL, ORDER);

        assertThat(result.getPaymentStatus()).isEqualTo(PaymentStatus.PAID);
        assertThat(result.getSubscriptionStatus()).isEqualTo(MentorSubscriptionStatus.ACTIVE);
        assertThat(sub.getEndDate()).isAfter(Instant.now());
        verify(mentorEligibilityService).recalculateMentorStatus(50L);
    }

    @Test
    @DisplayName("UTCID24 - getPaymentStatus: PayOS reports CANCELLED -> transaction and subscription CANCELLED")
    // XL|A|Transaction PENDING && PayOS reports CANCELLED|getPaymentStatus(email, 555)|R:paymentStatus = CANCELLED, subscription CANCELLED
    void utcid24() {
        payOs("CANCELLED");

        PaymentTransactionStatusResponse result = paymentService.getPaymentStatus(EMAIL, ORDER);

        assertThat(result.getPaymentStatus()).isEqualTo(PaymentStatus.CANCELLED);
        assertThat(sub.getStatus()).isEqualTo(MentorSubscriptionStatus.CANCELLED);
    }

    @Test
    @DisplayName("UTCID25 - getPaymentStatus: PayOS reports EXPIRED -> transaction EXPIRED")
    // XL|A|Transaction PENDING && PayOS reports EXPIRED|getPaymentStatus(email, 555)|R:paymentStatus = EXPIRED
    void utcid25() {
        payOs("EXPIRED");

        PaymentTransactionStatusResponse result = paymentService.getPaymentStatus(EMAIL, ORDER);

        assertThat(result.getPaymentStatus()).isEqualTo(PaymentStatus.EXPIRED);
        verify(paymentTransactionRepository).save(tx);
    }

    @Test
    @DisplayName("UTCID26 - getPaymentStatus: PayOS unreachable -> transaction stays PENDING")
    // XL|A|Transaction PENDING && PayOS gateway throws an error|getPaymentStatus(email, 555)|R:paymentStatus stays PENDING, no error raised
    void utcid26() {
        when(payOSGateway.getPaymentLinkInformation(ORDER)).thenThrow(new RuntimeException("timeout"));

        PaymentTransactionStatusResponse result = paymentService.getPaymentStatus(EMAIL, ORDER);

        assertThat(result.getPaymentStatus()).isEqualTo(PaymentStatus.PENDING);
        verify(paymentTransactionRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID27 - getPaymentStatus: PAID but subscription not active yet -> subscription activated")
    // XL|N|Transaction already PAID && Subscription still PENDING_PAYMENT|getPaymentStatus(email, 555)|R:Subscription becomes ACTIVE without calling PayOS
    void utcid27() {
        tx.setPaymentStatus(PaymentStatus.PAID);

        paymentService.getPaymentStatus(EMAIL, ORDER);

        assertThat(sub.getStatus()).isEqualTo(MentorSubscriptionStatus.ACTIVE);
        verify(payOSGateway, never()).getPaymentLinkInformation(any());
    }

    @Test
    @DisplayName("UTCID28 - handlePayOSWebhook: wrong signature -> BadRequestException")
    // XL|A|Webhook signature is invalid|handlePayOSWebhook(webhook)|E:BadRequestException: Chữ ký Webhook PayOS không hợp lệ.
    void utcid28() {
        when(payOSGateway.verifyPaymentWebhookData(any())).thenThrow(new RuntimeException("bad signature"));

        assertThatThrownBy(() -> paymentService.handlePayOSWebhook(mock(Webhook.class)))
                .isInstanceOf(BadRequestException.class).hasMessage("Chữ ký Webhook PayOS không hợp lệ.");
    }

    @Test
    @DisplayName("UTCID29 - handlePayOSWebhook: verified data is empty -> BadRequestException")
    // XL|A|Signature is valid but the data is empty|handlePayOSWebhook(webhook)|E:BadRequestException: Dữ liệu Webhook PayOS không hợp lệ.
    void utcid29() {
        when(payOSGateway.verifyPaymentWebhookData(any())).thenReturn(null);

        assertThatThrownBy(() -> paymentService.handlePayOSWebhook(mock(Webhook.class)))
                .isInstanceOf(BadRequestException.class).hasMessage("Dữ liệu Webhook PayOS không hợp lệ.");
    }

    @Test
    @DisplayName("UTCID30 - handlePayOSWebhook: valid PAID webhook -> subscription activated")
    // XL|N|Transaction PENDING && Valid webhook, code 00, amount 100,000|handlePayOSWebhook(webhook)|R:Transaction PAID, subscription ACTIVE
    void utcid30() {
        WebhookData d = data(100000L, "00");
        when(payOSGateway.verifyPaymentWebhookData(any())).thenReturn(d);

        paymentService.handlePayOSWebhook(mock(Webhook.class));

        assertThat(tx.getPaymentStatus()).isEqualTo(PaymentStatus.PAID);
        assertThat(sub.getStatus()).isEqualTo(MentorSubscriptionStatus.ACTIVE);
    }

    @Test
    @DisplayName("UTCID31 - handleVerifiedWebhook: amount mismatch -> FAILED")
    // XL|B|Transaction amount is 100,000 && Webhook amount is 99,999|handleVerifiedWebhook(data)|R:Transaction FAILED, subscription not activated
    void utcid31() {
        paymentService.handleVerifiedWebhook(data(99999L, "00"));

        assertThat(tx.getPaymentStatus()).isEqualTo(PaymentStatus.FAILED);
        assertThat(sub.getStatus()).isEqualTo(MentorSubscriptionStatus.PENDING_PAYMENT);
    }

    @Test
    @DisplayName("UTCID32 - handleVerifiedWebhook: gateway error code -> FAILED")
    // XL|A|Webhook code is not 00|handleVerifiedWebhook(data)|R:Transaction FAILED
    void utcid32() {
        paymentService.handleVerifiedWebhook(data(100000L, "01"));

        assertThat(tx.getPaymentStatus()).isEqualTo(PaymentStatus.FAILED);
    }

    @Test
    @DisplayName("UTCID33 - handleVerifiedWebhook: already PAID -> ignored")
    // XL|N|Transaction already PAID|handleVerifiedWebhook(data) received again|R:Nothing is changed (idempotent)
    void utcid33() {
        tx.setPaymentStatus(PaymentStatus.PAID);

        paymentService.handleVerifiedWebhook(data(100000L, "00"));

        verify(paymentTransactionRepository, never()).save(any());
        verify(mentorSubscriptionRepository, never()).save(any());
    }

    @Test
    @DisplayName("UTCID34 - handleVerifiedWebhook: unknown order code -> ignored without error")
    // XL|A|Order code does not belong to a Mentor plan transaction|handleVerifiedWebhook(data)|R:Webhook ignored, no error
    void utcid34() {
        when(paymentTransactionRepository.findForUpdateByOrderCode(ORDER)).thenReturn(Optional.empty());

        paymentService.handleVerifiedWebhook(data(100000L, "00"));

        verify(paymentTransactionRepository, never()).save(any());
    }
}

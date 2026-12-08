package com.alumnect.alumnect_backend.unit;

import com.alumnect.alumnect_backend.common.enums.AccountStatus;
import com.alumnect.alumnect_backend.exception.BadRequestException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import com.alumnect.alumnect_backend.entity.user.Experience;
import com.alumnect.alumnect_backend.dao.user.ExperienceRepository;
import org.junit.jupiter.api.extension.ExtendWith;
import com.alumnect.alumnect_backend.entity.user.Follow;
import com.alumnect.alumnect_backend.dao.user.FollowRepository;
import com.alumnect.alumnect_backend.service.user.FollowServiceImpl;
import com.alumnect.alumnect_backend.dto.response.user.FollowUserResponse;
import org.mockito.InjectMocks;
import java.util.List;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import com.alumnect.alumnect_backend.service.notification.NotificationService;
import java.util.Optional;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import com.alumnect.alumnect_backend.common.api.PageResponse;
import org.springframework.data.domain.Pageable;
import com.alumnect.alumnect_backend.exception.ResourceNotFoundException;
import org.mockito.quality.Strictness;
import org.junit.jupiter.api.Test;
import com.alumnect.alumnect_backend.entity.user.User;
import com.alumnect.alumnect_backend.entity.user.UserProfile;
import com.alumnect.alumnect_backend.dao.user.UserProfileRepository;
import com.alumnect.alumnect_backend.dao.user.UserRepository;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * FE-10 Manage Social Connections - Following list.
 * Report sheet : FE-10 (Report5_Unit_Test.xlsx)
 * Functions    : FollowServiceImpl.getFollowing()
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
@DisplayName("FE-10 Following list")
class FE10_FollowingListTest {

    @Mock UserRepository userRepository;
    @Mock FollowRepository followRepository;
    @Mock UserProfileRepository userProfileRepository;
    @Mock ExperienceRepository experienceRepository;
    @Mock NotificationService notificationService;
    @InjectMocks FollowServiceImpl followService;

    private static final String VIEWER = "me@fpt.edu.vn";
    private final Pageable page = PageRequest.of(0, 10);
    private User viewer;
    private User target;
    private User followed;

    @BeforeEach
    void setUp() {
        viewer = User.builder().id(1L).email(VIEWER).accountStatus(AccountStatus.ACTIVE).build();
        target = User.builder().id(2L).email("target@fpt.edu.vn").accountStatus(AccountStatus.ACTIVE).build();
        followed = User.builder().id(3L).email("f@fpt.edu.vn").accountStatus(AccountStatus.ACTIVE).build();
        when(userRepository.findById(2L)).thenReturn(Optional.of(target));
        when(userRepository.findByEmail(VIEWER)).thenReturn(Optional.of(viewer));
    }

    private void following(Follow... rows) {
        when(followRepository.findByFollowerId(eq(2L), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(rows), page, rows.length));
    }

    @Test
    @DisplayName("UTCID18 - getFollowing: viewer follows the listed user -> headline from experience, isFollowing = true")
    // XL|N|Target user 2 is ACTIVE && User 2 follows user 3 whose primary experience is 'Dev @ FPT' && Viewer already follows user 3|getFollowing(me@fpt.edu.vn, 2, Pageable(0, 10))|R:PageResponse with 1 item: headline = 'Dev @ FPT', isFollowing = true
    void utcid18() {
        following(Follow.builder().follower(target).following(followed).build());
        when(userProfileRepository.findAllById(any()))
                .thenReturn(List.of(UserProfile.builder().userId(3L).user(followed).fullName("Lê B").build()));
        when(experienceRepository.findByUserIdInAndIsPrimaryTrue(any()))
                .thenReturn(List.of(Experience.builder().user(followed).title("Dev").company("FPT").isPrimary(true).build()));
        when(followRepository.findByFollowerIdAndFollowingIdIn(eq(1L), any()))
                .thenReturn(List.of(Follow.builder().follower(viewer).following(followed).build()));

        PageResponse<FollowUserResponse> result = followService.getFollowing(VIEWER, 2L, page);

        assertThat(result.getContent()).hasSize(1);
        assertThat(result.getContent().get(0).getHeadline()).isEqualTo("Dev @ FPT");
        assertThat(result.getContent().get(0).getIsFollowing()).isTrue();
    }

    @Test
    @DisplayName("UTCID19 - getFollowing: anonymous viewer, followed user without profile -> default name")
    // XL|N|User 2 follows user 3 who has no profile row and no experience && Viewer is anonymous|getFollowing(null, 2, Pageable(0, 10))|R:fullName = 'Thành viên AlumNect', isFollowing = false
    void utcid19() {
        following(Follow.builder().follower(target).following(followed).build());

        PageResponse<FollowUserResponse> result = followService.getFollowing(null, 2L, page);

        assertThat(result.getContent().get(0).getFullName()).isEqualTo("Thành viên AlumNect");
        assertThat(result.getContent().get(0).getIsFollowing()).isFalse();
    }

    @Test
    @DisplayName("UTCID20 - getFollowing: target follows nobody -> empty page")
    // XL|B|Target user 2 follows nobody|getFollowing(null, 2, Pageable(0, 10))|R:Empty PageResponse (content = [], totalElements = 0)
    void utcid20() {
        following();

        PageResponse<FollowUserResponse> result = followService.getFollowing(null, 2L, page);

        assertThat(result.getContent()).isEmpty();
        assertThat(result.getTotalElements()).isZero();
    }

    @Test
    @DisplayName("UTCID21 - getFollowing: user does not exist -> ResourceNotFoundException")
    // XL|A|User id 404 does not exist|getFollowing(null, 404, Pageable(0, 10))|E:ResourceNotFoundException
    void utcid21() {
        when(userRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> followService.getFollowing(null, 404L, page))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    @DisplayName("UTCID22 - getFollowing: target is LOCKED -> BadRequestException")
    // XL|A|Target user 2 is LOCKED|getFollowing(null, 2, Pageable(0, 10))|E:BadRequestException
    void utcid22() {
        target.setAccountStatus(AccountStatus.LOCKED);

        assertThatThrownBy(() -> followService.getFollowing(null, 2L, page))
                .isInstanceOf(BadRequestException.class);
    }
}

package com.alumnect.alumnect_backend.dao.mentorship;

import com.alumnect.alumnect_backend.entity.mentorship.MentoringTaskDocument;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

/**
 * Repository truy vấn kho tài liệu của Mentoring Task.
 */
@Repository
public interface MentoringTaskDocumentRepository extends JpaRepository<MentoringTaskDocument, Long> {

    /**
     * Lấy danh sách tài liệu của một Task, mới nhất trước.
     *
     * @param taskId ID của Mentoring Task
     * @return Danh sách tài liệu
     */
    List<MentoringTaskDocument> findByTaskIdOrderByCreatedAtDescIdDesc(Long taskId);
}

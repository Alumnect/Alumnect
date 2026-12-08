-- V45: Kho tài liệu của Mentoring Task (Mentoring Workspace)
-- Chỉ lưu metadata; tệp thật được upload thẳng lên Cloudflare R2 qua Presigned URL.
-- Không giới hạn dung lượng tệp (file_size chỉ mang tính thông tin).
CREATE TABLE mentoring_task_documents (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    task_id      BIGINT NOT NULL,
    uploaded_by  BIGINT NOT NULL,
    doc_type     VARCHAR(20) NOT NULL,
    title        VARCHAR(255) NOT NULL,
    file_url     VARCHAR(1000) NOT NULL,
    file_name    VARCHAR(255),
    file_size    BIGINT,
    file_type    VARCHAR(100),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_mentoring_task_documents_type CHECK (doc_type IN ('FILE', 'LINK')),
    CONSTRAINT fk_mentoring_task_documents_task FOREIGN KEY (task_id) REFERENCES mentoring_tasks(id) ON DELETE CASCADE,
    CONSTRAINT fk_mentoring_task_documents_uploader FOREIGN KEY (uploaded_by) REFERENCES users(id)
);

CREATE INDEX idx_mentoring_task_documents_task ON mentoring_task_documents(task_id);

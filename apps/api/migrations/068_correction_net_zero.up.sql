-- 068 (R1-F07) 逐桶净零更正：放宽 document_correction_lines.correction_line_nonzero。
-- 语义：行级 before/after/delta = Σ桶；不同件重桶可互相抵消使行级包/吨差额为 0（如 299/300/301kg 各 2 件→1/4/1 件）。
-- 此类更正仍写行级汇总证据（delta 允许 0，仅当逐桶存在非零变化且 Σ桶=行差额，由服务层校验），
-- 保留 correction_line_delta 等其余约束；不改字段/PK/046 桶证据表，不回填历史。
SET SESSION lock_wait_timeout=5;

ALTER TABLE document_correction_lines DROP CHECK correction_line_nonzero;

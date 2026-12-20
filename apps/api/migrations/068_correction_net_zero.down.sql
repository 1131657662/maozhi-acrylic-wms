-- 068 down：仅在 migrate.ts 守卫确认不存在零差额更正行后执行，恢复非零 CHECK（不改/不删任何更正行）。
SET SESSION lock_wait_timeout=5;

ALTER TABLE document_correction_lines
  ADD CONSTRAINT correction_line_nonzero CHECK(packages_delta<>0 OR tonnes_delta<>0);

-- 042 down：结构回退。migrate.ts 会在任何单据行已有批次/等级/件重/非默认计量模式时拒绝回退
-- （这些是业务证据，禁止随迁移静默删除）。空数据时按 FK → 索引 → 检查约束 → 列的顺序回退。
ALTER TABLE inbound_lines
  DROP FOREIGN KEY inbound_line_batch_fk,
  DROP INDEX inbound_line_batch,
  DROP CHECK inbound_line_grade_batch_chk,
  DROP CHECK inbound_line_measure_mode_chk,
  DROP COLUMN piece_weights_json,
  DROP COLUMN measure_mode,
  DROP COLUMN grade,
  DROP COLUMN batch_no_snapshot,
  DROP COLUMN batch_id;

ALTER TABLE outbound_lines
  DROP FOREIGN KEY outbound_line_batch_fk,
  DROP INDEX outbound_line_batch,
  DROP CHECK outbound_line_grade_batch_chk,
  DROP CHECK outbound_line_measure_mode_chk,
  DROP COLUMN measure_mode,
  DROP COLUMN grade,
  DROP COLUMN batch_no_snapshot,
  DROP COLUMN batch_id;

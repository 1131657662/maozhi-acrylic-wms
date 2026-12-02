-- 042 (P3-3a) 单据行批次/等级/计量模式/件重：入库明细行与出库明细行。
-- 层级 = 商品/型号 → 批号 → 等级：批次可选（batch_id 空=未分批），但**等级依附批次**——
-- 有等级必须有 batch_id，batch_id 为空时 grade 必须为空（库层 CHECK）；件重允许无批次。
-- 有批次时必须属于单据货主与该行商品（服务端校验，见下）。
-- 计量模式按行选择（package_tonne=按包/吨，piece_weight=按件重），存量统一回填 package_tonne；
-- 批次/等级/件重只是单据信息，不进库存键、不改库存聚合（件重桶层属 P3-3b）。
-- 行上没有 owner_code/product_id，库层无法表达复合外键，因此库层只做 FK(batch_id) →
-- product_batches(id)（禁止悬空引用），货主+商品一致性由服务端校验并用
-- scripts/sql/verify-line-batch-grade.sql 验收；P3-1 给行补 product_id 后再升级为复合外键。
-- batch_no_snapshot 是保存单据时的批号快照：批次主数据改批号不回写历史单据。
-- piece_weights_json 只放按件重行的**具体单件重量**：整数克数组，元素必须是 100 克整数倍；
-- 不做重量区间/档位（有几种重量就逐个列出）。
SET SESSION lock_wait_timeout=5;

ALTER TABLE inbound_lines
  ADD COLUMN batch_id CHAR(36) NULL AFTER product_code,
  ADD COLUMN batch_no_snapshot VARCHAR(64) NULL AFTER batch_id,
  ADD COLUMN grade VARCHAR(32) NULL AFTER batch_no_snapshot,
  ADD COLUMN measure_mode VARCHAR(20) NULL AFTER grade,
  ADD COLUMN piece_weights_json JSON NULL AFTER measure_mode;

UPDATE inbound_lines SET measure_mode='package_tonne' WHERE measure_mode IS NULL;

ALTER TABLE inbound_lines
  MODIFY COLUMN measure_mode VARCHAR(20) NOT NULL DEFAULT 'package_tonne',
  ADD CONSTRAINT inbound_line_measure_mode_chk CHECK(measure_mode IN ('package_tonne','piece_weight')),
  ADD CONSTRAINT inbound_line_grade_batch_chk CHECK(batch_id IS NOT NULL OR grade IS NULL),
  ADD INDEX inbound_line_batch(batch_id),
  ADD CONSTRAINT inbound_line_batch_fk FOREIGN KEY(batch_id) REFERENCES product_batches(id) ON DELETE RESTRICT;

ALTER TABLE outbound_lines
  ADD COLUMN batch_id CHAR(36) NULL AFTER product_code,
  ADD COLUMN batch_no_snapshot VARCHAR(64) NULL AFTER batch_id,
  ADD COLUMN grade VARCHAR(32) NULL AFTER batch_no_snapshot,
  ADD COLUMN measure_mode VARCHAR(20) NULL AFTER grade;

UPDATE outbound_lines SET measure_mode='package_tonne' WHERE measure_mode IS NULL;

ALTER TABLE outbound_lines
  MODIFY COLUMN measure_mode VARCHAR(20) NOT NULL DEFAULT 'package_tonne',
  ADD CONSTRAINT outbound_line_measure_mode_chk CHECK(measure_mode IN ('package_tonne','piece_weight')),
  ADD CONSTRAINT outbound_line_grade_batch_chk CHECK(batch_id IS NOT NULL OR grade IS NULL),
  ADD INDEX outbound_line_batch(batch_id),
  ADD CONSTRAINT outbound_line_batch_fk FOREIGN KEY(batch_id) REFERENCES product_batches(id) ON DELETE RESTRICT;

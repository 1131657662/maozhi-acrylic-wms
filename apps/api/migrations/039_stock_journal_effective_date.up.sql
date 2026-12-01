-- P3-0a: stock_journal.effective_date 是这笔库存变化归属的业务日期（上海自然日）。
-- 回填口径：入库确认取入库单有效业务日期（有日期更正取最新更正后日期）；
-- 出库确认取发货批次 business_date（同一单据有日期更正时取最新更正日期；无批次回退出库单）；
-- 撤销/调整/盘点/更正取操作上海日；历史来源及无法判定的一律回退 created_at 上海日并标记。
ALTER TABLE stock_journal
  ADD COLUMN effective_date DATE NULL,
  ADD COLUMN effective_date_source VARCHAR(16) NOT NULL DEFAULT 'operation',
  ADD CONSTRAINT journal_effective_source CHECK (effective_date_source IN ('business_date','operation','created_at'));

-- 1) 入库确认：入库单有效业务日期。
UPDATE stock_journal s
JOIN inventory_operations o ON o.id=s.operation_id
JOIN inbound_receipts i ON i.id=COALESCE(s.inbound_receipt_id,o.target_id)
SET s.effective_date=COALESCE(
    (SELECT dc.after_date FROM document_date_corrections dc
     WHERE dc.document_kind='inbound' AND dc.document_id=i.id ORDER BY dc.revision DESC LIMIT 1),
    i.business_date),
  s.effective_date_source='business_date'
WHERE o.operation_type='inbound.confirm';

-- 2) 出库确认：本次发货批次的业务日期（部分发货可跨天）；单据日期更正优先。
UPDATE stock_journal s
JOIN inventory_operations o ON o.id=s.operation_id
JOIN outbound_shipments sh ON sh.operation_id=o.id
SET s.effective_date=COALESCE(
    (SELECT dc.after_date FROM document_date_corrections dc
     WHERE dc.document_kind='outbound' AND dc.document_id=o.target_id ORDER BY dc.revision DESC LIMIT 1),
    sh.business_date),
  s.effective_date_source='business_date'
WHERE o.operation_type='outbound.confirm';

-- 3) 出库确认没有发货批次时回退出库单有效业务日期。
UPDATE stock_journal s
JOIN inventory_operations o ON o.id=s.operation_id
JOIN outbound_orders b ON b.id=COALESCE(s.order_id,o.target_id)
SET s.effective_date=COALESCE(
    (SELECT dc.after_date FROM document_date_corrections dc
     WHERE dc.document_kind='outbound' AND dc.document_id=b.id ORDER BY dc.revision DESC LIMIT 1),
    b.business_date),
  s.effective_date_source='business_date'
WHERE o.operation_type='outbound.confirm' AND s.effective_date IS NULL;

-- 4) 撤销/调整/盘点/数量更正：操作发生的上海自然日。
UPDATE stock_journal s
JOIN inventory_operations o ON o.id=s.operation_id
SET s.effective_date=DATE(o.created_at + INTERVAL 8 HOUR),s.effective_date_source='operation'
WHERE s.effective_date IS NULL
  AND o.operation_type IN ('inbound.reverse','outbound.reverse','stock.adjust','stocktake.post','stock.correct');

-- 5) 历史 ERP 流水/无法判定：回退 created_at 上海日并标记为推算值。
--    历史行的 source_row_json.create_time 是旧系统本地时间，优先采用（与报表历史时间口径一致）。
UPDATE stock_journal s
SET s.effective_date=COALESCE(
    CASE WHEN s.source_id IS NOT NULL AND JSON_VALID(s.source_row_json)
      THEN DATE(JSON_VALUE(s.source_row_json,'$.create_time' RETURNING CHAR(32) NULL ON EMPTY NULL ON ERROR))
    END,
    DATE(s.created_at + INTERVAL 8 HOUR)),
  s.effective_date_source='created_at'
WHERE s.effective_date IS NULL;

ALTER TABLE stock_journal
  MODIFY COLUMN effective_date DATE NOT NULL,
  ALTER COLUMN effective_date_source DROP DEFAULT;

CREATE INDEX journal_effective_cell ON stock_journal(effective_date,warehouse_code,owner_code,product_code);

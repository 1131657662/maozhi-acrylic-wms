-- 052 (P5-0) 实账一致性：发货行四态 + 盘盈发现行实际货主。
-- 本迁移只加状态/货主证据，不改库存键、桶键、流水口径、发货数量或报表读模型。
-- 发货行只持久化 shipped/not_shipped 两种已确认状态；weight_pending/unrecorded 属确认前状态，
-- 不落发货记录。历史 0/0 实发一律按 shipped 解释（不得重新解释为空白）。
-- 盘盈发现行 owner_code 由商品货主回填；有等级/批次仍按 025 的商品维度，不改变盘盈商品范围。
SET SESSION lock_wait_timeout=5;

ALTER TABLE outbound_shipment_lines
  ADD COLUMN line_disposition VARCHAR(16) NOT NULL DEFAULT 'shipped' AFTER order_line_id,
  ADD COLUMN not_shipped_reason VARCHAR(500) NULL AFTER overage_reason,
  ADD CONSTRAINT shipment_line_disposition_chk
    CHECK (line_disposition IN ('shipped','not_shipped')),
  ADD CONSTRAINT shipment_line_not_shipped_chk
    CHECK (line_disposition='shipped' OR (packages=0 AND weight_grams=0)),
  ADD CONSTRAINT shipment_line_not_shipped_reason_chk
    CHECK (not_shipped_reason IS NULL OR line_disposition='not_shipped');

-- 025 的 update 触发器会把 owner_code 之外的所有 UPDATE 视作版本/身份变更；
-- 先卸下 update 触发器，回填 owner_code 后再按新不可改写字段重建，避免回填被误判。
DROP TRIGGER stocktake_discovery_update;
ALTER TABLE stocktake_discovery_lines ADD COLUMN owner_code VARCHAR(80) NULL AFTER warehouse_code;
UPDATE stocktake_discovery_lines d JOIN master_products p ON p.code=d.product_code
  SET d.owner_code=p.owner_code;
-- preflight 已保证每条盘盈商品都能解析货主；MODIFY 失败即中止且不留部分 owner 值。
ALTER TABLE stocktake_discovery_lines
  MODIFY COLUMN owner_code VARCHAR(80) NOT NULL,
  ADD CONSTRAINT stocktake_discovery_owner_fk
    FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT;

-- P50_TRIGGER
CREATE TRIGGER stocktake_discovery_update BEFORE UPDATE ON stocktake_discovery_lines FOR EACH ROW
BEGIN
 IF NOT EXISTS(SELECT 1 FROM stocktakes WHERE id=OLD.stocktake_id AND status='counting')
 OR NEW.id<>OLD.id OR NEW.stocktake_id<>OLD.stocktake_id OR NEW.warehouse_code<>OLD.warehouse_code
 OR NEW.owner_code<>OLD.owner_code OR NEW.product_code<>OLD.product_code
 OR NEW.actor<>OLD.actor OR NEW.created_at<>OLD.created_at
 OR NEW.version<>OLD.version+1 THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Discovery is closed or immutable identity/version changed';
 END IF;
END;

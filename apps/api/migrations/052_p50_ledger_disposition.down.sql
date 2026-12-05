-- 052 (P5-0) down：先拒绝删除仍带业务证据的结构，再由 guardP5_0Down 做数据守卫。
-- 顺序：删除 052 的 discovery update 触发器 → 删 FK/owner_code → 恢复 025 原 update 触发器
-- （旧触发器不引用 owner_code，因此可在删列后重建）。
ALTER TABLE outbound_shipment_lines
  DROP CHECK shipment_line_not_shipped_reason_chk,
  DROP CHECK shipment_line_not_shipped_chk,
  DROP CHECK shipment_line_disposition_chk,
  DROP COLUMN not_shipped_reason,
  DROP COLUMN line_disposition;

DROP TRIGGER stocktake_discovery_update;
ALTER TABLE stocktake_discovery_lines
  DROP FOREIGN KEY stocktake_discovery_owner_fk,
  DROP COLUMN owner_code;

-- P50_TRIGGER
CREATE TRIGGER stocktake_discovery_update BEFORE UPDATE ON stocktake_discovery_lines FOR EACH ROW
BEGIN
 IF NOT EXISTS(SELECT 1 FROM stocktakes WHERE id=OLD.stocktake_id AND status='counting')
 OR NEW.id<>OLD.id OR NEW.stocktake_id<>OLD.stocktake_id OR NEW.warehouse_code<>OLD.warehouse_code
 OR NEW.product_code<>OLD.product_code OR NEW.actor<>OLD.actor OR NEW.created_at<>OLD.created_at
 OR NEW.version<>OLD.version+1 THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Discovery is closed or immutable identity/version changed';
 END IF;
END;

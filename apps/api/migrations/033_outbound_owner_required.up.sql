-- 033 (P1-3): 收紧出库单货主。
-- 032 期间 outbound_orders.owner_code 可空并由服务端写默认货主；P1-3 放开 G0（新单显式选货主）
-- 后，这里把仍为空的行回填默认货主，再把列收紧为 NOT NULL，删除可空过渡态。
UPDATE outbound_orders
  SET owner_code=(SELECT code FROM master_owners WHERE is_default=1)
  WHERE owner_code IS NULL;
ALTER TABLE outbound_orders MODIFY COLUMN owner_code VARCHAR(80) NOT NULL;

-- 046 (P3-3b2a) down：先由 migrate.ts 的 guardedTables 拒绝表内数据（更正证据），再删表与父唯一键。
-- 顺序：表（含 FK）→ 父表唯一键；不得反过来（复合外键依赖父索引）。
SET SESSION lock_wait_timeout=5;

DROP TABLE document_correction_bucket_lines;

ALTER TABLE outbound_shipment_lines
  DROP INDEX shipment_line_identity;

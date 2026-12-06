-- 053 (P5-1) down：先删引用列/外键，再删子表，最后删趟次表。
-- 业务证据守卫由 guardP5_1Down 先执行；本文件只做结构回退。
ALTER TABLE outbound_shipments
  DROP FOREIGN KEY p51_shipment_trip_fk,
  DROP INDEX p51_shipment_trip_once,
  DROP COLUMN trip_id;
ALTER TABLE outbound_work_sessions
  DROP FOREIGN KEY p51_work_session_trip_fk,
  DROP INDEX p51_work_session_trip,
  DROP COLUMN trip_id;
ALTER TABLE scan_facts
  DROP FOREIGN KEY p51_fact_trip_fk,
  DROP INDEX p51_fact_trip,
  DROP COLUMN trip_id;
ALTER TABLE outbound_work_items DROP INDEX p51_work_item_owner_barcode;
ALTER TABLE outbound_lines
  DROP FOREIGN KEY p51_line_added_fk,
  DROP CHECK p51_line_added_chk,
  DROP CHECK p51_line_origin_chk,
  DROP COLUMN added_change_id,
  DROP COLUMN origin;
DROP TABLE outbound_line_closures;
DROP TABLE outbound_plan_change_lines;
DROP TABLE outbound_plan_changes;
DROP TABLE outbound_pending_items;
DROP TABLE outbound_trip_lines;
DROP TABLE outbound_trip_vehicle_changes;
DROP TABLE outbound_trips;

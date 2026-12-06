-- 053 (P5-1) 趟次、计划变更、行余量与 006 待归行。
-- 本迁移只加业务结构、回填与索引；不改库存键/桶键/stock_journal/报表读模型。
-- 一趟只生成一条发货记录；确认前趟次/待归行/草稿均不写库存。
SET SESSION lock_wait_timeout=5;

-- A 趟次：一张出库单多趟，同一单同一时刻最多一个 loading/weight_pending。
CREATE TABLE outbound_trips (
  id CHAR(36) PRIMARY KEY,
  order_id VARCHAR(80) NOT NULL,
  trip_no INT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'loading',
  vehicle_no VARCHAR(100) NOT NULL,
  vehicle_id CHAR(36) NULL,
  business_date DATE NULL,
  opened_by VARCHAR(80) NOT NULL,
  opened_at DATETIME(3) NOT NULL,
  closed_by VARCHAR(80) NULL,
  closed_at DATETIME(3) NULL,
  cancel_reason VARCHAR(500) NULL,
  memo VARCHAR(500) NULL,
  active_order_id VARCHAR(80) GENERATED ALWAYS AS
    (CASE WHEN status IN ('loading','weight_pending') THEN order_id ELSE NULL END) STORED,
  UNIQUE KEY p51_trip_order_no(order_id,trip_no),
  UNIQUE KEY p51_trip_one_active(active_order_id),
  KEY p51_trip_order_status(order_id,status),
  KEY p51_trip_vehicle_date(vehicle_no,business_date),
  CONSTRAINT p51_trip_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT p51_trip_vehicle_fk FOREIGN KEY(vehicle_id) REFERENCES master_vehicles(id) ON DELETE RESTRICT,
  CONSTRAINT p51_trip_opened_fk FOREIGN KEY(opened_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT p51_trip_closed_fk FOREIGN KEY(closed_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT p51_trip_status_chk CHECK(status IN ('loading','weight_pending','confirmed','cancelled')),
  CONSTRAINT p51_trip_cancel_chk CHECK(status<>'cancelled' OR cancel_reason IS NOT NULL),
  CONSTRAINT p51_trip_closed_chk CHECK(status<>'confirmed' OR (closed_at IS NOT NULL AND business_date IS NOT NULL))
) ENGINE=InnoDB;

-- B 当前趟逐行草稿：服务端保存「待补重量」，不写库存。
CREATE TABLE outbound_trip_lines (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  trip_id CHAR(36) NOT NULL,
  order_id VARCHAR(80) NOT NULL,
  line_id VARCHAR(80) NOT NULL,
  disposition VARCHAR(16) NOT NULL DEFAULT 'unrecorded',
  packages INT NULL,
  weight_grams BIGINT NULL,
  not_shipped_reason VARCHAR(500) NULL,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY p51_trip_line_once(trip_id,line_id),
  KEY p51_trip_line_order(order_id,line_id),
  CONSTRAINT p51_trip_line_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT,
  CONSTRAINT p51_trip_line_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT p51_trip_line_line_fk FOREIGN KEY(line_id) REFERENCES outbound_lines(id) ON DELETE RESTRICT,
  CONSTRAINT p51_trip_line_user_fk FOREIGN KEY(updated_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT p51_trip_line_disposition_chk CHECK(disposition IN ('unrecorded','weight_pending','shipped','not_shipped')),
  CONSTRAINT p51_trip_line_shipped_chk CHECK(disposition<>'shipped' OR (packages IS NOT NULL AND weight_grams IS NOT NULL)),
  CONSTRAINT p51_trip_line_not_shipped_chk CHECK(disposition<>'not_shipped' OR
    ((packages IS NULL OR packages=0) AND (weight_grams IS NULL OR weight_grams=0))),
  CONSTRAINT p51_trip_line_pending_chk CHECK(disposition<>'weight_pending' OR
    (packages IS NOT NULL OR weight_grams IS NOT NULL)),
  CONSTRAINT p51_trip_line_qty_chk CHECK((packages IS NULL OR packages>=0)
    AND (weight_grams IS NULL OR (weight_grams>=0 AND MOD(weight_grams,100)=0)))
) ENGINE=InnoDB;

-- C 006 待归行：未进正式计划的实物暂存，按单/趟/货主隔离。
CREATE TABLE outbound_pending_items (
  id CHAR(36) PRIMARY KEY,
  order_id VARCHAR(80) NOT NULL,
  trip_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  product_name_snapshot VARCHAR(200) NOT NULL,
  product_model_snapshot VARCHAR(200) NULL,
  measure_mode VARCHAR(16) NOT NULL,
  batch_id CHAR(36) NULL,
  batch_no VARCHAR(64) NULL,
  grade VARCHAR(32) NULL,
  barcode VARCHAR(80) NULL,
  unit_weight_grams INT UNSIGNED NOT NULL,
  pieces INT UNSIGNED NOT NULL DEFAULT 1,
  weight_grams BIGINT UNSIGNED NOT NULL,
  client_key VARCHAR(80) NULL,
  scan_fact_id CHAR(36) NULL,
  source VARCHAR(10) NOT NULL,
  entry_method VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  assigned_line_id VARCHAR(80) NULL,
  assigned_by VARCHAR(80) NULL,
  assigned_at DATETIME(3) NULL,
  replaces_item_id CHAR(36) NULL,
  replaced_by_item_id CHAR(36) NULL,
  revoked_by VARCHAR(80) NULL,
  revoked_at DATETIME(3) NULL,
  revoke_reason VARCHAR(200) NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY p51_pending_client(trip_id,client_key),
  UNIQUE KEY p51_pending_fact(trip_id,scan_fact_id),
  KEY p51_pending_order_status(order_id,status),
  KEY p51_pending_trip_status(trip_id,status),
  KEY p51_pending_owner_barcode(owner_code,barcode,status),
  KEY p51_pending_line(assigned_line_id),
  CONSTRAINT p51_pending_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT p51_pending_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT,
  CONSTRAINT p51_pending_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT p51_pending_product_fk FOREIGN KEY(product_code) REFERENCES master_products(code) ON DELETE RESTRICT,
  CONSTRAINT p51_pending_line_fk FOREIGN KEY(assigned_line_id) REFERENCES outbound_lines(id) ON DELETE RESTRICT,
  CONSTRAINT p51_pending_measure_chk CHECK(measure_mode IN ('package_tonne','piece_weight')),
  CONSTRAINT p51_pending_status_chk CHECK(status IN ('pending','assigned','revoked')),
  CONSTRAINT p51_pending_source_chk CHECK(source IN ('web','pda','miniapp')),
  CONSTRAINT p51_pending_entry_chk CHECK(entry_method IN ('scan','manual','select')),
  CONSTRAINT p51_pending_weight_chk CHECK(unit_weight_grams>0 AND MOD(unit_weight_grams,100)=0
    AND pieces>0 AND weight_grams>0 AND MOD(weight_grams,100)=0),
  CONSTRAINT p51_pending_assign_chk CHECK(status<>'assigned' OR
    (assigned_line_id IS NOT NULL AND assigned_by IS NOT NULL AND assigned_at IS NOT NULL))
) ENGINE=InnoDB;

-- D 计划变更头/行：一次保存全成或全不成。
CREATE TABLE outbound_plan_changes (
  id CHAR(36) PRIMARY KEY,
  order_id VARCHAR(80) NOT NULL,
  change_no INT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  base_revision INT UNSIGNED NOT NULL,
  actor VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY p51_change_order_no(order_id,change_no),
  KEY p51_change_order_created(order_id,created_at),
  CONSTRAINT p51_change_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT p51_change_actor_fk FOREIGN KEY(actor) REFERENCES owner(username) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE outbound_plan_change_lines (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  change_id CHAR(36) NOT NULL,
  operation VARCHAR(24) NOT NULL,
  line_id VARCHAR(80) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  before_packages INT UNSIGNED NULL,
  before_weight_grams BIGINT UNSIGNED NULL,
  after_packages INT UNSIGNED NULL,
  after_weight_grams BIGINT UNSIGNED NULL,
  cancelled_packages INT UNSIGNED NULL,
  cancelled_weight_grams BIGINT UNSIGNED NULL,
  line_reason VARCHAR(500) NULL,
  UNIQUE KEY p51_change_line_once(change_id,line_id),
  KEY p51_change_line_order(line_id),
  CONSTRAINT p51_change_line_change_fk FOREIGN KEY(change_id) REFERENCES outbound_plan_changes(id) ON DELETE RESTRICT,
  CONSTRAINT p51_change_line_line_fk FOREIGN KEY(line_id) REFERENCES outbound_lines(id) ON DELETE RESTRICT,
  CONSTRAINT p51_change_line_op_chk CHECK(operation IN ('add_line','increase_line','decrease_line','end_pending')),
  CONSTRAINT p51_change_line_qty_chk CHECK(
    (operation IN ('add_line','increase_line','decrease_line')
      AND after_packages IS NOT NULL AND after_weight_grams IS NOT NULL)
    OR (operation='end_pending' AND cancelled_packages IS NOT NULL AND cancelled_weight_grams IS NOT NULL))
) ENGINE=InnoDB;

-- E 行结束待发：逐行取消证据，不改计划原值、不写库存。
CREATE TABLE outbound_line_closures (
  id CHAR(36) PRIMARY KEY,
  order_id VARCHAR(80) NOT NULL,
  line_id VARCHAR(80) NOT NULL,
  plan_change_id CHAR(36) NULL,
  cancelled_packages INT UNSIGNED NOT NULL,
  cancelled_weight_grams BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  closed_by VARCHAR(80) NOT NULL,
  closed_at DATETIME(3) NOT NULL,
  UNIQUE KEY p51_closure_line_once(line_id),
  KEY p51_closure_order(order_id),
  CONSTRAINT p51_closure_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT p51_closure_line_fk FOREIGN KEY(line_id) REFERENCES outbound_lines(id) ON DELETE RESTRICT,
  CONSTRAINT p51_closure_change_fk FOREIGN KEY(plan_change_id) REFERENCES outbound_plan_changes(id) ON DELETE RESTRICT,
  CONSTRAINT p51_closure_user_fk FOREIGN KEY(closed_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT p51_closure_qty_chk CHECK(cancelled_packages>0 OR cancelled_weight_grams>0)
) ENGINE=InnoDB;

-- F 空车换车记录：旧车号保留。
CREATE TABLE outbound_trip_vehicle_changes (
  id CHAR(36) PRIMARY KEY,
  trip_id CHAR(36) NOT NULL,
  order_id VARCHAR(80) NOT NULL,
  old_vehicle_no VARCHAR(100) NOT NULL,
  new_vehicle_no VARCHAR(100) NOT NULL,
  old_vehicle_id CHAR(36) NULL,
  new_vehicle_id CHAR(36) NULL,
  reason VARCHAR(500) NULL,
  changed_by VARCHAR(80) NOT NULL,
  changed_at DATETIME(3) NOT NULL,
  KEY p51_vehicle_change_trip(trip_id,changed_at),
  CONSTRAINT p51_vehicle_change_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT,
  CONSTRAINT p51_vehicle_change_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT p51_vehicle_change_user_fk FOREIGN KEY(changed_by) REFERENCES owner(username) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- G 发货记录回填趟次：一趟一条。
ALTER TABLE outbound_shipments ADD COLUMN trip_id CHAR(36) NULL AFTER order_id;
INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,business_date,opened_by,opened_at,closed_by,closed_at)
SELECT UUID(),s.order_id,s.seq,'confirmed',s.vehicle_no,s.business_date,s.operator,s.shipped_at,s.operator,s.shipped_at
FROM outbound_shipments s;
UPDATE outbound_shipments s JOIN outbound_trips t
  ON t.order_id=s.order_id AND t.trip_no=s.seq AND t.status='confirmed'
SET s.trip_id=t.id;
ALTER TABLE outbound_shipments
  MODIFY COLUMN trip_id CHAR(36) NOT NULL,
  ADD UNIQUE KEY p51_shipment_trip_once(trip_id),
  ADD CONSTRAINT p51_shipment_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT;

-- H 作业会话/扫码事实关联；历史保持 NULL，新数据由 API 写入。
ALTER TABLE outbound_work_sessions ADD COLUMN trip_id CHAR(36) NULL AFTER order_id,
  ADD KEY p51_work_session_trip(trip_id),
  ADD CONSTRAINT p51_work_session_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT;
ALTER TABLE scan_facts ADD COLUMN trip_id CHAR(36) NULL AFTER plan_id,
  ADD KEY p51_fact_trip(plan_id,trip_id),
  ADD CONSTRAINT p51_fact_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT;
ALTER TABLE outbound_work_items ADD KEY p51_work_item_owner_barcode(barcode,owner_code,status);
ALTER TABLE outbound_lines
  ADD COLUMN origin VARCHAR(16) NOT NULL DEFAULT 'plan' AFTER line_position,
  ADD COLUMN added_change_id CHAR(36) NULL AFTER origin,
  ADD CONSTRAINT p51_line_origin_chk CHECK(origin IN ('plan','added')),
  ADD CONSTRAINT p51_line_added_fk FOREIGN KEY(added_change_id) REFERENCES outbound_plan_changes(id) ON DELETE RESTRICT,
  ADD CONSTRAINT p51_line_added_chk CHECK(origin='added' OR added_change_id IS NULL);

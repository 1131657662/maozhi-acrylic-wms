-- 043 (P4-1) Web 出库作业清单：作业会话 / 作业项 / 作业事件（三端共用）。
-- 本迁移只建清单模型：作业项不参与库存聚合、不写 stock_journal、不改出库确认口径；
-- 出库确认（P4-4）仍只认 Web 人工实发的实发数量。
-- 作业会话按「出库单 + 作业次」唯一：同一出库计划可分次作业，历史清单保留。
-- 作业项快照单据行/货主/商品/批次/等级，主数据改名不回写历史清单。
-- 条码原文入库（保留前导零）；无条码时记录具体单件净重（100 克整数倍）与件数。
-- scan_fact_id 是端侧上传的原始扫码 UUID：同会话内只要有该 UUID 的作业项（含已撤回/已替换），
-- 重传不得再生成有效项；链接到真实 scan_facts 行时，撤回/替换同时写
-- scan_facts.revoked_at/revoked_by（复用既有撤回人/时间，不新建另一套撤销事实）。
SET SESSION lock_wait_timeout=5;

CREATE TABLE outbound_work_sessions (
  id CHAR(36) PRIMARY KEY,
  order_id VARCHAR(80) NOT NULL,
  attempt_no INT UNSIGNED NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'open',
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  closed_by VARCHAR(80) NULL,
  closed_at DATETIME(3) NULL,
  UNIQUE KEY work_session_order_attempt(order_id,attempt_no),
  KEY work_session_order_status(order_id,status),
  CONSTRAINT work_session_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT work_session_status_chk CHECK(status IN ('open','closed'))
) ENGINE=InnoDB;

CREATE TABLE outbound_work_items (
  id CHAR(36) PRIMARY KEY,
  session_id CHAR(36) NOT NULL,
  order_id VARCHAR(80) NOT NULL,
  line_id VARCHAR(80) NOT NULL,
  line_no INT UNSIGNED NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  owner_name VARCHAR(200) NULL,
  product_code VARCHAR(80) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  product_model VARCHAR(200) NULL,
  batch_id CHAR(36) NULL,
  batch_no VARCHAR(64) NULL,
  grade VARCHAR(32) NULL,
  barcode VARCHAR(80) NULL,
  unit_weight_grams INT UNSIGNED NOT NULL,
  piece_count INT UNSIGNED NOT NULL DEFAULT 1,
  weight_source VARCHAR(16) NOT NULL,
  catalog_version INT NULL,
  catalog_weight_grams INT UNSIGNED NULL,
  scan_fact_id CHAR(36) NULL,
  source VARCHAR(10) NOT NULL,
  entry_method VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  sync_status VARCHAR(16) NOT NULL DEFAULT 'uploaded',
  replaces_item_id CHAR(36) NULL,
  replaced_by_item_id CHAR(36) NULL,
  client_key VARCHAR(80) NULL,
  revoke_reason VARCHAR(200) NULL,
  recorded_by VARCHAR(80) NOT NULL,
  recorded_at DATETIME(3) NOT NULL,
  ended_by VARCHAR(80) NULL,
  ended_at DATETIME(3) NULL,
  UNIQUE KEY work_item_client(session_id,client_key),
  UNIQUE KEY work_item_fact(session_id,scan_fact_id),
  KEY work_item_session_status(session_id,status),
  KEY work_item_order(order_id),
  KEY work_item_line(line_id),
  KEY work_item_barcode(session_id,barcode),
  CONSTRAINT work_item_session_fk FOREIGN KEY(session_id) REFERENCES outbound_work_sessions(id) ON DELETE RESTRICT,
  CONSTRAINT work_item_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT work_item_line_fk FOREIGN KEY(line_id) REFERENCES outbound_lines(id) ON DELETE RESTRICT,
  CONSTRAINT work_item_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT work_item_status_chk CHECK(status IN ('active','revoked','replaced')),
  CONSTRAINT work_item_sync_chk CHECK(sync_status IN ('local','pending','uploaded')),
  CONSTRAINT work_item_source_chk CHECK(source IN ('web','pda','miniapp')),
  CONSTRAINT work_item_entry_chk CHECK(entry_method IN ('scan','manual','select')),
  CONSTRAINT work_item_weight_source_chk CHECK(weight_source IN ('catalog','line','manual')),
  CONSTRAINT work_item_weight_chk CHECK(unit_weight_grams > 0 AND MOD(unit_weight_grams,100)=0),
  CONSTRAINT work_item_count_chk CHECK(piece_count > 0 AND (barcode IS NULL OR piece_count=1)),
  CONSTRAINT work_item_grade_batch_chk CHECK(batch_id IS NOT NULL OR batch_no IS NOT NULL OR grade IS NULL),
  CONSTRAINT work_item_scan_barcode_chk CHECK(scan_fact_id IS NULL OR barcode IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE outbound_work_events (
  id CHAR(36) PRIMARY KEY,
  session_id CHAR(36) NOT NULL,
  order_id VARCHAR(80) NOT NULL,
  item_id CHAR(36) NULL,
  action VARCHAR(32) NOT NULL,
  actor VARCHAR(80) NOT NULL,
  channel VARCHAR(10) NOT NULL,
  detail_json JSON NULL,
  created_at DATETIME(3) NOT NULL,
  KEY work_event_session(session_id,created_at),
  KEY work_event_order(order_id,created_at),
  CONSTRAINT work_event_session_fk FOREIGN KEY(session_id) REFERENCES outbound_work_sessions(id) ON DELETE RESTRICT,
  CONSTRAINT work_event_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT work_event_channel_chk CHECK(channel IN ('web','pda','miniapp'))
) ENGINE=InnoDB;

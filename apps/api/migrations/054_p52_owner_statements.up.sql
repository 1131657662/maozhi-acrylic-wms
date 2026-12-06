-- 054 (P5-2) 货主月单：文档/版本/行/差额 + 趟级业务日期更正链。
-- 本迁移只新增月单快照结构与更正链，不改库存键/桶键/stock_journal 结构/既有报表默认口径。
-- 月单生成/重印只读业务事实，不写库存/流水/发货/单据。
SET SESSION lock_wait_timeout=5;

-- A 月单文档身份（一货主一业务月一行；单号跨版本稳定）
CREATE TABLE monthly_statement_documents (
  id CHAR(36) PRIMARY KEY,
  statement_no VARCHAR(32) NOT NULL,
  period CHAR(7) NOT NULL,
  owner_seq INT UNSIGNED NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  created_by VARCHAR(80) NOT NULL,
  UNIQUE KEY p52_doc_no(statement_no),
  UNIQUE KEY p52_doc_seq(period, owner_seq),
  UNIQUE KEY p52_doc_owner_period(owner_code, period),
  KEY p52_doc_list(period, owner_code),
  CONSTRAINT p52_doc_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT p52_doc_user_fk FOREIGN KEY(created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT p52_doc_period_chk CHECK(period REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  CONSTRAINT p52_doc_seq_chk CHECK(owner_seq >= 1)
) ENGINE=InnoDB;

-- B 月单版本头（一文档多版本；原版不可改）
CREATE TABLE monthly_statements (
  id CHAR(36) PRIMARY KEY,
  document_id CHAR(36) NOT NULL,
  version INT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'original',
  supersedes_statement_id CHAR(36) NULL,
  supersedes_version INT UNSIGNED NULL,
  owner_name_snapshot VARCHAR(200) NOT NULL,
  reason VARCHAR(500) NULL,
  generated_at DATETIME(3) NOT NULL,
  generated_by VARCHAR(80) NOT NULL,
  generated_by_name VARCHAR(200) NOT NULL,
  line_count INT UNSIGNED NOT NULL DEFAULT 0,
  total_inbound_packages INT NOT NULL DEFAULT 0,
  total_inbound_weight_tonnes DECIMAL(14,4) NOT NULL DEFAULT 0,
  total_outbound_packages INT NOT NULL DEFAULT 0,
  total_outbound_weight_tonnes DECIMAL(14,4) NOT NULL DEFAULT 0,
  opening_packages INT NULL,
  opening_weight_tonnes DECIMAL(14,4) NULL,
  closing_packages INT NULL,
  closing_weight_tonnes DECIMAL(14,4) NULL,
  unattributed_count INT UNSIGNED NOT NULL DEFAULT 0,
  warnings_json JSON NULL,
  UNIQUE KEY p52_statement_version(document_id, version),
  KEY p52_statement_list(document_id, version DESC),
  CONSTRAINT p52_statement_doc_fk FOREIGN KEY(document_id) REFERENCES monthly_statement_documents(id) ON DELETE RESTRICT,
  CONSTRAINT p52_statement_user_fk FOREIGN KEY(generated_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT p52_statement_supersedes_fk FOREIGN KEY(supersedes_statement_id) REFERENCES monthly_statements(id) ON DELETE RESTRICT,
  CONSTRAINT p52_statement_status_chk CHECK(status IN ('original','correction')),
  CONSTRAINT p52_statement_version_chk CHECK(version >= 1),
  CONSTRAINT p52_statement_original_chk CHECK(status <> 'original' OR (version=1 AND supersedes_statement_id IS NULL AND reason IS NULL)),
  CONSTRAINT p52_statement_correction_chk CHECK(status <> 'correction' OR (version>1 AND supersedes_statement_id IS NOT NULL AND CHAR_LENGTH(TRIM(reason))>=2))
) ENGINE=InnoDB;

-- C 月单事实/更正行快照（入库/出库方向，显示名快照）
CREATE TABLE monthly_statement_lines (
  id CHAR(36) PRIMARY KEY,
  statement_id CHAR(36) NOT NULL,
  line_no INT UNSIGNED NOT NULL,
  direction VARCHAR(8) NOT NULL,
  line_kind VARCHAR(12) NOT NULL,
  source_kind VARCHAR(24) NOT NULL,
  source_id VARCHAR(80) NOT NULL,
  source_no VARCHAR(100) NOT NULL,
  document_no VARCHAR(100) NOT NULL,
  trip_id CHAR(36) NULL,
  trip_no INT UNSIGNED NULL,
  business_date DATE NOT NULL,
  vehicle_no VARCHAR(100) NULL,
  customer_name VARCHAR(200) NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  warehouse_name VARCHAR(200) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  product_model VARCHAR(200) NULL,
  batch_no VARCHAR(64) NULL,
  grade VARCHAR(32) NULL,
  packages INT NOT NULL,
  weight_tonnes DECIMAL(14,4) NOT NULL,
  reason VARCHAR(500) NULL,
  UNIQUE KEY p52_line_no(statement_id, line_no),
  KEY p52_line_direction(statement_id, direction, business_date, line_no),
  CONSTRAINT p52_line_statement_fk FOREIGN KEY(statement_id) REFERENCES monthly_statements(id) ON DELETE RESTRICT,
  CONSTRAINT p52_line_direction_chk CHECK(direction IN ('inbound','outbound')),
  CONSTRAINT p52_line_kind_chk CHECK(line_kind IN ('fact','correction')),
  CONSTRAINT p52_line_source_chk CHECK(source_kind IN ('outbound_trip','inbound_receipt','outbound_correction','inbound_correction')),
  CONSTRAINT p52_line_qty_chk CHECK((line_kind='fact' AND packages>=0 AND weight_tonnes>=0)
    OR (line_kind='correction' AND (packages<>0 OR weight_tonnes<>0)))
) ENGINE=InnoDB;

-- D 更正版差额区（只增不改）
CREATE TABLE monthly_statement_changes (
  id CHAR(36) PRIMARY KEY,
  statement_id CHAR(36) NOT NULL,
  change_no INT UNSIGNED NOT NULL,
  change_kind VARCHAR(8) NOT NULL,
  direction VARCHAR(8) NOT NULL,
  source_kind VARCHAR(24) NOT NULL,
  source_id VARCHAR(80) NOT NULL,
  source_no VARCHAR(100) NOT NULL,
  document_no VARCHAR(100) NOT NULL,
  trip_no INT UNSIGNED NULL,
  business_date DATE NOT NULL,
  packages_before INT NOT NULL DEFAULT 0,
  tonnes_before DECIMAL(14,4) NOT NULL DEFAULT 0,
  packages_after INT NOT NULL DEFAULT 0,
  tonnes_after DECIMAL(14,4) NOT NULL DEFAULT 0,
  packages_delta INT NOT NULL DEFAULT 0,
  tonnes_delta DECIMAL(14,4) NOT NULL DEFAULT 0,
  reason VARCHAR(500) NOT NULL,
  UNIQUE KEY p52_change_no(statement_id, change_no),
  CONSTRAINT p52_change_statement_fk FOREIGN KEY(statement_id) REFERENCES monthly_statements(id) ON DELETE RESTRICT,
  CONSTRAINT p52_change_kind_chk CHECK(change_kind IN ('added','removed','changed')),
  CONSTRAINT p52_change_direction_chk CHECK(direction IN ('inbound','outbound'))
) ENGINE=InnoDB;

-- E 趟级业务日期更正链（只增不改；多趟整单更正由 API 422 拦截）
CREATE TABLE outbound_trip_date_corrections (
  id CHAR(36) PRIMARY KEY,
  trip_id CHAR(36) NOT NULL,
  order_id VARCHAR(80) NOT NULL,
  seq INT UNSIGNED NOT NULL,
  before_date DATE NOT NULL,
  after_date DATE NOT NULL,
  reason VARCHAR(500) NOT NULL,
  actor VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY p52_trip_correction_seq(trip_id, seq),
  KEY p52_trip_correction_order(order_id, created_at),
  CONSTRAINT p52_trip_correction_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT,
  CONSTRAINT p52_trip_correction_order_fk FOREIGN KEY(order_id) REFERENCES outbound_orders(id) ON DELETE RESTRICT,
  CONSTRAINT p52_trip_correction_user_fk FOREIGN KEY(actor) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT p52_trip_correction_reason_chk CHECK(CHAR_LENGTH(TRIM(reason))>=2),
  CONSTRAINT p52_trip_correction_date_chk CHECK(after_date>=DATE('2000-01-01'))
) ENGINE=InnoDB;

-- 原版/版本/行/差额均为历史证据，数据库层禁止改写与删除（重印只读快照）。
CREATE TRIGGER p52_doc_no_update BEFORE UPDATE ON monthly_statement_documents
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Statement documents are immutable';
CREATE TRIGGER p52_doc_no_delete BEFORE DELETE ON monthly_statement_documents
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Statement documents are immutable';
CREATE TRIGGER p52_statement_no_update BEFORE UPDATE ON monthly_statements
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Statement versions are immutable';
CREATE TRIGGER p52_statement_no_delete BEFORE DELETE ON monthly_statements
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Statement versions are immutable';
CREATE TRIGGER p52_line_no_update BEFORE UPDATE ON monthly_statement_lines
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Statement lines are immutable';
CREATE TRIGGER p52_line_no_delete BEFORE DELETE ON monthly_statement_lines
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Statement lines are immutable';
CREATE TRIGGER p52_change_no_update BEFORE UPDATE ON monthly_statement_changes
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Statement changes are immutable';
CREATE TRIGGER p52_change_no_delete BEFORE DELETE ON monthly_statement_changes
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Statement changes are immutable';
CREATE TRIGGER p52_trip_correction_no_update BEFORE UPDATE ON outbound_trip_date_corrections
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Trip date corrections are immutable';
CREATE TRIGGER p52_trip_correction_no_delete BEFORE DELETE ON outbound_trip_date_corrections
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Trip date corrections are immutable';

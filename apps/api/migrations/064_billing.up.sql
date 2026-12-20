-- 064 计费：唯一迁移。只新增计费表/约束与出库趟次实际柜型列；不改库存、单据、流水、月单、打印数据，不回填历史柜型。
SET SESSION lock_wait_timeout=5;

ALTER TABLE outbound_trips
  ADD COLUMN container_type VARCHAR(16) NULL AFTER container_no,
  ADD CONSTRAINT outbound_trips_container_type_chk CHECK(container_type IS NULL OR container_type IN ('large','small'));

-- B9 打印任务子项类型扩展：只扩展现有 CHECK 值域以承载计费账单独立任务类型，不改打印表其它结构/数据。
ALTER TABLE print_job_items
  DROP CHECK print_job_item_type_chk,
  ADD CONSTRAINT print_job_item_type_chk CHECK(item_type IN ('inbound','outbound','outbound_trip','outbound_task','report','statement','billing_statement'));

CREATE TABLE billing_number_sequences (
  kind VARCHAR(24) PRIMARY KEY,
  last_no INT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE billing_owner_settings (
  owner_code VARCHAR(80) PRIMARY KEY,
  default_algorithm VARCHAR(16) NOT NULL DEFAULT 'tonnage',
  rounding_precision TINYINT UNSIGNED NOT NULL DEFAULT 2,
  rounding_scope VARCHAR(16) NOT NULL DEFAULT 'split',
  container_pricing_mode VARCHAR(24) NOT NULL DEFAULT 'uniform',
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT billing_owner_settings_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT billing_owner_settings_algorithm_chk CHECK(default_algorithm IN ('tonnage','model')),
  CONSTRAINT billing_owner_settings_precision_chk CHECK(rounding_precision IN (0,1,2)),
  CONSTRAINT billing_owner_settings_scope_chk CHECK(rounding_scope IN ('split','merge')),
  CONSTRAINT billing_owner_settings_container_chk CHECK(container_pricing_mode IN ('uniform','follow_warehouse'))
) ENGINE=InnoDB;

CREATE TABLE billing_owner_warehouse_priorities (
  owner_code VARCHAR(80) NOT NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  priority_no INT UNSIGNED NOT NULL,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(owner_code,warehouse_code),
  UNIQUE KEY billing_priority_no_uq(owner_code,priority_no),
  CONSTRAINT billing_priority_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT billing_priority_warehouse_fk FOREIGN KEY(warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT billing_priority_no_chk CHECK(priority_no > 0)
) ENGINE=InnoDB;

CREATE TABLE billing_package_agreements (
  id CHAR(36) PRIMARY KEY,
  owner_code VARCHAR(80) NOT NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  start_month CHAR(7) NOT NULL,
  end_month CHAR(7) NOT NULL,
  rent_method VARCHAR(24) NOT NULL,
  monthly_rent DECIMAL(18,2) NULL,
  area DECIMAL(18,4) NULL,
  unit_price DECIMAL(18,6) NULL,
  rent_disposition VARCHAR(16) NOT NULL,
  check_date DATE NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT billing_agreement_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT billing_agreement_warehouse_fk FOREIGN KEY(warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT billing_agreement_months_chk CHECK(end_month >= start_month),
  CONSTRAINT billing_agreement_method_chk CHECK(
    (rent_method='fixed_monthly' AND area IS NULL AND unit_price IS NULL AND monthly_rent IS NOT NULL
      AND monthly_rent >= 0)
    OR (rent_method='area_unit_price' AND monthly_rent IS NULL AND area IS NOT NULL AND area >= 0
      AND unit_price IS NOT NULL AND unit_price >= 0)
  ),
  CONSTRAINT billing_agreement_disposition_chk CHECK(rent_disposition IN ('on_statement','separate')),
  CONSTRAINT billing_agreement_enabled_chk CHECK(enabled IN (0,1)),
  INDEX billing_agreement_scope(owner_code,warehouse_code,enabled,start_month,end_month)
) ENGINE=InnoDB;

CREATE TABLE billing_price_versions (
  id CHAR(36) PRIMARY KEY,
  owner_code VARCHAR(80) NOT NULL,
  warehouse_code VARCHAR(80) NULL,
  fee_type VARCHAR(32) NOT NULL,
  applies_category VARCHAR(80) NULL,
  applies_model VARCHAR(200) NULL,
  unit VARCHAR(32) NOT NULL,
  unit_price DECIMAL(18,6) NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  zero_price_reason VARCHAR(500) NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT billing_price_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT billing_price_warehouse_fk FOREIGN KEY(warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT billing_price_fee_chk CHECK(fee_type IN ('storage_ton_day','inbound_handling','outbound_handling','container_large','container_small')),
  CONSTRAINT billing_price_nonneg_chk CHECK(unit_price >= 0),
  CONSTRAINT billing_price_zero_chk CHECK(unit_price > 0 OR (zero_price_reason IS NOT NULL AND CHAR_LENGTH(TRIM(zero_price_reason)) > 0)),
  CONSTRAINT billing_price_dates_chk CHECK(effective_to IS NULL OR effective_to >= effective_from),
  CONSTRAINT billing_price_enabled_chk CHECK(enabled IN (0,1)),
  INDEX billing_price_lookup(owner_code,fee_type,enabled,effective_from,effective_to)
) ENGINE=InnoDB;

CREATE TABLE billing_surcharge_items (
  id CHAR(36) PRIMARY KEY,
  owner_code VARCHAR(80) NOT NULL,
  name VARCHAR(200) NOT NULL,
  method VARCHAR(32) NOT NULL,
  unit VARCHAR(32) NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY billing_surcharge_owner_name_uq(owner_code,name),
  CONSTRAINT billing_surcharge_item_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT billing_surcharge_item_method_chk CHECK(method IN ('fixed_amount','quantity_times_unit_price')),
  CONSTRAINT billing_surcharge_item_unit_chk CHECK(method='fixed_amount' OR (unit IS NOT NULL AND CHAR_LENGTH(TRIM(unit)) > 0)),
  CONSTRAINT billing_surcharge_item_enabled_chk CHECK(enabled IN (0,1))
) ENGINE=InnoDB;

CREATE TABLE billing_surcharge_prices (
  id CHAR(36) PRIMARY KEY,
  item_id CHAR(36) NOT NULL,
  warehouse_code VARCHAR(80) NULL,
  unit_price DECIMAL(18,6) NULL,
  fixed_amount DECIMAL(18,2) NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT billing_surcharge_price_item_fk FOREIGN KEY(item_id) REFERENCES billing_surcharge_items(id) ON DELETE RESTRICT,
  CONSTRAINT billing_surcharge_price_warehouse_fk FOREIGN KEY(warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT billing_surcharge_price_value_chk CHECK(
    (unit_price IS NOT NULL AND unit_price >= 0 AND fixed_amount IS NULL)
    OR (fixed_amount IS NOT NULL AND fixed_amount >= 0 AND unit_price IS NULL)),
  CONSTRAINT billing_surcharge_price_dates_chk CHECK(effective_to IS NULL OR effective_to >= effective_from),
  CONSTRAINT billing_surcharge_price_enabled_chk CHECK(enabled IN (0,1)),
  INDEX billing_surcharge_price_lookup(item_id,warehouse_code,enabled,effective_from,effective_to)
) ENGINE=InnoDB;

CREATE TABLE billing_warehouse_month_rules (
  id CHAR(36) PRIMARY KEY,
  owner_code VARCHAR(80) NOT NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  month CHAR(7) NOT NULL,
  mode VARCHAR(16) NOT NULL,
  package_agreement_id CHAR(36) NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY billing_warehouse_month_uq(owner_code,warehouse_code,month),
  CONSTRAINT billing_month_rule_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT billing_month_rule_warehouse_fk FOREIGN KEY(warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT billing_month_rule_agreement_fk FOREIGN KEY(package_agreement_id) REFERENCES billing_package_agreements(id) ON DELETE RESTRICT,
  CONSTRAINT billing_month_rule_mode_chk CHECK(mode IN ('ton_day','package')),
  CONSTRAINT billing_month_rule_pkg_chk CHECK((mode='package' AND package_agreement_id IS NOT NULL) OR (mode='ton_day' AND package_agreement_id IS NULL))
) ENGINE=InnoDB;

CREATE TABLE billing_opening_baselines (
  id CHAR(36) PRIMARY KEY,
  owner_code VARCHAR(80) NOT NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  effective_from DATE NOT NULL,
  version_no INT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'draft',
  supersedes_id CHAR(36) NULL,
  supersede_reason VARCHAR(500) NULL,
  source_description VARCHAR(500) NOT NULL,
  difference_reason VARCHAR(1000) NULL,
  confirmed_hash CHAR(64) NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  confirmed_by VARCHAR(80) NULL,
  confirmed_at DATETIME(3) NULL,
  confirmed_key VARCHAR(200) GENERATED ALWAYS AS (IF(status='confirmed',CONCAT(owner_code,'|',warehouse_code),NULL)) STORED,
  draft_key VARCHAR(200) GENERATED ALWAYS AS (IF(status='draft',CONCAT(owner_code,'|',warehouse_code),NULL)) STORED,
  UNIQUE KEY billing_baseline_confirmed_uq(confirmed_key),
  UNIQUE KEY billing_baseline_draft_uq(draft_key),
  UNIQUE KEY billing_baseline_version_uq(owner_code,warehouse_code,version_no),
  CONSTRAINT billing_baseline_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT billing_baseline_warehouse_fk FOREIGN KEY(warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT billing_baseline_supersedes_fk FOREIGN KEY(supersedes_id) REFERENCES billing_opening_baselines(id) ON DELETE RESTRICT,
  CONSTRAINT billing_baseline_status_chk CHECK(status IN ('draft','confirmed','superseded')),
  CONSTRAINT billing_baseline_date_chk CHECK(effective_from >= '2027-01-01' AND DAYOFMONTH(effective_from)=1),
  CONSTRAINT billing_baseline_hash_chk CHECK((status='confirmed' AND confirmed_hash IS NOT NULL AND confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL) OR status<>'confirmed'),
  INDEX billing_baseline_scope(owner_code,warehouse_code,status,effective_from)
) ENGINE=InnoDB;

CREATE TABLE billing_opening_baseline_lines (
  baseline_id CHAR(36) NOT NULL,
  product_id CHAR(36) NOT NULL,
  packages INT UNSIGNED NOT NULL,
  weight_tonnes DECIMAL(12,4) NOT NULL,
  PRIMARY KEY(baseline_id,product_id),
  CONSTRAINT billing_baseline_line_baseline_fk FOREIGN KEY(baseline_id) REFERENCES billing_opening_baselines(id) ON DELETE RESTRICT,
  CONSTRAINT billing_baseline_line_product_fk FOREIGN KEY(product_id) REFERENCES master_products(id) ON DELETE RESTRICT,
  CONSTRAINT billing_baseline_line_nonneg_chk CHECK(weight_tonnes >= 0)
) ENGINE=InnoDB;

CREATE TABLE billing_fee_events (
  id CHAR(36) PRIMARY KEY,
  event_no VARCHAR(40) NOT NULL UNIQUE,
  kind VARCHAR(16) NOT NULL DEFAULT 'normal',
  owner_code VARCHAR(80) NOT NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  occurred_on DATE NOT NULL,
  allocation_month CHAR(7) NOT NULL,
  name VARCHAR(200) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  method VARCHAR(32) NOT NULL,
  quantity DECIMAL(18,6) NULL,
  unit VARCHAR(32) NULL,
  unit_price DECIMAL(18,6) NULL,
  receivable DECIMAL(18,2) NULL,
  pricing_state VARCHAR(16) NOT NULL,
  external_note VARCHAR(1000) NULL,
  internal_note VARCHAR(2000) NULL,
  source_type VARCHAR(24) NULL,
  source_document_id VARCHAR(80) NULL,
  source_trip_id CHAR(36) NULL,
  surcharge_item_id CHAR(36) NULL,
  surcharge_price_id CHAR(36) NULL,
  reference_invoice_id CHAR(36) NULL,
  reference_event_id CHAR(36) NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  priced_by VARCHAR(80) NULL,
  priced_at DATETIME(3) NULL,
  CONSTRAINT billing_event_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT billing_event_warehouse_fk FOREIGN KEY(warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT billing_event_trip_fk FOREIGN KEY(source_trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT,
  CONSTRAINT billing_event_item_fk FOREIGN KEY(surcharge_item_id) REFERENCES billing_surcharge_items(id) ON DELETE RESTRICT,
  CONSTRAINT billing_event_price_fk FOREIGN KEY(surcharge_price_id) REFERENCES billing_surcharge_prices(id) ON DELETE RESTRICT,
  CONSTRAINT billing_event_reference_event_fk FOREIGN KEY(reference_event_id) REFERENCES billing_fee_events(id) ON DELETE RESTRICT,
  CONSTRAINT billing_event_kind_chk CHECK(kind IN ('normal','adjustment')),
  CONSTRAINT billing_event_method_chk CHECK(method IN ('fixed_amount','quantity_times_unit_price')),
  CONSTRAINT billing_event_price_chk CHECK((pricing_state='pending_price' AND receivable IS NULL) OR (pricing_state='priced' AND receivable IS NOT NULL)),
  CONSTRAINT billing_event_qty_chk CHECK(method='fixed_amount' OR (quantity IS NOT NULL AND quantity > 0 AND unit IS NOT NULL AND CHAR_LENGTH(TRIM(unit)) > 0)),
  CONSTRAINT billing_event_adjustment_chk CHECK(kind='normal' OR (priced_by IS NOT NULL OR pricing_state='pending_price' OR receivable IS NOT NULL) AND (reference_invoice_id IS NOT NULL OR reference_event_id IS NOT NULL OR source_document_id IS NOT NULL) AND receivable IS NOT NULL AND receivable <> 0),
  CONSTRAINT billing_event_reason_chk CHECK(CHAR_LENGTH(TRIM(reason)) > 0),
  INDEX billing_event_owner_month(owner_code,allocation_month,pricing_state),
  INDEX billing_event_owner_date(owner_code,occurred_on,created_at)
) ENGINE=InnoDB;

CREATE TABLE billing_fee_event_transfers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id CHAR(36) NOT NULL,
  seq INT UNSIGNED NOT NULL,
  from_month CHAR(7) NOT NULL,
  to_month CHAR(7) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  actor VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY billing_transfer_event_seq_uq(event_id,seq),
  CONSTRAINT billing_transfer_event_fk FOREIGN KEY(event_id) REFERENCES billing_fee_events(id) ON DELETE RESTRICT,
  CONSTRAINT billing_transfer_months_chk CHECK(to_month > from_month),
  CONSTRAINT billing_transfer_reason_chk CHECK(CHAR_LENGTH(TRIM(reason)) > 0)
) ENGINE=InnoDB;

CREATE TABLE billing_container_charges (
  id CHAR(36) PRIMARY KEY,
  owner_code VARCHAR(80) NOT NULL,
  business_date DATE NOT NULL,
  normalized_container_no VARCHAR(64) NOT NULL,
  container_type VARCHAR(16) NULL,
  charged_warehouse_code VARCHAR(80) NULL,
  designation_source VARCHAR(16) NULL,
  designated_by VARCHAR(80) NULL,
  designated_at DATETIME(3) NULL,
  reason VARCHAR(500) NULL,
  pricing_mode VARCHAR(24) NOT NULL,
  applied_price DECIMAL(18,6) NULL,
  unit_price DECIMAL(18,6) NULL,
  amount DECIMAL(18,2) NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY billing_container_unit_uq(owner_code,business_date,normalized_container_no),
  CONSTRAINT billing_container_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT billing_container_warehouse_fk FOREIGN KEY(charged_warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT billing_container_type_chk CHECK(container_type IS NULL OR container_type IN ('large','small')),
  CONSTRAINT billing_container_no_chk CHECK(CHAR_LENGTH(TRIM(normalized_container_no)) > 0),
  CONSTRAINT billing_container_source_chk CHECK(designation_source IS NULL OR designation_source IN ('priority','manual'))
) ENGINE=InnoDB;

CREATE TABLE billing_container_charge_trips (
  charge_id CHAR(36) NOT NULL,
  trip_id CHAR(36) NOT NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  weight_grams BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY(charge_id,trip_id),
  CONSTRAINT billing_container_trip_charge_fk FOREIGN KEY(charge_id) REFERENCES billing_container_charges(id) ON DELETE RESTRICT,
  CONSTRAINT billing_container_trip_trip_fk FOREIGN KEY(trip_id) REFERENCES outbound_trips(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE billing_invoices (
  id CHAR(36) PRIMARY KEY,
  invoice_no VARCHAR(40) NOT NULL,
  version_no INT UNSIGNED NOT NULL DEFAULT 1,
  previous_invoice_id CHAR(36) NULL,
  chain_root_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  from_month CHAR(7) NOT NULL,
  to_month CHAR(7) NOT NULL,
  algorithm VARCHAR(16) NOT NULL,
  rounding_precision TINYINT UNSIGNED NOT NULL,
  rounding_scope VARCHAR(16) NOT NULL,
  warehouse_scope_json JSON NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'confirmed',
  confirmed_by VARCHAR(80) NOT NULL,
  confirmed_at DATETIME(3) NOT NULL,
  reason VARCHAR(500) NULL,
  previous_final_receivable DECIMAL(18,2) NULL,
  delta_amount DECIMAL(18,2) NULL,
  final_receivable DECIMAL(18,2) NOT NULL,
  rounding_adjustment DECIMAL(18,2) NOT NULL,
  raw_total_internal DECIMAL(28,10) NOT NULL,
  snapshot_hash CHAR(64) NOT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  active_chain_key VARCHAR(40) GENERATED ALWAYS AS (IF(status='confirmed',invoice_no,NULL)) STORED,
  UNIQUE KEY billing_invoice_no_version_uq(invoice_no,version_no),
  UNIQUE KEY billing_invoice_active_chain_uq(active_chain_key),
  CONSTRAINT billing_invoice_previous_fk FOREIGN KEY(previous_invoice_id) REFERENCES billing_invoices(id) ON DELETE RESTRICT,
  CONSTRAINT billing_invoice_chain_root_fk FOREIGN KEY(chain_root_id) REFERENCES billing_invoices(id) ON DELETE RESTRICT,
  CONSTRAINT billing_invoice_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT billing_invoice_algorithm_chk CHECK(algorithm IN ('tonnage','model')),
  CONSTRAINT billing_invoice_precision_chk CHECK(rounding_precision IN (0,1,2)),
  CONSTRAINT billing_invoice_scope_chk CHECK(rounding_scope IN ('split','merge')),
  CONSTRAINT billing_invoice_status_chk CHECK(status IN ('confirmed','superseded')),
  INDEX billing_invoice_owner_time(owner_code,confirmed_at DESC,id DESC)
) ENGINE=InnoDB;

CREATE TABLE billing_invoice_lines (
  id CHAR(36) PRIMARY KEY,
  invoice_id CHAR(36) NOT NULL,
  line_no INT UNSIGNED NOT NULL,
  line_kind VARCHAR(32) NOT NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  month CHAR(7) NOT NULL,
  product_code VARCHAR(80) NULL,
  product_model VARCHAR(200) NULL,
  fee_item VARCHAR(40) NOT NULL,
  label VARCHAR(200) NOT NULL,
  description VARCHAR(1000) NULL,
  quantity DECIMAL(24,6) NOT NULL,
  unit VARCHAR(32) NOT NULL,
  unit_price DECIMAL(18,6) NULL,
  raw_amount DECIMAL(28,10) NOT NULL,
  display_amount DECIMAL(18,2) NOT NULL,
  source_ref_json JSON NULL,
  sort_no INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY billing_invoice_line_no_uq(invoice_id,line_no),
  CONSTRAINT billing_invoice_line_invoice_fk FOREIGN KEY(invoice_id) REFERENCES billing_invoices(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE billing_invoice_source_links (
  id CHAR(36) PRIMARY KEY,
  invoice_id CHAR(36) NOT NULL,
  invoice_line_id CHAR(36) NULL,
  source_type VARCHAR(32) NOT NULL,
  source_key VARCHAR(255) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  released_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  active_key VARCHAR(320) GENERATED ALWAYS AS (IF(active=1,CONCAT(source_type,':',source_key),NULL)) STORED,
  UNIQUE KEY billing_source_active_uq(active_key),
  CONSTRAINT billing_source_invoice_fk FOREIGN KEY(invoice_id) REFERENCES billing_invoices(id) ON DELETE RESTRICT,
  CONSTRAINT billing_source_line_fk FOREIGN KEY(invoice_line_id) REFERENCES billing_invoice_lines(id) ON DELETE RESTRICT,
  CONSTRAINT billing_source_type_chk CHECK(source_type IN ('warehouse_month','surcharge_event','container_charge')),
  CONSTRAINT billing_source_active_chk CHECK(active IN (0,1))
) ENGINE=InnoDB;

CREATE TABLE billing_invoice_snapshots (
  invoice_id CHAR(36) PRIMARY KEY,
  internal_snapshot_json JSON NOT NULL,
  public_snapshot_json JSON NOT NULL,
  snapshot_hash CHAR(64) NOT NULL,
  template_excel_key VARCHAR(100) NULL,
  template_excel_version VARCHAR(40) NULL,
  template_excel_hash CHAR(64) NULL,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT billing_snapshot_invoice_fk FOREIGN KEY(invoice_id) REFERENCES billing_invoices(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 040 (P3-0d) 月度硬关账：会计期间 + 关账快照（按仓/货主/商品冻结包吨）。
-- 期间 key = YYYY-MM；status 只有 open/closed；version = 成功关账次数 = 最新快照版本。
-- 快照只增不改：重开不删除历史快照，再次关账生成新版本作为重述证据；本迁移不改库存/流水/单据。
SET SESSION lock_wait_timeout=5;

CREATE TABLE IF NOT EXISTS accounting_periods (
  period CHAR(7) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'open',
  closed_at DATETIME(3) NULL,
  closed_by VARCHAR(80) NULL,
  reopened_at DATETIME(3) NULL,
  reopened_by VARCHAR(80) NULL,
  reopen_reason VARCHAR(500) NULL,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(period),
  CONSTRAINT accounting_period_format_ck CHECK(period REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  CONSTRAINT accounting_period_status_ck CHECK(status IN ('open','closed')),
  -- 关账必须有操作时间、操作人与 ≥1 的快照版本；开启状态可以保留上一次关账的版本。
  CONSTRAINT accounting_period_closed_ck CHECK(
    status='open' OR (closed_at IS NOT NULL AND closed_by IS NOT NULL AND version>=1)
  ),
  CONSTRAINT accounting_period_reopen_reason_ck CHECK(reopen_reason IS NULL OR CHAR_LENGTH(TRIM(reopen_reason))>0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS accounting_period_snapshots (
  id CHAR(36) NOT NULL,
  period CHAR(7) NOT NULL,
  snapshot_version INT UNSIGNED NOT NULL,
  snapshot_at DATETIME(3) NOT NULL,
  closed_at DATETIME(3) NOT NULL,
  closed_by VARCHAR(80) NOT NULL,
  line_count INT UNSIGNED NOT NULL,
  total_packages BIGINT NOT NULL,
  total_weight_tonnes DECIMAL(18,4) NOT NULL,
  PRIMARY KEY(id),
  UNIQUE KEY accounting_period_snapshot_version_uq(period,snapshot_version),
  CONSTRAINT accounting_period_snapshot_version_ck CHECK(snapshot_version>0),
  CONSTRAINT accounting_period_snapshot_fk FOREIGN KEY(period) REFERENCES accounting_periods(period) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 快照行：关账时按业务日期（effective_date）≤ 期间末日的库存净额，零余额行不落行。
-- packages 允许负数，与截止库存口径一致；仓库/货主/商品码不设外键，保证历史快照不被基础资料变更影响。
CREATE TABLE IF NOT EXISTS accounting_period_snapshot_lines (
  snapshot_id CHAR(36) NOT NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  packages INT NOT NULL,
  weight_tonnes DECIMAL(18,4) NOT NULL,
  PRIMARY KEY(snapshot_id,warehouse_code,owner_code,product_code),
  CONSTRAINT accounting_period_snapshot_line_fk FOREIGN KEY(snapshot_id)
    REFERENCES accounting_period_snapshots(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

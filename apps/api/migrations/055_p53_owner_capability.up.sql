SET SESSION lock_wait_timeout=5;

CREATE TABLE owner_capability_versions (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  owner_code VARCHAR(80) NOT NULL,
  version_no INT UNSIGNED NOT NULL,
  config_json JSON NOT NULL,
  config_sha256 CHAR(64) NOT NULL,
  note VARCHAR(500) NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  superseded_at DATETIME(3) NULL,
  PRIMARY KEY(id),
  UNIQUE KEY owner_capability_version_uq(owner_code,version_no),
  KEY owner_capability_history(owner_code,version_no DESC),
  CONSTRAINT owner_capability_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT owner_capability_user_fk FOREIGN KEY(created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT owner_capability_config_ck CHECK(JSON_VALID(config_json))
) ENGINE=InnoDB;

CREATE TABLE owner_capability_heads (
  owner_code VARCHAR(80) NOT NULL,
  active_version_id CHAR(36) NOT NULL,
  revision INT UNSIGNED NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(owner_code),
  CONSTRAINT owner_capability_head_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT owner_capability_head_version_fk FOREIGN KEY(active_version_id) REFERENCES owner_capability_versions(id) ON DELETE RESTRICT,
  CONSTRAINT owner_capability_head_revision_ck CHECK(revision>=1)
) ENGINE=InnoDB;

ALTER TABLE inbound_receipts
  ADD COLUMN capability_version_id CHAR(36) NULL AFTER owner_name_snapshot,
  ADD CONSTRAINT inbound_capability_version_fk FOREIGN KEY(capability_version_id)
    REFERENCES owner_capability_versions(id) ON DELETE RESTRICT;

ALTER TABLE outbound_orders
  ADD COLUMN capability_version_id CHAR(36) NULL AFTER owner_name_snapshot,
  ADD CONSTRAINT outbound_capability_version_fk FOREIGN KEY(capability_version_id)
    REFERENCES owner_capability_versions(id) ON DELETE RESTRICT;

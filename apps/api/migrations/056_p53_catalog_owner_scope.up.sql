SET SESSION lock_wait_timeout=5;

ALTER TABLE catalog_versions
  ADD COLUMN owner_code VARCHAR(80) NULL AFTER version_id,
  ADD COLUMN owner_version_no INT UNSIGNED NULL AFTER owner_code,
  ADD COLUMN is_legacy TINYINT(1) NOT NULL DEFAULT 0 AFTER owner_version_no,
  ADD COLUMN capability_version_id CHAR(36) NULL AFTER is_legacy,
  ADD KEY catalog_owner_history(owner_code,owner_version_no DESC),
  ADD UNIQUE KEY catalog_owner_version_uq(owner_code,owner_version_no),
  ADD CONSTRAINT catalog_version_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  ADD CONSTRAINT catalog_version_capability_fk FOREIGN KEY(capability_version_id)
    REFERENCES owner_capability_versions(id) ON DELETE RESTRICT;

UPDATE catalog_versions SET is_legacy=1 WHERE is_legacy=0;

ALTER TABLE catalog_versions
  ADD CONSTRAINT catalog_owner_scope_ck CHECK(
    (is_legacy=1 AND owner_code IS NULL AND owner_version_no IS NULL)
    OR (is_legacy=0 AND owner_code IS NOT NULL AND owner_version_no IS NOT NULL));

CREATE TABLE catalog_owner_heads (
  owner_code VARCHAR(80) NOT NULL,
  active_version_id INT NOT NULL,
  revision INT UNSIGNED NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(owner_code),
  CONSTRAINT catalog_owner_head_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT catalog_owner_head_version_fk FOREIGN KEY(active_version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  CONSTRAINT catalog_owner_head_revision_ck CHECK(revision>=1)
) ENGINE=InnoDB;

ALTER TABLE catalog_entries
  ADD COLUMN product_id CHAR(36) NULL AFTER source_spec,
  ADD COLUMN source_product_code VARCHAR(80) NULL AFTER product_id,
  ADD KEY catalog_entry_product(product_id),
  ADD CONSTRAINT catalog_entry_product_fk FOREIGN KEY(product_id) REFERENCES master_products(id) ON DELETE RESTRICT;

RENAME TABLE catalog_head TO catalog_legacy_head;
-- P53_TRIGGER
CREATE TRIGGER catalog_legacy_head_no_insert BEFORE INSERT ON catalog_legacy_head FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM catalog_legacy_head) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='CATALOG_LEGACY_HEAD_READ_ONLY';
  END IF;
END
-- P53_TRIGGER
CREATE TRIGGER catalog_legacy_head_no_update BEFORE UPDATE ON catalog_legacy_head FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='CATALOG_LEGACY_HEAD_READ_ONLY'
-- P53_TRIGGER
CREATE TRIGGER catalog_legacy_head_no_delete BEFORE DELETE ON catalog_legacy_head FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='CATALOG_LEGACY_HEAD_READ_ONLY'

DROP TRIGGER catalog_legacy_head_no_insert;
DROP TRIGGER catalog_legacy_head_no_update;
DROP TRIGGER catalog_legacy_head_no_delete;

RENAME TABLE catalog_legacy_head TO catalog_head;

ALTER TABLE catalog_entries
  DROP FOREIGN KEY catalog_entry_product_fk,
  DROP KEY catalog_entry_product,
  DROP COLUMN source_product_code,
  DROP COLUMN product_id;

DROP TABLE catalog_owner_heads;

ALTER TABLE catalog_versions
  DROP CHECK catalog_owner_scope_ck,
  DROP FOREIGN KEY catalog_version_capability_fk,
  DROP FOREIGN KEY catalog_version_owner_fk,
  DROP INDEX catalog_owner_version_uq,
  DROP INDEX catalog_owner_history,
  DROP COLUMN capability_version_id,
  DROP COLUMN is_legacy,
  DROP COLUMN owner_version_no,
  DROP COLUMN owner_code;

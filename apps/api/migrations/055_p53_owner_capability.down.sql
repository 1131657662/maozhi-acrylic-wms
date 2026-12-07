ALTER TABLE outbound_orders
  DROP FOREIGN KEY outbound_capability_version_fk,
  DROP COLUMN capability_version_id;

ALTER TABLE inbound_receipts
  DROP FOREIGN KEY inbound_capability_version_fk,
  DROP COLUMN capability_version_id;

DROP TABLE owner_capability_heads;
DROP TABLE owner_capability_versions;

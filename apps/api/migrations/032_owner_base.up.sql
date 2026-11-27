SET SESSION lock_wait_timeout=5;

ALTER TABLE inbound_receipts DROP FOREIGN KEY inbound_receipts_ibfk_1;
ALTER TABLE party_contacts DROP FOREIGN KEY party_contacts_ibfk_2;
ALTER TABLE party_contact_defaults DROP FOREIGN KEY party_contact_defaults_ibfk_1;

RENAME TABLE master_suppliers TO master_owners;

ALTER TABLE master_owners
  ADD COLUMN is_default TINYINT(1) NOT NULL DEFAULT 0 CHECK(is_default IN (0,1)),
  ADD COLUMN default_customer_code VARCHAR(80) NULL,
  ADD COLUMN preferred_measure_mode VARCHAR(16) NULL,
  ADD COLUMN preferred_pick_mode VARCHAR(16) NULL;

ALTER TABLE master_owners
  ADD COLUMN default_owner_guard TINYINT GENERATED ALWAYS AS(CASE WHEN is_default=1 THEN 1 ELSE NULL END) STORED,
  ADD UNIQUE KEY owner_default_guard_uq(default_owner_guard),
  ADD CONSTRAINT owner_default_active_chk CHECK(NOT(is_default=1 AND active=0)),
  ADD CONSTRAINT owner_default_customer_fk FOREIGN KEY(default_customer_code) REFERENCES master_customers(code) ON DELETE RESTRICT,
  ADD CONSTRAINT owner_preferred_measure_chk CHECK(preferred_measure_mode IS NULL OR preferred_measure_mode IN ('package_tonne','piece_weight')),
  ADD CONSTRAINT owner_preferred_pick_chk CHECK(preferred_pick_mode IS NULL OR preferred_pick_mode IN ('scan','manual')),
  RENAME INDEX master_suppliers_search_text TO master_owners_search_text;

UPDATE master_owners SET legacy_code=code WHERE is_default=0 AND legacy_code IS NULL;

INSERT INTO master_code_counters(prefix,`last_value`) VALUES('S',1)
  ON DUPLICATE KEY UPDATE `last_value`=`last_value`+1;
INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default,legacy_code)
SELECT CONCAT('S',LPAD(`last_value`,4,'0')),'默认货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,1,NULL
FROM master_code_counters WHERE prefix='S';

ALTER TABLE party_contacts ADD COLUMN owner_ref_code VARCHAR(80) NULL AFTER supplier_code;
UPDATE party_contacts SET owner_ref_code=supplier_code;

ALTER TABLE party_contacts
  DROP CHECK contact_owner,
  DROP CHECK party_contacts_chk_1,
  DROP INDEX contact_owner_key,
  DROP INDEX contact_owner_list;

ALTER TABLE party_contacts DROP COLUMN owner_code, DROP COLUMN supplier_code;

ALTER TABLE party_contacts
  ADD CONSTRAINT contact_owner_ref_fk FOREIGN KEY(owner_ref_code) REFERENCES master_owners(code) ON DELETE RESTRICT;

ALTER TABLE party_contacts
  ADD COLUMN owner_code VARCHAR(80) GENERATED ALWAYS AS(COALESCE(customer_code,owner_ref_code)) STORED;

UPDATE party_contacts SET party_type='owner' WHERE party_type='supplier';
UPDATE party_contact_defaults SET party_type='owner' WHERE party_type='supplier';

ALTER TABLE party_contacts
  ADD CONSTRAINT contact_party_type CHECK(party_type IN ('customer','owner')),
  ADD CONSTRAINT contact_owner CHECK(
    (party_type='customer' AND customer_code IS NOT NULL AND owner_ref_code IS NULL)
    OR (party_type='owner' AND owner_ref_code IS NOT NULL AND customer_code IS NULL)),
  ADD UNIQUE KEY contact_owner_key(id,party_type,owner_code),
  ADD INDEX contact_owner_list(party_type,owner_code,active,id);

ALTER TABLE party_contact_defaults
  ADD CONSTRAINT party_contact_default_fk FOREIGN KEY(contact_id,party_type,party_code)
  REFERENCES party_contacts(id,party_type,owner_code) ON DELETE RESTRICT;

ALTER TABLE inbound_receipts ADD COLUMN legacy_supplier_code VARCHAR(80) NULL AFTER supplier_code;
UPDATE inbound_receipts SET legacy_supplier_code=supplier_code;
ALTER TABLE inbound_receipts
  RENAME COLUMN supplier_code TO owner_code,
  RENAME COLUMN supplier_name_snapshot TO owner_name_snapshot;
UPDATE inbound_receipts SET owner_code=(SELECT code FROM master_owners WHERE is_default=1);
ALTER TABLE inbound_receipts RENAME INDEX supplier_code TO inbound_owner_code;
ALTER TABLE inbound_receipts
  ADD CONSTRAINT inbound_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  ADD INDEX inbound_owner_created(owner_code,created_at DESC,id DESC);

ALTER TABLE outbound_orders
  MODIFY COLUMN customer_name VARCHAR(200) NULL,
  ADD COLUMN owner_code VARCHAR(80) NULL AFTER customer_name,
  ADD COLUMN owner_name_snapshot VARCHAR(200) NULL AFTER owner_code;
UPDATE outbound_orders
  SET owner_code=(SELECT code FROM master_owners WHERE is_default=1),
      owner_name_snapshot=(SELECT name FROM master_owners WHERE is_default=1)
  WHERE owner_code IS NULL;
ALTER TABLE outbound_orders
  ADD CONSTRAINT outbound_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  ADD INDEX outbound_owner_status_created(owner_code,status,created_at DESC,id DESC);

ALTER TABLE stock ADD COLUMN owner_code VARCHAR(80) NULL AFTER warehouse_code;
UPDATE stock SET owner_code=(SELECT code FROM master_owners WHERE is_default=1);
ALTER TABLE stock
  MODIFY COLUMN owner_code VARCHAR(80) NOT NULL,
  DROP PRIMARY KEY,
  ADD PRIMARY KEY(warehouse_code,owner_code,product_code,source_del_flag);
ALTER TABLE stock
  ADD CONSTRAINT stock_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT;

ALTER TABLE stock_journal ADD COLUMN owner_code VARCHAR(80) NULL AFTER warehouse_code;
UPDATE stock_journal j JOIN inbound_receipts r ON r.id=j.inbound_receipt_id
  SET j.owner_code=r.owner_code WHERE j.inbound_receipt_id IS NOT NULL;
UPDATE stock_journal j JOIN outbound_orders o ON o.id=j.order_id
  SET j.owner_code=o.owner_code WHERE j.order_id IS NOT NULL AND j.owner_code IS NULL;
UPDATE stock_journal SET owner_code=(SELECT code FROM master_owners WHERE is_default=1) WHERE owner_code IS NULL;
ALTER TABLE stock_journal
  MODIFY COLUMN owner_code VARCHAR(80) NOT NULL,
  ADD CONSTRAINT journal_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT;

ALTER TABLE stock_journal DROP FOREIGN KEY journal_owner_fk, DROP COLUMN owner_code;

ALTER TABLE stock DROP FOREIGN KEY stock_owner_fk;
ALTER TABLE stock DROP PRIMARY KEY, ADD PRIMARY KEY(warehouse_code,product_code,source_del_flag);
ALTER TABLE stock DROP COLUMN owner_code;

ALTER TABLE outbound_orders
  DROP FOREIGN KEY outbound_owner_fk,
  DROP INDEX outbound_owner_status_created,
  DROP COLUMN owner_name_snapshot,
  DROP COLUMN owner_code;
UPDATE outbound_orders SET customer_name='' WHERE customer_name IS NULL;
ALTER TABLE outbound_orders MODIFY COLUMN customer_name VARCHAR(200) NOT NULL;

ALTER TABLE inbound_receipts DROP FOREIGN KEY inbound_owner_fk, DROP INDEX inbound_owner_created;
ALTER TABLE inbound_receipts
  RENAME COLUMN owner_code TO supplier_code,
  RENAME COLUMN owner_name_snapshot TO supplier_name_snapshot;
ALTER TABLE inbound_receipts RENAME INDEX inbound_owner_code TO supplier_code;
UPDATE inbound_receipts SET supplier_code=legacy_supplier_code;
ALTER TABLE inbound_receipts DROP COLUMN legacy_supplier_code;

ALTER TABLE party_contact_defaults DROP FOREIGN KEY party_contact_default_fk;
UPDATE party_contact_defaults SET party_type='supplier' WHERE party_type='owner';

ALTER TABLE party_contacts
  DROP INDEX contact_owner_key,
  DROP INDEX contact_owner_list,
  DROP CHECK contact_owner,
  DROP CHECK contact_party_type,
  DROP COLUMN owner_code;
ALTER TABLE party_contacts ADD COLUMN supplier_code VARCHAR(80) NULL AFTER owner_ref_code;
UPDATE party_contacts SET supplier_code=owner_ref_code;
ALTER TABLE party_contacts DROP FOREIGN KEY contact_owner_ref_fk, DROP COLUMN owner_ref_code;
UPDATE party_contacts SET party_type='supplier' WHERE party_type='owner';
ALTER TABLE party_contacts
  ADD COLUMN owner_code VARCHAR(80) GENERATED ALWAYS AS(COALESCE(customer_code,supplier_code)) STORED;
ALTER TABLE party_contacts
  ADD CONSTRAINT party_contacts_chk_1 CHECK(party_type IN ('customer','supplier')),
  ADD CONSTRAINT contact_owner CHECK(
    (party_type='customer' AND customer_code IS NOT NULL AND supplier_code IS NULL)
    OR (party_type='supplier' AND supplier_code IS NOT NULL AND customer_code IS NULL)),
  ADD UNIQUE KEY contact_owner_key(id,party_type,owner_code),
  ADD INDEX contact_owner_list(party_type,owner_code,active,id);

DELETE FROM master_owners WHERE is_default=1;

ALTER TABLE master_owners
  DROP FOREIGN KEY owner_default_customer_fk,
  DROP INDEX owner_default_guard_uq,
  DROP CHECK owner_default_active_chk,
  DROP CHECK owner_preferred_measure_chk,
  DROP CHECK owner_preferred_pick_chk,
  DROP COLUMN default_owner_guard,
  DROP COLUMN is_default,
  DROP COLUMN default_customer_code,
  DROP COLUMN preferred_measure_mode,
  DROP COLUMN preferred_pick_mode,
  RENAME INDEX master_owners_search_text TO master_suppliers_search_text;

RENAME TABLE master_owners TO master_suppliers;

ALTER TABLE inbound_receipts
  ADD CONSTRAINT inbound_receipts_ibfk_1 FOREIGN KEY(supplier_code) REFERENCES master_suppliers(code) ON DELETE RESTRICT;
ALTER TABLE party_contacts
  ADD CONSTRAINT party_contacts_ibfk_2 FOREIGN KEY(supplier_code) REFERENCES master_suppliers(code) ON DELETE RESTRICT;
ALTER TABLE party_contact_defaults
  ADD CONSTRAINT party_contact_defaults_ibfk_1 FOREIGN KEY(contact_id,party_type,party_code)
  REFERENCES party_contacts(id,party_type,owner_code) ON DELETE RESTRICT;

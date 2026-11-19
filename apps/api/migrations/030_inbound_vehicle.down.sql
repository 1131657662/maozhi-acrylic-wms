DROP TABLE inbound_vehicle_uses;
ALTER TABLE inbound_receipts DROP FOREIGN KEY inbound_vehicle_fk, DROP COLUMN vehicle_id, DROP COLUMN vehicle_no;

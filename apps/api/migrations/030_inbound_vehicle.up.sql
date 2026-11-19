ALTER TABLE inbound_receipts
  ADD COLUMN vehicle_id CHAR(36) NULL,
  ADD COLUMN vehicle_no VARCHAR(100) NULL,
  ADD CONSTRAINT inbound_vehicle_fk FOREIGN KEY(vehicle_id) REFERENCES master_vehicles(id) ON DELETE RESTRICT;

CREATE TABLE inbound_vehicle_uses (
  vehicle_id CHAR(36) NOT NULL,
  receipt_id VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY(vehicle_id,receipt_id),
  FOREIGN KEY(vehicle_id) REFERENCES master_vehicles(id) ON DELETE RESTRICT,
  FOREIGN KEY(receipt_id) REFERENCES inbound_receipts(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

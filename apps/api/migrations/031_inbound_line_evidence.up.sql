ALTER TABLE inbound_receipts ADD COLUMN delivery_no VARCHAR(100) NULL;
ALTER TABLE stock_journal ADD COLUMN source_line_id VARCHAR(80) NULL;
CREATE INDEX inbound_receipt_product_idx ON inbound_lines(receipt_id,product_code);

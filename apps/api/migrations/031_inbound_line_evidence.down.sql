DROP INDEX inbound_receipt_product_idx ON inbound_lines;
ALTER TABLE stock_journal DROP COLUMN source_line_id;
ALTER TABLE inbound_receipts DROP COLUMN delivery_no;

-- 054 (P5-2) down：先子后父。有数据时 migrate.ts guardedTables 会先拒绝回退。
DROP TRIGGER IF EXISTS p52_trip_correction_no_delete;
DROP TRIGGER IF EXISTS p52_trip_correction_no_update;
DROP TRIGGER IF EXISTS p52_change_no_delete;
DROP TRIGGER IF EXISTS p52_change_no_update;
DROP TRIGGER IF EXISTS p52_line_no_delete;
DROP TRIGGER IF EXISTS p52_line_no_update;
DROP TRIGGER IF EXISTS p52_statement_no_delete;
DROP TRIGGER IF EXISTS p52_statement_no_update;
DROP TRIGGER IF EXISTS p52_doc_no_delete;
DROP TRIGGER IF EXISTS p52_doc_no_update;

DROP TABLE IF EXISTS monthly_statement_changes;
DROP TABLE IF EXISTS monthly_statement_lines;
DROP TABLE IF EXISTS monthly_statements;
DROP TABLE IF EXISTS monthly_statement_documents;
DROP TABLE IF EXISTS outbound_trip_date_corrections;

-- effective_date 是可由单据业务日期/操作日/created_at 重建的派生列，允许随回退删除；
-- 再次 up 会按同一口径回填（含日期更正链），不丢失数量、审计或单据事实。
DROP INDEX journal_effective_cell ON stock_journal;
ALTER TABLE stock_journal
  DROP CHECK journal_effective_source,
  DROP COLUMN effective_date_source,
  DROP COLUMN effective_date;

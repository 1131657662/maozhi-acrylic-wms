-- 048 down：已确认导入由 migrate.ts 的 guard 拒绝（导入证据不得随回退删除）；
-- 只有预览、未确认的任务是暂存数据，允许随本迁移一并丢弃。
-- 先删行（FK 也有 CASCADE，这里显式按顺序拆除），再删任务头。
DROP TABLE master_import_rows;
DROP TABLE master_import_jobs;

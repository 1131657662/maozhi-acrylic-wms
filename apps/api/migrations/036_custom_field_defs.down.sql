-- 036 down：结构回退。migrate.ts 的 guardedTables 会在 custom_field_defs 有定义时拒绝回退
-- （字段定义是配置历史，禁止随迁移静默删除）。空表时直接删表，035 的 down 仍可照常执行。
DROP TABLE IF EXISTS custom_field_defs;

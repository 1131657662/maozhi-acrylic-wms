-- 059 down：绑定行（含已解绑证据）是账号安全证据，任何 DDL 之前先拒绝
--（守卫在 apps/api/src/db/wechat-binding-migration.ts，migrate.ts 调用）；这里只回退结构。
DROP TABLE account_wechat_binding;

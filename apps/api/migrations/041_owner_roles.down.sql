-- 回退只删除角色与停用列，不删除账号行；迁移运行器在 DDL 前拒绝有 operator/停用数据的回退。
ALTER TABLE owner
  DROP COLUMN disabled_at,
  DROP COLUMN role;

-- 041 基础多用户：管理员/仓管员双角色 + 停用状态。
-- 存量账号在迁移前同权，全部回填 admin；disabled_at 为空表示启用。
ALTER TABLE owner
  ADD COLUMN role ENUM('admin','operator') NOT NULL DEFAULT 'admin' AFTER username,
  ADD COLUMN disabled_at DATETIME(3) NULL AFTER locked_until;
UPDATE owner SET role='admin';

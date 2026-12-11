-- 059 (P12-1) 小程序 OpenID 绑定表。
-- 一个账号一个 appid 一行（解绑后复用原行）；一个 OpenID 只绑一个账号。
-- 只存 HMAC-SHA256(serverKey, appid + ':' + openid) 的 64 位小写十六进制，
-- 不存 OpenID 明文、昵称、头像、手机号或 session_key；不改 owner/sessions/scan_facts 结构。
SET SESSION lock_wait_timeout=5;

CREATE TABLE account_wechat_binding (
  id CHAR(36) NOT NULL,
  owner_id VARCHAR(80) NOT NULL,
  appid VARCHAR(64) NOT NULL,
  openid_hash CHAR(64) NULL,
  status VARCHAR(16) NOT NULL,
  bound_at DATETIME(3) NOT NULL,
  last_login_at DATETIME(3) NULL,
  unbound_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(id),
  UNIQUE KEY wechat_binding_owner_uq(owner_id,appid),
  UNIQUE KEY wechat_binding_openid_uq(appid,openid_hash),
  KEY wechat_binding_status(status),
  CONSTRAINT wechat_binding_owner_fk FOREIGN KEY(owner_id) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT wechat_binding_status_chk CHECK(status IN ('active','revoked')),
  CONSTRAINT wechat_binding_state_chk CHECK(
    (status='active' AND openid_hash IS NOT NULL AND unbound_at IS NULL)
    OR (status='revoked' AND openid_hash IS NULL AND unbound_at IS NOT NULL)
  )
) ENGINE=InnoDB;

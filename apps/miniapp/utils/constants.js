const STORAGE_KEYS = {
  token: 'session',
  sessionMeta: 'maozhi_session_meta',
  pendingAction: 'maozhi_pending_work_action',
  recentOrders: 'maozhi_recent_orders',
  loginNotice: 'maozhi_login_notice',
};

const REQUEST = {
  timeoutMs: 15000,
  outboundPageSize: 10,
  stockPageSize: 20,
  ownerPageSize: 50,
  inboundPageSize: 10,
  historyPageSize: 20,
  recentLimit: 8,
  barcodeMaxLength: 80,
};

module.exports = { STORAGE_KEYS, REQUEST };

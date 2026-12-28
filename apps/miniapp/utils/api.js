const { request } = require('./request');
const { createAppError } = require('./errors');
const { isDevAvailable } = require('./dev-access');

function toQuery(params) {
  const entries = [];
  Object.keys(params || {}).forEach((key) => {
    const value = params[key];
    if (value === undefined || value === null || value === '') return;
    entries.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  });
  return entries.length ? `?${entries.join('&')}` : '';
}

function pathId(id) {
  return encodeURIComponent(String(id));
}

function withOptions(options, extra) {
  return Object.assign({}, options || {}, extra || {});
}

function listOrders(params, options) {
  const query = toQuery({
    page: params && params.page,
    pageSize: params && params.pageSize,
    status: params && params.status,
    keyword: params && params.keyword,
    search: params && params.search,
    taskState: params && params.taskState,
    withFacets: params && params.withFacets,
    vehicle: params && params.vehicle,
    customer: params && params.customer,
    owner: params && params.owner,
    warehouse: params && params.warehouse,
  });
  return request(`/outbound${query}`, options);
}

function getOrder(id, options) {
  return request(`/outbound/${pathId(id)}`, options);
}

function getWorkList(orderId, sessionId, options) {
  const query = toQuery({ sessionId });
  return request(`/outbound/${pathId(orderId)}/work-list${query}`, options);
}

function getWorkSession(orderId, sessionId, options) {
  return request(
    `/outbound/${pathId(orderId)}/work-sessions/${pathId(sessionId)}`,
    options,
  );
}

function createWorkSession(orderId, idempotencyKey, body) {
  return request(`/outbound/${pathId(orderId)}/work-sessions`, {
    method: 'POST',
    data: body && typeof body === 'object' ? body : {},
    idempotencyKey,
  });
}

function addWorkItem(orderId, sessionId, item, idempotencyKey) {
  return request(
    `/outbound/${pathId(orderId)}/work-sessions/${pathId(sessionId)}/items`,
    { method: 'POST', data: item, idempotencyKey },
  );
}

function removeWorkItem(orderId, sessionId, itemId, reason, idempotencyKey, guard) {
  const query = toQuery({
    reason,
    expectedTripId: guard && guard.expectedTripId,
    expectedTripVehicleNo: guard && guard.expectedTripVehicleNo,
  });
  return request(
    `/outbound/${pathId(orderId)}/work-sessions/${pathId(sessionId)}/items/${pathId(itemId)}${query}`,
    { method: 'DELETE', idempotencyKey },
  );
}

function replaceWorkItem(orderId, sessionId, itemId, body, idempotencyKey) {
  return request(
    `/outbound/${pathId(orderId)}/work-sessions/${pathId(sessionId)}/items/${pathId(itemId)}/replace`,
    { method: 'POST', data: body, idempotencyKey },
  );
}

/** R5：整单保存（现有 saveWorkList 事务 + version 乐观锁；多条减/替换/增加一次原子提交）。 */
function saveWorkList(orderId, sessionId, body, idempotencyKey) {
  return request(
    `/outbound/${pathId(orderId)}/work-sessions/${pathId(sessionId)}/save`,
    { method: 'POST', data: body, idempotencyKey },
  );
}

function listBucketOptions(orderId, options) {
  return request(`/outbound/${pathId(orderId)}/bucket-options`, options);
}

function listStockBuckets(params, options) {
  const query = toQuery({
    page: params && params.page,
    pageSize: params && params.pageSize,
    owner: params && params.owner,
    warehouse: params && params.warehouse,
    product: params && params.product,
    batchNo: params && params.batchNo,
    grade: params && params.grade,
    pieceWeightGrams: params && params.pieceWeightGrams,
    hasStock: params && params.hasStock,
    label: params && params.label,
    sortBy: params && params.sortBy,
    direction: params && params.direction,
  });
  return request(`/stock/buckets${query}`, options);
}

/** R3 双层库存只读查询：聚合层（包吨）+ 件重实桶层分列，服务端给两层 total/分页/汇总。 */
function listMiniappStock(params, options) {
  const query = toQuery({
    page: params && params.page,
    pageSize: params && params.pageSize,
    owner: params && params.owner,
    warehouse: params && params.warehouse,
    product: params && params.product,
    keyword: params && params.keyword,
  });
  return request(`/miniapp/stock${query}`, options);
}

/** P13-WX S2：按仓双层只读汇总（服务端 summary；包吨聚合层与件重实桶层分列，不相加）。 */
function getMiniappStockWarehouses(options) {
  return request('/miniapp/stock/warehouses', options);
}

/**
 * P13-WX S2FS：库存一致快照（单请求单 DB 快照；仅 miniapp 会话）。
 * 参数：owner(逗号编码)/warehouse/product/keyword 同旧双层库存；明细窄查询可加
 * ownerCode/warehouseCode/productCode（精确编码）；按标签找货加 label（批号或等级包含）与
 * pieceWeightGrams（整数克）。返回 {asOf,snapshotVersion,complete,limits,aggregate,buckets,labelMatch}；
 * 只有 complete===true 才能展示，超上限（complete=false）时所有 items 为空，必须提示缩小范围/刷新。
 */
function getMiniappStockSnapshot(params, options) {
  const query = toQuery({
    owner: params && params.owner,
    warehouse: params && params.warehouse,
    product: params && params.product,
    keyword: params && params.keyword,
    ownerCode: params && params.ownerCode,
    warehouseCode: params && params.warehouseCode,
    productCode: params && params.productCode,
    label: params && params.label,
    pieceWeightGrams: params && params.pieceWeightGrams,
  });
  return request(`/miniapp/stock/snapshot${query}`, options);
}

/** P13-WX S2：单据只读查询（出库）。keyword 综合搜索；owner 为逗号分隔货主编码；dateField=business|created。 */
function listDocOrders(params, options) {
  const query = toQuery({
    page: params && params.page,
    pageSize: params && params.pageSize,
    keyword: params && params.keyword,
    owner: params && params.owner,
    warehouse: params && params.warehouse,
    status: params && params.status,
    dateField: params && params.dateField,
    dateFrom: params && params.dateFrom,
    dateTo: params && params.dateTo,
  });
  return request(`/miniapp/docs/outbound${query}`, options);
}

/** P13-WX S2：单据只读查询（入库）。参数/响应结构与出库同构（items 字段按入库语义）。 */
function listDocInbounds(params, options) {
  const query = toQuery({
    page: params && params.page,
    pageSize: params && params.pageSize,
    keyword: params && params.keyword,
    owner: params && params.owner,
    warehouse: params && params.warehouse,
    status: params && params.status,
    dateField: params && params.dateField,
    dateFrom: params && params.dateFrom,
    dateTo: params && params.dateTo,
  });
  return request(`/miniapp/docs/inbound${query}`, options);
}

function listInbound(params, options) {
  const query = toQuery({
    page: params && params.page,
    pageSize: params && params.pageSize,
    keyword: params && params.keyword,
  });
  return request(`/inbound${query}`, options);
}

function getInbound(id, options) {
  return request(`/inbound/${pathId(id)}`, options);
}

/** Phase 2a：单据字段上下文（只读；header/line 自身 + owner/product/batch 投影与顺序）。 */
function getOutboundFieldContext(id, options) {
  return request(`/miniapp/docs/outbound/${pathId(id)}/fields`, options);
}

function getInboundFieldContext(id, options) {
  return request(`/miniapp/docs/inbound/${pathId(id)}/fields`, options);
}

function catalogLookup(ownerCode, barcode, options) {
  const query = toQuery({ ownerCode, barcode });
  return request(`/miniapp/catalog-lookup${query}`, options);
}

/** R3 已发布目录货主候选（只读）：包含无库存/无出库的已发布目录货主；UI 只显示 ownerName。 */
function listCatalogOwners(params, options) {
  const query = toQuery({
    keyword: params && params.keyword,
    page: params && params.page,
    pageSize: params && params.pageSize,
  });
  return request(`/miniapp/catalog-owners${query}`, options);
}

function listWorkHistory(params, options) {
  const query = toQuery({
    page: params && params.page,
    pageSize: params && params.pageSize,
  });
  return request(`/miniapp/work-history${query}`, options);
}

/** Phase 1B：小程序只读自定义字段定义（R1）；401/403 静默降级由 custom-definitions 处理（不重登/不重定向）。 */
function listCustomFieldDefinitions(params, options) {
  const query = toQuery({
    objectType: params && params.objectType,
    status: (params && params.status) || 'active',
    page: (params && params.page) || 1,
    pageSize: (params && params.pageSize) || 200,
  });
  return request(
    `/miniapp/custom-fields${query}`,
    withOptions(options, { skipRelogin: true, skipAuthRedirect: true }),
  );
}

function compatLogin(username, password) {
  // 本地开发密码兼容登录只允许在 develop 且显式开启开发验证能力时使用；
  // 其他环境即使直接调用此 API 也必须拒绝且不发出任何请求。
  if (!isDevAvailable()) {
    return Promise.reject(
      createAppError('DEV_LOGIN_UNAVAILABLE', '当前环境不支持该登录方式，请使用微信登录', {
        devAvailable: false,
      }),
    );
  }
  return request('/auth/login', {
    method: 'POST',
    data: { username, password, channel: 'miniapp' },
    auth: false,
    skipRelogin: true,
    skipAuthRedirect: true,
  });
}

module.exports = {
  toQuery,
  // 身份（P12-4）
  compatLogin,
  // 仅本地开发验证受控可用；不代表 P12-4 微信绑定，也不得在正式/体验环境调用。
  login: compatLogin,
  logout: () =>
    request('/auth/logout', { method: 'POST', skipRelogin: true, skipAuthRedirect: true }),
  loginWithCode: (code) =>
    request('/miniapp/login', {
      method: 'POST',
      data: { code },
      auth: false,
      skipRelogin: true,
      skipAuthRedirect: true,
    }),
  bindWechat: (code, username, password) =>
    request('/miniapp/bind', {
      method: 'POST',
      data: { code, username, password },
      auth: false,
      skipRelogin: true,
      skipAuthRedirect: true,
    }),
  unbindWechat: () =>
    request('/miniapp/unbind', { method: 'POST', skipRelogin: true, skipAuthRedirect: true }),
  getMiniappMe: (options) => request('/miniapp/me', withOptions(options)),
  // 发货单与共享作业清单
  listOrders,
  getOrder,
  getWorkList,
  getWorkSession,
  createWorkSession,
  addWorkItem,
  removeWorkItem,
  replaceWorkItem,
  saveWorkList,
  listBucketOptions,
  // 只读查询
  listStockBuckets,
  listMiniappStock,
  getMiniappStockSnapshot,
  getMiniappStockWarehouses,
  listCatalogOwners,
  listDocOrders,
  listDocInbounds,
  listInbound,
  getInbound,
  catalogLookup,
  listWorkHistory,
  listCustomFieldDefinitions,
  getOutboundFieldContext,
  getInboundFieldContext,
};

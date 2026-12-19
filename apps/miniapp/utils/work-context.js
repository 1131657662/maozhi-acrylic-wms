/**
 * 现场辨单与原趟身份（R3 §9.3）：
 * - 入页冻结 work-list 当前 session.id + session.tripId + session.tripVehicleNo + tripNo；
 * - 仅用于页面显示与写请求 expected trip guard，不显示内部 session/trip UUID 或货主/仓库编码；
 * - 409 WORK_TRIP_CHANGED 后由页面刷新服务端上下文并提示操作者重新确认，不自动改挂新趟。
 */
function safeText(first, second, fallback) {
  for (const value of [first, second]) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return fallback;
}

function freezeWorkContext(workList) {
  const session = workList && workList.session;
  if (!session || !session.id) return null;
  const rawVehicle = session.tripVehicleNo;
  return {
    sessionId: session.id,
    tripId: session.tripId || null,
    tripVehicleNo: rawVehicle === null || rawVehicle === undefined ? '' : String(rawVehicle),
    tripNo: session.tripNo === null || session.tripNo === undefined ? null : session.tripNo,
  };
}

/** 用冻结的原趟身份覆盖显示用 work-list 副本，避免刷新/重试时把展示与新趟混淆。 */
function overlayFrozenSession(workList, frozen) {
  if (!workList || !frozen) return workList;
  const session = Object.assign({}, workList.session || {});
  if (frozen.sessionId) session.id = frozen.sessionId;
  session.tripId = frozen.tripId || null;
  session.tripVehicleNo = frozen.tripVehicleNo === '' || frozen.tripVehicleNo === null || frozen.tripVehicleNo === undefined
    ? null
    : String(frozen.tripVehicleNo);
  session.tripNo = frozen.tripNo === undefined ? null : frozen.tripNo;
  return Object.assign({}, workList, { session });
}

function activeTripFromWorkList(workList) {
  const context = workList && workList.context;
  if (!context || typeof context !== 'object') return null;
  const active = context.activeTrip;
  if (!active || typeof active !== 'object' || !active.id) return null;
  return active;
}

/** 最新工作会话是否就是当前活动趟的可用会话（同号、同车号、同趟号且未关闭/取消）。 */
function sessionMatchesActiveTrip(session, activeTrip) {
  if (!session || !session.id || !activeTrip || !activeTrip.id) return false;
  if (session.status !== 'open') return false;
  if (session.tripStatus === 'confirmed' || session.tripStatus === 'cancelled') return false;
  if (session.tripId !== activeTrip.id) return false;
  if (String(session.tripVehicleNo || '') !== String(activeTrip.vehicleNo || '')) return false;
  if (Number(session.tripNo) !== Number(activeTrip.tripNo)) return false;
  return true;
}

/** 冻结身份是否与当前活动趟（id/车号/趟号）一致；缺失任一项都不算一致。 */
function frozenMatchesActiveTrip(frozen, activeTrip) {
  if (!frozen || !frozen.sessionId || !activeTrip || !activeTrip.id) return false;
  if (frozen.tripId !== activeTrip.id) return false;
  if (String(frozen.tripVehicleNo == null ? '' : frozen.tripVehicleNo) !== String(activeTrip.vehicleNo == null ? '' : activeTrip.vehicleNo)) {
    return false;
  }
  if (Number(frozen.tripNo) !== Number(activeTrip.tripNo)) return false;
  return true;
}

/** 冻结身份键（session/trip/车号/趟号）；用于判断重新确认后是否已跨趟/跨车号。 */
function frozenIdentityKey(frozen) {
  if (!frozen || !frozen.sessionId) return '';
  return [
    frozen.sessionId,
    frozen.tripId || '',
    frozen.tripVehicleNo == null ? '' : String(frozen.tripVehicleNo),
    frozen.tripNo == null ? '' : String(frozen.tripNo),
  ].join('|');
}

/**
 * 新旧冻结身份是否不同（含由有到无/由无到有）。
 * 不同则旧条码、旧手输、旧选桶/件重、旧换包草稿一律不得带入新趟。
 */
function frozenIdentitiesDiffer(before, after) {
  const left = before && before.sessionId ? before : null;
  const right = after && after.sessionId ? after : null;
  if (!left && !right) return false;
  if (!left || !right) return true;
  return frozenIdentityKey(left) !== frozenIdentityKey(right);
}

function siteIdentity(order, workList) {
  const wlOrder = (workList && workList.order) || {};
  const rawOrder = order || {};
  const customerName = safeText(wlOrder.customerName, rawOrder.customerName, '收货方待确认');
  const ownerName = safeText(wlOrder.ownerName, rawOrder.ownerName, '货主待确认');
  const rawWarehouse = safeText(wlOrder.warehouseName, rawOrder.warehouseName, '');
  const warehouseCodes = [wlOrder.warehouseCode, rawOrder.warehouseCode].filter(
    (code) => typeof code === 'string' && code,
  );
  // 后端缺名时可能回退仓库编码；端侧界面不展示内部编码，遇到编码等同值时显示“仓库待确认”。
  const warehouseName = rawWarehouse && !warehouseCodes.includes(rawWarehouse) ? rawWarehouse : '仓库待确认';
  return { customerName, ownerName, warehouseName };
}

/**
 * 当前服务端现场展示：优先 workList.context.activeTrip 的趟号/车号（与 describeContextChange 同源）。
 * 有 context 但 activeTrip 为空时明确显示“当前没有活动趟”，不以旧 session.tripVehicleNo 冒充当前车号；
 * 仅旧服务没有 context 字段时才回退 session.tripVehicleNo/order.vehicleNo。
 */
function presentSiteContext(order, workList) {
  const wlOrder = (workList && workList.order) || {};
  const session = (workList && workList.session) || null;
  const rawOrder = order || {};
  const names = siteIdentity(order, workList);
  const context = workList && workList.context;
  let vehicleNo = '车号待确认';
  let tripLabel = '趟号待确认';
  if (context && typeof context === 'object') {
    const active = context.activeTrip;
    if (active && active.id) {
      const activeTripNo = active.tripNo !== null && active.tripNo !== undefined ? Number(active.tripNo) : NaN;
      tripLabel = Number.isFinite(activeTripNo) && activeTripNo > 0 ? `第 ${activeTripNo} 趟` : '趟号待确认';
      const activeVehicle = typeof active.vehicleNo === 'string' ? active.vehicleNo.trim() : '';
      vehicleNo = activeVehicle || '车号待确认';
    } else {
      tripLabel = '当前没有活动趟';
      vehicleNo = '车号待确认';
    }
  } else {
    const tripVehicle = session && typeof session.tripVehicleNo === 'string' ? session.tripVehicleNo.trim() : '';
    const orderVehicle = safeText(wlOrder.vehicleNo, rawOrder.vehicleNo, '');
    vehicleNo = tripVehicle || orderVehicle || '车号待确认';
    const rawTripNo = session && session.tripNo !== null && session.tripNo !== undefined ? Number(session.tripNo) : NaN;
    tripLabel = Number.isFinite(rawTripNo) && rawTripNo > 0 ? `第 ${rawTripNo} 趟` : '趟号待确认';
  }
  return Object.assign(names, { vehicleNo, tripLabel });
}

/** 页面冻结的本次作业身份展示（原趟保护）：只显示冻结的趟/车号，不用服务端新上下文覆盖。 */
function presentFrozenSiteContext(order, frozen, workList) {
  const names = siteIdentity(order, workList);
  const rawTripNo = frozen && frozen.tripNo !== null && frozen.tripNo !== undefined ? Number(frozen.tripNo) : NaN;
  const tripLabel = Number.isFinite(rawTripNo) && rawTripNo > 0 ? `第 ${rawTripNo} 趟` : '趟号待确认';
  const frozenVehicle = frozen && typeof frozen.tripVehicleNo === 'string' ? frozen.tripVehicleNo.trim() : '';
  return Object.assign(names, { vehicleNo: frozenVehicle || '车号待确认', tripLabel });
}

function describeContextChange(frozen, latestWorkList) {
  const before =
    frozen && frozen.tripNo
      ? `第 ${frozen.tripNo} 趟 · 车号 ${frozen.tripVehicleNo || '待确认'}`
      : '原趟（入页冻结）';
  const context = latestWorkList && latestWorkList.context;
  const active = context && context.activeTrip;
  const session = latestWorkList && latestWorkList.session;
  let after = '当前没有活动趟（原趟可能已确认或取消）';
  let changed = false;
  if (context) {
    if (active) {
      after = `第 ${active.tripNo} 趟 · 车号 ${active.vehicleNo || '待确认'}`;
      if (
        frozen &&
        frozen.tripId &&
        (active.id !== frozen.tripId || String(active.vehicleNo || '') !== String(frozen.tripVehicleNo || ''))
      ) {
        changed = true;
      }
    } else {
      changed = Boolean(frozen && frozen.tripId);
      const latest = context.latestSession;
      if (latest && latest.tripNo) {
        const statusText =
          latest.status === 'closed' ? '已关闭' : latest.status === 'open' ? '进行中' : '状态待确认';
        after = `当前没有活动趟（最近作业次：第 ${latest.tripNo} 趟，${statusText}）`;
      }
    }
  } else if (session) {
    if (session.tripId) {
      after = `第 ${session.tripNo || '待确认'} 趟 · 车号 ${session.tripVehicleNo || '待确认'}`;
    }
    changed = Boolean(frozen && frozen.tripId && session.tripId !== frozen.tripId);
  } else if (frozen && frozen.tripId) {
    changed = true;
  }
  return {
    changed,
    before,
    after,
    message:
      `原作业趟次已变化：进入本页时为 ${before}，服务端当前为 ${after}。` +
      '请核对最新车号、收货方后重新确认；系统不会把原请求自动改挂新趟，原待确认请求仍保留在原会话/原趟。',
  };
}

module.exports = {
  freezeWorkContext,
  overlayFrozenSession,
  activeTripFromWorkList,
  sessionMatchesActiveTrip,
  frozenMatchesActiveTrip,
  frozenIdentityKey,
  frozenIdentitiesDiffer,
  presentSiteContext,
  presentFrozenSiteContext,
  describeContextChange,
};

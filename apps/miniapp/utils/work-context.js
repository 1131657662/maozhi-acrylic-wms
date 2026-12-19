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

function presentSiteContext(order, workList) {
  const wlOrder = (workList && workList.order) || {};
  const session = (workList && workList.session) || null;
  const rawOrder = order || {};
  const customerName = safeText(wlOrder.customerName, rawOrder.customerName, '收货方待确认');
  const ownerName = safeText(wlOrder.ownerName, rawOrder.ownerName, '货主待确认');
  const rawWarehouse = safeText(wlOrder.warehouseName, rawOrder.warehouseName, '');
  const warehouseCodes = [wlOrder.warehouseCode, rawOrder.warehouseCode].filter(
    (code) => typeof code === 'string' && code,
  );
  // 后端缺名时可能回退仓库编码；端侧界面不展示内部编码，遇到编码等同值时显示“仓库待确认”。
  const warehouseName = rawWarehouse && !warehouseCodes.includes(rawWarehouse) ? rawWarehouse : '仓库待确认';
  const tripVehicle = session && typeof session.tripVehicleNo === 'string' ? session.tripVehicleNo.trim() : '';
  const orderVehicle = safeText(wlOrder.vehicleNo, rawOrder.vehicleNo, '');
  const vehicleNo = tripVehicle || orderVehicle || '车号待确认';
  const rawTripNo = session && session.tripNo !== null && session.tripNo !== undefined ? Number(session.tripNo) : NaN;
  const tripLabel = Number.isFinite(rawTripNo) && rawTripNo > 0 ? `第 ${rawTripNo} 趟` : '趟号待确认';
  return { customerName, vehicleNo, ownerName, warehouseName, tripLabel };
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
  presentSiteContext,
  describeContextChange,
};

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

function decodeSourceOption(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  try {
    return decodeURIComponent(text);
  } catch (error) {
    return text;
  }
}

/**
 * F-R6-01 来源身份（扫码/手输/选件重 → 本行记录）：
 * 读取 URL 携带的 sessionId/tripId/tripNo/tripVehicleNo；四个字段都没有时返回 null（无来源）。
 * complete=false 表示来源字段缺失/格式不完整，调用方必须按“来源身份无法确认”处理，不得默认绑定最新趟。
 */
function parseSourceIdentity(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const supplied = (key) =>
    Object.prototype.hasOwnProperty.call(opts, key) && opts[key] !== undefined && opts[key] !== null;
  if (!supplied('sessionId') && !supplied('tripId') && !supplied('tripNo') && !supplied('tripVehicleNo')) {
    return null;
  }
  const sessionId = supplied('sessionId') ? decodeSourceOption(opts.sessionId).trim() : '';
  const tripId = supplied('tripId') ? decodeSourceOption(opts.tripId).trim() : '';
  const tripNoText = supplied('tripNo') ? decodeSourceOption(opts.tripNo).trim() : '';
  const tripVehicleNo = supplied('tripVehicleNo') ? decodeSourceOption(opts.tripVehicleNo) : '';
  const tripNoNumber = tripNoText === '' ? NaN : Number(tripNoText);
  const tripNo = Number.isInteger(tripNoNumber) && tripNoNumber > 0 ? tripNoNumber : null;
  const complete = Boolean(sessionId && tripId && tripNo !== null && supplied('tripVehicleNo'));
  return {
    frozen: {
      sessionId,
      tripId: tripId || null,
      tripVehicleNo: tripVehicleNo === null || tripVehicleNo === undefined ? '' : String(tripVehicleNo),
      tripNo,
    },
    complete,
  };
}

/** 三来源进入本行记录时统一携带的冻结身份参数（编码到 URL；来源身份只用于保护/定位，不展示内部 UUID）。 */
function sourceNavigationQuery(frozen) {
  if (!frozen || !frozen.sessionId) return '';
  const encode = (value) => encodeURIComponent(value === null || value === undefined ? '' : String(value));
  return (
    `&sessionId=${encode(frozen.sessionId)}` +
    `&tripId=${encode(frozen.tripId)}` +
    `&tripNo=${encode(frozen.tripNo)}` +
    `&tripVehicleNo=${encode(frozen.tripVehicleNo)}`
  );
}

/** 会话记录与冻结身份是否完全一致（id、tripId、车号、趟号）。 */
function sessionIdentityMatches(session, frozen) {
  if (!session || !frozen) return false;
  if (String(session.id || '') !== String(frozen.sessionId || '')) return false;
  if (String(session.tripId || '') !== String(frozen.tripId || '')) return false;
  if (
    String(session.tripVehicleNo == null ? '' : session.tripVehicleNo) !==
    String(frozen.tripVehicleNo == null ? '' : frozen.tripVehicleNo)
  ) {
    return false;
  }
  const sessionTripNo = session.tripNo == null || session.tripNo === '' ? null : Number(session.tripNo);
  const frozenTripNo = frozen.tripNo == null || frozen.tripNo === '' ? null : Number(frozen.tripNo);
  return sessionTripNo !== null && frozenTripNo !== null && sessionTripNo === frozenTripNo;
}

/**
 * F-R6-01 来源会话核对：
 * 来源身份完整 → 按来源 sessionId 读回的清单 session 与冻结身份一致 → 当前活动趟存在且与冻结一致 →
 * 来源会话正是当前 open 的活动趟会话 → 最新会话仍是来源会话。
 * 任一不满足返回 ok=false；调用方必须保留原冻结身份/来源记录并禁止写入。
 */
function evaluateSourceContext(source, sourceList, latestList) {
  const frozen = source && source.frozen;
  if (
    !source ||
    !source.complete ||
    !frozen ||
    !frozen.sessionId ||
    !frozen.tripId ||
    frozen.tripNo === null ||
    frozen.tripNo === undefined
  ) {
    return { ok: false, changed: true, reason: 'source_incomplete' };
  }
  const sourceSession = sourceList && typeof sourceList === 'object' ? sourceList.session : null;
  if (!sourceSession) return { ok: false, changed: true, reason: 'source_unreadable' };
  if (!sessionIdentityMatches(sourceSession, frozen)) {
    return { ok: false, changed: true, reason: 'source_mismatch' };
  }
  const activeTrip = activeTripFromWorkList(latestList);
  if (!activeTrip) return { ok: false, changed: true, reason: 'no_active_trip' };
  if (!frozenMatchesActiveTrip(frozen, activeTrip)) {
    return { ok: false, changed: true, reason: 'active_trip_changed' };
  }
  if (!sessionMatchesActiveTrip(sourceSession, activeTrip)) {
    return { ok: false, changed: true, reason: 'source_not_open' };
  }
  const latestSession = latestList && latestList.session;
  if (
    !latestSession ||
    String(latestSession.id || '') !== String(frozen.sessionId) ||
    !sessionMatchesActiveTrip(latestSession, activeTrip)
  ) {
    return { ok: false, changed: true, reason: 'latest_session_changed' };
  }
  return { ok: true, changed: false, reason: '' };
}

/**
 * 已冻结页面（无来源或显式重新确认后）重新加载时的核对：不自动改绑，不满足即禁止写入。
 * 旧服务缺 context 字段时保持既有 frozen 行为（无法核对当前活动趟）。
 */
function evaluateFrozenContext(frozen, latestList) {
  if (!frozen || !frozen.sessionId) return { ok: false, changed: true, reason: 'frozen_missing' };
  const hasContext = Boolean(latestList && latestList.context && typeof latestList.context === 'object');
  if (!hasContext) return { ok: true, changed: false, reason: '' };
  const activeTrip = activeTripFromWorkList(latestList);
  if (!activeTrip) return { ok: false, changed: true, reason: 'no_active_trip' };
  if (!frozenMatchesActiveTrip(frozen, activeTrip)) {
    return { ok: false, changed: true, reason: 'active_trip_changed' };
  }
  const latestSession = latestList && latestList.session;
  if (
    !latestSession ||
    String(latestSession.id || '') !== String(frozen.sessionId) ||
    !sessionMatchesActiveTrip(latestSession, activeTrip)
  ) {
    return { ok: false, changed: true, reason: 'latest_session_changed' };
  }
  return { ok: true, changed: false, reason: '' };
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
        after = `当前没有活动趟（最近一趟：第 ${latest.tripNo} 趟，${statusText}）`;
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
      `原趟已变化：进入本页时为 ${before}，当前现场为 ${after}。` +
      '请核对最新车号、收货方后重新确认；系统不会把上一笔未确认操作自动改挂新趟，上一笔记录仍保留在原趟。',
  };
}

/**
 * F-R6-01 来源核对失败/变化提示：即使当前活动趟与冻结一致（如同趟换了最新记录/来源会话已关闭），
 * 只要来源核对未通过就必须给出原趟变化提示，不得静默放行。
 */
function describeSourceContextChange(frozen, latestList, reason) {
  const base = describeContextChange(frozen, latestList);
  if (reason === 'source_incomplete' || reason === 'source_unreadable' || reason === 'source_mismatch') {
    const what =
      reason === 'source_mismatch'
        ? '进入本页时携带的原趟信息与读取到的原趟记录不一致'
        : '未能核对进入本页时的原趟记录';
    return {
      changed: true,
      before: base.before,
      after: base.after,
      message:
        `原趟已变化：${what}，已保留原趟信息与原记录展示并禁止提交。` +
        `当前现场为 ${base.after}。请核对最新车号、收货方后重新确认当前现场；系统不会把上一笔未确认操作自动改挂新趟，上一笔记录仍保留在原趟。`,
    };
  }
  if (base.changed) return base;
  return {
    changed: true,
    before: base.before,
    after: base.after,
    message:
      `原趟已变化：进入本页时为 ${base.before}，当前现场为 ${base.after}，但进入时使用的原趟记录已不是当前进行中的本趟。` +
      '请核对最新车号、收货方后重新确认当前现场；系统不会把上一笔未确认操作自动改挂新趟，上一笔记录仍保留在原趟。',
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
  parseSourceIdentity,
  sourceNavigationQuery,
  sessionIdentityMatches,
  evaluateSourceContext,
  evaluateFrozenContext,
  presentSiteContext,
  presentFrozenSiteContext,
  describeContextChange,
  describeSourceContextChange,
};

const api = require('../../utils/api');
const { createAppError, errorText, isCancelled, isOutcomeUnknown } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { formatKg, formatTonnesText, formatDateTime } = require('../../utils/format');
const { entryMethodLabel } = require('../../utils/labels');
const workClient = require('../../utils/work-client');
const { getPendingAction } = require('../../utils/pending-action');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const { describePendingAction } = require('../../utils/work-recovery');
const pendingRelease = require('../../utils/pending-release');
const { validateBarcodeInput, pendingView } = require('../../utils/barcode-entry');
const { getSessionMeta } = require('../../utils/session');
const bucketView = require('../../utils/bucket-view');
const { presentLineRecordView, isEffectiveItem } = require('../../utils/ops-present');
const {
  loadActiveDefinitions,
  beginFieldLoad,
  isFieldLoadCurrent,
  invalidateFieldLoads,
} = require('../../utils/custom-definitions');
const {
  buildCustomFieldRows,
  buildContextLineFieldRows,
  fieldContextLineTypes,
  hasAnyCustomFieldValue,
} = require('../../utils/custom-display');
const { loadDocumentFieldContext } = require('../../utils/field-context');
const {
  overlayFrozenSession,
  activeTripFromWorkList,
  frozenMatchesActiveTrip,
  presentSiteContext,
  presentFrozenSiteContext,
  describeContextChange,
  describeSourceContextChange,
  frozenIdentitiesDiffer,
  parseSourceIdentity,
  evaluateSourceContext,
  evaluateFrozenContext,
} = require('../../utils/work-context');
const contextSync = require('../../utils/context-sync');

const SOURCE_ENTRIES = ['scan', 'manual', 'bucket'];

const SOURCE_LABELS = {
  scan: '返回扫码',
  manual: '返回手输',
  bucket: '返回选件重',
  detail: '返回详情',
  review: '返回本趟复核',
};

function emptyReplaceDialog() {
  return {
    show: false,
    itemId: '',
    sessionId: '',
    lineId: '',
    lineNo: 0,
    lineLabel: '',
    customerName: '',
    orderNo: '',
    methodLabel: '',
    oldBarcode: '',
    oldDetailText: '',
    oldQuantityText: '',
    oldWeightText: '',
    barcode: '',
    reason: '',
    submitting: false,
    error: '',
  };
}

function currentActor() {
  const meta = getSessionMeta();
  return meta && typeof meta.username === 'string' ? meta.username : '';
}

/** 来源会话清单未能读取时的安全占位：只保留原冻结身份，不拿最新趟记录冒充来源记录。 */
function emptyFrozenWorkList(latestList, frozen) {
  const base = latestList && typeof latestList === 'object' ? latestList : {};
  const baseSession = base.session && typeof base.session === 'object' ? base.session : {};
  return {
    order: base.order || null,
    lines: base.lines || [],
    context: base.context,
    session: {
      id: frozen.sessionId,
      orderId: baseSession.orderId || '',
      tripId: frozen.tripId,
      tripNo: frozen.tripNo,
      tripVehicleNo: frozen.tripVehicleNo,
      status: 'closed',
    },
    items: [],
    events: [],
    summary: {
      itemCount: 0,
      packages: 0,
      weightGrams: 0,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
    confirmed: base.confirmed || { matched: false, packages: null, weightGrams: null, lines: [] },
  };
}

/** F-R6-01 显式重新确认的二次确认文案：列明原趟与当前现场，说明取消/确认的影响。 */
function buildReconfirmConfirmText(frozen, latestSite) {
  const beforeTrip = frozen && frozen.tripNo ? `第 ${frozen.tripNo} 趟` : '原趟';
  const beforeVehicle = frozen && frozen.tripVehicleNo ? ` · 车号 ${frozen.tripVehicleNo}` : '';
  let after = '当前现场（确认后重新读取）';
  if (latestSite) {
    if (latestSite.tripLabel === '当前没有活动趟') after = '当前没有活动趟';
    else after = `${latestSite.tripLabel || '趟号待确认'} · 车号 ${latestSite.vehicleNo || '车号待确认'}`;
  }
  const intro =
    frozen && frozen.sessionId
      ? `进入本页时的原趟为 ${beforeTrip}${beforeVehicle}；当前现场为 ${after}。`
      : `进入本页时未能核对原趟信息；当前现场为 ${after}。`;
  return (
    `${intro}\n` +
    '重新确认后将按当前现场重新读取本趟记录；若已换趟或换车号，原趟的条码、手输、件重选择和换包草稿不会带到新趟，需要重新扫码、输入或选择。\n' +
    '取消将保留原趟记录展示、变化提示与当前输入，不会改变任何记录。'
  );
}

/** 三来源入口未携带可核对的冻结身份时的安全占位：不展示最新趟记录冒充来源记录。 */
function emptyUnboundWorkList(latestList) {
  const base = latestList && typeof latestList === 'object' ? latestList : {};
  return {
    order: base.order || null,
    lines: base.lines || [],
    context: base.context,
    session: null,
    items: [],
    events: [],
    summary: {
      itemCount: 0,
      packages: 0,
      weightGrams: 0,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
    confirmed: base.confirmed || { matched: false, packages: null, weightGrams: null, lines: [] },
  };
}

/** 三来源入口未携带冻结身份：fail-closed，明确提示原趟无法核对并禁止提交（不默认绑定最新趟）。 */
function describeMissingSourceContext(latestSite) {
  let after = '当前现场待确认';
  if (latestSite) {
    if (latestSite.tripLabel === '当前没有活动趟') after = '当前没有活动趟';
    else after = `${latestSite.tripLabel || '趟号待确认'} · 车号 ${latestSite.vehicleNo || '车号待确认'}`;
  }
  return (
    `原趟已变化：未能核对进入本页时的原趟信息，已禁止提交并保留重新确认入口。当前现场为 ${after}。` +
    '请核对最新车号、收货方后重新确认当前现场；系统不会把上一笔未确认操作自动改挂新趟。'
  );
}

Page({
  data: {
    orderId: '',
    lineId: '',
    from: '',
    backLabel: '返回',
    context: null,
    progress: null,
    validItems: [],
    validCount: 0,
    validRawCount: 0,
    pendingItems: [],
    historyItems: [],
    hasCurrentSession: false,
    loading: false,
    error: '',
    busyItemId: '',
    actionError: '',
    actionErrorCode: '',
    unknown: false,
    result: null,
    pendingNotice: null,
    contextChanged: '',
    latestSite: null,
    replaceDialog: emptyReplaceDialog(),
  },

  onLoad(options) {
    const orderId = options && options.orderId ? decodeURIComponent(options.orderId) : '';
    const lineId = options && options.lineId ? decodeURIComponent(options.lineId) : '';
    const from = options && options.from ? decodeURIComponent(String(options.from)) : '';
    this._expandedGroups = {};
    // F-R6-01：扫码/手输/选件重进入时携带的冻结来源身份；无来源（如 from=detail）保持既定首次进入行为。
    this._sourceIdentity = parseSourceIdentity(options);
    // 三入口未携带任何冻结来源身份时不得默认绑定最新活动趟；仅 detail/无来源 review 保留既定首次进入行为。
    this._sourceRequired = !this._sourceIdentity && SOURCE_ENTRIES.includes(from);
    this._contextBlocked = false;
    this._contextBlockedMessage = '';
    this.setData(
      Object.assign(
        {
          orderId,
          lineId,
          from,
          backLabel: SOURCE_LABELS[from] || '返回',
        },
        pendingView(),
      ),
    );
    if (!orderId || !lineId) {
      this.setData({ error: '缺少原行引用，请返回发货详情重新选择原行' });
      return;
    }
    this.load();
  },

  onShow() {
    if (!this.data.orderId) return;
    this.setData(pendingView());
    if (this.data.context && this._loadedOnce && !this.data.loading) this.load(true);
    else if (!this.data.context && !this.data.loading) this.load();
  },

  onUnload() {
    invalidateFieldLoads(this);
  },

  retry() {
    this.load();
  },

  goBack() {
    const fallback = () => {
      if (this.data.from === 'detail' || !this.data.from) {
        wx.redirectTo({
          url: `/pages/detail/index?id=${encodeURIComponent(this.data.orderId)}`,
        });
      }
    };
    if (typeof wx.navigateBack === 'function') {
      wx.navigateBack({ delta: 1, fail: fallback });
    } else {
      fallback();
    }
  },

  applyListView(view) {
    this._view = view;
    if (!view) return;
    invalidateFieldLoads(this);
    this.setData({
      context: Object.assign({}, view.header, this.lineFieldPatch()),
      progress: view.progress,
      validItems: view.validItems,
      validCount: view.validCount || 0,
      validRawCount: view.validRawCount || 0,
      pendingItems: view.pendingItems,
      historyItems: view.historyItems,
      hasCurrentSession: view.hasCurrentSession !== false,
    });
    this.loadLineFieldRows();
  },

  lineFieldPatch() {
    const patch = { fieldRows: this._lineFieldRows || [] };
    if (this._lineProductFieldRows && this._lineProductFieldRows.length) {
      patch.productFieldRows = this._lineProductFieldRows;
    }
    if (this._lineBatchFieldRows && this._lineBatchFieldRows.length) {
      patch.batchFieldRows = this._lineBatchFieldRows;
    }
    if (this._lineOwnerFieldRows && this._lineOwnerFieldRows.length) {
      patch.ownerFieldRows = this._lineOwnerFieldRows;
    }
    return patch;
  },

  applyLineFieldPatch() {
    const next = Object.assign({}, this.data.context, this.lineFieldPatch());
    if (!this._lineProductFieldRows || !this._lineProductFieldRows.length) delete next.productFieldRows;
    if (!this._lineBatchFieldRows || !this._lineBatchFieldRows.length) delete next.batchFieldRows;
    if (!this._lineOwnerFieldRows || !this._lineOwnerFieldRows.length) delete next.ownerFieldRows;
    this.setData({ context: next });
  },

  loadLineFieldRows() {
    const raw = this._lineRawFields || {};
    const expectedOrderId = this.data.orderId || '';
    const expectedLineId = this.data.lineId || '';
    const token = beginFieldLoad(this);
    loadDocumentFieldContext('outbound', expectedOrderId).then((context) => {
      if (!isFieldLoadCurrent(this, token)) return;
      if (this.data.orderId !== expectedOrderId || this.data.lineId !== expectedLineId) return;
      if (!this.data.context) return;
      const contextUsable = Boolean(
        context && context.linesById && context.linesById.has(expectedLineId),
      );
      const types = contextUsable
        ? fieldContextLineTypes(context, expectedLineId, 'outbound_line')
        : [];
      if (!contextUsable && hasAnyCustomFieldValue(raw)) types.push('outbound_line');
      if (!types.length) {
        this._lineFieldRows = [];
        this._lineProductFieldRows = [];
        this._lineBatchFieldRows = [];
        this._lineOwnerFieldRows = [];
        this.applyLineFieldPatch();
        return;
      }
      loadActiveDefinitions(types).then((defs) => {
        if (!isFieldLoadCurrent(this, token)) return;
        if (this.data.orderId !== expectedOrderId || this.data.lineId !== expectedLineId) return;
        if (!this.data.context) return;
        let nextRows = contextUsable
          ? buildContextLineFieldRows(context, expectedLineId, defs, 'outbound_line')
          : null;
        if (!nextRows) {
          nextRows = {
            fieldRows: buildCustomFieldRows((defs && defs.outbound_line) || [], raw),
            productFieldRows: [],
            batchFieldRows: [],
            ownerFieldRows: [],
          };
        }
        this._lineFieldRows = nextRows.fieldRows || [];
        this._lineProductFieldRows = nextRows.productFieldRows || [];
        this._lineBatchFieldRows = nextRows.batchFieldRows || [];
        this._lineOwnerFieldRows = nextRows.ownerFieldRows || [];
        this.applyLineFieldPatch();
      });
    });
  },

  buildView(shownList) {
    const order = this._order;
    return presentLineRecordView(order, this.data.lineId, shownList, {
      frozen: this._frozen,
      site: this._frozen
        ? presentFrozenSiteContext(order, this._frozen, shownList)
        : presentSiteContext(order, shownList),
      expandedGroups: this._expandedGroups || {},
    });
  },

  async load(silent) {
    if (this.data.loading) return;
    if (!silent) this.setData({ loading: true, error: '' });
    try {
      const [order, latestList] = await Promise.all([
        api.getOrder(this.data.orderId, { taskKey: 'line-record-order' }),
        api.getWorkList(this.data.orderId, undefined, { taskKey: 'line-record-work-list' }),
      ]);
      this._order = order;
      const orderLines = order && Array.isArray(order.lines) ? order.lines : [];
      const currentLine = orderLines.find((line) => line && line.id === this.data.lineId);
      this._lineRawFields =
        currentLine &&
        currentLine.customFields &&
        typeof currentLine.customFields === 'object' &&
        !Array.isArray(currentLine.customFields)
          ? currentLine.customFields
          : {};
      this._lineFieldRows = [];
      this._lineProductFieldRows = [];
      this._lineBatchFieldRows = [];
      this._lineOwnerFieldRows = [];
      let workList = latestList;
      let binding = null;
      let contextChanged = '';
      let latestSite = null;
      const sourceIdentity = !this._reconfirmMode ? this._sourceIdentity : null;
      const sourceRequired = !this._reconfirmMode && !sourceIdentity && this._sourceRequired;
      let sourceResolved = false;
      if (sourceIdentity) {
        // 有来源身份时不得先 bindContextFromList 默认绑定最新活动趟；
        // 先按来源 sessionId 读取来源会话清单，再核对 session/trip/车号/趟号。
        let sourceList = null;
        try {
          const fetched = await api.getWorkList(this.data.orderId, sourceIdentity.frozen.sessionId, {
            taskKey: 'line-record-source-list',
          });
          if (fetched && typeof fetched === 'object') sourceList = fetched;
        } catch (error) {
          if (isCancelled(error)) return;
          sourceList = null;
        }
        sourceResolved = true;
        this._frozen = sourceIdentity.frozen;
        const evaluation = evaluateSourceContext(sourceIdentity, sourceList, latestList);
        if (evaluation.ok) {
          this._contextBlocked = false;
          this._contextBlockedMessage = '';
          workList = sourceList;
        } else {
          const info = describeSourceContextChange(sourceIdentity.frozen, latestList, evaluation.reason);
          contextChanged = info.message;
          this._contextBlocked = true;
          this._contextBlockedMessage = contextChanged;
          latestSite = latestList ? presentSiteContext(order, latestList) : null;
          // 保留原冻结身份/来源记录展示；来源清单读取失败时保留已有来源记录或空展示，不拿最新趟记录冒充。
          workList = sourceList || this._workList || emptyFrozenWorkList(latestList, sourceIdentity.frozen);
        }
      } else if (sourceRequired) {
        // 扫码/手输/选件重进入却未携带冻结来源身份（如来源页当时无活动趟）：不得静默绑定最新趟。
        this._frozen = null;
        latestSite = latestList ? presentSiteContext(order, latestList) : null;
        contextChanged = describeMissingSourceContext(latestSite);
        this._contextBlocked = true;
        this._contextBlockedMessage = contextChanged;
        workList = emptyUnboundWorkList(latestList);
        sourceResolved = true;
      } else if (!this._frozen) {
        binding = await contextSync.bindContextFromList(this.data.orderId, latestList, {
          mode: this._reconfirmMode ? 'reconfirm' : 'entry',
          taskKey: 'line-record-context-bind',
        });
        workList = binding.list || latestList;
        if (binding.frozen) this._frozen = binding.frozen;
        if (!this._frozen && binding && (binding.noActiveTrip || binding.contextMissing)) {
          contextChanged = contextSync.noActiveTripMessage();
          latestSite = presentSiteContext(order, workList);
          this._contextBlocked = true;
          this._contextBlockedMessage = contextChanged;
        } else if (this._frozen) {
          const evaluation = evaluateFrozenContext(this._frozen, workList);
          if (!evaluation.ok) {
            const info = describeSourceContextChange(this._frozen, workList, evaluation.reason);
            contextChanged = info.message;
            latestSite = presentSiteContext(order, workList);
            this._contextBlocked = true;
            this._contextBlockedMessage = contextChanged;
          } else {
            this._contextBlocked = false;
            this._contextBlockedMessage = '';
          }
        }
      } else {
        // 已冻结（无来源或显式重新确认后）：每次 reload 都按最新清单核对，不静默改绑最新趟。
        const evaluation = evaluateFrozenContext(this._frozen, latestList);
        if (!evaluation.ok) {
          const info = describeSourceContextChange(this._frozen, latestList, evaluation.reason);
          contextChanged = info.message;
          latestSite = presentSiteContext(order, latestList);
          this._contextBlocked = true;
          this._contextBlockedMessage = contextChanged;
        } else {
          this._contextBlocked = false;
          this._contextBlockedMessage = '';
        }
      }
      if (
        !sourceResolved &&
        this._frozen &&
        workList &&
        workList.session &&
        workList.session.id !== this._frozen.sessionId
      ) {
        // 冻结的原趟会话仍是展示/操作对象：读取原会话清单，避免把最新其他趟作业混入本行记录。
        try {
          const frozenList = await api.getWorkList(this.data.orderId, this._frozen.sessionId, {
            taskKey: 'line-record-frozen-list',
          });
          if (frozenList && Array.isArray(frozenList.items)) workList = frozenList;
        } catch (error) {
          // 保持已读取的清单，不改变冻结身份。
        }
      }
      const shownList = overlayFrozenSession(workList, this._frozen);
      const view = this.buildView(shownList);
      if (!view) {
        throw createAppError('LINE_NOT_IN_ORDER', '所选原行不在当前出库单中，请返回发货详情重新选择');
      }
      this._workList = shownList;
      this.applyListView(view);
      this.setData(
        Object.assign({ loading: false, error: '', contextChanged, latestSite }, pendingView()),
      );
      this._loadedOnce = true;
      if (binding && binding.recoveryResult) {
        const message = describeRecoveryResult(binding.recoveryResult);
        this.setData(Object.assign({ result: message, unknown: Boolean(getPendingAction()) }, pendingView()));
        wx.showToast({ title: message.title, icon: 'none' });
      }
    } catch (error) {
      if (isCancelled(error)) return;
      if (silent) {
        this.setData({ loading: false });
        return;
      }
      this.setData({ loading: false, error: errorText(error) });
    }
  },

  findRawEffectiveItem(itemId) {
    if (!itemId) return null;
    const frozen = this._frozen;
    if (!frozen || !frozen.sessionId) return null;
    const items =
      this._workList && Array.isArray(this._workList.items) ? this._workList.items : [];
    return (
      items.find(
        (item) =>
          item &&
          item.id === itemId &&
          item.lineId === this.data.lineId &&
          item.sessionId === frozen.sessionId &&
          isEffectiveItem(item),
      ) || null
    );
  },

  /** 当前是否仍可写入：活动趟存在且与入页冻结身份一致（不改变原趟 guard 语义）。 */
  writableGuard() {
    const frozen = this._frozen;
    if (this._contextBlocked) {
      return '原趟已变化，不能继续操作；请重新确认当前现场后再操作。';
    }
    if (!frozen || !frozen.sessionId) {
      return '当前没有可用的进行中本趟，请先重新读取并按当前现场确认后再操作。';
    }
    const activeTrip = activeTripFromWorkList(this._workList);
    if (!activeTrip) {
      return '当前没有进行中的本趟作业，暂不能提交；请等待网页端开启新趟并重新确认现场后再操作。';
    }
    if (!frozenMatchesActiveTrip(frozen, activeTrip)) {
      return '原趟已变化，不能继续操作；请重新确认当前现场后再操作。';
    }
    return '';
  },

  replaceGuard(item) {
    const base = this.writableGuard();
    if (base) return base.replace('不能继续操作', '不能继续换包');
    if (!item) return '未找到要换包的记录，请刷新本行记录后重试。';
    if (String(item.sessionId) !== String(this._frozen.sessionId)) {
      return '该记录不属于当前本趟，不能换包；请刷新本行记录后重试。';
    }
    return '';
  },

  toggleMembers(event) {
    const id = event && event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset.id : '';
    if (!id) return;
    if (!this._expandedGroups) this._expandedGroups = {};
    this._expandedGroups[id] = !this._expandedGroups[id];
    const expanded = Boolean(this._expandedGroups[id]);
    const validItems = (this.data.validItems || []).map((entry) => {
      if (entry.id !== id || !entry.isGroup) return entry;
      return Object.assign({}, entry, {
        expanded,
        toggleLabel: expanded ? '收起成员' : `展开成员（${(entry.members || []).length} 条）`,
      });
    });
    this.setData({ validItems });
  },

  /** 撤回入口：选件重聚合组每次减 1 件（LIFO 目标，原子 saveWorkList）；条码项整项撤回（1 件/包）。 */
  async revokeItem(event) {
    if (this.data.busyItemId || this.data.replaceDialog.submitting) return;
    if (getPendingAction()) {
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      this.setData(pendingView());
      return;
    }
    const id = event && event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset.id : '';
    const entry = (this.data.validItems || []).find((item) => item.id === id) || null;
    if (!entry) return;
    if (entry.isGroup) {
      await this.reduceSelectGroup(entry);
      return;
    }
    this.revokeBarcodeItem(entry);
  },

  revokeBarcodeItem(entry) {
    const guardMessage = this.writableGuard();
    if (guardMessage) {
      const message = this.data.contextChanged && /当前没有活动趟/.test(this.data.contextChanged)
        ? this.data.contextChanged
        : guardMessage;
      this.setData({ actionError: message, actionErrorCode: 'WORK_CONTEXT_MISSING' });
      wx.showToast({ title: '当前不能提交，请先核对现场', icon: 'none' });
      return;
    }
    const raw = this.findRawEffectiveItem(entry.id);
    if (!raw) {
      this.setData({ actionError: '未找到要撤回的记录，请刷新本行记录后重试', actionErrorCode: 'ITEM_NOT_FOUND' });
      return;
    }
    const ctx = this.data.context || {};
    const unit = ctx.unit || entry.unit || '件';
    const count = Number(raw.pieceCount) || 0;
    const qtyLabel = `${count} ${unit}`;
    const lines = [
      `${ctx.customerName || '收货方待确认'} · ${ctx.orderNo || '单号待确认'} · ${ctx.lineLabel || `第 ${ctx.lineNo || 0} 行`} · ${ctx.tripLabel || '趟号待确认'}`,
      `方式：${entry.entryMethodLabel} · 条码 ${entry.headline} · 单${unit} ${formatKg(raw.unitWeightGrams)}`,
      `数量：${entry.quantityText} · ${entry.weightText}`,
      count === 1
        ? `本次整项撤回：整项数量 ${qtyLabel}，原记录保留为已撤回历史。`
        : `本次撤回整项：整项数量 ${qtyLabel}，原记录保留为已撤回历史。`,
      '取消不改变任何记录；实发仍以网页端确认为准。',
    ];
    wx.showModal({
      title: `撤回 ${qtyLabel}`,
      content: lines.join('\n'),
      confirmText: '确认撤回',
      cancelText: '取消',
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ busyItemId: entry.id, actionError: '', actionErrorCode: '', result: null });
        try {
          const sessionId = this._frozen.sessionId;
          const outcome = await workClient.revokeItem(this.data.orderId, sessionId, raw.id, this._frozen);
          await this.applyRevokeOutcome(outcome, { count, unit });
        } catch (error) {
          if (isCancelled(error)) return;
          await this.handleActionError(error);
        } finally {
          this.setData({ busyItemId: '' });
        }
      },
    });
  },

  /** G-01：本行记录选件重桶每次减 1 件；多件目标原子 replace 为少 1 件，1 件才整项撤回。 */
  async reduceSelectGroup(entry) {
    const guardMessage = this.writableGuard();
    if (guardMessage) {
      this.setData({ actionError: guardMessage, actionErrorCode: 'WORK_CONTEXT_MISSING' });
      wx.showToast({ title: '当前不能提交，请先核对现场', icon: 'none' });
      return;
    }
    const actor = currentActor();
    const plan = bucketView.planStepChange(
      {
        items: (this._workList && this._workList.items) || [],
        lineId: this.data.lineId,
        sessionId: this._frozen.sessionId,
        bucket: {
          batchId: entry.batchId || null,
          grade: entry.grade === undefined ? null : entry.grade,
          pieceWeightGrams: entry.pieceWeightGrams,
          pieces: 0,
        },
        actor,
      },
      -1,
    );
    if (!plan.ok) {
      this.setData({
        actionError: plan.error || '当前无法减少该组数量，请刷新本行记录核对后重试',
        actionErrorCode: 'VALIDATION_ERROR',
      });
      return;
    }
    if (plan.noop) {
      await this.load(true);
      return;
    }
    if (plan.needReview || plan.undetermined) {
      const message = '无法确认这条记录的原操作人或记录归属，已停止撤回；请先核对本行记录后再试。';
      this.setData({ actionError: message, actionErrorCode: 'ACTOR_UNDETERMINED' });
      wx.showToast({ title: '无法确认原操作人，请先核对', icon: 'none' });
      return;
    }
    const target = plan.targets && plan.targets[0];
    if (
      !target ||
      !target.id ||
      target.sessionId !== this._frozen.sessionId ||
      target.lineId !== this.data.lineId ||
      !isEffectiveItem(target) ||
      target.entryMethod !== 'select'
    ) {
      this.setData({
        actionError: '无法确认要撤回的目标记录或记录归属，已停止撤回；请刷新本行记录核对后再试。',
        actionErrorCode: 'TARGET_UNDETERMINED',
      });
      wx.showToast({ title: '请刷新本行记录核对', icon: 'none' });
      return;
    }
    const owner = typeof target.recordedBy === 'string' ? target.recordedBy : '';
    if (!owner || !actor) {
      this.setData({
        actionError: '无法确认这条记录的原操作人或记录归属，已停止撤回；请先核对本行记录后再试。',
        actionErrorCode: 'ACTOR_UNDETERMINED',
      });
      wx.showToast({ title: '无法确认原操作人，请先核对', icon: 'none' });
      return;
    }
    const otherOperator = owner !== actor;
    const ctx = this.data.context || {};
    const targetCount = Number(target.pieceCount) || 0;
    const groupTotal = Number(entry.totalPieces) || plan.currentTotal;
    const afterTotal = plan.targetTotal;
    const lines = [
      `${ctx.customerName || '收货方待确认'} · ${ctx.orderNo || '单号待确认'} · ${ctx.lineLabel || `第 ${ctx.lineNo || 0} 行`} · ${ctx.tripLabel || '趟号待确认'}`,
      `方式：选件重 · 批号 ${entry.batchNoText} · 等级 ${entry.gradeText} · 单件 ${formatKg(entry.pieceWeightGrams)}`,
      `目标记录：原操作人 ${owner} · ${targetCount} 件 · ${formatTonnesText(target.weightGrams)} · ${formatDateTime(target.recordedAt)}`,
    ];
    if (otherOperator) {
      lines.push('该记录不是当前账号登记，请先核对原操作人、数量与时间；确认后才撤回 1 件。');
    }
    lines.push(
      targetCount > 1
        ? `本次撤回 1 件：目标记录由 ${targetCount} 件替换为 ${targetCount - 1} 件（新记录记在当前账号名下），原记录保留为已被替换历史。`
        : '本次整项撤回：整项数量 1 件，原记录保留为已撤回历史。',
    );
    lines.push(`本组本趟已记 ${groupTotal} 件 → ${afterTotal} 件；取消不改变任何记录。实发仍以网页端确认为准。`);
    const title = otherOperator
      ? '他人记录：核对后撤回 1 件'
      : targetCount > 1
        ? '确认撤回 1 件'
        : '确认整项撤回 1 件';
    wx.showModal({
      title,
      content: lines.join('\n'),
      confirmText: '确认撤回',
      cancelText: '取消',
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ busyItemId: entry.id, actionError: '', actionErrorCode: '', result: null, unknown: false });
        try {
          const session = this._workList && this._workList.session;
          const version = session && Number.isInteger(session.version) ? session.version : null;
          if (version === null) {
            throw createAppError('LIST_VERSION_MISSING', '本趟记录版本暂不可用，请刷新本行记录核对后重试');
          }
          const outcome = await workClient.saveWorkList(
            this.data.orderId,
            this._frozen.sessionId,
            plan.operations,
            version,
            this._frozen,
          );
          await this.applyReduceOutcome(outcome, { targetCount });
        } catch (error) {
          if (isCancelled(error)) return;
          await this.handleActionError(error);
        } finally {
          this.setData({ busyItemId: '' });
        }
      },
    });
  },

  refreshListViewFrom(outcome) {
    if (!outcome || !outcome.list) return;
    const shownList = overlayFrozenSession(outcome.list, this._frozen);
    this._workList = shownList;
    const view = this.buildView(shownList);
    if (view) this.applyListView(view);
    this.noteFrozenOutcomeContext(outcome.list);
  },

  /** 写结果刷新后若最新现场已不再是冻结的本趟，立即回到禁止提交并提示重新确认（不自动改绑）。 */
  noteFrozenOutcomeContext(list) {
    if (!this._frozen || !list || this._contextBlocked) return;
    const evaluation = evaluateFrozenContext(this._frozen, list);
    if (evaluation.ok) return;
    const info = describeSourceContextChange(this._frozen, list, evaluation.reason);
    this._contextBlocked = true;
    this._contextBlockedMessage = info.message;
    this.setData({ contextChanged: info.message, latestSite: presentSiteContext(this._order, list) });
  },

  async applyRevokeOutcome(outcome, meta) {
    this.refreshListViewFrom(outcome);
    const info = meta || { count: 1, unit: '件' };
    const qtyLabel = `${info.count} ${info.unit}`;
    if (outcome && outcome.state === 'resolved') {
      this.setData(
        Object.assign(
          {
            result: {
              tone: 'success',
              title: `已撤回 ${qtyLabel}`,
              message: '原记录保留为已撤回历史，不计入本行已记；实发仍以网页端确认为准。',
            },
            unknown: false,
          },
          pendingView(),
        ),
      );
      wx.showToast({ title: `已撤回 ${qtyLabel}`, icon: 'none' });
      return;
    }
    if (outcome && outcome.state === 'unconfirmed') {
      this.setData(
        Object.assign(
          {
            actionError: '撤回结果尚未确认，请核对本行记录或重试上一笔操作',
            actionErrorCode: 'RESULT_UNCONFIRMED',
            unknown: true,
            result: null,
          },
          pendingView(),
        ),
      );
      return;
    }
    if (outcome && outcome.state === 'conflict') {
      this.setData(
        Object.assign(
          {
            actionError: outcome.message || '记录状态已变化，请核对本行记录',
            actionErrorCode: 'CONFLICT',
            unknown: false,
            result: null,
          },
          pendingView(),
        ),
      );
      return;
    }
    this.setData(Object.assign({ result: outcome ? describeRecoveryResult(outcome) : null }, pendingView()));
  },

  async applyReduceOutcome(outcome, meta) {
    this.refreshListViewFrom(outcome);
    const info = meta || { targetCount: 1 };
    if (outcome && outcome.state === 'applied') {
      const replaced = info.targetCount > 1;
      this.setData(
        Object.assign(
          {
            result: {
              tone: 'success',
              title: '已撤回 1 件',
              message: replaced
                ? '目标记录已替换为少 1 件的新记录，原记录保留为已被替换历史；实发仍以网页端确认为准。'
                : '目标记录已整项撤回（整项数量 1 件），原记录保留为已撤回历史；实发仍以网页端确认为准。',
            },
            unknown: false,
          },
          pendingView(),
        ),
      );
      wx.showToast({ title: '已撤回 1 件', icon: 'none' });
      return;
    }
    if (outcome && outcome.state === 'unconfirmed') {
      this.setData(
        Object.assign(
          {
            actionError: '撤回结果尚未确认，请核对本行记录或重试上一笔操作',
            actionErrorCode: 'RESULT_UNCONFIRMED',
            unknown: true,
            result: null,
          },
          pendingView(),
        ),
      );
      return;
    }
    if (outcome && outcome.state === 'conflict') {
      this.setData(
        Object.assign(
          {
            actionError: outcome.message || '记录状态已变化，请核对本行记录',
            actionErrorCode: 'CONFLICT',
            unknown: false,
            result: null,
          },
          pendingView(),
        ),
      );
      return;
    }
    this.setData(Object.assign({ result: outcome ? describeRecoveryResult(outcome) : null }, pendingView()));
  },

  openReplace(event) {
    if (this.data.busyItemId || this.data.replaceDialog.submitting) return;
    if (getPendingAction()) {
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      this.setData(pendingView());
      return;
    }
    const itemId = event && event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset.id : '';
    const raw = this.findRawEffectiveItem(itemId);
    if (!raw) {
      this.setData({ actionError: '未找到要换包的记录，请刷新本行记录后重试。', actionErrorCode: 'REPLACE_NOT_ALLOWED' });
      return;
    }
    const guardMessage = this.replaceGuard(raw);
    if (guardMessage) {
      this.setData({ actionError: guardMessage, actionErrorCode: 'REPLACE_NOT_ALLOWED' });
      wx.showToast({ title: guardMessage, icon: 'none' });
      return;
    }
    if (raw.entryMethod === 'select') {
      wx.navigateTo({
        url:
          `/pages/bucket/index?orderId=${encodeURIComponent(this.data.orderId)}` +
          `&lineId=${encodeURIComponent(this.data.lineId)}` +
          `&replaceItemId=${encodeURIComponent(raw.id)}` +
          `&sessionId=${encodeURIComponent(this._frozen.sessionId)}`,
      });
      return;
    }
    const ctx = this.data.context || {};
    const unit = ctx.unit || '件';
    const count = Number(raw.pieceCount) || 0;
    const lineNo = Number(ctx.lineNo) || Number(raw.lineNo) || 0;
    this._replaceDraft = null;
    this.setData({
      replaceDialog: {
        show: true,
        itemId: raw.id,
        sessionId: this._frozen.sessionId,
        lineId: raw.lineId || this.data.lineId,
        lineNo,
        lineLabel: ctx.lineLabel || `第 ${lineNo} 行`,
        customerName: ctx.customerName || '收货方待确认',
        orderNo: ctx.orderNo || '单号待确认',
        methodLabel: entryMethodLabel(raw.entryMethod),
        oldBarcode: raw.barcode || '',
        oldDetailText: `单${unit} ${formatKg(raw.unitWeightGrams)}`,
        oldQuantityText: `${count} ${unit}`,
        oldWeightText: formatTonnesText(raw.weightGrams),
        barcode: '',
        reason: '',
        submitting: false,
        error: '',
      },
    });
  },

  closeReplace() {
    if (this.data.replaceDialog.submitting) return;
    this.setData({ replaceDialog: Object.assign({}, this.data.replaceDialog, { show: false }) });
  },

  replaceBarcodeChanged(event) {
    const barcode = String(eventValue(event) || '');
    if (barcode !== this.data.replaceDialog.barcode) this._replaceDraft = null;
    this.setData({ replaceDialog: Object.assign({}, this.data.replaceDialog, { barcode, error: '' }) });
  },

  replaceReasonChanged(event) {
    this.setData({ replaceDialog: Object.assign({}, this.data.replaceDialog, { reason: String(eventValue(event) || '') }) });
  },

  async submitReplace() {
    const dialog = this.data.replaceDialog;
    if (dialog.submitting) return;
    const validation = validateBarcodeInput(dialog.barcode);
    if (validation) {
      this.setData({ replaceDialog: Object.assign({}, dialog, { error: validation }) });
      return;
    }
    if (getPendingAction()) {
      this.setData({ replaceDialog: Object.assign({}, dialog, { error: workClient.PENDING_MESSAGE }) });
      this.setData(pendingView());
      return;
    }
    const guardMessage = this.replaceGuard({ id: dialog.itemId, sessionId: dialog.sessionId });
    if (guardMessage || !this._frozen || String(dialog.sessionId) !== String(this._frozen.sessionId)) {
      const message = guardMessage || '换包目标不属于当前本趟，不能继续；请关闭后重新选择。';
      this.setData({ replaceDialog: Object.assign({}, dialog, { error: message }), actionError: message });
      return;
    }
    this.setData({ replaceDialog: Object.assign({}, dialog, { submitting: true, error: '' }) });
    try {
      if (
        !this._replaceDraft ||
        !this._replaceDraft.body ||
        this._replaceDraft.body.barcode !== dialog.barcode ||
        this._replaceDraft.body.lineId !== dialog.lineId ||
        this._replaceDraft.body.entryMethod !== 'manual'
      ) {
        this._replaceDraft = workClient.buildBarcodeDraft(dialog.lineId, dialog.barcode, 'manual');
      }
      const reason = String(dialog.reason || '').trim() || null;
      const outcome = await workClient.replaceItem(
        this.data.orderId,
        dialog.sessionId,
        dialog.itemId,
        this._replaceDraft.body,
        reason,
        this._frozen,
      );
      await this.applyReplaceOutcome(outcome);
    } catch (error) {
      if (isCancelled(error)) return;
      if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
        this.setData({ replaceDialog: emptyReplaceDialog() });
        await this.refreshChangedContext(error);
        return;
      }
      if (isOutcomeUnknown(error)) {
        this.setData({ replaceDialog: emptyReplaceDialog() });
        this.setData(
          Object.assign(
            {
              actionError: `${errorText(error)}。换包结果未确认，请先核对本行记录，必要时重试上一笔操作。`,
              actionErrorCode: error.code || '',
              unknown: true,
              result: null,
            },
            pendingView(),
          ),
        );
        return;
      }
      if (getPendingAction()) {
        this.setData({ replaceDialog: emptyReplaceDialog() });
        this.setData(
          Object.assign(
            { actionError: errorText(error), actionErrorCode: error.code || '', unknown: Boolean(getPendingAction()) },
            pendingView(),
          ),
        );
        return;
      }
      this.setData({ replaceDialog: Object.assign({}, this.data.replaceDialog, { submitting: false, error: errorText(error) }) });
    }
  },

  async applyReplaceOutcome(outcome) {
    this._replaceDraft = null;
    if (outcome && outcome.list) {
      const order = this._order;
      const shownList = overlayFrozenSession(outcome.list, this._frozen);
      this._workList = shownList;
      const view = presentLineRecordView(order, this.data.lineId, shownList, {
        frozen: this._frozen,
        site: this._frozen
          ? presentFrozenSiteContext(order, this._frozen, shownList)
          : presentSiteContext(order, shownList),
      });
      if (view) this.applyListView(view);
      this.noteFrozenOutcomeContext(outcome.list);
    }
    if (outcome && outcome.state === 'applied') {
      this.setData({ replaceDialog: emptyReplaceDialog(), result: null });
      wx.showToast({ title: '换包已登记，原记录保留为历史', icon: 'none' });
      return;
    }
    if (outcome && outcome.state === 'conflict') {
      this.setData({
        replaceDialog: Object.assign({}, this.data.replaceDialog, {
          submitting: false,
      error: outcome.message || '目标记录状态已变化，请核对本行记录',
        }),
      });
      return;
    }
    const message = describeRecoveryResult(outcome);
    this.setData({
      replaceDialog: Object.assign({}, this.data.replaceDialog, { submitting: false, error: message.message }),
    });
  },

  async handleActionError(error) {
    if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
      await this.refreshChangedContext(error);
      return;
    }
    const pending = getPendingAction();
    if (isOutcomeUnknown(error) || (pending && error.code !== 'PENDING_ACTION_EXISTS')) {
      this.setData(
        Object.assign(
          {
            actionError: errorText(error),
            actionErrorCode: error.code || '',
            unknown: true,
            result: null,
          },
          pendingView(),
        ),
      );
      return;
    }
    this.setData(
      Object.assign(
        {
          actionError: errorText(error),
          actionErrorCode: error.code || '',
          unknown: false,
        },
        pendingView(),
      ),
    );
    wx.showToast({ title: errorText(error), icon: 'none' });
  },

  async refreshChangedContext(error) {
    let latestList = null;
    try {
      latestList = await api.getWorkList(this.data.orderId, undefined, { taskKey: 'line-record-latest-context' });
    } catch (refreshError) {
      latestList = null;
    }
    const info = describeContextChange(this._frozen, latestList);
    const message = latestList ? info.message : '原趟已变化，请核对当前现场后重新确认。';
    const latestSite = latestList ? presentSiteContext(this._order, latestList) : null;
    this._contextBlocked = true;
    this._contextBlockedMessage = message;
    this.setData(
      Object.assign(
        {
          actionError: message,
          actionErrorCode: (error && error.code) || 'WORK_TRIP_CHANGED',
          unknown: Boolean(getPendingAction()),
          result: null,
          contextChanged: message,
          latestSite,
        },
        pendingView(),
      ),
    );
    wx.showToast({ title: '原趟已变化，请核对后重新确认', icon: 'none' });
  },

  showReconfirmConfirm() {
    const content = buildReconfirmConfirmText(this._frozen, this.data.latestSite);
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(Boolean(value));
      };
      try {
        wx.showModal({
          title: '重新确认当前现场',
          content,
          confirmText: '确认重新确认',
          cancelText: '取消',
          success: (res) => finish(res && res.confirm),
          fail: () => finish(false),
        });
      } catch (error) {
        finish(false);
      }
    });
  },

  async reconfirmContext() {
    if (this.data.loading || this._reconfirmBusy) return;
    this._reconfirmBusy = true;
    try {
      // F-R6-01：变化后的显式重新确认先经二次确认；取消不改变任何状态、不发任何请求。
      const proceed = await this.showReconfirmConfirm();
      if (!proceed) return;
      const beforeFrozen = this._frozen || null;
      const clearance = await pendingRelease.reconcilePendingForReconfirm();
      if (!clearance.cleared) {
        this.setData(
          Object.assign(
            {
              actionError: clearance.message || '无法解除，待确认提示已保留',
              actionErrorCode: clearance.cancelled
                ? 'PENDING_RELEASE_CANCELLED'
                : clearance.conflict
                  ? 'CLIENT_KEY_CONFLICT_OR_TARGET'
                  : 'PENDING_RELEASE_BLOCKED',
            },
            pendingView(),
          ),
        );
        if (!clearance.cancelled) {
          wx.showToast({ title: clearance.message || '无法解除，已保留', icon: 'none' });
        }
        return;
      }
      const recovery = clearance.recoveryResult || null;
      this._frozen = null;
      this._sourceIdentity = null;
      this._sourceRequired = false;
      this._contextBlocked = false;
      this._contextBlockedMessage = '';
      this._replaceDraft = null;
      this.setData(
        Object.assign(
          {
            contextChanged: '',
            latestSite: null,
            result: null,
            unknown: false,
            actionError: '',
            actionErrorCode: '',
            replaceDialog: emptyReplaceDialog(),
          },
          pendingView(),
        ),
      );
      this._reconfirmMode = true;
      try {
        await this.load();
      } finally {
        this._reconfirmMode = false;
      }
      if (frozenIdentitiesDiffer(beforeFrozen, this._frozen)) {
        this._replaceDraft = null;
        this.setData({ replaceDialog: emptyReplaceDialog(), actionError: '', actionErrorCode: '', result: null, unknown: false });
      }
      if (recovery) {
        this.applyRecoveryResult(recovery);
      } else if (clearance.releaseResult && clearance.releaseResult.released) {
        this.setData({ unknown: false });
        wx.showToast({ title: '已核对未提交并解除', icon: 'none' });
      } else {
        this.setData(pendingView());
      }
    } catch (error) {
      if (isCancelled(error)) return;
      this.setData(
        Object.assign({ actionError: errorText(error), actionErrorCode: error.code || '' }, pendingView()),
      );
      wx.showToast({ title: errorText(error), icon: 'none' });
    } finally {
      this._reconfirmBusy = false;
    }
  },

  async releasePending() {
    if (this.data.loading) return;
    if (!getPendingAction()) {
      this.setData(pendingView());
      return;
    }
    this.setData({ actionError: '', actionErrorCode: '' });
    try {
      const result = await pendingRelease.releasePendingConfirmed();
      await this.applyPendingReleaseResult(result);
    } catch (error) {
      if (isCancelled(error)) return;
      this.setData(
        Object.assign({ actionError: errorText(error), actionErrorCode: error.code || '' }, pendingView()),
      );
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
  },

  async applyPendingReleaseResult(result) {
    if (!result || result.state === 'none') {
      this.setData(Object.assign({ unknown: false }, pendingView()));
      return;
    }
    if (result.cancelled || result.state === 'cancelled') {
      this.setData(Object.assign({ actionError: '', actionErrorCode: '' }, pendingView()));
      return;
    }
    if (result.blocked || result.state === 'blocked') {
      this.setData(
        Object.assign(
          {
            actionError: result.message || '无法解除，待确认提示已保留',
            actionErrorCode: result.code || 'PENDING_RELEASE_BLOCKED',
          },
          pendingView(),
        ),
      );
      return;
    }
    if (result.released) {
      this._replaceDraft = null;
      this.setData(
        Object.assign(
          {
            unknown: false,
            result: {
              tone: 'success',
              title: '已核对未提交并解除',
              message: '上一笔操作已解除，请重新确认当前现场后继续。',
            },
            actionError: '',
            actionErrorCode: '',
          },
          pendingView(),
        ),
      );
      wx.showToast({ title: '已核对未提交并解除', icon: 'none' });
      return;
    }
    if (['received', 'history', 'applied', 'resolved'].includes(result.state)) {
      this.applyRecoveryResult(result);
      return;
    }
    if (result.state === 'conflict') {
      const message = describeRecoveryResult(result);
      this.setData(
        Object.assign(
          {
            unknown: true,
            result: null,
            actionError: message.message,
            actionErrorCode: 'CLIENT_KEY_CONFLICT_OR_TARGET',
          },
          pendingView(),
        ),
      );
      return;
    }
    this.setData(pendingView());
  },

  applyRecoveryResult(result) {
    if (!result || result.state === 'none') {
      this.setData(Object.assign({ result: null, unknown: false }, pendingView()));
      return;
    }
    const pendingAfter = getPendingAction();
    const message = describeRecoveryResult(result);
    const resolved = ['received', 'history', 'applied', 'resolved'].includes(result.state);
    const rejected = result.state === 'rejected';
    const cleared = resolved || rejected;
    const update = Object.assign(
      {
        result: message,
        unknown: Boolean(pendingAfter),
        actionError: result.state === 'conflict' ? message.message : cleared ? '' : this.data.actionError,
        actionErrorCode:
          result.state === 'conflict'
            ? result.code || 'CLIENT_KEY_CONFLICT_OR_TARGET'
            : cleared
              ? ''
              : this.data.actionErrorCode,
      },
      pendingView(),
    );
    this.setData(update);
    if (cleared) wx.showToast({ title: message.title, icon: 'none' });
    if (cleared && this._loadedOnce) this.load(true);
  },

  async refreshAfterSessionRecovery(result) {
    const beforeFrozen = this._frozen || null;
    this._frozen = null;
    this._sourceIdentity = null;
    this._sourceRequired = false;
    this._contextBlocked = false;
    this._contextBlockedMessage = '';
    this._replaceDraft = null;
    this._reconfirmMode = true;
    try {
      await this.load();
    } finally {
      this._reconfirmMode = false;
    }
    if (frozenIdentitiesDiffer(beforeFrozen, this._frozen)) {
      this._replaceDraft = null;
      this.setData({ replaceDialog: emptyReplaceDialog() });
    }
    this.applyRecoveryResult(result);
  },

  async verifyPending() {
    if (this.data.loading) return;
    if (!getPendingAction()) {
      this.setData(Object.assign({ unknown: false, pendingNotice: null }, pendingView()));
      return;
    }
    this.setData({ actionError: '', actionErrorCode: '' });
    try {
      const result = await workClient.recoverPendingAction();
      if (result && result.type === 'session' && result.latestList) {
        await this.refreshAfterSessionRecovery(result);
      } else {
        this.applyRecoveryResult(result);
      }
    } catch (error) {
      if (isCancelled(error)) return;
      this.setData(Object.assign({ actionError: errorText(error), actionErrorCode: error.code || '' }, pendingView()));
    }
  },

  async retryPending() {
    if (this.data.loading) return;
    if (!getPendingAction()) {
      this.setData(Object.assign({ unknown: false, pendingNotice: null }, pendingView()));
      return;
    }
    this.setData({ actionError: '', actionErrorCode: '' });
    try {
      const result = await workClient.retryPendingAction();
      if (result && result.type === 'session' && result.latestList) {
        await this.refreshAfterSessionRecovery(result);
      } else {
        this.applyRecoveryResult(result);
      }
    } catch (error) {
      if (isCancelled(error)) return;
      if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
        await this.refreshChangedContext(error);
        return;
      }
      if (isOutcomeUnknown(error)) {
        this.setData(
          Object.assign(
            { unknown: true, actionError: errorText(error), result: null, actionErrorCode: error.code || '' },
            pendingView(),
          ),
        );
        return;
      }
      this.setData(
        Object.assign(
          {
            unknown: Boolean(getPendingAction()),
            result: null,
            actionError: errorText(error),
            actionErrorCode: error.code || '',
          },
          pendingView(),
        ),
      );
    }
  },

  dismissPending() {
    if (!getPendingAction()) return;
    wx.showModal({
      title: '隐藏未确认提示',
      content: '隐藏只收起本机提示，不会清除待确认状态或已保留的信息；可随时重新打开核对。',
      confirmText: '仅隐藏提示',
      cancelText: '继续核对',
      success: (res) => {
        if (!res.confirm) return;
        try {
          workClient.hidePendingAction();
        } catch (error) {
          wx.showToast({ title: errorText(error), icon: 'none' });
        }
        this.setData(Object.assign({ unknown: false }, pendingView()));
      },
    });
  },

  reopenPending() {
    try {
      workClient.reopenPendingAction();
    } catch (error) {
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
    this.setData(Object.assign({ unknown: Boolean(getPendingAction()) }, pendingView()));
  },
});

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
  overlayFrozenSession,
  activeTripFromWorkList,
  frozenMatchesActiveTrip,
  presentSiteContext,
  presentFrozenSiteContext,
  describeContextChange,
  frozenIdentitiesDiffer,
} = require('../../utils/work-context');
const contextSync = require('../../utils/context-sync');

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
    this.setData({
      context: view.header,
      progress: view.progress,
      validItems: view.validItems,
      validCount: view.validCount || 0,
      validRawCount: view.validRawCount || 0,
      pendingItems: view.pendingItems,
      historyItems: view.historyItems,
      hasCurrentSession: view.hasCurrentSession !== false,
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
      const [order, initialList] = await Promise.all([
        api.getOrder(this.data.orderId, { taskKey: 'line-record-order' }),
        api.getWorkList(this.data.orderId, undefined, { taskKey: 'line-record-work-list' }),
      ]);
      this._order = order;
      let workList = initialList;
      let binding = null;
      if (!this._frozen) {
        binding = await contextSync.bindContextFromList(this.data.orderId, initialList, {
          mode: this._reconfirmMode ? 'reconfirm' : 'entry',
          taskKey: 'line-record-context-bind',
        });
        workList = binding.list || initialList;
        if (binding.frozen) this._frozen = binding.frozen;
      }
      if (this._frozen && workList && workList.session && workList.session.id !== this._frozen.sessionId) {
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
      let contextChanged = '';
      let latestSite = null;
      if (!this._frozen && binding && (binding.noActiveTrip || binding.contextMissing)) {
        contextChanged = contextSync.noActiveTripMessage();
        latestSite = presentSiteContext(order, workList);
      }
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
      `${ctx.customerName || '收货方待确认'} · ${ctx.orderNo || '单号待确认'} · ${ctx.lineLabel || `第 ${ctx.lineNo || 0} 行`}`,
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
      `${ctx.customerName || '收货方待确认'} · ${ctx.orderNo || '单号待确认'} · ${ctx.lineLabel || `第 ${ctx.lineNo || 0} 行`}`,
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

  async reconfirmContext() {
    if (this.data.loading) return;
    this.setData({ actionError: '', actionErrorCode: '' });
    try {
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
      this._replaceDraft = null;
      this.setData({
        contextChanged: '',
        latestSite: null,
        result: null,
        unknown: false,
        actionError: '',
        actionErrorCode: '',
        replaceDialog: emptyReplaceDialog(),
      });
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

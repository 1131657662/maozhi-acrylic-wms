const api = require('../../utils/api');
const { createAppError, errorText, isCancelled, isOutcomeUnknown } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const workClient = require('../../utils/work-client');
const { getPendingAction } = require('../../utils/pending-action');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const { describePendingAction } = require('../../utils/work-recovery');
const pendingRelease = require('../../utils/pending-release');
const { validateBarcodeInput, pendingView } = require('../../utils/barcode-entry');
const { presentLineRecordView } = require('../../utils/ops-present');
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
    barcode: '',
    reason: '',
    submitting: false,
    error: '',
  };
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
      pendingItems: view.pendingItems,
      historyItems: view.historyItems,
      hasCurrentSession: view.hasCurrentSession !== false,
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
      const view = presentLineRecordView(order, this.data.lineId, shownList, {
        frozen: this._frozen,
        site: this._frozen
          ? presentFrozenSiteContext(order, this._frozen, shownList)
          : presentSiteContext(order, shownList),
      });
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

  findValidItem(itemId) {
    return (this.data.validItems || []).find((item) => item.id === itemId) || null;
  },

  replaceGuard(item) {
    const frozen = this._frozen;
    if (!frozen || !frozen.sessionId) {
      return '当前没有可用的活动趟作业身份，请先重新读取并按当前现场确认后再操作。';
    }
    const activeTrip = activeTripFromWorkList(this._workList);
    if (!activeTrip) {
      return '当前没有活动趟，不能换包；请等待网页端开启活动趟并重新确认现场后再操作。';
    }
    if (!frozenMatchesActiveTrip(frozen, activeTrip)) {
      return '原作业次已不是当前活动趟（旧作业次或旧趟），不能继续换包；请重新确认当前现场后再操作。';
    }
    if (!item) return '未找到要换包的记录，请刷新清单后重试。';
    if (String(item.sessionId) !== String(frozen.sessionId)) {
      return '该记录属于旧作业次或其他作业次，不能挂到当前趟换包；请刷新清单后重试。';
    }
    return '';
  },

  revokeItem(event) {
    if (this.data.busyItemId || this.data.replaceDialog.submitting) return;
    if (getPendingAction()) {
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      this.setData(pendingView());
      return;
    }
    if (!this._frozen || !this._frozen.sessionId) {
      const message = this.data.contextChanged || '当前没有可用的活动趟作业身份，请重新读取并按当前现场确认后再操作';
      this.setData({ actionError: message, actionErrorCode: 'WORK_CONTEXT_MISSING' });
      wx.showToast({ title: '当前没有可用的活动趟，不能提交', icon: 'none' });
      return;
    }
    const item = this.findValidItem(event.currentTarget.dataset.id);
    if (!item) return;
    wx.showModal({
      title: '撤回本包',
      content: `确认撤回${item.headline}（${item.quantityText}）？原记录保留为已撤回历史，不计入本行已记；实发仍以网页端确认为准。`,
      confirmText: '确认撤回',
      cancelText: '取消',
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ busyItemId: item.id, actionError: '', actionErrorCode: '', result: null });
        try {
          const sessionId = this._frozen.sessionId;
          const outcome = await workClient.revokeItem(this.data.orderId, sessionId, item.id, this._frozen);
          await this.applyRevokeOutcome(outcome);
        } catch (error) {
          if (isCancelled(error)) return;
          await this.handleActionError(error);
        } finally {
          this.setData({ busyItemId: '' });
        }
      },
    });
  },

  async applyRevokeOutcome(outcome) {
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
    if (outcome && outcome.state === 'resolved') {
      this.setData(Object.assign({ result: null }, pendingView()));
      wx.showToast({ title: '已撤回本包', icon: 'none' });
      return;
    }
    if (outcome && outcome.state === 'unconfirmed') {
      this.setData(
        Object.assign(
          {
            actionError: '撤回结果尚未在清单中确认，请核对或重试上一笔操作',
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
            actionError: (outcome.message || '记录状态已变化，请核对清单').replace(/原作业项/g, '原记录'),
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
    const item = this.findValidItem(event.currentTarget.dataset.id);
    if (!item) return;
    const guardMessage = this.replaceGuard(item);
    if (guardMessage) {
      this.setData({ actionError: guardMessage, actionErrorCode: 'REPLACE_NOT_ALLOWED' });
      wx.showToast({ title: guardMessage, icon: 'none' });
      return;
    }
    if (item.isSelect) {
      wx.navigateTo({
        url:
          `/pages/bucket/index?orderId=${encodeURIComponent(this.data.orderId)}` +
          `&lineId=${encodeURIComponent(this.data.lineId)}` +
          `&replaceItemId=${encodeURIComponent(item.id)}` +
          `&sessionId=${encodeURIComponent(this._frozen.sessionId)}`,
      });
      return;
    }
    this._replaceDraft = null;
    this.setData({
      replaceDialog: {
        show: true,
        itemId: item.id,
        sessionId: this._frozen.sessionId,
        lineId: item.lineId || this.data.lineId,
        lineNo: this.data.context ? this.data.context.lineNo : 0,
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
      const message = guardMessage || '换包目标不属于当前作业次，不能挂到当前趟；请关闭后重新选择。';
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
          error: outcome.message || '目标记录状态已变化，请核对清单',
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
    const message = latestList ? info.message : (error && error.message) || info.message;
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
    wx.showToast({ title: '原作业趟次已变化，请核对后重新确认', icon: 'none' });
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

const api = require('../../utils/api');
const { createAppError, errorText, isCancelled, isOutcomeUnknown } = require('../../utils/errors');
const { scanBarcode } = require('../../utils/scanner');
const workClient = require('../../utils/work-client');
const { getPendingAction } = require('../../utils/pending-action');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const { describePendingAction } = require('../../utils/work-recovery');
const pendingRelease = require('../../utils/pending-release');
const {
  validateBarcodeInput,
  presentLineContext,
  pendingView,
} = require('../../utils/barcode-entry');
const {
  overlayFrozenSession,
  presentSiteContext,
  presentFrozenSiteContext,
  describeContextChange,
  frozenIdentitiesDiffer,
} = require('../../utils/work-context');
const contextSync = require('../../utils/context-sync');

Page({
  data: {
    orderId: '',
    lineId: '',
    context: null,
    loading: false,
    error: '',
    barcode: '',
    scanning: false,
    submitting: false,
    actionError: '',
    actionErrorCode: '',
    unknown: false,
    result: null,
    pendingNotice: null,
    contextChanged: '',
    latestSite: null,
  },

  onLoad(options) {
    const orderId = options && options.orderId ? decodeURIComponent(options.orderId) : '';
    const lineId = options && options.lineId ? decodeURIComponent(options.lineId) : '';
    this.setData(Object.assign({ orderId, lineId }, pendingView()));
    if (!orderId || !lineId) {
      this.setData({ error: '缺少原行引用，请返回发货详情重新选择原行' });
      return;
    }
    this.loadContext();
  },

  onShow() {
    if (!this.data.orderId) return;
    this.setData(pendingView());
    if (!this.data.context && !this.data.loading) this.loadContext();
  },

  retry() {
    this.loadContext();
  },

  async loadContext() {
    if (this.data.loading) return;
    this.setData({ loading: true, error: '' });
    try {
      const [order, initialList] = await Promise.all([
        api.getOrder(this.data.orderId, { taskKey: 'scan-context' }),
        api.getWorkList(this.data.orderId, undefined, { taskKey: 'scan-work-list' }),
      ]);
      this._order = order;
      let workList = initialList;
      let binding = null;
      if (!this._frozen) {
        binding = await contextSync.bindContextFromList(this.data.orderId, initialList, {
          mode: this._reconfirmMode ? 'reconfirm' : 'entry',
          taskKey: 'scan-context-bind',
        });
        workList = binding.list || initialList;
        if (binding.frozen) this._frozen = binding.frozen;
      }
      const shownList = overlayFrozenSession(workList, this._frozen);
      const context = presentLineContext(order, this.data.lineId, shownList);
      if (!context) {
        throw createAppError('LINE_NOT_IN_ORDER', '所选原行不在当前出库单中，请返回发货详情重新选择');
      }
      if (this._frozen) {
        Object.assign(context, presentFrozenSiteContext(order, this._frozen, shownList));
      }
      let contextChanged = '';
      let latestSite = null;
      if (!this._frozen && binding && (binding.noActiveTrip || binding.contextMissing)) {
        contextChanged = contextSync.noActiveTripMessage();
        latestSite = presentSiteContext(order, workList);
      }
      this.setData(
        Object.assign({ context, loading: false, error: '', contextChanged, latestSite }, pendingView()),
      );
      if (binding && binding.recoveryResult) {
        const message = describeRecoveryResult(binding.recoveryResult);
        this.setData(Object.assign({ result: message, unknown: Boolean(getPendingAction()) }, pendingView()));
        wx.showToast({ title: message.title, icon: 'none' });
      }
    } catch (error) {
      if (isCancelled(error)) return;
      const message = errorText(error);
      this.setData({ loading: false, error: message });
    }
  },

  goManual() {
    wx.redirectTo({
      url: `/pages/manual/index?orderId=${encodeURIComponent(this.data.orderId)}&lineId=${encodeURIComponent(this.data.lineId)}`,
    });
  },

  goReview() {
    const sessionId =
      this._frozen && this._frozen.sessionId ? `&sessionId=${encodeURIComponent(this._frozen.sessionId)}` : '';
    wx.navigateTo({
      url: `/pages/review/index?orderId=${encodeURIComponent(this.data.orderId)}&lineId=${encodeURIComponent(this.data.lineId)}${sessionId}`,
    });
  },

  async scan() {
    if (this.data.scanning || this.data.submitting) return;
    if (getPendingAction()) {
      this.setData(Object.assign({ pendingNotice: { text: describePendingAction(getPendingAction()) } }, {}));
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      return;
    }
    this.setData({ scanning: true, actionError: '', actionErrorCode: '', result: null, unknown: false });
    try {
      const barcode = await scanBarcode();
      this._draft = null;
      this.setData({ barcode, scanning: false });
    } catch (error) {
      if (error.code === 'SCAN_CANCELLED') {
        this.setData({ scanning: false, actionError: errorText(error), actionErrorCode: error.code });
      } else {
        this.setData({ scanning: false, actionError: errorText(error), actionErrorCode: error.code || 'SCAN_FAILED' });
        wx.showToast({ title: errorText(error), icon: 'none' });
      }
    }
  },

  async submit() {
    if (this.data.submitting) return;
    const barcode = this.data.barcode;
    const validation = validateBarcodeInput(barcode);
    if (validation) {
      this.setData({ actionError: validation, actionErrorCode: 'VALIDATION_ERROR' });
      return;
    }
    if (!this.data.context) {
      this.setData({ actionError: '原行信息尚未加载成功，请重试加载' });
      return;
    }
    const pending = getPendingAction();
    if (pending) {
      this.setData({ pendingNotice: { text: describePendingAction(pending) } });
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      return;
    }
    this.setData({ submitting: true, actionError: '', actionErrorCode: '', result: null, unknown: false });
    try {
      const frozen = this._frozen;
      if (!frozen || !frozen.sessionId) {
        throw createAppError('WORK_CONTEXT_MISSING', '尚未取得本页作业身份，请刷新现场信息后重试');
      }
      if (
        !this._draft ||
        !this._draft.body ||
        this._draft.body.barcode !== barcode ||
        this._draft.body.lineId !== this.data.lineId ||
        this._draft.body.entryMethod !== 'scan'
      ) {
        this._draft = workClient.buildBarcodeDraft(this.data.lineId, barcode, 'scan');
      }
      const outcome = await workClient.addItem(this.data.orderId, frozen.sessionId, this._draft.body, frozen);
      this.applyRecoveryResult(outcome);
    } catch (error) {
      if (isCancelled(error)) return;
      await this.handleActionError(error);
    } finally {
      this.setData({ submitting: false });
    }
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
            submitting: false,
          },
          pendingView(),
        ),
      );
      return;
    }
    if (error.code === 'PENDING_ACTION_EXISTS') {
      this.setData(
        Object.assign({ actionError: errorText(error), actionErrorCode: error.code }, pendingView()),
      );
      return;
    }
    this.setData({
      actionError: errorText(error),
      actionErrorCode: error.code || '',
      unknown: false,
      submitting: false,
    });
    wx.showToast({ title: errorText(error), icon: 'none' });
  },

  async refreshChangedContext(error) {
    let latestList = null;
    try {
      latestList = await api.getWorkList(this.data.orderId, undefined, { taskKey: 'scan-latest-context' });
    } catch (refreshError) {
      latestList = null;
    }
    const info = describeContextChange(this._frozen, latestList);
    const message = latestList
      ? info.message
      : (error && error.message) || info.message;
    const latestSite = latestList ? presentSiteContext(this._order, latestList) : null;
    this.setData(
      Object.assign(
        {
          actionError: message,
          actionErrorCode: (error && error.code) || 'WORK_TRIP_CHANGED',
          unknown: Boolean(getPendingAction()),
          result: null,
          submitting: false,
          contextChanged: message,
          latestSite,
        },
        pendingView(),
      ),
    );
    wx.showToast({ title: '原作业趟次已变化，请核对后重新确认', icon: 'none' });
  },

  async reconfirmContext() {
    if (this.data.submitting || this.data.loading) return;
    this.setData({ submitting: true, actionError: '', actionErrorCode: '' });
    try {
      const beforeFrozen = this._frozen || null;
      const clearance = await pendingRelease.reconcilePendingForReconfirm();
      if (!clearance.cleared) {
        this.setData(
          Object.assign(
            {
              submitting: false,
              actionError: clearance.message || '无法解除原请求，待确认记录已保留',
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
          wx.showToast({ title: clearance.message || '无法解除原请求，已保留', icon: 'none' });
        }
        return;
      }
      const recovery = clearance.recoveryResult || null;
      this._frozen = null;
      this._draft = null;
      this.setData({
        contextChanged: '',
        latestSite: null,
        result: null,
        unknown: false,
        actionError: '',
        actionErrorCode: '',
        submitting: false,
      });
      this._reconfirmMode = true;
      try {
        await this.loadContext();
      } finally {
        this._reconfirmMode = false;
      }
      if (frozenIdentitiesDiffer(beforeFrozen, this._frozen)) {
        // 切到不同趟/车号或旧作业次失效：旧条码与旧草稿不得带入新趟，必须重新扫码/输入。
        this._draft = null;
        this.setData({ barcode: '', actionError: '', actionErrorCode: '', result: null, unknown: false });
      }
      if (recovery) {
        this.applyRecoveryResult(recovery);
      } else if (clearance.releaseResult && clearance.releaseResult.released) {
        this.setData({ submitting: false, unknown: false });
        wx.showToast({ title: '已核对未提交并解除原请求', icon: 'none' });
      } else {
        this.setData(Object.assign({ submitting: false }, pendingView()));
      }
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ submitting: false });
        return;
      }
      this.setData(
        Object.assign(
          { submitting: false, actionError: errorText(error), actionErrorCode: error.code || '' },
          pendingView(),
        ),
      );
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
  },

  async releasePending() {
    if (this.data.submitting || this.data.loading) return;
    if (!getPendingAction()) {
      this.setData(pendingView());
      return;
    }
    this.setData({ submitting: true, actionError: '', actionErrorCode: '' });
    try {
      const result = await pendingRelease.releasePendingConfirmed();
      await this.applyPendingReleaseResult(result);
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ submitting: false });
        return;
      }
      this.setData(
        Object.assign(
          { submitting: false, actionError: errorText(error), actionErrorCode: error.code || '' },
          pendingView(),
        ),
      );
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
  },

  async applyPendingReleaseResult(result) {
    if (!result || result.state === 'none') {
      this.setData(Object.assign({ submitting: false, unknown: false }, pendingView()));
      return;
    }
    if (result.cancelled || result.state === 'cancelled') {
      this.setData(Object.assign({ submitting: false, actionError: '', actionErrorCode: '' }, pendingView()));
      return;
    }
    if (result.blocked || result.state === 'blocked') {
      this.setData(
        Object.assign(
          {
            submitting: false,
            actionError: result.message || '无法解除原请求，待确认记录已保留',
            actionErrorCode: result.code || 'PENDING_RELEASE_BLOCKED',
          },
          pendingView(),
        ),
      );
      return;
    }
    if (result.released) {
      this._draft = null;
      this.setData(
        Object.assign(
          {
            submitting: false,
            unknown: false,
            result: {
              tone: 'success',
              title: '原请求已核对未提交并解除',
              message: '服务端已核对确认原趟已变化且原请求未执行；本机待确认记录已解除。请点击“重新读取并按当前现场确认”后继续。',
            },
            actionError: '',
            actionErrorCode: '',
          },
          pendingView(),
        ),
      );
      wx.showToast({ title: '已核对未提交并解除原请求', icon: 'none' });
      return;
    }
    if (['received', 'history', 'applied', 'resolved'].includes(result.state)) {
      this.setData({ submitting: false });
      this.applyRecoveryResult(result);
      return;
    }
    if (result.state === 'conflict') {
      const message = describeRecoveryResult(result);
      this.setData(
        Object.assign(
          {
            submitting: false,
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
    this.setData(Object.assign({ submitting: false }, pendingView()));
  },

  applyRecoveryResult(result) {
    if (!result || result.state === 'none') {
      this.setData(Object.assign({ result: null, unknown: false, submitting: false }, pendingView()));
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
        submitting: false,
      },
      pendingView(),
    );
    if (resolved && result.type !== 'session') {
      this._draft = null;
      update.barcode = '';
    }
    this.setData(update);
    if (cleared) wx.showToast({ title: message.title, icon: 'none' });
  },

  async refreshAfterSessionRecovery(result) {
    const beforeFrozen = this._frozen || null;
    this._frozen = null;
    this._draft = null;
    this._reconfirmMode = true;
    try {
      await this.loadContext();
    } finally {
      this._reconfirmMode = false;
    }
    if (frozenIdentitiesDiffer(beforeFrozen, this._frozen)) {
      this._draft = null;
      this.setData({ barcode: '' });
    }
    this.applyRecoveryResult(result);
  },

  async verifyPending() {
    if (this.data.submitting) return;
    if (!getPendingAction()) {
      this.setData(Object.assign({ unknown: false, pendingNotice: null }, pendingView()));
      return;
    }
    this.setData({ submitting: true, actionError: '', actionErrorCode: '' });
    try {
      const result = await workClient.recoverPendingAction();
      if (result && result.type === 'session' && result.latestList) {
        await this.refreshAfterSessionRecovery(result);
      } else {
        this.applyRecoveryResult(result);
      }
    } catch (error) {
      if (isCancelled(error)) return;
      this.setData({ submitting: false, actionError: errorText(error), actionErrorCode: error.code || '' });
    }
  },

  async retryPending() {
    if (this.data.submitting) return;
    if (!getPendingAction()) {
      this.setData(Object.assign({ unknown: false, pendingNotice: null }, pendingView()));
      return;
    }
    this.setData({ submitting: true, actionError: '', actionErrorCode: '' });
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
            { submitting: false, unknown: true, actionError: errorText(error), result: null },
            pendingView(),
          ),
        );
        return;
      }
      if (getPendingAction()) {
        this.setData(
          Object.assign(
            { submitting: false, actionError: errorText(error), actionErrorCode: error.code || '' },
            pendingView(),
          ),
        );
      } else {
        this.setData(
          Object.assign(
            {
              submitting: false,
              unknown: false,
              result: null,
              actionError: errorText(error),
              actionErrorCode: error.code || '',
            },
            pendingView(),
          ),
        );
      }
    }
  },

  dismissPending() {
    if (!getPendingAction()) return;
    wx.showModal({
      title: '隐藏未确认提示',
      content: '隐藏只收起本机提示，不会清除待确认请求或服务端记录；原请求编号、正文与原趟身份仍保留，可随时重新打开核对。',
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

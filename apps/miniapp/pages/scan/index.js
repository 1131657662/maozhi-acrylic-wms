const api = require('../../utils/api');
const { createAppError, errorText, isCancelled, isOutcomeUnknown } = require('../../utils/errors');
const { scanBarcode } = require('../../utils/scanner');
const workClient = require('../../utils/work-client');
const { getPendingAction } = require('../../utils/pending-action');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const { describePendingAction } = require('../../utils/work-recovery');
const {
  validateBarcodeInput,
  presentLineContext,
  pendingView,
  sessionConfirmedMessage,
} = require('../../utils/barcode-entry');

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
      const order = await api.getOrder(this.data.orderId, { taskKey: 'scan-context' });
      const context = presentLineContext(order, this.data.lineId);
      if (!context) {
        throw createAppError('LINE_NOT_IN_ORDER', '所选原行不在当前出库单中，请返回发货详情重新选择');
      }
      this.setData({ context, loading: false, error: '' });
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
    wx.navigateTo({
      url: `/pages/review/index?orderId=${encodeURIComponent(this.data.orderId)}&lineId=${encodeURIComponent(this.data.lineId)}`,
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
      if (
        !this._draft ||
        !this._draft.body ||
        this._draft.body.barcode !== barcode ||
        this._draft.body.lineId !== this.data.lineId ||
        this._draft.body.entryMethod !== 'scan'
      ) {
        this._draft = workClient.buildBarcodeDraft(this.data.lineId, barcode, 'scan');
      }
      const session = await workClient.ensureSession(this.data.orderId);
      const outcome = await workClient.addItem(this.data.orderId, session.sessionId, this._draft.body);
      this.applyRecoveryResult(outcome);
    } catch (error) {
      if (isCancelled(error)) return;
      this.handleActionError(error);
    } finally {
      this.setData({ submitting: false });
    }
  },

  handleActionError(error) {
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

  applyRecoveryResult(result) {
    if (!result || result.state === 'none') {
      this.setData(Object.assign({ result: null, unknown: false, submitting: false }, pendingView()));
      return;
    }
    const pendingAfter = getPendingAction();
    const message = result.type === 'session' ? sessionConfirmedMessage() : describeRecoveryResult(result);
    const resolved = ['received', 'history', 'applied', 'resolved'].includes(result.state);
    const update = Object.assign(
      {
        result: message,
        unknown: Boolean(pendingAfter),
        actionError: result.state === 'conflict' ? message.message : resolved ? '' : this.data.actionError,
        actionErrorCode: result.state === 'conflict' ? 'CLIENT_KEY_CONFLICT_OR_TARGET' : this.data.actionErrorCode,
        submitting: false,
      },
      pendingView(),
    );
    if (resolved && result.type !== 'session') {
      this._draft = null;
      update.barcode = '';
    }
    this.setData(update);
    if (resolved) wx.showToast({ title: message.title, icon: 'none' });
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
      this.applyRecoveryResult(result);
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
      this.applyRecoveryResult(result);
    } catch (error) {
      if (isCancelled(error)) return;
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
      title: '关闭未确认提示',
      content: '关闭前请先在清单中核对。关闭只清除本机待确认提示，不会删除服务端记录，也不会把未确认当作成功。',
      confirmText: '已核对并关闭',
      cancelText: '继续核对',
      success: (res) => {
        if (!res.confirm) return;
        workClient.clearPendingAction();
        this._draft = null;
        this.setData(Object.assign({ unknown: false }, pendingView()));
      },
    });
  },
});

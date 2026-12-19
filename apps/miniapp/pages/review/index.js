const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled, isOutcomeUnknown } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { presentReview } = require('../../utils/present');
const workClient = require('../../utils/work-client');
const { validateBarcodeInput, pendingView, sessionConfirmedMessage } = require('../../utils/barcode-entry');
const { getPendingAction } = require('../../utils/pending-action');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const { freezeWorkContext, presentSiteContext, describeContextChange } = require('../../utils/work-context');

Page({
  data: {
    orderId: '',
    sessionId: '',
    lineId: '',
    barcodeMaxLength: REQUEST.barcodeMaxLength,
    view: null,
    loading: false,
    refreshing: false,
    error: '',
    pendingNotice: null,
    recoveryResult: null,
    actionError: '',
    contextChanged: '',
    latestSite: null,
    busyItemId: '',
    replaceDialog: {
      show: false,
      itemId: '',
      sessionId: '',
      lineId: '',
      lineNo: 0,
      barcode: '',
      reason: '',
      submitting: false,
      error: '',
    },
  },

  onLoad(options) {
    this.gate = createRequestGate();
    const orderId = options && options.orderId ? decodeURIComponent(options.orderId) : '';
    const sessionId = options && options.sessionId ? decodeURIComponent(options.sessionId) : '';
    const lineId = options && options.lineId ? decodeURIComponent(options.lineId) : '';
    this.setData(Object.assign({ orderId, sessionId, lineId }, pendingView()));
    if (!orderId) {
      this.setData({ error: '缺少出库单引用，请返回发货列表重新进入' });
      return;
    }
    this.load(false);
  },

  onShow() {
    if (!this.data.orderId) return;
    this.setData(pendingView());
    if (this._loadedOnce && !this.data.loading) this.load(true);
  },

  onPullDownRefresh() {
    this.load(true);
  },

  onUnload() {
    if (this.gate) this.gate.invalidate();
  },

  retry() {
    this.load(false);
  },

  async load(silent) {
    if (this.data.loading && !silent) return;
    const ticket = this.gate.begin();
    if (silent) this.setData({ refreshing: true, error: '' });
    else this.setData({ loading: true, error: '', refreshing: false });
    try {
      const workRequest = this.data.sessionId
        ? api.getWorkSession(this.data.orderId, this.data.sessionId, { taskKey: 'review-work-list' })
        : api.getWorkList(this.data.orderId, undefined, { taskKey: 'review-work-list' });
      const [order, workList] = await Promise.all([
        api.getOrder(this.data.orderId, { taskKey: 'review-order' }),
        workRequest,
      ]);
      if (!this.gate.isCurrent(ticket)) return;
      if (!workList || !Array.isArray(workList.items) || !Array.isArray(workList.events)) {
        throw createAppError('INVALID_RESPONSE', '作业清单响应格式异常，请重试');
      }
      this._order = order;
      let contextChanged = '';
      let latestSite = null;
      if (!this._frozen) {
        const frozen = freezeWorkContext(workList);
        if (frozen) this._frozen = frozen;
      } else {
        const info = describeContextChange(this._frozen, workList);
        if (info.changed) {
          contextChanged = info.message;
          latestSite = presentSiteContext(order, workList);
        }
      }
      const view = presentReview(order, workList, this.data.lineId);
      this.setData(
        Object.assign(
          { view, loading: false, refreshing: false, error: '', busyItemId: '', contextChanged, latestSite },
          pendingView(),
        ),
      );
      this._loadedOnce = true;
    } catch (error) {
      if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
      const message = errorText(error);
      this.setData({ loading: false, refreshing: false, error: message });
      if (!silent) wx.showToast({ title: message, icon: 'none' });
    } finally {
      if (this.gate.isCurrent(ticket)) wx.stopPullDownRefresh();
    }
  },

  updateReplaceDialog(patch) {
    this.setData({ replaceDialog: Object.assign({}, this.data.replaceDialog, patch) });
  },

  async applyRecoveryOutcome(result) {
    if (!result || result.state === 'none') {
      this.setData(Object.assign({ recoveryResult: null }, pendingView()));
      return false;
    }
    const message = result.type === 'session' ? sessionConfirmedMessage() : describeRecoveryResult(result);
    const resolved = ['received', 'history', 'resolved', 'applied'].includes(result.state);
    this.setData(Object.assign({ recoveryResult: message, busyItemId: '' }, pendingView()));
    if (resolved) {
      wx.showToast({ title: message.title, icon: 'none' });
      await this.load(true);
    }
    return resolved;
  },

  async verifyPending() {
    if (this.data.busyItemId || this.data.replaceDialog.submitting) return;
    if (!getPendingAction()) {
      this.setData(Object.assign({ recoveryResult: null }, pendingView()));
      return;
    }
    this.setData({ busyItemId: 'pending', actionError: '' });
    try {
      const result = await workClient.recoverPendingAction();
      await this.applyRecoveryOutcome(result);
    } catch (error) {
      if (isCancelled(error)) return;
      this.setData(
        Object.assign(
          { busyItemId: '', actionError: errorText(error) },
          pendingView(),
        ),
      );
    }
  },

  async retryPending() {
    if (this.data.busyItemId || this.data.replaceDialog.submitting) return;
    if (!getPendingAction()) {
      this.setData(Object.assign({ recoveryResult: null }, pendingView()));
      return;
    }
    this.setData({ busyItemId: 'pending', actionError: '' });
    try {
      const result = await workClient.retryPendingAction();
      await this.applyRecoveryOutcome(result);
    } catch (error) {
      if (isCancelled(error)) return;
      if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
        await this.refreshChangedContext(error);
        return;
      }
      if (isOutcomeUnknown(error)) {
        this.setData(
          Object.assign(
            {
              busyItemId: '',
              recoveryResult: {
                tone: 'warning',
                title: '结果仍未确认',
                message: errorText(error),
              },
            },
            pendingView(),
          ),
        );
      } else {
        this.setData(
          Object.assign(
            { busyItemId: '', actionError: errorText(error) },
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
          this.setData({ actionError: errorText(error) });
          wx.showToast({ title: errorText(error), icon: 'none' });
        }
        this.setData(pendingView());
      },
    });
  },

  reopenPending() {
    try {
      workClient.reopenPendingAction();
    } catch (error) {
      this.setData({ actionError: errorText(error) });
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
    this.setData(pendingView());
  },

  async refreshChangedContext(error) {
    let latestList = null;
    try {
      latestList = await api.getWorkList(this.data.orderId, undefined, { taskKey: 'review-latest-context' });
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
          contextChanged: message,
          latestSite,
          busyItemId: '',
        },
        pendingView(),
      ),
    );
    wx.showToast({ title: '原作业趟次已变化，请核对后重新确认', icon: 'none' });
  },

  reconfirmContext() {
    if (this.data.busyItemId || this.data.replaceDialog.submitting) return;
    this._frozen = null;
    this._replaceDraft = null;
    this.setData({
      contextChanged: '',
      latestSite: null,
      actionError: '',
      recoveryResult: null,
      sessionId: '',
      busyItemId: '',
    });
    this.load(false);
  },

  findValidItem(itemId) {
    return ((this.data.view && this.data.view.validItems) || []).find((item) => item.id === itemId) || null;
  },

  revokeItem(event) {
    if (this.data.busyItemId || this.data.replaceDialog.submitting) return;
    if (getPendingAction()) {
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      this.setData(pendingView());
      return;
    }
    const item = this.findValidItem(event.currentTarget.dataset.id);
    if (!item) return;
    wx.showModal({
      title: '撤回作业项',
      content: `确认撤回第 ${item.lineNo} 行（${item.barcodeText}，${item.quantityText}）？原记录保留为已撤回历史，不计入已登记作业量；Web 已确认实发与库存不因此改变。`,
      confirmText: '确认撤回',
      cancelText: '取消',
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ busyItemId: item.id, actionError: '', recoveryResult: null });
        try {
          const outcome = await workClient.revokeItem(this.data.orderId, item.sessionId, item.id, this._frozen);
          await this.applyRecoveryOutcome(outcome);
        } catch (error) {
          if (isCancelled(error)) return;
          if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
            this.setData({ busyItemId: '' });
            await this.refreshChangedContext(error);
            return;
          }
          if (isOutcomeUnknown(error)) {
            this.setData(
              Object.assign(
                {
                  busyItemId: '',
                  recoveryResult: {
                    tone: 'warning',
                    title: '撤回结果未确认',
                    message: `${errorText(error)}。请先核对清单，必要时使用原请求编号重试。`,
                  },
                },
                pendingView(),
              ),
            );
            return;
          }
          this.setData(
            Object.assign(
              { busyItemId: '', actionError: errorText(error) },
              pendingView(),
            ),
          );
          wx.showToast({ title: errorText(error), icon: 'none' });
        }
      },
    });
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
    if (item.isSelect) {
      wx.navigateTo({
        url:
          `/pages/bucket/index?orderId=${encodeURIComponent(this.data.orderId)}` +
          `&lineId=${encodeURIComponent(item.lineId)}` +
          `&replaceItemId=${encodeURIComponent(item.id)}` +
          `&sessionId=${encodeURIComponent(item.sessionId)}`,
      });
      return;
    }
    this._replaceDraft = null;
    this.updateReplaceDialog({
      show: true,
      itemId: item.id,
      sessionId: item.sessionId,
      lineId: item.lineId,
      lineNo: item.lineNo,
      barcode: '',
      reason: '',
      submitting: false,
      error: '',
    });
  },

  closeReplace() {
    if (this.data.replaceDialog.submitting) return;
    this.updateReplaceDialog({ show: false });
  },

  replaceBarcodeChanged(event) {
    const barcode = String(eventValue(event) || '');
    if (barcode !== this.data.replaceDialog.barcode) this._replaceDraft = null;
    this.updateReplaceDialog({ barcode, error: '' });
  },

  replaceReasonChanged(event) {
    this.updateReplaceDialog({ reason: String(eventValue(event) || '') });
  },

  async submitReplace() {
    const dialog = this.data.replaceDialog;
    if (dialog.submitting) return;
    const validation = validateBarcodeInput(dialog.barcode);
    if (validation) {
      this.updateReplaceDialog({ error: validation });
      return;
    }
    if (getPendingAction()) {
      this.updateReplaceDialog({ error: workClient.PENDING_MESSAGE });
      this.setData(pendingView());
      return;
    }
    this.updateReplaceDialog({ submitting: true, error: '' });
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
      const message = describeRecoveryResult(outcome);
      if (outcome.state === 'applied') {
        this._replaceDraft = null;
        this.updateReplaceDialog({ show: false, submitting: false, error: '', barcode: '', reason: '' });
        await this.applyRecoveryOutcome(outcome);
        return;
      }
      this.updateReplaceDialog({ submitting: false, error: message.message });
      this.setData(Object.assign({ recoveryResult: message }, pendingView()));
    } catch (error) {
      if (isCancelled(error)) return;
      if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
        this.updateReplaceDialog({ show: false, submitting: false, error: '' });
        await this.refreshChangedContext(error);
        return;
      }
      if (isOutcomeUnknown(error)) {
        this.updateReplaceDialog({ show: false, submitting: false, error: '' });
        this.setData(
          Object.assign(
            {
              recoveryResult: {
                tone: 'warning',
                title: '换包结果未确认',
                message: `${errorText(error)}。请先核对清单，必要时使用原请求编号重试。`,
              },
            },
            pendingView(),
          ),
        );
        return;
      }
      this.updateReplaceDialog({ submitting: false, error: errorText(error) });
    }
  },
});

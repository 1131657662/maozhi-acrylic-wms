const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled, isOutcomeUnknown } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { presentReview } = require('../../utils/present');
const workClient = require('../../utils/work-client');
const { validateBarcodeInput, pendingView } = require('../../utils/barcode-entry');
const { getPendingAction } = require('../../utils/pending-action');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const pendingRelease = require('../../utils/pending-release');
const {
  activeTripFromWorkList,
  freezeWorkContext,
  frozenMatchesActiveTrip,
  frozenIdentitiesDiffer,
  presentSiteContext,
  presentFrozenSiteContext,
  describeContextChange,
} = require('../../utils/work-context');
const contextSync = require('../../utils/context-sync');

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
      let workingList = workList;
      let contextChanged = '';
      let latestSite = null;
      let binding = null;
      if (this._reconfirmMode || (!this._frozen && !this.data.sessionId)) {
        binding = await contextSync.bindContextFromList(this.data.orderId, workList, {
          mode: this._reconfirmMode ? 'reconfirm' : 'entry',
          taskKey: 'review-context-bind',
        });
        if (!this.gate.isCurrent(ticket)) return;
        workingList = binding.list || workList;
        if (!workingList || !Array.isArray(workingList.items) || !Array.isArray(workingList.events)) {
          throw createAppError('INVALID_RESPONSE', '作业清单响应格式异常，请重试');
        }
        this._frozen = binding.frozen || null;
        this._activeTrip = activeTripFromWorkList(workingList) || null;
        if (!this._frozen && (binding.noActiveTrip || binding.contextMissing)) {
          contextChanged = contextSync.noActiveTripMessage();
          latestSite = presentSiteContext(order, workingList);
        }
      } else {
        if (!this._frozen) {
          const frozen = freezeWorkContext(workList);
          if (frozen) this._frozen = frozen;
        }
        this._activeTrip = activeTripFromWorkList(workList) || null;
        const info = describeContextChange(this._frozen, workList);
        if (info.changed) {
          contextChanged = info.message;
          latestSite = presentSiteContext(order, workList);
        }
      }
      const site = this._frozen
        ? presentFrozenSiteContext(order, this._frozen, workingList)
        : presentSiteContext(order, workingList);
      const view = presentReview(order, workingList, this.data.lineId, site);
      const nextSessionId = this._frozen && this._frozen.sessionId ? this._frozen.sessionId : '';
      this.setData(
        Object.assign(
          {
            view,
            sessionId: nextSessionId,
            loading: false,
            refreshing: false,
            error: '',
            busyItemId: '',
            contextChanged,
            latestSite,
          },
          pendingView(),
        ),
      );
      if (binding && binding.recoveryResult) {
        const message = describeRecoveryResult(binding.recoveryResult);
        this.setData(Object.assign({ recoveryResult: message, busyItemId: '' }, pendingView()));
        wx.showToast({ title: message.title, icon: 'none' });
      }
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
    const message = describeRecoveryResult(result);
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

  async reconfirmContext() {
    if (this.data.busyItemId || this.data.replaceDialog.submitting || this.data.loading) return;
    this.setData({ busyItemId: 'pending', actionError: '' });
    try {
      const beforeFrozen = this._frozen || null;
      const clearance = await pendingRelease.reconcilePendingForReconfirm();
      if (!clearance.cleared) {
        this.setData(
          Object.assign(
            {
              busyItemId: '',
              actionError: clearance.message || '无法解除原请求，待确认记录已保留',
              ...(clearance.cancelled ? { actionErrorCode: 'PENDING_RELEASE_CANCELLED' } : {}),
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
      this._activeTrip = null;
      this._replaceDraft = null;
      this.updateReplaceDialog({
        show: false,
        itemId: '',
        sessionId: '',
        lineId: '',
        lineNo: 0,
        barcode: '',
        reason: '',
        submitting: false,
        error: '',
      });
      this.setData({
        contextChanged: '',
        latestSite: null,
        actionError: '',
        recoveryResult: null,
        sessionId: '',
        busyItemId: '',
      });
      this._reconfirmMode = true;
      try {
        await this.load(false);
      } finally {
        this._reconfirmMode = false;
      }
      if (frozenIdentitiesDiffer(beforeFrozen, this._frozen)) {
        // 跨趟/换车号或旧作业次失效：旧换包草稿与输入清空，不得带入新趟。
        this._replaceDraft = null;
        this.updateReplaceDialog({
          show: false,
          itemId: '',
          sessionId: '',
          lineId: '',
          lineNo: 0,
          barcode: '',
          reason: '',
          submitting: false,
          error: '',
        });
        this.setData({ recoveryResult: null, actionError: '' });
      }
      if (recovery) {
        const message = describeRecoveryResult(recovery);
        const settled = ['received', 'history', 'resolved', 'applied', 'rejected'].includes(recovery.state);
        this.setData(
          Object.assign(
            {
              recoveryResult: message,
              busyItemId: '',
              actionError: settled ? '' : recovery.message || '',
            },
            pendingView(),
          ),
        );
        if (settled) wx.showToast({ title: message.title, icon: 'none' });
      } else if (clearance.releaseResult && clearance.releaseResult.released) {
        this.setData({ busyItemId: '' });
        wx.showToast({ title: '已核对原请求并重新确认当前现场', icon: 'none' });
      } else {
        this.setData(Object.assign({ busyItemId: '' }, pendingView()));
      }
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ busyItemId: '' });
        return;
      }
      this.setData(Object.assign({ busyItemId: '', actionError: errorText(error) }, pendingView()));
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
  },

  async releasePending() {
    if (this.data.busyItemId || this.data.replaceDialog.submitting || this.data.loading) return;
    if (!getPendingAction()) {
      this.setData(pendingView());
      return;
    }
    this.setData({ busyItemId: 'pending', actionError: '' });
    try {
      const result = await pendingRelease.releasePendingConfirmed();
      await this.applyPendingReleaseResult(result);
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ busyItemId: '' });
        return;
      }
      this.setData(Object.assign({ busyItemId: '', actionError: errorText(error) }, pendingView()));
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
  },

  async applyPendingReleaseResult(result) {
    if (!result || result.state === 'none') {
      this.setData(Object.assign({ busyItemId: '' }, pendingView()));
      return;
    }
    if (result.cancelled || result.state === 'cancelled') {
      this.setData(Object.assign({ busyItemId: '', actionError: '' }, pendingView()));
      return;
    }
    if (result.blocked || result.state === 'blocked') {
      this.setData(
        Object.assign(
          {
            busyItemId: '',
            actionError: result.message || '无法解除原请求，待确认记录已保留',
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
            busyItemId: '',
            recoveryResult: {
              tone: 'success',
              title: '原请求已核对未提交并解除',
              message:
                '服务端已核对确认原趟已变化且原请求未执行；本机待确认记录已解除。请点击“重新读取并按当前现场确认”后继续。',
            },
            actionError: '',
          },
          pendingView(),
        ),
      );
      wx.showToast({ title: '已核对未提交并解除原请求', icon: 'none' });
      return;
    }
    if (['received', 'history', 'applied', 'resolved', 'rejected'].includes(result.state)) {
      await this.applyRecoveryOutcome(result);
      return;
    }
    if (result.state === 'conflict') {
      const message = describeRecoveryResult(result);
      this.setData(
        Object.assign(
          {
            busyItemId: '',
            actionError: message.message,
            recoveryResult: message,
          },
          pendingView(),
        ),
      );
      return;
    }
    this.setData(Object.assign({ busyItemId: '' }, pendingView()));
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
    if (!this._frozen || !this._frozen.sessionId) {
      this.setData({
        actionError: '当前没有可用的活动趟作业身份，请重新读取并按当前现场确认后再操作',
      });
      wx.showToast({ title: '当前没有可用的活动趟，不能提交', icon: 'none' });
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

  replaceGuard(item) {
    const frozen = this._frozen;
    if (!frozen || !frozen.sessionId) {
      return '当前没有可用的活动趟作业身份，请先重新读取并按当前现场确认后再换包。';
    }
    if (!this._activeTrip) {
      return '当前没有活动趟，不能换包；请等待 Web 开启活动趟并重新确认现场后再操作。';
    }
    if (!frozenMatchesActiveTrip(frozen, this._activeTrip)) {
      return '原作业次已不是当前活动趟（旧作业次或旧趟），不能继续换包；请重新确认当前现场后再操作。';
    }
    if (!item) return '未找到要换包的有效作业项，请刷新清单后重试。';
    if (String(item.sessionId) !== String(frozen.sessionId)) {
      return '该作业项属于旧作业次或其他作业次，不能挂到当前趟换包；请刷新清单后重试。';
    }
    return '';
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
      this.setData({ actionError: guardMessage });
      wx.showToast({ title: guardMessage, icon: 'none' });
      return;
    }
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
    if (!this._frozen || !this._frozen.sessionId) {
      this.updateReplaceDialog({ error: '当前没有可用的活动趟作业身份，请重新确认当前现场后再操作' });
      this.setData({
        actionError: '当前没有可用的活动趟作业身份，请重新读取并按当前现场确认后再操作',
      });
      return;
    }
    const guardMessage = this.replaceGuard({ id: dialog.itemId, sessionId: dialog.sessionId });
    if (guardMessage || String(dialog.sessionId) !== String(this._frozen.sessionId)) {
      const message = guardMessage || '换包目标不属于当前作业次，不能挂到当前趟；请关闭后重新选择。';
      this.updateReplaceDialog({ error: message });
      this.setData({ actionError: message });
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

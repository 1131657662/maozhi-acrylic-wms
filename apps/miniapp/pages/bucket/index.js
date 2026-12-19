const api = require('../../utils/api');
const { createAppError, errorText, isCancelled, isOutcomeUnknown } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { formatTonnesText } = require('../../utils/format');
const workClient = require('../../utils/work-client');
const { getPendingAction } = require('../../utils/pending-action');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const { describePendingAction } = require('../../utils/work-recovery');
const pendingRelease = require('../../utils/pending-release');
const { presentDetail, presentBucketOptions } = require('../../utils/present');
const { pendingView } = require('../../utils/barcode-entry');
const {
  activeTripFromWorkList,
  freezeWorkContext,
  frozenMatchesActiveTrip,
  frozenIdentitiesDiffer,
  overlayFrozenSession,
  presentSiteContext,
  presentFrozenSiteContext,
  describeContextChange,
} = require('../../utils/work-context');
const contextSync = require('../../utils/context-sync');

function sameBucketDraft(draft, lineId, bucket, quantity) {
  if (!draft || !draft.body || draft.body.entryMethod !== 'select') return false;
  const body = draft.body;
  const target = body.bucket || {};
  return (
    body.lineId === lineId &&
    Number(body.pieceCount) === Number(quantity) &&
    Number(body.unitWeightGrams) === Number(bucket.pieceWeightGrams) &&
    (target.batchId || null) === (bucket.batchId || null) &&
    (target.grade === null || target.grade === undefined ? null : String(target.grade)) ===
      (bucket.grade === null || bucket.grade === undefined ? null : String(bucket.grade)) &&
    Number(target.pieceWeightGrams) === Number(bucket.pieceWeightGrams)
  );
}

Page({
  data: {
    orderId: '',
    lineId: '',
    replaceItemId: '',
    replaceSessionId: '',
    replaceMode: false,
    context: null,
    buckets: [],
    emptyText: '',
    loading: false,
    error: '',
    selectedKey: '',
    selectedBucket: null,
    selectedSummary: null,
    submitting: false,
    completed: false,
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
    const replaceItemId = options && options.replaceItemId ? decodeURIComponent(options.replaceItemId) : '';
    const replaceSessionId = options && options.sessionId ? decodeURIComponent(options.sessionId) : '';
    this.setData(
      Object.assign(
        { orderId, lineId, replaceItemId, replaceSessionId, replaceMode: Boolean(replaceItemId) },
        pendingView(),
      ),
    );
    if (!orderId || !lineId) {
      this.setData({ error: '缺少原行引用，请返回发货详情重新选择原行' });
      return;
    }
    if (replaceItemId && !replaceSessionId) {
      this.setData({ error: '缺少原作业次引用，请返回本趟复核重新操作' });
      return;
    }
    this.load(false);
  },

  onShow() {
    if (!this.data.orderId) return;
    this.setData(pendingView());
  },

  retry() {
    this.load(false);
  },

  async load(silent) {
    if (this.data.loading) return;
    if (!silent) this.setData({ loading: true, error: '' });
    try {
      const workRequest = this.data.replaceMode
        ? api.getWorkList(this.data.orderId, this.data.replaceSessionId, { taskKey: 'bucket-work-list' })
        : api.getWorkList(this.data.orderId, undefined, { taskKey: 'bucket-work-list' });
      const [order, options, initialList] = await Promise.all([
        api.getOrder(this.data.orderId, { taskKey: 'bucket-order' }),
        api.listBucketOptions(this.data.orderId, { taskKey: 'bucket-options' }),
        workRequest,
      ]);
      if (!order || !Array.isArray(order.lines)) {
        throw createAppError('INVALID_RESPONSE', '出库单详情响应格式异常，请重试');
      }
      const orderLine = order.lines.find((line) => line.id === this.data.lineId);
      if (!orderLine) {
        throw createAppError('LINE_NOT_IN_ORDER', '所选原行不在当前出库单中，请返回发货详情重新选择');
      }
      this._order = order;
      let workList = initialList;
      let binding = null;
      let contextChanged = '';
      let latestSite = null;
      if (!this._frozen && !this.data.replaceMode) {
        binding = await contextSync.bindContextFromList(this.data.orderId, initialList, {
          mode: this._reconfirmMode ? 'reconfirm' : 'entry',
          taskKey: 'bucket-context-bind',
        });
        workList = binding.list || initialList;
        if (binding.frozen) this._frozen = binding.frozen;
        if (!this._frozen && (binding.noActiveTrip || binding.contextMissing)) {
          contextChanged = contextSync.noActiveTripMessage();
          latestSite = presentSiteContext(order, workList);
        }
      } else if (!this._frozen && this.data.replaceMode) {
        // 旧换包入口：只有旧作业次仍是当前活动趟的 open 会话时才允许继续换包；
        // 绝不把旧 replaceItemId/sessionId 直接挂到新活动趟或新作业次。
        const activeTrip = activeTripFromWorkList(initialList);
        const oldSession = initialList && initialList.session;
        const oldFrozen = oldSession ? freezeWorkContext(initialList) : null;
        const oldUsable =
          Boolean(oldFrozen) &&
          Boolean(activeTrip) &&
          oldFrozen.sessionId === this.data.replaceSessionId &&
          oldSession &&
          oldSession.status === 'open' &&
          oldSession.tripStatus !== 'confirmed' &&
          oldSession.tripStatus !== 'cancelled' &&
          frozenMatchesActiveTrip(oldFrozen, activeTrip);
        if (oldUsable) {
          this._frozen = oldFrozen;
        } else {
          this._frozen = null;
          if (!activeTrip) {
            contextChanged = contextSync.noActiveTripMessage();
          } else if (oldFrozen && !frozenMatchesActiveTrip(oldFrozen, activeTrip)) {
            contextChanged = describeContextChange(oldFrozen, initialList).message;
          } else {
            contextChanged =
              '原换包作业次已关闭或失效，不能继续把旧换包挂到新作业次；请退出旧换包并重新确认当前现场后重新选择实际桶。';
          }
          latestSite = presentSiteContext(order, initialList);
        }
      } else if (this._frozen && workList) {
        const info = describeContextChange(this._frozen, workList);
        if (info.changed) {
          contextChanged = info.message;
          latestSite = presentSiteContext(order, workList);
        }
      }
      const shownList = overlayFrozenSession(workList, this._frozen);
      const view = presentDetail(order, null);
      const lineView = view.lines.find((line) => line.id === this.data.lineId);
      const bucketLine = presentBucketOptions(
        options,
        this.data.lineId,
        orderLine,
        shownList,
        this.data.replaceMode ? this.data.replaceItemId : '',
      );
      const site = this._frozen
        ? presentFrozenSiteContext(order, this._frozen, shownList)
        : presentSiteContext(order, workList);
      const buckets = bucketLine
        ? bucketLine.buckets.map((bucket) => Object.assign({}, bucket, { quantity: 1 }))
        : [];
      let emptyText = '';
      if (!bucketLine) emptyText = '未找到该原行的件重候选，请返回详情重新进入或刷新重试';
      else if (bucketLine.measureMode !== 'piece_weight') emptyText = '本行为按包/吨计量，不适用选件重';
      else if (!buckets.length) {
        emptyText = '当前没有符合计划限制的实际件重库存候选，不能伪造库存；请核对计划批号/等级或联系仓库核实';
      }
      this.setData({
        context: {
          orderNo: view.orderNo,
          statusLabel: view.statusLabel,
          statusTone: view.statusTone,
          customerName: site.customerName,
          vehicleNo: site.vehicleNo,
          ownerName: site.ownerName,
          warehouseName: site.warehouseName,
          tripLabel: site.tripLabel,
          lineLabel: lineView ? `第 ${lineView.lineNo} 行` : '原行',
          productLabel: lineView ? lineView.productLabel : bucketLine ? bucketLine.productLabel : '商品名称待确认',
          measureModeLabel: bucketLine ? bucketLine.measureModeLabel : lineView ? lineView.measureModeLabel : '计量方式待确认',
          planBatchText: bucketLine ? bucketLine.planBatchText : '不限制',
          planGradeText: bucketLine ? bucketLine.planGradeText : '不限制',
        },
        buckets,
        emptyText,
        selectedKey: '',
        selectedBucket: null,
        selectedSummary: null,
        loading: false,
        error: '',
        contextChanged,
        latestSite,
      });
      if (binding && binding.recoveryResult) {
        const message = describeRecoveryResult(binding.recoveryResult);
        this.setData(Object.assign({ result: message, unknown: Boolean(getPendingAction()) }, pendingView()));
        wx.showToast({ title: message.title, icon: 'none' });
      }
    } catch (error) {
      if (isCancelled(error)) return;
      const message = errorText(error);
      this.setData({ loading: false, error: message });
      if (!silent) wx.showToast({ title: message, icon: 'none' });
    }
  },

  refreshOptions() {
    this.load(false);
  },

  goReview() {
    wx.navigateTo({
      url: `/pages/review/index?orderId=${encodeURIComponent(this.data.orderId)}&lineId=${encodeURIComponent(this.data.lineId)}`,
    });
  },

  noop() {},

  selectBucket(event) {
    if (this.data.submitting || this.data.completed) return;
    const key = event.currentTarget.dataset.key;
    const bucket = (this.data.buckets || []).find((item) => item.key === key);
    if (!bucket) return;
    if (!bucket.selectable) {
      wx.showToast({ title: '该实际桶当前可选数量为 0', icon: 'none' });
      return;
    }
    const quantity = Math.max(1, Math.min(Number(bucket.quantity) || 1, bucket.availablePieces));
    bucket.quantity = quantity;
    this.setData({
      buckets: this.data.buckets,
      selectedKey: key,
      selectedBucket: bucket,
      selectedSummary: {
        title: `批号 ${bucket.batchNoText} · 等级 ${bucket.gradeText} · 件重 ${bucket.pieceWeightText}`,
        quantityText: `${quantity} 件`,
        weightText: formatTonnesText(bucket.pieceWeightGrams * quantity),
      },
      actionError: '',
      actionErrorCode: '',
    });
  },

  quantityChanged(event) {
    if (this.data.submitting || this.data.completed) return;
    const key = event.currentTarget.dataset.key;
    const bucket = (this.data.buckets || []).find((item) => item.key === key);
    if (!bucket) return;
    const raw = Number(eventValue(event));
    let quantity = Number.isFinite(raw) ? Math.round(raw) : 1;
    if (quantity < 1) quantity = 1;
    if (quantity > bucket.availablePieces) {
      quantity = bucket.availablePieces;
      wx.showToast({ title: `最多可选 ${bucket.availablePieces} 件`, icon: 'none' });
    }
    if (quantity < 1) return;
    bucket.quantity = quantity;
    this.setData({
      buckets: this.data.buckets,
      selectedKey: key,
      selectedBucket: bucket,
      selectedSummary: {
        title: `批号 ${bucket.batchNoText} · 等级 ${bucket.gradeText} · 件重 ${bucket.pieceWeightText}`,
        quantityText: `${quantity} 件`,
        weightText: formatTonnesText(bucket.pieceWeightGrams * quantity),
      },
      actionError: '',
      actionErrorCode: '',
    });
  },

  async submit() {
    if (this.data.submitting || this.data.completed) return;
    if (!this.data.context) {
      this.setData({ actionError: '原行信息尚未加载成功，请重试' });
      return;
    }
    if (!this._frozen || !this._frozen.sessionId) {
      this.setData({
        actionError:
          this.data.contextChanged || '当前没有可用的活动趟作业身份，请先重新读取并按当前现场确认后再操作',
        actionErrorCode: 'WORK_CONTEXT_MISSING',
      });
      return;
    }
    const bucket = (this.data.buckets || []).find((item) => item.key === this.data.selectedKey);
    if (!bucket) {
      this.setData({ actionError: '请先选择一种实际库存件重桶', actionErrorCode: 'VALIDATION_ERROR' });
      return;
    }
    const quantity = Math.round(Number(bucket.quantity));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > bucket.availablePieces) {
      this.setData({
        actionError: `件数需为 1 至 ${bucket.availablePieces} 的整数，且不能超过候选可用数`,
        actionErrorCode: 'VALIDATION_ERROR',
      });
      return;
    }
    if (!bucket.selectable) {
      this.setData({ actionError: '所选实际桶当前可选数量为 0，请刷新候选或改选', actionErrorCode: 'BUCKET_NOT_ALLOWED' });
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
      if (!sameBucketDraft(this._draft, this.data.lineId, bucket, quantity)) {
        this._draft = workClient.buildSelectDraft(this.data.lineId, bucket, quantity);
      }
      if (this.data.replaceMode) {
        const frozen = this._frozen;
        if (!frozen || !frozen.sessionId) {
          throw createAppError('WORK_CONTEXT_MISSING', '尚未取得当前作业身份，请重新确认现场后再操作');
        }
        const replaceSessionId = frozen.sessionId;
        const outcome = await workClient.replaceItem(
          this.data.orderId,
          replaceSessionId,
          this.data.replaceItemId,
          this._draft.body,
          '换包',
          frozen,
        );
        this.applyRecoveryResult(outcome, true);
      } else {
        const frozen = this._frozen;
        if (!frozen || !frozen.sessionId) {
          throw createAppError('WORK_CONTEXT_MISSING', '尚未取得本页作业身份，请刷新现场信息后重试');
        }
        const outcome = await workClient.addItem(this.data.orderId, frozen.sessionId, this._draft.body, frozen);
        await this.applyRecoveryResult(outcome, false);
      }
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
      latestList = await api.getWorkList(this.data.orderId, undefined, { taskKey: 'bucket-latest-context' });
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
      const wasReplace = this.data.replaceMode;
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
        selectedKey: '',
        selectedBucket: null,
        selectedSummary: null,
        ...(wasReplace ? { replaceMode: false, replaceItemId: '', replaceSessionId: '' } : {}),
      });
      this._reconfirmMode = true;
      try {
        await this.load(false);
      } finally {
        this._reconfirmMode = false;
      }
      if (frozenIdentitiesDiffer(beforeFrozen, this._frozen) || wasReplace) {
        // 跨趟/换车号或退出旧换包：旧选桶、件重、草稿与旧 replace 引用一律不遗留。
        this._draft = null;
        this.setData({
          selectedKey: '',
          selectedBucket: null,
          selectedSummary: null,
          actionError: '',
          actionErrorCode: '',
          result: null,
          unknown: false,
        });
      }
      if (recovery) {
        await this.applyRecoveryResult(recovery, Boolean(this.data.replaceMode));
      } else if (clearance.releaseResult && clearance.releaseResult.released) {
        this.setData({ submitting: false, unknown: false });
        wx.showToast({ title: '已核对原请求并重新确认当前现场', icon: 'none' });
      } else if (wasReplace) {
        this.setData({ submitting: false, unknown: false });
        wx.showToast({ title: '已退出旧趟换包并重新确认当前现场', icon: 'none' });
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
      await this.applyRecoveryResult(result, this.data.replaceMode);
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

  async applyRecoveryResult(result, replaceMode) {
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
      if (replaceMode && result.state === 'applied') {
        update.completed = true;
        this.setData(update);
        wx.showToast({ title: '换包已登记，原记录保留为历史', icon: 'none' });
        setTimeout(() => {
          wx.navigateBack({ delta: 1 });
        }, 700);
        return;
      }
      update.selectedKey = '';
      update.selectedBucket = null;
      update.selectedSummary = null;
      this.setData(update);
      if (!replaceMode && (result.state === 'received' || result.state === 'history')) {
        await this.load(true);
      }
      return;
    }
    this.setData(update);
    if (rejected) wx.showToast({ title: message.title, icon: 'none' });
  },

  async refreshAfterSessionRecovery(result) {
    const beforeFrozen = this._frozen || null;
    this._frozen = null;
    this._draft = null;
    this._reconfirmMode = true;
    try {
      await this.load(false);
    } finally {
      this._reconfirmMode = false;
    }
    if (frozenIdentitiesDiffer(beforeFrozen, this._frozen)) {
      this._draft = null;
      this.setData({ selectedKey: '', selectedBucket: null, selectedSummary: null });
    }
    await this.applyRecoveryResult(result, Boolean(this.data.replaceMode));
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
        await this.applyRecoveryResult(result, this.data.replaceMode);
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
        return;
      }
      const isReplace =
        this.data.replaceMode ||
        Boolean(result && result.action && result.action.type === 'replace');
      await this.applyRecoveryResult(result, isReplace);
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

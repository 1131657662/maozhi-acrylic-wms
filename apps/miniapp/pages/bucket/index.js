const api = require('../../utils/api');
const { createAppError, errorText, isCancelled, isOutcomeUnknown } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { formatTonnesText } = require('../../utils/format');
const workClient = require('../../utils/work-client');
const { getPendingAction } = require('../../utils/pending-action');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const { describePendingAction } = require('../../utils/work-recovery');
const { presentDetail, presentBucketOptions } = require('../../utils/present');
const { pendingView, sessionConfirmedMessage } = require('../../utils/barcode-entry');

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
      const [order, options, workList] = await Promise.all([
        api.getOrder(this.data.orderId, { taskKey: 'bucket-order' }),
        api.listBucketOptions(this.data.orderId, { taskKey: 'bucket-options' }),
        api.getWorkList(this.data.orderId).catch(() => null),
      ]);
      if (!order || !Array.isArray(order.lines)) {
        throw createAppError('INVALID_RESPONSE', '出库单详情响应格式异常，请重试');
      }
      const orderLine = order.lines.find((line) => line.id === this.data.lineId);
      if (!orderLine) {
        throw createAppError('LINE_NOT_IN_ORDER', '所选原行不在当前出库单中，请返回发货详情重新选择');
      }
      const view = presentDetail(order, null);
      const lineView = view.lines.find((line) => line.id === this.data.lineId);
      const bucketLine = presentBucketOptions(
        options,
        this.data.lineId,
        orderLine,
        workList,
        this.data.replaceMode ? this.data.replaceItemId : '',
      );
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
      });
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
        const outcome = await workClient.replaceItem(
          this.data.orderId,
          this.data.replaceSessionId,
          this.data.replaceItemId,
          this._draft.body,
          '换包',
        );
        this.applyRecoveryResult(outcome, true);
      } else {
        const session = await workClient.ensureSession(this.data.orderId);
        const outcome = await workClient.addItem(this.data.orderId, session.sessionId, this._draft.body);
        await this.applyRecoveryResult(outcome, false);
      }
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

  async applyRecoveryResult(result, replaceMode) {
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
      await this.applyRecoveryResult(result, this.data.replaceMode);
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
      const isReplace =
        this.data.replaceMode ||
        Boolean(result && result.action && result.action.type === 'replace');
      await this.applyRecoveryResult(result, isReplace);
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

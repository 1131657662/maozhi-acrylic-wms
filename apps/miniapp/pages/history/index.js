const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { createRequestGate } = require('../../utils/request-sequence');
const { presentWorkHistory } = require('../../utils/present');

function historyKey(item) {
  if (!item) return '';
  if (item.id) return String(item.id);
  if (item.clientKey) return `client:${item.clientKey}`;
  return [
    item.orderId,
    item.sessionId,
    item.lineId,
    item.recordedAt,
    item.entryMethod,
    item.barcode || '',
    item.pieceCount,
  ].join('|');
}

Page({
  data: {
    groups: [],
    total: 0,
    page: 1,
    loadedCount: 0,
    groupCount: 0,
    loading: false,
    loadingMore: false,
    error: '',
    hasMore: false,
  },

  onLoad() {
    this.gate = createRequestGate();
    this._rawItems = [];
  },

  onShow() {
    this.load(true);
  },

  onUnload() {
    if (this.gate) this.gate.invalidate();
  },

  onPullDownRefresh() {
    this.load(true);
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading && !this.data.loadingMore) this.load(false);
  },

  retry() {
    this.load(true);
  },

  loadMore() {
    if (!this.data.hasMore || this.data.loading || this.data.loadingMore) return;
    this.load(false);
  },

  goDetail(event) {
    const orderId = event.currentTarget.dataset.orderId;
    const sessionId = event.currentTarget.dataset.sessionId;
    if (!orderId || !sessionId) return;
    wx.navigateTo({
      url: `/pages/review/index?orderId=${encodeURIComponent(orderId)}&sessionId=${encodeURIComponent(sessionId)}`,
    });
  },

  async load(reset) {
    if (!this.gate) this.gate = createRequestGate();
    const page = reset ? 1 : this.data.page || 1;
    if (!reset && (this.data.loading || this.data.loadingMore || !this.data.hasMore)) return;
    const ticket = this.gate.begin();
    if (reset) this.setData({ loading: true, loadingMore: false, error: '' });
    else this.setData({ loadingMore: true, error: '' });
    try {
      const result = await api.listWorkHistory(
        { page, pageSize: REQUEST.historyPageSize },
        { taskKey: 'work-history' },
      );
      if (!this.gate.isCurrent(ticket)) return;
      if (!result || !Array.isArray(result.items) || typeof result.total !== 'number') {
        throw createAppError('INVALID_RESPONSE', '我的作业记录响应格式异常，请重试');
      }
      const source = reset ? [] : this._rawItems || [];
      const seen = new Set();
      const mergedRaw = source.concat(result.items).filter((item) => {
        const key = historyKey(item);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      this._rawItems = mergedRaw;
      const view = presentWorkHistory({
        items: mergedRaw,
        total: result.total,
        page,
        pageSize: result.pageSize || REQUEST.historyPageSize,
      });
      this.setData({
        groups: view.groups,
        total: view.total,
        page: page + 1,
        loadedCount: mergedRaw.length,
        groupCount: view.groups.length,
        hasMore: mergedRaw.length < view.total,
        loading: false,
        loadingMore: false,
        error: '',
      });
    } catch (error) {
      if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
      const message = errorText(error);
      this.setData({ error: message, loading: false, loadingMore: false });
      wx.showToast({ title: message, icon: 'none' });
    } finally {
      if (this.gate.isCurrent(ticket)) wx.stopPullDownRefresh();
    }
  },
});

const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { createRequestGate } = require('../../utils/request-sequence');
const mineView = require('../../utils/mine-view');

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
    timeline: [],
    groups: [],
    total: 0,
    pendingCount: 0,
    pendingText: '',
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
    const dataset = (event && event.currentTarget && event.currentTarget.dataset) || {};
    const orderId = dataset.orderId;
    const sessionId = dataset.sessionId;
    if (!orderId) return;
    wx.navigateTo({
      url:
        `/pages/review/index?orderId=${encodeURIComponent(orderId)}` +
        (sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ''),
    });
  },

  goOutbound() {
    wx.switchTab({ url: '/pages/outbound/index' });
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
        throw createAppError('INVALID_RESPONSE', '作业记录暂时无法读取，请重试');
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
      const view = mineView.presentWorkTimeline({
        items: mergedRaw,
        total: result.total,
        page,
        pageSize: result.pageSize || REQUEST.historyPageSize,
      });
      const pendingCount = mergedRaw.filter(
        (item) => item && item.status === 'active' && item.reviewStatus === 'pending',
      ).length;
      const hasMore = mergedRaw.length < view.total;
      this.setData({
        timeline: view.timeline,
        groups: view.groups,
        total: view.total,
        pendingCount,
        pendingText: pendingCount > 0 ? `${hasMore ? '已加载中' : ''}待核对 ${pendingCount}` : '',
        page: page + 1,
        loadedCount: mergedRaw.length,
        groupCount: view.groups.length,
        hasMore,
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

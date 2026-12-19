const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { getToken } = require('../../utils/session');
const { presentInboundRow } = require('../../utils/present');

Page({
  data: {
    keyword: '',
    items: [],
    total: 0,
    page: 1,
    itemCount: 0,
    loading: false,
    loadingMore: false,
    error: '',
    hasMore: false,
  },

  onLoad() {
    this.gate = createRequestGate();
  },

  onShow() {
    if (!getToken()) {
      wx.reLaunch({ url: '/pages/login/index' });
      return;
    }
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

  keywordChanged(event) {
    this.setData({ keyword: String(eventValue(event) || '') });
  },

  searchNow() {
    this.load(true);
  },

  clearSearch() {
    this.setData({ keyword: '' });
    this.load(true);
  },

  goOutbound() {
    wx.switchTab({ url: '/pages/outbound/index' });
  },

  openInbound(event) {
    const id = event.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/inbound-detail/index?id=${encodeURIComponent(id)}` });
  },

  async load(reset) {
    if (!this.gate) this.gate = createRequestGate();
    const page = reset ? 1 : this.data.page || 1;
    if (!reset && (this.data.loading || this.data.loadingMore || !this.data.hasMore)) return;
    const ticket = this.gate.begin();
    if (reset) this.setData({ loading: true, loadingMore: false, error: '' });
    else this.setData({ loadingMore: true, error: '' });
    try {
      const result = await api.listInbound(
        { page, pageSize: REQUEST.inboundPageSize, keyword: String(this.data.keyword || '').trim() },
        { taskKey: 'inbound-list' },
      );
      if (!this.gate.isCurrent(ticket)) return;
      if (!result || !Array.isArray(result.items) || typeof result.total !== 'number') {
        throw createAppError('INVALID_RESPONSE', '入库单列表响应格式异常，请重试');
      }
      const incoming = result.items.map(presentInboundRow);
      const source = reset ? [] : this.data.items || [];
      const seen = new Set();
      const merged = source.concat(incoming).filter((item) => {
        if (!item || seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
      this.setData({
        items: merged,
        total: result.total,
        page: page + 1,
        itemCount: merged.length,
        hasMore: merged.length < result.total,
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

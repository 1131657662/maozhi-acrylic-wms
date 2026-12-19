const api = require('../../utils/api');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { presentInboundDetail } = require('../../utils/present');

Page({
  data: {
    id: '',
    receipt: null,
    loading: false,
    error: '',
  },

  onLoad(options) {
    const id = options && options.id ? decodeURIComponent(options.id) : '';
    this.setData({ id });
    if (!id) {
      this.setData({ error: '缺少入库单引用，请返回单据列表重新进入' });
      return;
    }
    this.load();
  },

  onPullDownRefresh() {
    this.load();
  },

  retry() {
    this.load();
  },

  async load() {
    if (!this.data.id || this.data.loading) return;
    this.setData({ loading: true, error: '' });
    try {
      const receipt = await api.getInbound(this.data.id, { taskKey: 'inbound-detail' });
      if (!receipt || !receipt.receiptNo || !Array.isArray(receipt.lines)) {
        throw createAppError('INVALID_RESPONSE', '入库单详情响应格式异常，请重试');
      }
      this.setData({ receipt: presentInboundDetail(receipt), loading: false, error: '' });
    } catch (error) {
      if (isCancelled(error)) return;
      const message = errorText(error);
      this.setData({ loading: false, error: message });
      wx.showToast({ title: message, icon: 'none' });
    } finally {
      wx.stopPullDownRefresh();
    }
  },
});

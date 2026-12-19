const api = require('../../utils/api');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { createRequestGate } = require('../../utils/request-sequence');
const { presentDetail } = require('../../utils/present');
const { recordRecent } = require('../../utils/recent');
const { sessionStatusLabel } = require('../../utils/labels');
const { presentSiteContext } = require('../../utils/work-context');

Page({
  data: {
    id: '',
    order: null,
    lines: [],
    selectedLineId: '',
    selectedLine: null,
    sessionText: '',
    loading: false,
    refreshing: false,
    error: '',
  },

  onLoad(options) {
    this.gate = createRequestGate();
    const id = options && options.id ? decodeURIComponent(options.id) : '';
    this.setData({ id });
    if (!id) {
      this.setData({ error: '缺少出库单引用，请返回发货列表重新进入' });
      return;
    }
    this.load(false);
  },

  onShow() {
    if (this._loadedOnce) this.load(true);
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
    if (!this.data.id) return;
    if (this.data.loading && !silent) return;
    const ticket = this.gate.begin();
    if (silent) this.setData({ refreshing: true, error: '' });
    else this.setData({ loading: true, error: '', refreshing: false });
    try {
      const [order, workList] = await Promise.all([
        api.getOrder(this.data.id, { taskKey: 'detail-order' }),
        api.getWorkList(this.data.id, undefined, { taskKey: 'detail-work-list' }),
      ]);
      if (!this.gate.isCurrent(ticket)) return;
      if (!order || !Array.isArray(order.lines)) {
        throw createAppError('INVALID_RESPONSE', '出库单详情响应格式异常，请重试');
      }
      const view = presentDetail(order, workList);
      const selectedLine = view.lines.find((line) => line.id === this.data.selectedLineId) || null;
      const session = workList && workList.session;
      const site = presentSiteContext(order, workList);
      const sessionText = session
        ? `本趟作业：第 ${session.attemptNo || 1} 次作业 · ${site.tripLabel} · 车号 ${site.vehicleNo} · ${sessionStatusLabel(session.status)}`
        : `本趟作业：${site.tripLabel} · 车号 ${site.vehicleNo} · 尚未开始登记`;
      recordRecent(this.data.id);
      this.setData({
        order: view,
        lines: view.lines,
        selectedLine,
        selectedLineId: selectedLine ? selectedLine.id : '',
        sessionText,
        loading: false,
        refreshing: false,
        error: '',
      });
      this._loadedOnce = true;
    } catch (error) {
      if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
      const message = errorText(error);
      this.setData({ error: message, loading: false, refreshing: false });
      if (!silent) wx.showToast({ title: message, icon: 'none' });
    } finally {
      if (this.gate.isCurrent(ticket)) wx.stopPullDownRefresh();
    }
  },

  selectLine(event) {
    const id = event.currentTarget.dataset.id;
    const line = (this.data.lines || []).find((item) => item.id === id) || null;
    if (!line) return;
    this.setData({ selectedLineId: line.id, selectedLine: line });
  },

  requireSelectedLine() {
    const line = this.data.selectedLine;
    if (!line) wx.showToast({ title: '请先选择原行', icon: 'none' });
    return line;
  },

  goScan() {
    const line = this.requireSelectedLine();
    if (!line) return;
    wx.navigateTo({
      url: `/pages/scan/index?orderId=${encodeURIComponent(this.data.id)}&lineId=${encodeURIComponent(line.id)}`,
    });
  },

  goManual() {
    const line = this.requireSelectedLine();
    if (!line) return;
    wx.navigateTo({
      url: `/pages/manual/index?orderId=${encodeURIComponent(this.data.id)}&lineId=${encodeURIComponent(line.id)}`,
    });
  },

  goBucket() {
    const line = this.requireSelectedLine();
    if (!line) return;
    if (!line.isPieceWeight) {
      wx.showToast({ title: '本行为按包/吨计量，不适用选件重', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: `/pages/bucket/index?orderId=${encodeURIComponent(this.data.id)}&lineId=${encodeURIComponent(line.id)}`,
    });
  },

  goReview() {
    wx.navigateTo({
      url: `/pages/review/index?orderId=${encodeURIComponent(this.data.id)}`,
    });
  },
});

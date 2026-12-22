const api = require('../../utils/api');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { recordRecent } = require('../../utils/recent');
const docsView = require('../../utils/docs-view');
const docsSubviewsDisplay = require('../../utils/docs-subviews-display');

const WEIGHT_PREVIEW_COUNT = 8;

function safeDecode(value) {
  const text = String(value === null || value === undefined ? '' : value);
  try {
    return decodeURIComponent(text);
  } catch (error) {
    return text;
  }
}

Page({
  data: {
    id: '',
    receipt: null,
    loading: false,
    refreshing: false,
    error: '',
    visibleLines: [],
    lineCountText: '共 0 行',
    lineQuery: '',
    searchOpen: false,
    hasQuery: false,
    datesOpen: false,
    weightPreviewCount: WEIGHT_PREVIEW_COUNT,
    targetLineNo: 0,
  },

  onLoad(options) {
    this.gate = createRequestGate();
    this._baseLines = [];
    this._expandedKeys = {};
    this._collapsedKeys = {};
    this._weightsExpanded = {};
    const id = options && options.id ? safeDecode(options.id) : '';
    const lineNo = options && options.line ? Number(options.line) || 0 : 0;
    const query = options && options.q ? safeDecode(options.q).trim().slice(0, 80) : '';
    this.setData({
      id,
      targetLineNo: lineNo,
      lineQuery: query,
      searchOpen: Boolean(query),
    });
    if (!id) {
      this.setData({ error: '缺少入库单引用，请返回单据列表重新进入' });
      return;
    }
    this.load();
  },

  onUnload() {
    if (this.gate) this.gate.invalidate();
  },

  onPullDownRefresh() {
    this.load();
  },

  retry() {
    this.load();
  },

  toggleDates() {
    this.setData({ datesOpen: !this.data.datesOpen });
  },

  toggleSearch() {
    const next = !this.data.searchOpen;
    if (next) {
      this.setData({ searchOpen: true });
      return;
    }
    this.setData({ searchOpen: false, lineQuery: '' });
    this.applyLineView();
  },

  lineQueryChanged(event) {
    const value = String(eventValue(event) || '');
    this.setData({ lineQuery: value });
    this.applyLineView();
  },

  lineSearchNow() {
    this.applyLineView();
  },

  clearLineQuery() {
    if (!this.data.lineQuery && !this.data.hasQuery) return;
    this.setData({ lineQuery: '' });
    this.applyLineView();
  },

  toggleLine(event) {
    const key = event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset.key
      : '';
    if (!key) return;
    if (docsView.trimText(this.data.lineQuery)) {
      this._collapsedKeys[key] = !this._collapsedKeys[key];
    } else {
      this._expandedKeys[key] = !this._expandedKeys[key];
    }
    this.applyLineView();
  },

  toggleWeights(event) {
    const key = event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset.key
      : '';
    if (!key) return;
    this._weightsExpanded[key] = !this._weightsExpanded[key];
    this.applyLineView();
  },

  scrollToLine(lineNo) {
    try {
      if (typeof wx.pageScrollTo === 'function') {
        wx.pageScrollTo({ selector: `#doc-line-${lineNo}`, duration: 0 });
      }
    } catch (error) {
      // 滚动定位失败不影响只读内容。
    }
  },

  applyLineView() {
    const view = docsView.buildDocLineView(
      this._baseLines || [],
      this.data.lineQuery,
      this._expandedKeys || {},
      this._collapsedKeys || {},
    );
    const lines = view.lines.map((line) => {
      const weightsExpanded = Boolean(this._weightsExpanded[line.key]);
      const hasMoreWeights = line.pieceWeightCount > WEIGHT_PREVIEW_COUNT;
      const pieceWeights = (line.pieceWeights || []).map((weight, index) =>
        Object.assign({}, weight, { shown: weightsExpanded || index < WEIGHT_PREVIEW_COUNT }),
      );
      return Object.assign({}, line, {
        pieceWeights,
        weightsExpanded,
        hasMoreWeights,
        weightsToggleText: weightsExpanded
          ? '收起逐包件重'
          : `展开全部 ${line.pieceWeightCount} 包件重`,
      });
    });
    this.setData({
      visibleLines: lines,
      lineCountText: view.countText,
      hasQuery: view.hasQuery,
      visibleCount: view.visibleCount,
      totalCount: view.totalCount,
    });
  },

  async load() {
    if (!this.data.id) return;
    if (!this.gate) this.gate = createRequestGate();
    const ticket = this.gate.begin();
    const silent = Boolean(this.data.receipt);
    if (silent) this.setData({ refreshing: true, error: '' });
    else this.setData({ loading: true, refreshing: false, error: '' });
    try {
      const receipt = await api.getInbound(this.data.id, { taskKey: 'inbound-detail' });
      if (!this.gate.isCurrent(ticket)) return;
      if (!receipt || !receipt.receiptNo || !Array.isArray(receipt.lines)) {
        throw createAppError('INVALID_RESPONSE', '入库单详情响应格式异常，请重试');
      }
      const detail = docsSubviewsDisplay.presentInboundDetailView(docsView.presentInboundDocDetail(receipt));
      this._baseLines = detail.lines || [];
      this._weightsExpanded = {};
      const expandedKeys = {};
      if (this._baseLines.length === 1) expandedKeys[this._baseLines[0].key] = true;
      const targetNo = Number(this.data.targetLineNo) || 0;
      if (targetNo > 0) {
        const target = this._baseLines.find((line) => line.lineNo === targetNo);
        if (target) expandedKeys[target.key] = true;
      }
      this._expandedKeys = expandedKeys;
      this._collapsedKeys = {};
      try {
        recordRecent('inbound', receipt.id);
      } catch (recentError) {
        // 本机最近查看写入失败不影响只读详情查看。
      }
      this.setData({ receipt: detail, loading: false, refreshing: false, error: '' });
      this.applyLineView();
      if (targetNo > 0) this.scrollToLine(targetNo);
    } catch (error) {
      if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
      const message = errorText(error);
      this.setData({ loading: false, refreshing: false, error: message });
      if (!this.data.receipt) wx.showToast({ title: message, icon: 'none' });
    } finally {
      if (this.gate.isCurrent(ticket) && typeof wx.stopPullDownRefresh === 'function') {
        wx.stopPullDownRefresh();
      }
    }
  },
});

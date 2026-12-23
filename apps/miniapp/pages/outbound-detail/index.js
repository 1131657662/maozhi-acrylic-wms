const api = require('../../utils/api');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { recordRecent } = require('../../utils/recent');
const docsView = require('../../utils/docs-view');
const docsSubviewsDisplay = require('../../utils/docs-subviews-display');
const { loadActiveDefinitions } = require('../../utils/custom-definitions');
const { buildCustomFieldRows, hasAnyCustomFieldValue } = require('../../utils/custom-display');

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
    detailLoading: false,
    detailRefreshing: false,
    detailError: '',
    detail: null,
    detailLines: [],
    detailCountText: '共 0 行',
    detailVisibleCount: 0,
    detailTotalCount: 0,
    detailHasQuery: false,
    detailQuery: '',
    detailSearchOpen: false,
    detailDatesOpen: false,
    detailWorkListWarning: false,
    detailTargetLineNo: 0,
  },

  onLoad(options) {
    this.gate = createRequestGate();
    this._detailBaseLines = [];
    this._expandedKeys = {};
    this._collapsedKeys = {};
    const id = options && options.id ? safeDecode(options.id) : '';
    const lineNo = options && options.line ? Number(options.line) || 0 : 0;
    const keyword = options && options.q ? safeDecode(options.q).trim().slice(0, 80) : '';
    this.setData({
      id,
      detailTargetLineNo: lineNo,
      detailQuery: keyword,
      detailSearchOpen: Boolean(keyword),
    });
    if (!id) {
      this.setData({ detailError: '缺少出库单引用，请返回单据列表重新进入', detailLoading: false });
      return;
    }
    this.loadDetail(false);
  },

  onUnload() {
    if (this.gate) this.gate.invalidate();
  },

  onPullDownRefresh() {
    this.loadDetail(true);
  },

  retryDetail() {
    this.loadDetail(Boolean(this.data.detail));
  },

  toggleDetailDates() {
    this.setData({ detailDatesOpen: !this.data.detailDatesOpen });
  },

  toggleDetailSearch() {
    const next = !this.data.detailSearchOpen;
    if (next) {
      this.setData({ detailSearchOpen: true });
      return;
    }
    this.setData({ detailSearchOpen: false, detailQuery: '' });
    this.applyDetailLineView();
  },

  detailQueryChanged(event) {
    const value = String(eventValue(event) || '');
    this.setData({ detailQuery: value });
    this.applyDetailLineView();
  },

  detailSearchNow() {
    this.applyDetailLineView();
  },

  clearDetailQuery() {
    if (!this.data.detailQuery && !this.data.detailHasQuery) return;
    this.setData({ detailQuery: '' });
    this.applyDetailLineView();
  },

  toggleDetailLine(event) {
    const key = event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset.key
      : '';
    if (!key) return;
    const query = docsView.trimText(this.data.detailQuery);
    if (query) {
      this._collapsedKeys[key] = !this._collapsedKeys[key];
    } else {
      this._expandedKeys[key] = !this._expandedKeys[key];
    }
    this.applyDetailLineView();
  },

  applyDetailLineView() {
    const view = docsView.buildDocLineView(
      this._detailBaseLines || [],
      this.data.detailQuery,
      this._expandedKeys || {},
      this._collapsedKeys || {},
    );
    this.setData({
      detailLines: view.lines,
      detailVisibleCount: view.visibleCount,
      detailTotalCount: view.totalCount,
      detailCountText: view.countText,
      detailHasQuery: view.hasQuery,
    });
  },

  stopRefresh() {
    if (typeof wx.stopPullDownRefresh === 'function') wx.stopPullDownRefresh();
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

  async loadDetail(silent) {
    const id = this.data.id;
    if (!id) {
      this.stopRefresh();
      return;
    }
    if (!this.gate) this.gate = createRequestGate();
    const ticket = this.gate.begin();
    if (silent) this.setData({ detailRefreshing: true, detailError: '' });
    else this.setData({ detailLoading: true, detailRefreshing: false, detailError: '' });
    try {
      const orderPromise = api.getOrder(id, { taskKey: 'docs-detail-order' });
      const workPromise = api.getWorkList(id, undefined, { taskKey: 'docs-detail-work-list' }).then(
        (value) => ({ ok: true, value }),
        (error) => ({ ok: false, error }),
      );
      const [order, work] = await Promise.all([orderPromise, workPromise]);
      if (!this.gate.isCurrent(ticket)) return;
      if (!order || !Array.isArray(order.lines)) {
        throw createAppError('INVALID_RESPONSE', '单据详情读取异常，请重试');
      }
      const rawHeaderFields =
        order.customFields && typeof order.customFields === 'object' && !Array.isArray(order.customFields)
          ? order.customFields
          : {};
      const rawLineFields = new Map();
      order.lines.forEach((line) => {
        if (!line || !line.id) return;
        rawLineFields.set(
          line.id,
          line.customFields && typeof line.customFields === 'object' && !Array.isArray(line.customFields)
            ? line.customFields
            : {},
        );
      });
      this._rawHeaderFields = rawHeaderFields;
      this._rawLineFields = rawLineFields;
      const presented = docsView.presentOutboundDocDetail(order, work.ok ? work.value : null);
      if (!presented) throw createAppError('INVALID_RESPONSE', '单据详情读取异常，请重试');
      const detail = docsSubviewsDisplay.presentOutboundDetailView(presented);
      const baseLines = detail.lines || [];
      const targetNo = Number(this.data.detailTargetLineNo) || 0;
      const expandedKeys = {};
      if (baseLines.length === 1) expandedKeys[baseLines[0].id] = true;
      if (targetNo > 0) {
        const target = baseLines.find((line) => line.lineNo === targetNo);
        if (target) expandedKeys[target.id] = true;
      }
      this._detailBaseLines = baseLines;
      this._expandedKeys = expandedKeys;
      this._collapsedKeys = {};
      try {
        recordRecent('outbound', order.id);
      } catch (recentError) {
        // 本机最近查看写入失败不影响只读详情查看。
      }
      this.setData({
        detail,
        detailLoading: false,
        detailRefreshing: false,
        detailError: '',
        detailWorkListWarning: !work.ok,
      });
      this.applyDetailLineView();
      if (targetNo > 0) this.scrollToLine(targetNo);
      this.loadFieldRows(ticket);
    } catch (error) {
      if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
      const message = errorText(error);
      this.setData({ detailLoading: false, detailRefreshing: false, detailError: message });
      if (!this.data.detail) wx.showToast({ title: message, icon: 'none' });
    } finally {
      if (this.gate.isCurrent(ticket)) this.stopRefresh();
    }
  },

  loadFieldRows(ticket) {
    const rawHeader = this._rawHeaderFields || {};
    const rawLineFields = this._rawLineFields || new Map();
    const needHeader = hasAnyCustomFieldValue(rawHeader);
    let needLine = false;
    rawLineFields.forEach((values) => {
      if (hasAnyCustomFieldValue(values)) needLine = true;
    });
    const types = [];
    if (needHeader) types.push('outbound_header');
    if (needLine) types.push('outbound_line');
    if (!types.length) return;
    loadActiveDefinitions(types).then((defs) => {
      if (!this.gate || !this.gate.isCurrent(ticket)) return;
      const headerRows = buildCustomFieldRows(defs.outbound_header || [], rawHeader);
      const baseLines = needLine
        ? (this._detailBaseLines || []).map((line) =>
            Object.assign({}, line, {
              fieldRows: buildCustomFieldRows(
                defs.outbound_line || [],
                rawLineFields.get(line.id) || {},
              ),
            }),
          )
        : this._detailBaseLines || [];
      const hasLineRows = needLine && baseLines.some((line) => line.fieldRows.length);
      if (!headerRows.length && !hasLineRows) return;
      if (needLine) this._detailBaseLines = baseLines;
      const detail = Object.assign({}, this.data.detail, {
        lines: needLine ? baseLines : this.data.detail.lines,
      });
      if (headerRows.length) detail.headerFieldRows = headerRows;
      this.setData({ detail });
      this.applyDetailLineView();
    });
  },
});

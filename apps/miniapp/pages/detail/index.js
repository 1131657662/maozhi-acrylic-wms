const api = require('../../utils/api');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { presentDetail } = require('../../utils/present');
const { recordRecent } = require('../../utils/recent');
const { loadActiveDefinitions } = require('../../utils/custom-definitions');
const {
  buildCustomFieldRows,
  buildObjectFieldRows,
  hasAnyCustomFieldValue,
} = require('../../utils/custom-display');
const { loadDocumentFieldContext } = require('../../utils/field-context');
const { matchesContextLineLocalSearch } = require('../../utils/local-search');

const LINE_FILTER_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'unregistered', label: '尚未登记' },
  { value: 'registered', label: '已登记' },
  { value: 'pending', label: '有待核对' },
];

const BASE_SORT_OPTIONS = [
  { value: 'original', label: '原单顺序' },
  { value: 'name', label: '品名' },
  { value: 'model', label: '型号' },
  { value: 'contract', label: '合同' },
];

const CODE_SORT_OPTION = { value: 'code', label: '业务编码' };

const LINE_SEARCH_PLACEHOLDER = '搜索品名、型号或合同';
const LINE_SEARCH_CODE_PLACEHOLDER = '搜索品名、型号、编码或合同';
const LINE_TOOL_TRIGGER_DEFAULT = '查找·筛选·排序';
const LINE_TOOL_TRIGGER_ACTIVE = '查看已用条件';

// 详情只读请求失败时只说明“读取未成功、可重试”，不复用写作业的结果未确认提示。
const DETAIL_READ_ERROR_TEXT = {
  TIMEOUT: '详情加载超时，请检查网络后重试',
  NETWORK_ERROR: '网络连接失败，请检查网络后重试',
};

function trimText(value) {
  return String(value || '').trim();
}

function detailErrorText(error) {
  const code = error && error.code;
  if (code && DETAIL_READ_ERROR_TEXT[code]) return DETAIL_READ_ERROR_TEXT[code];
  return errorText(error);
}

function eventChoice(event) {
  const dataset = event && event.currentTarget && event.currentTarget.dataset;
  if (dataset && dataset.value !== undefined) return trimText(dataset.value);
  const detail = eventValue(event);
  return typeof detail === 'string' ? trimText(detail) : '';
}

function compareText(left, right) {
  const a = trimText(left);
  const b = trimText(right);
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  try {
    return a.localeCompare(b, 'zh-Hans-CN', { numeric: true, sensitivity: 'base' });
  } catch (error) {
    return a.localeCompare(b);
  }
}

function sortValue(line, mode) {
  if (mode === 'name') return line.productNameText;
  if (mode === 'model') return line.productModelText;
  if (mode === 'contract') return line.contractNoText;
  if (mode === 'code') return line.businessCodeText;
  return '';
}

function matchesLineQuery(line, query) {
  const terms = trimText(query).toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const haystack = [
    line.productNameText,
    line.productModelText,
    line.contractNoText,
    line.businessCodeText,
    line.goodsCodeText,
  ]
    .join(' ')
    .toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

function matchesLineFilter(line, filter) {
  if (!filter || filter === 'all') return true;
  return line.lineState === filter;
}

function sortLines(lines, mode) {
  const source = (lines || []).slice();
  if (!mode || mode === 'original') {
    return source.sort((a, b) => a.sourceIndex - b.sourceIndex);
  }
  return source.sort((a, b) => {
    const compared = compareText(sortValue(a, mode), sortValue(b, mode));
    if (compared !== 0) return compared;
    return a.sourceIndex - b.sourceIndex;
  });
}

Page({
  data: {
    id: '',
    order: null,
    headerFieldRows: [],
    headerOwnerFieldRows: [],
    lines: [],
    displayLines: [],
    selectedLineId: '',
    selectedLine: null,
    lineQuery: '',
    lineFilter: 'all',
    lineFilterOptions: LINE_FILTER_OPTIONS,
    lineSort: 'original',
    lineSortOptions: BASE_SORT_OPTIONS,
    lineCountText: '共 0 行',
    lineSearchPlaceholder: LINE_SEARCH_PLACEHOLDER,
    hasMultipleLines: false,
    showLineTools: false,
    lineToolsOpen: false,
    lineToolTriggerText: LINE_TOOL_TRIGGER_DEFAULT,
    lineToolActiveCount: 0,
    orderMetricsOpen: false,
    showStickyHead: false,
    loading: false,
    refreshing: false,
    error: '',
  },

  onLoad(options) {
    this.gate = createRequestGate();
    this._stickyVisible = false;
    this._lastScrollTop = 0;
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

  onPageScroll(event) {
    const top = Number(event && event.scrollTop) || 0;
    this._lastScrollTop = top;
    this.updateStickyVisibility(top, this.data.orderMetricsOpen);
  },

  updateStickyVisibility(top, metricsOpen) {
    const threshold = metricsOpen ? 300 : 132;
    const visible = Boolean(this.data.order) && top > threshold;
    if (visible !== this._stickyVisible) {
      this._stickyVisible = visible;
      this.setData({ showStickyHead: visible });
    }
  },

  onUnload() {
    if (this.gate) this.gate.invalidate();
  },

  retry() {
    this.load(Boolean(this.data.order));
  },

  noop() {},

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
      const view = presentDetail(order, workList);
      let selectedLineId = this.data.selectedLineId;
      let selectedLine = (view.lines || []).find((line) => line.id === selectedLineId) || null;
      if (!selectedLine) selectedLineId = '';
      if (view.lines.length === 1) {
        selectedLine = view.lines[0];
        selectedLineId = selectedLine.id;
      }
      const sortOptions = BASE_SORT_OPTIONS.slice();
      if (view.hasBusinessCodeSort) sortOptions.push(CODE_SORT_OPTION);
      let lineSort = this.data.lineSort || 'original';
      if (!sortOptions.some((option) => option.value === lineSort)) lineSort = 'original';
      recordRecent(this.data.id);
      this._loadedOnce = true;
      this.setData({
        order: view,
        headerFieldRows: [],
        headerOwnerFieldRows: [],
        lines: view.lines,
        selectedLine,
        selectedLineId,
        lineSort,
        lineSortOptions: sortOptions,
        lineSearchPlaceholder: view.hasBusinessCodeSort
          ? LINE_SEARCH_CODE_PLACEHOLDER
          : LINE_SEARCH_PLACEHOLDER,
        hasMultipleLines: view.hasMultipleLines,
        showLineTools: view.hasMultipleLines,
        loading: false,
        refreshing: false,
        error: '',
      });
      this.applyLineView({ selectedLineId, lineSort });
      this._fieldContextTicket = null;
      this._lineSearchContext = null;
      this.loadFieldRows(ticket);
      this.loadFieldContext(ticket);
    } catch (error) {
      if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
      const message = detailErrorText(error);
      this.setData({ error: message, loading: false, refreshing: false });
      if (!silent) wx.showToast({ title: message, icon: 'none' });
    } finally {
      if (this.gate.isCurrent(ticket)) wx.stopPullDownRefresh();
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
      if (this._fieldContextTicket === ticket) return;
      const headerRows = buildCustomFieldRows(defs.outbound_header || [], rawHeader);
      const lines = needLine
        ? (this.data.lines || []).map((line) =>
            Object.assign({}, line, {
              fieldRows: buildCustomFieldRows(
                defs.outbound_line || [],
                rawLineFields.get(line.id) || {},
              ),
            }),
          )
        : this.data.lines;
      const hasLineRows = needLine && lines.some((line) => line.fieldRows.length);
      if (!headerRows.length && !hasLineRows) return;
      const selectedLineId = this.data.selectedLineId;
      const selectedLine = selectedLineId
        ? lines.find((line) => line.id === selectedLineId) || this.data.selectedLine
        : this.data.selectedLine;
      const order = Object.assign({}, this.data.order, { headerFieldRows: headerRows });
      this.setData({ order, lines, selectedLine, headerFieldRows: headerRows });
      this.applyLineView({ selectedLineId, lineSort: this.data.lineSort });
    });
  },

  loadFieldContext(ticket) {
    loadDocumentFieldContext('outbound', this.data.id).then((context) => {
      if (!context || !this.gate || !this.gate.isCurrent(ticket)) return;
      const header = context.header;
      const linesById = context.linesById;
      const types = [];
      if (hasAnyCustomFieldValue(header.customFields)) types.push('outbound_header');
      if (hasAnyCustomFieldValue(header.ownerValues)) types.push('owner');
      let needLine = false;
      let needProduct = false;
      let needBatch = false;
      linesById.forEach((line) => {
        if (hasAnyCustomFieldValue(line.customFields)) needLine = true;
        if (hasAnyCustomFieldValue(line.productValues)) needProduct = true;
        if (hasAnyCustomFieldValue(line.batchValues)) needBatch = true;
        const keys = line.searchKeys || {};
        if (Array.isArray(keys.line) && keys.line.length) needLine = true;
        if (Array.isArray(keys.product) && keys.product.length) needProduct = true;
        if (Array.isArray(keys.batch) && keys.batch.length) needBatch = true;
      });
      if (needLine) types.push('outbound_line');
      if (needProduct) types.push('product');
      if (needBatch) types.push('batch');
      if (!types.length) return;
      loadActiveDefinitions(types).then((defs) => {
        if (!this.gate || !this.gate.isCurrent(ticket)) return;
        this._lineSearchContext = { context, definitions: defs || {} };
        const headerRows = buildCustomFieldRows(defs.outbound_header || [], header.customFields);
        const ownerRows = buildCustomFieldRows(defs.owner || [], header.ownerValues);
        const lines = (this.data.lines || []).map((line) => {
          const rawLine = linesById.get(line.id) || {
            customFields: {},
            productValues: {},
            batchValues: {},
            productOrder: [],
          };
          return Object.assign({}, line, {
            fieldRows: buildCustomFieldRows(defs.outbound_line || [], rawLine.customFields),
            productFieldRows: buildObjectFieldRows(
              defs,
              'product',
              rawLine.productValues,
              rawLine.productOrder,
            ),
            batchFieldRows: buildCustomFieldRows(defs.batch || [], rawLine.batchValues),
          });
        });
        const hasLineRows = lines.some(
          (line) =>
            line.fieldRows.length > 0 || line.productFieldRows.length > 0 || line.batchFieldRows.length > 0,
        );
        if (!headerRows.length && !ownerRows.length && !hasLineRows) {
          this._fieldContextTicket = ticket;
          return;
        }
        this._fieldContextTicket = ticket;
        const selectedLineId = this.data.selectedLineId;
        const selectedLine = selectedLineId
          ? lines.find((line) => line.id === selectedLineId) || this.data.selectedLine
          : this.data.selectedLine;
        const order = Object.assign({}, this.data.order, { headerFieldRows: headerRows });
        this.setData({
          order,
          lines,
          selectedLine,
          headerFieldRows: headerRows,
          headerOwnerFieldRows: ownerRows,
        });
        this.applyLineView({ selectedLineId, lineSort: this.data.lineSort });
      });
    });
  },

  matchesLocalLineQuery(lineId, query) {
    if (!this._lineSearchContext) return false;
    return matchesContextLineLocalSearch(
      this._lineSearchContext.context,
      lineId,
      'outbound_line',
      this._lineSearchContext.definitions,
      query,
    );
  },

  applyLineView(overrides) {
    const state = Object.assign({}, this.data, overrides || {});
    const query = trimText(state.lineQuery);
    const filter = state.lineFilter || 'all';
    const sort = state.lineSort || 'original';
    const totalCount = (state.lines || []).length;
    const visible = sortLines(state.lines || [], sort)
      .filter(
        (line) =>
          (matchesLineQuery(line, query) || this.matchesLocalLineQuery(line.id, query)) &&
          matchesLineFilter(line, filter),
      )
      .map((line) => Object.assign({}, line, { expanded: line.id === state.selectedLineId }));
    const activeCount =
      (query ? 1 : 0) + (filter !== 'all' ? 1 : 0) + (sort !== 'original' ? 1 : 0);
    const hasUsedConditions = activeCount > 0;
    this.setData({
      displayLines: visible,
      lineToolActiveCount: activeCount,
      lineCountText: hasUsedConditions
        ? `${visible.length} / ${totalCount} 行`
        : `共 ${totalCount} 行`,
      lineToolTriggerText: hasUsedConditions ? LINE_TOOL_TRIGGER_ACTIVE : LINE_TOOL_TRIGGER_DEFAULT,
    });
  },

  toggleLineTools() {
    if (!this.data.showLineTools) return;
    this.setData({ lineToolsOpen: !this.data.lineToolsOpen });
  },

  lineQueryChanged(event) {
    const value = String(eventValue(event) || '');
    this.setData({ lineQuery: value });
    this.applyLineView({ lineQuery: value });
  },

  applyLineSearch() {
    this.applyLineView();
  },

  clearLineQuery() {
    this.setData({ lineQuery: '' });
    this.applyLineView({ lineQuery: '' });
  },

  changeLineFilter(event) {
    const value = eventChoice(event) || 'all';
    const allowed = LINE_FILTER_OPTIONS.some((option) => option.value === value);
    const next = allowed ? value : 'all';
    this.setData({ lineFilter: next });
    this.applyLineView({ lineFilter: next });
  },

  changeLineSort(event) {
    const value = eventChoice(event) || 'original';
    const allowed = (this.data.lineSortOptions || []).some((option) => option.value === value);
    const next = allowed ? value : 'original';
    this.setData({ lineSort: next });
    this.applyLineView({ lineSort: next });
  },

  resetLineTools() {
    this.setData({ lineQuery: '', lineFilter: 'all', lineSort: 'original' });
    this.applyLineView({ lineQuery: '', lineFilter: 'all', lineSort: 'original' });
  },

  toggleOrderMetrics() {
    const next = !this.data.orderMetricsOpen;
    this.setData({ orderMetricsOpen: next });
    this.updateStickyVisibility(this._lastScrollTop || 0, next);
  },

  selectLine(event) {
    const id = event.currentTarget.dataset.id;
    const line = (this.data.lines || []).find((item) => item.id === id) || null;
    if (!line) return;
    this.setData({ selectedLineId: line.id, selectedLine: line });
    this.applyLineView({ selectedLineId: line.id });
  },

  requireSelectedLine(event) {
    const id =
      event && event.currentTarget && event.currentTarget.dataset
        ? event.currentTarget.dataset.id
        : '';
    let line = id ? (this.data.lines || []).find((item) => item.id === id) || null : null;
    if (!line) {
      line =
        this.data.selectedLine ||
        (this.data.lines || []).find((item) => item.id === this.data.selectedLineId) ||
        null;
    }
    if (!line) wx.showToast({ title: '请先选择原行', icon: 'none' });
    return line;
  },

  goScan(event) {
    const line = this.requireSelectedLine(event);
    if (!line) return;
    wx.navigateTo({
      url: `/pages/scan/index?orderId=${encodeURIComponent(this.data.id)}&lineId=${encodeURIComponent(line.id)}`,
    });
  },

  goManual(event) {
    const line = this.requireSelectedLine(event);
    if (!line) return;
    wx.navigateTo({
      url: `/pages/manual/index?orderId=${encodeURIComponent(this.data.id)}&lineId=${encodeURIComponent(line.id)}`,
    });
  },

  goBucket(event) {
    const line = this.requireSelectedLine(event);
    if (!line) return;
    if (!line.isPieceWeight) {
      wx.showToast({ title: '本行为按包/吨计量，不适用选件重', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: `/pages/bucket/index?orderId=${encodeURIComponent(this.data.id)}&lineId=${encodeURIComponent(line.id)}`,
    });
  },

  goLineRecord(event) {
    const line = this.requireSelectedLine(event);
    if (!line) return;
    wx.navigateTo({
      url: `/pages/line-record/index?orderId=${encodeURIComponent(this.data.id)}&lineId=${encodeURIComponent(line.id)}&from=detail`,
    });
  },

  goReview() {
    if (this.data.order && this.data.order.canViewTrip === false) {
      wx.showToast({ title: '当前没有活动趟，暂无可查看记录', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: `/pages/review/index?orderId=${encodeURIComponent(this.data.id)}`,
    });
  },
});

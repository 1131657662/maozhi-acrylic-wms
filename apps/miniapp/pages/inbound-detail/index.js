const api = require('../../utils/api');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { recordRecent } = require('../../utils/recent');
const docsView = require('../../utils/docs-view');
const docsSubviewsDisplay = require('../../utils/docs-subviews-display');
const { loadActiveDefinitions } = require('../../utils/custom-definitions');
const {
  buildCustomFieldRows,
  buildObjectFieldRows,
  hasAnyCustomFieldValue,
} = require('../../utils/custom-display');
const { loadDocumentFieldContext } = require('../../utils/field-context');
const { matchesContextLineLocalSearch } = require('../../utils/local-search');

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
      { customMatcher: (line, query) => this.matchesLocalLineQuery(line.id, query) },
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

  matchesLocalLineQuery(lineId, query) {
    if (!this._lineSearchContext) return false;
    return matchesContextLineLocalSearch(
      this._lineSearchContext.context,
      lineId,
      'inbound_line',
      this._lineSearchContext.definitions,
      query,
    );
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
      const rawHeaderFields =
        receipt.customFields &&
        typeof receipt.customFields === 'object' &&
        !Array.isArray(receipt.customFields)
          ? receipt.customFields
          : {};
      this._rawHeaderFields = rawHeaderFields;
      this._rawLineFields = receipt.lines.map((line) =>
        line && line.customFields && typeof line.customFields === 'object' && !Array.isArray(line.customFields)
          ? line.customFields
          : {},
      );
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
      this._fieldContextTicket = null;
      this._lineSearchContext = null;
      this.loadFieldRows(ticket);
      this.loadFieldContext(ticket);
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

  loadFieldRows(ticket) {
    const rawHeader = this._rawHeaderFields || {};
    const rawLineFields = Array.isArray(this._rawLineFields) ? this._rawLineFields : [];
    const needHeader = hasAnyCustomFieldValue(rawHeader);
    const needLine = rawLineFields.some((values) => hasAnyCustomFieldValue(values));
    const types = [];
    if (needHeader) types.push('inbound_header');
    if (needLine) types.push('inbound_line');
    if (!types.length) return;
    loadActiveDefinitions(types).then((defs) => {
      if (!this.gate || !this.gate.isCurrent(ticket)) return;
      if (this._fieldContextTicket === ticket) return;
      const headerRows = buildCustomFieldRows(defs.inbound_header || [], rawHeader);
      const baseLines = needLine
        ? (this._baseLines || []).map((line, index) =>
            Object.assign({}, line, {
              fieldRows: buildCustomFieldRows(
                defs.inbound_line || [],
                rawLineFields[index] || {},
              ),
            }),
          )
        : this._baseLines || [];
      const hasLineRows = needLine && baseLines.some((line) => line.fieldRows.length);
      if (!headerRows.length && !hasLineRows) return;
      if (needLine) this._baseLines = baseLines;
      const receipt = Object.assign({}, this.data.receipt, {
        lines: needLine ? baseLines : this.data.receipt.lines,
      });
      if (headerRows.length) receipt.headerFieldRows = headerRows;
      this.setData({ receipt });
      if (needLine) this.applyLineView();
    });
  },

  loadFieldContext(ticket) {
    loadDocumentFieldContext('inbound', this.data.id).then((context) => {
      if (!context || !this.gate || !this.gate.isCurrent(ticket)) return;
      const header = context.header;
      const linesById = context.linesById;
      const types = [];
      if (hasAnyCustomFieldValue(header.customFields)) types.push('inbound_header');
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
      if (needLine) types.push('inbound_line');
      if (needProduct) types.push('product');
      if (needBatch) types.push('batch');
      if (!types.length) return;
      loadActiveDefinitions(types).then((defs) => {
        if (!this.gate || !this.gate.isCurrent(ticket)) return;
        this._lineSearchContext = { context, definitions: defs || {} };
        const headerRows = buildCustomFieldRows(defs.inbound_header || [], header.customFields);
        const ownerRows = buildCustomFieldRows(defs.owner || [], header.ownerValues);
        const baseLines = needLine || needProduct || needBatch
          ? (this._baseLines || []).map((line) => {
              const rawLine = linesById.get(line.id) || {
                customFields: {},
                productValues: {},
                batchValues: {},
                productOrder: [],
              };
              return Object.assign({}, line, {
                fieldRows: buildCustomFieldRows(defs.inbound_line || [], rawLine.customFields),
                productFieldRows: buildObjectFieldRows(
                  defs,
                  'product',
                  rawLine.productValues,
                  rawLine.productOrder,
                ),
                batchFieldRows: buildCustomFieldRows(defs.batch || [], rawLine.batchValues),
              });
            })
          : this._baseLines || [];
        const hasLineRows = baseLines.some(
          (line) =>
            (Array.isArray(line.fieldRows) && line.fieldRows.length > 0) ||
            (Array.isArray(line.productFieldRows) && line.productFieldRows.length > 0) ||
            (Array.isArray(line.batchFieldRows) && line.batchFieldRows.length > 0),
        );
        if (!headerRows.length && !ownerRows.length && !hasLineRows) {
          this._fieldContextTicket = ticket;
          return;
        }
        this._fieldContextTicket = ticket;
        if (needLine || needProduct || needBatch) this._baseLines = baseLines;
        const receipt = Object.assign({}, this.data.receipt, {
          lines: needLine || needProduct || needBatch ? baseLines : this.data.receipt.lines,
          headerFieldRows: headerRows,
          headerOwnerFieldRows: ownerRows,
        });
        this.setData({ receipt });
        if (needLine || needProduct || needBatch) this.applyLineView();
      });
    });
  },
});

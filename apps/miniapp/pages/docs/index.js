const api = require('../../utils/api');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { getToken } = require('../../utils/session');
const { recordRecent } = require('../../utils/recent');
const docsView = require('../../utils/docs-view');
const docsDisplay = require('../../utils/docs-display');
const docsSubviewsDisplay = require('../../utils/docs-subviews-display');

const SEARCH_DEBOUNCE_MS = 260;
const EMPTY_FACETS = { owners: [], warehouses: [], statuses: [] };

function modeTitle(mode) {
  return mode === docsView.DOC_MODES.INBOUND ? '入库单' : '出库单';
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function todayText() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function initialFacetData(mode, facets, filters) {
  const options = docsView.buildFacetOptions(mode, facets);
  const value = filters || docsView.defaultFilters();
  return {
    ownerOptions: options.ownerOptions,
    warehouseOptions: options.warehouseOptions,
    statusOptions: options.statusOptions,
    dateFieldOptions: options.dateFieldOptions,
    ownerPickerLabels: options.ownerOptions.map((option) => option.label),
    warehousePickerLabels: options.warehouseOptions.map((option) => option.label),
    statusPickerLabels: options.statusOptions.map((option) => option.label),
    dateFieldLabels: options.dateFieldOptions.map((option) => option.label),
    draftOwnerIndex: docsView.optionIndex(options.ownerOptions, value.owner),
    draftWarehouseIndex: docsView.optionIndex(options.warehouseOptions, value.warehouse),
    draftStatusIndex: docsView.optionIndex(options.statusOptions, value.status),
    draftDateFieldIndex: docsView.optionIndex(options.dateFieldOptions, value.dateField),
  };
}

const INITIAL_FACET_DATA = initialFacetData(docsView.DOC_MODES.OUTBOUND, EMPTY_FACETS, docsView.defaultFilters());

Page({
  data: Object.assign(
    {
      tabs: docsView.DOC_TABS,
      mode: docsView.DOC_MODES.OUTBOUND,
      modeTitle: '出库单',
      searchPlaceholder: docsView.SEARCH_PLACEHOLDER.outbound,
      searchText: '',
      keyword: '',
      loading: false,
      loadingMore: false,
      error: '',
      items: [],
      cards: [],
      groups: [],
      total: 0,
      page: 1,
      itemCount: 0,
      hasMore: false,
      resultSummary: '',
      facets: EMPTY_FACETS,
      filters: docsView.defaultFilters(),
      chips: [],
      filterCount: 0,
      filterOpen: false,
      draft: docsView.defaultFilters(),
      dateError: '',
      filterScrollIntoView: '',
      today: todayText(),
      // 出库单只读详情（单据页内联，不进入可编辑的发货详情）
      detailOpen: false,
      detailId: '',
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
    INITIAL_FACET_DATA,
  ),

  onLoad() {
    this.gate = createRequestGate();
    this.detailGate = createRequestGate();
    this._shownOnce = false;
    this._searchTimer = null;
    this._listScrollTop = 0;
    this._detailBaseLines = [];
    this._expandedKeys = {};
    this._collapsedKeys = {};
  },

  onShow() {
    if (!getToken()) {
      wx.reLaunch({ url: '/pages/login/index' });
      return;
    }
    if (!this._shownOnce) {
      this._shownOnce = true;
      this.load(true);
    }
  },

  onUnload() {
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this._searchTimer = null;
    if (this.gate) this.gate.invalidate();
    if (this.detailGate) this.detailGate.invalidate();
  },

  onPullDownRefresh() {
    if (this.data.detailOpen) {
      this.loadDetail(true);
      return;
    }
    this.load(true);
  },

  onReachBottom() {
    if (this.data.detailOpen) return;
    if (this.data.hasMore && !this.data.loading && !this.data.loadingMore) this.load(false);
  },

  onPageScroll(event) {
    if (!this.data.detailOpen) {
      this._listScrollTop = Number(event && event.scrollTop) || 0;
    }
  },

  noop() {},

  stopRefresh() {
    if (typeof wx.stopPullDownRefresh === 'function') wx.stopPullDownRefresh();
  },

  scrollTo(top) {
    try {
      if (typeof wx.pageScrollTo === 'function') {
        wx.pageScrollTo({ scrollTop: Math.max(0, Number(top) || 0), duration: 0 });
      }
    } catch (error) {
      // 滚动定位失败不影响只读内容。
    }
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

  // ===== 列表：搜索 / 标签 / 加载 =====

  selectMode(event) {
    const value = event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset.value
      : '';
    const allowed = docsView.DOC_TABS.some((tab) => tab.value === value);
    if (!allowed || value === this.data.mode) return;
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this._searchTimer = null;
    if (this.gate) this.gate.begin();
    const mode = value;
    const filters = docsView.defaultFilters();
    const facets = EMPTY_FACETS;
    this.setData(
      Object.assign(
        {
          mode,
          modeTitle: modeTitle(mode),
          searchPlaceholder: docsView.SEARCH_PLACEHOLDER[mode],
          searchText: '',
          keyword: '',
          loading: false,
          loadingMore: false,
          error: '',
          items: [],
          cards: [],
          groups: [],
          total: 0,
          page: 1,
          itemCount: 0,
          hasMore: false,
          resultSummary: '',
          facets,
          filters,
          chips: [],
          filterCount: 0,
          filterOpen: false,
          draft: filters,
          dateError: '',
          filterScrollIntoView: '',
        },
        initialFacetData(mode, facets, filters),
      ),
    );
    this.load(true);
  },

  searchChanged(event) {
    const value = String(eventValue(event) || '');
    this.setData({ searchText: value });
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this._searchTimer = setTimeout(() => {
      this._searchTimer = null;
      this.commitSearch();
    }, SEARCH_DEBOUNCE_MS);
  },

  commitSearch() {
    const keyword = docsView.trimText(this.data.searchText).slice(0, 80);
    if (keyword === this.data.keyword) return;
    this.setData({ keyword });
    this.load(true);
  },

  searchNow() {
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this._searchTimer = null;
    this.commitSearch();
  },

  clearSearch() {
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this._searchTimer = null;
    if (!this.data.searchText && !this.data.keyword) return;
    this.setData({ searchText: '', keyword: '' });
    this.load(true);
  },

  clearAll() {
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this._searchTimer = null;
    const filters = docsView.defaultFilters();
    this.setData(
      Object.assign(
        {
          searchText: '',
          keyword: '',
          filters,
          chips: [],
          filterCount: 0,
          filterOpen: false,
          draft: filters,
          dateError: '',
          filterScrollIntoView: '',
        },
        initialFacetData(this.data.mode, this.data.facets, filters),
      ),
    );
    this.load(true);
  },

  retry() {
    if (this.data.detailOpen) {
      this.loadDetail(Boolean(this.data.detail));
      return;
    }
    this.load(true);
  },

  loadMore() {
    if (this.data.detailOpen) return;
    if (!this.data.hasMore || this.data.loading || this.data.loadingMore) return;
    this.load(false);
  },

  toggleCardHits(event) {
    const id = event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset.id
      : '';
    if (!id) return;
    const cards = (this.data.cards || []).map((card) =>
      card.id === id ? Object.assign({}, card, { expandedHits: !card.expandedHits }) : card,
    );
    this.setData({
      cards,
      groups: docsView.groupCards(cards, this.data.mode, this.data.keyword),
    });
  },

  async load(reset) {
    if (!this.gate) this.gate = createRequestGate();
    const mode = this.data.mode;
    const page = reset ? 1 : this.data.page || 1;
    if (!reset && (this.data.loading || this.data.loadingMore || !this.data.hasMore)) return;
    const ticket = this.gate.begin();
    const keyword = this.data.keyword;
    const filters = this.data.filters;
    const params = docsView.buildListParams(mode, { keyword, filters }, page, docsView.DOC_PAGE_SIZE);
    if (reset) this.setData({ loading: true, loadingMore: false, error: '' });
    else this.setData({ loadingMore: true, error: '' });
    try {
      const result =
        mode === docsView.DOC_MODES.INBOUND
          ? await api.listDocInbounds(params, { taskKey: 'docs-inbound' })
          : await api.listDocOrders(params, { taskKey: 'docs-outbound' });
      if (!this.gate.isCurrent(ticket)) return;
      if (!result || !Array.isArray(result.items) || typeof result.total !== 'number') {
        throw createAppError('INVALID_RESPONSE', '单据列表响应格式异常，请重试');
      }
      const presenter =
        mode === docsView.DOC_MODES.INBOUND ? docsView.presentInboundDocCard : docsView.presentOutboundDocCard;
      const incoming = result.items.map((item) => presenter(item, keyword));
      const source = reset ? [] : this.data.cards || [];
      const seen = new Set();
      const cards = docsDisplay.applyCardViews(
        source.concat(incoming).filter((card) => {
          if (!card || !card.id || seen.has(card.id)) return false;
          seen.add(card.id);
          return true;
        }),
      );
      const rawSource = reset ? [] : this.data.items || [];
      const seenRaw = new Set();
      const items = rawSource.concat(result.items).filter((item) => {
        if (!item || !item.id || seenRaw.has(item.id)) return false;
        seenRaw.add(item.id);
        return true;
      });
      const facets = result.facets ? docsView.safeFacets(result.facets) : this.data.facets;
      const total = result.total;
      const summary =
        mode === docsView.DOC_MODES.INBOUND
          ? `${total} 张入库单`
          : `${total} 张出库单`;
      this.setData(
        Object.assign(
          {
            cards,
            items,
            groups: docsView.groupCards(cards, mode, keyword),
            facets,
            total,
            page: page + 1,
            itemCount: cards.length,
            hasMore: cards.length < total,
            loading: false,
            loadingMore: false,
            error: '',
            resultSummary: keyword ? `“${keyword}” ${summary}` : summary,
          },
          initialFacetData(mode, facets, filters),
        ),
      );
    } catch (error) {
      if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
      const message = errorText(error);
      this.setData({ error: message, loading: false, loadingMore: false });
      if (!this.data.cards || this.data.cards.length === 0) {
        wx.showToast({ title: message, icon: 'none' });
      }
    } finally {
      if (this.gate.isCurrent(ticket)) this.stopRefresh();
    }
  },

  // ===== 筛选弹层 =====

  openFilter() {
    const filters = Object.assign({}, this.data.filters);
    this.setData(
      Object.assign(
        { filterOpen: true, draft: filters, dateError: '', filterScrollIntoView: '' },
        initialFacetData(this.data.mode, this.data.facets, filters),
      ),
    );
  },

  closeFilter() {
    this.setData({ filterOpen: false, dateError: '', filterScrollIntoView: '' });
  },

  // 320 短视口下日期校验提示位于弹层内滚折叠线下：出现/重复提交非法日期时把提示滚入视野。
  revealDateError(message) {
    const target = message ? 'doc-date-error' : '';
    if (!target) {
      if (this.data.filterScrollIntoView) this.setData({ filterScrollIntoView: '' });
      return;
    }
    const apply = () => {
      if (this.data.filterOpen && this.data.dateError) this.setData({ filterScrollIntoView: target });
    };
    // 先清空再于下一帧设置：首次创建错误节点与重复提交非法日期都会重新触发定位。
    if (this.data.filterScrollIntoView) {
      this.setData({ filterScrollIntoView: '' });
    }
    if (typeof wx !== 'undefined' && wx && typeof wx.nextTick === 'function') wx.nextTick(apply);
    else apply();
  },

  updateDraft(patch, extra) {
    const draft = Object.assign({}, this.data.draft, patch);
    const check = docsView.validateDateRange(draft.dateFrom, draft.dateTo);
    const message = check.ok ? '' : check.message;
    this.setData(Object.assign({ draft, dateError: message }, extra || {}));
    this.revealDateError(message);
  },

  draftOwnerChanged(event) {
    const index = Number(eventValue(event)) || 0;
    const option = (this.data.ownerOptions || [])[index] || { value: '', label: '全部货主' };
    this.updateDraft({ owner: option.value, ownerName: option.value ? option.label : '' }, { draftOwnerIndex: index });
  },

  draftWarehouseChanged(event) {
    const index = Number(eventValue(event)) || 0;
    const option = (this.data.warehouseOptions || [])[index] || { value: '', label: '全部仓库' };
    this.updateDraft(
      { warehouse: option.value, warehouseName: option.value ? option.label : '' },
      { draftWarehouseIndex: index },
    );
  },

  draftStatusChanged(event) {
    const index = Number(eventValue(event)) || 0;
    const option = (this.data.statusOptions || [])[index] || { value: '', label: '全部状态' };
    this.updateDraft({ status: option.value }, { draftStatusIndex: index });
  },

  draftDateFieldChanged(event) {
    const index = Number(eventValue(event)) || 0;
    const option = (this.data.dateFieldOptions || [])[index] || { value: 'business', label: '' };
    this.updateDraft({ dateField: option.value }, { draftDateFieldIndex: index });
  },

  draftDateFromChanged(event) {
    const value = String(eventValue(event) || '').trim();
    this.updateDraft({ dateFrom: value });
  },

  draftDateToChanged(event) {
    const value = String(eventValue(event) || '').trim();
    this.updateDraft({ dateTo: value });
  },

  clearDraftDates() {
    this.updateDraft({ dateFrom: '', dateTo: '' });
  },

  resetDraft() {
    const draft = docsView.defaultFilters();
    this.setData(
      Object.assign(
        { draft, dateError: '', filterScrollIntoView: '' },
        initialFacetData(this.data.mode, this.data.facets, draft),
      ),
    );
  },

  applyFilter() {
    const check = docsView.validateDateRange(this.data.draft.dateFrom, this.data.draft.dateTo);
    if (!check.ok) {
      this.setData({ dateError: check.message });
      this.revealDateError(check.message);
      return;
    }
    const filters = Object.assign({}, this.data.draft, {
      dateFrom: docsView.trimText(this.data.draft.dateFrom),
      dateTo: docsView.trimText(this.data.draft.dateTo),
      dateField: this.data.draft.dateField || 'business',
    });
    const chips = docsView.buildChips(this.data.mode, filters);
    this.setData({
      filters,
      chips,
      filterCount: chips.length,
      filterOpen: false,
      dateError: '',
      filterScrollIntoView: '',
    });
    this.load(true);
  },

  removeChip(event) {
    const key = event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset.key
      : '';
    if (!key) return;
    const filters = Object.assign({}, this.data.filters);
    if (key === 'owner') {
      filters.owner = '';
      filters.ownerName = '';
    } else if (key === 'warehouse') {
      filters.warehouse = '';
      filters.warehouseName = '';
    } else if (key === 'status') {
      filters.status = '';
    } else if (key === 'dates') {
      filters.dateFrom = '';
      filters.dateTo = '';
    } else {
      return;
    }
    const chips = docsView.buildChips(this.data.mode, filters);
    this.setData(
      Object.assign(
        { filters, chips, filterCount: chips.length },
        initialFacetData(this.data.mode, this.data.facets, filters),
      ),
    );
    this.load(true);
  },

  // ===== 打开单据详情 =====

  openCard(event) {
    const dataset = event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset
      : {};
    if (!dataset.id) return;
    const lineNo = Number(dataset.line) || 0;
    if (this.data.mode === docsView.DOC_MODES.INBOUND) {
      this.navigateInbound(dataset.id, lineNo, false);
      return;
    }
    this.openOutboundDetail(dataset.id, lineNo);
  },

  openHit(event) {
    const dataset = event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset
      : {};
    if (!dataset.id) return;
    const lineNo = Number(dataset.line) || 0;
    if (this.data.mode === docsView.DOC_MODES.INBOUND) {
      this.navigateInbound(dataset.id, lineNo, true);
      return;
    }
    this.openOutboundDetail(dataset.id, lineNo);
  },

  openInbound(event) {
    const dataset = event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset
      : {};
    if (!dataset.id) return;
    this.navigateInbound(dataset.id, Number(dataset.line) || 0, false);
  },

  navigateInbound(id, lineNo, searched) {
    const keyword = docsView.trimText(this.data.keyword);
    let url = `/pages/inbound-detail/index?id=${encodeURIComponent(id)}`;
    if (lineNo > 0) url += `&line=${lineNo}`;
    if (keyword && (searched || lineNo > 0)) url += `&q=${encodeURIComponent(keyword)}`;
    wx.navigateTo({ url });
  },

  openOutboundDetail(id, lineNo) {
    if (!id) return;
    if (this.selectedOrderId) return;
    // 命中行直达时带入搜索词定位原行；仅命中单头（无匹配行）时打开全单明细。
    const keyword = Number(lineNo) > 0 ? docsView.trimText(this.data.keyword) : '';
    this.selectedOrderId = id;
    this._detailBaseLines = [];
    this._expandedKeys = {};
    this._collapsedKeys = {};
    this.setData({
      detailOpen: true,
      detailId: id,
      detail: null,
      detailLines: [],
      detailCountText: '共 0 行',
      detailVisibleCount: 0,
      detailTotalCount: 0,
      detailHasQuery: false,
      detailQuery: keyword,
      detailSearchOpen: Boolean(keyword),
      detailDatesOpen: false,
      detailLoading: true,
      detailRefreshing: false,
      detailError: '',
      detailWorkListWarning: false,
      detailTargetLineNo: Number(lineNo) || 0,
    });
    this.scrollTo(0);
    this.loadDetail(false);
  },

  closeOutboundDetail() {
    if (this.detailGate) this.detailGate.begin();
    this.selectedOrderId = '';
    this._detailBaseLines = [];
    this._expandedKeys = {};
    this._collapsedKeys = {};
    this.setData({
      detailOpen: false,
      detailId: '',
      detail: null,
      detailLines: [],
      detailLoading: false,
      detailRefreshing: false,
      detailError: '',
      detailQuery: '',
      detailSearchOpen: false,
      detailDatesOpen: false,
      detailWorkListWarning: false,
      detailTargetLineNo: 0,
      detailVisibleCount: 0,
      detailTotalCount: 0,
      detailCountText: '共 0 行',
      detailHasQuery: false,
    });
    if (this._listScrollTop > 0) this.scrollTo(this._listScrollTop);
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

  async loadDetail(silent) {
    const id = this.data.detailId;
    if (!id) return;
    if (!this.detailGate) this.detailGate = createRequestGate();
    const ticket = this.detailGate.begin();
    if (silent) this.setData({ detailRefreshing: true, detailError: '' });
    else this.setData({ detailLoading: true, detailRefreshing: false, detailError: '' });
    try {
      const orderPromise = api.getOrder(id, { taskKey: 'docs-detail-order' });
      const workPromise = api.getWorkList(id, undefined, { taskKey: 'docs-detail-work-list' }).then(
        (value) => ({ ok: true, value }),
        (error) => ({ ok: false, error }),
      );
      const [order, work] = await Promise.all([orderPromise, workPromise]);
      if (!this.detailGate.isCurrent(ticket)) return;
      if (!order || !Array.isArray(order.lines)) {
        throw createAppError('INVALID_RESPONSE', '单据详情读取异常，请重试');
      }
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
    } catch (error) {
      if (isCancelled(error) || !this.detailGate.isCurrent(ticket)) return;
      const message = errorText(error);
      this.setData({ detailLoading: false, detailRefreshing: false, detailError: message });
      if (!this.data.detail) wx.showToast({ title: message, icon: 'none' });
    } finally {
      if (this.detailGate.isCurrent(ticket)) this.stopRefresh();
    }
  },
});

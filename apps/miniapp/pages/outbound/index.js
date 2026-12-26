const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { getToken } = require('../../utils/session');
const { presentOrderSummary } = require('../../utils/present');
const { mergeOwnerOptions, ownerNames } = require('../../utils/owner-directory');
const { loadActiveDefinitions } = require('../../utils/custom-definitions');
const {
  buildCustomFieldRows,
  hasAnyCustomFieldValue,
  normalizeMatchedFieldRows,
  normalizeSearchNotice,
} = require('../../utils/custom-display');
const {
  buildFilterDisplay,
  buildVehicleGroups,
} = require('../../utils/outbound-hybrid');

const SEARCH_DEBOUNCE_MS = 300;

const TASK_TABS = [
  { value: 'all', label: '全部' },
  { value: 'pending', label: '待开始' },
  { value: 'working', label: '记录中' },
  { value: 'confirmed', label: '已确认' },
];

const STATUS_OPTIONS = [
  { value: '', label: '全部状态' },
  { value: 'open', label: '计划中' },
  { value: 'partially_shipped', label: '部分发货' },
  { value: 'confirmed', label: '已出库' },
  { value: 'frozen', label: '已结束扫码，待确认' },
  { value: 'short_closed', label: '已短关' },
  { value: 'voided', label: '已作废' },
  { value: 'cancelled', label: '已撤销确认' },
  { value: 'audited', label: '历史单据' },
  { value: 'submit', label: '历史已提交' },
];

const EMPTY_FILTERS = {
  vehicle: '',
  customer: '',
  warehouse: '',
  ownerCode: '',
  status: '',
};

function trimText(value) {
  return String(value || '').trim();
}

function parseServerCounts(value) {
  if (!value || typeof value !== 'object') return null;
  const keys = ['all', 'pending', 'working', 'confirmed', 'other'];
  const counts = {};
  for (const key of keys) {
    const number = value[key];
    if (!Number.isInteger(number) || number < 0) return null;
    counts[key] = number;
  }
  if (counts.all !== counts.pending + counts.working + counts.confirmed + counts.other) {
    return null;
  }
  return counts;
}

function buildTaskTabs(counts) {
  return TASK_TABS.map((tab) => ({
    value: tab.value,
    label: tab.label,
    count: (counts && counts[tab.value]) || 0,
  }));
}

Page({
  data: {
    searchText: '',
    keyword: '',
    searchNotice: '',
    activeTask: 'all',
    taskTabs: buildTaskTabs(null),
    counts: { all: 0, pending: 0, working: 0, confirmed: 0, other: 0 },
    countsReady: false,
    filterOpen: false,
    filtersOpen: false,
    vehicle: '',
    customer: '',
    warehouse: '',
    status: '',
    statusIndex: 0,
    statusLabel: '全部状态',
    statusOptions: STATUS_OPTIONS,
    statusLabels: STATUS_OPTIONS.map((option) => option.label),
    appliedFilters: Object.assign({}, EMPTY_FILTERS),
    ownerOptions: [],
    ownerNames: ['全部货主'],
    ownerIndex: 0,
    ownerDisplayName: '全部货主',
    ownerCode: '',
    filterCount: 0,
    filterLabel: '筛选',
    warehouseFilterLabel: '全部仓库',
    filterChips: [],
    filterEntryText: '全部仓库',
    cards: [],
    orders: [],
    vehicleGroups: [],
    total: 0,
    page: 1,
    itemCount: 0,
    loading: false,
    loadingMore: false,
    error: '',
    hasMore: false,
    workListWarning: false,
    ownerHasMore: false,
    ownerLoadingMore: false,
  },

  onLoad() {
    this.gate = createRequestGate();
    this._ownerDirectoryRequested = false;
    this._ownerPage = 1;
    this._ownerLoaded = 0;
    this._ownerHasMore = false;
    this._searchTimer = null;
    this._headerFieldsById = new Map();
    this._ownerFieldsById = new Map();
    this._outboundHeaderDefs = null;
    this._outboundOwnerDefs = null;
  },

  onShow() {
    if (!getToken()) {
      wx.reLaunch({ url: '/pages/login/index' });
      return;
    }
    this.prefetchOwners();
    if (!this._shownOnce) {
      this._shownOnce = true;
      this.load(true);
      return;
    }
    // 从详情返回：单页内刷新保留当前搜索/筛选与滚动位置；已加载多页时保持列表不折叠。
    if ((this.data.page || 1) <= 2 || (this.data.itemCount || 0) === 0) this.load(true);
  },

  applyOwnerOptions(rows) {
    const ownerOptions = mergeOwnerOptions(this.data.ownerOptions, rows);
    const names = ['全部货主'].concat(ownerNames(ownerOptions));
    let ownerIndex = 0;
    let ownerDisplayName = '全部货主';
    if (this.data.ownerCode) {
      const index = ownerOptions.findIndex((option) => option.code === this.data.ownerCode);
      if (index >= 0) {
        ownerIndex = index + 1;
        ownerDisplayName = ownerOptions[index].name;
      }
    }
    // 已应用的货主筛选若暂未解析到名称，待候选到达后按新 ownerOptions 刷新条件带（不重载列表）。
    const applied = this.data.appliedFilters || EMPTY_FILTERS;
    const display = buildFilterDisplay(
      applied,
      ownerOptions,
      this.data.ownerCode === applied.ownerCode ? ownerDisplayName : '',
      STATUS_OPTIONS,
    );
    this.setData({
      ownerOptions,
      ownerNames: names,
      ownerIndex,
      ownerDisplayName,
      filterChips: display.filterChips,
      filterEntryText: display.filterEntryText,
    });
    return ownerOptions;
  },

  async prefetchOwners() {
    if (this._ownerDirectoryRequested) return;
    this._ownerDirectoryRequested = true;
    try {
      const result = await api.listOrders({ page: 1, pageSize: 50 }, { taskKey: 'outbound-owner-directory' });
      if (result && Array.isArray(result.items)) {
        this._ownerPage = 1;
        this._ownerLoaded = result.items.length;
        this._ownerHasMore = result.items.length > 0 && this._ownerLoaded < Number(result.total || 0);
        this.applyOwnerOptions(result.items);
        this.setData({ ownerHasMore: this._ownerHasMore });
      }
    } catch (error) {
      this._ownerDirectoryRequested = false;
    }
  },

  /** 货主候选从已有出库单分页补充，界面只展示货主名称。 */
  async loadMoreOwners() {
    if (this.data.ownerLoadingMore || !this.data.ownerHasMore) return;
    const nextPage = this._ownerPage + 1;
    this.setData({ ownerLoadingMore: true });
    try {
      const result = await api.listOrders(
        { page: nextPage, pageSize: REQUEST.ownerPageSize },
        { taskKey: 'outbound-owner-directory' },
      );
      if (!result || !Array.isArray(result.items)) {
        throw createAppError('INVALID_RESPONSE', '货主候选读取异常，请重试');
      }
      this._ownerPage = nextPage;
      this._ownerLoaded += result.items.length;
      this._ownerHasMore = result.items.length > 0 && this._ownerLoaded < Number(result.total || 0);
      this.applyOwnerOptions(result.items);
      this.setData({ ownerHasMore: this._ownerHasMore, ownerLoadingMore: false });
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ ownerLoadingMore: false });
        return;
      }
      this.setData({ ownerLoadingMore: false });
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
  },

  onUnload() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }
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

  scheduleSearch() {
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this._searchTimer = setTimeout(() => {
      this._searchTimer = null;
      this.load(true);
    }, SEARCH_DEBOUNCE_MS);
  },

  searchChanged(event) {
    const value = String(eventValue(event) || '');
    if (value === this.data.searchText) return;
    this.setData({ searchText: value, keyword: value });
    this.scheduleSearch();
  },

  keywordChanged(event) {
    this.searchChanged(event);
  },

  searchNow() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }
    this.load(true);
  },

  clearSearch() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }
    this.setData({ searchText: '', keyword: '' });
    this.load(true);
  },

  selectTask(event) {
    const value = String(event.currentTarget.dataset.value || 'all');
    if (value === this.data.activeTask) return;
    this.setData({ activeTask: value });
    this.load(true);
  },

  selectStatus(event) {
    const status = String(event.currentTarget.dataset.value || '');
    const statusIndex = Math.max(
      0,
      STATUS_OPTIONS.findIndex((option) => option.value === status),
    );
    this.setData({
      status,
      statusIndex,
      statusLabel: STATUS_OPTIONS[statusIndex].label,
    });
  },

  draftFromApplied() {
    const applied = this.data.appliedFilters || EMPTY_FILTERS;
    let ownerIndex = 0;
    let ownerDisplayName = '全部货主';
    if (applied.ownerCode) {
      const index = (this.data.ownerOptions || []).findIndex(
        (option) => option.code === applied.ownerCode,
      );
      if (index >= 0) {
        ownerIndex = index + 1;
        ownerDisplayName = this.data.ownerOptions[index].name;
      }
    }
    let statusIndex = STATUS_OPTIONS.findIndex((option) => option.value === applied.status);
    if (statusIndex < 0) statusIndex = 0;
    return {
      vehicle: applied.vehicle || '',
      customer: applied.customer || '',
      warehouse: applied.warehouse || '',
      ownerCode: applied.ownerCode || '',
      ownerIndex,
      ownerDisplayName,
      status: applied.status || '',
      statusIndex,
      statusLabel: STATUS_OPTIONS[statusIndex].label,
    };
  },

  openFilters() {
    const draft = this.draftFromApplied();
    this.setData(Object.assign({ filterOpen: true, filtersOpen: true }, draft));
  },

  closeFilters() {
    if (!this.data.filterOpen) return;
    const draft = this.draftFromApplied();
    this.setData(Object.assign({ filterOpen: false, filtersOpen: false }, draft));
  },

  toggleFilters() {
    if (this.data.filterOpen) this.closeFilters();
    else this.openFilters();
  },

  vehicleChanged(event) {
    this.setData({ vehicle: String(eventValue(event) || '') });
  },

  customerChanged(event) {
    this.setData({ customer: String(eventValue(event) || '') });
  },

  warehouseChanged(event) {
    this.setData({ warehouse: String(eventValue(event) || '') });
  },

  ownerChange(event) {
    const index = Number(eventValue(event)) || 0;
    const option = index > 0 ? this.data.ownerOptions[index - 1] : null;
    this.setData({
      ownerIndex: index,
      ownerCode: option ? option.code : '',
      ownerDisplayName: option ? option.name : '全部货主',
    });
  },

  statusChange(event) {
    const index = Number(eventValue(event)) || 0;
    const option = STATUS_OPTIONS[index] || STATUS_OPTIONS[0];
    this.setData({
      statusIndex: STATUS_OPTIONS.indexOf(option),
      status: option.value,
      statusLabel: option.label,
    });
  },

  countFilters(values) {
    return ['vehicle', 'customer', 'warehouse', 'ownerCode', 'status'].filter(
      (key) => trimText(values && values[key]) !== '',
    ).length;
  },

  applyFilters() {
    const applied = {
      vehicle: trimText(this.data.vehicle),
      customer: trimText(this.data.customer),
      warehouse: trimText(this.data.warehouse),
      ownerCode: trimText(this.data.ownerCode),
      status: trimText(this.data.status),
    };
    const filterCount = this.countFilters(applied);
    const display = buildFilterDisplay(
      applied,
      this.data.ownerOptions,
      this.data.ownerDisplayName,
      STATUS_OPTIONS,
    );
    this.setData({
      filterOpen: false,
      filtersOpen: false,
      appliedFilters: applied,
      vehicle: applied.vehicle,
      customer: applied.customer,
      warehouse: applied.warehouse,
      ownerCode: applied.ownerCode,
      status: applied.status,
      filterCount,
      filterLabel: filterCount > 0 ? `筛选 ${filterCount}` : '筛选',
      warehouseFilterLabel: applied.warehouse || '全部仓库',
      filterChips: display.filterChips,
      filterEntryText: display.filterEntryText,
    });
    this.load(true);
  },

  resetFilters() {
    const applied = Object.assign({}, EMPTY_FILTERS);
    this.setData({
      filterOpen: false,
      filtersOpen: false,
      appliedFilters: applied,
      vehicle: '',
      customer: '',
      warehouse: '',
      ownerCode: '',
      ownerIndex: 0,
      ownerDisplayName: '全部货主',
      status: '',
      statusIndex: 0,
      statusLabel: '全部状态',
      filterCount: 0,
      filterLabel: '筛选',
      warehouseFilterLabel: '全部仓库',
      filterChips: [],
      filterEntryText: '全部仓库',
    });
    this.load(true);
  },

  clearAllFilters() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }
    const applied = Object.assign({}, EMPTY_FILTERS);
    this.setData({
      searchText: '',
      keyword: '',
      activeTask: 'all',
      appliedFilters: applied,
      filterOpen: false,
      filtersOpen: false,
      vehicle: '',
      customer: '',
      warehouse: '',
      ownerCode: '',
      ownerIndex: 0,
      ownerDisplayName: '全部货主',
      status: '',
      statusIndex: 0,
      statusLabel: '全部状态',
      filterCount: 0,
      filterLabel: '筛选',
      warehouseFilterLabel: '全部仓库',
      filterChips: [],
      filterEntryText: '全部仓库',
    });
    this.load(true);
  },

  buildQuery(page) {
    const applied = this.data.appliedFilters || EMPTY_FILTERS;
    return {
      page,
      pageSize: REQUEST.outboundPageSize,
      search: trimText(this.data.searchText),
      taskState: this.data.activeTask || 'all',
      withFacets: '1',
      status: applied.status || '',
      vehicle: applied.vehicle || '',
      customer: applied.customer || '',
      owner: applied.ownerCode || '',
      warehouse: applied.warehouse || '',
    };
  },

  async load(reset) {
    if (!this.gate) this.gate = createRequestGate();
    const page = reset ? 1 : this.data.page || 1;
    if (!reset && (this.data.loading || this.data.loadingMore || !this.data.hasMore)) return;
    const ticket = this.gate.begin();
    if (reset) this.setData({ loading: true, loadingMore: false, error: '', searchNotice: '' });
    else this.setData({ loadingMore: true, error: '' });
    try {
      const result = await api.listOrders(this.buildQuery(page), { taskKey: 'outbound-list' });
      if (!this.gate.isCurrent(ticket)) return;
      if (!result || !Array.isArray(result.items) || typeof result.total !== 'number') {
        throw createAppError('INVALID_RESPONSE', '发货计划响应异常，请重试');
      }
      const rawHeaderEntries = result.items.map((order) => [
        order.id,
        order.customFields &&
        typeof order.customFields === 'object' &&
        !Array.isArray(order.customFields)
          ? order.customFields
          : {},
      ]);
      if (reset || !this._headerFieldsById) this._headerFieldsById = new Map();
      rawHeaderEntries.forEach(([orderId, fields]) => {
        if (orderId) this._headerFieldsById.set(orderId, fields);
      });
      const rawOwnerEntries = result.items.map((order) => {
        const byObject =
          order.customFieldsByObject &&
          typeof order.customFieldsByObject === 'object' &&
          !Array.isArray(order.customFieldsByObject)
            ? order.customFieldsByObject
            : {};
        const owner = byObject.owner;
        return [
          order.id,
          owner && typeof owner === 'object' && !Array.isArray(owner) ? owner : {},
        ];
      });
      if (reset || !this._ownerFieldsById) this._ownerFieldsById = new Map();
      rawOwnerEntries.forEach(([orderId, fields]) => {
        if (orderId) this._ownerFieldsById.set(orderId, fields);
      });
      const workListEntries = await Promise.all(
        result.items.map(async (order) => {
          try {
            const workList = await api.getWorkList(order.id);
            return { id: order.id, workList };
          } catch (error) {
            return { id: order.id, workList: null };
          }
        }),
      );
      if (!this.gate.isCurrent(ticket)) return;
      const workListMap = new Map(workListEntries.map((entry) => [entry.id, entry.workList]));
      const headerDefs = Array.isArray(this._outboundHeaderDefs) ? this._outboundHeaderDefs : null;
      const ownerDefs = Array.isArray(this._outboundOwnerDefs) ? this._outboundOwnerDefs : null;
      const incoming = result.items.map((order) => {
        const summary = presentOrderSummary(order, workListMap.get(order.id) || null);
        const matchedHeaderRows = normalizeMatchedFieldRows(order.matchedHeaderFields);
        if (matchedHeaderRows.length) summary.matchedHeaderRows = matchedHeaderRows;
        if (headerDefs) {
          const rows = buildCustomFieldRows(headerDefs, this._headerFieldsById.get(order.id) || {});
          if (rows.length) summary.customFieldRows = rows;
        }
        if (ownerDefs) {
          const rows = buildCustomFieldRows(ownerDefs, this._ownerFieldsById.get(order.id) || {});
          if (rows.length) summary.ownerCustomFieldRows = rows;
        }
        return summary;
      });
      const expandedIds = new Set(
        (this.data.cards || []).filter((card) => card.expanded).map((card) => card.id),
      );
      const source = reset ? [] : this.data.orders || [];
      const seen = new Set();
      const merged = source.concat(incoming).filter((order) => {
        if (!order || seen.has(order.id)) return false;
        seen.add(order.id);
        return true;
      });
      const cards = merged.map((order) =>
        Object.assign({}, order, { expanded: expandedIds.has(order.id) }),
      );
      const vehicleGroups = buildVehicleGroups(cards);
      this.applyOwnerOptions(result.items);
      const incomingWarning = result.items.some((order) => {
        const workList = workListMap.get(order.id);
        return !workList || !workList.summary;
      });
      const parsedCounts = parseServerCounts(result.counts);
      const counts = parsedCounts ||
        (reset
          ? { all: Number(result.total) || 0, pending: 0, working: 0, confirmed: 0, other: 0 }
          : this.data.counts);
      const countsReady = parsedCounts ? true : reset ? false : this.data.countsReady;
      const searchNotice = normalizeSearchNotice(result.searchNotice);
      this.setData({
        orders: merged,
        cards,
        vehicleGroups,
        total: result.total,
        page: page + 1,
        itemCount: merged.length,
        hasMore: merged.length < result.total,
        counts,
        countsReady,
        taskTabs: buildTaskTabs(counts),
        searchNotice,
        workListWarning: reset ? incomingWarning : Boolean(this.data.workListWarning || incomingWarning),
        loading: false,
        loadingMore: false,
        error: '',
      });
      const fieldTypes = [];
      if (rawHeaderEntries.some(([, fields]) => hasAnyCustomFieldValue(fields))) {
        fieldTypes.push('outbound_header');
      }
      if (rawOwnerEntries.some(([, fields]) => hasAnyCustomFieldValue(fields))) {
        fieldTypes.push('owner');
      }
      if (fieldTypes.length) {
        loadActiveDefinitions(fieldTypes).then((defs) => {
          if (!this.gate || !this.gate.isCurrent(ticket)) return;
          if (defs.outbound_header) this._outboundHeaderDefs = defs.outbound_header;
          if (defs.owner) this._outboundOwnerDefs = defs.owner;
          this.applyHeaderFieldRows();
        });
      }
    } catch (error) {
      if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
      const message = errorText(error);
      this.setData({ error: message, loading: false, loadingMore: false });
      if (reset && (this.data.itemCount || 0) === 0) {
        wx.showToast({ title: message, icon: 'none' });
      }
    } finally {
      if (this.gate.isCurrent(ticket)) wx.stopPullDownRefresh();
    }
  },

  toggleQuantities(event) {
    const id = event.currentTarget.dataset.id;
    if (!id) return;
    const cards = (this.data.cards || []).map((card) =>
      card.id === id ? Object.assign({}, card, { expanded: !card.expanded }) : card,
    );
    // 同步重建显示投影，保证 WXML 中分组内订单的 expanded 与 cards 一致。
    this.setData({ cards, vehicleGroups: buildVehicleGroups(cards) });
  },

  applyHeaderFieldRows() {
    const defs = Array.isArray(this._outboundHeaderDefs) ? this._outboundHeaderDefs : [];
    const fieldsById = this._headerFieldsById || new Map();
    const ownerDefs = Array.isArray(this._outboundOwnerDefs) ? this._outboundOwnerDefs : [];
    const ownerFieldsById = this._ownerFieldsById || new Map();
    const expandedById = new Map(
      (this.data.cards || []).map((card) => [card.id, Boolean(card.expanded)]),
    );
    const orders = (this.data.orders || []).map((order) => {
      const rows = buildCustomFieldRows(defs, fieldsById.get(order.id) || {});
      const ownerRows = buildCustomFieldRows(ownerDefs, ownerFieldsById.get(order.id) || {});
      if (!rows.length && !ownerRows.length) return order;
      const next = Object.assign({}, order);
      if (rows.length) next.customFieldRows = rows;
      if (ownerRows.length) next.ownerCustomFieldRows = ownerRows;
      return next;
    });
    const cards = orders.map((order) =>
      Object.assign({}, order, { expanded: Boolean(expandedById.get(order.id)) }),
    );
    if (
      !cards.some(
        (card) =>
          (Array.isArray(card.customFieldRows) && card.customFieldRows.length > 0) ||
          (Array.isArray(card.ownerCustomFieldRows) && card.ownerCustomFieldRows.length > 0),
      )
    ) {
      return;
    }
    this.setData({ orders, cards, vehicleGroups: buildVehicleGroups(cards) });
  },

  openOrder(event) {
    const id = event.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/detail/index?id=${encodeURIComponent(id)}` });
  },
});

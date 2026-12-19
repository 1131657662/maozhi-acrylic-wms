const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { getToken } = require('../../utils/session');
const { presentOrderSummary, groupOutboundCards } = require('../../utils/present');
const { mergeOwnerOptions, ownerNames } = require('../../utils/owner-directory');

const STATUS_OPTIONS = [
  { value: '', label: '全部状态' },
  { value: 'open', label: '计划中' },
  { value: 'partially_shipped', label: '部分发货' },
  { value: 'confirmed', label: '已出库' },
  { value: 'short_closed', label: '已短关' },
  { value: 'voided', label: '已作废' },
];

Page({
  data: {
    keyword: '',
    status: '',
    statusOptions: STATUS_OPTIONS,
    filtersOpen: false,
    vehicle: '',
    customer: '',
    warehouse: '',
    ownerOptions: [],
    ownerNames: ['全部货主'],
    ownerIndex: 0,
    ownerDisplayName: '全部货主',
    ownerCode: '',
    filterLabel: '更多筛选',
    cards: [],
    orders: [],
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
  },

  onShow() {
    if (!getToken()) {
      wx.reLaunch({ url: '/pages/login/index' });
      return;
    }
    this.prefetchOwners();
    this.load(true);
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
    this.setData({ ownerOptions, ownerNames: names, ownerIndex, ownerDisplayName });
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

  /** 发货筛选的货主候选沿用出库单分页补充；条码查码页已改用 /miniapp/catalog-owners 已发布目录候选。 */
  async loadMoreOwners() {
    if (this.data.ownerLoadingMore || !this.data.ownerHasMore) return;
    const nextPage = this._ownerPage + 1;
    this.setData({ ownerLoadingMore: true });
    try {
      const result = await api.listOrders(
        { page: nextPage, pageSize: 50 },
        { taskKey: 'outbound-owner-directory' },
      );
      if (!result || !Array.isArray(result.items)) {
        throw createAppError('INVALID_RESPONSE', '货主候选响应格式异常，请重试');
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

  toggleFilters() {
    this.setData({ filtersOpen: !this.data.filtersOpen });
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

  selectStatus(event) {
    const status = String(event.currentTarget.dataset.value || '');
    if (status === this.data.status) return;
    this.setData({ status });
    this.load(true);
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
      filterLabel: this.filterLabelWith({
        ownerCode: option ? option.code : '',
        vehicle: this.data.vehicle,
        customer: this.data.customer,
        warehouse: this.data.warehouse,
      }),
    });
    this.load(true);
  },

  filterLabelWith(values) {
    const count = [values.ownerCode, values.vehicle, values.customer, values.warehouse].filter(
      (value) => String(value || '').trim() !== '',
    ).length;
    return count > 0 ? `更多筛选（${count}）` : '更多筛选';
  },

  applyFilters() {
    this.setData({
      filtersOpen: false,
      filterLabel: this.filterLabelWith({
        ownerCode: this.data.ownerCode,
        vehicle: this.data.vehicle,
        customer: this.data.customer,
        warehouse: this.data.warehouse,
      }),
    });
    this.load(true);
  },

  resetFilters() {
    this.setData({
      vehicle: '',
      customer: '',
      warehouse: '',
      ownerIndex: 0,
      ownerCode: '',
      ownerDisplayName: '全部货主',
      filterLabel: '更多筛选',
    });
    this.load(true);
  },

  buildQuery(page) {
    return {
      page,
      pageSize: REQUEST.outboundPageSize,
      keyword: String(this.data.keyword || '').trim(),
      status: this.data.status,
      vehicle: String(this.data.vehicle || '').trim(),
      customer: String(this.data.customer || '').trim(),
      owner: this.data.ownerCode,
      warehouse: String(this.data.warehouse || '').trim(),
    };
  },

  async load(reset) {
    if (!this.gate) this.gate = createRequestGate();
    const page = reset ? 1 : this.data.page || 1;
    if (!reset && (this.data.loading || this.data.loadingMore || !this.data.hasMore)) return;
    const ticket = this.gate.begin();
    if (reset) this.setData({ loading: true, loadingMore: false, error: '' });
    else this.setData({ loadingMore: true, error: '' });
    try {
      const result = await api.listOrders(this.buildQuery(page), { taskKey: 'outbound-list' });
      if (!this.gate.isCurrent(ticket)) return;
      if (!result || !Array.isArray(result.items) || typeof result.total !== 'number') {
        throw createAppError('INVALID_RESPONSE', '列表响应格式异常，请重试');
      }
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
      const incoming = result.items.map((order) =>
        presentOrderSummary(order, workListMap.get(order.id) || null),
      );
      const source = reset ? [] : this.data.orders || [];
      const seen = new Set();
      const merged = source.concat(incoming).filter((order) => {
        if (!order || seen.has(order.id)) return false;
        seen.add(order.id);
        return true;
      });
      this.applyOwnerOptions(result.items);
      const workListWarning = result.items.some((order) => {
        const workList = workListMap.get(order.id);
        return !workList || !workList.summary;
      });
      this.setData({
        orders: merged,
        cards: groupOutboundCards(merged),
        total: result.total,
        page: page + 1,
        itemCount: merged.length,
        hasMore: merged.length < result.total,
        workListWarning: Boolean(this.data.workListWarning && !reset) || workListWarning,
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

  openOrder(event) {
    const id = event.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/detail/index?id=${encodeURIComponent(id)}` });
  },
});

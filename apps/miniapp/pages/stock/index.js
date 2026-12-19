const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { getToken } = require('../../utils/session');
const { presentStockLayers } = require('../../utils/present');
const { mergeOwnerOptions, ownerNames } = require('../../utils/owner-directory');

Page({
  data: {
    filtersOpen: false,
    warehouse: '',
    product: '',
    keyword: '',
    ownerOptions: [],
    ownerNames: ['全部货主'],
    ownerIndex: 0,
    ownerDisplayName: '全部货主',
    ownerCode: '',
    filterLabel: '更多筛选',
    aggregateItems: [],
    bucketItems: [],
    aggregateTotal: 0,
    bucketTotal: 0,
    aggregateCount: 0,
    bucketCount: 0,
    page: 1,
    loading: false,
    loadingMore: false,
    error: '',
    hasMore: false,
    aggregateSummaryPackagesText: '0 包',
    aggregateSummaryWeightText: '0.0000 吨',
    aggregateSummaryProductCountText: '0 个商品',
    bucketSummaryPiecesText: '0 件',
    bucketSummaryWeightText: '0.0000 吨',
    bucketSummaryProductCountText: '0 个商品',
    asOfText: '—',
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
      const result = await api.listStockBuckets(
        { page: 1, pageSize: 200 },
        { taskKey: 'stock-owner-directory' },
      );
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

  /** 库存筛选的货主候选沿用既有库存读取分页补充；不把双层库存列表当作货主名录。 */
  async loadMoreOwners() {
    if (this.data.ownerLoadingMore || !this.data.ownerHasMore) return;
    const nextPage = this._ownerPage + 1;
    this.setData({ ownerLoadingMore: true });
    try {
      const result = await api.listStockBuckets(
        { page: nextPage, pageSize: 200 },
        { taskKey: 'stock-owner-directory' },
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

  warehouseChanged(event) {
    this.setData({ warehouse: String(eventValue(event) || '') });
  },

  productChanged(event) {
    this.setData({ product: String(eventValue(event) || '') });
  },

  keywordChanged(event) {
    this.setData({ keyword: String(eventValue(event) || '') });
  },

  filterLabelWith(values) {
    const count = [values.ownerCode, values.warehouse, values.product, values.keyword].filter(
      (value) => String(value || '').trim() !== '',
    ).length;
    return count > 0 ? `更多筛选（${count}）` : '更多筛选';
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
        warehouse: this.data.warehouse,
        product: this.data.product,
        keyword: this.data.keyword,
      }),
    });
    this.load(true);
  },

  applyFilters() {
    this.setData({
      filtersOpen: false,
      filterLabel: this.filterLabelWith({
        ownerCode: this.data.ownerCode,
        warehouse: this.data.warehouse,
        product: this.data.product,
        keyword: this.data.keyword,
      }),
    });
    this.load(true);
  },

  resetFilters() {
    this.setData({
      warehouse: '',
      product: '',
      keyword: '',
      ownerIndex: 0,
      ownerCode: '',
      ownerDisplayName: '全部货主',
      filterLabel: '更多筛选',
    });
    this.load(true);
  },

  goCatalog() {
    wx.navigateTo({ url: '/pages/catalog/index' });
  },

  buildQuery(page) {
    return {
      page,
      pageSize: REQUEST.stockPageSize,
      owner: this.data.ownerCode,
      warehouse: String(this.data.warehouse || '').trim(),
      product: String(this.data.product || '').trim(),
      keyword: String(this.data.keyword || '').trim(),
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
      const result = await api.listMiniappStock(this.buildQuery(page), { taskKey: 'stock-list' });
      if (!this.gate.isCurrent(ticket)) return;
      if (
        !result ||
        !result.aggregate ||
        !result.buckets ||
        !Array.isArray(result.aggregate.items) ||
        !Array.isArray(result.buckets.items) ||
        typeof result.aggregate.total !== 'number' ||
        typeof result.buckets.total !== 'number'
      ) {
        throw createAppError('INVALID_RESPONSE', '双层库存响应格式异常，请重试');
      }
      const view = presentStockLayers(result);
      const mergeLayer = (source, incoming) => {
        const seen = new Set();
        return source.concat(incoming).filter((item) => {
          if (!item || seen.has(item.key)) return false;
          seen.add(item.key);
          return true;
        });
      };
      const prevAggregate = reset ? [] : this.data.aggregateItems || [];
      const prevBuckets = reset ? [] : this.data.bucketItems || [];
      const aggregateItems = mergeLayer(prevAggregate, view.aggregate.items);
      const bucketItems = mergeLayer(prevBuckets, view.buckets.items);
      const added = aggregateItems.length - prevAggregate.length + (bucketItems.length - prevBuckets.length);
      const hasMore =
        added > 0 &&
        (aggregateItems.length < view.aggregate.total || bucketItems.length < view.buckets.total);
      this.applyOwnerOptions(result.aggregate.items.concat(result.buckets.items));
      this.setData({
        aggregateItems,
        bucketItems,
        aggregateTotal: view.aggregate.total,
        bucketTotal: view.buckets.total,
        aggregateCount: aggregateItems.length,
        bucketCount: bucketItems.length,
        page: page + 1,
        hasMore,
        aggregateSummaryPackagesText: view.aggregate.summaryPackagesText,
        aggregateSummaryWeightText: view.aggregate.summaryWeightText,
        aggregateSummaryProductCountText: view.aggregate.summaryProductCountText,
        bucketSummaryPiecesText: view.buckets.summaryPiecesText,
        bucketSummaryWeightText: view.buckets.summaryWeightText,
        bucketSummaryProductCountText: view.buckets.summaryProductCountText,
        asOfText: view.asOfText,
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

const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { getToken } = require('../../utils/session');
const { validateBarcodeInput } = require('../../utils/barcode-entry');
const { presentCatalogResult } = require('../../utils/present');
const { mergeOwnerOptions, ownerNames } = require('../../utils/owner-directory');

Page({
  data: {
    owners: [],
    ownerNames: ['请选择货主'],
    ownerIndex: 0,
    ownerDisplayName: '请选择货主',
    ownersLoading: false,
    ownersLoadingMore: false,
    ownersHasMore: false,
    ownersError: '',
    barcode: '',
    barcodeMaxLength: REQUEST.barcodeMaxLength,
    loading: false,
    error: '',
    result: null,
  },

  onLoad() {
    this.gate = createRequestGate();
    if (!getToken()) {
      wx.reLaunch({ url: '/pages/login/index' });
      return;
    }
    this.loadOwners();
  },

  onUnload() {
    if (this.gate) this.gate.invalidate();
  },

  retryOwners() {
    this.loadOwners();
  },

  async loadOwners() {
    if (this.data.ownersLoading) return;
    this.setData({ ownersLoading: true, ownersError: '' });
    try {
      const errors = [];
      let loadedStock = 0;
      let loadedOrders = 0;
      const [stock, orders] = await Promise.all([
        api
          .listStockBuckets({ page: 1, pageSize: 200 }, { taskKey: 'catalog-owner-stock' })
          .catch((error) => {
            errors.push(error);
            return null;
          }),
        api
          .listOrders({ page: 1, pageSize: 50 }, { taskKey: 'catalog-owner-orders' })
          .catch((error) => {
            errors.push(error);
            return null;
          }),
      ]);
      this._ownerStockPage = 1;
      this._ownerOrderPage = 1;
      loadedStock = stock && Array.isArray(stock.items) ? stock.items.length : 0;
      loadedOrders = orders && Array.isArray(orders.items) ? orders.items.length : 0;
      this._ownerStockLoaded = loadedStock;
      this._ownerOrderLoaded = loadedOrders;
      this._ownerStockHasMore = Boolean(
        loadedStock > 0 && loadedStock < Number((stock && stock.total) || 0),
      );
      this._ownerOrderHasMore = Boolean(
        loadedOrders > 0 && loadedOrders < Number((orders && orders.total) || 0),
      );
      const rows = [];
      if (stock && Array.isArray(stock.items)) rows.push(...stock.items);
      if (orders && Array.isArray(orders.items)) rows.push(...orders.items);
      const owners = mergeOwnerOptions([], rows);
      if (!owners.length) {
        this.setData({
          owners: [],
          ownerNames: ['请选择货主'],
          ownerIndex: 0,
          ownerDisplayName: '请选择货主',
          ownersLoading: false,
          ownersLoadingMore: false,
          ownersHasMore: false,
          ownersError: errors.length
            ? errorText(errors[0])
            : '暂未获取到可选货主，请确认服务已启动或稍后重试',
        });
        return;
      }
      const previousCode =
        this.data.ownerIndex > 0 && this.data.owners[this.data.ownerIndex - 1]
          ? this.data.owners[this.data.ownerIndex - 1].code
          : '';
      const foundIndex = owners.findIndex((owner) => owner.code === previousCode);
      const ownerIndex = foundIndex >= 0 ? foundIndex + 1 : 0;
      this.setData({
        owners,
        ownerNames: ['请选择货主'].concat(ownerNames(owners)),
        ownerIndex,
        ownerDisplayName: ownerIndex > 0 ? owners[ownerIndex - 1].name : '请选择货主',
        ownersLoading: false,
        ownersLoadingMore: false,
        ownersHasMore: this._ownerStockHasMore || this._ownerOrderHasMore,
        ownersError: '',
      });
    } catch (error) {
      if (isCancelled(error)) return;
      this.setData({
        ownersLoading: false,
        ownersError: errorText(error),
      });
    }
  },

  /**
   * F-10 最小修正：后端暂无小程序货主名录接口，候选来自现有库存桶/出库单分页读取。
   * 允许显式继续加载下一页并合并真实货主；不一次性拉全量，也不伪造货主。
   */
  async loadMoreOwners() {
    if (this.data.ownersLoading || this.data.ownersLoadingMore) return;
    if (!this._ownerStockHasMore && !this._ownerOrderHasMore) return;
    const previousCode =
      this.data.ownerIndex > 0 && this.data.owners[this.data.ownerIndex - 1]
        ? this.data.owners[this.data.ownerIndex - 1].code
        : '';
    this.setData({ ownersLoadingMore: true, ownersError: '' });
    try {
      const errors = [];
      const nextStockPage = this._ownerStockHasMore ? this._ownerStockPage + 1 : null;
      const nextOrderPage = this._ownerOrderHasMore ? this._ownerOrderPage + 1 : null;
      const [stock, orders] = await Promise.all([
        nextStockPage
          ? api
              .listStockBuckets(
                { page: nextStockPage, pageSize: 200 },
                { taskKey: 'catalog-owner-stock-more' },
              )
              .catch((error) => {
                errors.push(error);
                return null;
              })
          : Promise.resolve(null),
        nextOrderPage
          ? api
              .listOrders(
                { page: nextOrderPage, pageSize: 50 },
                { taskKey: 'catalog-owner-orders-more' },
              )
              .catch((error) => {
                errors.push(error);
                return null;
              })
          : Promise.resolve(null),
      ]);
      const rows = [];
      if (stock && Array.isArray(stock.items)) {
        rows.push(...stock.items);
        this._ownerStockPage = nextStockPage;
        this._ownerStockLoaded += stock.items.length;
        this._ownerStockHasMore = Boolean(
          stock.items.length > 0 && this._ownerStockLoaded < Number(stock.total || 0),
        );
      }
      if (orders && Array.isArray(orders.items)) {
        rows.push(...orders.items);
        this._ownerOrderPage = nextOrderPage;
        this._ownerOrderLoaded += orders.items.length;
        this._ownerOrderHasMore = Boolean(
          orders.items.length > 0 && this._ownerOrderLoaded < Number(orders.total || 0),
        );
      }
      const owners = mergeOwnerOptions(this.data.owners, rows);
      const foundIndex = owners.findIndex((owner) => owner.code === previousCode);
      const ownerIndex = foundIndex >= 0 ? foundIndex + 1 : 0;
      this.setData({
        owners,
        ownerNames: ['请选择货主'].concat(ownerNames(owners)),
        ownerIndex,
        ownerDisplayName: ownerIndex > 0 ? owners[ownerIndex - 1].name : '请选择货主',
        ownersLoadingMore: false,
        ownersHasMore: this._ownerStockHasMore || this._ownerOrderHasMore,
        ownersError: errors.length ? errorText(errors[0]) : '',
      });
    } catch (error) {
      if (isCancelled(error)) return;
      this.setData({ ownersLoadingMore: false, ownersError: errorText(error) });
    }
  },

  ownerChange(event) {
    const index = Number(eventValue(event)) || 0;
    const owner = index > 0 ? this.data.owners[index - 1] : null;
    this.setData({
      ownerIndex: index,
      ownerDisplayName: owner ? owner.name : '请选择货主',
      result: null,
      error: '',
    });
  },

  barcodeChanged(event) {
    this.setData({
      barcode: String(eventValue(event) || ''),
      result: null,
      error: '',
    });
  },

  retry() {
    this.lookup();
  },

  async lookup() {
    if (this.data.loading) return;
    const owner = this.data.ownerIndex > 0 ? this.data.owners[this.data.ownerIndex - 1] : null;
    if (!owner) {
      this.setData({ error: '请先选择货主，再查询当前目录资料' });
      return;
    }
    const barcode = this.data.barcode;
    const validation = validateBarcodeInput(barcode);
    if (validation) {
      this.setData({ error: validation });
      return;
    }
    const ticket = this.gate.begin();
    this.setData({ loading: true, error: '', result: null });
    try {
      const result = await api.catalogLookup(owner.code, barcode, { taskKey: 'catalog-lookup' });
      if (!this.gate.isCurrent(ticket)) return;
      if (!result || typeof result.found !== 'boolean') {
        throw createAppError('INVALID_RESPONSE', '条码资料响应格式异常，请重试');
      }
      this.setData({
        loading: false,
        error: '',
        result: presentCatalogResult(result, owner.name),
      });
    } catch (error) {
      if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
      const message = errorText(error);
      this.setData({ loading: false, error: message });
      wx.showToast({ title: message, icon: 'none' });
    }
  },
});

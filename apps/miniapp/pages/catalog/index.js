const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { getToken } = require('../../utils/session');
const { validateBarcodeInput } = require('../../utils/barcode-entry');
const { presentCatalogResult } = require('../../utils/present');
const { mergeCatalogOwnerOptions, ownerNames } = require('../../utils/owner-directory');

Page({
  data: {
    owners: [],
    ownerNames: ['请选择货主'],
    ownerIndex: 0,
    ownerDisplayName: '请选择货主',
    ownerKeyword: '',
    ownersTotal: 0,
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
    this._ownerPage = 1;
    this._ownerTotal = 0;
    this._selectedOwnerCode = '';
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

  ownerKeywordChanged(event) {
    this.setData({ ownerKeyword: String(eventValue(event) || '') });
  },

  searchOwners() {
    if (this.data.ownersLoading) return;
    this._selectedOwnerCode = '';
    this.loadOwners();
  },

  resetOwnerSearch() {
    if (this.data.ownersLoading) return;
    this._selectedOwnerCode = '';
    this.setData({ ownerKeyword: '' });
    this.loadOwners();
  },

  /** 已发布目录货主候选：只读 /miniapp/catalog-owners（关键词 + 服务端分页），不扫描库存/出库记录。 */
  async loadOwners() {
    if (this.data.ownersLoading) return;
    this.setData({ ownersLoading: true, ownersLoadingMore: false, ownersError: '' });
    try {
      const keyword = String(this.data.ownerKeyword || '').trim();
      const result = await api.listCatalogOwners(
        { keyword, page: 1, pageSize: REQUEST.ownerPageSize },
        { taskKey: 'catalog-owners' },
      );
      if (!result || !Array.isArray(result.items)) {
        throw createAppError('INVALID_RESPONSE', '货主候选响应格式异常，请重试');
      }
      const parsed = mergeCatalogOwnerOptions([], result);
      const total = typeof result.total === 'number' ? result.total : parsed.total;
      this.applyOwnerList(
        parsed.options,
        total,
        1,
        parsed.options.length > 0 && parsed.options.length < total,
      );
    } catch (error) {
      if (isCancelled(error)) return;
      this.setData({
        ownersLoading: false,
        ownersLoadingMore: false,
        ownersError: errorText(error),
      });
    }
  },

  applyOwnerList(owners, total, page, hasMore) {
    let ownerIndex = 0;
    let ownerDisplayName = '请选择货主';
    if (this._selectedOwnerCode) {
      const index = owners.findIndex((owner) => owner.code === this._selectedOwnerCode);
      if (index >= 0) {
        ownerIndex = index + 1;
        ownerDisplayName = owners[index].name;
      } else {
        this._selectedOwnerCode = '';
      }
    }
    this._ownerPage = page;
    this._ownerTotal = total;
    this.setData({
      owners,
      ownerNames: ['请选择货主'].concat(ownerNames(owners)),
      ownerIndex,
      ownerDisplayName,
      ownersTotal: total,
      ownersLoading: false,
      ownersLoadingMore: false,
      ownersHasMore: hasMore,
      ownersError: '',
    });
  },

  async loadMoreOwners() {
    if (this.data.ownersLoading || this.data.ownersLoadingMore || !this.data.ownersHasMore) return;
    const nextPage = (this._ownerPage || 1) + 1;
    this.setData({ ownersLoadingMore: true, ownersError: '' });
    try {
      const keyword = String(this.data.ownerKeyword || '').trim();
      const result = await api.listCatalogOwners(
        { keyword, page: nextPage, pageSize: REQUEST.ownerPageSize },
        { taskKey: 'catalog-owners-more' },
      );
      if (!result || !Array.isArray(result.items)) {
        throw createAppError('INVALID_RESPONSE', '货主候选响应格式异常，请重试');
      }
      const previous = this.data.owners || [];
      const merged = mergeCatalogOwnerOptions(previous, result);
      const total = typeof result.total === 'number' ? result.total : merged.total;
      const added = merged.options.length - previous.length;
      this.applyOwnerList(
        merged.options,
        total,
        nextPage,
        added > 0 && merged.options.length < total,
      );
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ ownersLoadingMore: false });
        return;
      }
      this.setData({ ownersLoadingMore: false, ownersError: errorText(error) });
    }
  },

  ownerChange(event) {
    const index = Number(eventValue(event)) || 0;
    const owner = index > 0 ? this.data.owners[index - 1] : null;
    this._selectedOwnerCode = owner ? owner.code : '';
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

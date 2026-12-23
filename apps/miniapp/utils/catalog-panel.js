/**
 * P13-WX S2 条码资料（D5 单码只读）共用控制器。
 *
 * 同一套行为同时服务：
 * - pages/stock/index 的“条码资料”tab（前缀 cat：catOwners / catLookup ...）；
 * - 兼容路由 pages/catalog/index（无前缀：owners / lookup ...，保持既有字段名与请求形态）。
 *
 * 仅调用已发布目录货主候选（/miniapp/catalog-owners）与完整条码精确查询（/miniapp/catalog-lookup）；
 * 不列整本目录、不按型号全量、不关联库存、不恢复模拟扫码或演示文件、不写任何数据。
 */
const api = require('./api');
const { REQUEST } = require('./constants');
const { createAppError, errorText, isCancelled } = require('./errors');
const { eventValue } = require('./events');
const { createRequestGate } = require('./request-sequence');
const { validateBarcodeInput } = require('./barcode-entry');
const { presentCatalogResult } = require('./present');
const { mergeCatalogOwnerOptions, ownerNames } = require('./owner-directory');
const { loadActiveDefinitions } = require('./custom-definitions');
const {
  buildCustomFieldRows,
  buildOrderedFieldRows,
  hasAnyCustomFieldValue,
} = require('./custom-display');

function stateKey(prefix, name) {
  return prefix ? prefix + name.charAt(0).toUpperCase() + name.slice(1) : name;
}

function methodKey(prefix, name) {
  return prefix ? prefix + name.charAt(0).toUpperCase() + name.slice(1) : name;
}

function initialCatalogState(prefix) {
  const p = prefix || '';
  return {
    [stateKey(p, 'owners')]: [],
    [stateKey(p, 'ownerNames')]: ['请选择货主'],
    [stateKey(p, 'ownerIndex')]: 0,
    [stateKey(p, 'ownerDisplayName')]: '请选择货主',
    [stateKey(p, 'ownerKeyword')]: '',
    [stateKey(p, 'ownersTotal')]: 0,
    [stateKey(p, 'ownersLoading')]: false,
    [stateKey(p, 'ownersLoadingMore')]: false,
    [stateKey(p, 'ownersHasMore')]: false,
    [stateKey(p, 'ownersError')]: '',
    [stateKey(p, 'barcode')]: '',
    [stateKey(p, 'barcodeMaxLength')]: REQUEST.barcodeMaxLength,
    [stateKey(p, 'loading')]: false,
    [stateKey(p, 'error')]: '',
    [stateKey(p, 'result')]: null,
  };
}

function ensureCatalogInternals(page, prefix) {
  const p = prefix || '';
  if (!page.__catalog) page.__catalog = {};
  if (!page.__catalog[p]) {
    page.__catalog[p] = {
      ownerPage: 1,
      ownerTotal: 0,
      selectedOwnerCode: '',
      lookupSeq: 0,
      gate: createRequestGate(),
    };
  }
  return page.__catalog[p];
}

function invalidateCatalog(page, prefix) {
  const p = prefix || '';
  if (page && page.__catalog && page.__catalog[p] && page.__catalog[p].gate) {
    page.__catalog[p].gate.invalidate();
  }
}

function applyOwnerList(page, prefix, ctx, owners, total, pageNo, hasMore) {
  const k = (name) => stateKey(prefix, name);
  let ownerIndex = 0;
  let ownerDisplayName = '请选择货主';
  if (ctx.selectedOwnerCode) {
    const index = owners.findIndex((owner) => owner.code === ctx.selectedOwnerCode);
    if (index >= 0) {
      ownerIndex = index + 1;
      ownerDisplayName = owners[index].name;
    } else {
      ctx.selectedOwnerCode = '';
    }
  }
  ctx.ownerPage = pageNo;
  ctx.ownerTotal = total;
  page.setData({
    [k('owners')]: owners,
    [k('ownerNames')]: ['请选择货主'].concat(ownerNames(owners)),
    [k('ownerIndex')]: ownerIndex,
    [k('ownerDisplayName')]: ownerDisplayName,
    [k('ownersTotal')]: total,
    [k('ownersLoading')]: false,
    [k('ownersLoadingMore')]: false,
    [k('ownersHasMore')]: hasMore,
    [k('ownersError')]: '',
  });
}

function createCatalogMethods(prefix) {
  const p = prefix || '';
  const k = (name) => stateKey(p, name);
  const m = (name) => methodKey(p, name);
  const taskKey = (suffix) => (p ? `${p}-${suffix}` : suffix);
  const methods = {};

  /** 切到条码资料 tab / 返回本页时按需加载一次货主候选。 */
  methods[m('ensureOwners')] = function ensureOwners() {
    ensureCatalogInternals(this, p);
    const owners = this.data[k('owners')] || [];
    if (!owners.length && !this.data[k('ownersLoading')] && !this.data[k('ownersError')]) {
      return this[m('loadOwners')]();
    }
    return Promise.resolve();
  };

  methods[m('loadOwners')] = async function loadOwners() {
    ensureCatalogInternals(this, p);
    if (this.data[k('ownersLoading')]) return;
    this.setData({ [k('ownersLoading')]: true, [k('ownersLoadingMore')]: false, [k('ownersError')]: '' });
    try {
      const keyword = String(this.data[k('ownerKeyword')] || '').trim();
      const result = await api.listCatalogOwners(
        { keyword, page: 1, pageSize: REQUEST.ownerPageSize },
        { taskKey: taskKey('catalog-owners') },
      );
      if (!result || !Array.isArray(result.items)) {
        throw createAppError('INVALID_RESPONSE', '货主候选读取失败，请重试');
      }
      const parsed = mergeCatalogOwnerOptions([], result);
      const total = typeof result.total === 'number' ? result.total : parsed.total;
      const ctx = ensureCatalogInternals(this, p);
      applyOwnerList(
        this,
        p,
        ctx,
        parsed.options,
        total,
        1,
        parsed.options.length > 0 && parsed.options.length < total,
      );
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ [k('ownersLoading')]: false });
        return;
      }
      this.setData({
        [k('ownersLoading')]: false,
        [k('ownersLoadingMore')]: false,
        [k('ownersError')]: errorText(error),
      });
    }
  };

  methods[m('retryOwners')] = function retryOwners() {
    return this[m('loadOwners')]();
  };

  methods[m('ownerKeywordChanged')] = function ownerKeywordChanged(event) {
    this.setData({ [k('ownerKeyword')]: String(eventValue(event) || '') });
  };

  methods[m('searchOwners')] = function searchOwners() {
    if (this.data[k('ownersLoading')]) return Promise.resolve();
    const ctx = ensureCatalogInternals(this, p);
    ctx.selectedOwnerCode = '';
    return this[m('loadOwners')]();
  };

  methods[m('resetOwnerSearch')] = function resetOwnerSearch() {
    if (this.data[k('ownersLoading')]) return Promise.resolve();
    const ctx = ensureCatalogInternals(this, p);
    ctx.selectedOwnerCode = '';
    this.setData({ [k('ownerKeyword')]: '' });
    return this[m('loadOwners')]();
  };

  methods[m('loadMoreOwners')] = async function loadMoreOwners() {
    const ctx = ensureCatalogInternals(this, p);
    if (
      this.data[k('ownersLoading')] ||
      this.data[k('ownersLoadingMore')] ||
      !this.data[k('ownersHasMore')]
    ) {
      return;
    }
    const nextPage = (ctx.ownerPage || 1) + 1;
    this.setData({ [k('ownersLoadingMore')]: true, [k('ownersError')]: '' });
    try {
      const keyword = String(this.data[k('ownerKeyword')] || '').trim();
      const result = await api.listCatalogOwners(
        { keyword, page: nextPage, pageSize: REQUEST.ownerPageSize },
        { taskKey: taskKey('catalog-owners-more') },
      );
      if (!result || !Array.isArray(result.items)) {
        throw createAppError('INVALID_RESPONSE', '货主候选读取失败，请重试');
      }
      const previous = this.data[k('owners')] || [];
      const merged = mergeCatalogOwnerOptions(previous, result);
      const total = typeof result.total === 'number' ? result.total : merged.total;
      const added = merged.options.length - previous.length;
      applyOwnerList(
        this,
        p,
        ctx,
        merged.options,
        total,
        nextPage,
        added > 0 && merged.options.length < total,
      );
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ [k('ownersLoadingMore')]: false });
        return;
      }
      this.setData({ [k('ownersLoadingMore')]: false, [k('ownersError')]: errorText(error) });
    }
  };

  methods[m('ownerChange')] = function ownerChange(event) {
    const ctx = ensureCatalogInternals(this, p);
    ctx.lookupSeq = (ctx.lookupSeq || 0) + 1;
    const index = Number(eventValue(event)) || 0;
    const owners = this.data[k('owners')] || [];
    const owner = index > 0 ? owners[index - 1] : null;
    ctx.selectedOwnerCode = owner ? owner.code : '';
    this.setData({
      [k('ownerIndex')]: index,
      [k('ownerDisplayName')]: owner ? owner.name : '请选择货主',
      [k('result')]: null,
      [k('error')]: '',
    });
  };

  methods[m('barcodeChanged')] = function barcodeChanged(event) {
    const ctx = ensureCatalogInternals(this, p);
    ctx.lookupSeq = (ctx.lookupSeq || 0) + 1;
    this.setData({
      [k('barcode')]: String(eventValue(event) || ''),
      [k('result')]: null,
      [k('error')]: '',
    });
  };

  methods[m('retry')] = function retry() {
    return this[m('lookup')]();
  };

  methods[m('lookup')] = async function lookup() {
    if (this.data[k('loading')]) return;
    const ctx = ensureCatalogInternals(this, p);
    const owners = this.data[k('owners')] || [];
    const ownerIndex = Number(this.data[k('ownerIndex')]) || 0;
    const owner = ownerIndex > 0 ? owners[ownerIndex - 1] : null;
    if (!owner) {
      this.setData({ [k('error')]: '请先选择货主，再查询条码资料' });
      return;
    }
    const barcode = this.data[k('barcode')];
    const validation = validateBarcodeInput(barcode);
    if (validation) {
      this.setData({ [k('error')]: validation });
      return;
    }
    const ticket = ctx.gate.begin();
    const lookupSeq = (ctx.lookupSeq || 0) + 1;
    ctx.lookupSeq = lookupSeq;
    this.setData({ [k('loading')]: true, [k('error')]: '', [k('result')]: null });
    try {
      const result = await api.catalogLookup(owner.code, barcode, {
        taskKey: taskKey('catalog-lookup'),
      });
      if (!ctx.gate.isCurrent(ticket)) return;
      if (!result || typeof result.found !== 'boolean') {
        throw createAppError('INVALID_RESPONSE', '条码资料读取失败，请重试');
      }
      const presented = presentCatalogResult(result, owner.name);
      // 用户可见提示统一为业务中文（不沿用其他批次 present 文案中的内部用语；共享 present.js 不在本任务范围）
      presented.statusText = presented.mapped
        ? '已匹配商品'
        : result.found && result.mappingStatus === 'unmapped'
          ? '未匹配商品'
          : result.found && result.mappingStatus === 'invalid'
            ? '匹配无效'
            : result.found && result.mappingStatus === 'ambiguous'
              ? '匹配有多个可能'
              : result.found
                ? '商品待确认'
                : '未找到';
      presented.remark = presented.mapped
        ? '当前条码资料，仅作参考；不证明实际库存，也不替代电脑端确认。'
        : '未匹配到有效商品，不会作为有效出库记录。';
      this.setData({
        [k('loading')]: false,
        [k('error')]: '',
        [k('result')]: presented,
      });
      if (!presented.mapped) return;
      const productValues =
        result.customFields && typeof result.customFields === 'object' && !Array.isArray(result.customFields)
          ? result.customFields
          : {};
      const byObject =
        result.customFieldsByObject &&
        typeof result.customFieldsByObject === 'object' &&
        !Array.isArray(result.customFieldsByObject)
          ? result.customFieldsByObject
          : {};
      const ownerValues =
        byObject.owner && typeof byObject.owner === 'object' && !Array.isArray(byObject.owner)
          ? byObject.owner
          : {};
      const productOrder =
        result.customFieldOrderByObject && Array.isArray(result.customFieldOrderByObject.product)
          ? result.customFieldOrderByObject.product
          : [];
      const types = [];
      if (hasAnyCustomFieldValue(productValues)) types.push('product');
      if (hasAnyCustomFieldValue(ownerValues)) types.push('owner');
      if (!types.length) return;
      loadActiveDefinitions(types).then((defs) => {
        if (!ctx.gate.isCurrent(ticket)) return;
        if (ctx.lookupSeq !== lookupSeq) return;
        const productFieldRows = buildOrderedFieldRows(
          (defs && defs.product) || [],
          productValues,
          productOrder,
        );
        const ownerFieldRows = buildCustomFieldRows((defs && defs.owner) || [], ownerValues);
        if (!productFieldRows.length && !ownerFieldRows.length) return;
        this.setData({
          [k('result')]: Object.assign({}, presented, { productFieldRows, ownerFieldRows }),
        });
      });
    } catch (error) {
      if (isCancelled(error) || !ctx.gate.isCurrent(ticket)) return;
      const message = errorText(error);
      this.setData({ [k('loading')]: false, [k('error')]: message });
      wx.showToast({ title: message, icon: 'none' });
    }
  };

  return methods;
}

module.exports = {
  stateKey,
  methodKey,
  initialCatalogState,
  ensureCatalogInternals,
  invalidateCatalog,
  createCatalogMethods,
};

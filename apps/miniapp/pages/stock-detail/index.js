const api = require('../../utils/api');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { getToken } = require('../../utils/session');
const stockSnapshot = require('../../utils/stock-snapshot');
const stockView = require('../../utils/stock-view');
const stockDisplay = require('../../utils/stock-display');
const { loadActiveDefinitions } = require('../../utils/custom-definitions');
const { hasAnyCustomFieldValue } = require('../../utils/custom-display');
const { parseStockDetailOptions } = require('../../utils/stock-detail-route');

function datasetOf(event) {
  return event && event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset : {};
}

const SNAPSHOT_TEXT = stockSnapshot.SNAPSHOT_TEXT;

Page({
  data: {
    // 打开明细时库存列表的已应用筛选（窄查询上下文）；不渲染为控件。
    owner: '',
    warehouse: '',
    warehouseCode: '',
    product: '',
    keyword: '',
    // 查件重明细：批号或等级 + 件重（千克）原始输入。
    labelBatch: '',
    labelKg: '',
    labelActive: false,
    labelInvalid: false,
    labelCaption: '',
    labelInvalidText: '',
    // 商品库存明细（独立原生页；只读）。
    detail: null,
    detailDisplay: null,
    detailLoading: false,
    detailError: '',
    detailCheckOpen: false,
    warehouseOptions: [],
  },

  onLoad(options) {
    this.gate = createRequestGate();
    this._stockFieldDefs = {};
    this._detailSeq = 0;
    this._labelSeq = 0;
    this._detailSelection = null;
    this._detailGroup = null;
    this._detailSnapshot = null;
    this._expandedBatch = {};
    this._warehouseRequested = false;
    this._unloaded = false;
    const parsed = parseStockDetailOptions(options);
    const selection = {
      ownerCode: parsed.selection.ownerCode,
      productCode: parsed.selection.productCode,
    };
    this.setData({
      owner: parsed.filters.owner,
      warehouse: parsed.filters.warehouse,
      warehouseCode: parsed.filters.warehouseCode,
      product: parsed.filters.product,
      keyword: parsed.filters.keyword,
      labelBatch: parsed.label.labelBatch,
      labelKg: parsed.label.labelKg,
    });
    if (!selection.ownerCode || !selection.productCode) {
      this.setData({ detailError: SNAPSHOT_TEXT.detailMissingText });
      return;
    }
    this._detailSelection = selection;
    this.loadDetail();
    this.prefetchWarehouses();
  },

  onShow() {
    if (!getToken()) {
      wx.reLaunch({ url: '/pages/login/index' });
    }
  },

  onUnload() {
    this._unloaded = true;
    this._detailSeq += 1;
    this._labelSeq += 1;
    if (this.gate) this.gate.invalidate();
  },

  onPullDownRefresh() {
    if (!this._detailSelection) {
      if (typeof wx.stopPullDownRefresh === 'function') wx.stopPullDownRefresh();
      return;
    }
    this.loadDetail();
  },

  // -----------------------------------------------------------------------
  // 仓库候选（同名不同 code 的明细仓库标签仍显示「名称（code）」）
  // -----------------------------------------------------------------------
  async prefetchWarehouses() {
    if (this._warehouseRequested) return;
    this._warehouseRequested = true;
    if (typeof api.getMiniappStockWarehouses !== 'function') {
      this._warehouseRequested = false;
      return;
    }
    try {
      const result = await api.getMiniappStockWarehouses({ taskKey: 'stock-detail-warehouses' });
      if (this._unloaded) return;
      if (result && Array.isArray(result.warehouses)) {
        this.applyWarehouseOptions(result.warehouses);
        if (this._detailGroup && this._detailSnapshot) this.rebuildDetail();
      } else {
        this._warehouseRequested = false;
      }
    } catch (error) {
      this._warehouseRequested = false;
    }
  },

  applyWarehouseOptions(items) {
    const list = [];
    const seen = new Set();
    (Array.isArray(items) ? items : []).forEach((item) => {
      let code = '';
      let name = '';
      if (typeof item === 'string') {
        name = stockView.plainText(item);
      } else if (item) {
        code = stockView.plainText(item.warehouseCode || item.code);
        name = stockView.plainText(item.warehouseName || item.name) || code;
      }
      if (!name && !code) return;
      const key = code ? `code:${code}` : `name:${name}`;
      if (seen.has(key)) return;
      seen.add(key);
      list.push({ code, name: name || code });
    });
    const nameCounts = {};
    list.forEach((item) => {
      nameCounts[item.name] = (nameCounts[item.name] || 0) + 1;
    });
    const usedLabels = new Set();
    const options = list.map((item) => {
      let label = item.name;
      if (item.code && nameCounts[item.name] > 1) label = `${item.name}（${item.code}）`;
      if (usedLabels.has(label)) {
        label = item.code ? `${item.name}（${item.code}）` : `${item.name}（${usedLabels.size + 1}）`;
      }
      let suffix = 2;
      while (usedLabels.has(label)) {
        label = item.code ? `${item.name}（${item.code}）` : `${item.name}（${suffix}）`;
        suffix += 1;
      }
      usedLabels.add(label);
      return { code: item.code, name: item.name, label };
    });
    this.setData({ warehouseOptions: options });
  },

  mergeWarehouseNames(aggregateRows, bucketRows) {
    const existing = (this.data.warehouseOptions || []).map((item) => ({
      code: stockView.plainText(item && item.code),
      name: stockView.plainText(item && item.name) || stockView.plainText(item && item.label),
    }));
    let changed = false;
    (aggregateRows || []).concat(bucketRows || []).forEach((row) => {
      const code = stockView.plainText(row && row.warehouseCode);
      const name = stockView.plainText(row && row.warehouseName) || code;
      if (!code && !name) return;
      let found = existing.findIndex((item) => (code ? item.code === code : !item.code && item.name === name));
      // 旧候选只有名称（无 code）时，用快照行的 code 补全同一候选，避免丢失稳定 code 或产生重复项。
      if (found < 0 && code) found = existing.findIndex((item) => !item.code && item.name === name);
      if (found >= 0) {
        if (code && !existing[found].code) {
          existing[found].code = code;
          changed = true;
        }
        if (name && existing[found].name !== name) {
          existing[found].name = name;
          changed = true;
        }
        return;
      }
      existing.push({ code, name });
      changed = true;
    });
    if (changed) {
      this.applyWarehouseOptions(existing);
    }
  },

  // -----------------------------------------------------------------------
  // 一致快照窄查询：该货主/商品 + 打开时的列表筛选 + 当前标签/件重条件
  // -----------------------------------------------------------------------
  snapshotParams(selection) {
    const filter = stockView.normalizeFilter({ batch: this.data.labelBatch, kg: this.data.labelKg });
    const active = stockView.filterActive(filter);
    const invalid = active && stockView.filterInvalid(filter);
    const input = {
      owner: stockView.plainText(this.data.owner),
      warehouse: stockView.plainText(this.data.warehouse),
      warehouseCode: stockView.plainText(this.data.warehouseCode),
      product: stockView.plainText(this.data.product),
      keyword: stockView.plainText(this.data.keyword),
    };
    if (selection && selection.ownerCode) input.ownerCode = stockView.plainText(selection.ownerCode);
    if (selection && selection.productCode) input.productCode = stockView.plainText(selection.productCode);
    if (selection && selection.warehouseCode) input.warehouseCode = stockView.plainText(selection.warehouseCode);
    // 明细窄查询携带当前（合法）标签/件重条件：服务端在同一快照返回 labelMatch 主导已知匹配。
    if (active && !invalid) {
      const label = stockView.serverLabelText(filter.batch);
      if (label) input.label = label;
      const grams = stockView.parseWeightKg(filter.kg);
      if (grams !== null) input.pieceWeightGrams = grams;
    }
    return stockSnapshot.buildSnapshotQuery(input);
  },

  async requestSnapshot(params, taskKey) {
    if (typeof api.getMiniappStockSnapshot !== 'function') {
      throw createAppError('INVALID_RESPONSE', '库存读取异常，请重试');
    }
    return api.getMiniappStockSnapshot(params, { taskKey });
  },

  syncLabelMeta() {
    const filter = stockView.normalizeFilter({ batch: this.data.labelBatch, kg: this.data.labelKg });
    const active = stockView.filterActive(filter);
    const invalid = active && stockView.filterInvalid(filter);
    this.setData({
      labelActive: active,
      labelInvalid: invalid,
      labelCaption: active ? stockView.filterCaption(filter) : '',
      labelInvalidText: invalid ? stockView.filterInvalidText(filter) : '',
    });
    return { active, invalid, filter };
  },

  async loadDetail() {
    const selection = this._detailSelection;
    if (!selection || this._unloaded) return;
    if (!this.gate) this.gate = createRequestGate();
    const ticket = this.gate.begin();
    const seq = ++this._detailSeq;
    this.setData({ detailLoading: true, detailError: '', detail: null, detailDisplay: null });
    this._detailGroup = null;
    this._detailSnapshot = null;
    this._stockFieldDefs = {};
    try {
      const params = this.snapshotParams({
        ownerCode: selection.ownerCode,
        productCode: selection.productCode,
      });
      const result = await this.requestSnapshot(params, 'stock-detail');
      if (seq !== this._detailSeq || !this.gate.isCurrent(ticket)) return;
      if (!this._detailSelection) return;
      if (
        this._detailSelection.ownerCode !== selection.ownerCode ||
        this._detailSelection.productCode !== selection.productCode
      ) {
        return;
      }
      const checked = stockSnapshot.validateSnapshot(result);
      if (!checked.ok) {
        this.setData({
          detailLoading: false,
          detail: null,
          detailDisplay: null,
          detailError:
            checked.kind === 'incomplete' ? SNAPSHOT_TEXT.detailBlockedText : SNAPSHOT_TEXT.detailInvalidText,
        });
        return;
      }
      // 明细同快照 labelMatch 超限/不一致：明确拒绝，不把 null 当“全部已知”展示。
      if (checked.labelProblem) {
        this.setData({
          detailLoading: false,
          detail: null,
          detailDisplay: null,
          detailError: checked.labelProblem.message,
        });
        return;
      }
      const snapshot = checked.snapshot;
      const rows = snapshot.aggregate.items.concat(snapshot.buckets.items);
      const expectedWarehouseCode = stockView.plainText(this.data.warehouseCode);
      const belongs = rows.every(
        (row) =>
          stockView.plainText(row.ownerCode) === stockView.plainText(selection.ownerCode) &&
          stockView.plainText(row.productCode) === stockView.plainText(selection.productCode) &&
          (!expectedWarehouseCode ||
            stockView.plainText(row.warehouseCode) === expectedWarehouseCode),
      );
      if (!belongs) {
        this.setData({
          detailLoading: false,
          detail: null,
          detailDisplay: null,
          detailError: SNAPSHOT_TEXT.detailInvalidText,
        });
        return;
      }
      const groups = stockView.buildGroups(snapshot.aggregate.items, snapshot.buckets.items);
      const group = groups.find(
        (item) => item.ownerCode === selection.ownerCode && item.productCode === selection.productCode,
      );
      if (!group) {
        this.setData({
          detailLoading: false,
          detail: null,
          detailDisplay: null,
          detailError: SNAPSHOT_TEXT.detailGoneText,
        });
        return;
      }
      // 先合并快照行里的仓库（候选读取失败时也能按行显示，同名不同 code 仍可辨），再投影明细。
      this.mergeWarehouseNames(snapshot.aggregate.items, snapshot.buckets.items);
      this._detailGroup = group;
      this._detailSnapshot = snapshot;
      this.setData({ detailLoading: false, detailError: '' });
      this.rebuildDetail();
      this.loadStockFieldDefs(snapshot, ticket);
    } catch (error) {
      if (isCancelled(error)) return;
      if (seq !== this._detailSeq || !this.gate.isCurrent(ticket)) return;
      this.setData({ detailLoading: false, detail: null, detailDisplay: null, detailError: errorText(error) });
    } finally {
      if (this.gate.isCurrent(ticket) && typeof wx.stopPullDownRefresh === 'function') {
        wx.stopPullDownRefresh();
      }
    }
  },

  retryDetail() {
    if (!this._detailSelection) return;
    this.loadDetail();
  },

  rebuildDetail() {
    const group = this._detailGroup;
    if (!group) return;
    const meta = this.syncLabelMeta();
    const detail = stockView.buildDetail(
      group,
      { batch: meta.filter.batch, kg: meta.filter.kg },
      {
        expandedKeys: this._expandedBatch,
        labelMatch: this._detailSnapshot ? this._detailSnapshot.labelMatch : null,
        warehouseOptions: this.data.warehouseOptions,
        definitions: this._stockFieldDefs || {},
      },
    );
    const detailDisplay = stockDisplay.buildDetailDisplay(detail);
    this.setData({ detail, detailDisplay });
  },

  detailBatchChanged(event) {
    this.setData({ labelBatch: String(eventValue(event) || '') });
    this.rebuildDetail();
  },

  detailKgChanged(event) {
    this.setData({ labelKg: String(eventValue(event) || '') });
    this.rebuildDetail();
  },

  toggleBatch(event) {
    const key = String(datasetOf(event).key || '');
    if (!key) return;
    const detail = this.data.detail;
    let current = false;
    if (detail && detail.bucketLayer && detail.bucketLayer.warehouses) {
      detail.bucketLayer.warehouses.forEach((warehouse) => {
        (warehouse.batchGroups || []).forEach((group) => {
          if (group.toggleKey === key) current = Boolean(group.expanded);
        });
      });
    }
    this._expandedBatch[key] = !current;
    this.rebuildDetail();
  },

  toggleDetailCheck() {
    this.setData({ detailCheckOpen: !this.data.detailCheckOpen });
  },

  clearLabelFilter() {
    this._labelSeq += 1;
    this.setData({
      labelBatch: '',
      labelKg: '',
      labelActive: false,
      labelInvalid: false,
      labelCaption: '',
      labelInvalidText: '',
    });
    this.rebuildDetail();
  },

  // -----------------------------------------------------------------------
  // 动态字段定义（值驱动；只读；迟到/离页回调由 gate 拒绝）
  // -----------------------------------------------------------------------
  stockFieldTypes(snapshot) {
    const types = [];
    const need = { product: false, owner: false, batch: false };
    const rows = []
      .concat(snapshot && snapshot.aggregate && Array.isArray(snapshot.aggregate.items) ? snapshot.aggregate.items : [])
      .concat(snapshot && snapshot.buckets && Array.isArray(snapshot.buckets.items) ? snapshot.buckets.items : []);
    rows.forEach((row) => {
      if (!row || typeof row !== 'object') return;
      if (hasAnyCustomFieldValue(row.customFields)) need.product = true;
      const byObject =
        row.customFieldsByObject && typeof row.customFieldsByObject === 'object'
          ? row.customFieldsByObject
          : {};
      if (hasAnyCustomFieldValue(byObject.owner)) need.owner = true;
      if (hasAnyCustomFieldValue(byObject.batch)) need.batch = true;
    });
    if (need.product) types.push('product');
    if (need.owner) types.push('owner');
    if (need.batch) types.push('batch');
    return types;
  },

  loadStockFieldDefs(snapshot, ticket) {
    const types = this.stockFieldTypes(snapshot);
    if (!types.length) {
      this._stockFieldDefs = {};
      return;
    }
    loadActiveDefinitions(types).then((defs) => {
      if (!this.gate || !this.gate.isCurrent(ticket)) return;
      this._stockFieldDefs = defs || {};
      this.onStockFieldDefsReady(snapshot);
    });
  },

  onStockFieldDefsReady(snapshot) {
    if (!snapshot) return;
    if (this._detailSnapshot === snapshot && this._detailGroup) this.rebuildDetail();
  },
});

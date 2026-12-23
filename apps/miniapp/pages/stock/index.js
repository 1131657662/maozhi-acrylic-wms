const api = require('../../utils/api');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { getToken } = require('../../utils/session');
const { presentStockLayers } = require('../../utils/present');
const { mergeOwnerOptions, ownerNames } = require('../../utils/owner-directory');
const stockSnapshot = require('../../utils/stock-snapshot');
const stockView = require('../../utils/stock-view');
const stockDisplay = require('../../utils/stock-display');
const { loadActiveDefinitions } = require('../../utils/custom-definitions');
const {
  hasAnyCustomFieldValue,
  normalizeSearchNotice,
} = require('../../utils/custom-display');
const {
  initialCatalogState,
  ensureCatalogInternals,
  invalidateCatalog,
  createCatalogMethods,
} = require('../../utils/catalog-panel');

function datasetOf(event) {
  return event && event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset : {};
}

const SNAPSHOT_TEXT = stockSnapshot.SNAPSHOT_TEXT;

Page(
  Object.assign(
    {
      data: Object.assign(
        {
          // 既有双层字段（保留兼容：分列展示、服务端口径摘要；同一份一致快照投影）
          filtersOpen: false,
          warehouse: '',
          warehouseCode: '',
          product: '',
          keyword: '',
          // PA-02：输入框草稿 keyword 与已应用关键词分离；一切“已应用”派生只读 appliedKeyword。
          appliedKeyword: '',
          keywordDraftDirty: false,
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
          aggregateSummaryPackagesText: '—',
          aggregateSummaryWeightText: '—',
          aggregateSummaryProductCountText: '—',
          bucketSummaryPiecesText: '—',
          bucketSummaryWeightText: '—',
          bucketSummaryProductCountText: '—',
          asOfText: '—',
          ownerHasMore: false,
          ownerLoadingMore: false,

          // 搜索优先 + 实际库存 / 条码资料 双 tab
          tabs: stockView.STOCK_VIEW.tabs,
          tab: 'inventory',

          // 货主 / 仓库筛选
          warehouseOptions: [],
          warehouseNames: ['全部仓库'],
          warehouseIndex: 0,
          warehouseDisplayName: '全部仓库',
          activeFilterCount: 0,
          filterButtonText: '筛选',
          appliedFilterText: '',

          // 商品卡与两层服务端汇总（仅完整同快照才显示）
          view: 'list',
          groups: [],
          groupCountText: '—',
          listHasRows: false,
          overviewAggregatePackagesText: '—',
          overviewAggregateWeightText: '—',
          overviewAggregateProductCountText: '—',
          overviewBucketPiecesText: '—',
          overviewBucketWeightText: '—',
          overviewBucketProductCountText: '—',
          overviewAsOfText: '—',
          // P13-WX 正式原型（双层库存账 · 分列核对）：概览两层只读显示切片；仅完整快照投影，中性态清空。
          overviewView: null,
          snapshotReady: false,
          snapshotComplete: false,
          snapshotVersion: '',
          snapshotBlocked: false,
          snapshotBlockedKind: '',
          snapshotBlockedTitle: '',
          snapshotBlockedText: '',
          searchNotice: '',
          clearableEmpty: false,

          // 商品库存明细（页内，独立窄查询快照）
          detail: null,
          detailDisplay: null,
          detailLoading: false,
          detailError: '',
          detailCheckOpen: false,

          // 按标签找货 / 查件重明细
          labelDialogOpen: false,
          labelDraftBatch: '',
          labelDraftKg: '',
          labelDialogError: '',
          labelBatch: '',
          labelKg: '',
          labelActive: false,
          labelInvalid: false,
          labelCaption: '',
          labelInvalidText: '',
          labelLoading: false,
          labelError: '',
          labelResult: null,
          labelUnknownOpen: false,
          labelCheckOpen: false,
        },
        initialCatalogState('cat'),
      ),

      onLoad() {
    this.gate = createRequestGate();
    this._stockFieldDefs = {};
        this._ownerDirectoryRequested = false;
        this._ownerPage = 1;
        this._ownerLoaded = 0;
        this._ownerHasMore = false;
        this._warehouseRequested = false;
        this._groups = [];
        this._snapshot = null;
        this._snapshotKey = '';
        this._detailSnapshot = null;
        this._detailSeq = 0;
        this._labelSeq = 0;
        this._labelResultKey = '';
        this._detailSelection = null;
        this._detailGroup = null;
        this._expandedBatch = {};
        ensureCatalogInternals(this, 'cat');
      },

      onShow() {
        if (!getToken()) {
          wx.reLaunch({ url: '/pages/login/index' });
          return;
        }
        if (this.data.tab === 'catalog') {
          this.catEnsureOwners();
          return;
        }
        if (this.data.view === 'detail') {
          this._detailSeq += 1;
          this._detailSelection = null;
          this._detailGroup = null;
          this._detailSnapshot = null;
          this._expandedBatch = {};
          this.setData({
            view: 'list',
            detail: null,
            detailDisplay: null,
            detailLoading: false,
            detailError: '',
            detailCheckOpen: false,
          });
        }
        this.load();
      },

      onUnload() {
        this._detailSeq += 1;
        this._labelSeq += 1;
        if (this.gate) this.gate.invalidate();
        invalidateCatalog(this, 'cat');
      },

      onPullDownRefresh() {
        if (this.data.tab === 'catalog') {
          const done = () => {
            if (typeof wx.stopPullDownRefresh === 'function') wx.stopPullDownRefresh();
          };
          Promise.resolve(this.catRetryOwners()).then(done, done);
          return;
        }
        if (this.data.view === 'detail') {
          this._detailSeq += 1;
          this._detailSelection = null;
          this._detailGroup = null;
          this._detailSnapshot = null;
          this._expandedBatch = {};
          this.setData({
            view: 'list',
            detail: null,
            detailDisplay: null,
            detailLoading: false,
            detailError: '',
            detailCheckOpen: false,
          });
        }
        this.load();
      },

      onReachBottom() {
        // 一致快照一次返回完整范围，不再触底翻页拼接。
      },

      // -----------------------------------------------------------------------
      // 货主候选（沿用既有库存读取分页补充；不把双层库存列表当作货主名录）
      // -----------------------------------------------------------------------
      applyOwnerOptions(rows) {
        const ownerOptions = mergeOwnerOptions(this.data.ownerOptions, rows);
        if (!this._ownerDirectoryRequested) {
          this._ownerLoaded = Math.max(this._ownerLoaded || 0, ownerOptions.length);
        }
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
        this.updateFilterMeta();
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

      /** 库存筛选的货主候选沿用既有库存读取分页补充。 */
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
            throw createAppError('INVALID_RESPONSE', '货主候选读取失败，请重试');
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

      // -----------------------------------------------------------------------
      // 仓库候选（按仓双层只读汇总：保留显示名 + 稳定 warehouseCode，仅用于筛选）
      // -----------------------------------------------------------------------
      async prefetchWarehouses() {
        if (this._warehouseRequested) return;
        this._warehouseRequested = true;
        if (typeof api.getMiniappStockWarehouses !== 'function') {
          this._warehouseRequested = false;
          return;
        }
        try {
          const result = await api.getMiniappStockWarehouses({ taskKey: 'stock-warehouses' });
          if (result && Array.isArray(result.warehouses)) {
            this.applyWarehouseOptions(result.warehouses);
          } else {
            this._warehouseRequested = false;
          }
        } catch (error) {
          this._warehouseRequested = false;
        }
      },

      /**
       * 归一仓库候选：保留 { code, name, label }。
       * - code 为稳定精确过滤标识；重名不同 code 的选项用「名称（code）」区分；
       * - 兼容仅名称的旧候选（无 code 时 label 退化为名称）。
       */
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
        const currentCode = stockView.plainText(this.data.warehouseCode);
        const currentText = stockView.plainText(this.data.warehouse);
        let warehouseIndex = 0;
        let warehouseDisplayName = currentText || '全部仓库';
        if (currentCode) {
          const found = options.findIndex((item) => item.code === currentCode);
          if (found >= 0) {
            warehouseIndex = found + 1;
            warehouseDisplayName = options[found].label;
          } else {
            warehouseDisplayName = currentCode;
          }
        }
        this.setData({
          warehouseOptions: options,
          warehouseNames: ['全部仓库'].concat(options.map((item) => item.label)),
          warehouseIndex,
          warehouseDisplayName,
        });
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
            // 已有候选不丢 code；仅补齐缺失的 code/显示名。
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

      /** 仅在整页快照被拒绝（无行可推导候选）时补拉货主/仓库筛选候选，供缩小范围；常规列表不调用旧库存接口。 */
      ensureFilterDirectories() {
        this.prefetchOwners();
        this.prefetchWarehouses();
      },

      // -----------------------------------------------------------------------
      // 筛选与搜索（关键字/货主/仓库/商品同一筛选，一致快照单请求重查）
      // -----------------------------------------------------------------------
      filterLabelWith(values) {
        const warehouseValue = stockView.plainText(values.warehouseCode) || stockView.plainText(values.warehouse);
        const count = [values.ownerCode, warehouseValue, values.product, values.keyword].filter(
          (value) => String(value || '').trim() !== '',
        ).length;
        return count > 0 ? `更多筛选（${count}）` : '更多筛选';
      },

      updateFilterMeta(patch) {
        const next = Object.assign(
          {
            ownerCode: this.data.ownerCode,
            warehouseCode: this.data.warehouseCode,
            warehouse: this.data.warehouse,
            product: this.data.product,
          },
          patch || {},
        );
        // 已应用派生只来自已应用关键词：输入中的草稿 keyword 不得进入摘要、筛选计数或空态清除条件。
        next.keyword = stockView.plainText(this.data.appliedKeyword);
        const warehouseCode = stockView.plainText(next.warehouseCode);
        const warehouseText = stockView.plainText(next.warehouse);
        const warehouseValue = warehouseCode || warehouseText;
        const count = [next.ownerCode, warehouseValue, next.product, next.keyword].filter(
          (value) => String(value || '').trim() !== '',
        ).length;
        const parts = [];
        if (next.ownerCode) {
          const option = (this.data.ownerOptions || []).find((item) => item.code === next.ownerCode);
          parts.push(option ? option.name : '已选货主');
        }
        if (warehouseCode) {
          const option = (this.data.warehouseOptions || []).find((item) => item.code === warehouseCode);
          parts.push(option ? option.label || option.name : warehouseCode);
        } else if (warehouseText) {
          parts.push(warehouseText);
        }
        if (String(next.product || '').trim()) parts.push(String(next.product).trim());
        if (String(next.keyword || '').trim()) parts.push(String(next.keyword).trim());
        const activeConditions = Boolean(
          stockView.plainText(next.ownerCode) ||
            warehouseValue ||
            stockView.plainText(next.product) ||
            stockView.plainText(next.keyword) ||
            this.data.labelActive,
        );
        this.setData({
          filterButtonText: count > 0 ? `筛选 ${count}` : '筛选',
          activeFilterCount: count,
          appliedFilterText: parts.join(' · '),
          filterLabel: this.filterLabelWith(next),
          clearableEmpty: activeConditions,
        });
      },

      hasActiveConditions() {
        return Boolean(
          stockView.plainText(this.data.ownerCode) ||
            stockView.plainText(this.data.warehouseCode) ||
            stockView.plainText(this.data.warehouse) ||
            stockView.plainText(this.data.product) ||
            stockView.plainText(this.data.appliedKeyword) ||
            this.data.labelActive,
        );
      },

      toggleFilters() {
        this.setData({ filtersOpen: !this.data.filtersOpen });
      },

      openFilterPanel() {
        this.setData({ filtersOpen: true });
      },

      /** 旧自由文本仓库搜索（substring 语义保留）：与 picker 精确选择清晰区分，设置它时清空精确 code。 */
      warehouseChanged(event) {
        const value = String(eventValue(event) || '');
        this.setData({
          warehouse: value,
          warehouseCode: '',
          warehouseIndex: 0,
          warehouseDisplayName: value || '全部仓库',
        });
        this.updateFilterMeta({ warehouse: value, warehouseCode: '' });
      },

      productChanged(event) {
        const value = String(eventValue(event) || '');
        this.setData({ product: value });
        this.updateFilterMeta({ product: value });
      },

      keywordChanged(event) {
        const value = String(eventValue(event) || '');
        // 只更新草稿与“未应用”提示状态：不改已应用摘要/计数/列表/快照，也不触发查询。
        this.setData({
          keyword: value,
          keywordDraftDirty: stockView.plainText(value) !== stockView.plainText(this.data.appliedKeyword),
        });
      },

      /** 把当前草稿提交为已应用关键词，并同步已应用摘要（不发起请求，由调用方 load 一次）。 */
      commitKeywordDraft() {
        this.setData({
          appliedKeyword: String(this.data.keyword || ''),
          keywordDraftDirty: false,
        });
        this.updateFilterMeta();
      },

      ownerChange(event) {
        const index = Number(eventValue(event)) || 0;
        const option = index > 0 ? this.data.ownerOptions[index - 1] : null;
        const ownerCode = option ? option.code : '';
        this.setData({
          ownerIndex: index,
          ownerCode,
          ownerDisplayName: option ? option.name : '全部货主',
        });
        this.updateFilterMeta({ ownerCode });
        this.load();
      },

      /** picker 选择具体仓：设置精确 warehouseCode 并清空模糊 warehouse（不再以名称替代）。 */
      warehousePicked(event) {
        const index = Number(eventValue(event)) || 0;
        const option = index > 0 ? this.data.warehouseOptions[index - 1] : null;
        const code = option ? stockView.plainText(option.code) : '';
        // 仅无 code 的历史候选退化为旧文本语义（真实服务端候选均带 warehouseCode）。
        const fallbackName = option && !code ? stockView.plainText(option.name) : '';
        this.setData({
          warehouse: fallbackName,
          warehouseCode: code,
          warehouseIndex: option ? index : 0,
          warehouseDisplayName: option ? option.label || option.name : '全部仓库',
          filtersOpen: false,
        });
        this.updateFilterMeta({ warehouse: fallbackName, warehouseCode: code });
        this.load();
      },

      applyFilters() {
        this.setData({ filtersOpen: false });
        this.commitKeywordDraft();
        this.load();
      },

      searchNow() {
        this._labelResultKey = '';
        this.commitKeywordDraft();
        this.load();
      },

      clearSearch() {
        this.setData({ keyword: '', appliedKeyword: '', keywordDraftDirty: false });
        this.updateFilterMeta();
        this._labelResultKey = '';
        this.load();
      },

      resetFilters() {
        this._resetLabelState();
        this.setData({
          warehouse: '',
          warehouseCode: '',
          product: '',
          keyword: '',
          appliedKeyword: '',
          keywordDraftDirty: false,
          ownerIndex: 0,
          ownerCode: '',
          ownerDisplayName: '全部货主',
          warehouseIndex: 0,
          warehouseDisplayName: '全部仓库',
          filtersOpen: false,
        });
        this.updateFilterMeta();
        this.load();
      },

      clearAllFilters() {
        this.resetFilters();
      },

      switchTab(event) {
        const dataset = datasetOf(event);
        const tab = String(dataset.tab || eventValue(event) || '');
        if (tab !== 'inventory' && tab !== 'catalog') return;
        if (tab === this.data.tab) return;
        this.setData({ tab, filtersOpen: false });
        if (tab === 'catalog') this.catEnsureOwners();
      },

      goCatalog() {
        this.switchTab({ currentTarget: { dataset: { tab: 'catalog' } } });
      },

      // -----------------------------------------------------------------------
      // 一致快照：列表 / 明细窄查询 / 按标签找货统一单请求（GET /miniapp/stock/snapshot）
      // -----------------------------------------------------------------------
      scopeKey() {
        return JSON.stringify([
          stockView.plainText(this.data.ownerCode),
          stockView.plainText(this.data.warehouseCode),
          stockView.plainText(this.data.warehouse),
          stockView.plainText(this.data.product),
          stockView.plainText(this.data.appliedKeyword),
        ]);
      },

      labelKey() {
        const filter = stockView.normalizeFilter({ batch: this.data.labelBatch, kg: this.data.labelKg });
        return JSON.stringify([this.scopeKey(), filter.batch, filter.kg]);
      },

      snapshotParams(selection) {
        const filter = stockView.normalizeFilter({ batch: this.data.labelBatch, kg: this.data.labelKg });
        const active = stockView.filterActive(filter);
        const invalid = active && stockView.filterInvalid(filter);
        const input = {
          owner: stockView.plainText(this.data.ownerCode),
          warehouse: stockView.plainText(this.data.warehouse),
          warehouseCode: stockView.plainText(this.data.warehouseCode),
          product: stockView.plainText(this.data.product),
          keyword: stockView.plainText(this.data.appliedKeyword),
        };
        if (selection && selection.ownerCode) input.ownerCode = stockView.plainText(selection.ownerCode);
        if (selection && selection.productCode) input.productCode = stockView.plainText(selection.productCode);
        if (selection && selection.warehouseCode) input.warehouseCode = stockView.plainText(selection.warehouseCode);
        // 列表与明细窄查询都携带当前（合法）标签/件重条件：服务端在同一快照返回 labelMatch 主导已知匹配。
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

      neutralListData() {
        return {
          groups: [],
          groupCountText: '—',
          listHasRows: false,
          overviewAggregatePackagesText: '—',
          overviewAggregateWeightText: '—',
          overviewAggregateProductCountText: '—',
          overviewBucketPiecesText: '—',
          overviewBucketWeightText: '—',
          overviewBucketProductCountText: '—',
          overviewAsOfText: '—',
          overviewView: null,
          aggregateItems: [],
          bucketItems: [],
          aggregateTotal: 0,
          bucketTotal: 0,
          aggregateCount: 0,
          bucketCount: 0,
          page: 1,
          hasMore: false,
          aggregateSummaryPackagesText: '—',
          aggregateSummaryWeightText: '—',
          aggregateSummaryProductCountText: '—',
          bucketSummaryPiecesText: '—',
          bucketSummaryWeightText: '—',
          bucketSummaryProductCountText: '—',
          asOfText: '—',
          snapshotReady: false,
          snapshotComplete: false,
          snapshotVersion: '',
          snapshotBlocked: false,
          snapshotBlockedKind: '',
          snapshotBlockedTitle: '',
          snapshotBlockedText: '',
          searchNotice: '',
        };
      },

      /** 由同一份已校验完整的快照投影商品卡、两层汇总与兼容字段。 */
      buildListPatch(snapshot) {
        this._snapshot = snapshot;
        this._snapshotKey = this.labelKey();
        const groups = stockView.buildGroups(snapshot.aggregate.items, snapshot.buckets.items);
        this._groups = groups;
        const overview = stockView.buildOverview({
          groups,
          complete: true,
          aggregateSummary: snapshot.aggregate.summary,
          bucketSummary: snapshot.buckets.summary,
          asOf: snapshot.asOf,
          warehouseOptions: this.data.warehouseOptions,
          definitions: this._stockFieldDefs || {},
        });
        // 只读显示投影：在副本上把既有展示原文切片；不改变 overview/groups 的服务端口径、顺序与旧字段。
        const display = stockDisplay.buildListDisplay({ overview, groups: overview.groups });
        const compat = presentStockLayers({
          asOf: snapshot.asOf,
          aggregate: {
            items: snapshot.aggregate.items,
            total: snapshot.aggregate.total,
            summary: snapshot.aggregate.summary,
          },
          buckets: {
            items: snapshot.buckets.items,
            total: snapshot.buckets.total,
            summary: snapshot.buckets.summary,
          },
        });
        compat.aggregate.items.forEach((item) => {
          item.sourceLabel = '按包/吨库存';
        });
        compat.buckets.items.forEach((item) => {
          item.sourceLabel = '按件重库存';
        });
        return {
          groups: display.groups,
          overviewView: display.overviewView,
          groupCountText: overview.countText,
          listHasRows: overview.groups.length > 0,
          overviewAggregatePackagesText: overview.summary.aggregate.packagesText,
          overviewAggregateWeightText: overview.summary.aggregate.weightText,
          overviewAggregateProductCountText: overview.summary.aggregate.productCountText,
          overviewBucketPiecesText: overview.summary.buckets.piecesText,
          overviewBucketWeightText: overview.summary.buckets.weightText,
          overviewBucketProductCountText: overview.summary.buckets.productCountText,
          overviewAsOfText: overview.summary.asOfText,
          aggregateItems: compat.aggregate.items,
          bucketItems: compat.buckets.items,
          aggregateTotal: snapshot.aggregate.total,
          bucketTotal: snapshot.buckets.total,
          aggregateCount: snapshot.aggregate.items.length,
          bucketCount: snapshot.buckets.items.length,
          page: 1,
          hasMore: false,
          aggregateSummaryPackagesText: compat.aggregate.summaryPackagesText,
          aggregateSummaryWeightText: compat.aggregate.summaryWeightText,
          aggregateSummaryProductCountText: compat.aggregate.summaryProductCountText,
          bucketSummaryPiecesText: compat.buckets.summaryPiecesText,
          bucketSummaryWeightText: compat.buckets.summaryWeightText,
          bucketSummaryProductCountText: compat.buckets.summaryProductCountText,
          asOfText: compat.asOfText,
          loading: false,
          loadingMore: false,
          error: '',
          snapshotReady: true,
          snapshotComplete: true,
          snapshotVersion: snapshot.snapshotVersion,
          snapshotBlocked: false,
          snapshotBlockedKind: '',
          snapshotBlockedTitle: '',
          snapshotBlockedText: '',
        };
      },

      applySnapshotBlocked(checked) {
        this._snapshot = null;
        this._snapshotKey = '';
        this._groups = [];
        const incomplete = checked.kind === 'incomplete';
        this.setData(
          Object.assign({}, this.neutralListData(), {
            loading: false,
            loadingMore: false,
            error: '',
            labelLoading: false,
            labelError: '',
            labelResult: null,
            labelUnknownOpen: false,
            labelCheckOpen: false,
            snapshotBlocked: true,
            snapshotBlockedKind: incomplete ? 'incomplete' : 'invalid',
            snapshotBlockedTitle: incomplete ? SNAPSHOT_TEXT.blockedTitle : SNAPSHOT_TEXT.invalidTitle,
            snapshotBlockedText: incomplete ? SNAPSHOT_TEXT.blockedText : SNAPSHOT_TEXT.invalidText,
            clearableEmpty: Boolean(this.hasActiveConditions()),
          }),
        );
        this.ensureFilterDirectories();
      },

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
        if (this.data.view === 'detail') {
          if (this._detailSnapshot === snapshot && this._detailGroup) this.rebuildDetail();
          return;
        }
        if (this._snapshot !== snapshot) return;
        const patch = this.buildListPatch(snapshot);
        const filter = stockView.normalizeFilter({ batch: this.data.labelBatch, kg: this.data.labelKg });
        const labelRequested = stockView.filterActive(filter) && !stockView.filterInvalid(filter);
        if (labelRequested && this.data.labelResult) {
          const labelResult = this.buildSnapshotLabelResult(snapshot, filter);
          this.setData(Object.assign({}, patch, { labelResult }));
        } else {
          this.setData(patch);
        }
      },

      applyListFailure(message) {
        this._snapshot = null;
        this._snapshotKey = '';
        this._groups = [];
        this._stockFieldDefs = {};
        this.setData(
          Object.assign({}, this.neutralListData(), {
            loading: false,
            loadingMore: false,
            error: message,
            labelLoading: false,
            labelError: '',
            labelResult: null,
            labelUnknownOpen: false,
            labelCheckOpen: false,
            clearableEmpty: Boolean(this.hasActiveConditions()),
          }),
        );
        wx.showToast({ title: message, icon: 'none' });
      },

      applyLabelFailure(message) {
        this._snapshot = null;
        this._snapshotKey = '';
        this._groups = [];
        this._labelResultKey = '';
        this.setData(
          Object.assign({}, this.neutralListData(), {
            loading: false,
            loadingMore: false,
            error: '',
            labelLoading: false,
            labelError: message,
            labelResult: null,
            labelUnknownOpen: false,
            labelCheckOpen: false,
            clearableEmpty: Boolean(this.hasActiveConditions()),
          }),
        );
      },

      applyLabelBlocked(checked) {
        this._snapshot = null;
        this._snapshotKey = '';
        this._groups = [];
        this._labelResultKey = '';
        const incomplete = checked.kind === 'incomplete';
        this.setData(
          Object.assign({}, this.neutralListData(), {
            loading: false,
            loadingMore: false,
            error: '',
            labelLoading: false,
            labelResult: null,
            labelError: incomplete ? SNAPSHOT_TEXT.labelBlockedText : SNAPSHOT_TEXT.labelInvalidText,
            labelUnknownOpen: false,
            labelCheckOpen: false,
            clearableEmpty: Boolean(this.hasActiveConditions()),
          }),
        );
        this.ensureFilterDirectories();
      },

      applyLabelProblem(problem) {
        this._labelResultKey = '';
        this.setData(
          Object.assign({}, this.neutralListData(), {
            loading: false,
            loadingMore: false,
            error: '',
            labelLoading: false,
            labelResult: null,
            labelError: problem.message,
            labelUnknownOpen: false,
            labelCheckOpen: false,
            clearableEmpty: Boolean(this.hasActiveConditions()),
          }),
        );
      },

      // 列表加载：单请求一致快照；不完整/超限/失败明确拒绝展示，可刷新或缩小范围。
      async load() {
        if (!this.gate) this.gate = createRequestGate();
        const ticket = this.gate.begin();
        this._labelSeq += 1;
        this._labelResultKey = '';
        this._snapshot = null;
        this._snapshotKey = '';
        this._groups = [];
        this._stockFieldDefs = {};
        this.setData(
          Object.assign({}, this.neutralListData(), {
            loading: true,
            loadingMore: false,
            error: '',
            labelLoading: false,
            labelError: '',
            labelResult: null,
            labelUnknownOpen: false,
            labelCheckOpen: false,
            clearableEmpty: Boolean(this.hasActiveConditions()),
          }),
        );
        try {
          const result = await this.requestSnapshot(this.snapshotParams(), 'stock-snapshot');
          if (!this.gate.isCurrent(ticket)) return;
          const searchNotice = normalizeSearchNotice(result && result.searchNotice);
          const checked = stockSnapshot.validateSnapshot(result);
          const filter = stockView.normalizeFilter({ batch: this.data.labelBatch, kg: this.data.labelKg });
          const labelRequested = stockView.filterActive(filter) && !stockView.filterInvalid(filter);
          if (!checked.ok) {
            if (labelRequested) this.applyLabelBlocked(checked);
            else this.applySnapshotBlocked(checked);
            return;
          }
          const snapshot = checked.snapshot;
          // 先合并仓库候选（含同名不同 code 的显示标签），再投影列表 scope/汇总仓库数。
          this.mergeWarehouseNames(snapshot.aggregate.items, snapshot.buckets.items);
          const patch = this.buildListPatch(snapshot);
          this.setData(Object.assign({}, patch, { searchNotice }));
          this.applyOwnerOptions(snapshot.aggregate.items.concat(snapshot.buckets.items));
          if (labelRequested) {
            if (checked.labelProblem) {
              this.applyLabelProblem(checked.labelProblem);
            } else {
              const labelResult = this.buildSnapshotLabelResult(snapshot, filter);
              this._labelResultKey = this.labelKey();
              this.setData({
                labelResult,
                labelError: '',
                labelLoading: false,
                labelUnknownOpen: false,
                labelCheckOpen: false,
              });
            }
          } else {
            this.setData({ labelResult: null, labelError: '', labelLoading: false });
          }
          this.loadStockFieldDefs(snapshot, ticket);
          this.updateFilterMeta();
        } catch (error) {
          if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
          const message = errorText(error);
          const filter = stockView.normalizeFilter({ batch: this.data.labelBatch, kg: this.data.labelKg });
          if (stockView.filterActive(filter) && !stockView.filterInvalid(filter)) {
            this.applyLabelFailure(message);
          } else {
            this.applyListFailure(message);
          }
        } finally {
          if (this.gate.isCurrent(ticket) && typeof wx.stopPullDownRefresh === 'function') {
            wx.stopPullDownRefresh();
          }
        }
      },

      retry() {
        this._labelResultKey = '';
        this.load();
      },

      loadMore() {
        // 兼容旧调用：一致快照不提供逐页追加。
      },

      refreshListView() {
        const snapshot = this._snapshot;
        if (!snapshot) return;
        const patch = this.buildListPatch(snapshot);
        this.setData(patch);
        this.updateFilterMeta();
      },

      // -----------------------------------------------------------------------
      // 商品库存明细（页内视图；只读）：按该货主/商品 + 当前仓库/关键字窄查询一致快照
      // -----------------------------------------------------------------------
      openGroup(event) {
        const dataset = datasetOf(event);
        const index = Number(dataset.index);
        const groups = this._groups || [];
        const group = groups[index];
        if (!group) return;
        this._detailSelection = { ownerCode: group.ownerCode, productCode: group.productCode };
        this._expandedBatch = {};
        this._detailGroup = null;
        this._detailSnapshot = null;
        this.setData({
          view: 'detail',
          detail: null,
          detailDisplay: null,
          detailLoading: true,
          detailError: '',
          detailCheckOpen: false,
          filtersOpen: false,
        });
        this.loadDetail();
      },

      async loadDetail() {
        const selection = this._detailSelection;
        if (!selection) return;
        if (!this.gate) this.gate = createRequestGate();
        const ticket = this.gate.begin();
        const seq = ++this._detailSeq;
        this.setData({ detailLoading: true, detailError: '', detail: null, detailDisplay: null });
        this._stockFieldDefs = {};
        try {
          const params = this.snapshotParams({
            ownerCode: selection.ownerCode,
            productCode: selection.productCode,
          });
          const result = await this.requestSnapshot(params, 'stock-detail');
          if (seq !== this._detailSeq || !this.gate.isCurrent(ticket)) return;
          if (this.data.view !== 'detail' || !this._detailSelection) return;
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
            this._detailGroup = null;
            this._detailSnapshot = null;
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
          this._detailGroup = group;
          this._detailSnapshot = snapshot;
          this.setData({ detailLoading: false, detailError: '' });
          this.rebuildDetail();
          this.loadStockFieldDefs(snapshot, ticket);
        } catch (error) {
          if (isCancelled(error)) return;
          if (seq !== this._detailSeq || !this.gate.isCurrent(ticket)) return;
          this.setData({ detailLoading: false, detail: null, detailDisplay: null, detailError: errorText(error) });
        }
      },

      retryDetail() {
        if (!this._detailSelection) return;
        this.loadDetail();
      },

      closeDetail() {
        this._detailSeq += 1;
        this._detailSelection = null;
        this._detailGroup = null;
        this._detailSnapshot = null;
        this._expandedBatch = {};
        this.setData({
          view: 'list',
          detail: null,
          detailDisplay: null,
          detailLoading: false,
          detailError: '',
          detailCheckOpen: false,
        });
        this._stockFieldDefs = {};
        // 返回列表时重新读取一致快照：明细窄查询之后库存可能已变化，避免把新旧时点混在一起。
        this._snapshot = null;
        this._snapshotKey = '';
        this._groups = [];
        if (this.data.labelActive && !this.data.labelInvalid) {
          this._labelResultKey = '';
          this.runLabelSearch();
        } else {
          this._labelSeq += 1;
          this._labelResultKey = '';
          this.setData({ labelResult: null, labelError: '' });
          this.load();
        }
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
        this._labelResultKey = '';
        this.setData({
          labelBatch: '',
          labelKg: '',
          labelResult: null,
          labelError: '',
          labelLoading: false,
          labelActive: false,
          labelInvalid: false,
          labelCaption: '',
          labelInvalidText: '',
          labelUnknownOpen: false,
          labelCheckOpen: false,
        });
        if (this.data.view === 'detail') {
          this.rebuildDetail();
          return;
        }
        if (!this._snapshot) {
          this.load();
          return;
        }
        this.refreshListView();
      },

      // -----------------------------------------------------------------------
      // 按标签找货（同一快照内服务端 labelMatch 与两层行/汇总；不再额外扫描 /stock/buckets）
      // -----------------------------------------------------------------------
      openLabelDialog() {
        this.setData({
          labelDialogOpen: true,
          labelDraftBatch: this.data.labelBatch || '',
          labelDraftKg: String(this.data.labelKg === undefined || this.data.labelKg === null ? '' : this.data.labelKg),
          labelDialogError: '',
        });
      },

      closeLabelDialog() {
        this.setData({ labelDialogOpen: false, labelDialogError: '' });
      },

      labelDraftBatchChanged(event) {
        this.setData({ labelDraftBatch: String(eventValue(event) || ''), labelDialogError: '' });
      },

      labelDraftKgChanged(event) {
        this.setData({ labelDraftKg: String(eventValue(event) || ''), labelDialogError: '' });
      },

      async submitLabelFind() {
        if (this.data.labelLoading) return;
        const batch = stockView.plainText(this.data.labelDraftBatch);
        const rawKg = this.data.labelDraftKg;
        const kg = String(rawKg === undefined || rawKg === null ? '' : rawKg).trim();
        const grams = stockView.parseWeightKg(kg);
        if (Number.isNaN(grams)) {
          this.setData({ labelDialogError: stockView.LABEL_WEIGHT_INVALID_TEXT });
          return;
        }
        if (!batch && grams === null) {
          this.setData({ labelDialogError: stockView.LABEL_REQUIRED_TEXT });
          return;
        }
        this._labelResultKey = '';
        this.setData({
          labelDialogOpen: false,
          labelDialogError: '',
          labelBatch: batch,
          labelKg: kg,
          labelResult: null,
          labelError: '',
          labelUnknownOpen: false,
          labelCheckOpen: false,
          detailCheckOpen: false,
        });
        this.syncLabelMeta();
        if (this.data.view === 'detail') {
          this.rebuildDetail();
          return;
        }
        await this.runLabelSearch();
      },

      buildSnapshotLabelResult(snapshot, filter) {
        const groups = this._groups || stockView.buildGroups(snapshot.aggregate.items, snapshot.buckets.items);
        const labelMatch = snapshot.labelMatch;
        if (stockSnapshot.useServerLabelMatch(filter, labelMatch)) {
          const knownRows = labelMatch.items.map((row) => stockView.canonicalBucketRow(row));
          return stockView.buildLabelResult({
            groups,
            filter,
            knownRows,
            knownSummary: labelMatch.summary,
            bucketSummary: snapshot.buckets.summary,
            aggregateSummary: snapshot.aggregate.summary,
            warehouseOptions: this.data.warehouseOptions,
            definitions: this._stockFieldDefs || {},
          });
        }
        return stockView.buildLabelResult({
          groups,
          filter,
          bucketSummary: snapshot.buckets.summary,
          aggregateSummary: snapshot.aggregate.summary,
          warehouseOptions: this.data.warehouseOptions,
          definitions: this._stockFieldDefs || {},
        });
      },

      async runLabelSearch() {
        const filter = stockView.normalizeFilter({ batch: this.data.labelBatch, kg: this.data.labelKg });
        if (!stockView.filterActive(filter) || stockView.filterInvalid(filter)) {
          if (this.data.view === 'detail') {
            this.rebuildDetail();
            return;
          }
          this.setData({ labelResult: null, labelLoading: false, labelError: '' });
          return;
        }
        if (this.data.view === 'detail') {
          this.rebuildDetail();
          return;
        }
        const labelKey = this.labelKey();
        if (this._labelResultKey === labelKey && this.data.labelResult) {
          this.setData({ labelLoading: false, labelError: '' });
          return;
        }
        if (!this.gate) this.gate = createRequestGate();
        const ticket = this.gate.begin();
        const seq = ++this._labelSeq;
        this._snapshot = null;
        this._snapshotKey = '';
        this._groups = [];
        this._stockFieldDefs = {};
        this.setData(
          Object.assign({}, this.neutralListData(), {
            loading: false,
            loadingMore: false,
            error: '',
            labelLoading: true,
            labelError: '',
            labelResult: null,
            labelUnknownOpen: false,
            labelCheckOpen: false,
            clearableEmpty: Boolean(this.hasActiveConditions()),
          }),
        );
        try {
          const result = await this.requestSnapshot(this.snapshotParams(), 'stock-label');
          if (seq !== this._labelSeq || !this.gate.isCurrent(ticket)) return;
          const searchNotice = normalizeSearchNotice(result && result.searchNotice);
          const checked = stockSnapshot.validateSnapshot(result);
          if (!checked.ok) {
            this.applyLabelBlocked(checked);
            return;
          }
          const snapshot = checked.snapshot;
          this.mergeWarehouseNames(snapshot.aggregate.items, snapshot.buckets.items);
          const patch = this.buildListPatch(snapshot);
          if (checked.labelProblem) {
            this.applyLabelProblem(checked.labelProblem);
            return;
          }
          const labelResult = this.buildSnapshotLabelResult(snapshot, filter);
          this._labelResultKey = this.labelKey();
          this.setData(
            Object.assign({}, patch, {
              searchNotice,
              labelResult,
              labelError: '',
              labelLoading: false,
              labelUnknownOpen: false,
              labelCheckOpen: false,
            }),
          );
          this.applyOwnerOptions(snapshot.aggregate.items.concat(snapshot.buckets.items));
          this.loadStockFieldDefs(snapshot, ticket);
          this.updateFilterMeta();
        } catch (error) {
          if (isCancelled(error)) {
            if (seq === this._labelSeq) this.setData({ labelLoading: false });
            return;
          }
          if (seq !== this._labelSeq || !this.gate.isCurrent(ticket)) return;
          this.applyLabelFailure(errorText(error));
        }
      },

      retryLabelSearch() {
        this._labelResultKey = '';
        return this.runLabelSearch();
      },

      toggleLabelUnknown() {
        this.setData({ labelUnknownOpen: !this.data.labelUnknownOpen });
      },

      toggleLabelCheck() {
        this.setData({ labelCheckOpen: !this.data.labelCheckOpen });
      },

      _resetLabelState() {
        this._labelSeq += 1;
        this._labelResultKey = '';
        this._expandedBatch = {};
        this.setData({
          labelBatch: '',
          labelKg: '',
          labelDraftBatch: '',
          labelDraftKg: '',
          labelDialogOpen: false,
          labelDialogError: '',
          labelActive: false,
          labelInvalid: false,
          labelCaption: '',
          labelInvalidText: '',
          labelLoading: false,
          labelError: '',
          labelResult: null,
          labelUnknownOpen: false,
          labelCheckOpen: false,
          detailCheckOpen: false,
        });
      },
    },
    createCatalogMethods('cat'),
  ),
);

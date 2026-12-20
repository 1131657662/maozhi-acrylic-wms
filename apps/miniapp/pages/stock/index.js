const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { getToken } = require('../../utils/session');
const { presentStockLayers } = require('../../utils/present');
const { mergeOwnerOptions, ownerNames } = require('../../utils/owner-directory');
const stockView = require('../../utils/stock-view');
const {
  initialCatalogState,
  ensureCatalogInternals,
  invalidateCatalog,
  createCatalogMethods,
} = require('../../utils/catalog-panel');

function datasetOf(event) {
  return event && event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset : {};
}

Page(
  Object.assign(
    {
      data: Object.assign(
        {
          // 既有双层字段（保留兼容：分列展示、服务端口径摘要；新视图在同一份返回上投影）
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

          // 商品卡与两层服务端汇总
          view: 'list',
          groups: [],
          groupCountText: '0 项商品 · 0 个仓库',
          listHasRows: false,
          overviewAggregatePackagesText: '0 包',
          overviewAggregateWeightText: '0.0000 吨',
          overviewAggregateProductCountText: '0 个商品',
          overviewBucketPiecesText: '0 件',
          overviewBucketWeightText: '0.0000 吨',
          overviewBucketProductCountText: '0 个商品',
          overviewAsOfText: '—',
          snapshotComplete: false,
          clearableEmpty: false,

          // 商品库存明细（页内）
          detail: null,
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
        this._ownerDirectoryRequested = false;
        this._ownerPage = 1;
        this._ownerLoaded = 0;
        this._ownerHasMore = false;
        this._warehouseRequested = false;
        this._raw = { aggregate: [], buckets: [] };
        this._groups = [];
        this._summary = null;
        this._snapshot = null;
        this._snapshotScope = '';
        this._snapshotPromise = null;
        this._snapshotLoadingScope = '';
        this._snapshotSeq = 0;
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
          this._detailSelection = null;
          this._detailGroup = null;
          this._expandedBatch = {};
          this.setData({
            view: 'list',
            detail: null,
            detailLoading: false,
            detailError: '',
            detailCheckOpen: false,
          });
        }
        this.prefetchOwners();
        this.prefetchWarehouses();
        this.load(true);
      },

      onUnload() {
        this._snapshotSeq += 1;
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
          this._detailSelection = null;
          this._detailGroup = null;
          this._expandedBatch = {};
          this.setData({
            view: 'list',
            detail: null,
            detailLoading: false,
            detailError: '',
            detailCheckOpen: false,
          });
        }
        this.load(true);
      },

      onReachBottom() {
        if (this.data.tab !== 'inventory' || this.data.view !== 'list') return;
        if (this.data.hasMore && !this.data.loading && !this.data.loadingMore) this.load(false);
      },

      // -----------------------------------------------------------------------
      // 货主候选（沿用既有库存读取分页补充；不把双层库存列表当作货主名录）
      // -----------------------------------------------------------------------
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
      // 仓库候选（按仓双层只读汇总：服务端返回有库存的仓库名称，仅用于筛选）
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
            this.applyWarehouseOptions(result.warehouses.map((item) => item && item.warehouseName));
          } else {
            this._warehouseRequested = false;
          }
        } catch (error) {
          this._warehouseRequested = false;
        }
      },

      applyWarehouseOptions(names) {
        const list = [];
        (names || []).forEach((name) => {
          const value = stockView.plainText(name);
          if (value && list.indexOf(value) < 0) list.push(value);
        });
        const current = stockView.plainText(this.data.warehouse);
        let warehouseIndex = 0;
        let warehouseDisplayName = current || '全部仓库';
        const found = list.indexOf(current);
        if (found >= 0) {
          warehouseIndex = found + 1;
          warehouseDisplayName = list[found];
        }
        this.setData({
          warehouseOptions: list.map((name) => ({ name })),
          warehouseNames: ['全部仓库'].concat(list),
          warehouseIndex,
          warehouseDisplayName,
        });
      },

      mergeWarehouseNames(aggregateRows, bucketRows) {
        const names = (this.data.warehouseOptions || []).map((item) => item.name);
        let changed = false;
        (aggregateRows || []).concat(bucketRows || []).forEach((row) => {
          const name = stockView.plainText(row && row.warehouseName);
          if (name && names.indexOf(name) < 0) {
            names.push(name);
            changed = true;
          }
        });
        if (changed) this.applyWarehouseOptions(names);
      },

      // -----------------------------------------------------------------------
      // 筛选与搜索（关键字/货主/仓库；两层同一筛选同时重查）
      // -----------------------------------------------------------------------
      filterLabelWith(values) {
        const count = [values.ownerCode, values.warehouse, values.product, values.keyword].filter(
          (value) => String(value || '').trim() !== '',
        ).length;
        return count > 0 ? `更多筛选（${count}）` : '更多筛选';
      },

      updateFilterMeta(patch) {
        const next = Object.assign(
          {
            ownerCode: this.data.ownerCode,
            warehouse: this.data.warehouse,
            product: this.data.product,
            keyword: this.data.keyword,
          },
          patch || {},
        );
        const count = [next.ownerCode, next.warehouse, next.product, next.keyword].filter(
          (value) => String(value || '').trim() !== '',
        ).length;
        const parts = [];
        if (next.ownerCode) {
          const option = (this.data.ownerOptions || []).find((item) => item.code === next.ownerCode);
          parts.push(option ? option.name : '已选货主');
        }
        if (String(next.warehouse || '').trim()) parts.push(String(next.warehouse).trim());
        if (String(next.product || '').trim()) parts.push(String(next.product).trim());
        if (String(next.keyword || '').trim()) parts.push(String(next.keyword).trim());
        this.setData({
          filterButtonText: count > 0 ? `筛选 ${count}` : '筛选',
          activeFilterCount: count,
          appliedFilterText: parts.join(' · '),
          filterLabel: this.filterLabelWith(next),
          clearableEmpty: Boolean(this.hasActiveConditions()),
        });
      },

      hasActiveConditions() {
        return Boolean(
          stockView.plainText(this.data.ownerCode) ||
            stockView.plainText(this.data.warehouse) ||
            stockView.plainText(this.data.product) ||
            stockView.plainText(this.data.keyword) ||
            this.data.labelActive,
        );
      },

      toggleFilters() {
        this.setData({ filtersOpen: !this.data.filtersOpen });
      },

      warehouseChanged(event) {
        const value = String(eventValue(event) || '');
        const options = this.data.warehouseOptions || [];
        const found = options.findIndex((item) => item.name === value);
        this.setData({
          warehouse: value,
          warehouseIndex: found >= 0 ? found + 1 : 0,
          warehouseDisplayName: found >= 0 ? options[found].name : value || '全部仓库',
        });
        this.updateFilterMeta({ warehouse: value });
      },

      productChanged(event) {
        const value = String(eventValue(event) || '');
        this.setData({ product: value });
        this.updateFilterMeta({ product: value });
      },

      keywordChanged(event) {
        const value = String(eventValue(event) || '');
        this.setData({ keyword: value });
        this.updateFilterMeta({ keyword: value });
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
        this.load(true);
      },

      warehousePicked(event) {
        const index = Number(eventValue(event)) || 0;
        const option = index > 0 ? this.data.warehouseOptions[index - 1] : null;
        const warehouse = option ? option.name : '';
        this.setData({
          warehouse,
          warehouseIndex: option ? index : 0,
          warehouseDisplayName: option ? option.name : '全部仓库',
          filtersOpen: false,
        });
        this.updateFilterMeta({ warehouse });
        this.load(true);
      },

      applyFilters() {
        this.setData({ filtersOpen: false });
        this.updateFilterMeta();
        this.load(true);
      },

      searchNow() {
        this._labelResultKey = '';
        this.load(true);
      },

      clearSearch() {
        this.setData({ keyword: '' });
        this.updateFilterMeta({ keyword: '' });
        this._labelResultKey = '';
        this.load(true);
      },

      resetFilters() {
        this._resetLabelState();
        this.setData({
          warehouse: '',
          product: '',
          keyword: '',
          ownerIndex: 0,
          ownerCode: '',
          ownerDisplayName: '全部货主',
          warehouseIndex: 0,
          warehouseDisplayName: '全部仓库',
          filtersOpen: false,
        });
        this.updateFilterMeta();
        this.load(true);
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

      scopeKey() {
        return JSON.stringify([
          stockView.plainText(this.data.ownerCode),
          stockView.plainText(this.data.warehouse),
          stockView.plainText(this.data.product),
          stockView.plainText(this.data.keyword),
        ]);
      },

      // -----------------------------------------------------------------------
      // 双层库存列表加载（两层同一筛选、各自分页/汇总，不混层相加）
      // -----------------------------------------------------------------------
      async load(reset) {
        if (!this.gate) this.gate = createRequestGate();
        const page = reset ? 1 : this.data.page || 1;
        if (!reset && (this.data.loading || this.data.loadingMore || !this.data.hasMore)) return;
        const ticket = this.gate.begin();
        if (reset) {
          this._raw = { aggregate: [], buckets: [] };
          this._snapshot = null;
          this._snapshotScope = '';
          this._snapshotPromise = null;
          this._snapshotLoadingScope = '';
          this._snapshotSeq += 1;
          this._labelSeq += 1;
          this._labelResultKey = '';
          this.setData({
            loading: true,
            loadingMore: false,
            error: '',
            labelResult: null,
            labelError: '',
            labelLoading: false,
          });
        } else {
          this.setData({ loadingMore: true, error: '' });
        }
        try {
          const result = await api.listMiniappStock(this.buildQuery(page), { taskKey: 'stock-list' });
          if (!this.gate.isCurrent(ticket)) return;
          if (!stockView.isLayersResponse(result)) {
            throw createAppError('INVALID_RESPONSE', '库存读取异常，请重试');
          }
          const view = presentStockLayers(result);
          // 兼容字段由共享 present 投影；其中旧来源说明的内部用词不进入页面展示（新界面只渲染 stock-view 投影）
          view.aggregate.items.forEach((item) => {
            item.sourceLabel = '按包/吨库存';
          });
          view.buckets.items.forEach((item) => {
            item.sourceLabel = '按件重库存';
          });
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
          const added =
            aggregateItems.length - prevAggregate.length + (bucketItems.length - prevBuckets.length);
          const hasMore =
            added > 0 &&
            (aggregateItems.length < view.aggregate.total || bucketItems.length < view.buckets.total);
          stockView.appendUniqueRows(this._raw.aggregate, result.aggregate.items, 'aggregate');
          stockView.appendUniqueRows(this._raw.buckets, result.buckets.items, 'bucket');
          this._summary = {
            asOf: result.asOf,
            aggregate: result.aggregate.summary,
            buckets: result.buckets.summary,
          };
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
          this.mergeWarehouseNames(this._raw.aggregate, this._raw.buckets);
          this.refreshListView();
          this.updateFilterMeta();
          if (this.data.labelActive && !this.data.labelInvalid) this.runLabelSearch();
        } catch (error) {
          if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
          const message = errorText(error);
          this.setData({ error: message, loading: false, loadingMore: false });
          wx.showToast({ title: message, icon: 'none' });
        } finally {
          if (this.gate.isCurrent(ticket) && typeof wx.stopPullDownRefresh === 'function') {
            wx.stopPullDownRefresh();
          }
        }
      },

      retry() {
        this.load(true);
      },

      loadMore() {
        if (!this.data.hasMore || this.data.loading || this.data.loadingMore) return;
        this.load(false);
      },

      // -----------------------------------------------------------------------
      // 全量快照：按标签找货 / 打开商品明细时，翻页拉完当前筛选的两层（pageSize 100，按 total 判断）
      // -----------------------------------------------------------------------
      ensureSnapshot() {
        const scopeKey = this.scopeKey();
        if (this._snapshot && this._snapshotScope === scopeKey) {
          return Promise.resolve(this._snapshot);
        }
        if (this._snapshotPromise && this._snapshotLoadingScope === scopeKey) {
          return this._snapshotPromise;
        }
        const seq = ++this._snapshotSeq;
        const base = this.buildQuery(1);
        const self = this;
        const promise = (async () => {
          const aggregateRows = [];
          const bucketRows = [];
          let totalA = 0;
          let totalB = 0;
          let summaryA = {};
          let summaryB = {};
          let asOf = '';
          let complete = false;
          for (let page = 1; page <= stockView.STOCK_VIEW.maxSnapshotPages; page += 1) {
            const result = await api.listMiniappStock(
              Object.assign({}, base, { page, pageSize: stockView.STOCK_VIEW.snapshotPageSize }),
              { taskKey: 'stock-snapshot' },
            );
            if (!stockView.isLayersResponse(result)) {
              throw createAppError('INVALID_RESPONSE', '库存读取异常，请重试');
            }
            asOf = result.asOf;
            totalA = result.aggregate.total;
            totalB = result.buckets.total;
            summaryA = result.aggregate.summary;
            summaryB = result.buckets.summary;
            stockView.appendUniqueRows(aggregateRows, result.aggregate.items, 'aggregate');
            stockView.appendUniqueRows(bucketRows, result.buckets.items, 'bucket');
            if (aggregateRows.length >= totalA && bucketRows.length >= totalB) {
              complete = true;
              break;
            }
            if (result.aggregate.items.length === 0 && result.buckets.items.length === 0) break;
          }
          if (seq !== self._snapshotSeq) {
            throw createAppError('REQUEST_CANCELLED', '请求已取消');
          }
          const snapshot = {
            scopeKey,
            rows: { aggregate: aggregateRows, buckets: bucketRows },
            complete,
            summaryObj: { asOf, aggregate: summaryA, buckets: summaryB },
            totals: { aggregate: totalA, buckets: totalB },
          };
          if (seq === self._snapshotSeq) {
            self._snapshot = snapshot;
            self._snapshotScope = scopeKey;
          }
          return snapshot;
        })();
        this._snapshotPromise = promise;
        this._snapshotLoadingScope = scopeKey;
        const clear = () => {
          if (this._snapshotPromise === promise) {
            this._snapshotPromise = null;
            this._snapshotLoadingScope = '';
          }
        };
        promise.then(clear, clear);
        return promise;
      },

      refreshListView() {
        const scopeKey = this.scopeKey();
        let rows = this._raw || { aggregate: [], buckets: [] };
        const loadedComplete =
          this.data.aggregateCount >= this.data.aggregateTotal &&
          this.data.bucketCount >= this.data.bucketTotal &&
          (this.data.aggregateTotal > 0 || this.data.bucketTotal > 0 || this.data.aggregateCount === 0);
        let complete = loadedComplete;
        let summary = this._summary || { asOf: '', aggregate: {}, buckets: {} };
        if (this._snapshot && this._snapshotScope === scopeKey) {
          rows = this._snapshot.rows;
          complete = Boolean(this._snapshot.complete) || loadedComplete;
          summary = this._snapshot.summaryObj || summary;
        }
        const groups = stockView.buildGroups(rows.aggregate, rows.buckets);
        this._groups = groups;
        const overview = stockView.buildOverview({
          groups,
          complete,
          aggregateSummary: summary.aggregate || {},
          bucketSummary: summary.buckets || {},
          asOf: summary.asOf,
        });
        const data = {
          groups: overview.groups,
          groupCountText: overview.countText,
          listHasRows: groups.length > 0,
          overviewAggregatePackagesText: overview.summary.aggregate.packagesText,
          overviewAggregateWeightText: overview.summary.aggregate.weightText,
          overviewAggregateProductCountText: overview.summary.aggregate.productCountText,
          overviewBucketPiecesText: overview.summary.buckets.piecesText,
          overviewBucketWeightText: overview.summary.buckets.weightText,
          overviewBucketProductCountText: overview.summary.buckets.productCountText,
          overviewAsOfText: overview.summary.asOfText,
          snapshotComplete: complete,
          clearableEmpty: Boolean(this.hasActiveConditions()),
        };
        if (complete) data.hasMore = false;
        this.setData(data);
      },

      // -----------------------------------------------------------------------
      // 商品库存明细（页内视图；只读）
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
        this.setData({
          view: 'detail',
          detail: null,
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
        this.setData({ detailLoading: true, detailError: '' });
        try {
          const snapshot = await this.ensureSnapshot();
          if (this.data.view !== 'detail' || !this._detailSelection) return;
          if (
            this._detailSelection.ownerCode !== selection.ownerCode ||
            this._detailSelection.productCode !== selection.productCode
          ) {
            return;
          }
          if (!snapshot.complete) {
            this.setData({
              detailLoading: false,
              detailError: '当前筛选范围库存明细较多，请先按货主或仓库缩小范围后再查看明细。',
            });
            return;
          }
          this._groups = stockView.buildGroups(snapshot.rows.aggregate, snapshot.rows.buckets);
          const group = this._groups.find(
            (item) => item.ownerCode === selection.ownerCode && item.productCode === selection.productCode,
          );
          if (!group) {
            this.setData({
              detailLoading: false,
              detailError: '当前筛选范围内已无该商品库存，请返回列表刷新。',
            });
            return;
          }
          this._detailGroup = group;
          this.setData({ detailLoading: false, detailError: '' });
          this.refreshListView();
          this.rebuildDetail();
        } catch (error) {
          if (isCancelled(error)) return;
          this.setData({ detailLoading: false, detailError: errorText(error) });
        }
      },

      retryDetail() {
        if (!this._detailSelection) return;
        this.loadDetail();
      },

      closeDetail() {
        this._detailSelection = null;
        this._detailGroup = null;
        this._expandedBatch = {};
        this.setData({
          view: 'list',
          detail: null,
          detailLoading: false,
          detailError: '',
          detailCheckOpen: false,
        });
        this.refreshListView();
        if (this.data.labelActive && !this.data.labelInvalid) this.runLabelSearch();
        else this.setData({ labelResult: null, labelError: '' });
      },

      syncLabelMeta() {
        const filter = stockView.normalizeFilter({ batch: this.data.labelBatch, kg: this.data.labelKg });
        const active = stockView.filterActive(filter);
        const invalid = active && stockView.filterInvalid(filter);
        this.setData({
          labelActive: active,
          labelInvalid: invalid,
          labelCaption: active ? stockView.filterCaption(filter) : '',
          labelInvalidText: invalid ? stockView.INVALID_WEIGHT_TEXT : '',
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
          { expandedKeys: this._expandedBatch },
        );
        this.setData({ detail });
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
        });
        if (this.data.view === 'detail') this.rebuildDetail();
        else this.refreshListView();
      },

      // -----------------------------------------------------------------------
      // 按标签找货（批号或等级 + 单包件重组合；已知匹配走 /stock/buckets?hasStock=1）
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
        this.refreshListView();
        await this.runLabelSearch();
      },

      async fetchKnownRows(filter, grams, labelText) {
        const base = {
          hasStock: '1',
          label: labelText || undefined,
          pieceWeightGrams: grams !== null && !Number.isNaN(grams) ? grams : undefined,
          owner: this.data.ownerCode || undefined,
          warehouse: stockView.plainText(this.data.warehouse) || undefined,
          product: stockView.plainText(this.data.product) || undefined,
        };
        const rows = [];
        let total = 0;
        let summary = null;
        for (let page = 1; page <= stockView.STOCK_VIEW.maxLabelPages; page += 1) {
          const result = await api.listStockBuckets(
            Object.assign({}, base, { page, pageSize: stockView.STOCK_VIEW.labelPageSize }),
            { taskKey: 'stock-label' },
          );
          if (!result || !Array.isArray(result.items)) {
            throw createAppError('INVALID_RESPONSE', '库存明细读取异常，请重试');
          }
          total = typeof result.total === 'number' ? result.total : rows.length + result.items.length;
          if (result.summary && typeof result.summary.pieces === 'number') {
            summary = { pieces: result.summary.pieces, weightGrams: result.summary.weightGrams };
          }
          stockView.appendUniqueRows(
            rows,
            result.items.map((row) => stockView.canonicalBucketRow(row)),
            'bucket',
          );
          if (rows.length >= total) break;
          if (result.items.length === 0) break;
        }
        if (rows.length < total) {
          throw createAppError(
            'INSUFFICIENT_SCOPE',
            '匹配库存明细较多，请先按货主或仓库缩小范围后再按标签找货。',
          );
        }
        return { rows, summary };
      },

      async runLabelSearch() {
        const filter = stockView.normalizeFilter({ batch: this.data.labelBatch, kg: this.data.labelKg });
        if (!stockView.filterActive(filter) || stockView.filterInvalid(filter)) {
          this.setData({ labelResult: null, labelLoading: false, labelError: '' });
          return;
        }
        const scopeKey = this.scopeKey();
        const seq = ++this._labelSeq;
        const labelKey = JSON.stringify([scopeKey, filter.batch, filter.kg]);
        if (this._labelResultKey === labelKey && this.data.labelResult) {
          this.setData({ labelLoading: false, labelError: '' });
          return;
        }
        this.setData({ labelLoading: true, labelError: '' });
        try {
          const snapshot = await this.ensureSnapshot();
          if (seq !== this._labelSeq || scopeKey !== this.scopeKey()) return;
          if (!snapshot.complete) {
            throw createAppError(
              'INSUFFICIENT_SCOPE',
              '当前筛选范围库存明细较多，请先按货主或仓库缩小范围后再按标签找货。',
            );
          }
          const keyword = stockView.plainText(this.data.keyword);
          const productText = stockView.plainText(this.data.product);
          const grams = stockView.parseWeightKg(filter.kg);
          const labelText = stockView.serverLabelText(filter.batch);
          const singleTermBatch = !labelText || !/\s/.test(labelText);
          let knownRows = null;
          let knownSummary = null;
          if (!keyword && !productText && singleTermBatch) {
            const known = await this.fetchKnownRows(filter, grams, labelText);
            knownRows = known.rows;
            knownSummary = known.summary;
            if (seq !== this._labelSeq || scopeKey !== this.scopeKey()) return;
          }
          const groups = stockView.buildGroups(snapshot.rows.aggregate, snapshot.rows.buckets);
          const result = stockView.buildLabelResult({
            groups,
            filter,
            knownRows,
            knownSummary,
            bucketSummary: snapshot.summaryObj.buckets,
            aggregateSummary: snapshot.summaryObj.aggregate,
          });
          if (seq !== this._labelSeq || scopeKey !== this.scopeKey()) return;
          this._labelResultKey = labelKey;
          this._groups = groups;
          this.setData({ labelResult: result, labelLoading: false, labelError: '' });
          this.refreshListView();
        } catch (error) {
          if (isCancelled(error)) {
            if (seq === this._labelSeq) this.setData({ labelLoading: false });
            return;
          }
          if (seq !== this._labelSeq) return;
          this.setData({ labelLoading: false, labelError: errorText(error), labelResult: null });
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

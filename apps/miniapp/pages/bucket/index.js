const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled, isOutcomeUnknown } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { formatKg, formatTonnesText, formatDateTime } = require('../../utils/format');
const { entryMethodLabel, orderStatusLabel, orderStatusTone } = require('../../utils/labels');
const {
  loadActiveDefinitions,
  beginFieldLoad,
  isFieldLoadCurrent,
  invalidateFieldLoads,
} = require('../../utils/custom-definitions');
const {
  buildCustomFieldRows,
  buildContextLineFieldRows,
  fieldContextLineTypes,
  hasAnyCustomFieldValue,
} = require('../../utils/custom-display');
const { loadDocumentFieldContext } = require('../../utils/field-context');
const { matchesBucketCandidateLocalSearch } = require('../../utils/local-search');
const workClient = require('../../utils/work-client');
const { getPendingAction } = require('../../utils/pending-action');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const { describePendingAction } = require('../../utils/work-recovery');
const pendingRelease = require('../../utils/pending-release');
const { presentBucketOptions } = require('../../utils/present');
const { pendingView } = require('../../utils/barcode-entry');
const { getSessionMeta } = require('../../utils/session');
const bucketView = require('../../utils/bucket-view');
const {
  presentOpsHeader,
  presentLineProgress,
  currentSessionItems,
} = require('../../utils/ops-present');
const {
  activeTripFromWorkList,
  freezeWorkContext,
  frozenMatchesActiveTrip,
  frozenIdentitiesDiffer,
  overlayFrozenSession,
  presentSiteContext,
  presentFrozenSiteContext,
  describeContextChange,
  sourceNavigationQuery,
} = require('../../utils/work-context');
const contextSync = require('../../utils/context-sync');

function emptyTotalEditor() {
  return {
    show: false,
    key: '',
    batchNoText: '',
    gradeText: '',
    pieceWeightText: '',
    maxPieces: 0,
    value: '',
    error: '',
  };
}

function emptySwitchSheet() {
  return { show: false };
}

function currentActor() {
  const meta = getSessionMeta();
  return meta && typeof meta.username === 'string' ? meta.username : '';
}

function sameBucketDraft(draft, lineId, bucket, quantity) {
  if (!draft || !draft.body || draft.body.entryMethod !== 'select') return false;
  const body = draft.body;
  const target = body.bucket || {};
  return (
    body.lineId === lineId &&
    Number(body.pieceCount) === Number(quantity) &&
    Number(body.unitWeightGrams) === Number(bucket.pieceWeightGrams) &&
    (target.batchId || null) === (bucket.batchId || null) &&
    (target.grade === null || target.grade === undefined ? null : String(target.grade)) ===
      (bucket.grade === null || bucket.grade === undefined ? null : String(bucket.grade)) &&
    Number(target.pieceWeightGrams) === Number(bucket.pieceWeightGrams)
  );
}

Page({
  data: {
    orderId: '',
    lineId: '',
    replaceItemId: '',
    replaceSessionId: '',
    replaceMode: false,
    context: null,
    progress: null,
    buckets: [],
    groups: [],
    searchKeyword: '',
    emptyText: '',
    loading: false,
    error: '',
    selectedKey: '',
    selectedBucket: null,
    selectedSummary: null,
    selectedQuantity: 1,
    totalEditor: emptyTotalEditor(),
    submitting: false,
    rowBusyKey: '',
    completed: false,
    actionError: '',
    actionErrorCode: '',
    unknown: false,
    result: null,
    pendingNotice: null,
    contextChanged: '',
    latestSite: null,
    hasOtherSameVehicle: false,
    switchCandidates: [],
    switchSheet: emptySwitchSheet(),
    replaceSource: null,
  },

  onLoad(options) {
    const orderId = options && options.orderId ? decodeURIComponent(options.orderId) : '';
    const lineId = options && options.lineId ? decodeURIComponent(options.lineId) : '';
    const replaceItemId = options && options.replaceItemId ? decodeURIComponent(options.replaceItemId) : '';
    const replaceSessionId = options && options.sessionId ? decodeURIComponent(options.sessionId) : '';
    this._expanded = {};
    this._expandedInitialized = false;
    this._bucketFieldDefs = {};
    this._bucketSearchIndex = new Map();
    this.setData(
      Object.assign(
        { orderId, lineId, replaceItemId, replaceSessionId, replaceMode: Boolean(replaceItemId) },
        pendingView(),
      ),
    );
    if (!orderId || !lineId) {
      this.setData({ error: '缺少原行引用，请返回发货详情重新选择原行' });
      return;
    }
    if (replaceItemId && !replaceSessionId) {
      this.setData({ error: '缺少原趟记录引用，请返回本行记录重新操作' });
      return;
    }
    this.load(false);
  },

  onShow() {
    if (!this.data.orderId) return;
    this.setData(pendingView());
    if (this._refreshOnShow && this.data.context && !this.data.loading) {
      this._refreshOnShow = false;
      this.load(true);
    }
  },

  onUnload() {
    invalidateFieldLoads(this);
  },

  retry() {
    this.load(false);
  },

  initExpanded() {
    if (!this._expanded) this._expanded = {};
    const groups = this._allGroups || [];
    groups.forEach((group) => {
      if (this._expanded[group.key] === undefined) this._expanded[group.key] = group.selectedPieces > 0;
    });
    if (!this._expandedInitialized && groups.length) {
      this._expandedInitialized = true;
      const anyOpen = groups.some((group) => this._expanded[group.key] === true);
      if (!anyOpen) this._expanded[groups[0].key] = true;
    }
  },

  /**
   * 只保留当前趟的项：选件重已选/差额只认当前单/当前趟/当前原行。
   * 非 frozen 时必须 activeTrip 存在且 session 匹配活动趟；否则旧趟 items 不计入
   * 已选数字/本行已记（Web 部分确认后 activeTrip=null、latest session closed 即为该情形）。
   * frozen 恢复场景沿用冻结作业次（R4 原逻辑）。
   */
  scopeListToSession(list) {
    if (!list || !Array.isArray(list.items)) return list;
    return Object.assign({}, list, {
      items: currentSessionItems(list, this._frozen),
    });
  },

  refreshGroups() {
    const keyword = String(this.data.searchKeyword || '');
    const searching = Boolean(keyword.trim());
    const filtered = bucketView.filterGroups(
      this._allGroups || [],
      keyword,
      (group, row) => this.matchesBucketLocalSearch(row, keyword),
    );
    const groups = filtered.map((group) => {
      const expanded = searching ? this._expanded[group.key] !== false : this._expanded[group.key] === true;
      return Object.assign({}, group, { expanded });
    });
    const buckets = [];
    (this._allGroups || []).forEach((group) => {
      group.rows.forEach((row) => buckets.push(row));
    });
    this.setData({ groups, buckets });
  },

  /** 同车候选：按车号读全部页（服务端总数口径），严格匹配车号并排除当前单；D-04 不增加已记数。 */
  loadSameVehicle(vehicleNo) {
    const vehicle = typeof vehicleNo === 'string' ? vehicleNo.trim() : '';
    if (!vehicle || vehicle === '车号待确认' || this.data.replaceMode) {
      this.setData({ hasOtherSameVehicle: false, switchCandidates: [] });
      return Promise.resolve();
    }
    const pageSize = REQUEST.outboundPageSize;
    const collected = [];
    const fetchPage = (page, expectedPages) =>
      api.listOrders({ page, pageSize, vehicle }).then((result) => {
        const items = result && Array.isArray(result.items) ? result.items : [];
        items.forEach((order) => collected.push(order));
        const total = result && Number.isFinite(Number(result.total)) ? Number(result.total) : items.length;
        const pages = expectedPages || Math.max(1, Math.ceil(total / pageSize));
        if (items.length === 0 || page >= pages) return collected;
        return fetchPage(page + 1, pages);
      });
    return fetchPage(1)
      .then((orders) => {
        const candidates = orders
          .filter(
            (order) =>
              order &&
              order.id !== this.data.orderId &&
              String(order.vehicleNo || '').trim() === vehicle,
          )
          .map((order) => ({
            id: order.id,
            orderNo: order.orderNo || '单号待确认',
            customerName: order.customerName || '收货方待确认',
            vehicleNo: order.vehicleNo || '',
            statusLabel: orderStatusLabel(order.status),
            statusTone: orderStatusTone(order.status),
          }));
        this.setData({ hasOtherSameVehicle: candidates.length > 0, switchCandidates: candidates });
      })
      .catch(() => {
        // 同车切换是辅助入口：读取失败不阻断当前行登记。
        this.setData({ hasOtherSameVehicle: false, switchCandidates: [] });
      });
  },

  openSwitchSheet() {
    if (!this.data.hasOtherSameVehicle || this.data.replaceMode) return;
    this.setData({ switchSheet: { show: true } });
  },

  closeSwitchSheet() {
    this.setData({ switchSheet: emptySwitchSheet() });
  },

  chooseSwitchOrder(event) {
    const id = event.currentTarget.dataset.id;
    const target = (this.data.switchCandidates || []).find((item) => item.id === id);
    if (!target) return;
    this.setData({ switchSheet: emptySwitchSheet() });
    // D-03：先进入目标单详情核对收货方与原行；不直接跨单登记，不携带旧单条码/件重输入。
    wx.navigateTo({
      url: `/pages/detail/index?id=${encodeURIComponent(target.id)}`,
    });
  },

  /** 换包原记录（G-02 确认上下文）：方法、条码或批号/等级/件重、数量、操作人与时间。 */
  buildReplaceSource(list, header) {
    if (!this.data.replaceMode) return null;
    const items = list && Array.isArray(list.items) ? list.items : [];
    const raw = items.find((item) => item && item.id === this.data.replaceItemId) || null;
    if (!raw) return null;
    const unit = header && header.unit ? header.unit : '件';
    const count = Number(raw.pieceCount) || 0;
    const isSelect = raw.entryMethod === 'select';
    const methodLabel = entryMethodLabel(raw.entryMethod);
    if (isSelect) {
      return {
        methodLabel,
        headline: `${formatKg(raw.unitWeightGrams)} × ${count} 件`,
        detailText: `批号 ${raw.batchNo || '未分批'} · 等级 ${raw.grade || '未分级'} · 单件 ${formatKg(raw.unitWeightGrams)}`,
        quantityText: `${count} 件`,
        weightText: formatTonnesText(raw.weightGrams),
        operatorText: `操作人 ${raw.recordedBy || '待确认'}`,
        recordedAtText: formatDateTime(raw.recordedAt),
      };
    }
    return {
      methodLabel,
      headline: raw.barcode || formatKg(raw.unitWeightGrams),
      detailText: `单${unit} ${formatKg(raw.unitWeightGrams)}`,
      quantityText: `${count} ${unit}`,
      weightText: formatTonnesText(raw.weightGrams),
      operatorText: `操作人 ${raw.recordedBy || '待确认'}`,
      recordedAtText: formatDateTime(raw.recordedAt),
    };
  },

  async load(silent) {
    if (this.data.loading) return;
    if (!silent) this.setData({ loading: true, error: '' });
    try {
      const workRequest = this.data.replaceMode
        ? api.getWorkList(this.data.orderId, this.data.replaceSessionId, { taskKey: 'bucket-work-list' })
        : api.getWorkList(this.data.orderId, undefined, { taskKey: 'bucket-work-list' });
      const [order, options, initialList] = await Promise.all([
        api.getOrder(this.data.orderId, { taskKey: 'bucket-order' }),
        api.listBucketOptions(this.data.orderId, { taskKey: 'bucket-options' }),
        workRequest,
      ]);
      if (!order || !Array.isArray(order.lines)) {
        throw createAppError('INVALID_RESPONSE', '出库单详情响应格式异常，请重试');
      }
      const orderLine = order.lines.find((line) => line.id === this.data.lineId);
      if (!orderLine) {
        throw createAppError('LINE_NOT_IN_ORDER', '所选原行不在当前出库单中，请返回发货详情重新选择');
      }
      this._order = order;
      this._options = options;
      this._bucketFieldDefs = {};
      this._lineRawFields =
        orderLine.customFields &&
        typeof orderLine.customFields === 'object' &&
        !Array.isArray(orderLine.customFields)
          ? orderLine.customFields
          : {};
      this._lineFieldRows = [];
      this._lineProductFieldRows = [];
      this._lineOwnerFieldRows = [];
      let workList = initialList;
      let binding = null;
      let contextChanged = '';
      let latestSite = null;
      if (!this._frozen && !this.data.replaceMode) {
        binding = await contextSync.bindContextFromList(this.data.orderId, initialList, {
          mode: this._reconfirmMode ? 'reconfirm' : 'entry',
          taskKey: 'bucket-context-bind',
        });
        workList = binding.list || initialList;
        if (binding.frozen) this._frozen = binding.frozen;
        if (!this._frozen && (binding.noActiveTrip || binding.contextMissing)) {
          contextChanged = contextSync.noActiveTripMessage();
          latestSite = presentSiteContext(order, workList);
        }
      } else if (!this._frozen && this.data.replaceMode) {
        // 旧换包入口：只有旧作业次仍是当前活动趟的 open 会话时才允许继续换包；
        // 绝不把旧 replaceItemId/sessionId 直接挂到新活动趟或新作业次。
        const activeTrip = activeTripFromWorkList(initialList);
        const oldSession = initialList && initialList.session;
        const oldFrozen = oldSession ? freezeWorkContext(initialList) : null;
        const oldUsable =
          Boolean(oldFrozen) &&
          Boolean(activeTrip) &&
          oldFrozen.sessionId === this.data.replaceSessionId &&
          oldSession &&
          oldSession.status === 'open' &&
          oldSession.tripStatus !== 'confirmed' &&
          oldSession.tripStatus !== 'cancelled' &&
          frozenMatchesActiveTrip(oldFrozen, activeTrip);
        if (oldUsable) {
          this._frozen = oldFrozen;
        } else {
          this._frozen = null;
          if (!activeTrip) {
            contextChanged = contextSync.noActiveTripMessage();
          } else if (oldFrozen && !frozenMatchesActiveTrip(oldFrozen, activeTrip)) {
            contextChanged = describeContextChange(oldFrozen, initialList).message;
          } else {
            contextChanged =
              '原换包对应的本趟已关闭或失效，不能继续把旧换包挂到新趟；请退出旧换包并重新确认当前现场后重新选择实际桶。';
          }
          latestSite = presentSiteContext(order, initialList);
        }
      } else if (this._frozen && workList) {
        const info = describeContextChange(this._frozen, workList);
        if (info.changed) {
          contextChanged = info.message;
          latestSite = presentSiteContext(order, workList);
        }
      }
      if (
        this._frozen &&
        workList &&
        workList.session &&
        workList.session.id !== this._frozen.sessionId
      ) {
        // 冻结的原趟会话仍是展示/操作对象：读取原会话清单，避免混入其他趟作业。
        try {
          const frozenList = await api.getWorkList(this.data.orderId, this._frozen.sessionId, {
            taskKey: 'bucket-frozen-list',
          });
          if (frozenList && Array.isArray(frozenList.items)) workList = frozenList;
        } catch (error) {
          // 保留已读取清单；冻结身份不变。
        }
      }
      const shownList = this.scopeListToSession(overlayFrozenSession(workList, this._frozen));
      this._list = shownList;
      const site = this._frozen
        ? presentFrozenSiteContext(order, this._frozen, shownList)
        : presentSiteContext(order, shownList);
      const header = presentOpsHeader(order, this.data.lineId, shownList, site) || {
        lineLabel: `第 ${orderLine.lineNo || 1} 行`,
        productLabel: orderLine.productName || '商品名称待确认',
      };
      const progress = presentLineProgress(header, shownList, this._frozen);
      const bucketLine = presentBucketOptions(
        options,
        this.data.lineId,
        orderLine,
        shownList,
        this.data.replaceMode ? this.data.replaceItemId : '',
      );
      this._bucketLine = bucketLine;
      this.buildBucketSearchIndex(bucketLine);
      this._allGroups = bucketView.groupBuckets(bucketLine, this._bucketFieldDefs || {});
      this.initExpanded();
      let emptyText = '';
      if (!bucketLine) emptyText = '未找到该原行的件重候选，请返回详情重新进入或刷新重试';
      else if (bucketLine.measureMode !== 'piece_weight') emptyText = '本行按包/吨计量，不适用选件重';
      else if (!this._allGroups.length) {
        emptyText = '当前没有符合计划限制的实际件重库存候选，请核对计划批号或等级后联系仓库';
      }
      const resetSelection = this.data.replaceMode && !silent;
      const replaceSource = this.buildReplaceSource(shownList, header);
      invalidateFieldLoads(this);
      this.setData(
        Object.assign({
          context: Object.assign({}, header, this.lineFieldPatch()),
          progress,
          replaceSource,
          emptyText,
          loading: false,
          error: '',
          contextChanged,
          latestSite,
          ...(resetSelection
            ? { selectedKey: '', selectedBucket: null, selectedSummary: null, selectedQuantity: 1 }
            : {}),
        }),
      );
      this.loadLineFieldRows();
      this.loadBucketFieldRows();
      this.refreshGroups();
      if (!this.data.replaceMode) this.loadSameVehicle(header.vehicleNo);
      else this.setData({ hasOtherSameVehicle: false, switchCandidates: [] });
      if (binding && binding.recoveryResult) {
        const message = describeRecoveryResult(binding.recoveryResult);
        this.setData(Object.assign({ result: message, unknown: Boolean(getPendingAction()) }, pendingView()));
        wx.showToast({ title: message.title, icon: 'none' });
      }
      this._loadedOnce = true;
    } catch (error) {
      if (isCancelled(error)) return;
      const message = errorText(error);
      this.setData({ loading: false, error: message });
      if (!silent) wx.showToast({ title: message, icon: 'none' });
    }
  },

  rebuildFromList(list) {
    if (!list || !this._order || !this._options) return;
    const shownList = this.scopeListToSession(overlayFrozenSession(list, this._frozen));
    this._list = shownList;
    const orderLine = (this._order.lines || []).find((line) => line.id === this.data.lineId);
    const site = this._frozen
      ? presentFrozenSiteContext(this._order, this._frozen, shownList)
      : presentSiteContext(this._order, shownList);
    const header = presentOpsHeader(this._order, this.data.lineId, shownList, site);
    if (!header) return;
    const progress = presentLineProgress(header, shownList, this._frozen);
    const bucketLine = presentBucketOptions(
      this._options,
      this.data.lineId,
      orderLine,
      shownList,
      this.data.replaceMode ? this.data.replaceItemId : '',
    );
    this._bucketLine = bucketLine;
    this.buildBucketSearchIndex(bucketLine);
    this._allGroups = bucketView.groupBuckets(bucketLine, this._bucketFieldDefs || {});
    this.initExpanded();
    invalidateFieldLoads(this);
    this.setData({
      context: Object.assign({}, header, this.lineFieldPatch()),
      progress,
      replaceSource: this.buildReplaceSource(shownList, header),
    });
    this.loadLineFieldRows();
    this.loadBucketFieldRows();
    this.refreshGroups();
  },

  loadBucketFieldRows() {
    const bucketLine = this._bucketLine;
    invalidateFieldLoads(this, 'bucket');
    const buckets = bucketLine && Array.isArray(bucketLine.buckets) ? bucketLine.buckets : [];
    const need = { product: false, owner: false, batch: false };
    buckets.forEach((bucket) => {
      const byObject =
        bucket && bucket.customFieldsByObject && typeof bucket.customFieldsByObject === 'object'
          ? bucket.customFieldsByObject
          : {};
      if (hasAnyCustomFieldValue(byObject.product)) need.product = true;
      if (hasAnyCustomFieldValue(byObject.batch)) need.batch = true;
      if (hasAnyCustomFieldValue(byObject.owner)) need.owner = true;
    });
    const types = [];
    if (need.product) types.push('product');
    if (need.batch) types.push('batch');
    if (need.owner) types.push('owner');
    if (!types.length) {
      this._bucketFieldDefs = {};
      this.buildBucketSearchIndex(bucketLine);
      return;
    }
    const token = beginFieldLoad(this, 'bucket');
    loadActiveDefinitions(types).then((defs) => {
      if (!isFieldLoadCurrent(this, token, 'bucket')) return;
      this._bucketFieldDefs = defs || {};
      if (!this._bucketLine) return;
      this.buildBucketSearchIndex(this._bucketLine);
      this._allGroups = bucketView.groupBuckets(this._bucketLine, this._bucketFieldDefs);
      this.refreshGroups();
    });
  },

  buildBucketSearchIndex(bucketLine) {
    const index = new Map();
    const buckets = bucketLine && Array.isArray(bucketLine.buckets) ? bucketLine.buckets : [];
    buckets.forEach((bucket) => {
      if (!bucket || bucket.key === undefined || bucket.key === null) return;
      index.set(String(bucket.key), bucket);
    });
    this._bucketSearchIndex = index;
  },

  matchesBucketLocalSearch(row, keyword) {
    if (!this._bucketSearchIndex || !this._bucketSearchIndex.size) return false;
    const key = row && row.key !== undefined && row.key !== null ? String(row.key) : '';
    const candidate = key ? this._bucketSearchIndex.get(key) : null;
    if (!candidate) return false;
    return matchesBucketCandidateLocalSearch(candidate, this._bucketFieldDefs || {}, keyword);
  },

  lineFieldPatch() {
    const patch = { fieldRows: this._lineFieldRows || [] };
    if (this._lineProductFieldRows && this._lineProductFieldRows.length) {
      patch.productFieldRows = this._lineProductFieldRows;
    }
    if (this._lineOwnerFieldRows && this._lineOwnerFieldRows.length) {
      patch.ownerFieldRows = this._lineOwnerFieldRows;
    }
    return patch;
  },

  applyLineFieldPatch() {
    const next = Object.assign({}, this.data.context, this.lineFieldPatch());
    if (!this._lineProductFieldRows || !this._lineProductFieldRows.length) delete next.productFieldRows;
    if (!this._lineOwnerFieldRows || !this._lineOwnerFieldRows.length) delete next.ownerFieldRows;
    this.setData({ context: next });
  },

  loadLineFieldRows() {
    const raw = this._lineRawFields || {};
    const expectedOrderId = this.data.orderId || '';
    const expectedLineId = this.data.lineId || '';
    const token = beginFieldLoad(this);
    loadDocumentFieldContext('outbound', expectedOrderId).then((context) => {
      if (!isFieldLoadCurrent(this, token)) return;
      if (this.data.orderId !== expectedOrderId || this.data.lineId !== expectedLineId) return;
      if (!this.data.context) return;
      const contextUsable = Boolean(
        context && context.linesById && context.linesById.has(expectedLineId),
      );
      const types = contextUsable
        ? fieldContextLineTypes(context, expectedLineId, 'outbound_line').filter(
            (type) => type !== 'batch',
          )
        : [];
      if (!contextUsable && hasAnyCustomFieldValue(raw)) types.push('outbound_line');
      if (!types.length) {
        this._lineFieldRows = [];
        this._lineProductFieldRows = [];
        this._lineOwnerFieldRows = [];
        this.applyLineFieldPatch();
        return;
      }
      loadActiveDefinitions(types).then((defs) => {
        if (!isFieldLoadCurrent(this, token)) return;
        if (this.data.orderId !== expectedOrderId || this.data.lineId !== expectedLineId) return;
        if (!this.data.context) return;
        let nextRows = contextUsable
          ? buildContextLineFieldRows(context, expectedLineId, defs, 'outbound_line')
          : null;
        if (!nextRows) {
          nextRows = {
            fieldRows: buildCustomFieldRows((defs && defs.outbound_line) || [], raw),
            productFieldRows: [],
            batchFieldRows: [],
            ownerFieldRows: [],
          };
        }
        this._lineFieldRows = nextRows.fieldRows || [];
        this._lineProductFieldRows = nextRows.productFieldRows || [];
        this._lineOwnerFieldRows = nextRows.ownerFieldRows || [];
        this.applyLineFieldPatch();
      });
    });
  },

  refreshOptions() {
    this.load(false);
  },

  goReview() {
    wx.navigateTo({
      url: `/pages/review/index?orderId=${encodeURIComponent(this.data.orderId)}&lineId=${encodeURIComponent(this.data.lineId)}`,
    });
  },

  goScan() {
    wx.redirectTo({
      url: `/pages/scan/index?orderId=${encodeURIComponent(this.data.orderId)}&lineId=${encodeURIComponent(this.data.lineId)}`,
    });
  },

  goManual() {
    wx.redirectTo({
      url: `/pages/manual/index?orderId=${encodeURIComponent(this.data.orderId)}&lineId=${encodeURIComponent(this.data.lineId)}`,
    });
  },

  goLineRecord() {
    this._refreshOnShow = true;
    wx.navigateTo({
      url:
        `/pages/line-record/index?orderId=${encodeURIComponent(this.data.orderId)}` +
        `&lineId=${encodeURIComponent(this.data.lineId)}&from=bucket` +
        sourceNavigationQuery(this._frozen),
    });
  },

  backToProduct() {
    const fallback = () => {
      wx.redirectTo({ url: `/pages/detail/index?id=${encodeURIComponent(this.data.orderId)}` });
    };
    if (typeof wx.navigateBack === 'function') wx.navigateBack({ delta: 1, fail: fallback });
    else fallback();
  },

  noop() {},

  findRow(key) {
    if (!key) return null;
    const groups = this._allGroups || [];
    for (const group of groups) {
      const found = group.rows.find((row) => row.key === key);
      if (found) return found;
    }
    return null;
  },

  planBucket(row) {
    return {
      key: row.key,
      batchId: row.batchId,
      grade: row.grade,
      batchNoText: row.batchNoText,
      gradeText: row.gradeText,
      pieceWeightGrams: row.pieceWeightGrams,
      pieceWeightText: row.pieceWeightText,
      pieces: row.maxPieces,
    };
  },

  writeSessionId() {
    if (this._frozen && this._frozen.sessionId) return this._frozen.sessionId;
    return (this._list && this._list.session && this._list.session.id) || '';
  },

  searchChanged(event) {
    this.setData({ searchKeyword: String(eventValue(event) || '') });
    this.refreshGroups();
  },

  clearSearch() {
    if (!this.data.searchKeyword) return;
    this.setData({ searchKeyword: '' });
    this.refreshGroups();
  },

  toggleGroup(event) {
    const key = event.currentTarget.dataset.key;
    if (!key) return;
    const searching = Boolean(String(this.data.searchKeyword || '').trim());
    const current = searching ? this._expanded[key] !== false : this._expanded[key] === true;
    this._expanded[key] = !current;
    this.refreshGroups();
  },

  openTotalEditor(event) {
    if (this.data.submitting || this.data.completed || this.data.replaceMode) return;
    const row = this.findRow(event.currentTarget.dataset.key);
    if (!row) return;
    if (!this._frozen || !this._frozen.sessionId) {
      this.setData({
        actionError:
          this.data.contextChanged || '当前没有可用的进行中本趟，请先重新读取并按当前现场确认后再操作',
        actionErrorCode: 'WORK_CONTEXT_MISSING',
      });
      return;
    }
    this.setData({
      actionError: '',
      actionErrorCode: '',
      totalEditor: {
        show: true,
        key: row.key,
        batchNoText: row.batchNoText,
        gradeText: row.gradeText,
        pieceWeightText: row.pieceWeightText,
        maxPieces: row.maxPieces,
        value: String(row.selectedPieces),
        error: '',
      },
    });
  },

  totalInput(event) {
    const value = String(eventValue(event) === undefined || eventValue(event) === null ? '' : eventValue(event));
    this.setData({ totalEditor: Object.assign({}, this.data.totalEditor, { value, error: '' }) });
  },

  cancelTotal() {
    if (this.data.submitting) return;
    this.setData({ totalEditor: emptyTotalEditor() });
  },

  confirmOtherOperator(plan, actionLabel) {
    const lines = (plan.mismatchItems || []).map((item) => item.summary).join('\n');
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(Boolean(value));
      };
      try {
        wx.showModal({
          title: '核对他人登记的记录',
          content: `${actionLabel}将涉及以下非当前账号登记的记录：\n${lines}\n确认后会更新本组总件数，撤回/替换历史保留；取消则不做任何改动。`,
          confirmText: '确认调整',
          cancelText: '取消',
          success: (res) => finish(res && res.confirm),
          fail: () => finish(false),
        });
      } catch (error) {
        finish(false);
      }
    });
  },

  requireWritableContext() {
    if (!this.data.context) {
      this.setData({ actionError: '原行信息尚未加载成功，请重试' });
      return false;
    }
    if (!this._frozen || !this._frozen.sessionId) {
      this.setData({
        actionError:
          this.data.contextChanged || '当前没有可用的进行中本趟，请先重新读取并按当前现场确认后再操作',
        actionErrorCode: 'WORK_CONTEXT_MISSING',
      });
      return false;
    }
    return true;
  },

  async commitPlan(plan, successLabel) {
    this.setData({ submitting: true, actionError: '', actionErrorCode: '', result: null, unknown: false });
    try {
      const session = this._list && this._list.session;
      const version = session && Number.isInteger(session.version) ? session.version : null;
      if (version === null) {
        throw createAppError('LIST_VERSION_MISSING', '本趟记录已变化，请刷新后重试');
      }
      const outcome = await workClient.saveWorkList(
        this.data.orderId,
        this._frozen.sessionId,
        plan.operations,
        version,
        this._frozen,
      );
      await this.applyRecoveryResult(outcome, false);
      if (outcome && outcome.state === 'applied' && outcome.saved && this.data.result) {
        this.setData({ result: Object.assign({}, this.data.result, successLabel ? { title: successLabel } : {}) });
      }
    } catch (error) {
      if (isCancelled(error)) return;
      await this.handleActionError(error);
    } finally {
      this.setData({ submitting: false, rowBusyKey: '' });
    }
  },

  async plusBucket(event) {
    if (this.data.submitting || this.data.completed || this.data.replaceMode) return;
    const key = event.currentTarget.dataset.key;
    const row = this.findRow(key);
    if (!row) return;
    if (!this.requireWritableContext()) return;
    if (!row.canPlus) {
      const message =
        row.maxPieces > 0 && row.selectedPieces >= row.maxPieces
          ? `本组库存只有 ${row.maxPieces} 件，已达上限`
          : '该实际桶当前已无可用库存，请刷新候选';
      this.setData({ actionError: message, actionErrorCode: 'BUCKET_NOT_ALLOWED' });
      wx.showToast({ title: message, icon: 'none' });
      return;
    }
    const pending = getPendingAction();
    if (pending) {
      this.setData({ pendingNotice: { text: describePendingAction(pending) } });
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      return;
    }
    this.setData({
      submitting: true,
      rowBusyKey: key,
      actionError: '',
      actionErrorCode: '',
      result: null,
      unknown: false,
      completed: false,
    });
    try {
      const bucket = this.planBucket(row);
      const draft = workClient.buildSelectDraft(this.data.lineId, bucket, 1);
      this._draft = draft;
      const outcome = await workClient.addItem(this.data.orderId, this._frozen.sessionId, draft.body, this._frozen);
      await this.applyRecoveryResult(outcome, false);
    } catch (error) {
      if (isCancelled(error)) return;
      await this.handleActionError(error);
    } finally {
      this.setData({ submitting: false, rowBusyKey: '' });
    }
  },

  async minusBucket(event) {
    if (this.data.submitting || this.data.completed || this.data.replaceMode) return;
    const key = event.currentTarget.dataset.key;
    const row = this.findRow(key);
    if (!row) return;
    if (!this.requireWritableContext()) return;
    if (!row.canMinus) {
      wx.showToast({ title: '本组本趟尚未选择，不能减少', icon: 'none' });
      return;
    }
    const pending = getPendingAction();
    if (pending) {
      this.setData({ pendingNotice: { text: describePendingAction(pending) } });
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      return;
    }
    const plan = bucketView.planStepChange(
      {
        items: (this._list && this._list.items) || [],
        lineId: this.data.lineId,
        sessionId: this._frozen.sessionId,
        bucket: this.planBucket(row),
        actor: currentActor(),
      },
      -1,
    );
    if (!plan.ok) {
      this.setData({ actionError: plan.error || '无法减少该组数量', actionErrorCode: 'VALIDATION_ERROR' });
      return;
    }
    if (plan.noop) return;
    if (plan.needReview || plan.undetermined) {
      const message = plan.error || '无法确认该组部分记录的原操作人或归属，请停止操作并到本行记录逐项核对后再试';
      this.setData({ actionError: message, actionErrorCode: 'ACTOR_UNDETERMINED' });
      wx.showToast({ title: '请先到本行记录核对', icon: 'none' });
      return;
    }
    if (plan.mismatchItems.length) {
      const confirmed = await this.confirmOtherOperator(plan, '减少 1 件');
      if (!confirmed) return;
    }
    this.setData({ rowBusyKey: key });
    await this.commitPlan(plan, '已撤回 1 件');
  },

  async confirmTotal() {
    if (this.data.submitting || this.data.completed || this.data.replaceMode) return;
    const editor = this.data.totalEditor;
    if (!editor.show) return;
    const row = this.findRow(editor.key);
    if (!row) {
      this.setData({ totalEditor: emptyTotalEditor() });
      return;
    }
    if (!this.requireWritableContext()) {
      this.setData({ totalEditor: Object.assign({}, editor, { error: this.data.actionError }) });
      return;
    }
    const raw = String(editor.value === undefined || editor.value === null ? '' : editor.value).trim();
    const plan = bucketView.planTotalChange({
      items: (this._list && this._list.items) || [],
      lineId: this.data.lineId,
      sessionId: this._frozen.sessionId,
      bucket: this.planBucket(row),
      targetTotal: raw,
      actor: currentActor(),
    });
    if (!plan.ok) {
      this.setData({ totalEditor: Object.assign({}, editor, { error: plan.error || '请输入正确的总件数' }) });
      return;
    }
    if (plan.noop) {
      this.setData({ totalEditor: emptyTotalEditor() });
      return;
    }
    if (plan.needReview || plan.undetermined) {
      this.setData({
        totalEditor: Object.assign({}, editor, {
          error: plan.error || '无法确认该组部分记录的原操作人或归属，请停止操作并到本行记录逐项核对后再试',
        }),
      });
      wx.showToast({ title: '请先到本行记录核对', icon: 'none' });
      return;
    }
    if (plan.mismatchItems.length) {
      const confirmed = await this.confirmOtherOperator(plan, `调整为 ${plan.targetTotal} 件`);
      if (!confirmed) return;
    }
    const pending = getPendingAction();
    if (pending) {
      this.setData({ totalEditor: emptyTotalEditor(), pendingNotice: { text: describePendingAction(pending) } });
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      return;
    }
    this.setData({ totalEditor: emptyTotalEditor(), rowBusyKey: editor.key });
    await this.commitPlan(plan, `已调整为 ${plan.targetTotal} 件`);
  },

  // —— 以下为 replaceMode（从本行记录/复核换包）沿用 R4 安全路径：选择目标桶 + 件数 + 确认换包 ——

  selectBucket(event) {
    if (!this.data.replaceMode || this.data.submitting || this.data.completed) return;
    const key = event.currentTarget.dataset.key;
    const row = this.findRow(key);
    if (!row) return;
    if (!row.selectable) {
      wx.showToast({ title: '该实际桶当前可选数量为 0', icon: 'none' });
      return;
    }
    const max = Math.max(1, row.availablePieces);
    const quantity = Math.max(1, Math.min(Number(this.data.selectedQuantity) || 1, max));
    this.setData({
      selectedKey: key,
      selectedBucket: row,
      selectedQuantity: quantity,
      selectedSummary: this.buildSelectedSummary(row, quantity),
      actionError: '',
      actionErrorCode: '',
    });
  },

  buildSelectedSummary(row, quantity) {
    return {
      title: `批号 ${row.batchNoText} · 等级 ${row.gradeText} · 件重 ${row.pieceWeightText}`,
      quantityText: `${quantity} 件`,
      weightText: formatTonnesText(row.pieceWeightGrams * quantity),
    };
  },

  quantityChanged(event) {
    if (!this.data.replaceMode || this.data.submitting || this.data.completed) return;
    const key = event.currentTarget.dataset.key || this.data.selectedKey;
    const row = this.findRow(key);
    if (!row) return;
    const raw = Number(eventValue(event));
    let quantity = Number.isFinite(raw) ? Math.round(raw) : 1;
    if (quantity < 1) quantity = 1;
    if (quantity > row.availablePieces) {
      quantity = row.availablePieces;
      wx.showToast({ title: `最多可选 ${row.availablePieces} 件`, icon: 'none' });
    }
    if (quantity < 1) return;
    this.setData({
      selectedKey: row.key,
      selectedBucket: row,
      selectedQuantity: quantity,
      selectedSummary: this.buildSelectedSummary(row, quantity),
      actionError: '',
      actionErrorCode: '',
    });
  },

  async submit() {
    if (this.data.submitting || this.data.completed) return;
    if (!this.data.replaceMode) {
      this.setData({
        actionError: '请点＋登记一件，或点件数填写本组已选总件数',
        actionErrorCode: 'VALIDATION_ERROR',
      });
      return;
    }
    if (!this.data.context) {
      this.setData({ actionError: '原行信息尚未加载成功，请重试' });
      return;
    }
    if (!this._frozen || !this._frozen.sessionId) {
      this.setData({
        actionError:
          this.data.contextChanged || '当前没有可用的进行中本趟，请先重新读取并按当前现场确认后再操作',
        actionErrorCode: 'WORK_CONTEXT_MISSING',
      });
      return;
    }
    const bucket = this.findRow(this.data.selectedKey);
    if (!bucket) {
      this.setData({ actionError: '请先选择一种实际库存件重桶', actionErrorCode: 'VALIDATION_ERROR' });
      return;
    }
    const quantity = Math.round(Number(this.data.selectedQuantity) || 1);
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > bucket.availablePieces) {
      this.setData({
        actionError: `件数需为 1 至 ${bucket.availablePieces} 的整数，且不能超过候选可用数`,
        actionErrorCode: 'VALIDATION_ERROR',
      });
      return;
    }
    if (!bucket.selectable) {
      this.setData({ actionError: '所选实际桶当前可选数量为 0，请刷新候选或改选', actionErrorCode: 'BUCKET_NOT_ALLOWED' });
      return;
    }
    const pending = getPendingAction();
    if (pending) {
      this.setData({ pendingNotice: { text: describePendingAction(pending) } });
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      return;
    }
    this.setData({ submitting: true, actionError: '', actionErrorCode: '', result: null, unknown: false });
    try {
      const planTarget = this.planBucket(bucket);
      if (!sameBucketDraft(this._draft, this.data.lineId, planTarget, quantity)) {
        this._draft = workClient.buildSelectDraft(this.data.lineId, planTarget, quantity);
      }
      const frozen = this._frozen;
      if (!frozen || !frozen.sessionId) {
        throw createAppError('WORK_CONTEXT_MISSING', '尚未取得当前本趟信息，请重新确认现场后再操作');
      }
      const outcome = await workClient.replaceItem(
        this.data.orderId,
        frozen.sessionId,
        this.data.replaceItemId,
        this._draft.body,
        '换包',
        frozen,
      );
      await this.applyRecoveryResult(outcome, true);
    } catch (error) {
      if (isCancelled(error)) return;
      await this.handleActionError(error);
    } finally {
      this.setData({ submitting: false });
    }
  },

  async handleActionError(error) {
    if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
      await this.refreshChangedContext(error);
      return;
    }
    if (error && error.code === 'WORK_LIST_CONFLICT') {
      this.setData(
        Object.assign(
          {
            actionError: errorText(error),
            actionErrorCode: 'WORK_LIST_CONFLICT',
            unknown: false,
            result: null,
            submitting: false,
          },
          pendingView(),
        ),
      );
      wx.showToast({ title: '本趟记录已变化，请核对后重试', icon: 'none' });
      await this.load(true);
      return;
    }
    const pending = getPendingAction();
    if (isOutcomeUnknown(error) || (pending && error.code !== 'PENDING_ACTION_EXISTS')) {
      this.setData(
        Object.assign(
          {
            actionError: errorText(error),
            actionErrorCode: error.code || '',
            unknown: true,
            result: null,
            submitting: false,
          },
          pendingView(),
        ),
      );
      return;
    }
    if (error.code === 'PENDING_ACTION_EXISTS') {
      this.setData(
        Object.assign({ actionError: errorText(error), actionErrorCode: error.code }, pendingView()),
      );
      return;
    }
    this.setData({
      actionError: errorText(error),
      actionErrorCode: error.code || '',
      unknown: false,
      submitting: false,
    });
    wx.showToast({ title: errorText(error), icon: 'none' });
  },

  async refreshChangedContext(error) {
    let latestList = null;
    try {
      latestList = await api.getWorkList(this.data.orderId, undefined, { taskKey: 'bucket-latest-context' });
    } catch (refreshError) {
      latestList = null;
    }
    const info = describeContextChange(this._frozen, latestList);
    const message = latestList ? info.message : '原趟已变化，请核对当前现场后重新确认。';
    const latestSite = latestList ? presentSiteContext(this._order, latestList) : null;
    this.setData(
      Object.assign(
        {
          actionError: message,
          actionErrorCode: (error && error.code) || 'WORK_TRIP_CHANGED',
          unknown: Boolean(getPendingAction()),
          result: null,
          submitting: false,
          contextChanged: message,
          latestSite,
        },
        pendingView(),
      ),
    );
    wx.showToast({ title: '原趟已变化，请核对后重新确认', icon: 'none' });
  },

  async reconfirmContext() {
    if (this.data.submitting || this.data.loading) return;
    this.setData({ submitting: true, actionError: '', actionErrorCode: '' });
    try {
      const beforeFrozen = this._frozen || null;
      const clearance = await pendingRelease.reconcilePendingForReconfirm();
      if (!clearance.cleared) {
        this.setData(
          Object.assign(
            {
              submitting: false,
              actionError: clearance.message || '无法解除，待确认提示已保留',
              actionErrorCode: clearance.cancelled
                ? 'PENDING_RELEASE_CANCELLED'
                : clearance.conflict
                  ? 'CLIENT_KEY_CONFLICT_OR_TARGET'
                  : 'PENDING_RELEASE_BLOCKED',
            },
            pendingView(),
          ),
        );
        if (!clearance.cancelled) {
          wx.showToast({ title: clearance.message || '无法解除，已保留', icon: 'none' });
        }
        return;
      }
      const recovery = clearance.recoveryResult || null;
      const wasReplace = this.data.replaceMode;
      this._frozen = null;
      this._draft = null;
      this._expanded = {};
      this._expandedInitialized = false;
      this.setData({
        contextChanged: '',
        latestSite: null,
        result: null,
        unknown: false,
        actionError: '',
        actionErrorCode: '',
        submitting: false,
        selectedKey: '',
        selectedBucket: null,
        selectedSummary: null,
        selectedQuantity: 1,
        totalEditor: emptyTotalEditor(),
        ...(wasReplace ? { replaceMode: false, replaceItemId: '', replaceSessionId: '' } : {}),
      });
      this._reconfirmMode = true;
      try {
        await this.load(false);
      } finally {
        this._reconfirmMode = false;
      }
      if (frozenIdentitiesDiffer(beforeFrozen, this._frozen) || wasReplace) {
        // 跨趟/换车号或退出旧换包：旧选桶、件重、草稿与旧 replace 引用一律不遗留。
        this._draft = null;
        this.setData({
          selectedKey: '',
          selectedBucket: null,
          selectedSummary: null,
          selectedQuantity: 1,
          totalEditor: emptyTotalEditor(),
          actionError: '',
          actionErrorCode: '',
          result: null,
          unknown: false,
        });
      }
      if (recovery) {
        await this.applyRecoveryResult(recovery, Boolean(this.data.replaceMode));
      } else if (clearance.releaseResult && clearance.releaseResult.released) {
        this.setData({ submitting: false, unknown: false });
        wx.showToast({ title: '已核对并重新确认当前现场', icon: 'none' });
      } else if (wasReplace) {
        this.setData({ submitting: false, unknown: false });
        wx.showToast({ title: '已退出旧趟换包并重新确认当前现场', icon: 'none' });
      } else {
        this.setData(Object.assign({ submitting: false }, pendingView()));
      }
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ submitting: false });
        return;
      }
      this.setData(
        Object.assign(
          { submitting: false, actionError: errorText(error), actionErrorCode: error.code || '' },
          pendingView(),
        ),
      );
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
  },

  async releasePending() {
    if (this.data.submitting || this.data.loading) return;
    if (!getPendingAction()) {
      this.setData(pendingView());
      return;
    }
    this.setData({ submitting: true, actionError: '', actionErrorCode: '' });
    try {
      const result = await pendingRelease.releasePendingConfirmed();
      await this.applyPendingReleaseResult(result);
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ submitting: false });
        return;
      }
      this.setData(
        Object.assign(
          { submitting: false, actionError: errorText(error), actionErrorCode: error.code || '' },
          pendingView(),
        ),
      );
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
  },

  async applyPendingReleaseResult(result) {
    if (!result || result.state === 'none') {
      this.setData(Object.assign({ submitting: false, unknown: false }, pendingView()));
      return;
    }
    if (result.cancelled || result.state === 'cancelled') {
      this.setData(Object.assign({ submitting: false, actionError: '', actionErrorCode: '' }, pendingView()));
      return;
    }
    if (result.blocked || result.state === 'blocked') {
      this.setData(
        Object.assign(
          {
            submitting: false,
            actionError: result.message || '无法解除，待确认提示已保留',
            actionErrorCode: result.code || 'PENDING_RELEASE_BLOCKED',
          },
          pendingView(),
        ),
      );
      return;
    }
    if (result.released) {
      this._draft = null;
      this.setData(
        Object.assign(
          {
            submitting: false,
            unknown: false,
            result: {
              tone: 'success',
              title: '已核对未提交并解除',
              message: '请重新读取并按当前现场确认后继续。',
            },
            actionError: '',
            actionErrorCode: '',
          },
          pendingView(),
        ),
      );
      wx.showToast({ title: '已核对未提交并解除', icon: 'none' });
      return;
    }
    if (['received', 'history', 'applied', 'resolved'].includes(result.state)) {
      this.setData({ submitting: false });
      await this.applyRecoveryResult(result, this.data.replaceMode);
      return;
    }
    if (result.state === 'conflict') {
      const message = describeRecoveryResult(result);
      this.setData(
        Object.assign(
          {
            submitting: false,
            unknown: true,
            result: null,
            actionError: message.message,
            actionErrorCode: 'CLIENT_KEY_CONFLICT_OR_TARGET',
          },
          pendingView(),
        ),
      );
      return;
    }
    this.setData(Object.assign({ submitting: false }, pendingView()));
  },

  async applyRecoveryResult(result, replaceMode) {
    if (!result || result.state === 'none') {
      this.setData(Object.assign({ result: null, unknown: false, submitting: false }, pendingView()));
      return;
    }
    const pendingAfter = getPendingAction();
    const message = describeRecoveryResult(result);
    const resolved = ['received', 'history', 'applied', 'resolved'].includes(result.state);
    const rejected = result.state === 'rejected';
    const cleared = resolved || rejected;
    const update = Object.assign(
      {
        result: result.state === 'unconfirmed' ? null : message,
        unknown: Boolean(pendingAfter),
        actionError:
          result.state === 'conflict'
            ? message.message
            : result.state === 'unconfirmed'
              ? '上一笔操作结果未确认，请先核对或重试'
              : cleared
                ? ''
                : this.data.actionError,
        actionErrorCode:
          result.state === 'conflict'
            ? result.code || 'CLIENT_KEY_CONFLICT_OR_TARGET'
            : result.state === 'unconfirmed'
              ? 'RESULT_UNCONFIRMED'
              : cleared
                ? ''
                : this.data.actionErrorCode,
        submitting: false,
      },
      pendingView(),
    );
    if (resolved && result.type !== 'session') {
      this._draft = null;
      if (replaceMode && result.state === 'applied') {
        update.completed = true;
        update.selectedKey = '';
        update.selectedBucket = null;
        update.selectedSummary = null;
        update.selectedQuantity = 1;
        this.setData(update);
        wx.showToast({ title: '换包已登记，原记录保留为历史', icon: 'none' });
        setTimeout(() => {
          wx.navigateBack({ delta: 1 });
        }, 700);
        return;
      }
      if (result.list) this.rebuildFromList(result.list);
      if (!replaceMode && cleared) wx.showToast({ title: message.title, icon: 'none' });
    }
    this.setData(update);
    if (rejected && message) wx.showToast({ title: message.title, icon: 'none' });
  },

  async refreshAfterSessionRecovery(result) {
    const beforeFrozen = this._frozen || null;
    this._draft = null;
    this._frozen = null;
    this._reconfirmMode = true;
    try {
      await this.load(false);
    } finally {
      this._reconfirmMode = false;
    }
    if (frozenIdentitiesDiffer(beforeFrozen, this._frozen)) {
      this._draft = null;
      this.setData({ selectedKey: '', selectedBucket: null, selectedSummary: null, selectedQuantity: 1 });
    }
    await this.applyRecoveryResult(result, Boolean(this.data.replaceMode));
  },

  async verifyPending() {
    if (this.data.submitting) return;
    if (!getPendingAction()) {
      this.setData(Object.assign({ unknown: false, pendingNotice: null }, pendingView()));
      return;
    }
    this.setData({ submitting: true, actionError: '', actionErrorCode: '' });
    try {
      const result = await workClient.recoverPendingAction();
      if (result && result.type === 'session' && result.latestList) {
        await this.refreshAfterSessionRecovery(result);
      } else {
        await this.applyRecoveryResult(result, this.data.replaceMode);
      }
    } catch (error) {
      if (isCancelled(error)) return;
      this.setData({ submitting: false, actionError: errorText(error), actionErrorCode: error.code || '' });
    }
  },

  async retryPending() {
    if (this.data.submitting) return;
    if (!getPendingAction()) {
      this.setData(Object.assign({ unknown: false, pendingNotice: null }, pendingView()));
      return;
    }
    this.setData({ submitting: true, actionError: '', actionErrorCode: '' });
    try {
      const result = await workClient.retryPendingAction();
      if (result && result.type === 'session' && result.latestList) {
        await this.refreshAfterSessionRecovery(result);
        return;
      }
      const isReplace =
        this.data.replaceMode ||
        Boolean(result && result.action && result.action.type === 'replace');
      await this.applyRecoveryResult(result, isReplace);
    } catch (error) {
      if (isCancelled(error)) return;
      if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
        await this.refreshChangedContext(error);
        return;
      }
      if (isOutcomeUnknown(error)) {
        this.setData(
          Object.assign(
            { submitting: false, unknown: true, actionError: errorText(error), result: null },
            pendingView(),
          ),
        );
        return;
      }
      if (getPendingAction()) {
        this.setData(
          Object.assign(
            { submitting: false, actionError: errorText(error), actionErrorCode: error.code || '' },
            pendingView(),
          ),
        );
      } else {
        this.setData(
          Object.assign(
            {
              submitting: false,
              unknown: false,
              result: null,
              actionError: errorText(error),
              actionErrorCode: error.code || '',
            },
            pendingView(),
          ),
        );
      }
    }
  },

  dismissPending() {
    if (!getPendingAction()) return;
    wx.showModal({
      title: '隐藏未确认提示',
      content: '隐藏只收起本机提示，不会清除待确认状态或已保留的信息；可随时重新打开核对。',
      confirmText: '仅隐藏提示',
      cancelText: '继续核对',
      success: (res) => {
        if (!res.confirm) return;
        try {
          workClient.hidePendingAction();
        } catch (error) {
          wx.showToast({ title: errorText(error), icon: 'none' });
        }
        this.setData(Object.assign({ unknown: false }, pendingView()));
      },
    });
  },

  reopenPending() {
    try {
      workClient.reopenPendingAction();
    } catch (error) {
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
    this.setData(Object.assign({ unknown: Boolean(getPendingAction()) }, pendingView()));
  },
});

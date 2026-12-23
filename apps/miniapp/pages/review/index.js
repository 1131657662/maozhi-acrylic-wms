const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled, isOutcomeUnknown } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { createRequestGate } = require('../../utils/request-sequence');
const { presentReview } = require('../../utils/present');
const { buildReviewView, errorDisplayText, ERROR_FALLBACK } = require('../../utils/review-view');
const { loadActiveDefinitions } = require('../../utils/custom-definitions');
const {
  buildCustomFieldRows,
  buildContextHeaderFieldRows,
  buildContextLineFieldRows,
  fieldContextHeaderTypes,
  fieldContextLineTypes,
  hasAnyCustomFieldValue,
} = require('../../utils/custom-display');
const { loadDocumentFieldContext } = require('../../utils/field-context');
const workClient = require('../../utils/work-client');
const { validateBarcodeInput, pendingView } = require('../../utils/barcode-entry');
const { getPendingAction } = require('../../utils/pending-action');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const pendingRelease = require('../../utils/pending-release');
const {
  activeTripFromWorkList,
  freezeWorkContext,
  frozenMatchesActiveTrip,
  frozenIdentitiesDiffer,
  presentSiteContext,
  presentFrozenSiteContext,
  describeContextChange,
  sourceNavigationQuery,
} = require('../../utils/work-context');
const contextSync = require('../../utils/context-sync');

function emptyFieldRowsState() {
  return {
    header: [],
    headerOwner: [],
    byLineId: {},
    productByLineId: {},
    batchByLineId: {},
  };
}

Page({
  data: {
    orderId: '',
    sessionId: '',
    lineId: '',
    barcodeMaxLength: REQUEST.barcodeMaxLength,
    view: null,
    rv: null,
    filter: 'all',
    eventsExpanded: false,
    loading: false,
    refreshing: false,
    error: '',
    errorText: '',
    pendingNotice: null,
    recoveryResult: null,
    actionError: '',
    actionErrorText: '',
    contextChanged: '',
    contextChangedText: '',
    latestSite: null,
    busyItemId: '',
    replaceDialog: {
      show: false,
      itemId: '',
      sessionId: '',
      lineId: '',
      lineNo: 0,
      barcode: '',
      reason: '',
      submitting: false,
      error: '',
      errorText: '',
    },
  },

  onLoad(options) {
    this.gate = createRequestGate();
    this._expandedOverrides = {};
    this._filter = 'all';
    this._eventsExpanded = false;
    this._shownList = null;
    this._fieldRowsState = emptyFieldRowsState();
    this._rawHeaderFields = {};
    this._rawLineFields = new Map();
    const orderId = options && options.orderId ? decodeURIComponent(options.orderId) : '';
    const sessionId = options && options.sessionId ? decodeURIComponent(options.sessionId) : '';
    const lineId = options && options.lineId ? decodeURIComponent(options.lineId) : '';
    this.applyPatch(Object.assign({ orderId, sessionId, lineId }, pendingView()));
    if (!orderId) {
      this.applyPatch({ error: '缺少出库单引用，请返回发货列表重新进入' });
      return;
    }
    this.load(false);
  },

  onShow() {
    if (!this.data.orderId) return;
    this.applyPatch(pendingView());
    if (this._loadedOnce && !this.data.loading) this.load(true);
  },

  onPullDownRefresh() {
    this.load(true);
  },

  onUnload() {
    if (this.gate) this.gate.invalidate();
  },

  /** 统一写入 data，并为界面生成业务语展示字段（数据层保留既有安全校验语义）。 */
  applyPatch(patch) {
    const next = Object.assign({}, patch);
    if (Object.prototype.hasOwnProperty.call(next, 'actionError')) {
      next.actionErrorText = next.actionError
        ? errorDisplayText(next.actionError, ERROR_FALLBACK.action)
        : '';
    }
    if (Object.prototype.hasOwnProperty.call(next, 'error')) {
      next.errorText = next.error ? errorDisplayText(next.error, ERROR_FALLBACK.load) : '';
    }
    if (Object.prototype.hasOwnProperty.call(next, 'contextChanged')) {
      next.contextChangedText = next.contextChanged
        ? errorDisplayText(next.contextChanged, ERROR_FALLBACK.context)
        : '';
    }
    if (
      Object.prototype.hasOwnProperty.call(next, 'recoveryResult') &&
      next.recoveryResult &&
      typeof next.recoveryResult === 'object'
    ) {
      // 恢复结果的提示可能来自服务端动态错误文案（humanizeCopy/errorText/describeRecoveryResult）；
      // 标题是固定业务短句可保留，message 与其它用户可见派生字段统一按安全业务文案展示。
      next.recoveryResult = Object.assign({}, next.recoveryResult, {
        message: errorDisplayText(next.recoveryResult.message, ERROR_FALLBACK.recovery),
      });
    }
    this.setData(next);
  },

  refreshReviewView() {
    const view = this.data.view;
    if (!view) {
      this.setData({ rv: null });
      return;
    }
    const rv = buildReviewView(view, this._shownList || null, {
      filter: this._filter || 'all',
      expanded: this._expandedOverrides || {},
      selectedLineId: this.data.lineId || '',
      eventsExpanded: Boolean(this._eventsExpanded),
      headerFieldRows: (this._fieldRowsState && this._fieldRowsState.header) || [],
      headerOwnerFieldRows: (this._fieldRowsState && this._fieldRowsState.headerOwner) || [],
      lineFieldRowsById: (this._fieldRowsState && this._fieldRowsState.byLineId) || {},
      lineProductFieldRowsById: (this._fieldRowsState && this._fieldRowsState.productByLineId) || {},
      lineBatchFieldRowsById: (this._fieldRowsState && this._fieldRowsState.batchByLineId) || {},
    });
    this.setData({
      rv,
      filter: (rv && rv.filter) || 'all',
      eventsExpanded: Boolean(rv && rv.eventsExpanded),
    });
  },

  loadFieldRows(ticket, rawHeader, rawLineFields) {
    const headerFields =
      rawHeader && typeof rawHeader === 'object' && !Array.isArray(rawHeader) ? rawHeader : {};
    const lineFields = rawLineFields instanceof Map ? rawLineFields : new Map();
    const needHeader = hasAnyCustomFieldValue(headerFields);
    let needLine = false;
    lineFields.forEach((values) => {
      if (hasAnyCustomFieldValue(values)) needLine = true;
    });
    const types = [];
    if (needHeader) types.push('outbound_header');
    if (needLine) types.push('outbound_line');
    if (!types.length) return;
    loadActiveDefinitions(types).then((defs) => {
      if (!this.gate || !this.gate.isCurrent(ticket)) return;
      if (this._fieldContextTicket === ticket) return;
      const header = buildCustomFieldRows(defs.outbound_header || [], headerFields);
      const byLineId = {};
      let hasLineRows = false;
      lineFields.forEach((values, lineId) => {
        const rows = buildCustomFieldRows(defs.outbound_line || [], values);
        byLineId[lineId] = rows;
        if (rows.length) hasLineRows = true;
      });
      if (!header.length && !hasLineRows) return;
      this._fieldRowsState = Object.assign(emptyFieldRowsState(), { header, byLineId });
      this.refreshReviewView();
    });
  },

  loadFieldContext(ticket) {
    const expectedOrderId = this.data.orderId || '';
    loadDocumentFieldContext('outbound', expectedOrderId).then((context) => {
      if (!context || !this.gate || !this.gate.isCurrent(ticket)) return;
      if (this.data.orderId !== expectedOrderId) return;
      const types = fieldContextHeaderTypes(context, 'outbound_header');
      context.linesById.forEach((line, lineId) => {
        fieldContextLineTypes(context, lineId, 'outbound_line').forEach((type) => types.push(type));
      });
      const uniqueTypes = Array.from(new Set(types));
      if (!uniqueTypes.length) return;
      loadActiveDefinitions(uniqueTypes).then((defs) => {
        if (!this.gate || !this.gate.isCurrent(ticket)) return;
        if (this.data.orderId !== expectedOrderId) return;
        const headerRows = buildContextHeaderFieldRows(context, defs, 'outbound_header');
        const byLineId = {};
        const productByLineId = {};
        const batchByLineId = {};
        let hasLineRows = false;
        context.linesById.forEach((line, lineId) => {
          const rows = buildContextLineFieldRows(context, lineId, defs, 'outbound_line');
          if (!rows) return;
          byLineId[lineId] = rows.fieldRows;
          if (rows.fieldRows.length) hasLineRows = true;
          if (rows.productFieldRows.length) {
            productByLineId[lineId] = rows.productFieldRows;
            hasLineRows = true;
          }
          if (rows.batchFieldRows.length) {
            batchByLineId[lineId] = rows.batchFieldRows;
            hasLineRows = true;
          }
        });
        if (
          !headerRows.headerFieldRows.length &&
          !headerRows.headerOwnerFieldRows.length &&
          !hasLineRows
        ) {
          this._fieldContextTicket = ticket;
          return;
        }
        this._fieldContextTicket = ticket;
        this._fieldRowsState = {
          header: headerRows.headerFieldRows,
          headerOwner: headerRows.headerOwnerFieldRows,
          byLineId,
          productByLineId,
          batchByLineId,
        };
        this.refreshReviewView();
      });
    });
  },

  toggleLine(event) {
    const key = event && event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset.key : '';
    if (!key || !this.data.rv) return;
    const line = (this.data.rv.lines || []).find((item) => item.key === key);
    if (!line) return;
    if (!this._expandedOverrides) this._expandedOverrides = {};
    this._expandedOverrides[key] = !line.expanded;
    this.refreshReviewView();
  },

  selectFilter(event) {
    const key = event && event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset.key : '';
    if (!['all', 'pending', 'history'].includes(key) || key === (this._filter || 'all')) return;
    this._filter = key;
    this.refreshReviewView();
  },

  toggleEvents() {
    this._eventsExpanded = !this._eventsExpanded;
    this.refreshReviewView();
  },

  openLineRecord(event) {
    const dataset = (event && event.currentTarget && event.currentTarget.dataset) || {};
    const lineId = dataset.lineId ? String(dataset.lineId) : '';
    if (!lineId || !this.data.orderId) {
      wx.showToast({ title: '缺少原行信息，请刷新后重试', icon: 'none' });
      return;
    }
    const frozen = this._frozen || null;
    const completeSource = Boolean(
      frozen &&
        frozen.sessionId &&
        frozen.tripId &&
        frozen.tripNo !== null &&
        frozen.tripNo !== undefined &&
        frozen.tripVehicleNo !== undefined &&
        frozen.tripVehicleNo !== null,
    );
    // 只有冻结身份完整时才携带来源身份，让本行记录按来源趟核对；不完整时沿用无来源进入路径，不伪造来源。
    const sourceQuery = completeSource ? sourceNavigationQuery(frozen) : '';
    wx.navigateTo({
      url:
        `/pages/line-record/index?orderId=${encodeURIComponent(this.data.orderId)}` +
        `&lineId=${encodeURIComponent(lineId)}&from=review${sourceQuery}`,
    });
  },

  retry() {
    this.load(false);
  },

  async load(silent) {
    if (this.data.loading && !silent) return;
    const ticket = this.gate.begin();
    if (silent) this.applyPatch({ refreshing: true, error: '' });
    else this.applyPatch({ loading: true, error: '', refreshing: false });
    try {
      const workRequest = this.data.sessionId
        ? api.getWorkSession(this.data.orderId, this.data.sessionId, { taskKey: 'review-work-list' })
        : api.getWorkList(this.data.orderId, undefined, { taskKey: 'review-work-list' });
      const [order, workList] = await Promise.all([
        api.getOrder(this.data.orderId, { taskKey: 'review-order' }),
        workRequest,
      ]);
      if (!this.gate.isCurrent(ticket)) return;
      if (!workList || !Array.isArray(workList.items) || !Array.isArray(workList.events)) {
        throw createAppError('INVALID_RESPONSE', '本趟记录响应格式异常，请重试');
      }
      this._order = order;
      this._rawHeaderFields =
        order && order.customFields && typeof order.customFields === 'object' && !Array.isArray(order.customFields)
          ? order.customFields
          : {};
      this._rawLineFields = new Map();
      ((order && Array.isArray(order.lines) ? order.lines : [])).forEach((line) => {
        if (!line || !line.id) return;
        this._rawLineFields.set(
          line.id,
          line.customFields && typeof line.customFields === 'object' && !Array.isArray(line.customFields)
            ? line.customFields
            : {},
        );
      });
      this._fieldRowsState = emptyFieldRowsState();
      this._fieldContextTicket = null;
      let workingList = workList;
      let contextChanged = '';
      let latestSite = null;
      let binding = null;
      if (this._reconfirmMode || (!this._frozen && !this.data.sessionId)) {
        binding = await contextSync.bindContextFromList(this.data.orderId, workList, {
          mode: this._reconfirmMode ? 'reconfirm' : 'entry',
          taskKey: 'review-context-bind',
        });
        if (!this.gate.isCurrent(ticket)) return;
        workingList = binding.list || workList;
        if (!workingList || !Array.isArray(workingList.items) || !Array.isArray(workingList.events)) {
          throw createAppError('INVALID_RESPONSE', '本趟记录响应格式异常，请重试');
        }
        this._frozen = binding.frozen || null;
        this._activeTrip = activeTripFromWorkList(workingList) || null;
        if (!this._frozen && (binding.noActiveTrip || binding.contextMissing)) {
          contextChanged = contextSync.noActiveTripMessage();
          latestSite = presentSiteContext(order, workingList);
        }
      } else {
        if (!this._frozen) {
          const frozen = freezeWorkContext(workList);
          if (frozen) this._frozen = frozen;
        }
        this._activeTrip = activeTripFromWorkList(workList) || null;
        const info = describeContextChange(this._frozen, workList);
        if (info.changed) {
          contextChanged = info.message;
          latestSite = presentSiteContext(order, workList);
        }
      }
      const site = this._frozen
        ? presentFrozenSiteContext(order, this._frozen, workingList)
        : presentSiteContext(order, workingList);
      const view = presentReview(order, workingList, this.data.lineId, site);
      this._shownList = workingList;
      const nextSessionId = this._frozen && this._frozen.sessionId ? this._frozen.sessionId : '';
      this.applyPatch(
        Object.assign(
          {
            view,
            sessionId: nextSessionId,
            loading: false,
            refreshing: false,
            error: '',
            busyItemId: '',
            contextChanged,
            latestSite,
          },
          pendingView(),
        ),
      );
      this.refreshReviewView();
      this.loadFieldRows(ticket, this._rawHeaderFields, this._rawLineFields);
      this.loadFieldContext(ticket);
      if (binding && binding.recoveryResult) {
        const message = describeRecoveryResult(binding.recoveryResult);
        this.applyPatch(Object.assign({ recoveryResult: message, busyItemId: '' }, pendingView()));
        wx.showToast({ title: message.title, icon: 'none' });
      }
      this._loadedOnce = true;
    } catch (error) {
      if (isCancelled(error) || !this.gate.isCurrent(ticket)) return;
      const message = errorText(error);
      this.applyPatch({ loading: false, refreshing: false, error: message });
      if (!silent) wx.showToast({ title: errorDisplayText(message, ERROR_FALLBACK.load), icon: 'none' });
    } finally {
      if (this.gate.isCurrent(ticket)) wx.stopPullDownRefresh();
    }
  },

  updateReplaceDialog(patch) {
    const nextDialog = Object.assign({}, this.data.replaceDialog, patch);
    if (Object.prototype.hasOwnProperty.call(patch, 'error')) {
      nextDialog.errorText = patch.error ? errorDisplayText(patch.error, ERROR_FALLBACK.replace) : '';
    }
    this.setData({ replaceDialog: nextDialog });
  },

  async applyRecoveryOutcome(result) {
    if (!result || result.state === 'none') {
      this.applyPatch(Object.assign({ recoveryResult: null }, pendingView()));
      return false;
    }
    const message = describeRecoveryResult(result);
    const resolved = ['received', 'history', 'resolved', 'applied'].includes(result.state);
    this.applyPatch(Object.assign({ recoveryResult: message, busyItemId: '' }, pendingView()));
    if (resolved) {
      wx.showToast({ title: message.title, icon: 'none' });
      await this.load(true);
    }
    return resolved;
  },

  async verifyPending() {
    if (this.data.busyItemId || this.data.replaceDialog.submitting) return;
    if (!getPendingAction()) {
      this.applyPatch(Object.assign({ recoveryResult: null }, pendingView()));
      return;
    }
    this.applyPatch({ busyItemId: 'pending', actionError: '' });
    try {
      const result = await workClient.recoverPendingAction();
      await this.applyRecoveryOutcome(result);
    } catch (error) {
      if (isCancelled(error)) return;
      this.applyPatch(
        Object.assign(
          { busyItemId: '', actionError: errorText(error) },
          pendingView(),
        ),
      );
    }
  },

  async retryPending() {
    if (this.data.busyItemId || this.data.replaceDialog.submitting) return;
    if (!getPendingAction()) {
      this.applyPatch(Object.assign({ recoveryResult: null }, pendingView()));
      return;
    }
    this.applyPatch({ busyItemId: 'pending', actionError: '' });
    try {
      const result = await workClient.retryPendingAction();
      await this.applyRecoveryOutcome(result);
    } catch (error) {
      if (isCancelled(error)) return;
      if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
        await this.refreshChangedContext(error);
        return;
      }
      if (isOutcomeUnknown(error)) {
        this.applyPatch(
          Object.assign(
            {
              busyItemId: '',
              recoveryResult: {
                tone: 'warning',
                title: '结果仍未确认',
                message: errorText(error),
              },
            },
            pendingView(),
          ),
        );
      } else {
        this.applyPatch(
          Object.assign(
            { busyItemId: '', actionError: errorText(error) },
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
      content: '隐藏只收起本机提示，不会清除未确认记录；提示保留期间仍会阻止新的登记，可随时重新打开核对。',
      confirmText: '仅隐藏提示',
      cancelText: '继续核对',
      success: (res) => {
        if (!res.confirm) return;
        try {
          workClient.hidePendingAction();
        } catch (error) {
          this.applyPatch({ actionError: errorText(error) });
          wx.showToast({ title: errorDisplayText(errorText(error), ERROR_FALLBACK.action), icon: 'none' });
        }
        this.applyPatch(pendingView());
      },
    });
  },

  reopenPending() {
    try {
      workClient.reopenPendingAction();
    } catch (error) {
      this.applyPatch({ actionError: errorText(error) });
      wx.showToast({ title: errorDisplayText(errorText(error), ERROR_FALLBACK.action), icon: 'none' });
    }
    this.applyPatch(pendingView());
  },

  async refreshChangedContext(error) {
    let latestList = null;
    try {
      latestList = await api.getWorkList(this.data.orderId, undefined, { taskKey: 'review-latest-context' });
    } catch (refreshError) {
      latestList = null;
    }
    const info = describeContextChange(this._frozen, latestList);
    const message = latestList ? info.message : (error && error.message) || info.message;
    const latestSite = latestList ? presentSiteContext(this._order, latestList) : null;
    this.applyPatch(
      Object.assign(
        {
          actionError: message,
          contextChanged: message,
          latestSite,
          busyItemId: '',
        },
        pendingView(),
      ),
    );
    wx.showToast({ title: '原趟已变化，请核对后重新确认', icon: 'none' });
  },

  async reconfirmContext() {
    if (this.data.busyItemId || this.data.replaceDialog.submitting || this.data.loading) return;
    this.applyPatch({ busyItemId: 'pending', actionError: '' });
    try {
      const beforeFrozen = this._frozen || null;
      const clearance = await pendingRelease.reconcilePendingForReconfirm();
      if (!clearance.cleared) {
        this.applyPatch(
          Object.assign(
            {
              busyItemId: '',
              actionError: clearance.message || '无法解除上一笔，未确认记录已保留',
              ...(clearance.cancelled ? { actionErrorCode: 'PENDING_RELEASE_CANCELLED' } : {}),
            },
            pendingView(),
          ),
        );
        if (!clearance.cancelled) {
          wx.showToast({
            title: errorDisplayText(clearance.message || '无法解除上一笔，已保留', ERROR_FALLBACK.action),
            icon: 'none',
          });
        }
        return;
      }
      const recovery = clearance.recoveryResult || null;
      this._frozen = null;
      this._activeTrip = null;
      this._replaceDraft = null;
      this._expandedOverrides = {};
      this._filter = 'all';
      this.updateReplaceDialog({
        show: false,
        itemId: '',
        sessionId: '',
        lineId: '',
        lineNo: 0,
        barcode: '',
        reason: '',
        submitting: false,
        error: '',
      });
      this.applyPatch({
        contextChanged: '',
        latestSite: null,
        actionError: '',
        recoveryResult: null,
        sessionId: '',
        busyItemId: '',
      });
      this._reconfirmMode = true;
      try {
        await this.load(false);
      } finally {
        this._reconfirmMode = false;
      }
      if (frozenIdentitiesDiffer(beforeFrozen, this._frozen)) {
        // 跨趟/换车号或旧作业次失效：旧换包草稿与输入清空，不得带入新趟。
        this._replaceDraft = null;
        this.updateReplaceDialog({
          show: false,
          itemId: '',
          sessionId: '',
          lineId: '',
          lineNo: 0,
          barcode: '',
          reason: '',
          submitting: false,
          error: '',
        });
        this.applyPatch({ recoveryResult: null, actionError: '' });
      }
      if (recovery) {
        const message = describeRecoveryResult(recovery);
        const settled = ['received', 'history', 'resolved', 'applied', 'rejected'].includes(recovery.state);
        this.applyPatch(
          Object.assign(
            {
              recoveryResult: message,
              busyItemId: '',
              actionError: settled ? '' : recovery.message || '',
            },
            pendingView(),
          ),
        );
        if (settled) wx.showToast({ title: message.title, icon: 'none' });
      } else if (clearance.releaseResult && clearance.releaseResult.released) {
        this.applyPatch({ busyItemId: '' });
        wx.showToast({ title: '已核对上一笔并重新确认当前现场', icon: 'none' });
      } else {
        this.applyPatch(Object.assign({ busyItemId: '' }, pendingView()));
      }
    } catch (error) {
      if (isCancelled(error)) {
        this.applyPatch({ busyItemId: '' });
        return;
      }
      this.applyPatch(Object.assign({ busyItemId: '', actionError: errorText(error) }, pendingView()));
      wx.showToast({ title: errorDisplayText(errorText(error), ERROR_FALLBACK.action), icon: 'none' });
    }
  },

  async releasePending() {
    if (this.data.busyItemId || this.data.replaceDialog.submitting || this.data.loading) return;
    if (!getPendingAction()) {
      this.applyPatch(pendingView());
      return;
    }
    this.applyPatch({ busyItemId: 'pending', actionError: '' });
    try {
      const result = await pendingRelease.releasePendingConfirmed();
      await this.applyPendingReleaseResult(result);
    } catch (error) {
      if (isCancelled(error)) {
        this.applyPatch({ busyItemId: '' });
        return;
      }
      this.applyPatch(Object.assign({ busyItemId: '', actionError: errorText(error) }, pendingView()));
      wx.showToast({ title: errorDisplayText(errorText(error), ERROR_FALLBACK.action), icon: 'none' });
    }
  },

  async applyPendingReleaseResult(result) {
    if (!result || result.state === 'none') {
      this.applyPatch(Object.assign({ busyItemId: '' }, pendingView()));
      return;
    }
    if (result.cancelled || result.state === 'cancelled') {
      this.applyPatch(Object.assign({ busyItemId: '', actionError: '' }, pendingView()));
      return;
    }
    if (result.blocked || result.state === 'blocked') {
      this.applyPatch(
        Object.assign(
          {
            busyItemId: '',
            actionError: result.message || '无法解除上一笔，未确认记录已保留',
          },
          pendingView(),
        ),
      );
      return;
    }
    if (result.released) {
      this._replaceDraft = null;
      this.applyPatch(
        Object.assign(
          {
            busyItemId: '',
            recoveryResult: {
              tone: 'success',
              title: '上一笔已核对未生效并解除',
              message:
                '已核对确认原趟已变化、上一笔未生效，本机未确认记录已解除。请点击“重新读取并按当前现场确认”后继续。',
            },
            actionError: '',
          },
          pendingView(),
        ),
      );
      wx.showToast({ title: '已核对未生效并解除上一笔', icon: 'none' });
      return;
    }
    if (['received', 'history', 'applied', 'resolved', 'rejected'].includes(result.state)) {
      await this.applyRecoveryOutcome(result);
      return;
    }
    if (result.state === 'conflict') {
      const message = describeRecoveryResult(result);
      this.applyPatch(
        Object.assign(
          {
            busyItemId: '',
            actionError: message.message,
            recoveryResult: message,
          },
          pendingView(),
        ),
      );
      return;
    }
    this.applyPatch(Object.assign({ busyItemId: '' }, pendingView()));
  },

  findValidItem(itemId) {
    return ((this.data.view && this.data.view.validItems) || []).find((item) => item.id === itemId) || null;
  },

  revokeItem(event) {
    if (this.data.busyItemId || this.data.replaceDialog.submitting) return;
    if (getPendingAction()) {
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      this.applyPatch(pendingView());
      return;
    }
    if (!this._frozen || !this._frozen.sessionId) {
      this.applyPatch({
        actionError: '当前没有可用的活动趟作业身份，请重新读取并按当前现场确认后再操作',
      });
      wx.showToast({ title: '当前没有可用的活动趟，不能撤回', icon: 'none' });
      return;
    }
    const item = this.findValidItem(event.currentTarget.dataset.id);
    if (!item) return;
    const itemLabel = item.isSelect ? item.bucketText || '选件重' : item.barcodeText || '条码待确认';
    wx.showModal({
      title: '撤回本条记录',
      content: `确认撤回第 ${item.lineNo} 行（${itemLabel}，${item.quantityText} / ${item.weightText}）？原记录保留为已撤回历史，不计入本趟已记；实发与库存以网页端确认为准。`,
      confirmText: '确认撤回',
      cancelText: '取消',
      success: async (res) => {
        if (!res.confirm) return;
        this.applyPatch({ busyItemId: item.id, actionError: '', recoveryResult: null });
        try {
          const outcome = await workClient.revokeItem(this.data.orderId, item.sessionId, item.id, this._frozen);
          await this.applyRecoveryOutcome(outcome);
        } catch (error) {
          if (isCancelled(error)) return;
          if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
            this.applyPatch({ busyItemId: '' });
            await this.refreshChangedContext(error);
            return;
          }
          if (isOutcomeUnknown(error)) {
            this.applyPatch(
              Object.assign(
                {
                  busyItemId: '',
                  recoveryResult: {
                    tone: 'warning',
                    title: '撤回结果未确认',
                    message: `${errorDisplayText(errorText(error), ERROR_FALLBACK.action)}。请先核对本趟记录，必要时重试上一笔。`,
                  },
                },
                pendingView(),
              ),
            );
            return;
          }
          this.applyPatch(
            Object.assign(
              { busyItemId: '', actionError: errorText(error) },
              pendingView(),
            ),
          );
          wx.showToast({ title: errorDisplayText(errorText(error), ERROR_FALLBACK.action), icon: 'none' });
        }
      },
    });
  },

  replaceGuard(item) {
    const frozen = this._frozen;
    if (!frozen || !frozen.sessionId) {
      return '当前没有可用的活动趟作业身份，请先重新读取并按当前现场确认后再换包。';
    }
    if (!this._activeTrip) {
      return '当前没有活动趟，不能换包；请等待网页端开启活动趟并重新确认现场后再操作。';
    }
    if (!frozenMatchesActiveTrip(frozen, this._activeTrip)) {
      return '原作业次已不是当前活动趟（旧作业次或旧趟），不能继续换包；请重新确认当前现场后再操作。';
    }
    if (!item) return '未找到要换包的有效作业项，请刷新清单后重试。';
    if (String(item.sessionId) !== String(frozen.sessionId)) {
      return '该作业项属于旧作业次或其他作业次，不能挂到当前趟换包；请刷新清单后重试。';
    }
    return '';
  },

  openReplace(event) {
    if (this.data.busyItemId || this.data.replaceDialog.submitting) return;
    if (getPendingAction()) {
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      this.applyPatch(pendingView());
      return;
    }
    const item = this.findValidItem(event.currentTarget.dataset.id);
    if (!item) return;
    const guardMessage = this.replaceGuard(item);
    if (guardMessage) {
      this.applyPatch({ actionError: guardMessage });
      wx.showToast({ title: errorDisplayText(guardMessage, ERROR_FALLBACK.action), icon: 'none' });
      return;
    }
    if (item.isSelect) {
      wx.navigateTo({
        url:
          `/pages/bucket/index?orderId=${encodeURIComponent(this.data.orderId)}` +
          `&lineId=${encodeURIComponent(item.lineId)}` +
          `&replaceItemId=${encodeURIComponent(item.id)}` +
          `&sessionId=${encodeURIComponent(item.sessionId)}`,
      });
      return;
    }
    this._replaceDraft = null;
    this.updateReplaceDialog({
      show: true,
      itemId: item.id,
      sessionId: item.sessionId,
      lineId: item.lineId,
      lineNo: item.lineNo,
      barcode: '',
      reason: '',
      submitting: false,
      error: '',
    });
  },

  closeReplace() {
    if (this.data.replaceDialog.submitting) return;
    this.updateReplaceDialog({ show: false });
  },

  replaceBarcodeChanged(event) {
    const barcode = String(eventValue(event) || '');
    if (barcode !== this.data.replaceDialog.barcode) this._replaceDraft = null;
    this.updateReplaceDialog({ barcode, error: '' });
  },

  /** 弹窗内“清除”新条码：与手动改写条码一致，丢弃旧草稿并清掉上一轮错误提示。 */
  clearReplaceBarcode() {
    if (this.data.replaceDialog.submitting) return;
    if (this.data.replaceDialog.barcode !== '' || this.data.replaceDialog.error) this._replaceDraft = null;
    this.updateReplaceDialog({ barcode: '', error: '' });
  },

  replaceReasonChanged(event) {
    this.updateReplaceDialog({ reason: String(eventValue(event) || '') });
  },

  async submitReplace() {
    const dialog = this.data.replaceDialog;
    if (dialog.submitting) return;
    const validation = validateBarcodeInput(dialog.barcode);
    if (validation) {
      this.updateReplaceDialog({ error: validation });
      return;
    }
    if (getPendingAction()) {
      this.updateReplaceDialog({ error: workClient.PENDING_MESSAGE });
      this.applyPatch(pendingView());
      return;
    }
    if (!this._frozen || !this._frozen.sessionId) {
      this.updateReplaceDialog({ error: '当前没有可用的活动趟作业身份，请重新确认当前现场后再操作' });
      this.applyPatch({
        actionError: '当前没有可用的活动趟作业身份，请重新读取并按当前现场确认后再操作',
      });
      return;
    }
    const guardMessage = this.replaceGuard({ id: dialog.itemId, sessionId: dialog.sessionId });
    if (guardMessage || String(dialog.sessionId) !== String(this._frozen.sessionId)) {
      const message = guardMessage || '换包目标不属于当前作业次，不能挂到当前趟；请关闭后重新选择。';
      this.updateReplaceDialog({ error: message });
      this.applyPatch({ actionError: message });
      return;
    }
    this.updateReplaceDialog({ submitting: true, error: '' });
    try {
      if (
        !this._replaceDraft ||
        !this._replaceDraft.body ||
        this._replaceDraft.body.barcode !== dialog.barcode ||
        this._replaceDraft.body.lineId !== dialog.lineId ||
        this._replaceDraft.body.entryMethod !== 'manual'
      ) {
        this._replaceDraft = workClient.buildBarcodeDraft(dialog.lineId, dialog.barcode, 'manual');
      }
      const reason = String(dialog.reason || '').trim() || null;
      const outcome = await workClient.replaceItem(
        this.data.orderId,
        dialog.sessionId,
        dialog.itemId,
        this._replaceDraft.body,
        reason,
        this._frozen,
      );
      const message = describeRecoveryResult(outcome);
      if (outcome.state === 'applied') {
        this._replaceDraft = null;
        this.updateReplaceDialog({ show: false, submitting: false, error: '', barcode: '', reason: '' });
        await this.applyRecoveryOutcome(outcome);
        return;
      }
      this.updateReplaceDialog({ submitting: false, error: message.message });
      this.applyPatch(Object.assign({ recoveryResult: message }, pendingView()));
    } catch (error) {
      if (isCancelled(error)) return;
      if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
        this.updateReplaceDialog({ show: false, submitting: false, error: '' });
        await this.refreshChangedContext(error);
        return;
      }
      if (isOutcomeUnknown(error)) {
        this.updateReplaceDialog({ show: false, submitting: false, error: '' });
        this.applyPatch(
          Object.assign(
            {
              recoveryResult: {
                tone: 'warning',
                title: '换包结果未确认',
                message: `${errorDisplayText(errorText(error), ERROR_FALLBACK.action)}。请先核对本趟记录，必要时重试上一笔。`,
              },
            },
            pendingView(),
          ),
        );
        return;
      }
      this.updateReplaceDialog({ submitting: false, error: errorText(error) });
    }
  },
});

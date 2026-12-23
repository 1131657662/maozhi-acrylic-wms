const api = require('../../utils/api');
const { REQUEST } = require('../../utils/constants');
const { createAppError, errorText, isCancelled, isOutcomeUnknown } = require('../../utils/errors');
const { scanBarcode } = require('../../utils/scanner');
const workClient = require('../../utils/work-client');
const { getPendingAction } = require('../../utils/pending-action');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const { describePendingAction } = require('../../utils/work-recovery');
const pendingRelease = require('../../utils/pending-release');
const { validateBarcodeInput, pendingView } = require('../../utils/barcode-entry');
const { presentLineOps } = require('../../utils/ops-present');
const { orderStatusLabel, orderStatusTone } = require('../../utils/labels');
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
const {
  overlayFrozenSession,
  presentSiteContext,
  presentFrozenSiteContext,
  describeContextChange,
  frozenIdentitiesDiffer,
  sourceNavigationQuery,
} = require('../../utils/work-context');
const contextSync = require('../../utils/context-sync');

function emptySwitchSheet() {
  return { show: false };
}

Page({
  data: {
    orderId: '',
    lineId: '',
    context: null,
    progress: null,
    recentBarcodes: [],
    loading: false,
    error: '',
    barcode: '',
    scanning: false,
    submitting: false,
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
  },

  onLoad(options) {
    const orderId = options && options.orderId ? decodeURIComponent(options.orderId) : '';
    const lineId = options && options.lineId ? decodeURIComponent(options.lineId) : '';
    this.setData(Object.assign({ orderId, lineId }, pendingView()));
    if (!orderId || !lineId) {
      this.setData({ error: '缺少原行引用，请返回发货详情重新选择原行' });
      return;
    }
    this.loadContext();
  },

  onShow() {
    if (!this.data.orderId) return;
    this.setData(pendingView());
    if (this._refreshOnShow && this.data.context && !this.data.loading) {
      // 从本行记录返回：重新读取进度与最近有效条码（保留当前输入与反馈）。
      this._refreshOnShow = false;
      this.loadContext();
      return;
    }
    if (!this.data.context && !this.data.loading) this.loadContext();
  },

  onUnload() {
    invalidateFieldLoads(this);
  },

  retry() {
    this.loadContext();
  },

  applyWorkspaceList(list) {
    if (!list || !this._order) return null;
    const shownList = overlayFrozenSession(list, this._frozen);
    this._list = shownList;
    const site = this._frozen
      ? presentFrozenSiteContext(this._order, this._frozen, shownList)
      : presentSiteContext(this._order, shownList);
    const ops = presentLineOps(this._order, this.data.lineId, shownList, { frozen: this._frozen, site });
    if (!ops) return null;
    invalidateFieldLoads(this);
    this.setData({
      context: Object.assign({}, ops.header, this.lineFieldPatch()),
      progress: ops.progress,
      recentBarcodes: ops.recentBarcodes,
    });
    this.loadLineFieldRows();
    return ops;
  },

  lineFieldPatch() {
    const patch = { fieldRows: this._lineFieldRows || [] };
    if (this._lineProductFieldRows && this._lineProductFieldRows.length) {
      patch.productFieldRows = this._lineProductFieldRows;
    }
    if (this._lineBatchFieldRows && this._lineBatchFieldRows.length) {
      patch.batchFieldRows = this._lineBatchFieldRows;
    }
    if (this._lineOwnerFieldRows && this._lineOwnerFieldRows.length) {
      patch.ownerFieldRows = this._lineOwnerFieldRows;
    }
    return patch;
  },

  applyLineFieldPatch() {
    const next = Object.assign({}, this.data.context, this.lineFieldPatch());
    if (!this._lineProductFieldRows || !this._lineProductFieldRows.length) delete next.productFieldRows;
    if (!this._lineBatchFieldRows || !this._lineBatchFieldRows.length) delete next.batchFieldRows;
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
        ? fieldContextLineTypes(context, expectedLineId, 'outbound_line')
        : [];
      if (!contextUsable && hasAnyCustomFieldValue(raw)) types.push('outbound_line');
      if (!types.length) {
        this._lineFieldRows = [];
        this._lineProductFieldRows = [];
        this._lineBatchFieldRows = [];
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
        this._lineBatchFieldRows = nextRows.batchFieldRows || [];
        this._lineOwnerFieldRows = nextRows.ownerFieldRows || [];
        this.applyLineFieldPatch();
      });
    });
  },

  loadSameVehicle(vehicleNo) {
    const vehicle = typeof vehicleNo === 'string' ? vehicleNo.trim() : '';
    if (!vehicle || vehicle === '车号待确认') {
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

  async loadContext() {
    if (this.data.loading) return;
    this.setData({ loading: true, error: '' });
    try {
      const [order, initialList] = await Promise.all([
        api.getOrder(this.data.orderId, { taskKey: 'scan-context' }),
        api.getWorkList(this.data.orderId, undefined, { taskKey: 'scan-work-list' }),
      ]);
      this._order = order;
      const orderLines = order && Array.isArray(order.lines) ? order.lines : [];
      const currentLine = orderLines.find((line) => line && line.id === this.data.lineId);
      this._lineRawFields =
        currentLine &&
        currentLine.customFields &&
        typeof currentLine.customFields === 'object' &&
        !Array.isArray(currentLine.customFields)
          ? currentLine.customFields
          : {};
      this._lineFieldRows = [];
      this._lineProductFieldRows = [];
      this._lineBatchFieldRows = [];
      this._lineOwnerFieldRows = [];
      let workList = initialList;
      let binding = null;
      if (!this._frozen) {
        binding = await contextSync.bindContextFromList(this.data.orderId, initialList, {
          mode: this._reconfirmMode ? 'reconfirm' : 'entry',
          taskKey: 'scan-context-bind',
        });
        workList = binding.list || initialList;
        if (binding.frozen) this._frozen = binding.frozen;
      }
      if (this._frozen && workList && workList.session && workList.session.id !== this._frozen.sessionId) {
        try {
          const frozenList = await api.getWorkList(this.data.orderId, this._frozen.sessionId, {
            taskKey: 'scan-frozen-list',
          });
          if (frozenList && Array.isArray(frozenList.items)) workList = frozenList;
        } catch (error) {
          // 冻结身份不变；展示仍以冻结会话为准的已取清单。
        }
      }
      const shownList = overlayFrozenSession(workList, this._frozen);
      const site = this._frozen
        ? presentFrozenSiteContext(order, this._frozen, shownList)
        : presentSiteContext(order, shownList);
      const ops = presentLineOps(order, this.data.lineId, shownList, { frozen: this._frozen, site });
      if (!ops) {
        throw createAppError('LINE_NOT_IN_ORDER', '所选原行不在当前出库单中，请返回发货详情重新选择');
      }
      this._list = shownList;
      let contextChanged = '';
      let latestSite = null;
      if (!this._frozen && binding && (binding.noActiveTrip || binding.contextMissing)) {
        contextChanged = contextSync.noActiveTripMessage();
        latestSite = presentSiteContext(order, shownList);
      }
      invalidateFieldLoads(this);
      this.setData(
        Object.assign(
          {
            context: Object.assign({}, ops.header, this.lineFieldPatch()),
            progress: ops.progress,
            recentBarcodes: ops.recentBarcodes,
            loading: false,
            error: '',
            contextChanged,
            latestSite,
          },
          pendingView(),
        ),
      );
      this.loadLineFieldRows();
      this.loadSameVehicle(ops.header.vehicleNo);
      if (binding && binding.recoveryResult) {
        const message = describeRecoveryResult(binding.recoveryResult);
        this.setData(Object.assign({ result: message, unknown: Boolean(getPendingAction()) }, pendingView()));
        wx.showToast({ title: message.title, icon: 'none' });
      }
    } catch (error) {
      if (isCancelled(error)) return;
      const message = errorText(error);
      this.setData({ loading: false, error: message });
    }
  },

  goManual() {
    if (this.data.submitting) return;
    wx.redirectTo({
      url: `/pages/manual/index?orderId=${encodeURIComponent(this.data.orderId)}&lineId=${encodeURIComponent(this.data.lineId)}`,
    });
  },

  goBucket() {
    if (this.data.submitting) return;
    if (!this.data.context || !this.data.context.isPieceWeight) {
      wx.showToast({ title: '本行按包/吨计量，不适用选件重', icon: 'none' });
      return;
    }
    wx.redirectTo({
      url: `/pages/bucket/index?orderId=${encodeURIComponent(this.data.orderId)}&lineId=${encodeURIComponent(this.data.lineId)}`,
    });
  },

  goLineRecord() {
    if (this.data.submitting) return;
    this._refreshOnShow = true;
    wx.navigateTo({
      url:
        `/pages/line-record/index?orderId=${encodeURIComponent(this.data.orderId)}` +
        `&lineId=${encodeURIComponent(this.data.lineId)}&from=scan` +
        sourceNavigationQuery(this._frozen),
    });
  },

  goReview() {
    const sessionId =
      this._frozen && this._frozen.sessionId ? `&sessionId=${encodeURIComponent(this._frozen.sessionId)}` : '';
    wx.navigateTo({
      url: `/pages/review/index?orderId=${encodeURIComponent(this.data.orderId)}&lineId=${encodeURIComponent(this.data.lineId)}${sessionId}`,
    });
  },

  openSwitchSheet() {
    if (!this.data.hasOtherSameVehicle) return;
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
    // 先进入目标单详情核对收货方与原行，再进入登记；不把当前条码/输入带过去。
    wx.navigateTo({
      url: `/pages/detail/index?id=${encodeURIComponent(target.id)}`,
    });
  },

  async scan() {
    if (this.data.scanning || this.data.submitting) return;
    if (!this.data.context) {
      this.setData({ actionError: '原行信息尚未加载成功，请重试加载', actionErrorCode: 'CONTEXT_MISSING' });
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
    const pending = getPendingAction();
    if (pending) {
      this.setData({ pendingNotice: { text: describePendingAction(pending) } });
      wx.showToast({ title: workClient.PENDING_MESSAGE, icon: 'none' });
      return;
    }
    this.setData({ scanning: true, actionError: '', actionErrorCode: '', result: null, unknown: false });
    let barcode = '';
    try {
      barcode = await scanBarcode();
    } catch (error) {
      if (error.code === 'SCAN_CANCELLED') {
        this.setData({ scanning: false, actionError: errorText(error), actionErrorCode: error.code });
      } else {
        this.setData({ scanning: false, actionError: errorText(error), actionErrorCode: error.code || 'SCAN_FAILED' });
        wx.showToast({ title: errorText(error), icon: 'none' });
      }
      return;
    }
    // 扫码成功即按当前原行直接登记一包（同一次用户动作，无第二确认）；幂等/原趟/结果未知沿用 R4。
    this.setData({ barcode, scanning: false });
    await this.submit();
  },

  async submit() {
    if (this.data.submitting) return;
    const barcode = this.data.barcode;
    const validation = validateBarcodeInput(barcode);
    if (validation) {
      this.setData({ actionError: validation, actionErrorCode: 'VALIDATION_ERROR' });
      return;
    }
    if (!this.data.context) {
      this.setData({ actionError: '原行信息尚未加载成功，请重试加载' });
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
      const frozen = this._frozen;
      if (!frozen || !frozen.sessionId) {
        throw createAppError('WORK_CONTEXT_MISSING', '尚未取得本页当前本趟信息，请刷新现场信息后重试');
      }
      if (
        !this._draft ||
        !this._draft.body ||
        this._draft.body.barcode !== barcode ||
        this._draft.body.lineId !== this.data.lineId ||
        this._draft.body.entryMethod !== 'scan'
      ) {
        this._draft = workClient.buildBarcodeDraft(this.data.lineId, barcode, 'scan');
      }
      const outcome = await workClient.addItem(this.data.orderId, frozen.sessionId, this._draft.body, frozen);
      this.applyRecoveryResult(outcome);
    } catch (error) {
      if (isCancelled(error)) return;
      await this.handleActionError(error);
    } finally {
      this.setData({ submitting: false, scanning: false });
    }
  },

  async handleActionError(error) {
    if (error && (error.tripChanged || error.code === 'WORK_TRIP_CHANGED')) {
      await this.refreshChangedContext(error);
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
      latestList = await api.getWorkList(this.data.orderId, undefined, { taskKey: 'scan-latest-context' });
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
      this._frozen = null;
      this._draft = null;
      this.setData({
        contextChanged: '',
        latestSite: null,
        result: null,
        unknown: false,
        actionError: '',
        actionErrorCode: '',
        submitting: false,
      });
      this._reconfirmMode = true;
      try {
        await this.loadContext();
      } finally {
        this._reconfirmMode = false;
      }
      if (frozenIdentitiesDiffer(beforeFrozen, this._frozen)) {
        // 切到不同趟/车号或旧作业次失效：旧条码与旧草稿不得带入新趟，必须重新扫码/输入。
        this._draft = null;
        this.setData({ barcode: '', actionError: '', actionErrorCode: '', result: null, unknown: false });
      }
      if (recovery) {
        this.applyRecoveryResult(recovery);
      } else if (clearance.releaseResult && clearance.releaseResult.released) {
        this.setData({ submitting: false, unknown: false });
        wx.showToast({ title: '已核对未提交并解除', icon: 'none' });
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
      this.applyRecoveryResult(result);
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

  applyRecoveryResult(result) {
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
        result: message,
        unknown: Boolean(pendingAfter),
        actionError: result.state === 'conflict' ? message.message : cleared ? '' : this.data.actionError,
        actionErrorCode:
          result.state === 'conflict'
            ? result.code || 'CLIENT_KEY_CONFLICT_OR_TARGET'
            : cleared
              ? ''
              : this.data.actionErrorCode,
        submitting: false,
      },
      pendingView(),
    );
    if (resolved && result.type !== 'session') {
      this._draft = null;
      update.barcode = '';
      if (result.list) this.applyWorkspaceList(result.list);
    }
    this.setData(update);
    if (cleared) wx.showToast({ title: message.title, icon: 'none' });
  },

  async refreshAfterSessionRecovery(result) {
    const beforeFrozen = this._frozen || null;
    this._frozen = null;
    this._draft = null;
    this._reconfirmMode = true;
    try {
      await this.loadContext();
    } finally {
      this._reconfirmMode = false;
    }
    if (frozenIdentitiesDiffer(beforeFrozen, this._frozen)) {
      this._draft = null;
      this.setData({ barcode: '' });
    }
    this.applyRecoveryResult(result);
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
        this.applyRecoveryResult(result);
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
      } else {
        this.applyRecoveryResult(result);
      }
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

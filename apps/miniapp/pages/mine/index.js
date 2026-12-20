const api = require('../../utils/api');
const auth = require('../../utils/auth');
const { createAppError, errorText, isCancelled } = require('../../utils/errors');
const { getToken } = require('../../utils/session');
const { getPendingAction } = require('../../utils/pending-action');
const { pendingView } = require('../../utils/barcode-entry');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const workClient = require('../../utils/work-client');
const pendingRelease = require('../../utils/pending-release');
const recentStore = require('../../utils/recent');
const mineView = require('../../utils/mine-view');

/** 库存概览一次读取上限（服务端 maxPageSize=100）；汇总始终取服务端 summary。 */
const STOCK_OVERVIEW_PAGE_SIZE = 100;
/** 我的作业首页一次读取上限（服务端 maxPageSize=50）；完整记录在“作业记录”分页查看。 */
const WORK_OVERVIEW_PAGE_SIZE = 50;

Page({
  data: {
    me: null,
    meLoading: false,
    meError: '',
    stock: null,
    stockLoading: false,
    stockError: '',
    work: null,
    workLoading: false,
    workError: '',
    recentItems: [],
    recentVisible: [],
    recentRefCount: 0,
    recentHasRefs: false,
    recentExpanded: false,
    recentLoading: false,
    recentError: '',
    recentNotice: '',
    pendingNotice: null,
    pendingHidden: false,
    pendingCanRecover: false,
    pendingOtherAccount: false,
    pendingReleasable: false,
    pendingText: '',
    loggingOut: false,
    unbinding: false,
  },

  onLoad() {
    this._recentSeq = 0;
  },

  onShow() {
    if (!getToken()) {
      wx.reLaunch({ url: '/pages/login/index' });
      return;
    }
    this.refreshPending();
    this.refreshMe();
    this.refreshStock();
    this.refreshWork();
    this.refreshRecent();
  },

  refreshPending() {
    this.setData(pendingView());
  },

  clearPendingNotice() {
    if (!getPendingAction()) return;
    wx.showModal({
      title: '隐藏未确认提示',
      content: '隐藏只收起本机提示，不会清除未确认的登记；请到本趟复核或重新打开提示核对。',
      confirmText: '仅隐藏提示',
      cancelText: '取消',
      success: (res) => {
        if (!res.confirm) return;
        try {
          workClient.hidePendingAction();
        } catch (error) {
          wx.showToast({ title: errorText(error), icon: 'none' });
        }
        this.refreshPending();
      },
    });
  },

  reopenPending() {
    try {
      workClient.reopenPendingAction();
    } catch (error) {
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
    this.refreshPending();
  },

  async releasePending() {
    if (!getPendingAction()) {
      this.refreshPending();
      return;
    }
    try {
      const result = await pendingRelease.releasePendingConfirmed();
      if (result && result.cancelled) {
        this.refreshPending();
        return;
      }
      if (result && result.blocked) {
        wx.showToast({ title: result.message || '暂时无法解除，未确认的登记已保留', icon: 'none' });
      } else if (result && result.released) {
        wx.showToast({ title: '已核对未提交并解除', icon: 'none' });
      } else if (result && result.state === 'conflict') {
        wx.showToast({ title: result.message || '记录内容或目标状态冲突，未解除', icon: 'none' });
      } else if (result && ['received', 'history', 'applied', 'resolved', 'rejected'].includes(result.state)) {
        wx.showToast({ title: describeRecoveryResult(result).title, icon: 'none' });
      }
    } catch (error) {
      wx.showToast({ title: errorText(error), icon: 'none' });
    }
    this.refreshPending();
  },

  goReviewFromPending() {
    const pending = getPendingAction();
    if (!pending || !pending.orderId) return;
    wx.navigateTo({
      url:
        `/pages/review/index?orderId=${encodeURIComponent(pending.orderId)}` +
        (pending.sessionId ? `&sessionId=${encodeURIComponent(pending.sessionId)}` : ''),
    });
  },

  // ———————————————— 身份 ————————————————

  retryMe() {
    this.refreshMe();
  },

  async refreshMe() {
    if (this.data.meLoading) return;
    this.setData({ meLoading: true, meError: '' });
    try {
      const me = await auth.getMe();
      this.setData({ me: mineView.presentMe(me), meLoading: false, meError: '' });
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ meLoading: false });
        return;
      }
      this.setData({ meLoading: false, meError: errorText(error) });
    }
  },

  // ———————————————— 仓库库存概览（只读双层） ————————————————

  retryStock() {
    this.refreshStock();
  },

  async refreshStock() {
    if (this.data.stockLoading) return;
    this.setData({ stockLoading: true, stockError: '' });
    let primaryError = null;
    try {
      if (typeof api.getMiniappStockWarehouses === 'function') {
        try {
          const summary = await api.getMiniappStockWarehouses({ taskKey: 'mine-stock-warehouses' });
          if (!summary || typeof summary !== 'object' || !summary.aggregate || !summary.buckets) {
            throw createAppError('INVALID_RESPONSE', '库存概览暂时无法读取，请稍后重试');
          }
          this.setData({
            stock: mineView.presentStockWarehouses(summary),
            stockLoading: false,
            stockError: '',
          });
          return;
        } catch (error) {
          if (isCancelled(error)) {
            this.setData({ stockLoading: false });
            return;
          }
          primaryError = error;
        }
      }
      // 兼容暂未提供分仓双层汇总的服务：退回双层列表，仅据已返回记录归并分仓并标注“部分”。
      const result = await api.listMiniappStock(
        { page: 1, pageSize: STOCK_OVERVIEW_PAGE_SIZE },
        { taskKey: 'mine-stock' },
      );
      if (!result || typeof result !== 'object' || !result.aggregate || !result.buckets) {
        throw primaryError || createAppError('INVALID_RESPONSE', '库存概览暂时无法读取，请稍后重试');
      }
      this.setData({ stock: mineView.presentStockOverview(result), stockLoading: false, stockError: '' });
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ stockLoading: false });
        return;
      }
      this.setData({ stockLoading: false, stockError: errorText(primaryError || error) });
    }
  },

  // ———————————————— 我的作业（仅本人记录） ————————————————

  retryWork() {
    this.refreshWork();
  },

  async refreshWork() {
    if (this.data.workLoading) return;
    this.setData({ workLoading: true, workError: '' });
    try {
      const result = await api.listWorkHistory(
        { page: 1, pageSize: WORK_OVERVIEW_PAGE_SIZE },
        { taskKey: 'mine-work' },
      );
      if (!result || !Array.isArray(result.items) || typeof result.total !== 'number') {
        throw createAppError('INVALID_RESPONSE', '我的作业暂时无法读取，请稍后重试');
      }
      this.setData({ work: mineView.presentMineWork(result), workLoading: false, workError: '' });
    } catch (error) {
      if (isCancelled(error)) {
        this.setData({ workLoading: false });
        return;
      }
      this.setData({ workLoading: false, workError: errorText(error) });
    }
  },

  openWork(event) {
    const dataset = (event && event.currentTarget && event.currentTarget.dataset) || {};
    const orderId = dataset.orderId;
    const sessionId = dataset.sessionId;
    if (!orderId) return;
    wx.navigateTo({
      url:
        `/pages/review/index?orderId=${encodeURIComponent(orderId)}` +
        (sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ''),
    });
  },

  // ———————————————— 最近查看（本机引用，最多 8 条，首页最多 2 条） ————————————————

  retryRecent() {
    this.refreshRecent();
  },

  async refreshRecent() {
    const ticket = ++this._recentSeq;
    const refs = recentStore.readRecent();
    if (!refs.length) {
      this.setData({
        recentItems: [],
        recentVisible: [],
        recentRefCount: 0,
        recentHasRefs: false,
        recentExpanded: false,
        recentLoading: false,
        recentError: '',
        recentNotice: '',
      });
      return;
    }
    this.setData({ recentLoading: true, recentError: '', recentNotice: '' });
    const results = await Promise.all(
      refs.map(async (ref) => {
        try {
          if (ref.type === recentStore.RECENT_TYPES.INBOUND) {
            const receipt = await api.getInbound(ref.id);
            const view = mineView.presentRecentInbound(ref, receipt);
            if (!view) throw createAppError('INVALID_RESPONSE', '最近查看暂时无法读取');
            return { ref, view, error: null };
          }
          const order = await api.getOrder(ref.id);
          const view = mineView.presentRecentOutbound(ref, order);
          if (!view) throw createAppError('INVALID_RESPONSE', '最近查看暂时无法读取');
          return { ref, view, error: null };
        } catch (error) {
          return { ref, view: null, error };
        }
      }),
    );
    if (ticket !== this._recentSeq) return;
    const items = [];
    let removed = 0;
    let failed = 0;
    results.forEach((entry) => {
      if (entry.view) {
        items.push(entry.view);
        return;
      }
      if (mineView.isGoneRecentError(entry.error)) {
        recentStore.removeRecent(entry.ref.type, entry.ref.id);
        removed += 1;
      } else {
        failed += 1;
      }
    });
    const notices = [];
    if (removed > 0) notices.push(`已移除 ${removed} 条已删除或不可查看的记录`);
    let recentError = '';
    if (failed > 0) recentError = `有 ${failed} 条最近查看暂时无法读取，请稍后重试。`;
    const expanded = this.data.recentExpanded && items.length > mineView.RECENT_HOME_LIMIT;
    this.setData({
      recentItems: items,
      recentVisible: expanded ? items : items.slice(0, mineView.RECENT_HOME_LIMIT),
      recentRefCount: items.length,
      recentHasRefs: recentStore.readRecent().length > 0,
      recentExpanded: expanded,
      recentLoading: false,
      recentError,
      recentNotice: notices.join('；'),
    });
  },

  toggleRecentExpanded() {
    const items = this.data.recentItems || [];
    if (items.length <= mineView.RECENT_HOME_LIMIT) return;
    const expanded = !this.data.recentExpanded;
    this.setData({
      recentExpanded: expanded,
      recentVisible: expanded ? items : items.slice(0, mineView.RECENT_HOME_LIMIT),
    });
  },

  clearRecent() {
    const count = recentStore.readRecent().length;
    if (!count) {
      this.refreshRecent();
      return;
    }
    wx.showModal({
      title: '清空最近查看',
      content: `将清空本机保存的 ${count} 条最近查看记录，不会删除任何单据或作业记录。`,
      confirmText: '清空',
      cancelText: '取消',
      success: (res) => {
        if (!res.confirm) return;
        recentStore.clearRecent();
        this.setData({ recentExpanded: false });
        this.refreshRecent();
      },
    });
  },

  openRecent(event) {
    const dataset = (event && event.currentTarget && event.currentTarget.dataset) || {};
    const url = mineView.recentTargetUrl(dataset.type, dataset.id);
    if (!url) return;
    wx.navigateTo({ url });
  },

  // ———————————————— 导航 ————————————————

  goHistory() {
    wx.navigateTo({ url: '/pages/history/index' });
  },

  goStock() {
    wx.switchTab({ url: '/pages/stock/index' });
  },

  goDocs() {
    wx.switchTab({ url: '/pages/docs/index' });
  },

  goOutbound() {
    wx.switchTab({ url: '/pages/outbound/index' });
  },

  // ———————————————— 账号操作（后置，保留确认与未确认登记保护） ————————————————

  blockIfPending() {
    const pending = getPendingAction();
    if (!pending) return false;
    this.setData(pendingView());
    wx.showModal({
      title: '尚有未确认的登记',
      content: '本机有一笔结果未确认的登记，请先到本趟复核核对或重试后，再退出或解绑。',
      showCancel: false,
      confirmText: '知道了',
    });
    return true;
  },

  logout() {
    if (this.data.loggingOut || this.data.unbinding) return;
    if (this.blockIfPending()) return;
    wx.showModal({
      title: '退出登录',
      content: '仅退出当前小程序登录，不会解除微信绑定，也不影响网页端或手持终端的登录状态。',
      confirmText: '退出登录',
      cancelText: '取消',
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ loggingOut: true });
        try {
          await auth.logout();
          wx.reLaunch({ url: '/pages/login/index?reason=logout' });
        } catch (error) {
          this.setData({ loggingOut: false });
          if (error && error.code === 'UNAUTHORIZED') {
            wx.reLaunch({ url: '/pages/login/index?reason=logout' });
            return;
          }
          wx.showToast({ title: errorText(error), icon: 'none' });
        }
      },
    });
  },

  unbind() {
    if (this.data.loggingOut || this.data.unbinding) return;
    if (this.blockIfPending()) return;
    wx.showModal({
      title: '解绑当前微信',
      content: '解绑会解除当前账号与微信的绑定并结束本小程序登录；不影响网页端与手持终端。解绑后需重新输入账号密码完成首次绑定。',
      confirmText: '确认解绑',
      cancelText: '取消',
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ unbinding: true });
        try {
          await auth.unbind();
          wx.reLaunch({ url: '/pages/login/index' });
        } catch (error) {
          this.setData({ unbinding: false });
          if (error && error.code === 'UNAUTHORIZED') {
            wx.reLaunch({ url: '/pages/login/index' });
            return;
          }
          wx.showToast({ title: errorText(error), icon: 'none' });
        }
      },
    });
  },
});

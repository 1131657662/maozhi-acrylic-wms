const api = require('../../utils/api');
const auth = require('../../utils/auth');
const { errorText, isCancelled } = require('../../utils/errors');
const { formatDateTime } = require('../../utils/format');
const { getToken } = require('../../utils/session');
const { presentMe, presentOrderSummary } = require('../../utils/present');
const { readRecent, removeRecent } = require('../../utils/recent');
const { getPendingAction } = require('../../utils/pending-action');
const { pendingView } = require('../../utils/barcode-entry');
const { describeRecoveryResult } = require('../../utils/pending-messages');
const workClient = require('../../utils/work-client');

Page({
  data: {
    me: null,
    meLoading: false,
    meError: '',
    recentItems: [],
    recentLoading: false,
    recentError: '',
    recentNotice: '',
    pendingNotice: null,
    pendingHidden: false,
    pendingCanRecover: false,
    pendingOtherAccount: false,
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
    this.refreshRecent();
  },

  refreshPending() {
    this.setData(pendingView());
  },

  clearPendingNotice() {
    if (!getPendingAction()) return;
    wx.showModal({
      title: '隐藏未确认提示',
      content: '隐藏只收起本机提示，不会清除待确认请求、原请求编号、正文或服务端记录；请到本趟复核或重新打开提示核对。',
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

  releasePending() {
    if (!getPendingAction()) {
      this.refreshPending();
      return;
    }
    wx.showModal({
      title: '解除未提交的原请求',
      content:
        '仅当服务端原会话清单未登记该请求、且原作业趟已不可用时才会解除本机唯一待确认记录；不会删除服务端记录、不会确认实发或扣减库存。解除后需重新确认当前现场。',
      confirmText: '核对并解除',
      cancelText: '继续保留',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          const result = await workClient.resolveTripChangedPending();
          if (result && result.released) {
            wx.showToast({ title: '已核对未提交并解除原请求', icon: 'none' });
          } else if (result && result.state === 'conflict') {
            wx.showToast({ title: result.message || '记录内容或目标状态冲突，未解除', icon: 'none' });
          } else if (result && ['received', 'history', 'applied', 'resolved'].includes(result.state)) {
            wx.showToast({ title: describeRecoveryResult(result).title, icon: 'none' });
          }
        } catch (error) {
          wx.showToast({ title: errorText(error), icon: 'none' });
        }
        this.refreshPending();
      },
    });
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

  retryMe() {
    this.refreshMe();
  },

  async refreshMe() {
    if (this.data.meLoading) return;
    this.setData({ meLoading: true, meError: '' });
    try {
      const me = await auth.getMe();
      this.setData({ me: presentMe(me), meLoading: false, meError: '' });
    } catch (error) {
      if (isCancelled(error)) return;
      this.setData({ meLoading: false, meError: errorText(error) });
    }
  },

  retryRecent() {
    this.refreshRecent();
  },

  async refreshRecent() {
    const ticket = ++this._recentSeq;
    const refs = readRecent();
    if (!refs.length) {
      this.setData({ recentItems: [], recentLoading: false, recentError: '', recentNotice: '' });
      return;
    }
    this.setData({ recentLoading: true, recentError: '', recentNotice: '' });
    const results = await Promise.all(
      refs.map(async (ref) => {
        try {
          const order = await api.getOrder(ref.id);
          return { ref, order, error: null };
        } catch (error) {
          return { ref, order: null, error };
        }
      }),
    );
    if (ticket !== this._recentSeq) return;
    const items = [];
    let removed = 0;
    let failed = 0;
    results.forEach((entry) => {
      if (entry.order) {
        const view = presentOrderSummary(entry.order, null);
        items.push(
          Object.assign({}, view, {
            viewedAtText: formatDateTime(entry.ref.viewedAt),
            warehouseName: view.warehouseName,
          }),
        );
        return;
      }
      const error = entry.error || {};
      if (error.status === 404 || error.status === 403 || error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN') {
        removeRecent(entry.ref.id);
        removed += 1;
      } else {
        failed += 1;
      }
    });
    let recentNotice = '';
    if (removed > 0) recentNotice = `已移除 ${removed} 条已删除、不可用或无权查看的最近记录。`;
    let recentError = '';
    if (failed > 0) recentError = '部分最近查看暂时无法从服务端刷新，未显示旧缓存内容，请稍后重试。';
    this.setData({
      recentItems: items,
      recentLoading: false,
      recentError,
      recentNotice,
    });
  },

  openRecent(event) {
    const id = event.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/detail/index?id=${encodeURIComponent(id)}` });
  },

  goHistory() {
    wx.navigateTo({ url: '/pages/history/index' });
  },

  goStock() {
    wx.switchTab({ url: '/pages/stock/index' });
  },

  goCatalog() {
    wx.navigateTo({ url: '/pages/catalog/index' });
  },

  blockIfPending() {
    const pending = getPendingAction();
    if (!pending) return false;
    this.setData(pendingView());
    wx.showModal({
      title: '尚有未确认的作业',
      content: '本机有一笔结果未确认的作业请求，请先到本趟复核核对或重试原请求后，再退出或解绑。',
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
      content: '仅退出当前小程序登录会话，不会解除微信绑定，也不影响网页端或手持终端的登录会话。',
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
      content: '解绑会解除当前账号与微信的绑定，并撤销本小程序会话；不影响网页端与手持终端账号会话。解绑后需重新输入账号密码完成首次绑定。',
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

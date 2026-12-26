const auth = require('../../utils/auth');
const { errorText, isCancelled } = require('../../utils/errors');
const { getToken } = require('../../utils/session');
const { getPendingAction } = require('../../utils/pending-action');
const { pendingView } = require('../../utils/barcode-entry');
const mineView = require('../../utils/mine-view');

Page({
  data: {
    me: null,
    meLoading: false,
    meError: '',
    loggingOut: false,
    unbinding: false,
    pendingNotice: null,
    pendingHidden: false,
    pendingCanRecover: false,
    pendingOtherAccount: false,
    pendingText: '',
  },

  onShow() {
    if (!getToken()) {
      wx.reLaunch({ url: '/pages/login/index' });
      return;
    }
    this.refreshPending();
    this.refreshMe();
  },

  // ———————————————— 未确认登记提示（只提示并引导核对，不在此隐藏/解除） ————————————————

  refreshPending() {
    this.setData(pendingView());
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

  // ———————————————— 当前账号 ————————————————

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

  // ———————————————— 账号操作（后置，二次确认，未确认登记保护） ————————————————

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

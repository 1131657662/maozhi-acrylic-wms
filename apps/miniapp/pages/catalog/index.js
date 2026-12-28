const { createRequestGate } = require('../../utils/request-sequence');
const { getToken } = require('../../utils/session');
const { eventValue } = require('../../utils/events');
const stockView = require('../../utils/stock-view');
const {
  initialCatalogState,
  ensureCatalogInternals,
  invalidateCatalog,
  createCatalogMethods,
} = require('../../utils/catalog-panel');

/**
 * 兼容路由：独立“条码资料”页（D5 单码只读）。
 * 与库存页“条码资料”tab 共用同一控制器与视觉；不列整本目录、不关联库存、不恢复模拟扫码。
 */
Page(
  Object.assign(
    {
      data: Object.assign(
        {
          tabs: stockView.STOCK_VIEW.tabs,
          tab: 'catalog',
        },
        initialCatalogState(''),
      ),

      onLoad() {
        this.gate = createRequestGate();
        ensureCatalogInternals(this, '');
        if (!getToken()) {
          wx.reLaunch({ url: '/pages/login/index' });
          return;
        }
        this.loadOwners();
      },

      onUnload() {
        if (this.gate) this.gate.invalidate();
        invalidateCatalog(this, '');
      },

      onPullDownRefresh() {
        const done = () => {
          if (typeof wx.stopPullDownRefresh === 'function') wx.stopPullDownRefresh();
        };
        Promise.resolve(this.retryOwners()).then(done, done);
      },

      switchTab(event) {
        const dataset =
          event && event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset : {};
        const tab = String(dataset.tab || eventValue(event) || '');
        if (tab === 'inventory') {
          wx.switchTab({ url: '/pages/stock/index' });
        }
      },
    },
    createCatalogMethods(''),
  ),
);

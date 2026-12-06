# 微信小程序技术栈决策（框架与组件库）

> **状态：方案定稿（2026-12-06），待开发登记；未改代码。**
> 开发交接包：[WECHAT_MINIAPP_DEV_HANDOFF.md](WECHAT_MINIAPP_DEV_HANDOFF.md)。
> 范围：微信小程序 V1 的框架、组件库、原生导航/tabBar、基础目录与能力边界。
> 现状：`apps/miniapp` 已经是**微信原生小程序**，组件库为 `@vant/weapp 1.11.7`；当前只有登录、出库列表、出库详情 3 页，没有 tabBar、库存、单据、扫码、选件重、我的。

---

## 1. 直接结论

**推荐：微信原生小程序 + Vant Weapp + 原生导航栏/tabBar + 自定义业务组件。**

```
框架：微信原生（WXML / WXSS / JS，不引入 uni-app / Taro）
组件库：@vant/weapp 1.11.7（保留，不混用第二套）
导航：微信原生 navigationBar
底部：微信原生 tabBar
相机/扫码：wx.scanCode / camera
文件：wx.openDocument / wx.shareFileMessage
状态：页面本地 + app.globalData（不引入 Redux/MobX）
样式：WXSS + 设计 token + Vant 主题变量
```

不建议：

- uni-app；
- Taro；
- 原生 + TDesign 另起一套；
- 原生 + WeUI 混 Vant；
- 自绘状态栏/假胶囊。

---

## 2. 为什么是原生 + Vant

### 2.1 项目只有微信一个目标

当前要交付的是：

- 微信小程序；
- PDA 是独立 Android 原生；
- Web 是 React。

没有 H5、支付宝小程序、企业微信、App 的多端目标。

原生小程序最直接：

- 微信 API 100% 可用；
- 相册/相机/扫码/文件/tabBar 没有跨端抽象；
- 包体和运行链路最短；
- 问题能在微信开发者工具直接定位。

### 2.2 现有代码已经是原生

`apps/miniapp` 现状：

- `app.json` 原生页面注册；
- `WXML/WXSS/JS`；
- `@vant/weapp` 已安装；
- 已有登录、出库列表、详情。

如果改 uni-app/Taro：

- 需要整体迁移；
- 已有页面/样式/请求层重写；
- 新增构建链；
- 为“只有一个微信端”付出多端框架成本。

### 2.3 Vant Weapp 已经覆盖基础组件

现有和计划使用：

- Button、Cell、CellGroup、Field、Search；
- Popup、Picker、Stepper、Tag、Empty、Loading；
- Toast、Dialog、ActionSheet、SwipeCell、Sticky。

计划中的业务组件：

- OrderCard；
- PlanLine；
- WeightGroup；
- TripSummary；
- StatusPill；
- BottomBar；
- FileSheet。

这些用 Vant + 原生组件 + 自定义业务组件足够，不需要换库。

### 2.4 换 TDesign 的收益不够

TDesign Miniprogram 是可行的原生组件库，腾讯体系、组件完整；  
但当前 Vant 已接入，迁移需要：

- 重写组件标签/事件；
- 重做主题；
- 回归全部页面；
- 团队同时维护两套风格。

没有明确收益，**不换**。

### 2.5 不混用 WeUI/Vant

WeUI 是官方基础样式/组件，适合简单页面；  
但复杂表单、步进器、弹层、单元格，Vant 已足够。  
混用会出现：

- 按钮/表单高度不一致；
- 主题变量两套；
- 代码里两套组件标签；
- 视觉验收无法统一。

**只保留 Vant 一套基础组件。**

### 2.6 如果一定要换，优先评估 TDesign

| 选项 | 微信适配 | 组件完整度 | 迁移成本 | 判断 |
|---|---|---|---|---|
| Vant Weapp（现状） | 原生微信 | 覆盖本项目所需 | 0 | **保留** |
| TDesign Miniprogram | 腾讯官方，原生微信，支持 Skyline/WebView | 60+，企业级 | 中高，需重写标签/主题/回归 | **Vant 之外最合适** |
| Ant Design Mini | 支付宝优先，微信兼容仍偏 Beta | 中高，Ant Design 规范 | 中高 | 只有未来做支付宝/uni-app 才考虑 |
| WeUI | 微信官方 | 基础，复杂组件不足 | 低起步、高自研 | 不适合本项目主力 |

**结论：**

- 不换：Vant Weapp 1.11.7 已覆盖本项目按钮、表单、搜索、弹层、步进器、标签、空态、加载、对话框；
- 必须换：**TDesign Miniprogram** 优先，不选 Ant Design Mini 作为微信主库；
- 换库必须整站统一，不能 Vant + TDesign 混用；
- 当前没有“Vant 缺失导致业务做不了”的证据，换库只有重构成本，没有明确收益。

---

## 3. 为什么不是 uni-app

uni-app 适合：

- 一套代码发微信/H5/App/支付宝；
- 团队以 Vue 为主；
- 多端是明确目标。

本项目不满足：

- 只有微信小程序；
- PDA 是 Android 原生，不可能和微信共用；
- Web 是 React，不会和 uni-app 共用页面；
- 当前小程序是原生 JS；
- 相机、扫码、文件、tabBar 仍要写条件编译和微信分支。

**结论：uni-app 会增加抽象层，不会减少本项目的实际工作量。**

---

## 4. 为什么不是 Taro

Taro 适合：

- 团队 React；
- 未来要 H5/支付宝/多端；
- 愿意接受 Taro 运行时与构建链。

本项目：

- Web 是 React，但小程序页面/组件/样式不能直接复用；
- 当前小程序是原生；
- 没有多端计划；
- 相机/文件/扫码仍要平台分支。

**结论：Taro 不是不能做，是本项目现在没有收益；不要为了“React 团队”改框架。**

如果未来明确要 H5/支付宝，再评估 Taro；现在不预留抽象层。

---

## 5. 原生导航与 tabBar

### 5.1 导航栏

- 一级页：微信原生 `navigationBarTitleText`；
- 详情页：原生返回；
- 不使用 `navigationStyle: custom`；
- 不自绘状态栏；
- 不自绘右上胶囊；
- 不为“居中式标题”再写一套导航。

交互稿的居中标题，原生导航就能做到；HTML 的 `.status`/`.mininav`/假胶囊是浏览器模拟，不是正式实现。

### 5.2 底部 tabBar

四个入口：

```
发货 / 库存 / 单据 / 我的
```

建议原生 `tabBar`：

- 4 个 tab；
- 81×81 PNG 图标（普通/选中）；
- 文字 10–12px；
- 安全区由微信处理；
- 切 tab 用 `wx.switchTab`；
- 徽标用 `wx.setTabBarBadge`，不先做 custom tabbar。

只有以下情况才考虑 `custom-tab-bar`：

- 需要动画/特殊品牌形态；
- 原生 tabBar 无法满足的徽标/主题；
- 并且愿意承担自绘安全区和切换状态。

第一版不建议。

### 5.3 页面内页签

- 实际库存 / 条码资料；
- 出库单 / 入库单；

用页面内原生 tabs/分段控件，不进入底部 tabBar。

---

## 6. 组件与能力分工

| 层 | 用什么 | 说明 |
|---|---|---|
| 基础按钮/表单/列表 | Vant Weapp | 不重造 |
| 原生日期/相机/扫码 | 微信原生 | `picker`、`wx.scanCode`/`camera` |
| 文件 | 微信原生 | `wx.downloadFile`、`wx.openDocument`、`wx.shareFileMessage` |
| 底部导航 | 原生 tabBar | 不自绘 |
| 业务卡片 | 自定义组件 | OrderCard / PlanLine / WeightGroup |
| 请求 | 自封装 request | 超时、取消、错误码、登录态 |
| 会话 | app.globalData + storage | 不存密码 |
| 状态 | 页面 data | 不引入 Redux/MobX |
| 设计 token | app.wxss / WXSS 变量 | 与 Web 同一套业务色/间距 |

### 6.1 Vant 组件建议

- Button：主/次/危险；
- Cell/CellGroup：我的、详情信息；
- Field：手输条码、搜索；
- Search：列表搜索；
- Popup：筛选、文件、确认；
- Picker：日期、货主、仓库；
- Stepper：逐包加/减；
- Tag：状态；
- Empty：空态；
- Loading：加载；
- Dialog/Toast：确认/反馈。

不要用 Vant 的 NavBar/Tabbar 去覆盖微信原生导航/tabBar；除非确定 custom。

### 6.2 业务组件

```
components/
  order-card/          发货卡片
  plan-line/           计划行
  weight-group/        件重组
  trip-summary/        本趟合计
  status-pill/         状态标签
  bottom-action/       底部主操作
  file-sheet/          PDF/Excel 选择
  scan-feedback/       扫码结果反馈
```

---

## 7. 建议目录

```
apps/miniapp/
  app.json              4 个 tab + 子页
  app.wxss              设计 token
  pages/
    dispatch/index      发货
    inventory/index     库存
    documents/index     单据
    profile/index       我的
    dispatch-detail/    发货详情
    scan/               扫码
    manual/             手输
    weight/             选件重
    trip/               本趟复核
    inbound-detail/     入库详情
    login/              登录/OpenID 绑定
  components/
  services/
    request.js
    auth.js
    dispatch.js
    scan.js
    inventory.js
    documents.js
    profile.js
  utils/
    format.js
    date.js
    idempotency.js
  styles/
    tokens.wxss
```

---

## 8. 原生能力边界

必须单独验证：

- `wx.login` + 服务端 OpenID 绑定；
- `wx.scanCode` / `camera` 连续扫码；
- `wx.openDocument` PDF/Excel 预览；
- `wx.shareFileMessage` 转发；
- 原生 tabBar 徽标；
- 软键盘 `adjust-position`；
- 安全区 `env(safe-area-inset-bottom)`；
- 前后台切换/`onShow`；
- 弱网/超时/取消。

这些是框架选择的核心，不是 UI 库能替代的。

---

## 9. 明确不做

- 不引入 uni-app；
- 不引入 Taro；
- 不引入第二套组件库；
- 不引入 MobX/Redux；
- 不自绘系统导航/胶囊；
- 不先做 custom tabBar；
- 不把 HTML 演示当 WXML 实现；
- 不为未来多端提前抽象。

---

## 10. 验收

- 微信开发者工具可编译；
- 原生导航/返回/胶囊正常；
- 原生 tabBar 四入口切换正常；
- Vant 组件主题统一；
- 320/390 无横向滚动；
- 相机/文件/键盘真机验证通过；
- 不出现两套按钮/弹层风格；
- 包体与构建可通过；
- 开发组明确未改代码前先登记。

---

## 11. 一句话

**用微信原生，不换框架；基础组件继续用 Vant Weapp 1.11.7；导航和 tabBar 用原生；业务卡片自己封装。**

这不是“保守”，而是当前只有一个微信端、已有原生代码、且相机/文件/扫码都依赖微信原生能力时的最稳方案。

> 本文只做技术栈决策建议，未改代码。

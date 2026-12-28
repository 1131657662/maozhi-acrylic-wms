# 微信小程序 V1 · 开发交接与登记包

> **状态：方案定稿（2026-12-06），待开发登记排期；未实现、未改代码。**
> **2026-12-19 P13-WX WX-0 注记**：本文为历史交接稿；当前决定/范围/接口矩阵/待补/阻塞以 [P13_WX_SPEC.md](P13_WX_SPEC.md) 与 [P13_WX_ACCEPTANCE.md](P13_WX_ACCEPTANCE.md) 为准（`DECISION_LOG` P13WX-1…P13WX-9、`IMPLEMENTATION_PLAN` P13-WX）。P12-4 已在 P13-WX 解冻，但真实 appid/环境未提供前真实登录与真机验收阻塞；WX-0 只改 docs。
> 结论：**在原 `apps/miniapp` 工程上迭代**，不新建第二个小程序；技术栈保持微信原生 + Vant Weapp；设计主体保留，只做定稿补丁。
> 审查依据：[WECHAT_MINIAPP_DEEP_REVIEW.md](WECHAT_MINIAPP_DEEP_REVIEW.md)
> 技术栈：[MINIAPP_STACK_DECISION.md](MINIAPP_STACK_DECISION.md)
> 交互稿：`docs/WECHAT_DISPATCH_PREVIEW.html`

---

## 1. 定稿结论

### 1.1 工程

**在原工程上迭代，不重开项目。**

- 工程：`apps/miniapp`
- 框架：微信原生（WXML / WXSS / JS）
- 组件库：`@vant/weapp 1.11.7`
- 导航：微信原生 `navigationBar`
- 底部：微信原生 `tabBar`
- 状态：页面 data + `app.globalData`，不引入 Redux/MobX
- 相机/扫码：`wx.scanCode` / `camera`
- 文件：`wx.openDocument` / `wx.shareFileMessage`

不采用：

- uni-app；
- Taro；
- TDesign 替换；
- 第二套组件库；
- 自绘状态栏/假胶囊；
- custom tabBar（第一版）。

### 1.2 页面

现有 3 页：

```
登录 / 出库列表 / 出库详情
```

目标页面：

```
发货 / 库存 / 单据 / 我的
发货详情 / 扫码 / 手输 / 选件重 / 本趟复核
入库详情 / 登录（OpenID 绑定）
```

处理方式：

| 现有/目标 | 处理 |
|---|---|
| 工程、appid、构建、Vant | 保留 |
| 登录 | 扩展：账号密码 + OpenID 绑定、过期、退出 |
| 请求层 | 扩展：超时、取消、错误码、登录态、幂等 |
| 出库列表 | 重构为发货四状态 + 同车分卡 + 筛选 |
| 出库详情 | 重构为计划行 + 三种登记 + 本趟 |
| 四入口 tabBar | 新增 |
| 扫码/手输/选件重 | 新增 |
| 本趟复核/回传/恢复 | 新增 |
| 库存/条码资料 | 新增 |
| 单据/文件 | 新增 |
| 我的/账号/回执 | 新增 |

### 1.3 设计

保留：

- 四入口 IA；
- 发货卡片层级；
- 同车分卡；
- 长单收起；
- 逐包步进器；
- 计划/本趟/确认实发分开；
- 现有视觉语言。

只做定稿补丁：

1. 原生导航栏 + 原生 tabBar，去掉 HTML 假状态栏/假胶囊；
2. 登录 / OpenID 绑定 / 会话过期 / 我的账号与退出；
3. 日期筛选改原生 `picker mode="date"`，显示 `YYYY-MM-DD`；
4. 删除所有“模拟/演示/示例账号/演示库”文案；
5. 补加载、空、弱网、相机拒绝、文件失败、提交防连点；
6. 字号、44px 触控、吨位精度统一。

---

## 2. API 真值与现状

### 2.1 已有可用

| 页面 | 接口 | 说明 |
|---|---|---|
| 登录 | `POST /auth/login` | 账号密码，channel=miniapp |
| 发货列表 | `GET /outbound` | 只读；筛选/字段需补 |
| 发货详情 | `GET /outbound/:id` | Web 投影；实发语义需拆 |
| 实际库存 | `GET /stock` | 只读 |
| 条码资料 | `GET /scan/catalog` | 只读；货主独立目录未完成 |
| 退出 | `POST /auth/logout` | 已有 |

### 2.2 必须补

| 能力 | 当前 | 缺口 |
|---|---|---|
| 扫码/手输/选件重写入 | `POST /scan/plans/:id/facts` 仅 `pda` | 允许 `miniapp` 或新端点；lineId、幂等 |
| 本趟提交 | `POST /scan/plans/:id/submit` 仅 `pda` | 微信提交、防重、结果未知 |
| 本趟复核 | 无 | trip 聚合、有效/未装/待核对 |
| 计划变更 | 无 | 版本、原行/新行、已装核对 |
| 回传修改/恢复 | 无 | 上次回执、差异、按操作 ID 查结果 |
| 入库单读 | `GET /inbound` 仅 web | 允许 miniapp 只读 |
| PDF/Excel | Excel 仅 web；PDF 未接 B9 | 微信文件端点、预览/转发 |
| 我的作业/回执 | 无 | 按账号/趟次聚合 |
| 搜索竞态 | 未修 | 取消旧请求/序号丢弃 |
| 实发字段 | 当前详情把 actual 标成“实扫” | 计划/估算/本趟/确认实发分字段 |

### 2.3 页面 → 接口 → 标识

开发组登记时必须交回：

```
页面 → 接口 → 字段 → 货主/计划/趟次/原行标识 → 超时/重试/撤回
```

至少列清：

- 货主、计划、趟次、原行、操作 UUID；
- 计划量、估算、本趟有效、回执、Web 确认实发；
- 幂等键、重试、结果未知、撤回；
- 已有 / 待补 / 仅演示。

---

## 3. 工作流与建议批次

| 批次 | 工作流 | 主要内容 | 依赖 |
|---|---|---|---|
| WX-0 | 合同与登记 | 页面→接口→字段→标识表；批次/验收；appid/环境 | 无 |
| W0 | 原生壳与账号 | 原生导航/tabBar、登录/OpenID、会话、退出、API client、安全区 | WX-0 + 账号规范 |
| W1 | 发货列表/详情 | 四状态、同车分卡、搜索筛选、长单、计划字段 | WX-0 |
| W2 | 扫码/手输/选件重 | 相机、完整码、批次/等级/重量、逐包、撤回 | W1 + 微信写接口 |
| W3 | 本趟复核/回传 | 有效包吨、未装、回传、回执、修改、恢复 | W2 |
| W4 | 库存 | 实际库存/条码资料、货主/仓库/双计量 | WX-0 |
| W5 | 单据与文件 | 出库/入库、筛选、PDF/Excel 预览/转发 | WX-0 + 文件接口 |
| W6 | 我的 | 账号/退出、作业、回执、分仓库存、最近查看 | W0 + 回执接口 |
| W7 | 真机验收 | 键盘、相机、连续扫码、文件、安全区 | W0–W6 |

建议顺序：

1. WX-0 先出合同，不写代码；
2. W0 与 W1 可并行；
3. W2/W3 依赖微信写接口；
4. W4/W5/W6 可并行；
5. W7 真机单独验收。

---

## 4. 必须守住

- 在原工程迭代，不新建第二个小程序；
- 不换 uni-app/Taro/TDesign；
- 原生导航/胶囊/返回，不自绘；
- 原生 tabBar，不先做 custom；
- 微信写接口允许 `miniapp` 前，不能假装能提交；
- 计划/本趟/回传/实发不混；
- 不把 HTML 演示当 WXML；
- 不把“模拟/演示”文案带进正式版；
- 不在端侧确认库存/扣库存；
- 不改主数据；
- 不出现“供应商”、内部 UUID、货主编码；
- 相机/文件/键盘必须真机验收。

---

## 5. 验收

### 页面

- 四入口原生 tabBar 正常；
- 320×568 / 390×844 无横向滚动；
- 发货同车两家不合并；
- 15 行单首屏可比较 3 行；
- 扫码/手输/选件重回到原行；
- 本趟复核/回传/修改/恢复状态正确；
- 单据筛选日期为 `YYYY-MM-DD`；
- 我的有账号、角色、绑定、退出。

### 平台

- 原生导航/返回/胶囊不被覆盖；
- 安全区不遮挡底部；
- 软键盘弹出后“记录此包/查看3张单据”可点；
- 相机取消/拒绝可回原行手输；
- 连续扫码不丢包；
- PDF/Excel 可预览和转发；
- 前后台切换、`onShow`、登录过期恢复。

### 数据

- 计划/估算/本趟/确认实发分字段；
- 搜索竞态不覆盖新关键字；
- 回传超时不重复；
- 失败/重复/待核对可见；
- 库存只读，Web 唯一确认。

---

## 6. 开发组首轮交回

1. 收到的资料及缺件；
2. 逐页实现清单（复用/重构/新增）；
3. 页面与真实 API 对应表；
4. 建议批次、依赖、迁移（如无则写无）；
5. appid/环境/隐私审核/真机计划；
6. 明确“未改代码”。

---

## 7. 登记表

| 批次 | 负责人 | 开始 | 结束 | 预估人天 | 迁移/配置 | 依赖 | 测试负责人 | 备注 |
|---|---|---|---|---|---|---|---|---|
| WX-0 |  |  |  |  | 无 | 无 |  |  |
| W0 |  |  |  |  | appid/隐私 | WX-0 |  |  |
| W1 |  |  |  |  | 无 | WX-0 |  |  |
| W2 |  |  |  |  | 无 | W1 + 微信写接口 |  |  |
| W3 |  |  |  |  | 无 | W2 |  |  |
| W4 |  |  |  |  | 无 | WX-0 |  |  |
| W5 |  |  |  |  | 文件接口 | WX-0 |  |  |
| W6 |  |  |  |  | 无 | W0 + 回执 |  |  |
| W7 |  |  |  |  | 真机 | W0–W6 |  |  |

---

## 8. 给开发组的登记提示词

```text
【登记请求：微信小程序 V1 · 只登记，不写代码】

请先读：
- docs/WECHAT_MINIAPP_DEV_HANDOFF.md
- docs/WECHAT_MINIAPP_DEEP_REVIEW.md
- docs/MINIAPP_STACK_DECISION.md
- docs/HANDHELD_PAGE_REVIEW.md
- docs/DEVICE_ENDPOINT_SPEC.md
- docs/OUTBOUND_FACT_SPEC.md
- docs/MINAPP_ACCOUNT_BINDING_SPEC.md
- docs/P5_HANDOVER_REGISTER.md

定稿：
- 在原 apps/miniapp 工程迭代，不新建第二个小程序；
- 微信原生 + Vant Weapp 1.11.7；
- 原生 navigationBar + 原生 tabBar；
- 不换 uni-app/Taro/TDesign，不混第二套组件库；
- 保留现有四入口 IA 和视觉，只做定稿补丁；
- 账号/OpenID、API 真值、搜索竞态、日期本地化、演示文案、加载/空/错必须先补。

请登记 9 个工作流：
WX-0 合同与登记
W0 原生壳与账号
W1 发货列表/详情
W2 扫码/手输/选件重
W3 本趟复核/回传
W4 库存
W5 单据与文件
W6 我的
W7 真机验收

请先交回：
1. 资料及缺件；
2. 逐页实现清单（复用/重构/新增）；
3. 页面→接口→字段→货主/计划/趟次/原行→超时/重试/撤回；
4. 批次、依赖、开始/结束、人天；
5. appid、环境、隐私/相机审核、真机计划；
6. 明确未改代码。

边界：
- 不新建项目；
- 不换框架/组件库；
- 不把 HTML 当 WXML；
- 不在微信端确认/扣库存；
- 不出现供应商、内部 UUID、货主编码；
- HTML 里的“模拟/演示”不能进正式版。
```

---

## 9. 文件索引

- [WECHAT_MINIAPP_DEEP_REVIEW.md](WECHAT_MINIAPP_DEEP_REVIEW.md)
- [MINIAPP_STACK_DECISION.md](MINIAPP_STACK_DECISION.md)
- [WECHAT_MINIAPP_DEV_HANDOFF.md](WECHAT_MINIAPP_DEV_HANDOFF.md)
- [MINIAPP_ACCOUNT_BINDING_SPEC.md](MINIAPP_ACCOUNT_BINDING_SPEC.md)
- [DEVICE_ENDPOINT_SPEC.md](DEVICE_ENDPOINT_SPEC.md)
- [HANDHELD_PAGE_REVIEW.md](HANDHELD_PAGE_REVIEW.md)
- 交互稿：`docs/WECHAT_DISPATCH_PREVIEW.html`
- 现场图：`.local/evidence/wechat-field-review/`、`.local/evidence/wechat-short-operations/`
- 专项图：`.local/evidence/wechat-docs-review/`、`.local/evidence/wechat-profile-stock/`

> 本包只用于登记排期，未改代码、未改 app.json、未接接口。

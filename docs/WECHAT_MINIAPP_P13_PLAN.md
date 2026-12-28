# 微信小程序 V1 优化清单（P13）

> 状态：2026-12-06 登记；**方案定稿，未实现、未改代码**。
> 顺序：P12 系统管理/账号/端侧登录 → **P13 微信小程序 V1** → 全页面/真机验收。
> 在原 `apps/miniapp` 迭代，不新建工程；微信原生 + `@vant/weapp 1.11.7`；原生 navigationBar + tabBar。
>
> **2026-12-19 P13-WX WX-0 注记**：本文为 2026-12-06 历史方案，部分接口/冻结状态已被 P24 P12 合并与用户 D1–D7 收敛取代；**当前范围、决定、接口矩阵、待补/阻塞以 [P13_WX_SPEC.md](P13_WX_SPEC.md) 与 [P13_WX_ACCEPTANCE.md](P13_WX_ACCEPTANCE.md) 为准**（`DECISION_LOG` P13WX-1…P13WX-9、`IMPLEMENTATION_PLAN` P13-WX）。WX-0 只改 docs，未改代码/测试/迁移。

## 1. 9 个工作流与排期

| 批次 | 工作流 | 内容 | 依赖 | 相对档期 | 人天 |
|---|---|---|---|---|---:|
| P13-0 | WX-0 合同与登记 | 页面→接口→字段→货主/计划/趟次/原行标识；已有/待补/仅演示；超时/重试/撤回 | 无 | D1–D2 | 2 |
| P13-1 | W0 原生壳与账号 | 原生导航/tabBar、登录/OpenID/会话/退出、API client、安全区、键盘 | P13-0 + P12-4 | D2–D7 | 5 |
| P13-2 | W1 发货列表/详情 | 四状态、同车分卡、搜索筛选、长单收起、计划字段 | P13-1 | D6–D10 | 4 |
| P13-3 | W2 扫码/手输/选件重 | 相机、完整码、批次/等级/重量、逐包、撤回；补 miniapp 写接口 | P13-2 + 微信写接口 | D9–D15 | 6 |
| P13-4 | W3 本趟复核/回传 | 有效包吨、未装、回传、回执、修改、恢复、防重 | P13-3 | D14–D19 | 5 |
| P13-5 | W4 库存 | 实际库存/条码资料、货主/仓库/双计量、按货主目录 | P13-1 | D8–D11 | 3 |
| P13-6 | W5 单据与文件 | 出库/入库、筛选、分页、PDF/Excel 预览转发；补微信读端点 | P13-1 + 文件接口 | D11–D15 | 4 |
| P13-7 | W6 我的 | 账号/角色/绑定/退出、我的作业、回执、分仓库存、最近查看 | P13-1 + 回执接口 | D15–D18 | 3 |
| P13-8 | W7 真机验收 | 软键盘、相机、连续扫码、单手件重、文件、前后台/安全区 | P13-0…P13-7 | D19–D22 | 3 |

自然日期以 P13 启动日 D0 计；P13 不早于 P12 收口。W0/W1 可并行，W4/W5/W6 可并行；W2/W3 依赖微信写接口。

## 2. 收到的资料与缺件

已读：

- `WECHAT_MINIAPP_DEV_HANDOFF.md`
- `WECHAT_MINIAPP_DEEP_REVIEW.md`
- `MINIAPP_STACK_DECISION.md`
- `HANDHELD_PAGE_REVIEW.md`
- `DEVICE_ENDPOINT_SPEC.md`
- `OUTBOUND_FACT_SPEC.md`
- `MINIAPP_ACCOUNT_BINDING_SPEC.md`
- `P5_HANDOVER_REGISTER.md`

缺件/待提供：

- 小程序 **appid**、环境（开发/体验/正式）、AppSecret 部署方式；
- 微信后台隐私声明/服务类目/相机用途说明；
- 微信可用写接口：`/scan/plans/:id/facts`、`/submit` 当前仅 `pda`；
- 微信可用读接口：`/inbound` 当前仅 `web`；
- PDF/Excel 文件端点（B9 未接入前不能当正式服务）；
- 回执/我的作业聚合接口；
- 真机型号/微信版本/测试账号。

## 3. 逐页实现清单

| 页面 | 处理 | 说明 |
|---|---|---|
| 登录 | 重构/扩展 | 账号密码 + OpenID 绑定、过期、退出、BIND_REQUIRED |
| 发货列表 | 重构 | 四状态、同车分卡、搜索筛选、长单收起 |
| 发货详情 | 重构 | 计划/估算/本趟/确认实发分字段；原行上下文 |
| 扫码记录 | 新增 | 相机/完整码/连续扫/撤回；当前行 |
| 手输条码 | 新增 | 完整码、记录此包、键盘遮挡、防重 |
| 选件重 | 新增 | 批次/等级/具体重量/逐包/步进器/44px |
| 本趟复核/回传 | 新增 | 有效包吨、未装、回传、回执、修改、恢复 |
| 库存 | 新增 | 实际库存/条码资料、货主/仓库/双计量 |
| 单据/文件 | 新增 | 出库/入库、筛选/分页、PDF/Excel 预览转发 |
| 我的 | 新增 | 账号/角色/绑定/退出、作业/回执/分仓库存 |

## 4. 页面→接口→字段→标识

| 页面 | 接口 | 关键字段 | 标识/幂等 |
|---|---|---|---|
| 登录 | `POST /miniapp/login`、`/miniapp/bind` | code/openid_hash/username/role/expires | 绑定冲突；会话过期回登录 |
| 发货列表 | `GET /outbound` | owner/status/vehicle/planned/estimated/trip/confirmed | 超时重试；旧请求丢弃 |
| 发货详情 | `GET /outbound/:id` | plannedPackages/Tonnes、estimated、trip、confirmed、lineId/tripId | 原行/原趟；结果未知按 operationId 查 |
| 扫码/手输/选件重 | `POST /scan/plans/:id/facts`（需允许 miniapp） | ownerCode/planId/tripId/lineId/productCode/barcode/pieces/weightGrams | UUID/幂等键；重复不复活；撤回留痕 |
| 本趟复核/提交 | `POST /scan/plans/:id/submit`（需允许 miniapp） | tripId/operationId/有效包吨/未装 | 防重；超时查结果；不确认库存 |
| 库存 | `GET /stock`、`GET /scan/catalog` | owner/warehouse/layer/packages/tonnes/barcode | 只读；按货主目录 |
| 单据 | `GET /outbound`、`GET /inbound`（需允许 miniapp） | 单号/日期/状态/行/计划 | 分页；筛选条件保留 |
| 文件 | PDF/Excel 端点（待补） | task/file/token | 预览/转发；失败可重试 |
| 我的 | `/me`、回执/作业聚合（待补） | username/role/miniappBound/trips | 退出/过期；不删队列 |

## 5. 已定稿与边界

- 原工程迭代；原生 + Vant 1.11.7；原生导航/tabBar；不换框架/组件库。
- 四入口 IA 保留；只做定稿补丁：原生壳、登录/OpenID、日期 picker、去演示文案、加载/空/弱网/相机拒绝/文件失败/防连点、44px、吨位精度。
- 计划量/开单估算/本趟有效已记/回传/Web 确认实发分开；没有值写“待确认”，不补 0。
- 微信端不确认、不扣库存；Web 唯一确认。
- 不出现供应商、内部 UUID、货主编码。
- 不把 HTML 当 WXML；不新建第二个小程序。
- 微信写接口未补前，不假装能提交。
- B9 未接入前文件不能当正式服务。

## 6. 验收分工

- WX-0：接口/字段/标识表、超时/重试/撤回、已有/待补/仅演示，开发组评审。
- W0/W1：微信开发者工具 + 320×568、390×844；原生导航/tabBar/安全区；登录/过期/退出。
- W2/W3：扫码/手输/选件重/回传，微信写接口联调；重复/超时/结果未知/恢复。
- W4/W5/W6：库存/单据/文件/我的；只读与文件失败。
- W7：真机（iOS/Android）键盘、相机、连续扫码、单手件重、文件转发、前后台。
- 隐私/审核：只读 `wx.login` code，不采集昵称/头像/手机号；隐私弹窗、相机用途、无过度授权；审核通过前不宣称可用。

## 7. 不做

- 不新建项目；不换 uni-app/Taro/TDesign；不混第二套组件库；
- 不做 custom tabBar/自绘胶囊；
- 不在微信端确认/扣库存；
- 不出现“模拟/演示”正式文案；
- 不做 RBAC/SSO/多租户；
- 不把 HTML 预览当实现。

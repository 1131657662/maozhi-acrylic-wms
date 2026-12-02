# 功能点索引

> 代码事实摘要。最后核对：2026-12-02，**P4-1 出库作业清单 + 三端共用 API（043）已按用户批准合并 master（merge `ee6480f`；代码 HEAD `d8336b1`；origin/master 同步；合并后收尾 `codex/p4-1-closeout`，仅 docs/.dsh）**。历史：P3-3a 已合并 master（merge `3ace2b1`，docs merge `679b014`，代码 `8c8a049`）；P3-0d 已合并（merge `4bf50e0`）。
> 只列本仓库的 maozhi 业务能力，不列通用脚手架能力。

| 功能域 | 功能点 | 主要接口（`/api/v1`） | 代码入口 | 详见 |
|---|---|---|---|---|
| 入库 | 登记入库（包数 + 总吨数，不扫码） | `POST /inbound` | `features/inbound/create.ts` | [inbound.md](inbound.md) |
| 入库 | 明确确认入账（同事务写库存/流水/审计） | `POST /inbound/:id/confirm` | `features/inbound/confirm.ts` | [inbound.md](inbound.md) |
| 入库 | 列表与详情 | `GET /inbound`、`GET /inbound/:id` | `features/inbound/repository.ts` | [inbound.md](inbound.md) |
| 入库 | 撤销/作废 | `POST /inbound/:id/reverse`、`POST /inbound/:id/void` | `features/document-lifecycle/execute.ts` | [inbound.md](inbound.md) |
| 入库 | 数量更正 | `POST /inbound/:id/corrections` | `features/corrections/create.ts` | [inbound.md](inbound.md) |
| 出库 | 新建/编辑计划 | `POST /outbound`、`PATCH /outbound/:id` | `features/outbound/plans.ts` | [outbound.md](outbound.md) |
| 出库 | 列表与详情（含 PDA 投影） | `GET /outbound`、`GET /outbound/:id` | `features/outbound/repository.ts`、`scan/projection.ts` | [outbound.md](outbound.md) |
| 出库 | PDA 扫码事实 | `POST /scan/plans/:id/facts` | `features/scan/service.ts` | [outbound.md](outbound.md) |
| 出库 | 结束扫码 / 重新扫码 | `POST /scan/plans/:id/submit`、`POST /outbound/:id/scan-reopen` | `features/scan/freeze.ts`、`reopen.ts` | [outbound.md](outbound.md) |
| 出库 | Web 清点记录（扫/输/粘贴） | `GET/POST/DELETE /outbound/:id/scan-*` | `features/scan-workbench/*` | [outbound.md](outbound.md) |
| 出库 | 按扫码预填实发 | `GET /outbound/:id/prefill` | `features/outbound/controller.ts` | [outbound.md](outbound.md) |
| 出库 | 分批发货（人工实发确认） | `GET/POST /outbound/:id/shipments`、`POST /outbound/:id/confirm` | `features/shipments/create.ts` | [outbound.md](outbound.md) |
| 出库 | 短关 / 完成 | `POST /outbound/:id/short-close`、`POST /outbound/:id/complete` | `features/shipments/short-close.ts`、`complete.ts` | [outbound.md](outbound.md) |
| 出库 | 部分发货后改计划行 | `PATCH /outbound/:id/plan` | `features/shipments/plan.ts` | [outbound.md](outbound.md) |
| 出库 | 扫码清单 XLSX | `GET /outbound/:id/scan-records.xlsx` | `features/outbound/scan-export.ts` | [outbound.md](outbound.md) |
| 出库 | 作业清单读取/作业次（三端共用，P4-1 已合并 `ee6480f`） | `GET /outbound/:id/work-list`、`GET/POST /outbound/:id/work-sessions` | `features/work-list/store.ts`、`router.ts` | [work-list.md](work-list.md) |
| 出库 | 作业项加入/撤回/换包/整单保存（零库存，三端共用） | `POST/DELETE .../items`、`POST .../items/:id/replace`、`POST .../save` | `features/work-list/commands.ts` | [work-list.md](work-list.md) |
| 出库 | Web 本次作业清单区块（详情内，不新增路由） | — | `apps/web/src/features/work-list/*` | [work-list.md](work-list.md) |
| 库存 | 库存概览与来源反查 | `GET /stock`、`GET /stock/by-source`、`GET /stock/by-source/journal` | `features/stock/source-*.ts` | [inventory.md](inventory.md) |
| 库存 | 库存流水 | `GET /stock/journal`、`GET /stock/movements`、`POST /stock/peek` | `features/stock/journal.ts`、`movements.ts`、`peek.ts` | [inventory.md](inventory.md) |
| 库存 | 按业务日期截止库存 + 待确认清单 + XLSX/CSV 导出（P3-0a/b，已合并 master `8eee934`） | `GET /stock/as-of`、`GET /stock/as-of/export` | `features/stock/as-of*.ts` | [inventory.md](inventory.md) |
| 库存 | 手工调整（原因必填） | `POST /stock/adjustments` | `features/stock/adjust.ts` | [inventory.md](inventory.md) |
| 盘点 | 建单（固定快照 + 锁仓） | `POST /stocktakes` | `features/stocktake/create.ts` | [inventory.md](inventory.md) |
| 盘点 | 录入实盘 / 盲盘揭示 | `PUT /stocktakes/:id/lines/:product`、`POST /stocktakes/:id/reveal` | `save-reading.ts`、`reveal.ts` | [inventory.md](inventory.md) |
| 盘点 | 差异预览 / 回写 / 作废 / 导出 | `GET /stocktakes/:id/preview`、`POST .../post`、`POST .../void`、`GET .../export` | `preview.ts`、`post.ts`、`void.ts`、`export.ts` | [inventory.md](inventory.md) |
| 盘点 | 盘盈发现行 | `POST/PATCH/DELETE /stocktakes/:id/discoveries` | `features/stocktake/discovery-*.ts` | [inventory.md](inventory.md) |
| 主数据 | 商品/分类/仓库/客户/货主 | `GET/POST /master/{catalog}`、`PATCH /master/{catalog}/{code}` | `features/master-data/*` | [master-data.md](master-data.md) |
| 主数据 | 系统编码（C/S/W 前缀） | 随新建接口生成 | `features/master-data/code-allocation.ts` | [master-data.md](master-data.md) |
| 主数据 | 往来联系人 / 车辆 | `/master/contacts*`、`/master/vehicles*` | `contacts-*.ts`、`vehicles.ts` | [master-data.md](master-data.md) |
| 条码目录 | 上传候选、差异、发布、放弃、重建 | `/catalog/*` | `features/catalog/*` | [master-data.md](master-data.md) |
| 条码目录 | PDA 离线清单与交接 | `/scan/catalog/*`、`/scan/handoffs/*`、`/catalog/handoffs/*` | `features/catalog/read.ts`、`features/handoff/*` | [master-data.md](master-data.md) |
| 报表 | 工作台 / 数据看板 | `GET /web/dashboard`、`GET /web/analysis` | `features/workbench/*`、`analysis/*` | [reporting.md](reporting.md) |
| 报表 | 明细/月度/周转/库龄 | `GET /web/reports/:kind` | `features/reports/*` | [reporting.md](reporting.md) |
| 列表 | Web 列表读模型与合计 | `GET /web/lists/{inbound,outbound,stock}` | `features/web-lists/*` | [reporting.md](reporting.md) |
| 导出 | 异步 XLSX/CSV 导出 | `POST /web/exports`、`GET /web/exports/:id/download` | `features/web-exports/*` | [reporting.md](reporting.md) |
| 列表 | 列偏好 | `GET/PUT /me/list-preferences/:kind` | `features/list-preferences/*` | [reporting.md](reporting.md) |
| 系统 | 登录 / 退出 / 会话 | `/auth/*`、`/me/*` | `features/auth/*` | [system.md](system.md) |
| 系统 | 操作日志与诊断 | `/audit/*`、`/web/lists/audit/*` | `features/audit/*` | [system.md](system.md) |
| 系统 | 单据编号配置 | `GET /document-numbering`、`PUT /document-numbering/:kind` | `features/document-numbering/*` | [system.md](system.md) |
| 系统 | 业务日期 / 日期更正 | `PATCH /:kind/:id/business-date`、`/:kind/:id/date-corrections` | `business-date/*`、`date-corrections/*` | [system.md](system.md) |
| 系统 | 消息中心 | `/messages/*` | `features/notifications/*` | [system.md](system.md) |
| 系统 | 备份 / 恢复演练 / 健康 | `/maintenance/*` | `features/maintenance/*` | [system.md](system.md) |
| 系统 | 会计期间：月度关账/重开、关账快照（P3-0d，已按授权合并 master `4bf50e0`） | `GET /accounting-periods*`、`POST /accounting-periods/:period/close|reopen` | `features/accounting-periods/*` | [system.md](system.md) |

## 阅读顺序建议

1. 先读 [overview.md](../overview.md) 确认边界与不变量。
2. 再读 [architecture.md](../architecture.md) 了解请求链路与横切机制。
3. 按业务问题进入对应功能文件；每个文件都给出「入口 → 流程 → 表 → 依赖 → 不变量」。

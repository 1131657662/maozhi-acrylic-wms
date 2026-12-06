# 入库与出库列表筛选补全验收

本批从 `master@5da777b` 开工，分支为 `codex/list-filters`。验收环境为本机 Chromium 和独立 MySQL 合成库，结果覆盖 Web 与 API。本批无实体设备或生产验收。

## 查询与导出

在 MySQL 8.0.46 一次性测试库中装入 10,000 张入库单、10,003 张出库单及 20,000 条审计记录。使用列表实际分页投影和计数 SQL 对候选条件分别执行 EXPLAIN，检查结束后释放临时库。

| 条件 | 计数 SQL | 默认排序分页 SQL |
|---|---|---|
| 入库随货单号、车号，分别命中 10 单 | 包含、字面前缀均为 ALL，估算 9,822 行 | 按 inbound_created 索引顺序扫描并过滤 |
| 入库登记人精确匹配 | ref，created_by 索引 | 单一登记人样本按时间索引扫描 |
| 出库建单人，命中 50 单 | 主表 ALL，估算 9,776 行，建计划证据按 operation_target 查找 | 主表使用 outbound_created，审计子查询每次估算 1 行 |

入库两个新增前缀对 `!`、`%`、`_` 作字面转义，出库车号继续包含匹配。两类建单账号均精确匹配。入库行数超过 50,000 或查询 p95 超过 300ms 时补索引，跟踪见 [AUDIT_FINDINGS](../../AUDIT_FINDINGS.md)。迁移仍到 031。

API 覆盖字面通配符、非前缀输入、登记人、首条成功建计划证据、上海自然日边界和不相容条件。浏览器分别按随货单号、车号、登记人查询，并验证两处未提交值由任一查询提交，单端日期可录入、移除、保存和恢复。商品及其匹配方式共计一项，起止日期共计一项。快捷状态与抽屉条件交集为空时仍保留生效条件。

新条件命中 21 张入库单，每页 20 张。全部结果导出 21 张，第二页导出 1 张，跨页选中导出 2 张。三份 XLSX 与屏幕分别比较 231、11、22 个数据单元格，差异均为 0。既有出库三范围也逐字段核对通过。

## 布局证据

侧栏展开 208px。两页的四个条件宽度均为 280、220、200、160px。1440 档可用 1184px，四个操作同排，末端剩余 9.69px；1280 档可用 1024px，四个条件一行，四个操作在第二行右对齐。两档整页横向溢出均为 0。双位数徽标宽度固定；抽屉使用 12px 次要色组标题与 16px 组间距。

| 页面 | 1440 × 960 | 1280 × 800 |
|---|---|---|
| 入库 | [工具栏](../../../.local/evidence/list-filters/inbound-1440-toolbar.png) · [抽屉](../../../.local/evidence/list-filters/inbound-1440-drawer.png) | [工具栏](../../../.local/evidence/list-filters/inbound-1280-toolbar.png) · [抽屉](../../../.local/evidence/list-filters/inbound-1280-drawer.png) |
| 出库 | [工具栏](../../../.local/evidence/list-filters/outbound-1440-toolbar.png) · [抽屉](../../../.local/evidence/list-filters/outbound-1440-drawer.png) | [工具栏](../../../.local/evidence/list-filters/outbound-1280-toolbar.png) · [抽屉](../../../.local/evidence/list-filters/outbound-1280-drawer.png) |

## 自动化结果

- 项目单测 688/688，失败、跳过、取消均为 0。[单测日志](../../../.local/evidence/list-filters/unit.log)
- 相关 E2E 56/56，最终筛选及布局专项复跑 7/7，覆盖两页筛选、视图、三种导出范围、表格列偏好和既有入口。首轮专项发现单端开始日期丢失与抽屉组标题实测 14px，两项修复后复验通过。最终截图等待下拉项加载并核对中文选中值。[相关 E2E](../../../.local/evidence/list-filters/related-e2e.log) · [最终专项](../../../.local/evidence/list-filters/final-filters.log)
- 严格类型检查与 Web 构建通过。Token 检查 494 个 Web 文件，既有 10 项，新增 0 项。[构建](../../../.local/evidence/list-filters/build-final.log) · [Token](../../../.local/evidence/list-filters/tokens.log)

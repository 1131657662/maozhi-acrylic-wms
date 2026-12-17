# 资料与配置 · 开发登记卡（MASTER-CONFIG-v1）

> **状态：P11 requirements 门禁通过（2026-12-11），实现未开始。** §1–§5 为已确认方案；**§6 为 P11 可执行口径（路由/页签/重定向/计数/迁移/子批/测试/审计）**，实现按 §6 与 `IMPLEMENTATION_PLAN` P11 执行；打印配置（B9）不在本批。
> 版本：MASTER-CONFIG-v1 · 2026-12-06；P11 执行口径 2026-12-11。
> 依据：[MASTER_CONFIG_GROUP_REVIEW.md](MASTER_CONFIG_GROUP_REVIEW.md)、[MASTER_DATA_SPEC.md](MASTER_DATA_SPEC.md)、[CATALOG_PAGE_SPEC.md](CATALOG_PAGE_SPEC.md)、[NUMBERING_SPEC.md](NUMBERING_SPEC.md)、[PRINT_SPEC.md](PRINT_SPEC.md)。
> 效果图：`.local/evidence/master-config-redesign/`，只存本地，不进 Git。

---

## 1. 最终结论

分组保留 4 个入口：

```
资料与配置
  基础资料        → 商品 / 分类 / 仓库 / 客户 / 货主 / 车辆
  业务配置        → 业务字典 / 字段配置 / 单据编号规则
  条码目录        → 查询 / 管理目录
  打印配置        → 模板 / 打印别名 / 打印记录（B9）
```

硬约束：

- 不拆新的顶级组；
- 不新增“单据编号规则”独立侧栏项；
- 不新增批次页面；批次是商品规格/等级下的字段；
- 不把字段配置留在基础资料；
- 不把条码上传/发布放到日常首屏；
- 不把打印配置并进业务字典；
- 不做任意自定义枚举/多级字典；
- 不做按货主隔离字典（首版全局）。

---

## 2. 给开发的登记提示词（可直接复制）

```text
【资料与配置 MASTER-CONFIG-v1 · 只登记，不写代码】

版本：MASTER-CONFIG-v1（2026-12-06，已确认）
范围：资料与配置分组：基础资料 / 业务配置 / 条码目录 / 打印配置。
现在只登记，不改代码、不写迁移、不改测试。

一、先读
- docs/MASTER_CONFIG_TEAM_ALIGNMENT.md（本卡）
- docs/MASTER_CONFIG_GROUP_REVIEW.md
- docs/MASTER_DATA_SPEC.md
- docs/CATALOG_PAGE_SPEC.md
- docs/NUMBERING_SPEC.md
- docs/PRINT_SPEC.md
- docs/WEB_UX_SPEC.md、docs/PAGE_REDESIGN_SPEC.md、docs/DECISION_LOG.md

二、最终 4 个入口
1. 基础资料：/master-data
   - 6 个业务页签：商品 / 分类 / 仓库 / 客户 / 货主 / 车辆
   - 字段配置迁出，不在基础资料
   - 去掉商品页“商品 / 批次”页面级双层视图
2. 业务配置：/configuration
   - 页签：业务字典 / 字段配置 / 单据编号规则
   - 字段配置从 /master-data?tab=custom-fields 迁入
   - /system/document-numbering 的只读内容迁入编号规则页签
3. 条码目录：/catalog
   - 首屏查询/扫码；上传、差异、发布、设备交接收进“管理目录”
4. 打印配置：/print-config
   - B9 独立页：模板 / 打印别名 / 打印记录
   - 不并入业务配置

三、必须登记的决策
A. 导航/页面
1. 侧栏仍是“组 → 项”两级；本组固定 4 项，不新增第三级。
2. 基础资料只放业务资料：商品/分类/仓库/客户/货主/车辆。
3. 业务配置放配置：业务字典/字段配置/编号规则。
4. 条码目录是查询工具 + 管理员管理目录，不是普通资料台账。
5. 打印配置保持 B9 独立页，不合并。
6. 批次是商品规格/等级下的字段：不做独立页、不做页面级“商品/批次”切换；商品行保留“批次”操作。
7. 不新增报表中心/收藏页/任意配置框架。

B. 基础资料
8. 6 个页签带数量/停用数。
9. 页头跨资料搜索：名称/编码/联系人。
10. 列表上方数据质量提示：缺分类/缺联系人/重复编码。
11. 每个页签支持导入/导出；导入先校验后提交。
12. 停用前显示引用摘要：商品数、库存、进行中单据；后端仍做统一引用校验。
13. 1280 列优先：品名/规格/货主/分类/状态/操作；操作列不能被截断。
14. 货主不展示编码；客户/仓库编码辅助展示。
15. 空/停用/导入失败态统一。

C. 业务配置
16. 业务字典只做 4 类：计量单位、包装类型、包装颜色、扎带颜色。
17. 字典字段：名称、类型、排序、状态、使用次数、备注。
18. 同一类型名称唯一；被引用不可删除，只能停用。
19. 停用后新商品选不到，历史商品保留名称快照。
20. 商品表单使用下拉；允许显式“新建字典项”抽屉。
21. 存量自由文本必须逐项映射/清洗，不能静默丢弃或自动合并。
22. 字段配置迁入，仍走现有 /master/custom-fields；不新增第三套字段系统。
23. 单据编号规则只读：前缀/日期/位宽/下一号；不提供编辑入口。
24. 旧 /master-data?tab=custom-fields 与 /system/document-numbering 保留重定向。

D. 条码目录
25. 首屏先扫码/输入条码查重量；显示条码、规格、单包重量、当前版本。
26. 明确“条码目录只用于扫码查重量，不参与库存”。
27. 上传、差异预览、整版发布、版本历史、设备交接放“管理目录”。
28. 管理目录只对管理员/有权限者显示。
29. 保留整版原子发布、版本历史/回滚、不逐条改库存的边界。

E. 打印配置（B9）
30. /print-config 保持三页签：模板/打印别名/打印记录。
31. 模板：全局设置、绑定按钮中文选择、通用/货主专用、默认模板、版本、测试打印、停用。
32. 打印别名：货主必选；仓库/客户/商品三类；只影响打印与“导出模板”，页面/库存/报表/明细导出仍用内部名。
33. 打印记录：按任务/按单据聚合；失败重试复用同一任务；补打原因保留；无“新建任务”主操作。
34. B9 未接入前单据打印按钮保持禁用占位，不假装可用。
35. Token 只显示掩码；浏览器不出现明文 Token；地址/Token 变更写审计。
36. 打印配置不并入业务字典或业务配置。

F. 路由/重定向
37. /master-data → 基础资料（6 页签）
38. /configuration → 业务配置（3 页签）
38a. /configuration?tab=dictionaries|fields|numbering
39. /catalog → 条码目录（查询 + 管理目录）
40. /print-config → 打印配置（B9）
41. 旧 /master-data?tab=custom-fields → /configuration?tab=fields
42. 旧 /system/document-numbering → /configuration?tab=numbering
43. 不保留两个入口，不 404。

G. API/数据
44. 业务字典：GET/POST/PUT/PATCH /api/v1/master/options
45. 商品保存校验字典值；停用/引用校验。
46. 存量自由文本映射需要迁移/清洗；不自动合并。
47. 字段配置接口不变；只换页面/路由。
48. 编号规则不新增写接口。
49. 条码目录 API 不变。
50. 打印配置按 B9 接口与数据实现，另批处理。
51. 批量导入复用现有主数据导入服务；不新增任意配置框架。
52. 不新增表/迁移？——业务字典若落库需单独登记迁移；本卡只登记需求，不预先批准迁移。

H. 不做
53. 不做每字段默认/上次记忆。
54. 不把批次做成页面。
55. 不做按货主隔离字典/多级字典/任意枚举。
56. 不做库存估值/ABC/效期/作业效率。
57. 不做报表中心/收藏页。

四、写回规格
- MASTER_DATA_SPEC：基础资料 6 页签；字段配置迁出；批次不作为页面级子视图。
- CATALOG_PAGE_SPEC：查询态与管理目录分离；首屏查询。
- NUMBERING_SPEC：编号规则只读，页面归属改为业务配置。
- PRINT_SPEC：B9 打印配置仍独立；组内第 4 项；不并入业务配置。
- WEB_UX_SPEC / PAGE_REDESIGN_SPEC：4 入口、路由、页签、重定向、1280 列。
- DECISION_LOG：新增 MASTER-CONFIG-v1；说明 B9 打印配置保留、编号规则移入业务配置。
- 验收：本卡 §4 + 效果图。

五、效果图（只登记路径，不复制进 Git）
.local/evidence/master-config-redesign/
- master-base-1440/1280
- master-config-1440/1280（业务字典）
- master-config-fields-1440/1280
- master-config-numbering-1440/1280
- master-catalog-1440/1280
- master-print-templates-1440/1280
- master-print-aliases-1440/1280
- master-print-records-1440/1280

六、现在只回复
已登记 MASTER-CONFIG-v1
- 4 个入口：基础资料/业务配置/条码目录/打印配置
- 基础资料 6 页签，字段配置迁出，无批次页
- 业务配置 3 页签：字典/字段/编号规则
- 条码查询优先，管理目录后置
- 打印配置 B9 独立
- 旧 URL 有重定向
- 未改代码
```

---

## 3. 效果稿

已出 16 张：

| 页面 | 1440 | 1280 |
|---|---|---|
| 基础资料 | `master-base-1440.png` | `master-base-1280.png` |
| 业务配置 · 业务字典 | `master-config-1440.png` | `master-config-1280.png` |
| 业务配置 · 字段配置 | `master-config-fields-1440.png` | `master-config-fields-1280.png` |
| 业务配置 · 编号规则 | `master-config-numbering-1440.png` | `master-config-numbering-1280.png` |
| 条码目录 · 查询 | `master-catalog-1440.png` | `master-catalog-1280.png` |
| 打印配置 · 模板 | `master-print-templates-1440.png` | `master-print-templates-1280.png` |
| 打印配置 · 别名 | `master-print-aliases-1440.png` | `master-print-aliases-1280.png` |
| 打印配置 · 记录 | `master-print-records-1440.png` | `master-print-records-1280.png` |

---

## 4. 验收重点

- 4 个入口可达，侧栏无重复；不新增第三级菜单。
- 基础资料 6 页签，无字段配置页签；无页面级“商品/批次”切换。
- 业务配置 3 页签；字段配置/编号规则旧 URL 重定向，不 404。
- 条码首屏查询可用；管理目录权限正确；不逐条改库存。
- 打印配置保持 B9 三页签；未接入前打印按钮禁用占位。
- 1440/1280 无页面横滚；1280 操作列可见。
- 字典存量自由文本不丢；停用/引用校验通过。
- 不新增表/迁移需另行登记；本卡不预先批准。
- 不改库存/单据/打印数据边界。

---

## 5. 边界

- 本卡只登记，不实现。
- B9 打印配置仍是设计锁定、未实现；不得拿本卡当 B9 实现授权。
- 业务字典若落库需要单独迁移评审；不得在登记阶段顺手加表。
- 批次仍只是字段，不做页面。
- 效果图是设计评审稿，不是实现验收证据。

---

## 6. P11 可执行口径（2026-12-11 requirements 门禁通过；实现未开始）

> 依据 `DECISION_LOG` P11-1…P11-20、`TEAM_TEST_GOVERNANCE` §21、`AGENTS.md`「P11 组级 L3 与合并候选冻结」。§1–§5 的方向不变；本节把「做什么、路由在哪、页签几个、旧 URL 去哪、迁移几号、什么时候算过」写死，供实现/验证/评审按合同执行。**本节只改文档，未写产品代码/测试/迁移，未合并/未 push。**

### 6.1 基线与工作区

| 项 | 事实 |
|---|---|
| 基线 | **`master 51fee3fa`**（P10 已合并；P11 文档已归集；预览按队长口径 P10） |
| 工作区 / 分支 | `.local/p11-work` / `codex/p11-master-config`，均从 `51fee3fa` 新建；**禁止改主工作区** |
| 页面计数（实测） | **38 path（含 `/*`）/ 14 `hideInMenu` / 侧栏 22（2/2/6/7/3/2）/ 报表分析 7** |
| 迁移（实测） | `apps/api/migrations` 114 个文件，最新 **057**；P11 只新增 **058**，P12 顺延 **059** |

### 6.2 三张子批卡（同分支串行，不跳卡）

| 子批 | 范围 | 关键落点 | 依赖 |
|---|---|---|---|
| **P11-1 分组 + 基础资料** | `/master-data` 6 页签；字段配置迁出；去掉商品/批次页面级双层视图；页签计数；跨资料搜索；数据质量提示；每页签导入/导出；停用引用摘要；1280 列；**`/configuration` 路由壳（字段配置/编号规则页签迁入并可用，字典页签先空态）+ 旧 URL 重定向**；**058 迁移（字典表 + 导入 kind 扩展）** | `routes.ts`、`sidebar-menu`、`features/master-data/**`、`features/document-numbering`（迁入壳）、`features/configuration/**`（壳）、`apps/api/src/features/master-data/**`、`apps/api/migrations/058_*` | 无（首个） |
| **P11-2 业务配置** | 业务字典 4 类 CRUD/停用/引用/新建项抽屉；商品保存校验；存量自由文本映射；**字段配置/编号规则页签已由 P11-1 迁入，本卡不重做**；编号只读 | `features/configuration/**`（字典与映射）、`apps/api/src/features/master-config/**` 或 `master-data/options*`、`packages/contracts` | 依赖 P11-1（058 已建 `master_options`） |
| **P11-3 条码目录** | `/catalog` 首屏查询/扫码 + 管理目录（上传/差异/发布/版本历史/设备交接/旧目录）；管理权限按现有权限；不逐条改库存；交接只读 | `features/catalog/**`（重排，复用现有组件） | 依赖 P11-2（侧栏/路由稳定） |

**打印配置（B9）不建卡、不实现**：不新增 `/print-config` 路由/侧栏项/API/表/占位页；`PRINT_SPEC` §10 保持设计锁定，B9 另批登记。

### 6.3 路由、页签与重定向（P11 最终态）

| 入口 | 路由 | 页签 | 旧 URL |
|---|---|---|---|
| 基础资料 | `/master-data` | 商品 / 分类 / 仓库 / 客户 / 货主 / 车辆（`?tab=`，默认 `products` 不写参） | `?tab=custom-fields` → `/configuration?tab=fields`（replace） |
| 业务配置 | `/configuration` | 业务字典 / 字段配置 / 单据编号规则（`?tab=dictionaries\|fields\|numbering`，默认 `dictionaries`） | — |
| 条码目录 | `/catalog` | 无顶层页签；查询态 + 「管理目录」面板（`?manage=1`，非新路由） | — |
| 打印配置（B9） | **本批不实现**；将来 `/print-config`（3 页签） | — | — |
| 旧编号页 | `/system/document-numbering` **保留为隐藏重定向路由** → `/configuration?tab=numbering`（replace，保留 search/hash 中可识别参数） | — | — |

**页面计数（P11 预期）**：`+1` `/configuration`、`−0`（编号页保留为重定向）；**39 path / 15 hideInMenu / 侧栏 22 / 报表分析 7**（业务页 37 = 22 侧栏 + 2 页头 + 13 隐藏）。B9 将来再 `+1`（40 / 15 / 23）。**实施后必须实测复核并回写 `PAGE_INVENTORY`/`WEB_UX_SPEC`**；旧预估「+2/−1」含 B9 与删除编号页，本批不采用。

### 6.4 页面要点（验收口径摘要）

- **基础资料**：页签标签显示启用数（`GET /master/summary`，失败显示「—」不阻断）；页头「搜索全部资料…」跨名称/编码/联系人（`GET /master/search`，结果跳对应页签带 `keyword`）；列表上方一行数据质量（缺分类/缺联系人/同名档案/重复编码=0，点击跳对应页签与筛选）；每页签「导出当前视图」（CSV，上限 20,000 行）与「导入」（模板→预览→确认，admin，重复跳过）；停用前引用摘要（`GET /master/:catalog/:code/references`，422 仍权威）；商品行「批次」打开 720px 抽屉（无页面级双层视图）；1280 默认列与右固定操作见 `PAGE_REDESIGN_SPEC`。
- **业务配置**：字典 4 类（单位/包装类型/包装颜色/扎带颜色），列 名称/排序/使用次数/状态/备注/操作；唯一主操作「新增字典项」（admin）；被引用只能停用；「存量值映射」为次级 admin 动作（预览→映射/新建并映射/保留历史值，不自动合并）；商品表单下拉 + 新建字典项抽屉；字段配置复用现有能力；编号规则只读（3 类 RK/CK/GZ + 说明「盘点 PD 编号另属 B10」，无编辑入口）。
- **条码目录**：首屏查询优先（货主必选 → 版本摘要 → 扫码查询 → 条码/规格搜索与规格分组）；上传/差异/发布/版本历史/交接/旧目录进「管理目录」；入口对 admin/operator 可见、面板内动作按现有权限逐个渲染；不新增权限点、不新增路由；目录移出/发布不推断出库、不写扫码事实、不逐条改库存；设备实时观测仍「不支持」。

### 6.5 迁移 058 与旧库降级

- `058_master_config.up/down.sql`：①`master_options`（`type` CHECK 4 类、`name`、`display_order`、`active`、`memo`、时间戳、`UNIQUE(type,name)`）；②`master_import_jobs.kind` CHECK 扩到 6 类、`master_import_rows.action` 增 `skip`、`master_import_jobs` 增 `skipped_rows`（`valid_rows + error_rows + skipped_rows = total_rows`）。
- down：字典表非空或存在新 kind 导入任务时在任何 DDL 前拒绝；up/down/再 up 必须在 L2 演练并登记。
- 旧库（未应用 058）：字典接口 409 `SCHEMA_NOT_MIGRATED`；商品表单降级自由文本并提示；商品保存**不做**字典校验（不得静默通过伪装成功）。
- **P11 只允许 058 一个新迁移**；P12-1 从 **059** 起。

### 6.6 测试与组级门禁

- 子批只跑 `check:preflight` + `build` + 定向 API/单测 + 定向 E2E（合同列出的 spec 集，因为 `apps/web/config/`、`pages/`、`components/` 在 impact-map 为 `all`）+ 独立验证/评审；**禁止子批完整 test/E2E**。
- `sidebar-ia`、`master-*`、`product-batches`、`custom-fields`、`numbering`、`catalog-*` 等既有断言按新规格同步；新增 spec 先入 `tests/e2e/impact-map.json`；禁止删断言/放宽/retries/sleep/fixme。
- 组末在含 **P6…P11 累计代码 + 全部 closeout docs** 的候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库）；closeout 入候选、**L3 后不追加提交（含 docs）**；失败冻结/分类/隔离、新 SHA 完整重做；同 SHA 一次、每批默认最多 2 次、第 3 次须批准。
- 组级 L3 前完成**非实现者**设计理念审计（`.local/p11-visual-audit.md`，1440/1280 + 关键态）；principle gap 阻断；审计通过 ≠ L3 通过 ≠ 可合并。

### 6.7 本文不改的事

- 不改库存/单据/审计/条码发布/编号发号写链；不改 `master_products` 身份与库存键；不迁移历史单据；不新增角色/权限点；不引入新 UI 库/字体；不做 P12/PDA/小程序；不合并/不 push。

## 7. P23 业务配置专项整改口径（2026-12-17 用户委托；Wave 0 requirements；实现/验收未开始）

> 依据 `DECISION_LOG` P23-1…P23-14、[`P23_SPEC.md`](P23_SPEC.md) §3/§5、[`P23_ACCEPTANCE.md`](P23_ACCEPTANCE.md) §2；§1–§6 的方向与历史口径保留，P23 冲突处按本节与 `P23_SPEC`。**本节只改文档，不写实现/验收/L3；无新迁移。**

- **业务字典 B**（`/configuration?tab=dictionaries`）：四类（计量单位/包装类型/包装颜色/扎带颜色）由顶部分段改为**页内左侧分类 + 右侧列表**（窄屏可收回横向分段）；明示“所有货主共用”“停用后新商品不能选，已有商品仍保留原名称”“使用次数按商品资料统计”；列表列 名称/排序/使用次数/状态/备注/操作（编辑 + 更多：停用/启用）；不新增删除；被引用只可停用；启停二次确认保留；**S3：列表 `total` 加载/失败不显示“共 0 条”假 0，四态互斥**。
- **字典选择器与抽屉**：商品表单四类下拉加载与失败分开（“正在加载”/失败+重试）；切类型清空可见关键词与状态；**默认排序不传 `displayOrder`，由后端按整类末位**（`options/service.ts` 现有 `MAX(display_order)+1` 逻辑）；文案改为“已被引用，可停用后新建其他名称。恢复原名称请重新启用。”，与同类型停用重名拒绝一致；编辑抽屉切为停用再保存走二次确认；旧库 409、重名、使用数>0、取消恢复保持。
- **存量值映射 B**（840px）：默认全部保留；仅同名项存在且启用时可初始映射，**停用项不可作为目标**（新建并映射可用）；无改动禁用应用；文案“涉及 N 处商品资料值”“已处理 N 处资料值”，注明同一商品多列各计 1 处；**契约 K2（`P23-19` 定稿）**：预览增 `affectedProductCount`/`newOptionCount`/`planFingerprint`（全部 optional、服务端总返回），应用响应增 `affectedProductCount`，计划请求可选 `expectedFingerprint`（不一致 409 `MASTER_OPTION_PLAN_CHANGED` 要求重看；同方案重跑幂等；`totalAffected`/`appliedRows` 仍为覆盖处数、不新增 `changedRows`）；`newOptionCount` 仅有效 create、按 `(type,newName)` 去重、排除已有（含停用）与计划内重复/无效；**1,000 动作上限提前报告（超限显式 422 `MASTER_OPTION_PLAN_TOO_LARGE`）、不静默分批**；任何改动清预览；二次确认保留；只改商品资料四列、不自动合并/不丢弃历史值。
- **字段配置 B**（`/configuration?tab=fields`）：按业务含义合列（使用对象/字段标签与键/数据格式/业务规则/排序/状态/操作）；更新时间进详情；0 位与未设置分开；校验并消费 **URL 白名单六参数（`objectType`/`dataType`/`status`/`keyword`/`page`/`pageSize`）**，清空筛选清 URL、非法页码回退（后端已接受旧六参数、未知参数 422）；空/失败/权限/键盘态按 MC-18；不重做字段业务能力。
- **单据编号规则 B**（`/configuration?tab=numbering`）：下一号前置；三类共用说明仅在规则相同时合并；只读标签 + 刷新预览；**去掉内部批号 B10**，用“盘点单独立编号”；刷新失败保留**上次成功响应的规则与业务日期 `dateKey`** 并就地提示（**不新增 `updatedAt` 字段/迁移**，`P23-19`）；区分“未占用”（`preview` 非空）与“不可预览”（`previewError`）；无编辑/保存、不发 PUT、不猜号、预览不占号；旧 `/system/document-numbering` 重定向保持。
- **相关表单异常**：商品四类字典下拉（加载/失败/空/停用）与新建字典项返回；映射/字典/字段/作业设置抽屉关闭与 Esc/遮罩/载入历史 dirty 保护、冲突保留输入（`P23_SPEC` MC-12）；表单不显示内部键/UUID/货主编码。
- **文件 owner（`P23-21`）**：T6R 拥有 `apps/web/src/features/configuration/**`、`features/master-data/{dictionaries,custom-fields}/**`、`features/document-numbering/**`、`components/form-protection/**`、`components/ui/**`、`components/RequestError*`（其他实现者需共享组件改动向 T6R 提需求）；T3 拥有 `features/master-data/**` 其余与 master-data 测试；T5 只拥有 `features/catalog/**`；T7 唯一拥有 `tests/e2e/impact-map.json`。
- **既有缺口/不做**：G-01 同规格偏离 >10% 标黄不属业务配置且不纳入 P23；G-02/G-03 见 `CATALOG_PAGE_SPEC` §19.5；不新增“按货主隔离字典”或任意枚举；不改发号规则/计数器/幂等/容量报错；不改库存/单据/审计写链；不扩其他模块；无新迁移/路由/权限/角色/UI 库/字体；超范围先停下报告；实现/独立复核（T2/T6R/T3）/验收/L3 分派与证据按 `TEAM_TEST_GOVERNANCE` §29 与 `P23_SPEC` §4/§7。

修订记录：2026-12-11 P11 requirements 门禁（只改文档，未实现）：新增 §6 可执行口径（路由/页签/重定向/迁移 058/子批/测试/审计）；§1–§5 方向不变。2026-12-17（T1，P23 Wave 0 requirements，docs-only）：新增 §7 P23 业务配置整改口径；只改文档，未改产品/测试/迁移/契约、未跑测试/构建、未 commit/push；不写实现/验收/L3 通过。

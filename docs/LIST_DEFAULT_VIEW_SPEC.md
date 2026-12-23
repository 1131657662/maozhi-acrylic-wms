# 列表默认视图（LIST-DEFAULT-VIEW）· P10 规格与设计

## R2 生效补充（2026-12-22；F13/F14/F15）

> 本节由 R2-W0 写入（docs-only）；不改 P10 已保存视图 key/结构/默认名/每用户每页一个默认视图/URL 优先/首次查询前应用等既有口径，只补充 R2 正确性要求（`DECISION_LOG` R2-05）。R2 基线 `master 6c74d988`；本节不表示已实现/已验收。

- **F14 保存与恢复共用参数定义**：`use-list-views.ts` 保存与 `view-entry.ts` 入口解析必须共用同一套“该页接受的业务参数”定义（按 kind），而不是一处保存全量 params、另一处维护缺键的 `KIND_KEYS`。至少补齐当前缺失的 `activity/trendMonths/sortDirection/quick/category/warehouseCodes/stale` 等（仅各 kind 实际支持者）。验收覆盖 10 个接入列表（入库、出库、操作记录、库存查询、6 张报表）：保存→设为默认→重进（URL 无业务筛选）→核对**首次列表请求**条件一致（含排序/单位/列）；禁止首屏先请求全部再跳变。旧保存/默认视图兼容：曾因白名单缺键被判失效的视图在键被接受后应可加载；真正未知/非法 key、悬空默认仍按 §5.3 回落全部并提示，不自愈篡改用户视图。URL 显式业务筛选仍优先于默认视图；自定义筛选/排序/列/单位一致；翻页/改列不退出默认态的语义不变。
- **F15 `viewAll` 保留有效 `pageSize`**：顶部条 `×`/「查看全部」、菜单「全部」、重置统一语义：清业务筛选、退出默认态、回第 1 页（`page=1`）、**保留当前有效 `pageSize`**（例如 100 保持 100，不回退 50；非法/缺省按页面默认值）；保留列设置/列宽/列固定/单位等非筛选偏好；保留 `sortBy/direction` 现状按 §5.1/§5.2 既有行为，但不得把默认视图的业务筛选重新带入；报表 `viewToken`/固定查询快照不被查看全部/重置误改（报表重置后需重新取得有效快照，按既有快照语义，不把旧 token 拼新条件）。§8 A6 按本口径验收并新增“pageSize=100 保留”断言；`use-list-state.reset` 与 `viewAll` 可拆分或参数化，但不得两处各自维护页大小。
- **F13 来源条件在列表状态中保留**：从工作台待办进入时 URL 携带的来源条件（出库 `stale=true`、入库 `history=live` 等）属于有效业务筛选；追加/修改单号、日期等普通条件时必须保留，工具栏重建查询（`document-toolbar.tsx` 等）不得只回填 `quickStatus` 而覆盖来源字段；仅移除来源标签或重置清除；`viewAll`/保存/默认视图含来源条件时按业务筛选处理（保存/恢复一致）；`view-entry.ts` 须接受相关来源键（如 `stale`）并在保存/恢复往返中保留。
- **不变量**：不改 P10/P21/UI-CONSISTENCY 的 key/结构/`WEB_LIST_VIEW_SCHEMA_VERSION`、覆盖 10 页、不新增 API/迁移/权限/写链/路由；不引入新 UI 库/字体；视图与默认只影响本机显示偏好；不记忆“上次筛选”；不组织级/跨设备。验证：定向单测 + 受影响 E2E（L1 `--base=6c74d988`）；禁止完整 test/E2E；最终 L3/合并/推送/预览/迁移/发布另批。

## R1 生效补充（2026-12-20；F11/F12）

> 本节由 R1-W0 写入；不改已保存视图 key/结构/默认名/每用户每页一个默认视图等 P10 口径，只补充 R1 正确性要求（`DECISION_LOG` R1-13）。

- **F11**：库存等列表从默认视图/查询进入“查截止库存”时必须携带生效的货主、仓库及查询条件；无法被目标页承接的条件须明确提示，不得丢失后静默跳转；返回列表/重置视图后原筛选与分页语义保持。
- **F12**：列表选中项按用户 + 列表 + 真实业务范围（含默认视图/当前筛选/货主仓库范围）隔离；入库/出库、盘盈/盘亏不串选；排序、跨页、筛选、清空、导出与详情返回不把隐藏范围外行带入批量操作；默认视图加载/列设置不得造成勾选表格位移或既有布局回退（U-10 留 R2）。
- **状态**：R1 已实现（`417872e7`）、t17/t19 独立验证通过、t23 评审 pass；独立 E2E 未重跑（O-W3-03 边界）；未执行完整 L3/合并/推送，边界见 [R1_ACCEPTANCE.md](R1_ACCEPTANCE.md)。

> **状态：P10 requirements 门禁通过（2026-12-10）；实现未开始；本批只改文档，未写产品代码/测试/迁移，未合并/未 push。**
> 基线：`master 6ade9c3b`（P9 已合并；P10/P11 规格已归集；预览按队长口径 P9）。工作区 `.local/p10-work`、分支 `codex/p10-list-default-view`，均从 `6ade9c3b` 新建。
> 目标：解决“每次进列表/报表都要重新选仓库/货主”的重复操作，但**不做逐字段默认，也不静默记住上次筛选**。
> 结论：**用已保存视图 + 每个用户/每页最多一个“显式默认视图”**。
>
> 关联：[FILTER_DEFAULT_REQUIREMENT.md](FILTER_DEFAULT_REQUIREMENT.md)（需求核查）、[WEB_UX_SPEC.md](WEB_UX_SPEC.md) §12/§14.15、[PAGE_REDESIGN_SPEC.md](PAGE_REDESIGN_SPEC.md)「列表默认视图（P10）」、[DECISION_LOG.md](DECISION_LOG.md) P10-1…P10-14、[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)「P10」、[PAGE_INVENTORY.md](PAGE_INVENTORY.md) P10 注、[TEAM_TEST_GOVERNANCE.md](TEAM_TEST_GOVERNANCE.md) §20。

> **2026-12-16 P21 修订指针（2026-12-17 requirements 已确认；实现/独立验证/评审/视觉完成（T7 L2 pass t34、T9 视觉 pass t37、T8 终审 pass t39）；L3 未执行；未合并/未推送）**：P21 在入/出库列表新增独立列 `containerNo`（并新增查询参数 `containerNo`），要求**已有保存列设置/默认视图自动补入新列并保留原设置**；补充规则见本文 §12 与 [`P21_SPEC.md`](P21_SPEC.md) §6.4。**不改 P10 的 key/结构/`WEB_LIST_VIEW_SCHEMA_VERSION`/默认视图优先级/菜单动作/本地存储规则**；P10 历史结论保留。P21 实现/独立验证/评审/视觉完成；L3 未执行；未最终验收；用户 2026-12-17 已确认 D1–D7 全部按建议；实现/独立验证/评审/视觉完成；L3 未执行；未合并/未推送。

> **2026-12-19 UI-CONSISTENCY 修订指针（用户 2026-12-19 确认方案）**：§5.2 默认视图名称与 §5.3 失效/忽略条件提示条改为**仅在真实截断时用 antd `Tooltip` 展示全文（测量式，不使用原生 `title`）**，取代旧「`title` 全名」「以 `title` 展开」表述；其余 P10 规则（key/结构/schemaVersion、优先级、菜单动作、清除语义、本地存储与不变量）不变。见 `VISUAL_SPEC` §6、`WEB_UX_SPEC` §9.2/§14.15、[UI_CONSISTENCY_ACCEPTANCE.md](UI_CONSISTENCY_ACCEPTANCE.md)。

---

## 1. 一句需求与边界

用户可以把**某个已保存视图**设为默认；进入页面且 URL 没有显式业务筛选时，自动应用该视图；顶部常显“默认视图：xxx”，可一键回到全部。

**是：**

- 每用户、每页面（`kind`）最多一个显式默认视图；
- 默认视图是“已保存视图之一”，可解释、可命名、可取消；
- 默认视图 = 该视图的条件 + 排序 + 列设置 + 单位（与手动选中该视图完全一致）。

**不是（P10 明确不做）：**

- 不是每个字段各记一个默认值（默认仓库 + 默认货主 + 默认状态叠加）；
- 不是静默记住上次筛选，也不改变 `DECISION_LOG` Q2「不记忆上次货主」；
- 不是组织级/全局强制默认、不是团队共享视图、不是跨设备同步；
- 不是“保存当前条件即自动成为默认”（必须显式点“设为默认视图”）。

> 与 Q2 的关系：Q2 约束的是**临时上次选择**；默认视图是**用户显式保存并显式设为默认**的一组条件，进入页面时**可见、可清除、名称常显**，不构成静默记忆。

---

## 2. 覆盖页面清单（10 页 / 10 个 `kind`）

`BusinessList` 的 `useListViews` 以 `config.name` 作为 `kind`。2026-12-10 在 `6ade9c3b` 只读核对：当前**真正渲染保存视图入口**的页面共 **10 页**，全部在 P10 覆盖；其余列表/报表页不新增视图入口，也不做默认视图。

| # | 页面 | 路由 | `kind` | 视图入口形态 | P10 改动 |
|---:|---|---|---|---|---|
| 1 | 入库列表 | `/inbound` | `inbound` | `DocumentViewMenu`（P8 v3 视图菜单） | 菜单加设为/取消默认、默认标签、重命名；顶部条 |
| 2 | 出库列表 | `/outbound` | `outbound` | `DocumentViewMenu` | 同上 |
| 3 | 操作记录 | `/audit` | `audit` | `ListViewToolbar`（筛选卡内） | 菜单加动作；内置项改名「全部」；顶部条 |
| 4 | 库存查询 | `/stock/query` | `stock` | `ListViewToolbar` | 同上 |
| 5 | 出入库明细 | `/reports/details` | `report-details` | `ListViewToolbar`（报表壳筛选区） | 同上 |
| 6 | 收发存汇总 | `/reports/stock-summary` | `report-stock-summary` | `ListViewToolbar` | 同上 |
| 7 | 库存流水 | `/reports/stock-ledger` | `stock-journal` | `ListViewToolbar` | 同上 |
| 8 | 库存库龄 | `/reports/aging` | `report-aging` | `ListViewToolbar` | 同上 |
| 9 | 周转率 | `/reports/turnover` | `report-turnover` | `ListViewToolbar` | 同上 |
| 10 | 盘点差异 | `/reports/count-variance` | `report-count-variance` | `ListViewToolbar` | 同上 |

**明确不覆盖（并说明理由，避免实现阶段误扩）：**

- `/stock`（库存概览）、`/stock/as-of`（截止库存快照）、`/statements`（对账文档，非 `BusinessList` 视图）：**当前不渲染保存视图入口**，P10 不新增入口、不做默认视图；
- `/stocktakes`、`/cycle-counts`、`/exceptions`、`/master-data`、`/catalog`、`/messages`、`/me` 等：自有列表/页签，不接 `BusinessList` 视图，P10 不动；
- `/reports/monthly`：隐藏重定向，无页面。

> 页面计数不因 P10 改变：**38 path / 14 `hideInMenu` / 侧栏 22 / 报表分析 7**（`6ade9c3b` 实测）。P10 **不新增路由/侧栏/权限点/业务对象**。

---

## 3. 现状核对（实现输入，不改代码）

2026-12-10 只读核对 `6ade9c3b`：

- `apps/web/src/components/BusinessList/use-list-views.ts`：视图 schema 为 `{schemaVersion,name,params,columns,unit?}`，数组上限 20，存 `b6b-list-views:${encodeURIComponent(identity)}:${kind}:v${WEB_LIST_VIEW_SCHEMA_VERSION}`（当前 `WEB_LIST_VIEW_SCHEMA_VERSION=1`）；只有 `save/apply/remove`，**没有 `isDefault`/`defaultView`，没有重命名**。
- `DocumentViewMenu`（入/出库）：内置项文案「默认视图」表示“全部”，自定义项有「另存为…」「删除」，无重命名、无设为默认。
- `ListViewToolbar`（其余 8 页）：下拉 + 名称输入 + 「保存视图」+「删除视图」，无重命名、无设为默认；内置“清空选择”等同于回到全部。
- `BusinessList` 对 `filters` 为 `ReactNode` 的页面自动包 `BusinessListFilterContent`（含 `ListViewToolbar`）；入/出库用函数式 `filters` 自行放 `DocumentViewMenu`。两处是同一能力的两种外壳，P10 必须**同步**，不允许只改一处。
- 入口渲染条件：`identity !== 'anonymous'`（匿名不显示、不读写偏好）。
- 现有视图 E2E：`inbound-list-toolbar`、`document-list-filters`、`audit-page`、`web-list-preferences`、`b6i4-resize-lifecycle`、`b6b-preferences` 等直接断言菜单文案/存储 key；P10 文案与存储变化必须同步这些 spec（只允许按新规格更新断言，不得删断言/放宽）。

---

## 4. 入口与优先级

### 4.1 优先级（唯一口径）

```
URL 显式业务筛选  >  用户默认视图  >  页面内置默认（全部）
```

- 只要 URL 含**任一业务筛选参数**（值非空），就完全按 URL，**不应用默认视图**；
- URL 不含业务筛选时才应用默认视图；
- 没有默认视图（或默认不可用）→ 现有页面默认行为（全部/页面默认期间），与今天一致；
- 默认视图的列、单位、排序与手动选中该视图一致。

**业务筛选参数判定**（进入页面时只看原始 URL，不看 `state.params` 合并结果）：

- 非筛选键只有：`page`、`pageSize`、`sortBy`、`direction`（`traceId` 永不进 URL；`listReturn` 存 router state，不占 URL 键）；
- 除以上键外，URL 出现的**任何非空键**都视为显式业务筛选 → URL 模式；
- 下钻/相关分析/报表互链携带的参数一律视为显式，**不得**被默认视图覆盖；从详情返回还原的列表 URL 按其是否含业务条件判定（见 §4.4）；
- 页面如需新增非筛选键，必须在该页规格显式登记并加入该页 `nonFilterKeys`，不得用“看起来像导航参数”当借口绕过 URL 优先。
- 已登记的页面级非筛选键：库存查询 `/stock/query` 的 `layer`（聚合/桶层视图切换，不是业务条件）；其余页面目前没有额外非筛选键。

### 4.2 进入页面判定（只判定一次）

```
onEnter:
  identity === 'anonymous'              → mode=all（不读本地默认）
  url 有任一业务筛选键                    → mode=url（不应用默认、无顶部条）
  否则 defaultName 有效且视图存在          → mode=default，effective={...页面默认, ...view.params, ...fixed}
  否则                                   → mode=all
```

- 判定在**首次渲染**完成；之后由用户动作驱动（见 §4.4），**不在每次渲染重算**，避免翻页后误判；
- 应用默认视图**不改写 URL**：URL 保持进入时的样子（无业务筛选），刷新仍套默认，浏览器返回不被污染；
- 页面 `fixed` 参数（如报表 `scope=inventory`、库存固定参数）始终优先，视图参数不得覆盖；
- 视图未包含的键沿用页面默认（与手动选中视图一致），不得把“视图没写”当成空条件。

### 4.3 首次查询前应用（硬要求）

- 默认视图必须在**首个查询 key** 上生效：首屏用 `effective` 参数直接请求，**不允许**先按 URL/全部发一次请求、再用 `useEffect`/`setSearch` 二次请求；
- 不允许出现“表格先渲染全部行、再切成默认视图行”的闪动，也不允许“先显示全部计数再跳变”；
- 列设置同样在首屏生效（读取默认视图 `columns`），不得先按本地列渲染再闪成视图列；
- 首屏等待期间用现有骨架/加载态；顶部条名称在首屏即出现（与数据加载无关）；
- 判定 + 读取 localStorage 均为同步操作，不新增网络请求、不新增 loading 阶段。

> 推荐实现（供实现批参考，不是本批改动）：扩展 `useListState(defaultSort, fixed, defaults, omitted, entry)`，由第 5 个参数提供 `mode/effectiveView`，使 `state.params` 首屏即为 `effective`；查询、筛选初值、chips、导出全部读同一 `state.params`，自然满足“首次查询前应用”。禁止用 `useEffect` 二次校正参数。

### 4.4 何时退出默认态

| 用户动作 | 是否退出默认态 | 说明 |
|---|---|---|
| 提交查询/改任一业务筛选/切状态标签/应用**其它**视图 | 退出 | 写 URL 显式条件，顶部条消失；手动选中默认视图本身时条件一致，保持默认态 |
| 改排序 | 退出 | 排序属视图内容，已不等于默认视图 |
| 翻页/改每页条数 | 不退出 | 页码不进视图；顶部条保留 |
| 改列宽/显隐/固定/列顺序 | 不退出 | 仅显示偏好；刷新仍回默认视图列（与手动选视图一致，文案需说明） |
| 点顶部条 × /「查看全部」/菜单「全部」 | 退出 | 清筛选、保留列设置、回第 1 页 |
| 从详情返回（`listReturn`，存 router state，不占 URL） | 按还原后的 URL | 返回时还原进入详情前的列表 URL；该 URL 有业务条件即 URL 模式，无业务条件则重新套默认 |

- 已交互后再刷新：URL 已固化本次条件 → 按 URL（等价保留用户操作），顶部条不出现；这是预期，不按缺陷处理；
- 未交互时刷新：URL 无业务筛选 → 仍套默认视图。

---

## 5. 交互规格

### 5.1 视图菜单/动作（两处外壳同一套动作与文案）

承载形态允许不同：入/出库是 `DocumentViewMenu` 下拉菜单；其余 8 页是 `ListViewToolbar`（筛选卡内的「视图」下拉 + 名称输入 + 按钮组）。两处必须提供**同一组动作、同一套中文文案与默认标记**，不允许只有一处能设默认/重命名。下拉菜单按下列顺序；按钮组按同一顺序从左到右（保存/另存为可沿用现有名称输入 + 按钮）。

> 工具条允许**紧凑措辞**：按钮显示「设为默认」「取消默认」「重命名视图」「删除视图」，与菜单的「设为默认视图」「取消默认视图」「重命名…」「删除」同名同义、同顺序、同 toast；仅仅是受筛选卡宽度限制的文案压缩，不改变动作集合与语义。

菜单顺序固定：

```
✓ 全部                         ← 内置项（原「默认视图」改名；不可删）
  W01 常用            ★ 默认    ← 自定义视图 + 默认标记
  W02 常用
  ─────────────
  保存当前视图…
  另存为…                      ← 仅选中自定义视图
  重命名…                      ← 仅选中自定义视图（P10 新增）
  设为默认视图                  ← 选中自定义视图且不是默认
  取消默认视图                  ← 选中自定义视图且是默认
  删除                         ← 仅选中自定义视图，危险，二次确认
```

- **内置项改名**：`默认视图` → `全部`（`view-copy.ts` 与断言同步）。理由：P10 引入真正的“默认视图”后，原文案会与动作项、顶部条歧义；一个页面只能有一个“默认”，内置“全部”不是默认视图。
- **默认标记**：默认视图名称右侧显示主色 `★` + 文本「默认」（两项都要，不只靠颜色/图标；读屏文案「默认视图」）。
- **设为默认视图**：点击即生效，不弹二次确认；toast「已将「W01 常用」设为默认视图」；若本页已有其它默认视图，直接替换为新的（每页唯一），toast 同上，不弹“是否替换”。
- **取消默认视图**：toast「已取消默认视图」；菜单选中项回到「全部」；`default` key 清除。
- **取消默认 = 退出默认态**：与删除默认视图同路（`viewAll()` + 选择归位「全部」+ 恢复选中视图前的列设置），顶部条同时消失；不允许出现「已取消默认但顶部条仍在」的两种状态并存。
- **重命名…**：Modal 输入（复用保存/另存为的弹窗样式），校验：非空、≤40 字符、不能叫「全部」、不能与现有视图重名；确认后视图改名，**若该视图是默认视图，同一次动作内更新默认指向**；toast「已重命名为「W02 常用」」（默认时「已重命名默认视图为「W02 常用」」）。失败（本地存储不可写）提示「重命名失败，请重试」，**不得出现“视图已改名但默认仍指向旧名”的半状态**。
- **保存同名覆盖**：与现有行为一致（同名即覆盖条件/列/排序）。若覆盖的是默认视图：默认标记不变、名称不变，下次进入使用新条件，不弹确认、不取消默认。
- **删除**：沿用二次确认「删除此保存视图？」。若删除的是默认视图：同一动作清除 `default` key，toast「默认视图已删除，已回到全部」，当前选中回到「全部」并按全部条件；不得留下悬空默认。
- **键盘/可访问性**：菜单可 `ArrowDown` 打开、`Enter` 选择、`Esc` 关闭并归还焦点（现有）；新增项不改变键盘路径；默认 `★`/「默认」有读屏文本。

### 5.2 顶部“默认视图”条

默认态显示，位置固定在**筛选区之后、结果区之前**：

- 入/出库（`DocumentToolbar` 外壳）：筛选卡之后、状态 tabs/结果条之前；
- 其他 8 页（`ListViewToolbar` 外壳）：筛选卡之后、结果条之前；
- 报表壳（`ReportShell`）：筛选区之后、KPI 之前（与其余页语义相同：紧贴筛选、在结论之前）。

内容与几何：

```
默认视图：W01 常用  ×    [查看全部]
```

- 单行 32px 高，左右与筛选卡对齐，浅主色/中性底 + 下边线（只用 theme token），**不换行、不挤压工具栏**；工具栏 88px 限制只算工具栏本身，不含该条；
- 名称超长省略，**仅在真实截断时**用 antd `Tooltip` 展示全名（测量式，未截断不弹；不使用原生 `title`；UI-CONSISTENCY 2026-12-19 生效）；`×` 有中文 `aria-label`「清除默认视图筛选」+ 一致的 tooltip；「查看全部」为文字按钮（次操作，不作 primary）；
- `×` 与「查看全部」等价：清空业务筛选（URL 回到页面默认，保留 `fixed`）、保留列设置/列宽/固定/页大小、回第 1 页、退出默认态、顶部条消失；
- 清除后本次页面会话不再套默认；刷新且 URL 无业务筛选时**会再次套用默认**（显式默认的正确语义，文档与文案不得写成“永久关闭默认”）；
- **带页面内置日期默认的页面**（操作记录 `/audit`、6 张报表）：`×`/「查看全部」把 URL 恢复成该页的页面默认（含 `from`/`to`、`fromDay`/`toDay` 等内置期间），因此清除后 URL **即含这些默认日期**、刷新按 URL（等价于保留页面默认期间，不再套默认视图）；这是预期语义，不按缺陷处理，也不为区分“用户显式日期/页面默认日期”增加额外实现；
- 不改变导出：导出按当前生效条件；默认视图条件同样生效，`viewToken` 由服务端按当前筛选生成；
- 无默认视图/URL 模式/默认失效回落时**不渲染该条**，页面不发生布局位移。

### 5.3 失效与兜底

| 情况 | 行为 | 提示（中文，常显在该区域，不弹 message） |
|---|---|---|
| 默认视图引用的**仓库**停用/不存在 | 去掉该条件、保留其余条件；**不**整体回落 | 「默认视图中的仓库「W02」已停用，已忽略该条件」/「…已不存在…」 |
| 默认视图引用的**货主**停用/不存在 | 同上 | 「默认视图中的货主「某某」已停用，已忽略该条件」/「…已不存在…」 |
| 视图名在本地视图列表里不存在（含视图被清空） | 视为无默认，回全部；**清理悬空 `default` key**（自愈，避免每次重复提示） | 「默认视图已失效，已回到全部」 |
| `default` key JSON 非法/结构不符/schema 不符 | 删除该 key，回全部 | 同上 |
| 视图 `params` 含该页不接受的键 / 参数整体无法识别 | 本次回全部；**保留**用户视图与默认标记（不自动改写） | 「默认视图已失效，已回到全部」 |
| `localStorage` 不可用/清空 | 不崩，按无视图/无默认处理；工具条仍可用但刷新丢失（现有语义） | 不额外提示 |
| 多值同时失效 | 逐项列出，`、` 连接，最多一行；超出省略，**仅在真实截断时**以 antd `Tooltip` 展示全文（测量式；不使用原生 `title`） | 例：「默认视图中的仓库「W02」、货主「某某」已停用，已忽略相应条件」 |

**不自动覆盖原则**：以上任何情况都**不得**改写用户的视图 `params`、不得自动重建默认、不得把“忽略后的条件”偷偷存回默认视图；只有用户再次「设为默认视图」或用同名视图覆盖保存时才更新。停用仓库/货主的“有效集合”以该页当前筛选选项为准（启用集合 + 停用标记）；无法判定时按“无法识别”整体回落，不静默带空条件。

**已知 residual（2026-12-11 登记，T4 评审；T9-01 经 T5 按实现口径收口）**：失效校验使用的仓库/货主目录沿用既定主数据下拉口径（单次 `page:1,pageSize:200,status:all`，不逐码查询、不分页拉全量）。因此“有效集合”只覆盖前 200 条：目录请求成功且有数据时，若默认视图引用的货主/仓库不在该窗口内，实现按“**不存在**”处理——**忽略该条件并常显「已不存在」提示**（与上文表格一致）；目录请求失败或返回空时不判定、保留条件。风险：主数据超过 200 条时可能误忽略仍有效的条件（当前合成数据未触发）。超出 200 条的分页校验/逐码查询留待后续批次（会新增多轮主数据请求，本批不做）。

---

## 6. 存储规格（首版本地）

### 6.1 key 与值

| 项 | 规格 |
|---|---|
| 默认 key | `b6b-list-default-view:${encodeURIComponent(identity)}:${kind}:v${WEB_LIST_VIEW_SCHEMA_VERSION}` |
| 值 | JSON `{ "name": "W01 常用" }`（`name` 1–40 字符；zod 严格校验；非法即删 key + 回全部 + 提示） |
| identity | 登录用户名（`session.username`）；`anonymous` 不读不写 |
| `kind` | 同现有保存视图（`config.name`） |
| 版本 | 复用 `WEB_LIST_VIEW_SCHEMA_VERSION=1`；**P10 不提高 schemaVersion** |

- **不改现有 views key**：`b6b-list-views:${identity}:${kind}:v1` 的名称、结构、上限 20、校验规则全部不变；
- **不把 `isDefault` 塞进每个 view**：避免改/删/复制/改名时多处同步，也避免旧视图结构破坏；
- 不改列偏好 key 与服务端 `013_list_preferences` 规则；默认视图的列只在应用时覆盖显示，**不写服务端列偏好**（与手动选中视图一致）；
- 清 `localStorage` / 清单个 key / 隐私模式：不崩溃、不白屏，回全部；不出现“默认视图：undefined”。

### 6.2 读写契约（供实现与评审对齐）

`useListViews` 扩展（Web 内部 API，不进 `packages/contracts`）：

```
{ views, save, apply, remove, rename,
  defaultName, setDefault(name), clearDefault(),
  readColumns, applyColumns }
```

- `setDefault(name)`：仅当 `name` 存在于 `views` 时写入 `default` key；否则 no-op 并返回失败（调用方 toast）；
- `clearDefault()`：删 `default` key（不存在时 no-op）；
- `rename(oldName, newName)`：更新 views 名称；若 `defaultName===oldName` 同批更新 default key；
- `remove(name)`：删除视图；若 `defaultName===name` 同批 `clearDefault()`；
- 任何写失败（quota/禁用）→ 保持内存态、toast 中文失败提示，不得半写；
- 写失败的具体口径（A18）：视图列表保持原样、`default` 只落**会话内存**（同一 SPA 会话再次进入仍生效，整页刷新后按无默认处理），取消默认同样只清内存；不出现“视图已改名但默认仍指向旧名”的半状态。
- 读取只在进入页面时一次（同步），不 watch `storage` 事件（不做跨标签实时同步）。

### 6.3 隔离

- 账号 A 的默认不影响账号 B；页面 A 的默认不影响页面 B；同账号同页同浏览器刷新保持；
- 不跨设备/浏览器/隐私窗口同步；不做服务端 `defaultViewId`；
- 不做“上次选择的视图”自动记忆（选视图仍需用户点；默认视图是独立显式设置）。
- residual（与 §5.3 同口径）：默认视图引用的仓库/货主目录只取前 200 条，目录请求成功时超出窗口的引用按不存在处理（忽略条件 + 提示），目录失败/空时不判定；写失败时保留会话内默认、刷新丢失（见 §6.2/A18）。

---

## 7. 不变量与不做

**必须守住：**

- **无 API/契约/迁移/权限/写链变化**：`apps/api`、`packages/contracts`、`apps/api/migrations` 零 diff（迁移仍 **114** 个文件、最新 **057**）；无新权限点，admin/operator 同权（视图与默认都只影响本机显示偏好）；
- 路由/侧栏/页面计数不变：**38 path / 14 `hideInMenu` / 侧栏 22 / 报表分析 7**；不新增页面路由（含隐藏）、不新增侧栏项；
- 查询/导出/对账/库存语义不变：默认视图只是“进入时自动选择视图”，不改变任何接口参数含义、不改变 `viewToken`/行 token/UUID 规则；
- URL 结构不变：默认应用不写 URL；URL 仍是业务条件唯一显式载体；
- 不引入新 UI 库/字体/依赖；只用 antd 6.7 + ProComponents + theme token；新文案集中 `view-copy.ts`，不散落页面；
- 列表零库存写入；本批不触及单据/库存/审计写链。

**明确不做：**

- 逐字段默认值（仓库/货主/状态各记一个）；
- 静默记忆上次筛选、上次选中的视图；
- 组织级/全局强制默认、团队共享视图、跨设备同步、服务端 `defaultViewId`；
- 默认视图“另存为副本/复制默认”（复制视图仍可，复制不继承默认）；
- 相对期间/动态日期视图（默认视图沿用保存时的绝对条件；报表页带期间时按保存日期应用，属已知限制，见 §8.3）；
- 视图排序拖拽、分组、共享链接、导出默认视图定义；
- P11/P12、PDA/小程序、主工作区、合并/push。

---

## 8. 验收（P10-A）

### 8.1 功能（A1–A14）

1. **A1 设默认**：保存「W01 常用」→「设为默认视图」→ toast 正确；刷新/重新进入（URL 无筛选）自动应用 W01；顶部条显示「默认视图：W01 常用」。
2. **A2 每页唯一**：把「W02 常用」也设为默认 → 只剩一个默认标记；再进入应用 W02；旧默认自动失效，不弹二次确认。
3. **A3 URL 优先**：带 `warehouse=W02`（或该页任一业务筛选）进入 → 按 URL，不套默认，无顶部条；清空 URL 后（新进入）恢复默认。
4. **A4 非筛选键不触发 URL 模式**：仅带 `page=2`/`sortBy`/`direction` 进入 → 仍套默认视图（页码被忽略，回第 1 页）。
5. **A5 首次查询前应用**：网络面板只有一次列表请求且参数含默认视图条件；首屏不出现全部行/全部计数再跳变；列在首屏即按默认视图列渲染。
6. **A6 顶部条清除**：点 `×` 或「查看全部」→ 筛选清空、回第 1 页、列设置/列宽/页大小保留、顶部条消失、表格为全部；`aria-label`/键盘可达。
7. **A7 退出默认态**：改任一筛选/排序/切状态标签/选中其它视图 → 顶部条消失、URL 写入显式条件；翻页/改列不退出（顶部条保留）。
8. **A8 菜单**：内置项为「全部」；默认项显示 `★` +「默认」；动作项顺序与文案一致；「设为默认视图」/「取消默认视图」按当前选中项互斥出现。
9. **A9 取消默认**：取消后无默认标记、`default` key 删除、下次进入为全部；toast 正确。
10. **A10 重命名**：重命名普通视图 → 名称更新、默认不受影响；重命名默认视图 → 默认指向新名、下次进入仍生效；重名/空名/叫「全部」被拒并有中文提示。
11. **A11 删除默认视图**：删除后默认标记清除、`default` key 清除、当前回全部、toast「默认视图已删除，已回到全部」；不出现悬空默认。
12. **A12 保存同名覆盖**：覆盖默认视图的条件/列/排序 → 默认名不变、下次进入用新条件、不弹确认。
13. **A13 停用仓库/货主**：默认视图引用的仓库/货主被停用 → 进入时去掉该条件、保留其余条件、顶部条区域有具体中文提示；**不改写**默认视图；重新启用后恢复完整条件。
14. **A14 无法识别**：默认视图名不存在 / `default` key 非法 / 参数键不被该页接受 → 回落全部 + 中文提示；不存在名与非法 key 自愈清理，不每次重复提示；用户视图与默认内容不被自动覆盖。

### 8.2 隔离/健壮性（A15–A19）

15. **A15 用户隔离**：账号 A 设默认不影响账号 B；切换账号进入为全部。
16. **A16 页面隔离**：`inbound` 的默认不影响 `outbound`/`audit`/`stock`/6 张报表；同名视图在不同页各自独立。
17. **A17 清存储**：清 `localStorage`（整体或仅两个 key）后刷新不崩、无 “undefined”、回全部、工具条仍可保存新视图。
18. **A18 存储不可写**：模拟 `setItem` 抛错 → 内存态可继续设默认/取消，toast 中文失败提示，不白屏、不半写。
19. **A19 双宽/密度**：10 页 1440/1280 顶部条单行、不换行、不挤压工具栏/结果条、页面无横滚；无默认时不占位、无布局位移。

### 8.3 页面矩阵与已知限制（A20–A22）

20. **A20 入/出库（`DocumentViewMenu`）**：入库、出库两页菜单动作、默认标记、顶部条、tabs 计数与结果条关系正确；从详情返回还原进入前的列表 URL（有筛选按 URL，无筛选重新套默认），不重复叠加条件。
21. **A21 其余 8 页（`ListViewToolbar`）**：操作记录、库存查询、6 张报表均可在筛选卡内设默认；报表壳顶部条位于筛选后、KPI 前；报表导出按默认视图条件、`viewToken` 语义不变。
22. **A22 已知限制（明确接受）**：默认视图保存的是**保存时的绝对条件**（含报表 `fromDay/toDay`），不重算日期；报表页默认视图更适合仓库/货主/商品等稳定条件。若需“最近 12 个月”类动态默认，另立规格，P10 不做。

### 8.4 不变量与组级（A23–A26）

23. **A23 无 API/迁移/权限/写链**：`apps/api`、`packages/contracts`、`apps/api/migrations` 零 diff（114/最新 057）；无新权限点、无写链变化、无新 API 调用。
24. **A24 计数**：保持 **38 path / 14 `hideInMenu` / 侧栏 22 / 报表分析 7**；`routes.ts`、`sidebar-menu` 零 diff。
25. **A25 测试同步**：现有视图相关 spec 按新文案/存储同步（不删断言、不放宽、不加 retries）；新增 `list-default-view.spec.ts` 并同步 `tests/e2e/impact-map.json`（无映射 fail closed）。
26. **A26 组级门禁**：子批只做冒烟 + 定向验证，禁止完整 test/完整 E2E；组末在含 **P6+P7+P8+P9+P10** 累计代码 + closeout docs 的候选 SHA 上跑一次完整组级 L3；closeout docs 入候选、L3 后不得追加提交（含 docs）；失败冻结/分类/隔离、修复落新 SHA 后重做完整 L3；**L3 通过 ≠ FL 关闭 ≠ 可合并**。

---

## 9. 测试与组级执行（P10）

### 9.1 子批只做冒烟 + 定向验证

- 每子批：`npm run check:preflight`（L0）+ `npm run build` + 定向 API/单测（本批预计 Web 单测为主，若该批未改 API 不跑 API 全量）+ `npm run test:e2e:impact -- --base=origin/master` 受影响 spec + 独立验证/评审；
- **禁止**子批跑完整 `npm run test` 或完整 `npm run test:e2e`；子批 L2 不等于组级 L3，不作为合并证据；
- 定向 spec 集（实现批在合同中确认，含但不限于）：`list-default-view`（新增）、`inbound-list-toolbar`、`document-list-filters`、`audit-page`、`web-list-preferences`、`b6b-preferences`、`b6i4-resize-lifecycle`、`list-ux-a-*`、`reports-details`/`reports-stock-summary`/`reports-ledger`/`reports-aging`/`reports-turnover`/`reports-count-variance`（按实际文件名）、`sidebar-ia`（计数回归）；
- `packages/contracts/` 若触发 impact-map `all`，子批改用合同定向 spec 集并记录清单；全量只留组级 L3；`impact-map` 无映射仍 fail closed。

### 9.2 设计理念审计（P10 有 UI 变化，必做）

- 组末、组级 L3 之前，由**非实现者**对 10 页做设计理念审计：视图菜单（默认标记/动作顺序/危险项）、顶部条（位置/层级/密度/长名省略）、默认态 vs URL 态 vs 失效态、1440/1280、空/错/加载/禁用态；
- 参考：`WEB_UX_SPEC` §12/§14.15、`PAGE_REDESIGN_SPEC`「列表默认视图（P10）」、`VISUAL_SPEC`；**无像素稿**，按工作流/层级/密度/操作主次/组件语言判定；
- 结论按 `aligned` / `acceptable deviation` / `principle gap`；`principle gap` 阻断 L3/合并；报告 `.local/p10-visual-audit.md`、证据 `.local/evidence/p10-visual/`（不进 Git）；仓库内验收文档只登记结论与指针。

### 9.3 组级 L3 与候选冻结

- P10 是**合并发布单元**（子批串行），不按子批各自合并 master；
- 全部子批完成、独立验证/评审与设计审计通过后，由 `master@6ade9c3b`（或用户指定基线）建候选分支，`--no-ff` 合并 `codex/p10-list-default-view`，候选必须含 **P6+P7+P8+P9+P10 累计代码 + 全部 closeout docs**；
- 在候选 SHA 上跑**一次**完整 `npm run test` + **一次**完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、先清 4313/5176/4312/5175 与 `maozhi_test_*`）；
- closeout 文档（验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、页面计数/决策回写）必须在候选 SHA 内；**L3 通过后不得追加任何提交（含 docs）**，必须改则落新 SHA 重做完整 L3；
- 失败先冻结 trace/截图/JSON/API 日志到 `.local/evidence/p10-l3/<轮次>/`（不进 Git），分类 产品/测试/环境/共享状态，缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；repeat5 通过不覆盖首次失败；修复落新 SHA 重做**完整**组级 L3；同 SHA 同条件只允许一次常规 L3，每批默认最多 2 次、第 3 次须队长/用户批准；
- 数字/证据只落 `.local/p10-test-ledger.md` 与 `.local/evidence/`（不进 Git）；未合并/未 push，合并与预览需用户明确批准。

---

## 10. 建议实现链与文档回写

### 10.1 建议子批（队长在派发合同中确认，本规格只给拆分依据）

| 子批 | 范围 | 主要落点 | 验证 |
|---|---|---|---|
| P10-1 公共能力 | `use-list-views` 扩展（default/rename/失效解析）、`use-list-state` 入口参数、顶部条组件、双外壳菜单同步、文案表 | `apps/web/src/components/BusinessList/` | 单元测试 + preflight/build |
| P10-2 逐页接入 | 10 页入口/顶部条/报表壳插槽、失效提示接线 | 10 页 features + 报表壳 | 定向 E2E + 1440/1280 关键态 |
| P10-3 测试与审计 | 新增/同步 E2E、impact-map、设计理念审计 | `tests/e2e/`、`.local/` | L1 定向 + 审计报告 |
| P10-4 组级收口 | 候选分支、完整组级 L3、验收记录/台账/回写 | docs + `.local/` | 完整 test + 完整 E2E（主/目录） |

- 本批（P10 requirements）**只改文档**，不写 `apps/`/`packages/`/`tests/`/`apps/api/migrations/`，不应用数据库，不合并/不 push；
- 实现超出本规格时先改本规格与 `DECISION_LOG`，不得在代码里另定一套。

### 10.2 必须回写的文档

- `WEB_UX_SPEC`：§12 保存视图段落补默认视图指针；新增 §14.15；§11 增验收 36–40；
- `PAGE_REDESIGN_SPEC`：新增「列表默认视图（P10）」段，并给原视图下拉段加 P10 取代说明；
- `DECISION_LOG`：P10-1…P10-14（显式默认、URL 优先、首次查询、失效、存储、无 API、组级）；
- `IMPLEMENTATION_PLAN`：P10 段改为 requirements 通过 + 页面/验收/组级；
- `PAGE_INVENTORY`：P10 注（不新增路由，10 页受影响，38/14/22/7 不变）；
- `PRODUCT_MASTER`：当前事实、§6.2 决策行、§7 下一批；
- `AGENTS.md`：P10 组级 L3 与合并候选冻结；
- `TEAM_TEST_GOVERNANCE`：§20 P10 组级发布单元。

---

## 11. 修订记录

- 2026-12-10 P10 requirements 门禁通过（分支 `codex/p10-list-default-view`，基线 `master 6ade9c3b`）：把原“候选需求”升级为可执行规格——明确 10 页覆盖与不覆盖清单、每页一个显式默认、URL 优先与非筛选键、首次查询前应用且不改写 URL、退出默认态矩阵、菜单动作（含新增重命名）、顶部条与清除、停用仓库/货主忽略条件与无法识别回落、本地 key 与读写契约、无 API/迁移/权限/写链、38/14/22/7、P10 组级 L3/设计审计/closeout 冻结。只改文档，未写产品代码/测试/迁移，未合并/未 push。
- 原候选需求（2026-12-10 之前，随 P10/P11 文档归集入 master）：一句需求、推荐范围、交互草案、存储草案、验收草案与“建议先观察两周”的发布节奏；其业务结论继续有效，已被上文细化取代的部分以本文件为准。
- 2026-12-19 UI-CONSISTENCY UIC-3 用户增补 requirements（t11，docs-only）：新增 §13——`KIND_KEYS.inbound/outbound` 增 `documentNo`（保留 `keyword`/`containerNo`）；含 `documentNo`/`containerNo` 的保存/默认视图首查询生效、回填与重置；旧 `keyword` URL/视图兼容且 UI 不再生成；不改 10 页覆盖/key/结构/`WEB_LIST_VIEW_SCHEMA_VERSION`、无 API 写链/权限/路由变化；未改产品/测试/迁移，未跑测试/构建/E2E，未 L3/合并/推送。

## 12. P21 新列自动补入与旧视图兼容（2026-12-17 requirements 已确认；实现/独立验证/评审/视觉完成；L3 未执行；未合并/未推送）

> 依据 `P21_SPEC` §6.4 / `P21_ACCEPTANCE` §8；P21 在入库/出库列表新增 `containerNo` 列与查询条件，涉及“旧保存列设置/旧默认视图升级后自动补列并保留原设置”。**本节只增补列合并兼容规则；不改 P10 的 key/结构/`WEB_LIST_VIEW_SCHEMA_VERSION`/默认视图优先级/菜单动作/存储/失效规则；P21 实现/独立验证/评审/视觉完成；L3 未执行；未最终验收。**

1. **不改存储**：`b6b-list-views:${identity}:${kind}:v1`、`b6b-list-default-view:${identity}:${kind}:v1`、服务端 `list-preferences` 的 key/结构/表/schema 不变；不把 `containerNo` 强塞进旧存储；不自动改写旧视图/旧偏好/默认内容（用户下一次改列/保存才持久化）。
2. **新列显式定义**：入库/出库页面列定义显式加入 `containerNo`（键 `containerNo`；车号后、屏幕默认宽 160、默认显示、不强制冻结）；不依赖 `completeColumns` 的 `defaultHidden` 自动补列。`serverColumns` 发送当前列（仅 `listFields` 内 key），`knownColumns` 随 `listFields` 自动接受新 key。
3. **合并规则（仅 `kind === 'inbound' || kind === 'outbound'` 启用）**：`mergeColumns` 对入/出库 kind 的新归一化在服务端偏好读取、保存视图 `applyColumns`、默认视图 overlay、重置等路径生效；**audit/stock/6 报表等其他 kind 保持现有 `mergeColumns` 行为不变**（不改列序/默认/偏好结构），须按 D-10 做旧偏好（完整 order/部分 order/仅宽度）列序回归；`kind` 边界需单测：
   - 收集页面 `all` 默认顺序（含隐藏/操作列）；
   - saved 中有显式 `order` 的项按 `(saved.order, 默认 index)` 稳定排序，保留用户既有相对顺序；
   - saved 中无显式 `order` 的项（含新列、仅保存宽度的旧记录）作为缺省项按默认顺序插入到其默认前驱之后；前驱若缺省按默认顺序先处理；前驱不存在时按默认首/末处理；
   - 输出序列统一重编号 `order=0..n-1`；不改变可见相对顺序/宽度/固定/显隐；幂等；
   - `hideInSetting` 列继续忽略 saved 但占位/编号不干扰其它列；旧 saved 中已删除 key 不进入序列。
4. **默认值**：新列 default `show:true`、`fixed:undefined`（不强制冻结）、`width:160`、默认顺序车号后；若旧 saved 中已有该 key（升级后再保存/新用户）则按 saved 应用；旧 user 的宽度只读合并不会覆盖新列默认。
5. **视图/URL 兼容**：旧保存视图/默认视图（`columns` 无 `containerNo`）应用后自动补新列并保留原列设置；旧筛选键不含 `containerNo` 仍有效；`KIND_KEYS.inbound/outbound` 增 `containerNo` 以接受含柜号筛选的新保存/默认视图；`viewToken`/schema 结构不变；旧 URL 无 `containerNo` 正常。
6. **验证**：按 `P21_ACCEPTANCE` D-03/D-04/D-10/UP-01…UP-08 与 `P21_ACCEPTANCE` §8 验证入/出库旧偏好（完整 order、部分 order、仅宽度、重排/隐藏/固定车号）、旧保存视图、旧默认视图、旧 URL、重置列设置/宽度、保存新视图、服务端偏好读写与幂等；并回归 audit/stock/6 报表等其他 kind 的旧偏好列序/显示不变。单测覆盖 `mergeColumns` 的 `kind` 边界与旧偏好。旧 P10 验收（A1–A26）作为回归，不因 P21 改写其历史结论。
7. **边界**：不改 `LIST_DEFAULT_VIEW` 的默认视图定义/10 页覆盖/URL 优先/首次查询前应用/失效规则；不新增筛选控件拖动手柄/筛选宽度偏好保存；不把列自动补入做成自动持久化；不要求用户重置；不新增 UI 库/字体。**P21 实现/独立验证/评审/视觉完成；L3 未执行；未最终验收；用户 2026-12-17 已确认 D1–D7 与 P20+P21 组合 L3（P21-19/P21-20）；实现/独立验证/评审/视觉完成；L3 未执行；未合并/未推送。**

## 13. UI-CONSISTENCY UIC-3 单号/柜号拆分搜索与视图兼容（2026-12-19，同批用户增补；requirements 已回写；待实现）

> 依据 `DECISION_LOG` UIC-3、[UI_CONSISTENCY_PROPOSAL.md](UI_CONSISTENCY_PROPOSAL.md) §7、`WEB_UX_SPEC` §14.20（同一 UI-CONSISTENCY 批次，不单独开批）。入/出库顶部取消合并搜索框，新增 `documentNo`、复用 `containerNo`；本节只登记默认/保存视图与 URL 的兼容口径，不改 P10/P21 的 key/结构/`WEB_LIST_VIEW_SCHEMA_VERSION`/默认视图优先级/菜单动作/失效/存储规则。

1. **接受键**：`view-entry.ts` 的 `KIND_KEYS.inbound/outbound` 增 `documentNo`；`containerNo`（P21 已加）与 `keyword`（旧合并条件）保留。含 `documentNo`/`containerNo` 的新视图/默认视图可被接受；旧视图（不含 `documentNo`）仍有效；含 `keyword` 的旧视图/旧默认视图仍有效（按旧合并口径查询，显示旧条件 chip，不自动改写）。
2. **默认视图应用**：含 `documentNo`/`containerNo` 的默认视图在进入页面且 URL 无显式业务筛选时仍按 P10 口径首次查询前生效（一次请求、不先查全部、不改写 URL）；顶部单号/柜号输入与 chips 回填一致；URL 显式带 `documentNo`/`containerNo` 时按 URL 并退出默认态（既有优先级不变）。
3. **保存视图**：当前生效条件含 `documentNo`/`containerNo` 时保存视图按现有 `viewParams` 捕获（除 `page`/`traceId` 外全部参数）；应用该视图时两个字段与新 UI 输入/chips 一致；旧保存视图无这两个键仍正常应用，不要求用户重置、不自动改写旧视图。
4. **旧 `keyword`**：旧 URL/旧保存视图/旧默认视图中的 `keyword` 仍被接受和查询；UI 不提供合并输入框、新查询不生成 `keyword`（由新查询替换）；在旧 `keyword` 条件生效时保存视图按当前生效条件捕获（可含 `keyword`，仍被 `KIND_KEYS` 接受）；不删除历史视图/不改存储结构。
5. **重置/清除/退出默认态**：`×`/「查看全部」/重置沿用既有语义：清除含 `documentNo`、`containerNo`、旧 `keyword` 在内的业务筛选、保留列设置/列宽/页大小、回第 1 页、退出默认态；`documentNo`/`containerNo` 不是非筛选键。
6. **边界与验证**：不改 10 页覆盖、默认视图 key/值、`b6b-list-views`/`b6b-list-default-view` schema、服务端 `list-preferences`；无 API 写链/权限/路由变化（`documentNo` 仅列表查询参数）。E2E 回归/新增：`list-default-view.spec.ts` 与 `inbound-list-toolbar.spec.ts`（保存/默认视图含 `documentNo`/`containerNo`、首请求携带、输入与 chips 回填、旧 `keyword` 视图仍有效、重置/查看全部清除）；证据随 UIC-3 验收（`.local/evidence/ui-consistency-split-search/`，不进 Git）。

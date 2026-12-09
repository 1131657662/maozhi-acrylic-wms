# 入库记录 / 出库列表 · 团队记录卡（INBOUND-OUTBOUND v3）

> **版本：2026-12-09（P8 requirements 门禁通过）。状态：设计方向已确认，实现未开始，未改产品代码。**
> 范围：`/inbound`、`/outbound` 及列表内表格/筛选/批量/预览、详情对象页、新建/编辑表单、表单下拉/选项/创建抽屉/确认弹窗。
> 依据：[`INBOUND_OUTBOUND_LIST_REDESIGN.md`](INBOUND_OUTBOUND_LIST_REDESIGN.md) + 本卡。图片只存 `.local/evidence/inbound-outbound-redesign/`，不进 Git。

---

## 1. 给开发的记录提示词（可直接复制）

```text
【入库记录/出库列表 INBOUND-OUTBOUND v3 · 只记录，不写代码】

项目：茂智云仓 · 腈纶仓储管理系统（Web）。
范围：/inbound 入库记录、/outbound 出库列表，以及列表内表格/筛选/批量/预览、
入库详情、出库详情、新建入库、新建/编辑出库、表单下拉/创建抽屉/确认弹窗。
现在只记录，不实现；到对应页面任务时按本卡做。

一、先读
- docs/INBOUND_OUTBOUND_TEAM_ALIGNMENT.md（本卡）
- docs/INBOUND_OUTBOUND_LIST_REDESIGN.md
- docs/PAGE_REDESIGN_SPEC.md、docs/WEB_UX_SPEC.md、docs/VISUAL_SPEC.md
- docs/UX_STANDARDS.md、docs/DOMAIN_RULES.md、docs/DECISION_LOG.md

二、必须记住的已确认决策

A. 列表/表格
1. 保留全部细列，不合并状态/时间/仓库/数量字段。
2. 保留左右冻结、字段显隐、拖宽、重排、排序、服务端持久化；
   不新增/合并列 key，不提高 schemaVersion；导出仍含完整字段。
3. 默认列序：复选框 → 序号 → 单号；三者连续左固定。
   已有用户显式隐藏/移动序号时继续尊重；重置恢复新默认。
4. 入库右固定：原始状态、入账状态、操作；
   出库右固定：状态、操作。中间列表格内部横滚，页面不横滚。
5. 日期统一 YYYY-MM-DD HH:mm（详情可到秒），筛选范围完整年份；
   禁止再用 MM-DD 作为唯一时间证据；跨年查询必须可区分。
6. 日期快捷今天/昨天/本周/本月；点击即应用并查询；自定义范围走查询/Enter。
7. 状态 tab 带计数；全量合计来自 API summary；本页合计只算当前页。
8. 批量栏替换结果条，不新增常驻行；选中浅主色；表格零位移。
9. 双击 = 只读快速预览；Enter/单号 = 完整详情；Space 也可预览；
   预览 footer 必须带 listReturn；不写库存。
10. 预览/列表不确认、不发货；确认入账/发货仍在详情，唯一库存写入点。

B. 详情
11. 入库详情：摘要带 + 明细 + 右栏事实/审计；唯一吸底“核对并确认入库”；
    去掉空“单据操作”卡与重复确认。
12. 出库详情：计划/已发/待发 + 右栏本次发货；唯一吸底“开始本次发货”；
    录入时“确认本次发货”；短关/数量更正/撤销进更多，二次确认；
    完成发货只在待发=0出现。
13. 发货确认弹窗改 840px 逐行表格；差异/溢发原因对齐；
    保留提交锁、同键重试、409 刷新。
14. 1280 详情单栏；页面不横滚；吸底主操作常驻。

C. 表单/下拉
15. 入库登记、新建/编辑出库：1440 三列、1280 两列；
    单据/往来仓库/运输/明细分组；行号；吸底合计+唯一主操作；
    草稿/提交锁/未保存保护/行内错误。
16. 下拉统一：搜索、分页、空/加载/错误、选中/停用、底部新建；
    货主不显示编码，同名靠联系人/地址区分；商品不显示 UUID。
17. 商品候选按当前 owner 过滤；未选货主时禁用；
    切换货主/商品有已填行时先确认，确认后清商品/批次/等级/件重。
18. 计量模式切换有数量时确认；确认后清另一侧；取消不丢输入。
19. 批次空态可“新建批次”，预填 owner+product；保存后自动选中。
20. 从行内新建商品预填并锁当前货主；商品抽屉内新建分类走同抽屉 step，
    不叠第二层抽屉；联系档案单抽屉 list↔edit，保存后自动选中。
21. 回填超3个月二次确认；草稿恢复弹窗；删除行 Popconfirm；
    复制行带商品/批次/模式/数量；最多50行。
22. 所有新建基础资料：640px 抽屉；保存后自动选中、回焦、toast；
    取消/脏关闭确认；失败保留输入。

D. API/逻辑
23. 列表加 summary/statusCounts；summary 是当前查询全量；
    statusCounts 排除 quickStatus/status 的 facet；聚合失败行照常。
24. 批量撤销加一次 batch-preview；不逐单选 GET；写入仍逐单事务/幂等。
25. 不新增表/迁移/路由/UI 库；不改库存写链、确认口径、权限。
26. 先更新 PAGE_REDESIGN_SPEC / WEB_UX_SPEC / DECISION_LOG，再写代码。

三、图片必须记录（只记录路径，不复制进 Git）
- 列设置：.local/evidence/inbound-outbound-redesign/columns-1440.png
- 入库列表：.local/evidence/inbound-outbound-redesign/inbound-1440.png
- 出库列表：.local/evidence/inbound-outbound-redesign/outbound-1440.png
- 入库表单：.local/evidence/inbound-outbound-redesign/inbound-form-1440.png
- 出库表单：.local/evidence/inbound-outbound-redesign/outbound-form-1440.png
- 入库详情：.local/evidence/inbound-outbound-redesign/inbound-detail-1440.png
- 出库详情：.local/evidence/inbound-outbound-redesign/outbound-detail-1440.png
- 预览抽屉：.local/evidence/inbound-outbound-redesign/inbound-preview-1440.png
- 发货确认：.local/evidence/inbound-outbound-redesign/outbound-confirm-1440.png
- 货主下拉：.local/evidence/inbound-outbound-redesign/form-dropdown-1440.png
- 新建资料抽屉：.local/evidence/inbound-outbound-redesign/form-create-drawer-1440.png
- 件重弹窗：.local/evidence/inbound-outbound-redesign/piece-weight-modal-1440.png
实现后另截 1440/1280 实现版替换，设计稿不作为验收证据。

四、施工方式
- 页面顺序：先列表（列/冻结/筛选/结果条/预览），再表单/下拉/抽屉，再详情/发货；
  每页独立 1440/1280 截图与验收。
- 不把确认入账/确认发货搬进列表/预览；不做批量确认。
- 发现规格冲突先停下报告，不扩大批次。

五、现在只输出“已记录”，不改代码
格式：
已记录 INBOUND-OUTBOUND v3
- 列表：细列/冻结/列设置/序号/日期/筛选/批量/预览
- 详情：唯一主操作/危险动作/确认弹窗
- 表单：完整版式/下拉/创建抽屉/件重/草稿
- API：summary/statusCounts/batch-preview，无迁移
- 图片：12 张路径已记录
- 顺序：列表 → 表单 → 详情
- 未改代码
```

---

## 2. 图片 manifest（设计评审稿）

| 图片 | 尺寸 | 字节 | SHA-256 |
|---|---:|---:|---|
| `columns-1440.png` | 1440×1001 | 132,234 | `B721EB5B11FA7262D132493467B064BF4FA552467F7C0125CDED47A759D93F6C` |
| `inbound-1440.png` | 1440×1001 | 124,179 | `3B05F4F4CBEB430A1F2F01D776C22C370450CE293FE29795AA3DA05C3389F257` |
| `outbound-1440.png` | 1440×1001 | 133,498 | `A5648B62F181672ED219FB85797377E09B468C95B484EA8A6083EBE87B8E1071` |
| `inbound-form-1440.png` | 1440×1001 | 98,488 | `94909BB2CFB9CAEE2BC59CC00B208DFE08E997E9E3DBDF9796EF3C44A8515EE8` |
| `outbound-form-1440.png` | 1440×1001 | 97,932 | `5225373885EAB90A36E881983688471A5BEDA8E6A2D62E625273FD578A8792EF` |
| `inbound-detail-1440.png` | 1440×1001 | 112,561 | `D1F5A2BE17E45C5DA52B967F2FA6D751832BCF09BD84B1EC4A65205F673B35AC` |
| `outbound-detail-1440.png` | 1440×1008 | 132,104 | `19A3370B9B9B352335FB78C7360883D3BDEF26BD48CC6874B95B2390BAB5ED97` |
| `inbound-preview-1440.png` | 1440×1001 | 125,028 | `518D9B0705DE7EED4F68E8FF9D3D7CAB41A8F6D29ACD461B6B293904E76139E9` |
| `outbound-confirm-1440.png` | 1440×960 | 148,356 | `59C29310AB22BE44EA8AB15D9C5055764532A701415A7C3D78E54B2A91ECC30D` |
| `form-dropdown-1440.png` | 1440×960 | 115,002 | `E6E3939894BE45EF3BFAC8BCF60E3EDC0217D81B59ADAEACA6C073C142FF9C11` |
| `form-create-drawer-1440.png` | 1440×960 | 105,107 | `74C9552D2D6303B57B6623628000196CFEB34F1DA71801608728C07B90D26251` |
| `piece-weight-modal-1440.png` | 1440×960 | 132,595 | `33A59F05A64AC3DC72A405FC32043974F8E94DB595DDC7BF805A347D5A36D66F` |

> 列表图只截首屏 8 条演示数据，不是只支持 8 条；实际 50 条/页，中间列用表格内部横滚，左右冻结。

---

## 3. 开工前规格写回清单（2026-12-09 已完成）

- `PAGE_REDESIGN_SPEC.md`
  - 新增「入出库列表/表单/详情 P8 最终态（2026-12-09 生效）」：列序 勾选 → 序号 → 单号（三者左固定、序号 48px）、细列/冻结/列设置/日期/筛选/批量/预览、详情唯一吸底主操作与危险动作分层、表单 1440/1280 与下拉/抽屉规则；旧「入出库列表序号」与 Layout B/U04 的冲突口径加取代说明（历史保留）。
- `WEB_UX_SPEC.md`
  - 新增 §14.13「入库/出库页面 v3（P8）」：双击预览 / Enter 详情 / Space 预览、预览 footer `listReturn`、日期完整年份、状态计数、summary、批量栏替换、滚动恢复；§4/§5/§6.1/§9.1 的冲突句加 P8 取代说明；§11 增验收 31–35。
- `DECISION_LOG.md`
  - 新增「P8 入出库组实施口径（生效）」P8L-*/P8F-*/P8D-*/P8A-*/P8G-*；P8 原登记表的 4 卡拆分标历史并由 3 卡取代（不删历史）。
- 验收表：`archive/acceptance/INBOUND_LIST_B_ACCEPTANCE.md`、`archive/acceptance/OUTBOUND_LIST_B_ACCEPTANCE.md` 需新增/更新用例；不得改旧断言来掩盖行为变化。
- 批次/组级：`IMPLEMENTATION_PLAN`「P8 入库/出库页面 v3」、`PRODUCT_MASTER`、`PAGE_INVENTORY`、`AGENTS.md`「P8 组级 L3 与合并候选冻结」、`TEAM_TEST_GOVERNANCE` §17。

---

## 4. 实施顺序

1. **P8-L 列表与预览**：列序/冻结/日期/筛选/状态计数/全量 summary/结果条/批量/预览/滚动恢复；API `summary`/`statusCounts`/`batch-preview`。
2. **P8-F 表单与基础资料**：1440 三列/1280 两列、分组/行号/吸底/草稿/提交锁/行内校验；下拉/owner 过滤/切换确认/批次新建/件重弹窗/新建抽屉/联系档案/50 行。
3. **P8-D 详情与确认**：入库唯一吸底确认；出库唯一吸底开始/确认本次发货；短关/更正/撤销进更多；840px 逐行确认；1280 单栏。
4. 收口：两页分别 1440/1280 截图、列偏好回归、跨年日期、导出、权限、计数 36/14/20/5；closeout docs 入候选后做一次完整组级 L3。

---

## 5. 边界

- 不新增路由/权限点/业务对象/写操作；不引入新 UI 库/字体。
- 不把确认入账/确认发货搬进列表或预览；不做批量确认/批量发货。
- 不改库存写链、确认口径、审计、主数据字段；不动其他页面。
- 保持 **36 path / 14 hideInMenu / 20 侧栏 / 5 报表**；无迁移（057 不动）；API 只新增 `summary`/`statusCounts`/只读 `batch-preview`。
- 子批只冒烟 + 定向验证；组末在含 P6+P7+P8 累计代码的候选 SHA 上跑一次完整组级 L3；closeout 文档入候选、L3 后冻结；失败精准重跑 / 新 SHA 完整 L3；不私合/不私 push。
- 图片不进 Git；设计稿不作验收证据。
- 旧截图中的“供应商”旧词是证据漂移；当前界面零供应商，按当前代码重截。

---

## 6. P8 施工卡与组级规则（2026-12-09 requirements 通过）

### 6.1 三张施工卡（同分支 `codex/p8-inbound-outbound` 串行）

| 卡 | 范围 | 完成判据（摘要） |
|---|---|---|
| **P8-L 列表与预览** | `/inbound`、`/outbound` 列表与快速预览；API `summary`/`statusCounts`/`batch-preview` | 细列不合并；默认列序 勾选→序号→单号（三者左固定）；日期完整年份；日期快捷；状态 tabs+count；全量 summary；批量栏替换结果条、零位移；双击/Space 预览、Enter 详情、滚动恢复；未识别入口；列表零库存写入 |
| **P8-F 表单与基础资料** | 入库登记、新建/编辑出库；下拉/新建抽屉/件重弹窗/联系档案 | 1440 三列/1280 两列；分组/行号/吸底合计+唯一主操作；草稿/提交锁/未保存/行内校验；商品按 owner 过滤；切换确认；批次新建；件重 100g；640px 抽屉保存后自动选中；50 行 |
| **P8-D 详情与确认** | 入库详情、出库详情、发货确认（两页分别截图/验收） | 入库唯一吸底“核对并确认入库”；出库唯一吸底“开始本次发货”→“确认本次发货”；短关/更正/撤销进更多；840px 逐行确认/差异/溢发/409/同键重试；1280 单栏；确认是唯一库存写入点 |

> 原 4 卡（P8-1 列表 / P8-2 表单 / P8-3 入库详情 / P8-4 出库详情）保留为页面级范围与验收细分；P8-D 把 P8-3+P8-4 合成一张施工卡，但入库详情、出库详情仍分别 1440/1280 截图与验收。

### 6.2 组级 L3 与候选冻结（P8G-1…P8G-10）

1. **P8 是合并发布单元**：P8-L/F/D 累计代码不按卡各自合并 master。
2. **子批只做冒烟 + 定向验证**：`check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审；禁止子批跑完整 `npm run test` / 完整 `npm run test:e2e`。
3. **契约路径触发 all 的处理**：`packages/contracts/` 在 impact-map 为 `all`，子批若因此展开全量，改用任务合同的定向 spec 集并在验证记录写明命令与清单；全量只留组级 L3。
4. **组末一次完整组级 L3**：三卡完成后由 `master@d01b3505` 建候选分支并 `--no-ff` 合并，候选含 **P6+P7+P8 累计代码**；在候选 SHA 上跑完整 test + 完整 E2E（主/目录分别执行/记录/判定；`retries=0`、`workers=1`、独立临时库）。
5. **closeout 文档入候选、L3 后冻结**：验收/台账/计划/产品状态/计数/决策回写必须随候选 SHA 提交；L3 通过后不得追加任何提交（含 docs）；必须改则新 SHA 重做完整 L3。
6. **失败先冻结再定位**：证据入 `.local/evidence/<轮次>/`；分类 产品/测试/环境/共享状态；归不进写「不可归因」，不可合并；缩到单 spec→单用例→`--repeat-each=5` 并记录通过数。
7. **repeat5 不覆盖首次失败**；修复必须落新 SHA 并重做完整组级 L3；同 SHA 同条件只允许一次常规组级 L3。
8. **主/目录分别记录**：任一失败即未通过，不相互抵销；测试代码改动与产品改动同等评审/登记，禁止 retries/sleep/fixme/放宽断言掩盖。
9. **三个结论分离**：L3 是否通过（SHA/命令/数字）、FL 是否关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）。
10. **合并仍需用户明确批准**：不私自 merge/push 任一 P8 子批；「组级 L3 绿」不是合并授权。

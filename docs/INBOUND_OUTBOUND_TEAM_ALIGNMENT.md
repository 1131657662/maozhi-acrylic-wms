# 入库记录 / 出库列表 · 团队记录卡（INBOUND-OUTBOUND v3）

> **版本：2026-12-05。状态：设计方向已确认，实现未开始，未改产品代码。**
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

## 3. 开工前规格写回清单

- `PAGE_REDESIGN_SPEC.md`
  - 入/出库列序：勾选 → 序号 → 单号（原为勾选、单号、序号）；三者左固定。
  - 保留细列 + 左右冻结 + 列设置/持久化，不合并字段。
  - 详情唯一吸底主操作、危险动作分层。
  - 表单 1440/1280 版式与下拉/抽屉规则。
- `WEB_UX_SPEC.md`
  - 双击预览 / Enter 详情 / Space 预览；预览 footer 带 `listReturn`。
  - 日期完整年份、状态计数、summary、批量栏替换。
  - 表单 owner 作用域、破坏性变更确认。
- `DECISION_LOG.md`
  - 新增本批决策行；旧“双击详情”行按取代关系更新，不删除历史。
- 验收表：`archive/acceptance/INBOUND_LIST_B_ACCEPTANCE.md`、`archive/acceptance/OUTBOUND_LIST_B_ACCEPTANCE.md` 需新增/更新用例；不得改旧断言来掩盖行为变化。

---

## 4. 实施顺序

1. 列表：列序/冻结/日期/筛选/结果条/批量/预览。
2. 表单：版式/行/下拉/创建抽屉/件重/草稿。
3. 详情：唯一主操作/危险动作/发货确认。
4. 收口：1440/1280 截图、列偏好回归、跨年日期、导出、权限。

---

## 5. 边界

- 不新增路由/权限点/业务对象/写操作；不引入新 UI 库/字体。
- 不把确认入账/确认发货搬进列表或预览；不做批量确认/批量发货。
- 不改库存写链、确认口径、审计、主数据字段；不动其他页面。
- 图片不进 Git；设计稿不作验收证据。
- 旧截图中的“供应商”旧词是证据漂移；当前界面零供应商，按当前代码重截。

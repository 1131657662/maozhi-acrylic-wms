# P5-3 设计：货主能力档案与独立条码目录

> 状态：**2026-12-07 t1 设计完成（requirements 门禁通过）；实现待 T2/T3**。
> 基线：master `1f81cd9d`；054 已应用预览；下一迁移 **055/056**。
> 依据：[P5_3_SPEC.md](P5_3_SPEC.md)、`DECISION_LOG` P53-1…17、[MULTI_OWNER_SPEC.md](MULTI_OWNER_SPEC.md) §5/§7/§12、[MULTI_OWNER_CAPABILITY_AUDIT.md](MULTI_OWNER_CAPABILITY_AUDIT.md)、[P5_HANDOVER_REGISTER.md](P5_HANDOVER_REGISTER.md) §6。
> 本文只定设计，不写产品代码/测试/迁移；落地时字段名/错误码微调须回写本文与规格。

## 1. 本批理解

### 1.1 一句话

把“货主的作业规矩”和“货主的条码目录”都做成**可按货主版本化、可审计、旧单不回溯**的配置；同一货主同商品双计量继续走现有聚合层/桶层，只补默认值/选层缺口；旧全局目录冻结只读，用“复制为货主候选”迁移，不猜、不删、不改码。

### 1.2 只读核对

| 项 | 结论 |
|---|---|
| 起点 | `master@1f81cd9d`；分支 `codex/p5-3-owner-capability-catalog`；worktree `.local/p5-3-work` |
| 迁移 | 最高 054（已应用预览）；055/056 可用；P12-1 从 055 顺延 057+ |
| 货主 | `master_owners` 已有 `preferred_measure_mode/preferred_pick_mode`、`custom_fields`；无版本表；主数据写 admin |
| 字段 | `custom_field_defs`（036）全局 7 类对象；值列（037）；索引/导出列（038） |
| 目录 | `catalog_versions`/`catalog_entries`/`catalog_head(id=1)`；`source_bytes` 原文件；`scan_facts`/`scan_fact_context` 引用版本+条码；上传 TXT 固定 3 列 |
| 双计量 | `measure_mode` 行级；入库按模式写聚合/桶；出库按模式扣减；`StockBalance` 合并读模型 |
| 页面 | `routes.ts` **32 path / 12 hideInMenu**；侧栏 **18**；报表 **5** |
| 审计 | `MULTI_OWNER_CAPABILITY_AUDIT` 的字段范围、目录 owner 边界、双计量候选为 P5-3 范围；设备/通用解析不做 |

### 1.3 关键落差

1. 偏好列未接建单默认/服务端校验；无版本、无商品覆盖、无 allowed。
2. 自定义字段必填/可搜索/导出全局生效。
3. 目录全局单头，无 owner；同码不能并存。
4. 目录条目无商品归属；上传行不绑商品。
5. 旧全局目录无 owner，不能猜默认货主。
6. 出库计划行默认包吨，看不到两层可用量。
7. 能力/目录无旧单版本绑定、审计/错误码/幂等。

## 2. 现状代码路径（只读）

| 面 | 文件/表 | 行为 |
|---|---|---|
| 货主档案 | `apps/api/src/features/master-data/{service,fields,router}.ts` | 写 admin；`preferred_*` 只回显；`custom_fields` 值存 `master_owners` |
| 自定义字段 | `apps/api/src/features/custom-fields/{service,values,filter,export-columns}.ts` | 定义全局；`required/searchable/exportable` 全局；值校验按对象类型 |
| 商品 | `master-data/read.ts`、`search-query.ts`、`import/*` | 按 owner 过滤；关键字走 `search_text`；导入有必填自定义字段校验 |
| 目录 | `apps/api/src/features/catalog/{repository,upload,publish,query,read,router}.ts` | head id=1；版本/条目全局；上传解析固定 3 列；发布全局 CAS；查码按全局 head |
| 查码写路径 | `scan-workbench/catalog.ts`、`record.ts` | 按商品映射校验；未映射则人工归行；目录不写库存 |
| 双计量 | `document-lines/measure.ts`、`inventory/posting.ts`、`bucket-posting.ts`、`outbound/bucket-actuals.ts` | 行模式分流；聚合/桶互不折算 |
| 读模型 | `stock/balance.ts`、`web-lists/stock.ts` | `layer=all/aggregate/bucket` 合计与分层 |
| 页面 | `apps/web/config/routes.ts`、`features/master-data/*`、`features/catalog/*` | 32/12/18/5；`/catalog` 无货主选择器；货主页签无作业设置 |

## 3. 货主能力档案设计

### 3.1 055 DDL（`055_p53_owner_capability.up.sql`）

```sql
SET SESSION lock_wait_timeout=5;

CREATE TABLE owner_capability_versions (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  owner_code VARCHAR(80) NOT NULL,
  version_no INT UNSIGNED NOT NULL,
  config_json JSON NOT NULL,
  config_sha256 CHAR(64) NOT NULL,
  note VARCHAR(500) NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  superseded_at DATETIME(3) NULL,
  PRIMARY KEY(id),
  UNIQUE KEY owner_capability_version_uq(owner_code,version_no),
  KEY owner_capability_history(owner_code,version_no DESC),
  CONSTRAINT owner_capability_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT owner_capability_user_fk FOREIGN KEY(created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT owner_capability_config_ck CHECK(JSON_VALID(config_json))
) ENGINE=InnoDB;

CREATE TABLE owner_capability_heads (
  owner_code VARCHAR(80) NOT NULL,
  active_version_id CHAR(36) NOT NULL,
  revision INT UNSIGNED NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(owner_code),
  CONSTRAINT owner_capability_head_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT owner_capability_head_version_fk FOREIGN KEY(active_version_id) REFERENCES owner_capability_versions(id) ON DELETE RESTRICT,
  CONSTRAINT owner_capability_head_revision_ck CHECK(revision>=1)
) ENGINE=InnoDB;

ALTER TABLE inbound_receipts
  ADD COLUMN capability_version_id CHAR(36) NULL AFTER owner_name_snapshot,
  ADD CONSTRAINT inbound_capability_version_fk FOREIGN KEY(capability_version_id)
    REFERENCES owner_capability_versions(id) ON DELETE RESTRICT;

ALTER TABLE outbound_orders
  ADD COLUMN capability_version_id CHAR(36) NULL AFTER owner_name_snapshot,
  ADD CONSTRAINT outbound_capability_version_fk FOREIGN KEY(capability_version_id)
    REFERENCES owner_capability_versions(id) ON DELETE RESTRICT;
```

- 不新增库存/流水/报表表；不改既有列类型；历史单两列 NULL。
- `version_no` 按货主从 1 递增；`superseded_at` 只标记历史，不删行。
- 配置正文只存 JSON（严格 schema 见 §3.2），不拆通用表单表；这是“最小结构化设置”。

### 3.2 配置 JSON（严格 schema）

```jsonc
{
  "schemaVersion": 1,
  "product": {
    "fields": [
      { "fieldKey": "externalCode", "visible": true, "required": true,
        "searchable": true, "exportable": true, "sortOrder": 20 },
      { "fieldKey": "cf:fineness", "visible": true, "required": false,
        "searchable": true, "exportable": true, "sortOrder": 110 }
    ],
    "search": { "resultFields": ["name", "model", "externalCode", "cf:fineness"] }
  },
  "measure": {
    "defaultMode": "package_tonne",
    "allowedModes": ["package_tonne", "piece_weight"],
    "productOverrides": [
      { "productId": "0f3c2f2a-...", "defaultMode": "piece_weight",
        "allowedModes": ["piece_weight"] }
    ]
  },
  "siteWork": { "defaultPickMode": "manual" },
  "catalog": {
    "enabled": true,
    "format": "whitespace_txt_v1",
    "columns": { "spec": 1, "barcode": 2, "weight": 3, "productCode": null },
    "weightUnit": "kg",
    "barcodeMode": "full_exact"
  }
}
```

- 字段只存**显式配置项**；未列出的字段用系统默认（内置顺序；自定义按全局 `sort_order`）。`fieldKey` 合法值 = 内置白名单 + `cf:<启用 product 字段键>`；重复 → 422。
- `name/model` 允许出现在 fields（用于排序/导出），但 `visible/required` 必须为 true；`code/id/ownerCode` 禁止出现。
- `search.resultFields`：1–6 项，必须可见；`name` 固定第一（未写时服务端补）；不得重复。
- `measure.allowedModes` 1–2 项、去重；`defaultMode` 为空或 ∈ allowed；`productOverrides` ≤500 项，`productId` 必须属于该货主，覆盖 allowed ⊆ 货主 allowed，覆盖 default ∈ 覆盖 allowed。
- `catalog.columns`：1–8 且互不重复（`productCode` 为空表示不映射）；`weightUnit` ∈ kg/g/t；`barcodeMode` 固定 `full_exact`；`format` 固定 `whitespace_txt_v1`。
- 配置总大小上限 64 KiB（常量，超限 422），防止把目录/大表塞进配置。

**只收紧规则**（服务端激活时校验，违规 422 `CAPABILITY_CONFIG_INVALID` + issues）：

1. 全局必填字段不能 `required=false`；全局不可搜索/不可导出字段不能设为 true；`required=true` 必须 `visible=true`。
2. 停用/不存在的自定义字段不能引用；停用商品不能新增覆盖（已有覆盖保留但运行忽略）。
3. `name/model` 不可隐藏/取消必填；隐藏字段不得是全局必填。
4. 引用字段的类型/单位以全局定义为准，配置不改字段类型/单位。

### 3.3 保存并生效（事务）

```
POST /master/owners/:code/capability/versions
Body: { config, note?, baseRevision, idempotencyKey(header) }
```

1. 事务开始，`SELECT ... FROM master_owners WHERE code=? FOR UPDATE`（串行化同一货主）与 head `FOR UPDATE`。
2. 校验货主存在/启用；解析 schema + §3.2 规则 + 当前主数据（商品/字段存在性）→ 失败 422，零写入。
3. 规范化 JSON（键排序）计算 `config_sha256`；与当前生效版本哈希相同 → 422 `CAPABILITY_UNCHANGED`。
4. 校验 `baseRevision` = 当前 head.revision（无 head 时 0）→ 否则 409 `CAPABILITY_BASE_CHANGED`。
5. `version_no = COALESCE(MAX(version_no),0)+1`；插入新版本；旧 active 版本 `superseded_at=UTC_TIMESTAMP(3)`；head upsert（revision+1）。
6. 写审计 `owner.capability.save`：`before {versionId,versionNo,sha256}` / `after {versionId,versionNo,sha256,changedSections}`；`note` 截断/转义后入库。
7. 幂等：`Idempotency-Key` + 输入哈希，重放返回同一结果，不重复建版本。

**为什么不做候选/审批**：本批无审批流；预览放在 Web 提交前，保存即生效但版本不可变、可复制旧版为新版。减少候选状态与“谁批”的口径。

### 3.4 有效配置解析

```
effective(owner, productId?) =
  profile = active(owner) ?: legacyDefaults(owner)
  fields = merge(globalDefs, profile.product.fields)   // 只收紧
  measure.allowed = profile.measure.allowed
  measure.allowed = allowed ∩ productOverride.allowed (有覆盖时)
  measure.default = productOverride.default ?? profile.measure.default ?? null
  siteWork.default = profile.siteWork.defaultPickMode
  catalog = profile.catalog ?: defaultCatalogConfig
```

- `legacyDefaults`：字段无覆盖；`measure.default` = `master_owners.preferred_measure_mode`（空则 `package_tonne`）；allowed 两项；`siteWork` = `preferred_pick_mode`（空则 `manual`）；catalog 默认（enabled=true、列 1/2/3、kg、full_exact）。
- 货主停用：历史读取仍可按版本解析；新建单据本来就要求货主可用（既有规则），能力保存/目录上传/发布 422 `OWNER_INACTIVE`。
- 商品覆盖引用的商品已软删/停用：运行时忽略覆盖，不报错；配置保存时对停用商品允许保留，但新引用拒绝。

### 3.5 旧单绑定

- 入库/出库建单：在同一事务中读取货主当前 head，写 `capability_version_id`；无 head 写 NULL。应用层必须校验所绑版本 `owner_code` 与单据货主一致（FK 只保证版本存在，不保证同货主）。
- 行编辑/计划变更新增行：使用**单头绑定的版本**；绑定为空用 §3.4 legacy defaults（不取当前新版本）。
- 已确认单据：不重算、不改绑定；更正/撤销按原行模式/层执行。
- 货主变更（若草稿允许）：解绑重绑新货主当前版；已确认拒绝。实现时以现有货主变更规则为准，不新增换货主能力。

### 3.6 字段/搜索/导出消费点

| 消费点 | 规则 |
|---|---|
| 商品新建/编辑（`/master/products` POST/PATCH） | 校验有效必填；隐藏字段不必填；核心字段始终必填 |
| 商品导入确认（P2-6） | 按目标货主有效必填校验；错误行返回原行号/字段标签 |
| 商品选择器（入库/出库/批次/商品） | 结果列按 `search.resultFields` 顺序；只显示可见字段；筛选只提供可搜索字段 |
| 商品列表（`/master-data?tab=products`） | 列表固定列不改；筛选控件按 effective 隐藏；关键字行为不变 |
| 商品导出（新增 `GET /master/exports/products`） | 只含可见+可导出的商品字段（`name` 必含），按配置顺序；CSV，公式注入防护；不含 UUID/owner code |
| 单据汇总导出的自定义列 | 有效 `exportable` = 全局 AND 货主（按单据货主）；关闭字段 422 `OWNER_FIELD_NOT_EXPORTABLE` |
| 入库/出库行字段 | **本批不按货主配置**（保持全局）；后续批再评估 |
| 库存查询列/客户图（P17） | 只显示有效 `visible` 字段；客户图另要求 `exportable`，一次一个货主、前端 Canvas、字段白名单 ≤10、不自动发送；业务编码用 `external_code`，缺失「未记录」；不显示内部 `code`/UUID/货主编码 |
| 截止库存 Excel 列（P17） | 只含有效 `visible && exportable` 字段；关闭字段返回 422 `OWNER_FIELD_NOT_EXPORTABLE`；业务编码为文本、保留前导零；不改变库存键/聚合/流水 |

服务端对关闭字段的**显式结构化筛选**返回 422 `OWNER_FIELD_NOT_SEARCHABLE`；关键字 `q` 不因货主改写（`search_text` 不变）。隐藏字段的已存值保留在 API 返回（详情/审计可见），不删除。

### 3.7 计量默认/允许消费点

- 新入库/出库行：服务端解析 effective（按单头绑定或当前），显式模式不在 allowed → 422 `MEASURE_MODE_NOT_ALLOWED`（issues 含 allowed）。
- 未传模式：使用 effective.default；若 default 为空，仅当 allowed 含 `package_tonne` 时回退 `package_tonne` 兼容旧客户端，否则 422 `MEASURE_MODE_NOT_ALLOWED`（不静默选不允许的模式）。Web 会显式提交选择。
- 商品级覆盖：按行 productId 解析；覆盖比货主更窄才生效。
- 旧单/已确认行：不重新校验 allowed；历史模式保留。
- 现场作业默认只影响 UI 初始焦点，不影响服务端计量校验。

## 4. 双计量缺口与修法

### 4.1 已验证（不改）

- 入库确认按 `measure_mode` 分流写 `stock_aggregate`/`stock_buckets`（`confirm.ts` 过滤 + `posting.ts`/`bucket-posting.ts`）。
- 出库按行模式扣聚合/逐桶（`bucket-actuals.ts`）；两层合计由 `StockBalance`/`web-lists/stock` 读模型合并。
- A1–A3、A6、A7 的层/合计/更正隔离已由现有实现支持；P5-3 只做回归验证。

### 4.2 修缺口

| 缺口 | 修法 | 影响 |
|---|---|---|
| 新建行默认不看货主 | `resolveNewLineMeasure` 接入 effective（§3.7） | 只改新行默认/校验，不改 posting |
| allowed 未执行 | 新行显式模式不在 allowed → 422 | 新行；旧行/历史不变 |
| 商品级覆盖缺失 | effective 解析 productId 覆盖 | 新行；配置校验 |
| 出库看不到两层可用量 | 计划编辑器按 `owner+warehouse+product` 调 `/web/lists/stock?layer=all`，分行显示聚合/桶；选层后进入对应实发 | Web；API 读 |
| 同商品错行风险（审计） | 本批不改分配算法；依赖 P5-0 已修 lineId 归行；P5-3 只要求候选与行绑定展示 | 不改库存写链 |

### 4.3 边界

- 不改库存键/桶键/`stock_journal` 结构/报表默认口径；不新增层；不把两层合并写一行。
- **P17 补充（2026-12-13）**：字段可见/可搜索/可导出扩展到库存展示、客户图、截止库存 Excel；有效值 = 全局 AND 货主，只收紧不放宽；三面分别判定；不改变库存身份/聚合/流水/写链；客户图只在前端 Canvas 生成，不新增服务端出图 API/依赖/库。
- A5 的“未指定层”按 §5.2 解释：先看两层可用量，再由经办人选择行模式；同一行仍只一种模式；API 缺省保留 `package_tonne` 兼容。

## 5. 独立条码目录设计

### 5.1 身份、版本与 head

- `catalog_versions.owner_code`（新版本必填）+ `owner_version_no`（货主内连续）+ `is_legacy`（旧全局=1）。
- `catalog_owner_heads(owner_code PK, active_version_id, revision, updated_at)`：每货主当前版与 CAS 修订号。
- `catalog_legacy_head(id=1, active_version_id, revision)`：旧全局当前版，只读；旧设备/旧回放继续可读。
- 同一货主内完整码唯一由 `catalog_entries(version_id,barcode)` 主键保证；不同货主同码在不同版本中并存。
- 旧版本只读、不删除；版本号不复用（放弃的候选保留编号）。

### 5.2 056 DDL（`056_p53_catalog_owner_scope.up.sql`）

```sql
SET SESSION lock_wait_timeout=5;

ALTER TABLE catalog_versions
  ADD COLUMN owner_code VARCHAR(80) NULL AFTER version_id,
  ADD COLUMN owner_version_no INT UNSIGNED NULL AFTER owner_code,
  ADD COLUMN is_legacy TINYINT(1) NOT NULL DEFAULT 0 AFTER owner_version_no,
  ADD COLUMN capability_version_id CHAR(36) NULL AFTER is_legacy,
  ADD KEY catalog_owner_history(owner_code,owner_version_no DESC),
  ADD UNIQUE KEY catalog_owner_version_uq(owner_code,owner_version_no),
  ADD CONSTRAINT catalog_version_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  ADD CONSTRAINT catalog_version_capability_fk FOREIGN KEY(capability_version_id)
    REFERENCES owner_capability_versions(id) ON DELETE RESTRICT;

UPDATE catalog_versions SET is_legacy=1 WHERE is_legacy=0;

ALTER TABLE catalog_versions
  ADD CONSTRAINT catalog_owner_scope_ck CHECK(
    (is_legacy=1 AND owner_code IS NULL AND owner_version_no IS NULL)
    OR (is_legacy=0 AND owner_code IS NOT NULL AND owner_version_no IS NOT NULL));

CREATE TABLE catalog_owner_heads (
  owner_code VARCHAR(80) NOT NULL,
  active_version_id INT NOT NULL,
  revision INT UNSIGNED NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(owner_code),
  CONSTRAINT catalog_owner_head_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT catalog_owner_head_version_fk FOREIGN KEY(active_version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  CONSTRAINT catalog_owner_head_revision_ck CHECK(revision>=1)
) ENGINE=InnoDB;

ALTER TABLE catalog_entries
  ADD COLUMN product_id CHAR(36) NULL AFTER source_spec,
  ADD COLUMN source_product_code VARCHAR(80) NULL AFTER product_id,
  ADD KEY catalog_entry_product(product_id),
  ADD CONSTRAINT catalog_entry_product_fk FOREIGN KEY(product_id) REFERENCES master_products(id) ON DELETE RESTRICT;

RENAME TABLE catalog_head TO catalog_legacy_head;
CREATE TRIGGER catalog_legacy_head_no_insert BEFORE INSERT ON catalog_legacy_head FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='CATALOG_LEGACY_HEAD_READ_ONLY';
CREATE TRIGGER catalog_legacy_head_no_update BEFORE UPDATE ON catalog_legacy_head FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='CATALOG_LEGACY_HEAD_READ_ONLY';
CREATE TRIGGER catalog_legacy_head_no_delete BEFORE DELETE ON catalog_legacy_head FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='CATALOG_LEGACY_HEAD_READ_ONLY';
```

- 现有版本不赋 owner；`owner_version_no` 全 NULL；`capability_version_id` 全 NULL。
- 版本 `status` 仍为 staging/validated/published；legacy 版本可为 published/validated/abandoned。
- 旧 `scan_catalog` 视图（006，`version_id=1`）继续保留；不因 owner 化改语义；旧设备读 legacy head/视图。
- 不改 `scan_facts`/`scan_fact_context`/`pda_handoffs` 表结构；FK 继续指向 `catalog_entries(version_id,barcode)`。
- 不建 `catalog_import_profiles`：列映射/单位存在能力配置 JSON（§3.2），随版本留存；避免多一张配置表。

### 5.3 上传/候选流水线

```
POST /catalog/uploads?ownerCode=&encoding=&fileName=&rebuildOfVersionId=  (operator+admin（仅候选）, Idempotency-Key)
```

上传只创建候选，不发布、不切换当前目录；发布见 §5.4（admin）。

1. 校验 056/055/货主启用/目录启用；加载该货主 active capability（无则默认）。
2. 用配置的列位置/单位解析 TXT；条码完整码校验（1–80、可见非空白、区分大小写、保留前导零）；重量换算为整数克且 100g 整数倍；重复完整码 → 整版 422（行号/原文/原因）。
3. 若 `columns.productCode`：按 `owner+external_code` 查商品；未命中 → 行标记未映射（允许）；命中其他货主 → 整版 422 `CATALOG_OWNER_MISMATCH`；命中本货主 → 写 `product_id`/`source_product_code`。
4. 锁 owner head；候选 `owner_version_no = MAX+1`；`base_version_id/base_revision` = 当前 head（或 NULL/0）；`capability_version_id` = 本次解析所用能力版本（无则 NULL）；插入版本（staging→validated）与条目；差异相对 owner 当前版计算；审计。
5. 同 owner 同内容已存在非 staging 版本且非 rebuild → 返回 `duplicate=true` + 匹配版本（不新建）；重复检测必须带 `owner_code`，不能把 legacy/他货主版本当重复。
6. `rebuildOfVersionId`：只允许本货主历史版本；内容哈希必须一致（`CATALOG_REBUILD_MISMATCH`），重建为新候选。

预览返回（扩展 `catalogUploadResult`）：`ownerCode`、`ownerVersionNo`、`capabilityVersionId`、`entryCount`、`mappedCount`、`unmappedCount`、`diffCounts`、`message`；错误清单沿用现有结构。

### 5.4 发布

```
POST /catalog/versions/:versionId/publish  (admin, Idempotency-Key)
Body: { baseRevision, contentSha256 }
```

- 锁 owner head + 版本；校验版本属于 head 的 owner、status=validated、`owner_version_no > 当前 head 版本号`（或 head 为空）、`base_version_id/base_revision` 等于 head；否则 409 `CATALOG_BASE_CHANGED` / 422 `CATALOG_NOT_PUBLISHABLE`。
- 复核内容哈希/条目数/`contentHash(entries)`；校验货主启用、目录启用、全局 `publicationGate`；不合格 422 `CATALOG_PUBLISH_BLOCKED`（中文 reasons）。
- 发布：版本 published；head upsert（revision+1）；**不更新 `catalog_legacy_head`**；审计 `catalog.publish`（ownerCode/ownerVersionNo/baseVersionId）。
- 旧 API 发布全局 head 的路径删除/改 owner，必须由 T2 更新；旧客户端不再发布全局目录。

### 5.5 查码

```
GET /catalog/lookup?ownerCode=&barcode=
```

- 只查 owner head 当前 published 版本条目；返回 `{found, ownerCode, version, entry:{sourceSpec,weightGrams,product?:{id,name,externalCode}}, attribution:'catalog'|'unmapped'}`。
- 未命中：查其他货主当前版是否有同码（`EXISTS`）；有 → 422 `BARCODE_OTHER_OWNER`（消息不返回他货主商品）；无 → 沿用 `UNKNOWN_BARCODE`。
- 扫描工作台 `barcodeEntry`：入参加 `orderOwnerCode`（已有）；先按 owner 当前版查；未映射 → `attribution='manual'`，继续人工归行；映射商品与行不符 → 现有 `PRODUCT_MISMATCH`/`LINE_PRODUCT_MISMATCH`；跨货主不会发生（owner 目录隔离）。
- 目录不写库存：查码/扫码/预填均不调用库存写接口；库存只由 Web 确认链路写。
- 旧全局目录**不参与**写路径查码；只在 `/catalog` 历史面板查资料/回放。

### 5.6 旧全局目录只读与复制

```
GET  /catalog/legacy/overview
GET  /catalog/legacy/versions?page=
GET  /catalog/legacy/versions/:id/entries?afterBarcode=&limit=
GET  /catalog/legacy/versions/:id/source
GET  /catalog/legacy/barcode-trace?barcode=
POST /catalog/legacy/versions/:id/copy   (admin, Idempotency-Key)
Body: { ownerCode, note? }
```

- 只读接口登录态；复制 admin；复制前校验 owner 启用、目录启用、目标能力版本（若有）。
- 复制：读取 legacy 版本全部条目（含 `legacy_product_code`），**逐条复制**到新候选（`product_id=NULL`、`source_product_code=NULL`；不重新解析、不换算单位、不改条码/重量）；`source_bytes/文件名/编码/hash` 原样复制；`source_kind='legacy-copy'`；`base_version_id/base_revision` = 目标 owner head；`owner_version_no` 递增；`capability_version_id` = 目标当前能力版本（无则 NULL）；`diff_json` 相对目标 head 计算（无 head 则全部新增）。
- 原 legacy 版本不改；同一 legacy 版可复制给多个货主；复制候选仍需正常发布。
- 审计 `catalog.copy_legacy`：sourceVersionId、targetOwner、newVersionId、entryCount、contentSha256。

### 5.7 原文件、回放与导出

- `GET /catalog/versions/:id/source`：登录态；返回 `source_bytes`（`application/octet-stream`，`Content-Disposition` 用安全化后的 `source_name`），不写库；legacy/owner 版本均可读。
- `GET /scan/catalog/versions/:id/entries`：现有分页语义；owner/legacy 版本均可回放；返回 version/owner/legacy 标志；不改事实。
- `GET /catalog/export?ownerCode=&...`：导出该 owner 当前版条目 CSV（现有格式）；legacy 不提供“当前导出”，只提供版本条目分页/原文件。
- 旧扫描事实回放：`GET /scan/plans/:id/fact-contexts` 原样返回 `catalogVersion`/重量/归属；不联当前 head；不重算。

### 5.8 扫描事实与设备

- `scan_facts`/`scan_fact_context` 不改；新事实引用 owner 版本；旧事实引用 legacy 版本。
- `GET /scan/catalog/manifest` 与 `/scan/catalog/versions/:id/entries` 保持旧设备可读 legacy head（PDA/小程序冻结）；设备按货主同步目录留 P4-2，不在本批实现。
- 不新增设备写接口；设备仍不能确认/扣库存。

### 5.9 通知扫描与目录新鲜度（056 后，T15 提醒登记）

- 通知扫描（`catalog_stale`）按 `p53CatalogReady` 选表：未应用 056 的旧库仍读 `catalog_head id=1`；056 库读 `catalog_legacy_head` + 各货主 `catalog_owner_heads`。
- 056 库的“目录最近发布” = 上述 heads 关联的 `catalog_versions.status='published'` 中最新 `published_at`（按 `published_at DESC, version_id DESC` 取 1 条）；任一货主发布新目录都会刷新该时间，下一次扫描不再满足 `catalog_stale` 阈值并按既有消息解除逻辑解除提醒，冻结的 legacy head 不产生永久误报。
- 扫描只读：不写目录、库存、流水或扫描事实；不改旧版本/原文件/历史事实。
- 验收：056 库只有 legacy 且已超过新鲜度阈值 → 提醒；任一货主发布新目录后下一次扫描提醒解除；054 旧库仍按 `catalog_head` 行为。

## 6. 迁移 055/056

### 6.1 055 up/down

- up：建两表 + 两列/FK；不写业务数据；不 backfill。
- down 守卫：`owner_capability_versions` 或 `owner_capability_heads` 有行，或 `inbound_receipts/outbound_orders.capability_version_id` 非空 → 拒绝（`CAPABILITY_DOWN_BLOCKED` 语义，迁移以 SIGNAL/错误退出）；否则 drop FK/列/表。
- 旧库未 055：能力接口 409 `SCHEMA_NOT_MIGRATED`；现有功能不受影响。

### 6.2 056 up/down

- 依赖 055（`capability_version_id` FK）；up 顺序 055 → 056。
- up：加列/索引/约束；现有版本标记 legacy；建 owner heads；rename legacy head + 触发器；条目加 product 列/FK。无数据归属、无回填。
- down 守卫：
  - `catalog_versions WHERE is_legacy=0` 或 `catalog_owner_heads` 有行 → 拒绝；
  - `catalog_entries WHERE product_id IS NOT NULL` 或 `catalog_versions.capability_version_id IS NOT NULL` → 拒绝；
  - 否则 drop 触发器、rename 回 `catalog_head`、drop owner heads、drop 列/索引/FK。
- down 后 legacy 数据与旧 head 恢复；旧代码可继续读全局目录。
- up→down→up：第二次 up 重新标记 legacy（此时应无 owner 数据），可重复。

### 6.3 迁移链测试（T2/T4）

- 迁移链 `001…056` 全 up；055/056 down 各一步；旧库（最高 054）启动新接口 409、旧接口正常。
- 断言：054 前数据量不变；055 两表空、历史单绑定 NULL；056 旧版本 `is_legacy=1/owner NULL/owner_version_no NULL`、head 空、`catalog_legacy_head` 指向原当前版、条目 `product_id` 全 NULL；`scan_facts`/`scan_fact_context` 计数与内容哈希不变；库存指纹不变。
- down 守卫逐项构造数据验证拒绝（有版本/有绑定/有 owner 目录/有商品映射），并在清空后 down 成功。

### 6.4 回滚边界

- 055 down 丢失能力版本与单据绑定；056 down 丢失货主目录/商品映射。**生产回滚前必须导出 owner 版本/条目/映射**，且按“先停写→备份→down”执行；本批只在临时库演练，不应用预览/生产（预览应用需用户批准）。
- 旧全局目录始终保留，不因 down 丢失。

## 7. API 契约摘要

| 方法/路径 | 权限 | 说明 | 主要错误 |
|---|---|---|---|
| `GET /master/owners/:code/capability` | 登录态 | 当前版本/heads 摘要/是否配置 | `OWNER_NOT_FOUND` |
| `GET /master/owners/:code/capability/versions` | 登录态 | 分页历史（versionNo/时间/人/备注/是否当前） | 同上 |
| `GET /master/owners/:code/capability/versions/:versionId` | 登录态 | 完整配置只读 | `CAPABILITY_NOT_FOUND` |
| `GET /master/owners/:code/capability/effective?productId=` | 登录态 | 有效配置（字段/顺序/计量/现场/目录） | 同上 |
| `POST /master/owners/:code/capability/versions` | admin | 保存并生效；幂等 + `baseRevision` | `CAPABILITY_CONFIG_INVALID`/`CAPABILITY_BASE_CHANGED`/`CAPABILITY_UNCHANGED` |
| `GET /catalog?ownerCode=` | 登录态 | 该货主当前版/修订/门禁 | `OWNER_REQUIRED` |
| `GET /catalog/versions?ownerCode=&page=` | 登录态 | 货主历史 | — |
| `POST /catalog/uploads?ownerCode=&encoding=&fileName=&rebuildOfVersionId=` | operator+admin（仅候选） | 候选上传；只建候选、不发布；幂等 | `CATALOG_FILE_INVALID`/`CATALOG_OWNER_MISMATCH`/`OWNER_CATALOG_DISABLED` |
| `GET /catalog/search?ownerCode=&q=&page=&pageSize=` | 登录态 | 该货主当前版搜索 | — |
| `GET /catalog/spec-summary?ownerCode=` | 登录态 | 规格汇总 | — |
| `GET /catalog/lookup?ownerCode=&barcode=` | 登录态 | 完整码查资料 | `UNKNOWN_BARCODE`/`BARCODE_OTHER_OWNER` |
| `GET /catalog/barcode-trace?ownerCode=&barcode=` | 登录态 | 该货主版本轨迹 | — |
| `GET /catalog/export?ownerCode=&...` | 登录态 | 当前版条目 CSV | — |
| `GET /catalog/versions/:id/diff` | 登录态 | 与 base 差异（现有） | — |
| `POST /catalog/versions/:id/publish` | admin | 发布并切 owner head | `CATALOG_BASE_CHANGED`/`CATALOG_PUBLISH_BLOCKED` |
| `POST /catalog/versions/:id/{abandon,rebuild}` | admin | 现有候选操作 + owner 校验 | — |
| `GET /catalog/versions/:id/source` | 登录态 | 原文件下载 | `CATALOG_VERSION_UNAVAILABLE` |
| `GET /catalog/legacy/overview`/`versions`/`versions/:id/entries`/`barcode-trace`/`versions/:id/source` | 登录态 | 旧全局目录只读 | — |
| `POST /catalog/legacy/versions/:id/copy` | admin | 复制为货主候选 | `OWNER_INACTIVE`/`OWNER_CATALOG_DISABLED` |
| `GET /master/exports/products` | 登录态 | 商品 CSV（按能力字段） | — |

- 契约新增：`OwnerCapabilityConfig`、`OwnerCapabilityVersion`、`OwnerCapabilityEffective`、`CatalogOwnerOverview`、`CatalogLegacyOverview`、`CatalogCopyResult`；`CatalogVersion` 加 `ownerCode/ownerVersionNo/isLegacy/capabilityVersionId`（只读、可能 null）；`CatalogUploadResult` 加计数；入库/出库详情/列表加 `capabilityVersion`（版本号或 null，界面显示“vN/历史未配置”）。
- 所有写命令 `Idempotency-Key` + 输入哈希；OpenAPI 由 T2 重新生成。

## 8. Web 设计

### 8.1 货主能力抽屉（`/master-data?tab=owners`）

- 入口：货主行操作“作业设置”（次级；不占页签 primary）；抽屉 960px，header 显示货主名称 + 当前版本/未配置；不新增路由/页签。
- 分区（纵向，不使用页内 tabs）：
  1. **当前生效**：版本号、保存人/时间、字段/计量/目录摘要；无版本显示“使用系统默认”。
  2. **商品字段**：字段表（标签、可见、必填、可搜索、可导出、顺序）；内置字段只读标签；自定义字段来自全局定义；顺序用上移/下移/数字，不做拖拽。
  3. **搜索展示**：结果字段多选（≤6，name 固定第一），可调整顺序；提示“关键字仍按现有商品全文”。
  4. **计量**：默认（不预选/包吨/件重）+ 允许（复选，至少一项）；商品覆盖表（选商品、默认、允许；商品选择器按当前货主）。
  5. **现场作业**：默认扫码/手选（说明两者始终可切换，不锁）。
  6. **条码目录**：启用、格式（只读）、列位置（规格/条码/重量/商品编码）、重量单位、解析（完整码，只读说明）。
  7. **预览与保存**：显示与当前版的差异摘要（字段/计量/目录段）、校验问题；主操作“保存并生效”（确认弹窗列变更），失败保留输入。
- 历史：抽屉内“历史版本”列表（只读详情/复制为新版本），不提供删除/回滚。
- 权限：能力配置 operator 只读（禁用保存/隐藏入口），能力保存接口 403；admin 可写（此处不涉及目录候选上传，见 §8.2）。
- 旧单提示：入库/出库详情页头显示“作业设置 vN”或“历史未配置（系统默认）”；不显示 owner code。
- 1440/1280：抽屉不横向滚动；字段表固定列；1280 下商品覆盖表横向滚动仅表内。

### 8.2 `/catalog`

- 顶部**货主选择器**（必选；`?owner=` 可分享/刷新保持；不预选默认货主；无选择显示空态“请选择货主”）。选择后所有查询/上传/历史/查码/导出带 owner。
- 当前版卡片：版本号（货主内 vN）、状态、条目/规格数、发布时间/人、门禁原因（目录未启用/货主停用/设备待补传等）。
- 上传：显示所用列映射/单位/能力版本；候选预览显示总行数/已映射/未映射/错误；整版失败列错误清单（可下载）；上传候选 operator+admin，发布前差异，发布 admin。
- 历史：该货主版本列表（只读、差异、原文件下载）；不回滚、不删除。
- 查码：按当前货主完整码；命中显示商品归属/未映射、参考重量；未命中提示别的货主有同码（不显示他货主商品）；“目录只供查资料/预填，不写库存”常驻说明。
- 历史全局目录：折叠面板（默认收起）；版本/条目/原文件/轨迹只读；admin 可“复制到当前货主”→ 生成候选并跳到发布流程；标注“未归属任何货主，不用于新作业查码”。
- 空/错/禁用：无当前版给上传入口（operator+admin）/复制入口（admin）；目录关闭显示原因；operator 保留上传候选、隐藏发布/复制/放弃/重建按钮；旧库 409 中文。
- 计数：`/catalog` 仍是现有侧栏项；`?owner=` 不增加路由/侧栏/面包屑层级。

### 8.3 入库/出库

- 表单：货主选择后用 effective 渲染商品字段/必填/搜索列；未选货主商品选择器禁用（沿用）。
- 计量：默认按 effective；允许仅一项时另一项禁用并说明；商品覆盖切换商品后重新解析；默认不锁定（A4）。
- 出库计划：选商品后显示两层可用量（聚合/实桶）；行模式选择与可用量同屏；未选模式不静默隐藏另一层。
- 详情：显示能力版本标签；出库详情两层来源/差异沿用 P5-2/P3 口径；不新增写按钮。
- 扫描工作台：查码按单据货主；未映射条目显示“未映射商品（仅资料）”；不改库存。

### 8.4 文案/空态/权限

- 全部业务中文；不展示 owner code/UUID/库值；版本号显示“v3”而非全局 version_id；错误按服务端中文原因展示，不拼内部码。
- operator：能力配置只读；目录可上传候选（只建候选），发布/复制/放弃/重建按钮隐藏/禁用；其余写 403 提示中文。
- 无新组件库/无新 UI 库；用 antd/ProComponents 现有组件；颜色/间距 token。

## 9. 权限、审计、错误码

- 权限矩阵：读=登录态；能力保存=admin；目录上传候选=operator+admin（只建候选、不发布）；目录复制/放弃/重建/发布=admin；商品导出=登录态（只读）；小程序渠道 403（目录管理）；未登录 401。
- 审计动作：
  - `owner.capability.save`：target ownerCode；before/after 版本 id/号/哈希/变更段；不落完整配置。
  - `catalog.upload`：补 ownerCode/ownerVersionNo/capabilityVersionId/mapped/unmapped。
  - `catalog.publish`：补 ownerCode/ownerVersionNo/baseVersionId。
  - `catalog.copy_legacy`：source/target/entryCount/hash。
- 审计结构化变更表暂不展示 owner/version/hash 标签，原始数据仍可在审计详情“原始数据”折叠区查询（T15 非阻断提醒；不改变审计投影/筛选与 F3 修复）。
- 错误码分层：配置校验 422（issues 数组：fieldKey/label/reason）；并发 409；未迁移 409；权限 403；不存在 404；目录文件 422/413/415（沿用）。
- 幂等：能力保存/目录上传/复制/发布均要求 `Idempotency-Key`；重放返回同一结果（含 owner/version）；输入哈希不同但同键 → 409 `IDEMPOTENCY_CONFLICT`（沿用现有语义）。

## 10. 验收映射与测试计划

### 10.1 A 组（业务）

- A1–A7：见 `P5_3_SPEC` §5.4；测试用独立临时库；断言表/流水/读模型，不碰生产/样本库。
- A8：第三家合成货主（API 建）；配置自定义字段（如 `cf:fineness`）、默认件重、目录启用；走入库/出库/查码；确认无代码/种子常量依赖。
- A9：两家同码（不同规格/重量/商品）；各自发布；交叉查码/扫码；库存指纹零变化。
- A10：完整码 `001A`/`001B`；`001` 不命中；大小写/前导零不归一；目录 `full_exact` 不可配置截码。
- A11：旧扫描事实（legacy 版本）→ 发布新 owner 目录 → 事实上下文仍指旧版本/重量；UUID/正文不变；旧版本原文件/条目可读。

### 10.2 B 组（能力档案/目录配置/权限）

| 编号 | 测试步骤 | 断言 |
|---|---|---|
| P53-B1 | 建 owner → POST capability v1（默认包吨）→ 建入库单 → POST v2（默认件重）→ 建第二单；重复 POST 相同配置；用旧 baseRevision POST | 单1 `capability_version_id=v1`、单2=v2；旧单详情仍 v1；相同配置 422 不增版本；旧 base 409；历史列表两条 |
| P53-B2 | v1 设 externalCode 必填、隐藏 memo；建商品缺 externalCode；补值；尝试隐藏 name | 缺值 422 `OWNER_FIELD_REQUIRED`（fieldKey）；补齐 200；memo 不必填；隐藏 name 422 `CAPABILITY_CONFIG_INVALID` |
| P53-B3 | 关闭 externalCode 搜索/导出；选择器搜索；导出商品 | 显式 externalCode 筛选 422 `OWNER_FIELD_NOT_SEARCHABLE`；结果列按配置；CSV 只含可导出字段且顺序正确、无 UUID/owner code |
| P53-B4 | owner 默认包吨/允许两项 → 件重新行；商品覆盖件重；允许仅包吨 → 件重行 | 前两者 200 且层正确；仅包吨时件重 422 `MEASURE_MODE_NOT_ALLOWED`；默认不阻断 |
| P53-B5 | 默认扫码 → 出库详情初始入口；切手选 | 初始焦点扫码；切换成功；无 422；库存零变化 |
| P53-B6 | 列位置 2/1/3、单位 g、商品编码列；含跨货主商品行；关闭目录 | 预览列/单位/映射计数正确；未映射行允许；跨货主整版 422；关闭后上传/发布 422 |
| P53-B7 | operator 读/候选上传/发布；admin 发布；同 key 重放；审计查询；旧库 | operator 读 200、候选上传 200（只建候选、当前版不变）、发布/复制/放弃/重建 403 零写入；admin 发布成功；重放同结果；审计动作/前后版本可查；旧库 409 中文 |

### 10.3 M 组（迁移）

| 编号 | 步骤 | 断言 |
|---|---|---|
| P53-M1 | 054 库上 055 up → down → 再 up | 两表空、历史单绑定 NULL；库存指纹不变；down 在有版本/绑定时拒绝；再 up 成功 |
| P53-M2 | 055 后 056 up；复制 legacy 版本到 owner；发布；down 守卫 | 旧版本数/条目/哈希/源字节/扫描事实不变且 legacy；owner heads 空→复制后有候选；候选条目逐条相同/哈希相同；原版本不变；发布后查码命中；旧事实回放旧版本；有 owner 数据 down 拒绝，清空后成功 |

### 10.4 门禁

- T2：定向 API/迁移单测、typecheck/build/OpenAPI；不跑全量。
- T3：定向 E2E/spec、1440/1280 截图（UI 变化）；impact-map 若新增 spec 必须同步；不跑全量。
- T4：独立验证 A/B/M、权限/指纹/旧库；证据 `.local/evidence/p5-3-*`、台账 `.local/p5-3-test-ledger.md`。
- T5/T6：只读评审，最多单 spec/单用例复现；T7：最终稳定 SHA 完整 test + 完整 E2E 主/目录各一次。

## 11. 任务拆分与写入范围

| 任务 | 范围 | 禁止 |
|---|---|---|
| T2 后端 | 055/056；`catalog/*`、`master-data/*`、`custom-fields/*`、`scan-workbench/catalog.ts`、`document-lines/measure.ts`、入库/出库建单绑定、契约/OpenAPI、定向测试 | Web、PDA/小程序、库存键/桶键/流水/报表默认口径、全量 test/E2E、合并/push |
| T3 Web | 货主作业设置抽屉、`/catalog` 货主选择/历史/复制、入出库表单/详情、E2E/spec、截图、impact-map | 后端、迁移、新侧栏/路由、全量、合并/push |
| T4 验证 | A/B/M、权限/指纹/旧库、证据/台账 | 改产品/迁移；全量 L3 |
| T5/T6 评审 | 只读核对 T2/T3 | 改代码/测试；合并/push |
| T7 收口 | L3、验收、台账 | 同 SHA 重跑；带病合并 |

## 12. 风险与待确认

| 风险/待确认 | 处置 |
|---|---|
| `/catalog` 接口改为 owner 必填，属 API 破坏性变更 | 仅 Web 使用；PDA/小程序走 `/scan/*` 不受影响；T2 更新 OpenAPI/测试；Web 同批更新 |
| 旧上传目录无商品映射，owner 查码不可用 | 设计为“冻结 + 复制为货主候选 + 重新发布”；在目录页明确提示；不作为新作业查码来源 |
| `allowedModes` 硬校验与 `MULTI_OWNER_SPEC` §5.2 “不校验不阻断”冲突 | 本批按任务要求执行并在 P53-4 明确取代“货主能力档案部分”；仅约束新行，旧行不变；若用户改口径需改台账/规格 |
| 能力版本绑定与配置保存并发 | 建单/保存均锁 owner head；建单读取当前 head；保存 CAS revision；冲突 409/重试 |
| 隐藏字段语义 | 只影响表单/选择器/导出，不删值；详情/审计可查；待确认是否进一步隐藏 |
| 旧全局目录自动归属 | 默认不做；只提供显式复制；待用户确认是否自动归属可证明单一货主的版本 |
| 第三家真实数据 | 本批合成；真实目录/标签到达后另做样本核对，不写死名称 |
| 目录复制重复检测 | 重复检测按 owner 限定，legacy/他货主不参与；复制候选内容哈希与源相同但 owner 不同 |
| 条目商品外键 | `catalog_entries.product_id` 只引用软删商品；商品停用/软删不影响目录回放；硬删商品路径若存在须先由引用守卫拒绝，T2 核对 `references.ts` 口径 |
| 能力版本/单据货主一致性 | 单据绑定版本必须与单据 owner 相同；应用层校验，不依赖单列 FK |
| 页面计数 | 不改 `routes.ts`/侧栏/面包屑；T3/T7 复核 32/18/5；若实现需新增路由，阻断并报告 |
| 迁移编号冲突 | 055/056 归 P5-3；P12-1 顺延 057+，在 `DECISION_LOG`/`IMPLEMENTATION_PLAN` 登记 |

## 13. 建议登记 `DECISION_LOG`（P53-1…17）

| # | 决定 |
|---|---|
| P53-1 | 货主能力档案按货主版本化；保存即生效、版本不可变、无回滚；新单绑定建单版本，旧单不回改 |
| P53-2 | 字段配置只收紧不放宽；`name/model` 不可隐藏/取消必填；隐藏不删历史值 |
| P53-3 | 搜索展示顺序只影响选择器/搜索结果；关键字仍用现有 `search_text`；可搜索/导出按字段有效值执行 |
| P53-4 | 计量 default + allowed + 商品覆盖；新行执行 allowed；`MULTI_OWNER_SPEC` §5.2 的“货主偏好不校验”由本条取代（仅新行；无档案回退旧偏好不阻断） |
| P53-5 | 现场作业默认只决定初始焦点，两种方式始终可切换、服务端不阻断 |
| P53-6 | 目录配置：启用、固定 `whitespace_txt_v1`、列位置、kg/g/t、`full_exact`；不截码、不解析含义 |
| P53-7 | 目录 owner 身份/每货主 head/连续版本号/同货主完整码唯一/不同货主同码并存 |
| P53-8 | 旧全局目录冻结为 legacy、不自动归属；提供“复制为货主候选”，原版本/扫描事实不改 |
| P53-9 | owner 查码只查该货主当前版；他货主同码 422；旧全局目录不参与新作业查码 |
| P53-10 | 目录上传按能力列映射/单位/商品编码解析；未映射允许、跨货主商品整版拒绝；不自动建商品/批次 |
| P53-11 | 权限：能力保存 admin；目录上传候选 operator+admin（只建候选）；目录复制/放弃/重建/发布 admin；读登录态；operator 仅候选上传 200，其余写 403 零写入；**上传部分由 P53-18 按 MU-13 修正** |
| P53-12 | 审计/幂等/错误码：能力保存、目录上传/发布/复制审计；写命令 Idempotency-Key；错误码表见设计 |
| P53-13 | 迁移拆 055（能力）/056（目录）；056 依赖 055；down 有数据守卫；P12-1 从 055 顺延 057+ |
| P53-14 | 页面不新增侧栏/路由；保持 32 path/18 侧栏/报表 5 项；`/catalog?owner=` 与货主页签抽屉 |
| P53-15 | 不做多租户/RBAC、货主编码展示、通用截码、拖拽表单生成器、PDA/小程序/B9、库存键/桶键/流水/报表默认口径 |
| P53-16 | 首版目录仍为空白分隔 TXT；xlsx/csv、自动建商品/批次、批号/等级列留 P4-6/后续 |
| P53-17 | 验收分 A（业务）/B（能力/权限）/M（迁移）；第三家为合成、配置化；P53-A1…A11 与 P53-B1…P53-B7/P53-M1/P53-M2 均由 T4/T5/T6/T7 覆盖 |
| P53-18 | 目录上传按 MU-13：operator 可上传候选（只建候选、不发布），不能发布/复制/放弃/重建；admin 可发布/复制/放弃/重建；能力保存 admin；读登录态 |

## 14. 修订记录

- 2026-12-07 t1：首版设计；基于 master `1f81cd9d`/054 只读核对；明确 055/056、能力版本化、目录 owner 化、旧全局目录冻结/复制、A/B/M 验收与不新增路由。未写产品代码/测试/迁移，未合并/push。

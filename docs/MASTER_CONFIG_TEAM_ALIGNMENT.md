# 资料与配置 · 开发登记卡（MASTER-CONFIG-v1）

> **状态：方案已确认，未实现。** 仅用于开发登记与后续排期，不代表已改代码。
> 版本：MASTER-CONFIG-v1 · 2026-12-06。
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

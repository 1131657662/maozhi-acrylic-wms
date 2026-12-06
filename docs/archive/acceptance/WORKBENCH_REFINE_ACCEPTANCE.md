# 工作台信息密度与图表统一验收

起点 `master@556592e`，分支 `codex/workbench-refine`。验证使用本机 Chromium 与可销毁的 MySQL 合成库。工作台截图以实际聚合响应为基础，前端测试夹具覆盖正负环比、小吨数、五条超时明细与八条总数、作业及系统日志。截图只保存于本机。

## 四档布局

| 视口 | 卡片内容区宽 | 四卡最大高差 | 目录与交接栏高差 | 水平溢出 |
|---|---:|---:|---:|---:|
| [1440 × 960](../../../.local/evidence/workbench-refine/workbench-1440.png) | 1184px | 0px | 0px | 0px |
| [1280 × 800](../../../.local/evidence/workbench-refine/workbench-1280.png) | 1024px | 0px | 0px | 0px |
| [2560 × 1440](../../../.local/evidence/workbench-refine/workbench-2560.png) | 1352px | 0px | 0px | 0px |
| [1024 × 768](../../../.local/evidence/workbench-refine/workbench-1024.png) | 768px | 0px | 0px | 0px |

外框最大宽 1400px，内部保留页面两侧留白。四档 KPI 高度约 139.69px。收发卡以独立包数和克数呈现，例如 653.22 吨／1,330 包及 0.0085 吨／2 包。四个环比栏均取次要色 RGB(82, 97, 109)。待确认卡副行分别打开待确认入库和计划中出库。

## 趋势、待办和日志

浏览器逐档检查工作台只挂载一个 Canvas，页面 polyline 为零。实际鼠标悬停只有日期、当天入库、出库及净合计四行。专项单测覆盖负出库更正、未知分量断线、缺值合计「—」和已知零点。全零窗口保留坐标和可展开的每日零值。[单日悬停](../../../.local/evidence/workbench-refine/trend-hover.png) · [工作台单测](../../../.local/evidence/workbench-refine/web-unit.log)

超时组位于首位，五条明细均有红色标签，提示「已展示 5 条，共 8 条」。其余组最多两条。日志默认显示作业，合成样本显示最近五条；切到系统后显示该签的四条。未识别类型可从完整审计列表查阅。四个快捷入口取自聚合中的 shortcuts。

## 自动化

严格类型检查与生产构建通过，Ant Design lint 发现 0 项，Tooltip 检查裸 DOM title 为 0，设计 Token 检查既有 10 项、新增 0 项。首轮工作台专项 13/14，追踪显示首次聚合请求失败后，第二个订阅者自动发起了另一次请求。已修正工作台首次失败时共享查询的启用条件，手动刷新仍可重试。[构建](../../../.local/evidence/workbench-refine/build-final.log) · [Token](../../../.local/evidence/workbench-refine/tokens-final.log) · [首轮专项](../../../.local/evidence/workbench-refine/related.log)

工作台草稿以外的入库、出库两条视图断言因上批将按钮固定显示为「视图」而失效，属于测试与实现不同步。经用户确认仅修正测试。现在打开菜单核验保存名称、选中项与删除后的默认项，同时验证序号显隐、列固定位置、66px 宽度及换视图返回第一页。两条各连跑三次，共 6/6 通过。工作台车号关联详情的旧通用卡片类定位也已更新，继续核验实际入库单号、链接和详情落点。[三轮复验](../../../.local/evidence/workbench-refine/views-three.log)

项目单测 688/688，额外工作台单测 2/2。首次完整主套件 339/344，其中两处列拖拽长任务超限发生在项目单测并行期间，另三项为上述定位和断言。[单测](../../../.local/evidence/workbench-refine/unit.log) · [首轮完整主套件](../../../.local/evidence/workbench-refine/full-e2e.log)

最终 `npm run test:e2e` 串行运行两套件，主套件 344/344、目录套件 18/18，退出码 0。原先失败的两项拖拽性能、车号详情和两条列表视图用例均在本轮通过，保留原性能阈值。工作台四档截图、两条 KPI 副链接实际筛选及首请求失败后手动刷新通过。[完整两套件](../../../.local/evidence/workbench-refine/e2e-final.log)

本次为前端代码、构建与本机浏览器验收。实体设备、生产环境均未执行。

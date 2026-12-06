# 顶栏面包屑位置固定验收

从本地 `master@6cf0cf1` 开工。固定预览使用独立克隆 `maozhi_preview_ee33f6c8441a55c0` 和克隆带入的演示账号 `owner`。在 Chromium 158 中打开入库列表，点击已有单据 `RK-20261121-001` 进入详情。以侧栏实际右缘为基准，使用 DOM Range 测量面包屑首项文字左缘，单位为 CSS px。

## 列表与详情

| 视口 | 侧栏右缘 | 改前列表 / 详情 x | 改后列表 / 详情 x | 两页差值 | 距目标误差 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1280 × 800 | 208 | 252 / 284 | 232 / 232 | 0 | 0 |
| 1280 × 800 | 64 | 108 / 140 | 88 / 88 | 0 | 0 |
| 1440 × 960 | 208 | 252 / 284 | 232 / 232 | 0 | 0 |
| 1440 × 960 | 64 | 108 / 140 | 88 / 88 | 0 | 0 |
| 1920 × 1080 | 208 | 252 / 416 | 232 / 232 | 0 | 0 |
| 1920 × 1080 | 64 | 108 / 344 | 88 / 88 | 0 | 0 |
| 2560 × 1440 | 208 | 252 / 736 | 232 / 232 | 0 | 0 |
| 2560 × 1440 | 64 | 108 / 664 | 88 / 88 | 0 | 0 |

两页的 DOM 链均为首项链接 → `.content-breadcrumbs` → `.content-header` → `.content-layout` → ProLayout 内容区。顶栏与正文容器同级，顶栏及其祖先的计算最大宽度均为 `none`。改前面包屑在列表、详情分别取得 20px、52px 的标题前缀内距。1920 和 2560 展开态下，详情面包屑另有 132px、452px 的居中补偿外距。改后两类偏移均为 0，顶栏保留左右各 24px 的内距。[改前逐层 DOM 与截图](../../../.local/evidence/header-breadcrumb-pin/before-extended/) · [改后逐层 DOM 与截图](../../../.local/evidence/header-breadcrumb-pin/after/)

## 正文、标题与返回箭头

16 个测点逐一比较，列表及详情标题文字 x 和标题边界矩形与改前完全相同。8 个详情测点的返回箭头边界矩形也与改前完全相同，箭头右缘距单号文字 32px。

| 宽屏视口 | 侧栏右缘 | 正文左缘 | 正文宽度 | 内容区左右各留白 |
| --- | ---: | ---: | ---: | ---: |
| 1920 | 208 | 364 | 1400 | 156 |
| 1920 | 64 | 292 | 1400 | 228 |
| 2560 | 208 | 684 | 1400 | 476 |
| 2560 | 64 | 612 | 1400 | 548 |

## 自动化验证

现有顶栏 E2E 按侧栏 DOM 的实际右缘 + 24px 检查首项文字。1920 与 2560 的用例还比较入库两页首项坐标，并核对详情正文宽度和居中位置。测试使用项目隔离环境。[回归用例](../../../tests/e2e/app-header.spec.ts)

顶栏专项 6/6，覆盖两档宽屏、双宽五页导航和入出库返回。项目单测 687/687，失败、跳过、取消均为 0。严格类型检查和 Web 构建通过。Token 扫描 493 个 Web 文件，既有 10 项，新增 0 项。[单测](../../../.local/evidence/header-breadcrumb-pin/unit.log) · [构建](../../../.local/evidence/header-breadcrumb-pin/build.log) · [Token](../../../.local/evidence/header-breadcrumb-pin/tokens.log)

主套件首轮 328/331，退出 1。与单测并行期间，入库和出库列宽拖拽用例测到超过 50ms 的长任务。另一项出库用例保存车牌后，全页精确文本定位同时命中关键信息和详情字段。单测结束后，在新的主套件临时库用单 worker、零自动重试复验这三项，3/3 通过，退出 0。两项拖拽各保存 10 次，长任务均为 0；出库用例完成车牌保存、离线补传和原正文重试。复验沿用首轮代码、断言和阈值。[首轮主套件](../../../.local/evidence/header-breadcrumb-pin/full-e2e.log) · [三项复验](../../../.local/evidence/header-breadcrumb-pin/recheck.log)

目录套件独立运行 18/18。第二轮完整主套件 330/331，退出 1，首轮三项在该轮全部通过。唯一失败为账号菜单按 Esc 后的按钮焦点断言，该用例首轮已通过。使用 Playwright `--last-failed --retries=0` 在新临时库续跑该项，1/1 通过。[目录套件](../../../.local/evidence/header-breadcrumb-pin/catalog.log) · [第二轮主套件](../../../.local/evidence/header-breadcrumb-pin/full-e2e-final.log) · [账号菜单续跑](../../../.local/evidence/header-breadcrumb-pin/resume-main.log)

账号菜单续跑成功后接续目录套件 18/18，组合命令退出 0。[续跑后的目录套件](../../../.local/evidence/header-breadcrumb-pin/resume-catalog.log)

最终合并检查在单 worker 上顺序执行完整主套件和目录套件，两者各允许一次自动重试。主套件 331 项中 330 项首次通过，账号菜单焦点用例首次失败、重试一次通过，Playwright 标记为 flaky。目录 18 项全部首次通过，双套件退出 0。面包屑专项均首次通过。验证范围为本地 Chromium、隔离 MySQL 和固定预览克隆。[最终主套件](../../../.local/evidence/header-breadcrumb-pin/merge-check-main.log) · [最终目录套件](../../../.local/evidence/header-breadcrumb-pin/merge-check-catalog.log)

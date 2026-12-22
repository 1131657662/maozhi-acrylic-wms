# 团队测试预算与防重跑治理（TEAM_TEST_GOVERNANCE）

> 状态：**生效（2026-12-06）**。本文只规定团队批次「谁在什么时候跑哪一层、最多跑几次、失败后怎么缩小复现、如何留台账」；**不改变 L0/L1/L2/L3 的定义、测试内容、断言与覆盖**，也不替代 `AGENTS.md`「验证与证据」与 `docs/DECISION_LOG.md` 的既有纪律。
> 适用：P5-2 及后续所有 `codex/*` 批次（T1–T8）。PDA/小程序、B9、P5-3 等冻结边界不变。
> 关联：[AGENTS.md](../AGENTS.md)「验证与证据」、[DECISION_LOG.md](DECISION_LOG.md) TB-1…TB-13、[TEST_PREFLIGHT_ACCEPTANCE.md](TEST_PREFLIGHT_ACCEPTANCE.md)、[E2E_FLAKE_LEDGER.md](E2E_FLAKE_LEDGER.md) §1.1。

## 1. 目的

P5-2 之前的批次出现过：实现/评审阶段反复跑完整 `npm run test` 与完整 E2E、同一 SHA 反复全量、失败不隔离就直接重跑、主套件失败掩盖目录套件未跑。本文把已经验证有效的「测试预算与防重跑」从队长本地台账提升为 Git 内生效规则，防止后续批次重复这些浪费，同时保证证据可追溯、失败可归因。

**只约束执行边界，不降低覆盖、不删测试、不放松断言。**

**用户澄清（2026-12-06，优先级高于“节省时间”的任何解释）**：

- **全量必须跑，不是可选项**：L3 的完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别）是正确性门禁，必须执行；不得以节省时间为由跳过、削减或只跑一部分；不得把「L3 通过」写成可以省略。
- **L3 未通过不得合并**：产品缺陷、测试缺陷、环境问题都必须定位；既有 FL 例外也必须用户明确批准；不允许带病提交、带病合并；不允许用 retries 刷绿。
- **目标是不把全量当调试回路**：实现/评审阶段用定向测试 + L1 + 评审 + 验收例建立高置信；最终 L3 仍必须跑；L3 失败一次就冻结/分类/隔离并落新 SHA，不是同 SHA 反复全量。
- **不要求“一次就绿”**：允许 L3 失败，但必须说明根因、修复与新 SHA 再 L3；每批最多 2 次 L3，第 3 次须队长/用户批准。

## 2. 与既有 L0/L1/L2/L3 的关系

1. L0/L1/L2/L3 的**定义、命令、证据要求**不变（见 `AGENTS.md`「测试预检分层 L0/L1/L2/L3」）。
2. 「同 SHA 同条件只允许一次常规 L3」「失败冻结证据」「根因分类」「修复后新 SHA 再做 L3」「主/目录独立记录」「FL 关闭标准」「测试代码修改须单独说明」「三个结论分离」「合并需用户批准」继续有效（见 `AGENTS.md`「L3 失败诊断与重跑纪律」与 `DECISION_LOG` TG-1…TG-12）。
3. 本文新增的是**执行预算**：角色分工、每批 L3 次数上限、串行单跑者、失败隔离路径、运行台账；不改 L3 的测试范围与判定标准。
4. 旧口径「L3 通过后又改产品代码 → 按 impact-map 重跑受影响 E2E，再决定是否重新全量」在**团队批次**中由本文 TB-5 取代：**L3 后只允许 docs 变化；产品/测试代码再改必须新 SHA 再做一次新 L3**。旧句保留历史，不再作为「L3 仍通过」的依据。
5. 如本文与旧文档有执行边界冲突，以本文与 `DECISION_LOG` TB-1…TB-13 为准；L0–L3 定义冲突除外（定义仍以 `AGENTS.md` 为准）。

## 3. 角色与层级预算

| 角色 | 允许 | 禁止 |
|---|---|---|
| **T1（规格/设计）** | docs-only：`npm run check:preflight` + `npm run build`（纯文档批）；不跑 E2E | 任何全量 test/E2E；借文档批跑产品测试 |
| **T2/T3/T4（实现）** | 任务合同列出的定向 API/单测、`check:preflight`、`build`、受影响 `test:e2e:impact`；按合同的最小验证 | `npm run test` 全量；`npm run test:e2e` 全量；以「先跑全量看看」代替定向验证 |
| **T5（验证/L2 收口）** | **只做 L2**：见 §4 清单 | 全量 test/E2E；L3；替 T8 跑合并门禁 |
| **T6/T7（评审）** | 只读评审；必要时**单 spec / 单用例**复现；`--repeat-each=5` 仅用于隔离复现 | 跑全量 test/E2E；用重跑全量代替评审；修改产品/测试代码 |
| **T8（L3 合并门禁）** | 在最终稳定 SHA 上跑一次 L3（见 §5） | 在实现/评审阶段提前跑全量；同 SHA 反复全量；未稳定就开跑 |

> T1 的纯文档批按 `AGENTS.md` 既有口径 L0 + 构建、不跑 E2E；若文档批同时带产品代码，则按实现角色预算执行。

## 4. T5 的 L2 清单（只做这一层）

T5 在**批次收口 SHA** 上按顺序执行，任一失败先按 §6 处理，不得直接跳全量：

1. `npm run check:preflight`（typecheck + 文案 + design token + hover tooltip）。
2. `npm run build`（严格类型检查 + Web 构建）。
3. **定向 API/单测**：只跑任务合同列出的文件/用例（如 `npx tsx --test apps/api/tests/<batch>.test.ts`），不跑 `npm run test`。
4. **L1 受影响 E2E**：`npm run test:e2e:impact -- --base=origin/master`（或批次合同指定的 base）；只跑映射到的 spec，不跑完整 E2E。
5. **迁移相关（仅当本批有迁移）**：迁移 `up/down/再 up` 演练、旧库（未应用迁移）接口 409 `SCHEMA_NOT_MIGRATED`、库存/流水/业务指纹核对、预览重建/重启并按批次合同核对。
6. 将本次 L2 登记测试台账（§9），写清 SHA、执行人、层级、命令、范围、结果、用时、证据。

**L2 通过只说明本批范围可交付给 L3，不构成合并证据，也不等于 L3 通过。**

## 5. T8 的 L3 规则（每批最多 2 次）

**先记住三条硬边界（2026-12-06 用户澄清）**：

1. **全量必跑**：L3 的完整 test 与完整 E2E（主/目录分别）是正确性门禁，必须执行；不得跳过、削减、只跑一部分，也不得把 L3 通过写成可省略。
2. **L3 未通过不得合并**：产品/测试/环境问题都必须定位；既有 FL 例外须用户明确批准；禁止带病提交/合并与 retries 刷绿。
3. **全量不是调试工具**：实现/评审用定向测试 + L1 + 评审 + 验收例；L3 失败一次即冻结/分类/隔离并新 SHA，不是同 SHA 反复全量；不要求一次就绿。

1. **只由 T8 执行**；在**最终稳定 SHA** 上跑，工作区不得有未提交的产品/测试改动；docs 改动可以存在但不改变测试对象。
2. 一次常规 L3 = 一次完整 `npm run test` + 一次完整 `npm run test:e2e`（仓库 runner 依次执行主套件与目录套件、失败不短路）；**主套件与目录套件分别记录、分别判定**，任一失败即 L3 未通过。
3. **同 SHA 同条件只允许一次常规 L3**：同命令、同参数、同 worker、同端口/临时库口径只跑一次；失败后不得原样重跑。
4. **每批最多 2 次 L3**（含失败轮）。第 3 次必须由队长或用户明确批准，并在测试台账写明「为何再跑、前两次的失败分类与证据」；未登记不得开跑。
5. **L3 后只允许 docs 变化**；若产品代码或测试代码再改，必须落新 SHA，并在新 SHA 上再做一次新的 L3；不得用「只跑受影响 E2E」替代新 L3 来宣称 L3 仍通过。
6. **L3 通过 ≠ flaky 已解决 ≠ 可合并**：三个结论分开；合并仍需用户明确批准（`AGENTS.md`）。
7. L3 失败按 §6 处理；修复落新 SHA 后重做 L3，不在旧 SHA 上碰绿。

## 6. 失败处理：先冻结、再分类、再隔离

1. **冻结证据**：失败立即保留 trace / error-context / 截图 / JSON 报告 / API 日志，复制到 `.local/evidence/<轮次>/`（不进 Git）；不覆盖、不清理现场。
2. **根因分类**：必须归入 **产品 / 测试 / 环境 / 共享状态** 之一，写判定理由与证据；归不进去写「不可归因」，不可归因的失败不得合并。
3. **缩小复现**：全量 → 单 spec → 单用例 → `--repeat-each=5`；保留同机、同数据集、同 worker/限流等原始上下文；必须记录通过数/复现次数（如 `4/5`、`1/5`），不得用再一次全量代替隔离。
4. **修复后的重跑边界**：
   - 测试/环境修复：只重跑受影响面（定向 + L1），不得直接再跑全量；
   - 产品修复：定向 + L1；若要重新宣称 L3 通过，按 §5.5 落新 SHA 再做新 L3。
5. **禁止掩盖**：不得加 retries、固定 sleep、fixme、放宽断言、删断言或跳过用例来换绿灯；测试代码修改按 §10 单独说明与登记。
6. **flaky 台账**：首跑失败/重试通过按 `docs/E2E_FLAKE_LEDGER.md` 登记；仅重试通过不算通过，FL 关闭标准不变。

## 7. 单跑者与串行

1. **L2 由 T5 单跑，L3 由 T8 单跑**；同一时间只允许一个重负载（完整 test 或完整 E2E）在本机运行。
2. 开跑前确认没有遗留的 E2E/测试进程占用 **4313 / 5176 / 4312 / 5175**，并清理本批遗留的 `maozhi_test_*` 临时库；清理前确认目标不是开发样本库、预览库或他人正在使用的库。
3. **`retries=0`、`workers=1`**（以仓库当前 `playwright.config.ts` 为准，不临时覆盖）；不得用并发/重试提高通过率。
4. 若端口或临时库冲突无法安全清理，按**环境失败**登记并停止；不得在污染环境上重跑全量。
5. L2/L3 运行期间不并行启动另一套 E2E、预览服务或数据库重置；避免用并发负载污染结果（P5-1 已发生过）。

## 8. impact-map 先行

1. 新增/改名 E2E spec、新增测试目录、改 helper/夹具时，先同步 `tests/e2e/impact-map.json`；单测会校验全部 spec 均被映射。
2. `npm run test:e2e:impact` 遇到未映射路径必须**列出并 exit 1**，不得改为跳过、不得退回 smoke、不得用完整 E2E 代替映射修复。
3. L1 只证明「本批可能影响的面」；未受影响面的回归由 L3 兜底，但不得因此把 L1 当 L3。

## 9. 测试运行台账（每次 L2/L3/隔离复现都登记）

- 位置：`.local/<batch>-test-ledger.md`（不进 Git，跨会话可读；P5-2 示例为 `.local/p5-2-test-ledger.md`）。
- 正式规则写在本文；台账是运行证据，不是规则本身，也不能替代 `docs/E2E_FLAKE_LEDGER.md`。
- 每次登记一行，至少含：

| 字段 | 要求 |
|---|---|
| 时间 | 本地时间（上海） |
| SHA | 被执行的代码 SHA；工作区是否干净 |
| 执行人 | T5/T8/评审人 |
| 层级 | L0/L1/L2/L3/隔离复现 |
| 命令 | 完整命令与关键参数（base、spec、repeat-each） |
| 范围 | 全量/主套件/目录套件/单 spec/单用例 |
| 结果 | passed/failed/skipped/flaky；主/目录分开写 |
| 用时 | 实际耗时 |
| 证据 | 日志/JSON/截图/trace 路径（`.local/evidence/...`） |
| 是否 L3 | 是/否；是第几次 L3 |
| 目的/备注 | 首跑、复现、修复后重跑、第 3 次 L3 的批准原因等 |

- L3 必须主套件、目录套件**各一行或各一列**，不得只写合计。
- 失败轮、隔离复现、修复后重跑都要登记；只登记通过轮视为台账不完整。

## 10. 测试代码修改

1. 先证明「旧写法稳定失败」：给出旧写法在相同上下文下的复现次数/通过数（如 `5/5 失败`），不能只凭一次失败。
2. 说明改动前后复现率、调用方回归范围、是否降低覆盖；任何降低覆盖的改动必须先获批准并登记。
3. 测试改动与产品改动**同等评审、同等登记**；禁止用 retries/sleep/fixme/放宽断言掩盖产品问题。
4. 测试修复后只重跑受影响面；要重新宣称 L3 通过，按 §5.5 新 SHA 新 L3。
5. 细节继续执行 `AGENTS.md`「L3 失败诊断与重跑纪律」TG-10。

## 11. 违规示例（出现即不计数/需重做）

- T2/T3/T4 在实现阶段跑 `npm run test` 全量或 `npm run test:e2e` 全量「先看看」。
- T6/T7 为确认一个失败直接跑全量；或用全量重跑代替评审结论。
- 同一 SHA 未修复就第二次常规 L3；或第 3 次 L3 没有队长/用户批准与台账原因。
- L3 后改了产品/测试代码，只跑 impact-map 就宣称 L3 仍通过。
- 失败不冻结证据、不分类、不隔离，直接换条件重跑全量。
- 为让 L3 绿而加 retries/sleep/fixme/放宽断言，或不登记测试改动。
- 台账只写合计、不写主/目录分别结果，或只登记通过轮。
- 以「节省时间」「先不跑全量」为由跳过 L3 的完整 test/E2E、只跑一部分，或把 L3 通过写成可省略。
- L3 未通过仍提交/合并，或以 retries、放宽断言、忽略环境问题方式带病合并。

## 12. 快速检查清单

**T5 收口前**
- [ ] SHA 已提交、工作区干净（docs 除外）
- [ ] `check:preflight`、`build` exit 0
- [ ] 定向 API/单测按合同跑完
- [ ] `test:e2e:impact --base=origin/master` 通过，无未映射
- [ ] 迁移批：up/down/再 up、旧库 409、指纹、预览重建通过
- [ ] 台账已登记（含失败/复现轮）

**T8 L3 前**
- [ ] 最终稳定 SHA，无未提交产品/测试改动
- [ ] L3 完整 test + 完整 E2E（主/目录分别）**必须执行**，不是可选项；未通过不得合并
- [ ] 本批 L3 次数 ≤2；第 3 次已获批准并登记
- [ ] 4313/5176/4312/5175 无残留、临时库已清理
- [ ] `retries=0`、`workers=1`
- [ ] 主/目录分别记录、分别判定的模板已就绪

## 13. 相关文档

- [AGENTS.md](../AGENTS.md)「验证与证据」：L0/L1/L2/L3 定义、L3 失败诊断、证据与 flaky 门槛。
- [DECISION_LOG.md](DECISION_LOG.md) TB-1…TB-13：本文的生效台账条目；P6G-1…P6G-10：P6 组级 L3 台账条目。
- [TEST_PREFLIGHT_ACCEPTANCE.md](TEST_PREFLIGHT_ACCEPTANCE.md)：L0/L1/L2/L3 落地验收历史。
- [E2E_FLAKE_LEDGER.md](E2E_FLAKE_LEDGER.md)：flaky 登记、隔离与关闭标准。
- `docs/IMPLEMENTATION_PLAN.md`：批次表与各批验证要求。

## 14. 修订记录

- 2026-12-06：新建本文，把 P5-2 已验证有效的团队测试预算与防重跑规则从队长本地台账提升为 Git 内生效规则；只改文档，不改产品代码/测试/迁移，不合并/不 push。
- 2026-12-08：新增 §15「P6 组级发布单元：子批冒烟 + 累计候选 L3」，登记 P6-1～P6-5 合并发布单元的执行边界（子批只做冒烟 + 定向验证；组末在累计候选 SHA 上跑一次完整组级 L3；closeout 文档入候选、L3 后冻结；失败精准重跑/新 SHA 完整 L3；repeat5 不覆盖首次失败）。只改文档，不改产品代码/测试/迁移，不合并/不 push。
- 2026-12-09：新增 §16「P7 组级发布单元：子批冒烟 + 累计候选 L3」，登记 P7-1 工作台 + P7-2 数据看板合并发布单元的执行边界（子批只做冒烟 + 定向验证；组末在含两页累计代码的候选 SHA 上跑一次完整组级 L3；closeout 文档入候选、L3 后冻结；失败精准重跑/新 SHA 完整 L3；repeat5 不覆盖首次失败；主/目录分别记录）。只改文档，不改产品代码/测试/迁移，不合并/不 push。
- 2026-12-09：新增 §17「P8 组级发布单元：子批冒烟 + 累计候选 L3」，登记 P8-L 列表与预览 + P8-F 表单与基础资料 + P8-D 详情与确认合并发布单元的执行边界（三卡同分支串行、子批只做冒烟 + 定向验证、契约路径触发 all 时用合同定向 spec 集、组末在含 P6+P7+P8 累计代码的候选 SHA 上跑一次完整组级 L3、closeout 文档入候选、L3 后冻结、失败精准重跑/新 SHA 完整 L3、repeat5 不覆盖首次失败、主/目录分别记录）。只改文档，不改产品代码/测试/迁移，不合并/不 push。
- 2026-12-09：§17 增 17.5「P8 执行状态」——P8-L/F/D 实现完成、最终子批 HEAD `099e945f`；T18 L2（161/161）、T20/T22 复核与 T10/T14 设计审计通过；closeout docs 入候选后由 `master@d01b3505` 重建 `codex/p8-inbound-outbound-candidate` `--no-ff` 合并，在候选 SHA 上跑一次完整组级 L3，数字/证据只落 `.local`，通过后冻结、不追加提交。只改文档，不改产品代码/测试/迁移，不合并/不 push。
- 2026-12-09：新增 §18「设计理念审计（组级门禁）」，把用户确认的“参考图是参考不是像素标准、每个组级 L3 前做设计理念审计、三类判定、principle gap 阻断、禁止新 UI 库/像素返工”固化为所有 P 组/发布单元的执行规则，并登记 P7 补审、P8 先例、P9/P10 及后续组的适用方式。只改文档，不改产品代码/测试/迁移，不合并/不 push。
- 2026-12-11：新增 §21「P11 组级发布单元：子批冒烟 + 累计候选 L3」，登记资料与配置 MASTER-CONFIG-v1（P11-1 基础资料 + `/configuration` 壳与 058、P11-2 业务配置/字典、P11-3 条码目录）的执行边界：三卡同分支串行、子批只做冒烟 + 定向验证、`apps/web/config|pages|components` 触发 impact-map `all` 时用合同定向 spec 集、组末在含 **P6…P11** 累计代码 + 全部 closeout docs 的候选 SHA 上跑一次完整组级 L3、closeout 入候选、L3 后冻结、失败精准重跑/新 SHA 完整 L3、repeat5 不覆盖首次失败、主/目录分别记录、**唯一迁移 058**、**打印配置（B9）不在本批**。只改文档，不改产品代码/测试/迁移，不合并/不 push。

## 15. P6 组级发布单元：子批冒烟 + 累计候选 L3（2026-12-08 生效）

> 适用范围：P6-1…P6-5（库存三页、异常包台账、循环盘点列表/日程、循环盘点详情/读数、仓库/商品库存详情）。**P6 整体作为一个合并发布单元**，不按子批各自合并 master。本节只约束组级时机、候选冻结与失败重跑，不改变 §1–§12 的 L0/L1/L2/L3 定义、测试内容与覆盖、L2/L3 命令与判定。**P6 组级以本节为准；§15.2 第 2 条对 P6 取代「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

### 15.1 子批执行边界

1. P6 各子批（T2 实现、T3/T4 验证、T5/T6 评审）只跑**冒烟 + 定向验证**：`check:preflight` + `build` + 定向 API/单测 + `test:e2e:impact --base=origin/master` 受影响 spec + 独立验证/评审。
2. **禁止**在子批内跑完整 `npm run test` 或完整 `npm run test:e2e`；子批 L2 通过不等于组级 L3 通过，不得作为合并证据。
3. 子批若新增/改名 spec、目录或夹具，先同步 `tests/e2e/impact-map.json`；L1 无映射 fail closed，不得跳过或退回 smoke。
4. 子批的失败仍按 §6 冻结/分类/隔离并新 SHA；不得把子批失败留到组级 L3 才处理。

### 15.2 P6 合并候选与组级 L3

1. **候选 SHA**：所有 P6 子批完成后，取一个包含 **P6-1～P6-5 累计代码**的最新提交作为 P6 合并候选 SHA；候选必须包含全部子批最新 head，不得用某个子批的旧 SHA。
2. **closeout 文档入候选**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、页面计数/决策回写等收口文档，必须在候选 SHA 内提交；**L3 通过后不得再追加任何提交（含 docs）**。
3. **组级 L3 一次**：在候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、先清理端口与 `maozhi_test_*`）。任一失败即组级 L3 未通过。
4. **候选冻结**：组级 L3 启动后不再改候选 SHA；若发现必须改产品/测试/文档，停止本轮，按新 SHA 重做完整组级 L3。
5. **合并授权**：组级 L3 通过 ≠ FL 关闭 ≠ 可合并；合并仍需用户明确批准，队长不自行 merge/push，也不私自合并任一 P6 子批。

### 15.3 失败与重跑

1. **先冻结证据**：trace / error-context / 截图 / JSON 报告 / API 日志复制到 `.local/evidence/<轮次>/`（不进 Git），登记 `E2E_FLAKE_LEDGER` 与 `.local/` 测试台账；主/目录分别记录。
2. **分类**：产品 / 测试 / 环境 / 共享状态；归不进去写「不可归因」，不可归因不得合并。
3. **缩小复现**：单 spec → 单用例 → `--repeat-each=5`，保留同机/同数据集/同 worker 上下文；记录通过数（如 `6/10`）。
4. **repeat5 不覆盖首次失败**：即使隔离/重复通过，首次全量失败仍成立；不得据此关闭 FL、不得把组级 L3 改记为通过。
5. **精准重跑**：仅失败面用于定位；要重新宣称组级 L3 通过，必须修复落**新 SHA** 后重做**完整**组级 L3（完整 test + 完整 E2E 主/目录），不得只重跑失败 spec 或只跑影响面。
6. **禁止同 SHA 反复全量碰绿**：同 SHA 同条件只允许一次常规组级 L3；确需再跑必须有新提交或用户明确批准并登记原因。
7. **测试代码修改**：按 §10 证明旧写法稳定失败、说明复现率/回归/覆盖；与产品改动同等评审/登记；禁止 retries/sleep/fixme/放宽断言掩盖。

### 15.4 组级 L3 前检查清单

- [ ] 候选 SHA 包含 P6-1～P6-5 全部累计代码，且工作区干净
- [ ] closeout 文档（验收/台账/计划/产品状态/计数/决策）已在候选 SHA 内
- [ ] P6 子批均已完成 L1/定向验证/评审，没有留到组级 L3 的已知产品失败
- [ ] `impact-map` 已覆盖全部新增/改名 spec
- [ ] 4313/5176/4312/5175 无残留进程，`maozhi_test_*` 临时库已清理
- [ ] `retries=0`、`workers=1`；主/目录分别记录模板就绪
- [ ] 失败冻结路径与台账模板就绪；repeat5 记录模板就绪
- [ ] 组级 L3 通过后不再追加提交（含 docs）；合并等待用户明确批准

## 16. P7 组级发布单元：子批冒烟 + 累计候选 L3（2026-12-09 生效）

> 适用范围：P7-1 工作台 `/` + P7-2 数据看板 `/dashboard`。**P7 整体作为一个合并发布单元**，不按页各自合并 master。本节只约束组级时机、候选冻结与失败重跑，不改变 §1–§12 的 L0/L1/L2/L3 定义、测试内容与覆盖、L2/L3 命令与判定。**P7 组级以本节为准；§16.2 第 2 条对 P7 取代「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

### 16.1 子批执行边界

1. P7 各子批（T2/T3 实现、T4 独立验证、T5 评审）只跑**冒烟 + 定向验证**：`check:preflight` + `build` + 定向 API/单测 + `test:e2e:impact --base=origin/master` 受影响 spec + 独立验证/评审。
2. **禁止**在子批内跑完整 `npm run test` 或完整 `npm run test:e2e`；子批 L2 通过不等于组级 L3 通过，不得作为合并证据。
3. 子批若新增/改名 spec、目录或夹具，先同步 `tests/e2e/impact-map.json`；L1 无映射 fail closed，不得跳过或退回 smoke。
4. 子批的失败仍按 §6 冻结/分类/隔离并新 SHA；不得把子批失败留到组级 L3 才处理。

### 16.2 P7 合并候选与组级 L3

1. **候选 SHA**：P7-1/P7-2 完成后，由 `master@ab5fa4b3` 建候选分支 `--no-ff` 合并 `codex/p7-overview-pages`；候选必须包含两页最新 head + 全部 closeout docs，不得用某个子批的旧 SHA。
2. **closeout 文档入候选**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、页面计数/决策回写等收口文档，必须在候选 SHA 内提交；**L3 通过后不得再追加任何提交（含 docs）**。
3. **组级 L3 一次**：在候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、先清理端口与 `maozhi_test_*`）。任一失败即组级 L3 未通过。
4. **候选冻结**：组级 L3 启动后不再改候选 SHA；若发现必须改产品/测试/文档，停止本轮，按新 SHA 重做完整组级 L3。
5. **结果落点**：按 P7G-4，L3 执行数字、失败冻结与证据只落 `.local/p7-test-ledger.md` 与 `.local/evidence/p7-l3/`（不进 Git）；仓库内验收文档只登记口径与指针。
6. **合并授权**：组级 L3 通过 ≠ FL 关闭 ≠ 可合并；合并仍需用户明确批准，队长不自行 merge/push，也不私自合并任一 P7 子批。

### 16.3 失败与重跑

1. **先冻结证据**：trace / error-context / 截图 / JSON 报告 / API 日志复制到 `.local/evidence/<轮次>/`（不进 Git），登记 `E2E_FLAKE_LEDGER` 与 `.local/` 测试台账；主/目录分别记录。
2. **分类**：产品 / 测试 / 环境 / 共享状态；归不进去写「不可归因」，不可归因不得合并。
3. **缩小复现**：单 spec → 单用例 → `--repeat-each=5`，保留同机/同数据集/同 worker 上下文；记录通过数（如 `6/10`）。
4. **repeat5 不覆盖首次失败**：即使隔离/重复通过，首次全量失败仍成立；不得据此关闭 FL、不得把组级 L3 改记为通过。
5. **精准重跑**：仅失败面用于定位；要重新宣称组级 L3 通过，必须修复落**新 SHA** 后重做**完整**组级 L3（完整 test + 完整 E2E 主/目录），不得只重跑失败 spec 或只跑影响面。
6. **禁止同 SHA 反复全量碰绿**：同 SHA 同条件只允许一次常规组级 L3；确需再跑必须有新提交或用户明确批准并登记原因。
7. **测试代码修改**：按 §10 证明旧写法稳定失败、说明复现率/回归/覆盖；与产品改动同等评审/登记；禁止 retries/sleep/fixme/放宽断言掩盖。

### 16.4 组级 L3 前检查清单

- [ ] 候选 SHA 包含 P7-1/P7-2 全部累计代码与 closeout docs，且工作区干净
- [ ] P7 子批均已完成 L1/定向验证/评审，没有留到组级 L3 的已知产品失败
- [ ] `impact-map` 已覆盖全部新增/改名 spec
- [ ] 4313/5176/4312/5175 无残留进程，`maozhi_test_*` 临时库已清理
- [ ] `retries=0`、`workers=1`；主/目录分别记录模板就绪
- [ ] 失败冻结路径与台账模板就绪；repeat5 记录模板就绪
- [ ] 组级 L3 通过后不再追加提交（含 docs）；合并等待用户明确批准

## 17. P8 组级发布单元：子批冒烟 + 累计候选 L3（2026-12-09 生效）

> 适用范围：P8-L 列表与预览、P8-F 表单与基础资料、P8-D 详情与确认（合并发布单元）。**P8 整体作为一个合并发布单元**，不按卡各自合并 master。本节只约束组级时机、候选冻结与失败重跑，不改变 §1–§12 的 L0/L1/L2/L3 定义、测试内容与覆盖、L2/L3 命令与判定。**P8 组级以本节为准；§17.2 第 2 条对 P8 取代「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

### 17.1 子批执行边界

1. P8 各子批（实现、独立验证、评审）只跑**冒烟 + 定向验证**：`check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审。
2. **禁止**在子批内跑完整 `npm run test` 或完整 `npm run test:e2e`；子批 L2 通过不等于组级 L3 通过，不得作为合并证据。
3. **契约路径触发 all**：`packages/contracts/` 在 `tests/e2e/impact-map.json` 映射为 `all`；若 `test:e2e:impact --base=origin/master` 因此展开全量，子批改用任务合同列出的定向 spec 集（inbound/outbound/list/selection/columns/export/batch/detail/shipment）并在验证记录写明命令与清单；全量只留组级 L3，不得用「全量重跑」代替定向。`impact-map` 无映射仍 fail closed。
4. 子批若新增/改名 spec、目录或夹具，先同步 `tests/e2e/impact-map.json`。
5. 子批的失败仍按 §6 冻结/分类/隔离并新 SHA；不得把子批失败留到组级 L3 才处理。

### 17.2 P8 合并候选与组级 L3

1. **候选 SHA**：P8-L/F/D 完成后，由 `master@d01b3505` 建候选分支并 `--no-ff` 合并 `codex/p8-inbound-outbound`；候选必须包含 **P6+P7+P8 累计代码**、三卡最新 head 与全部 closeout docs，不得用某个子批的旧 SHA。
2. **closeout 文档入候选**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、页面计数/决策回写等收口文档，必须在候选 SHA 内提交；**L3 通过后不得再追加任何提交（含 docs）**。
3. **组级 L3 一次**：在候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、先清理 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即组级 L3 未通过。
4. **候选冻结**：组级 L3 启动后不再改候选 SHA；若发现必须改产品/测试/文档，停止本轮，按新 SHA 重做完整组级 L3。
5. **结果落点**：L3 执行数字、失败冻结与证据只落 `.local/p8-test-ledger.md` 与 `.local/evidence/p8-l3/`（不进 Git）；仓库内验收文档只登记口径与指针。
6. **合并授权**：组级 L3 通过 ≠ FL 关闭 ≠ 可合并；合并仍需用户明确批准，队长不自行 merge/push，也不私自合并任一 P8 子批。

### 17.3 失败与重跑

1. **先冻结证据**：trace / error-context / 截图 / JSON 报告 / API 日志复制到 `.local/evidence/<轮次>/`（不进 Git），登记 `E2E_FLAKE_LEDGER` 与 `.local/` 测试台账；主/目录分别记录。
2. **分类**：产品 / 测试 / 环境 / 共享状态；归不进去写「不可归因」，不可归因不得合并。
3. **缩小复现**：单 spec → 单用例 → `--repeat-each=5`，保留同机/同数据集/同 worker 上下文；记录通过数（如 `6/10`）。
4. **repeat5 不覆盖首次失败**：即使隔离/重复通过，首次全量失败仍成立；不得据此关闭 FL、不得把组级 L3 改记为通过。
5. **精准重跑**：仅失败面用于定位；要重新宣称组级 L3 通过，必须修复落**新 SHA** 后重做**完整**组级 L3（完整 test + 完整 E2E 主/目录），不得只重跑失败 spec 或只跑影响面。
6. **禁止同 SHA 反复全量碰绿**：同 SHA 同条件只允许一次常规组级 L3；确需再跑必须有新提交或用户明确批准并登记原因。
7. **测试代码修改**：按 §10 证明旧写法稳定失败、说明复现率/回归/覆盖；与产品改动同等评审/登记；禁止 retries/sleep/fixme/放宽断言掩盖。

### 17.4 组级 L3 前检查清单

- [ ] 候选 SHA 包含 P6+P7+P8 累计代码、三卡最新 head 与 closeout docs，且工作区干净
- [ ] closeout 文档（验收/台账/计划/产品状态/计数/决策）已在候选 SHA 内
- [ ] P8 三卡均已完成定向验证/评审，没有留到组级 L3 的已知产品失败
- [ ] `impact-map` 已覆盖全部新增/改名 spec；契约路径触发 all 的子批已用合同定向 spec 集并记录
- [ ] 4313/5176/4312/5175 无残留进程，`maozhi_test_*` 临时库已清理
- [ ] `retries=0`、`workers=1`；主/目录分别记录模板就绪
- [ ] 失败冻结路径与台账模板就绪；repeat5 记录模板就绪
- [ ] 组级 L3 通过后不再追加提交（含 docs）；合并等待用户明确批准

### 17.5 P8 执行状态（2026-12-09 T9）

- P8-L/F/D 实现完成（P8-L `eac4ad6c`、P8-F `ec43040b`、P8-D `eb011ac1`，加修复 `01454156`/`f3f340d8`/`33f1000b`/`0e297c79`/`e9a366a9`/`093d941c`/`099e945f`），最终子批 HEAD **`099e945f`**。
- 子批 L2 与评审：T18 独立验证 L2 pass（preflight/build exit 0、P8 API 5/5、合同 E2E 8/8、定向 44 spec **161/161** `retries=0`、1440/1280、计数 36/14/20/5）；T20/T22 复核 pass；T10/T14 设计理念审计 **PASS**（B1/B2/H1–H5 关闭，无 blocker/high/principle gap）。
- 候选：closeout docs 入 P8 分支 tip 后，由 `master@d01b3505` 重建 `codex/p8-inbound-outbound-candidate` 并 `--no-ff` 合并，候选含 **P6+P7+P8 累计代码 + docs**；在该 SHA 上跑一次完整组级 L3。执行数字、失败冻结与证据只落 `.local/p8-test-ledger.md` §L3 与 `.local/evidence/p8-l3/`；通过后候选冻结、不追加提交（含 docs）；未合并/未 push。**L3 通过 ≠ FL 关闭 ≠ 可合并。**
- **P8 第 4 次 L3（用户批准例外）**：R1/R2/R3 分别因测试漂移、owner 目录首屏共享状态、API 单测全局命名锁共享状态失败，均无新增产品缺陷；T23 隔离修复后用户明确批准以新 SHA 重建候选 R4 执行第 4 次完整 L3（超出每批 2 次默认预算，原因与批准已登记 `DECISION_LOG` P8C-9）。R4 失败不再自动第 5 次；数字/证据只落 `.local`。

## 18. 设计理念审计（组级门禁，2026-12-09 生效）

> 适用范围：所有 P 组/发布单元（含 P7 已合并页面补审、P8、P9、P10 及后续组）。**审计不是像素复刻**，不改变 §1–§12 的 L0/L1/L2/L3 定义、测试内容与覆盖；只决定“视觉与信息层级是否足以支撑组级 L3 与合并”。参考图只作设计理念参考，不作验收证据。

### 18.1 时点与责任

1. **组末、组级 L3 之前**完成；审计未关闭（principle gap 未修复且未获用户 residual 批准）不得进组级 L3/合并。
2. 由**非实现者**的独立验证/评审成员执行；实现者不得给自己签视觉通过。组级 L3 负责人负责确认审计报告存在、结论已处理。
3. 子批阶段可做增量视觉核查；正式审计以组末累计页面为准。纯文档/测试/无 UI 变更的批可记 N/A，但不得用 N/A 规避应有的 UI 审查。

### 18.2 参考图与三类判定

- **参考图不是像素稿**：允许因真实数据、业务规则、antd/ProComponents 约束产生的合理偏差；不要求逐像素、逐色值、逐间距一致。
- `aligned`：实现与参考图的设计意图一致。
- `acceptable deviation`：意图保留，但有业务/数据/antd/响应式理由；必须写“偏差、理由、影响、是否 residual”。
- `principle gap`：破坏工作流、信息层级或扫读性；必须写“破坏点、修复建议、阻断结论”。
- **只有 principle gap 阻断组级 L3/合并**；acceptable deviation 不阻断但必须记录。确因业务约束保留的 principle gap，须用户明确批准并登记 residual，否则不得放行。

### 18.3 审计维度清单

1. **工作清单扫读性**：高频字段/状态/时间/单号层级、信息密度、行高/列宽/分页、首屏能否回答“这单是什么、下一步做什么”。
2. **信息层级与主次操作**：页面标题/描述/主操作、每页最多 1 个 primary、危险动作不并排；详情唯一行动中心。
3. **工具栏/筛选/结果条/批量栏**：快捷条件、chips/清空、状态 tabs 计数、结果条替换、批量栏零位移、合计三处口径。
4. **快速预览 vs 详情分工**：预览只读、只导航、不写库存；完整详情承载确认/发货。
5. **表单分组/流程**：分组、行号、吸底合计、唯一主操作、行内校验、草稿/提交锁/未保存保护、提交前说明后果。
6. **详情渐进披露**：摘要→明细→证据/审计；危险动作进“更多”；历史/终态只读。
7. **组件语言**：antd/ProComponents/token；不出现另一套设计系统、裸色值、内部键/UUID/英文库值。
8. **1440/1280**：页面不横滚、表格内部横滚、关键列/状态/操作不被遮挡、双宽截图。
9. **空/错/加载/禁用/未知/无权限**：状态齐全，未知不补 0、不猜、给原因。
10. **文案/数字/日期/状态**：中文映射、吨四位/包整数、`YYYY-MM-DD HH:mm`、零「供应商」。
11. **可访问性**：键盘主流程、焦点环、Esc 关闭、Tooltip hover/focus、对比度。

### 18.4 证据与输出

- 审计报告：`.local/<组>-visual-audit.md`（不进 Git）；逐图/逐页矩阵含参考图路径、实现图路径、aligned/acceptable deviation/principle gap、证据与修复建议；按 blocker/high/medium/low 排序。
- 实现截图：`.local/evidence/<组>-visual/`，至少 1440/1280；关键态（空/错/加载/抽屉/弹窗/下拉/预览）另存。参考设计稿不得冒充实现。
- 仓库内验收文档只登记“审计结论 + 报告指针”；不得把参考图或审计报告当产品验收证据。
- P8 先例：`.local/p8-visual-audit.md`；T10 判定的 B1/B2/H1/H2 未关闭前 T9 不得进 L3。

### 18.5 与 L0–L3、合并的关系

- 审计**不替代** typecheck/build/单测/E2E，不改变 L0/L1/L2/L3 覆盖与命令；审计通过 ≠ 组级 L3 通过 ≠ 可合并。
- principle gap 修复后：落新 SHA，按受影响面跑验证，并**重审受影响页面**；组级 L3 后 UI 再改，按新 SHA 重做 L3 并重审，不得只重跑测试。
- 同组审计与 L3 的顺序：审计 → 修复/批准 residual → closeout docs 入候选 → 组级 L3；L3 后冻结。

### 18.6 过渡与回溯

- **P7 已合并页面**（工作台 `/`、数据看板 `/dashboard`）：2026-12-10 由 P9 T1 完成补审（`.local/p9-visual-audit.md`）：两页 aligned、无 principle gap、2 条 acceptable deviation 转后续 UI 清理；不回滚 P7 合并。
- **P8**：T10 首审 + T14 复审计 **PASS**；B1/B2/H1–H5 全部关闭，12 张参考图逐图 aligned/acceptable deviation，无 blocker/high/principle gap；acceptable deviation/residual 见 `P8_ACCEPTANCE` §4。
- **P9/P10 及后续**：每个 P 组/发布单元在组末 L3 前执行；P9 覆盖 6 张报表 + 对账单入口，P10 及以后同样适用。纯 UI 清理批也按本规则审受影响页。

### 18.7 禁止事项

- 为“像参考图”引入新 UI 库/字体、随意改设计系统、做像素级返工。
- 实现者自审自签、用测试断言替代视觉证据、用设计稿冒充实现、隐藏/裁剪不利截图。
- 以 acceptable deviation 为名保留破坏工作流/层级/扫读性的问题；principle gap 未修复且未获用户批准就进 L3/合并。

### 18.8 组级 L3 前检查清单

- [ ] 已确定本组参考图/参考页与实现截图清单（1440/1280 + 关键态）
- [ ] 审计由非实现者执行，报告 `.local/<组>-visual-audit.md` 存在
- [ ] 逐图/逐页矩阵覆盖工作清单/层级/密度/工具栏/结果条/批量/预览/表单/详情/组件/双宽/状态
- [ ] 所有 principle gap 已修复，或有用户明确批准的 residual 记录
- [ ] acceptable deviation 均写明理由与影响
- [ ] 审计结论已回写验收文档（只登记结论与指针）
- [ ] 修复后已重审受影响页；组级 L3 后不再追加 UI 提交（否则新 SHA 重做 L3）

## 19. P9 组级发布单元：子批冒烟 + 累计候选 L3（2026-12-10 生效）

> 适用范围：P9-1 出入库明细+收发存、P9-2 库存流水+库存库龄、P9-3 周转率+盘点差异，以及 `/statements` 独立保留。**P9 整体作为一个合并发布单元**，不按子批各自合并 master。本节只约束组级时机、候选冻结与失败重跑，不改变 §1–§12 的 L0/L1/L2/L3 定义、测试内容与覆盖、L2/L3 命令与判定。**P9 组级以本节为准；§19.2 第 2 条对 P9 取代「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

### 19.1 子批执行边界

1. P9 各子批（T2 API、T3/T4/T5 Web、T6 子批 L2、T7/T8 评审）只跑**冒烟 + 定向验证**：`check:preflight` + `build` + 定向 API/单测 + `test:e2e:impact --base=origin/master` 受影响 spec + 独立验证/评审。
2. **禁止**在子批内跑完整 `npm run test` 或完整 `npm run test:e2e`；子批 L2 通过不等于组级 L3 通过，不得作为合并证据。
3. **契约路径触发 all**：`packages/contracts/` 在 `tests/e2e/impact-map.json` 映射为 `all`；若 `test:e2e:impact --base=origin/master` 因此展开全量，子批改用任务合同列出的定向 spec 集（reports/report-*/stock-journal/sidebar-ia/web-exports/workbench-routing），并在验证记录写明命令与清单；全量只留组级 L3，不得用「全量重跑」代替定向。`impact-map` 无映射仍 fail closed。
4. 子批若新增/改名 spec、目录或夹具，先同步 `tests/e2e/impact-map.json`（含 `/reports/stock-summary`、`/reports/stock-ledger`、`/reports/count-variance`、`/reports/monthly` 重定向与 `/stock/journal` 退役的影响面）。
5. 子批的失败仍按 §6 冻结/分类/隔离并新 SHA；不得把子批失败留到组级 L3 才处理。

### 19.2 P9 合并候选与组级 L3

1. **候选 SHA**：P9-1/2/3 完成、T6/T7/T8 通过后，由 `master@60a55bc2` 建候选分支并 `--no-ff` 合并 `codex/p9-reports`；候选必须包含 **P6+P7+P8+P9 累计代码**、三子批最新 head、`/statements` 独立保留与全部 closeout docs，不得用某个子批的旧 SHA。
2. **closeout 文档入候选**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、页面计数/决策回写、P7 补审结论与六页审计指针等收口文档，必须在候选 SHA 内提交；**L3 通过后不得再追加任何提交（含 docs）**。
3. **组级 L3 一次**：在候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、先清理 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即组级 L3 未通过。
4. **候选冻结**：组级 L3 启动后不再改候选 SHA；若发现必须改产品/测试/文档，停止本轮，按新 SHA 重做完整组级 L3。
5. **结果落点**：L3 执行数字、失败冻结与证据只落 `.local/p9-test-ledger.md` 与 `.local/evidence/p9-l3/`（不进 Git）；仓库内验收文档只登记口径与指针。
6. **合并授权**：组级 L3 通过 ≠ FL 关闭 ≠ 可合并；合并仍需用户明确批准，队长不自行 merge/push，也不私自合并/push 任一 P9 子批或候选。

### 19.3 失败与重跑

1. **先冻结证据**：trace / error-context / 截图 / JSON 报告 / API 日志复制到 `.local/evidence/<轮次>/`（不进 Git），登记 `E2E_FLAKE_LEDGER` 与 `.local/` 测试台账；主/目录分别记录。
2. **分类**：产品 / 测试 / 环境 / 共享状态；归不进去写「不可归因」，不可归因不得合并。
3. **缩小复现**：单 spec → 单用例 → `--repeat-each=5`，保留同机/同数据集/同 worker 上下文；记录通过数（如 `6/10`）。
4. **repeat5 不覆盖首次失败**：即使隔离/重复通过，首次全量失败仍成立；不得据此关闭 FL、不得把组级 L3 改记为通过。
5. **精准重跑**：仅失败面用于定位；要重新宣称组级 L3 通过，必须修复落**新 SHA** 后重做**完整**组级 L3（完整 test + 完整 E2E 主/目录），不得只重跑失败 spec 或只跑影响面。
6. **禁止同 SHA 反复全量碰绿**：同 SHA 同条件只允许一次常规组级 L3；确需再跑必须有新提交或用户明确批准并登记原因；每批默认最多 2 次，第 3 次须队长/用户批准。
7. **测试代码修改**：按 §10 证明旧写法稳定失败、说明复现率/回归/覆盖；与产品改动同等评审/登记；禁止 retries/sleep/fixme/放宽断言掩盖。

### 19.4 组级 L3 前检查清单

- [ ] 候选 SHA 包含 P6+P7+P8+P9 累计代码、三子批最新 head、`/statements` 独立保留与 closeout docs，且工作区干净
- [ ] 计数实测 38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7；侧栏报表组顺序与对账单第 7 项正确
- [ ] `routes.ts` 无 `/stock/journal` 页面路由；`/reports/monthly` 仅隐藏重定向；旧链接/内部入口全部指向新路由
- [ ] P9 六页设计理念审计已完成且无未关闭 principle gap（`.local/p9-visual-audit.md` 含 P7 补审 + 六页审计）
- [ ] P7 工作台/看板补审结论已登记；acceptable deviation 已写理由/影响，不回滚 P7
- [ ] P9 子批均已完成 L1/定向验证/评审，没有留到组级 L3 的已知产品失败
- [ ] `impact-map` 已覆盖全部新增/改名 spec；契约路径触发 all 的子批已用合同定向 spec 集并记录
- [ ] 4313/5176/4312/5175 无残留进程，`maozhi_test_*` 临时库已清理
- [ ] `retries=0`、`workers=1`；主/目录分别记录模板就绪
- [ ] 失败冻结路径与台账模板就绪；repeat5 记录模板就绪
- [ ] 组级 L3 通过后不再追加提交（含 docs）；合并等待用户明确批准

### 19.5 P9 执行状态（2026-12-10 T22）

- P9 六报表 + `/statements` 独立保留实现完成；工作区 `.local/p9-work` / 分支 `codex/p9-reports`，最终子批 HEAD `5c20918c`；T6/T12 子批 L2 与 F1 复核、T7/T16 后端评审、T8/T14/T18 Web 与六页设计审计均通过。实测候选 **38 path / 14 hideInMenu / 22 侧栏 / 7 报表**；迁移 114（最新 057）与 master 零 diff；无库存/对账写链、无权限点、无新 UI/图表库。
- 候选 `codex/p9-candidate` 从 `master@60a55bc2` `--no-ff` 合并 `codex/p9-reports`（`acaf7d96`）+ closeout docs（`5fafba67`）+ T19 impact-map（`7d3eaa06`）+ T21 测试 drift（`95d3c80e`）；候选工作区干净。组级 L3：**R1 `5fafba67` 未通过**（impact-map 缺 2 spec，测试侧）；**R2 `7d3eaa06` 未通过**（单测 1034/1034 通过；E2E 主 546/558、目录 19/20；7 条确定性测试 drift + FL-09/11/13 同族/共享状态/catalog teardown，无新增产品缺陷）。T21 修 drift + variance 隔离后，**用户批准 A 执行第 3 次完整 L3（预算例外，P9R-14）**。
- R3 在含 T21 的新候选 SHA 上按 §19.2 执行一次完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别、`retries=0`、`workers=1`、独立临时库）；数字/失败冻结/证据只落 `.local/p9-test-ledger.md` 与 `.local/evidence/p9-l3-r3/`（不进 Git）。R3 若仅剩 FL-09/11/13 与 catalog teardown 既有例外，按用户 A 记原始数字、**不写全绿、不关 FL**，候选可冻结交付；新增产品/确定性缺陷则停止报告；不再自动第 4 次。
- P7 工作台/看板补审保持 **aligned / 无 principle gap / 2 条 acceptable deviation**（不回滚 P7）；P9 六页审计 **PASS**（principle gap 0，无 blocker/high/medium；N-05/N-06 为 low acceptable deviation，见 `P9_ACCEPTANCE` §5）。
- **候选冻结、未合并/未 push**；L3 后不追加提交（含 docs）；合并与预览需用户明确批准；**L3 通过 ≠ FL 关闭 ≠ 可合并；既有例外接受 ≠ FL 关闭**。

## 20. P10 组级发布单元：子批冒烟 + 累计候选 L3（2026-12-10 生效）

> 适用范围：P10 **列表默认视图 LIST-DEFAULT-VIEW**（每用户/每页最多一个显式默认视图，覆盖 `/inbound`、`/outbound`、`/audit`、`/stock/query` 与 6 张报表共 10 页）。**P10 整体作为一个合并发布单元**，不按子批各自合并 master。本节只约束组级时机、候选冻结与失败重跑，不改变 §1–§12 的 L0/L1/L2/L3 定义、测试内容与覆盖、L2/L3 命令与判定。**P10 组级以本节为准；§20.2 第 2 条对 P10 取代「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

### 20.1 子批执行边界

1. P10 子批（P10-1 公共能力、P10-2 10 页接入、P10-3 测试同步 + 设计审计）只跑**冒烟 + 定向验证**：`check:preflight` + `build` + 定向单测 + `test:e2e:impact --base=origin/master` 受影响 spec + 独立验证/评审。
2. **禁止**在子批内跑完整 `npm run test` 或完整 `npm run test:e2e`；子批 L2 通过不等于组级 L3 通过，不得作为合并证据。
3. **契约路径触发 all**：P10 预期不改 `packages/contracts/`；若因其它路径使 impact-map 展开全量，子批改用任务合同列出的定向 spec 集（`list-default-view`（新增）、`inbound-list-toolbar`、`document-list-filters`、`audit-page`、`web-list-preferences`、`b6b-preferences`、`b6i4-resize-lifecycle`、`list-ux-a-*`、`reports-details`/`reports-stock-summary`/`reports-ledger`/`reports-aging`/`reports-turnover`/`reports-count-variance`、`sidebar-ia`）并写明命令与清单；全量只留组级 L3，不得用「全量重跑」代替定向。`impact-map` 无映射仍 fail closed。
4. **spec 同步先行**：P10 改菜单文案（内置项「默认视图」→「全部」）、新增菜单动作、新增 `default` 本地 key；`inbound-list-toolbar`、`document-list-filters`、`audit-page`、`web-list-preferences`、`b6i4-resize-lifecycle`、`b6b-preferences` 等既有断言必须按新规格同步，**不得删断言、放宽阈值、加 retries/sleep/fixme**；新增 `tests/e2e/list-default-view.spec.ts` 时先同步 `tests/e2e/impact-map.json`。
5. 子批失败仍按 §6 冻结/分类/隔离并落新 SHA；不得把子批失败留到组级 L3 才处理。

### 20.2 P10 合并候选与组级 L3

1. **候选 SHA**：P10-1/2/3 完成、独立验证/评审与设计理念审计通过后，由基线（默认 `master 6ade9c3b`，P9 已合并；队长可按用户最新口径指定）建候选分支 `--no-ff` 合并 `codex/p10-list-default-view`；候选必须包含 **P6+P7+P8+P9+P10 累计代码 + 全部 closeout docs**，不得用某个子批的旧 SHA。
2. **closeout 文档入候选**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`PAGE_INVENTORY`/页面计数、`DECISION_LOG` 回写、设计审计结论与指针，必须在候选 SHA 内提交；**L3 通过后不得再追加任何提交（含 docs）**。
3. **组级 L3 一次**：在候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、先清理 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即组级 L3 未通过。
4. **候选冻结**：组级 L3 启动后不再改候选 SHA；若必须改产品/测试/文档，停止本轮，按新 SHA 重做完整组级 L3。
5. **结果落点**：L3 执行数字、失败冻结与证据只落 `.local/p10-test-ledger.md` 与 `.local/evidence/p10-l3/`（不进 Git）；仓库内验收文档只登记口径与指针。
6. **合并授权**：组级 L3 通过 ≠ FL 关闭 ≠ 可合并；合并仍需用户明确批准，队长不自行 merge/push，也不私自合并/push 任一 P10 子批或候选。

### 20.3 失败与重跑

1. **先冻结证据**：trace / error-context / 截图 / JSON 报告 / API 日志复制到 `.local/evidence/p10-l3/<轮次>/`（不进 Git），登记 `E2E_FLAKE_LEDGER` 与 `.local/` 测试台账；主/目录分别记录。
2. **分类**：产品 / 测试 / 环境 / 共享状态；归不进去写「不可归因」，不可归因不得合并。
3. **缩小复现**：单 spec → 单用例 → `--repeat-each=5`，保留同机/同数据集/同 worker 上下文；记录通过数（如 `6/10`）。
4. **repeat5 不覆盖首次失败**：即使隔离/重复通过，首次全量失败仍成立；不得据此关闭 FL、不得把组级 L3 改记为通过。
5. **精准重跑**：仅失败面用于定位；要重新宣称组级 L3 通过，必须修复落**新 SHA** 后重做**完整**组级 L3（完整 test + 完整 E2E 主/目录），不得只重跑失败 spec 或只跑影响面。
6. **禁止同 SHA 反复全量碰绿**：同 SHA 同条件只允许一次常规组级 L3；确需再跑必须有新提交或用户明确批准并登记原因；每批默认最多 2 次，第 3 次须队长/用户批准。
7. **测试代码修改**：按 §10 证明旧写法稳定失败、说明复现率/回归/覆盖；与产品改动同等评审/登记；禁止 retries/sleep/fixme/放宽断言掩盖。

### 20.4 组级 L3 前检查清单

- [ ] 候选 SHA 包含 P6+P7+P8+P9+P10 累计代码、三子批最新 head 与 closeout docs，且工作区干净
- [ ] 计数实测 **38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7**；`routes.ts`/`sidebar-menu` 零 diff
- [ ] `apps/api`、`packages/contracts`、`apps/api/migrations` 零 diff（迁移 114/最新 057）；无新权限点/写链
- [ ] 10 页默认视图入口/顶部条/失效提示齐备；`/stock`、`/stock/as-of`、`/statements`、`/stocktakes`、`/cycle-counts`、`/exceptions` 未被误加视图入口
- [ ] 现有保存视图 spec 已按新文案/存储同步（未删断言/未放宽）；新增 `list-default-view` spec 已入 `impact-map`
- [ ] P10 设计理念审计已完成且无未关闭 principle gap（`.local/p10-visual-audit.md`，非实现者执行，1440/1280 + 关键态）
- [ ] 子批均已完成 L1/定向验证/评审，没有留到组级 L3 的已知产品失败
- [ ] 4313/5176/4312/5175 无残留进程，`maozhi_test_*` 临时库已清理；`retries=0`、`workers=1`
- [ ] 失败冻结路径与台账模板就绪；repeat5 记录模板就绪
- [ ] 组级 L3 通过后不再追加提交（含 docs）；合并等待用户明确批准

### 20.5 P10 执行状态（2026-12-11 T5 收口）

- **requirements 门禁（T1 `4401a424`）**：`.local/p10-work` / 分支 `codex/p10-list-default-view` 从 `master 6ade9c3b` 新建；基线实测 38 path / 14 hideInMenu / 侧栏 22 / 报表分析 7、迁移 114（最新 057）。
- **覆盖 10 页**：`/inbound`、`/outbound`、`/audit`、`/stock/query`、`/reports/details`、`/reports/stock-summary`、`/reports/stock-ledger`、`/reports/aging`、`/reports/turnover`、`/reports/count-variance`；其余页面当前不渲染保存视图入口，P10 不新增入口。
- **实现与评审**：P10-1 公共能力 `cbb23e4b`；T3 独立 L2 首轮未通过（默认视图隐藏列被 ProTable 初始化回显覆盖，13→14）→ T6 修复 `5c32f6db`（onChange 初始化回显守卫）；T7 独立 L2 **pass**（preflight/build 0、定向 16/16、impact-map 18/18、探针）；T4 评审 needs_revision（F-01/F-02 medium、F-03/F-04 low）→ T8 修复 `a76706a6`/`fed6039f`（docs `a7167078`）→ T9 复评 **pass**（独立 15/15 + 探针）。最终子批 HEAD **`a7167078`**。
- **设计审计**：T4 首审 + T9 复评，10 页 **aligned**、principle gap 0、无 blocker/high/medium；acceptable deviation/规格澄清见 `.local/p10-visual-audit.md` §4、`P10_ACCEPTANCE` §5。T9-01（规格 §5.3/§6.3 前 200 窗口措辞）已按实现口径改文档（未改代码）；T9-02/03/04 为 low residual。
- **候选与不变量**：`codex/p10-candidate` = `master 6ade9c3b` + `--no-ff` 合并 `a7167078` + closeout docs；实测 **38/14/22/7**、迁移 **114（最新 057）**、`apps/api`/`packages/contracts`/`apps/api/migrations` 与 `routes.ts`/`sidebar-menu` 零 diff、无新依赖/权限/写链。
- **L3**：R1（`a26de3dd`）**未通过**：完整单测 1034/1034；E2E 主 570 passed / 3 failed / 0 flaky、目录 20/20；失败 = 1 条 `list-default-view.spec.ts:385` 共享状态测试漂移（T10 `15b0a339` 修复，FL-22 关闭）+ 2 条既有 FL-09（54/52 ms）。R2 候选 = `a26de3dd` + `--no-ff` 合并 `15b0a339` + closeout docs；在最终候选 SHA 上执行**第 2 次**完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库）；数字/证据只落 `.local/p10-test-ledger.md` 与 `.local/evidence/p10-l3/`；若仅剩 FL-09 既有例外，按既有例外记原始数字、不写全绿、不关 FL，并报用户决定；**不再自动第 3 次**；**候选冻结、L3 后不追加提交（含 docs）、不合并/不 push**；**L3 通过 ≠ FL 关闭 ≠ 可合并**。

## 21. P11 组级发布单元：子批冒烟 + 累计候选 L3（2026-12-11 生效）

> 适用范围：P11 **资料与配置 MASTER-CONFIG-v1**（P11-1 分组 + 基础资料 + `/configuration` 壳与 058；P11-2 业务配置/业务字典/字段配置/编号规则；P11-3 条码目录查询优先 + 管理目录）。**P11 整体作为一个合并发布单元**，不按子批各自合并 master。本节只约束组级时机、候选冻结与失败重跑，不改变 §1–§12 的 L0/L1/L2/L3 定义、测试内容与覆盖、L2/L3 命令与判定。**P11 组级以本节为准；§21.2 第 2 条对 P11 取代「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

### 21.1 子批执行边界

1. P11 子批（P11-1/2/3 各按「实现 → 独立验证 → 评审」）只跑**冒烟 + 定向验证**：`check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审。
2. **禁止**在子批内跑完整 `npm run test` 或完整 `npm run test:e2e`；子批 L2 通过不等于组级 L3 通过，不得作为合并证据。
3. **impact-map 必然展开 `all`**：P11 修改 `apps/web/config/`、`apps/web/src/pages/`、`apps/web/src/components/`（均为 `all`），子批改用任务合同列出的定向 spec 集（`master-b6a`、`master-search*`、`master-first-page`、`master-option-columns`、`master-numbering`、`master-import`、`master-dropdown`、`form-dropdowns`、`product-batches`、`product-code-hidden`、`owner-filter`、`p5-3-owner-capability-catalog`、`custom-fields`/`custom-field-search`/`custom-field-values`、`numbering`/`retry-numbering`、`catalog-*`、`sidebar-ia`、`hover-tooltip`）并在验证记录写明命令与清单；全量只留组级 L3；`impact-map` 无映射仍 fail closed。
4. **spec 同步先行**：`sidebar-ia`（22 项含 `/configuration`、不含独立「单据编号配置」；39 path / 15 hide 断言）、`master-*`、`product-batches`（页面级 Segmented → 行内抽屉）、`custom-fields`（页签迁到 `/configuration?tab=fields`）、`numbering`（旧 URL 重定向、新页签）、`catalog-*`（首屏顺序 + `?manage=1`）必须按新规格同步，**不得删断言、放宽阈值、加 retries/sleep/fixme**；新增 spec 先同步 `tests/e2e/impact-map.json`。
5. 子批失败仍按 §6 冻结/分类/隔离并落新 SHA；不得把子批失败留到组级 L3 才处理。
6. **迁移相关（P11-1）**：058 up/down/再 up 演练、旧库（未应用 058）字典接口 409、商品表单降级、导入 kind 扩展的预览/确认路径与零业务写入，必须在子批 L2 验证并登记。

### 21.2 P11 合并候选与组级 L3

1. **候选 SHA**：三卡完成、独立验证/评审与设计理念审计通过后，由基线（默认 `master 51fee3fa`，P10 已合并；队长可按用户最新口径指定）建候选分支 `--no-ff` 合并 `codex/p11-master-config`；候选必须包含 **P6+P7+P8+P9+P10+P11 累计代码 + 全部 closeout docs**，不得用某个子批的旧 SHA。
2. **closeout 文档入候选**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`PAGE_INVENTORY`/页面计数、`DECISION_LOG` 回写、设计审计结论与指针，必须在候选 SHA 内提交；**L3 通过后不得再追加任何提交（含 docs）**。
3. **组级 L3 一次**：在候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、先清 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即组级 L3 未通过。
4. **候选冻结**：组级 L3 启动后不再改候选 SHA；若必须改产品/测试/文档，停止本轮，按新 SHA 重做完整组级 L3。
5. **结果落点**：L3 执行数字、失败冻结与证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3/`（不进 Git）；仓库内验收文档只登记口径与指针。
6. **合并授权**：组级 L3 通过 ≠ FL 关闭 ≠ 可合并；合并仍需用户明确批准，队长不自行 merge/push，也不私自合并/push 任一 P11 子批或候选。

### 21.3 失败与重跑

1. **先冻结证据**：trace / error-context / 截图 / JSON 报告 / API 日志复制到 `.local/evidence/p11-l3/<轮次>/`（不进 Git），登记 `E2E_FLAKE_LEDGER` 与 `.local/p11-test-ledger.md`；主/目录分别记录。
2. **分类**：产品 / 测试 / 环境 / 共享状态；归不进去写「不可归因」，不可归因不得合并。
3. **缩小复现**：单 spec → 单用例 → `--repeat-each=5`，保留同机/同数据集/同 worker 上下文；记录通过数（如 `6/10`）。
4. **repeat5 不覆盖首次失败**：即使隔离/重复通过，首次全量失败仍成立；不得据此关闭 FL、不得把组级 L3 改记为通过。
5. **精准重跑**：仅失败面用于定位；要重新宣称组级 L3 通过，必须修复落**新 SHA** 后重做**完整**组级 L3（完整 test + 完整 E2E 主/目录），不得只重跑失败 spec 或只跑影响面。
6. **禁止同 SHA 反复全量碰绿**：同 SHA 同条件只允许一次常规组级 L3；确需再跑必须有新提交或用户明确批准并登记原因；每批默认最多 2 次，第 3 次须队长/用户批准。
7. **测试代码修改**：按 §10 证明旧写法稳定失败、说明复现率/回归/覆盖；与产品改动同等评审/登记；禁止 retries/sleep/fixme/放宽断言掩盖。

### 21.4 组级 L3 前检查清单

- [x] 候选 SHA 包含 P6+P7+P8+P9+P10+P11 累计代码、T11 与全部 closeout docs，且工作区干净（`codex/p11-candidate-r2` = `master 51fee3fa` + `--no-ff` 合并 `a261d599`/`0b2e41ce` + closeout docs）
- [x] 计数实测 **39 path / 15 hideInMenu / 侧栏 22 / 报表分析 7**（业务页 37 = 22 侧栏 + 2 页头 + 13 隐藏）；`sidebar-ia` 断言已同步
- [x] 迁移实测 **116 个文件（58 组）、最新 058**（原写 115 为计数口径笔误，按实测回写）；058 up/down/再 up 演练通过；旧库降级（字典 409 / 商品表单自由文本 / 导入 kind 未扩展）已验证；P12 文档已改 059
- [x] 「资料与配置」3 项（基础资料/业务配置/条码目录），无第三级菜单；**无 `/print-config` 路由/侧栏/API/表/占位页**（全仓 0 命中）
- [x] 基础资料 6 页签、字段配置已迁出、商品/批次无页面级切换、页签计数/搜索/质量/导入导出/引用摘要齐备；旧 `?tab=custom-fields` 与 `/system/document-numbering` 重定向不 404
- [x] 业务配置 3 页签、字典 4 类（无删除、停用引用、使用次数）、商品校验与历史豁免、存量映射不自动合并、编号只读
- [x] 条码目录首屏查询优先、`?manage=1` 管理目录、权限不收紧不新增、候选期扫码仍用当前版本、不逐条改库存
- [x] `apps/api` 只增读接口与字典/映射/导入写接口；无库存/单据/审计/条码发布/编号发号写链变化；无新角色/权限点
- [x] P11 设计理念审计已完成且无未关闭 principle gap（`.local/p11-visual-audit.md`，非实现者执行，1440/1280 + 关键态；aligned、principle gap 0）
- [x] 子批均已完成 L1/定向验证/评审，没有留到组级 L3 的已知产品失败（T6 L2 失败项已由 T9 修复、T10 复验 pass）
- [x] 4313/5176/4312/5175 无残留进程，`maozhi_test_*` 临时库已清理；`retries=0`、`workers=1`
- [x] 失败冻结路径与台账模板就绪；repeat5 记录模板就绪
- [ ] 组级 L3 通过后不再追加提交（含 docs）；合并等待用户明确批准

### 21.5 P11 执行状态（2026-12-11 T1/T8）

- **requirements 门禁（T1 `5ab553ca`）**：`.local/p11-work` / 分支 `codex/p11-master-config` 从 `master 51fee3fa` 新建；基线实测 **38 path / 14 hideInMenu / 侧栏 22（2/2/6/7/3/2）/ 报表分析 7**、迁移 **114（最新 057）**；主工作区未改。
- **规格落点**：`DECISION_LOG` P11-1…P11-22、`MASTER_CONFIG_TEAM_ALIGNMENT` §6、`MASTER_DATA_SPEC` §15、`CATALOG_PAGE_SPEC` §18、`NUMBERING_SPEC` §7、`WEB_UX_SPEC` §14.16、`PAGE_REDESIGN_SPEC`「资料与配置 P11 最终态」、`IMPLEMENTATION_PLAN`「P11 资料与配置」、`PAGE_INVENTORY` P11 注/行 39、`P11_ACCEPTANCE`。
- **实现与验证（T8/T12，2026-12-11）**：P11-1/2 后端 `863bb8da`、Web `cdee09a4`、P11-3 条码 `95ef8348`、修复 `4647f177`、T11 `a261d599`；T6 独立 L2 首轮未通过（F-01 high 车辆导出遮蔽、F-02/F-03 medium quality/cf 导出、F-04…F-06 low），T9 修复后 **T10 复验 pass**（主套件 14 spec **65/65**、P11 API **10/10**、preflight/build/typecheck 0）；**T7 Web/UX 评审 pass + 设计审计 aligned**（principle gap 0，2 acceptable deviation、4 low F-01…F-04）。R1 候选 `ed308695` 完整 L3 **未通过**：单测 1043/1044（`migration-chain.test.ts` 写死 4 次 down，P11 新增 058 后未回退 054；确定性测试 drift），E2E 主 325/582、目录 21/22（R1 worktree node_modules junction 破坏 Umi MFSU → `render is not a function`；同 SHA 真实 node_modules 下 `accounts` 2/2、`catalog-handoff` 1/1 通过 → **环境归因**）。T11 `a261d599` 仅补 `migration-chain.test.ts` 的 058 down（隔离 2/2、受影响链 8/8）。
- **候选与冻结**：`codex/p11-candidate-r2` = `master 51fee3fa` + `--no-ff` 合并 `codex/p11-master-config@a261d599`（`0b2e41ce`）+ closeout docs；实测 **39/15/22/7**、迁移 **116 个文件（最新 058）**、B9 零实现。R2 在 `.local/p11-work` **真实 node_modules**（无 junction、清旧 MFSU cache）执行**第 2 次也是最后一次**完整 test + 完整 E2E（主/目录分别、`retries=0`、`workers=1`、独立临时库）；先复制失败附件再隔离；数字/证据只落 `.local/p11-test-ledger.md` 与 `.local/evidence/p11-l3-r2/`（不进 Git）；**候选冻结、L3 后不追加提交（含 docs）、不合并/不 push**；不再自动第 3 次。

## 22. P12 组级发布单元：子批冒烟 + 累计候选 L3（2026-12-11 生效）

> 适用范围：P12 **系统管理 / 账号身份 / Web 壳**（P12-1 账号身份后端 + P12-2 系统管理 IA + P12-3 系统维护 4 tabs + P12-6 Web 壳累计）。**P12 整体作为一个合并发布单元**，不按子批各自合并 master。**P12-4 小程序端侧、P12-5 PDA 端侧冻结，不在本批；B9 打印配置排除。** 本节只约束组级时机、候选冻结与失败重跑，不改变 §1–§12 的 L0/L1/L2/L3 定义、测试内容与覆盖。**P12 组级以本节为准；§22.2 第 2 条对 P12 取代「L3 后只允许 docs 变化」——closeout 文档必须先入候选 SHA，组级 L3 通过后不得再追加任何提交（含 docs）。**

### 22.1 子批执行边界

1. P12 子批（P12-1/2/3/6 各按「实现 → 独立验证 → 评审」）只跑**冒烟 + 定向验证**：`check:preflight` + `build` + 定向 API/单测 + 定向 E2E + 独立验证/评审。
2. **禁止**在子批内跑完整 `npm run test` 或完整 `npm run test:e2e`；子批 L2 通过不等于组级 L3 通过，不得作为合并证据。
3. **impact-map 可能展开 `all`**：P12 修改 `apps/web/config/`、`apps/web/src/pages/`、`apps/web/src/components/`（均为 `all`），子批改用任务合同列出的定向 spec 集（`accounts`、`audit-*`、`maintenance`/`maintenance-restore`、`sidebar-ia`、`app-header*`、`header-control-states`、`hover-tooltip` 等）并在验证记录写明命令与清单；全量只留组级 L3；`impact-map` 无映射仍 fail closed。
4. **spec 同步先行**：`sidebar-ia`（23 项含 `/system/accounts`、系统管理 3 项、40/15 断言）、`accounts`（独立页/绑定列/解绑）、`audit-*`（分类/7 天）、`maintenance`/`maintenance-restore`（4 tabs/URL/默认/高级）、`app-header*`/`header-control-states`（环境 chip/角色/面包屑）、`hover-tooltip`（折叠浮层）必须按新规格同步，**不得删断言、放宽阈值、加 retries/sleep/fixme**；新增 spec 先同步 `tests/e2e/impact-map.json`。
5. 子批失败仍按 §6 冻结/分类/隔离并落新 SHA；不得把子批失败留到组级 L3 才处理。
6. **迁移相关（P12-1）**：059 up/down/再 up、up 表已存在拒绝、down 有绑定行拒绝、旧库（未应用 059）账号列表 `miniappAvailable:false` 与 reset/unbind/miniapp 409 `SCHEMA_NOT_MIGRATED`、所有“最新迁移”链测试同步，必须在子批 L2 验证并登记。
7. **冻结项不得进入候选**：P12-4/P12-5 端侧代码、Room schema、`wx.login`/静默登录/我的页/隐私文案、PDA 7 天/401 延迟/队列恢复、B9 `/print-config` 一律零改动；子批验证不得以“端侧未实现”作为失败或豁免。

### 22.2 P12 合并候选与组级 L3

1. **候选 SHA**：P12-1/2/3/6 完成、独立验证/评审与设计理念审计通过后，由基线（默认 `master 2cd9ae8c`，P11 已合并）建候选分支 `--no-ff` 合并 `codex/p12-system-mgmt`；候选必须包含 **P6+P7+P8+P9+P10+P11+P12 累计代码 + 全部 closeout docs**，不得用某个子批的旧 SHA。
2. **closeout 文档入候选**：验收记录、测试台账、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`PAGE_INVENTORY`/页面计数、`DECISION_LOG` 回写、设计审计结论与指针，必须在候选 SHA 内提交；**L3 通过后不得再追加任何提交（含 docs）**。
3. **组级 L3 一次**：在候选 SHA 上跑一次完整 `npm run test` + 一次完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库、先清 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即组级 L3 未通过。
4. **候选冻结**：组级 L3 启动后不再改候选 SHA；若必须改产品/测试/文档，停止本轮，按新 SHA 重做完整组级 L3。
5. **结果落点**：L3 执行数字、失败冻结与证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3/`（不进 Git）；仓库内验收文档只登记口径与指针。
6. **合并授权**：组级 L3 通过 ≠ FL 关闭 ≠ 可合并；合并仍需用户明确批准，队长不自行 merge/push，也不私自合并/push 任一 P12 子批或候选。

### 22.3 失败与重跑

1. **先冻结证据**：trace / error-context / 截图 / JSON 报告 / API 日志复制到 `.local/evidence/p12-l3/<轮次>/`（不进 Git），登记 `E2E_FLAKE_LEDGER` 与 `.local/p12-test-ledger.md`；主/目录分别记录。
2. **分类**：产品 / 测试 / 环境 / 共享状态；归不进去写「不可归因」，不可归因不得合并。
3. **缩小复现**：单 spec → 单用例 → `--repeat-each=5`，保留同机/同数据集/同 worker 上下文；记录通过数（如 `6/10`）。
4. **repeat5 不覆盖首次失败**：即使隔离/重复通过，首次全量失败仍成立；不得据此关闭 FL、不得把组级 L3 改记为通过。
5. **精准重跑**：仅失败面用于定位；要重新宣称组级 L3 通过，必须修复落**新 SHA** 后重做**完整**组级 L3（完整 test + 完整 E2E 主/目录），不得只重跑失败 spec 或只跑影响面。
6. **禁止同 SHA 反复全量碰绿**：同 SHA 同条件只允许一次常规组级 L3；确需再跑必须有新提交或用户明确批准并登记原因；每批默认最多 2 次，第 3 次须队长/用户批准。
7. **测试代码修改**：按 §10 证明旧写法稳定失败、说明复现率/回归/覆盖；与产品改动同等评审/登记；禁止 retries/sleep/fixme/放宽断言掩盖。

### 22.4 组级 L3 前检查清单

- [ ] 候选 SHA 包含 P6+P7+P8+P9+P10+P11+P12 累计代码、验证/评审修复与全部 closeout docs，且工作区干净
- [ ] 计数实测 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表分析 7**（业务页 38 = 23 侧栏 + 2 页头 + 13 隐藏）；`sidebar-ia` 断言已同步
- [ ] 迁移实测 **118 个文件（59 组）、最新 059**；059 up/down/再 up 演练通过；旧库降级（账号列表 `miniappAvailable:false`、reset/unbind/miniapp 409）已验证
- [ ] 系统管理 3 项（操作记录/账号管理/系统维护）；`/system/accounts` 直达/收藏/刷新；`?tab=accounts`/`?tab=bucket-switch` 重定向不 404
- [ ] 系统维护 4 tabs、默认健康、URL 深链；高级库存切换默认折叠、仅 admin、现有前置条件不放宽
- [ ] Web 壳 208 六组当前组展开、64 六个分组图标 + hover/focus/click/键盘/触摸浮层；环境 chip 在 topbar；面包屑带组；operator 系统管理只有操作记录
- [ ] P12-1 会话 TTL（web/miniapp 8h、pda 30d 预留）、disabled/epoch、绑定/冲突/重置解绑、队列异账号 409、审计、旧库 409 已验证
- [ ] 「账号管理/系统维护」无 operator 死入口；操作记录分类/7 天/导出可用；不新增权限点/角色
- [ ] **P12-4/P12-5 端侧零改动、B9 `/print-config` 零实现**（路由/侧栏/API/表/占位页全仓 0 命中）
- [ ] 不改库存/单据/审计写链、库存切换业务口径/API/写链、报表组；不引入新 UI 库/字体
- [ ] P12 设计理念审计已完成且无未关闭 principle gap（`.local/p12-visual-audit.md`，非实现者执行，1440/1280 + 关键态）
- [ ] 子批均已完成 L1/定向验证/评审，没有留到组级 L3 的已知产品失败
- [ ] 4313/5176/4312/5175 无残留进程，`maozhi_test_*` 临时库已清理；`retries=0`、`workers=1`
- [ ] 失败冻结路径与台账模板就绪；repeat5 记录模板就绪
- [ ] 组级 L3 通过后不再追加提交（含 docs）；合并等待用户明确批准

### 22.5 P12 执行状态（2026-12-12 T13）

- **实现与验证完成**：P12-1 `236ee318`、P12-2/3 `4d7a2c68`、P12-6 `34cd59d1`、测试修复 `4ffdabb8`、requirements docs `856f60d6`、T10 `d8e2dbb6`、T12 `3c164d08`；T5 独立 L2 首轮 F-01 medium（impact-map 缺 shell 映射）+ F-02 low（账号三态），T8 修复后 **T9 复验 pass**（定向 API 17/17、E2E 17/17、impact-map 18/18、preflight/build 0）；**T6 Web/UX 评审 pass + 设计审计 aligned**（principle gap 0、3 acceptable deviation；**P12-2 操作记录 4 分类/分类列/操作人筛选未落地 = acceptable gap low，不宣称完成**；F-02/F-03 low residual，见 `P12_ACCEPTANCE` §5）。
- **R1/R2 L3 记录**：R1 `bd0e50ff`—单测 1054/1054、目录 22/22、主 **586/593**（5 壳 drift + 2 accounts 冷启动；隔离 17/5、3/3）→ 未通过；T10 后 R2 `912ec84f`—单测 1054/1054、目录 22/22、主 **590/593**，失败仅既有 **FL-20**（102ms，隔离 5/5 未复现）、**FL-09**（51ms，隔离 0/5+3/5）、**FL-11**（日期预设，隔离 4/5），无新增产品/确定性 drift；证据 `.local/evidence/p12-l3/`、`.local/evidence/p12-l3-r2/`（均先冻结再隔离）。
- **T12 修复 FL-11**：用户指示只修 FL-11、FL-09/20 接受既有例外；`3c164d08`（父 `912ec84f`，仅 2 个 `tests/e2e/`）修受控 RangePicker 先 click 再 fill + 精确等待新范围 + 加强断言；旧 helper CPU 节流 5/5 失败、新 5/5 通过、reports-charts 8/8、turnover repeat5 5/5、repeat20 20/20、preflight 0；**FL-11 按测试修复关闭**。
- **R3 候选与第 3 次 L3（用户批准，预算例外）**：`codex/p12-candidate-r2` = `3c164d08` + R3 closeout docs（含 P6…P12+T10+T12+docs）；实测 **40 path / 15 hideInMenu / 侧栏 23（2/2/6/7/3/3）/ 报表 7**、迁移 **118 文件（59 组，最新 059）**、P12-4/P12-5 端侧零 diff、B9 零实现；工作区干净。在 `.local/p12-work` 真实 node_modules 上执行**第 3 次完整 L3**（主/目录分别、`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`、**先复制失败附件再隔离**）：FL-11 必须不再失败；仅 FL-09/20 则按用户指示接受原始数字、不写全绿、不关 FL、候选可交付；FL-11 复现或新增产品/确定性缺陷则停下报告；不再自动第 4 次。数字/证据只落 `.local/p12-test-ledger.md` 与 `.local/evidence/p12-l3-r3/`（不进 Git）；**L3 后不追加提交（含 docs）**；**L3 通过 ≠ FL 关闭 ≠ 可合并**。
- **回写**：`DECISION_LOG` P12D-19…P12D-22、`P12_ACCEPTANCE` §6、`IMPLEMENTATION_PLAN`「P12」、`PRODUCT_MASTER`、`P5_HANDOVER_REGISTER` §18、`PAGE_INVENTORY`、`E2E_FLAKE_LEDGER` P12 段/FL-11、`AGENTS.md`「P12 组级 L3」。

## 23. P17 库存组发布单元：子批冒烟 + 累计候选 L3（2026-12-13 生效）

> P17 是库存组 11 页全量改版的**一个合并发布单元**（P17-A…P17-F 累计 + closeout docs）。详细批次见 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P17，施工合同见 [STOCK_GROUP_V2_SPEC.md](STOCK_GROUP_V2_SPEC.md)。**不改变 L0/L1/L2/L3 定义与覆盖**，只约束组级时机、候选冻结与失败重跑。

### 23.1 子批执行边界

- P17-A（概览/查询/两详情）、P17-B（截止库存）、P17-C（全仓盘点）、P17-D（循环盘点）、P17-E（异常包）、P17-F（测试同步/独立验证）只跑 `check:preflight` + `npm run build` + 定向 API/单测 + 定向 E2E + 独立验证/评审；**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`**，不得把子批 L2 当组级 L3。
- `apps/web/config/`、`apps/web/src/pages/`、`apps/web/src/components/`、`packages/contracts/` 在 `impact-map` 可能映射为 `all`；子批改用本任务合同列出的定向 spec 集（`stock-three-pages`、`stock-as-of`、`stock-details`、`stocktake*`、`cycle-count*`、`exceptions-ledger`、`sidebar-ia` 等）并在验证记录写明命令与清单；全量只留组级 L3，`impact-map` 无映射仍 fail closed。
- 每个子批结束必须有独立验证/评审结论；`needs_revision` 未关闭不得进入下一子批。P17-G 的设计理念审计由非实现者执行，11 页逐页 `aligned/acceptable deviation/principle gap`；principle gap 未修复不得进组级 L3。

### 23.2 P17 合并候选与组级 L3

- 全部子批完成、独立验证/评审与设计审计通过后，在一个**包含 P17 全部子批累计代码 + 全部 closeout docs** 的 P17 合并候选 SHA 上跑**一次**完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。
- 基线默认 `master 88b75d9e`；P17 不建 060，迁移保持 **118 文件/最新 059**；候选实测必须仍为 **40 path / 15 hideInMenu / 23 侧栏 / 7 报表**，`routes.ts`/侧栏/权限点零 diff。
- closeout 文档（`STOCK_GROUP_V2_SPEC` 状态、验收记录、测试台账、`IMPLEMENTATION_PLAN` P17、`PRODUCT_MASTER`、`PAGE_INVENTORY`、`DECISION_LOG` P17-* 回写、设计审计结论）必须随候选 SHA 提交；**L3 通过后不得再追加任何提交（含 docs）**。若必须改，落新 SHA 并重做完整 L3。

### 23.3 失败与重跑

- 失败立即冻结 trace/截图/JSON/API 日志到 `.local/evidence/p17-l3/<轮次>/`（不进 Git），分类 **产品/测试/环境/共享状态**；缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数。
- `repeat5` 通过不覆盖首次失败，不得据此关闭 FL 或宣称通过；产品/测试/环境修复都必须落新提交，在新 SHA 上重做**完整**组级 L3，不得只重跑失败 spec。
- 同 SHA 同条件只允许一次常规组级 L3；每批默认最多 2 次，第 3 次须队长/用户批准并登记原因；禁止反复全量碰绿。主套件与目录套件分别判定，任一失败即组级 L3 未通过。
- 测试代码修改先证明旧写法稳定失败或规格已变更；禁止删断言、加固定 sleep、加 retries、fixme、放宽阈值。旧断言（legacy 8 列导出、旧 URL/参数、保存视图、详情返回、键盘）必须先保留并通过 legacy 路径，再新增新格式断言。

### 23.4 组级 L3 前检查清单

- [ ] P17-A…P17-F 全部完成，独立验证/评审通过，无未关闭 `needs_revision`
- [ ] 11 页设计理念审计完成且无未关闭 principle gap（`.local/p17-visual-audit.md`，非实现者执行，1440/1280 + 关键态）
- [ ] 24 行验收矩阵逐行有 API/单测/E2E 落点与证据；预计失效断言清单已逐条登记并处理
- [ ] legacy 8 列导出、旧 URL/参数、`kind=stock` 保存视图/列 key、详情返回、键盘、旧测试仍通过
- [ ] 实测 40/15/23/7；迁移 118/059；`routes.ts`/侧栏/权限点零 diff；无 060
- [ ] 4313/5176/4312/5175 无残留进程，`maozhi_test_*` 临时库已清理；`retries=0`、`workers=1`
- [ ] 失败冻结路径与台账模板就绪；repeat5 记录模板就绪
- [ ] 组级 L3 通过后不再追加提交（含 docs）；合并等待用户明确批准

### 23.5 P17 执行状态（2026-12-14 T45，L3 R2 后更新）

- **实现/评审**：T38 pass；24/24 规则、设计审计 aligned 8 / acceptable deviation 3（low）/ principle gap 0。
- **L3 R1（`f7341140`）**：单测 **1091/1084/7**、E2E 主 **634/4（共 638）**、目录 **22/0** → 未通过；7 单测 = 6 测试陈旧 + U7 重复导出列 422 回归；4 E2E = 2 测试断言/契约 + 2 共享状态/数据阈值。
- **修复卡**：T39 `e16fc47d`（重复导出列恢复 422；5 文件 18/18、typecheck 0）；T39c `b94777aa`（shell 焦点/日期交互；12/12、repeat5 5/5）；T39b `d81752b3`（空态 mock/密度视口相对；27/27、repeat5 5/5）。
- **L3 R2（代码候选 `90f51f7d`）**：单测 **1091/1091 pass**、E2E 主 **635 pass / 3 fail（共 638）**、目录 **22/22 pass**；**3 条失败均为既有 FL-09（`list-ux-a-resize` inbound/outbound，隔离 1/2）与 FL-20（`b6i4` outbound longtask，隔离 2/2）；上轮 7+4 全部关闭；L3 非全绿、不算通过。**
- **用户决定（2026-12-14 A）**：接受既有 FL-09/FL-20 环境/性能阈值例外；**FL 保持 OPEN，不删除断言、不改 50 ms 阈值、不登记为已关闭；例外接受 ≠ L3 通过 ≠ 可合并。**
- **候选**：最终候选 = 本次 docs-only 提交（`P17_FINAL_CANDIDATE_SHA`，代码树与 `90f51f7d` 一致）；提交后不再追加任何提交（含 docs）。合并仍需用户另行明确批准；不自动 merge/push/重建预览。
- **未做/边界**：未合并 master、未 push、未重建预览；生产/设备/现场验收未做。**L3 R1 未通过、L3 R2 非全绿，均不得写成 L3 通过。**

## 24. P19 库存组定稿还原与整改发布单元：子批冒烟 + 累计候选 L3（2026-12-15 生效）

> P19 是库存组 11 页定稿还原与整改的**一个合并发布单元**（P19-A…P19-D 累计 + closeout docs）。详细批次见 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P19，施工合同见 [P19_SPEC.md](P19_SPEC.md)，验收见 [P19_ACCEPTANCE.md](P19_ACCEPTANCE.md)。**不改变 L0/L1/L2/L3 定义与覆盖**，只约束组级时机、候选冻结与失败重跑。

### 24.1 子批执行边界

- P19 子批（后端 T2/T3、Web T4/T5/T6、测试/修复与验证卡）只跑 `check:preflight` + `npm run build` + 定向 API/单测 + 定向 E2E + 独立验证/评审；**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`**，不得把子批 L2 当组级 L3。
- `apps/web/config/`、`apps/web/src/pages/`、`apps/web/src/components/`、`packages/contracts/` 在 `impact-map` 可能映射为 `all`；子批改用任务合同列出的定向 spec 集（`stock-three-pages`、`stock-as-of`、`stock-details`、`stocktake*`、`cycle-count*`、`exceptions-ledger`、`stock-aging-summary`、`stock-source`、`stocktake-buckets`、`web-exports` 等）并写明命令与清单；全量只留组级 L3，`impact-map` 无映射仍 fail closed。
- 每个子批结束必须有独立验证/评审结论；`needs_revision` 未关闭不得进入下一子批。设计还原审计由非实现者执行（T11 → T25 → T35），11 页逐页 `aligned/acceptable deviation/principle gap`；principle gap 未修复不得进组级 L3；实现者不得给自己签视觉通过。

### 24.2 P19 合并候选与组级 L3

- 全部子批完成、独立验证/评审（T8/T11 关闭）与设计复评（T35）通过后，在包含 P19 全部累计代码 + P18 合并代码 + T39/T40/T41 测试修复 + 全部 closeout docs 的合并候选 SHA 上执行完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。**第 3 次 L3（R3）已在候选 `ae1f5e2b`（代码树 `50d8de53`）完成**；**P19 最终候选 `94d89937`（代码树 `50d8de53`）已入 master；P19 已按用户批准（第 3 次 L3 + FL-09 例外，P19-22）以 `--no-ff` 合并 master `dca16a9a`**（parents `efcfbf20`（P18 收尾）+ `94d89937`）；**`origin/master` 已同步 `dca16a9a`**；P18 合并 `2a73e1b2` 与收尾 `efcfbf20` 保留；合并后收口 docs 本次提交后 `--no-ff` 合入 master；**常驻预览待按最终 master 重建**（4311/5174，替换 P18/master 预览 PID 5332；重建结果待队长执行后登记）。旧候选 `da0f5ccb` 单测 1111/1111 与 L3 R2 候选 `fe2fa290` 结果均不作最终。**L3 R3 结果仍绑定代码树 `50d8de53`**；**第 3 次 L3 为预算例外（用户 2026-12-15 批准，P19-22）；仅剩既有 FL-09，按既有例外记录原始数字、不写全绿、FL 保持 OPEN；出现新产品/确定性缺陷则停下报告；不自动第 4 次。**
- 基线默认 `master d0626ed2`；P19 唯一迁移 **060**（迁移 **120 文件/最新 060**）；候选实测必须仍为 **40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**，`routes.ts`/侧栏/权限点/写链/审计口径零 diff（新增 admin 配置审计 `stock.display_plan.save` 与 owner capability `display` 段除外）；读接口零写入。
- closeout 文档（`P19_SPEC` 状态、`P19_ACCEPTANCE`、测试台账、`IMPLEMENTATION_PLAN` P19、`PRODUCT_MASTER`、`PAGE_INVENTORY`、`AUDIT_FINDINGS` P19、`DECISION_LOG` P19-19/P19-20 回写、设计还原结论）必须随候选 SHA 提交；**L3 通过后不得再追加任何提交（含 docs）**。若必须改，落新 SHA 并重做完整 L3。
- **与 P18 报表组协调（T42 更新）**：P18 保留为报表分析组（`codex/p18-reports`），本批为 P19；**P18 已合并 master `2a73e1b2`（L3b：单测 1101/1101、主 656/656、目录 22/22；证据 `.local/evidence/p18-l3b/`）；P19 已把 P18 master 合入本分支为 merge `674f5d39`**（冲突仅 3 处文档：`IMPLEMENTATION_PLAN`/`PAGE_INVENTORY` 保留两段、`openapi.json` 合并后重生成；`.umi` 经 `npm run setup -w @wms/web` 重新生成后 preflight/build 通过）；**L3 R2（`fe2fa290`）未通过（5 项测试侧 + 既有 FL-09）；T39/T40/T41 已修测试侧；P19 第 3 次 L3 待在新候选（代码树 `50d8de53`）执行**，不得只跑受影响 E2E 替代。

### 24.3 失败与重跑

- 失败立即冻结 trace/截图/JSON/API 日志到 `.local/evidence/p19-l3/<轮次>/`（不进 Git），分类 **产品/测试/环境/共享状态**；缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数。
- `repeat5` 通过不覆盖首次失败，不得据此关闭 FL 或宣称通过；产品/测试/环境修复都必须落新提交，在新 SHA 上重做**完整**组级 L3，不得只重跑失败 spec。
- 同 SHA 同条件只允许一次常规组级 L3；每批默认最多 2 次，第 3 次须队长/用户批准并登记原因；禁止反复全量碰绿。主套件与目录套件分别判定，任一失败即组级 L3 未通过。
- 测试代码修改先证明旧写法稳定失败或规格已变更；禁止删断言、加固定 sleep、加 retries、fixme、放宽阈值。旧断言（legacy 8 列导出、旧 URL/参数、保存视图、详情返回、键盘）必须先保留并通过 legacy 路径，再新增新格式断言。
- **测试环境备注**：`npx tsx --test` 偶发 tsx 缓存/子进程失败（exit 1 无输出），加 `--no-cache` 稳定通过；L3 前在稳定 shell 用字面命令复跑留档。`stock-aging-summary` 保存的 stock 列偏好须在 `finally` 恢复（T33 已加），避免组合命令污染后续 density；主/扩展分套件执行不受影响。

### 24.4 组级 L3 前检查清单

- [ ] P19-A…P19-D 全部完成，独立验证/评审与设计复评通过（T23/T35/T37 pass），无未关闭 `needs_revision`
- [ ] 11 页设计还原复评完成且无未关闭 principle gap（`.local/p19-design-audit.md`，非实现者执行，1440/1280 + 关键流）
- [ ] 验收矩阵 P0/P1/P2 逐项有 API/单测/E2E 落点与证据；22 组覆盖
- [ ] legacy 8 列导出、旧 URL/参数、`kind=stock` 保存视图/列 key、详情返回、键盘、旧测试仍通过
- [ ] 实测 40/15/23/7；迁移 120/060；`routes.ts`/侧栏/权限点零 diff；060 之外迁移零 diff
- [ ] 4313/5176/4312/5175 无残留进程，`maozhi_test_*` 临时库已清理；`retries=0`、`workers=1`
- [ ] 失败冻结路径与台账模板就绪；repeat5 记录模板就绪
- [ ] 组级 L3 通过后不再追加提交（含 docs）；合并等待用户明确批准

### 24.5 P19 执行状态（2026-12-15 T9；T38 合并态；T42 L3 R2；T44 L3 R3；T45 P18 收尾 docs 并入；T46 合并 master 与推送）

- **实现/评审**：T30 r2（`6350f7cf`）L0/build exit 0、API 42/42 + 23/23、060 up/down/再 up ok、完整基线主 88/87（1 fail 为 T29 测试自测，T31 修）、扩展 45/44（T31/T33 修）、最终定向 stocktake 7/7、cycle-count-detail 5/5、stock-three-pages 32/32、stock-aging 4/4；T33 组合 36/36；T34 2 passed；T36 4+3 passed；T23 **pass**（R-01 low 残余）；T35 **pass**（`6ca3ad7d`；11 页 9 aligned/2 low/0 gap；R2-01/T36 关闭）；T37 **pass**（无 findings）；P0/P1/P2 32/32 关闭；T8 13 项与 T11 8 项 findings 全部关闭。
- **代码/候选**：当前分支 `codex/p19-merge-closeout`（基于 `dca16a9a`）；P19 代码 `6ca3ad7d`、代码树 `50d8de53`（含 T39/T40/T41 测试修复）；**P18 已合并 master `2a73e1b2` 与收尾 docs `efcfbf20` 保留；P19 最终候选 `94d89937` 已入；P19 已以 `--no-ff` 合并 master `dca16a9a`（parents `efcfbf20` + `94d89937`）并 push，`origin/master` 已同步 `dca16a9a`**；合并后收口 docs 本次提交后 `--no-ff` 合入 master；L3 R3 候选 `ae1f5e2b`（T42 docs）；**常驻预览待按最终 master 重建**（4311/5174；替换 P18/master 预览进程 PID 5332；重建结果待队长执行后登记）；生产/设备/现场验收未做。
- **组级 L3 R2（未通过）**：合并候选 `fe2fa290` 完整单测 **1121/1121 exit 0**；E2E 主 **686 tests：680 pass / 6 fail（4994.7s）**、目录 **22/22（381.7s）** → **L3 未通过**。6 失败：cycle-counts-schedule:102/360（共享状态/时序）、list-ux-a-resize:50（既有 FL-09，52ms，OPEN）、stock-as-of:1403（时序）、stock-three-pages:1320（共享状态）、web-lists:40（测试漂移）；**无新增产品缺陷被证明**。T39 `b02b1639`（cycle schedule 3/3、组合 22/22）、T40 `0412b6cb`（web-lists+three-pages 41/41）、T41 `50d8de53`（stock-as-of 27/27、repeat5 5/5）测试侧修复；失败冻结 `.local/evidence/p19-l3/merged/`。
- **组级 L3 R3（第 3 次，候选 `ae1f5e2b`，代码树 `50d8de53`；按用户 P19-22 例外）**：完整单测 **1121/1121 exit 0**；E2E 主 **686 tests：684 pass / 2 fail（仅既有 FL-09：`list-ux-a-resize` inbound 56ms、outbound 60ms；4899.6s，exit 1）**、目录 **22/22（403.3s，exit 0）**；T39/T40/T41 修复在完整默认顺序生效（cycle-counts-schedule 80/81/82、web-lists:40 四 kind、stock-three-pages:1320、stock-as-of:1403 均过）；无新增产品/确定性/共享状态失败；FL-09 保持 OPEN、FL-20 本轮通过不关闭；**按用户 P19-22 例外：不写全绿（`test:e2e` exit 1）、候选可交付；P19 已据此以 `--no-ff` 合并 master `dca16a9a` 并 push**；证据 `.local/evidence/p19-l3-r3/`、台账 §10；未自动第 4 次；合并后收口 docs 本次提交后 `--no-ff` 合入 master（仅 docs）。
- **合并后环境备注**：`.umi` 陈旧经 `npm run setup -w @wms/web` 重新生成后 preflight/build 通过；`npx tsx --test` 偶发 tsx 缓存/子进程失败，加 `--no-cache` 稳定通过；组合命令须恢复 `stock-aging-summary` 列偏好（T33 已加清理）。
- **残差/边界**：密度 8/5（硬门槛 7/5 达、优化 9/6 未达，样本差异）、1280 查询 18px 内滚、截止 1280 KPI 2×2、详情包主吨副、概览最近变动 y=1071、候选长标签 CSS 省略、T23 R-01 测试覆盖、T20 cleanup、T37 共享 clone seed 缺 S9002 journal（夹具缺口）；未独立/未验：真实微信客户端、原生 Excel（用 LibreOffice）、长图安全高度、写入态/异常有数据/显示方案服务端保存；生产/设备/现场验收未做。P17 FL-09/FL-20 等既有例外保持 OPEN，不构成 P19 合并授权。

## 25. P20 P18/P19 二次专项整改发布单元：子批冒烟 + 累计候选 L3（2026-12-15 生效；r4 用户回写与复评状态）

> P20 是 P18/P19 合并后二次专项整改的**一个合并发布单元**（Wave 0 规格 + Wave 1–4 实现/验证/评审 + Wave 5 closeout + Wave 6 独立审查处理 + Wave 7 收口）。详细批次见 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) P20，施工合同见 [P20_SPEC.md](P20_SPEC.md)，验收方案见 [P20_ACCEPTANCE.md](P20_ACCEPTANCE.md)，决策见 `DECISION_LOG` P20-1…P20-35。**不改变 L0/L1/L2/L3 定义与覆盖**，只约束 P20 的时机、证据、候选冻结与失败重跑。**T7/T8/T9 已对 Wave 0 r3 完成复评 pass（`.local/evidence/p20-wave0/review-T7.md`、`review-T8.md`、`review-T9.md`）；r4 为用户 2026-12-16 回写；Wave 7 收口状态见 §25.6 与 `P20_ACCEPTANCE` §11（P20 未验收；P20 单独组级 L3 未执行，P20-33 延后组合候选；未合并/未 push/未重建预览）。**

### 25.1 子批执行边界

- P20 子批（Wave 1 T2 库存后端 + T4 报表/流水**后端/契约（仅 R03–R06、N04/N11/N13–N16 后端）**、Wave 2 T3 库存 Web + T5 报表 Web（**含 R01/R02**）、Wave 3 T6 视觉/公共组件、修复卡）只跑 `npm run check:preflight` + `npm run build` + 定向 API/单测 + 受影响 E2E（L1）；**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`**，不得把子批 L2 当组级 L3。**不得把 R01/R02 等 Web 任务写入 T4 后端合同。**
- `packages/contracts/`、`apps/web/src/pages/`、`apps/web/src/components/` 在 `impact-map` 可能映射为 `all`；子批改用任务合同列出的**实测存在且已映射**的定向 spec 集，并写明命令与清单；示例（按 `tests/e2e/impact-map.json` 与 `tests/e2e/` 实际文件为准，使用前核对文件存在）：库存/盘点：`stock-three-pages`、`stock-as-of`、`stock-details`、`stock-aging-summary`、`stock-buckets`、`stock-layers`、`stock-movements`、`stock-pending`、`stock-source`、`stock-adjustment`、`stock-rough-location`、`stocktake`、`stocktake-buckets`、`stocktake-blind`、`stocktake-context`、`stocktake-discovery`、`stocktake-integrity`、`cycle-count`、`cycle-count-detail`、`cycle-counts-schedule`、`exceptions-ledger`、`web-lists`、`web-exports`、`web-list-states`、`web-list-preferences`、`list-default-view`、`sidebar-ia`；报表/对账：`reports`、`reports-details`、`reports-summary`、`reports-ledger`、`reports-aging`、`reports-turnover`、`reports-variance`、`reports-charts`、`reports-basis`、`reports-closeout`、`report-derived`、`report-interactions`、`reports-interactions-acceptance`、`p5-2-owner-statements`；按合同列出的定向 spec 集执行并记录，不得引用不存在的 spec；全量只留组级 L3，`impact-map` 无映射仍 fail closed。
- 子批结束必须有独立验证/评审结论；`needs_revision` 未关闭不得进入下一子批；功能 T7、代码 T8、视觉/设计 T9 相互独立，不参与实现；实现者不得给自己签评审/视觉通过；发现 findings 由对应实现成员修复后重验。**Wave 0 r3 已由 T7/T8/T9 复评 pass；r4 用户回写后按队长派发合同进入实现；未关闭 findings 不进入下一子批/Wave 5。**
- Wave 0 为 docs-only（T1 只改 docs 与新增 `.local/p20-wave0-handoff.md`）；T1 不运行测试/构建、不写产品/测试/迁移/数据库、不 commit/push；**T7/T8/T9 已对 Wave 0 r3 复评 pass，r4 已按用户 2026-12-16 回写（V08 A 已确认、S02/S07/N10、旧参、密度）；未获队长派发合同前不进入 Wave 1**；**密度口径：不得缩小字号；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言**。**纯文档 Wave 0 的 L0（`check:preflight`）+ `build` 已由队长在 r2 后补跑成功：`.local/p20-wave0-ledger.md`、`.local/evidence/p18-p19-audit-73dd6d86/p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`（`PREFLIGHT_OK=True BUILD_OK=True`）；L1/L2/L3 未运行，不跑 E2E，不把 build 成功写成功能/视觉/L3/验收通过。**

### 25.2 P20 合并候选与组级 L3

- 全部子批完成、独立验证/评审/设计复评通过（无未关闭 blocker/high/medium 阻断项、无未修复 principle gap、open 部分实现/未实现/与业务规则冲突已关闭或获用户明确批准并登记）后，在包含 P20 全部累计代码 + 测试修复 + 全部 closeout docs 的最终候选 SHA 上执行完整 `npm run test` + 完整 `npm run test:e2e`（主/目录分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。
- 基线默认 `master@73dd6d86`；迁移保持 **120 文件/最新 060**、**零迁移**；候选实测保持 **40 path / 15 hideInMenu / 23 侧栏（2/2/6/7/3/3）/ 7 报表**；`routes.ts`/侧栏/权限点/迁移/写链相对基线零 diff；无新 UI 库/字体/图表库/新依赖/写接口；**不得缩小字号（不低于整改前基线与设计 token）；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言**。
- **P20 组级 L3 与 P19 FL-09 例外不自动延续**：P19 的例外仅适用于 P19；P20 若仅剩既有 FL（如 FL-09/FL-20）等需豁免项，必须由用户**针对 P20 重新明确批准**，按原始数字记录、不写全绿、FL 保持 OPEN；未获批准不得以既有例外作为 P20 L3 通过或合并依据。默认每批最多 2 次 L3，第 3 次须队长/用户批准并登记原因。
- **closeout 文档与 L3 记录（T7 F-02）**：closeout 文档（`P20_SPEC` 状态、`P20_ACCEPTANCE`、测试台账引用、`AUDIT_FINDINGS` P20 findings/残留段、`E2E_FLAKE_LEDGER` P20 段（首跑失败/重试通过必须登记；无 flaky 也记明）、`IMPLEMENTATION_PLAN` P20、`PRODUCT_MASTER`、`DECISION_LOG` P20 回写、设计复评结论与指针）必须随候选 SHA 提交；**候选内 closeout 文档先写实现/独立验证/独立评审/视觉结果并明确标注 L3「未执行（以 `.local/p20-test-ledger.md` 与用户报告为准）」**；L3 原始数字/结论只落 `.local/p20-test-ledger.md` 与用户报告，不默认回写仓库；**L3 后默认不得追加任何提交（含 docs）**；如确需 L3 后 docs-only 回写，须用户事先明确批准并登记为唯一例外（不改代码/测试/迁移，旧 L3 结果仍绑定原代码树），不能默认；不得既要求候选含最终 L3 结果又在 L3 后禁止改动。
- L3 通过 ≠ FL 关闭 ≠ 可合并：合并/推送/预览重建仍需用户明确批准；P20 不自动决定合并，不把 P18/P19 已合并结论当作 P20 通过。T10 只记录/收口/执行 L3，不替代独立评审。
- **状态更新（2026-12-16，P20-33）**：P20 组级 L3 **延后至组合候选（P20-33），P20 单独 L3 未执行**；组合候选 = `master` + P20 累计代码 +「资料与配置组」+「系统管理组」全部改造 + 全部 closeout docs，在组合候选 SHA 上统一执行一次完整 L3（见 §26）。本节上述候选/冻结/失败/例外/证据要求对 P20 分支内非 L3 门禁继续适用；L3 的执行时机与证据绑定以 §26 为准。

### 25.3 失败与重跑

- 失败立即冻结 trace/截图/JSON/API 日志到 `.local/evidence/p20-l3/<轮次>/`（不进 Git），分类 **产品/测试/环境/共享状态**；缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数。
- `repeat5` 通过不覆盖首次失败，不得据此关闭 FL 或宣称通过；产品/测试/环境修复都必须落新提交，在新 SHA 上重做**完整**组级 L3，不得只重跑失败 spec；同 SHA 同条件只允许一次常规组级 L3，禁止反复全量碰绿；主/目录分别判定，任一失败即 P20 组级 L3 未通过。
- 测试代码修改先证明旧写法稳定失败或规格已变更；禁止删断言、加固定 sleep、加 retries、fixme、放宽阈值；旧能力/旧断言（旧 URL/参数、保存视图/默认视图、列设置/列 key、`viewToken`/导出三范围、`kind=stock`、详情返回、键盘、legacy 8 列、`correction` 更正类型支持）先保留并通过，再补 P20 新断言；`impact-map` 先行；测试改动与产品改动同等评审/登记；首跑失败/重试通过必须登记 `E2E_FLAKE_LEDGER` P20 段。

### 25.4 隔离合成数据、19 页必测状态与三方证据（P20 专项；T9 另交付 `.local/evidence/p20-wave3-visual/index.html` HTML 对照报告，按页/切换分辨率/原图/整改说明，不进 Git）

- **隔离数据**：仅使用一次性隔离测试库（`maozhi_test_*`/独立临时库）或独立创建的一次性视觉验收库（`maozhi_p20_*`，独立端口/独立服务）；**不写 `maozhi_dev_sample`、常驻预览库 `maozhi_preview_*` 或生产**；不复制有效会话/密码散列；脚本/快照/截图/量测/日志只放 `.local/evidence/p20-*/`（不进 Git）；验收后停止隔离服务并清理临时库；如确需借用共享环境须先获用户/队长批准并记录恢复步骤。合成数据至少覆盖多批/多等级/逐桶、跨仓一缺一余、>200 行、多货主同仓同商品、未分配+正常、零库存、撤销/更正（含 correction 与 reversal 及无撤销标记历史源行）、停用货主历史、盘点差异 ≥7 行、长名称/日期边界、旧 URL/相关参数、cells 三态/as-of cellsMeta 组合。
- **三方证据/原型分组（T8 F-01/F-02、T9 F-05）**：19 页（库存 11 + 报表/对账单 8）原型来源分组——库存 11 页用 2026-12-13 最终 HTML（`.local/evidence/stock-review/2026-12-13/final/index.html`）；报表/对账单 8 页用 P18 B 原型（`.local/evidence/reports-review/2026-12-14/prototype/index.html`）；**整改前（`master@73dd6d86` 构建）与整改后（P20 候选 SHA 构建）必须同库/同数据快照/同场景/同视口/同固定采集条件**（Chromium/Playwright 实际版本、zoom=100%、DPR=1、浅色、zh-CN、侧栏实际状态前后一致、字体加载完成、scrollY=0、1440×960/1280×800）；原型同数据为 best-effort、逐页记录「是/否+原因」，不能同数据时仅作设计参考、以整改前/后同数据对比为绑定证据，不得取消/降级视觉复评；**历史静态原型截图/旧拼图不得直接当 P20 三方证据**；记录快照 ID/hash、SHA、时间、路径、差异说明、T9 五类标记/`aligned/acceptable deviation/principle gap`；`principle gap`、open 部分实现/未实现/与业务规则冲突默认阻断（例外须用户明确批准并登记）；截图/量测不替代 API/单测/E2E。
- **必测状态/首屏行数/字号/可访问性（T9 F-01/F-02/F-04/F-06/F-07）**：19 页按 `P20_ACCEPTANCE` §4.2 逐页逐状态留证（默认/空/加载/失败/禁用/权限/未知、主/次/危险操作、抽屉/弹窗/危险确认、隐藏详情、流水抽屉、客户图/并排、保存视图、键盘/焦点/返回）；首屏行数硬门槛仅 7 页（`/stock/query` ≥7/≥5；明细/流水 ≥9/≥6；汇总/库龄/周转 ≥7/≥4；差异 ≥7/≥4 且须 ≥7 行合成样本），其余 12 页无硬门槛、不得新造；测量 scrollY=0/正常长度样本/记录行数+首行 y+行高+截图；整改后不低于硬门槛且不低于同数据整改前；**不得缩小字号（不低于整改前基线与设计 token）；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言**；V10 组件矩阵、V12/N17 可访问性 A1–A10 逐页逐项记录，T9 报告按 §4.3 模板（`.local/p20-visual-audit.md`），缺项不得通过。
- **验收覆盖**：`P20_ACCEPTANCE` 逐项映射 S01–S10/R01–R10/N01–N17/V01–V13（**V08 方案 A 已实施（Wave 3 t57 `98198395`）/T9 t97 审计通过（P20-34）：仅六张报表、保留全部 P10 功能/当前视图及默认视图可见状态/键盘/默认视图优先级/key/schema；不扩展其他列表、`/statements` 不新增入口；R-V08-01 low 证据时效**、N06 保留规则补覆盖、**R05 新口径：明细保留撤销/旧 URL，流水不新增撤销筛选，明细→流水链接按规则禁用/去 reversal+范围提示，旧流水 URL 规范化，保留 correction 正向回归**、**S02 任一仓×品格缺口禁止生成“可发”客户图（拦截，不得仅标缺口替代；内部核对可展示净额但须明确缺口）、S07/N10 服从 S01 保留完整精确身份与原 split（不聚合/不混入未选批次等级桶层）**、**旧参兼容仅 R06 汇总（明细原有筛选有效、旧流水 URL 按 R05）**、N07/N08/N13 冻结单列）；每项至少负向回归 + 场景正向验证；跳转类核对请求参数/返回行/筛选回显/数据范围；≥7 行差异容量等样本条件缺失时记「待补验收」，不宣称达标；历史验收记录不改写；证据边界如实记录（未验证项不写成通过）。

### 25.5 组级 L3 前检查清单

- [x] **T7/T8/T9 已对 Wave 0 r3 完成复评 pass**（报告路径 `.local/evidence/p20-wave0/review-T7.md`、`review-T8.md`、`review-T9.md`，由审阅人写入）；r4 用户回写；**V08 方案 A 已实施（Wave 3 t57 `98198395`）/T9 t97 审计通过（P20-34；仅六张报表；R-V08-01 low 证据时效）**；P20 未验收，不写验收通过
- [x] Wave 0 纯文档批 L0/build 已由队长补跑成功（`.local/p20-wave0-ledger.md`、`.local/evidence/p18-p19-audit-73dd6d86/p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`：`PREFLIGHT_OK=True BUILD_OK=True`）；仅静态/构建，L1/L2/L3 未运行
- [ ] Wave 1–4 完成；T7/T8/T9 独立结论无未关闭 blocker/high/medium 阻断项；19 页设计复评完成且无未修复 principle gap；open 部分实现/未实现/与业务规则冲突已关闭或获用户批准登记
- [ ] S/R/N/V 逐项有验收判据/落点/证据；R05 新口径（明细保留撤销/旧 URL；流水不新增撤销筛选；明细→流水仅 reversal 隐藏/禁用+说明、混合类型去 reversal+范围提示；旧流水 URL 规范化；correction 正向回归）；R06 旧 URL 处理验证（仅汇总）；**S02 客户图拦截；S07/N10 服从 S01 完整精确身份；旧参兼容仅 R06 汇总**；N07/N08/N13 冻结分支；V09 列/单位/对齐/主副口径；V08 方案 A 已实施（Wave 3 t57）/T9 t97 审计通过（仅六报表，保留全部 P10 功能；R-V08-01 low 证据时效）；N06 规则覆盖记录
- [ ] 19 页必测状态/证据槽、首屏行数硬门槛（7 页；差异 ≥7 行合成样本）、字号前后对比、V10 组件矩阵、V12/N17 可访问性 A1–A10、五类标记/严重度、T9 报告模板均完成
- [ ] 旧 URL/参数、保存视图/默认视图、列设置/列 key、`viewToken`/导出三范围、`kind=stock`、详情返回、键盘、legacy 8 列、`correction` 支持、旧测试旧断言仍通过
- [ ] 实测 40/15/23/7；迁移 120/最新 060、零迁移；`routes.ts`/侧栏/权限点/写链零 diff；无新 UI 库/字体/图表库/新依赖；不缩小字号；允许合理收拢行高/间距并记录前后对比，不隐藏必要字段/功能、不降低断言
- [ ] 隔离合成数据未写开发样本库/常驻预览库/生产；19 页三方同数据/必测状态证据与 `.local` 台账就绪；4313/5176/4312/5175 无残留、`maozhi_test_*` 已清理
- [ ] closeout docs（含 `AUDIT_FINDINGS` P20、`E2E_FLAKE_LEDGER` P20）已入候选 SHA 并标 L3 未执行；`retries=0`、`workers=1`；失败冻结/分类/隔离模板就绪；P20 L3 例外须用户另行批准；L3 结果只落 `.local`+用户报告；L3 后默认不追加提交（含 docs）；合并/推送/预览等待用户明确批准
- [ ] **L3 状态（P20-33）**：P20 单独组级 L3 未执行（延后至组合候选）；P20 分支完成 Wave 7 非 L3 门禁后冻结最终 SHA（不再改动）；组合候选 L3（主/目录分别判定、`retries=0`、`workers=1`、独立临时库、例外针对组合候选另行批准、通过 ≠ FL 关闭 ≠ 可合并）见 §26
- [x] **Wave 7 收口（2026-12-16）**：T9 第 08 项 F01–F04 pass（F01/F02/F03 closed、F04 closed as low residual）；W7-08-F03-01…04 resolved；W7-08-F03-05…09 与 F04-R01…R13 低残余保留；W7-V03-01 closed（18px W6-07-O1 既有 low 保留）；T12-F-01/F-02 resolved、T12-F-03 更正、T12-F-04 按裁决②不新增键盘 E2E；T113-F-01/T7-L2-F01 closed；T7 L2 pass（`182ae22b`，dist `2a94d89b`）；T8 终审 pass（`t8/final-review.md`）；V08 方案 A 已实施（Wave 3 t57）/T9 t97 审计通过（P20-34；R-V08-01 low 证据时效）；残余/边界见 `P20_ACCEPTANCE` §11；未合并/未 push/未重建常驻预览；P20 未验收；P20 单独 L3 未执行（P20-33 延后组合候选）

### 25.6 P20 执行状态（2026-12-16 Wave 0，r4）

- **当前**：Wave 0 规格/台账/验收方案已完成 r4 修订（T1，docs-only，另新增 `.local/p20-wave0-handoff.md`；r2 关闭 T7/T8/T9 findings；r3 纠正 R05 口径并回填 L0/build 记录；r4 按用户 2026-12-16 回写 V08 A、S02/S07/N10、旧参范围、密度口径与复评状态）；**T7/T8/T9 已对 Wave 0 r3 完成复评 pass（`.local/evidence/p20-wave0/review-T7.md`、`review-T8.md`、`review-T9.md`，由审阅人写入；报告仅覆盖 r3，不含 r4 重新审查）；r4 为用户回写，不表示 P20 实现/视觉/L3/验收通过**；**P20 未实施、未视觉复检、未组级 L3、未验收**；**Wave 0 纯文档批 L0/build 已由队长在 r2 后补跑成功（`.local/p20-wave0-ledger.md`、`.local/evidence/p18-p19-audit-73dd6d86/p20-wave0-preflight3.log`、`p20-wave0-build3.log`、`p20-wave0-check-result.txt`：`PREFLIGHT_OK=True BUILD_OK=True`），L1/L2/L3 未运行；build 成功不等于功能/视觉/L3 验收**；未写产品/测试/迁移/数据库，未 commit/push；P18/P19 历史段落、验收与 FL-09/FL-20 等保持原状；P20 组级 L3 与 P19 FL-09 例外不自动延续；**V08 已确认方案 A（P20-21，仅六张报表；历史 Wave 0 状态，V08 已于 Wave 3 t57 实施，T9 t97 审计通过，见 P20-34）**；**R05 新口径（明细保留撤销/流水不新增撤销）、S02 客户图拦截、S07/N10 服从 S01、旧参兼容仅 R06 汇总与 N07/N08/N13 已冻结**；**密度：不得缩小字号；允许通过既有 token、减少重复说明、改善换行和布局合理收拢行高和间距并记录前后对比；不得隐藏必要字段/功能、不得降低断言**；合并/推送/预览需用户明确批准。（历史 Wave 0 状态；Wave 7 收口见下条。）
- **2026-12-16（Wave 7，P20-33 状态更新）**：P20 组级 L3 **延后至组合候选（P20-33），P20 单独 L3 未执行**；P20 团队完成 Wave 7 非 L3 门禁（T9 独立审查 08/F03/F04 等关闭、T6R 筛选区修补（P20-32）、T7 L2、T8 评审、T10 closeout docs）后冻结 P20 分支/最终 SHA（不再改动）；组合候选 = `master` + P20 累计代码 +「资料与配置组」+「系统管理组」全部改造 + 全部 closeout docs，在组合候选 SHA 上统一执行一次完整 L3，详见 §26。
- **2026-12-16（Wave 7 收口状态）**：T9 第 08 项 F01–F04 pass；W7-V03-01 closed；T12-F-01/F-02 resolved；T113-F-01/T7-L2-F01 closed；T7 L2 pass（`182ae22b`，dist `2a94d89b`）；T8 终审 pass（`.local/evidence/p20-wave7/t8/final-review.md`）；V08 方案 A 已实施（Wave 3 t57）/T9 t97 审计通过（P20-34；R-V08-01 low 证据时效）；残余/边界：W7-08-F03-05…09、F04-R01…R13、18px W6-07-O1、R-V08-01、无键盘 E2E（裁决②）、U-05/U-06 retained、F-01…F-07/U-01…U-04 历史不改写；**P20 未验收；P20 单独组级 L3 未执行（P20-33 延后组合候选）；未合并/未 push/未重建常驻预览；下一步等「资料与配置组」+「系统管理组」需求与用户明确启动指令（本会话不启动）；柜号仅排队/待立批次（未实施）**；证据 `.local/evidence/p20-wave7/`、`.local/p20-test-ledger.md`；口径纠偏：Wave 7 增量零 API/契约/OpenAPI，P20 累计含 Wave 1–3 已评审只读查询契约/OpenAPI 增量（P20-25/26/27），无写接口/路由/权限/迁移。

- **2026-12-17 用户调整（P21-20）**：原 §26「P20+资料与配置组+系统管理组」组合范围调整为 **P20+P21 组合候选**；资料与配置组/系统管理组未启动、不纳入本次组合候选；P20 未执行 L3 与 P21 L3 在 P21 最终候选合并执行，用户提前授权 P21 完成后直接执行；P20 单独 L3 仍未执行；详见 §26 顶部注记与 §27。

## 26. P20 + 资料与配置组 + 系统管理组组合发布单元：组级 L3 延后与统一门禁（2026-12-16 用户批准，P20-33；2026-12-17 用户调整组合范围为 P20+P21，见下）

> 用户 2026-12-16 明确询问并同意（`DECISION_LOG` P20-33）：P20 团队**不单独跑组级 L3**，待「资料与配置组」「系统管理组」改造全部完成后，在包含 P20 累计代码 + 两组改造 + 全部 closeout docs 的**组合候选 SHA** 上统一执行一次完整 L3。**不改变 L0/L1/L2/L3 的定义与覆盖**，只约束组合时机、证据绑定与门禁；本决定仅流程口径，**不写任何通过结论**。
>
> **2026-12-17 用户调整（P21-20）**：原 §26「P20+资料与配置组+系统管理组」组合范围按用户 2026-12-17 指示调整为 **P20+P21 组合候选**；**资料与配置组/系统管理组未启动、不纳入本次组合候选**；P20 未执行的组级 L3 与 P21 L3 在 P21 最终候选 SHA（构成见 §27.2，`master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs）统一执行；**用户已提前授权 P21 完成后直接执行该组合 L3，无需再次询问**；P20 单独组级 L3 仍未执行；合并/推送/预览重建仍需用户另行明确批准。**本节原「P20+两组」条文保留为历史；与本节注记/§27 冲突处以 2026-12-17 调整与 §27 为准。**

### 26.1 组合候选范围与候选冻结

- **组合候选构成（2026-12-17 调整）**：当前组合候选 = `master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs；资料与配置组/系统管理组未启动、不纳入本次组合候选。原「P20+两组」范围保留在历史条文中，以本项与 §27 为准。
- **P20 分支先冻结**：P20 团队先完成 Wave 7 非 L3 门禁（T9 独立审查 08/F03/F04 等关闭、T6R 筛选区修补（P20-32）、T7 L2、T8 评审、T10 closeout docs），随后冻结 P20 分支/最终 SHA，不再改动；**P20 单独组级 L3 记为「未执行（延后至组合候选）」**，不得写成通过。
- **closeout 文档入候选**：P20 与两组的验收记录、测试台账引用、`AUDIT_FINDINGS`、`E2E_FLAKE_LEDGER`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`DECISION_LOG` 回写、设计复评结论与指针等 closeout 文档必须随组合候选 SHA 提交；候选内 closeout 文档标 L3「未执行（以 `.local` 台账与用户报告为准）」。组合 L3 通过后默认不得追加任何提交（含 docs）；如确需 docs-only 回写，须用户事先明确批准并登记为唯一例外（不改代码/测试/迁移，旧 L3 结果仍绑定原代码树），不能默认。

### 26.2 组合候选 L3 执行口径

- 在**组合候选 SHA** 上执行完整 `npm run test` + 完整 `npm run test:e2e`：主套件、目录套件**分别执行、分别记录、分别判定**；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`。该次 L3 作为 **P20+P21 的合并门禁**（2026-12-17 调整；原「P20 与两组」范围保留为历史）；任一失败即组合 L3 未通过。
- 组合 L3 数字/证据只落 `.local/` 测试台账与用户报告；**组合 L3 通过 ≠ FL 关闭 ≠ 可合并**；合并/推送/预览仍需用户明确批准，不自动合并。
- 三个结论分离：组合 L3 是否通过（SHA/命令/数字）、FL 是否可归因/关闭（台账）、是否可合并（用户批准 + 验收 + 证据边界）不得互相替代。

### 26.3 失败与重跑

- 失败立即冻结 trace/error-context/截图/JSON 报告/API 日志到 `.local/evidence/`（不进 Git），分类 **产品/测试/环境/共享状态**；缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；`repeat5` 通过不覆盖首次失败，不得据此关闭 FL 或宣称通过。
- 产品/测试/环境修复都必须落新提交（新 SHA），在**新 SHA** 上重做**完整**组合 L3，不得只重跑失败 spec；同 SHA 同条件只允许一次常规 L3，禁止反复全量碰绿；每批默认最多 2 次，第 3 次须队长/用户批准并在台账登记原因。
- 测试代码修改先证明旧写法稳定失败或规格已变更；禁止删断言、加固定 sleep/retries/fixme、放宽阈值；`impact-map` 先行；测试改动与产品改动同等评审/登记。

### 26.4 例外批准

- P19 FL-09 等既有例外不自动延续到 P20 或组合候选；若组合候选仅剩既有 FL 等需豁免项，须用户**针对组合候选重新明确批准**，按原始数字记录、不写全绿、FL 保持 OPEN；未获批准不得以既有例外作为组合 L3 通过或合并依据。

### 26.5 证据绑定与补验

- P20 证据/视觉结论仍绑定 P20 分支 SHA（及原采集条件）；组合候选 L3 通过不替代 P20 的独立验证/评审/视觉结论。
- 资料与配置组/系统管理组未启动、不纳入本次 P20+P21 组合候选（其后续改造的补验规则另行约定）。**P21 改动若触及 P20 页面、共享组件或测试面，须对受影响面补验（T7 功能/回归、T9 视觉/设计复评、T8 代码评审），不得直接沿用 P20 原证据**；补验范围与结论记录到 `.local` 与验收记录。

### 26.6 非 L3 门禁与停止条件

- P20 仍须完成 Wave 7 非 L3 门禁：T9 独立审查第 08 项/F03/F04 等关闭、T6R 筛选区修补（P20-32）、T7 L2、T8 评审、T10 closeout docs；上述门禁未完成前不得进入组合候选。
- 本次组合候选按 P21-20 组建：P20 非 L3 门禁与 P21 实现/独立评审完成后，在 P21 最终候选 SHA 上执行组合 L3；资料与配置组/系统管理组未启动、不纳入（原「待两组 requirements/改造完成」条文保留为历史）。交由 T8 或治理指定执行者在组合候选 SHA 上执行 L3；组合 L3 结果只落 `.local` 与用户报告；不合并/不 push/不重建预览，除非用户明确批准。

**组合候选状态（2026-12-17 T10 L3 R1 收口）**：P20 非 L3 门禁已完成（Wave 7 收口）；P21 实现/独立验证/评审/视觉完成（T7 L2 pass t34、T9 视觉 pass t37、T8 终审 pass t39）；P20 a11y 修复 `e61a92e7`（t31）关闭 FL-05（T7 t33/L2）；**P20+P21 组合 L3 R1 已执行·未通过（`codex/p20-p21-candidate` / `d2c3340b`）**：完整 `npm run test` 1149/1147 pass/2 fail/exit 1；完整 `npm run test:e2e -- --retries=0 --workers=1` 主 711/6 fail、目录 22/22、总 exit 1；8 失败=产品 2（E3 P21 列序、E6 P20 报表历史）+ 测试 3 项（U1、U2、E1+E2）+ FL-09/FL-20（环境/性能，保持 OPEN）；同 SHA 不重跑。修复提交 **`36f7483b`**（T6R t42/T5 t43/T2 t44/T3 t45/T1 t50；T8 review-t42–t45 pass、T7 t51 定向 pass、五项定向关闭；FL-09 T7 隔离 2/10（52–62ms）、FL-20 12/12 未复现）；**完整 L3 R2 待 closeout docs 入新候选 SHA 后由 T10 按 P21-20 执行**（用户 2026-12-17 已提前授权直接跑；主/目录分别、`retries=0`、`workers=1`、独立临时库；结果只落 `.local/p21-test-ledger.md` 与用户报告；L3 通过后不追加提交）；**FL 例外须用户针对组合候选明确批准（不自动沿用）**；**P20+P21 组合候选 R1 未通过、R2 待跑；未验收、未合并/未 push/未重建预览；061 未应用**。P20 单独 L3 仍未执行、P20 未验收；资料与配置组/系统管理组未启动、不纳入。

## 27. P21 入出库柜号功能优化发布单元（2026-12-17 用户确认生效；与 P20 组合 L3）

> **2026-12-17 收口状态**：P20+P21 组合候选 `8a6fbf65` 经用户批准以 `--no-ff` 合并 master（merge **`1c05015c`**）并 push；组合 L3 R2 通过（完整 `npm run test` 1149/1149、完整 `npm run test:e2e -- --retries=0 --workers=1` 主 717/717 + 目录 22/22，exit 0，无重试/无 flaky）；常驻预览已重建于 master `1c05015c` 且 061 已应用；P20 单独 L3 仍未执行（以组合 L3 为准）；FL-05 关闭、FL-09/FL-20 保持 OPEN；合并后未改产品/测试/迁移；P20/P21 用户验收待定。

> **本节经用户 2026-12-17 确认生效**：D1–D7 全部按建议；P20 未执行的组级 L3 与 P21 L3 在 P21 最终候选合并执行，用户提前授权 P21 完成后直接执行、无需再次询问（`DECISION_LOG` P21-19/P21-20）。不改变 L0/L1/L2/L3 的定义与覆盖，不追溯既有 P20/P19/P18 规则。依据 `DECISION_LOG` P21、[`P21_SPEC.md`](P21_SPEC.md)、[`P21_ACCEPTANCE.md`](P21_ACCEPTANCE.md) 与批次表 P21。
>
> **当前状态（2026-12-17 T10 L3 R1 收口）**：P21 requirements 已确认；**实现/独立验证/评审/视觉完成**（A+B 已实现；T7 L2 pass t34、T9 视觉 pass t37、T8 终审 pass t39；FL-05 关闭）；**L3 R1 已执行未通过（`d2c3340b`；P21-23）；修复 `36f7483b`（T8 t42–t45 pass、T7 t51 定向 pass）；完整 L3 R2 待新候选**（用户 2026-12-17 已提前授权直接跑）；FL-09/FL-20 保持 OPEN、例外须用户针对组合候选明确批准；**未合并/未推送/未重建预览/未最终验收**。T10 R1 收口只改 docs 与 `.local` 台账/报告，未改产品/测试/迁移、未跑测试/构建/L3、未 commit/push。合并/推送/预览重建仍需用户另行明确批准。
>
> **与 P20-33 的关系（2026-12-17 更新）**：按用户 2026-12-17 与 P21-20，P20 未执行的组级 L3 与 P21 L3 合并，在 P21 最终候选（`master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs）统一执行一次；资料与配置组/系统管理组未启动、不纳入本次组合候选；P20-33 原「P20+两组」范围保留并注明被 P21-20 调整；P21 不自动沿用 P19/P20 既有 FL 例外。
>
> **round 2 收口（2026-12-16，历史）**：P21 requirements 的 T7/T8 round-1 findings 关闭；T7 round-2 复评 **pass**（`review-t7-r2.md`）；T8 round-2 `needs_revision` 仅 `DECISION_LOG` 格式 residue（`review-t8-r2.md`），修复后 T8 窄复核 **pass**（`review-t8-r3.md`）；报告 `.local/evidence/p21-requirements/spec-revision-r2.md`。评审 pass 仅指 requirements 文档评审，不代表用户确认/验收通过；**2026-12-17 用户确认后本节已生效（见上）**。

### 27.1 子批执行边界（生效）

- P21 的 A（061/接口/契约/表单/列表/预览/详情/记录/导出）与 B（搜索/筛选/多趟查询/去重）可在实现期分期开发验证，但**属同一个 P21 发布/验收单元**，不按 A/B 各自合并或验收。
- 实现子批只跑 `npm run check:preflight`（L0）+ 定向 API/单测 + L1 受影响 E2E（`test:e2e:impact`；`impact-map` 先行，无映射 fail closed；`packages/contracts`/`apps/web/src/pages`/`components` 映射 `all` 时按合同定向、实测存在且已映射的 spec 集并记录清单）；**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`**。子批 L2 不等于组级 L3。
- **迁移相关**：061 up/down/再 up、旧库 409、历史空值/数据指纹/结构核对必须完成；**旧库首趟未传/空/null 不套计划默认、仅显式非空 409、`p61Ready` 先判 `p51Ready`/表存在（未 053 不 500）**；实施期 `npm run openapi` 生成物纳入 diff；迁移链 9 文件（`p18-display-scheme.test.ts` 必须改）与新增 P21 测试按 `P21_SPEC` §4.9；不删/不放宽旧断言。
- **键盘验证边界**：沿用 P20 T12-F-04 裁决②（`DECISION_LOG` P20-35 / `P20_ACCEPTANCE` T12-F-04）——P21 不新增专门键盘 E2E；由非实现者一次性只读 probe + 手动键盘步骤逐项记录 A1–A10 适用项并独立复验；既有键盘/焦点 E2E 保留回归；若确需新增键盘 E2E，须用户/队长批准并登记原因。
- **独立验证/评审**：T7 功能验证、T8 代码评审、非实现者设计理念审计（1440/1280；如用户确认的团队配置不使用 T9 编号，则以合同指定非实现者执行）；`needs_revision`/`reject` 未关闭不得进入下一阶段；实现者不得给自己签评审/视觉通过；测试/产品修复同等评审/登记。
- 所有子批工作仅使用隔离测试库/隔离服务（不写开发样本/常驻预览/生产）；证据/截图/量测/失败冻结/测试台账只落 `.local/evidence/p21-*` 与 `.local/`（不进 Git）；验收后清理临时库/进程。

### 27.2 候选、L3 与冻结（生效；P20+P21 组合，用户 2026-12-17 提前授权）

- **L3 安排（P21-20；已确认）**：P20 未执行的组级 L3 与 P21 L3 在 **P21 最终候选 SHA（= `master@73dd6d86` + P20 累计代码 + P21 柜号实现/测试 + 全部 P20/P21 closeout docs）** 合并执行一次完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。**用户已提前授权 P21 完成后直接执行该组合 L3，无需再次询问。** 资料与配置组/系统管理组未启动、不纳入本次组合候选；P20 单独组级 L3 仍未执行。
- 候选必须含 **P20+P21 累计代码/测试 + 全部 P20/P21 closeout docs**（验收记录、测试台账引用、`AUDIT_FINDINGS`/`E2E_FLAKE_LEDGER` P20/P21 段（如适用）、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`DECISION_LOG` P20/P21 回写、设计审计结论与指针）；候选内先写实现/独立结论，L3 结果只落 `.local` 与用户报告；**L3 后默认不追加提交（含 docs）**；确需 docs-only 回写须用户事先批准并登记，不改代码/测试/迁移。
- **通过/例外**：组合 L3 通过 ≠ FL 关闭 ≠ 可合并；合并/推送/预览需用户明确批准。P21 不自动继承 P20-33 或任何既有 FL 例外；组合候选若仅剩既有 FL 等需豁免项，须用户针对本组合候选另行明确批准、按原始数字记录、FL 保持 OPEN。P20/P21 证据仍绑定各自分支；P21 改动触及 P20 已验面须补验，不得直接沿用 P20 原证据。默认每批最多 2 次常规 L3、第 3 次须队长/用户批准并登记原因；同 SHA 同条件只允许一次常规 L3；禁止反复全量碰绿。

### 27.3 失败与重跑（生效）

- 失败立即冻结 trace/error-context/截图/JSON/API 日志到 `.local/evidence/p21-l3/<轮次>/`（不进 Git），分类 **产品/测试/环境/共享状态**，缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；`repeat5`/重试通过不覆盖首次失败，不得据此关闭 FL 或宣称通过。
- 产品/测试/环境修复都必须落新提交（新 SHA），在**新 SHA** 上重做完整组合 L3，不只重跑失败 spec；测试改动先证明旧写法稳定失败或规格已变更；禁止删断言/加固定 sleep/retries/fixme/放宽阈值；测试改动同等评审/登记；首跑失败/重试通过登记 `E2E_FLAKE_LEDGER` P21 段。
- 三个结论分离：L3 是否通过（SHA/命令/原始数字/主目录分别）、失败/FL 是否可归因/关闭、是否可合并（用户批准+验收+证据）；数字/证据只落 `.local`；不自动 merge/push/重建预览；合并/推送/预览需用户明确批准。

### 27.4 L3 前检查清单（生效；实现/独立验证/评审/视觉已完成；L3 R1 未通过；修复 `36f7483b`；L3 R2 待新候选）

- [x] 用户确认 P21 方案、D1–D7 全部按建议、A+B 同批统一验收、C/计费不做边界及 P20+P21 组合 L3/提前授权（2026-12-17，P21-19/P21-20）
- [x] W1/W2/W3 实现、迁移 061 up/down/旧库/指纹/结构、契约/OpenAPI、测试同步完成（T2/T3/T6R；T8 t39 核对 47ca3862..HEAD 129 files、迁移 122/61/最新 061）；独立验证/评审无未关闭 blocker/high/medium（T7 L2 t34 pass、T8 各评审与终审 t39 pass）；设计审计 0 principle gap（T9 t27→t35→t37；F-01/F-02 关闭；low 残余 R-01/R-02/R-03/F-03/F-04 保留）；impact-map 无需改（`tests/e2e/` 前缀已映射 all）
- [x] 计数 40/15/23/7（routes/侧栏/权限/页面零 diff，以 diff 核对；未单跑计数脚本）、迁移 122/61/最新 061、无新路由/侧栏/权限/角色/写接口、无新 UI 库/字体/依赖；不改库存/流水/有效量/状态机/报表/端侧；无 C/计费实现（T8 t39 §1）
- [x] 旧 URL/旧参数/旧列 key/保存视图/默认视图/`viewToken`/导出三范围/旧能力回归：T7 L2 43 spec/209 首跑通过（含 `list-default-view` 16、`web-list-preferences` 3、`web-lists` 8、`list-preview` 3、`web-exports` 5、`p5-1-trips-plan` 7、`p5-2-owner-statements` 7 等）；**边界：R05/报表既有 spec（`reports-*`）未在 T7 L2 受影响清单运行，留组合 L3**；P20 与历史验收未改写；旧库/历史零回填（p21-migration 2/2）
- [x] 同车号换车无 `containerNo` 旧 200 unchanged / 携带 `containerNo` 422 `TRIP_VEHICLE_UNCHANGED`（p21-trip-container；T9 t37 换车/同车号提示）；`PATCH` 仅柜号仅 API 契约、确认弹窗为主要编辑入口；`mergeColumns` 仅 inbound/outbound 归一化（T6R 单测 8 kind × 5 组旧偏好 deepEqual）、T7 L2 `list-default-view`/`web-list-preferences` 回归；导出保持既有可见列（`web-exports` 5/5）；详情单据信息空柜号局部 `—` 不改共享 helper（T8 review-t15）
- [x] 旧库首趟未传/空/null 成功且不套计划默认、仅显式非空 409（p21-trip-container 真实 060 fixture 四路径；T9 t37 真实 060 Web F-02 关闭）；`matchedTotals` 仅 productCodes 组合返回（p21-list-search）；历史全空多趟导出 `第N趟 —`（p21-export）；`p61Ready` 未 053 不 500（p21-migration 052 fixture）；审计/`trip-summaries` 回归（p5-3-audit-registry、p5-1-trip-summary 3/3）
- [x] 证据：`.local/evidence/p21/`（T1/T2/T3/T6R/T7/T8/T9 报告/日志/截图/JSON）、`.local/p21-test-ledger.md`（已建立）、迁移演练（`p21-migration`）、双宽截图/几何（T9 t27 105 张 + t37 32 张；76/90；76/90）、A1–A10 适用项（T9 a11y.json + T7 t33 probe）、导出回读（p21-export + T9 XLSX）、失败冻结/隔离记录（`t7/fl05/`）；T7 L2/T9 证据日志含 `exit_code`（T8 t20 F-02）；未执行项（L3 等）如实记录，不写成通过
- [ ] **P20/P21 closeout docs 入组合候选 SHA 并标 L3 未执行/待执行（T10 R1 收口 docs 已写，待在最终候选 SHA 提交/冻结）；`retries=0`、`workers=1`、独立临时库、先清端口与 `maozhi_test_*`；合并/推送/预览等待用户明确批准；不自动沿用 P20-33 原组合范围/FL 例外（若组合候选仅剩既有 FL 等需豁免项，须用户针对组合候选另行明确批准）**
- [ ] **当前状态（2026-12-17 T10 L3 R1 收口）**：实现/独立验证/评审/视觉已完成（T7 L2 pass t34、T9 视觉 pass t37、T8 终审 pass t39）；`P21_ACCEPTANCE` 78 行按证据更新（已执行·通过/部分；保持既有）；FL-05 关闭（`e61a92e7` + T7 t33/L2）；**L3 R1（`d2c3340b`）未通过**：完整 `npm run test` 1149/1147 pass/2 fail/exit 1；完整 `npm run test:e2e -- --retries=0 --workers=1` 主 711/6 fail、目录 22/22、总 exit 1；8 失败=产品 2（E3/E6）+ 测试 3 项（U1/U2/E1+E2）+ FL-09/FL-20；同 SHA 不重跑；**修复 `36f7483b`**（T8 t42–t45 pass、T7 t51 定向 pass、五项定向关闭）；FL-09 保持 OPEN（T7 隔离 2/10、52–62ms）、FL-20 保持 OPEN（12/12 未复现）；残余 R-01/R-02/R-03/F-03/F-04 等 low/边界保留、不写成已关闭；**待做：closeout docs 入最终候选 SHA（含 P20+P21 累计代码 + 全部 P20/P21 closeout docs）→ 由 T10 按 P21-20 执行一次完整 P20+P21 组合 L3 R2（完整 `npm run test` + 完整 `npm run test:e2e` 主/目录分别、`retries=0`、`workers=1`、独立临时库、清端口/`maozhi_test_*`）→ 结果只落 `.local/p21-test-ledger.md` 与用户报告**；FL 例外须用户针对组合候选明确批准；L3 通过后不追加提交（含 docs）；合并/推送/预览重建仍须用户明确批准；不写验收/L3/合并通过。

## 28. P22 系统管理 B + 侧边导航 + 库存查询内边距发布单元（2026-12-17 用户确认生效）

> **本节经用户 2026-12-17 确认生效**（用户“按建议”）：①系统管理 B 六视图；②侧边导航；③库存查询内边距；**三项属同一个 P22 发布单元**，全部完成后在最终候选 SHA 上执行**一次完整组级 L3**。依据 `DECISION_LOG` P22-1…P22-22、[`P22_SPEC.md`](P22_SPEC.md)、[`P22_ACCEPTANCE.md`](P22_ACCEPTANCE.md) 与批次表 P22。不改变 L0/L1/L2/L3 的定义与覆盖，不追溯既有 P20/P21 规则。
>
> **当前状态（2026-12-17 T10 收口；用户 17:35 新指示：L3 暂缓）**：requirements 已确认；**实现/独立验证/评审/视觉完成**（T2/T3/T6R/T7/T8/T9；候选 `92ef9132`，T1 docs `71fc6ca8`；G-1 closed、principle gap 0；T7 t20 定向 134/134、t23 G-1 定向 20/20 + preflight/build exit 0；T8 评审全 pass；T9 t24 审计门禁通过）；**用户验收未做；组级 L3 未执行——按用户 2026-12-17 17:35 新指示，P22 组级 L3 暂缓，与 P23「资料与配置组专项整改」合并候选一起执行；P22 单独 L3 未执行；未合并/未推送/未预览**；T10 只改 docs 与 `.local`，未改产品/测试/迁移/契约、未跑测试/构建/L3、未 commit/push。**不启动资料与配置组**（P23 由用户另行安排）；B9 不做；P21 已合并（master `1c05015c`，组合 L3 R2 通过）不重做；合并/推送/预览/迁移应用（本批无新迁移）均需用户另行明确批准。

### 28.1 子批执行边界（生效）

- **同一发布单元**：系统管理 B 六视图、侧边导航、库存查询内边距可在实现期按子批开发验证，但**不按子项各自合并或验收**；三者全部完成、独立验证/评审/设计审计通过后，才进入最终候选与组级 L3。
- **子批建议**：P22-W1 契约/API/OpenAPI（T2：审计 `category`/`actor`/映射、列表/统计/时间线/导出同源、API/契约测试）；P22-W2 系统管理 Web（T3：账号/健康/备份/期间/高级；操作记录 Web B 另派）；P22-W3 导航（T6R：23 项图标/分组纯文字/折叠保持/1280 滚动/可发现性 + 导航 E2E）；P22-W4 库存查询内边距（T6R：24px + 补偿；T7 量测）；P22-W5 测试同步/独立验证/评审/设计审计；P22-W6 closeout docs 入最终候选 + 一次完整组级 L3。契约由 T2 单改；Web 操作记录与系统管理五视图分文件并行；同一时间只允许一个构建/E2E 运行者（T7 统一构建）。
- **子批只做 L0/L1/L2**：`npm run check:preflight`（L0）+ 定向 API/契约测试 + 定向 Web 单测 + `npm run test:e2e:impact`（L1；impact-map 先行、无映射 fail closed；`packages/contracts`/`apps/web/src/pages`/`components` 映射 `all` 时按派发合同列出的定向 spec 集并记录清单）+ `npm run build`（L2，由 T7 统一构建）；**禁止子批跑完整 `npm run test` / 完整 `npm run test:e2e`**；子批 L2 不等于组级 L3。
- **契约/OpenAPI**：T2 运行 `npm run openapi` 重生成 `docs/api/openapi.json`/`ENDPOINTS.md` 并纳入实现提交；新增 `category`/`actor` 与映射全量测试（含 `master.owners`、`stock.bucket_switch.*`、`stock.rough_location.update`、`handoff`、未注册/历史动作、`actor` 精确匹配、跨页同源、operator 权限、raw 保护）；**无新迁移**。
- **键盘验证边界**：沿用 P20 T12-F-04 裁决②——不新增专门键盘 E2E；月份选择、导航折叠浮层/滚动、更多菜单、抽屉/弹窗焦点由 T7/T9 一次性只读 probe + 手动步骤逐项记录并独立复验；既有键盘/焦点 E2E 保留回归；如确需新增键盘 E2E，须用户/队长批准并登记原因。
- **独立验证/评审/设计审计**：T7 功能验证/L2/量测；T8 代码/契约/权限/不变量评审；非实现者设计理念审计（1440/1280；principle gap 必须修复，acceptable deviation 记录理由与影响）；`needs_revision`/`reject` 未关闭不得进入下一阶段；实现者不得给自己签评审/视觉通过；测试/产品修复同等评审/登记。
- **证据与隔离**：所有子批只用隔离测试库/隔离服务（不写开发样本库、常驻预览库或生产）；截图/量测/失败冻结/测试台账只落 `.local/evidence/p22-*` 与 `.local/`（不进 Git）；验收后清理临时库/进程；不启动资料与配置组。

### 28.2 候选、L3 与冻结（生效）

- **组级 L3 安排（用户 2026-12-17 已确认；17:35 新指示调整时机）**：三项全部完成、独立验证/评审/设计审计通过且 findings 关闭后，原定在**包含 P22 三项累计代码/测试 + 全部 P22 closeout docs** 的最终候选 SHA 上执行**一次完整组级 L3**；**用户 2026-12-17 17:35 新指示：P22 组级 L3 暂缓，与 P23「资料与配置组专项整改」一起在合并候选上执行；P22 单独 L3 未执行**（P23 的 L3 口径与候选构成以用户对 P23 的指示/后续决策为准；本段不预写 P23 范围）。完整 L3 仍为：完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即 L3 未通过；**P22 与 P21 无组合关系**（P21 已合并）。
- **候选构成与冻结**：最终候选必须含 P22 三项累计代码/测试 + 全部 P22 closeout docs（验收记录、测试台账引用、`AUDIT_FINDINGS`/`E2E_FLAKE_LEDGER` P22 段（如适用）、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`DECISION_LOG` P22 回写、设计审计结论与指针、P19/P20/P21 密度注记）；候选内先写实现/独立结论，**L3 结果只落 `.local/evidence/p22/l3/`、`.local/p22-test-ledger.md` 与用户报告**；**L3 启动后候选冻结；L3 后默认不追加提交（含 docs）**；确需 docs-only 回写须用户事先明确批准并登记（不改代码/测试/迁移）。
- **通过/例外**：**组级 L3 通过 ≠ FL 关闭 ≠ 可合并**；合并/推送/预览/迁移应用（本批无新迁移）需用户明确批准，不自动执行；**既有 FL（FL-09/FL-20 等）不自动沿用**，若最终候选仅剩需豁免项，须用户针对 P22 候选另行明确批准、按原始数字记录、不写全绿、FL 保持 OPEN；默认每批最多 2 次常规 L3、第 3 次须队长/用户批准并登记原因；同 SHA 同条件只允许一次常规 L3；禁止反复全量碰绿。
- **三个结论分离**：①组级 L3 是否通过（SHA/命令/原始数字/主目录分别）；②失败/FL 是否可归因、是否关闭（`E2E_FLAKE_LEDGER`）；③是否可合并（用户明确批准 + 验收 + 证据边界）不得互相替代。

### 28.3 失败与重跑（生效）

- 失败立即冻结 trace/error-context/截图/JSON 报告/API 日志到 `.local/evidence/p22/l3/<轮次>/`（不进 Git），分类 **产品/测试/环境/共享状态** 并写判定理由与证据；缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；`repeat5`/重试通过不覆盖首次失败，不得据此关闭 FL 或宣称通过。
- 产品/测试/环境修复都必须落新提交（新 SHA），在**新 SHA** 上重做**完整**组级 L3，不只重跑失败 spec；测试改动先证明旧写法稳定失败或规格已变更；禁止删断言/加固定 sleep/retries/fixme/放宽阈值；`impact-map` 先行；测试改动与产品改动同等评审/登记；首跑失败/重试通过登记 `E2E_FLAKE_LEDGER` P22 段。
- 失败证据与数字只落 `.local`；不自动 merge/push/重建预览；合并/推送/预览/迁移应用需用户明确批准。

### 28.4 L3 前检查清单（2026-12-17 T10 收口更新；不预写通过）

- [x] 用户 2026-12-17 确认“按建议”：三项同一发布单元、全部完成后一次完整 L3；不启动资料与配置组；筛选拖动/宽度偏好不做；合并/推送/预览/迁移应用另行批准（`DECISION_LOG` P22-1…P22-16）
- [x] T2 审计契约/API/OpenAPI：`category`/`actor`、映射全量（140 动作→business 91/identity 15/configuration 34）、列表/统计/时间线对象/导出同源、跨页/组合/未注册/operator/raw 测试；无新迁移；OpenAPI 生成物已随实现提交（T2 t2、T8 t7 review pass、T7 t14/t20 单测/定向）
- [x] T3 系统管理 Web 五视图 +（另派）操作记录 Web：账号四态互斥/更多菜单/唯一主操作/不做跳转；健康可用性/覆盖度；备份子视图无 URL；期间并排/键盘/滚动；高级仅文案；审计分类/操作人/布局/同源消费（T3 t3/t6/t12/t17/t21；T8 t8/t9/t13/t19/t22 pass；T7 t20/t23；T9 t24）
- [x] T6R 导航：23 项映射图标/分组纯文字/折叠保持/1280 滚动+底部固定+可发现性/48px 顶栏；受影响导航 E2E 同步（T6R t4/t16 `81a61011`/`78922e50`；T8 t10/t16 pass；T7 t20 sidebar-ia 8/8、shell-p12 6/6、sidebar-table-layout 2/2；T9 审计 aligned）
- [x] T6R 库存查询内边距：24px + 16px 最小补偿（净 +4px）；T7 实测 1440 首行 386/可见 9 行、1280 首行 412/可见 6 行（门槛 7/5、≤480/≤540）不破；不缩字号/不隐藏/不改阈值（T7 t14/t20、T8 t9、T9 审计）
- [x] 测试同步：审计/账号/维护/系统/导航/库存查询 spec 更新与新增断言；不删/不放宽；`impact-map` 无新增/改名未变；无 retries/sleep/fixme；无专门键盘 E2E（T7 t20/t23 首跑 134/134、20/20；`E2E_FLAKE_LEDGER` P22 段）
- [x] 不变量实测：40/15/23/7；迁移 122/61/最新 061（无新迁移）；无新路由/菜单/权限/角色/写接口/依赖；不改库存/单据/期间/备份/库存切换写链与权限；不改 P12/P19/P20/P21 历史（T7 `r2-static-check.json`/`g1-static-check.json`）
- [x] T7：统一 `npm run build` + L0/L1/L2 定向验证 + 1440/1280 截图/量测（系统管理六视图、导航、库存查询）——t20（`78922e50`）/t23（`92ef9132`）preflight+build exit 0、定向 134/134 与 20/20；T8：代码/契约/权限/不变量评审全 pass；非实现者 T9：设计理念审计（六视图+导航+库存查询；G-1 经 T3 t21/T8 t22/T7 t23/T9 t24 **closed**，principle gap 0；7 acceptable deviations、R-2…R-7/D-1/F-04 如实保留，详见 `P22_ACCEPTANCE` §11）
- [x] closeout docs 已更新（T10 t25：`P22_ACCEPTANCE`、`P22_SPEC`、`DECISION_LOG` P22-17…P22-22、`AUDIT_FINDINGS` AF-P22-*、`E2E_FLAKE_LEDGER` P22 段、`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER`/`P12_ACCEPTANCE`、本节、`.local/p22-test-ledger.md`、`.local/evidence/p22/t10/closeout.md`）；**不写 L3/验收/合并通过**
- [ ] **组级 L3 暂缓（用户 2026-12-17 17:35 新指示）**：P22 组级 L3 暂缓，与 P23「资料与配置组专项整改」一起在合并候选上执行；**P22 单独 L3 未执行**；届时仍按完整 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库、清端口与 `maozhi_test_*`）执行；结果只落 `.local` 与用户报告；失败立即冻结/分类/缩小复现/新 SHA 完整重做；不自动第 3 次
- [ ] 合并/推送/预览/迁移应用待用户另行批准；不启动资料与配置组（P23 由用户另行安排）；B9 不做；FL 例外须用户针对合并候选明确批准（不自动沿用；FL-05 维持关闭、FL-09/FL-20 维持 OPEN）
- **当前状态（2026-12-17 T10 收口）**：实现/独立验证/评审/视觉完成（候选 `92ef9132`；G-1 closed、principle gap 0；无 open blocker/high/medium）；用户验收未做；**P22 组级 L3 暂缓（与 P23 合并候选一起）、P22 单独 L3 未执行**；未合并/未推送/未预览；T10 只改 docs 与 `.local`；**不写 L3/验收/合并通过**。执行状态摘要：S-1 子批只做 L0/L1/L2，未跑完整 test/完整 E2E；T7 定向验证与 T9 审计均非 L3；L3 结果（届时）只落 `.local`/用户报告；失败冻结/分类/新 SHA；FL 例外需用户针对合并候选批准；不自动第 3 次。

## 29. P23 资料与配置组专项整改与视觉重构发布单元（2026-12-17 用户委托生效；与 P22 组成合并候选）

> **本节依据用户 2026-12-17 委托与确认生效；Wave 0 收口补充（T1）已入**：P23 = 资料与配置组专项整改与视觉重构（基础资料/业务配置/条码目录，18 项全部处理，视觉方向按 A/B 确认）；**P22 L3 暂缓，P22+P23 组成一个合并候选，在合并候选 SHA 上执行一次完整 L3（T7 唯一执行者）**；P22 单独 L3 未执行（见 §28 与 `DECISION_LOG` P22-21）。依据 `DECISION_LOG` P23-1…P23-56、[`P23_SPEC.md`](P23_SPEC.md)、[`P23_ACCEPTANCE.md`](P23_ACCEPTANCE.md) 与批次表 P23。不改变 L0/L1/L2/L3 的定义与覆盖，不追溯既有 P20/P21/P22 规则。
>
> **当前状态（2026-12-17 Wave 0 收口补充，T1）**：Wave 0 规格/决策/验收/台账/材料复核已交付；**18 项复核已提交（T2/T3/T5/T6R/T7/T8：全部成立/部分成立、无漏项）；新增 A-01/S1/S2/S3 纳入本批；G-01/G-02/G-03 登记既有缺口/注记；T1 收口已完成（含 T9 基线引用/对齐项关闭；只改 docs 与 `.local`）**；**T9 Wave 0 基线已完成（170 图/26 场景；G9 接受为 `5ba47cda` 基线证据、不重拍；9 缺口/10 模拟态见 `P23_ACCEPTANCE` §5.3）；设计复评未做（Wave 5 改版后同场景/同夹具重拍）；Wave 1 初版完成（T2 t10）、T8 评审 needs_revision（t11）；T2 t17 修复已交（实际改动以 git diff 为准；F-01/F-02/F-03/F-04 待 T8 t18 复核/未关闭；F-05 闭合；F-06 T7 最终态 L2 待办；F-07 残余保留）；Wave 2 T3 t21 修复已交、T8 t22 复核 **pass**（F-01–F-07/F-09–F-13 关闭；F-08 密度/双宽/200%/键盘留 T7/T9 实测；Low 残余：导出禁用 Tooltip 焦点、owner-capability 标题取 baseline、refreshLatest 极端竞态、批次抽屉去默认 X；E2E `master-p23` 15/15、5 spec 跨轮 40/40、retries=0/workers=1/独立临时库；T7 仍需独立最终 L2；新增 untracked 随实现提交/未提交，队长统一提交）；Wave 3 T6R 实现完成、T8 t28 复核 **pass**（F-01/F-02/F-03/F-04/F-06 关闭；`CustomFieldEditor` 内部 `useIsAdmin` 防御未加 → Low residual，不阻断/无需另派；F-05 残余→T7 收口 L1/L2（新 12 例）、T9 200%/B 视觉、T3/T9 `displayOrderHint`）；T6R 代码已随候选 `8a21d449` 由队长提交（与 T3/T5/T2 handoff 一并）；Wave 4 T5 评审通过（T8 t26 **pass**；F-01 含 T2 t24 复核通过、F-02/F-03/F-04/F-05 关闭；F-06 Low 证据残余→T5/T7 重存带 `EXIT_CODE` 日志，T7 最终 L2 t29 记录 SHA/exit；E2E 22/22 跨两次独占；A-01 未放宽；3 新文件已随候选提交；候选 `8a21d449` 由队长提交）；T7 impact-map 收口完成（t16：169 spec 全显式、14/14 pass）；T7 最终 L2（t29，候选 `8a21d449`）**未通过**（主 60/67=7 failed、目录 30/31=1 failed；隔离 6 failed/2 passed 确定性，不新增 FL；8 失败分类：①图标可访问名→T6R t31；②严格定位/时序→T6R t31；③映射 409 loading 持续待定位→T6R/T8；④`catalog-abandon:40` A-01 旧口径→T5 t32；无业务写链/库存/发布/权限回归、A-01 未放宽；F-08：1440=10/1280=7 行，硬门槛达标、1280 目标 9 未达记残余，客户/货主 1280 状态+电话+3 键可见/列宽 976/无横滚；T6R t31 T8 t33 **pass**（可访问名/关闭守卫/409 非卡死/测试时序；无 finding；5 文件；16/16 exit 0；preflight/tsc/单测 18/18）；T5 t32 T8 t34 **pass**；**候选 `cbe95baa` + docs `be3ecf9f`（HEAD）已由队长提交**；**T7 最终 L2 复验 t35（候选 `cbe95baa`/`be3ecf9f`）严格未通过**（t29 8 失败已全部修复验证通过：configuration-p23 12/12、numbering 4/4、catalog-abandon 2/2、目录 31/31；主 27 spec/136 tests 134 passed/2 failed；仅剩 2 条旧 spec 测试漂移：`boundary.spec.ts:141`「共 605 条」strict 2、`product-code-hidden.spec.ts:53` 外部编码已移入“更多筛选”；非产品、repeat5 0/5 确定性、不新增 FL；F-08 10/7 行，硬门槛达标、1280 目标 9 未达残余；F-06 证据已补齐：全部日志 exit_code+关键 *-exit.txt；Web 148/148、API 45/45；16 截图）；**T3 t36 两 spec 修复 → T8 t37 复核 pass；候选 `86dbb1bf`（代码）+ `f9fc102e`（docs，HEAD）已由队长提交、工作区干净；T7 t38 最终 L2 定向复验 **通过**（主 5 spec/35 tests 35/35、目录 2 spec/11 tests 11/11 exit 0；等效主 136/136、目录 31/31；Web 148/148、API 45/45；F-08 1440=10/1280=7 硬门槛通过、1280 目标 9 残余；16 截图；F-06 日志 exit 齐；无失败、无新增 FL；**L2 通过 ≠ L3/验收/合并**）；**T9 t30 审计完成：needs_revision、principle gap=1（PG-1 blocker：业务字典 B 长名称+500 字备注表宽 5160、表头竖排、操作列非 fixed 不可达；短备注+长名称 1280 仍「更多」裁切）**；**T6R t40 修复 → T8 t41 pass；候选 `6514d95f`（代码）+ `47835497`（docs，HEAD）已由队长提交、工作区干净；T7 t42 定向 L2 **通过**（主 6 spec/39 tests 39/39；configuration-p23 13/13、numbering 4/4；dist 164/8,248,634；业务字典 1280 766/766；16 张 r4 截图；F-08 10/7）；T9 t43 复评 pass、principle gap=0（PG-1 closed）；T1 t39 最终收口完成（P23 closeout docs；最终候选 = 当前候选 `6514d95f`/`47835497` + closeout docs，队长提交后 T7 执行一次完整 P22+P23 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库））；L3 未执行、不写通过；L3 前需用户批准；AD-1/AD-6/AD-7 残余待用户知悉（如坚持另议，不阻断本次 L3）；AD-2…AD-5、L-2…L-8 残余；L3 前 closeout docs 必须入候选；**L3 未执行、不写 L3/验收/合并**；**PG-1 未关闭前不得进 L3**；F-06 证据待 T7 最终 L2；L3 未执行）；实现/整改后验证/评审/视觉/L3/用户验收未完成；合并候选未形成；P22 单独 L3 未执行**；T1 未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push。B9 不做；不扩其他模块；合并/推送/预览/迁移应用（本批无新迁移）均需用户另行明确批准；T8 W0-06 凭据处置交用户/队长（`P23_ACCEPTANCE` §9）。

### 29.1 子批执行边界（生效）

- **同一发布单元**：P23 的基础资料/业务配置/条码目录/视觉重构/18 项整改可在实现期按 Wave 子批开发验证，但**不按子项各自合并或验收**；且**P23 与 P22 合并为一个候选**、不单独合并 master；两者累计代码/测试与全部 closeout docs 齐备后才进入合并候选与 L3。
- **Wave 与子批定稿（`DECISION_LOG` P23-16/P23-20/P23-21/P23-23/P23-24）**：**Wave 0**（T1：规格/决策/验收/台账/材料复核 + 收口补充；T2/T3/T5/T6R/T7/T8 提交 18 项复核——已提交；T9 基线另记）；**Wave 1**（T2：契约 K1（含 K1b 时间 ISO）/K2/K3/K4 + OpenAPI + 后端根因 MC-01/02/05/07/09/14 服务端 + **A-01 `gate.allowed` + S2 联系人投影** + 导出 owner 可筛选校验 + **存量映射两路径纳入 bulk 256KB（P23-24：合法 1,000 可提交、1,001 显式 422 `MASTER_OPTION_PLAN_TOO_LARGE`，非 413/ZodError/500）** + API/契约测试）；**Wave 2**（T3：基础资料 Web 六页签 A + 密度/批次抽屉 B/收送货/作业设置/导入导出/搜索/质量条 + **S1/S2/S3** + 相关 E2E）；**Wave 3**（T6R：业务配置 Web 四块 B + 字典选择器/表单异常 + **六参数/dateKey/S3** + 相关 E2E）；**Wave 4**（T5：条码目录 Web 查询 B/管理目录 B/轨迹/交接两范围/旧目录 + **A-01 入口守卫、换货主 `key` 重置、回焦、1280 首屏** + **多货主映射口径文案/旧全局标注/回归（M-01/CAT-11/BC-14）** + 相关 E2E）；**Wave 5**（T7 验证/L2/量测；T8 评审；T9 视觉/设计审计；T1 收口 docs；P22+P23 合并候选一次完整 L3——**T7 唯一执行者**）。契约由 T2 单改；文件 owner：**T3** `features/master-data/**`（含 `select.tsx`/`copy.ts`/批次/联系人/作业设置/跨资料搜索）+ master-data 测试（**例外：`master-data/{dictionaries,custom-fields}/**` 归 T6R**）；**T6R** `features/configuration/**`、`document-numbering/**`、`components/form-protection/**`、`components/ui/**`、`components/RequestError*`（共享组件统一由 T6R 改）；**T5** 只拥有 `features/catalog/**` + catalog 测试/样式；**T7** 唯一拥有 `tests/e2e/impact-map.json`；同一时间只允许一个构建/E2E 运行者（T7 统一构建或按合同）。
- **子批只做 L0/L1/L2**：`npm run check:preflight`（L0）+ 定向 API/契约测试 + 定向 Web 单测 + `npm run test:e2e:impact`（L1；impact-map 先行、无映射 fail closed；`packages/contracts`/`apps/web/src/pages`/`components` 映射 `all` 时按派发合同列出的定向 spec 集并记录清单）+ `npm run build`（L2）；**禁止子批跑完整 `npm run test` / 完整 `npm run test:e2e`**；子批 L2 不等于组级 L3。
- **契约/OpenAPI（P23-19 定稿）**：T2 运行 `npm run openapi` 重生成 `docs/api/openapi.json`/`ENDPOINTS.md` 并纳入实现提交；K1 轨迹 `ownerVersionNo` + **K1b 时间 ISO 化（trace 至少；版本历史/详情同口径）**、K2 映射 `affectedProductCount`/`newOptionCount`/`planFingerprint` + `expectedFingerprint` 409 `MASTER_OPTION_PLAN_CHANGED` + 超限显式 422 `MASTER_OPTION_PLAN_TOO_LARGE`（新字段全部 optional）、K3 搜索 `model`/`externalCode`/`ref`（optional；`ref` 不进 DOM/导出/日志）、K4 `duplicateNamesBy`（optional）；新增测试覆盖计数/指纹/冲突/三行联系人/分类精确/legacy/同号不同货主/时间格式；**无新迁移**；超出 K1–K4 的契约增减须先登记 `DECISION_LOG` 并同步规格/验收；`categoryName` 如需新增须先登记。
- **18 项复核与关闭**：每项由合同指定独立复核人（T2/T3/T5/T6R/T8，独立于实现者）给出「成立/部分成立/不成立/不适用 + 具体证据（文件:行、复现、测试/截图路径、对照组）」；**Wave 0 复核已全部提交（2026-12-17；18 项核心事实成立、无漏项；A-01/S1/S2/S3 单列）**；T1 汇总入 `P23_ACCEPTANCE` §2/§2.5 台账（append-only）；不成立/不适用必须有证据与理由；实现后 T8 逐项核对关闭（含 A-01/S1/S2/S3）；**复核结论 ≠ 验收通过**。
- **新增观察与既有缺口**：**A-01**（T2 `catalog/read.ts` gate 语义 + T5 入口守卫）、**S1**（T3 联系人写入口按角色隐藏）、**S2**（T2/T3 联系人投影统一“默认启用优先，否则最早启用”）、**S3**（T3/T6R/T5 加载/失败不闪 0）纳入本批；**G-01**（10% 同规格偏离）、**G-02**（全局交接登记时间）、**G-03**（目录关闭查询 422 现状注记）不纳入本批、不写已解决。
- **第 13 项特别约束**：**不改现有交接权限/动作**（确认交接、客户端归属、补充原单商品行等按现状与 `MULTI_USER_SPEC` 矩阵保留）；只明示「本货主候选证据 / 全局设备交接」与发布确认信息；T8 核对权限/动作零 diff；`CATALOG_PAGE_SPEC` §18.2 与现状冲突只登记决定（§19）；实际写操作只在后续独立验证环境验证。
- **键盘/视觉边界**：沿用 P20 T12-F-04 裁决②——不新增专门键盘 E2E；键盘/焦点/200% 缩放/长中文由 T7/T9 只读 probe + 手动步骤逐项记录并独立复验；既有键盘/焦点 E2E 保留回归；如确需新增键盘 E2E，须用户/队长批准并登记原因。
- **独立验证/评审/设计审计**：T7 功能验证/L2/量测；T8 代码/契约/权限/不变量/18 项关闭评审；非实现者 T9 设计理念审计（1440/1280 三方可视对照，principle gap 必须修复，acceptable deviation 记录理由与影响）；`needs_revision`/`reject` 未关闭不得进入下一阶段；实现者不得给自己签评审/视觉通过；测试/产品修复同等评审/登记。
- **证据与隔离**：所有子批只用隔离测试库/隔离服务（不写开发样本库、常驻预览库或生产，不向样本库造数制作截图）；截图/量测/失败冻结/测试台账只落 `.local/evidence/p23-*`、`.local/evidence/p23/**` 与 `.local/`（不进 Git）；验收后清理临时库/进程；不启动 B9、不扩其他模块。

### 29.2 候选、P22+P23 合并 L3 与冻结（生效）

- **合并候选**：P22 L3 暂缓（用户 2026-12-17）；P22+P23 合并为一个候选（P23 不单独合并）；候选须包含 **P22+P23 累计代码/测试 + 全部 P22/P23 closeout docs**（两批验收记录、测试台账引用、`AUDIT_FINDINGS`/`E2E_FLAKE_LEDGER` 相关段（如适用）、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`DECISION_LOG` P22/P23 回写、设计审计结论与指针、相关规格 P23 注记）；**P22 单独 L3 未执行**，本候选不因 P22 已收口而省略 P22 累计代码的回归。
- **一次完整 L3**：Wave 1–5 完成、18 项复核与整改关闭（含 A-01/S1/S2/S3）、T7 独立验证/T8 评审/T9 设计审计通过后，在**合并候选 SHA** 上执行**一次完整 L3（T7 唯一执行者；本团队无 T10；T7 做 L2 与最终合并候选完整 L3，T1 负责 closeout docs；不双跑/双执行人）**：完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件**分别执行、分别记录、分别判定**；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）。任一失败即 L3 未通过；不得只报合计或只报主套件。**`npm run test` 不并入 `apps/web/tests`（不改脚本）；T7 在 L2/最终候选补充跑 `npx tsx --test apps/web/tests/*.test.ts` 并记录**；**impact-map 由 T7 唯一拥有**（补 4 处既有缺口、新 spec 显式登记；实现者只报告新 spec 名；新增 spec 必须被非 `all` 项覆盖；`catalog-*` 仅目录套件；`scripts/e2e-impact/*.test.ts` 校验）。
- **通过/例外**：**合并候选 L3 通过 ≠ FL 关闭 ≠ 可合并**；合并/推送/预览/迁移应用（本批无新迁移）需用户明确批准，不自动执行；**既有 FL（FL-09/FL-20 等）不默认继承**，若合并候选仅剩需豁免项，须用户针对**该合并候选**另行明确批准、按原始数字记录、不写全绿、FL 保持 OPEN；默认每批最多 2 次常规 L3、第 3 次须队长/用户批准并登记原因；**不自动第 3 次**；同 SHA 同条件只允许一次常规 L3；禁止反复全量碰绿；L3 后不追加提交（含 docs），确需 docs-only 回写须事先批准并登记（不改代码/测试/迁移）。
- **三个结论分离**：①合并候选 L3 是否通过（SHA/命令/原始数字/主目录分别）；②失败/FL 是否可归因、是否关闭（`E2E_FLAKE_LEDGER`）；③是否可合并（用户明确批准 + 验收 + 证据边界）不得互相替代。
- **证据落点**：`.local/evidence/p23/**`（T1/T2/T3/T5/T6R/T7/T8/T9）、`.local/evidence/p23/l3/<轮次>/`（失败冻结）、`.local/p23-test-ledger.md`、`.local/p23-visual-audit.md`、`.local/evidence/p23-visual/**`；L3 数字/证据只落 `.local` 与用户报告。

### 29.3 失败与重跑（生效）

- 失败立即冻结 trace/error-context/截图/JSON 报告/API 日志到 `.local/evidence/p23/l3/<轮次>/`（不进 Git），分类 **产品/测试/环境/共享状态** 并写判定理由与证据；缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；`repeat5`/重试通过不覆盖首次失败，不得据此关闭 FL 或宣称通过。
- 产品/测试/环境修复都必须落新提交（新 SHA），在**新 SHA** 上重做**完整**组级 L3，不只重跑失败 spec；测试改动先证明旧写法稳定失败或规格已变更；禁止删断言/加固定 sleep/retries/fixme/放宽阈值；`impact-map` 先行；测试改动与产品改动同等评审/登记；首跑失败/重试通过登记 `E2E_FLAKE_LEDGER` P23 段。
- 失败证据与数字只落 `.local`；不自动 merge/push/重建预览；合并/推送/预览/迁移应用需用户明确批准；既有 FL 例外不自动沿用；不自动第 3 次。

### 29.4 L3 前检查清单（Wave 0 建立；不预写通过）

- [x] Wave 0：用户 2026-12-17 委托与确认登记（`DECISION_LOG` P23-1…P23-56）；`P23_SPEC`/`P23_ACCEPTANCE`/批次/`PRODUCT_MASTER`/相关规格注记/需求/报告；T1 只改 docs 与 `.local`、未改产品/测试/迁移/契约、未跑测试/构建/E2E、未 commit/push
- [x] 18 项独立复核（T2/T3/T5/T6R/T7/T8）：已提交（2026-12-17）——18 项核心事实成立/部分成立、无漏项；A-01/S1/S2/S3 单列；G-01/G-02/G-03 登记；T1 汇总入 `P23_ACCEPTANCE` §2/§2.5
- [x] T9 Wave 0 基线（t8）：170 图/26 场景（A 5/5、B 6/6、C 5/5、E 1/1，exit 0）；报告 `.local/evidence/p23/t9/baseline.md`、索引 `.local/evidence/p23-baseline/`；G9 裁决接受为 `5ba47cda` 基线证据、不重拍；9 缺口/10 模拟态登记（`P23_ACCEPTANCE` §5.3）
- [ ] T9 设计复评（Wave 5）：改版后在干净合并候选上用同场景/同夹具/同视口重拍 `after` 并与 Wave 0 基线对照；三方对照、principle gap 0；未完成前不写视觉结论
- [ ] Wave 1（T2，进行中）：K1（含 K1b 时间 ISO）/K2/K3/K4 契约增量 + `npm run openapi` 生成物；后端根因 MC-01/02/05/07/09/14 服务端；**A-01 gate 语义、S2 联系人投影、导出 owner 校验**；**存量映射两路径纳入 bulk 256KB（`bulk-request-limits.test.ts`；合法 1,000 可提交、1,001 显式 422 `MASTER_OPTION_PLAN_TOO_LARGE`，非 413/ZodError/500；不改其他接口/限流策略）**；API/契约测试（三行联系人、分类精确、搜索字段、映射计数/指纹/409/显式超限、轨迹 `ownerVersionNo`/时间、legacy/同号不同货主）；无新迁移
- [ ] Wave 2（T3）：基础资料六页签 A + 密度、批次抽屉 B、收送货/作业设置、导入导出、搜索/质量条；**S1/S2/S3**；MC-05/06/07/09/10/11/12/15/17(字段入口)/18；1440/1280 截图/量测（商品 ≥8/≥6、客户/货主同屏状态+电话+关键操作）
- [ ] Wave 3（T6R）：业务配置四块 B、字典选择器/表单异常；**六参数含 pageSize、dateKey、S3**；MC-02/08/12/17(编号)/18；`master-data/{dictionaries,custom-fields}/**`、`configuration/**`、`document-numbering/**`、共享组件边界
- [ ] Wave 4（T5）：条码目录查询 B/管理目录 B/轨迹/交接两范围/旧目录；**A-01 入口守卫、换货主 key 重置、回焦、1280 首屏**；**多货主映射口径文案/旧全局标注/回归（M-01/CAT-11/BC-14）**；MC-03/04/13/14/16/18；**交接权限/动作零变化**（T8 diff）
- [ ] Wave 5：T7 独立验证/L2/量测/截图 + **impact-map 唯一 owner**（补 4 处既有缺口、新 spec 显式登记）；T8 代码/契约/权限/不变量/18 项+A-01/S1–S3 关闭评审；T9 三方视觉对照与设计理念审计（principle gap 0）；T1 收口 docs 入候选
- [ ] 合并候选：含 P22+P23 累计代码/测试 + 全部 P22/P23 closeout docs；在合并候选 SHA 上执行**一次完整 L3（T7 唯一执行者）**（主/目录分别、`retries=0`、`workers=1`、独立临时库、清端口与 `maozhi_test_*`；`apps/web/tests` 补充跑另记）
- [ ] 合并/推送/预览/迁移应用待用户另行批准；**P22 单独 L3 未执行（暂缓）**；B9 不做；不扩其他模块；FL 例外须用户针对合并候选明确批准（不自动沿用；FL-05 维持关闭、FL-09/FL-20 维持 OPEN）；L3 后不追加提交（含 docs）
- **当前状态（2026-12-17 Wave 0 收口补充，T1）**：Wave 0 已交付并收口补充；18 项复核已提交；A-01/S1–S3 纳入、G-01–G-03 登记；**T9 基线已完成（`P23_ACCEPTANCE` §5.3；G9 接受为 `5ba47cda` 基线证据、不重拍；Wave 5 改版后重拍）、设计复评待 Wave 5；Wave 1 进行中**；实现/验证/评审/视觉/L3/用户验收未完成；合并候选未形成；**不写 L3/验收/合并通过**。

## P23 L3 R1 注记（2026-12-18，t47；append-only）

- P22+P23 合并候选 `d0b2622a` 第 1 次完整 L3 **未通过**：完整单测 **1163/1163 pass**（75.0m）；主 E2E **743 passed/4 failed**（87.7m，exit 1）、目录 **31 passed/0 failed**（10.1m，exit 0）；主未短路目录；总 exit 1（97m45s）；`retries=0`/`workers=1`/独立临时库/独占。
- 4 失败：① FL-09 既有 OPEN×2（`list-ux-a-resize` inbound/outbound longtask 54/51ms>50ms；隔离 repeat5 5/10；P23 未改该 spec/路径/`components/**`）；② 新增 p5-3×2（`ownerOption` 下拉未找到刚建货主；全量累计货主+选项窗口；隔离 repeat5 **10/10 通过** → 共享状态/测试隔离，非产品缺陷、非确定性；按纪律停下未自动第 2 次）。
- 用户决定（2026-12-18）：修 p5-3 测试隔离 + 第 2 次完整 L3；**批准 P23 的 FL-09 既有 OPEN 例外**（不关闭 FL、不写全绿、不继承 P5-3 旧例外；若第 2 次仅剩 FL-09 按**原始数字**交付候选）；**接受 AD-1/AD-6** 为可接受偏差/残余。
- 计划：T3 t45 → T8 t46 pass → T1 t47 → 新候选（`d0b2622a` + p5-3 测试修复 + T1 docs）→ T7 t48 第 2 次完整 L3（主/目录分别、`retries=0`、`workers=1`、独立临时库）；**L3 未通过、不写通过；L3 后不追加提交（含 docs）；L3 结果只 `.local`/用户报告；用户验收/合并/推送/预览/迁移需用户批准**。详见 `P23_ACCEPTANCE` §7.7/§7.8、`DECISION_LOG` P23-51/P23-52、`E2E_FLAKE_LEDGER` P23 段。
## P23 L3 R2 与第 3 次 L3 注记（2026-12-18，t50；append-only）

- P22+P23 合并候选 `23e446b8`/`b09902b8` 第 2 次完整 L3 R2 **未通过/不满足“仅 FL-09”交付口径**：完整单测 **1163/1163**（72.2m）；完整 E2E 主 **745 passed/2 failed**（88.9m，exit 1）、目录 **31/31**（9.4m，exit 0）；主未短路；**p5-3 修复验证 7/7**（R1 `:401/:459` 消除）；**R2 相对 R1 产品/API/契约/迁移零改动**。
- 失败 2：① **FL-09（用户批准 P23 例外内）**：`list-ux-a-resize` inbound 54ms；隔离 repeat5 inbound **1/4 过（1 passed/4 failed）**；保持 OPEN/不关/不写全绿；② **FL-05 复发（不在例外内）**：`inbound-list-toolbar:46` 第 54 行 Escape 关闭视图菜单后焦点未回「视图」按钮（Expected focused/Received **inactive** 5s）；**FL-05 已于 P21 关闭**；R1 同产品通过；R2 产品零改动；隔离 repeat5 **5/5 通过** → 环境/测试时序（焦点恢复），非本次改动引入的确定性回归；**需重开 FL-05**。
- **用户决定（2026-12-18）**：重开 FL-05 + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸；环境/测试时序）；**批准第 3 次完整 L3**（默认上限已到；原因：仅剩 FL-09 例外内 + FL-05 复发环境/时序，无新增产品/确定性缺陷）；判定口径：**仅 FL-09 与/或 FL-05 例外可为失败项 → 按原始数字交付候选，其他失败停下**；不自动第 4 次；新候选 = `23e446b8`/`b09902b8` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 3 次完整 P22+P23 L3；**L3 后不追加提交（含 docs）**；L3 结果只 `.local`/用户报告；验收/合并/推送/预览/迁移待用户。
- 详见 `P23_ACCEPTANCE` §7.9/§7.10、`DECISION_LOG` P23-53/P23-54、`E2E_FLAKE_LEDGER` P23 R2 段/FL-05 重开、`AUDIT_FINDINGS` AF-P23-13/14；**L3 未通过、不写通过**。
## P23 L3 R3 与第 4 次 L3 注记（2026-12-18，t52；append-only）

- P22+P23 合并候选 `00806e2e`（docs-only）第 3 次完整 L3 R3 **未通过/不满足“仅 FL-09 与/或 FL-05”交付口径**：完整单测 **1163/1163**（71.7m）；主 E2E **744 passed/3 failed**（101.3m，exit 1）、目录 **29 passed/2 failed**（14.5m，exit 1）→ 目录未全过；主未短路；p5-3 **7/7**；FL-09/FL-05 本轮未出现；R1/R2/R3 同产品代码失败集合不同、无产品确定性回归。
- 失败：**FL-20 既有 OPEN**（`b6i4-resize-performance:27` inbound 70ms；隔离 repeat5 0/5）；**环境/负载超时 4 条**（`web-lists:40` stock/audit 30s；`catalog-upload-errors:15` fixture 60s、`:30` login heading 5s；隔离 10/10 通过；R1/R2 同产品通过）；均不在本轮批准例外内。
- **用户决定（2026-12-18）**：FL-20 保持 OPEN + P23 本次例外（不关闭/不写全绿/仅本次/不自动延伸）；4 条负载/超时按环境例外（**不改测试超时/断言**）；批准第 4 次完整 L3（默认上限已到；原因：R3 仅 FL-20 + 环境超时，无产品确定性缺陷）；判定口径：仅 FL-09/FL-20/FL-05/环境负载超时例外可为失败项 → 按**原始数字**交付候选，其他产品/新增/确定性/目录失败停下；不关闭 FL/不写全绿；不自动第 5 次；新候选 = `00806e2e` + 本次 docs（docs-only；产品/测试零改动）→ T7 第 4 次完整 L3；**L3 后不追加提交（含 docs）**；L3 结果只 `.local`/用户报告；验收/合并/推送/预览/迁移待用户。
- 详见 `P23_ACCEPTANCE` §7.11/§7.12、`DECISION_LOG` P23-55/P23-56、`E2E_FLAKE_LEDGER` P23 R3 段/FL-20 例外、`AUDIT_FINDINGS` AF-P23-15/16；**L3 未通过、不写通过**。

## 30. P24 多货主条码目录与全页管理发布单元（2026-12-18 用户确认生效）

> **本节依据用户 2026-12-18 确认“按建议确认并开始 P24”与 `DECISION_LOG` P24-1…P24-19、[`P24_SPEC.md`](P24_SPEC.md)、[`P24_ACCEPTANCE.md`](P24_ACCEPTANCE.md)、批次表 P24 生效。不改变 L0/L1/L2/L3 的定义与覆盖，不追溯 P23 及更早批次。** P24 = 多货主条码目录与全页管理（四级模型/规则、XLSX/CSV/TXT、来源组显式映射与模板、候选与恢复、全量/增量、参考/商品扫码可用双发布态、纠错与待核对、哈希/差异/历史、扫码/件重桶/离线/改单、Web `/catalog?manage=1` 应用主内容区全页、迁移 062、PDA/共享 API/小程序相关路径、A01–A33 追踪）。**P24 为单一合并候选/发布单元**；基线 `master`/HEAD `06d64be3`；分支 `codex/p24-barcode-catalog`；唯一迁移 062；计数保持 40/15/23/7；角色仅 admin/operator。

### 30.1 子批执行边界（生效）

- **子批只做 L0/L1/L2**：`npm run check:preflight`（L0）+ 定向 API/契约/Web 单测 + `npm run test:e2e:impact`（L1；impact-map 先行、无映射 fail closed；`packages/contracts`/`apps/web/src/pages`/`components` 映射 `all` 时按派发合同列出的定向 spec 集并记录清单）+ `npm run build`（L2，按合同）。**禁止子批跑完整 `npm run test` 或完整 `npm run test:e2e`**；子批 L2 不等于组级 L3；同一时间只允许一个重负载（构建/E2E）运行者；共用文件 owner 由派发合同指定。
- **迁移相关（本批有唯一迁移 062）**：子批 L2 增加隔离测试库 up/down/再 up、旧库未迁移 409 `SCHEMA_NOT_MIGRATED`、约束/外键/owner/旧目录版本/条目/原文件哈希、旧 `scan_facts`/`scan_fact_context`、库存/流水指纹核对；down 在 P24 数据存在时显式拒绝且不删业务数据；不删业务数据凑演练；**不在开发样本/常驻预览/生产库演练或应用**；应用迁移需用户另行明确批准。
- **契约/OpenAPI**：新增/修改 Zod 契约与 `npm run openapi` 生成物（`docs/api/openapi.json`/`ENDPOINTS.md`）随实现提交；新增可选字段优先；内部 ID/`ref` 不展示/不进 DOM/导出/日志/错误提示；超出 `P24_SPEC` §14 的路由/字段增减须先回写 `DECISION_LOG` 与规格。
- **文件 owner/边界（按派发合同；无合同则按 `P24_SPEC` §1.1/§16）**：迁移 062 与 `apps/api/src/features/catalog/**`、`scan/**`、`scan-workbench/**`、相关 `outbound/**`、`packages/contracts/**`、`docs/api/*`；`apps/web/src/features/catalog/**` 与 catalog 测试；PDA/小程序相关路径；`tests/e2e/impact-map.json` 由合同指定唯一 owner，实现者只报告新 spec 名；新增 spec 必须被非 `all` 项显式覆盖；共享组件归属由合同指定。
- **门禁与评审**：实现/定向验证/L2；非实现者设计理念审计（1440×960/1280×800；`principle gap` 必须修复，`acceptable deviation` 记录理由与影响）；独立评审覆盖权限/不变量/迁移/契约/状态机/恢复/扫码/桶/离线/旧断言改写/A01–A33；`needs_revision`/`reject` 未关闭不得进入下一阶段；实现者不给自己签通过。

### 30.2 最终候选、L3 与冻结（生效）

- **最终候选须包含**：P24 累计代码/测试（含迁移 062）+ 全部 P24 closeout docs（`P24_ACCEPTANCE` 回填、测试台账引用、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`DECISION_LOG` P24 回写、设计审计结论与指针、相关规格注记）；交付前评审/设计审计通过、A01–A33 证据齐备（未通过/残余如实登记）。
- **一次完整 L3**：在最终候选 SHA 上执行一次完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件**分别执行、分别记录、分别判定**；`retries=0`、`workers=1`、独立临时库；先清 4313/5176/4312/5175 与 `maozhi_test_*`）；`apps/web/tests` 按合同补充并记录（不改 npm 脚本）；任一失败即 L3 未通过，不得只报合计或只报主套件；`retries=0`、`workers=1`、同 SHA 同条件只允许一次常规 L3。
- **不继承 P23 FL 例外**：FL-09/FL-20 等保持 OPEN；若最终候选仅剩需豁免项，须用户针对 **P24 候选**另行明确批准（按原始数字、不写全绿、FL 保持 OPEN）；FL 关闭按 `E2E_FLAKE_LEDGER` 五列/重复复现标准；**L3 通过 ≠ FL 关闭 ≠ 可合并**；三个结论分离（L3 是否通过 / FL 是否可归因关闭 / 是否可合并）。
- **冻结**：L3 启动后候选冻结；**L3 后不追加提交（含 docs）**，确需 docs-only 回写须事先批准并登记（不改代码/测试/迁移）；默认每批最多 2 次常规 L3、第 3 次须队长/用户批准并登记原因；不自动第 3 次；禁止同 SHA 反复全量碰绿；合并/推送/重建预览/应用迁移需用户另行明确批准。

### 30.3 失败与重跑（生效）

- 失败立即冻结 trace/error-context/截图/JSON 报告/API 日志到 `.local/evidence/p24/l3/<轮次>/`（不进 Git），分类 **产品/测试/环境/共享状态** 并写判定理由与证据；缩小到单 spec→单用例→`--repeat-each=5` 并记录通过数；`repeat5`/重试通过不覆盖首次失败，不得据此关闭 FL 或宣称通过。
- 产品/测试/环境修复都必须落新提交（新 SHA），在**新 SHA** 上完整重做 L3（不只重跑失败 spec）；同 SHA 同条件只允许一次常规 L3；测试改动先证明旧写法稳定失败或规格已变更；禁止删断言/加固定 sleep/retries/fixme/放宽阈值；`impact-map` 先行；测试改动与产品改动同等评审/登记；首跑失败/重试通过登记 `E2E_FLAKE_LEDGER` P24 段（如适用）。
- **旧断言按规格显式改写**：旧“未映射条目可人工归行/仅预填即可成功”“960 抽屉管理目录”等按 `P24-10/P24-11/P24-2` 规格失效；须显式改写为负向断言/新全页断言并登记“旧断言→新断言/原因”，**不得静默删除或仅跳过**；涉及共享库隔离/发布门禁/交接残留的测试按既有纪律清理，不放宽业务断言。

### 30.4 L3 前检查清单（W0 建立；不预写通过）

- [x] W0（T1）：用户 2026-12-18 确认登记（`DECISION_LOG` P24-1…P24-19）；`P24_SPEC`/`P24_ACCEPTANCE`/批次/`PRODUCT_MASTER`/相关规格注记/需求记录已交付；T1 只改 docs 与 `.local`、未改产品/测试/契约/迁移、未跑测试/构建/E2E、未 commit/push
- [x] W1 迁移 062 + 契约/OpenAPI + 服务端规则/来源组/映射/模板/候选/双发布/纠错/哈希差异 API 与测试（隔离库 up/down/再 up、旧库 409、指纹核对）；t30 L2 迁移 5/5、旧数据零改动
- [x] W2 文件解析（XLSX/CSV/TXT 兼容）与安全限额/模板校验/错误补丁/恢复；旧 `whitespace_txt_v1` 兼容不回归（L2 API/目录）
- [x] W3 Web `/catalog?manage=1` 全页（恢复候选/导入/来源对应/模板/差异发布/纠错/版本/交接/旧全局）+ 1440×960/1280×800 截图/量测（t9 审计 pass、principle gap 0；R-01 low 残余、AD-03/04/05）
- [x] W4 扫码/订单改品/同品多行/件重桶/离线回传/同 UUID 改正文/临时换规格/设备 manifest 相关路径（不新增小程序扫码选桶页、不新增 PDA 离线选桶页面）；服务端/API/JVM 通过；模拟器/instrumented/实体/现场未验（残余）
- [x] W5 测试同步（spec/impact-map/旧断言显式改写）+ 独立验证 L2 + 设计审计（principle gap 0）+ 独立评审 + closeout docs（t10）；t30 L2 API 151/151、Web 45/45、impact 18/18、目录 38/38、主 17/18→p5-3 7/7、stock-as-of 1/1；t32 复评 pass、t9 审计 pass
- [x] A01–A33（及 A34/A35）与 G/P/M/W/D 矩阵逐项证据回填（`P24_ACCEPTANCE` §2/§8.6；A01–A25/A28–A35 验证通过；A26/A27、D-02/03/04、D-06 残余不阻断；A33 由 t9 pass；不预写通过）
- [ ] 最终候选含 P24 累计代码/测试 + 全部 closeout docs；在该 SHA 上执行一次完整 L3（主/目录分别；`retries=0`、`workers=1`、独立临时库；清端口与 `maozhi_test_*`）——**待 t11**（收口时代码 SHA `edda4b6d`；最终候选 SHA 待队长提交 P24 hunk 后确定；不写 L3 通过/全绿/可合并）
- [ ] 合并/推送/预览重建/迁移应用待用户另行批准；不继承 P23 FL 例外；不写全绿/不关 FL

### 30.5 证据落点

- `.local/evidence/p24/**`（实现/验证/评审/审计/迁移演练/截图）、`.local/evidence/p24/l3/<轮次>/`（失败冻结）、`.local/p24-test-ledger.md`、`.local/p24-visual-audit.md`、`.local/evidence/p24-visual/**`；L3 数字/证据只落 `.local` 与用户报告；仓库内只登记结论与指针。

### 30.6 P24 收口注记（2026-12-19，t10；append-only）

- 实现、F-01…F-11 整改、t32 复评 **pass**（`.local/evidence/p24/review-r2.md`）、t9 设计审计 **pass**（principle gap 0；R-01 low 残余；AD-03/04/05）、t30 最终 L2（API 151/151、Web 45/45、迁移 5/5、impact 18/18、目录 38/38、主 17/18→p5-3 7/7、stock-as-of 1/1）完成；证据 `.local/evidence/p24/logs/`、`.local/p24-test-ledger.md`、`.local/p24-visual-audit.md`。
- `P24_ACCEPTANCE` A01–A35 与 G/P/M/W/D 已按证据回填；A26/A27、D-02/03/04、D-06 为设备现场残余（不阻断）；A33 由 t9 pass；F-01…F-11 关闭。
- **最终候选（含 closeout docs）尚未创建，完整 L3 待 t11；本批不写 L3 通过/全绿/可合并**；L3 后不追加提交（含 docs）；不继承 P23 FL 例外；合并/推送/预览重建/应用迁移需用户另行明确批准。
- 收口时代码 SHA `edda4b6d`；工作区 B9 打印未提交 docs 属并发任务，不纳入 P24 候选（提交由队长按 P24 hunk 选择性进行）。

## P24 W0 注记（2026-12-18，T1；append-only）

- P24 W0 requirements（docs-only）完成：`P24_SPEC`、`P24_ACCEPTANCE`、`DECISION_LOG` P24-1…P24-19、批次表 P24、`PRODUCT_MASTER`、相关规格 P24 注记、`.local/requirements/p24-barcode-catalog.md`；**实现/测试/构建/评审/设计审计/L2/L3/验收均未开始；不写通过**。
- 旧行 `P23-6`（仅管理目录抽屉）、`P23-23`（仅归属机制）、`P53-6/10/15/16`（仅对应范围）已标“已废弃/由 P24-x 取代”，历史保留；`P5_3_SPEC §6.3/§6.5` 未映射人工归行由 `P24-10/P24-11` 取代，引用不误指 §6.6（旧全局迁移沿用）。
- 不继承 P23 FL 例外；合并/推送/预览重建/应用迁移需用户明确批准。

## 31. P13-WX 微信小程序独立并行批（2026-12-19 用户确认生效）

### 31.1 独立范围与边界

- P13-WX 在现有 `apps/miniapp` 原生微信小程序工程（微信原生 + `@vant/weapp 1.11.7`）迭代，不新建第二工程、不换框架/组件库。只做作业结果登记与只读查询，**不确认库存、不扣库存、不写库存流水/审计之外的库存写链；Web 是唯一确认实发/扣库存/写流水入口**。红线沿用 `AGENTS.md`、`DEVICE_ENDPOINT_SPEC.md`、`OUTBOUND_FACT_SPEC.md`、`P13_WX_SPEC.md` 与 `DECISION_LOG` P13WX-1…9。
- 独立 worktree `.local/p13-wx-work`、分支 `codex/P13-WX`；基线 `4873d5b3`（P24 已合并）。**不进入 UI 一致性/B9/计费四组统一 L3 候选；不修改四组候选分支、工作区、未提交文件、证据；不碰 B9 工作区。** 共享 API/契约/Web 确认逻辑改动必须先进入 P13-WX 独立规格与任务合同，并同步 OpenAPI/测试；不得混入四组候选。
- 一个批一个团队（用户确认后才派发具体实现任务/新团队），成员不复用上一批；所有成员开工前只读 `AGENTS.md`、批次表、本台账 P13-WX、`P13_WX_SPEC.md` 与派发合同。项目思考档位按 AGENTS（requirements/后端/Web/评审 high；纯文档 low/medium）；不设 max，除非单个任务用户事先批准。

### 31.2 子批与 L0/L1/L2

- WX 子批：WX-0 合同（本轮 docs-only 已交付）→ WX-1 账号/P12-4/原生外壳 → WX-2 列表详情 → WX-3 扫码/手输 → WX-4 选件重/共享桶/Web 确认一致 → WX-5 复核/库存/入库只读/查码/文件（文件阻塞）→ WX-6 我的/我的作业回执 → WX-7 验证与验收。
- 子批每次改动后只做 **L0**（`npm run check:preflight` 适用项 + 小程序 `npm run miniapp:prepare`、JSON/`node --check`、定向小程序单测）与定向 API/契约测试；批次收口按合同 **L2**（`npm run build` + 定向 + 受影响 E2E）。**禁止子批跑完整 `npm run test`/完整 `npm run test:e2e`。**
- `apps/miniapp/` 在 `tests/e2e/impact-map.json` 为 skip（无 Playwright E2E），不得声称受影响 E2E 自动覆盖小程序；每项小程序页面必须另有定向 miniapp/API 测试、模拟器证据。新增/改名 spec 或目录必须先同步 impact-map；`packages/contracts/` 映射 `all` 时按既有组级治理使用合同列明的定向 spec 集并记录清单，不跑全量；无映射 fail closed。
- 新增/改动测试必须先说明覆盖目的；不得删断言/加固定 sleep/retries/fixme/放宽阈值；测试改动与产品改动同等评审/登记。标准命令以合同为准。
- 同一时间只允许一个重负载；**避免与 UI 一致性/B9/计费/其他四组重负载测试同时运行**；先清 4313/5176/4312/5175 与 `maozhi_test_*` 临时库；`retries=0`、`workers=1`（L2/L3 合同另有规定除外）；不使用生产/实体设备验收替代自动化。

### 31.3 最终候选、L3 与冻结

- P13-WX 是独立发布/合并候选单元（不并入四组候选）。最终候选 = master 基线 + P13-WX 累计代码/测试 + 全部 P13-WX closeout docs；在同一最终候选 SHA 上执行**完整 `npm run test` + 完整 `npm run test:e2e`（主套件/目录套件分别执行、分别记录、分别判定）**。子批/最终 SHA 的 L3 次数默认同 AGENTS：同 SHA 同条件一次、每批默认最多 2 次、第 3 次须队长/用户批准并登记；用户在本批另有明确预算时从其指示。
- 失败立即冻结证据到 `.local/evidence/p13-wx/l3/<轮次>/`（trace/error-context/截图/JSON/API 日志），分类产品/测试/环境/共享状态，缩小到单 spec→单用例→repeat5（不得用重跑全量碰绿）；修复落新 SHA 后完整重做；repeat5 不覆盖首败；不关 FL除非关闭标准满足。P24 FL-09 保持 OPEN，不继承任何例外。
- 最终候选 L3 通过后只允许按批次规则处理 docs（若有任何代码/测试变化落新 SHA 重做 L3）；closeout docs 必须在候选 SHA 内。候选冻结后不追加提交；不自动 merge/push/应用迁移/预览重建。
- 三个结论分离：L3 是否通过（SHA/命令/数字）、FL 是否关闭、是否可合并（用户明确批准 + 验收 + 证据边界）。合并、推送、迁移应用、预览重建、生产/真机验收各自另行授权。
- 证据/数字/临时日志只落 `.local/evidence/p13-wx/**` 与 `.local/p13-wx-test-ledger.md`（不进 Git，不写四组证据）。仓库内只写结论与指针；不预写 L3/验收通过。

### 31.4 模拟器、真机与阻塞

- 微信开发者工具模拟器：**320×568、390×844** 两个逻辑视口；覆盖加载/空/错/刷新/分页/搜索竞态/会话过期/相机取消/软键盘/重复点击/未知结果/待核对/撤回等；证据存 `.local/evidence/p13-wx/simulator/`，记录工具版本/基础库/appid/API 环境/HEAD。模拟器结果只叫模拟器验证，**不等于真机/现场验收**。
- 真机 iOS/Android：需正式/体验 appid、开发/体验环境、HTTPS 合法域名、隐私/相机/类目材料、账号与机型；验证 `wx.login`、相机权限、连续扫码、手输、软键盘、安全区、前后台、过期与文件（仅 B9 接口稳定后）。**正式 appid/平台材料未提供前，相关真实登录联调与 iOS/Android 真机验收标阻塞，不得写通过**。`touristappid` 仅本地模拟器开发；AppSecret 只在受控服务端配置，不进小程序包/仓库/日志。
- 文件 PDF/Excel 能力保留在 P13-WX 范围但 **B9 接口稳定可用前阻塞**；不得提供模拟预览/下载/本地生成冒充，不得借用 B9 组分支/工作区。D7 计划变更/临时换规格/独立未装不新增；D4 未知码不新增服务端待核对；D3 only-none 显式选项未实现前不声称。

### 31.5 P13-WX 交付检查清单（2026-12-19）

- [x] 用户 D1–D7 写入 `P13_WX_SPEC.md`、`DECISION_LOG` P13WX-1…13、`P13_WX_ACCEPTANCE.md`、`IMPLEMENTATION_PLAN` P13-WX
- [x] 相关规格注记：`DEVICE_ENDPOINT_SPEC`、`OUTBOUND_FACT_SPEC`、`P24_SPEC`（D3 部分取代/D4 补充/扫码限制说明）、`MINIAPP_ACCOUNT_BINDING_SPEC`/`ACCOUNT_IDENTITY_SPEC` 解冻、旧 `WECHAT_MINIAPP_*` 指针
- [x] 静态核对 API 渠道/权限/幂等/错误与超时/未知结果恢复；缺口与阻塞列 `P13_WX_SPEC` §6、验收 §8
- [x] 用户复核更新版《本批理解》与接口矩阵：**确认通过**（D1–D7 + P13WX-10）
- [x] WX-1…WX-6 实现完成（提交见 `codex/P13-WX` git 历史；未推送）；独立第二轮 verifier 定向复审 **pass**（F-01…F-09/F-11 关闭；F-10/L-R2 残余 low；`.local/evidence/p13-wx/verify-report-r2.md`）
- [x] D3 仅指定等级真实计划行：迁移 065（原 063 改名，063/064 预留给四组）只放宽 outbound_lines + 出库契约/API/Web 表单；inbound 仍受限；无 DROP CHECK 绕过；126 文件/63 组/最新 065
- [x] 无四组候选/工作区/B9 合并或推送；无完整 test/E2E；未应用迁移
- [ ] 微信开发者工具 320×568/390×844 模拟器验证（**R4 2026-12-20：390×844 13/13 路由与独立 UI 审查 aligned；320×568 未执行，内置 30 机型无此尺寸，需用户手加自定义 320×568 后补**）
- [ ] 正式 appid/环境/平台材料 + 真机验收（阻塞）
- [ ] B9 文件接口稳定后另立文件对接合同并验收（阻塞）
- [ ] 最终候选、独立 L3、合并/推送/迁移应用/预览/生产（后置，另行授权）

### 31.6 P13-WX R3 复核整改验证（2026-12-19）

- **对象/提交**：用户复核意见 `.local/evidence/p13-wx-advice/reassessment.md`；代码链 `718cd03f` → `4ea332ad`（F01/F02/L01）→ `4cca078d`（R3-UI-GAP-01 叠压修复）。未合并/推送/应用迁移；未跑完整 test/E2E/L3。
- **独立功能复验 t7（4ea332ad，verdict pass）**：F01（409 安全解除）、F02（四页 reconfirm 当前活动趟/最新现场同源）、L01（`/miniapp/stock` 桶层零库存排除）关闭；A–H 无回归。preflight exit0 38.7s、build exit0 63.8s、API 合同 12/12、grade/migration 16/16、miniapp 112/112、Web 7/7、OpenAPI 一致 2,631,143 chars/371 ops、受影响 E2E 8 spec **35/35**、既有受影响 API 49/49、迁移样本 7/7；报告 `r3-verify-report-r2.md`。
- **E2E 首跑环境失败**：`outbound-work-list` 4 failed/1 passed（playwright 首跑 dev 代理冷启动返回 HTML，非产品断言）；原始证据保留，等价预热手动代理后逐 spec 重跑 8/8 通过 35/35；已在 `docs/E2E_FLAKE_LEDGER.md` 登记，非 FL、不关闭既有 FL；未使用 retries/sleep/放宽断言。
- **独立 UI/设计审查 t4（4cca078d）**：真实 Chromium Playwright 1.65.0 + 隔离 API/最终 dist，12/12 步、20 张 1440×900/1280×800 截图、0 pageerror/0 console error/0 failed request/20 无页面级横溢；发现 R3-UI-GAP-01（Work-list 长文案叠压），t8 修复后复截重叠对=0、td scrollWidth==clientWidth、gap 关闭；其余 aligned/acceptable deviation，报告 `r3-visual-audit.md`、`r3-ui-report.md`。
- **微信 DevTools 模拟器：外部工具阻塞未执行（0 截图，不写通过）**：DevTools 2.02.2609240 `islogin false`（main-ticket empty/already-logged-out）；touristappid `open` code10 `formatProject reject tourist/empty appid`；证据副本 appid `open` code10 需重新登录/`auto` APPID_ERROR；CUA getApp `APP_ACCESS_TIMED_OUT` 审批未授权、不重试。320×568/390×844 及指定页面/异常态待登录/appid 工具可用后补验。D6 真实登录/真机、B9 正式文件仍单列阻塞。
- **最终 L3 准备**：独立分支与证据已形成，但当前仍在 `4873d5b3` 基线（063/064 预留缺口）；最终候选须 rebase/整合到含四组 `063_print`+`064_billing` 的基线，使用唯一迁移 065，重跑迁移/整合 L2，再按用户安排独立 P13-WX 最终候选与 L3。**合并/推送/预览/业务迁移未授权。**

### 31.7 P13-WX R4 专项整改验证（2026-12-20）

- **对象/提交**：`905c52f8`（R4 专项；base `f3a5273d`；42 文件；无 apps/web/迁移/四组改动；迁移仍唯一 065）。用户范围：五项专项整改 + 定向验证/独立复审/模拟器 320×568+390×844 逐页与独立 UI/UX，不进入最终 L3、不合并/推送/预览重建/业务库迁移/生产。先存修复前 3 用例 `.local/evidence/p13-wx/r4/case*.before.log`。
- **验证范围与数字（captain，非 R4 代码实现者）**：captain 接管卡住的 verifier t3（原 verifier 在 00:30 后无新证据/无回复；已如实记录），完成独立复核。`npm run check:preflight`/`npm run build` **exit 0**（runner 对 905c52f8 相同 tree，captain 日志 `r4-captain-preflight.log`/`r4-captain-build.log`）；captain 定向 `npx tsx --test …` **150/150 pass、0 fail**（含 R4 API 5/5、miniapp 133/133、miniapp.test 1/1、R3/backend/bucket 等；`r4-captain-targeted.log`）；R4 原 3 before/after 用例 after 3 个 exit 0（`r4/captain-case*.after.log`）；`outbound-work-list` E2E **5/5 passed (2.1m, exit 0, retries=0, workers=1, 独立 4313/4314/5176，临时库已 drop)**（`r4-captain-e2e-outbound-work-list.log`）。**未跑完整 test/E2E/L3**；未合并/推送/预览重建/应用业务库迁移/生产。
- **报告/结论**：`.local/evidence/p13-wx/r4-verify-report.md` **PASS，无 finding**；`.local/evidence/p13-wx/r4-simulator-report.md` 与 `r4-simulator-ui-audit.md`。captain 复核代码：后端 replay-first+proof、客户端证据仅 409/`idempotencyChecked:true`、统一 modal/直接 reconfirm 顺序、旧输入隔离、openReplace/bucket replaceMode、release/trial fail-closed 均与 R4 口径一致。
- **模拟器（用户已登录/批准 CUA 后）**：390×844 逻辑视口 **13/13 路由 aligned，无 principle gap/high/medium**（523×1131 栅格自动适应 134%；13 路由 document scrollWidth=390，无页面级横溢；登录开发态/扫码/手输/选件重/复核/库存/目录/我的/历史/空错态截图存 `.local/evidence/p13-wx/simulator-r4/390x844/`）；375×667 替代参考 11 页 aligned。**320×568 未执行**：DevTools `simulator_get_device` 内置 30 机型无此尺寸，自定义设备添加未成功；需用户在模拟器底部机型菜单手加自定义 320×568（建议 Dpr2）后补，未伪造/未写通过。**模拟器 ≠ 真实 wx.login/真机/D6/L3**；D6 真实登录/真机、B9 文件仍阻塞。
- **范围/发布顺序**：R4 报告/验收 WX-9 关闭表；`docs/P13_WX_SIMULATOR_PREP.md` 记录模拟器最少操作/材料（登录、可用非 tourist AppID、允许窗口访问、开发环境要求；隔离合成 API/副本由我方备）。最终整合须等四组统一 L3/合并后，P13-WX 独立 rebase/整合并保留唯一 065；`063_print`/`064_billing` 不改不重编号；B9 仍待另签合同。未合并/推送/预览重建/生产。
### 31.8 P13-WX R5 设计还原第一阶段（2026-12-20 用户确认）

- **依据/范围**：用户确认 R5 只读方案（`.local/evidence/p13-wx/r5-design/design-gap-and-plan.md`）及五点决定；撤回 R4 UI “13/13 aligned”结论，保留 R4 业务/定向测试/原始证据。第一阶段 6 页面/视图：发货列表、发货详情、扫码记录、手输条码、选件重、共享本行记录；其余 13 页保留，用户实际验收核心页后才阶段 2。视觉基准=原交互原型+原始设计截图；统一主题 token/原生导航/现有 Vant；不逐像素复制、不再自行改整体设计语言；明显偏离说明理由/影响。
- **合同要点**：列表四段 全部/待开始/记录中/已确认+数量；映射与完整服务端 counts/sameVehicleCount、加性 search/taskState/withFacets、保留 keyword 兼容见 `P13_WX_SPEC` §11.3（不改 Web/PDA/库存写链/迁移；单据日期筛选留阶段 2）。选件重逐包 +/−、直接填总数（3→8→+1=9）、同重跨批/等级独立、多条原子 saveWorkList/version、保留撤回/替换历史/原操作人、对非当前操作人记录须核对确认、不得误撤其他行/桶/他人记录；R4 原趟/未知恢复/同键重试/二次确认/Web 唯一确认保持。扫码真实一次登记，服务端有效结果后更新，不增重复确认。
- **验证/验收边界**：开发自测（受影响 API/契约/页面/单测、typecheck/preflight/build、必要定向 E2E；不跑完整 test/E2E/L3）；390×844 与 320×568（用户授权 DevTools 协助添加自定义 `P13-WX 320x568`，不用 375 替代）；同批业务数据原设计图/实现图并排；同车两家、15 行三合同、跨批同重、连续登记、撤回换包、原子冲突/他人记录；**非实现者独立设计审查**；不以页面可打开/无横溢判通过；用户实际操作验收核心页后才阶段 2。
- **环境/进程**：保持 `.local/p13-wx-acceptance` 项目副本/API 4336/DB 常驻；`sync-acceptance.ps1` 同步副本并保留已有订单/用户操作数据；不擅自 reset/停服；用户操作验收前服务保持运行。阶段 1 不改验收 DB 种子/不重置；D6/B9 单列。**不启动最终 L3、不合并/推送/上传体验版/发布/应用业务库迁移、不干扰四组。**
- **状态**：进行中/待实施/待验证；实现与验证完成后回填 `P13_WX_ACCEPTANCE` §12 与 `.local` 证据；当前不得写核心页验收/设计通过。
#### 31.8.1 R5 第一阶段结果（2026-12-20，待用户实际验收）

- 代码提交 `e52b6442`（接 docs `097f4ed4`；47 files）；六视图；未改 Web/PDA/迁移/四组；既有 `apps/miniapp/project.config.json` 本地修改未提交；验收副本与 worktree 30 文件哈希一致。
- **独立设计审查**：t6 needs_revision（F-01…F-05）→ t7 修复 → t8 独立复验 **pass，F-01…F-05 CLOSED**；F-06/A-08 为可接受/信息级；报告 `.local/evidence/p13-wx/r5-design-review/review-report.md` + `repair-evidence.md`。
- **独立功能验证**：t5 **PASS**，V-01（Web 部分确认后旧 closed 趟显示，medium）由 t9/t10 修复并 probe 复验关闭；preflight 0；miniapp **156/156**；R5 API **9/9**；R4 API **5/5**；R4 三恢复用例 3/3；独立真实后端写链 1/1（原子/409 零变更/回滚/幂等/他人记录/库存零变化）；真实 4336 只读 42/42；定向 E2E outbound-work-list 5/5；文案扫描 0；证据 `.local/evidence/p13-wx/r5-verify-report.md`、`r5-verify/`、ledger。
- **双尺寸证据**：390×844（iPhone 12/13 Pro）与 320×568（自定义 P13-WX 320x568）原设计/实现并排见 `.local/evidence/p13-wx/r5-core-implementation/compare.html`；320 输出 375×665 为 117.19% 缩放，逻辑宽 320；390 输出 363×785=93% 缩放。
- **边界/下一步**：验收环境 4336/`maozhi_p13wx_accept` 保持运行、不 reset；用户实际体验六视图尚未进行，阶段 2 未开始；不启动最终 L3/合并/推送/上传/发布/业务库迁移；D6/B9/真机另列。
### 31.9 P13-WX R6 完整原型复核与六核心视图整改（2026-12-20 用户确认）

- 依据：用户确认 R6《本批理解》 + 完整原型 `WECHAT_FULL_PREVIEW.html`（SHA-256 `935E...073C38`）；R5 t8 设计 pass 只限原对照范围，不外推为完整小程序通过；验收文档 §12.2 已追加。R4/R5 代码/测试/截图/历史保留；阶段2（8路由）待用户实际验收核心六视图后再确认。
- 合同：`P13_WX_SPEC` §12、`P13_WX_ACCEPTANCE` §13 WX-11、`DECISION_LOG` P13WX-17。必须守住：G-01/G-03 每次减1件、多件原项用现有 `saveWorkList` 原子 replace 少1件、1件才整项撤回、同桶有效 select 项只读聚合可展开核对成员、保留原项/替换/操作人/时间、他人操作显示操作人/数量/时间确认、归属不明停止核对；G-02 撤回确认含收货方/单号/行次/方法/条码或桶/数量；D-01 320×568首屏≥2条完整可操作件重行、尽量3条并记录实际/原因；D-02 暂缓；D-03 选件重同车切换先回目标详情不跨单；D-04 不加同车候选已记数；D-05 扫码/手输显示货主与仓库；G-04 扩展清理异常/待确认/恢复内部词，保留安全判定/幂等/guard/取消保留/确认才清除/不确认实发不扣库存/二次确认；G-06 千克一位小数/按计重行单位“件”“包”；G-07 筛选可见行数/已用条件；G-08 标题/搜索提示/单行自动展开/弹层成功文案。
- 数据/边界：验收 4336/DB 继续运行、不 reset/不停服/不改已有订单/作业/用户数据；1/3行详情证据用隔离临时库/夹具（当前无1行单），如需加入用户验收副本先经用户同意；同车候选/状态计数按完整服务端数据口径；预计无 API/迁移，若需只读加性先列缺口/合同影响，不改 Web/PDA 原语义/库存写链；保留065、不改四组/候选、不并入四组L3；不启动阶段2/最终L3/合并/推送/上传/发布/预览重建/业务库迁移。验证：preflight/build、定向API/小程序、受影响E2E；完整原型 vs 实现390/320并排、1/3/15行/三合同/同车两家/跨批同重/减少/总数/他人确认/换趟/409/超时/返回原行；非实现者完整原型 UI/UX 审查；用户实际验收后停。
#### 31.9.1 R6 完成状态（2026-12-20，待用户实际验收）

- 代码 `3f61f3ff`（39 files 全 apps/miniapp；docs 合同 `9446aea2`；未改 API/契约/Web/PDA/迁移/四组）；六核心视图实现 G-01/G-02/G-03/G-04/G-06/G-07/G-08、D-01/D-03/D-05；D-02 缓/D-04 未加；未恢复旧流程。
- 开发自测 preflight/build 0、miniapp **171/171**、文案核心0；独立功能 verifier **PASS**：隔离真后端 1/1（2→1→0、1件整项、他人操作人/时间、409零变更、超时、只动目标桶/行/趟、3→8→+1=9、库存零变化）、R5写链回归1/1、presenter4/4、1/3/15+G-07/08 38/38、UI 52/52、G-01页面写链 320/390 各5/5、F-01/F-02 8/8；报告 `.local/evidence/p13-wx/r6-verify-report.md`。
- 非实现者设计审查：t4 needs_revision（F-01/F-02 320裁切）→ t5修复 → **t6 pass，F-01/F-02 CLOSED**；报告 `.local/evidence/p13-wx/r6-design-review/review-report.md`、最终 compare-390/320.png。E2E 受影响=无（impact-map apps/miniapp 无 Playwright E2E）；可选 outbound-work-list 三次受 root 并发 L3 环境失败未计通过；R5历史5/5保留；未跑完整 test/E2E/L3。
- 边界/副作用：4336 PID5352 health200、DB未 reset/停；1/3/15 隔离库已清理；02 空 session/空趟（0 items，counts仍6/4/1/1，已有订单/行/作业/库存未变，未回滚；见 ACCEPTANCE §13.1）；用户实际验收待做；阶段2/最终L3/合并/推送/上传/发布/预览重建/业务库迁移未启动。
### 31.10 P13-WX R6.1 独立复核最小修复（2026-12-20 用户确认）

- 依据 `.local/evidence/p13-wx-advice/r6-review/review.md`；合同 `P13_WX_SPEC` §12.8、`P13_WX_ACCEPTANCE` §14 WX-12、`DECISION_LOG` P13WX-19。仅六核心最小修复；R6 已通过界面/逐件减少/聚合/历史保留，只补受影响状态。
- **F-R6-01**：scan/manual/bucket → line-record 统一携带并核对来源 `sessionId/tripId/tripNo/tripVehicleNo`；来源会话关闭/最新会话变化/无活动趟/换趟/换车/无法核对时保留来源上下文、提示核对、禁止任何写新趟；未经显式二次确认不得绑定新现场，取消全保留，确认清旧输入；无来源详情入口原行为；reload/onShow 不静默改绑；三入口+取消/确认测试。
- **F-R6-02**：saveWorkList 超时后 verify/retry 均以原账号/key/body(version+operations)/guard 调 replay-first；权威成功清原 pending；409 版本拒绝（原未执行）提示原保存未执行/目标或清单被其他操作更新，不误报已保存；同键异正文 conflict 保留；原趟变化 tripGuardEvidence+统一二次确认；持续超时/500 unconfirmed 保留；不得清缓存/删 pending/换 key/改正文/自动重算覆盖；历史/原操作人时间/库存流水/单条 revoke/replace 语义保持。
- 边界：不改 API/契约/Web/PDA/迁移/四组/065；不改 4336/DB 已有数据、不 reset、02 空会话/审计保留；验证写链隔离库；preflight/build/定向 API+小程序/独立复核；受影响 E2E 按真实映射；不启动完整 test/E2E/L3、阶段2、合并、推送、上传、发布、预览重建、业务库迁移；D6/B9 分别列。
#### 31.10.1 R6.1 完成状态（2026-12-20，待用户实际操作验收）

- 代码 `d265d21a`（父 `89938c38`；12 files 全 `apps/miniapp/**`；未改 API/契约/Web/PDA/迁移/四组/065）；F-R6-01（三入口来源身份/原趟/车号核对、禁止静默绑定新趟）与 F-R6-02（saveWorkList 超时后 verify/retry 原 key replay-first 权威恢复）均 CLOSED；R6 界面/逐件/聚合/历史保留。
- 验证数字：preflight 0；build 0；miniapp **203/203**；定向 API **16/16**；文案 hardHits0/softCore0；独立功能 fix-verifier PASS（F-R6-01 28/28；F-R6-02 隔离真实后端 A–J 全 PASS）；独立复核 fix-reviewer PASS（navigation 45/45、recovery 21/21；must-fix 0；残余 L-01…L-05 low/信息级，详见 ACCEPTANCE §14.1）；R6 compare-manifest 51/51 未改。
- 数据/边界：4336 PID5352 health200，验收库 pre/post 一致（6单/27行/5作业次/6项/12事件/20桶/0流水/2发货/7趟/54日志；02 空会话/空趟/审计保留未回滚）；验收副本 sync 最终代码 582 文件一致（保留 AppID/auto.device/4336）；受影响 E2E 无（apps/miniapp 无 Playwright E2E）；未跑完整 test/E2E/L3、未合并/推送/上传/发布/预览重建/业务库迁移；D6/B9 分别列；待用户实际操作验收六核心；阶段2 后置。
### 31.11 P13-WX 剩余范围连续开发授权与阶段 2 内部闭环（2026-12-20 用户授权）

- 用户授权在已确定 P13-WX 剩余范围连续推进，取代此前逐阶段等待用户确认或转发其他会话审查的推进约定；业务规格/安全红线/合并发布边界仍有效。阶段2全部 8 路由（stock/docs/mine/review/inbound-detail/history/catalog/login）与核心保留；阶段2等用户实际验收核心的旧推进条件由本授权取代（历史保留；用户实际体验状态不代签）。
- 内部流程：每批/子批保留只读核对+本批理解+规格/决策/测试合同登记；队长负责内部计划、分工、实现、非实现者独立功能验证（`s2-verifier`）、完整原型设计审查（`s2-designer`）与整改闭环；计划内子批无需等待用户开工确认。整体完成、测试通过、队长技术收口后提交正式交接（最终SHA/实现范围/文件清单/原始数字/证据索引/已知问题/可操作环境），然后交用户指定独立小程序全栈总审；审查意见落共享工作区文件，开发组直接读取/修复/提交关闭证据，减少用户复制；总审不替代用户实际体验验收。
- 技术边界：库存搜索优先双tab+双层分列不硬加+件重/标签找货/资料不足、D5单码只读不扩整本；单据出/入只读列表/日期分组/筛选/行命中/只读详情/行折叠搜索，B9文件阻塞不放假按钮/不恢复模拟文件；我的仓库概览双层分列+我的作业(work-history本人项)+最近查看出/入引用8/首页2；历史更名我的作业不恢复旧回传；复核保留只读共享清单+逐项撤回/换包及全部安全语义仅重组展示；登录保留P12-4真实流程/接口权限、清内部文案/统一视觉、D6真机真实微信另列；沿用主题/Vant/双视口390×844/320×568；清用户可见内部词（扩展词表覆盖阶段2 present.js）；核心六视图不回归。
- 只读扩展：可加兼容只读查询参数/响应字段（先写清缺口/合同/OpenAPI/测试，旧调用兼容），不得改 Web/PDA 语义/写链/确认链/库存扣减/审计/迁移065；需写接口/新表/迁移/范围外能力先集中提出，继续其他不依赖工作；D6/B9 分列不拖住通用能力；4336/验收DB/用户数据/02空会话保留、不reset/停服、验证写链隔离临时库；不改四组；当前不授权合并/推送/上传/发布/预览重建/业务库迁移/最终L3。
- 常见测试要求：preflight/build/定向 API+miniapp/隔离真实后端/受影响E2E按真实 impact-map（apps/miniapp 无 Playwright E2E；不把历史/环境失败计通过）；不跑完整 test/完整 E2E/最终 L3；非实现者报告/整改关闭证据落 `.local/evidence/p13-wx/s2-*`；D6/B9 各列完成程度与阻塞边界；阶段2完成后正式交接并交独立全栈总审。
#### 31.11.1 S2 完成、内部收口与正式交接（2026-12-20，待独立全栈总审）

- 最终代码 ec41a2ef（父 24c27d4e、7d09d82e）；8 路由 stock/docs/mine/review/inbound-detail/history/catalog/login 实现；兼容只读 API（§13.5）+契约/OpenAPI；核心六视图与核心共享安全 utils 零改；不改 Web/PDA/写链/确认链/库存扣减/审计/迁移065/四组/依赖；旧回传/计划变更/未装/模拟文件/假按钮未恢复；D5单码只读不扩整本目录；B9阻塞无假按钮；D6真机/真实微信阻塞单列。
- 独立功能 s2-verifier PASS（`s2-verify-report.md`）：preflight0/build0；miniapp 291/291；P13 API 27/27（首跑外部并发清理临时库5项环境失败，恢复重试全过，原始日志保留）；独立真实后端3/3；页面探针45/45+43/43；核心R6.1 28/28；文案可见内部词0；4336 PID30568/DB业务表与02空会话一致（后台backup_failed通知+1、设计走查operation_attempts+5透明未回滚）。独立设计 s2-designer t7 needs_revision（F-01 mine/stock建模术语；F-02 320复核KPI拆行）→t8/t9/t10修复→ec41a2ef→t11 **F-01/F-02 CLOSED，最终 pass**（390/320实拍/复扫/快照，t7历史保留）；low/info 已知残差 L-01/L-02/L-03/L-05、O-01/O-02/O-06 等不阻断；L-04/L-06 改善。
- 验收副本同步最终代码 591 文件 diff=0（保留 AppID/auto.device/API base 4336）；4336 为加载新只读API同库重载一次 listener PID30568/launcher10576 health200，无 reset/清库；DevTools 390 发货列表已登录。正式交接 `.local/evidence/p13-wx/s2-handoff.md`；**用户实际体验状态不代签（R6.1核心体验未签、S2实际体验未完成）；外部独立全栈总审待进行（意见落共享工作区文件、开发组直接读取修复/提交关闭证据）；不授权/未执行合并、推送、上传、发布、预览重建、业务库迁移、最终 L3；完整 test/E2E/L3 未跑，E2E 边界不写成通过**。
### 31.12 P13-WX S2FS 全栈总审整改（2026-12-20，用户收到 needs_revision）

- 总审 `.local/evidence/p13-wx/s2-review/review.md`：无鉴权/端侧库存写入/Web确认回归，但 S2-FS-01…06 待处理。团队不扩范围，按合同 `P13_WX_SPEC` §13.7、`P13_WX_ACCEPTANCE` §16 WX-14、`P13WX-23` 定向修复。
- 要求：S2-FS-01 P1 库存分页/标签同一 DB 快照（新只读一致快照/`snapshotVersion`，前端单请求，超限/不完整拒绝且可刷新；隔离并发夹具）；02 P2 消除80/40页串行扫描，明细窄查询，规模请求数/耗时/行数，失败/超限不显示零/完整；05 P2 单据列表批量读模型无逐单详情/全行，10/50条 SQL数/耗时/字节/长单据量，语义/旧调用兼容；03 P2 复核 WXML 不绑原始错误，空清理固定业务提示，纯函数/页面覆盖全/部分/仅删词/未知码/空消息；04 P2 docs chip/mine清空最近等实际热区44×44（不只声明），390/320量测；06 P3 320单据筛选首见日期/滚动线索/错误可见、卡片货主仓库不同时截断；重拍390/320。
- 仅修复现有 S2，不改 Web/PDA/写链/确认链/库存扣减/审计/迁移065/四组/依赖/核心安全；不扩范围；4336/验收库不 reset、02空会话保留、后台通知/操作尝试透明；隔离临时库做写/并发/规模；preflight/build/定向API+miniapp/真实后端/性能+并发；独立功能+设计复验 pass；提交新 SHA、逐项关闭证据 `s2-review/closure.md`，保留原 review.md/历史；不授权合并/推送/上传/发布/预览重建/业务库迁移/最终 L3；实际体验不代签；D6/B9 分列。
### 31.13 P13-WX S2FS 整改关闭（2026-12-20，待独立全栈总审复核）

- 最终代码 cca7d809；提交链 cca7d809←27dc1034←a6b4860a←a5c17837；仅 S2 现有修复、不扩范围；S2-FS-01…06 全部 CLOSED；设计 S2FS-D-01（stock 拒绝态按钮溢出）→27dc1034→t8 CLOSED；t9–t11 错误态44px 补丁→cca7d809→t12 最终抽查 pass。关闭证据 `.local/evidence/p13-wx/s2-review/closure.md`，原 review.md 保留。
- 独立功能 PASS：preflight0/build0；miniapp302/302；API30/30（6文件427s）；隔离真实后端7/7；页面/纯函数探针43/43+27/27+27/27；核心R6.1 28/28；文案原始45均非可见、可见内部词0；范围 `a5c17837..cca7d809` 32 files仅授权、protected/core/deps/migrations126-065零改。性能/并发/规模/错误/触控原始数字见 `s2fs-verify-report.md`、`s2-review/closure.md`：库存一致快照单DB/规范snapshotVersion/超限整包拒绝/并发夹具；小中大9/9/9 SQL/8.52-19.42ms/1请求；单据出库10/50均15 SQL/入库11 SQL/无N+1/无全行；320首开日期可见/错误入视野/卡片底行换行；44px 实测。
- 验收副本 sync cca7d809：592源文件diff0；4336 同库重载一次 listener34328/launcher6412 health200（未reset/清库）；DB pre/post仅 notification_scan_state哈希变、业务/02空会话/审计/通知/operation_attempts40→40一致；DevTools 390已登录。待独立全栈总审复核关闭证据；不授权/未执行合并/推送/上传/发布/预览重建/业务库迁移/最终L3；完整test/E2E/L3未跑（边界不写通过）；D6/B9分列；实际体验不代签。
### 31.14 P13-WX S2FS-R1 复审整改（2026-12-20，进行中）

- 外部全栈总审复审 R1 needs_revision（`s2-review/recheck-cca7d809/total-review-r1.md`）；三项均在现有 S2 范围，团队不扩范围：S2-FS-R1 P1（picker 丢弃 warehouseCode→名称包含混入相似/同名仓）修 warehouseCode 精确、列表/summary/明细/标签/刷新一致、同名可辨、保留 warehouse substring 旧语义；S2-FS-R2 P1（列表服务端 labelMatch vs 明细本地 normalizeToken 删 mm/dtex：MM-01 列表2→明细5、MM 明细全匹配）修明细窄查询携带原 label/件重并采用同一服务端同快照 labelMatch、本地回退严格等价/不删 mm dtex/空规范化不全匹配，覆盖 MM-01/MM/单位/全角/大小写/多词/缺字段/跨仓/列表→明细/刷新；S2-FS-R3 P2（中文夹 ERR_S2FS_UNKNOWN/WORK_LIST_CONFLICT 仍显示）修展示仅安全纯业务中文，含 ASCII 机器码/API/DB/SQL/HTML/栈/换行等一律固定 fallback，recoveryResult.message 旁路审计，原始错误留诊断，覆盖纯码/夹码/API/SQL/HTML/栈/仅删词/正常中文/空消息的纯函数+真实页面/Toast。
- 合同 `P13_WX_SPEC` §13.8、`P13_WX_ACCEPTANCE` §17 WX-15、P13WX-25；保留已通过一致快照/并发、批量单据读模型、320/390 布局触控、R6.1 与历史证据；不改 Web/PDA/写链/确认链/库存扣减/审计/迁移065/四组/依赖/核心安全；4336/验收库/AppID/320 设备保护不 reset/清库/停服；隔离库自证；新团队独立功能+设计复验，新 SHA/原始数字/关闭证据 `s2-review/closure-r1.md`；不跑完整 E2E/L3；不授权合并/推送/发布/预览重建/业务库迁移/最终 L3；D6/B9/实际体验未代签。
### 31.15 P13-WX S2FS-R1 整改关闭（2026-12-20，待外部总审 R1 复核）

- 最终代码 e6d36cc1（父 0259f482）；7 files 仅 apps/miniapp（stock index/stock-view/stock-snapshot/s2-stock；review index/review-view/s2-review-login）；WXML/WXSS 零改；API/契约/后端/迁移/写链/Web/PDA/四组/依赖/核心安全零改。S2-FS-R1/R2/R3 全部 CLOSED；关闭证据 `.local/evidence/p13-wx/s2-review/closure-r1.md`；原 review/closure/recheck/S2 历史保留。
- 独立功能 fs-r1-verifier PASS：R1 66/66、R2 391/391、R3 118/118；旧探针 43+27+27；隔离真实新增 2/2 + 旧 7/7；miniapp 314/314；API 30/30；核心 R6.1 28/28；preflight0/build0；范围 protected/core/deps/migrations 零改。设计 fs-r1-designer pass：162 张 390/320 实拍、982 rect/0 越界、copy-scan HARD9 同前轮/SOFT37/CORE32/OTHER0、可见内部词0；low R1-O1 同行仓卡底/明细 scope 仅名称无 code（请求/数据精确、picker/applied 可辨）不阻断；O-2 空态320需滚/O-3 既有42×44约44容差。
- 4336 PID34328/health200 未重载/未reset/未清库；验收副本 sync e6d36cc1（整体592源文件diff0、7改动文件SHA一致）。透明：既有miniapp会话20:18:35自然过期→经captain批准DevTools开发入口重登1次（先误用demo-access owner失败1次无会话，后用p13wx_keeper成功）；只读差异 sessions42→1（清理41过期+新1）、operation_log54→55（auth.login）、operation_attempts40→45（4过期自动失败+1误试，均not_applied）、notification_scan_state；业务表/02空会话/通知6/工作sessions5一致；未退出/解绑/写业务；DevTools恢复390发货列表已登录。
- 边界：D6/B9分列；完整 test/E2E/L3 未跑（不写通过）；实际体验不代签；待外部独立全栈总审 R1 复核；不授权/未执行合并、推送、上传、发布、预览重建、业务库迁移、最终 L3。
### 31.16 用户环境一致性指示与 R1 后推进（2026-12-20）

- 本地 Web/API/小程序同库用于产品代码/业务逻辑；上线只替换环境配置/部署参数，须同 API 契约、同迁移基线、同候选 SHA；HTTPS 体验真实 wx.login/合法域名/真机验证按 D6/生产门禁不提前宣称；线上问题分类环境配置/数据/设备/接口版本/产品代码，不默认环境，改代码须新 SHA 重验。
- R1–R3 完成后自动独立验证/设计复验/整改闭环并交外部复审（本轮已交 closure-r1.md；外部 R1 结果待返回）；R1 通过后按现有计划继续后续小程序开发，不以 Web 正式上线为前置；继续本地 API/隔离 DB/合成数据；生产联调/真实微信/真机/Web确认扣库存/最终L3/合并/推送/发布分别按门禁，不提前声称完成。
### 31.17 P13-WX S2P 后续质量收尾与环境一致性批（2026-12-20，进行中）

- 用户“后续由你组建团队负责实现”；按已批准 S2 范围做 low 收尾与环境参数核验，不扩功能（D5整本目录/按型号/关联库存未另行确认不启动；B9/D6/生产门禁单列）。
- 范围：S2P-1 R1-O1 同名异码仓库商品卡底/明细头/件重仓库块标题显示名称（code）（仅展示、不改查询/数据/两层）；S2P-2 O-2 320 有效空态首见清除/缩小入口；S2P-3 O-3 stock `.filter-trigger`/applied `.btn-link` ≥44×44；S2P-4 config develop/trial/release 缺失明确错误/非develop禁回环/必须HTTPS不回落localhost + 请求/鉴权/开发门禁/AppID/API base/契约/迁移/候选SHA只读核验+环境准备清单（不存密钥；真实 wx.login/域名/真机/HTTPS 仍 D6/生产未完成不宣称）。合同 §13.10/WX-16/P13WX-28。
- 仅 apps/miniapp stock/helpers/tests/config（如需）+docs；不改 API/契约/后端/Web/PDA/写链/确认链/库存扣减/审计/迁移065/四组/依赖/核心安全；不改 R1 语义；验收环境不 reset/清库/停服；独立功能+设计复验390/320；新 SHA/原始数字/关闭证据 `s2-review/closure-s2p.md`；不合并/推送/发布/预览重建/业务库迁移/最终L3；D6/B9/实际体验不代签。
### 31.18 P13-WX S2P 关闭（2026-12-20，待外部全栈总审）

- 用户“后续由你组建团队负责实现”；按已批准 S2 范围 low 收尾 + 环境只读核验，不扩功能（D5 未确认未做；B9/D6/生产门禁单列）。最终代码 b30a4312（父 3a948aff ← docs 合同 b0611221；代码基线 e6d36cc1）；4 files 全 apps/miniapp（stock index.js/wxss、stock-view.js、s2-stock.test.cjs）；无 API/契约/后端/Web/PDA/写链/扣减/审计/迁移065/四组/依赖/核心安全/config改动。S2P-1/2/3/4 全部 CLOSED；关闭证据 `.local/evidence/p13-wx/s2-review/closure-s2p.md`。
- S2P-1 R1-O1：同名异码仓卡底/明细头/聚合行/件重块/标签分仓/unknown scopeLine 显示名称(code)，非同名保持原名（仅展示，查询数据不变）。S2P-2：首轮 3a948aff 被 verifier 用真实 DevTools 320窗高446判未满足（empty-reset bottom465.1 超19.1px被截）→t4整改 b30a4312 后 reset 379.1..423.1 68×44（余量22.9px）、真实点按恢复全仓、390不变。S2P-3：filter-trigger默认44×44/激活52.6×44，applied btn-link44×44。S2P-4 config/env只读102/102无 config缺陷；develop=4311、trial/release缺失明确API_BASE_NOT_CONFIGURED、非develop回环/非HTTPS→API_BASE_INVALID 0请求不回落、未知环境fail-closed release、开发兼容仅develop+显式storage true、release HTTPS base即生效；环境准备清单10项不存密钥；真实wx.login/域名/真机/HTTPS仍D6/生产未完成不宣称；low S2P-4-O1回环正则仅localhost/127.0.0.1/[::1]不阻断。
- 验证（b30a4312）：S2P-1 64/64、S2P-2/3 34/34、S2P-4 102/102；旧R1 66/66、R2 391/391、R3 118/118；旧探针43+27+27；隔离真实2/2+旧7/7；miniapp317/317；API30/30；核心28/28；preflight0/build0；设计pass（133张实拍、1360rect/0越界、copy同R1基线、无新增可见内部词）；范围4files全miniapp、protected/core/deps/migrations零改。4336 PID34328 health200未动；验收副本sync；DB pre/post仅notification_scan_state 7→7哈希变、业务/02空会话一致（sessions1/oplog55/attempts45/notifications6不变）；DevTools恢复390发货列表已登录。边界：内部PASS+设计pass不代替外部总审；R1外部结果待返回；D5不扩；D6/B9/实际体验/最终L3/合并/推送/发布/迁移不代签。
### 31.19 P13-WX 本地 Web/API/小程序受控联动验收（L2，2026-12-20 外部 next-step，进行中）

- 外部复审 R1+S2P 通过；S2P-4-O1 回环守卫缺口（https://127.0.0.2 仍被接受）保留为 trial/release 地址配置/候选构建前加固项，不阻塞本地开发；本地共库实际运行证据缺口由本批补。合同 `P13_WX_SPEC` §14 / `P13_WX_ACCEPTANCE` §19 WX-17 / P13WX-30。
- 组合：独立 integration worktree/分支（不动 master/P13 工作树/用户 project.config）以 master 35fb6f29 + P13 b30a4312/3c0b9ee6，解决冲突记录 local-only integration SHA；迁移 001–065 含 063_print/064_billing/065_outbound_line_grade_only；临时 DB（独立库名）应用并记录 applied；独立 API/Web 端口 + miniapp 实际运行同 API/DB；4336/验收库只读健康前后、不写不 reset/清库/停服；不合并 master、不推送/发布/预览重建/迁移共享库、不扩 D5。
- 场景：Web 建合成出库订单/趟次→miniapp 读同单原行；miniapp 扫码/手输/选件重仅登记 work-list→Web 同趟读取；Web 变更趟次/确认实发→miniapp 刷新当前趟/历史；stock_buckets/stock_journal 只由 Web 确认链改变、miniapp 零库存写/确认请求；幂等重放/版本冲突/取消/订单改品/跨批同重隔离；两端显示口径一致。记录两端 SHA/工作目录/API/DB 指纹/迁移/全部 HTTP/原始结果/创建清理日志；独立 verifier `link-verify-report.md` + `s2-review/closure-link.md`；组合不可安全跑通先报具体阻塞/可行替代不伪造。仅 L2 本地合成，不写真实微信/trial/真机/生产/最终L3；D6/B9/实际体验/最终L3未代签。
### 31.20 P13-WX 本地 Web/API/miniapp 受控联动验收（L2）完成（2026-12-20，独立 PASS）

- integration local-only `6c103d16decd42fb2c29b61103c0f542fa067c47`（worktree `.local/p13-wx-link-work`/branch integration/p13-wx-local；parents master 35fb6f29 + P13 5e022faf；代码 b30a4312/docs 3c0b9ee6 祖先）；17冲突/三方树审计；临时DB `maozhi_p13wx_link_l2` 迁移130sql/65组 applied65/65 checksum65/65 含063/064/065；API4346 PID20304/Web5184 PID2164真实Chromium/miniapp独立副本+DevTools窗口s4（本地测试AppID wx3828ad1c4f6fc5da/base4346；scanCode mock后真实页面流；边界真实页面JS+HTTP）同API/DB；4336 PID34328 health200全程不变、验收库业务稳定指纹基线=中=终 ece1d386…（排除自驱notification_scan_state）；P13/master/用户配置未动；cleanup exit0 停4346/5184、DROP临时库/账号（仅accept schema/tempUsers0）、state/db.json删、残留none、日志保留；verifier清理后终检一致。
- 六场景通过：Web真实UI创建主单 M CK-20261220-001 e61ad805…改行1按件重/开trip1→miniapp真实DevTools读同单原行并登记6 active项(scan1 mock scanCode/manual1/select4跨批同重320kg；session0fd3866b v6/6件1.88t)→Web读同session/v6一致→Web逐桶确认trip1 2件0.64t部分发货、开trip2空session并确认2件0.64t→整单4包1.28t/剩余0/已出库→miniapp刷新已出库/无活动趟/review最新空只读/history第1趟6项1.88t/line-record禁提交；V换车/X取消/C计划新增行锁商品422两端一致；库存仅Web确认链改变（4×320kg桶各-1：71→69→67；stock_journal仅5行=M4桶+B1聚合；aggregate不变；outbound_shipments seq1/seq2+outbound.confirm；API1340请求归源全部库存/确认/发货写来自Web，miniapp库存/确认写=0 Node51+DevTools解析）；工作项/发货幂等重放200同id/changedTables=[]、同键异正文409 IDEMPOTENCY_CONFLICT、旧version409 WORK_LIST_CONFLICT项仍active、过期趟409 STALE_PLAN零变化、非空趟取消换车409 TRIP_HAS_ACTIVE_ITEMS、撤回revoked留史/有效-1/version+1/库存不变、重复扫码PACKAGE_ALREADY_COUNTED、跨单防重、跨批同重4桶正确；库存parity 13聚合+20实桶行 mismatches=[]（257包/82.2600t+67件/21.7614t；整表参考324包/104.0214t），docs列表整单实发4包1.28t与Web累计一致。
- findings：must-fix 0；F-VER-01/F-MIN-01 非must-fix（medium标签可理解性观察）：miniapp核心出库“Web确认实发”=最新趟confirmed块2包/0.64t（§9.1同趟/同原行/唯一版本，不读order.actual*/整单累计）；Web订单整单累计4包/1.28t；同趟2=2、2+2=4，miniapp docs列表4包一致；属口径范围差异+标签未标“本趟”风险，建议后续P13文案/规格澄清（新SHA→重组合回归；不在集成分支改metrics）；low F-VER-02/03/04、D-MIN-02/03；S2P-4-O1 loopback守卫留trial/release前。报告 `.local/evidence/p13-wx/link-verify-report.md`（PASS+§10清理后终检）、`s2-review/closure-link.md`、`link-web-report.md`、`link-miniapp-report.md`、`link-integration/*`。仅L2本地合成；非真实微信/trial/真机/生产/实际体验/最终L3；未合并/推送/发布/预览重建/共享库迁移；D6/B9分列；D5未扩。
### 31.21 P13-WX 联调后收尾批（2026-12-21，进行中）

- 外部 `recheck-link-6c103d16` 认可 6c103d16 本地共库联动证据（18项独立审计/65迁移/4336未写/清理），LINK-VAL-01指出组合L2未补；S2P-4-O1 loopback缺口需trial/release前收尾；启动小范围收尾不扩功能，保留旧证据不原地改。合同 §15/WX-18/P13WX-32。
- LINK-UX-01：保留§9.1 confirmed数值算法（第2趟2件不改整单4）；所有confirmed派生“Web确认实发”明确“第N趟确认实发”（无活动趟历史仍标趟次，matched=false待确认）；整单累计指标明确范围（权威来源不自行合计/不挪用未核实actual）；覆盖核心出库列表/详情、单据详情、复核等全部位置；同步spec/文案/决策/验收；两趟/更正撤销/无活动趟测试；390/320受影响指标区证据。
- S2P-4-O1：loopback守卫完整IPv4 127/8含127.0.0.2、等价IPv6 loopback、localhost规范化；明确0.0.0.0/::拒绝；保留develop合法本地地址/fail-closed/HTTPS/不回落localhost；不加依赖/密钥/真实外网请求；配置+请求前拒绝测试；真实域名/微信/真机D6仍未验证不宣称。
- LINK-VAL-01：新P13 SHA→新独立integration worktree基于执行时master（当前35fb6f29）+新P13→解决冲突/记录新local-only组合SHA（不合并/推送/不改master/P13/用户配置）；组合上真实执行 preflight/build/定向API/迁移链/定向miniapp全量（按既定miniprogram_npm准备Vant1.11.7；记录首跑316/317环境问题及准备后317/317，不改断言）/受影响E2E（impact/治理；映射all冲突明确本轮定向合同/规则并记账，不跳过门禁/不把未运行写通过）/必要065/064/063组合迁移守卫演练（隔离库up/down/re-up）；不跑完整test/E2E/最终L3；复验两趟流程/标签/数值/库存桶与流水（原联动证据可复用未受影响部分）；新P13 SHA/组合SHA/原始数字/关闭证据 `closure-closeout.md`；独立verifier+设计受影响390/320；B9按现有Web print/files/jobs与miniapp web-only权限差距只读重核列清单；D6/真机/真实微信/HTTPS/实际体验/最终L3/合并/推送/发布/迁移不代签。
### 31.22 P13-WX 联调后收尾批关闭（2026-12-21，独立 PASS + 设计 PASS）

- 新P13代码 b80c7a8b（父19d5808e；13 files全apps/miniapp config/labels/metrics/docs-view/review-view + 4页wxml + tests；无API/契约/后端/Web/PDA/写链/迁移065/四组/依赖/用户config改动）；P13 docs 41342a0f；新组合 `.local/p13-wx-close-work`/branch integration/p13-wx-close：73033493（parents master 35fb6f29+P13 41342a0f）→8dfa0f19（仅2个master-only print/billing迁移测试补065 down）→最终 local-only **06329eda**（仅impact-map显式映射miniapp API目录6spec非skip）；产品树同73033493；旧6c103d16未改；master/P13/用户配置未改、不合并/推送。
- LINK-UX-01 CLOSED：保留§9.1 confirmed数值算法（两趟各2→第1/第2趟确认实发2/2不改整单4）；confirmed.tripNo优先/同快照session.tripNo、无活动趟历史仍辨趟次、matched=false待确认、趟次缺失兜底；docs列表整单累计实发（服务端actual原确认累计投影未叠加更正；不属同趟confirmed不自行合计；有效累计另立合同）；覆盖出库列表/详情、单据详情、复核；miniapp324/324、labels34/34、reproject8/8、P13定向miniapp119/119；设计8场景×5区域×390/320=80张实拍、标签值80/80、无截断溢出错配；O-01 low兜底长标签320折2行（正常后端不可达）/O-02 docs320自然折行/O-03有效更正1/0与docs原累计4同屏标签范围已明有效累计另合同/O-04既有折行。
- S2P-4-O1 CLOSED：config.js拒IPv4 127/8全段（含127.0.0.2及数值别名）、IPv6 ::1压缩/展开/映射/兼容/zone、localhost规范化/userinfo、0.0.0.0/::未指定；请求前0请求；develop本地合法/LAN保留；trial/release HTTPS/缺失明确错/未知fail-closed release/不回落localhost；无新依赖/密钥/外网；独立probe182/182 hard（旧88/182，94失败关闭）；8 soft仅isLoopbackBase未指定返false但isUnspecifiedBase+resolve/request正解；API base仍空，D6未验证。
- LINK-VAL-01组合L2（06329eda）：preflight0(42.1s)/build0(77.4s)；API P13 31/31、既有49/49；迁移守卫有效23/23（首跑21/23因master-only print/billing测试未补065 down→8dfa0f19仅修测试复跑5/5+其余21/21，不改断言）；master守卫17/17+9/9；Web单测7/7（loader仅stub UI sibling不改断言）；miniapp先按既定miniprogram_npm准备Vant1.11.7资源466文件后324/324；impact首跑fail-closed5新miniapp API目录未映射→补映射后exit0(all主165+目录10)，impact单测18/18；按P13治理§31.2既有定向规则执行R3 8spec 30 passed/0 failed/0 skipped/0 flaky(5.1m)，其余167spec/目录套件未跑不写成通过；迁移演练隔离库maozhi_p13wx_close_mig：65 applied→065 down/up→064/063 down→全量re-up，checksumsStable/repeatUpIdempotent true，清理；不跑完整test/E2E/最终L3。
- 两趟复验新隔离库maozhi_p13wx_close_l2/API4347/Web5185：CK-20261221-001，6 active项6件1.88t→确认1第1趟2件0.64t/整单2→确认2第2趟2件0.64t/整单4件1.28t；4×320kg桶各-1、journal4行、aggregate SHA不变、作业保持active；TWO_TRIP_PROOF_OK；独立复算17/17；旧6c103d16证据重核8/8未改；清理exit0（4347/5185/4313/5176空闲、临时库/账号清、state/db.json删）；4336 PID34328 health200全程不变；验收库110业务表SHA一致（仅4张4336运行期表自驱变化非本批写入）。独立close-verify PASS must-fix0（审计14/14、B9只读14/14、终态8/8）；设计close-designer PASS must-fix0（80张/80读回）。
- B9只读重核：master基线已含Web B9 print 23路由全requireChannel(web)（11 admin；/print/jobs/:id/file PDF/XLSX、/print/aliases/template XLSX）；/web/exports、scan-records.xlsx、statements print、maintenance全web-only；miniapp Bearer必403、无文件页/API/download；B9-G1…G5“Web B9已存在但全Web-only；miniapp缺合同端点/归属鉴权/页面下载/D6域名真机”（旧“接口未稳定”不沿用，不绕过不实现）。报告 closeout-verify-report.md、close-design-review/review-report.md、close-l2-report.md、closure-closeout.md。边界仅本地合成/组合L2；非真实微信/trial/HTTPS/真机/相机实扫/生产/实际体验/最终L3；未授权/未执行合并/推送/上传/发布/预览重建/共享或生产库迁移/完整test/E2E/最终L3；D6/B9仍单列；D5未扩；交外部定向复审。
### 31.23 P13-WX NAV-01 四个主 Tab 图标缺失定向整改（2026-12-21，进行中）

- **依据/事实**：用户指出四个主 Tab 只有文字没有图标；外部只读核对 `s2-review/visual-nav-followup.md`、`s2-review/tabbar-fix-instruction.md`：P13 `codex/P13-WX` HEAD `04bfa9d3`（代码 `b80c7a8b`）、已审计 local-only 组合 `integration/p13-wx-close` `06329eda`、验收副本 `.local/p13-wx-acceptance/project` 三处 `tabBar.list` 四项均缺 `iconPath`/`selectedIconPath`；正确完整原型 `.local/evidence/wechat-full-prototype/WECHAT_FULL_PREVIEW.html` 的 tabs 与四个 symbol 有图标。根因=产品配置/资源缺失，非缓存/刷新/登录/上线环境，不能推回用户；属既有设计还原缺陷并为此前外部视觉审查漏项（单测绿/哈希一致/队内 PASS 不得解释为页面设计完整）。**NAV-01 OPEN；修复前小程序整体视觉验收未完成；旧 R1/S2P/收尾批限定 PASS 按原范围保留，不外推整体视觉；完成后仅本批范围交外部复核。** 合同 `P13_WX_SPEC` §16 / `P13_WX_ACCEPTANCE` §21 WX-19 / `DECISION_LOG` P13WX-34。
- **一队成员/档位与 DAG**：`registrar`、`implementer`、`integrator`、`verifier`、`designer` 均显式 `high`（不设 max、不继承队长档位；发现继承/额度异常即停下报告）。任务 DAG：**requirements**（t1，本 OPEN 合同登记，docs-only）→ **implementation**（新 P13 代码 SHA：配置/资源/测试）→ **integration+evidence**（新独立 local-only 组合 + 验收副本最小同步 + 实际 DevTools 8 状态证据）→ 独立 **verification** 与独立 **design review**（并行，均非实现者）→ **docs closeout**（回填/关闭证据）；下游只在依赖完成解锁后由调度派发，不提前抢跑；实施者不给自己签 PASS。
- **范围/图标合同**：仅四主 Tab 图标+必要原生 `tabBar.list` `iconPath`/`selectedIconPath`、包内本地 PNG 资源、结构/资源测试与正式 docs。映射（正确完整原型 tabs/symbol）：发货 `CarOutlined`、库存 `InboxOutlined`、单据 `FileTextOutlined`、我的 `UserOutlined`；普通态用既有 `tabBar.color #697880`、选中态用既有 `selectedColor #315a78`；不改既有颜色、中文标签、顺序、`pagePath`；原生 tabBar（`custom!=true`、无 `custom-tab-bar`）的 `iconPath`/`selectedIconPath` 指向包内本地 PNG（建议 `apps/miniapp/assets/tabbar/` 下 8 个真实文件；81×81px、≤40KB、透明底、同一套线性轮廓、清晰统一；文件名/生成方式由实现合同定）；无网络图/emoji/临时字形/新 UI 库/字体；不改整体信息架构；保持点击切换、选中态与页面一致、bottom 安全区、四页最后一屏/最后卡片/操作入口不被底栏遮挡。**不改 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/数据库迁移；不扩 D5/B9/D6。**
- **测试与证据合同**：结构与资源测试须断言四项 `iconPath`/`selectedIconPath` 非空；8 资源真实存在且非空、合法本地包内路径、有效 PNG/尺寸 81×81/≤40KB/含非透明像素、普通/选中颜色区分且对应配置色、能进入发布包（不被 `miniRoot`/`packOptions.ignore` 等排除）；保留原四入口/文案/顺序/路由/原生 tabBar 断言；不能只测文字通过就签图标通过；须能对基线缺图标状态失败（记录 red 断言/计数→修复后 green），不删/不弱化既有断言，不以 retries/fixme/放宽阈值掩盖。实现/组合上跑相关**定向小程序测试**、`npm run check:preflight`、必要 `npm run build` 并记录命令/exit/原始数字/日志/SHA；**不跑完整 `npm run test`、不跑完整 E2E、不跑最终 L3**（本批非合并队列；纯 docs 批不跑 E2E，不把未运行写成通过）。测试改动与产品改动同等评审/登记；原始证据只落 `.local/evidence/p13-wx/`（不进 Git）并登记 `.local` 测试台账。
- **交付/环境/用户配置保护**：新 P13 代码 SHA + P13 最终 HEAD（仅 NAV-01 范围，逐文件清单，无 API/后端/契约/Web/PDA/迁移/依赖擅改）；新独立 worktree **`.local/p13-wx-nav-work`** / branch **`integration/p13-wx-nav`**，以已审计 `06329eda` 为基础合入新 P13 HEAD，记录 merge base/parents/冲突解决/最终 local-only 组合 SHA/tree 三方审计；**不改 master `35fb6f29`、旧组合 `06329eda`/旧 worktree、P13 源分支历史、用户配置**；不合并 master、不推送、不上传体验版、不发布、不重建预览。验收副本 `.local/p13-wx-acceptance/project` 仅最小同步 NAV-01 所需文件，**保留 AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、本地配置**；不整目录覆盖、不还原/重置；4336 常驻服务/验收 DB/数据/已有会话保持，不写业务数据、不清库、不停服；P13 worktree 既有用户本地 `apps/miniapp/project.config.json`（`M`）不暂存/提交/还原；出 source/组合/验收副本三者一致性与 4336/验收库保护对照证据。
- **DevTools 实拍与独立复验**：在 `390×844` 与自定义 `P13-WX 320x568` **实际验收 DevTools**（4336/验收副本/AppID）逐一点击四主 Tab，2 视口×4 选中态=**8 个底栏状态**；每状态保留包含**完整底栏+页面底部的原始截图**（首屏/底部）、点击与路由日志、视口/页面状态（设备/尺寸/页面栈/选中索引），核对普通/选中图标加载、颜色、中文标签、选中高亮与页面一致、点击切换、bottom 安全区、最后卡片/操作入口/末屏内容不被遮挡。非实现者 verifier 出独立功能验证报告（配置/资源/测试敏感性 red→green/发布包纳入/定向测试/preflight/构建/三者一致性/实际证据/边界）；非实现者 designer 出独立设计复验报告，**公共壳为单独验收项**：原生标题区、底部四 Tab、普通/选中态、选中高亮一致、bottom 安全区、内容底部留白/最后内容不遮挡，对照正确完整原型逐项判定；不得只签局部指标区域/单测绿/哈希；不代签整体视觉/用户实际验收。
- **关闭条件/证据指针**：NAV-01 由 OPEN→CLOSED 仅当 WX19-A…F 全部满足：图标配置与 8 资源合格；测试对基线失败且修复后通过并覆盖发布包纳入；定向测试/preflight/必要 build 通过；新 P13 代码 SHA、新 local-only 组合、验收副本最小同步三者一致且保护项未动；390/320 实际 DevTools 8 状态证据齐全；独立功能验证与公共壳设计复验均 PASS、findings 关闭；关闭证据 `.local/evidence/p13-wx/s2-review/closure-nav.md` 落盘；正式 docs 回填（`P13_WX_SPEC` §16.6、`P13_WX_ACCEPTANCE` §21、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、本节，历史只增不改）。证据根：`.local/evidence/p13-wx/nav-requirements/report.md`、实现/集成/DevTools 证据目录、verifier/designer 报告、`closure-nav.md`。修复前整体视觉 OPEN；关闭后仅本批范围交外部复核，不签小程序整体视觉完整通过；不代签真实微信/真机/HTTPS/合法域名/D6/用户实际验收。

### 31.24 P13-WX NAV-01 关闭（2026-12-21，本批内部验证+设计复验，待外部复核）

- **依据/结论**：`P13_WX_SPEC` §16 / `P13_WX_ACCEPTANCE` §21 WX-19 / `DECISION_LOG` P13WX-34→35 / 本治理 §31.23；t1 requirements → t2 implementation → t3 integration+evidence → t4 独立 verification（verifier，非实现者）→ t5 独立 design review（designer，非实现者/非 t3 证据作者）→ t6 docs closeout（registrar）。**NAV-01 OPEN→CLOSED（本批内部验证 + 设计复验通过，待外部复核）**；修复前小程序整体视觉未完成，本关闭不等于整体视觉验收通过，仅本批范围交外部复核；旧 R1/S2P/收尾批限定 PASS 保留原范围。
- **新 P13 代码 SHA** `8f03fe2598b6d5c98a8f7dd802ac669426fbd0a6`（父 t1 docs `6521442b…`，tree `ad250e41…`，subject `fix(p13-wx): add native tabbar icons for four main tabs`，2026-12-21T15:06:13+08:00）；`git show --stat`：10 files changed, 649 insertions(+), 4 deletions(-)，全 apps/miniapp：`app.json`（四项各加 `iconPath`/`selectedIconPath`）、`assets/tabbar/` 8 PNG（发货 `tab-outbound*.png`、库存 `tab-stock*.png`、单据 `tab-docs*.png`、我的 `tab-mine*.png`）、新增 `tests/tabbar-icons.test.cjs`（645 行/6 项）；`structure.test.cjs` 未改。无 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/数据库迁移/依赖/字体/UI 库/页面逻辑改动。P13 最终 HEAD 为代码 SHA 之上的收口 docs-only 提交（仅六份 docs；完整 SHA 见 `closure-nav.md` §1/`nav-close/close-report.md`）；工作树仅剩用户既有 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f64…0ea35e`，未暂存/提交/还原；gitignored private config `fa285e9e…` 未变）。
- **图标/范围**：正确完整原型 tabs/symbol：发货 `CarOutlined`、库存 `InboxOutlined`、单据 `FileTextOutlined`、我的 `UserOutlined`；8 PNG 81×81 RGBA8 透明底 530–1409B（≤40960），普通非透明像素精确 `#697880`/选中精确 `#315a78` 零偏差，同入口同 alpha 仅换色、四入口互异；t4 独立渲染对角 softIoU 0.9845–0.9936、非对角 ≤0.2579；原生 tabBar 既有颜色/背景/边框/中文标签/顺序/pagePath 保持，custom 未启用、无 custom-tab-bar/网络图/emoji/临时字形/新 UI 库/字体；无页面样式/逻辑改动、无底栏遮挡。
- **新 local-only 组合 `a4c155fdd6e418abfb051d47bc022cf8e2ca8aa8`**：worktree `.local/p13-wx-nav-work`/branch `integration/p13-wx-nav`；parents 旧已审计 `06329eda…` + 新 P13 HEAD `8f03fe25…`；tree `ed989a78430135a32f223d87c908c74b27003a53`；merge-base `41342a0f…`；`--no-ff`，`IMPLEMENTATION_PLAN`/`TEAM_TEST_GOVERNANCE` 双方追加冲突 keep-both，无适配提交；相对旧组合 16 files（miniapp 10+docs 6；781 insertions/11 deletions），`git diff 8f03fe25 a4c155fd -- apps/miniapp` 空（138/138 blob/mode 一致）；旧 06329eda/旧 worktree、master `35fb6f29…` 未动；不合并 master/不推送；local-only 不称最终合并候选。组合包含代码 SHA `8f03fe25`，不含其后收口 docs-only 提交。
- **测试与预检原始数字**：t2 source（`8f03fe25`）定向 `structure+tabbar-icons` **10/10 pass exit0**（墙钟 239.8ms；structure 4/4 未改+tabbar-icons 6/6）；`apps/miniapp/tests/*.test.cjs` 显式 29 文件全量定向 **330/330 pass，fail0/skipped0，exit0**（墙钟 1324.4ms；既有 324+新增 6；**非根 `npm test`**）；`npm run check:preflight` **exit0**（墙钟 58.52s；typecheck api/web/scripts、check:copy、design-tokens 新增0、hover-tooltip 裸 DOM title 0）；`npm run build` **exit0**（墙钟 99.42s；typecheck + `@wms/web max build`，Webpack Compiled 39.13s）；`git diff --check` exit0。基线敏感性：临时副本以 `04bfa9d3` 缺图标 `app.json` 运行新测试 **exit1、6 tests/2 pass/4 fail**→修复后同测试 6/6 pass；t2 另 12 个缺陷变异全部被拦（空文件/80×81/>40KB/错色/不透明底/路径穿越/project 与 private ignore/`custom=true` 等）。t3 组合（`a4c155fd`）定向 **10/10 pass exit0**（墙钟 414.1ms）、显式 29 文件 **330/330 pass exit0**（墙钟 1297.9ms）、`check:preflight` **exit0**（墙钟 44.37s；前两次 exit2 为 worktree 环境准备 stale `@wms` junction、未生成 `.umi`，原始日志保留、未改源码/断言）；组合未跑 build。t4 独立复跑 source/combo/acceptance 各 10/10 exit0、source/combo 各 330/330 exit0；独立变异 25 例全部符合预期（1 对照 6/6 pass；基线 app.json exit1/2 pass/4 fail；其余 23 缺陷全拦）。**未运行完整 `npm test`、完整 E2E、最终 L3、API/Web 单测**，不写成通过；t2/t3 原始日志数字被 t4 复核一致。日志/索引见 `nav-impl/report.md`、`nav-integration/report.md`、`nav-verify-report.md`。
- **验收副本/环境/用户配置保护**：`.local/p13-wx-acceptance/project` 仅最小同步 10 文件（`app.json`、8 PNG、`tests/tabbar-icons.test.cjs`），源文件 130→139（新增 9+变更 app.json、removed 0、其余 129 既有文件哈希不变；同步 10/10 源=目标哈希一致）；相对 P13 代码 SHA 136/138 内容一致（128 原始+8 仅换行规范化；仅 `config.js`/`project.config.json` 预期本地差异 + 未跟踪 `project.private.config.json`）；三处 8 PNG 原字节相同、`app.json` 解析后四项 `text/pagePath/iconPath/selectedIconPath` 一致、新增测试规范化同源；验收副本只读定向 10/10 exit0。保留 `project.config.json` AppID `wx539425b4fa0aacac`（SHA `2f3b5a4d…b65754`）、develop API base `http://127.0.0.1:4336/api/v1`（`config.js` SHA `1ed1f0b9…0e90dde`）、`project.private.config.json` 自定义设备 `P13-WX 320x568`（320×568/dpr2，SHA `1827afb4…e2d51`）、`miniprogram_npm` 466 文件/421,950 字节；4336 PID34328 health200 全程、未 restart/停服/reset/清库/写业务数据。用户 P13 worktree `apps/miniapp/project.config.json` 仍 ` M`（SHA `f4285f64…0ea35e`）未入任何本批提交、未还原；根 master clean。
- **实际 DevTools 8 状态**：t3 实际验收 DevTools 窗口 `maozhi-wms-miniapp`（673×919）+ 验收副本 + 4336；390×844（iPhone 12/13 (Pro)，windowHeight 671）与自定义 `P13-WX 320x568`（windowHeight 446）各四选中态=8 状态；每视口真实 CUA 底栏点击 库存→单据→我的→发货，**8/8 success=true、routeChanged=true、route+title 一致**；32 张状态 PNG（16 原始首屏/底部+16 整窗）+3 附加整窗+8 state JSON，`final-audit` **189/189**；8/8 底部到 maxScroll、末内容 bottom≤windowHeight、下方越界 0、无横向溢出；余量 390 发货50.5/库存50.5/单据50.2/我的63.9px，320 发货16.5/库存16.5/单据16.0/我的30.3px；原始 PNG 301×650/365×648 为窗口缩放输出（逻辑视口以 systemInfo 为准）；会话自然保持已登录、未过期/未重登/未退出，结束恢复 390/发货/health200。证据 `nav-devtools/index.md`、`raw/`、`state/`、`click-log.json`。
- **独立功能验证（t4 verifier）**：**Verdict=PASS，must-fix findings 0**；报告 `.local/evidence/p13-wx/nav-verify-report.md`、证据 `nav-verify/`。独立白盒探针（自写 PNG CRC/解码、ignore 匹配、原型独立渲染）：三处 issues=0；8 PNG 81×81 RGBA8 透明底、530–1409B、普通/选中逐像素零偏差、同入口 alpha 一致仅换色、四组互异；原型对角 softIoU 0.9845–0.9936、非对角 ≤0.2579；ignore 规则 0、`miniprogramRoot=./`。独立复跑 source/combo/acceptance 定向 10/10 exit0、source/combo 显式 29 文件 330/330 exit0；独立 25 例变异全符合预期（24 缺陷全拦）；原始日志数字复核一致。独立自点 DevTools 两视口四 Tab **8/8** `dispatched=true`、route+title 正确，自存 8 原始+10 整窗图，结束恢复 390/发货；integrator 8 状态证据独立审计 **377/377**（8/8 maxScroll/末内容≤windowHeight/越界0、16/16 槽位、目视无遮挡）。残余 R-01…R-08 low/info（320 余量 16px、320 我的既有省略、390 我的 `.page` 0.1px 子像素、两处报告哈希口径注记、首次独立采集环境失败归档重跑等）不阻断。
- **独立设计复验（t5 designer）**：**Verdict=pass，must-fix 0（blocker/high/medium/low 0），principle gap 0**；报告 `.local/evidence/p13-wx/nav-design-review/review-report.md`、证据 `nav-design-review/`。**公共壳单独验收项 pass：A1 原生标题区、A2 底部四 Tab 结构与图标、A3 中文标签/顺序/可读性、A4 选中态与高亮一致、A5 安全区、A6 内容底部留白与页面底部，6/6 aligned**；覆盖 2 视口×4 页=8 状态×首屏/底部=16 画面，逐张审阅 t3 16 原始+16 整窗 PNG，click-log 8/8、state JSON 独立汇总；8 资源独立解码、原型 4 symbol 独立重渲染 alpha 差 ≤1/255、t3 16 原始 SHA 与 state 16/16 相符、独立像素审计 16/16 选中槽一致；designer 另行在 DevTools 完成 **8 次真实 CUA 底栏点击**自拍 16 原始+16 整窗+8 state JSON，独立审计与 t3 全部一致（底部余量同值、8/8 atBottom、无横向溢出、scrollWidth=windowWidth），终态 390/发货/已登录/health200、三配置哈希未变。acceptable deviations D-01…D-05（普通色 #697880 代替原型 muted #52616d 属 P13WX-34/SPEC §16.2 允许、原生 tabBar 字体/高度/反馈、图标槽略大、原生标题胶囊、页面既有内容差异）；残余 R-01…R-06 low/info（普通色对白 4.57:1、320 余量较紧、320 我的既有省略、截图缩放、原型示例数据差异、仅本地模拟器）不阻断。首次自测采集因宿主 CLI 失败弃用重采，非产品 finding。
- **关闭/证据指针**：NAV-01 **OPEN→CLOSED（本批内部验证 + 设计复验通过，待外部复核）**；关闭证据 `.local/evidence/p13-wx/s2-review/closure-nav.md`；收口报告 `.local/evidence/p13-wx/nav-close/close-report.md`（含最终 HEAD 完整 SHA 与 docs 提交链）；正式 docs 回填 `P13_WX_SPEC` §16.6、`P13_WX_ACCEPTANCE` §21/§21.1（WX19-A…F 全部 PASS/CLOSED）、`DECISION_LOG` P13WX-35、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、本节（历史只增不改，§21 状态回填除外）。**边界**：不改 API/后端/契约/库存/发货/确认/作业记录语义/PDA/Web/数据库迁移；不扩 D5/B9/D6；不合并 master/不推送/不上传体验版/不发布/不重建预览/不迁移共享或生产库/不跑完整 E2E 或最终 L3；不代签真实微信/真机/HTTPS/合法域名/用户实际验收；**修复前整体视觉未完成，本关闭不等于小程序整体视觉验收通过**，仅本批范围交外部复核；旧 R1/S2P/收尾批限定 PASS 保留原范围不外推。

### 31.25 P13-WX PA-01/PA-02 P1 修复批（2026-12-21，进行中）

- **依据/事实**：共享全页面审查 `.local/evidence/p13-wx/page-audit-8f03fe25/review.md` 与 `findings.json`（对象 P13 代码 `8f03fe25`、记录时 HEAD `7f1eb32f`；master `35fb6f29`；已审计 local-only 组合 `a4c155fd`（`.local/p13-wx-nav-work` / `integration/p13-wx-nav`）；验收副本 `.local/p13-wx-acceptance/project` AppID `wx539425b4fa0aacac`/base `http://127.0.0.1:4336/api/v1`/设备 `P13-WX 320x568` 保护）判定 **2 项 P1 OPEN、整体页面体验审查未通过**。PA-01：320 选件重总件数弹窗父级按钮各 114×44（x=42..156/164..278），Vant 内层 `.van-button` 各 184×44（x=42..226/164..348）→ 重叠约 62px、第二按钮右溢视口 28px；复核待确认、手输/扫码待确认卡、库存“按标签找货”弹层同类待逐项复核；根因 `class="btn-grow"` 落在 van-button host（`flex:1;min-width:0` 收缩）而内部可见 `.van-button` 仍按固有宽度渲染。PA-02：库存页输入“绝不存在的型号TEST”未提交搜索时 `keyword`/`appliedFilterText` 已变新词，但列表仍 9 项、快照仍 `sha256:93c8…c7af`、请求数 24 未增；`searchNow` 后 0 项、快照 `sha256:1b3e…e8b7`、请求数 25；根因 `keywordChanged` 立即 `updateFilterMeta` 而结果仅 `searchNow`/`load` 更新，草稿被显示为已应用。**PA-01/PA-02 OPEN；整体页面体验审查未通过；旧 NAV-01/R1/S2P/收尾批限定 PASS 保留原范围，不外推整体；完成后仅本批范围交外部复核。** 合同 `P13_WX_SPEC` §17 / `P13_WX_ACCEPTANCE` §22 WX-20 / `DECISION_LOG` P13WX-36。
- **一队成员/档位与 DAG**：本批新团队 `p13-wx-pa`，`registrar`、`implementer`、`integrator`、`verifier`、`designer` 均显式 `high`（不设 max、不继承队长档位；发现继承/额度异常即停下报告）。任务 DAG：**requirements**（t1，本 OPEN 合同登记，docs-only，仅六份正式 docs）→ **implementation**（新 P13 代码 SHA：仅 apps/miniapp 本批必要 WXML/JS/WXSS/文案/tests）→ **integration+DevTools evidence**（新独立 local-only 组合 + 验收副本最小同步 + 实际 DevTools 390×844/320×568 证据）→ 独立 **verification** 与独立 **design review**（并行，均非实现者）→ **docs closeout**（关闭证据 `s2-review/closure-pa.md` 与六份正式 docs 回填）；下游只在依赖完成解锁后由调度派发，不提前抢跑；实施者不给自己签 PASS。
- **范围/修复合同**：仅 PA-01/PA-02 及必要测试/证据/docs。**PA-01**：所有随视口伸缩的 van-button 行（至少 bucket L20-21/L260-261、line-record L20-21/L139-140/L230-231、manual L20-21、scan L20-21、review L21-22/L329-330、mine L6-7/L21-22、stock L507-514，及全量扫描同类 `.btn-grow` van-button/伸缩行），使内部真正可见/可点击 `.van-button` 跟随 host/父容器收缩并填满 host（优先 Vant 官方 `block` prop `.van-button--block{display:flex;width:100%}` 与 host `.btn-grow` 配合，或经证明等价方案）；**禁止**只改 host 宽度、`overflow:hidden` 裁切、删按钮、缩短/隐藏文案、缩小字体/字号规避、改 Vant 库源码/npm 资源、引新 UI 库/字体；320/390 内部 `.van-button` rect 完整落在父容器/弹窗/卡片与视口内、相邻内部按钮不重叠且 gap 正常、宽≈host 宽、高≥44px、文字完整不截断、取消/主操作各自内部中心可独立命中可点击；不得以 host 外框矩形代替内部实测；合成态标 INJECTED、不写业务库；单按钮 block 行不回归。**PA-02**：`pages/stock/index.js`（及必要 WXML/WXSS/文案）区分草稿 `keyword` 与已应用关键词；`appliedFilterText`/筛选计数/`filterLabel`/`clearableEmpty`/空态/列表/快照等一切已应用派生只来自已应用条件；输入只更新草稿、不查询、不改已应用摘要/计数/列表/版本/请求数；草稿与已应用不同时库存页明确可见“未应用/按搜索键查询”提示（320/390，true/false 两态）；`searchNow` 提交草稿为已应用并单次新一致快照请求，pending 不得保留旧列表冒充新结果，成功/空/失败/重试均摘要、空态、列表同源；`applyFilters` 同样提交草稿；`ownerChange`/`warehousePicked` 只用已应用词不静默采用草稿；`clearSearch` 清两者并重载，`resetFilters`/`clearAllFilters` 同时清两者；`retry`/`onShow`/`refresh`/明细/按标签找货/`snapshotParams`/`scopeKey`/`labelKey` 只用已应用词、草稿不泄漏；保留一致快照单请求/校验阻断/竞态取消等既有语义；不新增自动防抖查询（除非先报 lead 并证明不增请求面）；不改 API/后端/契约/快照校验/安全语义/库存发货确认作业记录语义；不顺手做审查可选改进（catalog 文案去重、320 首屏、动态字体等）或扩 D5/B9/D6；不改 API/后端/契约/Web/PDA/数据库迁移/权限/依赖。
- **测试与证据合同**：新增/更新定向测试——PA-01 结构回归（扫描所有 `pages/**/*.wxml`，凡 `<van-button>` class 含 `btn-grow` 必带真值 `block`（裸 block 或 `block="{{true}}"`/`"true"`），缺 `block`/`block="{{false}}"`/非真值失败并给 `file:line`；对基线 `8f03fe25`/`7f1eb32f` 及移除 block 变异必败）并保留实际 DevTools 内部 rect 审计；PA-02 状态机（输入前/编辑中/提交中 pending 不显示旧列表为新结果/成功/空结果/失败/重试/清除/重置/applyFilters 提交草稿/owner 与 warehouse 不采用草稿/提示 true-false/whitespace 沿用既有口径/草稿不泄漏键/竞态）。运行 `apps/miniapp/tests` 显式文件清单全量定向（**非**仓库根 `npm test`）、定向 structure/tabbar（NAV-01 不回归）、`npm run check:preflight`、`npm run build`、`git diff --check`；记录原始 pass/fail/skipped、exit、耗时、日志与 SHA，以及基线 red→green + 变异敏感性。已有测试不放宽/不删除；测试改动同等评审/登记；禁止 retries/fixme/固定 sleep/放宽阈值掩盖；**不跑完整 `npm test`、不跑完整/定向 E2E、不跑最终 L3**；不把未运行写成通过。原始证据只落 `.local/evidence/p13-wx/pa-*`（不进 Git）并登记 `.local` 测试台账。
- **交付/环境/用户配置保护**：新 P13 代码 SHA + P13 最终 HEAD（仅 apps/miniapp 本批必要改动，逐文件清单，无 API/后端/契约/Web/PDA/迁移/依赖擅改）；新独立 worktree **`.local/p13-wx-pa-work`** / branch **`integration/p13-wx-pa`**，以已审计 local-only 组合 `a4c155fd` 为基础 `--no-ff` 合入新 P13 HEAD，记录 merge base/parents/冲突解决/tree 三方审计/相对旧组合差异；**不改 master `35fb6f29`、旧组合 `a4c155fd`/旧 worktree、P13 源分支历史、用户配置**；不合并 master、不推送、不上传体验版、不发布、不重建预览、不迁移共享或生产库；local-only 不称最终合并候选。验收副本 `.local/p13-wx-acceptance/project` 仅最小同步 t2 改动文件（列明清单与前后哈希），**保留 AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、`project*.json`/`config.js`/`miniprogram_npm` 与本地配置**；不整目录覆盖、不 reset、不清库、不停 4336、不写业务数据、不退出/解绑；登录过期按既有开发兼容流程并透明记录；P13 worktree 既有用户本地 `apps/miniapp/project.config.json`（`M`）不暂存/提交/还原；出 source/组合/验收副本三者一致性与 4336/验收库保护对照证据。
- **实际 DevTools 与独立复验**：在 `390×844` 与自定义 `P13-WX 320x568` **实际验收 DevTools**（4336/验收副本/AppID）复验：PA-01 内部 `.van-button` rect 审计覆盖全受影响行（父容器/host/内部 rect、重叠越界判定、宽≈host、高≥44px、文字完整、取消与主操作为独立内部中心命中/点击日志）与截图，合成态标 `INJECTED`；PA-02 输入前/编辑中/提交中/成功/空结果/失败/重试/清除的状态、请求计数与参数、快照版本/哈希、摘要/提示/列表与截图，两视口证明摘要与列表同一快照版本（失败/错误态用不写业务库的受控方法并标明）；NAV-01 图标/公共壳无回归抽检；PNG/JSON/日志落 `.local/evidence/p13-wx/pa-*`。非实现者 verifier 独立功能验证（diff/测试敏感性与变异/定向测试/preflight/build/三处一致性/DevTools 证据/边界回归）出 PASS/needs_revision + findings（must-fix 关闭）；非实现者 designer 对照正确完整原型 `.local/evidence/wechat-full-prototype/WECHAT_FULL_PREVIEW.html` 做独立设计复验，**受影响面 + 公共壳回归为单独验收项**，pass/needs_revision；不得以单测绿/哈希/局部指标替代视觉复验；不代签整体页面体验/整体视觉/用户实际验收。不重建/猜测改写审查造成的“最近查看”本地记录（透明说明）。
- **关闭条件/证据指针**：PA-01/PA-02 由 OPEN→CLOSED（仅本批范围、待外部复核）仅当 WX20-A…F 全部满足：PA-01 内部按钮布局在 320/390 全受影响行无重叠越界且结构回归/基线敏感/变异拦截；PA-02 草稿/已应用同源快照、提示与状态机测试、基线与变异敏感；定向 miniapp 全量/preflight/build 通过并记原始数字；新 P13 代码 SHA、新 local-only 组合（基于 `a4c155fd`）、验收副本最小同步与配置保护证据齐全；390/320 实际 DevTools 证据齐全；独立功能验证与独立设计复验（受影响面 + 公共壳单独验收项）均通过、findings 关闭；关闭证据 `.local/evidence/p13-wx/s2-review/closure-pa.md` 落盘；正式 docs 回填（`P13_WX_SPEC` §17.6、`P13_WX_ACCEPTANCE` §22、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、本节，历史只增不改）。证据根：`.local/evidence/p13-wx/pa-requirements/report.md`、`pa-*` 实现/集成/DevTools/验证/设计目录、`closure-pa.md`。**不将整体页面体验审查/小程序整体视觉记为通过**；旧 NAV-01/R1/S2P/收尾批限定 PASS 保留原范围，整体交外部复核；不代签真实微信/真机/HTTPS/合法域名/D6/用户实际验收。

### 31.26 P13-WX PA-01/PA-02 修复批关闭（2026-12-21，本批内部验证 + 设计复验，待外部复核）

- **依据/结论**：`P13_WX_SPEC` §17（合同 §17.1–§17.6 + 收口 §17.7）/ `P13_WX_ACCEPTANCE` §22 WX-20/§22.1 / `DECISION_LOG` P13WX-36→37 / 本治理 §31.25；DAG t1 requirements（合同 `cbaf174e`）→ t2 implementation（`746946b2`）→ t3 integration+DevTools（发现 PA-01 block-only 运行期仍红→t7 repair `5c1e966d`→最终组合/验收副本/实际 DevTools）→ t4 独立 verification（verifier，非实现者）→ t5 独立 design review（designer，非实现者/非 t3 证据作者）→ t6 docs closeout（registrar）。**PA-01、PA-02 OPEN→CLOSED（仅本批范围，本批内部验证 + 设计复验通过，待外部复核）；整体页面体验审查（14 路由）仍未通过/未完成，不签小程序整体视觉/整体页面体验/真实微信/真机/HTTPS/用户实际验收；旧 NAV-01/R1/S2P/收尾批限定 PASS 保留原范围。** 关闭证据 `.local/evidence/p13-wx/s2-review/closure-pa.md`；收口报告 `.local/evidence/p13-wx/pa-close/close-report.md`。
- **新 P13 代码 SHA/最终 HEAD**：最终代码 **`5c1e966d6e2b0b0a4fa4ae4eebddf91eac53db40`**（t7 repair，父 t2 `746946b266823e052ce2c1ba15d76e9ee68b9192`，tree `895278d6b9525f672d04be062f10f232334fd18c`，subject `fix(p13-wx): enforce inner van-button width on narrow screens`；8 files +132/-30：7 页 WXML + `tests/pa-fixes.test.cjs` 加强）；t2（父 t1 合同 docs `cbaf174eb3b136a0a43756ea13f88fbf694540b1`，tree `2d3ef6761745ce1c0fe5f11ee5977688b8c1721e`，subject `fix(p13-wx): fix small-screen button overflow and stock search draft sync`；11 files +1553/-33）。本批共 11 个 `apps/miniapp` 文件：7 页 WXML（bucket/line-record/manual/mine/review/scan/stock）、`pages/stock/index.js`、`pages/stock/index.wxml`、`pages/stock/index.wxss`、新增 `tests/pa-fixes.test.cjs`（1,560 行/14 项）、更新 `tests/pages-smoke.test.cjs`；无 API/后端/契约/Web/PDA/迁移/依赖/Vant 源码/`miniprogram_npm`/`app.json`/`assets`/配置改动。P13 最终 HEAD 为代码 SHA 之上的收口 docs-only 提交（仅六份 docs；完整 SHA 见 `pa-close/close-report.md` 与交付报告）。工作树仅剩用户既有 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`，未暂存/提交/还原）。
- **PA-01 方案/范围**：全量 27 个 `.btn-grow` van-button（bucket 4、line-record 7 含原 L118 `block="{{true}}"`、manual 2、mine 4、review 6、scan 2、stock 2）真值 `block` + `custom-style="width: 100% !important; min-width: 0 !important;"`；t2 仅 `block` 在真实 DevTools 中无效（内部原生 `<button>` 已带 `van-button--block` 仍 184px；微信原生默认宽度优先于单 class），t3 留 RED 基线 `746946b2` 13 状态并上报 lead，t7 追加以 Vant `customStyle`→`rootStyle` 输出到内部 `<button>` inline `!important` 压过 184px；高度仍 44px；未改 Vant 源码/npm/app.wxss/字号/文案/裁切，未引新 UI 库/字体。
- **实际 DevTools 证据数量/关键数字**：验收 DevTools（验收副本+4336+AppID `wx539425b4fa0aacac`）390×844 与 `P13-WX 320x568`。PA-01 最终 `5c1e966d`：2 视口×14 状态=28 状态捕获，每视口 15 行/28 内部按钮=**30 行/56 内部按钮全 PASS**（内部=host maxWidthDelta 0px、重叠 0、右溢父行 0、右溢视口 0、高 44、同排对齐、gap=CSS 8/10/6、文字 rect 全在按钮内）；命中 28 次运行（t3；安全动作真实坐标 tap 生效、主/写操作用计数 stub 命中=1 无真实 handler/网络）全 PASS、requestsDelta 0、blockedWrites 0；t4 独立复测每视口 32 步（22 stub-hit+6 real-tap+4 post-stub-state）全 PASS=64 步。关键 rect：320 总件数弹窗 host=内部 **42..156/164..278（114×44）**、390 **48..191/199..342（143×44）**；320 标签弹层 **13..155/165..307（142×44）**、390 **13..190/200..377（177×44）**；320 mine 横幅 **27..157.5/165.5..296（130.5×44）**。RED 基线 `746946b2` 保留 13 状态全 FAIL：320 总件数弹窗内部 42..226/164..348 → 重叠 62px、右溢 28px；320 标签弹层重叠 32、右溢 29；390 标签内部右 384>父右 377。t3 `audit/final-audit.json` **107/107**、81 张 PNG 有效，t4 独立复核一致；`state/` 每状态 rect JSON、`raw/` 截图、`click-log.json` 命中日志。
- **PA-02 实现/证据**：`keyword` 草稿 / `appliedKeyword` 已应用单一事实源 / `keywordDraftDirty`；`keywordChanged` 只改草稿与只读提示“关键词尚未应用，按搜索键查询”（`.draft-hint` 既有 token，320 `14..306×103..127.8`、390 `14..376×103..127.8`，文本 168×16.8 单行），不查询摘要/计数/空态/列表/版本/请求数；`updateFilterMeta`/`hasActiveConditions`/`scopeKey`→`labelKey`/`snapshotParams`/明细/标签/onShow/refresh/retry 只读已应用词；`searchNow`/`applyFilters` 提交草稿并单次一致快照请求、`load()` pending 中性（loading=true、groups=0、snapshotReady=false、version=''、0 旧卡片）；成功/零结果/失败/重试同源；`clearSearch`/`resetFilters`/`clearAllFilters` 双清；owner/warehouse 不采用草稿；未新增自动防抖查询，未改快照校验/门控/取消/安全/业务语义。t3 两视口各 6 组 PASS（编辑中 9 组 `sha256:93c8df54…c7af`、摘要空、请求 Δ0、提示可见；提交中中性 +1 GET；零结果 0 组 `sha256:1b3e282f…e8b7` 摘要/空态/计数同源；清除恢复 9 组 `93c8…c7af`；每视口仅 3 条 GET 200、blockedWrites 0）。t4 独立两视口×14 阶段各 **52/52 断言全 PASS**（合计 104）：编辑中/再次编辑 Δ0 请求；提交 pending 受控延后 7000ms（searchNow）/6500ms（其余）；零结果同上；正向 `H815B` 2 组版本 `sha256:9dc47bdc…` 摘要/2 卡片同源；草稿态 owner GET `?owner=OWN-JC`（8 组、`sha256:04f900c3…`）、+warehouseCode `WH-EH`（4 组、`sha256:6cff29dc…`）均不含 keyword；reset 恢复 `93c8…c7af`；INJECTED 模拟网络失败（`failNextSnapshot=1`，非真实后端故障）显示错误/可重试且无旧列表、摘要仍已应用词；失败中再编辑不发请求不改摘要；retry 只用已应用词（GET 不含草稿 OTHER、恢复 `1b3e…e8b7`、草稿保留并提示）；全阶段仅 GET（320 至 retry 9 条/390 10 条，另含注入失败一条；final reset 后 10/11），blockedWrites 0。透明边界：DevTools 输入工具不回传 Vant change，草稿用页面真实 `keywordChanged({detail})`；加载瞬时帧未截屏（同步 `p.data` 中性态+0 旧卡片 UI 量测+单测）；失败/重试为 INJECTED；即时筛选/明细/标签等由 t2 状态机测试与 t4 覆盖。
- **测试/基线/变异/preflight/build 原始数字**：新增 `tests/pa-fixes.test.cjs` 14 项（PA-01 解析器自检/结构回归/静态不变量 + PA-02 静态与 (a)–(i) 状态机）；`pages-smoke.test.cjs` 仅将旧“ownerChange 带未提交草稿 keyword=B1”断言改为“不带草稿+草稿保留+`keywordDraftDirty===true`+摘要不含 B1”并新增显式 `searchNow()` 后 +1 请求带 `keyword=B1` 断言，未删/放宽/retries/fixme/sleep。基线 `7f1eb32f`（产品=`8f03fe25`）同一新测试 **tests 14 / pass 2 / fail 12，exit 1**，PA-01 列 **26 处 `block=缺失`** →修复 14/14。t2 source：定向 5 文件 70/70、miniapp 显式 30 文件 344/344、`npm run check:preflight` exit 0（126.16s）、`npm run build` exit 0（216.06s）、`git diff --check` exit 0；变异 M01–M15 15/15 被拦截。t7 最终代码：定向 **70/70**（duration 492ms/wall 0.63s）、miniapp 30 文件 **344/344**（wall 1.83s）、`check:preflight` **exit 0**（79.31s；typecheck/copy 禁用词 0/design-tokens Web 900 新增 0/hover TSX 508 裸 DOM title 0）、`npm run build` **exit 0**（122.08s；严格类型检查 + Web 构建成功 `event - Build index.html`）、`git diff --check` exit 0；变异 R01–R13 **13/13** 被拦截（仅保留 block 移除 custom-style、width/min-width 缺 `!important`、移除/`block="{{false}}"`、夹带 font-size/overflow:hidden、属性误写 customstyle 等）。t4 独立复跑源/组合定向各 **70/70**、miniapp 各 **344/344**、验收副本 **24/24**（pa-fixes+tabbar-icons+structure）均 exit 0；独立变异 C00 14/14 绿、B00 2/12 red、V01–V23 **23/23**（PA-01 9+PA-02 14）全拦。日志：`pa-impl/logs/repair-*.log`（t7）、`pa-impl/logs/targeted-tests.log`/`miniapp-tests-full-postcommit.log`/`baseline-red-pa-fixes.log`/`mutations-*.log`（t2）、`pa-integration/logs/final-combo-*.log`（最终组合）、`pa-verify/logs/`（t4）。**未运行完整 `npm test`、完整/定向 E2E、最终 L3、API/Web/PDA 测试/构建**；组合未跑 build（t7 提交前同 tree `895278d6…` 已跑），t4 仅复核 t7 preflight/build 与 t3 preflight 原始日志；不把未运行写成通过。
- **新 local-only 组合/验收副本/环境**：组合 `.local/p13-wx-pa-work`/`integration/p13-wx-pa` = **`f135e32bfa720389ecb3593e209c2947b6c7d68a`**，tree `a02f2740e4a626eb15cdd7eab7f30aaeadf2b18d`，parents `8476ee28000bc6974eb7350574381906fe72bb3a`（组合① `a4c155fd` 合 t2 `746946b2`）+ `5c1e966d6e2b0b0a4fa4ae4eebddf91eac53db40`（t7），merge-base `746946b2`；`--no-ff` 无冲突、无适配提交、worktree clean；相对旧组合 `a4c155fd` 17 files changed, 1808 insertions(+), 47 deletions(-)=11 miniapp+6 docs（P13 侧 `7f1eb32f` NAV 关闭 docs 与 `cbaf174e` PA 合同 docs）；`apps/miniapp` 与 P13 `5c1e966d` **139/139** blob+mode 一致；组合① 344/344 + preflight exit 0 151.63s、最终组合 **344/344**（duration 1994.27ms/wall 2319.7ms）+ `check:preflight` **exit 0**（90.72s）；未改 master `35fb6f29`、旧组合 `a4c155fd`/旧 worktree、P13 源历史、用户配置；未合并/未推送，local-only 不称最终合并候选。验收副本 `.local/p13-wx-acceptance/project` 源 **139→140**，仅最小同步本批 11 路径（t2 11 文件：10 改+新增 `tests/pa-fixes.test.cjs`；t7 delta 8 文件：7 WXML+`tests/pa-fixes.test.cjs`），无删除；与组合 137/139 内容一致（118 raw+19 EOL）+仅 `config.js`/`project.config.json` 2 个预期本地差异+额外本地 `project.private.config.json`；只读定向 24/24 exit 0。保留 AppID `wx539425b4fa0aacac`、base `http://127.0.0.1:4336/api/v1`、设备 `P13-WX 320x568`、`project.config.json 2f3b5a4d4433bdc3718b8c3747c9f01fda9381496b77ff9a7681325b32b65754`、private `1827afb4dd0f5ad73f53a3ebd30815c249119076712e12cf1126996cb09e2d51`、`config.js 1ed1f0b98940528257da4201c2e4894479c135b62ede4f42f9998d65b0e90dde`、`app.json 98c7cb7b47f345c40b50881ad4847662cd8abf87fcf1adea55281b082d25d37a`、`miniprogram_npm` 466 文件/421,950 字节；4336 PID 34328/health 200/startTime 全程不变、未重启/停服/reset/清库/写业务；两段同步后各 refresh 一次 ok=true；会话自然保持登录，未过期/未重登/未退出/未解绑；未进任何详情、未新增“最近查看”变化，不重建/猜测改写审查造成的变化；终态 390×844/发货/已登录/health 200，无 guard/注入残留。
- **NAV-01/独立功能验证/设计复验**：NAV-01 四主 Tab×两视口 8 张 `switchTab` 抽检截图（`pa-devtools/raw/nav-<vp>-<tab>-PASS-5c1e966d.png`）路由/标题/底部四图标/选中高亮正常；`tabbar-icons` 6/6 在组合 344/344 与验收 24/24 中；`app.json`/8 PNG/assets/app.wxss/app.js/utils 零 diff；透明：本批 CUA 底栏点击未生效改用 switchTab（上一批 NAV-01 8/8 真实 CUA 点击仍为原范围，本批未改导航代码）。t4 verifier **Verdict=PASS，must-fix 0**（残余 R-01…R-07 low/info），报告 `.local/evidence/p13-wx/pa-verify-report.md`、证据 `pa-verify/`（65 PNG/67 state JSON/65 logs/独立脚本/`mut/`）：独立扫描 14 页面 WXML/79 van-button=27 btn-grow 全 block+custom-style、52 非 btn-grow 无遗漏伸缩行；独立 23 变异全拦、自测 DevTools 两视口×14 状态（30 行/56 按钮全 PASS、每视口 32 步命中全 PASS、requestsDelta 0、blockedWrites 0）、复核 t3 107/107 与 81 PNG 哈希；补充非 btn-grow 单按钮（原生 184×44，位于卡片/行/视口内，无越界重叠，不在本批范围）。t5 designer **Verdict=pass，must-fix 0（blocker/high/medium/low 0）、principle gap 0**：PA-01 320/390×14 状态与 PA-02 各态 aligned，**公共壳单独验收项 A1–A6 6/6 aligned**（原生标题区/底部四 Tab 图标/中文标签·顺序·可读性/选中高亮一致/安全区/底部留白·末内容不遮挡；NAV-01 无回归）；acceptable deviations D-01（320 mine-hidden 首枚「重新打开未确认提示」130.5×44 内折两行 8+1、文字 112.5×32.5 完整未截断、390 单行，不阻断，后续排版专项）/D-02（原型 oninput 即时过滤 vs 既有按搜索键提交+未应用提示，合同选择）/D-03（按钮等宽/取消左主操作右沿既有组件语言，非像素稿）/D-04（Vant small 13px 字号既有差异，本批未改字号）；残余 R-01…R-07 low/info；报告 `.local/evidence/p13-wx/pa-design-review/review-report.md`、证据 `pa-design-review/`（自测 16 PNG/46 state JSON；独立核对 t3 28+28 JSON=30 行/56 按钮/0 失败、64 步全 PASS、107/107、验收 16/16 文件规范化等于 P13 blob）。
- **关闭/证据指针/边界**：PA-01、PA-02 **OPEN→CLOSED（本批内部验证 + 设计复验通过，待外部复核）**；关闭证据 `.local/evidence/p13-wx/s2-review/closure-pa.md`；收口报告 `.local/evidence/p13-wx/pa-close/close-report.md`；正式 docs 回填 `P13_WX_SPEC` §17.7、`P13_WX_ACCEPTANCE` §22/§22.1（WX20-A…F 全部 PASS/CLOSED）、`DECISION_LOG` P13WX-37、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、本节与 s2-review README 最新状态（历史只增不改，§22 状态回填除外）。**边界**：仅 PA-01/PA-02 及必要测试/证据/docs；未做审查可选改进（catalog 文案去重、320 首屏、动态字体）；不扩 D5/B9/D6；不改 API/后端/契约/Web/PDA/数据库迁移/库存发货确认作业记录语义/快照校验/权限/依赖；不合并 master/不推送/不上传体验版/不发布/不重建预览/不迁移共享或生产库/不跑完整 E2E 或最终 L3；不代签真实微信/真机/HTTPS/合法域名/用户实际验收；**不将整体页面体验审查（14 路由）/小程序整体视觉记为通过**，本关闭仅本批范围交外部复核，旧 NAV-01/R1/S2P/收尾批限定 PASS 保留原范围；不重建/猜测改写“最近查看”本地记录。

### 31.27 P13-WX 视觉方向 C+A 发货页正式原型批（2026-12-21，进行中/OPEN）

- **依据/结论**：用户 2026-12-21 视觉方向决定——以 C 为主、吸收 A 的优点，七行混合方向：**顶部统计和筛选=同 C；车辆信息组织=同 C；收货方分组=同 C；发货任务状态优先级=同 A；任务卡片信息密度=同 A；单号及商品明细=保留独立展示；整体视觉层级=同 C**；C 最有机会成为全小程序统一设计方向但**不直接推广库存/单据等所有模块**（各页按自身业务关系设计）；先做发货页正式原型，在 390×844 与 320×568 实际运行，再决定是否作为整个小程序视觉样板。只读依据：`.local/evidence/p13-wx/visual-design-research/`（README、VISUAL_DIRECTION_PROPOSALS、OUTBOUND_PAGE_DESIGN、DIRECTIONS_BRIEF、CRITIQUE_AND_RECOMMENDATION §13、prototypes；独立评审原推荐 B、A/C 受 R-02 约束仅候选，研究为静态 HTML/Chromium E1，不替代用户决策、不关闭 R-02）。基线：P13 `codex/P13-WX` HEAD **`e9c7b748`**（代码 `5c1e966d`）、master **`35fb6f29`**、已审计 local-only 组合 `f135e32b`；**prototype worktree `.local/p13-wx-visual-c-work` / branch `codex/p13-wx-visual-c` 从 e9c7b748 新建、初始 clean**；P13 主 worktree `.local/p13-wx-work` 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f64…0ea35e`，绝不暂存/提交/还原）；验收副本 `.local/p13-wx-acceptance/project` AppID `wx539425b4fa0aacac`/API base `http://127.0.0.1:4336/api/v1`/自定义设备 `P13-WX 320x568` 保护。合同 `P13_WX_SPEC` §18 / `P13_WX_ACCEPTANCE` §23 WX-21 / `DECISION_LOG` P13WX-38；登记报告 `.local/evidence/p13-wx/visual-c-requirements/report.md`。**合同登记时全部 OPEN/进行中；仅 prototype 分支 docs-only；C 样板地位待用户决定。**
- **一队成员/档位与 DAG**：本批新团队 **`p13-wx-visual-c`**；成员 `registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer` **均显式 `high`**（不设 max、不继承队长档位；发现继承/未声明/额度异常即停下报告）。任务 DAG：**合同登记 + 设计规格**（registrar t1 docs-only 六份 docs；design-lead 设计规格）→ **implementation**（prototype 分支仅 `pages/outbound` 必要 WXML/WXSS/JS + 必要本页只读 helper/tests）→ **integration + DevTools evidence**（验收副本 pre-state 备份/最小同步/恢复预案 + 实际 DevTools 390×844/320×568 证据）→ 独立 **verification** 与独立 **design review**（并行，均非实现者/非证据作者）→ **docs closeout**（关闭证据 `closure-visual-c-prototype.md` + 六份正式 docs 回填）；下游只在依赖完成解锁后由调度派发，不提前抢跑；不开始他人已分派任务；实施者/证据作者不给自己签 PASS。
- **范围/设计合同**：仅 `apps/miniapp/pages/outbound` 必要 WXML/WXSS/JS + 必要本页只读分组/排序/展示 helper + 必要新增/更新测试；原生 WXML/WXSS/JS、仅 `@vant/weapp` 1.11.7、既有 `app.wxss` tokens/系统字体、原生 navigationBar/tabBar（NAV-01 图标与选中高亮不回归）；七行混合合同详见 `P13_WX_SPEC` §18.3（顶部统计和筛选同 C——完整 `van-search`、计数在上/标签在下的四统计筛选 Tab、列表头“发货计划 N 张 · 按车次”+筛选入口、仅 `filterCount>0` 的 44px 条件摘要带/44×44 清除；车辆信息组织同 C——按 `vehicleNo` 分组车头、共享货主/仓库仅全同才上提、同车 chip、缺车号逐单独立不猜合并；收货方分组同 C——车辆组内以收货方为主分组单位、同车同收货方多单归并但每单独立不合计、不同收货方/不同车不合并；任务状态优先级同 A——`全部` 中车辆/收货方/任务按 working(记录中)→pending(待开始)→confirmed(已确认)→其他/未知/空尾段优先、同级稳定、保留业务状态+任务状态两轴不合并、`other` 中性不进四 Tab；任务卡片信息密度同 A——紧凑有层级、关键信息一屏可读；单号及商品明细独立展示——单号独立成行/区、行数“N 行商品”、数量明细独立 44px 控件、展开既有四指标+估算、不可用“待确认”不编造；整体视觉层级同 C——车头最强、收货方次之、右对齐包/吨大数字、业务状态描边、任务优先标识、token-only）；仅前端对已加载数据只读分组/排序，保留现有业务/查询/筛选/搜索/计数/分页/加载更多/展开/跳转语义；不改其他页面（库存/单据等）/API/后端/契约/数据库迁移/库存发货确认作业记录语义/其他共享逻辑（`present.js`/`metrics.js`/`constants.js`/`api.js` 等）/主题 tokens/`app.wxss`/`app.json`/`assets`/`miniprogram_npm`/Vant 源码/依赖/用户配置；不引新 UI 库/字体/主题；**R-02（生产级 `pageSize=10` 跨页分组/只读排序前置）仍为后续决策门，本批仅以当前真实 6 单（total=6、一页全量）验证，不声称解决全量分页/跨页归并/跨页排序/facets 一致性、不关闭 R-02**；边界/长文本/安全区/底部留白/≥44 触控/320×568 压力按合同。
- **测试/证据合同**：新增/更新逻辑与结构测试（分组/排序/收货方归并/空车号/共享行/同车 chip/摘要带/两轴/other 中性/稳定排序/不丢单不重算/展开保留/结构不变量等）；**基线 `e9c7b748` 上新增测试必败（red，列失败断言/计数）→修复后 green**；变异敏感性被拦截（丢单/合并不同收货方/合并空车号/猜车号/共享行误上提/同车计数与实际可见矛盾/other 混入 pending/排序不稳定或反向/重算 counts/草稿或搜索词入带/货主编码泄漏/清除误重置 Tab 或搜索/展开丢失/数量明细触发跳转/缩字号或 overflow 隐藏/新裸色或新库等）；已有测试不放宽/不删除、不加 retries/fixme/固定 sleep/放宽阈值；测试改动同等评审、登记。运行 `apps/miniapp/tests` **显式文件清单的全量定向**（原 30 个 `.test.cjs` + 新增；**不是**仓库根 `npm test`；登记时基线记录 344/344）、定向 `structure.test.cjs`/`tabbar-icons.test.cjs`（NAV-01 不回归）、`npm run check:preflight`、`npm run build`、`git diff --check`；记录原始 pass/fail/skipped、exit、耗时、日志路径、SHA；**不跑完整 `npm test`、完整/定向 E2E、最终 L3**；不把未运行写成通过、不把 L2 当 L3/可合并。**真实 DevTools 两视口实际运行（非静态 HTML/Chromium 原型）**：在实际验收副本 DevTools（4336 + AppID `wx539425b4fa0aacac`）390×844 与自定义 `P13-WX 320x568` 实际运行：默认全部首屏/底部（6 单、5 车次、期望顺序 `-03 → [31268: -01/-02] → -04 → -06 → -05`、同车 chip、两轴、精度、行数、末尾“已显示全部 6 张”、底部留白/无遮挡）；四统计 Tab 实际点击（计数恒服务端 facets 默认 6/4/1/1；列表正确：全部 6/待开始 4/记录中 1/已确认 1）；数量明细展开/收起（独立 44×44 控件真实命中、不跳详情、四指标+估算、再收起）；筛选弹层与生效条件带三态（仅仓库/仅非仓库条件/多条件：入口联动仓库名或「筛选」+点/下划线+徽标、chips 顺序/中文值/数量=filterCount、清除 44×44、筛选后同车 chip 随服务端 `sameVehicleCount` 重算、清除仅清已应用保留 Tab/搜索、空结果带与出口）；搜索/清除（请求 `search`/结果/计数/搜索词不入带）；空/加载/错误按真实现状（受控注入标 `INJECTED`、不写业务库）；截图/点击/状态/rect 量测；**≥44 内部实际控件**（Vant 内部元素 rect，不以 host 外框代替——PA-01 教训）；无横溢/重叠/遮挡/丢单/错序；长文本/320 首屏余量实测；证据只落 `.local/evidence/p13-wx/visual-c-*`（不进 Git）并登记 `.local` 测试台账。
- **交付/环境/用户配置保护**：prototype 分支实现代码 SHA/最终 HEAD（仅允许文件，逐文件清单、父/tree、+/- 统计）；合同登记与收口 docs-only commit 均在 prototype 分支；**不并入 `codex/P13-WX`、不合并 master、不推送、不上传体验版、不发布、不重建预览、不共享或生产迁移**；不改 P13 主分支/主 worktree `.local/p13-wx-work`、不改旧组合 `f135e32b`/其他 worktree/P13 源历史/用户配置；local-only prototype 不称最终合并候选。验收副本 `.local/p13-wx-acceptance/project` **仅为实际运行快照做最小同步**（列明同步清单、前后哈希/内容核对；不整目录覆盖；同步前 **pre-state 备份**：受影响文件清单+SHA-256+备份副本，落 `.local/evidence/p13-wx/visual-c-integration/` 或等价目录；写明确切**恢复方法**：从备份或基线 e9c7b748 对应文件恢复被同步文件、保留本地配置；运行后恢复默认状态/清理注入与 guard）；保留 AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、`project*.json`/`config.js`/`miniprogram_npm` 与本地配置（哈希前后对照）；**4336 保护**：health 200、PID/startTime 前后一致、不重启/不停服/不 reset/不清库/不写业务数据/不共享生产迁移；登录过期按既有开发兼容流程处理并透明记录；不退出/解绑；P13 主 worktree 既有 ` M apps/miniapp/project.config.json`（SHA `f4285f64…0ea35e`）不暂存/提交/还原。
- **独立功能验证/独立设计复验**：非实现者/非证据作者 verifier 独立验证源码/diff/范围、测试敏感性与变异、定向+全量 miniapp/preflight/build 原始数字、验收副本同步与配置/4336 保护、DevTools 证据审计、分组排序/两轴/other/摘要带/清除/R-02 披露 → PASS/needs_revision（或 FAIL）+ findings（must-fix 关闭；残余 low/info 记录），报告落 `.local/evidence/p13-wx/visual-c-verify*/`；非实现者/非实现及证据作者 designer 对照**用户七行混合表逐项**、研究交付与 design-lead 设计规格独立设计复验（可自跑 DevTools），**公共壳回归作为单独验收项**（原生 navigationBar 标题区、底部四 Tab 与 NAV-01 图标、中文标签/顺序/选中高亮、安全区、底部留白/末内容不被遮挡），评审车头/收货方/数量/两轴层级、密度、右对齐数字/描边/任务优先标识、320/390 压力、长文本、other 中性、条件带，并对 C 作为全小程序统一视觉方向的**样板潜力**给出评估（仅评估、不推广其他页面）；逐项 aligned/acceptable deviation/principle gap；结论 pass/needs_revision；实施者/证据作者不给自己签 PASS；独立通过 ≠ 用户采用为全小程序视觉样板 ≠ 整体视觉/正式上线。
- **关闭条件/证据指针**：本批由 OPEN→CLOSED（仅本批内部验证与设计复验范围，交外部复核/等待用户样板决定）仅当 WX21-A…F 全部满足：七行逐项实现与数据/分组/两轴/other/摘要带/清除语义正确、不丢单不重算；范围隔离与测试/基线 red→green/变异/preflight/build 通过；prototype 分支/worktree/验收副本 pre-state 备份/最小同步/恢复预案/配置与 4336 保护证据齐全；390×844/320×568 真实 DevTools 证据齐全（≥44 内部实际控件、无横溢/重叠/遮挡/丢单/错序）；独立 verifier 与独立 designer（七行逐项 + 公共壳单独验收项 + 样板潜力）通过、findings 关闭；关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-c-prototype.md` 落盘；六份正式 docs 回填（`P13_WX_SPEC` §18.7、`P13_WX_ACCEPTANCE` §23、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、本节）历史只增不改。证据根：`.local/evidence/p13-wx/visual-c-requirements/report.md`、`visual-c-*`（实现/集成/DevTools/验证/设计复验）、`closure-visual-c-prototype.md`、`visual-c-close/`。**不签正式上线/全小程序视觉验收/真实微信/真机/HTTPS/用户实际验收；R-02 仍 OPEN；不预先推广库存/单据/其他页面；收口后等待用户决定是否作为整个小程序视觉样板；不并入 P13 主分支、不合并/推送/发布。**

### 31.28 P13-WX C+A 发货页正式原型批关闭（2026-12-22，本批内部验证 + 设计复验通过，等待用户样板决定，待外部复核）

- **依据/结论**：用户 2026-12-21 选定 C 为主吸收 A 的七行混合方向并要求先做发货页正式原型、在 390×844/320×568 实际运行后再决定是否作为全小程序视觉样板；合同/设计规格见 `P13_WX_SPEC` §18（含 §18.7.1 收口）/ `P13_WX_ACCEPTANCE` §23 WX-21（含 §23.1 关闭）/ `DECISION_LOG` P13WX-38→39 / 本治理 §31.27→§31.28；设计规格 `HYBRID_C_A_SPEC.md` v1.0 + `HYBRID_DECISION_LOG.md`。**本批 C+A 发货页正式原型完成；WX21-A…F PASS/CLOSED（仅本批正式原型范围，等待用户样板决定，待外部复核）；t5 独立功能验证（verifier，非实现者/非证据作者）Verdict=PASS，must-fix 0（blocker/high/medium 0），残余 R-V01…R-V09 low/info；t6 独立设计复验（designer，非实现者/非 t4 证据作者）Verdict=pass，must-fix 0，principle gap 0，用户七行 aligned 7/7，acceptable deviations 4（AD-01…AD-04）、残余 low/info 8（R-01…R-08）。这是发货页正式原型的验证关闭，不等于用户已决定采用为全小程序视觉样板、不等于整体视觉验收/正式页面发布/全小程序上线；等待用户决定；不预先推广库存/单据/其他页面；旧 NAV-01/PA-01/PA-02/研究批结论按原范围保留；R-02 仍 OPEN。** 报告 `.local/evidence/p13-wx/visual-c-verify-report.md`、`.local/evidence/p13-wx/visual-c-design-review/review-report.md`；关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-c-prototype.md`；收口报告 `.local/evidence/p13-wx/visual-c-close/close-report.md`。
- **团队/档位**：本批团队 `p13-wx-visual-c`：`registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer` 均显式 `high`（不设 max、不继承）；DAG 合同登记 + 设计规格 → 实现 → 验收副本/DevTools 证据 → 独立 verification + 独立 design review（并行、均非实现者）→ 收口 docs/关闭证据；实际执行 t1 合同登记 → t2 设计规格（研究目录 HYBRID_C_A_SPEC/HYBRID_DECISION_LOG）→ t3 实现 → t4 集成/DevTools → t8 修复 320 空态 → t5 独立功能验证 PASS → t6 独立设计复验 pass → t7 收口；实施者/证据作者未给自己签 PASS。
- **提交链/代码 SHA/最终 HEAD**：prototype 分支 `codex/p13-wx-visual-c` / worktree `.local/p13-wx-visual-c-work`，基线 P13 `codex/P13-WX` HEAD `e9c7b748c08d01c01b9b4c4dd013241678051016`（代码 `5c1e966d`）。提交链：`e9c7b748 → acbd070d916f028a49aa921d014c633a0e59c8d8`（t1 合同 docs-only，6 文件 +187/-0，tree `ec3f4b64…`）`→ 14eb83c78343babbacf02d521d23b1d1ac6cf188`（t3 实现，5 文件 +3251/-255，tree `aa12002a…`，subject `feat(p13-wx): C+A hybrid outbound formal prototype`）`→ 52b40467daea2796601cfbf2750161d71ba74d93`（t8 修复，父 `14eb83c7`，tree `b0f0831ba8770c0a193a19662e655ab2be25c95c`，2 文件 +114/-1：index.wxss +32、测试 +82/-1/23→24，subject `fix(p13-wx): keep empty-state clear action above fold on 320`；**原型代码 SHA / 代码 HEAD**）`→ 收口 docs-only 提交`（父 `52b40467…`；**prototype 最终 HEAD**，完整 40 位见 close-report 与交付报告；仅六份 docs）。**未并入 P13 主分支 `codex/P13-WX`（仍 e9c7b748）或 master `35fb6f29dc13ecca113bab904b05b4d4a7a2b070`；未推送/合并/上传/发布/预览重建/共享生产迁移；无 upstream；`52b40467` 非 master/P13-WX 祖先（exit 1）。** 主 P13 worktree `.local/p13-wx-work` 仍 `e9c7b748…` + 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `F4285F64…EA35E` 未变、未暂存/提交/还原）；root `master@35fb6f29` clean；收口后 prototype clean。
- **范围/原型实现**：`git diff --name-status e9c7b748..52b40467` 仅 5 个 apps/miniapp 文件 + 6 docs：`pages/outbound/index.js` +39/-2、`index.wxml` +116/-70、`index.wxss` +500/-177（含 t8 唯一 `@media(max-width:340px)` 空态压缩 +32）、新增 `utils/outbound-hybrid.js` +218（纯只读投影 helper）、新增 `tests/outbound-hybrid.test.cjs` +2485（24 项）；既有 30 测试零修改（344/344）。无其他页面/共享 utils/`app.json`/`app.wxss`/`app.js`/`assets`/`config.js`/`project*.json`/`miniprogram_npm`/Vant/API/后端/契约/DB/迁移/依赖改动；无新 UI 库/字体/主题。仅前端对已加载 `cards` 做只读显示投影（不改 `buildQuery`/请求/防抖/gate/合并/展开保留/`openOrder`/counts/present/metrics）；真实 6 单 5 车组显示序 `浙B·61752(-03)→浙B·31268[同车2单](甲-01,乙-02)→浙C·BX1366(-04)→浙B·8T206(18-01)→浙B·9K215(19-01)`、扁平 `-03,-01,-02,-04,-06,-05`、0 丢 0 重；用户七行落地（顶部 C/车辆 C/收货方 C/任务优先级 A/密度 A/单号明细独立/整体层级 C token-only）：完整 `van-search` 54 不吸顶、阶段轨 48 sticky/四 Tab 47 高/计数在上标签在下、列表头 44+入口三态、仅 `filterCount>0` 的 44px 条件带/chips 28/44×44 清除；按 `vehicleNo`/`hasVehicleNo` 分组车头（无车号逐单独立不合并、多单浅钢蓝+同车 chip 22、共享行仅全同才上提、车头不可点）；车辆组内收货方子组（不同收货方/不同车不合并、每单独立不合计，真实无同车同收货方多单样本→H7/P4/FX-04 合成夹具+独立参考覆盖，R-V02 续行未显式 N 单 low 观察）；任务 rank working→pending→confirmed→other/未知/空 稳定排序，两轴并存不合并（业务胶囊原 tone + 任务标记记录中浅绿实心点/待开始空心环/已确认对勾/other 中性/空槽省略），四 Tab 真实点击 4/1/1/6 且 counts 恒服务端 6/4/1/1；订单体 115/车头 62/单车卡 179/多单卡 295/底行 49，右对齐双列 22/700 tabular 大数字+12 单位+竖线、原文保真 34/10.8800、5/1.6000、4/1.2800、22/7.0430、9/2.8800、5/1.6000；单号独立 12px 等宽完整、行数独立、`.order-more` 66×44 catchtap 真实展开仅 -03 不跳转/再点收起，四指标真实 DOM（计划量 34 包/10.8800 吨、已登记作业量 5 件/1.5600 吨、尚未确认量 待确认、动态 `{{item.metrics.actual.label}}`→`Web 确认实发` 值待确认、`估算数量：暂无可验证估算`）。
- **320 偏差/空态闭环**：**320 默认全部首屏按 t6 裁定如实记 AD-01/R-V01：1 整单（61752 整卡 146–325）+ 31268 车头完整（浅蓝车头/同车 2 单/共享行）+ 甲纺织厂身份行完整 + 其计划量行顶部约 14px 露头；与 SPEC §18.3 L921 字面「至少 2 张完整订单体 + 下一车头」偏差 1 整单；t6 裁定 acceptable deviation（非 must-fix）：320 内容视口 446/顶部 146、列表可用 300，A 优先级首位为唯一记录中单车 61752（179+10），2 整单约 440>300，在不牺牲 44px 触控/关键字号/A 优先级下结构性不可达；实际已超 HYBRID_C_A_SPEC §4.3/§5-D5 的 320 目标；320 待开始 Tab=31268 甲乙两整单完整（146–441≤446）；390 默认=2 完整车组/3 整单（61752、31268 甲/乙）+BX1366 车牌露头约 31px；不写成 2 整单通过、待用户知悉。** 另 AD-02 高度略超预算但落 110–125 区间（系统字体行盒，不压触控/字号）、AD-03 320 展开首格「吨」自然换行完整可读（首格 72.8，下滚 72px 全见）、AD-04 `.metric-label` 继承 `#697880` on `#eff2f4` 约 4.06:1（既有 app.wxss，非新增，留待全局 token 清理）。**320 空态修复闭环**：before `14eb83c7`（归档 `visual-c-devtools/archive/14eb83c7/`）`.empty-wrap` 146–480、`.empty-reset` 436–480（68×44）、scrollHeight 496>446 仅约 10px 可见需滚 50px；after `52b40467` `.empty-wrap` 146–263.59（高 117.59）、`.empty-reset` **219.59–263.59（68×44，computed 44px，文字「清除筛选」）**、bottomMargin 182.41、scrollHeight 446=windowHeight 无需滚动，真实 tap 恢复默认 6 单 5 车组 counts 6/4/1/1；390 不命中媒体查询保持 bottom 480≤671；带条件真实空态（龙山库+丙纺织厂 0 条）320 271.59–315.59（68×44）≤446、390 488–532≤671，真实 tap 清除恢复；窄屏块仅调间距/装饰插图（160→40），不改 WXML/JS/helper/Vant/文案/字号/触控/条件。
- **测试/预检/构建/变异原始数字**：新专项 **24/24**；miniapp 显式 31 文件 **368/368**（既有 30 文件 344/344 零修改）；9 文件定向 103/103（t5）；t3 `14eb83c7` 基线 e9c7b748 新专项 **0/23 red**、11 变异全拦、恢复 23/23，preflight exit0 52,232ms、build exit0 193,496ms；t8 `52b40467` 旧 WXSS 红 22 pass/2 fail（S2/S3）、preflight exit0 **97,378ms**、build exit0 **158,257ms**、diff-check exit0；**t5 独立复跑** 31 文件 368/368、9 文件 103/103、preflight exit0 **107,606ms**（copy 861/禁用词 0；tokens 900/新增 0；title 508/裸 title 0）、build exit0 **186,823ms**（Webpack Compiled successfully 1.20m）、diff-check exit0；**独立变异 19**：实现者测试拦 18/19，V-J2（applyFilters 自身不刷新条件带）被成功后 `applyOwnerOptions` 同源等价刷新掩蔽、交付代码两处刷新都在、无产品缺陷（测试隔离度 info R-V03），verifier 独立识别 19/19，恢复 24/24 green。测试变动仅新增 `outbound-hybrid.test.cjs`（23→24：S2 媒体查询断言同步+S3 新增窄屏空态静态回归，未削弱）；既有 30 文件零修改；无删断言/retries/fixme/固定 sleep/放宽阈值；**未跑**完整 `npm test`、完整/定向 E2E、最终 L3、API/Web/PDA 测试/构建，不写成通过。
- **实际 DevTools 证据/环境**：t4 integrator **624/624** 审计（390 320/320、320 304/304，0 失败；首轮归档 557 检查 552 通过=1 真实缺陷+4 取证缺口但最终轮补齐）、41 状态/63 PNG（41 simulator 原始+22 CUA 整窗 673×919）/32 真实 tap；t5 verifier 独立自采 42 状态/26 PNG/1380/1380 检查、32 次干净轮真实 tap 全 `navigated=false`、独立参考投影 28/28；t6 designer 自采 66 raw PNG（40 真实+24 INJ+2 恢复确认）/42 真实态/26 INJ/6 补充 rect、44 次清洁期真实 tap 全 ok、route 全程 `pages/outbound/index`。关键数字：390 window 390×671/scrollHeight 1293；320 window 320×446/scrollHeight 1259；默认 6 单 5 车组；四 Tab 真实点击待开始 4 单 3 车组、记录中 1/1、已确认 1/1、全部 6/5，counts 恒 6/4/1/1；数量明细真实 tap -03 展开/收起不跳详情；筛选弹层真实打开，仓库=龙山库→4 单 3 车组 counts 4/3/1/0、入口「龙山库」+点/下划线/徽标 1、chips `[仓库：龙山库]` 90×28、bar 390 362×44/320 292×44、清除 44×44；收货方=甲纺织厂（非仓库）→2 单 2 车组 counts 2/1/0/1、入口「筛选」+徽标、31268 无 chip（服务端=1）、chips `[收货方：甲纺织厂]` 114×28；清除恢复默认；搜索 31268→2 单 1 车组 counts 2/2/0/0、搜索词不入带，clearSearch 恢复；无匹配 ZZZNOMATCH-20261221→真实 0 条空态并真实 tap 清除恢复；带条件真实空态 0 条；底部列表尾「已显示全部 6 张」390 bottom 620.5（余 50.5px）、320 bottom 429.5（余 16.5px）≤windowHeight 不被底栏遮挡；sticky 轨 top0 h48；无横溢 `scrollWidth=windowWidth`（390/320 全真实态）、anomalies/overlaps=0；内部控件 ≥44（Tab 47 高、入口 62×44/79×44/66×44、清除 44×44、明细 66×44、空态清除 68×44、初始重试 144×44、弹层关闭 44×44、重置/应用 177×44 或 142×44）；继承 low 行内重试 36×44（宽<44，pre-state 原样式）；console error-like 0（仅框架 warn/info）；无编译错误；Vant 内部输入自动化限制→页面真实 handler+真实 tap（未直接 setData 伪造）；INJECTED 显式标注、不写库；t5/t6 首轮并发干扰整轮作废归档（t6 `archive-contaminated-1532Z/`），结论只用 15:45Z 后独占干净轮；t4/t5/t6 未进详情、未观察到「最近查看」本地记录变更。验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、base `http://127.0.0.1:4336/api/v1`、设备 `P13-WX 320x568`）仅最小同步运行时 4 文件：`pages/outbound/index.js 67DC2A4A…F06B6CA`（18,489B）、`index.wxml 65EE4C8E…2D496B`（12,010B）、`index.wxss 383C5D23…25B1789E0`（17,327B）、新增 `utils/outbound-hybrid.js 5F372E16…AE6EEEAA`（7,515B）；`index.json` 未同步保持 pre `A8AA924C…FEE522`；pre-state 快照 `.local/evidence/p13-wx/visual-c-integration/pre-state/` 4 文件 `76C9965C…AA12`/`A3F43FDE…D88845`/`0B31E5DA…6024CA`/`A8AA…FEE522` 与 e9c7b748 blob 一致；恢复生产版方法（pre-state 4 文件复制回 outbound+删除 helper+refresh，本轮未执行，保留新原型供查看）见 integration 报告 §4.2；配置三 SHA `project.config.json 2F3B5A4D…B32B65754`/`project.private.config.json 1827AFB4…09E2D51`/`config.js 1ED1F0B9…0E90DDE` 与 app.json/app.js/app.wxss/8 图标/`miniprogram_npm` 466 文件 aggregate `6a8de2d9…b10c547` 全程不变；4336 listener node PID 34328、启动 `2026-12-20T17:41:51.2303752+08:00`、health 200 全程（t4 开始/切换/结束、t5 前后、收口只读复核），未重启/停服/reset/清库/写业务/未动 MySQL；只读 guard t4/t5 各阶段 64+64 GET 200、`blockedWrites=0 nonGet=0 badStatus=0`、restored=true；登录 t4 进场过期经既有开发兼容真实 handler 用合成验收账号（凭据不落盘/不回显、日志脱敏），此后保持已登录未退出/解绑/改密；结束状态 **390×844 / iPhone 12/13 (Pro) / `pages/outbound/index` / 顶部 / 已登录 / 默认全部 6 单 5 车组 / counts 6/4/1/1 / 0 条件 / 0 展开 / 无 guard 残留**。
- **独立验证/设计复验结论**：t5 verifier **PASS，must-fix 0**，残余 R-V01…R-V09 low/info——R-V01（320 首屏密度口径→t6 AD-01）、R-V02（同车同收货方续行「同收货方」未显式 N 单）、R-V03（V-J2 等价刷新掩蔽，测试隔离度 info，无产品缺陷）、R-V04（输入工具限制）、R-V05（320 展开单位换行→AD-03）、R-V06（R-02 仍未实现/未验证）、R-V07（console 透明）、R-V08（首轮并发干扰作废/归档）、R-V09（报告 API 原序简称歧义，无产品/测试缺陷）；报告 `.local/evidence/p13-wx/visual-c-verify-report.md`、证据 `visual-c-verify/`。t6 designer **pass，must-fix 0，principle gap 0，七行 aligned 7/7**；AD-01…AD-04；R-01（R-02 已知限制）、R-02（继承 token 对比）、R-03（空态 CTA 左对齐 x14，继承）、R-04（行内重试 36×44 宽<44，继承）、R-05（style 探针仅部分）、R-06（hasMore 进度/加载更多/部分同车 chip/workListWarning/countsReady=false/无清除按钮空态未真实触发，单测覆盖，不声称实拍）、R-07（320 列表尾距底 16.5px 略紧但完整不遮挡）、R-08（边界/INJECTED）；报告 `visual-c-design-review/review-report.md`、证据 `visual-c-design-review/`。**样板潜力**：t6 认为足以作为「发货页视觉样板」候选（等待用户决定）；可迁移原则 P1–P7（先认业务容器再认单据/计数在上标签在下阶段轨/列表头+单一筛选入口+仅生效条件带/右对齐 tabular 大数字保真/业务状态+任务进度两轴多编码/单号行数明细独立/token-only 克制 C 语言）；仅车次元素不迁移（车头/同车 chip/收货方子组/按车次/作业状态/包吨双列）；**不建议直接推广库存/单据/我的**，其他页按自身业务关系另行设计、各自两视口真实运行与设计复验。
- **关闭条件/证据指针/边界**：本批由 OPEN→CLOSED（仅本批正式原型范围，等待用户样板决定，待外部复核）当且仅当 WX21-A…F 全部满足：七行逐项实现与数据/分组/两轴/other/摘要带/清除语义正确、不丢单不重算；范围隔离与测试/基线 red→green/变异/preflight/build 通过；prototype 分支/worktree/验收副本 pre-state 备份/最小同步/恢复预案/配置与 4336 保护证据齐全；390×844/320×568 真实 DevTools 证据齐全（≥44 内部实际控件、无横溢/重叠/遮挡/丢单/错序，320 空态修复闭环）；独立 verifier PASS + 独立 designer pass（七行逐项 + 公共壳 + 样板潜力）、findings 关闭/残余 low/info 记录；关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-c-prototype.md` 落盘；六份 docs 回填（`P13_WX_SPEC` §18.7.1、`P13_WX_ACCEPTANCE` §23/§23.1、`DECISION_LOG` P13WX-39、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、本节）历史只增不改（矩阵状态回填除外）；`s2-review/README.md` 最新状态已追加。证据根：`.local/evidence/p13-wx/visual-c-requirements/report.md`、`visual-c-impl/`、`visual-c-integration/`、`visual-c-devtools/index.md`、`visual-c-verify-report.md`+`visual-c-verify/`、`visual-c-design-review/review-report.md`+`visual-c-design-review/`、`visual-c-close/close-report.md`、`closure-visual-c-prototype.md`。**R-02 仍 OPEN（生产 `pageSize=10` 跨页只读排序/稳定归组/部分同车 chip/全量 facets 一致性未实现/未验证；真实 6 单 total=6 一页全量不代表 >10 条多页正确；无后端改动）；未真实触发/未实拍 hasMore 进度/加载更多/部分同车 chip 视觉、workListWarning/countsReady=false「—」、真实网络故障文案布局（INJECTED 仅视觉检查）、无清除按钮纯空态（未伪造）、真实键盘键入、openOrder 整卡跳转（t3/t5 覆盖）、真机/真实微信/HTTPS/合法域名/生产/最终 L3；均如实披露、不写成无残余。收口后等待用户决定是否作为整个小程序视觉样板；独立通过不等于采用为样板，不预先推广库存/单据/其他页面；不并入 P13 主分支（仍 e9c7b748）、不合并 master、不推送/发布/上传/预览重建/共享或生产迁移/完整 test/E2E/最终 L3；不代签整体视觉/正式上线/真实微信/真机/HTTPS/用户验收。**

### 31.29 P13-WX C+A 发货页视觉样板用户确认与并入 P13 功能分支（2026-12-22，仅发货页；非 master）

- **用户确认**：2026-12-22 通过选项确认：① 当前 C+A 发货页正式原型（代码 `52b40467daea2796601cfbf2750161d71ba74d93`，prototype HEAD `a2027391fc3ab93dc1aaed9827efad7a01567119`）作为**发货页视觉样板**；② 接受 **AD-01**（320 默认全部首屏 1 整单 61752 + 31268 车头完整/同车 2 单/共享行 + 甲纺织厂身份行完整 + 计划量行顶部约 14px 露头；320 待开始 Tab 31268 甲乙两整单；390 默认 2 完整车组/3 整单；不写成 2 整单通过）；③ 并入 P13 功能分支，其他模块分别出正式原型（不直接推广库存/单据/我的等）。
- **并入执行/结果**：`.local/p13-wx-work`（`codex/P13-WX`）`git merge --no-ff codex/p13-wx-visual-c` → merge commit `d0d1a501fd5d03c56690601fac24c7b839d3c0f6`（parents `e9c7b748…` + `a2027391…`；tree `17d655c5…` 与 prototype 最终 HEAD 相同）；原型代码仍 `52b40467…`；无新增/修改代码/测试；prototype 分支保持 `a2027391`、验收副本保留 `52b40467` 运行时四文件；`project.config.json` 用户本地修改保留未变（`f4285f64…0ea35e`）；主 P13 docs-only 采纳记录提交跟随 merge；**未合并 master（仍 `35fb6f29`）、未 push、未发布/上传/预览重建**。
- **验证沿用**：本批内部验证基于 `52b40467`/`a2027391`：t5 独立功能 **PASS**（must-fix 0；残余 low/info）；t6 独立设计 **pass**（must-fix 0/principle gap 0/七行 aligned 7/7；AD-01 裁定 acceptable deviation）；测试 miniapp 368/368、preflight/build exit0、DevTools 624/624；并入后同 tree 仅做轻量只读抽查（不重跑完整 L2/L3，不重复消耗测试预算；本批不跑完整 test/E2E/最终 L3）。
- **边界**：仅**发货页**视觉样板；不是全小程序视觉验收/整体视觉通过/长期样板自动推广；其他模块按各自业务关系另立合同、规格、原型、实跑与独立复验并另行确认；R-02（pageSize=10 跨页只读排序/稳定归组/facets 一致性）、真机/真实微信/HTTPS/D6、最终 L3 仍未完成；验收副本/恢复方法/证据指针见 `.local/evidence/p13-wx/visual-c-close/adoption-record.md` 与 `closure-visual-c-prototype.md`。

### 31.30 P13-WX 库存页独立正式原型批（2026-12-22，进行中/OPEN）

- **依据/结论**：用户 2026-12-22 在“下一步”选项中选择 **「先做库存页独立正式原型（推荐）」**：只读梳理库存页真实业务关系（货主/仓库/商品/批次等）→ 按自身关系出设计规格 → 真实 WXML/WXSS/JS 正式原型 → 390×844/320×568 真实 DevTools 实跑 → 独立功能验证/设计复验 → 关闭并等待用户采用决定。只读依据：上批采用记录 `.local/evidence/p13-wx/visual-c-close/adoption-record.md`（C+A 仅发货页视觉样板，已并入 `codex/P13-WX`：merge `d0d1a501`、代码 `52b40467`、P13 HEAD `c6088cc8`）；上批关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-c-prototype.md`；研究/上批交付 `.local/evidence/p13-wx/visual-design-research/`（README、HYBRID_C_A_SPEC、VISUAL_DIRECTION_PROPOSALS）。**库存按自身业务关系设计，不直接套用 C+A 车头/同车 chip/收货方子组/“按车次”/任务状态优先级/作业状态/包吨双列；可迁移原则 P1–P7 仅逐条评估适配（design-lead 研究后规格化，不预先固定答案，可为不适用项给出不采用理由）。** 基线：P13 `codex/P13-WX` HEAD **`c6088cc84db06f76ad2e9653a640f1569fd7ce72`**、master **`35fb6f29`**；**prototype 分支 `codex/p13-wx-visual-stock` / worktree `.local/p13-wx-visual-stock-work` 从 c6088cc8 新建、初始 clean**；P13 主 worktree `.local/p13-wx-work` 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f64…0ea35e`，绝不暂存/提交/还原）；验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`）保护。合同 `P13_WX_SPEC` §19 / `P13_WX_ACCEPTANCE` §24 WX-22 / `DECISION_LOG` P13WX-41；登记报告 `.local/evidence/p13-wx/stock-requirements/report.md`。**合同登记时全部 OPEN/进行中；仅 prototype 分支 docs-only；库存原型采用地位待用户决定。**
- **一队成员/档位与 DAG**：本批新团队 **`p13-wx-visual-stock`**；成员 `registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer`；**reasoning_effort 由 lead 逐员显式声明**：`registrar` **`high`**（以运行时支持为准）、`design-lead`/`implementer`/`integrator`/`verifier`/`designer` **`high`**；**不设 `max`、不继承队长档位**（发现继承/未声明/额度异常即停下报告）。任务 DAG：**合同登记 + 设计规格**（registrar t1 docs-only 六份 docs；design-lead 库存设计规格）→ **implementation**（prototype 分支仅 `pages/stock` 必要 WXML/WXSS/JS + 如需要的独立只读 helper/tests）→ **integration + DevTools evidence**（验收副本 pre-state 备份/最小同步/恢复预案 + 实际 DevTools 390×844/320×568 证据）→ 独立 **verification** 与独立 **design review**（并行，均非实现者/非证据作者）→ **docs closeout**（关闭证据 `closure-visual-stock-prototype.md` + 六份正式 docs 回填）；下游只在依赖完成解锁后由调度派发，不提前抢跑；不开始他人已分派任务；实施者/证据作者不给自己签 PASS。
- **范围/设计合同**：仅库存页「实际库存」默认列表主视图（`tab === 'inventory'`、`view === 'list'`、默认非 `labelActive`）：顶部实际库存/条码资料维度 tab、搜索行（PA-02 已应用/草稿分离与未应用提示）、货主/仓库筛选入口/弹出面板/已生效条件摘要与清除、服务端两层库存概览（按包/吨聚合层 vs 按件重实桶层分列、不相加）、结果头（`groupCountText` 商品卡数量/按标签找货入口保留）、商品库存卡（商品/规格、货主、仓库/范围、两层数值、明细入口）、加载/错误/空/快照不可用 `snapshotBlocked`/内联错误/已显示全部/只读说明/加载更多（如适用）等实际列表状态；允许仅 `apps/miniapp/pages/stock` 必要 WXML/WXSS/JS + 如需要的独立只读显示投影 helper `apps/miniapp/utils/stock-<suffix>.js` + 新/更新 tests；原生 WXML/WXSS/JS、仅 `@vant/weapp` 1.11.7、既有 `app.wxss` tokens/系统字体、原生 navigationBar/tabBar（NAV-01 图标与选中高亮不回归）；**不做视觉重做且不得回归**：`tab === 'catalog'` 条码资料整块、`view === 'detail'` 库存明细（查件重明细/账面核对/按包吨/按件重层级/批号等级件重展开）、按标签找货弹层/标签查找结果/账面核对/未知项结果（保留原结构/类/绑定/行为/文案/数据；新样式不得影响保留子视图，更强隔离须注明）；不改其他页面、`app.*`、outbound 已采用样板/代码、共享 utils（`stock-view.js`/`stock-snapshot.js` 等）、API/后端/契约/数据库/迁移/依赖/主题 tokens/Vant 源码/`miniprogram_npm`/用户配置；不引新 UI 库/字体/主题/新裸色值/重阴影/渐变。**不变量**：只读、无写操作、不在此调整（扣减以电脑端确认发货为准）；两层库存服务端分列、不相加、不重算、不伪造合计/数量、原文保真（不 Number/toFixed/四舍五入）、可拆/不可拆由 design-lead 规格明确且拆分只读；`snapshotReady`/`snapshotBlocked`/完整性/部分数据/资料不足不等于零等逻辑与文案口径不变；PA-02 草稿 `keyword`/已应用 `appliedKeyword`/`keywordDraftDirty`/`commitKeywordDraft`/`searchNow`/`applyFilters`/`clearSearch`/提示“关键词尚未应用，按搜索键查询”同源不回归；PA-01 `block`/`custom-style` 宽度不回归；NAV-01 不回归；全部现有 handlers/请求/API 参数/顺序/状态机/文案/空错恢复/只读说明保留；不改用户配置、不写业务库、不 reset/不清库/不停 4336。
- **测试/证据合同**：新只读 helper 纯函数测试（原文保真、两层分列不相加、不合计不重算、缺层/零值/未知/空数据、字符串拆分等价等，如适用）；结构/静态（关键绑定与类语义保留、`catalog`/`detail`/标签弹层/标签结果未被改、PA-02/PA-01/NAV-01、无新裸色/新库、新样式不泄漏到保留视图）；行为回归（`s2-stock`/`pa-fixes`/`structure`/`tabbar-icons` 等）；**针对本批新视觉/新投影的断言在基线 `c6088cc8` 必败（red，列失败断言/计数）→实现后通过（green）**；变异逐项被拦截（合并两层/加总或伪造合计/改精度单位/Number 化/重算数量/草稿当已应用/改筛选语义/丢明细入口/改请求参数或发写请求/改保留子视图/新裸色新库/样式泄漏等）；既有测试不删除/不放宽/不加 retries/fixme/固定 sleep/放宽阈值，测试改动同等评审/登记。运行 `apps/miniapp/tests` **显式文件清单的全量定向**（登记时基线 31 个 `.test.cjs`/368 项，见上批记录，仅作基线；**不是**仓库根 `npm test`）、定向 `structure.test.cjs`/`tabbar-icons.test.cjs`/`pa-fixes.test.cjs`/`s2-stock.test.cjs`、`npm run check:preflight`、`npm run build`、`git diff --check`；记录原始 pass/fail/skipped、exit、耗时、日志路径、SHA；**不跑完整 `npm test`、完整/定向 E2E、最终 L3**；不把未运行写成通过、不把 L2/原型验证当 L3/可合并。**真实 DevTools 两视口实际运行（非静态 HTML/Chromium 研究原型）**：实际验收副本 DevTools（验收副本+4336+AppID `wx539425b4fa0aacac`）390×844（iPhone 12/13 Pro，windowHeight 671）与自定义 `P13-WX 320x568`（windowHeight 446）:默认实际库存列表首屏/底部（维度 tab、搜索、筛选入口、两层概览、结果头/按标签找货、商品卡商品规格/货主/仓库范围/两层数值/明细入口、列表尾“已显示全部 N 项商品”或实际加载更多、只读说明、底部安全区/不遮挡/无横溢）；已应用搜索/草稿提示/清除（PA-02）；货主/仓库筛选面板/应用/条件摘要/清除（入口联动、同源、请求参数正确、筛后空结果仍有条件摘要与出口、chips 如适用 44px 清除）；两层概览/商品卡/两层数据保真/不合计（逐卡原文核对、无合计/重算/伪造数量、`snapshotReady=false` 不显示概览）；明细入口真实点击进入既有 `detail` 并返回（不改明细视觉）；保留 subviews 回归（条码资料 tab 切换并返回、按标签找货弹层打开/关闭、标签查找结果/账面核对/未知项可用真实或合成条件触发否则以测试覆盖并披露、查件重/账面核对/批号等级件重展开按现状）；空/加载/错误/快照不可用/内联错误/只读说明/列表尾/加载更多按实际 `hasMore`（受控注入标 `INJECTED`、不伪造多页、不声称真实故障）；截图/点击/状态/rect 量测，**内部实际可点控件 ≥44px**（Vant 以内部元素 rect，不以 host 外框代替——PA-01 教训）、无横溢/重叠/遮挡/console error-like/丢字段错值、只读 GET/无业务写入；证据只落 `.local/evidence/p13-wx/visual-stock-*`（不进 Git）并登记 `.local` 测试台账；合成/注入状态标 `INJECTED`/`SYNTHETIC`，不写业务库/reset/停服/重启 4336。
- **交付/环境/用户配置保护**：prototype 分支实现代码 SHA/最终 HEAD（仅允许文件，逐文件清单、父/tree、+/- 统计）；合同登记与收口 docs-only commit 均在 prototype 分支；**不并入 `codex/P13-WX`、不合并 master、不推送、不上传体验版、不发布、不重建预览、不共享或生产迁移**；不改 P13 主分支/主 worktree `.local/p13-wx-work`、不改已采用 outbound 文档/代码/运行时、不改其他 worktree/P13 源历史/用户配置；local-only prototype 不称最终合并候选。验收副本 `.local/p13-wx-acceptance/project` **仅为实际运行快照做最小同步**（仅 stock 运行时必要文件：`pages/stock/index.{js,wxml,wxss}` 按实际改动、新增 helper `utils/stock-<suffix>.js`；`index.json` 如无改动不同步；逐文件列明同步清单/前后哈希、不整目录覆盖、不动其他页面/已采用 outbound 运行时与配置）；同步前 **pre-state 备份**（受影响 stock 文件清单+SHA-256+备份副本，落 `.local/evidence/p13-wx/visual-stock-integration/` 或等价）并写明确切**恢复方法**（从备份或基线 `c6088cc8` 对应 stock 文件恢复、删除新增 helper、`simulator_refresh` 刷新并校验 SHA；保留本地配置；运行后恢复默认状态/清理注入与 guard；不 reset/不清库/不停服）；保留 AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、`project*.json`/`config.js`/`miniprogram_npm` 与本地配置（哈希前后对照）及已采用 outbound 运行时；**4336 保护**：health 200、PID/startTime 前后一致、不重启/不停服/不 reset/不清库/不写业务数据/不共享或生产迁移；登录过期按既有开发兼容流程处理并透明记录（凭据不落盘/不回显）；不退出/解绑；P13 主 worktree 既有 ` M apps/miniapp/project.config.json`（SHA `f4285f64…0ea35e`）不暂存/提交/还原。
- **独立功能验证/独立设计复验**：非实现者/非证据作者 verifier 独立验证源码/diff/范围（仅 stock 必要文件+新 helper/tests；保留子视图/其他页面/共享 utils/outbound/API/后端/契约/迁移/依赖/主题/Vant 零改动）、测试基线与变异敏感性（独立复跑/独立变异）、定向+miniapp 显式全量/preflight/build 原始数字、验收副本同步与配置/4336/outbound 保护、实际 DevTools 证据审计（390×844/320×568 状态/截图/内部 rect/命中）、两层库存分列不相加/原文保真/不重算/快照完整性、PA-02/PA-01/NAV-01、保留子视图回归、只读 GET/无业务写入 → **PASS/needs_revision**（或 FAIL）+ findings（must-fix 关闭；残余 low/info 记录），报告落 `.local/evidence/p13-wx/visual-stock-verify*/`；非实现者/非证据作者 designer 对照库存真实业务关系、design-lead 库存设计规格与 P1–P7 适配独立设计复验（可自跑 DevTools）：是否按库存自身关系设计（不照抄车头/同车 chip/收货方子组/按车次/任务优先级/作业状态/包吨双列）、信息层级与密度、390/320 可读性与首屏、两层库存可辨性与保真、状态与交互、触控/长文本/横溢/遮挡；**公共壳回归作为单独验收项**（原生 navigationBar 标题区、底部四主 Tab 与 NAV-01 图标、中文标签/顺序/选中高亮/安全区/末内容不被遮挡）；**明确列出哪些子视图未重做**（条码资料 `catalog`、库存明细 `detail` 含查件重/账面核对/批号等级件重展开、按标签找货弹层及其结果/账面核对/未知项）并确认未回归、视觉协调性（不协调记为已知边界/后续建议，不扩做）；对“库存页样板潜力/可迁移经验”给评估结论（仅评估、不推广其他页面）；逐项 aligned/acceptable deviation/principle gap；结论 **pass/needs_revision**；实施者/证据作者不给自己签 PASS；独立通过 ≠ 用户采用为库存页视觉样板 ≠ 整体视觉/正式上线。
- **关闭条件/证据指针**：本批由 OPEN→CLOSED（仅本批内部验证与设计复验范围，交外部复核/等待用户采用决定）仅当 WX22-A…F 全部满足：库存按自身业务关系设计、P1–P7 适配有据、不照搬车头结构；两层库存分列不相加/原文保真/不重算/不伪造合计且快照逻辑不变；只读无写操作；PA-02/PA-01/NAV-01/outbound 不回归；范围隔离与测试/基线 red→green/变异/preflight/build 通过；prototype 分支/worktree/验收副本 pre-state 备份/最小同步/恢复预案/配置与 4336/outbound 保护证据齐全；390×844/320×568 真实 DevTools 证据齐全（首屏/底部/搜索草稿提示/筛选/两层/空错加载/保留子视图回归/内部触控 ≥44/无横溢/无遮挡/无 console 错误/只读 GET/无业务写入）；独立 verifier 与独立 designer 通过、findings 关闭；关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-prototype.md` 落盘；六份正式 docs 回填（`P13_WX_SPEC` §19.7、`P13_WX_ACCEPTANCE` §24、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、本节 §31.30）历史只增不改。证据根：`.local/evidence/p13-wx/stock-requirements/report.md`、`visual-stock-*`（设计/实现/集成/DevTools/验证/设计复验）、`closure-visual-stock-prototype.md`、`visual-stock-close/`。**不签正式上线/全小程序视觉验收/真实微信/真机/HTTPS/用户实际验收；不预先推广或改动 outbound/其他页面；收口后等待用户决定是否采用本库存页正式原型（库存页视觉样板/是否并入 P13 功能分支）；不并入 P13 主分支、不合并 master/不推送/不发布/不预览重建。**

### 31.31 P13-WX 库存页独立正式原型批关闭（2026-12-22，本批内部验证 + 设计复验通过，等待用户采用决定，待外部复核）

- **依据/结论**：用户 2026-12-22 选择「先做库存页独立正式原型（推荐）」；C+A 仅发货页视觉样板（`52b40467`，merge `d0d1a501`，已并入 `codex/P13-WX` `c6088cc8`），不直接推广库存；本批库存按自身业务关系设计（方向「双层库存账 · 分列核对」），只迁移适用原则 P1–P7（P1 改造迁移、P2 不适用/不造计数轨、P3 改造迁移、P4 迁移并强化、P5 改造为两层多编码不合并、P6 改造迁移、P7 迁移），不套车头/同车 chip/收货方子组/按车次/任务优先级/作业状态/包吨双列。合同 `P13_WX_SPEC` §19（含 §19.7.1 收口）/ `P13_WX_ACCEPTANCE` §24 WX-22（含 §24.1 关闭）/ `DECISION_LOG` P13WX-41→42 / 本节 §31.30→§31.31；设计规格 `.local/evidence/p13-wx/visual-design-research/STOCK_VISUAL_{RELATIONSHIPS,SPEC,DECISIONS}.md`。**本批库存页「实际库存」默认列表主视图正式原型完成；WX22-A…F PASS/CLOSED（仅本批正式原型范围，等待用户采用决定，待外部复核）。这是库存页「实际库存」默认列表主视图（`tab==='inventory'`、`view==='list'`、非 `labelActive`）正式原型的验证关闭，不等于用户已决定采用为库存页/全小程序视觉样板，不等于全小程序整体视觉验收/正式页面发布/正式上线；条码资料 `catalog`、库存明细 `detail`（查件重明细/账面核对/按包吨/按件重层级/批号等级件重展开）、按标签找货弹层/标签查找结果/账面核对/未知项结果未重做视觉（旧 chrome、已回归未破坏），不写成已重做/已通过新设计验收；上批 R-02 等未关闭项保持原状态。** 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-prototype.md`；收口报告 `.local/evidence/p13-wx/stock-close/close-report.md`；登记报告 `.local/evidence/p13-wx/stock-requirements/report.md`；独立报告 `.local/evidence/p13-wx/stock-verify-report.md`（round 2 最终）与 `.local/evidence/p13-wx/stock-design-review/review-report.md`。
- **团队/档位**：本批新团队 `p13-wx-visual-stock`：`registrar`（`high`，以运行时支持为准）、`design-lead`、`implementer`、`integrator`、`verifier`、`designer` 均显式 `high`（不设 max、不继承；reasoning_effort 由 lead 逐员声明）；DAG：合同登记 + 设计规格（t1 docs `92ffc1eb` + t2 STOCK_VISUAL_*）→ 实现（t3 `3e2d204e`）→ 验收副本最小同步/真实 DevTools 取证（t4 `3e2d204e`，报告 `stock-integration/report.md`、索引 `stock-devtools/index.md`）→ 独立功能验证 round 1（t5 needs_revision：V-01 must-fix/V-02 low；round 1 报告存档 `stock-verify/round1-report.md`）+ 独立设计复验（t6 pass，对象 `3e2d204e`）→ 修复（t8 `e0a43aff`，仅 WXSS 2 处 token-only + 静态断言加强）+ 增量同步/复测（t10，仅 `pages/stock/index.wxss`，`stock-integration/r2-report.md`、索引 r2 章节）→ 独立验证 round 2（t9 PASS，对象 `e0a43aff`，`stock-verify-report.md`）→ 收口（t7 docs-only）。实施者/证据作者未给自己签 PASS。
- **提交链/代码 SHA/最终 HEAD**：prototype 分支 `codex/p13-wx-visual-stock` / worktree `.local/p13-wx-visual-stock-work`，基线 P13 `codex/P13-WX` HEAD `c6088cc84db06f76ad2e9653a640f1569fd7ce72`。提交链：`c6088cc8` → `92ffc1eb02225320db61314a942e9a420163eb1f`（t1 合同 docs-only，6 文件 +145/-0，tree `ccd0cad1b43fe02c4389fe4893a9ee3d3b7a023f`）→ `3e2d204edbdc04e9d2d86dfe449ee2434478a6de`（t3 实现，`feat(p13-wx): inventory visual formal prototype`，父 `92ffc1eb`，tree `27efef66b4bc15f004d82107f5c28c9fe3d92b5d`，7 文件 +2968/-30）→ **`e0a43aff468153872aadbef76997935dfc986190`**（t8 修复，`fix(p13-wx): recover inventory above-fold rhythm`，父 `3e2d204e`，tree `58edc45d2816cfed8d3e5a939088f6ba64a4d314`，2 文件 +12/-3：`apps/miniapp/pages/stock/index.wxss` +4/-1 + `apps/miniapp/tests/stock-visual.test.cjs` +11/-2；**最终原型代码 SHA / 代码 HEAD**）→ 收口 docs-only 提交（父 `e0a43aff…`；**prototype 最终 HEAD**，完整 40 位见 close-report 与 git rev-parse；仅六份 docs）。**未并入 P13 主分支（仍 `c6088cc8`）或 master（仍 `35fb6f29dc13ecca113bab904b05b4d4a7a2b070`）；未推送/合并/上传/发布/预览重建/共享或生产迁移；无 upstream；`e0a43aff` 非 P13/master 祖先（exit 1）。** 主 P13 worktree `.local/p13-wx-work` 仍 `c6088cc8…` + 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `F4285F64…EA35E` 未变、未暂存/提交/还原）；root `master@35fb6f29` clean；收口后 prototype clean。
- **范围/实现**：`git diff --name-status c6088cc8..e0a43aff` 仅 7 个 `apps/miniapp` 文件 + 6 份 t1 docs（13 文件 +3122/-30）：`pages/stock/index.js` +8/-1（仅只读投影接入 `overviewView`/`groups[].aggregateView/bucketsView`、`neutralListData` 清空、`this._groups` 保留原始组）、`index.wxml` +97/-29（根 `stock-list-v2` 仅默认列表 1 处；新两层概览 `wx:if="{{!labelActive}}"` + `wx:else` 旧分支逐字保留；新两层卡；其余子视图/状态块/只读说明保留）、`index.wxss` +490/-0（新样式全 `.stock-list-v2` 限定、既有 tokens、唯一 340 媒体块隐藏默认列表空态插图）、新增只读纯函数 `utils/stock-display.js` +118（`splitUnit`/`splitLayerText`/`buildOverviewView`/`buildListDisplay`，无 wx/网络/存储/数值转换，解析失败原文 fallback，不 mutate）、新增 `tests/stock-display.test.cjs` +343（9）、`tests/stock-visual.test.cjs` +1401（11；t8 +11/-2 加强）、`tests/fixtures/stock-visual-real-snapshot.json` +520；既有 31 测试零修改；outbound 五文件/其他页面/`app.*`/assets/config/`miniprogram_npm`/Vant/共享 utils/API/后端/契约/DB/迁移/依赖、`pages/stock/index.json` 零改动。**数据语义**：真实只读数据 9 组/2 仓库，概览按包/吨聚合层 `258 包 / 82.5600 吨 / 9 个商品` 与按件重实桶层 `71 件 / 23.0414 吨 / 2 个商品` 分列不相加；仅 #1（15 包·4.8000 吨 + 57 件·18.5118 吨）与 #5（68 包·21.7600 吨 + 14 件·4.5296 吨）双层，其余不补 0；无 329/105.6014/合计；纯字符串切片保尾零/4 位小数、不 Number/toFixed、解析失败原文 fallback；`snapshotReady`/`snapshotBlocked`/完整性/部分数据逻辑与文案口径不变；只读无写。**未重做且不回归**：`catalog` 条码资料、`detail` 库存明细、按标签找货弹层/标签查找结果/账面核对/未知项结果（旧结构/类/绑定/行为/文案/数据不变；`labelActive`/`detail`/`catalog` 根不带 `stock-list-v2`；旧命中卡/明细/条码真实回归通过；正确 320.0kg 旧命中卡两视口各 1 条关闭 OBS-04，t4/t10 3200.0kg 误换算 0 命中为取证历史）；采用后另立批次统一视觉。PA-02 草稿/已应用/提示（390 362×24、320 292×24、草稿 0 新请求）、筛选（owner 加成 8 组、warehouse 龙山库 9 组 1 仓、草稿边界仅 `?owner=OWN-JC`、`applyFilters` 2 组、清除恢复）、PA-01/NAV-01 与全部既有 handlers/请求/状态机/文案保留。
- **测试/预检/构建原始数字**：**最终代码 `e0a43aff`**——t9 独立复跑 miniapp 显式 **33 文件 388/388 pass**（0 fail/0 skipped，exit 0）、新专项 **9/9 + 11/11**、既有 stock/PA 相关 **94/94**、`check:preflight` exit 0 **54,529ms**、`build` exit 0 **90,543ms**（Webpack 约 39.7s）、`git diff --check` exit 0；独立变异 **22/22 被拦**（控制 90/90；含 M21/M22 新 CSS 回退；finalClean=true）；保护 **55/55**。t8 自检：新专项 20/20、定向 114/114、33 文件 388/388、preflight exit 0 51,913ms、build exit 0 101,764ms、diff-check 0。t3 `3e2d204e`：基线 `c6088cc8`+t1 新专项 **1 pass/19 fail（red）**、既有定向 94/94 → green 新专项 **20/20**、定向 **114/114**、33 文件 **388/388**、preflight exit 0 86,615ms、build exit 0 140,841ms、diff-check 0；变异 M1–M7 **7/7 被拦**并恢复 clean。既有 31 测试零修改、无删除/放宽/retries/fixme/固定 sleep；新增 2 测试 + 夹具，t8 仅加强 `stock-visual.test.cjs` 2 处断言。**未跑**完整 `npm test`、完整/定向 E2E、最终 L3、API/Web/PDA 测试/构建；不写成通过，不把 L2/原型验证当 L3/可合并。
- **真实 DevTools 两视口证据数字**：验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、base `http://127.0.0.1:4336/api/v1`、设备 `P13-WX 320x568`）真实 DevTools（SDK 3.18.2，非静态 HTML）390×844（windowHeight 671）/320×568（windowHeight 446）：t4（`3e2d204e`）审计 **954/954**、27 状态×2 + CUA 整窗 16×2、保护 29/29、guard 各阶段 41 次全 GET 200、console error 0；t10 r2（`e0a43aff`）审计 **578/578 PASS**、保护 **26/26**、54 r2 state/54 raw PNG + 16 CUA 整窗（673×919）、真实 tap 32+10 全 ok（navigated 0）、guard r2 390 18 + 320 28 + 390 replay 11 全 GET 200（仅 `stock/snapshot` 与 `catalog-owners`）、`blockedWrites=0 nonGet=0 badStatus=0`、console error 0；t9 round 2 独立干净轮 390/320 各 26 状态 = **52 PNG/52 state**、各 15 真实 tap 全 ok（15/15、navigated 0、pageId 不变）、guard 390 **15/15** + 320 **16/16** 全 GET 200、`analyze-all` **550 断言 550 pass/0 fail**、全状态 `scrollWidth==windowWidth`/0 越界/0 关键重叠、内部控件 ≥44；t6 designer 独立 52 截图/54 组 state/measure/27 真实 tap 全成功、无 INJECTED。**关键数字（r2 实测，t9 独立一致）**：390 tabs 0–45（181×44）、search-row 45–97（**52**）、overview **105–219（h114）**、list-head **225–269（44）**、label-trigger **91×44**、cards **269–383/391–531/539–653/661–775** → 前 3 整卡完整、**第 4 卡 top=661 露头 10px≥8**；默认滚到底 scrollTop 850=maxScroll（1521−671）、last card bottom 561、list-end 569–599「已显示全部 9 项商品」、readonly 599–621、底距 **50px**；320：card0 **269–383 完整**、card1 `.inv-name` **400–422 完整**、scrollTop 1059=maxScroll（1505−446）、底距 **16px**、`scrollWidth=320`；**空态（真实服务端零结果，非注入）**：390 无草稿 `.empty-reset` 144×44 y597–641（bottom 641、余 30）、草稿脏 y621–665（**bottom 665 ≤667 目标/≤671 硬上限、余 6，scrollTop 0、scrollH 715**）；320 无草稿 386.59（余 59.41）、草稿脏 410.59（余 35.41）、scrollH 446 无需滚动、插图隐藏；两视口真实 tap 清除恢复默认 9 组；触控：tabs 181/146×44、filter-trigger 44×44/49.63×44、生效带清除 46×44、empty-reset 144×44、detail-back 65.17×44、弹层 177×44/142×44、catalog-search 54×44、整卡命中 362/292×114/140。**保留子视图真实回归**：旧明细（腈纶短纤（半消光）ACR-H815D-22：15 包/4.8000 吨 + 57 件/18.5118 吨；查件重/核对账面/分仓卡保留、返回回 v2 9 组）、条码资料旧界面与返回、标签弹层开合/关闭、正确 320.0kg 查询两视口各 1 条旧命中卡（腈纶短纤（有光）· 二号库 5 件；匹配 5 件/1.6000 吨；不匹配 66 件/21.4414 吨；资料不足 258 包；核对账面 balanced）→ OBS-04 关闭；console error 0、无编译错误；无 INJECTED、真实 handler + 真实 tap；加载/错误/阻断/内联错误/无清除按钮空态仅运行态单测覆盖未实拍；仅模拟器非真机。**V-01/V-02 经 `e0a43aff` 关闭**（t9 独立确认）。
- **验收副本同步/恢复/保护/关闭条件**：验收副本仅最小同步 stock 运行时 4 文件（t4）+ t10 增量同步 `pages/stock/index.wxss`；当前 stock 运行时与 prototype `e0a43aff` **逐字节一致**：`index.js` 53790B `3C6B443EA76C37C8315413F9F2F55B8DC43CC311043F72F14C194AC5C7FC6C20`、`index.wxml` 30414B `0CD45F4DDCC996A338463DBDD3B5AA7BFF3159651161F3AECC9371001458E203`、`index.wxss` 34962B `E59E3B7005A13155628F56673E967C05C9C31BCD5E7F6F2DF808B279D2DAB9DD`、`utils/stock-display.js` 4797B `303BDC0596EAA1CDF9446C677FB23A6107D1AC83E234E8A026B52D9CDCA5776D`、`index.json` 未同步 106B `E1962371…DC60`；pre-state 快照 `.local/evidence/p13-wx/stock-integration/pre-state/`（原 js 53234B `3011C875…ABFC1A7`、wxml 26602B `303853A0…3E954`、wxss 21396B `3DA25388…AB337`；helper pre 不存在；含 `pre-state-r2/`）；恢复生产版方法=pre-state stock 三文件拷回 + 删除 `utils/stock-display.js` + `simulator_refresh`（`stock-integration/report.md` §5.2、`r2-report.md` §4；本轮未执行、保留新库存页供用户查看）。outbound 五文件（`index.js 67DC2A4A…F06B6CA` 18489B、`index.wxml 65EE4C8E…92D496B` 12010B、`index.wxss 383C5D23…25B1789E0` 17327B、`index.json A8AA924C…4FEE522` 106B、`utils/outbound-hybrid.js 5F372E16…55AE6EEEAA` 7515B）保持采用版未变；配置三 SHA `2F3B5A4D…B32B65754`/`1827AFB4…09E2D51`/`1ED1F0B9…0E90DDE`、`app.json`/`app.js`/`app.wxss`、8 图标、`miniprogram_npm` 466 文件 aggregate `6a8de2d9…10c547` 未变；4336 listener node **PID 34328**、启动 `2026-12-20T17:41:51.2303752+08:00`、health 200 `{status:"ok",mode:"local-development",database:"mysql8"}` 全程未变（收口 t7 只读复核同），未重启/停服/reset/清库/写业务/未动 MySQL/不共享或生产迁移；登录经既有开发兼容真实 handler（合成验收账号、凭据不落盘/不回显/日志脱敏），未退出/解绑/改密；未观察「最近查看」变更；无 guard/注入残留。结束态 **390×844 / iPhone 12/13 (Pro) / `pages/stock/index` / 顶部 / 已登录 / 默认「实际库存」9 组·2 仓库 / 0 条件 / 无搜索草稿弹层详情 / scrollTop 0 / guardInstalled=false**。**关闭条件 WX22-A…F 全部满足**（详见 `P13_WX_ACCEPTANCE` §24/§24.1 与关闭证据）：按库存自身关系设计、P1–P7 适配有据、不照搬车头结构；两层分列/原文保真/不重算/不伪造合计且快照逻辑不变；只读无写；PA-02/PA-01/NAV-01/outbound 不回归；范围隔离与测试/基线 red→green/变异/preflight/build 通过；验收副本 pre-state/最小同步/恢复预案/配置与 4336/outbound 保护齐全；390/320 真实 DevTools 证据齐全；独立 verifier PASS + designer pass、findings 关闭（无 must-fix；残余 low/info 记录）；关闭证据落盘；六份 docs 回填（历史只增不改，矩阵状态回填除外）。
- **独立结论/残余/未重做子视图/边界**：t9 PASS 无 must-fix，残余仅 low/info（320 搜索占位既有截断；`.ov-asof` 11px 规格例外；默认列表与 `labelActive`/明细/条码外观不一致为有意边界；Vant 搜索输入约 40px 既有；`.inv-more` 33×18 为整卡命中提示；加载/错误/500/重试/阻断/内联错误/无清除按钮空态仅单测覆盖未实拍；仅模拟器非真机；OBS-04 已关闭）。t6 pass：must-fix 0 / principle gap 0 / P1–P7 逐条符合；足以作为「库存页 · 实际库存默认列表主视图」视觉样板**候选**（等待用户决定，非采用）；**t6 pass 基于 `3e2d204e`；`e0a43aff` 仅 CSS 两处间距/盒模型微调（不改 JS/helper/数据/字号/触控），使原 AD-01/AD-02 几何偏差关闭（390 第 4 卡露头 10px；390 草稿脏空态 bottom 665 余 6px；320 余 59.41/35.41）；t6 报告未重发、视觉设计结论沿用 t6，几何/功能以 t9 round 2 实测为准**；保留 AD-03 更新时间 11px、AD-04「明细 ›」非独立命中盒（整卡 362/292×114/140 唯一命中盒）、AD-05 Vant 输入 40px 既有；残余 R-01…R-08 low/info。未重做子视图：库存明细、条码资料、按标签找货弹层/结果/账面核对/未知项、回退/错误/阻断/加载态仍为旧视觉；采用后另立批次统一；不直接推广单据/我的/outbound。**等待用户决定是否采用本库存页「实际库存」默认列表主视图正式原型为库存页视觉样板（不是自动生效）；是否/何时把未重做的条码资料/明细/按标签找货弹层/结果/账面核对等纳入后续批次；是否/怎样推广到单据/我的；是否接受保留的 AD-03/AD-04/AD-05 与残余 low/info。不并入 P13 主分支、不合并 master、不推送/上传/发布/预览重建/共享或生产迁移/完整 test/E2E/最终 L3；不代签整体视觉/正式上线/真实微信/真机/HTTPS/用户实际验收；上批 R-02 等未关闭项保持原状态。** 证据根：`.local/evidence/p13-wx/stock-requirements/report.md`、`stock-impl/report.md`（含 §8 t8）、`stock-integration/{report.md,r2-report.md}`、`stock-devtools/index.md`（含 r2 章节/audit/r2-audit-summary.json/r2-final-facts.json）、`stock-verify-report.md`（round 2；round 1 存档 `stock-verify/round1-report.md`）+ `stock-verify/r2/`、`stock-design-review/review-report.md` + 该目录证据、`stock-close/close-report.md`、`closure-visual-stock-prototype.md`。

### 31.32 库存页「实际库存」主视图视觉样板用户确认与并入 P13 功能分支（2026-12-22，仅该主视图；非 master）

- **用户确认（2026-12-22，选项）**：① 库存页「实际库存」默认列表主视图正式原型（代码 e0a43aff…，prototype 最终 HEAD dd55e899…）作为**「实际库存」主视图视觉样板**；② **接受全部保留项**（AD-03 更新时间 11px、AD-04「明细›」33×18 仅整卡命中提示、AD-05 Vant 搜索输入约 40px 既有；320 搜索占位既有截断；旧 label/detail/catalog chrome 不一致范围外后续统一；加载/错/阻断等仅单测覆盖；仅模拟器非真机）；③ 下一步优先**先把库存页其余子视图统一**（条码资料 tab、库存明细、按标签找货弹层/结果/账面核对等）按同一库存视觉语言另立后续批次；其他模块不直接推广。
- **并入执行/结果**：`.local/p13-wx-work`（codex/P13-WX）`git merge --no-ff codex/p13-wx-visual-stock` → merge commit `d2aea2ff52a8f5a9940d73bf865eb6002c2a4cda`（parents c6088cc8… + dd55e899…；tree 263c0629… 同 prototype 最终 HEAD）；代码仍 e0a43aff…；无新代码/测试改动；prototype 分支保持 dd55e899、验收副本保留 e0a43aff stock 运行时四文件；用户本地 project.config.json 未动（f4285f64…0ea35e）；主 P13 docs-only 采纳记录提交跟随 merge；**未合并 master（仍 35fb6f29）、未 push、未发布/上传/预览重建**。
- **验证沿用**：verifier t9 round2 PASS（e0a43aff；V-01/V-02 经 t8/t10/t9 关闭；无 must-fix；388/388、22/22变异、r2 550/550、保护55/55）；designer t6 pass（3e2d204e；e0a43aff 为 CSS 间距/盒模型微调，沿用视觉结论）；integrator r2 审计578/578、保护26/26；t5 round1 报告存档。并入后同 tree 仅轻量只读抽查（不重跑完整 L2/L3，不重复消耗测试预算）。
- **边界**：仅库存页「实际库存」默认列表主视图视觉样板；不是整个库存页/全小程序视觉验收/长期样板自动推广；条码资料/明细（含查件重/账面核对/按包吨/按件重/批号等级件重展开）/按标签找货弹层/结果/账面核对未重做、保持旧 chrome；后续先统一其余子视图（另立合同/团队/实跑/独立复验）；单据/我的不直接套用；R-02 等未关闭项保持；真机/真实微信/HTTPS/D6、完整 E2E、最终 L3 未做。证据 `.local/evidence/p13-wx/stock-close/adoption-record.md`、`s2-review/closure-visual-stock-prototype.md` §11。

### 31.33 P13-WX 库存页其余子视图统一正式原型批（2026-12-22，OPEN）

- **依据/结论**：用户 2026-12-22 在库存原型采用确认中选择 **「先把库存页其余子视图统一（推荐）」**——将条码资料 tab、库存明细（查件重明细/账面核对/按包吨/按件重/批号等级件重展开）、按标签找货弹层/标签结果/账面核对/未知项，按已采用的库存视觉语言「双层库存账 · 分列核对」另立后续正式原型，让整个库存页风格一致，再扩其他模块。只读依据：采用/选择记录 `.local/evidence/p13-wx/stock-close/adoption-record.md`；上批关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-prototype.md`；上批设计依据 `.local/evidence/p13-wx/visual-design-research/STOCK_VISUAL_{RELATIONSHIPS,SPEC,DECISIONS}.md`；上批合同 `P13_WX_SPEC` §19、`P13_WX_ACCEPTANCE` §24 WX-22、`DECISION_LOG` P13WX-41→43、本节 §31.30→§31.32。**C+A 仅发货页样板**（`52b40467`、merge `d0d1a501`）；**库存主视图已采用**（实际库存默认列表主视图代码 `e0a43aff468153872aadbef76997935dfc986190`、merge `d2aea2ff52a8f5a9940d73bf865eb6002c2a4cda`，已并入 `codex/P13-WX` HEAD `e22636c693fceb2f0dca254bfbe54231bec70405`）；库存不照搬 C+A 车头/同车 chip/收货方子组/“按车次”/任务状态优先级/作业状态/计划量包吨双列，不硬造阶段轨/任务计数/单号/行数/合计/换算。基线：P13 `codex/P13-WX` HEAD **`e22636c6`**、master **`35fb6f29`**；**prototype 分支 `codex/p13-wx-stock-subviews` / worktree `.local/p13-wx-stock-subviews-work` 从 `e22636c6` 新建、初始 clean、无 upstream**；P13 主 worktree `.local/p13-wx-work` 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f64…0ea35e`，绝不暂存/提交/还原）；验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`）保护。合同 `P13_WX_SPEC` §20 / `P13_WX_ACCEPTANCE` §25 WX-23 / `DECISION_LOG` P13WX-44；登记报告 `.local/evidence/p13-wx/stock-subviews-requirements/report.md`。**合同登记时全部 OPEN/进行中；仅 prototype 分支 docs-only；本批独立于已采用的实际库存主视图采用结论，不自动推广其他模块；库存子视图原型采用地位待用户决定。**
- **一队成员/档位与 DAG**：本批新团队 **`p13-wx-stock-subviews`**；成员 `registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer`；**reasoning_effort 由 lead 逐员显式声明**：`registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer` 均 **`high`**（以运行时支持为准）；**不设 `max`、不继承队长档位**（发现继承/未声明/额度异常即停下报告）。任务 DAG：**合同登记 + 子视图统一设计规格**（registrar t1 docs-only 六份 docs；design-lead 只读调研并交付本批设计规格）→ **implementation**（prototype 分支仅 `pages/stock` 必要 WXML/WXSS/JS + 新/扩展只读 helper/tests）→ **integration + DevTools evidence**（验收副本 pre-state 备份/最小同步/恢复预案 + 实际 DevTools 390×844/320×568 证据）→ 独立 **verification** 与独立 **design review**（并行，均非实现者/非证据作者）→ **docs closeout**（关闭证据 `closure-visual-stock-subviews-prototype.md` + 收口报告 + 六份正式 docs 回填）；下游只在依赖完成解锁后由调度派发，不提前抢跑；不开始他人已分派任务；实施者/证据作者不给自己签 PASS。
- **范围/设计合同**：库存页其余子视图视觉统一正式原型（真实 WXML/WXSS/JS，非静态 HTML）：① `view === 'detail'` 库存明细（商品/规格/范围、按包/吨聚合层、按件重实桶层、查件重明细：批号或等级 + 件重（kg）即时筛选/清除、账面核对 `toggleDetailCheck` 展开/收起、按包/吨按仓拆分、按件重按仓 → 批号/等级 → 单包件重展开 `toggleBatch`/`weights`、已登记/未知/其他/资料不足口径、只读说明、返回 `closeDetail`、空/错/加载/重试/无效值）；② 按标签找货弹层（`openLabelDialog`/`closeLabelDialog`/`labelDraftBatchChanged`/`labelDraftKgChanged`/`submitLabelFind`/输入/查询/清除/校验/loading/disabled）与标签查找结果 `labelActive`（汇总 `label-summary`、命中卡 `hits`、资料不足/未知项 `label-unknown`/`toggleLabelUnknown`、其他项、账面核对 `toggleLabelCheck` 展开/收起、`clearLabelFilter` 清除条件、`retryLabelSearch`、`labelInvalid`/`labelInvalidText`/`labelError`/`labelLoading`/`labelResult`、空/错/加载/无效）；③ 条码资料 tab `catalog`（旧 D5 单码只读查询语义、已发布货主候选 `catOwnerKeyword`/`catOwnerChange`/`catOwnerKeywordChanged`/`catResetOwnerSearch`/加载更多/计数、完整条码输入/查询/loading/disabled、结果卡 `catResult` 实际字段、未映射/未命中、只读说明、空/错/加载）；④ 库存页内跨子视图一致的必要外壳/返回/说明/空错加载/重试呈现。允许仅 `apps/miniapp/pages/stock/index.{wxml,wxss,js}` 必要改动 + 新/扩展只读显示投影 helper `apps/miniapp/utils/stock-<suffix>.js` + `apps/miniapp/tests/` 新/更新测试。原生 WXML/WXSS/JS、仅 `@vant/weapp` 1.11.7、既有 `app.wxss` tokens/系统字体、原生 navigationBar/tabBar（NAV-01 不回归）。**已采用且不在视觉重做范围但必须不回归**：`tab === 'inventory'` 默认「实际库存」主视图 v2（`stock-list-v2` 根 class、`overviewView`/`groups[].aggregateView/bucketsView` 两层读数、`e0a43aff` 样式/行为/结构；共享样式微调仅限统一性且不改变已采用视觉/几何/数据并须 designer 独立复核）。**不做/不得回归**：其他页面（outbound 已采用样板、单据、我的、登录等）、全局 `app.*`、`assets`、`config.js`、`project*.json`、`miniprogram_npm`/Vant、共享 utils（`stock-view.js`/`stock-snapshot.js`/`stock-display.js`/`catalog-panel.js` 等，若确需先消息 lead）；不改已采用 outbound/实际库存主视图 docs 原文；不引新 UI 库/字体/主题/新裸色值/重阴影/渐变。**不变量**：只读、无写操作/写按钮/写请求/写链/新自动查询/业务写入；按包/吨聚合层 vs 按件重实桶层服务端分列、不相加、不合并、不折算、不重算、不四舍五入、不编造合计/计数、原文保真（不 Number/toFixed）、缺失层不补 0、资料不足不等于零；查件重过滤（批号或等级 + 件重 kg 换算）不改；账面核对/未知项/其他/资料不足口径不改；`labelInvalid`/`labelError`/`labelLoading`/`labelResult`/`labelActive` 状态机与弹层/关闭/查询/清除/重试语义不改；条码资料旧逻辑/D5 单码只读查询语义/已发布货主候选/请求参数/计数/结果口径不改、无生产写入；全部现有 handlers/请求/API 参数/顺序/只读说明/文案语义/空错加载重试/返回保留；PA-02 草稿 `keyword`/已应用 `appliedKeyword`/`keywordDraftDirty`/“关键词尚未应用，按搜索键查询”提示、PA-01 `block`/`custom-style` 宽度、NAV-01 四主 Tab 图标不回归；design-lead 先只读调研各子视图真实信息结构与业务关系，库存视觉语言按子视图业务关系迁移、不机械套壳，设计规格先于实现交付并作为唯一设计依据（覆盖层级/密度/两层保真/查件重/账面核对/未知项/条码结果/空错加载无效/390×844 与 320×568/触控 ≥44/长文本/验收 checklist，逐条给出 P1–P7/AD 适配或不采用理由）。
- **测试/证据合同**：新/扩展只读 helper 纯函数测试（原文保真、两层分列不相加、不合计不重算、缺层/零值/未知/资料不足/空数据、字符串拆分等价等，如适用）；结构/静态（明细/标签弹层/标签结果/条码资料关键绑定与类语义、实际库存 v2 不回归、PA-02/PA-01/NAV-01、outbound 已采用文件未改、无新裸色/新库、无新写入口/写请求）；行为回归（`s2-stock`/`pa-fixes`/`structure`/`tabbar-icons`/`stock-display`/`stock-visual` 等）；**针对本批新视觉/新投影的断言在基线 `e22636c6` 必败（red，列失败断言/计数）→实现后通过（green）**；变异逐项被拦截（合并两层/加总或伪造合计/改精度单位/Number 化/重算数量/改查件重过滤或换算/改 label 状态机或退出语义/改 catalog 请求参数或结果口径/去掉只读说明/改已采用主视图/新裸色新库/改其他页面等）；既有测试不删除/不放宽/不加 retries/fixme/固定 sleep/放宽阈值，测试改动同等评审/登记。运行 `apps/miniapp/tests` **显式文件清单的全量定向**（登记时基线 33 个 `.test.cjs`/388 项，见上批记录，仅作基线；**不是**仓库根 `npm test`）、定向 `structure.test.cjs`/`tabbar-icons.test.cjs`/`pa-fixes.test.cjs`/`s2-stock.test.cjs`/`stock-display.test.cjs`/`stock-visual.test.cjs`、`npm run check:preflight`、`npm run build`、`git diff --check`；记录原始 pass/fail/skipped、exit、耗时、日志路径、SHA；**不跑完整 `npm test`、完整/定向 E2E、最终 L3**；不把未运行写成通过、不把 L2/原型验证当 L3/可合并。**真实 DevTools 两视口实际运行（非静态 HTML/Chromium 研究原型）**：实际验收副本 DevTools（验收副本+4336+AppID `wx539425b4fa0aacac`）390×844（iPhone 12/13 Pro，windowHeight 671）与自定义 `P13-WX 320x568`（windowHeight 446）：明细（两层分列/层标签/原文保真/按包吨按仓/按件重仓→批号等级→单包件重展开/查件重批号或等级+件重 kg 即时筛选与清除/无效值/账面核对展开收起/已登记未知其他资料不足/只读说明/返回/空错加载重试）；标签弹层与结果（真实打开/输入/查询/关闭/校验/清除；有效查询 `labelActive` 汇总/命中卡/资料不足未知项展开/其他/账面核对展开收起/清除条件/重试/空错加载无效；旧命中/未知项/账面核对/清除真实运行）；条码资料（真实切 tab、货主候选搜索/选择/计数/加载更多、完整条码查询 loading/结果卡字段与状态 chip/备注/只读说明、空/未映射/未命中/无效/错误）；实际库存主视图 v2 回归（默认列表 e0a43aff 视觉/几何/两层读数、商品卡两层、搜索草稿/筛选/摘要/空错加载既有行为与关键几何、PA-02/PA-01/NAV-01 不回归、outbound 已采用零改动）；状态按实际安全触发，合成/注入标 `INJECTED`/`SYNTHETIC`；截图/点击/状态 JSON/rect 量测，**内部实际可点控件 ≥44px**（Vant 以内部元素 rect，不以 host 外框代替——PA-01 教训）、相邻不重叠/视口内/文字完整、无横溢（scrollWidth ≤ clientWidth/视口）、无遮挡/丢字段错值、底部留白实测、console error-like 0、无编译错误、只读 GET/无 POST·PUT·PATCH·DELETE/无业务写入/无新增自动查询、无 guard/注入残留；证据只落 `.local/evidence/p13-wx/stock-subviews-*`（不进 Git）并登记 `.local` 测试台账；不写业务库/reset/清库/停服/重启 4336。
- **交付/环境/用户配置保护**：prototype 分支实现代码 SHA/最终 HEAD（仅允许文件，逐文件清单、父/tree、+/- 统计）；合同登记与收口 docs-only commit 均在 prototype 分支；**不并入 `codex/P13-WX`、不合并 master、不推送、不上传体验版、不发布、不预览重建、不共享或生产迁移**；不改 P13 主分支/主 worktree `.local/p13-wx-work`、不改已采用 outbound/实际库存主视图代码/文档/运行时、不改其他 worktree/P13 源历史/用户配置；local-only prototype 不称最终合并候选。验收副本 `.local/p13-wx-acceptance/project` **仅为实际运行快照做最小同步**（仅本批 stock 运行时必要文件：`pages/stock/index.{js,wxml,wxss}` 按实际改动、新增/扩展 helper `utils/stock-<suffix>.js`；`index.json` 如无改动不同步；逐文件列明同步清单/前后哈希、不整目录覆盖、不动其他页面/已采用 outbound 运行时/配置）；同步前 **pre-state 备份**（受影响 stock 文件清单+SHA-256+备份副本，落 `.local/evidence/p13-wx/stock-subviews-integration/` 或等价）并写明确切**恢复方法**（从备份或基线 `e22636c6` 对应 stock 文件恢复、删除新增 helper、`simulator_refresh` 刷新并校验 SHA；保留本地配置；运行后恢复默认状态/清理注入与 guard；不 reset/不清库/不停服）；保留 AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、`project*.json`/`config.js`/`miniprogram_npm` 与本地配置（哈希前后对照）及已采用 outbound 运行时/已采用实际库存主视图运行时；**4336 保护**：health 200、PID/startTime 前后一致、不重启/不停服/不 reset/不清库/不写业务数据/不共享或生产迁移；登录过期按既有开发兼容流程处理并透明记录（凭据不落盘/不回显）；不退出/解绑/改密；P13 主 worktree 既有 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f64…0ea35e`）不暂存/提交/还原。
- **独立功能验证/独立设计复验**：非实现者/非证据作者 verifier 独立验证源码/diff/范围（仅 stock 必要文件+新/扩展只读 helper/tests；其他页面/共享 utils/outbound/已采用主视图/API/后端/契约/迁移/依赖/主题/Vant 零改动）、测试基线与变异敏感性（独立复跑/独立变异）、定向+miniapp 显式全量/preflight/build 原始数字、验收副本同步与配置/4336/outbound/已采用主视图保护、实际 DevTools 证据审计（390×844/320×568 状态/截图/内部 rect/命中）、两层库存分列不相加/原文保真/不重算、查件重过滤/账面核对/未知项/其他/资料不足口径、label 状态机、D5 单码只读查询语义与计数/结果口径、PA-02/PA-01/NAV-01/outbound 回归、实际库存 v2 不回归、只读 GET/无业务写入 → **PASS/needs_revision**（或 FAIL）+ findings（must-fix 关闭；残余 low/info 记录），报告落 `.local/evidence/p13-wx/stock-subviews-verify*/`；非实现者/非证据作者 designer 对照库存真实业务关系、design-lead 本批设计规格与已采用「双层库存账 · 分列核对」视觉语言独立设计复验（可自跑 DevTools）：明细/标签弹层/标签结果/条码资料是否真正统一到库存自身视觉语言、是否按各自业务关系组织、未照搬车头/同车 chip/收货方子组/按车次/任务优先级/作业状态/包吨双列；信息层级与密度、390/320 可读性与首屏/底部留白、两层库存可辨性与数据保真（不合并/不合计/不补 0）、查件重/账面核对/未知项/条码结果层级与主次、状态与交互、触控/长文本/横溢/遮挡；**公共壳回归作为单独验收项**（原生 navigationBar 标题区、底部四主 Tab 与 NAV-01 图标、中文标签/顺序/选中高亮/安全区/末内容不被遮挡）；确认已采用实际库存主视图 v2 未被视觉改动/回归（共享样式微调须单独复核）；明确列出未做与边界（其他模块/整体视觉/真机/正式上线）；对统一后库存语言一致性与“库存页样板潜力/可迁移经验”给评估结论（仅评估、不推广其他页面）；逐项 aligned/acceptable deviation/principle gap；结论 **pass/needs_revision**；实施者/证据作者不给自己签 PASS；独立通过 ≠ 用户采用 ≠ 整体视觉/正式上线。
- **关闭条件/证据指针**：本批由 OPEN→CLOSED（仅本批内部验证与设计复验范围，交外部复核/等待用户采用决定）仅当 WX23-A…F 全部满足：各子视图按自身业务关系统一到库存视觉语言（双层库存账 · 分列核对）、不照搬车头结构；两层库存分列不相加/原文保真/不重算/不伪造合计且未知/资料不足口径不变；查件重过滤/账面核对/label 状态机/D5 单码只读查询语义与计数结果口径保持；只读无写操作/写请求/业务写入；PA-02/PA-01/NAV-01/outbound/实际库存主视图 v2 不回归；范围隔离与测试/基线 red→green/变异/preflight/build 通过；prototype 分支/worktree/验收副本 pre-state 备份/最小同步/恢复预案/配置与 4336/outbound/已采用主视图保护证据齐全；390×844/320×568 真实 DevTools 证据齐全（明细/标签弹层/标签结果/条码资料/实际库存 v2 回归/内部触控 ≥44/无横溢/无遮挡/底部留白/无 console 错误/只读 GET/无业务写入）；独立 verifier 与独立 designer 通过、findings 关闭；关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-subviews-prototype.md` 落盘；六份正式 docs 回填（`P13_WX_SPEC` §20.7、`P13_WX_ACCEPTANCE` §25、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、本节 §31.33）历史只增不改。证据根：`.local/evidence/p13-wx/stock-subviews-requirements/report.md`、`stock-subviews-*`（设计/实现/集成/DevTools/验证/设计复验）、`closure-visual-stock-subviews-prototype.md`、`stock-subviews-close/`。**不签正式上线/整体视觉验收/真实微信/真机/HTTPS/用户实际验收；不预先推广或改动 outbound/其他页面/其他模块；收口后等待用户决定是否采用本批库存子视图正式原型（是否纳入库存页视觉样板/是否并入 P13 功能分支/是否推广其他模块）；不并入 P13 主分支、不合并 master/不推送/不发布/不预览重建。**

### 31.34 P13-WX 库存页其余子视图统一正式原型批关闭（2026-12-22，本批内部验证 + 设计复验通过，等待用户采用决定，待外部复核）

- **依据/结论**：用户 2026-12-22 选择「先把库存页其余子视图统一（推荐）」；本批在已采用库存视觉语言「双层库存账 · 分列核对」（实际库存主视图代码 `e0a43aff468153872aadbef76997935dfc986190`，已并入 P13 `codex/P13-WX` HEAD `e22636c6`）基础上，将库存明细 `view==='detail'`、按标签找货弹层/标签结果 `labelActive`/账面核对/未知项、条码资料 tab `catalog` 统一为同一库存视觉语言，默认实际库存主视图 v2 保持采用范围、不重做且回归通过（t6 与 e0a43aff 基线 285/285 rect×4 场景全等）；不照搬 C+A 车头/同车 chip/收货方子组/按车次/任务优先级/作业状态/计划量包吨双列；不自动推广其他模块。合同 `P13_WX_SPEC` §20（含 §20.7.1 收口）/ `P13_WX_ACCEPTANCE` §25 WX-23（含 §25.1 关闭）/ `DECISION_LOG` P13WX-44→45 / 本节 §31.33→§31.34；设计规格 `.local/evidence/p13-wx/visual-design-research/STOCK_SUBVIEWS_{RELATIONSHIPS,SPEC,DECISIONS}.md`。**本批库存页其余子视图统一正式原型完成；WX23-A…F PASS/CLOSED（仅本批库存子视图统一正式原型范围，等待用户采用决定，待外部复核）。这是库存页其余子视图统一正式原型的验证关闭，不等于用户已决定采用整个库存页/全小程序视觉样板，不等于整体视觉验收/正式页面发布/正式上线；实际库存主视图 v2 采用结论保持原范围；不自动推广；未实拍/未做项不写成通过；上批 R-02 等未关闭项保持原状态。** 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-subviews-prototype.md`；收口报告 `.local/evidence/p13-wx/stock-subviews-close/close-report.md`；登记报告 `.local/evidence/p13-wx/stock-subviews-requirements/report.md`；独立报告 `.local/evidence/p13-wx/stock-subviews-verify-report.md`（t5）与 `.local/evidence/p13-wx/stock-subviews-design-review/review-report.md`（t6）。
- **团队/档位与 DAG**：团队 `p13-wx-stock-subviews`：`registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer` 均显式 `high`（以运行时支持为准；不设 `max`、不继承队长档位）。实际执行：t1 合同 docs `070f29ab` + t2 design-lead 三份只读设计规格 → t3 实现 `00620083` → t4 验收副本最小同步 + 真实 DevTools 取证（首轮 `00620083` 暴露 390/320 弹层 padding 贴边与 320 条码 submit 底边被切 6px 3 项 must-fix）→ t8 repair `99df1f43`（`stock/index.wxss` 5+/4− + `stock-subviews.test.cjs` 90+/3− 13→15）→ t10 增量仅同步 `index.wxss` 复测（审计 1092/1092 PASS、observations=2 交 designer）→ t5 独立功能验证 PASS（对象 `99df1f43`，无 needs_revision round1）与 t6 独立设计复验 pass（对象 `99df1f43`）→ t7 收口 docs-only。实施者/证据作者未给自己签 PASS。
- **提交链/代码 SHA/最终 HEAD**：prototype 分支 `codex/p13-wx-stock-subviews` / worktree `.local/p13-wx-stock-subviews-work`，基线 P13 `codex/P13-WX` HEAD `e22636c693fceb2f0dca254bfbe54231bec70405`。提交链：`e22636c6` → `070f29ab43879edcec2655d637b47fc9456d8d00`（t1 合同 docs-only，6 文件 +132/-0，tree `30b8c29abb4abebe54d50d3a89bd2eb34453ea5e`）→ `00620083c423384691b949f9363e54f79ec32d77`（t3 实现，`feat(p13-wx): unify stock subviews visual system`，父 `070f29ab`，tree `3147698a1dd74b215cf469778872c68b0cc9f740`，7 文件 +3093/-119）→ **`99df1f4376435326cfa00624b6675c95349d8821`**（t8 修复，`fix(p13-wx): keep catalog submit action above fold on 320`，父 `00620083`，tree `c0e5170d8149d064ca302c2fb274772181c87615`，2 文件 +95/-7；**最终原型代码 SHA / 代码 HEAD**）→ 收口 docs-only 提交（父 `99df1f43…`；**prototype 最终 HEAD**，完整 40 位见 `.local/evidence/p13-wx/stock-subviews-close/close-report.md` 与 `git rev-parse HEAD`；仅六份 docs）。**未并入 P13 主分支 `codex/P13-WX`（仍 `e22636c6`）或 master（本批基线 `35fb6f29`；收口时 root `master` 为外部并发合并 `6c74d98842864de62ea9c999ac13113756898cbd`，非本批/未触碰/未 revert）；未推送/合并/上传/发布/预览重建/共享或生产迁移；无 upstream；`99df1f43` 非 P13/master 祖先（exit 1）。** 主 P13 worktree `.local/p13-wx-work` 仍 `e22636c6` + 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `F4285F646D8CCC50B76B09AE01CA7F0EB1531D01619072FA85C7F3E3010EA35E` 未变、未暂存/提交/还原）；prototype clean；root `6c74d988` clean（外部并发结果）。
- **范围/实现**：`git diff --stat e22636c6..99df1f43 -- apps/miniapp` 仅 7 个文件 +3181/-119：`pages/stock/index.js` +13/-3（仅 `detailDisplay` 字段/赋值/10 处复位，接入既有只读导出 `buildDetailDisplay`，不改 handler/请求/顺序）；`index.wxml` +95/-98（根表达式：默认 `inventory+list+!labelActive` → `page stock-page stock-list-v2` 与采用版逐字等效、`labelActive` → `stock-list-v2 stock-subviews`、`detail`/`catalog` → `stock-subviews`；概览统一 `.ov-row`×2/.ov-foot 并移除旧 `!labelActive` 分叉/`.overview-line`；明细账头两层 22px/700 双列总额、查件重两字段并排、账面核对、按包吨层卡/按件重层卡+批号等级展开 `weights`、脚注常显、只读说明；标签条件带 44 不截断/摘要强调条/命中卡深墨 13/700 右对齐/未知卡 warning/核对与明细同 `.check`；条码轻页头/货主+条码两卡/kv 账行/12px chip/`catalog-submit-btn` 全宽 44（无空格 `custom-style` 避开 PA-01 精确计数）/说明；原 handlers 37/37 与绑定/文案保留）；`index.wxss` +996/-0（旧基础段/唯一 `@media`/v2 段零删改；文件尾追加 `.stock-subviews`/`.label-sheet-v2` token-only 段，t3 995 行 + t8 catalog 3 处 token 间距 −14px 与 `.label-sheet-v2` padding 两值+独立 constant/env `padding-bottom`；无裸色/字体/渐变/第二媒体/overflow:hidden/ellipsis）；`utils/stock-display.js` +44/-0（既有本批只读 helper 追加 `splitSlashPair`/`buildDetailDisplay`：精确 `" / "` 纯字符串切片、失败原文 fallback、缺失层 `null`、不 Number/toFixed/不换算/不相加/不 mutate，既有函数不改）；`tests/stock-display.test.cjs` +190/-0（5 新纯函数测试）、`tests/stock-subviews.test.cjs` 新增 +1794（15 测试=静态 9+运行态 6）、`tests/stock-visual.test.cjs` +49/-18（仅 3 处精确升级：根隔离/统一概览/v2 WXSS 切片止于新段标记，业务断言保留）；**31 个既有测试文件未改 + 2 个既有精确升级（stock-display/stock-visual）+ 1 个新增 = 34 文件**（t3 报告笔误“32 个未改”已由 t5 R-03 记 info，此处按准确口径）。**零改动**：outbound 五文件、其他页面、`app.json`/`app.wxss`/`app.js`/`sitemap`/`assets`/`project*.json`/`config.js`/`miniprogram_npm`/Vant、共享 utils（`stock-view.js`/`stock-snapshot.js`/`catalog-panel.js` 等）、`pages/stock/index.json`、`apps/api`/`apps/web`/`apps/pda`/`packages/contracts`/DB/迁移/`tests/e2e`/依赖；无新裸色/新库/新主题/新用户可见文案。PA-02 草稿/已应用/提示未改、PA-01 精确 `btn-grow`/`custom-style` 仍 2 枚、NAV-01 四图标/公共壳未改、outbound 采用版未变。
- **设计落地/数据保真**：延续「双层库存账 · 分列核对」，按各子视图业务关系延展（明细单商品账页；弹层只收条件、独立 `.label-sheet-v2`；标签结果继承 v2 tabs/统一概览+条件带+摘要+命中卡深墨+未知卡+核对；条码资料透明轻页头+两卡+kv 账行+12px chip+D5 只读）；P1 业务容器、P2 不造计数/阶段轨、P3 仅生效条件带、P4 右对齐 tabular 保真（命中值深墨 DR-09 保留接受）、P5 两层多编码不合并、P6 身份/明细独立、P7 token-only 隔离，designer 逐项满足；无车头/同车/收货方/任务优先级/作业状态照搬。**数据实测**：明细两层 `15 包 / 4.8000 吨` + `57 件 / 18.5118 吨` 分列不相加（仅包吨 index0 `65 包 / 20.8000 吨`、`bucketTotal=null`；无 329/105.6014/合计）；查件重 `320.0`→8 组 37 件/11.8400 吨（不匹配 20 件/6.6718 吨）、`JC260312A`→4 组 34 件/11.0303 吨（不匹配 23 件/7.4815 吨）、`1.23`/`abc` 本地校验、`999.9` 无匹配；账面核对 6 行展开收起、批号/等级展开件重行（t6 独立 `.batch-weights` 实拍 320.0/320.5/344.3 补齐 DR-11）；标签正确 `320.0kg→pieceWeightGrams=320000` 旧命中 1 张（index5，5 件/1.6000 吨）、不匹配 66 件/21.4414 吨、资料不足 258 包、13 未知项、核对 balanced=true（件重 total 71 件/23.0414 吨、按包吨 aggregate 258 包/82.5600 吨）、无匹配 `ZZZNOMATCH-20261222+999.9kg`、清除条件回默认 v2 9 组 0 新请求；条码 `019B0004346`→已匹配商品 300.0 千克、`9999999999999`→未找到、无货主/空条码本地校验 0 请求。**v2 回归**：t6 与 e0a43aff 基线 285/285 rect×4 场景全等；390 overview 105–219、list-head 225–269(h44)、cards 269/391/539/661/…、scrollHeight 1521、底距 50；320 scrollHeight 1505、底距 16；9 组/2 仓库，概览 `258 包 / 82.5600 吨 / 9 个商品` 与 `71 件 / 23.0414 吨 / 2 个商品` 分列、仅 index1/5 双层、其余不补 0。
- **测试/预检/构建原始数字**：**最终代码 `99df1f43`**——t5 独立复跑：定向 9 文件 **134/134**；`apps/miniapp/tests` 显式 34 文件 **408/408 pass**、0 fail/0 skipped、exit 0；基线 `e22636c6`+HEAD 新测试 **red 40 tests/18 pass/22 fail**（t3 时 38/18/20，t8 新增 2 静态测试后口径）；`check:preflight` exit 0 **61.1s**；`build` exit 0 **87.6s**；`git diff --check` exit 0；独立变异 **14/14 被捕获**；独立保护 **40/40 PASS** 两次。t3 自检：red 38/18/20 → green 38/38、定向 132/132、34 文件 406/406、preflight 49,282ms、build 83,461ms、12 变异全拦；t8 自检：定向 134/134、34 文件 408/408、preflight 45,590ms、build 71,399ms、diff-check 0。既有测试仅 `stock-visual.test.cjs` 3 处精确升级、`stock-display.test.cjs` 追加 5 测试，其余 31 个既有文件零修改；无删除/放宽/retries/fixme/固定 sleep。**未跑**完整 `npm test`、完整/定向 E2E、最终 L3、API/Web/PDA 测试/构建；不写成通过，不把原型验证当 L3/可合并。
- **验收副本/真实 DevTools 两视口证据**：验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、base `http://127.0.0.1:4336/api/v1`、设备 `P13-WX 320x568`、SDK 3.18.2、非静态 HTML）仅最小同步 stock 运行时 **4 文件**（t4：`pages/stock/index.{js,wxml,wxss}` + `utils/stock-display.js`；无新增 helper；`pages/stock/index.json` 未同步未改）+ t8 仅增量 `index.wxss`；当前与 prototype `99df1f43` raw 逐字节一致：`index.js` 54227B `68292745891dfb1d012d59b5b63543753510eff56a209bda85fa963dbc62b0d3`、`index.wxml` 31163B `295a766cd6cd8fd7c4fba91b28189eef4065a51c7db80eeb0b94a5e985f985ae`、`index.wxss` 62302B `46f70b3859594ea67923591be20235792fb228dbfb4621850a98d41b23c6a2c4`（00620083 为 62282B `55f41e01…`）、`utils/stock-display.js` 6939B `9d66424b3782f8c968ce9420f15a9fbfdc3af9c4855b98b7b38486491390ca58`；pre 为已采用 e0a43aff 运行时（js 53790B `3c6b443e…`、wxml 30414B `0cd45f4d…`、wxss 34962B `e59e3b70…`、helper 4797B `303bdc05…`）；pre-state 备份 `.local/evidence/p13-wx/stock-subviews-integration/pre-state/`（4 文件原样字节；pre 快照 `logs/pre-state-snapshot.json`）；恢复 pre 方法（本轮未恢复、保留统一后库存页供用户查看）=pre-state 4 文件按原字节复制回验收副本 + `simulator_refresh`（无需停服/重启/reset；不涉及 config/outbound/app/npm）。**保留未变**：AppID/base/设备；`project.config.json` `2F3B5A4D…32B65754`、`project.private.config.json` `1827AFB4…09E2D51`、`config.js` `1ED1F0B9…0E90DDE`、`app.json`/`app.js`/`app.wxss`/`sitemap`、8 个 tabbar 图标、`miniprogram_npm` 466 aggregate `6a8de2d9…10c547`；outbound 五文件（`index.js` 18489B `67DC2A4A…F06B6CA`、`index.wxml` 12010B `65EE4C8E…92D496B`、`index.wxss` 17327B `383C5D23…25B1789E0`、`index.json` 106B `A8AA924C…4FEE522`、`utils/outbound-hybrid.js` 7515B `5F372E16…55AE6EEEAA`）采用版未变。**4336 保护**：listener PID **34328**、启动时间未变、health 200 `{status:"ok",mode:"local-development",database:"mysql8"}` 全程未变，未重启/停服/reset/清库/写业务/未共享或生产迁移；开发登录会话为进场已有（未输出凭据/token、未退出/解绑/改密）。**DevTools 390×844（windowHeight 671）/320×568（windowHeight 446）**：t4 首轮 `00620083` 发现 3 失败（390/320 弹层 padding 丢失贴边、320 `.catalog-submit-btn` bottom 452>446 被切 6px）→ t8 `99df1f43` 修复（catalog 三处 token 间距净 −14px；`.label-sheet-v2` padding 拆为两值 + 独立 constant/env `padding-bottom`；不改字号/宽高/文案/绑定/PA-01 属性）→ t10 增量仅同步 `index.wxss` 复测：320 catalog submit **396–440、266×44**≤440 目标且 ≤446（390 **363–407、336×44**）；390 弹层 padding **16/13/50/13**、rect 0,325,390×312、按钮 **177×44**；320 padding **16/13/16/13**（底=446）、rect 0,168,320×278、按钮 **142×44**；开合/校验/查询/清除/回归正常。t4 最终审计 **1092/1092 PASS**（before 1089/1092，3 FAIL=上述 must-fix），observations=2（320 detail 只读说明需小滚动→designer DR-01）、console error 0B；after-t8 guard 390/320 各 **11 次请求全 GET 200**、`blockedWrites=0 nonGet=0 badStatus=0 restored=true`；t4 累计真实 tap 390 49 成功/2 首轮探测失败（非产品缺陷）、320 48 成功/0 失败；输入工具不更新→真实 change handler（透明）。t5 独立：自拍 **73 PNG + 73 state JSON**，390/320 各 21 真实 tap（**42/42 成功、0 waitErr**）+ 各 21 真实绑定 handler（42/42），独立 audit **684/684 PASS**，guard 390 **10 次**/320 **11 次**全 GET 200、blockedWrites/nonGet/badStatus 0、restored=true，console error 两视口 0 字节。t6 独立：**63 态**（390 32 + 320 31）截图/状态/原文，**34 真实 tap、32 真实绑定 handler、66 次滚动**，全部只读、无 INJECTED；t4 证据独立核对 117/117 state 截图 SHA 一致、audit 1092/1092 PASS；默认 v2 与 e0a43aff 基线 285/285 rect×4 场景全等、与 t4 跨运行 rect 全等。**触控/布局**：tabs 181/146×44、filter-trigger 44×44、明细返回 65×44、明细清除条件 44×44、核对折叠头 44、批号/等级行 44、标签清除条件 72×44、picker 44、弹层按钮 177×44/142×44、条码 submit 336×44/266×44、catalog-search-btn 82×44、重试/清除 44；全状态 `scrollWidth==windowWidth`、0 越界/无关键重叠/无关键值截断。**透明**：prototype 4 文件 CRLF（git blob LF），验收副本按 raw 逐字节复制（透明记录：`stock-display.js` pre LF→post CRLF，LF 归一后与 git blob 一致）；无注入，未实拍 loading/500/断网/重试、条码 unmapped/invalid/ambiguous、差额非 balanced、明细批号非法空 `invalidText`（静态规则/既有语义覆盖，不写成实测通过，DR-10）。**结束态**：390×844 / `pages/stock/index` 顶部 / 已登录 / 默认实际库存 v2 9 组 / 无关键词·筛选·草稿·弹层·详情 / guard 卸载。**root 外部并发**：`master` 于 2026-12-22 11:31:30 被外部合并 `codex/review-rectification-r1`（author libin）由 `35fb6f29` 推进至 `6c74d988`，非本批/本成员未触碰/未 revert；t4 保护核对 24/25（唯一 FAIL=root master；其余 24 项全 PASS），t5/t6 按任务保护清单通过（t5 40/40 两次）；收口时 root `6c74d988` clean（外部并发结果）。
- **独立结论/残余/未做**：t5 PASS 无 must-fix（blocker/high/medium 0），残余仅 R-01 low（320 `detail-single-layer`/`detail-invalid` 只读说明需 35–38px 滚动，字段错误/脚注首屏完整，滚后完整可见；designer 裁 DR-01 acceptable）、R-02 info（320 label 条件带两行/首命中卡 top 393≤414；catalog-search-btn 82×44 content-box 口径；320 catalog 主按钮 396–440 完整、第二卡边框 447 仅 1px、readonly 需滚约 53px）、R-03 info（既有未改 31 非 32）、R-04 info（root 外部并发）；报告 `.local/evidence/p13-wx/stock-subviews-verify-report.md` + `stock-subviews-verify/`。t6 **Verdict=pass，must-fix 0（blocker/high/medium 0），low acceptable deviation 6（DR-01/02/03/05/06/12）、info 6（DR-04/07/08/09/10/11），P1–P7 逐项满足**：DR-01 320 明细 readonly 可滚 35–38px 完整；DR-02 320 条码本地校验错误条底超 6px/重试下沿 2px/主按钮首屏外（错误文字完整、可滚、无永久裁切；390 全可见）；DR-03 条件带/未知卡头/商品值孤字折行（无截断/无重叠/44 保持）；DR-05 320 标签首命中卡仅露头（摘要完整给匹配 5 件/1.6000 吨、不匹配 66 件/21.4414 吨、资料不足 258 包）；DR-06 320 条码 mapped/not-found 结果卡 453 起首屏下方需下滚（SPEC 明许本轮不做自动滚动）；DR-12 320 默认双层明细首仓行上沿 11px 入 446、文字需约 18px 滚动（账头/层合计/查件重卡首屏完整，滚后完整）；info：DR-04 82×44 口径、DR-07 320 catalog 第二卡边框 447 仅 1px/readonly 需滚约 53px、DR-08 校验错误旁「重试」沿用既有 `catError+catRetry`、DR-09 命中值深墨 `rgb(32,44,54)` 13/700 保留接受、DR-10 loading/错误/未映射等未注入未实拍、DR-11 t4 `detail-batch-expanded` 截图在页顶未显示件重行已由 t6 独立滚到 `.batch-weights` 实拍 320.0/320.5/344.3 补齐（产品无缺陷）。报告 `.local/evidence/p13-wx/stock-subviews-design-review/review-report.md` + `raw/`（63 PNG）、`state/`、`texts/`、`analysis/`、`logs/`。**样板潜力**：足以作为库存页整体（实际库存 + 明细 + 标签 + 条码资料）视觉样板候选，不直接推广单据/我的/其他页面；t5/t6 不互相替代，不签设计定稿/全小程序视觉/真机/真实微信/HTTPS/L3。
- **关闭条件/证据指针**：WX23-A…F 全部满足：A 用户选择/范围/子视图业务关系与统一设计；B 设计规格/库存视觉语言延续/各子视图状态/两层数据保真/390×320/验收 checklist（design-lead 三份规格 + designer pass）；C 实现/范围隔离/PA-02/PA-01/NAV-01/outbound/实际库存 v2 不回归 + 测试/preflight/build（t3+t8+t5）；D 验收副本最小同步/pre-state/恢复/配置/4336 保护 + 真实 DevTools 两视口实跑（t4+t10+t5+t6）；E 独立 verifier PASS + 独立 designer pass（均对象 `99df1f43`，must-fix 0）；F 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-subviews-prototype.md`、收口报告 `.local/evidence/p13-wx/stock-subviews-close/close-report.md`、`s2-review/README.md` 最新状态追加与六份 docs 回填历史只增不改。证据根：`.local/evidence/p13-wx/stock-subviews-{requirements,impl,integration,devtools,verify,verify-report,design-review,close}`、`s2-review/closure-visual-stock-subviews-prototype.md`。**不签正式上线/全小程序或整个库存页视觉采用/真实微信/真机/HTTPS/D6/用户实际验收/最终 L3；不预先推广或改动 outbound/其他页面/其他模块；收口后等待用户决定是否采用本批库存页其余子视图统一正式原型（作为库存页整体视觉样板——实际库存主视图+明细+标签+条码资料，或分视图接受）/是否接受 DR-01…DR-12 与残余/是否/何时推广其他模块/是否/何时并入 P13 功能分支；在用户明确决定前不并入 P13 主分支、不合并 master/不推送/不发布/不预览重建/不共享生产迁移/不跑完整 test/E2E/最终 L3；不自动推广其他模块；主 P13 采用须另经用户确认；R-02 等未关闭项保持原状态。**

### 31.35 库存页整体视觉样板（子视图统一）用户确认与并入 P13 功能分支（2026-12-22，仅库存页；非 master）

- **用户确认（2026-12-22，选项）**：① 库存页其余子视图统一正式原型（代码 99df1f43…，prototype 最终 HEAD cd68e900…）作为**库存页整体（实际库存 + 库存明细 + 按标签找货弹层/标签结果/账面核对/未知项 + 条码资料 tab）视觉样板**（与已采用的实际库存主视图 v2 e0a43aff 一起）；② **接受全部保留项**（DR-01…DR-12、R-01…R-04）；③ 下一步优先**先做单据页独立正式原型**（按单据自身业务关系另立，不直接套用库存/发货结构）。
- **并入执行/结果**：`.local/p13-wx-work`（codex/P13-WX）`git merge --no-ff codex/p13-wx-stock-subviews` → merge commit `97806846bfc046463cda6a5e97c06168c2d5bde1`（parents e22636c6… + cd68e900…；tree affe1250… 同 prototype 最终 HEAD）；代码仍 99df1f43…；无新代码/测试改动；prototype 分支保持 cd68e900、验收副本保留 99df1f43 stock 运行时四文件；用户本地 project.config.json 未动（f4285f64…0ea35e）；主 P13 docs-only 采纳记录提交跟随 merge；**未合并 master（root master 当前 6c74d988 外部并发合并、非本批、未触碰）、未 push、未发布/上传/预览重建**。
- **验证沿用**：verifier t5 PASS（无 must-fix；408/408、14/14变异、audit684/684、保护40/40）；designer t6 pass（must-fix0；low6/info6；63态、v2 285/285 rect）；integrator t4 audit1092/1092；t8 修复 99df1f43 已含。并入后同 tree 仅轻量只读抽查（不重跑完整 L2/L3，不重复消耗测试预算）。
- **边界**：库存页整体（实际库存 + 其余子视图）已获采用为库存页视觉样板；非全小程序视觉验收/整体视觉通过；不直接推广单据、我的等其他页面；后续先做单据页独立正式原型并另立合同/团队/实跑/独立复验；DR-01/02/06/12 等为用户接受的已知 low（后续可选打磨）；R-02 仍 OPEN；真机/真实微信/HTTPS/D6、完整 E2E、最终 L3 未做。证据 `.local/evidence/p13-wx/stock-subviews-close/adoption-record.md`、`s2-review/closure-visual-stock-subviews-prototype.md` §12。

### 31.36 P13-WX 单据页独立正式原型批（2026-12-22，OPEN）

- **依据/结论**：用户 2026-12-22 在库存页整体视觉样板采用确认中选择 **「先做单据页独立正式原型（推荐）」**——按单据自身业务关系（出库单/入库单模式、状态、时间、货主、仓库、收货方、单号、单据条目、数量等）另立正式原型、真实运行与独立复验，不直接套用库存/发货结构。只读依据：用户选择/采用记录 `.local/evidence/p13-wx/stock-subviews-close/adoption-record.md`；上批关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-stock-subviews-prototype.md`；上批合同/回填 `P13_WX_SPEC` §19/§20（§20.7.2）、`P13_WX_ACCEPTANCE` §24/§25（§25.2）、`DECISION_LOG` P13WX-46、本节 §31.35。**已采用范围保持**：C+A 仅发货页视觉样板（`52b40467daea2796601cfbf2750161d71ba74d93`、merge `d0d1a501`）；库存页整体（实际库存主视图代码 `e0a43aff468153872aadbef76997935dfc986190`/merge `d2aea2ff`，其余子视图统一代码 `99df1f4376435326cfa00624b6675c95349d8821`/merge `97806846`）仅库存页视觉样板；均不推广到单据页。**单据页不照搬发货 C+A** 车头/车牌、同车 chip、收货方子组、“按车次”、任务优先级/作业状态两轴、计划量包吨双列；**不机械套用库存**「双层库存账 · 分列核对」/两层账卡/货主×商品容器/库存概览/按标签找货弹层/账面核对/明细入口；只按单据自身关系迁移适用通用原则（业务容器先行、真实信息层级与摘要、仅生效条件带、右对齐大数字保真、单号/条目独立、token-only 克制）。基线：P13 `codex/P13-WX` HEAD **`674cdfcd166af8eea06d3bdc66a87ccfd5cadc1b`**（采纳记录 docs-only）；root `master` 当前 **`6c74d98842864de62ea9c999ac13113756898cbd`**（外部并发合并结果，非本批、不触碰）；**prototype 分支 `codex/p13-wx-visual-docs` / worktree `.local/p13-wx-visual-docs-work` 从 `674cdfcd` 新建、初始 clean、无 upstream**；P13 主 worktree `.local/p13-wx-work` 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f646d8ccc50b76b09ae01ca7f0eb1531d01619072fa85c7f3e3010ea35e`，绝不暂存/提交/还原）；验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`）保护。合同 `P13_WX_SPEC` §21 / `P13_WX_ACCEPTANCE` §26 WX-24 / `DECISION_LOG` P13WX-47；登记报告 `.local/evidence/p13-wx/docs-requirements/report.md`。**合同登记时全部 OPEN/进行中；仅 prototype 分支 docs-only；本批独立于已采用发货/库存结论，不自动推广其他模块；单据页原型采用地位待用户决定。**
- **一队成员/档位与 DAG**：本批新团队 **`p13-wx-visual-docs`**；成员 `registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer`；**reasoning_effort 由 lead 逐员显式声明**：`registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer` 均 **`high`**（以运行时支持为准）；**不设 `max`、不继承队长档位**（发现继承/未声明/额度异常即停下报告）。任务 DAG：**合同登记 + 单据页设计规格**（registrar t1 docs-only 六份 docs；design-lead 只读调研两模式真实业务关系并交付本批设计规格）→ **implementation**（prototype 分支仅 `pages/docs` 必要 WXML/WXSS/JS + 新只读 helper/tests）→ **integration + DevTools evidence**（验收副本 pre-state 备份/最小同步/恢复预案 + 实际 DevTools 390×844/320×568 证据）→ 独立 **verification** 与独立 **design review**（并行，均非实现者/非证据作者）→ **docs closeout**（关闭证据 `closure-visual-docs-prototype.md` + 收口报告 + 六份正式 docs 回填）；下游只在依赖完成解锁后由调度派发，不提前抢跑；不开始他人已分派任务；实施者/证据作者不给自己签 PASS。
- **范围/设计合同**：单据页默认**清单主视图**（`!detailOpen`）正式视觉原型（真实 WXML/WXSS/JS，非静态 HTML）：① 页内模式 tabs「出库单 / 入库单」（`mode`/`docsView.DOC_TABS`/`selectMode`/`modeTitle`）及两模式切换（清空关键词/筛选/chips/facets/分页并按模式重新加载；出库 `listDocOrders` `docs-outbound` vs 入库 `listDocInbounds` `docs-inbound`）；② 搜索框（`van-search`：`searchText`/`keyword`、现有 260ms 防抖 `searchChanged`→`commitSearch` trim+80 相同不重载、`searchNow` 立即提交、`clearSearch`）与关键词命中高亮（`doc-mark`/`*Segments`）、命中行折叠（前 2 条 + `moreText`“查看全部 N 个匹配行”/“收起匹配行”+`toggleCardHits`）；③ 筛选入口（`doc-filter-trigger`/`filterCount`/`openFilter`）与仅生效条件 `chips`（`buildChips(mode,filters)`，只来自已应用 `filters`、草稿不入带；`removeChip` 单条移除；多于 1 条 `clearAll`“清除全部”）；④ 结果摘要（`doc-result-line`=`resultSummary`：`N 张出库单/入库单`，搜索态 `“keyword” N 张…`）与分组头（`groups`=`groupCards` 无搜索词时按当前有效业务日期分组、缺失归“待确认”、保持服务端返回顺序；搜索态不分组；`doc-group-head` label + `count` 张）；⑤ 出库单/入库单两类单据卡（`card doc-card`，由 `presentOutboundDocCard`/`presentInboundDocCard` 既有只读投影与真实字段：标题车号/货主、`statusLabel`/`statusPillTone`、货主/仓库、出库收货方 `partyLabel`/`partyRaw`、`quantityText`（出库“计划 包/吨”/入库“确认入库/入库 包/吨”）、`actualText`（出库既有状态“整单累计实发 包/吨”）、`lineCountText`“N 行商品”、单号 `orderNoRaw`/`receiptNoRaw`、入库车号 `footLeftText`、`dateLabel`（搜索态 `doc-card-date`）、缺失兜底原文（“车号待确认”“收货方待确认”“货主待确认”“仓库待确认”“单号待确认”“入库单号待确认”等）、命中标记/命中行；具体字段取舍与卡片形态由 design-lead 规格按真实数据与两模式业务关系确定，两模式可有不同形态但真值保真、不编造/不丢既有可见信息）；⑥ 空/错/加载/错误重试/加载更多/已显示全部/列表尾（`inline-error`+`retry`；`loading && itemCount===0` `state-box`/`loading-row`/`van-loading`“正在加载{{modeTitle}}”；`error && itemCount===0` `state-card`/`error-box`+`state-action`“重试”；`!loading && itemCount===0` `empty-wrap`/`van-empty`“没有符合条件的{{modeTitle}}”+`keyword || filterCount>0` 时 `empty-reset`“清除搜索和筛选”→`clearAll`；`loadingMore`“正在加载更多…”；`hasMore && itemCount>0` `load-more`/`load-more-btn`“加载更多”→`loadMore`/`onReachBottom`；`itemCount>0 && !hasMore` `list-end`“已显示全部 {{total}} 张{{modeTitle}}”；`onPullDownRefresh`）及相关只读说明（现行 `doc-readonly-note`“只读查看 · 不修改单据，实发确认与库存扣减仅在网页端完成”位于详情块保持原样；清单主视图如设计规格采用只读提示，须沿用既有只读口径、不新增业务承诺）。允许仅 `apps/miniapp/pages/docs/index.{wxml,wxss,js}` 必要改动 + 新只读显示投影 helper `apps/miniapp/utils/docs-<suffix>.js`（独立只读纯函数，不触 `wx`/网络/存储、不写业务值、失败回退原文、不 mutate）+ `apps/miniapp/tests/` 新/更新测试；**不改现有 `utils/docs-view.js` 语义**（投影/分组/参数构造/匹配/日期校验/状态映射/选项），确需改先消息 lead 并在合同补充；不改 `present.js`/`api.js`/`errors.js`/`events.js`/`request-sequence.js`/`recent.js` 等共享 utils。原生 WXML/WXSS/JS、仅 `@vant/weapp` 1.11.7、既有 `app.wxss` tokens/系统字体、原生 navigationBar/tabBar（NAV-01 不回归）。**明确不做视觉重做但保持现状与行为、不回归**：筛选弹层（`doc-filter-popup`/`doc-sheet`：货主/仓库/单据状态/日期类型 picker、`draft*Changed`、起止日期、`dateError`/`revealDateError`、`clearDraftDates`“清空日期”、`doc-filter-hint`、`resetDraft`“重置条件”/`applyFilter`“查看结果” `btn-grow`、`safe-bottom-pad`）；`detailOpen` 出库单详情（`openOutboundDetail`/`closeOutboundDetail`/`retryDetail`/`toggleDetailDates`/`toggleDetailSearch`/`detailQueryChanged`/`detailSearchNow`/`clearDetailQuery`/`toggleDetailLine`/`applyDetailLineView`、`doc-detail-*`/`doc-reference`/`doc-lines-*`/`doc-no-hit`/`doc-readonly-note`/`detailWorkListWarning` 等旧 chrome/行为/数据）；入库单现有详情/跳转（`openCard`/`openHit`→`navigateInbound`→`pages/inbound-detail/index`）；其他页面（outbound 已采用页、库存页整体采用版、inbound-detail、mine 等）、`app.*`/assets/config/`project*.json`/`miniprogram_npm`/Vant/主题/依赖。若实现为清单主视图加根作用域类须注明作用域选择器及未包裹区域（弹层 popup、`detailOpen` 详情块等），优先隔离在列表主视图根作用域；如需动共享样式须证明不改保留子视图视觉/行为并经 designer 独立复核。**不变量**：只读 GET、无任何写操作/写按钮/写请求/写链/新自动查询/业务写入（不修改单据，实发确认与库存扣减仅在网页端完成）；两模式切换请求/状态/数据正确、不串模式不丢单不重复；单据数据/分组/计数/结果摘要/状态/数量/时间/单号/兜底原文保真、不重算/不编造/不合并计划量与实发/不混入库与确认入库/不伪造合计或异常；搜索防抖（260ms）/trim/80/高亮/折叠/清除按现有逻辑；筛选草稿/应用/chips/`removeChip`/`clearAll`/`resetDraft`/日期校验/状态选项/`buildListParams` 状态机保留；`load` 的 `createRequestGate` 取消（`isCurrent(ticket)`）、按 id 去重、响应校验（items 数组+total number）、`hasMore = cards.length < total`、错误恢复/重试/下拉刷新/触底/`onPageScroll` 语义保留；全部现有 handlers/绑定/请求/API 参数/顺序/文案/空错恢复/只读说明保留；PA-01/NAV-01/outbound 已采用页/库存页整体采用版（含实际库存 PA-02 草稿/已应用/提示语义）不回归。
- **测试/证据合同**：新只读 helper 纯函数测试（原文保真、计划量/整单累计实发/入库/确认入库语义不混、不合计不重算、不 Number/toFixed、缺字段兜底、字符串拆分等价、解析失败回退原文、不 mutate，如适用）；结构/静态（默认清单主视图关键绑定与类语义、两模式卡片/分组/命中行、筛选弹层/detailOpen 出库详情/`navigateInbound` 入库跳转结构未被改、清单主视图无照搬发货 C+A 车头/同车/收货方/按车次/任务优先级/作业状态或库存双层账/两层卡/标签/账面核对结构、无新裸色/新库/新主题/新渐变/重阴影、新样式不泄漏、无新写入口/写请求、PA-01/NAV-01/outbound 采用页/库存采用页不回归）；行为回归（`s2-docs`/`pa-fixes`/`structure`/`tabbar-icons`/`pages-smoke`/`outbound-hybrid`/`stock-visual`/`stock-subviews` 等）；**针对本批新视觉/新投影的断言在基线 `674cdfcd` 必败（red，列失败断言/计数）→实现后通过（green）**；变异逐项被拦截（两模式串数据/切模式不重置或不清防抖、漏改单号/状态/数量/日期/行数/兜底、计划量与实发相加或重算、`actualText` 显示条件被改、搜索防抖/trim/80/清除语义改动、命中折叠/高亮/匹配字段改动、草稿入 chips、applyFilter 不校验日期、removeChip/clearAll/resetDraft 语义混用、丢分组/重排/本地重算分组计数、空错加载/加载更多/列表尾条件破坏、发写请求/改请求参数或顺序、改保留弹层或详情、新裸色新库、新样式泄漏、改 outbound/库存采用页等）；既有测试不删除/不放宽/不加 retries/fixme/固定 sleep/放宽阈值，测试改动同等评审/登记。运行 `apps/miniapp/tests` **显式文件清单的全量定向**（登记时基线：上批记录 34 个 `.test.cjs`/408 项，仅作基线；**不是**仓库根 `npm test`）、定向 `s2-docs.test.cjs`/`structure.test.cjs`/`tabbar-icons.test.cjs`/`pa-fixes.test.cjs`/`stock-visual.test.cjs`/`stock-subviews.test.cjs`/`outbound-hybrid.test.cjs`、`npm run check:preflight`、`npm run build`、`git diff --check`；记录原始 pass/fail/skipped、exit、耗时、日志路径、SHA；**不跑完整 `npm test`、完整/定向 E2E、最终 L3**；不把未运行写成通过、不把 L2/原型验证当 L3/可合并。**真实 DevTools 两视口实际运行（非静态 HTML/Chromium 研究原型）**：实际验收副本 DevTools（验收副本+4336+AppID `wx539425b4fa0aacac`）390×844（iPhone 12/13 Pro，windowHeight 671）与自定义 `P13-WX 320x568`（windowHeight 446）：出库单模式默认清单首屏/底部（模式 tabs 选中出库单、搜索、筛选入口、chips/无、结果摘要 `N 张出库单`、日期分组头 label+count 张、出库单卡：车号标题/状态/收货方/计划数量/整单累计实发按状态/行数/货主/仓库/单号/兜底、加载更多/已显示全部/列表尾、只读说明如有、底部安全区/不遮挡/无横溢）；入库单模式真实点「入库单」tab→请求/数据切为入库单（货主标题、状态、仓库、入库/确认入库数量、行数、车号如有、入库单号等），首屏/底部取证，真实点「出库单」切回、无残留旧模式数据/chips/关键词；搜索（真实输入/搜索键或防抖提交→`keyword`、`resultSummary` 含关键词、无分组头、`doc-mark` 命中高亮、命中行前 2 条+`moreText`/`toggleCardHits`、请求带关键词、结果与摘要同源；`clearSearch` 恢复；零结果按真实或 `INJECTED`；Vant 内部 input 自动化限制→真实 handler + 真实 tap 如实注明，不直接 setData 伪造）；筛选/chips/清除（真实打开 `doc-sheet` 原视觉/结构/行为回归；草稿选择→列表/摘要/请求不变、草稿不入带；`applyFilter`→弹层关闭、`filters`/`chips`/`filterCount` 更新、chips 只含生效条件、货主只显示名称不泄编码、请求参数正确、结果/摘要/空态同源；`removeChip` 单条移除并重载；多于 1 条“清除全部”`clearAll` 清搜索+筛选恢复默认；非法日期范围触发 `dateError` 不提交按实际可安全驱动；筛后空结果保留 chips 与“清除搜索和筛选”出口；两模式 chips 文案/日期标签正确）；两类卡片字段与数据保真（逐卡核对单号/状态/标题/收货方（出库）/仓库/货主/数量/计量口径/日期/行数/命中标记与真实投影一致；计划量与整单累计实发、入库与确认入库各自展示、无相加/无重算/无伪造合计/异常；`actualText` 仅在既有状态显示；缺失兜底原文保留；分组头 label/count 与卡片同源、顺序与真实数据一致；320 长文本不截断关键值）；空/错/加载/加载更多/列表尾（加载“正在加载{{modeTitle}}”、初始错误卡+重试、行内错误条+重试、真实空态 `van-empty`“没有符合条件的{{modeTitle}}”+可清除时“清除搜索和筛选”、加载更多/`loadingMore`“正在加载更多…”/“已显示全部 {{total}} 张{{modeTitle}}”按真实 `hasMore`，不伪造多页；受控注入标 `INJECTED`）；保留旧视图回归（筛选弹层原样开合/重置/应用/控件与底部按钮不重叠不越界/日期错误提示；出库单真实点击卡片/命中行进入 `detailOpen` 出库详情旧 chrome/返回/头卡/指标/单据日期展开/明细搜索/行展开/只读说明与行为不回归、返回列表状态正确；入库单真实点击卡片/命中行→`navigateInbound` 跳转 `pages/inbound-detail/index` 返回、不回归跳转/参数）；PA-01/NAV-01/outbound/库存采用页回归（弹层底部 `btn-grow` 内部 `.van-button`/可点元素 rect、空态/重试/加载更多/chips 清除/移除/模式 tabs/筛选入口/整卡/命中行等内部可点控件 ≥44px、不重叠不越界文字完整；底部四主 Tab 图标/标签/选中高亮/安全区正常；outbound/stock 文件哈希未变、运行时抽检不回归）；截图/点击/状态 JSON/rect 量测、无横溢（scrollWidth ≤ clientWidth/视口）、无遮挡/丢字段错值、底部留白实测、console error-like 0、无编译错误、只读 GET/无 POST·PUT·PATCH·DELETE/无业务写入/无新增自动查询、blockedWrites=0、无 guard/注入残留；合成/注入标 `INJECTED`/`SYNTHETIC`；证据只落 `.local/evidence/p13-wx/visual-docs-*`（不进 Git）并登记 `.local` 测试台账；不写业务库/reset/清库/停服/重启 4336；不声称真实后端故障；登录过期按既有开发兼容流程处理并透明记录（凭据不落盘/不回显）、不退出/解绑/改密。
- **交付/环境/用户配置保护**：prototype 分支实现代码 SHA/最终 HEAD（仅允许文件，逐文件清单、父/tree、+/- 统计）；合同登记与收口 docs-only commit 均在 prototype 分支 `codex/p13-wx-visual-docs`；**不并入 `codex/P13-WX`、不合并 master、不推送、不上传体验版、不发布、不预览重建、不共享或生产迁移**；不改 P13 主分支/主 worktree `.local/p13-wx-work`、不改已采用 outbound/库存页代码/文档/运行时、不改其他 worktree/P13 源历史/用户配置；local-only prototype 不称最终合并候选。验收副本 `.local/p13-wx-acceptance/project` **仅为实际运行快照做最小同步**（仅本批 docs 运行时必要文件：`pages/docs/index.{js,wxml,wxss}` 按实际改动、新增 helper `utils/docs-<suffix>.js` 如有；`index.json` 如无改动不同步；逐文件列明同步清单/前后哈希、不整目录覆盖、不动其他页面/已采用 outbound/库存页运行时/配置）；同步前 **pre-state 备份**（受影响 docs 文件清单+SHA-256+备份副本，落 `.local/evidence/p13-wx/visual-docs-integration/` 或等价）并写明确切**恢复方法**（从备份或基线 `674cdfcd` 对应 docs 文件恢复、删除新增 helper、`simulator_refresh` 刷新并校验 SHA；保留本地配置；运行后恢复默认状态/清理注入与 guard；不 reset/不清库/不停服）；保留 AppID `wx539425b4fa0aacac`、API base `http://127.0.0.1:4336/api/v1`、自定义设备 `P13-WX 320x568`、`project*.json`/`config.js`/`miniprogram_npm` 与本地配置（哈希前后对照）及已采用 outbound/库存页运行时；**4336 保护**：health 200、PID/startTime 前后一致、不重启/不停服/不 reset/不清库/不写业务数据/不共享或生产迁移；登录过期按既有开发兼容流程处理并透明记录（凭据不落盘/不回显）；不退出/解绑/改密；P13 主 worktree 既有 ` M apps/miniapp/project.config.json`（SHA-256 `f4285f64…0ea35e`）不暂存/提交/还原。
- **独立功能验证/独立设计复验**：非实现者/非证据作者 verifier 独立验证源码/diff/范围（仅 docs 必要文件+新只读 helper/tests；筛选弹层/detailOpen 出库详情/入库跳转/其他页面/共享 utils/outbound/库存采用页/API/后端/契约/迁移/依赖/主题/Vant 零改动）、测试基线与变异敏感性（独立复跑/独立变异）、定向+miniapp 显式全量/preflight/build 原始数字、验收副本同步与配置/4336/outbound/库存页保护、实际 DevTools 证据审计（390×844/320×568 状态/截图/内部 rect/命中）、只读 GET/无业务写入、两模式请求/数据/状态正确、单号/状态/货主/仓库/收货方/数量/计量口径/日期/行数/兜底原文保真与不重算/不编造、搜索防抖/关键词 trim/80/高亮/折叠/清除、筛选草稿/应用/chips/removeChip/clearAll/resetDraft/日期校验、空错加载/加载更多/列表尾、分组与结果摘要同源、PA-01/NAV-01、保留子视图回归 → **PASS/needs_revision**（或 FAIL）+ findings（must-fix 关闭；残余 low/info 记录），报告落 `.local/evidence/p13-wx/visual-docs-verify*/`；非实现者/非证据作者 designer 对照单据真实业务关系、design-lead 本批设计规格与可迁移通用原则适配独立设计复验（可自跑 DevTools）：是否真正按单据自身关系设计（出库/入库两模式各自字段与卡片形态、模式/状态/时间/货主/仓库/收货方/单号/条目/数量/计量口径的层级与摘要），未照搬发货 C+A 车头/同车 chip/收货方子组/按车次/任务优先级/作业状态/包吨双列，未机械套用库存双层账/两层卡/明细/标签/货主×商品容器/账面核对；信息层级与密度、390/320 可读性与首屏、数量/状态/兜底文案保真、搜索/命中高亮与折叠/筛选/条件带/清除/空错加载/重试/加载更多/列表尾/只读提示、触控/长文本/横溢/遮挡；**公共壳回归作为单独验收项**（原生 navigationBar 标题区、底部四主 Tab 与 NAV-01 图标、中文标签/顺序/选中高亮/安全区/末内容不被遮挡）；明确列出本轮**未重做子视图**（筛选弹层 `doc-sheet`、`detailOpen` 出库单详情、入库单现有详情 `pages/inbound-detail/index` 等）并确认其未回归、与主视图视觉协调性（不协调记为已知边界/后续建议，不扩做）；对“单据页样板潜力/可迁移经验”给评估结论（仅评估、不推广其他页面）；逐项 aligned/acceptable deviation/principle gap；结论 **pass/needs_revision**；实施者/证据作者不给自己签 PASS；独立通过 ≠ 用户采用 ≠ 整体视觉/正式上线。
- **关闭条件/证据指针**：本批由 OPEN→CLOSED（仅本批内部验证与设计复验范围，交外部复核/等待用户采用决定）仅当 WX24-A…F 全部满足：用户选择/范围/单据自身业务关系与两模式明确；设计规格按单据自身关系立论、未照搬发货 C+A/库存结构、两模式字段与卡片形态/状态/数据保真/390×320/验收 checklist 完整；筛选弹层与 `detailOpen` 出库详情、入库单现有详情/跳转、其他页面未视觉重做且不回归；只读无写操作/写请求/业务写入；PA-01/NAV-01/outbound 已采用页/库存页整体采用版不回归；范围隔离与测试/基线 red→green/变异/preflight/build 通过；prototype 分支/worktree/验收副本 pre-state 备份/最小同步/恢复预案/配置与 4336/outbound/库存页保护证据齐全；390×844/320×568 真实 DevTools 证据齐全（两模式首位/底部/切换、搜索/命中/折叠/清除、筛选弹层/chips/removeChip/clearAll/日期校验、两类卡片字段与数据保真、空/错/加载/重试/加载更多/列表尾、筛选弹层与出库详情/入库跳转旧视图回归、PA-01/NAV-01/outbound/库存页回归、内部触控 ≥44/无横溢/无遮挡/底部留白/无 console 错误/只读 GET/无业务写入）；独立 verifier 与独立 designer 通过、findings 关闭；关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-docs-prototype.md` 落盘；六份正式 docs 回填（`P13_WX_SPEC` §21.7、`P13_WX_ACCEPTANCE` §26、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、本节 §31.36）历史只增不改。证据根：`.local/evidence/p13-wx/docs-requirements/report.md`、`visual-docs-*`（设计/实现/集成/DevTools/验证/设计复验）、`closure-visual-docs-prototype.md`、`visual-docs-close/`。**不签正式上线/整体视觉验收/真实微信/真机/HTTPS/用户实际验收；不预先推广或改动 outbound/库存采用页/其他页面/其他模块；收口后等待用户决定是否采用本批单据页正式原型（是否作为单据页视觉样板/是否并入 P13 功能分支）；不并入 P13 主分支、不合并 master/不推送/不发布/不预览重建。**

### 31.37 P13-WX 单据页独立正式原型批关闭（2026-12-22，本批内部验证 + 独立设计复验通过，等待用户采用决定，待外部复核）

- **依据/结论**：用户 2026-12-22 选择「先做单据页独立正式原型」；在发货 C+A（`52b40467`/merge `d0d1a501`）与库存页整体（实际库存主视图 `e0a43aff`/merge `d2aea2ff` + 其余子视图统一 `99df1f43`/merge `97806846`）均已采用并入 P13 HEAD `674cdfcd` 后，本批单据页默认清单主视图（`!detailOpen`，出库单/入库单两模式）按单据自身业务关系以方向「按日归档 · 单据凭证」完成正式原型；不照搬 C+A 车头/同车 chip/收货方子组/按车次/任务优先级/作业状态/计划量包吨双列，不机械套用库存「双层库存账 · 分列核对」/两层账卡/货主×商品容器/按标签找货/账面核对/明细入口；不自动推广其他模块。合同 `P13_WX_SPEC` §21（§21.7.1 收口）/ `P13_WX_ACCEPTANCE` §26 WX-24（§26.1 关闭）/ `DECISION_LOG` P13WX-47→48 / 本节 §31.36→§31.37；设计规格 `.local/evidence/p13-wx/visual-design-research/DOCS_VISUAL_{RELATIONSHIPS,SPEC,DECISIONS}.md`。**本批单据页默认清单主视图正式原型完成；WX24-A…F PASS/CLOSED（仅本批单据页默认清单主视图正式原型范围，等待用户采用决定，待外部复核）。这是单据页默认清单主视图正式原型的验证关闭，不等于用户已决定采用为单据页清单/单据页整体/全小程序视觉样板，不等于整体视觉验收/正式页面发布/正式上线；筛选弹层 `doc-filter-popup`/`doc-sheet`、`detailOpen` 出库单详情、入库单现有详情 `pages/inbound-detail/index` 未重做视觉（旧 chrome、已回归未破坏），不写成已重做/已通过新设计验收；不自动推广；未实拍/未做项不写成通过；上批 R-02 等未关闭项保持原状态。** 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-docs-prototype.md`；收口报告 `.local/evidence/p13-wx/docs-close/close-report.md`；独立报告 `.local/evidence/p13-wx/docs-verify-report.md`（t5）与 `.local/evidence/p13-wx/docs-design-review/review-report.md`（§8 round-2）+ `docs-design-review/round2/report.md`（t9）。
- **团队/档位与 DAG**：团队 `p13-wx-visual-docs`：`registrar`、`design-lead`、`implementer`、`integrator`、`verifier`、`designer` 均显式 `high`（以运行时支持为准；不设 `max`、不继承队长档位）。实际执行：t1 合同 docs `ee13e56a` + t2 design-lead 三份只读规格 → t3 实现 `a6af0188`（7 文件 +2853/−14）→ t4 验收副本最小同步（docs 运行时 4 文件）+ 真实 DevTools r1（55 态/110 PNG、audit 684/684）→ t5 独立功能验证 PASS（对象 `a6af0188`，无 must-fix）与 t6 独立设计复验 r1 `needs_revision`（F-01 high：数量列未贴右成列）→ t8 repair `72b6e868`（仅 `pages/docs/index.wxss` 2+/2−：`.docs-list-v2 .doc-card-qty` 加 `align-items: stretch;`、`.docs-list-v2 .doc-num-row` 加 `width: 100%;`；中间 `403ff4be` 已弃用）→ t10 验收副本仅增量同步 `index.wxss`（`260402e6…` 32367B → `20b7f029…` 32402B）+ 真实 DevTools r2（27 态/54 PNG、audit 251/251；390 全部数量行第二列右缘 363/320 293，同卡差 48→0、入库差 24→0）→ t9 独立设计复验 round2 PASS（对象 `72b6e868`，must-fix 0，F-01 resolved/closed）→ t7 收口 docs-only。实施者/证据作者未给自己签 PASS。
- **提交链/代码 SHA/最终 HEAD**：prototype 分支 `codex/p13-wx-visual-docs` / worktree `.local/p13-wx-visual-docs-work`，基线 P13 `codex/P13-WX` HEAD `674cdfcd166af8eea06d3bdc66a87ccfd5cadc1b`。提交链：`674cdfcd` → `ee13e56ac72bbf4dacf5ebda18229766f800a94d`（t1 合同 docs-only，6 文件 +151/−0，tree `29d02281caeb714dc7015d8f7f7001dac19962c1`）→ `a6af01881680ee4d80abe7da1da82a13ecf37fe6`（t3 实现，`feat(p13-wx): docs visual formal prototype`，父 `ee13e56a`，tree `99c6d4b75ff866a6dc46a80cf177772ee83aa02c`，7 files +2853/−14）→ **`72b6e868b11584064b0bb1457ab06225fb381796`**（t8 修复 F-01，`fix(p13-wx): align docs quantity columns to card edge`，父 `a6af0188`，tree `d6bc2780ab406e30e7b389a5e394c8e2bb352b12`，1 file +2/−2；**最终原型代码 SHA / 代码 HEAD**）→ 收口 docs-only 提交（父 `72b6e868…`；**prototype 最终 HEAD**，完整 40 位见 `.local/evidence/p13-wx/docs-close/close-report.md` 与 `git rev-parse HEAD`；仅六份 docs）。中间 `403ff4be…`（含 tests +2）已 reset/弃用、不采用。**未并入 P13 主分支 `codex/P13-WX`（仍 `674cdfcd…`）或 master（root master 当前 `6c74d98842864de62ea9c999ac13113756898cbd`，系外部并发合并 `codex/review-rectification-r1`（author libin），非本批/未触碰/未 revert）；未推送/合并/上传/发布/预览重建/共享或生产迁移；无 upstream；`72b6e868` 非 P13/master 祖先（exit 1）。** 主 P13 worktree `.local/p13-wx-work` 仍 `674cdfcd…` + 仅既有 ` M apps/miniapp/project.config.json`（SHA-256 `F4285F646D8CCC50B76B09AE01CA7F0EB1531D01619072FA85C7F3E3010EA35E` 未变、未暂存/提交/还原）；prototype clean；root clean。
- **范围/实现**：`git diff --stat 674cdfcd..72b6e868` 仅 7 个 `apps/miniapp` 文件 +2853/−14：`pages/docs/index.js` +8/−5（require `utils/docs-display` + `load()` 中 `applyCardViews` 包裹去重后 cards；其余 handlers/请求/状态机逐字保持）、`index.wxml` +26/−9（根类条件 `{{!detailOpen ? 'docs-list-v2' : ''}}` 仅清单 1 处；卡片内部标题/身份/行数/数量/实发行/卡脚去 ellipsis 重排；命中区/筛选弹层/详情区逐字未动；首行 BOM 去除透明记录）、`index.wxss` +320/−0（仅末尾追加 `.docs-list-v2` 作用域段 + 唯一 `@media(max-width:340px)` 隐藏 v2 空态插图；旧 994 行前缀哈希 `6d698097…f12d` 不变；t8 两行替换在 v2 段内）、新增 `utils/docs-display.js` +48（纯只读 `parseDocQuantity`/`applyCardViews`：仅字符串切片，无 `Number/parseFloat/parseInt/toFixed/Math./reduce`、不读原始包数/克数、不合计/不补零/不去尾零/不四舍五入/不 mutate、无 require/wx/network/storage；解析失败回退原文）、新增 `tests/docs-display.test.cjs` +192（8 项）、`tests/docs-visual.test.cjs` +1932（20 项）、`tests/fixtures/docs-visual-real.json` +327（真实 6 出库+2 入库样例/搜索/回退夹具）。**既有 34 个 `.test.cjs` 零修改**（36 = 34 既有 + 2 新增）。**零改动**：outbound 五文件（js `67dc2a4a…f06b6ca` 18489B、json `a8aa924c…4fee522` 106B、wxml `65ee4c8e…92d496b` 12010B、wxss `383c5d23…25b1789e0` 17327B、helper `5f372e16…55ae6eeeaa` 7515B）、库存四文件+helper（js `68292745…62b0d3` 54227B、json `e1962371…7dc60` 106B、wxml `295a766c…85ae` 31163B、wxss `46f70b38…c2a4` 62302B、helper `9d66424b…0ca58` 6939B）、其他页面、`app.json`/`app.wxss`/`app.js`/`assets`/`config.js`/`project*.json`/`miniprogram_npm`/Vant/`utils/docs-view.js`（`afef7a85…`）/`pages/docs/index.json`（`dec094e3…`）、`apps/api`/`apps/web`/`apps/pda`/`packages/contracts`/DB/迁移/`tests/e2e`/依赖/主题；无新裸色/新库/新字体/新主题/新用户可见文案。PA-01/NAV-01/outbound/库存采用页不回归。**未重做**：筛选弹层、`detailOpen` 出库详情（rootV2=0）、`pages/inbound-detail/index` 旧页——已回归未破坏。
- **设计落地/数据保真**：延续单据自身方向「按日归档 · 单据凭证」，P1 迁移（真实日期归档组头 `group.label`+`group.count` 张 + 一单一卡；6 出库=3 组 4/1/1；同车 `浙B·31268` 仍甲乙两卡；不造车头/同车/收货方子组）、P2 不适用（模式 tabs 仅出库单/入库单两文字+指示条，无计数/阶段轨）、P3 改造迁移（搜索行+筛选入口；仅 `chips.length>0` 浅蓝条件带+白底描边胶囊；结果摘要 16/700；旧弹层旧样）、P4 迁移并强化（原文切片右对齐列：计划/入库/确认入库 18px/700、整单累计实发 15px/700 success、单位 12px、`tabular-nums`、列宽 54/96、固定列网格、保尾零/四位小数/待确认 fallback；F-01 后贴右成列 363/293）、P5 改造迁移（模式×状态×数量口径多编码；状态胶囊圆点+中文+tone；计划与实发分行分色；入库永不显示实发行；不造任务优先级/作业状态/双层账）、P6 迁移（主识车号/货主→第二身份行收货方/仓库+行数右置→数量列→搜索态日期→卡脚单号独立右对齐；320 卡脚自然折行无省略）、P7 迁移（全部新样式 `.docs-list-v2` 限定、69 个顶层选择器全前缀；裸色/字体/渐变 0；仅 var token）。**数据实测（4336 只读）**：出库 6 张 3 组「6 张出库单」，`计划 5包/1.6000吨`、`4包/1.2800吨`、`34包/10.8800吨`、`22包/7.0430吨`、`5包/1.6000吨`+`整单累计实发 5包/1.6000吨`、`9包/2.8800吨`+`整单累计实发 3包/0.9600吨`（实发仅 2 张）；入库 2 张 2 组「2 张入库单」：二号库/待入账/`入库 18包/5.7600吨`/车号 浙C·BX1366，龙山库/已入账/`确认入库 50包/16.0000吨`/车号 浙B·8T206，均无实发/无收货方，不串模式；逐卡与独立 `docs-view` 投影 59 docs state 0 fail、不重算/不编造/不合并。搜索「腈纶」6 卡 27 命中/高亮 27、3 个 `moreText`（3/15/3）、真实 tap 展开 12→13→12 行（卡高 390 344→422→344/320 392→470→392、无新请求）、260ms 防抖实测 ~120ms 不提交/到期一次请求；筛选 4 条件应用→total3/1 组 count3/4 chips 顺序（owner→warehouse→status→dates）货主只显示名称、单移除 warehouse→total4 余 3、清除全部→6/3、非法日期 `dateError`「截止日期须等于或晚于起始日期」拦截无请求；真实空态 total0 按钮 144×44（390 y393–437/320 y233–277 首屏可见）真实 tap 清除；`hasMore=false` 显示「已显示全部 6 张出库单」/「已显示全部 2 张入库单」。旧筛选弹层/`detailOpen` 旧出库详情（rootV2=0、GET order+work-list 200、返回恢复 v2 6 卡）/旧 `inbound-detail`（2 行、返回入库 2 卡）旧 chrome 未改且回归通过。F-01 修复（数量列贴右）与 R-07 注记（研究规格 §B.4.4 参考片段仍旧写法，最终实现/验收副本以含 `align-items: stretch` + `width: 100%` 的 `72b6e868`/`20b7f029…` 为准）详见 `P13_WX_SPEC` §21.7.1。
- **测试/预检/构建原始数字**：**最终代码 `72b6e868`**——t8 自检：定向 14 文件 **235/235**（1035ms）、`apps/miniapp/tests` 显式 36 文件 **436/436**（1398ms，0 fail/0 skipped，exit 0）、`check:preflight` exit 0 **43,391ms**、`build` exit 0 **83,368ms**（Compiled successfully 36.77s）、`git diff --check`/`git show --check` exit 0、变异 **13/13 killed**。t5 独立复跑（对象 `a6af0188`）：新专项 **28/28**（956ms）、显式 36 文件 **436/436**（1463ms）、preflight exit 0 **50.485s**、build exit 0 **148.762s**（Compiled successfully 45.98s）、diff-check 0；基线 red（无 helper 0/2；helper+基线页 11/20 pass 9 fail）→ green；独立变异 **15/15 killed**；45 measure 0 violations；59 docs state 逐卡独立投影 0 fail。t3 自检（`a6af0188`）：定向 235/235（1063ms）、36 文件 436/436（1911ms）、preflight 53,084ms、build 108,448ms（45.89s）、13/13 变异。既有 34 测试零修改、无删除/放宽/retries/fixme/固定 sleep；新增 helper 8 + visual 20 项。t5 对象为 `a6af0188`，`72b6e868` 仅差两行 v2 CSS（WXML/JS/helper/tests 零 diff），未另跑 verifier 全量；最终代码由 t8 自检 + t10 r2 + t9 pass 复核闭合。**未跑**完整 `npm test`、完整/定向 E2E、最终 L3、API/Web/PDA 测试/构建，不写成通过。
- **验收副本/真实 DevTools 两视口证据**：验收副本 `.local/p13-wx-acceptance/project`（AppID `wx539425b4fa0aacac`、base `http://127.0.0.1:4336/api/v1`、设备 `P13-WX 320x568`、SDK 3.18.2、非静态 HTML）仅最小同步 docs 运行时 **4 文件**（t4：`pages/docs/index.{js,wxml,wxss}` + 新增 `utils/docs-display.js`；`index.json`/tests/fixture 不同步），t10 仅增量 `pages/docs/index.wxss`（`260402e6…` 32367B → `20b7f029…` 32402B）；当前与 `72b6e868` 逐字节相等：js 24700B `5810b92a…997fd5`、wxml 20775B `96951e1c…11a39`、wxss 32402B `20b7f029…faaf8b5`、helper 2030B `85d1b9f6…3444e3`。pre-state 备份 `.local/evidence/p13-wx/docs-integration/pre-state/apps/miniapp/pages/docs/`（旧 js `71ea3cd2…` 23846B LF、wxml `7c655f89…` 18902B LF+BOM、wxss `6d698097…` 18550B LF；helper 不存在）；恢复 pre 方法（本轮未恢复、保留新原型供用户查看）：三 pre 文件回拷验收副本 `pages/docs/` → 删除验收副本 `utils/docs-display.js` → 绝对路径 `simulator_refresh` → 核对三文件与 P13 `674cdfcd` docs 一致且其他保护不变（`docs-integration/report.md` §5；不 reset/不清库/不停服）。保留 AppID/base/设备/`project.config.json` `2F3B5A4D…32B65754`/`project.private.config.json` `1827AFB4…09E2D51`/`config.js` `1ED1F0B9…0E90DDE`/`app.json`/`app.js`/`app.wxss`/`utils/docs-view.js` `afef7a85…`/`pages/docs/index.json` `dec094e3…`/8 TabBar PNG/`miniprogram_npm` 466 文件 421,950B/tree `54aa6928…`；outbound 五文件与库存四文件+helper 全等。**4336**：listener PID **34328**（node，启动 2026-12-20 17:41:51）、health HTTP 200 `{code:OK,status:ok,mode:local-development,database:mysql8}` 全程未变，未重启/停服/reset/清库/写业务/未共享或生产迁移。**DevTools 390×844（windowHeight 671/DPR3）/320×568（windowHeight 446/DPR2）**：t4 r1 55 态/110 PNG、audit **684/684**、每视口 20 真实 tap、guard 390 56/320 20 请求全 GET 200/0 写/卸载、console error 0；t10 r2 27 态/54 PNG、audit **251/251**、每视口 11 真实 tap、guard 各 9 全 GET 200/0 写/卸载、console 0；t5 独立 61 state/45 measure/41 raw PNG、45 measure 0 violations、每视口 20 真实 tap 全 ok、guard 各 16 全 GET 200/0 写/卸载、console 0；t9 独立 r2 49 态/98 PNG、418 检查 377 pass/0 fail/41 info、35 真实 tap 全 ok、39+1 滚动 ok、无横溢。关键数字：390 默认出库 6 卡 3 组 `4/1/1`、卡高 `137×4/163×2`、首屏 3 整卡+第 4 卡露头 **67px**、底 scrollTop 564/scrollHeight 1235/末卡 583/list-end 591–621/留白 **50**；320 卡高 `157×4/183×2`、卡脚自然折行 h45（6/6）、首屏 1 整卡+第 2 卡可见 **112px**、底 scrollTop 875/scrollHeight 1321/末卡 392/list-end 400–430/留白 **16**；入库 390 2 整卡/留白 150、320 1 整卡+第 2 卡可见 100px/scrollTop 91/留白 16；tabs 高 45（两 tab 181×44/146×44）、筛选触发 51×44、空态按钮 144×44、chips 命中盒 44/清除全部 64×44、`doc-hit-more` 336×44/266×44、旧弹层 close 44×44/pick 177×44 或 142×44/按钮 176×44 或 141×44、`doc-detail-back` 81×44；旧筛选弹层 390 h456.58(y180.42–637)/320 h400.59(y45.41–446)；四筛选条件带 390 h133(3 行)/320 h177(4 行)；全状态 `scrollWidth=windowWidth`、无关键横溢/遮挡/截断；F-01 最终 390 卡内右缘 363/320 293 全部数量行对齐、同卡差 48→0、入库差 24→0、第一列 196.28/126.28。透明：搜索/picker 用真实绑定 handlers（未 setData），其余真实 tap；既有 Vant 搜索内容 40px 非新增（AD-01）；320 r2 首轮第 15 态后会话过期跳 `/pages/login/index?reason=expired`（4336 health 200、非产品缺陷），integrator 15:51:49 既有流程重登、15:52:12 恢复释放，designer 重拍完整 320（24 态）；凭据/token/session 未输出/未落盘；首轮未绑定 CUA 图归档 `docs-design-review/round2/archive-attempt1-win/`；行尾/BOM：prototype js/wxml/wxss CRLF（wxml 首行 BOM 去除），验收副本 raw 复制（normalized oid=commit blob），helper LF；root `master` `6c74d988…` 系外部并发合并（author libin），非本批/未触碰/未 revert。结束时验收副本：**390×844 / `pages/docs/index` 顶部 / 默认出库单清单 6 卡 3 组（4/1/1）「6 张出库单」/ scrollTop 0 / 无搜索·筛选·弹层·详情残留 / 已登录 / guard 已卸载**；保留新单据原型与已采用 outbound/库存页运行时。**未实拍/限制**：真实数据 `hasMore=false` 无「加载更多」/`loadingMore` 真实路径（`loadMore()` no-op，单测覆盖）；loading/首屏错误/行内错误/重试/禁用未安全触发、未 INJECTED（仅单测覆盖）；超长值未注入；默认清单沿用基线无醒目只读声明（详情旧页保留）；raw 截图部分为模拟器缩放输出（390 301×650/320 365×648）；designer R-03 computedStyle 未独立复跑（rect+截图+t10 computed 旁证闭合 F-01）；独立搜索主命中流「腈纶」（t4/t5 覆盖收货方/单号）。均不写成实测通过。
- **独立结论/残余/未做**：t5 PASS 无 must-fix（blocker/high/medium/low must-fix 0），残余 O-01 low（既有 Vant 搜索内容 40px）+ O-02…O-08 info；报告 `.local/evidence/p13-wx/docs-verify-report.md` + `docs-verify/`（511 文件）。t6 r1 needs_revision（F-01 high）；t9 round-2 **Verdict=pass，must-fix 0（blocker/high/medium 0），F-01 resolved/closed**，保留 AD-01/02/03 low（既有 Vant 搜索 40px；卡高 390 137/163、320 157/183 在 ±3 容差；320 四筛选态带高 177/结果顶部 278/首屏仅露第 1 卡上部，滚到底留白 16 无遮挡）与 OBS-01（390 第 4 卡露头 67 vs 预算 74）/R-01…R-08 info；**足以作为「单据页清单主视图」视觉样板候选，不直接推广单据页其他子视图/我的等模块**；t5/t9 不互相替代，不签设计定稿/全小程序视觉/真机/真实微信/HTTPS/用户采用。报告 `docs-design-review/review-report.md`（§8 round-2）+ `round2/report.md` + `round2/`（49 态/98 PNG/418 检查/alignment-check）。**未重做**：筛选弹层 `doc-sheet`、`detailOpen` 出库单详情、`pages/inbound-detail/index` 入库详情旧页——旧 chrome 未改且回归通过；与 v2 列表视觉统一需后续另批。
- **关闭条件/证据指针**：WX24-A…F 全部满足：A 用户选择/范围/单据自身关系与两模式；B 设计规格/原则迁移/各状态/字段数据/390×320/验收 checklist（DOCS_VISUAL_* + t9 pass，F-01 经 t8/t10/t9 关闭）；C 实现/范围隔离/既有测试不变量/PA-01/NAV-01/outbound/库存采用页/筛选弹层/详情不回归 + 测试/preflight/build（t3+t8+t5）；D 验收副本快照/最小同步/恢复/配置/4336 保护 + 真实 DevTools 两视口实跑（t4+t10+t5+t9）；E 独立 verifier PASS（对象 `a6af0188`）+ 独立 designer round-2 pass（对象 `72b6e868`），F-01 closed；F 关闭证据 `.local/evidence/p13-wx/s2-review/closure-visual-docs-prototype.md`、收口报告 `.local/evidence/p13-wx/docs-close/close-report.md`、`s2-review/README.md` 最新状态追加与六份 docs 回填（`P13_WX_SPEC` §21.7.1、`P13_WX_ACCEPTANCE` §26/§26.1、`DECISION_LOG` P13WX-48、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、本节 §31.37）历史只增不改。证据根：`.local/evidence/p13-wx/docs-{requirements,impl,integration,devtools,verify,verify-report,design-review,close}`、`visual-design-research/DOCS_VISUAL_*`、`s2-review/closure-visual-docs-prototype.md`。**不签正式上线/全小程序或单据页整体视觉采用/真实微信/真机/HTTPS/D6/用户实际验收/最终 L3；不预先推广或改动 outbound/库存采用页/其他页面/其他模块；收口后等待用户决定是否采用本批单据页默认清单主视图正式原型（作为「单据页清单主视图」视觉样板或单据页整体；是否/何时统一未重做的筛选弹层/`detailOpen` 详情/入库单现有详情；是否/怎样推广我的等；是否接受 t5 O-01…O-08、t9 AD-01/02/03、OBS-01/R-01…R-08；是否/何时并入 P13 功能分支须另行确认）；在用户明确决定前不并入 P13 主分支、不合并 master、不推送、不发布、不预览重建、不共享生产迁移、不跑完整 test/E2E/最终 L3；不自动推广其他模块；R-02 等上批未关闭项保持原状态。**

### 31.38 单据页清单主视图视觉样板用户确认与并入 P13 功能分支（2026-12-22，仅单据清单主视图；非 master）

- **用户确认（2026-12-22，选项）**：① 单据页默认清单主视图正式原型（代码 72b6e868…，prototype 最终 HEAD 50ef2e2e…）作为**「单据页清单主视图」视觉样板**（方向「按日归档 · 单据凭证」）；② **接受全部保留项**（AD-01/02/03、OBS-01、R-01…R-08、O-01…O-08）；③ 下一步优先**先统一单据页旧子视图：筛选弹层 doc-sheet / detailOpen 出库详情 / inbound-detail 入库单详情**（同一单据视觉语言，另立后续批次）。
- **并入执行/结果**：`.local/p13-wx-work`（codex/P13-WX）`git merge --no-ff codex/p13-wx-visual-docs` → merge commit `c2d67f602d3bbe87d01715c4c5b6c72f82c6e8e7`（parents 674cdfcd… + 50ef2e2e…；tree b4660018… 同 prototype 最终 HEAD）；代码仍 72b6e868…；无新代码/测试改动；prototype 分支保持 50ef2e2e、验收副本保留 72b6e868 docs 运行时四文件；用户本地 project.config.json 未动（f4285f64…0ea35e）；主 P13 docs-only 采纳记录提交跟随 merge；**未合并 master（root master 当前 6c74d988 外部并发合并、非本批、未触碰）、未 push、未发布/上传/预览重建**。
- **验证沿用**：t5 PASS（a6af0188；无 must-fix；定向235/235、显式36文件436/436、preflight50.485s、build148.762s、独立变异15/15、逐卡重建0fail、保护29文件全等）；t6 r1 needs_revision F-01 → t8 修复72b6e868（docs wxss 2+/2−）→ t10 r2 audit251/251（390右缘全363/320全293、同卡差48→0、入库差24→0）→ t9 r2 PASS（must-fix0，F-01 closed；49态/98PNG、checks 418项377pass/0fail/41info）；t8最终tree自检235/235、436/436、preflight43.391s、build83.368s、变异13/13；中间403ff4be弃用；会话过期已透明记录并恢复、designer重拍完整320；并入后同 tree 仅轻量只读抽查（不重跑完整 L2/L3，不重复消耗测试预算）。
- **边界**：仅单据页默认清单主视图视觉样板；非整个单据页/全小程序视觉验收；筛选弹层/detailOpen出库详情/inbound-detail旧chrome未重做、后续先行统一；不推广我的等；AD/残余为用户接受的已知项；R-02 仍 OPEN；真机/真实微信/HTTPS/D6、完整 E2E、最终 L3 未做。证据 `.local/evidence/p13-wx/docs-close/adoption-record.md`、`s2-review/closure-visual-docs-prototype.md` §12。

# API 清单（由后端共享校验契约生成）

执行 `npm run openapi` 重新生成；完整输入/输出 schema 见 openapi.json。

| 方法 | 路径 | 客户端 | 说明 |
|---|---|---|---|
| GET | /api/v1/messages | web | 系统通知分页及活动未读数 |
| GET | /api/v1/messages/unread-count | web | 全局活动未读数 |
| POST | /api/v1/messages/{id}/read | web | 幂等标记已读；不存在返回404 |
| POST | /api/v1/messages/read-all | web | 全部活动消息幂等已读 |
| GET | /api/v1/me | web | 本人资料与当前会话期限 |
| PUT | /api/v1/me/profile | web | 修改本人显示名 |
| POST | /api/v1/me/password | web | 验证原密码，同事务改密并撤销本人全部渠道会话；新密码UTF-8为12–72字节且含字母数字 |
| GET | /api/v1/me/sessions | web | 本人的有效登录会话 |
| DELETE | /api/v1/me/sessions/{id} | web | 撤销本人指定会话；当前会话撤销等同退出 |
| POST | /api/v1/me/logout | web | 退出当前网页会话 |
| GET | /api/v1/accounts | web | 账号列表（仅管理员）：用户名、显示名、角色、停用时间、最近登录、小程序绑定状态；不返回 OpenID |
| POST | /api/v1/accounts | web | 创建账号（仅管理员）：默认仓管员；用户名唯一，密码 12–72 字节且含字母数字 |
| PATCH | /api/v1/accounts/{username} | web | 调整账号角色（仅管理员）：不能降级最后一个启用管理员 |
| POST | /api/v1/accounts/{username}/disable | web | 停用账号（仅管理员）：不能停用自己或最后一个启用管理员；停用即撤销全部会话 |
| POST | /api/v1/accounts/{username}/enable | web | 启用账号（仅管理员）：启用后须重新登录 |
| POST | /api/v1/accounts/{username}/reset-password | web | 重置账号密码（仅管理员）：改密、撤销该账号全部会话并解绑小程序 |
| POST | /api/v1/accounts/{username}/unbind-wechat | web | 解绑账号微信（仅管理员）：撤销绑定与小程序会话，保留 Web/PDA 会话 |
| POST | /api/v1/miniapp/login | 公开 | 小程序静默登录：code 换 OpenID 后按 active 绑定签发 8h 会话；未绑定 409 MINIAPP_BIND_REQUIRED |
| POST | /api/v1/miniapp/bind | 公开 | 小程序首次绑定/重新绑定：用户名+密码+code，绑定成功签发 8h 会话；冲突 409 不覆盖 |
| POST | /api/v1/miniapp/unbind | miniapp | 小程序本人解绑：撤销绑定与全部小程序会话，不影响 Web/PDA |
| POST | /api/v1/maintenance/restores | web | 确认后预备份、专用账号隔离恢复，失败保留证据，不覆盖当前库 |
| GET | /api/v1/maintenance/restores/{id} | web | 恢复阶段、安全日志及逐项核验报告 |
| POST | /api/v1/maintenance/backups | web | 持久化异步真实备份任务；同键重试复用，不同键并发拒绝；HTTP不可指定路径或连接 |
| GET | /api/v1/maintenance/jobs | web | 维护任务状态、耗时与操作人；不暴露命令/路径/凭证 |
| GET | /api/v1/maintenance/artifacts | web | 当前可下载产物分页；大小、SHA、时间与保留类型 |
| GET | /api/v1/maintenance/artifacts/{id}/download | web | 校验文件归属、大小及SHA后下载；篡改拒绝 |
| POST | /api/v1/maintenance/retention | web | 保留近30日全部及近12个上海自然月各最新产物；只清已登记超期文件 |
| GET | /api/v1/maintenance/health | web | 真实数据库ping、磁盘剩余、最近备份；HTTP24h未采集明确不支持；认证断连503 |
| GET | /api/v1/web/dashboard | web | 工作台八区块；只读一致性快照、报表收发口径、30秒缓存及写后失效 |
| GET | /api/v1/web/analysis | web | 数据看板聚合；单次只读快照、30秒按日期范围和口径缓存 |
| POST | /api/v1/stock/peek | web | 本页最多200个仓品，一条只读SQL取各自最近3条有效库存流水 |
| GET | /api/v1/stock/movements | web | 库存流水只读分页；仓库/商品精确过滤，排除软删和非库存商品；P20（N05）：evidence 链接补 owner 与精确 owner/warehouse/product 参数（旧 warehouseCode/ownerCode 别名保留） |
| GET | /api/v1/web/stock/overview | web | 库存概览：同一只读快照返回总库存/待发/可发/库龄 KPI、每仓汇总与 Top 2 商品、最近 6 条变动、负库存/计划缺口/待确认提示；P20（N01）：库龄按仓库+货主+商品隔离，最近流水 evidence 补 owner 与精确参数 |
| GET | /api/v1/web/stock/warehouses/{code} | web | 仓库库存详情：全仓 KPI/商品×货主行/当前页合计/库龄/最近变动（只读同快照）；P20（N01/N05）：库龄按仓库+货主+商品隔离；查询支持精确 productCode 与模糊 product 并存，最近流水应用商品筛选，evidence 链接补 owner 与精确参数 |
| GET | /api/v1/web/stock/products/{code} | web | 商品库存详情：跨仓分布/件重桶明细/待发明细/最近流水（只读同快照，仅实桶）；P20（N01）：库龄按仓库+货主+商品隔离 |
| GET | /api/v1/stock/as-of | web | 按业务日期截止库存：effective_date<=截止日 23:59:59.999，只算已入账流水；P17 组合筛选（货主/仓库/型号多选、关键词、层、包吨范围、仅负库存、汇总视角、页签）；P19 新增精确 productCodes(≤200)/精确组合 cells(≤200，货主+仓库+商品，返回 cellsMeta 分类)/综合搜索 searchText+searchField+searchExact（NFKC/大小写/分组，受字段权限）/from 来源与 batchWarning（批次/等级/实桶/单层转整款提示）；range 用业务名称/型号/允许的业务编码（不回显内部 code）；basis=auto 命中关账期末快照时优先读快照（vN），否则按流水重算并标「非关账原件」；R1-F03：basisReason=snapshot|no_snapshot|layer_scope|manual_recalc；layer=all 时 auto/close 才可读合并关账快照；单层（aggregate|bucket）在 auto 下必须按流水重算并标 basis=recalc、basisReason=layer_scope（禁止用合并快照当分层、禁止缺依据返回 0）；单层显式 basis=close → 422 STOCK_AS_OF_CLOSE_LAYER_UNSUPPORTED（data.reason=close_layer_unsupported、含 layer/basis/actions=[basis:recalc,layer:all]，零数据）；旧库不支持分层 → 422 STOCK_AS_OF_LAYER_UNSUPPORTED；服务端分页，totals/warehouseTotals/summary 为全筛选结果；versionToken v2 覆盖全量明细与有效导出字段配置（含 basisReason），过期/任一明细或字段配置变化 409 STOCK_AS_OF_STALE；待确认清单不计入合计、不导出；P20（N08，P20-24 澄清）：as-of cells 仅支持 owner+warehouse+product 精确组合（对象形式仅此三字段），携带 inventoryLayer/batchNo/grade/pieceWeightGrams 等扩展维度、未知额外键、格式/长度/超限/跨字段矛盾或未知/不可库存主数据 → 422 STOCK_AS_OF_CELLS_INVALID（无部分行）；cellsMeta：absentCells=合法库存主数据身份但当前库存数据集无该身份（无聚合/桶库存行）、noBalanceCells=身份存在但截止日无余额、outOfScopeCells=身份存在且有基础行/余额但被当前筛选/权限/层/日期范围/关账口径排除（有余额也不得计入 noBalanceCells） |
| GET | /api/v1/stock/as-of/export-preview | web | P19 截止库存导出预览（只读、不生成文件、不写审计）：返回布局/文件名/行数/货主数/仓库数/商品数/货主明细/有效范围/口径/basisReason/versionToken/上海生成时刻；R1-F03：与查询共用三来源×三层判定，单层自动重算在 range/口径标注「单层按流水重算」；单层 close → 422 STOCK_AS_OF_CLOSE_LAYER_UNSUPPORTED；新增服务端全量分组三工作表预览 previews（对账汇总/商品汇总/分仓明细：每表前 5 行+分组总数+合计行，含第 201 行同款，不依赖前端 200 行）；带 versionToken 也校验 409；>5 货主给 bulkNotice；单家预览仅本次下载；非法 cells 422；P20（N08，P20-24 澄清）：as-of cells 仅 owner+warehouse+product 精确组合（旧三元组兼容），携带扩展维度/未知额外键/未知或不可库存主数据 → 422 STOCK_AS_OF_CELLS_INVALID |
| GET | /api/v1/stock/as-of/export | web | 导出处库存 XLSX/CSV：同一筛选全部行（忽略分页）+ 合计；layout=reconciliation 默认三工作表（对账汇总/商品汇总/分仓明细，每表注明截止日与有效范围、业务编码文本/包数整数/吨数四位；P19 冻结表头第 8 行、长名称/型号换行与行高、表头/合计加粗+底纹；静态值无公式/无表对象/无仓库块），layout=legacy 保留旧 8 列单表（表头第 1 行冻结）；CSV 固定 8 列明细+合计；单货主先过滤再生成；R1-F03：与查询同源同口径，单层自动重算在范围/口径/文件说明标注「单层按流水重算；关账记录仅保存合并库存，非关账原件」，单层 close 422；versionToken 不一致 409 STOCK_AS_OF_STALE；非法 cells 422；超限 422；不含内部编码/UUID；P20（N08，P20-24 澄清）：as-of cells 仅 owner+warehouse+product 精确组合（旧三元组兼容），携带扩展维度/未知额外键/未知或不可库存主数据 → 422 STOCK_AS_OF_CELLS_INVALID |
| GET | /api/v1/stock/as-of/model-options | web | P19 截止型号候选（只读）：按截止日（默认上海今天，未来 422）/货主/仓库/层/basis 返回实际有记录商品（含仅待确认并标注 pendingOnly）；字段含型号/品名/业务编码（受字段权限）/包/吨/仓库数/货主；与关账快照/按流水重算同源同快照；R1-F03：返回 basisReason；单层 auto 按流水重算（layer_scope），单层 close → 422 STOCK_AS_OF_CLOSE_LAYER_UNSUPPORTED，不落假候选；关键词与综合搜索共用归一化/字段权限；分页 pageSize≤200；选择后按精确 productCodes 查询截止 |
| GET | /api/v1/stock/buckets | web-miniapp | 件重桶只读列表（is_shadow=0）：仓/货主/商品/批号/等级/具体件重与件数、折重；无批号/无等级按空值展示；P25 可选 rowScope 为单查询参数（值为 URL 编码后的严格 JSON 对象字符串，非嵌套对象），按当前行精确范围过滤，total/summary/分页/排序同范围 |
| POST | /api/v1/stock/bucket-adjustments | web | 桶级手工调整：只调已有实桶件数，货主为桶键必需定位项；不跨货主/不新建桶键/不写聚合层 |
| GET | /api/v1/stock/bucket-switch/cells | web | 可切 live 聚合库存列表（del=0）：expected 包/克重、可重建提示、切换运行与盘点暂停状态 |
| POST | /api/v1/stock/bucket-switch/preview | web | 切换只读预检：expected、aggregate 水位、候选桶键、对账差额与阻断原因；不写库 |
| POST | /api/v1/stock/bucket-switch/runs | web | 创建影子切换运行：只写 run 与 is_shadow=1 影子桶；不写流水、不改聚合、零删除 |
| GET | /api/v1/stock/bucket-switch/runs | web | 切换运行列表：影子期/已提升/已中止/已被接管，含影子合计 |
| GET | /api/v1/stock/bucket-switch/runs/{id} | web | 切换运行详情：run、影子桶行与审计事件（不含 UUID 展示字段） |
| POST | /api/v1/stock/bucket-switch/runs/{id}/reconcile | web | 切换只读对账：当前 cell、水位、影子合计与可提升阻断原因 |
| POST | /api/v1/stock/bucket-switch/runs/{id}/promote | web | 提升切换：成对 stock.bucket_switch 流水、聚合 cell 置 0、影子转实桶；失败零库存写入并中止 |
| POST | /api/v1/stock/bucket-switch/runs/{id}/abort | web | 中止切换：只改状态并留审计；影子桶保留、库存零变化 |
| POST | /api/v1/stock/bucket-switch/runs/{id}/retry | web | 接管/重开切换：旧 run 置 superseded，新 run 重算 expected/水位并原地复用影子桶 |
| GET | /api/v1/accounting-periods | web | 会计期间列表：当前月与最近月份状态、关账版本、待入账（阻断）与余量待提（提示）计数 |
| GET | /api/v1/accounting-periods/current | web | 上海当前月的期间状态、unposted/carryover 明细与快照摘要 |
| GET | /api/v1/accounting-periods/{period} | web | 单月状态、unposted 四类明细、carryover 提示与全部关账快照版本摘要 |
| POST | /api/v1/accounting-periods/{period}/close | web | 关账：仅 unposted.total>0 返回 422 分类明细；carryover 只提示不阻断；成功生成按仓/货主/商品包吨快照与审计 |
| POST | /api/v1/accounting-periods/{period}/reopen | web | 重开：原因必填且二次确认；保留历史快照与版本（重述证据），写 open 与审计 |
| GET | /api/v1/statements | web | 货主月单列表：按业务月/货主/版本状态筛选；停用货主历史月单显式查询仍可返回 |
| GET | /api/v1/statements/coverage | web | 对账单覆盖只读概览：启用货主数、本月有收发货主、已生成/待生成/最新零行月单；无月单不等于无收发，不生成、不写库 |
| GET | /api/v1/statements/{id} | web | 月单版本详情：头、合计、参考期初/期末、事实/更正行、差额区与版本链 |
| POST | /api/v1/statements/generate | web | 生成原版/更正版月单：单货主、货主列表或本月有数据货主；更正版必须有原因且与上一版有差异 |
| POST | /api/v1/statements/{id}/print | web | 按该版本存储快照重印并记打印审计；不重算、不联当前主数据、不改月单 |
| GET | /api/v1/print/settings | web | 管理员读取打印设置：工作台 HTTPS 地址、超时、默认份数、密钥已配置布尔状态与最近四类检查摘要；不返回内部导出地址、Token 或只读账号 |
| PUT | /api/v1/print/settings | web | 管理员更新工作台 HTTPS 地址、超时、默认份数、降级开关并写脱敏审计；不接受 Token、内部导出地址、只读账号 |
| POST | /api/v1/print/settings/test | web | 连接检查分开返回四类结果（WMS→积木、积木→只读数据源、浏览器→工作台、中文字段目录）；不创建正式打印任务 |
| GET | /api/v1/print/buttons | web | 13 个打印入口注册表：中文用途、动作、目标类型、可用状态与已启用模板数；不返回预留计费入口 |
| GET | /api/v1/print/catalog | web | 数据与字段说明：按入库、本次出库、月度对账、报表模板导出、公共信息分组的中文字段目录；不展示内部数据集代号/snapshot key/UUID/货主编码 |
| GET | /api/v1/print/templates | web | 按入口/货主读取模板；业务视图仅启用已发布模板，管理员 manage 视图含停用模板；不返回内部连接地址或 Token |
| POST | /api/v1/print/templates/validate | web | 管理员检查并预览模板：目标数值 reportId 存在、中文字段、格式、纸张、图片依赖；无发布、无正式任务 |
| POST | /api/v1/print/templates | web | 管理员保存停用模板；用途必须在 13 入口注册表内，货主显式选择或明确通用；写脱敏审计 |
| PUT | /api/v1/print/templates/{id} | web | 管理员编辑未发布模板或停用/启用已发布模板；已发布模板绑定字段不可原地修改（返回中文 409） |
| POST | /api/v1/print/templates/{id}/publish | web | 管理员检查通过后发布版本：冻结 reportId、数据合同版本、格式/纸张、模板指纹、图片依赖 hash 并启用；已发布模板不原地改版 |
| POST | /api/v1/print/jobs | web | 创建打印任务（document_print/report_template_export/statement_reprint；预留计费类型拒绝）；必须带幂等键；1–2 张单据 PDF 同步返回文件（200 + X-Print-Job-Id），其余 202 返回 jobId；先落任务/子项/快照/审计 |
| GET | /api/v1/print/jobs | web | 打印记录：按任务（默认）或按单据聚合两视图；admin 查看全部，operator 仅本人任务；支持类型/状态/格式/货主/关键字筛选 |
| GET | /api/v1/print/jobs/{id} | web | 打印任务详情：中文总状态、子项进度、失败原因、文件过期时间；按角色过滤可见记录 |
| GET | /api/v1/print/jobs/{id}/file | web | 下载未过期的成功文件；读取原件不重算；校验权限、类型签名与过期；过期返回中文「文件已过期」 |
| POST | /api/v1/print/jobs/{id}/retry | web | 只重试失败子项：复用原任务、原快照与原模板发布版本，写新 attempt；成功项不重复生成，不计补打；202 返回 jobId |
| POST | /api/v1/print/jobs/{id}/reprints | web | 补打：新建关联任务（parent_job_id），原因必填，复用原业务快照/别名/模板发布版本；单据 1–2 张同步返回文件，其余 202 返回 jobId |
| POST | /api/v1/print/jobs/{id}/cancel | web | 请求停止后续子项（cancel_requested），当前积木请求完成后停止，已生成项保留可下载 |
| GET | /api/v1/print/aliases | web | 按货主/对象类型读取打印别名；同一货主同一对象唯一记录 |
| POST | /api/v1/print/aliases | web | 管理员新增打印别名；同一货主同一对象已存在时返回中文 409；写审计 |
| PUT | /api/v1/print/aliases | web | 管理员编辑/启停已有打印别名；同一货主同一对象不新增第二行；写审计 |
| POST | /api/v1/print/aliases/import/preview | web | 管理员全表校验别名导入：返回行号与中文问题，不写生效别名；返回预览指纹与一次性令牌 |
| POST | /api/v1/print/aliases/import/commit | web | 管理员带预览指纹一次性提交：整批原子写入并审计；指纹失效/过期/已使用返回中文原因，失败整版不生效 |
| GET | /api/v1/print/aliases/template | web | 下载打印别名导入模板（XLSX） |
| GET | /api/v1/billing/settings | web | 读取货主计费设置聚合（默认/优先仓/协议/价格/规则/附加费/开线基线摘要） |
| PUT | /api/v1/billing/settings/owners/{ownerCode} | web | 保存货主默认与收费仓优先顺序（admin，revision CAS，审计） |
| PUT | /api/v1/billing/settings/owners/{ownerCode}/warehouses/{warehouseCode}/months/{month} | web | 设置货主仓月计费方式 ton_day/package（admin，revision CAS，审计） |
| GET | /api/v1/billing/price-versions | web | 列出费率版本（只读） |
| POST | /api/v1/billing/price-versions | web | 新增费率版本（admin，零价须依据，重叠拒绝，幂等） |
| PUT | /api/v1/billing/price-versions/{id} | web | 启用/停用费率版本；金额/范围/有效期不可原地修改（admin） |
| GET | /api/v1/billing/package-agreements | web | 列出包库协议（只读） |
| POST | /api/v1/billing/package-agreements | web | 新增包库协议（admin，同仓生效覆盖月不重叠，幂等） |
| PUT | /api/v1/billing/package-agreements/{id} | web | 修改或停用包库协议；已被账单引用不得改商业字段（admin） |
| GET | /api/v1/billing/surcharge-items | web | 列出附加费档案及适用价格（只读） |
| POST | /api/v1/billing/surcharge-items | web | 新增附加费档案及价格版本（admin，幂等） |
| PUT | /api/v1/billing/surcharge-items/{id} | web | 修改/停用附加费档案并追加新有效期价格（admin） |
| GET | /api/v1/billing/change-log | web | 计费设置与档案变更记录（中文动作/摘要，operator 可读） |
| GET | /api/v1/billing/opening-baselines | web | 列出货主仓开账基线版本、行明细与系统账面参考核对 |
| GET | /api/v1/billing/opening-baselines/reference | web | 只读读取系统账面库存作为基线草稿参考（不确认、不写库存） |
| POST | /api/v1/billing/opening-baselines | web | 新建受控开账基线草稿（admin，首日不早于 2027-01-01，幂等） |
| PUT | /api/v1/billing/opening-baselines/{id} | web | 编辑开账基线草稿（admin，revision CAS） |
| POST | /api/v1/billing/opening-baselines/{id}/confirm | web | 确认受控开账基线（admin，二次确认，差异须说明，确认后不可变） |
| POST | /api/v1/billing/opening-baselines/{id}/replace | web | 替换未使用的已确认基线（admin，新版本草稿，原因必填） |
| GET | /api/v1/billing/fee-events | web | 费用事件分页/状态/日期/归属月筛选（全部/待定价/待入账/已转下期/已入账） |
| GET | /api/v1/billing/fee-events/{id} | web | 费用事件详情与转期链 |
| POST | /api/v1/billing/fee-events | web | 登记费用事件（admin/operator；待定价 receivable=null，来源/独立同一 API，幂等） |
| PATCH | /api/v1/billing/fee-events/{id} | web | 编辑未入账事件；operator 禁改计价/归属/补价/转期（403），admin 可 |
| POST | /api/v1/billing/fee-events/{id}/price | web | 待定价补价（admin，version CAS，幂等，审计） |
| POST | /api/v1/billing/fee-events/{id}/transfer | web | 转期到更晚归属月（admin，原因必填，发生日不变，幂等） |
| GET | /api/v1/billing/container-charges | web | 实时归集柜费计费单元：参与趟次/仓、柜型异常、收费仓、价格、占用 |
| POST | /api/v1/billing/container-charges/{id}/assign-warehouse | web | 临时指定柜费收费仓（admin，仅未占用且实际参与仓，幂等） |
| POST | /api/v1/billing/settlement/preview | web | 只读试算（两版对比、舍入/差额、异常定位、基线覆盖、previewDigest；不占源） |
| POST | /api/v1/billing/invoices/confirm | web | 确认出账（admin，事务重算+digest+唯一占用，分仓/合并，幂等） |
| GET | /api/v1/billing/invoices | web | 费用单版本列表（当前/历史/原版/更正版筛选，分页） |
| GET | /api/v1/billing/invoices/{id} | web | 费用单版本详情（内部冻结快照、版本链、来源、审计摘要） |
| GET | /api/v1/billing/invoices/{id}/preview | web | 公开预览：仅返回冻结 public_snapshot_json 白名单，不含内部备注/内部 ID |
| POST | /api/v1/billing/invoices/{id}/correct | web | 原期更正生成新版本并迁移占用（admin，expectedCurrentVersionId，幂等） |
| GET | /api/v1/billing/invoices/{id}/export.xlsx | web | 导出公式核对 Excel（ExcelJS 直出受控模板、冻结缓存不重算、审计、同版本等价；失败中文） |
| GET | /api/v1/outbound/{id}/bucket-options | any | 按件重行返回只读实桶候选（当前仓库/货主/商品/行批号等级、is_shadow=0、pieces>0），Web 与 pda/miniapp 在线渠道同口径；不写表、不锁库存、不新增离线选桶 |
| GET | /api/v1/outbound/{id}/shipments | web | 本单全部发货记录、待发与结单信息 |
| POST | /api/v1/outbound/{id}/shipments | web | 确认本次实发；可选 containerNo 只保存本次确认趟的实际柜号（未传保持、null/空清空、非空覆盖；旧库非空 409）；发满自动结单，否则部分发货；库存、发货记录和审计同事务 |
| POST | /api/v1/outbound/{id}/complete | web | 所有明细待发为零时完成发货 |
| POST | /api/v1/outbound/{id}/short-close | web | 记录剩余数量与原因并短关；不变库存 |
| PATCH | /api/v1/outbound/{id}/plan | web | 计划中或部分发货时修改现有计划行；已发记录不变 |
| GET | /api/v1/outbound/{id}/scan-candidates | web | 本单选中行商品的有效候选（仅当前货主当前已发布目录已映射且目标有效的条码），片段至少四位；同品多行需带 lineId，未映射不再人工归行 |
| POST | /api/v1/outbound/{id}/scan-candidates/check | web | 批量候选校验：每批至多 100 条，逐条返回可计入性与原因（未映射/歧义/目标失效/跨货主不成功），不写库；同品多行需带 lineId |
| GET | /api/v1/outbound/{id}/scan-summary | web | 未撤销清点记录的计划、已录、差额及商品汇总；待核对事实单列 pendingReview 且不计入 recorded |
| POST | /api/v1/outbound/{id}/scan-records | web | 按当前货主当前目录有效映射与本单选中有效计划行计入清点记录，不扣库存；未映射/歧义/错商品/跨货主/同品多行缺 lineId 拒绝 |
| POST | /api/v1/outbound/{id}/scan-records/batch | web | 逐条独立提交，允许同批多商品与部分成功 |
| DELETE | /api/v1/outbound/{id}/scan-records/{recordId} | web | 仅未确认时撤销；保留原始证据 |
| GET | /api/v1/outbound/{id}/review-marks | web | P24 待核对列表（按单据，默认 pending）：返回 markId/subjectKind/subjectId/barcode/reasonCode/reasonText/note/status/subjectActive/actions；只读 |
| POST | /api/v1/outbound/{id}/review-marks/{markId}/close | web | P24 手动处理待核对标记（Web operator/admin）：status=resolved|dismissed + note；subject 仍 active 时 409 拒绝；状态与 catalog.review 审计同事务 |
| GET | /api/v1/catalog/review-marks | web | P24 待核对列表（按货主/状态，默认 pending）：供 Web 待核对队列；只读 |
| GET | /api/v1/outbound/{id}/work-list | any | 读取当前作业清单：有效项、撤回/替换项与变更历史；加性 confirmed（同趟+同原行+唯一作业版本的有效确认实发，不匹配为 null）与 context（当前活动趟/最新作业次）；订单/会话辨识字段含仓库名称、车号、趟车号；三端共用，不扣库存 |
| GET | /api/v1/outbound/{id}/work-sessions/{sessionId} | any | 按作业次读取清单快照（重开核对） |
| POST | /api/v1/outbound/{id}/work-sessions | any | 新建或继续本次作业清单；newAttempt=true 结束当前次并开下一作业次；写前先按原 actor+scope+Idempotency-Key 重放（同键同正文返回原结果，同键不同正文 409 IDEMPOTENCY_CONFLICT 且 data=null）；无原记录才校验可选原趟 guard（expectedTripId+expectedTripVehicleNo 成对），不匹配 409 WORK_TRIP_CHANGED 且 data.idempotencyChecked=true（零写入），不带则旧调用兼容 |
| POST | /api/v1/outbound/{id}/work-sessions/{sessionId}/items | any | 登记一个作业项（条码或具体件重+件数）；仅无条码 select 可带实际桶 bucket 并由服务端按 D3 重验写入实际来源；同 clientKey 不同正文 409 CLIENT_KEY_CONFLICT；重传原扫码 UUID 不复活；写前先按原幂等键重放/核对（同键同正文返回原结果，同键不同正文 409 IDEMPOTENCY_CONFLICT），无原记录才校验请求体顶层可选原趟 guard（expectedTripId+expectedTripVehicleNo 成对），不匹配 409 WORK_TRIP_CHANGED 且 data.idempotencyChecked=true、不写作业项 |
| DELETE | /api/v1/outbound/{id}/work-sessions/{sessionId}/items/{itemId} | any | 撤回作业项并保留痕迹；链接的扫码记录同时写撤回人/时间；查询参数可选原趟 guard（expectedTripId+expectedTripVehicleNo 成对）；写前先按原幂等键重放/核对（同键同正文返回原结果，同键不同正文 409 IDEMPOTENCY_CONFLICT），无原记录才校验 guard，不匹配 409 WORK_TRIP_CHANGED 且 data.idempotencyChecked=true |
| POST | /api/v1/outbound/{id}/work-sessions/{sessionId}/items/{itemId}/replace | any | 换包：同一事务撤回原项并加入新项，保留替换关系；写前先按原幂等键重放/核对（同键同正文返回原结果，同键不同正文 409 IDEMPOTENCY_CONFLICT），无原记录才校验请求体顶层可选原趟 guard（expectedTripId+expectedTripVehicleNo 成对），不匹配 409 WORK_TRIP_CHANGED 且 data.idempotencyChecked=true |
| POST | /api/v1/outbound/{id}/work-sessions/{sessionId}/save | any | 整单保存：版本不符 409，任一操作失败整次回滚，返回清单新版本；写前先按原幂等键重放/核对（同键同正文返回原结果，同键不同正文 409 IDEMPOTENCY_CONFLICT），无原记录才校验请求体顶层可选原趟 guard（expectedTripId+expectedTripVehicleNo 成对），不匹配 409 WORK_TRIP_CHANGED 且 data.idempotencyChecked=true |
| GET | /api/v1/miniapp/me | miniapp | 小程序账号读取：用户名/显示名/角色/绑定状态与最近登录；不返回 OpenID、appid 或令牌 |
| GET | /api/v1/miniapp/work-history | miniapp | 我的作业/回执：当前账号 recorded_by 的作业项，服务端状态/时间/待核对原因，分页只读；不新建表 |
| GET | /api/v1/miniapp/catalog-lookup | miniapp | 独立条码资料查询：必填货主，当前货主当前发布目录单码；最小字段，无内部 UUID/来源组键 |
| GET | /api/v1/miniapp/stock | miniapp | 小程序只读双层库存：聚合层 aggregate（按包/吨）+ 件重实桶层 buckets（is_shadow=0）；可按货主/仓库/商品/关键词筛选分页，两层各给 total 与 summary，不混层相加 |
| GET | /api/v1/miniapp/catalog-owners | miniapp | 已发布目录的货主候选（只读）：含无库存/无出库单的已发布目录货主；不含未发布/无目录货主；只返回 ownerCode/ownerName |
| GET | /api/v1/miniapp/stock/snapshot | miniapp | 小程序库存一致快照（只读）：单 DB readSnapshot 内返回 aggregate（按包/吨）与 buckets（件重实桶）完整有界行/汇总（每层≤200行）、同快照标签匹配 labelMatch（带 label/pieceWeightGrams 时）与 sha256 规范哈希 snapshotVersion；超上限 complete=false 且 items 全为空（不返回部分行）；明细窄查询 ownerCode/productCode/warehouseCode；旧 /miniapp/stock 不变 |
| GET | /api/v1/miniapp/stock/warehouses | miniapp | 小程序按仓双层只读汇总：aggregate（按包/吨）与 buckets（is_shadow=0 且 pieces>0）分别按仓汇总并给服务端总计，两层不相加；仅列有库存仓库 |
| GET | /api/v1/miniapp/docs/outbound | miniapp | 小程序出库单只读列表（批量读模型）：综合关键词/货主/仓库/状态/日期(业务日期或建单日)/分页；返回单据头摘要/数量/日期/状态/lineCount、关键词命中行 matchedLines 与 facets；不返回全部 lines（完整行走 /outbound/:id）；无计划日期字段，不返回 planDate |
| GET | /api/v1/miniapp/docs/inbound | miniapp | 小程序入库单只读列表（批量读模型）：综合关键词/货主/仓库/状态/日期(业务日期或建单日)/分页；返回单据头摘要/数量/日期/状态/lineCount、关键词命中行 matchedLines 与 facets；不返回全部 lines（完整行走 /inbound/:id）；不改旧 /inbound 前缀搜索语义 |
| GET | /api/v1/miniapp/custom-fields | miniapp | 小程序只读自定义字段定义列表：仅 miniapp 会话可读，复用既有对象类型/数据类型/状态/标签或字段键筛选与分页；不放宽 /master*，不返回字段值或写/回填能力 |
| GET | /api/v1/miniapp/docs/outbound/{id}/fields | miniapp | 小程序出库单据字段上下文（只读）：返回表头/明细及关联对象已按货主能力裁剪的字段值、顺序与本地搜索键 |
| GET | /api/v1/miniapp/docs/inbound/{id}/fields | miniapp | 小程序入库单据字段上下文（只读）：返回表头/明细及关联对象已按货主能力裁剪的字段值、顺序与本地搜索键 |
| POST | /api/v1/outbound/{id}/scan-reopen | web | 重新扫码：仅未发货的计划中单据 |
| GET | /api/v1/outbound/{id}/prefill | web | 按商品汇总扫码并按计划行序分配；仅预填不扣库存 |
| GET | /api/v1/outbound/{id}/scan-records.xlsx | web | 完整生成本单扫码清单；含合计，上限十万条 |
| GET | /api/v1/audit/timeline | web | 最近 20 个业务对象及批量事件安全投影；P22 category/actor 与列表同谓词（对象选择与统计同口径）；不读取原始 JSON |
| GET | /api/v1/audit/objects/{kind}/{targetId} | web | 按对象类型与主键继续加载记录（含失败尝试） |
| GET | /api/v1/audit/{id}/events | web | 对象事件游标分页 |
| GET | /api/v1/audit/{id}/related | web | 同次请求的安全摘要；不返回追踪号 |
| GET | /api/v1/audit/{id}/raw | web | 仅登录网页端读取脱敏原始数据；no-store；256 KiB/10 万条硬上限 |
| GET | /api/v1/audit/{id}/trace.json | web | 完整生成脱敏诊断 JSON 后下载；重新鉴权；100 MiB/10 万条硬上限 |
| GET | /api/v1/web/lists/audit/timeline | web | 最近 20 个业务对象及批量事件安全投影；P22 category/actor 与列表同谓词（对象选择与统计同口径）；不读取原始 JSON |
| GET | /api/v1/web/lists/audit/objects/{kind}/{targetId} | web | 按对象类型与主键继续加载记录（含失败尝试） |
| GET | /api/v1/web/lists/audit/{id}/events | web | 对象事件游标分页 |
| GET | /api/v1/web/lists/audit/{id}/related | web | 同次请求的安全摘要；不返回追踪号 |
| GET | /api/v1/web/lists/audit/{id}/raw | web | 仅登录网页端读取脱敏原始数据；no-store；256 KiB/10 万条硬上限 |
| GET | /api/v1/web/lists/audit/{id}/trace.json | web | 完整生成脱敏诊断 JSON 后下载；重新鉴权；100 MiB/10 万条硬上限 |
| GET | /api/v1/audit/{id} | web | 结构化变化与关联摘要；无原始数据 |
| GET | /api/v1/me/list-preferences/{kind} | web | 当前登录身份的列偏好；未保存时返回空值 |
| PUT | /api/v1/me/list-preferences/{kind} | web | 保存当前登录身份的列偏好；空 columns 重置；旧版本按列键保留 |
| GET | /api/v1/master/owners/{code}/capability | web | 货主作业设置当前生效版本与历史数量；读取需登录态 |
| GET | /api/v1/master/owners/{code}/capability/versions | web | 货主作业设置历史版本（不可变，按版本号倒序） |
| GET | /api/v1/master/owners/{code}/capability/versions/{versionId} | web | 指定作业设置版本完整配置（只读） |
| GET | /api/v1/master/owners/{code}/capability/effective | web | 按货主有效配置解析字段/搜索/计量/现场/目录；可带 productId 解析商品覆盖 |
| POST | /api/v1/master/owners/{code}/capability/versions | web | 保存并生效新版本（admin；baseRevision CAS + 幂等键） |
| GET | /api/v1/master/options | web | 业务字典列表（4 类：计量单位/包装类型/包装颜色/扎带颜色），含使用次数；operator 可读 |
| POST | /api/v1/master/options | web | 新增字典项（admin）；同类型名称唯一，排序默认按类型内追加；无删除 |
| PUT | /api/v1/master/options/{id} | web | 全量修改字典项（admin）；被商品引用时不能改名，只能停用；停用不改写商品历史值 |
| PATCH | /api/v1/master/options/{id} | web | 部分修改字典项（admin）；名称唯一、被引用不可改名、可停用/启用 |
| GET | /api/v1/master/options/legacy | web | 存量自由文本清单：四列 distinct 值 + 使用商品数 + 是否已有同名字典项（只读）；totalRows=使用行数合计、totalItems=distinct 项数（P23-12，可选增量）；单次映射上限 1,000 个动作 |
| POST | /api/v1/master/options/legacy/preview | web | 预览存量映射（admin，零写入）：逐项映射到已有项/新建并映射/保留历史值；请求仅 actions（不含仅 apply 有意义的 expectedFingerprint，T8 F-04）；totalAffected=覆盖处数（应用响应 appliedRows 同义）、affectedProductCount=有效非保留动作命中的商品去重数、newOptionCount=有效 create 按(type,newName)去重且排除已存在(含停用)/计划内重复/无效项的预计新建数、planFingerprint=规范化计划(type/value/action/optionId/newName/memo)+目标项存在/启用状态+影响行数/商品集合+预计新项 的 sha256 摘要（K2）；>1,000 动作 422 MASTER_OPTION_PLAN_TOO_LARGE（data.limit/totalItems） |
| POST | /api/v1/master/options/legacy/apply | web | 应用存量映射（admin，单事务）：只改 master_products 四列 + 1 条汇总审计，不自动合并/不丢弃，可重跑；请求可选 expectedFingerprint，事务内按当前状态重算（含目标项存在/启用状态与影响集合），不一致 409 MASTER_OPTION_PLAN_CHANGED（零写入，要求重新预览；即使方案已因目标停用而失效也先 409），缺失按原行为（无效 422）；响应含 affectedProductCount；>1,000 动作 422 MASTER_OPTION_PLAN_TOO_LARGE（data.limit/totalItems） |
| GET | /api/v1/master/summary | web | 基础资料页签计数与数据质量（单请求，只读）：6 类启用/停用数 + 质量计数，失败不阻断列表；计数为全档案范围（含停用商品/停用货主商品，商品默认列表只含启用货主）；duplicateNamesBy 按客户/货主/仓库分项且三项之和等于 duplicateNames（P23-09 K4，可选增量） |
| GET | /api/v1/master/search | web | 跨资料搜索（名称/编码/联系人）：6 类分组返回，total 为总命中、items 每组 ≤limit（默认 5、最大 20）；货主/商品不返回内部编码；K3 可选增量 model（商品规格）、externalCode（可显示的外部编码）、ref（仅程序定位的稳定引用：商品为 product_id、其他为编码；车辆无业务编码不返回 ref；不展示、不导出、不进 DOM/日志/错误提示） |
| GET | /api/v1/master/{catalog}/export | web | 导出当前筛选全部命中为 CSV（UTF-8 BOM、中文表头、货主不含编码、≤20,000 行，超出 422 EXPORT_TOO_LARGE）；筛选条件与列表同一谓词/同一 422（含货主作业设置的可筛选校验），page/pageSize 不生效，不改为所见列；vehicle 导出兼容 match=exact |
| GET | /api/v1/master/{catalog}/{code}/references | web | 停用前引用摘要（只读）：进行中单据清单 + 商品数 + 库存包吨/桶件数；不替代停用 422 |
| GET | /api/v1/master/exports/products | web | 商品 CSV：按货主作业设置只含可见且可导出字段，name 必含，公式注入防护 |
| GET | /api/v1/master/{catalog} | web | 分页搜索资料；q优先、keyword兼容；商品/客户/货主支持持久化拼音检索；scope=inventory仅库存资格商品；商品 categoryCode 为精确编码匹配（P23-05），商品列表按档案时间倒序；customers/owners 的 contact 为“默认启用优先、否则最早启用” |
| GET | /api/v1/master/{catalog}/{code} | web | 按编码读取资料，含停用项 |
| POST | /api/v1/master/products | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| POST | /api/v1/master/categories | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| POST | /api/v1/master/warehouses | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| POST | /api/v1/master/customers | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| POST | /api/v1/master/owners | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| POST | /api/v1/master/suppliers | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| PATCH | /api/v1/master/{catalog}/{code} | web | 更新资料；停用检查四类进行中引用，422 data.references返回单号 |
| GET | /api/v1/master/contacts | web | 客户/货主收送货档案与默认建议 |
| POST | /api/v1/master/contacts | web | 新增指定往来单位档案；可选 Idempotency-Key，同键同内容返回首次结果，不重复建档 |
| PATCH | /api/v1/master/contacts/{id} | web | 修改档案；停用同时清除默认，不改历史快照 |
| DELETE | /api/v1/master/contacts/{id} | web | 仅删除非默认且从未被引用的档案 |
| PUT | /api/v1/master/contacts/{id}/default | web | 同归属启用档案设默认，事务中替换唯一默认 |
| GET | /api/v1/master/vehicles | web | 按归一化车牌分页查询车辆 |
| GET | /api/v1/master/vehicles/{id} | web | 读取车辆档案 |
| POST | /api/v1/master/vehicles | web | 手工建档；归一化车牌唯一；可选 Idempotency-Key，同键同内容返回首次结果 |
| PATCH | /api/v1/master/vehicles/{id} | web | 修改司机、电话、备注及启停；不改历史单据车牌 |
| GET | /api/v1/master/batches | web | 批次列表：按货主/商品品名或规格/批号/生产日期区间/状态筛选；默认只看启用货主 |
| GET | /api/v1/master/batches/{id} | web | 按批次 ID 读取批次（含停用），返回货主名称与商品品名/规格 |
| POST | /api/v1/master/batches | web | 新建批次：货主必须等于商品货主，批号同货主同商品唯一；可选幂等键重放返回原批次 |
| PATCH | /api/v1/master/batches/{id} | web | 修改批次批号/生产日期/产地/备注/启停；货主与商品不可改，停用不删除历史 |
| GET | /api/v1/master/custom-fields | web | 自定义字段定义列表：按 7 类对象/数据类型/状态/标签或字段键筛选；默认按对象类型与排序 |
| GET | /api/v1/master/custom-fields/export | web | 导出字段清单 CSV：与列表筛选一致，中文表头/标签，不含内部 UUID/字段键 |
| GET | /api/v1/master/custom-fields/index-status | web | 可搜索字段与索引回填状态：回填中/失败的字段不参与筛选，带进度与失败原因 |
| POST | /api/v1/master/custom-fields/{id}/backfill | web | 重试索引回填：字段必须仍可搜索；正在回填时 409，完成后返回任务状态 |
| GET | /api/v1/master/custom-fields/{id} | web | 按 ID 读取自定义字段定义（含停用）；只返回定义，不含字段值 |
| POST | /api/v1/master/custom-fields | web | 新增字段定义：字段键同对象唯一；单位/小数位仅数字；下拉至少 1 项 |
| PATCH | /api/v1/master/custom-fields/{id} | web | 修改字段定义/启停：对象类型、字段键、数据类型创建后不可改；停用不删除历史 |
| GET | /api/v1/master/import/{kind}/template | web | 下载基础资料导入模板 XLSX（商品/批次/分类/仓库/客户/货主/车辆）：核心列 + 启用自定义字段列 + 填表说明，不含 UUID/货主编码 |
| POST | /api/v1/master/import/{kind}/preview | web | 导入预览：解析 .xlsx/.csv、表头与逐行校验并暂存，返回逐行中文结论（ready/skip/error）；不创建档案、不写库存 |
| POST | /api/v1/master/import/{kind}/{jobId}/confirm | web | 确认导入：单事务落库预览通过行（只新增基础资料），重复键按跳过、错误行不落库；重复确认返回首次结果 |
| GET | /api/v1/master-data/owners/{code}/capability | web | 货主作业设置当前生效版本与历史数量；读取需登录态 |
| GET | /api/v1/master-data/owners/{code}/capability/versions | web | 货主作业设置历史版本（不可变，按版本号倒序） |
| GET | /api/v1/master-data/owners/{code}/capability/versions/{versionId} | web | 指定作业设置版本完整配置（只读） |
| GET | /api/v1/master-data/owners/{code}/capability/effective | web | 按货主有效配置解析字段/搜索/计量/现场/目录；可带 productId 解析商品覆盖 |
| POST | /api/v1/master-data/owners/{code}/capability/versions | web | 保存并生效新版本（admin；baseRevision CAS + 幂等键） |
| GET | /api/v1/master-data/options | web | 业务字典列表（4 类：计量单位/包装类型/包装颜色/扎带颜色），含使用次数；operator 可读 |
| POST | /api/v1/master-data/options | web | 新增字典项（admin）；同类型名称唯一，排序默认按类型内追加；无删除 |
| PUT | /api/v1/master-data/options/{id} | web | 全量修改字典项（admin）；被商品引用时不能改名，只能停用；停用不改写商品历史值 |
| PATCH | /api/v1/master-data/options/{id} | web | 部分修改字典项（admin）；名称唯一、被引用不可改名、可停用/启用 |
| GET | /api/v1/master-data/options/legacy | web | 存量自由文本清单：四列 distinct 值 + 使用商品数 + 是否已有同名字典项（只读）；totalRows=使用行数合计、totalItems=distinct 项数（P23-12，可选增量）；单次映射上限 1,000 个动作 |
| POST | /api/v1/master-data/options/legacy/preview | web | 预览存量映射（admin，零写入）：逐项映射到已有项/新建并映射/保留历史值；请求仅 actions（不含仅 apply 有意义的 expectedFingerprint，T8 F-04）；totalAffected=覆盖处数（应用响应 appliedRows 同义）、affectedProductCount=有效非保留动作命中的商品去重数、newOptionCount=有效 create 按(type,newName)去重且排除已存在(含停用)/计划内重复/无效项的预计新建数、planFingerprint=规范化计划(type/value/action/optionId/newName/memo)+目标项存在/启用状态+影响行数/商品集合+预计新项 的 sha256 摘要（K2）；>1,000 动作 422 MASTER_OPTION_PLAN_TOO_LARGE（data.limit/totalItems） |
| POST | /api/v1/master-data/options/legacy/apply | web | 应用存量映射（admin，单事务）：只改 master_products 四列 + 1 条汇总审计，不自动合并/不丢弃，可重跑；请求可选 expectedFingerprint，事务内按当前状态重算（含目标项存在/启用状态与影响集合），不一致 409 MASTER_OPTION_PLAN_CHANGED（零写入，要求重新预览；即使方案已因目标停用而失效也先 409），缺失按原行为（无效 422）；响应含 affectedProductCount；>1,000 动作 422 MASTER_OPTION_PLAN_TOO_LARGE（data.limit/totalItems） |
| GET | /api/v1/master-data/summary | web | 基础资料页签计数与数据质量（单请求，只读）：6 类启用/停用数 + 质量计数，失败不阻断列表；计数为全档案范围（含停用商品/停用货主商品，商品默认列表只含启用货主）；duplicateNamesBy 按客户/货主/仓库分项且三项之和等于 duplicateNames（P23-09 K4，可选增量） |
| GET | /api/v1/master-data/search | web | 跨资料搜索（名称/编码/联系人）：6 类分组返回，total 为总命中、items 每组 ≤limit（默认 5、最大 20）；货主/商品不返回内部编码；K3 可选增量 model（商品规格）、externalCode（可显示的外部编码）、ref（仅程序定位的稳定引用：商品为 product_id、其他为编码；车辆无业务编码不返回 ref；不展示、不导出、不进 DOM/日志/错误提示） |
| GET | /api/v1/master-data/{catalog}/export | web | 导出当前筛选全部命中为 CSV（UTF-8 BOM、中文表头、货主不含编码、≤20,000 行，超出 422 EXPORT_TOO_LARGE）；筛选条件与列表同一谓词/同一 422（含货主作业设置的可筛选校验），page/pageSize 不生效，不改为所见列；vehicle 导出兼容 match=exact |
| GET | /api/v1/master-data/{catalog}/{code}/references | web | 停用前引用摘要（只读）：进行中单据清单 + 商品数 + 库存包吨/桶件数；不替代停用 422 |
| GET | /api/v1/master-data/exports/products | web | 商品 CSV：按货主作业设置只含可见且可导出字段，name 必含，公式注入防护 |
| GET | /api/v1/master-data/{catalog} | web | 分页搜索资料；q优先、keyword兼容；商品/客户/货主支持持久化拼音检索；scope=inventory仅库存资格商品；商品 categoryCode 为精确编码匹配（P23-05），商品列表按档案时间倒序；customers/owners 的 contact 为“默认启用优先、否则最早启用” |
| GET | /api/v1/master-data/{catalog}/{code} | web | 按编码读取资料，含停用项 |
| POST | /api/v1/master-data/products | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| POST | /api/v1/master-data/categories | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| POST | /api/v1/master-data/warehouses | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| POST | /api/v1/master-data/customers | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| POST | /api/v1/master-data/owners | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| POST | /api/v1/master-data/suppliers | web | 新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料 |
| PATCH | /api/v1/master-data/{catalog}/{code} | web | 更新资料；停用检查四类进行中引用，422 data.references返回单号 |
| GET | /api/v1/master-data/contacts | web | 客户/货主收送货档案与默认建议 |
| POST | /api/v1/master-data/contacts | web | 新增指定往来单位档案；可选 Idempotency-Key，同键同内容返回首次结果，不重复建档 |
| PATCH | /api/v1/master-data/contacts/{id} | web | 修改档案；停用同时清除默认，不改历史快照 |
| DELETE | /api/v1/master-data/contacts/{id} | web | 仅删除非默认且从未被引用的档案 |
| PUT | /api/v1/master-data/contacts/{id}/default | web | 同归属启用档案设默认，事务中替换唯一默认 |
| GET | /api/v1/master-data/vehicles | web | 按归一化车牌分页查询车辆 |
| GET | /api/v1/master-data/vehicles/{id} | web | 读取车辆档案 |
| POST | /api/v1/master-data/vehicles | web | 手工建档；归一化车牌唯一；可选 Idempotency-Key，同键同内容返回首次结果 |
| PATCH | /api/v1/master-data/vehicles/{id} | web | 修改司机、电话、备注及启停；不改历史单据车牌 |
| GET | /api/v1/master-data/batches | web | 批次列表：按货主/商品品名或规格/批号/生产日期区间/状态筛选；默认只看启用货主 |
| GET | /api/v1/master-data/batches/{id} | web | 按批次 ID 读取批次（含停用），返回货主名称与商品品名/规格 |
| POST | /api/v1/master-data/batches | web | 新建批次：货主必须等于商品货主，批号同货主同商品唯一；可选幂等键重放返回原批次 |
| PATCH | /api/v1/master-data/batches/{id} | web | 修改批次批号/生产日期/产地/备注/启停；货主与商品不可改，停用不删除历史 |
| GET | /api/v1/master-data/custom-fields | web | 自定义字段定义列表：按 7 类对象/数据类型/状态/标签或字段键筛选；默认按对象类型与排序 |
| GET | /api/v1/master-data/custom-fields/export | web | 导出字段清单 CSV：与列表筛选一致，中文表头/标签，不含内部 UUID/字段键 |
| GET | /api/v1/master-data/custom-fields/index-status | web | 可搜索字段与索引回填状态：回填中/失败的字段不参与筛选，带进度与失败原因 |
| POST | /api/v1/master-data/custom-fields/{id}/backfill | web | 重试索引回填：字段必须仍可搜索；正在回填时 409，完成后返回任务状态 |
| GET | /api/v1/master-data/custom-fields/{id} | web | 按 ID 读取自定义字段定义（含停用）；只返回定义，不含字段值 |
| POST | /api/v1/master-data/custom-fields | web | 新增字段定义：字段键同对象唯一；单位/小数位仅数字；下拉至少 1 项 |
| PATCH | /api/v1/master-data/custom-fields/{id} | web | 修改字段定义/启停：对象类型、字段键、数据类型创建后不可改；停用不删除历史 |
| GET | /api/v1/master-data/import/{kind}/template | web | 下载基础资料导入模板 XLSX（商品/批次/分类/仓库/客户/货主/车辆）：核心列 + 启用自定义字段列 + 填表说明，不含 UUID/货主编码 |
| POST | /api/v1/master-data/import/{kind}/preview | web | 导入预览：解析 .xlsx/.csv、表头与逐行校验并暂存，返回逐行中文结论（ready/skip/error）；不创建档案、不写库存 |
| POST | /api/v1/master-data/import/{kind}/{jobId}/confirm | web | 确认导入：单事务落库预览通过行（只新增基础资料），重复键按跳过、错误行不落库；重复确认返回首次结果 |
| GET | /api/v1/corrections/{id} | web | 查询更正单与原单引用 |
| POST | /api/v1/inbound/{id}/corrections | web | 只更正包数/吨数；按件重行按原桶键改件数（换桶/改具体件重须撤销重录）；原单版本互斥，历史/成环/盘点/负库存拒绝；原子写流水审计幂等 |
| GET | /api/v1/inbound/{id}/corrections | web | 查询原单更正链及抵消标记 |
| PATCH | /api/v1/inbound/{id}/business-date | web | 仅未锁定原单修改业务日期；未来/超期未确认/入账后修改422 |
| POST | /api/v1/outbound/{id}/corrections | web | 只更正包数/吨数；按件重行按原桶键改件数（换桶/改具体件重须撤销重录）；原单版本互斥，历史/成环/盘点/负库存拒绝；原子写流水审计幂等 |
| GET | /api/v1/outbound/{id}/corrections | web | 查询原单更正链及抵消标记 |
| PATCH | /api/v1/outbound/{id}/business-date | web | 仅未锁定原单修改业务日期；未来/超期未确认/入账后修改422 |
| POST | /api/v1/inbound/{id}/date-corrections | web | 追加已入账入库业务日期更正；独立版本互斥与幂等，不改原日期或库存 |
| GET | /api/v1/inbound/{id}/date-corrections | web | 查询全部日期更正记录、独立版本与当前有效业务日期 |
| POST | /api/v1/outbound/{id}/date-corrections | web | 追加已入账出库业务日期更正；多趟 422 要求按趟，单趟兼容；独立版本互斥与幂等，不改原日期或库存 |
| GET | /api/v1/outbound/{id}/date-corrections | web | 查询全部日期更正记录、独立版本与当前有效业务日期 |
| GET | /api/v1/web/reports/details | web | 出入库明细，默认入账口径；支持重述、截止时间与双水位、未归期及分类桥接，实际余额独立保留；统一 meta/summary/chart/related 信封；P20：types 继续支持 reversal/correction（明细自身可准确表达撤销，旧 URL types=reversal 保留）；related 按目标 schema 白名单产出并保留 asOf；P20 t29 range-exact：明细→流水仅在方向/类型范围可精确表达时产出 stock-journal 链接并映射 types（单方向须 types 同时含该方向与 reversal 且不含 correction，映射为该方向；无方向/双向须 inbound 与 reversal、outbound 与 reversal 同时选中/不选中，映射为对应 family + correction；缺省 types→inbound,outbound,correction，inbound,outbound,reversal→inbound,outbound，correction→correction），其余（单方向-only、movement=inbound&types=inbound、仅 types=inbound、不符合上述 inbound/outbound 与 reversal 对齐条件的 reversal 混合如仅 types=reversal、无方向/双向 types=inbound,reversal 或 outbound,reversal、types=reversal,correction，以及单方向含 correction 等）不产出该链接，由 Web 隐藏/禁用并提示；当流水作为相关分析来源时，report-details 链接仅由流水的精确映射产出（见 /web/stock/journal），汇总/周转/库龄等其它来源的 report-details 链接仍按各自目标白名单产出；旧流水 URL types=reversal 由 Web 规范化；日期倒置/超长分别 422 REPORT_RANGE，未来日期 REPORT_FUTURE |
| GET | /api/v1/web/reports/stock-summary | web | 收发存汇总：groupBy=product|warehouse|owner；期初/入库/出库/调整/其他/期末/差额同快照，单数按业务单号去重；图表与表格同 asOf；trendMonths 只扩展图表趋势区间（chart.range），activity 行过滤并返回 summary.movementCounts 全量计数，支持 activity/数值列服务端排序；P20（R06）：movement/movements/types 仅旧调用方兼容接收但不生效，meta.filters 与 related 均不携带（仅汇总，不泛化明细/流水）；仓库 facet count 为当前筛选下的报表行数；related 按目标 schema 白名单；日期倒置/超长分别 422 REPORT_RANGE |
| GET | /api/v1/web/reports/turnover | web | 吨数净出库除以完整日逐日日终平均库存；chart.emptyReason=insufficient-points 表示不足 2 个完整月，不画趋势；P20（R07）：emptyReason=unverifiable 表示完整月≥2 但可计算 turnoverDays 的点不足 2 个（含全部为空），具体原因在 chart.reasons；category=noOutbound/calculable/empty 行过滤并返回 summary.categories 全量计数，支持 risk/turnoverDays/averageInventory/netOutboundGrams 服务端排序；related 按目标 schema 白名单且不向明细/汇总携带 category；日期倒置/超长分别 422 REPORT_RANGE |
| GET | /api/v1/web/reports/aging | web | 截止水位吨数 FIFO 库龄五档；全部不可归龄/不可验证时 chart.emptyReason 给原因，不补 0、不画空坐标轴；quick=over90/unaged 行过滤并返回 summary.quickCounts 全量计数；P20（R03）：aging→details 的 related 去掉 cutoffDay/band/quick 并保留期间/asOf，目标 schema 可解析；日期倒置/超长分别 422 REPORT_RANGE |
| GET | /api/v1/web/reports/count-variance | web | 盘点差异：只读 stocktakes/cycle_counts；差异行=包数或吨数任一不同，方向先吨后包；默认 scope=diff，summary.accuracy=1−有差异行/盘点总行；返回 basis/watermarks/balanceMode/inventoryBasis，无 report 收发存对账；P20（N11）：差异方向 direction=all|surplus|shortage 与表头排序 sortBy+sortDirection 分离，旧 direction=asc|desc 不接受（由 Web 归一化）；P20（N16）：related→流水不带 basis=posted 等不支持条件；仓库 facet count 为报表行数；日期倒置/超长分别 422 REPORT_RANGE |
| POST | /api/v1/stocktake/{id}/discoveries | web | 登记快照外零账面商品，独立包克及原因必填，不写库存 |
| PATCH | /api/v1/stocktake/{id}/discoveries/{lineId} | web | 版本校验后修改进行中发现行，旧回写令牌失效 |
| DELETE | /api/v1/stocktake/{id}/discoveries/{lineId} | web | 版本校验后删除进行中发现行，保留删除审计 |
| POST | /api/v1/stocktakes/{id}/discoveries | web | 登记快照外零账面商品，独立包克及原因必填，不写库存 |
| PATCH | /api/v1/stocktakes/{id}/discoveries/{lineId} | web | 版本校验后修改进行中发现行，旧回写令牌失效 |
| DELETE | /api/v1/stocktakes/{id}/discoveries/{lineId} | web | 版本校验后删除进行中发现行，保留删除审计 |
| GET | /api/v1/stock/display-plan | web | P19 通用库存显示方案（只读）：返回通用方案（未保存时系统默认）+ 版本/ revision /更新人；可选 ownerCode 返回该货主有效方案（继承/覆盖、权限收紧后的 viewFields/shareFields、被权限收紧掉的字段）与仅当前允许字段目录（不含隐藏/内部键）；登录可读 |
| PUT | /api/v1/stock/display-plan | web | P19 保存通用显示方案（仅管理员，仓管员 403 DISPLAY_PLAN_FORBIDDEN）：config(viewFields[库存与对比共用]/shareFields[客户图]/groupMode/stockBasis/imageSplit) + baseRevision CAS + Idempotency-Key；字段必须存在且全局可用、客户图字段须可导出；与当前版本相同 422 DISPLAY_PLAN_UNCHANGED、过期 409 DISPLAY_PLAN_BASE_CHANGED；版本不可变、历史保留并写审计 stock.display_plan.save；不持久化仓管员临时调整 |
| POST | /api/v1/stocktake/{id}/reveal | web | 不可逆揭示盲盘账面与差异；不写库存，仅一次审计 |
| POST | /api/v1/stocktakes/{id}/reveal | web | 不可逆揭示盲盘账面与差异；不写库存，仅一次审计 |
| GET | /api/v1/stocktakes/{id}/export | web | 盘点空白或结果 XLSX；未揭示盲盘不含账面与差异 |
| GET | /api/v1/stocktakes | web | 盘点分页查询；status=counting 为暂停窗口常驻入口 |
| POST | /api/v1/stocktakes | web | 生成固定ERP库存快照并持久暂停同仓确认、调整、撤销；P19 指定商品上限统一 200（productCodes >200 422） |
| GET | /api/v1/stocktakes/options/products | web | 按编码或名称查询ERP盘点商品，最多100条 |
| GET | /api/v1/stocktakes/{id} | web | 盘点摘要及发现行分页；未揭示盲盘不返回账面 |
| GET | /api/v1/stocktakes/{id}/lines | web | 盘点行服务端分页，最大200行；P19 返回整单下一未盘定位 nextUnrecorded（身份/排序位置/剩余未盘数；盲盘未揭示不含账面与差异）；聚合/桶层都支持；weightSource 标识聚合层重量来源（历史 NULL=null）；filter 只收窄返回行，整单统计不变 |
| PUT | /api/v1/stocktakes/{id}/lines/{product} | web | 按行实盘，版本校验及幂等，不改库存；P19 可选 weightSource=estimated|manual（缺省 manual）；estimated 必须与服务端按快照公式（吨÷包×实盘包，四舍五入到100克）一致且未揭示盲盘拒绝，否则 422 STOCKTAKE_WEIGHT_SOURCE_INVALID |
| PUT | /api/v1/stocktakes/{id}/bucket-lines | web | 桶层逐桶实盘件数（完整桶键由快照决定），版本校验及幂等；不改库存 |
| GET | /api/v1/stocktakes/{id}/preview | web | 差异与快照后未入账收发货，token绑定完整清单 |
| POST | /api/v1/stocktakes/{id}/post | web | 人工确认盘点回写，原因必填；未入账默认阻断，显式口径确认留审计；全事务释放窗口 |
| POST | /api/v1/stocktakes/{id}/void | web | 作废进行中盘点并释放窗口；不改库存不写流水 |
| GET | /api/v1/cycle-counts | web | 循环盘点分页：进行中/已完成/已作废，按周期与日期筛选；P19 filter=all|unrecorded|changed 按单据存在未盘行/差异行服务端分页前过滤（整单头部统计不变） |
| GET | /api/v1/cycle-counts/due | web | 循环盘点到期提示：各启用仓库最近已完成单与下次到期日（只读，不进入工作台待办） |
| POST | /api/v1/cycle-counts | web | 新建循环盘点：聚合层按包/吨或件重桶层按完整桶键抽样；只暂停抽中的库存格，不锁全仓；不写 stocktake_windows |
| GET | /api/v1/cycle-counts/{id} | web | 循环盘点摘要：周期/范围/层/进度/差异合计/锁定格数 |
| GET | /api/v1/cycle-counts/{id}/lines | web | 循环盘点行（按层）：聚合层包/吨；件重桶层完整桶键与件数；P19 返回整单下一未盘定位 nextUnrecorded；weightSource 标识聚合层重量来源（历史 NULL=null）；filter 保持 |
| GET | /api/v1/cycle-counts/{id}/lines/by-key | web | 按完整行身份取循环盘点行（读数刷新用）：聚合层 2 键、件重桶层 5 键；只读 |
| PUT | /api/v1/cycle-counts/{id}/readings | web | 聚合层单行实盘包/吨（版本校验及幂等；不改库存）；P19 可选 weightSource=estimated|manual（缺省 manual）；estimated 必须与服务端按快照公式（吨÷包×实盘包，四舍五入到100克）一致，否则 422 STOCKTAKE_WEIGHT_SOURCE_INVALID |
| PUT | /api/v1/cycle-counts/{id}/bucket-readings | web | 件重桶层逐桶实盘件数（完整桶键由快照决定；版本校验及幂等；不改库存） |
| GET | /api/v1/cycle-counts/{id}/preview | web | 循环盘点差异预览与阻断项；token 绑定读数版本/快照/水位/漂移 |
| POST | /api/v1/cycle-counts/{id}/post | web | 循环盘点回写：聚合层只写差异行；件重桶层只改实桶件数与桶流水、聚合零变化；全事务释放库存格 |
| POST | /api/v1/cycle-counts/{id}/void | web | 作废循环盘点并释放库存格；不改库存、不写流水 |
| GET | /api/v1/exception-packages | web | 异常包台账分页：只记包数/原因/日期，不扫码/不绑包/不拦出库；默认本月、最新在前 |
| POST | /api/v1/exception-packages | web | 登记异常包：纯台账，不写库存/流水、不参与可用量与出库控制；原因为其他时备注必填 |
| POST | /api/v1/exception-packages/{id}/void | web | 作废异常包（管理员）：保留原行并记录作废原因/人/时间，不删除 |
| PATCH | /api/v1/stock/rough-location | web | 更新库存行粗位置/包装特征（聚合层或完整桶键件重桶）：选填、可清空、可后补；不进库存键、不写流水、不改数量 |
| GET | /api/v1/stock/rough-locations/options | web | 该仓已有区域/包装特征候选值（去重、≤200，不是主数据档案） |
| POST | /api/v1/web/lifecycle/batch-reverse | web | 逐单事务撤销已确认单据；允许部分成功并返回每单原因 |
| GET | /api/v1/inbound/{id}/lifecycle | web | 误确认撤销/未入账作废预览；列出下游阻断证据 |
| POST | /api/v1/inbound/{id}/reverse | web | 原流水反向补偿；保留原单与事实，不涉及实物退货 |
| POST | /api/v1/inbound/{id}/void | web | 仅可证未入账且无现场下发风险单据作废；原号不复用 |
| GET | /api/v1/outbound/{id}/lifecycle | web | 误确认撤销/未入账作废预览；列出下游阻断证据 |
| POST | /api/v1/outbound/{id}/reverse | web | 原流水反向补偿；保留原单与事实，不涉及实物退货 |
| POST | /api/v1/outbound/{id}/void | web | 仅可证未入账且无现场下发风险单据作废；原号不复用 |
| POST | /api/v1/web/lifecycle/batch-preview | web | 一次返回 1–50 单的撤销资格/数量/原业务日/阻断原因；只读，不写库存/审计 |
| GET | /api/v1/web/lists/inbound | web | Web 入库分页；登记时间、原始状态与入账状态独立筛选；UIC-3 documentNo 仅匹配入库单号（receipt_no 包含）、containerNo 匹配表头柜号（包含，二者 AND）；旧 keyword 仍兼容（单号或表头柜号合并口径）；返回当前查询全量 summary 与排除状态 facet 的 statusCounts |
| GET | /api/v1/web/lists/outbound | web | Web 出库分页；计划与扫码实绩分别汇总；P21 行带全部 trips[]（含取消，逐趟车号/柜号）与 tripVehicleSummary/tripContainerSummary（有效趟次=非取消、去重计数）；UIC-3 documentNo 仅匹配出库单号（order_no 包含）；containerNo 包含筛选（计划柜号或任意趟次柜号，EXISTS 去重，p61Ready=false 仅计划）；旧 keyword 仍兼容（单号/计划柜号/任意趟柜号合并口径）；返回全量 summary/statusCounts 与未知状态计数 |
| GET | /api/v1/web/lists/stock | web | Web 库存分页、全筛选在库小计/汇总与仓库条、本页待发/可发/FIFO 库龄、商品规格与最近变动；统一读取快照；P19 新增精确 cells（≤200，响应 selection 命中/缺失/零库存）、综合搜索 searchText+searchField+searchExact（NFKC/分组/字段权限）、分行取消单货主单商品限制（全部层聚合行归「未记录/未分批」）、列表按有效可见字段补品类/包装/颜色/单位/动态属性；P20：cells 支持对象数组与精确层/批号/等级/件重身份（旧三元组整格兼容），对象 cells 严格校验未知额外键、类型/件重上限、跨字段矛盾（P20-24）；selection 增 outOfScope（筛选外/不可见）并与 missing（无当前库存）区分；非法/未知码/未知额外键/超限/跨字段或层矛盾 422 STOCK_CELLS_INVALID/STOCK_QUERY_INVALID；行/汇总增 pendingUnknown/availableUnknown 未知标记与 identityKey，结果回显 layer（N07/S01/S03/S09/N03） |
| GET | /api/v1/web/stock/customer-image | web | P19 客户图只读数据：单货主；入参 warehouseCodes/productCodes/精确 cells、layer、split=product|warehouse|batch|grade|batch-grade|pieceWeight、stockBasis=onHand|available、fields（externalCode/categoryCode/packageType/packageColor/strapColor/unit/cf:<key>，按有效货主 visible && exportable 裁剪，显式请求关闭字段 422）；返回全量分组行（rowCount/total，不 200 截断）、asOf/watermark；按批号/等级/逐桶无可发分配依据时 available=null + unallocated + batchWarning；不生成图片、不写库；P20：cells 支持精确层/批号/等级/件重身份，结果级增 hasGap/gap/blocked/blockReason（stockBasis=available 且任一仓×品格存在计划缺口或待发未知时 blocked，禁止可发图），行级增 gap/gapWarehouseCount/identityKey/pendingUnknown；selected/list 保留 layer 与精确桶身份（S01/S02/S03/S09/N09） |
| GET | /api/v1/web/lists/audit | web | 近 7 天统一安全记录分页；不读取原始 JSON；P22 服务端 category=business|identity|configuration（按 audit-registry 动作映射，未登记/历史归 business）与 actor（操作人，trim 精确匹配）在完整查询范围过滤；统计/时间线/导出同谓词同水位 |
| GET | /api/v1/web/lists/audit/{id} | web | 服务端结构化变化与关联摘要；原始数据需专用入口 |
| GET | /api/v1/web/stock/journal | web | P9 库存流水报表：复用 stock_journal；按上海入账日/货主/仓库/商品/层/类型/来源单筛选；asOf 同时是数据上界与快照水位（水位=asOf 前最大 id），期末结存上界 min(nextDay(toDay), asOf)；返回分页/合计/KPI/facet/emptyReason；P20：精确过滤新增 warehouseCodes/productCode（旧模糊 warehouse/product 保留并 AND），owner 未传仍默认仅启用货主（N06）；类型域不含 reversal（旧流水 URL types=reversal 由 Web 规范化不发送，直接请求 422），correction 保留（R05）；related 按目标 schema 白名单产出并保留 asOf/types/精确条件（N04/N13）；P20 t29 range-exact 相关分析：流水→明细仅当 types 集合为 {inbound}/{outbound}/{inbound,outbound}/{correction}/{inbound,outbound,correction} 时产出 report-details 链接，分别映射 movement=inbound&types=inbound,reversal / movement=outbound&types=outbound,reversal / types=inbound,outbound,reversal / types=correction / types=inbound,outbound,reversal,correction；无 types（流水默认含 adjustment/stocktake/import/unknown 全部 family）、含这些类型或与可表达类型混合、inbound,correction 或 outbound,correction 等不可精确表达时不产出 report-details 链接（report-stock-summary 链接保留）；明细→流水仅按 /web/reports/details 所述 range-exact 条件产出 stock-journal 链接（方向/类型含 reversal 或 correction 时仅可精确表达的组合映射，如单方向需 types 含该方向与 reversal 且不含 correction、无方向/双向需 inbound/outbound 与 reversal 对齐），不可精确表达时不产出该链接，由 Web 隐藏/禁用并提示；P20-24/N16：fromDay/toDay 倒置/超长在 schema 前 422 REPORT_RANGE（具体中文原因），合法/旧参数（warehouse/product/types/owner/layer/sourceNo）不回退，未来/asOf 仍按 REPORT_FUTURE 校验 |
| GET | /api/v1/web/lists/{kind}/statuses | web | 入库/出库原始状态选项，保留未知值和空值 |
| POST | /api/v1/web/exports | web | 固定筛选、列与视图摘要，异步生成 XLSX 或 CSV；第二任务返回 EXPORT_BUSY |
| GET | /api/v1/web/exports/active | web | 当前生成任务；没有任务返回 null |
| GET | /api/v1/web/exports/{id} | web | 导出进度、预览与本次范围合计；有效期24小时 |
| POST | /api/v1/web/exports/{id}/cancel | web | 取消生成；不提供部分文件 |
| GET | /api/v1/web/exports/{id}/download | web | 下载校验完成的 XLSX 或 CSV；只读 Cookie 会话下载 |
| GET | /api/v1/catalog/versions/{id} | web | 目录版本最新状态和整版放弃证据；只读 |
| GET | /api/v1/catalog/versions/{id}/handoffs | web | 候选基准版本的已登记交接摘要；分页只读，不代表实时设备状态 |
| POST | /api/v1/catalog/versions/{id}/abandon | web | 整版放弃；原因必填、追加证据与审计同事务；同键重放成功，新键重复422 |
| POST | /api/v1/catalog/versions/{id}/rebuild | web | 从上传原文显式重建新候选，使用当前基准，不恢复旧版本 |
| GET | /api/v1/catalog/import-rules | web | 货主导入规则列表与当前生效规则/规则头修订（P24；读=登录） |
| POST | /api/v1/catalog/import-rules | web | 创建货主版本化导入规则草稿（admin；格式/表头/编码/分隔符/列角色/单位/规范化/来源键；幂等） |
| POST | /api/v1/catalog/import-rules/{ruleId}/activate | web | 启用导入规则（admin）；CAS expectedRevision；仅列/表头变化且来源键定义等价时需 confirmEquivalent；返回取代关系与映射影响（不自动迁移旧组） |
| GET | /api/v1/catalog/import-rules/{ruleId}/key-impact | web | 规则来源键变化影响只读预演（登录态读）：按货主当前已发布 head 的旧键组与目标规则来源键重算 1→N 分裂、N→1 合并、旧映射冲突、可安全迁移/新组无映射/不可计算计数；不写映射、不改目录 |
| GET | /api/v1/catalog/uploads | web | 上传/解析任务恢复列表（ownerCode 必填；支持 status/limit；成功/失败任务均可查） |
| GET | /api/v1/catalog/candidates/{versionId} | web | 候选详情：进程阶段/候选修订/来源快照/映射计数/差异与来源组计数/参考与扫码可用发布就绪 blockers（服务端计算，前端禁用不代替门禁） |
| GET | /api/v1/catalog/candidates/{versionId}/groups | web | 来源组服务端分页/筛选/搜索（已确认映射/首次唯一候选/无候选/歧义/归属冲突/待核对/失效）；返回组数、影响条码数与完整目标商品；空规格只匹配空规格 |
| POST | /api/v1/catalog/candidates/{versionId}/mappings | web | 保存候选内映射草稿/唯一候选批量确认（operator+admin；只改候选草稿，不改全局映射记忆；expectedRevision CAS；普通更新禁止静默换已归属商品） |
| POST | /api/v1/catalog/candidates/{versionId}/clear-mapping | web | 清空候选内已继承/已有映射（admin 独立操作；sourceKeySha256=null 清空全部；展示清除组数/条码数；不改全局映射记忆/当前目录） |
| POST | /api/v1/catalog/candidates/{versionId}/submit | web | 仓管员保存并交管理员（不新增审批节点；candidate_revision+1；幂等） |
| POST | /api/v1/catalog/candidates/{versionId}/templates | web | 生成上下文模板记录（XLSX 主/CSV 兼容；硬上下文=货主+合并后完整来源快照+来源键定义+模板版本+模板记录；candidate_revision 仅上下文信息） |
| GET | /api/v1/catalog/candidates/{versionId}/templates/{templateId}/download | web | 下载上下文模板文件（format=xlsx|csv；隐藏技术上下文列/XLSX 隐藏列；CSV 公式注入处理不影响来源键/条码） |
| POST | /api/v1/catalog/candidates/{versionId}/templates/{templateId}/validate | web | 模板校验预览（只读；raw 文件 + fileName；先扫全部行；写 run 记录 base_revision=当前候选修订；同组不同目标全部冲突；重复行合并；空目标不清空；硬上下文过期 409 CATALOG_TEMPLATE_STALE；不写候选） |
| POST | /api/v1/catalog/candidates/{versionId}/templates/{templateId}/apply | web | 确认应用通过项（当前候选修订须等于该次校验 base_revision，否则 409 CATALOG_CANDIDATE_REVISION_CONFLICT 要求重新预览；一次事务写通过项+候选修订+审计；错误项留清单不删条码；幂等） |
| GET | /api/v1/catalog/candidates/{versionId}/template-runs/{runId}/errors | web | 模板校验错误清单/错误补丁（format=json 返回明细；xlsx/csv 返回可补传补丁文件，同一来源快照下可重新校验后应用） |
| POST | /api/v1/catalog/versions/{versionId}/corrections | web | 从当前已发布目录复制为纠错候选（admin；原因必填；scope=source_group 整组按新目标纠正 / partial_barcodes 需修正来源值或增加区分字段后重新解析）；影响预览含待处理作业项与旧目录使用（未知显示未知）；旧版/旧事实不改 |
| GET | /api/v1/catalog/versions/{versionId}/corrections | web | 版本纠错记录列表（只读；按 baseVersionId） |
| GET | /api/v1/catalog/corrections/{id} | web | 纠错详情：原因/范围/影响预览/纠错候选版本与发布就绪（只读） |
| GET | /api/v1/catalog/export | web | 当前搜索全部命中结果 XLSX，固定屏幕版本，不持久化；超过十万行422 |
| GET | /api/v1/catalog | web | 当前目录与可执行发布门禁；ownerCode 缺省为旧全局目录（只读兼容）；owner 模式下 gate.allowed 同时反映货主停用/目录关闭（原因为追加进 gate.reasons，A-01）；current.createdAt/publishedAt 为 ISO（UTC）；当前目录查码不受 gate 阻断 |
| GET | /api/v1/catalog/search | web | 当前已发布目录搜索；ownerCode 指定货主，省略=旧全局目录只读兼容 |
| GET | /api/v1/catalog/spec-summary | web | 当前已发布目录按规格汇总重量；ownerCode 指定货主，省略=旧全局目录只读兼容 |
| GET | /api/v1/catalog/barcode-trace | web | 条码轨迹；ownerCode 指定货主，省略=只回放旧全局目录，不跨货主；versions[].ownerVersionNo 为货主内版本号（legacy/无法归属=null，K1，不用全局 version_id 替代）；status 含 published/validated/abandoned；createdAt/publishedAt 为 ISO（UTC，P23-14） |
| GET | /api/v1/catalog/lookup | web | 按货主当前目录查码；他货主同码 422 BARCODE_OTHER_OWNER，无匹配 found=false |
| POST | /api/v1/catalog/uploads | web | 上传目录：P24 规则路径（ruleId/importScope，XLSX/CSV/明确分隔符 TXT）或旧 whitespace_txt_v1 兼容路径（无生效规则时）；ownerCode 必填；带 rebuildOfVersionId 的重建仅 admin（operator 403）；接收即落 catalog_import_tasks，失败/中断可查；422 返回行/列/原因 |
| GET | /api/v1/catalog/uploads/{id} | web | 按任务 id 或原上传幂等键查询上传结果（成功/失败均可查；旧成功幂等结果兼容） |
| GET | /api/v1/catalog/versions | web | 不可变版本历史；ownerCode 指定货主，缺省为旧全局目录兼容；createdAt/publishedAt 为 ISO（UTC，P23-14） |
| GET | /api/v1/catalog/versions/{versionId}/source | web | 下载原文件；owner/legacy 版本均可读，不写库 |
| GET | /api/v1/catalog/versions/{versionId}/diff | web | 任意两版游标分页；against缺省沿用基线；不存在404、未校验422 |
| POST | /api/v1/catalog/versions/{versionId}/publish | web | 门禁通过后原子发布；指针、审计、幂等结果同事务 |
| GET | /api/v1/scan/catalog/manifest | web-pda | 设备目录清单：ownerCode 指定货主返回该货主当前已发布目录（发布态/版本/映射计数/条目完整性摘要 entriesSha256）；省略 ownerCode 保留旧全局目录只读兼容；miniapp 403 |
| GET | /api/v1/scan/catalog/legacy/manifest | web-pda | 旧全局目录只读清单（不用于新作业）；miniapp 403 |
| GET | /api/v1/scan/catalog/versions/{versionId}/entries | web-pda | 固定历史版分页；同期发布不会混页 |
| GET | /api/v1/scan/plans/{id}/fact-contexts | web-pda | 事实当时版本、ERP作业行、规格及当前版本差异；不改变事实或摘要 |
| GET | /api/v1/catalog/legacy/overview | web | 旧全局目录冻结概况（只读，不参与新作业查码） |
| GET | /api/v1/catalog/legacy/versions | web | 旧全局目录版本历史（只读） |
| GET | /api/v1/catalog/legacy/versions/{versionId}/entries | web | 旧全局目录版本条目分页回放（只读） |
| GET | /api/v1/catalog/legacy/versions/{versionId}/source | web | 旧全局目录原文件下载（只读） |
| GET | /api/v1/catalog/legacy/barcode-trace | web | 旧全局目录条码轨迹（只读，不跨货主）；versions[].ownerVersionNo 恒为 null（legacy），时间 ISO（UTC） |
| POST | /api/v1/catalog/legacy/versions/{versionId}/copy | web | 旧全局目录复制为货主候选（admin；逐条复制、内容哈希不变） |
| POST | /api/v1/scan/handoffs | pda | 上报不可变队列清单；X-Device-Id 必须匹配 deviceId |
| POST | /api/v1/scan/handoffs/{id}/records | pda | 分块登记原 UUID/原正文/原 SHA；X-Device-Id 必须匹配交接设备 |
| GET | /api/v1/scan/handoffs/{id} | pda | 设备分页拉取不可变上下文；须 X-Device-Id |
| GET | /api/v1/catalog/handoffs | web | 设备、未收妥记录数、未核验旧协议活动 |
| GET | /api/v1/catalog/handoffs/{id} | web | 分页核对原单、条码、版本、重量与收妥情况 |
| POST | /api/v1/catalog/handoffs/{id}/bind | web | 按原单批量补齐 ERP 作业上下文；不改原事实 |
| POST | /api/v1/catalog/handoffs/{id}/clients | web | 实物清点后审计关联旧会话/设备；不清零计数 |
| POST | /api/v1/catalog/handoffs/{id}/confirm | web | 原正文全部收妥、清单完整且旧协议水位未变才确认交接 |
| GET | /api/v1/outbound/trip-summaries | web | 按单据 ids 批量读取趟次 chip 摘要（只读，未知 id 返回 found:false） |
| GET | /api/v1/outbound/{id}/trips | web | 本单全部趟次与当前趟（含每趟 containerNo）；确认前只读作业结果，不写库存 |
| POST | /api/v1/outbound/{id}/trips | web | 开始下一趟；同一单同一时刻只允许一个活动趟 |
| GET | /api/v1/outbound/{id}/trips/{tripId} | web | 读取单趟草稿、柜号与已记合计；不写库存 |
| PATCH | /api/v1/outbound/{id}/trips/{tripId} | web | 保存本趟逐行实发草稿/整趟待补重量，或仅保存/清空本趟柜号（lines 可缺省，status 需随 lines）；不写库存 |
| POST | /api/v1/outbound/{id}/trips/{tripId}/cancel | web | 空车取消本趟并保留原因；有装车记录/待归行时拒绝 |
| POST | /api/v1/outbound/{id}/trips/{tripId}/vehicle | web | 空车换车：原趟取消并保留原车号/原柜号，新趟使用新车号与传入柜号（默认空）；同车号未携带 containerNo 返回旧 unchanged，携带任一 containerNo 返回 422 TRIP_VEHICLE_UNCHANGED（旧库显式非空先 409） |
| GET | /api/v1/outbound/{id}/trips/vehicle-changes | web | 本单空车换车历史（旧趟/旧车号/新车号/原因/人/时间） |
| GET | /api/v1/outbound/{id}/trips/{tripId}/date-corrections | web | 该趟业务日期更正链：原值/后值/原因/操作人/时间与当前有效业务日期 |
| POST | /api/v1/outbound/{id}/trips/{tripId}/date-corrections | web | 按趟更正已确认趟次业务日期；只移动该趟确认流水 effective_date，已关账月 409 |
| POST | /api/v1/outbound/{id}/plan-changes | web | 一次保存取消余量/新增规格/加量减量；保留原行与已确认趟次，不写库存 |
| POST | /api/v1/outbound/{id}/lines/{lineId}/end-pending | web | 结束指定行待发并记录取消量/原因/人/时间；不写库存，最后一行需整单短关 |
| GET | /api/v1/outbound/{id}/trips/{tripId}/pending-items | any | 本趟 006 待归行与按商品小计；只读，不写库存。tripId 可为 active（按当前活动趟解析）；Web 与 pda/miniapp 在线渠道可读 |
| POST | /api/v1/outbound/{id}/trips/{tripId}/pending-items | any | 登记未进正式计划的临时规格实物（006 待归行/待对应计划行）；完整码必须属于当前货主有效目标商品；不写库存、不直接成为有效发货。tripId 可为 active；Web 与 pda/miniapp 在线渠道可写 |
| POST | /api/v1/outbound/{id}/trips/{tripId}/pending-items/{itemId}/assign | web | 把待归行归入正式计划行；保留原来源与撤回痕迹 |
| POST | /api/v1/outbound/{id}/trips/{tripId}/pending-items/{itemId}/revoke | web | 撤回待归行并保留原因；未归行不得确认 |
| POST | /api/v1/inbound/{id}/confirm | web | 明确确认待确认入库单；库存、流水、审计和幂等结果同事务 |
| POST | /api/v1/stock/adjustments | web | 有资格商品库存调整；原因必填，校验当前值，原子记账 |
| GET | /api/v1/stock/by-source | web | 单一商品来源库存与小计；source或scope=inventory二选一，无跨源合计；未归属不小计 |
| GET | /api/v1/stock/by-source/journal | web | 单一商品来源最近流水；source或scope=inventory二选一，不提供合计 |
| GET | /api/v1/document-numbering | web | RK/CK/GZ 编号规则与非占号预览（北京时间）；3 类只读，GZ 只预览不发号 |
| PUT | /api/v1/document-numbering/{kind} | web | 已停用的写入口：固定 3 位，只读；任何修改返回 422 NUMBERING_READ_ONLY |
| GET | /api/v1/stock/journal | web | 最近库存流水；保留原始类型，排除软删 |
| GET | /api/v1/health | 公开 | 本地合成环境健康检查 |
| POST | /api/v1/auth/login | 公开 | 单用户登录；web 使用 HttpOnly Cookie，其他端返回 Bearer |
| GET | /api/v1/auth/me | any | 当前会话 |
| POST | /api/v1/auth/logout | any | 撤销当前会话 |
| GET | /api/v1/outbound | any | 出库列表；keyword 保持单号前缀兼容，加性 search 对单号/车号/收货方名称或编码/货主名称包含 OR 匹配，taskState（all/pending/working/confirmed）按当前活动趟作业项分类并与车号/收货方/货主/仓库/业务 status 组合；withFacets=1 时只读返回完整服务端 counts（应用其他筛选、排除 taskState、不含分页）及每条 taskState/sameVehicleCount（当前全部筛选、不含分页；空车号以单隔离）；服务端分页 |
| POST | /api/v1/outbound | web | 创建待扫码出库计划；不预占库存 |
| PATCH | /api/v1/outbound/{id} | web | 本地 open 计划仅修改车号/备注；保留明细行 ID，已下发或已扫码同样禁止改明细 |
| GET | /api/v1/outbound/{id} | any | 出库详情与逐包实重（Web 含建单人与历史标识） |
| POST | /api/v1/outbound/{id}/confirm | web | shipments 的兼容别名；本次实发扣库，发满自动结单，未发满为部分发货 |
| GET | /api/v1/inbound | web-miniapp | 入库记录分页查询 |
| GET | /api/v1/inbound/{id} | web-miniapp | 入库单详情及商品总重量 |
| POST | /api/v1/inbound | web | 创建待确认入库单；包数、总吨数独立记录，不增加库存 |
| GET | /api/v1/scan/plans | any | PDA 计划列表 |
| GET | /api/v1/scan/plans/{id} | any | 扫码计划及事实摘要 |
| GET | /api/v1/scan/catalog | any | 只读 v1 兼容目录；PDA 旧协议访问计入发布门禁 |
| POST | /api/v1/scan/plans/{id}/facts | pda | 记录不可变扫码事实；同 UUID 同正文重试幂等 |
| POST | /api/v1/scan/plans/{id}/submit | pda | 结束扫码；校验 revision/digest；不比较计划、不改单据状态、不扣库存 |
| GET | /api/v1/stock | any | 只读库存（包数、整数克） |
| GET | /api/v1/audit | web | 近 7 天最近 100 条安全操作记录（含失败尝试） |

统一响应 `{ code, message, data, traceId }`；重量整数克，吨数展示除以 1,000,000，保留四位小数。
Web 确认要求 Cookie + 允许的 Origin，PDA 与小程序 Bearer 会话不能确认库存。
列表常规参数 page/pageSize/status/keyword；主数据列表额外接受 q 并优先于 keyword；结果 data.items/total/page/pageSize。详情含 lines/facts/digest。
# Web 悬浮提示源码清单

改前基线 `47aed42`，以下位置相对 `apps/web/src/`，行号为该提交的行号。254 个受控 TSX 中，135 个文件含 277 个显式 JSX `title`（字面量 54、表达式 223）。不将列定义的 `title:`、生成目录或 SVG 子元素混入属性计数。

| 分类 | 处理方式 |
|---|---|
| D → A（6） | 将 6 个原生操作或原因提示改为支持 hover/focus 的 antd Tooltip；禁用原因不启用按钮。 |
| D → B（2） | 个人名称、选中档案改为仅省略时显示全文。表格默认生成的 title 不在这 8 项中，另验 DOM。 |
| A（14） | 原有 antd 业务提示保留；需要时补焦点触发与可聚焦目标。 |
| C（255） | 保留可见的标题、状态说明和确认问题，不是悬浮提示，不加入 DOM 白名单。 |

| 改前文件:行 | 接收元素／组件 | 当前值（基线） | 分类／处理 |
|---|---|---|---|
| `components/BusinessList/resize-header.tsx:57` | `span` | <code>{columnText.handle}</code> | D → A |
| `features/identity/profile-link.tsx:15` | `Link` | <code>{name}</code> | D → B |
| `features/inbound/editor-lines.tsx:144` | `Button` | <code>{text.copyRow(index)}</code> | D → A |
| `features/inbound/editor-lines.tsx:155` | `Button` | <code>{text.remove(index)}</code> | D → A |
| `features/master-data/select.tsx:61` | `Button` | <code>{t.newItem}</code> | D → A |
| `features/master-data/select.tsx:77` | `span` | <code>{`${item.name} · ${item.code}`}</code> | D → B |
| `features/reports/columns.tsx:46` | `span` | <code>{copy.historicalStock}</code> | D → A |
| `features/stocktake/reveal.tsx:16` | `Button` | <code>{incomplete ? copy.incomplete : undefined}</code> | D → A |
| `components/BusinessList/batch-actions.tsx:89` | `Tooltip` | <code>{excluded.map((row) =&gt; `${row.number}：${row.reason}`).join('；')}</code> | A |
| `components/BusinessList/batch-actions.tsx:100` | `Tooltip` | <code>{!rows.length ? batchText.none : undefined}</code> | A |
| `features/catalog/directory-search-table.tsx:89` | `Tooltip` | <code>{catalogQueryCopy.traceAction}</code> | A |
| `features/corrections/detail-actions.tsx:33` | `Tooltip` | <code>{businessCopy.correctionsDetailActions1}</code> | A |
| `features/messages/menu-label.tsx:13` | `Tooltip` | <code>{t.unknown}</code> | A |
| `features/outbound/shipment-close-actions.tsx:28` | `Tooltip` | <code>{hasRemaining ? text.pendingHint : undefined}</code> | A |
| `features/outbound/shipment-records.tsx:11` | `Tooltip` | <code>{text.printUnavailable}</code> | A |
| `features/reports/chart-cards.tsx:27` | `Tooltip` | <code>{stat.formula}</code> | A |
| `features/reports/report-favorite.tsx:35` | `Tooltip` | <code>{label}</code> | A |
| `features/reports/report-shell.tsx:37` | `Tooltip` | <code>{businessCopy.reportsPrintUnavailable}</code> | A |
| `features/stock/aging-cell.tsx:28` | `Tooltip` | <code>{&lt;AgingDetails {...props} /&gt;}</code> | A |
| `features/stock/available-stock.tsx:8` | `Tooltip` | <code>{shortage ? stockBalanceCopy.shortage : undefined}</code> | A |
| `features/workbench/metric.tsx:20` | `Tooltip` | <code>{title}</code> | A |
| `features/workbench/metric.tsx:26` | `Tooltip` | <code>{title}</code> | A |
| `app.tsx:44` | `Result` | <code>"页面加载失败"</code> | C |
| `components/BusinessList/advanced-filters.tsx:38` | `ProFormGroup` | <code>{filterText.groups[group as keyof typeof groups]}</code> | C |
| `components/BusinessList/advanced-filters.tsx:85` | `Drawer` | <code>{filterText.title}</code> | C |
| `components/BusinessList/batch-actions.tsx:112` | `Modal` | <code>"确认批量撤销"</code> | C |
| `components/BusinessList/batch-actions.tsx:136` | `Alert` | <code>{`${batchText.excluded}（${excluded.length} 张）`}</code> | C |
| `components/BusinessList/batch-actions.tsx:148` | `Alert` | <code>{prepareError}</code> | C |
| `components/BusinessList/batch-actions.tsx:154` | `Alert` | <code>{`完成：成功 ${result.succeeded} 条，失败 ${result.failed} 条`}</code> | C |
| `components/BusinessList/frame.tsx:54` | `PageContainer` | <code>{ &lt;h1 style={{ fontSize: token.fontSizeHeading4, margin: 0 }}&gt; {config.icon &amp;&amp; ( &lt;span style={{ fontSize: token.fontSizeLG, marginInlineEnd: token.marginXS }}&gt;{config.icon}&lt;/span&gt; )} {config.title} &lt;/h1&gt; }</code> | C |
| `components/BusinessList/frame.tsx:113` | `PageShell` | <code>{config.title}</code> | C |
| `components/BusinessList/results.tsx:74` | `SectionTitle` | <code>{config.resultCardTitle}</code> | C |
| `components/RequestError.tsx:63` | `Alert` | <code>{title ?? info.message}</code> | C |
| `components/StatusTag/index.tsx:21` | `Alert` | <code>"此单据的状态含义尚未确认"</code> | C |
| `components/ui/Card.tsx:21` | `AntCard` | <code>{title}</code> | C |
| `features/analysis/analysis-section.tsx:62` | `Alert` | <code>{block.reason}</code> | C |
| `features/analysis/analysis-section.tsx:84` | `Card` | <code>{title}</code> | C |
| `features/analysis/dashboard.tsx:51` | `Alert` | <code>{copy.dataFailed}</code> | C |
| `features/analysis/dashboard.tsx:65` | `PageShell` | <code>{copy.title}</code> | C |
| `features/analysis/derived-sections.tsx:32` | `AnalysisSection` | <code>{copy.aging}</code> | C |
| `features/analysis/derived-sections.tsx:57` | `AnalysisSection` | <code>{copy.turnover}</code> | C |
| `features/analysis/derived-sections.tsx:93` | `AnalysisSection` | <code>{copy.heatmap}</code> | C |
| `features/analysis/duration-section.tsx:19` | `AnalysisSection` | <code>{copy.duration}</code> | C |
| `features/analysis/duration-section.tsx:32` | `Alert` | <code>{copy.noPending}</code> | C |
| `features/analysis/movement-sections.tsx:28` | `AnalysisSection` | <code>{copy.trend}</code> | C |
| `features/analysis/movement-sections.tsx:61` | `AnalysisSection` | <code>{copy.comparison}</code> | C |
| `features/analysis/top-section.tsx:69` | `AnalysisSection` | <code>{copy.tops}</code> | C |
| `features/analysis/top-section.tsx:80` | `TopChart` | <code>{copy.products}</code> | C |
| `features/analysis/top-section.tsx:88` | `TopChart` | <code>{copy.customers}</code> | C |
| `features/analysis/top-section.tsx:96` | `TopChart` | <code>{copy.suppliers}</code> | C |
| `features/audit/events.tsx:69` | `Card` | <code>{t.title}</code> | C |
| `features/audit/filters.tsx:77` | `Drawer` | <code>{t.filters}</code> | C |
| `features/audit/statistics.tsx:26` | `SectionTitle` | <code>{data?.today ? t.today : t.current}</code> | C |
| `features/audit/timeline-view.tsx:23` | `Card` | <code>{&lt;SectionTitle title={`${group.objectLabel} · ${group.objectType}`} /&gt;}</code> | C |
| `features/audit/timeline-view.tsx:23` | `SectionTitle` | <code>{`${group.objectLabel} · ${group.objectType}`}</code> | C |
| `features/auth/login-shell.tsx:19` | `PageShell` | <code>{t.productName}</code> | C |
| `features/auth/login-shell.tsx:29` | `Card` | <code>{&lt;SectionTitle title={t.title} /&gt;}</code> | C |
| `features/auth/login-shell.tsx:29` | `SectionTitle` | <code>{t.title}</code> | C |
| `features/auth/login.tsx:61` | `Alert` | <code>{identityCopy.changed}</code> | C |
| `features/auth/login.tsx:77` | `Alert` | <code>{error}</code> | C |
| `features/catalog/barcode-trace-drawer.tsx:16` | `Drawer` | <code>{`${catalogQueryCopy.traceTitle} · ${barcode ?? ''}`}</code> | C |
| `features/catalog/candidate-abandon.tsx:35` | `Modal` | <code>{copy.abandonTitle}</code> | C |
| `features/catalog/candidate-abandon.tsx:48` | `Alert` | <code>{copy.abandonHint}</code> | C |
| `features/catalog/candidate-evidence.tsx:20` | `Card` | <code>{&lt;SectionTitle title={copy.evidence} /&gt;}</code> | C |
| `features/catalog/candidate-evidence.tsx:20` | `SectionTitle` | <code>{copy.evidence}</code> | C |
| `features/catalog/candidate-evidence.tsx:22` | `Alert` | <code>{copy.evidenceHint}</code> | C |
| `features/catalog/candidate-publish.tsx:13` | `Alert` | <code>{copy.published}</code> | C |
| `features/catalog/candidate.tsx:31` | `Card` | <code>{&lt;SectionTitle title={copy.candidateTitle(version.versionId, status.label)} /&gt;}</code> | C |
| `features/catalog/candidate.tsx:31` | `SectionTitle` | <code>{copy.candidateTitle(version.versionId, status.label)}</code> | C |
| `features/catalog/candidate.tsx:85` | `Alert` | <code>{copy.historyTitle}</code> | C |
| `features/catalog/candidate.tsx:94` | `Alert` | <code>{copy.abandoned}</code> | C |
| `features/catalog/directory-search.tsx:15` | `Card` | <code>{catalogQueryCopy.searchTitle}</code> | C |
| `features/catalog/handoff-bind.tsx:35` | `Alert` | <code>{`待确认商品行 ${pending.length} 条：可按单批量处理，无需逐条点击`}</code> | C |
| `features/catalog/handoff-clients.tsx:14` | `Alert` | <code>"没有待处理的旧设备记录"</code> | C |
| `features/catalog/handoff-clients.tsx:19` | `Alert` | <code>{`还有 ${data.clients.length} 个旧设备记录未处理`}</code> | C |
| `features/catalog/handoff-detail.tsx:13` | `Drawer` | <code>"设备交接明细 · 扫码记录保留"</code> | C |
| `features/catalog/handoff-detail.tsx:16` | `Result` | <code>"仅网页端登录用户可确认交接"</code> | C |
| `features/catalog/handoff-detail.tsx:30` | `Alert` | <code>{`已收妥 ${data.summary.received}/${data.summary.expectedCount} · 未收妥 ${data.summary.unresolved}`}</code> | C |
| `features/catalog/handoff-panel.tsx:24` | `Card` | <code>{&lt;SectionTitle title={businessCopy.catalogSectionHandoff} /&gt;}</code> | C |
| `features/catalog/handoff-panel.tsx:24` | `SectionTitle` | <code>{businessCopy.catalogSectionHandoff}</code> | C |
| `features/catalog/handoff-panel.tsx:35` | `Result` | <code>"仅网页端登录用户可确认交接"</code> | C |
| `features/catalog/handoff-panel.tsx:49` | `Alert` | <code>"解除条件：设备清点完成 + 清单完整 + 扫码记录全部收到 + 商品行已明确 + 没有后续旧设备请求"</code> | C |
| `features/catalog/lookup.tsx:17` | `Card` | <code>{catalogQueryCopy.lookupTitle}</code> | C |
| `features/catalog/overview.tsx:13` | `Card` | <code>{ &lt;SectionTitle title={businessCopy.catalogSectionOverview} extra={ &lt;Toolbar&gt; &lt;StatusTag status={gate.allowed ? '已放行' : '被阻断'} type={gate.allowed ? 'success' : 'warning'} /&gt; &lt;/Toolbar&gt; } /&gt; }</code> | C |
| `features/catalog/overview.tsx:15` | `SectionTitle` | <code>{businessCopy.catalogSectionOverview}</code> | C |
| `features/catalog/overview.tsx:28` | `Alert` | <code>"条码目录只用于扫码查重量，不是库存"</code> | C |
| `features/catalog/overview.tsx:33` | `ProDescriptions` | <code>"服务端当前目录"</code> | C |
| `features/catalog/overview.tsx:55` | `Alert` | <code>"暂不能发布新版本"</code> | C |
| `features/catalog/page.tsx:27` | `PageShell` | <code>"条码目录"</code> | C |
| `features/catalog/page.tsx:28` | `Result` | <code>"请在网页端登录后管理条码目录"</code> | C |
| `features/catalog/page.tsx:33` | `PageShell` | <code>"条码目录"</code> | C |
| `features/catalog/page.tsx:69` | `SectionTitle` | <code>{businessCopy.catalogSectionUpload}</code> | C |
| `features/catalog/page.tsx:79` | `DesignCard` | <code>{candidate?.version ? businessCopy.catalogPage1 : '上传全部条码'}</code> | C |
| `features/catalog/spec-summary.tsx:15` | `Card` | <code>{catalogQueryCopy.summaryTitle}</code> | C |
| `features/catalog/upload.tsx:120` | `Alert` | <code>{result.message}</code> | C |
| `features/catalog/version-history.tsx:36` | `Card` | <code>{&lt;SectionTitle title={businessCopy.catalogSectionVersions} /&gt;}</code> | C |
| `features/catalog/version-history.tsx:36` | `SectionTitle` | <code>{businessCopy.catalogSectionVersions}</code> | C |
| `features/catalog/version-history.tsx:51` | `Drawer` | <code>"目录版本历史"</code> | C |
| `features/catalog/version-history.tsx:55` | `Alert` | <code>"历史版长期保留"</code> | C |
| `features/catalog/version-history.tsx:59` | `Alert` | <code>{base ? copy.comparisonBase(base.versionId) : copy.compareHint}</code> | C |
| `features/catalog/version-history.tsx:106` | `Drawer` | <code>{copy.compareTitle}</code> | C |
| `features/catalog/version-history.tsx:127` | `Card` | <code>{&lt;SectionTitle title={`第 ${version.versionId} 版`} /&gt;}</code> | C |
| `features/catalog/version-history.tsx:127` | `SectionTitle` | <code>{`第 ${version.versionId} 版`}</code> | C |
| `features/corrections/detail-actions.tsx:23` | `Card` | <code>"单据操作"</code> | C |
| `features/corrections/drawer.tsx:65` | `Drawer` | <code>{`数量更正 · ${number}`}</code> | C |
| `features/corrections/drawer.tsx:89` | `Alert` | <code>"包数与吨数独立更正"</code> | C |
| `features/corrections/fields.tsx:23` | `Card` | <code>{`${line.productCode} · ${line.productName}`}</code> | C |
| `features/corrections/summary.tsx:15` | `Card` | <code>"更正与有效数量"</code> | C |
| `features/corrections/summary.tsx:17` | `Alert` | <code>"原单已撤销，更正链已抵消，不再允许更正"</code> | C |
| `features/date-corrections/drawer.tsx:56` | `Drawer` | <code>{text.edit}</code> | C |
| `features/date-corrections/panel.tsx:45` | `Card` | <code>{text.title}</code> | C |
| `features/document-lifecycle/drawer.tsx:42` | `Drawer` | <code>{`${initial.action === 'reverse' ? '撤销误确认' : '作废未入账单据'} · ${initial.number}`}</code> | C |
| `features/document-lifecycle/drawer.tsx:54` | `Alert` | <code>{refreshError &#124;&#124; closeError?.message}</code> | C |
| `features/document-lifecycle/panel.tsx:16` | `Alert` | <code>{closure.action === 'reverse' ? '已撤销确认 · 原单已终结' : '已作废 · 未入账'}</code> | C |
| `features/document-lifecycle/panel.tsx:38` | `Result` | <code>"仅 Web 可处理单据终结"</code> | C |
| `features/document-lifecycle/panel.tsx:43` | `Alert` | <code>{previewError?.message ?? '单据终结预览不可用'}</code> | C |
| `features/document-lifecycle/panel.tsx:49` | `Card` | <code>"纠错与终结"</code> | C |
| `features/document-lifecycle/panel.tsx:54` | `Alert` | <code>"本单暂不能撤销或作废"</code> | C |
| `features/document-lifecycle/preview.tsx:11` | `Alert` | <code>{preview.action === 'reverse' ? '仅纠正误确认，不处理实物退货' : '仅作废未入账单据'}</code> | C |
| `features/document-lifecycle/preview.tsx:17` | `ProDescriptions` | <code>{line.productCode}</code> | C |
| `features/document-lifecycle/preview.tsx:32` | `Alert` | <code>"当前不能执行"</code> | C |
| `features/document-numbering/page.tsx:16` | `Result` | <code>"无权查看编号规则"</code> | C |
| `features/document-numbering/page.tsx:27` | `PageContainer` | <code>"单据编号配置"</code> | C |
| `features/document-numbering/rule-form.tsx:11` | `ProDescriptions` | <code>{rule.kind === 'inbound' ? t.inbound : t.outbound}</code> | C |
| `features/document-numbering/rule-form.tsx:20` | `Alert` | <code>{rule.previewError}</code> | C |
| `features/identity/logout.tsx:11` | `Card` | <code>{t.logoutTitle}</code> | C |
| `features/identity/page.tsx:19` | `PageShell` | <code>{t.title}</code> | C |
| `features/identity/page.tsx:22` | `Alert` | <code>{t.legacyPassword}</code> | C |
| `features/identity/password.tsx:46` | `Card` | <code>{t.password}</code> | C |
| `features/identity/profile.tsx:22` | `Card` | <code>{t.profile}</code> | C |
| `features/identity/sessions.tsx:27` | `Card` | <code>{t.sessions}</code> | C |
| `features/inbound/confirm.tsx:13` | `Alert` | <code>"历史单据 · 仅供查阅"</code> | C |
| `features/inbound/confirm.tsx:16` | `Alert` | <code>"已确认入库"</code> | C |
| `features/inbound/confirm.tsx:23` | `Alert` | <code>"待确认 · 尚未计入库存"</code> | C |
| `features/inbound/confirm.tsx:35` | `Popconfirm` | <code>"确认本单实物及总重量已核对？"</code> | C |
| `features/inbound/detail.tsx:35` | `PageContainer` | <code>{&lt;h1 style={{ fontSize: token.fontSizeHeading4, margin: 0 }}&gt;{data?.receiptNo ?? '入库单详情'}&lt;/h1&gt;}</code> | C |
| `features/inbound/detail.tsx:50` | `Result` | <code>"当前账号无权查看此入库单"</code> | C |
| `features/inbound/detail.tsx:63` | `ProDescriptions` | <code>"入库信息"</code> | C |
| `features/inbound/editor-footer.tsx:36` | `Popconfirm` | <code>{resetPrompt}</code> | C |
| `features/inbound/editor-lines.tsx:147` | `Popconfirm` | <code>{text.confirmRemoval(index)}</code> | C |
| `features/inbound/editor.tsx:70` | `Result` | <code>{text.templateUnavailable}</code> | C |
| `features/inbound/editor.tsx:85` | `PageContainer` | <code>{ &lt;h1&gt; &lt;InboxOutlined /&gt; {text.title} &lt;/h1&gt; }</code> | C |
| `features/inbound/editor.tsx:102` | `Result` | <code>"当前账号无权登记入库"</code> | C |
| `features/maintenance/artifacts-table.tsx:47` | `Card` | <code>{&lt;SectionTitle title={t.artifacts} /&gt;}</code> | C |
| `features/maintenance/artifacts-table.tsx:47` | `SectionTitle` | <code>{t.artifacts}</code> | C |
| `features/maintenance/error-notice.tsx:11` | `Alert` | <code>{title ?? info.message}</code> | C |
| `features/maintenance/health-card.tsx:23` | `Card` | <code>{&lt;SectionTitle title={title} /&gt;}</code> | C |
| `features/maintenance/health-card.tsx:23` | `SectionTitle` | <code>{title}</code> | C |
| `features/maintenance/health-tab.tsx:31` | `MaintenanceError` | <code>{healthError instanceof ApiError &amp;&amp; healthError.status === 503 ? t.databaseUnavailable : t.unavailable}</code> | C |
| `features/maintenance/health-tab.tsx:49` | `HealthCard` | <code>{t.database}</code> | C |
| `features/maintenance/health-tab.tsx:55` | `HealthCard` | <code>{t.disk}</code> | C |
| `features/maintenance/health-tab.tsx:61` | `HealthCard` | <code>{t.http}</code> | C |
| `features/maintenance/health-tab.tsx:71` | `HealthCard` | <code>{t.recentBackup}</code> | C |
| `features/maintenance/jobs-table.tsx:18` | `Card` | <code>{&lt;SectionTitle title={t.jobs} /&gt;}</code> | C |
| `features/maintenance/jobs-table.tsx:18` | `SectionTitle` | <code>{t.jobs}</code> | C |
| `features/maintenance/page.tsx:10` | `PageShell` | <code>{t.title}</code> | C |
| `features/maintenance/restore-confirm.tsx:34` | `Modal` | <code>{t.title}</code> | C |
| `features/maintenance/restore-confirm.tsx:46` | `Alert` | <code>{t.warning}</code> | C |
| `features/maintenance/restore-confirm.tsx:57` | `Alert` | <code>{artifact.hasBaseline ? t.baseline : t.noBaseline}</code> | C |
| `features/maintenance/restore-detail.tsx:13` | `Modal` | <code>{t.report}</code> | C |
| `features/maintenance/restore-detail.tsx:34` | `Alert` | <code>{detail.job.error}</code> | C |
| `features/maintenance/restore-detail.tsx:36` | `Alert` | <code>{t.preserved}</code> | C |
| `features/maintenance/restore-report.tsx:15` | `Alert` | <code>{report.outcome === 'limited' &amp;&amp; report.baselineAt ? t.legacyLimited : t.outcome[report.outcome]}</code> | C |
| `features/maintenance/retention-panel.tsx:31` | `Card` | <code>{&lt;SectionTitle title={t.policy} /&gt;}</code> | C |
| `features/maintenance/retention-panel.tsx:31` | `SectionTitle` | <code>{t.policy}</code> | C |
| `features/maintenance/retention-panel.tsx:46` | `Alert` | <code>{t.cleanResult(result.deleted.length, result.retained)}</code> | C |
| `features/maintenance/retention-panel.tsx:67` | `Modal` | <code>{t.confirmClean}</code> | C |
| `features/master-data/catalog-table.tsx:63` | `Popconfirm` | <code>{`确认${row.active ? '停用' : '启用'} ${row.name}？`}</code> | C |
| `features/master-data/catalog-table.tsx:124` | `SectionTitle` | <code>{businessCopy.masterDataCatalogTable2}</code> | C |
| `features/master-data/contact-drawer.tsx:23` | `Drawer` | <code>{t.contacts}</code> | C |
| `features/master-data/contact-drawer.tsx:57` | `Popconfirm` | <code>{row.active ? t.confirmDisable : t.confirmEnable}</code> | C |
| `features/master-data/contact-editor.tsx:32` | `DrawerForm` | <code>{editing ? t.edit : t.newContact}</code> | C |
| `features/master-data/item-editor.tsx:63` | `DrawerForm` | <code>{editing ? `${editing.name} · ${t.edit}` : t.newItem}</code> | C |
| `features/master-data/page.tsx:14` | `PageShell` | <code>{t.title}</code> | C |
| `features/master-data/vehicle-editor.tsx:25` | `DrawerForm` | <code>{editing ? t.edit : t.newVehicle}</code> | C |
| `features/master-data/vehicle-table.tsx:41` | `SectionTitle` | <code>{t.vehicles}</code> | C |
| `features/master-data/vehicle-table.tsx:72` | `Popconfirm` | <code>{row.active ? t.confirmDisable : t.confirmEnable}</code> | C |
| `features/messages/page.tsx:15` | `PageShell` | <code>{t.title}</code> | C |
| `features/messages/page.tsx:26` | `Alert` | <code>{page.readError.message}</code> | C |
| `features/messages/results.tsx:16` | `Alert` | <code>{t.error}</code> | C |
| `features/messages/scan-health.tsx:7` | `Card` | <code>{&lt;SectionTitle title={t.scan} /&gt;}</code> | C |
| `features/messages/scan-health.tsx:7` | `SectionTitle` | <code>{t.scan}</code> | C |
| `features/messages/scan-health.tsx:11` | `Alert` | <code>{scan.reason}</code> | C |
| `features/outbound/actual-confirm-content.tsx:43` | `Alert` | <code>{text.notice(data.nextSeq)}</code> | C |
| `features/outbound/confirm.tsx:33` | `Card` | <code>{text.title}</code> | C |
| `features/outbound/confirm.tsx:46` | `Alert` | <code>{text.stale}</code> | C |
| `features/outbound/detail.tsx:29` | `Alert` | <code>{orderError?.message ?? '计划不存在'}</code> | C |
| `features/outbound/detail.tsx:62` | `ProDescriptions` | <code>"出库信息"</code> | C |
| `features/outbound/editor.tsx:43` | `Alert` | <code>"当前计划已提交或处理完成，不能编辑。"</code> | C |
| `features/outbound/shipment-dialog.tsx:52` | `Modal` | <code>{text.review}</code> | C |
| `features/outbound/shipment-entry.tsx:45` | `Alert` | <code>{text.inputHint}</code> | C |
| `features/outbound/shipment-records.tsx:9` | `Card` | <code>{text.records}</code> | C |
| `features/outbound/short-close-dialog.tsx:34` | `Modal` | <code>{`${text.shortTitle} · ${number}`}</code> | C |
| `features/outbound/short-close-dialog.tsx:48` | `Alert` | <code>{text.shortHint}</code> | C |
| `features/reports/chart-panel.tsx:64` | `Card` | <code>{presentation.title}</code> | C |
| `features/reports/context-bar.tsx:27` | `Alert` | <code>{businessCopy.reportsBalanceUnverifiable}</code> | C |
| `features/reports/derived-summary.tsx:20` | `Alert` | <code>{props.incomplete ? `未完结 · ${props.fromDay} 至 ${props.toDay}（今天不计入完整日）` : `完整期间 · ${props.fromDay} 至 ${props.toDay}`}</code> | C |
| `features/reports/derived-summary.tsx:23` | `Descriptions` | <code>"筛选范围合计"</code> | C |
| `features/reports/reconciliation.tsx:36` | `Alert` | <code>{`${balance.checkState} · ${report.unverifiedCells} / ${report.totalCells} 个仓库商品单元不可验证`}</code> | C |
| `features/reports/report-shell.tsx:23` | `PageShell` | <code>{title}</code> | C |
| `features/reports/visual-filters.tsx:67` | `Drawer` | <code>{copy.drawer}</code> | C |
| `features/scan-workbench/progress.tsx:42` | `Alert` | <code>{text.over(-data.difference.packages)}</code> | C |
| `features/scan-workbench/workbench.tsx:43` | `Drawer` | <code>{ &lt;&gt; &lt;BarcodeOutlined /&gt; {text.title} · {order.orderNo} &lt;/&gt; }</code> | C |
| `features/scan-workbench/workbench.tsx:55` | `Alert` | <code>{text.notice}</code> | C |
| `features/scan-workbench/workbench.tsx:56` | `Alert` | <code>{text.readonly}</code> | C |
| `features/scan-workbench/workbench.tsx:57` | `Alert` | <code>{text.closed}</code> | C |
| `features/stock/adjustment-drawer.tsx:86` | `Drawer` | <code>"库存调整 · 库存商品"</code> | C |
| `features/stock/adjustment-drawer.tsx:96` | `ProDescriptions` | <code>{row.productName ?? row.productCode}</code> | C |
| `features/stock/adjustment-drawer.tsx:108` | `Alert` | <code>"库存调整已入账"</code> | C |
| `features/stock/adjustment-drawer.tsx:122` | `Alert` | <code>"提交将直接调整库存"</code> | C |
| `features/stock/adjustment-drawer.tsx:138` | `Alert` | <code>{reloadError}</code> | C |
| `features/stock/adjustment-fields.tsx:43` | `Alert` | <code>"调整后预览（尚未提交）"</code> | C |
| `features/stock/journal-detail.tsx:15` | `Drawer` | <code>"库存流水依据"</code> | C |
| `features/stock/journal-detail.tsx:18` | `Alert` | <code>{ row.evidenceKind === 'transaction' ? businessCopy.stockJournalDetail1 : row.evidenceKind === 'source-snapshot' ? businessCopy.stockJournalDetail2 : '旧记录未保存前后值，不推算历史' }</code> | C |
| `features/stock/journal.tsx:19` | `Card` | <code>{&lt;SectionTitle title={stockPageCopy.recentSection} /&gt;}</code> | C |
| `features/stock/journal.tsx:19` | `SectionTitle` | <code>{stockPageCopy.recentSection}</code> | C |
| `features/stock/journal.tsx:34` | `Result` | <code>"无权查看库存流水"</code> | C |
| `features/stock/list-subtotal.tsx:10` | `Card` | <code>{&lt;SectionTitle title={stockPageCopy.overviewSection} /&gt;}</code> | C |
| `features/stock/list-subtotal.tsx:10` | `SectionTitle` | <code>{stockPageCopy.overviewSection}</code> | C |
| `features/stock/list-subtotal.tsx:12` | `ProDescriptions` | <code>{stockPageCopy.overviewDataTitle}</code> | C |
| `features/stock/movement-drawer.tsx:31` | `Drawer` | <code>{`${copy.title} · ${row.productName ?? row.productCode}`}</code> | C |
| `features/stock/movement-page.tsx:54` | `PageShell` | <code>{copy.title}</code> | C |
| `features/stock/movement-page.tsx:56` | `Card` | <code>{&lt;SectionTitle title={copy.title} /&gt;}</code> | C |
| `features/stock/movement-page.tsx:56` | `SectionTitle` | <code>{copy.title}</code> | C |
| `features/stock/movement-page.tsx:68` | `Alert` | <code>{copy.queryInvalid}</code> | C |
| `features/stock/source-panel.tsx:12` | `Result` | <code>"无权查看 商品库存"</code> | C |
| `features/stock/source-panel.tsx:18` | `Alert` | <code>"商品库存加载失败，已停止展示旧数据"</code> | C |
| `features/stock/source-table.tsx:42` | `ProDescriptions` | <code>"库存商品 · 库存汇总"</code> | C |
| `features/stocktake/create.tsx:38` | `PageContainer` | <code>{ &lt;span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}&gt; &lt;AuditOutlined style={{ fontSize: fontSize.cardTitle }} /&gt; 新建库存盘点 &lt;/span&gt; }</code> | C |
| `features/stocktake/create.tsx:51` | `Alert` | <code>"开始后暂停该仓库存写入"</code> | C |
| `features/stocktake/detail.tsx:29` | `PageContainer` | <code>{ &lt;span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}&gt; &lt;AuditOutlined style={{ fontSize: fontSize.cardTitle }} /&gt; {take?.number ?? '盘点详情'} &lt;/span&gt; }</code> | C |
| `features/stocktake/detail.tsx:60` | `Alert` | <code>{stocktakeCopy.hiddenDescription}</code> | C |
| `features/stocktake/detail.tsx:65` | `Alert` | <code>{`${take.warehouseName} 暂停确认中`}</code> | C |
| `features/stocktake/detail.tsx:71` | `ProDescriptions` | <code>{take.visibility === 'hidden' ? stocktakeCopy.hiddenSummary : businessCopy.stocktakeDetail2}</code> | C |
| `features/stocktake/discovery-delete.tsx:32` | `Modal` | <code>{t.confirmDelete}</code> | C |
| `features/stocktake/discovery-delete.tsx:50` | `Alert` | <code>{mutation.error.message}</code> | C |
| `features/stocktake/discovery-drawer.tsx:79` | `Drawer` | <code>{line ? t.edit : t.register}</code> | C |
| `features/stocktake/discovery-drawer.tsx:97` | `Alert` | <code>{reloadError &#124;&#124; mutation.error?.message}</code> | C |
| `features/stocktake/list.tsx:61` | `PageContainer` | <code>{ &lt;span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}&gt; &lt;AuditOutlined style={{ fontSize: fontSize.cardTitle }} /&gt; 库存盘点 &lt;/span&gt; }</code> | C |
| `features/stocktake/post-drawer.tsx:48` | `Drawer` | <code>{`人工核对回写 · ${take.number}`}</code> | C |
| `features/stocktake/post-drawer.tsx:59` | `Alert` | <code>{`差异 ${take.changedCount} 行：${take.packagesDelta} 包 / ${tonnes(take.weightDeltaGrams)} 吨`}</code> | C |
| `features/stocktake/post-drawer.tsx:63` | `Alert` | <code>{b.message}</code> | C |
| `features/stocktake/post-drawer.tsx:70` | `Alert` | <code>"存在未入账收发货，默认禁止回写"</code> | C |
| `features/stocktake/post-drawer.tsx:86` | `Alert` | <code>{refreshError &#124;&#124; postError?.message}</code> | C |
| `features/stocktake/query-state.tsx:13` | `Result` | <code>"此客户端无权盘点"</code> | C |
| `features/stocktake/query-state.tsx:19` | `Alert` | <code>"盘点数据加载失败"</code> | C |
| `features/stocktake/reading-drawer.tsx:54` | `Drawer` | <code>{`实盘录入 · ${line.productName}`}</code> | C |
| `features/stocktake/reading-drawer.tsx:73` | `Alert` | <code>{reloadError &#124;&#124; saveError?.message}</code> | C |
| `features/stocktake/reveal.tsx:38` | `Modal` | <code>{copy.revealTitle}</code> | C |
| `features/stocktake/reveal.tsx:50` | `Alert` | <code>{copy.revealDescription}</code> | C |
| `features/stocktake/void-drawer.tsx:31` | `Drawer` | <code>"作废盘点并释放暂停"</code> | C |
| `features/stocktake/void-drawer.tsx:39` | `Alert` | <code>"作废不修改库存、不写库存流水"</code> | C |
| `features/web-exports/job-view.tsx:43` | `Alert` | <code>{job.error}</code> | C |
| `features/web-exports/job-view.tsx:54` | `Alert` | <code>{`完整文件已生成：${job.total} ${job.schema === 'matched_lines' ? '行' : '条'}。合计仅包含本次导出范围。`}</code> | C |
| `features/web-exports/job-view.tsx:61` | `Descriptions` | <code>"本次导出合计"</code> | C |
| `features/web-exports/panel.tsx:44` | `Drawer` | <code>"导出当前列表"</code> | C |
| `features/web-lists/audit-detail.tsx:17` | `Drawer` | <code>{t.detail}</code> | C |
| `features/web-lists/audit-detail.tsx:50` | `Alert` | <code>{ entry.result === '已取消' ? t.cancelledHelp : entry.result === '结果待核实' ? t.uncertainHelp : t.missingHelp }</code> | C |
| `features/web-lists/audit-detail.tsx:59` | `Card` | <code>{&lt;SectionTitle title={t.field} /&gt;}</code> | C |
| `features/web-lists/audit-detail.tsx:59` | `SectionTitle` | <code>{t.field}</code> | C |
| `features/workbench/activity.tsx:10` | `Section` | <code>{copy.vehicles}</code> | C |
| `features/workbench/activity.tsx:36` | `Section` | <code>{copy.recent}</code> | C |
| `features/workbench/activity.tsx:41` | `Section` | <code>{copy.shortcuts}</code> | C |
| `features/workbench/evidence.tsx:11` | `Section` | <code>{copy.catalog}</code> | C |
| `features/workbench/evidence.tsx:16` | `Section` | <code>{copy.handoff}</code> | C |
| `features/workbench/evidence.tsx:27` | `Alert` | <code>{copy.catalogExpired}</code> | C |
| `features/workbench/kpis.tsx:15` | `Card` | <code>{&lt;Link to={`/${kind}`}&gt;{copy[kind]}&lt;/Link&gt;}</code> | C |
| `features/workbench/kpis.tsx:43` | `Card` | <code>{&lt;a href="#workbench-todos"&gt;{copy.pending}&lt;/a&gt;}</code> | C |
| `features/workbench/kpis.tsx:50` | `Card` | <code>{&lt;Link to="/stocktakes?status=counting"&gt;{copy.stocktake}&lt;/Link&gt;}</code> | C |
| `features/workbench/page.tsx:20` | `Alert` | <code>{copy.partial}</code> | C |
| `features/workbench/page.tsx:38` | `PageShell` | <code>{copy.title}</code> | C |
| `features/workbench/page.tsx:47` | `Alert` | <code>{copy.failed}</code> | C |
| `features/workbench/section.tsx:21` | `Card` | <code>{title}</code> | C |
| `features/workbench/section.tsx:25` | `Alert` | <code>{block.reason ?? copy.failed}</code> | C |
| `features/workbench/todos.tsx:36` | `Section` | <code>{copy.todos}</code> | C |
| `features/workbench/trend.tsx:14` | `Card` | <code>{copy.trend}</code> | C |
| `pages/404.tsx:4` | `Result` | <code>"页面不存在"</code> | C |

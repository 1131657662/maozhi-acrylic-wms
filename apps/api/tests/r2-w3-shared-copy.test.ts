import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCOUNT_TEXT,
  MINIAPP_TEXT,
  PAYLOAD_TOO_LARGE_MESSAGE,
  LARGE_BODY_BUSY_MESSAGE,
  REPORT_EXPORT_EXPIRED,
  accountingPeriodStatusLabels,
  accountingPeriodStatusSchema,
  accountingPeriodText,
  agingBandLabels,
  auditAction,
  auditActionCategory,
  auditActions,
  auditObjectNames,
  catalogExportCopy,
  catalogLegacyCopy,
  catalogP24Copy,
  cycleCountCopy,
  cycleCountLayerSchema,
  cycleCountReadingFilterSchema,
  cycleCountStatusLabels,
  cycleCountStatusSchema,
  discoveryCopy,
  inventoryLayerCopy,
  inventoryLayerLabel,
  messageCopy,
  ownerCapabilityCopy,
  payloadTooLargeMessage,
  postCycleCountSchema,
  publicReportText,
  reportTypeLabels,
  statementDirectionLabels,
  statementLineKindLabels,
  statementResultLabels,
  statementStatusLabels,
  statementStatusSchema,
  statementText,
  STOCK_AS_OF_EXPORT_HEADERS,
  STOCK_AS_OF_PRODUCT_HEADERS,
  STOCK_AS_OF_RECONCILIATION_HEADERS,
  STOCK_AS_OF_WAREHOUSE_HEADERS,
  stockAsOfCopy,
  stockDisplayPlanCopy,
  stocktakeCopy,
  tripDateCorrectionText,
  tripStatusLabels,
  workbenchCopy,
} from '@wms/contracts';

/** R2 新禁用/旧内部词（仅检查用户可见文案；内部注释/枚举不含在内）。 */
const LEGACY_VISIBLE = /聚合层|件重桶|桶键|实桶|影子桶|全部层|具体件重|口径|快照|回写|落库|反写|流水水位|重述视图|入账视图/;

function collectStrings(value: unknown, out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof value === 'string') {
    out.push(value);
    return out;
  }
  if (value && typeof value === 'object') {
    if (seen.has(value)) return out;
    seen.add(value);
    for (const child of Object.values(value as Record<string, unknown>)) collectStrings(child, out, seen);
  }
  return out;
}

function assertNoLegacy(value: unknown, label: string): void {
  const hits = collectStrings(value).filter((text) => LEGACY_VISIBLE.test(text));
  assert.deepEqual(hits, [], `${label} 仍含旧内部词`);
}

test('R2-W3 inventory-layer：层名按业务词输出且内部键/枚举不变', () => {
  assert.deepEqual(Object.keys(inventoryLayerCopy), ['aggregate', 'bucket', 'total']);
  assert.equal(inventoryLayerCopy.aggregate, '按包数和吨数登记');
  assert.equal(inventoryLayerCopy.bucket, '按件重登记');
  assert.equal(inventoryLayerCopy.total, '全部库存');
  assert.equal(inventoryLayerLabel('aggregate'), '按包数和吨数登记');
  assert.equal(inventoryLayerLabel('bucket'), '按件重登记');
  assert.equal(inventoryLayerLabel(null), '按包数和吨数登记');
  assert.equal(inventoryLayerLabel(undefined), '按包数和吨数登记');
  assertNoLegacy(inventoryLayerCopy, 'inventoryLayerCopy');
});

test('R2-W3 stocktake-copy：盘点层名/说明/字段按词表改写，保留两类计量边界', () => {
  assert.equal(stocktakeCopy.layerAggregate, '按包数和吨数盘点');
  assert.equal(stocktakeCopy.layerBucket, '按件重盘点');
  assert.equal(
    stocktakeCopy.aggregateOnlyHint,
    '本次只盘点按包数和吨数登记的库存，分别核对包数和吨数。按件重登记的库存不在本单范围内。',
  );
  assert.equal(
    stocktakeCopy.bucketOnlyHint,
    '本次按批号、等级和单件重量分别清点件数。按包数和吨数登记的库存不在本单范围内。',
  );
  assert.equal(stocktakeCopy.bucketBlindUnsupported, '按件重盘点暂不支持盲盘，请选择明盘。');
  assert.equal(stocktakeCopy.bucketExportUnsupported, '按件重盘点暂不支持导出。');
  assert.equal(stocktakeCopy.bucketEmpty, '所选范围暂无按件重登记的库存，请核对仓库和商品。');
  assert.equal(stocktakeCopy.pieceWeight, '单件重量（kg）');
  assert.equal(stocktakeCopy.revealFirst, '请先核对并揭示，再预览或将盘点结果记入库存');
  assert.equal(stocktakeCopy.open, '明盘');
  assert.equal(stocktakeCopy.blind, '盲盘');
  assert.equal(stocktakeCopy.revealConfirm, '确认揭示');
  assertNoLegacy(stocktakeCopy, 'stocktakeCopy');
});

test('R2-W3 cycle-count：说明/动作/层名/提示/状态词按词表改写，枚举与校验不变', () => {
  assert.deepEqual(cycleCountLayerSchema.options, ['aggregate', 'bucket']);
  assert.deepEqual(cycleCountStatusSchema.options, ['counting', 'completed', 'voided']);
  assert.deepEqual(cycleCountReadingFilterSchema.options, ['all', 'unrecorded', 'changed']);
  assert.deepEqual(cycleCountStatusLabels, { counting: '盘点中', completed: '已完成', voided: '已作废' });

  assert.equal(cycleCountCopy.layerAggregate, '按包数和吨数盘点');
  assert.equal(cycleCountCopy.layerBucket, '按件重盘点');
  assert.equal(cycleCountCopy.aggregateHint, '本次只抽盘按包数和吨数登记的库存，不盘按件重登记的库存。');
  assert.equal(cycleCountCopy.bucketHint, '请按批号、等级和单件重量分别清点件数。本次只盘点按件重登记的库存。');
  assert.equal(cycleCountCopy.bucketBlindUnsupported, '按件重抽盘暂不支持盲盘，请选择明盘。');
  assert.equal(cycleCountCopy.bucketEmpty, '所选范围暂无按件重登记的库存，请核对仓库和商品。');
  assert.equal(cycleCountCopy.bucket, '批号 / 等级 / 单件重量');
  assert.equal(cycleCountCopy.post, '记入库存');
  assert.equal(cycleCountCopy.postTitle, '确认将实盘差异记入库存？');
  assert.equal(cycleCountCopy.voidTitle, '确认作废该循环盘点？');
  assert.match(cycleCountCopy.postDescription, /零差异不写流水/);
  assert.match(cycleCountCopy.voidDescription, /作废不改库存/);
  assert.match(cycleCountCopy.lockedHint, /暂停/);
  assertNoLegacy(cycleCountCopy, 'cycleCountCopy');

  // 校验规则仍是必填：仅提示文案更新。
  const blankReason = postCycleCountSchema.safeParse({
    expectedToken: '0'.repeat(64),
    expectedRevision: 0,
    reason: '   ',
  });
  assert.equal(blankReason.success, false);
  if (!blankReason.success) assert.equal(blankReason.error.issues[0]?.message, '记入库存原因必填');
  const valid = postCycleCountSchema.safeParse({
    expectedToken: '0'.repeat(64),
    expectedRevision: 0,
    reason: '盘点差异核对无误',
  });
  assert.equal(valid.success, true);
});

test('R2-W3 message-copy：消息提醒文案更新，模板变量与未触达键保留', () => {
  assert.equal(messageCopy.allReadScope, '将所有尚未解除的未读消息标为已读，包括筛选后没显示的消息。');
  assert.equal(
    messageCopy.pendingOutbound,
    '已结束扫码超过 2 小时。请在网页核对本趟装车明细，可直接采用、调整或手填实发数量，再确认发货。',
  );
  assert.equal(messageCopy.overdueBody, '结束扫码已满7天，仍未发完。请查看出库单，核对已发数量和剩余计划。');
  assert.equal(messageCopy.stocktakeBody, '该仓库因盘点暂停收发货入账已满24小时，请打开盘点单继续核对。');
  assert.equal(messageCopy.catalogBody, '最近一次发布条码目录已满30天，请核对各货主的条码和件重是否需要更新。');
  assert.equal(
    messageCopy.stockBody,
    '有商品的库存包数或吨数为负，请核对该商品的出入库和调整记录。此提醒不会改动库存。',
  );
  assert.equal(messageCopy.difference('PD-001'), '盘点单 PD-001 的实盘包数与账面包数相差较大');
  assert.equal(messageCopy.differenceBody, '已录入商品的包数差异超过提示标准，请复核实盘包数和账面包数。');
  assert.equal(messageCopy.scanFailed, '这次检查新消息未完成，系统会在下一轮重试。');

  // 未在本批处置范围的键/函数保持原值，确认没有机械替换。
  assert.equal(messageCopy.unreadCount(3), '未读 3 条');
  assert.equal(messageCopy.pendingInbound, '入库登记已超过2小时，请核对后确认入库。');
  assert.deepEqual(Object.keys(messageCopy.scanStatuses), ['unknown', 'succeeded', 'failed', 'running', 'interrupted']);
  assert.equal(messageCopy.scanStatuses.succeeded, '成功');
  assertNoLegacy({ ...messageCopy, difference: undefined }, 'messageCopy');
});

test('R2-W3 workbench-copy：统计说明改写并保留 1 件 = 1 包与重量合计口径', () => {
  assert.equal(workbenchCopy.basis, '按入账日期统计两种计量方式的库存。1 件按 1 包计，重量按各件实际重量合计。');
  assert.match(workbenchCopy.basis, /1 件按 1 包计/);
  assert.equal(workbenchCopy.title, '工作台');
  assert.equal(workbenchCopy.retry, '重试');
  assert.equal(workbenchCopy.evidenceNote, '仅展示已登记证据；扫码不参与库存计算。设备实时队列不支持。');
  assertNoLegacy(workbenchCopy, 'workbenchCopy');
});

test('R2-W3 catalog-exports：错误清单表头/说明更新，列键与版本格式不变', () => {
  assert.equal(catalogExportCopy.weight, '单件重量（千克）');
  assert.equal(catalogExportCopy.tooManyErrors, '有超过 500 条错误，清单只列出前 500 条。请先修改这些行，再重新上传。');
  assert.equal(catalogExportCopy.line, '原文件行号');
  assert.equal(catalogExportCopy.raw, '原文件中这一行的内容');
  assert.equal(catalogExportCopy.barcode, '条码');
  assert.equal(catalogExportCopy.spec, '规格');
  assert.equal(catalogExportCopy.productCode, '商品编码');
  assert.equal(catalogExportCopy.version, '版本');
  assert.equal(catalogExportCopy.versionLabel(3), '第 3 版');
  assert.equal(catalogExportCopy.reason, '原因');
  assertNoLegacy(catalogExportCopy, 'catalogExportCopy');
});

test('R2-W3 owner-statements/accounting-periods：业务提示更新，状态/版式枚举与标签不变', () => {
  assert.equal(statementText.notMigrated, '当前系统暂不支持货主对账单。请联系管理员升级后再试。');
  assert.equal(statementText.noChanges, '本月明细与上一版相同，无需生成更正版。请核对业务月份和更正记录。');
  assert.equal(
    statementText.versionConflict,
    '这份月单已有新版本。请刷新查看最新版，核对后再决定是否生成更正版。',
  );
  assert.deepEqual(statementStatusLabels, { original: '原版', correction: '更正版' });
  assert.deepEqual(statementDirectionLabels, { inbound: '入库', outbound: '出库' });
  assert.deepEqual(statementLineKindLabels, { fact: '事实', correction: '更正' });
  assert.deepEqual(statementResultLabels, { created: '已生成', unchanged: '无变化', skipped: '已跳过', failed: '失败' });
  assert.deepEqual(statementStatusSchema.options, ['original', 'correction']);
  assertNoLegacy(statementText, 'statementText');
  assertNoLegacy({ ...statementStatusLabels, ...statementDirectionLabels, ...statementLineKindLabels, ...statementResultLabels }, 'statement labels');

  assert.equal(accountingPeriodText.future, '只能对本月或更早的月份关账，请重新选择月份。');
  assert.equal(accountingPeriodText.alreadyClosed, '该期间已关账，未重复生成关账记录');
  assert.equal(accountingPeriodStatusLabels.open, '开启');
  assert.equal(accountingPeriodStatusLabels.closed, '已关账');
  assert.deepEqual(accountingPeriodStatusSchema.options, ['open', 'closed']);
  assert.equal(accountingPeriodText.notClosed, '该期间处于开启状态，没有可重开的关账记录');
  assertNoLegacy(accountingPeriodText, 'accountingPeriodText');
});

test('R2-W3 audit-registry：操作记录标签按词表改写，动作键/kind/分类/字段不变', () => {
  assert.equal(auditAction('scan.conflict').label, '记录同一次扫码提交的内容不一致');
  assert.equal(auditAction('cycle_count.post').label, '将循环盘点结果记入库存账');
  assert.equal(auditAction('maintenance.restore').label, '创建单独恢复备份的任务');
  assert.equal(auditAction('maintenance.restore.import').label, '备份已导入单独的恢复副本');
  assert.equal(auditAction('stock.bucket_switch.create').label, '准备将按包记录的库存改为按单件重量记录');
  assert.equal(auditAction('stock.bucket_switch.promote').label, '确认将按包记录的库存改为按单件重量记录');
  assert.equal(auditAction('stock.bucket_switch.abort').label, '中止库存计量方式变更（按包改为按单件重量）');
  assert.equal(auditAction('stock.bucket_switch.supersede').label, '接手库存计量方式变更（按包改为按单件重量）');

  // 内部动作 code / kind / dangerous / category / fields 一律不改。
  assert.deepEqual(
    { kind: auditAction('scan.conflict').kind, dangerous: auditAction('scan.conflict').dangerous, category: auditAction('scan.conflict').category, fields: auditAction('scan.conflict').fields },
    { kind: 'outbound', dangerous: false, category: 'business', fields: ['factId', 'reasonCode'] },
  );
  for (const [action, kind, dangerous, category] of [
    ['cycle_count.post', 'cycle-count', true, 'business'],
    ['maintenance.restore', 'maintenance', true, 'business'],
    ['maintenance.restore.import', 'maintenance', false, 'business'],
    ['stock.bucket_switch.create', 'stock', false, 'configuration'],
    ['stock.bucket_switch.promote', 'stock', true, 'configuration'],
    ['stock.bucket_switch.abort', 'stock', true, 'configuration'],
    ['stock.bucket_switch.supersede', 'stock', true, 'configuration'],
  ] as const) {
    assert.equal(auditAction(action).kind, kind, action);
    assert.equal(auditAction(action).dangerous, dangerous, action);
    assert.equal(auditAction(action).category, category, action);
    assert.equal(auditActionCategory(action), category, action);
    assert.ok(Object.hasOwn(auditActions, action), action);
  }
  assert.ok(auditAction('stock.bucket_switch.promote').fields.includes('shadowKeys'));
  assert.equal(auditAction('not.registered.action').label, '未识别');
  assert.equal(auditActionCategory('not.registered.action'), 'business');
  assert.equal(auditObjectNames['master.suppliers'], '货主');
  assert.equal(auditObjectNames['master.owners'], '货主');
  assert.equal(auditObjectNames['cycle-count'], '循环盘点');
  assert.equal(auditAction('outbound.confirm').label, '确认出库');
  assertNoLegacy(auditActions, 'auditActions labels');
  assertNoLegacy(auditObjectNames, 'auditObjectNames');
});

test('R2-W3 request-limits：R1 已合规文案保持不变（不重开、不新增豁免）', () => {
  assert.equal(PAYLOAD_TOO_LARGE_MESSAGE, '本次提交内容过大，未提交；已填写的内容仍在，请适当精简后重试。');
  assert.ok(!PAYLOAD_TOO_LARGE_MESSAGE.includes('分批'));
  assert.equal(payloadTooLargeMessage('bucketCommand', 999, 888), PAYLOAD_TOO_LARGE_MESSAGE);
  assert.equal(LARGE_BODY_BUSY_MESSAGE, '当前正在处理其他大体积提交，本次提交未执行，请稍后重试。');
  assertNoLegacy([PAYLOAD_TOO_LARGE_MESSAGE, LARGE_BODY_BUSY_MESSAGE], 'request-limits messages');
});

test('R2-W3 其它共享契约（报表/盘点/目录/账号/升级提示/截止）：可见旧词改写，脱敏与门禁不变', () => {
  // 报表说明脱敏：只改替换提示词，不改 UUID/64 位 hex 过滤规则。
  assert.equal(REPORT_EXPORT_EXPIRED, '数据已变化，请刷新后重新导出');
  const redacted = publicReportText(`id 123e4567-e89b-12d3-a456-426614174000 token ${'a'.repeat(64)} end`);
  assert.equal(redacted, 'id （追踪信息已隐藏） token （已隐藏的数据标识） end');
  assert.equal(publicReportText('普通文本不变'), '普通文本不变');
  assert.ok(!redacted.includes('快照'));
  assert.equal(agingBandLabels.all, '全部库龄');
  assert.equal(reportTypeLabels.reversal, '撤销');

  assert.equal(discoveryCopy.inSnapshot, '该商品已在本盘点单中，请录入原行');
  assert.equal(discoveryCopy.overlap, '同一商品同时存在于本单库存行与新增行，暂不能更新库存');
  assert.equal(
    discoveryCopy.invalidPosting,
    '发现商品已失效、已有库存或不属于本仓，暂不能更新库存；请核对后作废重建',
  );
  assert.match(discoveryCopy.independentWeight, /包数和吨数独立填写/);
  assertNoLegacy(discoveryCopy, 'discoveryCopy');

  assert.equal(catalogP24Copy.templateStale, '来源资料、商品分组规则或模板版本已变化，请重新生成模板并检查');
  assert.equal(catalogP24Copy.revisionConflict, '候选修订已被他人修改，请重新预览后再应用');
  assertNoLegacy(catalogP24Copy, 'catalogP24Copy');

  assert.equal(catalogLegacyCopy.immutable, '旧全局目录已停止更新，只能只读查看或复制为货主候选');
  assert.equal(catalogLegacyCopy.schemaNotMigrated, '条码目录还未完成升级，请联系系统维护人员处理后再试');
  assert.equal(catalogLegacyCopy.notLegacy, '只有旧全局目录版本可以复制为货主候选');
  assertNoLegacy(catalogLegacyCopy, 'catalogLegacyCopy');

  assert.equal(ACCOUNT_TEXT.schemaNotMigrated, '当前系统还未完成账号升级，请联系管理员处理后再试');
  assert.equal(ACCOUNT_TEXT.notFound, '该账号不存在');
  assert.equal(MINIAPP_TEXT.bindRequired, '该微信尚未绑定账号，请先输入用户名和密码完成绑定');
  assertNoLegacy(ACCOUNT_TEXT, 'ACCOUNT_TEXT');
  assertNoLegacy(MINIAPP_TEXT, 'MINIAPP_TEXT');

  assert.equal(tripDateCorrectionText.notMigrated, '当前系统暂不支持修改趟次业务日期，请联系管理员升级后再试');
  assert.equal(tripDateCorrectionText.notCorrectable, '仅已确认趟次可更正业务日期');
  assert.deepEqual(tripStatusLabels, { loading: '装车中', weight_pending: '待补重量', confirmed: '已确认', cancelled: '已取消' });
  assertNoLegacy(tripDateCorrectionText, 'tripDateCorrectionText');

  assert.equal(ownerCapabilityCopy.schemaNotMigrated, '货主作业设置暂不可用，请联系系统维护人员完成升级后再试');
  assert.equal(stockDisplayPlanCopy.schemaNotMigrated, '通用显示方案暂不可用，请联系系统维护人员完成升级后再试');
  assertNoLegacy(ownerCapabilityCopy, 'ownerCapabilityCopy');
  assertNoLegacy(stockDisplayPlanCopy, 'stockDisplayPlanCopy');

  assert.equal(stockAsOfCopy.basisClose, '关账记录');
  assert.equal(stockAsOfCopy.closeUnavailable, '该截止日没有可用的关账记录，请改用按流水重算');
  assert.equal(stockAsOfCopy.stale, '筛选范围或数据已变化，请重新核对后再导出');
  assert.match(stockAsOfCopy.closeLayerUnsupported, /按包数和吨数登记/);
  assert.match(stockAsOfCopy.closeLayerUnsupported, /全部库存/);
  assert.match(stockAsOfCopy.layerRecalcNote, /不是关账原件/);
  assert.match(stockAsOfCopy.layerRecalcNote, /按件重登记/);
  assert.equal(stockAsOfCopy.recalcNote, '重算结果，非关账原件');
  assert.equal(stockAsOfCopy.title, '截止库存');
  assert.match(stockAsOfCopy.batchWholeProduct, /全部库存/);
  assert.match(stockAsOfCopy.cellsOutOfScope, /关账统计方式/);
  assertNoLegacy(stockAsOfCopy, 'stockAsOfCopy');

  // T227：截止库存三处共享列头统一为“需核对事项”，列序/列数不变。
  assert.deepEqual([...STOCK_AS_OF_EXPORT_HEADERS], ['仓库', '货主', '商品', '规格', '包数', '吨数', '截止日', '需核对事项']);
  assert.equal(STOCK_AS_OF_PRODUCT_HEADERS.at(-1), '需核对事项');
  assert.equal(STOCK_AS_OF_WAREHOUSE_HEADERS.at(-1), '需核对事项');
  assert.equal(STOCK_AS_OF_PRODUCT_HEADERS.length, 8);
  assert.equal(STOCK_AS_OF_WAREHOUSE_HEADERS.length, 8);
  assert.equal(STOCK_AS_OF_PRODUCT_HEADERS[0], '货主');
  assert.equal(STOCK_AS_OF_WAREHOUSE_HEADERS[0], '货主');
  assert.equal(STOCK_AS_OF_RECONCILIATION_HEADERS.length, 6);
  for (const headers of [STOCK_AS_OF_EXPORT_HEADERS, STOCK_AS_OF_PRODUCT_HEADERS, STOCK_AS_OF_WAREHOUSE_HEADERS, STOCK_AS_OF_RECONCILIATION_HEADERS]) {
    assert.ok(!collectStrings([...headers]).includes('数据提示'));
  }
});

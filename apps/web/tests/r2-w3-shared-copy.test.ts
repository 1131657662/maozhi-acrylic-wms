import { strict as assert } from 'node:assert';
import test from 'node:test';
import {
  accountingPeriodStatusLabels,
  accountingPeriodText,
  auditAction,
  catalogExportCopy,
  cycleCountCopy,
  cycleCountStatusLabels,
  inventoryLayerCopy,
  inventoryLayerLabel,
  messageCopy,
  statementDirectionLabels,
  statementLineKindLabels,
  statementResultLabels,
  statementStatusLabels,
  statementText,
  stocktakeCopy,
  workbenchCopy,
} from '@wms/contracts';
import { uploadErrorCsv } from '../src/features/catalog/upload-error-csv';
import { catalogReadCopy } from '../src/features/catalog/export-copy';
import { stocktakePageCopy } from '../src/features/stocktake/copy';

const LEGACY_VISIBLE = /聚合层|件重桶|桶键|实桶|影子桶|全部层|具体件重|口径|快照|回写|落库|反写|流水水位|重述视图|入账视图/;

test('R2-W3 Web 共享层名：库存层/盘点页使用新业务词，不再输出旧层名', () => {
  assert.equal(inventoryLayerCopy.aggregate, '按包数和吨数登记');
  assert.equal(inventoryLayerCopy.bucket, '按件重登记');
  assert.equal(inventoryLayerCopy.total, '全部库存');
  assert.equal(inventoryLayerLabel('bucket'), '按件重登记');
  assert.equal(inventoryLayerLabel('aggregate'), '按包数和吨数登记');

  assert.equal(stocktakeCopy.layerAggregate, '按包数和吨数盘点');
  assert.equal(stocktakeCopy.layerBucket, '按件重盘点');
  assert.equal(stocktakePageCopy.layerAggregate, '按包数和吨数盘点');
  assert.equal(stocktakePageCopy.layerBucket, '按件重盘点');
  assert.equal(stocktakePageCopy.pieceWeight, '单件重量（kg）');
  assert.equal(stocktakePageCopy.create.layerHintBucket, stocktakeCopy.bucketOnlyHint);
  assert.equal(stocktakePageCopy.create.layerHintAggregate, stocktakeCopy.aggregateOnlyHint);
  for (const text of Object.values({ ...inventoryLayerCopy, ...stocktakeCopy })) {
    if (typeof text === 'string') assert.equal(LEGACY_VISIBLE.test(text), false, text);
  }
});

test('R2-W3 Web 循环盘点：层名/提示/状态词随契约更新，枚举标签键不变', () => {
  assert.equal(cycleCountCopy.layerAggregate, '按包数和吨数盘点');
  assert.equal(cycleCountCopy.layerBucket, '按件重盘点');
  assert.equal(cycleCountCopy.aggregateHint, '本次只抽盘按包数和吨数登记的库存，不盘按件重登记的库存。');
  assert.equal(cycleCountCopy.bucketHint, '请按批号、等级和单件重量分别清点件数。本次只盘点按件重登记的库存。');
  assert.equal(cycleCountStatusLabels.counting, '盘点中');
  assert.equal(cycleCountStatusLabels.completed, '已完成');
  assert.equal(cycleCountStatusLabels.voided, '已作废');
  assert.deepEqual(Object.keys(cycleCountStatusLabels), ['counting', 'completed', 'voided']);
});

test('R2-W3 Web 条码目录错误清单：CSV 表头与导出复制取新业务词', () => {
  const csv = uploadErrorCsv({ errors: [{ line: 2, raw: 'abc', reason: '货主未填写' }], truncated: false });
  const firstRow = csv.replace(/^\uFEFF/, '').split('\r\n')[0];
  assert.equal(firstRow, '"原文件行号","原文件中这一行的内容","原因"');
  assert.ok(csv.includes('"2","abc","货主未填写"'));
  assert.equal(catalogExportCopy.line, '原文件行号');
  assert.equal(catalogExportCopy.raw, '原文件中这一行的内容');
  assert.equal(catalogExportCopy.weight, '单件重量（千克）');
  assert.equal(catalogReadCopy.weight, '单件重量（千克）');
  assert.equal(catalogReadCopy.line, '原文件行号');
  assert.equal(catalogReadCopy.errorsFile, '条码目录错误清单.csv');
  assert.equal(catalogReadCopy.tooManyErrors, '有超过 500 条错误，清单只列出前 500 条。请先修改这些行，再重新上传。');
});

test('R2-W3 Web 消息/工作台/月单/关账/操作记录：消费共享新文案且不改语义', () => {
  assert.equal(messageCopy.allReadScope, '将所有尚未解除的未读消息标为已读，包括筛选后没显示的消息。');
  assert.equal(messageCopy.difference('A-9'), '盘点单 A-9 的实盘包数与账面包数相差较大');
  assert.equal(workbenchCopy.basis, '按入账日期统计两种计量方式的库存。1 件按 1 包计，重量按各件实际重量合计。');

  assert.equal(statementText.versionConflict, '这份月单已有新版本。请刷新查看最新版，核对后再决定是否生成更正版。');
  assert.deepEqual(statementStatusLabels, { original: '原版', correction: '更正版' });
  assert.deepEqual(statementDirectionLabels, { inbound: '入库', outbound: '出库' });
  assert.deepEqual(statementLineKindLabels, { fact: '事实', correction: '更正' });
  assert.deepEqual(statementResultLabels, { created: '已生成', unchanged: '无变化', skipped: '已跳过', failed: '失败' });

  assert.equal(accountingPeriodText.future, '只能对本月或更早的月份关账，请重新选择月份。');
  assert.equal(accountingPeriodText.alreadyClosed, '该期间已关账，未重复生成关账记录');
  assert.equal(accountingPeriodStatusLabels.open, '开启');
  assert.equal(accountingPeriodStatusLabels.closed, '已关账');

  assert.equal(auditAction('cycle_count.post').label, '将循环盘点结果记入库存账');
  assert.equal(auditAction('scan.conflict').label, '记录同一次扫码提交的内容不一致');
  assert.equal(auditAction('stock.bucket_switch.create').label, '准备将按包记录的库存改为按单件重量记录');
  assert.equal(auditAction('stock.bucket_switch.promote').category, 'configuration');
});

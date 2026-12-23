import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { API_ERROR_CODES as C, inventoryLayerCopy } from '@wms/contracts';
import { describeApiError } from '../src/api/error-presentation';
import { businessCopy } from '../src/business-copy';
import { dashboardCopy } from '../src/features/analysis/dashboard-copy';
import { auditCopy } from '../src/features/audit/text';
import { catalogHistoryCopy, catalogRecoveryCopy, catalogImportCopy, catalogTemplateCopy, catalogGroupsCopy, catalogPublishCopy, catalogCorrectionCopy } from '../src/features/catalog/manage-copy';
import { catalogPageCopy } from '../src/features/catalog/page-copy';
import { catalogQueryCopy } from '../src/features/catalog/query-copy';
import { exceptionPageCopy } from '../src/features/exception-packages/copy';
import { accountCopy } from '../src/features/accounts/copy';
import { periodCopy } from '../src/features/accounting-periods/copy';
import { identityCopy } from '../src/features/identity/copy';
import { maintenanceCopy } from '../src/features/maintenance/copy';
import { restoreCopy } from '../src/features/maintenance/restore-copy';
import { dictionaryCopy } from '../src/features/master-data/dictionaries/copy';
import { importCopy } from '../src/features/master-data/import/copy';
import { masterCopy, masterSearchCopy } from '../src/features/master-data/copy';
import { reportInteractionCopy } from '../src/features/reports/interaction-copy';
import { reportPageCopy } from '../src/features/reports/report-page-copy';
import { statementCopy } from '../src/features/statements/copy';

/** R2-W3-WebB：47 条 CSV 文案 + N-003/N-004/N-024/N-025 的可见文案与错误呈现回归。 */

const LEGACY_VISIBLE =
  /件重桶|聚合层|全部层|桶键|实桶|影子桶|影子期|回写|落库|反写|流水水位|数据水位|重述视图|入账视图|报表口径|逐桶|换桶|新增桶|具体件重桶|待接入积木报表|口径/;

function strings(value: unknown, out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const item of value) strings(item, out, seen);
  else if (value && typeof value === 'object' && !seen.has(value)) {
    seen.add(value);
    for (const item of Object.values(value as Record<string, unknown>)) strings(item, out, seen);
  }
  return out;
}

const source = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8');

test('WebB CSV 47 条：导出文案表按目标业务用语改写', () => {
  // T043/T075/T076/T336/T337 + N-003
  assert.equal(businessCopy.stocktakeList2, '只盘点纳入库存管理的商品。以开始盘点时的库存为准，实盘包数和总吨数分别填写。');
  assert.equal(
    businessCopy.reportsDetailsBasis,
    '按入账日期查看收发货、更正和撤销记录。选择入库或出库只筛选明细，下方对账仍包含全部库存变动。',
  );
  assert.equal(businessCopy.reportsCurrentBasis, '统计依据：');
  assert.equal(businessCopy.reportsBasisRestated, '按更正后的业务日期统计');
  assert.equal(businessCopy.reportsBasisGroup, '统计方式');
  assert.equal(businessCopy.reportsBasisOptionPosted, '按入账日期统计');
  assert.equal(businessCopy.reportsBasisOptionRestated, '按更正后的业务日期统计');
  assert.equal(businessCopy.reportsContextLabel, '统计方式与数据截止时间');
  assert.equal(businessCopy.reportsBalanceUnverifiable, '按更正后的业务日期统计的余额暂时无法验证');
  assert.equal(businessCopy.reportsAsOf, '数据截至：');
  assert.equal(businessCopy.reportsShanghaiTime, '上海时间');
  for (const phrase of ['按包数和吨数登记', '按件重登记', '1 件按 1 包计', '单件重量', '临时记录不计入']) {
    assert.ok(businessCopy.reportsLayerBasis.includes(phrase), `reportsLayerBasis 应包含 ${phrase}`);
  }
  assert.equal('reportsJournalWatermark' in businessCopy, false, 'N-004：不再导出内部流水水位文案');
  // T058
  assert.equal(exceptionPageCopy.hint, '只登记异常包数，无需扫码或指定哪一包，不影响出库和库存。');
  // T059–T062
  assert.equal(catalogPageCopy.description, '按货主分别管理条码目录，整版发布。扫码查重量不改变库存。');
  assert.equal(catalogPageCopy.ownerHint, '各货主的目录分别更新和发布，同一条码可以出现在不同货主的目录里。');
  assert.equal(catalogPageCopy.inventoryHint, '查重量不会登记装车扫码，也不会扣库存。条码从目录中移除，不代表货物已出库。');
  assert.equal(
    catalogPageCopy.selectOwnerEmpty,
    '请先选货主，再查条码重量或查看当前和历史目录。商品按该货主的规则分组核对，不按条码开头判断。未对应商品的条码只供查阅，不能计入装车清单。旧版共用目录可在“管理目录”中查看，不能修改。',
  );
  // T063–T067
  assert.equal(catalogQueryCopy.lookupOtherOwner, '该条码属于其他货主，不能用于当前货主。请核对货主和条码后再查。');
  assert.equal(
    catalogQueryCopy.lookupInputHint,
    '请输入完整条码（1–80 位），系统按完整内容查找，不截短或按开头猜商品。商品按该货主的规则分组核对。未对应商品的条码只能查资料，不能计入装车清单。',
  );
  assert.equal(catalogQueryCopy.lookupInvalidHint, '条码最长 80 位。输入内容已保留，尚未查询，请核对后重新输入完整条码。');
  assert.equal(catalogQueryCopy.lookupReferenceOnly, '已查到条码，但还没对应商品。只能查看资料，不能计入装车清单。');
  assert.equal(catalogQueryCopy.mappingAmbiguous, '可能对应多个商品，需核对');
  // T068–T069（两处重复旧句同改）
  assert.equal(
    catalogImportCopy.uploadTaskHint,
    '系统收到文件后就会保存。任务失败或中断时，原文件和错误信息会保留，可查看任务或按原设置重试。',
  );
  const staleTarget = '来源资料、货主、导入规则、商品分组方式或模板版本有变化，旧模板已失效。请重新下载模板。';
  assert.equal(catalogTemplateCopy.templateStaleHard, staleTarget);
  assert.equal(catalogGroupsCopy.templateStaleHard, staleTarget);
  // T070–T071
  assert.equal(masterCopy.tabCountScopeHint, '各项数字为已启用的档案数');
  assert.equal(masterSearchCopy.placeholderByCatalog.owners, '输入货主名称查找');
  assert.equal(masterSearchCopy.placeholderByCatalog.suppliers, '输入货主名称查找');
  assert.equal(masterSearchCopy.placeholder, '输入编码、名称或型号搜索', '其它资料选择器仍用通用占位符');
  // T072–T074
  assert.equal(dictionaryCopy.readOnly, '仓管员只能查看业务字典；新增、编辑、停用与整理已有资料的旧名称仅管理员可操作。');
  assert.equal(dictionaryCopy.legacy.entry, '整理已有资料的旧名称');
  assert.equal(dictionaryCopy.legacy.title, '整理已有资料的旧名称');
  assert.equal(dictionaryCopy.legacy.actionMap, '替换为已有选项');
  assert.equal(dictionaryCopy.legacy.actionCreate, '新建字典项并替换');
  // T077–T080
  assert.equal(
    reportPageCopy.stockLedgerBasis,
    '每笔流水的变动依据和变动前后库存取自同一时间点。本页只供查询，不能调整库存或确认单据。入库和出库各自包含对应的撤销记录，分类方式与出入库明细不同。这里只列出能保留当前查询范围的相关报表。',
  );
  assert.equal(
    reportPageCopy.agingBasis,
    '按先进先出计算截至所选日期的库龄。五档库存加上无法确定库龄的库存，等于截止库存。库龄不明的单独列出，不按 0 天计算。',
  );
  assert.equal(
    reportPageCopy.turnoverBasis,
    '周转率＝净出库吨数 ÷ 已结束各日的平均日终库存。调整和盘点差异计入日终库存，不计入净出库量。不足两个完整月时不显示趋势。',
  );
  assert.equal(
    reportPageCopy.countVarianceBasis,
    '列出进行中和已确认的库存盘点、循环盘点，已作废的单据不计。盘点日期按盘点开始日或业务日计算，以上海时间为准。本页只供查询，不能调整、复核或作废。',
  );
  assert.equal(reportPageCopy.turnoverOverallNote, '整体次数/天数不计算；调整和盘点差异计入日终库存，但不计入净出库量。');
  assert.equal(reportPageCopy.turnoverCheckNote, '调整和盘点差异计入日终库存，不计入净出库量。');
  // T081
  assert.equal(dashboardCopy.basisRestated, '按更正后的业务日期');
  // T082 / T131
  assert.equal(
    statementCopy.description,
    '按货主和业务月生成对账单。收发货记录有变化时，另生成更正版，原版不变。历史版本可按当时的内容重印。',
  );
  assert.equal(statementCopy.errors.versionConflictHint, '请稍后刷新查看本月月单，核对最新版本后再操作。');
  assert.equal(statementCopy.detail.referenceHint, '参考库存按业务日截止库存汇总，只作对账参考；调整、盘点等不计入月单的收发货记录。');
  // T083–T085（F24）
  assert.equal(maintenanceCopy.description, '刷新后仍停留在当前页签。');
  assert.ok(!/tab|URL/i.test(maintenanceCopy.description));
  assert.equal(
    maintenanceCopy.advanced.description,
    '切换库存计量方式会影响后续查库存和记账。必须先备份，暂停所有会改变业务数据的操作，并在指定的维护时段内执行。',
  );
  assert.equal(
    maintenanceCopy.advanced.checkHint,
    '请逐项现场核实。这份清单不显示实时状态，也不能证明已准备就绪。操作时仍须通过系统检查并确认。',
  );
  assert.ok(!/tab|URL/i.test(maintenanceCopy.advanced.footer), '高级页脚不再出现 tab 开发词');
  // T160（W3 BackendA2 移交）：旧基线说明改为业务口径，不再说“库存行标志”。
  assert.equal(restoreCopy.legacyLimited, '旧备份未记录库存行是否已删除及货主区分，这部分暂未核验。');
  assert.ok(!JSON.stringify(restoreCopy).includes('库存行标志'));
  // T086
  assert.equal(
    accountCopy.pageDescription,
    '账号分为管理员和仓管员。新账号需单独设置密码。重置密码后，该账号在网页、手持终端和小程序上都将退出，小程序还需重新绑定。',
  );
  // T087–T090
  assert.equal(identityCopy.description, '管理个人资料、已登录设备和账号安全。');
  assert.equal(identityCopy.expires, '本次登录有效期至');
  assert.equal(identityCopy.changeDetail, '修改后，所有设备都要重新登录。本机待上传的扫码记录会保留，手持终端下次联网时需重新登录。');
  assert.equal(identityCopy.revokeCurrent, '即将退出当前账号并返回登录页。');
  // T125–T126
  assert.equal(periodCopy.closeForm.blocked, '本月还有作业未入账，暂不能关账。请先处理下方列出的单据和作业。');
  assert.equal(
    periodCopy.closeForm.blockedHint,
    '请逐项核对待确认的入库单、未完成的装车趟次、未对应计划的货物和未结束的作业。',
  );
  // T171–T172
  assert.equal(auditCopy.copyRaw, '复制已隐藏敏感信息的内容');
  assert.equal(auditCopy.trace, '查看本次操作的相关记录');
  // T196–T197
  assert.equal(importCopy.hint, '请按模板填表。导入只新增档案。已有资料不会被覆盖，请在预览中核对跳过和报错的行。');
  assert.equal(importCopy.previewBatches(12, 34, 5), '确认后将新增 12 个批次、34 个商品。有 5 行会使用已有商品档案。');
  // T288
  assert.equal(reportInteractionCopy.ledgerLayerAll, inventoryLayerCopy.total);
  assert.equal(reportInteractionCopy.ledgerLayerAggregate, inventoryLayerCopy.aggregate);
  assert.equal(reportInteractionCopy.ledgerLayerBucket, inventoryLayerCopy.bucket);
  assert.equal(reportInteractionCopy.ledgerLayerAll, '全部库存');
  assert.equal(reportInteractionCopy.ledgerLayerAggregate, '按包数和吨数登记');
  assert.equal(reportInteractionCopy.ledgerLayerBucket, '按件重登记');
});

test('WebB 导出文案不残留旧内部词；报表/看板/错误提示不暴露 asOf/内部水位', () => {
  const copyValues = strings([
    businessCopy,
    reportPageCopy,
    reportInteractionCopy,
    dashboardCopy,
    statementCopy,
    maintenanceCopy,
    restoreCopy,
    periodCopy,
    accountCopy,
    identityCopy,
    auditCopy,
    exceptionPageCopy,
    catalogPageCopy,
    catalogQueryCopy,
    catalogHistoryCopy,
    catalogRecoveryCopy,
    catalogImportCopy,
    catalogTemplateCopy,
    catalogGroupsCopy,
    catalogPublishCopy,
    catalogCorrectionCopy,
    masterCopy,
    dictionaryCopy,
    importCopy,
  ]);
  for (const value of copyValues) {
    assert.ok(!LEGACY_VISIBLE.test(value), `旧内部词仍出现在可见文案：${value}`);
    assert.ok(!/\basOf\b/.test(value), `可见文案不应出现 asOf：${value}`);
  }
  for (const value of [
    reportInteractionCopy.asOfNoticeTitle,
    reportInteractionCopy.asOfNoticeBody,
    reportInteractionCopy.asOfClear,
    reportInteractionCopy.asOfBlockedLink,
    reportInteractionCopy.ledgerSourceBlocked,
    reportInteractionCopy.ledgerAdvancedHint,
  ]) {
    assert.ok(!/asOf|viewToken|journalMaxId|URL|内部序号/i.test(value), `报表提示仍含技术词：${value}`);
  }
  // 恢复文案不暴露数据库设置名/迁移号；导入 UI 无 P3-3/落库。
  for (const value of strings(restoreCopy)) {
    assert.ok(!/log_bin|数据库设置|环境变量|迁移编号|0[5-9]\d\b/.test(value), `恢复文案暴露技术信息：${value}`);
  }
  for (const value of strings(importCopy)) {
    assert.ok(!/P3-3|落库|迁移编号|校验（技术/.test(value), `导入 UI 仍有内部词：${value}`);
  }
});

test('N-004：context-bar 只显示可读数据截止时间与日期更正数，不渲染内部流水水位；报表 KPI 原因与 workbench 短标签同步', () => {
  const contextBar = source('../src/features/reports/context-bar.tsx');
  assert.ok(!/journalMaxId/.test(contextBar), 'context-bar 不得再渲染 journalMaxId');
  assert.ok(!/reportsJournalWatermark/.test(contextBar), 'context-bar 不得再引用流水水位文案');
  assert.ok(contextBar.includes('businessCopy.reportsAsOf'));
  assert.ok(contextBar.includes('businessCopy.reportsShanghaiTime'));
  assert.ok(contextBar.includes('reportsDateCorrectionCount'));
  assert.ok(contextBar.includes('reportsNoDateCorrections'));
  const kpis = source('../src/features/reports/report-kpis.tsx');
  assert.ok(kpis.includes('暂时无法核实期初数量。请核对上期末库存和相关流水。'));
  assert.ok(kpis.includes('现有记录无法核实本期调整量。请核对库存调整和盘点记录。'));
  assert.ok(!kpis.includes('期初/期末边界证据不足，不补 0'));
  assert.ok(!kpis.includes('调整证据不足，不补 0'));
  const workbench = source('../src/features/workbench/display.ts');
  assert.ok(workbench.includes("basisShort: '含按件重登记库存'"));
  assert.ok(!workbench.includes('含实桶合计'));
});

test('T071：owner 选择器专属占位符按 catalog 生效，通用/其它资料占位符不回归', () => {
  const select = source('../src/features/master-data/select.tsx');
  assert.ok(select.includes('props.placeholder ?? searchText.placeholderByCatalog[catalog] ?? searchText.placeholder'));
  assert.deepEqual(Object.keys(masterSearchCopy.placeholderByCatalog).sort(), ['owners', 'suppliers']);
});

test('错误呈现 T343/N-024/N-025：保留稳定码/错误三分/动作，仅改业务文案且无桶/回写旧词', () => {
  const write = (code: string, data?: unknown) =>
    describeApiError({ code, status: 422, isWrite: true, data, requestPath: '/stocktakes' }, { isAdmin: true });

  const ownerUnknown = write(C.STOCKTAKE_OWNER_UNKNOWN, { unknownLines: 2 });
  assert.equal(ownerUnknown.outcome, 'rejected');
  assert.ok(ownerUnknown.reason.includes('不能更新库存'));
  assert.ok(ownerUnknown.reason.includes('（2 行）'));
  assert.ok(ownerUnknown.reason.includes('本次操作未执行'));
  assert.ok(!ownerUnknown.reason.includes('回写'));
  assert.ok(ownerUnknown.actions.some((a) => a.kind === 'link' && a.href === '/stocktakes'));

  // T343 与 N-025 :352 去重后的唯一文案与动作。
  const insufficient = write(C.INSUFFICIENT_BUCKET_STOCK);
  assert.equal(insufficient.outcome, 'rejected');
  assert.equal(insufficient.title, '所选单件重量的库存不足');
  assert.equal(
    insufficient.reason,
    '所选单件的可用件数不足，本次操作未执行。请刷新可用量，核对批号、等级、单件重量和实发件数。',
  );
  assert.ok(insufficient.actions.some((a) => a.kind === 'refresh' && a.label === '刷新可用量'));

  const stale = write(C.STALE_BUCKET);
  assert.equal(stale.title, '库存件数已变化');
  assert.equal(stale.outcome, 'rejected');
  assert.ok(stale.actions.some((a) => a.kind === 'refresh'));

  const mismatch = write(C.BUCKET_QUANTITY_MISMATCH);
  assert.equal(mismatch.outcome, 'rejected');
  assert.equal(mismatch.reason, '实发件数与所选单件重量不一致，本次操作未执行。请核对各单件重量的件数与实发数量。');

  const required = write(C.BUCKET_REQUIRED);
  assert.equal(required.title, '计量方式或件重信息需要核对');
  assert.equal(required.reason, '按件重登记的行需要选择具体单件重量；本次操作未执行，请补全后再提交。');
  const scope = write(C.BUCKET_SCOPE_MISMATCH);
  assert.equal(scope.reason, '所选件重库存与当前行或库存范围不一致，本次操作未执行。请核对批号、等级、单件重量和数量。');

  const noChange = write(C.CORRECTION_NO_CHANGE);
  assert.equal(noChange.outcome, 'rejected');
  assert.ok(noChange.reason.includes('各单件重量件数'));
  assert.ok(noChange.reason.includes('未生成更正记录'));

  const correction = write(C.CORRECTION_BUCKET_INVALID);
  assert.equal(correction.title, '按件重更正内容需要核对');
  assert.equal(
    correction.reason,
    '按件重更正只能调整原发货已有的单件重量明细，不能更换或新增单件重量，也不能重复填写；件数差额合计须与行级差额一致。本次更正未执行。',
  );
  assert.equal(correction.outcome, 'rejected');

  const closeLayer = describeApiError(
    { code: 'STOCK_AS_OF_CLOSE_LAYER_UNSUPPORTED', status: 422, isWrite: false },
    {},
  );
  assert.equal(closeLayer.outcome, undefined, '读请求错误保持只读三分语义');
  assert.equal(closeLayer.title, '指定计量方式暂不能查看关账记录');
  assert.ok(closeLayer.reason.includes('查看全部库存的关账记录'));
  assert.ok(!closeLayer.reason.includes('全部层'));

  const notAbortable = write('BUCKET_SWITCH_NOT_ABORTABLE');
  assert.equal(notAbortable.outcome, 'rejected');
  assert.ok(notAbortable.title.includes('临时记录阶段'));
  assert.ok(!notAbortable.title.includes('影子期'));

  for (const presentation of [ownerUnknown, insufficient, stale, mismatch, required, scope, noChange, correction, closeLayer, notAbortable]) {
    assert.ok(!/件重桶|回写|逐桶|换桶|新增桶|全部层|影子期/.test(presentation.message), presentation.message);
    assert.ok(presentation.reason.length > 0 || presentation.title.length > 0);
  }
});

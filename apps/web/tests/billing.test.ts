import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  anomalyLocation,
  anomalyTarget,
  baselineConfirmProblem,
  baselineReasonRequired,
  baselineStatusText,
  billingPrintInput,
  containerChargeEditable,
  excelFileName,
  feeEventEditable,
  formatAmount,
  formatDecimal,
  gramsToTonnes,
  invoiceStatusText,
  invoiceVersionText,
  isBeforeOpening,
  isPublicTrial,
  monthRangeText,
  OPENING_DATE,
  OPENING_MONTH,
  parseBaselinePaste,
  sourceTypeLabel,
  subtractAmounts,
  sumAmounts,
  zeroPaddedTonnes,
} from '../src/features/billing/model';
import { billingLineSchema, publicSnapshotSchema } from '../src/features/billing/schema';
import { billingCopy } from '../src/features/billing/copy';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('BILL-R 计数：45 path / 15 hideInMenu / 七组 28 侧栏（2/2/6/4/7/4/3）/ 报表 7', () => {
  const routes = read('../config/routes.ts');
  const paths = [...routes.matchAll(/path: '([^']+)'/g)].map((match) => match[1]!);
  assert.equal(paths.length, 45);
  assert.equal(new Set(paths).size, paths.length);
  assert.equal([...routes.matchAll(/hideInMenu: true/g)].length, 15);
  for (const path of ['/billing/settlement', '/billing/fees', '/billing/invoices', '/billing/settings']) {
    assert.ok(paths.includes(path), path);
  }
  assert.ok(!paths.some((path) => path.startsWith('/billing/invoices/')), '不新增隐藏详情路由');
  assert.equal(paths.filter((path) => path.startsWith('/reports/')).length, 7);
  assert.equal(paths.length - 15 - 2, 28);

  const sidebar = read('../src/features/shell/sidebar-groups.tsx');
  const groups = [...sidebar.matchAll(/key: 'group-[^']+',\s*name: '([^']+)',[\s\S]*?paths: \[([^\]]*)\]/g)].map(
    (match) => ({
      name: match[1]!,
      paths: [...match[2]!.matchAll(/'([^']+)'/g)].map((item) => item[1]!),
    }),
  );
  assert.deepEqual(
    groups.map((group) => group.name),
    ['总览', '出入库作业', '库存', '费用管理', '报表分析', '资料与配置', '系统管理'],
  );
  assert.deepEqual(
    groups.map((group) => group.paths.length),
    [2, 2, 6, 4, 7, 4, 3],
  );
  assert.deepEqual(groups[3]!.paths, ['/billing/settlement', '/billing/fees', '/billing/invoices', '/billing/settings']);
  assert.equal(groups.reduce((sum, group) => sum + group.paths.length, 0), 28);

  const icons = read('../src/features/shell/sidebar-item-icons.tsx');
  for (const path of ['/billing/settlement', '/billing/fees', '/billing/invoices', '/billing/settings']) {
    assert.match(icons, new RegExp(`'${path}': <`));
  }
});

test('BILL-R 页面合同静态锚点：唯一主操作、角色禁用原因、B9 账单打印与公式 Excel 路线分开', () => {
  const settlement = read('../src/features/billing/settlement.tsx');
  // 页面级 primary 仅确认出账；试算、预览均为次要按钮。
  const primaryButtons = settlement.match(/type="primary"/g) ?? [];
  assert.equal(primaryButtons.length, 2, '管理员直接按钮 + 仓管员 GuardedButton 同属唯一确认出账');
  assert.match(settlement, /data-testid="settlement-confirm"/);
  assert.match(settlement, /t\.settlement\.confirm\.operatorReason/);
  assert.match(settlement, /t\.settlement\.staleConfirm/);

  const fees = read('../src/features/billing/fees-page.tsx');
  assert.match(fees, /t\.fees\.operatorPriceReason/);
  assert.match(fees, /t\.fees\.operatorTransferReason/);
  assert.match(fees, /type="primary"[\s\S]*?fee-create/);

  const invoices = read('../src/features/billing/invoices-page.tsx');
  assert.doesNotMatch(invoices, /type="primary"/, '费用单据无额外主操作');
  assert.match(invoices, /downloadBillingExcel/);
  assert.match(invoices, /t\.invoices\.actions\.exportExcelDisabled/);

  const api = read('../src/features/billing/api.ts');
  assert.match(api, /\/billing\/invoices\/\$\{encodeURIComponent\(id\)\}\/export\.xlsx/);

  const printPanel = read('../src/features/billing/billing-print-panel.tsx');
  assert.match(printPanel, /PRINT_PANEL_WIDTH/);
  assert.match(printPanel, /wms-print-panel/);
  assert.match(printPanel, /billing_print-reprint|billing-print-reprint/);
  assert.match(printPanel, /copy\.noTemplate/);

  const settings = read('../src/features/billing/settings-page.tsx');
  assert.match(settings, /data-testid="settings-save"/);
  assert.match(settings, /type="primary"/);
  assert.match(settings, /t\.settings\.operatorReason/);
});

test('金额、数量与月份展示：只格式化，不伪造 0', () => {
  assert.equal(formatAmount('1234.5'), '1,234.50');
  assert.equal(formatAmount('1000'), '1,000.00');
  assert.equal(formatAmount('-0.5'), '-0.50');
  assert.equal(formatAmount(null), '—');
  assert.equal(formatAmount(undefined), '—');
  assert.equal(formatDecimal('1.23456'), '1.2345');
  assert.equal(formatDecimal('1.2'), '1.20');
  assert.equal(formatDecimal(null), '—');
  assert.equal(gramsToTonnes(1_250_000), '1.2500');
  assert.equal(gramsToTonnes(null), '—');
  assert.equal(monthRangeText('2027-01', '2027-01'), '2027-01');
  assert.equal(monthRangeText('2027-01', '2027-03'), '2027-01 至 2027-03');
  assert.equal(subtractAmounts('120.50', '100.00'), '20.50');
  assert.equal(subtractAmounts('100.00', '120.50'), '-20.50');
  assert.equal(subtractAmounts('0.30', '0.10'), '0.20');
  assert.equal(sumAmounts(['10.10', null, '0.20', undefined]), '10.30');
});

test('开账基准日 2027-01-01 与基线状态中文：缺行/草稿不是零期初', () => {
  assert.equal(OPENING_DATE, '2027-01-01');
  assert.equal(OPENING_MONTH, '2027-01');
  assert.equal(isBeforeOpening('2026-12'), true);
  assert.equal(isBeforeOpening('2027-01'), false);
  assert.equal(baselineStatusText(null), '缺失');
  assert.match(baselineStatusText({ status: 'draft', lines: [] }), /不等于零期初/);
  assert.equal(baselineStatusText({ status: 'confirmed', lines: [] }), '已确认零期初');
  assert.equal(baselineStatusText({ status: 'confirmed', lines: [{}] }), '已确认');
  assert.equal(baselineStatusText({ status: 'superseded', lines: [] }), '历史版本');
});

test('基线确认：参考不可得或存在差异时必须有说明', () => {
  const unavailable = { available: false, hasDifference: false, items: [] };
  const diff = { available: true, hasDifference: true, items: [] };
  const same = { available: true, hasDifference: false, items: [] };
  assert.equal(baselineReasonRequired(unavailable), true);
  assert.equal(baselineReasonRequired(diff), true);
  assert.equal(baselineReasonRequired(same), false);
  assert.match(baselineConfirmProblem(unavailable, '') ?? '', /参考不可得/);
  assert.match(baselineConfirmProblem(diff, '   ') ?? '', /存在差异/);
  assert.equal(baselineConfirmProblem(diff, '原始盘点表核对'), null);
  assert.equal(baselineConfirmProblem(same, ''), null);
});

test('基线粘贴解析：商品编码或名称、包数整数、吨 4 位、逐行中文错误', () => {
  const products = [
    { code: 'P001', name: '腈纶一等品' },
    { code: 'P002', name: '腈纶二等品' },
  ];
  const good = parseBaselinePaste('商品,参考包数,期初吨数\n腈纶一等品,12,30.5\nP002\t3\t10.0000', products);
  assert.deepEqual(good.errors, []);
  assert.deepEqual(good.lines, [
    { productCode: 'P001', packages: 12, weightTonnes: '30.5000' },
    { productCode: 'P002', packages: 3, weightTonnes: '10.0000' },
  ]);
  const bad = parseBaselinePaste('未知商品,1,1\nP001,1.5,1\nP001,2,1.23456\nP001,2,1\nP001,3,2\nP001', products);
  assert.equal(bad.lines.length, 1);
  assert.ok(bad.errors.some((item) => item.includes('第 1 行') && item.includes('未找到商品')));
  assert.ok(bad.errors.some((item) => item.includes('第 2 行') && item.includes('非负整数')));
  assert.ok(bad.errors.some((item) => item.includes('第 3 行') && item.includes('最多 4 位小数')));
  assert.ok(bad.errors.some((item) => item.includes('第 5 行') && item.includes('重复')));
  assert.ok(bad.errors.some((item) => item.includes('第 6 行') && item.includes('3 列')));
  assert.ok(parseBaselinePaste('   ', products).errors.length > 0);
  assert.equal(zeroPaddedTonnes('12.5'), '12.5000');
  assert.equal(zeroPaddedTonnes('-1'), null);
  assert.equal(zeroPaddedTonnes('1.23456'), null);
});

test('状态中文映射与权限可编辑判断：不显示库值/不把已入账当可改', () => {
  assert.equal(sourceTypeLabel(null), '独立登记');
  assert.equal(sourceTypeLabel('inbound'), '入库单');
  assert.equal(sourceTypeLabel('unknown_code'), '业务单据');
  assert.equal(invoiceStatusText({ status: 'confirmed', statusLabel: null }), '当前有效');
  assert.equal(invoiceStatusText({ status: 'superseded', statusLabel: '已被更正' }), '已被更正');
  assert.equal(invoiceVersionText({ isOriginal: true, versionNo: 1 }), '原版 · v1');
  assert.equal(invoiceVersionText({ isOriginal: false, versionNo: 2 }), '更正版 · v2');
  assert.equal(feeEventEditable({ status: 'pending_price', billedInvoice: null }), true);
  assert.equal(feeEventEditable({ status: 'billed', billedInvoice: null }), false);
  assert.equal(feeEventEditable({ status: 'pending_billing', billedInvoice: { id: 'x' } }), false);
  assert.equal(containerChargeEditable({ status: 'priced', invoice: null }), true);
  assert.equal(containerChargeEditable({ status: 'billed', invoice: null }), false);
  assert.equal(containerChargeEditable({ status: 'priced', invoice: { id: 'x' } }), false);
});

test('异常定位与去向：基线→设置基线、待定价→附加费用、占用→费用单据', () => {
  assert.equal(anomalyTarget({ code: 'BILLING_BASELINE_MISSING' })?.to, '/billing/settings?section=baseline');
  assert.equal(anomalyTarget({ code: 'BILLING_PENDING_PRICE_EVENT' })?.to, '/billing/fees');
  assert.equal(anomalyTarget({ code: 'BILLING_INVOICE_OCCUPIED' })?.to, '/billing/invoices');
  assert.equal(anomalyTarget({ code: 'BILLING_CONTAINER_NO_TYPE' }), null);
  assert.equal(
    anomalyLocation({
      code: 'X',
      message: 'm',
      severity: 'blocking',
      warehouseName: '一号仓',
      month: '2027-01',
      productModel: '1.5D',
      containerNo: 'MSKU123',
      invoiceNo: 'JS-001',
    }),
    '一号仓 · 2027-01 · 1.5D · MSKU123 · 费用单 JS-001',
  );
});

test('公开预览边界：未出账标注与白名单剥离内部备注', () => {
  const base = {
    statusLabel: '试算预览·未出账',
    invoiceNo: null,
    versionNo: 1,
    versionStatusLabel: '原版',
    ownerName: '某货主',
    warehouseNames: ['一号仓'],
    fromMonth: '2027-01',
    toMonth: '2027-01',
    algorithm: 'tonnage',
    algorithmLabel: '按吨位',
    precision: 2,
    precisionLabel: '2 位小数',
    roundingScope: 'split',
    roundingScopeLabel: '分仓',
    displaySubtotal: '100.00',
    roundingAdjustment: '0.00',
    finalReceivable: '100.00',
    summary: [],
    extras: [],
    warehouseSubtotals: [],
    previousFinalReceivable: null,
    deltaAmount: null,
    correctionReason: null,
    confirmedAt: null,
  };
  const parsed = publicSnapshotSchema.parse({ ...base, internalNote: '内部哨兵-绝不外泄', internalSnapshot: { cost: 1 } });
  assert.equal(isPublicTrial(parsed), true);
  assert.equal('internalNote' in parsed, false);
  assert.equal(JSON.stringify(parsed).includes('内部哨兵'), false);
  assert.equal(billingCopy.settlement.preview.trialTag, '试算预览·未出账');
});

test('打印/B9 与公式核对 Excel 两条路线：输入与文件名严格区分', () => {
  const input = billingPrintInput('invoice-id', 'template-id', { copies: 2 });
  assert.equal(input.jobType, 'billing_statement');
  assert.equal(input.buttonKey, 'billing.statement.print');
  assert.equal(input.format, 'pdf');
  assert.equal(input.invoiceId, 'invoice-id');
  assert.equal(input.templateId, 'template-id');
  assert.deepEqual(input.options, { copies: 2 });
  assert.equal(billingPrintInput('i', 't').format, 'pdf');
  assert.equal(excelFileName('JS-202701-001', 2), 'billing-invoice-JS-202701-001-v2.xlsx');
  assert.notEqual(excelFileName('JS-202701-001', 2).endsWith('.pdf'), true);
  assert.ok(billingCopy.invoices.actions.exportExcelHint.includes('Excel'));
  assert.ok(billingCopy.invoices.print.hint.includes('PDF'));
});

test('公开试算行契约：billingLineSchema 强校验 lineKind，顶层/selected/variants 公共行均可解析', () => {
  const publicLine = {
    lineNo: 1, lineKind: 'storage_ton_day', warehouseCode: 'SYN-W3', warehouseName: '合成收费仓',
    month: '2027-01', productCode: null, productModel: null, feeItem: 'storage', label: '仓储吨天费',
    description: '合成公开说明', quantity: '31.0000', unit: '吨·天', unitPrice: '1.000000',
    rawAmount: '31.00', displayAmount: '31.00',
  };
  assert.equal(billingLineSchema.parse(publicLine).lineKind, 'storage_ton_day');
  assert.equal(billingLineSchema.safeParse({ ...publicLine, lineKind: undefined }).success, false);
});

test('BILL-RV 所有 billing 可编辑抽屉统一 dirty guard：Esc/取消/遮罩共用 handleClose，确认放弃才 reset/close', () => {
  const hook = read('../src/features/billing/use-billing-dirty-close.ts');
  assert.ok(hook.includes('App.useApp()'));
  assert.ok(hook.includes('modal.confirm'));
  assert.equal(hook.includes('Modal.confirm'), false);
  assert.ok(hook.includes('if (!form.isFieldsTouched() && !extraDirty)'));
  assert.ok(hook.includes('form.resetFields();'));
  for (const file of ['fee-form-drawer.tsx', 'settings-baseline.tsx', 'settings-prices.tsx', 'settings-surcharges.tsx', 'settings-warehouse.tsx']) {
    const source = read(`../src/features/billing/${file}`);
    assert.ok(source.includes('useBillingDirtyClose'), `${file} 必须使用统一 dirty guard`);
    assert.ok(source.includes('onClose={handleClose}'), `${file} 的 Drawer 必须走 handleClose`);
    assert.equal(source.includes('onClose={onClose}'), false, `${file} 不得直接关闭丢修改`);
  }
  const baseline = read('../src/features/billing/settings-baseline.tsx');
  assert.ok(baseline.includes('pasteText.trim().length > 0 || pasteErrors.length > 0'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRINT_BUTTON_KEYS, PRINT_DATA_CATALOG, catalogRequiredFields, jimuFieldAlias, type PrintButtonKey } from '@wms/contracts';

const ROOT = 'docs/references/print-templates';
const read = (name: string) => JSON.parse(readFileSync(join(ROOT, name), 'utf8')) as Record<string, any>;
const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
/**
 * U6（L3-R2）：manifest 的模板 JSON 资产 sha256/bytes 以 LF 字节定稿；Windows 工作区 core.autocrlf=true 会检出为 CRLF，
 * 直接按原始字节 hash 会误报。这里仅在测试读取侧把成对 CRLF 归一为 LF 后再计算 hash/长度（不改资产/manifest）：
 * - 只归一成对的 \r\n → \n；孤立 \r 直接断言失败，避免掩盖内容变化；
 * - 任何真实内容增删改（含空白/字段/结构）都会改变归一后字节 → hash 仍敏感；
 * - 二进制底图仍用原始字节 sha256（不做换行归一）。
 */
function lfNormalized(file: string): Buffer {
  const raw = readFileSync(file);
  const text = raw.toString('latin1');
  assert.ok(!/\r(?!\n)/.test(text), `${file} 含孤立 CR（非 CRLF 换行），拒绝按换行检出归一`);
  return Buffer.from(text.replace(/\r\n/g, '\n'), 'latin1');
}

function allRefs(value: unknown, found = new Set<string>()): Set<string> {
  if (value == null) return found;
  if (typeof value === 'string') {
    for (const match of value.matchAll(/#\{([^{}.\s]+)\.([^{}]+)\}/g)) found.add(String(match[2]).trim());
    return found;
  }
  if (Array.isArray(value)) {
    for (const item of value) allRefs(item, found);
    return found;
  }
  if (typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) allRefs(item, found);
  }
  return found;
}

test('B9-5 模板资产：适配版字段覆盖/包件分列/旧称清零/固定表头/底图 hash，来源与输出可核对', () => {
  const manifest = read('manifest.json');
  assert.equal(manifest.schemaVersion, 'b9-5-template-manifest-1');
  // 输出文件与 manifest hash 一致。
  for (const output of manifest.outputs as Array<{ name: string; sha256: string; bytes: number }>) {
    const file = join(ROOT, output.name);
    const normalized = lfNormalized(file);
    assert.equal(createHash('sha256').update(normalized).digest('hex'), output.sha256, `${output.name} hash 与 manifest 不一致`);
    assert.equal(normalized.length, output.bytes, `${output.name} 字节数与 manifest 不一致（按 LF 归一）`);
  }
  // 底图：归档文件存在且 hash 与 manifest 一致（来源只读）、套打模板引用它。
  assert.equal(sha256(join(ROOT, manifest.background.file)), manifest.background.sha256);
  assert.equal(manifest.background.sha256, 'c36a1e975fd6519bb1117307f1430241b8558d3eb701701671e44a208ae50fc3');

  const checks: Array<[string, PrintButtonKey | null]> = [
    ['inbound.adapted.json', 'inbound.detail.print'],
    ['ningbo-inbound.sample.json', 'inbound.detail.print'],
    ['outbound.adapted.json', 'outbound.trip.delivery-note.print'],
    ['outbound-overlay.adapted.json', 'outbound.trip.delivery-note.print'],
    ['ningbo-delivery-note.sample.json', 'outbound.trip.delivery-note.print'],
    ['ningbo-piece-appendix.sample.json', null],
    ['outbound-order.adapted.json', 'outbound.detail.print'],
    ['statement.adapted.json', 'statements.detail.reprint'],
    ['reports.details.xlsx.json', 'reports.details.template-export'],
    ['reports.stock-summary.xlsx.json', 'reports.stock-summary.template-export'],
    ['reports.stock-ledger.xlsx.json', 'reports.stock-ledger.template-export'],
    ['reports.aging.xlsx.json', 'reports.aging.template-export'],
    ['reports.turnover.xlsx.json', 'reports.turnover.template-export'],
    ['reports.count-variance.xlsx.json', 'reports.count-variance.template-export'],
  ];
  const catalogFields = PRINT_DATA_CATALOG.flatMap((group) =>
    group.datasets.flatMap((dataset) => dataset.fields.map((field) => field.name)),
  );
  for (const [name, buttonKey] of checks) {
    const tpl = read(name);
    const design = tpl.jimuReport as Record<string, any>;
    const raw = JSON.stringify(design);
    for (const oldTerm of ['供应商', '客户名称', '代理商']) {
      assert.ok(!raw.includes(oldTerm), `${name} 仍含旧称 ${oldTerm}`);
    }
    assert.ok(!raw.includes('产品编码'), `${name} 不应显示内部产品编码列`);
    const refs = allRefs(design);
    if (buttonKey) {
      const required = catalogRequiredFields(buttonKey);
      // 设计里既可能是已安全别名（含 f_ 前缀的报告字段），也兼容直接写合同字段名的模板。
      const refAliases = new Set([...refs, ...[...refs].map(jimuFieldAlias)]);
      const missing = required.filter((field) => !refAliases.has(jimuFieldAlias(field)));
      assert.deepEqual(missing, [], `${name} 缺少数据合同字段：${missing.join('、')}`);
      if (buttonKey.startsWith('reports.')) {
        assert.equal(tpl.outputFormat, 'xlsx', `${name} 报表模板应为 XLSX`);
        const headerText = JSON.stringify(design.rows);
        for (const field of required) assert.ok(headerText.includes(field), `${name} 缺中文列表头：${field}`);
      }
    }
    // 所有引用字段都应属于 B9 数据合同（无来源旧字段/内部键）。
    const allowedFields = new Set(
      [
        ...catalogFields,
        ...[
          '打印时间',
          '打印人显示名',
          '补打标记',
          '补打次数',
          '补打原因',
          '水印文案',
          '显示货主名称',
          '显示收货方名称',
          '出库单号',
          '货主名称',
          '本次业务日期',
          '实发包数合计',
          '实发件数合计',
          '实发重量（千克）合计',
          '实发重量（吨）合计',
          '件数合计',
          '汇总重量（千克）合计',
          '汇总重量（吨）合计',
          '报表名称',
          '查询范围',
          '导出时间',
          '行数',
        ],
      ].flatMap((field) => [field, jimuFieldAlias(field)]),
    );
    const unknown = [...refs].filter((field) => !allowedFields.has(field));
    assert.deepEqual(unknown, [], `${name} 引用了合同外字段：${unknown.join('、')}`);
    if (name !== 'ningbo-piece-appendix.sample.json') {
      assert.ok(Array.isArray(design.fixedPrintHeadRows) && design.fixedPrintHeadRows.length > 0, `${name} 缺少固定表头`);
    }
    const headers = JSON.stringify(design.rows);
    if (name.includes('inbound')) {
      assert.ok(headers.includes('实收包数') && headers.includes('实收件数'), `${name} 缺包/件分列`);
      assert.ok(headers.includes('仓库显示名称') && headers.includes('商品名称'), `${name} 缺显示名字段`);
    }
    if (name.includes('delivery-note') || name.includes('outbound.adapted') || name.includes('outbound-overlay')) {
      assert.ok(headers.includes('实发包数') && headers.includes('实发件数'), `${name} 缺包/件分列`);
      assert.ok(headers.includes('收货方名称') && headers.includes('商品名称'), `${name} 缺显示名字段`);
      assert.ok(headers.includes('单件重量') && headers.includes('汇总重量'), `${name} 缺件重汇总列`);
    }
    if (name === 'outbound-overlay.adapted.json') {
      assert.equal(design.printConfig.isBackend, true);
      assert.equal(design.imgList.length, 1);
      assert.equal(design.imgList[0].src, `jimureport/${manifest.background.file.replace('assets/', '')}`);
      assert.equal(design.imgList[0].isBackend, true);
      assert.equal(design.imgList[0].commonBackend, true);
    } else if (name !== 'ningbo-piece-appendix.sample.json') {
      assert.equal(design.imgList.length, 0);
      assert.equal(design.printConfig.isBackend, false);
    }
    assert.ok(Array.isArray(tpl.datasets) && tpl.datasets.length >= 2, `${name} 缺数据集`);
    if (name === 'outbound-order.adapted.json') {
      assert.ok(headers.includes('计划包数') && headers.includes('确认实发'), `${name} 缺计划/实发分列`);
      assert.ok(headers.includes('出库单号') && headers.includes('商品名称'), `${name} 缺出库单字段`);
    }
    if (name === 'statement.adapted.json') {
      assert.ok(headers.includes('月单号') && headers.includes('差额区（更正版）'), `${name} 缺月单/差额区`);
      assert.ok(headers.includes('事实/更正类型') && headers.includes('更正原因'), `${name} 缺更正字段`);
    }
    if (tpl.buttonKey && String(tpl.buttonKey).startsWith('reports.')) {
      assert.ok(headers.includes('查询范围') && headers.includes('行数'), `${name} 缺报表范围/行数`);
    }
    for (const dataset of tpl.datasets as Array<{ sql: string }>) {
      assert.ok(dataset.sql.includes('v_print_'), `${name} 数据集未使用只读视图`);
      assert.ok(dataset.sql.includes('${snapshot_key}'), `${name} 数据集缺 snapshot_key 过滤`);
      assert.ok(
        !/print_job_snapshots|inbound_receipts|master_|(?:from|join)\s+owner\b/i.test(dataset.sql),
        `${name} 数据集读取了视图外对象`,
      );
    }
    assert.ok(!raw.includes('供应商') && !raw.includes('客户名称'));
  }
  // 样例必须有“方案样张·合成数据”标识；正式适配版不标样张。
  for (const name of [
    'ningbo-inbound.sample.json',
    'ningbo-delivery-note.sample.json',
    'ningbo-piece-appendix.sample.json',
  ]) {
    assert.ok(JSON.stringify(read(name).jimuReport).includes('方案样张·合成数据'), `${name} 缺方案样张标识`);
  }
  for (const name of ['inbound.adapted.json', 'outbound.adapted.json', 'outbound-overlay.adapted.json']) {
    assert.ok(!JSON.stringify(read(name).jimuReport).includes('方案样张·合成数据'), `${name} 不应标成样张`);
  }
  // 来源只读记录：三份来源 hash 与 B9-0 源检查一致（Desktop 原文件未被本任务改写）。
  assert.equal(manifest.sources.inbound.sha256, 'd77d174d50c509b0427113b5ef7976fe7dba25a79f881860610d6f4d5e0c372b');
  assert.equal(manifest.sources.outbound.sha256, 'cadae9547277e242d2c586acd5ac6e9524ebad48b3c33b10c7566311a08ec101');
  assert.equal(manifest.sources.overlay.sha256, '9c5e3581aee227d3b2ed89c3f39f49851e798c1172205ab697b5727ce7f6e597');
  assert.equal(Object.keys(manifest.contractSources).length, 3);
  for (const hash of Object.values(manifest.contractSources)) assert.match(String(hash), /^[a-f0-9]{64}$/);
  // 13 个入口均有适配模板或明确的同数据合同复用登记。
  const mappingText = Object.values(manifest.mapping as Record<string, string>).join('\n');
  // 计费账单为计费批新增的第 14 入口，使用独立 billing_statement.v1 合同（非 B9 首期 13 入口静态适配模板集）。
  const missingButtons = PRINT_BUTTON_KEYS.filter((key) => key !== 'billing.statement.print' && !mappingText.includes(key));
  assert.deepEqual(missingButtons, [], `manifest 未覆盖入口：${missingButtons.join('、')}`);
  console.log(`PRINT_B9_5 templates=${checks.length} buttons=13 old_terms=0 package_piece=split fixed_head=set overlay_asset_hash=ok manifest_hashes=ok`);
});

#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeSnapshotSha256 } from './lib/canonical.mjs';
import { formatFixed, parseFixed, roundScale } from './lib/fixed.mjs';
import { TEMPLATE_KEY, TEMPLATE_VERSION, SCHEMA_VERSION } from './lib/constants.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = path.resolve(HERE, '../../docs/references/billing-templates/fixtures');
const pad2 = (n) => String(n).padStart(2, '0');
const EMPTY = () => ({ rows: [], subtotal: '0.00' });
const RAW_ZERO = '0.0000000000';
const price6 = (cents) => formatFixed(cents * 10000n, 6);
const raw10 = (units) => formatFixed(units, 10, true);
const pointToRaw = (cents) => cents * 100000000n;
const visible = (rawUnits) => formatFixed(roundScale(rawUnits, 10, 2), 2, true);

function storageRows(base, month, count) {
  const rows = []; const priceCents = [110n, 135n, 120n, 145n, 125n, 130n][base % 6]; const price = priceCents * 10000n;
  let rawSum = 0n;
  for (let j = 0; j < count; j += 1) {
    const quiet = j === 1; const decrease = !quiet && j >= 2 ? 5000n + BigInt((base + j * 2) % 4) * 777n : 0n;
    const ending = 120000n + BigInt(base) * 17345n + BigInt(j) * 4321n + BigInt((base + j) % 3) * 1111n;
    const q = ending + decrease; const raw = q * price; rawSum += raw;
    rows.push({
      productName: `合成品类${String.fromCharCode(65 + (base % 4))}`, date: `${month}-${pad2(j + 1)}`, documentNo: `DEMO-${String.fromCharCode(65 + (base % 2))}-S${pad2(base + 1)}-${pad2(j + 1)}`,
      summary: quiet ? '合成无收发仍计租（N=0）' : decrease > 0n ? '合成出库日仍计租（Q=E+N）' : '合成入库增加日计租（Q=E）',
      endingTonnes: formatFixed(ending, 4), decreaseTonnes: formatFixed(decrease, 4), chargeableTonnes: formatFixed(q, 4), unitPrice: price6(priceCents),
      rawAmount: raw10(raw), amount: visible(raw), note: decrease > 0n ? '出库/减少当日仍计租' : j === 1 ? '无收发但有库存仍计租' : '',
    });
  }
  return { rows, rawSubtotal: raw10(rawSum), subtotal: visible(rawSum) };
}

const MODELS = ['合成型号甲', '合成型号乙', '合成型号丙'];

function handlingRows(base, month, count, algorithm) {
  if (count <= 0) return { rows: [], rawSubtotal: RAW_ZERO, subtotal: '0.00' };
  const rows = []; let rawSum = 0n;
  for (let j = 0; j < count; j += 1) {
    let inbound = (base + j) % 2 === 0; let units = 12345n + BigInt((base + j * 2) % 4) * 1111n + BigInt(j) * 507n; let item = inbound ? '合成入库装卸费' : '合成出库装卸费';
    if (algorithm === 'tonne_day' && base % 2 === 1 && j === count - 1) { inbound = false; units = -(4500n + BigInt(base) * 111n); item = '合成出库装卸负向更正'; }
    const priceCents = inbound ? 1250n + BigInt(base % 3) * 40n : 830n + BigInt(base % 2) * 70n; const price = priceCents * 10000n;
    const product = units * price; const raw = algorithm === 'tonne_day' ? product : pointToRaw(roundScale(product, 10, 2)); rawSum += raw;
    rows.push({
      modelName: algorithm === 'model_day' ? MODELS[(base + j) % MODELS.length] : null, productName: `合成品类${String.fromCharCode(65 + (base % 4))}`,
      date: `${month}-${pad2(j + 1)}`, documentNo: `DEMO-${String.fromCharCode(65 + (base % 2))}-H${pad2(base + 1)}-${pad2(j + 1)}`, itemName: item,
      direction: inbound ? 'inbound' : 'outbound', tonnes: formatFixed(units, 4, true), unitPrice: price6(priceCents), rawAmount: raw10(raw), amount: visible(raw),
      note: units < 0n ? '负向金额/数量更正（合成）' : algorithm === 'model_day' ? '型号版逐行取分' : '吨位版高精度10位',
    });
  }
  return { rows, rawSubtotal: raw10(rawSum), subtotal: visible(rawSum) };
}

function surchargeRows(base, month, directCents, includeNegative) {
  const qtyUnits = 12500n + BigInt((base % 4) * 2500); const qtyPrice = [330n, 225n, 275n, 410n][base % 4] * 10000n;
  const rows = []; let rawSum = 0n;
  const add = (row, raw) => { rows.push(row); rawSum += raw; };
  const qtyRaw = qtyUnits * qtyPrice;
  add({ name: `合成附加费Q${base + 1}`, mode: 'quantity_price', date: `${month}-28`, basis: '合成数量×单价核对项', quantity: formatFixed(qtyUnits, 4), unit: '次', unitPrice: formatFixed(qtyPrice, 6), rawAmount: raw10(qtyRaw), amount: visible(qtyRaw), note: '数量×单价高精度原始金额' }, qtyRaw);
  const directRaw = pointToRaw(directCents);
  add({ name: `合成附加费D${base + 1}`, mode: 'direct_amount', date: `${month}-27`, basis: '合成直接应收核对项', quantity: null, unit: null, unitPrice: null, rawAmount: raw10(directRaw), amount: formatFixed(directCents, 2), note: '直接应收固定项冻结2位' }, directRaw);
  if (includeNegative) {
    if (base % 4 === 0) {
      const negQty = -4500n; const raw = negQty * qtyPrice;
      add({ name: `合成附加费负向调整Q${base + 1}`, mode: 'quantity_price', date: `${month}-26`, basis: '合成来源数量更正/冲减（可负）', quantity: formatFixed(negQty, 4, true), unit: '次', unitPrice: formatFixed(qtyPrice, 6), rawAmount: raw10(raw), amount: visible(raw), note: '负向调整：数量为负，保留符号' }, raw);
    } else {
      const cents = -1234n; const raw = pointToRaw(cents);
      add({ name: `合成附加费负向调整D${base + 1}`, mode: 'direct_amount', date: `${month}-26`, basis: '合成直接应收冲减（可负）', quantity: null, unit: null, unitPrice: null, rawAmount: raw10(raw), amount: formatFixed(cents, 2), note: '负向调整：直接金额为负，保留符号' }, raw);
    }
  }
  return { rows, rawSubtotal: raw10(rawSum), subtotal: visible(rawSum) };
}

function modelRows(base, month, count) {
  if (count <= 0) return EMPTY();
  const rows = []; let cents = 0n;
  for (let i = 0; i < count; i += 1) {
    const modelName = MODELS[i % MODELS.length]; const day = 1 + Math.floor(i / MODELS.length); const units = 24000n + BigInt((base + i * 3) % 8) * 1111n;
    const priceCents = [115n, 125n, 135n][(base + i) % 3]; const amount = roundScale(units * priceCents * 10000n, 10, 2); cents += amount;
    rows.push({ modelName, date: `${month}-${pad2(day)}`, tonnes: formatFixed(units, 4), unitPrice: price6(priceCents), amount: formatFixed(amount, 2), note: `合成型号版逐日分摊、逐行取分2位（第${day}日）` });
  }
  return { rows, subtotal: formatFixed(cents, 2) };
}

function packageRows(base) {
  const fixedCents = base % 2 === 0 ? 36000n : 42850n; const qty = 1200000n + BigInt(base % 4) * 123400n; const priceCents = base % 2 === 0 ? 235n : 260n;
  const amount = roundScale(qty * priceCents * 10000n, 10, 2);
  return { rows: [
    { agreementLabel: `合成包库协议F${base + 1}`, mode: 'fixed_monthly', basis: '约定月租固定项（合成演示，非真实合同）', quantity: null, unit: null, unitPrice: null, amount: formatFixed(fixedCents, 2), note: '固定项冻结2位' },
    { agreementLabel: `合成包库协议A${base + 1}`, mode: 'area_unit_price', basis: '面积×月单价固定项取2位（合成演示，非真实面积）', quantity: formatFixed(qty, 4), unit: '平方米', unitPrice: price6(priceCents), amount: formatFixed(amount, 2), note: '公式核对后写2位冻结缓存' },
  ], subtotal: formatFixed(fixedCents + amount, 2) };
}

function containerRows(base, month, chargeWarehouseName, allWarehouses, count) {
  if (count <= 0) return EMPTY();
  const rows = []; let cents = 0n;
  for (let j = 0; j < count; j += 1) {
    const type = j % 2 === 0 ? 'large' : 'small'; const priceCents = type === 'large' ? 38000n : 26000n; const qty = 10000n;
    const amount = roundScale(qty * priceCents * 10000n, 10, 2); cents += amount;
    const charge = chargeWarehouseName; const participants = j === 0 && allWarehouses.length > 1 ? [charge, ...allWarehouses.filter((name) => name !== charge)] : [charge];
    rows.push({ normalizedContainerNo: `DEMO-CN-${String(base * 10 + j + 1).padStart(4, '0')}`, containerType: type, businessDate: `${month}-${pad2(10 + j)}`, quantity: formatFixed(qty, 4), unitPrice: price6(priceCents), amount: formatFixed(amount, 2), chargeWarehouseName: charge, participatingWarehouseNames: [...new Set(participants)], note: participants.length > 1 ? '合成跨仓参与；仅本收费仓收费' : '合成单仓收费' });
  }
  return { rows, subtotal: formatFixed(cents, 2) };
}

const directAmounts = [1750n, 2250n, 1999n, 1234n, 2675n, 1580n];

function groupFor(base, config) {
  const { month, warehouseName, algorithm, storageMode, storageCount = 0, handlingCount = 0, directCents, modelCount = 0, containerCount = 0, allWarehouses, includeNegativeSurcharge = false } = config;
  const emptyStorage = { rows: [], rawSubtotal: RAW_ZERO, subtotal: '0.00' };
  const storage = storageMode === 'ton_day' && algorithm === 'tonne_day' ? storageRows(base, month, storageCount) : emptyStorage;
  return {
    month, warehouseName, storageMode, storage,
    modelStorage: storageMode === 'ton_day' && algorithm === 'model_day' ? modelRows(base, month, modelCount) : EMPTY(),
    storagePackage: storageMode === 'package' ? packageRows(base) : EMPTY(),
    handling: handlingRows(base, month, handlingCount, algorithm), surcharge: surchargeRows(base, month, directCents, includeNegativeSurcharge),
    containerFee: containerRows(base, month, warehouseName, allWarehouses, containerCount),
  };
}

function finalize(frozen, digits) {
  frozen.meta.roundingDigits = digits;
  const groups = frozen.groups; let rawTotal = 0n; const vis = { storage: 0n, pkg: 0n, hand: 0n, sur: 0n, cont: 0n };
  for (const g of groups) {
    vis.storage += parseFixed(g.storage.subtotal, 2, 'storage', true) + parseFixed(g.modelStorage.subtotal, 2, 'model', true);
    rawTotal += parseFixed(g.storage.rawSubtotal, 10, 'storage.raw', true) + pointToRaw(parseFixed(g.modelStorage.subtotal, 2, 'model', true));
    vis.pkg += parseFixed(g.storagePackage.subtotal, 2, 'pkg', true); rawTotal += pointToRaw(parseFixed(g.storagePackage.subtotal, 2, 'pkg', true));
    vis.hand += parseFixed(g.handling.subtotal, 2, 'hand', true); rawTotal += parseFixed(g.handling.rawSubtotal, 10, 'hand.raw', true);
    vis.sur += parseFixed(g.surcharge.subtotal, 2, 'sur', true); rawTotal += parseFixed(g.surcharge.rawSubtotal, 10, 'sur.raw', true);
    vis.cont += parseFixed(g.containerFee.subtotal, 2, 'cont', true); rawTotal += pointToRaw(parseFixed(g.containerFee.subtotal, 2, 'cont', true));
  }
  const pre = vis.storage + vis.pkg + vis.hand + vis.sur + vis.cont;
  const finalCents = roundScale(rawTotal, 10, digits) * 10n ** BigInt(2 - digits);
  frozen.invoiceTotals = {
    storageSubtotal: formatFixed(vis.storage, 2, true), storagePackageSubtotal: formatFixed(vis.pkg, 2, true), handlingSubtotal: formatFixed(vis.hand, 2, true),
    surchargeSubtotal: formatFixed(vis.sur, 2, true), containerFeeSubtotal: formatFixed(vis.cont, 2, true), preRoundingTotal: formatFixed(pre, 2, true),
    finalReceivable: formatFixed(finalCents, 2, true), roundingDifference: formatFixed(finalCents - pre, 2, true), rawTotal: raw10(rawTotal),
  };
  frozen.snapshotSha256 = computeSnapshotSha256(frozen); return frozen;
}

function metaFor(c) {
  return { invoiceNo: c.invoiceNo, versionLabel: c.versionLabel, versionKind: c.versionKind || 'original', originalInvoiceNo: c.originalInvoiceNo ?? null, correctionReason: c.correctionReason ?? null, ownerName: c.ownerName, currency: 'CNY', periodFrom: c.periodFrom, periodTo: c.periodTo, issuedDate: c.issuedDate, roundingDigits: c.digits, storageAlgorithm: c.algorithm, templateKey: TEMPLATE_KEY, templateVersion: TEMPLATE_VERSION };
}

function quarterFixture() {
  const [east, west] = ['示例仓东（合成）', '示例仓西（合成）']; const warehouses = [east, west]; const algorithm = 'tonne_day';
  const meta = metaFor({ invoiceNo: 'DEMO-BILL-2027Q1-0201', versionLabel: 'V1', ownerName: '示例货主甲（合成）', periodFrom: '2027-01', periodTo: '2027-03', issuedDate: '2027-04-05', digits: 2, algorithm });
  const layout = [
    ['2027-01', east, 'ton_day', 4, 3], ['2027-01', west, 'package', 0, 2], ['2027-02', east, 'ton_day', 5, 4],
    ['2027-02', west, 'ton_day', 4, 3], ['2027-03', east, 'ton_day', 3, 3], ['2027-03', west, 'ton_day', 5, 2],
  ];
  const groups = layout.map(([month, warehouseName, storageMode, storageCount, handlingCount], base) => groupFor(base, { month, warehouseName, algorithm, storageMode, storageCount, handlingCount, directCents: directAmounts[base], containerCount: base % 2 === 0 ? 2 : 1, allWarehouses: warehouses, includeNegativeSurcharge: base % 2 === 0 }));
  return finalize({ schemaVersion: SCHEMA_VERSION, meta, groups }, 2);
}

function correctionFixture() {
  const warehouses = ['示例仓北（合成）']; const algorithm = 'tonne_day';
  const meta = metaFor({ invoiceNo: 'DEMO-BILL-2027Q1-0208', versionLabel: 'V2', versionKind: 'correction', originalInvoiceNo: 'DEMO-BILL-2027Q1-0207', correctionReason: '合成演示：补记漏项并重算最终应收（非真实理由）', ownerName: '示例货主乙（合成）', periodFrom: '2027-02', periodTo: '2027-03', issuedDate: '2027-04-08', digits: 0, algorithm });
  const groups = [groupFor(7, { month: '2027-02', warehouseName: warehouses[0], algorithm, storageMode: 'package', handlingCount: 2, directCents: 2088n, containerCount: 1, allWarehouses: warehouses }), groupFor(8, { month: '2027-03', warehouseName: warehouses[0], algorithm, storageMode: 'package', handlingCount: 3, directCents: 1871n, containerCount: 2, allWarehouses: warehouses, includeNegativeSurcharge: true })];
  return finalize({ schemaVersion: SCHEMA_VERSION, meta, groups }, 0);
}

function modelFixture() {
  const warehouses = ['示例仓东（合成）', '示例仓西（合成）']; const algorithm = 'model_day';
  const meta = metaFor({ invoiceNo: 'DEMO-BILL-2027-03-0209', versionLabel: 'V1', ownerName: '示例货主丙（合成）', periodFrom: '2027-03', periodTo: '2027-03', issuedDate: '2027-04-09', digits: 1, algorithm });
  const groups = [groupFor(10, { month: '2027-03', warehouseName: warehouses[0], algorithm, storageMode: 'ton_day', handlingCount: 3, directCents: 2100n, modelCount: 6, containerCount: 2, allWarehouses: warehouses }), groupFor(11, { month: '2027-03', warehouseName: warehouses[1], algorithm, storageMode: 'ton_day', handlingCount: 2, directCents: 1780n, modelCount: 5, containerCount: 1, allWarehouses: warehouses })];
  return finalize({ schemaVersion: SCHEMA_VERSION, meta, groups }, 1);
}

async function main() {
  const fixtures = { 'standard-p2-quarter-v1.1.json': quarterFixture(), 'compact-p0-correction-v1.1.json': correctionFixture(), 'compact-p1-two-warehouse-v1.1.json': modelFixture() };
  const summaries = [];
  for (const [name, fixture] of Object.entries(fixtures)) {
    await fs.mkdir(FIXTURE_DIR, { recursive: true }); await fs.writeFile(path.join(FIXTURE_DIR, name), JSON.stringify(fixture, null, 2) + '\n', 'utf8');
    summaries.push({ fixture: name, algorithm: fixture.meta.storageAlgorithm, groups: fixture.groups.length, storageModes: fixture.groups.map((g) => g.storageMode), finalReceivable: fixture.invoiceTotals.finalReceivable, roundingDifference: fixture.invoiceTotals.roundingDifference, rawTotal: fixture.invoiceTotals.rawTotal, snapshotSha256: fixture.snapshotSha256, totals: fixture.invoiceTotals });
  }
  process.stdout.write(JSON.stringify(summaries, null, 2) + '\n');
}

main().catch((error) => { process.stderr.write(`${error.stack || error.message}\n`); process.exitCode = 1; });

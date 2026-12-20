import { fail } from './errors.mjs';
import { formatFixed, multiplyRounded, parseFixed, roundScale } from './fixed.mjs';

function expectSame(actual, frozen, path) {
  if (actual !== frozen) fail('FROZEN_MISMATCH', `${path} 冻结值与核对公式不一致：核对=${actual} 冻结=${frozen}`);
}

const signed2 = (value, path) => parseFixed(value, 2, path, true);
const signed4 = (value, path) => parseFixed(value, 4, path, true);
const raw10 = (value, path) => parseFixed(value, 10, path, true);
const point2ToRaw10 = (cents) => cents * 100000000n;

function evaluateStorage(section, path) {
  let tonDays = 0n; let rawSum = 0n;
  const rowExpected = section.rows.map((row, index) => {
    const p = `${path}.rows[${index}]`;
    const ending = parseFixed(row.endingTonnes, 4, p); const decrease = parseFixed(row.decreaseTonnes, 4, p);
    const q = parseFixed(row.chargeableTonnes, 4, p); expectSame(formatFixed(ending + decrease, 4), row.chargeableTonnes, `${p}.chargeableTonnes`);
    const rawAmount = q * parseFixed(row.unitPrice, 6, p);
    expectSame(formatFixed(rawAmount, 10), row.rawAmount, `${p}.rawAmount`);
    expectSame(formatFixed(roundScale(rawAmount, 10, 2), 2), row.amount, `${p}.amount`);
    tonDays += q; rawSum += rawAmount;
    return { rawAmount: row.rawAmount, amount: row.amount };
  });
  expectSame(formatFixed(rawSum, 10), section.rawSubtotal, `${path}.rawSubtotal`);
  expectSame(formatFixed(roundScale(rawSum, 10, 2), 2), section.subtotal, `${path}.subtotal`);
  return { rowExpected, totals: { chargeableTonnes: formatFixed(tonDays, 4), rawSubtotal: section.rawSubtotal, amount: section.subtotal } };
}

function evaluateModelStorage(section, path) {
  let tonnes = 0n; let cents = 0n;
  const rowExpected = section.rows.map((row, index) => {
    const p = `${path}.rows[${index}]`; tonnes += parseFixed(row.tonnes, 4, p);
    const amount = multiplyRounded(parseFixed(row.tonnes, 4, p), 4, parseFixed(row.unitPrice, 6, p), 6, 2);
    expectSame(formatFixed(amount, 2), row.amount, `${p}.amount`); cents += amount; return { amount: row.amount };
  });
  expectSame(formatFixed(cents, 2), section.subtotal, `${path}.subtotal`);
  return { rowExpected, totals: { tonnes: formatFixed(tonnes, 4), amount: section.subtotal } };
}

function evaluateStoragePackage(section, path) {
  let cents = 0n;
  const rowExpected = section.rows.map((row, index) => {
    const p = `${path}.rows[${index}]`; const amount = signed2(row.amount, p);
    if (row.mode === 'area_unit_price') {
      const expected = multiplyRounded(parseFixed(row.quantity, 4, p), 4, parseFixed(row.unitPrice, 6, p), 6, 2);
      expectSame(formatFixed(expected, 2), row.amount, `${p}.amount`);
    }
    cents += amount; return { amount: row.amount, formulaExpected: row.mode === 'area_unit_price' ? row.amount : null };
  });
  expectSame(formatFixed(cents, 2), section.subtotal, `${path}.subtotal`);
  return { rowExpected, totals: { amount: section.subtotal } };
}

function handlingRaw(row, p, algorithm) {
  const product = signed4(row.tonnes, p) * parseFixed(row.unitPrice, 6, p);
  if (algorithm === 'tonne_day') return product;
  return point2ToRaw10(roundScale(product, 10, 2));
}

function evaluateHandling(section, path, algorithm) {
  let tonnes = 0n; let rawSum = 0n; let cents = 0n;
  const rowExpected = section.rows.map((row, index) => {
    const p = `${path}.rows[${index}]`; tonnes += signed4(row.tonnes, p);
    const raw = handlingRaw(row, p, algorithm); expectSame(formatFixed(raw, 10), row.rawAmount, `${p}.rawAmount`);
    const amount = roundScale(raw, 10, 2); expectSame(formatFixed(amount, 2), row.amount, `${p}.amount`);
    rawSum += raw; cents += amount; return { rawAmount: row.rawAmount, amount: row.amount };
  });
  expectSame(formatFixed(rawSum, 10), section.rawSubtotal, `${path}.rawSubtotal`);
  expectSame(formatFixed(cents, 2), section.subtotal, `${path}.subtotal`);
  return { rowExpected, totals: { tonnes: formatFixed(tonnes, 4), rawSubtotal: section.rawSubtotal, amount: section.subtotal } };
}

function surchargeRaw(row, p) {
  if (row.mode === 'quantity_price') return signed4(row.quantity, p) * parseFixed(row.unitPrice, 6, p);
  const raw = raw10(row.rawAmount, p); const cents = signed2(row.amount, p);
  if (raw !== point2ToRaw10(cents)) fail('FROZEN_MISMATCH', `${p}.rawAmount 直接应收必须等于冻结的两位金额（扩为 10 位）`);
  return raw;
}

function evaluateSurcharge(section, path) {
  let rawSum = 0n; let cents = 0n;
  const rowExpected = section.rows.map((row, index) => {
    const p = `${path}.rows[${index}]`; const raw = surchargeRaw(row, p);
    expectSame(formatFixed(raw, 10), row.rawAmount, `${p}.rawAmount`);
    const amount = roundScale(raw, 10, 2); expectSame(formatFixed(amount, 2), row.amount, `${p}.amount`);
    rawSum += raw; cents += amount; return { rawAmount: row.rawAmount, amount: row.amount, formulaExpected: row.amount };
  });
  expectSame(formatFixed(rawSum, 10), section.rawSubtotal, `${path}.rawSubtotal`);
  expectSame(formatFixed(cents, 2), section.subtotal, `${path}.subtotal`);
  return { rowExpected, totals: { rawSubtotal: section.rawSubtotal, amount: section.subtotal } };
}

function evaluateContainerFee(section, path) {
  let quantity = 0n; let cents = 0n;
  const rowExpected = section.rows.map((row, index) => {
    const p = `${path}.rows[${index}]`; const qty = parseFixed(row.quantity, 4, p);
    const amount = multiplyRounded(qty, 4, parseFixed(row.unitPrice, 6, p), 6, 2);
    expectSame(formatFixed(amount, 2), row.amount, `${p}.amount`); quantity += qty; cents += amount; return { amount: row.amount };
  });
  expectSame(formatFixed(cents, 2), section.subtotal, `${path}.subtotal`);
  return { rowExpected, totals: { quantity: formatFixed(quantity, 4), amount: section.subtotal } };
}

function evaluateTotals(groups, frozen) {
  const visible = { storage: 0n, storagePackage: 0n, handling: 0n, surcharge: 0n, containerFee: 0n };
  let raw = 0n;
  groups.forEach((g) => {
    const storage = signed2(g.storage.totals.amount, 'storage'); const model = signed2(g.modelStorage.totals.amount, 'modelStorage');
    visible.storage += storage + model; raw += raw10(g.storage.totals.rawSubtotal, 'storage.rawSubtotal') + point2ToRaw10(model);
    visible.storagePackage += signed2(g.storagePackage.totals.amount, 'storagePackage'); raw += point2ToRaw10(signed2(g.storagePackage.totals.amount, 'storagePackage'));
    visible.handling += signed2(g.handling.totals.amount, 'handling'); raw += raw10(g.handling.totals.rawSubtotal, 'handling.rawSubtotal');
    visible.surcharge += signed2(g.surcharge.totals.amount, 'surcharge'); raw += raw10(g.surcharge.totals.rawSubtotal, 'surcharge.rawSubtotal');
    visible.containerFee += signed2(g.containerFee.totals.amount, 'containerFee'); raw += point2ToRaw10(signed2(g.containerFee.totals.amount, 'containerFee'));
  });
  const t = frozen.invoiceTotals;
  expectSame(formatFixed(visible.storage, 2), t.storageSubtotal, 'invoiceTotals.storageSubtotal');
  expectSame(formatFixed(visible.storagePackage, 2), t.storagePackageSubtotal, 'invoiceTotals.storagePackageSubtotal');
  expectSame(formatFixed(visible.handling, 2), t.handlingSubtotal, 'invoiceTotals.handlingSubtotal');
  expectSame(formatFixed(visible.surcharge, 2), t.surchargeSubtotal, 'invoiceTotals.surchargeSubtotal');
  expectSame(formatFixed(visible.containerFee, 2), t.containerFeeSubtotal, 'invoiceTotals.containerFeeSubtotal');
  expectSame(formatFixed(raw, 10), t.rawTotal, 'invoiceTotals.rawTotal');
  const pre = visible.storage + visible.storagePackage + visible.handling + visible.surcharge + visible.containerFee;
  expectSame(formatFixed(pre, 2), t.preRoundingTotal, 'invoiceTotals.preRoundingTotal');
  const final = signed2(t.finalReceivable, 'invoiceTotals.finalReceivable'); const diff = signed2(t.roundingDifference, 'invoiceTotals.roundingDifference');
  if (final - pre !== diff) fail('TOTAL_IDENTITY', '最终应收 − 可见分项合计 必须等于冻结的最终舍入差额');
  const roundedAtDigits = roundScale(raw, 10, frozen.meta.roundingDigits);
  const roundedCents = roundedAtDigits * 10n ** BigInt(2 - frozen.meta.roundingDigits);
  if (roundedCents !== final) fail('FINAL_ROUNDING', '最终应收必须等于未舍入高精度总金额按货主精度 HALF_UP 的结果');
  return { ...t };
}

export function evaluateInvoice(frozen) {
  const algorithm = frozen.meta.storageAlgorithm;
  const groups = frozen.groups.map((group, index) => {
    const p = `groups[${index}]`;
    const storage = evaluateStorage(group.storage, `${p}.storage`); const modelStorage = evaluateModelStorage(group.modelStorage, `${p}.modelStorage`);
    const storagePackage = evaluateStoragePackage(group.storagePackage, `${p}.storagePackage`); const handling = evaluateHandling(group.handling, `${p}.handling`, algorithm);
    const surcharge = evaluateSurcharge(group.surcharge, `${p}.surcharge`); const containerFee = evaluateContainerFee(group.containerFee, `${p}.containerFee`);
    const rent = signed2(storage.totals.amount, p) + signed2(modelStorage.totals.amount, p); const packageCents = signed2(storagePackage.totals.amount, p);
    const total = rent + packageCents + signed2(handling.totals.amount, p) + signed2(surcharge.totals.amount, p) + signed2(containerFee.totals.amount, p);
    return { storage, modelStorage, storagePackage, handling, surcharge, containerFee, rentTotal: formatFixed(rent, 2), groupTotal: formatFixed(total, 2) };
  });
  return { groups, invoiceTotals: evaluateTotals(groups, frozen) };
}

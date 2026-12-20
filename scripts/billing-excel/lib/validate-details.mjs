import { fail } from './errors.mjs';
import { assertKeys, dateString, enumValue, fixedValue, integerNumber, optionalNote, text } from './input-rules.mjs';

const STORAGE_KEYS = ['productName', 'date', 'documentNo', 'summary', 'endingTonnes', 'decreaseTonnes', 'chargeableTonnes', 'unitPrice', 'rawAmount', 'amount', 'note'];
const MODEL_KEYS = ['modelName', 'date', 'tonnes', 'unitPrice', 'amount', 'note'];
const PACKAGE_KEYS = ['agreementLabel', 'mode', 'basis', 'quantity', 'unit', 'unitPrice', 'amount', 'note'];
const HANDLING_KEYS = ['modelName', 'productName', 'date', 'documentNo', 'itemName', 'direction', 'tonnes', 'unitPrice', 'rawAmount', 'amount', 'note'];
const SURCHARGE_KEYS = ['name', 'mode', 'date', 'basis', 'quantity', 'unit', 'unitPrice', 'rawAmount', 'amount', 'note'];
const CONTAINER_KEYS = ['normalizedContainerNo', 'containerType', 'businessDate', 'quantity', 'unitPrice', 'amount', 'chargeWarehouseName', 'participatingWarehouseNames', 'note'];

const money = (value, path, signed = true) => fixedValue(value, 2, path, signed);
const price6 = (value, path) => fixedValue(value, 6, path);
const raw10 = (value, path) => fixedValue(value, 10, path, true);
const tonnes4 = (value, path, signed = false) => fixedValue(value, 4, path, signed);

function checkRows(section, path, allowed, limit) {
  assertKeys(section, allowed, path);
  if (!Array.isArray(section.rows) || section.rows.length > limit) fail('ROWS', `${path}.rows 必须是不超过 ${limit} 行的数组`);
}

function storageRow(row, path, month) {
  assertKeys(row, STORAGE_KEYS, path);
  text(row.productName, `${path}.productName`, { max: 120 }); dateString(row.date, `${path}.date`, month);
  text(row.documentNo, `${path}.documentNo`, { max: 80 }); text(row.summary, `${path}.summary`, { max: 160 });
  tonnes4(row.endingTonnes, `${path}.endingTonnes`); tonnes4(row.decreaseTonnes, `${path}.decreaseTonnes`); tonnes4(row.chargeableTonnes, `${path}.chargeableTonnes`);
  price6(row.unitPrice, `${path}.unitPrice`); fixedValue(row.rawAmount, 10, `${path}.rawAmount`); money(row.amount, `${path}.amount`, false); optionalNote(row.note, `${path}.note`);
}

export function checkStorage(section, path, month) {
  checkRows(section, path, ['rows', 'subtotal', 'rawSubtotal'], 2000);
  section.rows.forEach((row, i) => storageRow(row, `${path}.rows[${i}]`, month));
  fixedValue(section.rawSubtotal, 10, `${path}.rawSubtotal`); money(section.subtotal, `${path}.subtotal`, false);
}

export function checkModelStorage(section, path, month) {
  checkRows(section, path, ['rows', 'subtotal'], 2000);
  section.rows.forEach((row, i) => {
    const p = `${path}.rows[${i}]`; assertKeys(row, MODEL_KEYS, p);
    text(row.modelName, `${p}.modelName`, { max: 120 }); dateString(row.date, `${p}.date`, month);
    tonnes4(row.tonnes, `${p}.tonnes`); price6(row.unitPrice, `${p}.unitPrice`); money(row.amount, `${p}.amount`, false); optionalNote(row.note, `${p}.note`);
  });
  money(section.subtotal, `${path}.subtotal`, false);
}

export function checkStoragePackage(section, path) {
  checkRows(section, path, ['rows', 'subtotal'], 500);
  section.rows.forEach((row, i) => {
    const p = `${path}.rows[${i}]`; assertKeys(row, PACKAGE_KEYS, p);
    text(row.agreementLabel, `${p}.agreementLabel`, { max: 80 }); enumValue(row.mode, ['fixed_monthly', 'area_unit_price'], `${p}.mode`); text(row.basis, `${p}.basis`, { max: 240 });
    if (row.mode === 'area_unit_price') { tonnes4(row.quantity, `${p}.quantity`); text(row.unit, `${p}.unit`, { max: 24 }); price6(row.unitPrice, `${p}.unitPrice`); }
    else if (row.quantity !== null || row.unit !== null || row.unitPrice !== null) fail('PACKAGE_FIXED', `${p} 约定月租行的数量/单位/单价必须为 null`);
    money(row.amount, `${p}.amount`, false); optionalNote(row.note, `${p}.note`);
  });
  money(section.subtotal, `${path}.subtotal`, false);
}

function handlingRow(row, path, month, algorithm) {
  assertKeys(row, HANDLING_KEYS, path);
  if (algorithm === 'model_day') text(row.modelName, `${path}.modelName`, { max: 120 });
  else if (row.modelName !== null) fail('HANDLING_MODEL', `${path}.modelName 仅在 model_day 型号版必填，吨位版必须为 null`);
  text(row.productName, `${path}.productName`, { max: 120 }); dateString(row.date, `${path}.date`, month);
  text(row.documentNo, `${path}.documentNo`, { max: 80 }); text(row.itemName, `${path}.itemName`, { max: 120 });
  enumValue(row.direction, ['inbound', 'outbound'], `${path}.direction`); tonnes4(row.tonnes, `${path}.tonnes`, true);
  price6(row.unitPrice, `${path}.unitPrice`); raw10(row.rawAmount, `${path}.rawAmount`); money(row.amount, `${path}.amount`); optionalNote(row.note, `${path}.note`);
}

export function checkHandling(section, path, month, algorithm) {
  checkRows(section, path, ['rows', 'subtotal', 'rawSubtotal'], 2000);
  section.rows.forEach((row, i) => handlingRow(row, `${path}.rows[${i}]`, month, algorithm));
  raw10(section.rawSubtotal, `${path}.rawSubtotal`); money(section.subtotal, `${path}.subtotal`);
}

function surchargeRow(row, path) {
  assertKeys(row, SURCHARGE_KEYS, path); text(row.name, `${path}.name`, { max: 120 });
  enumValue(row.mode, ['quantity_price', 'direct_amount'], `${path}.mode`); dateString(row.date, `${path}.date`); text(row.basis, `${path}.basis`, { max: 240 });
  if (row.mode === 'quantity_price') { tonnes4(row.quantity, `${path}.quantity`, true); text(row.unit, `${path}.unit`, { max: 24 }); price6(row.unitPrice, `${path}.unitPrice`); }
  else if (row.quantity !== null || row.unit !== null || row.unitPrice !== null) fail('SURCHARGE_DIRECT', `${path} 直接应收行的数量/单位/单价必须为 null`);
  raw10(row.rawAmount, `${path}.rawAmount`); money(row.amount, `${path}.amount`); optionalNote(row.note, `${path}.note`);
}

export function checkSurcharge(section, path) {
  checkRows(section, path, ['rows', 'subtotal', 'rawSubtotal'], 500);
  section.rows.forEach((row, i) => surchargeRow(row, `${path}.rows[${i}]`));
  raw10(section.rawSubtotal, `${path}.rawSubtotal`); money(section.subtotal, `${path}.subtotal`);
}

export function checkContainerFee(section, path, group, state) {
  checkRows(section, path, ['rows', 'subtotal'], 1000);
  section.rows.forEach((row, i) => {
    const p = `${path}.rows[${i}]`; assertKeys(row, CONTAINER_KEYS, p);
    text(row.normalizedContainerNo, `${p}.normalizedContainerNo`, { max: 40, pattern: /^[A-Z0-9][A-Z0-9-]{2,31}$/ });
    enumValue(row.containerType, ['large', 'small'], `${p}.containerType`); dateString(row.businessDate, `${p}.businessDate`);
    tonnes4(row.quantity, `${p}.quantity`); price6(row.unitPrice, `${p}.unitPrice`); money(row.amount, `${p}.amount`, false);
    text(row.chargeWarehouseName, `${p}.chargeWarehouseName`, { max: 120 });
    if (row.chargeWarehouseName !== group.warehouseName) fail('CONTAINER_WAREHOUSE', `${p}.chargeWarehouseName 必须等于所在分组收费仓`);
    if (!Array.isArray(row.participatingWarehouseNames) || row.participatingWarehouseNames.length < 1 || row.participatingWarehouseNames.length > 20) fail('CONTAINER_PARTICIPANTS', `${p}.participatingWarehouseNames 必须含 1..20 个参与仓`);
    const seen = new Set(); row.participatingWarehouseNames.forEach((name, k) => { text(name, `${p}.participatingWarehouseNames[${k}]`, { max: 120 }); if (seen.has(name)) fail('CONTAINER_PARTICIPANTS', `${p} 参与仓重复`); seen.add(name); });
    if (!seen.has(row.chargeWarehouseName)) fail('CONTAINER_PARTICIPANTS', `${p} 参与仓必须包含收费仓`);
    const key = `${row.businessDate}|${row.normalizedContainerNo}`; if (state.containerKeys.has(key)) fail('CONTAINER_DUPLICATE', `${p} 同业务日同规范化柜号只能收费一次`); state.containerKeys.add(key);
    optionalNote(row.note, `${p}.note`);
  });
  money(section.subtotal, `${path}.subtotal`, false);
}

export function checkTotals(totals) {
  const keys = ['storageSubtotal', 'storagePackageSubtotal', 'handlingSubtotal', 'surchargeSubtotal', 'containerFeeSubtotal', 'preRoundingTotal', 'finalReceivable', 'roundingDifference', 'rawTotal'];
  assertKeys(totals, keys, 'invoiceTotals');
  for (const key of keys.slice(0, 8)) money(totals[key], `invoiceTotals.${key}`);
  raw10(totals.rawTotal, 'invoiceTotals.rawTotal');
}

import { fail } from './errors.mjs';
import { assertKeys, checkTop, enumValue, monthString, text } from './input-rules.mjs';
import { checkContainerFee, checkHandling, checkModelStorage, checkStorage, checkStoragePackage, checkSurcharge, checkTotals } from './validate-details.mjs';

function checkGroup(group, index, state) {
  const path = `groups[${index}]`;
  assertKeys(group, ['month', 'warehouseName', 'storageMode', 'storage', 'modelStorage', 'storagePackage', 'handling', 'surcharge', 'containerFee'], path);
  monthString(group.month, `${path}.month`);
  if (group.month < state.periodFrom || group.month > state.periodTo) fail('MONTH_RANGE', `${path}.month 不在计费期间内`);
  if (group.month < state.previousMonth) fail('MONTH_ORDER', 'groups 必须按月份升序排列');
  text(group.warehouseName, `${path}.warehouseName`, { max: 120 });
  enumValue(group.storageMode, ['ton_day', 'package'], `${path}.storageMode`);
  const key = `${group.month}\u0000${group.warehouseName}`;
  if (state.keys.has(key)) fail('GROUP_DUPLICATE', `${path} 同账期同仓库只能出现一次`);
  state.keys.add(key);
  state.previousMonth = group.month;
  checkStorage(group.storage, `${path}.storage`, group.month);
  checkModelStorage(group.modelStorage, `${path}.modelStorage`, group.month);
  checkStoragePackage(group.storagePackage, `${path}.storagePackage`);
  checkHandling(group.handling, `${path}.handling`, group.month, state.algorithm);
  checkSurcharge(group.surcharge, `${path}.surcharge`);
  checkContainerFee(group.containerFee, `${path}.containerFee`, group, state);
}

function assertAlgorithmSelection(frozen) {
  const empty = (section, raw = false) => section.rows.length === 0 && section.subtotal === '0.00' && (!raw || section.rawSubtotal === '0.0000000000');
  const algorithm = frozen.meta.storageAlgorithm;
  for (const [index, group] of frozen.groups.entries()) {
    const p = `groups[${index}]`;
    if (group.storageMode === 'package') {
      if (!empty(group.storage, true) || !empty(group.modelStorage)) fail('ALGORITHM_ROWS', `${p} 包库月不得生成吨天/型号仓租，仅允许 storagePackage 独立列示`);
    } else if (algorithm === 'tonne_day') {
      if (!empty(group.storagePackage) || !empty(group.modelStorage)) fail('ALGORITHM_ROWS', `${p} 吨位版 ton_day 月不允许型号仓租或包库月租行`);
    } else if (!empty(group.storagePackage) || !empty(group.storage, true)) {
      fail('ALGORITHM_ROWS', `${p} 型号版 ton_day 月不允许吨天仓租或包库月租行`);
    }
  }
}

export function validateShape(frozen) {
  checkTop(frozen);
  checkTotals(frozen.invoiceTotals);
  const state = { periodFrom: frozen.meta.periodFrom, periodTo: frozen.meta.periodTo, previousMonth: '0000-00', keys: new Set(), containerKeys: new Set(), algorithm: frozen.meta.storageAlgorithm };
  frozen.groups.forEach((group, index) => checkGroup(group, index, state));
  assertAlgorithmSelection(frozen);
}

export function validateFrozenInvoice(frozen) {
  validateShape(frozen);
  return frozen;
}

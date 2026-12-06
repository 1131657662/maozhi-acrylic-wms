import { randomUUID } from 'node:crypto';
import type { StatementChange, StatementLine } from '@wms/contracts';
import { gramsToDecimal } from '../../db/weight.ts';

function key(line: StatementLine): string {
  return `${line.direction}\u0000${line.lineKind}\u0000${line.sourceKind}\u0000${line.sourceId}`;
}

const compared = [
  'businessDate',
  'documentNo',
  'tripNo',
  'vehicleNo',
  'customerName',
  'warehouseCode',
  'warehouseName',
  'productCode',
  'productName',
  'productModel',
  'batchNo',
  'grade',
  'packages',
  'weightGrams',
] as const;

function changedFields(previous: StatementLine, current: StatementLine): string[] {
  return compared.filter((field) => previous[field] !== current[field]);
}

function reasonFor(current: StatementLine, fields: string[]): string {
  if (current.reason) return current.reason;
  if (fields.includes('packages') || fields.includes('weightGrams')) return '数量变更';
  if (fields.includes('businessDate')) return '业务日期更正';
  return '来源信息变更';
}

function changeOf(
  kind: StatementChange['changeKind'],
  direction: StatementLine['direction'],
  line: StatementLine,
  before: { packages: number; weightGrams: number },
  after: { packages: number; weightGrams: number },
  reason: string,
): StatementChange {
  return {
    id: randomUUID(),
    changeNo: 1,
    changeKind: kind,
    direction,
    sourceKind: line.sourceKind,
    sourceId: line.sourceId,
    sourceNo: line.sourceNo,
    documentNo: line.documentNo,
    tripNo: line.tripNo,
    businessDate: line.businessDate,
    packagesBefore: before.packages,
    weightGramsBefore: before.weightGrams,
    packagesAfter: after.packages,
    weightGramsAfter: after.weightGrams,
    packagesDelta: after.packages - before.packages,
    weightGramsDelta: after.weightGrams - before.weightGrams,
    reason,
  };
}

/**
 * 更正版差额区：以「方向 + 行类型 + 来源 + 来源主键」为键比较上一版与本版。
 * added = 本版新增；removed = 上一版有而本版没有；changed = 同一来源的日期/数量/显示信息变化。
 * 差额只用于阅读与核对，不替代完整月单。
 */
export function diffLines(previous: StatementLine[], current: StatementLine[]): StatementChange[] {
  const before = new Map(previous.map((line) => [key(line), line]));
  const after = new Map(current.map((line) => [key(line), line]));
  const changes: StatementChange[] = [];
  for (const [lineKey, line] of after) {
    const old = before.get(lineKey);
    if (!old) {
      changes.push(
        changeOf(
          'added',
          line.direction,
          line,
          { packages: 0, weightGrams: 0 },
          { packages: line.packages, weightGrams: line.weightGrams },
          line.reason ?? '新增有效事实',
        ),
      );
      continue;
    }
    const fields = changedFields(old, line);
    if (!fields.length) continue;
    changes.push(
      changeOf(
        'changed',
        line.direction,
        line,
        { packages: old.packages, weightGrams: old.weightGrams },
        { packages: line.packages, weightGrams: line.weightGrams },
        reasonFor(line, fields),
      ),
    );
  }
  for (const [lineKey, line] of before) {
    if (after.has(lineKey)) continue;
    changes.push(
      changeOf(
        'removed',
        line.direction,
        line,
        { packages: line.packages, weightGrams: line.weightGrams },
        { packages: 0, weightGrams: 0 },
        line.reason ?? '事实已撤销或移出本业务月',
      ),
    );
  }
  return changes
    .sort(
      (left, right) =>
        left.businessDate.localeCompare(right.businessDate) ||
        left.documentNo.localeCompare(right.documentNo) ||
        (left.tripNo ?? 0) - (right.tripNo ?? 0) ||
        left.sourceNo.localeCompare(right.sourceNo),
    )
    .map((change, index) => ({ ...change, changeNo: index + 1 }));
}

export function changeTonnes(weightGrams: number): string {
  return gramsToDecimal(weightGrams);
}

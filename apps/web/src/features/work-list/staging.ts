import { useMemo, useState } from 'react';
import type { WorkListItemInput, WorkListOperation } from '@wms/contracts';

export interface StagedAdd {
  key: string;
  kind: 'add';
  lineId: string;
  input: WorkListItemInput;
  /** 条码包的目录参考重量（只用于暂存行展示；以服务端保存结果为准）。 */
  previewWeightGrams: number | null;
}
export interface StagedRemove {
  key: string;
  kind: 'remove';
  itemId: string;
  reason: string | null;
}
export interface StagedReplace {
  key: string;
  kind: 'replace';
  itemId: string;
  lineId: string;
  input: WorkListItemInput;
  previewWeightGrams: number | null;
  reason: string | null;
}
export type Staged = StagedAdd | StagedRemove | StagedReplace;

/**
 * 暂存本次编辑：新增、撤回、换包都先在页面内暂存，点「保存作业」时一次性提交并带清单版本；
 * 版本冲突时保留暂存供重开核对后重新提交（`WEB_UX_SPEC` §7.1 保存语义）。
 */
export function useWorkListStaging() {
  const [staged, setStaged] = useState<Staged[]>([]);
  const add = (lineId: string, input: WorkListItemInput, previewWeightGrams: number | null) =>
    setStaged((current) => [
      ...current,
      { key: crypto.randomUUID(), kind: 'add', lineId, input, previewWeightGrams },
    ]);
  const remove = (itemId: string, reason: string | null) =>
    setStaged((current) => [
      ...current.filter((entry) => entry.kind === 'add' || entry.itemId !== itemId),
      { key: crypto.randomUUID(), kind: 'remove', itemId, reason },
    ]);
  const replace = (
    itemId: string,
    lineId: string,
    input: WorkListItemInput,
    previewWeightGrams: number | null,
    reason: string | null,
  ) =>
    setStaged((current) => [
      ...current.filter((entry) => entry.kind === 'add' || entry.itemId !== itemId),
      { key: crypto.randomUUID(), kind: 'replace', itemId, lineId, input, previewWeightGrams, reason },
    ]);
  const cancel = (key: string) => setStaged((current) => current.filter((entry) => entry.key !== key));
  const clear = () => setStaged([]);
  const operations = useMemo(
    () =>
      staged.map((entry): WorkListOperation => {
        if (entry.kind === 'add') return { type: 'add', item: entry.input };
        if (entry.kind === 'remove') return { type: 'remove', itemId: entry.itemId, reason: entry.reason };
        return { type: 'replace', itemId: entry.itemId, reason: entry.reason, item: entry.input };
      }),
    [staged],
  );
  const counts = useMemo(
    () => ({
      add: staged.filter((entry) => entry.kind === 'add').length,
      remove: staged.filter((entry) => entry.kind === 'remove').length,
      replace: staged.filter((entry) => entry.kind === 'replace').length,
    }),
    [staged],
  );
  return { staged, counts, operations, add, remove, replace, cancel, clear };
}

export type WorkListStaging = ReturnType<typeof useWorkListStaging>;

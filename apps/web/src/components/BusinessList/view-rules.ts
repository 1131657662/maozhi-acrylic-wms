import { viewCopy } from './view-copy';

/**
 * OVR-3（P0-2 / P0-9）：保存视图 / 重命名视图的统一名称规则。
 * list-view-toolbar、document-view-menu、report-view-menu 三处入口共用本文件，禁止各自再写一套校验。
 * 只做纯规则判定，不写存储、不弹确认；调用方按返回的 plan 走 model.save / model.rename 与覆盖确认。
 */

export type ViewNameIssue = 'empty' | 'reserved';

export type SaveViewPlan =
  | { kind: 'invalid'; issue: ViewNameIssue; name: string }
  | { kind: 'create'; name: string }
  /** 名称等于当前选中/正在使用的视图：原地更新，不弹覆盖确认。 */
  | { kind: 'update'; name: string }
  /** 名称命中另一个已有视图：必须经点名覆盖确认（确认「覆盖」才写入；取消不写且保留输入）。 */
  | { kind: 'overwrite'; name: string };

export type RenameViewPlan =
  | { kind: 'noop' }
  | { kind: 'invalid'; issue: ViewNameIssue; name: string }
  /** 重命名严格拒绝重名，不提供覆盖。 */
  | { kind: 'duplicate'; name: string }
  | { kind: 'rename'; name: string };

/** trim 后校验：空名 / 仅空白 / 保留名「全部」一律非法，不写入。 */
export function validateViewName(
  raw: string,
): { ok: true; name: string } | { ok: false; issue: ViewNameIssue; name: string } {
  const name = raw.trim();
  if (!name) return { ok: false, issue: 'empty', name };
  if (name === viewCopy.all) return { ok: false, issue: 'reserved', name };
  return { ok: true, name };
}

/** 字段提示文案（空/「全部」共用 viewCopy.invalid；重名另用 viewCopy.duplicate）。 */
export function viewNameErrorMessage(_issue: ViewNameIssue): string {
  return viewCopy.invalid;
}

/**
 * 保存当前视图 / 另存为的计划：
 * - 空或「全部」→ invalid；
 * - 名称 == 当前视图名（且该视图已存在）→ update，原地保存、不确认；
 * - 名称命中另一个已有视图 → overwrite，需先经点名覆盖确认；
 * - 其它 → create。
 */
export function planSaveView(raw: string, existingNames: readonly string[], currentName?: string): SaveViewPlan {
  const checked = validateViewName(raw);
  if (!checked.ok) return { kind: 'invalid', issue: checked.issue, name: checked.name };
  const { name } = checked;
  if (!existingNames.includes(name)) return { kind: 'create', name };
  if (currentName && name === currentName) return { kind: 'update', name };
  return { kind: 'overwrite', name };
}

/**
 * 重命名的计划：
 * - 空或「全部」→ invalid；
 * - trim 后与当前名相同 → noop（关闭对话框，不写入）；
 * - 命中其它已有视图 → duplicate（严格拒绝并提示，不提供覆盖）；
 * - 其它 → rename。
 */
export function planRenameView(raw: string, currentName: string, existingNames: readonly string[]): RenameViewPlan {
  const checked = validateViewName(raw);
  if (!checked.ok) return { kind: 'invalid', issue: checked.issue, name: checked.name };
  const { name } = checked;
  if (name === currentName) return { kind: 'noop' };
  if (existingNames.includes(name)) return { kind: 'duplicate', name };
  return { kind: 'rename', name };
}

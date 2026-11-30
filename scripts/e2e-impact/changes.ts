export interface ChangedPath {
  readonly file: string;
  /** 相对 base 已删除的文件：仍需按路径选受影响 spec，不能当作「无变更」。 */
  readonly deleted: boolean;
}

/** 读取 `git status --porcelain -z --untracked-files=all`，只取未跟踪（??）条目。 */
export function parseUntrackedStatus(output: string): string[] {
  const files: string[] = [];
  for (const token of output.split('\0')) {
    if (token.startsWith('?? ')) files.push(token.slice(3));
  }
  return files;
}

/** 合并 tracked 变更、删除与未跟踪文件；删除标记优先，输出按路径排序便于稳定比对。 */
export function mergeChangedPaths(
  tracked: readonly string[],
  deleted: readonly string[],
  untracked: readonly string[],
): ChangedPath[] {
  const merged = new Map<string, boolean>();
  for (const file of [...tracked, ...untracked]) {
    if (!merged.has(file)) merged.set(file, false);
  }
  for (const file of deleted) merged.set(file, true);
  return [...merged.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([file, isDeleted]) => ({ file, deleted: isDeleted }));
}

/** UX_STANDARDS §11.6 文案审查禁用词：只检查 apps/web/src 的用户可见文案，不检查注释与标识符。 */
export const FORBIDDEN_WORDS = [
  '口径',
  '快照',
  '主数据',
  '幂等',
  '事务',
  '回滚',
  '落库',
  '校验',
  '枚举',
  '字段',
  '接口',
  '参数',
  '占位',
  '待接入',
  '硬编码',
] as const;

export type ForbiddenWord = (typeof FORBIDDEN_WORDS)[number];

/**
 * R2 全栈扫描追加词表（与 R2_COPY_GOVERNANCE §3.4/§12 对齐）。
 * Web 默认 check:copy 继续只使用 FORBIDDEN_WORDS；check:copy:full 使用两者并集。
 * 「件重桶」覆盖“件重桶层”；「口径」已覆盖“报表口径/统计口径”。
 */
export const R2_FORBIDDEN_WORDS = [
  '件重桶',
  '聚合层',
  '全部层',
  '桶键',
  '实桶',
  '影子桶',
  '回写',
  '重述视图',
  '入账视图',
  '流水水位',
  '数值水位',
  '内部对象',
  '内部名称',
  '数据版本号',
] as const;

export const FULL_FORBIDDEN_WORDS: readonly string[] = [...FORBIDDEN_WORDS, ...R2_FORBIDDEN_WORDS];
export type TextKind = 'string' | 'template' | 'jsx-text';
export type ExemptionKind = 'business' | 'legacy';

export interface CopyHit {
  /** 仓库相对路径，统一使用 / 分隔。 */
  readonly file: string;
  /** 1 起的行号。 */
  readonly line: number;
  readonly word: string;
  /** 归一化后的文案片段，用于定位与 allowlist 展示。 */
  readonly text: string;
  readonly kind: TextKind;
}

export interface AllowlistPhrase {
  /** 已批准的业务词；匹配前先从文案中去掉，避免「字段配置」「自定义字段」误报「字段」。 */
  readonly text: string;
  readonly reason: string;
}

export interface AllowlistFileEntry {
  /** 精确文件路径；一条条目放行该文件内该词的全部出现（列表/空态/确认等同一业务词）。 */
  readonly file: string;
  readonly word: ForbiddenWord;
  readonly kind: ExemptionKind;
  readonly reason: string;
}

export interface CopyAllowlist {
  readonly phrases: readonly AllowlistPhrase[];
  readonly files: readonly AllowlistFileEntry[];
}

export interface MatchedHit {
  readonly hit: CopyHit;
  readonly entry: AllowlistFileEntry;
}

export interface CopyMatchResult {
  readonly allowed: MatchedHit[];
  readonly violations: CopyHit[];
  readonly stale: AllowlistFileEntry[];
}

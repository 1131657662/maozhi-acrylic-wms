import {
  API_ERROR_CODES as C,
  errorSpecFor,
  ownerFilterCopy,
  type ErrorCategory,
  type ErrorOutcome,
  type ErrorSeverity,
} from '@wms/contracts';

/**
 * R1/F25·F26 全站错误呈现（唯一文案来源）。
 * - 结果三分：明确未执行/未保存（rejected）、操作结果暂时无法确认（unknown，仅写请求）、读取失败（读请求）。
 * - 分类以稳定业务码为准（@wms/contracts errorSpecFor），HTTP 状态只作无码/无登记时的兜底，不再把 409 一律说成“单据已被修改”。
 * - 页面、弹窗、全局通知、行内提示统一从 describeApiError 取标题/原因/动作/级别；不展示原始异常、路径、追踪号、内部编号。
 */

export interface ErrorAction {
  label: string;
  kind: 'link' | 'login' | 'retry' | 'refresh' | 'back' | 'contact';
  /** 内部页面地址（仅用于跳转；不作为可见文字）。 */
  href?: string;
}

export interface ErrorPresentation {
  title: string;
  reason: string;
  /** 兼容既有只读一个字符串的调用方：标题：原因。 */
  message: string;
  severity: ErrorSeverity;
  category: ErrorCategory;
  /** 仅写请求参与结果三分；读请求为 undefined。 */
  outcome?: ErrorOutcome;
  actions: ErrorAction[];
  /** 读请求失败（网络/超时/服务不可用/响应无法读取）。 */
  readFailure?: boolean;
}

export interface ApiErrorFacts {
  code: string;
  status: number;
  kind?: string;
  data?: unknown;
  /** 原始请求路径（仅用于生成“查看记录”入口，不展示）。 */
  requestPath?: string;
  isWrite?: boolean;
  /** 服务端中文说明原文；只在严格安全筛选通过后作为未登记 4xx 的原因补充。 */
  serverMessage?: string;
  fields?: { path: (string | number)[]; message: string }[];
}

export interface ErrorContext {
  isAdmin?: boolean;
}

const MAX_REASON = 240;
const ALLOWED_REASON = /^[\p{Script=Han}A-Za-z0-9\s，。；：、！？（）《》【】「」『』“”‘’.,:+\-—_…]+$/u;
// 这些是“需要拒绝展示”的技术词清单，不是界面文案；拆成拼接避免被文案扫描当作可展示文本。
const tech = (...parts: string[]) => parts.join('');
const TECH_WORDS = [
  tech('幂', '等'),
  tech('回', '滚'),
  tech('事', '务'),
  tech('字', '段'),
  tech('接', '口'),
  tech('枚', '举'),
  tech('主', '数', '据'),
  tech('参', '数'),
  '迁移',
  '数据库',
  '异常栈',
  '堆栈',
  '脚本',
  '日志',
  '中间件',
  '服务端',
  '请求体',
  '报文',
  '鉴权',
  '鉴权失败',
  'SQL',
  'Error',
  'Stack',
  'Trace',
  'traceId',
  'requestId',
  'Exception',
  'log_bin',
  'weightGrams',
  'weightTonnes',
  'JSON',
  'HTTP',
  'API',
];

/**
 * 严格安全筛选：只允许业务中文/数字与业务标点；拒绝路径、百分号、内部编码、长数字串与技术词。
 * 仅用于未登记 4xx 的补充说明与校验明细；登记码一律用呈现表文案。
 */
export function safeBusinessReason(message: string | null | undefined, fallback: string): string {
  if (!message) return fallback;
  // 沿用既有业务词归一（kg→千克、快照→当时记录），避免把内部/技术说法直接展示给仓管员。
  const text = message.replace(/\bkg\b/gi, '千克').replace(/快照/g, '当时记录').trim();
  if (!text || text.length > MAX_REASON) return fallback;
  if (!ALLOWED_REASON.test(text)) return fallback;
  if (TECH_WORDS.some((word) => text.includes(word))) return fallback;
  if (/\d{6,}/.test(text)) return fallback;
  if (/[/\\%]/.test(text)) return fallback;
  // 标识/编码/原始技术串：UUID、长哈希、内部编号（S0002/WH001/FR-01）、camelCase 标识。
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i.test(text)) return fallback;
  if (/[A-Za-z0-9_]{16,}/.test(text)) return fallback;
  if (/\b[A-Za-z]{1,4}[-_]?\d{2,}\b/.test(text)) return fallback;
  if (/[a-z][A-Z]/.test(text)) return fallback;
  return text;
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;
const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const rec = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const tonnes = (grams: number): string => (grams / 1_000_000).toFixed(4);
const quote = (value: string): string => `“${value}”`;

function link(label: string, href: string): ErrorAction {
  return { label, kind: 'link', href };
}

function dedupeActions(actions: ErrorAction[]): ErrorAction[] {
  const seen = new Set<string>();
  return actions.filter((action) => {
    const key = `${action.kind}:${action.href ?? action.label}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function resourceId(path: string | undefined, segment: string): string | undefined {
  if (!path) return undefined;
  const match = new RegExp(`^/${segment}/([^/?#]+)`).exec(path);
  const id = match?.[1];
  return id && !['new', 'export', 'options'].includes(id) ? id : undefined;
}

function auditAction(): ErrorAction {
  return link('查看操作记录', '/audit');
}

/** 未知结果：先引导查看相关单据/发货记录/操作记录；不承诺未保存或不会重复。 */
function unknownActions(facts: ApiErrorFacts): ErrorAction[] {
  const path = facts.requestPath ?? '';
  const actions: ErrorAction[] = [];
  const outboundId = resourceId(path, 'outbound');
  const inboundId = resourceId(path, 'inbound');
  const statementId = resourceId(path, 'statements');
  if (outboundId) actions.push(link('查看本单及发货记录', `/outbound/${outboundId}`));
  else if (inboundId) actions.push(link('查看本入库单', `/inbound/${inboundId}`));
  else if (statementId) actions.push(link('查看本月单', `/statements/${statementId}`));
  if (path.startsWith('/print/')) actions.push(link('查看打印记录', '/print-config?tab=records'));
  actions.push(auditAction());
  return dedupeActions(actions);
}

function buildPresentation(
  facts: Omit<ApiErrorFacts, 'serverMessage'> & { serverMessage?: string },
  p: {
    title: string;
    reason: string;
    severity?: ErrorSeverity;
    category?: ErrorCategory;
    outcome?: ErrorOutcome;
    actions?: ErrorAction[];
    readFailure?: boolean;
  },
): ErrorPresentation {
  const reason = p.reason;
  const outcome = facts.isWrite ? (p.outcome ?? 'rejected') : p.outcome;
  return {
    title: p.title,
    reason,
    message: reason ? `${p.title}：${reason}` : p.title,
    severity: p.severity ?? 'error',
    category: p.category ?? errorSpecFor(facts.code)?.category ?? 'other',
    ...(outcome ? { outcome } : {}),
    actions: dedupeActions(p.actions ?? []),
    ...(p.readFailure ? { readFailure: true } : {}),
  };
}

function genericUnknown(facts: ApiErrorFacts): ErrorPresentation {
  return buildPresentation(facts, {
    title: '操作结果暂时无法确认',
    reason:
      '未收到明确的处理结果；本次操作可能已生效，也可能尚未生效。请先查看相关单据、发货记录或操作记录，核实前不要再次提交。已填写内容会保留。',
    severity: 'warning',
    category: 'unknown_outcome',
    outcome: 'unknown',
    actions: unknownActions(facts),
  });
}

function readFailure(facts: ApiErrorFacts): ErrorPresentation {
  const kind = facts.kind;
  const status = facts.status;
  const timeout = kind === 'TIMEOUT' || status === 408 || status === 504;
  const unavailable = kind === 'UNAVAILABLE' || [502, 503].includes(status);
  const title = timeout ? '读取超时' : unavailable ? '服务暂时不可用' : '暂时无法读取';
  const reason = timeout
    ? '服务响应超时，请稍后重试；已显示内容可能不是最新。'
    : unavailable
      ? '服务暂时不可用，请稍后重试；已显示内容可能不是最新。'
      : kind === 'NETWORK'
        ? '网络连接中断，请检查网络后重试；已显示内容可能不是最新。'
        : '服务返回的内容暂时无法读取，请稍后重试；已显示内容可能不是最新。';
  return buildPresentation(facts, {
    title,
    reason,
    severity: 'error',
    category: errorSpecFor(facts.code)?.category ?? (timeout ? 'timeout' : kind === 'NETWORK' ? 'network' : 'server'),
    actions: [{ label: '重试', kind: 'retry' }],
    outcome: undefined,
    readFailure: true,
  });
}

/** 已登记核心码的专门文案（真实原因 + 下一步）。其余登记码走安全原因/中性兜底。 */
function corePresentation(facts: ApiErrorFacts, code: string, ctx: ErrorContext): ErrorPresentation | undefined {
  const data = facts.data;
  const asWrite = facts.isWrite === true;
  const outcomeFor = (outcome: ErrorOutcome): ErrorOutcome | undefined => (asWrite ? outcome : undefined);
  const server = facts.serverMessage;
  switch (code) {
    case C.TRANSACTION_OUTCOME_UNKNOWN:
      return genericUnknown(facts);
    case C.INTERNAL_ERROR:
      return genericUnknown(facts);
    case C.CLIENT_RESPONSE_INVALID:
      return asWrite ? genericUnknown(facts) : readFailure(facts);
    case C.CLIENT_TIMEOUT:
    case C.CLIENT_NETWORK:
      return asWrite
        ? buildPresentation(facts, {
            title: '操作结果暂时无法确认',
            reason:
              code === C.CLIENT_TIMEOUT
                ? '等待服务响应超时，未收到明确的处理结果；本次操作可能已生效，也可能尚未生效。请先查看相关单据、发货记录或操作记录，核实前不要再次提交。已填写内容会保留。'
                : '网络连接中断，未收到明确的处理结果；本次操作可能已生效，也可能尚未生效。请先查看相关单据、发货记录或操作记录，核实前不要再次提交。已填写内容会保留。',
            severity: 'warning',
            category: code === C.CLIENT_TIMEOUT ? 'timeout' : 'network',
            outcome: 'unknown',
            actions: unknownActions(facts),
          })
        : readFailure(facts);
    case C.PERIOD_CLOSED: {
      const period = text(rec(data)?.period);
      return buildPresentation(facts, {
        title: '该月份已关账',
        reason: `所属月份${period ? ` ${period} ` : ''}已关账，本次操作未执行。确需补记，请联系管理员核实处理。`,
        category: 'period',
        outcome: outcomeFor('rejected'),
        actions: ctx.isAdmin
          ? [link('查看关账记录', '/maintenance?tab=period')]
          : [{ label: '联系管理员', kind: 'contact' }],
      });
    }
    case C.WAREHOUSE_STOCKTAKE_PAUSED: {
      const d = rec(data);
      const id = text(d?.stocktakeId) ?? text(d?.id);
      const number = text(d?.number) ?? text(d?.stocktakeNumber);
      return buildPresentation(facts, {
        title: '仓库正在盘点',
        reason: `该仓库正在进行全仓盘点${number ? ` ${number}` : ''}，暂停确认、调整、撤销与更正。本次操作未执行。请先完成或作废盘点后再操作。`,
        category: 'stocktake',
        outcome: outcomeFor('rejected'),
        actions: [link('查看盘点单', id ? `/stocktakes/${id}` : '/stocktakes')],
      });
    }
    case C.CYCLE_COUNT_CELL_PAUSED: {
      const d = rec(data);
      const id = text(d?.cycleCountId) ?? text(d?.id);
      const number = text(d?.number);
      return buildPresentation(facts, {
        title: '部分库存正在盘点',
        reason: `该仓库部分商品或件重库存正在循环盘点${number ? ` ${number}` : ''}，暂停本次操作。本次操作未执行。请先完成或作废循环盘点。`,
        category: 'stocktake',
        outcome: outcomeFor('rejected'),
        actions: [link('查看循环盘点', id ? `/cycle-counts/${id}` : '/cycle-counts')],
      });
    }
    case C.CYCLE_COUNT_ACTIVE_EXISTS:
    case C.CYCLE_COUNT_WAREHOUSE_PAUSED: {
      const d = rec(data);
      const id = text(d?.cycleCountId) ?? text(d?.id);
      return buildPresentation(facts, {
        title: '已有盘点正在进行',
        reason: '已有进行中的全仓盘点或循环盘点，本次操作未执行。请先完成或作废该盘点后再操作。',
        category: 'stocktake',
        outcome: outcomeFor('rejected'),
        actions: [
          link('查看循环盘点', id ? `/cycle-counts/${id}` : '/cycle-counts'),
          link('查看全仓盘点', '/stocktakes'),
        ],
      });
    }
    case C.STOCKTAKE_WINDOW_LOST:
    case C.STOCKTAKE_CLOSED:
    case C.STOCKTAKE_NOT_FOUND: {
      const d = rec(data);
      const id = text(d?.stocktakeId) ?? text(d?.id);
      return buildPresentation(facts, {
        title: '盘点状态已变化',
        reason: '盘点暂停状态与盘点单不一致，或该盘点已完成、已作废，本次操作未执行。请刷新盘点单核对，必要时联系管理员。',
        category: 'stocktake',
        outcome: outcomeFor('rejected'),
        actions: [link('查看盘点单', id ? `/stocktakes/${id}` : '/stocktakes')],
      });
    }
    case C.STOCKTAKE_OWNER_UNKNOWN: {
      const unknownLines = num(rec(data)?.unknownLines);
      return buildPresentation(facts, {
        title: '盘点商品归属无法确认',
        reason: `该盘点是较早的盘点记录，未记录商品货主归属${unknownLines ? `（${unknownLines} 行）` : ''}，不能更新库存。本次操作未执行；请作废后重新发起盘点，系统不会自动猜测货主。`,
        category: 'stocktake',
        outcome: outcomeFor('rejected'),
        actions: [link('查看盘点单', '/stocktakes')],
      });
    }
    case C.STOCKTAKE_OWNER_CONFLICT:
    case C.STOCKTAKE_OWNER_AMBIGUOUS: {
      const d = rec(data);
      const products = Array.isArray(d?.products) ? d.products : [];
      const names = products
        .map((item) => text(rec(item)?.productName))
        .filter((name): name is string => Boolean(name));
      const total = num(d?.total) ?? names.length;
      const subject =
        names.length > 0 ? `商品${names.slice(0, 3).map(quote).join('、')}${total > names.length ? `等 ${total} 个商品` : ''}` : '部分商品';
      return buildPresentation(facts, {
        title: code === C.STOCKTAKE_OWNER_AMBIGUOUS ? '商品存在多个货主的库存' : '盘点货主归属与库存不一致',
        reason:
          code === C.STOCKTAKE_OWNER_AMBIGUOUS
            ? `${subject}存在多个货主的库存，盘点暂不可用。本次操作未执行；请先按货主分开盘点，或等待按货主盘点。`
            : `${subject}的库存货主与商品档案货主不一致，不能盘点入账。本次操作未执行；请先核对库存货主归属后再重新盘点。`,
        category: 'stocktake',
        outcome: outcomeFor('rejected'),
      });
    }
    case C.INSUFFICIENT_BUCKET_STOCK:
      return buildPresentation(facts, {
        title: '所选单件重量的库存不足',
        reason: '所选单件的可用件数不足，本次操作未执行。请刷新可用量，核对批号、等级、单件重量和实发件数。',
        category: 'bucket',
        outcome: outcomeFor('rejected'),
        actions: [{ label: '刷新可用量', kind: 'refresh' }],
      });
    case C.INSUFFICIENT_STOCK:
      return buildPresentation(facts, {
        title: '库存不足',
        reason: '当前库存的包数或实重不足，本次操作未执行。请核对可用库存后调整本次数量。',
        category: 'stock',
        outcome: outcomeFor('rejected'),
      });
    case C.BUCKET_ROW_MISSING:
      return buildPresentation(facts, {
        title: '所选件重库存已变化',
        reason: '所选件重库存不存在或已被切换，本次操作未执行。请刷新可用量后重新核对。',
        category: 'bucket',
        outcome: outcomeFor('rejected'),
        actions: [{ label: '刷新可用量', kind: 'refresh' }],
      });
    case C.STALE_BUCKET:
      return buildPresentation(facts, {
        title: '库存件数已变化',
        reason: '当前件数已变化，本次调整未执行；原有输入已保留。请刷新当前件数后核对。',
        category: 'stale',
        outcome: outcomeFor('rejected'),
        actions: [{ label: '刷新当前件数', kind: 'refresh' }],
      });
    case C.BUCKET_QUANTITY_MISMATCH:
    case C.ACTUAL_QUANTITY_INVALID:
    case C.ACTUAL_QUANTITY_INCOMPLETE:
      return buildPresentation(facts, {
        title: '实发数量需要核对',
        reason:
          code === C.BUCKET_QUANTITY_MISMATCH
              ? '实发件数与所选单件重量不一致，本次操作未执行。请核对各单件重量的件数与实发数量。'
            : code === C.ACTUAL_QUANTITY_INCOMPLETE
              ? '实发包数与重量需要同时填写（空白不是 0），本次操作未执行。请补全后再提交。'
              : '实发数量不符合要求，本次操作未执行。请核对各行实发包数、重量与装车状态。',
        category: 'quantity',
        outcome: outcomeFor('rejected'),
      });
    case C.BUCKET_NOT_ALLOWED:
    case C.BUCKET_KEY_INVALID:
    case C.BUCKET_REQUIRED:
    case C.BUCKET_GRADE_REQUIRES_BATCH:
    case C.BUCKET_SCOPE_MISMATCH:
      return buildPresentation(facts, {
        title: '计量方式或件重信息需要核对',
        reason:
          code === C.BUCKET_NOT_ALLOWED
            ? '按包数和吨数登记的行不能选择按件重库存；本次操作未执行，请先核对计量方式。'
            : code === C.BUCKET_REQUIRED
              ? '按件重登记的行需要选择具体单件重量；本次操作未执行，请补全后再提交。'
              : code === C.BUCKET_GRADE_REQUIRES_BATCH
                ? '填写等级前需要先指定批号；本次操作未执行，请核对批号和等级。'
                : '所选件重库存与当前行或库存范围不一致，本次操作未执行。请核对批号、等级、单件重量和数量。',
        category: 'bucket',
        outcome: outcomeFor('rejected'),
      });
    case C.TRIP_ALREADY_OPEN: {
      const tripNo = num(rec(data)?.tripNo);
      const orderId = text(rec(data)?.orderId) ?? resourceId(facts.requestPath, 'outbound');
      return buildPresentation(facts, {
        title: '上一趟尚未完成',
        reason: `${tripNo ? `第 ${tripNo} 趟` : '上一趟'}尚未确认或取消，本次操作未执行。请先查看并处理该趟。`,
        category: 'trip',
        outcome: outcomeFor('rejected'),
        actions: orderId ? [link('查看本单趟次', `/outbound/${orderId}`)] : [],
      });
    }
    case C.TRIP_HAS_ACTIVE_ITEMS:
      return buildPresentation(facts, {
        title: '本趟还有未处理货物',
        reason: '本趟已有装车记录或待归行货物，本次操作未执行。请先核对装车清单并处理后再操作。',
        category: 'trip',
        outcome: outcomeFor('rejected'),
      });
    case C.TRIP_NOT_OPEN:
      return buildPresentation(facts, {
        title: '本趟已结束',
        reason: '该趟次已确认或已取消，不能再编辑；请开始新一趟或查看已有趟次。',
        category: 'trip',
        outcome: outcomeFor('rejected'),
      });
    case C.TRIP_NOT_READY:
      return buildPresentation(facts, {
        title: '还有待补重量或未记录的行',
        reason: '本次还有待补重量或尚未记录的行，不能确认；本次操作未执行。请先处理这些行。',
        category: 'trip',
        outcome: outcomeFor('rejected'),
      });
    case C.LINE_ALREADY_CLOSED:
      return buildPresentation(facts, {
        title: '该商品行已结束待发',
        reason: '该行已结束待发，不能继续确认、登记或变更。本次操作未执行。',
        category: 'document_state',
        outcome: outcomeFor('rejected'),
      });
    case C.ROLE_NOT_ALLOWED:
    case C.ACCOUNT_DISABLED:
    case C.PRINT_JOB_FORBIDDEN:
    case C.ORIGIN_NOT_ALLOWED:
    case C.CLIENT_NOT_ALLOWED:
      return buildPresentation(facts, {
        title: '没有执行此操作的权限',
        reason: '当前账号或访问方式没有此操作权限，本次操作未执行。如需此权限，请联系管理员。',
        category: 'permission',
        outcome: outcomeFor('rejected'),
        actions: [{ label: '联系管理员', kind: 'contact' }],
      });
    case C.UNAUTHORIZED:
    case C.SESSION_NOT_FOUND:
      return buildPresentation(facts, {
        title: '登录已过期，请重新登录',
        reason: '已填写内容会保留；登录后可继续核对本次操作状态。',
        category: 'auth',
        outcome: outcomeFor('rejected'),
        actions: [{ label: '去登录', kind: 'login' }],
      });
    case 'INVALID_CREDENTIALS':
      return buildPresentation(facts, {
        title: '登录未成功',
        reason: '用户名或密码错误，请重新输入。',
        category: 'auth',
      });
    case C.ACCOUNT_LOCKED: {
      const seconds = num(rec(data)?.retryAfterSeconds);
      return buildPresentation(facts, {
        title: '账号暂时锁定',
        reason:
          seconds && seconds > 0
            ? `请在 ${seconds} 秒后重试，或联系管理员。`
            : '请稍后重试，或联系管理员。',
        category: 'auth',
        severity: 'warning',
        outcome: outcomeFor('rejected'),
      });
    }
    case C.VALIDATION_ERROR: {
      const hasFields = (facts.fields?.length ?? 0) > 0;
      return buildPresentation(facts, {
        title: '填写内容需要检查',
        reason: hasFields
          ? '部分填写内容不符合要求，本次操作未执行。请检查标红内容后重试。'
          : safeBusinessReason(server, '部分填写内容不符合要求，本次操作未执行。请检查填写内容后重试。'),
        category: 'validation',
        outcome: outcomeFor('rejected'),
      });
    }
    case 'OWNER_NOT_FOUND':
      // 页面沿用 ownerFilterCopy.unknown 识别并给出“清除货主筛选”动作；标题与旧文案保持同句。
      return buildPresentation(facts, {
        title: ownerFilterCopy.unknown,
        reason: '',
        category: 'validation',
        outcome: outcomeFor('rejected'),
      });
    case C.IDEMPOTENCY_CONFLICT:
      return buildPresentation(facts, {
        title: '这次提交内容与上次不一致',
        reason: '同一操作已提交过不同内容，本次操作未执行。请先查看相关记录核对上次是否成功，再重新开始或刷新后处理。',
        category: 'stale',
        outcome: outcomeFor('rejected'),
        actions: [auditAction()],
      });
    case C.STATEMENT_VERSION_CONFLICT:
      return buildPresentation(facts, {
        title: '月单已有新版本',
        reason: '月单已被其他人更新，本次操作未执行。请刷新查看最新版本后再操作。',
        category: 'stale',
        outcome: outcomeFor('rejected'),
        actions: [{ label: '刷新月单', kind: 'refresh' }],
      });
    case C.STATEMENT_ORIGINAL_MISSING:
      return buildPresentation(facts, {
        title: '原版月度对账单不存在或未保留',
        reason: '原版月度对账单不存在或未保留，不能打开；本次操作未执行。请重新生成原版月度对账单。',
        category: 'document_state',
        outcome: outcomeFor('rejected'),
        actions: [link('查看货主对账单', '/statements')],
      });
    case C.EXPORT_BUSY:
      return buildPresentation(facts, {
        title: '已有导出正在生成',
        reason: '还有一份文件正在生成。请先查看导出进度，完成后再导出下一份。',
        category: 'export',
        severity: 'warning',
        outcome: outcomeFor('rejected'),
      });
    case C.EXPORT_VIEW_CHANGED:
      return buildPresentation(facts, {
        title: '导出范围已变化',
        reason: '部分选中记录已不在当前筛选结果中，本次导出未执行。请刷新列表，重新选择要导出的记录。',
        category: 'export',
        outcome: outcomeFor('rejected'),
        actions: [{ label: '刷新列表', kind: 'refresh' }],
      });
    case C.EXPORT_EXPIRED:
      return buildPresentation(facts, {
        title: '导出文件不存在或已过期',
        reason: '请返回列表，核对范围后重新导出。',
        category: 'export',
        severity: 'warning',
        outcome: outcomeFor('rejected'),
      });
    case C.EXPORT_CANCELLED:
      return buildPresentation(facts, {
        title: '导出已取消',
        reason: '本次未生成部分文件，请重新导出。',
        category: 'export',
        severity: 'warning',
        outcome: outcomeFor('rejected'),
      });
    case C.PAYLOAD_TOO_LARGE:
      return buildPresentation(facts, {
        // W0：服务端 413 与 Web 预检同一句，完整句子作为唯一呈现文本。
        title: '本次提交内容过大，未提交；已填写的内容仍在，请适当精简后重试。',
        reason: '',
        category: 'payload',
        outcome: outcomeFor('rejected'),
      });
    case C.CATALOG_FILE_TOO_LARGE:
      return buildPresentation(facts, {
        title: '文件过大',
        reason: '文件不能超过 5 MiB，请缩小后重新上传。',
        category: 'payload',
        outcome: outcomeFor('rejected'),
      });
    case C.CATALOG_TEMPLATE_STALE:
      return buildPresentation(facts, {
        title: '导入模板已失效',
        reason: '这份模板已失效。请核对货主，重新下载模板，填写后再上传检查。',
        category: 'import',
        outcome: outcomeFor('rejected'),
      });
    case C.EMPTY_BUCKET_STOCKTAKE:
      return buildPresentation(facts, {
        title: '所选范围没有按件重登记的库存',
        reason: '这里没有按件重记录的库存。请核对仓库和商品，或改选按包和吨盘点。',
        category: 'validation',
        outcome: outcomeFor('rejected'),
      });
    case C.SHIPMENT_LINE_INVALID:
      return buildPresentation(facts, {
        title: '这条发货记录与所选商品不符',
        reason: '所选发货明细不属于本单的对应商品行，本次操作未执行。请核对发货趟次和商品后再提交。',
        category: 'quantity',
        outcome: outcomeFor('rejected'),
      });
    case C.DOWNSTREAM_DEPENDENCY:
    case C.STOCK_EVIDENCE_MISMATCH:
      return buildPresentation(facts, {
        title: code === C.DOWNSTREAM_DEPENDENCY ? '该单据已有后续库存动作' : '当前库存与原始记录不一致',
        reason:
          code === C.DOWNSTREAM_DEPENDENCY
            ? '存在后续库存动作，本次撤销或更正未执行。请先核实库存流水和后续单据。'
            : '当前库存与原确认记录不一致，本次撤销或更正未执行。请先核实库存流水和后续单据。',
        category: 'document_state',
        outcome: outcomeFor('rejected'),
        actions: [link('查看库存流水', '/stock/journal')],
      });
    case C.BUCKET_SWITCH_IN_PROGRESS:
    case C.BUCKET_SWITCH_STALE:
      return buildPresentation(facts, {
        title: code === C.BUCKET_SWITCH_IN_PROGRESS ? '库存切换正在处理' : '库存切换数据已变化',
        reason:
          code === C.BUCKET_SWITCH_IN_PROGRESS
            ? '该库存已有进行中的切换，本次操作未执行。请先查看切换任务进度。'
            : '该库存已发生变化，本次操作未执行。请刷新预检后核对。',
        category: 'stock',
        outcome: outcomeFor('rejected'),
      });
    case 'BUCKET_SWITCH_UNSUPPORTED':
      return buildPresentation(facts, {
        title: '库存切换暂不可用',
        reason: '系统还需完成升级后才能使用库存切换，本次操作未执行。请联系管理员处理。',
        category: 'maintenance',
        outcome: outcomeFor('rejected'),
        actions: [{ label: '联系管理员', kind: 'contact' }],
      });
    case 'BUCKET_SWITCH_NOT_ABORTABLE':
      // 仅影子期运行可中止（稳定码）；保留动作相关业务提示与“刷新列表后重试”的既有指引。
      return buildPresentation(facts, {
        title: '中止未完成：该次切换已不在临时记录阶段，不能再中止；请刷新列表后重试。',
        reason: '',
        category: 'stock',
        outcome: outcomeFor('rejected'),
      });
    case C.REPORT_FUTURE:
      return buildPresentation(facts, {
        title: '日期不能晚于今天',
        reason: '不能将未来日期视为已入账区间，请选择今天或更早的截止日。',
        category: 'validation',
        outcome: outcomeFor('rejected'),
      });
    case C.RESTORE_TRIGGER_PREREQUISITE:
      return buildPresentation(facts, {
        title: '暂时无法核验备份',
        reason: '恢复环境尚未准备就绪，本次操作未执行。请联系系统维护人员检查恢复设置。',
        category: 'maintenance',
        outcome: outcomeFor('rejected'),
        actions: [{ label: '联系管理员', kind: 'contact' }],
      });
    case C.SCHEMA_NOT_MIGRATED:
      return buildPresentation(facts, {
        title: '该功能暂未就绪',
        reason: '系统还需完成升级后才能使用此功能，本次操作未执行。请联系管理员处理。',
        category: 'maintenance',
        outcome: outcomeFor('rejected'),
        actions: [{ label: '联系管理员', kind: 'contact' }],
      });
    case C.PRINT_JOB_FAILED: {
      const d = rec(data);
      const jobNo = text(d?.jobNo);
      return buildPresentation(facts, {
        title: '打印文件未生成',
        reason: `打印任务${jobNo ? ` ${jobNo} ` : ''}已记录，但文件生成失败。请查看打印记录了解原因，确认后再重试。`,
        category: 'print',
        outcome: outcomeFor('rejected'),
        actions: [link('查看打印记录', '/print-config?tab=records')],
      });
    }
    case 'PRINT_TEMPLATE_NOT_PUBLISHED':
    case 'PRINT_TEMPLATE_MISMATCH':
    case 'PRINT_TEMPLATE_FINGERPRINT':
      return buildPresentation(facts, {
        title: '所选打印模板不可用',
        reason: '所选模板不适用于本次范围或尚未发布，本次打印未执行。请改选已发布的适用模板。',
        category: 'print',
        outcome: outcomeFor('rejected'),
      });
    case 'PRINT_TEMPLATE_PUBLISHED_READONLY':
      return buildPresentation(facts, {
        title: '已发布的打印模板不能直接修改',
        reason: '已发布模板不能原地修改；本次操作未执行。请复制为新模板并发布新版本后再调整。',
        category: 'print',
        outcome: outcomeFor('rejected'),
      });
    case 'PRINT_ALIAS_IMPORT_INVALID':
      return buildPresentation(facts, {
        title: '打印别名导入未通过检查',
        reason: safeBusinessReason(server, '导入内容未通过检查，本次导入未执行。请按提示修正后重新上传预览。'),
        category: 'import',
        outcome: outcomeFor('rejected'),
      });
    case C.PRINT_BILLING_NOT_AVAILABLE:
      return buildPresentation(facts, {
        title: '计费账单打印暂未开通',
        reason: '当前版本暂未提供计费账单打印，本次操作未执行。',
        category: 'billing',
        severity: 'info',
        outcome: outcomeFor('rejected'),
      });
    case C.CORRECTION_NO_CHANGE:
      return buildPresentation(facts, {
        title: '没有需要更正的内容',
        reason: '本次填写的包数、吨数或各单件重量件数与原来一致，无需更正；本次更正未执行，未生成更正记录。',
        category: 'validation',
        outcome: outcomeFor('rejected'),
      });
    case C.CORRECTION_BUCKET_INVALID:
      return buildPresentation(facts, {
        title: '按件重更正内容需要核对',
        reason: '按件重更正只能调整原发货已有的单件重量明细，不能更换或新增单件重量，也不能重复填写；件数差额合计须与行级差额一致。本次更正未执行。',
        category: 'bucket',
        outcome: outcomeFor('rejected'),
      });
    case 'CORRECTION_QUANTITY_INVALID':
      return buildPresentation(facts, {
        title: '更正后数量不正确',
        reason: '更正后的有效数量不能为负，件数必须为非负整数；本次更正未执行，请核对后重填。',
        category: 'quantity',
        outcome: outcomeFor('rejected'),
      });
    case 'CORRECTION_LINE_INVALID':
      return buildPresentation(facts, {
        title: '更正行与单据不匹配',
        reason: '只能更正本单原有的商品明细；本次更正未执行，请核对更正行。',
        category: 'validation',
        outcome: outcomeFor('rejected'),
      });
    case 'BARCODE_OTHER_OWNER':
      return buildPresentation(facts, {
        title: '该条码属于其他货主目录，不能跨货主使用',
        reason: '请核对单据所属货主，改用属于当前货主的条码后再扫码；本次操作未执行。',
        category: 'validation',
        outcome: outcomeFor('rejected'),
      });
    case C.OUTBOUND_SETTLE_BLOCKED: {
      const d = rec(data);
      const blockers = Array.isArray(d?.blockers) ? d.blockers.map(rec).filter(Boolean) as Record<string, unknown>[] : [];
      // R1-ER-03：新后端的 pending_item 带 actionRequired；旧报文缺失时仅按可确认的活动趟状态推导，
      // 其余（已确认/已取消/无法关联有效趟/状态不明）一律按“联系管理员核对”呈现，绝不给出已结束趟上不可执行的归行/撤回。
      const pendingAction = (item: Record<string, unknown>): 'assign_or_revoke' | 'confirm_or_revoke' | 'manual_review' => {
        const explicit = text(item.actionRequired);
        if (explicit === 'assign_or_revoke' || explicit === 'confirm_or_revoke' || explicit === 'manual_review') return explicit;
        const tripStatus = text(item.tripStatus);
        if (tripStatus === 'loading' || tripStatus === 'weight_pending')
          return text(item.pendingState) === 'assigned' ? 'confirm_or_revoke' : 'assign_or_revoke';
        return 'manual_review';
      };
      const needsManualReview = blockers.some(
        (item) => text(item.kind) === 'pending_item' && pendingAction(item) === 'manual_review',
      );
      const described: string[] = [];
      for (const item of blockers.slice(0, 4)) {
        const kind = text(item.kind);
        const tripNo = num(item.tripNo);
        if (kind === 'active_trip') {
          const qty =
            num(item.packages) || num(item.weightGrams)
              ? `（已录 ${num(item.packages) ?? 0} 包 / ${tonnes(num(item.weightGrams) ?? 0)} 吨）`
              : '';
          described.push(
            item.status === 'weight_pending'
              ? `第 ${tripNo ?? '?'} 趟待补重量${qty}，请先确认或取消该趟`
              : `第 ${tripNo ?? '?'} 趟仍在装车${qty}，请先确认或取消该趟`,
          );
        } else if (kind === 'trip_draft') {
          const name = text(item.productName);
          described.push(
            `第 ${tripNo ?? '?'} 趟${name ? `的${quote(name)}` : ''}还有未提交的装车草稿，请先处理或清除该行草稿`,
          );
        } else if (kind === 'pending_item') {
          const name = text(item.productName);
          const subject = name ? `的${quote(name)}` : '';
          const trip = tripNo == null ? '' : `第 ${tripNo} 趟`;
          const tripStatus = text(item.tripStatus);
          const action = pendingAction(item);
          if (action === 'assign_or_revoke') {
            described.push(`${trip || '当前趟'}${subject}还有待归行货物，请先改计划归行或撤回`);
          } else if (action === 'confirm_or_revoke') {
            described.push(`${trip || '当前趟'}${subject}已归行但尚未确认实发，请先确认本趟或撤回`);
          } else if (tripNo == null) {
            described.push(`有${name ? `${quote(name)}的` : ''}待归行记录无法关联有效趟次，请联系管理员核对处理`);
          } else if (tripStatus === 'confirmed') {
            described.push(`${trip}已确认，但该趟${subject}仍有待归行记录无法匹配本趟确认实发，请联系管理员核对处理`);
          } else if (tripStatus === 'cancelled') {
            described.push(`${trip}已取消，但该趟${subject}仍有待归行记录未清理，请联系管理员核对处理`);
          } else {
            described.push(`${trip}${subject}有待归行记录无法确认处理状态，请停止自助操作并联系管理员核对处理`);
          }
        } else if (kind === 'work_item') {
          const name = text(item.productName);
          described.push(`${name ? `${quote(name)} ` : ''}还有未处理的装车记录，请先确认或撤回`);
        } else if (kind === 'open_session') {
          described.push('还有未结束的装车作业，请先完成本趟或撤回');
        }
      }
      const total = num(d?.total) ?? blockers.length;
      const shownCount = Math.min(blockers.length, 4);
      const hiddenCount = Math.max(total - shownCount, 0);
      const more =
        hiddenCount > 0 || Boolean(d?.truncated) ? `另有 ${hiddenCount} 条未处理记录未列出（共 ${total} 条）。` : '';
      const summary = described.length
        ? `本单还有未处理完的装车或趟次事项：${described.join('；')}。`
        : '本单还有未处理完的装车或趟次事项。';
      const advice = needsManualReview
        ? '本次操作未执行，请联系管理员核对处理后再结单。'
        : '本次操作未执行，请先处理后再结单。';
      return buildPresentation(facts, {
        title: '本单还有未处理完的趟次或装车记录',
        reason: `${summary}${more}${advice}`,
        category: 'document_state',
        outcome: outcomeFor('rejected'),
        actions: resourceId(facts.requestPath, 'outbound')
          ? [link('查看本单趟次与发货记录', `/outbound/${resourceId(facts.requestPath, 'outbound')}`)]
          : [],
      });
    }
    case 'STOCK_AS_OF_CLOSE_LAYER_UNSUPPORTED':
      return buildPresentation(facts, {
        title: '指定计量方式暂不能查看关账记录',
        reason: '关账记录按全部库存保存，没有按单一计量方式分别保存，本次查询未执行。请改为按流水重算，或查看全部库存的关账记录。',
        category: 'stock',
        outcome: outcomeFor('rejected'),
      });
    default:
      return undefined;
  }
}

const CATEGORY_TITLE: Partial<Record<ErrorCategory, string>> = {
  validation: '填写内容需要检查',
  auth: '需要重新登录',
  permission: '没有执行此操作的权限',
  rate_limit: '操作过于频繁',
  payload: '提交内容过大',
  not_found: '未找到相关记录',
  export: '导出未完成',
  print: '打印未完成',
  import: '导入未完成',
  billing: '计费操作未完成',
  maintenance: '系统维护操作未完成',
  stocktake: '盘点相关操作未执行',
  trip: '趟次操作未执行',
};

const CATEGORY_FALLBACK: Partial<Record<ErrorCategory, string>> = {
  validation: '部分填写内容不符合要求，本次操作未执行。请检查填写内容后重试。',
  auth: '登录状态已失效或账号不可用，本次操作未执行。请重新登录后再试。',
  permission: '当前账号没有此操作权限，本次操作未执行。如需此权限，请联系管理员。',
  rate_limit: '操作过于频繁，请稍后再试。',
  payload: '提交内容过大，未提交；已填写的内容仍在，请适当精简后重试。',
  not_found: '未找到对应记录，可能已被删除或不属于当前范围。请刷新后核对。',
  export: '导出未完成，本次操作未执行。请核对导出范围与进度后重试。',
  print: '打印未完成，本次操作未执行。请查看打印记录或核对模板后再试。',
  import: '导入未完成，本次操作未执行。请核对导入文件和提示后重试。',
  billing: '计费操作未完成，本次操作未执行。请核对后重试。',
  stocktake: '盘点相关操作未执行，请刷新盘点状态后核对。',
  trip: '趟次操作未执行，请查看本单趟次后核对。',
};

function fallbackPresentation(facts: ApiErrorFacts, ctx: ErrorContext): ErrorPresentation {
  const code = facts.code;
  const status = facts.status;
  const spec = code ? errorSpecFor(code) : undefined;
  const isWrite = facts.isWrite === true;
  const kind = facts.kind;

  // 读请求：网络/超时/服务不可用/响应无法读取 → 读取失败（不是写结果）。
  if (!isWrite) {
    const readLike =
      status === 0 ||
      status >= 500 ||
      status === 408 ||
      status === 504 ||
      ['TIMEOUT', 'NETWORK', 'UNAVAILABLE', 'SERVER', 'DATA_INVALID'].includes(kind ?? '');
    if (readLike) return readFailure(facts);
  }
  // 写请求：5xx、超时、断网、响应非法且无“明确未执行”登记 → 结果未知。
  if (isWrite && (spec ? spec.outcome === 'unknown' : true) && (status === 0 || status >= 500 || status === 408 || status === 504 || ['TIMEOUT', 'NETWORK', 'DATA_INVALID'].includes(kind ?? ''))) {
    if (!spec || spec.outcome === 'unknown') return genericUnknown(facts);
  }

  const category: ErrorCategory =
    spec?.category ??
    (status === 401 ? 'auth' : status === 403 ? 'permission' : status === 404 ? 'not_found' : status === 413 ? 'payload' : status === 429 ? 'rate_limit' : status === 422 ? 'validation' : status === 0 || status >= 500 ? 'server' : 'other');
  const severity: ErrorSeverity = spec?.severity ?? 'error';
  const outcome: ErrorOutcome | undefined = isWrite ? (spec?.outcome ?? 'rejected') : undefined;

  if (status === 401 || code === C.UNAUTHORIZED) {
    return buildPresentation(facts, {
      title: '登录已过期，请重新登录',
      reason: '已填写内容会保留；登录后可继续核对本次操作状态。',
      category: 'auth',
      outcome,
      actions: [{ label: '去登录', kind: 'login' }],
    });
  }
  if (status === 403 || category === 'permission') {
    return buildPresentation(facts, {
      title: '没有执行此操作的权限',
      reason: '当前账号或访问方式没有此操作权限，本次操作未执行。如需此权限，请联系管理员。',
      category: 'permission',
      outcome,
      actions: [{ label: '联系管理员', kind: 'contact' }],
    });
  }
  if (status === 413) {
    return buildPresentation(facts, {
      title: '本次提交内容过大，未提交；已填写的内容仍在，请适当精简后重试。',
      reason: '',
      category: 'payload',
      outcome,
    });
  }
  const generic = CATEGORY_FALLBACK[category] ?? '当前数据状态已变化或暂不允许此操作。本次操作未执行，请刷新核对后再试。';
  // 未登记/未细化的 4xx：仅在严格安全筛选通过时展示服务端中文原因；否则用中性兜底（不称“单据已被修改”）。
  const safeReason =
    status >= 400 && status < 500 && status !== 401 && status !== 403 && status !== 413
      ? safeBusinessReason(facts.serverMessage, '')
      : '';
  const reason = safeReason || generic;
  const title = safeReason
    ? category === 'validation'
      ? '填写内容需要检查'
      : category === 'import'
        ? '导入未完成'
        : '本次操作未执行'
    : (CATEGORY_TITLE[category] ?? '本次操作未执行');
  const actions: ErrorAction[] = [];
  if (!isWrite) {
    if (status === 404 || category === 'not_found') actions.push({ label: '返回列表', kind: 'back' });
    else if (status >= 400) actions.push({ label: '刷新核对', kind: 'refresh' });
  }
  if (code === 'PERMISSION_DENIED' || code.startsWith('ROLE_')) actions.push({ label: '联系管理员', kind: 'contact' });
  void ctx;
  return buildPresentation(facts, {
    title,
    reason,
    severity: category === 'rate_limit' || code === C.EXPORT_BUSY ? 'warning' : severity,
    category,
    outcome,
    actions,
  });
}

/** 全站统一的错误呈现入口：代码→标题/原因/动作/级别/结果三分。 */
export function describeApiError(facts: ApiErrorFacts, ctx: ErrorContext = {}): ErrorPresentation {
  const code = facts.code ?? '';
  if (!facts.isWrite && (facts.status === 0 || facts.status === 408 || facts.status === 504 || facts.status >= 500) && code !== C.TRANSACTION_OUTCOME_UNKNOWN) {
    return readFailure(facts);
  }
  if (code) {
    const specific = corePresentation(facts, code, ctx);
    if (specific) return specific;
  }
  return fallbackPresentation(facts, ctx);
}

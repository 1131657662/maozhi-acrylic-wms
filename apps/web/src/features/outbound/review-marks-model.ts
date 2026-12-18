import type {
  ReviewMarkAction,
  ReviewMarkItem,
  ReviewMarkStatus,
  ReviewSubjectKind,
} from '@wms/contracts';
import type { StatusTagType } from '../../components/ui/StatusTag';

/** 待核对记录 subject 类型业务中文（不展示库值）。 */
export const reviewSubjectKindLabels: Record<ReviewSubjectKind, string> = {
  scan_fact: '扫码记录',
  job_item: '作业项',
  bucket_selection: '件重桶选择',
};

export const reviewMarkCopy = {
  entry: '待核对记录',
  entryAria: '打开待核对记录',
  entryWorkbench: '待核对记录',
  title: '待核对记录',
  filterLabel: '待核对状态筛选',
  filterAll: '全部',
  refresh: '刷新待核对记录',
  hint: '待核对记录保留原记录与原商品解释，不计入有效扫码、有效作业与装车统计；关闭后不会重新计入有效统计。请先在现有 Web 链路撤回/替换/归行，再对失效记录标记已处理或忽略。',
  columns: {
    kind: '记录类型',
    barcode: '条码',
    reason: '原因',
    note: '说明',
    status: '状态',
    time: '记录时间',
    actor: '处理人',
    action: '操作',
  },
  noBarcode: '无条码',
  reasonUnknown: '原因待核实',
  notProcessed: '—',
  resolve: '标记已处理',
  dismiss: '忽略',
  decisionTitle: (action: ReviewMarkAction) => (action === 'resolved' ? '标记已处理' : '忽略该待核对记录'),
  decisionHint: (action: ReviewMarkAction) =>
    action === 'resolved'
      ? '确认该待核对记录已核对处理？关闭后不会重新计入有效统计，操作留痕（处理说明必填）。'
      : '确认忽略该待核对记录（不恢复为有效）？关闭后不会重新计入有效统计，操作留痕（处理说明必填）。',
  confirm: (action: ReviewMarkAction) => (action === 'resolved' ? '确认已处理' : '确认忽略'),
  cancel: '返回核对',
  noteLabel: '处理说明',
  notePlaceholder: '请填写处理说明（必填，最多 500 字）',
  noteRequired: '请填写处理说明',
  closeHint: '请先在现有 Web 链路撤回/替换/归行后再关闭',
  closeHintFallback: '当前记录仍有效或暂不能关闭，请先核对原记录',
  activeLabel: '仍有效',
  cantClose: '暂不能关闭',
  empty: '当前筛选下没有待核对记录',
  loading: '正在读取待核对记录…',
  error: '读取待核对记录失败',
  retry: '重试待核对记录',
  forbidden: '仅网页端登录用户可处理待核对记录',
  resolvedDone: '已标记为已处理',
  dismissedDone: '已忽略该待核对记录',
  statusLabels: {
    pending: '待核对',
    resolved: '已处理',
    dismissed: '已忽略',
  } as Record<ReviewMarkStatus, string>,
};

export function reviewMarkKindLabel(kind: ReviewSubjectKind): string {
  return reviewSubjectKindLabels[kind];
}

export function reviewMarkStatusLabel(status: ReviewMarkStatus): string {
  return reviewMarkCopy.statusLabels[status];
}

export function reviewMarkStatusTone(status: ReviewMarkStatus): StatusTagType {
  if (status === 'resolved') return 'success';
  if (status === 'pending') return 'warning';
  return 'default';
}

export function reviewMarkActionLabel(action: ReviewMarkAction): string {
  return action === 'resolved' ? reviewMarkCopy.resolve : reviewMarkCopy.dismiss;
}

/** 仅 pending 且服务端允许关闭（canClose 且 actions 非空）时可操作；active subject 一律不可关闭。 */
export function reviewMarkCanAct(
  mark: Pick<ReviewMarkItem, 'status' | 'canClose' | 'actions' | 'subjectActive'>,
): boolean {
  return mark.status === 'pending' && mark.canClose && mark.actions.length > 0 && !mark.subjectActive;
}

/** 不可关闭时的中文提示；可关闭或已处理返回 null。 */
export function reviewMarkCloseHint(
  mark: Pick<ReviewMarkItem, 'status' | 'canClose' | 'actions' | 'subjectActive'>,
): string | null {
  if (mark.status !== 'pending') return null;
  if (reviewMarkCanAct(mark)) return null;
  return mark.subjectActive ? reviewMarkCopy.closeHint : reviewMarkCopy.closeHintFallback;
}

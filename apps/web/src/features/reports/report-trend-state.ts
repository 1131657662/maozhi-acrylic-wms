import { reportEmptyReasonText, type ReportTurnoverChart } from '@wms/contracts';

export type TurnoverTrendState = 'no-data' | 'insufficient-points' | 'unverifiable' | 'ready';

export interface TurnoverTrendSummary {
  state: TurnoverTrendState;
  /** 首行结论：区分无数据 / 完整月不足 / 可计算点数不足（数据不足）。 */
  text: string;
  /** 完整说明（含后端具体 reasons，去重）。 */
  detail: string;
  /** 去掉状态结论本身的补充具体原因（用于紧凑态按需展开）。 */
  specificReasons: string[];
  reasons: string[];
  drawable: boolean;
}

export const turnoverTrendUnverifiableText = '可计算周转天数的月份不足 2 个（数据不足），不绘制趋势';

/**
 * R07（P20）：周转趋势三类不可绘制原因分流。
 * - no-data：无行/无完整日；
 * - insufficient-points：完整月点不足 2 个；
 * - unverifiable：点 ≥2 但可计算 turnoverDays 的点 <2（含全部为空），展示具体原因。
 * 不再把所有情况固定显示为「期间不足 2 个完整月」。
 */
export function turnoverTrendSummary(
  chart: Pick<ReportTurnoverChart, 'empty' | 'emptyReason' | 'points' | 'reasons'> | undefined,
): TurnoverTrendSummary {
  if (!chart)
    return {
      state: 'no-data',
      text: reportEmptyReasonText['no-data'],
      detail: reportEmptyReasonText['no-data'],
      specificReasons: [],
      reasons: [],
      drawable: false,
    };
  const nonNullPoints = chart.points.filter((point) => point.turnoverDays !== null).length;
  let state: TurnoverTrendState;
  let text: string;
  if (chart.empty || chart.emptyReason === 'no-data') {
    state = 'no-data';
    text = reportEmptyReasonText['no-data'];
  } else if (chart.emptyReason === 'insufficient-points' || chart.points.length < 2) {
    state = 'insufficient-points';
    text = reportEmptyReasonText['insufficient-points'];
  } else if (chart.emptyReason === 'unverifiable' || nonNullPoints < 2) {
    state = 'unverifiable';
    text = turnoverTrendUnverifiableText;
  } else {
    state = 'ready';
    text = '';
  }
  const reasons = [...new Set(chart.reasons.filter(Boolean))];
  const extra = reasons.filter(
    (reason) =>
      reason !== text &&
      !(state === 'insufficient-points' && reason === '当前范围不足 2 个完整月，不绘制趋势') &&
      !(state === 'unverifiable' && reason === '可计算周转天数的月份不足 2 个（数据不足），不绘制趋势'),
  );
  const detail = state === 'ready' ? extra.join('；') : [text, ...extra].filter(Boolean).join('；');
  return { state, text, detail, specificReasons: extra, reasons, drawable: state === 'ready' && nonNullPoints >= 2 };
}

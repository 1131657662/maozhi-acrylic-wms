import type { StatementGenerateOutcome } from '@wms/contracts';

export interface StatementOutcomeSummary {
  total: number;
  created: number;
  unchanged: number;
  skipped: number;
  failed: number;
}

/** F21：批量/单货主生成结果始终按逐户结果计数；失败与跳过不是成功。 */
export function summarizeStatementOutcomes(outcomes: readonly StatementGenerateOutcome[]): StatementOutcomeSummary {
  const summary: StatementOutcomeSummary = { total: outcomes.length, created: 0, unchanged: 0, skipped: 0, failed: 0 };
  for (const outcome of outcomes) summary[outcome.result] += 1;
  return summary;
}

/** 只有真正形成原版月单的货主才可查看月单；失败/跳过即使误带标识也不提供入口。 */
export function canViewStatementOutcome(outcome: StatementGenerateOutcome): boolean {
  return (outcome.result === 'created' || outcome.result === 'unchanged') && Boolean(outcome.statementId);
}

/** 单条结果只有确实是已生成/无变化且带月单标识时才自动打开；其余保留在结果区说明。 */
export function shouldOpenSingleStatementOutcome(outcomes: readonly StatementGenerateOutcome[]): boolean {
  return outcomes.length === 1 && canViewStatementOutcome(outcomes[0]!);
}

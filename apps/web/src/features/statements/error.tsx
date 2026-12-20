import { RequestError } from '../../components/RequestError';

export { statementErrorMessage, statementVersionConflictHint } from './error-text';

/** 月单错误统一用全站页内错误组件（标题/原因/动作/级别同一来源）。 */
export function StatementError({
  error,
  title,
  description,
  testId,
}: {
  error: unknown;
  title?: string;
  description?: string;
  testId?: string;
}) {
  return <RequestError error={error} title={title} description={description} data-testid={testId} />;
}

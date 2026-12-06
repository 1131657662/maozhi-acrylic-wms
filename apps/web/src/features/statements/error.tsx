import { Alert } from 'antd';
import { friendlyError, safeBusinessMessage } from '../../api/errors';
import { statementCopy as t } from './copy';

/** 服务端中文原因优先（版本冲突、无差异、停用货主、旧库未迁移等），技术错误仍走统一文案。 */
export function statementErrorMessage(error: unknown): string {
  const info = friendlyError(error);
  const detail = info.serverMessage ? safeBusinessMessage(info.serverMessage, info.message) : info.message;
  return detail || info.message;
}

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
  return (
    <Alert
      data-testid={testId}
      type="error"
      showIcon
      title={title ?? statementErrorMessage(error)}
      description={description}
    />
  );
}

export function statementVersionConflictHint(error: unknown): string | undefined {
  return friendlyError(error).status === 409 ? t.errors.versionConflictHint : undefined;
}

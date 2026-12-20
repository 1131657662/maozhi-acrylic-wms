import { RequestError } from '../../components/RequestError';
import { schemaNotMigratedMessage } from './schema-migration';

export { schemaNotMigratedMessage } from './schema-migration';

/** 旧库未就绪的专用错误展示：与全站同一呈现（标题/原因/级别），不叠加通用冲突文案。 */
export function SchemaNotMigratedAlert({ error }: { error: unknown }) {
  if (!schemaNotMigratedMessage(error)) return null;
  return <RequestError error={error} data-testid="schema-not-migrated-error" />;
}

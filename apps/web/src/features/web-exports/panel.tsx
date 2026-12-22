import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { ExportScope } from './scope';
import { RequestError } from '../../components/RequestError';
import { friendlyError } from '../../api/errors';
import { useEffect, useState } from 'react';
import { Button, Checkbox, Drawer, Radio, Space, Typography } from 'antd';
import {
  matchedLineFields,
  WEB_EXPORT_SELECTED_MAX,
  type CustomFieldObjectType,
  type ExportRequest,
  type ExportKind,
} from '@wms/contracts';
import { customFieldCopy } from '../custom-fields/copy';
import { useCustomFieldDefinitions } from '../custom-fields/queries';
import { webExportCopy as copy } from '../../business-copy';
import { useExportSession } from './use-export-session';
import { ExportJobView } from './job-view';

export interface ExportContext {
  kind: ExportKind;
  query: Record<string, string>;
  columns: string[];
  viewToken: string;
  selected: { id: string; token: string }[];
  total: number;
  pageCount: number;
  matchedLineTotal?: number;
  matchedLinePageCount?: number;
}
export function ExportPanel({
  context,
  refreshing,
  onOpen,
}: {
  context: ExportContext;
  refreshing: boolean;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        aria-label={copy.open}
        disabled={refreshing || !context.viewToken}
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
      >
        {copy.open}
      </Button>
      <Drawer
        title={copy.drawerTitle}
        open={open}
        onClose={() => setOpen(false)}
        size={640}
        mask={false}
        focusable={{ trap: false }}
        styles={{ wrapper: { maxWidth: '100vw' } }}
      >
        <ExportControls context={context} refreshing={refreshing} />
      </Drawer>
    </>
  );
}
function ExportControls({ context, refreshing }: { context: ExportContext; refreshing: boolean }) {
  const [scopeChoice, setScopeChoice] = useState<ExportRequest['scope']>('all');
  // R2 R05：导出方式必须随时服从「当前有效筛选 + 当前有效选择」，不能沿用抽屉未销毁前的旧选择。
  const matchedLinesSupported =
    (context.kind === 'inbound' || context.kind === 'outbound') && Boolean(context.query.productCodes);
  const [schemaChoice, setSchemaChoice] = useState<NonNullable<ExportRequest['schema']>>('document_summary');
  // 商品反查条件消失的同一渲染立即回落到单据汇总，绝不把旧 matched_lines 提交给服务端（422）。
  const schema: NonNullable<ExportRequest['schema']> = matchedLinesSupported ? schemaChoice : 'document_summary';
  useEffect(() => {
    if (!matchedLinesSupported && schemaChoice !== 'document_summary') setSchemaChoice('document_summary');
  }, [matchedLinesSupported, schemaChoice]);
  const selectedUsable =
    context.selected.length > 0 && context.selected.length <= WEB_EXPORT_SELECTED_MAX;
  const scope: ExportRequest['scope'] = scopeChoice === 'selected' && !selectedUsable ? 'all' : scopeChoice;
  useEffect(() => {
    if (scopeChoice === 'selected' && !selectedUsable) setScopeChoice('all');
  }, [scopeChoice, selectedUsable]);
  const [format, setFormat] = useState<NonNullable<ExportRequest['format']>>('xlsx');
  const [selectedCustom, setSelectedCustom] = useState<string[]>([]);
  // P2-5：自定义字段列只用于入库/出库单据汇总导出；只列 active + exportable 的字段。
  const objectType: CustomFieldObjectType | null =
    context.kind === 'inbound' ? 'inbound_header' : context.kind === 'outbound' ? 'outbound_header' : null;
  const definitions = useCustomFieldDefinitions(objectType ?? 'inbound_header', true, Boolean(objectType));
  const exportableFields = (definitions.data?.items ?? []).filter((field) => field.exportable);
  const chosenFields = exportableFields.filter((field) => selectedCustom.includes(field.fieldKey));
  const extraFields =
    schema === 'matched_lines'
      ? []
      : chosenFields.map((field) => ({ key: `custom:${field.fieldKey}`, label: field.label }));
  const session = useExportSession();
  const lock = useSubmitLock();
  const { data: job } = session;
  const generate = () => {
    if (refreshing) return;
    return session.generate({
      kind: context.kind,
      query: context.query,
      columns:
        schema === 'matched_lines'
          ? matchedLineFields(context.kind as 'inbound' | 'outbound').map((field) => field.key)
          : [...context.columns, ...extraFields.map((field) => field.key)],
      viewToken: context.viewToken,
      selected: scope === 'selected' ? context.selected : [],
      scope,
      schema,
      format,
    });
  };
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <p>{copy.intro}</p>
      {context.kind.startsWith('report-') && (
        <p>{copy.reportNote}</p>
      )}
      <ExportScope context={context} scope={scope} setScope={setScopeChoice} schema={schema} extraFields={extraFields} />
      {objectType && schema === 'document_summary' && (
        <div data-testid="custom-export-fields">
          <Space orientation="vertical" size={4}>
            <Typography.Text strong>{customFieldCopy.exportGroup}</Typography.Text>
            {exportableFields.length ? (
              <>
                <Typography.Text type="secondary">{customFieldCopy.exportHint}</Typography.Text>
                <Checkbox.Group
                  aria-label={customFieldCopy.exportGroup}
                  value={selectedCustom}
                  onChange={(values) => setSelectedCustom(values.map(String))}
                  options={exportableFields.map((field) => ({ value: field.fieldKey, label: field.label }))}
                />
              </>
            ) : (
              <Typography.Text type="secondary">{customFieldCopy.exportNone}</Typography.Text>
            )}
          </Space>
        </div>
      )}
      {matchedLinesSupported && (
        <Radio.Group
          aria-label={copy.schemaGroup}
          value={schema}
          onChange={(event) => setSchemaChoice(event.target.value)}
          options={[
            { value: 'document_summary', label: copy.schemaSummary },
            { value: 'matched_lines', label: copy.schemaMatched(context.matchedLineTotal ?? 0) },
          ]}
        />
      )}
      <Radio.Group
        aria-label={copy.formatGroup}
        value={format}
        onChange={(event) => setFormat(event.target.value)}
        options={[
          { value: 'xlsx', label: copy.formatXlsx },
          ...(!context.kind.startsWith('report-') ? [{ value: 'csv', label: copy.formatCsv }] : []),
        ]}
      />
      <Button
        type={job?.state === 'ready' ? 'default' : 'primary'}
        loading={session.starting || lock.busy}
        disabled={
          lock.busy ||
          refreshing ||
          !context.total ||
          (scope === 'selected' && !selectedUsable)
        }
        onClick={() => void lock.run(async () => generate())}
      >
        {lock.text(copy.generate(format.toUpperCase()))}
      </Button>
      <ExportErrors session={session} />
      {job && <ExportJobView job={job} />}
      <p>{copy.runningHint}</p>
    </Space>
  );
}
function ExportErrors({ session }: { session: ReturnType<typeof useExportSession> }) {
  const startError = session.startError ? friendlyError(session.startError) : null;
  return (
    <>
      {session.startError && (
        <RequestError
          error={session.startError}
          retry={() => void session.refetch()}
          description={
            startError?.outcome === 'unknown'
              ? '导出设置已保留；请先查看本页下方的导出进度或操作记录，核实前不要重复发起导出。'
              : copy.preservedHint
          }
        />
      )}
      {session.error && (
        <RequestError
          type="error"
          error={session.error}
          action={<Button onClick={() => void session.refetch()}>{copy.retryProgress}</Button>}
        />
      )}
    </>
  );
}

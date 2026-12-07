import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, App, Button, Collapse, Drawer, Input, Pagination, Skeleton, Space, Tag, Typography } from 'antd';
import { SettingOutlined } from '@ant-design/icons';
import { ProDescriptions } from '@ant-design/pro-components';
import { z } from 'zod';
import { listTime, type OwnerCapabilityVersion } from '@wms/contracts';
import { RequestError } from '../../../components/RequestError';
import { useLockedConfirm } from '../../../components/form-protection/use-locked-confirm';
import { useCustomFieldDefinitions } from '../../custom-fields/queries';
import { useIsAdmin } from '../../auth/role-gate';
import { spacing } from '../../../theme/design-tokens';
import { ownerCapabilityCopy as copy } from './copy';
import {
  buildConfig,
  buildDraft,
  changedSections,
  draftFromConfig,
  draftIssues,
  type CapabilityDraft,
} from './model';
import {
  useOwnerCapabilityEffective,
  useOwnerCapabilityOverview,
  useOwnerCapabilityVersions,
  useSaveOwnerCapability,
} from './use-owner-capability';
import { FieldSection, SearchSection, MeasureSection, SiteSection, CatalogSection } from './sections';

const issueListSchema = z.object({ issues: z.array(z.object({ path: z.string(), reason: z.string() })) });

/** 货主页签「作业设置」抽屉：版本化编辑、预览差异、保存并生效、历史只读。 */
export function OwnerCapabilityDrawer({
  owner,
  onClose,
}: {
  owner: { code: string; name: string };
  onClose: () => void;
}) {
  const admin = useIsAdmin();
  const overview = useOwnerCapabilityOverview(owner.code);
  const effective = useOwnerCapabilityEffective(owner.code);
  const definitions = useCustomFieldDefinitions('product', false);
  const save = useSaveOwnerCapability(owner.code);
  const [draft, setDraft] = useState<CapabilityDraft | null>(null);
  const [note, setNote] = useState('');
  const [editorKey, setEditorKey] = useState(0);
  const loaded = useRef<string | null>(null);
  const signature = effective.data ? `${effective.data.versionId ?? 'none'}:${editorKey}` : null;
  useEffect(() => {
    if (!effective.data || !signature || loaded.current === signature) return;
    loaded.current = signature;
    setDraft(buildDraft(effective.data));
    setNote('');
  }, [effective.data, signature]);
  const issues = draft && definitions.data ? draftIssues(draft, definitions.data.items) : [];
  // 差异基准用「当前有效配置」而不是存储原文：未配置的字段按全局默认参与比较，
  // 避免一打开就显示全量变更、或把默认项重复写入新版本。
  const baseline = effective.data?.configured ? buildConfig(buildDraft(effective.data)) : null;
  const changes = draft ? changedSections(baseline, draft) : [];
  const canSave = admin && Boolean(draft) && !save.isPending && !issues.length && changes.length > 0 && Boolean(overview.data);
  const serverIssues = issueListSchema.safeParse(save.error && (save.error as { data?: unknown }).data);
  const patch = (change: (current: CapabilityDraft) => CapabilityDraft) =>
    setDraft((current) => (current ? change(current) : current));
  const confirm = useLockedConfirm();
  const { message } = App.useApp();
  async function submit() {
    if (!draft || !overview.data) return;
    const result = await save.mutateAsync({
      config: buildConfig(draft),
      note: note.trim() || null,
      baseRevision: overview.data.revision,
    });
    message.success(copy.saved(result.version.versionNo));
    setEditorKey((key) => key + 1);
    setDraft(null);
    onClose();
  }
  return (
    <Drawer
      title={
        <Space size={8}>
          <SettingOutlined />
          {copy.title(owner.name)}
        </Space>
      }
      open
      onClose={onClose}
      size={copy.drawerSize}
      destroyOnHidden
      extra={
        <Button onClick={onClose} aria-label={copy.close}>
          {copy.close}
        </Button>
      }
    >
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }} data-testid="owner-capability-drawer">
        {!admin && <Alert type="info" showIcon title={copy.readOnly} />}
        {overview.isLoading && <Skeleton active />}
        {overview.error && (
          <RequestError
            error={overview.error}
            title={copy.loadFailed}
            action={<Button onClick={() => void overview.refetch()}>{copy.retry}</Button>}
          />
        )}
        {overview.data && (
          <section data-testid="owner-capability-current">
            <Typography.Title level={5}>{copy.current}</Typography.Title>
            {overview.data.configured && overview.data.current ? (
              <ProDescriptions
                column={3}
                dataSource={overview.data.current}
                columns={[
                  {
                    title: '当前版本',
                    render: () => (
                      <Tag color="processing">{copy.configured(overview.data!.current!.versionNo)}</Tag>
                    ),
                  },
                  { title: copy.savedBy, dataIndex: 'createdBy' },
                  { title: copy.savedAt, render: () => listTime(overview.data!.current!.createdAt) },
                  { title: copy.note, render: () => overview.data!.current!.note || '—' },
                  { title: '历史版本', render: () => copy.historyCount(overview.data!.historyCount) },
                ]}
              />
            ) : (
              <Alert type="warning" showIcon title={copy.unconfigured} description={copy.unconfiguredHint} />
            )}
            <Typography.Paragraph type="secondary" style={{ marginTop: spacing[8], marginBottom: 0 }}>
              {copy.currentHint}
            </Typography.Paragraph>
          </section>
        )}
        {!draft && effective.isLoading && <Skeleton active />}
        {effective.error && <RequestError error={effective.error} title={copy.loadFailed} />}
        {draft && (
          <>
            <EditorSection title={copy.productSection} hint={copy.productHint} testId="owner-capability-fields">
              <FieldSection draft={draft} definitions={definitions.data?.items ?? []} editable={admin} patch={patch} />
            </EditorSection>
            <EditorSection title={copy.searchSection} testId="owner-capability-search">
              <SearchSection draft={draft} editable={admin} patch={patch} />
            </EditorSection>
            <EditorSection title={copy.measureSection} testId="owner-capability-measure">
              <MeasureSection draft={draft} ownerCode={owner.code} editable={admin} patch={patch} />
            </EditorSection>
            <EditorSection title={copy.siteSection} testId="owner-capability-site">
              <SiteSection draft={draft} editable={admin} patch={patch} />
            </EditorSection>
            <EditorSection title={copy.catalogSection} testId="owner-capability-catalog">
              <CatalogSection draft={draft} editable={admin} patch={patch} />
            </EditorSection>
            <section data-testid="owner-capability-preview">
              <Typography.Title level={5}>{copy.previewSection}</Typography.Title>
              {issues.length ? (
                <Alert
                  type="error"
                  showIcon
                  title={copy.previewIssues}
                  description={
                    <ul style={{ margin: 0, paddingLeft: spacing[16] }}>
                      {issues.map((issue, index) => (
                        <li key={`${issue.path}-${index}`}>{issue.reason}</li>
                      ))}
                    </ul>
                  }
                />
              ) : (
                <Alert
                  type="info"
                  showIcon
                  title={
                    changes.length
                      ? copy.previewChanges(changes.map((key) => copy.sectionLabels[key]))
                      : copy.previewNoChange
                  }
                  description={copy.previewSaveHint}
                />
              )}
              {save.error && <RequestError error={save.error} title={copy.previewIssues} />}
              {serverIssues.success && (
                <ul>
                  {serverIssues.data.issues.map((issue, index) => (
                    <li key={`${issue.path}-${index}`}>{issue.reason}</li>
                  ))}
                </ul>
              )}
              {admin && (
                <Space orientation="vertical" size={spacing[8]} style={{ width: '100%', marginTop: spacing[8] }}>
                  <label>
                    <div>{copy.note}</div>
                    <Input
                      aria-label={copy.note}
                      value={note}
                      maxLength={500}
                      placeholder={copy.notePlaceholder}
                      onChange={(event) => setNote(event.target.value)}
                      style={{ maxWidth: 520 }}
                    />
                  </label>
                  <Button
                    type="primary"
                    disabled={!canSave}
                    loading={save.isPending}
                    onClick={() =>
                      confirm.confirm({
                        title: copy.confirmTitle,
                        content: copy.confirmContent(
                          overview.data?.current ? `v${overview.data.current.versionNo + 1}` : 'v1',
                          changes.map((key) => copy.sectionLabels[key]),
                        ),
                        okText: copy.confirm,
                        cancelText: copy.cancel,
                        onOk: submit,
                      })
                    }
                  >
                    {save.isPending ? copy.saving : copy.save}
                  </Button>
                </Space>
              )}
            </section>
            <HistorySection
              ownerCode={owner.code}
              currentVersionId={overview.data?.current?.id}
              editable={admin}
              onLoad={(version) => {
                setDraft(draftFromConfig(version.config, definitions.data?.items ?? []));
                setNote(version.note ?? '');
              }}
            />
          </>
        )}
      </Space>
    </Drawer>
  );
}

function EditorSection({
  title,
  hint,
  testId,
  children,
}: {
  title: string;
  hint?: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <section data-testid={testId}>
      <Typography.Title level={5} style={{ marginBottom: spacing[4] }}>
        {title}
      </Typography.Title>
      {hint && (
        <Typography.Paragraph type="secondary" style={{ marginBottom: spacing[8] }}>
          {hint}
        </Typography.Paragraph>
      )}
      {children}
    </section>
  );
}

function HistorySection({
  ownerCode,
  currentVersionId,
  editable,
  onLoad,
}: {
  ownerCode: string;
  currentVersionId?: string;
  editable: boolean;
  onLoad: (version: OwnerCapabilityVersion) => void;
}) {
  const [page, setPage] = useState(1);
  const query = useOwnerCapabilityVersions(ownerCode, page);
  return (
    <section data-testid="owner-capability-history">
      <Typography.Title level={5}>{copy.history}</Typography.Title>
      <Typography.Paragraph type="secondary">{copy.historyHint}</Typography.Paragraph>
      {query.error && (
        <RequestError
          error={query.error}
          action={<Button onClick={() => void query.refetch()}>{copy.historyRetry}</Button>}
        />
      )}
      {query.isLoading && <Skeleton active />}
      <Collapse
        items={(query.data?.items ?? []).map((version) => ({
          key: version.id,
          label: (
            <Space wrap>
              <strong>{copy.configured(version.versionNo)}</strong>
              <span>{listTime(version.createdAt)}</span>
              <span>{version.createdBy}</span>
              {version.note && <span>{version.note}</span>}
              {version.id === currentVersionId ? (
                <Tag color="processing">{copy.historyActive}</Tag>
              ) : (
                <Tag>{copy.historySuperseded(null)}</Tag>
              )}
            </Space>
          ),
          children: (
            <Space orientation="vertical" size={spacing[8]}>
              {editable && (
                <Button aria-label={`${copy.historyLoad} v${version.versionNo}`} onClick={() => onLoad(version)}>
                  {copy.historyLoad}
                </Button>
              )}
            </Space>
          ),
        }))}
      />
      {query.data && query.data.items.length === 0 && (
        <Typography.Text type="secondary">{copy.historyNoVersions}</Typography.Text>
      )}
      {query.data && query.data.total > query.data.pageSize && (
        <Pagination current={page} pageSize={query.data.pageSize} total={query.data.total} onChange={setPage} />
      )}
    </section>
  );
}

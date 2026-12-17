import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, App, Button, Collapse, Drawer, Input, Pagination, Skeleton, Space, Tag, Typography, theme } from 'antd';
import { SettingOutlined } from '@ant-design/icons';
import { ProDescriptions } from '@ant-design/pro-components';
import { z } from 'zod';
import {
  listTime,
  ownerCapabilityCopy as contractCopy,
  type OwnerCapabilityConfig,
  type OwnerCapabilityVersion,
} from '@wms/contracts';
import { ApiError } from '../../../api/errors';
import { RequestError } from '../../../components/RequestError';
import { useLockedConfirm } from '../../../components/form-protection/use-locked-confirm';
import { useCustomFieldDefinitions } from '../../custom-fields/queries';
import { useIsAdmin } from '../../auth/role-gate';
import { spacing } from '../../../theme/design-tokens';
import { ownerCapabilityCopy as copy } from './copy';
import { useRestoreFocus } from '../use-restore-focus';
import {
  buildConfig,
  buildDraft,
  changedSections,
  draftFromConfig,
  draftIssues,
  isDraftDirty,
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

/**
 * 货主页签「作业设置」抽屉（P23-12）：版本化编辑、预览差异、保存并生效、历史只读。
 * 草稿保护：关闭/Esc/遮罩/X/载入历史统一 dirty 检测；标题带货主与当前生效版本；
 * 吸底显示差异摘要与唯一主操作「保存并生效」；409 冲突保留输入并可刷新最新后重新核对。
 */
export function OwnerCapabilityDrawer({
  owner,
  onClose,
}: {
  owner: { code: string; name: string };
  onClose: () => void;
}) {
  const admin = useIsAdmin();
  const { token } = theme.useToken();
  useRestoreFocus();
  const { message, modal } = App.useApp();
  const overview = useOwnerCapabilityOverview(owner.code);
  const effective = useOwnerCapabilityEffective(owner.code);
  const definitions = useCustomFieldDefinitions('product', false);
  const save = useSaveOwnerCapability(owner.code);
  const [draft, setDraft] = useState<CapabilityDraft | null>(null);
  const [baselineConfig, setBaselineConfig] = useState<OwnerCapabilityConfig | null>(null);
  // P23 repair F-06：baseline 与 revision/版本号必须成对快照；提交只用基线对应的 revision，
  // 其它窗口/焦点后台刷新导致 overview.revision 前进时，旧草稿不能用新 revision 覆盖。
  const [baselineRevision, setBaselineRevision] = useState<number | null>(null);
  const [baselineVersionNo, setBaselineVersionNo] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const initialized = useRef(false);
  const alignRequested = useRef(false);
  const closing = useRef(false);
  // 首次取得「overview 与 effective 版本一致」时建立草稿与基线快照；之后后台刷新不覆盖用户草稿。
  // 若缓存中的 effective 落后于 overview 当前版本，先补取一次再建基线。
  useEffect(() => {
    if (!overview.data || !effective.data || initialized.current) return;
    const currentId = overview.data.current?.id ?? null;
    if ((effective.data.versionId ?? null) !== currentId) {
      if (!alignRequested.current) {
        alignRequested.current = true;
        void effective.refetch();
      }
      return;
    }
    initialized.current = true;
    const initial = buildDraft(effective.data);
    setDraft(initial);
    setBaselineConfig(buildConfig(initial));
    setBaselineRevision(overview.data.revision);
    setBaselineVersionNo(
      overview.data.configured && overview.data.current ? overview.data.current.versionNo : null,
    );
    setNote('');
  }, [overview.data, effective.data]);
  const issues = draft && definitions.data ? draftIssues(draft, definitions.data.items) : [];
  const changes = draft && baselineConfig ? changedSections(baselineConfig, draft) : [];
  // F-12：版本说明是可编辑输入，计入离开确认；但仅改备注仍不允许保存（保存必须包含配置变更）。
  const noteDirty = note.trim() !== '';
  const dirty = isDraftDirty(baselineConfig, draft) || noteDirty;
  const revisionStale =
    overview.data !== undefined && baselineRevision !== null && overview.data.revision !== baselineRevision;
  const canSave =
    admin &&
    Boolean(draft) &&
    !save.isPending &&
    !issues.length &&
    changes.length > 0 &&
    baselineRevision !== null &&
    !revisionStale;
  const conflict =
    save.error instanceof ApiError &&
    save.error.status === 409 &&
    save.error.serverMessage === contractCopy.baseChanged;
  const serverIssues = issueListSchema.safeParse(save.error && (save.error as { data?: unknown }).data);
  const patch = (change: (current: CapabilityDraft) => CapabilityDraft) =>
    setDraft((current) => (current ? change(current) : current));
  const confirm = useLockedConfirm();
  const currentVersionNo = baselineVersionNo;

  async function requestClose() {
    if (closing.current) return;
    if (!dirty) {
      onClose();
      return;
    }
    closing.current = true;
    try {
      const discard = await modal.confirm({
        title: copy.unsavedTitle,
        content: copy.unsavedHint,
        okText: copy.abandon,
        cancelText: copy.keepEditing,
        autoFocusButton: 'cancel',
      });
      if (discard) onClose();
    } finally {
      closing.current = false;
    }
  }

  async function loadHistory(version: OwnerCapabilityVersion) {
    if (dirty) {
      const discard = await modal.confirm({
        title: copy.loadConfirmTitle,
        content: copy.loadConfirmContent,
        okText: copy.loadConfirm,
        cancelText: copy.cancel,
        autoFocusButton: 'cancel',
      });
      if (!discard) return;
    }
    setDraft(draftFromConfig(version.config, definitions.data?.items ?? []));
    setNote(version.note ?? '');
  }

  async function refreshLatest() {
    setRefreshing(true);
    try {
      const [overviewResult, effectiveResult] = await Promise.all([overview.refetch(), effective.refetch()]);
      let latestEffective = effectiveResult.data;
      const latestOverview = overviewResult.data;
      if (latestEffective && latestOverview) {
        const currentId = latestOverview.current?.id ?? null;
        if ((latestEffective.versionId ?? null) !== currentId) {
          const again = await effective.refetch();
          latestEffective = again.data ?? latestEffective;
        }
        setBaselineConfig(buildConfig(buildDraft(latestEffective)));
        setBaselineRevision(latestOverview.revision);
        setBaselineVersionNo(
          latestOverview.configured && latestOverview.current ? latestOverview.current.versionNo : null,
        );
      }
      save.reset();
    } finally {
      setRefreshing(false);
    }
  }

  async function submit() {
    if (!draft || baselineRevision === null) return;
    try {
      const result = await save.mutateAsync({
        config: buildConfig(draft),
        note: note.trim() || null,
        baseRevision: baselineRevision,
      });
      message.success(copy.saved(result.version.versionNo));
      setDraft(null);
      onClose();
    } catch {
      /* 422/409 等失败在抽屉内展示并保留输入；确认弹窗关闭回到编辑区。 */
    }
  }

  const footer =
    admin && draft ? (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing[16],
          flexWrap: 'wrap',
          width: '100%',
        }}
      >
        <Typography.Text type="secondary" data-testid="owner-capability-footer-diff">
          {issues.length
            ? copy.footerIssues
            : changes.length
              ? copy.footerChanges(changes.length)
              : noteDirty
                ? copy.footerNoteOnly
                : copy.footerNoChange}
        </Typography.Text>
        <Button
          type="primary"
          aria-label={save.isPending ? copy.saving : copy.save}
          disabled={!canSave}
          loading={save.isPending}
          onClick={() =>
            confirm.confirm({
              title: copy.confirmTitle,
              content: copy.confirmContent(
                baselineVersionNo !== null ? `v${baselineVersionNo + 1}` : 'v1',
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
      </div>
    ) : undefined;

  return (
    <Drawer
      title={
        <Space size={8}>
          <SettingOutlined />
          {copy.title(owner.name, currentVersionNo)}
        </Space>
      }
      open
      onClose={() => void requestClose()}
      size={copy.drawerSize}
      destroyOnHidden
      styles={{ body: { display: 'flex', flexDirection: 'column' } }}
      extra={
        <Button onClick={() => void requestClose()} aria-label={copy.close}>
          {copy.close}
        </Button>
      }
    >
      <div
        data-testid="owner-capability-drawer"
        style={{ display: 'flex', flexDirection: 'column', gap: spacing[16], width: '100%', flex: 1 }}
      >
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
              {save.error && (
                <RequestError
                  error={save.error}
                  title={conflict ? copy.conflictTitle : copy.previewIssues}
                  description={conflict ? copy.conflictHint : undefined}
                  action={
                    conflict ? (
                      <Button
                        aria-label={refreshing ? copy.refreshing : copy.refreshLatest}
                        loading={refreshing}
                        onClick={() => void refreshLatest()}
                      >
                        {refreshing ? copy.refreshing : copy.refreshLatest}
                      </Button>
                    ) : undefined
                  }
                />
              )}
              {revisionStale && !save.error && (
                <Alert
                  type="warning"
                  showIcon
                  title={copy.conflictTitle}
                  description={copy.conflictHint}
                  action={
                    <Button
                      aria-label={refreshing ? copy.refreshing : copy.refreshLatest}
                      loading={refreshing}
                      onClick={() => void refreshLatest()}
                    >
                      {refreshing ? copy.refreshing : copy.refreshLatest}
                    </Button>
                  }
                />
              )}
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
                </Space>
              )}
            </section>
            <HistorySection
              ownerCode={owner.code}
              currentVersionId={overview.data?.current?.id}
              editable={admin}
              onLoad={(version) => void loadHistory(version)}
            />
          </>
        )}
        {footer && (
          <div
            style={{
              position: 'sticky',
              bottom: 0,
              marginTop: 'auto',
              zIndex: 2,
              background: token.colorBgElevated,
              borderTop: `1px solid ${token.colorBorderSecondary}`,
              paddingTop: spacing[8],
              paddingBottom: spacing[4],
            }}
          >
            {footer}
          </div>
        )}
      </div>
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
  onLoad: (version: OwnerCapabilityVersion) => void | Promise<void>;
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
                <Button aria-label={`${copy.historyLoad} v${version.versionNo}`} onClick={() => void onLoad(version)}>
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

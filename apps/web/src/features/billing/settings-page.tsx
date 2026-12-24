import { useCallback, useRef, useState } from 'react';
import { Button, Menu, Skeleton, Tag } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import { SettingOutlined } from '@ant-design/icons';
import { useSearchParams } from '@umijs/max';
import { PageShell } from '../../components/ui/PageShell';
import { EmptyState } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { useIsAdmin } from '../auth/role-gate';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { useBillingSettings } from './keys';
import { billingCopy as t } from './copy';
import { OwnerPicker, SectionCard, billingErrorText, useWarehouseDirectory } from './shared';
import type { SettingsSaveHandle } from './settings-shared';
import { SettingsOverview } from './settings-overview';
import { SettingsWarehouse } from './settings-warehouse';
import { SettingsPrices } from './settings-prices';
import { SettingsSurcharges } from './settings-surcharges';
import { SettingsBaseline } from './settings-baseline';
import { SettingsChangeLog } from './settings-changelog';

const SECTIONS = ['warehouse', 'overview', 'handling', 'container', 'surcharge', 'baseline', 'changelog'] as const;
type SectionKey = (typeof SECTIONS)[number];

const NAV_ITEMS: { key: SectionKey; label: string }[] = [
  { key: 'warehouse', label: t.settings.sections.warehouse },
  { key: 'overview', label: t.settings.sections.overview },
  { key: 'handling', label: t.settings.sections.handling },
  { key: 'container', label: t.settings.sections.container },
  { key: 'surcharge', label: t.settings.sections.surcharge },
  { key: 'baseline', label: t.settings.sections.baseline },
  { key: 'changelog', label: t.settings.sections.changelog },
];

export function SettingsPage() {
  const admin = useIsAdmin();
  const [search, setSearch] = useSearchParams();
  const { byCode: ownerByCode } = useOwnerDirectory();
  const { warehouses } = useWarehouseDirectory();
  const ownerCode = search.get('ownerCode') ?? '';
  const sectionParam = search.get('section') ?? 'warehouse';
  const section: SectionKey = (SECTIONS as readonly string[]).includes(sectionParam)
    ? (sectionParam as SectionKey)
    : 'warehouse';
  const settingsQuery = useBillingSettings(ownerCode, Boolean(ownerCode));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveRef = useRef<SettingsSaveHandle | null>(null);
  const onDirtyChange = useCallback((value: boolean) => setDirty(value), []);

  const owner = ownerCode ? ownerByCode.get(ownerCode) : undefined;
  const ownerInactive = Boolean(owner && !owner.active);
  const readOnlyReason = ownerInactive
    ? t.settings.inactiveOwnerReason
    : !admin
      ? t.settings.operatorReason
      : null;
  const draftable = section === 'warehouse' || section === 'overview';
  if (!draftable) saveRef.current = null;
  const data = settingsQuery.data;
  const saveReason = !ownerCode
    ? t.settings.noOwner
    : readOnlyReason
      ? readOnlyReason
      : !data
        ? t.settings.loading
        : !draftable
          ? t.settings.savingNotDraftable
          : !dirty
            ? t.settings.savingNothing
            : null;

  function changeOwner(next: string | undefined) {
    setDirty(false);
    saveRef.current = null;
    const nextSearch: Record<string, string> = { section };
    if (next) nextSearch.ownerCode = next;
    setSearch(nextSearch);
  }

  function changeSection(next: SectionKey) {
    setDirty(false);
    saveRef.current = null;
    setSearch({ ...(ownerCode ? { ownerCode } : {}), section: next });
  }

  async function handleSave() {
    if (saveReason || !saveRef.current || saving) return;
    setSaving(true);
    try {
      await saveRef.current.save();
    } finally {
      setSaving(false);
    }
  }

  const sectionProps = data
    ? {
        ownerCode,
        settings: data,
        admin,
        readOnlyReason,
        warehouses,
        saveRef,
        onDirtyChange,
        onReload: async () => {
          await settingsQuery.refetch();
        },
      }
    : null;

  return (
    <PageShell
      title={t.settings.title}
      icon={<SettingOutlined aria-hidden />}
      description={t.settings.description}
      actions={
        <>
          {ownerCode && data && draftable ? (
            <Tag color={dirty ? 'warning' : 'default'} data-testid="settings-dirty-tag">
              {dirty ? t.settings.dirty : t.settings.clean}
            </Tag>
          ) : null}
          <HintTooltip title={saveReason ?? ''}>
            <span className="billing-disabled-wrap">
              <Button
                type="primary"
                loading={saving}
                disabled={Boolean(saveReason)}
                onClick={() => void handleSave()}
                data-testid="settings-save"
              >
                {t.settings.save}
              </Button>
            </span>
          </HintTooltip>
        </>
      }
    >
      <div className="billing-page" data-testid="billing-settings-page">
        <SectionCard className="billing-filter-card">
          <div className="billing-inline-actions">
            <label className="billing-field" style={{ minWidth: 240 }}>
              <span className="billing-field-label">{t.common.owner}</span>
              <span data-testid="settings-owner-select">
                <OwnerPicker
                  value={ownerCode || undefined}
                  onChange={changeOwner}
                  allowClear
                  placeholder={t.common.ownerPlaceholder}
                  style={{ width: '100%' }}
                />
              </span>
            </label>
            {ownerInactive ? <Tag>{t.settings.inactiveOwnerReason}</Tag> : null}
            {!admin ? <Tag>{t.settings.operatorReason}</Tag> : null}
            {saveReason && ownerCode && data ? <span className="billing-hint">{saveReason}</span> : null}
          </div>
        </SectionCard>

        {!ownerCode ? (
          <SectionCard>
            <EmptyState
              description={
                <span>
                  {t.settings.noOwner}：{t.settings.noOwnerHint}
                </span>
              }
            />
          </SectionCard>
        ) : settingsQuery.isLoading && !data ? (
          <SectionCard>
            <Skeleton active paragraph={{ rows: 6 }} />
          </SectionCard>
        ) : settingsQuery.isError ? (
          <RequestError
            error={settingsQuery.error}
            title={billingErrorText(settingsQuery.error, t.settings.loadFailed)}
            action={
              <Button size="small" onClick={() => void settingsQuery.refetch()}>
                {t.common.retry}
              </Button>
            }
          />
        ) : data && sectionProps ? (
          <div className="billing-settings-layout">
            <nav className="billing-settings-nav" aria-label={t.settings.sectionsTitle}>
              <Menu
                mode="inline"
                selectedKeys={[section]}
                onClick={({ key }) => changeSection(key as SectionKey)}
                items={NAV_ITEMS.map((item) => ({ key: item.key, label: item.label }))}
              />
            </nav>
            <div className="billing-settings-pane">
              <SectionCard
                title={t.settings.sections[section]}
                extra={
                  <span className="billing-hint" data-testid="settings-section-hint">
                    {t.settings.sectionHints[section]}
                  </span>
                }
              >
                {section === 'warehouse' ? (
                  <SettingsWarehouse key={`${ownerCode}-warehouse`} {...sectionProps} />
                ) : section === 'overview' ? (
                  <SettingsOverview key={`${ownerCode}-overview`} {...sectionProps} />
                ) : section === 'handling' ? (
                  <SettingsPrices key={`${ownerCode}-handling`} {...sectionProps} kind="handling" />
                ) : section === 'container' ? (
                  <SettingsPrices key={`${ownerCode}-container`} {...sectionProps} kind="container" />
                ) : section === 'surcharge' ? (
                  <SettingsSurcharges key={`${ownerCode}-surcharge`} {...sectionProps} />
                ) : section === 'baseline' ? (
                  <SettingsBaseline key={`${ownerCode}-baseline`} {...sectionProps} />
                ) : (
                  <SettingsChangeLog key={`${ownerCode}-changelog`} ownerCode={ownerCode} />
                )}
              </SectionCard>
            </div>
          </div>
        ) : null}
      </div>
    </PageShell>
  );
}

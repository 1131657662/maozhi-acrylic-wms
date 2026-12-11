import { useState } from 'react';
import { SettingOutlined } from '@ant-design/icons';
import { Alert, Button, Drawer, Skeleton, Space } from 'antd';
import type { CatalogCopyResult, CatalogOwnerOverview, CatalogUploadResult, CatalogVersion } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card as DesignCard, EmptyState, SectionTitle } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useOwnerCapabilityEffective } from '../master-data/owner-capability';
import { CatalogCandidate } from './candidate';
import { CatalogLegacyPanel } from './legacy-panel';
import { CatalogUpload } from './upload';
import { HandoffPanel } from './handoff-panel';
import { VersionHistory } from './version-history';
import { catalogPageCopy as copy } from './page-copy';

const MANAGE_DRAWER_SIZE = 'min(960px,100%)';

/**
 * 「管理目录」面板（P11）：上传/差异/发布/版本历史/设备交接/旧全局目录。
 * 查询态仍在 /catalog 首屏；本面板只通过 `?manage=1` 打开，不新增路由。
 * 动作按现有权限逐个渲染：上传=仓管员/管理员；发布/复制/放弃/重建=管理员；历史/交接/旧目录只读。
 */
export function CatalogManagePanel({
  open,
  onClose,
  ownerCode,
  ownerName,
  overview,
  loading,
  error,
  onRetry,
  candidate,
  onCandidate,
}: {
  open: boolean;
  onClose: () => void;
  ownerCode: string;
  ownerName?: string;
  overview?: CatalogOwnerOverview;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  candidate: CatalogUploadResult | null;
  onCandidate: (candidate: CatalogUploadResult | null) => void;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const effective = useOwnerCapabilityEffective(ownerCode || undefined);
  const copiedCandidate = (version: CatalogVersion, result: CatalogCopyResult) =>
    onCandidate({
      uploadId: version.uploadId,
      duplicate: false,
      matchedVersionId: result.sourceVersionId,
      message: copy.copiedCandidate,
      version,
      ownerCode: version.ownerCode,
      ownerVersionNo: version.ownerVersionNo,
      capabilityVersionId: version.capabilityVersionId,
    });
  return (
    <Drawer
      title={
        <Space>
          <SettingOutlined />
          <span>{copy.manageTitle}</span>
        </Space>
      }
      open={open}
      onClose={onClose}
      size={MANAGE_DRAWER_SIZE}
      destroyOnHidden
      extra={
        <Button aria-label={copy.manageCloseAria} onClick={onClose}>
          {copy.manageClose}
        </Button>
      }
    >
      <div data-testid="catalog-manage-panel">
        <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
          <Alert type="info" showIcon title={copy.manageNotice} description={copy.manageDescription} />
          {!ownerCode && <EmptyState description={copy.manageOwnerEmpty} />}
          {ownerCode && loading && <Skeleton active />}
          {ownerCode && !loading && Boolean(error) && (
            <RequestError
              type="error"
              error={error}
              action={<Button onClick={onRetry}>{copy.retryOverview}</Button>}
            />
          )}
          {ownerCode && overview && (
            <>
              <section data-testid="catalog-section-upload">
                <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
                  <SectionTitle title={copy.uploadSection} />
                  {!overview.ownerCatalogEnabled && (
                    <Alert
                      type="warning"
                      showIcon
                      title={copy.catalogDisabled}
                      description={copy.catalogDisabledHint}
                    />
                  )}
                  <DesignCard title={candidate?.version ? copy.candidateFollowUp : copy.uploadTitle}>
                    <CatalogUpload
                      ownerCode={ownerCode}
                      catalogConfig={effective.data?.catalog}
                      capabilityVersionNo={effective.data?.versionNo}
                      hasCandidate={
                        !!candidate?.version && candidate.version.versionId !== overview.current?.versionId
                      }
                      onCandidate={(result) => onCandidate(result.version ? result : null)}
                    />
                  </DesignCard>
                </Space>
              </section>
              {candidate?.version && (
                <CatalogCandidate
                  key={candidate.uploadId}
                  upload={candidate}
                  allowed={overview.gate.allowed && overview.ownerCatalogEnabled}
                  onCandidate={onCandidate}
                />
              )}
              <VersionHistory
                open={historyOpen}
                onOpen={() => setHistoryOpen(true)}
                onClose={() => setHistoryOpen(false)}
                ownerCode={ownerCode}
                currentVersion={overview.current}
                onSelect={(version) =>
                  onCandidate({
                    uploadId: version.uploadId,
                    duplicate: false,
                    matchedVersionId: null,
                    message: '',
                    version,
                  })
                }
              />
              <HandoffPanel />
            </>
          )}
          <CatalogLegacyPanel
            ownerCode={ownerCode || undefined}
            ownerName={ownerName}
            onCopied={(version, result) => copiedCandidate(version, result)}
          />
        </Space>
      </div>
    </Drawer>
  );
}

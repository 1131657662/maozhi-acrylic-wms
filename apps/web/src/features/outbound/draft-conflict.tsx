import { useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Modal, Space, Table, Typography } from 'antd';
import { parseValues, type FormDraftBaseInput, type FormDraftRecord } from '../../components/form-protection/draft-storage';
import { spacing } from '../../theme/design-tokens';
import { planDraftCopy as copy } from './editor-copy';
import { diffPlanDraft, snapshotFromFormValues, type PlanDraftDiffEntry } from './draft-merge';

/**
 * R02：旧编辑草稿与当前单据基线不一致时的显式比对弹窗。
 * 默认不采用任何草稿内容；仅勾选的草稿字段会覆盖到当前表单，仅当前修改的字段永不覆盖。
 * 旧草稿缺少版本依据时只允许放弃，不提供自动恢复/覆盖。
 */
export function DraftConflictModal({
  saved,
  current,
  onDiscard,
  onMerge,
}: {
  saved: FormDraftRecord;
  current: FormDraftBaseInput;
  onDiscard: () => void;
  onMerge: (selectedKeys: string[]) => void;
}) {
  const legacy = !saved.base;
  const diff = useMemo(() => {
    if (!saved.base) return null;
    return diffPlanDraft(
      snapshotFromFormValues(parseValues(saved.base.values), saved.base.lineIds),
      snapshotFromFormValues(parseValues(saved.values), saved.base.lineIds),
      snapshotFromFormValues(parseValues(current.baseValues), current.lineIds),
    );
  }, [saved, current]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const toggle = (key: string, checked: boolean) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });

  if (legacy) {
    return (
      <Modal
        open
        data-testid="outbound-draft-legacy"
        title={copy.legacyTitle}
        closable={false}
        mask={{ closable: false }}
        keyboard={false}
        footer={[
          <Button key="discard" type="primary" onClick={onDiscard}>
            {copy.discard}
          </Button>,
        ]}
      >
        <Typography.Paragraph>{copy.legacyIntro}</Typography.Paragraph>
      </Modal>
    );
  }

  const entries = diff?.entries ?? [];
  const removed = diff?.removedLineIds.length ?? 0;
  return (
    <Modal
      open
      data-testid="outbound-draft-conflict"
      title={copy.conflictTitle}
      width={760}
      closable={false}
      mask={{ closable: false }}
      keyboard={false}
      footer={[
        <Button key="discard" onClick={onDiscard}>
          {copy.discard}
        </Button>,
        <Button key="merge" type="primary" disabled={selected.size === 0} onClick={() => onMerge([...selected])}>
          {copy.merge}
        </Button>,
      ]}
    >
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
        <Typography.Paragraph style={{ marginBottom: 0 }}>{copy.conflictIntro}</Typography.Paragraph>
        {removed > 0 && <Alert type="warning" showIcon title={copy.removedLines(removed)} />}
        {entries.length > 0 ? (
          <Table<PlanDraftDiffEntry>
            size="small"
            rowKey="key"
            pagination={false}
            dataSource={entries}
            scroll={{ x: 640 }}
            columns={[
              { title: copy.columnItem, dataIndex: 'label', width: 200 },
              { title: copy.columnDraft, dataIndex: 'draftText' },
              { title: copy.columnCurrent, dataIndex: 'currentText' },
              {
                title: copy.columnAdopt,
                key: 'adopt',
                width: 120,
                render: (_, entry) =>
                  entry.state === 'current-only' ? (
                    <Typography.Text type="secondary">{copy.currentOnlyTag}</Typography.Text>
                  ) : (
                    <Checkbox
                      aria-label={copy.adoptLabel(entry.label)}
                      checked={selected.has(entry.key)}
                      onChange={(event) => toggle(entry.key, event.target.checked)}
                    />
                  ),
              },
            ]}
          />
        ) : (
          <Alert type="info" showIcon title={copy.keepCurrentHint} />
        )}
      </Space>
    </Modal>
  );
}

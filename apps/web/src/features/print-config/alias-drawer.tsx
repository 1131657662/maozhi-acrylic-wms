import { useEffect, useState } from 'react';
import { App, Button, Drawer, Input, Select, Switch, Typography } from 'antd';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { MasterCatalog, PrintAliasItem, PrintAliasObjectType } from '@wms/contracts';
import { masterDataKeys } from '../master-data/keys';
import { printCopy } from '../print/copy';
import { printErrorText } from '../print/errors';
import { savePrintAlias } from '../print/api';
import { printKeys } from '../print/keys';

const copy = printCopy.aliases;

const catalogOf: Record<PrintAliasObjectType, MasterCatalog> = {
  warehouse: 'warehouses',
  customer: 'customers',
  product: 'products',
};

export function AliasDrawer({
  open,
  ownerCode,
  objectType,
  item,
  onClose,
  onSaved,
}: {
  open: boolean;
  ownerCode: string;
  objectType: PrintAliasObjectType;
  item: PrintAliasItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const client = useQueryClient();
  const [objectCode, setObjectCode] = useState('');
  const [alias, setAlias] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const catalog = catalogOf[objectType];
  const objects = useQuery({
    ...masterDataKeys.list(catalog, {
      page: 1,
      pageSize: 200,
      status: 'all',
      ...(catalog === 'products' ? { owner: [ownerCode] } : {}),
    }),
    enabled: open && !item && Boolean(ownerCode),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!open) return;
    setObjectCode(item?.objectCode ?? '');
    setAlias(item?.alias ?? '');
    setEnabled(item?.enabled ?? true);
    setError(null);
    setSaving(false);
  }, [open, item]);

  async function save() {
    if (!ownerCode) {
      setError(copy.ownerRequiredTitle);
      return;
    }
    if (!objectCode) {
      setError(copy.objectRequired);
      return;
    }
    if (!alias.trim()) {
      setError(copy.aliasRequired);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await savePrintAlias(
        {
          ownerCode,
          objectType,
          objectCode,
          alias: alias.trim(),
          enabled,
        },
        item ? 'update' : 'create',
      );
      message.success(copy.saved);
      await client.invalidateQueries({ queryKey: printKeys._def });
      onSaved();
      onClose();
    } catch (caught) {
      setError(printErrorText(caught));
    } finally {
      setSaving(false);
    }
  }

  const objectOptions = (objects.data?.items ?? []).map((object) => ({
    value: objectType === 'product' ? (object.id ?? object.code) : object.code,
    label: object.active ? object.name : `${object.name}（已停用）`,
  }));

  return (
    <Drawer
      title={item ? copy.drawerEdit : copy.drawerNew}
      open={open}
      onClose={onClose}
      size={480}
      destroyOnHidden
      data-testid="print-alias-drawer"
      footer={
        <div className="wms-print-drawer-footer">
          <Button onClick={onClose}>{copy.cancel}</Button>
          <Button type="primary" loading={saving} onClick={() => void save()}>
            {saving ? copy.saving : copy.save}
          </Button>
        </div>
      }
    >
      <div className="wms-print-form-group">
        {error && <Typography.Text type="danger">{error}</Typography.Text>}
        <div className="wms-print-field">
          <label htmlFor="print-alias-object">{copy.internalObject}</label>
          {item ? (
            <Input id="print-alias-object" value={item.objectName} disabled aria-label={copy.internalObject} />
          ) : objects.error ? (
            <Typography.Text type="danger">{copy.internalObjectFailed}</Typography.Text>
          ) : (
            <Select
              id="print-alias-object"
              aria-label={copy.internalObject}
              style={{ width: '100%' }}
              value={objectCode || undefined}
              loading={objects.isLoading}
              placeholder={objects.isLoading ? copy.internalObjectLoading : copy.internalObjectPlaceholder}
              notFoundContent={copy.internalObjectEmpty}
              onChange={setObjectCode}
              showSearch
              optionFilterProp="label"
              options={objectOptions}
            />
          )}
        </div>
        <div className="wms-print-field">
          <label htmlFor="print-alias-value">{copy.alias}</label>
          <Input
            id="print-alias-value"
            aria-label={copy.alias}
            value={alias}
            placeholder={copy.aliasPlaceholder}
            maxLength={200}
            onChange={(event) => setAlias(event.target.value)}
          />
        </div>
        <div className="wms-print-field">
          <label htmlFor="print-alias-enabled">{copy.enabledLabel}</label>
          <Switch id="print-alias-enabled" aria-label={copy.enabledLabel} checked={enabled} onChange={setEnabled} />
        </div>
        <Typography.Paragraph type="secondary" className="wms-print-note">
          {copy.aliasScopeNote}
        </Typography.Paragraph>
      </div>
    </Drawer>
  );
}

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Flex, Input, InputNumber, Modal, Radio, Typography } from 'antd';
import { WORK_LIST_LIMITS, type WorkListItem, type WorkListItemInput, type WorkListLine } from '@wms/contracts';
import { catalogKeys } from '../catalog/keys';
import { catalogLookupUsability } from '../catalog/lookup-usable';
import { friendlyError } from '../../api/errors';
import { kilogramsToGrams } from '../document-lines/measure-format';
import { WORK_LIST_UI as ui, workListCopy as copy } from './copy';
import { itemLabel } from './format';

interface Props {
  line: WorkListLine;
  ownerCode: string;
  /** 换包时的原作业项；加入新项时为 null。 */
  replaceOf: WorkListItem | null;
  close: () => void;
  submit: (input: WorkListItemInput, reason: string | null, previewWeightGrams: number | null) => void;
}

type EntryMode = 'barcode' | 'weight';

/**
 * 加入/换包弹窗：有包装条码时必须先从已发布目录核对到这一包（重量以目录为准、件数=1）；
 * 无条码时按当前商品行的型号、批次、等级登记具体单件净重与件数（`WEB_UX_SPEC` §7.1）。
 */
export function WorkListEntryDialog({ line, ownerCode, replaceOf, close, submit }: Props) {
  const [mode, setMode] = useState<EntryMode>(replaceOf?.barcode ? 'barcode' : replaceOf ? 'weight' : 'barcode');
  const [barcode, setBarcode] = useState(replaceOf?.barcode ?? '');
  const [queried, setQueried] = useState('');
  const [weight, setWeight] = useState<number | null>(
    replaceOf && replaceOf.barcode == null ? replaceOf.unitWeightGrams / 1000 : null,
  );
  const [count, setCount] = useState<number>(1);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const lookup = useQuery({
    ...catalogKeys.lookup(ownerCode, queried),
    enabled: queried.length > 0 && Boolean(ownerCode),
  });
  const matched = queried !== '' && queried === barcode.trim() ? lookup.data : undefined;
  const usability = catalogLookupUsability(matched);
  const found = usability === 'usable';
  function search() {
    const value = barcode.trim();
    setError(value ? null : copy.barcodeRequired);
    if (value) setQueried(value);
  }
  function confirm() {
    const reasonText = reason.trim() ? reason.trim() : null;
    if (mode === 'barcode') {
      if (usability === 'unmapped') return setError(copy.lookupUnmappedBlocked);
      if (!found || !matched?.found) return setError(copy.barcodeRequired);
      if (replaceOf?.barcode && replaceOf.barcode === barcode.trim()) return setError(copy.replaceNeedsDifferent);
      return submit(
        {
          lineId: line.id,
          barcode: barcode.trim(),
          unitWeightGrams: null,
          pieceCount: 1,
          scanFactId: null,
          entryMethod: 'manual',
          clientKey: crypto.randomUUID(),
        },
        reasonText,
        matched.entry.weightGrams,
      );
    }
    const grams = weight == null ? null : kilogramsToGrams(weight);
    if (grams == null || grams < 100) return setError(copy.weightRange);
    if (!Number.isInteger(count) || count < 1 || count > ui.countMax) return setError(copy.countRange);
    if (replaceOf && replaceOf.barcode == null && replaceOf.unitWeightGrams === grams && replaceOf.pieceCount === count)
      return setError(copy.replaceNeedsDifferent);
    return submit(
      {
        lineId: line.id,
        barcode: null,
        unitWeightGrams: grams,
        pieceCount: count,
        scanFactId: null,
        // P13-WX D3：无条码自由手输单件净重不是“选定实际库存桶”；select 仅用于带 bucket 的实际桶。
        entryMethod: 'manual',
        clientKey: crypto.randomUUID(),
      },
      reasonText,
      grams,
    );
  }
  return (
    <Modal
      open
      title={replaceOf ? copy.replaceTitle : copy.addTitle}
      width={ui.dialogWidth}
      onCancel={close}
      onOk={confirm}
      okText={replaceOf ? copy.confirmReplace : copy.confirmAdd}
      cancelText={copy.cancel}
    >
      <Flex vertical gap="middle">
        <Typography.Text type="secondary">
          {copy.lineInfo(line.productModel, line.batchNo, line.grade)}
        </Typography.Text>
        {replaceOf && <Typography.Text>{copy.replacing(itemLabel(replaceOf))}</Typography.Text>}
        <Radio.Group
          aria-label={copy.entryMode}
          value={mode}
          onChange={(event) => {
            setMode(event.target.value as EntryMode);
            setError(null);
          }}
          options={[
            { label: copy.modeBarcode, value: 'barcode' },
            { label: copy.modeWeight, value: 'weight' },
          ]}
        />
        {mode === 'barcode' ? (
          <Flex vertical gap="small">
            <Input.Search
              aria-label={copy.barcodeLabel}
              placeholder={copy.barcodePlaceholder}
              maxLength={WORK_LIST_LIMITS.barcodeMaxLength}
              enterButton={copy.lookup}
              loading={lookup.isFetching}
              value={barcode}
              onChange={(event) => {
                setBarcode(event.target.value);
                setError(null);
              }}
              onSearch={search}
            />
            {found && matched?.found === true && (
              <Alert
                type="success"
                showIcon
                title={copy.lookupFound}
                description={[
                  matched.entry.sourceSpec ? copy.lookupSpec(matched.entry.sourceSpec) : null,
                  copy.lookupWeight((matched.entry.weightGrams / 1000).toFixed(1)),
                  matched.product ? matched.product.name : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            )}
            {usability === 'unmapped' && matched?.found === true && (
              <Alert
                type="warning"
                showIcon
                title={copy.lookupUnmappedTitle}
                description={[
                  matched.entry.sourceSpec ? copy.lookupSpec(matched.entry.sourceSpec) : null,
                  copy.lookupWeight((matched.entry.weightGrams / 1000).toFixed(1)),
                  copy.lookupUnmappedHint,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            )}
            {usability === 'unavailable' && matched?.found === true && (
              <Alert type="warning" showIcon title={copy.lookupUnavailable} description={copy.lookupUnmappedHint} />
            )}
            {matched?.found === false && <Alert type="warning" showIcon title={copy.lookupNotFound} />}
            {lookup.error && <Alert type="error" showIcon title={lookupFailureText(lookup.error)} />}
          </Flex>
        ) : (
          <Flex gap="middle" align="flex-end" wrap>
            <Flex vertical gap="small">
              <label htmlFor="work-list-weight">{copy.weightLabel}</label>
              <InputNumber
                id="work-list-weight"
                aria-label={copy.weightLabel}
                min={ui.weightMin}
                max={ui.weightMax}
                step={ui.weightStep}
                precision={ui.weightPrecision}
                value={weight}
                onChange={(value) => {
                  setWeight(value);
                  setError(null);
                }}
                suffix={copy.kilogramsUnit}
              />
            </Flex>
            <Flex vertical gap="small">
              <label htmlFor="work-list-count">{copy.countLabel}</label>
              <InputNumber
                id="work-list-count"
                aria-label={copy.countLabel}
                min={1}
                max={ui.countMax}
                precision={0}
                value={count}
                onChange={(value) => {
                  setCount(value ?? 1);
                  setError(null);
                }}
                suffix={copy.piecesUnit}
              />
            </Flex>
          </Flex>
        )}
        {replaceOf && (
          <Flex vertical gap="small">
            <label htmlFor="work-list-reason">{copy.reasonLabel}</label>
            <Input
              id="work-list-reason"
              aria-label={copy.reasonLabel}
              maxLength={WORK_LIST_LIMITS.reasonMaxLength}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={copy.reasonPlaceholder}
            />
          </Flex>
        )}
        {error && <Alert type="warning" showIcon title={error} />}
        <Typography.Text type="secondary">{copy.hint}</Typography.Text>
      </Flex>
    </Modal>
  );
}

/** R1/F26：按稳定业务码区分他货主、校验失败与读取失败；不把内部码/堆栈展示给用户。 */
export function lookupFailureText(error: unknown): string {
  const info = friendlyError(error);
  if (info.status === 0 || info.kind === 'NETWORK' || info.kind === 'TIMEOUT') return copy.lookupNetwork;
  // 目录查码的他货主稳定码为 BARCODE_OTHER_OWNER；OWNER_MISMATCH 为扫码记录挂单的旧业务码，两者都给出既有他货主说明。
  if (info.code === 'BARCODE_OTHER_OWNER' || info.code === 'OWNER_MISMATCH') return copy.lookupOtherOwner;
  if (info.code === 'VALIDATION_ERROR' || info.kind === 'VALIDATION') return info.message;
  return copy.lookupFailed;
}

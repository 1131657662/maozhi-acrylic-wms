import {
  SCAN_BARCODE_PATTERN,
  SCAN_BATCH_LIMIT,
  SCAN_PASTE_SUBMIT_LIMIT,
  scanCheckReasonText,
  type ScanCandidateCheckResult,
} from '@wms/contracts';
import { text } from './copy';

export interface PasteRow {
  barcode: string;
  productCode: string;
  state: 'valid' | 'duplicate' | 'invalid' | 'saved' | 'failed' | 'checking';
  reason: string;
}

export type CandidateCheckSender = (barcodes: string[]) => Promise<ScanCandidateCheckResult>;

/** 失败批及其后未发送的条码随错误返回；调用方只重试这些条码，已返回的批次不重发。 */
export class PasteCheckError extends Error {
  constructor(
    message: string,
    readonly rows: PasteRow[],
    readonly pending: string[],
  ) {
    super(message);
    this.name = 'PasteCheckError';
  }
}

function parseLines(input: string): string[] {
  return input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function failReason(error: unknown): string {
  return error instanceof Error ? error.message : '';
}

function applyResult(targets: PasteRow[], result: ScanCandidateCheckResult) {
  if (result.items.length !== targets.length)
    throw new Error(`检查结果与提交的条码数量不一致：${result.items.length}/${targets.length}`);
  targets.forEach((row, index) => {
    const item = result.items[index]!;
    if (item.barcode !== row.barcode) throw new Error(`检查结果与提交的条码顺序不一致：${item.barcode}`);
    row.state = item.acceptable
      ? 'valid'
      : item.reasonCode === 'already_recorded' || item.reasonCode === 'duplicate_in_request'
        ? 'duplicate'
        : 'invalid';
    row.reason = item.reason;
  });
}

async function runBatches(
  rows: PasteRow[],
  targets: PasteRow[],
  send: CandidateCheckSender,
  onRows: (rows: PasteRow[]) => void,
) {
  for (let offset = 0; offset < targets.length; offset += SCAN_PASTE_SUBMIT_LIMIT) {
    const batch = targets.slice(offset, offset + SCAN_PASTE_SUBMIT_LIMIT);
    try {
      applyResult(batch, await send(batch.map((row) => row.barcode)));
    } catch (error) {
      const pending = targets.slice(offset).map((row) => row.barcode);
      throw new PasteCheckError(failReason(error), rows.map((row) => ({ ...row })), pending);
    }
    onRows(rows.map((row) => ({ ...row })));
  }
}

export interface InspectPasteArgs {
  input: string;
  productCode: string;
  previous: PasteRow[];
  send: CandidateCheckSender;
  onRows?: (rows: PasteRow[]) => void;
}

/**
 * 粘贴巡检：本地先判「已在待录清单/本次输入内重复」与格式，其余按每批 ≤100 顺序送服务端，
 * 结果按原粘贴顺序回填；失败批及其后未发送的条码进入 PasteCheckError.pending。
 */
export async function inspectPaste({
  input,
  productCode,
  previous,
  send,
  onRows,
}: InspectPasteArgs): Promise<PasteRow[]> {
  const lines = parseLines(input);
  if (lines.length + previous.length > SCAN_BATCH_LIMIT) throw new Error(text.limit(SCAN_BATCH_LIMIT));
  const seen = new Set(previous.map((row) => row.barcode));
  const rows: PasteRow[] = lines.map((barcode) => {
    if (seen.has(barcode))
      return { barcode, productCode, state: 'duplicate', reason: scanCheckReasonText.duplicate_in_request };
    seen.add(barcode);
    if (!SCAN_BARCODE_PATTERN.test(barcode))
      return { barcode, productCode, state: 'invalid', reason: scanCheckReasonText.bad_format };
    return { barcode, productCode, state: 'checking', reason: text.checking };
  });
  await runBatches(
    rows,
    rows.filter((row) => row.state === 'checking'),
    send,
    onRows ?? (() => undefined),
  );
  return rows;
}

export interface ResumePasteCheckArgs {
  pending: string[];
  rows: PasteRow[];
  send: CandidateCheckSender;
  onRows?: (rows: PasteRow[]) => void;
}

/** 只重试失败批：只发送 pending 中仍是「检查中」的行，成功批次的行保持原结果。 */
export async function resumePasteCheck({
  pending,
  rows,
  send,
  onRows,
}: ResumePasteCheckArgs): Promise<PasteRow[]> {
  const targets = pending.map((barcode) => {
    const row = rows.find((entry) => entry.barcode === barcode && entry.state === 'checking');
    if (!row) throw new Error(`待重试条码不在检查清单中：${barcode}`);
    return row;
  });
  await runBatches(rows, targets, send, onRows ?? (() => undefined));
  return rows.map((row) => ({ ...row }));
}

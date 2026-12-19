import { PRINT_ALIAS_IMPORT_MAX_ROWS, type PrintAliasImportPreview } from '@wms/contracts';

/** 别名导入在浏览器读取的 Excel 行（列：对象标识、对象名称、对外叫法、是否启用）。 */
export interface AliasImportSheetRow {
  rowNo: number;
  objectCode?: string;
  objectName?: string;
  alias: string;
  enabled: boolean;
}

type ZipEntry = { name: string; method: number; compressedSize: number; localOffset: number };

const HEADER_MAP: Record<string, 'objectCode' | 'objectName' | 'alias' | 'enabled'> = {
  对象标识: 'objectCode',
  对象名称: 'objectName',
  对外叫法: 'alias',
  是否启用: 'enabled',
};

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, '&');
}

function readEntries(buffer: ArrayBuffer): ZipEntry[] {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 65557); index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) throw new Error('文件无法读取，请确认为按模板填写的 Excel 文件');
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries: ZipEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder('utf-8').decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    entries.push({ name, method, compressedSize, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const Decompressor = (globalThis as { DecompressionStream?: new (format: string) => TransformStream<Uint8Array, Uint8Array> })
    .DecompressionStream;
  if (!Decompressor) throw new Error('当前浏览器不支持读取该文件，请升级浏览器后重试');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new Decompressor('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readEntry(buffer: ArrayBuffer, entry: ZipEntry): Promise<Uint8Array> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  if (view.getUint32(entry.localOffset, true) !== 0x04034b50) throw new Error('文件损坏，请重新下载模板填写');
  const nameLength = view.getUint16(entry.localOffset + 26, true);
  const extraLength = view.getUint16(entry.localOffset + 28, true);
  const start = entry.localOffset + 30 + nameLength + extraLength;
  const data = bytes.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return data;
  if (entry.method === 8) return inflateRaw(data);
  throw new Error('文件压缩方式不受支持，请重新下载模板填写');
}

function sharedStringsOf(xml: string): string[] {
  const values: string[] = [];
  for (const match of xml.matchAll(/<si[^>]*>([\s\S]*?)<\/si>/g)) {
    const inner = match[1] ?? '';
    let text = '';
    for (const part of inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) text += decodeXml(part[1] ?? '');
    values.push(text);
  }
  return values;
}

function columnIndex(reference: string): number {
  const letters = /^([A-Z]+)/i.exec(reference)?.[1]?.toUpperCase() ?? '';
  let value = 0;
  for (const letter of letters) value = value * 26 + (letter.charCodeAt(0) - 64);
  return value - 1;
}

function sheetRows(xml: string, shared: readonly string[]): string[][] {
  const rows: string[][] = [];
  for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const cellMatch of rowMatch[1]?.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g) ?? []) {
      const attrs = cellMatch[1] ?? '';
      const inner = cellMatch[2] ?? '';
      const reference = /\br="([A-Z]+\d+)"/i.exec(attrs)?.[1] ?? '';
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? '';
      const index = columnIndex(reference);
      let value = '';
      if (type === 'inlineStr') {
        for (const part of inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) value += decodeXml(part[1] ?? '');
      } else {
        const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        if (raw != null) {
          if (type === 's') value = shared[Number(raw)] ?? '';
          else if (type === 'b') value = raw === '1' ? '是' : '否';
          else value = decodeXml(raw);
        }
      }
      if (index >= 0) cells[index] = value.trim();
    }
    rows.push(Array.from(cells, (cell) => cell ?? ''));
  }
  return rows;
}

function parseEnabled(value: string, rowNo: number): boolean {
  const text = value.trim();
  if (!text || ['是', '启用', 'true', '1', 'y', 'yes'].includes(text.toLowerCase())) return true;
  if (['否', '停用', 'false', '0', 'n', 'no'].includes(text.toLowerCase())) return false;
  throw new Error(`第 ${rowNo} 行「是否启用」只能填写“是”或“否”`);
}

/** 读取按模板填写的 .xlsx；表头必须包含 对象标识 / 对象名称 / 对外叫法 / 是否启用。 */
export async function parseAliasImportXlsx(buffer: ArrayBuffer): Promise<AliasImportSheetRow[]> {
  const entries = readEntries(buffer);
  const sharedEntry = entries.find((entry) => entry.name === 'xl/sharedStrings.xml');
  const sheetEntry = entries
    .filter((entry) => /^xl\/worksheets\/sheet\d+\.xml$/.test(entry.name))
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }))[0];
  if (!sheetEntry) throw new Error('文件无法读取，请确认为按模板填写的 Excel 文件');
  const shared = sharedEntry ? sharedStringsOf(new TextDecoder('utf-8').decode(await readEntry(buffer, sharedEntry))) : [];
  const rows = sheetRows(new TextDecoder('utf-8').decode(await readEntry(buffer, sheetEntry)), shared);
  const headerIndex = rows.findIndex((row) => row.some((cell) => cell.trim() !== ''));
  if (headerIndex < 0) throw new Error('文件中没有可导入的行');
  const header = rows[headerIndex]!.map((cell) => HEADER_MAP[cell.trim()] ?? null);
  if (!header.includes('alias') || (!header.includes('objectCode') && !header.includes('objectName')))
    throw new Error('文件表头不完整，请使用下载的模板填写');
  const parsed: AliasImportSheetRow[] = [];
  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index]!;
    if (row.every((cell) => !cell.trim())) continue;
    const rowNo = index + 1;
    const value = (field: 'objectCode' | 'objectName' | 'alias' | 'enabled') => {
      const column = header.indexOf(field);
      return column >= 0 ? (row[column] ?? '').trim() : '';
    };
    const objectCode = value('objectCode');
    const objectName = value('objectName');
    const alias = value('alias');
    if (!objectCode && !objectName) throw new Error(`第 ${rowNo} 行缺少对象标识或对象名称`);
    if (!alias) throw new Error(`第 ${rowNo} 行缺少对外叫法`);
    parsed.push({
      rowNo,
      ...(objectCode ? { objectCode } : {}),
      ...(objectName ? { objectName } : {}),
      alias,
      enabled: parseEnabled(value('enabled'), rowNo),
    });
    if (parsed.length > PRINT_ALIAS_IMPORT_MAX_ROWS)
      throw new Error('单次最多导入 1000 行，请拆分后重试');
  }
  if (!parsed.length) throw new Error('文件中没有可导入的行');
  return parsed;
}

function csvCell(value: string | number | boolean | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const ACTION_LABELS: Record<string, string> = { create: '新增', update: '更新', noop: '不变', error: '需修正' };

/** 预览有需修正行时可下载错误清单（UTF-8 BOM，Excel 直接打开）。 */
export function buildAliasErrorCsv(preview: PrintAliasImportPreview): string {
  const lines = [['行号', '对象名称', '对外叫法', '是否启用', '处理', '问题'].join(',')];
  for (const row of preview.rows) {
    lines.push(
      [
        row.rowNo,
        row.objectName ?? '',
        row.alias,
        row.enabled ? '是' : '否',
        ACTION_LABELS[row.action] ?? row.action,
        row.issues.join('；'),
      ]
        .map(csvCell)
        .join(','),
    );
  }
  for (const issue of preview.issues) lines.push(['', '', '', '', '', issue].map(csvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

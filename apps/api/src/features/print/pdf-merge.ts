import { PRINT_TEXT } from '@wms/contracts';
import { PrintJimuError } from './jimu.ts';

/**
 * 轻量 PDF 合并（不引入新依赖）：
 * 支持经典 xref 表 + 未加密 PDF（积木报表常见输出）；不支持 xref 流/对象流/加密，遇到时明确失败，
 * 由任务给出中文原因，不输出损坏文件。被合并页保留自身字典与继承的 MediaBox/Resources/Rotate。
 */

interface PdfObject {
  num: number;
  gen: number;
  dict: string;
  stream: Buffer | null;
}

interface ParsedPdf {
  objects: Map<number, PdfObject>;
  maxObjectNumber: number;
  rootNumber: number;
  pages: Array<{ number: number; inherited: string }>;
}

const mergeError = (): PrintJimuError =>
  new PrintJimuError('PRINT_PDF_MERGE_FAILED', PRINT_TEXT.mergeFailed, 'product');

function parseXref(buf: Buffer): { entries: Map<number, number>; trailer: string } {
  const text = buf.toString('latin1');
  const marker = text.lastIndexOf('startxref');
  if (marker < 0) throw mergeError();
  const after = text.slice(marker);
  const offsetMatch = after.match(/startxref\s+(\d+)/);
  if (!offsetMatch) throw mergeError();
  const offset = Number(offsetMatch[1]);
  if (!Number.isFinite(offset) || offset < 0 || offset >= buf.length) throw mergeError();
  const slice = text.slice(offset);
  if (!/^xref\s/.test(slice)) throw mergeError();
  const trailerAt = slice.indexOf('trailer');
  if (trailerAt < 0) throw mergeError();
  const body = slice.slice(4, trailerAt);
  const lines = body.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
  const entries = new Map<number, number>();
  let index = 0;
  while (index < lines.length) {
    const header = lines[index]!.match(/^(\d+)\s+(\d+)$/);
    if (!header) {
      index += 1;
      continue;
    }
    const start = Number(header[1]);
    const count = Number(header[2]);
    index += 1;
    for (let i = 0; i < count; i += 1) {
      const entry = lines[index + i];
      if (!entry) throw mergeError();
      const parts = entry.split(/\s+/);
      if (parts.length < 3 || parts[2] !== 'n') continue;
      const objOffset = Number(parts[0]);
      if (Number.isFinite(objOffset)) entries.set(start + i, objOffset);
    }
    index += count;
  }
  const trailerText = slice.slice(trailerAt + 'trailer'.length);
  const end = trailerText.indexOf('startxref');
  const trailer = end >= 0 ? trailerText.slice(0, end) : trailerText;
  return { entries, trailer };
}

function readObjectAt(buf: Buffer, offset: number): { object: PdfObject; next: number } {
  const text = buf.toString('latin1');
  const head = text.slice(offset).match(/^\s*(\d+)\s+(\d+)\s+obj\b/);
  if (!head) throw mergeError();
  const num = Number(head[1]);
  const gen = Number(head[2]);
  let cursor = offset + head[0].length;
  // Locate the first dictionary/stream/endobj boundary while respecting balancing of << >>.
  let depth = 0;
  let dictEnd = -1;
  let streamStart = -1;
  let endObjAt = -1;
  for (let i = cursor; i < buf.length - 1; i += 1) {
    const pair = text.slice(i, i + 2);
    if (pair === '<<') {
      depth += 1;
      i += 1;
      continue;
    }
    if (pair === '>>') {
      depth -= 1;
      i += 1;
      if (depth === 0) {
        dictEnd = i + 1;
        break;
      }
      continue;
    }
    if (depth <= 0 && text.startsWith('endobj', i)) {
      endObjAt = i;
      break;
    }
  }
  if (dictEnd < 0 && endObjAt < 0) throw mergeError();
  if (dictEnd < 0) {
    const dict = text.slice(cursor, endObjAt).trim();
    return { object: { num, gen, dict, stream: null }, next: endObjAt + 'endobj'.length };
  }
  // After the dictionary: either stream or endobj.
  let scan = dictEnd;
  while (scan < buf.length && /\s/.test(text[scan]!)) scan += 1;
  const dictText = text.slice(cursor, dictEnd).trim();
  if (text.startsWith('endobj', scan)) {
    return { object: { num, gen, dict: dictText, stream: null }, next: scan + 'endobj'.length };
  }
  if (!text.startsWith('stream', scan)) throw mergeError();
  streamStart = scan + 'stream'.length;
  if (text[streamStart] === '\r') streamStart += 1;
  if (text[streamStart] === '\n') streamStart += 1;
  // Resolve stream length: direct /Length is supported; otherwise locate endstream.
  let streamEnd = -1;
  const lengthMatch = dictText.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
  if (lengthMatch) {
    const length = Number(lengthMatch[1]);
    if (Number.isFinite(length) && streamStart + length <= buf.length) {
      const candidate = buf.subarray(streamStart, streamStart + length);
      const after = text.slice(streamStart + length, streamStart + length + 32);
      if (/^\s*endstream/.test(after)) streamEnd = streamStart + length;
      else if (candidate.length > 0) streamEnd = -1;
    }
  }
  if (streamEnd < 0) {
    const found = text.indexOf('endstream', streamStart);
    if (found < 0) throw mergeError();
    streamEnd = found;
    while (streamEnd > streamStart && (text[streamEnd - 1] === '\n' || text[streamEnd - 1] === '\r')) streamEnd -= 1;
  }
  const stream = Buffer.from(buf.subarray(streamStart, streamEnd));
  const endStreamAt = text.indexOf('endstream', streamEnd);
  if (endStreamAt < 0) throw mergeError();
  const endObjAt2 = text.indexOf('endobj', endStreamAt);
  if (endObjAt2 < 0) throw mergeError();
  return { object: { num, gen, dict: dictText, stream }, next: endObjAt2 + 'endobj'.length };
}

function parsePdf(buf: Buffer): ParsedPdf {
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw mergeError();
  const { entries, trailer } = parseXref(buf);
  if (/\/Encrypt\b/.test(trailer)) throw mergeError();
  const rootMatch = trailer.match(/\/Root\s+(\d+)\s+(\d+)\s+R/);
  if (!rootMatch) throw mergeError();
  const rootNumber = Number(rootMatch[1]);
  const objects = new Map<number, PdfObject>();
  for (const [num, offset] of [...entries.entries()].sort((a, b) => a[1] - b[1])) {
    try {
      const { object } = readObjectAt(buf, offset);
      objects.set(num, object);
    } catch {
      // 单个坏对象仅跳过；页面树校验会兜底失败。
    }
  }
  const root = objects.get(rootNumber);
  if (!root) throw mergeError();
  const pagesRef = root.dict.match(/\/Pages\s+(\d+)\s+(\d+)\s+R/);
  if (!pagesRef) throw mergeError();
  const pages: Array<{ number: number; inherited: string }> = [];
  const visited = new Set<number>();
  const walk = (num: number, inherited: Record<string, string>, depth: number) => {
    if (depth > 64 || visited.has(num)) throw mergeError();
    visited.add(num);
    const object = objects.get(num);
    if (!object) throw mergeError();
    const nextInherited = { ...inherited };
    for (const key of ['MediaBox', 'CropBox', 'Resources', 'Rotate']) {
      const value = readKey(object.dict, key);
      if (value) nextInherited[key] = value;
    }
    if (/\/Type\s*\/Pages\b/.test(object.dict)) {
      const kids = object.dict.match(/\/Kids\s*\[([\s\S]*?)\]/);
      if (!kids) throw mergeError();
      const refs = [...kids[1]!.matchAll(/(\d+)\s+(\d+)\s+R/g)].map((m) => Number(m[1]));
      if (!refs.length) return;
      for (const ref of refs) walk(ref, nextInherited, depth + 1);
      return;
    }
    if (!/\/Type\s*\/Page\b/.test(object.dict)) throw mergeError();
    const inheritedExtra = Object.entries(nextInherited)
      .filter(([key]) => !new RegExp(`/${key}\\b`).test(object.dict))
      .map(([key, value]) => `/${key} ${value}`)
      .join(' ');
    pages.push({ number: num, inherited: inheritedExtra });
  };
  walk(Number(pagesRef[1]), {}, 0);
  if (!pages.length) throw mergeError();
  const maxObjectNumber = Math.max(...objects.keys(), rootNumber);
  return { objects, maxObjectNumber, rootNumber, pages };
}

/** 读取字典顶层键的原始值（平衡 << >> 或数组/引用）。 */
function readKey(dict: string, key: string): string | null {
  const match = new RegExp(`/${key}\\b`).exec(dict);
  if (!match) return null;
  let index = match.index + match[0].length;
  while (index < dict.length && /\s/.test(dict[index]!)) index += 1;
  if (dict.startsWith('<<', index)) {
    let depth = 0;
    for (let i = index; i < dict.length - 1; i += 1) {
      if (dict.startsWith('<<', i)) {
        depth += 1;
        i += 1;
      } else if (dict.startsWith('>>', i)) {
        depth -= 1;
        i += 1;
        if (depth === 0) return dict.slice(index, i + 1);
      }
    }
    return null;
  }
  if (dict[index] === '[') {
    let depth = 0;
    for (let i = index; i < dict.length; i += 1) {
      if (dict[i] === '[') depth += 1;
      else if (dict[i] === ']') {
        depth -= 1;
        if (depth === 0) return dict.slice(index, i + 1);
      }
    }
    return null;
  }
  const ref = dict.slice(index).match(/^(\d+)\s+(\d+)\s+R\b/);
  if (ref) return ref[0];
  const token = dict.slice(index).match(/^[^\s/<>{}\[\]]+/);
  return token ? token[0] : null;
}

function rewriteRefs(dict: string, offset: number): string {
  return dict.replace(/(\d+)\s+(\d+)\s+R\b/g, (_all, num: string) => `${Number(num) + offset} 0 R`);
}

function replaceParent(dict: string, parentNumber: number): string {
  if (/\/Parent\s+\d+\s+\d+\s+R/.test(dict))
    return dict.replace(/\/Parent\s+\d+\s+\d+\s+R/, `/Parent ${parentNumber} 0 R`);
  const close = dict.lastIndexOf('>>');
  if (close < 0) throw mergeError();
  return `${dict.slice(0, close)}/Parent ${parentNumber} 0 R ${dict.slice(close)}`;
}

function appendInherited(dict: string, inherited: string): string {
  if (!inherited) return dict;
  const close = dict.lastIndexOf('>>');
  if (close < 0) throw mergeError();
  return `${dict.slice(0, close)}${inherited} ${dict.slice(close)}`;
}

export function mergePdfDocuments(documents: Buffer[]): Buffer {
  if (!documents.length) throw mergeError();
  if (documents.length === 1) return documents[0]!;
  const parts: Buffer[] = [];
  const offsets: number[] = [];
  let nextNumber = 1;
  const pageRefs: string[] = [];
  const parsed = documents.map((buffer) => parsePdf(buffer));
  for (const pdf of parsed) {
    const offset = nextNumber - 1;
    offsets.push(offset);
    nextNumber += pdf.maxObjectNumber;
  }
  // Reserve two final objects: merged Pages and Catalog.
  const mergedPagesNumber = nextNumber;
  const mergedCatalogNumber = nextNumber + 1;
  const totalObjects = mergedCatalogNumber + 1;

  const serialized: Array<{ num: number; body: Buffer }> = [];
  const pushObject = (num: number, dict: string, stream: Buffer | null) => {
    const head = Buffer.from(`${num} 0 obj\n${dict}\n`, 'latin1');
    if (stream) {
      const tail = Buffer.from('\nendstream\nendobj\n', 'latin1');
      serialized.push({
        num,
        body: Buffer.concat([head, Buffer.from('stream\n', 'latin1'), stream, tail]),
      });
    } else {
      serialized.push({ num, body: Buffer.concat([head, Buffer.from('endobj\n', 'latin1')]) });
    }
  };
  parsed.forEach((pdf, docIndex) => {
    const offset = offsets[docIndex]!;
    const pageNumbers = new Set(pdf.pages.map((page) => page.number));
    for (const object of pdf.objects.values()) {
      let dict = rewriteRefs(object.dict, offset);
      const page = pdf.pages.find((item) => item.number === object.num);
      if (page && pageNumbers.has(object.num)) {
        dict = replaceParent(dict, mergedPagesNumber);
        dict = appendInherited(dict, page.inherited);
      }
      pushObject(object.num + offset, dict, object.stream);
    }
    for (const page of pdf.pages) pageRefs.push(`${page.number + offset} 0 R`);
  });
  pushObject(
    mergedPagesNumber,
    `<< /Type /Pages /Count ${pageRefs.length} /Kids [${pageRefs.join(' ')}] >>`,
    null,
  );
  pushObject(mergedCatalogNumber, `<< /Type /Catalog /Pages ${mergedPagesNumber} 0 R >>`, null);
  serialized.sort((a, b) => a.num - b.num);

  const chunks: Buffer[] = [Buffer.from('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  let length = chunks[0]!.length;
  const xrefOffsets = new Map<number, number>();
  for (const item of serialized) {
    xrefOffsets.set(item.num, length);
    chunks.push(item.body);
    length += item.body.length;
  }
  const xrefOffset = length;
  const xrefLines = [`xref\n0 ${totalObjects}\n`, '0000000000 65535 f \n'];
  for (let num = 1; num < totalObjects; num += 1) {
    const at = xrefOffsets.get(num);
    xrefLines.push(`${String(at ?? 0).padStart(10, '0')} ${at === undefined ? '65535 f' : '00000 n'} \n`);
  }
  const trailer = `trailer\n<< /Size ${totalObjects} /Root ${mergedCatalogNumber} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xrefLines.join('') + trailer, 'latin1'));
  parts.push(...chunks);
  return Buffer.concat(parts);
}

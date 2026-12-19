import {
  PRINT_SNAPSHOT_KEY_LENGTH,
  PRINT_TEXT,
  printErrorCategorySchema,
  printSnapshotKeySchema,
  type PrintErrorCategory,
} from '@wms/contracts';
import { createHash } from 'node:crypto';

export interface JimuReportInfo {
  reportId: string;
  /** 目标报表中文字段标签；null 表示积木未返回可核对字段（B9-5 元数据适配项）。 */
  fields: string[] | null;
  /** 字段来源：元数据接口 / 报表设计中的 #{数据集.字段} 引用 / 无（B9-5 R-01）。 */
  fieldSource?: 'metadata' | 'designRefs' | 'none';
  /** 目标报表纸张说明；null 表示积木未返回。 */
  paper: string | null;
  imageDependencyHash: string | null;
}

export interface JimuExportRequest {
  reportId: string;
  snapshotKey: string;
  format: 'pdf' | 'xlsx';
  timeoutMs: number;
}

export interface JimuExportResult {
  bytes: Buffer;
  contentType: string | null;
}

export interface JimuClient {
  /** 受控部署配置是否齐全（不暴露具体地址/Token）。 */
  readonly configured: { exportBaseUrl: boolean; apiToken: boolean };
  /** 只读数据源部署配置是否存在（不暴露账号/连接串）。 */
  readonly readerConfigured: boolean;
  /** 部署预置的合成健康报表 ID；未配置为 null。 */
  readonly healthReportId: string | null;
  inspectReport(reportId: string, timeoutMs: number): Promise<JimuReportInfo>;
  exportReport(request: JimuExportRequest): Promise<JimuExportResult>;
  health(reportId: string, timeoutMs: number): Promise<JimuExportResult>;
}

/** 归类的积木错误：只允许固定中文文案，绝不携带 URL、Token、SQL、DB 用户名/表名或响应原文。 */
export class PrintJimuError extends Error {
  constructor(
    public code: string,
    message: string,
    public category: PrintErrorCategory,
    public httpStatus: number | null = null,
  ) {
    super(message);
  }
}

export interface JimuEnvConfig {
  exportBaseUrl: string | null;
  apiToken: string | null;
  healthReportId: string | null;
  readerDsnConfigured: boolean;
  workbenchUrl: string | null;
}

/** 仅读取部署密钥/环境；不写日志、不回显。 */
export function jimuEnvConfig(env: NodeJS.ProcessEnv = process.env): JimuEnvConfig {
  const rawUrl = env.JIMU_EXPORT_BASE_URL?.trim() ?? '';
  const exportBaseUrl = safeBaseUrl(rawUrl);
  const apiToken = env.JIMU_API_TOKEN?.trim() || null;
  const rawHealth = env.JIMU_HEALTH_REPORT_ID?.trim() ?? '';
  const healthReportId = /^[1-9]\d{0,19}$/.test(rawHealth) ? rawHealth : null;
  const workbench = env.JIMU_WORKBENCH_URL?.trim() ?? '';
  return {
    exportBaseUrl,
    apiToken,
    healthReportId,
    readerDsnConfigured: Boolean(env.WMS_PRINT_READ_DSN?.trim()),
    workbenchUrl: safeWorkbenchUrl(workbench),
  };
}

function safeBaseUrl(value: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    if (url.search || url.hash) return null;
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function safeWorkbenchUrl(value: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * B9-0 F-12：exportReport 请求参数构造（单报表逐项调用，不依赖 Jimu 多报表 ZIP）。
 * exportParams 是 JSON 数组字符串，仅由 URLSearchParams 编码一次；queryParam 用嵌套对象，
 * 避免二次 URL 解码破坏 JSON。snapshot_key 必须是 32 位小写十六进制白名单（F-03/E4）。
 */
export function buildJimuExportQuery(
  reportId: string,
  snapshotKey: string,
  format: 'pdf' | 'xlsx',
): string {
  if (!/^[1-9]\d{0,19}$/.test(reportId)) throw new PrintJimuError('JIMU_REPORT_INVALID', PRINT_TEXT.reportIdInvalid, 'product');
  if (!printSnapshotKeySchema.safeParse(snapshotKey).success)
    throw new PrintJimuError('PRINT_SNAPSHOT_INVALID', PRINT_TEXT.snapshotInvalid, 'product');
  const exportParams = JSON.stringify([
    {
      reportId,
      exportType: format === 'pdf' ? 'pdf' : 'excel',
      fileName: `wms-print-${reportId}`,
      sheetId: '',
      queryParam: { snapshot_key: snapshotKey },
    },
  ]);
  return new URLSearchParams({ exportParams }).toString();
}

/**
 * 真实积木客户端：只访问部署密钥给出的受控地址，Token 仅在内网请求头中携带。
 * 不拼接业务 SQL、不接受任何来自浏览器的 URL/报表参数；snapshot_key 只传 32 位白名单凭据。
 * 真实联调结论以 B9-0 / B9-5 证据为准，本实现不声称已通过真实联调。
 */
export class HttpJimuClient implements JimuClient {
  private readonly base: string | null;
  private readonly token: string | null;
  readonly readerConfigured: boolean;
  readonly healthReportId: string | null;
  constructor(env: JimuEnvConfig = jimuEnvConfig()) {
    this.base = env.exportBaseUrl;
    this.token = env.apiToken;
    this.readerConfigured = env.readerDsnConfigured;
    this.healthReportId = env.healthReportId;
  }
  get configured() {
    return { exportBaseUrl: Boolean(this.base), apiToken: Boolean(this.token) };
  }
  private requireConfigured(): { base: string; token: string } {
    if (!this.base || !this.token)
      throw new PrintJimuError('JIMU_NOT_CONFIGURED', PRINT_TEXT.jimuUnavailable, 'environment');
    return { base: this.base, token: this.token };
  }
  private async request(path: string, timeoutMs: number): Promise<Response> {
    const { base, token } = this.requireConfigured();
    const url = `${base}${path}`;
    try {
      return await fetch(url, {
        method: 'GET',
        headers: { 'X-Access-Token': token, Accept: 'application/json,application/pdf,application/vnd.ms-pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/octet-stream' },
        signal: AbortSignal.timeout(Math.max(1000, Math.min(timeoutMs, 120_000))),
      });
    } catch (error) {
      // 不把底层 URL/host 原文带入错误或日志（B9-0 F-02/F-06）。
      const name = error instanceof Error ? error.name : '';
      if (name === 'TimeoutError' || name === 'AbortError')
        throw new PrintJimuError('JIMU_TIMEOUT', PRINT_TEXT.jimuTimeout, 'environment');
      throw new PrintJimuError('JIMU_UNAVAILABLE', PRINT_TEXT.jimuUnavailable, 'environment');
    }
  }
  private async failure(response: Response): Promise<PrintJimuError> {
    const status = response.status;
    try {
      await response.body?.cancel();
    } catch {
      /* ignore */
    }
    if (status === 401 || status === 403)
      return new PrintJimuError('JIMU_AUTH_FAILED', PRINT_TEXT.jimuAuthFailed, 'security', status);
    if (status === 404) return new PrintJimuError('JIMU_REPORT_NOT_FOUND', PRINT_TEXT.jimuReportNotFound, 'product', status);
    if (status >= 500 || status === 408 || status === 429)
      return new PrintJimuError('JIMU_UNAVAILABLE', PRINT_TEXT.jimuUnavailable, 'environment', status);
    return new PrintJimuError('JIMU_REQUEST_REJECTED', PRINT_TEXT.jimuUnavailable, 'environment', status);
  }
  async inspectReport(reportId: string, timeoutMs: number): Promise<JimuReportInfo> {
    // B9-0 E8：GET /jmreport/get/{id} 返回报表 JSON（含 jsonStr/updateCount/code）；字段元数据缺口由 B9-5 适配。
    const response = await this.request(`/jmreport/get/${encodeURIComponent(reportId)}`, timeoutMs);
    if (!response.ok) throw await this.failure(response);
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new PrintJimuError('JIMU_METADATA_INVALID', PRINT_TEXT.jimuResponseInvalid, 'environment');
    }
    const info = parseReportMetadata(body, reportId);
    if (!info) throw new PrintJimuError('JIMU_REPORT_NOT_FOUND', PRINT_TEXT.jimuReportNotFound, 'product');
    return info;
  }
  async exportReport(request: JimuExportRequest): Promise<JimuExportResult> {
    const query = buildJimuExportQuery(request.reportId, request.snapshotKey, request.format);
    const response = await this.request(`/jmreport/exportReport?${query}`, request.timeoutMs);
    if (!response.ok) throw await this.failure(response);
    const contentType = response.headers.get('content-type');
    const bytes = Buffer.from(await response.arrayBuffer());
    return { bytes, contentType };
  }
  async health(reportId: string, timeoutMs: number): Promise<JimuExportResult> {
    // 健康检查报表由部署预置；不创建正式任务/快照，只做极小导出并校验 PDF 签名与 MIME。
    return this.exportReport({ reportId, snapshotKey: '0'.repeat(PRINT_SNAPSHOT_KEY_LENGTH), format: 'pdf', timeoutMs });
  }
}

function parseReportMetadata(body: unknown, reportId: string): JimuReportInfo | null {
  if (!body || typeof body !== 'object') return null;
  const top = body as Record<string, unknown>;
  // 兼容 { success, result } 与直接报表对象；错误响应（success=false）fail closed。
  if (top.success === false) return null;
  const raw = top.result && typeof top.result === 'object' ? (top.result as Record<string, unknown>) : top;
  if (!raw || typeof raw !== 'object') return null;
  const result = raw as Record<string, unknown>;
  if (result.id != null && String(result.id) !== reportId) return null;
  if (result.id == null && result.code == null && result.jsonStr == null) return null;
  let jsonStr: Record<string, unknown> | null = null;
  if (typeof result.jsonStr === 'string' && result.jsonStr.trim()) {
    try {
      const parsed = JSON.parse(result.jsonStr);
      if (parsed && typeof parsed === 'object') jsonStr = parsed as Record<string, unknown>;
    } catch {
      jsonStr = null;
    }
  }
  const printConfig = (jsonStr?.printConfig ?? result.printConfig) as Record<string, unknown> | undefined;
  const rawFields =
    result.fields ??
    result.fieldList ??
    result.field_list ??
    result.datasetFields ??
    (jsonStr?.fields as unknown) ??
    null;
  const metadataFields: string[] = [];
  if (Array.isArray(rawFields)) {
    const mapped = rawFields
      .map((field) => {
        if (typeof field === 'string') return field;
        if (field && typeof field === 'object') {
          const item = field as Record<string, unknown>;
          return String(item.label ?? item.fieldText ?? item.fieldName ?? item.name ?? item.text ?? '');
        }
        return '';
      })
      .filter(Boolean);
    metadataFields.push(...mapped);
  }
  // B9-0 R-01：真实 Jimu 2.3.0 的 GET /jmreport/get/{id} 不返回独立字段列表/图片 hash，
  // 但会返回报表设计 jsonStr；从设计单元格的 #{数据集.字段} 引用核对中文字段，从 imgList 引用生成图片依赖指纹。
  const designFields = jsonStr ? collectDesignFields(jsonStr) : [];
  const fields = [...new Set([...metadataFields, ...designFields])];
  const imageRefsHash = jsonStr ? imageReferencesHash(jsonStr) : null;
  const image =
    result.imageDependencyHash ??
    result.imageHash ??
    result.image_dependency_hash ??
    jsonStr?.imageDependencyHash ??
    imageRefsHash ??
    null;
  return {
    reportId,
    fields: fields.length ? fields : null,
    fieldSource: metadataFields.length ? 'metadata' : designFields.length ? 'designRefs' : 'none',
    paper: printConfig?.paper == null ? null : String(printConfig.paper),
    imageDependencyHash: typeof image === 'string' && /^[a-f0-9]{64}$/.test(image) ? image : null,
  };
}

/** 从报表设计 JSON 的任何字符串单元格/表达式中提取 #{数据集.字段} 的中文字段名。 */
function collectDesignFields(design: unknown): string[] {
  const found = new Set<string>();
  const visit = (value: unknown, depth: number): void => {
    if (depth > 12 || value == null) return;
    if (typeof value === 'string') {
      for (const match of value.matchAll(/#\{([^{}.\s]+)\.([^{}]+)\}/g)) {
        const field = match[2]?.trim();
        if (field) found.add(field);
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (typeof value === 'object') {
      for (const item of Object.values(value as Record<string, unknown>)) visit(item, depth + 1);
    }
  };
  visit(design, 0);
  return [...found];
}

/**
 * 图片依赖指纹：对设计 imgList 中的底图引用（路径 + 版面几何）做规范 JSON 的 SHA-256。
 * 真实底图文件字节与归档 hash 由模板适配清单登记；Jimu 2.3.0 不在报表 JSON 内嵌底图字节。
 */
function imageReferencesHash(design: Record<string, unknown>): string | null {
  const list = Array.isArray(design.imgList) ? design.imgList : [];
  const refs = list
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const item = entry as Record<string, unknown>;
      const src = typeof item.src === 'string' && item.src.trim() ? item.src.trim() : null;
      if (!src) return null;
      return {
        src,
        width: item.width == null ? null : String(item.width),
        height: item.height == null ? null : String(item.height),
        row: item.row == null ? null : Number(item.row),
        col: item.col == null ? null : Number(item.col),
        rowspan: item.rowspan == null ? null : Number(item.rowspan),
        colspan: item.colspan == null ? null : Number(item.colspan),
        backend: Boolean(item.isBackend),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
  if (!refs.length) return null;
  return createHash('sha256').update(JSON.stringify(refs)).digest('hex');
}

/** 供 B9-5 单测/脚本核对真实 Jimu 元数据解析；不访问网络。 */
export function parseJimuReportMetadata(body: unknown, reportId: string): JimuReportInfo | null {
  return parseReportMetadata(body, reportId);
}

/**
 * 导出响应校验（B9-0 F-04/F-06/E6）：状态码由调用方先校验；这里同时校验 MIME 与文件签名/非空，
 * 拒绝 200 登录 HTML、200 JSON 错误、空 500、错类型；PDF 允许 `application/vnd.ms-pdf`；
 * WMS 校验通过后统一以 `application/pdf` / XLSX MIME 输出。
 */
export function validateJimuResponse(
  format: 'pdf' | 'xlsx',
  bytes: Buffer,
  contentType: string | null,
): { ok: boolean; mediaType: string; code: string; message: string } {
  const mime = (contentType ?? '').split(';')[0]!.trim().toLowerCase();
  const allowedMime =
    format === 'pdf'
      ? ['application/pdf', 'application/vnd.ms-pdf', 'application/octet-stream']
      : [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-excel',
          'application/octet-stream',
        ];
  // V-07：不再接受空 Content-Type；真实 Jimu 2.3.0 已返回 application/vnd.ms-pdf / XLSX MIME，缺失 MIME fail closed。
  if (!allowedMime.includes(mime))
    return { ok: false, mediaType: '', code: 'PRINT_FILE_MIME_INVALID', message: PRINT_TEXT.jimuResponseInvalid };
  const signature = validateFileSignature(format, bytes);
  if (!signature.ok)
    return { ok: false, mediaType: '', code: 'PRINT_FILE_SIGNATURE_INVALID', message: PRINT_TEXT.jimuResponseInvalid };
  return { ok: true, mediaType: signature.mediaType, code: 'OK', message: '' };
}

/** 合成/错误文件签名校验：PDF `%PDF-`，XLSX 合法 ZIP/OOXML 且包含必要条目；拒绝 HTML/空文件/错类型。 */
export function validateFileSignature(
  format: 'pdf' | 'xlsx',
  bytes: Buffer,
): { ok: boolean; mediaType: string } {
  if (bytes.length < 16) return { ok: false, mediaType: '' };
  const head = bytes.subarray(0, 1024).toString('latin1').toLowerCase();
  if (head.includes('<html') || head.includes('<!doctype html') || head.includes('<body'))
    return { ok: false, mediaType: '' };
  if (format === 'pdf') {
    const ok = bytes.subarray(0, 5).toString('latin1') === '%PDF-' && bytes.includes(Buffer.from('%%EOF'));
    return { ok, mediaType: ok ? 'application/pdf' : '' };
  }
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  const text = bytes.toString('latin1');
  const ok =
    isZip && text.includes('[Content_Types].xml') && (text.includes('xl/workbook.xml') || text.includes('xl/worksheets/'));
  return {
    ok,
    mediaType: ok ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : '',
  };
}

export function isJimuError(error: unknown): error is PrintJimuError {
  return error instanceof PrintJimuError;
}

export function errorCategoryOf(error: unknown): PrintErrorCategory {
  if (error instanceof PrintJimuError) return printErrorCategorySchema.parse(error.category);
  return 'environment';
}

/** 统一的内网错误文案；不返回内部异常消息（可能含 URL/host/DB 用户名/表名）。 */
export function publicJimuMessage(error: unknown): string {
  if (error instanceof PrintJimuError) return error.message;
  return PRINT_TEXT.jimuUnavailable;
}

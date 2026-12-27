import { useLayoutEffect, useState, type RefObject } from 'react';

/** 行高兜底：与 middle 密度两行单元格既有 44px 基线一致；有真实行时以渲染测量为准。 */
export const TABLE_ROW_HEIGHT_FALLBACK = 44;
/** 高频业务列表（入库/出库）的稳定最小完整行数；更小视口允许页面纵向滚动，分页仍可达。 */
export const TABLE_FIT_MIN_ROWS = 7;
/**
 * P25（T11 V-04）：库存查询的保底最小完整行数。
 * 库存主表在 14px「不可归龄」两行状态下实测行高更高；小视口若仍强制 7 行会把表底合计/分页推到首屏外。
 * 这里只把保底降到 5 行；高视口/标准桌面仍由「可用高度 − 表底占高」自然算出 7 行及以上。
 * 入库/出库继续使用 TABLE_FIT_MIN_ROWS（7 行），不受本常量影响。
 */
export const TABLE_STOCK_MIN_ROWS = 5;
/** 操作记录行高较大且上方筛选/统计占高较大：最小 4 行，优先让合计/分页留在首屏。 */
export const TABLE_AUDIT_MIN_ROWS = 4;
/** 报表类（允许页面滚动）：保留既有报表首屏容量门槛的最小完整行数。 */
export const TABLE_REPORT_MIN_ROWS = 9;
/** 报表/其他列表缺省最小行数（P18 密度门槛不变）。 */
export const TABLE_MIN_BODY_ROWS = TABLE_REPORT_MIN_ROWS;
/** 分页/合计表底部到视口底边保留的必要边距（--wms-space-16，页面自身底部留白仍在其外）。 */
export const TABLE_BOTTOM_GAP = 16;
/** 首次布局测量前的初始表体高度（等于稳定最小行数），不是长期上限。 */
export const TABLE_INITIAL_BODY_HEIGHT = TABLE_FIT_MIN_ROWS * TABLE_ROW_HEIGHT_FALLBACK;

/** 按列表任务类别确定保底最小完整行数：库存查询按 P25 允许 5 行保底，入库/出库保持 7 行，报表保留既有容量。 */
export function tableMinRowsFor(kind: string): number {
  if (kind === 'audit') return TABLE_AUDIT_MIN_ROWS;
  if (kind === 'inbound' || kind === 'outbound') return TABLE_FIT_MIN_ROWS;
  if (kind === 'stock') return TABLE_STOCK_MIN_ROWS;
  return TABLE_REPORT_MIN_ROWS;
}

export interface TableHeightInput {
  /** 实际网页视口高度（CSS px，window.innerHeight）。 */
  viewportHeight: number;
  /** 表体 `.ant-table-body` 顶边在文档坐标中的位置（视口坐标 + scrollY，不随页面滚动漂移）。 */
  bodyTop: number;
  /** 表体顶边到首行实际内容起点的 inset（如报表表体顶部的内边距）；计入 maxHeight 并从可用高度中扣除。 */
  contentInset?: number;
  /** 表体底边到分页/合计/页脚最下沿的实际距离（含其自身外边距）。 */
  footerHeight: number;
  /** 实测行高；<=0 时退回 44px 兜底。 */
  rowHeight: number;
  /** 表体横向滚动条实际占高（offsetHeight - clientHeight）。 */
  scrollbarHeight?: number;
  /** 本次真实数据行数（仅用于给出可见完整行数，不改变短列表的自然收拢）。 */
  loadedRows?: number;
  bottomGap?: number;
  minRows?: number;
}

export interface TableHeightResult {
  /** 作为 ProTable `scroll.y` 的 max-height；短列表由内容自然高度收拢，不被拉高。 */
  maxHeight: number;
  /** 本次可用高度内计划的完整行数（不少于 minRows）。 */
  rows: number;
  /** 真实数据不足时实际可见的完整行数。 */
  visibleRows: number;
  /** 扣表底保留区后可分配给表体的高度（诊断/证据用）。 */
  available: number;
}

/**
 * 可用高度 → 完整行表体上限（纯函数）。
 * 视口底边 − 表体文档顶边 − 表底分页/合计实际占高 − 必要底部边距 = 可用高度；
 * 扣横向滚动条后按实测行高向下取整到完整行；不足最小行数时保底最小高度（允许页面纵向滚动）。
 */
export function computeTableBodyHeight(input: TableHeightInput): TableHeightResult {
  const minRows = input.minRows ?? TABLE_FIT_MIN_ROWS;
  const bottomGap = input.bottomGap ?? TABLE_BOTTOM_GAP;
  const rowHeight = input.rowHeight > 0 ? input.rowHeight : TABLE_ROW_HEIGHT_FALLBACK;
  const contentInset = Math.max(0, input.contentInset ?? 0);
  const scrollbarHeight = Math.max(0, input.scrollbarHeight ?? 0);
  // 浮点误差只用于避免 6.999999999 被 floor 成 6 / 7.000000001 被多算一行；真实不足时仍按小数行高向下取整。
  const FLOAT_EPSILON = 1e-6;
  const available = Math.max(0, input.viewportHeight - input.bodyTop - input.footerHeight - bottomGap);
  const fittingRows = Math.floor(Math.max(0, available - scrollbarHeight - contentInset) / rowHeight + FLOAT_EPSILON);
  // 视口本身能完整容纳的行数：可用高度不足时，至少保留视口内原本可见的完整行（避免小高度下把可见行数压低），
  // 但表体较高（视口底边几乎看不到表体）时仍保底最小行数，分页由页面纵向滚动可达。
  const viewportRows = Math.floor(Math.max(0, input.viewportHeight - input.bodyTop - contentInset) / rowHeight + FLOAT_EPSILON);
  const stableRows = viewportRows >= 3 ? Math.min(minRows, viewportRows) : minRows;
  const rows = Math.max(1, fittingRows, stableRows);
  const loadedRows = input.loadedRows ?? 0;
  return {
    // 向上取整到整像素：行高可能带小数（实测布局），inset/横向滚动条也占用表体盒高；向下取整会裁掉最后一行。
    maxHeight: Math.ceil(rows * rowHeight + contentInset + scrollbarHeight - FLOAT_EPSILON),
    rows,
    visibleRows: loadedRows > 0 ? Math.min(rows, loadedRows) : rows,
    available,
  };
}

function footerHeightOf(element: HTMLElement, bodyBottom: number): number {
  const pager = element.querySelector<HTMLElement>('.ant-table-wrapper .ant-pagination, .ant-pagination');
  const summary = element.querySelector<HTMLElement>('.ant-table-summary');
  const bottoms = [
    bodyBottom,
    pager?.getBoundingClientRect().bottom ?? 0,
    summary?.getBoundingClientRect().bottom ?? 0,
  ];
  return Math.max(0, Math.max(...bottoms) - bodyBottom);
}

function measureBodyHeight(element: HTMLElement, minRows: number): number | null {
  const body = element.querySelector<HTMLElement>('.ant-table-body');
  if (!body) return null;
  const bodyRect = body.getBoundingClientRect();
  if (bodyRect.height <= 0) return null;
  const firstRow = body.querySelector<HTMLElement>('tbody tr[data-row-key]');
  const firstRowRect = firstRow?.getBoundingClientRect();
  const measuredRowHeight = firstRowRect?.height ?? 0;
  // 取内容坐标中的首行起点：body 滚动后 rect.top 会随 scrollTop 上移，需要加回 scrollTop 才是稳定的 inset。
  const contentInset = firstRowRect ? Math.max(0, firstRowRect.top - bodyRect.top + body.scrollTop) : 0;
  const result = computeTableBodyHeight({
    viewportHeight: window.innerHeight,
    bodyTop: bodyRect.top + window.scrollY,
    contentInset,
    footerHeight: footerHeightOf(element, bodyRect.bottom),
    rowHeight: measuredRowHeight > 0 ? measuredRowHeight : TABLE_ROW_HEIGHT_FALLBACK,
    scrollbarHeight: Math.max(0, body.offsetHeight - body.clientHeight),
    loadedRows: body.querySelectorAll('tbody tr[data-row-key]').length,
    minRows,
  });
  return result.maxHeight;
}

/**
 * 公共列表表体可用高度测量：首次渲染、数据/筛选/提示条/批量栏/侧栏/窗口/缩放变化后重算。
 * 观察列表根节点及其祖先尺寸（筛选折行等会改变祖先高度），rAF 合并同一帧多次通知；
 * 只在结果变化时 setState，避免 ResizeObserver 反馈循环与滚动位置重置。
 */
export function useTableBodyHeight(
  root: RefObject<HTMLElement | null>,
  loadedRows: number,
  minRows: number = TABLE_FIT_MIN_ROWS,
): number {
  const [height, setHeight] = useState(TABLE_INITIAL_BODY_HEIGHT);

  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    let frame = 0;
    let disposed = false;
    const apply = () => {
      frame = 0;
      if (disposed) return;
      const next = measureBodyHeight(element, minRows);
      if (next != null) setHeight((current) => (current === next ? current : next));
    };
    const schedule = () => {
      if (disposed || frame) return;
      frame = requestAnimationFrame(apply);
    };
    apply();
    const observer = new ResizeObserver(schedule);
    for (let node: HTMLElement | null = element; node && node !== document.body; node = node.parentElement) {
      observer.observe(node);
    }
    // 横向滚动条出现/消失（列设置/列宽变化）不改变祖先尺寸，只改变表体内容盒高度，需单独观察。
    for (const selector of ['.ant-table-body', '.ant-table-wrapper', '.ant-pagination', '.ant-table-summary']) {
      const node = element.querySelector<HTMLElement>(selector);
      if (node) observer.observe(node);
    }
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    void document.fonts?.ready.then(schedule).catch(() => undefined);
    return () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
    };
  }, [root, loadedRows, minRows]);

  return height;
}
